# BrainTease

A corner card with something to do while an AI chat answers. Works on ChatGPT, Claude, Gemini, Grok and Perplexity.
[Chrome Web Store](https://chromewebstore.google.com/detail/braintease/kbemolfghfobhaggbdaafkfoajfnfonk)

- **Chess**: 3,880 Lichess puzzles that work offline, plus the daily one
- **Cards**: flashcards from Quizlet's Export text, Anki files, a chat answer, or notes such as `Capital of Peru :: Lima`
- **Sudoku**: 4x4 grids made on the spot
- **Meander**: draw one path that passes the numbers in order and fills every cell
- **Parcels**: cut the map into rectangles, one around each clue
- **Video**: your own YouTube links and playlists
- **Feed window**: opens YouTube Shorts or Instagram Reels, signed in as you, in a small window (off by default)

The top of the card says where the AI is:

| It says | It means | What happens |
|---|---|---|
| Claude is answering | thinking or writing | carry on |
| Question for you | it cannot go on without you, e.g. "Which subject?" | the puzzle pauses and waits |
| Answer ready | done; "Want me to add examples?" at the end still counts as done | the card closes after this puzzle, card or video |

Closed or left unfinished, a puzzle is back at the next wait. The arrows button switches to full screen and back.

## Try it

1. Open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and pick this folder.
2. Reload any chat tab that was already open.
3. Ask something that takes more than 3 seconds, or press **Open now** in the popup.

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
| `src/activities/levels` | what Meander and Parcels share; rules and choices in `docs/level-games.md` |
| `data/puzzles.json` | made by `tools/build-puzzles.mjs` |

## Credits

- Puzzles: [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0
- Chess rules: [chess.js](https://github.com/jhlywa/chess.js), BSD 2-Clause (`lib/chess.LICENSE.txt`)
- Unpacking newer Anki files: [fzstd](https://github.com/101arrowz/fzstd) 0.1.1, MIT (`lib/fzstd.LICENSE.txt`)
- Versions before 1.2 used [chessboard.js](https://github.com/oakmac/chessboardjs) and
  [jQuery-Chess](https://github.com/serbanghita/jQuery-Chess)
