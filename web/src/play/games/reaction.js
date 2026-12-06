import { esc } from './common.js';

let goSeen = 0, lastPhase = null, keyBound = false, ctxRef = null;
export default {
  render(c) {
    const v = c.v;
    ctxRef = c;
    if (v.phase === 'go' && lastPhase !== 'go') goSeen = performance.now();
    lastPhase = v.phase;
    const mine = v.times[c.me];
    const fs = v.false[c.me];
    let msg = { wait: fs ? 'False start! 😬 Wait for the next round' : 'Wait for green…', go: mine != null ? `${mine} ms!` : 'CLICK!', result: '', end: 'Done!' }[v.phase];
    if (v.phase === 'result') msg = v.winner ? `${esc(c.member(v.winner)?.name)} wins the round!` : 'Nobody clicked!';
    const ranked = Object.entries(v.times).sort((a, b) => a[1] - b[1]);
    return `<div class="rx">
      <p class="mono label">Round ${Math.min(v.round, v.rounds)} of ${v.rounds}</p>
      <button type="button" class="rx__pad rx__pad--${fs ? 'false' : v.phase}" data-rx>${msg}<small>${v.phase === 'wait' && !fs ? 'Don’t click yet' : v.phase === 'go' && mine == null ? 'tap / click / space' : ''}</small></button>
      <div class="rx__cols"><div><p class="mono label">This round</p><ol class="mini-rank">${ranked.map(([id, ms]) => `<li>${c.chip(id)} <b>${ms} ms</b></li>`).join('') || '<li class="muted">—</li>'}${Object.keys(v.false).map((id) => `<li>${c.chip(id)} <b>false start</b></li>`).join('')}</ol></div>
      <div><p class="mono label">Round wins</p><ol class="mini-rank">${Object.entries(v.wins).sort((a, b) => b[1] - a[1]).map(([id, w]) => `<li>${c.chip(id)} <b>${w}</b></li>`).join('')}</ol></div></div>
    </div>`;
  },
  after(body, c) {
    const fire = () => { const v = ctxRef?.v; if (!v) return; c.send({ type: 'click', ms: v.phase === 'go' ? Math.round(performance.now() - goSeen) : 0 }); };
    const pad = body.querySelector('[data-rx]');
    if (pad) pad.onpointerdown = (e) => { e.preventDefault(); fire(); };
    if (!keyBound) {
      keyBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.code !== 'Space' || !document.querySelector('[data-rx]') || e.target.matches('input,textarea')) return;
        e.preventDefault();
        if (!e.repeat) document.querySelector('[data-rx]').dispatchEvent(new PointerEvent('pointerdown'));
      });
    }
  },
};
