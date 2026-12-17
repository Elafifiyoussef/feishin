// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/visible-range.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
import { visibleRange } from './visible-range.ts';

const cards = (count: number, height = 100) => Array.from({ length: count }, () => height);

test('visibleRange: draws only the cards that touch the view', () => {
    // cards of 100 px with 10 px between: card i starts at 110 * i
    assert.deepEqual(visibleRange(cards(100), 10, 0, 300), {
        after: 97 * 110,
        before: 0,
        end: 3,
        start: 0,
    });
    assert.deepEqual(visibleRange(cards(100), 10, 1000, 1300), {
        after: 88 * 110,
        before: 9 * 110,
        end: 12,
        start: 9,
    });
});

test('visibleRange: the space before and after plus the drawn cards is the whole list', () => {
    const heights = [80, 300, 120, 40, 500, 90, 60, 200];
    const gap = 16;
    const whole = heights.reduce((sum, h) => sum + h, 0) + gap * (heights.length - 1);
    for (const from of [0, 150, 420, 900, 1300]) {
        const { after, before, end, start } = visibleRange(heights, gap, from, from + 250);
        const drawn =
            heights.slice(start, end).reduce((sum, h) => sum + h, 0) + gap * (end - start - 1);
        assert.equal(before + drawn + after, whole, `from ${from}`);
        assert.ok(start < end);
    }
});

test('visibleRange: past the end, the last card stays drawn', () => {
    assert.deepEqual(visibleRange(cards(3), 10, 5000, 5300), {
        after: 0,
        before: 220,
        end: 3,
        start: 2,
    });
});

test('visibleRange: an empty list draws nothing', () => {
    assert.deepEqual(visibleRange([], 10, 0, 500), { after: 0, before: 0, end: 0, start: 0 });
});
