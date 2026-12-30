# Level games: Meander and Parcels

## Meander: rules and choices

Plays like LinkedIn's Zip, under our own name, look and generated levels. Looked up 2026-12-27, no sign-in.

| Rule or control | Source |
|---|---|
| One path fills every cell and follows the numbers in order | [LinkedIn help](https://www.linkedin.com/help/linkedin/answer/a7445030) |
| Some boards have walls the path cannot go through | same |
| Click, tap or drag back to a cell to erase; Undo takes back the last move; Reset clears | same |
| Hint erases the path up to the first mistake and shows the next correct step | same |
| Steps go across or down; starts on 1, ends on the highest number | [the designer's blog](https://www.gmpuzzles.com/blog/2025/03/introducing-zip) |
| A higher number cannot be passed too early | [Ask Dave Taylor](https://askdavetaylor.com/how-to-play-the-linkedin-casual-game-zip) |

Assumed, because no source says:
- Arrow keys draw, and a tap further along a straight line draws up to it.
- The last number may be entered early; it then says that cells are still empty.
- While dragging, older parts of the path are erased only through the middle of a cell, so brushing one does no harm.

### Difficulty

Effort is the number of positions to look through to rule out every wrong turn, leaving out turns that are lost at a
glance (a cell cut off or with one way in). Easy 5-30, medium 70-250, hard 600-2,400; two steps in between, 33-64 and
270-560, are only used when quick solves raise the difficulty. 6x6 is in all five.
Looking through all of them without finding a second solution is also the proof that there is only one.

## Parcels: rules and choices

Plays like LinkedIn's Patches, under our own name, look and generated levels. Looked up 2026-12-27, no sign-in.

| Rule or control | Source |
|---|---|
| Fill the grid with shapes that do not overlap; each cell is in exactly one, each shape has one clue cell | [LinkedIn help](https://www.linkedin.com/help/linkedin/answer/a10314037) |
| A clue shows a size, a shape (square, tall, wide, freeform), both or neither | same |
| Drag across cells to draw; click or tap a shape to delete it; Undo; Hint highlights a cell or region | same |
| The shapes are rectangles and squares | [LinkedIn news](https://news.linkedin.com/2026/LinkedIn-Announces-Patches-A-New-Thinking-Oriented-Game-Inspired-by-Zip/LinkedIn-Announces-Patches-A-New-Thinking-Oriented-Game-Inspired-by-Zip) |
| Descends from Shikaku | [Social Media Today](https://www.socialmediatoday.com/news/linkedin-adds-seventh-in-app-puzzle-game/815147/) |

Assumed, because the sources are thin:
- "Freeform" means any rectangle, squares included. LinkedIn does not define it, but an
  [independent guide](https://axeetech.com/puzzles/how-to-play-linkedin-patches/) says so and it fits "rectangles and squares".
- A drag covers all it passes, from the middle to both sides too. One that breaks its clue says why and stays as a
  dashed draft: the next drag goes on with it, a side dragged inward shrinks it, a tap clears it. One that fits
  replaces what it is drawn over.
- A clue for any shape is a dashed square over a tall and a wide one.
- Two taps on opposite corners also draw. Keys: arrows, Enter for each corner, Backspace to undo.
- No level needs a parcel of 1 cell, but the solver allows for them.

### Difficulty

Effort adds up the reasoning a level needs: 1 for a clue with one option left, 2 for a cell only one clue can reach,
4 for a cell that all options of a clue share, 10 for trying an option and seeing it fail. Easy 6-14 with only the first
two kinds, medium 19-32 without trying, hard 40-110 with at least one of the last two. 6x6 is in all three.
Each piece only drops options no solution uses, so settling the board this way also proves that there is one solution.
