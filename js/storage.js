// Persistence. Everything goes through this module so localStorage can later be
// swapped for a database without touching the pages.
(function () {
    'use strict';

    const PREFIX = 'tbf:v2:';
    // Data saved by earlier versions is dropped (we started fresh in v2)
    try {
        for (const k of Object.keys(localStorage)) if (k.startsWith('tbf:v1:')) localStorage.removeItem(k);
    } catch (e) { /* storage not available */ }

    function read(key, fallback) {
        try {
            const v = localStorage.getItem(PREFIX + key);
            return v ? JSON.parse(v) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function write(key, value) {
        try {
            localStorage.setItem(PREFIX + key, JSON.stringify(value));
            return true;
        } catch (e) {
            console.warn('Could not save', key, e);
            return false;
        }
    }

    function remove(key) {
        try { localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
    }

    // Games finished before results kept their map: the quest's saved run is still the finished game
    // when nothing was played on that quest since. Attach it to that quest's latest result (once).
    (function recoverFinishedGames() {
        const all = read('results', []);
        let changed = false;
        all.forEach((r, i) => { if (!r.id) { r.id = 'old' + i + '-' + Date.parse(r.date || 0).toString(36); changed = true; } });
        const latest = {};
        for (const r of all) if (!latest[r.quest] || r.date > latest[r.quest].date) latest[r.quest] = r;
        for (const r of Object.values(latest)) {
            if (r.run) continue;
            const run = read('run:' + r.quest, null);
            if (run && run.status === 'finished' && run.cls === r.cls) { r.run = run; changed = true; }
        }
        if (changed) write('results', all);
    })();

    window.Store = {
        // In-progress run of one quest (stats, inventory, round, drawing).
        loadRun: (n) => read('run:' + n, null),
        saveRun: (n, run) => write('run:' + n, run),
        clearRun: (n) => remove('run:' + n),

        // Finished attempts: { id, quest, cls, score, result, exit, rounds, date, run }
        // (run: the finished game, to look at it again read-only)
        results: () => read('results', []),
        result: (id) => read('results', []).find((r) => r.id === id) || null,
        addResult(result) {
            const all = read('results', []);
            result.id = result.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            all.push(result);
            write('results', all);
            return result.id;
        },
        deleteResult(index) {
            const all = read('results', []);
            all.splice(index, 1);
            write('results', all);
        },
        // best score per quest, counting only escapes (a lost attempt scores 0)
        bestScores() {
            const best = {};
            for (const r of read('results', [])) {
                if (!r.exit) continue;
                if (best[r.quest] === undefined || r.score > best[r.quest]) best[r.quest] = r.score;
            }
            return best;
        },

        getPref: (k, fallback) => read('pref:' + k, fallback),
        setPref: (k, v) => write('pref:' + k, v),
    };
})();
