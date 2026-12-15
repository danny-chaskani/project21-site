// Project21 — cart storage. Client side only, in localStorage under p21_cart_v2,
// as an array of {id, qty}: one line per model. Name, sizes, SKU and image are
// always read from product data by id, never stored here.
// If storage is unavailable, the cart lives in page memory only and
// storageAvailable() returns false so the page can say so.

const KEY = 'p21_cart_v2';
const LEGACY_KEY = 'p21_cart_v1';
const NOTICE_KEY = 'p21_cart_notice';
export const QTY_MIN = 1;
export const QTY_MAX = 20;
export const CART_EVENT = 'p21:cart';

let memory = [];
let storageOk = true;

function clampQty(n) {
  n = Math.floor(Number(n));
  if (!Number.isFinite(n)) return QTY_MIN;
  return Math.min(QTY_MAX, Math.max(QTY_MIN, n));
}

/** Clean a list: valid ids only, one line per id (quantities added up). */
function normalize(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    const line = out.find((x) => x.id === item.id);
    if (line) line.qty = clampQty(line.qty + clampQty(item.qty));
    else out.push({ id: item.id, qty: clampQty(item.qty) });
  }
  return out;
}

export function storageAvailable() {
  try {
    const k = '__p21_probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    storageOk = true;
  } catch {
    storageOk = false;
  }
  return storageOk;
}

export function getCart() {
  try {
    const raw = localStorage.getItem(KEY);
    memory = raw === null ? [] : normalize(JSON.parse(raw));
  } catch {
    // Storage blocked or bad JSON: fall back to the in-memory copy.
  }
  return memory.map((i) => ({ ...i }));
}

function save(items) {
  memory = normalize(items);
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    storageOk = false; // keep the in-memory cart for this page
  }
  window.dispatchEvent(new CustomEvent(CART_EVENT));
}

/** Add qty of a model; the same model adds to its existing line. */
export function addItem({ id, qty = 1 }) {
  save([...getCart(), { id, qty }]);
}

/** Set the quantity of a model's line (min 1, max 20). */
export function setQty(id, qty) {
  save(getCart().map((i) => (i.id === id ? { ...i, qty: clampQty(qty) } : i)));
}

export function removeItem(id) {
  save(getCart().filter((i) => i.id !== id));
}

export function clearCart() {
  save([]);
}

export function cartCount() {
  return getCart().reduce((n, i) => n + i.qty, 0);
}

/** Drop lines whose model is no longer live. Returns how many were removed. */
export function reconcile(products) {
  const ids = new Set(products.map((p) => p.id));
  const items = getCart();
  const kept = items.filter((i) => ids.has(i.id));
  if (kept.length !== items.length) save(kept);
  return items.length - kept.length;
}

/** True if an old p21_cart_v1 cart is still in storage. */
export function hasLegacyCart() {
  try {
    return localStorage.getItem(LEGACY_KEY) !== null;
  } catch {
    return false;
  }
}

/** One-time move from p21_cart_v1: keep lines whose id exists, drop the rest,
    delete the old key, and queue a one-time notice if anything changed. */
export function migrateFromV1(products) {
  let raw;
  try {
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return;
  }
  if (raw === null) return;

  let old = [];
  let unreadable = false;
  try {
    const parsed = JSON.parse(raw);
    old = Array.isArray(parsed) ? parsed : [];
    unreadable = !Array.isArray(parsed);
  } catch {
    unreadable = true;
  }
  const ids = new Set(products.map((p) => p.id));
  const kept = old.filter((i) => i && ids.has(i.id)).map((i) => ({ id: i.id, qty: i.qty }));
  const changed = unreadable || kept.length !== old.length;
  try {
    save([...getCart(), ...kept]);
    localStorage.removeItem(LEGACY_KEY);
    if (changed) localStorage.setItem(NOTICE_KEY, '1');
  } catch {
    // Storage unavailable: nothing to migrate.
  }
}

/** Returns the one-time migration notice text once, then clears it. */
export function takeCartNotice() {
  try {
    if (localStorage.getItem(NOTICE_KEY) !== '1') return '';
    localStorage.removeItem(NOTICE_KEY);
    return 'חלק מהפריטים בסל עודכנו או הוסרו.';
  } catch {
    return '';
  }
}

// Keep tabs in sync.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) window.dispatchEvent(new CustomEvent(CART_EVENT));
});
