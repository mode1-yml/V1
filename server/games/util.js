export const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
export const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
export const fail = (msg) => { throw new Error(msg); };
export const idx = (players, id) => players.findIndex((p) => p.id === id);

/** Validate a drawing payload: [{c:'#hex', w:num, p:[[x,y],...]}] with coords 0..1 */
export function cleanStrokes(strokes, maxStrokes = 400, maxPts = 4000) {
  if (!Array.isArray(strokes)) return [];
  const out = [];
  let total = 0;
  for (const s of strokes.slice(0, maxStrokes)) {
    if (!s || !Array.isArray(s.p)) continue;
    const pts = [];
    for (const pt of s.p) {
      if (total >= maxPts) break;
      const x = +pt?.[0], y = +pt?.[1];
      if (Number.isFinite(x) && Number.isFinite(y)) { pts.push([Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, y)) * 1000) / 1000]); total++; }
    }
    if (!pts.length) continue;
    const st = { c: /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : '#111111', w: Math.min(40, Math.max(1, +s.w || 4)), p: pts };
    if (s.f) { st.f = 1; st.p = pts.slice(0, 1); } // bucket fill at one point
    else if (['l', 'r', 'e'].includes(s.t) && pts.length >= 2) { // line / rectangle / ellipse between two points
      st.t = s.t; st.p = [pts[0], pts[pts.length - 1]];
      if (s.k && s.t !== 'l') st.k = 1;
    }
    out.push(st);
  }
  return out;
}
