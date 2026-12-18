import {
    InfiniteData,
    infiniteQueryOptions,
    queryOptions,
    useMutation,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query';

import { muboxFetch } from '/@/renderer/features/mubox/api/client';
import {
    AlbumsResponse,
    BatchApplyResult,
    BatchPlan,
    BatchUndoResult,
    CheckPlaylistOptions,
    CheckResponse,
    DownloadItem,
    DownloadResponse,
    FindsAddResponse,
    FindsResponse,
    FindState,
    Job,
    JobsResponse,
    LastBatch,
    MuboxTrackDetail,
    PauseState,
    TagField,
    TrackIdsResponse,
    TrackSort,
    TracksResponse,
    TrashPurgeResult,
    TrashResponse,
    TrashRestoreResult,
} from '/@/renderer/features/mubox/api/types';
import { BatchAction } from '/@/renderer/features/mubox/lib/batch';
import { FindSelectionItem } from '/@/renderer/features/mubox/lib/queue';

/** Query keys for mubox data. Prefixed so they never collide with Feishin's server-scoped keys. */
export const muboxKeys = {
    albums: () => [...muboxKeys.all, 'albums'] as const,
    all: ['mubox'] as const,
    finds: () => [...muboxKeys.all, 'finds'] as const,
    jobs: () => [...muboxKeys.all, 'jobs'] as const,
    lastBatch: () => [...muboxKeys.all, 'last-batch'] as const,
    me: () => [...muboxKeys.all, 'me'] as const,
    session: () => [...muboxKeys.all, 'session'] as const,
    tracks: (filter: TrackFilter) => [...muboxKeys.all, 'tracks', filter] as const,
    tracksAll: () => [...muboxKeys.all, 'tracks'] as const,
    trash: () => [...muboxKeys.all, 'trash'] as const,
};

export const TRASH_PAGE_SIZE = 60;

/** GET /trash, newest first, 60 at a time. */
export const muboxTrashQueries = {
    list: () =>
        infiniteQueryOptions<
            TrashResponse,
            Error,
            InfiniteData<TrashResponse, number>,
            ReturnType<typeof muboxKeys.trash>,
            number
        >({
            getNextPageParam: (last, pages) => {
                const loaded = pages.reduce((n, page) => n + page.items.length, 0);
                return loaded < last.total ? loaded : undefined;
            },
            initialPageParam: 0,
            queryFn: ({ pageParam, signal }) =>
                muboxFetch<TrashResponse>('/trash', {
                    query: { limit: TRASH_PAGE_SIZE, offset: pageParam },
                    signal,
                }),
            queryKey: muboxKeys.trash(),
            retry: false,
        }),
};

// --- covers (ADR-0009): a track's cover is written to its main file and every copy ---

const trackPath = (videoId: string) => `/tracks/${encodeURIComponent(videoId)}`;

/** PUT /tracks/{id}/cover: the image itself is the body (JPEG, PNG or WebP, at most 10 MB). */
export const uploadTrackCover = (videoId: string, image: Blob) =>
    muboxFetch<{ ok: boolean }>(`${trackPath(videoId)}/cover`, { method: 'PUT', upload: image });

/** Back to the original YouTube cover mubox kept. */
export const resetTrackCover = (videoId: string) =>
    muboxFetch<{ ok: boolean }>(`${trackPath(videoId)}/cover/reset`, { method: 'POST' });

/** PUT /albums/cover: one image for every file tagged with that album. */
export const uploadAlbumCover = (album: string, image: Blob) =>
    muboxFetch<{ files: number }>('/albums/cover', {
        method: 'PUT',
        query: { album },
        upload: image,
    });

export const resetAlbumCover = (album: string) =>
    muboxFetch<{ files: number }>('/albums/cover/reset', { body: { album }, method: 'POST' });

export interface AddFilesResult {
    added: { path: string; title: string; video_id: string }[];
    skipped: { path: string; reason: string }[];
}

/** Copies audio files from this PC into the library (desktop app; admin only). */
export const addLocalFiles = (paths: string[]) =>
    muboxFetch<AddFilesResult>('/files/add', { body: { paths }, method: 'POST' });

export const fetchTrackDetail = (videoId: string) =>
    muboxFetch<MuboxTrackDetail>(`/tracks/${encodeURIComponent(videoId)}`);

/** PATCH /tracks/{id}: set some tags by hand (only the ones that changed). */
export const patchTrack = (videoId: string, changes: Partial<Record<TagField, string>>) =>
    muboxFetch<MuboxTrackDetail>(`/tracks/${encodeURIComponent(videoId)}`, {
        body: changes,
        method: 'PATCH',
    });

/** POST /tracks/{id}/revert: put these tags back to what the download came with. */
export const revertTrack = (videoId: string, fields: TagField[]) =>
    muboxFetch<MuboxTrackDetail>(`/tracks/${encodeURIComponent(videoId)}/revert`, {
        body: { fields },
        method: 'POST',
    });

/** POST /trash/purge: erases the trash folders for good. Name the tracks, or `all`. */
export const purgeTrash = (target: { all: true } | { video_ids: string[] }) =>
    muboxFetch<TrashPurgeResult>('/trash/purge', { body: target, method: 'POST' });

export const restoreFromTrash = (ids: string[]) =>
    muboxFetch<TrashRestoreResult>('/trash/restore', {
        body: { video_ids: ids },
        method: 'POST',
    });

export const TRACKS_PAGE_SIZE = 60;

/** What the library list is showing. `album`: undefined = any, '' = no album, else that album. */
export interface TrackFilter {
    album?: string;
    order?: 'asc' | 'desc';
    q: string;
    sort: TrackSort;
}

const trackQuery = (filter: TrackFilter) => ({
    album: filter.album,
    order: filter.order,
    q: filter.q,
    sort: filter.sort,
});

const ACTIVE_POLL_MS = 3000;

export const muboxQueries = {
    /** GET /albums: the filter options, with the number of tracks in each (and in none). */
    albums: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<AlbumsResponse>('/albums', { signal }),
            queryKey: muboxKeys.albums(),
            retry: false,
        }),

    /**
     * GET /finds: Spotify songs being found on YouTube Music (ADR-0014). Polls every 3 s while any is
     * waiting, like the jobs, and while the queue is paused.
     */
    finds: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<FindsResponse>('/finds', { signal }),
            queryKey: muboxKeys.finds(),
            refetchInterval: (query) => {
                const counts = query.state.data?.counts;
                const active = (counts?.queued ?? 0) + (counts?.running ?? 0);
                return active > 0 || query.state.data?.pause?.paused ? ACTIVE_POLL_MS : false;
            },
            retry: false,
        }),

    /**
     * GET /jobs. Polls every 3 s while anything is waiting or running or the queue is paused, and stops
     * when the queue is idle (a download or retry refetches it).
     */
    jobs: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<JobsResponse>('/jobs', { signal }),
            queryKey: muboxKeys.jobs(),
            refetchInterval: (query) => {
                const counts = query.state.data?.counts;
                const active = (counts?.queued ?? 0) + (counts?.running ?? 0);
                return active > 0 || query.state.data?.pause.paused ? ACTIVE_POLL_MS : false;
            },
            retry: false,
        }),
};

export const useCheckLinks = () =>
    useMutation({
        mutationFn: ({ playlist, text }: { playlist?: CheckPlaylistOptions; text: string }) =>
            muboxFetch<CheckResponse>('/check', { body: { playlist, text }, method: 'POST' }),
    });

export const useDownload = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (items: DownloadItem[]) =>
            muboxFetch<DownloadResponse>('/download', { body: { items }, method: 'POST' }),
        onSettled: () => queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() }),
    });
};

/** POST /finds: songs of Spotify links, found on YouTube Music in the background, then downloaded. */
export const useAddFinds = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (items: FindSelectionItem[]) =>
            muboxFetch<FindsAddResponse>('/finds', { body: { items }, method: 'POST' }),
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: muboxKeys.finds() });
            queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() });
        },
    });
};

/** Cancel the waiting finds, search again for the songs not found, or forget the finished ones. */
export const useFindsAction = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (action: 'cancel-all' | 'clear' | 'retry') =>
            muboxFetch<{ count: number }>(`/finds/${action}`, { method: 'POST' }),
        onSettled: () => queryClient.invalidateQueries({ queryKey: muboxKeys.finds() }),
    });
};

export const useResumeQueue = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => muboxFetch<{ pause: PauseState }>('/jobs/resume', { method: 'POST' }),
        onSettled: () =>
            Promise.all([
                queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() }),
                queryClient.invalidateQueries({ queryKey: muboxKeys.finds() }),
            ]),
    });
};

/**
 * The queue's pause (YouTube asked mubox to wait), from whichever list mubox answered last. Both carry it: the
 * downloads list is not read while only Spotify songs are being looked up, and a lookup can start the pause.
 */
export const useQueuePause = (): PauseState | undefined => {
    const jobs = useQuery(muboxQueries.jobs());
    const finds = useQuery(muboxQueries.finds());
    const fromFinds = finds.data?.pause;
    if (fromFinds && finds.dataUpdatedAt >= jobs.dataUpdatedAt) return fromFinds;
    return jobs.data?.pause ?? fromFinds;
};

/** Cancel one waiting Spotify song, or search again for one that was not found (like a job's buttons). */
export const useFindAction = () => {
    const queryClient = useQueryClient();
    return useMutation({
        // clear: remove one not found, failed or canceled from the list
        mutationFn: ({ action, id }: { action: 'cancel' | 'clear' | 'retry'; id: number }) =>
            muboxFetch<{ ok: boolean }>(`/finds/${id}/${action}`, { method: 'POST' }),
        onSettled: () => queryClient.invalidateQueries({ queryKey: muboxKeys.finds() }),
    });
};

/** Download the result the user chose for a Spotify song that needs a check, or the video of a pasted link. */
export const useChooseSong = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id, url, videoId }: { id: number; url?: string; videoId?: string }) =>
            muboxFetch<{ ok: boolean }>(`/finds/${id}/choose`, {
                body: url ? { url } : { video_id: videoId },
                method: 'POST',
            }),
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: muboxKeys.finds() });
            queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() });
        },
    });
};

/**
 * A song found from Spotify downloaded as the wrong one: its file goes to the trash and the Spotify song waits
 * for another result or a link (`needs_check`), or is searched for again (`queued`).
 */
export const useWrongSong = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (jobId: number) =>
            muboxFetch<{ find_id: number; state: FindState }>(`/jobs/${jobId}/wrong-song`, {
                method: 'POST',
            }),
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: muboxKeys.finds() });
            queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() });
            queryClient.invalidateQueries({ queryKey: muboxKeys.lastBatch() });
            queryClient.invalidateQueries({ queryKey: muboxKeys.trash() });
        },
    });
};

export const useJobAction = () => {
    const queryClient = useQueryClient();
    return useMutation({
        // clear: remove a failed or canceled one from the list
        mutationFn: ({ action, id }: { action: 'cancel' | 'clear' | 'retry'; id: number }) =>
            muboxFetch<Job>(`/jobs/${id}/${action}`, { method: 'POST' }),
        onSettled: () => queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() }),
    });
};

/** Cancel every waiting download, or queue every failed or canceled one again. */
export const useJobsBulkAction = () => {
    const queryClient = useQueryClient();
    return useMutation({
        // clear forgets the failed and canceled ones; cancel and retry act on all that can be
        mutationFn: (action: 'cancel' | 'clear' | 'retry') => {
            const path = action === 'clear' ? 'clear-failed' : `${action}-all`;
            return muboxFetch<{ count: number }>(`/jobs/${path}`, { method: 'POST' });
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() }),
    });
};

export const muboxLibraryQueries = {
    /** GET /batch/last: the one batch that can be undone (global, one level), or none. */
    lastBatch: () =>
        queryOptions({
            queryFn: async ({ signal }) =>
                (await muboxFetch<{ last: LastBatch | null }>('/batch/last', { signal })).last,
            queryKey: muboxKeys.lastBatch(),
            retry: false,
        }),

    /** GET /tracks, 60 at a time. */
    tracks: (filter: TrackFilter) =>
        infiniteQueryOptions<
            TracksResponse,
            Error,
            InfiniteData<TracksResponse, number>,
            ReturnType<typeof muboxKeys.tracks>,
            number
        >({
            getNextPageParam: (last, pages) => {
                const loaded = pages.reduce((n, page) => n + page.items.length, 0);
                return loaded < last.total ? loaded : undefined;
            },
            initialPageParam: 0,
            queryFn: ({ pageParam, signal }) =>
                muboxFetch<TracksResponse>('/tracks', {
                    query: { ...trackQuery(filter), limit: TRACKS_PAGE_SIZE, offset: pageParam },
                    signal,
                }),
            queryKey: muboxKeys.tracks(filter),
            retry: false,
        }),
};

/** GET /track-ids: every id matching the filter (capped by mubox at 5000), for "select all N matching". */
export const fetchMatchingTrackIds = (filter: TrackFilter) =>
    muboxFetch<TrackIdsResponse>('/track-ids', { query: trackQuery(filter) });

// --- batch actions. Plans change nothing; apply, trash and undo write, in chunks driven by the page. ---

export const planBatch = (ids: string[], action: BatchAction) =>
    muboxFetch<BatchPlan>('/batch/plan', { body: { action, ids }, method: 'POST' });

export const applyBatch = (
    items: { changes: Record<string, string>; video_id: string }[],
    batch: string,
    label: string,
) =>
    muboxFetch<BatchApplyResult>('/batch/apply', { body: { batch, items, label }, method: 'POST' });

export const trashBatch = (ids: string[], batch: string, label: string) =>
    muboxFetch<BatchApplyResult>('/batch/delete', { body: { batch, ids, label }, method: 'POST' });

export const undoBatch = (limit: number) =>
    muboxFetch<BatchUndoResult>('/batch/undo', { body: { limit }, method: 'POST' });

export const fetchLastBatch = async (): Promise<LastBatch | null> =>
    (await muboxFetch<{ last: LastBatch | null }>('/batch/last')).last;
