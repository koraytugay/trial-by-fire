// Persistence. Everything goes through this module so localStorage can later be
// swapped for a database without touching the pages.
(function () {
    'use strict';

    const PREFIX = 'tbf:v2:';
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

    window.Store = {
        // In-progress run of one quest (stats, inventory, round, drawing).
        loadRun: (n) => read('run:' + n, null),
        saveRun: (n, run) => write('run:' + n, run),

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
        // by id (not by position: the list can change in another tab)
        deleteResult(id) {
            write('results', read('results', []).filter((r) => r.id !== id));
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
