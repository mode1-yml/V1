import { fail } from './util.js';

const limit = (st) => Math.max(7, 20 - Math.floor(st.words.length / 3)) * 1000;
const alive = (st) => st.order.filter((id) => st.lives[id] > 0);

function arm(st, api) {
  if (st.timer) api.clearTimer(st.timer);
  st.deadline = Date.now() + limit(st);
  st.timer = api.timer(limit(st), () => {
    const id = st.order[st.turn];
    loseLife(st, api, id, 'ran out of time');
    if (st.phase !== 'over') { nextTurn(st); arm(st, api); }
  });
}
function nextTurn(st) {
  const n = st.order.length;
  for (let k = 1; k <= n; k++) { const t = (st.turn + k) % n; if (st.lives[st.order[t]] > 0) { st.turn = t; return; } }
}
function loseLife(st, api, id, why) {
  st.lives[id] = Math.max(0, st.lives[id] - 1);
  api.log(`${api.name(id)} ${why}${st.lives[id] ? '' : ' and is out!'}`);
  const a = alive(st);
  if (a.length <= 1 && st.order.length > 1) {
    st.phase = 'over';
    api.clearTimer(st.timer);
    if (a[0]) api.addScore(a[0], 3);
    api.finish({ winners: a, text: a[0] ? `${api.name(a[0])} wins Word Chain with ${st.words.length} words in the chain!` : 'Nobody survived.' });
  }
}

export default {
  setup(players, opts, api) {
    const order = players.map((p) => p.id);
    const st = { order, lives: Object.fromEntries(order.map((id) => [id, +opts.lives || 3])), turn: 0, words: [], used: [], letter: null, veto: [], phase: 'play', deadline: 0, timer: null };
    if (order.length === 1) st.lives[order[0]] = 1;
    arm(st, api);
    return st;
  },
  action(st, pid, msg, api) {
    if (st.phase === 'over') fail('Game over.');
    if (msg.type === 'word') {
      if (st.order[st.turn] !== pid) fail('Not your turn.');
      const w = String(msg.word || '').toLowerCase().trim();
      if (!/^[a-z]{3,24}$/.test(w)) fail('Use one word, letters only, 3+ letters.');
      if (st.letter && w[0] !== st.letter) fail(`Your word must start with “${st.letter.toUpperCase()}”.`);
      if (st.used.includes(w)) fail('That word was already used!');
      st.words.push({ pid, w });
      st.used.push(w);
      st.letter = w[w.length - 1];
      st.veto = [];
      nextTurn(st);
      arm(st, api);
      return;
    }
    if (msg.type === 'veto') {
      const last = st.words[st.words.length - 1];
      if (!last) fail('No word to challenge.');
      if (last.pid === pid) fail('You can’t veto your own word.');
      if (st.lives[pid] <= 0) fail('Eliminated players can’t veto.');
      if (!st.veto.includes(pid)) st.veto.push(pid);
      const voters = alive(st).filter((id) => id !== last.pid).length;
      if (st.veto.length >= Math.max(1, Math.ceil(voters / 2))) {
        st.words.pop();
        st.used = st.used.filter((x) => x !== last.w);
        const prev = st.words[st.words.length - 1];
        st.letter = prev ? prev.w[prev.w.length - 1] : null;
        st.veto = [];
        loseLife(st, api, last.pid, `played “${last.w}”, which the group rejected`);
        if (st.phase !== 'over') arm(st, api);
      }
      return;
    }
    fail('Unknown action.');
  },
  onLeave(st, pid, api) {
    if (st.phase === 'over') return;
    const wasTurn = st.order[st.turn] === pid;
    st.lives[pid] = 1;
    loseLife(st, api, pid, 'left');
    if (st.phase !== 'over' && wasTurn) { nextTurn(st); arm(st, api); }
  },
  view(st) {
    return {
      order: st.order, lives: st.lives, current: st.order[st.turn], letter: st.letter,
      words: st.words.slice(-14), count: st.words.length, deadline: st.deadline, limit: limit(st), veto: st.veto,
    };
  },
};
