import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/jetbrains-mono';
import '../styles/play.css';
import '../styles/icons.css';
import { io } from 'socket.io-client';
import { GAME_META, metaById } from '../../../shared/games-meta.js';
import { COLORS, esc, attr, toast, chip, avatar } from './ui.js';
import { mountAvatarEditor } from './avatar-edit.js';
import { PRESETS, PRESET_GROUPS, presetUrl } from './presets.js';
import { gameIcon, icon } from '../../../shared/icons.js';
import { sfx, initClickFx } from '../../../shared/sfx.js';
import morphdom from 'morphdom';
import { RENDERERS } from './games/index.js';
import { voice, initVoice, syncVoice, joinVoice, leaveVoice, toggleMute, toggleDeafen, forceMute, repaintSpeaking } from './voice.js';

/* ---------------- identity ---------------- */
const store = {
  get pid() {
    let id = localStorage.getItem('mm.pid');
    if (!id) { id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32); localStorage.setItem('mm.pid', id); }
    return id;
  },
  get profile() { try { return JSON.parse(localStorage.getItem('mm.profile')); } catch { return null; } },
  set profile(p) { localStorage.setItem('mm.profile', JSON.stringify(p)); },
  get pic() { return localStorage.getItem('mm.pic') || null; },
  set pic(v) { if (v) localStorage.setItem('mm.pic', v); else localStorage.removeItem('mm.pic'); },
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
initVoice({ socket, getSnap: () => snap, onChange: () => renderVoiceDock(), toast });

function send(event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res = {}) => { if (res.error) toast(res.error, 'is-error'); resolve(res); });
  });
}
export const act = (msg) => send('act', msg);

/** Sounds for what changed between two room snapshots. */
function roomSounds(prev, s) {
  if (!prev || prev.code !== s.code) return;
  if (prev.status !== 'playing' && s.status === 'playing') return sfx.play('start');
  if (prev.status === 'playing' && s.status === 'over') return sfx.play('over');
  const online = (x) => x.members.filter((m) => m.online).length;
  if (online(s) > online(prev)) return sfx.play('join');
  if (online(s) < online(prev)) return sfx.play('leave');
  const last = prev.chat[prev.chat.length - 1];
  const fresh = s.chat.slice(last ? s.chat.findIndex((c) => c.t === last.t && c.text === last.text) + 1 : 0);
  if (fresh.some((c) => c.sys && c.kind === 'good')) return sfx.play('good');
  if (fresh.some((c) => c.sys && c.kind === 'warn')) return sfx.play('pop');
  if (fresh.some((c) => !c.sys && c.from !== store.pid)) sfx.play('message');
}

socket.on('room', (s) => {
  if (snap && snap.code !== s.code && (voice.on || voice.wanted)) leaveVoice();
  roomSounds(snap, s);
  snap = s;
  offset = s.now - Date.now();
  if (screen !== 'room') { screen = 'room'; history.replaceState(null, '', `/play/${s.code}`); }
  render();
  syncVoice(s);
  repaintSpeaking();
});
socket.on('fx', ({ type, data }) => {
  if (type === 'toast') { if (!data.to || data.to === store.pid) toast(data.text); return; }
  const r = snap?.game && RENDERERS[snap.gameId];
  r?.fx?.(type, data, ctx());
});
socket.on('kicked', () => { leaveVoice(); snap = null; screen = 'home'; toast('You were removed from the room.', 'is-error'); history.replaceState(null, '', '/'); render(); });
socket.on('connect', async () => { if (store.pic) await send('avatar', store.pic); if (snap?.code) send('room:join', snap.code); });
socket.on('disconnect', () => toast('Connection lost. Reconnecting…', 'is-error'));

/* ---------------- shared render context ---------------- */
function member(id) { return snap?.members.find((m) => m.id === id) || snap?.game?.players.find((p) => p.id === id) || null; }
function ctx() {
  return {
    v: snap.game?.view, snap, me: store.pid, isHost: snap.hostId === store.pid,
    send: act, stream: (msg) => socket.volatile.emit('gp', msg), member, chip: (id, extra) => chip(member(id), extra), avatar: (id, s) => avatar(member(id), s),
    persist(key, make) { if (!persisted.has(key)) persisted.set(key, make()); return persisted.get(key); },
    drop(key) { persisted.delete(key); },
    mount(body, key, make) {
      if (!persisted.has(key)) persisted.set(key, make());
      const obj = persisted.get(key);
      const slot = body.querySelector(`[data-slot="${key}"]`);
      if (slot) { (obj.el || obj).dataset.slotKey = key; slot.replaceWith(obj.el || obj); }
      return obj;
    },
    chat: (text) => send('chat', text),
    rerender: () => render(),
    now: () => Date.now() + offset,
  };
}

/* ---------------- screens ---------------- */
let lastView = '';
function render() {
  renderTopbar();
  const view = !store.profile || editingProfile ? 'profile' : screen === 'room' && snap ? 'room' : 'home';
  if (view === 'profile') renderProfile();
  else if (view === 'room') renderRoom();
  else renderHome();
  if (view !== lastView) { window.scrollTo({ top: 0, behavior: 'instant' }); lastView = view; } // a new screen starts at the top
  syncAppMode();
}

/* Scribble Race on phones / tablets: a full-screen layout (canvas on top, players + chat below,
   guess box at the bottom) that shrinks with the on-screen keyboard instead of scrolling away. */
const appMQ = matchMedia('(max-width: 1100px)');
function syncAppMode() {
  const v = snap?.game?.view;
  const on = !!(appMQ.matches && screen === 'room' && snap && !editingProfile && snap.gameId === 'sketchrace' && snap.status === 'playing' && v && v.phase !== 'end');
  const root = document.documentElement;
  root.classList.toggle('sr-app', on);
  root.classList.toggle('sr-drawer', on && v.isDrawer && v.phase === 'draw');
  const input = document.querySelector('#chatForm input');
  if (input) input.placeholder = on && v.phase === 'draw' && !v.isDrawer && !v.word ? 'Type your guess here…' : 'Say something…';
  if (on) syncViewport();
}
function syncViewport() {
  const vv = window.visualViewport, st = document.documentElement.style;
  st.setProperty('--vvh', `${Math.round(vv ? vv.height : innerHeight)}px`);
  st.setProperty('--vvt', `${Math.round(vv ? vv.offsetTop : 0)}px`);
  st.setProperty('--tbh', `${document.querySelector('.topbar').offsetHeight}px`);
}
window.visualViewport?.addEventListener('resize', () => {
  syncViewport();
  // the keyboard just shrank the chat: keep the newest lines in view
  const log = document.getElementById('chatLog');
  if (log && document.documentElement.classList.contains('sr-app')) requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
});
window.visualViewport?.addEventListener('scroll', syncViewport);
appMQ.addEventListener('change', () => render());

const SPK = {
  on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
};
function renderSoundBtn() {
  const b = document.getElementById('sndBtn');
  b.innerHTML = sfx.on ? SPK.on : SPK.off;
  b.setAttribute('aria-pressed', String(!sfx.on));
  b.title = sfx.on ? 'Sounds on (click to mute)' : 'Sounds off';
  b.classList.toggle('is-off', !sfx.on);
}
document.getElementById('sndBtn').addEventListener('click', () => sfx.toggle());
sfx.onChange(renderSoundBtn);
initClickFx();

function renderTopbar() {
  renderSoundBtn();
  const p = store.profile;
  const me = document.getElementById('meChip');
  me.innerHTML = p ? `${avatar({ ...p, id: store.pid, pic: store.pic }, 30)}<span>${esc(p.name)}</span>` : '<span>Set up profile</span>';
  me.onclick = () => { editingProfile = true; render(); };
  const rc = document.getElementById('roomChip');
  rc.hidden = !(screen === 'room' && snap);
  if (snap) rc.innerHTML = `<span class="mono">Room</span><b>${snap.code}</b><button type="button" class="btn-ghost" data-copy-link>Copy invite</button><button type="button" class="btn-ghost" data-leave>Leave</button>`;
  renderVoiceDock();
}

const ICON = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18"/></svg>',
  head: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/></svg>',
  headOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/><path d="M3 3l18 18"/></svg>',
  hang: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2.5a10 10 0 0 0-5 0V16l-3 1.5z"/></svg>',
};

function renderVoiceDock() {
  const dock = document.getElementById('voiceDock');
  if (!dock) return;
  const inRoom = screen === 'room' && snap;
  dock.hidden = !inRoom;
  if (!inRoom) return;
  const n = snap.members.filter((m) => m.voice).length;
  if (!voice.on) {
    dock.innerHTML = `<button type="button" class="vbtn vbtn--join" data-voice="join" ${voice.joining ? 'disabled' : ''}>${ICON.mic}<span>${voice.joining ? 'Connecting…' : 'Join voice'}</span>${n ? `<i class="vcount">${n}</i>` : ''}</button>`;
    return;
  }
  dock.innerHTML = `<span class="vlive" title="${n} ${n === 1 ? 'person' : 'people'} in voice">${icon('people')}${n}</span>
    <button type="button" class="vbtn ${voice.muted ? 'is-off' : ''}" data-voice="mute" aria-pressed="${voice.muted}" title="${voice.forced ? 'Muted by the host' : voice.muted ? 'Unmute (M)' : 'Mute (M)'}">${voice.muted ? ICON.micOff : ICON.mic}<span>${voice.forced ? 'Host muted' : voice.muted ? 'Unmute' : 'Mute'}</span></button>
    <button type="button" class="vbtn ${voice.deaf ? 'is-off' : ''}" data-voice="deafen" aria-pressed="${voice.deaf}" title="${voice.deaf ? 'Undeafen (D)' : 'Deafen: stop hearing others (D)'}">${voice.deaf ? ICON.headOff : ICON.head}<span>${voice.deaf ? 'Undeafen' : 'Deafen'}</span></button>
    <button type="button" class="vbtn vbtn--leave" data-voice="leave" title="Leave voice">${ICON.hang}<span class="sr-only">Leave voice</span></button>`;
}

function voiceBadge(m, isHost) {
  if (!m.voice) return '';
  const icon = m.voice.deaf ? ICON.headOff : m.voice.muted ? ICON.micOff : ICON.mic;
  const label = m.voice.forced ? 'muted by host' : m.voice.deaf ? 'deafened' : m.voice.muted ? 'muted' : 'in voice';
  const ctl = isHost && m.id !== store.pid ? `<button type="button" class="vforce" data-force="${esc(m.id)}" data-on="${m.voice.forced ? 0 : 1}" title="${m.voice.forced ? 'Allow to talk' : 'Mute for everyone'}">${m.voice.forced ? 'Unmute' : 'Mute'}</button>` : '';
  return `<span class="vbadge ${m.voice.muted || m.voice.deaf ? 'is-off' : ''}" title="${label}">${icon}</span>${ctl}`;
}

function renderProfile() {
  const p = store.profile || { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)] };
  let pic = store.pic;
  main.innerHTML = `
  <section class="panel profile">
    <p class="mono label">Your player card</p>
    <h1 class="h1">Who’s <span class="serif">playing?</span></h1>
    <form class="profile__form" id="profileForm">
      <div class="profile__top">
        <div id="avaEdit"></div>
        <div class="profile__fields">
          <label class="field"><span class="mono">Username</span><input name="name" maxlength="18" required autocomplete="nickname" placeholder="e.g. QueenOfChaos" value="${esc(p.name)}" /></label>
          <fieldset class="field"><legend class="mono">Ring colour</legend>
            <div class="color-grid">${COLORS.map((c) => `<label class="color-opt" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === p.color ? 'checked' : ''} /><span></span></label>`).join('')}</div>
          </fieldset>
          <div class="profile__preview" id="pPreview"></div>
        </div>
      </div>
      <fieldset class="presets"><legend class="mono">Or pick a ready-made picture</legend>
        ${PRESET_GROUPS.map(([g, label]) => `<p class="presets__group mono">${label}</p><div class="presets__grid">${PRESETS.filter((x) => x.group === g).map((x) => `<button type="button" class="preset" data-preset="${x.id}" title="${esc(x.label)}"><img src="${presetUrl(x.id)}" alt="${esc(x.label)}" loading="lazy" width="64" height="64" /></button>`).join('')}</div>`).join('')}
      </fieldset>
      <button class="btn btn--big" type="submit">Save &amp; continue →</button>
    </form>
  </section>`;
  const form = document.getElementById('profileForm');
  const preview = () => {
    const box = document.getElementById('pPreview');
    if (!box || !form.isConnected) return; // screen already closed
    const f = new FormData(form);
    box.innerHTML = `<span class="mono">Preview</span> ${chip({ name: f.get('name') || 'Your name', color: f.get('color'), pic })}`;
  };
  const editor = mountAvatarEditor(document.getElementById('avaEdit'), { initial: pic, onChange: (url) => { if (!form.isConnected) return; pic = url; preview(); } });
  const choosePreset = (id) => {
    editor.load(presetUrl(id));
    form.querySelectorAll('.preset').forEach((b) => b.classList.toggle('is-on', b.dataset.preset === id));
  };
  form.addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b) choosePreset(b.dataset.preset); });
  // first visit: start with a random picture so nobody is a blank circle
  if (!pic && !store.profile) choosePreset(PRESETS[Math.floor(Math.random() * PRESETS.length)].id);
  preview();
  form.addEventListener('input', preview);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name')).trim().slice(0, 18);
    if (!name) return toast('Pick a username first.', 'is-error');
    store.profile = { name, color: f.get('color') };
    store.pic = pic;
    editingProfile = false;
    socket.auth.profile = store.profile;
    if (socket.connected) { await send('avatar', store.pic || ''); send('profile', store.profile); }
    else boot();
    render();
  });
  if (!p.name) form.querySelector('input[name=name]').focus();
}

function gameCard(g, { selectable = false, selected = false } = {}) {
  return `<article class="gcard ${selected ? 'is-selected' : ''}" style="--h:${g.hue}">
    <button type="button" class="gcard__hit" ${selectable ? `data-pick="${g.id}"` : `data-create="${g.id}"`} aria-label="${selectable ? 'Select' : 'Create a room for'} ${esc(g.name)}"></button>
    <div class="gcard__art" aria-hidden="true">${gameIcon(g.id)}</div>
    <div class="gcard__body">
      <p class="mono gcard__meta"><span class="gcard__tag">${esc(g.tag)} · </span>${g.min === g.max ? g.min : `${g.min}–${g.max}`} players<span class="gcard__mins"> · ${esc(g.minutes)} min</span></p>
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
        <h1 class="h1">Party games <span class="serif">with friends.</span></h1>
        <ol class="steps">
          <li><b>1</b><span>Tap a game below</span></li>
          <li><b>2</b><span>Send your friends the link</span></li>
          <li><b>3</b><span>Play together, with voice chat</span></li>
        </ol>
      </div>
      <form class="join" id="joinForm">
        <label class="mono" for="joinCode">Friend sent you a code?</label>
        <div class="join__row"><input id="joinCode" name="code" maxlength="4" placeholder="ABCD" autocomplete="off" required value="${esc(wantRoom || '')}" /><button class="btn" type="submit">Join</button></div>
      </form>
    </div>
    <div class="open-rooms" id="openRooms"><p class="mono label">Rooms open right now</p><div class="open-rooms__list"><p class="small muted">Looking for rooms…</p></div></div>
    ${featured ? `<div class="featured">${gameCard(featured)}<p class="mono">Click the card to create a room for ${esc(featured.name)}</p></div>` : ''}
    <div class="ggrid">${GAME_META.map((g) => gameCard(g)).join('')}</div>
  </section>`;
  refreshRooms();
  document.getElementById('joinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = new FormData(e.target).get('code').toString().trim().toUpperCase();
    const res = await send('room:join', code);
    if (res.ok) wantRoom = null;
  });
}

async function refreshRooms() {
  const box = document.querySelector('#openRooms .open-rooms__list');
  if (!box) return;
  let list = [];
  try { list = await (await fetch('/api/rooms')).json(); } catch { return; }
  if (!document.body.contains(box)) return;
  box.innerHTML = list.length ? list.map((r) => `<button type="button" class="oroom" style="--h:${r.hue}" data-join="${esc(r.code)}">
      <span class="oroom__emoji" aria-hidden="true">${gameIcon(r.gameId)}</span>
      <span class="oroom__main"><b>${esc(r.game)}</b><small>${r.host ? `${avatar(r.host, 20)} ${esc(r.host.name)}’s room` : ''}</small></span>
      <span class="oroom__meta mono">${r.players}/${r.max} · ${r.status === 'lobby' ? 'in lobby' : 'playing'}</span>
      <span class="oroom__code mono">${esc(r.code)}</span>
      <span class="btn btn--sm">${r.status === 'lobby' ? 'Join' : 'Watch'}</span></button>`).join('')
    : '<p class="small muted">No open rooms right now. Pick a game below to start one, and it will show up here for others.</p>';
}
setInterval(() => { if (screen === 'home' && !editingProfile) refreshRooms(); }, 4000);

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
    <h2 class="rules__title">${esc(g.name)}</h2>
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
    <ul>${ranked.map((m) => `<li class="${m.online ? '' : 'is-off'}">${avatar(m, 34)}<span class="players__name">${esc(m.name)}${m.id === snap.hostId ? ' <i class="tag">host</i>' : ''}${m.id === store.pid ? ' <i class="tag tag--me">you</i>' : ''}${voiceBadge(m, isHost)}</span><b class="players__score">${snap.scores[m.id] || 0}</b>${isHost && m.id !== store.pid ? `<button class="players__kick" data-kick="${m.id}" aria-label="Remove ${esc(m.name)}">✕</button>` : ''}</li>`).join('')}</ul>`;

  // chat
  const log = document.getElementById('chatLog');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.innerHTML = snap.chat.map((c) => (c.sys ? `<li class="sys ${c.kind ? `sys--${esc(c.kind)}` : ''}">${esc(c.text)}</li>` : `<li class="${c.to ? 'is-secret' : ''}">${c.to ? `<i class="chat__tag">${esc(c.tag || 'private')}</i>` : ''}<span class="chat__who" style="--pc:${esc(c.color)}">${avatar(member(c.from) || { name: c.name, color: c.color }, 20)} ${esc(c.name)}</span> ${esc(c.text)}</li>`)).join('');
  if (atBottom) log.scrollTop = log.scrollHeight;

  const stage = document.getElementById('stage');
  const mode = snap.status === 'lobby' || !snap.game ? 'lobby' : 'game';
  if (stage.dataset.mode && stage.dataset.mode !== mode) window.scrollTo({ top: 0 });
  if (mode === 'lobby') {
    stage.dataset.mode = 'lobby';
    const online = snap.members.filter((m) => m.online).length;
    const okCount = online >= g.min && online <= g.max;
    morphInto(stage, `<div class="lobby">
      <div class="lobby__game" style="--h:${g.hue}">
        <div class="lobby__art" aria-hidden="true">${gameIcon(g.id)}</div>
        <div>${rulesHTML(g)}</div>
      </div>
      <div class="lobby__ctrl">
        <div class="lobby__invite"><p class="mono">Invite friends · code</p><b class="code">${snap.code}</b>
          <div class="invite-link"><input readonly value="${esc(location.origin)}/play/${snap.code}" aria-label="Invite link" data-select /><button class="btn btn--sm" data-copy-link>Copy link</button>${navigator.share ? '<button class="btn-ghost small" data-share>Share…</button>' : ''}</div>
          <label class="opt public-toggle"><span class="mono">${snap.public ? `${icon('globe')} Public: listed in “Open rooms”` : `${icon('lock')} Private: invite link / code only`}</span><input type="checkbox" data-public ${snap.public ? 'checked' : ''} ${isHost ? '' : 'disabled'} /></label>
        </div>
        <div><p class="mono label">Settings</p>${optionsForm(g, snap.opts, isHost)}</div>
        ${isHost ? `<button class="btn btn--big" data-start ${okCount ? '' : 'disabled'}>Start ${esc(g.name)} →</button>
          <p class="small muted">${okCount ? `${online} players ready.` : `Needs ${g.min}–${g.max} players. ${online} online.`}</p>
          <button class="btn-ghost" data-switch>Change game</button>` : `<p class="waiting">Waiting for the host to start…</p>`}
      </div>
      <div class="switcher" ${screen === 'room' && switching ? '' : 'hidden'}>
        <p class="mono label">Choose a game</p>
        <div class="ggrid ggrid--compact">${GAME_META.map((x) => gameCard(x, { selectable: true, selected: x.id === snap.gameId })).join('')}</div>
      </div>
    </div>`);
    return;
  }

  // game
  stage.dataset.mode = 'game';
  const R = RENDERERS[snap.gameId];
  let host = stage.querySelector('.game');
  if (!host || host.dataset.game !== snap.gameId) {
    stage.innerHTML = `<div class="game" data-game="${snap.gameId}"><div class="game__bar"><span class="game__title">${gameIcon(g.id, 'gi--sm')} ${esc(g.name)}</span><span class="game__actions"><button class="btn-ghost small" data-rules="${g.id}">How to play</button>${isHost ? '<button class="btn-ghost small" data-end>End game</button>' : ''}</span></div><div class="game__body"></div><div class="game__over" hidden></div></div>`;
    host = stage.querySelector('.game');
  }
  const body = host.querySelector('.game__body');
  const c = ctx();
  const spectating = !snap.game.players.some((p) => p.id === store.pid);
  try {
    morphInto(body, (spectating ? '<p class="spectate mono">You joined mid-game, so you are spectating until the next round.</p>' : '') + R.render(c));
    R.after?.(body, c);
    const myTurn = /\b(your turn|your move|choose a word to draw)\b/i.test(body.textContent);
    if (myTurn && !wasMyTurn) sfx.play('turn');
    wasMyTurn = myTurn;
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
let wasMyTurn = false;

/* Update a part of the page in place (instead of replacing it), so a focused text box keeps
   its focus, text and on-screen keyboard while other players' moves come in. Mounted widgets
   (drawing pads, the type-race box) are kept as they are. */
const isField = (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
function morphInto(root, html) {
  const next = root.cloneNode(false);
  next.innerHTML = html;
  morphdom(root, next, {
    childrenOnly: true,
    getNodeKey: (n) => (n.nodeType === 1 ? n.dataset.slotKey || n.dataset.slot || n.dataset.keep || n.id || undefined : undefined),
    onBeforeElUpdated(from, to) {
      if (to.dataset.slot && from.dataset.slotKey === to.dataset.slot) return false;
      if (to.dataset.deadline && from.dataset.deadline === to.dataset.deadline) return false; // a running countdown: keep its ticking number
      const typed = (from.tagName === 'TEXTAREA' || (from.tagName === 'INPUT' && /^(text|search|number|email|url|tel)$/.test(from.type))) && !to.defaultValue;
      if (isField(from) && (from === document.activeElement || from.dataset.keep || typed)) {
        if (from.type === 'checkbox' || from.type === 'radio') to.checked = from.checked;
        else to.value = from.value;
      }
      return !from.isEqualNode(to);
    },
  });
  mountSlots(root);
}
function mountSlots(root) {
  root.querySelectorAll('[data-slot]').forEach((slot) => {
    const obj = persisted.get(slot.dataset.slot);
    if (!obj) return;
    const el = obj.el || obj;
    el.dataset.slotKey = slot.dataset.slot;
    slot.replaceWith(el);
  });
}

/* ---------------- global events ---------------- */
document.addEventListener('click', async (e) => {
  const sel = e.target.closest('[data-select]');
  if (sel) sel.select();
  const vb = e.target.closest('[data-voice],[data-force]');
  if (vb) {
    const a = vb.dataset.voice;
    if (a === 'join') joinVoice(); else if (a === 'mute') toggleMute(); else if (a === 'deafen') toggleDeafen(); else if (a === 'leave') leaveVoice();
    else if (vb.dataset.force) forceMute(vb.dataset.force, vb.dataset.on === '1');
    return;
  }
  const t = e.target.closest('[data-join],[data-share],[data-act],[data-create],[data-pick],[data-rules],[data-start],[data-end],[data-switch],[data-copy-link],[data-leave],[data-kick],[data-reset],[data-close]');
  if (!t) return;
  if (t.dataset.act) { e.preventDefault(); act(JSON.parse(t.dataset.act)); return; }
  if (t.dataset.join) { await send('room:join', t.dataset.join); return; }
  if (t.hasAttribute('data-share')) { try { await navigator.share({ title: 'Join my Mini Mayhem room', text: `Room code ${snap.code}`, url: `${location.origin}/play/${snap.code}` }); } catch {} return; }
  if (t.dataset.rules) { openRules(t.dataset.rules); return; }
  if (t.hasAttribute('data-close')) { document.getElementById('rules').close(); return; }
  if (t.dataset.create) {
    const res = await send('room:create', t.dataset.create);
    wantGame = null;
    if (res.ok) {
      const link = `${location.origin}/play/${res.code}`;
      try { await navigator.clipboard.writeText(link); toast(`Room ${res.code} created. Invite link copied!`); } catch { toast(`Room ${res.code} created. Share the link from the lobby.`); }
    }
    return;
  }
  if (t.dataset.pick) { switching = false; await send('room:game', t.dataset.pick); return; }
  if (t.hasAttribute('data-switch')) { switching = !switching; render(); return; }
  if (t.hasAttribute('data-start')) { await send('room:start'); return; }
  if (t.hasAttribute('data-end')) { await send('room:end'); return; }
  if (t.hasAttribute('data-reset')) { await send('room:reset'); return; }
  if (t.dataset.kick) { await send('room:kick', t.dataset.kick); return; }
  if (t.hasAttribute('data-leave')) {
    leaveVoice();
    await send('room:leave');
    snap = null; screen = 'home'; persisted.clear();
    history.replaceState(null, '', '/');
    render();
    return;
  }
  if (t.hasAttribute('data-copy-link')) {
    const link = `${location.origin}/play/${snap.code}`;
    try { await navigator.clipboard.writeText(link); toast('Invite link copied!'); } catch { prompt('Copy this link', link); }
  }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-public]')) { send('room:public', e.target.checked); return; }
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

// countdown badges (with a soft tick for the last 5 seconds of a game timer)
let lastTick = -1, tickNow = false;
setInterval(() => {
  document.querySelectorAll('[data-deadline]').forEach((el) => {
    const left = Math.max(0, Math.ceil((+el.dataset.deadline - (Date.now() + offset)) / 1000));
    const b = el.querySelector('b');
    if (b) b.textContent = `${left}s`;
    el.classList.toggle('is-low', left <= 5);
    if (left > 0 && left <= 5 && el.closest('.game__body') && left !== lastTick) { lastTick = left; tickNow = true; }
  });
  if (tickNow) { sfx.play('tick'); tickNow = false; }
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

// voice shortcuts: M = mute, D = deafen (ignored while typing)
document.addEventListener('keydown', (e) => {
  if (!voice.on || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'm' || e.key === 'M') toggleMute();
  else if (e.key === 'd' || e.key === 'D') toggleDeafen();
});
