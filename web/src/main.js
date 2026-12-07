import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/jetbrains-mono';
import './styles/main.css';
import './styles/landing.css';
import './styles/icons.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { env } from './modules/env.js';
import { initSmooth } from './modules/smooth.js';
import { sfx, initClickFx } from '../../shared/sfx.js';
import { initHero } from './modules/hero.js';
import { initReveals, fitText } from './modules/reveals.js';
import { initKinetic } from './modules/kinetic.js';
import { initMarquee } from './modules/marquee.js';
import { initHeader, initMenu, initAnchors, initCursor, initMagnetic } from './modules/ui.js';
import { buildGames, initGames } from './modules/games.js';
import { initChessBoards } from './modules/chessboards.js';
import { initLiveRooms } from './modules/liverooms.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const safe = (name, fn) => { try { return fn(); } catch (e) { console.warn(`[${name}]`, e); return null; } };

async function boot() {
  initSmooth();
  initClickFx();
  initSoundBtn();
  buildGames();
  safe('chessboards', initChessBoards);
  safe('liverooms', initLiveRooms);
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  safe('fit', () => fitText('.footer__word', 0.98));

  // init in DOM order (pins and triggers depend on it)
  const hero = safe('hero', initHero) || { intro() {} };
  safe('reveals', initReveals);
  safe('games', initGames);
  safe('kinetic', initKinetic);
  safe('marquee', initMarquee);
  safe('header', initHeader);
  const menu = safe('menu', initMenu) || { close() {} };
  safe('anchors', () => initAnchors(menu));
  safe('cursor', initCursor);
  safe('magnetic', initMagnetic);

  ScrollTrigger.refresh();
  hero.intro();
}

const SPK = {
  on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
};
function initSoundBtn() {
  const b = document.getElementById('sndBtn');
  if (!b) return;
  const paint = () => { b.innerHTML = sfx.on ? SPK.on : SPK.off; b.classList.toggle('is-off', !sfx.on); b.title = sfx.on ? 'Sounds on (click to mute)' : 'Sounds off'; b.setAttribute('aria-pressed', String(!sfx.on)); };
  paint();
  sfx.onChange(paint);
  b.addEventListener('click', () => sfx.toggle());
}

boot();
