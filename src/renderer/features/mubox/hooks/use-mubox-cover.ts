import { useEffect, useState } from 'react';

import { muboxFetchBlob } from '/@/renderer/features/mubox/api/client';
import { useCoverVersion } from '/@/renderer/features/mubox/lib/cover-version';

/**
 * Covers are loaded with the same sign-in header as every other mubox call and shown from a local
 * blob URL. An <img src> pointing at the server could only authenticate with a cookie, which a
 * desktop app on another origin does not send, and a cross-origin image would also taint the cover
 * editor's canvas.
 */
const loaded = new Map<string, Promise<string>>();
const MAX_PARALLEL = 6;
let running = 0;
const waiting: (() => void)[] = [];

const turn = async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
        return await task();
    } finally {
        running -= 1;
        waiting.shift()?.();
    }
};

const coverBlobUrl = (videoId: string, version: string): Promise<string> => {
    const key = `${videoId}|${version}`;
    let promise = loaded.get(key);
    if (!promise) {
        promise = turn(() =>
            muboxFetchBlob(`/tracks/${encodeURIComponent(videoId)}/cover`, {
                v: version || undefined,
            }),
        ).then((blob) => URL.createObjectURL(blob));
        // a failure (no cover yet, server down) is not remembered
        promise.catch(() => loaded.delete(key));
        loaded.set(key, promise);
    }
    return promise;
};

/** The track's current cover as a local URL: `src` once loaded, `failed` when it has none. */
export const useMuboxCoverSrc = (videoId: string | undefined) => {
    const version = useCoverVersion(videoId ?? '');
    const [state, setState] = useState<{ failed: boolean; key: string; src: null | string }>({
        failed: false,
        key: '',
        src: null,
    });
    const key = `${videoId}|${version}`;

    useEffect(() => {
        if (!videoId) return undefined;
        let active = true;
        coverBlobUrl(videoId, version).then(
            (src) => active && setState({ failed: false, key, src }),
            () => active && setState({ failed: true, key, src: null }),
        );
        return () => {
            active = false;
        };
    }, [key, version, videoId]);

    // a state from an older version of the cover is not shown
    return state.key === key ? state : { failed: false, key, src: null };
};
