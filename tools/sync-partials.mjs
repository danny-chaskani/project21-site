// Copies the shared header and footer into every page, between markers:
//   <!-- p21:header --> … <!-- /p21:header -->   and   <!-- p21:footer --> … <!-- /p21:footer -->
// Run after editing tools/partials/*.html:   node tools/sync-partials.mjs   (--dev also updates _dev/)
// No dependencies. The pages stay plain static HTML.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const partial = (name) => fs.readFileSync(path.join(root, 'tools/partials', `${name}.html`), 'utf8').replace(/\s+$/, '');

const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'tools', 'worker', 'vendor', 'node_modules', 'report'].includes(e.name)) continue;
    if (e.name === '_dev' && !process.argv.includes('--dev')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) pages.push(p);
  }
})(root);

let changed = 0;
for (const file of pages) {
  let html = fs.readFileSync(file, 'utf8');
  const before = html;
  for (const name of ['header', 'footer']) {
    const re = new RegExp(`(<!-- p21:${name} -->)[\\s\\S]*?(\\s*<!-- /p21:${name} -->)`);
    if (re.test(html)) html = html.replace(re, `$1\n${partial(name)}$2`);
  }
  if (html !== before) { fs.writeFileSync(file, html); changed++; }
  const missing = ['header', 'footer'].filter((n) => !html.includes(`<!-- p21:${n} -->`));
  console.log(`${path.relative(root, file).padEnd(28)} ${html !== before ? 'updated' : 'unchanged'}${missing.length ? `  (no markers: ${missing.join(', ')})` : ''}`);
}
console.log(`${changed} page(s) updated`);
