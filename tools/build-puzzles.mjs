// Picks the bundled puzzles from the Lichess puzzle database (CC0):
//   node tools/build-puzzles.mjs [file.csv.zst | url]
// Reads only the first rows it needs and writes data/puzzles.json. Rows are in
// order of a random id, so the first ones are as good a sample as any.
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

const SOURCE = process.argv[2] || 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const ROWS = 1_000_000;
// Rating bands, named after the difficulty setting.
const BANDS = { easiest: [500, 1000], easier: [1000, 1300], normal: [1300, 1600], harder: [1600, 1900], hardest: [1900, 2400] };
// How many puzzles per band, by the number of moves the player makes.
const QUOTA = { 1: 280, 2: 370, 3: 150 };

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

const picked = Object.fromEntries(Object.keys(BANDS).map((b) => [b, { 1: [], 2: [], 3: [] }]));
const left = () => Object.values(picked).some((b) => Object.entries(QUOTA).some(([n, q]) => b[n].length < q));
let rows = 0;
let header = null;
for await (const line of readLines()) {
  const cells = line.split(',');
  if (!header) { header = cells; continue; }
  if (++rows > ROWS || !left()) break;
  const row = Object.fromEntries(header.map((h, i) => [h, cells[i]]));
  const rating = Number(row.Rating);
  const moves = row.Moves.split(' ');
  const count = moves.length / 2;
  const band = Object.keys(BANDS).find((b) => rating >= BANDS[b][0] && rating < BANDS[b][1]);
  if (!band || !QUOTA[count] || picked[band][count].length >= QUOTA[count]) continue;
  // Well liked, played a lot and with a settled rating.
  if (row.Popularity < 90 || row.NbPlays < 500 || row.RatingDeviation > 90) continue;
  if (!legal(row.FEN, moves)) throw new Error(`illegal move in ${row.PuzzleId}`);
  picked[band][count].push([row.PuzzleId, row.FEN, row.Moves, rating]);
}

const bands = Object.fromEntries(Object.entries(picked).map(([b, byCount]) => [b, Object.values(byCount).flat()]));
const lines = Object.entries(bands).map(([b, list]) => `${JSON.stringify(b)}:[\n${list.map((p) => JSON.stringify(p)).join(',\n')}\n]`);
fs.writeFileSync(new URL('../data/puzzles.json', import.meta.url), `{${lines.join(',\n')}}\n`);
for (const [b, byCount] of Object.entries(picked)) console.log(b, Object.entries(byCount).map(([n, l]) => `${l.length} of ${n}`).join(', '));
console.log(`${Object.values(bands).flat().length} puzzles from ${rows} rows`);
process.exit(0); // drops the rest of the download
