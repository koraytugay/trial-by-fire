// Play page, part 2 of 3: the panels and pop-ups: character choice, counters (pen & paper quests),
// Scrolls, fight, Finish / Restart / Change character, and drawing the right rail.
'use strict';

// ---------- Panel: build once ----------
// A labelled value. With map rules it is status only; otherwise it has − / + buttons.
const EDITABLE = !E;
function counter(label, icon, get, onChange, suffix) {
    const row = document.createElement('div');
    row.className = 'tbf-counter';
    const btn = (aria, t) => EDITABLE ? '<button class="kt-btn kt-btn--icon" type="button" aria-label="' + aria + '">' + t + '</button>' : '';
    row.innerHTML =
        '<span class="tbf-counter__label"></span>' + btn('Decrease', '−') +
        '<span class="tbf-counter__value kt-num"></span>' + btn('Increase', '+') +
        (suffix ? '<span class="tbf-counter__suffix kt-text-muted kt-num"></span>' : '');
    const lab = row.querySelector('.tbf-counter__label');
    if (icon instanceof Node) lab.appendChild(icon); else lab.append(icon + ' ');
    lab.append(label);
    const [minus, plus] = row.querySelectorAll('button');
    if (minus) minus.addEventListener('click', () => onChange(-1));
    if (plus) plus.addEventListener('click', () => onChange(1));
    const value = row.querySelector('.tbf-counter__value');
    const suf = row.querySelector('.tbf-counter__suffix');
    return { row, update: () => { value.textContent = get(); if (suf) suf.textContent = suffix(); } };
}

const updaters = [];


// Character choice: the pop-up asks only the very first time; new quests start with the last
// character, Restart keeps it, Change character picks another.
// A fresh start of this quest as `cls`: starting stats, on the start tile
function startOver(r, cls) {
    const fresh = TBF.newRun(quest);
    Object.keys(r).forEach((k) => delete r[k]);
    Object.assign(r, fresh);
    TBF.applyClass(r, cls);
    r.used = { food: 0, torch: 0, scroll: 0, key: 0 };
    r.peak = {};
    log(r, 'Playing as ' + TBF.CLASSES[cls].name + '.');
    if (E) r.strokes.push({ t: 'path', cells: [E.start.slice()] });
    if (RULE.start) RULE.start(r); // e.g. "only 1 Strength in this quest"
    Store.setPref('lastClass', cls); // the next quest starts with this character
}
function chooseClass(id) {
    if (run.cls === id) { closeClassModal(); return; }
    closeClassModal();
    mutate((r) => startOver(r, id));
}
function openClassModal() {
    $('class-close').hidden = !run.cls; // the first choice cannot be skipped
    for (const b of $('class-choices').children) b.setAttribute('aria-pressed', String(b.dataset.cls === run.cls));
    $('class-modal').classList.add('is-open');
}
function closeClassModal() { $('class-modal').classList.remove('is-open'); }
$('change-class').addEventListener('click', openClassModal);
$('class-close').addEventListener('click', closeClassModal);
const CLASS_BLURB = {
    barbarian: 'Hits hardest and has the most Stamina, but is slow.',
    thief: 'The fastest, and starts with a scroll.',
    wizard: 'Weak in a fight, but carries the most food and scrolls.',
    dwarf: 'Balanced, with an extra torch for the dark.',
};
for (const [id, c] of Object.entries(TBF.CLASSES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kt-card kt-card--selectable tbf-class';
    b.innerHTML = '<div class="kt-stack" style="--kt-gap: var(--kt-space-1)"><div class="kt-card__title"></div><div class="kt-text-secondary kt-fs-sm tbf-class__blurb"></div></div>' +
        '<div class="tbf-class__stats"></div><div class="tbf-class__items"></div><span class="kt-btn kt-btn--block"></span>';
    b.querySelector('.kt-card__title').textContent = c.name;
    b.querySelector('.tbf-class__blurb').textContent = CLASS_BLURB[id];
    const stats = b.querySelector('.tbf-class__stats');
    for (const st of TBF.STATS) {
        // each stat as a number and a bar against the boxes on the sheet (6 Speed, 6 Strength, 8 Health, 20 Stamina)
        const row = document.createElement('div');
        row.className = 'tbf-class__stat';
        row.innerHTML = '<span class="kt-fs-sm"></span><span class="kt-num kt-fw-bold"></span>' +
            '<div class="kt-progress kt-progress--sm"><div class="kt-progress__bar"></div></div>';
        row.children[0].textContent = st.icon + ' ' + st.label;
        row.children[1].textContent = c[st.id];
        row.querySelector('.kt-progress__bar').style.width = Math.round(c[st.id] / TBF.LIMITS[st.id] * 100) + '%';
        stats.appendChild(row);
    }
    const items = b.querySelector('.tbf-class__items');
    for (const it of TBF.ITEMS.filter((x) => x.id !== 'key')) {
        const span = document.createElement('span');
        span.className = c[it.id] ? '' : 'kt-text-muted';
        span.textContent = it.icon + ' ' + c[it.id];
        span.title = it.label;
        items.appendChild(span);
    }
    b.querySelector('.kt-btn').textContent = 'Play as ' + c.name;
    b.dataset.cls = id;
    b.addEventListener('click', () => chooseClass(id));
    $('class-choices').appendChild(b);
}

for (const s of TBF.STATS) {
    const c = counter(s.label, s.icon, () => run[s.id], (d) => mutate((r) => set(r, s.id, r[s.id] + d)));
    $('stats').appendChild(c.row);
    updaters.push(c.update);
}
for (const s of TBF.ITEMS) {
    const c = counter(s.label, s.icon, () => run[s.id], (d) => mutate((r) => {
        set(r, s.id, r[s.id] + d);
        log(r, (d > 0 ? 'Gained 1 ' : 'Used 1 ') + s.label + '.');
    }));
    $('items').appendChild(c.row);
    updaters.push(c.update);
}
quest.journal.forEach((mult, i) => {
    const img = document.createElement('img');
    img.className = 'tbf-journal-icon';
    Art.show(img, 'quests/journal/' + quest.n + '-' + i + '.webp');
    img.alt = 'Journal line ' + (i + 1);
    const c = counter('× ' + mult, img,
        () => run.journal[i],
        (d) => mutate((r) => { r.journal[i] = Math.max(0, r.journal[i] + d); }),
        () => run.journal[i] * mult + ' pts');
    $('journal').appendChild(c.row);
    updaters.push(c.update);
});

$('weak').addEventListener('change', (e) => mutate((r) => { r.weak = e.target.checked; }));
$('exit').addEventListener('change', (e) => mutate((r) => {
    r.exit = e.target.checked;
    if (r.exit) log(r, 'Reached the exit!');
}));
$('bonus').addEventListener('change', (e) => mutate((r) => { r.bonus = Number(e.target.value) || 0; }));
$('end-round').addEventListener('click', endRound);
$('rest').addEventListener('click', () => rest('rest'));
$('rest-eat').addEventListener('click', () => rest('eat'));
$('long-rest').addEventListener('click', () => rest('long'));

// ---------- Scrolls ----------
// The scroll effects: button text, what it gives, and the full description (log, tooltip)
const SCROLL_EFFECTS = [
    { id: 'health', icon: '❤️', name: 'Restore Health', gives: '+1 ❤️', label: 'Restore 1 Health' },
    { id: 'stamina', icon: '⚡', name: 'Restore Stamina', gives: '+2 ⚡', label: 'Restore 2 Stamina' },
    { id: 'strength', icon: '✊', name: 'Gain Strength', gives: '+1 ✊', label: 'Gain 1 Strength' },
    { id: 'speed', icon: '🥾', name: 'Gain Speed', gives: '+1 🥾', label: 'Gain 1 Speed' },
    { id: 'food', icon: '🍞', name: 'Turn into Food', gives: '+1 🍞', label: 'Turn into a Food' },
    { id: 'torch', icon: '🔥', name: 'Turn into Torch', gives: '+1 🔥', label: 'Turn into a Torch' },
    { id: 'key', icon: '🔑', name: 'Turn into Key', gives: '+1 🔑', label: 'Turn into a Key' },
    { id: 'kill', icon: '💀', name: 'Kill a monster', gives: '💀 tap it', label: 'Instantly kill a monster (not a boss)', target: true },
    { id: 'teleport', icon: '🌀', name: 'Teleport', gives: '🌀 tap a visited tile', label: 'Teleport to a tile you have already been on', target: true },
    { id: 'phase', icon: '🧱', name: 'Walk through walls', gives: '🧱 this round', label: 'Walk through walls this round' },
];
let targeting = null; // 'kill' | 'teleport' while waiting for a tap on the map

function visitedCells() {
    const seen = new Set();
    for (const s of run.strokes) if (s.t === 'path') for (const [c, r] of s.cells) seen.add(c + ',' + r);
    return seen;
}
function killable() {
    return E ? E.monsters.map((m, i) => i).filter((i) => !E.monsters[i].boss && !run.killed.includes(i) && !(RULE.immortal && RULE.immortal(run, i))) : [];
}

function useScroll(effect) {
    if (run.scroll < 1) { toast('No scroll left', 'danger'); return; }
    const fx = SCROLL_EFFECTS.find((f) => f.id === effect);
    if (fx.target && (E || effect === 'teleport')) {
        targeting = effect;
        $('target-text').textContent = effect === 'kill'
            ? '📜 Tap the monster to destroy (highlighted).'
            : '📜 Tap a tile you have been on (highlighted) to teleport there.';
        $('target-bar').hidden = false;
        renderInk();
        return;
    }
    mutate((r) => {
        useItem(r, 'scroll');
        if (effect === 'health') set(r, 'health', r.health + 1);
        else if (effect === 'stamina') set(r, 'stamina', r.stamina + 2);
        else if (effect === 'strength' || effect === 'speed' || effect === 'food' || effect === 'torch' || effect === 'key') set(r, effect, r[effect] + 1);
        else if (effect === 'phase') r.phase = true;
        log(r, 'Used a scroll: ' + fx.label.toLowerCase() + (effect === 'kill' ? '. Add it to the journal.' : '.'));
    });
    afterScroll();
}
// After a scroll is used while standing on a monster, the fight comes back (maybe now an easy kill)
function afterScroll() { if (E && monsterHere() >= 0) engage(); }
function cancelTarget() {
    targeting = null;
    $('target-bar').hidden = true;
    renderInk();
}
// A map tap while a scroll waits for its target
function applyTarget(cell) {
    const [c, r] = cell;
    if (run.scroll < 1) { cancelTarget(); return; }
    if (targeting === 'kill') {
        const i = E.livingMonsterAt(run, c, r);
        if (i < 0 || E.monsters[i].boss) { toast(i >= 0 ? 'A scroll cannot kill a boss.' : 'Tap a monster.', 'danger'); return; }
        if (RULE.immortal && RULE.immortal(run, i)) { toast('This monster cannot be killed.', 'danger'); return; }
        mutate((rn) => {
            useItem(rn, 'scroll');
            rn.killed.push(i);
            popAt(E.cellsOf(rn, i)[0], '🪦');
            rn.killedThisRound = true;
            if (RULE.kill) RULE.kill(rn, i); // e.g. its tile turns to spikes or a wall
            const line = E.journalLineOf(i);
            if (line >= 0) rn.journal[line]++;
            log(rn, 'Used a scroll: destroyed a monster (' + E.monsters[i].hp + ' HP).');
        });
    } else if (targeting === 'teleport') {
        if (!visitedCells().has(c + ',' + r)) { toast('You can only teleport to a tile you have been on.', 'danger'); return; }
        const why = RULE.teleportTo && RULE.teleportTo(run, cell);
        if (why) { toast(why, 'danger'); return; }
        mutate((rn) => {
            useItem(rn, 'scroll');
            rn.strokes.push({ t: 'path', cells: [[c, r]] });
            rn.beaten = []; // left the monster you fought: it is back (#336)
            rn.penUp = false;
            log(rn, 'Used a scroll: teleported.');
        });
    }
    cancelTarget();
    afterScroll();
}

// The scroll effects as buttons in the right rail (each uses 1 scroll)
for (const fx of SCROLL_EFFECTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kt-btn';
    b.dataset.fx = fx.id;
    b.title = fx.label + ' (uses 1 scroll)';
    b.setAttribute('aria-label', fx.name);
    b.textContent = fx.icon;
    b.addEventListener('click', () => useScroll(fx.id));
    $('scroll-options').appendChild(b);
}
// an effect is offered only when it can do something (and stays within the boxes of the sheet)
function scrollUsable(id) {
    if (!run.cls || run.scroll < 1 || outcome(run) || targeting) return false;
    if (RULE.scrolls && !RULE.scrolls.includes(id)) return false; // this quest allows only some effects
    if (['health', 'stamina', 'strength', 'speed', 'food', 'torch', 'key'].includes(id) && full(run, id)) return false;
    if (id === 'kill') return !E || killable().length > 0;
    // on a monster you have to fight it: no teleporting or walking through walls away from it
    const onMonster = E && monsterHere() >= 0;
    if (id === 'teleport') return !!lastPath(run) && !onMonster;
    if (id === 'phase') return !run.phase && !onMonster;
    return true;
}
function renderScrolls() {
    $('scroll-count').textContent = '· ' + (run.scroll || 0) + ' left';
    for (const b of $('scroll-options').children) b.disabled = !scrollUsable(b.dataset.fx);
}
$('target-cancel').addEventListener('click', cancelTarget);

// Fights
function monsterHere() {
    const pos = here(run);
    return E && pos ? E.livingMonsterAt(run, pos[0], pos[1]) : -1;
}
// The fight window (only when your Strength alone cannot kill the monster): tap Stamina or Health squares
// until the missing points are paid, then Fight. Whatever Stamina does not cover is lost as Health.
const fight = { hp: 3, stPick: 0, hpPick: 0 };
function openFight(mi) {
    if (mi === undefined) mi = E ? monsterHere() : -1;
    if (mi < 0) return;
    const m = E.monsters[mi];
    fight.hp = m.hp; fight.stPick = 0; fight.hpPick = 0;
    $('fight-monster-title').textContent = (m.boss ? 'Boss' : 'Monster') + ' Health';
    fight.icon = { skeleton: '💀', dragon: '🐉', orc: '👹', knight: '🛡️', hooded: '🥷' }[m.kind] || '👹';
    fightPreview(true);
    $('fight-modal').classList.add('is-open');
}
function closeFight() { $('fight-modal').classList.remove('is-open'); }
$('fight-open').addEventListener('click', () => { if (!torchFirst()) openFight(); });

// Points still to pay: what the monster has beyond your Strength, less what is picked.
// (When Stamina and Health together cannot cover it, paying everything is as far as it goes.)
function fightLeft() {
    const room = { st: RULE.noFightStamina ? 0 : run.stamina, hp: run.health };
    const target = Math.min(Math.max(0, fight.hp - strengthLeft()), room.st + room.hp);
    return target - fight.stPick - fight.hpPick;
}
// Draw the squares for what is picked so far
function fightPreview(force) {
    if (!force && !$('fight-modal').classList.contains('is-open')) return;
    const room = { st: RULE.noFightStamina ? 0 : run.stamina, hp: run.health };
    fight.stPick = Math.min(fight.stPick, room.st); fight.hpPick = Math.min(fight.hpPick, room.hp);
    const left = fightLeft();
    const draw = (box, k, n, picked, icon) => {
        box.hidden = n <= 0;
        box.replaceChildren();
        for (let i = 0; i < n; i++) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'tbf-sq' + (i < picked ? ' is-on' : '');
            b.dataset.k = k; b.dataset.i = i;
            b.textContent = icon;
            b.disabled = i >= picked && left <= 0;
            box.appendChild(b);
        }
    };
    // the monster's HP: Strength and what you pay knock its squares out; your Strength squares are already spent
    const str = Math.min(strengthLeft(), fight.hp), hit = Math.min(fight.hp, str + fight.stPick + fight.hpPick);
    const fixed = (box, n, on, icon) => {
        box.replaceChildren();
        for (let i = 0; i < n; i++) {
            const s = document.createElement('span');
            s.className = 'tbf-sq tbf-sq--fixed' + (on(i) ? ' is-on' : '');
            s.textContent = icon;
            box.appendChild(s);
        }
    };
    fixed($('fight-squares-monster'), fight.hp, (i) => i < hit, fight.icon);
    fixed($('fight-squares-str'), Math.max(str, effStrength()), (i) => i < str, '💪'); // all your Strength; what is used up this round is exhausted
    draw($('fight-squares-st'), 'st', room.st, fight.stPick, '⚡');
    draw($('fight-squares-hp'), 'hp', room.hp, fight.hpPick, '❤️');
}
// Hovering an empty square: light up every square a tap would pay, and the monster squares it would knock out
function fightHover(b) {
    for (const e of $('fight-body').querySelectorAll('.is-hover, .is-next')) e.classList.remove('is-hover', 'is-next');
    if (!b || b.disabled || b.classList.contains('is-on')) return;
    const key = b.dataset.k === 'st' ? 'stPick' : 'hpPick', i = Number(b.dataset.i);
    const cur = fight[key], add = Math.min(i + 1, cur + Math.max(0, fightLeft())) - cur;
    if (add <= 0) return;
    for (let k = cur; k < cur + add; k++) b.parentElement.children[k].classList.add('is-hover');
    const monster = $('fight-squares-monster').children;
    const hit = Math.min(fight.hp, Math.min(strengthLeft(), fight.hp) + fight.stPick + fight.hpPick);
    for (let k = hit; k < Math.min(fight.hp, hit + add); k++) monster[k].classList.add('is-next');
}
$('fight-body').addEventListener('mouseover', (e) => fightHover(e.target.closest('.tbf-sq')));
$('fight-body').addEventListener('mouseleave', () => fightHover(null));
// The last missing point paid: the fight happens, the monster dies
$('fight-body').addEventListener('click', (e) => {
    const b = e.target.closest('.tbf-sq');
    if (!b) return;
    const key = b.dataset.k === 'st' ? 'stPick' : 'hpPick', i = Number(b.dataset.i);
    // a filled square takes back from there on; an empty one pays up to it, but never more than is needed
    if (b.classList.contains('is-on')) fight[key] = i;
    else fight[key] = Math.min(i + 1, fight[key] + Math.max(0, fightLeft()));
    if (fightLeft() <= 0) doFight(fight.hp, fight.stPick, true);
    else fightPreview();
});
// What a fight against `hp` would cost now: Strength left first, then only the Stamina needed
// to take no damage (all of it if that is not enough); the rest is lost as Health.
// (stamina / health: what you would have when the fight starts, e.g. after a walk that buys moves)
function fightPlan(hp, stamina, health) {
    stamina = stamina === undefined ? run.stamina : stamina;
    health = health === undefined ? run.health : health;
    const str = strengthLeft();
    const st = RULE.noFightStamina ? 0 : Math.min(stamina, Math.max(0, hp - str)); // some quests: no Stamina in fights
    const damage = Math.max(0, hp - str - st);
    return { hp, str: Math.min(str, hp), st, damage, win: damage === 0, dies: damage >= health };
}

function doFight(hp, st, auto) {
    const f = TBF.fight(strengthLeft(), st, hp);
    if (st > run.stamina) { toast('Not enough Stamina', 'danger'); return; }
    const pos = here(run);
    const mi = E && pos ? E.livingMonsterAt(run, pos[0], pos[1]) : -1;
    if (E && mi < 0) { toast('Stand on a monster’s tile to fight it.', 'danger'); return; }
    // what this fight does, rising from the tile ("−3 💪 −2 ⚡ −2 ❤️ 🪦"); it replaces the separate Health pop
    if (E && mi >= 0) popAt(pos, fightLabels(mi, { str: Math.min(strengthLeft(), hp), st, damage: f.damage, dies: f.damage >= run.health }), !f.damage);
    fightPopped = true;
    mutate((r) => {
        if (auto) {
            const used = Math.min(strengthLeft(), hp) + ' Strength' + (st ? ' + ' + st + ' Stamina' : '');
            const verb = mi >= 0 && RULE.immortal && RULE.immortal(r, mi) ? 'Fought off' : 'Defeated';
            toast('⚔ ' + verb + ' a ' + hp + ' HP monster (' + used + ')' + (f.damage ? ': lost ' + f.damage + ' Health.' : ', no damage.'),
                f.damage ? 'danger' : 'success');
        }
        spendStamina(r, st);
        r.fights = (r.fights || 0) + 1;
        r.strUsed = (r.strUsed || 0) + Math.min(strengthLeft(), hp);
        r.fightSt = (r.fightSt || 0) + st;
        set(r, 'health', r.health - f.damage);
        const how = (st ? ' using ' + st + ' Stamina' : '') + (f.damage ? ': lost ' + f.damage + ' Health.' : ': no damage.');
        if (mi >= 0 && RULE.immortal && RULE.immortal(r, mi)) {
            // it cannot die: you get past it this time, and it is there again when you come back
            r.beaten = (r.beaten || []).concat(mi);
            r.killedThisRound = true;
            log(r, 'Fought a monster that cannot die (' + E.monsters[mi].hp + ' HP)' + how);
        } else if (mi >= 0) {
            const m = E.monsters[mi];
            r.killed.push(mi);
            if (RULE.kill) RULE.kill(r, mi);
            r.killedThisRound = true;
            const line = E.journalLineOf(mi);
            if (line >= 0) r.journal[line]++;
            log(r, 'Defeated ' + (m.boss ? 'the boss' : 'a monster') + ' (' + m.hp + ' HP)' + how);
        } else {
            log(r, 'Fought a ' + hp + ' HP monster' + how + ' Add it to the journal.');
        }
    });
    closeFight();
}

// Standing on a monster: Strength alone enough resolves itself; otherwise you choose what to spend
function engage() {
    const mi = monsterHere();
    if (mi < 0) return;
    const hp = E.monsters[mi].hp;
    // Strength alone is enough: it just happens. Otherwise you choose Stamina or Health (scrolls can be used first).
    if (strengthLeft() >= hp) { doFight(hp, 0, true); return; }
    openFight(mi);
}

$('finish').addEventListener('click', () => {
    if (run.status === 'finished') return;
    const end = outcome(run);
    const points = run.exit ? questScore(run).total : 0; // only an escape scores
    mutate((r) => { r.status = 'finished'; log(r, 'Quest finished with ' + points + ' points.'); });
    Store.addResult({
        quest: quest.n,
        cls: run.cls,
        score: points,
        result: end,
        exit: run.exit,
        rounds: Math.min(run.round + 1, rounds.length),
        date: new Date().toISOString(),
        run: JSON.parse(JSON.stringify(run)), // the finished game, to look at it again from History
    });
    // a saved result is final: it cannot be undone (and saved a second time)
    undoStack.length = 0;
    redoStack.length = 0;
    renderPanel(); // Your games and Best scores now include this game
    toast('Saved: ' + points + ' points', 'success');
});
// Restart keeps your character: back to the start with its starting stats (no question: Ctrl+Z undoes it)
$('restart').addEventListener('click', () => {
    if (!run.cls) return;
    if (VIEW) {
        // looking at a finished game: back to your game in progress on this quest (never replace it);
        // only when there is none, a new one with that character
        const current = Store.loadRun(quest.n);
        if (!(current && current.cls && current.status !== 'finished')) {
            const fresh = TBF.newRun(quest);
            startOver(fresh, run.cls);
            Store.saveRun(quest.n, fresh);
        }
        location.href = 'play.html?q=' + quest.n;
        return;
    }
    mutate((r) => startOver(r, r.cls));
});

// ---------- Panel: update ----------
// Best escape score on this quest for each character (– when not escaped with it yet)
function renderBestScores() {
    const best = {};
    for (const r of Store.results()) {
        if (r.quest !== quest.n || !r.exit || !r.cls) continue;
        best[r.cls] = Math.max(best[r.cls] || 0, r.score);
    }
    const box = $('best-scores');
    box.replaceChildren();
    for (const [id, c] of Object.entries(TBF.CLASSES)) {
        const row = document.createElement('div');
        row.className = 'kt-kv__row';
        row.innerHTML = '<dt></dt><dd class="kt-num"></dd>';
        row.children[0].textContent = c.name;
        row.children[1].textContent = best[id] !== undefined ? best[id] : '–';
        box.appendChild(row);
    }
}

// This quest's finished games, newest first; a game saved with its map opens read-only
function renderYourGames() {
    const games = Store.results().filter((r) => r.quest === quest.n).reverse();
    const box = $('your-games');
    box.replaceChildren();
    if (!games.length) {
        box.innerHTML = '<div class="kt-text-muted kt-fs-sm">No finished games yet.</div>';
        return;
    }
    const RESULT = { escaped: 'Escaped', died: 'Died', timeout: 'Out of rounds' };
    for (const r of games) {
        const row = document.createElement(r.run ? 'a' : 'div');
        row.className = 'kt-kv__row tbf-game';
        if (r.run) row.href = 'play.html?q=' + quest.n + '&view=' + encodeURIComponent(r.id);
        else row.title = 'Saved before games kept their map: it cannot be shown';
        if (VIEW && VIEW.id === r.id) row.setAttribute('aria-current', 'true');
        row.innerHTML = '<dt></dt><dd class="kt-num"></dd>';
        row.children[0].textContent = new Date(r.date).toLocaleDateString() + ' · ' +
            (r.cls ? TBF.CLASSES[r.cls].name : '–') + ' · ' + (RESULT[r.result] || (r.exit ? 'Escaped' : 'Lost'));
        row.children[1].textContent = r.score;
        box.appendChild(row);
    }
}

function renderPanel() {
    updaters.forEach((u) => u());
    renderBestScores();
    renderYourGames();
    // a saved quest is read-only: the pen & paper counters and fields no longer change it
    const saved = run.status === 'finished';
    for (const el of document.querySelectorAll('#stats button, #items button, #journal button, #exit, #bonus, #weak, #pen-up, #tools button')) el.disabled = saved;
    if (!run.cls) openClassModal();
    $('change-class').disabled = $('restart').disabled = !run.cls;
    $('change-class').hidden = !!VIEW; // a finished game keeps its character
    $('char-title').textContent = run.cls ? TBF.CLASSES[run.cls].name : 'Choose your character';
    $('weak-badge').hidden = !run.weak;
    const items = TBF.itemsLeft(run);
    $('exit-status').textContent = run.exit ? 'Yes' : 'No';
    $('exit-pts').textContent = (run.exit ? TBF.EXIT_BONUS : 0) + ' pts';
    $('items-status').textContent = items;
    $('items-pts').textContent = items + ' pts';
    $('total-pts').textContent = questScore(run).total + ' pts';
    $('weak').checked = run.weak;
    $('exit').checked = run.exit;
    $('bonus').value = run.bonus;

    const over = run.round >= rounds.length;
    const kind = currentKind();
    $('fight-open').disabled = !run.cls || over || run.exit || (E ? monsterHere() < 0 : false);
    $('fight-open').classList.toggle('kt-btn--danger', E ? monsterHere() >= 0 : false);
    const pay = {
        start: '',
        blank: '',
        food: run.foodPaid === false ? '🍞 Food round, no Food: lost 1 Health.' : '',
        torch: '',
        shaded: 'Marked round: check the special rule.',
        mark: 'Marked round: check the special rule.',
        end: 'Last round! Reach the exit now.',
    };
    $('round-pay').textContent = over ? 'The round tracker ran out before you reached the exit.' : pay[kind] || '';
    $('round-pay').className = over ? 'kt-text-danger' : '';
    const need = run.torchNeed || [];
    if (!over && need.length) {
        const parts = [];
        if (need.includes('torch box')) parts.push(run.boxPaid ? 'Torch box: 1 Torch used' : 'Torch box: no Torch');
        if (need.includes('start in shadow')) {
            parts.push(run.torchPending ? 'You start in shadow: choose to use a Torch or play weak'
                : run.shadowPaid ? 'Shadow: 1 Torch used' : 'Shadow: no Torch used');
        }
        $('round-pay').textContent = '🔥 ' + parts.join(' · ') + (run.weak ? '. Only 1 Speed and 1 Strength this round.' : '.');
    }

    renderScrolls();

    $('end-round').disabled = over || !run.cls || run.exit;
    for (const id of ['rest', 'rest-eat', 'long-rest']) $(id).disabled = over || !run.cls || run.exit || acted();
    $('rest-eat').disabled = $('rest-eat').disabled || run.food < 1;

    const sc = questScore(run);
    $('score-total').textContent = sc.total + ' pts';
    $('score-breakdown').textContent = 'Journal ' + sc.journal + ' + exit ' + sc.exit + ' + items left ' + sc.items +
        (sc.bonus ? ' + bonus ' + sc.bonus : '') + (sc.rule ? ' + rule ' + sc.rule : '') + ' = ' + sc.total;
    // When the quest is over, Finish quest takes the place of End round
    const end = outcome(run);
    const done = end || run.status === 'finished';
    // once the quest is over, only Finish quest matters: hide the round's moves and actions
    document.querySelector('.tbf-turn').hidden = !!done;
    $('round-weak').hidden = !run.weak || !!done;
    $('round-pay').hidden = !!done || !$('round-pay').textContent;
    $('round-status').hidden = $('round-pay').hidden && $('round-weak').hidden;
    for (const id of ['rest', 'rest-eat', 'long-rest', 'fight-open']) if (end) $(id).disabled = true;
    $('end-round').hidden = !!done;
    $('finish').hidden = !done;
    $('finish').disabled = run.status === 'finished';
    $('finish').textContent = run.status === 'finished' ? 'Saved ✓' : 'Finish quest';

    // the log card (hidden for now: only filled when it is shown)
    const logEl = $('log');
    if (!logEl.closest('[hidden]')) {
        logEl.replaceChildren();
        const entries = run.log.slice().reverse();
        if (!entries.length) logEl.textContent = 'Nothing yet.';
        for (const e of entries) {
            const d = document.createElement('div');
            d.textContent = 'R' + e.round + ' · ' + e.text;
            logEl.appendChild(d);
        }
    }
    fightPreview();
    $('pen-up').setAttribute('aria-pressed', String(!!run.penUp));
    $('pen-up').classList.toggle('kt-btn--accent', !!run.penUp);
}
