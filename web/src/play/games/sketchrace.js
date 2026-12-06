import { esc, attr, countdown, icon } from './common.js';
import { createPad } from '../draw.js';

const LEVEL = { easy: ['Easy', '×1'], medium: ['Medium', '×1.25'], hard: ['Hard', '×1.5'] };
const THEME_NAMES = { mixed: 'Anything', animals: 'Animals', food: 'Food & drinks', home: 'Around the house', places: 'Places', actions: 'Actions', nature: 'Nature', sports: 'Sports & games', jobs: 'Jobs & people', fantasy: 'Fantasy', popculture: 'Pop culture', science: 'Science & space', holidays: 'Holidays', india: 'Indian life', kids: 'Super easy' };

let current = null;
let actx = null;
function ding(up = true) {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(up ? 660 : 440, actx.currentTime);
    o.frequency.exponentialRampToValueAtTime(up ? 1320 : 330, actx.currentTime + 0.18);
    g.gain.setValueAtTime(0.12, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.35);
    o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.36);
  } catch {}
}

const turnKey = (v) => `sr-${v.round}-${v.drawer}`;

function wordBox(v) {
  if (v.phase !== 'draw' && v.phase !== 'reveal') return '';
  const lvl = v.level ? `<span class="sr__lvl sr__lvl--${v.level}">${LEVEL[v.level][0]} ${LEVEL[v.level][1]}</span>` : '';
  if (v.word) return `<div class="sr__word"><span class="mono">${v.isDrawer ? 'Draw this' : v.phase === 'reveal' ? 'The word was' : 'You got it!'}</span><b class="sr__mask is-known">${esc(v.word)}</b>${lvl}</div>`;
  if (!v.mask) return `<div class="sr__word"><span class="mono">Hidden word</span><b class="sr__mask">? ? ?</b>${lvl}</div>`;
  return `<div class="sr__word"><span class="mono">Guess the word</span><b class="sr__mask" aria-label="${v.lengths.join(' and ')} letters">${[...v.mask].map((ch) => (ch === ' ' ? '<i class="gap"></i>' : `<i>${ch === '_' ? '' : esc(ch)}</i>`)).join('')}</b><small class="mono">${v.lengths.join(' + ')} letters</small>${lvl}</div>`;
}

function overlay(v, c) {
  if (v.phase === 'prep') return `<div class="sr__over"><div class="sr__spin"></div><p>${v.source === 'loading' ? `${icon('sparkle')} Gemini is picking <b>${esc(THEME_NAMES[v.theme] || 'fresh')}</b> words…` : 'Getting ready…'}</p></div>`;
  if (v.phase === 'choose') {
    if (v.isDrawer) return `<div class="sr__over"><p class="sr__over-title">Choose a word to draw</p><div class="sr__choices">${v.choices.map((ch, i) => `<button type="button" class="sr__choice sr__choice--${ch.level}" data-act="${attr({ type: 'choose', i })}"><small>${LEVEL[ch.level][0]} · ${LEVEL[ch.level][1]} points</small><b>${esc(ch.word)}</b></button>`).join('')}</div><p class="small">${countdown(v.deadline, 'Auto-pick in ')}</p></div>`;
    return `<div class="sr__over"><p>${c.chip(v.drawer)} is choosing a word…</p><p class="small">${countdown(v.deadline, '')}</p></div>`;
  }
  if (v.phase === 'reveal' && v.gains) {
    const rows = Object.entries(v.gains).sort((a, b) => b[1] - a[1]);
    const missed = v.players.filter((id) => v.gains[id] == null && id !== v.drawer);
    return `<div class="sr__over sr__over--reveal"><p class="sr__over-title">The word was <b>${esc(v.word)}</b></p>
      <ul class="sr__gains">${rows.map(([id, g]) => `<li>${c.avatar(id, 26)}<span>${esc(c.member(id)?.name)}${id === v.drawer ? ` ${icon('pencil')}` : ''}</span><b>+${g}</b></li>`).join('')}${missed.map((id) => `<li class="is-miss">${c.avatar(id, 26)}<span>${esc(c.member(id)?.name)}</span><b>+0</b></li>`).join('')}</ul>
      ${rows.length ? '' : '<p class="small">Nobody got it this time!</p>'}</div>`;
  }
  return '';
}

function podium(v, c) {
  const ranked = Object.entries(v.points).sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return `<div class="sr__podium">${order.map(([id, p]) => {
    const place = ranked.findIndex(([x]) => x === id) + 1;
    return `<div class="pod pod--${place}">${c.avatar(id, place === 1 ? 84 : 64)}<b>${esc(c.member(id)?.name)}</b><span class="mono">${p} pts</span><div class="pod__block">${place}</div></div>`;
  }).join('')}</div>
  <ol class="sr__final">${ranked.slice(3).map(([id, p], i) => `<li><span class="mono">#${i + 4}</span>${c.avatar(id, 24)} ${esc(c.member(id)?.name)} <b>${p}</b></li>`).join('')}</ol>`;
}

export default {
  render(c) {
    const v = c.v;
    if (v.phase === 'end') return `<div class="sr"><p class="mono label">Final scores</p>${podium(v, c)}</div>`;
    const ranked = Object.entries(v.points).filter(([id]) => v.players.includes(id)).sort((a, b) => b[1] - a[1]);
    const canGuess = v.phase === 'draw' && !v.isDrawer && !v.word && v.players.includes(c.me);
    const canRate = (v.phase === 'draw' || v.phase === 'reveal') && !v.isDrawer && v.players.includes(c.me);
    const rateBox = canRate ? `<div class="sr__rate"><button type="button" class="sr__thumb ${v.myRate > 0 ? 'is-on' : ''}" data-act="${attr({ type: 'rate', v: 1 })}" aria-label="Like this drawing">${icon('up')} <b>${v.likes}</b></button><button type="button" class="sr__thumb ${v.myRate < 0 ? 'is-on' : ''}" data-act="${attr({ type: 'rate', v: -1 })}" aria-label="Dislike this drawing">${icon('down')} <b>${v.dislikes}</b></button></div>` : (v.likes || v.dislikes) ? `<div class="sr__rate"><span class="sr__thumb">${icon('up')} <b>${v.likes}</b></span><span class="sr__thumb">${icon('down')} <b>${v.dislikes}</b></span></div>` : '';
    return `<div class="sr">
      <div class="sr__top">
        <div class="sr__clock">${v.phase === 'draw' ? countdown(v.deadline, '') : '<span class="countdown"><b>–</b></span>'}<small class="mono">Round ${v.round}/${v.rounds}</small></div>
        ${wordBox(v)}
        <p class="mono sr__src">${v.source === 'ai' ? `${icon('sparkle')} Words by Gemini` : v.source === 'loading' ? '' : 'Built-in words'} · ${esc(THEME_NAMES[v.theme] || '')}</p>
      </div>
      <div class="sr__main">
        <ol class="sr__rank">${ranked.map(([id, p], i) => `<li class="${v.guessed.includes(id) ? 'is-got' : ''} ${id === v.drawer ? 'is-drawer' : ''} ${id === c.me ? 'is-me' : ''}"><span class="mono sr__pos">#${i + 1}</span>${c.avatar(id, 30)}<span class="sr__who"><b>${esc(c.member(id)?.name)}</b><small>${p} pts</small></span>${id === v.drawer ? `<i class="sr__tag">${icon('pencil')}</i>` : v.guessed.includes(id) ? `<i class="sr__tag is-got">${icon('check')}</i>` : ''}</li>`).join('')}</ol>
        <div class="sr__stage"><div data-slot="${turnKey(v)}"></div>${overlay(v, c)}<div class="sr__floats" aria-hidden="true"></div>${rateBox ? `<div class="sr__rate-over">${rateBox}</div>` : ''}</div>
      </div>
      <div class="sr__bottom">
        ${canGuess ? `<form class="inline-form sr__guess" id="srGuess"><input name="g" data-keep="srg" maxlength="40" placeholder="Type your guess here…" autocomplete="off" autofocus aria-label="Your guess" /><button class="btn">Guess</button></form>` : v.phase === 'draw' && v.isDrawer ? '<p class="small muted">Draw the word! Players who guessed can chat with you privately. Shortcuts: B brush, F fill, E eraser, Ctrl+Z undo.</p>' : v.phase === 'draw' && v.word ? '<p class="small muted">Nice! Your chat messages now go only to the artist and others who guessed.</p>' : ''}
        ${rateBox}
      </div>
    </div>`;
  },
  after(body, c) {
    const v = c.v;
    if (v.phase === 'end') { current = null; return; }
    const pad = c.mount(body, turnKey(v), () => createPad({
      tools: true,
      full: true,
      onStroke: (s) => c.send({ type: 'stroke', stroke: s }),
      onLive: (s) => c.send({ type: 'live', stroke: s }),
      onUndo: () => c.send({ type: 'undo' }),
      onClear: () => c.send({ type: 'clear' }),
    }));
    current = { pad, v, body, c };
    const canDraw = v.isDrawer && v.phase === 'draw';
    pad.setEditable(canDraw);
    pad.el.classList.toggle('no-tools', !canDraw);
    if (!v.isDrawer || v.phase !== 'draw') pad.setStrokes(v.strokes);
    const f = body.querySelector('#srGuess');
    if (f) f.onsubmit = (e) => { e.preventDefault(); const val = f.g.value.trim(); if (val) c.chat(val); f.g.value = ''; f.g.focus(); };
  },
  fx(type, data, c) {
    if (!current) return;
    if (type === 'guessed') { ding(true); return; }
    if (type === 'rate') {
      const box = current.body.querySelector('.sr__floats');
      if (!box) return;
      const el = document.createElement('span');
      el.innerHTML = icon(data.v > 0 ? 'up' : 'down');
      el.style.left = `${10 + Math.random() * 80}%`;
      box.append(el);
      setTimeout(() => el.remove(), 1600);
      return;
    }
    if (current.v.isDrawer) return;
    if (type === 'stroke') current.pad.add(data);
    if (type === 'live') current.pad.live(data);
  },
};
