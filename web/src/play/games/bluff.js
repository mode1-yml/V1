import { esc, attr, seats, btn, icon } from './common.js';

let picked = new Set();
const red = (s) => s === '♥' || s === '♦';
export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me;
    const hand = v.hand || [];
    picked = new Set([...picked].filter((id) => hand.some((k) => k.id === id)));
    const lp = v.lastPlay;
    let html = `<div class="bluff">${seats(c, v.order, v.current, (id) => `<span class="count">${icon('card')} ${v.counts[id]}</span>`)}
      <div class="bluff__table"><div class="bluff__pile"><span class="bluff__stack">${'<i></i>'.repeat(Math.min(6, Math.ceil(v.pile / 4)))}</span><b>${v.pile}</b><small class="mono">in the pile</small></div>
      <div class="bluff__info">
        ${lp ? `<p>${c.chip(lp.pid)} played <b>${lp.count}</b> card${lp.count > 1 ? 's' : ''}, claiming <b>${lp.count > 1 ? `${lp.rank}s` : lp.rank}</b>.</p>` : '<p class="muted">No cards played yet.</p>'}
        ${lp?.pending && lp.pid !== c.me ? btn('Call BLUFF!', { type: 'call' }, 'btn btn--hot') : ''}
        ${v.result ? `<p class="small">${c.chip(v.result.caller)} called bluff. ${v.result.lied ? 'It WAS a lie' : 'They were honest'}: ${v.result.cards.map((k) => `<span class="pcard ${red(k.s) ? 'is-red' : ''}">${k.r}${k.s}\uFE0E</span>`).join('')} · ${c.chip(v.result.taker)} took ${v.result.size} cards.</p>` : ''}
      </div></div>
      <p class="mono label">Required rank now: <b class="bluff__rank">${v.rank}</b></p>
      ${myTurn ? `<p class="turn is-me">Your turn: select 1–4 cards and play them as <b>${v.rank}</b> (you may lie).</p>` : `<p class="turn">${c.chip(v.current)} must play ${v.rank}s…</p>`}
      <div class="bluff__hand">${hand.map((k) => `<button type="button" class="pcard pcard--big ${red(k.s) ? 'is-red' : ''} ${picked.has(k.id) ? 'is-picked' : ''} ${k.r === v.rank ? 'is-match' : ''}" data-pick-card="${k.id}">${k.r}<small>${k.s}\uFE0E</small></button>`).join('')}</div>`;
    if (myTurn) html += `<button type="button" class="btn btn--big" data-play-picked ${picked.size >= 1 && picked.size <= 4 ? '' : 'disabled'}>Play ${picked.size || ''} card${picked.size === 1 ? '' : 's'} as ${v.rank}${picked.size > 1 ? 's' : ''}</button>`;
    return html + '</div>';
  },
  after(body, c) {
    body.onclick = (e) => {
      const k = e.target.closest('[data-pick-card]');
      if (k) {
        const id = +k.dataset.pickCard;
        if (picked.has(id)) picked.delete(id); else if (picked.size < 4) picked.add(id);
        body.innerHTML = this.render(c); this.after(body, c);
        return;
      }
      if (e.target.closest('[data-play-picked]')) { c.send({ type: 'play', ids: [...picked] }); picked = new Set(); }
    };
  },
};
