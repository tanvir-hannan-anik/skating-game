import * as T from 'three';
import { Batch, xf } from '../core/geo';
import { canvasTex, patch, type Assets } from '../core/assets';
import { lerp, rng } from '../core/noise';

/** Draw one maple leaf centred at the origin, stem pointing down, about 1 unit tall. */
export function maple(c: CanvasRenderingContext2D, s: number, fill: string, vein = 'rgba(90,30,0,.35)') {
  const P = [[0, -1], [0.13, -0.66], [0.34, -0.76], [0.3, -0.42], [0.62, -0.52], [0.56, -0.34], [0.95, -0.26], [0.66, -0.02], [0.74, 0.14], [0.3, 0.2], [0.34, 0.4], [0.05, 0.32]];
  c.fillStyle = fill; c.beginPath(); c.moveTo(P[0][0] * s, P[0][1] * s);
  for (const [x, y] of P.slice(1)) c.lineTo(x * s, y * s); c.lineTo(0.025 * s, 0.75 * s); c.lineTo(-0.025 * s, 0.75 * s);
  for (const [x, y] of P.slice(1).reverse()) c.lineTo(-x * s, y * s); c.closePath(); c.fill();
  c.strokeStyle = vein; c.lineWidth = s * 0.035; c.beginPath(); for (const [x, y] of [[0, -0.9], [0.52, -0.44], [-0.52, -0.44], [0.75, -0.22], [-0.75, -0.22]]) { c.moveTo(0, 0.3 * s); c.lineTo(x * s, y * s); } c.stroke();
}
export const leafTex = () => canvasTex(128, 128, (c) => { c.translate(64, 70); maple(c, 54, '#fff'); });
const clusterTex = () => { const t = canvasTex(512, 512, (c) => {
  const r = rng(11); c.strokeStyle = '#5a3418'; c.lineCap = 'round';
  for (let i = 0; i < 7; i++) { c.lineWidth = 5; c.beginPath(); c.moveTo(256, 300); const a = r() * 6.28; c.quadraticCurveTo(256 + Math.cos(a) * 80, 256 + Math.sin(a) * 60, 256 + Math.cos(a) * 185, 256 + Math.sin(a) * 185); c.stroke(); }
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 208, l = 56 + r() * 26, g = 25 + r() * 45; c.save(); c.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); c.rotate(r() * 6.28); c.scale(0.55 + r() * 0.45, 1); maple(c, 26 + r() * 19, `hsl(${40 + r() * 14},${40 + g}%,${l}%)`); c.restore(); }
}); t.generateMipmaps = true; return t; };

/** Fine needle/leaflet sprays for evergreens and summer foliage */
const sprayTex = () => canvasTex(512, 512, (c) => { const r = rng(23); c.lineCap = 'round'; for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 175, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, l = 40 + r() * 40, n = 15; for (let k = 0; k < n; k++) { const b = (k / n) * 6.283 + r() * 0.3, R = 34 + r() * 32; c.strokeStyle = `hsl(${74 + r() * 22},${28 + r() * 26}%,${l + r() * 14}%)`; c.lineWidth = 6 + r() * 6; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(b) * R * 0.6, y + Math.sin(b) * R * 0.6 - 5, x + Math.cos(b) * R, y + Math.sin(b) * R); c.stroke(); } } });
export interface TreeKit { bark: T.Material; leaf: T.Material; variants: { /** omitted when the trunk is part of the crown geometry */ wood?: T.BufferGeometry; woodFar?: T.BufferGeometry; near: T.BufferGeometry; far: T.BufferGeometry; h: number }[]; bush: T.BufferGeometry; card: { geo: T.BufferGeometry; mat: T.Material } }

function grow(seed: number, pine = false) {
  const r = rng(seed), wood = new Batch(), lite = new Batch(), tips: { p: T.Vector3; w: number }[] = [], up = new T.Vector3(0, 1, 0);
  const tube = (pts: T.Vector3[], r0: number, r1: number, seg: number) => {
    if (seg > 4) sweep(lite, pts, r0, r1, seg > 6 ? 5 : 3, seg > 6 ? 3 : 2);
    sweep(wood, pts, r0, r1, seg, Math.max(2, seg > 4 ? (pts.length - 1) * 2 : pts.length - 1));
  };
  const sweep = (into: Batch, pts: T.Vector3[], r0: number, r1: number, seg: number, n: number) => {
    const c = new T.CatmullRomCurve3(pts), g = new T.TubeGeometry(c, n, 1, seg, false), p = g.attributes.position, uv = g.attributes.uv, len = c.getLength();
    for (let i = 0; i < p.count; i++) { const k = Math.floor(i / (seg + 1)) / n, q = c.getPointAt(k), R = lerp(r0, r1, k) * (seg > 6 ? 1 + 0.55 * Math.exp(-k * 11) + 0.08 * Math.sin((i % (seg + 1)) * 2.1 + k * 6) : 1); p.setXYZ(i, q.x + (p.getX(i) - q.x) * R, q.y + (p.getY(i) - q.y) * R, q.z + (p.getZ(i) - q.z) * R); uv.setXY(i, uv.getY(i) * Math.max(1, Math.round(r0 * 5)), k * len * 0.5); }
    into.add('w', g);
  };
  const branch = (p: T.Vector3, d: T.Vector3, len: number, rad: number, depth: number) => {
    const n = depth === 0 ? 4 : 3, pts = [p.clone()], dir = d.clone();
    for (let i = 0; i < n; i++) { dir.x += (r() - 0.5) * (depth ? 0.42 : 0.14); dir.z += (r() - 0.5) * (depth ? 0.42 : 0.14); dir.y += depth > 1 ? 0.05 : 0.1; dir.normalize(); pts.push(pts[i].clone().addScaledVector(dir, len / n)); }
    tube(pts, rad, rad * 0.55, depth === 0 ? 9 : depth === 1 ? 6 : 4);
    if (depth >= 2) for (const q of pts.slice(1)) tips.push({ p: q, w: 1 });
    if (depth >= 3) return;
    const kids = depth === 0 ? 5 : depth === 1 ? 3 : 2 + (r() < 0.5 ? 1 : 0), a0 = r() * 6.28;
    for (let i = 0; i < kids; i++) {
      const a = a0 + (i / kids) * 6.28 + (r() - 0.5) * 0.7, tilt = depth === 0 ? (i === 0 ? 0.15 : 0.62 + r() * 0.35) : 0.55 + r() * 0.45;
      const side = new T.Vector3(Math.cos(a), 0, Math.sin(a)), nd = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)); if (depth >= 1) nd.addScaledVector(up, 0.08); nd.normalize();
      const from = depth === 0 ? pts[Math.min(pts.length - 1, 2 + Math.floor((i * 3) / kids))] : pts[pts.length - 1 - (i % 2)];
      branch(from, nd, len * (depth === 0 ? 0.82 + r() * 0.2 : 0.7 + r() * 0.12), rad * (depth === 0 ? 0.5 : 0.58), depth + 1);
    }
  };
  if (!pine) branch(new T.Vector3(0, -0.3, 0), up.clone(), 5.6 + r() * 1.2, 0.36 + r() * 0.08, 0);
  else { // coastal pine: leaning trunk, tiers of flat cloud-like pads
    const H = 9.5 + r() * 2.5, lx = (r() - 0.5) * 1.8, lz = (r() - 0.5) * 1.8, tr = (k: number) => new T.Vector3(lx * k * k + Math.sin(k * 5 + seed) * 0.25, H * k - 0.3, lz * k * k + Math.cos(k * 4 + seed) * 0.2); tube([0, 0.3, 0.6, 0.85, 1].map(tr), 0.34, 0.09, 9); const n = 13;
    for (let i = 0; i < n; i++) { const k = 0.34 + (0.66 * i) / (n - 1), a = i * 2.4 + r() * 0.6, L = (1 - k) * 3.4 + 1.1 + r() * 0.7, p = tr(k), e = p.clone().add(new T.Vector3(Math.cos(a) * L, 0.35 + r() * 0.5, Math.sin(a) * L)); if (i < n - 1) tube([p, p.clone().lerp(e, 0.5).add(new T.Vector3(0, -0.12, 0)), e], 0.1 * (1.2 - k), 0.03, 5); const R = 1.25 + (1 - k) * 0.9; for (let q = 0; q < 9; q++) { const b = r() * 6.28, d = Math.sqrt(r()) * R; tips.push({ p: (i === n - 1 ? tr(1) : e).clone().add(new T.Vector3(Math.cos(b) * d, (1 - (d / R) ** 2) * 0.55 + r() * 0.15, Math.sin(b) * d)), w: 1 }); } }
  }
  const box = new T.Box3().setFromPoints(tips.map((t) => t.p)), c = box.getCenter(new T.Vector3()), R = box.getSize(new T.Vector3()).length() / 2;
  const cards = (count: number, size: number) => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], q = new T.Quaternion(), e = new T.Euler(), rr = rng(seed + count);
    for (let i = 0; i < count; i++) {
      const t = tips[Math.floor(rr() * tips.length)].p, o = new T.Vector3(rr() - 0.5, (rr() - 0.5) * 0.7, rr() - 0.5).multiplyScalar(pine ? 0.7 : 1.9).add(t), s = size * (0.75 + rr() * 0.5);
      q.setFromEuler(e.set((rr() - 0.5) * (pine ? 1.9 : 2.4) + (pine ? 1.57 : 0), rr() * 6.28, (rr() - 0.5) * 2.4)); const dn = o.clone().sub(c), k = Math.min(1, dn.length() / (R * 0.8)), sh = lerp(0.36, 1.05, k * k) * lerp(0.75, 1.05, (o.y - box.min.y) / (box.max.y - box.min.y)); dn.normalize().multiplyScalar(0.8).add(new T.Vector3(0, 0.35, 0));
      const b = pos.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = new T.Vector3((x * s) / 2, (y * s) / 2, 0).applyQuaternion(q), nn = dn.clone().addScaledVector(v, 0.35).normalize(); pos.push(o.x + v.x, o.y + v.y, o.z + v.z); nor.push(nn.x, nn.y, nn.z); uv.push((x + 1) / 2, (y + 1) / 2); col.push(sh, sh * lerp(0.8, 1, k), sh * lerp(0.5, 1, k)); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
  };
  return { wood: wood.merged().get('w')!, woodFar: lite.merged().get('w')!, near: pine ? cards(620, 1.35) : cards(940, 1.72), far: pine ? cards(210, 2.2) : cards(270, 3.0), h: box.max.y };
}
export function treeKit(a: Assets, pine = false): TreeKit {
  const cluster = pine ? sprayTex() : clusterTex();
  // Diffuse-only foliage: cheaper on the biggest source of overdraw, and it keeps the deep saturated autumn colour
  const leaf = patch(new T.MeshLambertMaterial({ map: cluster, alphaTest: 0.5, alphaToCoverage: a.q.msaa > 0, side: T.DoubleSide, vertexColors: true }), { wind: 0.4, glow: 0.62 });
  const bush = (() => { const b = new Batch(), r = rng(5); for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r() * 0.8, g = new T.PlaneGeometry(1.1, 1.1); const y = 0.25 + r() * 0.75 * (1 - d * 0.6); b.add('l', g, { m: xf(Math.cos(a) * d, y, Math.sin(a) * d, r() * 6.28, (r() - 0.5) * 1.6), color: new T.Color().setScalar(0.45 + y * 0.6) }); } const g = b.merged().get('l')!, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new T.Vector3(p.getX(i), p.getY(i) + 0.3, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; })();
  return { bark: a.pbr('bark_brown_02', { fx: { macro: 0.3 } }), leaf, variants: pine ? [grow(3, true), grow(17), grow(42, true)] : [grow(3), grow(17), grow(42)], bush, card: cardKit(pine ? 'round' : 'maple', a.q.msaa > 0) };
}
export const AUTUMN = [0xff8a1a, 0xf76d12, 0xffa325, 0xffbe35, 0xf0560f, 0xffce4a, 0xf98216, 0xe0581a];

export interface Spot { v: number; m: T.Matrix4; c: T.Color }
/** One chunk of trees with two leaf LODs. */
export class Grove {
  g = new T.Group(); centre = new T.Vector3(); private near: T.Object3D[] = []; private far: T.Object3D[] = []; private card?: T.InstancedMesh; radius = 0;
  constructor(kit: TreeKit, spots: Spot[], lod: boolean, cards = false) {
    const box = new T.Box3(), p = new T.Vector3(); for (const s of spots) box.expandByPoint(p.setFromMatrixPosition(s.m)); box.getCenter(this.centre); this.radius = box.getSize(p).length() / 2;
    kit.variants.forEach((v, i) => {
      const l = spots.filter((s) => s.v === i); if (!l.length) return;
      const inst = (geo: T.BufferGeometry, mat: T.Material, tint: boolean) => { const m = new T.InstancedMesh(geo, mat, l.length); l.forEach((s, k) => { m.setMatrixAt(k, s.m); if (tint) m.setColorAt(k, s.c); }); m.castShadow = true; m.receiveShadow = !tint; m.computeBoundingSphere(); this.g.add(m); return m; };
      if (v.woodFar) this.far.push(inst(v.woodFar, kit.bark, false)); if (lod) { if (v.wood) this.near.push(inst(v.wood, kit.bark, false)); this.near.push(inst(v.near, kit.leaf, true)); } this.far.push(inst(v.far, kit.leaf, true));
    });
    if (cards) { const m = (this.card = new T.InstancedMesh(kit.card.geo, kit.card.mat, spots.length)), M = new T.Matrix4(), c = new T.Color(); spots.forEach((s, i) => { const h = kit.variants[s.v].h + 0.9; m.setMatrixAt(i, M.copy(s.m).scale(p.set(h * 1.05, h, h * 1.05))); m.setColorAt(i, c.copy(s.c).multiplyScalar(0.72)); }); m.layers.set(1); m.computeBoundingSphere(); this.g.add(m); }
  }
  update(cam: T.Vector3, dist: number, shadow: number, cardAt = 1e9, mirrorAt = 120) {
    const d = cam.distanceTo(this.centre) - this.radius, n = this.near.length > 0 && d < dist;
    const k = !!this.card && d > cardAt; const close = !this.card || d < Math.min(cardAt, mirrorAt); // what the water reflects should match what stands beside it
    const set = (o: T.Object3D, main: boolean, mirror: boolean) => { o.layers.mask = (main ? 1 : 0) | (mirror ? 2 : 0); }; if (this.card) set(this.card, k, !close); for (const o of this.near) set(o, n && !k, false); for (const o of this.far) set(o, !n && !k, close);
    const cast = d < shadow; for (const o of this.g.children) o.castShadow = cast && o !== this.card;
  }
}
/** Three crossed cards with a painted silhouette, one unit tall. */
function cardKit(kind: 'fir' | 'maple' | 'round', smoothEdge = false) {
  const r = rng(kind === 'fir' ? 3 : 9), hue = kind === 'round' ? 80 : 38;
  const tex = canvasTex(256, 512, (c) => {
    if (kind === 'fir') { c.fillStyle = '#3a2a1c'; c.fillRect(122, 440, 12, 72); for (let y = 18; y < 480; y += 9) { const w = ((y - 10) / 470) * 104; for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 2 * w, l = 20 + r() * 34 + (Math.abs(x) / 104) * 8; c.fillStyle = `hsl(${95 + r() * 30},26%,${l}%)`; c.beginPath(); c.moveTo(128 + x * 0.8, y - 9); c.lineTo(128 + x * 1.12, y + 13 + r() * 7); c.lineTo(128 + x * 0.6, y + 8); c.fill(); } } }
    else { c.fillStyle = '#4a3220'; c.fillRect(119, 300, 18, 212); const blobs = Array.from({ length: 11 }, (_, i) => [128 + Math.cos(i * 2.4) * (22 + r() * 48), 70 + (i / 11) * 250 + r() * 20, 30 + r() * 22]); for (let i = 0; i < 1900; i++) { const q = blobs[i % 11], a = r() * 6.28, d = Math.sqrt(r()), x = q[0] + Math.cos(a) * d * q[2], y = q[1] + Math.sin(a) * d * q[2] * 1.15; c.save(); c.translate(x, y); c.rotate(r() * 6.28); maple(c, 6 + r() * 5, `hsl(${hue + r() * 14},${40 + r() * 30}%,${lerp(66, 22, (y - q[1] + q[2]) / (q[2] * 2.3)) + r() * 22}%)`, 'transparent'); c.restore(); } }
  });
  const b = new Batch(); for (let i = 0; i < 3; i++) { const g = new T.PlaneGeometry(kind === 'fir' ? 0.46 : 0.95, 1).translate(0, 0.5, 0); b.add('q', g, { m: xf(0, 0, 0, (i * Math.PI) / 3) }); }
  const g = b.merged().get('q')!, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new T.Vector3(p.getX(i) * 2.2, 0.35, p.getZ(i) * 2.2).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  const mat = patch(new T.MeshStandardMaterial({ map: tex, alphaTest: 0.45, alphaToCoverage: smoothEdge, side: T.DoubleSide, roughness: 1, envMapIntensity: 0.45 }), { glow: kind === 'fir' ? 0.04 : 0.1 });
  return { geo: g, mat };
}
/** Distant trees as cards. */
export function farTrees(kind: 'fir' | 'maple' | 'round', items: { x: number; y: number; z: number; s: number; c: T.Color }[], smoothEdge = false) {
  const { geo, mat } = cardKit(kind, smoothEdge), r = rng(4);
  const m = new T.InstancedMesh(geo, mat, items.length), M = new T.Matrix4(), q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0);
  items.forEach((t, i) => { M.compose(new T.Vector3(t.x, t.y - 0.3, t.z), q.setFromAxisAngle(Y, r() * 6.28), new T.Vector3(t.s, t.s * (0.85 + r() * 0.3), t.s)); m.setMatrixAt(i, M); m.setColorAt(i, t.c); });
  m.computeBoundingSphere(); m.castShadow = false; m.receiveShadow = false; return m;
}
export function rockGeo(seed: number) {
  const g = new T.IcosahedronGeometry(1, 5), p = g.attributes.position, r = rng(seed), k = Array.from({ length: 9 }, () => ({ n: new T.Vector3(r() - 0.5, r() - 0.4, r() - 0.5).normalize(), d: 0.62 + r() * 0.3 })), v = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const c of k) { const e = v.dot(c.n) - c.d; if (e > 0) v.addScaledVector(c.n, -e * 0.86); } const w = 1 + 0.05 * Math.sin(v.x * 9 + seed) * Math.sin(v.y * 8) * Math.sin(v.z * 7); p.setXYZ(i, v.x * w * 1.25, v.y * w * 0.82, v.z * w); }
  g.computeVertexNormals(); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 0.55 + p.getZ(i) * 0.2, p.getY(i) * 0.7 + p.getZ(i) * 0.45); g.setAttribute('color', new T.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); return g;
}

/** A tuft of individually modelled blades (no alpha, so no overdraw), tinted root to tip. */
export function tuftGeo(root: T.Color, tip: T.Color) {
  const r = rng(61), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = []; for (let i = 0; i < 8; i++) { const a = r() * 6.28, d = r() * 0.17, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.24 + r() * 0.36, w = 0.017 + r() * 0.014, f = r() * 6.28, lx = Math.cos(a) * h * (0.2 + r() * 0.4), lz = Math.sin(a) * h * (0.2 + r() * 0.4), b = pos.length / 3, k = 0.8 + r() * 0.4; const cx = Math.cos(f) * w, cz = Math.sin(f) * w; pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + lx * 0.4 + cx * 0.7, h * 0.62, z + lz * 0.4 + cz * 0.7, x + lx, h, z + lz); for (let q = 0; q < 4; q++) nor.push(0, 1, 0); const m = root.clone().lerp(tip, 0.62); for (const c of [root, root, m, tip]) col.push(c.r * k, c.g * k, c.b * k); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
