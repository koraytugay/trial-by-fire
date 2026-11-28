// Play page, part 1 of 3: the quest, the saved run, undo, the debug log, messages, and the round rules
// (rounds, torch and food boxes, rests, end-of-round effects, death).
// The three play files are plain scripts that share their top-level names; load them in order.
'use strict';

const SVG_NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

// ---------- Quest ----------
const params = new URLSearchParams(location.search);
const qFound = QUESTS.findIndex((q) => q.n === Number(params.get('q')));
if (qFound < 0) location.replace('index.html'); // unknown quest: back to the list
const qIndex = Math.max(0, qFound);
// Quests played on the full sheet (js/sheet-data.js) use its image and geometry
const SH = window.SHEETS && window.SHEETS[QUESTS[qIndex].n];
const quest = SH ? Object.assign({}, QUESTS[qIndex], { size: SH.size, grid: SH.grid, rounds: SH.rounds }) : QUESTS[qIndex];
document.body.classList.toggle('tbf-sheet', !!SH);
const rounds = quest.rounds;
const [W, H] = quest.size;
const G = {
    x0: quest.grid[0] * W, y0: quest.grid[1] * H,
    x1: quest.grid[2] * W, y1: quest.grid[3] * H,
};
G.cw = (G.x1 - G.x0) / quest.cols;
G.ch = (G.y1 - G.y0) / quest.rows;

document.title = 'Trial by Fire · #' + quest.n;
Store.setPref('lastQuest', quest.n); // "Current quest" on the other pages opens this one
$('quest-num').textContent = 'Book ' + quest.book + ' · Quest #' + quest.n;
$('quest-title').textContent = quest.subtitle;
// The line under each paper sheet: either a hint or a special rule that changes the game
{
    const m = quest.rule.match(/^RULE:\s*(.*)$/i);
    // a hint is just the sentence; a special rule keeps its label because it changes the game
    if (m) {
        const label = document.createElement('div');
        label.className = 'kt-fs-sm kt-text-warning';
        label.textContent = 'Special rule';
        $('quest-rule').append(label);
    }
    const text = document.createElement('div');
    text.className = m ? '' : 'kt-text-secondary';
    text.textContent = m ? m[1] : quest.rule;
    $('quest-rule').append(text);
}

const prev = QUESTS[qIndex - 1], next = QUESTS[qIndex + 1];
$('prev-quest').href = prev ? 'play.html?q=' + prev.n : '#';
$('next-quest').href = next ? 'play.html?q=' + next.n : '#';
$('prev-quest').style.visibility = prev ? '' : 'hidden';
$('next-quest').style.visibility = next ? '' : 'hidden';

// Map rules, only for quests with a tile map (js/tiles-data.js); null = plain pen & paper
const E = window.Engine ? Engine.forQuest(quest) : null;
// the quest's special rule, built into the game (js/rules.js); {} when none
const RULE = (E && E.R) || {};

document.body.classList.toggle('tbf-auto', !!E);

// ---------- State, persistence, undo ----------
// ?view=<id>: look at a finished game from History, read-only (nothing is saved)
const VIEW = params.get('view') ? Store.result(params.get('view')) : null;
if (params.get('view') && !(VIEW && VIEW.run && VIEW.quest === quest.n)) location.replace('history.html?q=' + quest.n);
let run = VIEW && VIEW.run ? JSON.parse(JSON.stringify(VIEW.run)) : Store.loadRun(quest.n) || TBF.newRun(quest);
for (const k of ['taken', 'opened', 'killed']) run[k] = run[k] || [];
const undoStack = [];
const redoStack = [];

// ---------- Debug log ----------
// Everything that happens is written to the browser console (prefix [TBF]) and kept in a list.
// To share it: open the console and run  copy(tbfLog())  then paste.
const DEBUG = [];
function snapshot(r) {
    r = r || run;
    const p = lastPath(r);
    return {
        round: r.round + 1, pos: p ? p.cells[p.cells.length - 1] : null, moved: movedThisRound(), limit: moveLimit(),
        hp: r.health, st: r.stamina, str: r.strength, strUsed: r.strUsed || 0,
        food: r.food, torch: r.torch, scroll: r.scroll, key: r.key,
        journal: (r.journal || []).slice(), taken: (r.taken || []).slice(), killed: (r.killed || []).slice(),
        weak: !!r.weak, exit: !!r.exit,
    };
}
function dbg(event, data) {
    const entry = { t: new Date().toISOString().slice(11, 19), quest: quest.n, event, data };
    DEBUG.push(entry);
    if (DEBUG.length > 1000) DEBUG.shift(); // keep the last 1000 events
    console.log('[TBF] ' + event, data || '');
}
window.tbfLog = () => JSON.stringify({ quest: quest.n, now: snapshot(), events: DEBUG }, null, 1);

let keepMessages = false; // true while one tap leads to several actions (walk, then fight)
let healthFlash = 0; // when Health was last lost, to flash it on the sheet
// what changed, rising from the map where it happened: "−1 ❤️", "+1 🍞" …
// { cell, text, t0, gain (green), step (the tile of the walk where it happens, to wait for the character) }
let pops = [];
let fightPopped = false; // set by a fight that shows its own line of pops
// a pop on `cell`; while the character is still walking there, it waits until it arrives
function popAt(cell, text, gain) {
    const walking = anim; // (map.js)
    pops.push({ cell: cell.slice(), text, gain, t0: walking ? anim.t0 + anim.per * (anim.cells.length - 1) : performance.now() });
}
function save() { if (!VIEW) Store.saveRun(quest.n, run); }

// Every change goes through here so it can be undone.
function mutate(fn) {
    const before = JSON.stringify(run);
    const wasAlive = run.cls && run.health > 0 && !run.exit && !run.lost;
    const healthBefore = run.health;
    const startedAt = run.startedAt;
    if (!keepMessages) messages = [];
    inAction = true;
    try { fn(run); } finally { inAction = false; }
    const popped = fightPopped; // a fight already showed its Health loss in its own line
    fightPopped = false;
    // for the sheet: stat points lost get crossed (items are counted where they are spent: useItem)
    run.used = run.used || { food: 0, torch: 0, scroll: 0, key: 0 };
    run.peak = run.peak || {};
    if (run.cls) for (const k of ['speed', 'strength', 'health', 'stamina']) run.peak[k] = Math.max(run.peak[k] || 0, run[k]);
    const freshRun = run.startedAt !== startedAt; // Restart / Change character: a new sheet
    if (run.cls && !freshRun && run.health < healthBefore) {
        healthFlash = performance.now();
        const at = here(run);
        if (at && E && !popped) popAt(at, '−' + (healthBefore - run.health) + ' ❤️');
    }
    if (run.cls && !freshRun && run.health > healthBefore && E && here(run)) {
        popAt(here(run), '+' + (run.health - healthBefore) + ' ❤️', true);
    }
    if (wasAlive && run.health <= 0 && !run.lost) {
        log(run, 'You died: Health reached 0. The quest is lost.');
        messages.push({ text: '💀 You died: your Health reached 0. The quest is lost. Ctrl+Z undoes the last action.', tone: 'danger' });
    }
    if (JSON.stringify(run) === before) { render(); return; }
    undoStack.push(before);
    if (undoStack.length > 300) undoStack.shift();
    redoStack.length = 0;
    save();
    render();
    dbg('state', snapshot());
}
// Pop-ups keep the keyboard inside them: while one is open the page behind it is inert,
// and when it closes the focus goes back to where it was.
{
    let returnFocus = null;
    const page = document.querySelector('main.tbf-play');
    new MutationObserver(() => {
        const open = document.querySelector('.kt-modal.is-open');
        if (open && !page.inert) {
            returnFocus = document.activeElement;
            page.inert = true;
        } else if (!open && page.inert) {
            page.inert = false;
            if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
            returnFocus = null;
        }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

// Before going back or forward in time: nothing half-done may stay open
function closeAllPopups() {
    for (const m of document.querySelectorAll('.kt-modal.is-open')) {
        if (m.id === 'class-modal' && !run.cls) continue;
        m.classList.remove('is-open');
    }
    if (targeting) cancelTarget();
}
function undo() {
    if (!undoStack.length) return;
    closeAllPopups();
    messages = [{ text: '↶ Undone.', tone: 'info' }];
    stopAnim(); // no walk on screen that was just taken back
    pops = [];
    redoStack.push(JSON.stringify(run));
    run = JSON.parse(undoStack.pop());
    save();
    render();
}
function redo() {
    if (!redoStack.length) return;
    closeAllPopups();
    messages = [{ text: '↷ Redone.', tone: 'info' }];
    stopAnim();
    undoStack.push(JSON.stringify(run));
    run = JSON.parse(redoStack.pop());
    save();
    render();
}

function log(r, text) {
    r.log.push({ round: Math.min(r.round, rounds.length - 1) + 1, text });
}

// Messages go to the message line at the top of the right rail. Everything said during one action is shown together;
// the next action replaces it. With nothing to say, the line tells you what to do next.
let messages = [];
let inAction = false;
function toast(text, tone) {
    if (!inAction) messages = [];
    messages.push({ text, tone: tone || 'info' });
    if (!inAction) renderMessage();
}
function renderMessage() {
    const el = $('message');
    if (!el) return;
    let text, tone;
    if (messages.length) {
        text = messages.map((m) => m.text).join(' · ');
        tone = messages.some((m) => m.tone === 'danger') ? 'danger' : messages.some((m) => m.tone === 'success') ? 'success' : 'info';
    } else {
        tone = '';
        if (VIEW) text = 'Your game of ' + new Date(VIEW.date).toLocaleDateString() + ': ' +
            ({ escaped: 'escaped', died: 'died', timeout: 'out of rounds' }[VIEW.result] || 'finished') + ', ' + VIEW.score + ' points. Restart to play again.';
        else if (!run.cls) text = 'Choose your character to begin.';
        else if (run.status === 'finished') text = '✓ Saved to History. Restart to play this quest again.';
        else if (!lastPath(run)) text = 'Tap the checkered start tile to place your character.';
        else if (run.exit) text = '🏁 You escaped! Press Finish quest to save your score.';
        else if (run.lost) text = '💀 ' + run.lost + ' Press Finish quest to record the attempt, or Restart.';
        else if (run.health <= 0) text = '💀 You died. Press Finish quest to record the attempt, or Restart.';
        else if (run.round >= rounds.length) text = '⌛ The round tracker ran out: the quest is lost. Press Finish quest, or Restart.';
        else if (E && E.livingMonsterAt(run, ...here(run)) >= 0) text = '⚔ You are on a monster: tap it to fight.';
        else if (run.phase) text = '🧱 Scroll active: you can walk through walls this round.';
        else text = '';
    }
    el.textContent = text || '';
    el.hidden = !text;
    el.className = 'kt-alert tbf-message' + (tone ? ' kt-alert--' + tone : '');
}

// ---------- Helpers ----------
// How many of a stat or item fit: the boxes on this quest's sheet (else the game's defaults).
// An item box that was crossed out (used) is not free again, like on paper.
function slots(k) {
    if (SH && SH.marks.items[k]) return SH.marks.items[k].length;
    if (SH && SH.marks[k]) return SH.marks[k].length;
    return TBF.LIMITS[k];
}
// on pen & paper quests the counters are free to correct: only the sheet keeps crossed boxes used
function room(r, k) { return slots(k) - (SH && r.used ? (r.used[k] || 0) : 0); }
function full(r, k) { return r[k] >= room(r, k); }
// Spend items: they are crossed out on the sheet (a crossed box stays used, like on paper)
function useItem(r, k, n) {
    n = n || 1;
    r[k] -= n;
    r.used = r.used || { food: 0, torch: 0, scroll: 0, key: 0 };
    r.used[k] = (r.used[k] || 0) + n;
    // Food and Torch are used up by the round itself: show it leaving the character
    if ((k === 'food' || k === 'torch') && E && r === run && here(r)) popAt(here(r), '−' + (n > 1 ? n + ' ' : '') + (k === 'food' ? '🍞' : '🔥'));
}
function set(r, k, v) { r[k] = Math.max(0, Math.min(room(r, k), v)); }
function effSpeed() {
    const base = run.weak ? Math.min(1, run.speed) : run.speed;
    return RULE.speed ? RULE.speed(run, base) : base;
}
// Stamina spent (some rules score a quest without it)
function spendStamina(r, n) { if (n > 0) { r.stamina -= n; r.stSpent = (r.stSpent || 0) + n; } }
// Tiles allowed this round: Speed plus the moves bought with Stamina (a tap beyond your moves buys them)
function moveLimit() { return run.resting ? 0 : effSpeed() + (run.extra || 0); }
function effStrength() { return run.weak ? Math.min(1, run.strength) : run.strength; }
// Strength is spent per round like Speed: what is left for another fight this round
function strengthLeft() { return Math.max(0, effStrength() - (run.strUsed || 0)); }
// moves walked (free moves inside a boss square do not count)
function steps(strokes) { return TBF.pathSteps(strokes, E ? E.stepCost : null); }
function movedThisRound() { return steps(run.strokes) - run.moveBase; }
function lastPath(r) {
    for (let i = r.strokes.length - 1; i >= 0; i--) if (r.strokes[i].t === 'path') return r.strokes[i];
    return null;
}
function here(r) {
    const p = lastPath(r);
    return p ? p.cells[p.cells.length - 1] : null;
}
// Tiles touched this round: where the round started, then every tile walked through
function roundCells(r) {
    const out = [];
    let n = 0;
    for (const s of r.strokes) {
        if (s.t !== 'path') continue;
        s.cells.forEach((cell, j) => {
            if (j > 0) n += E ? E.stepCost(s.cells[j - 1], cell) : 1;
            // (the first tile of a later line is where a teleport landed: you did not walk through it)
            if (n >= r.moveBase) out.push(j === 0 && out.length ? Object.assign(cell.slice(), { landed: true }) : cell);
        });
    }
    return out;
}
// How the quest ended, if it did: escaped | died | timeout
// the quest is over: ended (escaped, died, out of rounds) or saved with Finish quest
function isOver(r) { r = r || run; return !!outcome(r) || r.status === 'finished'; }
function outcome(r) {
    if (r.exit) return 'escaped';
    if (r.lost || (r.cls && r.health <= 0)) return 'died';
    if (r.round >= rounds.length) return 'timeout';
    return null;
}
// a round's box on the tracker; a rule can remove a Torch symbol (#335)
function roundKind(r, i) {
    if (i >= rounds.length) return 'over';
    return (r.noTorch || []).includes(i) ? 'blank' : rounds[i][0];
}
function currentKind() { return roundKind(run, run.round); }
// the quest's score now, with its special rule (bonus points, no exit bonus)
function questScore(r) {
    const sc = TBF.score(r, quest);
    if (!RULE.score) return sc;
    const x = RULE.score(r) || {};
    const rule = (x.bonus || 0) - (x.noExitBonus ? sc.exit : 0);
    return Object.assign({}, sc, { rule, ruleWhy: x.why, total: sc.total + rule });
}

// pen & paper quests: the HP number printed near a tile
function hpAt(c, r) {
    // HP numbers sit in the top-right tile of a monster (bosses are 2x2)
    for (const m of quest.hp) {
        if (m.col === c && m.row === r) return m.hp;
    }
    for (const m of quest.hp) {
        if ((m.col === c || m.col - 1 === c) && (m.row === r || m.row + 1 === r) && m.hp >= 5) return m.hp;
    }
    return null;
}

// ---------- Rounds ----------
function passRound(r) {
    r.round++;
    r.resting = Math.max(0, (r.resting || 0) - 1); // a 2-round rest also takes the next round
    r.weak = false;
    r.killedThisRound = false;
    r.strUsed = 0;
    r.fightSt = 0; // Stamina added to fights this round
    r.phase = false;
    r.torchNeed = [];   // why this round needs torches (torch box, shadow start)
    r.torchPending = 0; // torches waiting for the player's choice: use them, or play weak
    r.torchUsed = 0;
    r.boxPaid = false;
    r.shadowPaid = false;
    if (r.round >= rounds.length) {
        r.round = rounds.length;
        log(r, 'The round tracker has run out. Without reaching the exit, the quest is lost.');
        toast('⌛ The round tracker ran out: the quest is lost. Press Finish quest, or Restart.', 'danger');
        return;
    }
    if (RULE.roundStart) RULE.roundStart(r);
    const kind = roundKind(r, r.round);
    if (kind === 'food') {
        if (r.food > 0) { useItem(r, 'food'); r.foodPaid = true; log(r, 'Food round: ate 1 Food.'); }
        else { set(r, 'health', r.health - 1); r.foodPaid = false; log(r, 'Food round with no Food: lost 1 Health.'); }
    } else if ((kind === 'shaded' || kind === 'mark') && !E) { // with map rules the special rule handles it
        log(r, 'Marked round: check the quest rule.');
        toast('Marked round: check the quest rule');
    } else if (kind === 'end') {
        log(r, 'Last round.');
    }
    // A torch box is paid automatically (rulebook: "use it from the inventory");
    // without a Torch the round is played with 1 Speed and 1 Strength.
    if (kind === 'torch') {
        r.torchNeed.push('torch box');
        if (r.torch > 0) { useItem(r, 'torch'); r.torchUsed++; r.boxPaid = true; log(r, 'Torch round: used 1 Torch.'); }
        else { r.weak = true; log(r, 'Torch round with no Torch: 1 Speed and 1 Strength this round.'); }
    }
    // Starting in shadow: using a Torch is the player's choice ("if no torch is used, ... 1 Speed and 1 Strength")
    const pos = here(r);
    if (E && pos && E.isShadowNow(r, pos[0], pos[1]) && !r.weak && !r.resting) {
        r.torchNeed.push('start in shadow');
        if (r.torch > 0) {
            r.torchPending = 1;
        } else {
            r.weak = true;
            log(r, 'Started in shadow without a Torch: 1 Speed and 1 Strength this round.');
        }
    }
}

// The torch choice has to be made before acting in the round
function torchFirst() {
    if (!run.torchPending) return false;
    openTorch();
    return true;
}
function openTorch() {
    $('torch-title').textContent = '🔥 You start in shadow';
    $('torch-why').textContent = 'You start this round in shadow. ' +
        (run.torchNeed.includes('torch box') ? 'The torch box already took 1 Torch. ' : '') +
        'You have ' + run.torch + ' Torch' + (run.torch === 1 ? '' : 'es') + '.';
    $('torch-use').textContent = 'Use 1 Torch';
    $('torch-help').textContent = 'Use it to play normally, or keep it and play this round with only 1 Speed and 1 Strength. Every Torch left at the end is worth 1 point.';
    $('torch-modal').classList.add('is-open');
    setTimeout(() => $('torch-use').focus(), 0);
}
function closeTorch() { $('torch-modal').classList.remove('is-open'); }
$('torch-use').addEventListener('click', () => {
    closeTorch();
    if (!run.torchPending || run.torch < run.torchPending) return;
    mutate((r) => {
        const n = r.torchPending;
        useItem(r, 'torch', n);
        r.torchUsed += n;
        r.shadowPaid = true;
        r.torchPending = 0;
        log(r, 'Started in shadow: used 1 Torch.');
        toast('🔥 1 Torch used: full Speed and Strength.');
    });
});
$('torch-weak').addEventListener('click', () => {
    closeTorch();
    if (!run.torchPending) return;
    mutate((r) => {
        r.torchPending = 0;
        r.weak = true;
        log(r, 'Started in shadow, kept the Torch: 1 Speed and 1 Strength this round.');
        toast('Torch kept: 1 Speed and 1 Strength this round.');
    });
});

// Collecting a chest (stopping on it, as the round ends) counts it in the journal
function collectChest(r, c, rr) {
    const it = E.itemAt(r, c, rr);
    dbg('chest check', { at: [c, rr], itemHere: E.data.items[E.key(c, rr)] || null, available: it, alreadyTaken: (r.taken || []).includes(E.key(c, rr)) });
    if (it !== 'chest') return;
    const blocked = RULE.chestBlocked && RULE.chestBlocked(r, c, rr);
    if (blocked) { toast(blocked, 'danger'); return; }
    r.taken.push(E.key(c, rr));
    const line = E.journalLine('chest');
    if (line >= 0) r.journal[line]++;
    log(r, 'Collected a treasure chest.');
    toast('🧰 Collected a treasure chest.', 'success');
    popAt([c, rr], '+1 🧰', true);
    if (RULE.chest) RULE.chest(r, c, rr);
}

// End-of-round map effects: chest, spikes, hole, monster threat
function closeRound(r) {
    dbg('closing round', { round: r.round + 1, cellsThisRound: roundCells(r), pos: here(r) });
    if (!E || r.exit) return;
    const cells = roundCells(r);
    const pos = here(r);
    if (!pos) return;
    collectChest(r, pos[0], pos[1]);
    // cells[0] is where the round started: leaving it is not passing through it
    // spikes passed this round; spikes that turned into a wall as you crossed them (#131, #241, #334) still count
    const spikes = cells.slice(1, -1).filter((cell) => !cell.landed).filter(([c, rr]) => E.terrainOf(r, c, rr) === '^' || (r.over && r.over[E.key(c, rr)] === '#' && E.terrain(c, rr) === '^')).length;
    if (spikes) { set(r, 'health', r.health - spikes); log(r, 'Passed through spikes: lost ' + spikes + ' Health.'); }
    // a hole hurts when you stop on it after moving, not for every round you stay there
    if (cells.length > 1 && E.terrainOf(r, pos[0], pos[1]) === 'o') { set(r, 'health', r.health - 1); log(r, 'Stopped on a hole: lost 1 Health.'); }
    // threat: starting on, passing through or stopping on a threatened tile (the rulebook's "start, move through, or stop")
    const inRound = cells;
    if (!r.killedThisRound && inRound.some(([c, rr]) => E.threatenedSquare(r, c, rr))) {
        r.threatHits = (r.threatHits || 0) + 1;
        if (RULE.threatCost === 'stamina' && r.stamina > 0) {
            r.stamina--;
            log(r, 'Monster threat: lost 1 Stamina.');
            toast('Monster threat: −1 Stamina', 'danger');
        } else {
            set(r, 'health', r.health - 1);
            log(r, 'Monster threat: lost 1 Health.');
            toast('Monster threat: −1 Health', 'danger');
        }
    }
    if (RULE.roundEnd && r.health > 0) RULE.roundEnd(r, { pos, cells, moved: cells.length > 1 });
}

function endRound() {
    dbg('END ROUND pressed', snapshot());
    if (run.round >= rounds.length) return;
    if (torchFirst()) return;
    // nothing done yet this round: probably a slip, so ask (moving even one tile skips this)
    if (run.cls && !acted() && !(E && monsterHere() >= 0) &&
        !confirm('End round ' + (run.round + 1) + ' without moving?')) return;
    const pos = here(run);
    if (E && pos && E.livingMonsterAt(run, pos[0], pos[1]) >= 0) { engage(); if (monsterHere() >= 0) toast('Fight the monster on your tile first.', 'danger'); return; }
    mutate((r) => {
        const moved = steps(r.strokes) - r.moveBase;
        const p = lastPath(r);
        if (moved > 0 && p) r.strokes.push({ t: 'stop', cell: p.cells[p.cells.length - 1].slice() });
        closeRound(r);
        passRound(r);
        r.moveBase = steps(r.strokes);
        r.extra = 0;
    });
    if (run.torchPending) openTorch();
}

// Resting means skipping the round: only possible before you move, fight or buy moves in it
function acted() { return movedThisRound() > 0 || run.killedThisRound || (run.extra || 0) > 0 || (run.resting || 0) > 0; }
// Resting takes the round's moves: the rest is applied now, you end the round yourself.
// "Rest 2 rounds" also takes the moves of the next round.
function rest(kind) {
    if (run.round >= rounds.length) return;
    if (acted()) { toast('You already acted this round: resting means skipping a whole round.', 'danger'); return; }
    if (kind === 'eat' && run.food < 1) { toast('No food to eat', 'danger'); return; }
    mutate((r) => {
        r.torchPending = 0; // resting: no torch needed this round
        r.torchNeed = (r.torchNeed || []).filter((x) => x !== 'start in shadow');
        if (kind === 'rest') {
            set(r, 'stamina', r.stamina + 2);
            log(r, 'Rested: +2 Stamina.');
        } else if (kind === 'eat') {
            useItem(r, 'food');
            set(r, 'stamina', r.stamina + 2);
            set(r, 'health', r.health + 1);
            log(r, 'Rested and ate: +2 Stamina, +1 Health, −1 Food.');
        } else {
            set(r, 'stamina', r.stamina + 3);
            set(r, 'health', r.health + 1);
            log(r, 'Long rest (2 rounds): +3 Stamina, +1 Health.');
        }
        r.resting = kind === 'long' ? 2 : 1;
    });
}
