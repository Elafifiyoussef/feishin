// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/activity-items.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    activityItems,
    filterItems,
    foundItems,
    itemSources,
    pickAllFound,
    pickFound,
    recentItems,
    removeFound,
    shortError,
    sortItems,
    // @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
} from './activity-items.ts';

const job = (id: number, state: string, extra: Record<string, unknown> = {}) => ({
    created: id,
    error: null,
    id,
    playlist_title: null,
    state,
    title: `Job ${id}`,
    updated: id,
    uploader: 'Someone',
    video_id: `video${String(id).padStart(6, '0')}`,
    ...extra,
});

const find = (id: number, state: string, extra: Record<string, unknown> = {}) => ({
    artists: 'Artist',
    created: id,
    duration: 200,
    id,
    source_title: 'Road trip',
    state,
    title: `Find ${id}`,
    updated: id,
    video_id: null,
    ...extra,
});

test('activityItems: what is open, downloads and Spotify songs alike; done songs are not in it', () => {
    const items = activityItems(
        [
            job(1, 'done'),
            job(2, 'running'),
            job(3, 'failed'),
            job(4, 'canceled'),
            job(5, 'skipped'),
        ],
        [find(6, 'needs_check'), find(7, 'found'), find(8, 'not_found'), find(9, 'queued')],
    );
    assert.deepEqual(
        items.map((item: { key: string; status: string }) => [item.key, item.status]),
        [
            ['job-2', 'progress'],
            ['job-3', 'failed'],
            ['job-4', 'failed'],
            ['find-6', 'check'],
            ['find-8', 'failed'],
            ['find-9', 'progress'],
        ],
    );
    const [first] = items;
    assert.equal(first.title, 'Job 2');
    assert.equal(first.videoId, 'video000002');
});

test('recentItems: downloaded songs and copies after the Clear all mark', () => {
    const jobs = [
        job(1, 'done'),
        job(2, 'skipped', { error: 'Already in library · added as a copy to X' }),
        job(3, 'skipped', { error: 'Already in library' }),
        job(4, 'failed'),
    ];
    assert.deepEqual(
        recentItems(jobs).map((item: { key: string }) => item.key),
        ['job-1', 'job-2'],
    );
    assert.deepEqual(
        recentItems(jobs, 1).map((item: { key: string }) => item.key),
        ['job-2'],
    );
});

test('sortItems: newest first by default, and every order breaks ties newest first', () => {
    const items = [
        {
            artist: 'b',
            created: 1,
            source: 'Y',
            status: 'failed' as const,
            title: 'beta',
            updated: 1,
        },
        {
            artist: 'a',
            created: 2,
            source: 'X',
            status: 'progress' as const,
            title: 'alpha',
            updated: 2,
        },
        {
            artist: 'a',
            created: 3,
            source: 'X',
            status: 'check' as const,
            title: 'gamma',
            updated: 3,
        },
    ];
    const titles = (key: 'artist' | 'name' | 'newest' | 'oldest' | 'source' | 'status') =>
        sortItems(items, key).map((item: { title: string }) => item.title);
    assert.deepEqual(titles('newest'), ['gamma', 'alpha', 'beta']);
    assert.deepEqual(titles('oldest'), ['beta', 'alpha', 'gamma']);
    assert.deepEqual(titles('name'), ['alpha', 'beta', 'gamma']);
    assert.deepEqual(titles('artist'), ['gamma', 'alpha', 'beta']);
    assert.deepEqual(titles('source'), ['gamma', 'alpha', 'beta']);
    assert.deepEqual(titles('status'), ['gamma', 'beta', 'alpha']);
});

test('filterItems and itemSources: by status and by album or playlist', () => {
    const items = [
        { source: 'Road trip', status: 'failed' as const },
        { source: null, status: 'progress' as const },
        { source: 'Album', status: 'check' as const },
    ];
    assert.equal(filterItems(items).length, 3);
    assert.deepEqual(filterItems(items, ['failed', 'check']), [items[0], items[2]]);
    assert.deepEqual(filterItems(items, [], ['']), [items[1]]);
    assert.deepEqual(itemSources(items), ['Album', 'Road trip', '']);
});

test('shortError: a failed connection in plain words, anything else its first line', () => {
    const dns =
        "Unable to download: HTTPSConnectionPool(host='rr5---sn.googlevideo.com', port=443): " +
        "Failed to resolve 'rr5---sn.googlevideo.com' ([Errno 11001] getaddrinfo failed)";
    assert.equal(shortError(dns, 'offline'), 'offline');
    assert.equal(shortError('ERROR: Odd\nmore', 'offline'), 'Odd');
    assert.equal(shortError('x'.repeat(500), 'offline').length, 200);
    assert.equal(shortError(null, 'offline'), '');
});

type Checked = Parameters<typeof pickAllFound>[0][number];
type Ref = Parameters<typeof pickFound>[1];

const entry = (position: number, extra: { in_library?: boolean; skip?: string } = {}) => ({
    id: `vid${String(position).padStart(8, '0')}`,
    position,
    selected: false,
    title: `Song ${position}`,
    uploader: 'Band',
    ...extra,
});

const results = (): Checked[] => [
    {
        kind: 'video',
        selected: true,
        status: 'ok',
        title: 'One video',
        uploader: 'Me',
        video_id: 'videoAAAAAA',
    },
    {
        entries: [
            entry(1),
            entry(2),
            entry(3, { in_library: true }),
            entry(4, { skip: 'Private video' }),
        ],
        kind: 'playlist',
        more: true,
        selected: true,
        status: 'ok',
        title: 'Road trip',
        video_id: null,
    },
];

const refs = (checked: Checked[]) => foundItems(checked).map((item) => item.found as Ref);
const picks = (checked: Checked[]) =>
    foundItems(checked).map((item) => [item.key, item.found?.picked, item.found?.owned]);
const selected = (checked: Checked[]) =>
    (checked[1].entries ?? []).map((e: { selected: boolean }) => e.selected);

test('foundItems: a video and the songs of a list, picked as they will download', () => {
    assert.deepEqual(picks(results()), [
        ['found-0', true, false],
        ['found-1-1', true, false],
        ['found-1-2', true, false],
        ['found-1-3', false, true],
    ]);
    const [, song] = foundItems(results());
    assert.equal(song.source, 'Road trip');
    assert.equal(song.status, 'found');
    assert.equal(song.found?.more, true);
});

test('pickFound: one song off picks the rest one by one; all back on is the whole list again', () => {
    const checked = results();
    const [, first, second] = refs(checked);
    const off = pickFound(checked, first, false);
    assert.deepEqual(
        picks(off).map((p) => p[1]),
        [true, false, true, false],
    );
    assert.deepEqual(selected(off), [false, true, false, false]);
    const none = pickFound(off, second, false);
    assert.equal(none[1].selected, false);
    const back = pickFound(pickFound(none, first, true), second, true);
    assert.equal(back[1].selected, true);
    assert.deepEqual(selected(back), [false, false, false, false]);
});

test('pickAllFound and removeFound', () => {
    const none = pickAllFound(results(), false);
    assert.deepEqual(
        picks(none).map((p) => p[1]),
        [false, false, false, false],
    );
    const [video, first] = refs(results());
    assert.equal(removeFound(results(), video).length, 1);
    const fewer = removeFound(results(), first);
    assert.deepEqual(
        (fewer[1].entries ?? []).map((e: { position: number }) => e.position),
        [2, 3, 4],
    );
    assert.equal(removeFound(results(), first, true).length, 1);
});
