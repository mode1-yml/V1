import { shuffle, fail } from './util.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];

export default {
  setup(players) {
    const deck = shuffle(RANKS.flatMap((r, ri) => SUITS.map((s, si) => ({ id: ri * 4 + si, r, s }))));
    const order = shuffle(players.map((p) => p.id));
    const hands = Object.fromEntries(order.map((id) => [id, []]));
    deck.forEach((c, i) => hands[order[i % order.length]].push(c));
    for (const id of order) hands[id].sort((a, b) => a.id - b.id);
    return { order, hands, turn: 0, rank: 0, pile: [], lastPlay: null, result: null, phase: 'play', winTimer: null };
  },

  action(st, pid, msg, api) {
    if (st.phase === 'over') fail('Game over.');
    if (msg.type === 'play') {
      if (st.order[st.turn] !== pid) fail('Not your turn.');
      const ids = Array.isArray(msg.ids) ? [...new Set(msg.ids)] : [];
      if (ids.length < 1 || ids.length > 4) fail('Play 1 to 4 cards.');
      const hand = st.hands[pid];
      const cards = ids.map((id) => hand.find((c) => c.id === id));
      if (cards.some((c) => !c)) fail('You don’t have those cards.');
      if (st.lastPlay?.pending) { // previous player survived the window
        const prev = st.lastPlay.pid;
        if (!st.hands[prev].length) return win(st, api, prev);
      }
      st.hands[pid] = hand.filter((c) => !ids.includes(c.id));
      st.pile.push(...cards);
      st.lastPlay = { pid, count: cards.length, rank: RANKS[st.rank], cards, pending: true };
      st.result = null;
      st.rank = (st.rank + 1) % 13;
      st.turn = (st.turn + 1) % st.order.length;
      if (!st.hands[pid].length) {
        api.log(`${api.name(pid)} played their last card! 8 seconds to call BLUFF…`);
        st.winTimer = api.timer(8000, () => { if (st.lastPlay?.pid === pid && st.lastPlay.pending && !st.hands[pid].length) win(st, api, pid); });
      }
      return;
    }
    if (msg.type === 'call') {
      const lp = st.lastPlay;
      if (!lp?.pending) fail('Nothing to call right now.');
      if (lp.pid === pid) fail('You can’t call your own play.');
      lp.pending = false;
      if (st.winTimer) { api.clearTimer(st.winTimer); st.winTimer = null; }
      const lied = lp.cards.some((c) => c.r !== lp.rank);
      const taker = lied ? lp.pid : pid;
      st.hands[taker].push(...st.pile);
      st.hands[taker].sort((a, b) => a.id - b.id);
      st.result = { caller: pid, liar: lp.pid, lied, cards: lp.cards, taker, size: st.pile.length };
      api.log(`${api.name(pid)} called BLUFF on ${api.name(lp.pid)}: ${lied ? 'it WAS a bluff' : 'they were honest'}! ${api.name(taker)} takes ${st.pile.length} cards.`);
      st.pile = [];
      if (!st.hands[lp.pid].length) return win(st, api, lp.pid);
      return;
    }
    fail('Unknown action.');
  },

  onLeave(st, pid, api) {
    const i = st.order.indexOf(pid);
    if (i < 0 || st.phase === 'over') return;
    st.pile.push(...st.hands[pid]);
    st.order.splice(i, 1);
    delete st.hands[pid];
    if (st.lastPlay?.pid === pid) st.lastPlay.pending = false;
    if (i < st.turn) st.turn--;
    st.turn %= Math.max(1, st.order.length);
  },

  view(st, pid) {
    const lp = st.lastPlay;
    return {
      order: st.order, current: st.order[st.turn], rank: RANKS[st.rank],
      hand: st.hands[pid] || null,
      counts: Object.fromEntries(st.order.map((id) => [id, st.hands[id].length])),
      pile: st.pile.length,
      lastPlay: lp ? { pid: lp.pid, count: lp.count, rank: lp.rank, pending: lp.pending } : null,
      result: st.result, phase: st.phase,
    };
  },
};

function win(st, api, pid) {
  st.phase = 'over';
  api.addScore(pid, 3);
  api.finish({ winners: [pid], text: `${api.name(pid)} got rid of every card and wins Bluff!` });
}
