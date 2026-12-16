import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { api } from '/@/renderer/api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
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

/**
 * Opens a downloaded song in the library: its album, with the song selected and in view. The song is found
 * by name in Navidrome, then by the video id in its file name, so a song with the same name is never taken.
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
            // the name in the file first: it is the song's title tag, which is what Navidrome searches
            const names = [titleFromPath(job.library_path), job.title, job.video_title];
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
                song = findByVideoId(found?.items ?? [], job.video_id);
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
