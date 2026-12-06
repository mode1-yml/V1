import { esc } from './common.js';

function makeTyper(text, send) {
  const el = document.createElement('div');
  el.className = 'tr__typer';
  el.innerHTML = `<p class="tr__text" aria-hidden="true"></p><textarea class="tr__input" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Type the passage here" placeholder="Start typing when the race begins…" disabled></textarea>`;
  const p = el.querySelector('.tr__text');
  const ta = el.querySelector('textarea');
  let lastSent = 0, lastN = -1, timer = null;
  const paint = () => {
    const typed = ta.value;
    let ok = 0;
    while (ok < typed.length && typed[ok] === text[ok]) ok++;
    const bad = typed.length - ok;
    p.innerHTML = `<span class="ok">${esc(text.slice(0, ok))}</span><span class="bad">${esc(text.slice(ok, ok + bad))}</span><span class="cur">${esc(text.slice(ok + bad, ok + bad + 1))}</span>${esc(text.slice(ok + bad + 1))}`;
    ta.classList.toggle('has-error', bad > 0);
    return ok;
  };
  const push = () => {
    const n = paint();
    if (n === lastN) return;
    const now = performance.now();
    clearTimeout(timer);
    if (n === text.length || now - lastSent > 200) { lastSent = now; lastN = n; send({ type: 'progress', n }); }
    else timer = setTimeout(push, 200);
  };
  ta.addEventListener('input', push);
  ta.addEventListener('paste', (e) => e.preventDefault());
  paint();
  return { el, enable(b) { if (b && ta.disabled) { ta.disabled = false; ta.focus(); } if (!b) ta.disabled = true; } };
}

export default {
  render(c) {
    const v = c.v;
    const left = Math.max(0, Math.ceil((v.startAt - c.now()) / 1000));
    const ids = Object.keys(v.progress);
    return `<div class="tr">
      ${v.phase === 'countdown' ? `<p class="tr__count">Starting in <b data-tr-count>${left}</b>…</p>` : v.finish[c.me] != null ? `<p class="turn is-me">Finished! ${v.wpm[c.me]} WPM</p>` : v.phase === 'race' ? '<p class="turn is-me">GO! Type!</p>' : ''}
      <div data-slot="typer"></div>
      <ul class="tr__bars">${ids.map((id) => { const pct = Math.round((v.progress[id] / v.text.length) * 100); return `<li>${c.avatar(id, 28)}<span class="tr__bar"><i style="width:${pct}%;--pc:${esc(c.member(id)?.color || '#ff5a1f')}"></i></span><b>${v.finish[id] != null ? `${v.wpm[id]} wpm` : `${pct}%`}</b></li>`; }).join('')}</ul>
    </div>`;
  },
  after(body, c) {
    const v = c.v;
    const t = c.mount(body, 'typer', () => makeTyper(v.text, c.send));
    t.enable(v.phase === 'race' && v.finish[c.me] == null && v.ids.includes(c.me));
    const cd = body.querySelector('[data-tr-count]');
    if (cd) { clearInterval(window.__trc); window.__trc = setInterval(() => { const l = Math.max(0, Math.ceil((v.startAt - c.now()) / 1000)); cd.textContent = l; if (!l) clearInterval(window.__trc); }, 200); }
  },
};
