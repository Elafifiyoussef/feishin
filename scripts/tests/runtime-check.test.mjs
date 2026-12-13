// plain JavaScript: there is nowhere to write a return type
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { staleFiles } from '../runtime-check.mjs';

// The check that stops `pnpm fetch:runtime` (and so the installer) from taking a runtime whose
// backend is not the mubox repo's.   node --test scripts/tests/runtime-check.test.mjs

const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'runtime-check-'));
    const repo = join(dir, 'app');
    mkdirSync(join(repo, 'routes'), { recursive: true });
    mkdirSync(join(repo, 'test'));
    writeFileSync(join(repo, 'main.py'), 'print(1)\n');
    writeFileSync(join(repo, 'routes', 'songs.py'), 'songs = []\n');
    writeFileSync(join(repo, 'test', 'test_main.py'), 'def test(): pass\n');
    const runtime = join(dir, 'runtime', 'app');
    // what build_runtime.py copies: everything but tests and Python's caches
    cpSync(repo, runtime, { filter: (src) => !src.endsWith('test'), recursive: true });
    mkdirSync(join(runtime, '__pycache__'));
    writeFileSync(join(runtime, '__pycache__', 'main.cpython-313.pyc'), 'x');
    return { dir, repo, runtime };
};

test('a runtime built from the repo is up to date', () => {
    const { dir, repo, runtime } = setup();
    assert.deepEqual(staleFiles(repo, runtime), []);
    rmSync(dir, { recursive: true });
});

test('a changed, new or removed backend file makes it stale', () => {
    const { dir, repo, runtime } = setup();
    writeFileSync(join(repo, 'routes', 'songs.py'), 'songs = [1]\n');
    writeFileSync(join(repo, 'trash.py'), 'trash = []\n');
    writeFileSync(join(runtime, 'old.py'), 'gone = True\n');
    assert.deepEqual(staleFiles(repo, runtime), ['old.py', join('routes', 'songs.py'), 'trash.py']);
    rmSync(dir, { recursive: true });
});

test('no backend in the runtime at all is stale', () => {
    const { dir, repo } = setup();
    assert.deepEqual(staleFiles(repo, join(dir, 'nowhere')), [
        'main.py',
        join('routes', 'songs.py'),
    ]);
    rmSync(dir, { recursive: true });
});
