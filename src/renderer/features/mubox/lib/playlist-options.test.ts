// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/playlist-options.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
import * as options from './playlist-options.ts';

const { appendEntries, canPick, pickAll, pickEntries, reverseEntries, shownRange } = options;

const entry = (position: number, extra: Record<string, unknown> = {}) => ({
    id: `id${position}`,
    position,
    selected: true,
    ...extra,
});

test('songs already in the library and songs YouTube will not give can not be picked', () => {
    assert.equal(canPick({ id: 'a', position: 1 }), true);
    assert.equal(canPick({ id: 'a', in_library: true, position: 1 }), false);
    assert.equal(canPick({ id: 'a', position: 1, skip: 'Private video' }), false);
    // Pick all and a shift-click range go round them
    const entries = [
        entry(1, { selected: false }),
        entry(2, { in_library: true, selected: false }),
        entry(3, { selected: false }),
    ];
    assert.deepEqual(
        pickAll(entries, true).map((e) => e.selected),
        [true, false, true],
    );
    assert.deepEqual(
        pickEntries(pickEntries(entries, 0, null, false), 2, 0, true).map((e) => e.selected),
        [true, false, true],
    );
});

test('click picks one song, shift-click a range in the state the clicked song moves to', () => {
    const entries = [
        entry(1, { selected: false }),
        entry(2, { selected: false }),
        entry(3, { selected: false, skip: 'Private video' }),
        entry(4, { selected: false }),
    ];
    const one = pickEntries(entries, 0, null, false);
    assert.deepEqual(
        one.map((e) => e.selected),
        [true, false, false, false],
    );
    // shift-click from the first song: 1 to 4, the private one stays out
    const range = pickEntries(one, 3, 0, true);
    assert.deepEqual(
        range.map((e) => e.selected),
        [true, true, false, true],
    );
    // shift-click a picked song unpicks the range back to the anchor
    assert.deepEqual(
        pickEntries(range, 1, 3, true).map((e) => e.selected),
        [true, false, false, false],
    );
    // shift with no anchor is a plain click
    assert.deepEqual(
        pickEntries(entries, 1, null, true).map((e) => e.selected),
        [false, true, false, false],
    );
});

test('pick all leaves out what can not be downloaded; pick none clears', () => {
    const entries = [entry(1, { selected: false }), entry(2, { skip: 'Deleted video' })];
    assert.deepEqual(
        pickAll(entries, true).map((e) => e.selected),
        [true, false],
    );
    assert.deepEqual(
        pickAll(entries, false).map((e) => e.selected),
        [false, false],
    );
});

test('reverse keeps the positions', () => {
    assert.deepEqual(
        reverseEntries([entry(1), entry(2), entry(3)]).map((e) => e.position),
        [3, 2, 1],
    );
});

test('the next part is added once, unpicked, after or (reversed) before', () => {
    const current = [entry(1), entry(2)];
    const next = [
        { id: 'id2', position: 3 }, // a mix repeating a song
        { id: 'id4', position: 4 },
        { id: 'id5', in_library: true, position: 5 },
    ];
    const after = appendEntries(current, next, { reversed: false });
    assert.deepEqual(
        after.map((e) => [e.position, e.selected]),
        [
            [1, true],
            [2, true],
            [4, false],
            [5, false],
        ],
    );
    const before = appendEntries(reverseEntries(current), next, { reversed: true });
    assert.deepEqual(
        before.map((e) => e.position),
        [5, 4, 2, 1],
    );
});

test('shown range', () => {
    assert.equal(shownRange([]), null);
    assert.deepEqual(shownRange(reverseEntries([entry(11), entry(12), entry(30)])), {
        from: 11,
        to: 30,
    });
});
