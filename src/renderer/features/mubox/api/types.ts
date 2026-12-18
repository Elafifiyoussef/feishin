/** Response shapes of the mubox backend (app/routes.py, app/store.py, app/jobs.py). */

export interface AlbumsResponse {
    albums: { album: string; count: number }[];
    /** tracks that are in no album */
    none: number;
}

export interface BatchApplyResult {
    done: number;
    failed: BatchFailure[];
}

export interface BatchFailure {
    error: string;
    video_id: string;
}

export interface BatchPlan {
    items: BatchPlanItem[];
    playlist_title: null | string;
    /** tracks left out, each with the reason */
    skipped: { reason: string; title: string; video_id: string }[];
    type: 'clear_album' | 'delete' | 'playlist' | 'set' | 'single';
}

export interface BatchPlanItem {
    /** what each field is now, for the fields that would change */
    before?: Record<string, string>;
    /** the new value of each field that would change (edits only) */
    changes?: Record<string, string>;
    title: string;
    video_id: string;
}

export interface BatchUndoResult {
    failed: BatchFailure[];
    remaining: number;
    restored: number;
}

export interface CheckEntry {
    /** spotify entries: every artist, as Spotify lists them */
    artists?: string[];
    duration?: null | number;
    id: null | string;
    in_library?: boolean;
    position: number;
    /** Why the entry can not be downloaded (private, deleted, ...). */
    skip?: null | string;
    /** spotify entries: the song's Spotify id (they have no YouTube id until found) */
    spotify_id?: null | string;
    title: string;
    uploader?: null | string;
}

export interface CheckItem {
    /** playlist only: a YouTube Music album link (OLAK5uy_...) */
    album?: boolean;
    canonical?: null | string;
    /** playlist only: the number of downloadable entries */
    count?: number;
    duration?: null | number;
    entries?: CheckEntry[];
    error: null | string;
    in_library?: boolean;
    kind: 'invalid' | 'playlist' | 'spotify' | 'video';
    /** playlist only: how many entries were asked for, from `start` */
    limit?: number;
    /** spotify playlists: the page lists at most 100 songs, so there may be more */
    maybe_more?: boolean;
    /** playlist only: a mix, the endless list YouTube makes from a song */
    mix?: boolean;
    /** playlist only: the list may go on past the entries read */
    more?: boolean;
    playlist_id: null | string;
    /** video links that also carry a playlist: the playlist's link is a mix */
    playlist_mix?: boolean;
    /** video links that also carry a playlist: offer the whole playlist (or the song's mix) instead */
    playlist_url?: string;
    raw: string;
    spotify_id?: null | string;
    spotify_type?: 'album' | 'playlist' | 'track' | null;
    /** playlist only: the list position of the first entry asked for */
    start?: number;
    status: CheckStatus;
    thumbnail?: null | string;
    title?: string;
    /** playlist only: the list's length, when YouTube says it */
    total?: null | number;
    uploader?: null | string;
    video_id: null | string;
}

/** Which part of each playlist Check reads: entries start..start+limit-1 (mubox picks the limit when left out). */
export interface CheckPlaylistOptions {
    limit?: number;
    start?: number;
}

export interface CheckResponse {
    items: CheckItem[];
    pause: PauseState;
}

export type CheckStatus = 'blocked' | 'error' | 'invalid' | 'ok' | 'unavailable';

export interface DownloadItem {
    playlist_id?: null | string;
    playlist_title?: null | string;
    position?: null | number;
    title?: null | string;
    video_id: string;
}

// --- library ------------------------------------------------------------------------------------------------

export interface DownloadResponse {
    jobs: { job_id: number; state: string; video_id: string }[];
}

/** A Spotify song being found on YouTube Music before it downloads (ADR-0014). */
export interface Find {
    artists: null | string;
    /** the YouTube Music results to choose from, for a song that needs a check */
    candidates?: FindCandidate[];
    created: number;
    duration: null | number;
    id: number;
    job_id: null | number;
    note: null | string;
    position: null | number;
    source_title: null | string;
    source_type: null | string;
    source_url: null | string;
    state: FindState;
    title: string;
    updated: number;
    video_id: null | string;
    yt_title: null | string;
}

/** One YouTube Music result for a Spotify song: artists and length are there when mubox read them. */
export interface FindCandidate {
    artists?: null | string[];
    channel?: null | string;
    duration?: null | number;
    id: string;
    title?: null | string;
    /** why it may not be the song (empty when it looks right) */
    why?: null | string;
}

export interface FindsAddResponse {
    added: number;
    already: number;
    jobs: { job_id: null | number; state: string; video_id: string }[];
    reused: number;
}

export interface FindsResponse {
    counts: Partial<Record<FindState, number>>;
    finds: Find[];
    /** the queue's pause: a block met while looking songs up pauses it too (older mubox: absent) */
    pause?: PauseState;
}

export type FindState =
    'canceled' | 'failed' | 'found' | 'needs_check' | 'not_found' | 'queued' | 'running';

export interface Job {
    created: number;
    error: null | string;
    /** the Spotify song it was found for, if any: such a download can be marked as the wrong song */
    find_id?: null | number;
    /** waits for another download of the same video and ends as "Already in library" */
    follows_other?: boolean | number;
    id: number;
    library_path?: null | string;
    playlist_id: null | string;
    playlist_title: null | string;
    position: null | number;
    /** Navidrome user id of whoever asked for it */
    requested_by?: null | string;
    requested_name?: null | string;
    state: JobState;
    /** the title tag mubox wrote in the file: the name Navidrome knows the song by */
    tag_title?: null | string;
    title: null | string;
    updated: number;
    uploader?: null | string;
    video_id: string;
    video_title?: null | string;
}

export type JobCounts = Partial<Record<JobState, number>>;

export interface JobsResponse {
    counts: JobCounts;
    jobs: Job[];
    pause: PauseState;
}

export type JobState = 'canceled' | 'done' | 'failed' | 'queued' | 'running' | 'skipped';

// --- batch actions (ADR-0005 in mubox) ------------------------------------------------------------------------

export interface LastBatch {
    count: number;
    id: string;
    kind: 'edit' | 'trash';
    label: string;
}

/** GET /me: who mubox thinks you are. `auth` is false while mubox does not check tokens. */
export interface MuboxMe {
    admin: boolean;
    auth: boolean;
    id: string;
    name: string;
}

export interface MuboxTrack {
    added_at: null | number;
    album: null | string;
    /** how many albums the song is in: 1 main file plus its copies */
    albums: number;
    artist: null | string;
    date: null | string;
    duration: null | number;
    /** title, artist or date was changed by hand */
    edited: boolean;
    /** the file is gone from disk */
    missing: boolean;
    title: null | string;
    track: null | number | string;
    video_id: string;
}

/** GET /tracks/{id} (the parts the tag editor uses). `raw` is what the download came with. */
export interface MuboxTrackDetail {
    edits: Partial<Record<TagField, unknown>>;
    raw: TagValues;
    tags: TagValues;
    video_id: string;
}

export interface PauseState {
    backoff: number;
    paused: boolean;
    paused_until: null | number;
    reason: null | string;
}

/** The tags mubox lets you change on one track. */
export type TagField = 'album' | 'artist' | 'date' | 'title' | 'track';

export type TagValues = Record<TagField, null | number | string>;

export interface TrackIdsResponse {
    capped: boolean;
    ids: string[];
}

export type TrackSort = 'added' | 'album' | 'artist' | 'date' | 'title';

export interface TracksResponse {
    items: MuboxTrack[];
    total: number;
}

/** A track moved to mubox's trash. Shape proposed to mubox, to be confirmed. */
export interface TrashItem {
    album: null | string;
    artist: null | string;
    batch: null | string;
    copies: number;
    files: string[];
    /** downloaded again since: the trashed folder only holds an old file */
    in_library: boolean;
    /** why it can not be restored (null when it can) */
    reason: null | string;
    restorable: boolean;
    /** bytes, all files of the track */
    size: null | number;
    title: null | string;
    /** unix seconds */
    trashed_at: null | number;
    video_id: string;
}

export interface TrashPurgeResult {
    failed: BatchFailure[];
    /** bytes freed */
    freed: number;
    purged: string[];
}

export interface TrashResponse {
    items: TrashItem[];
    /** bytes, the whole trash */
    size: number;
    total: number;
}

export interface TrashRestoreResult {
    failed: BatchFailure[];
    restored: string[];
}
