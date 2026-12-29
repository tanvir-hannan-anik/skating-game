import { clamp, fbm, lerp, noise2, smooth } from '../core/noise';

/** The race route, described in track space: s = distance along the road, t = metres right of centre. */
export const ROAD_HALF = 7.5, WALK = 10.6, CURB = 0.15;
export const START = 30, BRIDGE0 = 1980, BRIDGE1 = 2400, FINISH = 2320, LENGTH = 2580;
export const CITY = 300, TOWN0 = 1020, TOWN1 = 1400;
/** Where the bends straighten out and the hill ends, just short of the bridge. */
const CALM0 = BRIDGE0 - 180, CALM1 = BRIDGE0 - 30, HILL = BRIDGE0 - 40;
export const LANES = [-5.5, -1.95, 1.95, 5.5];
const DS = 2, N = LENGTH / DS + 60, S0 = -60;

/** Two roads share one length, so scores and race times compare. `hill`: city, forest, town, steel bridge. `coast`: grassy headlands above the sea, drawn cel-shaded and light enough for any phone. */
export type { RoadId } from '../../shared/settings';
import type { RoadId } from '../../shared/settings';
export let road: RoadId = 'hill';
const headingAt = (s: number) => {
  if (road === 'coast') return smooth(40, 220, s) * (1 - smooth(2150, 2290, s)) * (0.6 * Math.sin(s / 163 + 0.4) + 0.34 * Math.sin(s / 77 + 2.2)) - 0.95 * smooth(2430, 2600, s);
  const w = smooth(40, 240, s) * (1 - smooth(CALM0, CALM1, s));
  return w * (0.62 * Math.sin(s / 150) + 0.3 * Math.sin(s / 71 + 1.3));
};
const elevAt = (s: number) => {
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
export function setRoad(r: RoadId) { if (r === road) return; road = r; trace(); }
export interface P3 { x: number; y: number; z: number }
export const heading = headingAt;
export const slope = (s: number) => (elevAt(s + 1) - elevAt(s - 1)) / 2;
export const curvature = (s: number) => (headingAt(s + 2) - headingAt(s - 2)) / 4;
export const roadY = elevAt;
export function centre(s: number) {
  const f = clamp((s - S0) / DS, 0, N - 0.001), i = Math.floor(f), k = f - i;
  return { x: lerp(X[i], X[i + 1], k), z: lerp(Z[i], Z[i + 1], k) };
}
/** Superelevation: bends tilt gently toward the inside. */
export const bank = (s: number) => clamp(curvature(s) * -4.2, -0.05, 0.05);
export function place<T extends P3>(s: number, t: number, h: number, out: T): T {
  const c = centre(s), a = headingAt(s);
  out.x = c.x + Math.cos(a) * t; out.z = c.z + Math.sin(a) * t; out.y = elevAt(s) + h + bank(s) * clamp(t, -12, 12);
  return out;
}
/** where the distant landmark bridge leaves the near shore */
export const HEAD = { x: 330, z: -1010 };
export type Zone = 'city' | 'forest' | 'town' | 'bridge';
export const zoneAt = (s: number): Zone => (road === 'coast' ? 'forest' : s < CITY ? 'city' : s < TOWN0 ? 'forest' : s < TOWN1 ? 'town' : s < BRIDGE0 - 10 ? 'forest' : s < BRIDGE1 + 10 ? 'bridge' : 'town');
/** Stretches of the coast road with a guard rail on the seaward side: the outsides of right-to-left bends. */
export const railed = (s: number) => road === 'hill' || (s > 90 && s < 2140 && curvature(s) < -0.0026);
/** How far from the centre line a rider can go. */
export const reach = (s: number, side: number) => (zoneAt(s) === 'bridge' ? 7.1 : hasWalk(s) ? WALK - 0.25 : road === 'coast' ? (side > 0 && railed(s) ? 8.15 : 10.3) : side > 0 ? 8.15 : 11);
/** 0..1 how built-up the surroundings are (smooth, for terrain). */
export const urban = (s: number) => Math.max(1 - smooth(CITY - 10, CITY + 80, s), smooth(TOWN0 - 60, TOWN0 + 30, s) * (1 - smooth(TOWN1 - 30, TOWN1 + 50, s)), smooth(BRIDGE1, BRIDGE1 + 60, s));
export const hasWalk = (s: number) => { const z = zoneAt(s); return z === 'city' || z === 'town'; };

/** Terrain height relative to the road centre, for |t| beyond the paved width. */
export function terrain(s: number, t: number, x: number, z: number) {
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
