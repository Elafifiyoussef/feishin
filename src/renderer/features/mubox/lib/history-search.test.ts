// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/history-search.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
import * as historySearch from './history-search.ts';

const { searchHistory } = historySearch;

const LABELS: Record<string, string> = {
    albumartist: 'Album artist',
    artist: 'Artist',
    genre: 'Genre',
};
const label = (field: string) => LABELS[field] ?? field;

const runs = [
    {
        id: 'r1',
        songs: [
            {
                artist: '米津玄師',
                changes: [{ field: 'genre' }, { field: 'artist' }],
                title: 'Lemon',
            },
            { artist: 'Eve', changes: [{ field: 'genre' }], title: 'Kaikai Kitan' },
        ],
    },
    {
        id: 'r2',
        songs: [{ artist: 'Aimer', changes: [{ field: 'albumartist' }], title: 'Brave Shine' }],
    },
];

test('an empty search keeps every run and song', () => {
    assert.deepEqual(
        searchHistory(runs, '  ', label).map((r) => r.songs.length),
        [2, 1],
    );
});

test('a song matches by title or artist, with all its changes', () => {
    const [found] = searchHistory(runs, 'lemon', label);
    assert.equal(found.run.id, 'r1');
    assert.deepEqual(
        found.songs.map((s) => s.changes.length),
        [2],
    );
    assert.equal(searchHistory(runs, 'AIMER', label)[0].run.id, 'r2');
});

test('a field name keeps only the changes to that field', () => {
    const found = searchHistory(runs, 'artist', label);
    assert.deepEqual(
        found.map((r) => r.songs.map((s) => [s.title, s.changes.map((c) => c.field)])),
        [[['Lemon', ['artist']]], [['Brave Shine', ['albumartist']]]],
    );
    assert.deepEqual(searchHistory(runs, 'nothing like it', label), []);
});
