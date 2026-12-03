// tests/shots.mjs — Playwright smoke test + screenshots for APEX GRIP.
// Serves game/ over HTTP, drives each shot mode, checks for console errors
// and that the game actually runs, and writes 4 JPEG screenshots (1280x800).
// Run: node tests/shots.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/home/hatch/workspace/makefun/package.json');
const { chromium } = require('playwright');

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(ROOT, '..', 'game');
const SHOTS_DIR = path.join(ROOT, '..', 'screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(GAME_DIR, url === '/' ? 'index.html' : url);
  if (!file.startsWith(GAME_DIR)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
console.log(`serving game/ on :${port}`);

const browser = await chromium.launch();
const failures = [];
const shots = [
  { name: '1-race', shot: 'race', waitMs: 4000, waitFor: null },
  { name: '2-garage', shot: 'garage', waitMs: 800, waitFor: null },
  { name: '3-grid', shot: 'grid', waitMs: 1200, waitFor: null },
  { name: '4-finish', shot: 'finish', waitMs: 0, waitFor: 'finished' },
];

for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?shot=${s.shot}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__apex, null, { timeout: 10000 });
  if (s.waitFor === 'finished') {
    try {
      await page.waitForFunction(() => window.__apex && window.__apex.phase === 'finished', null, { timeout: 60000 });
    } catch {
      failures.push(`${s.name}: player never finished (phase=${await page.evaluate(() => window.__apex?.phase)})`);
    }
    await page.waitForTimeout(600);
  } else {
    await page.waitForTimeout(s.waitMs);
  }
  const state = await page.evaluate(() => window.__apex);
  console.log(`${s.name}: phase=${state.phase} lap=${state.lap} pos=${state.position} speed=${state.speedKmh}km/h`);
  if (errors.length) failures.push(`${s.name}: console errors: ${errors.join(' | ')}`);
  const out = path.join(SHOTS_DIR, `${s.name}.jpg`);
  await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
  const size = statSync(out).size;
  console.log(`  wrote ${out} (${Math.round(size / 1024)} KiB)`);
  if (size > 256 * 1024) failures.push(`${s.name}: screenshot ${size} bytes > 256 KiB`);
  await page.close();
}

// ── Gameplay smoke: no shot param, keyboard drive ────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__apex, null, { timeout: 10000 });
  const phase0 = await page.evaluate(() => window.__apex.phase);
  if (phase0 !== 'garage') failures.push(`smoke: expected garage phase, got ${phase0}`);
  // Click the RACE button (bottom-right of the garage).
  await page.mouse.click(1150, 730);
  await page.waitForTimeout(500);
  const phase1 = await page.evaluate(() => window.__apex.phase);
  if (phase1 !== 'countdown') failures.push(`smoke: clicking RACE should start countdown, got ${phase1}`);
  await page.waitForFunction(() => window.__apex && window.__apex.phase === 'racing', null, { timeout: 10000 });
  await page.keyboard.down('w');
  await page.waitForTimeout(5000);
  await page.keyboard.up('w');
  const state = await page.evaluate(() => window.__apex);
  console.log(`smoke: after 5s full throttle: speed=${state.speedKmh} km/h lap=${state.lap} pos=${state.position}`);
  if (state.speedKmh < 30) failures.push(`smoke: car barely moves (${state.speedKmh} km/h)`);
  if (errors.length) failures.push(`smoke: console errors: ${errors.join(' | ')}`);
  await page.close();
}

await browser.close();
server.close();

if (failures.length) {
  console.error(`\n${failures.length} FAILURE(S):`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log('\nsmoke + screenshots: all good');
