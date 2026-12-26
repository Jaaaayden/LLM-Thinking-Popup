// Where puzzles come from: Lichess, one at a time.
(function (BT) {
  const DAILY_KEY = 'solvedPuzzleId'; // the last daily puzzle solved

  function fromApi({ puzzle }, daily) {
    // Here the FEN is the position to solve, after the opponent's move.
    return { id: puzzle.id, fen: puzzle.fen, moves: puzzle.solution, lead: false, rating: puzzle.rating, daily };
  }

  async function get(path, daily) {
    try {
      const response = await fetch(`https://lichess.org/api/puzzle/${path}`, { signal: AbortSignal.timeout(8000) });
      return response.ok ? fromApi(await response.json(), daily) : null;
    } catch {
      return null;
    }
  }

  BT.puzzles = {
    async next({ puzzleDifficulty, daily }) {
      if (daily) {
        const stored = (await chrome.storage.local.get([DAILY_KEY]))[DAILY_KEY];
        const puzzle = await get('daily', true);
        if (puzzle && puzzle.id !== stored) return puzzle;
      }
      return get(`next?difficulty=${puzzleDifficulty}`, false);
    },
    done(puzzle) {
      if (puzzle.daily) chrome.storage.local.set({ [DAILY_KEY]: puzzle.id });
    }
  };
})(globalThis.BrainTease);
