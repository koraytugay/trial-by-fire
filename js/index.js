(function () {
    'use strict';

    const grid = document.getElementById('quest-grid');
    const filter = document.getElementById('book-filter');
    const summary = document.getElementById('book-summary');

    function el(tag, attrs, children) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (k === 'text') e.textContent = v;
            else e.setAttribute(k, v);
        }
        for (const c of children || []) if (c) e.appendChild(c);
        return e;
    }

    function render(book) {
        const best = Store.bestScores();
        const quests = QUESTS.filter((q) => q.book === book);
        grid.replaceChildren();
        let played = 0;
        for (const q of quests) {
            const run = Store.loadRun(q.n);
            const inProgress = run && run.status === 'playing' && (run.cls || run.strokes.length);
            if (best[q.n] !== undefined) played++;

            const badges = el('div', { class: 'kt-media-card__badges' }, [
                best[q.n] !== undefined ? el('span', { class: 'kt-badge kt-badge--soft-success', text: 'Best ' + best[q.n] }) : null,
                inProgress ? el('span', { class: 'kt-badge kt-badge--soft-info', text: 'In progress' }) : null,
            ]);
            const card = el('a', { class: 'kt-media-card', href: 'play.html?q=' + q.n }, [
                el('div', { class: 'kt-media-card__media' }, [
                    el('img', { src: 'quests/thumbs/' + q.n + '.webp', alt: 'Quest ' + q.n, loading: 'lazy' }),
                    badges,
                ]),
                el('div', { class: 'kt-media-card__body' }, [
                    el('div', { class: 'kt-media-card__title', text: '#' + q.n + ' · ' + q.subtitle }),
                    el('div', { class: 'kt-media-card__subtitle', text: q.cols + '×' + q.rows + ' grid · ' + q.rounds.length + ' rounds' }),
                ]),
            ]);
            grid.appendChild(card);
        }
        summary.textContent = played + ' of ' + quests.length + ' quests completed';
        for (const b of filter.querySelectorAll('button')) {
            const on = Number(b.dataset.book) === book;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
        }
    }

    filter.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-book]');
        if (!b) return;
        const book = Number(b.dataset.book);
        Store.setPref('book', book);
        render(book);
    });

    render(Store.getPref('book', 1));
})();
