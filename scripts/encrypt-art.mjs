// Encrypts every image under quests/ (maps, sheets, thumbnails, journal icons) to <file>.enc, the only
// form that is published. AES-256-GCM; the key comes from the password with PBKDF2 (SHA-256, 200 000
// rounds) and the salt in quests/art-key.json, so the browser derives it once for all images.
// Each file: [12-byte IV][ciphertext + 16-byte tag] (what WebCrypto's AES-GCM decrypt expects).
//
// Usage: node scripts/encrypt-art.mjs     (the password is the PASSWORD= line of PASSWORD.local.txt,
//        or the TBF_ART_PASSWORD environment variable)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const pass = process.env.TBF_ART_PASSWORD
    || ((fs.readFileSync(path.join(ROOT, 'PASSWORD.local.txt'), 'utf8').match(/^PASSWORD=(.+)$/m) || [])[1] || '').trim();
if (!pass) { console.error('No password: put it in PASSWORD.local.txt or TBF_ART_PASSWORD'); process.exit(1); }

const keyFile = path.join(ROOT, 'quests', 'art-key.json');
let meta = fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf8')) : null;
if (!meta) meta = { salt: crypto.randomBytes(16).toString('base64'), iterations: 200000 };
const key = crypto.pbkdf2Sync(pass, Buffer.from(meta.salt, 'base64'), meta.iterations, 32, 'sha256');
const encrypt = (buf) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]);
};
// a small known text, so the browser can tell a wrong password at once
meta.check = encrypt(Buffer.from('trial-by-fire')).toString('base64');
fs.writeFileSync(keyFile, JSON.stringify(meta, null, 1) + '\n');

let n = 0;
const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (f.endsWith('.webp')) { fs.writeFileSync(p + '.enc', encrypt(fs.readFileSync(p))); n++; }
    }
};
walk(path.join(ROOT, 'quests'));
console.log('Encrypted ' + n + ' images.');
