import { EventEmitter } from 'events';

import type { UpdaterLike } from './updater-core';

/**
 * A pretend update for trying the menu from source, where electron-updater cannot run:
 *   $env:MUBOX_FAKE_UPDATE = '1'; pnpm dev
 * It finds version 9.9.9, "downloads" it in a few seconds and "installs" nothing.
 */
export const FAKE_VERSION = '9.9.9';

export const createFakeUpdater = (): UpdaterLike => {
    const events = new EventEmitter();
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    return {
        autoDownload: false,
        autoInstallOnAppQuit: false,
        async checkForUpdates() {
            await wait(1200);
            return { isUpdateAvailable: true, updateInfo: { version: FAKE_VERSION } };
        },
        async downloadUpdate() {
            for (let percent = 0; percent <= 100; percent += 10) {
                events.emit('download-progress', { percent });
                await wait(400);
            }
            events.emit('update-downloaded', { version: FAKE_VERSION });
        },
        on: (event, listener) => events.on(event, listener),
        quitAndInstall() {
            // nothing to install: the menu just stays on "Restart to update"
        },
    };
};
