import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/jetbrains-mono';
import '../styles/play.css';
import { io } from 'socket.io-client';
import { GAME_META, metaById } from '../../../shared/games-meta.js';
import { ICONS, COLORS, esc, attr, toast, chip, avatar } from './ui.js';
import { RENDERERS } from './games/index.js';

/* ---------------- identity ---------------- */
const store = {
  get pid() {
    let id = localStorage.getItem('mm.pid');
    if (!id) { id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32); localStorage.setItem('mm.pid', id); }
    return id;
  },
  get profile() { try { return JSON.parse(localStorage.getItem('mm.profile')); } catch { return null; } },
  set profile(p) { localStorage.setItem('mm.profile', JSON.stringify(p)); },
};

const main = document.getElementById('main');
const params = new URLSearchParams(location.search);
const pathCode = location.pathname.match(/^\/play\/([A-Za-z0-9]{4})/)?.[1];
let wantRoom = (pathCode || params.get('room') || '').toUpperCase() || null;
let wantGame = metaById[params.get('game')] ? params.get('game') : null;

let snap = null; // latest room snapshot
let offset = 0; // server clock - client clock
let screen = 'home';
let editingProfile = false;
const persisted = new Map(); // DOM nodes that survive re-renders (canvases, typing areas)
let persistedFor = null;

const socket = io({ auth: { pid: store.pid, profile: store.profile || {} }, autoConnect: false });

function send(event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res = {}) => { if (res.error) toast(res.error, 'is-error'); resolve(res); });
  });
}
export const act = (msg) => send('act', msg);

socket.on('room', (s) => {
  snap = s;
  offset = s.now - Date.now();
  if (screen !== 'room') { screen = 'room'; history.replaceState(null, '', `/play/${s.code}`); }
  render();
});
socket.on('fx', ({ type, data }) => {
  if (type === 'toast') { if (!data.to || data.to === store.pid) toast(data.text); return; }
  const r = snap?.game && RENDERERS[snap.gameId];
  r?.fx?.(type, data, ctx());
});
socket.on('kicked', () => { snap = null; screen = 'home'; toast('You were removed from the room.', 'is-error'); history.replaceState(null, '', '/play'); render(); });
socket.on('connect', () => { if (snap?.code) send('room:join', snap.code); });
socket.on('disconnect', () => toast('Connection lost. Reconnecting…', 'is-error'));

/* ---------------- shared render context ---------------- */
function member(id) { return snap?.members.find((m) => m.id === id) || snap?.game?.players.find((p) => p.id === id) || null; }
function ctx() {
  return {
    v: snap.game?.view, snap, me: store.pid, isHost: snap.hostId === store.pid,
    send: act, member, chip: (id, extra) => chip(member(id), extra), avatar: (id, s) => avatar(member(id), s),
    persist(key, make) { if (!persisted.has(key)) persisted.set(key, make()); return persisted.get(key); },
    drop(key) { persisted.delete(key); },
    mount(body, key, make) {
      if (!persisted.has(key)) persisted.set(key, make());
      const obj = persisted.get(key);
      const slot = body.querySelector(`[data-slot="${key}"]`);
      if (slot) slot.replaceWith(obj.el || obj);
      return obj;
    },
    chat: (text) => send('chat', text),
    now: () => Date.now() + offset,
  };
}

/* ---------------- screens ---------------- */
function render() {
  renderTopbar();
  if (!store.profile || editingProfile) return renderProfile();
  if (screen === 'room' && snap) return renderRoom();
  return renderHome();
}

function renderTopbar() {
  const p = store.profile;
  const me = document.getElementById('meChip');
  me.innerHTML = p ? `${avatar(p, 30)}<span>${esc(p.name)}</span>` : '<span>Set up profile</span>';
  me.onclick = () => { editingProfile = true; render(); };
  const rc = document.getElementById('roomChip');
  rc.hidden = !(screen === 'room' && snap);
  if (snap) rc.innerHTML = `<span class="mono">Room</span><b>${snap.code}</b><button type="button" class="btn-ghost" data-copy-link>Copy invite</button><button type="button" class="btn-ghost" data-leave>Leave</button>`;
}

function renderProfile() {
  const p = store.profile || { name: '', icon: ICONS[Math.floor(Math.random() * ICONS.length)], color: COLORS[Math.floor(Math.random() * COLORS.length)] };
  main.innerHTML = `
  <section class="panel profile">
    <p class="mono label">Your player card</p>
    <h1 class="h1">Who’s <span class="serif">playing?</span></h1>
    <form class="profile__form" id="profileForm">
      <div class="profile__preview" id="pPreview">${avatar(p, 96)}<b>${esc(p.name || 'Your name')}</b></div>
      <label class="field"><span class="mono">Username</span><input name="name" maxlength="18" required autocomplete="nickname" placeholder="e.g. QueenOfChaos" value="${esc(p.name)}" /></label>
      <fieldset class="field"><legend class="mono">Pick an icon so friends recognise you</legend>
        <div class="icon-grid">${ICONS.map((i) => `<label class="icon-opt"><input type="radio" name="icon" value="${i}" ${i === p.icon ? 'checked' : ''} /><span>${i}</span></label>`).join('')}</div>
      </fieldset>
      <fieldset class="field"><legend class="mono">Colour</legend>
        <div class="color-grid">${COLORS.map((c) => `<label class="color-opt" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === p.color ? 'checked' : ''} /><span></span></label>`).join('')}</div>
      </fieldset>
      <button class="btn btn--big" type="submit">Save &amp; continue →</button>
    </form>
  </section>`;
  const form = document.getElementById('profileForm');
  const preview = () => {
    const f = new FormData(form);
    document.getElementById('pPreview').innerHTML = `${avatar({ icon: f.get('icon'), color: f.get('color'), name: f.get('name') }, 96)}<b>${esc(f.get('name') || 'Your name')}</b>`;
  };
  form.addEventListener('input', preview);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name')).trim().slice(0, 18);
    if (!name) return toast('Pick a username first.', 'is-error');
    store.profile = { name, icon: f.get('icon'), color: f.get('color') };
    editingProfile = false;
    socket.auth.profile = store.profile;
    if (socket.connected) send('profile', store.profile);
    else boot();
    render();
  });
  form.querySelector('input[name=name]').focus();
}

function gameCard(g, { selectable = false, selected = false } = {}) {
  return `<article class="gcard ${selected ? 'is-selected' : ''}" style="--h:${g.hue}">
    <button type="button" class="gcard__hit" ${selectable ? `data-pick="${g.id}"` : `data-create="${g.id}"`} aria-label="${selectable ? 'Select' : 'Create a room for'} ${esc(g.name)}"></button>
    <div class="gcard__art" aria-hidden="true">${g.emoji}</div>
    <div class="gcard__body">
      <p class="mono gcard__meta">${esc(g.tag)} · ${g.min === g.max ? g.min : `${g.min}–${g.max}`} players · ${esc(g.minutes)} min</p>
      <h3>${esc(g.name)}</h3>
      <p>${esc(g.blurb)}</p>
    </div>
    <button type="button" class="gcard__rules" data-rules="${g.id}">How to play</button>
  </article>`;
}

function renderHome() {
  const featured = wantGame ? metaById[wantGame] : null;
  main.innerHTML = `
  <section class="home">
    <div class="home__head">
      <div>
        <p class="mono label">Lobby</p>
        <h1 class="h1">Pick a game, <span class="serif">make a room.</span></h1>
        <p class="lead">Choose any game below to create a private room, then share the 4-letter code with friends. You can switch games inside the room.</p>
      </div>
      <form class="join" id="joinForm">
        <label class="mono" for="joinCode">Got a code?</label>
        <div class="join__row"><input id="joinCode" name="code" maxlength="4" placeholder="ABCD" autocomplete="off" required value="${esc(wantRoom || '')}" /><button class="btn" type="submit">Join</button></div>
      </form>
    </div>
    ${featured ? `<div class="featured">${gameCard(featured)}<p class="mono">Click the card to create a room for ${esc(featured.name)}</p></div>` : ''}
    <div class="ggrid">${GAME_META.map((g) => gameCard(g)).join('')}</div>
  </section>`;
  document.getElementById('joinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = new FormData(e.target).get('code').toString().trim().toUpperCase();
    const res = await send('room:join', code);
    if (res.ok) wantRoom = null;
  });
}

function optionsForm(g, opts, editable) {
  const defs = (window.__catalog?.[g.id]?.options) || [];
  if (!defs.length) return '<p class="muted small">No settings for this game. Just press start.</p>';
  return `<div class="opts">${defs.map((d) => {
    const cur = opts[d.key] ?? d.default;
    if (d.type === 'toggle') return `<label class="opt"><span class="mono">${esc(d.label)}</span><input type="checkbox" data-opt="${d.key}" ${cur ? 'checked' : ''} ${editable ? '' : 'disabled'} /></label>`;
    return `<label class="opt"><span class="mono">${esc(d.label)}</span><select data-opt="${d.key}" ${editable ? '' : 'disabled'}>${d.choices.map((c) => `<option value="${esc(c.value)}" ${String(c.value) === String(cur) ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>`;
  }).join('')}</div>`;
}

function rulesHTML(g) {
  return `<p class="mono label">${esc(g.tag)} · ${g.min}–${g.max} players · ${esc(g.minutes)} min</p>
    <h2 class="rules__title"><span aria-hidden="true">${g.emoji}</span> ${esc(g.name)}</h2>
    <p class="rules__intro">${esc(g.description)}</p>
    <p class="mono rules__h">How to play</p>
    <ol class="rules__steps">${g.howTo.map((s) => `<li>${s}</li>`).join('')}</ol>`;
}

function renderRoom() {
  if (persistedFor !== `${snap.code}:${snap.gameId}:${snap.game ? snap.chat.filter((c) => c.sys && c.text.startsWith('▶')).length : 0}`) {
    persisted.clear();
    persistedFor = `${snap.code}:${snap.gameId}:${snap.game ? snap.chat.filter((c) => c.sys && c.text.startsWith('▶')).length : 0}`;
  }
  const g = metaById[snap.gameId];
  const isHost = snap.hostId === store.pid;
  let shell = main.querySelector('.room');
  if (!shell) {
    main.innerHTML = `<div class="room"><section class="room__stage" id="stage"></section><aside class="room__side"><div class="players" id="players"></div><div class="chat"><p class="mono label">Chat</p><ol class="chat__log" id="chatLog" data-lenis-prevent></ol><form class="chat__form" id="chatForm"><input name="t" maxlength="240" autocomplete="off" placeholder="Say something…" aria-label="Chat message" /><button class="btn btn--sm" type="submit">Send</button></form></div></aside></div>`;
    shell = main.querySelector('.room');
    document.getElementById('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = e.target.t;
      if (input.value.trim()) send('chat', input.value);
      input.value = '';
    });
  }

  // players + scores
  const ranked = [...snap.members].sort((a, b) => (snap.scores[b.id] || 0) - (snap.scores[a.id] || 0));
  document.getElementById('players').innerHTML = `<div class="players__head"><p class="mono label">Players · ${snap.members.length}</p>${isHost ? '<button class="btn-ghost small" data-reset>Reset scores</button>' : ''}</div>
    <ul>${ranked.map((m) => `<li class="${m.online ? '' : 'is-off'}">${avatar(m, 34)}<span class="players__name">${esc(m.name)}${m.id === snap.hostId ? ' <i class="tag">host</i>' : ''}${m.id === store.pid ? ' <i class="tag tag--me">you</i>' : ''}</span><b class="players__score">${snap.scores[m.id] || 0}</b>${isHost && m.id !== store.pid ? `<button class="players__kick" data-kick="${m.id}" aria-label="Remove ${esc(m.name)}">✕</button>` : ''}</li>`).join('')}</ul>`;

  // chat
  const log = document.getElementById('chatLog');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.innerHTML = snap.chat.map((c) => (c.sys ? `<li class="sys">${esc(c.text)}</li>` : `<li><span class="chat__who" style="--pc:${esc(c.color)}">${esc(c.icon)} ${esc(c.name)}</span> ${esc(c.text)}</li>`)).join('');
  if (atBottom) log.scrollTop = log.scrollHeight;

  const stage = document.getElementById('stage');
  const mode = snap.status === 'lobby' || !snap.game ? 'lobby' : 'game';
  if (stage.dataset.mode && stage.dataset.mode !== mode) window.scrollTo({ top: 0 });
  if (mode === 'lobby') {
    stage.dataset.mode = 'lobby';
    const online = snap.members.filter((m) => m.online).length;
    const okCount = online >= g.min && online <= g.max;
    stage.innerHTML = `<div class="lobby">
      <div class="lobby__game" style="--h:${g.hue}">
        <div class="lobby__art" aria-hidden="true">${g.emoji}</div>
        <div>${rulesHTML(g)}</div>
      </div>
      <div class="lobby__ctrl">
        <div class="lobby__invite"><p class="mono">Invite friends with code</p><b class="code">${snap.code}</b><button class="btn btn--sm" data-copy-link>Copy invite link</button></div>
        <div><p class="mono label">Settings</p>${optionsForm(g, snap.opts, isHost)}</div>
        ${isHost ? `<button class="btn btn--big" data-start ${okCount ? '' : 'disabled'}>Start ${esc(g.name)} →</button>
          <p class="small muted">${okCount ? `${online} players ready.` : `Needs ${g.min}–${g.max} players. ${online} online.`}</p>
          <button class="btn-ghost" data-switch>Change game</button>` : `<p class="waiting">Waiting for the host to start…</p>`}
      </div>
      <div class="switcher" ${screen === 'room' && switching ? '' : 'hidden'}>
        <p class="mono label">Choose a game</p>
        <div class="ggrid ggrid--compact">${GAME_META.map((x) => gameCard(x, { selectable: true, selected: x.id === snap.gameId })).join('')}</div>
      </div>
    </div>`;
    return;
  }

  // game
  stage.dataset.mode = 'game';
  const R = RENDERERS[snap.gameId];
  let host = stage.querySelector('.game');
  if (!host || host.dataset.game !== snap.gameId) {
    stage.innerHTML = `<div class="game" data-game="${snap.gameId}"><div class="game__bar"><span class="game__title">${g.emoji} ${esc(g.name)}</span><span class="game__actions"><button class="btn-ghost small" data-rules="${g.id}">How to play</button>${isHost ? '<button class="btn-ghost small" data-end>End game</button>' : ''}</span></div><div class="game__body"></div><div class="game__over" hidden></div></div>`;
    host = stage.querySelector('.game');
  }
  const body = host.querySelector('.game__body');
  const c = ctx();
  const spectating = !snap.game.players.some((p) => p.id === store.pid);
  try {
    const saved = saveInputs(body);
    body.innerHTML = (spectating ? '<p class="spectate mono">You joined mid-game, so you are spectating until the next round.</p>' : '') + R.render(c);
    mountSlots(body, c);
    restoreInputs(body, saved);
    R.after?.(body, c);
  } catch (e) { console.error(e); body.innerHTML = '<p>Something went wrong drawing this game.</p>'; }
  const over = host.querySelector('.game__over');
  if (snap.status === 'over' && snap.game.result) {
    const res = snap.game.result;
    over.hidden = false;
    over.innerHTML = `<div class="over"><p class="mono label">Game over</p><p class="over__text">${esc(res.text)}</p><div class="over__winners">${(res.winners || []).map((id) => chip(member(id))).join('')}</div>
      ${isHost ? '<div class="over__btns"><button class="btn" data-start>Play again</button><button class="btn-ghost" data-end>Back to lobby</button></div>' : '<p class="small muted">Waiting for the host…</p>'}</div>`;
  } else over.hidden = true;
}
let switching = false;

/* keep text inputs stable across re-renders */
function saveInputs(root) {
  const out = {};
  root.querySelectorAll('[data-keep]').forEach((el) => { out[el.dataset.keep] = { v: el.value, f: el === document.activeElement, s: el.selectionStart, e: el.selectionEnd }; });
  return out;
}
function restoreInputs(root, saved) {
  root.querySelectorAll('[data-keep]').forEach((el) => {
    const s = saved[el.dataset.keep];
    if (!s) return;
    if (el.type !== 'radio' && el.type !== 'checkbox') el.value = s.v;
    if (s.f) { el.focus(); try { el.setSelectionRange(s.s, s.e); } catch {} }
  });
}
function mountSlots(root, c) {
  root.querySelectorAll('[data-slot]').forEach((slot) => {
    const obj = persisted.get(slot.dataset.slot);
    if (obj) slot.replaceWith(obj.el || obj);
  });
}

/* ---------------- global events ---------------- */
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act],[data-create],[data-pick],[data-rules],[data-start],[data-end],[data-switch],[data-copy-link],[data-leave],[data-kick],[data-reset],[data-close]');
  if (!t) return;
  if (t.dataset.act) { e.preventDefault(); act(JSON.parse(t.dataset.act)); return; }
  if (t.dataset.rules) { openRules(t.dataset.rules); return; }
  if (t.hasAttribute('data-close')) { document.getElementById('rules').close(); return; }
  if (t.dataset.create) { await send('room:create', t.dataset.create); wantGame = null; return; }
  if (t.dataset.pick) { switching = false; await send('room:game', t.dataset.pick); return; }
  if (t.hasAttribute('data-switch')) { switching = !switching; render(); return; }
  if (t.hasAttribute('data-start')) { await send('room:start'); return; }
  if (t.hasAttribute('data-end')) { await send('room:end'); return; }
  if (t.hasAttribute('data-reset')) { await send('room:reset'); return; }
  if (t.dataset.kick) { await send('room:kick', t.dataset.kick); return; }
  if (t.hasAttribute('data-leave')) {
    await send('room:leave');
    snap = null; screen = 'home'; persisted.clear();
    history.replaceState(null, '', '/play');
    render();
    return;
  }
  if (t.hasAttribute('data-copy-link')) {
    const link = `${location.origin}/play/${snap.code}`;
    try { await navigator.clipboard.writeText(link); toast('Invite link copied!'); } catch { prompt('Copy this link', link); }
  }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-opt]');
  if (!el) return;
  send('room:opts', { [el.dataset.opt]: el.type === 'checkbox' ? el.checked : el.value });
});
// forms inside games: <form data-form='{"type":"clue"}'> with named inputs
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const msg = JSON.parse(f.dataset.form);
  for (const el of f.elements) {
    if (!el.name || ((el.type === 'radio' || el.type === 'checkbox') && !el.checked)) continue;
    msg[el.name] = el.type === 'number' ? Number(el.value) : el.value;
  }
  act(msg).then((r) => { if (r.ok && f.hasAttribute('data-reset')) f.reset(); });
});

function openRules(id) {
  const d = document.getElementById('rules');
  d.querySelector('.rules__body').innerHTML = rulesHTML(metaById[id]);
  d.showModal();
}
document.getElementById('rules').addEventListener('click', (e) => { if (e.target.id === 'rules') e.target.close(); });

// countdown badges
setInterval(() => {
  document.querySelectorAll('[data-deadline]').forEach((el) => {
    const left = Math.max(0, Math.ceil((+el.dataset.deadline - (Date.now() + offset)) / 1000));
    const b = el.querySelector('b');
    if (b) b.textContent = `${left}s`;
    el.classList.toggle('is-low', left <= 5);
  });
}, 250);

/* ---------------- boot ---------------- */
async function boot() {
  try { const res = await fetch('/api/games'); const list = await res.json(); window.__catalog = Object.fromEntries(list.map((g) => [g.id, g])); } catch { window.__catalog = {}; }
  if (!socket.connected) socket.connect();
  socket.once('connect', async () => {
    if (wantRoom) { const res = await send('room:join', wantRoom); if (!res.ok) { screen = 'home'; render(); } else wantRoom = null; }
  });
}

render();
if (store.profile) boot();
