# Trial by Fire

Play the print-and-play dungeon crawler *Trial by Fire* (by Josselin Loizeau, art by Romain Peiffer) in the browser.

100% vibe coding

## Running

Open `index.html` in a browser. Nothing to install or build. Progress is saved in the browser (`localStorage`).

## How it works

Quests are played **on the sheet**: the quest sheet is shown as an image and the page
fills it in like a pen would, while the rules are applied for you.

- **Tap a tile to walk there.** The route avoids walls; moves beyond your Speed are bought with Stamina, 1 each:
  hovering shows that part of the route in red and the Stamina on the sheet; tapping walks and pays.
  Items are picked up as you pass over them; a chest only when you stop on it as the round ends.
- **Fights** start when you step on a monster and resolve themselves: Strength left this round first, then only the
  Stamina needed; the rest is lost as Health. Hovering a monster shows the cost (green: you survive, red: you die).
  Strength, like Speed, is a budget per round. A 2×2 boss is one square.
- **End round** (Space or Enter) applies monster threat, spikes and holes, then the next round's food or torch box;
  starting a round in shadow asks whether to use a Torch. Resting uses up the round's moves.
- **The sheet** shows the class, Speed and Strength for this round (used ones crossed), Health and Stamina, items
  (boxed; used ones crossed), journal counts and the total. Everything can be undone (Ctrl/⌘+Z) until you Finish the quest.
- **Special rules** (quests 125–148, 225–248, 325–348) live in `js/rules.js` as hooks on the engine and the play
  page; a special-rule quest plays on the sheet once both its tile map and its rule exist. The readings chosen where a
  rule's text leaves room are listed on `rules.html`.
- **Quests without a tile map** play as plain pen and paper: draw the path and keep the counters yourself.

Rules and house rules: `rules.html`. Debug log while playing: run `copy(tbfLog())` in the browser console.

## Map rules and sheets

`scripts/build-tiles.py` reads what is on every tile of a quest (wall, floor, shadow, door, start, exit, spikes,
holes, items, monsters with HP and bosses, which journal line each monster counts on) and writes `js/tiles-data.js`,
plus `scripts/tiles-check-<n>.png` to check the result by eye. `js/engine.js` uses it for routing, doors, pickups,
threat and fights. `scripts/build-sheet.py` builds the full sheet image (map, round tracker and the Character /
Inventory / Journal boxes) and records where every mark goes, in `js/sheet-data.js` (check image:
`scripts/sheet-check-<n>.png`). A quest plays on the sheet when it is in both files. Add quests one at a time,
after checking both images.

## Files

| Path | What |
|---|---|
| `index.html`, `play.html`, `history.html`, `rules.html` | Pages |
| `js/game.js` | Rules data (classes, limits) and pure helpers (score, fight) |
| `js/index.js` | Quests page: the books and quest cards |
| `js/theme.js` | Keeps the site in the light theme |
| `js/storage.js` | All persistence; swap this for a database later |
| `js/play/core.js`, `panel.js`, `map.js` | Play page, in load order: state, undo and round rules; panels and pop-ups; map/sheet drawing, taps, keyboard |
| `js/engine.js`, `js/tiles-data.js`, `js/sheet-data.js` | Map rules and the per-quest tile maps and sheet geometry |
| `js/rules.js` | The special rules of quests 25–48 of each book, as hooks (see the comment at the top) |
| `tests/run.js` | Browser tests (mostly quest 101, plus a smoke test of every sheet quest): `npm test` (after `npm install`; without it, Puppeteer is borrowed from `../my-board-game-collection`) |
| `js/quests-data.js` | **Generated.** One entry per quest: subtitle, rule, journal multipliers, grid size and position, round tracker cells, monster HP positions |
| `quests/<n>.webp`, `quests/thumbs/`, `quests/journal/` | **Generated.** Map + tracker image, thumbnail, journal icons |
| `scripts/extract-quests.py` | Generates the above from the PDFs in `LETTER/COLOR` |
| `css/app.css` | Layout glue; styling comes from [kt-styles](https://koraytugay.github.io/kt-styles/) |

## Cache busting

Every local script and stylesheet in the HTML pages is referenced as `js/x.js?v=N` (also in the `Store.boot([...])` lists).
**When you change a `.js` or `.css` file, raise its `?v=N` in every page that loads it**, or browsers keep serving the old copy.

## Regenerating the quest assets

Needs poppler (`pdftoppm`, `pdftotext`), `cwebp`, and Python 3 with Pillow and numpy.

```sh
python3 scripts/extract-quests.py            # all 144 quests (about 2.5 minutes)
python3 scripts/extract-quests.py 101 225    # only these images (does not rewrite quests-data.js)
```

The script renders each quest PDF, finds the dungeon grid, round tracker and journal on the image, classifies
the tracker boxes (food, torch, shaded, marked) and reads the text (title, rule, HP numbers, multipliers).

## Copyright

The quest sheets and art belong to their authors. The repository is not published; if it is ever pushed,
the images will be encrypted first (like `dungeons-dice-and-danger-board`).
