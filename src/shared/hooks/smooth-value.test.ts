// Run: node --test --experimental-strip-types src/shared/hooks/smooth-value.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    approach,
    // @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
} from './smooth-value.ts';

const run = (from: number, to: number, totalMs: number, frameMs: number, halfLifeMs = 200) => {
    let value = from;
    for (let t = 0; t < totalMs; t += frameMs) value = approach(value, to, frameMs, halfLifeMs);
    return value;
};

test('one half life covers half of the way', () => {
    assert.ok(Math.abs(approach(0, 100, 200, 200) - 50) < 1e-9);
    assert.ok(Math.abs(approach(40, 0, 200, 200) - 20) < 1e-9);
});

test('the path is the same at 60 and at 20 frames a second', () => {
    const at60 = run(0, 100, 600, 1000 / 60);
    const at20 = run(0, 100, 600, 50);
    assert.ok(Math.abs(at60 - at20) < 0.5, `${at60} vs ${at20}`);
});

test('it only moves toward the target, never past it', () => {
    let up = 0;
    let down = 100;
    for (let i = 0; i < 300; i++) {
        const nextUp = approach(up, 60, 16, 200);
        const nextDown = approach(down, 60, 16, 200);
        assert.ok(nextUp >= up && nextUp <= 60);
        assert.ok(nextDown <= down && nextDown >= 60);
        up = nextUp;
        down = nextDown;
    }
});

test('it lands on the target instead of creeping toward it forever', () => {
    assert.equal(run(0, 100, 5000, 16), 100);
    assert.equal(approach(99.97, 100, 16, 200), 100);
});

test('a value already at the target stays there', () => {
    assert.equal(approach(55, 55, 16, 200), 55);
});

test('a download that arrives in steps of 10 glides: the next frame moves a little, not a step', () => {
    // the percent jumps from 20 to 30; the first frame after it moves well under 10
    const frame = approach(20, 30, 16, 200) - 20;
    assert.ok(frame > 0 && frame < 1, `${frame}`);
});
