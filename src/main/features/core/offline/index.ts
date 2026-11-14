import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import { createWriteStream } from 'fs';
import { copyFile, mkdir, readFile, rename, rm, rmdir, stat, statfs, writeFile } from 'fs/promises';
import { basename, isAbsolute, join, relative } from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { pathToFileURL } from 'url';

import { store } from '/@/main/features/core/settings';
import log from '/@/main/logger';
import {
    OFFLINE_SCHEME,
    OfflineCollection,
    OfflineDirInfo,
    OfflineEntry,
    OfflineJobError,
    OfflineKeepItem,
    OfflineMoveProgress,
    OfflineMoveResult,
    OfflineProgress,
    OfflineState,
} from '/@/shared/types/offline-types';

/**
 * Downloads (desktop only). `<userData>/offline/index.json` is one small index: server + song id ->
 * file, cover, metadata and the reasons it is kept, plus the downloaded collections. The files live in
 * the download folder (`offline_dir` setting, default `<userData>/offline`):
 *   <server id>/<song id>.<ext>        the audio file as the server stores it
 *   <server id>/covers/<cover key>.jpg cover images (one per album)
 *   <server id>/<song id>.<ext>.part   a copy in progress (resumed with a Range request)
 */

interface OfflineIndex {
    collections: Record<string, OfflineCollection>;
    items: Record<string, OfflineEntry>;
    version: 2;
}

// the index stays where it is; only the audio files move with the download folder setting
const indexRoot = () => join(app.getPath('userData'), 'offline');
const defaultDir = () => indexRoot();
const root = () => (store.get('offline_dir') as string | undefined) || defaultDir();
const indexPath = () => join(indexRoot(), 'index.json');
const safe = (value: string) => value.replace(/[^A-Za-z0-9._-]/g, '_');
const keyOf = (serverId: string, songId: string) => `${serverId}/${songId}`;

let index: OfflineIndex = { collections: {}, items: {}, version: 2 };

/**
 * The first launch copies the old Feishin settings folder, downloads included, but the copied index
 * still names the files in the old folder. Point each entry at its copy in this app's own folder, so
 * removing a download here never deletes a file of the old Feishin install.
 */
const leaveOldAppFolder = async () => {
    const oldRoot = join(app.getPath('appData'), 'feishin', 'offline');
    if (oldRoot === indexRoot()) return false;
    const moved = async (path: string) => {
        const rest = relative(oldRoot, path);
        if (rest.startsWith('..') || isAbsolute(rest)) return null;
        const copy = join(indexRoot(), rest);
        return (await sizeOf(copy)) !== null ? copy : null;
    };
    let changed = false;
    for (const entry of Object.values(index.items)) {
        const file = await moved(entry.file);
        if (file) {
            entry.file = file;
            changed = true;
        }
        const cover = entry.cover ? await moved(entry.cover) : null;
        if (cover) {
            entry.cover = cover;
            changed = true;
        }
    }
    if (changed) log.info('Offline: downloads now use the copies in the own folder of this app');
    return changed;
};

const loadIndex = async () => {
    try {
        const parsed = JSON.parse(await readFile(indexPath(), 'utf8'));
        if (parsed?.items) {
            index = { collections: parsed.collections ?? {}, items: parsed.items, version: 2 };
            // songs kept before reasons existed were kept one by one
            for (const entry of Object.values(index.items)) {
                if (!entry.reasons) entry.reasons = ['song'];
            }
            if (await leaveOldAppFolder()) await saveIndex();
        }
    } catch {
        // no index yet
    }
};
const ready = loadIndex();

const saveIndex = async () => {
    await mkdir(indexRoot(), { recursive: true });
    const tmp = `${indexPath()}.tmp`;
    await writeFile(tmp, JSON.stringify(index));
    await rename(tmp, indexPath());
};

const broadcast = (channel: string, payload?: unknown) => {
    for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.send(channel, payload);
    }
};

const sizeOf = async (file: string) => {
    try {
        return (await stat(file)).size;
    } catch {
        return null;
    }
};

class JobError extends Error {
    code: OfflineJobError;
    constructor(code: OfflineJobError, message: string) {
        super(message);
        this.code = code;
    }
}

const classify = (error: any): JobError => {
    if (error instanceof JobError) return error;
    if (error?.code === 'ENOSPC') return new JobError('disk-full', 'The disk is full');
    // Chromium's network stack reports failures as "net::ERR_..." errors
    if (
        error instanceof TypeError ||
        error?.cause?.code ||
        String(error?.message).startsWith('net::')
    ) {
        return new JobError('unreachable', 'The server is not reachable');
    }
    return new JobError('unknown', String(error?.message ?? error));
};

/** Copies `url` to `dest`. Continues a `.part` file when the server accepts a Range request. */
const download = async (
    url: string,
    dest: string,
    signal: AbortSignal,
    onBytes: (received: number, total: number) => void,
) => {
    const part = `${dest}.part`;
    const have = (await sizeOf(part)) ?? 0;

    const response = await net.fetch(url, {
        headers: have > 0 ? { Range: `bytes=${have}-` } : {},
        signal,
    });
    if (!response.ok || !response.body) {
        throw new JobError('http', `The server answered ${response.status}`);
    }
    const resumed = have > 0 && response.status === 206;
    const length = Number(response.headers.get('content-length') ?? 0);
    const total = resumed ? have + length : length;
    let received = resumed ? have : 0;

    const counter = new Transform({
        transform(chunk, _encoding, callback) {
            received += chunk.length;
            onBytes(received, total);
            callback(null, chunk);
        },
    });

    await pipeline(
        Readable.fromWeb(response.body as any),
        counter,
        createWriteStream(part, { flags: resumed ? 'a' : 'w' }),
        { signal },
    );
    await rename(part, dest);
    return received;
};

const jobs = new Map<string, AbortController>();

const extensionOf = (song: Record<string, any>) =>
    safe(String(song.container || song.suffix || 'bin')).toLowerCase();

const runJob = async (jobId: string, items: OfflineKeepItem[], reason: string) => {
    await ready;
    const controller = new AbortController();
    jobs.set(jobId, controller);

    const progress: OfflineProgress = {
        bytes: 0,
        bytesTotal: 0,
        current: '',
        done: 0,
        jobId,
        reason,
        skipped: 0,
        status: 'running',
        total: items.length,
    };
    let lastSent = 0;
    const send = (force = false) => {
        const now = Date.now();
        if (!force && now - lastSent < 250) return;
        lastSent = now;
        broadcast('offline-progress', { ...progress });
    };

    try {
        send(true);
        for (const item of items) {
            if (controller.signal.aborted) throw new DOMException('canceled', 'AbortError');
            const songId = String(item.song.id);
            const key = keyOf(item.serverId, songId);
            progress.current = String(item.song.name ?? songId);
            progress.bytes = 0;
            progress.bytesTotal = 0;

            const existing = index.items[key];
            if (existing && (await sizeOf(existing.file)) !== null) {
                // already here for another reason: it just gains this one
                if (!existing.reasons.includes(reason)) {
                    existing.reasons.push(reason);
                    await saveIndex();
                    broadcast('offline-changed');
                }
                progress.skipped += 1;
                progress.done += 1;
                send();
                continue;
            }

            const dir = join(root(), safe(item.serverId));
            await mkdir(join(dir, 'covers'), { recursive: true });
            const file = join(dir, `${safe(songId)}.${extensionOf(item.song)}`);
            const size = await download(item.downloadUrl, file, controller.signal, (got, total) => {
                progress.bytes = got;
                progress.bytesTotal = total;
                send();
            });

            // the cover is nice to have: a failure here does not fail the song
            let cover: null | string = null;
            if (item.coverUrl) {
                const coverFile = join(dir, 'covers', `${safe(item.coverKey)}.jpg`);
                try {
                    if ((await sizeOf(coverFile)) === null) {
                        await download(item.coverUrl, coverFile, controller.signal, () => {});
                    }
                    cover = coverFile;
                } catch (error) {
                    if ((error as Error)?.name === 'AbortError') throw error;
                    log.warn('Offline: cover not saved', error);
                }
            }

            index.items[key] = {
                cover,
                file,
                keptAt: Date.now(),
                key,
                reasons: [reason],
                serverId: item.serverId,
                size,
                song: item.song,
                songId,
            };
            await saveIndex();
            broadcast('offline-changed');
            progress.done += 1;
            send(true);
        }
        progress.status = 'done';
    } catch (error: any) {
        if (error?.name === 'AbortError') {
            progress.status = 'canceled';
        } else {
            const classified = classify(error);
            log.error('Offline: keeping songs failed', error);
            progress.status = 'error';
            progress.error = classified.code;
            progress.errorDetail = classified.message;
        }
    } finally {
        jobs.delete(jobId);
        send(true);
    }
};

const removeFiles = async (entries: OfflineEntry[]) => {
    for (const entry of entries) {
        await rm(entry.file, { force: true });
        await rm(`${entry.file}.part`, { force: true });
        delete index.items[entry.key];
    }
    // covers nothing points at any more
    const used = new Set(
        Object.values(index.items)
            .map((entry) => entry.cover)
            .filter(Boolean),
    );
    for (const entry of entries) {
        if (entry.cover && !used.has(entry.cover)) await rm(entry.cover, { force: true });
    }
    await saveIndex();
    broadcast('offline-changed');
};

/**
 * A reason to keep songs goes away (a collection removed, a single song un-downloaded). A song that
 * another collection or a single download still needs stays; the others are deleted.
 */
const releaseReason = async (reason: string, keys?: string[]) => {
    const gone: OfflineEntry[] = [];
    for (const entry of Object.values(index.items)) {
        if (!entry.reasons.includes(reason)) continue;
        if (keys && !keys.includes(entry.key)) continue;
        entry.reasons = entry.reasons.filter((r) => r !== reason);
        if (entry.reasons.length === 0) gone.push(entry);
    }
    await removeFiles(gone);
    return gone.length;
};

ipcMain.handle('offline-state', async (): Promise<OfflineState> => {
    await ready;
    return { collections: Object.values(index.collections), entries: Object.values(index.items) };
});

ipcMain.handle(
    'offline-keep',
    (_event, request: { items: OfflineKeepItem[]; jobId: string; reason: string }) => {
        runJob(request.jobId, request.items, request.reason).catch((error) =>
            log.error('Offline job crashed', error),
        );
        return true;
    },
);

ipcMain.on('offline-cancel', (_event, jobId: string) => {
    jobs.get(jobId)?.abort();
});

ipcMain.handle('offline-release', async (_event, request: { keys?: string[]; reason: string }) => {
    await ready;
    return releaseReason(request.reason, request.keys);
});

ipcMain.handle('offline-collection-set', async (_event, collection: OfflineCollection) => {
    await ready;
    index.collections[collection.id] = collection;
    await saveIndex();
    broadcast('offline-changed');
    return true;
});

ipcMain.handle('offline-collection-delete', async (_event, id: string) => {
    await ready;
    delete index.collections[id];
    await saveIndex();
    return releaseReason(id);
});

ipcMain.handle('offline-remove-all', async () => {
    await ready;
    const entries = Object.values(index.items);
    index.collections = {};
    await removeFiles(entries);
    return entries.length;
});

// --- the download folder ---

ipcMain.handle('offline-dir-info', (): OfflineDirInfo => ({
    defaultDir: defaultDir(),
    dir: root(),
}));

ipcMain.handle('offline-open-dir', async () => {
    await mkdir(root(), { recursive: true });
    return shell.openPath(root());
});

ipcMain.handle('offline-choose-dir', async () => {
    const window = BrowserWindow.getAllWindows()[0];
    const options = {
        defaultPath: root(),
        properties: ['openDirectory', 'createDirectory'] as const,
    };
    const result = window
        ? await dialog.showOpenDialog(window, { ...options, properties: [...options.properties] })
        : await dialog.showOpenDialog({ ...options, properties: [...options.properties] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
});

let moving = false;

/**
 * Moves every downloaded file to a new folder. Refuses a folder without room; copies first and only
 * switches (and deletes the old files) when everything arrived, so a failure leaves the old folder intact.
 */
const moveDir = async (newDir: string): Promise<OfflineMoveResult> => {
    await ready;
    if (moving || jobs.size > 0) return { error: 'busy', ok: false };
    if (newDir === root()) return { ok: true };
    moving = true;
    const copied: string[] = [];
    try {
        await mkdir(newDir, { recursive: true });
        const entries = Object.values(index.items);

        const plan = new Map<string, string>();
        for (const entry of entries) {
            const dir = join(newDir, safe(entry.serverId));
            plan.set(entry.file, join(dir, basename(entry.file)));
            if (entry.cover) plan.set(entry.cover, join(dir, 'covers', basename(entry.cover)));
        }

        let bytesTotal = 0;
        const sizes = new Map<string, number>();
        for (const from of plan.keys()) {
            const size = (await sizeOf(from)) ?? 0;
            sizes.set(from, size);
            bytesTotal += size;
        }

        const space = await statfs(newDir);
        if (space.bavail * space.bsize < bytesTotal + 100 * 1024 * 1024) {
            return { error: 'space', ok: false };
        }

        const progress: OfflineMoveProgress = { bytes: 0, bytesTotal, done: 0, total: plan.size };
        for (const [from, to] of plan) {
            await mkdir(join(to, '..'), { recursive: true });
            await copyFile(from, to);
            copied.push(to);
            progress.done += 1;
            progress.bytes += sizes.get(from) ?? 0;
            broadcast('offline-move-progress', { ...progress });
        }

        for (const entry of entries) {
            entry.file = plan.get(entry.file) ?? entry.file;
            if (entry.cover) entry.cover = plan.get(entry.cover) ?? entry.cover;
        }
        store.set('offline_dir', newDir);
        await saveIndex();

        // the old files and the folders they leave empty
        const oldDirs = new Set<string>();
        for (const from of plan.keys()) {
            await rm(from, { force: true });
            oldDirs.add(join(from, '..'));
        }
        for (const dir of oldDirs) {
            await rmdir(dir).catch(() => {});
            await rmdir(join(dir, '..')).catch(() => {});
        }
        broadcast('offline-changed');
        return { ok: true };
    } catch (error: any) {
        for (const file of copied) await rm(file, { force: true }).catch(() => {});
        log.error('Offline: moving the download folder failed', error);
        return error?.code === 'ENOSPC'
            ? { error: 'space', ok: false }
            : { error: 'unknown', message: String(error?.message ?? error), ok: false };
    } finally {
        moving = false;
    }
};

ipcMain.handle('offline-set-dir', (_event, newDir: string) => moveDir(newDir));

app.whenReady().then(() => {
    // mubox-offline://file/<server>/<song> and mubox-offline://cover/<server>/<song>: only files in the index
    protocol.handle(OFFLINE_SCHEME, async (request) => {
        await ready;
        const url = new URL(request.url);
        const [serverId, songId] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const entry = index.items[keyOf(serverId, songId)];
        const file = url.hostname === 'cover' ? entry?.cover : entry?.file;
        if (!file) return new Response('Not found', { status: 404 });
        return net.fetch(pathToFileURL(file).toString(), { headers: request.headers });
    });
});
