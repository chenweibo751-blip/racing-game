// main.ts — APEX GRIP hand-in program (program/v1).
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts, the kit's library. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output.
//
// Runs on Node 22 with the standard library only. Deterministic: the same
// repository always writes the same bytes, so the grader's two runs agree.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)));
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Files copied out of a read-only repo keep mode 0444/0555: without this
// the second run cannot clear the first run's output (EACCES).
function chmodTree(root: string) {
  chmodSync(root, 0o755);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const p = join(root, entry.name);
    if (entry.isDirectory()) chmodTree(p);
    else chmodSync(p, 0o644);
  }
}

// Clear only the contents of the output directory, never the directory
// itself: the grader mounts /output and removing it is refused.
mkdirSync(OUT, { recursive: true });
for (const entry of readdirSync(OUT)) {
  rmSync(join(OUT, entry), { recursive: true, force: true });
}

cpSync(join(REPO, 'game'), join(OUT, 'game'), { recursive: true });
cpSync(join(REPO, 'screenshots'), join(OUT, 'screenshots'), { recursive: true });
chmodTree(join(OUT, 'game'));
chmodTree(join(OUT, 'screenshots'));

const dossier = buildDossier(OUT, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(OUT, 'dossier.json'), dossier);

console.log(`APEX GRIP: wrote ${join(OUT, 'dossier.json')} (${dossier.length} bytes)`);
