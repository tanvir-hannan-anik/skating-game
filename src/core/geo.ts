import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s1 = new T.Vector3();
/** Build a transform without allocating intermediates at the call site. */
export const xf = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(s, s, s));

export interface AddOpts { m?: T.Matrix4; color?: number | T.Color; /** box-projected UVs, repeats per metre */ uv?: number }

/** Collects geometry per material key so a whole area becomes a handful of draw calls. DOM-free. */
export class Batch {
  readonly parts = new Map<string, T.BufferGeometry[]>();
  add(key: string, geo: T.BufferGeometry, o: AddOpts = {}) {
    const g = geo.index ? geo.clone() : withIndex(geo.clone());
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (o.uv || !g.attributes.uv) boxUV(g, o.uv ?? 0.5); // projected in local space so rotated pieces keep straight courses
    if (o.m) g.applyMatrix4(o.m);
    if (!g.attributes.color || o.color !== undefined) {
      const c = o.color instanceof T.Color ? o.color : new T.Color(o.color ?? 0xffffff), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new T.BufferAttribute(a, 3));
    }
    g.clearGroups(); g.morphAttributes = {};
    let l = this.parts.get(key); if (!l) this.parts.set(key, (l = []));
    l.push(g);
    return this;
  }
  box(key: string, w: number, h: number, d: number, o: AddOpts = {}) { return this.add(key, new T.BoxGeometry(w, h, d), { uv: 0.5, ...o }); }
  cyl(key: string, r0: number, r1: number, h: number, seg = 12, o: AddOpts = {}) { return this.add(key, new T.CylinderGeometry(r0, r1, h, seg), o); }
  /** Cylinder between two points. */
  bar(key: string, a: T.Vector3, b: T.Vector3, r: number, seg = 8, o: AddOpts = {}) {
    v.subVectors(b, a); const len = v.length();
    q.setFromUnitVectors(s1.set(0, 1, 0), v.normalize());
    m4.compose(new T.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new T.Vector3(1, 1, 1));
    return this.add(key, new T.CylinderGeometry(r, r, len, seg), { ...o, m: m4.clone() });
  }
  /** Rectangular beam between two points. */
  beam(key: string, a: T.Vector3, b: T.Vector3, w: number, h: number, o: AddOpts = {}) {
    const d = new T.Vector3().subVectors(b, a), len = d.length();
    const m = new T.Matrix4().lookAt(b, a, Math.abs(d.y) / len > 0.99 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0));
    m.setPosition(new T.Vector3().addVectors(a, b).multiplyScalar(0.5));
    return this.add(key, new T.BoxGeometry(w, h, len), { uv: 0.5, ...o, m });
  }
  merged() {
    const out = new Map<string, T.BufferGeometry>();
    for (const [k, l] of this.parts) { const g = mergeGeometries(l, false); if (!g) throw new Error('merge failed: ' + k); out.set(k, g); }
    return out;
  }
  meshes(mats: Record<string, T.Material>, parent: T.Object3D, o: { cast?: (k: string) => boolean; receive?: boolean } = {}) {
    for (const [k, g] of this.merged()) {
      const mat = mats[k]; if (!mat) throw new Error('no material: ' + k);
      const m = new T.Mesh(g, mat);
      m.name = k; m.castShadow = o.cast ? o.cast(k) : true; m.receiveShadow = o.receive ?? true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      parent.add(m);
    }
    this.parts.clear();
  }
}
function withIndex(g: T.BufferGeometry) {
  const n = g.attributes.position.count, a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i;
  g.setIndex(new T.BufferAttribute(a, 1)); return g;
}
export function boxUV(g: T.BufferGeometry, k: number) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ny >= nx && ny >= nz) { a[i * 2] = x * k; a[i * 2 + 1] = -z * k; }
    else if (nx > nz) { a[i * 2] = z * k; a[i * 2 + 1] = y * k; }
    else { a[i * 2] = x * k; a[i * 2 + 1] = y * k; }
  }
  g.setAttribute('uv', new T.BufferAttribute(a, 2)); return g;
}
/** Grid surface from a parametric function; winding is u × v. */
export function surface(nu: number, nv: number, f: (u: number, v: number, p: T.Vector3) => [number, number] | void) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], p = new T.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const r = f(i / nu, j / nv, p); pos.push(p.x, p.y, p.z); uv.push(r ? r[0] : i / nu, r ? r[1] : j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
/** Flip triangle winding if a roughly convex shell points inward. */
export function outward(g: T.BufferGeometry) {
  g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new T.Vector3()), p = g.attributes.position, n = g.attributes.normal; let d = 0;
  for (let i = 0; i < p.count; i++) d += (p.getX(i) - c.x) * n.getX(i) + (p.getY(i) - c.y) * n.getY(i) + (p.getZ(i) - c.z) * n.getZ(i);
  if (d < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); }
  return g;
}
