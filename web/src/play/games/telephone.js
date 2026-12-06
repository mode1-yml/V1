import { esc, attr, hostForce, waitingFor, icon } from './common.js';
import { createPad, drawingImg } from '../draw.js';

const item = (c, it) => `<div class="chain__item">${c.chip(it.pid)}${it.kind === 'text' ? `<p class="bubble">${esc(it.text)}</p>` : drawingImg(it.strokes, 480)}</div>`;

export default {
  render(c) {
    const v = c.v;
    if (v.phase === 'play') {
      const head = `<div class="tel__head"><p class="mono label">Step ${v.step + 1} of ${v.steps}</p>${hostForce(c)}</div>`;
      if (!v.task) return `<div class="tel">${head}<p class="turn">${icon('check')} Done! Waiting for the others…</p>${waitingFor(c, v.waiting)}</div>`;
      const t = v.task;
      if (t.kind === 'text' && !t.prev) return `<div class="tel">${head}<h2 class="h2">Write a phrase to start your chain</h2>
        <form class="inline-form" data-form='{"type":"submit"}'><input name="text" data-keep="tp" maxlength="80" placeholder="e.g. ${esc(t.suggest)}" required autofocus /><button class="btn">Send</button></form>
        <button type="button" class="btn-ghost small" data-fill="${esc(t.suggest)}">Use suggestion: “${esc(t.suggest)}”</button></div>`;
      if (t.kind === 'text') return `<div class="tel">${head}<h2 class="h2">What is this drawing?</h2>${drawingImg(t.prev.strokes, 640)}
        <form class="inline-form" data-form='{"type":"submit"}'><input name="text" data-keep="tg" maxlength="80" placeholder="Describe it…" required autofocus /><button class="btn">Send</button></form></div>`;
      return `<div class="tel">${head}<h2 class="h2">Draw: <span class="serif">“${esc(t.prev?.text || '')}”</span></h2><div data-slot="tpad-${v.step}"></div><button type="button" class="btn" data-submit-drawing>Submit drawing</button></div>`;
    }
    const r = v.reveal;
    const chains = v.all ? v.all.map((b) => `<div class="chain"><p class="mono label">${esc(c.member(b.owner)?.name)}’s chain</p>${b.items.map((it) => item(c, it)).join('')}</div>`).join('') : '';
    if (v.phase === 'end') return `<div class="tel"><h2 class="h2">All chains</h2><div class="chains">${chains}</div></div>`;
    return `<div class="tel"><div class="tel__head"><p class="mono label">Chain ${r.book + 1} of ${r.books} · started by ${c.chip(r.owner)}</p>${c.isHost ? `<button type="button" class="btn" data-act="${attr({ type: 'next' })}">${r.items.length < r.total ? 'Reveal next →' : r.book + 1 < r.books ? 'Next chain →' : 'Finish'}</button>` : '<span class="small muted">The host reveals the next step</span>'}</div>
      <div class="chain chain--live">${r.items.map((it) => item(c, it)).join('')}</div></div>`;
  },
  after(body, c) {
    const v = c.v;
    if (v.phase === 'play' && v.task?.kind === 'draw') c.mount(body, `tpad-${v.step}`, () => createPad({ tools: true, full: true }));
    body.onclick = (e) => {
      const fill = e.target.closest('[data-fill]');
      if (fill) { const i = body.querySelector('input[name=text]'); i.value = fill.dataset.fill; i.focus(); }
      if (e.target.closest('[data-submit-drawing]')) {
        const pad = c.persist(`tpad-${v.step}`, () => null);
        if (!pad?.strokes.length) return;
        c.send({ type: 'submit', strokes: pad.strokes });
      }
    };
  },
};
