/** Where the app's own update is, for the main process, the preload and the app menu. */
export interface UpdateState {
    /** `error`: what went wrong, short enough for a toast */
    error?: string;
    /** `downloading`: 0 to 100 */
    percent?: number;
    status: UpdateStatus;
    /** `available`, `downloading` and `ready`: the version that would be installed */
    version?: string;
}

export type UpdateStatus =
    /** a new version is available and waits for the user to download it */
    | 'available'
    /** a check is running */
    | 'checking'
    /** the last check found nothing newer */
    | 'current'
    /** the new version is downloading */
    | 'downloading'
    | 'error'
    /** nothing checked yet */
    | 'idle'
    /** downloaded: restarting installs it */
    | 'ready'
    /** this build cannot update itself (running from source, or updates are switched off) */
    | 'unsupported';
