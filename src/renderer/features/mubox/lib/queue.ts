/**
 * Pure logic of the Downloader: what the activity panel shows, the time estimate and the download
 * selection. No imports on purpose: it is unit tested with Node's built-in runner (see queue.test.ts).
 */

type Counts = Partial<Record<JobState, number>>;

interface JobLike {
    error?: null | string;
    id: number;
    state: JobState;
    updated: number;
}

type JobState = 'canceled' | 'done' | 'failed' | 'queued' | 'running' | 'skipped';

export const countOf = (counts: Counts, ...states: JobState[]) =>
    states.reduce((n, state) => n + (counts[state] ?? 0), 0);

// --- activity: what is happening, what failed, what just finished ---------------------------------------------

export const RECENT_LIMIT = 8;

export interface Activity<T extends JobLike> {
    /** running first, then waiting, in the order the queue will run them */
    active: T[];
    /** failed and canceled, newest first: the only group that asks for action */
    failed: T[];
    /** the newest finished downloads (plus songs added as a copy), at most RECENT_LIMIT */
    recent: T[];
}

/** A skipped job is only interesting when it created a copy in another album. */
export const isCopyJob = (job: { error?: null | string; state: JobState }) =>
    job.state === 'skipped' && (job.error ?? '').includes('as a copy');

export interface ActivitySummary {
    failed: number;
    running: number;
    waiting: number;
}

/** Where the songs of the current batch stand (batchCounts). */
export interface BatchCounts {
    /** downloaded, or already in the library */
    done: number;
    /** failed, canceled or not found */
    failed: number;
    /** a Spotify song waiting for the user to pick its YouTube result */
    toCheck: number;
    /** waiting, being found or downloading */
    waiting: number;
}

export type Eta =
    | { hours: number; minutes: number; unit: 'hours' }
    | { minutes: number; unit: 'minutes' }
    | { unit: 'under-a-minute' };

/** What POST /finds takes: a song from a Spotify link, to find on YouTube Music first (ADR-0014). */
export interface FindSelectionItem {
    artists: string[];
    duration?: number;
    position: number;
    source_title?: string;
    source_type?: string;
    source_url?: string;
    spotify_id?: string;
    title: string;
}

export interface SelectableItem<E extends EntryLike> extends CheckedLike<E> {
    /** playlist only: a YouTube Music album link */
    album?: boolean;
    selected: boolean;
}

// --- time estimate -------------------------------------------------------------------------------------------

export interface SelectionItem {
    playlist_id?: string;
    playlist_title?: string;
    position?: number;
    title?: string;
    video_id: string;
}

interface CheckedLike<E extends EntryLike> {
    canonical?: null | string;
    entries?: E[];
    kind: 'invalid' | 'playlist' | 'spotify' | 'video';
    playlist_id: null | string;
    spotify_type?: null | string;
    status: string;
    title?: string;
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
}

// --- check results and the selection that becomes a download request ----------------------------------------

/** What POST /finds takes: the chosen songs of Spotify links (they have no YouTube id yet). */
export function buildFinds<E extends EntryLike & { selected: boolean }>(
    items: (SelectableItem<E> & { entries?: E[] })[],
): FindSelectionItem[] {
    const out: FindSelectionItem[] = [];

    for (const item of items) {
        if (item.status !== 'ok' || !item.selected || item.kind !== 'spotify') continue;

        for (const entry of entriesToDownload(item.entries ?? [])) {
            out.push({
                artists: entry.artists ?? [],
                duration: entry.duration ?? undefined,
                position: entry.position,
                source_title: item.title,
                source_type: item.spotify_type ?? undefined,
                source_url: item.canonical ?? undefined,
                spotify_id: entry.spotify_id ?? undefined,
                title: entry.title,
            });
        }
    }

    return out;
}

/** What POST /download takes: one item per selected video, playlist context on playlist entries. */
export function buildSelection<E extends EntryLike & { selected: boolean }>(
    items: (SelectableItem<E> & { entries?: E[] })[],
): SelectionItem[] {
    const out: SelectionItem[] = [];

    for (const item of items) {
        if (item.status !== 'ok' || !item.selected || item.kind === 'spotify') continue;

        if (item.kind === 'video') {
            if (item.video_id) out.push({ title: item.title, video_id: item.video_id });
            continue;
        }

        const entries = item.entries ?? [];
        const chosen = new Set(entriesToDownload(entries));
        for (const entry of entries) {
            // an album link also sends the songs already in the library: mubox does not download them again,
            // it gives them the album's track number (or a copy) once the album is done
            const owned = Boolean(item.album && entry.in_library && !entry.skip);
            if (!entry.id || !(chosen.has(entry) || owned)) continue;
            out.push({
                playlist_id: item.playlist_id ?? undefined,
                playlist_title: item.title,
                position: entry.position,
                title: entry.title,
                video_id: entry.id,
            });
        }
    }

    return out;
}

/**
 * The songs of a playlist that a download takes: the picked ones, or when none is picked the whole list. A song
 * already in the library, or one that can not be downloaded, never is (delete a song to get it again). A song
 * of a Spotify link has no YouTube id yet, its Spotify id stands in (ADR-0014).
 */
export function entriesToDownload<E extends EntryLike & { selected: boolean }>(entries: E[]): E[] {
    const usable = entries.filter(
        (entry) => (entry.id || entry.spotify_id) && !entry.skip && !entry.in_library,
    );
    const picked = usable.filter((entry) => entry.selected);
    return picked.length ? picked : usable;
}

/** Time left for `tracks` tracks, or null when it can not be estimated. */
export function estimateEta(tracks: number, secondsPerTrack: null | number): Eta | null {
    if (!secondsPerTrack || !tracks) return null;

    const seconds = tracks * secondsPerTrack;
    if (seconds < 60) return { unit: 'under-a-minute' };

    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return { minutes, unit: 'minutes' };

    return { hours: Math.floor(minutes / 60), minutes: minutes % 60, unit: 'hours' };
}

/**
 * Seconds per track from how fast recent downloads finished: the median gap between the newest
 * completions (it already includes the parallel workers and the pause between runs). A long gap is
 * idle time between batches, not speed. Returns null when there is not enough data: no guess.
 */
export function estimateSecondsPerTrack(jobs: JobLike[]): null | number {
    const done = jobs
        .filter((job) => job.state === 'done')
        .map((job) => job.updated)
        .sort((a, b) => b - a)
        .slice(0, 40);

    const gaps: number[] = [];
    for (let i = 0; i + 1 < done.length; i++) {
        const gap = done[i] - done[i + 1];
        if (gap >= 0 && gap < 120) gaps.push(gap);
    }

    if (gaps.length < 3) return null;

    gaps.sort((a, b) => a - b);
    return Math.max(1, gaps[Math.floor(gaps.length / 2)]);
}

/**
 * The "Clear list" mark for the recent strip: the newest finish time among the jobs that strip can show.
 * Jobs that finished at or before the mark stay hidden; anything that finishes later shows again. It is
 * taken from the jobs themselves (not the clock) so it is in the same units as `updated`. Returns 0 when
 * there is nothing to clear.
 */
export function recentClearMark(jobs: JobLike[]): number {
    return jobs
        .filter((job) => job.state === 'done' || isCopyJob(job))
        .reduce((mark, job) => Math.max(mark, job.updated), 0);
}

/**
 * What the Downloader shows: what is happening now, what failed, and a short recent strip. Finished
 * history is not listed (it lives in the library tools) and plain "already in library" skips are
 * dropped: the Check step already showed that.
 */
export function splitActivity<T extends JobLike>(jobs: T[], limit = RECENT_LIMIT): Activity<T> {
    const of = (...states: JobState[]) => jobs.filter((job) => states.includes(job.state));
    const oldestFirst = (a: T, b: T) => a.id - b.id;
    const newestFirst = (a: T, b: T) => b.updated - a.updated || b.id - a.id;

    return {
        active: [...of('running').sort(oldestFirst), ...of('queued').sort(oldestFirst)],
        failed: of('failed', 'canceled').sort(newestFirst),
        recent: jobs
            .filter((job) => job.state === 'done' || isCopyJob(job))
            .sort(newestFirst)
            .slice(0, limit),
    };
}

/** The jobs the recent strip may show after a "Clear list": only those that finished after the mark. */
export const afterClearMark = <T extends JobLike>(jobs: T[], mark: number) =>
    mark > 0 ? jobs.filter((job) => job.updated > mark) : jobs;

/**
 * Spotify songs being found on YouTube Music, split like downloads (ADR-0014): the active ones (being searched
 * for, then waiting, in queue order), the ones waiting for the user to choose a result (newest first) and
 * the ones that need action (not found, failed or canceled, newest first). Found songs are downloads by then and
 * show as those.
 */
export function splitFinds<F extends { id: number; state: string; updated: number }>(
    finds: F[],
): { active: F[]; check: F[]; failed: F[] } {
    const of = (...states: string[]) => finds.filter((find) => states.includes(find.state));
    const newest = (a: F, b: F) => b.updated - a.updated || b.id - a.id;
    return {
        active: [
            ...of('running').sort((a, b) => a.id - b.id),
            ...of('queued').sort((a, b) => a.id - b.id),
        ],
        check: of('needs_check').sort(newest),
        failed: of('not_found', 'failed', 'canceled').sort(newest),
    };
}

/** Counts for the one-line summary, from mubox's totals (not only the loaded jobs). */
export function summarize(counts: Counts): ActivitySummary {
    return {
        failed: countOf(counts, 'failed', 'canceled'),
        running: countOf(counts, 'running'),
        waiting: countOf(counts, 'queued'),
    };
}

// --- the batch ring: where the songs of the current batch stand -------------------------------------------------

const FIND_WAITING = ['queued', 'running'];
const FIND_FAILED = ['canceled', 'failed', 'not_found'];

/**
 * The songs of the current batch by where they stand. The batch is what is still open (waiting, failed or to
 * check), plus what finished since `since` (when Download was pressed), or since the oldest open song when that
 * is not known. Nothing open and no `since`: an empty batch.
 */
export function batchCounts(
    jobs: { created: number; state: JobState }[],
    finds: { created: number; state: string }[],
    since = 0,
): BatchCounts {
    const openJobs = jobs.filter((job) => !['done', 'skipped'].includes(job.state));
    const openFinds = finds.filter((find) => find.state !== 'found');
    const oldestOpen = Math.min(
        ...openJobs.map((job) => job.created),
        ...openFinds.map((find) => find.created),
    );
    const start = since > 0 ? Math.min(since, oldestOpen) : oldestOpen;
    return {
        done: Number.isFinite(start)
            ? jobs.filter((job) => ['done', 'skipped'].includes(job.state) && job.created >= start)
                  .length
            : 0,
        failed: countStates(openJobs, ['canceled', 'failed']) + countStates(openFinds, FIND_FAILED),
        toCheck: countStates(openFinds, ['needs_check']),
        waiting:
            countStates(openJobs, ['queued', 'running']) + countStates(openFinds, FIND_WAITING),
    };
}

const countStates = (items: { state: string }[], states: string[]) =>
    items.filter((item) => states.includes(item.state)).length;
