// What the board draws, read back from its pieces.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const load = require('./helpers/load');

const { document } = new JSDOM('').window;
globalThis.document = document;
vm.runInThisContext(fs.readFileSync(path.join(load.ROOT, 'lib/chess.min.js'), 'utf8'));
const BT = load('src/shared/dom.js', 'src/activities/chess/puzzle.js', 'src/activities/chess/board.js');

const LETTER = { '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': 'P' };
function drawn(board) {
  const out = {};
  for (const node of board.el.querySelectorAll('.piece')) {
    const at = board.nameAt(parseFloat(node.style.left) / 12.5, parseFloat(node.style.top) / 12.5);
    const text = node.querySelector('text');
    out[at] = (out[at] || '') + (text.getAttribute('fill') === '#fff' ? 'w' : 'b') + LETTER[text.textContent[0]];
  }
  return out;
}
function open(data) {
  const puzzle = new BT.Puzzle(data);
  const board = new BT.Board(document.createElement('div'), { targets: () => [] });
  board.reset(puzzle.player);
  const show = (fen = puzzle.game.fen()) => board.show(BT.pieces(fen));
  show();
  if (data.lead) { puzzle.next(); show(); }
  return { puzzle, board, show };
}

test('a wrong capture is taken back: the daily puzzle of 2026-12-28', () => {
  const { puzzle, board, show } = open({ fen: '1r6/Q2nk2p/6p1/2r1q3/4p1n1/1PNp2P1/P2P1P1P/R1B2RK1 b - - 1 1', moves: ['c5a5', 'a7a5', 'e5a5'] });
  const wrong = puzzle.try('e5', 'c3');
  assert.strictEqual(wrong.result, 'wrong');
  show(wrong.fen);
  assert.strictEqual(drawn(board).c3, 'bQ');
  show();
  assert.strictEqual(drawn(board).e5, 'bQ');
  assert.strictEqual(drawn(board).c3, 'wN');
});

test('every wrong move in a spread of real puzzles is taken back', () => {
  const rows = require('../data/puzzles.json');
  let captures = 0;
  for (let i = 0; i < rows.length; i += 60) {
    const [id, fen, text] = rows[i];
    const moves = text.split(' ');
    const { puzzle, board, show } = open({ fen, moves, lead: true });
    const right = BT.pieces(puzzle.game.fen());
    for (const move of puzzle.game.moves({ verbose: true })) {
      if (!move.captured || move.from + move.to === moves[1].slice(0, 4)) continue;
      const wrong = puzzle.try(move.from, move.to);
      if (wrong.result !== 'wrong') break; // another checkmate
      captures++;
      show(wrong.fen);
      assert.deepStrictEqual(drawn(board), BT.pieces(wrong.fen), `${id} ${move.san}`);
      show();
      assert.deepStrictEqual(drawn(board), right, `${id} ${move.san} taken back`);
    }
  }
  assert.ok(captures > 200, String(captures));
});
