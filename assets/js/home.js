// Homepage products: category tabs built from products.json "categories"
// (a new category adds a tab without code changes; one category still shows
// its tab), a heading row and the to-scale frame cards for the active tab.
// ARIA tabs: tablist/tab/tabpanel, roving tabindex, RTL arrow keys, Home/End.
import { loadProducts, loadCategories, productUrl } from './products.js';
import { frameCard } from './frame-drawing.js';

const root = document.getElementById('product-tabs');
const [products, categories] = await Promise.all([loadProducts(), loadCategories()]);

const el = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};

if (!categories.length) {
  root.hidden = true;
} else {
  const tablist = el('div', { className: 'cat-tabs' });
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'קטגוריות');

  const tabs = categories.map((c) => {
    const label = [];
    if (c.collection) label.push(el('span', { lang: 'en', className: 'cat-tabs__collection', textContent: c.collection }), ' ');
    label.push(c.label_he, ' ', el('bdi', { className: 'mono', textContent: String(c.count) }));
    const b = el('button', { type: 'button', className: 'cat-tab', id: `tab-${c.id}` }, ...label);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', 'products-panel');
    b.dataset.cat = c.id;
    return b;
  });
  tablist.append(...tabs);

  const panel = el('div', { id: 'products-panel', className: 'cat-panel' });
  panel.setAttribute('role', 'tabpanel');
  root.replaceChildren(tablist, panel);

  function render(cat, { focus = false } = {}) {
    const c = categories.find((x) => x.id === cat) ?? categories[0];
    for (const t of tabs) {
      const on = t.dataset.cat === c.id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) { panel.setAttribute('aria-labelledby', t.id); if (focus) t.focus(); }
    }
    const list = products.filter((p) => p.category === c.id);
    const title = c.collection ? c.collection.charAt(0) + c.collection.slice(1).toLowerCase() : c.label_he;

    const head = el('div', { className: 'collection-head' },
      el('h2', { className: 'collection-title' },
        el('span', { lang: 'en', dir: 'ltr', textContent: title }),
        c.no ? el('span', { className: 'collection-no mono', lang: 'en', dir: 'ltr', textContent: `NO. ${c.no}` }) : ''),
      el('p', { className: 'label collection-note' }, el('bdi', { textContent: String(list.length) }), ' דגמים · מוצגים באותו קנה מידה'));

    const grid = el('ul', { className: 'frame-grid' }, ...list.map((p) => frameCard(p, productUrl(p))));
    panel.replaceChildren(head, grid);
  }

  tablist.addEventListener('click', (e) => {
    const t = e.target.closest('[role="tab"]');
    if (t) render(t.dataset.cat);
  });
  tablist.addEventListener('keydown', (e) => {
    const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    let j = null;
    if (e.key === 'ArrowLeft') j = (i + 1) % tabs.length;              // RTL: left = next
    else if (e.key === 'ArrowRight') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j === null) return;
    e.preventDefault();
    render(tabs[j].dataset.cat, { focus: true });
  });

  render(categories[0].id);
}
