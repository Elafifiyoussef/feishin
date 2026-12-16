import type {
    AlbumReviewItem,
    CleanupOption,
    ReviewItem,
    SongReviewItem,
} from '/@/renderer/features/mubox/api/cleanup-api';

/**
 * Made-up review cards for Library Health's "Show sample cards": every kind of card and every
 * field a card can suggest, so the layout can be seen without a cleanup run. Nothing is sent.
 */

const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#2f4f7f"/><circle cx="150" cy="150" r="90" fill="#f2c14e"/></svg>';

const COVER = `data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`;

const option = (
    value: CleanupOption['value'],
    source: string,
    score: number,
    guess = false,
): CleanupOption => ({ guess, score, source, value });

const song = (
    id: number,
    info: SongReviewItem['song'],
    data: SongReviewItem['data'],
): SongReviewItem => ({
    created: 0,
    data,
    id,
    kind: 'song',
    run_id: null,
    song: info,
    video_id: `sample-${id}`,
});

/** A song matched by its sound, with every field the cleanup can suggest. */
const everyField = song(
    -1,
    { album: 'Lemon', artist: 'Kenshi Yonezu', title: 'Lemon' },
    {
        acoustid: { score: 92, state: 'matched' },
        fields: {
            acoustid_id: {
                current: null,
                options: [option('0c3a1f5e-2d7b-4a8e-9f61-5b2c7d8e9a10', 'acoustid', 92)],
                why: 'score',
            },
            album: {
                current: 'Lemon',
                options: [option('STRAY SHEEP', 'musicbrainz', 88)],
                why: 'score',
            },
            albumartist: {
                current: null,
                options: [option('米津玄師', 'musicbrainz', 88)],
                why: 'score',
            },
            albumartist_sort: {
                current: null,
                options: [option('Yonezu Kenshi', 'musicbrainz', 80)],
                why: 'score',
            },
            artist: {
                current: 'Kenshi Yonezu',
                options: [
                    option('米津玄師', 'musicbrainz', 88),
                    option('Kenshi Yonezu', 'deezer', 70),
                ],
                why: 'score',
            },
            artist_sort: {
                current: null,
                options: [option('Yonezu Kenshi', 'musicbrainz', 80)],
                why: 'score',
            },
            artists: {
                current: null,
                options: [option(['米津玄師'], 'musicbrainz', 88)],
                why: 'score',
            },
            comp: { current: null, options: [option(false, 'musicbrainz', 88)], why: 'score' },
            cover: {
                current: { bytes: 40_000, height: 360, sha1: 'sample', width: 480 },
                options: [option({ size: 1200, url: COVER }, 'coverart', 88)],
                why: 'score',
            },
            date: {
                current: '2018',
                options: [option('2020-08-05', 'musicbrainz', 88)],
                why: 'score',
            },
            disc: { current: null, options: [option(1, 'musicbrainz', 88)], why: 'score' },
            genre: {
                current: 'jpop',
                options: [option('J-Pop', 'lastfm', 75), option('Pop', 'deezer', 60, true)],
                why: 'has genre',
            },
            isrc: {
                current: null,
                options: [option('JPU901800001', 'musicbrainz', 88)],
                why: 'score',
            },
            mb_albumartistid: {
                current: null,
                options: [option('a0000001-0000-4000-8000-000000000000', 'musicbrainz', 88)],
                why: 'score',
            },
            mb_albumid: {
                current: null,
                options: [option('b0000001-0000-4000-8000-000000000000', 'musicbrainz', 88)],
                why: 'score',
            },
            mb_artistid: {
                current: null,
                options: [option('a0000001-0000-4000-8000-000000000000', 'musicbrainz', 88)],
                why: 'score',
            },
            mb_releasegroupid: {
                current: null,
                options: [option('c0000001-0000-4000-8000-000000000000', 'musicbrainz', 88)],
                why: 'score',
            },
            mb_trackid: {
                current: null,
                options: [option('d0000001-0000-4000-8000-000000000000', 'musicbrainz', 92)],
                why: 'score',
            },
            title: {
                current: 'Lemon (Official Video)',
                options: [option('Lemon', 'musicbrainz', 88)],
                why: 'score',
            },
            track: { current: 1, options: [option(8, 'musicbrainz', 88)], why: 'score' },
        },
        match: { album: 'STRAY SHEEP', score: 92, title: 'Lemon', via: 'fingerprint' },
        notes: [],
    },
);

/** A single that MusicBrainz places on an album no other song of yours confirms. */
const single = song(
    -2,
    { album: 'Kaikai Kitan', artist: 'Eve', title: 'Kaikai Kitan' },
    {
        acoustid: { state: 'unknown' },
        fields: {
            album: {
                current: 'Kaikai Kitan',
                options: [option('Smile', 'musicbrainz', 72)],
                why: 'single',
            },
            track: { current: 1, options: [option(4, 'musicbrainz', 72)], why: 'single' },
        },
        match: { album: 'Smile', score: 72, title: 'Kaikai Kitan', via: 'search' },
        notes: [],
    },
);

/** A song nothing identified: only its artist's genre, as a guess. */
const genreOnly = song(
    -3,
    { album: null, artist: 'Unknown Artist', title: 'Untitled Mix' },
    {
        acoustid: { state: 'no_fpcalc' },
        fields: {
            genre: {
                current: null,
                options: [option('Drum And Bass', 'musicbrainz', 60, true)],
                why: 'artist genre',
            },
        },
        match: null,
        notes: [],
    },
);

/** An album rename that would split the folder: two songs locked, one on another release. */
const album: AlbumReviewItem = {
    created: 0,
    data: {
        blocked: ['sample-a2', 'sample-a3'],
        current: 'Hontou no Namae',
        folder: 'sample',
        proposed: '本当の名前',
        score: 85,
        songs: ['sample-a1', 'sample-a2', 'sample-a3', 'sample-a4', 'sample-a5', 'sample-a6'],
        split: ['sample-a6'],
        values: {
            'sample-a1': { album: '本当の名前', albumartist: 'Artist', date: '2019-03-01' },
            'sample-a4': { album: '本当の名前', albumartist: 'Artist', date: '2019-03-01' },
            'sample-a5': { album: '本当の名前', albumartist: 'Artist', date: '2019-04-12' },
        },
    },
    id: -4,
    kind: 'album',
    run_id: null,
    song: { album: 'Hontou no Namae', artist: 'Artist', title: null },
    video_id: 'sample-a1',
};

export const SAMPLE_ITEMS: ReviewItem[] = [everyField, single, genreOnly, album];
