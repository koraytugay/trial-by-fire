// Map rules for quests that have a tile map (js/tiles-data.js). Pure functions, no DOM.
// Engine.forQuest(quest) returns null for quests without a tile map; the page then works as plain pen & paper.
(function () {
    'use strict';

    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const key = (c, r) => c + ',' + r;

    function forQuest(quest) {
        const T = window.TILES && window.TILES[quest.n];
        if (!T) return null;
        // quests 25-48 of each book have a special rule: map rules only once that rule is built (js/rules.js)
        if (quest.n % 100 >= 25 && !(window.RULES && window.RULES[quest.n])) return null;
        // the quest's special rule (js/rules.js): optional hooks, see there
        const R = (window.RULES && window.RULES[quest.n]) || {};
        const cols = quest.cols, rows = quest.rows;
        let X; // this engine, handed to the rule hooks

        const monsterAtCell = {};
        T.monsters.forEach((m, i) => m.cells.forEach(([c, r]) => { monsterAtCell[key(c, r)] = i; }));
        // a monster that walks (#232): its tiles moved by run.mshift[i] columns
        const cellsOf = (run, i) => {
            const d = (run.mshift && run.mshift[i]) || 0;
            return d ? T.monsters[i].cells.map(([c, r]) => [c + d, r]) : T.monsters[i].cells;
        };
        function monsterIndexAt(run, c, r) {
            if (!run.mshift) { const i = monsterAtCell[key(c, r)]; return i === undefined ? -1 : i; }
            return T.monsters.findIndex((m, i) => cellsOf(run, i).some(([x, y]) => x === c && y === r));
        }
        let start = null, exit = null;
        const starts = []; // a quest can have more than one start tile (#116): you choose before your first move
        T.terrain.forEach((row, r) => [...row].forEach((ch, c) => {
            if (ch === 'S') { starts.push([c, r]); if (!start) start = [c, r]; }
            if (ch === 'E') exit = [c, r];
        }));

        const inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
        const terrain = (c, r) => (inside(c, r) ? T.terrain[r][c] : '#');
        const isShadow = (c, r) => terrain(c, r) === 's';
        // the tile as it is now in this run: a rule can turn tiles into walls or spikes (run.over, R.terrainAt)
        function terrainOf(run, c, r) {
            if (!inside(c, r)) return '#';
            const over = run && run.over && run.over[key(c, r)];
            const t = over || terrain(c, r);
            return run && R.terrainAt ? R.terrainAt(run, c, r, t, X) || t : t;
        }
        // shadow as it is now in this run (a rule can light it up, #333)
        const isShadowNow = (run, c, r) => terrainOf(run, c, r) === 's';

        function itemAt(run, c, r) {
            const it = T.items[key(c, r)];
            return it && !(run.taken || []).includes(key(c, r)) ? it : null;
        }
        // a monster still in the way; one you just fought that cannot die (#336) lets you go on
        function livingMonsterAt(run, c, r) {
            const i = monsterIndexAt(run, c, r);
            return i >= 0 && !(run.killed || []).includes(i) && !(run.beaten || []).includes(i) ? i : -1;
        }
        // the tiles a monster threatens: the 4 next to it, or what the rule says (diagonals, range 2)
        function threatOffsets(i) { return (R.threat && R.threat(T.monsters[i], X)) || DIRS; }
        let threatCache = { id: null, map: null };
        function threatTiles(run) {
            // (walls can change in a run too: run.over, and #340's walled columns follow the chests taken)
            const id = (run.killed || []).join(',') + '|' + JSON.stringify(run.mshift || 0) + '|' + JSON.stringify(run.over || 0) + '|' + (run.taken || []).length;
            if (threatCache.id === id) return threatCache.map;
            const out = new Map();
            threatCache = { id, map: out };
            T.monsters.forEach((m, i) => {
                if ((run.killed || []).includes(i)) return;
                const own = cellsOf(run, i);
                const offs = threatOffsets(i);
                const near = offs.filter(([a, b]) => Math.max(Math.abs(a), Math.abs(b)) === 1); // its one-tile steps
                for (const [x, y] of own) for (const [dc, dr] of offs) {
                    const t = [x + dc, y + dr];
                    // 2 tiles away: walls block it; it must reach there through a tile next to it that is not a wall
                    if (Math.max(Math.abs(dc), Math.abs(dr)) >= 2 && !near.some(([a, b]) =>
                        near.some(([p, q]) => a + p === dc && b + q === dr) && terrainOf(run, x + a, y + b) !== '#')) continue;
                    if (!own.some(([p, q]) => p === t[0] && q === t[1])) out.set(key(...t), i);
                }
            });
            return out;
        }
        function threatened(run, c, r) {
            if (livingMonsterAt(run, c, r) >= 0) return false;
            return threatTiles(run).has(key(c, r));
        }

        // A boss covers 2x2 tiles but is one square for the game: its tiles form one "square",
        // named after its top-left tile. Every other tile is its own square.
        const bossAt = {};
        // (a rule can turn this off: #232's boss walks, so its tiles are four ordinary tiles there)
        if (R.bossSquare !== false) T.monsters.forEach((m) => { if (m.boss) m.cells.forEach(([c, r]) => { bossAt[key(c, r)] = m.cells; }); });
        const squareCells = (c, r) => bossAt[key(c, r)] || [[c, r]];
        const square = (c, r) => squareCells(c, r)[0];
        // Threatened: a tile of the square touches a living monster outside the square
        function threatenedSquare(run, c, r) {
            const cells = squareCells(c, r);
            if (cells.some(([x, y]) => livingMonsterAt(run, x, y) >= 0)) return false;
            const tt = threatTiles(run);
            // a monster does not threaten its own square (the boss's 2x2)
            return cells.some(([x, y]) => tt.has(key(x, y)) && !cells.some(([p, q]) => monsterIndexAt(run, p, q) === tt.get(key(x, y))));
        }
        function doorClosed(run, c, r) {
            return terrain(c, r) === 'D' && !(run.opened || []).includes(key(c, r));
        }

        // A walk inside one boss square: the tiles between two of its tiles (free moves)
        function walkInside(a, b) {
            if (a[0] === b[0] && a[1] === b[1]) return [];
            if (a[0] !== b[0] && a[1] !== b[1]) return [[b[0], a[1]], b]; // diagonal: via the corner tile
            return [b];
        }

        // Shortest legal route from `from` to `to` in at most maxSteps moves, as the tiles walked.
        // A boss square (2x2) costs one move to enter and moves inside it are free; the line goes
        // through the real tiles. Walls block; a living monster can only be where you stop; closed
        // doors need a key each. Among equally short routes, prefer fewer threatened tiles and spikes.
        // The exit can be closed by a rule (a reason), else null
        const exitClosed = (run) => (R.exitClosed ? R.exitClosed(run, X) : null);
        const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
        function visitedSet(run) {
            const seen = new Set();
            for (const s of run.strokes || []) if (s.t === 'path') for (const [c, r] of s.cells) seen.add(key(c, r));
            return seen;
        }

        // The run as it would be after walking `path`: its chests, Food and Keys picked up, its tiles visited
        // (so a walk that collects what opens the exit can go on through it)
        function runAfter(run, path, keys) {
            const taken = (run.taken || []).slice();
            let food = run.food, keyN = keys;
            for (const [c, r] of path) {
                const it = itemAt({ taken }, c, r);
                if (!it) continue;
                if (it === 'chest') continue; // a chest needs a stop: the round must end on it
                taken.push(key(c, r));
                if (it === 'food') food++;
                if (it === 'key') keyN++;
            }
            return Object.assign({}, run, { taken, food, key: keyN, strokes: (run.strokes || []).concat([{ t: 'path', cells: path }]) });
        }

        // With to = null it finds every tile you can walk to instead: { reach: Map 'c,r' -> { steps, st } }.
        function route(run, from, to, maxSteps) {
            const tt = to ? terrainOf(run, to[0], to[1]) : null;
            if (tt === '#') return { error: run.phase ? 'You can walk through walls, but not stop inside one.' : 'That is a wall.' };
            const goal = to ? square(to[0], to[1]) : null;
            const reach = new Map();
            const keys = run.key;
            const visited = R.moveCost ? visitedSet(run) : null;
            const door = R.door || { key: true };
            const best = new Map();
            const s0 = square(from[0], from[1]);
            // st / hp: Stamina and Health this walk costs (rules: doors, moves)
            let frontier = [{ sq: s0, at: from, steps: 0, pen: 0, keys, st: 0, hp: 0, path: [], pays: [], cost: 0 }];
            best.set(key(...s0) + '|' + keys + '|0|0', 0);
            let found = null;
            while (frontier.length) {
                const cur = frontier.shift(); // kept sorted by cost (fewest steps, then the safest)
                if (!goal) {
                    // the first time a square comes up is its shortest walk (the list is sorted by steps)
                    if (cur.path.length) for (const [x, y] of squareCells(cur.sq[0], cur.sq[1])) if (!reach.has(key(x, y))) reach.set(key(x, y), { steps: cur.steps, st: cur.st });
                } else if (cur.sq[0] === goal[0] && cur.sq[1] === goal[1]) { found = cur; break; }
                if (cur.steps >= maxSteps) continue;
                // you cannot walk on past a living monster
                if (cur.path.length && livingMonsterAt(run, cur.sq[0], cur.sq[1]) >= 0) continue;
                // neighbouring squares: next to any tile of the current square (a boss square has 8 of them)
                const here = squareCells(cur.sq[0], cur.sq[1]);
                const next = new Map();
                // a rule may allow diagonal steps (with a Stamina cost): R.diagonal returns the cost, or null
                const dirs = R.diagonal ? DIRS.concat(DIAG) : DIRS;
                for (const [x, y] of here) {
                    for (const [dc, dr] of dirs) {
                        if (here.some(([p, q]) => p === x + dc && q === y + dr)) continue;
                        let diag = 0;
                        if (dc && dr) { diag = R.diagonal(run, [x, y], [x + dc, y + dr], X); if (diag === null || diag === undefined) continue; }
                        const n = square(x + dc, y + dr);
                        // per neighbour square, leave from the tile closest to where you are
                        const d = Math.abs(x - cur.at[0]) + Math.abs(y - cur.at[1]);
                        const k = key(...n);
                        if (!next.has(k) || next.get(k).d > d) next.set(k, { d, from: [x, y], tile: [x + dc, y + dr], sq: n, diag });
                    }
                }
                for (const nb of next.values()) {
                    const [tx, ty] = nb.tile;
                    const t = terrainOf(run, tx, ty);
                    if (t === '#' && !run.phase) continue; // a scroll can let you walk through walls for a round
                    if (t === 'E' && R.exitClosed && exitClosed(runAfter(run, cur.path, cur.keys))) continue;
                    let k = cur.keys, st = cur.st + nb.diag, hp = cur.hp;
                    const pay = { st: nb.diag, hp: 0 };
                    if (doorClosed(run, tx, ty) && !cur.path.some(([pc, pr]) => pc === tx && pr === ty)) {
                        // how a door is opened: a Key, or what the rule says (Stamina, Health)
                        if (door.key && k > 0) { k--; pay.door = 'key'; }
                        else if (door.stamina && run.stamina - st >= door.stamina) { st += door.stamina; pay.st += door.stamina; pay.door = 'stamina'; }
                        else if (door.health && run.health - hp > door.health) { hp += door.health; pay.hp += door.health; pay.door = 'health'; }
                        else continue;
                    }
                    if (R.moveCost) {
                        const extra = R.moveCost(run, nb.from, nb.tile, { visited, path: cur.path }, X);
                        if (extra === Infinity) continue;
                        st += extra; pay.st += extra;
                    }
                    if (st > run.stamina) continue;
                    const pen = cur.pen + (threatenedSquare(run, tx, ty) ? 3 : 0) + (t === '^' ? 2 : 0) + (st - cur.st) * 4 + (hp - cur.hp) * 6;
                    const id = key(...nb.sq) + '|' + k + '|' + st + '|' + hp;
                    const cost = (cur.steps + 1) * 1000 + pen;
                    if (best.has(id) && best.get(id) <= cost) continue;
                    best.set(id, cost);
                    const walk = walkInside(cur.at, nb.from).concat([nb.tile]);
                    const pays = cur.pays.concat(walk.map((w, i) => (i === walk.length - 1 ? pay : null)));
                    const item = { sq: nb.sq, at: nb.tile, steps: cur.steps + 1, pen, keys: k, st, hp, path: cur.path.concat(walk), pays, cost };
                    // insert in cost order (binary search) instead of sorting the whole list on every step
                    let lo = 0, hi = frontier.length;
                    while (lo < hi) { const mid = (lo + hi) >> 1; if (frontier[mid].cost <= cost) lo = mid + 1; else hi = mid; }
                    frontier.splice(lo, 0, item);
                }
            }
            if (!goal) return { reach };
            if (!found && tt === 'E' && exitClosed(run)) return { error: exitClosed(run) };
            if (!found) return { error: R.noWayWhy || 'No way there within your moves: walls, a door without a key, or a monster in the way.' };
            // tapped a tile of a boss square other than the one you came in on: walk there for free
            const tail = walkInside(found.at, to);
            // pays[i]: what stepping onto cells[i] costs ({ st, hp, door }), null when nothing
            return { cells: found.path.concat(tail), pays: found.pays.concat(tail.map(() => null)), steps: found.steps, stamina: found.st, health: found.hp };
        }

        // Moves between two tiles one step apart: free inside the same boss square
        const stepCost = (a, b) => (key(...square(a[0], a[1])) === key(...square(b[0], b[1])) ? 0 : 1);

        // the room around the exit: tiles reachable from it without passing a wall or a door
        let exitRoomSet = null;
        function exitRoom() {
            if (exitRoomSet) return exitRoomSet;
            exitRoomSet = new Set([key(...exit)]);
            const todo = [exit];
            while (todo.length) {
                const [c, r] = todo.pop();
                for (const [dc, dr] of DIRS) {
                    const n = [c + dc, r + dr], t = terrain(...n);
                    if (t === '#' || t === 'D' || exitRoomSet.has(key(...n))) continue;
                    exitRoomSet.add(key(...n));
                    todo.push(n);
                }
            }
            return exitRoomSet;
        }

        X = {
            data: T, start, starts, exit, cols, rows, R,
            terrain, terrainOf, isShadow, isShadowNow, itemAt, livingMonsterAt, threatened, threatenedSquare, threatTiles, doorClosed, route,
            square, squareCells, stepCost, cellsOf, monsterIndexAt, exitClosed, exitRoom, visitedSet,
            monsters: T.monsters,
            journalLine: (type) => T.journal.indexOf(type),
            // the journal line a monster's kill counts on (its own line if the quest has one per monster type)
            journalLineOf: (i) => {
                const m = T.monsters[i];
                return m.line !== undefined ? m.line : T.journal.indexOf(m.boss ? 'boss' : 'monster');
            },
            key,
        };
        return X;
    }

    window.Engine = { forQuest };
})();
