// Crop-to-circle picture picker: drag to move, slider to zoom. Produces a small JPEG data URL.
import { icon } from '../../../shared/icons.js';
const CAMERA = icon('camera');
const OUT = 160;

export function mountAvatarEditor(root, { initial, onChange }) {
  root.innerHTML = `
    <div class="ava-edit">
      <div class="ava-edit__stage" tabindex="0" aria-label="Drag to position your picture">
        <canvas width="${OUT * 2}" height="${OUT * 2}"></canvas>
        <div class="ava-edit__empty">${initial ? '' : '<span>${CAMERA}</span><b>Add a picture</b><small>JPG, PNG or WebP</small>'}</div>
      </div>
      <div class="ava-edit__ctrl">
        <label class="btn btn--sm ava-edit__pick">Upload picture<input type="file" accept="image/png,image/jpeg,image/webp,image/*" hidden /></label>
        <label class="ava-edit__zoom" hidden><span class="mono">Zoom</span><input type="range" min="1" max="3" step="0.01" value="1" /></label>
        <button type="button" class="btn-ghost small ava-edit__remove" ${initial ? '' : 'hidden'}>Remove picture</button>
        <p class="small muted">Drag the picture to centre your face. Everyone in your room will see it.</p>
      </div>
    </div>`;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const file = root.querySelector('input[type=file]');
  const zoomBox = root.querySelector('.ava-edit__zoom');
  const zoom = zoomBox.querySelector('input');
  const empty = root.querySelector('.ava-edit__empty');
  const remove = root.querySelector('.ava-edit__remove');
  let img = null, scale = 1, ox = 0, oy = 0, drag = null, timer = null;

  const draw = () => {
    const S = canvas.width;
    ctx.clearRect(0, 0, S, S);
    if (!img) return;
    const base = Math.max(S / img.width, S / img.height) * scale;
    const w = img.width * base, h = img.height * base;
    ox = Math.min(0, Math.max(S - w, ox));
    oy = Math.min(0, Math.max(S - h, oy));
    ctx.drawImage(img, ox, oy, w, h);
  };
  const emit = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!img) return onChange(null);
      const out = document.createElement('canvas');
      out.width = out.height = OUT;
      out.getContext('2d').drawImage(canvas, 0, 0, OUT, OUT);
      onChange(out.toDataURL('image/jpeg', 0.82));
    }, 120);
  };
  const load = (src, center = true) => {
    const im = new Image();
    im.onload = () => {
      img = im; scale = 1; zoom.value = '1';
      if (center) { const S = canvas.width, b = Math.max(S / im.width, S / im.height); ox = (S - im.width * b) / 2; oy = (S - im.height * b) / 2; }
      zoomBox.hidden = false; remove.hidden = false; empty.innerHTML = '';
      draw(); emit();
    };
    im.src = src;
  };
  if (initial) load(initial);

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) return;
    const url = URL.createObjectURL(f);
    load(url);
  });
  zoom.addEventListener('input', () => {
    const S = canvas.width, prev = scale;
    scale = +zoom.value;
    // zoom around the centre
    ox = S / 2 - ((S / 2 - ox) * scale) / prev;
    oy = S / 2 - ((S / 2 - oy) * scale) / prev;
    draw(); emit();
  });
  const stage = root.querySelector('.ava-edit__stage');
  stage.addEventListener('pointerdown', (e) => { if (!img) { file.click(); return; } drag = { x: e.clientX, y: e.clientY, ox, oy }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = canvas.width / stage.getBoundingClientRect().width;
    ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k;
    draw();
  });
  const end = () => { if (drag) { drag = null; emit(); } };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (!d || !img) return;
    e.preventDefault(); ox += d[0]; oy += d[1]; draw(); emit();
  });
  remove.addEventListener('click', () => {
    img = null; draw(); zoomBox.hidden = true; remove.hidden = true; file.value = '';
    empty.innerHTML = `<span>${CAMERA}</span><b>Add a picture</b><small>JPG, PNG or WebP</small>`;
    onChange(null);
  });
  return { load };
}
