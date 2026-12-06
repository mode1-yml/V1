import { shuffle, fail, pick } from './util.js';

const living = (st) => st.order.filter((id) => st.alive[id]);
const wolvesAlive = (st) => living(st).filter((id) => st.roles[id] === 'wolf');

function checkWin(st, api) {
  const w = wolvesAlive(st).length, v = living(st).length - w;
  if (w && w < v) return false;
  st.phase = 'over';
  const wolvesWin = w > 0;
  const winners = st.order.filter((id) => (st.roles[id] === 'wolf') === wolvesWin);
  winners.forEach((id) => api.addScore(id, 2));
  api.finish({ winners, text: wolvesWin ? 'The wolves have taken over the village! 🐺' : 'Every wolf is gone. The village is safe! 🏡' });
  return true;
}
function nightReady(st) {
  const L = living(st);
  const wolvesDone = wolvesAlive(st).every((id) => st.night.kill[id]);
  const seer = L.find((id) => st.roles[id] === 'seer');
  const doc = L.find((id) => st.roles[id] === 'doctor');
  return wolvesDone && (!seer || st.night.see) && (!doc || st.night.save);
}
function resolveNight(st, api) {
  const counts = {};
  Object.values(st.night.kill).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const victim = max ? pick(Object.keys(counts).filter((k) => counts[k] === max)) : null;
  const saved = victim && st.night.save === victim;
  if (st.night.see) {
    const seer = living(st).find((id) => st.roles[id] === 'seer');
    if (seer) st.seen.push({ target: st.night.see, wolf: st.roles[st.night.see] === 'wolf' });
  }
  if (victim && !saved) st.alive[victim] = false;
  st.lastNight = { victim, saved: !!saved };
  api.log(victim && !saved ? `☀️ Morning: ${api.name(victim)} was taken by the wolves. They were a ${st.roles[victim]}.` : '☀️ Morning: nobody died last night.');
  if (checkWin(st, api)) return;
  st.phase = 'day'; st.votes = {};
}
function resolveDay(st, api) {
  const counts = {};
  Object.values(st.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((k) => counts[k] === max);
  const out = top.length === 1 && top[0] !== 'skip' ? top[0] : null;
  if (out) st.alive[out] = false;
  st.lastDay = { out, votes: { ...st.votes } };
  api.log(out ? `🔥 The village banished ${api.name(out)}, who was a ${st.roles[out]}.` : '🤝 The village could not agree. Nobody was banished.');
  if (checkWin(st, api)) return;
  st.phase = 'night'; st.round++; st.night = { kill: {}, see: null, save: null };
}

export default {
  setup(players) {
    const order = shuffle(players.map((p) => p.id));
    const n = order.length;
    const nw = n >= 12 ? 3 : n >= 8 ? 2 : 1;
    const deck = shuffle([...Array(nw).fill('wolf'), 'seer', 'doctor', ...Array(n - nw - 2).fill('villager')]);
    const roles = Object.fromEntries(order.map((id, i) => [id, deck[i]]));
    return { order, roles, alive: Object.fromEntries(order.map((id) => [id, true])), phase: 'night', round: 1, night: { kill: {}, see: null, save: null }, votes: {}, seen: [], lastNight: null, lastDay: null };
  },
  action(st, pid, msg, api) {
    if (st.phase === 'over') fail('Game over.');
    if (msg.type === 'force') {
      if (pid !== api.host()) fail('Only the host can hurry things along.');
      if (st.phase === 'night') resolveNight(st, api); else resolveDay(st, api);
      return;
    }
    if (!st.alive[pid]) fail('You are out. You can only watch now.');
    const t = msg.target;
    const role = st.roles[pid];
    if (st.phase === 'night') {
      if (!st.alive[t] && !(msg.type === 'save' && t === pid)) fail('Choose a living player.');
      if (msg.type === 'kill' && role === 'wolf') { if (st.roles[t] === 'wolf') fail('Choose a non-wolf.'); st.night.kill[pid] = t; }
      else if (msg.type === 'see' && role === 'seer') { if (t === pid) fail('Choose someone else.'); if (st.night.see) fail('You already looked tonight.'); st.night.see = t; }
      else if (msg.type === 'save' && role === 'doctor') st.night.save = t;
      else fail('You have no action tonight. Sleep tight.');
      if (nightReady(st)) resolveNight(st, api);
      return;
    }
    if (st.phase === 'day') {
      if (msg.type !== 'vote' || (t !== 'skip' && !st.alive[t])) fail('Vote for a living player or skip.');
      st.votes[pid] = t;
      if (living(st).every((id) => st.votes[id] || !api.online(id))) resolveDay(st, api);
      return;
    }
    fail('Not now.');
  },
  onLeave(st, pid, api) {
    if (st.phase === 'over' || !st.alive[pid]) return;
    st.alive[pid] = false;
    api.log(`${api.name(pid)} fled the village. They were a ${st.roles[pid]}.`);
    if (checkWin(st, api)) return;
    if (st.phase === 'night' && nightReady(st)) resolveNight(st, api);
    if (st.phase === 'day' && living(st).every((id) => st.votes[id])) resolveDay(st, api);
  },
  view(st, pid) {
    const role = st.roles[pid] || null;
    const over = st.phase === 'over';
    const dead = st.order.filter((id) => !st.alive[id]);
    let acted = false;
    if (st.phase === 'night') acted = role === 'wolf' ? !!st.night.kill[pid] : role === 'seer' ? !!st.night.see : role === 'doctor' ? !!st.night.save : true;
    return {
      phase: st.phase, round: st.round, order: st.order, alive: st.alive, role,
      wolves: role === 'wolf' || over ? st.order.filter((id) => st.roles[id] === 'wolf') : null,
      wolfVotes: role === 'wolf' && st.phase === 'night' ? st.night.kill : null,
      seen: role === 'seer' ? st.seen : null,
      myNight: role === 'seer' ? st.night.see : role === 'doctor' ? st.night.save : role === 'wolf' ? st.night.kill[pid] : null,
      acted,
      votes: st.phase === 'day' ? st.votes : null,
      lastNight: st.lastNight, lastDay: st.lastDay,
      revealed: Object.fromEntries((over ? st.order : dead).map((id) => [id, st.roles[id]])),
    };
  },
};
