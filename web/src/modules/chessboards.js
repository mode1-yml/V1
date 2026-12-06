// Draws the Chess Royale board layouts straight from the game engine's own layout function.
import gsap from 'gsap';
import { layout, SEAT_COLORS } from '../../../server/games/chess.js';
import { env } from './env.js';

// \uFE0E asks for the plain text glyph, never the emoji version
const GLYPH = { K: '♚\uFE0E', Q: '♛\uFE0E', R: '♜\uFE0E', B: '♝\uFE0E', N: '♞\uFE0E', P: '♟\uFE0E' };
const BACK = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];

function svgFor(n) {
  const L = layout(n);
  const S = 20;
  const pieces = new Map();
  L.seats.forEach(({ side, from }, si) => {
    for (let k = 0; k < 8; k++) {
      let b, p;
      if (side === 'S') { b = [from + k, L.h - 1]; p = [from + k, L.h - 2]; }
      if (side === 'N') { b = [from + 7 - k, 0]; p = [from + 7 - k, 1]; }
      if (side === 'W') { b = [0, from + k]; p = [1, from + k]; }
      if (side === 'E') { b = [L.w - 1, from + 7 - k]; p = [L.w - 2, from + 7 - k]; }
      pieces.set(b.join(), [BACK[k], si]);
      pieces.set(p.join(), ['P', si]);
    }
  });
  let out = `<svg viewBox="-4 -4 ${L.w * S + 8} ${L.h * S + 8}" role="img" aria-label="${L.name} for ${n} players">`;
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
    if (!L.playable(x, y)) continue;
    out += `<rect class="sq ${(x + y) % 2 ? 'd' : 'l'}" x="${x * S}" y="${y * S}" width="${S}" height="${S}" style="--d:${((x + y) * 0.012).toFixed(3)}s"/>`;
    const pc = pieces.get(`${x},${y}`);
    if (pc) out += `<text class="pz" x="${x * S + S / 2}" y="${y * S + S * 0.78}" fill="${SEAT_COLORS[pc[1]]}">${GLYPH[pc[0]]}</text>`;
  }
  return `${out}</svg>`;
}

export function initChessBoards() {
  const box = document.querySelector('.chessx__boards');
  const boards = [[2, 'Classic', '2 players · 8×8'], [4, 'Cross', '3–4 players · 14×14 cross'], [6, 'Arena', '5–6 players · 20×14'], [8, 'Grand arena', '7–8 players · 20×20']];
  box.innerHTML = boards.map(([n, name, sub]) => `<figure class="cboard" data-reveal><div class="cboard__svg">${svgFor(n)}</div><figcaption><b>${name}</b><span class="mono">${sub}</span></figcaption></figure>`).join('');
  if (env.reduced) return;
  box.querySelectorAll('.cboard').forEach((fig) => {
    gsap.from(fig.querySelectorAll('.pz'), { opacity: 0, y: -10, duration: 0.6, stagger: { each: 0.004, from: 'random' }, ease: 'power2.out', scrollTrigger: { trigger: fig, start: 'top 80%', once: true } });
  });
}
