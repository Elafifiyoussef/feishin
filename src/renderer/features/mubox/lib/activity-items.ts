/**
 * The Downloader's activity as one list of items: downloads and Spotify songs being found on YouTube Music
 * (ADR-0014) side by side, each with where it stands, so the cards and the rows can be filtered and sorted alike.
 * No imports on purpose: it is unit tested with Node's built-in runner (see activity-items.test.ts).
 */

export interface ActivityItem<J, F> {
    artist: null | string;
    created: number;
    duration: null | number;
    /** a Spotify song being found (absent for a download) */
    find?: F;
    /** a song a search found, not downloaded yet: which result and song it is, and whether it is picked */
    found?: FoundRef;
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

/** Where a found song is in the search results: its result, and its song in that result (none for a video). */
export interface FoundRef {
    entry: null | number;
    item: number;
    /** the result is a playlist that goes on past the songs read (Load more) */
    more: boolean;
    /** already in the library: nothing to pick */
    owned: boolean;
    picked: boolean;
    /** a video link that also names a playlist: that playlist's link (Whole playlist instead) */
    wholeUrl: null | string;
}

/** Where an item stands: found by a search, on its way, failed, waiting for the user's pick, or downloaded. */
export type ItemStatus = 'check' | 'done' | 'failed' | 'found' | 'progress';

export type SortKey = 'artist' | 'name' | 'newest' | 'oldest' | 'source' | 'status';

interface CheckedLike {
    entries?: (EntryLike & { selected: boolean })[];
    kind: string;
    more?: boolean;
    playlist_url?: string;
    selected: boolean;
    status: string;
    title?: string;
    uploader?: null | string;
    video_id: null | string;
}

interface EntryLike {
    artists?: string[];
    duration?: null | number;
    id: null | string;
    in_library?: boolean;
    position: number;
    skip?: null | string;
    spotify_id?: null | string;
    title: string;
    uploader?: null | string;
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

const STATUS_ORDER: Record<ItemStatus, number> = {
    check: 1,
    done: 4,
    failed: 2,
    found: 0,
    progress: 3,
};

// found songs sort as the newest of all, in the order the search listed them
const FOUND_TIME = 4_000_000_000;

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

const text = (value: null | string) => (value ?? '').toLocaleLowerCase();

/** A song of a found list that a download can take (not private or deleted, not already owned). */
const usable = (entry: EntryLike) =>
    Boolean(entry.id || entry.spotify_id) && !entry.skip && !entry.in_library;

/** The picked songs of a found list: the ones picked one by one, or every usable one when none is. */
const pickedOf = (item: CheckedLike) => {
    const entries = (item.entries ?? []).filter(usable);
    if (!item.selected) return new Set<EntryLike>();
    const chosen = entries.filter((entry) => entry.selected);
    return new Set<EntryLike>(chosen.length ? chosen : entries);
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

/**
 * The songs a search found, one item each, picked as they will download: a video is its own song, a playlist,
 * album or Spotify link gives its songs (not the private or deleted ones). A song already in the library shows,
 * with nothing to pick.
 */
export function foundItems<J, F, C extends CheckedLike>(checked: C[]): ActivityItem<J, F>[] {
    const out: ActivityItem<J, F>[] = [];
    checked.forEach((item, index) => {
        if (item.status !== 'ok') return;
        const time = FOUND_TIME - index * 10_000;
        if (item.kind === 'video') {
            out.push({
                artist: item.uploader ?? null,
                created: time,
                duration: null,
                found: {
                    entry: null,
                    item: index,
                    more: false,
                    owned: false,
                    picked: item.selected,
                    wholeUrl: item.playlist_url ?? null,
                },
                key: `found-${index}`,
                source: null,
                status: 'found',
                title: item.title || item.video_id || '',
                updated: time,
                videoId: item.video_id,
            });
            return;
        }
        const picked = pickedOf(item);
        (item.entries ?? []).forEach((entry, at) => {
            if (entry.skip || !(entry.id || entry.spotify_id)) return;
            out.push({
                artist: entry.artists?.join(', ') || entry.uploader || null,
                created: time - at,
                duration: entry.duration ?? null,
                found: {
                    entry: at,
                    item: index,
                    more: Boolean(item.more),
                    owned: Boolean(entry.in_library),
                    picked: picked.has(entry),
                    wholeUrl: null,
                },
                key: `found-${index}-${entry.position}`,
                source: item.title ?? null,
                status: 'found',
                title: entry.title,
                updated: time - at,
                videoId: entry.id,
            });
        });
    });
    return out;
}

/** The albums and playlists the items came from, by name, for the filter (the empty name last). */
export function itemSources(items: { source: null | string }[]): string[] {
    const names = [...new Set(items.map((item) => item.source ?? ''))];
    return names.sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
}

/** Every found song picked (on) or none (off). */
export function pickAllFound<C extends CheckedLike>(checked: C[], on: boolean): C[] {
    return checked.map((item) => ({
        ...item,
        entries: item.entries?.map((entry) => ({ ...entry, selected: false })),
        selected: on,
    }));
}

/**
 * The results with one found song picked or not. A list keeps its own form: none picked one by one means the whole
 * list, so picking every song goes back to that, and unpicking the last one unpicks the result.
 */
export function pickFound<C extends CheckedLike>(checked: C[], ref: FoundRef, on: boolean): C[] {
    return checked.map((item, index) => {
        if (index !== ref.item) return item;
        if (ref.entry === null) return { ...item, selected: on };
        const entries = item.entries ?? [];
        const target = entries[ref.entry];
        const next = pickedOf(item);
        if (on) next.add(target);
        else next.delete(target);
        const all = entries.filter(usable);
        if (next.size === 0) {
            return {
                ...item,
                entries: entries.map((e) => ({ ...e, selected: false })),
                selected: false,
            };
        }
        const whole = all.every((entry) => next.has(entry));
        return {
            ...item,
            entries: entries.map((e) => ({ ...e, selected: !whole && next.has(e) })),
            selected: true,
        };
    });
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

/** The results without one found song (or, with `whole`, without the result it came from). */
export function removeFound<C extends CheckedLike>(
    checked: C[],
    ref: FoundRef,
    whole = false,
): C[] {
    if (whole || ref.entry === null) return checked.filter((_, index) => index !== ref.item);
    return checked.flatMap((item, index) => {
        if (index !== ref.item) return [item];
        const entries = (item.entries ?? []).filter((_, at) => at !== ref.entry);
        return entries.some((entry) => !entry.skip) ? [{ ...item, entries }] : [];
    });
}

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
