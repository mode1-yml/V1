import { shuffle, fail, randInt } from './util.js';

const COUNTS = { skip: 5, attack: 4, peek: 5, shuffle: 4, steal: 6 };
let uid = 0;
const card = (t) => ({ id: ++uid, t });

function endTurn(st, attack = false) {
  delete st.peek[st.order[st.turn]];
  if (!attack) st.owed--;
  if (attack || st.owed <= 0) {
    const n = st.order.length;
    for (let k = 1; k <= n; k++) { const t = (st.turn + k) % n; if (st.alive[st.order[t]]) { st.turn = t; break; } }
    st.owed = attack ? 2 : 1;
  }
}
const alive = (st) => st.order.filter((id) => st.alive[id]);
function checkWin(st, api) {
  const a = alive(st);
  if (a.length > 1) return false;
  st.phase = 'over';
  if (a[0]) api.addScore(a[0], 3);
  api.finish({ winners: a, text: a[0] ? `${api.name(a[0])} survived the Boom Deck!` : 'Everybody exploded.' });
  return true;
}

export default {
  setup(players) {
    const n = players.length;
    const mult = n > 5 ? 2 : 1;
    let deck = [];
    for (const [t, c] of Object.entries(COUNTS)) for (let k = 0; k < c * mult; k++) deck.push(card(t));
    deck = shuffle(deck);
    const order = shuffle(players.map((p) => p.id));
    const hands = {};
    for (const id of order) hands[id] = [card('defuse'), ...deck.splice(0, 4)];
    for (let k = 0; k < n - 1; k++) deck.push(card('bomb'));
    for (let k = 0; k < Math.min(2, 6 - n + 1); k++) deck.push(card('defuse'));
    return { order, hands, deck: shuffle(deck), alive: Object.fromEntries(order.map((id) => [id, true])), turn: 0, owed: 1, phase: 'play', peek: {}, feed: [], held: null };
  },

  action(st, pid, msg, api) {
    if (st.phase === 'over') fail('Game over.');
    if (st.order[st.turn] !== pid) fail('Not your turn.');
    const say = (t) => { st.feed.push(t); if (st.feed.length > 6) st.feed.shift(); };
    if (st.phase === 'defuse') {
      if (msg.type !== 'place') fail('Hide the bomb back in the deck first.');
      const pos = msg.pos;
      if (pos === 'top') st.deck.push(st.held);
      else if (pos === 'bottom') st.deck.unshift(st.held);
      else st.deck.splice(randInt(0, st.deck.length), 0, st.held);
      st.held = null; st.phase = 'play';
      say(`${api.name(pid)} defused a bomb and hid it somewhere in the deck…`);
      endTurn(st);
      return;
    }
    const hand = st.hands[pid];
    if (msg.type === 'draw') {
      const c = st.deck.pop();
      if (c.t === 'bomb') {
        const d = hand.findIndex((x) => x.t === 'defuse');
        if (d >= 0) {
          hand.splice(d, 1);
          st.held = c; st.phase = 'defuse';
          say(`💥 ${api.name(pid)} drew a BOMB… and used a Defuse!`);
          return;
        }
        st.alive[pid] = false;
        st.hands[pid] = [];
        say(`💥 ${api.name(pid)} drew a BOMB and exploded!`);
        api.log(`💥 ${api.name(pid)} exploded!`);
        if (checkWin(st, api)) return;
        st.owed = 1;
        endTurn(st, false);
        return;
      }
      hand.push(c);
      endTurn(st);
      return;
    }
    if (msg.type !== 'play') fail('Unknown action.');
    const i = hand.findIndex((c) => c.id === msg.id);
    if (i < 0) fail('You don’t have that card.');
    const c = hand[i];
    if (c.t === 'defuse' || c.t === 'bomb') fail('Defuse cards are used automatically.');
    if (c.t === 'steal') {
      const t = msg.target;
      if (!st.alive[t] || t === pid || !st.hands[t]?.length) fail('Choose a player who has cards.');
      hand.splice(i, 1);
      const stolen = st.hands[t].splice(randInt(0, st.hands[t].length - 1), 1)[0];
      hand.push(stolen);
      say(`${api.name(pid)} stole a card from ${api.name(t)}`);
      return;
    }
    hand.splice(i, 1);
    if (c.t === 'skip') { say(`${api.name(pid)} skipped`); endTurn(st); }
    else if (c.t === 'attack') { say(`${api.name(pid)} attacked! Next player takes 2 turns`); endTurn(st, true); }
    else if (c.t === 'peek') { st.peek[pid] = st.deck.slice(-3).reverse(); say(`${api.name(pid)} peeked at the top of the deck`); }
    else if (c.t === 'shuffle') { st.deck = shuffle(st.deck); Object.keys(st.peek).forEach((k) => delete st.peek[k]); say(`${api.name(pid)} shuffled the deck`); }
  },

  onLeave(st, pid, api) {
    if (!st.alive[pid] || st.phase === 'over') return;
    const wasTurn = st.order[st.turn] === pid;
    st.alive[pid] = false;
    if (st.held) { st.deck.splice(randInt(0, st.deck.length), 0, st.held); st.held = null; st.phase = 'play'; }
    if (checkWin(st, api)) return;
    if (wasTurn) { st.owed = 1; endTurn(st); }
  },

  view(st, pid) {
    return {
      order: st.order, current: st.order[st.turn], owed: st.owed, phase: st.phase,
      hand: st.hands[pid] || null, alive: st.alive,
      counts: Object.fromEntries(st.order.map((id) => [id, st.hands[id].length])),
      deck: st.deck.length, bombs: st.deck.filter((c) => c.t === 'bomb').length + (st.held ? 1 : 0),
      peek: st.peek[pid] || null, feed: st.feed,
    };
  },
};
