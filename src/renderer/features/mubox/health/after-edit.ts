import type { ReviewItem } from '/@/renderer/features/mubox/api/cleanup-api';

import {
    EditedSongs,
    markSongsEdited,
} from '/@/renderer/features/player/utils/refresh-edited-songs';
import { startScanWatch } from '/@/renderer/features/shared/hooks/use-scan-status';

/** The backend asks Navidrome to scan a quiet minute after the last tag edit. */
const BACKEND_SCAN_WAIT_MS = 120_000;

/**
 * After Library Health wrote tags: once Navidrome has read the files again, the edited songs in
 * the play queue are loaded again, so the player bar shows their new title and album.
 */
export const watchEditedSongs = (edited: EditedSongs) => {
    markSongsEdited(edited);
    startScanWatch(BACKEND_SCAN_WAIT_MS);
};

/** The songs a review card changes, as the queue may still know them. */
export const editedByCard = (item: ReviewItem): EditedSongs =>
    item.kind === 'album'
        ? { albums: [item.data.current, item.song.album], songs: [item.song] }
        : { songs: [item.song] };
