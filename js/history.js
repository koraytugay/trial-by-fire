// History page: every finished game, newest first (open one to look at it, or delete it)
(function () {
    'use strict';
    const byN = Object.fromEntries(QUESTS.map((q) => [q.n, q]));
    const only = null; // History always shows all games (a quest's own games are on its page)

    function render() {
        const results = Store.results().map((r, i) => Object.assign({ i }, r)).filter((r) => !only || r.quest === only).reverse();
        const best = Store.bestScores();
        const stats = document.getElementById('stats');
        stats.innerHTML = '';
        const escaped = results.filter((r) => r.exit).length;
        const tiles = only
            ? [['Attempts', results.length], ['Escapes', escaped], ['Best score', best[only] !== undefined ? best[only] : '–']]
            : [['Attempts', results.length], ['Quests escaped', Object.keys(best).length + ' / ' + QUESTS.length], ['Escapes', escaped]];
        for (const [label, v] of tiles) {
            const s = document.createElement('div');
            s.className = 'kt-stat';
            s.innerHTML = '<div class="kt-stat__value"></div><div class="kt-stat__label"></div>';
            s.firstChild.textContent = v;
            s.lastChild.textContent = label;
            stats.appendChild(s);
        }

        const box = document.getElementById('results');
        if (!results.length) {
            box.innerHTML = '<div class="kt-empty"><div class="kt-empty__icon">🔥</div><div class="kt-empty__title">No finished quests yet</div><p>Pick a quest and press "Finish quest" when you are done.</p></div>';
            return;
        }
        const wrap = document.createElement('div');
        wrap.className = 'kt-table-wrap';
        wrap.innerHTML = '<table class="kt-table kt-table--hover"><thead><tr><th>Date</th><th>Quest</th><th>Class</th><th class="kt-num">Rounds</th><th>Result</th><th class="kt-num">Score</th><th></th></tr></thead><tbody></tbody></table>';
        const tbody = wrap.querySelector('tbody');
        for (const r of results) {
            const q = byN[r.quest];
            const tr = document.createElement('tr');
            const cells = [
                new Date(r.date).toLocaleDateString(),
                null,
                r.cls ? TBF.CLASSES[r.cls].name : '–',
                r.rounds,
                ({ escaped: 'Escaped', died: 'Died', timeout: 'Out of rounds' })[r.result] || (r.exit ? 'Escaped' : 'Lost'),
                r.score,
            ];
            cells.forEach((v, ci) => {
                const td = document.createElement('td');
                if (ci === 1) {
                    // the quest name opens this game (read-only) when it was saved with its map;
                    // older games were saved without it, so they are plain text
                    const name = '#' + r.quest + (q ? ' · ' + q.subtitle : '');
                    if (r.run) {
                        const a = document.createElement('a');
                        a.href = 'play.html?q=' + r.quest + '&view=' + encodeURIComponent(r.id);
                        a.textContent = name;
                        td.appendChild(a);
                    } else {
                        td.textContent = name;
                        td.title = 'Saved before games kept their map: it cannot be shown';
                    }
                } else td.textContent = v;
                if (ci === 3 || ci === 5) td.className = 'kt-num';
                tr.appendChild(td);
            });
            const td = document.createElement('td');
            td.className = 'kt-align-right';
            const del = document.createElement('button');
            del.className = 'kt-btn kt-btn--ghost kt-btn--sm';
            del.type = 'button';
            del.textContent = 'Delete';
            del.addEventListener('click', () => {
                if (confirm('Delete this attempt?')) { Store.deleteResult(r.id); render(); }
            });
            td.appendChild(del);
            tr.appendChild(td);
            tbody.appendChild(tr);
        }
        box.replaceChildren(wrap);
    }
    render();
})();
