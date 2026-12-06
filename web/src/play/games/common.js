import { esc, attr, countdown } from '../ui.js';
export { esc, attr, countdown };
export { icon } from '../../../../shared/icons.js';

/** Row of players with the current one highlighted. */
export function seats(c, order, current, extra = () => '') {
  return `<ul class="seats">${order.filter(Boolean).map((id) => `<li class="seat ${id === current ? 'is-turn' : ''} ${id === c.me ? 'is-me' : ''}">${c.avatar(id, 34)}<span class="seat__name">${esc(c.member(id)?.name || '?')}</span><span class="seat__extra">${extra(id)}</span></li>`).join('')}</ul>`;
}
export const turnLine = (c, current, verb = 'to play') => current === c.me ? `<p class="turn is-me">Your turn ${esc(verb)}!</p>` : `<p class="turn">${c.chip(current)} is thinking…</p>`;
export const btn = (label, msg, cls = 'btn', extra = '') => `<button type="button" class="${cls}" data-act="${attr(msg)}" ${extra}>${label}</button>`;
export const hostForce = (c, label = 'Hurry up (skip the wait)') => (c.isHost ? `<button type="button" class="btn-ghost small" data-act="${attr({ type: 'force' })}">${esc(label)}</button>` : '');
export const waitingFor = (c, ids) => (ids.length ? `<p class="small muted">Waiting for ${ids.map((id) => c.chip(id)).join(' ')}</p>` : '');
