// Color Rush: a round table. Players sit around it in turn order (you at the bottom), a pointer
// in the middle turns to whoever is playing, and the next player is marked. Cards fly from the
// player to the pile, drawn cards fly from the deck, and skips / reverses / +2s pop up on the seat.
import { esc, attr, btn } from './common.js';
import { sfx } from '../../../../shared/sfx.js';

const LABEL = { skip: '⊘', rev: '⇄', '+2': '+2', wild: '★', '+4': '+4' };
const CNAME = { r: 'red', y: 'yellow', g: 'green', b: 'blue', w: 'wild' };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
let wildPending = null;
let prev = null;          // the last view we drew, to see what changed
let needle = null;        // the pointer's angle so far (keeps turning the same way, never jumps back)
let clickedFrom = null;   // where the card I just played was in my hand

export const card = (k, extra = '', attrs = '') => `<span class="ucard ucard--${k.c} ${extra}" ${attrs}><i>${LABEL[k.v] || esc(k.v)}</i><b>${LABEL[k.v] || esc(k.v)}</b><i class="ucard__br">${LABEL[k.v] || esc(k.v)}</i></span>`;

/** Seat positions: turn order runs clockwise on screen, you at the bottom. */
function layout(order, me) {
  const n = order.length;
  const mine = Math.max(0, order.indexOf(me));
  const pos = {};
  order.forEach((id, i) => {
    const rel = (i - mine + n) % n;
    const deg = 90 + (rel * 360) / n;   // 90 = bottom, then left, top, right
    const a = (deg * Math.PI) / 180;
    pos[id] = { deg, x: 50 + Math.cos(a) * 46, y: 50 + Math.sin(a) * 42 };
  });
  return pos;
}

const backs = (n) => {
  const k = Math.min(n, 8);
  return `<span class="cr__backs" style="--k:${k}">${Array.from({ length: k }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>`;
};

export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me;
    if (!myTurn) wildPending = null;
    const playable = new Set(v.playableIds);
    const n = v.order.length;
    const pos = layout(v.order, c.me);
    const ci = v.order.indexOf(v.current);
    const next = v.order[(((ci + v.dir) % n) + n) % n];
    const cw = v.dir === 1;

    const hand = v.hand || [];
    const fan = hand.length;
    const seat = (id) => {
      const p = pos[id];
      const cls = [id === v.current && 'is-turn', id === next && id !== v.current && 'is-next', id === c.me && 'is-me', v.unsafe === id && 'is-unsafe'].filter(Boolean).join(' ');
      return `<div class="cr__seat ${cls}" id="cr-seat-${esc(id)}" data-seat="${esc(id)}" style="left:${p.x}%;top:${p.y}%">
        <div class="cr__ava">${c.avatar(id, 46)}${id === v.current ? '<span class="cr__badge">PLAYING</span>' : id === next ? '<span class="cr__badge cr__badge--next">NEXT</span>' : ''}</div>
        <span class="cr__name">${esc(c.member(id)?.name || '?')}${id === c.me ? ' <em>you</em>' : ''}</span>
        <span class="cr__count">${backs(v.counts[id])}<b>${v.counts[id]}</b></span>
        ${v.unsafe === id ? '<span class="tag tag--warn">1 card!</span>' : ''}
      </div>`;
    };

    const lastTxt = v.last ? (v.last.kind === 'draw' ? `${esc(c.member(v.last.pid)?.name)} drew a card` : `${esc(c.member(v.last.pid)?.name)} played ${CNAME[v.last.card.c]} ${esc(v.last.card.v)}`) : 'Game on!';
    return `<div class="uno cr">
      <div class="cr__ring ${n > 6 ? 'is-crowded' : ''}">
        <div class="cr__felt">
          <svg class="cr__dir ${cw ? 'is-cw' : 'is-ccw'}" viewBox="0 0 100 100" aria-hidden="true"><defs><marker id="crArrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
            ${[0, 120, 240].map((r) => `<path d="M 50 4 A 46 46 0 0 1 89.8 27" transform="rotate(${r} 50 50)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" marker-end="${cw ? 'url(#crArrow)' : ''}" marker-start="${cw ? '' : 'url(#crArrow)'}"/>`).join('')}
          </svg>
          <div class="cr__needle" style="transform:translate(-50%,-50%) rotate(${needle ?? 90}deg)"><i></i></div>
          <div class="cr__center">
            <button type="button" class="uno__deck cr__deck" id="cr-deck" ${myTurn && v.drawn == null ? `data-act="${attr({ type: 'draw' })}"` : 'disabled'} aria-label="Draw a card"><span class="cr__deckback"></span><small>${v.deck}</small></button>
            <div class="cr__pile" id="cr-pile" style="--cc:var(--u-${v.color})">${card(v.top, 'is-big', `id="cr-top-${v.top.id}"`)}<span class="cr__colour">${CNAME[v.color]}</span></div>
          </div>
          <p class="cr__dirtxt mono">${cw ? 'clockwise ↻' : 'counter-clockwise ↺'}</p>
        </div>
        ${v.order.map(seat).join('')}
        <div class="cr__fx" aria-hidden="true"></div>
      </div>
      <div class="cr__status">
        ${myTurn ? `<p class="turn is-me">Your turn! ${v.drawn != null ? 'Play the card you drew, or pass.' : 'Play a matching card or draw from the deck.'}</p>` : `<p class="turn">${c.chip(v.current)} is playing</p>`}
        <p class="small muted">${next === c.me && !myTurn ? '<b class="cr__younext">You are next</b> · ' : n > 2 ? `Next: ${esc(c.member(next)?.name || '?')} · ` : ''}${lastTxt}</p>
      </div>
      ${wildPending != null ? `<div class="uno__wild"><p>Choose a colour:</p>${['r', 'y', 'g', 'b'].map((k) => `<button type="button" class="swatch swatch--${k}" data-act="${attr({ type: 'play', id: wildPending, color: k })}" aria-label="${CNAME[k]}"></button>`).join('')}</div>` : ''}
      <div class="uno__hand cr__hand ${fan > 9 ? 'is-tight' : ''}" style="--n:${fan}">${hand.map((k, i) => card(k, playable.has(k.id) ? 'is-playable' : myTurn ? 'is-dim' : '', `id="uc-${k.id}" style="--i:${i - (fan - 1) / 2}" data-card="${k.id}" data-wild="${k.c === 'w' ? 1 : 0}" role="button" tabindex="0" aria-label="${CNAME[k.c]} ${esc(k.v)}"`)).join('')}</div>
      <div class="uno__btns">
        ${hand.length && hand.length <= 2 ? btn('RUSH!', { type: 'rush' }, 'btn btn--hot') : ''}
        ${v.unsafe && v.unsafe !== c.me ? btn(`Catch ${esc(c.member(v.unsafe)?.name)}!`, { type: 'catch' }, 'btn btn--warn') : ''}
        ${myTurn && v.drawn != null ? btn('Pass', { type: 'pass' }, 'btn-ghost') : ''}
      </div>
      ${v.reveal ? `<div class="uno__reveal">${v.order.map((id) => `<div>${c.chip(id)} ${v.reveal[id].map((k) => card(k, 'is-mini')).join('')}</div>`).join('')}</div>` : ''}
    </div>`;
  },

  after(body, c) {
    const v = c.v;
    body.onclick = (e) => {
      const el = e.target.closest('[data-card]');
      if (!el || !el.classList.contains('is-playable')) return;
      const id = +el.dataset.card;
      clickedFrom = el.getBoundingClientRect();
      if (el.dataset.wild === '1') { wildPending = id; c.rerender?.(); return; }
      c.send({ type: 'play', id });
    };
    body.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.card) { e.preventDefault(); e.target.click(); } };

    const ring0 = body.querySelector('.cr__ring'), nd = body.querySelector('.cr__needle'), cs = body.querySelector(`[data-seat="${CSS.escape(v.current)}"] .cr__ava`);
    if (ring0 && nd && cs) {
      const a = nd.getBoundingClientRect(), b = cs.getBoundingClientRect();
      const target = (Math.atan2(b.top + b.height / 2 - (a.top + a.height / 2), b.left + b.width / 2 - (a.left + a.width / 2)) * 180) / Math.PI;
      if (needle == null) needle = target;
      let d = (((target - needle) % 360) + 540) % 360 - 180;   // shortest way, -180..180
      if (v.dir === 1 && d < -20) d += 360;                      // keep turning the way play goes
      if (v.dir === -1 && d > 20) d -= 360;
      needle += d;
      nd.style.transform = `translate(-50%,-50%) rotate(${needle}deg)`;
    }
    const was = prev && prev.order.join() === v.order.join() ? prev : null;
    prev = { top: v.top.id, counts: { ...v.counts }, current: v.current, dir: v.dir, color: v.color, order: v.order };
    if (!was || REDUCED) return;
    const ring = body.querySelector('.cr__ring');
    const fx = body.querySelector('.cr__fx');
    if (!ring || !fx) return;
    const rr = ring.getBoundingClientRect();
    const rel = (r) => ({ x: r.left - rr.left + r.width / 2, y: r.top - rr.top + r.height / 2, w: r.width });
    const seatAt = (id) => { const s = body.querySelector(`[data-seat="${CSS.escape(id)}"] .cr__ava`); return s ? rel(s.getBoundingClientRect()) : null; };
    const pop = (id, text, cls = '') => {
      const s = seatAt(id); if (!s) return;
      const el = document.createElement('span'); el.className = `cr__pop ${cls}`; el.textContent = text;
      el.style.left = `${s.x}px`; el.style.top = `${s.y}px`;
      fx.append(el); setTimeout(() => el.remove(), 1400);
    };

    // a card was played: it flies from the player to the pile and lands with a little spin
    if (v.top.id !== was.top && v.last?.kind === 'play') {
      const topEl = body.querySelector('#cr-pile .ucard');
      const pile = body.querySelector('#cr-pile');
      const from = v.last.pid === c.me && clickedFrom ? rel(clickedFrom) : seatAt(v.last.pid);
      clickedFrom = null;
      if (topEl && from) {
        const to = rel(topEl.getBoundingClientRect());
        const spin = (Math.random() - 0.5) * 50;
        topEl.animate([
          { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(.55) rotate(${spin * 3}deg)`, offset: 0 },
          { transform: `translate(${(from.x - to.x) * 0.15}px, ${(from.y - to.y) * 0.15 - 30}px) scale(1.12) rotate(${spin}deg)`, offset: 0.7 },
          { transform: 'translate(0,0) scale(1) rotate(0deg)' },
        ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      if (pile && v.color !== was.color) pile.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 400, delay: 420 });
      sfx.play('pop');
      const k = v.last.card.v;
      const n = v.order.length, li = v.order.indexOf(v.last.pid);
      if (k === 'skip' || (k === 'rev' && n === 2)) pop(v.order[(((li + v.dir) % n) + n) % n], 'SKIPPED', 'is-skip');
      if (k === 'rev' && n > 2) { pop(v.last.pid, 'REVERSE!', 'is-rev'); const d = body.querySelector('.cr__dir'); d?.animate([{ transform: 'rotate(0)' }, { transform: `rotate(${v.dir === 1 ? 360 : -360}deg)` }], { duration: 700, easing: 'ease-out' }); }
      if (v.last.card.c === 'w') {
        const ripple = document.createElement('span'); ripple.className = 'cr__ripple'; ripple.style.setProperty('--cc', `var(--u-${v.color})`);
        const p = body.querySelector('#cr-pile'); if (p) { const r = rel(p.getBoundingClientRect()); ripple.style.left = `${r.x}px`; ripple.style.top = `${r.y}px`; fx.append(ripple); setTimeout(() => ripple.remove(), 900); }
      }
    }

    // anyone who got cards: backs fly from the deck to their seat
    const deck = body.querySelector('#cr-deck');
    const d0 = deck ? rel(deck.getBoundingClientRect()) : null;
    for (const id of v.order) {
      const got = (v.counts[id] || 0) - (was.counts[id] ?? v.counts[id]);
      if (got <= 0 || !d0) continue;
      const s = seatAt(id); if (!s) continue;
      if (got >= 2 && v.last?.kind === 'play') pop(id, `+${got}`, 'is-plus');
      for (let k = 0; k < Math.min(got, 6); k++) {
        const b = document.createElement('span'); b.className = 'cr__fly'; fx.append(b);
        b.style.left = `${d0.x}px`; b.style.top = `${d0.y}px`;
        b.animate([
          { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${s.x - d0.x}px), calc(-50% + ${s.y - d0.y}px)) scale(.5) rotate(${(Math.random() - 0.5) * 40}deg)`, opacity: 0.9 },
        ], { duration: 460, delay: k * 110, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' }).finished.then(() => b.remove(), () => b.remove());
      }
      if (id === c.me) sfx.play('pick');
    }

    // whose turn: the new player's seat bumps
    if (v.current !== was.current) {
      const s = body.querySelector(`[data-seat="${CSS.escape(v.current)}"] .cr__ava`);
      s?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
    }
  },
};
