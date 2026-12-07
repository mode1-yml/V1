// The Lodge: builds the level. Textures are painted in code on canvases (with normal maps),
// walls/floors/ceilings are merged into a few big meshes, furniture is made from simple shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVELS, STAIRS, CS, LH, W, H, cell, rampAt, holeAt, SPOTS, center } from '../../../../shared/lodge-map.js';

/* ---------- tiny procedural toolkit ---------- */
let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s; };
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

/** Paint a texture pixel by pixel: fn(u,v) -> [r,g,b,height] (0..255 / 0..1). */
function paint(size, fn) {
  const [c, g] = canvas(size), [hc, hg] = canvas(size);
  const img = g.createImageData(size, size), himg = hg.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b, h] = fn(x / size, y / size, x, y);
    const i = (y * size + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    const hv = Math.max(0, Math.min(255, h * 255));
    himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); hg.putImageData(himg, 0, 0);
  return { c, g, hc, hg };
}
function normalFrom(hc, strength = 2) {
  const s = hc.width, src = hc.getContext('2d').getImageData(0, 0, s, s).data;
  const [c, g] = canvas(s); const img = g.createImageData(s, s);
  const H = (x, y) => src[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * s + x) * 4;
    img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255; img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function tex(c, rep = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function material({ map, normal, color = 0xffffff, rough = 0.85, metal = 0, ns = 1, ...rest }) {
  return new THREE.MeshStandardMaterial({ map: map ? tex(map) : null, normalMap: normal ? tex(normal, 1, false) : null, normalScale: new THREE.Vector2(ns, ns), color, roughness: rough, metalness: metal, ...rest });
}

/* ---------- surface textures ---------- */
function logWall(size) {
  const logs = 6;
  return paint(size, (u, v) => {
    const band = v * logs, k = band - Math.floor(band), id = Math.floor(band);
    const round = Math.sin(k * Math.PI);                        // log profile
    const grain = fbm(u * 3 + id * 7.3, v * 60, 3);
    const streak = Math.sin((u * 18 + grain * 6 + id) * 3) * 0.5 + 0.5;
    const knot = Math.max(0, 1 - Math.hypot((u - hash(id, 3)) * 7, (k - 0.5) * 2.4) * 1.6);
    const stain = fbm(u * 2.2, v * 2.2, 3);
    let l = 0.34 + round * 0.38 + streak * 0.08 - knot * 0.25 - stain * 0.16;
    if (k < 0.06 || k > 0.94) l *= 0.25;                       // chinking gaps
    const t = hash(id, 9) * 0.15;
    return [l * (118 + t * 90), l * (78 + t * 40), l * 52, round * 0.85 + grain * 0.15 - knot * 0.2];
  });
}
function planks(size, dark = 1) {
  const n = 5;
  return paint(size, (u, v) => {
    const p = u * n, k = p - Math.floor(p), id = Math.floor(p);
    const off = hash(id, 1), seg = Math.floor(v * 2 + off), segK = v * 2 + off - seg;
    const grain = fbm(u * 40 + id * 13, v * 3 + seg * 5, 4);
    const ring = Math.sin(grain * 30 + id) * 0.5 + 0.5;
    const tone = 0.55 + hash(id, seg) * 0.35;
    const wear = fbm(u * 3, v * 3, 3) * 0.25;
    let l = (tone + ring * 0.12 - wear) * dark;
    const gap = k < 0.03 || k > 0.97 || segK < 0.006;
    if (gap) l *= 0.15;
    const scratch = hash(Math.floor(u * 300), Math.floor(v * 40)) > 0.997 ? 0.25 : 0;
    l += scratch;
    return [l * 96, l * 62, l * 40, gap ? 0 : 0.6 + grain * 0.3];
  });
}
function concrete(size) {
  return paint(size, (u, v, x, y) => {
    const n = fbm(u * 8, v * 8, 5), fine = hash(x, y);
    const damp = Math.max(0, fbm(u * 2 + 9, v * 1.5, 4) - 0.45) * 2.2;
    const crack = Math.abs(fbm(u * 5 + 3, v * 5, 4) - 0.5) < 0.012 ? 0.45 : 0;
    const l = 0.42 + n * 0.25 + fine * 0.05 - damp * 0.3 - crack;
    return [l * 120, l * 120, l * 116, n * 0.7 + fine * 0.15 - crack];
  });
}
function wallpaper(size) {
  return paint(size, (u, v, x, y) => {
    const su = (u * 4) % 1, sv = (v * 4) % 1;
    const motif = Math.max(0, 1 - Math.hypot((su - 0.5) * 2.2, (sv - 0.5) * 1.3)) > 0.55 ? 1 : 0;
    const stripe = (u * 16) % 1 < 0.08 ? 1 : 0;
    const stain = Math.max(0, fbm(u * 2.5 + 4, v * 2, 4) - 0.48) * 3;
    const dirt = Math.pow(v, 3) * 0.5;
    const peel = fbm(u * 6, v * 6, 3) > 0.72 ? 1 : 0;
    let r = 74, g = 86, b = 70;
    if (motif) { r = 92; g = 100; b = 78; }
    if (stripe) { r = 60; g = 66; b = 54; }
    const k = 1 - stain * 0.5 - dirt * 0.6 - hash(x, y) * 0.06;
    if (peel) { r = 104; g = 92; b = 70; }
    return [r * k + stain * 30, g * k + stain * 18, b * k, peel ? 0.8 : 0.4 + motif * 0.1];
  });
}
function metalTex(size) {
  return paint(size, (u, v, x, y) => {
    const n = fbm(u * 6, v * 6, 4), brush = hash(x, Math.floor(y / 2)) * 0.08;
    const rust = Math.max(0, fbm(u * 3 + 2, v * 3, 4) - 0.55) * 2;
    const rib = (v * 8) % 1 < 0.08 ? 0.6 : 1;
    const l = (0.45 + n * 0.2 + brush) * rib;
    return [l * 110 + rust * 60, l * 112 + rust * 20, l * 115 - rust * 20, rib < 1 ? 0.2 : 0.5 + n * 0.2];
  });
}
function fabric(size, r, g, b) {
  return paint(size, (u, v, x, y) => {
    const weave = ((x + y) % 4 < 2 ? 1 : 0.88) * (0.85 + fbm(u * 10, v * 10, 3) * 0.3);
    const stain = Math.max(0, fbm(u * 3 + 7, v * 3, 3) - 0.55) * 2;
    return [r * weave * (1 - stain * 0.6), g * weave * (1 - stain * 0.6), b * weave * (1 - stain * 0.5), weave * 0.6];
  });
}
function skyTex() {
  const [c, g] = canvas(256, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#0d1624'); grd.addColorStop(0.6, '#1d2a3a'); grd.addColorStop(1, '#3a4656');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#05080c';
  for (let i = 0; i < 14; i++) { // pine trees
    const x = i * 20 + rnd() * 10, h = 90 + rnd() * 90, w = 22 + rnd() * 14;
    g.beginPath(); g.moveTo(x, 256 - h); g.lineTo(x - w / 2, 256); g.lineTo(x + w / 2, 256); g.fill();
  }
  return c;
}
function snowTex() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(220,230,240,${0.3 + rnd() * 0.6})`; const s = rnd() < 0.85 ? 1.5 : 3; g.fillRect(rnd() * 256, rnd() * 256, s, s); }
  return c;
}
function writing(text, w = 512, h = 256, color = 'rgba(70,8,6,0.85)') {
  const [c, g] = canvas(w, h);
  g.fillStyle = color; g.strokeStyle = color;
  g.font = `bold ${h * 0.34}px "Courier New", monospace`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(w / 2, h / 2); g.rotate((rnd() - 0.5) * 0.12);
  // wobbly hand-written look: draw each letter jittered, then drips
  const letters = text.split('');
  const total = g.measureText(text).width;
  let x = -total / 2;
  for (const ch of letters) {
    const lw = g.measureText(ch).width;
    g.save(); g.translate(x + lw / 2, (rnd() - 0.5) * h * 0.08); g.rotate((rnd() - 0.5) * 0.25); g.scale(1, 1 + rnd() * 0.25);
    g.fillText(ch, 0, 0); g.restore();
    if (rnd() < 0.45 && ch !== ' ') { g.fillRect(x + lw * rnd(), h * 0.1, 2 + rnd() * 3, h * (0.15 + rnd() * 0.3)); }
    x += lw;
  }
  g.restore();
  return c;
}
function scratches(w = 256, h = 256) {
  const [c, g] = canvas(w, h);
  g.lineCap = 'round';
  for (let s = 0; s < 3; s++) {
    const x0 = w * (0.25 + s * 0.2) + rnd() * 10;
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = `rgba(${18 + rnd() * 20},${10},${8},0.85)`; g.lineWidth = 3 + rnd() * 3;
      g.beginPath(); g.moveTo(x0 + k * 11, h * 0.12 + rnd() * 10);
      g.bezierCurveTo(x0 + k * 11 + 8, h * 0.4, x0 + k * 11 - 6, h * 0.6, x0 + k * 11 + 14, h * (0.82 + rnd() * 0.1)); g.stroke();
      g.strokeStyle = 'rgba(160,140,110,0.25)'; g.lineWidth = 1; g.stroke();
    }
  }
  return c;
}
function portraitTex() {
  const [c, g] = canvas(256, 320);
  g.fillStyle = '#1a120c'; g.fillRect(0, 0, 256, 320);
  const grd = g.createRadialGradient(128, 130, 10, 128, 150, 170); grd.addColorStop(0, '#4a3b2c'); grd.addColorStop(1, '#120c08');
  g.fillStyle = grd; g.fillRect(14, 14, 228, 292);
  g.fillStyle = '#20160f'; g.beginPath(); g.ellipse(128, 300, 100, 120, 0, Math.PI, 0); g.fill();                       // shoulders
  g.fillStyle = '#9a8268'; g.beginPath(); g.ellipse(128, 130, 52, 66, 0, 0, Math.PI * 2); g.fill();                     // face
  g.strokeStyle = 'rgba(10,6,4,0.95)'; g.lineWidth = 7;                                                                   // scratched out
  for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(70 + rnd() * 116, 60 + rnd() * 20); g.lineTo(70 + rnd() * 116, 190 + rnd() * 20); g.stroke(); }
  g.strokeStyle = '#5a3d22'; g.lineWidth = 14; g.strokeRect(7, 7, 242, 306);
  return c;
}

/* ---------- geometry building ---------- */
class Mesher {
  constructor() { this.p = []; this.n = []; this.u = []; }
  quad(a, b, c, d, n, ua, ub, uc, ud) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ad = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const cr = [ab[1] * ad[2] - ab[2] * ad[1], ab[2] * ad[0] - ab[0] * ad[2], ab[0] * ad[1] - ab[1] * ad[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) { [b, d] = [d, b]; [ub, ud] = [ud, ub]; }
    for (const [v, t] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { this.p.push(...v); this.n.push(...n); this.u.push(...t); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}
const WALLISH = new Set(['#', 'w']);
const isWall = (l, x, z) => WALLISH.has(cell(l, x, z)) || (cell(l, x, z) === 'D');

/** Buckets of geometry per material, merged at the end. */
class Props {
  constructor() { this.b = new Map(); }
  add(mat, geo, { x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    if (!this.b.has(mat)) this.b.set(mat, []);
    this.b.get(mat).push(g);
  }
  box(mat, w, h, d, o = {}) { this.add(mat, new THREE.BoxGeometry(w, h, d), o); }
  cyl(mat, rt, rb, h, o = {}, seg = 10) { this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), o); }
  build(group, shadows = true) {
    for (const [mat, list] of this.b) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
      mesh.castShadow = shadows; mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

export function buildWorld(scene, { quality = 1 } = {}) {
  seed = 1337;
  const T = quality > 0.7 ? 512 : 256;
  const logs = logWall(T), conc = concrete(T), paper = wallpaper(T), plank = planks(T), plankD = planks(T, 0.7), metal = metalTex(256);
  const M = {
    wall: [
      material({ map: conc.c, normal: normalFrom(conc.hc, 3), color: 0x9a9890, rough: 0.95 }),
      material({ map: logs.c, normal: normalFrom(logs.hc, 4), rough: 0.82, ns: 1.4 }),
      material({ map: paper.c, normal: normalFrom(paper.hc, 2), rough: 0.9 }),
    ],
    floor: [
      material({ map: conc.c, normal: normalFrom(conc.hc, 3), color: 0x7d7b75, rough: 0.9 }),
      material({ map: plank.c, normal: normalFrom(plank.hc, 5), rough: 0.7, ns: 1.2 }),
      material({ map: plankD.c, normal: normalFrom(plankD.hc, 5), rough: 0.75 }),
    ],
    ceil: [
      material({ map: conc.c, color: 0x5b5a56, rough: 1 }),
      material({ map: plankD.c, color: 0x6a5a4a, rough: 0.9 }),
      material({ map: plankD.c, color: 0x5a4c40, rough: 0.9 }),
    ],
    wood: material({ map: plankD.c, normal: normalFrom(plankD.hc, 3), color: 0xc8b8a0, rough: 0.75 }),
    woodLight: material({ map: plank.c, color: 0xe0cbb0, rough: 0.7 }),
    metal: material({ map: metal.c, normal: normalFrom(metal.hc, 2), rough: 0.55, metal: 0.55 }),
    rust: material({ map: metal.c, color: 0x8a6a55, rough: 0.8, metal: 0.3 }),
    fabricR: material({ map: fabric(128, 92, 30, 28).c, rough: 1 }),
    fabricG: material({ map: fabric(128, 46, 58, 44).c, rough: 1 }),
    linen: material({ map: fabric(128, 150, 144, 128).c, rough: 1 }),
    stone: material({ map: conc.c, normal: normalFrom(conc.hc, 5), color: 0x6c645c, rough: 0.95, ns: 2 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 }),
    box: new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.95 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xcfc4ad, roughness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0x5a0e0c, roughness: 0.5, metalness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a0f14, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.7 }),
    embers: new THREE.MeshStandardMaterial({ color: 0x200500, emissive: 0xff4a10, emissiveIntensity: 1.4, roughness: 1 }),
    bulb: new THREE.MeshStandardMaterial({ color: 0x332a1a, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.3 }),
    sky: new THREE.MeshBasicMaterial({ map: tex(skyTex()), color: 0x8090a8 }),
    snow: new THREE.MeshBasicMaterial({ map: tex(snowTex(), 1), transparent: true, depthWrite: false, opacity: 0.9 }),
    frame: material({ map: plankD.c, color: 0x6a5040, rough: 0.8 }),
  };
  M.snow.map.repeat.set(1, 1);
  const root = new THREE.Group();
  scene.add(root);

  /* --- walls, floors, ceilings --- */
  const walls = [new Mesher(), new Mesher(), new Mesher()], floors = [new Mesher(), new Mesher(), new Mesher()], ceils = [new Mesher(), new Mesher(), new Mesher()];
  const wallFaces = [];
  for (let l = 0; l < 3; l++) {
    const y0 = l * LH, y1 = y0 + LH;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const ch = cell(l, x, z);
      const x0 = x * CS, x1 = x0 + CS, z0 = z * CS, z1 = z0 + CS;
      if (WALLISH.has(ch)) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (isWall(l, x + dx, z + dz) || x + dx < 0 || z + dz < 0 || x + dx >= W || z + dz >= H) continue;
          const n = [dx, 0, dz];
          let a, b, ua, ub;
          if (dx) { const fx = dx > 0 ? x1 : x0; a = [fx, 0, z0]; b = [fx, 0, z1]; ua = z0 / 2; ub = z1 / 2; }
          else { const fz = dz > 0 ? z1 : z0; a = [x0, 0, fz]; b = [x1, 0, fz]; ua = x0 / 2; ub = x1 / 2; }
          walls[l].quad([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], n, [ua, y0 / 2], [ub, y0 / 2], [ub, y1 / 2], [ua, y1 / 2]);
          wallFaces.push({ l, x, z, dx, dz, win: ch === 'w', fx: (a[0] + b[0]) / 2, fz: (a[2] + b[2]) / 2 });
        }
        continue;
      }
      const ramp = rampAt(l, x, z), hole = holeAt(l, x, z);
      if (!hole && !ramp) floors[l].quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, 1, 0], [x0 / 2, z1 / 2], [x1 / 2, z1 / 2], [x1 / 2, z0 / 2], [x0 / 2, z0 / 2]);
      if (!ramp) ceils[l].quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, -1, 0], [x0 / 2, z0 / 2], [x1 / 2, z0 / 2], [x1 / 2, z1 / 2], [x0 / 2, z1 / 2]);
    }
  }
  for (let l = 0; l < 3; l++) {
    for (const [ms, mat] of [[walls[l], M.wall[l]], [floors[l], M.floor[l]], [ceils[l], M.ceil[l]]]) {
      const mesh = new THREE.Mesh(ms.geometry(), mat);
      mesh.receiveShadow = true; mesh.castShadow = ms === walls[l];
      root.add(mesh);
    }
  }

  const P = new Props();
  /* --- stairs --- */
  for (const s of STAIRS) {
    const steps = s.len * 4, rise = LH / steps, run = (s.len * CS) / steps;
    const sx = center(s.cx) - s.dx * CS / 2, sz = center(s.cz) - s.dz * CS / 2;
    for (let i = 0; i < steps; i++) {
      const h = rise * (i + 1);
      const cx = sx + s.dx * run * (i + 0.5), cz = sz + s.dz * run * (i + 0.5);
      P.box(M.wood, s.dx ? run : CS, h, s.dz ? run : CS, { x: cx, y: s.l * LH + h / 2, z: cz });
    }
  }

  /* --- furniture per cell --- */
  const front = (l, x, z) => { const h = SPOTS.hides.find((q) => q.l === l && q.cx === x && q.cz === z); if (h) return [h.fx, h.fz]; for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (!isWall(l, x + dx, z + dz) && !'Tkbl'.includes(cell(l, x + dx, z + dz))) return [dx, dz]; return [0, 1]; };
  const yawOf = ([dx, dz]) => Math.atan2(dx, dz);
  const region = (l, x, z) => {
    if (l === 0) return 'basement';
    if (l === 2) return 'bedroom';
    if (z <= 7 && x <= 8) return 'lobby';
    if (z <= 7 && x <= 14) return 'dining';
    if (z <= 7) return 'garage';
    if (z >= 11 && x <= 6) return 'kitchen';
    if (z >= 11 && x >= 16) return 'storage';
    return 'office';
  };
  const extra = { hide: [], breaker: null, sled: null, door: null, vents: [] };
  for (let l = 0; l < 3; l++) for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const ch = cell(l, x, z);
    const cx = center(x), cz = center(z), y = l * LH;
    const f = front(l, x, z), ry = yawOf(f);
    const bx = cx - f[0] * 0.45, bz = cz - f[1] * 0.45; // pushed toward the back wall
    if (ch === 'T') {
      const r = region(l, x, z);
      if (r === 'basement' || r === 'storage') {
        for (const h of [0.05, 0.75, 1.45]) P.box(M.rust, 1.7, 0.05, 0.7, { x: cx, y: y + h + 0.3, z: cz });
        for (const [ox, oz] of [[-0.82, -0.32], [0.82, -0.32], [-0.82, 0.32], [0.82, 0.32]]) P.box(M.rust, 0.05, 1.9, 0.05, { x: cx + ox, y: y + 0.95, z: cz + oz });
        for (let i = 0; i < 4; i++) if (rnd() < 0.75) P.box(M.box, 0.3 + rnd() * 0.3, 0.25 + rnd() * 0.25, 0.4, { x: cx - 0.6 + i * 0.4, y: y + [0.48, 1.18, 1.88][i % 3] - 0.05, z: cz + (rnd() - 0.5) * 0.15, ry: rnd() * 0.3 });
        for (let i = 0; i < 3; i++) if (rnd() < 0.6) P.cyl(M.glass, 0.07, 0.07, 0.22, { x: cx - 0.5 + rnd(), y: y + 1.17 + 0.11, z: cz + (rnd() - 0.5) * 0.4 });
      } else if (r === 'dining') {
        P.box(M.wood, 2, 0.08, 1.1, { x: cx, y: y + 0.78, z: cz });
        for (const ox of [-0.85, 0.85]) P.box(M.wood, 0.08, 0.74, 0.08, { x: cx + ox, y: y + 0.37, z: cz - 0.45 });
        for (const oz of [-0.85, 0.85]) {
          const tip = rnd() < 0.2;
          P.box(M.wood, 0.45, 0.05, 0.45, { x: cx + (rnd() - 0.5) * 0.6, y: y + (tip ? 0.25 : 0.46), z: cz + oz, rx: tip ? 1.3 : 0 });
          if (!tip) P.box(M.wood, 0.45, 0.6, 0.05, { x: cx, y: y + 0.78, z: cz + oz * 1.22 });
        }
        if (rnd() < 0.5) P.cyl(M.bone, 0.12, 0.1, 0.04, { x: cx + 0.3, y: y + 0.84, z: cz });
      } else if (r === 'lobby') {
        P.box(M.fabricR, 1.9, 0.45, 0.85, { x: cx, y: y + 0.32, z: cz, ry });
        P.box(M.fabricR, 1.9, 0.55, 0.22, { x: bx, y: y + 0.75, z: bz, ry });
        P.box(M.fabricR, 0.25, 0.35, 0.85, { x: cx + Math.cos(ry) * 0.85, y: y + 0.6, z: cz - Math.sin(ry) * 0.85, ry });
      } else if (r === 'kitchen') {
        P.box(M.wood, 1.9, 0.9, 0.7, { x: bx, y: y + 0.45, z: bz, ry });
        P.box(M.stone, 1.95, 0.06, 0.74, { x: bx, y: y + 0.93, z: bz, ry });
        P.cyl(M.metal, 0.18, 0.16, 0.2, { x: bx, y: y + 1.06, z: bz });
      } else {
        P.box(M.wood, 1.5, 0.85, 0.6, { x: bx, y: y + 0.43, z: bz, ry });
        P.box(M.dark, 1.3, 0.02, 0.5, { x: bx, y: y + 0.86, z: bz, ry });
        for (let i = 0; i < 3; i++) P.box(M.wood, 1.4, 0.02, 0.02, { x: bx, y: y + 0.2 + i * 0.25, z: bz + Math.cos(ry) * 0.31, ry });
      }
    } else if (ch === 'f') {
      P.box(M.stone, 2, 1.4, 0.9, { x: cx, y: y + 0.7, z: cz - 0.5 });
      P.box(M.stone, 1.6, LH - 1.4, 0.6, { x: cx, y: y + 1.4 + (LH - 1.4) / 2, z: cz - 0.65 });
      P.box(M.dark, 1.0, 0.8, 0.5, { x: cx, y: y + 0.55, z: cz - 0.3 });
      for (let i = 0; i < 7; i++) P.box(M.embers, 0.12 + rnd() * 0.1, 0.05, 0.1, { x: cx - 0.35 + rnd() * 0.7, y: y + 0.18, z: cz - 0.2 + rnd() * 0.2, ry: rnd() * 3 });
      P.box(M.wood, 2.1, 0.1, 1.0, { x: cx, y: y + 1.45, z: cz - 0.45 });
    } else if (ch === 'k') {
      P.box(M.wood, 1.3, 2.2, 0.75, { x: bx, y: y + 1.1, z: bz, ry });
      for (let i = 0; i < 9; i++) P.box(M.dark, 1.0, 0.04, 0.02, { x: bx + f[0] * 0.38, y: y + 1.2 + i * 0.09, z: bz + f[1] * 0.38, ry });
      P.box(M.dark, 0.02, 2.0, 0.02, { x: bx + f[0] * 0.38, y: y + 1.05, z: bz + f[1] * 0.38, ry });
      extra.hide.push({ l, x, z });
    } else if (ch === 'b') {
      P.box(M.wood, 1.5, 0.12, 2.1, { x: cx, y: y + 0.42, z: cz, ry: 0 });
      P.box(M.linen, 1.4, 0.18, 2.0, { x: cx, y: y + 0.57, z: cz });
      P.box(M.fabricG, 1.45, 0.08, 1.3, { x: cx, y: y + 0.68, z: cz + 0.3, rx: 0.03 });
      P.box(M.linen, 0.55, 0.12, 0.35, { x: cx - 0.33, y: y + 0.71, z: cz - 0.75 });
      P.box(M.wood, 1.5, 1.0, 0.08, { x: cx, y: y + 0.5, z: cz - 1.03 });
      for (const [ox, oz] of [[-0.7, -0.95], [0.7, -0.95], [-0.7, 0.95], [0.7, 0.95]]) P.box(M.wood, 0.07, 0.42, 0.07, { x: cx + ox, y: y + 0.21, z: cz + oz });
      extra.hide.push({ l, x, z });
    } else if (ch === 'l') {
      P.box(M.metal, 0.9, 2.0, 0.6, { x: bx, y: y + 1.0, z: bz, ry });
      for (let i = 0; i < 4; i++) P.box(M.dark, 0.5, 0.025, 0.02, { x: bx + f[0] * 0.31, y: y + 1.55 + i * 0.07, z: bz + f[1] * 0.31, ry });
      extra.hide.push({ l, x, z });
    } else if (ch === 'B') {
      const wx = cx + 0.88, wy = y + 1.5;
      P.box(M.metal, 0.18, 0.95, 0.75, { x: wx, y: wy, z: cz });
      P.box(M.dark, 0.02, 0.75, 0.55, { x: wx - 0.09, y: wy, z: cz });
      for (let i = 0; i < 6; i++) P.box(M.bone, 0.04, 0.06, 0.12, { x: wx - 0.1, y: wy + 0.25 - i * 0.1, z: cz - 0.12 });
      P.box(M.metal, 0.05, 0.6, 0.72, { x: wx - 0.4, y: wy, z: cz + 0.55, ry: -0.9 });
      for (let i = 0; i < 3; i++) P.cyl(M.rubber, 0.025, 0.025, LH - wy + y - 0.45, { x: wx, y: (wy + 0.45 + y + LH) / 2, z: cz - 0.2 + i * 0.2 });
      extra.breaker = { x: wx - 0.12, y: wy + 0.38, z: cz + 0.28 };
    } else if (ch === 'X') extra.sled = { x: cx, y, z: cz };
    else if (ch === 'D') extra.door = { x: cx, y, z: cz };
    else if (ch === 'v') {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isWall(l, x + dx, z + dz)) continue;
        const vx = cx + dx * 0.98, vz = cz + dz * 0.98, vy = y + 0.42;
        P.box(M.rust, dx ? 0.06 : 0.8, 0.5, dz ? 0.06 : 0.8, { x: vx, y: vy, z: vz });
        P.box(M.dark, dx ? 0.07 : 0.68, 0.4, dz ? 0.07 : 0.68, { x: vx - dx * 0.01, y: vy, z: vz - dz * 0.01 });
        for (let i = 0; i < 5; i++) P.box(M.rust, dx ? 0.08 : 0.7, 0.03, dz ? 0.08 : 0.7, { x: vx - dx * 0.02, y: vy - 0.16 + i * 0.08, z: vz - dz * 0.02, rx: dz ? 0.5 : 0, rz: dx ? 0.5 : 0 });
        extra.vents.push({ x: vx - dx * 0.2, y: vy, z: vz - dz * 0.2, dx, dz, l });
        break;
      }
    }
  }
  // basement pipes along the corridors, hanging cords and bulbs in rooms
  for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
    if (cell(0, x, z) !== '#' && !rampAt(0, x, z) && (x === 1 || z === 16 || x === 22)) P.cyl(M.rust, 0.07, 0.07, CS, { x: center(x) + (x === 1 ? -0.6 : x === 22 ? 0.6 : 0), y: LH - 0.25, z: center(z) + (z === 16 ? 0.6 : 0), rz: z === 16 ? Math.PI / 2 : 0, rx: z === 16 ? 0 : Math.PI / 2 });
  }
  const bulbSpots = [[1, 5, 4], [1, 12, 4], [1, 12, 9], [1, 19, 5], [0, 12, 8], [0, 20, 4], [0, 8, 16], [1, 3, 13], [2, 3, 3], [2, 9, 10], [2, 20, 9], [2, 11, 14]];
  const bulbs = [];
  for (const [l, x, z] of bulbSpots) {
    const bx = center(x) + 0.3, bz = center(z) - 0.2, top = l * LH + LH;
    P.cyl(M.rubber, 0.008, 0.008, 0.9, { x: bx, y: top - 0.45, z: bz }, 4);
    P.add(M.bulb, new THREE.SphereGeometry(0.07, 10, 8), { x: bx, y: top - 0.95, z: bz });
    bulbs.push({ l, x: bx, y: top - 1.0, z: bz });
  }
  // antlers over the fireplace, papers on floors
  for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1; P.cyl(M.bone, 0.025, 0.04, 0.6 - (i % 3) * 0.12, { x: center(4) + 1 + s * (0.15 + (i % 3) * 0.12), y: LH + 2.3 + (i % 3) * 0.12, z: CS + 0.15, rz: s * (0.6 + (i % 3) * 0.25) }); }
  for (let i = 0; i < 40; i++) {
    const l = Math.floor(rnd() * 3), x = 1 + Math.floor(rnd() * 22), z = 1 + Math.floor(rnd() * 16);
    if (!'.ci'.includes(cell(l, x, z))) continue;
    P.box(M.linen, 0.21, 0.004, 0.29, { x: center(x) + (rnd() - 0.5) * 1.4, y: l * LH + 0.004, z: center(z) + (rnd() - 0.5) * 1.4, ry: rnd() * 3 });
  }
  P.build(root);

  /* --- windows (night forest + moving snow) --- */
  const winGeo = new THREE.PlaneGeometry(1.1, 1.2);
  const snows = [];
  for (const f of wallFaces.filter((q) => q.win)) {
    const ry = Math.atan2(f.dx, f.dz);
    const g = new THREE.Group();
    g.position.set(f.fx + f.dx * 0.01, f.l * LH + 1.65, f.fz + f.dz * 0.01);
    g.rotation.y = ry;
    const sky = new THREE.Mesh(winGeo, M.sky); g.add(sky);
    const sn = new THREE.Mesh(winGeo, M.snow); sn.position.z = 0.005; g.add(sn);
    const fp = new Props();
    fp.box(M.frame, 1.3, 0.1, 0.12); fp.box(M.frame, 1.3, 0.1, 0.12, { y: 0.65 }); fp.box(M.frame, 1.3, 0.1, 0.12, { y: -0.65 });
    fp.box(M.frame, 0.1, 1.4, 0.12, { x: 0.6 }); fp.box(M.frame, 0.1, 1.4, 0.12, { x: -0.6 }); fp.box(M.frame, 0.06, 1.3, 0.08); fp.box(M.frame, 1.3, 0.12, 0.25, { y: -0.72, z: 0.08 });
    for (let i = 0; i < 4; i++) fp.box(M.wood, 1.5, 0.16, 0.05, { y: -0.4 + i * 0.3 + (rnd() - 0.5) * 0.1, z: 0.1, rz: (rnd() - 0.5) * 0.5 }); // boarded up
    fp.build(g, false);
    root.add(g);
    snows.push(sn);
  }

  /* --- decals: writing, scratches, paintings --- */
  const decal = (canvasEl, w, h, f, y, off = 0) => {
    const mat = new THREE.MeshStandardMaterial({ map: tex(canvasEl), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.6 });
    mat.map.wrapS = mat.map.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(f.fx + f.dx * 0.012 + (f.dz ? off : 0), f.l * LH + y, f.fz + f.dz * 0.012 + (f.dx ? off : 0));
    m.rotation.y = Math.atan2(f.dx, f.dz);
    m.receiveShadow = true;
    root.add(m);
  };
  const plain = wallFaces.filter((q) => !q.win);
  const pick = (pred) => { const c = plain.filter(pred); return c[Math.floor(rnd() * c.length)]; };
  const texts = ['IT HEARS YOU', "DON'T RUN", 'SHHHH', 'IN THE WALLS', 'STAY QUIET', 'HELP US', 'DONT LOOK AT IT'];
  texts.forEach((t, i) => { const f = pick((q) => q.l === i % 3); if (f) decal(writing(t), 1.7, 0.85, f, 1.5 + rnd() * 0.4, (rnd() - 0.5) * 0.4); });
  for (let i = 0; i < 16; i++) { const f = pick(() => true); if (f) decal(scratches(), 0.8, 0.8, f, 0.9 + rnd() * 1.2, (rnd() - 0.5)); }
  for (const v of extra.vents) {
    const f = plain.find((q) => q.l === v.l && Math.hypot(q.fx - v.x, q.fz - v.z) < 1.2);
    if (f) decal(scratches(), 1.1, 1.1, f, 0.55);
  }
  for (let i = 0; i < 4; i++) { const f = pick((q) => q.l === 1 && q.z <= 8 && q.x <= 9); if (f) decal(portraitTex(), 0.8, 1.0, f, 1.75, (rnd() - 0.5) * 0.6); }

  /* --- moving parts --- */
  const door = new THREE.Group();
  if (extra.door) {
    const dp = new Props();
    for (let i = 0; i < 10; i++) dp.box(M.metal, CS, LH / 10 - 0.02, 0.1, { y: LH / 20 + i * (LH / 10) });
    dp.build(door);
    door.position.set(extra.door.x, extra.door.y, extra.door.z);
    root.add(door);
  }
  const sled = new THREE.Group();
  if (extra.sled) {
    const sp = new Props();
    sp.box(M.red, 0.8, 0.45, 2.0, { y: 0.55 });
    sp.box(M.red, 0.75, 0.35, 0.7, { y: 0.85, z: -0.65, rx: -0.4 });
    sp.box(M.rubber, 0.55, 0.15, 0.9, { y: 0.86, z: 0.3 });
    sp.box(M.glass, 0.7, 0.35, 0.05, { y: 1.1, z: -0.85, rx: -0.6 });
    sp.box(M.rubber, 0.55, 0.35, 1.3, { y: 0.28, z: 0.35 });
    for (const sx of [-0.45, 0.45]) { sp.box(M.metal, 0.12, 0.05, 1.5, { x: sx, y: 0.05, z: -0.6 }); sp.box(M.metal, 0.05, 0.35, 0.05, { x: sx, y: 0.22, z: -0.6 }); }
    sp.cyl(M.metal, 0.02, 0.02, 0.8, { y: 1.05, z: -0.35, rz: Math.PI / 2 });
    sp.build(sled);
    sled.position.set(extra.sled.x, extra.sled.y, extra.sled.z);
    root.add(sled);
  }
  const breakerLed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 }));
  if (extra.breaker) { breakerLed.position.set(extra.breaker.x, extra.breaker.y, extra.breaker.z); root.add(breakerLed); }

  return {
    root, M, door, sled, breakerLed, bulbs, vents: extra.vents,
    fire: { x: center(4) + 1, y: LH + 0.6, z: CS + 0.9 },
    update(dt, t) { M.snow.map.offset.y += dt * 0.35; M.snow.map.offset.x = Math.sin(t * 0.7) * 0.05; },
  };
}
