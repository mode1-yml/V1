// Scribble Race: each round, every player draws once. The artist picks one of three words
// (easy / medium / hard), everyone else races to type it in chat. Faster guesses and harder
// words score more; the artist scores when people get it. Letters are revealed as hints over time.
import { shuffle, fail, norm, cleanStrokes } from './util.js';
import { aiWords, aiEnabled, builtinWords } from '../words.js';

const CHOOSE_MS = 15000;
const REVEAL_MS = 6000;
const PREP_MS = 5000; // max wait for AI words before falling back
const MULT = { easy: 1, medium: 1.25, hard: 1.5 };
const LEVELS = ['easy', 'medium', 'hard'];

const cmp = (s) => norm(s).replace(/ /g, '');
const round5 = (n) => Math.round(n / 5) * 5;

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** One typo, a missing / extra letter (plurals) or, for longer words, two of those. */
function isClose(g, w) {
  if (!g || w.length < 3) return false;
  const d = lev(g, w);
  return d === 1 || (d === 2 && w.length >= 6);
}

const letterIdx = (word) => [...word].map((c, i) => (/[a-zà-ÿ]/i.test(c) ? i : -1)).filter((i) => i >= 0);

function takeWord(st, level) {
  let list = st.pool[level].filter((w) => !st.used.includes(w));
  if (!list.length) { st.pool[level] = builtinWords()[level]; list = st.pool[level].filter((w) => !st.used.includes(w)); }
  if (!list.length) list = builtinWords()[level];
  return shuffle(list)[0];
}

function begin(st, api) {
  if (st.phase !== 'prep') return;
  api.clearTimer(st.timer);
  if (st.source === 'loading') st.source = 'builtin';
  startTurn(st, api);
}

function startTurn(st, api) {
  // next artist: walk the fixed order, round by round
  while (true) {
    if (st.turnIdx >= st.order.length) { st.turnIdx = 0; st.round++; }
    if (st.round > st.rounds) return finish(st, api);
    const id = st.order[st.turnIdx];
    if (st.players.includes(id)) { st.drawer = id; break; }
    st.turnIdx++;
  }
  st.phase = 'choose';
  st.choices = LEVELS.map((level) => ({ word: takeWord(st, level), level }));
  st.word = null; st.level = null; st.strokes = []; st.guessed = {}; st.revealed = []; st.gains = {}; st.rates = {};
  st.deadline = Date.now() + CHOOSE_MS;
  st.timer = api.timer(CHOOSE_MS, () => choose(st, api, Math.floor(Math.random() * 3)));
}

function choose(st, api, i) {
  api.clearTimer(st.timer);
  const c = st.choices[i];
  st.word = c.word;
  st.level = c.level;
  st.used.push(c.word);
  st.phase = 'draw';
  st.started = Date.now();
  st.deadline = st.started + st.drawMs;
  st.timer = api.timer(st.drawMs, () => endTurn(st, api, 'time'));
  // letter hints spread over the second half of the turn
  st.hintTimers = [];
  if (st.mode !== 'hidden') {
    const letters = letterIdx(c.word);
    const n = Math.min(st.hints, Math.max(0, Math.floor(letters.length * 0.6)));
    const picks = shuffle(letters).slice(0, n);
    picks.forEach((idx, k) => {
      const at = st.drawMs * (0.45 + (0.45 * (k + 1)) / (n + 1));
      st.hintTimers.push(api.timer(at, () => { if (st.phase === 'draw') st.revealed.push(idx); }));
    });
  }
}

function endTurn(st, api, why) {
  if (st.phase !== 'draw' && st.phase !== 'choose') return;
  api.clearTimer(st.timer);
  (st.hintTimers || []).forEach((t) => api.clearTimer(t));
  const guessers = st.players.filter((id) => id !== st.drawer);
  const got = Object.keys(st.guessed);
  if (st.phase === 'draw' && got.length && st.players.includes(st.drawer)) {
    const avg = got.reduce((a, id) => a + st.guessed[id], 0) / got.length;
    const gain = round5(avg * (got.length / Math.max(1, guessers.length)) * 0.9);
    st.points[st.drawer] += gain;
    st.gains[st.drawer] = gain;
  }
  if (st.word) api.log(`The word was “${st.word}”${why === 'all' ? ' (everyone got it!)' : why === 'left' ? ' (the artist left)' : ''}`);
  st.phase = 'reveal';
  st.deadline = Date.now() + REVEAL_MS;
  st.timer = api.timer(REVEAL_MS, () => { st.turnIdx++; startTurn(st, api); });
}

function finish(st, api) {
  st.phase = 'end';
  st.drawer = null;
  const ranked = Object.entries(st.points).filter(([id]) => st.players.includes(id)).sort((a, b) => b[1] - a[1]);
  const best = ranked[0]?.[1] ?? 0;
  const winners = ranked.filter(([, p]) => p === best).map(([id]) => id);
  // room points: 3 / 2 / 1 for the podium
  ranked.slice(0, 3).forEach(([id, p], i) => { if (p > 0) api.addScore(id, 3 - i); });
  api.finish({ winners, text: winners.length ? `${winners.map(api.name).join(' & ')} won Scribble Race with ${best} points!` : 'Scribble Race is over.' });
}

export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const st = {
      players: ids, order: shuffle(ids), round: 1, turnIdx: 0,
      rounds: +opts.rounds || 3, drawMs: (+opts.drawTime || 80) * 1000, hints: opts.hints == null ? 2 : +opts.hints,
      mode: opts.wordMode === 'hidden' ? 'hidden' : 'normal', theme: opts.theme || 'mixed',
      points: Object.fromEntries(ids.map((id) => [id, 0])),
      pool: builtinWords(), used: [], source: aiEnabled() ? 'loading' : 'builtin',
      phase: 'prep', strokes: [], guessed: {}, gains: {}, revealed: [], rates: {}, choices: [],
    };
    if (st.source === 'loading') {
      st.deadline = Date.now() + PREP_MS;
      st.timer = api.timer(PREP_MS, () => begin(st, api));
      aiWords(st.theme, st.rounds * ids.length + 2).then((words) => api.later(() => {
        if (words) { st.pool = words; st.source = 'ai'; } else st.source = 'builtin';
        begin(st, api);
      }));
    } else {
      if (st.theme !== 'mixed') api.log('AI words are off on this server, so Scribble Race uses its built-in word list.', 'warn');
      begin(st, api);
    }
    return st;
  },

  action(st, pid, msg, api) {
    if (msg.type === 'rate') {
      if ((st.phase !== 'draw' && st.phase !== 'reveal') || pid === st.drawer) fail('Not now.');
      st.rates[pid] = msg.v > 0 ? 1 : -1;
      api.relay('rate', { from: pid, v: st.rates[pid] });
      return;
    }
    if (msg.type === 'choose') {
      if (st.phase !== 'choose' || pid !== st.drawer) fail('Not now.');
      const i = +msg.i;
      if (!(i >= 0 && i < st.choices.length)) fail('Pick one of the words.');
      choose(st, api, i);
      return;
    }
    if (st.phase !== 'draw' || pid !== st.drawer) fail('Only the artist can draw.');
    if (msg.type === 'stroke') {
      const [s] = cleanStrokes([msg.stroke], 1, 800);
      if (!s) return 'silent';
      if (st.strokes.length < 800) st.strokes.push(s);
      api.relay('stroke', s, pid);
      return 'silent';
    }
    if (msg.type === 'live') { // in-progress stroke preview for the others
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
    const g = cmp(text), w = cmp(st.word);
    const inGame = st.players.includes(pid);
    // the artist and players who already guessed talk in a private channel, and can't leak the word
    if (pid === st.drawer || st.guessed[pid] != null) {
      if (g.includes(w)) { api.send([pid], 'toast', { text: 'No spoilers! That message was hidden.' }); return true; }
      return { to: [st.drawer, ...Object.keys(st.guessed)], tag: 'guessed' };
    }
    if (!inGame) return g.includes(w); // spectators can chat but not spoil
    if (g === w) {
      const left = Math.max(0, st.deadline - Date.now()) / st.drawMs;
      const order = Object.keys(st.guessed).length;
      const gain = Math.max(50, round5((100 + 400 * left) * MULT[st.level]) - order * 20);
      st.guessed[pid] = gain;
      st.gains[pid] = gain;
      st.points[pid] += gain;
      api.log(`${api.name(pid)} guessed the word! (+${gain})`, 'good');
      api.relay('guessed', { pid });
      const guessers = st.players.filter((id) => id !== st.drawer && api.online(id));
      if (guessers.every((id) => st.guessed[id] != null)) endTurn(st, api, 'all');
      return true;
    }
    // near misses (customers / customer, costumer…): a private note under the guess, like a whisper
    if (isClose(g, w)) return { note: `${text} is close!` };
    return false;
  },

  onLeave(st, pid, api) {
    st.players = st.players.filter((id) => id !== pid);
    if (pid === st.drawer && (st.phase === 'draw' || st.phase === 'choose')) endTurn(st, api, 'left');
    else if (st.phase === 'draw') {
      const guessers = st.players.filter((id) => id !== st.drawer && api.online(id));
      if (guessers.length && guessers.every((id) => st.guessed[id] != null)) endTurn(st, api, 'all');
    }
  },

  view(st, pid) {
    const isDrawer = pid === st.drawer;
    const show = isDrawer || st.guessed[pid] != null || st.phase === 'reveal' || st.phase === 'end';
    const word = st.word || '';
    const hidden = st.mode === 'hidden';
    return {
      phase: st.phase, drawer: st.drawer, isDrawer, source: st.source, theme: st.theme,
      choices: isDrawer && st.phase === 'choose' ? st.choices : null,
      word: show ? st.word : null, level: st.word ? st.level : null,
      // underscores per letter; spaces, hyphens and apostrophes stay visible
      mask: st.word && !hidden ? [...word].map((c, i) => (/[a-zà-ÿ]/i.test(c) && !st.revealed.includes(i) ? '_' : c)).join('') : null,
      lengths: st.word && !hidden ? word.split(/\s+/).map((x) => letterIdx(x).length) : null,
      strokes: st.strokes, deadline: st.deadline, drawMs: st.drawMs,
      guessed: Object.keys(st.guessed), gains: st.phase === 'reveal' || st.phase === 'end' ? st.gains : null,
      myRate: st.rates[pid] || 0,
      likes: Object.values(st.rates).filter((v) => v > 0).length, dislikes: Object.values(st.rates).filter((v) => v < 0).length,
      points: st.points, round: Math.min(st.round, st.rounds), rounds: st.rounds, players: st.players,
    };
  },
};
