// In-memory store for uploaded profile pictures, served at /avatar/:pid?v=N
const store = new Map(); // pid -> { buf, type, v }
const MAX_BYTES = 80 * 1024;
const MAX_ENTRIES = 5000;

const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};

export function setAvatar(pid, dataUrl) {
  if (dataUrl == null || dataUrl === '') { store.delete(pid); return null; }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new Error('Pictures must be JPG, PNG or WebP.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_BYTES) throw new Error('That picture is too big.');
  if (!MAGIC[m[1]](buf)) throw new Error('That file is not a valid picture.');
  const prev = store.get(pid);
  store.delete(pid);
  store.set(pid, { buf, type: m[1], v: (prev?.v || 0) + 1 });
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
  return avatarUrl(pid);
}

export const avatarUrl = (pid) => { const a = store.get(pid); return a ? `/avatar/${pid}?v=${a.v}` : null; };

export function serveAvatar(req, res) {
  const a = store.get(req.params.pid);
  if (!a) return res.status(404).end();
  res.set({ 'Content-Type': a.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.send(a.buf);
}
