import { fail, randInt } from './util.js';

function startRound(st, api) {
  st.round++;
  if (st.round > st.rounds) {
    st.phase = 'end';
    const best = Math.max(...Object.values(st.wins));
    const winners = Object.keys(st.wins).filter((k) => st.wins[k] === best);
    api.finish({ winners, text: `${winners.map(api.name).join(' & ')} had the fastest reflexes (${best} round wins)!` });
    return;
  }
  st.phase = 'wait'; st.times = {}; st.false = {}; st.goAt = 0;
  api.timer(randInt(1800, 5200), () => {
    st.phase = 'go'; st.goAt = Date.now();
    st.timeout = api.timer(3000, () => endRound(st, api));
  });
}
function endRound(st, api) {
  if (st.phase !== 'go') return;
  api.clearTimer(st.timeout);
  st.phase = 'result';
  const ranked = Object.entries(st.times).sort((a, b) => a[1] - b[1]);
  st.winner = ranked[0]?.[0] || null;
  if (st.winner) { st.wins[st.winner]++; api.addScore(st.winner, 1); }
  api.timer(3200, () => startRound(st, api));
}
export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const st = { ids, rounds: +opts.rounds || 5, round: 0, phase: 'wait', times: {}, false: {}, wins: Object.fromEntries(ids.map((id) => [id, 0])), winner: null };
    startRound(st, api);
    return st;
  },
  action(st, pid, msg, api) {
    if (msg.type !== 'click') fail('Unknown action.');
    if (st.false[pid] || st.times[pid] != null) return 'silent';
    if (st.phase === 'wait') { st.false[pid] = true; return; }
    if (st.phase !== 'go') return 'silent';
    const elapsed = Date.now() - st.goAt;
    const ms = Math.round(Math.max(60, Math.min(+msg.ms || elapsed, elapsed + 50)));
    st.times[pid] = ms;
    const waiting = st.ids.filter((id) => api.online(id) && !st.false[id] && st.times[id] == null);
    if (!waiting.length) endRound(st, api);
  },
  onLeave(st, pid) { st.ids = st.ids.filter((id) => id !== pid); },
  view(st) {
    return { phase: st.phase, round: st.round, rounds: st.rounds, times: st.times, false: st.false, wins: st.wins, winner: st.winner };
  },
};
