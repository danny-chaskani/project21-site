// Site header (static markup from tools/partials/header.html):
// - cart count on the cart button (hidden while the cart is empty)
// - mobile menu toggle (hamburger): aria-expanded, Escape and link clicks close it
// - aria-current on the menu link for the current page
// Also shows the short cookie notice (cookie-notice.js) and runs the one-time
// cart move from p21_cart_v1 and shows its notice once, under the header.
import { cartCount, CART_EVENT, hasLegacyCart, migrateFromV1, takeCartNotice } from './cart.js';
import { loadProducts } from './products.js';
import './cookie-notice.js';

const header = document.querySelector('.site-header');

// ---------- Cart count ----------
const cart = header?.querySelector('.cart-link');
const badge = cart?.querySelector('.cart-count');
function renderCount() {
  if (!cart) return;
  const n = cartCount();
  badge.hidden = n === 0;
  badge.textContent = n ? String(n) : '';
  cart.setAttribute('aria-label', n === 0 ? 'לסל' : n === 1 ? 'לסל, פריט אחד' : `לסל, ${n} פריטים`);
}
renderCount();
window.addEventListener(CART_EVENT, renderCount);
if (location.pathname === '/cart/') cart?.setAttribute('aria-current', 'page');

// ---------- Menu ----------
const nav = header?.querySelector('#site-nav');
const toggle = header?.querySelector('.nav-toggle');
function setOpen(open, { focusToggle = false } = {}) {
  if (!nav || !toggle) return;
  nav.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'סגירת התפריט' : 'תפריט');
  if (!open && focusToggle) toggle.focus();
}
toggle?.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
nav?.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && toggle?.getAttribute('aria-expanded') === 'true') setOpen(false, { focusToggle: true });
});
// Back to desktop width: the menu is always visible there, so reset the state.
window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });

// Current page in the menu (contact page; the other items are homepage sections)
for (const a of nav?.querySelectorAll('a') ?? []) {
  if (new URL(a.href).pathname === location.pathname && !new URL(a.href).hash) a.setAttribute('aria-current', 'page');
}

// ---------- One-time cart move from v1 ----------
// Product data is fetched only when there is an old cart to move.
if (hasLegacyCart()) {
  try {
    migrateFromV1(await loadProducts());
  } catch {
    // Product data unavailable: try again on the next page load.
  }
}

const notice = takeCartNotice();
if (notice) {
  const p = Object.assign(document.createElement('p'), { className: 'notice', textContent: notice });
  p.setAttribute('role', 'status');
  const wrap = Object.assign(document.createElement('div'), { className: 'container cart-migrated' });
  wrap.append(p);
  if (header) header.after(wrap);
  else document.querySelector('main')?.prepend(wrap);
}
