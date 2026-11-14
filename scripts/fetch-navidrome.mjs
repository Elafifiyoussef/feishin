import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

/**
 * Downloads the pinned Navidrome for Windows x64 (the local library, "My music"), checks its SHA-256
 * and puts navidrome.exe + its license in resources/navidrome/win32-x64/. The binary is not committed:
 * run `pnpm fetch:navidrome` once before `pnpm dev` or packaging. To update, change VERSION and SHA256
 * (the value is on the GitHub release page, in navidrome_checksums.txt).
 */
const VERSION = '0.64.2';
const SHA256 = '72e06c9101fca6b14ff1437f9a56beb7ad6fe4bd7f25ff62cd5b70a075fee305';
const ASSET = `navidrome_${VERSION}_windows_amd64.zip`;
const URL = `https://github.com/navidrome/navidrome/releases/download/v${VERSION}/${ASSET}`;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'resources', 'navidrome', 'win32-x64');
const versionFile = path.join(dest, 'VERSION');

if (
    existsSync(path.join(dest, 'navidrome.exe')) &&
    existsSync(versionFile) &&
    readFileSync(versionFile, 'utf8').trim() === VERSION
) {
    console.log(`Navidrome ${VERSION} is already in ${dest}`);
    process.exit(0);
}

console.log(`Downloading ${URL}`);
const response = await fetch(URL);
if (!response.ok) throw new Error(`Download failed: ${response.status}`);
const zip = Buffer.from(await response.arrayBuffer());

const sha = createHash('sha256').update(zip).digest('hex');
if (sha !== SHA256) throw new Error(`Checksum mismatch: expected ${SHA256}, got ${sha}`);

const tmp = path.join(os.tmpdir(), `navidrome-${VERSION}-${process.pid}`);
rmSync(tmp, { force: true, recursive: true });
mkdirSync(tmp, { recursive: true });
const zipPath = path.join(tmp, ASSET);
writeFileSync(zipPath, zip);

rmSync(dest, { force: true, recursive: true });
mkdirSync(dest, { recursive: true });
// bsdtar ships with Windows 10+ and reads zip files; on other systems `tar` may not, use unzip there
const tar =
    process.platform === 'win32'
        ? path.join(process.env.SystemRoot, 'System32', 'tar.exe')
        : 'bsdtar';
execFileSync(tar, ['-xf', zipPath, '-C', dest], { stdio: 'inherit' });
rmSync(tmp, { force: true, recursive: true });

if (!existsSync(path.join(dest, 'navidrome.exe')))
    throw new Error('navidrome.exe is not in the zip');
writeFileSync(versionFile, `${VERSION}\n`);
writeFileSync(
    path.join(dest, 'NOTICE.txt'),
    [
        `Navidrome ${VERSION} (navidrome.exe), unmodified, from`,
        URL,
        '',
        'Navidrome is free software under the GNU General Public License v3.0 (see LICENSE).',
        `Source code for this version: https://github.com/navidrome/navidrome/tree/v${VERSION}`,
        '',
    ].join('\n'),
);
console.log(`Navidrome ${VERSION} is ready in ${dest}`);
