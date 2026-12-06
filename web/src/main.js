import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/jetbrains-mono';
import './styles/main.css';
import './styles/landing.css';
import './styles/icons.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { env, loadImage } from './modules/env.js';
import { initSmooth, stopScroll, startScroll } from './modules/smooth.js';
import { runLoader } from './modules/loader.js';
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
  stopScroll();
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

  const tasks = [loadImage('/media/chrome-sm.webp'), document.fonts.ready.catch(() => {})];
  await runLoader(tasks);
  document.documentElement.classList.remove('is-loading');
  startScroll();
  ScrollTrigger.refresh();
  hero.intro();
}

boot();
