import * as T from 'three';
import { Batch, outward, surface as raw, xf } from '../core/geo';
import type { CarKind } from '../race/sim';
import { CAR_DIMS } from '../race/sim';
import { clamp, smooth } from '../core/noise';
import { toon } from '../core/toon';

/** side silhouettes: [z, height] from tail (-1) to nose (+1), z normalised to half length, heights in metres */
interface Spec { belt: [number, number][]; roof?: [number, number][]; clr: number; wheel: number; ax: [number, number]; box?: boolean }
/** `classic` is a long, square eighties saloon; the police drive the same one. They only appear in the city. */
export type AnyCar = CarKind | 'classic' | 'police';
const BOXY: Spec = { belt: [[-1, 0.72], [-0.985, 0.98], [-0.5, 1.02], [0.24, 1.0], [0.6, 0.97], [0.975, 0.9], [1, 0.62]], roof: [[-0.58, 1.0], [-0.42, 1.38], [-0.15, 1.44], [0.06, 1.42], [0.28, 0.98]], clr: 0.24, wheel: 0.34, ax: [-0.6, 0.62] };
const DIMS: Record<AnyCar, [number, number, number]> = { ...CAR_DIMS, classic: [2.65, 0.98, 1.46], police: [2.65, 0.98, 1.46] };
const S: Record<AnyCar, Spec> = {
  classic: BOXY, police: BOXY,
  sedan: { belt: [[-1, 0.74], [-0.96, 0.92], [-0.6, 0.98], [0.3, 0.95], [0.62, 0.88], [0.93, 0.74], [1, 0.56]], roof: [[-0.7, 0.96], [-0.42, 1.38], [-0.18, 1.45], [0.06, 1.42], [0.44, 0.93]], clr: 0.2, wheel: 0.33, ax: [-0.6, 0.62] },
  hatch: { belt: [[-1, 0.72], [-0.97, 0.95], [-0.6, 1.0], [0.32, 0.96], [0.64, 0.88], [0.93, 0.74], [1, 0.55]], roof: [[-0.96, 0.98], [-0.8, 1.42], [-0.35, 1.5], [0.06, 1.45], [0.46, 0.94]], clr: 0.19, wheel: 0.32, ax: [-0.64, 0.64] },
  suv: { belt: [[-1, 0.78], [-0.98, 1.08], [-0.6, 1.14], [0.34, 1.1], [0.66, 1.04], [0.95, 0.92], [1, 0.62]], roof: [[-0.97, 1.1], [-0.88, 1.68], [-0.4, 1.78], [0.06, 1.72], [0.42, 1.08]], clr: 0.27, wheel: 0.38, ax: [-0.62, 0.62] },
  van: { belt: [[-1, 0.8], [-0.99, 1.2], [-0.6, 1.22], [0.5, 1.16], [0.74, 1.08], [0.96, 0.86], [1, 0.6]], roof: [[-0.99, 1.2], [-0.96, 2.05], [-0.4, 2.15], [0.36, 2.08], [0.68, 1.12]], clr: 0.24, wheel: 0.34, ax: [-0.6, 0.66] },
  pickup: { belt: [[-1, 0.8], [-0.99, 1.08], [-0.3, 1.1], [0.34, 1.1], [0.66, 1.04], [0.95, 0.94], [1, 0.62]], roof: [[-0.26, 1.08], [-0.2, 1.74], [0.0, 1.84], [0.16, 1.78], [0.44, 1.06]], clr: 0.3, wheel: 0.4, ax: [-0.6, 0.63] },
  taxi: { belt: [[-1, 0.74], [-0.96, 0.92], [-0.6, 0.98], [0.3, 0.95], [0.62, 0.88], [0.93, 0.74], [1, 0.56]], roof: [[-0.7, 0.96], [-0.42, 1.38], [-0.18, 1.45], [0.06, 1.42], [0.44, 0.93]], clr: 0.2, wheel: 0.33, ax: [-0.6, 0.62] },
  bus: { belt: [[-1, 1.0], [-0.995, 1.42], [0, 1.42], [0.985, 1.42], [1, 1.0]], roof: [[-0.995, 1.4], [-0.98, 2.95], [0, 3.05], [0.965, 2.95], [0.99, 1.4]], clr: 0.32, wheel: 0.48, ax: [-0.55, 0.62], box: true },
};
const surface = (...a: Parameters<typeof raw>) => outward(raw(...a));
const samp = (p: [number, number][], z: number) => { if (z <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (z <= p[i][0]) { const k = (z - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (k * k * (3 - 2 * k) * 0.5 + k * 0.5); } return p[p.length - 1][1]; };
const cache = new Map<AnyCar, Map<string, T.BufferGeometry>>();

function build(kind: AnyCar, lite = false) {
  const s = S[kind], [hl, hw, H] = DIMS[kind], b = new Batch(), nz = lite ? 18 : 44, sec = lite ? 8 : 22, r = s.wheel;
  const width = (z: number) => hw * (s === BOXY ? 1 - 0.05 * z ** 4 - 0.02 * smooth(0.9, 1, Math.abs(z)) : s.box ? 1 - 0.03 * smooth(0.97, 1, Math.abs(z)) : 1 - 0.13 * Math.pow(Math.abs(z), 4) - 0.06 * smooth(0.9, 1, Math.abs(z)));
  const sill = (z: number) => { let y = s.clr + 0.1 * smooth(0.86, 1, Math.abs(z)); for (const a of s.ax) { const d = (z - a) * hl, R = r + 0.075; if (Math.abs(d) < R) y = Math.max(y, r + Math.sqrt(R * R - d * d)); } return y; };
  // lower body: rounded section with tumblehome, wheel arches cut by raising the sill line
  b.add('paint', surface(sec, nz, (u, v, p) => {
    const z = -1 + 2 * v, w = width(z), top = samp(s.belt, z), a = Math.PI * u, x = -Math.cos(a), side = Math.pow(Math.abs(x), 0.32) * Math.sign(x), up = Math.pow(Math.sin(a), s.box ? 0.2 : 0.42), lo = Math.min(sill(z), top - 0.02);
    p.set(-side * w * (1 - 0.05 * up * up), lo + (top - lo) * up, z * hl);
  }));
  for (const e of [-1, 1]) b.add('paint', surface(sec, 3, (u, v, p) => { const z = e, w = width(z), top = samp(s.belt, z), a = Math.PI * u, x = -Math.cos(a), side = Math.pow(Math.abs(x), 0.32) * Math.sign(x), up = Math.pow(Math.sin(a), s.box ? 0.2 : 0.42), lo = sill(z), k = v; p.set(-e * side * w * (1 - 0.05 * up * up) * (1 - k), (lo + (top - lo) * up) * (1 - k) + ((lo + top) / 2) * k, e * (hl + 0.045 * Math.sin((k * Math.PI) / 2))); }));
  // greenhouse: glass shell with a painted roof cap and pillars
  if (s.roof) {
    const z0 = s.roof[0][0], z1 = s.roof[s.roof.length - 1][0], cab = (u: number, z: number, o: number, p: T.Vector3) => { const top = samp(s.roof!, z), bot = samp(s.belt, z) - 0.06, a = Math.PI * u, x = -Math.cos(a), up = Math.pow(Math.sin(a), s.box ? 0.22 : 0.5), sd = Math.pow(Math.abs(x), 0.38) * Math.sign(x), h = Math.max(0, top - bot) * up; p.set(-sd * (width(z) * 0.965 - h * (s.box ? 0.03 : 0.22) + o), bot + h + o, z * hl); };
    b.add('glass', surface(lite ? 8 : 18, lite ? 9 : 26, (u, v, p) => cab(u, z0 + (z1 - z0) * v, 0, p)));
    const pr = s.roof[1][0], pf = s.roof[s.roof.length - 2][0]; b.add('paint', surface(lite ? 5 : 12, lite ? 4 : 10, (u, v, p) => cab(0.235 + 0.53 * u, pr + (pf - pr) * v, 0.012, p)));
    const pil = (z: number, w: number) => { for (const k of [0, 1]) b.add('paint', surface(4, 1, (u, v, p) => cab(k ? 0.77 + 0.2 * u : 0.03 + 0.2 * u, z + (v - 0.5) * w, 0.013, p))); };
    const n = s.box ? 7 : 3; for (let i = 0; i < n; i++) pil(pr + 0.02 + ((pf - pr - 0.04) * i) / (n - 1), (s.box ? 0.12 : 0.075) / hl);
    if (kind === 'van') b.add('paint', surface(14, 8, (u, v, p) => cab(0.02 + 0.96 * u, -0.96 + 0.98 * v, 0.016, p)));
  }
  if (kind === 'pickup') { b.box('dark', hw * 1.62, 0.05, hl * 0.66, { m: xf(0, 0.74, -hl * 0.64) }); for (const x of [-1, 1]) b.box('dark', 0.05, 0.05, hl * 0.68, { m: xf(x * hw * 0.88, 1.12, -hl * 0.64) }); }
  if (kind === 'taxi') { b.box('signlit', 0.62, 0.17, 0.2, { m: xf(0, 1.56, -0.15) }); }
  // dark underbody, bumpers, grille, trim, mirrors, plates
  b.box('dark', hw * 1.72, 0.3, hl * 1.86, { m: xf(0, s.clr + 0.14, 0) }); const ny = samp(s.belt, 1);
  b.box('dark', hw * 1.5, 0.17, 0.1, { m: xf(0, s.clr + 0.22, hl + 0.015) }); b.box('dark', hw * 1.5, 0.17, 0.1, { m: xf(0, s.clr + 0.22, -hl - 0.015) }); b.box('dark', hw * 0.92, 0.13, 0.05, { m: xf(0, ny - 0.03, hl + 0.035) });
  b.box('chrome', hw * 0.94, 0.022, 0.055, { m: xf(0, ny + 0.045, hl + 0.034) }); for (const e of [-1, 1]) b.box('plate', 0.46, 0.11, 0.02, { m: xf(0, s.clr + 0.26, e * (hl + 0.07)) });
  for (const x of [-1, 1]) {
    b.box('paint', 0.17, 0.12, 0.09, { m: xf(x * (hw + 0.09), samp(s.belt, 0.36) + 0.11, hl * (s.box ? 0.96 : 0.36)) }); if (!s.box) b.box('chrome', 0.02, 0.025, 0.16, { m: xf(x * hw * 0.985, samp(s.belt, 0) - 0.16, 0.05 * hl) });
    b.box('dark', 0.012, 0.42, 0.012, { m: xf(x * hw * 0.995, samp(s.belt, 0) - 0.3, hl * 0.33) });
    b.box('head', 0.36, 0.13, 0.07, { m: xf(x * hw * 0.69, ny + (s.box ? -0.25 : 0.03), hl - 0.0, x * 0.3) }); b.box('tail', 0.32, 0.15, 0.06, { m: xf(x * hw * 0.72, samp(s.belt, -1) + 0.03, -hl - 0.012, -x * 0.22) });
    b.box(x > 0 ? 'blinkL' : 'blinkR', 0.1, 0.09, 0.09, { m: xf(x * hw * 0.93, ny + (s.box ? -0.25 : 0.02), hl - 0.04) }); b.box(x > 0 ? 'blinkL' : 'blinkR', 0.09, 0.1, 0.07, { m: xf(x * hw * 0.93, samp(s.belt, -1) + 0.03, -hl + 0.02) });
  }
  const out = b.merged();
  const w = new Batch(); if (lite) { w.cyl('tyre', r, r, 0.22, 14, { m: xf(0, 0, 0, 0, 0, Math.PI / 2) }); w.cyl('chrome', r * 0.62, r * 0.62, 0.235, 10, { m: xf(0, 0, 0, 0, 0, Math.PI / 2) }); for (const [k, g] of w.merged()) out.set('w_' + k, g); return out; }
  w.add('tyre', new T.TorusGeometry(r - 0.075, 0.085, 10, 26).rotateY(Math.PI / 2).scale(1.35, 1, 1)); w.add('tyre', new T.CylinderGeometry(r - 0.05, r - 0.05, 0.2, 24).rotateZ(Math.PI / 2));
  w.add('chrome', new T.CylinderGeometry(r * 0.64, r * 0.64, 0.215, 24, 1, true).rotateZ(Math.PI / 2)); for (let i = 0; i < 5; i++) for (const x of [-1, 1]) w.box('chrome', 0.02, r * 1.2, 0.055, { m: xf(x * 0.105, 0, 0, 0, (i * Math.PI) / 5) }); w.cyl('chrome', 0.05, 0.05, 0.23, 10, { m: xf(0, 0, 0, 0, 0, Math.PI / 2) });
  for (const [k, g] of w.merged()) out.set('w_' + k, g); return out;
}
const PAINT = [0x9c1f1a, 0x1c3a5e, 0xd8d5cd, 0x23262a, 0x5d6b70, 0x7c4a22, 0x2f4a3c, 0xb8b2a4, 0x54171c];
const shared = {
  glass: new T.MeshStandardMaterial({ color: 0x0c1116, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.7 }), dark: new T.MeshStandardMaterial({ color: 0x111214, roughness: 0.75 }), chrome: new T.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.22 }),
  tyre: new T.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 }), plate: new T.MeshStandardMaterial({ color: 0xe9e2c9, roughness: 0.6 }), head: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 5 }), signlit: new T.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 1.6 }),
};
const tailOff = new T.MeshStandardMaterial({ color: 0x5a0a08, emissive: 0xff1a0c, emissiveIntensity: 1.3, roughness: 0.3 }), tailOn = new T.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff1a0c, emissiveIntensity: 7 }), bOff = new T.MeshStandardMaterial({ color: 0x7a3a0a, roughness: 0.4 }), bOn = new T.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a10, emissiveIntensity: 7 });

/** `full`: every part with its own material, for strong graphics chips. `lean`: one mesh for the body, one per axle and the glass. `cel`: the same in flat tones. A full car is 23 draw calls, a lean one 5. */
export type CarStyle = 'full' | 'lean' | 'cel';
const FLAT: Record<string, number> = { glass: 0x232c3d, dark: 0x1b1c22, chrome: 0xc2c8d2, plate: 0xe9e2c9, head: 0xfff6dc, signlit: 0xffd27a, tail: 0xb3231a, blinkL: 0xc8741e, blinkR: 0xc8741e, tyre: 0x202027 }, lean = new Map<string, { body: T.BufferGeometry; glass?: T.BufferGeometry; axle: T.BufferGeometry }>();
const leanMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }); let celMat: T.Material | undefined;
function leanGeo(kind: CarKind, paint: number, cel: boolean, geo: Map<string, T.BufferGeometry>) {
  const key = `${kind}${paint}${cel}`; let r = lean.get(key); if (r) return r; const b = new Batch(), w = new Batch(), hw = CAR_DIMS[kind][1];
  for (const [k, g] of geo) if (k.startsWith('w_')) for (const x of [-1, 1]) w.add('w', g, { m: xf(x * (hw - 0.13), 0, 0), color: FLAT[k.slice(2)] }); else if (k === 'glass' && !cel) continue; else b.add('b', g, { color: k === 'paint' ? new T.Color(paint).lerp(new T.Color(1, 1, 1), cel ? 0.1 : 0) : FLAT[k] ?? 0x333333 });
  r = { body: b.merged().get('b')!, glass: cel ? undefined : geo.get('glass'), axle: w.merged().get('w')! }; lean.set(key, r); return r;
}
export class CarModel {
  g = new T.Group(); private wheels: T.Object3D[] = []; private tail!: T.Mesh; private bl!: T.Mesh; private br!: T.Mesh; private r: number; private body = new T.Group(); private nod = 0;
  constructor(kind: CarKind, color: number, blob: T.Material, style: CarStyle = 'full') {
    let geo = cache.get(kind); if (!geo) cache.set(kind, (geo = build(kind))); const c = kind === 'taxi' ? 0xe9a51c : kind === 'bus' ? 0xb5381f : PAINT[color % PAINT.length];
    const blobAt = (hl: number, hw: number) => { const sh = new T.Mesh(new T.PlaneGeometry(hw * 2.9, hl * 2.35).rotateX(-Math.PI / 2), blob); sh.position.y = 0.02; sh.renderOrder = 1; this.g.add(sh); };
    if (style !== 'full') {
      const [hl, hw] = CAR_DIMS[kind], s = S[kind], q = leanGeo(kind, c, style === 'cel', geo), mat = style === 'cel' ? (celMat ??= toon(new T.MeshLambertMaterial({ vertexColors: true }), 'flat')) : leanMat; this.r = s.wheel; this.g.add(this.body);
      const add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = cast; to.add(o); return o; }; add(q.body, mat, this.body); if (q.glass) add(q.glass, shared.glass, this.body, false);
      for (const z of s.ax) { const w = add(q.axle, mat, this.g, false); w.position.set(0, s.wheel, z * hl); this.wheels.push(w); } // lit lamps are drawn only while they are on
      this.lamps = true; this.tail = add(geo.get('tail')!, tailOn, this.body, false); this.bl = add(geo.get('blinkL')!, bOn, this.body, false); this.br = add(geo.get('blinkR')!, bOn, this.body, false); for (const l of [this.tail, this.bl, this.br]) { l.scale.setScalar(1.004); l.visible = false; } blobAt(hl, hw); return;
    }
    const paint = new T.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 }); const [hl, hw] = CAR_DIMS[kind], s = S[kind]; this.r = s.wheel; this.g.add(this.body);
    for (const [k, g] of geo) { if (k.startsWith('w_')) continue; const mat = k === 'paint' ? paint : k === 'tail' ? tailOff : k.startsWith('blink') ? bOff : (shared as any)[k]; const m = new T.Mesh(g, mat); m.castShadow = k === 'paint' || k === 'glass'; m.receiveShadow = k === 'paint'; this.body.add(m); if (k === 'tail') this.tail = m; if (k === 'blinkL') this.bl = m; if (k === 'blinkR') this.br = m; }
    for (const z of s.ax) for (const x of [-1, 1]) { const w = new T.Group(); w.position.set(x * (hw - 0.13), s.wheel, z * hl); for (const k of ['tyre', 'chrome']) { const m = new T.Mesh(geo.get('w_' + k)!, (shared as any)[k]); m.castShadow = k === 'tyre'; w.add(m); } this.g.add(w); this.wheels.push(w); }
    blobAt(hl, hw);
  }
  private lamps = false;
  update(dt: number, v: number, brake: boolean, blink: number, t: number) {
    for (const w of this.wheels) w.rotation.x += (v * dt) / this.r; const on = Math.sin(t * 11) > 0; if (this.lamps) { this.tail.visible = brake; this.bl.visible = blink < 0 && on; this.br.visible = blink > 0 && on; } else { this.tail.material = brake ? tailOn : tailOff; this.bl.material = blink < 0 && on ? bOn : bOff; this.br.material = blink > 0 && on ? bOn : bOff; }
    this.nod += ((brake ? 0.018 : 0) - this.nod) * Math.min(1, dt * 6); this.body.rotation.x = this.nod;
  }
}
/** A whole car as two meshes for instancing: the body with everything on it, and one axle. `aM` holds roughness, metalness, paint mask and lamp (1 head, 2 tail, 3 beacon). */
export function carKit(kind: AnyCar, lite = false): { body: T.BufferGeometry; axle: T.BufferGeometry; wheel: number; ax: [number, number]; dims: [number, number, number] } {
  let geo = lite ? build(kind, true) : cache.get(kind); if (!geo) cache.set(kind, (geo = build(kind))); const b = new Batch(), w = new Batch(), [hl, hw] = DIMS[kind], M: [number, number, number, number][] = [], look: Record<string, [number, number, number, number]> = { paint: [0.24, 0.35, 1, 0], glass: [0.04, 0.75, 0, 0], dark: [0.7, 0.1, 0, 0], chrome: [0.18, 1, 0, 0], plate: [0.6, 0, 0, 0], head: [0.1, 0.4, 0, 1], tail: [0.2, 0.2, 0, 2], signlit: [0.5, 0, 0, 4], blinkL: [0.3, 0, 0, 0], blinkR: [0.3, 0, 0, 0], beacon: [0.2, 0, 0, 3], white: [0.24, 0.3, 0, 0] };
  const add = (k: string, g: T.BufferGeometry, m?: T.Matrix4, color?: number) => { b.add('b', g, { m, color: color ?? (k === 'paint' ? 0xffffff : k === 'glass' ? 0x1a232c : FLAT[k] ?? 0x333333) }); for (let i = 0; i < g.attributes.position.count; i++) M.push(look[k]); };
  for (const [k, g] of geo) if (k.startsWith('w_')) { for (const x of [-1, 1]) w.add('w', g, { m: xf(x * (hw - 0.17), 0, 0), color: k === 'w_chrome' ? 0x8b9199 : 0x17171b }); } else add(k, g);
  if (!lite) for (const x of [-1, 1]) w.add('w', new T.CylinderGeometry(S[kind].wheel * 0.66, S[kind].wheel * 0.66, 0.19, 20).rotateZ(Math.PI / 2), { m: xf(x * (hw - 0.17), 0, 0), color: 0x565c64 });
  if (kind === 'classic' || kind === 'police') { for (const e of [-1, 1]) { add('chrome', new T.BoxGeometry(hw * 1.6, 0.1, 0.1), xf(0, 0.46, e * (hl + 0.1))); add('chrome', new T.BoxGeometry(hw * 1.5, 0.03, 0.04), xf(0, 0.88, e * (hl + 0.03))); } for (let i = 0; i < 9; i++) add('chrome', new T.BoxGeometry(0.02, 0.2, 0.03), xf(-0.4 + i * 0.1, 0.74, hl + 0.05)); for (const x of [-1, 1]) add('chrome', new T.BoxGeometry(0.02, 0.05, hl * 1.0), xf(x * (hw - 0.006), 0.62, 0)); }
  if (kind === 'police') { for (const x of [-1, 1]) { add('white', new T.BoxGeometry(0.012, 0.4, 1.95), xf(x * (hw + 0.004), 0.74, -0.12), 0xf2f3f5); add('dark', new T.BoxGeometry(0.012, 0.11, 0.86), xf(x * (hw + 0.013), 0.79, -0.12), 0x1c2c56); add('beacon', new T.BoxGeometry(0.5, 0.13, 0.26), xf(x * 0.32, 1.53, -0.3), x > 0 ? 0xff1a22 : 0x1a4cff); add('beacon', new T.BoxGeometry(0.16, 0.08, 0.04), xf(x * 0.3, 0.72, hl + 0.09), x > 0 ? 0xff1a22 : 0x1a4cff); } add('dark', new T.BoxGeometry(1.24, 0.06, 0.32), xf(0, 1.45, -0.3)); add('dark', new T.BoxGeometry(1.1, 0.5, 0.06), xf(0, 0.52, hl + 0.17)); }
  const body = b.merged().get('b')!, a = new Float32Array(M.length * 4); M.forEach((m, i) => a.set(m, i * 4)); body.setAttribute('aM', new T.BufferAttribute(a, 4)); return { body, axle: w.merged().get('w')!, wheel: S[kind].wheel, ax: S[kind].ax, dims: DIMS[kind] };
}
export { clamp };
