import { esc, attr, countdown, hostForce, icon } from './common.js';

const ROLE = {
  wolf: ['wolf', 'Wolf', 'Pick a victim each night with your pack. Your chores are fake: do them anyway to blend in.'],
  seer: ['orb', 'Seer', 'Each night, learn whether one player is a wolf. Also do your chores.'],
  doctor: ['medic', 'Doctor', 'Each night, protect one player (yourself too). Also do your chores.'],
  villager: ['person', 'Villager', 'Do your chores to fill the village bar, and find the wolves at the meetings.'],
};
const CHORE_ICON = { wires: 'boom', code: 'lock', count: 'die', sort: 'card', paint: 'pencil', pump: 'medic' };

// local, per-chore progress for the multi-step mini-games (wires, crates, pump)
const local = {};
let openId = null;
let cur = null;

function chorePanel(t) {
  const L = (local[t.id] ||= {});
  const head = `<p class="chore__title">${icon(CHORE_ICON[t.kind] || 'check')} ${esc(t.name)}</p>`;
  switch (t.kind) {
    case 'code':
      return `${head}<p class="small muted">Read the code on the sign and type it in.</p><p class="chore__sign">${esc(t.data.code)}</p>
        <form class="inline-form" data-form="${attr({ type: 'task', id: t.id })}"><input name="answer" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="0000" data-keep="c-${t.id}" aria-label="Gate code" /><button class="btn">Unlock</button></form>`;
    case 'count':
      return `${head}<p class="small muted">Two bags of coins. How many in total?</p>
        <div class="chore__coins"><span>${'<i></i>'.repeat(t.data.a)}<b>${t.data.a}</b></span><em>+</em><span>${'<i></i>'.repeat(t.data.b)}<b>${t.data.b}</b></span></div>
        <form class="inline-form" data-form="${attr({ type: 'task', id: t.id })}"><input name="answer" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="?" data-keep="n-${t.id}" aria-label="Total coins" /><button class="btn">Done</button></form>`;
    case 'paint':
      return `${head}<p class="small muted">Paint the fence <b>${esc(t.data.name)}</b>.</p>
        <div class="chore__paints">${t.data.options.map((c, i) => `<button type="button" class="chore__paint" style="--c:${c}" data-act="${attr({ type: 'task', id: t.id, answer: String(i) })}" aria-label="Paint colour ${i + 1}"></button>`).join('')}</div>`;
    case 'sort': {
      const next = L.next || 1;
      return `${head}<p class="small muted">Tap the crates from 1 to 6. A wrong tap starts over.</p>
        <div class="chore__crates">${t.data.nums.map((n) => `<button type="button" class="chore__crate ${n < next ? 'is-done' : ''}" data-crate="${t.id}:${n}">${n}</button>`).join('')}</div>`;
    }
    case 'wires': {
      const done = L.done || [];
      const y = (i) => 14 + i * 28;
      const lines = done.map((col) => `<line x1="18" y1="${y(t.data.left.indexOf(col))}" x2="182" y2="${y(t.data.right.indexOf(col))}" stroke="${col}" stroke-width="6" stroke-linecap="round"/>`).join('');
      return `${head}<p class="small muted">Tap a wire on the left, then the same colour on the right.</p>
        <div class="chore__wires"><div>${t.data.left.map((col) => `<button type="button" class="chore__wire ${L.sel === col ? 'is-sel' : ''} ${done.includes(col) ? 'is-done' : ''}" style="--c:${col}" data-wire="${t.id}:L:${col}" aria-label="Left wire"></button>`).join('')}</div>
        <svg viewBox="0 0 200 112" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
        <div>${t.data.right.map((col) => `<button type="button" class="chore__wire ${done.includes(col) ? 'is-done' : ''}" style="--c:${col}" data-wire="${t.id}:R:${col}" aria-label="Right wire"></button>`).join('')}</div></div>`;
    }
    default:
      return `${head}<p class="small muted">Press and hold the pump until the tank is full.</p>
        <div class="chore__tank"><i data-tank="${t.id}"></i></div><button type="button" class="btn chore__pump" data-pump="${t.id}" data-ms="${t.data.ms}">Hold to pump</button>`;
  }
}

function hud(v, c) {
  const r = ROLE[v.role];
  const pct = v.taskTotal ? Math.round((v.taskDone / v.taskTotal) * 100) : 0;
  const phaseName = { night: `${icon('moon')} Night ${v.round}`, discuss: `${icon('bell')} Meeting`, vote: `${icon('hand')} Vote`, eject: `${icon('bell')} Meeting`, over: 'Game over' }[v.phase];
  const timer = ['night', 'discuss', 'vote'].includes(v.phase) ? countdown(v.deadline, '') : '';
  return `<div class="vil__hud">
    ${r ? `<div class="vil__role ${v.role === 'wolf' ? 'is-wolf' : ''}">${icon(r[0])}<span><small class="mono">You are</small><b>${r[1]}</b></span></div>` : ''}
    <div class="vil__phase"><span class="mono">${phaseName}</span>${timer}</div>
    <div class="vil__bar" title="Village chores"><span class="mono">Village chores ${v.taskDone}/${v.taskTotal}</span><div class="vil__track"><i style="width:${pct}%"></i></div></div>
  </div>
  ${r ? `<p class="small muted vil__tip">${r[2]}${v.wolves && v.role === 'wolf' && v.wolves.length > 1 ? ` Pack: ${v.wolves.map((id) => c.chip(id)).join(' ')}` : ''}</p>` : ''}`;
}

function picker(v, c, alive) {
  const verb = { wolf: 'kill', seer: 'see', doctor: 'save' }[v.role];
  if (!verb) return '';
  const targets = alive.filter((id) => (v.role === 'wolf' ? !v.wolves.includes(id) : v.role === 'seer' ? id !== c.me : true));
  const title = v.role === 'wolf' ? 'Choose tonight’s victim' : v.role === 'seer' ? 'Look at someone’s role' : 'Protect someone tonight';
  return `<div class="vil__card"><p class="mono label">${icon(ROLE[v.role][0])} ${title}${v.acted && v.role !== 'seer' ? ' · you can change it' : ''}</p>
    <div class="vil__pick">${targets.map((id) => { const wv = v.wolfVotes ? Object.entries(v.wolfVotes).filter(([, t]) => t === id).map(([w]) => c.avatar(w, 16)).join('') : ''; return `<button type="button" class="vil__who ${v.myNight === id ? 'is-on' : ''}" data-act="${attr({ type: verb, target: id })}" ${v.role === 'seer' && v.acted ? 'disabled' : ''}>${c.avatar(id, 34)}<span>${esc(c.member(id)?.name)}</span>${wv ? `<i>${wv}</i>` : ''}</button>`; }).join('')}</div></div>`;
}

function night(v, c, alive) {
  const meAlive = v.alive[c.me];
  let html = '';
  if (meAlive) html += picker(v, c, alive);
  if (v.seen?.length) html += `<div class="vil__card"><p class="mono label">${icon('orb')} Your visions</p><div class="vil__seen">${v.seen.map((s) => `<span>${c.chip(s.target)} ${s.wolf ? `<b class="bad">is a wolf</b>` : 'is not a wolf'}</span>`).join('')}</div></div>`;
  const todo = v.tasks.filter((t) => !t.done);
  if (!todo.some((t) => t.id === openId)) openId = todo[0]?.id || null;
  const open = v.tasks.find((t) => t.id === openId);
  html += `<div class="vil__card vil__chores"><p class="mono label">${v.fake ? 'Fake chores (pretend!)' : !meAlive ? `${icon('ghost')} Ghost chores: you can still help` : 'Your chores tonight'} · ${v.fake ? '' : `${v.myDone}/${v.quota} done`}</p>
    ${v.tasks.length ? `<div class="vil__list">${v.tasks.map((t) => `<button type="button" class="vil__task ${t.done ? 'is-done' : ''} ${t.id === openId ? 'is-open' : ''}" data-open="${t.id}" ${t.done ? 'disabled' : ''}>${icon(t.done ? 'check' : CHORE_ICON[t.kind] || 'check')}<span>${esc(t.name)}</span></button>`).join('')}</div>` : `<p class="small muted">${v.fake ? '' : 'All your chores are done. Nice work!'}</p>`}
    ${open ? `<div class="chore" data-chore="${open.id}">${chorePanel(open)}</div>` : v.tasks.length ? '<p class="small muted">Chores done for tonight. Watch your back…</p>' : ''}
  </div>`;
  if (meAlive) html += `<div class="vil__row">${v.bell ? `<button type="button" class="btn vil__bell" data-act="${attr({ type: 'bell' })}">${icon('bell')} Ring the alarm bell</button><span class="small muted">Calls a meeting right now. Once per game.</span>` : '<span class="small muted">You already rang the bell this game.</span>'}</div>`;
  return html;
}

function meeting(v, c, alive) {
  const m = v.meeting || {};
  const news = m.victim ? `<div class="vil__body">${c.avatar(m.victim, 54)}<p><b>${esc(c.member(m.victim)?.name)}</b> was found dead.${v.revealed[m.victim] ? ` They were ${v.revealed[m.victim] === 'wolf' ? 'a wolf' : `a ${v.revealed[m.victim]}`}.` : ''}</p></div>`
    : `<p class="vil__news">${m.saved ? 'The wolves attacked, but the Doctor saved their target!' : 'Nobody died last night.'}</p>`;
  const meAlive = v.alive[c.me];
  const voting = v.phase === 'vote';
  const tiles = [...alive.map((id) => {
    const voted = v.voted?.includes(id);
    return `<button type="button" class="vil__seat ${v.myVote === id ? 'is-on' : ''} ${id === c.me ? 'is-me' : ''}" ${voting && meAlive && !v.myVote ? `data-act="${attr({ type: 'vote', target: id })}"` : 'disabled'}>${c.avatar(id, 40)}<span>${esc(c.member(id)?.name)}</span>${voted ? `<i class="vil__voted">${icon('check')} voted</i>` : ''}</button>`;
  }), voting ? `<button type="button" class="vil__seat vil__skip ${v.myVote === 'skip' ? 'is-on' : ''}" ${meAlive && !v.myVote ? `data-act="${attr({ type: 'vote', target: 'skip' })}"` : 'disabled'}><span class="avatar" style="--s:40px">${icon('skip')}</span><span>Skip vote</span></button>` : ''].join('');
  return `<div class="vil__card vil__meeting">
      <p class="vil__called">${m.caller ? `${icon('bell')} ${c.chip(m.caller)} rang the alarm bell!` : `${icon('sun')} Morning meeting`}</p>
      ${news}
      <p class="turn ${voting && meAlive && !v.myVote ? 'is-me' : ''}">${!meAlive ? 'Ghosts can’t vote. Shh, no spoilers in chat!' : voting ? (v.myVote ? 'Vote locked in. Waiting for the others…' : 'Who is a wolf? Vote, or skip.') : 'Talk it over in chat or voice. Voting opens soon.'}</p>
      <div class="vil__seats">${tiles}</div>
      ${hostForce(c, voting ? 'Close the vote now' : 'Start voting now')}
    </div>`;
}

function ejection(v, c) {
  const e = v.eject;
  if (!e) return '';
  const tally = {};
  Object.entries(e.votes).forEach(([voter, t]) => { (tally[t] ||= []).push(voter); });
  const role = e.role ? (e.role === 'wolf' ? 'was a wolf.' : 'was not a wolf.') : '';
  return `<div class="vil__eject ${e.out ? '' : 'is-none'}">
    <div class="vil__stars" aria-hidden="true"></div>
    ${e.out ? `<div class="vil__float">${c.avatar(e.out, 76)}</div>` : ''}
    <p class="vil__eject-text">${e.out ? `<b>${esc(c.member(e.out)?.name)}</b> was banished.` : e.tie ? 'It’s a tie. Nobody was banished.' : 'Nobody was banished.'}</p>
    ${e.out && role ? `<p class="vil__eject-role ${e.role === 'wolf' ? 'is-wolf' : ''}">${esc(c.member(e.out)?.name)} ${role}</p>` : ''}
    ${e.wolvesLeft != null && e.wolvesLeft > 0 ? `<p class="mono vil__left">${e.wolvesLeft} wolf${e.wolvesLeft > 1 ? 'es' : ''} remain${e.wolvesLeft > 1 ? '' : 's'}</p>` : ''}
    <div class="vil__tally">${Object.entries(tally).map(([t, voters]) => `<span>${t === 'skip' ? `${icon('skip')} Skip` : c.chip(t)} <em>${voters.map((id) => c.avatar(id, 18)).join('')}</em></span>`).join('')}</div>
  </div>`;
}

export default {
  render(c) {
    const v = c.v;
    const alive = v.order.filter((id) => v.alive[id]);
    let html = `<div class="vil vil--${v.phase}">${hud(v, c)}`;
    if (v.phase === 'night') html += night(v, c, alive) + hostForce(c, 'End the night now');
    else if (v.phase === 'discuss' || v.phase === 'vote') html += meeting(v, c, alive);
    else if (v.phase === 'eject') html += ejection(v, c);
    const dead = Object.entries(v.revealed);
    if (v.phase === 'over' || dead.length) html += `<div class="vil__card"><p class="mono label">${v.phase === 'over' ? 'Everyone’s role' : 'Out of the game'}</p><div class="vil__seen">${(v.phase === 'over' ? v.order.map((id) => [id, v.revealed[id]]) : dead).map(([id, role]) => `<span class="${v.alive[id] ? '' : 'is-dead'}">${c.chip(id)} ${icon(ROLE[role][0])} ${ROLE[role][1]}</span>`).join('')}</div></div>`;
    return html + '</div>';
  },

  after(body, c) {
    cur = c;
    if (body.__vil) return;
    body.__vil = true;
    const send = (id) => cur.send({ type: 'task', id });
    body.addEventListener('click', (e) => {
      if (cur?.snap.gameId !== 'village') return;
      const o = e.target.closest('[data-open]');
      if (o) { openId = o.dataset.open; cur.rerender?.(); return; }
      const cr = e.target.closest('[data-crate]');
      if (cr) {
        const [id, n] = cr.dataset.crate.split(':');
        const L = (local[id] ||= {});
        const next = L.next || 1;
        if (+n === next) { L.next = next + 1; cr.classList.add('is-done'); if (L.next > 6) send(id); }
        else { L.next = 1; body.querySelectorAll(`[data-crate^="${id}:"]`).forEach((b) => { b.classList.remove('is-done'); }); cr.classList.add('is-wrong'); setTimeout(() => cr.classList.remove('is-wrong'), 300); }
        return;
      }
      const w = e.target.closest('[data-wire]');
      if (w) {
        const [id, side, col] = w.dataset.wire.split(':');
        const L = (local[id] ||= {});
        L.done ||= [];
        if (L.done.includes(col)) return;
        if (side === 'L') L.sel = col;
        else if (L.sel === col) { L.done.push(col); L.sel = null; if (L.done.length === 4) send(id); }
        else L.sel = null;
        cur.rerender?.();
      }
    });
    // pump: press and hold
    let hold = null;
    const stop = () => { if (!hold) return; cancelAnimationFrame(hold.raf); if (!hold.sent) hold.tank.style.width = '0%'; hold = null; };
    body.addEventListener('pointerdown', (e) => {
      const p = e.target.closest('[data-pump]');
      if (!p) return;
      e.preventDefault();
      const id = p.dataset.pump, ms = +p.dataset.ms, tank = body.querySelector(`[data-tank="${id}"]`);
      const t0 = performance.now();
      hold = { tank, sent: false };
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        tank.style.width = `${k * 100}%`;
        if (k >= 1) { hold.sent = true; send(id); hold = null; return; }
        hold.raf = requestAnimationFrame(step);
      };
      hold.raf = requestAnimationFrame(step);
    });
    ['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, stop));
  },
};
