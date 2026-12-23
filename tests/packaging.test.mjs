// Packaging contract checks against the make.fun kit:
// screenshots/ holds only 3-4 PNG/JPEG images within caps, game/ has no
// network references, the claim file names a wallet, and main.ts writes
// game/, screenshots/ and a generated dossier.json to MAKEFUN_OUTPUT_DIR.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let failures = 0;
function check(name, ok) {
  console.log((ok ? 'ok - ' : 'FAIL - ') + name);
  if (!ok) failures++;
}

// Screenshots: only images, 3-4 of them, each <= 256 KiB, PNG or JPEG.
const shots = readdirSync(join(root, 'screenshots')).sort();
check('screenshots count is 3 or 4', shots.length >= 3 && shots.length <= 4);
for (const name of shots) {
  const path = join(root, 'screenshots', name);
  const head = readFileSync(path).subarray(0, 8);
  const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  check(`screenshots/${name} is PNG/JPEG within 256 KiB`,
    (isPng || isJpeg) && statSync(path).size <= 262144);
}

// No network references in the game source.
for (const name of ['index.html', 'botarena-core.js']) {
  const text = readFileSync(join(root, 'game', name), 'utf8');
  check(`game/${name} has no http(s) or fetch reference`,
    !/https?:\/\//.test(text) && !/\bfetch\s*\(/.test(text));
}

// Claim file names the payout wallet.
const owner = JSON.parse(readFileSync(join(root, '.makefun', 'owner.json'), 'utf8'));
check('.makefun/owner.json holds a base58 wallet',
  typeof owner.wallet === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner.wallet));

// main.ts packaging run into a temp output dir.
const out = mkdtempSync(join(tmpdir(), 'botarena-out-'));
execFileSync(process.execPath, [join(root, 'main.ts')], {
  env: { ...process.env, MAKEFUN_OUTPUT_DIR: out },
  stdio: 'pipe',
});
const dossier = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8'));
check('dossier schema is makefun/dossier/v1', dossier.schema === 'makefun/dossier/v1');
check('dossier holds every screenshot', dossier.images.length === shots.length);
check('output game/index.html exists', statSync(join(out, 'game', 'index.html')).isFile());

if (failures > 0) {
  console.error(failures + ' packaging check(s) failed');
  process.exit(1);
}
console.log('All packaging checks passed.');
