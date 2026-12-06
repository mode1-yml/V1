import { esc, attr, btn, icon } from './common.js';

// \uFE0E asks for the plain text glyph, never the emoji version
const GLYPH = { K: '♚\uFE0E', Q: '♛\uFE0E', R: '♜\uFE0E', B: '♝\uFE0E', N: '♞\uFE0E', P: '♟\uFE0E' };
const ROT = { S: 0, N: 180, W: -90, E: 90 };
let sel = null;

export default {
  render(c) {
    const v = c.v;
    const mine = v.mySeat >= 0 ? v.seats[v.mySeat] : null;
    const rot = mine ? ROT[mine.side] : 0;
    if (!v.moves) sel = null;
    const targets = sel != null && v.moves?.[sel] ? new Set(v.moves[sel]) : new Set();
    const cells = [];
    for (let i = 0; i < v.w * v.h; i++) {
      if (!v.mask[i]) { cells.push('<div class="cx is-void"></div>'); continue; }
      const x = i % v.w, y = Math.floor(i / v.w);
      const val = v.cells[i];
      const t = val ? val[0] : null, o = val ? +val.slice(1) : -1;
      const seat = o >= 0 ? v.seats[o] : null;
      const cls = ['cx', (x + y) % 2 ? 'is-dark' : 'is-light'];
      if (v.last && v.last.includes(i)) cls.push('is-last');
      if (sel === i) cls.push('is-sel');
      if (targets.has(i)) cls.push(val ? 'is-capture' : 'is-target');
      if (t === 'K' && seat?.danger) cls.push('is-danger');
      if (v.moves?.[i]) cls.push('is-movable');
      cells.push(`<button type="button" class="${cls.join(' ')}" data-cell="${i}" aria-label="square ${x},${y}">${val ? `<span class="pc" style="--pc:${seat.color}">${GLYPH[t]}</span>` : ''}</button>`);
    }
    const turnSeat = v.seats[v.turn];
    return `<div class="chess">
      <div class="chess__boardwrap"><div class="chess__board" style="--w:${v.w};--h:${v.h};--rot:${rot}deg">${cells.join('')}</div></div>
      <div class="chess__side">
        <p class="mono label">${esc(v.boardName)}</p>
        ${v.moves ? '<p class="turn is-me">Your move!</p>' : `<p class="turn">${c.chip(turnSeat.pid)} to move</p>`}
        ${mine?.danger ? `<p class="warn">${icon('warn')} Your king is under attack!</p>` : ''}
        <ul class="chess__seats">${v.seats.map((s, i) => `<li class="${i === v.turn ? 'is-turn' : ''} ${s.alive ? '' : 'is-out'}"><i class="dot" style="--c:${s.color}"></i>${c.chip(s.pid)}${s.alive ? (s.danger ? ' <span class="tag tag--warn">check</span>' : '') : ' <span class="tag">out</span>'}</li>`).join('')}</ul>
        <ol class="log">${v.log.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
        ${mine?.alive ? btn('Resign', { type: 'resign' }, 'btn-ghost small', 'data-confirm="Resign this game?"') : ''}
      </div>
    </div>`;
  },
  after(body, c) {
    body.onclick = (e) => {
      const conf = e.target.closest('[data-confirm]');
      if (conf && !confirm(conf.dataset.confirm)) { e.stopPropagation(); e.preventDefault(); return; }
      const cell = e.target.closest('[data-cell]');
      if (!cell) return;
      const i = +cell.dataset.cell;
      const v = c.v;
      if (!v.moves) return;
      if (sel != null && v.moves[sel]?.includes(i)) { c.send({ type: 'move', from: sel, to: i }); sel = null; return; }
      sel = v.moves[i] ? (sel === i ? null : i) : null;
      // re-render just the highlights by toggling classes
      body.querySelectorAll('.cx').forEach((el) => el.classList.remove('is-sel', 'is-target', 'is-capture'));
      if (sel != null) {
        body.querySelector(`[data-cell="${sel}"]`).classList.add('is-sel');
        v.moves[sel].forEach((t) => body.querySelector(`[data-cell="${t}"]`).classList.add(v.cells[t] ? 'is-capture' : 'is-target'));
      }
    };
  },
};
