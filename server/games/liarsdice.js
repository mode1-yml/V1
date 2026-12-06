import { randInt, fail } from './util.js';

const roll = (n) => Array.from({ length: n }, () => randInt(1, 6)).sort();

function newRound(st, api, starter) {
  for (const id of st.order) st.dice[id] = st.count[id] > 0 ? roll(st.count[id]) : [];
  st.bid = null; st.bidder = null; st.reveal = null; st.phase = 'bid';
  st.turn = st.order.indexOf(starter);
  if (st.turn < 0 || st.count[starter] === 0) nextTurn(st);
}
function nextTurn(st) {
  const n = st.order.length;
  for (let k = 1; k <= n; k++) { const t = (st.turn + k) % n; if (st.count[st.order[t]] > 0) { st.turn = t; return; } }
}
const alive = (st) => st.order.filter((id) => st.count[id] > 0);

export default {
  setup(players, opts, api) {
    const order = players.map((p) => p.id);
    const st = { order, count: {}, dice: {}, bid: null, bidder: null, turn: 0, phase: 'bid', reveal: null, history: [] };
    order.forEach((id) => { st.count[id] = +opts.dice || 5; });
    newRound(st, api, order[Math.floor(Math.random() * order.length)]);
    return st;
  },

  action(st, pid, msg, api) {
    if (st.phase !== 'bid') fail('Wait for the next round.');
    if (st.order[st.turn] !== pid) fail('Not your turn.');
    const total = Object.values(st.count).reduce((a, b) => a + b, 0);
    if (msg.type === 'bid') {
      const q = msg.qty | 0, f = msg.face | 0;
      if (q < 1 || q > total || f < 2 || f > 6) fail(`Bid between 1 and ${total} dice, on faces 2–6 (1s are wild).`);
      if (st.bid && !(q > st.bid.qty || (q === st.bid.qty && f > st.bid.face))) fail('Your bid must be higher than the last one.');
      st.bid = { qty: q, face: f }; st.bidder = pid;
      st.history.push(`${api.name(pid)}: ${q} × ${f}`);
      if (st.history.length > 8) st.history.shift();
      nextTurn(st);
      return;
    }
    if (msg.type === 'liar') {
      if (!st.bid) fail('There is no bid to challenge yet.');
      const { qty, face } = st.bid;
      const actual = st.order.reduce((s, id) => s + st.dice[id].filter((d) => d === face || d === 1).length, 0);
      const loser = actual >= qty ? pid : st.bidder;
      st.count[loser]--;
      st.phase = 'reveal';
      st.reveal = { caller: pid, bidder: st.bidder, bid: st.bid, actual, loser, dice: { ...st.dice } };
      api.log(`${api.name(pid)} called LIAR on ${qty} × ${face}. There were ${actual}. ${api.name(loser)} loses a die.`);
      st.history = [];
      if (alive(st).length <= 1) {
        const w = alive(st)[0];
        api.addScore(w, 3);
        st.phase = 'over';
        api.finish({ winners: [w], text: `${api.name(w)} is the last one with dice!` });
        return;
      }
      api.timer(6000, () => newRound(st, api, st.count[loser] > 0 ? loser : st.order[(st.order.indexOf(loser) + 1) % st.order.length]));
      return;
    }
    fail('Unknown action.');
  },

  onLeave(st, pid, api) {
    if (st.phase === 'over') return;
    const wasTurn = st.order[st.turn] === pid;
    st.count[pid] = 0; st.dice[pid] = [];
    if (alive(st).length <= 1) {
      const w = alive(st)[0];
      if (w) api.addScore(w, 3);
      st.phase = 'over';
      api.finish({ winners: w ? [w] : [], text: w ? `${api.name(w)} wins Liar’s Dice!` : 'Game over.' });
    } else if (wasTurn) nextTurn(st);
  },

  view(st, pid) {
    return {
      phase: st.phase, order: st.order, count: st.count, current: st.order[st.turn],
      myDice: st.dice[pid] || [], bid: st.bid, bidder: st.bidder, history: st.history,
      total: Object.values(st.count).reduce((a, b) => a + b, 0),
      reveal: st.reveal,
    };
  },
};
