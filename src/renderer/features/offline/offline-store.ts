import i18n from 'i18next';
import isElectron from 'is-electron';
import { createWithEqualityFn } from 'zustand/traditional';

import { isLocalApp } from '/@/renderer/features/local-library/is-local-app';
import '/@/renderer/features/mubox/i18n/register';
import { queryClient } from '/@/renderer/lib/react-query';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';
import {
    OfflineCollection,
    OfflineEntry,
    OfflineMoveProgress,
    OfflineProgress,
    offlineUrl,
} from '/@/shared/types/offline-types';

/**
 * Renderer side of the downloads (desktop only). The index lives in the main process
 * (features/core/offline); this store mirrors it so lists, the player and the offline API controller
 * (api/offline) can ask synchronously.
 */

export const offlineBridge = isElectron() ? window.api?.offline : null;

const LIKED_KEY = 'mubox_download_liked';

const readLocal = (key: string, fallback: string) => {
    try {
        return localStorage.getItem(key) ?? fallback;
    } catch {
        return fallback;
    }
};
const writeLocal = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // storage unavailable: the choice just is not remembered
    }
};

interface OfflineState {
    collections: Record<string, OfflineCollection>;
    entries: Record<string, OfflineEntry>;
    job: null | OfflineProgress;
    /** Liking a song downloads it, unliking removes it (Settings and the Favorites header are this one state). */
    likedAuto: boolean;
    /** progress of moving the download folder */
    moving: null | OfflineMoveProgress;
    /** The current server cannot be reached and has downloads: the pages show what is downloaded. */
    offline: boolean;
    /** reasons (collection ids or 'song') waiting for their turn to download */
    pending: string[];
}

export const useOfflineStore = createWithEqualityFn<OfflineState>()(() => ({
    collections: {},
    entries: {},
    job: null,
    likedAuto: readLocal(LIKED_KEY, 'false') === 'true',
    moving: null,
    offline: false,
    pending: [],
}));

// the local app has every song on this PC already: nothing to download for offline listening
export const isOfflineSupported = Boolean(offlineBridge) && !isLocalApp;

export const offlineKey = (serverId: string, songId: string) => `${serverId}/${songId}`;

export const collectionId = (
    serverId: string,
    kind: 'album' | 'liked' | 'playlist',
    itemId: string = kind,
) => `${serverId}:${kind}:${itemId}`;

export const getOfflineEntry = (song: Pick<Song, '_serverId' | 'id'>) =>
    useOfflineStore.getState().entries[offlineKey(song._serverId, song.id)];

/** True while the current server cannot be reached and the pages show downloaded music instead. */
export const isOfflineMode = () => useOfflineStore.getState().offline;

export const hasKeptSongs = (serverId?: string) =>
    Object.values(useOfflineStore.getState().entries).some(
        (entry) => !serverId || entry.serverId === serverId,
    );

export const useEntry = (song: Pick<Song, '_serverId' | 'id'> | undefined) =>
    useOfflineStore((state) =>
        song ? state.entries[offlineKey(song._serverId, song.id)] : undefined,
    );

export const useIsKept = (song: Pick<Song, '_serverId' | 'id'> | undefined) =>
    Boolean(useEntry(song));

export type DownloadState = 'downloaded' | 'downloading' | 'none';

/** The state of a downloaded collection, for the header toggle. */
export const useCollectionState = (id: string): DownloadState =>
    useOfflineStore((state) => {
        if (state.job?.status === 'running' && state.job.reason === id) return 'downloading';
        if (state.pending.includes(id)) return 'downloading';
        return state.collections[id] ? 'downloaded' : 'none';
    });

/** 0 to 1 while that collection is the one being copied, else null. */
export const useCollectionProgress = (id: string): null | number =>
    useOfflineStore((state) => {
        const job = state.job;
        if (!job || job.reason !== id || job.total === 0) return null;
        const part = job.bytesTotal > 0 ? job.bytes / job.bytesTotal : 0;
        return Math.min(1, (job.done + part) / job.total);
    });

/** A kept song as the player wants it: the cover comes from the local copy. */
export const entryToSong = (entry: OfflineEntry): Song => {
    const song = entry.song as Song;
    return {
        ...song,
        imageUrl: entry.cover ? offlineUrl('cover', entry.serverId, entry.songId) : song.imageUrl,
    };
};

/** Every kept song of one server, in no particular order. */
export const getKeptSongs = (serverId: string): Song[] =>
    Object.values(useOfflineStore.getState().entries)
        .filter((entry) => entry.serverId === serverId)
        .map(entryToSong);

/** The downloaded collections of one server (optionally of one kind). */
export const getKeptCollections = (serverId: string, kind?: OfflineCollection['kind']) =>
    Object.values(useOfflineStore.getState().collections).filter(
        (collection) => collection.serverId === serverId && (!kind || collection.kind === kind),
    );

/** The downloaded songs of a collection, in the collection's order. */
export const getCollectionSongs = (collection: OfflineCollection): Song[] => {
    const { entries } = useOfflineStore.getState();
    return collection.songIds
        .map((songId) => entries[offlineKey(collection.serverId, songId)])
        .filter(Boolean)
        .map(entryToSong);
};

// image id (a song's cover id, its album or one of its artists) -> a local cover, for images that only know an id
const coverIndex = new Map<string, string>();

/** Local cover for an image id of a kept song, album or artist, if one was saved. */
export const getOfflineCoverUrl = (serverId: string | undefined, id: string) =>
    serverId ? coverIndex.get(offlineKey(serverId, id)) : undefined;

export const refreshOffline = async () => {
    if (!offlineBridge) return;
    const { collections, entries } = await offlineBridge.state();
    coverIndex.clear();
    for (const entry of entries) {
        if (!entry.cover) continue;
        const local = offlineUrl('cover', entry.serverId, entry.songId);
        const song = entry.song as Song;
        const ids = [
            song.imageId,
            song.albumId,
            ...(song.albumArtists ?? []).map((artist) => artist.id),
            ...(song.artists ?? []).map((artist) => artist.id),
        ];
        for (const id of ids) {
            const key = id ? offlineKey(entry.serverId, String(id)) : null;
            if (key && !coverIndex.has(key)) coverIndex.set(key, local);
        }
    }
    useOfflineStore.setState({
        collections: Object.fromEntries(collections.map((c) => [c.id, c])),
        entries: Object.fromEntries(entries.map((entry) => [entry.key, entry])),
    });
    // while offline the pages show what is downloaded: refresh them when that changes
    if (isOfflineMode()) queryClient.invalidateQueries();
};

/** The current server is unreachable (or reachable again): the pages switch between its library and its downloads. */
export const setOffline = (offline: boolean) => {
    if (useOfflineStore.getState().offline === offline) return;
    useOfflineStore.setState({ offline });
    // open pages refetch from the other source; cached lists of the old one are dropped
    queryClient.resetQueries();
};

export const setLikedAuto = (on: boolean) => {
    writeLocal(LIKED_KEY, String(on));
    useOfflineStore.setState({ likedAuto: on });
};

const errorMessage = (progress: OfflineProgress) => {
    switch (progress.error) {
        case 'disk-full':
            return i18n.t('mubox.offline.errors.diskFull');
        case 'http':
            return i18n.t('mubox.offline.errors.http', { detail: progress.errorDetail });
        case 'unreachable':
            return i18n.t('mubox.offline.errors.unreachable');
        default:
            return i18n.t('mubox.offline.errors.unknown', { detail: progress.errorDetail });
    }
};

/** Callbacks of jobs waiting for their last progress event (see downloads.ts). */
export const finishListeners = new Map<string, (progress: OfflineProgress) => void>();

if (offlineBridge) {
    refreshOffline();
    offlineBridge.onChange(refreshOffline);
    offlineBridge.onMoveProgress((moving) => {
        useOfflineStore.setState({ moving: moving.done >= moving.total ? null : moving });
    });
    offlineBridge.onProgress((progress) => {
        const finished = progress.status !== 'running';
        useOfflineStore.setState({ job: finished ? null : progress });
        if (!finished) return;
        finishListeners.get(progress.jobId)?.(progress);
        finishListeners.delete(progress.jobId);
        if (progress.status === 'error') toast.error({ message: errorMessage(progress) });
    });
}

export const cancelDownload = () => {
    const job = useOfflineStore.getState().job;
    if (offlineBridge && job) offlineBridge.cancel(job.jobId);
};
