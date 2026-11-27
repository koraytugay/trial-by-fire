#!/usr/bin/env node
// Browser tests for quest #101 (map rules + sheet). Usage: node tests/run.js
//
// Serves the site on a free local port, drives headless Chrome with Puppeteer and checks the rules.
// Puppeteer is taken from this project if installed, else from ../my-board-game-collection.
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
let puppeteer;
try { puppeteer = require('puppeteer'); } catch (e) {
    puppeteer = require(path.resolve(ROOT, '../my-board-game-collection/node_modules/puppeteer'));
}

// ---------- static server ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
function serve() {
    const server = http.createServer((req, res) => {
        const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
        if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// ---------- helpers ----------
const KEY = 'tbf:v2:run:101';
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

function helpers(page, base) {
    const h = {
        // play quest n on paper: its tile map and sheet are left out of the data files (for this page only)
        async paper(n) {
            await page.evaluateOnNewDocument((n) => {
                for (const g of ['TILES', 'SHEETS']) {
                    let v;
                    Object.defineProperty(window, g, { configurable: true, get: () => v, set: (x) => { if (x) delete x[n]; v = x; } });
                }
            }, n);
        },
        // play #101 with another quest's special rule (or 'immortal': no monster ever dies)
        async rule(n) {
            await page.evaluateOnNewDocument((n) => {
                let v;
                Object.defineProperty(window, 'RULES', { configurable: true, get: () => v, set: (x) => { v = x; x[101] = n === 'immortal' ? { immortal: () => true } : x[n]; } });
            }, n);
        },
        async open(patch, cell) {
            await page.goto(base + '/play.html?q=101');
            await page.evaluate((patch, cell, KEY) => {
                localStorage.clear();
                if (patch === null) return;
                const q = QUESTS.find((x) => x.n === 101);
                const r = Object.assign(TBF.applyClass(TBF.newRun(q), patch.cls || 'barbarian'), patch);
                r.peak = { speed: r.speed, strength: r.strength, health: r.health, stamina: r.stamina };
                r.used = { food: 0, torch: 0, scroll: 0, key: 0 };
                r.strokes = [{ t: 'path', cells: [cell || [9, 19]] }];
                localStorage.setItem(KEY, JSON.stringify(r));
            }, patch, cell, KEY);
            await page.reload({ waitUntil: 'load' });
            await wait(300);
        },
        state: () => page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)), KEY),
        pos: async () => { const s = await h.state(); const p = s.strokes.filter((x) => x.t === 'path').pop(); return p.cells[p.cells.length - 1]; },
        text: (sel) => page.$eval(sel, (e) => e.textContent.trim()),
        hidden: (sel) => page.$eval(sel, (e) => e.hidden || !!e.closest('[hidden]') || e.offsetParent === null),
        isOpen: (id) => page.$eval('#' + id, (e) => e.classList.contains('is-open')),
        async tap(c, r) {
            const p = await page.evaluate((c, r) => {
                const sh = SHEETS[101], q = QUESTS.find((x) => x.n === 101);
                const b = document.getElementById('ink').getBoundingClientRect();
                const [W, H] = sh.size, g = sh.grid;
                const cw = (g[2] - g[0]) * W / q.cols, ch = (g[3] - g[1]) * H / q.rows;
                return { x: b.left + (g[0] * W + (c + 0.5) * cw) * b.width / W, y: b.top + (g[1] * H + (r + 0.5) * ch) * b.height / H };
            }, c, r);
            await page.mouse.click(p.x, p.y);
            await wait(150);
        },
        async click(sel) { await page.click(sel); await wait(250); },
        // any quest with a sheet: start it as `patch` on `cell`
        async openQuest(n, patch, cell) {
            await page.goto(base + '/play.html?q=' + n);
            await page.evaluate((n, patch, cell) => {
                localStorage.clear();
                const q = QUESTS.find((x) => x.n === n);
                const r = Object.assign(TBF.applyClass(TBF.newRun(q), patch.cls || 'barbarian'), patch);
                r.peak = {}; r.used = { food: 0, torch: 0, scroll: 0, key: 0 };
                r.strokes = [{ t: 'path', cells: [cell] }];
                localStorage.setItem('tbf:v2:run:' + n, JSON.stringify(r));
            }, n, patch, cell);
            await page.reload({ waitUntil: 'load' });
            await wait(300);
        },
        async tapQuest(n, c, r) {
            const p = await page.evaluate((n, c, r) => {
                const sh = SHEETS[n], q = QUESTS.find((x) => x.n === n);
                const b = document.getElementById('ink').getBoundingClientRect();
                const [W, H] = sh.size, g = sh.grid;
                const cw = (g[2] - g[0]) * W / q.cols, ch = (g[3] - g[1]) * H / q.rows;
                return { x: b.left + (g[0] * W + (c + 0.5) * cw) * b.width / W, y: b.top + (g[1] * H + (r + 0.5) * ch) * b.height / H };
            }, n, c, r);
            await page.mouse.click(p.x, p.y);
            await wait(150);
        },
        stateOf: (n) => page.evaluate((n) => JSON.parse(localStorage.getItem('tbf:v2:run:' + n)), n),
        endRound: () => h.click('#end-round'),
    };
    return h;
}

// ---------- tests ----------
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('page fits a full HD window, character pop-up first', async (page, h) => {
    await h.open(null);
    assert.strictEqual(await page.evaluate(() => document.documentElement.scrollHeight), 960);
    assert.ok(await h.isOpen('class-modal'));
    await page.keyboard.press('Space');
    assert.strictEqual(await h.state(), null, 'Space must not act while the pop-up is open');
    await h.click('#class-choices button');
    const s = await h.state();
    assert.strictEqual(s.cls, 'barbarian');
    assert.deepStrictEqual(await h.pos(), [9, 19], 'placed on the start tile');
    assert.ok(!(await h.isOpen('class-modal')));
});

test('moving: walls, Speed limit, +1 move', async (page, h) => {
    await h.open({});
    await h.tap(7, 19);
    assert.deepStrictEqual(await h.pos(), [9, 19], 'wall refused');
    await h.tap(9, 15); // 4 tiles away with Speed 3: the 4th move is bought with 1 Stamina
    const s = await h.state();
    assert.deepStrictEqual(await h.pos(), [9, 15]);
    assert.strictEqual(s.stamina, 9);
    assert.strictEqual(s.extra, 1);
    await h.open({ stamina: 0 });
    await h.tap(9, 15);
    assert.deepStrictEqual(await h.pos(), [9, 19], 'no Stamina: refused');
});

test('threat costs 1 Health and flashes the Health circles', async (page, h) => {
    await h.open({}, [8, 15]);
    await h.tap(8, 14);
    await h.endRound();
    assert.strictEqual((await h.state()).health, 2);
    assert.ok(await page.$('#ink .tbf-flash'), 'flash shown');
});

test('fights resolve themselves: Strength, then the Stamina needed; hovering shows the cost', async (page, h) => {
    await h.open({}, [4, 1]); // Barbarian: Strength 5, Stamina 10
    // hover the dragon (7 HP): green (no Health lost) and on the sheet 5 Strength + 2 Stamina marked
    const t = await page.evaluate(() => { const sh = SHEETS[101], q = QUESTS.find((x) => x.n === 101); const b = document.getElementById('ink').getBoundingClientRect(); const [W, H] = sh.size, g = sh.grid; const cw = (g[2] - g[0]) * W / q.cols, ch = (g[3] - g[1]) * H / q.rows; return { x: b.left + (g[0] * W + 3.5 * cw) * b.width / W, y: b.top + (g[1] * H + 2.5 * ch) * b.height / H }; });
    await page.mouse.move(t.x, t.y); await wait(200);
    assert.strictEqual(await page.$$eval('#ink .tbf-fight-win', (e) => e.length), 4, 'the 2x2 dragon tinted green');
    assert.strictEqual(await page.$$eval('#ink .tbf-cost', (e) => e.length), 7, '5 Strength + 2 Stamina marked');
    assert.strictEqual(await page.$$eval('#ink .tbf-cost--loss', (e) => e.length), 0, 'no Health lost');
    await h.tap(3, 2); // step on it: no pop-up, fought at once
    assert.ok(!(await h.isOpen('fight-modal')));
    const s = await h.state();
    assert.deepStrictEqual(s.killed, [0]);
    assert.strictEqual(s.journal[2], 1, 'boss journal line');
    assert.strictEqual(s.stamina, 8, 'only the 2 Stamina needed');
    // costs Health but you survive: still green, the Health it costs is marked
    await h.open({ cls: 'wizard', stamina: 2 }, [4, 1]); // Strength 3 + 2 Stamina vs 7 HP: 2 damage, Health 3
    await page.mouse.move(t.x, t.y); await wait(200);
    assert.strictEqual(await page.$$eval('#ink .tbf-fight-win', (e) => e.length), 4, 'survive: green');
    assert.strictEqual(await page.$$eval('#ink .tbf-cost--loss', (e) => e.length), 2, '2 Health marked');
    // a fight that kills you: red
    await h.open({ cls: 'wizard', stamina: 0 }, [4, 1]); // Strength 3 vs 7 HP: 4 damage, Health 3
    await page.mouse.move(t.x, t.y); await wait(200);
    assert.strictEqual(await page.$$eval('#ink .tbf-fight-lose', (e) => e.length), 4, 'death: red');
});

test('the dragon is one square: 1 move to enter, free inside, the line goes to the real tile', async (page, h) => {
    for (const [from, tap] of [[[4, 1], [3, 1]], [[2, 3], [2, 2]], [[4, 2], [3, 2]]]) {
        await h.open({}, from);
        await h.tap(...tap);
        assert.deepStrictEqual(await h.pos(), tap, 'the path ends on the tile you stepped on');
        assert.strictEqual(await page.evaluate(() => movedThisRound()), 1, 'one move from ' + from);
    }
    // tap the far tile of the dragon: enter for 1 move, walk inside for free
    await h.open({ health: 8, stamina: 20 }, [4, 1]);
    await h.tap(2, 2);
    assert.deepStrictEqual(await h.pos(), [2, 2]);
    assert.strictEqual(await page.evaluate(() => movedThisRound()), 1);
    // the dragon was fought at once and is dead: leaving its square to the left is 1 more move
    await h.tap(1, 2);
    assert.deepStrictEqual(await h.pos(), [1, 2]);
    assert.strictEqual(await page.evaluate(() => movedThisRound()), 2);
});

test('Strength is a budget per round', async (page, h) => {
    await h.open({ cls: 'thief' }, [5, 4]);
    await h.tap(4, 4); // goblin 3 HP, Strength 3: killed straight away, no pop-up
    assert.ok(!(await h.isOpen('fight-modal')), 'Strength enough: no pop-up');
    assert.strictEqual((await h.state()).killed.length, 1, 'auto-kill');
    const before = (await h.state()).stamina;
    await h.tap(5, 4);
    await h.tap(6, 3); // second goblin: no Strength left, 3 Stamina
    const s = await h.state();
    assert.strictEqual(s.killed.length, 2);
    assert.strictEqual(s.stamina, before - 3, 'paid with Stamina');
});

test('pickups are kept and shown with the fight; walking over a chest collects it', async (page, h) => {
    await h.open({ cls: 'thief' }, [15, 15]);
    await h.tap(13, 13); // over the food (14,15) onto the skeleton: auto-kill
    let s = await h.state();
    assert.strictEqual(s.food, 2);
    const msg = await h.text('#message');
    assert.match(msg, /Picked up 1 Food/);
    assert.match(msg, /Defeated/);
    await h.open({ cls: 'thief' }, [17, 9]);
    await h.tap(15, 7); // the route passes over the chest at (15,8) on the way to the goblin
    s = await h.state();
    assert.strictEqual(s.journal[1], 1, 'house rule: walking over a chest collects it');
    assert.ok(s.taken.includes('15,8'));
});

test('Restart keeps the character; Change character starts over as another', async (page, h) => {
    await h.open({ cls: 'wizard' });
    await h.tap(9, 17);
    await h.click('#restart');
    let s = await h.state();
    assert.strictEqual(s.cls, 'wizard');
    assert.deepStrictEqual(await h.pos(), [9, 19]);
    assert.ok(!(await h.isOpen('class-modal')), 'no character pop-up on Restart');
    await h.click('#change-class');
    assert.ok(await h.isOpen('class-modal'));
    assert.ok(!(await h.hidden('#class-close')), 'can be closed');
    await page.click('#class-choices [data-cls="dwarf"]'); await wait(300); // no confirmation
    s = await h.state();
    assert.strictEqual(s.cls, 'dwarf');
    assert.strictEqual(s.torch, 2);
});

test('a new quest starts with the last character, without asking', async (page, h) => {
    await h.open(null);
    await page.click('#class-choices [data-cls="dwarf"]'); await wait(300);
    await page.goto(page.url().replace('q=101', 'q=102')); await wait(400);
    assert.ok(!(await h.isOpen('class-modal')), 'no pop-up on the next quest');
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('tbf:v2:run:102')));
    assert.strictEqual(s.cls, 'dwarf');
});

test('ending a round without moving asks first; after moving it does not', async (page, h) => {
    await h.open({});
    const asked = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await h.endRound();
    assert.strictEqual(asked.length, 1, 'asked');
    assert.strictEqual((await h.state()).round, 0, 'dismissed: still round 1');
    await h.tap(9, 18);
    await h.endRound();
    assert.strictEqual(asked.length, 1, 'not asked after moving');
    assert.strictEqual((await h.state()).round, 1);
});

test('sheet: Speed and Strength boxes show this round (used crossed, Stamina adds, reset next round)', async (page, h) => {
    await h.open({ cls: 'thief' }, [5, 4]); // Speed 5, Strength 3
    const marks = () => page.evaluate(() => {
        const M = SHEETS[101].marks, [W, H] = SHEETS[101].size;
        const count = (k, cls) => [...document.querySelectorAll('#ink .' + cls)].filter((e) => {
            const b = e.getBBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
            return M[k].some((f) => cx > f[0] * W && cx < f[2] * W && cy > f[1] * H && cy < f[3] * H);
        }).length;
        return { speedFill: count('speed', 'tbf-mark-fill'), speedX: count('speed', 'tbf-mark-cross'), strX: count('strength', 'tbf-mark-cross') };
    });
    await h.tap(4, 4); // 1 move, goblin 3 HP: uses 3 Strength
    let m = await marks();
    assert.deepStrictEqual([m.speedFill, m.speedX, m.strX], [5, 1, 3]);
    await page.evaluate(() => mutate((r) => { r.extra = 1; })); // a move bought with Stamina
    m = await marks();
    assert.strictEqual(m.speedFill, 6, '+1 move adds a box');
    await h.endRound();
    m = await marks();
    assert.deepStrictEqual([m.speedFill, m.speedX, m.strX], [5, 0, 0], 'fresh next round');
});

test('number keys do nothing on a map-rules quest (no hidden tools)', async (page, h) => {
    await h.open({});
    await h.tap(9, 17);
    await page.mouse.click(5, 500);
    for (const k of ['2', '3', '4']) await page.keyboard.press(k);
    await h.tap(9, 17); // with Erase this would delete the path
    const s = await h.state();
    assert.ok(s.strokes[0].cells.length >= 3, 'path kept');
    assert.deepStrictEqual(await h.pos(), [9, 17]);
});

test('undo closes pop-ups and scroll targeting, nothing goes negative', async (page, h) => {
    await h.open({}, [14, 6]); // shadow
    await h.endRound();
    assert.ok(await h.isOpen('torch-modal'));
    await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); await wait();
    assert.ok(!(await h.isOpen('torch-modal')), 'pop-up closed by undo');
    await page.evaluate(() => document.getElementById('torch-use').click()); await wait();
    let s = await h.state();
    assert.strictEqual(s.torch, 1, 'torch count intact');
    await h.open({ cls: 'wizard' }); // 2 scrolls
    await h.tap(9, 18); // something to undo
    await h.click('#scroll-options [data-fx="kill"]');
    assert.ok(!(await h.hidden('#target-bar')), 'waiting for a target');
    await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); await wait();
    assert.ok(await h.hidden('#target-bar'), 'targeting cancelled by undo');
    await h.tap(2, 18); // the skeleton: must not be killed now
    s = await h.state();
    assert.strictEqual(s.scroll, 2);
    assert.deepStrictEqual(s.killed, []);
});

test('Finish quest cannot be undone and saved twice', async (page, h) => {
    await h.open({ health: 1 }, [8, 14]);
    await h.endRound(); // threat: dies
    await h.click('#finish');
    for (let i = 0; i < 3; i++) { await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); }
    await wait();
    await page.evaluate(() => document.getElementById('finish').click()); await wait();
    const n = await page.evaluate(() => Store.results().length);
    assert.strictEqual(n, 1, 'one saved result');
    await page.reload(); await wait(300);
    assert.match(await h.text('#message'), /Saved to History/, 'no "Press Finish quest" after saving');
});

test('spikes and holes (#110): leaving a spike is free, a hole hurts once when you stop on it', async (page, h) => {
    const hits = async (text) => (await h.stateOf(110)).log.filter((l) => l.text.startsWith(text)).length;
    await h.openQuest(110, { health: 8 }, [8, 15]); // standing on spikes
    await h.tapQuest(110, 9, 15);
    await h.endRound();
    assert.strictEqual(await hits('Passed through spikes'), 0, 'leaving the spike tile is not passing through');
    await h.openQuest(110, { health: 8 }, [15, 16]); // below the hole ((15,14) above it is a monster)
    await h.tapQuest(110, 15, 15); // stop on the hole
    await h.endRound();
    await h.endRound(); // stay on it (no move)
    assert.strictEqual(await hits('Stopped on a hole'), 1, 'once, not every round');
});

test('Quests page: "In progress" only after playing, a loss is not a best score', async (page, h) => {
    await h.open(null);
    await page.click('#class-choices [data-cls="thief"]'); await wait(300);
    await page.goto(page.url().replace(/play\.html.*/, 'play.html?q=102')); await wait(300); // just looked at
    await page.goto(page.url().replace(/play\.html.*/, 'index.html')); await wait(300);
    assert.strictEqual(await page.$$eval('.kt-badge', (b) => b.filter((x) => x.textContent === 'In progress').length), 0);
    await page.evaluate(() => Store.addResult({ quest: 101, cls: 'thief', score: 0, result: 'died', exit: false, rounds: 3, date: new Date().toISOString() }));
    await page.reload(); await wait(300);
    assert.strictEqual(await page.$$eval('.kt-badge', (b) => b.filter((x) => x.textContent.startsWith('Best')).length), 0, 'a loss is not a best score');
});

test('unknown quest number goes back to the quest list', async (page, h) => {
    await h.open(null);
    const target = page.url().replace(/q=\d+/, 'q=999');
    await Promise.all([page.waitForNavigation({ url: /index\.html$/ }).catch(() => {}), page.goto(target).catch(() => {})]);
    await wait(300);
    assert.match(page.url(), /index\.html$/);
});

test('two-row round tracker (#117): marks follow the rounds; running out of rounds ends the quest', async (page, h) => {
    await h.openQuest(117, { health: 8 }, [0, 0]);
    const start = await page.evaluate(() => E.start);
    await h.openQuest(117, { health: 8, round: 47 }, start);
    const marks = () => page.$$eval('#ink .tbf-round-done', (e) => e.length);
    assert.strictEqual(await marks(), 48, 'round 48: 48 boxes marked across both rows');
    await h.endRound(); await h.endRound(); await h.endRound();
    const s = await h.stateOf(117);
    assert.strictEqual(s.round, 50, 'past the last box');
    assert.match(await h.text('#message'), /round tracker ran out/);
    assert.ok(!(await h.hidden('#finish')), 'Finish quest offered');
});

test('scroll targets: teleport only to a visited tile', async (page, h) => {
    await h.open({ cls: 'wizard' });
    await h.tap(9, 17);
    await h.click('#scroll-options [data-fx="teleport"]');
    await h.tap(12, 12); // never visited: refused, still waiting
    assert.ok(!(await h.hidden('#target-bar')));
    await h.tap(9, 19); // the start: allowed
    const s = await h.state();
    assert.deepStrictEqual(await h.pos(), [9, 19]);
    assert.strictEqual(s.scroll, 1);
    assert.ok(await h.hidden('#target-bar'));
});

test('pen & paper quest (#125): counters, exit, Finish saves the score', async (page, h) => {
    await h.paper(125); // keep #125 pen & paper in this test, whatever the data files say
    await h.open(null);
    await page.goto(page.url().split('play.html')[0] + 'play.html?q=125');
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tbf:v2:pref:lastClass', '"thief"'); });
    await page.reload({ waitUntil: 'load' }); await wait(300);
    assert.ok(!(await h.hidden('#journal')), 'manual score card shown');
    const plus = await page.$$('#journal .tbf-counter button[aria-label="Increase"]');
    await plus[0].click(); await wait(150); // one monster on the x2 line
    await page.click('#exit'); await wait(200);
    await h.click('#finish');
    const res = await page.evaluate(() => Store.results());
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].exit, true);
    assert.strictEqual(res[0].score, 2 + 10 + 3, 'journal 2 + exit 10 + 3 items');
    // a saved quest is read-only
    await page.reload({ waitUntil: 'load' }); await wait(300);
    assert.match(await h.text('#message'), /Saved to History/);
    const enabled = await page.$$eval('#stats button, #items button, #journal button, #exit, #bonus, #pen-up, #tools button',
        (els) => els.filter((e) => !e.disabled).length);
    assert.strictEqual(enabled, 0, 'counters, fields and tools disabled');
    const before = JSON.stringify((await h.stateOf(125)).strokes);
    for (const k of ['1', '2', '3']) {
        await page.evaluate((k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })), k);
        const p = await page.evaluate(() => { // pen & paper quest: the map image without the sheet
            const q = QUESTS.find((x) => x.n === 125), b = document.getElementById('ink').getBoundingClientRect();
            const [W, H] = q.size, g = q.grid, cw = (g[2] - g[0]) * W / q.cols, ch = (g[3] - g[1]) * H / q.rows;
            return { x: b.left + (g[0] * W + 5.5 * cw) * b.width / W, y: b.top + (g[1] * H + 10.5 * ch) * b.height / H };
        });
        await page.mouse.click(p.x, p.y); await wait(150);
    }
    assert.strictEqual(JSON.stringify((await h.stateOf(125)).strokes), before, 'map taps change nothing');
});

test('used items: counted where spent (Restart and Change character start clean; door + key in one walk)', async (page, h) => {
    await h.open({ cls: 'wizard' }, [9, 12]);
    await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.round = 7; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY);
    await page.reload(); await wait(300);
    await h.endRound(); // food round: eats 1 food
    let s = await h.state();
    assert.strictEqual(s.used.food, 1, 'eating crosses a food');
    await h.click('#restart');
    s = await h.state();
    assert.deepStrictEqual(s.used, { food: 0, torch: 0, scroll: 0, key: 0 }, 'Restart: a clean sheet');
    await h.click('#change-class');
    await page.click('#class-choices [data-cls="barbarian"]'); await wait(300);
    s = await h.state();
    assert.deepStrictEqual(s.used, { food: 0, torch: 0, scroll: 0, key: 0 }, 'Change character: a clean sheet');
    await h.openQuest(115, { cls: 'thief', key: 1 }, [1, 6]); // 5 tiles: door at (1,5), key at (1,1)
    await h.tapQuest(115, 1, 1); // through the door, picking up the key on the way
    s = await h.stateOf(115);
    assert.strictEqual(s.used.key, 1, 'the key used on the door is crossed');
});

test('pen & paper quest: correcting a counter with − and + does not use up slots', async (page, h) => {
    await h.paper(125); // keep #125 pen & paper in this test, whatever the data files say
    await h.open(null);
    await page.goto(page.url().split('play.html')[0] + 'play.html?q=125');
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tbf:v2:pref:lastClass', '"thief"'); });
    await page.reload({ waitUntil: 'load' }); await wait(300);
    const food = async () => (await h.stateOf(125)).food;
    const row = (await page.$$('#items .tbf-counter'))[0];
    const [minus, plus] = await row.$$('button');
    for (let i = 0; i < 4; i++) { await minus.click(); await plus.click(); }
    await wait(200);
    assert.strictEqual(await food(), 1);
    await plus.click(); await plus.click(); await wait(200);
    assert.strictEqual(await food(), 3, 'slots still free');
});

test('phone width: the character cards are readable and the page does not scroll sideways', async (page, h) => {
    await page.setViewport({ width: 390, height: 844 });
    await h.open(null);
    const widths = await page.$$eval('#class-choices .tbf-class', (cs) => cs.map((c) => c.getBoundingClientRect().width));
    assert.ok(Math.min(...widths) > 250, 'cards at least 250px wide: ' + widths.join(','));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, 'no horizontal scroll');
});

test('pop-ups: the page behind is inert while open, focus comes back when closed', async (page, h) => {
    await h.open({}, [14, 6]);
    await page.focus('#end-round');
    await page.keyboard.press('Enter'); await wait(); // ends the round: shadow asks for a torch
    assert.ok(await h.isOpen('torch-modal'));
    assert.ok(await page.evaluate(() => document.querySelector('main.tbf-play').inert), 'page inert');
    await page.keyboard.press('Escape'); await wait();
    assert.ok(!(await page.evaluate(() => document.querySelector('main.tbf-play').inert)), 'page active again');
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'end-round', 'focus returned');
});

test('redo with Ctrl/⌘+Shift+Z and Ctrl+Y; Escape closes each pop-up', async (page, h) => {
    await h.open({});
    await h.tap(9, 17);
    const key = async (k, shift, ctrl) => {
        const mod = ctrl ? 'Control' : 'Meta';
        await page.keyboard.down(mod); if (shift) await page.keyboard.down('Shift');
        await page.keyboard.press(k);
        if (shift) await page.keyboard.up('Shift'); await page.keyboard.up(mod);
        await wait(150);
    };
    await key('z'); assert.deepStrictEqual(await h.pos(), [9, 19], 'undone');
    await key('z', true); assert.deepStrictEqual(await h.pos(), [9, 17], 'redone with Shift+Z');
    await key('z'); await key('y', false, true); assert.deepStrictEqual(await h.pos(), [9, 17], 'redone with Ctrl+Y');
    // Escape: torch and character pop-ups
    await h.open({}, [14, 6]); await h.endRound(); assert.ok(await h.isOpen('torch-modal'));
    await page.keyboard.press('Escape'); await wait(); assert.ok(!(await h.isOpen('torch-modal')), 'torch closed');
    await h.click('#change-class'); assert.ok(await h.isOpen('class-modal'));
    await page.keyboard.press('Escape'); await wait(); assert.ok(!(await h.isOpen('class-modal')), 'character closed');
});

test('Your games on the quest page: a game opens read-only; Restart starts a new run without asking', async (page, h) => {
    await h.open({ cls: 'thief' }, [1, 3]);
    await h.tap(0, 1); await h.endRound();
    await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.penUp = true; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY);
    await page.reload(); await wait(300);
    await h.tap(16, 3); await h.tap(16, 1); await h.tap(17, 0); // escape
    await h.click('#finish');
    const finished = await h.state();
    // another quest's game must not show up
    await page.evaluate(() => Store.addResult({ quest: 102, cls: 'thief', score: 0, result: 'died', exit: false, rounds: 2, date: new Date().toISOString() }));
    await page.reload(); await wait(300);
    assert.strictEqual(await page.$$eval('#your-games .tbf-game', (r) => r.length), 1, 'only quest 101 in Your games');
    assert.match(await page.$eval('#your-games a', (a) => a.getAttribute('href')), /view=/, 'the game opens read-only');
    await page.click('#your-games a'); await wait(400);
    assert.match(page.url(), /view=/);
    assert.match(await h.text('#message'), /Your game of .*escaped/);
    assert.ok(await h.hidden('#change-class'), 'no Change character while viewing');
    const shown = await page.evaluate(() => run.strokes.length);
    assert.strictEqual(shown, finished.strokes.length, 'the final map');
    await h.tap(9, 19); // read-only
    assert.strictEqual(await page.evaluate(() => run.strokes.length), shown);
    const cursor = await page.evaluate(() => getComputedStyle(document.getElementById('ink')).cursor);
    assert.strictEqual(cursor, 'auto', 'normal pointer');
    assert.strictEqual(await page.$$eval('#ink .tbf-hover', (e) => e.length), 0, 'no tile highlight');
    let dialogs = 0;
    page.removeAllListeners('dialog'); page.on('dialog', (d) => { dialogs++; d.accept(); });
    await h.click('#restart'); await wait(400);
    assert.strictEqual(dialogs, 0, 'no confirmation');
    assert.ok(!/view=/.test(page.url()), 'back to playing');
    const s = await h.state();
    assert.strictEqual(s.status, 'playing');
    assert.strictEqual(s.cls, 'thief');
    assert.strictEqual(s.round, 0);
});

test('Best scores: highest escape on this quest per character', async (page, h) => {
    await h.open({ cls: 'thief' });
    await page.evaluate(() => {
        const add = (quest, cls, score, exit) => Store.addResult({ quest, cls, score, exit, result: exit ? 'escaped' : 'died', rounds: 5, date: new Date().toISOString() });
        add(101, 'barbarian', 50, true); add(101, 'barbarian', 30, true); add(101, 'wizard', 40, true);
        add(101, 'thief', 0, false); add(102, 'dwarf', 99, true);
    });
    await page.reload(); await wait(300);
    const rows = await page.$$eval('#best-scores .kt-kv__row', (rs) => rs.map((r) => r.children[0].textContent + ' ' + r.children[1].textContent));
    assert.deepStrictEqual(rows, ['Barbarian 50', 'Thief –', 'Wizard 40', 'Dwarf –']);
});

test('torch box is automatic, shadow start is a choice', async (page, h) => {
    await h.open({}, [9, 12]); await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.round = 4; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY); await page.reload(); await wait(300);
    await h.endRound();
    assert.ok(!(await h.isOpen('torch-modal')));
    assert.strictEqual((await h.state()).torch, 0);
    await h.open({}, [14, 6]);
    await h.endRound();
    assert.ok(await h.isOpen('torch-modal'), 'shadow asks');
    await h.click('#torch-weak');
    const s = await h.state();
    assert.strictEqual(s.torch, 1);
    assert.strictEqual(s.weak, true);
    assert.ok(!(await h.hidden('#round-weak')), 'Weak round badge shown');
});

test('rests: gains now, moves used up, End round by hand', async (page, h) => {
    await h.open({ cls: 'wizard', stamina: 2, health: 2 });
    await h.click('#rest');
    let s = await h.state();
    assert.deepStrictEqual([s.round, s.stamina], [0, 4], 'still round 1, +2 Stamina');
    await h.tap(9, 18);
    assert.deepStrictEqual(await h.pos(), [9, 19], 'no moves while resting');
    assert.ok(await page.$eval('#rest-eat', (e) => e.disabled), 'one rest per round');
    await h.endRound();
    await h.click('#rest-eat');
    await h.endRound();
    await h.click('#long-rest');
    await h.endRound();
    s = await h.state();
    assert.strictEqual(s.resting, 1, 'the second round of the long rest');
    await h.tap(9, 18);
    assert.deepStrictEqual(await h.pos(), [9, 19]);
    await h.endRound();
    s = await h.state();
    assert.deepStrictEqual([s.round + 1, s.health, s.stamina, s.food], [5, 4, 9, 1]);
    await h.tap(9, 18);
    assert.deepStrictEqual(await h.pos(), [9, 18], 'moving again after the rest');
});

test('food round: one line in the Round card, no duplicate message', async (page, h) => {
    await h.open({ food: 0 }, [9, 12]); await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.round = 7; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY); await page.reload(); await wait(300);
    await h.endRound();
    assert.strictEqual(await h.text('#round-pay'), '🍞 Food round, no Food: lost 1 Health.');
    assert.ok(await h.hidden('#message'));
});

test('key, chest, door, exit, Finish quest, History', async (page, h) => {
    await h.open({ cls: 'thief' }, [1, 3]);
    await h.tap(0, 1);
    let s = await h.state();
    assert.strictEqual(s.key, 1, 'key picked up');
    await h.endRound();
    await h.tap(0, 2);
    await h.endRound();
    s = await h.state();
    assert.ok(s.journal[1] >= 1, 'chest counted');
    const chests = s.journal[1];
    await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.penUp = true; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY);
    await page.reload(); await wait(300);
    await h.tap(16, 3);
    await h.tap(16, 1);
    s = await h.state();
    assert.strictEqual(s.key, 0, 'door used the key');
    await h.tap(17, 0);
    s = await h.state();
    assert.ok(s.exit);
    assert.ok(!(await h.hidden('#finish')), 'Finish quest shown');
    await h.click('#finish');
    await page.goto(page.url().replace(/play\.html.*/, 'history.html'));
    assert.match(await h.text('tbody tr'), new RegExp('Escaped\\s*' + (13 + 5 * chests)));
});

test('0 Health: you die, Finish quest records it', async (page, h) => {
    await h.open({ health: 1 }, [8, 14]);
    await h.endRound();
    assert.match(await h.text('#message'), /You died/);
    const total = await page.evaluate(() => [...document.querySelectorAll('#ink text.tbf-mark-text')].pop().textContent);
    assert.strictEqual(total, '0', 'sheet total is 0 after dying, as saved');
    assert.ok(await h.hidden('#end-round'));
});

test('scrolls: effects listed in the right rail; walls, kill, caps', async (page, h) => {
    await h.open({ cls: 'wizard', strength: 6 });
    const off = await page.$$eval('#scroll-options button', (bs) => bs.filter((b) => b.disabled).map((b) => b.dataset.fx));
    assert.ok(off.includes('strength'), 'Strength already full');
    assert.ok(!off.includes('health'));
    await h.click('#scroll-options [data-fx="phase"]');
    await h.tap(6, 19);
    assert.deepStrictEqual(await h.pos(), [6, 19], 'through the wall');
    await h.click('#scroll-options [data-fx="kill"]');
    await h.tap(2, 1);
    assert.deepStrictEqual((await h.state()).killed, [], 'not the boss');
    await h.tap(2, 18);
    assert.strictEqual((await h.state()).killed.length, 1);
    assert.ok(await page.$eval('#scroll-options [data-fx="health"]', (b) => b.disabled), 'no scrolls left');
});

test('item slots come from the sheet: 4 on #101 (crossed boxes stay used), 5 on #111', async (page, h) => {
    await h.open({ food: 2, used: { food: 2, torch: 0, scroll: 0, key: 0 } }, [5, 12]);
    await page.evaluate((KEY) => { const r = JSON.parse(localStorage.getItem(KEY)); r.used = { food: 2, torch: 0, scroll: 0, key: 0 }; r.phase = true; localStorage.setItem(KEY, JSON.stringify(r)); }, KEY);
    await page.reload(); await wait(300);
    await h.tap(5, 10);
    let s = await h.state();
    assert.strictEqual(s.food, 2, '2 held + 2 crossed = 4 boxes: full');
    assert.ok(!s.taken.includes('5,10'), 'the food stays on the map');
    await h.openQuest(111, { food: 4 }, [14, 16]);
    await h.tapQuest(111, 13, 16);
    s = await h.stateOf(111);
    assert.strictEqual(s.food, 5, 'fifth food fits on a 5-slot sheet');
});

test('sheet marks and round tracker', async (page, h) => {
    await h.open({}, [8, 15]);
    await h.tap(8, 14);
    await h.endRound();
    await h.endRound();
    const n = await page.$$eval('#ink .tbf-round-done', (e) => e.length);
    assert.strictEqual(n, 3, 'three tracker boxes marked in round 3');
    const s = await h.state();
    assert.strictEqual(s.peak.health, 3);
    assert.ok((await page.$$eval('#ink .tbf-mark-fill', (e) => e.length)) > 10, 'stats coloured in');
    assert.ok((await page.$$eval('#ink text.tbf-mark-text', (e) => e.map((t) => t.textContent))).includes('Barbarian'));
});

test('Space and Enter end the round', async (page, h) => {
    await h.open({});
    await page.mouse.click(5, 500);
    await page.keyboard.press('Space'); await wait();
    await page.keyboard.press('Enter'); await wait();
    assert.strictEqual((await h.state()).round, 2);
});

test('smoke: every map-rules quest loads, opens the pop-up, places the character on S, fits the window', async (page, h) => {
    await page.goto(base_ + '/play.html?q=101');
    // quests played with map rules (special-rule quests only once their rule is built)
    const ns = await page.evaluate(() => Object.keys(TILES).filter((n) => SHEETS[n] && Engine.forQuest(QUESTS.find((q) => q.n === Number(n)))).map(Number));
    assert.ok(ns.includes(101));
    for (const n of ns) {
        const errs = [];
        const onErr = (e) => errs.push(e.message);
        page.on('pageerror', onErr);
        await page.goto(base_ + '/play.html?q=' + n);
        await page.evaluate(() => localStorage.clear());
        await page.reload({ waitUntil: 'load' });
        await wait(300);
        assert.ok(await h.isOpen('class-modal'), n + ': character pop-up opens');
        await h.click('#class-choices button');
        const start = await page.evaluate((n) => {
            let p = null;
            TILES[n].terrain.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'S') p = [c, r]; }));
            return p;
        }, n);
        const run = await page.evaluate((n) => JSON.parse(localStorage.getItem('tbf:v2:run:' + n)), n);
        const path = run.strokes.filter((x) => x.t === 'path').pop();
        assert.deepStrictEqual(path.cells[path.cells.length - 1], start, n + ': placed on the S tile');
        assert.strictEqual(await page.evaluate(() => document.documentElement.scrollHeight), 960, n + ': page does not scroll');
        assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth), 1920, n + ': no horizontal scroll');
        page.off('pageerror', onErr);
        assert.deepStrictEqual(errs, [], n + ': page errors');
    }
});

// ---------- special rules, each tried on the #101 map ----------
const go = (page, fn, ...args) => page.evaluate(fn, ...args);

test('special rules: flood (#125)', async (page, h) => {
    await h.rule(125);
    await h.open({}, [9, 19]); // the bottom row
    await go(page, () => endRound());
    assert.ok((await h.state()).lost, 'ended round 1 on the bottom row: drowned');
    await h.open({}, [9, 18]);
    await go(page, () => endRound());
    assert.ok(!(await h.state()).lost, 'row 18 is still dry after round 1');
    await go(page, () => endRound());
    assert.ok((await h.state()).lost, 'and under after round 2');
});
test('special rules: 1 Strength (#132)', async (page, h) => {
    await h.rule(132);
    await h.open({ cls: 'barbarian' });
    await go(page, () => mutate((r) => startOver(r, 'barbarian')));
    assert.strictEqual((await h.state()).strength, 1);
});
test('special rules: no Stamina in fights (#139); threat costs Stamina (#145)', async (page, h) => {
    await h.rule(139);
    await h.open({ cls: 'barbarian' });
    assert.deepStrictEqual(await go(page, () => { const f = fightPlan(7); return [f.st, f.damage]; }), [0, 2]);
    await h.rule(145);
    await h.open({ cls: 'barbarian' }, [3, 3]);
    await go(page, () => walk([5, 3])); // next to two goblins
    await go(page, () => endRound());
    const s = await h.state();
    assert.strictEqual(s.stamina, 9, 'threat took 1 Stamina');
    assert.strictEqual(s.health, 3, 'not Health');
});
test('special rules: own path (#146 blocked, #237 costs Stamina), diagonals (#338)', async (page, h) => {
    await h.rule(146);
    await h.open({ cls: 'thief' }, [9, 19]);
    await go(page, () => walk([11, 19]));
    assert.match(await go(page, () => planRoute([10, 19]).error), /cross your own path/);
    await h.rule(237);
    await h.open({ cls: 'thief' }, [9, 19]);
    await go(page, () => walk([11, 19]));
    assert.strictEqual(await go(page, () => planRoute([9, 19]).stamina), 2, 'two tiles walked before');
    await h.rule(338);
    await h.open({ cls: 'thief' }, [9, 18]);
    const p = await go(page, () => { const x = planRoute([10, 17]); return [x.steps, x.stamina]; });
    assert.deepStrictEqual(p, [1, 1], 'one diagonal step for 1 Stamina');
});
test('special rules: closed exit (#128), doors for Stamina (#227) and Health (#129)', async (page, h) => {
    await h.rule(128);
    await h.open({}, [16, 1]);
    assert.match(await go(page, () => planRoute([17, 0]).error), /treasure/);
    await h.open({ taken: ['0,2'] }, [16, 1]);
    assert.ok(await go(page, () => !!planRoute([17, 0]).cells), 'open once a treasure is collected');
    await h.rule(227);
    await h.open({ key: 0 }, [16, 3]);
    await go(page, () => walk([16, 1]));
    let s = await h.state();
    assert.deepStrictEqual([s.stamina, s.key, s.opened], [8, 0, ['16,2']], 'door forced for 2 Stamina');
    await h.rule(129);
    await h.open({ key: 0 }, [16, 3]);
    await go(page, () => walk([16, 1]));
    s = await h.state();
    assert.deepStrictEqual([s.health, s.opened], [2, ['16,2']], 'door forced for 1 Health');
});
test('special rules: allowed scrolls (#328), kept Keys score (#143), food spoils (#142), torch symbols (#335)', async (page, h) => {
    await h.rule(328);
    await h.open({ scroll: 1 });
    assert.deepStrictEqual(await go(page, () => [scrollUsable('health'), scrollUsable('kill')]), [false, true]);
    await h.rule(143);
    await h.open({ key: 2, exit: true });
    assert.strictEqual(await go(page, () => questScore(run).rule), 20);
    await h.rule(142);
    await h.open({ food: 2, round: 9 });
    await go(page, () => endRound());
    assert.strictEqual((await h.state()).food, 0, 'spoiled at round 10');
    await h.rule(335);
    await h.open({});
    const k = await go(page, () => { mutate((r) => RULE.chest(r, 0, 2)); return [run.noTorch.length, roundKind(run, run.noTorch[0])]; });
    assert.deepStrictEqual(k, [1, 'blank']);
});
test('special rules: a monster that cannot die (#336) is fought again on every visit', async (page, h) => {
    await h.rule('immortal');
    await h.open({ cls: 'barbarian' }, [5, 4]);
    await go(page, () => walk([4, 4])); // goblin 3 HP
    let s = await h.state();
    assert.deepStrictEqual([s.killed, s.beaten, s.fights], [[], [3], 1], 'fought, not killed');
    await go(page, () => walk([5, 4])); // leave
    await go(page, () => walk([4, 4])); // back: a new fight (2 Strength left + 1 Stamina)
    s = await h.state();
    assert.deepStrictEqual([s.killed.length, s.fights, s.stamina], [0, 2, 9]);
});
test('special rules: the boss walks right (#232); treasure walls off columns (#340)', async (page, h) => {
    await h.rule(232);
    await h.open({}, [9, 19]);
    await go(page, () => endRound());
    assert.deepStrictEqual(await go(page, () => [E.livingMonsterAt(run, 2, 1), E.livingMonsterAt(run, 4, 1)]), [-1, 0], 'one tile to the right');
    await h.rule(340);
    await h.open({ taken: ['0,2'] }, [5, 12]);
    assert.strictEqual(await go(page, () => E.terrainOf(run, 2, 12)), '#');
    assert.match(await go(page, () => planRoute([3, 12]).error), /wall/);
});

test('right-click menu: End round, Rest ▸ and Use a scroll ▸ work, Close closes it', async (page, h) => {
    await h.open({ cls: 'wizard' }, [9, 15]);
    const box = await page.$eval('#ink', (e) => e.getBoundingClientRect().toJSON());
    const open = async () => { await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4, { button: 'right' }); await wait(150); };
    await open();
    assert.deepStrictEqual(await page.$$eval('#ctx-menu > .tbf-menu__item', (bs) => bs.map((b) => b.children[0].textContent)), ['End round', 'Rest', 'Use a scroll', 'Close']);
    await page.click('#ctx-menu > .tbf-menu__item:nth-child(4)'); await wait(100); // Close
    assert.ok(await h.hidden('#ctx-menu'), 'closed');
    await open();
    await page.hover('#ctx-menu > .tbf-menu__item:nth-child(3)'); await wait(100); // Use a scroll ▸
    await page.click('#ctx-menu > .tbf-menu__item:nth-child(3) .tbf-menu__item:nth-child(1)'); await wait(150); // Restore Health? (full: disabled) -> use Stamina
    let s = await h.state();
    if (s.scroll === 2) { await open(); await page.hover('#ctx-menu > .tbf-menu__item:nth-child(3)'); await wait(100); await page.click('#ctx-menu > .tbf-menu__item:nth-child(3) .tbf-menu__item:nth-child(2)'); await wait(150); s = await h.state(); }
    assert.strictEqual(s.scroll, 1, 'a scroll effect from the menu');
    await open();
    await page.hover('#ctx-menu > .tbf-menu__item:nth-child(2)'); await wait(100); // Rest ▸
    await page.click('#ctx-menu > .tbf-menu__item:nth-child(2) .tbf-menu__item:nth-child(1)'); await wait(150);
    assert.strictEqual((await h.state()).resting, 1, 'rested from the menu');
    await open();
    await page.click('#ctx-menu > .tbf-menu__item:nth-child(1)'); await wait(200); // End round
    assert.strictEqual((await h.state()).round, 1, 'round ended from the menu');
});

test('the scroll target bar\'s Cancel button cancels the target', async (page, h) => {
    await h.open({ cls: 'wizard' }, [9, 15]);
    await page.click('#scroll-options [data-fx="kill"]'); await wait(150);
    assert.ok(!(await h.hidden('#target-bar')));
    await page.click('#target-cancel'); await wait(150);
    assert.ok(await h.hidden('#target-bar'), 'cancelled');
    assert.strictEqual((await h.state()).scroll, 2, 'no scroll used');
});

test('Restart while viewing an old game goes back to the game in progress (it is not replaced)', async (page, h) => {
    await h.open({ cls: 'thief' }, [9, 19]);
    await h.tap(9, 17);
    const id = await page.evaluate(() => Store.addResult({ quest: 101, cls: 'thief', score: 0, result: 'died', exit: false, rounds: 3, date: new Date().toISOString(), run: Object.assign({}, run, { status: 'finished' }) }));
    const before = JSON.stringify((await h.state()).strokes);
    await page.goto(page.url().split('play.html')[0] + 'play.html?q=101&view=' + id); await wait(300);
    await Promise.all([page.waitForNavigation(), page.click('#restart')]); await wait(300);
    assert.ok(!page.url().includes('view='), 'back on the quest page');
    assert.strictEqual(JSON.stringify((await h.state()).strokes), before, 'the game in progress is still there');
});

test('fit and zoom maths (js/play/fit.js): a laptop gets a bigger sheet, a hidden rail frees width, zoom stays in range', async () => {
    const F = require(path.join(ROOT, 'js/play/fit.js'));
    const base = { winW: 1413, availH: 780, W: 1286, H: 1930, rails: 2, gap: 8, padX: 32 };
    const two = F.layout(base), one = F.layout(Object.assign({}, base, { rails: 1 }));
    assert.ok(two.fitH <= base.availH && two.fitW <= two.slot, 'the sheet fits its slot and the height');
    assert.ok(Math.abs(two.fitW / two.fitH - base.W / base.H) < 0.01, 'the sheet keeps its shape');
    assert.strictEqual(one.fitW, two.fitW, 'height decides the sheet at Fit, rails or not');
    assert.ok(one.slot > two.slot && one.fullW - two.fullW === F.RAIL_W + base.gap, 'a hidden rail gives its width (and gap) to the middle');
    assert.deepStrictEqual(F.view(two, 1), { w: two.fitW, h: two.fitH, mapW: two.fitW, slot: two.slot }, 'zoom 1 is Fit');
    const z = F.view(two, 3);
    assert.strictEqual(z.mapW, two.fitW * 3);
    assert.strictEqual(z.h, two.fitH, 'the frame keeps its height');
    assert.ok(z.w <= z.slot && z.slot === two.fullW, 'zoomed, the frame may use all the width beside the rails');
    // a narrow window: nothing goes negative
    assert.ok(F.layout(Object.assign({}, base, { winW: 300 })).fitW >= 0);
    assert.strictEqual(F.clampZoom(0.2), 1);
    assert.strictEqual(F.clampZoom(9), 3);
    assert.strictEqual(F.stepZoom(3, 1), 3);
    assert.strictEqual(F.stepZoom(1, -1), 1);
    assert.ok(F.stepZoom(1, 1) > 1);
});

test('map zoom: wheel zooms at the pointer, taps still land on the right tile, Fit goes back, the left rail hides', async (page, h) => {
    await page.setViewport({ width: 1413, height: 832 });
    await h.open({}, [9, 19]);
    const tilePx = (c, r) => page.evaluate((c, r) => {
        const sh = SHEETS[101], q = QUESTS.find((x) => x.n === 101), b = document.getElementById('ink').getBoundingClientRect();
        const [W, H] = sh.size, g = sh.grid, cw = (g[2] - g[0]) * W / q.cols, ch = (g[3] - g[1]) * H / q.rows;
        return { x: b.left + (g[0] * W + (c + 0.5) * cw) * b.width / W, y: b.top + (g[1] * H + (r + 0.5) * ch) * b.height / H };
    }, c, r);
    const width = () => page.$eval('#map', (e) => e.getBoundingClientRect().width);
    const fit = await width();
    const p = await tilePx(9, 19);
    await page.mouse.move(p.x, p.y);
    for (let i = 0; i < 4; i++) { await page.mouse.wheel({ deltaY: -120 }); await wait(40); }
    assert.ok(await width() > fit * 1.8, 'the wheel zooms in');
    const q = await tilePx(9, 19);
    // (a few pixels off at most: while the frame still widens, the sheet cannot scroll to hold the point exactly)
    assert.ok(Math.abs(q.x - p.x) < 12 && Math.abs(q.y - p.y) < 12, 'the point under the pointer stays near it');
    await page.mouse.move(q.x, q.y); await wait(120);
    assert.strictEqual(await page.evaluate(() => String(hover)), '9,19', 'hover finds the tile when zoomed');
    await h.tap(8, 19);
    assert.deepStrictEqual(await h.pos(), [8, 19], 'a tap lands on the tile under the pointer when zoomed');
    await page.click('#zoom-fit');
    assert.ok(Math.abs(await width() - fit) < 2, 'Fit shows the whole sheet again');
    assert.ok(await page.$eval('#zoom-fit', (e) => e.disabled), 'Fit is off at Fit');
    const left = () => page.$eval('.tbf-rail', (e) => e.getBoundingClientRect().width);
    assert.ok(await left() > 0);
    await page.click('#rail-toggle');
    assert.strictEqual(await left(), 0, 'the left rail is hidden');
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('tbf:railOff')), '1', 'and remembered');
    assert.ok(Math.abs(await width() - fit) < 2, 'Fit is the same height-bound size with one rail');
    await page.reload({ waitUntil: 'load' }); await wait(300);
    assert.strictEqual(await left(), 0, 'still hidden after a reload');
    assert.ok(await page.$eval('#end-round', (e) => e.getBoundingClientRect().width > 0), 'the right rail stays');
});

// ---------- runner ----------
let base_;
(async () => {
    const server = await serve();
    const base = 'http://127.0.0.1:' + server.address().port;
    base_ = base;
    const browser = await puppeteer.launch({ headless: 'new' });
    let failed = 0;
    // node tests/run.js "special rules": only the tests whose name contains that text
    const only = process.argv[2];
    for (const t of tests.filter((x) => !only || x.name.includes(only))) {
        const page = await browser.newPage();
        // the tests' own storage: the page's Store keeps games in the browser, never in the real database
        await page.evaluateOnNewDocument(() => { window.TBF_TEST = true; });
        await page.setViewport({ width: 1920, height: 960 });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('dialog', (d) => d.accept()); // confirmations (end round without moving, restart, finish)
        try {
            await t.fn(page, helpers(page, base));
            if (errors.length) throw new Error('page error: ' + errors.join('; '));
            console.log('✓ ' + t.name);
        } catch (e) {
            failed++;
            console.log('✗ ' + t.name + '\n    ' + e.message.split('\n')[0]);
        }
        await page.close();
    }
    await browser.close();
    server.close();
    const ran = tests.filter((x) => !only || x.name.includes(only)).length;
    console.log('\n' + (ran - failed) + ' of ' + ran + ' passed');
    process.exit(failed ? 1 : 0);
})();
