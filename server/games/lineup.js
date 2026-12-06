import { fail, shuffle } from './util.js';
import { SEAT_COLORS } from './chess.js';

const DIMS = { 2: [7, 6], 3: [9, 7], 4: [10, 8], 5: [12, 9], 6: [12, 9] };
export default {
  setup(players) {
    const order = shuffle(players.map((p) => p.id));
    const [w, h] = DIMS[Math.max(2, order.length)];
    return { order, w, h, grid: new Array(w * h).fill(-1), turn: 0, last: null, line: null, colors: order.map((_, i) => SEAT_COLORS[i]), over: false };
  },
  action(st, pid, msg, api) {
    if (st.over) fail('Game over.');
    if (st.order[st.turn] !== pid) fail('Not your turn.');
    const c = msg.col | 0;
    if (c < 0 || c >= st.w) fail('Bad column.');
    let r = -1;
    for (let y = st.h - 1; y >= 0; y--) if (st.grid[y * st.w + c] < 0) { r = y; break; }
    if (r < 0) fail('That column is full.');
    const me = st.turn;
    st.grid[r * st.w + c] = me;
    st.last = r * st.w + c;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [[c, r]];
      for (const s of [1, -1]) {
        let x = c + dx * s, y = r + dy * s;
        while (x >= 0 && y >= 0 && x < st.w && y < st.h && st.grid[y * st.w + x] === me) { line.push([x, y]); x += dx * s; y += dy * s; }
      }
      if (line.length >= 4) {
        st.over = true; st.line = line.map(([x, y]) => y * st.w + x);
        api.addScore(pid, 3);
        api.finish({ winners: [pid], text: `${api.name(pid)} lined up four!` });
        return;
      }
    }
    if (st.grid.every((v) => v >= 0)) { st.over = true; api.finish({ winners: [], text: 'The grid is full: it’s a draw!' }); return; }
    { let g = 0; do { st.turn = (st.turn + 1) % st.order.length; } while (!st.order[st.turn] && ++g < st.order.length); }
  },
  onLeave(st, pid) {
    const i = st.order.indexOf(pid);
    if (i < 0 || st.over) return;
    st.order[i] = null; // keep their discs; skip their turns
    if (st.turn === i) { let g = 0; do { st.turn = (st.turn + 1) % st.order.length; } while (!st.order[st.turn] && ++g < st.order.length); }
  },
  view(st) { return { ...st, grid: st.grid }; },
};
