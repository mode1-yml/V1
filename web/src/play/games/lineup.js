import { esc, attr } from './common.js';

export default {
  render(c) {
    const v = c.v;
    const turnId = v.order[v.turn];
    const myTurn = turnId === c.me && !v.line;
    const win = new Set(v.line || []);
    let cells = '';
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
      const i = y * v.w + x, o = v.grid[i];
      cells += `<span class="l4__cell ${i === v.last ? 'is-last' : ''} ${win.has(i) ? 'is-win' : ''}">${o >= 0 ? `<i style="--c:${v.colors[o]}"></i>` : ''}</span>`;
    }
    return `<div class="l4">
      <ul class="l4__seats">${v.order.map((id, k) => (id ? `<li class="${k === v.turn ? 'is-turn' : ''}"><i class="dot" style="--c:${v.colors[k]}"></i>${c.chip(id)}</li>` : '')).join('')}</ul>
      ${myTurn ? '<p class="turn is-me">Your turn: click a column!</p>' : `<p class="turn">${c.chip(turnId)}’s turn</p>`}
      <div class="l4__board" style="--w:${v.w};--h:${v.h}">
        <div class="l4__cols">${Array.from({ length: v.w }, (_, x) => `<button type="button" class="l4__col" ${myTurn ? `data-act="${attr({ col: x })}"` : 'disabled'} aria-label="Column ${x + 1}"><i style="--c:${v.colors[v.turn]}"></i></button>`).join('')}</div>
        <div class="l4__grid">${cells}</div>
      </div></div>`;
  },
};
