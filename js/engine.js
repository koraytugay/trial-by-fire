// Map rules for quests that have a tile map (js/tiles-data.js). Pure functions, no DOM.
// Engine.forQuest(quest) returns null for quests without a tile map; the page then works as plain pen & paper.
(function () {
    'use strict';

    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const key = (c, r) => c + ',' + r;

    function forQuest(quest) {
        const T = window.TILES && window.TILES[quest.n];
        if (!T) return null;
        const cols = quest.cols, rows = quest.rows;

        const monsterAtCell = {};
        T.monsters.forEach((m, i) => m.cells.forEach(([c, r]) => { monsterAtCell[key(c, r)] = i; }));
        let start = null, exit = null;
        T.terrain.forEach((row, r) => [...row].forEach((ch, c) => {
            if (ch === 'S') start = [c, r];
            if (ch === 'E') exit = [c, r];
        }));

        const inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
        const terrain = (c, r) => (inside(c, r) ? T.terrain[r][c] : '#');
        const isShadow = (c, r) => terrain(c, r) === 's';

        function itemAt(run, c, r) {
            const it = T.items[key(c, r)];
            return it && !(run.taken || []).includes(key(c, r)) ? it : null;
        }
        function livingMonsterAt(run, c, r) {
            const i = monsterAtCell[key(c, r)];
            return i !== undefined && !(run.killed || []).includes(i) ? i : -1;
        }
        function threatened(run, c, r) {
            if (livingMonsterAt(run, c, r) >= 0) return false;
            return DIRS.some(([dc, dr]) => livingMonsterAt(run, c + dc, r + dr) >= 0);
        }

        // A boss covers 2x2 tiles but is one square for the game: its tiles form one "square",
        // named after its top-left tile. Every other tile is its own square.
        const bossAt = {};
        T.monsters.forEach((m) => { if (m.boss) m.cells.forEach(([c, r]) => { bossAt[key(c, r)] = m.cells; }); });
        const squareCells = (c, r) => bossAt[key(c, r)] || [[c, r]];
        const square = (c, r) => squareCells(c, r)[0];
        // Threatened: a tile of the square touches a living monster outside the square
        function threatenedSquare(run, c, r) {
            const cells = squareCells(c, r);
            const inSquare = (x, y) => cells.some(([p, q]) => p === x && q === y);
            if (cells.some(([x, y]) => livingMonsterAt(run, x, y) >= 0)) return false;
            return cells.some(([x, y]) => DIRS.some(([dc, dr]) => !inSquare(x + dc, y + dr) && livingMonsterAt(run, x + dc, y + dr) >= 0));
        }
        function doorClosed(run, c, r) {
            return terrain(c, r) === 'D' && !(run.opened || []).includes(key(c, r));
        }

        // Shortest legal route from `from` to `to` in at most maxSteps tiles.
        // Walls block; a living monster can only be the last tile; closed doors need a key each.
        // Among equally short routes, prefer fewer threatened tiles and spikes.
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
        function route(run, from, to, maxSteps) {
            if (terrain(to[0], to[1]) === '#') return { error: run.phase ? 'You can walk through walls, but not stop inside one.' : 'That is a wall.' };
            const goal = square(to[0], to[1]);
            const keys = run.key;
            const best = new Map();
            const s0 = square(from[0], from[1]);
            let frontier = [{ sq: s0, at: from, steps: 0, pen: 0, keys, path: [] }];
            best.set(key(...s0) + '|' + keys, 0);
            let found = null;
            while (frontier.length) {
                frontier.sort((a, b) => a.steps * 1000 + a.pen - (b.steps * 1000 + b.pen));
                const cur = frontier.shift();
                if (cur.sq[0] === goal[0] && cur.sq[1] === goal[1]) { found = cur; break; }
                if (cur.steps >= maxSteps) continue;
                // you cannot walk on past a living monster
                if (cur.path.length && livingMonsterAt(run, cur.sq[0], cur.sq[1]) >= 0) continue;
                // neighbouring squares: next to any tile of the current square (a boss square has 8 of them)
                const here = squareCells(cur.sq[0], cur.sq[1]);
                const next = new Map();
                for (const [x, y] of here) {
                    for (const [dc, dr] of DIRS) {
                        if (here.some(([p, q]) => p === x + dc && q === y + dr)) continue;
                        const n = square(x + dc, y + dr);
                        // per neighbour square, leave from the tile closest to where you are
                        const d = Math.abs(x - cur.at[0]) + Math.abs(y - cur.at[1]);
                        const k = key(...n);
                        if (!next.has(k) || next.get(k).d > d) next.set(k, { d, from: [x, y], tile: [x + dc, y + dr], sq: n });
                    }
                }
                for (const nb of next.values()) {
                    const [tx, ty] = nb.tile;
                    const t = terrain(tx, ty);
                    if (t === '#' && !run.phase) continue; // a scroll can let you walk through walls for a round
                    let k = cur.keys;
                    if (doorClosed(run, tx, ty) && !cur.path.some(([pc, pr]) => pc === tx && pr === ty)) {
                        if (k < 1) continue;
                        k--;
                    }
                    const pen = cur.pen + (threatenedSquare(run, tx, ty) ? 3 : 0) + (t === '^' ? 2 : 0);
                    const id = key(...nb.sq) + '|' + k;
                    const cost = (cur.steps + 1) * 1000 + pen;
                    if (best.has(id) && best.get(id) <= cost) continue;
                    best.set(id, cost);
                    const walk = walkInside(cur.at, nb.from).concat([nb.tile]);
                    frontier.push({ sq: nb.sq, at: nb.tile, steps: cur.steps + 1, pen, keys: k, path: cur.path.concat(walk) });
                }
            }
            if (!found) return { error: 'No way there within your moves: walls, a door without a key, or a monster in the way.' };
            // tapped a tile of a boss square other than the one you came in on: walk there for free
            return { cells: found.path.concat(walkInside(found.at, to)), steps: found.steps };
        }

        // Moves between two tiles one step apart: free inside the same boss square
        const stepCost = (a, b) => (key(...square(a[0], a[1])) === key(...square(b[0], b[1])) ? 0 : 1);

        return {
            data: T, start, exit, cols, rows,
            terrain, isShadow, itemAt, livingMonsterAt, threatened, threatenedSquare, doorClosed, route,
            square, squareCells, stepCost,
            monsters: T.monsters,
            journalLine: (type) => T.journal.indexOf(type),
            // the journal line a monster's kill counts on (its own line if the quest has one per monster type)
            journalLineOf: (i) => {
                const m = T.monsters[i];
                return m.line !== undefined ? m.line : T.journal.indexOf(m.boss ? 'boss' : 'monster');
            },
            key,
        };
    }

    window.Engine = { forQuest };
})();
