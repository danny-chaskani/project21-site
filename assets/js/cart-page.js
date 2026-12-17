// Cart page (/cart/): items, delivery or pickup, contact details, summary,
// and sending the cart as a quote request. Nothing is paid on the site.
// Personal details are never stored in the browser or put in a URL.
import { loadProducts, productUrl, cardImage } from './products.js';
import { getCart, setQty, removeItem, clearCart, reconcile, storageAvailable, CART_EVENT, QTY_MIN, QTY_MAX } from './cart.js';
import { validateCustomer, validateShipping, requestId } from './quote-validate.js';
import { submitQuote } from './quote-api.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};

const products = await loadProducts();
const byId = new Map(products.map((p) => [p.id, p]));
const form = $('#cart-form');
const notice = $('#notice');

// Models that are no longer on the site leave the cart, with a short note.
const removed = reconcile(products);
const notes = [];
if (removed) notes.push(removed === 1 ? 'פריט אחד כבר לא זמין והוסר מהסל.' : `${removed} פריטים כבר לא זמינים והוסרו מהסל.`);
if (!storageAvailable()) notes.push('הדפדפן לא שומר את הסל, אז הוא יישאר רק בדף הזה.');
if (notes.length) { notice.textContent = notes.join(' '); notice.hidden = false; }

// ---------- Items ----------
function line(item) {
  const p = byId.get(item.id);
  const img = cardImage(p);
  const href = productUrl(p);
  const qtyId = `qty-${p.id}`;

  const thumb = el('a', { className: 'line-thumb', href, tabIndex: -1 },
    el('img', { src: img?.src ?? '', width: 800, height: 940, alt: '', loading: 'lazy', decoding: 'async' }));
  thumb.setAttribute('aria-hidden', 'true');

  const name = el('a', { className: 'line-name model-name', href, textContent: p.name, lang: 'en', dir: 'ltr' });
  const meta = el('p', { className: 'line-meta' },
    el('bdi', { className: 'mono', textContent: `${p.panel_mm[0]} × ${p.panel_mm[1]}` }), ' מ״מ · ',
    el('bdi', { className: 'mono', textContent: p.sku }));

  const minus = el('button', { type: 'button', className: 'qty__btn', textContent: '−' });
  minus.setAttribute('aria-label', `הפחתת כמות של ${p.name}`);
  const plus = el('button', { type: 'button', className: 'qty__btn', textContent: '+' });
  plus.setAttribute('aria-label', `הוספת כמות של ${p.name}`);
  const input = el('input', { className: 'qty__input mono', id: qtyId, type: 'number', inputMode: 'numeric', min: QTY_MIN, max: QTY_MAX, value: item.qty });
  input.setAttribute('aria-label', `כמות של ${p.name}`);
  minus.dataset.ctl = 'minus'; plus.dataset.ctl = 'plus'; input.dataset.ctl = 'qty';
  minus.disabled = item.qty <= QTY_MIN;
  plus.disabled = item.qty >= QTY_MAX;
  // Read the quantity from the field: the line can be updated in place after it is drawn.
  minus.addEventListener('click', () => setQty(p.id, Number(input.value) - 1));
  plus.addEventListener('click', () => setQty(p.id, Number(input.value) + 1));
  input.addEventListener('change', () => setQty(p.id, input.value));

  const remove = el('button', { type: 'button', className: 'btn btn-secondary btn-small', textContent: 'הסרה' });
  remove.setAttribute('aria-label', `הסרה של ${p.name}`);
  remove.dataset.ctl = 'remove';
  remove.addEventListener('click', () => { say(`${p.name} הוסר מהסל.`); removeItem(p.id); });

  name.dataset.ctl = 'name';
  const li = el('li', { className: 'cart-line' },
    thumb,
    el('div', { className: 'line-info' }, name, meta),
    el('div', { className: 'line-controls' }, el('div', { className: 'qty__control' }, minus, input, plus), remove));
  li.dataset.id = p.id;
  return li;
}

// Same items in the same order: update the quantities in place, so focus stays where it is.
function updateInPlace(lines, items) {
  const rows = [...lines.children];
  if (rows.length !== items.length || rows.some((r, i) => r.dataset.id !== items[i].id)) return false;
  items.forEach((item, i) => {
    const r = rows[i];
    const input = r.querySelector('[data-ctl="qty"]');
    if (input.value !== String(item.qty)) input.value = String(item.qty);
    r.querySelector('[data-ctl="minus"]').disabled = item.qty <= QTY_MIN;
    r.querySelector('[data-ctl="plus"]').disabled = item.qty >= QTY_MAX;
  });
  return true;
}

// Removing an item redraws the list. Keyboard and screen-reader users keep
// their place: focus goes back to the same control, or, when it is gone or
// disabled, to the nearest sensible one.
const live = $('#cart-live');
function say(text) { live.textContent = ''; requestAnimationFrame(() => { live.textContent = text; }); }

function focusTarget(lines, prev) {
  if (!prev) return null;
  const row = lines.querySelector(`.cart-line[data-id="${CSS.escape(prev.id)}"]`);
  if (row) {
    const same = row.querySelector(`[data-ctl="${prev.ctl}"]`);
    if (same && !same.disabled) return same;
    return row.querySelector('[data-ctl="qty"]');
  }
  // The line is gone: the line that took its place, the one before it, or the empty-cart link.
  const rows = lines.querySelectorAll('.cart-line');
  const next = rows[Math.min(prev.index, rows.length - 1)];
  return next?.querySelector('[data-ctl="name"]') ?? $('#empty a');
}

function render() {
  const items = getCart().filter((i) => byId.has(i.id));
  const lines = $('#lines');
  const active = document.activeElement;
  const activeRow = active && lines.contains(active) ? active.closest('.cart-line') : null;
  const prev = activeRow && active.dataset.ctl
    ? { id: activeRow.dataset.id, ctl: active.dataset.ctl, index: [...lines.children].indexOf(activeRow) }
    : null;
  const kept = updateInPlace(lines, items);
  if (!kept) lines.replaceChildren(...items.map(line));
  $('#empty').hidden = items.length > 0;
  const total = items.reduce((n, i) => n + i.qty, 0);
  $('#sum-count').textContent = String(total);
  $('#submit').disabled = items.length === 0;
  const lost = !lines.contains(document.activeElement) || document.activeElement.disabled;
  if (prev && (!kept || lost)) focusTarget(lines, prev)?.focus();
}
render();
window.addEventListener(CART_EVENT, render);

// ---------- Delivery ----------
const address = $('#address');
const methodLabel = { delivery: 'משלוח עד הבית', pickup: 'איסוף עצמי' };
function syncMethod() {
  const m = form.elements.method.value;
  address.hidden = m !== 'delivery';
  for (const f of address.querySelectorAll('input')) f.required = m === 'delivery';
  $('#sum-method').textContent = methodLabel[m];
}
form.addEventListener('change', (e) => { if (e.target.name === 'method') syncMethod(); });
syncMethod();

// ---------- Validation ----------
const FIELDS = { street: 'f-street', city: 'f-city', zip: 'f-zip', name: 'f-name', phone: 'f-phone', email: 'f-email', consent: 'f-consent' };
const ORDER = ['street', 'city', 'zip', 'name', 'phone', 'email', 'consent'];

function showError(key, message) {
  const input = document.getElementById(FIELDS[key]);
  const err = document.getElementById(`${FIELDS[key]}-err`);
  if (message) {
    // Phone examples stay one LTR run.
    const text = el('span', {}, ...message.split(/(\d{3}-\d{7})/).map((part, i) => (i % 2 ? el('bdi', { className: 'nowrap', textContent: part }) : part)));
    err.replaceChildren(text);
    input.setAttribute('aria-invalid', 'true');
  } else {
    err.replaceChildren();
    input.removeAttribute('aria-invalid');
  }
}
for (const key of ORDER) {
  const input = document.getElementById(FIELDS[key]);
  input.addEventListener(key === 'consent' ? 'change' : 'input', () => showError(key, ''));
}

// ---------- Send ----------
const submit = $('#submit');
const failed = $('#failed');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  failed.hidden = true;
  const items = getCart().filter((i) => byId.has(i.id));
  if (!items.length) return;

  // Honeypot filled: a bot. Send nothing.
  if (form.elements.company.value.trim() !== '') return;

  const ship = validateShipping({ method: form.elements.method.value, street: form.elements.street.value, city: form.elements.city.value, zip: form.elements.zip.value });
  const cust = validateCustomer({ name: form.elements.name.value, email: form.elements.email.value, phone: form.elements.phone.value, notes: form.elements.notes.value, consent: form.elements.consent.checked });
  const errors = { ...ship.errors, ...cust.errors };
  for (const key of ORDER) showError(key, errors[key] || '');
  const first = ORDER.find((k) => errors[k]);
  if (first) { document.getElementById(FIELDS[first]).focus(); return; }

  const payload = {
    customer: { ...cust.value, consent: true },
    shipping: ship.value,
    company: form.elements.company.value,
    items: items.map((i) => { const p = byId.get(i.id); return { id: p.id, sku: p.sku, name: p.name, qty: i.qty }; }),
    request: { id: requestId(), sentAt: new Date().toISOString(), pageUrl: location.href },
  };

  submit.disabled = true;
  let result = { ok: false };
  try { result = await submitQuote(payload); } catch { result = { ok: false }; }
  submit.disabled = false;

  if (!result.ok) { failed.hidden = false; return; }

  clearCart();
  form.reset();
  form.hidden = true;
  notice.hidden = true;
  const done = $('#done');
  $('#done-id').replaceChildren('מספר הבקשה: ', el('bdi', { className: 'mono', textContent: result.id || payload.request.id }));
  done.hidden = false;
  done.focus();
});
