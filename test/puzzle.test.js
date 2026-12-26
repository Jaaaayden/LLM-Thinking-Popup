const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const load = require('./helpers/load');

vm.runInThisContext(fs.readFileSync(path.join(load.ROOT, 'lib/chess.min.js'), 'utf8'));
const { Puzzle, pieces, puzzles } = load('src/shared/stats.js', 'src/activities/chess/puzzle.js', 'src/activities/chess/source.js');

// A row of the Lichess database: the FEN is before the opponent's e8d7.
const ROW = { id: '00sHx', fen: 'q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17', moves: ['e8d7', 'a2e6', 'd7d8', 'f7f8'], lead: true };
const TWO_MATES = { id: 'mates', fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', moves: ['a1a8'] };
const PROMOTION = { id: 'promo', fen: '8/P5k1/8/8/8/8/6K1/8 w - - 0 1', moves: ['a7a8q'] };
const CASTLE = { id: 'castle', fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1', moves: ['e1g1'] };

test('the opponent moves first, then the player solves', () => {
  const p = new Puzzle(ROW);
  assert.strictEqual(p.player, 'w');
  assert.strictEqual(p.playersTurn, false);
  assert.strictEqual(p.try('a2', 'e6').result, 'illegal');
  p.next();
  assert.deepStrictEqual(p.answer, ['a2', 'e6']);
  assert.strictEqual(p.try('a2', 'e6').result, 'right');
  assert.strictEqual(p.playersTurn, false);
  p.next();
  assert.strictEqual(p.try('f7', 'f8').result, 'solved');
});

test('without a lead move the player starts', () => {
  assert.strictEqual(new Puzzle(TWO_MATES).playersTurn, true);
});

test('any checkmate solves, not only the stored one', () => {
  assert.strictEqual(new Puzzle(TWO_MATES).try('b1', 'b8').result, 'solved');
});

test('a wrong move is taken back', () => {
  const p = new Puzzle(TWO_MATES);
  const { result, fen } = p.try('a1', 'a7');
  assert.strictEqual(result, 'wrong');
  assert.notStrictEqual(fen, p.game.fen());
  assert.strictEqual(p.game.fen(), TWO_MATES.fen);
  assert.strictEqual(p.try('a1', 'a8').result, 'solved');
});

test('promotion: asks only for a legal one, and the piece matters', () => {
  const p = new Puzzle(PROMOTION);
  assert.strictEqual(p.promotes('a7', 'a8'), true);
  assert.strictEqual(p.promotes('a7', 'b8'), false);
  assert.strictEqual(p.try('a7', 'a8', 'n').result, 'wrong');
  assert.strictEqual(p.try('a7', 'a8', 'q').result, 'solved');
});

test('castling', () => {
  const p = new Puzzle(CASTLE);
  assert.ok(p.targets('e1').includes('g1'));
  assert.strictEqual(p.try('e1', 'g1').result, 'solved');
});

test('a resumed puzzle goes on from the same position', () => {
  const p = new Puzzle(ROW, 3);
  assert.strictEqual(p.playersTurn, true);
  assert.strictEqual(p.try('f7', 'f8').result, 'solved');
});

test('pieces reads a FEN', () => {
  assert.deepStrictEqual(pieces('8/P5k1/8/8/8/8/6K1/8 w - - 0 1'), { a7: 'wP', g7: 'bK', g2: 'wK' });
});

const bundle = JSON.parse(fs.readFileSync(path.join(load.ROOT, 'data/puzzles.json'), 'utf8'));

test('every bundled puzzle can be solved with its stored moves', () => {
  const ids = new Set();
  for (const [id, fen, moves] of Object.values(bundle).flat()) {
    ids.add(id);
    const p = new Puzzle({ id, fen, moves: moves.split(' '), lead: true });
    p.next();
    while (!p.solved) {
      if (p.playersTurn) {
        const [from, to] = p.answer;
        assert.notStrictEqual(p.try(from, to, p.data.moves[p.played][4]).result, 'illegal', id);
      } else {
        p.next();
      }
    }
    assert.strictEqual(p.played, p.data.moves.length, `${id} ended early`);
  }
  assert.strictEqual(ids.size, Object.values(bundle).flat().length);
  assert.ok(ids.size > 3000);
});

test('puzzles are easier in the easier bands, and most take 1 or 2 moves', () => {
  const means = ['easiest', 'easier', 'normal', 'harder', 'hardest']
    .map((b) => bundle[b].reduce((sum, p) => sum + p[3], 0) / bundle[b].length);
  assert.deepStrictEqual([...means].sort((a, b) => a - b), means);
  const all = Object.values(bundle).flat();
  assert.ok(all.filter((p) => p[2].split(' ').length <= 4).length > all.length * 0.7);
  assert.ok(all.every((p) => p[2].split(' ').length <= 6));
});

test('pick avoids seen puzzles until all have been seen', () => {
  const rows = [['a'], ['b'], ['c']];
  let seen = [];
  for (let i = 0; i < 3; i++) ({ seen } = puzzles.pick(rows, seen));
  assert.deepStrictEqual([...seen].sort(), ['a', 'b', 'c']);
  assert.strictEqual(puzzles.pick(rows, seen).seen.length, 1);
});
