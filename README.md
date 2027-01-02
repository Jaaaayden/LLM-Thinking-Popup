# BrainTease

A corner card with something to do while an AI chat answers. Works on ChatGPT, Claude, Gemini, Grok and Perplexity.
[Chrome Web Store](https://chromewebstore.google.com/detail/braintease/kbemolfghfobhaggbdaafkfoajfnfonk)

- **Chess**: 11,430 Lichess puzzles that follow your level and work offline, plus the daily one
- **Cards**: flashcards from Quizlet's Export text, Anki files, a chat answer, or notes such as `Capital of Peru :: Lima`
- **Sudoku**: 4x4 and 6x6 grids made on the spot
- **Meander**: draw one path that passes the numbers in order and fills every cell
- **Parcels**: cut the map into rectangles, one around each clue
- **Video**: 377 short videos on 12 topics, such as space or cooking, and your own YouTube links
- **Feed window**: opens YouTube Shorts or Instagram Reels, signed in as you, in a small window (off by default),
  or now and then a topic from outside your bubble

The top of the card says where the AI is:

| It says | It means | What happens |
|---|---|---|
| Claude is answering | thinking or writing | carry on |
| Question for you | it cannot go on without you, e.g. "Which subject?" | the puzzle pauses and waits |
| Answer ready | done; "Want me to add examples?" at the end still counts as done | the card closes after this puzzle, card or video |

- Each chat has its own puzzle. Go to another chat and the card goes with the old one; come back and it is there again,
  or, if the answer is ready by then, a small **Resume** button is.
- Esc asks first: press it again to close. Closed by accident? **Reopen** sits by the top right buttons for 6 seconds.
  Reload the page or come back to a chat that is still answering, and it stays until the answer is there. A card you
  did not close opens again by itself.
- A video goes on where it was, in any chat or tab.
- The arrows button switches to full screen and back.

It asks once before it looks at a page: nothing is read before **Agree and start**. What it reads, saves and sends:
[privacy](https://jaydenle.com/braintease/privacy).

## Streaks and difficulty

- Solve chess puzzles in a row for a streak. A mistake or a hint ends it, and the puzzle's mark says how many, e.g.
  "2 wrong, 1 hint".
  The other puzzles show your best and usual time instead.
  Skipping and closing cost nothing. It starts at 0 each day; your best stays.
- The popup's **Activities** tab picks what to show and has the settings of each activity, e.g. your video topics, or
  sudoku starting at Medium. 3 in a row without a mistake or hint go a step up, e.g. Easy to Easy +, and quick ones
  count twice. Two in a row with help go a step down. In chess the next puzzle gets up to 200 points more for a streak and
  up to 120 more or less for speed. A switch turns that off.

## Try it

1. Open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and pick this folder.
2. Reload any chat tab that was already open.
3. Ask something that takes more than 3 seconds, or press **Open now** in the popup.

## How the chess level works

- It starts from your Chess.com or Lichess rating if you link one, for example a Chess.com rapid 1500 starts near 2000.
  That is an estimate: the sites use different scales. Only the username is sent, when you link and at most once a day.
- Then your own results decide. A mistake or a hint counts as a miss, puzzles are chosen so that about 3 in 4 come out,
  and a missed one comes back after a day. In simulations nine in ten linked players settle within 27 puzzles, and
  unlinked ones within 65 (`node tools/simulate-level.mjs`).
- Pick a fixed difficulty in the popup to switch the matching off.

## When a site stops working

Press **Check this site** in the popup once while it answers and once after. A selector that never matches, or still
matches when idle, is one line in `src/adapters/<site>.js`. A selector with `seen: null` has not been checked on the live
site: today that is mainly Claude's question card and permission prompt.

If no selector of a site matches any more, the card still opens: it notices the prompt leaving the message box and the
page growing. It is less exact then, and the console says "adapter stale".

To tell a question from a finished answer, the page's own question card counts first. Without one, the last reply is read
once, in the page, by `src/content/question-rule.js`. Nothing of it is stored or sent. It would rather miss a question.

## Work on it

```
npm install
npm test             # unit tests
npm run test:e2e     # loads the extension in Chromium on a mock chat page, with no network
npm run pack         # dist/braintease holds only what ships
```

The end-to-end tests need Playwright's full Chromium: `npx playwright-core install chromium`.

| Folder | What it does |
|---|---|
| `src/adapters` | how to tell that each site is writing a reply |
| `src/content` | watches the chat page (`wait-tracker.js` has the stages) and owns the card's frame |
| `src/card` | the page inside the card |
| `src/activities` | one folder per activity; `registry.js` describes the interface |
| `src/activities/cards/import` | reads Quizlet text, Anki files and chat answers, in a worker |
| `src/notes` | the cards page: decks and the import screen |
| `src/activities/play.js` | the layout all puzzles share: board, streak, buttons |
| `src/shared/run.js`, `ramp.js` | the streak, and how it changes the difficulty |
| `src/activities/levels` | what Meander and Parcels share; rules and choices in `docs/level-games.md` |
| `data/puzzles.json` | made by `tools/build-puzzles.mjs` |
| `data/videos.json` | made by `tools/build-videos.mjs`; `--check` drops videos that are gone |

## Credits

- Puzzles: [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0
- Starting levels: [chessanalysis.co](https://chessanalysis.co/research/puzzle-rating-vs-game-rating-rapid-correlation)
  and [ChessGoals](https://chessgoals.com/rating-comparison/), through the public
  [Chess.com](https://support.chess.com/en/articles/9650547-published-data-api) and [Lichess](https://lichess.org/api) APIs.
  Not affiliated with Chess.com or Lichess
- Chess rules: [chess.js](https://github.com/jhlywa/chess.js), BSD 2-Clause (`lib/chess.LICENSE.txt`)
- Unpacking newer Anki files: [fzstd](https://github.com/101arrowz/fzstd) 0.1.1, MIT (`lib/fzstd.LICENSE.txt`)
- Versions before 1.2 used [chessboard.js](https://github.com/oakmac/chessboardjs) and
  [jQuery-Chess](https://github.com/serbanghita/jQuery-Chess)
