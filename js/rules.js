// The special rules of quests 25-48 of each book. A quest is played with map rules only once it is here
// (js/engine.js checks RULES[n]). Every hook is optional.
//
// Engine hooks (get the engine X):
//   terrainAt(run, c, r, t, X)    the tile now ('#' wall, '^' spikes …), or undefined to keep t
//   threat(monster, X)            the offsets a monster threatens (default: the 4 next to it)
//   exitClosed(run, X)            why the exit is closed, or null
//   door                          how a closed door opens: { key, stamina, health }
//   moveCost(run, from, to, ctx, X)  extra Stamina for a step, Infinity = not allowed (ctx.visited, ctx.path)
//   diagonal(run, from, to, X)    Stamina for a diagonal step, null = not allowed
// Play hooks (plain scripts: they use the page's E, set, log, toast, …):
//   start(r)                      after the character is chosen
//   roundStart(r)                 a new round begins (r.round is its tracker box, 0 = the start box)
//   roundEnd(r, info)             the round ends (info: { pos, cells, moved }), before r.round moves on
//   threatCost                    'stamina': monster threat costs 1 Stamina instead of 1 Health
//   noFightStamina / noMoveStamina   Stamina only for moving / only for fighting
//   immortal(r, i)                that monster never dies (you fight it on every visit)
//   scrolls                       the scroll effects allowed
//   teleportTo(r, cell)           why you cannot teleport there, or null
//   chestBlocked(r, c, rr)        why a chest cannot be collected yet, or null
//   chest(r, c, rr)               after a chest is collected
//   step(r, cell)                 after every tile walked onto
//   kill(r, i)                    after a monster is killed
//   exit(r)                       on reaching the exit
//   speed(r, base)                Speed this round
//   score(r)                      { bonus, noExitBonus, why }
//   draw(r, d)                    extra marks on the map: d.cells(list, cls), d.box(cells, cls)
(function () {
    'use strict';

    // offsets: every tile within n (diagonals too), or n tiles in a straight line
    const around = (n) => { const o = []; for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) if (x || y) o.push([x, y]); return o; };
    const straight = (n) => { const o = []; for (let i = 1; i <= n; i++) o.push([i, 0], [-i, 0], [0, i], [0, -i]); return o; };
    const DIAGONAL = around(1);

    const chests = (r) => (r.taken || []).filter((k) => E.data.items[k] === 'chest').length;
    const isShadow = (r, cell) => cell && E.isShadowNow(r, cell[0], cell[1]); // as it is now in this run
    const living = (r) => E.monsters.filter((m, i) => !(r.killed || []).includes(i)).length;
    const kind = (r) => (r.round < rounds.length ? rounds[r.round][0] : 'over');
    const hurt = (r, n, why) => { set(r, 'health', r.health - n); log(r, why); toast('⚠ ' + why, 'danger'); };
    const lose = (r, why) => { r.lost = why; log(r, why); toast('💀 ' + why, 'danger'); };

    // ---- building blocks shared by several quests ----
    const flood = (what) => ({
        // after round k (tracker box k, 0 = start) the bottom k+1 rows are under
        roundEnd(r, { pos }) {
            if (pos && pos[1] >= E.rows - (r.round + 1)) lose(r, 'You ended the round in the ' + what + ': the quest is lost.');
        },
        draw(r, d) {
            const n = Math.min(E.rows, r.round);
            const under = [], next = [];
            for (let c = 0; c < E.cols; c++) {
                for (let y = E.rows - n; y < E.rows; y++) under.push([c, y]);
                if (E.rows - n - 1 >= 0) next.push([c, E.rows - n - 1]);
            }
            d.cells(under, 'tbf-rule-' + what);
            d.cells(next, 'tbf-rule-next'); // goes under at the end of this round
        },
    });
    const shadowHurtsOn = (when) => ({
        roundEnd(r, { pos }) { if (when(r) && isShadow(r, pos)) hurt(r, 1, 'Shadow round: you stood in shadow, −1 Health.'); },
    });
    const notInShadowHurtsOnMarks = {
        roundEnd(r, { pos }) { if (kind(r) === 'shaded' && !isShadow(r, pos)) hurt(r, 1, 'Marked round outside the shadow: −1 Health.'); },
    };
    const stopInShadowHurts = {
        roundEnd(r, { pos, moved }) { if (moved && isShadow(r, pos)) hurt(r, 1, 'Stopped in shadow: −1 Health.'); },
    };
    const strength1 = { start(r) { r.strength = 1; } };
    const trappedChests = { chest(r) { hurt(r, 1, 'The treasure was trapped: −1 Health.'); } };
    const noCrossing = {
        moveCost: (run, from, to, ctx, X) => (ctx.visited.has(X.key(...to)) || ctx.path.some(([c, r]) => c === to[0] && r === to[1]) ? Infinity : 0),
        noWayWhy: 'No way there: you cannot cross your own path (or walls, doors, monsters, moves).',
    };
    const spikesTurnToWalls = {
        step(r, [c, rr]) {
            if (E.terrain(c, rr) === '^') { r.over = r.over || {}; r.over[E.key(c, rr)] = '#'; }
        },
    };
    const keptItemBonus = (item, pts) => ({
        score: (r) => ({ bonus: r.exit ? r[item] * pts : 0, why: r[item] + ' ' + item + ' kept × ' + pts }),
    });
    const allDeadBonus = (pts) => ({ score: (r) => ({ bonus: r.exit && living(r) === 0 ? pts : 0, why: 'all monsters defeated' }) });
    const fightsLeft = (r) => (r.fights || 0);
    const exitClosesAfter = (box) => ({
        exitClosed: (run) => (run.round >= box && run.key < 1 ? 'The exit closed at round ' + box + ': you need a Key.' : null),
    });
    const doors = (d) => ({ door: d });
    const threatAll = (offsets) => ({ threat: () => offsets });
    const dragonThreat = { threat: (m) => (m.boss || m.kind === 'dragon' ? around(2) : null) };

    const RULES = {
        // ---------- Book 1 ----------
        125: flood('water'),
        126: shadowHurtsOn((r) => r.round > 0 && r.round % 2 === 0),
        127: threatAll(DIAGONAL),
        128: { exitClosed: (run) => (chests(run) < 1 ? 'The exit opens only after you collect a treasure.' : null) },
        129: doors({ health: 1 }),
        130: dragonThreat,
        131: spikesTurnToWalls,
        132: strength1,
        133: stopInShadowHurts,
        134: threatAll(around(2)),
        135: allDeadBonus(12),
        136: {
            kill(r, i) { if (E.monsters[i].boss) r.bossRound = r.round; },
            score: (r) => ({ bonus: r.exit && r.bossRound !== undefined && r.bossRound < 10 ? 8 : 0, why: 'boss killed before round 10' }),
        },
        137: { threat: (m) => (m.kind === 'orc' ? straight(2) : null) },
        138: { teleportTo: (r, cell) => (isShadow(r, cell) ? null : 'A scroll can only teleport you to a shadow tile.') },
        139: { noFightStamina: true },
        140: dragonThreat,
        141: trappedChests,
        142: {
            roundStart(r) {
                if (r.round >= 10 && r.food > 0) { const n = r.food; useItem(r, 'food', n); log(r, 'Food spoils after round 10: lost ' + n + ' Food.'); toast('🍞 Your food spoiled.', 'danger'); }
            },
        },
        143: keptItemBonus('key', 10),
        144: {
            chestBlocked: (r, c, rr) => (E.threatened(r, c, rr) ? 'A monster guards this treasure: defeat it first.' : null),
        },
        145: { threatCost: 'stamina' },
        146: noCrossing,
        147: exitClosesAfter(18),
        148: {
            exit(r) { if (r.scroll < 1) hurt(r, 3, 'The exit is trapped: −3 Health (no Scroll).'); },
        },

        // ---------- Book 2 ----------
        225: notInShadowHurtsOnMarks,
        226: { exitClosed: (run) => (living(run) > 0 ? 'The exit opens only after you defeat all monsters.' : null) },
        227: doors({ stamina: 2 }),
        228: { kill(r, i) { if (E.monsters[i].kind === 'skeleton') { r.over = r.over || {}; for (const [c, rr] of E.monsters[i].cells) r.over[E.key(c, rr)] = '^'; } } },
        229: { start(r) { r.speed = 1; } },
        230: { score: (r) => ({ bonus: r.exit ? -3 * living(r) : 0, why: living(r) + ' monsters left × −3' }) },
        231: { noFightStamina: true },
        232: {
            // the boss walks 1 tile right at the end of every round; at the exit, the quest is lost.
            // It is not one 2x2 square here: its tiles move, so each is an ordinary tile.
            bossSquare: false,
            roundEnd(r) {
                const bi = E.monsters.findIndex((m) => m.boss);
                if (bi < 0 || (r.killed || []).includes(bi)) return;
                r.mshift = Object.assign({}, r.mshift);
                r.mshift[bi] = (r.mshift[bi] || 0) + 1;
                if (E.cellsOf(r, bi).some(([c, rr]) => c === E.exit[0] && rr === E.exit[1]) || E.cellsOf(r, bi).some(([c]) => c > E.exit[0] && E.monsters[bi].cells[0][0] <= E.exit[0])) {
                    lose(r, 'The boss reached the exit: the quest is lost.');
                }
            },
            draw(r, d) {
                const bi = E.monsters.findIndex((m) => m.boss);
                if (bi < 0 || (r.killed || []).includes(bi) || !(r.mshift && r.mshift[bi])) return;
                d.cells(E.monsters[bi].cells, 'tbf-rule-gone'); // it is no longer here
                d.box(E.cellsOf(r, bi), 'tbf-rule-boss');       // it is here now
            },
        },
        233: { threatCost: 'stamina' },
        234: { score: (r) => ({ bonus: r.exit && !(r.stSpent > 0) ? 12 : 0, why: 'no Stamina used' }) },
        235: trappedChests,
        236: noCrossing,
        237: { moveCost: (run, from, to, ctx, X) => (ctx.visited.has(X.key(...to)) ? 1 : 0) },
        238: { diagonal: (run, from, to, X) => (X.isShadow(...from) && X.isShadow(...to) ? 0 : null) },
        239: {
            moveCost: (run, from, to, ctx, X) => (X.exitRoom().has(X.key(...from)) && !X.exitRoom().has(X.key(...to)) ? Infinity : 0),
            noWayWhy: 'No way there: once in the final room you cannot leave it (or walls, doors, moves).',
        },
        240: strength1,
        241: spikesTurnToWalls,
        242: doors({ stamina: 2 }),
        243: { moveCost: (run, from, to, ctx, X) => (X.isShadow(...to) ? 1 : 0) }, // every shadow tile entered
        244: keptItemBonus('torch', 10),
        245: stopInShadowHurts,
        246: { speed: (r, base) => (r.roomStart ? Math.min(1, base) : base), roundStart(r) { const p = here(r); r.roomStart = !!(p && E.exitRoom().has(E.key(...p))); } },
        247: { score: (r) => ({ noExitBonus: chests(r) < 2, why: 'fewer than 2 treasures: no exit bonus' }) },
        248: { moveCost: (run, from, to) => (to[0] < from[0] ? 1 : 0) },

        // ---------- Book 3 ----------
        325: { exitClosed: (run) => (run.food < 1 ? 'The exit opens only if you still have a Food.' : null) },
        326: doors({ key: true, stamina: 2 }),
        327: { kill(r, i) { if (E.monsters[i].kind === 'skeleton') { r.over = r.over || {}; for (const [c, rr] of E.monsters[i].cells) r.over[E.key(c, rr)] = '#'; } } },
        328: { scrolls: ['kill'] },
        329: strength1,
        330: { noMoveStamina: true },
        331: { score: (r) => ({ bonus: r.exit && !fightsLeft(r) ? 12 : 0, why: 'no fights' }) },
        332: trappedChests,
        333: {
            kill(r, i) {
                // the shadow area around the monster disappears: every shadow tile connected to it
                const start = E.monsters[i].cells.find(([c, rr]) => E.isShadow(c, rr) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => E.isShadow(c + dc, rr + dr)));
                if (!start) return;
                r.over = r.over || {};
                const todo = E.monsters[i].cells.slice(), seen = new Set();
                while (todo.length) {
                    const [c, rr] = todo.pop();
                    for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const n = [c + dc, rr + dr], k = E.key(...n);
                        if (seen.has(k) || !E.isShadow(...n)) continue;
                        seen.add(k); r.over[k] = '.'; todo.push(n);
                    }
                }
                log(r, 'The shadow around it disappeared.');
            },
            draw(r, d) { d.cells(Object.keys(r.over || {}).filter((k) => r.over[k] === '.').map((k) => k.split(',').map(Number)), 'tbf-rule-lit'); },
        },
        334: spikesTurnToWalls,
        335: {
            // every treasure removes the next Torch symbol still ahead on the round tracker
            chest(r) {
                const i = rounds.findIndex((x, j) => j > r.round && x[0] === 'torch' && !(r.noTorch || []).includes(j));
                if (i >= 0) { r.noTorch = (r.noTorch || []).concat(i); log(r, 'A Torch symbol on the round tracker is gone (round ' + i + ').'); }
            },
        },
        336: { immortal: (r, i) => E.monsters[i].cells.some(([c, rr]) => E.isShadow(c, rr)) },
        337: flood('frost'),
        338: { diagonal: () => 1 },
        339: notInShadowHurtsOnMarks,
        340: {
            // every treasure turns the next 4 columns from the left into walls
            terrainAt: (run, c) => (c < 4 * chests(run) ? '#' : undefined),
            draw(r, d) { const n = Math.min(E.cols, 4 * chests(r)), cells = []; for (let c = 0; c < n; c++) for (let y = 0; y < E.rows; y++) cells.push([c, y]); d.cells(cells, 'tbf-rule-wall'); },
        },
        341: {
            // the tile before the exit: lose 2 Stamina, or 1 Health without it
            step(r, [c, rr]) {
                const [ex, ey] = E.exit;
                if (Math.abs(c - ex) + Math.abs(rr - ey) !== 1 || r.paidBeforeExit) return;
                r.paidBeforeExit = true;
                if (r.stamina >= 2) { r.stamina -= 2; r.stSpent = (r.stSpent || 0) + 2; log(r, 'The tile before the exit: −2 Stamina.'); toast('Before the exit: −2 Stamina', 'danger'); }
                else hurt(r, 1, 'The tile before the exit: −1 Health (not enough Stamina).');
            },
        },
        342: { scrolls: ['health', 'stamina', 'strength', 'speed'] },
        343: exitClosesAfter(17),
        344: { score: (r) => ({ bonus: r.exit && !fightsLeft(r) && !(r.threatHits > 0) ? 10 : 0, why: 'all monsters avoided' }) },
        345: notInShadowHurtsOnMarks,
        346: { exitClosed: (run, X) => ([...X.visitedSet(run)].some((k) => X.isShadow(...k.split(',').map(Number))) ? null : 'The exit opens only after you cross a shadow tile.') },
        347: allDeadBonus(10),
        348: { noMoveStamina: true },
    };

    window.RULES = RULES;
})();
