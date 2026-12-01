// EMBERFALL — Survive the Wilds: main.ts (Node 22, erasable TypeScript: no
// enums, no parameter properties, so Node 22.18+ runs it directly with type
// stripping; standard library only, no install, no network).
//
// What it does: copies the playable game (game/) and its real screenshots
// (screenshots/) from beside this file to the output directory, and writes
// out/dossier.json with buildDossier from vendor/makefun-game.ts — the kit's
// copy, unchanged. The scorer re-runs buildDossier on the same files and
// requires dossier.json to match byte for byte.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes
// the bytes; the others refuse an entry the scorer would refuse (more than
// 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB
// of game files in all, or a path under game/ over 1000 bytes: game/ counts
// beside /output's own 1000-entry cap, its screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  mkdirSync(out, { recursive: true });
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(gameDir)) throw new Error('game/ missing next to main.ts');
  if (!existsSync(shotsDir)) throw new Error('screenshots/ missing next to main.ts');
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at the first refusal; the grader keeps a run's
    // output from you, so a local run is where you read this before you submit.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`EMBERFALL packaged: game/ + screenshots/ + dossier.json -> ${out}`);
}

main();
