// Trial by Fire: rules data and pure game helpers (no DOM).
(function () {
    'use strict';

    const CLASSES = {
        barbarian: { name: 'Barbarian', speed: 3, strength: 5, health: 3, stamina: 10, food: 1, torch: 1, scroll: 0, key: 0 },
        thief:     { name: 'Thief',     speed: 5, strength: 3, health: 3, stamina: 8,  food: 1, torch: 1, scroll: 1, key: 0 },
        wizard:    { name: 'Wizard',    speed: 4, strength: 3, health: 3, stamina: 6,  food: 2, torch: 1, scroll: 2, key: 0 },
        dwarf:     { name: 'Dwarf',     speed: 4, strength: 4, health: 3, stamina: 8,  food: 1, torch: 2, scroll: 1, key: 0 },
    };

    // Boxes printed on the quest sheet: 6 Speed, 6 Strength, 8 Health, 20 Stamina, 4 slots per item.
    const LIMITS = { speed: 6, strength: 6, health: 8, stamina: 20, food: 4, torch: 4, scroll: 4, key: 4 };

    const STATS = [
        { id: 'speed', label: 'Speed', icon: '🥾' },
        { id: 'strength', label: 'Strength', icon: '✊' },
        { id: 'health', label: 'Health', icon: '❤️' },
        { id: 'stamina', label: 'Stamina', icon: '⚡' },
    ];
    const ITEMS = [
        { id: 'food', label: 'Food', icon: '🍞' },
        { id: 'torch', label: 'Torch', icon: '🔥' },
        { id: 'scroll', label: 'Scroll', icon: '📜' },
        { id: 'key', label: 'Key', icon: '🔑' },
    ];

    const ROUND_KINDS = {
        start: 'Start',
        blank: 'No action',
        food: 'Food: eat 1 or lose 1 Health',
        torch: 'Torch: use 1 or play with 1 Speed / 1 Strength',
        shaded: 'Marked round (see the quest rule)',
        mark: 'Marked round (see the quest rule)',
        end: 'Last round',
    };

    const EXIT_BONUS = 10;

    function newRun(quest) {
        return {
            v: 1,
            quest: quest.n,
            cls: null,
            speed: 0, strength: 0, health: 0, stamina: 0,
            food: 0, torch: 0, scroll: 0, key: 0,
            round: 0,          // index into quest.rounds
            weak: false,       // 1 Speed / 1 Strength this round (no torch)
            moveBase: 0,       // path steps taken before this round started
            journal: quest.journal.map(() => 0),
            exit: false,
            bonus: 0,
            strokes: [],
            penUp: false,      // next path tap starts a new line (teleport)
            extra: 0,          // moves bought with Stamina this round
            taken: [],         // "c,r" of collected items (quests with a tile map)
            opened: [],        // "c,r" of doors opened with a key
            killed: [],        // indexes of defeated monsters
            killedThisRound: false,
            log: [],
            status: 'playing', // playing | finished
            startedAt: new Date().toISOString(),
        };
    }

    function applyClass(run, clsId) {
        const c = CLASSES[clsId];
        run.cls = clsId;
        for (const k of ['speed', 'strength', 'health', 'stamina', 'food', 'torch', 'scroll', 'key']) run[k] = c[k];
        return run;
    }

    function clamp(run, k, v) {
        return Math.max(0, Math.min(LIMITS[k], v));
    }

    function itemsLeft(run) {
        return run.food + run.torch + run.scroll + run.key;
    }

    function score(run, quest) {
        const journal = quest.journal.reduce((s, m, i) => s + m * (run.journal[i] || 0), 0);
        const exit = run.exit ? EXIT_BONUS : 0;
        const items = itemsLeft(run);
        const bonus = Number(run.bonus) || 0;
        return { journal, exit, items, bonus, total: journal + exit + items + bonus };
    }

    // Combat: attack = strength (+ stamina). Monster always dies; shortfall is lost as Health.
    function fight(strength, staminaSpent, hp) {
        const attack = strength + staminaSpent;
        return { attack, damage: Math.max(0, hp - attack) };
    }

    // Moves walked: every path point after the first of a line is one step to the next square
    // (a 2x2 boss counts as one square, so its tiles are not one tile apart).
    function pathSteps(strokes, cost) {
        let n = 0;
        for (const s of strokes) {
            if (s.t !== 'path') continue;
            for (let i = 1; i < s.cells.length; i++) n += cost ? cost(s.cells[i - 1], s.cells[i]) : 1;
        }
        return n;
    }

    window.TBF = { CLASSES, LIMITS, STATS, ITEMS, ROUND_KINDS, EXIT_BONUS, newRun, applyClass, clamp, itemsLeft, score, fight, pathSteps };
})();
