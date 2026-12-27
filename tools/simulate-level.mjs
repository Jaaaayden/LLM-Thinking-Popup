// How fast does the level settle? Players of known strength solve the real
// bundled puzzles, chosen by the real code:
//   node tools/simulate-level.mjs [players per row]
import simulation from '../test/helpers/simulate.js';

const { simulate } = simulation;

const PLAYERS = Number(process.argv[2]) || 200;
const rows = [];
for (const strength of [700, 1000, 1400, 1800, 2200, 2600]) {
  for (const linked of [false, true]) {
    const runs = Array.from({ length: PLAYERS }, (_, i) => simulate({ strength, linked, puzzles: 150, seed: i + 1 }));
    const mean = (pick) => runs.reduce((sum, run) => sum + pick(run), 0) / runs.length;
    const sorted = runs.map((run) => run.settledAfter).sort((a, b) => a - b);
    rows.push({
      strength, start: linked ? 'linked' : 'unknown',
      'half settled after': sorted[Math.floor(PLAYERS / 2)], '90% settled after': sorted[Math.floor(PLAYERS * 0.9)],
      'mean error at 20': Math.round(mean((r) => Math.abs(r.levels[19] - strength))),
      'at 50': Math.round(mean((r) => Math.abs(r.levels[49] - strength))),
      'at 150': Math.round(mean((r) => Math.abs(r.levels[149] - strength))),
      'solved, first 20': `${Math.round(100 * mean((r) => r.solved(0, 20)))}%`,
      'solved, 50 to 150': `${Math.round(100 * mean((r) => r.solved(50, 150)))}%`,
      themes: Math.round(mean((r) => r.themes))
    });
  }
}
console.table(rows);
