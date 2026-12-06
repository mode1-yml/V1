import { shuffle, clip, fail, norm } from './util.js';
import { MIND_PROMPTS } from './data.js';

const key = (s) => { let k = norm(s).replace(/^(a|an|the) /, ''); if (k.length > 3 && k.endsWith('s') && !k.endsWith('ss')) k = k.slice(0, -1); return k; };

function next(st, api) {
  st.round++;
  if (st.round > st.prompts.length) {
    st.phase = 'end';
    const best = Math.max(...Object.values(st.points));
    const winners = Object.keys(st.points).filter((k) => st.points[k] === best);
    winners.forEach((id) => api.addScore(id, 2));
    api.finish({ winners, text: `${winners.map(api.name).join(' & ')} think most like the crowd (${best} pts)!` });
    return;
  }
  st.phase = 'answer'; st.answers = {}; st.groups = null;
}
function resolve(st, api) {
  const groups = {};
  for (const [id, a] of Object.entries(st.answers)) { const k = key(a) || '—'; (groups[k] ||= { label: a, ids: [] }).ids.push(id); }
  const list = Object.values(groups).sort((a, b) => b.ids.length - a.ids.length);
  const top = list[0]?.ids.length || 0;
  list.forEach((g) => { g.win = top > 1 && g.ids.length === top; if (g.win) g.ids.forEach((id) => { st.points[id]++; api.addScore(id, 1); }); });
  st.groups = list;
  st.phase = 'reveal';
}
export default {
  setup(players, opts) {
    const ids = players.map((p) => p.id);
    return { ids, prompts: shuffle(MIND_PROMPTS).slice(0, +opts.rounds || 5), round: 1, phase: 'answer', answers: {}, groups: null, points: Object.fromEntries(ids.map((id) => [id, 0])) };
  },
  action(st, pid, msg, api) {
    if (st.phase === 'answer' && msg.type === 'answer') {
      const a = clip(msg.text, 40);
      if (!a) fail('Type an answer.');
      st.answers[pid] = a;
      if (st.ids.every((id) => st.answers[id] || !api.online(id))) resolve(st, api);
      return;
    }
    if (msg.type === 'force' && st.phase === 'answer') { if (pid !== api.host()) fail('Host only.'); resolve(st, api); return; }
    if (st.phase === 'reveal' && msg.type === 'next') { if (pid !== api.host()) fail('Waiting for the host.'); next(st, api); return; }
    fail('Not now.');
  },
  onLeave(st, pid, api) {
    st.ids = st.ids.filter((id) => id !== pid);
    if (st.phase === 'answer' && st.ids.every((id) => st.answers[id])) resolve(st, api);
  },
  view(st, pid) {
    return {
      phase: st.phase, round: st.round, rounds: st.prompts.length, prompt: st.prompts[st.round - 1],
      answered: Object.keys(st.answers), myAnswer: st.answers[pid] || null, groups: st.groups, points: st.points,
    };
  },
};
