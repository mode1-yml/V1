import { sfx } from '../../../shared/sfx.js';
// Small shared helpers for the play app.
export const COLORS = ['#ff5a1f', '#ffb020', '#c6f432', '#2ecc71', '#19d3d3', '#3d7bff', '#7c5cff', '#d45cff', '#ff4fa3', '#ece8e1'];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const attr = (o) => esc(JSON.stringify(o));

export function toast(text, kind = '') {
  sfx.play(kind === 'is-error' ? 'error' : 'pop');
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = text;
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add('is-in'));
  setTimeout(() => { t.classList.remove('is-in'); setTimeout(() => t.remove(), 400); }, 3200);
}

export const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => [...w][0] || '').join('').slice(0, 2).toUpperCase() || '?';
const face = (p) => (p.pic ? `<img src="${esc(p.pic)}" alt="" loading="lazy" decoding="async" />` : `<em>${esc(initials(p.name))}</em>`);

/** Render a player chip from a member/profile object. */
export function chip(p, extra = '') {
  if (!p) return '<span class="pchip is-ghost">?</span>';
  return `<span class="pchip ${extra}" style="--pc:${esc(p.color)}" data-pid="${esc(p.id || '')}"><i>${face(p)}</i><b>${esc(p.name)}</b></span>`;
}
export function avatar(p, size = 40) {
  if (!p) return '';
  return `<span class="avatar" style="--pc:${esc(p.color)};--s:${size}px" title="${esc(p.name)}" data-pid="${esc(p.id || '')}">${face(p)}</span>`;
}

/** Seconds-left badge, kept fresh by the app's clock. */
export const countdown = (deadline, label = '') => `<span class="countdown" data-deadline="${deadline}">${esc(label)}<b>–</b></span>`;
