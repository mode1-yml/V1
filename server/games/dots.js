import { fail, shuffle } from './util.js';
import { SEAT_COLORS } from './chess.js';

export default {
  setup(players, opts) {
    const order = shuffle(players.map((p) => p.id));
    const n = order.length;
    const size = opts.size === 'auto' ? (n <= 2 ? 5 : n <= 4 ? 6 : 8) : +opts.size;
    const W = size, H = size;
    return { order, W, H, hl: new Array((H + 1) * W).fill(-1), vl: new Array(H * (W + 1)).fill(-1), boxes: new Array(W * H).fill(-1), turn: 0, colors: order.map((_, i) => SEAT_COLORS[i]), last: null, over: false };
  },
  action(st, pid, msg, api) {
    if (st.over) fail('Game over.');
    if (st.order[st.turn] !== pid) fail('Not your turn.');
    const { W, H } = st;
    const r = msg.r | 0, c = msg.c | 0, me = st.turn;
    let arr, i;
    if (msg.kind === 'h' && r >= 0 && r <= H && c >= 0 && c < W) { arr = st.hl; i = r * W + c; }
    else if (msg.kind === 'v' && r >= 0 && r < H && c >= 0 && c <= W) { arr = st.vl; i = r * (W + 1) + c; }
    else fail('Bad line.');
    if (arr[i] >= 0) fail('That line is taken.');
    arr[i] = me;
    st.last = { kind: msg.kind, r, c };
    const full = (br, bc) => st.hl[br * W + bc] >= 0 && st.hl[(br + 1) * W + bc] >= 0 && st.vl[br * (W + 1) + bc] >= 0 && st.vl[br * (W + 1) + bc + 1] >= 0;
    const cand = msg.kind === 'h' ? [[r - 1, c], [r, c]] : [[r, c - 1], [r, c]];
    let scored = 0;
    for (const [br, bc] of cand) {
      if (br < 0 || bc < 0 || br >= H || bc >= W) continue;
      if (st.boxes[br * W + bc] < 0 && full(br, bc)) { st.boxes[br * W + bc] = me; scored++; api.addScore(pid, 1); }
    }
    if (st.boxes.every((b) => b >= 0)) {
      st.over = true;
      const tally = st.order.map((_, k) => st.boxes.filter((b) => b === k).length);
      const best = Math.max(...tally);
      const winners = st.order.filter((id, k) => id && tally[k] === best);
      api.finish({ winners, text: `${winners.map(api.name).join(' & ')} won with ${best} boxes!` });
      return;
    }
    if (!scored) { let g = 0; do { st.turn = (st.turn + 1) % st.order.length; } while (!st.order[st.turn] && ++g < st.order.length); }
  },
  onLeave(st, pid) {
    const i = st.order.indexOf(pid);
    if (i < 0 || st.over) return;
    st.order[i] = null;
    if (st.turn === i) { let g = 0; do { st.turn = (st.turn + 1) % st.order.length; } while (!st.order[st.turn] && ++g < st.order.length); }
  },
  view(st) { return st; },
};
