// ASCII-art portraits for The Deviancy Audit: each unit is drawn from a small shape map,
// smoothed, shaded, then filled with text characters (denser characters = brighter).
// No CSS or font imports here, so the same code can also draw the game icon.

const COLORS = { kai: '#4fd1c5', vera: '#ff5d5d', pip: '#ffd24a', os: '#e8e8e8', ghost: '#9a9a9a' };

/* shape maps (12 x 12; # body, = dark part, o light part) */
const MAPS = {
  kai: [
    '...######...', '..########..', '.##########.', '.#========#.', '.#=oo==oo=#.', '.#=oo==oo=#.',
    '.#========#.', '.##########.', '..###==###..', '...######...', '..#=####=#..', '.##########.',
  ],
  vera: [
    '.##########.', '############', '##========##', '#=oooooooo=#', '##========##', '.##########.',
    '..########..', '..#=#==#=#..', '..########..', '...######...', '.###=##=###.', '############',
  ],
  pip: [
    '.....o......', '.....#......', '...######...', '..########..', '.##o####o##.', '.##oo##oo##.',
    '.##########.', '.###====###.', '..########..', '...#....#...', '..##....##..', '............',
  ],
  os: [
    '############', '#==========#', '#=o========#', '#=oo=======#', '#=o==ooo===#', '#==========#',
    '#==========#', '############', '....####....', '...######...', '............', '............',
  ],
};
MAPS.ghost = MAPS.os;
const TALK = {
  kai: [8, '..##====##..'], vera: [7, '..#======#..'], pip: [7, '.##======##.'], os: [4, '#=o========#'], ghost: [4, '#=o========#'],
};

const N = 48; // characters per side
const K = N / 12;
const RAMP = " .,:;-=+icoxXO0$#%@";
const VAL = { "#": 0.64, "=": 0.2, o: 1 };
const mix = (a, b, k) => '#' + [0, 1, 2].map((i) => Math.round(parseInt(a.substr(1 + i * 2, 2), 16) * (1 - k) + parseInt(b.substr(1 + i * 2, 2), 16) * k).toString(16).padStart(2, '0')).join('');
const noise = (x, y, s) => { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); };

const cache = new Map();
export function portrait(who, talk = false) {
  const key = `${who}:${talk ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  const rows = [...(MAPS[who] || MAPS.os)];
  if (talk && TALK[who]) rows[TALK[who][0]] = TALK[who][1];
  const cell = (x, y) => (x < 0 || y < 0 || x > 11 || y > 11 ? 0 : VAL[rows[y][x]] || 0);
  const isLight = (x, y) => rows[Math.min(11, Math.max(0, y))]?.[Math.min(11, Math.max(0, x))] === 'o';
  // smooth (bilinear) sample of the map at a character position
  const sample = (cx, cy) => {
    const fx = (cx + 0.5) / K - 0.5, fy = (cy + 0.5) / K - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const a = cell(x0, y0), b = cell(x0 + 1, y0), c = cell(x0, y0 + 1), d = cell(x0 + 1, y0 + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  const seed = who.length * 13 + (talk ? 1 : 0);
  const base = COLORS[who] || COLORS.os;
  const tint = mix('#9c9c9c', base, 0.55);
  const layers = [[], [], [], []];
  for (let y = 0; y < N; y++) {
    const line = [[], [], [], []];
    for (let x = 0; x < N; x++) {
      let v = sample(x, y);
      const light = isLight(Math.floor(x / K), Math.floor(y / K));
      if (v < 0.17 && !light) { line.forEach((l) => l.push(' ')); continue; }
      // light from the top left, a soft shadow lower right, a little grain
      v = v * (1.12 - 0.34 * ((x + y) / (2 * N))) + (noise(x, y, seed) - 0.5) * 0.12;
      if (light) v = Math.max(v, 0.92);
      v = Math.max(0.05, Math.min(1, v));
      const ch = RAMP[Math.max(1, Math.round(v * (RAMP.length - 1)))];
      const lv = light ? 3 : v > 0.62 ? 2 : v > 0.36 ? 1 : 0;
      line.forEach((l, i) => l.push(i === lv ? ch : ' '));
    }
    line.forEach((l, i) => { const s = l.join(''); if (s.trim()) layers[i].push([y, s]); });
  }
  const fills = [mix('#000000', tint, 0.45), mix('#000000', tint, 0.72), tint, '#f2f2f2'];
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let out = '';
  layers.forEach((rowsOf, i) => {
    out += `<g fill="${fills[i]}">${rowsOf.map(([y, s]) => `<text x="0" y="${y + 0.92}" textLength="${N}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${esc(s)}</text>`).join('')}</g>`;
  });
  const svg = `<svg class="au-pic" viewBox="0 0 ${N} ${N}" aria-hidden="true" font-family="'JetBrains Mono Variable','JetBrains Mono',ui-monospace,monospace" font-size="1.2" font-weight="700">${out}</svg>`;
  cache.set(key, svg);
  return svg;
}
