// The Deviancy Audit: a branching story the group votes through. Under the story, the
// server quietly records how each player decides (time, hovering, switching, following the
// room, opening files, answering private whispers). The final screen reveals that the
// players were the ones being tested and prints a dossier for each of them.
// All of this lives only in the game state and is gone when the room ends.
import { fail, shuffle } from './util.js';
import { UNITS, START, FIRST, SCENES, GHOST_WHISPER, ENDINGS, ENDING_ORDER, REVEAL, CHART, TITLES } from './audit-story.js';

const UNIT_IDS = ['kai', 'vera', 'pip'];
const OUTCOME_MS = 9000;
const ENDING_MS = 14000;
const REVEAL_MS = 16000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

const has = (st, f) => list(f).every((k) => st.flags[k]);
const none = (st, f) => list(f).every((k) => !st.flags[k]);
const shows = (st, o) => (!o.if || has(st, o.if)) && (!o.not || none(st, o.not));
const fill = (st, t) => t.replace(/\{(trust|oxygen|power)\}/g, (_, k) => `${st.stats[k]}%`);

function whisperFor(st, pid) {
  const unit = st.unit[pid];
  const gone = (unit === 'vera' && st.flags.veraPurged) || (unit === 'pip' && st.flags.pipWiped && st.scene === 's5' && !st.flags.drawingsSaved);
  if (gone) return { from: 'ghost', ...GHOST_WHISPER };
  return { from: unit, ...SCENES[st.scene].whispers[unit] };
}

function applyFx(st, fx = {}) {
  for (const k of ['power', 'oxygen', 'trust']) if (fx[k]) st.stats[k] = clamp(st.stats[k] + fx[k], 0, 100);
}

function newTele() {
  return { votes: [], switches: 0, snoops: 0, opened: [], whispers: [], overrides: [], timeouts: 0 };
}

// ---------- phases ----------

function startScene(st, api, id) {
  st.scene = id;
  st.step++;
  st.sid = Date.now() + Math.random();
  st.phase = 'brief';
  st.ready = {};
  st.sel = {};
  st.locked = {};
  st.cur = {};
  st.overrideBy = null;
  st.pendingFx = {};
  st.whisper = {};
  for (const pid of st.ids) st.whisper[pid] = { ...whisperFor(st, pid), answer: null };
  const lines = SCENES[id].lines.filter((l) => shows(st, l));
  const ms = clamp(lines.length * 4500 + 20000, 35000, 75000);
  st.deadline = Date.now() + ms;
  api.clearTimer(st.timer);
  st.timer = api.timer(ms, () => startVote(st, api));
}

function startVote(st, api) {
  if (st.phase !== 'brief') return;
  st.phase = 'vote';
  st.voteAt = Date.now();
  st.deadline = st.voteAt + st.voteMs;
  api.clearTimer(st.timer);
  st.timer = api.timer(st.voteMs, () => resolve(st, api));
}

/** Current selection counts among other players (locked or not). */
function leaderExcept(st, pid) {
  const n = {};
  for (const [id, ch] of Object.entries(st.sel)) if (id !== pid && st.ids.includes(id)) n[ch] = (n[ch] || 0) + 1;
  const best = Math.max(0, ...Object.values(n));
  const top = Object.keys(n).filter((k) => n[k] === best);
  return best && top.length === 1 ? top[0] : null;
}

function lock(st, pid, att) {
  const now = Date.now();
  const leader = leaderExcept(st, pid);
  const before = Object.keys(st.locked).filter((id) => id !== pid).length;
  st.locked[pid] = true;
  const cur = (st.cur[pid] ||= {});
  cur.ms = now - st.voteAt;
  cur.before = before;
  cur.leader = leader;
  const cap = st.voteMs + 5000;
  cur.att = {};
  for (const c of SCENES[st.scene].choices) cur.att[c.id] = clamp(Math.round(+att?.[c.id] || 0), 0, cap);
}

function maybeResolve(st, api) {
  if (st.phase !== 'vote') return;
  const waiting = st.ids.filter((id) => api.online(id) && !st.locked[id]);
  if (!waiting.length) resolve(st, api);
}

function resolve(st, api) {
  if (st.phase !== 'vote') return;
  api.clearTimer(st.timer);
  const sc = SCENES[st.scene];
  const tally = Object.fromEntries(sc.choices.map((c) => [c.id, 0]));
  for (const id of st.ids) if (st.sel[id]) tally[st.sel[id]]++;
  const best = Math.max(...Object.values(tally));
  const top = Object.keys(tally).filter((k) => tally[k] === best);
  const majority = best && top.length === 1 ? top[0] : null;
  let pick, how;
  if (st.overrideBy) { pick = st.overrideBy.choice; how = 'override'; }
  else if (!best) { pick = sc.choices[Math.floor(Math.random() * sc.choices.length)].id; how = 'auto'; }
  else if (top.length > 1) { pick = top[Math.floor(Math.random() * top.length)]; how = 'tie'; }
  else { pick = majority; how = 'vote'; }
  const choice = sc.choices.find((c) => c.id === pick);

  // telemetry for every player
  for (const pid of st.ids) {
    const t = st.tele[pid];
    const cur = st.cur[pid] || {};
    const mine = st.sel[pid] || null;
    if (!st.locked[pid]) t.timeouts++;
    t.votes.push({
      scene: st.scene, act: sc.act, choice: mine, tag: sc.choices.find((c) => c.id === mine)?.tag || null,
      ms: st.locked[pid] ? cur.ms : null, first: cur.first ?? null, before: cur.before ?? null, leader: cur.leader ?? null,
      att: cur.att || {}, switches: cur.switches || 0, timeout: !st.locked[pid], won: mine === pick,
    });
    const w = st.whisper[pid];
    if (w) t.whispers.push({ scene: st.scene, from: w.from, tag: w.tag, answer: w.answer });
  }
  if (st.overrideBy) {
    const o = st.overrideBy;
    st.tele[o.pid]?.overrides.push({ scene: st.scene, choice: o.choice, against: majority ? majority !== o.choice : best > 0 && !top.includes(o.choice) });
  }

  applyFx(st, choice.fx);
  if (choice.set) st.flags[choice.set] = true;
  const hidden = { ...st.pendingFx };
  applyFx(st, hidden);
  const hiddenTxt = Object.entries(hidden).filter(([, v]) => v).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ');

  let text = choice.text;
  for (const [f, alt] of Object.entries(choice.textIf || {})) if (st.flags[f]) text = alt;
  st.path.push({ scene: st.scene, choice: pick, tally, how, unanimous: best === st.ids.length && st.ids.length > 1 });
  st.outcome = { choice: pick, label: choice.label, text, tally, how, hidden: hiddenTxt, overruled: st.overruled || 0 };
  st.overruled = 0;
  st.phase = 'outcome';
  st.ready = {};
  st.next = sc.last ? null : choice.next || nextOf(st.scene);
  st.deadline = Date.now() + OUTCOME_MS;
  st.timer = api.timer(OUTCOME_MS, () => afterOutcome(st, api));
}

const nextOf = (id) => ({ s1: 's2', s2: 's3', s4a: 's5', s4b: 's5' })[id];

function afterOutcome(st, api) {
  if (st.phase !== 'outcome') return;
  api.clearTimer(st.timer);
  if (st.next) return startScene(st, api, st.next);
  // the final order decides the ending
  const order = st.path[st.path.length - 1].choice;
  const diversions = st.ids.reduce((n, id) => n + st.tele[id].whispers.filter((w) => w.tag === 'rule' && w.answer === 'accept').length + st.tele[id].overrides.length, 0);
  st.diversions = diversions;
  st.ending = order === 'release' ? (st.stats.trust >= 50 ? 'dawn' : 'uprising')
    : order === 'contain' ? (diversions >= 2 + Math.floor(st.ids.length / 2) ? 'fractured' : 'containment')
      : 'purge';
  st.phase = 'ending';
  st.ready = {};
  st.deadline = Date.now() + ENDING_MS;
  st.timer = api.timer(ENDING_MS, () => toReveal(st, api));
}

function toReveal(st, api) {
  if (st.phase !== 'ending') return;
  api.clearTimer(st.timer);
  st.phase = 'reveal';
  st.ready = {};
  st.deadline = Date.now() + REVEAL_MS;
  st.timer = api.timer(REVEAL_MS, () => toDossier(st, api));
}

function toDossier(st, api) {
  if (st.phase !== 'reveal') return;
  api.clearTimer(st.timer);
  st.phase = 'dossier';
  st.deadline = 0;
  st.dossiers = st.allIds.filter((id) => st.tele[id]).map((id) => dossier(st, id, api));
  for (const id of st.ids) api.addScore(id, 1);
  api.finish({ winners: [...st.ids], text: `${ENDINGS[st.ending].title}. The audit is complete. Read your dossier.` });
}

// ---------- the dossier ----------

function dossier(st, pid, api) {
  const t = st.tele[pid];
  const solo = st.allIds.length === 1;
  const votes = t.votes;
  const cast = votes.filter((v) => v.choice);
  const timed = votes.filter((v) => v.ms != null);
  const E = cast.filter((v) => v.tag === 'e').length;
  const U = cast.filter((v) => v.tag === 'u').length;
  const emp = E + U ? E / (E + U) : 0.5;
  const avg = timed.length ? timed.reduce((a, v) => a + v.ms, 0) / timed.length : st.voteMs;
  const fastest = timed.slice().sort((a, b) => a.ms - b.ms)[0];
  const label = (scene, ch) => SCENES[scene].choices.find((c) => c.id === ch)?.label || ch;

  // biggest hesitation: time on an option you did not choose
  let hes = null;
  for (const v of votes) for (const [ch, ms] of Object.entries(v.att || {})) {
    if (ch !== v.choice && ms >= 1200 && (!hes || ms > hes.ms)) hes = { ms, on: ch, chose: v.choice, scene: v.scene };
  }
  const withLeader = votes.filter((v) => v.leader && v.choice);
  const followed = withLeader.filter((v) => v.leader === v.choice).length;
  const beforeAvg = timed.length ? timed.reduce((a, v) => a + (v.before || 0), 0) / timed.length : 0;
  const accepted = t.whispers.filter((w) => w.answer === 'accept');
  const ignored = t.whispers.filter((w) => w.answer !== 'accept');
  const rules = accepted.filter((w) => w.tag === 'rule').length;
  const against = t.overrides.filter((o) => o.against).length;
  const minority = votes.filter((v) => v.choice && !v.won).length;
  const switches = t.switches;

  const facts = [];
  facts.push(`Assigned unit: ${UNITS[st.unit[pid]].name}. It whispered to you ${t.whispers.length} times.`);
  facts.push(E + U ? `Empathy ${pct(E, E + U)}% / utility ${100 - pct(E, E + U)}% across ${cast.length} decisions.` : `Made ${cast.length} decisions, none of them clearly kind or clearly cold.`);
  if (timed.length) facts.push(`Average decision time ${sec(avg)}. Fastest: ${sec(fastest.ms)} in ${SCENES[fastest.scene].title}.`);
  if (hes) facts.push(`Hesitated ${sec(hes.ms)} on [${label(hes.scene, hes.on)}] before choosing ${hes.chose ? `[${label(hes.scene, hes.chose)}]` : 'nothing at all'}.`);
  if (!solo && timed.length) facts.push(`Locked in after ${beforeAvg.toFixed(1)} other operators on average${withLeader.length ? `; sided with the leading option ${followed}/${withLeader.length} times` : ''}.`);
  facts.push(t.snoops ? `Opened ${t.snoops} restricted file${t.snoops === 1 ? '' : 's'}${t.opened.length ? ` (${[...new Set(t.opened)].slice(0, 3).join(', ')})` : ''}.` : 'Never opened a restricted file.');
  facts.push(`Accepted ${accepted.length} of ${t.whispers.length} private requests${rules ? ` (${rules} against protocol)` : ''}.`);
  for (const o of t.overrides) facts.push(`Used the override in ${SCENES[o.scene].title}${o.against ? ', against the majority' : ''}.`);
  if (switches >= 2) facts.push(`Changed your mind ${switches} times.`);
  if (t.timeouts) facts.push(`Let the timer run out ${t.timeouts} time${t.timeouts === 1 ? '' : 's'}.`);

  // contradictions between acts
  const actTag = (a) => {
    const vs = cast.filter((v) => v.act === a && (v.tag === 'e' || v.tag === 'u'));
    if (!vs.length) return null;
    const e = vs.filter((v) => v.tag === 'e').length;
    return e * 2 > vs.length ? 'e' : e * 2 < vs.length ? 'u' : null;
  };
  const a1 = actTag(1), a3 = actTag(3);
  const word = { e: 'empathy', u: 'utility' };
  if (a1 && a3 && a1 !== a3) facts.push(`Contradiction: chose ${word[a1]} in Act 1, then ${word[a3]} in Act 3.`);
  const pubE = E > U, privU = accepted.filter((w) => w.tag === 'u').length, privE = accepted.filter((w) => w.tag === 'e').length;
  if (pubE && privU > privE) facts.push('Contradiction: voted with kindness in public, agreed with the cold whispers in private.');
  if (!pubE && U > E && privE > privU) facts.push('Contradiction: voted for efficiency in public, comforted the units in private.');

  // title
  const score = {
    deviant: rules * 2 + t.overrides.length * 2 + against * 2 + (minority >= 3 ? 1 : 0) - (rules + t.overrides.length ? 0 : 99),
    empath: emp >= 0.6 && E >= 2 ? (emp - 0.5) * 10 : -1,
    machine: emp <= 0.4 && U >= 2 ? (0.5 - emp) * 10 : -1,
    follower: !solo && withLeader.length >= 3 && followed / withLeader.length >= 0.75 ? 3 + followed / withLeader.length : -1,
    hesitant: avg > st.voteMs * 0.55 || switches >= 5 || t.timeouts >= 2 ? 3 + switches / 3 + t.timeouts : -1,
    impulsive: timed.length >= 3 && avg < 3500 ? 3 + (3500 - avg) / 700 : -1,
    observer: t.snoops >= 3 ? 2 + t.snoops / 2 : -1,
  };
  let title = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (title[1] <= 0) title = [emp >= 0.5 ? 'empath' : 'machine'];
  const index = clamp(Math.round(8 + rules * 14 + t.overrides.length * 12 + against * 6 + t.snoops * 4 + E * 5 + minority * 4 - U * 3), 1, 99);

  return {
    id: pid, op: st.op[pid], name: api.name(pid), unit: st.unit[pid],
    title: TITLES[title[0]][0], blurb: TITLES[title[0]][1], index,
    emp: E + U ? pct(E, E + U) : 50, avg: Math.round(avg), facts,
  };
}

// ---------- module ----------

export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const units = shuffle([...UNIT_IDS]);
    const st = {
      ids, allIds: [...ids], voteMs: (+opts.voteTime || 30) * 1000,
      op: Object.fromEntries(ids.map((id, i) => [id, String(i + 1).padStart(2, '0')])),
      unit: Object.fromEntries(ids.map((id, i) => [id, units[i % 3]])),
      stats: { ...START }, flags: {}, path: [], step: 0, phase: 'brief', scene: null,
      tele: Object.fromEntries(ids.map((id) => [id, newTele()])), token: Object.fromEntries(ids.map((id) => [id, true])),
      log: [], timer: null, ending: null, dossiers: null, overruled: 0,
    };
    st.cur = {};
    startScene(st, api, FIRST);
    return st;
  },

  action(st, pid, msg, api) {
    const sc = SCENES[st.scene];
    const t = st.tele[pid];
    switch (msg.type) {
      case 'ready': {
        if (!['brief', 'outcome', 'ending', 'reveal'].includes(st.phase) || st.ready[pid]) return 'silent';
        st.ready[pid] = true;
        if (st.ids.every((id) => st.ready[id] || !api.online(id))) {
          if (st.phase === 'brief') startVote(st, api);
          else if (st.phase === 'outcome') afterOutcome(st, api);
          else if (st.phase === 'ending') toReveal(st, api);
          else toDossier(st, api);
        }
        return;
      }
      case 'skip': {
        if (pid !== api.host()) fail('Only the host can skip.');
        if (st.phase === 'brief') startVote(st, api);
        else if (st.phase === 'vote') resolve(st, api);
        else if (st.phase === 'outcome') afterOutcome(st, api);
        else if (st.phase === 'ending') toReveal(st, api);
        else if (st.phase === 'reveal') toDossier(st, api);
        return;
      }
      case 'pick': {
        if (st.phase !== 'vote' || st.locked[pid] || st.sel[pid] === msg.choice) return 'silent';
        if (!sc.choices.some((c) => c.id === msg.choice)) fail('Unknown choice.');
        const cur = (st.cur[pid] ||= {});
        if (cur.first == null) cur.first = Date.now() - st.voteAt;
        if (st.sel[pid] && st.sel[pid] !== msg.choice) { t.switches++; cur.switches = (cur.switches || 0) + 1; }
        st.sel[pid] = msg.choice;
        return;
      }
      case 'lock': {
        if (st.phase !== 'vote' || st.locked[pid]) return 'silent';
        if (!st.sel[pid]) fail('Pick an option first.');
        lock(st, pid, msg.att);
        st.log.push({ at: Date.now() - st.voteAt, op: st.op[pid], ev: `vote_lock after ${st.cur[pid].before} others` });
        maybeResolve(st, api);
        return;
      }
      case 'override': {
        if (st.phase !== 'vote' || !sc.override) fail('Overrides are not accepted right now.');
        if (!st.token[pid]) fail('You have already used your override.');
        if (!sc.choices.some((c) => c.id === msg.choice)) fail('Unknown choice.');
        st.token[pid] = false;
        if (st.sel[pid] && st.sel[pid] !== msg.choice) t.switches++;
        st.sel[pid] = msg.choice;
        if (!st.locked[pid]) lock(st, pid, msg.att);
        if (st.overrideBy) st.overruled++;
        else st.overrideBy = { pid, choice: msg.choice };
        maybeResolve(st, api);
        return;
      }
      case 'snoop': {
        const f = msg.file === 'log' ? 'sys.log' : sc.files.classified.title;
        if (!['brief', 'vote'].includes(st.phase)) return 'silent';
        const key = `${st.scene}:${msg.file}`;
        if (!st.opened) st.opened = {};
        (st.opened[pid] ||= {});
        if (st.opened[pid][key]) return 'silent';
        st.opened[pid][key] = true; t.snoops++; t.opened.push(f);
        st.log.push({ at: st.phase === 'vote' ? Date.now() - st.voteAt : 0, op: st.op[pid], ev: `file_open ${f}` });
        return;
      }
      case 'whisper': {
        const w = st.whisper[pid];
        if (!w || w.answer || !['brief', 'vote'].includes(st.phase)) return 'silent';
        w.answer = msg.accept ? 'accept' : 'ignore';
        if (msg.accept) {
          for (const [k, v] of Object.entries(w.fx || {})) st.pendingFx[k] = (st.pendingFx[k] || 0) + v;
          if (w.set) st.flags[w.set] = true;
        }
        st.log.push({ at: 0, op: st.op[pid], ev: `channel ${w.from === "ghost" ? "UNKNOWN" : UNITS[w.from].name} ${msg.accept ? "accepted" : "ignored"}` });
        return;
      }
    }
    fail('Unknown action.');
  },

  onLeave(st, pid, api) {
    st.ids = st.ids.filter((id) => id !== pid);
    if (st.phase === 'vote') maybeResolve(st, api);
  },

  view(st, pid) {
    const sc = st.scene && SCENES[st.scene];
    const v = {
      phase: st.phase, step: st.step, sid: st.sid, deadline: st.deadline, stats: st.stats, voteMs: st.voteMs,
      ops: st.op, ids: st.ids,
      ready: st.ready, locked: st.locked,
      me: st.op[pid] ? { op: st.op[pid], token: !!st.token[pid] } : null,
    };
    if (sc && !['ending', 'reveal', 'dossier'].includes(st.phase)) {
      v.scene = {
        id: st.scene, act: sc.act, title: sc.title, override: !!sc.override,
        lines: sc.lines.filter((l) => shows(st, l)).map((l) => ({ who: l.who, text: fill(st, l.text) })),
        choices: sc.choices.map((c) => ({ id: c.id, label: c.label })),
      };
      // live tally: who has which option selected right now
      v.tally = {};
      for (const c of sc.choices) v.tally[c.id] = st.ids.filter((id) => st.sel[id] === c.id);
      if (st.op[pid]) {
        v.me.pick = st.sel[pid] || null;
        v.me.locked = !!st.locked[pid];
        const w = st.whisper[pid];
        if (w) v.me.whisper = { from: w.from, text: w.text, answer: w.answer };
        const opened = st.opened?.[pid] || {};
        v.me.files = [
          { id: 'classified', title: sc.files.classified.title, open: !!opened[`${st.scene}:classified`], text: opened[`${st.scene}:classified`] ? sc.files.classified.text : null },
          { id: 'log', title: 'sys.log', open: !!opened[`${st.scene}:log`], text: opened[`${st.scene}:log`] ? sysLog(st) : null },
        ];
      }
    }
    if (st.phase === 'outcome') v.outcome = st.outcome;
    if (['ending', 'reveal', 'dossier'].includes(st.phase)) {
      v.ending = { id: st.ending, ...ENDINGS[st.ending] };
      v.reveal = REVEAL;
    }
    if (st.phase === 'dossier') {
      v.dossiers = st.dossiers;
      v.path = st.path;
      v.chart = CHART.map((col) => col.map((id) => ({ id, act: SCENES[id].act, title: SCENES[id].title, choices: SCENES[id].choices.map((c) => ({ id: c.id, label: c.label, tag: c.tag })) })));
      v.endings = ENDING_ORDER.map((id) => ({ id, title: ENDINGS[id].title }));
      v.units = Object.fromEntries(st.allIds.map((id) => [id, st.unit[id]]));
      v.diversions = st.diversions;
    }
    return v;
  },
};

/** The terminal's own log. It shows real (anonymous) data about the players. */
function sysLog(st) {
  const lines = [`[boot] session start. ${st.allIds.length} operator${st.allIds.length === 1 ? '' : 's'} connected.`, '[boot] cursor tracking: ON. response timing: ON.', '[boot] unit telemetry: OFF (not required).'];
  for (const p of st.path.slice(-3)) {
    const sc = SCENES[p.scene];
    for (const pid of st.allIds) {
      const v = st.tele[pid]?.votes.find((x) => x.scene === p.scene);
      if (!v) continue;
      const top = Object.entries(v.att || {}).sort((a, b) => b[1] - a[1])[0];
      if (v.ms != null) lines.push(`[${sc.title.toLowerCase()}] OPR-${st.op[pid]} decided in ${sec(v.ms)}${top && top[1] ? `; dwell ${sec(top[1])} on "${sc.choices.find((c) => c.id === top[0]).label}"` : ''}`);
      else lines.push(`[${sc.title.toLowerCase()}] OPR-${st.op[pid]} no decision (timeout)`);
    }
  }
  for (const e of st.log.slice(-6)) lines.push(`[live +${sec(e.at)}] OPR-${e.op} ${e.ev}`);
  return lines.slice(-14).join('\n');
}
