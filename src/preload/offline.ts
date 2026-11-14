import { ipcRenderer } from 'electron';

import {
    OfflineCollection,
    OfflineDirInfo,
    OfflineKeepItem,
    OfflineMoveProgress,
    OfflineMoveResult,
    OfflineProgress,
    OfflineState,
} from '/@/shared/types/offline-types';

const state = (): Promise<OfflineState> => ipcRenderer.invoke('offline-state');

/** Copy these songs to this PC; `reason` is the collection id (or 'song') that wants them. */
const keep = (jobId: string, items: OfflineKeepItem[], reason: string): Promise<boolean> =>
    ipcRenderer.invoke('offline-keep', { items, jobId, reason });

const cancel = (jobId: string) => {
    ipcRenderer.send('offline-cancel', jobId);
};

/** A reason to keep songs goes away; songs nothing else needs are deleted. Returns how many were deleted. */
const release = (reason: string, keys?: string[]): Promise<number> =>
    ipcRenderer.invoke('offline-release', { keys, reason });

const setCollection = (collection: OfflineCollection): Promise<boolean> =>
    ipcRenderer.invoke('offline-collection-set', collection);

/** Forget a collection and release what only it kept. */
const deleteCollection = (id: string): Promise<number> =>
    ipcRenderer.invoke('offline-collection-delete', id);

const removeAll = (): Promise<number> => ipcRenderer.invoke('offline-remove-all');

const dirInfo = (): Promise<OfflineDirInfo> => ipcRenderer.invoke('offline-dir-info');
const chooseDir = (): Promise<null | string> => ipcRenderer.invoke('offline-choose-dir');
const openDir = (): Promise<string> => ipcRenderer.invoke('offline-open-dir');
const setDir = (dir: string): Promise<OfflineMoveResult> =>
    ipcRenderer.invoke('offline-set-dir', dir);

const onChange = (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('offline-changed', listener);
    return () => ipcRenderer.removeListener('offline-changed', listener);
};

const onProgress = (cb: (progress: OfflineProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: OfflineProgress) => cb(progress);
    ipcRenderer.on('offline-progress', listener);
    return () => ipcRenderer.removeListener('offline-progress', listener);
};

const onMoveProgress = (cb: (progress: OfflineMoveProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: OfflineMoveProgress) =>
        cb(progress);
    ipcRenderer.on('offline-move-progress', listener);
    return () => ipcRenderer.removeListener('offline-move-progress', listener);
};

export const offline = {
    cancel,
    chooseDir,
    deleteCollection,
    dirInfo,
    keep,
    onChange,
    onMoveProgress,
    onProgress,
    openDir,
    release,
    removeAll,
    setCollection,
    setDir,
    state,
};

export type Offline = typeof offline;
