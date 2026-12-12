// Short notice about cookies and on-device storage, shown once at the bottom
// of the page until it is closed. The site sets no cookies of its own and
// loads no analytics or ad scripts, so there is nothing to opt in to: this is
// a notice, not a consent banner. If analytics or marketing tags are ever
// added, they need a real opt-in banner that blocks them until consent.
const KEY = 'p21_cookie_notice';

function seen() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function remember() {
  try { localStorage.setItem(KEY, '1'); } catch { /* storage off: show again next page */ }
}

if (!seen() && !document.querySelector('.cookie-notice')) {
  const bar = document.createElement('section');
  bar.className = 'cookie-notice';
  bar.setAttribute('aria-label', 'הודעה על עוגיות');
  bar.innerHTML =
    '<div class="container cookie-notice__inner">' +
    '<p class="cookie-notice__text">האתר לא משתמש בעוגיות למעקב או לפרסום. ' +
    'הוא שומר במכשיר שלך רק את מה שצריך כדי שהסל יעבוד. ' +
    '<a href="/privacy/#cookies">פרטים במדיניות הפרטיות</a></p>' +
    '<button class="btn btn-secondary btn-small" type="button">הבנתי</button>' +
    '</div>';

  // Keep the end of the page reachable above the fixed bar.
  const pad = () => { document.body.style.paddingBottom = `${bar.offsetHeight}px`; };
  const ro = typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(pad) : null;

  bar.querySelector('button').addEventListener('click', () => {
    remember();
    ro?.disconnect();
    bar.remove();
    document.body.style.paddingBottom = '';
  });

  // Last in the page, so it comes after the content in reading and tab order.
  document.body.append(bar);
  if (ro) ro.observe(bar); else pad();
}
