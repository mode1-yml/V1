import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Room, getRoom, sanitizeProfile, roomCount } from './rooms.js';
import { GAMES, catalog } from './games/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6 });

app.get('/api/games', (req, res) => res.json(catalog()));
app.get('/api/health', (req, res) => res.json({ ok: true, rooms: roomCount() }));

// pretty invite links: /play and /play/ABCD both serve the play app
app.use((req, res, next) => {
  if (req.method === 'GET' && /^\/play(\/[A-Za-z0-9]{4})?\/?$/.test(req.path)) req.url = '/play.html' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
  next();
});

if (DEV) {
  const { createServer } = await import('vite');
  const vite = await createServer({ configFile: path.join(root, 'vite.config.js'), server: { middlewareMode: true, hmr: { server } }, appType: 'mpa' });
  app.use(vite.middlewares);
} else {
  const dist = path.join(root, 'dist');
  app.use(express.static(dist, { extensions: ['html'], maxAge: '1h' }));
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
  socket.on('room:reset', safe(() => room()?.resetScores(pid)));
  socket.on('room:kick', safe((t) => room()?.kick(pid, t)));
  socket.on('chat', safe((t) => room()?.say(pid, t)));
  socket.on('act', safe((msg) => room()?.act(pid, msg) ?? { error: 'Not in a room.' }));
  socket.on('disconnect', () => room()?.detach(pid, socket));
});

server.listen(PORT, () => console.log(`Mini Mayhem running on http://localhost:${PORT}${DEV ? ' (dev)' : ''}`));
