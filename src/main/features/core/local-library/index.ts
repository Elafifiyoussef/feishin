import { randomBytes } from 'crypto';
import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import { mkdirSync } from 'fs';
import { userInfo } from 'os';
import { join, resolve } from 'path';

import {
    gatewayOrigin,
    startGateway,
    stopGateway,
} from '/@/main/features/core/local-library/gateway';
import {
    checkTarget,
    Moved,
    MovePlan,
    MoveProgress,
    moveSongs,
    removeOld,
    restoreDb,
    rewritePaths,
    undoMove,
} from '/@/main/features/core/local-library/music-folder';
import {
    dataPaths,
    devBackendDir,
    isLocalAppSupported,
    navidromeExe,
    runtimeDir,
} from '/@/main/features/core/local-library/paths';
import { Service } from '/@/main/features/core/local-library/service';
import { store } from '/@/main/features/core/settings';
import log from '/@/main/logger';
import {
    LocalAppCredentials,
    LocalAppDefaults,
    LocalAppMoveResult,
    LocalAppSetup,
    LocalAppState,
    LocalAppStatus,
    LocalAppStep,
} from '/@/shared/types/local-library-types';

/**
 * mubox as a local app (Windows): the app runs its own library (Navidrome), the mubox backend and the
 * YouTube token helper, all on 127.0.0.1 behind one address (gateway.ts), with one local admin account
 * whose password the app makes and keeps encrypted for the Windows user. No sign-in screen.
 * Settings: local_music_folder, local_account, local_gateway_port.
 * Plan: the mubox repo's docs/plan-local-app.md.
 */

interface Session {
    id: string;
    subsonicSalt: string;
    subsonicToken: string;
    token: string;
}

interface StoredAccount {
    encrypted: boolean;
    password: string;
    username: string;
}

class NavidromeError extends Error {
    constructor(
        readonly status: number,
        path: string,
    ) {
        super(`${path} answered ${status}`);
    }
}

const getMusicFolder = () => (store.get('local_music_folder') as string | undefined) || null;
const getStoredAccount = () => (store.get('local_account') as StoredAccount | undefined) ?? null;

/** The password, or null when Windows cannot decrypt it (another PC or another Windows user). */
const readPassword = (account: StoredAccount): null | string => {
    try {
        return account.encrypted
            ? safeStorage.decryptString(Buffer.from(account.password, 'hex'))
            : account.password;
    } catch (error) {
        log.error('Local app: the saved password cannot be read', error);
        return null;
    }
};

const saveAccount = (username: string, password: string) => {
    const encrypted = safeStorage.isEncryptionAvailable();
    store.set('local_account', {
        encrypted,
        password: encrypted ? safeStorage.encryptString(password).toString('hex') : password,
        username,
    } satisfies StoredAccount);
};

const newPassword = () => randomBytes(24).toString('base64url');

let state: LocalAppState = 'unsupported';
let step: LocalAppStep | undefined;
let error: string | undefined;
let recovery = false;
let downloading = false;
let moving = false;
let progress: MoveProgress | undefined;
// start, setup and reset run one after another, never at the same time
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => {});
    return next;
};

const status = (): LocalAppStatus => ({
    downloading,
    error,
    moving,
    musicFolder: getMusicFolder(),
    origin: gatewayOrigin(),
    progress,
    state,
    step,
    username: getStoredAccount()?.username ?? null,
});

const broadcast = () => {
    for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.send('local-app-changed', status());
    }
};

const setState = (next: LocalAppState, message?: string, nextStep?: LocalAppStep) => {
    state = next;
    error = message;
    step = nextStep;
    broadcast();
};

const messageOf = (err: unknown) => String((err as Error)?.message ?? err);

// --- the three programs ---

const onGaveUp = (name: string) => {
    log.error(`Local app: ${name} keeps stopping`);
    if (name !== 'token-helper') setState('error', `${name} keeps stopping. See the logs.`);
};

const onRestarted = (name: string) => {
    // the backend was started with the others' addresses: start it again with the current ones
    if (name === 'backend' || !backend.running) return;
    inOrder(async () => {
        backend.stop();
        await backend.start();
    }).catch((err) => log.error('Local app: the backend did not restart', err));
};

const navidrome = new Service(
    {
        args: () => [],
        cwd: dataPaths.navidrome,
        env: (port) => ({
            ND_ADDRESS: '127.0.0.1',
            // Navidrome allows 5 logins per 20 seconds from one address. Only this app talks to it, on
            // this PC, and every start (and every restart while developing) logs in a few times: the
            // limit only ever answered 429 and kept the app from starting. 0 switches it off.
            ND_AUTHREQUESTLIMIT: '0',
            ND_DATAFOLDER: dataPaths.navidrome(),
            ND_ENABLEINSIGHTSCOLLECTOR: 'false',
            ND_LOGLEVEL: 'info',
            ND_MUSICFOLDER: getMusicFolder() ?? '',
            ND_PORT: String(port),
            ND_SCANNER_SCHEDULE: '@every 1h', // a fallback: mubox asks for a rescan after every change
            ND_SCANNER_WATCHERWAIT: '5s',
            ND_SESSIONTIMEOUT: '8760h',
            // only while a lost password is being reset (see resetAccount)
            ...(recovery ? { ND_REVERSEPROXYWHITELIST: '127.0.0.1/32' } : {}),
        }),
        exe: navidromeExe,
        health: '/ping',
        image: 'navidrome.exe',
        name: 'navidrome',
        startTimeoutMs: 30000,
    },
    onGaveUp,
    onRestarted,
);

const runtime = (...parts: string[]) => join(runtimeDir() ?? '', ...parts);

const tokenHelper = new Service(
    {
        args: (port) => [
            'run',
            '--allow-env',
            '--allow-net',
            '--allow-ffi=.',
            '--allow-read=.',
            '../src/main.ts',
            '--port',
            String(port),
        ],
        cwd: () => runtime('pot-provider', 'node_modules'),
        env: () => ({
            DENO_DIR: runtime('pot-provider', '.deno'),
            DENO_NO_PROMPT: '1',
            DENO_NO_UPDATE_CHECK: '1',
        }),
        exe: () => runtime('bin', 'deno.exe'),
        health: '/ping',
        image: 'deno.exe',
        name: 'token-helper',
        startTimeoutMs: 45000,
    },
    onGaveUp,
    onRestarted,
);

const backend = new Service(
    {
        args: () => ['-X', 'utf8', '-u', runtime('start.py')],
        cwd: () => runtime(),
        env: (port) => ({
            DB_PATH: dataPaths.db(),
            MUBOX_AUTH: 'navidrome', // a web page in a browser cannot call the backend on 127.0.0.1
            MUBOX_HOST: '127.0.0.1',
            MUBOX_PORT: String(port),
            MUBOX_VERSION: app.getVersion(), // the backend reports the app's version
            // `pnpm dev`: the backend runs from the mubox repo's own app/ folder, so a change there only
            // needs the app restarted
            ...(devBackendDir() ? { MUBOX_APP_DIR: devBackendDir()! } : {}),
            MUBOX_YTDLP_DIR: dataPaths.ytdlp(),
            MUSIC_DIR: getMusicFolder() ?? '',
            NAVIDROME_PATH: '/navidrome',
            NAVIDROME_URL: navidrome.url,
            PLAYER_URL: gatewayOrigin() ?? '',
            POT_PROVIDER_URL: tokenHelper.url,
            STAGING_DIR: dataPaths.staging(),
            TRASH_DIR: dataPaths.trash(),
        }),
        exe: () => runtime('python', 'python.exe'),
        health: '/info',
        image: 'python.exe',
        name: 'backend',
        startTimeoutMs: 120000, // the first start may fetch a newer yt-dlp
    },
    onGaveUp,
    onRestarted,
);

const stopAll = () => {
    backend.stop();
    tokenHelper.stop();
    navidrome.stop();
};

// --- talking to Navidrome and the backend ---

const call = async (url: string, init: RequestInit = {}) => {
    const response = await fetch(url, {
        ...init,
        headers: { 'content-type': 'application/json', ...init.headers },
        signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new NavidromeError(response.status, new URL(url).pathname);
    return body;
};

const nd = (path: string, init?: RequestInit) => call(`${navidrome.url}${path}`, init);
const post = (body: unknown): RequestInit => ({ body: JSON.stringify(body), method: 'POST' });
const bearer = (token: string) => ({ 'x-nd-authorization': `Bearer ${token}` });

const login = (username: string, password: string): Promise<Session> =>
    nd('/auth/login', post({ password, username }));

const startScan = (username: string, session: Session, full = false) =>
    nd(
        `/rest/startScan?${new URLSearchParams({
            c: 'mubox',
            f: 'json',
            ...(full ? { fullScan: 'true' } : {}),
            s: session.subsonicSalt,
            t: session.subsonicToken,
            u: username,
            v: '1.16.1',
        })}`,
    );

/** Gives the backend the account (it keeps Navidrome's salt and token, never the password). */
const connectTools = async (username: string, password: string, session: Session) => {
    const info = await call(`${backend.url}/info`);
    const body = post({ password, username });
    if (!info.configured) return call(`${backend.url}/setup/signin`, body);
    // already set up: make sure what it keeps still works (the password may have changed)
    return call(`${backend.url}/setup/account`, { ...body, headers: bearer(session.token) });
};

// --- start, first-launch setup, reset ---

const makeFolders = () => {
    for (const folder of [dataPaths.navidrome(), dataPaths.staging(), dataPaths.trash()]) {
        mkdirSync(folder, { recursive: true });
    }
    const music = getMusicFolder();
    if (music) mkdirSync(music, { recursive: true });
};

/** Navidrome and the token helper. The helper is only needed for some downloads: it may fail. */
const startLibrary = async () => {
    makeFolders();
    const helper = tokenHelper
        .start()
        .catch((err) => log.error('Local app: the token helper did not start', err));
    await navidrome.start();
    await helper;
};

const startTools = async (username: string, password: string, session: Session) => {
    setState('starting', undefined, 'tools');
    await backend.start();
    await connectTools(username, password, session);
};

const fail = (err: unknown) => {
    log.error('Local app: start failed', err);
    stopAll();
    setState('error', messageOf(err));
};

const startNow = async () => {
    const account = getStoredAccount();
    if (!account || !getMusicFolder()) return setState('setup');
    const password = readPassword(account);
    try {
        setState('starting', undefined, 'library');
        await startLibrary();
        if (password === null) return setState('locked');
        setState('starting', undefined, 'account');
        let session: Session;
        try {
            session = await login(account.username, password);
        } catch (err) {
            if (err instanceof NavidromeError && err.status === 401) return setState('locked');
            throw err;
        }
        await startTools(account.username, password, session);
        setState('running');
    } catch (err) {
        fail(err);
    }
};

const setupNow = async ({ musicFolder, username }: LocalAppSetup) => {
    const name = username.trim();
    if (!name || !musicFolder) throw new Error('Choose a name and a music folder');
    if (getStoredAccount()) throw new Error('mubox is already set up');
    try {
        mkdirSync(musicFolder, { recursive: true });
        store.set('local_music_folder', musicFolder);

        setState('starting', undefined, 'library');
        await startLibrary();

        // an empty Navidrome has no users and accepts exactly this one call
        setState('starting', undefined, 'account');
        const password = newPassword();
        try {
            await nd('/auth/createAdmin', post({ password, username: name }));
        } catch (err) {
            if (err instanceof NavidromeError && (err.status === 401 || err.status === 403)) {
                throw new Error('This data folder already has a library account');
            }
            throw err;
        }
        saveAccount(name, password);
        const session = await login(name, password);

        await startTools(name, password, session);

        setState('starting', undefined, 'scan');
        await startScan(name, session).catch((err) => log.warn('Local app: first scan', err));
        setState('running');
    } catch (err) {
        store.delete('local_music_folder');
        fail(err);
    }
    return status();
};

/**
 * The stored password is lost: Navidrome is started once so that this PC alone is trusted, a
 * temporary admin sets a new password for the account, and it is removed again. The account keeps
 * its id, so play counts, stars and playlists stay (steps checked on Navidrome 0.64.2).
 */
const resetNow = async () => {
    const account = getStoredAccount();
    if (!account) throw new Error('There is no account to reset');
    const as = (name: string) => ({ 'Remote-User': name });
    try {
        setState('starting', undefined, 'account');
        stopAll();
        recovery = true;
        await startLibrary();

        const users: { id: string; userName: string }[] = await nd('/api/user', {
            headers: as(account.username),
        });
        const me = users.find((user) => user.userName === account.username);
        if (!me) throw new Error('The account is not in this library');

        const helper = `mubox-reset-${randomBytes(4).toString('hex')}`;
        const created = await nd('/api/user', {
            ...post({ isAdmin: true, name: helper, password: newPassword(), userName: helper }),
            headers: as(account.username),
        });
        const password = newPassword();
        try {
            await nd(`/api/user/${me.id}`, {
                body: JSON.stringify({ ...me, password }),
                headers: as(helper),
                method: 'PUT',
            });
        } finally {
            await nd(`/api/user/${created.id}`, {
                headers: as(account.username),
                method: 'DELETE',
            });
        }
        saveAccount(account.username, password);
        log.info('Local app: the account has a new password');
    } catch (err) {
        recovery = false;
        fail(err);
        return status();
    }
    recovery = false;
    stopAll();
    await startNow();
    return status();
};

/** A new password for the account (Settings). Empty = the app makes one. */
const changePasswordNow = async (wanted?: string) => {
    const account = getStoredAccount();
    const current = account && readPassword(account);
    if (!account || !current || state !== 'running') throw new Error('mubox is not running');
    const password = wanted?.trim() || newPassword();
    if (password.length < 8) throw new Error('At least 8 characters');
    const session = await login(account.username, current);
    const user = await nd(`/api/user/${session.id}`, { headers: bearer(session.token) });
    await nd(`/api/user/${session.id}`, {
        body: JSON.stringify({ ...user, currentPassword: current, password }),
        headers: bearer(session.token),
        method: 'PUT',
    });
    saveAccount(account.username, password);
    await connectTools(account.username, password, await login(account.username, password));
    setState('running');
    return true;
};

const rescan = async () => {
    const account = getStoredAccount();
    const password = account && readPassword(account);
    if (!account || !password || state !== 'running') return false;
    try {
        await startScan(account.username, await login(account.username, password));
        return true;
    } catch (err) {
        log.error('Local app: rescan failed', err);
        return false;
    }
};

// --- closing the window while a download runs ---

/** True while the backend has downloads waiting or running. */
const hasActiveDownloads = async () => {
    const account = getStoredAccount();
    const password = account && readPassword(account);
    if (!account || !password || state !== 'running' || !backend.running) return false;
    try {
        const session = await login(account.username, password);
        const body = await call(`${backend.url}/jobs`, { headers: bearer(session.token) });
        const jobs: { state: string }[] = Array.isArray(body) ? body : (body?.jobs ?? []);
        return jobs.some((job) => job.state === 'queued' || job.state === 'running');
    } catch {
        return false;
    }
};

let quitTimer: NodeJS.Timeout | null = null;
setInterval(() => {
    hasActiveDownloads().then((active) => {
        if (active === downloading) return;
        downloading = active;
        broadcast(); // Settings greys out "Change..." for the music folder while this is true
    });
}, 5000).unref();

/** Asked when the main window closes: a running download keeps the app alive (in the tray). */
export const isDownloading = () => downloading;

/** Quits by itself once the downloads are done. Opening the window again cancels that. */
export const quitAfterDownloads = (quit: () => void) => {
    if (quitTimer) return;
    log.info('Local app: staying in the tray until the downloads finish');
    quitTimer = setInterval(async () => {
        if (await hasActiveDownloads()) return;
        cancelQuitAfterDownloads();
        quit();
    }, 5000);
};

export const cancelQuitAfterDownloads = () => {
    if (quitTimer) clearInterval(quitTimer);
    quitTimer = null;
};

// --- moving the music folder (music-folder.ts) ---

/**
 * Moves the songs to a new folder and keeps the library: Navidrome and the backend stop (they read
 * the folder only when they start; the token helper never touches music and keeps running), the songs
 * move, the backend's saved paths change, everything starts again on the new folder and rescans. Any
 * failure puts the songs, the database and the setting back and starts on the old folder. The old
 * folder goes only once everything works, and only when nothing else is left in it.
 */
const moveNow = async (wanted: string): Promise<LocalAppMoveResult> => {
    const from = getMusicFolder();
    const account = getStoredAccount();
    const password = account && readPassword(account);
    if (!from || !account || !password || state !== 'running') {
        return { error: 'mubox is not running' };
    }
    if (await hasActiveDownloads()) {
        return { error: 'Wait for the downloads to finish, then try again' };
    }
    const to = resolve(wanted);
    let plan: MovePlan;
    try {
        plan = await checkTarget(from, to);
    } catch (err) {
        return { error: messageOf(err) };
    }

    log.info('Local app: moving the music folder', {
        files: plan.files.length,
        from,
        sameDrive: plan.sameDrive,
        to,
    });
    const db = dataPaths.db();
    const backup = `${db}.before-move`;
    let moved: Moved | null = null;
    let dbTouched = false;
    let switched = false;
    moving = true;
    try {
        setState('starting', undefined, 'move');
        backend.stop();
        navidrome.stop();
        moved = await moveSongs(from, to, plan, (next) => {
            progress = next;
            broadcast();
        });
        progress = undefined;

        dbTouched = true;
        const changed = await rewritePaths(runtime('python', 'python.exe'), db, from, to, backup);
        log.info('Local app: the saved song paths now point to the new folder', changed);

        store.set('local_music_folder', to);
        switched = true;
        setState('starting', undefined, 'library');
        await startLibrary();
        setState('starting', undefined, 'account');
        const session = await login(account.username, password);
        await startTools(account.username, password, session);
        setState('starting', undefined, 'scan');
        await startScan(account.username, session, true).catch((err) =>
            log.warn('Local app: rescan after the move', err),
        );
    } catch (err) {
        log.error('Local app: the music folder did not move, putting everything back', err);
        backend.stop();
        navidrome.stop();
        const problems: string[] = [];
        if (switched) store.set('local_music_folder', from);
        if (dbTouched) {
            await restoreDb(db, backup).catch((e) => problems.push(`Database: ${messageOf(e)}`));
        }
        if (moved) await undoMove(from, to, moved, plan).catch((e) => problems.push(messageOf(e)));
        for (const problem of problems) log.error(`Local app: undoing the move: ${problem}`);
        moving = false;
        progress = undefined;
        await startNow();
        return { error: [messageOf(err), ...problems].join('. ') };
    }

    moving = false;
    setState('running');
    let oldFolderRemoved = false;
    try {
        oldFolderRemoved = moved ? await removeOld(from, moved) : false;
        if (!oldFolderRemoved) {
            log.info('Local app: the old music folder has other files and stays', { from });
        }
    } catch (err) {
        log.warn('Local app: the old music folder could not be cleaned up', err);
    }
    return { oldFolderRemoved };
};

// --- the app's side ---

/** The address the main window loads, or null when this build has no local backend. */
export const getLocalAppOrigin = async (): Promise<null | string> => {
    if (!isLocalAppSupported()) return null;
    try {
        return await startGateway({
            mubox: () => (backend.running ? backend.port : 0),
            navidrome: () => (navidrome.running ? navidrome.port : 0),
        });
    } catch (err) {
        log.error('Local app: the address could not be opened', err);
        return null;
    }
};

// asked once by the preload script, before any page code runs
ipcMain.on('local-app-supported', (event) => {
    event.returnValue = isLocalAppSupported();
});

ipcMain.handle('local-app-status', () => status());

ipcMain.handle('local-app-defaults', (): LocalAppDefaults => ({
    musicFolder: join(app.getPath('music'), 'mubox'),
    username: userInfo().username,
}));

ipcMain.handle('local-app-setup', (_event, setup: LocalAppSetup) => inOrder(() => setupNow(setup)));

ipcMain.handle('local-app-retry', () => inOrder(startNow).then(status));

ipcMain.handle('local-app-reset-account', () => inOrder(resetNow));

ipcMain.handle('local-app-change-password', (_event, password?: string) =>
    inOrder(() => changePasswordNow(password)),
);

ipcMain.handle('local-app-credentials', (): LocalAppCredentials | null => {
    const account = getStoredAccount();
    const password = account && readPassword(account);
    const origin = gatewayOrigin();
    if (state !== 'running' || !account || !password || !origin) return null;
    return {
        muboxUrl: `${origin}/mubox`,
        password,
        url: `${origin}/navidrome`,
        username: account.username,
    };
});

ipcMain.handle('local-app-choose-folder', async (event, current?: string) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
        defaultPath: current || app.getPath('music'),
        properties: ['openDirectory', 'createDirectory'] as ('createDirectory' | 'openDirectory')[],
    };
    const result = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options));
    return result.canceled ? null : (result.filePaths[0] ?? null);
});

const AUDIO = [
    'aac',
    'aiff',
    'ape',
    'flac',
    'm4a',
    'mp3',
    'mp4',
    'oga',
    'ogg',
    'opus',
    'wav',
    'wma',
    'wv',
];

ipcMain.handle('local-app-choose-files', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
        filters: [{ extensions: AUDIO, name: 'Audio' }],
        properties: ['openFile', 'multiSelections'] as ('multiSelections' | 'openFile')[],
    };
    const result = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options));
    return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('local-app-rescan', () => rescan());
ipcMain.handle('local-app-move-music-folder', (_event, folder: string) =>
    inOrder(() => moveNow(folder)),
);
ipcMain.handle('local-app-open-logs', () => shell.openPath(dataPaths.logs()));
ipcMain.handle('local-app-open-music-folder', () => {
    const folder = getMusicFolder();
    return folder ? shell.openPath(folder) : '';
});

app.on('before-quit', stopAll);
// last resort if the app goes down another way (window-quit uses app.exit, which skips before-quit)
process.on('exit', stopAll);
app.on('will-quit', stopGateway);

app.whenReady().then(() => {
    if (!isLocalAppSupported()) return;
    state = 'starting';
    inOrder(startNow).catch((err) => log.error('Local app: start failed', err));
});
