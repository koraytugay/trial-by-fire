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

    // signed in: every save is copied to Supabase too (js/cloud.js; it loads after this file)
    const cloud = (fn) => { if (window.Cloud) fn(window.Cloud); };

    window.Store = {
        // In-progress run of one quest (stats, inventory, round, drawing); savedAt decides which copy is
        // newer when games from several devices are merged
        loadRun: (n) => read('run:' + n, null),
        saveRun(n, run) {
            const saved = Object.assign({}, run, { savedAt: Date.now() });
            cloud((c) => c.pushRun(n, saved));
            return write('run:' + n, saved);
        },

        // Finished attempts: { id, quest, cls, score, result, exit, rounds, date, run }
        // (run: the finished game, to look at it again read-only)
        results: () => read('results', []),
        result: (id) => read('results', []).find((r) => r.id === id) || null,
        addResult(result) {
            const all = read('results', []);
            result.id = result.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            all.push(result);
            write('results', all);
            cloud((c) => c.pushResult(result));
            return result.id;
        },
        // by id (not by position: the list can change in another tab)
        deleteResult(id) {
            write('results', read('results', []).filter((r) => r.id !== id));
            cloud((c) => c.deleteResult(id));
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
        setPref(k, v) {
            cloud((c) => c.pushPref(k, v));
            return write('pref:' + k, v);
        },
        // for js/cloud.js: plain reads and writes, without copying them back to the cloud
        _raw: { read, write },
    };
})();
