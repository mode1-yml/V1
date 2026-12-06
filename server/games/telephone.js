import { pick, clip, fail, cleanStrokes } from './util.js';
import { TELEPHONE_PROMPTS } from './data.js';

const bookFor = (st, pid, s = st.step) => {
  const j = st.order.indexOf(pid);
  const n = st.order.length;
  return (((j - s) % n) + n) % n;
};
const kindAt = (s) => (s % 2 === 0 ? 'text' : 'draw');

function maybeAdvance(st, api, force = false) {
  const missing = st.order.filter((id) => !st.done[id]);
  if (missing.length && !force) return;
  for (const id of missing) {
    const b = st.books[bookFor(st, id)];
    b.items.push(kindAt(st.step) === 'text' ? { pid: id, kind: 'text', text: '(skipped)' } : { pid: id, kind: 'draw', strokes: [] });
  }
  st.step++;
  st.done = {};
  if (st.step >= st.order.length) { st.phase = 'reveal'; st.rb = 0; st.ri = 1; }
}

export default {
  setup(players) {
    const order = players.map((p) => p.id);
    return {
      order, step: 0, phase: 'play', done: {},
      books: order.map((id) => ({ owner: id, items: [] })),
      suggest: Object.fromEntries(order.map((id) => [id, pick(TELEPHONE_PROMPTS)])),
      rb: 0, ri: 0,
    };
  },

  action(st, pid, msg, api) {
    if (st.phase === 'play') {
      if (msg.type === 'force') {
        if (pid !== api.host()) fail('Only the host can hurry the round.');
        maybeAdvance(st, api, true);
        return;
      }
      if (msg.type !== 'submit') fail('Unknown action.');
      if (st.done[pid]) fail('Already submitted. Waiting for others…');
      const kind = kindAt(st.step);
      const book = st.books[bookFor(st, pid)];
      if (kind === 'text') {
        const text = clip(msg.text, 80);
        if (!text) fail('Write something first.');
        book.items.push({ pid, kind, text });
      } else {
        const strokes = cleanStrokes(msg.strokes, 300, 5000);
        if (!strokes.length) fail('Draw something first.');
        book.items.push({ pid, kind, strokes });
      }
      st.done[pid] = true;
      maybeAdvance(st, api);
      return;
    }
    if (st.phase === 'reveal' && msg.type === 'next') {
      if (pid !== api.host()) fail('The host controls the reveal.');
      const b = st.books[st.rb];
      if (st.ri < b.items.length) st.ri++;
      else if (st.rb < st.books.length - 1) { st.rb++; st.ri = 1; }
      else { st.phase = 'end'; api.finish({ winners: [], text: 'Every chain has been revealed. What a mess!' }); }
      return;
    }
    fail('Nothing to do right now.');
  },

  onLeave(st, pid, api) {
    // keep their chain slot, but never wait on them again
    st.done[pid] = st.done[pid] || false;
    if (st.phase === 'play') {
      const others = st.order.filter((id) => id !== pid);
      if (others.every((id) => st.done[id])) maybeAdvance(st, api, true);
    }
  },

  view(st, pid) {
    const n = st.order.length;
    let task = null;
    if (st.phase === 'play' && st.order.includes(pid) && !st.done[pid]) {
      const b = st.books[bookFor(st, pid)];
      const prev = b.items[b.items.length - 1] || null;
      task = { kind: kindAt(st.step), prev, suggest: st.step === 0 ? st.suggest[pid] : null };
    }
    return {
      phase: st.phase, step: st.step, steps: n, order: st.order,
      waiting: st.phase === 'play' ? st.order.filter((id) => !st.done[id]) : [],
      task,
      reveal: st.phase !== 'play' ? { book: st.rb, books: st.books.length, owner: st.books[st.rb].owner, items: st.books[st.rb].items.slice(0, st.ri), total: st.books[st.rb].items.length } : null,
      all: st.phase === 'end' ? st.books : null,
    };
  },
};
