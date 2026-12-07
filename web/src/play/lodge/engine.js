// The Lodge: the 3D client. Runs full screen (landscape on phones), renders the level,
// moves you around, plays the sounds and sends your position to the server.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import * as MAP from '../../../../shared/lodge-map.js';
import { buildWorld } from './world.js';
import { createMonster, createPerson } from './monster.js';
import { createAudio } from './audio.js';
import { isTalking } from '../voice.js';

const COARSE = matchMedia('(pointer: coarse)').matches;
const SPEED = { crouch: 1.35, walk: 2.7, run: 5.3 };
const EYE = { stand: 1.62, crouch: 1.0 };
const NAMES = { fuse: 'fuse', gas: 'fuel can', keys: 'snowmobile keys', gun: 'revolver', ammo: 'bullets' };
const HIDE_NAMES = { k: 'Hide in the closet', l: 'Hide in the locker', b: 'Hide under the bed' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const angLerp = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

const FX_SHADER = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fear: { value: 0 }, hurt: { value: 0 }, blink: { value: 0 }, aspect: { value: 1.6 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, fear, hurt, blink, aspect; varying vec2 vUv;
    float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5;
      float band = floor(uv.y * 48.0);
      float tear = step(0.992 - fear * 0.05, rnd(vec2(band, floor(time * 14.0)))) * (fear + hurt);
      uv.x += tear * (rnd(vec2(time, band)) - 0.5) * 0.08;
      uv += c * dot(c, c) * (0.05 + fear * 0.12);
      float ca = 0.0012 + fear * 0.007 + hurt * 0.025;
      vec3 col = vec3(texture2D(tDiffuse, uv + c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca).b);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), 0.3 + fear * 0.3);
      col *= vec3(0.9, 0.97, 1.1);
      float pulse = fear * (0.5 + 0.5 * sin(time * (6.0 + fear * 8.0)));
      float v = smoothstep(1.15, 0.3 + pulse * 0.12, length(c * vec2(aspect * 0.72, 1.0)));
      col *= mix(0.3, 1.0, v);
      col += (rnd(uv * (time + 1.7)) - 0.5) * (0.05 + fear * 0.08);
      col = mix(col, vec3(0.3, 0.0, 0.0), hurt * 0.4);
      col *= 1.0 - blink;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

function itemMesh(kind) {
  const g = new THREE.Group();
  const m = (color, e = 0.08) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, emissive: color, emissiveIntensity: e });
  const add = (geo, mat, x = 0, y = 0, z = 0, r = [0, 0, 0]) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(...r); o.castShadow = true; g.add(o); return o; };
  if (kind === 'fuse') { add(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 12), m(0xd8d0c0), 0, 0.05, 0, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), m(0xb08a40, 0.15), s * 0.09, 0.05, 0, [0, 0, Math.PI / 2]); }
  if (kind === 'gas') { add(new THREE.BoxGeometry(0.32, 0.4, 0.16), m(0x8a1510, 0.1), 0, 0.2, 0); add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), m(0x222222), 0.1, 0.44, 0); add(new THREE.BoxGeometry(0.16, 0.04, 0.04), m(0x111111), -0.05, 0.42, 0); }
  if (kind === 'keys') { add(new THREE.TorusGeometry(0.04, 0.008, 6, 14), m(0xc8c0a0, 0.2), 0, 0.01, 0, [Math.PI / 2, 0, 0]); add(new THREE.BoxGeometry(0.1, 0.008, 0.025), m(0xb8b090, 0.2), 0.07, 0.01, 0); add(new THREE.BoxGeometry(0.06, 0.02, 0.04), m(0x111111), -0.06, 0.01, 0); }
  if (kind === 'gun') { add(new THREE.BoxGeometry(0.06, 0.06, 0.28), m(0x2a2a2a, 0.06), 0, 0.04, 0); add(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8), m(0x3a3a3a, 0.06), 0, 0.04, 0.02, [Math.PI / 2, 0, 0]); add(new THREE.BoxGeometry(0.05, 0.14, 0.06), m(0x3b2416, 0.06), 0, -0.01, 0.15, [0.5, 0, 0]); g.rotation.z = Math.PI / 2; g.position.y = 0.03; }
  if (kind === 'ammo') { add(new THREE.BoxGeometry(0.14, 0.07, 0.09), m(0x6a5030, 0.08), 0, 0.035, 0); for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 6), m(0xc8a050, 0.2), -0.04 + i * 0.04, 0.09, 0); }
  return g;
}

function nameSprite(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const g = c.getContext('2d'); g.font = '600 26px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.55)';
  const w = Math.min(250, g.measureText(text).width + 20); g.fillRect(128 - w / 2, 6, w, 36); g.fillStyle = '#d8d4cc'; g.fillText(text, 128, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, transparent: true }));
  s.scale.set(1.2, 0.225, 1);
  return s;
}

export function startLodge({ getCtx }) {
  /* ---------- DOM ---------- */
  const root = document.createElement('div');
  root.className = 'lg';
  root.dataset.nosfx = '';
  root.innerHTML = `
    <canvas class="lg__cv"></canvas>
    <div class="lg__slats" hidden></div>
    <div class="lg__hud">
      <div class="lg__rad"><canvas class="lg__radar" width="240" height="240"></canvas><span class="lg__radl"></span></div>
      <div class="lg__obj"></div>
      <div class="lg__msg"></div>
      <div class="lg__dot"></div>
      <div class="lg__prompt"></div>
      <div class="lg__status"><div class="lg__bar lg__stam"><i></i></div><div class="lg__noise"><span>SOUND</span><b></b><b></b><b></b><b></b></div><div class="lg__bar lg__breath" hidden><i></i></div></div>
      <div class="lg__inv"></div>
      <div class="lg__spec" hidden></div>
      <button type="button" class="lg__menu" aria-label="Menu"><i></i><i></i></button>
    </div>
    <div class="lg__touch" ${COARSE ? '' : 'hidden'}>
      <div class="lg__stick"><i></i></div>
      <div class="lg__btns">
        <button type="button" data-b="use" class="lg__b lg__b--use">USE</button>
        <button type="button" data-b="fire" class="lg__b lg__b--fire" hidden>FIRE</button>
        <button type="button" data-b="run" class="lg__b">RUN</button>
        <button type="button" data-b="crouch" class="lg__b">CROUCH</button>
        <button type="button" data-b="light" class="lg__b lg__b--sm">LIGHT</button>
        <button type="button" data-b="drop" class="lg__b lg__b--sm" hidden>DROP</button>
        <button type="button" data-b="breath" class="lg__b lg__b--breath" hidden>HOLD BREATH</button>
      </div>
    </div>
    <div class="lg__scare"></div>
    <div class="lg__intro">
      <div class="lg__card">
        <p class="lg__kicker">MINI MAYHEM PRESENTS</p>
        <h1 class="lg__title">The Lodge</h1>
        <p>A blizzard. A dark ski lodge. Something lives in the walls.</p>
        <p><b>It is blind. It hunts by sound.</b> Running, creaky boards, gunshots and talking all draw it in. Crouch to stay silent.</p>
        <p>Find the <b>fuse</b> for the basement breaker, then the <b>fuel</b> and the <b>keys</b> for the snowmobile in the garage. Start it, and be in the garage when it leaves.</p>
        <p>Your flashlight is <b>off</b>. The radar shows where it is. If it takes you, you wake up somewhere else.</p>
        <p class="lg__keys">${COARSE ? 'Left thumb moves. Right thumb looks. Buttons on the right.' : 'WASD move · Mouse look · Shift run · C crouch · E use · Click shoot · F flashlight · G drop · Space hold breath · Esc menu'}</p>
        <button type="button" class="lg__enter">${COARSE ? 'TAP TO ENTER' : 'CLICK TO ENTER'}</button>
        <p class="lg__small">Use headphones.</p>
      </div>
    </div>
    <div class="lg__rotate"><div><b>Turn your phone sideways</b><span>The Lodge is played in landscape.</span></div></div>
    <div class="lg__pause" hidden>
      <div class="lg__card">
        <h2 class="lg__title lg__title--sm">Paused</h2>
        <label class="lg__row">Look speed <input type="range" min="0.3" max="2.5" step="0.1" data-sens></label>
        <button type="button" class="lg__btn" data-resume>Back to the game</button>
        <button type="button" class="lg__btn lg__btn--ghost" data-room>Show the room and chat</button>
      </div>
    </div>
    <div class="lg__end" hidden></div>`;
  document.body.append(root);
  document.documentElement.classList.add('lg-on');
  const $ = (s) => root.querySelector(s);
  const ui = {
    radar: $('.lg__radar'), radarLabel: $('.lg__radl'), obj: $('.lg__obj'), msg: $('.lg__msg'), prompt: $('.lg__prompt'), inv: $('.lg__inv'), stam: $('.lg__stam i'), breath: $('.lg__breath'), breathI: $('.lg__breath i'),
    noise: [...root.querySelectorAll('.lg__noise b')], spec: $('.lg__spec'), slats: $('.lg__slats'), scare: $('.lg__scare'), intro: $('.lg__intro'), pause: $('.lg__pause'), end: $('.lg__end'),
    fire: $('[data-b="fire"]'), drop: $('[data-b="drop"]'), bbreath: $('[data-b="breath"]'), use: $('[data-b="use"]'), crouch: $('[data-b="crouch"]'), run: $('[data-b="run"]'), light: $('[data-b="light"]'),
  };

  /* ---------- renderer ---------- */
  const canvas = $('.lg__cv');
  const quality = COARSE ? 0.6 : 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, COARSE ? 1.25 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020304);
  scene.fog = new THREE.FogExp2(0x030407, 0.06);
  const camera = new THREE.PerspectiveCamera(72, 1.6, 0.05, 80);
  scene.add(camera);
  const hemi = new THREE.HemisphereLight(0x50648a, 0x120e0a, 2.2); scene.add(hemi);

  const world = buildWorld(scene, { quality });
  const FLASH = 50;
  // a wide flood that fills the whole view (no bright circle), softening only at the very edges
  const flash = new THREE.SpotLight(0xfff0d6, FLASH, 30, 1.2, 0.45, 1.15);
  flash.castShadow = true;
  flash.shadow.mapSize.set(COARSE ? 512 : 1024, COARSE ? 512 : 1024);
  flash.shadow.bias = -0.0006; flash.shadow.camera.near = 0.2; flash.shadow.camera.far = 28;
  scene.add(flash, flash.target);
  const fill = new THREE.PointLight(0x8899aa, 0.35, 5, 2); scene.add(fill);
  const powerLights = [[1, 5, 4], [1, 12, 9], [0, 12, 16], [1, 19, 4]].map(([l, x, z]) => { const p = new THREE.PointLight(0xffb066, 0, 11, 1.6); p.position.set(MAP.center(x), l * MAP.LH + 2.4, MAP.center(z)); scene.add(p); return p; });
  const fireLight = new THREE.PointLight(0xff6a20, 2.2, 7, 2); fireLight.position.set(world.fire.x, world.fire.y, world.fire.z); scene.add(fireLight);
  const muzzle = new THREE.PointLight(0xffc27a, 0, 12, 2); scene.add(muzzle);
  const others = [0, 1].map(() => { const s = new THREE.SpotLight(0xffeedd, 0, 14, 0.42, 0.6, 1.5); scene.add(s, s.target); return s; });
  const headlight = new THREE.SpotLight(0xe8f0ff, 0, 18, 0.6, 0.5, 1.3); scene.add(headlight, headlight.target);
  headlight.position.set(world.sled.position.x, MAP.LH + 1, world.sled.position.z - 1); headlight.target.position.set(world.sled.position.x, MAP.LH, world.sled.position.z + 6);

  // dust in the flashlight beam
  const DUST = COARSE ? 220 : 420;
  const dustGeo = new THREE.BufferGeometry();
  const dp = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST * 3; i++) dp[i] = (Math.random() - 0.5) * 10;
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { cam: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3() }, on: { value: 1 }, t: { value: 0 } },
    vertexShader: `uniform vec3 cam, dir; uniform float on, t; varying float a;
      void main(){ vec3 p = position; p.y += sin(t*0.3 + p.x*3.0)*0.15; p.x += cos(t*0.2 + p.z*2.0)*0.12;
        vec3 w = cam + mod(p + 5.0, 10.0) - 5.0; vec3 d = w - cam; float dl = length(d);
        a = on * smoothstep(0.45, 0.8, dot(d / dl, dir)) * smoothstep(7.0, 1.0, dl) * smoothstep(0.2, 0.8, dl);
        vec4 mv = modelViewMatrix * vec4(w, 1.0); gl_PointSize = clamp(5.0 / -mv.z, 1.0, 3.5); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying float a; void main(){ vec2 c = gl_PointCoord - 0.5; if (dot(c,c) > 0.25) discard; gl_FragColor = vec4(0.9, 0.86, 0.78, a * 0.32); }',
  });
  const dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  const fxPass = new ShaderPass(FX_SHADER); // after OutputPass: works on display colours
  composer.addPass(fxPass);

  const monster = createMonster();
  scene.add(monster.root);

  // what you hold
  const hand = new THREE.Group(); camera.add(hand); hand.position.set(0.24, -0.24, -0.45);
  const gunView = itemMesh('gun'); gunView.rotation.set(0, 0, 0); gunView.scale.setScalar(1.3); gunView.visible = false; hand.add(gunView);
  const heldView = new THREE.Group(); camera.add(heldView); heldView.position.set(-0.26, -0.26, -0.5);
  const torch = new THREE.Group(); hand.add(torch);
  const torchMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.45, metalness: 0.7 });
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.17, 12), torchMat); tb.rotation.x = Math.PI / 2; torch.add(tb);
  const th = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.019, 0.05, 14), torchMat); th.rotation.x = Math.PI / 2; th.position.z = -0.1; torch.add(th);
  const tl = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), new THREE.MeshBasicMaterial({ color: 0xfff4dc })); tl.position.z = -0.126; tl.rotation.y = Math.PI; torch.add(tl);
  torch.position.set(0.1, -0.06, 0.04); torch.rotation.set(0.08, 0.06, 0);

  /* ---------- state ---------- */
  const me = { x: 0, z: 0, l: 1, y: 0, eye: EYE.stand, yaw: Math.PI, pitch: 0, vx: 0, vz: 0, crouch: false, run: false, stamina: 1, light: false, alive: true, hidden: null, breathOn: false, breath: 1, item: null, gun: false, ammo: 0, placed: false, stepD: 0, bob: 0, shake: 0, recoil: 0, fireAt: 0 };
  let view = null, started = false, paused = false, minimized = false, destroyed = false, power = false, escapeOn = false;
  let audio = null;
  const snaps = [];
  const remote = new Map(); // pid -> { fig, tag, last }
  const items = new Map();
  const keys = new Set();
  const touch = { stick: null, look: null, mx: 0, my: 0, run: false };
  let sens = +(localStorage.getItem('lg-sens') || (COARSE ? 1.2 : 1));
  $('[data-sens]').value = sens;
  let scare = null, specIdx = 0, msgTimer = 0, sendAt = 0, hudAt = 0, prevT = performance.now(), monPrev = null, monSpeed = 0, monStepD = 0, endShown = false;
  const mon = { x: 0, y: 0, z: 0, yaw: 0, s: 0, l: 0 };
  const dbg = {};

  function say(text, ms = 3200, cls = '') {
    ui.msg.innerHTML = `<span class="${cls}">${esc(text)}</span>`;
    ui.msg.classList.add('is-in');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => ui.msg.classList.remove('is-in'), ms);
  }
  const ctx = () => getCtx();
  const act = (msg) => ctx()?.send(msg);

  /* ---------- input ---------- */
  function enter() {
    if (!audio) { try { audio = createAudio(); } catch { audio = null; } }
    audio?.resume();
    ui.intro.hidden = true;
    started = true;
    paused = false;
    ui.pause.hidden = true;
    if (lightHint && !me.light) setTimeout(() => { if (lightHint && !me.light) say(COARSE ? 'It is pitch dark. Tap LIGHT to turn on your flashlight.' : 'It is pitch dark. Press F to turn on your flashlight.', 5000); }, 900);
    if (COARSE) {
      try { const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); p?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch {}
    } else lockPointer();
  }
  function lockPointer() { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch {} }
  $('.lg__enter').addEventListener('click', enter);
  $('[data-resume]').addEventListener('click', enter);
  $('[data-room]').addEventListener('click', () => minimize());
  $('[data-sens]').addEventListener('input', (e) => { sens = +e.target.value; localStorage.setItem('lg-sens', sens); });
  $('.lg__menu').addEventListener('click', () => pause());
  function pause() { paused = true; ui.pause.hidden = false; try { document.exitPointerLock?.(); } catch {} keys.clear(); }
  canvas.addEventListener('click', () => { if (started && !paused && !COARSE && document.pointerLockElement !== canvas) lockPointer(); });
  document.addEventListener('pointerlockchange', () => { if (!destroyed && started && !COARSE && document.pointerLockElement !== canvas && !minimized && !scare && !endShown) pause(); });
  const onMouse = (e) => {
    if (document.pointerLockElement !== canvas) return;
    look(e.movementX * 0.0022 * sens, e.movementY * 0.0022 * sens);
  };
  document.addEventListener('mousemove', onMouse);
  function look(dx, dy) {
    me.yaw -= dx; me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - dy));
    if (me.hidden) {
      const h = MAP.SPOTS.hides.find((q) => q.id === me.hidden);
      const base = Math.atan2(-h.fx, -h.fz);
      let d = me.yaw - base; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      me.yaw = base + Math.max(-0.9, Math.min(0.9, d));
      me.pitch = Math.max(-0.5, Math.min(0.4, me.pitch));
    }
  }
  const onKey = (e, down) => {
    if (minimized || !started) return;
    if (e.target.matches?.('input, textarea')) return;
    const k = e.code;
    if (down) keys.add(k); else keys.delete(k);
    if (!down) { if (k === 'Space') breathe(false); return; }
    if (e.repeat) return;
    if (k === 'Escape' && !paused && !endShown && !scare) { pause(); return; }
    if (k === 'KeyE') use();
    if (k === 'KeyF') toggleLight();
    if (k === 'KeyG') drop();
    if (k === 'KeyC') me.crouch = !me.crouch;
    if (k === 'Space') { e.preventDefault(); breathe(true); }
    if (k === 'Tab' || k === 'KeyQ') { e.preventDefault(); specIdx++; }
  };
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false);
  document.addEventListener('keydown', kd); document.addEventListener('keyup', ku);
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === canvas) fire(); });

  // touch: left half = stick, right half = look, plus buttons
  const tz = $('.lg__touch'), stickEl = $('.lg__stick'), knob = $('.lg__stick i');
  tz.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-b]');
    if (b) { e.preventDefault(); button(b.dataset.b, true, b); b.setPointerCapture?.(e.pointerId); b.classList.add('is-down'); return; }
    if (e.clientX < innerWidth * 0.42 && touch.stick == null) {
      touch.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      stickEl.style.left = `${e.clientX}px`; stickEl.style.top = `${e.clientY}px`; stickEl.classList.add('is-on');
    } else if (touch.look == null) touch.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  tz.addEventListener('pointermove', (e) => {
    if (touch.stick?.id === e.pointerId) {
      let dx = e.clientX - touch.stick.x, dy = e.clientY - touch.stick.y;
      const d = Math.hypot(dx, dy), R = 56;
      if (d > R) { dx *= R / d; dy *= R / d; }
      touch.mx = dx / R; touch.my = dy / R;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (touch.look?.id === e.pointerId) {
      look((e.clientX - touch.look.x) * 0.0055 * sens, (e.clientY - touch.look.y) * 0.0055 * sens);
      touch.look.x = e.clientX; touch.look.y = e.clientY;
    }
  });
  const endTouch = (e) => {
    const b = e.target.closest?.('[data-b]');
    if (b) { button(b.dataset.b, false, b); b.classList.remove('is-down'); }
    if (touch.stick?.id === e.pointerId) { touch.stick = null; touch.mx = touch.my = 0; knob.style.transform = ''; stickEl.classList.remove('is-on'); }
    if (touch.look?.id === e.pointerId) touch.look = null;
  };
  tz.addEventListener('pointerup', endTouch); tz.addEventListener('pointercancel', endTouch);
  function button(b, down, el) {
    if (b === 'run') touch.run = down;
    if (!down) { if (b === 'breath') breathe(false); return; }
    if (b === 'use') use();
    if (b === 'fire') fire();
    if (b === 'crouch') { me.crouch = !me.crouch; el.classList.toggle('is-on', me.crouch); }
    if (b === 'light') toggleLight();
    if (b === 'drop') drop();
    if (b === 'breath') breathe(true);
  }
  ui.spec.addEventListener('click', () => specIdx++);

  /* ---------- actions ---------- */
  function toggleLight() { if (!me.alive) return; me.light = !me.light; audio?.click(); lightHint = false; }
  let lightHint = true;
  function drop() { if (me.alive && me.item && !me.hidden) act({ type: 'drop' }); }
  function breathe(on) { if (!me.hidden) return; me.breathOn = on; act({ type: 'breath', on }); }
  function fire() {
    if (!me.alive || me.hidden || !me.gun || !started || paused) return;
    const t = performance.now();
    if (t < me.fireAt) return;
    me.fireAt = t + 750;
    if (me.ammo <= 0) { audio?.click(); say('Out of bullets.', 1500); return; }
    me.ammo--;
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    act({ type: 'shoot', dx: d.x, dy: d.y, dz: d.z });
    me.recoil = 1; me.shake = Math.max(me.shake, 0.35);
    muzzle.position.copy(camera.position).add(d.multiplyScalar(0.6)); muzzle.intensity = 30;
    audio?.gun(null);
  }
  let target = null;
  function findTarget() {
    if (!me.alive || me.hidden) return null;
    const fwd = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
    let best = null;
    const consider = (o, d, x, z) => {
      const dir = new THREE.Vector3(x - me.x, 0, z - me.z); const l = dir.length() || 1;
      const facing = dir.dot(fwd) / l;
      if (l > d.r || (l > 0.9 && facing < 0.35)) return;
      const score = l - facing;
      if (!best || score < best.score) best = { ...o, score };
    };
    for (const it of view?.items || []) if (it.l === me.l) consider({ kind: 'item', id: it.id, label: `Pick up the ${NAMES[it.kind]}` }, { r: 2.1 }, it.x, it.z);
    for (const h of MAP.SPOTS.hides) if (h.l === me.l) consider({ kind: 'hide', id: h.id, label: HIDE_NAMES[h.kind] }, { r: 2.2 }, MAP.center(h.cx) + h.fx * 0.8, MAP.center(h.cz) + h.fz * 0.8);
    const b = MAP.SPOTS.breaker, s = MAP.SPOTS.sled;
    if (b.l === me.l) consider({ kind: 'breaker', label: power ? 'The power is on' : me.item === 'fuse' ? 'Put the fuse in the breaker' : 'Breaker box: it needs a fuse' }, { r: 2.4 }, MAP.center(b.cx), MAP.center(b.cz));
    if (s.l === me.l && power) {
      const label = escapeOn ? 'The engine is running' : view?.gas && view?.keys ? 'START THE ENGINE' : me.item === 'gas' && !view?.gas ? 'Fill the tank' : me.item === 'keys' && !view?.keys ? 'Put the keys in' : `Snowmobile: needs ${[!view?.gas && 'fuel', !view?.keys && 'keys'].filter(Boolean).join(' and ')}`;
      consider({ kind: 'sled', label }, { r: 2.7 }, MAP.center(s.cx), MAP.center(s.cz));
    }
    return best;
  }
  function use() {
    if (!started || paused || !me.alive) return;
    if (me.hidden) { act({ type: 'unhide' }); leaveHide(); return; }
    const t = target;
    if (!t) return;
    if (t.kind === 'item') act({ type: 'pick', id: t.id });
    if (t.kind === 'hide') { act({ type: 'hide', id: t.id }).then?.((r) => { if (!r?.error) enterHide(t.id); }); }
    if (t.kind === 'breaker' && me.item === 'fuse' && !power) act({ type: 'use', what: 'breaker' });
    if (t.kind === 'sled' && !escapeOn && (view?.gas && view?.keys || ['gas', 'keys'].includes(me.item))) act({ type: 'use', what: 'sled' });
  }
  function enterHide(id) {
    const h = MAP.SPOTS.hides.find((q) => q.id === id);
    me.hidden = id; me.breathOn = false;
    me.yaw = Math.atan2(-h.fx, -h.fz); me.pitch = h.kind === 'b' ? 0.05 : -0.05;
    ui.slats.hidden = false; ui.slats.dataset.kind = h.kind;
    audio?.door({ x: MAP.center(h.cx), y: h.l * MAP.LH + 1, z: MAP.center(h.cz) });
  }
  function leaveHide() {
    const h = MAP.SPOTS.hides.find((q) => q.id === me.hidden);
    me.hidden = null; me.breathOn = false;
    ui.slats.hidden = true;
    if (h) { me.x = MAP.center(h.cx + h.fx); me.z = MAP.center(h.cz + h.fz); me.l = h.l; audio?.door({ x: me.x, y: me.l * MAP.LH + 1, z: me.z }); }
  }

  /* ---------- networking in ---------- */
  function onTick(d) {
    snaps.push({ at: performance.now(), d });
    if (snaps.length > 12) snaps.shift();
    const mine = d.p[ctx()?.me];
    if (mine) { me.breath = mine[9]; if (!mine[10] && me.alive) { /* handled by caught event */ } }
  }
  function sample() {
    if (!snaps.length) return null;
    const rt = performance.now() - 120;
    let a = snaps[0], b = snaps[0];
    for (let i = 0; i < snaps.length - 1; i++) if (snaps[i].at <= rt && snaps[i + 1].at >= rt) { a = snaps[i]; b = snaps[i + 1]; break; }
    if (rt > snaps[snaps.length - 1].at) a = b = snaps[snaps.length - 1];
    const k = b.at > a.at ? Math.min(1, Math.max(0, (rt - a.at) / (b.at - a.at))) : 1;
    return { a: a.d, b: b.d, k };
  }

  function onEvent(e) {
    const myId = ctx()?.me;
    const at = (o) => ({ x: o.x, y: (o.y != null ? o.y : (o.l ?? 1) * MAP.LH + 1.2), z: o.z });
    switch (e.e) {
      case 'wake': audio?.shriek(at(e), 0.9); say('Something woke up in the basement.', 4200, 'is-red'); flicker(1.2); break;
      case 'spotted': if (e.pid === myId) { audio?.stinger(0.7); say('IT HEARD YOU. RUN.', 2200, 'is-red'); me.shake = 0.5; } break;
      case 'growl': audio?.growl(at(e), 0.45); break;
      case 'knock': audio?.knock(at(e)); break;
      case 'vent': audio?.knock(at(e)); if (e.out) audio?.growl(at(e), 0.35); break;
      case 'gasp': if (e.pid === myId) { audio?.gasp(); say('You gasped for air!', 1800, 'is-red'); } break;
      case 'shot': if (e.pid !== myId) { audio?.gun(at(e)); muzzle.position.set(e.x, e.y, e.z); muzzle.intensity = 25; } if (e.pid === myId && e.hit) say('HIT. It is stunned. Move!', 2000); break;
      case 'stun': audio?.shriek(at(e), 1); if (!e.hit) say(`It is stunned for ${e.secs} seconds.`, 2200); break;
      case 'caught':
        if (e.pid === myId) { startScare(); deaths++; }
        else { audio?.scream(at(e)); say(`${nameOf(e.pid)} was taken. They will wake up somewhere else.`, 3500, 'is-red'); }
        break;
      case 'respawn': if (e.pid == null || e.pid === myId) respawn(e.x, e.z, e.l, e.yaw); break;
      case 'power': power = true; audio?.power(); say('The power is back. The garage door is open.', 4200); flicker(2); break;
      case 'sled': say(`${nameOf(e.by)} ${e.part === 'gas' ? 'filled the tank' : 'put the keys in'}.`, 3000); break;
      case 'engine': escapeOn = true; audio?.engine(true, { x: world.sled.position.x, y: MAP.LH + 0.8, z: world.sled.position.z }); say('THE ENGINE IS RUNNING. EVERYONE TO THE GARAGE.', 5000, 'is-red'); break;
      case 'got': audio?.pickup(); say(e.kind === 'ammo' ? `Picked up ${e.n} bullet${e.n === 1 ? '' : 's'}.` : `Picked up the ${NAMES[e.kind]}.`, 1800); break;
      case 'end': showEnd(e); break;
    }
  }
  let flickerUntil = 0, doorK = 0;
  function flicker(sec) { flickerUntil = performance.now() + sec * 1000; }
  const nameOf = (pid) => ctx()?.member(pid)?.name || 'Someone';

  let deaths = 0;

  /* ---------- radar (top left): where it is, relative to where you look ---------- */
  const rc = ui.radar.getContext('2d');
  const RANGE = 26;
  function drawRadar(T) {
    const W = ui.radar.width, R = W / 2 - 6, c = W / 2;
    rc.clearRect(0, 0, W, W);
    rc.fillStyle = 'rgba(6,10,8,.78)'; rc.beginPath(); rc.arc(c, c, R, 0, 7); rc.fill();
    rc.strokeStyle = 'rgba(120,200,140,.22)'; rc.lineWidth = 2;
    for (const k of [1, 0.66, 0.33]) { rc.beginPath(); rc.arc(c, c, R * k, 0, 7); rc.stroke(); }
    rc.beginPath(); rc.moveTo(c - R, c); rc.lineTo(c + R, c); rc.moveTo(c, c - R); rc.lineTo(c, c + R); rc.stroke();
    // sweep
    const sw = (T * 2.4) % (Math.PI * 2);
    for (let i = 0; i < 14; i++) {
      rc.strokeStyle = `rgba(120,220,150,${0.32 * (1 - i / 14)})`;
      rc.beginPath(); rc.moveTo(c, c); rc.lineTo(c + Math.cos(sw - i * 0.04) * R, c + Math.sin(sw - i * 0.04) * R); rc.stroke();
    }
    const yaw = me.yaw;
    const toR = (x, z) => {
      const dx = x - me.x, dz = z - me.z;
      const rx = dx * Math.cos(yaw) - dz * Math.sin(yaw);          // to the right
      const fw = -dx * Math.sin(yaw) - dz * Math.cos(yaw);         // ahead
      let px = rx / RANGE * R, py = -fw / RANGE * R;
      const d = Math.hypot(px, py), out = d > R - 8;
      if (out) { px *= (R - 8) / d; py *= (R - 8) / d; }
      return { x: c + px, y: c + py, out, dist: Math.hypot(dx, dz) };
    };
    // the others
    for (const r of remote.values()) {
      if (!r.alive || r.x == null) continue;
      const p = toR(r.x, r.z);
      rc.fillStyle = r.l === me.l ? 'rgba(200,230,210,.85)' : 'rgba(200,230,210,.35)';
      rc.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
    // you
    rc.fillStyle = '#d8f0de'; rc.beginPath(); rc.moveTo(c, c - 11); rc.lineTo(c + 8, c + 8); rc.lineTo(c, c + 4); rc.lineTo(c - 8, c + 8); rc.closePath(); rc.fill();
    // the monster
    let label = '';
    if (mon.s === 5) label = 'IN THE WALLS';
    else if (snaps.length) {
      const p = toR(mon.x, mon.z);
      const same = mon.l === me.l;
      const pulse = 0.55 + 0.45 * Math.sin(T * (mon.s === 3 ? 14 : 5));
      rc.fillStyle = `rgba(230,40,30,${same ? 0.55 + pulse * 0.45 : 0.4})`;
      rc.strokeStyle = '#e8281e'; rc.lineWidth = 3;
      rc.beginPath(); rc.arc(p.x, p.y, same ? 9 + pulse * 3 : 8, 0, 7);
      if (same) rc.fill(); else rc.stroke();
      if (!same) { rc.fillStyle = '#e8281e'; rc.font = '700 20px monospace'; rc.textAlign = 'center'; rc.fillText(mon.l > me.l ? '\u25B2' : '\u25BC', p.x, p.y + 7); }
      label = `${Math.round(p.dist)} M · ${same ? 'THIS FLOOR' : mon.l > me.l ? 'ABOVE YOU' : 'BELOW YOU'}${mon.s === 3 ? ' · HUNTING' : mon.s === 6 ? ' · STUNNED' : ''}`;
    }
    if (label !== drawRadar.label) { drawRadar.label = label; ui.radarLabel.textContent = label; }
  }
  function respawn(x, z, l, yaw) {
    if (me.alive) return;
    me.x = x; me.z = z; me.l = l; me.y = MAP.floorY(l, x, z); me.yaw = yaw ?? me.yaw; me.pitch = 0;
    me.vx = me.vz = 0; me.alive = true; me.hidden = null; me.breathOn = false; me.stamina = 1; me.crouch = false;
    scare = null; ui.scare.classList.remove('is-on'); ui.slats.hidden = true;
    wakeK = 1;
    audio?.gasp();
    say('You wake up somewhere else in the dark. It has lost you. For now.', 4200);
    if (!COARSE && started && !paused) { try { canvas.requestPointerLock?.(); } catch {} }
  }
  let wakeK = 0;
  function startScare() {
    me.alive = false;
    if (me.hidden) { ui.slats.hidden = true; me.hidden = null; }
    scare = { t0: performance.now() };
    audio?.jumpscare();
    try { document.exitPointerLock?.(); } catch {}
  }
  function showEnd(e) {
    if (endShown) return;
    endShown = true;
    const myId = ctx()?.me;
    const mine = (e.escaped || []).includes(myId);
    audio?.engine(false);
    ui.end.hidden = false;
    ui.end.innerHTML = `<div class="lg__card"><p class="lg__kicker">${e.result === 'escape' ? 'DAWN' : 'THE LODGE'}</p><h2 class="lg__title">${mine ? 'You escaped' : e.result === 'escape' ? 'Left behind' : e.result === 'dawn' ? 'Dawn came' : 'Nobody escaped'}</h2>
      <p>${e.result === 'escape' ? `${(e.escaped || []).map((id) => esc(nameOf(id))).join(', ')} made it out on the snowmobile.` : 'The lodge is quiet again. It is still listening.'}</p>
      <button type="button" class="lg__btn" data-close>Back to the room</button></div>`;
    ui.end.querySelector('[data-close]').addEventListener('click', () => minimize());
    try { document.exitPointerLock?.(); } catch {}
  }

  /* ---------- view (from room snapshots) ---------- */
  function update(v) {
    const first = !view;
    view = v;
    if (!v) return;
    const m = v.me;
    if (first && m) { me.x = m.x; me.z = m.z; me.l = m.l; me.yaw = Math.PI; me.y = MAP.floorY(me.l, me.x, me.z); }
    if (m) {
      me.item = m.item; me.gun = m.gun;
      if (performance.now() > me.fireAt) me.ammo = m.ammo;
      if (!m.alive && me.alive && !scare) { me.alive = false; }
      if (m.alive && !me.alive && !scare && started) respawn(m.x, m.z, m.l, m.yaw);
      if (!m.hidden && me.hidden && m.alive) leaveHide();
    } else me.alive = false;
    if (v.power && !power) { power = true; }
    if (v.phase === 'escape') escapeOn = true;
    // items on the floor
    const seen = new Set();
    for (const it of v.items) {
      seen.add(it.id);
      if (!items.has(it.id)) { const g = itemMesh(it.kind); g.position.set(it.x, it.l * MAP.LH + 0.02, it.z); g.rotation.y = Math.random() * 6; scene.add(g); items.set(it.id, g); }
    }
    for (const [id, g] of items) if (!seen.has(id)) { scene.remove(g); items.delete(id); }
    // held item in the left hand
    heldView.clear();
    if (me.item && me.alive) { const g = itemMesh(me.item); g.scale.setScalar(me.item === 'keys' ? 2 : 1); heldView.add(g); }
    gunView.visible = me.gun && me.alive;
    ui.fire.hidden = !me.gun;
    ui.drop.hidden = !me.item;
    if (v.phase === 'end' && !endShown) showEnd({ result: v.result, escaped: v.ids.filter((id) => v.players[id]?.escaped) });
    hud(true);
  }

  /* ---------- HUD ---------- */
  function hud(force) {
    const t = performance.now();
    if (!force && t - hudAt < 120) return;
    hudAt = t;
    const v = view;
    if (!v) return;
    const row = (done, text) => `<li class="${done ? 'is-done' : ''}"><i></i>${text}</li>`;
    const left = v.escapeAt ? Math.max(0, Math.ceil((v.escapeAt - Date.now()) / 1000)) : 0;
    ui.obj.innerHTML = `<ul>
      ${row(v.power, 'Restore the power <em>fuse &rarr; basement breaker</em>')}
      ${row(v.gas, 'Fuel the snowmobile')}
      ${row(v.keys, 'Find the snowmobile keys')}
      ${row(false, escapeOn ? `<b>GET TO THE GARAGE: ${left}s</b>` : 'Start the engine and escape')}
    </ul>`;
    const inv = [];
    if (me.item) inv.push(`<span class="lg__tag">${esc(NAMES[me.item]).toUpperCase()}</span>`);
    if (me.gun) inv.push(`<span class="lg__ammo">${'<i class="on"></i>'.repeat(Math.max(0, me.ammo))}${'<i></i>'.repeat(Math.max(0, 6 - me.ammo))}</span>`);
    else if (me.ammo) inv.push(`<span class="lg__tag">${me.ammo} BULLETS (NO GUN)</span>`);
    ui.inv.innerHTML = inv.join('');
    const p = target && !me.hidden ? target.label : me.hidden ? (COARSE ? 'Tap USE to climb out' : 'E to climb out · hold Space to hold your breath') : '';
    ui.prompt.textContent = p ? (COARSE || me.hidden ? p : `E  ${p}`) : '';
    ui.use.textContent = me.hidden ? 'OUT' : 'USE';
    ui.use.classList.toggle('is-ready', !!target || !!me.hidden);
    ui.bbreath.hidden = !me.hidden;
    ui.breath.hidden = !me.hidden;
    ui.crouch.classList.toggle('is-on', me.crouch);
    ui.light.classList.toggle('is-on', me.light);
  }

  /* ---------- main loop ---------- */
  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    fxPass.uniforms.aspect.value = w / h;
  }
  addEventListener('resize', resize);
  resize();

  const tmp = new THREE.Vector3();
  let raf = 0, alive = 0, hostGone = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (destroyed) return;
    if (++alive % 30 === 0) { hostGone = document.querySelector('[data-lodge-host]') ? 0 : hostGone + 1; if (hostGone >= 3) { destroy(); return; } }
    if (minimized) return;
    const t = performance.now();
    const dt = Math.min(0.05, (t - prevT) / 1000);
    prevT = t;
    const T = t / 1000;
    const myId = ctx()?.me;

    // ---- remote state ----
    const s = sample();
    let monVisible = false;
    if (s) {
      const A = s.a.m, B = s.b.m, k = s.k;
      mon.x = A[0] + (B[0] - A[0]) * k; mon.y = A[1] + (B[1] - A[1]) * k; mon.z = A[2] + (B[2] - A[2]) * k;
      mon.yaw = angLerp(A[3], B[3], k); mon.s = B[4]; mon.l = B[5];
      if (dbg.mon) Object.assign(mon, dbg.mon);
      if (monPrev) { const d = Math.hypot(mon.x - monPrev.x, mon.z - monPrev.z); monSpeed = monSpeed * 0.85 + (d / Math.max(dt, 0.001)) * 0.15; monStepD += d; }
      monPrev = { x: mon.x, z: mon.z };
      monVisible = mon.s !== 5;
      monster.root.visible = monVisible && !scare;
      monster.root.position.set(mon.x, mon.y, mon.z);
      monster.root.rotation.y = mon.yaw + Math.PI;
      monster.animate(mon.s, monSpeed, dt, T);
      if (monVisible && monStepD > (mon.s === 3 ? 1.6 : 1.1) && audio) { monStepD = 0; audio.monsterStep({ x: mon.x, y: mon.y, z: mon.z }, mon.s === 3 ? 1.3 : 0.8); }
      // other players
      const ids = Object.keys(s.b.p);
      for (const id of ids) {
        if (id === myId) continue;
        const pa = s.a.p[id] || s.b.p[id], pb = s.b.p[id];
        let r = remote.get(id);
        if (!r) { const fig = createPerson([0x2d3b4a, 0x4a2d2d, 0x2d4a33, 0x4a442d, 0x3a2d4a][remote.size % 5]); scene.add(fig.root); const tag = nameSprite(nameOf(id)); scene.add(tag); r = { fig, tag, prev: null, sp: 0, stepD: 0 }; remote.set(id, r); }
        const x = pa[0] + (pb[0] - pa[0]) * k, y = pa[1] + (pb[1] - pa[1]) * k, z = pa[2] + (pb[2] - pa[2]) * k;
        const show = pb[10] && !pb[8];
        r.fig.root.visible = show; r.tag.visible = show && Math.hypot(x - me.x, z - me.z) < 9;
        r.fig.root.position.set(x, y, z); r.fig.root.rotation.y = angLerp(pa[3], pb[3], k) + Math.PI;
        r.tag.position.set(x, y + 2.05, z);
        if (r.prev) { const d = Math.hypot(x - r.prev.x, z - r.prev.z); r.sp = r.sp * 0.8 + (d / Math.max(dt, 0.001)) * 0.2; r.stepD += d; }
        r.prev = { x, z };
        r.fig.animate(r.sp, pb[7] === 1, dt, pb[4]);
        r.x = x; r.y = y; r.z = z; r.yaw = pb[3]; r.pitch = pb[4]; r.fl = pb[6] && show; r.alive = !!pb[10]; r.hidden = !!pb[8]; r.l = pb[5];
        if (show && audio && r.stepD > (pb[7] === 3 ? 1.6 : 0.8) && pb[7] >= 2) { r.stepD = 0; audio.step(r.l === 0 ? 'concrete' : 'wood', pb[7] === 3 ? 0.12 : 0.05, { x, y, z }); }
      }
      for (const [id, r] of remote) if (!s.b.p[id]) { scene.remove(r.fig.root, r.tag); remote.delete(id); }
    }

    // ---- my movement ----
    if (started && !paused && me.alive && !me.hidden && !scare) {
      let fx = 0, fz = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) fz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) fz += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) fx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) fx += 1;
      fx += touch.mx; fz += touch.my;
      const mag = Math.min(1, Math.hypot(fx, fz));
      const wantRun = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.run) && mag > 0.5 && !me.crouch;
      me.crouch = me.crouch || keys.has('ControlLeft');
      if (keys.has('ControlLeft') === false && me._ctrl) me.crouch = false;
      me._ctrl = keys.has('ControlLeft');
      me.run = wantRun && me.stamina > 0.02;
      if (me.run) me.stamina = Math.max(0, me.stamina - dt / 4.5); else me.stamina = Math.min(1, me.stamina + dt / 7);
      const sp = (me.crouch ? SPEED.crouch : me.run ? SPEED.run : SPEED.walk) * mag;
      let dx = 0, dz = 0;
      if (mag > 0.01) {
        const nx = fx / Math.hypot(fx, fz), nz = fz / Math.hypot(fx, fz);
        const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
        dx = (nx * cos + nz * sin) * sp; dz = (-nx * sin + nz * cos) * sp;
      }
      me.vx += (dx - me.vx) * Math.min(1, dt * 10); me.vz += (dz - me.vz) * Math.min(1, dt * 10);
      const np = MAP.move({ x: me.x, z: me.z, l: me.l }, me.vx * dt, me.vz * dt, 0.3, power);
      const moved = Math.hypot(np.x - me.x, np.z - me.z);
      me.x = np.x; me.z = np.z; me.l = np.l;
      const spd = moved / Math.max(dt, 0.001);
      me.spd = spd;
      if (spd > 0.3) {
        me.bob += dt * (me.run ? 13 : me.crouch ? 6 : 9);
        me.stepD += moved;
        const stride = me.run ? 1.5 : me.crouch ? 0.7 : 0.95;
        if (me.stepD > stride) {
          me.stepD = 0;
          const creaky = MAP.isCreaky(me.l, me.x, me.z);
          audio?.step(creaky && !me.crouch ? 'creak' : me.l === 0 ? 'concrete' : 'wood', me.crouch ? 0.025 : me.run ? 0.16 : 0.08);
        }
      }
    }
    // ---- camera ----
    me.eye += ((me.crouch ? EYE.crouch : EYE.stand) - me.eye) * Math.min(1, dt * 8);
    const fy = MAP.floorY(me.l, me.x, me.z);
    me.y += (fy - me.y) * Math.min(1, dt * 14);
    me.shake = Math.max(0, me.shake - dt * 1.5);
    me.recoil = Math.max(0, me.recoil - dt * 5);
    const fear = computeFear();
    const breathe = Math.sin(T * 1.7) * 0.004;
    let cx = me.x, cy = me.y + me.eye + Math.abs(Math.sin(me.bob)) * (me.run ? 0.06 : 0.03) * (me.spd > 0.3 ? 1 : 0) + breathe, cz = me.z;
    let yaw = me.yaw, pitch = me.pitch + me.recoil * 0.12;
    if (me.hidden) {
      const h = MAP.SPOTS.hides.find((q) => q.id === me.hidden);
      cx = MAP.center(h.cx) + h.fx * (h.kind === 'b' ? 0.55 : 0.2); cz = MAP.center(h.cz) + h.fz * (h.kind === 'b' ? 0.55 : 0.2);
      cy = h.l * MAP.LH + (h.kind === 'b' ? 0.22 : 1.45) + (me.breathOn ? 0 : Math.sin(T * 2.2) * 0.006);
    }
    let spectating = null;
    camera.position.set(cx + (Math.random() - 0.5) * me.shake * 0.12, cy + (Math.random() - 0.5) * me.shake * 0.12, cz);
    if (me.alive || spectating) camera.rotation.set(pitch, yaw, Math.sin(me.bob * 0.5) * (me.run ? 0.012 : 0.004), 'YXZ');
    camera.fov += ((me.run ? 79 : 72) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();

    // ---- jump scare ----
    let hurt = 0, blink = 0;
    if (scare) {
      const e = (t - scare.t0) / 1000;
      monster.root.visible = e < 1.6;
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); f.y = 0; f.normalize();
      monster.root.position.set(camera.position.x + f.x * 0.7, camera.position.y - 2.45 + Math.sin(e * 40) * 0.02, camera.position.z + f.z * 0.7);
      monster.root.rotation.y = Math.atan2(-f.x, -f.z);
      monster.animate(8, 0, dt, T);
      me.shake = 1;
      hurt = e < 1.6 ? 0.6 + Math.sin(e * 30) * 0.4 : 0;
      blink = e < 1.6 ? 0 : Math.min(1, (e - 1.6) * 2) * (e > 3.4 ? Math.max(0, 1 - (e - 3.4)) : 1);
      ui.scare.classList.toggle('is-on', e < 1.6);
      if (e > 4.4) { scare = null; ui.scare.classList.remove('is-on'); say('You were taken. You will wake up again…', 3000, 'is-red'); }
    }

    // ---- lights ----
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const holder = spectating ? remote.get(spectating) : null;
    const lightOn = spectating ? holder?.fl : me.light && me.alive;
    flash.position.copy(camera.position).add(tmp.set(0.18, -0.2, 0).applyQuaternion(camera.quaternion));
    flash.target.position.copy(camera.position).add(lookDir.clone().multiplyScalar(6));
    const near = Math.hypot(mon.x - me.x, mon.z - me.z);
    const flick = (near < 9 && mon.l === me.l && monVisible) || t < flickerUntil ? (Math.random() < 0.25 ? 0.1 : 0.8 + Math.random() * 0.2) : 1;
    flash.intensity = lightOn ? FLASH * flick : 0;
    fill.position.copy(camera.position); fill.intensity = me.hidden ? 0.08 : 0.35;
    const pf = t < flickerUntil ? (Math.random() < 0.4 ? 0 : 1) : 0.85 + Math.sin(T * 13) * 0.05 + (Math.random() < 0.01 ? -0.6 : 0);
    for (const p of powerLights) p.intensity = power ? 9 * pf : 0;
    world.M.bulb.emissiveIntensity = power ? 2.2 * pf : 0;
    fireLight.intensity = 1.6 + Math.sin(T * 9) * 0.3 + Math.sin(T * 23) * 0.2 + Math.random() * 0.2;
    muzzle.intensity = Math.max(0, muzzle.intensity - dt * 220);
    world.breakerLed.material.color.setHex(power ? 0x20ff40 : (Math.sin(T * 5) > 0 ? 0xff2010 : 0x300404));
    headlight.intensity = escapeOn ? 40 : 0;
    // two nearest other flashlights
    const ofl = [...remote.values()].filter((r) => r.fl && r !== holder).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    others.forEach((L, i) => {
      const r = ofl[i];
      if (!r) { L.intensity = 0; return; }
      const d = new THREE.Vector3(-Math.sin(r.yaw) * Math.cos(r.pitch), Math.sin(r.pitch), -Math.cos(r.yaw) * Math.cos(r.pitch));
      L.position.set(r.x, r.y + 1.4, r.z); L.target.position.set(r.x + d.x * 5, r.y + 1.4 + d.y * 5, r.z + d.z * 5); L.intensity = 30;
    });
    // garage door and doors
    doorK += ((power ? 1 : 0) - doorK) * Math.min(1, dt * 0.7);
    world.door.scale.y = 1 - doorK * 0.93; world.door.position.y = MAP.LH + doorK * 0.93 * MAP.LH;
    world.update(dt, T);
    dustMat.uniforms.cam.value.copy(camera.position); dustMat.uniforms.dir.value.copy(lookDir); dustMat.uniforms.on.value = lightOn ? 1 : 0; dustMat.uniforms.t.value = T;
    // view model sway
    hand.position.set(0.24 + Math.sin(me.bob * 0.5) * 0.01, -0.24 - Math.abs(Math.sin(me.bob * 0.5)) * 0.012 - me.recoil * 0.02, -0.45 + me.recoil * 0.06);
    hand.rotation.x = me.recoil * 0.5;
    hand.visible = heldView.visible = me.alive && !me.hidden && !scare;
    torch.visible = !me.gun;

    // ---- post ----
    // between being taken and waking up: black, then the eyes open slowly
    if (!me.alive && !scare) blink = 1;
    if (wakeK > 0) { blink = Math.max(blink, wakeK * wakeK); wakeK = Math.max(0, wakeK - dt * 0.7); }
    drawRadar(T);
    fxPass.uniforms.time.value = T; fxPass.uniforms.fear.value = fear; fxPass.uniforms.hurt.value = hurt; fxPass.uniforms.blink.value = blink;
    composer.render();

    // ---- sound ----
    if (audio) audio.update({ cam: camera.position, fwd: lookDir, mon, monVisible, fear, run: me.run && me.spd > 1, holding: me.breathOn, dt, power });

    // ---- send ----
    if (started && me.alive && !me.hidden && t > sendAt) {
      sendAt = t + 80;
      const mv = me.spd < 0.3 ? 'idle' : me.run ? 'run' : me.crouch || me.spd < 1.6 ? 'crouch' : 'walk';
      ctx()?.stream({ type: 'p', x: +me.x.toFixed(2), z: +me.z.toFixed(2), l: me.l, yaw: +me.yaw.toFixed(2), pitch: +me.pitch.toFixed(2), mv, fl: me.light ? 1 : 0, talk: isTalking(myId) ? 1 : 0 });
    }

    // ---- HUD ----
    target = findTarget();
    ui.stam.style.width = `${me.stamina * 100}%`;
    ui.stam.parentElement.classList.toggle('is-low', me.stamina < 0.25);
    ui.breathI.style.width = `${me.breath * 100}%`;
    const lvl = !me.alive || me.hidden ? 0 : me.spd < 0.3 ? (isTalking(myId) ? 3 : 0) : me.run ? 4 : me.crouch || me.spd < 1.6 ? (MAP.isCreaky(me.l, me.x, me.z) ? 2 : 0) : MAP.isCreaky(me.l, me.x, me.z) ? 3 : 2;
    ui.noise.forEach((b, i) => b.classList.toggle('on', i < lvl));
    ui.spec.hidden = !spectating;
    if (spectating) ui.spec.textContent = `WATCHING ${nameOf(spectating).toUpperCase()} · ${COARSE ? 'TAP' : 'TAB'} TO SWITCH`;
    if (me.hidden && near < 5 && mon.l === me.l && monVisible) ui.prompt.innerHTML = '<b class="lg__warn">IT IS RIGHT THERE. HOLD YOUR BREATH.</b>';
    else hud(false);
  }

  function computeFear() {
    if (scare) return 1;
    const sameL = mon.l === me.l || Math.abs(mon.y - me.y) < 2;
    const d = Math.hypot(mon.x - me.x, mon.z - me.z) + (sameL ? 0 : 10);
    let f = Math.max(0, 1 - d / 14);
    if (mon.s === 3) f = Math.min(1, f + 0.25);
    if (mon.s === 5 || mon.s === 0) f *= 0.4;
    return f;
  }

  function minimize() {
    minimized = true; root.hidden = true;
    document.documentElement.classList.remove('lg-on');
    try { document.exitPointerLock?.(); } catch {}
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
    audio?.ctx.suspend?.();
  }
  function show() {
    minimized = false; root.hidden = false; document.documentElement.classList.add('lg-on');
    prevT = performance.now();
    if (started) { paused = true; ui.pause.hidden = false; }
    audio?.resume();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    document.removeEventListener('mousemove', onMouse);
    document.removeEventListener('keydown', kd); document.removeEventListener('keyup', ku);
    try { document.exitPointerLock?.(); } catch {}
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
    audio?.close();
    renderer.dispose();
    scene.traverse((o) => { o.geometry?.dispose?.(); });
    root.remove();
    document.documentElement.classList.remove('lg-on');
  }

  try { if (localStorage.getItem('lg-debug')) window.__lg = { me, mon, camera, scene, renderer, enter, ev: (d) => onEvent(d), scareNow: () => startScare(), dbg, torch, tl, flash, fxPass, hemi, fill, world, dustMat, powerLights, fireLight }; } catch {}
  raf = requestAnimationFrame(frame);
  return {
    update, show, destroy, minimize,
    get minimized() { return minimized; },
    get destroyed() { return destroyed; },
    fx(type, data) { if (type === 'lodge:t') onTick(data); else if (type === 'lodge') onEvent(data); },
  };
}
