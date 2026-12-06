import { pick, fail } from './util.js';
import { PASSAGES } from './data.js';

function end(st, api) {
  if (st.phase === 'end') return;
  st.phase = 'end';
  api.clearTimer(st.limit);
  const ranked = Object.entries(st.finish).sort((a, b) => a[1] - b[1]).map(([id]) => id);
  ranked.slice(0, 3).forEach((id, i) => api.addScore(id, 3 - i));
  api.finish({ winners: ranked.slice(0, 1), text: ranked[0] ? `${api.name(ranked[0])} wins the race at ${st.wpm[ranked[0]]} WPM!` : 'Nobody finished in time.' });
}
export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const st = { ids, text: pick(PASSAGES), phase: 'countdown', startAt: Date.now() + 3500, progress: Object.fromEntries(ids.map((id) => [id, 0])), finish: {}, wpm: {} };
    api.timer(3500, () => {
      st.phase = 'race';
      st.limit = api.timer(120000, () => end(st, api));
    });
    return st;
  },
  action(st, pid, msg, api) {
    if (msg.type !== 'progress') fail('Unknown action.');
    if (st.phase !== 'race' || st.finish[pid] != null) return 'silent';
    const n = Math.max(0, Math.min(st.text.length, msg.n | 0));
    st.progress[pid] = Math.max(st.progress[pid], n);
    if (n === st.text.length) {
      const ms = Date.now() - st.startAt;
      st.finish[pid] = ms;
      st.wpm[pid] = Math.round((st.text.length / 5) / (ms / 60000));
      if (st.ids.every((id) => st.finish[id] != null || !api.online(id))) end(st, api);
    }
  },
  onLeave(st, pid, api) {
    st.ids = st.ids.filter((id) => id !== pid);
    if (st.phase === 'race' && st.ids.every((id) => st.finish[id] != null)) end(st, api);
  },
  view(st) {
    return { phase: st.phase, text: st.text, startAt: st.startAt, progress: st.progress, finish: st.finish, wpm: st.wpm, ids: st.ids };
  },
};
