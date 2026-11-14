import i18n from 'i18next';
import { nanoid } from 'nanoid/non-secure';

import { api } from '/@/renderer/api';
import {
    collectionId,
    finishListeners,
    isOfflineMode,
    offlineBridge,
    offlineKey,
    setLikedAuto,
    useOfflineStore,
} from '/@/renderer/features/offline/offline-store';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { OfflineCollection, OfflineKeepItem, OfflineProgress } from '/@/shared/types/offline-types';

/**
 * Downloads, the Spotify way: an album, a playlist or the liked songs is downloaded as a collection
 * and kept in step with the server; a song can also be downloaded on its own. A song stays on this PC
 * for as long as anything still wants it (the main process counts the reasons).
 */

export type CollectionKind = OfflineCollection['kind'];

const LIKED_NAME = 'Liked songs';

// --- the queue: one copy runs at a time, the rest wait their turn ---

let chain: Promise<unknown> = Promise.resolve();

const setPending = (update: (pending: string[]) => string[]) =>
    useOfflineStore.setState((state) => ({ pending: update(state.pending) }));

const enqueue = (reason: string, task: () => Promise<void>) => {
    setPending((pending) => [...pending, reason]);
    chain = chain
        .then(task)
        .catch((error) => console.error('Download failed', error))
        .finally(() =>
            setPending((pending) => {
                const at = pending.indexOf(reason);
                return at < 0 ? pending : pending.filter((_, i) => i !== at);
            }),
        );
    return chain;
};

const keepItems = (songs: Song[]): OfflineKeepItem[] =>
    songs.map((song) => ({
        coverKey: song.albumId || song.id,
        coverUrl:
            api.controller.getImageUrl({
                apiClientProps: { serverId: song._serverId },
                query: {
                    id: song.imageId || song.albumId || song.id,
                    itemType: LibraryItem.SONG,
                    size: 600,
                },
            }) || null,
        downloadUrl: api.controller.getDownloadUrl({
            apiClientProps: { serverId: song._serverId },
            query: { id: song.id },
        }),
        serverId: song._serverId,
        song: song as unknown as Record<string, any>,
    }));

/** Copies the songs for `reason` and resolves when that job has ended. */
const runKeep = async (songs: Song[], reason: string): Promise<null | OfflineProgress> => {
    if (!offlineBridge || songs.length === 0) return null;
    const jobId = nanoid();
    const finished = new Promise<OfflineProgress>((resolve) => finishListeners.set(jobId, resolve));
    await offlineBridge.keep(jobId, keepItems(songs), reason);
    return finished;
};

const needsServer = () => {
    if (!isOfflineMode()) return false;
    toast.info({ message: i18n.t('mubox.offline.needsServer') });
    return true;
};

const lacking = (songs: Song[], reason: string) => {
    const { entries } = useOfflineStore.getState();
    return songs.filter(
        (song) => !entries[offlineKey(song._serverId, song.id)]?.reasons.includes(reason),
    );
};

// --- single songs ---

export const downloadSongs = async (songs: Song[]) => {
    if (!offlineBridge || songs.length === 0 || needsServer()) return;
    const todo = lacking(songs, 'song');
    if (todo.length === 0) return;
    toast.info({ message: i18n.t('mubox.offline.started', { count: todo.length }) });
    await enqueue('song', async () => {
        const result = await runKeep(todo, 'song');
        if (result?.status === 'done') {
            toast.success({ message: i18n.t('mubox.offline.done', { count: todo.length }) });
        }
    });
};

export const removeSongDownloads = async (songs: Song[]) => {
    if (!offlineBridge) return;
    const keys = songs.map((song) => offlineKey(song._serverId, song.id));
    const count = await offlineBridge.release('song', keys);
    toast.success({ message: i18n.t('mubox.offline.removed', { count }) });
};

// --- collections: albums, playlists, liked songs ---

/** The songs a collection has on the server right now. */
const fetchCollectionSongs = async (
    kind: CollectionKind,
    serverId: string,
    itemId: string,
): Promise<Song[]> => {
    const apiClientProps = { serverId };
    if (kind === 'album') {
        const album = await api.controller.getAlbumDetail({
            apiClientProps,
            query: { id: itemId },
        });
        return album?.songs ?? [];
    }
    if (kind === 'playlist') {
        const list = await api.controller.getPlaylistSongList({
            apiClientProps,
            query: { id: itemId },
        });
        return list?.items ?? [];
    }
    // liked songs: page through the favourites
    const songs: Song[] = [];
    const PAGE = 500;
    for (let startIndex = 0; ; startIndex += PAGE) {
        const page = await api.controller.getSongList({
            apiClientProps,
            query: {
                favorite: true,
                limit: PAGE,
                sortBy: SongListSort.NAME,
                sortOrder: SortOrder.ASC,
                startIndex,
            },
        });
        songs.push(...page.items);
        if (page.items.length < PAGE) break;
    }
    return songs;
};

const getCollection = (id: string) => useOfflineStore.getState().collections[id];

/** Download an album, a playlist or the liked songs; it is remembered and kept in sync. */
export const downloadCollection = async (
    meta: { itemId?: string; kind: CollectionKind; name: string; serverId: string },
    knownSongs?: Song[],
) => {
    if (!offlineBridge || needsServer()) return;
    const itemId = meta.itemId ?? meta.kind;
    const id = collectionId(meta.serverId, meta.kind, itemId);
    const songs = knownSongs ?? (await fetchCollectionSongs(meta.kind, meta.serverId, itemId));
    await offlineBridge.setCollection({
        id,
        kind: meta.kind,
        name: meta.name,
        serverId: meta.serverId,
        songIds: songs.map((song) => song.id),
        syncedAt: Date.now(),
    });
    await enqueue(id, async () => {
        const result = await runKeep(lacking(songs, id), id);
        if (result?.status === 'done') {
            toast.success({ message: i18n.t('mubox.offline.collectionDone', { name: meta.name }) });
        }
    });
};

/** Stop downloading a collection and delete what nothing else keeps. */
export const removeCollection = async (id: string) => {
    if (!offlineBridge) return;
    const { job } = useOfflineStore.getState();
    if (job?.reason === id) offlineBridge.cancel(job.jobId);
    const count = await offlineBridge.deleteCollection(id);
    toast.success({ message: i18n.t('mubox.offline.removed', { count }) });
};

/** A downloaded collection matches the server again: new songs come, removed songs go (unless needed). */
export const syncCollection = async (collection: OfflineCollection) => {
    if (!offlineBridge || isOfflineMode() || syncing.has(collection.id)) return;
    syncing.add(collection.id);
    try {
        let songs: Song[];
        try {
            songs = await fetchCollectionSongs(
                collection.kind,
                collection.serverId,
                collection.id.split(':').slice(2).join(':'),
            );
        } catch {
            // the server is not answering: try again at the next sync
            return;
        }

        const current = new Set(songs.map((song) => song.id));
        const removed = collection.songIds.filter((songId) => !current.has(songId));
        if (removed.length > 0) {
            await offlineBridge.release(
                collection.id,
                removed.map((songId) => offlineKey(collection.serverId, songId)),
            );
        }
        const missing = lacking(songs, collection.id);
        const changed = removed.length > 0 || songs.some((s) => !collection.songIds.includes(s.id));
        if (changed) {
            await offlineBridge.setCollection({
                ...collection,
                songIds: songs.map((song) => song.id),
                syncedAt: Date.now(),
            });
        }
        if (missing.length > 0) {
            await enqueue(collection.id, async () => {
                await runKeep(missing, collection.id);
            });
        }
    } finally {
        syncing.delete(collection.id);
    }
};

const syncing = new Set<string>();

export const syncCollectionById = (id: string) => {
    const collection = getCollection(id);
    return collection ? syncCollection(collection) : Promise.resolve();
};

// --- liked songs: one switch, in Settings and in the Favorites header ---

const likedId = (serverId: string) => collectionId(serverId, 'liked');

export const enableLikedDownloads = async (serverId: string) => {
    setLikedAuto(true);
    await downloadCollection({ kind: 'liked', name: LIKED_NAME, serverId });
};

export const disableLikedDownloads = async () => {
    setLikedAuto(false);
    const { collections } = useOfflineStore.getState();
    for (const collection of Object.values(collections)) {
        if (collection.kind === 'liked') await offlineBridge?.deleteCollection(collection.id);
    }
};

/** After a like or an unlike: the liked collection catches up (debounced, so a burst of likes is one sync). */
let likedTimer: null | ReturnType<typeof setTimeout> = null;
export const syncLikedSoon = (serverId: string) => {
    if (!offlineBridge || !useOfflineStore.getState().likedAuto) return;
    if (likedTimer) clearTimeout(likedTimer);
    likedTimer = setTimeout(async () => {
        likedTimer = null;
        const existing = getCollection(likedId(serverId));
        if (existing) await syncCollection(existing);
        else await downloadCollection({ kind: 'liked', name: LIKED_NAME, serverId });
    }, 1500);
};

/** Everything downloaded for a server catches up with it: at start, and when the connection returns. */
export const syncServer = async (serverId: string) => {
    if (!offlineBridge || isOfflineMode()) return;
    const { collections, likedAuto } = useOfflineStore.getState();
    for (const collection of Object.values(collections)) {
        if (collection.serverId === serverId) await syncCollection(collection);
    }
    if (likedAuto && !collections[likedId(serverId)]) {
        await downloadCollection({ kind: 'liked', name: LIKED_NAME, serverId });
    }
};

/** Remove every download and every collection. Liked downloads stop too: they would come straight back. */
export const removeAllDownloads = async () => {
    if (!offlineBridge) return;
    setLikedAuto(false);
    const count = await offlineBridge.removeAll();
    toast.success({ message: i18n.t('mubox.offline.removed', { count }) });
};

/** For the menus: download or remove an album or playlist known only by its id. */
export const downloadCollectionById = async (
    kind: 'album' | 'playlist',
    serverId: string,
    itemId: string,
) => {
    try {
        const apiClientProps = { serverId };
        const name =
            kind === 'album'
                ? (await api.controller.getAlbumDetail({ apiClientProps, query: { id: itemId } }))
                      ?.name
                : (
                      await api.controller.getPlaylistDetail({
                          apiClientProps,
                          query: { id: itemId },
                      })
                  )?.name;
        await downloadCollection({ itemId, kind, name: name || itemId, serverId });
    } catch (error) {
        toast.error({ message: (error as Error)?.message ?? String(error) });
    }
};
