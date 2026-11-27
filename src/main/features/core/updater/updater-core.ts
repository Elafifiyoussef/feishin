/**
 * The update flow as a small state machine: check, download, install. It talks to electron-updater
 * only through `UpdaterLike`, so it has no Electron import and runs under Node's test runner
 * (see updater-core.test.ts).
 */
import type { UpdateState } from '../../../../shared/types/update-types';

/** The part of electron-updater's `AppUpdater` this uses. */
export interface UpdaterLike {
    autoDownload: boolean;
    autoInstallOnAppQuit: boolean;
    checkForUpdates(): Promise<null | {
        isUpdateAvailable: boolean;
        updateInfo: { version: string };
    }>;
    downloadUpdate(): Promise<unknown>;
    on(event: string, listener: (...args: any[]) => void): unknown;
    quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export interface UpdaterOptions {
    log: { error: (...args: unknown[]) => void; info: (...args: unknown[]) => void };
    onChange: (state: UpdateState) => void;
    updater: UpdaterLike;
}

const errorMessage = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    // electron-updater errors can be long (headers, stacks): the first line is the reason
    return message.split('\n')[0].slice(0, 200) || 'Update failed';
};

export const createUpdater = ({ log, onChange, updater }: UpdaterOptions) => {
    let state: UpdateState = { status: 'idle' };

    const set = (next: UpdateState) => {
        state = next;
        onChange(state);
    };

    // read again after an await: an event may have moved the state on in the meantime
    const now = (): UpdateState => state;

    // the user presses Update: nothing is downloaded before that
    updater.autoDownload = false;
    // a downloaded update that was not restarted into installs when the app is closed
    updater.autoInstallOnAppQuit = true;

    updater.on('download-progress', (progress: { percent?: number }) => {
        if (state.status !== 'downloading') return;
        set({ ...state, percent: Math.min(100, Math.max(0, Math.round(progress.percent ?? 0))) });
    });

    updater.on('update-downloaded', (info: { version: string }) => {
        set({ status: 'ready', version: info.version });
    });

    updater.on('error', (error: unknown) => {
        // an error between actions (a background retry, say) is only logged
        log.error('Updater error', error);
        if (state.status === 'checking' || state.status === 'downloading') {
            set({ error: errorMessage(error), status: 'error' });
        }
    });

    return {
        /** Looks for a newer version. Does nothing while a check or a download runs, or once one is ready. */
        async check(): Promise<UpdateState> {
            if (['checking', 'downloading', 'ready'].includes(state.status)) return state;
            set({ status: 'checking' });

            try {
                const result = await updater.checkForUpdates();

                if (!result) {
                    // electron-updater skips the check when the app runs from source
                    set({ status: 'unsupported' });
                } else if (result.isUpdateAvailable) {
                    log.info('Update available', { version: result.updateInfo.version });
                    set({ status: 'available', version: result.updateInfo.version });
                } else {
                    set({ status: 'current' });
                }
            } catch (error) {
                if (now().status === 'checking') {
                    set({ error: errorMessage(error), status: 'error' });
                }
            }

            return now();
        },

        /** Downloads the version `check` found. */
        async download(): Promise<UpdateState> {
            if (state.status !== 'available') return state;
            const version = state.version;
            set({ percent: 0, status: 'downloading', version });

            try {
                await updater.downloadUpdate();
                if (now().status === 'downloading') set({ status: 'ready', version });
            } catch (error) {
                if (now().status === 'downloading') {
                    set({ error: errorMessage(error), status: 'error' });
                }
            }

            return now();
        },

        getState: () => state,

        /** Quits, installs the downloaded version without asking anything, and starts the app again. */
        install(): boolean {
            if (state.status !== 'ready') return false;
            log.info('Installing the update', { version: state.version });
            updater.quitAndInstall(true, true);
            return true;
        },

        /** Marks this build as one that cannot update itself. */
        setUnsupported() {
            set({ status: 'unsupported' });
        },
    };
};

export type UpdaterController = ReturnType<typeof createUpdater>;
