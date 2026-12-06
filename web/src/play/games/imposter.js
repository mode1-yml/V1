import { esc, attr, seats, icon } from './common.js';
import { createPad } from '../draw.js';

function roleCard(c, v) {
  if (v.role === 'spectator') return '<div class="role"><p class="mono">Spectating</p></div>';
  if (v.role === 'imposter') return `<div class="role role--bad"><p class="mono">Your role</p><p class="role__big">You are the IMPOSTER</p><p>${v.hint ? `Category: <b>${esc(v.hint)}</b>. Blend in!` : 'Blend in, and listen closely to work out the word.'}</p>${v.imposters?.length > 1 ? `<p class="small">Fellow imposter: ${v.imposters.filter((id) => id !== c.me).map((id) => c.chip(id)).join(' ')}</p>` : ''}</div>`;
  return `<div class="role"><p class="mono">Secret word · ${esc(v.cat)}</p><p class="role__big">${esc(v.word)}</p><p class="small">Give clues that prove you know it, without giving it away.</p></div>`;
}

export default {
  render(c) {
    const v = c.v;
    let html = `<div class="imp"><div class="imp__top">${roleCard(c, v)}<div class="imp__status">`;
    if (v.phase === 'clue') html += `<p class="mono label">Round ${Math.min(v.round, v.rounds)} of ${v.rounds}</p>${v.current === c.me ? `<p class="turn is-me">Your turn: ${v.sketch ? 'draw ONE stroke' : 'give a one-word clue'}!</p>` : `<p class="turn">${c.chip(v.current)} is ${v.sketch ? 'drawing' : 'thinking of a clue'}…</p>`}`;
    if (v.phase === 'vote') html += `<p class="turn">${icon('vote')} Who is the imposter? Discuss in chat, then vote.</p>`;
    if (v.phase === 'guess') html += v.accused === c.me ? '<p class="turn is-me">You were caught! Guess the secret word to steal the win.</p>' : `<p class="turn">${c.chip(v.accused)} was caught and is guessing the word…</p>`;
    if (v.phase === 'done') html += `<p class="turn">Imposter${v.imposters.length > 1 ? 's' : ''}: ${v.imposters.map((id) => c.chip(id)).join(' ')} · Word: <b>${esc(v.word)}</b>${v.guess ? ` · Their guess: “${esc(v.guess)}”` : ''}</p>`;
    html += '</div></div>';

    if (v.sketch) {
      html += `<div class="imp__canvas"><div data-slot="pad"></div><div class="imp__legend">${v.order.map((id) => `<span class="legend"><i style="--c:${v.colors[id]}"></i>${esc(c.member(id)?.name || '')}</span>`).join('')}</div></div>`;
    } else {
      html += `<div class="clues">${v.order.map((id) => `<div class="clues__col ${id === v.current ? 'is-turn' : ''}">${c.chip(id)}<ul>${v.clues.filter((k) => k.pid === id).map((k) => `<li>${esc(k.text)}</li>`).join('') || '<li class="muted">…</li>'}</ul></div>`).join('')}</div>`;
      if (v.phase === 'clue' && v.current === c.me) html += `<form class="inline-form" data-form='{"type":"clue"}' data-reset><input name="text" data-keep="clue" maxlength="30" placeholder="Your clue…" autocomplete="off" required autofocus /><button class="btn">Give clue</button></form>`;
    }
    if (v.phase === 'vote' && v.role !== 'spectator') {
      html += `<div class="vote">${v.order.filter((id) => id !== c.me).map((id) => `<button type="button" class="vote__btn ${v.myVote === id ? 'is-on' : ''}" data-act="${attr({ type: 'vote', target: id })}">${c.avatar(id, 44)}<span>${esc(c.member(id)?.name)}</span>${v.voted.includes(id) ? '<i class="tag">voted</i>' : ''}</button>`).join('')}</div><p class="small muted">${v.voted.length}/${v.order.length} votes in</p>`;
    }
    if (v.phase === 'guess' && v.accused === c.me) html += `<form class="inline-form" data-form='{"type":"guess"}'><input name="text" data-keep="guess" maxlength="40" placeholder="The secret word is…" required autofocus /><button class="btn">Guess</button></form>`;
    if (v.phase === 'done' && v.votes) html += `<ul class="votes">${Object.entries(v.votes).map(([a, b]) => `<li>${c.chip(a)} → ${c.chip(b)}</li>`).join('')}</ul>`;
    return html + '</div>';
  },
  after(body, c) {
    const v = c.v;
    if (!v.sketch) return;
    const pad = c.mount(body, 'pad', () => createPad({ tools: false, width: 5, onStroke: (s) => c.send({ type: 'clue', stroke: s }) }));
    const myTurn = v.phase === 'clue' && v.current === c.me;
    pad.setColor(v.colors[c.me] || '#111');
    pad.setEditable(myTurn);
    pad.setStrokes(v.clues.map((k) => k.stroke));
    pad.redraw();
  },
};
