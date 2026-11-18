/**
 * Which pasted text is a YouTube video or playlist link, the same rules as mubox's urls.py (so a chip
 * means mubox will accept it). No imports on purpose: unit tested with Node's runner (links.test.ts).
 * A link to a video inside a playlist (`watch?v=X&list=Y`) is the playlist: whoever copied it from a playlist
 * or album page most likely wants that, and the Check results still let them pick single songs. A mix or a
 * private list cannot be downloaded, so then it is the video.
 */

export interface ParsedLink {
    id: string;
    kind: 'playlist' | 'video';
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
const PLAYLIST_PREFIXES = ['PL', 'OLAK5uy_', 'UU', 'FL'];
const VIDEO_PATHS = new Set(['embed', 'live', 'shorts']);

const video = (id: null | string | undefined): null | ParsedLink =>
    id && VIDEO_ID.test(id)
        ? { id, kind: 'video', url: `https://www.youtube.com/watch?v=${id}` }
        : null;

const playlist = (raw: null | string | undefined): null | ParsedLink => {
    if (!raw || ['LL', 'LM', 'WL'].includes(raw) || raw.startsWith('RD')) return null;
    const id = raw.startsWith('VL') ? raw.slice(2) : raw;
    if (!PLAYLIST_ID.test(id) || !PLAYLIST_PREFIXES.some((prefix) => id.startsWith(prefix)))
        return null;
    return { id, kind: 'playlist', url: `https://www.youtube.com/playlist?list=${id}` };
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

    const inList = playlist(list);
    if (url.hostname.toLowerCase() === 'youtu.be')
        return video(segments[0]) && (inList ?? video(segments[0]));
    const head = segments[0] ?? '';
    if (head === 'watch') return v !== undefined ? video(v) && (inList ?? video(v)) : inList;
    if (VIDEO_PATHS.has(head)) return video(segments[1]);
    if (head === 'playlist') return playlist(list);
    return null;
}
