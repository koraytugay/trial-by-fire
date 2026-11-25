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

    window.Store = {
        // In-progress run of one quest (stats, inventory, round, drawing).
        loadRun: (n) => read('run:' + n, null),
        saveRun: (n, run) => write('run:' + n, run),
        clearRun: (n) => remove('run:' + n),

        // Finished attempts: { quest, cls, score, exit, rounds, date }
        results: () => read('results', []),
        addResult(result) {
            const all = read('results', []);
            all.push(result);
            write('results', all);
        },
        deleteResult(index) {
            const all = read('results', []);
            all.splice(index, 1);
            write('results', all);
        },
        // best score per quest, counting only escapes (a lost attempt scores 0)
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
