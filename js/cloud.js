// Saving games in Supabase (tables: supabase/schema.sql). The page keeps working from localStorage
// (js/storage.js); when you are signed in, every save is copied to Supabase in the background, and
// games saved on other devices are merged in when a page opens.
// Signed out, nothing here does anything.
(function () {
    'use strict';

    const URL_ = 'https://uowppppahaisdtwoalyj.supabase.co';
    const KEY = 'sb_publishable_ijSmteLMoUxbANHx48nXrA_R6UTE9tD'; // public by design: row-level security protects the rows
    if (!window.supabase || !window.Store) return;
    const db = window.supabase.createClient(URL_, KEY);
    let user = null;

    // ---------- writing: copies of what Store saves ----------
    const pendingRuns = {}; // quest -> timer: a game in progress is saved on every action, so batch it
    function pushRun(n, run) {
        if (!user) return;
        clearTimeout(pendingRuns[n]);
        pendingRuns[n] = setTimeout(async () => {
            const { error } = await db.from('runs').upsert({ quest: n, data: run, updated_at: new Date(run.savedAt || Date.now()).toISOString() });
            if (error) console.warn('[cloud] run', n, error.message);
        }, 1500);
    }
    async function pushResult(r) {
        if (!user) return;
        const { error } = await db.from('results').upsert({ id: r.id, quest: r.quest, data: r });
        if (error) console.warn('[cloud] result', error.message);
    }
    async function deleteResult(id) {
        if (!user) return;
        const { error } = await db.from('results').delete().eq('id', id);
        if (error) console.warn('[cloud] delete', error.message);
    }
    async function pushPref(k, v) {
        if (!user) return;
        const { error } = await db.from('prefs').upsert({ key: k, value: v });
        if (error) console.warn('[cloud] pref', error.message);
    }

    // ---------- reading: merge what the other devices saved ----------
    // Results: the union (by id). Runs: the newer one wins. Prefs: kept here when set, else taken.
    // The first sign-in in this browser also uploads everything saved here before.
    async function sync() {
        const raw = Store._raw;
        const firstHere = !raw.read('cloud:uploaded:' + user.id, false);
        let changed = false;

        const [runs, results, prefs] = await Promise.all([
            db.from('runs').select('quest, data'),
            db.from('results').select('id, data'),
            db.from('prefs').select('key, value'),
        ]);
        if (runs.error || results.error || prefs.error) {
            console.warn('[cloud] read failed', (runs.error || results.error || prefs.error).message);
            return;
        }

        // results
        const local = Store.results();
        const have = new Set(local.map((r) => r.id));
        const remoteIds = new Set(results.data.map((r) => r.id));
        for (const r of results.data) if (!have.has(r.id)) { local.push(r.data); changed = true; }
        if (changed) { local.sort((a, b) => String(a.date).localeCompare(String(b.date))); raw.write('results', local); }
        const upload = [];
        for (const r of local) if (!remoteIds.has(r.id)) upload.push({ id: r.id, quest: r.quest, data: r });
        if (upload.length) await db.from('results').upsert(upload);

        // runs
        const remoteRuns = {};
        for (const r of runs.data) remoteRuns[r.quest] = r.data;
        for (const q of QUESTS_LIST()) {
            const mine = Store.loadRun(q), theirs = remoteRuns[q];
            if (theirs && (!mine || (theirs.savedAt || 0) > (mine.savedAt || 0))) { raw.write('run:' + q, theirs); changed = true; }
            else if (mine && (!theirs || (mine.savedAt || 0) > (theirs.savedAt || 0))) {
                await db.from('runs').upsert({ quest: q, data: mine, updated_at: new Date(mine.savedAt || Date.now()).toISOString() });
            }
        }

        // prefs
        for (const p of prefs.data) if (raw.read('pref:' + p.key, undefined) === undefined) { raw.write('pref:' + p.key, p.value); changed = true; }
        if (firstHere) {
            for (const k of ['lastClass', 'lastQuest']) { const v = raw.read('pref:' + k, undefined); if (v !== undefined) await pushPref(k, v); }
            raw.write('cloud:uploaded:' + user.id, true);
        }

        // something new came in: show it (once per page load)
        if (changed && !sessionStorage.getItem('tbf:synced')) {
            sessionStorage.setItem('tbf:synced', '1');
            location.reload();
        }
    }
    // the quests a run may be saved for: what this page knows, else 101-148, 201-248, 301-348
    function QUESTS_LIST() {
        if (window.QUESTS) return window.QUESTS.map((q) => q.n);
        const out = [];
        for (const b of [100, 200, 300]) for (let i = 1; i <= 48; i++) out.push(b + i);
        return out;
    }

    // ---------- signing in and out: a username and a password ----------
    // Supabase signs in with an email address, so the username is turned into one that is never mailed
    // (needs "Confirm email" turned off in Supabase: Authentication -> Sign In / Providers -> Email).
    const DOMAIN = 'trialbyfire.app';
    const toEmail = (name) => name.trim().toLowerCase() + '@' + DOMAIN;
    const nameOf = (u) => (u && u.email ? u.email.replace('@' + DOMAIN, '') : '');

    function accountDialog() {
        let m = document.getElementById('account-modal');
        if (m) return m;
        m = document.createElement('div');
        m.className = 'kt-modal kt-modal--sm';
        m.id = 'account-modal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML =
            '<div class="kt-modal__dialog"><form class="kt-modal__body kt-stack" style="--kt-gap: var(--kt-space-3)" id="account-form">' +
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
            const mode = e.submitter ? e.submitter.dataset.mode : 'in';
            const email = toEmail(m.querySelector('#account-name').value), password = m.querySelector('#account-pass').value;
            const err = m.querySelector('#account-error');
            err.hidden = true;
            const { error } = mode === 'up' ? await db.auth.signUp({ email, password }) : await db.auth.signInWithPassword({ email, password });
            if (error) {
                err.textContent = mode === 'up' && /registered/i.test(error.message) ? 'That username is taken.'
                    : /invalid login/i.test(error.message) ? 'Wrong username or password.' : error.message;
                err.hidden = false;
                return;
            }
            m.classList.remove('is-open'); // signed in: onAuthStateChange syncs and updates the nav
        });
        return m;
    }
    function signIn() {
        const m = accountDialog();
        m.classList.add('is-open');
        setTimeout(() => m.querySelector('#account-name').focus(), 0);
    }
    async function signOut() {
        await db.auth.signOut();
        location.reload();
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
            a.addEventListener('click', (e) => { e.preventDefault(); user ? (confirm('Sign out of ' + nameOf(user) + '?') && signOut()) : signIn(); });
            nav.appendChild(a);
        }
        a.textContent = user ? '☁ ' + nameOf(user) : 'Sign in';
        a.title = user ? 'Your games are saved to your account. Click to sign out.' : 'Sign in to keep your games on every device';
    }

    window.Cloud = { pushRun, pushResult, deleteResult, pushPref, signIn, signOut, get user() { return user; } };

    db.auth.getSession().then(({ data }) => {
        user = data.session ? data.session.user : null;
        renderAccount();
        if (user) sync().catch((e) => console.warn('[cloud] sync', e));
    });
    db.auth.onAuthStateChange((event, session) => {
        const was = user;
        user = session ? session.user : null;
        renderAccount();
        if (user && !was && event === 'SIGNED_IN') sync().catch((e) => console.warn('[cloud] sync', e));
    });
})();
