import { shuffle, fail, norm, cleanStrokes } from './util.js';
import { SKETCH_WORDS } from './data.js';

const TURN_MS = 80000;
const CHOOSE_MS = 15000;

function lev(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

function startTurn(st, api) {
  if (st.turnNo >= st.queue.length) {
    st.phase = 'end';
    const best = Math.max(...Object.values(st.points));
    const winners = Object.keys(st.points).filter((k) => st.points[k] === best);
    winners.forEach((id) => api.addScore(id, 3));
    api.finish({ winners, text: `${winners.map(api.name).join(' & ')} won Sketch Race with ${best} points!` });
    return;
  }
  st.drawer = st.queue[st.turnNo];
  if (!st.players.includes(st.drawer)) { st.turnNo++; startTurn(st, api); return; }
  st.phase = 'choose';
  st.choices = shuffle(SKETCH_WORDS.filter((w) => !st.used.includes(w))).slice(0, 3);
  st.word = null; st.strokes = []; st.guessed = {}; st.revealed = [];
  st.deadline = Date.now() + CHOOSE_MS;
  st.timer = api.timer(CHOOSE_MS, () => choose(st, api, st.choices[0]));
}

function choose(st, api, word) {
  api.clearTimer(st.timer);
  st.word = word;
  st.used.push(word);
  st.phase = 'draw';
  st.started = Date.now();
  st.deadline = st.started + TURN_MS;
  st.timer = api.timer(TURN_MS, () => endTurn(st, api));
  const letters = [...word].map((c, i) => (c === ' ' ? -1 : i)).filter((i) => i >= 0);
  const hints = Math.min(3, Math.floor(letters.length / 2));
  st.hintTimers = [];
  shuffle(letters).slice(0, hints).forEach((i, k) => {
    st.hintTimers.push(api.timer((TURN_MS * (k + 1)) / (hints + 1), () => { if (st.phase === 'draw') st.revealed.push(i); }));
  });
}

function endTurn(st, api) {
  api.clearTimer(st.timer);
  (st.hintTimers || []).forEach((t) => api.clearTimer(t));
  st.phase = 'reveal';
  api.log(`The word was “${st.word}”`);
  st.timer = api.timer(5000, () => { st.turnNo++; startTurn(st, api); });
}

export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const rounds = +opts.rounds || 1;
    const st = { players: ids, queue: [], turnNo: 0, points: Object.fromEntries(ids.map((id) => [id, 0])), used: [], strokes: [], guessed: {}, revealed: [], rounds };
    for (let r = 0; r < rounds; r++) st.queue.push(...shuffle(ids));
    startTurn(st, api);
    return st;
  },

  action(st, pid, msg, api) {
    if (msg.type === 'choose') {
      if (st.phase !== 'choose' || pid !== st.drawer || !st.choices.includes(msg.word)) fail('Not now.');
      choose(st, api, msg.word);
      return;
    }
    if (st.phase !== 'draw' || pid !== st.drawer) fail('Only the artist can draw.');
    if (msg.type === 'stroke') {
      const [s] = cleanStrokes([msg.stroke], 1, 800);
      if (!s) return 'silent';
      if (st.strokes.length < 600) st.strokes.push(s);
      api.relay('stroke', s, pid);
      return 'silent';
    }
    if (msg.type === 'live') { // in-progress segment preview for other players
      const [s] = cleanStrokes([msg.stroke], 1, 200);
      if (s) api.relay('live', s, pid);
      return 'silent';
    }
    if (msg.type === 'clear') { st.strokes = []; return; }
    if (msg.type === 'undo') { st.strokes.pop(); return; }
    fail('Unknown action.');
  },

  onChat(st, pid, text, api) {
    if (st.phase !== 'draw' || !st.word) return false;
    if (pid === st.drawer || st.guessed[pid]) return norm(text).includes(norm(st.word)); // no spoilers
    const g = norm(text), w = norm(st.word);
    if (g === w) {
      const left = Math.max(0, st.deadline - Date.now()) / TURN_MS;
      const order = Object.keys(st.guessed).length;
      const gain = Math.max(2, Math.round(10 * left) - order);
      st.guessed[pid] = gain;
      st.points[pid] += gain;
      st.points[st.drawer] += 2;
      api.log(`${api.name(pid)} guessed the word! (+${gain})`);
      const guessers = st.players.filter((id) => id !== st.drawer && api.online(id));
      if (guessers.every((id) => st.guessed[id])) endTurn(st, api);
      return true;
    }
    if (w.length > 3 && lev(g, w) === 1) api.relay('toast', { to: pid, text: `“${text}” is close!` });
    return false;
  },

  onLeave(st, pid, api) {
    st.players = st.players.filter((id) => id !== pid);
    if (pid === st.drawer && (st.phase === 'draw' || st.phase === 'choose')) endTurn(st, api);
  },

  view(st, pid) {
    const isDrawer = pid === st.drawer;
    const show = isDrawer || st.guessed[pid] || st.phase === 'reveal' || st.phase === 'end';
    return {
      phase: st.phase, drawer: st.drawer, isDrawer,
      choices: isDrawer && st.phase === 'choose' ? st.choices : null,
      word: show ? st.word : null,
      mask: st.word ? [...st.word].map((c, i) => (c === ' ' ? ' ' : st.revealed.includes(i) ? c : '_')).join('') : null,
      strokes: st.strokes, deadline: st.deadline, guessed: Object.keys(st.guessed),
      points: st.points, turn: st.turnNo + 1, turns: st.queue.length,
    };
  },
};
