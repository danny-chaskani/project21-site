// Builds one static page per live model: /lintel/<id>/index.html, from
// tools/templates/product.html and data/products.json, then copies the shared
// header and footer into them. Also writes sitemap.xml.
//   node tools/build-products.mjs
// No dependencies. Run it after changing products.json or the template.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://project21.net';
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8'));
const template = fs.readFileSync(path.join(root, 'tools/templates/product.html'), 'utf8');
const products = data.products.filter((p) => p.status === 'live');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pair = (a) => `${a[0]} × ${a[1]}`;
const short = (name) => name.replace(/^Lintel\s+/, '');
const dir = (id) => `/assets/products/${id}`;

// Clear pages of models that are no longer live.
const lintelDir = path.join(root, 'lintel');
fs.mkdirSync(lintelDir, { recursive: true });
for (const d of fs.readdirSync(lintelDir)) {
  if (!products.some((p) => p.id === d)) fs.rmSync(path.join(lintelDir, d), { recursive: true, force: true });
}

for (const p of products) {
  const url = `${SITE}/lintel/${p.id}/`;
  const title = p.seo_title || `${p.name} | מסגרת מתכת | Project21`;
  const front = `${dir(p.id)}/render-front`;
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'Product',
    name: p.name, sku: p.sku, description: p.desc, url,
    brand: { '@type': 'Brand', name: 'Project21' },
    image: [`${SITE}${front}-1200.webp`, `${SITE}${dir(p.id)}/og.jpg`],
    category: 'מסגרות',
    // No price yet: no offers.
  };
  const picker = products.map((m) => {
    const current = m.id === p.id ? ' aria-current="page"' : '';
    return `\n            <li><a class="model-picker__item"${current} href="/lintel/${m.id}/"><span lang="en" dir="ltr">${esc(short(m.name))}</span></a></li>`;
  }).join('') + '\n          ';

  const vars = {
    id: p.id, title, desc: p.desc, url, name: p.name, sku: p.sku,
    og_image: `${SITE}${dir(p.id)}/og.jpg`,
    front_src: `${front}-800.webp`, front_srcset: `${front}-800.webp 800w, ${front}-1200.webp 1200w`,
    back_src: `${dir(p.id)}/render-back-800.webp`, sketch_src: `${dir(p.id)}/sketch.png`, poster_src: `${dir(p.id)}/poster.webp`,
    panel: pair(p.panel_mm), window: pair(p.window_mm), print: p.print_cm, depth: String(p.depth_mm), in_box: p.in_box,
  };
  let html = template;
  for (const [k, v] of Object.entries(vars)) html = html.replaceAll(`{{${k}}}`, esc(v));
  html = html.replace('{{picker}}', picker).replace('{{jsonld}}', JSON.stringify(jsonld).replace(/</g, '\\u003c'));
  const left = html.match(/\{\{\w+\}\}/);
  if (left) throw new Error(`Unfilled ${left[0]} in ${p.id}`);
  fs.mkdirSync(path.join(lintelDir, p.id), { recursive: true });
  fs.writeFileSync(path.join(lintelDir, p.id, 'index.html'), html);
  console.log(`lintel/${p.id}/  ${title}`);
}

// sitemap.xml: home, contact, cart, legal pages and every model page.
const pages = ['/', '/contact/', '/privacy/', '/accessibility/', ...products.map((p) => `/lintel/${p.id}/`)];
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
console.log(`sitemap.xml: ${pages.length} URLs`);

execFileSync(process.execPath, [path.join(root, 'tools/sync-partials.mjs')], { stdio: 'inherit' });
