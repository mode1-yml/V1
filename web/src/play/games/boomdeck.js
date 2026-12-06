import { esc, attr, seats, btn, icon } from './common.js';

const INFO = {
  bomb: [icon('bomb'), 'Bomb'], defuse: [icon('defuse'), 'Defuse'], skip: [icon('skip'), 'Skip'], attack: [icon('attack'), 'Attack'],
  peek: [icon('eye'), 'Peek'], shuffle: [icon('shuffle'), 'Shuffle'], steal: [icon('steal'), 'Steal'],
};
const DESC = { defuse: 'Used automatically when you draw a bomb', skip: 'End your turn without drawing', attack: 'End your turn; next player takes 2 turns', peek: 'See the top 3 cards', shuffle: 'Shuffle the deck', steal: 'Take a random card from a player' };
let stealing = null;
const bcard = (k, extra = '', attrs = '') => `<span class="bcard bcard--${k.t} ${extra}" ${attrs}><b>${INFO[k.t][0]}</b><span>${INFO[k.t][1]}</span></span>`;

export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me && v.alive[c.me];
    if (!myTurn) stealing = null;
    let html = `<div class="boom">${seats(c, v.order, v.current, (id) => (v.alive[id] ? `<span class="count">${icon('card')} ${v.counts[id]}</span>` : `<span class="tag">${icon('boom')} out</span>`))}
      <div class="boom__table">
        <button type="button" class="boom__deck" ${myTurn && v.phase === 'play' && !stealing ? `data-act="${attr({ type: 'draw' })}"` : 'disabled'}><b>${v.deck}</b><small>cards · ${v.bombs} ${icon('bomb')} inside</small><span class="mono">${myTurn && v.phase === 'play' ? 'Draw to end turn' : 'Deck'}</span></button>
        <ol class="boom__feed">${v.feed.map((f) => `<li>${esc(f)}</li>`).join('')}</ol>
      </div>`;
    if (v.peek) html += `<div class="boom__peek"><p class="mono label">Top of the deck (next first)</p>${v.peek.map((k) => bcard(k, 'is-mini')).join('')}</div>`;
    if (myTurn && v.phase === 'defuse') html += `<div class="boom__defuse"><p class="turn is-me">Phew, defused! Where do you hide the bomb?</p>${btn('On top', { type: 'place', pos: 'top' })}${btn('Random spot', { type: 'place', pos: 'random' })}${btn('At the bottom', { type: 'place', pos: 'bottom' }, 'btn-ghost')}</div>`;
    else if (myTurn) html += `<p class="turn is-me">Your turn${v.owed > 1 ? ` (${v.owed} turns left!)` : ''}: play action cards, then draw.</p>`;
    else if (v.alive[c.me]) html += `<p class="turn">${c.chip(v.current)} is playing${v.owed > 1 ? ` (${v.owed} turns)` : ''}…</p>`;
    else html += `<p class="turn">${icon('boom')} You exploded. Enjoy the show!</p>`;
    if (stealing != null) html += `<div class="boom__steal"><p>Steal from:</p>${v.order.filter((id) => id !== c.me && v.alive[id] && v.counts[id]).map((id) => `<button type="button" class="btn-ghost" data-act="${attr({ type: 'play', id: stealing, target: id })}">${c.chip(id)}</button>`).join('')}<button type="button" class="btn-ghost small" data-cancel>Cancel</button></div>`;
    html += `<div class="boom__hand">${(v.hand || []).map((k) => bcard(k, myTurn && v.phase === 'play' && k.t !== 'defuse' ? 'is-playable' : '', `data-bcard="${k.id}" data-t="${k.t}" title="${esc(DESC[k.t] || '')}" role="button" tabindex="0"`)).join('')}</div>`;
    return html + '</div>';
  },
  after(body, c) {
    body.onclick = (e) => {
      if (e.target.closest('[data-cancel]')) { stealing = null; body.innerHTML = this.render(c); this.after(body, c); return; }
      const k = e.target.closest('[data-bcard].is-playable');
      if (!k) return;
      if (k.dataset.t === 'steal') { stealing = +k.dataset.bcard; body.innerHTML = this.render(c); this.after(body, c); return; }
      c.send({ type: 'play', id: +k.dataset.bcard });
    };
  },
};
