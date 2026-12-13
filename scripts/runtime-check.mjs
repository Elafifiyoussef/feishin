// plain JavaScript: there is nowhere to write a return type
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// What build_runtime.py (mubox repo) leaves out of the runtime's copy of app/ (ignore_patterns).
const SKIPPED = new Set(['.pytest_cache', '__pycache__', 'test']);
const skipped = (name) => SKIPPED.has(name) || name.endsWith('.pyc');

const files = (dir, base = dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (skipped(entry.name)) return [];
        const path = join(dir, entry.name);
        return entry.isDirectory() ? files(path, base) : [relative(base, path)];
    });

/**
 * The backend files that differ between the mubox repo's app/ and the runtime's copy of it:
 * changed, missing from the runtime, or gone from the repo. Empty when the runtime is up to date.
 */
export const staleFiles = (repoApp, runtimeApp) => {
    const inRepo = files(repoApp);
    let inRuntime;
    try {
        inRuntime = new Set(files(runtimeApp));
    } catch {
        return inRepo;
    }
    const changed = inRepo.filter(
        (file) =>
            !inRuntime.has(file) ||
            !readFileSync(join(repoApp, file)).equals(readFileSync(join(runtimeApp, file))),
    );
    const repoSet = new Set(inRepo);
    const gone = [...inRuntime].filter((file) => !repoSet.has(file));
    return [...changed, ...gone].sort();
};
