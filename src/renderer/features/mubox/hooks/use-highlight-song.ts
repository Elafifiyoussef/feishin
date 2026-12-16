import type { ItemListStateItemWithRequiredProperties } from '/@/renderer/components/item-list/helpers/item-list-state';
import type { ItemListHandle } from '/@/renderer/components/item-list/types';
import type { HighlightSongState } from '/@/renderer/features/mubox/downloader/use-open-in-library';

import { RefObject, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { Song } from '/@/shared/types/domain-types';

/**
 * A song opened from the Downloader lands on its album page: once the album's songs are listed, that song is
 * selected and scrolled into view, the same way a picked row looks. Only once per visit, so the person's own
 * clicks are never undone.
 */
export const useHighlightSong = (list: RefObject<ItemListHandle | null>, songs: Song[]) => {
    const location = useLocation();
    const songId = (location.state as HighlightSongState | null)?.songId;
    const shown = useRef<string | undefined>(undefined);

    useEffect(() => {
        const handle = list.current;
        if (!songId || !handle || shown.current === `${location.key}:${songId}`) return;
        const index = songs.findIndex((song) => song.id === songId);
        if (index < 0) return;
        shown.current = `${location.key}:${songId}`;
        handle.internalState.setSelected([
            songs[index] as unknown as ItemListStateItemWithRequiredProperties,
        ]);
        requestAnimationFrame(() =>
            handle.scrollToIndex(index, { align: 'center', behavior: 'smooth' }),
        );
    }, [list, location.key, songId, songs]);
};
