// The Lodge: every sound is made in code with the Web Audio API (no files).
// 3D sounds use HRTF panners, and everything goes through a small room reverb.
import { sfx } from '../../../../shared/sfx.js';

export function createAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = sfx.on ? 0.9 : 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);
  sfx.onChange((on) => { master.gain.value = on ? 0.9 : 0; });

  // reverb: generated impulse (wooden rooms)
  const verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.4;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  verb.buffer = ir;
  const verbGain = ctx.createGain(); verbGain.gain.value = 0.32;
  verb.connect(verbGain).connect(master);
  const dry = ctx.createGain(); dry.connect(master); dry.connect(verb);

  // noise buffers
  const noiseBuf = (sec, brown = false) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  };
  const WHITE = noiseBuf(2), BROWN = noiseBuf(4, true);
  const now = () => ctx.currentTime;

  /** A 3D sound position. */
  function spot(x = 0, y = 0, z = 0, ref = 2, roll = 1.6) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 60;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    p.connect(dry);
    return p;
  }
  const out = (pos) => (pos ? spot(pos.x, pos.y, pos.z, pos.ref, pos.roll) : dry);

  function noise({ dur = 0.2, f = 800, q = 1, type = 'bandpass', vol = 0.3, attack = 0.005, at = 0, buf = WHITE, to = null, pos = null, rate = 1 }) {
    const t = now() + at;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt).connect(g).connect(out(pos));
    s.start(t, Math.random() * 1); s.stop(t + dur + 0.05);
  }
  function tone({ f = 220, to = null, dur = 0.3, type = 'sine', vol = 0.2, attack = 0.01, at = 0, pos = null, lp = 0, vib = 0 }) {
    const t = now() + at;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    let node = o;
    if (vib) { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f * 0.06; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    if (lp) { const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = lp; node.connect(flt); node = flt; }
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g).connect(out(pos));
    o.start(t); o.stop(t + dur + 0.05);
  }

  /* ---------- beds (always on) ---------- */
  function loop(buf, f, q, vol, type = 'bandpass') {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(flt).connect(g).connect(master); s.start();
    return { flt, g, s };
  }
  // blizzard wind with slow gusts
  const wind = loop(BROWN, 420, 0.7, 0.16);
  const gust = ctx.createOscillator(); gust.frequency.value = 0.07; const gg = ctx.createGain(); gg.gain.value = 260; gust.connect(gg).connect(wind.flt.frequency); gust.start();
  const gust2 = ctx.createOscillator(); gust2.frequency.value = 0.11; const gg2 = ctx.createGain(); gg2.gain.value = 0.07; gust2.connect(gg2).connect(wind.g.gain); gust2.start();
  // a low, uneasy drone (two detuned tones)
  const drone = ctx.createGain(); drone.gain.value = 0.05; drone.connect(master);
  const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 180; dl.connect(drone);
  for (const f of [43.6, 46.2, 65.4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(dl); o.start(); }
  // the player's own breathing
  const breath = loop(WHITE, 900, 0.8, 0);
  // heartbeat scheduler
  let beatNext = 0;
  // monster breathing (3D)
  const monPan = spot(0, 0, 0, 1.6, 1.4);
  const monBreath = ctx.createBufferSource(); monBreath.buffer = BROWN; monBreath.loop = true;
  const mbf = ctx.createBiquadFilter(); mbf.type = 'bandpass'; mbf.frequency.value = 340; mbf.Q.value = 2.2;
  const mbg = ctx.createGain(); mbg.gain.value = 0;
  monBreath.connect(mbf).connect(mbg).connect(monPan); monBreath.start();
  const mbl = ctx.createOscillator(); mbl.frequency.value = 0.45; const mblg = ctx.createGain(); mblg.gain.value = 0;
  mbl.connect(mblg).connect(mbg.gain); mbl.start();
  // engine (when the snowmobile runs)
  const eng = ctx.createGain(); eng.gain.value = 0;
  const engPan = spot(0, 0, 0, 4, 1); eng.connect(engPan);
  const eo = ctx.createOscillator(); eo.type = 'sawtooth'; eo.frequency.value = 52;
  const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 520;
  const eLfo = ctx.createOscillator(); eLfo.frequency.value = 11; const eLg = ctx.createGain(); eLg.gain.value = 9; eLfo.connect(eLg).connect(eo.frequency); eLfo.start();
  eo.connect(ef).connect(eng); eo.start();

  let creakAt = 0, whisperAt = 0;

  return {
    ctx,
    resume() { if (ctx.state !== 'running') ctx.resume(); },
    close() { try { ctx.close(); } catch {} },
    /** per frame: listener, monster, heartbeat, beds */
    update({ cam, fwd, mon, monVisible, fear, run, holding, dt, power }) {
      const L = ctx.listener, t = now();
      if (L.positionX) {
        L.positionX.setTargetAtTime(cam.x, t, 0.02); L.positionY.setTargetAtTime(cam.y, t, 0.02); L.positionZ.setTargetAtTime(cam.z, t, 0.02);
        L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
        L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
      } else { L.setPosition(cam.x, cam.y, cam.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
      monPan.positionX.setTargetAtTime(mon.x, t, 0.05); monPan.positionY.setTargetAtTime(mon.y + 2, t, 0.05); monPan.positionZ.setTargetAtTime(mon.z, t, 0.05);
      const mv = monVisible ? 0.5 : 0;
      mbg.gain.setTargetAtTime(mv * 0.5, t, 0.3); mblg.gain.setTargetAtTime(mv * 0.45, t, 0.3);
      // heartbeat speeds up with fear
      if (fear > 0.08 && t >= beatNext) {
        const bpm = 62 + fear * 105;
        tone({ f: 58, to: 38, dur: 0.16, vol: 0.12 + fear * 0.35, lp: 160 });
        tone({ f: 52, to: 34, dur: 0.18, vol: 0.08 + fear * 0.25, at: 0.17, lp: 160 });
        beatNext = t + 60 / bpm;
      }
      breath.g.gain.setTargetAtTime(holding ? 0 : run ? 0.05 : 0.012 + fear * 0.03, t, 0.25);
      breath.flt.frequency.setTargetAtTime(run ? 1300 : 800, t, 0.3);
      wind.g.gain.setTargetAtTime(power ? 0.11 : 0.16, t, 1);
      // random house sounds
      if (t > creakAt) { creakAt = t + 6 + Math.random() * 14; this.creak({ x: cam.x + (Math.random() - 0.5) * 20, y: cam.y + 1, z: cam.z + (Math.random() - 0.5) * 20 }); }
      if (fear > 0.5 && t > whisperAt) { whisperAt = t + 4 + Math.random() * 6; this.whisper(mon); }
    },
    engine(on, pos) { if (pos) { engPan.positionX.value = pos.x; engPan.positionY.value = pos.y; engPan.positionZ.value = pos.z; } eng.gain.setTargetAtTime(on ? 0.5 : 0, now(), 0.4); },

    step(kind = 'wood', vol = 0.12, pos = null) {
      const f = kind === 'concrete' ? 1500 : kind === 'snow' ? 2600 : 600;
      noise({ dur: 0.09, f, q: 1.2, vol, pos });
      noise({ dur: 0.06, f: 140, q: 0.7, type: 'lowpass', vol: vol * 1.4, pos, buf: BROWN });
      if (kind === 'creak') tone({ f: 190 + Math.random() * 80, to: 120 + Math.random() * 60, dur: 0.38, type: 'sawtooth', vol: 0.045, lp: 900, pos, vib: 22 });
    },
    creak(pos) { tone({ f: 120 + Math.random() * 90, to: 70 + Math.random() * 40, dur: 0.6 + Math.random() * 0.8, type: 'sawtooth', vol: 0.05, lp: 700, pos: { ...pos, ref: 4, roll: 1 }, vib: 13 + Math.random() * 10 }); },
    knock(pos) {
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
        const at = i * (0.16 + Math.random() * 0.12);
        tone({ f: 95, to: 55, dur: 0.14, vol: 0.5, at, lp: 400, pos: { ...pos, ref: 3, roll: 1.1 } });
        noise({ dur: 0.05, f: 900, vol: 0.18, at, pos: { ...pos, ref: 3, roll: 1.1 } });
      }
      noise({ dur: 0.7, f: 2800, to: 900, q: 0.6, vol: 0.05, at: 0.5, pos: { ...pos, ref: 3, roll: 1.1 } });
    },
    monsterStep(pos, heavy = 1) { tone({ f: 70, to: 40, dur: 0.18, vol: 0.28 * heavy, lp: 260, pos }); noise({ dur: 0.12, f: 320, vol: 0.1 * heavy, pos }); },
    growl(pos, vol = 0.5) {
      tone({ f: 82, to: 58, dur: 1.4, type: 'sawtooth', vol, lp: 520, pos, vib: 17 });
      tone({ f: 123, to: 70, dur: 1.2, type: 'square', vol: vol * 0.25, lp: 700, pos, vib: 23 });
      noise({ dur: 1.3, f: 500, q: 3, vol: vol * 0.5, pos, buf: BROWN });
    },
    shriek(pos, vol = 0.6) {
      tone({ f: 900, to: 2400, dur: 0.8, type: 'sawtooth', vol: vol * 0.5, lp: 4200, pos, vib: 31 });
      tone({ f: 640, to: 1800, dur: 0.9, type: 'sawtooth', vol: vol * 0.4, lp: 3600, pos, vib: 47, at: 0.05 });
      noise({ dur: 1, f: 3000, q: 2, vol: vol * 0.6, pos, to: 1200 });
    },
    whisper(pos) {
      const p = { x: pos.x + (Math.random() - 0.5) * 3, y: pos.y + 1.6, z: pos.z + (Math.random() - 0.5) * 3, ref: 1.5, roll: 1.3 };
      for (let i = 0; i < 5; i++) noise({ dur: 0.18 + Math.random() * 0.2, f: 1800 + Math.random() * 2600, q: 7, vol: 0.06, at: i * 0.2, pos: p });
    },
    gun(pos) {
      noise({ dur: 0.5, f: 1200, to: 200, q: 0.4, type: 'lowpass', vol: 1, pos });
      tone({ f: 110, to: 38, dur: 0.35, vol: 0.9, lp: 400, pos });
      noise({ dur: 1.8, f: 400, q: 0.3, type: 'lowpass', vol: 0.25, at: 0.05, buf: BROWN, pos });
    },
    click() { noise({ dur: 0.03, f: 3800, q: 4, vol: 0.2 }); tone({ f: 1400, dur: 0.03, vol: 0.05, type: 'square' }); },
    pickup() { noise({ dur: 0.06, f: 2200, q: 2, vol: 0.15 }); tone({ f: 660, to: 990, dur: 0.12, vol: 0.05, type: 'triangle' }); },
    door(pos) { tone({ f: 260, to: 120, dur: 0.9, type: 'sawtooth', vol: 0.06, lp: 900, pos, vib: 9 }); noise({ dur: 0.15, f: 300, vol: 0.2, at: 0.85, pos }); },
    power() {
      tone({ f: 40, to: 60, dur: 2.5, type: 'sawtooth', vol: 0.25, lp: 300, attack: 0.6 });
      noise({ dur: 0.2, f: 600, vol: 0.5 }); tone({ f: 60, dur: 3, vol: 0.06, type: 'square', lp: 200, at: 0.4 });
    },
    stinger(vol = 1) {
      for (const f of [233, 247, 311, 349, 415]) tone({ f, to: f * 0.92, dur: 2.2, type: 'sawtooth', vol: 0.09 * vol, lp: 3000, attack: 0.02 });
      noise({ dur: 1.6, f: 2500, to: 600, q: 0.4, vol: 0.6 * vol });
      tone({ f: 55, to: 30, dur: 1.4, vol: 0.7 * vol, lp: 200 });
    },
    jumpscare() { this.stinger(1.4); this.shriek(null, 1); },
    gasp() { noise({ dur: 0.6, f: 1100, q: 0.9, vol: 0.4, attack: 0.03 }); },
    scream(pos) { tone({ f: 520, to: 340, dur: 1.1, type: 'sawtooth', vol: 0.3, lp: 2400, pos, vib: 7 }); noise({ dur: 1.1, f: 1500, q: 2, vol: 0.2, pos }); },
  };
}
