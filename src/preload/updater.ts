import { ipcRenderer } from 'electron';

import { UpdateState } from '/@/shared/types/update-types';

/** The app's own update: see src/main/features/core/updater. */

const getState = (): Promise<UpdateState> => ipcRenderer.invoke('app-update-state');

/** Looks for a newer version; resolves with the state it ends in. */
const check = (): Promise<UpdateState> => ipcRenderer.invoke('app-update-check');

/** Downloads the version `check` found; resolves when it is downloaded or failed. */
const download = (): Promise<UpdateState> => ipcRenderer.invoke('app-update-download');

/** Quits, installs the downloaded version and starts the app again. */
const install = (): Promise<boolean> => ipcRenderer.invoke('app-update-install');

const onChange = (cb: (state: UpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, next: UpdateState) => cb(next);
    ipcRenderer.on('app-update-changed', listener);
    return () => {
        ipcRenderer.removeListener('app-update-changed', listener);
    };
};

export const updater = {
    check,
    download,
    getState,
    install,
    onChange,
};

export type Updater = typeof updater;
