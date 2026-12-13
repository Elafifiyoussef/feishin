import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    statSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { test } from 'node:test';

import {
    checkTarget,
    isSameOrInside,
    MoveError,
    moveSongs,
    removeOld,
    restoreDb,
    REWRITE_PATHS_PY,
    rewritePaths,
    undoMove,
} from '../../src/main/features/core/local-library/music-folder.ts';

// Tests for moving the music folder (Settings > This PC > Music folder > Change...).
//   node --test scripts/tests/music-folder.test.mts      (Node 22.18 or newer, and Python 3)
// The "other drive" tests need a second file system: /dev/shm on Linux, or set MUBOX_TEST_OTHER_DRIVE
// (for example D:\\Temp on Windows). Set MUBOX_TEST_PYTHON when Python is not `python3`.
const PYTHON =
    process.env.MUBOX_TEST_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
const OTHER_DRIVE =
    process.env.MUBOX_TEST_OTHER_DRIVE ?? (existsSync('/dev/shm') ? '/dev/shm' : undefined);
const otherDrive = { skip: OTHER_DRIVE ? false : 'no second drive (MUBOX_TEST_OTHER_DRIVE)' };

const tmp = (base = tmpdir()): string => mkdtempSync(join(base, 'mf-'));
const library = (root: string): void => {
    mkdirSync(join(root, 'Artist', 'Album'), { recursive: true });
    writeFileSync(join(root, 'Artist', 'Album', '01 song.opus'), 'song one');
    writeFileSync(join(root, 'Artist', 'Album', '02 song.opus'), Buffer.alloc(3_000_000, 7));
    writeFileSync(join(root, 'loose.mp3'), 'loose');
    writeFileSync(join(root, 'desktop.ini'), 'x');
    utimesSync(join(root, 'loose.mp3'), new Date('2020-01-01'), new Date('2020-01-01'));
};
const tree = (root: string): string[] =>
    existsSync(root)
        ? readdirSync(root, { recursive: true })
              .map((p) => String(p).split(sep).join('/'))
              .sort()
        : [];

test('isSameOrInside', () => {
    assert.ok(isSameOrInside('/a/b', '/a'));
    assert.ok(isSameOrInside('/a', '/a/'));
    assert.ok(!isSameOrInside('/ab', '/a'));
});

test('checkTarget refuses bad targets', async () => {
    const base = tmp();
    const from = join(base, 'music');
    library(from);
    await assert.rejects(checkTarget(from, from), MoveError);
    await assert.rejects(checkTarget(from, join(from, 'sub')), /outside/);
    const used = join(base, 'used');
    mkdirSync(used);
    writeFileSync(join(used, 'a.mp3'), 'a');
    await assert.rejects(checkTarget(from, used), /empty folder/);
    const file = join(base, 'afile');
    writeFileSync(file, '');
    await assert.rejects(checkTarget(from, file), /file, not a folder/);
});

test('checkTarget accepts an empty or new folder', async () => {
    const base = tmp();
    const from = join(base, 'music');
    library(from);
    const only = join(base, 'onlyini');
    mkdirSync(only);
    writeFileSync(join(only, 'Thumbs.db'), '');
    const plan = await checkTarget(from, only);
    assert.equal(plan.created, false);
    assert.equal(plan.sameDrive, true);
    assert.equal(plan.files.length, 3); // desktop.ini left out
    const plan2 = await checkTarget(from, join(base, 'new', 'deep'));
    assert.equal(plan2.created, true);
    assert.deepEqual(readdirSync(join(base, 'new', 'deep')), []); // write test file removed
});

test('same drive: rename, undo, then removeOld', async () => {
    const base = tmp();
    const from = join(base, 'music');
    const to = join(base, 'moved');
    library(from);
    const before = tree(from);
    const plan = await checkTarget(from, to);
    const seen: number[] = [];
    const moved = await moveSongs(from, to, plan, (p) => seen.push(p.done));
    assert.equal(moved.mode, 'rename');
    assert.deepEqual(
        tree(to),
        before.filter((p) => p !== 'desktop.ini'),
    );
    assert.deepEqual(tree(from), ['desktop.ini']);
    await undoMove(from, to, moved, plan);
    assert.deepEqual(tree(from), before);
    assert.equal(existsSync(to), false); // made by the move, removed by the undo
    const plan2 = await checkTarget(from, to);
    const moved2 = await moveSongs(from, to, plan2, () => {});
    assert.equal(await removeOld(from, moved2), true);
    assert.equal(existsSync(from), false);
});

test('other drive: copy checked, keeps dates, undo removes copies only', otherDrive, async () => {
    const from = join(tmp(), 'music');
    library(from);
    const to = join(tmp(OTHER_DRIVE), 'music');
    const plan = await checkTarget(from, to);
    assert.equal(plan.sameDrive, false);
    const moved = await moveSongs(from, to, plan, () => {});
    assert.equal(moved.mode, 'copy');
    assert.deepEqual(tree(to), [
        'Artist',
        'Artist/Album',
        'Artist/Album/01 song.opus',
        'Artist/Album/02 song.opus',
        'loose.mp3',
    ]);
    assert.deepEqual(
        readFileSync(join(to, 'Artist/Album/02 song.opus')),
        readFileSync(join(from, 'Artist/Album/02 song.opus')),
    );
    assert.equal(statSync(join(to, 'loose.mp3')).mtime.getTime(), new Date('2020-01-01').getTime());
    const fromTree = tree(from);
    await undoMove(from, to, moved, plan);
    assert.equal(existsSync(to), false);
    assert.deepEqual(tree(from), fromTree);
});

test('other drive: a failed copy undoes itself', otherDrive, async () => {
    const from = join(tmp(), 'music');
    library(from);
    const to = join(tmp(OTHER_DRIVE), 'music');
    const plan = await checkTarget(from, to);
    // something appears in the way of the last file after the check
    writeFileSync(join(to, 'loose.mp3'), 'in the way');
    await assert.rejects(moveSongs(from, to, plan, () => {}));
    // its own copies and folders are gone; the file it did not make stays
    assert.deepEqual(tree(to), ['loose.mp3']);
    assert.equal(readFileSync(join(to, 'loose.mp3'), 'utf8'), 'in the way');
    assert.equal(readFileSync(join(from, 'loose.mp3'), 'utf8'), 'loose');
});

test(
    'other drive: removeOld deletes originals and keeps a folder with other files',
    otherDrive,
    async () => {
        const from = join(tmp(), 'music');
        library(from);
        writeFileSync(join(from, 'Artist', 'notes.txt'), 'mine');
        const to = join(tmp(OTHER_DRIVE), 'music');
        const plan = await checkTarget(from, to);
        // the user's own file is part of the folder, so it moves too
        const moved = await moveSongs(from, to, plan, () => {});
        assert.equal(await removeOld(from, moved), true);
        assert.ok(existsSync(join(to, 'Artist', 'notes.txt')));
        // a file created after the move keeps the old folder
        const from2 = join(tmp(), 'music');
        library(from2);
        const to2 = join(tmp(OTHER_DRIVE), 'music');
        const moved2 = await moveSongs(from2, to2, await checkTarget(from2, to2), () => {});
        writeFileSync(join(from2, 'late.mp3'), 'late');
        assert.equal(await removeOld(from2, moved2), false);
        assert.deepEqual(tree(from2), ['desktop.ini', 'late.mp3']);
    },
);

const makeDb = (db: string, rows: [string, string, string][]): void => {
    execFileSync(PYTHON, [
        '-X',
        'utf8',
        '-c',
        `
import sqlite3, sys, json
con = sqlite3.connect(sys.argv[1]); con.execute('pragma journal_mode=wal')
con.execute('create table videos (id integer primary key, library_path text, title text)')
con.execute('create table copies (id integer primary key, library_path text)')
con.execute('create table trash (id integer primary key, from_path text, n integer)')
for t, c, v in json.loads(sys.argv[2]):
    con.execute('insert into %s (%s) values (?)' % (t, c), (v,))
con.commit()
`,
        db,
        JSON.stringify(rows),
    ]);
};
const dump = (db: string): string[] =>
    execFileSync(PYTHON, [
        '-X',
        'utf8',
        '-c',
        `
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
for t in ('videos', 'copies', 'trash'):
    for r in con.execute('select * from ' + t): print(t, *r)
`,
        db,
    ])
        .toString()
        .trim()
        .split(/\r?\n/);

test(
    'rewritePaths (POSIX): changes the folder and paths inside it only, with a backup',
    { skip: process.platform === 'win32' && 'POSIX paths' },
    async () => {
        const base = tmp();
        const db = join(base, 'mubox.db');
        const backup = db + '.before-move';
        makeDb(db, [
            ['videos', 'library_path', '/m/mubox/A/s.opus'],
            ['videos', 'library_path', '/m/mubox2/A/s.opus'],
            ['videos', 'title', '/m/mubox/A/s.opus'],
            ['copies', 'library_path', '/m/mubox'],
            ['trash', 'from_path', '/m/mubox/B/t.opus'],
            ['trash', 'from_path', '/other/x.opus'],
        ]);
        const before = dump(db);
        const changed = await rewritePaths(PYTHON, db, '/m/mubox/', '/n/new', backup);
        assert.deepEqual(changed, {
            'copies.library_path': 1,
            'trash.from_path': 1,
            'videos.library_path': 1,
            'videos.title': 1,
        });
        assert.deepEqual(dump(db), [
            'videos 1 /n/new/A/s.opus None',
            'videos 2 /m/mubox2/A/s.opus None',
            'videos 3 None /n/new/A/s.opus',
            'copies 1 /n/new',
            'trash 1 /n/new/B/t.opus None',
            'trash 2 /other/x.opus None',
        ]);
        assert.deepEqual(dump(backup), before);
        await restoreDb(db, backup);
        assert.deepEqual(dump(db), before);
    },
);

test('rewritePaths: paths inside JSON values (trash copies, batch undo)', async () => {
    const base = tmp();
    const db = join(base, 'mubox.db');
    const copies = JSON.stringify([
        { from: '/m/mubox/A/é.opus', id: 3, to: '/data/trash/x.opus' },
        { from: '/m/mubox2/A/b.opus', id: 4, to: null },
    ]);
    makeDb(db, [
        ['videos', 'title', copies],
        ['videos', 'title', '[not json'],
        ['videos', 'title', JSON.stringify({ n: 1 })],
    ]);
    const changed = await rewritePaths(PYTHON, db, '/m/mubox', '/n/new', `${db}.bak`);
    assert.deepEqual(changed, { 'videos.title': 1 });
    const rows = dump(db);
    assert.deepEqual(JSON.parse(rows[0].slice('videos 1 None '.length)), [
        { from: '/n/new/A/é.opus', id: 3, to: '/data/trash/x.opus' },
        { from: '/m/mubox2/A/b.opus', id: 4, to: null },
    ]);
    assert.equal(rows[1], 'videos 2 None [not json');
});

test('rewritePaths: no database yet', async () => {
    const base = tmp();
    assert.deepEqual(
        await rewritePaths(PYTHON, join(base, 'none.db'), '/a', '/b', join(base, 'b')),
        {},
    );
});

test('rewrite script with Windows paths (ntpath)', () => {
    const base = tmp();
    const db = join(base, 'mubox.db');
    makeDb(db, [
        ['videos', 'library_path', 'C:\\Users\\Phos10\\Music\\mubox\\Artist\\s.opus'],
        ['videos', 'library_path', 'c:/users/phos10/music/mubox/Artist/t.opus'],
        ['copies', 'library_path', 'C:\\Users\\Phos10\\Music\\muboxold\\x.opus'],
        ['trash', 'from_path', 'C:\\Users\\Phos10\\Music\\mubox'],
    ]);
    const wrapper =
        'import os, ntpath, sys; os.path = ntpath; sys.argv = sys.argv[1:]; exec(sys.argv[0])';
    const out = execFileSync(PYTHON, [
        '-X',
        'utf8',
        '-c',
        wrapper,
        REWRITE_PATHS_PY,
        db,
        'C:\\Users\\Phos10\\Music\\mubox\\',
        'D:\\Music',
        db + '.bak',
    ]).toString();
    assert.deepEqual(JSON.parse(out), { 'trash.from_path': 1, 'videos.library_path': 2 });
    assert.deepEqual(dump(db), [
        'videos 1 D:\\Music\\Artist\\s.opus None',
        'videos 2 D:\\Music/Artist/t.opus None',
        'copies 1 C:\\Users\\Phos10\\Music\\muboxold\\x.opus',
        'trash 1 D:\\Music None',
    ]);
});
