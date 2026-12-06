import { esc, attr, seats, btn, icon } from './common.js';

const die = (n, cls = '') => `<span class="die die--${n} ${cls}" aria-label="${n}">${'<i></i>'.repeat(n)}</span>`;
export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me && v.phase === 'bid';
    const b = v.bid;
    const minQty = b ? b.qty : 1;
    let html = `<div class="dice">${seats(c, v.order, v.phase === 'bid' ? v.current : null, (id) => v.count[id] ? `<span class="count">${icon('die').repeat(Math.min(v.count[id], 6))}</span>` : '<span class="tag">out</span>')}`;
    html += `<div class="dice__bid"><p class="mono label">Current bid · ${v.total} dice on the table · 1s are wild</p>${b ? `<p class="dice__bigbid">${b.qty} × ${die(b.face)}</p><p class="small">by ${c.chip(v.bidder)}</p>` : '<p class="dice__bigbid muted">No bid yet</p>'}
      ${v.history.length ? `<p class="small muted">${v.history.map(esc).join(' → ')}</p>` : ''}</div>`;
    if (v.phase === 'reveal' && v.reveal) {
      const r = v.reveal;
      html += `<div class="dice__reveal"><p class="turn">${c.chip(r.caller)} called LIAR on ${r.bid.qty} × ${r.bid.face}s. There were <b>${r.actual}</b>. ${c.chip(r.loser)} loses a die.</p>
        ${Object.entries(r.dice).filter(([, d]) => d.length).map(([id, d]) => `<div class="dice__row">${c.chip(id)} ${d.map((n) => die(n, n === r.bid.face || n === 1 ? 'is-hit' : 'is-dim')).join('')}</div>`).join('')}</div>`;
    }
    html += `<div class="dice__mine"><p class="mono label">Your dice (only you can see them)</p><div>${v.myDice.length ? v.myDice.map((n) => die(n)).join('') : '<span class="muted">No dice left</span>'}</div></div>`;
    if (myTurn) {
      html += `<form class="bidform" data-form='{"type":"bid"}'>
        <label><span class="mono">How many</span><input type="number" name="qty" data-keep="qty" min="1" max="${v.total}" value="${b ? (b.face === 6 ? b.qty + 1 : b.qty) : 1}" required /></label>
        <fieldset><legend class="mono">of face</legend>${[2, 3, 4, 5, 6].map((f) => `<label class="facepick"><input type="radio" name="face" value="${f}" ${f === (b ? (b.face === 6 ? 2 : b.face + 1) : 2) ? 'checked' : ''} />${die(f)}</label>`).join('')}</fieldset>
        <button class="btn">Bid</button>${b ? btn('LIAR!', { type: 'liar' }, 'btn btn--hot') : ''}
      </form><p class="small muted">Raise the number of dice, or keep it at ${minQty} with a higher face.</p>`;
    } else if (v.phase === 'bid') html += `<p class="turn">${c.chip(v.current)} is deciding…</p>`;
    return html + '</div>';
  },
};
