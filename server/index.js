import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Room, getRoom, sanitizeProfile, roomCount, publicRooms } from './rooms.js';
import { GAMES, catalog } from './games/index.js';
import { setAvatar, serveAvatar } from './avatars.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6 });

app.get('/api/games', (req, res) => res.json(catalog()));
app.get('/avatar/:pid', serveAvatar);
app.get('/api/rooms', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(publicRooms()); });
// ICE servers for voice chat. STUN is free; set TURN_URL / TURN_USER / TURN_PASS for players behind strict NATs.
app.get('/api/ice', (req, res) => {
  const ice = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302').split(',') }];
  if (process.env.TURN_URL) ice.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER || '', credential: process.env.TURN_PASS || '' });
  res.json(ice);
});
app.get('/api/health', (req, res) => res.json({ ok: true, rooms: roomCount() }));

// the site is the play app: /, /play and invite links /play/ABCD all serve it
app.use((req, res, next) => {
  if (req.method === 'GET' && /^\/play(\.html|\/[A-Za-z0-9]{4})?\/?$/.test(req.path)) req.url = '/index.html' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
  next();
});

if (DEV) {
  const { createServer } = await import('vite');
  const vite = await createServer({ configFile: path.join(root, 'vite.config.js'), server: { middlewareMode: true, hmr: { server } }, appType: 'mpa' });
  app.use(vite.middlewares);
} else {
  const dist = path.join(root, 'dist');
  // the page itself is never cached, so after an update browsers always get the new file names;
  // the built files have a hash in their names, so they can be cached forever
  app.use(express.static(dist, {
    extensions: ['html'],
    setHeaders(res, file) {
      if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      else if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else res.setHeader('Cache-Control', 'public, max-age=3600');
    },
  }));
}

const PID_RE = /^[a-zA-Z0-9_-]{8,40}$/;

io.on('connection', (socket) => {
  const pid = socket.handshake.auth?.pid;
  if (!PID_RE.test(String(pid))) { socket.disconnect(true); return; }
  socket.data.pid = pid;
  socket.data.profile = sanitizeProfile(socket.handshake.auth?.profile);

  const room = () => getRoom(socket.data.room);
  const safe = (fn) => (...args) => {
    const ack = typeof args[args.length - 1] === 'function' ? args.pop() : () => {};
    try { const r = fn(...args); ack(r ?? { ok: true }); } catch (e) { ack({ error: e.message || 'Something went wrong.' }); }
  };

  socket.on('profile', safe((p) => {
    socket.data.profile = sanitizeProfile(p);
    const r = room();
    if (r) r.join(pid, socket.data.profile, socket);
  }));

  socket.on('avatar', safe((dataUrl) => {
    const url = setAvatar(pid, dataUrl);
    room()?.broadcast();
    return { ok: true, url };
  }));

  socket.on('room:create', safe((gameId) => {
    room()?.detach(pid, socket);
    const r = new Room(io, GAMES[gameId] ? gameId : 'chess');
    r.join(pid, socket.data.profile, socket);
    return { ok: true, code: r.code };
  }));

  socket.on('room:join', safe((code) => {
    const r = getRoom(code);
    if (!r) throw new Error('No room with that code.');
    if (room() && room() !== r) room().detach(pid, socket);
    r.join(pid, socket.data.profile, socket);
    return { ok: true, code: r.code };
  }));

  socket.on('room:leave', safe(() => { room()?.leave(pid); socket.data.room = null; }));
  socket.on('room:game', safe((id) => room()?.setGame(pid, id)));
  socket.on('room:opts', safe((o) => room()?.setOpts(pid, o)));
  socket.on('room:start', safe(() => room()?.start(pid)));
  socket.on('room:end', safe(() => room()?.endGame(pid)));
  socket.on('room:public', safe((on) => room()?.setPublic(pid, on)));
  socket.on('room:reset', safe(() => room()?.resetScores(pid)));
  socket.on('room:kick', safe((t) => room()?.kick(pid, t)));
  socket.on('chat', safe((t) => room()?.say(pid, t)));
  socket.on('act', safe((msg) => room()?.act(pid, msg) ?? { error: 'Not in a room.' }));
  // fast, fire-and-forget game input (positions in real-time games); no reply
  socket.on('gp', (msg) => { try { if (msg && typeof msg === 'object') room()?.act(pid, msg); } catch {} });
  socket.on('voice:join', safe((st) => room()?.voiceJoin(pid, socket, st) ?? { error: 'Not in a room.' }));
  socket.on('voice:leave', safe(() => room()?.voiceLeave(pid)));
  socket.on('voice:signal', safe((m) => room()?.voiceSignal(pid, socket, String(m?.to || ''), m?.data)));
  socket.on('voice:state', safe((st) => room()?.voiceState(pid, st)));
  socket.on('voice:force', safe((m) => room()?.voiceForce(pid, String(m?.to || ''), m?.on)));
  socket.on('disconnect', () => room()?.detach(pid, socket));
});

server.listen(PORT, () => console.log(`Mini Mayhem running on http://localhost:${PORT}${DEV ? ' (dev)' : ''}`));
