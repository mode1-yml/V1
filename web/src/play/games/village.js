import { esc, attr, hostForce, icon } from './common.js';

const ROLE = {
  wolf: [icon('wolf'), 'Wolf', 'Each night, agree with your pack on someone to eliminate. By day, act innocent.'],
  seer: [icon('orb'), 'Seer', 'Each night, learn whether one player is a wolf. Use it wisely.'],
  doctor: [icon('medic'), 'Doctor', 'Each night, protect one player (yourself included) from the wolves.'],
  villager: [icon('person'), 'Villager', 'Find the wolves by talking and voting. Trust nobody.'],
};
export default {
  render(c) {
    const v = c.v;
    const r = ROLE[v.role];
    const alive = v.order.filter((id) => v.alive[id]);
    const meAlive = v.alive[c.me];
    let html = `<div class="vil ${v.phase === 'night' ? 'is-night' : 'is-day'}">
      <div class="vil__top">${r ? `<div class="role ${v.role === 'wolf' ? 'role--bad' : ''}"><p class="mono">Your secret role</p><p class="role__big">${r[0]} ${r[1]}</p><p class="small">${r[2]}</p>${v.wolves && v.role === 'wolf' ? `<p class="small">Pack: ${v.wolves.map((id) => c.chip(id)).join(' ')}</p>` : ''}</div>` : ''}
      <div class="vil__phase"><p class="mono label">${v.phase === 'night' ? `${icon('moon')} Night ${v.round}` : v.phase === 'day' ? `${icon('sun')} Day ${v.round}` : 'Game over'}</p>
        ${v.lastNight && v.phase !== 'night' ? `<p>${v.lastNight.victim && !v.lastNight.saved ? `${c.chip(v.lastNight.victim)} was eliminated in the night.` : v.lastNight.saved ? 'The wolves struck, but the Doctor saved their target!' : 'A quiet night.'}</p>` : ''}
        ${v.lastDay && v.phase === 'night' ? `<p>${v.lastDay.out ? `${c.chip(v.lastDay.out)} was banished by the village.` : 'Nobody was banished.'}</p>` : ''}
        ${hostForce(c, v.phase === 'night' ? 'End the night now' : 'Close the vote now')}
      </div></div>`;
    if (v.seen?.length) html += `<div class="vil__seen"><p class="mono label">Your visions</p>${v.seen.map((s) => `<span>${c.chip(s.target)} ${s.wolf ? `${icon('wolf')} is a WOLF` : `${icon('check')} is not a wolf`}</span>`).join('')}</div>`;
    if (v.phase === 'night' && meAlive) {
      const verb = { wolf: 'kill', seer: 'see', doctor: 'save' }[v.role];
      if (!verb) html += `<p class="turn">${icon('sleep')} You are asleep. Wait for morning…</p>`;
      else {
        const targets = alive.filter((id) => (v.role === 'wolf' ? !v.wolves.includes(id) : v.role === 'seer' ? id !== c.me : true));
        const label = { kill: 'Eliminate', see: 'Look at', save: 'Protect' }[verb];
        html += `<p class="turn is-me">${v.role === 'wolf' ? 'Choose your victim' : v.role === 'seer' ? 'Choose someone to look at' : 'Choose someone to protect'}${v.acted ? ' (you can change your pick)' : ''}:</p>
          <div class="vote">${targets.map((id) => { const wv = v.wolfVotes ? Object.entries(v.wolfVotes).filter(([, t]) => t === id).map(([w]) => c.avatar(w, 18)).join('') : ''; return `<button type="button" class="vote__btn ${v.myNight === id ? 'is-on' : ''}" data-act="${attr({ type: verb, target: id })}" ${v.role === 'seer' && v.acted ? 'disabled' : ''}>${c.avatar(id, 44)}<span>${label} ${esc(c.member(id)?.name)}</span>${wv ? `<i class="tag">${wv}</i>` : ''}</button>`; }).join('')}</div>`;
      }
    }
    if (v.phase === 'day') {
      const tally = {};
      Object.values(v.votes || {}).forEach((t) => { tally[t] = (tally[t] || 0) + 1; });
      html += `<p class="turn">${meAlive ? 'Discuss in chat, then vote to banish someone:' : 'The village is voting…'}</p><div class="vote">${[...alive, 'skip'].map((id) => `<button type="button" class="vote__btn ${v.votes?.[c.me] === id ? 'is-on' : ''}" ${meAlive ? `data-act="${attr({ type: 'vote', target: id })}"` : 'disabled'}>${id === 'skip' ? `<span class="avatar" style="--s:44px">${icon('x')}</span><span>Skip</span>` : `${c.avatar(id, 44)}<span>${esc(c.member(id)?.name)}</span>`}${tally[id] ? `<i class="tag">${tally[id]} vote${tally[id] > 1 ? 's' : ''}</i>` : ''}</button>`).join('')}</div>`;
    }
    if (!meAlive && v.phase !== 'over') html += `<p class="small muted">${icon('ghost')} You are out. Please don’t spoil anything in chat!</p>`;
    const dead = Object.entries(v.revealed);
    if (dead.length) html += `<div class="vil__dead"><p class="mono label">${v.phase === 'over' ? 'Roles' : 'Out of the game'}</p>${dead.map(([id, role]) => `<span class="${v.alive[id] ? '' : 'is-dead'}">${c.chip(id)} ${ROLE[role][0]} ${ROLE[role][1]}</span>`).join('')}</div>`;
    return html + '</div>';
  },
};
