import { useQuery } from '@tanstack/react-query';

import { muboxFetch } from '/@/renderer/features/mubox/api/client';
import { ResolvedSongs, resolveVideoIds } from '/@/renderer/features/mubox/lib/video-id';

/**
 * Linking Navidrome songs to mubox tracks by asking mubox (POST /tracks/resolve) instead of reading the
 * id from the file name. That also finds songs whose file name has no id, and songs mubox does not
 * know yet (put in the music folder by hand, or downloaded by another copy of the app into the same
 * folder): mubox takes those in on the way. When mubox cannot be asked, the file name is used.
 */

type ResolveResponse = { results: Record<string, { video_id: string }> };
type Song = { path?: null | string };

const CHUNK = 500; // the most paths mubox takes in one call

export async function resolveSongs(songs: Song[]): Promise<ResolvedSongs> {
    const paths = [...new Set(songs.map((song) => song.path).filter((p): p is string => !!p))];
    if (!paths.length) return resolveVideoIds(songs);
    try {
        const found: ResolveResponse['results'] = {};
        for (let start = 0; start < paths.length; start += CHUNK) {
            const { results } = await muboxFetch<ResolveResponse>('/tracks/resolve', {
                body: { paths: paths.slice(start, start + CHUNK) },
                method: 'POST',
            });
            Object.assign(found, results);
        }
        const ids: string[] = [];
        let unresolved = 0;
        for (const song of songs) {
            const id = song.path ? found[song.path]?.video_id : undefined;
            if (!id) unresolved += 1;
            else if (!ids.includes(id)) ids.push(id);
        }
        return { ids, unresolved };
    } catch {
        return resolveVideoIds(songs);
    }
}

/** The same for a menu: the file names right away, mubox's answer as soon as it comes. */
export function useResolvedSongs(songs: Song[] | undefined, enabled: boolean): ResolvedSongs {
    const list = songs ?? [];
    const paths = list.map((song) => song.path ?? '');
    const { data } = useQuery({
        enabled: enabled && paths.some(Boolean),
        queryFn: () => resolveSongs(list),
        queryKey: ['mubox', 'resolve', paths],
        staleTime: 30_000,
    });
    return data ?? resolveVideoIds(list);
}
