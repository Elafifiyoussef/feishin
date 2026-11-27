// Run: node --test --experimental-strip-types src/main/features/core/updater/updater-core.test.ts
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';

import {
    createUpdater,
    type UpdaterLike,
    // @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
} from './updater-core.ts';

/** electron-updater, as far as the flow uses it. */
class FakeUpdater extends EventEmitter implements UpdaterLike {
    autoDownload = true;
    autoInstallOnAppQuit = false;
    installed: [boolean | undefined, boolean | undefined][] = [];
    check: () => Promise<null | { isUpdateAvailable: boolean; updateInfo: { version: string } }> =
        async () => ({ isUpdateAvailable: true, updateInfo: { version: '0.2.0' } });
    checkForUpdates() {
        return this.check();
    }

    download: () => Promise<unknown> = async () => {
        this.emit('download-progress', { percent: 42.4 });
        this.emit('update-downloaded', { version: '0.2.0' });
    };

    downloadUpdate() {
        return this.download();
    }

    quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean) {
        this.installed.push([isSilent, isForceRunAfter]);
    }
}

const setup = () => {
    const updater = new FakeUpdater();
    const seen: string[] = [];
    const controller = createUpdater({
        log: { error: () => {}, info: () => {} },
        onChange: (state) => seen.push(state.status),
        updater,
    });
    return { controller, seen, updater };
};

test('nothing downloads on its own, and a downloaded update installs on quit', () => {
    const { updater } = setup();
    assert.equal(updater.autoDownload, false);
    assert.equal(updater.autoInstallOnAppQuit, true);
});

test('check finds a newer version, then download and install walk through to the restart', async () => {
    const { controller, seen, updater } = setup();

    assert.deepEqual(await controller.check(), { status: 'available', version: '0.2.0' });
    assert.equal((await controller.download()).status, 'ready');
    assert.deepEqual(seen, ['checking', 'available', 'downloading', 'downloading', 'ready']);
    assert.deepEqual(controller.getState(), { status: 'ready', version: '0.2.0' });

    assert.equal(controller.install(), true);
    assert.deepEqual(updater.installed, [[true, true]]); // silent, and the app starts again
});

test('download progress is a rounded percent between 0 and 100', async () => {
    const { controller, updater } = setup();
    const percents: (number | undefined)[] = [];
    updater.download = async () => {
        for (const percent of [0.2, 42.6, 180, -5]) {
            updater.emit('download-progress', { percent });
            percents.push(controller.getState().percent);
        }
    };

    await controller.check();
    await controller.download();
    assert.deepEqual(percents, [0, 43, 100, 0]);
});

test('a check that finds nothing is current', async () => {
    const { controller, updater } = setup();
    updater.check = async () => ({ isUpdateAvailable: false, updateInfo: { version: '0.1.0' } });
    assert.equal((await controller.check()).status, 'current');
});

test('a skipped check (running from source) is unsupported', async () => {
    const { controller, updater } = setup();
    updater.check = async () => null;
    assert.equal((await controller.check()).status, 'unsupported');
});

test('a failed check or download is an error with a one line reason, and can be tried again', async () => {
    const { controller, updater } = setup();
    updater.check = async () => {
        throw new Error('net::ERR_INTERNET_DISCONNECTED\n    at somewhere\n    at elsewhere');
    };
    assert.deepEqual(await controller.check(), {
        error: 'net::ERR_INTERNET_DISCONNECTED',
        status: 'error',
    });

    updater.check = async () => ({ isUpdateAvailable: true, updateInfo: { version: '0.2.0' } });
    assert.equal((await controller.check()).status, 'available');

    updater.download = async () => {
        throw new Error('download stopped');
    };
    assert.deepEqual(await controller.download(), { error: 'download stopped', status: 'error' });
    assert.equal((await controller.check()).status, 'available');
});

test('install, download and a second check do nothing out of turn', async () => {
    const { controller, seen, updater } = setup();

    assert.equal(controller.install(), false); // nothing downloaded
    assert.equal((await controller.download()).status, 'idle'); // nothing found yet
    assert.deepEqual(seen, []);

    await controller.check();
    await controller.download();
    seen.length = 0;

    assert.equal((await controller.check()).status, 'ready'); // a downloaded update is not forgotten
    assert.deepEqual(seen, []);
    assert.equal(updater.installed.length, 0);
});

test('an updater error while idle is only logged', () => {
    const { controller, updater } = setup();
    updater.emit('error', new Error('background retry failed'));
    assert.equal(controller.getState().status, 'idle');
});
