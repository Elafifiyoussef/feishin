import type {
    CleanupValue,
    ReviewItem,
    SongReviewItem,
} from '/@/renderer/features/mubox/api/cleanup-api';

import { invisibleChange } from '/@/renderer/features/mubox/health/format';

/**
 * The kinds of change the To review filter offers, and the album groups: the songs of one album
 * that get the same change share one card, so one decision covers them all.
 */

export type ChangeKind =
    'albums' | 'artists' | 'covers' | 'genres' | 'ids' | 'invisible' | 'other' | 'titles';

export const KINDS: ChangeKind[] = [
    'covers',
    'titles',
    'artists',
    'albums',
    'genres',
    'ids',
    'invisible',
    'other',
];

type SongField = SongReviewItem['data']['fields'][string];

const BY_FIELD: Record<string, ChangeKind> = {
    acoustid_id: 'ids',
    album: 'albums',
    albumartist: 'artists',
    albumartist_sort: 'artists',
    artist: 'artists',
    artist_sort: 'artists',
    artists: 'artists',
    comp: 'albums',
    cover: 'covers',
    date: 'albums',
    disc: 'albums',
    genre: 'genres',
    isrc: 'ids',
    title: 'titles',
    track: 'albums',
};

/** Each field's kind, kept per field object: the list keeps unchanged objects between reads. */
const kindCache = new WeakMap<SongField, ChangeKind>();

/** A change that only fixes spaces or look-alike letters counts as an invisible fix, whatever its field. */
export const fieldKind = (field: string, entry: SongField): ChangeKind => {
    const kept = kindCache.get(entry);
    if (kept) return kept;
    const first = entry.options[0]?.value;
    const kind: ChangeKind =
        first !== undefined && invisibleChange(entry.current, first as CleanupValue)
            ? 'invisible'
            : (BY_FIELD[field] ?? (field.startsWith('mb_') ? 'ids' : 'other'));
    kindCache.set(entry, kind);
    return kind;
};

/** The fields of a song card that show under the filter, minus the ones its album group shows. */
export const visibleFields = (
    item: SongReviewItem,
    kind: ChangeKind | null,
    exclude: string[] = [],
): string[] =>
    Object.entries(item.data.fields)
        .filter(
            ([field, entry]) =>
                !exclude.includes(field) && (!kind || fieldKind(field, entry) === kind),
        )
        .map(([field]) => field);

/** How many cards hold each kind of change. */
export const countKinds = (items: ReviewItem[]) => {
    const counts: Partial<Record<ChangeKind, number>> = {};
    for (const item of items) {
        const kinds = new Set<ChangeKind>(
            item.kind === 'album'
                ? ['albums']
                : Object.entries(item.data.fields).map(([field, entry]) => fieldKind(field, entry)),
        );
        for (const kind of kinds) counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return counts;
};

export interface AlbumGroup {
    album: string;
    /** The changes every song of the group gets the same way. */
    fields: string[];
    items: SongReviewItem[];
}

export type ReviewEntry = { group: AlbumGroup; type: 'group' } | { item: ReviewItem; type: 'item' };

/** Fields that are each song's own, so they never go on an album group. */
const OWN = ['acoustid_id', 'disc', 'isrc', 'mb_trackid', 'title', 'track'];

const firstValue = (entry: SongField | undefined) =>
    entry?.options[0] ? JSON.stringify(entry.options[0].value) : null;

const albumOf = (item: SongReviewItem) => {
    const proposed = item.data.fields.album?.options[0]?.value;
    const name = typeof proposed === 'string' ? proposed : item.song.album;
    return name?.trim() || null;
};

/** The fields shown on every song of the group whose first suggestion is the same on all of them. */
const sharedFields = (items: SongReviewItem[], kind: ChangeKind | null) => {
    const [first, ...rest] = items;
    const restShown = rest.map((item) => new Set(visibleFields(item, kind)));
    return visibleFields(first, kind).filter((field) => {
        if (OWN.includes(field)) return false;
        const value = firstValue(first.data.fields[field]);
        return (
            value !== null &&
            rest.every(
                (item, index) =>
                    restShown[index].has(field) && firstValue(item.data.fields[field]) === value,
            )
        );
    });
};

/**
 * The cards in the list, in the order the backend gives them, the cards that the filter hides left
 * out. Two or more songs of one album that share a change become one group at the place of the
 * first one.
 */
export const reviewEntries = (items: ReviewItem[], kind: ChangeKind | null): ReviewEntry[] => {
    const shown = items.filter((item) =>
        item.kind === 'album' ? !kind || kind === 'albums' : visibleFields(item, kind).length > 0,
    );

    const byAlbum = new Map<string, SongReviewItem[]>();
    for (const item of shown) {
        if (item.kind !== 'song') continue;
        const album = albumOf(item);
        if (!album) continue;
        const key = album.toLocaleLowerCase();
        const songs = byAlbum.get(key);
        if (songs) songs.push(item);
        else byAlbum.set(key, [item]);
    }

    const groups = new Map<number, AlbumGroup>();
    const grouped = new Set<number>();
    for (const songs of byAlbum.values()) {
        if (songs.length < 2) continue;
        const fields = sharedFields(songs, kind);
        if (fields.length === 0) continue;
        groups.set(songs[0].id, { album: albumOf(songs[0]) ?? '', fields, items: songs });
        for (const song of songs) grouped.add(song.id);
    }

    const entries: ReviewEntry[] = [];
    for (const item of shown) {
        const group = groups.get(item.id);
        if (group) entries.push({ group, type: 'group' });
        else if (!grouped.has(item.id)) entries.push({ item, type: 'item' });
    }
    return entries;
};
