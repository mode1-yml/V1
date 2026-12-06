import { esc, attr, waitingFor } from './common.js';

export default {
  render(c) {
    const v = c.v;
    let html = '<div class="oq">';
    if (v.myQuestion) html += `<div class="role"><p class="mono">Your question</p><p class="role__big role__big--q">${esc(v.myQuestion)}</p></div>`;
    if (v.phase === 'answer') {
      html += v.myAnswer ? `<p class="turn">You answered “${esc(v.myAnswer)}”. Waiting…</p>${waitingFor(c, v.order.filter((id) => !v.answered.includes(id)))}` : `<form class="inline-form" data-form='{"type":"answer"}'><input name="text" data-keep="oqa" maxlength="60" required placeholder="Your answer" autofocus /><button class="btn">Answer</button></form>`;
      return html + '</div>';
    }
    html += `<div class="oq__real"><p class="mono label">The real question was</p><p class="h2">${esc(v.realQuestion)}</p></div>
      <ul class="oq__answers">${v.order.map((id) => `<li>${c.chip(id)}<span class="bubble">${esc(v.answers[id] || '—')}</span>${v.phase === 'vote' && id !== c.me ? `<button type="button" class="btn-ghost small ${v.myVote === id ? 'is-on' : ''}" data-act="${attr({ type: 'vote', target: id })}">${v.myVote === id ? 'Voted ✓' : 'Vote odd'}</button>` : ''}${v.phase === 'done' && id === v.odd ? '<span class="tag tag--warn">odd one</span>' : ''}</li>`).join('')}</ul>`;
    if (v.phase === 'vote') html += `<p class="small muted">Discuss in chat. ${v.voted.length}/${v.order.length} voted.</p>`;
    if (v.phase === 'done') html += `<p class="turn">${c.chip(v.odd)} was asked: “${esc(v.oddQ)}”</p>`;
    return html + '</div>';
  },
};
