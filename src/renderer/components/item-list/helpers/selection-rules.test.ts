// Run: node --test --experimental-strip-types src/renderer/components/item-list/helpers/selection-rules.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    applyClick,
    applyMove,
    type ClickArgs,
    rangeBetween,
    // @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
} from './selection-rules.ts';

const order = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/** A click with the defaults of "nothing selected, no keys". */
const click = (clickedId: string, rest: Partial<ClickArgs> = {}) =>
    applyClick({
        anchorId: null,
        clickedId,
        ctrl: false,
        order,
        selectedIds: [],
        shift: false,
        ...rest,
    });

test('rangeBetween: either way round, and null when a row is not in the list', () => {
    assert.deepEqual(rangeBetween(order, 'b', 'e'), ['b', 'c', 'd', 'e']);
    assert.deepEqual(rangeBetween(order, 'e', 'b'), ['b', 'c', 'd', 'e']);
    assert.deepEqual(rangeBetween(order, 'c', 'c'), ['c']);
    assert.equal(rangeBetween(order, 'x', 'c'), null);
    assert.equal(rangeBetween(order, 'c', 'x'), null);
});

test('a click selects only that row and makes it the anchor', () => {
    assert.deepEqual(click('c'), { anchorId: 'c', selectedIds: ['c'] });
    assert.deepEqual(click('d', { anchorId: 'c', selectedIds: ['a', 'c'] }), {
        anchorId: 'd',
        selectedIds: ['d'],
    });
});

test('a click on the only selected row clears it', () => {
    assert.deepEqual(click('c', { anchorId: 'c', selectedIds: ['c'] }), {
        anchorId: null,
        selectedIds: [],
    });
});

test('Ctrl + click adds a row, or removes it, and moves the anchor to it', () => {
    assert.deepEqual(click('d', { anchorId: 'b', ctrl: true, selectedIds: ['b'] }), {
        anchorId: 'd',
        selectedIds: ['b', 'd'],
    });
    assert.deepEqual(click('b', { anchorId: 'd', ctrl: true, selectedIds: ['b', 'd'] }), {
        anchorId: 'b',
        selectedIds: ['d'],
    });
});

test('Shift + click selects from the anchor, downwards and upwards', () => {
    assert.deepEqual(click('e', { anchorId: 'b', selectedIds: ['b'], shift: true }), {
        anchorId: 'b',
        selectedIds: ['b', 'c', 'd', 'e'],
    });
    assert.deepEqual(click('b', { anchorId: 'e', selectedIds: ['e'], shift: true }), {
        anchorId: 'e',
        selectedIds: ['b', 'c', 'd', 'e'],
    });
});

test('a second Shift + click pivots on the same anchor and replaces the range', () => {
    // click 2, Shift-click 8, Shift-click 5: the selection is 2 to 5, not 2 to 8
    const first = click('b', { shift: false });
    const second = click('h', { ...first, shift: true });
    assert.deepEqual(second.selectedIds, ['b', 'c', 'd', 'e', 'f', 'g', 'h']);
    const third = click('e', { ...second, shift: true });
    assert.deepEqual(third, { anchorId: 'b', selectedIds: ['b', 'c', 'd', 'e'] });
    // and past the anchor, the other way
    const fourth = click('a', { ...third, shift: true });
    assert.deepEqual(fourth, { anchorId: 'b', selectedIds: ['a', 'b'] });
});

test('Shift + click drops rows picked with Ctrl before it, Ctrl+Shift keeps them', () => {
    const picked = { anchorId: 'f', selectedIds: ['a', 'f'] };
    assert.deepEqual(click('h', { ...picked, shift: true }).selectedIds, ['f', 'g', 'h']);
    assert.deepEqual(click('h', { ...picked, ctrl: true, shift: true }), {
        anchorId: 'f',
        selectedIds: ['a', 'f', 'g', 'h'],
    });
});

test('Ctrl+Shift adds a range without doubling rows already selected', () => {
    const result = click('d', { anchorId: 'b', ctrl: true, selectedIds: ['b', 'c'], shift: true });
    assert.deepEqual(result.selectedIds, ['b', 'c', 'd']);
});

test('Shift + click with no anchor, or none selected, selects just that row', () => {
    assert.deepEqual(click('d', { shift: true }), { anchorId: 'd', selectedIds: ['d'] });
    // the selection was cleared (the X in the bar) but the old anchor is still remembered
    assert.deepEqual(click('d', { anchorId: 'b', selectedIds: [], shift: true }), {
        anchorId: 'd',
        selectedIds: ['d'],
    });
});

test('Shift + click when the anchor row is gone (a new search) selects just that row', () => {
    assert.deepEqual(click('d', { anchorId: 'zzz', selectedIds: ['zzz'], shift: true }), {
        anchorId: 'd',
        selectedIds: ['d'],
    });
});

// --- arrow keys ------------------------------------------------------------------------------------

const move = (toId: string, rest: Partial<Parameters<typeof applyMove>[0]> = {}) =>
    applyMove({
        anchorId: null,
        ctrl: false,
        fromId: null,
        order,
        selectedIds: [],
        shift: false,
        toId,
        ...rest,
    });

test('an arrow selects only the next row and makes it the anchor', () => {
    assert.deepEqual(move('d', { anchorId: 'c', fromId: 'c', selectedIds: ['a', 'c'] }), {
        anchorId: 'd',
        selectedIds: ['d'],
    });
});

test('Shift + arrow grows from the anchor, and going back shrinks the range', () => {
    // on c, Shift+Down twice, then Shift+Up once
    const start = move('c');
    const down1 = move('d', { ...start, fromId: 'c', shift: true });
    assert.deepEqual(down1, { anchorId: 'c', selectedIds: ['c', 'd'] });
    const down2 = move('e', { ...down1, fromId: 'd', shift: true });
    assert.deepEqual(down2, { anchorId: 'c', selectedIds: ['c', 'd', 'e'] });
    const up = move('d', { ...down2, fromId: 'e', shift: true });
    assert.deepEqual(up, { anchorId: 'c', selectedIds: ['c', 'd'] });
    // and past the anchor the other way
    const up2 = move('c', { ...up, fromId: 'd', shift: true });
    const up3 = move('b', { ...up2, fromId: 'c', shift: true });
    assert.deepEqual(up3, { anchorId: 'c', selectedIds: ['b', 'c'] });
});

test('Shift + arrow after a Shift click keeps the same anchor', () => {
    const clicked = click('b');
    const ranged = click('d', { ...clicked, shift: true });
    assert.deepEqual(move('e', { ...ranged, fromId: 'd', shift: true }), {
        anchorId: 'b',
        selectedIds: ['b', 'c', 'd', 'e'],
    });
});

test('Shift + arrow with no anchor starts from the row the keyboard was on', () => {
    assert.deepEqual(move('e', { fromId: 'd', shift: true }), {
        anchorId: 'd',
        selectedIds: ['d', 'e'],
    });
    // nothing at all yet: just the row it moved to
    assert.deepEqual(move('a', { shift: true }), { anchorId: 'a', selectedIds: ['a'] });
});

test('Ctrl+Shift + arrow adds the range to what was picked before', () => {
    assert.deepEqual(
        move('g', { anchorId: 'f', ctrl: true, fromId: 'f', selectedIds: ['a', 'f'], shift: true }),
        { anchorId: 'f', selectedIds: ['a', 'f', 'g'] },
    );
});
