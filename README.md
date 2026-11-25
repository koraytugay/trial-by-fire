# Trial by Fire

Play the print-and-play dungeon crawler *Trial by Fire* (by Josselin Loizeau, art by Romain Peiffer) in the browser.

100% vibe coding

## Running

Open `index.html` in a browser. Nothing to install or build. Progress is saved in the browser (`localStorage`).

## How it works

- **Pen and paper, digitally.** The quest sheet is shown as an image. You draw your path on it (tap tiles, it snaps
  to the grid), cross out monsters and items, and a side panel replaces the bottom of the paper sheet: class,
  stats, inventory, round tracker, fight helper, journal and score.
- **Some rules are automatic.** Taps stop at your Speed (+1 move costs 1 Stamina), and ending a round applies
  the next round's food or torch box. On quests with a tile map (below) the map rules are automatic too;
  elsewhere threat, spikes, doors and pickups are up to you, as on paper. Everything can be undone.

## Map rules (quest 101 so far)

`scripts/build-tiles.py` reads what is on every tile of a quest (wall, floor, shadow, door, start, exit, items,
monsters with HP and bosses) and writes `js/tiles-data.js`, plus `scripts/tiles-check-<n>.png` to check the result
by eye. `js/engine.js` uses it for walls, routing, doors, pickups, chests, threat, spikes, holes, shadow, fights and
the exit. Quests without a tile map play as plain pen and paper. Add quests one at a time, after checking the image.

## Playing on the sheet (quest 101 so far)

`scripts/build-sheet.py` builds the full sheet image (map, round tracker and the Character / Inventory / Journal
boxes) and records where every mark goes, in `js/sheet-data.js` (check image: `scripts/sheet-check-<n>.png`).
The play page then fills in the sheet like a pen would: class name, stat points coloured in (lost ones crossed),
items you have boxed (used ones crossed), journal counts and the total score.

## Files

| Path | What |
|---|---|
| `index.html`, `play.html`, `history.html`, `rules.html` | Pages |
| `js/game.js` | Rules data (classes, limits) and pure helpers (score, fight) |
| `js/storage.js` | All persistence; swap this for a database later |
| `js/play/core.js`, `panel.js`, `map.js` | Play page, in load order: state, undo and round rules; panels and pop-ups; map/sheet drawing, taps, keyboard |
| `js/engine.js`, `js/tiles-data.js`, `js/sheet-data.js` | Map rules and the per-quest tile map and sheet geometry (quest 101) |
| `tests/run.js` | Browser tests for quest 101: `node tests/run.js` |
| `js/quests-data.js` | **Generated.** One entry per quest: subtitle, rule, journal multipliers, grid size and position, round tracker cells, monster HP positions |
| `quests/<n>.webp`, `quests/thumbs/`, `quests/journal/` | **Generated.** Map + tracker image, thumbnail, journal icons |
| `scripts/extract-quests.py` | Generates the above from the PDFs in `LETTER/COLOR` |
| `css/app.css` | Layout glue; styling comes from [kt-styles](https://koraytugay.github.io/kt-styles/) |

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
