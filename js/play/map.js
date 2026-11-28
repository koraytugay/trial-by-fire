// Play page, part 3 of 3: drawing the map and the sheet, map taps, keyboard, and start-up.
'use strict';

// ---------- Map drawing ----------
const map = $('map');
const svg = $('ink');
const img = $('map-img');
// its size is known from the data: the page keeps the map's place before the picture has loaded (no jump)
img.width = W;
img.height = H;
Art.show(img, SH ? SH.image : 'quests/' + quest.n + '.webp'); // decrypted in the browser (js/art.js)
svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

let tool = 'path'; // drawing tool of pen & paper quests
let drawing = null; // in-progress pen stroke
let hover = null;

// Middle of a tile on screen
function center(c, r) {
    return [G.x0 + (c + 0.5) * G.cw, G.y0 + (r + 0.5) * G.ch];
}
const sameSquare = (a, b) => (E ? E.stepCost(a, b) === 0 : a[0] === b[0] && a[1] === b[1]);

function node(tag, attrs, parent) {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    (parent || svg).appendChild(e);
    return e;
}
function crossPath(cx, cy, s) {
    return 'M' + (cx - s) + ' ' + (cy - s) + 'L' + (cx + s) + ' ' + (cy + s) + 'M' + (cx + s) + ' ' + (cy - s) + 'L' + (cx - s) + ' ' + (cy + s);
}

// The character walking along the route just tapped: { cells, t0, per } while it moves
let anim = null;
function animPoint() {
    if (!anim) return null;
    const t = (performance.now() - anim.t0) / anim.per;
    if (t >= anim.cells.length - 1) return null;
    const i = Math.floor(t), f = t - i;
    const a = center(...anim.cells[i]), b = center(...anim.cells[i + 1]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
let animFrame = 0;
function stopAnim() { cancelAnimationFrame(animFrame); anim = null; }
function animate(cells) {
    stopAnim(); // one walk at a time
    if (cells.length < 2) return;
    anim = { cells, t0: performance.now(), per: Math.min(90, 600 / (cells.length - 1)) };
    // damage from this walk (a fight at the end) shows when the character gets there
    const arrive = anim.t0 + anim.per * (cells.length - 1);
    // pickups show as the character passes their tile
    for (const p of pops) if (anim.t0 - p.t0 < 50) p.t0 = p.step !== undefined ? anim.t0 + anim.per * p.step : arrive;
    const step = () => {
        renderInk();
        if (animPoint()) animFrame = requestAnimationFrame(step);
        else { anim = null; renderInk(); }
    };
    animFrame = requestAnimationFrame(step);
}

// The tiles you can walk to with the moves left this round (no Stamina bought). Worked out once per
// game state: hovering redraws often, and only a change of the run changes the answer.
let reachCache = { id: null, free: [] };
// { free: the tiles within your moves this round (no Stamina) }
function reachAreas() {
    const none = { free: [] };
    if (!E || !run.cls || isOver() || run.resting || run.penUp || targeting || run.torchPending) return none;
    const from = here(run);
    if (!from || E.livingMonsterAt(run, from[0], from[1]) >= 0) return none;
    const id = JSON.stringify(run);
    if (reachCache.id === id) return reachCache;
    const left = Math.max(0, moveLimit() - movedThisRound());
    const free = [];
    if (left > 0) {
        for (const [k, v] of E.route(run, from, null, left).reach) if (!(v.st > 0)) free.push(k.split(',').map(Number));
    }
    reachCache = { id, free };
    return reachCache;
}

// ---------- Drawing the map (the SVG layer over the sheet) ----------
// Everything is redrawn from the run on each change, in layers: tracker, light and tints, the route,
// the hover preview, the floating labels (last, so they are on top).
const POP_MS = 1600; // how long a floating label lives (its CSS animation is 1.5 s)
let unit = 1;        // a tile's smaller side: the scale of dots, lines and labels

// one tile as a rectangle with a class
function tileRect(c, r, cls) {
    return node('rect', { x: G.x0 + c * G.cw, y: G.y0 + r * G.ch, width: G.cw, height: G.ch, class: cls });
}
// the box around some tiles (a 2x2 boss): first/last column and row, and its centre in image pixels
function cellsBox(cells) {
    const xs = cells.map(([c]) => c), ys = cells.map(([, r]) => r);
    const c0 = Math.min(...xs), c1 = Math.max(...xs) + 1, r0 = Math.min(...ys), r1 = Math.max(...ys) + 1;
    return { c0, c1, r0, r1, cx: G.x0 + (c0 + c1) / 2 * G.cw, cy: G.y0 + (r0 + r1) / 2 * G.ch };
}

function renderInk() {
    svg.replaceChildren();
    unit = Math.min(G.cw, G.ch);
    // the walk to the hovered tile (not while a scroll waits for its target: a teleport or a kill is not a walk)
    const hoverPlan = E && hover && !anim && !isOver() && run.cls && tool === 'path' && !run.penUp && !targeting && !startSwap(hover) ? planRoute(hover) : null;

    drawTracker();
    if (E) {
        drawLight(hoverPlan);
        drawTileTints();
        // the start tile(s) you can still choose
        if (run.cls) for (const s of E.starts) if (startSwap(s)) tileRect(s[0], s[1], 'tbf-target-ok');
    }
    drawStrokes();

    // hovering a tile: the walk there (moves bought with Stamina) and, on a monster, the fight;
    // the sheet shows what it all costs (green: you survive, red: it kills you)
    const walkSt = hoverPlan && hoverPlan.cells ? (hoverPlan.bought || 0) + (hoverPlan.stamina || 0) : 0;
    const walkHp = hoverPlan && hoverPlan.cells ? hoverPlan.health || 0 : 0;
    const hoverMonster = E && hover && !isOver() && run.cls && tool === 'path' && !targeting ? E.livingMonsterAt(run, hover[0], hover[1]) : -1;
    const hoverFight = hoverMonster >= 0 ? fightPlan(E.monsters[hoverMonster].hp, run.stamina - walkSt, run.health - walkHp) : null;
    // the walk's moves inside your Speed (the ones beyond it are bought with Stamina, already in walkSt)
    const walkMv = hoverPlan && hoverPlan.cells ? Math.max(0, (hoverPlan.steps || 0) - (hoverPlan.bought || 0)) : 0;
    const cost = hoverFight || walkSt || walkHp || walkMv
        ? { mv: walkMv, str: hoverFight ? hoverFight.str : 0, st: walkSt + (hoverFight ? hoverFight.st : 0), damage: walkHp + (hoverFight ? hoverFight.damage : 0) }
        : null;
    if (SH && run.cls) renderSheetMarks(cost);

    drawScrollTargets();
    drawYou(hoverPlan);
    if (drawing) node('polyline', { points: drawing.pts.map((p) => p.join(',')).join(' '), class: 'tbf-ink-pen', 'stroke-width': unit * 0.06 });
    // read-only (quest over, saved, or viewed from History): normal pointer, no highlight
    map.dataset.tool = isOver() ? '' : tool;
    if (hover && !isOver() && (tool === 'path' || tool === 'cross')) drawHover(hoverPlan, hoverMonster, hoverFight);
    drawPops();
}

// Round tracker: cross the rounds that have started (round 1 starts when you pick a class),
// and a Torch symbol a rule took away (#335) the other way
function drawTracker() {
    rounds.forEach((rd, i) => {
        const x0 = rd[1] * W, y0 = rd[2] * H, x1 = rd[3] * W, y1 = rd[4] * H;
        if (run.cls && i <= run.round) {
            node('path', { d: 'M' + (x0 + 6) + ' ' + (y1 - 6) + 'L' + (x1 - 6) + ' ' + (y0 + 6), class: 'tbf-round-done', 'stroke-width': 4 });
        }
        if ((run.noTorch || []).includes(i)) {
            node('path', { d: 'M' + (x0 + 6) + ' ' + (y0 + 6) + 'L' + (x1 - 6) + ' ' + (y1 - 6), class: 'tbf-ink-cross', 'stroke-width': 4 });
        }
    });
}

// Light around you: the tiles you can still reach this round without Stamina stay bright, the rest of
// the map is shaded (one path: the whole grid with the lit tiles cut out), with a thin line around the
// lit area. With no moves left only your own tile is lit; not while a scroll waits for a target (those
// are highlighted). Tiles you reach only with Stamina stay shaded, except along a hovered walk there.
function drawLight(hoverPlan) {
    if (!(run.cls && here(run) && !run.penUp && !isOver() && !targeting)) return;
    const free = reachAreas().free;
    const walkLit = hoverPlan && hoverPlan.cells && hoverPlan.bought ? hoverPlan.cells.filter(([c, r]) => !free.some(([x, y]) => x === c && y === r)) : [];
    const litCells = free.concat([here(run)], walkLit);
    const cut = (list) => list.map(([c, r]) => 'M' + (G.x0 + c * G.cw) + ' ' + (G.y0 + r * G.ch) + 'h' + G.cw + 'v' + G.ch + 'h' + (-G.cw) + 'Z').join('');
    const all = 'M' + G.x0 + ' ' + G.y0 + 'H' + G.x1 + 'V' + G.y1 + 'H' + G.x0 + 'Z';
    node('path', { d: all + cut(litCells), class: 'tbf-dim', 'fill-rule': 'evenodd' });
    // the line: a tile edge where a lit tile meets a shaded one
    const lit = new Set(litCells.map(([c, r]) => c + ',' + r));
    let edge = '';
    for (const k of lit) {
        const [c, r] = k.split(',').map(Number);
        const x0 = G.x0 + c * G.cw, y0 = G.y0 + r * G.ch, x1 = x0 + G.cw, y1 = y0 + G.ch;
        if (!lit.has(c + ',' + (r - 1))) edge += 'M' + x0 + ' ' + y0 + 'H' + x1;
        if (!lit.has(c + ',' + (r + 1))) edge += 'M' + x0 + ' ' + y1 + 'H' + x1;
        if (!lit.has((c - 1) + ',' + r)) edge += 'M' + x0 + ' ' + y0 + 'V' + y1;
        if (!lit.has((c + 1) + ',' + r)) edge += 'M' + x1 + ' ' + y0 + 'V' + y1;
    }
    node('path', { d: edge, class: 'tbf-lit-edge' });
}

// Threat, collected / opened tiles, defeated monsters, and tiles a special rule changed
function drawTileTints() {
    for (let r = 0; r < E.rows; r++) {
        for (let c = 0; c < E.cols; c++) if (E.terrainOf(run, c, r) !== '#' && E.threatened(run, c, r)) tileRect(c, r, 'tbf-threat');
    }
    for (const k of run.taken.concat(run.opened)) tileRect(...k.split(',').map(Number), 'tbf-done');
    // defeated monsters: faded out and crossed out in red
    for (const i of run.killed) {
        const cells = E.cellsOf(run, i);
        for (const [c, r] of cells) tileRect(c, r, 'tbf-dead');
        const b = cellsBox(cells);
        const t = node('text', { x: b.cx, y: b.cy, class: 'tbf-tomb', 'font-size': unit * (cells.length > 1 ? 0.7 : 0.45), 'text-anchor': 'middle', 'dominant-baseline': 'central' });
        t.textContent = '❌';
    }
    // walls, spikes, light a rule made (run.over), and the rule's own marks
    const overCls = { '#': 'tbf-rule-wall', '^': 'tbf-rule-spikes' };
    for (const [k, t] of Object.entries(run.over || {})) if (overCls[t]) tileRect(...k.split(',').map(Number), overCls[t]);
    if (RULE.draw) RULE.draw(run, {
        cells: (list, cls) => { for (const [c, r] of list) tileRect(c, r, cls); },
        box: (list, cls) => {
            const b = cellsBox(list);
            node('rect', { x: G.x0 + b.c0 * G.cw, y: G.y0 + b.r0 * G.ch, width: (b.c1 - b.c0) * G.cw, height: (b.r1 - b.r0) * G.ch, rx: 6, class: cls, 'stroke-width': unit * 0.1 });
        },
    });
}

// The route walked so far (and pen & paper marks). A stretch walked again is drawn as a new line beside
// the earlier ones, like with a pen: count how often each tile-to-tile edge was walked and shift every
// repeat sideways. The first run.moveBase moves belong to ended rounds (drawn thinner).
function drawStrokes() {
    let walked = 0;
    const edgeUses = {};
    const over = isOver(); // a finished quest is all past, a little bolder so the whole route reads well
    run.strokes.forEach((s, i) => {
        let e;
        if (s.t === 'path') {
            e = node('g', {});
            const p0 = center(...s.cells[0]);
            e.appendChild(node('circle', { cx: p0[0], cy: p0[1], r: unit * 0.1, class: 'tbf-ink-dot' }));
            // 1) every piece of the line, shifted sideways when that stretch was walked before
            const segs = [];
            for (let j = 1; j < s.cells.length; j++) {
                const a = s.cells[j - 1], b = s.cells[j];
                walked += E ? E.stepCost(a, b) : 1;
                const past = walked <= run.moveBase || over;
                // the same side for both directions: measure against the edge in a fixed order
                const [lo, hi] = (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) ? [a, b] : [b, a];
                const id = lo + '|' + hi;
                const n = edgeUses[id] = (edgeUses[id] || 0) + 1;
                const shift = n === 1 ? 0 : (n % 2 === 0 ? 1 : -1) * Math.floor(n / 2) * unit * 0.2;
                const P = center(...lo), Q = center(...hi);
                const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
                const ox = -(Q[1] - P[1]) / len * shift, oy = (Q[0] - P[0]) / len * shift;
                const A = center(...a), B = center(...b);
                const ab = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
                segs.push({ s: [A[0] + ox, A[1] + oy], e: [B[0] + ox, B[1] + oy], off: [ox, oy], dir: [(B[0] - A[0]) / ab, (B[1] - A[1]) / ab], past });
            }
            // 2) at a right-angle turn the two shifted pieces meet in one corner: the turn point moved by both shifts
            for (let j = 1; j < segs.length; j++) {
                const p = segs[j - 1], q = segs[j];
                if (Math.abs(p.dir[0] * q.dir[0] + p.dir[1] * q.dir[1]) < 0.01) {
                    const corner = [p.e[0] + q.off[0], p.e[1] + q.off[1]];
                    p.e = corner;
                    q.s = corner.slice();
                }
            }
            // 3) draw; where a piece does not start where the last one ended, join them
            const width = (past) => unit * (over ? 0.08 : past ? 0.06 : 0.10);
            segs.forEach((g, j) => {
                const cls = g.past ? (over ? 'tbf-ink-locked tbf-ink-done' : 'tbf-ink-locked') : 'tbf-ink-path';
                const prev = segs[j - 1];
                if (prev && Math.hypot(prev.e[0] - g.s[0], prev.e[1] - g.s[1]) > 0.5) {
                    e.appendChild(node('line', { x1: prev.e[0], y1: prev.e[1], x2: g.s[0], y2: g.s[1], class: cls, 'stroke-width': width(g.past) }));
                }
                e.appendChild(node('line', { x1: g.s[0], y1: g.s[1], x2: g.e[0], y2: g.e[1], class: cls, 'stroke-width': width(g.past) }));
            });
        } else if (s.t === 'stop') {
            const [cx, cy] = center(s.cell[0], s.cell[1]);
            e = node('path', { d: crossPath(cx, cy, unit * 0.09), class: 'tbf-ink-stop', 'stroke-width': unit * 0.05 });
        } else if (s.t === 'x') {
            const [cx, cy] = center(s.cell[0], s.cell[1]);
            e = node('path', { d: crossPath(cx, cy, unit * 0.4), class: 'tbf-ink-cross', 'stroke-width': unit * 0.08 });
        } else if (s.t === 'pen') {
            e = node('polyline', { points: s.pts.map((p) => p.join(',')).join(' '), class: 'tbf-ink-pen', 'stroke-width': unit * 0.06 });
        }
        if (e) { e.classList.add('tbf-stroke'); e.dataset.i = i; }
    });
}

// The tiles a scroll waiting for its target may be used on
function drawScrollTargets() {
    if (targeting === 'kill') {
        for (const i of killable()) for (const [c, r] of E.cellsOf(run, i)) tileRect(c, r, 'tbf-target-ok');
    } else if (targeting === 'teleport') {
        for (const k of visitedCells()) {
            const cell = k.split(',').map(Number);
            if (RULE.teleportTo && RULE.teleportTo(run, cell)) continue; // the rule allows only some tiles (#138)
            tileRect(...cell, 'tbf-target-ok');
        }
    }
}

// You: your dot (on its way while walking; faded while you hover a walk); once the quest is over,
// the last square gets the same cross as every stop
const DOT = 0.22; // the dot's radius, as a share of a tile
function drawYou(hoverPlan) {
    const lp = lastPath(run);
    if (!lp) return;
    const [cx, cy] = animPoint() || center(...lp.cells[lp.cells.length - 1]);
    if (isOver()) {
        node('path', { d: crossPath(cx, cy, unit * 0.09), class: 'tbf-ink-stop', 'stroke-width': unit * 0.05 });
        return;
    }
    const leaving = hoverPlan && hoverPlan.cells && hoverPlan.cells.length;
    node('circle', { cx, cy, r: unit * DOT, class: 'tbf-here' + (leaving ? ' tbf-here--leaving' : ''), 'stroke-width': unit * 0.07 });
}

// The hovered tile: the route there (the moves you have in blue, the ones bought with Stamina in red)
// ending in your dot, the tile's tint, and on a monster what the fight would do, floating above it
function drawHover(plan, monster, fight) {
    let bad = false;
    if (plan && plan.cells) {
        const free = Math.max(0, moveLimit() - movedThisRound());
        const cells = [here(run)].concat(plan.cells);
        let n = 0, split = cells.length - 1;
        for (let i = 1; i < cells.length; i++) {
            n += E.stepCost(cells[i - 1], cells[i]);
            if (n > free) { split = i - 1; break; }
        }
        const line = (list, cls) => { if (list.length > 1) node('polyline', { points: list.map(([c, r]) => center(c, r).join(',')).join(' '), class: cls, 'stroke-width': unit * 0.08 }); };
        line(cells.slice(0, split + 1), 'tbf-preview');
        line(cells.slice(split), 'tbf-preview tbf-preview--buy');
        const [ex, ey] = center(...cells[cells.length - 1]);
        node('circle', { cx: ex, cy: ey, r: unit * DOT, class: 'tbf-aim' + (plan.bought ? ' tbf-aim--buy' : ''), 'stroke-width': unit * 0.07 });
        // walking further on Stamina: how much of it would be left, shown by your character (a monster's own label shows the fight instead)
        const paid = (plan.bought || 0) + (plan.stamina || 0);
        if (paid > 0 && !fight) {
            const g = label(0, 0, '⚡ ' + Math.max(0, run.stamina - paid), 'tbf-pop tbf-pop--still', LABEL * unit);
            placeBeside(g, cellsBox([here(run)]), plan.cells[0]); // by your character, on the side away from where the route leaves
        }
    } else if (plan && plan.error) bad = true;
    // a monster: green if you survive, red if it kills you; a walk paid with Stamina: no tint, just its route
    const tint = fight ? (fight.dies ? 'tbf-fight-lose' : fight.hp > fight.str ? 'tbf-fight-hard' : 'tbf-fight-win') : bad ? 'tbf-hover tbf-hover--bad' : plan && plan.bought ? null : 'tbf-hover';
    const cells = fight ? E.cellsOf(run, monster) : E ? E.squareCells(hover[0], hover[1]) : [hover];
    if (tint) for (const [c, r] of cells) tileRect(c, r, tint);
    if (fight) {
        // green, or red when it costs Health; on the side opposite to where you come from, off your route
        const easy = fight.hp <= fight.str; // Strength alone is enough: show your Strength row and what it would use
        const g = easy ? muscleRow(monster, fight)
            : label(0, 0, fightLabels(monster, fight, true), 'tbf-pop tbf-pop--still', LABEL * unit);
        placeBeside(g, cellsBox(cells), approachFrom(plan, cells));
    }
}

// Hovering a monster your Strength alone beats: a row of your Strength, the points this fight would use marked,
// the ones still free plain, and the ones already used up this round faded (like the fight window)
function muscleRow(mi, f) {
    const total = Math.max(effStrength(), strengthLeft()), free = strengthLeft();
    const s = LABEL * unit * 1.5, gap = s * 0.12, pad = s * 0.2;
    const g = node('g', { class: 'tbf-pop tbf-pop--still' });
    const w = total * s + (total - 1) * gap;
    node('rect', { x: -pad, y: -pad, width: w + 2 * pad, height: s + 2 * pad, rx: s * 0.3, class: 'tbf-pop__box' }, g);
    for (let i = 0; i < total; i++) {
        const sq = node('g', { class: 'tbf-msq' + (i < f.str ? ' tbf-msq--use' : i < free ? '' : ' tbf-msq--gone'), transform: 'translate(' + i * (s + gap) + ' 0)' }, g);
        node('rect', { x: 0, y: 0, width: s, height: s, rx: s * 0.2 }, sq);
        const t = node('text', { x: s / 2, y: s / 2, 'font-size': s * 0.62, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, sq);
        t.textContent = '💪';
    }
    if (RULE.immortal && RULE.immortal(run, mi)) {
        const t = node('text', { x: w + gap * 2, y: s / 2, 'font-size': s * 0.62, 'dominant-baseline': 'central' }, g);
        t.textContent = '↺';
        g.firstChild.setAttribute('width', w + 2 * pad + s * 0.7);
    }
    return g;
}

// The tile you step onto the monster from (the route's tile before it, or where you stand)
function approachFrom(plan, cells) {
    const inIt = ([c, r]) => cells.some(([x, y]) => x === c && y === r);
    const path = [here(run)].concat(plan && plan.cells ? plan.cells : []);
    const k = path.findIndex(inIt);
    return k > 0 ? path[k - 1] : here(run);
}
// Put a label next to a box of tiles, on the side away from `from` (coming from above: below it, …),
// kept inside the map
function placeBeside(g, b, from) {
    const bb = g.getBBox(), gap = unit * 0.15;
    const dx = from ? from[0] - (b.c0 + b.c1 - 1) / 2 : 0, dy = from ? from[1] - (b.r0 + b.r1 - 1) / 2 : 1;
    // the four sides of the tile(s): where the label's top-left corner goes, and whether it fits on the map there
    const sides = {
        right: { x: G.x0 + b.c1 * G.cw + gap, y: b.cy - bb.height / 2, fits: (x) => x + bb.width <= G.x1 },
        left: { x: G.x0 + b.c0 * G.cw - gap - bb.width, y: b.cy - bb.height / 2, fits: (x) => x >= G.x0 },
        below: { x: b.cx - bb.width / 2, y: G.y0 + b.r1 * G.ch + gap, fits: (x, y) => y + bb.height <= G.y1 },
        above: { x: b.cx - bb.width / 2, y: G.y0 + b.r0 * G.ch - gap - bb.height, fits: (x, y) => y >= G.y0 },
    };
    // the side away from where you come from first; if it is cut off by the map's edge (it would cover the
    // monster), the sides next to it, then the one you come from
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const away = horizontal ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'below' : 'above');
    const opposite = { right: 'left', left: 'right', below: 'above', above: 'below' }[away];
    const next = horizontal ? ['below', 'above'] : ['right', 'left'];
    const side = [away, ...next, opposite].find((s) => sides[s].fits(sides[s].x, sides[s].y)) || away;
    let { x, y } = sides[side];
    x = Math.max(G.x0, Math.min(G.x1 - bb.width, x));
    y = Math.max(G.y0, Math.min(G.y1 - bb.height, y));
    g.setAttribute('transform', 'translate(' + (x - bb.x) + ' ' + (y - bb.y) + ')');
}

// What changed ("−1 ❤️", "+1 🍞", a fight) rises from its tile and fades (the CSS animation runs on, even when redrawn)
function drawPops() {
    pops = pops.filter((p) => performance.now() - p.t0 < POP_MS);
    for (const p of pops) {
        const [px, py] = center(...p.cell);
        const g = label(px, py - unit * 0.3, p.text, 'tbf-pop' + (p.gain ? ' tbf-pop--gain' : ''), LABEL * unit);
        g.style.animationDelay = (p.t0 - performance.now()) + 'ms';
    }
}

const LABEL = 0.5; // text size of the floating labels (hover preview and rising pops alike), as a share of a tile
// A floating label on the map: the text on a solid rounded box, so it reads on any tile
// (pad: room around the text, as a share of its size; centre: y is the middle of the text, not its baseline)
function label(x, y, text, cls, size, pad, centre) {
    const g = node('g', { class: cls });
    const t = node('text', { x, y, 'font-size': size, 'text-anchor': 'middle' }, g);
    if (centre) t.setAttribute('dominant-baseline', 'central');
    // text, or parts with their own colour: [[text, class], …]
    if (Array.isArray(text)) {
        text.forEach(([str, c], i) => { const sp = node('tspan', { class: c || '' }, t); sp.textContent = (i ? '  ' : '') + str; });
    } else t.textContent = text;
    const b = t.getBBox(), px = size * (pad === undefined ? 0.35 : pad), py = px;
    const box = node('rect', { x: b.x - px, y: b.y - py, width: b.width + 2 * px, height: b.height + 2 * py, rx: size * 0.35, class: 'tbf-pop__box' }, g);
    g.insertBefore(box, t);
    return g;
}

// Labels for a fight against monster `mi`. Hovering a monster (preview): "💪" when your Strength alone kills it,
// "💪 3/5" (your Strength over its HP) when it does not, 💀 when even the best
// choice kills you, ↺ when it cannot die here. When you fight it (rising pops): what it cost, "−2 ⚡ −1 ❤️".
function fightLabels(mi, f, preview) {
    const out = [];
    if (preview) {
        if (f.hp > f.str) out.push(['💪 ' + f.str + '/' + f.hp, 'tbf-pop__bad']);
        else out.push(['💪', 'tbf-pop__good']);
    } else {
        if (f.st) out.push(['−' + f.st + ' ⚡', 'tbf-pop__bad']);
        if (f.damage) out.push(['−' + f.damage + ' ❤️', 'tbf-pop__bad']);
    }
    if (f.dies) out.push(['💀', 'tbf-pop__bad']);
    else if (RULE.immortal && RULE.immortal(run, mi)) out.push(['↺', '']);
    return out;
}

// The bottom of the paper sheet, filled in like with a pen
function renderSheetMarks(preview) {
    const M = SH.marks, T = SH.text;
    const R = (f) => ({ x: f[0] * W, y: f[1] * H, w: (f[2] - f[0]) * W, h: (f[3] - f[1]) * H });
    const cross = (f, cls) => {
        const b = R(f), p = Math.min(b.w, b.h) * 0.18;
        node('path', { d: 'M' + (b.x + p) + ' ' + (b.y + p) + 'L' + (b.x + b.w - p) + ' ' + (b.y + b.h - p) + 'M' + (b.x + b.w - p) + ' ' + (b.y + p) + 'L' + (b.x + p) + ' ' + (b.y + b.h - p),
            class: cls || 'tbf-mark-cross', 'stroke-width': Math.max(3, b.w * 0.1) });
    };
    const text = (pt, str, anchor, lift) => {
        const t = node('text', { x: pt[0] * W, y: pt[1] * H - (lift || 0), class: 'tbf-mark-text', 'font-size': T.size * H * 1.3, 'text-anchor': anchor || 'middle' });
        t.textContent = str;
    };
    text(T.cls, TBF.CLASSES[run.cls].name, 'start');
    // Speed and Strength show this round: the points you have this round are coloured in
    // (Stamina bought for extra moves or put into a fight adds boxes), and the ones used are
    // crossed out. Both start fresh every round.
    const over = isOver();
    const round = {
        // resting: the round's moves are used up (all crossed)
        speed: run.resting && !over ? { have: effSpeed(), used: effSpeed() } : { have: moveLimit(), used: over ? 0 : movedThisRound() },
        strength: { have: effStrength() + (run.fightSt || 0), used: over ? 0 : (run.strUsed || 0) + (run.fightSt || 0) },
    };
    // Health and Stamina: points you have are coloured in, points lost or spent are crossed out
    for (const k of ['speed', 'strength', 'health', 'stamina']) {
        const shapes = M[k];
        const rk = round[k];
        const have = Math.min(rk ? rk.have : run[k], shapes.length);
        const peak = rk ? 0 : Math.min(Math.max(run.peak && run.peak[k] || 0, run[k]), shapes.length);
        const usedNow = rk ? Math.min(rk.used, have) : 0;
        shapes.forEach((f, i) => {
            if (i < have) {
                const b = R(f);
                if (k === 'health') node('circle', { cx: b.x + b.w / 2, cy: b.y + b.h / 2, r: b.w * 0.38, class: 'tbf-mark-fill' });
                else if (k === 'stamina') node('path', { d: 'M' + (b.x + b.w / 2) + ' ' + (b.y + b.h * 0.12) + 'L' + (b.x + b.w * 0.88) + ' ' + (b.y + b.h / 2) + 'L' + (b.x + b.w / 2) + ' ' + (b.y + b.h * 0.88) + 'L' + (b.x + b.w * 0.12) + ' ' + (b.y + b.h / 2) + 'Z', class: 'tbf-mark-fill' });
                else node('rect', { x: b.x + b.w * 0.15, y: b.y + b.h * 0.15, width: b.w * 0.7, height: b.h * 0.7, class: 'tbf-mark-fill' });
                if (i < usedNow) cross(f);
            } else if (i < peak) cross(f);
        });
        // fight preview: the boxes it would use, the Health it would cost
        if (preview) {
            let from = 0, n = 0, cls = 'tbf-cost';
            if (k === 'speed') { from = usedNow; n = preview.mv; }
            if (k === 'strength') { from = usedNow; n = preview.str; }
            if (k === 'stamina') { from = run.stamina - preview.st; n = preview.st; }
            if (k === 'health') { from = run.health - preview.damage; n = preview.damage; cls = 'tbf-cost tbf-cost--loss'; }
            for (let i = Math.max(0, from); i < Math.min(shapes.length, from + n); i++) {
                const b = R(shapes[i]);
                node('rect', { x: b.x - 2, y: b.y - 2, width: b.w + 4, height: b.h + 4, rx: 4, class: cls, 'stroke-width': Math.max(3, b.w * 0.12) });
            }
        }
    }
    // Inventory: items you have get a square around them, items you used are crossed out
    const used = run.used || {};
    for (const it of ['food', 'torch', 'scroll', 'key']) {
        const boxes = M.items[it];
        const u = Math.min(used[it] || 0, boxes.length);
        const h = Math.min(run[it], boxes.length - u);
        boxes.forEach((f, i) => {
            const b = R(f);
            if (i < u) cross(f);
            else if (i < u + h) node('rect', { x: b.x + 2, y: b.y + 2, width: b.w - 4, height: b.h - 4, rx: 4, class: 'tbf-mark-box', 'stroke-width': Math.max(3, b.w * 0.07) });
        });
    }
    // Health just went down: flash the Health circles red for a moment
    const since = performance.now() - healthFlash;
    if (healthFlash && since < 1500) {
        const hs = M.health.map(R);
        const x0 = Math.min(...hs.map((b) => b.x)), x1 = Math.max(...hs.map((b) => b.x + b.w));
        const y0 = Math.min(...hs.map((b) => b.y)), y1 = Math.max(...hs.map((b) => b.y + b.h));
        const f = node('rect', { x: x0 - 6, y: y0 - 6, width: x1 - x0 + 12, height: y1 - y0 + 12, rx: 8, class: 'tbf-flash' });
        f.style.animationDelay = -Math.round(since) + 'ms';
    }

    // Journal and total score, written on the lines
    T.journal.forEach((j, i) => {
        // written a little above the line, like with a pen
        text(j.count, String(run.journal[i] || 0), 'middle', H * 0.004);
        text(j.points, String((run.journal[i] || 0) * quest.journal[i]), 'middle', H * 0.004);
    });
    // only an escape scores: the total stays 0 until you are out (and after dying or running out of rounds)
    const end = outcome(run);
    text(T.total, String(end === 'escaped' ? questScore(run).total : 0), 'middle', H * 0.004);
}

function toImage(e) {
    const rect = svg.getBoundingClientRect();
    return [(e.clientX - rect.left) * W / rect.width, (e.clientY - rect.top) * H / rect.height];
}
function cellAt([x, y]) {
    const c = Math.floor((x - G.x0) / G.cw), r = Math.floor((y - G.y0) / G.ch);
    if (c < 0 || r < 0 || c >= quest.cols || r >= quest.rows) return null;
    return [c, r];
}
function prefillFight(cell) {
    const hp = hpAt(cell[0], cell[1]);
    if (hp !== null) fight.hp = hp;
}

// Move with the map rules: legal route, doors, pickups, exit
function planRoute(target) {
    const from = here(run);
    if (!from || outcome(run)) return null;
    if (E.livingMonsterAt(run, from[0], from[1]) >= 0) return { error: 'Fight the monster on your tile first.' };
    const left = moveLimit() - movedThisRound();
    const to = target;
    if (to[0] === from[0] && to[1] === from[1]) return null;
    if (sameSquare(from, to)) return { cells: E.route(run, from, to, 0).cells || [] }; // free move inside a boss square
    if (run.resting) return { error: 'You are resting this round. Press End round.' };
    // moves beyond your Speed are bought with Stamina, 1 each (not in quests where Stamina is only for fighting)
    const canBuy = RULE.noMoveStamina ? 0 : run.stamina;
    if (left + canBuy <= 0) return { error: 'No moves left this round.', out: true };
    let plan = E.route(run, from, to, Math.max(0, left) + canBuy);
    if (plan.cells) {
        plan.bought = Math.max(0, plan.steps - Math.max(0, left));
        // the bought moves and what the rule charges on the way share the same Stamina
        if (plan.bought + (plan.stamina || 0) > run.stamina) plan = { error: 'Not enough Stamina to walk there.', out: true };
    }
    if (plan.error && !plan.out) {
        // explain "too far" with the real walking distance when there is a longer way
        const far = E.route(run, from, to, 99);
        if (far.cells) return { error: 'That is ' + far.steps + ' moves away, you have ' + Math.max(0, left) + ' left' + (canBuy ? ' and ' + run.stamina + ' Stamina' : '') + '.', out: true };
    }
    return plan;
}
// Quests with two start tiles (#116): before your first move, tapping the other start tile starts you there, free
function startSwap(cell) {
    if (!E || E.starts.length < 2 || !run.cls || run.round !== 0 || isOver()) return false;
    const p = lastPath(run);
    if (!p || run.strokes.length !== 1 || p.cells.length !== 1) return false;
    const same = (a, b) => a[0] === b[0] && a[1] === b[1];
    return E.starts.some((s) => same(s, cell)) && !same(p.cells[0], cell);
}
function walk(target) {
    dbg('tap', { target, from: here(run), itemAtTarget: E.data.items[E.key(target[0], target[1])] || null, terrain: E.terrain(target[0], target[1]) });
    if (outcome(run)) { toast('The quest is over. Press Finish quest or Restart.'); return; }
    // tapping the monster you stand on reopens the fight
    const at = here(run);
    if (at && sameSquare(at, target) && E.livingMonsterAt(run, at[0], at[1]) >= 0) { engage(); return; }
    if (startSwap(target)) {
        mutate((r) => { r.strokes[0].cells = [target.slice()]; log(r, 'Starting on the other start tile.'); });
        return;
    }
    if (torchFirst()) return;
    const plan = planRoute(target);
    dbg('route', plan);
    if (!plan) return;
    if (plan.error) {
        toast(plan.error + (plan.out ? ' End the round.' : ''), 'danger');
        return;
    }
    if (!plan.cells || !plan.cells.length) return;
    const before = lastPath(run).cells.length; // to animate the tiles this walk adds
    mutate((r) => {
        const path = lastPath(r);
        if (plan.bought) { // moves beyond your Speed: bought with Stamina, 1 each
            spendStamina(r, plan.bought);
            r.extra = (r.extra || 0) + plan.bought;
            log(r, 'Spent ' + plan.bought + ' Stamina for ' + plan.bought + ' extra move' + (plan.bought > 1 ? 's' : '') + '.');
        }
        r.beaten = []; // a monster that cannot die is there again once you leave it
        for (let i = 0; i < plan.cells.length; i++) {
            const [c, rr] = plan.cells[i];
            const pay = (plan.pays && plan.pays[i]) || {};
            path.cells.push([c, rr]);
            const k = E.key(c, rr);
            if (E.doorClosed(r, c, rr)) {
                r.opened.push(k);
                if (!pay.door || pay.door === 'key') { useItem(r, 'key'); log(r, 'Opened a door with a Key.'); }
                else log(r, 'Forced a door open: −' + (pay.door === 'stamina' ? (RULE.door.stamina + ' Stamina') : (RULE.door.health + ' Health')) + '.');
            }
            // what the rule makes this step cost (doors, crossing your path, shadow, diagonals …)
            if (pay.st) spendStamina(r, pay.st);
            if (pay.hp) set(r, 'health', r.health - pay.hp);
            if (RULE.step) RULE.step(r, [c, rr]);
            const it = E.itemAt(r, c, rr);
            if (E.data.items[k]) dbg('walk over item', { at: [c, rr], item: E.data.items[k], available: it });
            if (it === 'chest') { // a chest is collected only by stopping on it (when the round ends there)
                dbg('passed a chest', { at: [c, rr] });
            }
            else if (it && full(r, it)) {
                toast('Your ' + it + ' slots are full: the ' + it + ' stays on the map.');
            } else if (it) {
                r.taken.push(k);
                set(r, it, r[it] + 1);
                const item = TBF.ITEMS.find((x) => x.id === it);
                log(r, 'Picked up 1 ' + item.label + '.');
                // some journals count collected items (e.g. a food or key line)
                const line = E.journalLine(it);
                if (line >= 0) r.journal[line]++;
                pops.push({ cell: [c, rr], text: item.icon, gain: true, step: i + 1, t0: performance.now() });
            }
            if (E.terrain(c, rr) === 'E') {
                if (RULE.exit) RULE.exit(r);
                if (r.health <= 0 || r.lost) break;
                r.exit = true;
                log(r, 'Reached the exit!');
                break;
            }
        }
    });
    animate(lastPath(run).cells.slice(before - 1));
    const now = here(run);
    if (E.livingMonsterAt(run, now[0], now[1]) >= 0 && sameSquare(now, target)) {
        keepMessages = true; // show the pickups of this move together with the fight
        try { engage(); } finally { keepMessages = false; }
    }
}

svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (run.status === 'finished') return; // a saved quest is read-only
    const p = toImage(e);
    if (targeting) { const cell = cellAt(p); if (cell) applyTarget(cell); return; }
    if (tool === 'erase') {
        const t = e.target.closest('.tbf-stroke');
        if (t) mutate((r) => { r.strokes.splice(Number(t.dataset.i), 1); r.moveBase = Math.min(r.moveBase, steps(r.strokes)); });
        return;
    }
    if (tool === 'pen') {
        drawing = { t: 'pen', pts: [p.map(Math.round)] };
        svg.setPointerCapture(e.pointerId);
        renderInk();
        return;
    }
    const cell = cellAt(p);
    if (!cell) return;
    if (tool === 'path') {
        const lp = lastPath(run);
        if (!lp || run.penUp) {
            // Start of the quest, or a teleport: place the character, no move spent
            mutate((r) => { r.strokes.push({ t: 'path', cells: [cell] }); r.penUp = false; });
            return;
        }
        if (!run.cls) { toast('Choose a class first', 'danger'); return; }
        if (run.round >= rounds.length) { toast('The round tracker has run out', 'danger'); return; }
        if (E) { walk(cell); return; }
        const last = lp.cells[lp.cells.length - 1];
        const dist = Math.abs(last[0] - cell[0]) + Math.abs(last[1] - cell[1]);
        if (dist === 0) return;
        const left = Math.max(0, moveLimit() - movedThisRound());
        // moves beyond your Speed are bought with Stamina, 1 each
        const buy = Math.max(0, dist - left);
        if (buy > run.stamina) {
            toast('That is ' + dist + ' tiles away, you have ' + left + ' move' + (left === 1 ? '' : 's') + ' left and ' + run.stamina + ' Stamina. End the round.', 'danger');
            return;
        }
        // Walk there tile by tile: across first, then up/down (tap the corner first for the other way round)
        const steps = [];
        let [c, r] = last;
        while (c !== cell[0]) { c += Math.sign(cell[0] - c); steps.push([c, r]); }
        while (r !== cell[1]) { r += Math.sign(cell[1] - r); steps.push([c, r]); }
        mutate((rn) => {
            if (buy) { spendStamina(rn, buy); rn.extra = (rn.extra || 0) + buy; log(rn, 'Spent ' + buy + ' Stamina for ' + buy + ' extra move' + (buy > 1 ? 's' : '') + '.'); }
            lastPath(rn).cells.push(...steps);
        });
        prefillFight(cell);
    } else if (tool === 'cross') {
        mutate((r) => {
            const i = r.strokes.findIndex((s) => s.t === 'x' && s.cell[0] === cell[0] && s.cell[1] === cell[1]);
            if (i >= 0) r.strokes.splice(i, 1);
            else r.strokes.push({ t: 'x', cell });
        });
        prefillFight(cell);
    }
});
svg.addEventListener('pointermove', (e) => {
    const p = toImage(e);
    if (drawing) {
        const last = drawing.pts[drawing.pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 3) { drawing.pts.push(p.map(Math.round)); renderInk(); }
        return;
    }
    const c = e.pointerType === 'mouse' ? cellAt(p) : null;
    if (String(c) !== String(hover)) { hover = c; renderInk(); }
});
function endPen() {
    if (!drawing) return;
    const s = drawing;
    drawing = null;
    if (s.pts.length > 1) mutate((r) => { r.strokes.push(s); });
    else renderInk();
}
svg.addEventListener('pointerup', endPen);
svg.addEventListener('pointercancel', endPen);
svg.addEventListener('pointerleave', () => { if (hover) { hover = null; renderInk(); } });

// Drawing tools (pen & paper quests)
function setTool(t) {
    if (E) t = 'path';
    tool = t;
    map.dataset.tool = t;
    map.classList.toggle('tbf-erasing', t === 'erase');
    for (const b of $('tools').querySelectorAll('button')) {
        const on = b.dataset.tool === t;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
    }
    renderInk();
}
// Fit: on a large window the whole sheet fits the height under the header;
// on a small window it fits the width and the page scrolls.
const wide = matchMedia('(min-width: 1200px) and (min-height: 700px)');
let RAIL_W = 320;         // width of each side rail (as in css/app.css; narrower in the wide-map option)
const SLOT_RATIO = 0.707; // width / height of the widest sheet (102, 103, …)
const MAP_FILL = Store.getPref('mapFill', 0.8); // share of the free width the map takes (try Store.setPref('mapFill', 0.8) in the console, then reload)
const MAP_SIZE = 1;      // share of the height the sheet may use (all of it: the board already stops at the page padding)
// Map size: 5 steps (one button at the map's top right: click to cycle 1→5→1). Step 3 is the automatic size; 4 and 5 also narrow the side columns.
const SIZE_KEY = 'mapStep';
const SIZE_SCALE = [0.75, 0.875, 1, 1.2, 1.5];
let sizeStep = Math.min(5, Math.max(1, Number(Store.getPref(SIZE_KEY, 3)) || 3));
const SIZE_LABELS = ['Smallest', 'Small', 'Normal', 'Large', 'Largest'];
const sizeMenu = $('size-menu');
SIZE_LABELS.forEach((label, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tbf-menu__item';
    b.dataset.step = i + 1;
    b.textContent = label;
    b.addEventListener('click', () => { setSize(i + 1); sizeMenu.hidden = true; });
    sizeMenu.appendChild(b);
});
function applySize() {
    document.documentElement.classList.toggle('tbf-wide', sizeStep >= 4);
    sizeMenu.querySelectorAll('.tbf-menu__item').forEach(b => b.classList.toggle('is-current', Number(b.dataset.step) === sizeStep));
}
function setSize(n) {
    sizeStep = n;
    Store.setPref(SIZE_KEY, sizeStep);
    applySize();
    fitMap();
}
$('size-btn').addEventListener('click', (e) => { e.stopPropagation(); sizeMenu.hidden = !sizeMenu.hidden; });
document.addEventListener('click', (e) => { if (!sizeMenu.contains(e.target)) sizeMenu.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sizeMenu.hidden = true; });
applySize();
function fitMap() {
    RAIL_W = sizeStep >= 4 ? 250 : 320;
    const scroll = $('map-scroll');
    const board = $('board');
    if (wide.matches) {
        // The map gets a slot whose width depends only on the window, not on the quest, so the
        // two rails stay in the same place on every quest; each map is centred in the slot.
        const availH = board.getBoundingClientRect().height - 4;
        const play = getComputedStyle(document.querySelector('.tbf-play'));
        const rails = 2 * RAIL_W + 2 * parseFloat(play.columnGap) + parseFloat(play.paddingLeft) + parseFloat(play.paddingRight);
        const free = Math.max(320, Math.floor(window.innerWidth - rails));
        // automatic size: the width at which the whole sheet fits the height (never under 600px, never over MAP_FILL of the free width)
        const auto = Math.min(Math.floor(free * MAP_FILL), Math.max(600, Math.floor(availH * SLOT_RATIO)));
        const slot = Math.max(320, Math.min(free, Math.floor(auto * SIZE_SCALE[sizeStep - 1])));
        document.documentElement.style.setProperty('--tbf-slot', slot + 'px'); // also used by the top row
        // the map fills the slot (minus the scrollbar) and the sheet scrolls up and down inside the board
        board.style.width = '';
        scroll.style.width = slot + 'px';
        map.style.width = slot - 2 + 'px';
        scroll.style.flex = '0 1 auto'; // as tall as the sheet, up to the board: no empty space under a small map
    } else {
        board.style.width = '';
        scroll.style.width = '';
        scroll.style.flex = '';
        map.style.width = '100%';
    }
}
new ResizeObserver(fitMap).observe($('board'));
window.addEventListener('resize', fitMap);


// ---------- Right-click menu: End round, Use a scroll ▸ (its effects) ----------
const ctx = $('ctx-menu');
function closeMenu() { ctx.hidden = true; ctx.replaceChildren(); }
function menuItem(parent, label, hint, enabled, onPick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tbf-menu__item';
    b.setAttribute('role', 'menuitem');
    b.disabled = !enabled;
    b.innerHTML = '<span></span><span class="tbf-menu__hint"></span>';
    b.children[0].textContent = label;
    b.children[1].textContent = hint || '';
    if (onPick) b.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); onPick(); });
    parent.appendChild(b);
    return b;
}
function openMenu(x, y) {
    closeMenu();
    const canAct = run.cls && !isOver() && !VIEW;
    const endBtn = $('end-round');
    menuItem(ctx, 'End round', 'Space', canAct && !endBtn.disabled && !endBtn.hidden, () => endRound());
    // a menu item that opens its options beside it (Rest ▸, Use a scroll ▸)
    const subs = [];
    const submenu = (label, hint, options) => {
        const it = menuItem(ctx, label, hint + ' ▸', canAct && options.some((o) => o.enabled), null);
        const sub = document.createElement('div');
        sub.className = 'tbf-menu tbf-menu--sub';
        sub.hidden = true;
        for (const o of options) menuItem(sub, o.label, o.hint, o.enabled, o.pick);
        it.appendChild(sub);
        const show = () => { if (!it.disabled) { subs.forEach((x) => { x.sub.hidden = true; }); sub.hidden = false; } };
        it.addEventListener('mouseenter', show);
        it.addEventListener('click', (e) => { e.stopPropagation(); show(); });
        it.addEventListener('mouseleave', () => { sub.hidden = true; });
        subs.push({ it, sub });
    };
    // Rest ▸: the same three choices as the buttons on the right (only before you act in a round)
    const restBtn = (id) => !$(id).disabled;
    submenu('Rest', '', [
        { label: 'Rest', hint: '+2 ⚡', enabled: restBtn('rest'), pick: () => rest('rest') },
        { label: 'Rest & eat', hint: '+2 ⚡ +1 ❤️ −1 🍞', enabled: restBtn('rest-eat'), pick: () => rest('eat') },
        { label: 'Rest 2 rounds', hint: '+3 ⚡ +1 ❤️', enabled: restBtn('long-rest'), pick: () => rest('long') },
    ]);
    // Use a scroll ▸: its effects
    submenu('Use a scroll', String(run.scroll || 0), SCROLL_EFFECTS.map((fx) => ({ label: fx.name, hint: fx.gives, enabled: scrollUsable(fx.id), pick: () => useScroll(fx.id) })));
    // and a way out besides Escape or a click elsewhere
    menuItem(ctx, 'Close', 'Esc', true, () => {}).classList.add('tbf-menu__close');
    // at the mouse, kept inside the window
    ctx.hidden = false;
    ctx.style.left = Math.min(x, window.innerWidth - ctx.offsetWidth - 8) + 'px';
    ctx.style.top = Math.min(y, window.innerHeight - ctx.offsetHeight - 8) + 'px';
    // the options open to the left when there is no room on the right, and move up near the bottom
    const toLeft = ctx.getBoundingClientRect().right + 300 > window.innerWidth;
    for (const { it, sub } of subs) {
        sub.classList.toggle('tbf-menu--left', toLeft);
        sub.hidden = false;
        const below = it.getBoundingClientRect().top + sub.offsetHeight + 8 - window.innerHeight;
        sub.style.top = below > 0 ? 'calc(-1 * var(--kt-space-1) - 1px - ' + below + 'px)' : '';
        sub.hidden = true;
    }
}
svg.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!E || !run.cls || VIEW) return;
    openMenu(e.clientX, e.clientY);
});
document.addEventListener('pointerdown', (e) => { if (!ctx.hidden && !ctx.contains(e.target)) closeMenu(); });

$('tools').addEventListener('click', (e) => { const b = e.target.closest('button[data-tool]'); if (b) setTool(b.dataset.tool); });
$('pen-up').addEventListener('click', () => mutate((r) => { r.penUp = !r.penUp; }));

// a button clicked with the mouse lets go of the focus, so Space / Enter end the round again
// (and do not press that button a second time); keyboard users keep the focus where it is
document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0 && !b.closest('.kt-modal')) b.blur();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeMenu(); closeTorch(); if (targeting) cancelTarget();
        if (!$('class-close').hidden) closeClassModal();
        return;
    }
    if (e.target.closest('input, select, textarea')) return;
    // Space or Enter: End round (not while a pop-up is open, and not on a focused button, which handles them itself)
    if ((e.key === ' ' || e.key === 'Enter') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.target.closest('button, a') || document.querySelector('.kt-modal.is-open')) return;
        e.preventDefault();
        const btn = $('end-round');
        if (!btn.hidden && !btn.disabled && !btn.closest('[hidden]')) endRound();
        return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod || e.altKey) return;
    // drawing tools exist only on pen & paper quests; with map rules you only walk
    const tools = { 1: 'path', 2: 'cross', 3: 'pen', 4: 'erase' };
    if (tools[e.key] && !E) setTool(tools[e.key]);
});

function render() {
    renderPanel();
    renderInk();
    renderMessage();
}

// A new quest starts with the character you played last; the pop-up only asks the very first time
if (!run.cls && TBF.CLASSES[Store.getPref('lastClass', '')]) {
    startOver(run, Store.getPref('lastClass'));
    save();
}

setTool(tool);
fitMap();
render();
