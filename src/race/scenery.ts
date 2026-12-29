import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { U, canvasTex, patch, type Assets } from '../core/assets';
import { clamp, fbm, lerp, noise2, rng, smooth } from '../core/noise';
import type { Quality } from '../core/quality';
import { Grove, farTrees, leafTex, rockGeo, treeKit, tuftGeo, type Spot } from '../world/trees';
import type { Look } from '../core/weather';
import { buildingMats, house, tower } from '../world/buildings';
import * as K from './track';
import { coneFall } from './tumble';
import type { Obstacle, RaceSim } from './sim';

const CH = 120, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
/** Matrix for something standing at track position (s,t), facing along the road (yaw adds). */
export const onTrack = (s: number, t: number, h = 0, yaw = 0, tilt = true) => { const p = K.place(s, t, h, V()); return xf(p.x, p.y, p.z, Math.PI - K.heading(s) + yaw, tilt ? -Math.atan(K.slope(s)) : 0); };

export function strip(s0: number, s1: number, ds: number, cross: (s: number) => [number, number][], uv: (s: number, t: number) => [number, number]) {
  const n = Math.max(1, Math.round((s1 - s0) / ds)), w = cross(s0).length - 1;
  return surface(w, n, (u, v, p) => { const s = s0 + (s1 - s0) * v, c = cross(s)[Math.round(u * w)]; K.place(s, c[0], c[1], p); return uv(s, c[0]); });
}
export interface RaceScene { /** put a new race's obstacles on the road */ relay(obs: Obstacle[]): void; /** limit far road chunks while the mirror renders */ near(s: number, range: number): () => void; update(dt: number, cam: T.Vector3, s: number): void; obstacles: Map<Obstacle, { mesh: T.Object3D; hitAt: number }>; blob: T.Material; leafT: T.Texture }

export function buildRace(scene: T.Scene, a: Assets, q: Quality, sim: RaceSim, clock: () => number, look: Look, water: (s: number, t: number) => number, seed = 99): RaceScene {
  const AUTUMN = look.leaves, green = look.pine, GT = new T.Color(look.groundTint), r = rng(seed), kit = treeKit(a, look.pine), leafT = leafTex();
  const mats: Record<string, T.Material> = {
    ...buildingMats(a),
    road: a.pbr('asphalt_02', { color: new T.Color(0xb0a59b).multiplyScalar(look.road), fx: { macro: 0.3, macroScale: 0.09, lanes: true, wet: look.wet || look.puddles ? 'road' : undefined } }),
    paintY: patch(new T.MeshStandardMaterial({ color: 0xf2a614, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { worn: 0.24 }),
    paintW: patch(new T.MeshStandardMaterial({ color: 0xded8cb, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { worn: 0.28 }),
    tar: new T.MeshStandardMaterial({ color: 0x1a181a, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    patchM: a.pbr('asphalt_02', { color: new T.Color(0x5d5755).multiplyScalar(look.road), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    walk: a.pbr('concrete_pavers_02', { fx: { macro: 0.35, wet: look.wet > 0.5 ? 'damp' : undefined } }), curb: a.pbr('concrete_floor_worn_001', { color: 0xc9bfb0 }), ground: a.pbr(look.ground, { color: GT, fx: { macro: 0.5, macroScale: 0.06 } }), post: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), pole: a.pbr('brown_planks_03', { color: 0x8a7a70 }),
    rock: a.pbr('rock_face', { fx: { macro: 0.4 } }), wood: a.pbr('brown_planks_03', { fx: { macro: 0.25 } }), concrete: a.pbr('concrete_wall_006', { fx: { macro: 0.4, macroScale: 0.05 } }),
    steel: new T.MeshStandardMaterial({ color: 0x9ba1a6, metalness: 0.85, roughness: 0.45 }), rail: patch(new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.5 }), { macro: 0.5, macroScale: 0.7 }),
    truss: patch(new T.MeshStandardMaterial({ color: 0x4b5a63, metalness: 0.3, roughness: 0.55 }), { macro: 0.55, macroScale: 0.12 }), iron: new T.MeshStandardMaterial({ color: 0x1d2224, metalness: 0.6, roughness: 0.5 }),
    globe: new T.MeshStandardMaterial({ color: 0xffe6bd, emissive: 0xffc27a, emissiveIntensity: 2.2 }), coat: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), stripe: stripeMat(), soil: new T.MeshStandardMaterial({ color: 0x3a2618, roughness: 1 }),
  };
  const TUFT = tuftGeo(new T.Color(look.grass[0]), new T.Color(look.grass[1])), blade = patch(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), { blade: true }), lawns: { m: T.InstancedMesh; s: number }[] = [];
  const litter: { m: T.InstancedMesh; s: number }[] = [], chunks: { g: T.Group; s: number }[] = [], groves: { v: Grove; s: number }[] = [];
  const obByS = sim.obs;

  for (let c0 = -60; c0 < K.LENGTH; c0 += CH) {
    const c1 = Math.min(c0 + CH, K.LENGTH), g = new T.Group(), b = new Batch(); chunks.push({ g, s: c0 }); scene.add(g);
    // --- carriageway
    b.add('road', strip(c0, c1, 3, () => [-7.62, -5, -2.5, 0, 2.5, 5, 7.62].map((t) => [t, 0.035 * (1 - (t / 7.6) ** 2)] as [number, number]), (s, t) => [t / 4, s / 4]));
    const line = (key: string, t0: number, w: number, s0 = c0, s1 = c1) => b.add(key, strip(s0, s1, 3, () => [[t0 - w / 2, 0.042 * (1 - (t0 / 7.6) ** 2) + 0.006], [t0 + w / 2, 0.042 * (1 - (t0 / 7.6) ** 2) + 0.006]], (s, t) => [t, s]));
    line('paintY', -0.17, 0.13); line('paintY', 0.17, 0.13); line('paintW', -7.15, 0.12); line('paintW', 7.15, 0.12);
    for (let s = Math.ceil(c0 / 9) * 9; s < c1 - 3; s += 9) { line('paintW', -3.72, 0.12, s, s + 3); line('paintW', 3.72, 0.12, s, s + 3); }
    for (let i = 0; i < 7; i++) { // tar snakes and repair patches
      const s = c0 + r() * (CH - 14), t = -6.4 + r() * 12.8, L = 3 + r() * 9, ph = r() * 9; if (s + L > c1 || [0, 0.25, 0.5, 0.75, 1].some((k) => water(s + L * k, t) > 0.05 || water(s + L * k, t + 1.6) > 0.05)) continue;
      b.add('tar', strip(s, s + L, 0.5, (q2) => { const w = Math.sin(q2 * 1.3 + ph) * 0.24 + Math.sin(q2 * 3.7 + ph) * 0.08; return [[t + w - 0.028, 0.041], [t + w + 0.028, 0.041]]; }, (s2, t2) => [t2, s2]));
      if (i < 2) { const w = 1 + r() * 1.5, L2 = 1.6 + r() * 4; b.add('patchM', strip(s, s + L2, 1, () => [[t, 0.038], [t + w, 0.038]], (s2, t2) => [t2 / 3, s2 / 3])); }
    }
    // --- edges per zone, split where the zone changes
    const cuts = [c0, ...[K.CITY, K.TOWN0, K.TOWN1, K.BRIDGE0 - 10, K.BRIDGE1 + 10].filter((x) => x > c0 && x < c1), c1];
    for (let i = 1; i < cuts.length; i++) {
      const s0 = cuts[i - 1], s1 = cuts[i], z = K.zoneAt((s0 + s1) / 2), uvG = (s: number, t: number): [number, number] => [t / 3, s / 3];
      if (z === 'city' || z === 'town') for (const sd of [-1, 1]) {
        const o = (l: [number, number][]) => (sd > 0 ? l : l.map(([t, h]) => [-t, h] as [number, number]).reverse());
        b.add('curb', strip(s0, s1, 3, () => o([[7.5, -0.02], [7.5, 0.13], [7.53, 0.155], [7.74, 0.155]]), (s, t) => [t * 2, s / 2]));
        b.add('walk', strip(s0, s1, 3, () => o([[7.74, 0.152], [10.6, 0.16], [15.2, 0.17]]), (s, t) => [t / 2.4, s / 2.4]));
        b.add('ground', strip(s0, s1, 4, () => o([[15.1, 0.12], [22, 0.1], [40, 0.05]]), uvG));
      }
      if (z === 'forest') {
        const T0 = [7.5, 8.4, 9.6, 11, 13, 16, 20, 25, 32, 41]; for (const sd of [-1, 1]) {
          const list = sd > 0 ? T0 : T0.slice().reverse().map((t) => -t);
          const g2 = strip(s0, s1, 3, (s) => list.map((t) => { const p = K.place(s, t, 0, V()), at = Math.abs(t); return [t, at < 8 ? -0.03 : at < 9.8 ? 0.02 + noise2(p.x, p.z) * 0.07 : K.terrain(s, t, p.x, p.z) - K.bank(s) * clamp(t, -12, 12)]; }), uvG); shade(g2, 0.9); b.add('ground', g2);
        }
        guard(b, s0, s1, 8.45);
      }
      if (z === 'bridge') bridgeDeck(b, s0, s1);
    }
    // --- architecture
    if (c0 < K.CITY || (c0 >= K.TOWN0 - 120 && c0 < K.TOWN1 + 40) || c0 >= K.BRIDGE1 - 120) for (const sd of [-1, 1]) {
      let s = Math.max(c0, -40); while (s < c1) { const w = 8 + r() * 3.5, mid = s + w / 2, z = K.zoneAt(mid); const out = !K.hasWalk(mid) || !K.hasWalk(s) || !K.hasWalk(s + w) || (sd > 0 && z === 'town' && r() < 0.12); if (!out) house(b, onTrack(mid, sd * 15.2, 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2, false), w * 0.985, 3 + Math.floor(r() * (z === 'city' ? 3 : 1.8)), r); s += w; }
    }
    if (c0 < K.CITY) for (const sd of [-1, 1]) for (let i = 0; i < 5; i++) { const s = c0 + r() * CH, t = sd * (36 + r() * 70), p = K.place(s, t, 0, V()); if (s < K.CITY + 20) tower(b, p.x, p.y - 2, p.z, 15 + r() * 10, 26 + r() * 42, 14 + r() * 8, -K.heading(s), Math.floor(r() * 3), r); }
    // --- fixed roadside furniture mirrors the collision list
    const spots: Spot[] = [], rocks: [number, T.Matrix4][] = [];
    const open = (s: number, t: number) => t > 0 && K.zoneAt(s) === 'forest' && s < K.BRIDGE0 - 60 && (green ? noise2(s * 0.05, 3.3) < 0.66 : noise2(s * 0.022, 8.1) > 0.52);
    const tree = (s: number, t: number, h: number, sc: number) => { if (!open(s, t)) spots.push({ v: Math.floor(r() * 3), m: onTrack(s, t, h, r() * 6.28, false).scale(V(sc, sc * (0.9 + r() * 0.2), sc)), c: new T.Color(AUTUMN[Math.floor(Math.pow(r(), 1.2) * AUTUMN.length)]).multiplyScalar(0.85 + r() * 0.35) }); };
    for (const o of obByS) {
      if (o.s < c0 || o.s >= c1) continue; const walk = K.hasWalk(o.s) ? K.CURB : 0;
      if (o.kind === 'tree') { tree(o.s, o.x, walk, K.hasWalk(o.s) ? 0.78 + r() * 0.14 : 0.98 + r() * 0.3); if (walk) { b.box('soil', 1.25, 0.03, 1.25, { m: onTrack(o.s, o.x, walk + 0.02) }); for (const [x, z, w, d] of [[0.65, 0, 0.09, 1.4], [-0.65, 0, 0.09, 1.4], [0, 0.65, 1.4, 0.09], [0, -0.65, 1.4, 0.09]]) b.box('iron', w, 0.08, d, { m: onTrack(o.s, o.x, walk + 0.03).multiply(xf(x, 0, z)) }); } }
      else if (o.kind === 'lamp') lamp(b, onTrack(o.s, o.x, walk, o.x > 0 ? 0 : Math.PI, false)); else if (o.kind === 'rock') rocks.push([r() > 0.5 ? 1 : 0, onTrack(o.s, o.x, 0.15, r() * 6.28, false).scale(V(0.95, 0.9 + r() * 0.5, 0.95))]);
      else if (o.kind === 'planter') { const m = onTrack(o.s, o.x, walk, 0, false); b.box('stone', 0.9, 0.6, 1.8, { m: m.clone().multiply(xf(0, 0.3, 0)), color: 0xb9ad9a }); b.box('soil', 0.76, 0.04, 1.66, { m: m.clone().multiply(xf(0, 0.6, 0)) }); }
    }
    if (K.hasWalk(c0 + CH / 2)) for (let s = c0 + 6; s < c1; s += 24 + r() * 10) for (const sd of [-1, 1]) if (K.hasWalk(s) && r() < 0.75) streetBits(b, s, sd, r);
    // --- second and third tree rows behind the first
    const rows = q.trees; for (let s = c0; s < c1; s += 9) for (const sd of [-1, 1]) {
      const z = K.zoneAt(s); if (z === 'bridge' || (z !== 'forest' && (sd < 0 || r() < 0.5))) continue;
      for (const [t0, w, pr] of [[17, 5, 0.85], [26, 8, 0.65]] as const) if (r() < pr * rows) { const s2 = s + r() * 8, t = sd * (t0 + (z === 'forest' ? 0 : 12) + r() * w), p = K.place(s2, t, 0, V()), h = K.terrain(s2, t, p.x, p.z) - K.bank(s2) * clamp(t, -12, 12); if ((Math.abs(s2 - K.BRIDGE0) < 45 && sd > 0) || open(s2, t) || (green && sd < 0 && r() < 0.35)) continue; spots.push({ v: Math.floor(r() * 3), m: onTrack(s2, t, h, r() * 6.28, false).scale(V(1, 1, 1).multiplyScalar(0.9 + r() * 0.45)), c: new T.Color(AUTUMN[Math.floor(r() * AUTUMN.length)]).multiplyScalar(0.75 + r() * 0.35) }); }
    }
    { const mid = K.place(c0 + CH / 2, 0, 0, V()), f = V(Math.sin(K.heading(c0 + CH / 2)), 0, -Math.cos(K.heading(c0 + CH / 2))), half: Spot[][] = [[], []]; for (const sp of spots) half[V().setFromMatrixPosition(sp.m).sub(mid).dot(f) > 0 ? 1 : 0].push(sp); for (const h of half) if (h.length) { const gv = new Grove(kit, h, q.lod > 0, true); groves.push({ v: gv, s: c0 }); g.add(gv.g); } }
    // --- understory: bushes, boulders, hillside outcrops
    const bushes: { m: T.Matrix4; c: T.Color }[] = []; for (let s = c0; s < c1; s += 2.4 / q.trees) for (const sd of [-1, 1]) if (K.zoneAt(s) === 'forest' && r() < 0.8) { const s2 = s + r() * 2, t = sd * (10.8 + Math.pow(r(), 1.6) * 16), p = K.place(s2, t, 0, V()), k = r(); if (Math.abs(t) < 11) continue; bushes.push({ m: onTrack(s2, t, K.terrain(s2, t, p.x, p.z) - K.bank(s2) * clamp(t, -12, 12) - 0.1, r() * 6.28, false).scale(V(1, 1, 1).multiplyScalar(0.7 + r() * 1.1)), c: new T.Color(green ? AUTUMN[Math.floor(r() * 8)] : k < 0.45 ? 0x51662a : k < 0.6 ? 0x8a8a2c : AUTUMN[Math.floor(r() * 8)]) }); }
    if (bushes.length) { const m = new T.InstancedMesh(kit.bush, kit.leaf, bushes.length); bushes.forEach((x, i) => { m.setMatrixAt(i, x.m); m.setColorAt(i, x.c); }); m.castShadow = q.ao; m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); }
    if (K.zoneAt(c0 + CH / 2) === 'forest') for (let i = 0; i < 9; i++) { const s = c0 + r() * CH, big = i < 3, t = -(big ? 17 + r() * 9 : 12.5 + r() * 9), p = K.place(s, t, 0, V()), sc = big ? 3.2 + r() * 3.2 : 0.7 + r() * 1.3; rocks.push([i % 2, onTrack(s, t, K.terrain(s, t, p.x, p.z) + sc * 0.05, r() * 6.28, false).scale(V(sc * 1.3, sc, sc))]); }
    for (const k of [0, 1]) { const l = rocks.filter((x) => x[0] === k); if (!l.length) continue; const m = new T.InstancedMesh(ROCK[k], mats.rock, l.length); l.forEach((x, i) => m.setMatrixAt(i, x[1])); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); }
    // --- leaf litter, denser toward the verges
    const N = Math.round(2100 * q.litter * Math.min(1, look.litter) * (K.zoneAt(c0 + 60) === 'bridge' ? 0.3 : 1)) || 1, lit = new T.InstancedMesh(LITTER, litterMat(leafT, q.msaa > 0), N), col = new T.Color();
    for (let i = 0; i < N; i++) { const e = r() < 0.62, sd = r() < 0.5 ? -1 : 1, t = e ? sd * (7.3 - Math.pow(r(), 1.8) * 4.4) : -11 + r() * 22, s = c0 + (e && r() < 0.6 ? Math.floor(r() * 9) * 13 + (r() + r()) * 5 : r() * CH), h = Math.abs(t) > 7.55 ? (K.hasWalk(s) ? 0.19 : 0.12) : 0.052; lit.setMatrixAt(i, onTrack(s, t, h + r() * 0.012, r() * 6.28).multiply(xf(0, 0, 0, 0, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, 0.7 + r() * 0.8))); lit.setColorAt(i, col.set(AUTUMN[Math.floor(r() * 8)]).multiplyScalar(0.55 + r() * 0.55)); }
    lit.receiveShadow = true; lit.computeBoundingSphere(); g.add(lit); litter.push({ m: lit, s: c0 });
    // --- grass: modelled tufts on both verges, thick near the road and thinning uphill
    { const M: T.Matrix4[] = [], n = Math.round(4600 * q.grass * look.grassK); for (let i = 0; i < n; i++) { const s = c0 + r() * CH, sd = r() < 0.5 ? -1 : 1, z = K.zoneAt(s); if (z !== 'forest') continue; const t = sd * (8.75 + Math.pow(r(), 1.7) * 17), at = Math.abs(t), p = K.place(s, t, 0, V()), clump = noise2(p.x * 0.35, p.z * 0.35); if (clump < 0.3 + at * 0.008) continue; const h = at < 9.8 ? 0.02 : K.terrain(s, t, p.x, p.z) - K.bank(s) * clamp(t, -12, 12); M.push(onTrack(s, t, h - 0.02, r() * 6.28, false).scale(V(1, 1, 1).multiplyScalar(0.75 + clump * 0.95))); }
      if (M.length) { const m = new T.InstancedMesh(TUFT, blade, M.length), c = new T.Color(); M.forEach((x, i) => { m.setMatrixAt(i, x); m.setColorAt(i, c.setScalar(0.72 + r() * 0.5)); }); m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); lawns.push({ m, s: c0 }); } }
    // --- coast road furniture: delineators and, in the green seasons, power poles with sagging wires
    for (let s = Math.ceil(c0 / 24) * 24; s < c1; s += 24) if (K.zoneAt(s) === 'forest') for (const sd of [-1, 1]) { const m = onTrack(s, sd * (sd > 0 ? 8.95 : 8.5), 0, 0, false); b.box('post', 0.12, 1.0, 0.07, { m: m.clone().multiply(xf(0, 0.5, 0)), color: 0xf4f6fa }); b.box('post', 0.125, 0.16, 0.075, { m: m.clone().multiply(xf(0, 0.84, 0)), color: 0xe2492b }); }
    if (green) for (let s = Math.ceil(c0 / 46) * 46; s < c1; s += 46) { const z = K.zoneAt(s); if (z === 'bridge' || z === 'city') continue; const t = z === 'forest' ? 11.6 : 13.6, m = onTrack(s, t, z === 'forest' ? K.terrain(s, t, K.place(s, t, 0, V()).x, K.place(s, t, 0, V()).z) : 0, 0, false), tip = (q2: number, x: number, h: number) => { const w = K.zoneAt(q2) === 'forest' ? 11.6 : 13.6, p = K.place(q2, w, 0, V()), y = K.zoneAt(q2) === 'forest' ? K.terrain(q2, w, p.x, p.z) : 0; return V(x, h, 0).applyMatrix4(onTrack(q2, w, y, 0, false)); };
      b.cyl('pole', 0.11, 0.16, 9.4, 9, { m: m.clone().multiply(xf(0, 4.5, 0, 0, 0, 0.02)) }); for (const [h, w] of [[8.7, 2.3], [7.9, 1.7]]) { b.box('pole', w, 0.12, 0.12, { m: m.clone().multiply(xf(0, h, 0)) }); for (const x of [-1, -0.45, 0.45, 1]) b.cyl('post', 0.035, 0.05, 0.16, 7, { m: m.clone().multiply(xf((x * w) / 2.2, h + 0.13, 0)), color: 0x9fb4bd }); } b.cyl('post', 0.2, 0.2, 0.62, 12, { m: m.clone().multiply(xf(0.32, 6.9, 0)), color: 0x8f9aa0 });
      const nx = s + 46; if (K.zoneAt(nx) !== 'bridge' && K.zoneAt(nx) !== 'city' && nx < K.LENGTH - 60) for (const [h, w] of [[8.9, 2.3], [8.1, 1.7]]) for (const x of [-1, 1]) { const A = tip(s, (x * w) / 2.2, h), B2 = tip(nx, (x * w) / 2.2, h); let pv = A; for (let i = 1; i <= 7; i++) { const k = i / 7, c = A.clone().lerp(B2, k); c.y -= Math.sin(k * Math.PI) * 0.95; b.bar('iron', pv, c, 0.013, 3); pv = c; } } }
    b.meshes(mats, g, { cast: (k) => !['road', 'paintY', 'paintW', 'tar', 'patchM', 'walk', 'ground', 'globe', 'glass', 'glasslit', 'soil'].includes(k) });
  }
  bridgeTruss(scene, mats); // the one you ride across
  { // and the landmark far out over the water, always in view from the coast road
    const A = V(K.HEAD.x, 27, K.HEAD.z), B2 = V(820, 30, -640), L = A.distanceTo(B2), d = B2.clone().sub(A).divideScalar(L), sdv = V(-d.z, 0, d.x), far = new Batch(); truss(far, (s, x, h) => A.clone().addScaledVector(d, s).addScaledVector(sdv, x).add(V(0, h + 2.4 * Math.sin((Math.PI * s) / L), 0)), 0, L, 34, 7, 1.35, false); far.beam('concrete', A.clone().addScaledVector(d, -40), B2.clone().addScaledVector(d, 60), 13, 1.1); const g = new T.Group(); g.name = 'far-bridge'; far.meshes(mats, g, { cast: () => false }); scene.add(g); }
  const lake = landscape(scene, a, q, mats, r, look);

  const yard = obstacleYard(scene, mats, clock); yard.relay(sim.obs);
  finishGate(scene, mats);

  const blob = softBlob();
  const NOREF = new Set(['road', 'paintY', 'paintW', 'tar', 'patchM', 'walk', 'curb', 'soil', 'lake']); scene.traverse((o) => { const m = o as T.InstancedMesh; if (!m.isMesh || NOREF.has(m.name)) return; const n = m.geometry.attributes.position?.count ?? 0; if (m.isInstancedMesh && (m.geometry === TUFT || m.geometry === LITTER || m.material === kit.leaf && n > 200 || m.material === kit.bark)) return; m.layers.enable(1); });
  for (const c of chunks) freeze(c.g); // nothing in here moves
  return {
    obstacles: yard.obstacles, blob, leafT,
    near(s, range) { const hid = chunks.filter((c) => c.g.visible && c.s > s + range); for (const c of hid) c.g.visible = false; return () => { for (const c of hid) c.g.visible = true; }; },
    relay: yard.relay,
    update(dt, cam, s) {
      for (const c of chunks) c.g.visible = c.s + CH > s - 45 && c.s < s + q.view;
      U.lawn.value = q.lawn; for (const l of litter) l.m.visible = l.s + CH > s - 12 && l.s < s + 95; // further out a fallen leaf is smaller than a pixel
      for (const l of lawns) l.m.visible = l.s + CH > s - 12 && l.s < s + q.lawn;
      for (const gv of groves) gv.v.update(cam, q.lod, q.shadowDist, q.card);
      lake.offset.set(U.time.value * 0.006, U.time.value * 0.011);
      yard.update(s);
    },
  };
}
/** Scenery that never moves: work out its matrices once and keep it out of the per-frame walk. */
export function freeze(g: T.Object3D) { g.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); g.updateMatrixWorld(true); g.updateMatrixWorld = () => {}; }
/** Obstacles are separate objects: they react when hit, and a new race can lay out new ones on the same road. */
export function obstacleYard(scene: T.Scene, mats: Record<string, T.Material>, clock: () => number) {
  const obstacles: RaceScene['obstacles'] = new Map(), proto = obstacleMeshes(mats), road = new T.Group(); road.name = 'obstacles'; scene.add(road);
  return {
    obstacles,
    relay(obs: Obstacle[]) {
      road.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) m.geometry.dispose(); }); road.clear(); obstacles.clear();
      for (const o of obs) { const f = proto[o.kind as keyof typeof proto]; if (!f) continue; const m = f(o); m.applyMatrix4(onTrack(o.s, o.x, 0.03)); m.traverse((x) => x.layers.enable(1)); road.add(m); obstacles.set(o, { mesh: m, hitAt: 0 }); }
    },
    update(s: number) {
      for (const [o, v] of obstacles) { v.mesh.visible = o.s > s - 20 && o.s < s + 260; if (o.hit && !v.hitAt) v.hitAt = o.hit; if (v.hitAt) { const age = clock() - v.hitAt; if (o.kind === 'plank') v.mesh.children[0].rotation.x = Math.sin(Math.min(age, 0.5) * 18) * 0.07 * Math.max(0, 1 - age * 2); else if (o.kind === 'cone') { const p = coneFall(age, o.by?.v ?? 8, o.by?.side ?? 0, o.s), c = v.mesh.children[0]; c.position.set(p.x, p.y, p.z); c.rotation.set(p.rx, p.ry, 0, 'YXZ'); } else if (o.kind === 'barrier') { const k = Math.min(1, age / 0.5), c = v.mesh.children[0]; c.rotation.x = (k * Math.PI) / 2; c.position.set(0, 0.12 * k + Math.sin(k * Math.PI) * 0.15, k * 0.9); } } }
    },
  };
}
export const softBlob = () => new T.MeshBasicMaterial({ map: canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
const ROCK = [rockGeo(4), rockGeo(13)];
const LITTER = (() => { const g = new T.PlaneGeometry(0.19, 0.19, 2, 1).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i)) * 0.28); g.computeVertexNormals(); return g; })();
let lm: T.MeshStandardMaterial | undefined; const litterMat = (t: T.Texture, smoothEdge: boolean) => { lm ??= new T.MeshStandardMaterial({ alphaTest: 0.5, side: T.DoubleSide, roughness: 0.85 }); if (lm.alphaToCoverage !== smoothEdge) { lm.alphaToCoverage = smoothEdge; lm.needsUpdate = true; } lm.map = t; return lm; };
function shade(g: T.BufferGeometry, k: number) { const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(k); g.setAttribute('color', new T.BufferAttribute(a, 3)); }
export function stripeMat() { const t = canvasTex(256, 32, (c) => { c.fillStyle = '#efe6d2'; c.fillRect(0, 0, 256, 32); c.fillStyle = '#d2452a'; for (let i = -1; i < 9; i++) { c.beginPath(); c.moveTo(i * 32, 32); c.lineTo(i * 32 + 16, 32); c.lineTo(i * 32 + 32, 0); c.lineTo(i * 32 + 16, 0); c.fill(); } }); t.wrapS = T.RepeatWrapping; return new T.MeshStandardMaterial({ map: t, roughness: 0.6 }); }

function guard(b: Batch, s0: number, s1: number, t: number) {
  const P: [number, number][] = [[0, 0.42], [-0.05, 0.47], [-0.05, 0.53], [0, 0.57], [0, 0.61], [-0.05, 0.65], [-0.05, 0.71], [0, 0.76]];
  b.add('rail', strip(s0, s1, 2, () => P.map(([x, h]) => [t + x, h]), (s, t2) => [t2, s]), { color: 0xb7aca0 }); b.add('rail', strip(s0, s1, 2, () => P.map(([x, h]) => [t + x + 0.02, h] as [number, number]).reverse(), (s, t2) => [t2, s]), { color: 0x7c746c });
  for (let s = Math.ceil(s0 / 4) * 4; s < s1; s += 4) b.box('wood', 0.15, 0.95, 0.17, { m: onTrack(s, t + 0.13, 0.3, 0, false), uv: 0.8 });
}
function lamp(b: Batch, m: T.Matrix4) {
  const p = (x: number, y: number, z = 0, rz = 0) => m.clone().multiply(xf(x, y, z, 0, 0, rz)); // arm reaches toward the road (+X local on the right kerb)
  b.cyl('iron', 0.13, 0.17, 0.5, 12, { m: p(0, 0.25) }); b.cyl('iron', 0.05, 0.075, 4.9, 10, { m: p(0, 2.8) }); b.cyl('iron', 0.09, 0.09, 0.1, 12, { m: p(0, 1.2) });
  const a = Array.from({ length: 7 }, (_, i) => { const k = (i / 6) * Math.PI * 0.5; return V(0.95 * (1 - Math.cos(k)), 5.2 + 0.55 * Math.sin(k), 0).applyMatrix4(m); }); for (let i = 1; i < a.length; i++) b.bar('iron', a[i - 1], a[i], 0.03, 6);
  b.cyl('iron', 0.05, 0.22, 0.16, 14, { m: p(0.95, 5.66) }); b.add('globe', new T.SphereGeometry(0.17, 14, 10), { m: p(0.95, 5.47) });
}
function streetBits(b: Batch, s: number, sd: number, r: () => number) {
  const k = r(), m = onTrack(s, sd * 12.4, K.CURB, sd > 0 ? Math.PI / 2 : -Math.PI / 2, false), at = (x: number, y: number, z: number, rx = 0) => m.clone().multiply(xf(x, y, z, 0, rx));
  if (k < 0.45) { for (let i = 0; i < 4; i++) b.box('wood', 1.7, 0.04, 0.1, { m: at(0, 0.45, -0.18 + i * 0.12) }); for (let i = 0; i < 3; i++) b.box('wood', 1.7, 0.1, 0.035, { m: at(0, 0.6 + i * 0.14, -0.27 - i * 0.03, -0.2) }); for (const x of [-0.7, 0.7]) { b.box('iron', 0.05, 0.45, 0.42, { m: at(x, 0.22, 0) }); b.box('iron', 0.05, 0.5, 0.05, { m: at(x, 0.7, -0.29, -0.2) }); } }
  else if (k < 0.7) { b.cyl('coat', 0.25, 0.22, 0.85, 14, { m: at(0, 0.43, 0), color: 0x2e4a40 }); b.cyl('coat', 0.27, 0.27, 0.08, 14, { m: at(0, 0.88, 0), color: 0x24392f }); }
  else if (k < 0.85) { b.cyl('coat', 0.11, 0.13, 0.62, 12, { m: at(0, 0.31, 0), color: 0xb3261a }); b.add('coat', new T.SphereGeometry(0.12, 12, 8), { m: at(0, 0.64, 0), color: 0xb3261a }); b.cyl('coat', 0.055, 0.055, 0.36, 8, { m: at(0, 0.45, 0).multiply(xf(0, 0, 0, 0, 0, Math.PI / 2)), color: 0xd0a93c }); }
  else { b.box('coat', 0.5, 1.1, 0.45, { m: at(0, 0.65, 0), color: 0x24508a }); b.add('coat', new T.CylinderGeometry(0.225, 0.225, 0.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), { m: at(0, 1.2, 0), color: 0x24508a }); }
}
function obstacleMeshes(m: Record<string, T.Material>) {
  const grp = (f: (b: Batch) => void) => { const b = new Batch(), o = new T.Group(), i = new T.Group(); f(b); b.meshes(m, i); o.add(i); return o; };
  return {
    plank: (o: Obstacle) => grp((b) => { b.box('wood', o.hw * 2, 0.055, 0.3, { m: xf(0, 0.045, 0), uv: 0.7 }); b.box('wood', o.hw * 1.2, 0.05, 0.22, { m: xf(0.4, 0.03, 0.2, 0.12), uv: 0.7, color: 0xc9a98a }); }),
    barrier: (o: Obstacle) => grp((b) => { const n = o.hw > 2 ? 2 : 1; for (let i = 0; i < n; i++) { const w = (o.hw * 2) / n - 0.06, x = (i + 0.5 - n / 2) * ((o.hw * 2) / n); b.add('stripe', new T.BoxGeometry(w, 0.2, 0.035), { m: xf(x, 0.42, 0) }); b.box('wood', w, 0.12, 0.035, { m: xf(x, 0.17, 0), uv: 0.7 }); for (const e of [-1, 1]) for (const k of [-1, 1]) b.box('wood', 0.07, 0.56, 0.05, { m: xf(x + e * (w / 2 - 0.14), 0.26, k * 0.12, 0, k * 0.4), uv: 0.7 }); } }),
    cone: () => grp((b) => { b.box('coat', 0.34, 0.03, 0.34, { m: xf(0, 0.015, 0), color: 0x1c1c1c }); b.cyl('coat', 0.03, 0.135, 0.55, 14, { m: xf(0, 0.3, 0), color: 0xf2571c }); b.cyl('coat', 0.071, 0.095, 0.12, 14, { m: xf(0, 0.36, 0), color: 0xf4efe4 }); }),
    kicker: (o: Obstacle) => grp((b) => { const n = 8, R = 2.4, L = o.hl * 2; b.add('wood', surface(1, n, (u, v, p) => { const z = L * v, y = o.h * Math.pow(v, 1.35); p.set((0.5 - u) * o.hw * 2, y + 0.012, z - o.hl); return [u * 1.6, v * 1.6]; })); void R; for (const x of [-1, 1]) for (let i = 0; i < n; i++) { const v = (i + 0.5) / n; b.box('wood', 0.05, o.h * Math.pow(v, 1.35) + 0.001, L / n, { m: xf(x * (o.hw - 0.03), (o.h * Math.pow(v, 1.35)) / 2, L * v - o.hl), uv: 0.7, color: 0xb59474 }); } b.box('wood', o.hw * 2, o.h, 0.05, { m: xf(0, o.h / 2, o.hl - 0.03), uv: 0.7, color: 0x9c7c60 }); b.add('stripe', new T.BoxGeometry(o.hw * 2, 0.09, 0.02), { m: xf(0, o.h - 0.03, o.hl + 0.01) }); }),
  };
}
function finishGate(scene: T.Scene, m: Record<string, T.Material>) {
  const b = new Batch(), M = onTrack(K.FINISH, 0, 0, 0, false), mats = { ...m, check: new T.MeshStandardMaterial({ map: canvasTex(1024, 128, (c) => { c.fillStyle = '#1b1d22'; c.fillRect(0, 0, 1024, 128); for (let i = 0; i < 64; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#f3ecdc' : '#1b1d22'; c.fillRect(i * 16, j * 14, 16, 14); c.fillRect(i * 16, 100 + j * 14, 16, 14); } c.fillStyle = '#f0a21f'; c.font = '900 66px "Big Shoulders Display Variable", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EMBERLINE   FINISH   EMBERLINE', 512, 66); }), side: T.DoubleSide, roughness: 0.8 }), line: new T.MeshStandardMaterial({ map: canvasTex(512, 64, (c) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#e8e0d0' : '#222'; c.fillRect(i * 16, j * 16, 16, 16); } }), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }) };
  for (const x of [-7.3, 7.3]) for (const z of [-0.3, 0.3]) b.bar('iron', V(x, 0, z).applyMatrix4(M), V(x, 6.4, z).applyMatrix4(M), 0.05);
  b.add('check', new T.PlaneGeometry(14.6, 1.8).rotateY(Math.PI), { m: M.clone().multiply(xf(0, 5.4, -0.32)) }); b.add('check', new T.PlaneGeometry(14.6, 1.8), { m: M.clone().multiply(xf(0, 5.4, -0.29)) }); b.add('line', new T.PlaneGeometry(15, 1.6).rotateX(-Math.PI / 2), { m: M.clone().multiply(xf(0, 0.05, 0)) });
  const g = new T.Group(); b.meshes(mats, g); scene.add(g);
}
/** Deck details in chunks: walkway kerb, parapet and rails. */
function bridgeDeck(b: Batch, s0: number, s1: number) {
  for (const sd of [-1, 1]) {
    const o = (l: [number, number][]) => (sd > 0 ? l : l.map(([t, h]) => [-t, h] as [number, number]).reverse());
    b.add('concrete', strip(s0, s1, 4, () => o([[7.45, -0.02], [7.45, 0.28], [7.85, 0.28], [8.6, 0.28], [8.6, -0.9]]), (s, t) => [t / 3, s / 3]));
    for (const h of [0.55, 0.85, 1.15]) b.add('truss', strip(s0, s1, 4, () => o([[7.62, h], [7.68, h + 0.06], [7.74, h]]), (s, t) => [t, s]));
  }
  for (let s = Math.ceil(s0 / 3) * 3; s < s1; s += 3) for (const sd of [-1, 1]) b.box('truss', 0.07, 0.95, 0.07, { m: onTrack(s, sd * 7.68, 0.72, 0, false) });
}
function bridgeTruss(scene: T.Scene, mats: Record<string, T.Material>) {
  const b = new Batch(); truss(b, (s, x, h) => K.place(s, x, h, V()), K.BRIDGE0, K.BRIDGE1, 32, 8.95, 1, true); const g = new T.Group(); g.name = 'bridge'; b.meshes(mats, g); scene.add(g);
}
/** Steel cantilever truss along any path. P maps (distance, offset, height) to the world. */
function truss(b: Batch, P: (s: number, x: number, h: number) => T.Vector3, S0: number, S1: number, n: number, X: number, k: number, deck: boolean) {
  const L = S1 - S0, t1 = S0 + L * 0.27, t2 = S0 + L * 0.73, bm = (a: T.Vector3, c: T.Vector3, w = 0.42) => b.beam('truss', a, c, w * (deck ? 1 : 1.9), w * (deck ? 1 : 1.9));
  const top = (s: number) => { const d = Math.min(Math.abs(s - t1), Math.abs(s - t2)), mid = s > t1 && s < t2; return (mid ? 11.5 + 27 * Math.pow(1 - clamp(d / (L * 0.23)), 1.7) : 7.5 + 31 * Math.pow(1 - clamp(d / (L * 0.27)), 1.35)) * k; };
  const bot = (s: number) => { const d = Math.min(Math.abs(s - t1), Math.abs(s - t2)); return (-2.4 - 11 * Math.pow(1 - clamp(d / (L * 0.2)), 1.6)) * k; };
  for (let i = 0; i <= n; i++) {
    const s = S0 + (L * i) / n, e = S0 + (L * (i + 1)) / n, h = top(s), d = bot(s);
    for (const x of [-X, X]) {
      bm(P(s, x, d), P(s, x, h), i === Math.round(n * 0.27) || i === Math.round(n * 0.73) ? 0.9 : 0.36);
      if (i < n) { bm(P(s, x, h), P(e, x, top(e)), 0.55); bm(P(s, x, d), P(e, x, bot(e)), 0.5); bm(P(s, x, -0.7), P(e, x, -0.7), 0.5); const up = i % 2 === 0; bm(P(s, x, up ? -0.7 : h), P(e, x, up ? top(e) : -0.7), 0.3); bm(P(s, x, up ? d : -0.7), P(e, x, up ? -0.7 : bot(e)), 0.26); if (h > 20 && deck) bm(P(s, x, h * 0.5), P(e, x, top(e) * 0.5), 0.24); }
    }
    bm(P(s, -X, h), P(s, X, h), 0.36); if (!deck) continue; bm(P(s, -X, -1), P(s, X, -1), 0.5); if (i < n) { bm(P(s, -X, h), P(e, X, top(e)), 0.2); bm(P(s, X, h), P(e, -X, top(e)), 0.2); }
    if (h > 14) for (let y = 8.5; y < h - 3; y += 7) { bm(P(s, -X, y), P(s, X, y), 0.26); bm(P(s, -X, y), P(s, X, Math.min(y + 7, h)), 0.16); }
    else if (h > 7) bm(P(s, -X, 6.6), P(s, X, 6.6), 0.28);
  }
  for (const s of [t1, t2, S0 + 3, S1 - 3]) { const big = s === t1 || s === t2, p = P(s, 0, 0), yb = -14, yt = p.y + (big ? bot(s) : -2.6), a = P(s, -X, 0), c = P(s, X, 0), yaw = Math.atan2(-(c.z - a.z), c.x - a.x); for (const x of [-X, X]) { const o = P(s, x, 0); b.add('concrete', new T.CylinderGeometry(big ? 2.6 : 1.7, big ? 3.8 : 2.2, yt - yb, 4, 1).rotateY(Math.PI / 4), { m: xf(o.x, (yt + yb) / 2, o.z, yaw), uv: 0.2 }); } b.box('concrete', X * 2 + 3, big ? 3 : 2, big ? 4.4 : 3, { m: xf(p.x, yt - 1.5, p.z, yaw), uv: 0.2 }); }
  for (const s of [t1, t2]) for (const x of [-X, X]) { const o = P(s, x, top(s)); b.add('truss', new T.ConeGeometry(0.7 * k, 5 * k, 6), { m: xf(o.x, o.y + 2.4 * k, o.z) }); }
}
/** Everything beyond the verge: valley sides, lake, mountains, far forest. */
function landscape(scene: T.Scene, a: Assets, q: Quality, mats: Record<string, T.Material>, r: () => number, look: Look) {
  const AUTUMN = look.leaves, green = look.pine, end = K.centre(K.LENGTH), x0 = -620, x1 = 760, z1 = 160, z0 = end.z - 420, cs = q.tier === 'lite' ? 16 : q.tier === 'standard' ? 13 : 10, nx = Math.round((x1 - x0) / cs), nz = Math.round((z1 - z0) / cs);
  const nr: { s: number; t: number; d: number }[] = [], H = (x: number, z: number) => { const n = K.nearest(x, z); nr.push(n); const y = K.roadY(n.s), g = K.terrain(n.s, n.t, x, z), cut = n.d < 33 && (K.zoneAt(n.s) !== 'bridge') ? -2.2 * (1 - smooth(26, 40, n.d)) : 0; return y + g + cut; };
  const g = surface(nx, nz, (u, v, p) => { p.set(x0 + (x1 - x0) * u, 0, z1 - (z1 - z0) * v); p.y = H(p.x, p.z); return [p.x / 13, p.z / 13]; });
  const col = new Float32Array(g.attributes.position.count * 3), nn = g.attributes.normal, pp = g.attributes.position; const c = new T.Color(), cr = new T.Color(0x8d8073), cg = new T.Color(green ? 0xffffff : 0x8c6a3a), cw = new T.Color(0xb09a78);
  for (let i = 0; i < pp.count; i++) { const st = 1 - nn.getY(i), y = pp.getY(i); c.copy(cg).lerp(cr, smooth(0.12, 0.35, st)).lerp(cw, 1 - smooth(0.5, 3.5, y)); c.multiplyScalar(0.75 + fbm(pp.getX(i) * 0.02, pp.getZ(i) * 0.02) * 0.6); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new T.BufferAttribute(col, 3)); const land = new T.Mesh(g, a.pbr(look.ground, { color: new T.Color(look.groundTint), fx: { macro: 0.85, macroScale: 0.05 } })); land.receiveShadow = true; land.name = 'land'; scene.add(land);
  // far trees over the valley walls
  const fir: any[] = [], map: any[] = [], tot = Math.round(8500 * q.trees);
  for (let i = 0; i < tot * 2 && fir.length + map.length < tot; i++) { const x = x0 + 20 + r() * (x1 - x0 - 40), z = z0 + 20 + r() * (z1 - z0 - 40), n = K.nearest(x, z); if (n.d < 52 || (K.urban(n.s) > 0.4 && n.d < 46)) continue; const y = K.roadY(n.s) + K.terrain(n.s, n.t, x, z); if (y < 2.2) continue; const k = fbm(x * 0.01 + 5, z * 0.01), f = k > 0.5; (f ? fir : map).push({ x, y, z, s: f ? 12 + r() * 11 : 9 + r() * 7, c: f ? new T.Color().setHSL(green ? 0.3 + r() * 0.06 : 0.24 + r() * 0.07, 0.45, 0.14 + r() * 0.08) : new T.Color(AUTUMN[Math.floor(r() * 8)]).multiplyScalar(0.5) }); }
  // mountains: ridged noise ring around the lake
  const MS = 9000, mn = q.tier === 'lite' ? 96 : q.tier === 'standard' ? 124 : 170, cz = (z0 + z1) / 2 - 500, mh = (x: number, z: number) => { const dx = Math.max(x0 - x, x - x1, 0), dz = Math.max(z0 - 260 - z, z - z1 - 120, 0), d = Math.hypot(dx, dz), k = smooth(60, 1500, d), rd = 1 - Math.abs(fbm(x * 0.0011 + 3, z * 0.0011, 5) * 2 - 1), rr = 1 - Math.abs(fbm(x * 0.0042, z * 0.0042 + 8, 4) * 2 - 1); return -14 + k * (rd * rd * 560 + rr * 95 * rd) - 30 * (1 - k); };
  const mg = surface(mn, mn, (u, v, p) => { p.set((u - 0.5) * MS + 60, 0, cz + (0.5 - v) * MS); p.y = mh(p.x, p.z); return [p.x / 40, p.z / 40]; }), mc = new Float32Array(mg.attributes.position.count * 3), mp = mg.attributes.position, mnm = mg.attributes.normal;
  const f1 = new T.Color(look.far[0]), f2 = new T.Color(look.far[1]), rk = new T.Color(look.far[2]), sd = new T.Color(0xc0a98a);
  for (let i = 0; i < mp.count; i++) { const y = mp.getY(i), st = 1 - mnm.getY(i), n = fbm(mp.getX(i) * 0.006, mp.getZ(i) * 0.006); c.copy(f1).lerp(f2, smooth(0.45, 0.65, n)).lerp(rk, clamp(smooth(0.2, 0.42, st) + smooth(260, 460, y))).lerp(sd, 1 - smooth(1, 9, y)); mc.set([c.r, c.g, c.b], i * 3); }
  mg.setAttribute('color', new T.BufferAttribute(mc, 3)); const mm = new T.Mesh(mg, patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.7 }), { macro: 0.55, macroScale: 0.012 })); mm.name = 'mountains'; scene.add(mm);
  for (let i = 0; i < 5200 * q.trees; i++) { const an = r() * 6.28, d = 900 + r() * 1700, x = 60 + Math.cos(an) * d, z = cz + 400 + Math.sin(an) * d * 1.1, y = mh(x, z); if (y < 3 || y > 330) continue; fir.push({ x, y: y - 1, z, s: 15 + r() * 15, c: r() < 0.72 ? new T.Color().setHSL(0.25 + r() * 0.06, 0.4, 0.11 + r() * 0.07) : new T.Color(AUTUMN[Math.floor(r() * 8)]).multiplyScalar(0.4) }); }
  scene.add(farTrees('fir', fir, q.msaa > 0), farTrees(green ? 'round' : 'maple', map, q.msaa > 0));
  // lake
  const nT = canvasTex(256, 256, (x) => { const im = x.createImageData(256, 256), h = (i: number, j: number) => { const w = (v: number) => ((v % 256) + 256) % 256; let s = 0; for (const [fx, fy, k, p] of [[3, 5, 1, 0], [7, -4, 0.7, 2], [-11, 9, 0.5, 1], [17, 13, 0.32, 4], [-23, 19, 0.22, 3], [31, -29, 0.14, 5]]) s += k * Math.sin(((w(i) * fx + w(j) * fy) / 256) * 6.28318 + p); return s; }; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const dx = h(i + 1, j) - h(i - 1, j), dy = h(i, j + 1) - h(i, j - 1), o = (j * 256 + i) * 4; im.data[o] = 128 - dx * 90; im.data[o + 1] = 128 - dy * 90; im.data[o + 2] = 235; im.data[o + 3] = 255; } x.putImageData(im, 0, 0); }, false);
  nT.wrapS = nT.wrapT = T.RepeatWrapping; nT.repeat.set(170, 170); nT.anisotropy = q.aniso;
  const lm2 = new T.MeshStandardMaterial({ color: look.water, roughness: 0.16, metalness: 0.3, normalMap: nT, normalScale: new T.Vector2(0.3, 0.3), envMapIntensity: look.lake });
  lm2.onBeforeCompile = (s) => { // three drifting scales so no single wave tile can be seen, flattened with distance
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `vec2 wu = vNormalMapUv; mat2 wr = mat2(.8,.6,-.6,.8);
      vec3 mapN = (texture2D(normalMap, wu).xyz + texture2D(normalMap, wr*wu*.283+.31).xyz*1.3 + texture2D(normalMap, wr*wr*wu*.071-.17).xyz*1.2)/3.5*2.-1.;
      mapN.xy *= normalScale * 1.9 / (1. + vFogDepth*.0022); normal = normalize( tbn * mapN ); roughnessFactor = min(1., roughnessFactor + .3*smoothstep(80., 1100., vFogDepth));`); };
  const lake = new T.Mesh(new T.PlaneGeometry(MS, MS).rotateX(-Math.PI / 2), lm2); lake.position.set(60, 0, cz); lake.name = 'lake'; scene.add(lake);
  void a; void lerp; return nT;
}
