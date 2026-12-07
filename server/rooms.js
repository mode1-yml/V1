// Room + session manager. Every game module plugs into the same small API.
import { GAMES } from './games/index.js';
import { avatarUrl } from './avatars.js';

const rooms = new Map(); // code -> room
const CHAT_KEEP = 80;

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(c));
  return c;
}

export function sanitizeProfile(p = {}) {
  return {
    name: clean(p.name, 18) || 'Player',
    color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#ff5a1f',
  };
}

export class Room {
  constructor(io, gameId) {
    this.io = io;
    this.code = newCode();
    this.voice = new Map(); // pid -> { sid, muted, deaf, forced }
    this.members = new Map(); // pid -> { id, name, icon, color, sockets:Set, joinedAt }
    this.order = [];
    this.hostId = null;
    this.gameId = GAMES[gameId] ? gameId : 'chess';
    this.opts = {};
    this.status = 'lobby'; // lobby | playing | over
    this.game = null; // { mod, state, players, timers:Set, result }
    this.scores = {};
    this.chat = [];
    this.emptySince = null;
    this.public = true;
    rooms.set(this.code, this);
  }

  get connected() { return this.order.map((id) => this.members.get(id)).filter((m) => m && m.sockets.size); }
  pub(m) {
    const v = this.voice.get(m.id);
    return { id: m.id, name: m.name, color: m.color, pic: avatarUrl(m.id), online: m.sockets.size > 0, voice: v ? { muted: v.muted || v.forced, deaf: v.deaf, forced: v.forced } : null };
  }

  // ---------- voice (WebRTC mesh; the server only relays signalling) ----------
  voiceJoin(pid, socket, st = {}) {
    if (!this.members.has(pid)) throw new Error('Join the room first.');
    const prev = this.voice.get(pid);
    if (prev && prev.sid !== socket.id) this.voiceLeave(pid); // moved to another tab
    const peers = [...this.voice.keys()].filter((id) => id !== pid);
    this.voice.set(pid, { sid: socket.id, muted: !!st.muted, deaf: !!st.deaf, forced: prev?.forced || false });
    this.broadcast();
    return { ok: true, peers };
  }
  voiceLeave(pid) {
    if (!this.voice.delete(pid)) return;
    this.io.to(this.code).emit('voice:left', { pid });
    this.broadcast();
  }
  voiceSignal(pid, socket, to, data) {
    const me = this.voice.get(pid), them = this.voice.get(to);
    if (!me || me.sid !== socket.id || !them) return;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 20000) return;
    this.io.sockets.sockets.get(them.sid)?.emit('voice:signal', { from: pid, data });
  }
  voiceState(pid, st = {}) {
    const v = this.voice.get(pid);
    if (!v) return;
    v.muted = !!st.muted;
    v.deaf = !!st.deaf;
    this.broadcast();
  }
  voiceForce(pid, target, on) {
    if (pid !== this.hostId) throw new Error('Only the host can do that.');
    const v = this.voice.get(target);
    if (!v) throw new Error('That player is not in voice.');
    v.forced = !!on;
    this.broadcast();
  }

  join(pid, profile, socket) {
    let m = this.members.get(pid);
    if (!m) {
      if (this.members.size >= 16) throw new Error('Room is full (16 max).');
      m = { id: pid, sockets: new Set() };
      this.members.set(pid, m);
      this.order.push(pid);
      if (this.scores[pid] == null) this.scores[pid] = 0;
      this.system(`${profile.name} joined`);
    }
    Object.assign(m, profile);
    m.sockets.add(socket);
    socket.join(this.code);
    socket.data.room = this.code;
    if (!this.hostId || !this.members.get(this.hostId)?.sockets.size) this.hostId = pid;
    this.emptySince = null;
    this.broadcast();
  }

  detach(pid, socket) {
    const m = this.members.get(pid);
    if (!m) return;
    m.sockets.delete(socket);
    socket.leave(this.code);
    if (this.voice.get(pid)?.sid === socket.id) this.voiceLeave(pid);
    if (pid === this.hostId && !m.sockets.size) {
      const next = this.connected[0];
      if (next) this.hostId = next.id;
    }
    if (!this.connected.length) this.emptySince = Date.now();
    this.broadcast();
  }

  leave(pid) {
    const m = this.members.get(pid);
    if (!m) return;
    this.voiceLeave(pid);
    for (const s of m.sockets) { s.leave(this.code); s.data.room = null; }
    this.members.delete(pid);
    this.order = this.order.filter((x) => x !== pid);
    this.system(`${m.name} left`);
    if (this.game && this.game.players.some((p) => p.id === pid) && this.status === 'playing') {
      this.runGame(() => this.game.mod.onLeave?.(this.game.state, pid, this.api()));
      const left = this.game?.players.filter((p) => this.members.has(p.id)).length ?? 0;
      if (this.status === 'playing' && left < Math.min(2, this.game.mod.minPlayers)) {
        this.runGame(() => this.api().finish({ winners: [], text: 'Not enough players left to continue.' }));
      }
    }
    if (pid === this.hostId) this.hostId = this.connected[0]?.id || this.order[0] || null;
    if (!this.members.size) { this.destroy(); return; }
    this.broadcast();
  }

  system(text, kind = '') { this.pushChat({ sys: true, text, kind }); }
  pushChat(msg) {
    this.chat.push({ ...msg, t: Date.now() });
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
  }

  say(pid, text) {
    const m = this.members.get(pid);
    text = clean(text, 240);
    if (!m || !text) return;
    // some games read chat (e.g. Scribble Race guesses)
    if (this.status === 'playing' && this.game?.mod.onChat) {
      let res = false;
      this.runGame(() => { res = this.game.mod.onChat(this.game.state, pid, text, this.api()); });
      if (res === true) return; // swallowed (a correct guess, a spoiler…)
      if (res && Array.isArray(res.to)) { // visible only to some players
        this.pushChat({ from: pid, name: m.name, color: m.color, text, to: res.to, tag: res.tag || '' });
        this.broadcast();
        return;
      }
      if (res && res.note) { // shown to everyone, plus a private note for the sender ("… is close!")
        this.pushChat({ from: pid, name: m.name, color: m.color, text });
        this.pushChat({ sys: true, text: clean(res.note, 260), kind: 'warn', to: [pid] });
        this.broadcast();
        return;
      }
    }
    this.pushChat({ from: pid, name: m.name, color: m.color, text });
    this.broadcast();
  }

  setGame(pid, gameId) {
    if (pid !== this.hostId || this.status === 'playing' || !GAMES[gameId]) return;
    this.gameId = gameId;
    this.opts = {};
    this.status = 'lobby';
    this.clearGame();
    this.broadcast();
  }

  setOpts(pid, opts) {
    if (pid !== this.hostId || this.status === 'playing') return;
    const defs = GAMES[this.gameId].options || [];
    const next = {};
    for (const d of defs) {
      const v = opts?.[d.key];
      if (v === undefined) continue;
      if (d.type === 'select' && d.choices.some((c) => String(c.value) === String(v))) next[d.key] = d.choices.find((c) => String(c.value) === String(v)).value;
      if (d.type === 'toggle') next[d.key] = !!v;
    }
    this.opts = { ...this.opts, ...next };
    this.broadcast();
  }

  start(pid) {
    if (pid !== this.hostId) throw new Error('Only the host can start.');
    const mod = GAMES[this.gameId];
    const players = this.connected.map((m) => ({ id: m.id, name: m.name, color: m.color, pic: avatarUrl(m.id) }));
    if (players.length < mod.minPlayers) throw new Error(`${mod.name} needs at least ${mod.minPlayers} players.`);
    if (players.length > mod.maxPlayers) throw new Error(`${mod.name} supports up to ${mod.maxPlayers} players.`);
    this.clearGame();
    const opts = {};
    for (const d of mod.options || []) opts[d.key] = this.opts[d.key] ?? d.default;
    this.game = { mod, players, opts, timers: new Set(), state: null, result: null };
    this.status = 'playing';
    this.system(`${mod.name} started`);
    this.runGame(() => { this.game.state = mod.setup(players, opts, this.api()); });
  }

  endGame(pid) {
    if (pid !== this.hostId) return;
    this.clearGame();
    this.status = 'lobby';
    this.broadcast();
  }

  setPublic(pid, on) {
    if (pid !== this.hostId) return;
    this.public = !!on;
    this.broadcast();
  }

  listing() {
    const mod = GAMES[this.gameId];
    const host = this.members.get(this.hostId);
    return {
      code: this.code, gameId: this.gameId, game: mod.name, hue: mod.hue,
      host: host ? { name: host.name, color: host.color, pic: avatarUrl(host.id) } : null,
      players: this.connected.length, max: mod.maxPlayers, status: this.status,
    };
  }

  resetScores(pid) {
    if (pid !== this.hostId) return;
    for (const k of Object.keys(this.scores)) this.scores[k] = 0;
    this.broadcast();
  }

  kick(pid, target) {
    if (pid !== this.hostId || target === pid) return;
    const m = this.members.get(target);
    if (!m) return;
    for (const s of m.sockets) s.emit('kicked');
    this.leave(target);
  }

  clearGame() {
    if (!this.game) return;
    for (const t of this.game.timers) clearTimeout(t);
    this.game = null;
  }

  // API object handed to game modules
  api() {
    const room = this;
    const g = this.game;
    return {
      players: g.players,
      opts: g.opts,
      name: (id) => g.players.find((p) => p.id === id)?.name || '?',
      host: () => room.hostId,
      online: (id) => !!room.members.get(id)?.sockets.size,
      timer(ms, fn) {
        const t = setTimeout(() => {
          g.timers.delete(t);
          if (room.game !== g) return;
          room.runGame(() => fn());
        }, ms);
        g.timers.add(t);
        return t;
      },
      clearTimer(t) { clearTimeout(t); g.timers.delete(t); },
      relay(type, data, except) {
        for (const m of room.members.values()) {
          if (m.id === except) continue;
          for (const s of m.sockets) s.emit('fx', { type, data });
        }
      },
      /** Run fn later (e.g. after a network call) as a game step, if this game is still running. */
      later(fn) { if (room.game === g) room.runGame(fn); },
      /** Send an effect only to some players. */
      send(ids, type, data) {
        for (const id of ids) for (const s of room.members.get(id)?.sockets || []) s.emit('fx', { type, data });
      },
      addScore(id, n) { room.scores[id] = (room.scores[id] || 0) + n; },
      log(text, kind) { room.system(text, kind); },
      finish(result) {
        g.result = result;
        room.status = 'over';
        room.system(`Game over: ${result.text}`, "good");
      },
    };
  }

  /** Run a game step and send everyone the new state (a step that returns 'silent' sends nothing). */
  runGame(fn) {
    let res;
    try { res = fn(); } catch (e) { console.error('[game]', e); }
    if (res !== 'silent') this.broadcast();
  }

  act(pid, msg) {
    if (!this.game || this.status !== 'playing') return { error: 'No game running.' };
    if (!this.game.players.some((p) => p.id === pid)) return { error: 'You are spectating this round.' };
    let res;
    try {
      res = this.game.mod.action(this.game.state, pid, msg || {}, this.api());
    } catch (e) {
      return { error: e.message || 'Invalid move.' };
    }
    if (res !== 'silent') this.broadcast();
    return { ok: true };
  }

  snapshot(pid) {
    const g = this.game;
    let view = null;
    if (g?.state) {
      try { view = g.mod.view(g.state, pid, this.api()); } catch (e) { console.error('[view]', e); }
    }
    return {
      code: this.code,
      hostId: this.hostId,
      me: pid,
      gameId: this.gameId,
      opts: this.opts,
      public: this.public,
      status: this.status,
      members: this.order.map((id) => this.pub(this.members.get(id))),
      scores: this.scores,
      chat: this.chat.filter((c) => !c.to || c.to.includes(pid)),
      game: g ? { players: g.players, opts: g.opts, view, result: g.result } : null,
      now: Date.now(),
    };
  }

  broadcast() {
    clearTimeout(this._bt);
    // coalesce bursts of updates into one frame
    this._bt = setTimeout(() => {
      for (const m of this.members.values()) {
        if (!m.sockets.size) continue;
        const snap = this.snapshot(m.id);
        for (const s of m.sockets) s.emit('room', snap);
      }
    }, 8);
  }

  destroy() {
    this.clearGame();
    clearTimeout(this._bt);
    rooms.delete(this.code);
  }
}

export const getRoom = (code) => rooms.get(String(code || '').toUpperCase());

setInterval(() => {
  for (const r of rooms.values()) if (r.emptySince && Date.now() - r.emptySince > 15 * 60 * 1000) r.destroy();
}, 60 * 1000).unref();

export function roomCount() { return rooms.size; }
export function publicRooms() {
  return [...rooms.values()]
    .filter((r) => r.public && r.connected.length > 0)
    .map((r) => r.listing())
    .sort((a, b) => (a.status === 'lobby' ? 0 : 1) - (b.status === 'lobby' ? 0 : 1) || b.players - a.players)
    .slice(0, 50);
}
