// The Lodge: the in-page part. The 3D game itself runs full screen (lodge/engine.js) and is
// only downloaded when this game starts.
import { esc } from './common.js';

let engine = null, loading = null, gid = null, C = null, pending = [], failed = null, tries = 0;

function ensure(c, force = false) {
  const v = c.v;
  if (!v) return;
  if (engine && (engine.destroyed || gid !== v.gid)) { if (!engine.destroyed) engine.destroy(); engine = null; }
  if (engine || loading) return;
  if (failed && !force) return;
  gid = v.gid;
  failed = null;
  loading = import('../lodge/engine.js').then((m) => {
    loading = null;
    if (gid !== C?.v?.gid) return;
    engine = m.startLodge({ getCtx: () => C });
    engine.update(C.v);
    for (const [t, d] of pending) engine.fx(t, d);
    pending = [];
    tries = 0;
    sessionStorage.removeItem('lg-reloaded');
    C.rerender?.();
  }).catch((e) => {
    loading = null;
    console.error('[lodge]', e);
    // a half-built full-screen layer would cover the page: take it away
    document.querySelectorAll('body > .lg').forEach((el) => el.remove());
    document.documentElement.classList.remove('lg-on');
    const chunk = /dynamically imported module|Failed to fetch|Importing a module script failed|error loading/i.test(String(e?.message || e));
    // the site was updated while this page was open: the old 3D files are gone, so load the new page
    if (chunk && !sessionStorage.getItem('lg-reloaded')) { sessionStorage.setItem('lg-reloaded', '1'); location.reload(); return; }
    failed = chunk ? 'The game files could not be downloaded. Reload the page (Ctrl+Shift+R) and try again.'
      : /webgl|context/i.test(String(e?.message || e)) ? '3D graphics (WebGL) are turned off or not supported in this browser. Turn on hardware acceleration in your browser settings, or try Chrome or Edge.'
      : `The 3D game could not start: ${String(e?.message || e).slice(0, 140)}`;
    C?.rerender?.();
  });
}

export default {
  render(c) {
    C = c;
    const v = c.v;
    if (!v) return '';
    const st = (id) => { const p = v.players[id]; return p?.escaped ? 'escaped' : p?.alive ? 'inside' : 'taken'; };
    return `<div class="lodge-host" data-lodge-host>
      <p class="mono label">The Lodge runs full screen</p>
      ${failed ? `<p class="lodge-host__err">${esc(failed)}</p>` : ''}
      <button type="button" class="btn" data-lodge-open>${failed ? 'Try again' : loading && !engine ? 'Loading the lodge…' : engine && !engine.minimized ? 'Playing…' : 'Return to the lodge'}</button>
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
    if (btn) btn.onclick = () => {
      if (engine && !engine.destroyed) { engine.show(); return; }
      if (++tries > 2 && failed) { location.reload(); return; }
      ensure(c, true); c.rerender?.();
    };
  },
  fx(type, data) {
    if (engine) engine.fx(type, data);
    else if (loading) { pending.push([type, data]); if (pending.length > 40) pending.shift(); }
  },
};
