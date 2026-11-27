# Usability and UX suggestions

From a read-only review of `play.html`, `js/index.js` and the hover/pointer code in `js/play/map.js`.
Not yet tried in a browser, so points about how it feels are inferred from the code.
Suggested first pass: **1, 3, 12 and 15** (the biggest touch and first-run problems, small changes).
The riskiest is **5** (zoom/pan on phones), given that the earlier attempt was reverted.

## Play page: moving and fighting

1. **Touch has no preview.** Route, Stamina cost and fight outcome appear only on hover (`map.js` draws them from `hover`).
   On a phone a tap walks and pays at once, so a lethal fight comes with no warning.
   Use two taps on touch (first tap previews, second confirms), or preview on touch-down and commit on release
   with a drag-away to cancel.
2. **Fights resolve while walking.** Ask for a one-line confirmation when a fight costs Health, and always when it
   would kill you. Offer "Don't ask again".
3. **Undo is keyboard only (Ctrl/⌘+Z).** Add visible Undo and Redo buttons next to End round.
4. **End round is Space or Enter.** Easy to hit by accident. Show a toast with an Undo action after each end of
   round, and a short summary of what the round did (threat damage, food or torch used). Check whether the log
   (hidden by default, `tbf-log`) should be visible.
5. **No zoom or pan on large grids (for example 28×30).** The earlier attempt was reverted, probably because gestures
   fought with tapping tiles. Design: pinch to zoom, two-finger pan, a "fit" button, double-tap to zoom near the
   character; one-finger taps stay for walking.
6. **Dense right rail.** Rest, Scroll and Fight sit together. Group actions by cost and availability. Disabled actions
   (no scroll, no food) should say why. "Rest & eat" shows `+2 ⚡ +1 ❤️ −1 🍞` even with no food.

## Play page: layout and small screens

7. **Three-column layout squeezes the map on laptops.** Let each rail collapse and remember the choice. On phones,
   make the right rail (round, actions, End round) a bottom bar.
8. **Keep the character in view.** After a long walk or teleport on a zoomed or scrolled map, scroll to the character.
9. **Stats strip on small screens.** Show Health, Stamina, Speed and Strength in a compact strip above the map when
   the left rail is hidden. The sheet image has them, but they are hard to read when small.
10. **Dead code.** Every quest is now automated (144 tile maps, 144 sheets, 72 rules), so the pen-and-paper panels
    (`tbf-manual`: tools, counters, manual score) and the README line about quests without a tile map are leftovers.
    Remove them, or keep them only as a deliberate fallback.

## Index page: finding a quest

11. **Only a book filter exists for 144 quests.** Add search by number or subtitle, a status filter (new, in progress,
    won, lost), sort by best score, and a "Continue where you left off" shortcut at the top.
    The card badges show only "Best" and "In progress"; add a lost/attempted state. The card subtitle
    ("grid · rounds") is more useful to the designer than to a player.

## Start and sign-in

12. **Sign-in blocks the whole site**, including the index and rules, with no guest mode. Let people browse quests and
    read the rules signed out; ask for sign-in only when starting or saving a game.
13. **The art password uses `prompt()`.** It shows the password in clear text and looks out of place. Use a modal with
    a masked field and a line explaining why it is needed.
14. **Loading states.** Images decrypt in the browser on demand. Add a skeleton or spinner on the thumbnail grid and
    the map. A failed decryption only logs to the console; show an error.
15. **Sync status.** Saves are queued 1.5 s and failures only `console.warn`. Show a small "Saved ✓ / Saving… /
    Offline" indicator in the nav. Consider playing offline and syncing later.

## Feedback, learning and accessibility

16. **First-play teaching.** The rules are only on `rules.html`. Add a short first-run tour (tap to walk, preview shows
    cost, Space ends a round, Undo exists) and a "?" button listing keys and gestures. The right-click context menu
    has no touch equivalent and is easy to miss.
17. **Explain the special rule.** Show `#quest-rule` prominently at the start and toast when it fires
    ("Rule: walls close after each chest"). The 72 special-rule quests are where players get most confused.
18. **Accessibility.**
    - Keyboard-only movement (arrow keys step the character; Tab cycles reachable tiles or monsters).
    - Colour: the route preview (blue/red) and fight preview (green/red) need an icon or pattern for colour-blind players.
    - Announce messages through the existing `aria-live` region.
    - Respect `prefers-reduced-motion` for the walking animation.
    - Dark theme: `theme.js` pins light on purpose, so only if you want to reverse that.

## History and end of quest

19. **Finish screen.** Show a results panel with the score breakdown, a comparison with your best, and buttons for
    Next quest, Retry and Try another character. Check what Finish does now.
20. **History page.** Add filters by quest and character, round-by-round replay, and a lifetime summary
    (quests cleared out of 144 per book and per character).

## Open rule guesses to confirm (from earlier work)

- #134: no start tile in the art; it is placed at (2,24).
- #127: three orcs have no HP number; set to 3.
