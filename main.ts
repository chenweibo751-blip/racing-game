// main.ts — APEX GRIP hand-in program (program/v1).
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts, the kit's library. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output.
//
// Runs on Node 22 with the standard library only. Deterministic: the same
// repository always writes the same bytes, so the grader's two runs agree.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)));
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Clear only the contents of the output directory, never the directory
// itself: the grader mounts /output and removing it is refused.
mkdirSync(OUT, { recursive: true });
for (const entry of readdirSync(OUT)) {
  rmSync(join(OUT, entry), { recursive: true, force: true });
}

cpSync(join(REPO, 'game'), join(OUT, 'game'), { recursive: true });
cpSync(join(REPO, 'screenshots'), join(OUT, 'screenshots'), { recursive: true });

const dossier = buildDossier(OUT, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(OUT, 'dossier.json'), dossier);

console.log(`APEX GRIP: wrote ${join(OUT, 'dossier.json')} (${dossier.length} bytes)`);
