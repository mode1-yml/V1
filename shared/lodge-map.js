// The Lodge: the map (3 floors) plus movement, stairs, line of sight and path finding.
// Shared by the server (monster AI) and the 3D client (collision, building the level).
//
// Cell legend
//   #  wall            w  wall with a window      .  floor       c  creaky floor (loud)
//   v  floor with a vent in the nearest wall      i  item spot   P  player spawn   M  monster spawn
//   =  stair ramp (lower floor)                    _  stair hole (upper floor)
//   T  furniture (blocks walking, not bullets)     f  fireplace
//   k  closet  b  bed  l  locker  (hiding spots)   B  breaker box  X  snowmobile   D  garage door

export const CS = 2;   // metres per cell
export const LH = 3;   // metres per floor
export const W = 24, H = 18;

export const LEVELS = [
  [ // 0: basement
    '########################',
    '#l....#...........#...B#',
    '#.TT..#.T.T.T.T.T.#....#',
    '#.TT..#.T.T.T.T.T.#.TT.#',
    '#.....#...........#.TT.#',
    '#.TT........i.........v#',
    '#.TT..#.T.T.T.T.T.#....#',
    '#.....#.T.T.T.T.T.#.l..#',
    '#i....#.....M.....#....#',
    '###.###.T.T.T.T.T.###.##',
    '#.....#.T.T.T.T.T.#....#',
    '#.l...####..i.....#.i..#',
    '#.....##=#........#....#',
    '#v....##=#..TTTT..#.TT.#',
    '#.....##=#..TTTT.i..TT.#',
    '#...l.##.#........#....#',
    '#i....................l#',
    '########################',
  ],
  [ // 1: ground floor
    '#ww##ww##ww#############',
    '#T..ff..T#.....#.......#',
    '#.......v#.....#.......#',
    '#..TT.P..#.TTT.#...X...#',
    '#..TT....#.TTT.#.......#',
    '#......i.......#.......#',
    '#T.......#.....#.......#',
    '#k......T#k...T#.......#',
    '####.#######.######D####',
    '#.c....c....c.....c..v.#',
    '###.####.##.##.####.####',
    '#T...i.#.#...#=#.......#',
    '#......#_#.i.#=#.T.T.T.#',
    '#T..T.v#_#...#=#.T.T.T.#',
    '#......#_#...###.T.T.T.#',
    '#......###..k###.......#',
    '#k.....###i..###......i#',
    '#ww##ww#################',
  ],
  [ // 2: upstairs
    '#ww##ww##ww#####ww##ww##',
    '#b..k.#b...k#..b..#k..b#',
    '#.....#.....#.....#....#',
    '#..T.i#.T...#.i.T.#.T..#',
    '#.....#....v#.....#...i#',
    '###.#####.#####.####.###',
    '#.c........c.........c.#',
    '###.#####.##########.###',
    '#k....#....k#####.....i#',
    '#.....#.....#####......#',
    '#..b..#..b..#####..b...#',
    '#.....#.....##_##......#',
    '#i....#..i..##_##.v....#',
    '###.#####.####_####.####',
    '#.c..........c.......c.#',
    '##k###k###.#####k####k##',
    '########..i..###########',
    '########################',
  ],
];

// Stairs: ramp cells on floor l from (cx,cz) going (dx,dz) for len cells; the top lands on floor l+1.
export const STAIRS = [
  { l: 0, cx: 8, cz: 14, dx: 0, dz: -1, len: 3 },
  { l: 1, cx: 14, cz: 11, dx: 0, dz: 1, len: 3 },
];
for (const s of STAIRS) {
  s.cells = Array.from({ length: s.len }, (_, i) => [s.cx + s.dx * i, s.cz + s.dz * i]);
  s.top = [s.cx + s.dx * s.len, s.cz + s.dz * s.len];
}

export const HIDE = new Set(['k', 'b', 'l']);
const SOLID = new Set(['#', 'w', 'T', 'f', 'k', 'b', 'l', 'B', 'X', 'D', '_']);
const OPAQUE = new Set(['#', 'w', 'k', 'l', 'B', 'X', 'D', 'f']);

export const cell = (l, cx, cz) => (l < 0 || l > 2 || cx < 0 || cz < 0 || cx >= W || cz >= H ? '#' : LEVELS[l][cz][cx]);
export const toCell = (v) => Math.floor(v / CS);
export const center = (c) => c * CS + CS / 2;
const inCells = (s, cx, cz) => s.cells.some(([x, z]) => x === cx && z === cz);
export const rampAt = (l, cx, cz) => STAIRS.find((s) => s.l === l && inCells(s, cx, cz)) || null;
export const holeAt = (l, cx, cz) => STAIRS.find((s) => s.l + 1 === l && inCells(s, cx, cz)) || null;
const isTop = (s, cx, cz) => s.top[0] === cx && s.top[1] === cz;

/** Can a body stand in this cell? `from` is the cell the body is in now (for stair crossings). */
export function open(l, cx, cz, power = false, from = null) {
  const ch = cell(l, cx, cz);
  if (ch === 'D') return power;
  if (!SOLID.has(ch)) return true;
  if (from) {
    // stepping off the top of a ramp onto the floor above
    for (const s of STAIRS) {
      if (s.l === l && isTop(s, cx, cz) && inCells(s, from[0], from[1])) return true;
      if (s.l + 1 === l && inCells(s, cx, cz) && (isTop(s, from[0], from[1]) || inCells(s, from[0], from[1]))) return true;
    }
  }
  return false;
}

/** After moving, which floor is a body on? */
export function resolveLevel(l, x, z) {
  const cx = toCell(x), cz = toCell(z);
  for (const s of STAIRS) {
    if (s.l === l && isTop(s, cx, cz)) return l + 1;
    if (s.l + 1 === l && inCells(s, cx, cz)) return l - 1;
  }
  return l;
}

/** Floor height under a point (ramps slope). */
export function floorY(l, x, z) {
  const s = rampAt(l, toCell(x), toCell(z));
  if (!s) return l * LH;
  const sx = center(s.cx) - s.dx * CS / 2, sz = center(s.cz) - s.dz * CS / 2;
  const t = ((x - sx) * s.dx + (z - sz) * s.dz) / (s.len * CS);
  return s.l * LH + Math.max(0, Math.min(1, t)) * LH;
}

/** Move a round body (radius r) with wall sliding. Returns the new {x,z,l}. */
export function move(p, dx, dz, r = 0.32, power = false) {
  let { x, z, l } = p;
  const from = [toCell(x), toCell(z)];
  const blocked = (nx, nz) => {
    for (const ox of [-r, r]) for (const oz of [-r, r]) {
      const cx = toCell(nx + ox), cz = toCell(nz + oz);
      if (cx === from[0] && cz === from[1]) continue;
      if (!open(l, cx, cz, power, from)) return true;
    }
    return false;
  };
  if (dx && !blocked(x + dx, z)) x += dx;
  if (dz && !blocked(x, z + dz)) z += dz;
  l = resolveLevel(l, x, z);
  return { x, z, l };
}

/** Clear line between two points on the same floor (furniture does not block). */
export function sight(l, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.ceil(d / 0.4);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
    const ch = cell(l, toCell(x), toCell(z));
    if (OPAQUE.has(ch) && !rampAt(l, toCell(x), toCell(z))) return false;
  }
  return true;
}

/* ---------- path finding (cells, through stairs) ---------- */
const key = (l, cx, cz) => (l * H + cz) * W + cx;
export const unkey = (k) => ({ l: Math.floor(k / (W * H)), cz: Math.floor(k / W) % H, cx: k % W });

export function neighbours(k, power) {
  const { l, cx, cz } = unkey(k);
  const out = [];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, nz = cz + dz;
    if (open(l, nx, nz, power)) out.push(key(l, nx, nz));
  }
  for (const s of STAIRS) {
    const last = s.cells[s.len - 1];
    if (s.l === l && last[0] === cx && last[1] === cz) out.push(key(l + 1, s.top[0], s.top[1]));
    if (s.l + 1 === l && isTop(s, cx, cz)) out.push(key(s.l, last[0], last[1]));
  }
  return out;
}

export function path(from, to, power) {
  const a = key(from.l, from.cx, from.cz), b = key(to.l, to.cx, to.cz);
  if (a === b) return [b];
  const prev = new Map([[a, -1]]);
  const q = [a];
  for (let i = 0; i < q.length; i++) {
    const k = q[i];
    if (k === b) break;
    for (const n of neighbours(k, power)) if (!prev.has(n)) { prev.set(n, k); q.push(n); }
  }
  if (!prev.has(b)) return null;
  const out = [];
  for (let k = b; k !== -1; k = prev.get(k)) out.push(k);
  return out.reverse();
}

/** Every walkable cell, and named spots. */
export const FLOOR = [];
export const SPOTS = { items: [], spawn: [], monster: null, vents: [], hides: [], breaker: null, sled: null, creaky: new Set() };
for (let l = 0; l < 3; l++) {
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    const ch = cell(l, cx, cz);
    if (open(l, cx, cz, true) && ch !== 'D') FLOOR.push({ l, cx, cz });
    if (ch === 'i') SPOTS.items.push({ l, cx, cz });
    if (ch === 'P') SPOTS.spawn.push({ l, cx, cz });
    if (ch === 'M') SPOTS.monster = { l, cx, cz };
    if (ch === 'v') SPOTS.vents.push({ l, cx, cz });
    if (ch === 'c') SPOTS.creaky.add(key(l, cx, cz));
    if (ch === 'B') SPOTS.breaker = { l, cx, cz };
    if (ch === 'X') SPOTS.sled = { l, cx, cz };
    if (HIDE.has(ch)) {
      // the open side you hide from / climb out to
      const fronts = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(([dx, dz]) => open(l, cx + dx, cz + dz, true));
      const [fx, fz] = fronts[0] || [0, 1];
      SPOTS.hides.push({ id: `${l}:${cx}:${cz}`, kind: ch, l, cx, cz, fx, fz });
    }
  }
}
export const isCreaky = (l, x, z) => SPOTS.creaky.has(key(l, toCell(x), toCell(z)));
/** The garage: where you must be when the snowmobile leaves. */
export const inGarage = (l, x, z) => l === 1 && toCell(x) >= 16 && toCell(x) <= 22 && toCell(z) >= 1 && toCell(z) <= 7;
export const cellKey = key;
