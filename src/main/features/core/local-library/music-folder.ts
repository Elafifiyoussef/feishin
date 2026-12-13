import { execFile } from 'child_process';
import { createHash } from 'crypto';
import { createReadStream, createWriteStream, promises as fs } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';

/**
 * Moving the music folder (Settings > This PC > Music folder > Change...). Nothing here starts or stops
 * the programs: index.ts stops Navidrome and the backend, calls these steps, and starts them again.
 * Navidrome keeps songs by their path inside the folder, so play counts, stars, ratings and playlists
 * stay after a move and rescan (checked on Navidrome 0.64.2). The backend keeps full paths in its
 * database: rewritePaths changes them.
 */

/** What a finished move did, so that it can be undone. */
export interface Moved {
    /** files copied to another drive (relative paths), or entries renamed on the same drive */
    entries: string[];
    /** folders this move created in the new folder, deepest last */
    madeDirs: string[];
    mode: 'copy' | 'rename';
}

export interface MoveProgress {
    done: number;
    total: number;
}

export class MoveError extends Error {}

// files Windows (and macOS) put in any folder by themselves: they do not make a folder "used"
const SYSTEM_FILES = new Set([
    '$recycle.bin',
    '.ds_store',
    'desktop.ini',
    'system volume information',
    'thumbs.db',
]);
const isSystemFile = (name: string) => SYSTEM_FILES.has(name.toLowerCase());

const key = (path: string) => {
    const full = resolve(path);
    return process.platform === 'win32' ? full.toLowerCase() : full;
};

/** True when `child` is `parent` or inside it (Windows: letter case does not matter). */
export const isSameOrInside = (child: string, parent: string) => {
    const c = key(child);
    const p = key(parent);
    return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
};

const exists = (path: string) =>
    fs.stat(path).then(
        () => true,
        () => false,
    );

/** The folder itself, or the nearest parent that exists (to ask about its drive). */
const nearestExisting = async (path: string) => {
    let at = resolve(path);
    while (!(await exists(at))) {
        const up = dirname(at);
        if (up === at) break;
        at = up;
    }
    return at;
};

/** Every file under `root`, as paths relative to it, with their sizes. */
export const listFiles = async (root: string) => {
    const files: { path: string; size: number }[] = [];
    const walk = async (folder: string) => {
        for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
            const full = join(folder, entry.name);
            if (entry.isDirectory()) await walk(full);
            else if (entry.isFile() && !isSystemFile(entry.name)) {
                files.push({ path: relative(root, full), size: (await fs.stat(full)).size });
            }
        }
    };
    if (await exists(root)) await walk(root);
    return files;
};

export interface MovePlan {
    bytes: number;
    /** the new folder did not exist before: undoing removes it again */
    created: boolean;
    files: { path: string; size: number }[];
    sameDrive: boolean;
}

/**
 * Checks the new folder before anything stops: not the same folder, not inside the old one, empty
 * (a move only: a folder that already has music would leave songs mubox does not know), writable, and
 * with room for the songs when they have to be copied to another drive.
 */
export const checkTarget = async (from: string, to: string): Promise<MovePlan> => {
    if (!to || !resolve(to)) throw new MoveError('Choose a folder');
    if (isSameOrInside(to, from)) {
        throw new MoveError('Choose a folder outside the current music folder');
    }
    const created = !(await exists(to));
    if (!created) {
        const stat = await fs.stat(to);
        if (!stat.isDirectory()) throw new MoveError('The new place is a file, not a folder');
        const used = (await fs.readdir(to)).filter((name) => !isSystemFile(name));
        if (used.length) {
            throw new MoveError('Choose an empty folder: this one already has files in it');
        }
    }

    // writable: make it (it may not exist yet) and write a small file in it
    try {
        await fs.mkdir(to, { recursive: true });
        const probe = join(to, `.mubox-write-test-${process.pid}`);
        await fs.writeFile(probe, '');
        await fs.rm(probe, { force: true });
    } catch {
        throw new MoveError('mubox cannot write to this folder. Choose another one.');
    }

    try {
        const files = await listFiles(from);
        const bytes = files.reduce((sum, file) => sum + file.size, 0);
        const fromDrive = (await fs.stat(await nearestExisting(from))).dev;
        const sameDrive = fromDrive === (await fs.stat(to)).dev;
        if (!sameDrive) {
            const space = await fs.statfs(to);
            const free = space.bavail * space.bsize;
            const margin = 50 * 1024 * 1024;
            if (free < bytes + margin) {
                throw new MoveError(
                    `Not enough free space there: the songs need ${gb(bytes + margin)}, the drive has ${gb(free)}`,
                );
            }
        }
        return { bytes, created, files, sameDrive };
    } catch (error) {
        if (created) await fs.rmdir(to).catch(() => {});
        throw error;
    }
};

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

const BUSY = new Set(['EACCES', 'EBUSY', 'EPERM']);

/** Windows may still hold a file for a moment after its program stopped: try a few times. */
const withRetry = async <T>(job: () => Promise<T>, tries = 5): Promise<T> => {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await job();
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code ?? '';
            if (attempt >= tries || !BUSY.has(code)) throw error;
            await new Promise((done) => setTimeout(done, 500 * attempt));
        }
    }
};

const hashFile = async (path: string) => {
    const hash = createHash('sha256');
    await pipeline(createReadStream(path), hash);
    return hash.digest('hex');
};

/** Copies one file, keeping its dates, and checks the copy reads back the same. */
const copyChecked = async (source: string, target: string) => {
    const hash = createHash('sha256');
    const tee = new Transform({
        transform(chunk, _encoding, done) {
            hash.update(chunk);
            done(null, chunk);
        },
    });
    await pipeline(createReadStream(source), tee, createWriteStream(target, { flags: 'wx' }));
    const stat = await fs.stat(source);
    await fs.utimes(target, stat.atime, stat.mtime);
    if ((await hashFile(target)) !== hash.digest('hex')) {
        throw new MoveError(`A song did not copy correctly: ${source}`);
    }
};

/**
 * Moves everything in `from` into `to`. Same drive: each entry is renamed (instant). Another drive:
 * each file is copied and checked; the originals stay until `removeOld`, so that undoing only
 * removes the copies. Undoes its own part when a step fails, then throws.
 */
export const moveSongs = async (
    from: string,
    to: string,
    plan: MovePlan,
    onProgress: (progress: MoveProgress) => void,
): Promise<Moved> => {
    const moved: Moved = { entries: [], madeDirs: [], mode: plan.sameDrive ? 'rename' : 'copy' };
    try {
        if (plan.sameDrive) {
            // Windows' own files stay behind: the new folder may have its own
            const names = ((await exists(from)) ? await fs.readdir(from) : []).filter(
                (name) => !isSystemFile(name),
            );
            onProgress({ done: 0, total: names.length });
            for (const name of names) {
                await withRetry(() => fs.rename(join(from, name), join(to, name)));
                moved.entries.push(name);
                onProgress({ done: moved.entries.length, total: names.length });
            }
            return moved;
        }

        const total = plan.files.length;
        onProgress({ done: 0, total });
        for (const file of plan.files) {
            const target = join(to, file.path);
            let folder = dirname(target);
            const missing: string[] = [];
            while (
                isSameOrInside(folder, to) &&
                key(folder) !== key(to) &&
                !(await exists(folder))
            ) {
                missing.unshift(folder);
                folder = dirname(folder);
            }
            for (const dir of missing) {
                await fs.mkdir(dir);
                moved.madeDirs.push(dir);
            }
            try {
                await copyChecked(join(from, file.path), target);
            } catch (error) {
                // a half-written copy goes; a file that was already there (EEXIST) is not ours
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
                    await fs.rm(target, { force: true });
                }
                throw error;
            }
            moved.entries.push(file.path);
            onProgress({ done: moved.entries.length, total });
        }
        return moved;
    } catch (error) {
        await undoMove(from, to, moved, plan);
        throw error;
    }
};

/** Puts the songs back where they were (renamed back, or the copies removed). */
export const undoMove = async (from: string, to: string, moved: Moved, plan: MovePlan) => {
    const problems: unknown[] = [];
    if (moved.mode === 'rename') {
        for (const name of [...moved.entries].reverse()) {
            await withRetry(() => fs.rename(join(to, name), join(from, name))).catch((error) =>
                problems.push(error),
            );
        }
    } else {
        for (const path of moved.entries) {
            await fs.rm(join(to, path), { force: true }).catch((error) => problems.push(error));
        }
        for (const dir of [...moved.madeDirs].reverse()) {
            await fs.rmdir(dir).catch(() => {});
        }
    }
    moved.entries = [];
    moved.madeDirs = [];
    if (plan.created) await fs.rmdir(to).catch(() => {});
    if (problems.length) {
        throw new Error(`Some songs could not be put back (${problems.length}). See the logs.`);
    }
};

/** Removes folders left empty under `root` (deepest first), then `root` itself if it is empty. */
const removeEmptyFolders = async (root: string): Promise<boolean> => {
    if (!(await exists(root))) return true;
    let empty = true;
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
        if (entry.isDirectory() && (await removeEmptyFolders(join(root, entry.name)))) continue;
        if (entry.isFile() && isSystemFile(entry.name)) continue;
        empty = false;
    }
    if (!empty) return false;
    try {
        await fs.rm(root, { recursive: true }); // only Windows' own files are left in it
        return true;
    } catch {
        return false;
    }
};

/**
 * After everything works from the new folder: deletes the copied originals (another drive), then the
 * old folder if nothing else is left in it. Returns true when the old folder is gone.
 */
export const removeOld = async (from: string, moved: Moved) => {
    if (moved.mode === 'copy') {
        for (const path of moved.entries) {
            await withRetry(() => fs.rm(join(from, path), { force: true }));
        }
    }
    return removeEmptyFolders(from);
};

/**
 * Rewrites the backend's saved song paths from the old folder to the new one, after a backup with
 * SQLite's own backup (it also takes what is still in the -wal file). Runs with the runtime's Python,
 * whose sqlite3 is always there. Every text value that is the old folder or a path inside it changes,
 * in every table, in one transaction, also inside JSON values: today that is videos.library_path,
 * copies.library_path, trash.from_path, the paths in trash.copies and in batch_items.data (the
 * backend's app/store.py). Prints the number of changed values per column as JSON.
 */
export const REWRITE_PATHS_PY = String.raw`
import json, os, sqlite3, sys

db, old, new, backup = sys.argv[1:5]
seps = ('\\', '/')
old = old.rstrip('\\/')
new = new.rstrip('\\/')
old_key = os.path.normcase(old)

def moved(value):
    k = os.path.normcase(value)
    if k == old_key:
        return new
    if k.startswith(old_key) and value[len(old)] in seps:
        return new + value[len(old):]
    return None

def walk(x, hit):
    if isinstance(x, str):
        to = moved(x)
        if to is None:
            return x
        hit.append(1)
        return to
    if isinstance(x, list):
        return [walk(i, hit) for i in x]
    if isinstance(x, dict):
        return {k: walk(v, hit) for k, v in x.items()}
    return x

def fix(value):
    to = moved(value)
    if to is not None or value[:1] not in '[{':
        return to
    # JSON with paths inside: trash.copies [{id, from, to}], batch_items.data (undo of the last batch)
    try:
        data = json.loads(value)
    except ValueError:
        return None
    hit = []
    data = walk(data, hit)
    return json.dumps(data, ensure_ascii=False) if hit else None

con = sqlite3.connect(db)
dst = sqlite3.connect(backup)
con.backup(dst)
dst.close()

changed = {}
with con:
    tables = [r[0] for r in con.execute(
        "select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")]
    for table in tables:
        cols = [r[1] for r in con.execute('pragma table_info("%s")' % table.replace('"', '""'))]
        try:
            rows = con.execute('select rowid, * from "%s"' % table.replace('"', '""')).fetchall()
        except sqlite3.OperationalError:
            continue  # a table without rowid: mubox has none
        for row in rows:
            for col, value in zip(cols, row[1:]):
                if not isinstance(value, str):
                    continue
                to = fix(value)
                if to is None:
                    continue
                con.execute('update "%s" set "%s" = ? where rowid = ?' % (
                    table.replace('"', '""'), col.replace('"', '""')), (to, row[0]))
                name = table + '.' + col
                changed[name] = changed.get(name, 0) + 1
con.close()
print(json.dumps(changed))
`;

/** Runs REWRITE_PATHS_PY. Returns the changed values per column. */
export const rewritePaths = async (
    python: string,
    db: string,
    from: string,
    to: string,
    backup: string,
): Promise<Record<string, number>> => {
    await fs.rm(backup, { force: true }); // an older backup must never be put back
    if (!(await exists(db))) return {}; // the backend never ran: nothing saved yet
    const { stdout } = await promisify(execFile)(
        python,
        ['-X', 'utf8', '-I', '-c', REWRITE_PATHS_PY, db, from, to, backup],
        { timeout: 120000, windowsHide: true },
    );
    return JSON.parse(stdout.trim().split('\n').pop() || '{}');
};

/** Puts the database back as it was before rewritePaths. */
export const restoreDb = async (db: string, backup: string) => {
    if (!(await exists(backup))) return;
    await fs.rm(`${db}-wal`, { force: true });
    await fs.rm(`${db}-shm`, { force: true });
    await fs.copyFile(backup, db);
};
