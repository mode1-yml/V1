// Reusable drawing pad: normalized strokes [{c, w, p:[[x,y]...]}] with coords 0..1.
const PALETTE = ['#111111', '#ffffff', '#e53935', '#ff9800', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ec407a', '#795548'];
const SIZES = [3, 6, 12, 24];

export function drawStrokes(ctx, strokes, W, H) {
  const k = W / 800;
  for (const s of strokes) {
    if (!s?.p?.length) continue;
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
  const x = c.getContext('2d');
  x.fillStyle = '#fbfaf7'; x.fillRect(0, 0, c.width, c.height);
  drawStrokes(x, strokes || [], c.width, c.height);
  return `<img class="drawing" src="${c.toDataURL('image/png')}" alt="A player drawing" />`;
}

export function createPad({ editable = true, tools = true, fixedColor = null, width = 6, onStroke, onLive, onUndo, onClear } = {}) {
  const el = document.createElement('div');
  el.className = 'pad';
  el.innerHTML = `<div class="pad__frame"><canvas class="pad__canvas" aria-label="Drawing canvas"></canvas></div>${tools ? `<div class="pad__tools">
    <div class="pad__colors">${PALETTE.map((c, i) => `<button type="button" class="pad__color ${i === 0 ? 'is-on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
    <div class="pad__sizes">${SIZES.map((s) => `<button type="button" class="pad__size ${s === width ? 'is-on' : ''}" data-s="${s}" aria-label="Brush ${s}"><i style="--s:${Math.min(s, 18)}px"></i></button>`).join('')}</div>
    <div class="pad__btns"><button type="button" class="btn-ghost small" data-undo>Undo</button><button type="button" class="btn-ghost small" data-clear>Clear</button></div>
  </div>` : ''}`;
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let strokes = [];
  let live = null; // remote in-progress stroke
  let cur = null;
  let color = fixedColor || PALETTE[0];
  let size = width;
  let canDraw = editable;
  let lastLive = 0;

  function redraw() {
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, W, H);
    drawStrokes(ctx, strokes, W, H);
    if (live) drawStrokes(ctx, [live], W, H);
    if (cur) drawStrokes(ctx, [cur], W, H);
  }
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.width * 0.75 * dpr);
    redraw();
  }
  new ResizeObserver(resize).observe(canvas);

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!canDraw) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    cur = { c: color, w: size, p: [pos(e)] };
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
    strokes.push(s);
    redraw();
    onStroke?.(s);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]'), s = e.target.closest('[data-s]');
    if (c) { color = c.dataset.c; el.querySelectorAll('.pad__color').forEach((b) => b.classList.toggle('is-on', b === c)); }
    if (s) { size = +s.dataset.s; el.querySelectorAll('.pad__size').forEach((b) => b.classList.toggle('is-on', b === s)); }
    if (e.target.closest('[data-undo]')) { strokes.pop(); redraw(); onUndo?.(); }
    if (e.target.closest('[data-clear]')) { strokes = []; redraw(); onClear?.(); }
  });

  return {
    el,
    get strokes() { return strokes; },
    setStrokes(s) { strokes = (s || []).slice(); live = null; redraw(); },
    add(s) { strokes.push(s); live = null; redraw(); },
    live(s) { live = s; redraw(); },
    clear() { strokes = []; redraw(); },
    setEditable(b) { canDraw = b; el.classList.toggle('is-locked', !b); },
    setColor(c) { color = c; },
    redraw,
  };
}
