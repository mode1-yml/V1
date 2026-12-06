// Landing page games list: rows with hover preview, category filters and a rules drawer.
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { GAME_META } from '../../../shared/games-meta.js';
import { gameIcon } from '../../../shared/icons.js';
import { env, lerp, clamp } from './env.js';
import { stopScroll, startScroll } from './smooth.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const players = (g) => (g.min === g.max ? `${g.min}` : `${g.min}–${g.max}`);

/** Build list markup (must run before ScrollTrigger-based modules init). */
export function buildGames() {
  const list = document.querySelector('.games__list');
  list.innerHTML = GAME_META.map((g, i) => `
    <li class="work__item" data-tag="${esc(g.tag)}" style="--h:${g.hue}">
      <a href="/play?game=${g.id}" data-game="${i}" data-cursor="Rules">
        <span class="work__num mono">${String(i + 1).padStart(2, '0')}</span>
        <span class="games__name"><span class="work__title">${esc(g.name)}</span><span class="games__blurb">${esc(g.blurb)}</span></span>
        <span class="work__tags">${esc(g.tag)}</span>
        <span class="work__year mono">${players(g)} players</span>
        <span class="work__thumb games__thumb" aria-hidden="true" style="--h:${g.hue}">${gameIcon(g.id)}</span>
      </a>
    </li>`).join('');
  document.querySelector('.work__preview-inner').innerHTML = GAME_META.map((g) => `
    <div class="pv" style="--h:${g.hue}"><span class="pv__emoji">${gameIcon(g.id)}</span><span class="pv__meta mono">${esc(g.tag)} · ${esc(g.minutes)} min</span><p>${esc(g.blurb)}</p></div>`).join('');
  const tags = ['All', ...new Set(GAME_META.map((g) => g.tag))];
  document.querySelector('.games__filters').innerHTML = tags.map((t, i) => `<button type="button" class="chipbtn ${i ? '' : 'is-on'}" data-filter="${esc(t)}">${esc(t)}${i ? ` <i>${GAME_META.filter((g) => g.tag === t).length}</i>` : ` <i>${GAME_META.length}</i>`}</button>`).join('');
  document.querySelector('.marquee__track').innerHTML = GAME_META.map((g, i) => `<span${i % 3 === 1 ? ' class="serif"' : ''}>${esc(g.name)}</span><i aria-hidden="true">✦</i>`).join('');
}

export function initGames() {
  const list = document.querySelector('.games__list');
  const items = [...list.querySelectorAll('.work__item')];
  const preview = document.querySelector('.work__preview');
  const inner = preview.querySelector('.work__preview-inner');
  const cards = [...inner.querySelectorAll('.pv')];

  // filters
  document.querySelector('.games__filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    document.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('is-on', x === b));
    const f = b.dataset.filter;
    items.forEach((it) => { it.hidden = f !== 'All' && it.dataset.tag !== f; });
    ScrollTrigger.refresh();
  });

  // rules drawer
  const dlg = document.getElementById('gameDialog');
  let cur = 0;
  const fill = (i) => {
    cur = (i + GAME_META.length) % GAME_META.length;
    const g = GAME_META[cur];
    dlg.querySelector('.gd__count').textContent = `Game ${String(cur + 1).padStart(2, '0')} / ${GAME_META.length}`;
    dlg.querySelector('.gd__play').href = `/play?game=${g.id}`;
    dlg.querySelector('.lesson__body').innerHTML = `
      <div class="gd__art" style="--h:${g.hue}" aria-hidden="true">${gameIcon(g.id)}</div>
      <h2 class="lesson__title" id="gdTitle">${esc(g.name)}</h2>
      <p class="tags mono"><span>${esc(g.tag)}</span><span>${players(g)} players</span><span>${esc(g.minutes)} min</span></p>
      <p class="lesson__intro">${esc(g.description)}</p>
      <p class="lesson__h mono">How to play</p>
      <ol class="lesson__steps">${g.howTo.map((s) => `<li>${s}</li>`).join('')}</ol>`;
    dlg.querySelector('.lesson__scroll').scrollTop = 0;
  };
  const open = (i) => {
    fill(i);
    document.documentElement.classList.add('has-dialog');
    stopScroll();
    dlg.showModal();
    if (!env.reduced) {
      gsap.fromTo(dlg.querySelector('.lesson__panel'), { xPercent: 100 }, { xPercent: 0, duration: 0.7, ease: 'expo.out' });
      gsap.fromTo(dlg.querySelector('.lesson__scrim'), { opacity: 0 }, { opacity: 1, duration: 0.5 });
    }
  };
  const close = () => {
    const done = () => { dlg.close(); document.documentElement.classList.remove('has-dialog'); startScroll(); };
    if (env.reduced) return done();
    gsap.to(dlg.querySelector('.lesson__panel'), { xPercent: 100, duration: 0.45, ease: 'power3.in', onComplete: done });
    gsap.to(dlg.querySelector('.lesson__scrim'), { opacity: 0, duration: 0.4 });
  };
  list.addEventListener('click', (e) => {
    const a = e.target.closest('[data-game]');
    if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    open(+a.dataset.game);
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
    if (e.target.closest('[data-prev]')) fill(cur - 1);
    if (e.target.closest('[data-next]')) fill(cur + 1);
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') fill(cur + 1); if (e.key === 'ArrowLeft') fill(cur - 1); });

  // hover preview that follows the cursor (desktop only)
  if (env.touch) return;
  let active = -1, shown = false;
  const pos = { x: innerWidth / 2, y: innerHeight / 2, tx: 0, ty: 0, rot: 0 };
  const show = (i) => {
    if (!shown) { shown = true; pos.x = pos.tx; pos.y = pos.ty; gsap.set(preview, { visibility: 'visible' }); gsap.to(inner, { scale: 1, duration: 0.7, ease: 'expo.out', overwrite: true }); }
    if (i === active) return;
    cards.forEach((c, k) => gsap.to(c, k === i ? { opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out', overwrite: true } : { opacity: 0, scale: 1.1, duration: 0.4, overwrite: true }));
    active = i;
  };
  const hide = () => {
    if (!shown) return;
    shown = false; active = -1;
    gsap.to(inner, { scale: 0, duration: 0.5, ease: 'power3.inOut', overwrite: true, onComplete: () => { if (!shown) gsap.set(preview, { visibility: 'hidden' }); } });
  };
  items.forEach((it, i) => it.addEventListener('mouseenter', () => show(i)));
  list.addEventListener('mouseleave', hide);
  addEventListener('pointermove', (e) => { pos.tx = e.clientX; pos.ty = e.clientY; }, { passive: true });
  addEventListener('scroll', () => { if (shown && !list.matches(':hover')) hide(); }, { passive: true });
  gsap.ticker.add(() => {
    if (!shown && !gsap.isTweening(inner)) return;
    const px = pos.x;
    pos.x = lerp(pos.x, pos.tx, 0.14); pos.y = lerp(pos.y, pos.ty, 0.14);
    pos.rot = lerp(pos.rot, clamp((pos.x - px) * 0.35, -12, 12), 0.12);
    preview.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) rotate(${pos.rot.toFixed(2)}deg)`;
  });
}
