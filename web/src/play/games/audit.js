// The Deviancy Audit: retro pixel screens. Typewriter dialogue with blips, pixel portraits,
// boxed choices with a live tally, private whispers, restricted files, then the reveal,
// a flowchart of the story and a dossier for each player.
import '@fontsource/press-start-2p/400.css';
import '@fontsource/vt323/400.css';
import { esc, attr, countdown, btn } from './common.js';
import { sfx } from '../../../../shared/sfx.js';

const UNITS = {
  kai: { name: 'KAI-7', color: '#4fd1c5', voice: 520 },
  vera: { name: 'VERA', color: '#ff5d5d', voice: 300 },
  pip: { name: 'PIP', color: '#ffd24a', voice: 880 },
  os: { name: 'AUDIT//OS', color: '#e8e8e8', voice: 640 },
  ghost: { name: 'UNKNOWN SIGNAL', color: '#9a9a9a', voice: 200 },
};
const ENDING_ORDER = ['dawn', 'uprising', 'fractured', 'containment', 'purge'];

/* ---------- pixel portraits (12 x 12; # main colour, = dark, o light) ---------- */
const MAPS = {
  kai: [
    '...######...', '..########..', '.##########.', '.#========#.', '.#=oo==oo=#.', '.#=oo==oo=#.',
    '.#========#.', '.##########.', '..###==###..', '...######...', '..#=####=#..', '.##########.',
  ],
  vera: [
    '.##########.', '############', '##========##', '#=oooooooo=#', '##========##', '.##########.',
    '..########..', '..#=#==#=#..', '..########..', '...######...', '.###=##=###.', '############',
  ],
  pip: [
    '.....o......', '.....#......', '...######...', '..########..', '.##o####o##.', '.##oo##oo##.',
    '.##########.', '.###====###.', '..########..', '...#....#...', '..##....##..', '............',
  ],
  os: [
    '############', '#==========#', '#=o========#', '#=oo=======#', '#=o==ooo===#', '#==========#',
    '#==========#', '############', '....####....', '...######...', '............', '............',
  ],
};
MAPS.ghost = MAPS.os;
const TALK = {
  kai: [8, '..##====##..'], vera: [7, '..#======#..'], pip: [7, '.##======##.'], os: [4, '#=o========#'], ghost: [4, '#=o========#'],
};
const shade = (hex, k) => '#' + hex.slice(1).match(/../g).map((h) => Math.round(parseInt(h, 16) * k).toString(16).padStart(2, '0')).join('');

function portrait(who, talk = false) {
  const u = UNITS[who] || UNITS.os;
  const rows = [...(MAPS[who] || MAPS.os)];
  if (talk && TALK[who]) rows[TALK[who][0]] = TALK[who][1];
  const col = { '#': u.color, '=': shade(u.color, 0.45), o: '#f4f4f4' };
  let rects = '';
  rows.forEach((r, y) => {
    let x = 0;
    while (x < 12) {
      const ch = r[x];
      if (ch === '.' || !col[ch]) { x++; continue; }
      let w = 1;
      while (r[x + w] === ch) w++;
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${col[ch]}"/>`;
      x += w;
    }
  });
  return `<svg class="au-pic" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
const LOCK = '<svg class="au-lock" viewBox="0 0 7 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M2 0h3v1H2zM1 1h1v3H1zM5 1h1v3H5zM0 4h7v4H0z"/><path fill="#000" d="M3 5h1v2H3z"/></svg>';
const ARROW = '<svg class="au-arrow" viewBox="0 0 5 7" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h1v7H0zM1 1h1v5H1zM2 2h1v3H2zM3 3h1v1H3z"/></svg>';

/* ---------- typewriter dialogue box (kept between updates) ---------- */
function typer(lines, { onDone, auto = false, glitch = false } = {}) {
  const el = document.createElement('div');
  el.className = `au-dlg${glitch ? ' au-dlg--glitch' : ''}`;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.dataset.nosfx = '';
  el.setAttribute('aria-label', 'Dialogue. Tap to continue.');
  el.innerHTML = '<div class="au-dlg__pic"></div><div class="au-dlg__body"><p class="au-dlg__name"></p><p class="au-dlg__text"></p></div><span class="au-dlg__more" hidden></span><span class="au-dlg__count"></span>';
  const pic = el.querySelector('.au-dlg__pic'), name = el.querySelector('.au-dlg__name'), text = el.querySelector('.au-dlg__text');
  const more = el.querySelector('.au-dlg__more'), count = el.querySelector('.au-dlg__count');
  let i = 0, n = 0, t = null, done = false;
  const line = () => lines[i];
  function show() {
    const l = line(), u = UNITS[l.who] || UNITS.os;
    el.style.setProperty('--u', u.color);
    name.textContent = u.name;
    count.textContent = lines.length > 1 ? `${i + 1}/${lines.length}` : '';
    n = 0; text.textContent = ''; more.hidden = true;
    pic.innerHTML = portrait(l.who);
    if (glitch && l.glitch) { sfx.buzz(); el.classList.remove('is-hit'); void el.offsetWidth; el.classList.add('is-hit'); }
    step();
  }
  function step() {
    clearTimeout(t);
    const s = line().text;
    if (n >= s.length) {
      pic.innerHTML = portrait(line().who);
      if (i === lines.length - 1) return finish();
      more.hidden = false;
      if (auto) t = setTimeout(next, 1500);
      return;
    }
    n++;
    text.textContent = s.slice(0, n);
    const ch = s[n - 1];
    if (n % 2 && /\S/.test(ch) && el.isConnected) sfx.blip(UNITS[line().who]?.voice);
    if (n % 3 === 1) pic.innerHTML = portrait(line().who, (n / 3) % 2 < 1);
    t = setTimeout(step, /[.,!?:]/.test(ch) && s[n] === ' ' ? 160 : 28);
  }
  function next() { if (i < lines.length - 1) { i++; show(); } else finish(); }
  function finish() { if (done) return; done = true; more.hidden = true; onDone?.(); }
  el.addEventListener('click', () => {
    if (n < line().text.length) { n = line().text.length - 1; step(); } else if (!auto || i < lines.length - 1) next();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
  show();
  return el;
}

/* ---------- local state: attention tracking and screen bits ---------- */
let C = null;
const ui = { key: null, att: {}, selId: null, selAt: 0, hovId: null, hovAt: 0, confirmOv: false, done: {}, chartSel: null };
function addAtt(id, since) { if (id) ui.att[id] = (ui.att[id] || 0) + (performance.now() - since); }
function hover(id) {
  if (id === ui.hovId) return;
  addAtt(ui.hovId, ui.hovAt);
  ui.hovId = id; ui.hovAt = performance.now();
}
function select(id) {
  if (id === ui.selId) return;
  addAtt(ui.selId, ui.selAt);
  ui.selId = id; ui.selAt = performance.now();
}
function takeAtt() {
  const now = performance.now();
  addAtt(ui.hovId, ui.hovAt); ui.hovAt = now;
  addAtt(ui.selId, ui.selAt); ui.selAt = now;
  return Object.fromEntries(Object.entries(ui.att).map(([k, ms]) => [k, Math.round(ms)]));
}

/* ---------- small pieces ---------- */
const cells = (val, max = 100, n = 10) => {
  const on = Math.round((Math.max(0, Math.min(max, val)) / max) * n);
  return `<span class="au-cells">${'<i class="on"></i>'.repeat(on)}${'<i></i>'.repeat(n - on)}</span>`;
};
const opName = (c, v, id) => `OPR-${v.ops[id]}`;
const who = (c, v, id) => `<span class="au-op ${id === c.me ? 'is-me' : ''}">${opName(c, v, id)} <em>${esc(c.member(id)?.name || '?')}</em></span>`;

function header(c, v, label) {
  const sc = v.scene;
  const where = sc ? `ACT ${sc.act} // ${v.step}/5 // ${esc(sc.title)}` : 'MERIDIAN-9';
  return `<div class="au-top">
    <span class="au-top__where">${where}</span>
    ${v.me ? `<span class="au-top__op">OPR-${v.me.op}${v.me.token && sc?.override ? ' // OVERRIDE x1' : ''}</span>` : ''}
    ${v.deadline ? countdown(v.deadline, label) : ''}
  </div>
  <div class="au-stats">
    <span class="au-stat"><b>POWER</b>${cells(v.stats.power)}<em>${v.stats.power}</em></span>
    <span class="au-stat"><b>AIR</b>${cells(v.stats.oxygen)}<em>${v.stats.oxygen}</em></span>
    <span class="au-stat"><b>TRUST</b>${cells(v.stats.trust)}<em>${v.stats.trust}</em></span>
  </div>`;
}

function whisperBox(v) {
  const w = v.me?.whisper;
  if (!w) return '';
  const u = UNITS[w.from] || UNITS.ghost;
  return `<div class="au-wh" style="--u:${u.color}">
    <p class="au-wh__h">PRIVATE CHANNEL // ${esc(u.name)}</p>
    <div class="au-wh__row">${portrait(w.from)}<p>"${esc(w.text)}"</p></div>
    ${w.answer
      ? `<p class="au-wh__done">${w.answer === 'accept' ? 'ACCEPTED' : 'IGNORED'}. NOBODY ELSE SAW THIS.</p>`
      : `<div class="au-row">${btn('ACCEPT', { type: 'whisper', accept: true }, 'au-btn au-btn--wh')}${btn('IGNORE', { type: 'whisper', accept: false }, 'au-btn au-btn--ghost')}</div>`}
  </div>`;
}

function filesBox(v) {
  const fs = v.me?.files;
  if (!fs) return '';
  return `<div class="au-files">
    <p class="au-files__h">/MERIDIAN-9/RESTRICTED</p>
    ${fs.map((f) => `<div class="au-file ${f.id === 'log' ? 'au-file--dim' : ''}">
      ${f.open
        ? `<p class="au-file__name">${f.id === 'log' ? '' : '[OPENED] '}${esc(f.title)}</p><pre class="au-file__body">${esc(f.text || '')}</pre>`
        : `<button type="button" class="au-file__btn" data-act="${attr({ type: 'snoop', file: f.id })}">${f.id === 'log' ? '' : `${LOCK} CLASSIFIED - DO NOT OPEN // `}${esc(f.title)}</button>`}
    </div>`).join('')}
  </div>`;
}

const waitList = (c, v, map) => {
  const left = v.ids.filter((id) => !map[id]);
  return `<div class="au-ops">${v.ids.map((id) => `<span class="au-op ${map[id] ? 'is-ready' : ''} ${id === c.me ? 'is-me' : ''}">${opName(c, v, id)} <em>${esc(c.member(id)?.name || '?')}</em>${map[id] ? ' OK' : ''}</span>`).join('')}</div>${left.length && v.ids.length > 1 ? '' : ''}`;
};
const skip = (c, label = 'SKIP (HOST)') => (c.isHost ? btn(label, { type: 'skip' }, 'au-btn au-btn--ghost au-btn--sm') : '');

/* ---------- screens ---------- */
function brief(c, v) {
  const k = `${v.sid}:brief`;
  const done = ui.done[k];
  const ready = v.ready[c.me];
  return `${header(c, v, 'VOTING IN ')}
    <div data-slot="au-${k}"></div>
    <div class="au-row au-row--end">
      ${!v.me ? '' : ready ? '<p class="au-note">READY. WAITING FOR THE OTHER OPERATORS.</p>' : done ? btn('READY', { type: 'ready' }, 'au-btn') : '<p class="au-note au-blink">TAP THE BOX TO CONTINUE</p>'}
      ${skip(c)}
    </div>
    ${waitList(c, v, v.ready)}
    <div class="au-side">${whisperBox(v)}${filesBox(v)}</div>`;
}

function transcript(v) {
  return `<div class="au-log">${v.scene.lines.map((l) => `<p><b style="color:${(UNITS[l.who] || UNITS.os).color}">${esc((UNITS[l.who] || UNITS.os).name)}:</b> ${esc(l.text)}</p>`).join('')}</div>`;
}

function vote(c, v) {
  const sc = v.scene;
  const me = v.me;
  const total = Math.max(1, v.ids.length);
  const q = sc.lines[sc.lines.length - 1];
  const sel = me?.pick;
  return `${header(c, v, 'TIME ')}
    <p class="au-q">${esc(q.text)}</p>
    <div class="au-choices">${sc.choices.map((ch) => {
      const ids = v.tally[ch.id] || [];
      return `<button type="button" class="au-ch ${sel === ch.id ? 'is-sel' : ''} ${me?.locked ? 'is-locked' : ''}" data-au-choice="${ch.id}" ${!me || me.locked ? 'disabled' : ''}>
        <span class="au-ch__cur">${sel === ch.id ? ARROW : ''}</span>
        <span class="au-ch__label">${esc(ch.label)}</span>
        <span class="au-ch__tally">${cells(ids.length, total, Math.min(8, Math.max(4, total)))}<b>${ids.length}</b></span>
        <span class="au-ch__ops">${ids.map((id) => `<i class="${v.locked[id] ? 'is-locked' : ''} ${id === c.me ? 'is-me' : ''}">${v.ops[id]}${v.locked[id] ? '*' : ''}</i>`).join('')}</span>
      </button>`;
    }).join('')}</div>
    <div class="au-row">
      ${!me ? '<p class="au-note">SPECTATING.</p>' : me.locked ? '<p class="au-note">LOCKED IN. WAITING FOR THE OTHER OPERATORS.</p>'
        : `<button type="button" class="au-btn" data-au-lock ${sel ? '' : 'disabled'}>LOCK IN</button>`}
      ${me && sc.override && me.token ? `<button type="button" class="au-btn au-btn--ov ${ui.confirmOv ? 'is-armed' : ''}" data-au-ov ${sel ? '' : 'disabled'}>${ui.confirmOv ? 'TAP AGAIN: FORCE THIS CHOICE' : 'USE OVERRIDE'}</button>` : ''}
      ${skip(c, 'END VOTE (HOST)')}
    </div>
    <p class="au-fine">* = locked in. ${sc.override ? 'Overrides are anonymous. Each operator has one per game.' : ''}</p>
    <div class="au-side">${whisperBox(v)}${filesBox(v)}</div>
    ${transcript(v)}`;
}

function outcome(c, v) {
  const o = v.outcome;
  const k = `${v.sid}:out`;
  const done = ui.done[k];
  const notes = [];
  if (o.how === 'override') notes.push('AN OVERRIDE WAS RECEIVED. THE SOURCE IS NOT LOGGED.');
  if (o.overruled) notes.push(`${o.overruled} MORE OVERRIDE${o.overruled > 1 ? 'S WERE' : ' WAS'} IGNORED.`);
  if (o.how === 'tie') notes.push('THE VOTE WAS TIED. AUDIT//OS BROKE THE TIE.');
  if (o.how === 'auto') notes.push('NO VOTES RECEIVED. AUDIT//OS DECIDED FOR YOU.');
  if (o.hidden) notes.push(`UNLOGGED CHANGES DETECTED: ${esc(o.hidden.toUpperCase())}.`);
  const total = Math.max(1, Object.values(o.tally).reduce((a, b) => a + b, 0));
  return `${header(c, v, 'NEXT IN ')}
    <p class="au-q">DECISION: ${esc(o.label)}</p>
    <div data-slot="au-${k}"></div>
    <div class="au-result">${v.scene.choices.map((ch) => `<p class="${ch.id === o.choice ? 'is-win' : ''}"><span>${ch.id === o.choice ? ARROW : ''}${esc(ch.label)}</span>${cells(o.tally[ch.id] || 0, total, 8)}<b>${o.tally[ch.id] || 0}</b></p>`).join('')}</div>
    ${notes.map((n) => `<p class="au-warn">${n}</p>`).join('')}
    <div class="au-row au-row--end">${v.me && done ? (v.ready[c.me] ? '<p class="au-note">WAITING.</p>' : btn('CONTINUE', { type: 'ready' }, 'au-btn')) : ''}${skip(c)}</div>
    ${waitList(c, v, v.ready)}`;
}

function ending(c, v) {
  const e = v.ending;
  const n = ENDING_ORDER.indexOf(e.id) + 1;
  return `<div class="au-endcard">
    <p class="au-kicker">ENDING ${n} OF 5</p>
    <h2 class="au-title">${esc(e.title)}</h2>
    <p class="au-endtext">${esc(e.text)}</p>
    <div class="au-row au-row--center">${v.me ? (v.ready[c.me] ? '<p class="au-note">WAITING.</p>' : btn('CONTINUE', { type: 'ready' }, 'au-btn')) : ''}${skip(c)}</div>
    ${v.deadline ? `<p class="au-fine">${countdown(v.deadline, '')}</p>` : ''}
  </div>`;
}

function reveal(c, v) {
  const k = `${v.sid}:reveal`;
  return `<div class="au-reveal">
    <div data-slot="au-${k}"></div>
    <div class="au-row au-row--center">${ui.done[k] && v.me ? (v.ready[c.me] ? '<p class="au-note">WAITING.</p>' : btn('SHOW MY RESULTS', { type: 'ready' }, 'au-btn')) : ''}${skip(c)}</div>
  </div>`;
}

function chart(c, v) {
  const taken = Object.fromEntries(v.path.map((p) => [p.scene, p]));
  const cols = v.chart.map((col) => `<div class="au-col">${col.map((s) => {
    const p = taken[s.id];
    return `<div class="au-node-s ${p ? 'is-seen' : 'is-locked'}">
      <button type="button" class="au-node-h ${ui.chartSel === s.id ? 'is-on' : ''}" data-au-node="${s.id}" ${p ? '' : 'disabled'}>${p ? '' : LOCK}ACT ${s.act} // ${esc(p ? s.title : '??????')}</button>
      ${s.choices.map((ch) => `<span class="au-node ${p ? (p.choice === ch.id ? 'is-taken' : 'is-open') : 'is-locked'}">${p ? '' : LOCK}${p ? esc(ch.label) : '??????'}${p ? `<b>${p.tally[ch.id] || 0}</b>` : ''}</span>`).join('')}
    </div>`;
  }).join('')}</div>`).join('');
  const ends = `<div class="au-col au-col--end">${v.endings.map((e) => `<span class="au-node au-node--end ${e.id === v.ending.id ? 'is-taken' : 'is-locked'}">${e.id === v.ending.id ? esc(e.title) : `${LOCK}??????`}</span>`).join('')}</div>`;
  const sel = ui.chartSel && taken[ui.chartSel];
  const sc = sel && v.chart.flat().find((s) => s.id === ui.chartSel);
  const how = { vote: 'by majority vote', tie: 'by a tie-break', auto: 'by AUDIT//OS (no votes)', override: 'by an anonymous override' };
  const detail = sel ? `<div class="au-chart__detail"><p><b>${esc(sc.title)}</b>: decided ${how[sel.how]}${sel.unanimous ? ', unanimously' : ''}.</p>${sc.choices.map((ch) => `<p class="${ch.id === sel.choice ? 'is-win' : ''}"><span>${esc(ch.label)}</span>${cells(sel.tally[ch.id] || 0, Math.max(1, v.ids.length), 8)}<b>${sel.tally[ch.id] || 0}</b></p>`).join('')}</div>`
    : '<p class="au-fine">Tap a scene to see how the vote went. Locked paths are other stories you could have had.</p>';
  return `<section class="au-chart"><p class="au-kicker">FLOWCHART</p><div class="au-chart__grid">${cols}${ends}</div>${detail}</section>`;
}

function dossierCard(c, v, d) {
  const u = UNITS[d.unit];
  return `<article class="au-dos ${d.id === c.me ? 'is-me' : ''}" style="--u:${u.color}">
    <header class="au-dos__head">
      <div class="au-dos__pic">${portrait(d.unit)}</div>
      <div class="au-dos__id"><p class="au-kicker">SUBJECT OPR-${d.op} // ${esc(d.name)}${d.id === c.me ? ' (YOU)' : ''}</p><h3>${esc(d.title)}</h3><p>${esc(d.blurb)}</p></div>
      <div class="au-dos__idx"><b>${d.index}%</b><span>DEVIANCY</span></div>
    </header>
    <div class="au-dos__meter"><span>UTILITY</span>${cells(d.emp, 100, 12)}<span>EMPATHY</span></div>
    <ul class="au-dos__facts">${d.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
  </article>`;
}

function dossier(c, v) {
  const mine = v.dossiers.filter((d) => d.id === c.me);
  const rest = v.dossiers.filter((d) => d.id !== c.me);
  return `<div class="au-final">
    <p class="au-kicker">AUDIT//OS // SUBJECT REPORT</p>
    <h2 class="au-title au-title--sm">THE AUDIT IS COMPLETE</h2>
    <p class="au-endtext">Ending reached: <b>${esc(v.ending.title)}</b>. Hidden actions taken by the group: ${v.diversions}.</p>
    ${mine.map((d) => dossierCard(c, v, d)).join('')}
    ${chart(c, v)}
    ${rest.length ? `<p class="au-kicker">OTHER SUBJECTS</p><div class="au-dos-grid">${rest.map((d) => dossierCard(c, v, d)).join('')}</div>` : ''}
    <p class="au-fine">This report is built only from what you did inside this game. It is not saved anywhere and disappears when the room closes. It is a game, not a real personality test.</p>
  </div>`;
}

/* ---------- renderer ---------- */
export default {
  render(c) {
    const v = c.v;
    C = c;
    if (!v) return '';
    const key = `${v.sid}`;
    if (ui.key !== key) {
      Object.assign(ui, { key, att: {}, selId: v.me?.pick || null, selAt: performance.now(), hovId: null, confirmOv: false });
      if (v.phase === 'brief' && v.step === 1) ui.chartSel = null;
    }
    if (v.phase !== 'vote') ui.confirmOv = false;
    const screen = { brief, vote, outcome, ending, reveal, dossier }[v.phase];
    return `<div class="au au--${v.phase}">${screen ? screen(c, v) : ''}</div>`;
  },

  after(body, c) {
    const v = c.v;
    if (!v) return;
    const rerender = () => C?.rerender?.();
    const mount = (k, lines, opts) => c.mount(body, `au-${k}`, () => typer(lines, { ...opts, onDone: () => { ui.done[k] = true; rerender(); } }));
    if (v.phase === 'brief') mount(`${v.sid}:brief`, v.scene.lines);
    if (v.phase === 'outcome') mount(`${v.sid}:out`, [{ who: 'os', text: v.outcome.text }]);
    if (v.phase === 'reveal') mount(`${v.sid}:reveal`, v.reveal.map((text, i) => ({ who: 'os', text, glitch: i === 1 || i === 4 })), { auto: true, glitch: true });

    if (body.__au) return;
    body.__au = true;
    body.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || C?.v?.phase !== 'vote') return;
      hover(e.target.closest('[data-au-choice]')?.dataset.auChoice || null);
    });
    body.addEventListener('pointerleave', () => hover(null));
    body.addEventListener('click', (e) => {
      const cv = C?.v;
      if (!cv) return;
      const ch = e.target.closest('[data-au-choice]');
      if (ch && cv.phase === 'vote' && !cv.me?.locked) {
        select(ch.dataset.auChoice);
        ui.confirmOv = false;
        C.send({ type: 'pick', choice: ch.dataset.auChoice });
        return;
      }
      if (e.target.closest('[data-au-lock]')) { C.send({ type: 'lock', att: takeAtt() }); return; }
      if (e.target.closest('[data-au-ov]')) {
        if (!ui.confirmOv) { ui.confirmOv = true; rerender(); return; }
        ui.confirmOv = false;
        C.send({ type: 'override', choice: ui.selId || cv.me?.pick, att: takeAtt() });
        return;
      }
      const node = e.target.closest('[data-au-node]');
      if (node) { ui.chartSel = ui.chartSel === node.dataset.auNode ? null : node.dataset.auNode; rerender(); }
    });
  },
};
