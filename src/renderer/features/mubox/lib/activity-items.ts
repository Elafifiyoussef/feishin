/**
 * The Downloader's activity as one list of items: downloads and Spotify songs being found on YouTube Music
 * (ADR-0014) side by side, each with where it stands, so the cards and the rows can be filtered and sorted alike.
 * No imports on purpose: it is unit tested with Node's built-in runner (see activity-items.test.ts).
 */

/** Where an item stands: on its way, failed, waiting for the user's pick, or downloaded. */
export type ItemStatus = 'check' | 'done' | 'failed' | 'progress';

export interface ActivityItem<J, F> {
    artist: null | string;
    created: number;
    duration: null | number;
    /** a Spotify song being found (absent for a download) */
    find?: F;
    /** a download (absent for a Spotify song still being found) */
    job?: J;
    key: string;
    /** the album or playlist it came from, when it came from one */
    source: null | string;
    status: ItemStatus;
    title: string;
    updated: number;
    /** the YouTube video, once there is one */
    videoId: null | string;
}

export type SortKey = 'artist' | 'name' | 'newest' | 'oldest' | 'source' | 'status';

interface JobLike {
    created: number;
    error?: null | string;
    id: number;
    playlist_title: null | string;
    state: string;
    title: null | string;
    updated: number;
    uploader?: null | string;
    video_id: string;
    video_title?: null | string;
}

interface FindLike {
    artists: null | string;
    created: number;
    duration: null | number;
    id: number;
    source_title: null | string;
    state: string;
    title: string;
    updated: number;
    video_id: null | string;
}

const JOB_STATUS: Record<string, ItemStatus | undefined> = {
    canceled: 'failed',
    done: 'done',
    failed: 'failed',
    queued: 'progress',
    running: 'progress',
};

const FIND_STATUS: Record<string, ItemStatus | undefined> = {
    canceled: 'failed',
    failed: 'failed',
    needs_check: 'check',
    not_found: 'failed',
    queued: 'progress',
    running: 'progress',
};

/** A skipped download is listed only when it added the song as a copy to another album. */
const isCopy = (job: JobLike) => job.state === 'skipped' && (job.error ?? '').includes('as a copy');

const fromJob = <J extends JobLike, F>(job: J): ActivityItem<J, F> | null => {
    const status = isCopy(job) ? 'done' : JOB_STATUS[job.state];
    if (!status) return null;
    return {
        artist: job.uploader ?? null,
        created: job.created,
        duration: null,
        job,
        key: `job-${job.id}`,
        source: job.playlist_title,
        status,
        title: job.video_title || job.title || job.video_id,
        updated: job.updated,
        videoId: job.video_id,
    };
};

const fromFind = <J, F extends FindLike>(find: F): ActivityItem<J, F> | null => {
    const status = FIND_STATUS[find.state];
    if (!status) return null;
    return {
        artist: find.artists,
        created: find.created,
        duration: find.duration,
        find,
        key: `find-${find.id}`,
        source: find.source_title,
        status,
        title: find.title,
        updated: find.updated,
        videoId: find.video_id,
    };
};

/** Everything still open: on its way, failed or waiting for a pick. A downloaded song is in recentItems. */
export function activityItems<J extends JobLike, F extends FindLike>(
    jobs: J[],
    finds: F[],
): ActivityItem<J, F>[] {
    return [
        ...jobs.map((job) => fromJob<J, F>(job)),
        ...finds.map((find) => fromFind<J, F>(find)),
    ].filter((item): item is ActivityItem<J, F> => item !== null && item.status !== 'done');
}

/** The downloaded songs (and copies), finished after the Clear all mark. */
export function recentItems<J extends JobLike>(jobs: J[], mark = 0): ActivityItem<J, never>[] {
    return jobs
        .map((job) => fromJob<J, never>(job))
        .filter(
            (item): item is ActivityItem<J, never> =>
                item !== null && item.status === 'done' && (mark <= 0 || item.updated > mark),
        );
}

const STATUS_ORDER: Record<ItemStatus, number> = { check: 0, done: 3, failed: 1, progress: 2 };

const text = (value: null | string) => (value ?? '').toLocaleLowerCase();

/** Sorted by `key`; newest first is the default, and every order ends on newest first. */
export function sortItems<
    T extends {
        artist: null | string;
        created: number;
        source: null | string;
        status: ItemStatus;
        title: string;
        updated: number;
    },
>(items: T[], key: SortKey): T[] {
    const newest = (a: T, b: T) => b.updated - a.updated || b.created - a.created;
    const by: Record<SortKey, (a: T, b: T) => number> = {
        artist: (a, b) => text(a.artist).localeCompare(text(b.artist)),
        name: (a, b) => text(a.title).localeCompare(text(b.title)),
        newest: () => 0,
        oldest: (a, b) => a.updated - b.updated || a.created - b.created,
        source: (a, b) => text(a.source).localeCompare(text(b.source)),
        status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    };
    return [...items].sort((a, b) => by[key](a, b) || newest(a, b));
}

/**
 * The items that pass the filter: one of `statuses` (none chosen: every status) and from one of `sources` (none
 * chosen: from anywhere; an item from no album or playlist counts as the empty name).
 */
export function filterItems<T extends { source: null | string; status: ItemStatus }>(
    items: T[],
    statuses: ItemStatus[] = [],
    sources: string[] = [],
): T[] {
    return items.filter(
        (item) =>
            (statuses.length === 0 || statuses.includes(item.status)) &&
            (sources.length === 0 || sources.includes(item.source ?? '')),
    );
}

/** The albums and playlists the items came from, by name, for the filter (the empty name last). */
export function itemSources(items: { source: null | string }[]): string[] {
    const names = [...new Set(items.map((item) => item.source ?? ''))];
    return names.sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
}

const NETWORK = [
    'getaddrinfo failed',
    'failed to resolve',
    'name or service not known',
    'temporary failure in name resolution',
    'connection reset',
    'connection refused',
    'connection aborted',
    'timed out',
    'network is unreachable',
    'max retries exceeded',
];

export const MAX_ERROR = 200;

/**
 * A short, plain error for a card or a row. A failed connection says so (`network`); any other error keeps its
 * first line, cut at MAX_ERROR characters. mubox stores new errors this way already; older ones are long.
 */
export function shortError(error: null | string | undefined, network: string): string {
    const full = (error ?? '').trim();
    if (!full) return '';
    const low = full.toLowerCase();
    if (NETWORK.some((marker) => low.includes(marker))) return network;
    const first = full.split('\n')[0].replace(/^ERROR:\s*/, '');
    return first.length <= MAX_ERROR ? first : `${first.slice(0, MAX_ERROR - 1).trimEnd()}…`;
}
