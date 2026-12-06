import { shuffle, pick, clip, fail, norm, cleanStrokes } from './util.js';
import { CATEGORIES } from './data.js';

const INK = ['#ff5a1f', '#3d7bff', '#2ecc71', '#d4a106', '#b45cff', '#ff4fa3', '#0fb5b5', '#8d6e63', '#e53935', '#111111', '#43a047', '#5e35b1'];

export function makeImposter(sketch) {
  return {
    setup(players, opts) {
      const cat = opts.category === 'random' ? pick(Object.keys(CATEGORIES)) : opts.category;
      const word = pick(CATEGORIES[cat]);
      const order = shuffle(players.map((p) => p.id));
      const count = opts.imposters === 'auto' ? (players.length >= 7 ? 2 : 1) : Math.min(+opts.imposters, players.length - 2);
      const imposters = shuffle(order).slice(0, Math.max(1, count));
      return {
        sketch, cat, word, order, imposters, hint: opts.hint !== false,
        rounds: +opts.rounds || 2, turn: 0,
        clues: [], // {pid, text?} or {pid, stroke}
        colors: Object.fromEntries(order.map((id, i) => [id, INK[i % INK.length]])),
        phase: 'clue', votes: {}, accused: null, guess: null, outcome: null,
      };
    },

    action(st, pid, msg, api) {
      if (st.phase === 'clue') {
        if (msg.type !== 'clue') fail('Wait for your turn.');
        const cur = st.order[st.turn % st.order.length];
        if (pid !== cur) fail('Not your turn.');
        if (sketch) {
          const [stroke] = cleanStrokes([{ ...msg.stroke, c: st.colors[pid], w: 5 }], 1, 600);
          if (!stroke || stroke.p.length < 2) fail('Draw a line first.');
          st.clues.push({ pid, stroke });
        } else {
          const text = clip(msg.text, 30);
          if (!text) fail('Type a clue.');
          if (st.imposters.length && !st.imposters.includes(pid) && norm(text).includes(norm(st.word))) fail('You can’t say the secret word!');
          st.clues.push({ pid, text });
        }
        st.turn++;
        if (st.turn >= st.order.length * st.rounds) st.phase = 'vote';
        return;
      }
      if (st.phase === 'vote') {
        if (msg.type !== 'vote' || !st.order.includes(msg.target) || msg.target === pid) fail('Pick another player.');
        st.votes[pid] = msg.target;
        if (st.order.filter((id) => api.online(id)).every((id) => st.votes[id])) tally(st, api);
        return;
      }
      if (st.phase === 'guess') {
        if (msg.type !== 'guess' || pid !== st.accused) fail('Only the accused imposter can guess.');
        st.guess = clip(msg.text, 40);
        const right = norm(st.guess) === norm(st.word);
        finish(st, api, right ? 'imposter-guessed' : 'crew');
        return;
      }
      fail('Round is over.');
    },

    onLeave(st, pid, api) {
      st.order = st.order.filter((id) => id !== pid);
      st.imposters = st.imposters.filter((id) => id !== pid);
      if (!st.imposters.length && st.phase !== 'done') { finish(st, api, 'crew'); return; }
      if (st.phase === 'vote' && st.order.every((id) => st.votes[id] || !api.online(id))) tally(st, api);
      if (st.phase === 'guess' && pid === st.accused) finish(st, api, 'crew');
    },

    view(st, pid) {
      const done = st.phase === 'done';
      const isImp = st.imposters.includes(pid);
      const inGame = st.order.includes(pid);
      return {
        sketch, phase: st.phase, cat: st.cat, rounds: st.rounds,
        role: !inGame ? 'spectator' : isImp ? 'imposter' : 'crew',
        word: done || (inGame && !isImp) ? st.word : null,
        hint: isImp && st.hint ? st.cat : null,
        order: st.order, current: st.phase === 'clue' ? st.order[st.turn % st.order.length] : null,
        round: Math.floor(st.turn / Math.max(1, st.order.length)) + 1,
        clues: st.clues, colors: st.colors,
        voted: Object.keys(st.votes), myVote: st.votes[pid] || null,
        votes: done ? st.votes : null,
        accused: st.accused, guess: st.guess, outcome: st.outcome,
        imposters: done ? st.imposters : isImp ? st.imposters : null,
      };
    },
  };
}

function tally(st, api) {
  const counts = {};
  Object.values(st.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((k) => counts[k] === max);
  if (top.length !== 1) { st.accused = null; finish(st, api, 'tie'); return; }
  st.accused = top[0];
  if (st.imposters.includes(st.accused)) { st.phase = 'guess'; api.log(`${api.name(st.accused)} was caught! They get one guess at the word…`); }
  else finish(st, api, 'wrong');
}

function finish(st, api, how) {
  st.phase = 'done';
  st.outcome = how;
  const crewWin = how === 'crew';
  if (crewWin) st.order.filter((id) => !st.imposters.includes(id)).forEach((id) => api.addScore(id, 1));
  else st.imposters.forEach((id) => api.addScore(id, how === 'imposter-guessed' ? 3 : 2));
  const names = st.imposters.map((id) => api.name(id)).join(' & ');
  const text = {
    crew: `The crew caught ${names}! The word was “${st.word}”.`,
    'imposter-guessed': `${names} got caught but guessed “${st.word}”. Imposter wins!`,
    tie: `The vote was tied, so ${names} escaped! The word was “${st.word}”.`,
    wrong: `Wrong person! ${names} was the imposter. The word was “${st.word}”.`,
  }[how];
  api.finish({ winners: crewWin ? st.order.filter((id) => !st.imposters.includes(id)) : st.imposters, text });
}

export const imposterOptions = [
  { key: 'category', label: 'Category', type: 'select', default: 'random', choices: [{ value: 'random', label: 'Random' }, ...Object.keys(CATEGORIES).map((c) => ({ value: c, label: c }))] },
  { key: 'rounds', label: 'Clue rounds', type: 'select', default: 2, choices: [1, 2, 3].map((v) => ({ value: v, label: String(v) })) },
  { key: 'imposters', label: 'Imposters', type: 'select', default: 'auto', choices: [{ value: 'auto', label: 'Auto (2 at 7+)' }, { value: 1, label: '1' }, { value: 2, label: '2' }] },
  { key: 'hint', label: 'Imposter sees category', type: 'toggle', default: true },
];
