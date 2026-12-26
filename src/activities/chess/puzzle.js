// The rules of one puzzle, with no DOM.
// A puzzle is { id, fen, moves: ['e2e4', ...], lead, rating, daily }.
// With `lead`, moves[0] is the opponent's move that sets the puzzle up, as in
// the Lichess database, whose FEN is the position before that move.
(function (BT) {
  const uci = (move) => move.from + move.to + (move.promotion || '');
  const parse = (text) => ({ from: text.slice(0, 2), to: text.slice(2, 4), promotion: text[4] || 'q' });

  class Puzzle {
    // played: how many of the moves were already made, to resume a puzzle.
    constructor(data, played = 0) {
      this.data = data;
      this.game = new Chess(data.fen);
      this.played = 0;
      this.solved = false;
      this.lastMove = null;
      while (this.played < played) this.next();
    }

    // The side that solves the puzzle.
    get player() {
      const first = this.data.fen.split(' ')[1];
      return this.data.lead ? (first === 'w' ? 'b' : 'w') : first;
    }

    get playersTurn() { return !this.solved && this.game.turn() === this.player; }

    // Plays the next stored move: the setup, or the opponent's reply.
    next() {
      const move = this.game.move(parse(this.data.moves[this.played]));
      return this.accept(move);
    }

    accept(move) {
      this.played++;
      this.lastMove = [move.from, move.to];
      // Any checkmate wins, as on Lichess, even if another one is stored.
      this.solved = this.game.in_checkmate() || this.played >= this.data.moves.length;
      return move;
    }

    // -> { result: 'illegal' | 'wrong' | 'right' | 'solved', move, fen, check }
    // fen is the position after the move, also for a wrong one.
    try(from, to, promotion = 'q') {
      const move = this.playersTurn ? this.game.move({ from, to, promotion }) : null;
      if (!move) return { result: 'illegal', move: null };
      const after = { move, fen: this.game.fen(), check: this.game.in_check() };
      if (!this.game.in_checkmate() && uci(move) !== this.data.moves[this.played]) {
        this.game.undo();
        return { result: 'wrong', ...after };
      }
      this.accept(move);
      return { result: this.solved ? 'solved' : 'right', ...after };
    }

    targets(from) {
      if (!this.playersTurn) return [];
      return [...new Set(this.game.moves({ square: from, verbose: true }).map((m) => m.to))];
    }

    promotes(from, to) {
      const piece = this.game.get(from);
      return piece?.type === 'p' && (to[1] === '8' || to[1] === '1') && this.targets(from).includes(to);
    }

    // The squares of the move to find.
    get answer() {
      const { from, to } = parse(this.data.moves[this.played] || '');
      return [from, to];
    }
  }

  // 'e2' -> 'wP' for every piece in a FEN.
  function pieces(fen) {
    const map = {};
    fen.split(' ')[0].split('/').forEach((row, r) => {
      let file = 0;
      for (const c of row) {
        if (/\d/.test(c)) { file += Number(c); continue; }
        map['abcdefgh'[file++] + (8 - r)] = (c === c.toUpperCase() ? 'w' : 'b') + c.toUpperCase();
      }
    });
    return map;
  }

  BT.Puzzle = Puzzle;
  BT.pieces = pieces;
})(globalThis.BrainTease = globalThis.BrainTease || {});
