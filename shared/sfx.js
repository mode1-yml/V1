// Small UI sounds made with the Web Audio API (no audio files) and a click ripple.
// Sound on/off is remembered in localStorage ('mm-sound') and shared by every page.

const KEY = 'mm-sound';
let ctx = null;
let on = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();
const listeners = new Set();

function ac() {
  if (typeof window === 'undefined') return null;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

/** One short tone. f: start Hz, to: end Hz, t: delay s, d: length s, v: volume, type: wave. */
function tone({ f, to = f, t = 0, d = 0.12, v = 0.08, type = 'sine' }) {
  const a = ac();
  if (!a) return;
  const at = a.currentTime + t + 0.005;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + d);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g).connect(a.destination);
  o.start(at);
  o.stop(at + d + 0.02);
}

const SOUNDS = {
  click: () => tone({ f: 720, to: 520, d: 0.05, v: 0.05, type: 'triangle' }),
  pick: () => tone({ f: 520, to: 880, d: 0.08, v: 0.06, type: 'triangle' }),
  pop: () => { tone({ f: 600, to: 900, d: 0.09, v: 0.06 }); },
  message: () => tone({ f: 980, to: 1200, d: 0.06, v: 0.035 }),
  join: () => { tone({ f: 523, d: 0.1, v: 0.06 }); tone({ f: 784, t: 0.08, d: 0.14, v: 0.06 }); },
  leave: () => { tone({ f: 659, d: 0.1, v: 0.05 }); tone({ f: 440, t: 0.08, d: 0.16, v: 0.05 }); },
  start: () => [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: i * 0.08, d: 0.16, v: 0.06, type: 'triangle' })),
  good: () => { tone({ f: 660, to: 1320, d: 0.18, v: 0.08, type: 'triangle' }); tone({ f: 990, t: 0.1, d: 0.2, v: 0.05 }); },
  turn: () => { tone({ f: 880, d: 0.12, v: 0.06 }); tone({ f: 1175, t: 0.12, d: 0.2, v: 0.06 }); },
  tick: () => tone({ f: 1200, d: 0.035, v: 0.04, type: 'square' }),
  over: () => [784, 659, 523, 784].forEach((f, i) => tone({ f, t: i * 0.11, d: i === 3 ? 0.4 : 0.14, v: 0.06, type: 'triangle' })),
  error: () => { tone({ f: 220, to: 160, d: 0.18, v: 0.07, type: 'sawtooth' }); },
};

export const sfx = {
  play(name) { if (on && SOUNDS[name]) { try { SOUNDS[name](); } catch {} } },
  /** A very short square-wave blip for typewriter text; f sets the voice. */
  blip(f = 440) { if (on) { try { tone({ f, d: 0.035, v: 0.025, type: 'square' }); } catch {} } },
  /** A low buzz for glitches. */
  buzz() { if (on) { try { tone({ f: 90, to: 60, d: 0.25, v: 0.05, type: 'sawtooth' }); tone({ f: 1800, to: 300, t: 0.05, d: 0.08, v: 0.02, type: 'square' }); } catch {} } },
  get on() { return on; },
  set(v) {
    on = !!v;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {}
    listeners.forEach((fn) => fn(on));
    if (on) SOUNDS.pick();
  },
  toggle() { sfx.set(!on); },
  onChange(fn) { listeners.add(fn); },
};

const PRESSABLE = 'button, .btn, .btn-ghost, a[href], [data-act], [role="button"], summary, label.opt, input[type="checkbox"], input[type="radio"], select';
const RIPPLE = '.btn, .btn-ghost, .gcard, .oroom, .sr__choice, .sr__thumb, .pad__mode, .vbtn, .topbar__me, .pchoice, .chip, [data-act]:not(svg *)';

/** Click sounds + a flat translucent ripple on buttons and cards. Call once per page. */
export function initClickFx() {
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const el = e.target.closest(RIPPLE);
    if (!el || el.disabled || el.matches('canvas, input, textarea')) return;
    if (getComputedStyle(el).position === 'static') el.classList.add('fx-host');
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const wrap = document.createElement('span');
    wrap.className = 'fx-ripple';
    const dot = document.createElement('i');
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    wrap.append(dot);
    el.append(wrap);
    setTimeout(() => wrap.remove(), 600);
  }, { passive: true });
  document.addEventListener('click', (e) => {
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.closest('[data-nosfx]')) return;
    sfx.play(el.matches('input[type="checkbox"], input[type="radio"]') ? 'pick' : 'click');
  }, true);
}
