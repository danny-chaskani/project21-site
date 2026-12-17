/**
 * Project21 – "the frame on your wall" from a photo. Works on every device,
 * computer included, and is the fallback when AR is not available.
 *
 *   import { openWallTool } from '/viewer/p21-wall.js';
 *   openWallTool(product, { mode: 'camera' | 'file' });
 *
 * The customer takes or picks a photo of the wall, then moves and sizes the
 * frame on it. "Real size" asks them to lay a line over something they know
 * (an A4 sheet, a credit card, or any length in cm), and from then on the frame
 * is drawn at its true size. They can also put their own picture in the frame,
 * and save or share the result. Everything stays on the device: nothing is
 * uploaded.
 *
 * The frame is drawn from the product's sizes (panel_mm, window_mm,
 * window_pos_mm, depth_mm, print_cm), so it always matches the 3D model.
 */

const MAX_SIDE = 2400;              // px, longest side the wall photo is kept at
const ASSUMED_WALL_MM = 2500;       // starting guess: the photo shows ~2.5 m of wall
const SHEET_MM = 1;
const PRESETS = [
  { label: 'דף A4, הצלע הארוכה', cm: 29.7 },
  { label: 'דף A4, הצלע הקצרה', cm: 21 },
  { label: 'כרטיס אשראי, לרוחב', cm: 8.56 },
];

let ui = null;          // built once per page
let state = null;

// ---------- small helpers ----------
const h = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const c of children) if (c != null) n.append(c);
  return n;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

async function loadBitmap(file) {
  // Honour the photo's EXIF rotation, then keep at most MAX_SIDE px.
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    src = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('image'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = src.width, h0 = src.height;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h0 * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  if (src.src?.startsWith('blob:')) URL.revokeObjectURL(src.src);
  return c;
}

// Brushed stainless: fine horizontal streaks, made once.
let brushed = null;
function brushedPattern(ctx) {
  if (!brushed) {
    brushed = document.createElement('canvas');
    brushed.width = 512; brushed.height = 256;
    const b = brushed.getContext('2d');
    b.fillStyle = '#A9ADB2'; b.fillRect(0, 0, 512, 256);
    let seed = 21;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 1400; i++) {
      const y = rnd() * 256, len = 40 + rnd() * 380, x = rnd() * 512;
      b.strokeStyle = rnd() > 0.5 ? `rgba(255,255,255,${0.04 + rnd() * 0.10})` : `rgba(40,44,50,${0.03 + rnd() * 0.08})`;
      b.lineWidth = 0.6 + rnd() * 0.8;
      b.beginPath(); b.moveTo(x, y); b.lineTo(x + len, y); b.stroke();
      if (x + len > 512) { b.beginPath(); b.moveTo(x - 512, y); b.lineTo(x + len - 512, y); b.stroke(); }
    }
  }
  return ctx.createPattern(brushed, 'repeat');
}

function frameSpec(p) {
  const [W, H] = p.panel_mm;
  const [ww, wh] = p.window_mm;
  const [left, top] = p.window_pos_mm ?? [(W - ww) / 2, (H - wh) / 2];
  const nums = String(p.print_cm || '').match(/[\d.]+/g)?.map((n) => Number(n) * 10);
  let [pw, ph] = nums?.length === 2 ? nums : [ww, wh];
  if ((ww >= wh) !== (pw >= ph)) [pw, ph] = [ph, pw];
  return { W, H, ww, wh, wx: left, wy: top, depth: p.depth_mm ?? 15, pw, ph };
}

// ---------- drawing ----------
/** Draws the frame front-on. (x, y) is its top-left corner in canvas px; s is px per mm. */
function drawFrame(ctx, f, x, y, s, picture) {
  const W = f.W * s, H = f.H * s;
  const wx = x + f.wx * s, wy = y + f.wy * s, ww = f.ww * s, wh = f.wh * s;

  // Shadow on the wall: the frame stands 15 mm off it, light from above.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = Math.max(4, f.depth * s * 1.1);
  ctx.shadowOffsetY = f.depth * s * 0.45;
  ctx.fillStyle = '#9EA2A6';
  ctx.fillRect(x, y, W, H);
  ctx.restore();

  // Print seen through the window (recessed a little behind the plate).
  ctx.save();
  ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
  if (picture) {
    const k = Math.max(ww / picture.width, wh / picture.height);
    const dw = picture.width * k, dh = picture.height * k;
    ctx.drawImage(picture, wx + (ww - dw) / 2, wy + (wh - dh) / 2, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
    g.addColorStop(0, '#E2DED8'); g.addColorStop(1, '#ECE9E3');
    ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
  }
  // inner shadow: the plate's edge throws a soft shadow on the print
  const d = Math.max(1, 3 * s);
  let g = ctx.createLinearGradient(0, wy, 0, wy + d);
  g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, d);
  g = ctx.createLinearGradient(wx, 0, wx + d * 0.6, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(wx, wy, d * 0.6, wh);
  g = ctx.createLinearGradient(wx + ww, 0, wx + ww - d * 0.6, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(wx + ww - d * 0.6, wy, d * 0.6, wh);
  ctx.restore();

  // The steel plate with the window cut out.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, W, H);
  ctx.rect(wx, wy, ww, wh);
  ctx.clip('evenodd');
  const pat = brushedPattern(ctx);
  const m = new DOMMatrix().translate(x, y).scale(Math.max(0.25, s * 0.9));
  pat.setTransform(m);
  ctx.fillStyle = pat; ctx.fillRect(x, y, W, H);
  // soft light from above
  g = ctx.createLinearGradient(0, y, 0, y + H);
  g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = g; ctx.fillRect(x, y, W, H);
  ctx.restore();

  // Edges: the folded side walls catch the light on top, darker below.
  const e = Math.max(1, SHEET_MM * s * 1.2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x, y, W, e);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, y + H - e, W, e);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y, e, H);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x + W - e, y, e, H);
  // window edge: lit bottom lip, dark top lip
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(wx, wy + wh - e * 0.8, ww, e * 0.8);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(wx, wy, ww, e * 0.8);
}

function render() {
  const { canvas, ctx, wall } = state;
  if (!wall) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(wall, 0, 0);
  const s = state.pxPerMm * state.scale;
  drawFrame(ctx, state.spec, state.x, state.y, s, state.picture);
  if (state.calibrating) drawRuler(ctx);
}

function drawRuler(ctx) {
  const [a, b] = state.ruler;
  const r = handleRadius();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(31,33,36,0.85)'; ctx.lineWidth = r * 0.45;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.strokeStyle = '#F8F8F6'; ctx.lineWidth = r * 0.2;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  for (const [i, p] of [a, b].entries()) {
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(248,248,246,0.35)'; ctx.fill();
    ctx.lineWidth = r * 0.18; ctx.strokeStyle = '#1F2124'; ctx.stroke();
    // The end that the arrow keys move gets a second, light ring.
    if (i === state.activeEnd) {
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.3, 0, Math.PI * 2);
      ctx.lineWidth = r * 0.14; ctx.strokeStyle = '#F8F8F6'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.18, 0, Math.PI * 2); ctx.fillStyle = '#1F2124'; ctx.fill();
  }
  ctx.restore();
}

// Canvas px per CSS px, for hit areas that feel the same at any zoom.
function cssToCanvas() {
  const r = state.canvas.getBoundingClientRect();
  return r.width ? state.canvas.width / r.width : 1;
}
const handleRadius = () => 22 * cssToCanvas();

function toCanvas(e) {
  const r = state.canvas.getBoundingClientRect();
  const k = state.canvas.width / r.width;
  return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
}

function frameBox() {
  const s = state.pxPerMm * state.scale;
  return { x: state.x, y: state.y, w: state.spec.W * s, h: state.spec.H * s };
}
function keepInside() {
  const b = frameBox(), c = state.canvas;
  state.x = clamp(state.x, -b.w * 0.5, c.width - b.w * 0.5);
  state.y = clamp(state.y, -b.h * 0.5, c.height - b.h * 0.5);
}
function zoomAbout(cx, cy, factor) {
  if (state.calibrated) return;
  const next = clamp(state.scale * factor, 0.15, 8);
  const f = next / state.scale;
  state.x = cx - (cx - state.x) * f;
  state.y = cy - (cy - state.y) * f;
  state.scale = next;
  keepInside();
  syncSize();
}

// ---------- pointer: drag the frame, pinch to size, drag the ruler ends ----------
const pointers = new Map();
let gesture = null;

function onDown(e) {
  if (!state.wall) return;
  state.canvas.setPointerCapture(e.pointerId);
  const p = toCanvas(e);
  pointers.set(e.pointerId, p);
  if (state.calibrating) {
    const r = handleRadius() * 1.4;
    const i = state.ruler.findIndex((q) => dist(q, p) <= r);
    gesture = i >= 0 ? { type: 'handle', i } : { type: 'none' };
    if (i >= 0) { state.activeEnd = i; render(); }
    return;
  }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', d: dist(a, b) };
    return;
  }
  const b = frameBox();
  const pad = 16 * cssToCanvas();
  const inside = p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;
  gesture = inside ? { type: 'move', dx: p.x - state.x, dy: p.y - state.y } : { type: 'jump' };
  if (!inside) { state.x = p.x - b.w / 2; state.y = p.y - b.h / 2; keepInside(); gesture = { type: 'move', dx: b.w / 2, dy: b.h / 2 }; render(); }
}
function onMove(e) {
  if (!pointers.has(e.pointerId) || !gesture) return;
  const p = toCanvas(e);
  pointers.set(e.pointerId, p);
  if (gesture.type === 'handle') {
    state.ruler[gesture.i] = { x: clamp(p.x, 0, state.canvas.width), y: clamp(p.y, 0, state.canvas.height) };
  } else if (gesture.type === 'pinch' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = dist(a, b);
    zoomAbout((a.x + b.x) / 2, (a.y + b.y) / 2, d / gesture.d);
    gesture.d = d;
  } else if (gesture.type === 'move' && pointers.size === 1) {
    state.x = p.x - gesture.dx; state.y = p.y - gesture.dy; keepInside();
  }
  render();
}
function onUp(e) {
  pointers.delete(e.pointerId);
  if (pointers.size === 0) gesture = null;
  else if (pointers.size === 1 && gesture?.type === 'pinch') {
    const p = [...pointers.values()][0];
    gesture = { type: 'move', dx: p.x - state.x, dy: p.y - state.y };
  }
}
function onWheel(e) {
  if (!state.wall || state.calibrating || state.calibrated) return;
  e.preventDefault();
  const p = toCanvas(e);
  zoomAbout(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  render();
}
// Keyboard: arrows move the frame (Shift: bigger steps), + and - change its
// size. While measuring, arrows move the chosen end of the ruler and Space
// switches to the other end, so the whole tool works without a mouse.
function onKey(e) {
  if (!state.wall) return;
  const step = (e.shiftKey ? 40 : 8) * cssToCanvas();
  const moves = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
  if (state.calibrating) {
    if (moves[e.key]) {
      const q = state.ruler[state.activeEnd];
      state.ruler[state.activeEnd] = {
        x: clamp(q.x + moves[e.key][0], 0, state.canvas.width),
        y: clamp(q.y + moves[e.key][1], 0, state.canvas.height),
      };
    } else if (e.key === ' ' || e.key === 'Spacebar') {
      state.activeEnd = state.activeEnd ? 0 : 1;
      say(state.activeEnd ? 'הקצה השני של הקו נבחר.' : 'הקצה הראשון של הקו נבחר.');
    } else return;
    e.preventDefault();
    render();
    return;
  }
  if (moves[e.key]) { state.x += moves[e.key][0]; state.y += moves[e.key][1]; keepInside(); }
  else if (e.key === '+' || e.key === '=') { const b = frameBox(); zoomAbout(b.x + b.w / 2, b.y + b.h / 2, 1.08); }
  else if (e.key === '-') { const b = frameBox(); zoomAbout(b.x + b.w / 2, b.y + b.h / 2, 1 / 1.08); }
  else return;
  e.preventDefault();
  render();
}

// ---------- UI ----------
function build() {
  const close = h('button', { type: 'button', className: 'p21-wall__close', textContent: 'סגירה' });
  const title = h('h2', { className: 'p21-wall__title', id: 'p21-wall-title' });
  const status = h('p', { className: 'p21-wall__status', role: 'status' });

  // Step 1: get the wall photo.
  // The file inputs are opened only by the visible buttons, which carry the
  // names. The inputs themselves stay out of the Tab order and out of the
  // screen-reader tree, so nobody lands on an unnamed, invisible control.
  const fileInput = (label) => {
    const n = h('input', { type: 'file', accept: 'image/*', className: 'p21-wall__file', tabIndex: -1 });
    n.setAttribute('aria-hidden', 'true');
    n.setAttribute('aria-label', label);
    return n;
  };
  const camIn = fileInput('צילום הקיר');
  camIn.setAttribute('capture', 'environment');
  const fileIn = fileInput('בחירת תמונה של הקיר');
  const camBtn = h('button', { type: 'button', className: 'btn btn-primary', textContent: 'צילום הקיר' });
  const fileBtn = h('button', { type: 'button', className: 'btn btn-secondary', textContent: 'בחירת תמונה מהמכשיר' });
  const start = h('div', { className: 'p21-wall__start' },
    h('p', { className: 'p21-wall__lead', textContent: 'מצלמים את הקיר מקדימה, ישר מולו, ומקבלים את המסגרת עליו. אחר כך אפשר להזיז אותה ולקבוע לה גודל אמיתי.' }),
    h('div', { className: 'p21-wall__actions' }, camBtn, fileBtn),
    h('p', { className: 'p21-wall__privacy', textContent: 'התמונה נשארת במכשיר שלך ולא נשלחת לשום מקום.' }),
    camIn, fileIn);

  // Step 2: the editor.
  // The canvas takes arrow keys, so it is an "application" region: screen
  // readers pass the keys through. The key help is linked to it.
  const canvas = h('canvas', { className: 'p21-wall__canvas', tabIndex: 0 });
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'תמונת הקיר עם המסגרת');
  canvas.setAttribute('aria-describedby', 'p21-wall-keys');
  const keys = h('p', { className: 'visually-hidden', id: 'p21-wall-keys' });
  const stage = h('div', { className: 'p21-wall__stage' }, canvas, keys);

  const sizeIn = h('input', { type: 'range', min: '15', max: '800', value: '100', id: 'p21-wall-size' });
  const sizeRow = h('div', { className: 'p21-wall__size' },
    h('label', { htmlFor: 'p21-wall-size', textContent: 'גודל' }), sizeIn);
  const realBadge = h('p', { className: 'p21-wall__real', hidden: true });
  const realBtn = h('button', { type: 'button', className: 'btn btn-secondary btn-small', textContent: 'קביעת גודל אמיתי' });
  const picIn = fileInput('תמונה שלך במסגרת');
  const picBtn = h('button', { type: 'button', className: 'btn btn-secondary btn-small', textContent: 'תמונה שלך במסגרת' });
  const againBtn = h('button', { type: 'button', className: 'btn btn-secondary btn-small', textContent: 'תמונת קיר אחרת' });
  const saveBtn = h('button', { type: 'button', className: 'btn btn-primary btn-small', textContent: 'שמירת התמונה' });
  const tools = h('div', { className: 'p21-wall__tools' },
    sizeRow, realBadge,
    h('div', { className: 'p21-wall__buttons' }, realBtn, picBtn, againBtn, saveBtn), picIn);

  // Calibration panel.
  const cmIn = h('input', { type: 'number', inputMode: 'decimal', min: '1', max: '1000', step: '0.1', id: 'p21-wall-cm', className: 'input' });
  const presetRow = h('div', { className: 'p21-wall__presets' },
    ...PRESETS.map((pr) => {
      const b = h('button', { type: 'button', className: 'p21-wall__chip' }, `${pr.label} `, h('span', { className: 'ltr', textContent: `${pr.cm}` }), ' ס״מ');
      b.addEventListener('click', () => { cmIn.value = String(pr.cm); cmIn.focus(); });
      return b;
    }));
  const calOk = h('button', { type: 'button', className: 'btn btn-primary btn-small', textContent: 'אישור' });
  const calCancel = h('button', { type: 'button', className: 'btn btn-secondary btn-small', textContent: 'ביטול' });
  const calErr = h('p', { className: 'p21-wall__err', role: 'alert' });
  const cal = h('div', { className: 'p21-wall__cal', hidden: true },
    h('p', { className: 'p21-wall__lead', textContent: 'גוררים את שני הקצוות של הקו אל שני הקצוות של משהו שאורכו ידוע בתמונה, למשל דף A4 שהדבקת על הקיר. אחר כך כותבים את האורך.' }),
    h('p', { className: 'p21-wall__keys', textContent: 'במקלדת: עוברים לתמונה, מקשי החצים מזיזים את הקצה המסומן, ומקש הרווח עובר לקצה השני.' }),
    presetRow,
    h('div', { className: 'field p21-wall__cm' }, h('label', { htmlFor: 'p21-wall-cm', textContent: 'האורך במציאות, בס״מ' }), cmIn),
    calErr,
    h('div', { className: 'p21-wall__buttons' }, calOk, calCancel));

  const editor = h('div', { className: 'p21-wall__editor', hidden: true }, stage, tools, cal);
  const hint = h('p', { className: 'p21-wall__hint' });

  const dialog = h('dialog', { className: 'p21-wall' },
    h('div', { className: 'p21-wall__head' }, title, close),
    start, editor, hint, status);
  dialog.setAttribute('aria-labelledby', 'p21-wall-title');
  document.body.append(dialog);

  // Events
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { pointers.clear(); gesture = null; state?.returnFocus?.focus?.(); });
  camBtn.addEventListener('click', () => camIn.click());
  fileBtn.addEventListener('click', () => fileIn.click());
  againBtn.addEventListener('click', () => (isTouch() ? camIn : fileIn).click());
  for (const inp of [camIn, fileIn]) inp.addEventListener('change', () => { if (inp.files[0]) useWall(inp.files[0]); inp.value = ''; });
  picBtn.addEventListener('click', () => picIn.click());
  picIn.addEventListener('change', async () => {
    const file = picIn.files[0]; picIn.value = '';
    if (!file) return;
    try { state.picture = await loadBitmap(file); render(); say('התמונה שלך בתוך המסגרת.'); }
    catch { say('לא הצלחתי לפתוח את התמונה. אפשר לנסות תמונה אחרת.'); }
  });
  sizeIn.addEventListener('input', () => {
    const b = frameBox();
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    state.scale = Number(sizeIn.value) / 100;
    sizeIn.setAttribute('aria-valuetext', `${sizeIn.value} אחוז`);
    const nb = frameBox();
    state.x = cx - nb.w / 2; state.y = cy - nb.h / 2;
    keepInside(); render();
  });
  realBtn.addEventListener('click', () => startCalibration());
  calCancel.addEventListener('click', () => endCalibration(false));
  calOk.addEventListener('click', () => endCalibration(true));
  cmIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); endCalibration(true); } });
  saveBtn.addEventListener('click', save);

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => { if (dialog.open) render(); });

  return { dialog, title, start, editor, canvas, keys, sizeIn, sizeRow, realBadge, realBtn, cal, cmIn, calErr, hint, status, camBtn, fileBtn, picBtn, againBtn, saveBtn, camIn, fileIn };
}

function say(text) { ui.status.textContent = ''; requestAnimationFrame(() => { ui.status.textContent = text; }); }

function syncSize() {
  ui.sizeIn.value = String(Math.round(state.scale * 100));
  ui.sizeIn.setAttribute('aria-valuetext', `${ui.sizeIn.value} אחוז`);
}

function setHint() {
  ui.hint.textContent = state.calibrating
    ? ''
    : state.calibrated
      ? (isTouch() ? 'המסגרת בגודל אמיתי. גוררים אותה כדי להזיז.' : 'המסגרת בגודל אמיתי. גוררים אותה, או משתמשים במקשי החצים, כדי להזיז.')
      : isTouch() ? 'גוררים את המסגרת כדי להזיז, ושתי אצבעות משנות גודל.' : 'גוררים את המסגרת או משתמשים במקשי החצים כדי להזיז. הגלגלת, המחוון או המקשים פלוס ומינוס משנים גודל.';
  // Key help for the canvas (read by screen readers with the canvas name).
  ui.keys.textContent = state.calibrating
    ? 'מקשי החצים מזיזים את הקצה המסומן של קו המדידה. Shift עם חץ מזיז יותר. מקש הרווח עובר לקצה השני.'
    : state.calibrated
      ? 'מקשי החצים מזיזים את המסגרת. Shift עם חץ מזיז יותר.'
      : 'מקשי החצים מזיזים את המסגרת. Shift עם חץ מזיז יותר. פלוס ומינוס משנים את הגודל.';
}

async function useWall(file) {
  say('פותח את התמונה…');
  try { state.wall = await loadBitmap(file); }
  catch { say('לא הצלחתי לפתוח את התמונה. אפשר לנסות תמונה אחרת.'); return; }
  const c = state.canvas;
  c.width = state.wall.width; c.height = state.wall.height;
  state.ctx = c.getContext('2d');
  state.pxPerMm = c.width / ASSUMED_WALL_MM;
  state.scale = 1; state.calibrated = false; state.calibrating = false;
  const b = frameBox();
  state.x = (c.width - b.w) / 2; state.y = (c.height - b.h) / 2 - c.height * 0.05;
  keepInside();
  ui.start.hidden = true; ui.editor.hidden = false;
  ui.sizeRow.hidden = false; ui.realBadge.hidden = true; ui.realBtn.textContent = 'קביעת גודל אמיתי';
  syncSize(); setHint(); render();
  ui.canvas.setAttribute('aria-label', `${state.product.name} על תמונה של הקיר שלך`);
  say('המסגרת על הקיר. הגודל משוער עד שקובעים גודל אמיתי.');
  ui.canvas.focus({ preventScroll: true });
}

function startCalibration() {
  const c = state.canvas;
  state.calibrating = true;
  state.ruler = state.ruler ?? [{ x: c.width * 0.35, y: c.height * 0.72 }, { x: c.width * 0.65, y: c.height * 0.72 }];
  state.activeEnd = 0;
  ui.cal.hidden = false; ui.calErr.textContent = '';
  ui.editor.classList.add('is-calibrating');
  setHint(); render();
  ui.cmIn.focus({ preventScroll: true });
}

function endCalibration(apply) {
  if (apply) {
    const cm = Number(String(ui.cmIn.value).replace(',', '.'));
    if (!(cm > 0 && cm <= 1000)) { ui.calErr.textContent = 'כדאי לכתוב אורך בס״מ, למשל 29.7.'; ui.cmIn.focus(); return; }
    const px = dist(state.ruler[0], state.ruler[1]);
    if (px < 20) { ui.calErr.textContent = 'הקו קצר מדי. כדאי למתוח אותו לאורך כל הפריט.'; return; }
    const b = frameBox();
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    state.pxPerMm = px / (cm * 10);
    state.scale = 1; state.calibrated = true;
    const nb = frameBox();
    state.x = cx - nb.w / 2; state.y = cy - nb.h / 2; keepInside();
    ui.sizeRow.hidden = true;
    ui.realBadge.hidden = false;
    ui.realBadge.textContent = `בגודל אמיתי: ${state.spec.W / 10} × ${state.spec.H / 10} ס״מ`;
    ui.realBtn.textContent = 'מדידה מחדש';
    say('המסגרת עכשיו בגודל האמיתי שלה.');
  }
  state.calibrating = false;
  ui.cal.hidden = true;
  ui.editor.classList.remove('is-calibrating');
  setHint(); render();
  ui.canvas.focus({ preventScroll: true });
}

async function save() {
  const wasCal = state.calibrating; state.calibrating = false; render();
  const blob = await new Promise((res) => state.canvas.toBlob(res, 'image/jpeg', 0.9));
  state.calibrating = wasCal; render();
  if (!blob) { say('לא הצלחתי לשמור את התמונה.'); return; }
  const name = `project21-${state.product.id}-on-my-wall.jpg`;
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: state.product.name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  say('התמונה נשמרה.');
}

/** Opens the tool for a product. mode 'camera' opens the camera straight away on phones. */
export function openWallTool(product, { mode, returnFocus } = {}) {
  ui ??= build();
  const same = state?.product?.id === product.id;
  state = {
    ...(same ? state : { wall: null, picture: null, ruler: null }),
    product, spec: frameSpec(product), canvas: ui.canvas, ctx: ui.canvas.getContext('2d'),
    returnFocus: returnFocus ?? document.activeElement,
    pxPerMm: same ? state.pxPerMm : 1, scale: same ? state.scale : 1,
    calibrated: same ? state.calibrated : false, calibrating: false,
    x: same ? state.x : 0, y: same ? state.y : 0,
  };
  ui.title.textContent = `${product.name} על הקיר שלך`;
  ui.camBtn.hidden = !isTouch();
  ui.fileBtn.className = isTouch() ? 'btn btn-secondary' : 'btn btn-primary';
  ui.start.hidden = !!state.wall; ui.editor.hidden = !state.wall;
  ui.cal.hidden = true; ui.editor.classList.remove('is-calibrating');
  ui.status.textContent = '';
  if (!ui.dialog.open) ui.dialog.showModal();
  if (state.wall) { setHint(); render(); ui.canvas.focus({ preventScroll: true }); }
  else { ui.hint.textContent = ''; (isTouch() ? ui.camBtn : ui.fileBtn).focus(); }
  if (mode === 'camera' && !state.wall && isTouch()) ui.camIn.click();
}

// For tests: the drawing is a pure function of the product and a 2D context.
export const _internals = { frameSpec, drawFrame };
