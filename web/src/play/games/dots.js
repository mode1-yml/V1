import { esc, attr } from './common.js';
import { initials } from '../ui.js';

export default {
  render(c) {
    const v = c.v;
    const { W, H } = v;
    const S = 60, P = 20;
    const turnId = v.order[v.turn];
    const myTurn = turnId === c.me && !v.over;
    const counts = v.order.map((_, k) => v.boxes.filter((b) => b === k).length);
    let svg = `<svg class="dots__svg" viewBox="0 0 ${W * S + 2 * P} ${H * S + 2 * P}" role="img" aria-label="Dots and boxes board">`;
    v.boxes.forEach((o, i) => { if (o >= 0) { const r = Math.floor(i / W), cc = i % W; svg += `<rect x="${P + cc * S + 4}" y="${P + r * S + 4}" width="${S - 8}" height="${S - 8}" rx="6" fill="${v.colors[o]}" opacity=".85"/><text x="${P + cc * S + S / 2}" y="${P + r * S + S / 2 + 7}" text-anchor="middle" font-size="18" font-weight="700" fill="#111">${esc(initials(c.member(v.order[o])?.name))}</text>`; } });
    const line = (kind, r, cc, x1, y1, x2, y2, owner) => {
      const isLast = v.last && v.last.kind === kind && v.last.r === r && v.last.c === cc;
      if (owner >= 0) return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${v.colors[owner]}" stroke-width="${isLast ? 9 : 7}" stroke-linecap="round"/>`;
      return `<g class="dots__free ${myTurn ? 'is-live' : ''}" ${myTurn ? `data-act="${attr({ kind, r, c: cc })}"` : ''}><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="dots__hit"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="dots__ghost"/></g>`;
    };
    for (let r = 0; r <= H; r++) for (let cc = 0; cc < W; cc++) svg += line('h', r, cc, P + cc * S, P + r * S, P + (cc + 1) * S, P + r * S, v.hl[r * W + cc]);
    for (let r = 0; r < H; r++) for (let cc = 0; cc <= W; cc++) svg += line('v', r, cc, P + cc * S, P + r * S, P + cc * S, P + (r + 1) * S, v.vl[r * (W + 1) + cc]);
    for (let r = 0; r <= H; r++) for (let cc = 0; cc <= W; cc++) svg += `<circle cx="${P + cc * S}" cy="${P + r * S}" r="5" fill="currentColor"/>`;
    svg += '</svg>';
    return `<div class="dots">
      <ul class="l4__seats">${v.order.map((id, k) => (id ? `<li class="${k === v.turn ? 'is-turn' : ''}"><i class="dot" style="--c:${v.colors[k]}"></i>${c.chip(id)} <b>${counts[k]}</b></li>` : '')).join('')}</ul>
      ${myTurn ? '<p class="turn is-me">Your turn: click between two dots!</p>' : `<p class="turn">${c.chip(turnId)}’s turn</p>`}
      ${svg}</div>`;
  },
};
