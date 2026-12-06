import { esc, attr, countdown } from './common.js';
import { createPad } from '../draw.js';

let current = null;
export default {
  render(c) {
    const v = c.v;
    const ranked = Object.entries(v.points).sort((a, b) => b[1] - a[1]);
    let top;
    if (v.phase === 'choose') top = v.isDrawer ? `<p class="turn is-me">Pick a word to draw:</p><div class="choices">${v.choices.map((w) => `<button type="button" class="btn" data-act="${attr({ type: 'choose', word: w })}">${esc(w)}</button>`).join('')}</div>` : `<p class="turn">${c.chip(v.drawer)} is choosing a word…</p>`;
    else if (v.phase === 'draw') top = `<div class="sr__word"><span class="mono">${v.isDrawer ? 'Draw this' : v.word ? 'You got it!' : 'Guess the word'}</span><b class="sr__mask">${esc(v.word || v.mask)}</b>${v.word ? '' : `<small class="mono">${v.mask.replace(/ /g, '').length} letters</small>`}</div>${countdown(v.deadline, '⏱ ')}`;
    else top = `<p class="turn">The word was <b>${esc(v.word)}</b></p>`;
    return `<div class="sr">
      <div class="sr__top"><p class="mono label">Turn ${Math.min(v.turn, v.turns)} of ${v.turns} · Artist: ${c.chip(v.drawer)}</p>${top}</div>
      <div class="sr__main"><div data-slot="sr-${v.turn}"></div>
        <ol class="sr__rank">${ranked.map(([id, p]) => `<li class="${v.guessed.includes(id) ? 'is-got' : ''} ${id === v.drawer ? 'is-drawer' : ''}">${c.avatar(id, 28)}<span>${esc(c.member(id)?.name)}</span><b>${p}</b>${id === v.drawer ? '✏️' : v.guessed.includes(id) ? '✅' : ''}</li>`).join('')}</ol>
      </div>
      ${v.phase === 'draw' && !v.isDrawer && !v.word ? `<form class="inline-form" id="srGuess"><input name="g" data-keep="srg" maxlength="40" placeholder="Type your guess…" autocomplete="off" autofocus /><button class="btn">Guess</button></form><p class="small muted">Guesses also work from the chat box.</p>` : ''}
    </div>`;
  },
  after(body, c) {
    const v = c.v;
    const pad = c.mount(body, `sr-${v.turn}`, () => createPad({
      tools: true,
      onStroke: (s) => c.send({ type: 'stroke', stroke: s }),
      onLive: (s) => c.send({ type: 'live', stroke: s }),
      onUndo: () => c.send({ type: 'undo' }),
      onClear: () => c.send({ type: 'clear' }),
    }));
    current = { pad, v };
    const canDraw = v.isDrawer && v.phase === 'draw';
    pad.setEditable(canDraw);
    pad.el.classList.toggle('no-tools', !canDraw);
    if (!v.isDrawer) pad.setStrokes(v.strokes);
    const f = body.querySelector('#srGuess');
    if (f) f.onsubmit = (e) => { e.preventDefault(); const val = f.g.value.trim(); if (val) c.chat(val); f.g.value = ''; };
  },
  fx(type, data) {
    if (!current || current.v.isDrawer) return;
    if (type === 'stroke') current.pad.add(data);
    if (type === 'live') current.pad.live(data);
  },
};
