// Voice chat: a WebRTC mesh (every player connects to every other player in voice).
// Socket.io carries only the signalling (offers, answers, ICE candidates). Audio goes peer to peer.
// The player who joins voice sends offers to everyone already in it, so two peers never offer at once.

let socket, getSnap, onChange, toastFn;
let ice = null;
const state = { on: false, joining: false, wanted: false, muted: false, deaf: false, forced: false, error: '' };
let stream = null;
let actx = null;
const peers = new Map(); // pid -> { pc, audio, pending:[], meter }
let localMeter = null;
let raf = 0;

export const voice = state;

export function initVoice(opts) {
  ({ socket, getSnap, onChange, toast: toastFn } = opts);
  socket.on('voice:signal', ({ from, data }) => handleSignal(from, data).catch((e) => console.warn('[voice]', e)));
  socket.on('voice:left', ({ pid }) => closePeer(pid));
  socket.on('disconnect', () => { if (state.on) teardownPeers(); state.on = false; onChange(); });
}

/** Call on every room snapshot: syncs forced mute, drops stale peers and rejoins after a reconnect. */
export function syncVoice(snap) {
  if (!snap) { if (state.on || state.wanted) leaveVoice(); return; }
  const me = snap.members.find((m) => m.id === snap.me);
  const inVoice = new Set(snap.members.filter((m) => m.voice).map((m) => m.id));
  for (const pid of peers.keys()) if (!inVoice.has(pid)) closePeer(pid);
  if (state.on && me?.voice) {
    if (me.voice.forced !== state.forced) {
      state.forced = me.voice.forced;
      if (state.forced) { applyMute(true); toastFn('The host muted you.'); }
      else toastFn('The host lifted your mute. Unmute when you’re ready.');
      onChange();
    }
  }
  // the server dropped us (e.g. reconnect) but we still want voice: rejoin
  if (state.wanted && !state.joining && (!state.on || !me?.voice) && socket.connected) {
    state.on = false;
    teardownPeers();
    rejoin();
  }
}

async function iceServers() {
  if (ice) return ice;
  try { ice = await (await fetch('/api/ice')).json(); } catch { ice = [{ urls: 'stun:stun.l.google.com:19302' }]; }
  return ice;
}

export async function joinVoice() {
  if (state.on || state.joining) return;
  state.error = '';
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    toastFn('Voice chat isn’t supported in this browser.', 'is-error');
    return;
  }
  state.joining = true; onChange();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    state.joining = false;
    state.error = e.name === 'NotAllowedError' ? 'Microphone permission was blocked. Allow it in your browser’s site settings to talk.' : 'Couldn’t open your microphone.';
    toastFn(state.error, 'is-error');
    onChange();
    return;
  }
  actx ||= new (window.AudioContext || window.webkitAudioContext)();
  actx.resume?.();
  localMeter = makeMeter(stream);
  state.wanted = true;
  state.joining = false;
  await rejoin();
  loop();
}

async function rejoin() {
  if (!stream) return;
  state.joining = true;
  await iceServers();
  const res = await new Promise((r) => socket.emit('voice:join', { muted: state.muted || state.deaf, deaf: state.deaf }, r));
  state.joining = false;
  if (!res || res.error) { if (res?.error) toastFn(res.error, 'is-error'); state.wanted = false; stopStream(); onChange(); return; }
  state.on = true;
  applyMute(state.muted || state.deaf, false);
  for (const pid of res.peers) {
    const p = makePeer(pid);
    const offer = await p.pc.createOffer();
    await p.pc.setLocalDescription(offer);
    signal(pid, { sdp: p.pc.localDescription });
  }
  onChange();
}

export function leaveVoice() {
  state.wanted = false;
  if (state.on) socket.emit('voice:leave');
  state.on = false;
  state.forced = false;
  teardownPeers();
  stopStream();
  onChange();
}

export function toggleMute() {
  if (!state.on) return;
  if (state.forced && state.muted) { toastFn('The host muted you.', 'is-error'); return; }
  if (state.deaf) { state.deaf = false; setDeafAudio(false); }
  applyMute(!state.muted);
}

export function toggleDeafen() {
  if (!state.on) return;
  state.deaf = !state.deaf;
  setDeafAudio(state.deaf);
  // deafening also mutes your mic; undeafening restores the mic unless the host muted you
  if (state.deaf) { state._mutedBeforeDeaf = state.muted; applyMute(true); }
  else applyMute(state.forced ? true : !!state._mutedBeforeDeaf);
}

export function forceMute(pid, on) { socket.emit('voice:force', { to: pid, on }, (r) => r?.error && toastFn(r.error, 'is-error')); }

function applyMute(m, emit = true) {
  state.muted = m;
  stream?.getAudioTracks().forEach((t) => { t.enabled = !m; });
  if (emit && state.on) socket.emit('voice:state', { muted: state.muted, deaf: state.deaf });
  onChange();
}

function setDeafAudio(deaf) { for (const p of peers.values()) if (p.audio) p.audio.muted = deaf; }

function signal(to, data) { socket.emit('voice:signal', { to, data }); }

function makePeer(pid) {
  closePeer(pid);
  const pc = new RTCPeerConnection({ iceServers: ice || [] });
  const p = { pc, audio: null, pending: [], meter: null };
  peers.set(pid, p);
  stream?.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => { if (e.candidate) signal(pid, { cand: e.candidate }); };
  pc.ontrack = (e) => {
    const s = e.streams[0] || new MediaStream([e.track]);
    if (!p.audio) {
      p.audio = document.createElement('audio');
      p.audio.autoplay = true;
      p.audio.playsInline = true;
      p.audio.dataset.voice = pid;
      document.body.append(p.audio);
    }
    p.audio.srcObject = s;
    p.audio.muted = state.deaf;
    p.audio.play?.().catch(() => {});
    p.meter = makeMeter(s);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') pc.restartIce?.();
  };
  return p;
}

async function handleSignal(from, data) {
  if (!state.on || !data) return;
  let p = peers.get(from);
  if (data.sdp) {
    if (data.sdp.type === 'offer') {
      p = makePeer(from);
      await p.pc.setRemoteDescription(data.sdp);
      const answer = await p.pc.createAnswer();
      await p.pc.setLocalDescription(answer);
      signal(from, { sdp: p.pc.localDescription });
    } else if (data.sdp.type === 'answer' && p && p.pc.signalingState === 'have-local-offer') {
      await p.pc.setRemoteDescription(data.sdp);
    }
    if (p) { for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); }
  } else if (data.cand && p) {
    if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.cand).catch(() => {});
    else p.pending.push(data.cand);
  }
}

function closePeer(pid) {
  const p = peers.get(pid);
  if (!p) return;
  peers.delete(pid);
  try { p.pc.close(); } catch {}
  p.audio?.remove();
  p.meter?.stop();
  speaking(pid, false);
}

function teardownPeers() { for (const pid of [...peers.keys()]) closePeer(pid); }

function stopStream() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  localMeter?.stop();
  localMeter = null;
  cancelAnimationFrame(raf);
  const me = getSnap()?.me;
  if (me) speaking(me, false);
}

/* ---------- speaking indicator ---------- */
function makeMeter(s) {
  if (!actx) return null;
  try {
    const src = actx.createMediaStreamSource(s);
    const an = actx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let level = 0;
    return {
      read() {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        level = Math.max(Math.sqrt(sum / buf.length), level * 0.85); // fast attack, slow release
        return level;
      },
      stop() { try { src.disconnect(); } catch {} },
    };
  } catch { return null; }
}

const talking = new Set();
/** Is this player talking right now (voice chat)? */
export const isTalking = (pid) => talking.has(pid);
function speaking(pid, on) {
  if (on) talking.add(pid); else talking.delete(pid);
  document.querySelectorAll(`[data-pid="${CSS.escape(pid)}"]`).forEach((el) => el.classList.toggle('is-speaking', on));
}
/** Re-apply the glow after a re-render replaced the avatar nodes. */
export function repaintSpeaking() { for (const pid of talking) speaking(pid, true); }

let last = 0;
function loop() {
  cancelAnimationFrame(raf);
  const tick = (t) => {
    raf = requestAnimationFrame(tick);
    if (t - last < 90) return;
    last = t;
    const me = getSnap()?.me;
    if (me && localMeter) speaking(me, !state.muted && localMeter.read() > 0.04);
    for (const [pid, p] of peers) if (p.meter) speaking(pid, !state.deaf && p.meter.read() > 0.04);
  };
  raf = requestAnimationFrame(tick);
}
