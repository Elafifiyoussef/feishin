import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { api } from '/@/renderer/api';
import { getMuboxErrorMessage, muboxFetch } from '/@/renderer/features/mubox/api/client';
import { Job } from '/@/renderer/features/mubox/api/types';
import { findByVideoId, titleFromPath } from '/@/renderer/features/mubox/lib/video-id';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer } from '/@/renderer/store';
import { toast } from '/@/shared/components/toast/toast';
import { SongListSort, SortOrder } from '/@/shared/types/domain-types';

/** What the album page reads to select and show one of its songs (see use-highlight-song). */
export interface HighlightSongState {
    songId: string;
}

type ResolveResponse = { results: Record<string, { video_id: string }> };

/**
 * The song among these that is this video's file. mubox says which video each path is (the same lookup as the rest of
 * the app, since file names no longer carry the id); a file named by an older version still has it in its name.
 */
const songOfVideo = async <T extends { path?: null | string }>(songs: T[], videoId: string) => {
    const paths = [...new Set(songs.map((song) => song.path).filter((p): p is string => !!p))];
    if (paths.length) {
        try {
            const { results } = await muboxFetch<ResolveResponse>('/tracks/resolve', {
                body: { paths },
                method: 'POST',
            });
            const song = songs.find((s) => s.path && results[s.path]?.video_id === videoId);
            if (song) return song;
        } catch {
            // mubox could not be asked: the file name is all there is
        }
    }
    return findByVideoId(songs, videoId);
};

/**
 * Opens a downloaded song in the library: its album, with the song selected and in view. The song is searched
 * in Navidrome by the title tag mubox wrote (then the file name and the YouTube title), and the result is the
 * one mubox says is this video, so a song with the same name is never taken.
 */
export const useOpenInLibrary = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const server = useCurrentServer();
    const [opening, setOpening] = useState<null | number>(null);

    const open = async (job: Job, title: string) => {
        if (!server) return;
        setOpening(job.id);
        try {
            // the title tag first: it is what Navidrome searches (a YouTube title is often longer than it)
            const names = [
                job.tag_title,
                titleFromPath(job.library_path),
                job.title,
                job.video_title,
            ];
            let song;
            for (const searchTerm of new Set(names.filter((name): name is string => !!name))) {
                const found = await api.controller.getSongList({
                    apiClientProps: { serverId: server.id },
                    query: {
                        limit: 50,
                        searchTerm,
                        sortBy: SongListSort.NAME,
                        sortOrder: SortOrder.ASC,
                        startIndex: 0,
                    },
                });
                song = await songOfVideo(found?.items ?? [], job.video_id);
                if (song) break;
            }

            if (!song?.albumId) {
                toast.warn({ message: t('mubox.downloader.activity.notInLibrary', { title }) });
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
