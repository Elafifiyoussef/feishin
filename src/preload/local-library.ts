import { ipcRenderer, webUtils } from 'electron';

import {
    LocalAppCredentials,
    LocalAppDefaults,
    LocalAppMoveResult,
    LocalAppSetup,
    LocalAppStatus,
} from '/@/shared/types/local-library-types';

/** mubox as a local app: see src/main/features/core/local-library. */

/** True when this app runs its own library and backend (Windows): there is no server to connect to. */
const supported: boolean = ipcRenderer.sendSync('local-app-supported') === true;

const status = (): Promise<LocalAppStatus> => ipcRenderer.invoke('local-app-status');

/** The suggested music folder and account name for the first-launch screen. */
const defaults = (): Promise<LocalAppDefaults> => ipcRenderer.invoke('local-app-defaults');

/** First launch: creates the library and its account, then starts everything. */
const setup = (args: LocalAppSetup): Promise<LocalAppStatus> =>
    ipcRenderer.invoke('local-app-setup', args);

/** Starts again after an error. */
const retry = (): Promise<LocalAppStatus> => ipcRenderer.invoke('local-app-retry');

/** The stored password is lost: gives the account a new one, keeping its data. */
const resetAccount = (): Promise<LocalAppStatus> => ipcRenderer.invoke('local-app-reset-account');

/** A new password for the account; empty = the app makes one. */
const changePassword = (password?: string): Promise<boolean> =>
    ipcRenderer.invoke('local-app-change-password', password);

/** The local account, for the app's own sign-in and "Show password". Never log it. */
const credentials = (): Promise<LocalAppCredentials | null> =>
    ipcRenderer.invoke('local-app-credentials');

const chooseFolder = (current?: string): Promise<null | string> =>
    ipcRenderer.invoke('local-app-choose-folder', current);

/** Audio files picked in a dialog (several at once); empty when cancelled. */
const chooseFiles = (): Promise<string[]> => ipcRenderer.invoke('local-app-choose-files');

/** The path on disk of a file dropped on the page. */
const pathForFile = (file: File): string => webUtils.getPathForFile(file);

const rescan = (): Promise<boolean> => ipcRenderer.invoke('local-app-rescan');

/** Moves the songs to another (empty) folder and keeps the library. Resolves once it is done or undone. */
const moveMusicFolder = (folder: string): Promise<LocalAppMoveResult> =>
    ipcRenderer.invoke('local-app-move-music-folder', folder);

const openLogs = (): Promise<string> => ipcRenderer.invoke('local-app-open-logs');

const openMusicFolder = (): Promise<string> => ipcRenderer.invoke('local-app-open-music-folder');

const onChange = (cb: (status: LocalAppStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, next: LocalAppStatus) => cb(next);
    ipcRenderer.on('local-app-changed', listener);
    return () => {
        ipcRenderer.removeListener('local-app-changed', listener);
    };
};

export const localLibrary = {
    changePassword,
    chooseFiles,
    chooseFolder,
    credentials,
    defaults,
    moveMusicFolder,
    onChange,
    openLogs,
    openMusicFolder,
    pathForFile,
    rescan,
    resetAccount,
    retry,
    setup,
    status,
    supported,
};

export type LocalLibrary = typeof localLibrary;
