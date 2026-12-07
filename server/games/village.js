// Village Night: hidden wolves among the villagers.
// Night (timed): villagers do quick chores that fill the village task bar, wolves pick a
// victim, the Seer peeks at a role and the Doctor protects someone. Anyone alive can ring the
// alarm bell once per game to call a meeting early.
// Meeting: the night's news, a short discussion, then a vote (or skip). The banished player is
// shown leaving, with their role revealed (optional).
// Villagers win when the task bar fills or every wolf is gone; wolves win when they equal
// the villagers. Dead villagers keep doing chores as ghosts.
import { shuffle, fail, pick } from './util.js';

export const CHORES = {
  wires: 'Fix the lamp wires', code: 'Unlock the gate', count: 'Count the coins',
  sort: 'Stack the crates', paint: 'Paint the fence', pump: 'Fill the water tank',
};
const PAINTS = [['red', '#e53935'], ['blue', '#1e88e5'], ['green', '#43a047'], ['yellow', '#fdd835'], ['purple', '#8e24aa'], ['orange', '#fb8c00']];
const WIRES = ['#e53935', '#1e88e5', '#fdd835', '#43a047'];
const EJECT_MS = 6000;
const PER_NIGHT = 3;
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function makeChore(kind) {
  const id = `${kind}-${Math.random().toString(36).slice(2, 8)}`;
  switch (kind) {
    case 'code': { const code = String(rint(1000, 9999)); return { id, kind, data: { code }, ans: code }; }
    case 'count': { const a = rint(3, 19), b = rint(2, 15); return { id, kind, data: { a, b }, ans: String(a + b) }; }
    case 'paint': { const opts = shuffle(PAINTS).slice(0, 4); const t = pick(opts); return { id, kind, data: { name: t[0], options: opts.map((o) => o[1]) }, ans: String(opts.indexOf(t)) }; }
    case 'sort': return { id, kind, data: { nums: shuffle([1, 2, 3, 4, 5, 6]) }, ans: null };
    case 'wires': return { id, kind, data: { left: shuffle(WIRES), right: shuffle(WIRES) }, ans: null };
    default: return { id, kind: 'pump', data: { ms: 2500 }, ans: null };
  }
}

const living = (st) => st.order.filter((id) => st.alive[id]);
const wolvesAlive = (st) => living(st).filter((id) => st.roles[id] === 'wolf');
const crew = (st) => st.order.filter((id) => st.roles[id] !== 'wolf' && !st.left.includes(id));
const taskTotal = (st) => crew(st).length * st.quota;
const taskDone = (st) => crew(st).reduce((n, id) => n + st.done[id], 0);

function finish(st, api, wolvesWin, text) {
  st.phase = 'over';
  api.clearTimer(st.timer);
  const winners = st.order.filter((id) => (st.roles[id] === 'wolf') === wolvesWin);
  winners.forEach((id) => api.addScore(id, 2));
  api.finish({ winners, text });
  return true;
}
function checkWin(st, api) {
  const w = wolvesAlive(st).length, v = living(st).length - w;
  if (!w) return finish(st, api, false, 'Every wolf is gone. The village is safe!');
  if (w >= v) return finish(st, api, true, 'The wolves have taken over the village!');
  if (taskTotal(st) && taskDone(st) >= taskTotal(st)) return finish(st, api, false, 'The villagers finished every chore. The village is safe!');
  return false;
}

function phaseTimer(st, api, ms, fn) {
  api.clearTimer(st.timer);
  st.deadline = Date.now() + ms;
  st.timer = api.timer(ms, fn);
}

function startNight(st, api) {
  st.phase = 'night';
  st.night = { kill: {}, see: null, save: null };
  st.meeting = null;
  // everyone gets a few chores (wolves get fake ones, so they can blend in)
  for (const id of st.order) {
    if (st.left.includes(id)) continue;
    const isWolf = st.roles[id] === 'wolf';
    if (!isWolf && !st.alive[id] && st.done[id] >= st.quota) { st.tasks[id] = []; continue; }
    const left = isWolf ? PER_NIGHT : Math.min(PER_NIGHT, st.quota - st.done[id]);
    st.tasks[id] = shuffle(Object.keys(CHORES)).slice(0, left).map(makeChore);
  }
  phaseTimer(st, api, st.times.night, () => endNight(st, api, null));
}

function nightReady(st, api) {
  const L = living(st);
  const wolvesDone = wolvesAlive(st).every((id) => st.night.kill[id] || !api.online(id));
  const seer = L.find((id) => st.roles[id] === 'seer');
  const doc = L.find((id) => st.roles[id] === 'doctor');
  const choresDone = st.order.every((id) => st.roles[id] === 'wolf' || !api.online(id) || !(st.tasks[id] || []).some((t) => !t.done));
  return wolvesDone && (!seer || st.night.see || !api.online(seer)) && (!doc || st.night.save || !api.online(doc)) && choresDone;
}

function endNight(st, api, caller) {
  if (st.phase !== 'night') return;
  const counts = {};
  Object.values(st.night.kill).forEach((t) => { if (st.alive[t]) counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const victim = max ? pick(Object.keys(counts).filter((k) => counts[k] === max)) : null;
  const saved = !!victim && st.night.save === victim;
  if (st.night.see) {
    const seer = living(st).find((id) => st.roles[id] === 'seer');
    if (seer) st.seen.push({ target: st.night.see, wolf: st.roles[st.night.see] === 'wolf' });
  }
  if (victim && !saved) st.alive[victim] = false;
  st.meeting = { caller, victim: saved ? null : victim, saved };
  api.log(caller ? `${api.name(caller)} rang the alarm bell!` : 'Morning: the village gathers.');
  if (victim && !saved) api.log(`${api.name(victim)} was found dead.`, 'warn');
  else api.log(saved ? 'The wolves struck, but the Doctor saved their target!' : 'Nobody died last night.');
  if (checkWin(st, api)) return;
  st.phase = 'discuss';
  st.votes = {};
  phaseTimer(st, api, st.times.discuss, () => startVote(st, api));
}

function startVote(st, api) {
  if (st.phase !== 'discuss') return;
  st.phase = 'vote';
  phaseTimer(st, api, st.times.vote, () => endVote(st, api));
}

function endVote(st, api) {
  if (st.phase !== 'vote') return;
  const counts = {};
  Object.values(st.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((k) => counts[k] === max);
  const out = max && top.length === 1 && top[0] !== 'skip' ? top[0] : null;
  if (out) st.alive[out] = false;
  const left = wolvesAlive(st).length;
  st.eject = { out, role: out && st.confirm ? st.roles[out] : null, votes: { ...st.votes }, tie: top.length > 1, wolvesLeft: st.confirm ? left : null };
  api.log(out ? (st.confirm ? `${api.name(out)} was banished. They were ${st.roles[out] === 'wolf' ? 'a wolf' : `not a wolf (${st.roles[out]})`}.` : `${api.name(out)} was banished.`) : 'Nobody was banished.');
  st.phase = 'eject';
  phaseTimer(st, api, EJECT_MS, () => { if (!checkWin(st, api)) { st.round++; startNight(st, api); } });
}

export default {
  setup(players, opts, api) {
    const order = shuffle(players.map((p) => p.id));
    const n = order.length;
    const nw = n >= 11 ? 3 : n >= 7 ? 2 : 1;
    const specials = opts.roles === 'off' ? [] : ['seer', 'doctor'];
    const deck = shuffle([...Array(nw).fill('wolf'), ...specials, ...Array(Math.max(0, n - nw - specials.length)).fill('villager')]);
    const roles = Object.fromEntries(order.map((id, i) => [id, deck[i]]));
    const st = {
      order, roles, alive: Object.fromEntries(order.map((id) => [id, true])),
      phase: 'night', round: 1, quota: +opts.tasks || 6,
      done: Object.fromEntries(order.map((id) => [id, 0])), tasks: {},
      night: null, votes: {}, seen: [], meeting: null, eject: null,
      bells: Object.fromEntries(order.map((id) => [id, 1])), left: [],
      times: { night: (+opts.nightTime || 60) * 1000, discuss: (opts.discussTime != null && opts.discussTime !== '' ? +opts.discussTime : 30) * 1000, vote: (+opts.voteTime || 45) * 1000 },
      confirm: opts.confirm !== 'no', deadline: 0, timer: null,
    };
    startNight(st, api);
    return st;
  },

  action(st, pid, msg, api) {
    if (st.phase === 'over') fail('Game over.');
    if (msg.type === 'force') {
      if (pid !== api.host()) fail('Only the host can hurry things along.');
      if (st.phase === 'night') endNight(st, api, null);
      else if (st.phase === 'discuss') startVote(st, api);
      else if (st.phase === 'vote') endVote(st, api);
      return;
    }
    const role = st.roles[pid];
    if (msg.type === 'task') {
      if (st.phase !== 'night') fail('Chores are done at night.');
      const t = (st.tasks[pid] || []).find((x) => x.id === msg.id);
      if (!t || t.done) fail('That chore is not on your list.');
      if (t.ans != null && String(msg.answer ?? '').trim() !== t.ans) fail('Not quite. Try again!');
      t.done = true;
      if (role !== 'wolf') st.done[pid] = Math.min(st.quota, st.done[pid] + 1);
      if (checkWin(st, api)) return;
      if (nightReady(st, api)) endNight(st, api, null);
      return;
    }
    if (!st.alive[pid]) fail('You are a ghost now. You can still do chores at night.');
    const t = msg.target;
    if (msg.type === 'bell') {
      if (st.phase !== 'night') fail('You can only ring the bell at night.');
      if (!st.bells[pid]) fail('You already rang the bell this game.');
      st.bells[pid] = 0;
      endNight(st, api, pid);
      return;
    }
    if (st.phase === 'night') {
      if (!st.alive[t] && !(msg.type === 'save' && t === pid)) fail('Choose a living player.');
      if (msg.type === 'kill' && role === 'wolf') { if (st.roles[t] === 'wolf') fail('Choose a non-wolf.'); st.night.kill[pid] = t; }
      else if (msg.type === 'see' && role === 'seer') { if (t === pid) fail('Choose someone else.'); if (st.night.see) fail('You already looked tonight.'); st.night.see = t; }
      else if (msg.type === 'save' && role === 'doctor') st.night.save = t;
      else fail('You have no special action tonight. Do your chores!');
      if (nightReady(st, api)) endNight(st, api, null);
      return;
    }
    if (st.phase === 'vote') {
      if (msg.type !== 'vote' || (t !== 'skip' && !st.alive[t])) fail('Vote for a living player or skip.');
      if (st.votes[pid]) fail('You already voted.');
      st.votes[pid] = t;
      if (living(st).every((id) => st.votes[id] || !api.online(id))) endVote(st, api);
      return;
    }
    if (st.phase === 'discuss' && msg.type === 'vote') fail('Voting opens after the discussion.');
    fail('Not now.');
  },

  onLeave(st, pid, api) {
    if (st.phase === 'over') return;
    st.left.push(pid);
    if (!st.alive[pid]) { if (!checkWin(st, api) && st.phase === 'night' && nightReady(st, api)) endNight(st, api, null); return; }
    st.alive[pid] = false;
    api.log(`${api.name(pid)} fled the village. They were ${st.roles[pid] === 'wolf' ? 'a wolf' : `a ${st.roles[pid]}`}.`);
    if (checkWin(st, api)) return;
    if (st.phase === 'night' && nightReady(st, api)) endNight(st, api, null);
    if (st.phase === 'vote' && living(st).every((id) => st.votes[id])) endVote(st, api);
  },

  view(st, pid) {
    const role = st.roles[pid] || null;
    const over = st.phase === 'over';
    const dead = st.order.filter((id) => !st.alive[id]);
    const showRole = (id) => over || (st.confirm && (dead.includes(id)));
    let acted = false;
    if (st.phase === 'night' && st.night) acted = role === 'wolf' ? !!st.night.kill[pid] : role === 'seer' ? !!st.night.see : role === 'doctor' ? !!st.night.save : true;
    return {
      phase: st.phase, round: st.round, order: st.order.filter((id) => !st.left.includes(id)), alive: st.alive, role,
      deadline: st.deadline,
      wolves: role === 'wolf' || over ? st.order.filter((id) => st.roles[id] === 'wolf') : null,
      wolfVotes: role === 'wolf' && st.phase === 'night' ? st.night.kill : null,
      seen: role === 'seer' ? st.seen : null,
      myNight: st.phase !== 'night' || !st.night ? null : role === 'seer' ? st.night.see : role === 'doctor' ? st.night.save : role === 'wolf' ? st.night.kill[pid] : null,
      acted,
      tasks: (st.tasks[pid] || []).map(({ id, kind, data, done }) => ({ id, kind, data, done: !!done, name: CHORES[kind] })),
      fake: role === 'wolf',
      taskDone: taskDone(st), taskTotal: taskTotal(st), myDone: st.done[pid] ?? 0, quota: st.quota,
      bell: !!st.bells[pid],
      meeting: st.meeting,
      voted: st.phase === 'vote' ? Object.keys(st.votes) : null,
      myVote: st.votes[pid] || null,
      eject: st.phase === 'eject' || st.phase === 'night' ? st.eject : null,
      confirm: st.confirm,
      revealed: Object.fromEntries(st.order.filter(showRole).map((id) => [id, st.roles[id]])),
    };
  },
};
