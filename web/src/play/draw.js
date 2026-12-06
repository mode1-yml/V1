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

export function drawStrokes(ctx, strokes, W, H) {
  const k = W / 800;
  for (const s of strokes) {
    if (!s?.p?.length) continue;
    if (s.f) { floodFill(ctx, s.p[0][0] * W, s.p[0][1] * H, s.c); continue; }
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
    ctx.lineWidth = s.w * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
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
  brush: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4l6 6-9 9H5v-6z"/><path d="M12 6l6 6"/></svg>',
  fill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l7-7 7 7-7 7z"/><path d="M19 15c0 1.5 1 2.5 1 3.5a1 1 0 0 1-2 0c0-1 1-2 1-3.5z"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15l9-9 7 7-6 6H8z"/><path d="M9 19h11"/></svg>',
};

export function createPad({ editable = true, tools = true, full = false, fixedColor = null, width = 6, onStroke, onLive, onUndo, onClear } = {}) {
  const palette = full ? PALETTE_FULL : PALETTE;
  const sizes = full ? SIZES_FULL : SIZES;
  const el = document.createElement('div');
  el.className = `pad ${full ? 'pad--full' : ''}`;
  el.innerHTML = `<div class="pad__frame"><canvas class="pad__canvas" aria-label="Drawing canvas"></canvas></div>${tools ? `<div class="pad__tools">
    <div class="pad__colors">${palette.map((c) => `<button type="button" class="pad__color ${c === (full ? '#111111' : palette[0]) ? 'is-on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
    <div class="pad__sizes">${sizes.map((s) => `<button type="button" class="pad__size ${s === (full ? 7 : width) ? 'is-on' : ''}" data-s="${s}" aria-label="Brush size ${s}"><i style="--s:${Math.min(s, 20)}px"></i></button>`).join('')}</div>
    ${full ? `<div class="pad__modes">${['brush', 'fill', 'eraser'].map((m) => `<button type="button" class="pad__mode ${m === 'brush' ? 'is-on' : ''}" data-mode="${m}" title="${m === 'brush' ? 'Brush (B)' : m === 'fill' ? 'Fill bucket (F)' : 'Eraser (E)'}" aria-label="${m}">${ICONS[m]}</button>`).join('')}</div>` : ''}
    <div class="pad__btns"><button type="button" class="btn-ghost small" data-undo title="Undo (Ctrl+Z)">Undo</button><button type="button" class="btn-ghost small" data-clear>Clear</button></div>
  </div>` : ''}`;
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  // committed strokes live on an offscreen layer, so live previews don't replay every fill
  const base = document.createElement('canvas');
  const bctx = base.getContext('2d', { willReadFrequently: true });
  let strokes = [];
  let live = null; // remote in-progress stroke
  let cur = null;
  let color = fixedColor || (full ? '#111111' : palette[0]);
  let size = full ? 7 : width;
  let mode = 'brush';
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

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!canDraw) return;
    e.preventDefault();
    if (mode === 'fill') {
      const s = { c: color, w: 1, f: 1, p: [pos(e)] };
      commit(s); redraw(); onStroke?.(s);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    cur = { c: mode === 'eraser' ? BG : color, w: size, p: [pos(e)] };
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const p = pos(e);
    const l = cur.p[cur.p.length - 1];
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.003) return;
    cur.p.push(p);
    redraw();
    if (onLive && performance.now() - lastLive > 60) { lastLive = performance.now(); onLive({ ...cur, p: cur.p.slice(-150) }); }
  });
  const end = () => {
    if (!cur) return;
    const s = cur;
    cur = null;
    if (s.p.length > 600) s.p = s.p.filter((_, i) => i % Math.ceil(s.p.length / 600) === 0);
    commit(s);
    redraw();
    onStroke?.(s);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  const setMode = (m) => { mode = m; el.querySelectorAll('.pad__mode').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === m)); el.dataset.mode = m; };
  const undo = () => { strokes.pop(); rebuild(); redraw(); onUndo?.(); };
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]'), s = e.target.closest('[data-s]'), m = e.target.closest('[data-mode]');
    if (c) { color = c.dataset.c; el.querySelectorAll('.pad__color').forEach((b) => b.classList.toggle('is-on', b === c)); if (mode === 'eraser') setMode('brush'); }
    if (s) { size = +s.dataset.s; el.querySelectorAll('.pad__size').forEach((b) => b.classList.toggle('is-on', b === s)); if (mode === 'fill') setMode('brush'); }
    if (m) setMode(m.dataset.mode);
    if (e.target.closest('[data-undo]')) undo();
    if (e.target.closest('[data-clear]')) { strokes = []; rebuild(); redraw(); onClear?.(); }
  });
  if (full) {
    document.addEventListener('keydown', (e) => {
      if (!canDraw || !el.isConnected || e.target.closest('input,textarea,select,[contenteditable]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const m = { b: 'brush', f: 'fill', e: 'eraser' }[e.key.toLowerCase()];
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
      const sig = (x) => (x?.p ? `${x.c}|${x.p.length}|${x.f || 0}|${x.p[0]}` : '-');
      if (s.length >= strokes.length && strokes.every((x, i) => sig(s[i]) === sig(x))) {
        for (const x of s.slice(strokes.length)) commit(x);
      } else { strokes = s.slice(); rebuild(); }
      redraw();
    },
    add(s) { commit(s); live = null; redraw(); },
    live(s) { live = s; redraw(); },
    clear() { strokes = []; rebuild(); redraw(); },
    setEditable(b) { canDraw = b; el.classList.toggle('is-locked', !b); },
    setColor(c) { color = c; },
    redraw,
  };
}
