import { shuffle, clip, fail } from './util.js';

function startSpot(st) {
  st.phase = 'guess';
  st.votes = {};
}
export default {
  setup(players) {
    return { order: shuffle(players.map((p) => p.id)), entries: {}, phase: 'write', spot: 0, votes: {}, perm: {}, history: [] };
  },
  action(st, pid, msg, api) {
    if (st.phase === 'write') {
      if (msg.type === 'force') {
        if (pid !== api.host()) fail('Only the host can skip ahead.');
        st.order = st.order.filter((id) => st.entries[id]);
        if (st.order.length < 2) fail('At least two players need to submit.');
        startSpot(st);
        return;
      }
      if (msg.type !== 'submit') fail('Unknown action.');
      const s = (msg.statements || []).map((x) => clip(x, 120));
      const lie = msg.lie | 0;
      if (s.length !== 3 || s.some((x) => !x) || lie < 0 || lie > 2) fail('Write three statements and mark the lie.');
      st.entries[pid] = { s, lie };
      st.perm[pid] = shuffle([0, 1, 2]);
      if (st.order.every((id) => st.entries[id])) startSpot(st);
      return;
    }
    const subject = st.order[st.spot];
    if (st.phase === 'guess') {
      if (msg.type !== 'vote') fail('Vote for the lie.');
      if (pid === subject) fail('You can’t vote on your own statements.');
      const k = msg.index | 0;
      if (k < 0 || k > 2) fail('Pick a statement.');
      st.votes[pid] = st.perm[subject][k]; // store the original index
      const voters = st.order.filter((id) => id !== subject && api.online(id));
      if (voters.every((id) => st.votes[id] != null)) resolve(st, api);
      return;
    }
    if (st.phase === 'result') {
      if (msg.type !== 'next' || pid !== api.host()) fail('Waiting for the host.');
      st.spot++;
      if (st.spot >= st.order.length) {
        st.phase = 'end';
        api.finish({ winners: [], text: 'Everyone has been in the spotlight. Check the scoreboard!' });
      } else startSpot(st);
      return;
    }
    fail('Nothing to do.');
  },
  onLeave(st, pid, api) {
    if (st.phase === 'guess') {
      const subject = st.order[st.spot];
      if (pid === subject) { resolve(st, api); return; }
      const voters = st.order.filter((id) => id !== subject && id !== pid && api.online(id));
      if (voters.every((id) => st.votes[id] != null)) resolve(st, api);
    }
  },
  view(st, pid) {
    const subject = st.order[st.spot];
    const e = st.entries[subject];
    const shown = e && st.perm[subject].map((i) => e.s[i]);
    return {
      phase: st.phase, order: st.order, submitted: Object.keys(st.entries), mine: st.entries[pid] || null,
      subject, statements: st.phase === 'guess' || st.phase === 'result' ? shown : null,
      myVote: st.votes[pid] != null ? st.perm[subject].indexOf(st.votes[pid]) : null,
      voted: Object.keys(st.votes),
      lieShown: st.phase === 'result' ? st.perm[subject].indexOf(e.lie) : null,
      votes: st.phase === 'result' ? Object.fromEntries(Object.entries(st.votes).map(([k, v]) => [k, st.perm[subject].indexOf(v)])) : null,
      spot: st.spot + 1, spots: st.order.length,
    };
  },
};
function resolve(st, api) {
  const subject = st.order[st.spot];
  const lie = st.entries[subject].lie;
  let fooled = 0;
  for (const [id, v] of Object.entries(st.votes)) { if (v === lie) api.addScore(id, 1); else fooled++; }
  api.addScore(subject, fooled);
  st.phase = 'result';
}
