// Play page, part 2 of 3: the panels and pop-ups: character choice, counters (pen & paper quests),
// One more move, scrolls, fight, Finish / Restart / Change character, and drawing the right rail.
'use strict';

// ---------- Panel: build once ----------
// A labelled value. With map rules it is status only; otherwise it has − / + buttons.
const EDITABLE = !E;
function counter(label, icon, get, onChange, suffix) {
    const row = document.createElement('div');
    row.className = 'tbf-counter';
    const btn = (aria, t) => EDITABLE ? '<button class="kt-btn kt-btn--sm kt-btn--icon" type="button" aria-label="' + aria + '">' + t + '</button>' : '';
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
        '<div class="tbf-class__stats"></div><div class="tbf-class__items"></div><span class="kt-btn kt-btn--primary kt-btn--block"></span>';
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
    img.src = 'quests/journal/' + quest.n + '-' + i + '.webp';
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
$('extra-move').addEventListener('click', () => {
    if (run.stamina < 1) { toast('No Stamina left', 'danger'); return; }
    if (RULE.noMoveStamina) { toast('In this quest Stamina is only for fighting.', 'danger'); return; }
    if (torchFirst()) return;
    mutate((r) => {
        spendStamina(r, 1);
        r.extra = (r.extra || 0) + 1;
        log(r, 'Spent 1 Stamina for 1 extra move.');
    });
});
$('rest').addEventListener('click', () => rest('rest'));
$('rest-eat').addEventListener('click', () => rest('eat'));
$('long-rest').addEventListener('click', () => rest('long'));

// ---------- Scrolls ----------
// The scroll effects: button text, what it gives, and the full description (log, tooltip)
const SCROLL_EFFECTS = [
    { id: 'health', name: 'Restore Health', gives: '+1 ❤️', label: 'Restore 1 Health' },
    { id: 'stamina', name: 'Restore Stamina', gives: '+2 ⚡', label: 'Restore 2 Stamina' },
    { id: 'strength', name: 'Gain Strength', gives: '+1 ✊', label: 'Gain 1 Strength' },
    { id: 'speed', name: 'Gain Speed', gives: '+1 🥾', label: 'Gain 1 Speed' },
    { id: 'food', name: 'Turn into Food', gives: '+1 🍞', label: 'Turn into a Food' },
    { id: 'torch', name: 'Turn into Torch', gives: '+1 🔥', label: 'Turn into a Torch' },
    { id: 'key', name: 'Turn into Key', gives: '+1 🔑', label: 'Turn into a Key' },
    { id: 'kill', name: 'Kill a monster', gives: '💀 tap it', label: 'Instantly kill a monster (not a boss)', target: true },
    { id: 'teleport', name: 'Teleport', gives: '✨ tap a visited tile', label: 'Teleport to a tile you have already been on', target: true },
    { id: 'phase', name: 'Walk through walls', gives: '🧱 this round', label: 'Walk through walls this round' },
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
            rn.killedThisRound = true;
            if (RULE.kill) RULE.kill(rn, i); // e.g. its tile turns to spikes or a wall
            const line = E.journalLineOf(i);
            if (line >= 0) rn.journal[line]++;
            log(rn, 'Used a scroll: destroyed a monster (' + E.monsters[i].hp + ' HP).');
        });
        // keep going: tap the next monster while scrolls last (Cancel to stop)
        if (run.scroll > 0 && killable().length) {
            $('target-text').textContent = '📜 Tap the next monster to destroy, or Cancel. ' + run.scroll + ' scroll' + (run.scroll > 1 ? 's' : '') + ' left.';
            renderInk();
            return;
        }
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
    b.className = 'kt-btn kt-btn--sm';
    b.dataset.fx = fx.id;
    b.title = fx.label + ' (uses 1 scroll)';
    b.innerHTML = '<span></span><span></span>';
    b.children[0].textContent = fx.name;
    b.children[1].textContent = fx.gives;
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

// Fight pop-up. On a quest with map rules the monster's HP is known and fixed.
function monsterHere() {
    const pos = here(run);
    return E && pos ? E.livingMonsterAt(run, pos[0], pos[1]) : -1;
}
// Fight state while the pop-up is open
const fight = { hp: 3, st: 0 };

// Show the monster's own picture, cut out of the map
function showSprite(mi) {
    const el = $('fight-sprite');
    if (mi < 0) { el.setAttribute('style', ''); el.hidden = true; return; }
    const cells = E.monsters[mi].cells;
    const xs = cells.map((p) => p[0]), ys = cells.map((p) => p[1]);
    const x = G.x0 + Math.min(...xs) * G.cw, y = G.y0 + Math.min(...ys) * G.ch;
    const w = (Math.max(...xs) - Math.min(...xs) + 1) * G.cw, h = (Math.max(...ys) - Math.min(...ys) + 1) * G.ch;
    const size = 72, k = size / Math.max(w, h);
    el.hidden = false;
    el.style.width = Math.round(w * k) + 'px';
    el.style.height = Math.round(h * k) + 'px';
    el.style.backgroundImage = 'url(' + $('map-img').getAttribute('src') + ')';
    el.style.backgroundSize = Math.round(W * k) + 'px ' + Math.round(H * k) + 'px';
    el.style.backgroundPosition = -Math.round(x * k) + 'px ' + -Math.round(y * k) + 'px';
}

function openFight() {
    const mi = monsterHere();
    if (mi >= 0) fight.hp = E.monsters[mi].hp;
    const boss = mi >= 0 && E.monsters[mi].boss;
    $('fight-title').textContent = boss ? '⚔ Boss fight' : '⚔ Fight';
    $('fight-name').textContent = mi >= 0 ? (boss ? 'Boss' : 'Monster') + ' with ' + fight.hp + ' HP' : 'A monster';
    $('fight-sub').textContent = 'It always dies. If your attack is lower than its HP, you lose the difference in Health.';
    showSprite(mi);
    // suggest exactly the Stamina that avoids damage
    fight.st = Math.max(0, Math.min(run.stamina, fight.hp - strengthLeft()));
    fightPreview();
    $('fight-modal').classList.add('is-open');
    setTimeout(() => $('fight-go').focus(), 0);
}
function closeFight() { $('fight-modal').classList.remove('is-open'); }
$('fight-open').addEventListener('click', () => { if (!torchFirst()) openFight(); });
$('fight-modal').addEventListener('click', (e) => {
    if (e.target === $('fight-modal') || e.target.closest('[data-close]')) closeFight();
});

// Fight helper
function fightPreview() {
    fight.st = Math.max(0, Math.min(fight.st, run.stamina));
    const hp = fight.hp, st = fight.st, str = strengthLeft();
    const f = TBF.fight(str, st, hp);
    $('fight-attack').textContent = f.attack;
    const usedNote = run.strUsed ? ' (' + run.strUsed + ' already used this round)' : run.weak ? ' (weak round)' : '';
    $('fight-attack-sub').textContent = 'Strength ' + str + usedNote + (st ? ' + ' + st + ' Stamina' : '');
    $('fight-hp').textContent = hp;
    $('fight-stamina').textContent = st;
    $('fight-st-have').textContent = '(you have ' + run.stamina + ')';
    $('fight-st-minus').disabled = st <= 0;
    $('fight-st-plus').disabled = st >= run.stamina;
    const after = run.health - f.damage;
    let text, tone;
    if (!f.damage) { text = '✓ The monster dies. You take no damage.'; tone = 'success'; }
    else if (after > 0) { text = 'The monster dies. You lose ' + f.damage + ' Health (' + run.health + ' → ' + after + ').'; tone = 'warning'; }
    else { text = '💀 The monster dies, but you lose ' + f.damage + ' Health (' + run.health + ' → 0) and die.'; tone = 'danger'; }
    if (f.damage && run.stamina > st) text += ' Add Stamina to take less damage.';
    $('fight-result').textContent = text;
    $('fight-result').className = 'kt-alert kt-alert--' + tone;
    $('fight-go').textContent = (tone === 'danger' ? 'Fight anyway' : 'Fight') + (st ? ' (−' + st + ' ⚡)' : '');
    $('fight-scroll').hidden = !(run.scroll > 0);
    return { hp, st, f };
}
$('fight-st-minus').addEventListener('click', () => { fight.st--; fightPreview(); });
$('fight-st-plus').addEventListener('click', () => { fight.st++; fightPreview(); });
$('fight-hp-minus').addEventListener('click', () => { fight.hp = Math.max(0, fight.hp - 1); fightPreview(); });
$('fight-hp-plus').addEventListener('click', () => { fight.hp++; fightPreview(); });
// Resolve the fight against the monster you stand on, with `st` extra Stamina
// What a fight against `hp` would cost now: Strength left first, then only the Stamina needed
// to take no damage (all of it if that is not enough); the rest is lost as Health.
function fightPlan(hp) {
    const str = strengthLeft();
    const st = RULE.noFightStamina ? 0 : Math.min(run.stamina, Math.max(0, hp - str)); // some quests: no Stamina in fights
    const damage = Math.max(0, hp - str - st);
    return { hp, str: Math.min(str, hp), st, damage, win: damage === 0, dies: damage >= run.health };
}

function doFight(hp, st, auto) {
    const f = TBF.fight(strengthLeft(), st, hp);
    if (st > run.stamina) { toast('Not enough Stamina', 'danger'); return; }
    const pos = here(run);
    const mi = E && pos ? E.livingMonsterAt(run, pos[0], pos[1]) : -1;
    if (E && mi < 0) { toast('Stand on a monster’s tile to fight it.', 'danger'); return; }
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
$('fight-go').addEventListener('click', () => doFight(fight.hp, fight.st, false));

// Standing on a monster: if your Strength left this round is enough, it simply dies;
// otherwise the fight pop-up asks how much Stamina to add.
function engage() {
    const mi = monsterHere();
    if (mi < 0) return;
    // no questions: Strength first, then the Stamina needed (scrolls can be used before stepping on it)
    const plan = fightPlan(E.monsters[mi].hp);
    doFight(plan.hp, plan.st, true);
}

// "Use a scroll first": close the fight, open the scrolls; the fight comes back afterwards
$('fight-scroll').addEventListener('click', () => { closeFight(); toast('📜 Pick a scroll effect on the right.'); });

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
    toast('Saved: ' + points + ' points', 'success');
});
// Restart keeps your character: back to the start with its starting stats
$('restart').addEventListener('click', () => {
    if (!run.cls) return;
    if (VIEW) { // looking at a finished game: start a new run with that character, no question
        const fresh = TBF.newRun(quest);
        startOver(fresh, run.cls);
        Store.saveRun(quest.n, fresh);
        location.href = 'play.html?q=' + quest.n;
        return;
    }
    if (!confirm('Start this quest over as ' + TBF.CLASSES[run.cls].name + '?')) return;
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
        food: run.foodPaid === false ? '🍞 Food round, no Food: lost 1 Health.' : '🍞 Food round: 1 Food eaten.',
        torch: 'Torch round.',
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

    $('extra-move').disabled = over || !run.cls || run.stamina < 1 || run.exit || !!run.resting || !!RULE.noMoveStamina;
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
    for (const id of ['rest', 'rest-eat', 'long-rest', 'extra-move', 'fight-open']) if (end) $(id).disabled = true;
    $('end-round').hidden = !!done;
    $('finish').hidden = !done;
    $('finish').disabled = run.status === 'finished';
    $('finish').textContent = run.status === 'finished' ? 'Saved ✓' : 'Finish quest';

    const logEl = $('log');
    logEl.replaceChildren();
    const entries = run.log.slice().reverse();
    if (!entries.length) logEl.textContent = 'Nothing yet.';
    for (const e of entries) {
        const d = document.createElement('div');
        d.textContent = 'R' + e.round + ' · ' + e.text;
        logEl.appendChild(d);
    }
    fightPreview();
    $('pen-up').setAttribute('aria-pressed', String(!!run.penUp));
    $('pen-up').classList.toggle('kt-btn--accent', !!run.penUp);
}
