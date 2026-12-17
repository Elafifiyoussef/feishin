import type {
    ArtistCheckItem,
    CleanupLock,
    DuplicateGroup,
    HistoryRun,
    MissingItem,
} from '/@/renderer/features/mubox/api/cleanup-api';

/**
 * Made-up data for the other Library Health tabs while sample cards are shown, so each tab's cards
 * can be seen without a cleanup run. Nothing is sent; their buttons only say so.
 */

const picture = (background: string, shape: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${background}"/>${shape}</svg>`,
    )}`;

const PERSON =
    '<circle cx="150" cy="115" r="55" fill="#d8dee9"/><rect x="65" y="185" width="170" height="115" rx="60" fill="#d8dee9"/>';

// started and finished times: a few days before the samples are shown, so the dates read like real ones
const DAY = 86_400;
const daysAgo = (days: number) => Math.round(Date.now() / 1000) - days * DAY;

export const SAMPLE_DUPLICATES: DuplicateGroup[] = [
    {
        keep: 'sample-11',
        kind: 'copies',
        songs: [
            {
                album: 'STRAY SHEEP',
                artist: 'Kenshi Yonezu',
                bitrate: 920,
                codec: 'FLAC',
                duration: 255,
                locked: false,
                path: 'Kenshi Yonezu/Lemon.flac',
                title: 'Lemon',
                video_id: 'sample-11',
            },
            {
                album: 'Lemon',
                artist: 'Kenshi Yonezu',
                bitrate: 160,
                codec: 'Opus',
                duration: 256,
                locked: false,
                path: 'Kenshi Yonezu/Lemon (Official Video).opus',
                title: 'Lemon (Official Video)',
                video_id: 'sample-12',
            },
        ],
    },
    {
        keep: 'sample-13',
        kind: 'possible',
        songs: [
            {
                album: 'First Love',
                artist: 'Hikaru Utada',
                bitrate: 256,
                codec: 'AAC',
                duration: 260,
                locked: false,
                path: 'Hikaru Utada/First Love.m4a',
                title: 'First Love',
                video_id: 'sample-13',
            },
            {
                album: 'First Love (2022 Remastered)',
                artist: 'Hikaru Utada',
                bitrate: 160,
                codec: 'Opus',
                duration: 261,
                locked: true,
                path: 'Hikaru Utada/First Love (2022 Remastered).opus',
                title: 'First Love (2022 Remastered)',
                video_id: 'sample-14',
            },
        ],
    },
];

export const SAMPLE_MISSING: MissingItem[] = [
    {
        album: 'Kaikai Kitan',
        artist: 'Eve',
        missing: ['genre'],
        title: 'Kaikai Kitan',
        video_id: 'sample-15',
    },
    {
        album: null,
        artist: 'YOASOBI',
        missing: ['cover', 'year', 'genre'],
        title: 'Yoru ni Kakeru',
        video_id: 'sample-16',
    },
];

export const SAMPLE_ARTISTS: ArtistCheckItem[] = [
    {
        checked: daysAgo(1),
        data: {
            current: {
                biography: null,
                image: picture('#4c566a', PERSON),
                link: null,
                uploaded: false,
            },
            navidrome: { fans: 120, id: 'sample-deezer-1', name: 'Eve' },
            right: {
                commons: null,
                deezer: { fans: 2_400_000, id: 'sample-deezer-2', name: 'Eve' },
                mbid: null,
                name: 'Eve (Japanese singer)',
            },
            suggested: {
                biography: { text: 'A Japanese singer and songwriter.' },
                image: picture('#2f4f7f', PERSON),
                image_source: 'deezer',
            },
        },
        fixed: null,
        id: 'sample-artist-1',
        mbid: null,
        name: 'Eve',
        state: 'wrong',
    },
    {
        checked: daysAgo(1),
        data: {
            current: { biography: null, image: null, link: null, uploaded: false },
            suggested: {
                biography: null,
                image: picture('#5e3a6e', PERSON),
                image_source: 'wikimedia',
            },
        },
        fixed: null,
        id: 'sample-artist-2',
        mbid: null,
        name: 'Zutomayo',
        state: 'missing',
    },
    {
        checked: daysAgo(3),
        data: {
            current: { biography: null, image: null, link: null, uploaded: true },
        },
        fixed: { image: picture('#3b6e5e', PERSON) },
        id: 'sample-artist-3',
        mbid: null,
        name: 'Aimer',
        state: 'fixed',
    },
];

export const SAMPLE_HISTORY: HistoryRun[] = [
    {
        applied: 4,
        current: null,
        done: 2,
        errors: 0,
        finished: daysAgo(1),
        id: 'sample-run-1',
        note: null,
        reviewed: 0,
        songs: [
            {
                artist: 'Kenshi Yonezu',
                changes: [
                    {
                        field: 'title',
                        id: -1,
                        new: 'Lemon',
                        old: 'Lemon (Official Video)',
                        score: 95,
                        source: 'musicbrainz',
                        undone: null,
                    },
                    {
                        field: 'album',
                        id: -2,
                        new: 'STRAY SHEEP',
                        old: 'Lemon',
                        score: 92,
                        source: 'musicbrainz',
                        undone: null,
                    },
                ],
                title: 'Lemon',
                video_id: 'sample-11',
            },
            {
                artist: 'Eve',
                changes: [
                    {
                        field: 'date',
                        id: -3,
                        new: '2020-02-12',
                        old: '2020',
                        score: 90,
                        source: 'musicbrainz',
                        undone: null,
                    },
                    {
                        field: 'genre',
                        id: -4,
                        new: 'J-Rock',
                        old: null,
                        score: 91,
                        source: 'lastfm',
                        undone: daysAgo(0),
                    },
                ],
                title: 'Kaikai Kitan',
                video_id: 'sample-15',
            },
        ],
        started: daysAgo(1),
        state: 'done',
        total: 2,
        trigger: 'manual',
    },
];

export const SAMPLE_LOCKS: CleanupLock[] = [
    {
        created: daysAgo(2),
        display: null,
        field: null,
        id: -1,
        name: null,
        reason: 'manual',
        scope: 'song',
        song: { artist: 'Hikaru Utada', title: 'First Love (2022 Remastered)' },
        video_id: 'sample-14',
    },
    {
        created: daysAgo(2),
        display: null,
        field: 'genre',
        id: -2,
        name: null,
        reason: 'edit',
        scope: 'field',
        song: { artist: 'Eve', title: 'Kaikai Kitan' },
        video_id: 'sample-15',
    },
    {
        created: daysAgo(4),
        display: 'STRAY SHEEP',
        field: null,
        id: -3,
        name: 'stray sheep',
        reason: 'rejected',
        scope: 'album',
        video_id: null,
    },
    {
        created: daysAgo(5),
        display: 'Zutomayo',
        field: null,
        id: -4,
        name: 'zutomayo',
        reason: 'manual',
        scope: 'artist',
        video_id: null,
    },
];
