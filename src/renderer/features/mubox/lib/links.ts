/**
 * Which pasted text is a YouTube video or playlist link, the same rules as mubox's urls.py (so a chip
 * means mubox will accept it). No imports on purpose: unit tested with Node's runner (links.test.ts).
 * A link to a video inside a playlist (`watch?v=X&list=Y`) is the playlist: whoever copied it from a playlist
 * or album page most likely wants that, and the Check results still let them pick single songs. Inside a mix
 * (`RD...`, the endless list YouTube makes from a song) it stays the video: that is what you get from any song
 * YouTube plays next, and the Check result offers the mix. A mix link on its own is a mix. A private list or a
 * personal mix cannot be downloaded.
 */

export interface ParsedLink {
    id: string;
    kind: 'mix' | 'playlist' | 'video';
    /** the link as mubox's Check gets it */
    url: string;
}

const HOSTS = new Set([
    'm.youtube.com',
    'music.youtube.com',
    'www.youtube.com',
    'youtu.be',
    'youtube.com',
]);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,}$/;
// RDCLAK5uy_: a playlist YouTube Music made, not a mix
const PLAYLIST_PREFIXES = ['PL', 'OLAK5uy_', 'UU', 'FL', 'RDCLAK5uy_'];
const PERSONAL_MIXES = ['RDMM', 'RDTMAK5uy_'];
const VIDEO_PATHS = new Set(['embed', 'live', 'shorts']);

const video = (id: null | string | undefined): null | ParsedLink =>
    id && VIDEO_ID.test(id)
        ? { id, kind: 'video', url: `https://www.youtube.com/watch?v=${id}` }
        : null;

export const isMix = (id: string) =>
    id.startsWith('RD') && !PLAYLIST_PREFIXES.some((prefix) => id.startsWith(prefix));

/** The song a mix grew from, when its id names it: RD<id> or RDAMVM<id>. */
const mixSeed = (id: string) =>
    ['RDAMVM', 'RD']
        .filter((prefix) => id.startsWith(prefix))
        .map((prefix) => id.slice(prefix.length))
        .find((rest) => VIDEO_ID.test(rest));

/** A list mubox can read; for a mix, `seed` is the song it grew from (mubox reads a mix from that song's page). */
const playlist = (raw: null | string | undefined, seed?: string): null | ParsedLink => {
    if (!raw || ['LL', 'LM', 'WL'].includes(raw)) return null;
    if (PERSONAL_MIXES.some((prefix) => raw.startsWith(prefix))) return null;
    const id = raw.startsWith('VL') ? raw.slice(2) : raw;
    if (!PLAYLIST_ID.test(id)) return null;
    const url = `https://www.youtube.com/playlist?list=${id}`;
    if (isMix(id)) {
        const song = seed && VIDEO_ID.test(seed) ? seed : mixSeed(id);
        return { id, kind: 'mix', url: song ? `${url}&v=${song}` : url };
    }
    if (!PLAYLIST_PREFIXES.some((prefix) => id.startsWith(prefix))) return null;
    return { id, kind: 'playlist', url };
};

/** A list inside a video link: the playlist, but never a mix (see the top of this file). */
const listOfVideo = (raw: null | string | undefined) => {
    const link = playlist(raw);
    return link?.kind === 'playlist' ? link : null;
};

/** The video or playlist in one pasted word, or null when mubox would not accept it. */
export function parseLink(raw: string): null | ParsedLink {
    const text = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw.trim())
        ? raw.trim()
        : `https://${raw.trim()}`;
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }
    if (!['http:', 'https:'].includes(url.protocol) || !HOSTS.has(url.hostname.toLowerCase())) {
        return null;
    }
    const segments = url.pathname.split('/').filter(Boolean);
    // a trailing slash pasted after the query ends up inside the last value
    const v = url.searchParams.get('v')?.replace(/\/+$/, '');
    const list = url.searchParams.get('list')?.replace(/\/+$/, '');

    const inList = listOfVideo(list);
    if (url.hostname.toLowerCase() === 'youtu.be')
        return video(segments[0]) && (inList ?? video(segments[0]));
    const head = segments[0] ?? '';
    if (head === 'watch')
        return v !== undefined ? video(v) && (inList ?? video(v)) : playlist(list);
    if (VIDEO_PATHS.has(head)) return video(segments[1]);
    // `&v=` on a playlist link is mubox's own way to name a mix's song
    if (head === 'playlist') return playlist(list, v);
    return null;
}
