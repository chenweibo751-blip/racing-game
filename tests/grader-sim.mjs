// tests/grader-sim.mjs — simulates the make.fun grader for main.ts.
// Grader conditions: read-only repo copy, cwd is an empty dir the runner
// cannot write to, process runs as uid 65534, output dir is owned by the
// runner but its PARENT is not (so deleting the output dir itself must
// fail — the exact bug that killed an earlier entry). Also runs main.ts
// twice and requires dossier.json to be byte-identical, and checks the
// hard limits from the rules: game/ file count and bytes, screenshots,
// dossier size. Run: node tests/grader-sim.mjs (must run as root)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIM = '/tmp/gradersim-racing';
const BOT = path.join(SIM, 'bot');
const OUT = path.join(SIM, 'output');
const CWD = path.join(SIM, 'empty-cwd');
const NODE = execSync('which node', { encoding: 'utf8' }).trim();

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walk(dir, fn) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    fn(p);
    if (e.isDirectory()) walk(p, fn);
  }
}

function fail(msg) {
  console.error('GRADER-SIM FAIL: ' + msg);
  process.exit(1);
}

// ---- setup (as root) ----
fs.rmSync(SIM, { recursive: true, force: true });
fs.mkdirSync(BOT, { recursive: true });
fs.chmodSync(SIM, 0o755);
fs.chmodSync(BOT, 0o755);
for (const name of ['main.ts', 'game', 'screenshots', 'vendor']) {
  fs.cpSync(path.join(ROOT, name), path.join(BOT, name), { recursive: true });
}
walk(BOT, (p) => {
  fs.chmodSync(p, fs.statSync(p).isDirectory() ? 0o555 : 0o444);
});
fs.mkdirSync(CWD, { recursive: true });
fs.chmodSync(CWD, 0o555);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'stale.txt'), 'stale from a previous run\n');
fs.mkdirSync(path.join(OUT, 'old-game'));
fs.writeFileSync(path.join(OUT, 'old-game', 'stale.js'), '// stale\n');
execSync(`chown -R 65534:65534 ${OUT}`);
fs.chmodSync(OUT, 0o755);

const mainBefore = sha(path.join(BOT, 'main.ts'));
const indexBefore = sha(path.join(BOT, 'game', 'index.html'));

function runAsNobody() {
  return execFileSync(
    'setpriv',
    ['--reuid=65534', '--regid=65534', '--clear-groups', NODE, path.join(BOT, 'main.ts')],
    { cwd: CWD, env: { ...process.env, MAKEFUN_OUTPUT_DIR: OUT }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

// ---- negative control: deleting the output dir itself must fail here ----
let controlFailed = false;
try {
  execFileSync('setpriv', ['--reuid=65534', '--regid=65534', '--clear-groups', NODE, '-e',
    "require('node:fs').rmSync(process.argv[1], {recursive:true})", OUT],
    { cwd: CWD, stdio: 'ignore' });
} catch (e) {
  controlFailed = true;
  console.log('negative control: rmSync(output) as 65534 fails as expected (exit ' + e.status + ')');
}
if (!controlFailed) fail('negative control passed — the sim would NOT catch the rm bug');

// ---- run 1 ----
try {
  runAsNobody();
} catch (e) {
  fail('main.ts exited ' + e.status + ': ' + (e.stderr || e.stdout || e.message));
}
console.log('run 1: exit 0');

// ---- verify output ----
if (fs.existsSync(path.join(OUT, 'stale.txt'))) fail('stale.txt was not cleared');
if (fs.existsSync(path.join(OUT, 'old-game'))) fail('old-game/ was not cleared');
if (!fs.existsSync(path.join(OUT, 'game', 'index.html'))) fail('game/ not copied');
// ROUND 3: the game ships no raster assets any more (flat vector cars,
// no textures), so the old car-0.png canary is gone. The render dir
// check below proves game/ was copied whole instead.
if (!fs.existsSync(path.join(OUT, 'game', 'render', 'sprites.js'))) fail('game/render/ not copied');
const shots = fs.readdirSync(path.join(OUT, 'screenshots'));
if (shots.length !== 4) fail('expected 4 screenshots, got ' + shots.length);
for (const s of shots) {
  const size = fs.statSync(path.join(OUT, 'screenshots', s)).size;
  if (size > 262144) fail('screenshot ' + s + ' exceeds 256 KiB: ' + size);
}
const dossier1 = fs.readFileSync(path.join(OUT, 'dossier.json'));
if (dossier1.length > 1572864) fail('dossier.json exceeds 1.5 MiB: ' + dossier1.length);
let parsed;
try {
  parsed = JSON.parse(dossier1.toString('utf8'));
} catch (e) {
  fail('dossier.json is not valid JSON: ' + e.message);
}
// Hard limits from the rules: game/ counts and bytes, no symlinks.
let gameEntries = 0;
let gameBytes = 0;
walk(path.join(OUT, 'game'), (p) => {
  gameEntries += 1;
  const st = fs.lstatSync(p);
  if (st.isSymbolicLink()) fail('game/ holds a symlink: ' + p);
  if (st.isFile()) gameBytes += st.size;
});
if (gameEntries > 993) fail('game/ entries exceed 993: ' + gameEntries);
if (gameBytes > 48 * 1024 * 1024) fail('game/ bytes exceed 48 MiB: ' + gameBytes);
const indexSize = fs.statSync(path.join(OUT, 'game', 'index.html')).size;
if (indexSize > 1024 * 1024) fail('game/index.html exceeds 1 MiB');
let outEntries = 0;
walk(OUT, () => { outEntries += 1; });
if (outEntries > 1000) fail('/output entries exceed 1000: ' + outEntries);
console.log(`run 1 output ok: 4 screenshots, dossier.json ${dossier1.length} bytes, game/ ${gameEntries} entries ${Math.round(gameBytes / 1024)} KiB`);
console.log('dossier keys:', Object.keys(parsed).join(', '));

// ---- run 2 (determinism) ----
try {
  runAsNobody();
} catch (e) {
  fail('run 2 exited ' + e.status + ': ' + (e.stderr || e.stdout || e.message));
}
const dossier2 = fs.readFileSync(path.join(OUT, 'dossier.json'));
if (!dossier1.equals(dossier2)) fail('dossier.json differs between runs (not deterministic)');
console.log('run 2: exit 0, dossier.json byte-identical to run 1');

// ---- repo copy untouched ----
if (sha(path.join(BOT, 'main.ts')) !== mainBefore) fail('bot main.ts changed during the run');
if (sha(path.join(BOT, 'game', 'index.html')) !== indexBefore) fail('bot index.html changed during the run');
console.log('bot copy untouched (read-only as required)');

console.log('GRADER-SIM OK — exit 0 as uid 65534, cwd empty, deterministic');
