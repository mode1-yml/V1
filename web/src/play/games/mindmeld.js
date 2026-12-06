import { esc, attr, hostForce, waitingFor } from './common.js';

export default {
  render(c) {
    const v = c.v;
    let html = `<div class="mm"><p class="mono label">Prompt ${Math.min(v.round, v.rounds)} of ${v.rounds}</p><h2 class="mm__prompt">${esc(v.prompt || '')}</h2>`;
    if (v.phase === 'answer') {
      html += v.myAnswer ? `<p class="turn">Locked in: “${esc(v.myAnswer)}”</p><p class="small muted">${v.answered.length} answered</p>${hostForce(c, 'Reveal now')}` : `<form class="inline-form" data-form='{"type":"answer"}' data-reset><input name="text" data-keep="mma" maxlength="40" required placeholder="What will most people say?" autofocus /><button class="btn">Lock in</button></form>`;
    } else if (v.groups) {
      html += `<ul class="mm__groups">${v.groups.map((g) => `<li class="${g.win ? 'is-win' : ''}"><b>${esc(g.label)}</b><span>${g.ids.map((id) => c.avatar(id, 30)).join('')}</span><i>${g.ids.length}${g.win ? ' · +1 each' : ''}</i></li>`).join('')}</ul>`;
      if (v.phase === 'reveal') html += c.isHost ? `<button type="button" class="btn" data-act="${attr({ type: 'next' })}">${v.round < v.rounds ? 'Next prompt →' : 'Finish'}</button>` : '<p class="small muted">Waiting for the host…</p>';
    }
    const ranked = Object.entries(v.points).sort((a, b) => b[1] - a[1]);
    html += `<ol class="mini-rank">${ranked.map(([id, p]) => `<li>${c.chip(id)} <b>${p}</b></li>`).join('')}</ol>`;
    return html + '</div>';
  },
};
