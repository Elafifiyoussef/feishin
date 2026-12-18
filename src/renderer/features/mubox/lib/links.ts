/**
 * Which pasted text is a YouTube video or playlist link, the same rules as mubox's urls.py (so a chip
 * means mubox will accept it). No imports on purpose: unit tested with Node's runner (links.test.ts).
 * A link to a video inside a playlist (`watch?v=X&list=Y`) is the playlist: whoever copied it from a playlist
 * or album page most likely wants that, and the Check results still let them pick single songs. The same goes
 * for a mix (`RD...`, the endless list YouTube makes from a song): the video is the song the mix is read from,
 * so it comes first. Only a private list or a personal mix, which cannot be downloaded, leaves the video alone.
 * A YouTube Music album page (`music.youtube.com/browse/MPREb_...`) is a playlist: mubox's Check reads it as the
 * album's own playlist. A Spotify playlist, album or song link is its own kind (mubox reads only its song information,
 * ADR-0014); a short share link (spotify.link, spoti.fi) is one too, with no type until Check follows it.
 */

export interface ParsedLink {
    id: string;
    kind: 'mix' | 'playlist' | 'spotify' | 'video';
    /** spotify only: playlist, album or track; none for a short share link, which only Check can follow */
    spotifyType?: SpotifyType;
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
// music.youtube.com/browse/<id>: an album's page
const ALBUM_PAGE = /^MPREb_[A-Za-z0-9_-]+$/;
const SPOTIFY_HOSTS = new Set(['open.spotify.com', 'play.spotify.com']);
const SPOTIFY_SHORT_HOSTS = new Set(['spoti.fi', 'spotify.link']);
const SHORT_CODE = /^[A-Za-z0-9_-]{3,40}$/;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_TYPES = ['album', 'playlist', 'track'] as const;
type SpotifyType = (typeof SPOTIFY_TYPES)[number];

const spotify = (type: string | undefined, id: string | undefined): null | ParsedLink =>
    type && id && (SPOTIFY_TYPES as readonly string[]).includes(type) && SPOTIFY_ID.test(id)
        ? {
              id,
              kind: 'spotify',
              spotifyType: type as SpotifyType,
              url: `https://open.spotify.com/${type}/${id}`,
          }
        : null;

/** open.spotify.com/<type>/<id>, with or without /intl-xx/ or /embed/ (spotify:<type>:<id> is read above). */
const parseSpotify = (url: URL): null | ParsedLink => {
    let segments = url.pathname.split('/').filter(Boolean);
    if (segments[0]?.startsWith('intl-')) segments = segments.slice(1);
    if (segments[0] === 'embed') segments = segments.slice(1);
    return spotify(segments[0], segments[1]);
};

/** spotify.link/<code> or spoti.fi/<code>: what it stands for is only known once mubox follows it. */
const spotifyShort = (url: URL): null | ParsedLink => {
    const segments = url.pathname.split('/').filter(Boolean);
    const host = url.hostname.toLowerCase();
    return segments.length === 1 && SHORT_CODE.test(segments[0])
        ? { id: segments[0], kind: 'spotify', url: `https://${host}/${segments[0]}` }
        : null;
};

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

/** A pasted word as a URL on one of `hosts`, or null when it is not one. */
const urlOn = (raw: string, hosts: Set<string>): null | URL => {
    const text = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw.trim())
        ? raw.trim()
        : `https://${raw.trim()}`;
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }
    if (!['http:', 'https:'].includes(url.protocol) || !hosts.has(url.hostname.toLowerCase())) {
        return null;
    }
    return url;
};

/** A pasted word as a YouTube URL, or null when it is not one. */
const youtubeUrl = (raw: string) => urlOn(raw, HOSTS);

/** A link to a personal mix (My Mix), which YouTube only builds for the signed-in account. */
export const isPersonalMix = (raw: string) => {
    const list = youtubeUrl(raw)?.searchParams.get('list');
    return !!list && PERSONAL_MIXES.some((prefix) => list.startsWith(prefix));
};

/** The video or playlist in one pasted word, or null when mubox would not accept it. */
export function parseLink(raw: string): null | ParsedLink {
    if (/^spotify:/i.test(raw.trim())) {
        const [, type, id] = raw.trim().split(':');
        return spotify(type, id);
    }
    const spotifyUrl = urlOn(raw, SPOTIFY_HOSTS);
    if (spotifyUrl) return parseSpotify(spotifyUrl);
    const shortUrl = urlOn(raw, SPOTIFY_SHORT_HOSTS);
    if (shortUrl) return spotifyShort(shortUrl);
    const url = youtubeUrl(raw);
    if (!url) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    // a trailing slash pasted after the query ends up inside the last value
    const v = url.searchParams.get('v')?.replace(/\/+$/, '');
    const list = url.searchParams.get('list')?.replace(/\/+$/, '');

    // a video inside a list is the list; inside a mix, the mix is read from that video
    const inList = (id: string | undefined) => video(id) && (playlist(list, id) ?? video(id));
    if (url.hostname.toLowerCase() === 'youtu.be') return inList(segments[0]);
    const head = segments[0] ?? '';
    if (head === 'watch') return v !== undefined ? inList(v) : playlist(list);
    if (VIDEO_PATHS.has(head)) return video(segments[1]);
    // `&v=` on a playlist link is mubox's own way to name a mix's song
    if (head === 'playlist') return playlist(list, v);
    // a YouTube Music album page, or a playlist's page (VL<id>)
    if (head === 'browse' && url.hostname.toLowerCase() === 'music.youtube.com') {
        const page = segments[1] ?? '';
        if (ALBUM_PAGE.test(page))
            return { id: page, kind: 'playlist', url: `https://music.youtube.com/browse/${page}` };
        return page.startsWith('VL') ? playlist(page) : null;
    }
    return null;
}
