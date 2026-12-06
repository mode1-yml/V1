import { shuffle, pick, clip, fail } from './util.js';
import { ODD_QUESTIONS } from './data.js';

export default {
  setup(players) {
    const order = shuffle(players.map((p) => p.id));
    const [q, odd] = pick(ODD_QUESTIONS);
    return { order, q, oddQ: odd, odd: pick(order), answers: {}, votes: {}, phase: 'answer', accused: null, outcome: null };
  },
  action(st, pid, msg, api) {
    if (st.phase === 'answer') {
      if (msg.type !== 'answer') fail('Type your answer.');
      const a = clip(msg.text, 60);
      if (!a) fail('Type an answer.');
      st.answers[pid] = a;
      if (st.order.every((id) => st.answers[id] || !api.online(id))) st.phase = 'vote';
      return;
    }
    if (st.phase === 'vote') {
      if (msg.type !== 'vote' || !st.order.includes(msg.target) || msg.target === pid) fail('Vote for another player.');
      st.votes[pid] = msg.target;
      if (st.order.every((id) => st.votes[id] || !api.online(id))) tally(st, api);
      return;
    }
    fail('Round over.');
  },
  onLeave(st, pid, api) {
    st.order = st.order.filter((id) => id !== pid);
    if (pid === st.odd && st.phase !== 'done') { st.phase = 'done'; api.finish({ winners: [], text: 'The odd one left the room!' }); return; }
    if (st.phase === 'answer' && st.order.every((id) => st.answers[id])) st.phase = 'vote';
    else if (st.phase === 'vote' && st.order.every((id) => st.votes[id])) tally(st, api);
  },
  view(st, pid) {
    const done = st.phase === 'done';
    return {
      phase: st.phase, order: st.order,
      myQuestion: st.order.includes(pid) ? (pid === st.odd ? st.oddQ : st.q) : null,
      realQuestion: st.phase !== 'answer' ? st.q : null,
      answers: st.phase !== 'answer' ? st.answers : null,
      answered: Object.keys(st.answers), myAnswer: st.answers[pid] || null,
      voted: Object.keys(st.votes), myVote: st.votes[pid] || null,
      votes: done ? st.votes : null, odd: done ? st.odd : null, oddQ: done ? st.oddQ : null,
      accused: st.accused, outcome: st.outcome,
    };
  },
};
function tally(st, api) {
  const counts = {};
  Object.values(st.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((k) => counts[k] === max);
  st.accused = top.length === 1 ? top[0] : null;
  st.phase = 'done';
  if (st.accused === st.odd) {
    st.outcome = 'caught';
    st.order.filter((id) => id !== st.odd).forEach((id) => api.addScore(id, 1));
    api.finish({ winners: st.order.filter((id) => id !== st.odd), text: `Caught! ${api.name(st.odd)} had the odd question.` });
  } else {
    st.outcome = 'escaped';
    api.addScore(st.odd, 2);
    api.finish({ winners: [st.odd], text: `${api.name(st.odd)} had the odd question and got away with it!` });
  }
}
