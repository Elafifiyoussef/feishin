import type {
    AlbumReviewItem,
    CleanupOption,
    SongReviewItem,
} from '/@/renderer/features/mubox/api/cleanup-api';

/**
 * Made-up songs for Library Health's "Show sample cards": two albums whose songs share changes, so
 * the album group cards can be seen without a cleanup run. Nothing is sent.
 */

const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#2f4f7f"/><circle cx="150" cy="150" r="90" fill="#f2c14e"/></svg>';

const COVER = `data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`;

type Fields = SongReviewItem['data']['fields'];

const option = (
    value: CleanupOption['value'],
    source: string,
    score: number,
    guess = false,
): CleanupOption => ({ guess, score, source, value });

const song = (
    id: number,
    info: SongReviewItem['song'],
    fields: Fields,
    album: string,
): SongReviewItem => ({
    created: 0,
    data: {
        acoustid: { score: 90, state: 'matched' },
        fields,
        match: { album, score: 90, title: info.title ?? '', via: 'fingerprint' },
        notes: [],
    },
    id,
    kind: 'song',
    run_id: null,
    song: info,
    video_id: `sample-${-id}`,
});

const track = (current: null | number, value: number): Fields[string] => ({
    current,
    options: [option(value, 'musicbrainz', 90)],
    why: 'score',
});

// --- an album whose songs are tagged the same way now: every shared change reads the same ----------

const STRAY_SHEEP = 'STRAY SHEEP';

/** The changes every song of STRAY SHEEP gets the same way. */
const straySheep = (): Fields => ({
    album: {
        current: 'Stray Sheep',
        options: [option(STRAY_SHEEP, 'musicbrainz', 90)],
        why: 'score',
    },
    albumartist: { current: null, options: [option('米津玄師', 'musicbrainz', 90)], why: 'score' },
    cover: {
        current: { bytes: 40_000, height: 360, sha1: 'sample', width: 480 },
        options: [option({ size: 1200, url: COVER }, 'coverart', 90)],
        why: 'score',
    },
    date: { current: '2020', options: [option('2020-08-05', 'musicbrainz', 90)], why: 'score' },
    genre: {
        current: 'jpop',
        options: [option('J-Pop', 'lastfm', 75), option('Pop', 'deezer', 60, true)],
        why: 'has genre',
    },
});

const lemon = song(
    -1,
    { album: 'Stray Sheep', artist: 'Kenshi Yonezu', title: 'Lemon (Official Video)' },
    {
        ...straySheep(),
        isrc: {
            current: null,
            options: [option('JPU901800001', 'musicbrainz', 90)],
            why: 'score',
        },
        title: {
            current: 'Lemon (Official Video)',
            options: [option('Lemon', 'musicbrainz', 90)],
            why: 'score',
        },
        track: track(1, 8),
    },
    STRAY_SHEEP,
);

const kanden = song(
    -2,
    { album: 'Stray Sheep', artist: 'Kenshi Yonezu', title: 'Kanden' },
    { ...straySheep(), track: track(null, 1) },
    STRAY_SHEEP,
);

const umiNoYuurei = song(
    -3,
    { album: 'Stray Sheep', artist: 'Kenshi Yonezu', title: 'Umi no Yuurei' },
    { ...straySheep(), track: track(null, 2) },
    STRAY_SHEEP,
);

const paprika = song(
    -4,
    { album: 'Stray Sheep', artist: 'Kenshi Yonezu', title: 'Paprika' },
    { ...straySheep(), track: track(3, 9) },
    STRAY_SHEEP,
);

// --- an album tagged three ways now: the group shows "differs per song" where they disagree -------

const SMILE = 'Smile';

const smile = (current: string, date: null | string): Fields => ({
    album: { current, options: [option(SMILE, 'musicbrainz', 86)], why: 'score' },
    albumartist: { current: null, options: [option('Eve', 'musicbrainz', 86)], why: 'score' },
    date: { current: date, options: [option('2020-02-12', 'musicbrainz', 86)], why: 'score' },
});

const kaikaiKitan = song(
    -5,
    { album: 'Kaikai Kitan', artist: 'Eve', title: 'Kaikai Kitan' },
    { ...smile('Kaikai Kitan', '2020'), track: track(1, 4) },
    SMILE,
);

const lastDance = song(
    -6,
    { album: 'smile', artist: 'Eve', title: 'Last Dance' },
    {
        ...smile('smile', null),
        // only this song has a genre suggestion, so it stays on the song's own rows
        genre: {
            current: null,
            options: [option('J-Rock', 'musicbrainz', 60, true)],
            why: 'artist genre',
        },
    },
    SMILE,
);

const bokuraMada = song(
    -7,
    { album: 'Smile (Deluxe)', artist: 'Eve', title: 'Bokura Mada Underground' },
    { ...smile('Smile (Deluxe)', '2019'), track: track(null, 7) },
    SMILE,
);

// --- songs on their own, so the filter has a card for every kind of change ---------------------------

const yoruNiKakeru = song(
    -8,
    { album: null, artist: 'Yoasobi', title: 'Yoru ni Kakeru ' },
    {
        artist: {
            current: 'Yoasobi',
            options: [option('YOASOBI', 'musicbrainz', 88)],
            why: 'score',
        },
        // a space at the end: the change can't be seen, so it counts as an invisible fix
        title: {
            current: 'Yoru ni Kakeru ',
            options: [option('Yoru ni Kakeru', 'musicbrainz', 88)],
            why: 'score',
        },
    },
    'THE BOOK',
);

const firstLove = song(
    -9,
    { album: 'First Love', artist: 'Hikaru Utada', title: 'First Love' },
    {
        album_source: {
            current: 'title',
            options: [option('album', 'musicbrainz', 84)],
            why: 'score',
        },
        mb_trackid: {
            current: null,
            options: [option('2f7a1c3e-0b5d-4d7e-9c3a-5e1b8f4a6d21', 'musicbrainz', 84)],
            why: 'score',
        },
    },
    'First Love',
);

export const SAMPLE_ITEMS: SongReviewItem[] = [
    lemon,
    kanden,
    umiNoYuurei,
    paprika,
    kaikaiKitan,
    lastDance,
    bokuraMada,
    yoruNiKakeru,
    firstLove,
];

/** An album card: a folder whose songs move to the real album together. */
export const SAMPLE_ALBUM: AlbumReviewItem = {
    created: 0,
    data: {
        blocked: [],
        current: 'Gunjou',
        folder: 'YOASOBI',
        proposed: 'THE BOOK',
        score: 82,
        songs: ['Gunjou', 'Yasashii Suisei', 'Kaibutsu'],
        split: ['Kaibutsu'],
        values: {
            'sample-21': { album: 'THE BOOK', date: '2021-01-06' },
            'sample-22': { album: 'THE BOOK', date: '2021-01-06' },
        },
    },
    id: -10,
    kind: 'album',
    run_id: null,
    song: { album: 'Gunjou', artist: 'YOASOBI', title: 'Gunjou' },
    video_id: 'sample-21',
};
