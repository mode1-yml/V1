import { esc, attr, seats, btn, icon } from './common.js';

const LABEL = { skip: '⊘', rev: '⇄', '+2': '+2', wild: '★', '+4': '+4' };
const CNAME = { r: 'red', y: 'yellow', g: 'green', b: 'blue', w: 'wild' };
let wildPending = null;

export const card = (k, extra = '', attrs = '') => `<span class="ucard ucard--${k.c} ${extra}" ${attrs}><b>${LABEL[k.v] || esc(k.v)}</b><i>${LABEL[k.v] || esc(k.v)}</i></span>`;

export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me;
    if (!myTurn) wildPending = null;
    const playable = new Set(v.playableIds);
    const lastTxt = v.last ? (v.last.kind === 'draw' ? `${esc(c.member(v.last.pid)?.name)} drew a card` : `${esc(c.member(v.last.pid)?.name)} played`) : 'Game on!';
    return `<div class="uno">
      ${seats(c, v.order, v.current, (id) => `<span class="count">${icon('card')} ${v.counts[id]}</span>${v.unsafe === id ? ' <span class="tag tag--warn">1 card!</span>' : ''}`)}
      <div class="uno__table">
        <div class="uno__dir mono">${v.dir === 1 ? '↻ clockwise' : '↺ counter-clockwise'}</div>
        <button type="button" class="uno__deck" ${myTurn && v.drawn == null ? `data-act="${attr({ type: 'draw' })}"` : 'disabled'} aria-label="Draw a card"><span>${icon('card')}</span><small>${v.deck} left · draw</small></button>
        <div class="uno__pile">${card(v.top, 'is-big')}<span class="uno__color mono" style="--cc:var(--u-${v.color})">Colour: ${CNAME[v.color]}</span></div>
        <p class="small muted uno__last">${lastTxt}</p>
      </div>
      ${myTurn ? `<p class="turn is-me">Your turn! ${v.drawn != null ? 'Play the card you drew, or pass.' : 'Play a matching card or draw.'}</p>` : `<p class="turn">${c.chip(v.current)}’s turn</p>`}
      ${wildPending != null ? `<div class="uno__wild"><p>Choose a colour:</p>${['r', 'y', 'g', 'b'].map((k) => `<button type="button" class="swatch swatch--${k}" data-act="${attr({ type: 'play', id: wildPending, color: k })}" aria-label="${CNAME[k]}"></button>`).join('')}</div>` : ''}
      <div class="uno__hand">${(v.hand || []).map((k) => card(k, playable.has(k.id) ? 'is-playable' : 'is-dim', `data-card="${k.id}" data-wild="${k.c === 'w' ? 1 : 0}" role="button" tabindex="0" aria-label="${CNAME[k.c]} ${esc(k.v)}"`)).join('')}</div>
      <div class="uno__btns">
        ${v.hand && v.hand.length <= 2 ? btn('RUSH!', { type: 'rush' }, 'btn btn--hot') : ''}
        ${v.unsafe && v.unsafe !== c.me ? btn(`Catch ${esc(c.member(v.unsafe)?.name)}!`, { type: 'catch' }, 'btn btn--warn') : ''}
        ${myTurn && v.drawn != null ? btn('Pass', { type: 'pass' }, 'btn-ghost') : ''}
      </div>
      ${v.reveal ? `<div class="uno__reveal">${v.order.map((id) => `<div>${c.chip(id)} ${v.reveal[id].map((k) => card(k, 'is-mini')).join('')}</div>`).join('')}</div>` : ''}
    </div>`;
  },
  after(body, c) {
    body.onclick = (e) => {
      const el = e.target.closest('[data-card]');
      if (!el || !el.classList.contains('is-playable')) return;
      const id = +el.dataset.card;
      if (el.dataset.wild === '1') { wildPending = id; body.innerHTML = this.render(c); this.after(body, c); return; }
      c.send({ type: 'play', id });
    };
    body.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.card) { e.preventDefault(); e.target.click(); } };
  },
};
