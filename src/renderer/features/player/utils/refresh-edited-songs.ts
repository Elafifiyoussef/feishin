import type { QueryClient } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { updateQueueSong, usePlayerStoreBase } from '/@/renderer/store/player.store';
import { QueueSong, Song, SongDetailQuery } from '/@/shared/types/domain-types';

/**
 * Songs whose tags were just written. The play queue keeps its own copy of each song, so once the
 * server has read the files again, the edited songs in the queue are loaded again: the player bar
 * then shows the new title and album, and its album link opens the album the song is on now. Only
 * those songs are loaded, never the whole queue.
 */
export interface EditedSongs {
    /** Album names as they were (an album card renames every song of the album). */
    albums?: (null | string | undefined)[];
    /** Song ids on the server (the tag editor knows them). */
    ids?: string[];
    /** Title and artist as they were (Library Health knows a song by its file, not its id). */
    songs?: { artist?: null | string; title?: null | string }[];
}

const norm = (text?: null | string) => (text ?? '').trim().toLocaleLowerCase();
const songKey = (title?: null | string, artist?: null | string) =>
    `${norm(title)}\n${norm(artist)}`;

const pending = { albums: new Set<string>(), ids: new Set<string>(), songs: new Set<string>() };

export const markSongsEdited = ({ albums = [], ids = [], songs = [] }: EditedSongs) => {
    albums.forEach((album) => norm(album) && pending.albums.add(norm(album)));
    ids.forEach((id) => pending.ids.add(id));
    songs.forEach((song) => song.title && pending.songs.add(songKey(song.title, song.artist)));
};

export const hasEditedSongs = () => pending.albums.size + pending.ids.size + pending.songs.size > 0;

export const forgetEditedSongs = () => {
    pending.albums.clear();
    pending.ids.clear();
    pending.songs.clear();
};

const wasEdited = (song: QueueSong) =>
    pending.ids.has(song.id) ||
    pending.songs.has(songKey(song.name, song.artistName)) ||
    (!!song.album && pending.albums.has(norm(song.album)));

/** At most this many songs are asked for at once. */
const PARALLEL = 4;

/** The queue's songs that match, one per song id. */
const queueSongs = (serverId: string, match: (song: QueueSong) => boolean) => {
    const found = new Map<string, QueueSong>();
    for (const song of Object.values(usePlayerStoreBase.getState().queue.songs)) {
        if (song._serverId === serverId && match(song)) found.set(song.id, song);
    }
    return [...found.values()];
};

/** Reads the songs again from the server and puts them in the queue; returns them as they are now. */
const reloadSongs = async (queryClient: QueryClient, serverId: string, songs: QueueSong[]) => {
    const fresh = new Map<string, Song>();
    for (let i = 0; i < songs.length; i += PARALLEL) {
        await Promise.all(
            songs.slice(i, i + PARALLEL).map(async (song) => {
                const query: SongDetailQuery = { id: song.id };
                try {
                    const now = await queryClient.fetchQuery({
                        queryFn: ({ signal }) =>
                            api.controller.getSongDetail({
                                apiClientProps: { serverId, signal },
                                query,
                            }),
                        queryKey: queryKeys.songs.detail(serverId, query),
                        staleTime: 0,
                    });
                    if (now) {
                        updateQueueSong(song.id, now);
                        fresh.set(song.id, now);
                    }
                } catch {
                    // a song that is gone or can't be read keeps what the queue had
                }
            }),
        );
    }
    return fresh;
};

/** Loads the edited songs of the queue again from the server, then forgets them. */
export const refreshEditedQueueSongs = async (queryClient: QueryClient, serverId: string) => {
    if (!hasEditedSongs()) return 0;
    const songs = queueSongs(serverId, wasEdited);
    forgetEditedSongs();
    const fresh = await reloadSongs(queryClient, serverId, songs);
    return fresh.size;
};

/**
 * The album a queue song that was on `albumId` is on now, or null when no song of the queue was
 * on it. The server gives an album a new id when its name changes, so an old link can be stale.
 */
export const currentAlbumOf = async (
    queryClient: QueryClient,
    serverId: string,
    albumId: string,
): Promise<null | string> => {
    const songs = queueSongs(serverId, (song) => song.albumId === albumId);
    if (songs.length === 0) return null;
    const fresh = await reloadSongs(queryClient, serverId, songs);
    return [...fresh.values()].find((song) => song.albumId)?.albumId ?? null;
};
