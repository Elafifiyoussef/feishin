// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/queue.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    afterClearMark,
    batchCounts,
    buildFinds,
    buildSelection,
    entriesToDownload,
    estimateEta,
    estimateSecondsPerTrack,
    isCopyJob,
    RECENT_LIMIT,
    recentClearMark,
    splitActivity,
    splitFinds,
    summarize,
    // @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
} from './queue.ts';

const job = (id: number, state: string, updated = 0) => ({ id, state: state as never, updated });

test('splitActivity: active oldest-first (running before queued), failed newest-first', () => {
    const jobs = [
        job(1, 'queued'),
        job(2, 'running'),
        job(3, 'queued'),
        job(4, 'failed', 50),
        job(5, 'canceled', 60),
    ];
    const { active, failed } = splitActivity(jobs);

    assert.deepEqual(
        active.map((j) => j.id),
        [2, 1, 3],
    );
    assert.deepEqual(
        failed.map((j) => j.id),
        [5, 4],
    );
});

test('splitActivity: recent is the newest done jobs, capped, and drops plain skips', () => {
    const jobs = [
        ...Array.from({ length: 12 }, (_, i) => job(100 + i, 'done', 1000 + i)),
        job(1, 'skipped', 5000),
        { ...job(2, 'skipped', 2000), error: 'Already in library · added to “Album X” as a copy' },
    ];
    const { recent } = splitActivity(jobs);

    assert.equal(recent.length, RECENT_LIMIT);
    assert.equal(recent[0].id, 2, 'a copy counts and sorts by time');
    assert.equal(recent[1].id, 111);
    assert.ok(!recent.some((j) => j.id === 1), 'a plain "already in library" skip is not shown');
});

test('splitFinds: queue order while finding; to check and the rest newest first', () => {
    const finds = [
        { id: 1, state: 'queued', updated: 1 },
        { id: 2, state: 'running', updated: 2 },
        { id: 3, state: 'not_found', updated: 3 },
        { id: 4, state: 'found', updated: 9 },
        { id: 5, state: 'canceled', updated: 5 },
        { id: 6, state: 'queued', updated: 6 },
        { id: 7, state: 'failed', updated: 4 },
        { id: 8, state: 'needs_check', updated: 7 },
        { id: 9, state: 'needs_check', updated: 8 },
    ];
    const { active, check, failed } = splitFinds(finds);
    assert.deepEqual(
        active.map((find) => find.id),
        [2, 1, 6],
    );
    assert.deepEqual(
        failed.map((find) => find.id),
        [5, 7, 3],
    );
    assert.deepEqual(
        check.map((find) => find.id),
        [9, 8],
    );
});

test('splitActivity: nothing to show is empty lists', () => {
    assert.deepEqual(splitActivity([]), { active: [], failed: [], recent: [] });
});

test('isCopyJob', () => {
    assert.equal(isCopyJob({ error: 'added to “A” as a copy', state: 'skipped' }), true);
    assert.equal(isCopyJob({ error: 'Already in library: /music/x', state: 'skipped' }), false);
    assert.equal(isCopyJob({ error: 'as a copy', state: 'done' }), false);
});

test('summarize counts from mubox totals, canceled counts as failed', () => {
    assert.deepEqual(summarize({ canceled: 1, done: 785, failed: 2, queued: 3, running: 1 }), {
        failed: 3,
        running: 1,
        waiting: 3,
    });
});

test('estimateSecondsPerTrack needs data and ignores long idle gaps', () => {
    assert.equal(estimateSecondsPerTrack([job(1, 'done', 100), job(2, 'done', 110)]), null);

    const times = [1000, 990, 980, 970, 100]; // the last gap (870 s) is idle time
    const jobs = times.map((t, i) => job(i, 'done', t));
    assert.equal(estimateSecondsPerTrack(jobs), 10);
});

test('estimateSecondsPerTrack uses the median, not the mean', () => {
    const times = [1000, 995, 990, 985, 880]; // gaps 5, 5, 5, 105
    assert.equal(estimateSecondsPerTrack(times.map((t, i) => job(i, 'done', t))), 5);
});

test('estimateEta', () => {
    assert.equal(estimateEta(5, null), null);
    assert.equal(estimateEta(0, 10), null);
    assert.deepEqual(estimateEta(3, 10), { unit: 'under-a-minute' });
    assert.deepEqual(estimateEta(30, 10), { minutes: 5, unit: 'minutes' });
    assert.deepEqual(estimateEta(400, 10), { hours: 1, minutes: 7, unit: 'hours' });
});

test('buildSelection: videos, playlist entries with context, skips and unchecked entries', () => {
    const items = [
        {
            kind: 'video' as const,
            playlist_id: null,
            selected: true,
            status: 'ok',
            title: 'Song',
            video_id: 'aaaaaaaaaaa',
        },
        {
            kind: 'video' as const,
            playlist_id: null,
            selected: false,
            status: 'ok',
            title: 'No',
            video_id: 'bbbbbbbbbbb',
        },
        {
            kind: 'video' as const,
            playlist_id: null,
            selected: true,
            status: 'invalid',
            title: 'Bad',
            video_id: null,
        },
        {
            entries: [
                { id: 'ccccccccccc', position: 1, selected: true, title: 'One' },
                { id: 'ddddddddddd', position: 2, selected: false, title: 'Two' },
                {
                    id: 'eeeeeeeeeee',
                    position: 3,
                    selected: true,
                    skip: 'Private video',
                    title: 'Three',
                },
                { id: null, position: 4, selected: true, title: 'Four' },
            ],
            kind: 'playlist' as const,
            playlist_id: 'OLAK5uy_x',
            selected: true,
            status: 'ok',
            title: 'Album',
            video_id: null,
        },
    ];

    assert.deepEqual(buildSelection(items), [
        { title: 'Song', video_id: 'aaaaaaaaaaa' },
        {
            playlist_id: 'OLAK5uy_x',
            playlist_title: 'Album',
            position: 1,
            title: 'One',
            video_id: 'ccccccccccc',
        },
    ]);
});

test('entriesToDownload: the picked songs, or the whole list; never the owned ones', () => {
    const entries = [
        { id: 'a', in_library: true, position: 1, selected: false, title: 'Owned' },
        { id: 'b', position: 2, selected: false, title: 'New' },
        { id: 'c', position: 3, selected: false, skip: 'Deleted video', title: 'Gone' },
        { id: null, position: 4, selected: false, title: 'No id' },
        { id: 'e', position: 5, selected: false, title: 'Other' },
    ];
    const ids = (list: { id: null | string }[]) => list.map((e) => e.id);
    assert.deepEqual(ids(entriesToDownload(entries)), ['b', 'e']);
    const picked = entries.map((e) => ({ ...e, selected: e.id === 'e' || e.id === 'a' }));
    assert.deepEqual(ids(entriesToDownload(picked)), ['e']);
});

test('buildSelection: an album link also sends its owned songs, any other list does not', () => {
    const list = (album: boolean) => ({
        album,
        entries: [
            { id: 'aaaaaaaaaaa', in_library: true, position: 1, selected: false, title: 'A' },
            { id: 'bbbbbbbbbbb', position: 2, selected: false, title: 'B' },
        ],
        kind: 'playlist' as const,
        playlist_id: 'x',
        selected: true,
        status: 'ok',
        title: 'List',
        video_id: null,
    });
    assert.deepEqual(
        buildSelection([list(false)]).map((s) => s.video_id),
        ['bbbbbbbbbbb'],
    );
    // mubox skips the owned song and gives it the album's track number
    assert.deepEqual(
        buildSelection([list(true)]).map((s) => s.video_id),
        ['aaaaaaaaaaa', 'bbbbbbbbbbb'],
    );
});

test('recentClearMark: newest finish among done and copy jobs only, 0 when none', () => {
    const copy = { ...job(4, 'skipped', 90), error: 'added as a copy in Album' };
    const jobs = [
        job(1, 'done', 50),
        job(2, 'running', 200),
        job(3, 'failed', 150),
        copy,
        job(5, 'done', 70),
    ];
    assert.equal(recentClearMark(jobs), 90);
    assert.equal(recentClearMark([job(1, 'queued', 10), job(2, 'skipped', 20)]), 0);
    assert.equal(recentClearMark([]), 0);
});

test('afterClearMark: hides what finished at or before the mark, keeps later ones, 0 keeps all', () => {
    const jobs = [
        job(1, 'done', 50),
        job(2, 'done', 70),
        job(3, 'done', 71),
        job(4, 'running', 10),
    ];
    assert.deepEqual(
        afterClearMark(jobs, 70).map((j) => j.id),
        [3],
    );
    assert.equal(afterClearMark(jobs, 0), jobs);
});

test('clear then new download: only the new one is recent, undo (mark 0) brings all back', () => {
    const before = [job(1, 'done', 50), job(2, 'done', 60)];
    const mark = recentClearMark(before);
    assert.deepEqual(splitActivity(afterClearMark(before, mark)).recent, []);

    const later = [...before, job(3, 'done', 80)];
    assert.deepEqual(
        splitActivity(afterClearMark(later, mark)).recent.map((j) => j.id),
        [3],
    );
    assert.deepEqual(
        splitActivity(afterClearMark(later, 0)).recent.map((j) => j.id),
        [3, 2, 1],
    );
});

test('buildFinds: chosen songs of Spotify links, never in the YouTube selection (ADR-0014)', () => {
    const spotify = {
        canonical: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy',
        entries: [
            {
                artists: ['Kenshi Yonezu'],
                duration: 255,
                id: null,
                position: 1,
                selected: true,
                spotify_id: 'a'.repeat(22),
                title: 'Lemon',
            },
            {
                artists: ['X'],
                id: null,
                position: 2,
                selected: false,
                spotify_id: 'b'.repeat(22),
                title: 'Off',
            },
        ],
        kind: 'spotify' as const,
        playlist_id: null,
        selected: true,
        spotify_type: 'album',
        status: 'ok',
        title: 'STRAY SHEEP',
        video_id: null,
    };
    const video = {
        kind: 'video' as const,
        playlist_id: null,
        selected: true,
        status: 'ok',
        title: 'T',
        video_id: 'dQw4w9WgXcQ',
    };

    assert.deepEqual(buildFinds([spotify, video]), [
        {
            artists: ['Kenshi Yonezu'],
            duration: 255,
            position: 1,
            source_title: 'STRAY SHEEP',
            source_type: 'album',
            source_url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy',
            spotify_id: 'a'.repeat(22),
            title: 'Lemon',
        },
    ]);
    assert.deepEqual(buildSelection([spotify, video]), [{ title: 'T', video_id: 'dQw4w9WgXcQ' }]);
    assert.deepEqual(buildFinds([{ ...spotify, selected: false }]), []);
    // nothing picked: the whole list, like a YouTube playlist
    const none = { ...spotify, entries: spotify.entries.map((e) => ({ ...e, selected: false })) };
    assert.deepEqual(
        buildFinds([none]).map((f) => f.title),
        ['Lemon', 'Off'],
    );
});

test('batchCounts: the open songs, plus what finished since the oldest of them', () => {
    const jobs = [
        { created: 50, state: 'done' as const },
        { created: 100, state: 'done' as const },
        { created: 101, state: 'skipped' as const },
        { created: 102, state: 'running' as const },
        { created: 103, state: 'queued' as const },
        { created: 104, state: 'failed' as const },
    ];
    const finds = [
        { created: 99, state: 'needs_check' },
        { created: 105, state: 'not_found' },
        { created: 106, state: 'queued' },
        { created: 98, state: 'found' },
    ];
    assert.deepEqual(batchCounts(jobs, finds), { done: 2, failed: 2, toCheck: 1, waiting: 3 });
    // Download pressed earlier than the oldest open song: what finished since then counts too
    assert.equal(batchCounts(jobs, finds, 40).done, 3);
});

test('batchCounts: nothing open is an empty batch, unless Download was pressed', () => {
    const jobs = [{ created: 100, state: 'done' as const }];
    assert.deepEqual(batchCounts(jobs, []), { done: 0, failed: 0, toCheck: 0, waiting: 0 });
    assert.equal(batchCounts(jobs, [], 90).done, 1);
    assert.equal(batchCounts(jobs, [], 110).done, 0);
});
