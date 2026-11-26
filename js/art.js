// The quest images (maps, sheets, thumbnails, journal icons) are published only encrypted
// (quests/**/*.webp.enc, made by scripts/encrypt-art.mjs). Here they are decrypted in the browser:
// the key comes from the password once (PBKDF2, the salt in quests/art-key.json), and each image is
// decrypted when a page needs it. The password is asked once and kept in your account (Store prefs).
// Tests (window.TBF_TEST) use the plain local images.
window.Art = (function () {
    'use strict';
    const urls = {};   // path -> object URL of the decrypted image
    let keyP = null;   // the AES key, once known

    const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    async function derive(pass, meta) {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(meta.salt), iterations: meta.iterations, hash: 'SHA-256' },
            base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    }
    const open = (key, buf) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));

    // the key: from the password kept in your account, else asked (and kept when it is right)
    function key() {
        if (keyP) return keyP;
        keyP = (async () => {
            const meta = await (await fetch('quests/art-key.json')).json();
            let pass = Store.getPref('artPassword', null);
            for (let tries = 0; ; tries++) {
                if (pass) {
                    try {
                        const k = await derive(pass, meta);
                        await open(k, b64(meta.check).buffer); // throws when the password is wrong
                        Store.setPref('artPassword', pass);
                        return k;
                    } catch (e) { /* wrong: ask */ }
                }
                pass = prompt((tries ? 'Wrong password. ' : '') + 'The quest images are encrypted. Password:');
                if (pass === null) throw new Error('no password');
            }
        })();
        return keyP;
    }

    async function url(path) {
        if (window.TBF_TEST) return path;
        if (!urls[path]) {
            urls[path] = (async () => {
                const buf = await (await fetch(path + '.enc')).arrayBuffer();
                const plain = await open(await key(), buf);
                return URL.createObjectURL(new Blob([plain], { type: 'image/webp' }));
            })();
        }
        return urls[path];
    }
    // show an image: img.src is set once it is decrypted
    function show(img, path) {
        url(path).then((u) => { img.src = u; }).catch((e) => console.warn('[art] ' + path, e.message));
    }
    return { url, show };
})();
