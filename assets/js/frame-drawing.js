// Frame drawing: each LINTEL model drawn in HTML/CSS from panel_mm and
// window_mm, all at one scale (CSS variable --mm, 0.55px per mm on desktop),
// standing on a shared baseline so the size differences are visible.
//
// Window position by layout:
//   standard, strip, square  sides and top equal; bottom 10 mm larger
//   top                      24 mm from the top and from the sides
//   corner                   24 mm from the left and from the bottom
// Panel: brushed steel (--p21-steel) with a 3px depth line at the bottom-right
// corner (#9FA19E) standing for the 5 mm depth.

export function windowRect(p) {
  const [W, H] = p.panel_mm;
  const [w, h] = p.window_mm;
  switch (p.layout) {
    case 'top':
      return { x: (W - w) / 2, y: 24, w, h };
    case 'corner':
      return { x: 24, y: H - 24 - h, w, h };
    default: // standard, strip, square: equal sides and top, bottom 10 mm larger
      return { x: (W - w) / 2, y: (H - h - 10) / 2, w, h };
  }
}

/** The drawing element (decorative: the card text carries the information). */
export function frameDrawing(p) {
  const [W, H] = p.panel_mm;
  const r = windowRect(p);
  const frame = document.createElement('div');
  frame.className = 'frame-draw';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `--fw:${W};--fh:${H}`;
  const win = document.createElement('div');
  win.className = 'frame-draw__window';
  win.style.cssText = `--wx:${r.x};--wy:${r.y};--ww:${r.w};--wh:${r.h}`;
  frame.append(win);
  return frame;
}

const bdi = (text, className) => Object.assign(document.createElement('bdi'), { className, textContent: text });

/** Product card: drawing on paper, model name, outer size, print size. */
export function frameCard(p, href) {
  const li = document.createElement('li');
  const a = Object.assign(document.createElement('a'), { className: 'frame-card', href });

  const stage = document.createElement('div');
  stage.className = 'frame-card__stage paper';
  stage.append(frameDrawing(p));

  const name = Object.assign(document.createElement('p'), { className: 'frame-card__name model-name', textContent: p.name });
  name.lang = 'en';
  name.dir = 'ltr';

  const size = document.createElement('p');
  size.className = 'frame-card__size';
  size.append(bdi(`${p.panel_mm[0]} × ${p.panel_mm[1]}`, 'mono'), ' מ״מ');

  const print = document.createElement('p');
  print.className = 'frame-card__print';
  print.append('לתמונה ', bdi(p.print_cm, 'mono'), ' ס״מ');

  a.append(stage, name, size, print);
  li.append(a);
  return li;
}
