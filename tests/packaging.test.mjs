// Packaging contract checks against the make.fun kit:
// screenshots/ holds only 3-4 PNG/JPEG images within caps, game/ has no
// network references, the claim file names a wallet, and main.ts writes
// game/, screenshots/ and a generated dossier.json to MAKEFUN_OUTPUT_DIR.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let failures = 0;
function check(name, ok) {
  console.log((ok ? 'ok - ' : 'FAIL - ') + name);
  if (!ok) failures++;
}

// Screenshots: real dimensions as well as format and compressed size.
function imageDimensions(data) {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.length >= 24 && data.subarray(0, 8).equals(png) &&
      data.toString('ascii', 12, 16) === 'IHDR') {
    return [data.readUInt32BE(16), data.readUInt32BE(20)];
  }
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  // JPEG width/height are stored in the Start Of Frame segment.
  const sof = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  let p = 2;
  while (p + 4 <= data.length && data[p] === 0xff) {
    while (p < data.length && data[p] === 0xff) p++;
    const marker = data[p++];
    if (marker === 0xd9 || marker === 0xda || p + 2 > data.length) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const size = data.readUInt16BE(p);
    if (size < 2 || p + size > data.length) break;
    if (sof.has(marker) && size >= 8) return [data.readUInt16BE(p + 5), data.readUInt16BE(p + 3)];
    p += size;
  }
  return null;
}
const shots = readdirSync(join(root, 'screenshots')).sort();
check('screenshots count is 3 or 4', shots.length >= 3 && shots.length <= 4);
for (const name of shots) {
  const path = join(root, 'screenshots', name);
  const data = readFileSync(path);
  const head = data.subarray(0, 8);
  const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  check(`screenshots/${name} is PNG/JPEG within 256 KiB`,
    (isPng || isJpeg) && statSync(path).size <= 262144);
  const dimensions = imageDimensions(data);
  check(`screenshots/${name} has long side <=1280 and short side >=480`,
    dimensions !== null && Math.min(...dimensions) >= 480 && Math.max(...dimensions) <= 1280);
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
try {
  execFileSync(process.execPath, [join(root, 'main.ts')], {
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: out },
    stdio: 'pipe',
  });
  const dossier = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8'));
  check('dossier schema is makefun/dossier/v1', dossier.schema === 'makefun/dossier/v1');
  check('dossier holds every screenshot', dossier.images.length === shots.length);
  for (const name of ['index.html', 'botarena-core.js']) {
    check(`packaged game/${name} matches source`,
      readFileSync(join(out, 'game', name)).equals(readFileSync(join(root, 'game', name))));
  }
  for (const name of shots) {
    check(`packaged screenshot ${name} matches source`,
      readFileSync(join(out, 'screenshots', name)).equals(readFileSync(join(root, 'screenshots', name))));
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(failures + ' packaging check(s) failed');
  process.exit(1);
}
console.log('All packaging checks passed.');
