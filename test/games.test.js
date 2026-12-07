// Plays every game to completion with random bots, many times, at several table sizes.
// Fails on any programming error (TypeError etc.) or a game that never finishes.
import { GAMES } from '../server/games/index.js';
import * as LODGE from '../shared/lodge-map.js';

const R = (a) => a[Math.floor(Math.random() * a.length)];
const letters = 'abcdefghijklmnopqrstuvwxyz';

function makeApi(players, opts) {
  let clock = 0;
  const timers = [];
  const api = {
    players, opts, result: null,
    name: (id) => id, host: () => players[0].id, online: () => true,
    timer(ms, fn) { const t = { at: clock + ms, fn, dead: false }; timers.push(t); return t; },
    clearTimer(t) { if (t) t.dead = true; },
    relay() {}, send() {}, later(fn) { fn(); }, addScore() {}, log() {},
    finish(r) { api.result = r; },
    flush() {
      const live = timers.filter((t) => !t.dead).sort((a, b) => a.at - b.at);
      if (!live.length) return false;
      const t = live[0]; t.dead = true; clock = t.at; t.fn(); return true;
    },
  };
  return api;
}

const stroke = () => ({ c: '#ff0000', w: 4, p: [[Math.random(), Math.random()], [Math.random(), Math.random()], [0.5, 0.5]] });

function candidates(id, v, pid, st, players) {
  const others = players.map((p) => p.id).filter((x) => x !== pid);
  switch (id) {
    case 'chess': {
      if (!v.moves) return Math.random() < 0.001 ? [{ type: 'resign' }] : [];
      const from = R(Object.keys(v.moves));
      return [{ type: 'move', from: +from, to: R(v.moves[from]) }];
    }
    case 'imposter': case 'imposter-sketch':
      if (v.phase === 'clue') return [{ type: 'clue', text: 'clue' + Math.random().toString(36).slice(2, 5), stroke: stroke() }];
      if (v.phase === 'vote') return [{ type: 'vote', target: R(others) }];
      if (v.phase === 'guess') return [{ type: 'guess', text: Math.random() < 0.5 ? st.word : 'nope' }];
      return [];
    case 'colorrush':
      return [...v.playableIds.map((cid) => ({ type: 'play', id: cid, color: R(['r', 'g', 'b', 'y']) })), { type: 'draw' }, { type: 'pass' }, { type: 'rush' }, { type: 'catch' }];
    case 'telephone':
      return [{ type: 'submit', text: 'a phrase', strokes: [stroke()] }, { type: 'next' }, ...(Math.random() < 0.02 ? [{ type: 'force' }] : [])];
    case 'sketchrace':
      if (v.choices) return [{ type: 'choose', i: Math.floor(Math.random() * 3) }];
      if (v.isDrawer) return [{ type: 'stroke', stroke: Math.random() < 0.1 ? { ...stroke(), f: 1 } : stroke() }, { type: 'undo' }, { type: 'clear' }];
      if (st.phase === 'draw' && Math.random() < 0.1) return [{ type: 'rate', v: R([1, -1]) }];
      if (st.phase === 'draw') { GAMES.sketchrace.onChat(st, pid, Math.random() < 0.2 ? st.word : 'guess', candidates.api); }
      return [];
    case 'liarsdice': {
      const b = v.bid || { qty: 1, face: 1 };
      return [{ type: 'bid', qty: b.qty + (Math.random() < 0.5 ? 1 : 0), face: Math.min(6, b.face + 1) }, { type: 'bid', qty: b.qty + 1, face: 2 }, { type: 'liar' }];
    }
    case 'bluff':
      if (!v.hand?.length) return [{ type: 'call' }];
      return [{ type: 'play', ids: v.hand.slice(0, 1 + Math.floor(Math.random() * Math.min(3, v.hand.length))).map((c) => c.id) }, ...(Math.random() < 0.3 ? [{ type: 'call' }] : [])];
    case 'boomdeck':
      if (v.phase === 'defuse') return [{ type: 'place', pos: R(['top', 'bottom', 'random']) }];
      return [{ type: 'draw' }, ...(v.hand || []).map((c) => ({ type: 'play', id: c.id, target: R(others) }))];
    case 'twotruths':
      return [{ type: 'submit', statements: ['a', 'b', 'c'], lie: Math.floor(Math.random() * 3) }, { type: 'vote', index: Math.floor(Math.random() * 3) }, { type: 'next' }];
    case 'oddquestion':
      return [{ type: 'answer', text: R(['3', '4', 'pizza']) }, { type: 'vote', target: R(others) }];
    case 'mindmeld':
      return [{ type: 'answer', text: R(['Apple', 'apples', 'banana', 'the apple']) }, { type: 'next' }];
    case 'wordchain':
      if (Math.random() < 0.15) return []; // sometimes stall, so the clock runs out
      return [{ type: 'word', word: (v.letter || 'a') + Array.from({ length: 4 }, () => R([...letters])).join('') }, ...(Math.random() < 0.05 ? [{ type: 'veto' }] : [])];
    case 'lineup': return Array.from({ length: v.w }, (_, x) => ({ col: x })).sort(() => Math.random() - 0.5);
    case 'dots': {
      const free = [];
      v.hl.forEach((x, i) => { if (x < 0) free.push({ kind: 'h', r: Math.floor(i / v.W), c: i % v.W }); });
      v.vl.forEach((x, i) => { if (x < 0) free.push({ kind: 'v', r: Math.floor(i / (v.W + 1)), c: i % (v.W + 1) }); });
      return free.length ? [R(free)] : [];
    }
    case 'reaction': return Math.random() < 0.3 ? [{ type: 'click', ms: 150 + Math.random() * 300 }] : [];
    case 'typerace': return [{ type: 'progress', n: Math.random() < 0.5 ? v.text.length : 5 }];
    case 'village': {
      const alive = players.map((p) => p.id).filter((x) => v.alive[x]);
      const t = R(alive);
      if (v.phase === 'night') {
        const todo = (st.tasks[pid] || []).filter((x) => !x.done).map((x) => ({ type: 'task', id: x.id, answer: Math.random() < 0.9 ? x.ans : 'wrong' }));
        return [...todo, { type: v.role === 'wolf' ? 'kill' : v.role === 'seer' ? 'see' : 'save', target: t }, ...(Math.random() < 0.01 ? [{ type: 'bell' }] : [])];
      }
      if (v.phase === 'vote') return [{ type: 'vote', target: Math.random() < 0.2 ? 'skip' : t }];
      return [];
    }
    case 'lodge': {
      const L = candidates.M;
      const me = st.p[pid];
      if (!me.alive) return [];
      const out = [];
      if (me.hidden) return Math.random() < 0.1 ? [{ type: 'unhide' }] : [{ type: 'breath', on: Math.random() < 0.7 }];
      const it = st.items[Math.floor(Math.random() * st.items.length)];
      if (it && Math.random() < 0.3) { out.push({ type: 'p', x: it.x, z: it.z, l: it.l, yaw: 0, mv: 'walk', fl: 1 }); out.push({ type: 'pick', id: it.id }); }
      const b = L.SPOTS.breaker, s = L.SPOTS.sled;
      if (me.item === 'fuse' && Math.random() < 0.5) out.push({ type: 'p', x: L.center(b.cx - 1), z: L.center(b.cz), l: b.l, mv: 'crouch' }, { type: 'use', what: 'breaker' });
      if ((me.item === 'gas' || me.item === 'keys' || (st.gas && st.keys)) && st.power && Math.random() < 0.5) out.push({ type: 'p', x: L.center(s.cx), z: L.center(s.cz + 1), l: s.l, mv: 'walk' }, { type: 'use', what: 'sled' });
      if (me.gun && Math.random() < 0.05) out.push({ type: 'shoot', dx: st.mon.x - me.x, dy: 0, dz: st.mon.z - me.z });
      if (Math.random() < 0.03) { const h = R(L.SPOTS.hides); out.push({ type: 'p', x: L.center(h.cx + h.fx), z: L.center(h.cz + h.fz), l: h.l, mv: 'crouch' }, { type: 'hide', id: h.id }); }
      if (Math.random() < 0.02) out.push({ type: 'drop' });
      const f = R(L.FLOOR);
      out.push({ type: 'p', x: L.center(f.cx), z: L.center(f.cz), l: f.l, yaw: Math.random() * 6, mv: R(['idle', 'crouch', 'walk', 'run']), fl: Math.random() < 0.5 ? 1 : 0 });
      return out;
    }
    case 'audit': {
      const out = [];
      if (['brief', 'outcome', 'ending', 'reveal'].includes(v.phase) && Math.random() < 0.5) out.push({ type: 'ready' });
      if (v.me?.whisper && !v.me.whisper.answer) out.push({ type: 'whisper', accept: Math.random() < 0.5 });
      if (v.me?.files && Math.random() < 0.2) out.push({ type: 'snoop', file: R(['classified', 'log']) });
      if (v.phase === 'vote' && !v.me.locked) {
        const ch = R(v.scene.choices).id;
        if (v.scene.override && v.me.token && Math.random() < 0.05) out.push({ type: 'override', choice: ch });
        if (v.me.pick && Math.random() < 0.7) out.push({ type: 'lock', att: { [ch]: Math.random() * 5000 } });
        out.push({ type: 'pick', choice: ch });
      }
      if (pid === players[0].id && Math.random() < 0.05) out.push({ type: 'skip' });
      return out;
    }
  }
  return [];
}

candidates.M = LODGE;
const BUG = (e) => e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError || e instanceof SyntaxError;
let failures = 0;

const only = process.argv.slice(2);
for (const [id, mod] of Object.entries(GAMES)) {
  if (only.length && !only.includes(id)) continue;
  const sizes = [...new Set([mod.minPlayers, Math.max(mod.minPlayers, Math.min(4, mod.maxPlayers)), Math.min(6, mod.maxPlayers), mod.maxPlayers])];
  if (id === 'chess') sizes.push(3, 5, 7);
  let runs = 0, finished = 0, steps = 0;
  for (const n of sizes) {
    for (let run = 0; run < (id === 'chess' ? 4 : 12); run++) {
      const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
      const opts = {};
      for (const d of mod.options) opts[d.key] = d.default;
      const api = makeApi(players, opts);
      candidates.api = api;
      runs++;
      try {
        const st = mod.setup(players, opts, api);
        let stuck = 0;
        for (let s = 0; s < 60000 && !api.result; s++) {
          let acted = false;
          for (const p of players) {
            if (api.result) break;
            const v = mod.view(st, p.id, api);
            JSON.stringify(v);
            for (const msg of candidates(id, v, p.id, st, players)) {
              try { const r = mod.action(st, p.id, msg, api); if (r !== 'silent') acted = true; steps++; break; } catch (e) { if (BUG(e)) throw e; }
            }
          }
          if (!acted) { if (!api.flush()) { if (++stuck > 3) break; } }
        }
        if (api.result) finished++;
        else { console.log(`  ✗ ${id} (${n} players) did not finish`); failures++; }
        // leaving mid-game must never crash
        if (mod.onLeave) { const st2 = mod.setup(players, opts, makeApi(players, opts)); mod.onLeave(st2, players[0].id, makeApi(players, opts)); mod.view(st2, players[1]?.id || 'x'); }
      } catch (e) {
        failures++;
        console.log(`  ✗ ${id} (${n} players) crashed:`, e.stack.split('\n').slice(0, 3).join(' | '));
      }
    }
  }
  console.log(`${finished === runs ? '✓' : '✗'} ${id.padEnd(16)} ${finished}/${runs} games finished, ${steps} moves, sizes ${sizes.join(',')}`);
}
if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nAll games played to completion.');
