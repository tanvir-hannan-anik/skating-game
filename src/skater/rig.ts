import * as T from 'three';
import type { Assets } from '../core/assets';
import { clamp, damp, lerp, smooth } from '../core/noise';
import { Board, DECK_TOP } from './board';
import { dance } from './dance';
import { HairSim, animeMaterial, loadChr, loadLook, type Chr, measure, outlineMaterial, setLook, tintUniforms, type Tint } from './chr';
import { sample, type ClipPose } from './clips';
import { Drape } from './drape';
import { Trail } from './trail';
import { BAND, makeHat } from './hats';
import { DECKS, FABRICS, HATS } from './wardrobe-items';

export { CHARS, type CharId } from './wardrobe';
import { CHARS, extrasOf, type Outfit } from './wardrobe';
export interface Pose {
  speed: number; steer: number; lean: number; crouch: number; pushT: number; air: boolean; airT: number; vy: number;
  flipT: number; shuvT: number; grab: boolean; grind: boolean; boardYaw: number; slide: number; bailT: number; fakie: boolean; landT: number; cheer?: number; /** 0..1 how hard the last landing was */ landK?: number; /** winding up for a jump */ load?: boolean; /** 0..1 fighting for balance */ wob?: number; /** wardrobe: off the board, holding it up on its tail */ show?: boolean;
  /** any pose at all, given outright: sitting, spinning on the head, walking */ free?: Free | null; /** 0..1 how far the mouth is open */ talk?: number; /** 0 arms close to the body .. 1 spread wide; leaving it out keeps the wide style */ arms?: number; /** recorded movement laid over everything: name, seconds into it, weight; `legs` false keeps the solved legs, `hands` false the solved arms */ clip?: { name: string; t: number; w: number; cycle?: boolean; legs?: boolean; hands?: boolean } | null;
  /** off the board and celebrating: which move, and how long it has been going on (seconds) */ party?: { move: number; t: number } | null;
}
/** A whole-body pose in the rider's own frame (+Z forward, +X left, metres). Rotations are yaw, pitch, roll; hands and feet are places to reach. `w` blends from riding. */
export interface Free { w?: number; hip: number[]; hipR: number[]; chest: number[]; head: number[]; L: number[]; R: number[]; /** ankle x, y, z, then foot yaw and pitch */ fl: number[]; fr: number[]; knee?: number[]; elbow?: number[]; /** board: x, y, z, yaw, pitch, roll; null hides it */ board?: number[] | null; /** the board is held against the chest in the right arm, whatever the rest of the body does */ carry?: boolean }
export const restPose = (): Pose => ({ speed: 0, steer: 0, lean: 0, crouch: 0.1, pushT: -1, air: false, airT: 0, vy: 0, flipT: -1, shuvT: -1, grab: false, grind: false, boardYaw: 0, slide: 0, bailT: -1, fakie: false, landT: 9 });

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), D2R = Math.PI / 180;
const X = V(1), Yv = V(0, 1), Zv = V(0, 0, 1);
const rot = (ax: T.Vector3, a: number) => new T.Quaternion().setFromAxisAngle(ax, a);
const mt = new T.Matrix4(), bx = V(), by = V(), bz = V();
function basis(dir: T.Vector3, pole: T.Vector3, out: T.Quaternion) {
  bz.copy(dir).normalize(); bx.crossVectors(pole, bz); if (bx.lengthSq() < 1e-8) bx.crossVectors(Math.abs(bz.y) < 0.9 ? Yv : X, bz); bx.normalize(); by.crossVectors(bz, bx);
  return out.setFromRotationMatrix(mt.makeBasis(bx, by, bz));
}
const CLIP_ORDER = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', ...['L', 'R'].flatMap((s) => ['shoulder', 'arm', 'fore', 'hand', 'thigh', 'calf', 'foot'].map((n) => `${s}_${n}`))];
let blobTex: T.CanvasTexture | undefined;
function blobMesh() {
  blobTex ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 3, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(0.45, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const m = new T.Mesh(new T.PlaneGeometry(0.62, 1.25).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 1; return m;
}
interface B { bone: T.Bone; par: string; P0: T.Vector3; L: T.Vector3; R: T.Quaternion; P: T.Vector3 }

/** Anime rider driven entirely by procedural poses and two-bone IK. Local frame: +Z travel, +Y up, +X left. */
export class SkaterRig {
  root = new T.Group(); board!: Board; private b: Record<string, B> = {}; private bind: Record<string, T.Quaternion> = {}; private meshes: T.SkinnedMesh[] = []; private low?: T.SkinnedMesh; private hair!: HairSim; /** live recolouring, used by the outfit editor */ adj!: Tint; readonly gust = { value: 0 }; private footY = 0.09; private skinny = 0.5;
  private s = { crouch: 0.1, lean: 0, steer: 0, grab: 0, fak: 0, air: 0, slide: 0, squash: 0, byaw: 0, arms: 0, speed: 0, party: 0, lift: 0 }; private body = new T.Group(); private mv = [0, 0, 9]; private beat = 0; private lastQ = new T.Quaternion();
  private hl = V(0.3, 1, 0.3); private hr = V(-0.1, 1, -0.4); private hvl = V(); private hvr = V(); private t = Math.random() * 10;
  private take: ClipPose = { hip: V(), rot: {} }; private drape?: Drape; private trail?: Trail; private hat?: ReturnType<typeof makeHat>; private worn = ''; private shown = 0; private twirl = 1; private deck = -1; private mask = 1; private wet: { value: number } = { value: 0 }; fit!: Outfit;
  private constructor() { this.root.add(this.blob); }
  /** Put on another look cut from the same model: colours, fabric, cape and board change on the spot. */
  apply(fit: Outfit) {
    this.fit = fit; setLook(this.adj, fit); const own = CHARS.find((c) => c.id === fit.rider)!.board, deck = extrasOf(fit).deck || 1 + own, kind = FABRICS.find((f) => f.id === fit.fabric)?.drape ?? null;
    if (deck !== this.deck) { const old = this.board; this.deck = deck; this.twirl = old ? 0 : 1; const d = DECKS[deck]; this.trail?.dispose(); this.trail = d.trail ? new Trail(d.trail, d.glow ?? [d.ink[1], d.ink[2]]) : undefined; this.board = new Board(d); this.root.add(this.board.g); if (old) { this.board.g.position.copy(old.g.position); this.board.g.quaternion.copy(old.g.quaternion); this.root.remove(old.g); old.dispose(); } }
    if ((this.drape?.kind ?? null) !== kind) { if (this.drape) { this.body.remove(this.drape.mesh); this.drape.dispose(); this.drape = undefined; } if (kind) { this.drape = new Drape(kind, this.gust, this.wet, this.adj); this.body.add(this.drape.mesh); } }
    const x = extrasOf(fit), hat = x.hat ? `${x.hat}:${x.back}` : ''; if (hat !== this.worn) { this.worn = hat; this.hat?.dispose(); this.hat = undefined; const h = this.b.head; this.adj.hat.value.set(hat ? 1 : 0, h.P0.y, h.P0.z, BAND); if (hat) { this.hat = makeHat(HATS[x.hat], !!x.back, this.gust, this.wet); h.bone.add(this.hat.g); } }
    if (this.mask > 1) this.layer(1);
  }
  /** a premium board draws a light trail; the chase camera steps back to show it */ get trails() { return !!this.trail; }
  /** a joined model and its picture, made for this rider alone */ private mine?: { c: Chr; map: T.Texture };
  dispose() { if (this.mine) { const { c, map } = this.mine; for (const g of [c.geo, c.low, c.face]) g.dispose(); map.dispose(); } this.trail?.dispose(); this.hat?.dispose(); this.board.dispose(); this.drape?.dispose(); for (const m of [...this.meshes, ...(this.low ? [this.low] : [])]) (m.material as T.Material).dispose(); }

  static async load(a: Assets, fit: Outfit, wet: { value: number } = { value: 0 }): Promise<SkaterRig> {
    const rig = new SkaterRig(), adj = (rig.adj = tintUniforms(fit.adj)), { c, map, own } = await loadLook(a, fit), bones = c.bones.map((b) => { const o = new T.Bone(); o.name = b.name; return o; }); if (own) rig.mine = { c, map };
    c.bones.forEach((b, i) => { bones[i].position.copy(b.pos); if (b.parent >= 0) { bones[i].position.sub(c.bones[b.parent].pos); bones[b.parent].add(bones[i]); } });
    const model = rig.body; model.add(bones[0]); model.updateMatrixWorld(true); const sk = new T.Skeleton(bones);
    const add = (g: T.BufferGeometry, m: T.Material, order = 0) => { const o = new T.SkinnedMesh(g, m); o.bind(sk, new T.Matrix4()); o.frustumCulled = false; o.castShadow = order === 0; o.receiveShadow = order === 0; o.renderOrder = order; o.userData.cannotReceiveAO = true; model.add(o); return o; };
    const body = animeMaterial(map, rig.gust, wet, adj); rig.meshes.push(add(c.geo, body)); rig.low = add(c.low, body); rig.low.layers.disable(0); rig.meshes.push(add(c.face, animeMaterial(map, rig.gust, wet, adj, true), 2)); rig.meshes.push(add(c.geo, outlineMaterial(map, rig.gust, adj), 1));
    c.bones.forEach((b, i) => { if (!b.name.startsWith('hair')) rig.b[b.name] = { bone: bones[i], par: b.parent >= 0 ? c.bones[b.parent].name : '', P0: b.pos.clone(), L: bones[i].position.clone(), R: new T.Quaternion(), P: b.pos.clone() }; });
    rig.measureBody(c.geo, c.bones); rig.capture(); const hi = c.bones.findIndex((b) => b.name === 'head'); rig.hair = new HairSim(c, bones, hi, V(0, 0.095, 0.01), 0.105); rig.root.add(model); rig.wet = wet; adj.avg.value.copy(measure(fit.model, c.geo, map)); rig.apply(fit); rig.update(0.016, restPose()); return rig;
  }
  /** A street character: same skeleton and moves, its own model and material, no wardrobe. */
  static async person(a: Assets, id: string, make: (map: T.Texture, gust: { value: number }) => T.Material, deck: number): Promise<SkaterRig> {
    const rig = new SkaterRig(), c = await loadChr(a, id), bones = c.bones.map((b) => { const o = new T.Bone(); o.name = b.name; return o; }); rig.adj = tintUniforms(); c.bones.forEach((b, i) => { bones[i].position.copy(b.pos); if (b.parent >= 0) { bones[i].position.sub(c.bones[b.parent].pos); bones[b.parent].add(bones[i]); } });
    rig.body.add(bones[0]); rig.body.updateMatrixWorld(true); const sk = new T.Skeleton(bones), map = a.tex(`char/${id}.webp`, true, false); map.flipY = false; await a.ready(map); const mat = make(map, rig.gust), add = (g: T.BufferGeometry) => { const o = new T.SkinnedMesh(g, mat); o.bind(sk, new T.Matrix4()); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; rig.body.add(o); return o; };
    rig.meshes.push(add(c.geo)); rig.low = add(c.low); rig.low.layers.disable(0); c.bones.forEach((b, i) => { rig.b[b.name] = { bone: bones[i], par: b.parent >= 0 ? c.bones[b.parent].name : '', P0: b.pos.clone(), L: bones[i].position.clone(), R: new T.Quaternion(), P: b.pos.clone() }; });
    rig.capture(); rig.hair = new HairSim(c, bones, c.bones.findIndex((b) => b.name === 'head'), V(0, 0.095, 0.01), 0.105); rig.root.add(rig.body); rig.board = new Board(DECKS[deck]); rig.root.add(rig.board.g); rig.update(0.016, restPose()); return rig;
  }
  /** Rivals further away use the light mesh, without outline or face layers. */
  detail(near: boolean, line = near) { for (const m of this.meshes) m.visible = m.renderOrder === 1 ? line : near; if (this.hat) this.hat.line.visible = line; const l = this.low; if (l) { near ? l.layers.disable(0) : l.layers.enable(0); l.castShadow = !near; } }
  /** Mirrors only ever see the light mesh and the board. */
  /** soft contact shade that anchors the board to the ground; fades as it lifts off */ ground(h: number) { const m = this.blob.material as T.MeshBasicMaterial; m.opacity = 0.62 * Math.max(0, 1 - h * 2.2); this.blob.visible = m.opacity > 0.02; this.blob.position.y = 0.012 - h; }
  private blob = blobMesh();
  layer(n: number) { this.mask |= 1 << n; this.drape?.mesh.layers.enable(n); this.hat?.g.children[0].layers.enable(n); this.board.g.traverse((o) => o.layers.enable(n)); this.low?.layers.enable(n); }
  private capture() {
    const pole = (a: string, b: string, c: string, pv: T.Vector3) => { const A = this.b[a].P0, M = this.b[b].P0, E = this.b[c].P0; this.bind[a] = basis(M.clone().sub(A), pv, new T.Quaternion()).invert(); this.bind[b] = basis(E.clone().sub(M), pv, new T.Quaternion()).invert(); };
    for (const s of ['L', 'R']) { pole(`${s}_thigh`, `${s}_calf`, `${s}_foot`, Zv); pole(`${s}_arm`, `${s}_fore`, `${s}_hand`, V(0, -0.15, -1)); }
    this.footY = this.b.L_foot.P0.y; this.skinny = this.b.L_arm.P0.distanceTo(this.b.L_fore.P0) + this.b.L_fore.P0.distanceTo(this.b.L_hand.P0);
  }
  private fk(n: string) { const b = this.b[n], p = this.b[b.par]; b.P.copy(b.L).applyQuaternion(p.R).add(p.P); return b; }
  /** absolute rotation in the rider's frame (bind rotations are all identity) */
  private set(n: string, d: T.Quaternion) { const b = this.fk(n); b.R.copy(d); b.bone.quaternion.copy(this.b[b.par].R).invert().multiply(b.R); return b; }
  private limb(a: string, b: string, target: T.Vector3, pole: T.Vector3, end: string) {
    const A = this.fk(a).P, l1 = this.b[b].L.length(), l2 = this.b[end].L.length(), d = target.clone().sub(A), dist = clamp(d.length(), Math.abs(l1 - l2) + 0.005, (l1 + l2) * 0.997); d.normalize();
    const pr = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), k = Math.sqrt(Math.max(0, 1 - c * c));
    const mid = A.clone().addScaledVector(d, l1 * c).addScaledVector(pr, l1 * k), e = A.clone().addScaledVector(d, dist), q = new T.Quaternion();
    this.set(a, basis(mid.clone().sub(A), pr, q).multiply(this.bind[a]).clone()); this.set(b, basis(e.sub(mid), pr, q).multiply(this.bind[b]).clone()); this.fk(end);
  }

  /** The solid parts of the body, one egg per bone, measured from the model itself, clothes included. */
  private eggs: { n: string; c: T.Vector3; r: T.Vector3 }[] = [];
  private measureBody(g: T.BufferGeometry, bones: { name: string; pos: T.Vector3 }[]) {
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!si || !sw) return; for (const n of ['hips', 'spine', 'chest', 'upperChest', 'head', 'L_thigh', 'R_thigh']) {
      const k = bones.findIndex((b) => b.name === n); if (k < 0) continue; const o = bones[k].pos, a: [number[], number[], number[]] = [[], [], []]; for (let i = 0; i < p.count; i++) { let w = 0; for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === k) w += sw.getComponent(i, j); if (w > 0.5) { a[0].push(p.getX(i) - o.x); a[1].push(p.getY(i) - o.y); a[2].push(p.getZ(i) - o.z); } }
      if (a[0].length < 12) continue; const lo: number[] = [], hi: number[] = []; for (const l of a) { l.sort((x, y) => x - y); lo.push(l[Math.floor(l.length * 0.04)]); hi.push(l[Math.floor(l.length * 0.96)]); } this.eggs.push({ n, c: V((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), r: V((hi[0] - lo[0]) / 2, ((hi[1] - lo[1]) / 2) * 1.25, (hi[2] - lo[2]) / 2) });
    }
  }
  /** Step that takes a point of an arm out of the body; zero when it is clear. */
  private outOf(p: T.Vector3, rad: number) { const out = V(); for (const e of this.eggs) { const b = this.b[e.n], q = p.clone().add(out).sub(b.P).applyQuaternion(b.R.clone().invert()).sub(e.c), r = e.r.clone().addScalar(rad), d = V(q.x / r.x, q.y / r.y, q.z / r.z); let l = d.length(); if (l >= 1) continue; if (l < 0.25) { q.z = r.z * 0.25; l = 0.25; } const s = V(q.x * (1 / l - 1), e.n === 'head' ? q.y * (1 / l - 1) : 0, q.z * (1 / l - 1)); out.add(s.applyQuaternion(b.R)); } return out; }
  /** Bend an arm around the body instead of through it. Returns how deep it still is, for tests. */
  private around(side: 'L' | 'R') {
    const S = this.b[`${side}_arm`], E = this.b[`${side}_fore`], H = this.b[`${side}_hand`]; let deep = 0; for (let n = 0; n < 6; n++) { const tip = H.P.clone().sub(E.P).setLength(0.1).add(H.P), hp = V(), ep = V(); for (const [q, r] of [[H.P, 0.045], [tip, 0.03], [H.P.clone().lerp(E.P, 0.35), 0.045]] as const) { const d = this.outOf(q, r); if (d.lengthSq() > hp.lengthSq()) hp.copy(d); } for (const [q, r] of [[E.P, 0.05], [H.P.clone().lerp(E.P, 0.7), 0.05]] as const) { const d = this.outOf(q, r); if (d.lengthSq() > ep.lengthSq()) ep.copy(d); } deep = Math.max(hp.length(), ep.length()); if (deep < 0.004 || n === 5) break; const to = H.P.clone().addScaledVector(hp, 1.05).addScaledVector(ep, 0.35), pole = E.P.clone().addScaledVector(ep, 2.2).sub(S.P); this.limb(`${side}_arm`, `${side}_fore`, to, pole, `${side}_hand`); this.fk(`${side}_hand`); } return deep;
  }
  /** how far the arms are inside the body right now, before and after */ readonly armDepth = [0, 0];
  /** Where a joint is in the world after the last update. `off` is a step from it in the joint's own frame. */
  point(n: string, off?: T.Vector3) { const b = this.b[n], p = b.P.clone(); if (off) p.add(off.clone().applyQuaternion(b.R)); this.root.updateMatrixWorld(); return this.body.localToWorld(p); }
  /** Put a hand on a place in the world once everything else is posed, so that two people can really hold on to each other. */
  reach(side: 'L' | 'R', at: T.Vector3, w = 1, elbow?: number[]) { if (w <= 0) return; this.root.updateMatrixWorld(); const to = this.body.worldToLocal(at.clone()), k = side === 'L' ? 1 : -1; this.fk(`${side}_shoulder`); this.fk(`${side}_arm`); this.fk(`${side}_fore`); const now = this.fk(`${side}_hand`).P.clone().lerp(to, w), e = elbow ?? [0.7, -0.5, -0.5]; this.limb(`${side}_arm`, `${side}_fore`, now, V(e[0] * k, e[1], e[2]).applyQuaternion(this.b.upperChest.R), `${side}_hand`); this.set(`${side}_hand`, this.b[`${side}_fore`].R.clone()); }
  /** Board upright against the ribs, picture outwards, the right hand round its lower edge. */
  private carry() { const c = this.b.upperChest, bg = this.board.g, q = c.R.clone().multiply(rot(Yv, -0.12)).multiply(rot(Zv, 0.1)).multiply(rot(X, -Math.PI / 2)); bg.visible = true; bg.quaternion.copy(q); bg.position.copy(V(-0.2, -0.17, 0.235).applyQuaternion(c.R).add(c.P)); const grip = V(-0.125, 0.02, -0.17).applyQuaternion(q).add(bg.position); this.fk('R_shoulder'); this.limb('R_arm', 'R_fore', grip, V(-0.9, -0.35, -0.5).applyQuaternion(c.R), 'R_hand'); this.set('R_hand', this.b.R_fore.R.clone()); }

  /** The current celebration pose; remembers the previous move so changes flow into each other. */
  private party(p: Pose, dt: number) {
    const m = this.mv; if (p.party && p.party.move !== m[0]) { if (this.s.party < 0.3) m[1] = p.party.move; else m[1] = m[0]; m[0] = p.party.move; m[2] = 0; }
    m[2] += dt / 0.4; if (p.party) this.beat = p.party.t * 2; return dance(m[0], m[1], m[2], this.beat);
  }

  update(dt: number, p: Pose) {
    const s = this.s; this.t += dt; const t = this.t, bail = p.bailT >= 0;
    // In the air the legs drive the board: stretched off the tail, knees up over the top, reaching for the ground on the way down.
    const fly = p.air && !p.grind && !bail, ext = fly ? 1 - smooth(0.03, 0.17, p.airT) : 0, top_ = fly ? clamp(1 - Math.abs(p.vy) / 4.2) : 0, drop = fly ? smooth(1.4, 4.2, -p.vy) : 0;
    const crouch = bail ? 0.4 : fly ? Math.max(lerp(0.36 + 0.5 * top_, 0.26, drop) * (1 - ext), p.grab ? 0.85 : 0) : p.crouch;
    s.crouch = damp(s.crouch, crouch, fly ? 22 : p.load ? 34 : 11, dt); s.lift = damp(s.lift, fly ? lerp(1, 0.35, drop) : p.landT < 0.2 ? -0.5 : 0, fly ? 13 : 9, dt);
    s.party = damp(s.party, p.party && !bail ? 1 : 0, 5, dt); if (s.party < 0.004) s.party = 0;
    s.lean = damp(s.lean, p.lean, 9, dt); s.steer = damp(s.steer, p.steer, 7, dt); s.grab = damp(s.grab, p.grab ? 1 : 0, 11, dt);
    s.fak = damp(s.fak, p.fakie ? 1 : 0, 8, dt); s.air = damp(s.air, p.air ? 1 : 0, 10, dt); s.slide = damp(s.slide, p.slide, 8, dt); s.byaw = damp(s.byaw, p.boardYaw, 12, dt);
    s.squash = damp(s.squash, p.landT < 0.13 ? 0.3 + 0.5 * (p.landK ?? 0.6) : 0, p.landT < 0.13 ? 26 : 6, dt); s.speed = damp(s.speed, p.speed, 6, dt); const fast = smooth(4, 13, s.speed); s.arms = damp(s.arms, p.air || p.grind ? 1 : clamp(fast * 0.86 + Math.abs(p.steer) * 0.3 + p.crouch * 0.15), 6, dt);
    const push = p.pushT >= 0 && !bail ? smooth(0, 0.16, p.pushT) * (1 - smooth(0.82, 1, p.pushT)) : 0;
    const lay = bail ? smooth(0, 0.34, p.bailT) * (1 - smooth(1.4, 2.1, p.bailT)) : 0, roll = bail ? smooth(0.18, 0.85, p.bailT) * Math.PI * 2 : 0;
    const cr = clamp(s.crouch + s.squash * (1 - s.crouch), 0, 1), wob = Math.sin(t * 2.3) * 0.012 + (Math.sin(t * 5.1) * 0.007 + Math.sin(t * 8.7) * 0.004) * Math.min(1, p.speed / 9), hang = Math.abs(s.slide);

    // --- board
    const bg = this.board.g; this.board.tick(t); this.board.roll(p.air || bail ? 0 : p.speed * dt * (p.fakie ? -1 : 1));
    let pitch = 0, brl = -s.lean * 0.16, byaw = s.slide * 0.95 + s.byaw, by_ = 0;
    // pop: the tail snaps down, the front foot drags the nose level, and the board tips slightly into the landing
    if (fly) pitch = -0.66 * smooth(0, 0.06, p.airT) * (1 - smooth(0.11, 0.31, p.airT)) + 0.04 * drop; const drag = fly ? smooth(0.02, 0.09, p.airT) * (1 - smooth(0.16, 0.32, p.airT)) : 0;
    if (p.flipT >= 0) { brl += p.flipT * Math.PI * 2; by_ = -0.1 * Math.sin(p.flipT * Math.PI); } if (p.shuvT >= 0) { byaw += p.shuvT * Math.PI; by_ = -0.09 * Math.sin(p.shuvT * Math.PI); }
    const bq = rot(Yv, byaw).multiply(rot(X, pitch)).multiply(rot(Zv, brl)), bp = V(0, by_, 0);
    if (lay > 0) { const u = p.bailT, back = 1 - smooth(1.5, 2.15, u); bp.set(0.5 * Math.min(u, 0.8) * back, (Math.abs(Math.sin(Math.min(u, 0.95) * 6.6)) * 0.35 * Math.max(0, 1 - u)) * back, 1.7 * smooth(0, 1, u) * back); bq.multiply(rot(Zv, Math.min(u, 0.95) * 13.2 * back)).premultiply(rot(Yv, u * 2 * back)); if (u > 0.95) bq.copy(rot(Yv, 1.9 * back)); }
    // flips pivot around the deck, not the wheels
    const piv = V(0, 0.09, 0); bg.quaternion.copy(bq); bg.position.copy(bp).add(piv).sub(piv.clone().applyQuaternion(bq));
    const onB = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(bg.quaternion).add(bg.position);

    // --- feet. Regular stance: left foot forward, chest toward -X.
    const lift = (p.flipT >= 0 ? Math.sin(p.flipT * Math.PI) : p.shuvT >= 0 ? Math.sin(p.shuvT * Math.PI) : 0), top = DECK_TOP + this.footY - 0.004;
    const free = p.flipT >= 0 || p.shuvT >= 0, yawL = lerp(-58, -24, push) * D2R, yawR = lerp(-86, -14, push) * D2R;
    const fl = free ? V(0.05, top + 0.17 * lift, 0.25) : onB(0.05 - 0.02 * drag, top, 0.25 - 0.15 * drag), fr = free ? V(0.055, top + 0.14 * lift, -0.27) : onB(0.055, top, -0.27);
    let ql = (free ? new T.Quaternion() : bg.quaternion.clone()).multiply(rot(Yv, yawL)), qr = (free ? new T.Quaternion() : bg.quaternion.clone()).multiply(rot(Yv, yawR));
    if (p.air && !free) { const h = pitch * 0.5; ql.multiply(rot(X, -h)).multiply(rot(Zv, 0.5 * drag)); qr.multiply(rot(X, -pitch * 0.35)); }
    if (push > 0) {
      const u = p.pushT, K: [number, number, number, number][] = [[0, 0.055, top, -0.27], [0.17, -0.2, 0.3, 0.08], [0.27, -0.23, 0.1, 0.3], [0.45, -0.23, 0.1, -0.08], [0.62, -0.22, 0.14, -0.46], [0.78, -0.14, 0.34, -0.55], [0.9, -0.02, 0.32, -0.34], [1, 0.055, top, -0.27]];
      let i = 1; while (i < K.length - 1 && u > K[i][0]) i++; const k = smooth(0, 1, (u - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); fr.set(lerp(K[i - 1][1], K[i][1], k), lerp(K[i - 1][2], K[i][2], k), lerp(K[i - 1][3], K[i][3], k));
      qr = rot(Yv, yawR).multiply(rot(X, 0.75 * smooth(0.42, 0.66, u) * (1 - smooth(0.8, 0.95, u)) - 0.3 * smooth(0.12, 0.24, u) * (1 - smooth(0.26, 0.34, u))));
    }
    // --- hips
    const legs = this.b.L_calf.L.length() + this.b.L_foot.L.length(), hy = top + legs * lerp(0.95, 0.36, cr) - push * 0.045, hipYaw = lerp(lerp(lerp(-62, -44, fast), -84, s.fak), -18, push) * D2R + s.slide * 0.35;
    const face = V(Math.sin(hipYaw), 0, Math.cos(hipYaw)), hip = V(0, hy + by_ * 0.2, -0.01 + push * 0.13).addScaledVector(face, -0.012 - 0.165 * cr); hip.z -= 0.05 * cr * fast;
    // a stumble: hips and shoulders sway against each other while the arms windmill for balance
    const wb = (p.wob ?? 0) * (bail ? 0 : 1), tip = Math.sin(t * 13) * wb, leanA = -s.lean * 0.62 + tip * 0.2; // whole-body lean about the travel axis, feet stay planted
    const LQ = rot(Zv, leanA); hip.applyQuaternion(LQ); hip.x += wob;
    const pitchB = lerp(0.02, 0.86, cr) + push * 0.3 + (p.air ? -0.05 : 0);
    let dHip = LQ.clone().multiply(rot(Yv, hipYaw)).multiply(rot(X, pitchB * 0.6)), chestYaw = lerp(lerp(lerp(-44, -20, fast), -98, s.fak), -8, push) * D2R + s.steer * -0.28 + s.slide * 0.25;
    let dChest = LQ.clone().multiply(rot(Yv, chestYaw)).multiply(rot(X, pitchB * 1.02)).multiply(rot(Zv, wob * 2 + s.steer * 0.16 + s.slide * -0.22 - tip * 0.42));
    const headYaw = lerp(-10, -158, s.fak) * D2R - s.steer * 0.35, headMax = clamp(headYaw - chestYaw, -1.25, 1.25);
    let dHead = LQ.clone().multiply(rot(Yv, chestYaw + headMax)).multiply(rot(X, 0.02 + cr * 0.1 + (p.air && p.vy < 0 ? 0.25 : 0)));
    // --- off the board: feet on the ground, board parked alongside, body driven by the beat
    const pw = s.party, D = pw > 0 ? this.party(p, dt) : undefined; this.body.rotation.y = D ? D.body[1] * pw : 0;
    if (D) {
      const g = this.footY + 0.002, up = Math.sin(pw * Math.PI) * 0.16, hop = D.body[0] + D.hip[1]; bg.position.x += 0.6 * pw; bg.position.z -= 0.12 * pw; bg.quaternion.premultiply(rot(Yv, 0.22 * pw));
      fl.lerp(V(D.fl[0], g + D.fl[2] + D.body[0], D.fl[1]), pw); fr.lerp(V(D.fr[0], g + D.fr[2] + D.body[0], D.fr[1]), pw); fr.y += up; ql.slerp(rot(Yv, 0.22).multiply(rot(X, D.fl[2] * 2.4)), pw); qr.slerp(rot(Yv, -0.22).multiply(rot(X, D.fr[2] * 2.4)), pw);
      hip.lerp(V(D.hip[0], g + legs * 0.965 + hop, D.hip[2]), pw); dHip.slerp(rot(Yv, D.hipR[0]).multiply(rot(X, D.chest[1] * 0.35)).multiply(rot(Zv, D.hipR[1])), pw);
      const ch = rot(Yv, D.chest[0]).multiply(rot(X, D.chest[1])).multiply(rot(Zv, D.chest[2])); dChest.slerp(ch, pw); dHead.slerp(rot(Yv, D.head[0]).multiply(rot(X, D.head[1])).multiply(rot(Zv, D.head[2])), pw);
    }
    // --- showing the board: a stomp on the tail flips it upright, the hand catches the nose, and it stands there picture side out
    this.shown = clamp(this.shown + (p.show && !bail ? dt / 1.05 : -dt / 0.6)); this.twirl = Math.min(1, this.twirl + dt / 0.75); const S = this.shown, held = smooth(0.42, 0.72, S);
    if (S > 0) {
      const g = this.footY + 0.002, w = smooth(0.08, 0.6, S), flip = smooth(0.26, 0.62, S), hop = Math.sin(clamp((S - 0.28) / 0.36) * Math.PI) * 0.2, spin = smooth(0, 1, this.twirl) * Math.PI * 2, idle = Math.sin(t * 1.3) * 0.02;
      const stand = rot(Yv, 0.2 + spin + idle).multiply(rot(Zv, -0.09)).multiply(rot(X, -Math.PI / 2)), at = V(-0.42, 0.425, 0.1).sub(V(0, DECK_TOP, 0).applyQuaternion(stand)); bg.quaternion.slerp(stand, flip); bg.position.lerp(at, flip); bg.position.y += hop;
      const stomp = smooth(0.02, 0.16, S) * (1 - smooth(0.2, 0.27, S)); fl.lerp(V(0.15, g, 0.05), smooth(0.02, 0.24, S)); fr.lerp(V(-0.14, g, -0.02), smooth(0.36, 0.62, S)); fr.y += stomp * 0.16; fr.z -= (1 - smooth(0.36, 0.62, S)) * 0.1 * smooth(0, 0.16, S); ql.slerp(rot(Yv, 0.3), w); qr.slerp(rot(Yv, -0.35), w);
      hip.lerp(V(0.035, g + legs * 0.982, 0), w); dHip.slerp(rot(Yv, -0.06).multiply(rot(Zv, 0.06)), w); dChest.slerp(rot(Yv, -0.1 + idle).multiply(rot(X, 0.02)).multiply(rot(Zv, -0.05)), w); dHead.slerp(rot(Yv, 0.05 - 0.35 * (1 - smooth(0.7, 0.95, S))).multiply(rot(X, 0.35 * (1 - smooth(0.7, 0.95, S)))), w);
    }
    if (lay > 0) {
      const all = rot(X, 1.42 * lay), spin = rot(Zv, roll), tip = spin.multiply(all), lq = (yaw: number, x: number) => tip.clone().multiply(rot(Yv, yaw)).multiply(rot(X, x));
      dHip = dHip.slerp(lq(-0.1, 0.12), lay); dChest = dChest.slerp(lq(0, -0.12), lay); dHead = dHead.slerp(lq(0.15, -0.35), lay);
      hip.lerp(V(0, 0.2 + 0.24 * Math.sin(clamp(p.bailT / 0.75) * Math.PI), 0.35), lay);
      const fq = rot(Zv, roll); fl.lerp(V(0.17, 0.02, -0.72).applyQuaternion(fq).add(V(0, 0.17, 0.35)), lay); fr.lerp(V(-0.2, 0.05, -0.58).applyQuaternion(fq).add(V(0, 0.17, 0.35)), lay); fl.y = Math.max(fl.y, 0.09); fr.y = Math.max(fr.y, 0.09);
      ql = ql.slerp(tip.clone().multiply(rot(X, 0.7)), lay); qr = qr.slerp(tip.clone().multiply(rot(X, 0.6)), lay);
    }

    const F = p.free, fw = F ? F.w ?? 1 : 0, eu = (a: number[]) => rot(Yv, a[0]).multiply(rot(X, a[1])).multiply(rot(Zv, a[2]));
    if (F) {
      hip.lerp(V(F.hip[0], F.hip[1], F.hip[2]), fw); dHip.slerp(eu(F.hipR), fw); dChest.slerp(eu(F.chest), fw); dHead.slerp(eu(F.head), fw); fl.lerp(V(F.fl[0], F.fl[1], F.fl[2]), fw); fr.lerp(V(F.fr[0], F.fr[1], F.fr[2]), fw); ql.slerp(rot(Yv, F.fl[3] ?? 0).multiply(rot(X, F.fl[4] ?? 0)), fw); qr.slerp(rot(Yv, F.fr[3] ?? 0).multiply(rot(X, F.fr[4] ?? 0)), fw);
      const B = F.board; bg.visible = B !== null; if (B) { const q = eu([B[3] ?? 0, B[4] ?? 0, B[5] ?? 0]); bg.position.lerp(V(B[0], B[1], B[2]), fw); bg.quaternion.slerp(q, fw); }
    } else if (p.free === null) bg.visible = true;
    // --- write the spine
    const cm = 1, hp = this.b.hips; hp.P.copy(hip); hp.R.copy(dHip); hp.bone.position.copy(hip); hp.bone.quaternion.copy(dHip);
    this.set('spine', dHip.clone().slerp(dChest, 0.3)); this.set('chest', dHip.clone().slerp(dChest, 0.65)); this.set('upperChest', dChest); this.set('neck', dChest.clone().slerp(dHead, 0.45)); this.set('head', dHead);
    // --- legs
    const kneeL = V(-0.75, 0.15, 0.72).applyQuaternion(LQ), kneeR = V(-0.95, 0.1, lerp(-0.12, 0.8, push)).applyQuaternion(LQ);
    if (S > 0) { kneeL.lerp(V(0.2, 0.1, 1), smooth(0.08, 0.6, S)); kneeR.lerp(V(-0.2, 0.1, 1), smooth(0.08, 0.6, S)); }
    if (D) { kneeL.lerp(V(0.22, 0.1, 1), pw); kneeR.lerp(V(-0.22, 0.1, 1), pw); }
    if (lay > 0) { const k = V(0, -0.8, 0.3).applyQuaternion(rot(Zv, roll)); kneeL.lerp(k, lay); kneeR.lerp(k, lay); }
    if (F) { const k = F.knee ?? [0.12, 0.1, 1]; kneeL.lerp(V(k[0], k[1], k[2]), fw); kneeR.lerp(V(-k[0], k[1], k[2]), fw); }
    if (this.b.jaw) this.set('jaw', dHead.clone().multiply(rot(X, 0.24 * (p.talk ?? 0))));
    this.limb('L_thigh', 'L_calf', fl.multiplyScalar(cm), kneeL, 'L_foot'); this.set('L_foot', ql); this.limb('R_thigh', 'R_calf', fr.multiplyScalar(cm), kneeR, 'R_foot'); this.set('R_foot', qr);
    // --- arms: soft springs toward pose targets so they trail and settle naturally
    const calm = p.arms ?? 1, a = s.arms * (p.arms === undefined ? 1 : lerp(calm, 1, s.air * 0.35 + clamp(Math.abs(s.slide)) * 0.25)), sw = push * Math.sin(p.pushT * Math.PI * 2);
    const A = this.skinny, tl = V(lerp(0.26, 0.93, a) * A, lerp(-0.86, -0.06, a) * A + 0.05 * cr, lerp(0.2, 0.16, a) * A), tr = V(-lerp(0.26, 0.93, a) * A, lerp(-0.86, 0.02, a) * A + 0.05 * cr, lerp(0.18, 0.02, a) * A);
    tl.x += s.steer * 0.08; tl.y -= s.steer * 0.12; tr.y += s.steer * 0.12; tl.z += sw * 0.32; tr.z -= sw * 0.34; tl.y += wob * 3; tr.y -= wob * 3;
    if (wb > 0) { const c = Math.cos(t * 13), k = Math.min(1, wb * 1.6); tl.lerp(V(0.82 * A, (0.25 + 0.6 * tip) * A, 0.35 * c * A), k); tr.lerp(V(-0.82 * A, (0.25 - 0.6 * tip) * A, -0.35 * c * A), k); }
    tl.y += s.lift * 0.3 * A; tr.y += s.lift * 0.38 * A; tl.z += s.lift * 0.12 * A; // arms are thrown up with the pop and pushed down by the landing
    if (D) { tl.lerp(V(D.L[0] * A, D.L[1] * A, D.L[2] * A), pw); tr.lerp(V(D.R[0] * A, D.R[1] * A, D.R[2] * A), pw); } else if (p.cheer) { tl.lerp(V(0.25, 0.5 + Math.sin(t * 7) * 0.05, 0.1), p.cheer); tr.lerp(V(-0.25, 0.5 + Math.cos(t * 7) * 0.05, 0.1), p.cheer); }
    const sh = (side: string) => this.fk(`${side}_shoulder`).P.clone().add(V(side === 'L' ? 0.09 : -0.09, 0, 0).applyQuaternion(dChest));
    this.set('L_shoulder', dChest); this.set('R_shoulder', dChest);
    const wl = tl.applyQuaternion(dChest).add(sh('L')), wr = tr.applyQuaternion(dChest).add(sh('R'));
    if (hang > 0.15 && !bail && !p.air) { const g = smooth(0.15, 0.7, hang), sd = -Math.sign(s.slide) || 1; (sd > 0 ? wr : wl).lerp(V(-sd * 0.5, 0.16, -0.12), g * 0.85); (sd > 0 ? wl : wr).add(V(0, 0.16 * g, 0)); }
    if (S > 0) { const w = smooth(0.1, 0.6, S); wl.lerp(V(0.36 * A, -0.7 * A, 0.12 * A).applyQuaternion(dChest).add(sh('L')), w); wr.lerp(V(-0.5, 0.95, 0.22), smooth(0.22, 0.42, S)); wr.lerp(V(-0.385, 0.885, 0.1), held); }
    if (s.grab > 0.01) wr.lerp(onB(-0.11, 0.11, 0.02), s.grab);
    if (lay > 0) { const f = rot(Zv, roll).multiply(rot(X, 1.42 * lay)); wl.lerp(V(0.25, 0.35, 0.18).applyQuaternion(f).add(sh('L')), lay); wr.lerp(V(-0.28, 0.28, 0.2).applyQuaternion(f).add(sh('R')), lay); wl.y = Math.max(wl.y, 0.05); wr.y = Math.max(wr.y, 0.05); }
    if (F) { wl.lerp(V(F.L[0], F.L[1], F.L[2]), fw); wr.lerp(V(F.R[0], F.R[1], F.R[2]), fw); }
    const spr = (x: T.Vector3, v: T.Vector3, to: T.Vector3) => { if (dt > 0.1) { x.copy(to); return; } const k = 130, c = 17, h = Math.min(dt, 0.033) / 2; for (let i = 0; i < 2; i++) { v.addScaledVector(V().subVectors(to, x), k * h).multiplyScalar(Math.exp(-c * h)); x.addScaledVector(v, h); } if (x.distanceToSquared(to) > 1) { x.copy(to); v.set(0, 0, 0); } };
    spr(this.hl, this.hvl, wl); spr(this.hr, this.hvr, wr);
    const pl = V(0.35, -0.7, -0.75).applyQuaternion(dChest), prr = V(-0.35, -0.7, -0.75).applyQuaternion(dChest); if (F?.elbow) { const e = F.elbow; pl.lerp(V(e[0], e[1], e[2]), fw); prr.lerp(V(-e[0], e[1], e[2]), fw); }
    this.limb('L_arm', 'L_fore', this.hl.clone().multiplyScalar(cm), pl, 'L_hand'); this.limb('R_arm', 'R_fore', this.hr.clone().multiplyScalar(cm), prr, 'R_hand');
    if (pw > 0.02) this.armDepth[1] = Math.max(this.around('L'), this.around('R'));
    for (const h of ['L', 'R']) this.set(`${h}_hand`, this.b[`${h}_fore`].R.clone().multiply(rot(Zv, (h === 'L' ? 1 : -1) * (0.12 + 0.22 * a))));
    if (p.clip && p.clip.w > 0 && sample(p.clip.name, p.clip.t, this.take, p.clip.cycle)) {
      const c = p.clip, k = this.take, w = c.w, tall = this.b.hips.P0.y; if (c.legs !== false) { const to = V(k.hip.x * tall, tall * (1 + k.hip.y), k.hip.z * tall); hp.P.lerp(to, w); hp.bone.position.copy(hp.P); }
      for (const n of CLIP_ORDER) { if ((c.legs === false && /hips|thigh|calf|foot/.test(n)) || (c.hands === false && /arm|fore|hand|shoulder/.test(n))) { if (n !== 'hips') this.set(n, this.b[n].R.clone()); continue; } const r = this.b[n].R.clone().slerp(k.rot[n], w); if (n === 'hips') { hp.R.copy(r); hp.bone.quaternion.copy(r); } else this.set(n, r); } if (this.b.jaw) this.set('jaw', this.b.head.R.clone().multiply(rot(X, 0.24 * (p.talk ?? 0))));
    }
    if (F?.carry) this.carry();
    // --- hair and cloth feel the apparent wind
    this.gust.value = damp(this.gust.value, clamp(p.speed / 22 + (p.air ? 0.2 : 0)), 4, dt); const w = V(0, p.air ? -p.vy * 0.5 : 0, -(p.fakie ? -1 : 1) * Math.max(p.speed, 0)).applyQuaternion(this.root.quaternion); w.x += 0.9 + Math.sin(t * 0.7) * 0.6; const hd = this.b.head; this.hair.update(dt, hd.P, hd.R, this.root.quaternion, w, t);
    if (this.trail) { const q = this.root.parent; if (q && this.trail.mesh.parent !== q) q.add(this.trail.mesh); this.trail.update(dt, this.root, p.speed, !bail && !p.party && !p.show && this.root.visible); }
    if (this.drape) this.drape.update(dt, this.b.L_arm.P, this.b.R_arm.P, this.b.neck.P, this.b.upperChest.R, this.b.hips.P, this.root.quaternion.clone().multiply(this.body.quaternion), w, t);
  }
}
