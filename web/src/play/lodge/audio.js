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

  // distortion for the throat sounds
  const shaper = (k) => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); } const w = ctx.createWaveShaper(); w.curve = c; w.oversample = '2x'; return w; };
  // vowel formants (scaled down: a big, long throat)
  const VOWEL = { a: [730, 1090, 2440], o: [570, 840, 2410], u: [300, 870, 2240], e: [530, 1840, 2480], i: [290, 2250, 2890], r: [490, 1350, 1690] };
  /**
   * A throat: a buzzing source through vowel filters, with "fry" (a rattle that chops the
   * sound 20-40 times a second, like a broken voice) and distortion.
   */
  function voice({ f = 90, to = null, dur = 1, vowel = 'o', vowel2 = null, vol = 0.4, attack = 0.08, at = 0, pos = null, fry = 28, drive = 6, scale = 0.78, wobble = 0 }) {
    const t = now() + at;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.setValueAtTime(f * 0.501, t);
    if (to) o2.frequency.exponentialRampToValueAtTime(to * 0.497, t + dur);
    if (wobble) { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = 5 + Math.random() * 3; lg.gain.value = f * wobble; l.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency); l.start(t); l.stop(t + dur + 0.1); }
    const src = ctx.createGain(); src.gain.value = 0.5; o.connect(src); o2.connect(src);
    // fry: chop the source with a fast, uneven pulse
    const chop = ctx.createGain(); chop.gain.value = 0.55;
    const fo = ctx.createOscillator(); fo.type = 'square'; fo.frequency.setValueAtTime(fry, t); fo.frequency.linearRampToValueAtTime(fry * (0.7 + Math.random() * 0.6), t + dur);
    const fg = ctx.createGain(); fg.gain.value = 0.45; fo.connect(fg).connect(chop.gain);
    src.connect(chop);
    const sh = shaper(drive); chop.connect(sh);
    const sum = ctx.createGain(); sum.gain.value = 1;
    const F = VOWEL[vowel], F2 = vowel2 ? VOWEL[vowel2] : null;
    F.forEach((fq, i) => {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 6 + i * 2;
      b.frequency.setValueAtTime(fq * scale, t);
      if (F2) b.frequency.linearRampToValueAtTime(F2[i] * scale, t + dur * 0.8);
      const g = ctx.createGain(); g.gain.value = [1, 0.6, 0.3][i];
      sh.connect(b).connect(g).connect(sum);
    });
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(vol, t + attack); env.gain.setValueAtTime(vol, t + dur * 0.6); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    sum.connect(env).connect(out(pos));
    for (const x of [o, o2, fo]) { x.start(t); x.stop(t + dur + 0.1); }
  }
  /** One wet tongue click (it "sees" with these). */
  function tick(pos, at, vol) {
    noise({ dur: 0.025, f: 2400 + Math.random() * 1800, q: 9, vol, at, pos, attack: 0.001 });
    tone({ f: 900 + Math.random() * 500, to: 300, dur: 0.035, vol: vol * 0.5, at, pos, attack: 0.001 });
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
  // the breath rattles: a fast tremolo makes it sound wet and broken
  const rat = ctx.createGain(); rat.gain.value = 0.5;
  const ratO = ctx.createOscillator(); ratO.type = 'square'; ratO.frequency.value = 29; const ratG = ctx.createGain(); ratG.gain.value = 0.45; ratO.connect(ratG).connect(rat.gain); ratO.start();
  const mbs = shaper(3);
  monBreath.connect(mbf).connect(mbg).connect(rat).connect(mbs).connect(monPan); monBreath.start();
  const mbl = ctx.createOscillator(); mbl.frequency.value = 0.45; const mblg = ctx.createGain(); mblg.gain.value = 0;
  mbl.connect(mblg).connect(mbg.gain); mbl.start();
  // engine (when the snowmobile runs)
  const eng = ctx.createGain(); eng.gain.value = 0;
  const engPan = spot(0, 0, 0, 4, 1); eng.connect(engPan);
  const eo = ctx.createOscillator(); eo.type = 'sawtooth'; eo.frequency.value = 52;
  const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 520;
  const eLfo = ctx.createOscillator(); eLfo.frequency.value = 11; const eLg = ctx.createGain(); eLg.gain.value = 9; eLfo.connect(eLg).connect(eo.frequency); eLfo.start();
  eo.connect(ef).connect(eng); eo.start();

  let creakAt = 0, whisperAt = 0, clickAt = 0, moanAt = 0, crackAt = 0, roarAt = 0, lastCam = { x: 0, y: 0, z: 0 }, lastFwd = { x: 0, y: 0, z: -1 };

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
      lastCam = { x: cam.x, y: cam.y, z: cam.z }; lastFwd = { x: fwd.x, y: fwd.y, z: fwd.z };
      const s = mon.s;
      const mv = monVisible ? (s === 3 ? 0.9 : 0.6) : 0;
      mbg.gain.setTargetAtTime(mv * 0.5, t, 0.3); mblg.gain.setTargetAtTime(mv * 0.45, t, 0.3);
      mbl.frequency.setTargetAtTime(s === 3 ? 1.6 : s === 2 || s === 4 ? 0.8 : 0.32, t, 0.5);
      ratO.frequency.setTargetAtTime(s === 3 ? 37 : 26, t, 0.5);
      const mp = { x: mon.x, y: mon.y + 2.2, z: mon.z };
      // it clicks its tongue to find its way: faster when it is looking for someone
      if (monVisible && [1, 2, 4].includes(s) && t > clickAt) {
        const n = 3 + Math.floor(Math.random() * 6), gap = s === 1 ? 0.13 : 0.07;
        for (let i = 0; i < n; i++) tick(mp, i * (gap + Math.random() * 0.05), 0.35);
        clickAt = t + (s === 1 ? 2.5 + Math.random() * 3 : 0.9 + Math.random() * 1.2);
      }
      // a long, almost human moan while it wanders
      if (monVisible && s === 1 && t > moanAt) { this.moan(mp); moanAt = t + 9 + Math.random() * 10; }
      // bones settling and snapping as it moves
      if (monVisible && s !== 0 && t > crackAt) { this.crack(mp); crackAt = t + 3 + Math.random() * 6; }
      // chasing: broken roars
      if (s === 3 && t > roarAt) { voice({ f: 140 + Math.random() * 40, to: 85, dur: 0.7 + Math.random() * 0.4, vowel: 'a', vowel2: 'r', vol: 0.5, pos: mp, fry: 34, drive: 12 }); roarAt = t + 1.6 + Math.random() * 1.4; }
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
      if (fear > 0.45 && t > whisperAt) { whisperAt = t + 5 + Math.random() * 7; this.whisper(); }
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
      voice({ f: 68, to: 52, dur: 1.6, vowel: 'o', vowel2: 'u', vol: vol * 0.9, pos, fry: 24, drive: 10 });
      tone({ f: 46, to: 34, dur: 1.5, vol: vol * 0.5, lp: 120, pos });
      noise({ dur: 1.4, f: 420, q: 4, vol: vol * 0.3, pos, buf: BROWN });
    },
    shriek(pos, vol = 0.6) {
      // two broken voices sliding up into a scream, then cracking down
      voice({ f: 380, to: 1250, dur: 0.9, vowel: 'e', vowel2: 'i', vol: vol * 0.55, pos, fry: 38, drive: 14, scale: 1, attack: 0.04, wobble: 0.04 });
      voice({ f: 520, to: 1650, dur: 0.75, vowel: 'a', vowel2: 'i', vol: vol * 0.4, pos, fry: 31, drive: 14, scale: 1.1, attack: 0.03, at: 0.06 });
      voice({ f: 900, to: 300, dur: 0.9, vowel: 'i', vowel2: 'u', vol: vol * 0.35, pos, fry: 22, drive: 18, scale: 1, at: 0.75 });
      noise({ dur: 1.2, f: 3200, q: 1.5, vol: vol * 0.35, pos, to: 1400 });
    },
    moan(pos, vol = 0.4) {
      voice({ f: 118, to: 82, dur: 2.6 + Math.random(), vowel: 'u', vowel2: 'a', vol, pos, fry: 18, drive: 4, attack: 0.5, wobble: 0.03 });
      voice({ f: 236, to: 170, dur: 2.4, vowel: 'o', vowel2: 'u', vol: vol * 0.2, pos, fry: 21, drive: 3, scale: 1, attack: 0.7, at: 0.2, wobble: 0.05 });
    },
    crack(pos) {
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) noise({ dur: 0.018, f: 1800 + Math.random() * 2500, q: 2, type: 'highpass', vol: 0.4, at: i * (0.03 + Math.random() * 0.06), pos, attack: 0.001 });
      tone({ f: 160, to: 60, dur: 0.06, vol: 0.2, pos, attack: 0.001 });
    },
    whisper() {
      // right next to your ear, left or right, a breathy voice you cannot quite make out
      const side = Math.random() < 0.5 ? -1 : 1;
      const rx = -lastFwd.z * side, rz = lastFwd.x * side;
      const p = { x: lastCam.x + rx * 0.45 - lastFwd.x * 0.2, y: lastCam.y + 0.05, z: lastCam.z + rz * 0.45 - lastFwd.z * 0.2, ref: 0.4, roll: 2 };
      const vs = Object.keys(VOWEL);
      let at = 0;
      for (let i = 0; i < 6 + Math.floor(Math.random() * 6); i++) {
        const v = VOWEL[vs[Math.floor(Math.random() * vs.length)]], d = 0.08 + Math.random() * 0.16;
        noise({ dur: d, f: v[1] * (0.9 + Math.random() * 0.3), q: 5, vol: 0.05, at, pos: p, attack: 0.02 });
        noise({ dur: d, f: v[0], q: 4, vol: 0.03, at, pos: p, attack: 0.02 });
        if (Math.random() < 0.35) noise({ dur: 0.07, f: 5200, q: 2, vol: 0.05, at: at + d, pos: p }); // "s"
        at += d + Math.random() * 0.12;
      }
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
