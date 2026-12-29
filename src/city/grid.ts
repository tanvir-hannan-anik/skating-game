import { clamp, noise2, rng } from '../core/noise';
import { jac } from './warp';
/** How wide a metre across a street really is once the plan is bent. */
export const across = (axis: 'x' | 'z', x: number, z: number) => { const [a, b, c, d] = jac(x, z), det = a * d - b * c; return axis === 'z' ? det / Math.hypot(b, d) : det / Math.hypot(a, c); };
/** The endless city as a pure function: the same cell always gives the same streets, whatever order they are visited in. No graphics here. */
export const P = 84, /** half a road */ R = 7, /** building line */ E = 11.5, KERB = 0.15, INNER = P - 2 * E;
export type CellKind = 'towers' | 'plaza' | 'parking' | 'canal' | 'home';
export interface Building { x: number; z: number; w: number; d: number; h: number; style: number; seed: number; /** narrower tower on top */ up?: { w: number; d: number; h: number } }
export type PropKind = 'lamp' | 'signal' | 'tree' | 'hydrant' | 'bin' | 'bench' | 'news' | 'phone' | 'bollard' | 'cone' | 'barrier' | 'dumpster' | 'planter' | 'fountain' | 'rail' | 'awn0' | 'awn1' | 'awn2' | 'stall' | 'string' | 'cafe' | 'cont0' | 'cont1' | 'cont2' | 'shelter' | 'sconce';
/** Every quarter has its own streets: what is built, planted, sold and left lying about. */
export type Theme = 'downtown' | 'oldtown' | 'market' | 'industrial' | 'garden';
export interface Prop { k: PropKind; x: number; z: number; ry: number; s: number }
export interface Solid { x0: number; x1: number; z0: number; z1: number; /** absolute height of its top */ h: number; /** walls kill, ledges can be ridden on, soft things only slow you down, cars are tested by their real outline elsewhere */ t: 'wall' | 'ledge' | 'post' | 'soft' | 'car'; prop?: number }
export interface Ramp { x: number; z: number; /** quarter turns */ dir: number; w: number; l: number; h: number }
export interface Rail { x0: number; z0: number; x1: number; z1: number; y: number }
/** graffiti: a picture lying on a wall */
export interface Art { x: number; y: number; z: number; ry: number; w: number; h: number; n: number }
export interface Board { x: number; y: number; z: number; ry: number; w: number; h: number; n: number; kind: 'screen' | 'sign' }
export interface Parked { x: number; z: number; ry: number; kind: number; color: number }
export interface Cell { i: number; j: number; kind: CellKind; theme: Theme; b: Building[]; props: Prop[]; solids: Solid[]; ramps: Ramp[]; rails: Rail[]; ledges: { x: number; z: number; w: number; d: number; h: number }[]; art: Art[]; boards: Board[]; parked: Parked[]; coins: { x: number; z: number; h: number }[] }
const mod = (a: number, n: number) => ((a % n) + n) % n;
export const seedOf = (i: number, j: number, salt = 0) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(salt + 11, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
/** North-south avenues that carry the elevated railway. */
export const isMetro = (line: number) => mod(line, 4) === 0;
export const PIER = 28;
export const isCanal = (j: number) => mod(j, 6) === 3;
export function kindOf(i: number, j: number): CellKind {
  if (i === 0 && j === 0) return 'home'; if (isCanal(j)) return 'canal'; const r = (seedOf(i, j, 1) % 1000) / 1000; return r < 0.13 ? 'plaza' : r < 0.19 ? 'parking' : 'towers';
}
/** Distance of the driving lane from the middle of the road. */
export const laneOf = (axis: 'x' | 'z', line: number) => (axis === 'z' && isMetro(line) ? 4.2 : 3);
export function themeOf(i: number, j: number): Theme { if (i === 0 && j === 0) return 'industrial'; const n = noise2(i * 0.42 + 11.3, j * 0.42 + 3.7) + ((seedOf(i, j, 5) % 100) / 100 - 0.5) * 0.16; return n < 0.33 ? 'garden' : n < 0.45 ? 'oldtown' : n < 0.57 ? 'market' : n < 0.73 ? 'downtown' : 'industrial'; }
export const cellAt = (x: number, z: number): [number, number] => [Math.floor(x / P), Math.floor(z / P)];
export const STYLES = 6, ARTS = 16, ADS = 16;

const FACE = [{ dx: 0, dz: -1, ry: Math.PI }, { dx: 1, dz: 0, ry: Math.PI / 2 }, { dx: 0, dz: 1, ry: 0 }, { dx: -1, dz: 0, ry: -Math.PI / 2 }];
function make(i: number, j: number): Cell {
  const kind = kindOf(i, j), theme = themeOf(i, j), r = rng(seedOf(i, j)), X = i * P, Z = j * P, c: Cell = { i, j, kind, theme, b: [], props: [], solids: [], ramps: [], rails: [], ledges: [], art: [], boards: [], parked: [], coins: [] };
  const prop = (k: PropKind, x: number, z: number, ry = 0, s = 1) => { const q: Prop = { k, x: X + x, z: Z + z, ry, s }; c.props.push(q); return c.props.length - 1; };
  const post = (k: PropKind, x: number, z: number, rad: number, h: number, ry = 0, s = 1, t: Solid['t'] = 'post') => { const n = prop(k, x, z, ry, s); c.solids.push({ x0: X + x - rad, x1: X + x + rad, z0: Z + z - rad, z1: Z + z + rad, h: KERB + h, t, prop: n }); };
  const rect = (k: PropKind, x: number, z: number, hx: number, hz: number, h: number, ry: number, t: Solid['t'] = 'post') => { const n = prop(k, x, z, ry); c.solids.push({ x0: X + x - hx, x1: X + x + hx, z0: Z + z - hz, z1: Z + z + hz, h: KERB + h, t, prop: n }); };
  const wall = (x: number, z: number, w: number, d: number, h: number) => c.solids.push({ x0: X + x - w / 2, x1: X + x + w / 2, z0: Z + z - d / 2, z1: Z + z + d / 2, h, t: 'wall' });
  const park = (x: number, z: number, w: number, d: number) => c.solids.push({ x0: X + x - w / 2, x1: X + x + w / 2, z0: Z + z - d / 2, z1: Z + z + d / 2, h: 1.42, t: 'car' });
  const ledge = (x: number, z: number, w: number, d: number, h: number) => { const y = KERB + h; c.ledges.push({ x: X + x, z: Z + z, w, d, h }); c.solids.push({ x0: X + x - w / 2, x1: X + x + w / 2, z0: Z + z - d / 2, z1: Z + z + d / 2, h: y, t: 'ledge' }); if (w > d) for (const s of [-1, 1]) c.rails.push({ x0: X + x - w / 2, x1: X + x + w / 2, z0: Z + z + (s * d) / 2, z1: Z + z + (s * d) / 2, y }); else for (const s of [-1, 1]) c.rails.push({ x0: X + x + (s * w) / 2, x1: X + x + (s * w) / 2, z0: Z + z - d / 2, z1: Z + z + d / 2, y }); };
  const rail = (x: number, z: number, len: number, along: 'x' | 'z') => { const y = KERB + 0.42; prop('rail', x, z, along === 'x' ? Math.PI / 2 : 0, len); c.rails.push(along === 'x' ? { x0: X + x - len / 2, x1: X + x + len / 2, z0: Z + z, z1: Z + z, y } : { x0: X + x, x1: X + x, z0: Z + z - len / 2, z1: Z + z + len / 2, y }); };
  const art = (x: number, y: number, z: number, ry: number, w: number, h: number, n = Math.floor(r() * ARTS)) => c.art.push({ x: X + x, y, z: Z + z, ry, w, h, n });

  const STYLE: Record<Theme, number[]> = { downtown: [0, 2, 3, 5, 0], oldtown: [1, 4, 1, 3], market: [1, 4, 3, 2], industrial: [1, 5, 2, 1], garden: [4, 3, 4, 1] };
  const tower = (x: number, z: number, w: number, d: number, tall: number) => {
    const b: Building = { x: X + x, z: Z + z, w, d, h: tall, style: STYLE[theme][Math.floor(r() * STYLE[theme].length)], seed: r() * 1000 }; if (tall > 46 && r() < 0.62) { const k = 0.5 + r() * 0.28; b.h = Math.min(tall * 0.42, 34); b.up = { w: w * k, d: d * k, h: tall }; }
    b.h = Math.round(b.h / 3.6) * 3.6 + 5; if (b.up) b.up.h = Math.round(b.up.h / 3.6) * 3.6 + 5; c.b.push(b); wall(x, z, w, d, 500); return b;
  };
  /** `shut` lists faces that touch the house next door */ const dress = (b: Building, x: number, z: number, shut: number[] = []) => { // signs and screens on the faces that look at a street
    for (let f = 0; f < 4; f++) {
      if (shut.includes(f)) continue; const q = FACE[f], half = (q.dx ? b.w : b.d) / 2, wide = q.dx ? b.d : b.w, fx = x + q.dx * half, fz = z + q.dz * half, open = q.dx ? fx < E + 1 || fx > P - E - 1 : fz < E + 1 || fz > P - E - 1;
      if (!open) { for (let a = -wide / 2 + 4.5; a < wide / 2 - 3.5; a += 7.5 + r() * 5) if (r() < 0.8) { const w = 4.6 + r() * 2.6; art(fx + q.dx * 0.06 + (q.dx ? 0 : a), KERB + 0.35 + w * 0.28, fz + q.dz * 0.06 + (q.dx ? a : 0), q.ry, w, w * 0.56); } if (r() < 0.8) prop('sconce', fx + q.dx * 0.12 + (q.dx ? 0 : (r() - 0.5) * wide * 0.5), fz + q.dz * 0.12 + (q.dx ? (r() - 0.5) * wide * 0.5 : 0), q.ry); if (wide > 11 && r() < 0.3) { const a = (r() - 0.5) * (wide - 6); rect('dumpster', fx + q.dx * 0.75 + (q.dx ? 0 : a), fz + q.dz * 0.75 + (q.dx ? a : 0), q.dx ? 0.62 : 0.97, q.dx ? 0.97 : 0.62, 1.3, q.dx ? Math.PI / 2 : 0, 'wall'); } continue; }
      const lively = { downtown: 0.72, market: 0.95, oldtown: 0.5, industrial: 0.3, garden: 0.18 }[theme], bays = Math.max(1, Math.floor(wide / 5.4)), bay = wide / bays, cover = { downtown: 0.12, market: 0.75, oldtown: 0.5, industrial: 0.05, garden: 0.3 }[theme], colour = Math.floor(r() * 3); for (let k = 0; k < bays; k++) if (r() < cover) { const u = (k + 0.5) * bay - wide / 2; prop(`awn${(colour + (r() < 0.3 ? 1 : 0)) % 3}` as PropKind, fx + (q.dx ? 0 : u), fz + (q.dx ? u : 0), q.ry, Math.min(1.12, bay / 5.2)); }
      const roll = r(); if (roll < lively && b.h > 15) { const w = 8 + r() * Math.min(9, wide * 0.4), h = w * (r() < 0.5 ? 0.56 : 1.25), y = 9 + h / 2 + r() * Math.max(0, Math.min(b.h - 14 - h, 14)); if (y + h / 2 < b.h - 1) c.boards.push({ x: X + fx + q.dx * 0.55, y, z: Z + fz + q.dz * 0.55, ry: q.ry, w, h, n: Math.floor(r() * ADS), kind: 'screen' }); }
      for (let a = -wide / 2 + 3; a < wide / 2 - 2; a += 9 + r() * 8) if (r() < lively) c.boards.push({ x: X + fx + q.dx * 0.95 + (q.dx ? 0 : a), y: 7.4 + r() * 3.4, z: Z + fz + q.dz * 0.95 + (q.dx ? a : 0), ry: q.ry + Math.PI / 2, w: 1.45, h: 4.4, n: Math.floor(r() * ADS), kind: 'sign' });
      if (r() < (theme === 'industrial' ? 0.95 : theme === 'garden' ? 0.25 : 0.55)) { const w = 4.2 + r() * 1.5; art(fx + q.dx * 0.07 + (q.dx ? 0 : wide / 2 - 3.4), KERB + 0.4 + w * 0.27, fz + q.dz * 0.07 + (q.dx ? wide / 2 - 3.4 : 0), q.ry, w, w * 0.56); }
    }
  };
  if (kind === 'towers') {
    const core = clamp(noise2(i * 0.23 + 40, j * 0.23 + 7) * 1.5 - 0.25), m = P / 2, tall = () => ({ downtown: 32 + core * 62 + r() * r() * (60 + core * 90), oldtown: 13 + r() * 15, market: 10 + r() * 13, industrial: 9 + r() * 9, garden: 11 + r() * 16 })[theme];
    if (theme === 'downtown' && r() < 0.26) { const b = tower(m, m, INNER, INNER, 20); b.up = { w: 34, d: 34, h: Math.round((90 + r() * 90) / 3.6) * 3.6 + 5 }; b.style = 0; dress(b, m, m); }
    else { // Cut the block like an old town grew: again and again, never in the middle, with a lane or a shared wall at each cut. The lanes meet at odd corners, so the ways through twist.
      interface Lot { x0: number; x1: number; z0: number; z1: number; shut: number[] } const small = { downtown: 17, oldtown: 11, market: 11, industrial: 20, garden: 13 }[theme], lots: Lot[] = [];
      const cut = (l: Lot, deep: number) => { const w = l.x1 - l.x0, d = l.z1 - l.z0, wide = Math.max(w, d); if (deep > 3 || wide < small * 2 + 5 || (deep > 1 && r() < 0.18)) { lots.push(l); return; } const vert = w > d * 1.1 || (w > d * 0.9 && r() < 0.5), len = vert ? w : d, lane = deep === 0 || r() < 0.62 ? 4.4 + r() * 1.7 : 0, lo = small / len, at = clamp(0.28 + r() * 0.44, lo, 1 - lo) * (len - lane), a: Lot = { ...l, shut: [...l.shut] }, b: Lot = { ...l, shut: [...l.shut] }; if (vert) { a.x1 = l.x0 + at; b.x0 = a.x1 + lane; if (!lane) { a.shut.push(1); b.shut.push(3); } a.shut = a.shut.filter((k) => k !== 1 || !lane); b.shut = b.shut.filter((k) => k !== 3 || !lane); } else { a.z1 = l.z0 + at; b.z0 = a.z1 + lane; if (!lane) { a.shut.push(2); b.shut.push(0); } a.shut = a.shut.filter((k) => k !== 2 || !lane); b.shut = b.shut.filter((k) => k !== 0 || !lane); } cut(a, deep + 1); cut(b, deep + 1); };
      cut({ x0: E, x1: P - E, z0: E, z1: P - E, shut: [] }, 0); for (const l of lots) { const w = l.x1 - l.x0, d = l.z1 - l.z0, x = (l.x0 + l.x1) / 2, z = (l.z0 + l.z1) / 2; dress(tower(x, z, w, d, tall()), x, z, l.shut); }
    }
  }
  if (kind === 'plaza') {
    const m = P / 2; post('fountain', m, m, 4.6, 0.75, 0, 1, 'wall'); for (const a of [-1, 1]) for (const e of [-1, 1]) { ledge(m + a * 17, m + e * 9, 1.2, 9, 0.42); post('tree', m + a * 24, m + e * 24, 0.35, 6, r() * 6, 0.62 + r() * 0.2); post('tree', m + a * 11, m + e * 25, 0.35, 6, r() * 6, 0.55 + r() * 0.2); }
    c.ramps.push({ x: X + m - 9, z: Z + m + 17, dir: 1, w: 3.2, l: 2.6, h: 0.72 }, { x: X + m + 9, z: Z + m - 17, dir: 3, w: 3.2, l: 2.6, h: 0.72 }); rail(m, m + 17, 7, 'x'); rail(m, m - 17, 7, 'x'); ledge(m - 25, m, 6, 6, 0.24); ledge(m + 25, m, 6, 6, 0.24);
    for (let k = 0; k < 4; k++) post('bench', m + [-10, 10, 10, -10][k], m + [-8, -8, 8, 8][k], 0.7, 0.5, k * 1.57, 1);
  }
  const slab = (x: number, z: number, w: number, d: number, h: number) => { wall(x, z, w, d, h + KERB); c.ledges.push({ x: X + x, z: Z + z, w, d, h }); };
  if (kind === 'parking') { const m = P / 2; for (const e of [-1, 0, 1]) for (let a = 0; a < 8; a++) if (theme === 'industrial') { if (a % 1 || a > 6 || r() < 0.34) continue; rect(`cont${Math.floor(r() * 3)}` as PropKind, E + 6 + a * 8.1, m + e * 17, 1.25, 3.05, 2.6, 0, 'wall'); } else if (r() < 0.55) { const x = E + 7 + a * 6.6, z = m + e * 17; c.parked.push({ x: X + x, z: Z + z, ry: r() < 0.5 ? 0 : Math.PI, kind: Math.floor(r() * 5), color: Math.floor(r() * 1e6) }); park(x, z, 1.9, 4.6); } slab(m, P - E - 0.3, INNER, 0.6, 3.4); for (let a = 0; a < 7; a++) art(E + 5 + a * 8.4, 1.85, P - E - 0.66, Math.PI, 6.6, 3); ledge(m, E + 3, 14, 0.9, 0.42); }
  if (kind === 'canal') { for (const z of [E, P - E]) c.solids.push({ x0: X + E, x1: X + P - E, z0: Z + z - 0.15, z1: Z + z + 0.15, h: 1.2 + KERB, t: 'wall' }); for (const x of [E, P - E]) c.solids.push({ x0: X + x - 0.15, x1: X + x + 0.15, z0: Z + E, z1: Z + P - E, h: 1.2 + KERB, t: 'wall' }); for (let a = 0; a < 6; a++) for (const s of [0, 1]) if (r() < 0.75) art(E + 6 + a * 9.8, -1.35, s ? P - E - 0.06 : E + 0.06, s ? Math.PI : 0, 6.4, 2.2); }
  if (kind === 'home') { // the spot under the railway where the crew meets: painted wall, low wall to sit on, open floor
    wall(P - E - 13, P / 2, 26, INNER, 500); c.b.push({ x: X + P - E - 13, z: Z + P / 2, w: 26, d: INNER, h: 27, style: 1, seed: 7 }); for (let a = 0; a < 7; a++) art(P - E - 26.07, 2.1, E + 5 + a * 8.5, -Math.PI / 2, 7.6, 3.7, a * 2 + 1);
    slab(E + 17, E + 1.2, 32, 0.8, 3.6); for (let a = 0; a < 4; a++) art(E + 5 + a * 8, 1.95, E + 1.67, 0, 7, 3.1, a * 3); ledge(E + 14, P - E - 14, 14, 0.9, 0.5); ledge(E + 26, P / 2 + 2, 1, 12, 0.42); rail(E + 12, P / 2 + 12, 6, 'x'); post('tree', E + 3, E + 6, 0.35, 6, 1, 0.7); post('tree', E + 30, P - E - 5, 0.35, 6, 2, 0.75); post('dumpster', E + 31, E + 4, 0.95, 1.3, 0, 1, 'wall'); post('bin', E + 22, P - E - 13, 0.35, 0.95);
    c.ramps.push({ x: X + E + 12, z: Z + P / 2 - 8, dir: 2, w: 3.2, l: 2.6, h: 0.72 });
  }

  // --- street furniture, the same rhythm on all four sides so the lamp light in the shader always finds its post
  for (let f = 0; f < 4; f++) {
    const at = (a: number, lat: number): [number, number] => (f === 0 ? [a, lat] : f === 1 ? [P - lat, a] : f === 2 ? [a, P - lat] : [lat, a]), ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][f];
    for (const a of [14, 42, 70]) post('lamp', ...at(a, 7.8), 0.13, 8, ry);
    const tree = { downtown: 0.22, oldtown: 0.2, market: 0.1, industrial: 0.04, garden: 0.66 }[theme]; for (const a of [21, 28, 35, 49, 56, 63]) {
      if (kind === 'home' && f === 3) continue; const q = r(), v = r(), along = f % 2 === 1; if (q < tree) { post('tree', ...at(a, 8.2), 0.22, 5, r() * 6, 0.42 + r() * (theme === 'garden' ? 0.26 : 0.16)); continue; } if (kind === 'canal' && v < 0.5) { post('bench', ...at(a, 8.1), 0.5, 0.5, ry); continue; }
      const put = (k: PropKind, lat: number, l: number, w: number, h: number) => rect(k, ...at(a, lat), along ? w : l, along ? l : w, h, ry); if (theme === 'market' && v < 0.62) put('stall', 8.75, 1.15, 0.65, 2.2); else if (theme === 'oldtown' && v < 0.4) put('cafe', 8.7, 0.8, 0.7, 1.1); else if (theme === 'garden' && v < 0.45) put('planter', 8.3, 0.9, 0.4, 0.9); else if (theme === 'downtown' && v < 0.16 && a % 28 === 0) put('shelter', 8.6, 1.6, 0.7, 2.5); else if (v < 0.52) post('hydrant', ...at(a, 7.8), 0.2, 0.72, ry); else if (v < 0.62) post('bin', ...at(a, 7.9), 0.32, 0.95, ry); else if (v < 0.7) post('news', ...at(a, 7.9), 0.34, 1.1, ry); else if (v < 0.74) post('phone', ...at(a, 8.1), 0.48, 2.3, ry); else if (v < 0.82) post('bench', ...at(a, 8.1), 0.5, 0.5, ry); }
  }
  for (const [x, z, ry] of [[8, 8, 0], [P - 8, 8, -Math.PI / 2], [P - 8, P - 8, Math.PI], [8, P - 8, Math.PI / 2]] as const) post('signal', x, z, 0.14, 5, ry);

  if ((theme === 'market' || theme === 'oldtown') && !(i === 0 && Math.abs(j) < 2)) for (const a of [14, 28, 42, 56, 70]) { if (!isMetro(i) && r() < 0.8) prop('string', 0, a, 0); if (r() < 0.8) prop('string', a, 0, Math.PI / 2); }
  // --- each cell owns the road on its west side (runs north-south) and on its north side (runs east-west)
  const metro = isMetro(i); if (metro) for (let a = PIER / 2; a < P; a += PIER) { wall(0, a, 1.1, 1.5, 6); for (const s of [-1, 1]) art(s * 0.56, 1.35, a, (s * Math.PI) / 2, 1.45, 1.9); }
  const kerbside = (vert: boolean) => { for (const s of [-1, 1]) for (let a = 17; a < P - 14; a += 6.4) { if (Math.abs(Math.min(a, P - a) - 27) < 5.2) continue; /* kept free: the police close streets here */ if (r() > { downtown: 0.34, oldtown: 0.6, market: 0.32, industrial: 0.5, garden: 0.66 }[theme]) continue; const lat = s * 5.95, x = vert ? lat : a, z = vert ? a : lat, ry = vert ? (s > 0 ? Math.PI : 0) : s > 0 ? Math.PI / 2 : -Math.PI / 2; if (across(vert ? 'z' : 'x', X + x, Z + z) < 0.84) continue; /* no parking where the street gets narrow */ c.parked.push({ x: X + x, z: Z + z, ry, kind: Math.floor(r() * 5), color: Math.floor(r() * 1e6) }); park(x, z, vert ? 1.85 : 4.6, vert ? 4.6 : 1.85); } };
  const quiet = i === 0 && Math.abs(j) < 2; if (!metro) kerbside(true); kerbside(false);
  if (!quiet && r() < (theme === 'industrial' ? 0.5 : 0.2)) { const vert = r() < 0.5 && !metro, s = r() < 0.5 ? 1 : -1, a0 = 30 + r() * 20, put = (k: PropKind, a: number, lat: number, rad: number, h: number, t: Solid['t']) => { const n = prop(k, vert ? lat : a, vert ? a : lat, vert ? 0 : Math.PI / 2); c.solids.push({ x0: X + (vert ? lat : a) - (vert ? rad : 0.25), x1: X + (vert ? lat : a) + (vert ? rad : 0.25), z0: Z + (vert ? a : lat) - (vert ? 0.25 : rad), z1: Z + (vert ? a : lat) + (vert ? 0.25 : rad), h, t, prop: n }); };
    c.parked = c.parked.filter((q) => { const hit = vert ? Math.abs(q.x - X - s * 5.95) < 1 && Math.abs(q.z - Z - a0 - 3) < 9 : Math.abs(q.z - Z - s * 5.95) < 1 && Math.abs(q.x - X - a0 - 3) < 9; return !hit; }); c.solids = c.solids.filter((q) => q.t !== 'car' || !(vert ? Math.abs((q.x0 + q.x1) / 2 - X - s * 5.95) < 1 && Math.abs((q.z0 + q.z1) / 2 - Z - a0 - 3) < 9 : Math.abs((q.z0 + q.z1) / 2 - Z - s * 5.95) < 1 && Math.abs((q.x0 + q.x1) / 2 - X - a0 - 3) < 9));
    put('barrier', a0, s * 5.7, 0.95, 0.95, 'wall'); put('barrier', a0 + 6, s * 5.7, 0.95, 0.95, 'wall'); for (let k = 0; k < 4; k++) put('cone', a0 + k * 2, s * 4.3, 0.2, 0.55, 'soft'); }
  // coins: short lines between the lanes, sometimes over a jump
  for (const vert of [true, false]) if (r() < 0.42 && !quiet) { const a0 = 20 + r() * 26, lat = vert && metro ? (r() < 0.5 ? 1 : -1) * 2 : (r() - 0.5) * 1.2; for (let k = 0; k < 5; k++) c.coins.push({ x: X + (vert ? lat : a0 + k * 2.4), z: Z + (vert ? a0 + k * 2.4 : lat), h: 0.7 }); }
  return c;
}
const store = new Map<string, Cell>();
export function cell(i: number, j: number): Cell { const k = `${i},${j}`; let c = store.get(k); if (!c) { if (store.size > 400) for (const old of store.keys()) { store.delete(old); if (store.size <= 300) break; } store.set(k, (c = make(i, j))); } return c; }
/** Visit the cells whose contents can touch a point; roads reach over cell edges by a few metres. */
export function near(x: number, z: number, f: (c: Cell) => void, reach = 10) { const i0 = Math.floor((x - reach) / P), i1 = Math.floor((x + reach) / P), j0 = Math.floor((z - reach) / P), j1 = Math.floor((z + reach) / P); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) f(cell(i, j)); }
/** true on tarmac, false on a pavement or plaza */
export const onRoad = (x: number, z: number) => { const a = mod(x + P / 2, P) - P / 2, b = mod(z + P / 2, P) - P / 2; return Math.abs(a) < R || Math.abs(b) < R; };
/** Height of whatever a rolling board stands on at this point, given how high it already is. */
export function floorAt(x: number, z: number, y: number): number {
  let h = onRoad(x, z) ? 0 : KERB; near(x, z, (c) => { for (const s of c.solids) if (s.t === 'ledge' && s.h <= y + 0.12 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) h = Math.max(h, s.h);
    for (const q of c.ramps) { const [u, v] = inRamp(q, x, z); if (Math.abs(u) < q.w / 2 && v > 0 && v < 1 && KERB + v * q.h <= y + 0.3) h = Math.max(h, KERB + v * q.h); } }); return h;
}
/** Ramp coordinates: sideways in metres, and 0..1 from the foot to the lip. dir 0 climbs toward +z, 1 toward +x, 2 toward -z, 3 toward -x. */
export function inRamp(q: Ramp, x: number, z: number): [number, number] { const dx = x - q.x, dz = z - q.z, d = q.dir, f = d === 0 ? dz : d === 1 ? dx : d === 2 ? -dz : -dx, s = d % 2 ? dz : dx; return [s, f / q.l + 0.5]; }
