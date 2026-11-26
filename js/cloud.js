// Saving games in Supabase (supabase/schema.sql): an account is a username and a password, no email.
// The page keeps working from localStorage (js/storage.js); when you are signed in, every save is copied
// to your account in the background, and games saved on other devices are merged in when a page opens.
// The page can only call the database functions in schema.sql (the tables themselves are closed).
(function () {
    'use strict';

    const URL_ = 'https://uowppppahaisdtwoalyj.supabase.co';
    const KEY = 'sb_publishable_ijSmteLMoUxbANHx48nXrA_R6UTE9tD'; // public by design: it can only call those functions
    if (!window.Store) return;
    const raw = Store._raw;
    let session = raw.read('cloud', null); // { token, name } while signed in on this browser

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
    const put = (kind, key, data) => rpc('tbf_put', { p_token: session.token, p_kind: kind, p_key: String(key), p_data: data });

    // ---------- writing: copies of what Store saves ----------
    const pendingRuns = {}; // quest -> timer: a game in progress is saved on every action, so batch it
    function pushRun(n, run) {
        if (!session) return;
        clearTimeout(pendingRuns[n]);
        pendingRuns[n] = setTimeout(() => put('run', n, run).catch((e) => console.warn('[cloud] run', e.message)), 1500);
    }
    const pushResult = (r) => session && put('result', r.id, r).catch((e) => console.warn('[cloud] result', e.message));
    const pushPref = (k, v) => session && put('pref', k, v).catch((e) => console.warn('[cloud] pref', e.message));
    const deleteResult = (id) => session && rpc('tbf_delete', { p_token: session.token, p_kind: 'result', p_key: id }).catch((e) => console.warn('[cloud] delete', e.message));

    // ---------- reading: merge what was saved elsewhere ----------
    // Results: the union (by id). Runs: the newer one (savedAt) wins. Prefs: kept here when set, else taken.
    // Everything this browser has that the account has not is uploaded.
    async function sync() {
        const rows = await rpc('tbf_get', { p_token: session.token });
        const remote = { run: {}, result: {}, pref: {} };
        for (const r of rows) remote[r.kind][r.key] = r.data;
        let changed = false;

        const results = Store.results();
        const have = new Set(results.map((r) => r.id));
        for (const [id, r] of Object.entries(remote.result)) if (!have.has(id)) { results.push(r); changed = true; }
        if (changed) { results.sort((a, b) => String(a.date).localeCompare(String(b.date))); raw.write('results', results); }
        for (const r of results) if (!remote.result[r.id]) await put('result', r.id, r);

        for (const q of questNumbers()) {
            const mine = Store.loadRun(q), theirs = remote.run[q];
            if (theirs && (!mine || (theirs.savedAt || 0) > (mine.savedAt || 0))) { raw.write('run:' + q, theirs); changed = true; }
            else if (mine && (!theirs || (mine.savedAt || 0) > (theirs.savedAt || 0))) await put('run', q, mine);
        }

        for (const k of ['lastClass', 'lastQuest']) {
            const mine = raw.read('pref:' + k, undefined);
            if (mine === undefined && remote.pref[k] !== undefined) { raw.write('pref:' + k, remote.pref[k]); changed = true; }
            else if (mine !== undefined && remote.pref[k] === undefined) await put('pref', k, mine);
        }

        // something new came in: show it (once per page load)
        if (changed && !sessionStorage.getItem('tbf:synced')) {
            sessionStorage.setItem('tbf:synced', '1');
            location.reload();
        }
    }
    function questNumbers() {
        if (window.QUESTS) return window.QUESTS.map((q) => q.n);
        const out = [];
        for (const b of [100, 200, 300]) for (let i = 1; i <= 48; i++) out.push(b + i);
        return out;
    }

    // ---------- signing in and out ----------
    function accountDialog() {
        let m = document.getElementById('account-modal');
        if (m) return m;
        m = document.createElement('div');
        m.className = 'kt-modal kt-modal--sm';
        m.id = 'account-modal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML =
            '<div class="kt-modal__dialog"><form class="kt-modal__body kt-stack" style="--kt-gap: var(--kt-space-3)">' +
            '<h2 class="kt-modal__title">Sign in</h2>' +
            '<p class="kt-text-secondary kt-fs-sm kt-m-0">Keep your games in your account, on every device.</p>' +
            '<label class="kt-stack" style="--kt-gap: 4px">Username<input class="kt-input" id="account-name" autocomplete="username" required pattern="[A-Za-z0-9_.\\-]{3,30}" title="3 to 30 letters, digits, . _ -"></label>' +
            '<label class="kt-stack" style="--kt-gap: 4px">Password<input class="kt-input" id="account-pass" type="password" autocomplete="current-password" required minlength="6"></label>' +
            '<div class="kt-text-danger kt-fs-sm" id="account-error" hidden></div>' +
            '<div class="kt-cluster" style="--kt-gap: var(--kt-space-2)">' +
            '<button class="kt-btn kt-btn--primary" type="submit" data-mode="in">Sign in</button>' +
            '<button class="kt-btn" type="submit" data-mode="up">Create account</button>' +
            '<button class="kt-btn kt-btn--ghost kt-ml-auto" type="button" data-close>Cancel</button></div>' +
            '</form></div>';
        document.body.appendChild(m);
        m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('is-open'); });
        m.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const up = e.submitter && e.submitter.dataset.mode === 'up';
            const name = m.querySelector('#account-name').value.trim().toLowerCase(), pass = m.querySelector('#account-pass').value;
            const err = m.querySelector('#account-error');
            err.hidden = true;
            try {
                const token = await rpc(up ? 'tbf_sign_up' : 'tbf_sign_in', { p_name: name, p_pass: pass });
                session = { token, name };
                raw.write('cloud', session);
                m.classList.remove('is-open');
                renderAccount();
                await sync();
            } catch (x) {
                err.textContent = x.message;
                err.hidden = false;
            }
        });
        return m;
    }
    function signIn() {
        const m = accountDialog();
        m.classList.add('is-open');
        setTimeout(() => m.querySelector('#account-name').focus(), 0);
    }
    async function signOut() {
        try { await rpc('tbf_sign_out', { p_token: session.token }); } catch (e) { /* ends here anyway */ }
        session = null;
        localStorage.removeItem('tbf:v2:cloud');
        renderAccount();
    }
    function renderAccount() {
        const nav = document.querySelector('nav.kt-nav');
        if (!nav) return;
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
        a.title = session ? 'Your games are saved to your account. Click to sign out.' : 'Sign in to keep your games on every device';
    }

    window.Cloud = { pushRun, pushResult, deleteResult, pushPref, signIn, signOut, get user() { return session; } };

    renderAccount();
    if (session) sync().catch((e) => {
        console.warn('[cloud] sync', e.message);
        if (/not signed in/i.test(e.message)) { session = null; localStorage.removeItem('tbf:v2:cloud'); renderAccount(); }
    });
})();
