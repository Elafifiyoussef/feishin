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

/** Covers show as 2.5rem tiles: kept this wide, sharp up to 3x screens and light to draw. */
const THUMB = 128;

/**
 * The cover made small once, off the main thread, so a list of tiles never decodes and scales
 * full-size pictures. A picture that is small already, or can't be read, stays as it is.
 */
const thumbnail = async (blob: Blob): Promise<Blob> => {
    try {
        const full = await createImageBitmap(blob);
        if (full.width <= THUMB * 1.5) {
            full.close();
            return blob;
        }
        const height = Math.max(1, Math.round((full.height * THUMB) / full.width));
        const small = await createImageBitmap(full, {
            resizeHeight: height,
            resizeQuality: 'high',
            resizeWidth: THUMB,
        });
        full.close();
        const canvas = new OffscreenCanvas(THUMB, height);
        canvas.getContext('2d')?.drawImage(small, 0, 0);
        small.close();
        return await canvas.convertToBlob({ quality: 0.9, type: 'image/webp' });
    } catch {
        return blob;
    }
};

const coverBlobUrl = (videoId: string, version: string, small: boolean): Promise<string> => {
    const key = `${videoId}|${version}|${small ? 'thumb' : 'full'}`;
    let promise = loaded.get(key);
    if (!promise) {
        promise = turn(() =>
            muboxFetchBlob(`/tracks/${encodeURIComponent(videoId)}/cover`, {
                v: version || undefined,
            }),
        )
            .then((blob) => (small ? thumbnail(blob) : blob))
            .then((blob) => URL.createObjectURL(blob));
        // a failure (no cover yet, server down) is not remembered
        promise.catch(() => loaded.delete(key));
        loaded.set(key, promise);
    }
    return promise;
};

/**
 * The track's current cover as a local URL: `src` once loaded, `failed` when it has none. `full`:
 * the picture as it is; otherwise a small copy for a tile.
 */
export const useMuboxCoverSrc = (videoId: string | undefined, { full = false } = {}) => {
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
        coverBlobUrl(videoId, version, !full).then(
            (src) => active && setState({ failed: false, key, src }),
            () => active && setState({ failed: true, key, src: null }),
        );
        return () => {
            active = false;
        };
    }, [full, key, version, videoId]);

    // a state from an older version of the cover is not shown
    return state.key === key ? state : { failed: false, key, src: null };
};
