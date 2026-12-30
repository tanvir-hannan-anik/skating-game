import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { patch, type Assets } from '../core/assets';
import { clamp, fbm, lerp, noise2, rng, smooth } from '../core/noise';
import type { Quality } from '../core/quality';
import { toon } from '../core/toon';
import type { Look } from '../core/weather';
import { tuftGeo, type Spot, type TreeKit } from '../world/trees';
import { C, CH, Cel, V, landAt, limb, puffs, seasonOf, tint, type Ball, type Base } from './cel';
import { onTrack, strip, type RaceScene } from './scenery';
import type { Obstacle, RaceSim } from './sim';
import * as K from './track';

/** Colours as they should look on screen; the grade is undone for them (core/display.ts). */
interface Paint extends Base { grass: string; crest: string; dirt: string; sand: string; rock: string; trees: string[]; bush: string[]; trunk: string; blade: [string, string]; sea: string; shallow: string }
const PAINT: Record<'clear' | 'autumn' | 'rain', Paint> = {
  clear: { grass: '#93bd3f', crest: '#abc94a', dirt: '#7b7a86', sand: '#e6d9a8', rock: '#8f8b98', road: '#6b6f82', trees: ['#4d9a35', '#3f8c35', '#5aa63a', '#48943f'], bush: ['#4f9c35', '#62ab3a', '#458f37'], trunk: '#6d3d30', blade: ['#4c8a30', '#b3d355'], sea: '#2377c4', shallow: '#4fc3d2', ridge: [['#3f9a7c', '#5fb3a4'], ['#4d97b8', '#7cbcd6'], ['#6ba9dc', '#a5d2ee']], lit: [1, 1, 0.97], dark: [0.3, 0.42, 0.56] },
  autumn: { grass: '#c9a545', crest: '#dcb954', dirt: '#86786f', sand: '#ecd3a0', rock: '#94847e', road: '#756e78', trees: ['#e2702a', '#ef9a34', '#d2502b', '#f0b53e'], bush: ['#d9822f', '#c9992f', '#a88a34'], trunk: '#5f3a30', blade: ['#a8792c', '#f0cf6a'], sea: '#3a78b4', shallow: '#74b9c0', ridge: [['#a8804e', '#c79d62'], ['#8f86a0', '#b7a3ac'], ['#b09fb8', '#dcbfae']], lit: [1, 0.96, 0.87], dark: [0.4, 0.38, 0.52] },
  rain: { grass: '#6f9a4c', crest: '#7fa857', dirt: '#6b7079', sand: '#b9b39a', rock: '#777c88', road: '#626978', trees: ['#3f7d42', '#377242', '#4a8a47', '#417b48'], bush: ['#437f42', '#528c46', '#3b7543'], trunk: '#52362f', blade: ['#3f7238', '#93b867'], sea: '#4a7791', shallow: '#6f9fae', ridge: [['#57806f', '#6d9282'], ['#6d8b99', '#839eab'], ['#869eac', '#9bb0bc']], lit: [0.94, 0.97, 1], dark: [0.55, 0.62, 0.72] },
};
/** Coastal pine with flat cloud pads, or a round broadleaf. */
export function tree(seed: number, pine: boolean, bark: T.Color, fine: number): TreeKit['variants'][0] {
  const r = rng(seed), H = pine ? 9.2 + r() * 2 : 6.6 + r() * 1.2, lx = (r() - 0.5) * 2, lz = (r() - 0.5) * 1.6, tr = (k: number) => V(lx * k * k + Math.sin(k * 5 + seed) * 0.28, H * k - 0.4, lz * k * k), near = new Batch(), far = new Batch(), balls: Ball[] = [];
  const trunk = [0, 0.3, 0.55, 0.8, pine ? 0.98 : 0.86].map(tr); limb(near, trunk, 0.36, 0.13, 8); limb(far, [trunk[0], trunk[2], trunk[4]], 0.36, 0.13, 5);
  if (pine) { const n = 7; for (let i = 0; i < n; i++) { const k = 0.4 + (0.6 * i) / (n - 1), a = i * 2.4 + r(), L = (1 - k) * 3.3 + (i === n - 1 ? 0 : 0.95), p = tr(k), e = p.clone().add(V(Math.cos(a) * L, 0.35, Math.sin(a) * L)); if (L) { limb(near, [p, p.clone().lerp(e, 0.55).add(V(0, -0.1, 0)), e], 0.11, 0.05, 5); limb(far, [p, e], 0.1, 0.05, 3); } const R = 1.05 + (1 - k) * 1.25; for (let j = 0; j < 3; j++) { const b = j * 2.1 + r(), s = j ? 0.68 : 1; balls.push({ c: e.clone().add(V(Math.cos(b) * R * 0.72 * +!!j, j ? -0.05 - r() * 0.2 : 0.25, Math.sin(b) * R * 0.72 * +!!j)), r: V(R * s * 1.12, R * s * 0.55, R * s) }); } } }
  else for (let i = 0; i < 13; i++) { const y = i / 12, a = i * 2.4, w = Math.sin(clamp(y * 0.86 + 0.16) * Math.PI) * 2.1, s = 1.25 + r() * 0.5; balls.push({ c: tr(0.8).add(V(Math.cos(a) * w, -1.1 + y * 3.6, Math.sin(a) * w)), r: V(s * 1.1, s * 0.86, s) }); }
  const top = Math.max(...balls.map((b) => b.c.y + b.r.y)); return { near: puffs(balls, fine, 320, seed, near.merged().get('w')!, bark), far: puffs(balls.filter((_, i) => (pine ? i % 3 < 2 : i % 4 < 3)), 1, 90, seed, far.merged().get('w')!, bark), h: top };
}

/** Headlands above the bay. Everything is flat-shaded geometry in vertex colours: no ground textures to download, few draw calls, the same view distance on every level. */
export function buildCoast(scene: T.Scene, a: Assets, q: Quality, sim: RaceSim, clock: () => number, look: Look, water: (s: number, t: number) => number, seed = 99): RaceScene {
  const P = PAINT[seasonOf(look)], r = rng(seed), green = look.pine; void water; void a; const W = new Cel(scene, q, look, P, 'grass'), mats = W.mats; mats.sea = W.lam({}, 'sea');
  const bark = C(P.trunk), fine = q.lod > 150 ? 2 : 1, variants = green ? [tree(3, true, bark, fine), tree(17, false, bark, fine), tree(42, true, bark, fine)] : [tree(3, true, bark, fine), tree(17, false, bark, fine), tree(29, false, bark, fine)];
  const card = (() => { const tk = new Batch().cyl('c', 0.012, 0.03, 0.6, 4, { m: xf(0, 0.3, 0) }).merged().get('c')!; const l: Ball[] = green ? [[0.42, 0.26, -0.05], [0.62, 0.22, 0.06], [0.8, 0.17, -0.03], [0.93, 0.1, 0]].map(([y, R, x]) => ({ c: V(x, y, x * 0.6), r: V(R, 0.085, R) })) : [{ c: V(0, 0.62, 0), r: V(0.36, 0.3, 0.36) }, { c: V(0.05, 0.84, 0.02), r: V(0.24, 0.16, 0.24) }]; return puffs(l, 0, 0, 5, tk, bark); })();
  const bushBalls = Array.from({ length: 5 }, (_, i) => { const t = i * 2.4, d = i ? 0.75 : 0, s = 0.72 + r() * 0.3; return { c: V(Math.cos(t) * d, 0.42 + (i ? 0 : 0.35), Math.sin(t) * d), r: V(s, s * 0.8, s) }; }), bushGeo = puffs(bushBalls, 1, 60, 8), bushFar = puffs(bushBalls.slice(0, 4), 0, 0, 8);
  W.kit = { bark: mats.leaf, leaf: mats.leaf, variants, bush: bushGeo, card: { geo: card, mat: mats.leaf } } satisfies TreeKit; const TUFT = tuftGeo(C(P.blade[0]), C(P.blade[1])), blade = toon(patch(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), { blade: true }), 'flat');
  const treeCol = P.trees.map(C), bushCol = P.bush.map(C), grass = C(P.grass), crest = C(P.crest), dirt = C(P.dirt), sand = C(P.sand), rock = C(P.rock), sea = C(P.sea), shallow = C(P.shallow), tmp = new T.Color(), high = (s: number, t: number) => K.roadY(s) + landAt(s, t);
  const COLS = [7.8, 8.7, 9.6, 11, 13.5, 17, 22, 29, 38, 50, 65, 82, 100, 104];

  W.each((c0, c1, b, g) => {
    W.asphalt(b, c0, c1); W.line(b, '#f7b519', 0, 0.36, c0, c1); W.line(b, '#eef0f2', -7.1, 0.19, c0, c1); W.line(b, '#eef0f2', 7.1, 0.19, c0, c1); W.dashes(b, '#d5d9e0', c0, c1);
    for (const sd of [-1, 1]) W.land(b, c0, c1, sd, COLS, (s) => -K.roadY(s) - 6, (at, y, ny) => (at < 9 ? (at < 8 ? dirt : tmp.copy(dirt).lerp(grass, 0.35)) : tmp.copy(grass).lerp(crest, smooth(0.955, 0.99, ny)).lerp(rock, 1 - smooth(0.5, 0.62, ny)).lerp(sand, 1 - smooth(1.2, 3, y))));
    // shallows: the sea turns turquoise toward the beach
    b.add('sea', tint(strip(c0, c1, 8, (s) => [74, 92, 112, 140].map((t) => [t, 0.14 - K.roadY(s) - (t > 130 ? 0.12 : 0)]), (s, t) => [t, s]), (_x, _y, _z, _n, i) => tmp.copy([shallow, shallow, shallow, sea][i % 4]).lerp(sea, i % 4 === 2 ? 0.45 : 0)));
    // --- things standing beside the road; the hittable ones come from the collision list
    const spots: Spot[] = [], bushes: Spot[] = [], bay = (s: number) => noise2(s * 0.013, 5.2) < 0.62, plant = (s: number, t: number, sc: number) => { const h = landAt(s, t); if (high(s, t) < 3.2) return; spots.push({ v: Math.floor(r() * 3), m: onTrack(s, t, h, r() * 6.28, false).scale(V(sc, sc * (0.92 + r() * 0.2), sc)), c: treeCol[Math.floor(r() * treeCol.length)].clone().multiplyScalar(0.92 + r() * 0.16) }); }, shrub = (s: number, t: number, sc: number) => { if (high(s, t) > 2.6) bushes.push({ v: 0, m: onTrack(s, t, landAt(s, t) - 0.15, r() * 6.28, false).scale(V(sc * 1.15, sc, sc * 1.15)), c: bushCol[Math.floor(r() * bushCol.length)].clone().multiplyScalar(0.92 + r() * 0.16) }); };
    for (const o of sim.obs as Obstacle[]) if (o.s >= c0 && o.s < c1) { if (o.kind === 'tree' && (o.x < 0 ? noise2(o.s * 0.03, 9.4) > 0.42 : !bay(o.s))) plant(o.s, o.x, 0.82 + r() * 0.28); else if (o.kind === 'rock') { b.add('solid', new T.IcosahedronGeometry(1, 1), { m: onTrack(o.s, o.x, 0.25, r() * 6.28, false).scale(V(0.95, 0.75, 0.9)), color: rock }); } }
    for (let s = c0; s < c1; s += 9) { for (const [t0, w, pr] of [[17, 9, 0.5], [30, 16, 0.6], [52, 30, 0.6]]) if (r() < pr * lerp(0.75, 1, q.trees)) plant(s + r() * 9, -(t0 + r() * w), 0.85 + r() * 0.4); if (r() < 0.22) plant(s + r() * 9, 24 + r() * 34, 0.75 + r() * 0.35); }
    for (let s = c0; s < c1; s += 5) { if (noise2(s * 0.022, 2.4) > 0.36 && r() < 0.8) shrub(s + r() * 5, -(12.4 + r() * 5), 1 + r() * 1.15); if (r() < 0.34) shrub(s + r() * 5, -(20 + r() * 40), 1.2 + r() * 1.6); if (r() < 0.3) shrub(s + r() * 5, 15 + r() * 26, 0.8 + r()); }
    W.trees(g, c0, spots); W.shrubs(g, c0, bushes, bushGeo, bushFar); W.blades(g, c0, TUFT, blade, Math.round(1500 * q.grass));
    const S = (w: number, h: number, d: number, m: T.Matrix4, col: string) => b.box('solid', w, h, d, { m, color: C(col) });
    for (let s = Math.ceil(c0 / 24) * 24; s < c1; s += 24) for (const sd of [-1, 1]) { const m = onTrack(s, sd * 8.75, 0, 0, false).multiply(xf(0, 0, 0, 0, 0, (r() - 0.5) * 0.05)); S(0.13, 0.95, 0.08, m.clone().multiply(xf(0, 0.47, 0)), '#f4f5f8'); S(0.136, 0.17, 0.086, m.clone().multiply(xf(0, 0.83, 0)), '#f0542b'); }
    for (let s = Math.ceil(c0 / 4) * 4; s < c1; s += 4) if (K.railed(s)) { S(0.13, 0.85, 0.13, onTrack(s, 8.55, 0.32, 0, false), '#dfe6f5'); if (K.railed(s + 4)) for (const [h0, h1, col] of [[0.36, 0.62, '#3d68c8'], [0.62, 0.7, '#6f95e4']] as const) { b.add('solid', strip(s, s + 4, 4, () => [[8.46, h0], [8.44, h1]], (u, t) => [t, u]), { color: C(col) }); b.add('solid', strip(s, s + 4, 4, () => [[8.47, h1], [8.49, h0]], (u, t) => [t, u]), { color: C(col) }); } }
    for (let s = Math.ceil(c0 / 26) * 26; s < c1; s += 26) { const cv = K.curvature(s); if (Math.abs(cv) < 0.0046 || s < 80 || s > 2200) continue; const sd = cv > 0 ? -1 : 1, m = onTrack(s, sd * 10.6, landAt(s, sd * 10.6), 0, false), at = (x: number, y: number, z: number, rz = 0) => m.clone().multiply(xf(x, y, z, 0, 0, rz)); S(0.09, 1.9, 0.09, at(0, 0.85, 0.06), '#e6e9f2'); S(1.12, 0.74, 0.05, at(0, 1.62, 0), '#f8bb1c'); // two chevrons pointing into the bend, facing oncoming riders
      for (const x of [-0.24, 0.24]) for (const k of [-1, 1]) S(0.15, 0.4, 0.02, at(x + sd * 0.02, 1.62 + k * 0.14, -0.035, k * sd * 0.72), '#2a2f52'); }
    W.poles(b, c0, c1, 12.4, { wood: '#2f3a5c', cap: '#cfd9ea', wire: '#28304a', tank: '#7f8db0' }); // always between you and the bay
  });
  torii(scene, mats); bay(scene, mats, P, r); return W.done(sim, clock, W.ridges((i, k, N) => { const an = (k / N) * 6.2832, x = Math.cos(an) * (2.2 + i) + 30 * i + 50, y = Math.sin(an) * (2.2 + i) + 50; return 26 + i * 34 + Math.pow(fbm(x, y, 4), 1.7) * (130 + i * 105); }), () => 0);
}
/** The finish: a red shrine gate over the road, with a chequered line. */
function torii(scene: T.Scene, mats: Record<string, T.Material>) {
  const b = new Batch(), M = onTrack(K.FINISH, 0, 0, 0, false), at = (x: number, y: number, z = 0, rz = 0) => M.clone().multiply(xf(x, y, z, 0, 0, rz)), red = C('#d8382a'), dark = C('#3a2f3f'), box = (w: number, h: number, d: number, m: T.Matrix4, c: T.Color) => b.box('solid', w, h, d, { m, color: c });
  for (const x of [-9.2, 9.2]) { b.cyl('solid', 0.36, 0.46, 7.6, 14, { m: at(x, 3.7, 0, x > 0 ? 0.03 : -0.03), color: red }); b.cyl('solid', 0.56, 0.62, 0.7, 14, { m: at(x * 1.012, 0.3), color: dark }); }
  box(20.6, 0.5, 0.44, at(0, 5.7), red); box(22.4, 0.52, 0.62, at(0, 7.35), red); for (const x of [-1, 1]) { box(3, 0.5, 0.64, at(x * 11.7, 7.58, 0, x * 0.13), red); box(3.2, 0.24, 0.86, at(x * 11.8, 7.96, 0, x * 0.13), dark); } box(22.6, 0.26, 0.84, at(0, 7.74), dark); for (const x of [-4.4, 4.4]) box(0.42, 1.2, 0.36, at(x, 6.5), red); box(2.1, 1.35, 0.3, at(0, 6.52), C('#f6efe0'));
  for (const [y, w] of [[6.86, 1.1], [6.52, 0.8], [6.18, 1.1]]) box(w, 0.14, 0.34, at(0.1, y), red); box(0.16, 0.8, 0.34, at(-0.45, 6.52), red); // an E for Emberline
  for (let i = 0; i < 30; i++) for (let j = 0; j < 3; j++) b.add('paint', new T.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), { m: at(-7.25 + i * 0.5, 0.055, j * 0.5 - 0.5), color: C((i + j) % 2 ? '#f3f3f0' : '#2b2e3d') });
  const g = new T.Group(); b.meshes(mats, g); scene.add(g);
}
/** Sea, islands and boats. */
function bay(scene: T.Scene, mats: Record<string, T.Material>, P: Paint, r: () => number) {
  const end = K.centre(K.LENGTH), b = new Batch(), sea = C(P.sea), c = new T.Color(); b.add('sea', new T.PlaneGeometry(9000, 9000, 6, 6).rotateX(-Math.PI / 2), { m: xf(0, 0, end.z / 2), color: sea });
  const isles: [number, number, number, number][] = []; for (let n = 0; n < 60 && isles.length < 9; n++) { const s = 100 + r() * 2300, t = 270 + r() * 620, R = 45 + r() * 95, p = K.place(s, t, 0, V()), q = K.nearest(p.x, p.z); if (q.d < R + 150 || isles.some((i) => Math.hypot(i[0] - p.x, i[1] - p.z) < R + i[2] + 60)) continue; isles.push([p.x, p.z, R, 14 + r() * 34]); }
  for (const [x, z, R, h] of isles) b.add('ground', tint(surface(20, 6, (u, v, p) => { const an = u * 6.2832, k = 1 - v, w = R * k * (0.82 + 0.3 * noise2(Math.cos(an) * 1.6 + x + 9000, Math.sin(an) * 1.6 + z + 9000)); p.set(x + Math.cos(an) * w, -2 + (h + 2) * Math.pow(1 - k * k, 0.8) * (0.8 + 0.35 * noise2(x + w * 0.03 + 900, an * 2 + 40)), z + Math.sin(an) * w * 0.8); }), (_x, y) => c.copy(C(P.sand)).lerp(C(P.trees[1]), smooth(2, 4.5, y)).lerp(C(P.grass), smooth(h * 0.6, h * 0.95, y) * 0.7)));
  { const [x, z, , h] = isles[0] ?? [500, -900, 0, 4]; for (let i = 0; i < 4; i++) b.cyl('solid', 2.5 - i * 0.24, 2.74 - i * 0.24, 5, 12, { m: xf(x, h + 1 + i * 5, z), color: C(i % 2 ? '#e2492f' : '#f6f6f2') }); b.cyl('solid', 2.6, 2.6, 0.5, 12, { m: xf(x, h + 18.7, z), color: C('#39415f') }); b.cyl('solid', 1.2, 1.2, 2.4, 10, { m: xf(x, h + 20, z), color: C('#ffe9a8') }); b.add('solid', new T.ConeGeometry(1.8, 1.9, 12), { m: xf(x, h + 22, z), color: C('#e2492f') }); }
  for (let i = 0; i < 12; i++) { const p = K.place(120 + i * 195 + r() * 80, 170 + r() * 190, 0, V()), m = xf(p.x, 0, p.z, r() * 6.28, 0, 0, 1.5), q = K.nearest(p.x, p.z); if (q.d < 145 || isles.some((k) => Math.hypot(k[0] - p.x, k[1] - p.z) < k[2] + 25)) continue; b.box('solid', 1.7, 0.9, 6, { m: m.clone().multiply(xf(0, 0.4, 0)), color: C('#f6f3ea') }); b.box('solid', 1.74, 0.25, 6.05, { m: m.clone().multiply(xf(0, 0.7, 0)), color: C(['#d8382a', '#2f63b8', '#e79a2c'][i % 3]) }); b.cyl('solid', 0.06, 0.06, 8, 5, { m: m.clone().multiply(xf(0, 4.6, 0.4)), color: C('#4b3a36') }); for (const [w, h, z] of [[2.9, 6.6, -1.2], [2, 5.2, 1.5]]) for (const f of [0, Math.PI]) { const sh = new T.Shape([new T.Vector2(0, 0), new T.Vector2(w, 0), new T.Vector2(0, h)]), g = new T.ShapeGeometry(sh); g.rotateY(z < 0 ? Math.PI / 2 : -Math.PI / 2); if (f) { const ix = g.index!; for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, t); } g.computeVertexNormals(); } b.add('solid', g, { m: m.clone().multiply(xf(0, 1.2, z < 0 ? 0.2 : 0.6)), color: C('#fbf8f0') }); } }
  const g = new T.Group(); g.name = 'bay'; b.meshes(mats, g, { cast: () => false, receive: false }); scene.add(g);
}
