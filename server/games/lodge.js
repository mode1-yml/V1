// The Lodge: co-op 3D horror. A blind thing lives in the walls of a snowed-in ski lodge and
// hunts by sound. Find the fuse, the fuel and the keys, start the snowmobile and get out.
// The server runs the monster and the rules; each client sends its own position ~12x a second.
import { fail, shuffle } from './util.js';
import * as M from '../../shared/lodge-map.js';

const TICK = 0.1;                    // seconds per server tick
const GRACE = 18;                    // quiet seconds before it wakes
const DAWN = 15 * 60;                // after this, the night wins
const ESCAPE = 25;                   // seconds from engine start to leaving
const MAX_AMMO = 6;
const RESPAWN = 6;                  // seconds after being caught
const SAFE = 4;                     // seconds it ignores you after you wake up
const SPEED = { wander: 1.7, hunt: 3.1, chase: 4.45, rage: 5.1, search: 1.2 };
const R2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const cellOf = (o) => ({ l: o.l, cx: M.toCell(o.x), cz: M.toCell(o.z) });
const STATE_CODE = { sleep: 0, wander: 1, hunt: 2, chase: 3, search: 4, walls: 5, stun: 6, eat: 7 };

// plain floor anywhere in the house: not stairs, not the locked garage
const LOOSE = M.FLOOR.filter((f) => '.ciPv'.includes(M.cell(f.l, f.cx, f.cz)) && !M.rampAt(f.l, f.cx, f.cz) && !M.holeAt(f.l, f.cx, f.cz) && !M.inGarage(f.l, M.center(f.cx), M.center(f.cz)));
const GUNS = 4, AMMO_BOXES = 4;

/** Random floor cells, spread out: no two closer than `gap` cells on the same floor. */
function scatter(n, gap, taken = []) {
  const out = [];
  for (const f of shuffle([...LOOSE])) {
    if (out.length >= n) break;
    if ([...out, ...taken].some((o) => o.l === f.l && Math.abs(o.cx - f.cx) + Math.abs(o.cz - f.cz) < gap)) continue;
    out.push(f);
  }
  return out;
}

function spawnItems(st) {
  // the three parts sit at the marked item spots; guns and bullets lie on the floor anywhere
  const spots = shuffle([...M.SPOTS.items]).slice(0, 3);
  const loose = scatter(GUNS + AMMO_BOXES, 5, spots);
  const kinds = ['fuse', 'gas', 'keys', ...Array(GUNS).fill('gun'), ...Array(AMMO_BOXES).fill('ammo')];
  const at = [...spots, ...loose];
  st.items = kinds.map((kind, i) => {
    const s = at[i % at.length];
    return { id: `i${i}`, kind, l: s.l, x: M.center(s.cx) + (Math.random() - 0.5) * 0.8, z: M.center(s.cz) + (Math.random() - 0.5) * 0.8, n: kind === 'gun' ? 2 : kind === 'ammo' ? 1 + Math.floor(Math.random() * 2) : 0 };
  });
}

/** Where a caught player comes back: a quiet spot far from the monster. */
function respawnSpot(st) {
  const m = st.mon;
  let best = null, bestD = -1;
  for (const f of scatter(40, 0)) {
    const d = Math.hypot(M.center(f.cx) - m.x, M.center(f.cz) - m.z) + Math.abs(f.l - m.l) * 14;
    if (d > bestD) { bestD = d; best = f; }
  }
  return best || M.SPOTS.spawn[0];
}

function ev(st, api, e, data = {}) { api.relay('lodge', { e, ...data }); }
function noise(st, l, x, z, r, pid = null, kind = '') { st.noises.push({ l, x, z, r, pid, kind }); }
const live = (st) => st.ids.filter((id) => st.p[id].alive && !st.p[id].escaped);

/* ---------- monster ---------- */

function goTo(st, target) {
  const m = st.mon;
  const p = M.path(cellOf(m), target, st.power);
  m.path = p ? p.slice(1).map((k) => { const u = M.unkey(k); return { l: u.l, x: M.center(u.cx), z: M.center(u.cz) }; }) : [];
  return !!p;
}

function setState(st, s, extra = {}) {
  const m = st.mon;
  m.state = s;
  m.since = st.time;
  Object.assign(m, extra);
}

function randomTarget(st) {
  const alive = live(st).filter((id) => !st.p[id].hidden);
  let pool = M.FLOOR;
  if (alive.length && Math.random() < 0.65) {
    // drift toward where the people are (the house "knows")
    const p = st.p[alive[Math.floor(Math.random() * alive.length)]];
    const near = M.FLOOR.filter((f) => f.l === p.l && Math.abs(f.cx - M.toCell(p.x)) + Math.abs(f.cz - M.toCell(p.z)) < 10);
    if (near.length) pool = near;
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function enterWalls(st, api, toward) {
  const m = st.mon;
  const here = M.SPOTS.vents.find((v) => v.l === m.l && Math.hypot(M.center(v.cx) - m.x, M.center(v.cz) - m.z) < 2);
  if (!here) return false;
  let others = M.SPOTS.vents.filter((v) => v !== here);
  if (toward) others.sort((a, b) => (Math.abs(a.l - toward.l) * 30 + Math.hypot(M.center(a.cx) - toward.x, M.center(a.cz) - toward.z)) - (Math.abs(b.l - toward.l) * 30 + Math.hypot(M.center(b.cx) - toward.x, M.center(b.cz) - toward.z)));
  else others = shuffle(others);
  const to = others[0];
  const d = Math.hypot(M.center(to.cx) - m.x, M.center(to.cz) - m.z) + Math.abs(to.l - m.l) * 6;
  setState(st, 'walls', { from: { l: m.l, x: m.x, z: m.z }, to, until: st.time + Math.max(4, d / 5.5), knockAt: st.time + 0.8 });
  ev(st, api, 'vent', { l: m.l, x: R2(m.x), z: R2(m.z), out: false });
  return true;
}

function hear(st) {
  const m = st.mon;
  let best = null;
  for (const n of st.noises) {
    const dl = Math.abs(n.l - m.l);
    const d = Math.hypot(n.x - m.x, n.z - m.z) + dl * 7;
    const r = n.r * (dl ? 0.6 : 1);
    if (d <= r && (!best || r - d > best.score)) best = { ...n, d, score: r - d };
  }
  return best;
}

function chase(st, api, pid) {
  const m = st.mon;
  if (m.state !== 'chase' || m.pid !== pid) ev(st, api, 'spotted', { pid });
  setState(st, 'chase', { pid, lostAt: null, replan: 0 });
}

function monsterTick(st, api) {
  const m = st.mon;
  const t = st.time;
  const mul = st.speedMul * (t < m.rageUntil ? 1.15 : 1);

  if (m.state === 'sleep') {
    if (t >= GRACE) { setState(st, 'wander'); m.path = []; ev(st, api, 'wake', { l: m.l, x: R2(m.x), z: R2(m.z) }); }
    return;
  }
  if (m.state === 'stun') {
    if (t >= m.until) {
      m.rageUntil = t + 9;
      const shooter = st.p[m.by];
      if (shooter?.alive && !shooter.hidden) chase(st, api, m.by);
      else { setState(st, 'hunt', { target: m.shotFrom }); goTo(st, cellOf(m.shotFrom)); }
    }
    return;
  }
  if (m.state === 'eat') { if (t >= m.until) { setState(st, 'wander'); m.path = []; } return; }
  if (m.state === 'walls') {
    if (t >= m.knockAt) {
      const k = Math.min(1, (t - m.since) / (m.until - m.since));
      const tx = M.center(m.to.cx), tz = M.center(m.to.cz);
      ev(st, api, 'knock', { l: k < 0.5 ? m.from.l : m.to.l, x: R2(m.from.x + (tx - m.from.x) * k), z: R2(m.from.z + (tz - m.from.z) * k) });
      m.knockAt = t + 0.9 + Math.random() * 0.9;
    }
    if (t >= m.until) {
      m.l = m.to.l; m.x = M.center(m.to.cx); m.z = M.center(m.to.cz);
      ev(st, api, 'vent', { l: m.l, x: R2(m.x), z: R2(m.z), out: true });
      if (m.after) { setState(st, 'hunt', { target: m.after }); goTo(st, cellOf(m.after)); m.after = null; }
      else { setState(st, 'wander'); m.path = []; }
    }
    return;
  }

  // ---- senses ----
  const heard = hear(st);
  const alive = live(st);
  for (const id of alive) {
    const p = st.p[id];
    if (p.hidden || p.l !== m.l || st.time < (p.safeUntil || 0)) continue;
    const d = dist(p, m);
    if (d < 2.6 && m.state !== 'chase') { chase(st, api, id); break; }
    // it can feel a light shone on it
    if (p.fl && d < 13 && d > 0.5 && M.sight(m.l, p.x, p.z, m.x, m.z)) {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const dot = ((m.x - p.x) * fx + (m.z - p.z) * fz) / d;
      if (dot > 0.95 && (m.state !== 'chase' || m.pid !== id) && Math.random() < 0.35) { chase(st, api, id); break; }
    }
  }
  if (heard && m.state !== 'chase') {
    const who = heard.pid && st.p[heard.pid];
    if (who && who.alive && !who.hidden && heard.d < 9 && who.l === m.l) chase(st, api, heard.pid);
    else if (!m.target || heard.score > 1 || m.state !== 'hunt') {
      const far = heard.d > 22;
      setState(st, 'hunt', { target: { l: heard.l, x: heard.x, z: heard.z } });
      if (far && Math.random() < 0.6 && enterWalls(st, api, { l: heard.l, x: heard.x, z: heard.z })) { m.after = { l: heard.l, x: heard.x, z: heard.z }; return; }
      goTo(st, cellOf(m.target));
      if (heard.kind !== 'step') ev(st, api, 'growl', { l: m.l, x: R2(m.x), z: R2(m.z) });
    }
  }
  if (m.state === 'chase' && heard && heard.pid === m.pid) m.lostAt = null;

  // ---- decide ----
  let speed = SPEED.wander;
  if (m.state === 'chase') {
    const p = st.p[m.pid];
    if (!p || !p.alive || p.escaped || st.time < (p.safeUntil || 0)) { setState(st, 'wander'); m.path = []; }
    else if (p.hidden) {
      const spot = M.SPOTS.hides.find((h) => h.id === p.hidden);
      if (dist(p, m) < 10 || st.p[m.pid].sawHide) {
        setState(st, 'search', { spot, until: t + 5.5, checking: true });
        goTo(st, { l: spot.l, cx: spot.cx + spot.fx, cz: spot.cz + spot.fz });
      } else { setState(st, 'hunt', { target: { l: p.l, x: p.x, z: p.z } }); goTo(st, cellOf(p)); }
    } else {
      const d = dist(p, m);
      const quiet = p.noise < 3 && d > 6.5;
      if (quiet) { m.lostAt ??= t; } else m.lostAt = null;
      if (m.lostAt != null && t - m.lostAt > 2.6) {
        setState(st, 'hunt', { target: { l: p.l, x: p.x, z: p.z } }); goTo(st, cellOf(p));
      } else {
        speed = t < m.rageUntil ? SPEED.rage : SPEED.chase;
        if (t >= (m.replan || 0)) { goTo(st, cellOf(p)); m.replan = t + 0.35; }
        if (p.l === m.l && M.toCell(p.x) === M.toCell(m.x) && M.toCell(p.z) === M.toCell(m.z)) m.path = [{ l: p.l, x: p.x, z: p.z }];
        else if (m.path.length) m.path[m.path.length - 1] = { l: p.l, x: p.x, z: p.z };
      }
    }
  } else if (m.state === 'hunt') {
    speed = t < m.rageUntil ? SPEED.rage : SPEED.hunt;
    if (!m.path.length) setState(st, 'search', { until: t + 3 + Math.random() * 3, spot: null });
  } else if (m.state === 'search') {
    speed = SPEED.search;
    if (t >= m.until) { setState(st, 'wander'); m.path = []; }
  } else if (m.state === 'wander') {
    if (!m.path.length) {
      if (m.ventNext) { m.ventNext = false; if (enterWalls(st, api, null)) return; }
      const vents = M.SPOTS.vents.filter((v) => v.l === m.l);
      if (vents.length && Math.random() < 0.35) {
        const v = vents.sort((a, b) => Math.hypot(M.center(a.cx) - m.x, M.center(a.cz) - m.z) - Math.hypot(M.center(b.cx) - m.x, M.center(b.cz) - m.z))[0];
        m.ventNext = goTo(st, v);
      } else goTo(st, randomTarget(st));
    }
  }

  // ---- move along the path ----
  let step = speed * mul * TICK;
  while (step > 0 && m.path.length) {
    const w = m.path[0];
    const dx = w.x - m.x, dz = w.z - m.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.01) m.yaw = Math.atan2(-dx, -dz);
    if (d <= step) { m.x = w.x; m.z = w.z; m.l = w.l; step -= d; m.path.shift(); }
    else { m.x += (dx / d) * step; m.z += (dz / d) * step; step = 0; }
    m.l = M.resolveLevel(m.l, m.x, m.z);
  }
  m.y = M.floorY(m.l, m.x, m.z);
}

/* ---------- catching ---------- */

function kill(st, api, id, how) {
  const p = st.p[id];
  // a hidden player is pulled out in front of the hiding spot
  if (p.hidden) { const h = M.SPOTS.hides.find((x) => x.id === p.hidden); if (h) { p.x = M.center(h.cx + h.fx); p.z = M.center(h.cz + h.fz); p.l = h.l; } }
  p.alive = false;
  p.hidden = null;
  p.breathOn = false;
  p.deaths = (p.deaths || 0) + 1;
  p.backAt = st.time + RESPAWN;
  // what you carried stays where you fell; you keep your revolver
  if (p.item) { st.items.push({ id: `d${st.time}${id}`, kind: p.item, l: p.l, x: p.x, z: p.z, n: 0 }); p.item = null; }
  ev(st, api, 'caught', { pid: id, how, x: R2(p.x), y: R2(p.y), z: R2(p.z), l: p.l, back: RESPAWN });
  api.log(`${api.name(id)} was taken. They will wake up somewhere else.`, 'warn');
  const m = st.mon;
  setState(st, 'eat', { until: st.time + 3.5, pid: null });
  m.path = [];
  st.dirty = true;
}

function catches(st, api) {
  const m = st.mon;
  if (['sleep', 'stun', 'walls', 'eat'].includes(m.state)) return;
  for (const id of live(st)) {
    const p = st.p[id];
    if (p.hidden) {
      const spot = M.SPOTS.hides.find((h) => h.id === p.hidden);
      const near = spot.l === m.l && Math.hypot(M.center(spot.cx) - m.x, M.center(spot.cz) - m.z) < 2.6;
      const exposed = near && (!p.breathOn || p.breath <= 0);
      if (exposed) {
        p.exposed = (p.exposed || 0) + TICK;
        if (p.exposed > (m.state === 'search' && m.spot?.id === p.hidden ? 0.35 : 0.8)) return kill(st, api, id, 'found');
      } else p.exposed = 0;
      continue;
    }
    if (st.time < (p.safeUntil || 0)) continue;
    if (p.l === m.l && Math.abs(p.y - m.y) < 1.6 && dist(p, m) < 1.15) return kill(st, api, id, 'caught');
  }
}

/* ---------- game loop ---------- */

function tick(st, api) {
  if (st.phase === 'end') return 'silent';
  st.time += TICK;
  const t = st.time;

  // caught players wake up again somewhere quiet
  for (const id of st.ids) {
    const p = st.p[id];
    if (p.alive || p.escaped || !p.backAt || t < p.backAt) continue;
    const f = respawnSpot(st);
    p.alive = true; p.backAt = 0; p.safeUntil = t + SAFE;
    p.l = f.l; p.x = M.center(f.cx); p.z = M.center(f.cz); p.y = M.floorY(p.l, p.x, p.z); p.at = 0; p.speed = 0; p.breath = 1;
    api.send([id], 'lodge', { e: 'respawn', l: p.l, x: R2(p.x), z: R2(p.z), yaw: Math.random() * Math.PI * 2 });
    st.dirty = true;
  }

  // player noise and breath
  for (const id of live(st)) {
    const p = st.p[id];
    if (p.hidden) {
      if (p.breathOn) {
        p.breath = Math.max(0, p.breath - TICK / 7);
        if (p.breath <= 0) { p.breathOn = false; p.gaspUntil = t + 2; noise(st, p.l, p.x, p.z, 7, id, 'gasp'); ev(st, api, 'gasp', { pid: id }); }
      } else p.breath = Math.min(1, p.breath + TICK / 5);
      p.noise = 0;
      continue;
    }
    p.breath = Math.min(1, p.breath + TICK / 5);
    const sp = p.speed || 0;
    let r = 0;
    if (p.mv === 'run' || sp > 3.7) r = 15;
    else if (p.mv === 'walk' || sp > 1.9) r = M.isCreaky(p.l, p.x, p.z) ? 11 : 4.5;
    else if (p.mv === 'crouch' && M.isCreaky(p.l, p.x, p.z) && sp > 0.4) r = 4;
    if (p.talk) r = Math.max(r, 9);
    if (t < (p.safeUntil || 0)) r = 0;
    p.noise = r;
    if (r) noise(st, p.l, p.x, p.z, r, id, 'step');
  }

  if (st.phase === 'escape' && t >= st.engineNext) { noise(st, 1, M.center(M.SPOTS.sled.cx), M.center(M.SPOTS.sled.cz), 60, null, 'engine'); st.engineNext = t + 1; }

  monsterTick(st, api);
  catches(st, api);
  st.noises = [];

  // end conditions
  if (st.phase !== 'end') {
    if (!st.ids.length) finish(st, api);
    else if (st.phase === 'escape' && t >= st.escapeAt) finish(st, api);
    else if (t >= DAWN) finish(st, api, 'dawn');
  }

  // positions for everyone, every tick
  const m = st.mon;
  const pos = {};
  for (const id of st.ids) {
    const p = st.p[id];
    pos[id] = [R2(p.x), R2(p.y), R2(p.z), R2(p.yaw), R2(p.pitch), p.l, p.fl ? 1 : 0, p.mvc || 0, p.hidden ? 1 : 0, R2(p.breath), p.alive ? 1 : 0];
  }
  api.relay('lodge:t', { t: R2(t), m: [R2(m.x), R2(m.y), R2(m.z), R2(m.yaw), STATE_CODE[m.state], m.l], p: pos });

  if (st.phase !== 'end') st.loop = api.timer(100, () => tick(st, api));
  if (st.dirty) { st.dirty = false; return undefined; }
  return 'silent';
}

function finish(st, api, why) {
  st.phase = 'end';
  const escaped = [];
  if (st.escapeAt && st.time >= st.escapeAt) {
    for (const id of live(st)) { const p = st.p[id]; if (!p.hidden && M.inGarage(p.l, p.x, p.z)) { p.escaped = true; escaped.push(id); } }
    for (const id of st.ids) if (st.p[id].deaths) api.log(`${api.name(id)} was taken ${st.p[id].deaths} time${st.p[id].deaths === 1 ? '' : 's'}.`);
  }
  for (const id of escaped) api.addScore(id, 3);
  st.result = escaped.length ? 'escape' : why === 'dawn' ? 'dawn' : 'dead';
  ev(st, api, 'end', { result: st.result, escaped });
  const text = escaped.length
    ? `${escaped.map(api.name).join(', ')} escaped the lodge on the snowmobile.${escaped.length < st.ids.length ? ' The rest stayed behind. Forever.' : ''}`
    : why === 'dawn' ? 'Dawn came. Nobody made it out. The lodge keeps its guests.' : 'Nobody escaped. The lodge is quiet again.';
  api.finish({ winners: escaped, text });
  st.dirty = true;
}

/* ---------- module ---------- */

export default {
  setup(players, opts, api) {
    const ids = players.map((p) => p.id);
    const sp = M.SPOTS.spawn[0];
    const st = {
      ids, gid: Math.random().toString(36).slice(2), time: 0, phase: 'play', noises: [], dirty: false,
      power: false, gas: false, keys: false, escapeAt: 0, engineNext: 0, result: null,
      speedMul: 1, done: 0,
      p: {}, items: [],
      mon: { l: M.SPOTS.monster.l, x: M.center(M.SPOTS.monster.cx), z: M.center(M.SPOTS.monster.cz), y: 0, yaw: 0, state: 'sleep', since: 0, path: [], rageUntil: 0 },
    };
    ids.forEach((id, i) => {
      const a = (i / ids.length) * Math.PI * 2;
      st.p[id] = { l: sp.l, x: M.center(sp.cx) + Math.cos(a) * 0.9, z: M.center(sp.cz) + Math.sin(a) * 0.9, y: sp.l * M.LH, yaw: 0, pitch: 0, mv: 'idle', mvc: 0, fl: false, talk: false, alive: true, escaped: false, hidden: null, breath: 1, breathOn: false, item: null, gun: false, ammo: 0, noise: 0, speed: 0, at: 0 };
    });
    spawnItems(st);
    st.loop = api.timer(100, () => tick(st, api));
    return st;
  },

  action(st, pid, msg, api) {
    const p = st.p[pid];
    if (!p) fail('You are not in this game.');
    if (st.phase === 'end') return 'silent';
    const near = (l, cx, cz, r = 2.4) => p.l === l && Math.hypot(M.center(cx) - p.x, M.center(cz) - p.z) <= r;
    switch (msg.type) {
      case 'p': {
        if (!p.alive || p.escaped || p.hidden) return 'silent';
        const x = +msg.x, z = +msg.z, l = Math.round(+msg.l);
        if (![x, z].every(Number.isFinite) || l < 0 || l > 2) return 'silent';
        const dt = Math.max(0.05, st.time - p.at);
        p.speed = p.at ? Math.min(12, Math.hypot(x - p.x, z - p.z) / dt) : 0;
        p.at = st.time;
        p.x = x; p.z = z; p.l = l; p.y = M.floorY(l, x, z);
        p.yaw = +msg.yaw || 0; p.pitch = +msg.pitch || 0;
        p.mv = ['idle', 'crouch', 'walk', 'run'].includes(msg.mv) ? msg.mv : 'idle';
        p.mvc = ['idle', 'crouch', 'walk', 'run'].indexOf(p.mv);
        p.fl = !!msg.fl; p.talk = !!msg.talk;
        return 'silent';
      }
      case 'pick': {
        if (!p.alive || p.hidden) return 'silent';
        const it = st.items.find((i) => i.id === msg.id);
        if (!it || it.l !== p.l || Math.hypot(it.x - p.x, it.z - p.z) > 2.4) fail('Too far away.');
        if (['fuse', 'gas', 'keys'].includes(it.kind)) {
          if (p.item) fail('Your hands are full. Drop it first.');
          p.item = it.kind;
        } else if (it.kind === 'gun') {
          if (p.gun) { if (!it.n) fail('You already have a revolver.'); p.ammo = Math.min(MAX_AMMO, p.ammo + it.n); it.n = 0; noise(st, p.l, p.x, p.z, 3, pid, 'pick'); st.dirty = true; return; }
          p.gun = true; p.ammo = Math.min(MAX_AMMO, p.ammo + it.n);
        } else {
          if (p.ammo >= MAX_AMMO) fail('You cannot carry more bullets.');
          p.ammo = Math.min(MAX_AMMO, p.ammo + it.n);
        }
        st.items = st.items.filter((i) => i !== it);
        noise(st, p.l, p.x, p.z, 4, pid, 'pick');
        api.send([pid], 'lodge', { e: 'got', kind: it.kind, n: it.n });
        return;
      }
      case 'drop': {
        if (!p.alive || !p.item) return 'silent';
        st.items.push({ id: `d${st.time}${pid}`, kind: p.item, l: p.l, x: p.x, z: p.z, n: 0 });
        p.item = null;
        noise(st, p.l, p.x, p.z, 3.5, pid, 'drop');
        return;
      }
      case 'use': {
        if (!p.alive || p.hidden) return 'silent';
        const b = M.SPOTS.breaker, s = M.SPOTS.sled;
        if (msg.what === 'breaker') {
          if (!near(b.l, b.cx, b.cz, 2.6)) fail('Too far away.');
          if (st.power) fail('The power is already on.');
          if (p.item !== 'fuse') fail('The breaker needs a fuse.');
          p.item = null; st.power = true; st.done++; st.speedMul += 0.07;
          noise(st, b.l, M.center(b.cx), M.center(b.cz), 30, pid, 'power');
          ev(st, api, 'power', { by: pid });
          api.log(`${api.name(pid)} restored the power. The garage door is open.`, 'good');
          return;
        }
        if (msg.what === 'sled') {
          if (!near(s.l, s.cx, s.cz, 2.8)) fail('Too far away.');
          if (!st.power) fail('It is too dark in here to work. Get the power on.');
          if (st.gas && st.keys) return this.action(st, pid, { type: 'start' }, api);
          const it = p.item;
          if (it === 'gas' && !st.gas) st.gas = true;
          else if (it === 'keys' && !st.keys) st.keys = true;
          else fail(it ? 'That does not go here.' : 'The snowmobile needs fuel and keys.');
          p.item = null; st.done++; st.speedMul += 0.07;
          noise(st, s.l, M.center(s.cx), M.center(s.cz), 8, pid, 'sled');
          ev(st, api, 'sled', { by: pid, part: it });
          api.log(`${api.name(pid)} ${it === 'gas' ? 'filled the tank' : 'put the keys in'}.${st.gas && st.keys ? ' Start the engine!' : ''}`, 'good');
          return;
        }
        fail('Nothing to use here.');
        break;
      }
      case 'start': {
        const s = M.SPOTS.sled;
        if (!st.power || !st.gas || !st.keys) fail('The snowmobile is not ready.');
        if (st.phase === 'escape') return 'silent';
        if (!near(s.l, s.cx, s.cz, 2.8)) fail('Too far away.');
        st.phase = 'escape';
        st.escapeAt = st.time + ESCAPE;
        st.engineNext = st.time;
        st.speedMul += 0.1;
        st.mon.rageUntil = st.escapeAt;
        ev(st, api, 'engine', { by: pid });
        api.log(`${api.name(pid)} started the engine. Everyone to the garage!`, 'warn');
        return;
      }
      case 'hide': {
        if (!p.alive || p.hidden) return 'silent';
        const h = M.SPOTS.hides.find((x) => x.id === msg.id);
        if (!h || !near(h.l, h.cx, h.cz, 2.6)) fail('Too far away.');
        if (st.ids.some((id) => st.p[id].hidden === h.id)) fail('Someone is already hiding there.');
        const m = st.mon;
        p.sawHide = m.state === 'chase' && m.pid === pid && dist(p, m) < 9 && m.l === p.l;
        p.hidden = h.id; p.breathOn = false; p.exposed = 0; p.noise = 0;
        noise(st, p.l, p.x, p.z, 3, pid, 'hide');
        return;
      }
      case 'unhide': {
        if (!p.hidden) return 'silent';
        const h = M.SPOTS.hides.find((x) => x.id === p.hidden);
        p.hidden = null; p.breathOn = false;
        p.x = M.center(h.cx + h.fx); p.z = M.center(h.cz + h.fz); p.l = h.l; p.y = M.floorY(p.l, p.x, p.z);
        noise(st, p.l, p.x, p.z, 3, pid, 'hide');
        return;
      }
      case 'breath': {
        if (!p.hidden) return 'silent';
        p.breathOn = !!msg.on && p.breath > 0 && st.time >= (p.gaspUntil || 0);
        return 'silent';
      }
      case 'shoot': {
        if (!p.alive || p.hidden || !p.gun) return 'silent';
        if (p.ammo <= 0) return 'silent';
        p.ammo--;
        noise(st, p.l, p.x, p.z, 45, pid, 'shot');
        const m = st.mon;
        const eye = { x: p.x, y: p.y + 1.55, z: p.z };
        let dx = +msg.dx, dy = +msg.dy, dz = +msg.dz;
        const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
        let hit = false;
        if (!['walls', 'sleep'].includes(m.state) && m.l === p.l) {
          // the monster as a tall capsule: nearest point on the shot ray to its body
          const tx = m.x - eye.x, tz = m.z - eye.z;
          const along = tx * dx + tz * dz;
          if (along > 0 && along < 26) {
            const off = Math.hypot(tx - dx * along, tz - dz * along);
            const hy = eye.y + dy * (along / Math.max(0.2, Math.hypot(dx, dz)));
            hit = off < 0.75 && hy > m.y + 0.2 && hy < m.y + 2.9 && M.sight(p.l, p.x, p.z, m.x, m.z);
          }
        }
        ev(st, api, 'shot', { pid, hit, x: R2(eye.x), y: R2(eye.y), z: R2(eye.z), l: p.l });
        if (hit) {
          const t = st.time;
          const until = m.state === 'stun' ? Math.max(m.until, Math.min(m.until + 2, t + 7)) : t + 7;
          setState(st, 'stun', { until, by: pid, shotFrom: { l: p.l, x: p.x, z: p.z }, pid: null });
          m.path = [];
          ev(st, api, 'stun', { l: m.l, x: R2(m.x), z: R2(m.z), secs: Math.round(until - t) });
        }
        st.dirty = true;
        return;
      }
    }
    fail('Unknown action.');
  },

  onLeave(st, pid) {
    st.ids = st.ids.filter((id) => id !== pid);
    st.dirty = true;
  },

  view(st, pid) {
    const me = st.p[pid];
    const toMs = (s) => Date.now() + (s - st.time) * 1000;
    return {
      gid: st.gid, phase: st.phase, power: st.power, gas: st.gas, keys: st.keys, result: st.result,
      wakeAt: st.time < GRACE ? toMs(GRACE) : 0,
      escapeAt: st.phase === 'escape' ? toMs(st.escapeAt) : 0,
      dawnAt: toMs(DAWN),
      items: st.items.map((i) => ({ id: i.id, kind: i.kind, l: i.l, x: R2(i.x), z: R2(i.z) })),
      ids: st.ids,
      players: Object.fromEntries(st.ids.map((id) => [id, { alive: st.p[id].alive, escaped: st.p[id].escaped, item: st.p[id].item, gun: st.p[id].gun, deaths: st.p[id].deaths || 0 }])),
      me: me ? { alive: me.alive, item: me.item, gun: me.gun, ammo: me.ammo, hidden: me.hidden, x: R2(me.x), z: R2(me.z), l: me.l, yaw: me.yaw } : null,
    };
  },
};
