import { esc, attr, hostForce, waitingFor, icon } from './common.js';

export default {
  render(c) {
    const v = c.v;
    if (v.phase === 'write') {
      if (v.mine) return `<div class="tt"><p class="turn">${icon('check')} Submitted! Waiting for the others…</p>${waitingFor(c, v.order.filter((id) => !v.submitted.includes(id)))}${hostForce(c, 'Start with who’s ready')}</div>`;
      return `<div class="tt"><h2 class="h2">Write two truths and one <span class="serif">lie</span> about yourself</h2>
        <form class="tt__form" data-form='{"type":"submitTT"}' id="ttForm">
          ${[0, 1, 2].map((i) => `<div class="tt__row"><input name="s${i}" data-keep="s${i}" maxlength="120" required placeholder="Statement ${i + 1}" /><label class="tt__lie"><input type="radio" name="lie" value="${i}" ${i === 2 ? 'checked' : ''} /> lie</label></div>`).join('')}
          <button class="btn">Submit</button>
        </form><p class="small muted">${v.submitted.length}/${v.order.length} players ready</p>${hostForce(c, 'Start with who’s ready')}</div>`;
    }
    const subj = v.subject;
    const mineSpot = subj === c.me;
    let html = `<div class="tt"><p class="mono label">Spotlight ${v.spot} of ${v.spots}</p><div class="tt__subject">${c.avatar(subj, 64)}<h2 class="h2">${esc(c.member(subj)?.name)}</h2></div>`;
    html += `<div class="tt__list">${v.statements.map((s, i) => {
      const count = v.votes ? Object.values(v.votes).filter((x) => x === i).length : 0;
      const cls = [v.myVote === i ? 'is-on' : '', v.lieShown === i ? 'is-lie' : v.lieShown != null ? 'is-true' : ''].join(' ');
      return `<button type="button" class="tt__stmt ${cls}" ${v.phase === 'guess' && !mineSpot ? `data-act="${attr({ type: 'vote', index: i })}"` : 'disabled'}><span>${esc(s)}</span>${v.lieShown != null ? `<b>${v.lieShown === i ? 'LIE' : 'true'} · ${count} vote${count === 1 ? '' : 's'}</b>` : ''}</button>`;
    }).join('')}</div>`;
    if (v.phase === 'guess') html += mineSpot ? '<p class="turn">Everyone is voting on your statements…</p>' : `<p class="small muted">Which one is the lie? ${v.voted.length} voted.</p>`;
    if (v.phase === 'result') html += c.isHost ? `<button type="button" class="btn" data-act="${attr({ type: 'next' })}">${v.spot < v.spots ? 'Next player →' : 'Finish'}</button>` : '<p class="small muted">Waiting for the host…</p>';
    return html + '</div>';
  },
  after(body, c) {
    const f = body.querySelector('#ttForm');
    if (f) f.onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); c.send({ type: 'submit', statements: [f.s0.value, f.s1.value, f.s2.value], lie: +f.querySelector('input[name=lie]:checked').value }); };
  },
};
