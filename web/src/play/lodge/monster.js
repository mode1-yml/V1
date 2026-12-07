// The Lodge: the thing in the walls. Built from simple shapes with a painted skin,
// animated in code (twitchy walk, sprint, listening, stunned, eating, crawling).
import * as THREE from 'three';

function skinTexture() {
  const s = 256;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  const h = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const n = (h(Math.floor(x / 9), Math.floor(y / 9)) * 0.5 + h(Math.floor(x / 3), Math.floor(y / 3)) * 0.3 + h(x, y) * 0.2);
    const i = (y * s + x) * 4;
    const l = 0.42 + n * 0.42;
    img.data[i] = 196 * l; img.data[i + 1] = 188 * l; img.data[i + 2] = 172 * l; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // veins and bruises
  g.lineWidth = 1.4;
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(${60 + Math.random() * 30},${40 + Math.random() * 20},${70 + Math.random() * 30},0.5)`;
    g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 26; y += Math.random() * 18; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 34; i++) { const r = 6 + Math.random() * 30; const grd = g.createRadialGradient(0, 0, 0, 0, 0, r); const dk = Math.random() < 0.5; grd.addColorStop(0, dk ? 'rgba(30,22,24,0.55)' : 'rgba(80,36,34,0.45)'); grd.addColorStop(1, 'rgba(70,40,40,0)'); g.save(); g.translate(Math.random() * s, Math.random() * s); g.fillStyle = grd; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMonster() {
  const skin = new THREE.MeshStandardMaterial({ map: skinTexture(), color: 0x726c61, roughness: 0.48, metalness: 0.05 }); // grey, wet
  const dark = new THREE.MeshStandardMaterial({ color: 0x080303, roughness: 1 });
  const gum = new THREE.MeshStandardMaterial({ color: 0x2a0606, roughness: 0.7 });
  const tooth = new THREE.MeshStandardMaterial({ color: 0xd6ccb0, roughness: 0.4 });
  const eye = new THREE.MeshStandardMaterial({ color: 0xb8c4bc, roughness: 0.1 }); // blind, milky
  const part = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const joint = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const limb = (len, r0, r1) => { const g = new THREE.CapsuleGeometry((r0 + r1) / 2, len, 4, 8); g.translate(0, -len / 2, 0); return g; };

  const root = new THREE.Group();
  const body = joint(root, 0, 1.3, 0);                           // hips
  part(new THREE.SphereGeometry(0.17, 10, 8), skin, body).scale.set(1.2, 0.8, 0.9);
  const spine = joint(body, 0, 0.05, 0);
  // starved: a narrow chest over a waist that is barely there
  part(new THREE.CapsuleGeometry(0.16, 0.3, 4, 12), skin, spine, 0, 0.62, 0).scale.set(1.25, 1, 0.78);
  part(new THREE.CapsuleGeometry(0.075, 0.34, 4, 10), skin, spine, 0, 0.24, -0.02).scale.set(1.2, 1, 0.9);
  for (let i = 0; i < 5; i++) part(new THREE.TorusGeometry(0.15 - i * 0.012, 0.014, 4, 12, Math.PI), skin, spine, 0, 0.47 + i * 0.065, 0.02).rotation.set(Math.PI / 2 + 0.25, 0, 0); // ribs
  for (let i = 0; i < 9; i++) part(new THREE.SphereGeometry(0.026, 6, 5), skin, spine, 0, 0.1 + i * 0.09, -0.1 - Math.sin(i / 8 * Math.PI) * 0.03); // spine knuckles
  const chest = joint(spine, 0, 0.82, 0);
  const neck = joint(chest, 0, 0.08, 0.03);
  part(limb(0.32, 0.05, 0.05), skin, neck).rotation.x = Math.PI;
  const head = joint(neck, 0, 0.36, 0.05);
  // a long skull; the face is two sunken holes and a mouth that splits it from side to side
  const SK = { x: 0.15, y: 0.27, z: 0.2, cy: 0.08 };
  part(new THREE.SphereGeometry(1, 18, 14), skin, head, 0, SK.cy, 0).scale.set(SK.x, SK.y, SK.z);
  const surf = (x, y) => SK.z * Math.sqrt(Math.max(0, 1 - (x / SK.x) ** 2 - ((y - SK.cy) / SK.y) ** 2));
  part(new THREE.SphereGeometry(1, 12, 8), skin, head, 0, 0.19, 0.06).scale.set(0.13, 0.05, 0.15); // brow ridge
  for (const s of [-1, 1]) {
    const ex = s * 0.062, ey = 0.135;
    part(new THREE.SphereGeometry(1, 12, 10), dark, head, ex, ey, surf(ex, ey) - 0.02).scale.set(0.046, 0.036, 0.032);
    part(new THREE.SphereGeometry(0.014, 8, 6), eye, head, ex + s * 0.004, ey - 0.004, surf(ex, ey) - 0.006);
    part(new THREE.SphereGeometry(1, 8, 6), skin, head, s * 0.1, 0.03, surf(s * 0.1, 0.03) - 0.04).scale.set(0.035, 0.05, 0.05); // cheekbones
  }
  const MY = -0.035;
  part(new THREE.SphereGeometry(1, 16, 8), gum, head, 0, MY - 0.005, surf(0, MY) - 0.035).scale.set(0.14, 0.03, 0.06);
  const jaw = joint(head, 0, MY - 0.01, 0);
  part(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, jaw, 0, 0.005, 0.02).scale.set(0.13, 0.17, 0.18);
  part(new THREE.SphereGeometry(1, 14, 8), gum, jaw, 0, -0.02, 0.07).scale.set(0.11, 0.04, 0.09); // inside of the mouth
  for (let i = 0; i < 15; i++) {
    const x = (i / 14 - 0.5) * 0.25, big = 1 - Math.abs(i / 14 - 0.5) * 1.1;
    const up = part(new THREE.ConeGeometry(0.008 + big * 0.005, 0.03 + big * 0.05, 4), tooth, head, x, MY - 0.012 - big * 0.02, surf(x, MY) - 0.012);
    up.rotation.x = Math.PI; up.rotation.z = x * 0.6;
    const lo = part(new THREE.ConeGeometry(0.007 + big * 0.004, 0.025 + big * 0.04, 4), tooth, jaw, x * 0.92, 0.012 + big * 0.012, surf(x * 0.92, MY) - 0.02);
    lo.rotation.z = -x * 0.6;
  }
  for (let i = 0; i < 4; i++) part(new THREE.CylinderGeometry(0.005, 0.0015, 0.1 + i * 0.05, 4), gum, jaw, (i - 1.5) * 0.04, -0.07 - i * 0.025, 0.14);
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const sh = joint(chest, s * 0.27, 0, 0);
    part(new THREE.SphereGeometry(0.052, 8, 6), skin, sh).scale.set(1.3, 1, 1);
    part(limb(0.62, 0.05, 0.04), skin, sh);
    const el = joint(sh, 0, -0.66, 0);
    part(limb(0.66, 0.04, 0.03), skin, el);
    const hand = joint(el, 0, -0.7, 0);
    part(new THREE.SphereGeometry(0.05, 8, 6), skin, hand).scale.set(1, 1.2, 0.6);
    const fingers = [];
    for (let k = 0; k < 4; k++) {
      const f = joint(hand, (k - 1.5) * 0.028, -0.03, 0.01);
      part(limb(0.2, 0.012, 0.008), skin, f);
      const f2 = joint(f, 0, -0.22, 0);
      part(new THREE.ConeGeometry(0.01, 0.12, 4), tooth, f2, 0, -0.06, 0).rotation.x = Math.PI;
      f.rotation.z = (k - 1.5) * 0.12 * s;
      fingers.push(f);
    }
    arms.push({ sh, el, hand, fingers, s });
    const hip = joint(body, s * 0.13, -0.05, 0);
    part(limb(0.62, 0.07, 0.05), skin, hip);
    const kn = joint(hip, 0, -0.66, 0);
    part(limb(0.5, 0.045, 0.035), skin, kn);
    const ank = joint(kn, 0, -0.54, 0);
    part(limb(0.22, 0.035, 0.03), skin, ank);
    const toe = joint(ank, 0, -0.24, 0);
    part(new THREE.BoxGeometry(0.1, 0.04, 0.22), skin, toe, 0, 0, 0.07);
    legs.push({ hip, kn, ank, s });
  }
  // only the big parts cast shadows (teeth, fingers and ribs would just cost draw calls)
  root.traverse((o) => { if (!o.isMesh) return; o.geometry.computeBoundingSphere(); o.castShadow = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) > 0.06; });

  let phase = 0, twitchAt = 0, tw = new THREE.Euler(), twTarget = new THREE.Euler(), open = 0;
  const lerp = (a, b, k) => a + (b - a) * k;

  /**
   * state: 0 sleep, 1 wander, 2 hunt, 3 chase, 4 search, 5 walls, 6 stun, 7 eat, 8 jumpscare
   */
  function animate(state, speed, dt, t) {
    phase += dt * (state === 3 ? 9.5 : state === 2 ? 6.5 : 4.2) * Math.min(1.2, 0.25 + speed / 2.2);
    const run = state === 3, sw = Math.sin(phase), cw = Math.cos(phase);
    const moving = speed > 0.25 && ![0, 6, 7].includes(state);
    // twitches: the head snaps to new angles
    if (t > twitchAt) {
      twitchAt = t + (state === 4 || state === 2 ? 0.25 + Math.random() * 0.6 : 0.5 + Math.random() * 1.6);
      twTarget.set((Math.random() - 0.5) * (state === 4 ? 0.9 : 0.5), (Math.random() - 0.5) * (state === 4 ? 1.8 : 0.9), (Math.random() - 0.5) * (state === 4 ? 1.2 : 0.7));
    }
    const snap = Math.min(1, dt * 22);
    tw.x = lerp(tw.x, twTarget.x, snap); tw.y = lerp(tw.y, twTarget.y, snap); tw.z = lerp(tw.z, twTarget.z, snap);
    const wantOpen = state === 3 || state === 8 || state === 6 ? 1 : state === 7 ? 0.6 + Math.sin(t * 9) * 0.3 : 0.12 + Math.max(0, Math.sin(t * 0.8)) * 0.2;
    open = lerp(open, wantOpen, Math.min(1, dt * 8));
    jaw.rotation.x = open * 0.6;

    body.position.y = 1.3;
    spine.rotation.set(0.45, 0, 0);
    root.rotation.z = 0;
    if (state === 8) { // jumpscare: lunging, arms wide
      spine.rotation.x = 0.15; head.rotation.set(-0.2 + Math.sin(t * 40) * 0.08, Math.sin(t * 33) * 0.1, Math.sin(t * 27) * 0.15);
      for (const a of arms) { a.sh.rotation.set(-1.4, 0, a.s * 0.9); a.el.rotation.set(-0.6, 0, 0); }
      return;
    }
    if (state === 0 || state === 7) { // curled on the floor / crouched over a body
      body.position.y = state === 0 ? 0.35 : 0.75;
      spine.rotation.x = state === 0 ? 1.35 : 1.0;
      head.rotation.set(0.5 + (state === 7 ? Math.sin(t * 12) * 0.15 : 0), tw.y * 0.3, tw.z * 0.4);
      for (const a of arms) { a.sh.rotation.set(state === 7 ? -1.3 + Math.sin(t * 10 + a.s) * 0.3 : -0.4, 0, a.s * 0.2); a.el.rotation.set(-1.4, 0, 0); }
      for (const g of legs) { g.hip.rotation.set(-1.6, 0, g.s * 0.2); g.kn.rotation.set(2.4, 0, 0); g.ank.rotation.set(-0.9, 0, 0); }
      return;
    }
    if (state === 6) { // stunned: hunched, clutching its head, shaking
      body.position.y = 1.0 + Math.sin(t * 30) * 0.02;
      spine.rotation.set(1.0, Math.sin(t * 23) * 0.08, Math.sin(t * 19) * 0.1);
      head.rotation.set(0.6, Math.sin(t * 31) * 0.3, Math.sin(t * 17) * 0.3);
      for (const a of arms) { a.sh.rotation.set(-2.6, 0, a.s * 0.5); a.el.rotation.set(-2.2, 0, 0); }
      for (const g of legs) { g.hip.rotation.set(-0.9, 0, g.s * 0.15); g.kn.rotation.set(1.6, 0, 0); g.ank.rotation.set(-0.7, 0, 0); }
      return;
    }
    // walking / running / listening
    const stride = moving ? (run ? 0.95 : 0.55) : 0;
    body.position.y = 1.3 - (run ? 0.18 : 0.06) + (moving ? Math.abs(sw) * (run ? 0.09 : 0.04) : 0);
    spine.rotation.x = run ? 0.85 : state === 4 ? 0.65 : 0.45;
    spine.rotation.y = moving ? sw * 0.12 : 0;
    head.rotation.set(-spine.rotation.x * 0.8 + tw.x * (run ? 0.3 : 1), tw.y * (run ? 0.2 : 1), tw.z * (run ? 0.3 : 1));
    for (const g of legs) {
      const p = g.s < 0 ? sw : -sw;
      g.hip.rotation.set(-0.25 + p * stride - (run ? 0.3 : 0), 0, g.s * 0.08);
      g.kn.rotation.set(0.5 + Math.max(0, -p) * stride * 1.4 + (run ? 0.3 : 0), 0, 0);
      g.ank.rotation.set(-0.7, 0, 0);
    }
    for (const a of arms) {
      const p = a.s < 0 ? -sw : sw;
      if (run) { a.sh.rotation.set(-1.0 + p * 0.6, 0, a.s * 0.25); a.el.rotation.set(-0.5, 0, 0); }
      else { a.sh.rotation.set(0.15 + p * stride * 0.4, 0, a.s * 0.12 + Math.sin(t * 1.3 + a.s) * 0.04); a.el.rotation.set(-0.25 - Math.max(0, p) * 0.3, 0, 0); }
      for (const f of a.fingers) f.rotation.x = -0.3 + Math.sin(t * 6 + a.s * 2) * (state === 4 ? 0.4 : 0.1);
    }
  }

  return { root, animate, jaw, head };
}

/** Other players: a hunched figure in a winter coat with a flashlight. */
export function createPerson(color = 0x2d3b4a) {
  const coat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xa48a74, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const add = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.24, 0.6, 4, 10), coat, 0, 1.1, 0);
  const head = new THREE.Group(); head.position.set(0, 1.62, 0); body.add(head);
  add(new THREE.SphereGeometry(0.15, 12, 10), skin, 0, 0, 0, head);
  add(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.03, 0, head);
  const legs = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.set(s * 0.11, 0.75, 0); body.add(l); add(new THREE.CapsuleGeometry(0.08, 0.55, 4, 8), dark, 0, -0.37, 0, l); return l; });
  const arm = new THREE.Group(); arm.position.set(0.27, 1.38, 0); body.add(arm);
  add(new THREE.CapsuleGeometry(0.07, 0.45, 4, 8), coat, 0, -0.25, 0, arm);
  add(new THREE.CylinderGeometry(0.035, 0.03, 0.22, 8), dark, 0, -0.52, 0.06, arm).rotation.x = Math.PI / 2;
  arm.rotation.x = -1.2;
  let ph = 0;
  return {
    root: g, head, arm,
    animate(speed, crouch, dt, pitch) {
      ph += dt * speed * 3.2;
      const s = Math.min(1, speed / 3);
      legs[0].rotation.x = Math.sin(ph) * 0.6 * s; legs[1].rotation.x = -Math.sin(ph) * 0.6 * s;
      body.position.y = crouch ? -0.45 : Math.abs(Math.sin(ph)) * 0.04 * s;
      body.rotation.x = crouch ? 0.35 : 0;
      head.rotation.x = -pitch * 0.6;
      arm.rotation.x = -1.35 - pitch * 0.8;
    },
  };
}
