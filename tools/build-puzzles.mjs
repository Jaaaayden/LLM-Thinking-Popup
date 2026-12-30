// Picks the bundled puzzles from the Lichess puzzle database (CC0):
//   node tools/build-puzzles.mjs [file.csv.zst | url]
// Reads only the first rows it needs (about 90 MB) and writes data/puzzles.json. Rows are in
// order of a random id, so the first ones are as good a sample as any.
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

const SOURCE = process.argv[2] || 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const ROWS = 1_500_000;
// Every 100 points gets the same number, so a level has enough near it
// wherever it settles, and a little more where most players are.
const LOWEST = 400;
const HIGHEST = 2800;
const PER_STEP = (rating) => (rating >= 900 && rating < 2200 ? 560 : 420);
const MOVES = 3; // at most, for the player
const LONG = 0.25; // share of puzzles with that many

// One theme per puzzle: the first of these it has, rarer and more telling ones
// first. The names shown are in src/activities/chess/choose.js.
const THEMES = [
  ['quiet', /^(quietMove|zugzwang|intermezzo|clearance|interference)$/],
  ['pattern', /^(?!mate)\w+Mate$/],
  ['trapped', /^trappedPiece$/],
  ['skewer', /^(skewer|xRayAttack)$/],
  ['defence', /^(defensiveMove|equality)$/],
  ['discovered', /^(discoveredAttack|discoveredCheck|doubleCheck)$/],
  ['lure', /^(deflection|attraction|capturingDefender)$/],
  ['promotion', /^(promotion|underPromotion|advancedPawn)$/],
  ['pin', /^pin$/],
  ['mate1', /^mateIn1$/],
  ['mate', /^mate/],
  ['fork', /^fork$/],
  ['sacrifice', /^sacrifice$/],
  ['hanging', /^hangingPiece$/],
  ['endgame', /^\w+Endgame$/],
  ['attack', /^(kingsideAttack|queensideAttack|exposedKing|attackingF2F7)$/]
];
const themeOf = (names) => THEMES.find(([, pattern]) => names.some((name) => pattern.test(name)))?.[0];

vm.runInThisContext(fs.readFileSync(new URL('../lib/chess.min.js', import.meta.url), 'utf8'));

function legal(fen, moves) {
  const game = new Chess(fen);
  return moves.every((m) => game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] || 'q' }));
}

// The file is made by pzstd: zstd frames, each after a 12-byte skippable frame
// that holds the size of the next one. Node's stream decoder stops at those.
async function* readLines() {
  const input = /^https?:/.test(SOURCE) ? (await fetch(SOURCE)).body : fs.createReadStream(SOURCE);
  let buffer = Buffer.alloc(0);
  let rest = '';
  for await (const chunk of input) {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 12) {
      if (buffer.readUInt32LE(0) !== 0x184d2a50) throw new Error('not a pzstd file');
      const end = 12 + buffer.readUInt32LE(8);
      if (buffer.length < end) break;
      const lines = (rest + zlib.zstdDecompressSync(buffer.subarray(12, end)).toString('utf8')).split('\n');
      buffer = buffer.subarray(end);
      rest = lines.pop();
      yield* lines;
    }
  }
}

const steps = []; // one per 100 points: { quota, cells: { [theme]: rows }, spare }
for (let low = LOWEST; low < HIGHEST; low += 100) {
  steps.push({ low, quota: PER_STEP(low), cells: Object.fromEntries(THEMES.map(([t]) => [t, []])), spare: [] });
}
const isLong = (row) => row[2].split(' ').length / 2 === MOVES;
const full = (list, room) => list.length >= room;
let rows = 0;
let header = null;
for await (const line of readLines()) {
  const cells = line.split(',');
  if (!header) { header = cells; continue; }
  if (++rows > ROWS) break;
  const row = Object.fromEntries(header.map((h, i) => [h, cells[i]]));
  const rating = Number(row.Rating);
  const step = steps[Math.floor((rating - LOWEST) / 100)];
  const moves = row.Moves.split(' ');
  // Well liked, played a lot and with a settled rating.
  if (!step || moves.length / 2 > MOVES || row.Popularity < 90 || row.NbPlays < 500 || row.RatingDeviation > 90) continue;
  const theme = themeOf(row.Themes.split(' '));
  if (!theme) continue;
  const puzzle = [row.PuzzleId, row.FEN.replace(/ \d+ \d+$/, ' 0 1'), row.Moves, rating, theme];
  const room = Math.ceil(step.quota / THEMES.length);
  const cell = step.cells[theme];
  if (full(cell, room) || (isLong(puzzle) && cell.filter(isLong).length >= room * LONG)) {
    if (!full(step.spare, step.quota) && (!isLong(puzzle) || step.spare.filter(isLong).length < step.quota * LONG)) step.spare.push(puzzle);
    continue;
  }
  cell.push(puzzle);
}

const counts = {};
const all = steps.flatMap(({ low, quota, cells, spare }) => {
  const chosen = Object.values(cells).flat();
  chosen.push(...spare.slice(0, quota - chosen.length)); // where a theme is rare, more of the others
  for (const [id, fen, moves, , theme] of chosen) {
    if (!legal(fen, moves.split(' '))) throw new Error(`illegal move in ${id}`);
    (counts[low] ||= {})[theme] = (counts[low][theme] || 0) + 1;
  }
  return chosen;
}).sort((a, b) => a[3] - b[3]);
fs.writeFileSync(new URL('../data/puzzles.json', import.meta.url), `[\n${all.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`);
console.table(counts);
console.log(`${all.length} puzzles from ${rows} rows`);
process.exit(0); // drops the rest of the download
