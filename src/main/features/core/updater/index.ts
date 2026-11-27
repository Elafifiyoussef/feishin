import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';

import { createFakeUpdater } from './fake-updater';
import { createUpdater, type UpdaterController } from './updater-core';

import { disableAutoUpdates } from '/@/main/env';
import { store } from '/@/main/features/core/settings';
import log, { autoUpdaterLogInterface } from '/@/main/logger';

/**
 * The app updates itself from this fork's GitHub releases (see `publish` in electron-builder.yml).
 * It looks for a newer version a little after it starts and every few hours, and tells the app menu;
 * the user presses Update to download it and Restart to install it.
 */
const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

let controller: null | UpdaterController = null;

export const initUpdater = (getWindow: () => BrowserWindow | null) => {
    // the window can be created again (macOS): one updater and one set of handlers for the whole run
    if (controller) return;

    // from source electron-updater cannot run; MUBOX_FAKE_UPDATE pretends, to try the menu
    const fake = !app.isPackaged && process.env['MUBOX_FAKE_UPDATE'] === '1';

    if (!fake) {
        autoUpdater.logger = autoUpdaterLogInterface;
        autoUpdater.allowDowngrade = false;
        autoUpdater.allowPrerelease = false;
        autoUpdater.channel = 'latest';
    }

    const updates = createUpdater({
        log,
        onChange: (state) => {
            const window = getWindow();
            if (window && !window.isDestroyed())
                window.webContents.send('app-update-changed', state);
        },
        updater: fake ? createFakeUpdater() : autoUpdater,
    });
    controller = updates;

    // switched off for this build (the DISABLE_AUTO_UPDATES variable) or running from source
    if ((disableAutoUpdates() || !app.isPackaged) && !fake) updates.setUnsupported();

    ipcMain.handle('app-update-state', () => updates.getState());
    ipcMain.handle('app-update-check', () => updates.check());
    ipcMain.handle('app-update-download', () => updates.download());
    ipcMain.handle('app-update-install', () => updates.install());

    if (updates.getState().status === 'unsupported') return;

    // "Automatic updates" in Settings only decides whether the app looks by itself
    const checkInBackground = () => {
        if (store.get('disable_auto_updates') === true) return;
        void updates.check();
    };
    setTimeout(checkInBackground, FIRST_CHECK_MS);
    setInterval(checkInBackground, CHECK_EVERY_MS);
};
