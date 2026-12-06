import { shuffle, fail } from './util.js';

const COLORS = ['r', 'y', 'g', 'b'];
function makeDeck() {
  const d = [];
  let id = 0;
  for (const c of COLORS) {
    d.push({ id: id++, c, v: '0' });
    for (let k = 0; k < 2; k++) {
      for (let n = 1; n <= 9; n++) d.push({ id: id++, c, v: String(n) });
      for (const v of ['skip', 'rev', '+2']) d.push({ id: id++, c, v });
    }
  }
  for (let k = 0; k < 4; k++) { d.push({ id: id++, c: 'w', v: 'wild' }); d.push({ id: id++, c: 'w', v: '+4' }); }
  return shuffle(d);
}
const pts = (c) => (c.c === 'w' ? 50 : isNaN(+c.v) ? 20 : +c.v);

function draw(st, pid, n) {
  const got = [];
  for (let k = 0; k < n; k++) {
    if (!st.deck.length) {
      const top = st.discard.pop();
      st.deck = shuffle(st.discard);
      st.discard = [top];
      if (!st.deck.length) break;
    }
    const c = st.deck.pop();
    st.hands[pid].push(c);
    got.push(c);
  }
  return got;
}

const cur = (st) => st.order[st.turn];
const step = (st, k = 1) => { const n = st.order.length; st.turn = (((st.turn + st.dir * k) % n) + n) % n; };
const top = (st) => st.discard[st.discard.length - 1];
const playable = (st, c) => c.c === 'w' || c.c === st.color || c.v === top(st).v;

export default {
  setup(players) {
    const st = { deck: makeDeck(), discard: [], hands: {}, order: players.map((p) => p.id), turn: 0, dir: 1, color: null, drawn: null, called: {}, unsafe: null, last: null, over: false };
    st.order.forEach((id) => { st.hands[id] = []; draw(st, id, 7); });
    let first;
    do { first = st.deck.pop(); if (isNaN(+first.v)) st.deck.unshift(first); } while (isNaN(+first.v));
    st.discard.push(first);
    st.color = first.c;
    st.turn = Math.floor(Math.random() * st.order.length);
    return st;
  },

  action(st, pid, msg, api) {
    if (st.over) fail('Round over.');
    const hand = st.hands[pid];
    if (msg.type === 'rush') {
      if (st.unsafe === pid) { st.unsafe = null; api.log(`${api.name(pid)} shouted RUSH just in time!`); return; }
      if (cur(st) === pid && hand.length === 2) { st.called[pid] = true; api.log(`${api.name(pid)} shouts RUSH!`); return; }
      fail('You can only shout RUSH when you are about to have one card.');
    }
    if (msg.type === 'catch') {
      if (!st.unsafe || st.unsafe === pid) fail('Nobody to catch.');
      draw(st, st.unsafe, 2);
      api.log(`${api.name(pid)} caught ${api.name(st.unsafe)} forgetting to shout RUSH! +2 cards`);
      st.unsafe = null;
      return;
    }
    if (cur(st) !== pid) fail('Not your turn.');
    if (st.unsafe && st.unsafe !== pid) st.unsafe = null; // window to catch closes once the next player acts

    if (msg.type === 'draw') {
      if (st.drawn != null) fail('You already drew. Play it or pass.');
      const [c] = draw(st, pid, 1);
      st.last = { pid, kind: 'draw' };
      if (c && playable(st, c)) st.drawn = c.id;
      else { st.called[pid] = false; step(st); }
      return;
    }
    if (msg.type === 'pass') {
      if (st.drawn == null) fail('Draw a card first.');
      st.drawn = null; st.called[pid] = false; step(st);
      return;
    }
    if (msg.type !== 'play') fail('Unknown action.');
    const i = hand.findIndex((c) => c.id === msg.id);
    if (i < 0) fail('You don’t have that card.');
    const card = hand[i];
    if (st.drawn != null && card.id !== st.drawn) fail('You can only play the card you just drew.');
    if (!playable(st, card)) fail('That card doesn’t match.');
    if (card.c === 'w' && !COLORS.includes(msg.color)) fail('Pick a colour.');
    hand.splice(i, 1);
    st.discard.push(card);
    st.color = card.c === 'w' ? msg.color : card.c;
    st.drawn = null;
    st.last = { pid, kind: 'play', card };
    if (hand.length === 1 && !st.called[pid]) st.unsafe = pid;
    st.called[pid] = false;

    if (!hand.length) {
      st.over = true;
      const total = st.order.reduce((s, id) => s + st.hands[id].reduce((a, c) => a + pts(c), 0), 0);
      api.addScore(pid, 3);
      api.finish({ winners: [pid], text: `${api.name(pid)} emptied their hand! (${total} card points left on the table)` });
      return;
    }
    const n = st.order.length;
    if (card.v === 'skip') step(st, 2);
    else if (card.v === 'rev') { if (n === 2) step(st, 2); else { st.dir *= -1; step(st); } }
    else if (card.v === '+2' || card.v === '+4') {
      step(st);
      const victim = cur(st);
      draw(st, victim, card.v === '+2' ? 2 : 4);
      api.log(`${api.name(victim)} draws ${card.v === '+2' ? 2 : 4} and is skipped`);
      step(st);
    } else step(st);
  },

  onLeave(st, pid) {
    const i = st.order.indexOf(pid);
    if (i < 0 || st.over) return;
    const wasTurn = st.turn === i;
    st.deck.unshift(...st.hands[pid]);
    st.order.splice(i, 1);
    delete st.hands[pid];
    if (i < st.turn) st.turn--;
    st.turn %= Math.max(1, st.order.length);
    if (wasTurn) st.drawn = null;
  },

  view(st, pid) {
    return {
      hand: st.hands[pid] || null,
      playableIds: cur(st) === pid ? (st.hands[pid] || []).filter((c) => (st.drawn == null ? playable(st, c) : c.id === st.drawn)).map((c) => c.id) : [],
      counts: Object.fromEntries(st.order.map((id) => [id, st.hands[id].length])),
      order: st.order, current: cur(st), dir: st.dir, top: top(st), color: st.color,
      deck: st.deck.length, drawn: cur(st) === pid ? st.drawn : null, unsafe: st.unsafe, last: st.last,
      reveal: st.over ? st.hands : null,
    };
  },
};
