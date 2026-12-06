import { fail } from './util.js';

export const SEAT_COLORS = ['#ff5a1f', '#3d7bff', '#2ecc71', '#f5c518', '#b45cff', '#ff4fa3', '#19d3d3', '#e8e1d5'];
const FWD = { S: [0, -1], N: [0, 1], W: [1, 0], E: [-1, 0] };
const BACK = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];

/** Board layouts for every supported table size. Seats are listed clockwise starting at the bottom. */
export function layout(n) {
  if (n <= 2) return {
    name: 'Classic 8×8', w: 8, h: 8, playable: () => true,
    seats: [{ side: 'S', from: 0 }, { side: 'N', from: 0 }],
  };
  if (n <= 4) {
    const seats = [{ side: 'S', from: 3 }, { side: 'W', from: 3 }, { side: 'N', from: 3 }, { side: 'E', from: 3 }];
    return {
      name: 'Cross board', w: 14, h: 14,
      playable: (x, y) => !((x < 3 || x > 10) && (y < 3 || y > 10)),
      seats: n === 3 ? [seats[0], seats[1], seats[3]] : seats,
    };
  }
  if (n <= 6) {
    const seats = [{ side: 'S', from: 10 }, { side: 'S', from: 2 }, { side: 'W', from: 3 }, { side: 'N', from: 2 }, { side: 'N', from: 10 }, { side: 'E', from: 3 }];
    return {
      name: 'Arena 20×14', w: 20, h: 14,
      playable: (x, y) => !((x < 2 || x > 17) && (y < 3 || y > 10)),
      seats: n === 5 ? [seats[0], seats[1], seats[2], seats[3], seats[4]] : seats,
    };
  }
  const seats = [
    { side: 'S', from: 10 }, { side: 'S', from: 2 }, { side: 'W', from: 10 }, { side: 'W', from: 2 },
    { side: 'N', from: 2 }, { side: 'N', from: 10 }, { side: 'E', from: 2 }, { side: 'E', from: 10 },
  ];
  return {
    name: 'Grand arena 20×20', w: 20, h: 20,
    playable: (x, y) => !((x < 2 || x > 17) && (y < 2 || y > 17)),
    seats: n === 7 ? seats.slice(0, 7) : seats,
  };
}

function placeArmy(st, seatIdx, { side, from }) {
  const { w, h } = st;
  for (let k = 0; k < 8; k++) {
    let bx, by, px, py, j;
    if (side === 'S') { j = k; bx = from + j; by = h - 1; px = bx; py = h - 2; }
    if (side === 'N') { j = 7 - k; bx = from + j; by = 0; px = bx; py = 1; }
    if (side === 'W') { j = k; by = from + j; bx = 0; py = by; px = 1; }
    if (side === 'E') { j = 7 - k; by = from + j; bx = w - 1; py = by; px = w - 2; }
    st.board[by * w + bx] = { t: BACK[k], o: seatIdx, m: false };
    st.board[py * w + px] = { t: 'P', o: seatIdx, m: false };
  }
}

export function pieceMoves(st, i) {
  const { w, h, board, mask } = st;
  const pc = board[i];
  if (!pc) return [];
  const x = i % w, y = Math.floor(i / w);
  const ok = (nx, ny) => nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx];
  const out = [];
  const tryAdd = (nx, ny) => {
    if (!ok(nx, ny)) return false;
    const t = board[ny * w + nx];
    if (!t) { out.push(ny * w + nx); return true; }
    if (t.o !== pc.o) out.push(ny * w + nx);
    return false;
  };
  const slide = (dirs) => dirs.forEach(([dx, dy]) => { let nx = x + dx, ny = y + dy; while (tryAdd(nx, ny)) { nx += dx; ny += dy; } });
  const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  switch (pc.t) {
    case 'R': slide(ORTH); break;
    case 'B': slide(DIAG); break;
    case 'Q': slide([...ORTH, ...DIAG]); break;
    case 'K': [...ORTH, ...DIAG].forEach(([dx, dy]) => tryAdd(x + dx, y + dy)); break;
    case 'N': [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([dx, dy]) => tryAdd(x + dx, y + dy)); break;
    case 'P': {
      const [fx, fy] = FWD[st.seats[pc.o].side];
      const one = [x + fx, y + fy];
      if (ok(...one) && !board[one[1] * w + one[0]]) {
        out.push(one[1] * w + one[0]);
        const two = [x + 2 * fx, y + 2 * fy];
        if (!pc.m && ok(...two) && !board[two[1] * w + two[0]]) out.push(two[1] * w + two[0]);
      }
      const sides = fx === 0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
      for (const [sx, sy] of sides) {
        const cx = x + fx + sx, cy = y + fy + sy;
        if (ok(cx, cy)) { const t = board[cy * w + cx]; if (t && t.o !== pc.o) out.push(cy * w + cx); }
      }
      break;
    }
  }
  return out;
}

function allMoves(st, seat) {
  const res = {};
  st.board.forEach((pc, i) => { if (pc && pc.o === seat) { const m = pieceMoves(st, i); if (m.length) res[i] = m; } });
  return res;
}

function kingInDanger(st, seat) {
  const k = st.board.findIndex((p) => p && p.o === seat && p.t === 'K');
  if (k < 0) return false;
  return st.board.some((p, i) => p && p.o !== seat && st.seats[p.o].alive && pieceMoves(st, i).includes(k));
}

function eliminate(st, seat, api, reason) {
  const s = st.seats[seat];
  if (!s.alive) return;
  s.alive = false;
  st.board = st.board.map((p) => (p && p.o === seat ? null : p));
  st.out.push(seat);
  st.log.push(`${api.name(s.pid)} ${reason}`);
}

function checkEnd(st, api) {
  const alive = st.seats.filter((s) => s.alive);
  if (alive.length <= 1) {
    const w = alive[0];
    if (w) api.addScore(w.pid, 3);
    st.over = true;
    api.finish({ winners: w ? [w.pid] : [], text: w ? `${api.name(w.pid)} is the last king standing!` : 'Nobody survived.' });
    return true;
  }
  return false;
}

function advance(st, api) {
  const n = st.seats.length;
  for (let k = 1; k <= n; k++) {
    const nx = (st.turn + k) % n;
    if (!st.seats[nx].alive) continue;
    st.turn = nx;
    // a player with no legal move at all simply passes
    if (!Object.keys(allMoves(st, nx)).length) { st.log.push(`${api.name(st.seats[nx].pid)} has no moves and passes`); continue; }
    return;
  }
}

export default {
  setup(players, opts, api) {
    const L = layout(players.length);
    const st = { w: L.w, h: L.h, boardName: L.name, board: new Array(L.w * L.h).fill(null), mask: [], seats: [], turn: 0, last: null, log: [], out: [], quiet: 0, over: false };
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) st.mask.push(L.playable(x, y) ? 1 : 0);
    players.forEach((p, i) => {
      st.seats.push({ pid: p.id, side: L.seats[i].side, color: SEAT_COLORS[i], alive: true });
      placeArmy(st, i, L.seats[i]);
    });
    return st;
  },

  action(st, pid, msg, api) {
    if (st.over) fail('Game over.');
    const seat = st.seats.findIndex((s) => s.pid === pid);
    if (msg.type === 'resign') {
      if (seat < 0 || !st.seats[seat].alive) fail('You are already out.');
      const wasTurn = st.turn === seat;
      eliminate(st, seat, api, 'resigned');
      if (!checkEnd(st, api) && wasTurn) advance(st, api);
      return;
    }
    if (msg.type !== 'move') fail('Unknown action.');
    if (seat !== st.turn) fail('Not your turn.');
    const from = msg.from | 0, to = msg.to | 0;
    const pc = st.board[from];
    if (!pc || pc.o !== seat) fail('That is not your piece.');
    if (!pieceMoves(st, from).includes(to)) fail('Illegal move.');
    const target = st.board[to];
    st.board[to] = pc;
    st.board[from] = null;
    pc.m = true;
    st.last = [from, to];
    st.quiet = target || pc.t === 'P' ? 0 : st.quiet + 1;
    if (pc.t === 'P') {
      const [fx, fy] = FWD[st.seats[seat].side];
      const x = to % st.w + fx, y = Math.floor(to / st.w) + fy;
      if (x < 0 || y < 0 || x >= st.w || y >= st.h || !st.mask[y * st.w + x]) { pc.t = 'Q'; st.log.push(`${api.name(pid)} promoted a pawn`); }
    }
    if (target && target.t === 'K') eliminate(st, target.o, api, `was knocked out by ${api.name(pid)}`);
    if (checkEnd(st, api)) return;
    const alive = st.seats.filter((s) => s.alive).length;
    if (st.quiet >= 40 * alive) {
      st.over = true;
      st.seats.filter((s) => s.alive).forEach((s) => api.addScore(s.pid, 1));
      api.finish({ winners: [], text: 'Draw: too many moves without a capture.' });
      return;
    }
    advance(st, api);
  },

  onLeave(st, pid, api) {
    const seat = st.seats.findIndex((s) => s.pid === pid);
    if (seat < 0 || st.over) return;
    const wasTurn = st.turn === seat;
    eliminate(st, seat, api, 'left the game');
    if (!checkEnd(st, api) && wasTurn) advance(st, api);
  },

  view(st, pid) {
    const seat = st.seats.findIndex((s) => s.pid === pid);
    return {
      w: st.w, h: st.h, boardName: st.boardName,
      cells: st.board.map((p) => (p ? p.t + p.o : '')),
      mask: st.mask,
      seats: st.seats.map((s, i) => ({ ...s, danger: s.alive && kingInDanger(st, i) })),
      turn: st.turn, mySeat: seat, last: st.last, log: st.log.slice(-6),
      moves: seat === st.turn && !st.over ? allMoves(st, seat) : null,
    };
  },
};
