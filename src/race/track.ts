import { clamp, fbm, lerp, noise2, smooth } from '../core/noise';

/** The race route, described in track space: s = distance along the road, t = metres right of centre. */
export const ROAD_HALF = 7.5, WALK = 10.6, CURB = 0.15;
export const START = 30, BRIDGE0 = 1980, BRIDGE1 = 2400, FINISH = 2320, LENGTH = 2580;
export const CITY = 300, TOWN0 = 1020, TOWN1 = 1400;
/** Where the bends straighten out and the hill ends, just short of the bridge. */
const CALM0 = BRIDGE0 - 180, CALM1 = BRIDGE0 - 30, HILL = BRIDGE0 - 40;
export const LANES = [-5.5, -1.95, 1.95, 5.5];
const DS = 2, N = LENGTH / DS + 60, S0 = -60;

/** All roads share one length and drop, so scores and race times compare. `hill`: city, forest, town, steel bridge. `coast`: grassy headlands above the sea. `mesa`: Monument Valley. `riyadh`: dunes, then the city. */
export type { RoadId } from '../../shared/settings';
import { WINDING_ROADS, type RoadId } from '../../shared/settings';
export let road: RoadId = 'hill';
/** Where the desert highway enters Riyadh. */
export const GATE = 900;
/** The winding roads. Each number is the direction (radians, 0 = straight on) of one stretch between two bends; 1.57 runs square across the hill. */
const TURNS: Partial<Record<RoadId, number[]>> = {
  snow: [0.95, -0.85, 1.3, -1.35, 0.35, -0.5, 1.55, -1.45, 0.7],
  blossom: [-1.05, 1.25, -1.3, 0.6, -0.3, 1.5, -1.5, 0.9, -0.6],
  japan: [0.8, -1.2, 1.5, -0.5, 0.5, -1.55, 1.2, -1.0, 0.5],
  korea: [-0.7, 1.4, -1.4, 1.1, 0.1, -1.3, 1.5, -0.8, 0.4],
  china: [1.2, -1.45, 0.9, -0.7, 1.6, -1.5, 0.5, -0.9, 0.5],
  jungle: [-1.3, 0.9, -0.9, 1.55, -1.2, 0.4, -0.7, 1.35, -0.7],
};
/** Tightest radius on the winding roads is 1 / TIGHT metres. */
const TIGHT = 0.0185, BEND0 = 95, BEND1 = 2165;
/** Bends as [start, length, direction before, direction after]; the stretches between them share what is left of the road. */
const bendsOf = (l: number[]) => { const all = [...l, 0], len = all.map((h, i) => Math.max(46, (1.5 * Math.abs(h - (all[i - 1] ?? 0))) / TIGHT)), gap = (BEND1 - BEND0 - len.reduce((a, b) => a + b, 0)) / l.length; let s = BEND0; return all.map((h, i) => { const b = [s, len[i], all[i - 1] ?? 0, h] as const; s += len[i] + gap; return b; }); };
const BENDS = Object.fromEntries(Object.entries(TURNS).map(([k, l]) => [k, bendsOf(l)])) as Partial<Record<RoadId, ReturnType<typeof bendsOf>>>;
/** True on the six winding roads, whose land is shaped by distance to the nearest bit of road (see `terrain`). */
export let winding = false;
/** Direction every 25 cm of the chosen winding road: it is asked for hundreds of thousands of times while a world is built. */
const TURNED = new Float64Array((LENGTH + 300) * 4);
function turnsOf(r: RoadId) { const l = BENDS[r]!; for (let i = 0; i < TURNED.length; i++) { const s = S0 + i / 4; let h = 0; for (const [a, n, from, to] of l) { if (s < a) break; h = s >= a + n ? to : lerp(from, to, smooth(a, a + n, s)); } TURNED[i] = h; } }
const headingAt = (s: number) => {
  if (winding) { const f = clamp((s - S0) * 4, 0, TURNED.length - 1.001), i = Math.floor(f); return TURNED[i] + (TURNED[i + 1] - TURNED[i]) * (f - i); }
  if (road === 'mesa') return smooth(40, 220, s) * (1 - smooth(2130, 2290, s)) * (0.44 * Math.sin(s / 215 + 0.6) + 0.25 * Math.sin(s / 78 + 1));
  if (road === 'riyadh') return smooth(40, 220, s) * (1 - smooth(2130, 2290, s)) * (0.48 * Math.sin(s / 190 + 2) + 0.24 * Math.sin(s / 84));
  if (road === 'marine') return smooth(40, 220, s) * (1 - smooth(2140, 2290, s)) * (0.5 * Math.sin(s / 172 + 0.5) + 0.24 * Math.sin(s / 79 + 1.3)) - 0.95 * smooth(2430, 2600, s);
  if (road === 'coast') return smooth(40, 220, s) * (1 - smooth(2150, 2290, s)) * (0.6 * Math.sin(s / 163 + 0.4) + 0.34 * Math.sin(s / 77 + 2.2)) - 0.95 * smooth(2430, 2600, s);
  const w = smooth(40, 240, s) * (1 - smooth(CALM0, CALM1, s));
  return w * (0.62 * Math.sin(s / 150) + 0.3 * Math.sin(s / 71 + 1.3));
};
/** Marine Drive runs level, a few metres above the tide. The Reju Khal creek passes under it between CREEK0 and CREEK1. */
export const SHORE = 6, CREEK0 = 1190, CREEK1 = 1262;
export const creek = (s: number) => smooth(CREEK0 - 16, CREEK0 + 4, s) * (1 - smooth(CREEK1 - 4, CREEK1 + 16, s));
/** 0..1 how close the hills come: 1 is a slope that starts right beside the road, 0 open fields with the hills behind them. */
/** The one stretch, just past the bridge, where fishing boats stand in rows on both verges; the hills keep back there. */
export const BOATS0 = 1296, BOATS1 = 1416;
const keptBack = (s: number, a: number, b: number) => 1 - smooth(a - 26, a - 8, s) * (1 - smooth(b + 4, b + 24, s));
export const cliff = (s: number) => Math.max(keptBack(s, BOATS0, BOATS1) * smooth(0.4, 0.58, noise2(s * 0.0062 + 2.3, 7.7)) * (1 - smooth(CREEK0 - 110, CREEK0 - 40, s) * (1 - smooth(CREEK1 + 40, CREEK1 + 110, s))) * smooth(60, 190, s) * (1 - smooth(2230, 2290, s)), smooth(2400, 2450, s));
/** The hill without its rollers. */
const trend = (s: number) => { const k = clamp(s / 2230); return lerp(76, 15, k * k * (3 - 2 * k) * 0.5 + k * 0.5); };
const elevAt = (s: number) => {
  if (winding) return trend(s) + smooth(60, 200, s) * (1 - smooth(2060, 2230, s)) * (1.5 * Math.sin(s / 71) + 0.4 * Math.sin(s / 31));
  if (road === 'marine') return SHORE + smooth(60, 200, s) * (1 - smooth(2100, 2260, s)) * (0.7 * Math.sin(s / 86) + 0.25 * Math.sin(s / 39)) + 1.1 * creek(s);
  if (road === 'mesa' || road === 'riyadh') return trend(s) + smooth(60, 200, s) * (1 - (road === 'mesa' ? smooth(2100, 2260, s) : smooth(GATE - 260, GATE - 20, s))) * (1.9 * Math.sin(s / 74) + 0.5 * Math.sin(s / 33));
  if (road === 'coast') { const k = clamp(s / 2230); return lerp(76, 15, k * k * (3 - 2 * k) * 0.5 + k * 0.5) + smooth(60, 200, s) * (1 - smooth(2100, 2260, s)) * (1.9 * Math.sin(s / 82) + 0.6 * Math.sin(s / 37)); }
  const w = smooth(60, 200, s) * (1 - smooth(CALM0, HILL, s));
  const k = clamp(s / HILL);
  return lerp(79, 19, k * k * (3 - 2 * k) * 0.55 + k * 0.45) + w * 1.7 * Math.sin(s / 88) + 2.2 * Math.sin(Math.PI * clamp((s - BRIDGE0) / (BRIDGE1 - BRIDGE0)));
};
const X = new Float64Array(N + 1), Z = new Float64Array(N + 1);
function trace() {
  let x = 0, z = 0;
  for (let s = 0; s > S0; s -= DS) z += DS;
  for (let i = 0; i <= N; i++) { X[i] = x; Z[i] = z; const h = headingAt(S0 + (i + 0.5) * DS); x += Math.sin(h) * DS; z -= Math.cos(h) * DS; }
}
trace();
/** Everything in this module describes the chosen road from here on. Call it before building a race. */
export function setRoad(r: RoadId) { if (r === road) return; road = r; winding = (WINDING_ROADS as readonly string[]).includes(r); if (winding) turnsOf(r); trace(); if (winding) level(); }
/** Height of the country by world z for the winding roads: where bends double back it takes the lowest stretch, then it is smoothed. */
const PB = 8, plainY: number[] = []; let plainZ = 0;
function level() {
  plainZ = -Infinity; let end = Infinity; for (let i = 0; i <= N; i++) { plainZ = Math.max(plainZ, Z[i]); end = Math.min(end, Z[i]); } const n = Math.ceil((plainZ - end) / PB) + 1; let y = new Array<number>(n).fill(Infinity);
  for (let i = 0; i <= N; i++) { const k = Math.round((plainZ - Z[i]) / PB); y[k] = Math.min(y[k], trend(S0 + i * DS)); } for (let i = 1; i < n; i++) if (y[i] === Infinity) y[i] = y[i - 1];
  for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1]); for (let p = 0; p < 3; p++) y = y.map((_, i) => { let a = 0; for (let j = -7; j <= 7; j++) a += y[clamp(i + j, 0, n - 1)]; return a / 15; }); plainY.length = 0; for (const v of y) plainY.push(v - 7);
}
/** Height of the open country at world z, for the desert roads: it falls with the hill, a little below the road. */
export function plain(z: number) { if (road === 'marine') return SHORE - 3; if (winding) { const f = clamp((plainZ - z) / PB, 0, plainY.length - 1.001), i = Math.floor(f); return lerp(plainY[i], plainY[i + 1], f - i); } let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (Z[m] > z) a = m; else b = m; } const s = S0 + a * DS + (Z[a] - z > 0 ? Math.min(DS, Z[a] - z) : 0); return trend(s) - (road === 'riyadh' ? lerp(4.5, 2.2, smooth(GATE - 200, GATE + 60, s)) : 4.5); }
export interface P3 { x: number; y: number; z: number }
export const heading = headingAt;
export const slope = (s: number) => (elevAt(s + 1) - elevAt(s - 1)) / 2;
/** What pulls a rider along. Marine Drive is level, so the wind from behind stands in for the hill and times compare with the other roads. */
export const pull = (s: number) => (road === 'marine' ? slope(s) + (trend(s + 1) - trend(s - 1)) / 2 : slope(s));
export const curvature = (s: number) => (headingAt(s + 2) - headingAt(s - 2)) / 4;
export const roadY = elevAt;
export function centre(s: number) {
  const f = clamp((s - S0) / DS, 0, N - 0.001), i = Math.floor(f), k = f - i;
  return { x: lerp(X[i], X[i + 1], k), z: lerp(Z[i], Z[i + 1], k) };
}
/** Superelevation: bends tilt gently toward the inside. */
export const bank = (s: number) => (winding ? clamp(curvature(s) * -4.4, -0.075, 0.075) : clamp(curvature(s) * -4.2, -0.05, 0.05));
export function place<T extends P3>(s: number, t: number, h: number, out: T): T {
  const c = centre(s), a = headingAt(s);
  out.x = c.x + Math.cos(a) * t; out.z = c.z + Math.sin(a) * t; out.y = elevAt(s) + h + bank(s) * clamp(t, -12, 12);
  return out;
}
/** where the distant landmark bridge leaves the near shore */
export const HEAD = { x: 330, z: -1010 };
export type Zone = 'city' | 'forest' | 'town' | 'bridge';
export const zoneAt = (s: number): Zone => (road === 'riyadh' ? (s < GATE ? 'forest' : 'city') : road !== 'hill' ? 'forest' : s < CITY ? 'city' : s < TOWN0 ? 'forest' : s < TOWN1 ? 'town' : s < BRIDGE0 - 10 ? 'forest' : s < BRIDGE1 + 10 ? 'bridge' : 'town');
/** Stretches of the coast road with a guard rail on the seaward side: the outsides of right-to-left bends. */
export const railed = (s: number) => road === 'hill' || (road === 'marine' && s > CREEK0 - 8 && s < CREEK1 + 8) || (road === 'coast' && s > 90 && s < 2140 && curvature(s) < -0.0026);
/** How far from the centre line a rider can go. */
export const reach = (s: number, side: number) => (zoneAt(s) === 'bridge' ? 7.1 : hasWalk(s) ? WALK - 0.25 : road !== 'hill' ? ((side > 0 || road === 'marine') && railed(s) ? 8.15 : 10.3) : side > 0 ? 8.15 : 11);
/** 0..1 how built-up the surroundings are (smooth, for terrain). */
export const urban = (s: number) => Math.max(1 - smooth(CITY - 10, CITY + 80, s), smooth(TOWN0 - 60, TOWN0 + 30, s) * (1 - smooth(TOWN1 - 30, TOWN1 + 50, s)), smooth(BRIDGE1, BRIDGE1 + 60, s));
export const hasWalk = (s: number) => { const z = zoneAt(s); return z === 'city' || z === 'town'; };

/** Terrain height relative to the road centre, for |t| beyond the paved width. */
/** How hilly the country beside each winding road is: [height of the mounds, their size, extra rise on the left]. */
const HILLS: Partial<Record<RoadId, [number, number, number]>> = { snow: [17, 0.014, 5], blossom: [7, 0.012, 2], japan: [12, 0.013, 5], korea: [13, 0.012, 4], china: [12, 0.013, 3], jungle: [15, 0.017, 3] };
/** Height of the land at a point of the world on a winding road. The same everywhere, whichever stretch asks, so two arms of a bend meet without a seam. */
export function country(x: number, z: number, n = nearest(x, z)) {
  const a = n.d, [tall, size, left] = HILLS[road]!, y = elevAt(n.s), g = plain(z), lump = Math.max(0, fbm(x * size + 11, z * size + 71, 3) - 0.36);
  const near = y + bank(n.s) * clamp(n.t, -12, 12) * (1 - smooth(10.5, 22, a)) + smooth(10.6, 30, a) * (lump * tall * 0.7 + (n.t < 0 ? left * 0.3 : 0)), far = g + 1.2 + lump * tall * 1.6;
  return Math.max(lerp(near, far, smooth(26, 96, a)), g + 0.45);
}
export function terrain(s: number, t: number, x: number, z: number) {
  if (winding) { const n = nearest(x, z), y = country(x, z, n) - elevAt(s); return n.d < 10.4 && Math.abs(n.s - s) > 25 ? Math.min(y, elevAt(n.s) - elevAt(s)) - 1.4 : y; } // under the other arm of a bend the land ducks below its paving
  if (road === 'mesa' || road === 'riyadh') {
    const a = Math.abs(t), y = elevAt(s), g = plain(z) - y, n = fbm(x * 0.013 + 4, z * 0.013 + 60, 3) - 0.5, city = road === 'riyadh' ? smooth(GATE - 90, GATE - 10, s) : 0;
    const dune = road === 'riyadh' ? Math.pow(Math.max(0, fbm(x * 0.011 + 30, z * 0.017 + 70, 3) - 0.42), 1.2) * (t < 0 ? 62 : 34) : Math.max(0, n) * 16, wild = lerp(smooth(9.5, 26, a) * (n * 5 + dune), g + 0.6 + dune * (1 - smooth(74, 99, a)), smooth(26, 92, a));
    return Math.max(lerp(wild, lerp(0.12, g + 0.5, smooth(62, 99, a)), city), g + 0.35);
  }
  if (road === 'marine') { // hills or fields on the left, dunes, beach and tide line on the right, one creek across
    const a = Math.abs(t), y = elevAt(s), n = fbm(x * 0.021 + 4, z * 0.021 + 9, 3) - 0.5, w = creek(s); let h: number;
    if (t < 0) { const c = cliff(s), field = -1.5 * smooth(11, 17, a) + smooth(60, 104, a) * (17 + n * 34), hill = Math.pow(smooth(11.5, 30, a), 0.8) * (13 + n * 15) + smooth(26, 90, a) * (23 + n * 30); h = lerp(field, hill, c); }
    else h = -(y + 0.4) * clamp((a - 11) / 62) - 4 * smooth(73, 118, a) + n * 0.6 * smooth(13, 22, a) * (1 - smooth(40, 60, a)); // one even slope, so that the whole beach shows from the road
    return lerp(h, -(y + 1.6), w * smooth(9.4, 12.5, a));
  }
  if (road === 'coast') { // mounds inland that dip now and then to let the bay through, a grassy shelf and then the shore on the other side
    const a = Math.abs(t), y = elevAt(s), n = fbm(x * 0.016 + 4, z * 0.016, 3) - 0.5, open = smooth(0.4, 0.66, noise2(s * 0.0075 + 3.7, 1.9));
    if (t < 0) return smooth(9.5, 34, a) * lerp(5.5, -1.5, open) + smooth(24, 105, a) * lerp(34, -(y + 6), open) + n * 13 * smooth(12, 46, a);
    return smooth(9.5, 12, a) * 0.3 - Math.pow(clamp((a - 12.5) / 84), 0.82) * (y + 5) + n * 7 * smooth(14, 40, a) * (1 - smooth(70, 96, a));
  }
  const u = urban(s), y = elevAt(s), a = Math.abs(t), n = fbm(x * 0.018, z * 0.018, 4) - 0.5;
  let h: number;
  if (t < 0) {
    const wild = smooth(10, 26, a) * 4.5 + smooth(20, 170, a) * 46;
    const town = smooth(34, 170, a) * 42;
    h = lerp(wild, town, u) + n * lerp(9, 3, u) * smooth(11, 40, a);
  } else {
    const wild = -smooth(12, 60, a) * 13 - smooth(30, 210, a) * (y + 9);
    const town = -smooth(38, 220, a) * (y + 9);
    h = lerp(wild, town, u) + n * lerp(7, 2, u) * smooth(11, 40, a);
  }
  if (t > 0 && s > 380 && s < 960) h -= 5 * smooth(9.5, 26, a) * (1 - u); // the seaward verge drops away so the view opens
  h += (noise2(x * 0.35, z * 0.35) - 0.5) * 0.35 * smooth(11, 14, a);
  h += 30 * Math.exp(-((x - HEAD.x) ** 2 + (z - HEAD.z) ** 2) / 9000); // headland that carries the far bridge
  // gorge under the bridge
  const g = smooth(BRIDGE0 - 42, BRIDGE0 + 34, s) * (1 - smooth(BRIDGE1 - 34, BRIDGE1 + 42, s));
  return lerp(h, -(y + 11), g);
}
/** Nearest s for a world point (coarse search, used only while generating the world). */
export function nearest(x: number, z: number) {
  let bi = 0, bd = 1e18;
  for (let i = 0; i <= N; i += 6) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const lo = Math.max(0, bi - 6), hi = Math.min(N, bi + 6);
  for (let i = lo; i <= hi; i++) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const s = S0 + bi * DS, a = headingAt(s), dx = x - X[bi], dz = z - Z[bi];
  return { s, t: Math.sign(dx * Math.cos(a) + dz * Math.sin(a) || 1) * Math.sqrt(bd), d: Math.sqrt(bd) };
}
