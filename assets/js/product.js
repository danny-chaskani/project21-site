// Product page (/lintel/<id>/). The page itself is generated with the model's
// text and images; this script runs the gallery, quantity and add-to-cart.
//
// Gallery: four views as ARIA tabs (render, back, drawing, 3D + AR). The 3D
// viewer and model-viewer are loaded only when the 3D view is chosen.
import { getProduct } from './products.js';
import { addItem, QTY_MIN, QTY_MAX } from './cart.js';

const $ = (sel) => document.querySelector(sel);
const main = $('main[data-product]');
const p = await getProduct(main.dataset.product);
if (!p) {
  location.replace('/#products');
  throw new Error('product not found');
}

// ---------- Gallery ----------
const stage = $('#stage');
const img = $('#stage-img');
const viewerEl = $('#viewer');
const tag = $('#stage-tag');
const tabs = [...document.querySelectorAll('.gallery__thumbs [role="tab"]')];
const dir = `/assets/products/${p.id}`;

const VIEWS = {
  front: { src: `${dir}/render-front-800.webp`, srcset: `${dir}/render-front-800.webp 800w, ${dir}/render-front-1200.webp 1200w`, w: 800, h: 940, alt: `הדמיה של ${p.name}, חזית`, tag: ['3D RENDER', 'en'] },
  back: { src: `${dir}/render-back-800.webp`, srcset: `${dir}/render-back-800.webp 800w, ${dir}/render-back-1200.webp 1200w`, w: 800, h: 940, alt: `הדמיה של ${p.name}, גב`, tag: ['3D RENDER', 'en'] },
  sketch: { src: `${dir}/sketch.png`, srcset: '', w: 1080, h: 1350, alt: `שרטוט טכני של ${p.name}`, tag: ['שרטוט · הצעה v0.1', 'he'] },
};

let viewerReady = null;
function load3D() {
  viewerReady ??= (async () => {
    await import('/vendor/model-viewer.min.js');
    await import('/viewer/p21-viewer.js');
    return window.P21Viewer.mount(viewerEl, { model: p.assets.model, poster: p.assets.poster, name: p.name });
  })();
  return viewerReady;
}

function show(view, { focus = false } = {}) {
  for (const t of tabs) {
    const on = t.dataset.view === view;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on) { stage.setAttribute('aria-labelledby', t.id); if (focus) t.focus(); }
  }
  stage.dataset.view = view;
  if (view === '3d') {
    img.hidden = true;
    tag.hidden = true; // the viewer shows its own "3D RENDER" tag
    viewerEl.hidden = false;
    load3D().catch(() => { viewerEl.hidden = true; img.hidden = false; });
    return;
  }
  const v = VIEWS[view];
  viewerEl.hidden = true;
  img.hidden = false;
  Object.assign(img, { src: v.src, width: v.w, height: v.h, alt: v.alt });
  if (v.srcset) img.srcset = v.srcset; else img.removeAttribute('srcset');
  tag.hidden = false;
  tag.textContent = v.tag[0];
  tag.lang = v.tag[1];
  tag.dir = v.tag[1] === 'en' ? 'ltr' : 'rtl';
}

const thumbs = $('.gallery__thumbs');
thumbs.addEventListener('click', (e) => {
  const t = e.target.closest('[role="tab"]');
  if (t) show(t.dataset.view);
});
thumbs.addEventListener('keydown', (e) => {
  const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  let j = null;
  if (e.key === 'ArrowLeft') j = (i + 1) % tabs.length;              // RTL: left = next
  else if (e.key === 'ArrowRight') j = (i - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = tabs.length - 1;
  if (j === null) return;
  e.preventDefault();
  show(tabs[j].dataset.view, { focus: true });
});

// Frame on a photo of the wall (works on every device, no upload).
let wallTool;
$('#wall-btn').addEventListener('click', async () => {
  wallTool ??= import('/viewer/p21-wall.js');
  const { openWallTool } = await wallTool;
  openWallTool(p, { mode: window.matchMedia('(pointer: coarse)').matches ? 'camera' : 'file', returnFocus: $('#wall-btn') });
});

// ---------- Quantity and add to cart ----------
const qty = $('#qty');
const clamp = (n) => Math.min(QTY_MAX, Math.max(QTY_MIN, Math.floor(Number(n)) || QTY_MIN));
const setQty = (n) => { qty.value = String(clamp(n)); };
$('#qty-minus').addEventListener('click', () => setQty(Number(qty.value) - 1));
$('#qty-plus').addEventListener('click', () => setQty(Number(qty.value) + 1));
qty.addEventListener('change', () => setQty(qty.value));

const added = $('#added');
$('#add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const n = clamp(qty.value);
  addItem({ id: p.id, qty: n });
  const name = Object.assign(document.createElement('bdi'), { textContent: p.name, lang: 'en' });
  const count = Object.assign(document.createElement('bdi'), { className: 'mono', textContent: `× ${n}` });
  const link = Object.assign(document.createElement('a'), { href: '/cart/', textContent: 'מעבר לסל' });
  added.replaceChildren(name, ' ', count, ' נוסף לסל. ', link);
});
