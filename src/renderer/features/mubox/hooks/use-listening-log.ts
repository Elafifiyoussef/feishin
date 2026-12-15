import React, { useCallback, useRef } from 'react';

import { logListening } from '/@/renderer/features/mubox/api/cleanup-api';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import { usePlayerEvents } from '/@/renderer/features/player/audio-player/hooks/use-player-events';
import { useAppStore } from '/@/renderer/store';
import { QueueSong } from '/@/shared/types/domain-types';

/** Listened this much of a song (or got this close to its end) counts as finished. */
const COMPLETE_SHARE = 0.9;
const COMPLETE_LEFT_SEC = 10;

interface Playing {
    durationSec: number;
    id: string;
    positionSec: number;
}

const send = (event: Parameters<typeof logListening>[0]) => {
    logListening(event).catch(() => {
        // listening data is a nice-to-have: a backend that cannot be reached loses the event
    });
};

/**
 * Listening data, stage 1 of the roadmap: a "play" when a song starts, then a "complete" or a
 * "skip" (with where it stopped) when the next one starts. Saved by mubox on this PC only; the
 * backend drops events while the setting is off, and nothing is sent in private mode.
 */
const useListeningLog = () => {
    const playing = useRef<null | Playing>(null);

    const finish = useCallback(() => {
        const last = playing.current;
        playing.current = null;
        if (!last) return;
        const left = last.durationSec - last.positionSec;
        const done =
            last.durationSec > 0 &&
            (last.positionSec / last.durationSec >= COMPLETE_SHARE || left <= COMPLETE_LEFT_SEC);
        send({
            duration: last.durationSec || null,
            event: done ? 'complete' : 'skip',
            position: Math.round(last.positionSec),
            song_id: last.id,
        });
    }, []);

    const onCurrentSongChange = useCallback(
        (properties: { song: QueueSong | undefined }) => {
            finish();
            const song = properties.song;
            if (!song?.id || !song._itemType.includes('song')) return;
            if (useAppStore.getState().privateMode) return;
            const durationSec = song.duration ? song.duration / 1000 : 0;
            playing.current = { durationSec, id: song.id, positionSec: 0 };
            send({ duration: durationSec || null, event: 'play', position: 0, song_id: song.id });
        },
        [finish],
    );

    const onPlayerProgress = useCallback((properties: { timestamp: number }) => {
        if (playing.current) playing.current.positionSec = properties.timestamp;
    }, []);

    // the same song again (repeat one): the first round is over
    const onPlayerRepeated = useCallback(() => {
        const last = playing.current;
        if (!last) return;
        last.positionSec = last.durationSec;
        finish();
        playing.current = { ...last, positionSec: 0 };
        send({ duration: last.durationSec || null, event: 'play', position: 0, song_id: last.id });
    }, [finish]);

    usePlayerEvents({ onCurrentSongChange, onPlayerProgress, onPlayerRepeated }, [
        onCurrentSongChange,
        onPlayerProgress,
        onPlayerRepeated,
    ]);
};

const ListeningLogInner = () => {
    useListeningLog();
    return null;
};

/** Mounted next to the scrobble hook; does nothing unless this server has mubox. */
export const ListeningLogHook = () => {
    const { isSupported } = useMuboxAccess();
    if (!isSupported) return null;
    return React.createElement(ListeningLogInner);
};
