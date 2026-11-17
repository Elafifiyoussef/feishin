// Copies the mubox backend runtime into resources/mubox-runtime, where the app (dev) and the
// installer (electron-builder extraResources) take it from.
//
// The runtime is built by the mubox repo:  python packaging/desktop/build_runtime.py
// It is looked for in MUBOX_RUNTIME_DIR, else in ../mubox/dist/desktop-runtime.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

rmSync(target, { force: true, recursive: true });
cpSync(source, target, { recursive: true });
console.log(`mubox runtime copied to ${target}`);
