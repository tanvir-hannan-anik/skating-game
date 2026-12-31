import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { U, patch } from '../core/assets';
import { LOOK, LOOK_GLSL } from '../core/display';
import { clamp, fbm, lerp, noise2, rng, smooth } from '../core/noise';
import type { Quality } from '../core/quality';
import { TOON, toon, type ToonKind } from '../core/toon';
import type { Look } from '../core/weather';
import { Grove, leafTex, type Spot, type TreeKit } from '../world/trees';
import { freeze, obstacleYard, onTrack, softBlob, strip, stripeMat, type RaceScene } from './scenery';
import type { RaceSim } from './sim';
import * as K from './track';
/** Shared workshop of the painted roads (coast, mesa, riyadh): flat-shaded geometry in vertex colours, few draw calls, nothing to download but the sky. */
export const CH = 120, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), C = (h: string) => new T.Color(h);
export type Tint = (x: number, y: number, z: number, ny: number, i: number) => T.Color;
export interface Ball { c: T.Vector3; r: T.Vector3 }
export const seasonOf = (l: Look) => l.tone ?? (l.rain ? 'rain' : l.pine ? 'clear' : 'autumn');
export const tint = (g: T.BufferGeometry, f: Tint) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i), i); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(c, 3)); return g; };
/** Pads and puffs: squashed, lumpy balls with a few loose leaves standing off the outline. Solid geometry, so nothing is drawn twice through transparent texture. */
export function puffs(balls: Ball[], detail: number, sprigs: number, seed: number, trunk?: T.BufferGeometry, bark?: T.Color) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], r = rng(seed), box = new T.Box3(); for (const b of balls) box.expandByPoint(b.c); const mid = box.getCenter(V()), n = V(), p = V(), q = V();
  const put = (at: T.Vector3, nn: T.Vector3, k: number) => { pos.push(at.x, at.y, at.z); nor.push(nn.x, nn.y, nn.z); col.push(k, k, k); uv.push(0, 0); };
  const g = new T.IcosahedronGeometry(1, detail).attributes.position;
  balls.forEach((b, bi) => {
    const skin = (d: T.Vector3) => { const k = 1 + (noise2(d.x * 2.6 + bi * 7 + 20, d.y * 2.6 + d.z * 2.1 + 20) - 0.5) * 0.42; return p.copy(d).multiplyScalar(k).multiply(b.r).add(b.c); }, dir = (d: T.Vector3) => n.copy(d).divide(b.r).normalize().addScaledVector(q.copy(b.c).sub(mid).normalize(), 0.35).normalize();
    const d = V(); for (let i = 0; i < g.count; i++) { d.fromBufferAttribute(g, i); put(skin(d), dir(d), 0.86 + 0.14 * smooth(-0.6, 0.5, d.y)); }
    for (let i = 0; i < sprigs / balls.length; i++) { const a = r() * 6.28, y = r() * 1.5 - 0.6, h = Math.sqrt(Math.max(0, 1 - y * y)); d.set(Math.cos(a) * h, clamp(y, -1, 1), Math.sin(a) * h).normalize(); const at = skin(d).clone(), nn = dir(d).clone(), t = V(-d.z, 0.2, d.x).normalize(), s = 0.13 + r() * 0.13, tip = at.clone().addScaledVector(d, 0.2 + r() * 0.26).addScaledVector(t, (r() - 0.5) * 0.3); put(at.clone().addScaledVector(t, -s), nn, 0.95); put(at.clone().addScaledVector(t, s), nn, 0.95); put(tip, nn, 1); }
  });
  return crown({ pos, nor, col, uv }, trunk, bark);
}
/** Packs leaves and trunk into one mesh. uv.x marks the trunk, which keeps its own colour (see toon.ts). */
export function crown(l: { pos: number[]; nor: number[]; col: number[]; uv: number[] }, trunk?: T.BufferGeometry, bark?: T.Color) {
  if (trunk) { const t = trunk.index ? trunk.toNonIndexed() : trunk, tp = t.attributes.position, tn = t.attributes.normal; for (let i = 0; i < tp.count; i++) { l.pos.push(tp.getX(i), tp.getY(i), tp.getZ(i)); l.nor.push(tn.getX(i), tn.getY(i), tn.getZ(i)); l.col.push(bark!.r, bark!.g, bark!.b); l.uv.push(1, 0); } }
  const o = new T.BufferGeometry(); for (const [k, a, w] of [['position', l.pos, 3], ['normal', l.nor, 3], ['color', l.col, 3], ['uv', l.uv, 2]] as const) o.setAttribute(k, new T.Float32BufferAttribute(a, w)); return o;
}
export function limb(b: Batch, pts: T.Vector3[], r0: number, r1: number, seg: number) { for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], B = pts[i], L = A.distanceTo(B), k = (j: number) => lerp(r0, r1, j / (pts.length - 1)), m = new T.Matrix4().compose(A.clone().lerp(B, 0.5), new T.Quaternion().setFromUnitVectors(V(0, 1), B.clone().sub(A).normalize()), V(1, 1, 1)); b.add('w', new T.CylinderGeometry(k(i), k(i - 1), L * 1.04, seg, 1, true), { m }); } }
export const landAt = (s: number, t: number) => { const p = K.place(s, t, 0, V()); return K.terrain(s, t, p.x, p.z) - K.bank(s) * clamp(t, -12, 12); };

export interface Base { road: string; lit: [number, number, number]; dark: [number, number, number]; ridge: [string, string][] }
export class Cel {
  mats: Record<string, T.Material>; chunks: { g: T.Group; s: number; fine?: T.Group }[] = []; groves: Grove[] = []; private lawns: { m: T.InstancedMesh; s: number }[] = []; private hedges: { m: T.InstancedMesh; s: number; near: T.BufferGeometry; far: T.BufferGeometry }[] = []; kit!: TreeKit; /** never draw road pieces further than this */ reach = 1e9; private r = rng(5);
  constructor(readonly scene: T.Scene, readonly q: Quality, readonly look: Look, readonly P: Base, land: ToonKind) {
    const key = new T.Color(look.key); TOON.uKey.value = ((key.r + key.g + key.b) / 3) * look.keyI / Math.PI; TOON.uLit.value.set(...P.lit); TOON.uDark.value.set(...P.dark); TOON.uDrift.value = look.cloud; TOON.uGlow.value = look.rain ? 0.6 : look.pine ? 0 : 1;
    const white = new T.DataTexture(new Uint8Array(16).fill(255), 2, 2); white.needsUpdate = true; const lift = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    this.mats = {
      road: toon(patch(new T.MeshLambertMaterial({ color: P.road, map: white, vertexColors: true }), { wet: 'road' }), 'road'), paint: this.lam(lift, 'paint'), ground: this.lam({}, land), solid: this.lam(), leaf: this.lam({ side: T.DoubleSide }, 'leaf'),
      // names the shared obstacle models ask for
      wood: this.lam({ color: '#c98d54' }), coat: this.lam(), stripe: toon(new T.MeshLambertMaterial({ map: (stripeMat() as T.MeshStandardMaterial).map }), 'flat'),
    };
  }
  lam(o: T.MeshLambertMaterialParameters = {}, kind: ToonKind = 'flat') { return toon(new T.MeshLambertMaterial({ vertexColors: true, ...o }), kind); }
  /** Build the road piece by piece; each piece is hidden as one when it is behind or far ahead. */
  each(f: (c0: number, c1: number, b: Batch, g: T.Group, fine: Batch) => void) { for (let c0 = -60; c0 < K.LENGTH; c0 += CH) { const c1 = Math.min(c0 + CH, K.LENGTH), g = new T.Group(), b = new Batch(), small = new Batch(), fine = new T.Group(), slot: Cel['chunks'][0] = { g, s: c0 }; this.chunks.push(slot); this.scene.add(g); f(c0, c1, b, g, small); if (small.parts.size) { small.meshes(this.mats, fine, { cast: () => false, receive: true }); g.add(fine); slot.fine = fine; } b.meshes(this.mats, g, { cast: (k) => !['road', 'paint', 'ground', 'sea', 'glow', 'bulb', 'lamp', 'sign'].includes(k), receive: true }); } }
  asphalt(b: Batch, c0: number, c1: number) { b.add('road', strip(c0, c1, 4, () => [-7.9, -4, 0, 4, 7.9].map((t) => [t, 0.035 * (1 - (t / 7.9) ** 2)] as [number, number]), (s, t) => [t / 4, s / 4])); }
  line(b: Batch, col: string, t0: number, w: number, s0: number, s1: number) { b.add('paint', strip(s0, s1, 4, () => [t0 - w / 2, t0 + w / 2].map((t) => [t, 0.035 * (1 - (t0 / 7.9) ** 2) + 0.006] as [number, number]), (s, t) => [t, s]), { color: C(col) }); }
  dashes(b: Batch, col: string, c0: number, c1: number, w = 0.11) { for (let s = Math.ceil(c0 / 12) * 12; s < c1 - 3; s += 12) for (const t of [-3.7, 3.7]) this.line(b, col, t, w, s, s + 3.4); }
  /** The land on one side, from the verge (t = first column) outward. */
  land(b: Batch, c0: number, c1: number, sd: number, cols: number[], edge: (s: number, t: number) => number, col: (at: number, y: number, ny: number, s: number) => T.Color) {
    const l = sd > 0 ? cols : cols.slice().reverse().map((t) => -t), W = l.length, last = cols[cols.length - 1], n = Math.max(1, Math.round((c1 - c0) / 5)); b.add('ground', tint(strip(c0, c1, 5, (s) => l.map((t) => { const at = Math.abs(t); return [t, at < 8 ? -0.01 : at < 10 ? 0.02 : at === last ? edge(s, t) : landAt(s, t)]; }), (s, t) => [t, s]), (_x, y, _z, ny, i) => col(Math.abs(l[i % W]), y, ny, c0 + ((c1 - c0) * Math.floor(i / W)) / n)));
  }
  box(b: Batch, w: number, h: number, d: number, m: T.Matrix4, col: string | T.Color) { b.box('solid', w, h, d, { m, color: typeof col === 'string' ? C(col) : col }); }
  trees(g: T.Group, c0: number, spots: Spot[]) { const mid = K.place(c0 + CH / 2, 0, 0, V()), h = K.heading(c0 + CH / 2), f = V(Math.sin(h), 0, -Math.cos(h)), half: Spot[][] = [[], []]; for (const sp of spots) half[V().setFromMatrixPosition(sp.m).sub(mid).dot(f) > 0 ? 1 : 0].push(sp); for (const l of half) if (l.length) { const gv = new Grove(this.kit, l, this.q.lod > 0, true); this.groves.push(gv); g.add(gv.g); } }
  shrubs(g: T.Group, c0: number, l: Spot[], near: T.BufferGeometry, far: T.BufferGeometry) { if (!l.length) return; const m = new T.InstancedMesh(near, this.mats.leaf, l.length); l.forEach((x, i) => { m.setMatrixAt(i, x.m); m.setColorAt(i, x.c); }); m.castShadow = this.q.tier !== 'lite'; m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); this.hedges.push({ m, s: c0, near, far }); }
  blades(g: T.Group, c0: number, geo: T.BufferGeometry, mat: T.Material, count: number, out = 19, least = 0.5, from = 8.8) { const M: T.Matrix4[] = [], r = this.r; for (let i = 0; i < count * 2 && M.length < count; i++) { const s = c0 + r() * CH, t = (r() < 0.5 ? -1 : 1) * (from + Math.pow(r(), 1.7) * out); if (K.hasWalk(s)) continue; const p = K.place(s, t, 0, V()), clump = noise2(p.x * 0.22, p.z * 0.22); if (clump < least) continue; M.push(onTrack(s, t, landAt(s, t) - 0.02, r() * 6.28, false).scale(V(1, 1, 1).multiplyScalar(0.6 + clump * 0.75))); } if (!M.length) return; const m = new T.InstancedMesh(geo, mat, M.length); M.forEach((x, i) => m.setMatrixAt(i, x)); m.receiveShadow = true; m.computeBoundingSphere(); m.name = 'blades'; g.add(m); this.lawns.push({ m, s: c0 }); }
  /** Poles with sagging wires along one side. */
  poles(b: Batch, c0: number, c1: number, t: number, o: { wood: string; cap: string; wire: string; tank?: string; every?: number }) {
    const E = o.every ?? 48, wire = C(o.wire), head = (s: number, x: number, h: number) => V(x, h, 0).applyMatrix4(onTrack(s, t, landAt(s, t), 0, false)); for (let s = Math.ceil(c0 / E) * E; s < c1; s += E) { if (K.hasWalk(s)) continue; const m = onTrack(s, t, landAt(s, t), 0, false).multiply(xf(0, 0, 0, 0, 0, (noise2(s, 3) - 0.5) * 0.06)); b.cyl('solid', 0.13, 0.19, 9.8, 7, { m: m.clone().multiply(xf(0, 4.7, 0)), color: C(o.wood) }); for (const [h, w] of [[9, 2.4], [8.1, 1.8]]) { this.box(b, w, 0.14, 0.13, m.clone().multiply(xf(0, h, 0)), o.wood); for (const x of [-1, 1]) this.box(b, 0.1, 0.2, 0.1, m.clone().multiply(xf((x * w) / 2.2, h + 0.16, 0)), o.cap); } if (o.tank) b.cyl('solid', 0.21, 0.21, 0.66, 8, { m: m.clone().multiply(xf(-0.34, 7.1, 0)), color: C(o.tank) });
      if (s + E < K.LENGTH - 20 && !K.hasWalk(s + E)) for (const [h, w] of [[9.24, 2.4], [8.34, 1.8]]) for (const x of [-1, 1]) { const A = head(s, (x * w) / 2.2, h), B = head(s + E, (x * w) / 2.2, h); let pv = A; for (let i = 1; i <= 6; i++) { const k = i / 6, c = A.clone().lerp(B, k); c.y -= Math.sin(k * Math.PI) * 1.05; b.bar('solid', pv, c, 0.018, 3, { color: wire }); pv = c; } } }
  }
  /** Road that carries on past the end of the course, straight to the horizon, so nothing stops in mid-air. */
  runout(b: Batch, len: number, marks: [string, number, number][], verge: T.Color) {
    const e = K.centre(K.LENGTH), y0 = K.roadY(K.LENGTH), flat = (key: string, t0: number, t1: number, h: number, color?: T.Color) => b.add(key, surface(1, 24, (u, v, p) => { const z = e.z - v * len; p.set(e.x + t0 + (t1 - t0) * u, Math.max(y0 + h - v * len * 0.004, K.plain(z) + 0.4 + h), z); return [(t0 + (t1 - t0) * u) / 4, (K.LENGTH + v * len) / 4]; }), { color });
    flat('road', -7.9, 7.9, 0); for (const [col, t, w] of marks) flat('paint', t - w / 2, t + w / 2, 0.03, C(col)); for (const s of [-1, 1]) flat('ground', s > 0 ? 7.8 : -60, s > 0 ? 60 : -7.8, -0.1, verge);
  }
  /** Open country beyond the strip beside the road; it falls away with the hill (track.ts, plain). */
  plain(b: Batch, near: T.Color, far: T.Color) { const c = new T.Color(); b.add('ground', tint(surface(28, K.winding ? 170 : 90, (u, v, p) => { const x = (u - 0.5) * 6400, z = 900 - v * 6600; p.set(x, K.plain(z), z); return [x, z]; }), (x, _y, z) => c.copy(near).lerp(far, 0.55 * smooth(0.42, 0.62, fbm(x * 0.0016 + 9, z * 0.0016 + 40, 3))))); }
  /** Paint for things too far away for the haze to be worked out: it is mixed into their colours. */
  distant() { const wild = K.winding, rm = new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide }); rm.onBeforeCompile = (s) => { Object.assign(s.uniforms, LOOK, { tBrush: TOON.tBrush, uLit: TOON.uLit }); if (wild) { /* wooded or rocky slopes instead of flat paper shapes */ s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRP=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRP; uniform sampler2D tBrush; uniform vec3 uLit;').replace('#include <color_fragment>', '#include <color_fragment>\n { float an=atan(vRP.z,vRP.x)*11.459; vec2 q=vec2(an,vRP.y*.013); float a=texture2D(tBrush,q).a, b=texture2D(tBrush,q*3.3+.4).a, c=texture2D(tBrush,vec2(an*.27+vRP.y*.003,vRP.y*.004)).g; diffuseColor.rgb*=(.74+.52*smoothstep(.3,.7,a*.6+b*.4))*(.82+.36*smoothstep(.38,.62,c)); diffuseColor.rgb*=mix(vec3(1.),uLit,.8); }'); } s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LOOK_GLSL}`).replace('#include <opaque_fragment>', 'outgoingLight=onScreen(outgoingLight);\n#include <opaque_fragment>'); }; rm.customProgramCacheKey = () => (wild ? 'ridge2' : 'ridge'); return rm; }
  /** Hazy ranges that stay on the horizon wherever you are. */
  ridges(shape: (i: number, k: number, N: number) => number, foot = -30) {
    const hb = new Batch(), N = K.winding ? 420 : 150, c = new T.Color(); this.P.ridge.forEach(([lo, hi], i) => { const R = 1500 + i * 380, A = C(lo), B = C(hi); hb.add('r', tint(surface(N, 3, (u, v, p) => { const k = Math.round(u * N) % N, an = -(k / N) * 6.2832, h = shape(i, k, N); p.set(Math.cos(an) * R, [foot, 4, 0.6 * h, h][Math.round(v * 3)], Math.sin(an) * R); }), (_x, _y, _z, _n, k) => c.copy(B).lerp(A, Math.floor(k / (N + 1)) / 3))); });
    const rm = this.distant();
    const ring = new T.Mesh(hb.merged().get('r')!, rm); ring.frustumCulled = false; ring.name = 'ridges'; this.scene.add(ring); return ring;
  }
  /** Far scenery that is always present: one mesh per material. */
  fixed(b: Batch, name: string) { const g = new T.Group(); g.name = name; b.meshes(this.mats, g, { cast: () => false, receive: false }); freeze(g); this.scene.add(g); }
  done(sim: RaceSim, clock: () => number, ring: T.Mesh, ringY: (z: number) => number): RaceScene {
    const this2 = this, strong = this.q.tier === 'high' || this.q.tier === 'ultra', tiny = new Set<T.Object3D | undefined>(this.chunks.map((c) => c.fine)), { chunks, q, groves, lawns, hedges, scene } = this, yard = obstacleYard(scene, this.mats, clock); yard.relay(sim.obs); const own = new Set<T.Object3D>(chunks.map((c) => c.g));
    const NOREF = new Set(['road', 'paint', 'sea', 'blades']); scene.traverse((o) => { const m = o as T.InstancedMesh; if (!m.isMesh || NOREF.has(m.name) || (m.parent && tiny.has(m.parent)) || (m.isInstancedMesh && !own.has(m.parent!))) return; m.layers.enable(1); }); // groves pick their own mirror stand-in
    for (const c of chunks) freeze(c.g);
    return {
      obstacles: yard.obstacles, blob: softBlob(), leafT: leafTex(), relay: yard.relay,
      near(s, range) { const hid = chunks.filter((c) => c.g.visible && c.s > s + range); for (const c of hid) c.g.visible = false; return () => { for (const c of hid) c.g.visible = true; }; },
      update(_dt, cam, s) {
        const view = Math.min(this2.reach, Math.max(q.view, 520)); for (const c of chunks) { c.g.visible = c.s + CH > s - 45 && c.s < s + view; if (c.fine) c.fine.visible = c.s + CH > s - 10 && c.s < s + 55; } ring.position.set(cam.x, ringY(cam.z), cam.z);
        U.lawn.value = q.lawn; for (const l of lawns) l.m.visible = l.s + CH > s - 12 && l.s < s + q.lawn; for (const h of hedges) { const near = h.s + CH > s - 20 && h.s < s + 60; h.m.geometry = near ? h.near : h.far; h.m.castShadow = near && (K.winding ? strong : q.tier !== 'lite'); }
        for (const gv of groves) gv.update(cam, q.lod, Math.min(q.shadowDist, 120), clamp(q.card, 80, 260), q.lod > 60 ? 110 : 35); yard.update(s);
      },
    };
  }
}
