import { app } from 'electron';
import { cpSync, existsSync, readdirSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';

/**
 * mubox's settings folder is named after the app (`%APPDATA%\mubox`), so it starts empty. The first
 * launch copies the Feishin folder it replaces, if there is one: saved servers, settings and kept
 * offline songs. The old folder is copied, never moved or changed, so a real Feishin install keeps
 * working. It runs once (a marker file) and only when the new folder has no mubox settings yet
 * (config.json is written by the first launch of any mubox). A folder of that name that belongs to
 * something else (an older app also called mubox) is moved aside to `mubox.old`, not overwritten.
 *
 * Called before the settings store is created, because the store reads its file from this folder.
 */
const OLD_APP_FOLDERS = ['feishin'];
const MARKER = '.migrated-from-feishin';

// caches and per-process files: rebuilt by Chromium, no reason to copy them
const SKIP = new Set([
    'Cache',
    'Code Cache',
    'DawnGraphiteCache',
    'DawnWebGPUCache',
    'DIPS',
    'DIPS-wal',
    'GPUCache',
    'lockfile',
    'logs',
    'Shared Dictionary',
    'SingletonCookie',
    'SingletonLock',
    'SingletonSocket',
]);

export const migrateUserData = (): void => {
    try {
        const target = app.getPath('userData');
        if (existsSync(join(target, MARKER))) return;
        // a folder with mubox's own settings is the user's: leave it alone
        if (existsSync(join(target, 'config.json'))) return;

        const appData = app.getPath('appData');
        const source = OLD_APP_FOLDERS.map((name) => join(appData, name)).find(
            (folder) =>
                folder !== target &&
                (existsSync(join(folder, 'config.json')) ||
                    existsSync(join(folder, 'Local Storage'))),
        );
        if (!source) return;

        if (existsSync(target) && readdirSync(target).some((name) => !SKIP.has(name))) {
            let aside = `${target}.old`;
            if (existsSync(aside)) aside = `${target}.old-${Date.now()}`;
            renameSync(target, aside);
        }

        cpSync(source, target, {
            filter: (path) => !SKIP.has(path.slice(source.length + 1).split(/[\\/]/)[0]),
            recursive: true,
        });
        writeFileSync(join(target, MARKER), `${new Date().toISOString()} from ${source}\n`);
        console.log(`mubox: copied settings from ${source}`);
    } catch (error) {
        // a failed copy must never stop the app from starting
        console.error('mubox: could not copy the old settings folder', error);
    }
};
