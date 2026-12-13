// Copies the mubox backend runtime into resources/mubox-runtime, where the app (dev) and the
// installer (electron-builder extraResources) take it from.
//
// The runtime is built by the mubox repo:  python packaging/desktop/build_runtime.py
// It is looked for in MUBOX_RUNTIME_DIR, else in ../mubox/dist/desktop-runtime.
// When the mubox repo is next to this one, the runtime's backend must match the repo's app/ (a
// backend change needs a new runtime first), so an installer never ships an older backend.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { staleFiles } from './runtime-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(
    process.env.MUBOX_RUNTIME_DIR ?? join(root, '..', 'mubox', 'dist', 'desktop-runtime'),
);
const target = join(root, 'resources', 'mubox-runtime');

if (!existsSync(join(source, 'start.py'))) {
    console.error(`No mubox runtime in ${source}.`);
    console.error('Build it in the mubox repo: python packaging/desktop/build_runtime.py');
    process.exit(1);
}

const repoApp = join(root, '..', 'mubox', 'app');
if (existsSync(repoApp)) {
    const stale = staleFiles(repoApp, join(source, 'app'));
    if (stale.length > 0) {
        console.error(`The runtime in ${source} does not have the backend in ${repoApp}:`);
        for (const file of stale.slice(0, 10)) console.error(`  ${file}`);
        if (stale.length > 10) console.error(`  and ${stale.length - 10} more`);
        console.error('Rebuild it in the mubox repo: python packaging/desktop/build_runtime.py');
        process.exit(1);
    }
}

rmSync(target, { force: true, recursive: true });
cpSync(source, target, { recursive: true });
console.log(`mubox runtime copied to ${target}`);
