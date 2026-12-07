// Hand-drawn SVG icon set (no emoji). Game icons are 48×48, UI icons 24×24.
// Strokes use currentColor; `.f` parts are filled; `.b` parts are filled with the tile background
// so overlapping shapes (cards, dice) hide what's behind them.

const G = {
  chess: `<path d="M24 4v8M20 8h8"/><path d="M17.5 27c-4-3.2-3.6-9.5 1.2-10.4 2.2-.4 4.2.9 5.3 2.7 1.1-1.8 3.1-3.1 5.3-2.7 4.8.9 5.2 7.2 1.2 10.4" class="b"/><path d="M16 27h16l-2.5 12h-11z" class="b"/><path d="M13 43h22"/><path d="M19 33h10" opacity=".55"/>`,
  'imposter-sketch': `<path d="M11 42V25a13 13 0 0 1 26 0v17" class="b"/><rect x="19" y="16" width="21" height="11" rx="5.5" class="b"/><path d="M24 20.5h6"/><path d="M11 42h26"/><path d="M33 31v11" opacity=".5"/><path d="M5 45l1.5-5L19 27.5l3.5 3.5L10 43.5z" class="b"/><path d="M17 29.5l3.5 3.5"/>`,
  colorrush: `<rect x="5" y="13" width="17" height="25" rx="3" transform="rotate(-16 13.5 25.5)" class="b"/><rect x="26" y="13" width="17" height="25" rx="3" transform="rotate(16 34.5 25.5)" class="b"/><rect x="15.5" y="9" width="17" height="27" rx="3" class="b"/><ellipse cx="24" cy="22.5" rx="4.5" ry="7.5" transform="rotate(28 24 22.5)" class="f"/>`,
  telephone: `<path d="M4 16h13l-2 18H6z" class="b"/><path d="M31 16h13l-2 18h-9z" class="b"/><path d="M16 24c4-6 6 6 8 0s4-6 8 0" /><path d="M8 11c1.5-2 4.5-2 6 0M34 11c1.5-2 4.5-2 6 0" opacity=".55"/>`,
  sketchrace: `<path d="M31 6l11 11-19 19-13 2 2-13z" class="b"/><path d="M27 10l11 11"/><path d="M12 25l11 11" opacity=".55"/><path d="M5 43c3-3 6 1 9-1.5s4-3 7-1"/><path d="M33 38h10M36 44h7" opacity=".55"/>`,
  liarsdice: `<rect x="4" y="17" width="21" height="21" rx="4.5" transform="rotate(-12 14.5 27.5)" class="b"/><rect x="21" y="9" width="21" height="21" rx="4.5" transform="rotate(14 31.5 19.5)" class="b"/><circle cx="10" cy="24" r="1.9" class="f"/><circle cx="18.5" cy="31" r="1.9" class="f"/><circle cx="14.2" cy="27.6" r="1.9" class="f"/><circle cx="27" cy="14" r="1.9" class="f"/><circle cx="36" cy="24.6" r="1.9" class="f"/><circle cx="35.6" cy="15" r="1.9" class="f"/><circle cx="27.4" cy="23.6" r="1.9" class="f"/>`,
  bluff: `<path d="M5 19c6-5 13-5 19 0 6-5 13-5 19 0 0 10-4.5 16-10.5 16-4.5 0-6.5-4.5-8.5-4.5S19.5 35 15 35C9 35 5 29 5 19z" class="b"/><path d="M11.5 23.5c2-2.4 5.5-2.4 7.5 0M29 23.5c2-2.4 5.5-2.4 7.5 0"/><path d="M24 35v6" opacity=".55"/>`,
  boomdeck: `<circle cx="21" cy="29" r="13" class="b"/><path d="M27 14l4-4"/><path d="M31 10c2-2.4 5-2.4 7 0"/><path d="M42 4v3.5M46 9h-3.5M44.5 5l-2 2" class="spark"/><path d="M14 25a7.5 7.5 0 0 1 6-5" opacity=".55"/>`,
  twotruths: `<path d="M6 11l3.5 3.5L16 8M6 23l3.5 3.5L16 20"/><path d="M7 33l8 8M15 33l-8 8" class="hot"/><path d="M22 12h20M22 24h20M22 37h20" opacity=".55"/>`,
  oddquestion: `<circle cx="9" cy="32" r="5.5"/><circle cx="39" cy="32" r="5.5"/><path d="M14 22a10 10 0 1 1 6 9.2L14 34z" class="f2"/><path d="M20.3 16.5a3.8 3.8 0 1 1 5.5 3.4c-1.2.7-1.8 1.6-1.8 3" stroke="var(--gi-bg)"/><circle cx="24" cy="26.2" r="1.2" fill="var(--gi-bg)" stroke="none"/>`,
  mindmeld: `<circle cx="18" cy="24" r="12"/><circle cx="30" cy="24" r="12"/><path d="M24 13.6a12 12 0 0 1 0 20.8 12 12 0 0 1 0-20.8z" class="f"/><path d="M24 4v3M24 41v3M8 8l2 2M38 38l2 2M40 8l-2 2M8 40l2-2" opacity=".55"/>`,
  wordchain: `<rect x="4" y="19" width="23" height="11" rx="5.5" transform="rotate(-35 15.5 24.5)" class="b"/><rect x="21" y="18" width="23" height="11" rx="5.5" transform="rotate(-35 32.5 23.5)" class="b"/><path d="M21.5 29.2l6-4.2" /><path d="M8 42h6M34 8h6" opacity=".55"/>`,
  lineup: `<rect x="5" y="7" width="38" height="34" rx="5" class="b"/><path d="M9 45l3-4M39 45l-3-4"/><circle cx="14" cy="16" r="3" opacity=".45"/><circle cx="24" cy="16" r="3" opacity=".45"/><circle cx="34" cy="16" r="3" opacity=".45"/><circle cx="14" cy="25" r="3" opacity=".45"/><circle cx="24" cy="25" r="3" class="f"/><circle cx="34" cy="25" r="3" opacity=".45"/><circle cx="14" cy="34" r="3" class="f"/><circle cx="24" cy="34" r="3" class="f"/><circle cx="34" cy="34" r="3" class="f"/>`,
  dots: `<rect x="9" y="9" width="15" height="15" class="f" stroke="none" opacity=".45"/><path d="M9 9h15v15H9zM24 9h15M24 24v15M9 39h15"/><g class="f" stroke="none"><circle cx="9" cy="9" r="2.8"/><circle cx="24" cy="9" r="2.8"/><circle cx="39" cy="9" r="2.8"/><circle cx="9" cy="24" r="2.8"/><circle cx="24" cy="24" r="2.8"/><circle cx="39" cy="24" r="2.8"/><circle cx="9" cy="39" r="2.8"/><circle cx="24" cy="39" r="2.8"/><circle cx="39" cy="39" r="2.8"/></g>`,
  reaction: `<circle cx="24" cy="27" r="16" class="b"/><path d="M19 5h10M24 5v6M37 13l3-3"/><path d="M26.5 16l-7.5 12.5h6.5L23 38l8.5-13.5H25z" class="f"/>`,
  typerace: `<rect x="3" y="14" width="42" height="24" rx="5" class="b"/><g class="f" stroke="none"><rect x="8" y="19" width="4" height="4" rx="1"/><rect x="14.5" y="19" width="4" height="4" rx="1"/><rect x="21" y="19" width="4" height="4" rx="1"/><rect x="27.5" y="19" width="4" height="4" rx="1"/><rect x="34" y="19" width="4" height="4" rx="1"/><rect x="11" y="25.5" width="4" height="4" rx="1"/><rect x="17.5" y="25.5" width="4" height="4" rx="1"/><rect x="24" y="25.5" width="4" height="4" rx="1"/><rect x="30.5" y="25.5" width="4" height="4" rx="1"/></g><path d="M15 33.5h18"/><path d="M38 8h7M41 4h4" opacity=".55"/>`,
  village: `<path d="M33 5a9 9 0 1 0 9.5 12.5A7 7 0 1 1 33 5z" class="f"/><path d="M5 42V30l9-8 9 8v12" class="b"/><path d="M21 42V33l8-7 8 7v9" class="b"/><path d="M3 42h42"/><path d="M12 42v-6h4v6M27 36h4" opacity=".55"/>`,
};

// Games with a picture in web/public/games/<id>.webp (the drawn SVG is the fallback).
const PICS = new Set(['chess', 'imposter', 'imposter-sketch', 'colorrush', 'sketchrace', 'liarsdice', 'bluff', 'boomdeck', 'twotruths', 'oddquestion', 'mindmeld', 'wordchain', 'lineup', 'dots', 'reaction', 'typerace', 'village', 'telephone', 'audit', 'lodge']);

/** A game's icon: an SVG drawing, or a picture for games that have one. */
export function gameIcon(id, cls = '') {
  if (PICS.has(id)) return `<span class="gi gi--img ${cls}"><img src="/games/${id}.webp" alt="" draggable="false" loading="lazy" /></span>`;
  const body = G[id] || G.chess;
  return `<span class="gi ${cls}"><svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg></span>`;
}

const U = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pencil: '<path d="M15 4l5 5L9 20l-6 1 1-6z"/><path d="M13 6l5 5"/>',
  sparkle: '<path d="M12 3c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7z" fill="currentColor"/>',
  up: '<path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2.2 2.6L12.6 10H19a1.6 1.6 0 0 1 1.6 1.9l-1.4 6.6A2 2 0 0 1 17.2 20H7"/>',
  down: '<path d="M7 13V4H4v9zM7 13l4 7c1.5 0 2.5-1 2.2-2.6L12.6 14H19a1.6 1.6 0 0 0 1.6-1.9l-1.4-6.6A2 2 0 0 0 17.2 4H7"/>',
  card: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 8.5l3 3.5-3 3.5-3-3.5z"/>',
  die: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>',
  warn: '<path d="M12 3l10 17H2z"/><path d="M12 10v4M12 17v.5"/>',
  heart: '<path d="M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z" fill="currentColor"/>',
  skull: '<path d="M5 11a7 7 0 0 1 14 0c0 2.5-1 3.8-2 4.6V19H7v-3.4C6 14.8 5 13.5 5 11z"/><circle cx="9.3" cy="11.5" r="1.6" fill="currentColor"/><circle cx="14.7" cy="11.5" r="1.6" fill="currentColor"/><path d="M10 19v-2M14 19v-2"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10V5.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6.5 7-2.5 0-4-1.2-5.5-3.5L3.5 13a1.5 1.5 0 0 1 2.4-1.8L8 13.5"/>',
  bomb: '<circle cx="10.5" cy="14" r="7"/><path d="M14.5 8.5l2.5-2.5M17 6c1-1.2 2.5-1.2 3.5 0"/>',
  defuse: '<path d="M8 9h8v12H8z"/><path d="M10 9V6h4v3M14 6h4l2 2"/><path d="M10.5 14h3" opacity=".6"/>',
  skip: '<path d="M5 6l8 6-8 6zM13 6l6 6-6 6"/>',
  attack: '<path d="M4 4l10 10M14 14l-2 3 5 5 3-3-5-5zM20 4L10 14M10 14l2 3-5 5-3-3 5-5"/>',
  eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M18 14l3 3-3 3M3 17h3c2 0 3.2-1.4 4.4-3.2M13.6 10.2C14.8 8.4 16 7 18 7h3M18 4l3 3-3 3"/>',
  steal: '<path d="M4 14l3-3h6a2 2 0 0 1 0 4h-3"/><path d="M4 20h9l7-5a1.8 1.8 0 0 0-2.4-2.6L13 15"/><circle cx="16" cy="6" r="2.5"/>',
  boom: '<path d="M12 2l2 6 6-3-3 6 5 2-6 2 2 6-6-3-3 5-1-6-6 1 4-5-4-4 6 0z"/>',
  wolf: '<path d="M4 4l4 5h8l4-5v8l-2 5-6 4-6-4-2-5z"/><path d="M9 13l1.5 1M15 13l-1.5 1M11 18h2"/>',
  orb: '<circle cx="12" cy="11" r="7"/><path d="M7 20h10M9 17.5l-1 2.5M15 17.5l1 2.5"/><path d="M9 9a3.5 3.5 0 0 1 3-2.5" opacity=".6"/>',
  medic: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M12 10.5v6M9 13.5h6"/>',
  person: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  moon: '<path d="M15 3a8.5 8.5 0 1 0 6 13A7 7 0 0 1 15 3z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0M12 3v2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  sleep: '<path d="M4 9h5l-5 6h5M13 5h4l-4 5h4M17 13h3l-3 4h3"/>',
  ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2z"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor"/>',
  vote: '<path d="M4 13h16v8H4z"/><path d="M8 13V5h8v8M10 9l1.5 1.5L14 8"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 5a3 3 0 0 1 0 6M17.5 14a6 6 0 0 1 3.5 5.5"/>',
  house: '<path d="M4 20V10l8-6 8 6v10zM10 20v-5h4v5"/>',
  fire: '<path d="M12 21c-4 0-7-2.6-7-6.5 0-3 2-5 3.5-6.5.3 2 1.3 3 2.5 3.5C10.5 8 12 5 15 3c-.5 3 1 4.5 2.5 6.5 1 1.4 1.5 3 1.5 4.9 0 3.9-3 6.6-7 6.6z"/>',
  handshake: '<path d="M2 11l4-4 4 2 3-2 4 1 5 3M2 11l3 5M22 11l-3 5M8 14l2 2M11 13l3 3M14 12l3 3"/>',
};

/** A small inline UI icon. */
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${U[name] || ''}</svg>`;
}
