// Persistence: finished games and preferences live in the database (Supabase, supabase/schema.sql), in your
// account. A game in progress is NOT sent to the database: it stays in this browser (localStorage, per account)
// until it is finished, and only then the result goes to the database.
// The page loads the account once (Store.boot waits for it) and keeps it in memory. Signed out, the page asks you to sign in.
// The page can only call the database functions in schema.sql (the tables themselves are closed).
//
// Tests run the same Store on a stand-in kept in the browser's storage (window.TBF_TEST, set by
// tests/run.js), so they never touch the real database.
(function () {
    'use strict';

    const URL_ = 'https://uowppppahaisdtwoalyj.supabase.co';
    const KEY = 'sb_publishable_ijSmteLMoUxbANHx48nXrA_R6UTE9tD'; // public by design: it can only call those functions
    const SESSION_KEY = 'tbf:session'; // { token, name }: who is signed in on this browser

    // everything of the signed-in account: { run: { quest: run }, result: { id: result }, pref: { key: value } }
    let data = { run: {}, result: {}, pref: {} };
    let session = null;

    // ---------- the backend: the database, or the tests' stand-in ----------
    async function rpc(fn, args) {
        const res = await fetch(URL_ + '/rest/v1/rpc/' + fn, {
            method: 'POST',
            headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify(args),
        });
        const text = await res.text();
        const body = text ? JSON.parse(text) : null;
        if (!res.ok) throw new Error((body && body.message) || res.statusText);
        return body;
    }
    const TEST = !!window.TBF_TEST;
    const backend = TEST ? {
        // the tests' stand-in: the browser's storage, under the keys the tests set up and read
        load() {
            const out = { run: {}, result: {}, pref: {} };
            for (const k of Object.keys(localStorage)) {
                const v = JSON.parse(localStorage.getItem(k));
                if (k.startsWith('tbf:v2:run:')) out.run[k.slice(11)] = v;
                else if (k.startsWith('tbf:v2:pref:')) out.pref[k.slice(12)] = v;
                else if (k === 'tbf:v2:results') for (const r of v) out.result[r.id] = r;
            }
            return Promise.resolve(out);
        },
        put(kind, key, value) {
            if (kind === 'result') localStorage.setItem('tbf:v2:results', JSON.stringify(byDate()));
            else localStorage.setItem('tbf:v2:' + kind + ':' + key, JSON.stringify(value));
            return Promise.resolve();
        },
        remove() { localStorage.setItem('tbf:v2:results', JSON.stringify(byDate())); return Promise.resolve(); },
        one: () => Promise.resolve(null), // (the tests' load() already has the whole result)
    } : {
        async load() {
            const out = { run: localRuns(), result: {}, pref: {} };
            for (const r of await rpc('tbf_get', { p_token: session.token })) if (r.kind !== 'run') out[r.kind][r.key] = r.data; // (runs saved by earlier versions are ignored)
            return out;
        },
        put: (kind, key, value) => rpc('tbf_put', { p_token: session.token, p_kind: kind, p_key: String(key), p_data: value }),
        remove: (kind, key) => rpc('tbf_delete', { p_token: session.token, p_kind: kind, p_key: String(key) }),
        one: (id) => rpc('tbf_get_result', { p_token: session.token, p_key: String(id) }), // a finished game with its map
    };
    const send = (p, what) => p.catch((e) => console.warn('[store] could not save ' + what + ':', e.message));

    // a game in progress: kept in this browser only, written on every change (no network)
    const runKey = (n) => 'tbf:run:' + (session ? session.name : '') + ':' + n;
    function localRuns() {
        const out = {};
        const prefix = runKey('');
        try {
            for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = JSON.parse(localStorage.getItem(k));
        } catch (e) { /* unreadable: no games in progress */ }
        return out;
    }
    function queueRun(n) {
        if (TEST) { backend.put('run', n, data.run[n]); return; }
        try { localStorage.setItem(runKey(n), JSON.stringify(data.run[n])); } catch (e) { console.warn('[store] could not keep game ' + n + ':', e.message); }
    }

    // The account's results (without their maps) and prefs are kept for this tab, so moving between pages
    // does not download them again. Any change below updates it.
    const cacheKey = () => 'tbf:cache:' + (session ? session.name : '');
    const light = (r) => { if (!r.run) return r; const l = Object.assign({}, r, { hasRun: true }); delete l.run; return l; };
    function writeCache() {
        if (TEST) return;
        const result = {};
        for (const [id, r] of Object.entries(data.result)) result[id] = light(r);
        try { sessionStorage.setItem(cacheKey(), JSON.stringify({ result, pref: data.pref })); } catch (e) { /* too big or blocked: just fetched again */ }
    }
    function readCache() {
        try { const c = JSON.parse(sessionStorage.getItem(cacheKey())); return c && { run: localRuns(), result: c.result, pref: c.pref }; } catch (e) { return null; }
    }
    // load the account (or take this tab's copy); a game opened with ?view=<id> comes complete
    async function loadAccount(fresh) {
        const d = (!fresh && readCache()) || await backend.load();
        const view = new URLSearchParams(location.search).get('view');
        if (view && d.result[view] && !d.result[view].run && d.result[view].hasRun) {
            const full = await backend.one(view);
            if (full) d.result[view] = full;
        }
        data = d;
        writeCache();
    }

    const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
    const byDate = () => Object.values(data.result).sort((a, b) => String(a.date).localeCompare(String(b.date)));

    window.Store = {
        // The game in progress of one quest (stats, inventory, round, drawing)
        loadRun: (n) => copy(data.run[n]) || null,
        saveRun(n, run) { data.run[n] = copy(run); queueRun(n); return true; },

        // Finished games: { id, quest, cls, score, result, exit, rounds, date, run } (run: to look at it again)
        results: () => copy(byDate()),
        result: (id) => copy(data.result[id]) || null,
        addResult(result) {
            result.id = result.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            data.result[result.id] = copy(result);
            writeCache();
            send(backend.put('result', result.id, result), 'a finished game');
            return result.id;
        },
        deleteResult(id) {
            delete data.result[id];
            writeCache();
            send(backend.remove('result', id), 'a deletion');
        },
        // best score per quest, counting only escapes (a lost attempt scores 0)
        bestScores() {
            const best = {};
            for (const r of Object.values(data.result)) {
                if (!r.exit) continue;
                if (best[r.quest] === undefined || r.score > best[r.quest]) best[r.quest] = r.score;
            }
            return best;
        },

        getPref: (k, fallback) => (data.pref[k] === undefined ? fallback : copy(data.pref[k])),
        setPref(k, v) {
            if (JSON.stringify(data.pref[k]) === JSON.stringify(v)) return true;
            data.pref[k] = copy(v);
            writeCache();
            send(backend.put('pref', k, v), 'a preference');
            return true;
        },

        get user() { return session; },
        // Load the account's games, then run the page's scripts in order. Signed out: the sign-in window first.
        boot(scripts) {
            const run = () => {
                for (const src of scripts) {
                    const s = document.createElement('script');
                    s.src = src;
                    s.async = false; // in order, like the plain script tags they replace
                    document.body.appendChild(s);
                }
            };
            if (TEST) { backend.load().then((d) => { data = d; run(); }); return; }
            try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { session = null; }
            renderAccount();
            if (!session) { signIn(run); return; }
            loadAccount(false).then(run).catch((e) => {
                // the session ended (signed out elsewhere, or the database was reset): sign in again
                console.warn('[store]', e.message);
                forget();
                signIn(run);
            });
        },
    };

    // ---------- signing in and out ----------
    function forget() {
        session = null;
        try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
        renderAccount();
    }
    function signIn(then) {
        let m = document.getElementById('account-modal');
        if (!m) {
            m = document.createElement('div');
            m.className = 'kt-modal kt-modal--sm';
            m.id = 'account-modal';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.innerHTML =
                '<div class="kt-modal__dialog"><form class="kt-modal__body kt-stack" style="--kt-gap: var(--kt-space-3)">' +
                '<h2 class="kt-modal__title">Sign in</h2>' +
                '<p class="kt-text-secondary kt-fs-sm kt-m-0">Your games are kept in your account, on every device.</p>' +
                '<label class="kt-stack" style="--kt-gap: 4px">Username<input class="kt-input" id="account-name" autocomplete="username" required pattern="[A-Za-z0-9_.\\-]{3,30}" title="3 to 30 letters, digits, . _ -"></label>' +
                '<label class="kt-stack" style="--kt-gap: 4px">Password<input class="kt-input" id="account-pass" type="password" autocomplete="current-password" required minlength="6"></label>' +
                '<div class="kt-text-danger kt-fs-sm" id="account-error" hidden></div>' +
                '<div class="kt-cluster" style="--kt-gap: var(--kt-space-2)">' +
                '<button class="kt-btn" type="submit" data-mode="in">Sign in</button>' +
                '<button class="kt-btn" type="submit" data-mode="up">Create account</button></div>' +
                '</form></div>';
            document.body.appendChild(m);
        }
        m.querySelector('form').onsubmit = async (e) => {
            e.preventDefault();
            const up = e.submitter && e.submitter.dataset.mode === 'up';
            const name = m.querySelector('#account-name').value.trim().toLowerCase(), pass = m.querySelector('#account-pass').value;
            const err = m.querySelector('#account-error');
            err.hidden = true;
            try {
                const token = await rpc(up ? 'tbf_sign_up' : 'tbf_sign_in', { p_name: name, p_pass: pass });
                session = { token, name };
                localStorage.setItem(SESSION_KEY, JSON.stringify(session));
                await loadAccount(true);
                m.classList.remove('is-open');
                renderAccount();
                if (then) then(); else location.reload();
            } catch (x) {
                err.textContent = x.message;
                err.hidden = false;
            }
        };
        m.classList.add('is-open');
        setTimeout(() => m.querySelector('#account-name').focus(), 0);
    }
    async function signOut() {
        try { sessionStorage.removeItem(cacheKey()); } catch (e) { /* ignore */ }
        try { await rpc('tbf_sign_out', { p_token: session.token }); } catch (e) { /* signed out here anyway */ }
        forget();
        location.reload();
    }
    // the account in the nav: your name (click to sign out), or Sign in
    function renderAccount() {
        const nav = document.querySelector('nav.kt-nav');
        if (!nav || TEST) return;
        let a = document.getElementById('account-link');
        if (!a) {
            a = document.createElement('a');
            a.className = 'kt-nav__link';
            a.id = 'account-link';
            a.href = '#';
            a.addEventListener('click', (e) => { e.preventDefault(); session ? (confirm('Sign out of ' + session.name + '?') && signOut()) : signIn(); });
            nav.appendChild(a);
        }
        a.textContent = session ? '☁ ' + session.name : 'Sign in';
        a.title = session ? 'Signed in: your games are kept in your account. Click to sign out.' : 'Sign in';
    }
})();
