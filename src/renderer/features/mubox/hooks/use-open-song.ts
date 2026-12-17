import type { HighlightSongState } from '/@/renderer/features/mubox/downloader/use-open-in-library';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { api } from '/@/renderer/api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { fetchTrackDetail } from '/@/renderer/features/mubox/api/mubox-api';
import { resolvePaths } from '/@/renderer/features/mubox/lib/resolve-songs';
import { findByVideoId } from '/@/renderer/features/mubox/lib/video-id';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer } from '/@/renderer/store';
import { toast } from '/@/shared/components/toast/toast';
import { Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';

/**
 * The Navidrome song of each video found so far. Navidrome keeps a song's id when its tags change
 * at the same path, so the link still works after an edit; the album id changes, so it is read
 * again each time.
 */
const songIds = new Map<string, string>();

export interface OpenSongTarget {
    /** other names the song had or may have now (before and after an edit), to search by */
    names?: (null | string | undefined)[];
    videoId: string;
}

const NAME_SEARCH = {
    limit: 50,
    sortBy: SongListSort.NAME,
    sortOrder: SortOrder.ASC,
    startIndex: 0,
};

/** The Navidrome song that is this video's main file, among songs found by name. */
const pick = async (songs: Song[], videoId: string): Promise<Song | undefined> => {
    const byName = findByVideoId(songs, videoId);
    if (byName) return byName;
    const known = await resolvePaths(songs.map((song) => song.path ?? ''));
    const mine = songs.filter((song) => song.path && known[song.path]?.video_id === videoId);
    return mine.find((song) => known[song.path ?? '']?.kind !== 'copy') ?? mine[0];
};

/**
 * Opens a song in the library: its album, with the song selected and in view. The song is found by
 * its Navidrome id once known, otherwise by name and then by the video id mubox gives its file, so
 * another song with the same name is never taken.
 */
export const useOpenSong = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const server = useCurrentServer();
    const [opening, setOpening] = useState<null | string>(null);

    const find = async ({ names = [], videoId }: OpenSongTarget, serverId: string) => {
        const known = songIds.get(videoId);
        if (known) {
            try {
                const song = await api.controller.getSongDetail({
                    apiClientProps: { serverId },
                    query: { id: known },
                });
                if (song?.albumId) return song;
            } catch {
                // gone from Navidrome (trashed, or moved to a new id): look for it again
            }
            songIds.delete(videoId);
        }

        // the title the file has now first: it is what Navidrome searches once it has seen the edit
        const current = await fetchTrackDetail(videoId)
            .then((detail) => detail.tags.title)
            .catch(() => null);
        for (const searchTerm of new Set(
            [current, ...names].filter((name): name is string => !!name),
        )) {
            const found = await api.controller.getSongList({
                apiClientProps: { serverId },
                query: { ...NAME_SEARCH, searchTerm },
            });
            const song = await pick(found?.items ?? [], videoId);
            if (song) {
                songIds.set(videoId, song.id);
                return song;
            }
        }
        return undefined;
    };

    const open = async (target: OpenSongTarget, title: string) => {
        if (!server) return;
        setOpening(target.videoId);
        try {
            const song = await find(target, server.id);
            if (!song?.albumId) {
                toast.warn({ message: t('mubox.cleanup.song.notInLibrary', { title }) });
                return;
            }
            const state: HighlightSongState = { songId: song.id };
            navigate(generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: song.albumId }), {
                state,
            });
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setOpening(null);
        }
    };

    return { open, opening };
};
