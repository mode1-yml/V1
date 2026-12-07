// The Lodge: the in-page part. The 3D game itself runs full screen (lodge/engine.js) and is
// only downloaded when this game starts.
import { esc } from './common.js';

let engine = null, loading = null, gid = null, C = null, pending = [];

function ensure(c) {
  const v = c.v;
  if (!v) return;
  if (engine && (engine.destroyed || gid !== v.gid)) { if (!engine.destroyed) engine.destroy(); engine = null; }
  if (engine || loading) return;
  gid = v.gid;
  loading = import('../lodge/engine.js').then((m) => {
    loading = null;
    if (gid !== C?.v?.gid) return;
    engine = m.startLodge({ getCtx: () => C });
    engine.update(C.v);
    for (const [t, d] of pending) engine.fx(t, d);
    pending = [];
  }).catch((e) => { loading = null; console.error(e); });
}

export default {
  render(c) {
    C = c;
    const v = c.v;
    if (!v) return '';
    const st = (id) => { const p = v.players[id]; return p?.escaped ? 'escaped' : p?.alive ? 'inside' : 'taken'; };
    return `<div class="lodge-host" data-lodge-host>
      <p class="mono label">The Lodge runs full screen</p>
      <button type="button" class="btn" data-lodge-open>${engine && !engine.minimized ? 'Playing…' : 'Return to the lodge'}</button>
      <ul class="lodge-host__list">${v.ids.map((id) => `<li>${c.chip(id)} <span class="tag">${st(id)}</span></li>`).join('')}</ul>
      <p class="small muted">${v.power ? 'Power: on.' : 'Power: off.'} ${v.gas ? 'Fuel: in.' : ''} ${v.keys ? 'Keys: in.' : ''} ${v.phase === 'escape' ? '<b>The engine is running.</b>' : ''}</p>
      <p class="small muted">${esc('Tip: use headphones. On a phone, turn it sideways.')}</p>
    </div>`;
  },
  after(body, c) {
    C = c;
    ensure(c);
    engine?.update(c.v);
    const btn = body.querySelector('[data-lodge-open]');
    if (btn) btn.onclick = () => engine?.show();
  },
  fx(type, data) {
    if (engine) engine.fx(type, data);
    else if (loading) { pending.push([type, data]); if (pending.length > 40) pending.shift(); }
  },
};
