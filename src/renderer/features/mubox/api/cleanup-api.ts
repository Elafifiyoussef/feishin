import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';

import { muboxFetch, muboxFetchBlob } from '/@/renderer/features/mubox/api/client';
import { muboxKeys } from '/@/renderer/features/mubox/api/mubox-api';

/**
 * The library cleanup (mubox 2.0, backend ADR-0012): the backend asks several sources about every song,
 * writes what it is sure about and keeps the rest for review on the Library Health page.
 */

/** What AcoustID answered for a song: matched, weak, unknown, no_recording, bad_key, error, off, no_key, no_fpcalc or unreadable. */
export interface AcoustidAnswer {
    detail?: string;
    score?: number;
    state: string;
}

export interface AlbumReviewItem {
    created: number;
    data: {
        blocked: string[];
        current: null | string;
        folder: string;
        proposed: string;
        score: number;
        songs: string[];
        split: string[];
        values: Record<string, Record<string, CleanupValue>>;
    };
    id: number;
    kind: 'album';
    run_id: null | string;
    song: CleanupSong;
    video_id: string;
}

/** An album Navidrome shows as more than one: the same name and album artist, split by its tags. */
export interface AlbumSplit {
    album: null | string;
    albumartist: null | string;
    /** The fields that differ between its parts. */
    differ: string[];
    parts: number;
    /** The songs agree on the year and the release group, so a run joins them on its own. */
    safe: boolean;
    songs: AlbumSplitSong[];
}

export interface AlbumSplitSong {
    artist: null | string;
    locked: boolean;
    /** Which of the album's parts Navidrome puts it in, from 1. */
    part: number;
    title: null | string;
    values: Record<string, CleanupValue>;
    video_id: string;
}

export interface ArtistBiography {
    lang?: string;
    text: string;
    url?: null | string;
}

/** One Navidrome artist the artist check flagged (or you fixed). */
export interface ArtistCheckItem {
    checked: number;
    data: {
        current: {
            biography: null | string;
            image: null | string;
            link: null | string;
            uploaded: boolean;
        };
        navidrome?: DeezerArtist | null;
        right?: {
            commons: null | string;
            deezer: DeezerArtist | null;
            mbid: null | string;
            name: null | string;
        };
        suggested?: {
            biography: ArtistBiography | null;
            image: null | string;
            image_source: 'deezer' | 'wikimedia';
        };
    };
    fixed: null | { biography?: ArtistBiography; image?: string };
    id: string;
    mbid: null | string;
    name: string;
    state: 'fixed' | 'missing' | 'wrong';
}

export interface ArtistCheckList {
    items: ArtistCheckItem[];
    status: {
        current?: null | string;
        done?: number;
        error?: null | string;
        finished?: null | number;
        running: boolean;
        total?: number;
    };
}

export interface CleanupCover {
    bytes?: number;
    height?: null | number;
    sha1?: string;
    width?: null | number;
}

export interface CleanupLock {
    created: number;
    display: null | string;
    field: null | string;
    id: number;
    name: null | string;
    reason: 'edit' | 'manual' | 'outside' | 'rejected' | 'undo';
    scope: 'album' | 'artist' | 'field' | 'song';
    song?: { artist: null | string; title: null | string };
    video_id: null | string;
}

export interface CleanupNames {
    album: Record<string, string>;
    artist: Record<string, string>;
    display: CleanupSettings['display'];
    title: Record<string, string>;
}

export interface CleanupOption {
    guess: boolean;
    score: number;
    source: string;
    /** A cover suggestion is `{url, size}`. */
    value: CleanupValue | { size?: null | number; url: string };
}

export interface CleanupRun {
    applied: number;
    current: null | string;
    done: number;
    errors: number;
    finished: null | number;
    id: string;
    note: null | Record<string, unknown> | string;
    reviewed: number;
    started: number;
    /** `download`: the day's album fixes made by downloads (ADR-0013), not a cleanup run. */
    state: 'done' | 'download' | 'failed' | 'running' | 'stopped';
    total: number;
    trigger: string;
}

export interface CleanupSettings {
    apply_at: number;
    auto_apply: boolean;
    cover_log_mb: number;
    daily: boolean;
    display: 'both' | 'original' | 'romanized';
    /** Look up a song's album right after it is downloaded, or met again by a download (ADR-0013). */
    download_albums: boolean;
    keep_feat: boolean;
    /** Which keys are set; the keys themselves never come back from the backend. */
    keys: { acoustid_key: boolean; discogs_token: boolean; lastfm_key: boolean };
    listening: boolean;
    review_at: number;
    sources: Record<string, boolean>;
}

export type CleanupSettingsChange = Partial<
    Omit<CleanupSettings, 'keys'> & {
        acoustid_key: string;
        discogs_token: string;
        lastfm_key: string;
    }
>;

export interface CleanupSong {
    album?: null | string;
    artist: null | string;
    title: null | string;
}

export interface CleanupStatus {
    fpcalc: boolean;
    guard: boolean;
    last_finished: null | number;
    run: CleanupRun | null;
    running: boolean;
}

export interface CleanupSummary {
    albums: number;
    artists: number;
    attention: number;
    checked: number;
    duplicates: number;
    keys: Record<string, boolean>;
    locked: number;
    missing: number;
    review: number;
    sources: Record<string, { failures: number; paused: boolean }>;
    status: CleanupStatus;
}

export type CleanupValue = boolean | CleanupCover | null | number | string | string[];

export interface DeezerArtist {
    fans?: number;
    id: string;
    link?: null | string;
    name: null | string;
    picture?: null | string;
}

export interface DuplicateGroup {
    keep: null | string;
    /** copies: the same recording; possible: same title and artist, one says remaster. */
    kind: 'copies' | 'possible';
    songs: DuplicateSong[];
}

export interface DuplicateSong {
    album: null | string;
    artist: null | string;
    bitrate: null | number;
    codec: null | string;
    duration: null | number;
    locked: boolean;
    path: string;
    title: null | string;
    video_id: string;
}

export interface HistoryChange {
    field: string;
    id: number;
    new: CleanupValue;
    old: CleanupValue;
    score: null | number;
    source: null | string;
    undone: null | number;
}

export interface HistoryRun extends CleanupRun {
    songs: {
        artist: null | string;
        changes: HistoryChange[];
        title: null | string;
        video_id: string;
    }[];
}

export interface ListeningSummary {
    completes: number;
    events: number;
    first: null | number;
    last: null | number;
    on: boolean;
    plays: number;
    skips: number;
}

export interface MissingItem {
    album: null | string;
    artist: null | string;
    missing: string[];
    title: null | string;
    video_id: string;
}

export type ReviewItem = AlbumReviewItem | SongReviewItem;

export interface SelfTestCheck {
    detail: string;
    seconds?: number;
    source: string;
    state: 'failed' | 'ok' | 'skipped';
}

export interface SongReviewItem {
    created: number;
    data: {
        /** What fingerprinting answered; older cards don't have it. */
        acoustid?: AcoustidAnswer | null;
        fields: Record<string, { current: CleanupValue; options: CleanupOption[]; why: string }>;
        match?: null | { album?: string; score: number; title?: string; via: string };
        notes?: string[];
    };
    id: number;
    kind: 'song';
    run_id: null | string;
    song: CleanupSong;
    video_id: string;
}

export interface UndoResult {
    blocked: { field: string; reason: string; video_id: string }[];
    conflicts: {
        before: CleanupValue;
        field: string;
        now: CleanupValue;
        video_id: string;
        written: CleanupValue;
    }[];
    done: { field: string; video_id: string }[];
    failed: { error: string; video_id: string }[];
}

export const cleanupKeys = {
    all: () => [...muboxKeys.all, 'cleanup'] as const,
    artistBiography: (id: string) => [...cleanupKeys.all(), 'artist-biography', id] as const,
    artists: () => [...cleanupKeys.all(), 'artists'] as const,
    duplicates: () => [...cleanupKeys.all(), 'duplicates'] as const,
    history: (all = false) =>
        all
            ? ([...cleanupKeys.all(), 'history', 'all'] as const)
            : ([...cleanupKeys.all(), 'history'] as const),
    listening: () => [...muboxKeys.all, 'listening'] as const,
    locks: () => [...cleanupKeys.all(), 'locks'] as const,
    missing: () => [...cleanupKeys.all(), 'missing'] as const,
    names: () => [...cleanupKeys.all(), 'names'] as const,
    review: () => [...cleanupKeys.all(), 'review'] as const,
    settings: () => [...cleanupKeys.all(), 'settings'] as const,
    summary: () => [...cleanupKeys.all(), 'summary'] as const,
};

const RUN_POLL_MS = 2000;

export const cleanupQueries = {
    artistBiography: (id: string) =>
        queryOptions({
            queryFn: ({ signal }) =>
                muboxFetch<{ biography: ArtistBiography | null }>(
                    `/cleanup/artists/${encodeURIComponent(id)}/biography`,
                    { signal },
                ),
            queryKey: cleanupKeys.artistBiography(id),
            staleTime: 5 * 60 * 1000,
        }),
    artists: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<ArtistCheckList>('/cleanup/artists', { signal }),
            queryKey: cleanupKeys.artists(),
            refetchInterval: (query) => (query.state.data?.status.running ? RUN_POLL_MS : false),
        }),
    duplicates: () =>
        queryOptions({
            queryFn: ({ signal }) =>
                muboxFetch<{ albums?: AlbumSplit[]; groups: DuplicateGroup[] }>(
                    '/cleanup/duplicates',
                    { signal },
                ),
            queryKey: cleanupKeys.duplicates(),
            retry: false,
        }),
    /** The latest runs that changed something; `all`: every one of them (kept 90 days), for the search. */
    history: (all = false) =>
        queryOptions({
            placeholderData: keepPreviousData,
            queryFn: ({ signal }) =>
                muboxFetch<{ runs: HistoryRun[] }>(`/cleanup/history${all ? '?all=true' : ''}`, {
                    signal,
                }),
            queryKey: cleanupKeys.history(all),
            retry: false,
        }),
    listening: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<ListeningSummary>('/listening/summary', { signal }),
            queryKey: cleanupKeys.listening(),
            retry: false,
        }),
    locks: () =>
        queryOptions({
            queryFn: ({ signal }) =>
                muboxFetch<{ locks: CleanupLock[] }>('/cleanup/locks', { signal }),
            queryKey: cleanupKeys.locks(),
            retry: false,
        }),
    missing: () =>
        queryOptions({
            queryFn: ({ signal }) =>
                muboxFetch<{ items: MissingItem[] }>('/cleanup/missing', { signal }),
            queryKey: cleanupKeys.missing(),
            retry: false,
        }),
    /** Romanized names to show with the original ones, and how (Settings > Library cleanup). */
    names: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<CleanupNames>('/cleanup/names', { signal }),
            queryKey: cleanupKeys.names(),
            retry: false,
            staleTime: 5 * 60_000,
        }),
    review: () =>
        queryOptions({
            queryFn: ({ signal }) =>
                muboxFetch<{ items: ReviewItem[] }>('/cleanup/review', { signal }),
            queryKey: cleanupKeys.review(),
            retry: false,
        }),
    settings: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<CleanupSettings>('/cleanup/settings', { signal }),
            queryKey: cleanupKeys.settings(),
            retry: false,
        }),
    /** Polls every 2 s while a run is going, so the page shows its progress. */
    summary: () =>
        queryOptions({
            queryFn: ({ signal }) => muboxFetch<CleanupSummary>('/cleanup/summary', { signal }),
            queryKey: cleanupKeys.summary(),
            refetchInterval: (query) => (query.state.data?.status.running ? RUN_POLL_MS : false),
            retry: false,
        }),
};

/** Everything on the page may change after a run, a review or an undo. */
export const useInvalidateCleanup = () => {
    const queryClient = useQueryClient();
    return () => {
        queryClient.invalidateQueries({ queryKey: cleanupKeys.all() });
        queryClient.invalidateQueries({ queryKey: muboxKeys.tracksAll() });
    };
};

/** `all`: look at every song again, also the ones already checked. */
/** The run that started (or carries on). */
export const startCleanupRun = (all = false) =>
    muboxFetch<CleanupRun>(all ? '/cleanup/run?all=true' : '/cleanup/run', { method: 'POST' });

export const checkArtists = () => muboxFetch('/cleanup/artists/check', { method: 'POST' });

const artistPath = (id: string, action: string) =>
    `/cleanup/artists/${encodeURIComponent(id)}/${action}`;

export const fixArtist = (id: string, use: { biography: boolean; image: boolean }) =>
    muboxFetch<ArtistCheckItem>(artistPath(id, 'fix'), { body: use, method: 'POST' });

export const keepArtist = (id: string) => muboxFetch(artistPath(id, 'keep'), { method: 'POST' });

export const undoArtist = (id: string) =>
    muboxFetch<ArtistCheckItem>(artistPath(id, 'undo'), { method: 'POST' });

/** "Not a duplicate": these songs stop being listed together (undo lists them again). */
export const setNotDuplicate = (videoIds: string[], undo = false) =>
    muboxFetch<{ ok: boolean }>('/cleanup/duplicates/not-duplicate', {
        body: { undo, video_ids: videoIds },
        method: 'POST',
    });

/** Join: the songs get the same album, album artist, MusicBrainz release and date (one History entry). */
export const joinAlbum = (videoIds: string[]) =>
    muboxFetch<{ locked: string[]; run_id: string; songs: number }>('/cleanup/albums/join', {
        body: { video_ids: videoIds },
        method: 'POST',
    });

/** "Not the same album": these songs stop being listed as one album shown twice (undo lists them again). */
export const setNotSameAlbum = (videoIds: string[], undo = false) =>
    muboxFetch<{ ok: boolean }>('/cleanup/albums/not-same', {
        body: { undo, video_ids: videoIds },
        method: 'POST',
    });

export const stopCleanupRun = () =>
    muboxFetch<{ stopping: boolean }>('/cleanup/stop', { method: 'POST' });

/** At app start: the backend runs only if the daily run is on and none ran today. */
export const startDailyCleanup = () =>
    muboxFetch<{ started: boolean }>('/cleanup/auto', { method: 'POST' });

export interface AcceptResult {
    /** The cover that would not download (tried 3 times): its source, the link's host and why. */
    cover_error?: { error: null | string; host: null | string; source: string };
    /** Fields that could not be written (a cover that would not download); they stay on the card. */
    failed_fields?: string[];
}

export type ReviewChoice = Record<string, { option: number } | { skip: true } | { value: string }>;

/** `only`: settle just these fields; the rest stay on the card. */
export const acceptReview = (id: number, choice?: ReviewChoice, only?: string[]) =>
    muboxFetch<AcceptResult>(`/cleanup/review/${id}/accept`, {
        body: { choice, only },
        method: 'POST',
    });

export const rejectReview = (id: number, lockSong = false, only?: string[]) =>
    muboxFetch<unknown>(`/cleanup/review/${id}/reject`, {
        body: { lock_song: lockSong, only },
        method: 'POST',
    });

/** Look the card's songs up again, every source asked afresh. New cards replace it; nothing is written. */
export const recheckReview = (id: number) =>
    muboxFetch<{ acoustid: (AcoustidAnswer | null)[]; reviewed: number; songs: number }>(
        `/cleanup/review/${id}/recheck`,
        { method: 'POST' },
    );

export const acceptAlbumReview = (id: number, action: 'apply' | 'keep' | 'unlock') =>
    muboxFetch<unknown>(`/cleanup/review/${id}/accept`, {
        body: { choice: { action } },
        method: 'POST',
    });

export const acceptAllReview = () =>
    muboxFetch<{ failed: unknown[]; songs: number }>('/cleanup/review/accept-all', {
        method: 'POST',
    });

export const undoCleanup = (target: { field?: string; run_id?: string; video_id?: string }) =>
    muboxFetch<UndoResult>('/cleanup/undo', { body: target, method: 'POST' });

export const addCleanupLock = (lock: {
    field?: string;
    name?: string;
    scope: CleanupLock['scope'];
    video_ids?: string[];
}) => muboxFetch<{ added: number }>('/cleanup/locks', { body: lock, method: 'POST' });

export const removeCleanupLock = (id: number) =>
    muboxFetch<unknown>(`/cleanup/locks/${id}`, { method: 'DELETE' });

export const runSelfTest = () =>
    muboxFetch<{ checks: SelfTestCheck[] }>('/cleanup/selftest', { method: 'POST' });

export const useUpdateCleanupSettings = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (changes: CleanupSettingsChange) =>
            muboxFetch<CleanupSettings>('/cleanup/settings', { body: changes, method: 'PUT' }),
        onSuccess: (data) => {
            queryClient.setQueryData(cleanupKeys.settings(), data);
            queryClient.invalidateQueries({ queryKey: cleanupKeys.names() });
        },
    });
};

export type ListeningEvent = 'complete' | 'play' | 'skip';

/** Local listening data: saved on this PC by the backend, never sent anywhere. */
export const logListening = (event: {
    duration?: null | number;
    event: ListeningEvent;
    position?: number;
    song_id: string;
}) => muboxFetch<{ saved: boolean }>('/listening/events', { body: event, method: 'POST' });

export const clearListening = () =>
    muboxFetch<{ deleted: number }>('/listening', { method: 'DELETE' });

/** Saves the listening data as a file through the browser's download. */
export const exportListening = async (format: 'csv' | 'json') => {
    const blob = await muboxFetchBlob('/listening/export', { format });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mubox-listening.${format}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
