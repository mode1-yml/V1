import { gameIcon } from '../../../shared/icons.js';
// Polls the public room list and shows join cards on the landing page.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function initLiveRooms() {
  const box = document.getElementById('liveRooms');
  if (!box) return;
  const list = box.querySelector('.live__list');
  const load = async () => {
    if (document.hidden) return;
    let rooms = [];
    try { rooms = await (await fetch('/api/rooms')).json(); } catch { return; }
    box.hidden = !rooms.length;
    list.innerHTML = rooms.slice(0, 12).map((r) => `<a class="live__room" href="/play/${esc(r.code)}" style="--h:${Number(r.hue) || 0}" data-cursor="Join">
        <span class="live__emoji" aria-hidden="true">${gameIcon(r.gameId)}</span>
        <span class="live__main"><b>${esc(r.game)}</b><small>${r.host ? `${esc(r.host.name)}’s room` : ''} · ${r.players}/${r.max}</small></span>
        <span class="live__state mono">${r.status === 'lobby' ? 'Join →' : 'Playing'}</span></a>`).join('');
  };
  load();
  setInterval(load, 6000);
  document.addEventListener('visibilitychange', load);
}
