// Reusable drawing pad: normalized strokes [{c, w, p:[[x,y]...]}] with coords 0..1.
// A stroke with f:1 is a bucket fill at its single point.
const BG = '#fbfaf7';
const PALETTE = ['#111111', '#ffffff', '#e53935', '#ff9800', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ec407a', '#795548'];
const PALETTE_FULL = [
  '#ffffff', '#c1c1c1', '#7a7a7a', '#111111',
  '#ef130b', '#8c1c13', '#ff7100', '#c25a00', '#ffe400', '#e8a200',
  '#00cc00', '#00702b', '#00ff91', '#00a676', '#00b2ff', '#0055a3',
  '#231fd3', '#0e0865', '#a300ba', '#550069', '#df69a7', '#a3004f',
  '#ffac8e', '#cc774d', '#a0522d', '#63300d',
];
const SIZES = [3, 6, 12, 24];
const SIZES_FULL = [3, 7, 14, 24, 38];

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

/** Scanline flood fill on the canvas pixels, with a little tolerance for anti-aliased edges. */
function floodFill(ctx, x, y, color) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  x = Math.min(W - 1, Math.max(0, Math.floor(x))); y = Math.min(H - 1, Math.max(0, Math.floor(y)));
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const at = (y * W + x) * 4;
  const t = [d[at], d[at + 1], d[at + 2]];
  const [r, g, b] = hexRgb(color);
  if (Math.abs(t[0] - r) + Math.abs(t[1] - g) + Math.abs(t[2] - b) < 8) return;
  const TOL = 90;
  const seen = new Uint8Array(W * H);
  const match = (i) => !seen[i] && Math.abs(d[i * 4] - t[0]) + Math.abs(d[i * 4 + 1] - t[1]) + Math.abs(d[i * 4 + 2] - t[2]) <= TOL;
  const stack = [x, y];
  while (stack.length) {
    const sy = stack.pop(), sx = stack.pop();
    let lx = sx;
    while (lx > 0 && match(sy * W + lx - 1)) lx--;
    let up = false, down = false;
    for (let cx = lx; cx < W && match(sy * W + cx); cx++) {
      const i = sy * W + cx;
      seen[i] = 1;
      d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
      if (sy > 0) { const m = match(i - W); if (m && !up) { stack.push(cx, sy - 1); up = true; } else if (!m) up = false; }
      if (sy < H - 1) { const m = match(i + W); if (m && !down) { stack.push(cx, sy + 1); down = true; } else if (!m) down = false; }
    }
  }
  // grow the fill by one pixel so it tucks under the anti-aliased outline
  const grow = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i]) continue;
    const px = i % W;
    if ((px > 0 && seen[i - 1]) || (px < W - 1 && seen[i + 1]) || (i >= W && seen[i - W]) || (i < W * (H - 1) && seen[i + W])) grow.push(i);
  }
  for (const i of grow) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}

/** Straight line, rectangle or ellipse between two points (t: 'l' | 'r' | 'e'; k:1 = solid). */
function drawShape(ctx, s, W, H) {
  const [a, b] = [s.p[0], s.p[s.p.length - 1]];
  const x1 = a[0] * W, y1 = a[1] * H, x2 = b[0] * W, y2 = b[1] * H;
  ctx.beginPath();
  if (s.t === 'l') { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); return; }
  if (s.t === 'r') ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  else ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
  if (s.k) ctx.fill(); else ctx.stroke();
}

export function drawStrokes(ctx, strokes, W, H) {
  const k = W / 800;
  for (const s of strokes) {
    if (!s?.p?.length) continue;
    if (s.f) { floodFill(ctx, s.p[0][0] * W, s.p[0][1] * H, s.c); continue; }
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
    ctx.lineWidth = s.w * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (s.t && s.p.length >= 2) { drawShape(ctx, s, W, H); continue; }
    if (s.p.length === 1) { ctx.beginPath(); ctx.arc(s.p[0][0] * W, s.p[0][1] * H, (s.w * k) / 2, 0, Math.PI * 2); ctx.fill(); continue; }
    ctx.beginPath();
    ctx.moveTo(s.p[0][0] * W, s.p[0][1] * H);
    for (let i = 1; i < s.p.length - 1; i++) {
      const mx = (s.p[i][0] + s.p[i + 1][0]) / 2, my = (s.p[i][1] + s.p[i + 1][1]) / 2;
      ctx.quadraticCurveTo(s.p[i][0] * W, s.p[i][1] * H, mx * W, my * H);
    }
    const l = s.p[s.p.length - 1];
    ctx.lineTo(l[0] * W, l[1] * H);
    ctx.stroke();
  }
}

/** Static thumbnail for showing a finished drawing. */
export function drawingImg(strokes, w = 400) {
  const c = document.createElement('canvas');
  c.width = w; c.height = Math.round(w * 0.75);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = BG; x.fillRect(0, 0, c.width, c.height);
  drawStrokes(x, strokes || [], c.width, c.height);
  return `<img class="drawing" src="${c.toDataURL('image/png')}" alt="A player drawing" />`;
}

const ICONS = {
  brush: '<path d="M14 4l6 6-9 9H5v-6z"/><path d="M12 6l6 6"/>',
  eraser: '<path d="M4 15l9-9 7 7-6 6H8z"/><path d="M9 19h11"/>',
  fill: '<path d="M5 11l7-7 7 7-7 7z"/><path d="M19 15c0 1.5 1 2.5 1 3.5a1 1 0 0 1-2 0c0-1 1-2 1-3.5z"/>',
  line: '<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.6"/><circle cx="19" cy="5" r="1.6"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  picker: '<path d="M14.5 5.5l4 4M17 3.5a2.1 2.1 0 0 1 3 3L17.5 9 15 6.5z"/><path d="M15.5 8.5L7 17l-3 1 1-3 8.5-8.5"/>',
  solid: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 20L20 4" /><path d="M20 4v13a3 3 0 0 1-3 3H4z" fill="currentColor"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  clear: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const TOOLS = [
  ['brush', 'Brush', 'B'], ['eraser', 'Eraser', 'E'], ['fill', 'Fill bucket', 'F'], ['picker', 'Pick a colour from the drawing', 'I'],
  ['line', 'Straight line', 'L'], ['rect', 'Rectangle', 'R'], ['ellipse', 'Circle / ellipse', 'O'],
];
const SHAPE = { line: 'l', rect: 'r', ellipse: 'e' };

export function createPad({ editable = true, tools = true, full = false, fixedColor = null, width = 6, onStroke, onLive, onUndo, onClear } = {}) {
  const palette = full ? PALETTE_FULL : PALETTE;
  const sizes = full ? SIZES_FULL : SIZES;
  const el = document.createElement('div');
  el.className = `pad ${full ? 'pad--full' : ''}`;
  el.dataset.mode = 'brush';
  const colorsHTML = `<div class="pad__colors">${palette.map((c) => `<button type="button" class="pad__color ${c === (full ? '#111111' : palette[0]) ? 'is-on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div>`;
  const sizesHTML = `<div class="pad__sizes">${sizes.map((s) => `<button type="button" class="pad__size ${s === (full ? 7 : width) ? 'is-on' : ''}" data-s="${s}" aria-label="Brush size ${s}"><i style="--s:${Math.min(s, 22)}px"></i></button>`).join('')}</div>`;
  const fullHTML = `<div class="pad__tools pad__tools--full">
    <div class="pad__row">${colorsHTML}<label class="pad__custom" title="Any colour"><input type="color" value="#111111" data-custom aria-label="Pick any colour" /><i></i></label></div>
    <div class="pad__row pad__row--tools">
      <div class="pad__modes">${TOOLS.map(([m, label, key]) => `<button type="button" class="pad__mode ${m === 'brush' ? 'is-on' : ''}" data-mode="${m}" title="${label} (${key})" aria-label="${label}">${svg(m)}</button>`).join('')}<button type="button" class="pad__mode pad__solid" data-solid title="Solid shapes (S)" aria-label="Solid shapes" aria-pressed="false">${svg('solid')}</button></div>
      ${sizesHTML}
      <div class="pad__btns"><button type="button" class="pad__mode" data-undo title="Undo (Ctrl+Z)" aria-label="Undo">${svg('undo')}</button><button type="button" class="pad__mode" data-redo title="Redo (Ctrl+Y)" aria-label="Redo">${svg('redo')}</button><button type="button" class="pad__mode pad__mode--danger" data-clear title="Clear the canvas" aria-label="Clear">${svg('clear')}</button></div>
    </div>
  </div>`;
  const smallHTML = `<div class="pad__tools">${colorsHTML}${sizesHTML}<div class="pad__btns"><button type="button" class="btn-ghost small" data-undo title="Undo (Ctrl+Z)">Undo</button><button type="button" class="btn-ghost small" data-clear>Clear</button></div></div>`;
  el.innerHTML = `<div class="pad__frame"><canvas class="pad__canvas" aria-label="Drawing canvas"></canvas></div>${tools ? (full ? fullHTML : smallHTML) : ''}`;
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  // committed strokes live on an offscreen layer, so live previews don't replay every fill
  const base = document.createElement('canvas');
  const bctx = base.getContext('2d', { willReadFrequently: true });
  let strokes = [];
  let redo = [];
  let live = null; // remote in-progress stroke
  let cur = null;
  let color = fixedColor || (full ? '#111111' : palette[0]);
  let size = full ? 7 : width;
  let mode = 'brush';
  let solid = false;
  let canDraw = editable;
  let lastLive = 0;

  function rebuild() {
    bctx.fillStyle = BG; bctx.fillRect(0, 0, base.width, base.height);
    drawStrokes(bctx, strokes, base.width, base.height);
  }
  function redraw() {
    ctx.drawImage(base, 0, 0);
    if (live) drawStrokes(ctx, [live], canvas.width, canvas.height);
    if (cur) drawStrokes(ctx, [cur], canvas.width, canvas.height);
  }
  function commit(s) { strokes.push(s); drawStrokes(bctx, [s], base.width, base.height); }
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.width * 0.75 * dpr);
    if (w === canvas.width && h === canvas.height) return;
    canvas.width = base.width = w;
    canvas.height = base.height = h;
    rebuild(); redraw();
  }
  new ResizeObserver(resize).observe(canvas);

  const setColor = (c, fromPalette = null) => {
    color = c;
    el.querySelectorAll('.pad__color').forEach((b) => b.classList.toggle('is-on', fromPalette ? b === fromPalette : b.dataset.c === c));
    const custom = el.querySelector('.pad__custom');
    if (custom) { custom.style.setProperty('--c', c); custom.classList.toggle('is-on', !palette.includes(c)); custom.querySelector('input').value = c; }
    if (mode === 'eraser' || mode === 'picker') setMode('brush');
  };
  const setMode = (m) => { mode = m; el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === m)); el.dataset.mode = m; };
  const toggleSolid = () => { solid = !solid; const b = el.querySelector('[data-solid]'); if (b) { b.classList.toggle('is-on', solid); b.setAttribute('aria-pressed', solid); } };
  const finish = (s) => { commit(s); redo = []; redraw(); onStroke?.(s); };

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!canDraw) return;
    e.preventDefault();
    const p = pos(e);
    if (mode === 'picker') {
      const px = bctx.getImageData(Math.min(base.width - 1, Math.floor(p[0] * base.width)), Math.min(base.height - 1, Math.floor(p[1] * base.height)), 1, 1).data;
      setColor(`#${[px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
      return;
    }
    if (mode === 'fill') { finish({ c: color, w: 1, f: 1, p: [p] }); return; }
    canvas.setPointerCapture(e.pointerId);
    const t = SHAPE[mode];
    cur = t ? { c: color, w: size, t, p: [p, p], ...(solid && t !== 'l' ? { k: 1 } : {}) } : { c: mode === 'eraser' ? BG : color, w: size, p: [p] };
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const p = pos(e);
    if (cur.t) cur.p[1] = p;
    else {
      const l = cur.p[cur.p.length - 1];
      if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.003) return;
      cur.p.push(p);
    }
    redraw();
    if (onLive && performance.now() - lastLive > 60) { lastLive = performance.now(); onLive({ ...cur, p: cur.p.slice(-150) }); }
  });
  const end = () => {
    if (!cur) return;
    const s = cur;
    cur = null;
    if (s.t) { const [a, b] = s.p; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.004) { redraw(); return; } }
    if (s.p.length > 600) s.p = s.p.filter((_, i) => i % Math.ceil(s.p.length / 600) === 0);
    finish(s);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  const undo = () => { if (!strokes.length) return; redo.push(strokes.pop()); rebuild(); redraw(); onUndo?.(); };
  const doRedo = () => { const s = redo.pop(); if (!s) return; commit(s); redraw(); onStroke?.(s); };
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]'), s = e.target.closest('[data-s]'), m = e.target.closest('[data-mode]');
    if (c) setColor(c.dataset.c, c);
    if (s) { size = +s.dataset.s; el.querySelectorAll('.pad__size').forEach((b) => b.classList.toggle('is-on', b === s)); if (mode === 'fill' || mode === 'picker') setMode('brush'); }
    if (m) setMode(m.dataset.mode);
    if (e.target.closest('[data-solid]')) { toggleSolid(); if (!SHAPE[mode] || mode === 'line') setMode('rect'); }
    if (e.target.closest('[data-undo]')) undo();
    if (e.target.closest('[data-redo]')) doRedo();
    if (e.target.closest('[data-clear]')) { strokes = []; redo = []; rebuild(); redraw(); onClear?.(); }
  });
  el.querySelector('[data-custom]')?.addEventListener('input', (e) => setColor(e.target.value));
  if (full) {
    document.addEventListener('keydown', (e) => {
      if (!canDraw || !el.isConnected || e.target.closest('input,textarea,select,[contenteditable]')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === 's') { toggleSolid(); return; }
      const m = { b: 'brush', e: 'eraser', f: 'fill', i: 'picker', l: 'line', r: 'rect', o: 'ellipse' }[k];
      if (m) setMode(m);
    });
  }

  return {
    el,
    get strokes() { return strokes; },
    setStrokes(s) {
      s = s || [];
      live = null;
      // cheap path: the server list just grew by our known strokes
      const sig = (x) => (x?.p ? `${x.c}|${x.p.length}|${x.f || 0}|${x.t || ''}|${x.p[0]}` : '-');
      if (s.length >= strokes.length && strokes.every((x, i) => sig(s[i]) === sig(x))) {
        for (const x of s.slice(strokes.length)) commit(x);
      } else { strokes = s.slice(); rebuild(); }
      redraw();
    },
    add(s) { commit(s); live = null; redraw(); },
    live(s) { live = s; redraw(); },
    clear() { strokes = []; redo = []; rebuild(); redraw(); },
    setEditable(b) { canDraw = b; el.classList.toggle('is-locked', !b); if (!b) cur = null; },
    setColor(c) { color = c; },
    redraw,
  };
}
