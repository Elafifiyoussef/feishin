import { app } from 'electron';
import { existsSync } from 'fs';
import { join } from 'path';

/**
 * Where the local app's pieces are.
 *   bundled (read only): Navidrome, and the mubox runtime (Python, the backend, ffmpeg, deno, the
 *     token helper) built by the mubox repo's packaging/desktop/build_runtime.py
 *   data (<userData>): navidrome/ data/ staging/ trash/ yt-dlp/ logs/
 * The music folder is the user's own choice and is never inside the app's data.
 */

const firstExisting = (candidates: string[]) => candidates.find((path) => existsSync(path)) ?? null;

export const navidromeExe = () =>
    app.isPackaged
        ? join(process.resourcesPath, 'navidrome', 'win32-x64', 'navidrome.exe')
        : join(app.getAppPath(), 'resources', 'navidrome', 'win32-x64', 'navidrome.exe');

/** The mubox runtime folder, or null when this build has none. */
export const runtimeDir = () =>
    app.isPackaged
        ? firstExisting([join(process.resourcesPath, 'mubox-runtime')])
        : firstExisting(
              [
                  process.env.MUBOX_RUNTIME_DIR ?? '',
                  join(app.getAppPath(), 'resources', 'mubox-runtime'),
                  // the mubox repo next to this one, as built by its build_runtime.py
                  join(app.getAppPath(), '..', 'mubox', 'dist', 'desktop-runtime'),
              ].filter(Boolean),
          );

export const isLocalAppSupported = () =>
    process.platform === 'win32' && existsSync(navidromeExe()) && runtimeDir() !== null;

const data = (...parts: string[]) => join(app.getPath('userData'), ...parts);

export const dataPaths = {
    covers: () => data('data', 'covers'),
    db: () => data('data', 'mubox.db'),
    logs: () => data('logs'),
    navidrome: () => data('navidrome'),
    staging: () => data('staging'),
    trash: () => data('trash'),
    ytdlp: () => data('yt-dlp'),
};

/** The renderer build this app serves from its local address. */
export const rendererDir = () => join(__dirname, '../renderer');
