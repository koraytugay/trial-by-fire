// Cache busting: gives every local script and stylesheet in the pages a ?v=<hash of its content>,
// so a browser fetches a file again exactly when the file changed. Safe to run any time (it only
// rewrites the hashes); the pre-commit hook (.githooks/pre-commit) runs it, so it never gets forgotten.
//   node scripts/version.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// "js/x.js" or "css/x.css" in quotes (script tags, link tags, the Store.boot list), with or without an old ?v=
const REF = /(['"])((?:js|css)\/[\w./-]+\.(?:js|css))(?:\?v=[0-9a-f]+)?\1/g;
let changed = 0;
for (const page of fs.readdirSync(root).filter((f) => f.endsWith('.html'))) {
    const file = path.join(root, page);
    const html = fs.readFileSync(file, 'utf8');
    const out = html.replace(REF, (m, q, src) => {
        const hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(root, src))).digest('hex').slice(0, 8);
        return q + src + '?v=' + hash + q;
    });
    if (out !== html) { fs.writeFileSync(file, out); changed++; console.log('updated ' + page); }
}
if (!changed) console.log('versions are up to date');
