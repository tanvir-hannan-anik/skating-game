import * as T from 'three';
import { clamp, lerp } from '../core/noise';
import { animeMaterial, type Gust, type Tint } from './chr';

let white: T.DataTexture | undefined; const blank = () => { if (!white) { white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; } return white; };
const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), qi = new T.Quaternion();
/** Cape or scarf: a small cloth simulated in world orientation but without translation, like the hair, so speed bends it instead of tearing it off. */
export class Drape {
  mesh: T.Mesh; private W: number; private H: number; private p: Float32Array; private o: Float32Array; private pos: T.BufferAttribute; private ready = false; private rx: number; private ry: number; private wide: number[] = [];
  constructor(readonly kind: 'cape' | 'scarf', gust: Gust, wet: { value: number }, tint: Tint) {
    const cape = kind === 'cape', W = (this.W = cape ? 8 : 3), H = (this.H = cape ? 10 : 11), len = cape ? 0.8 : 0.66, n = W * H, g = new T.BufferGeometry(), rest = new Float32Array(n * 3), fx = new Uint8Array(n * 4), uv = new Float32Array(n * 2), idx: number[] = [];
    this.ry = len / (H - 1); this.rx = 1 / (W - 1); for (let j = 0; j < H; j++) this.wide.push(cape ? lerp(0.32, 0.82, (j / (H - 1)) ** 0.75) : lerp(0.1, 0.15, j / (H - 1)));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; rest.set([(i * this.rx - 0.5) * this.wide[j], 1.42 - j * this.ry * (cape ? 1.2 : 1), 0], k * 3); fx.set([60, 24, 0, 0], k * 4); if (j && i) idx.push(k - W - 1, k - 1, k, k - W - 1, k, k - W); }
    this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.pos = new T.BufferAttribute(new Float32Array(n * 3), 3); this.pos.setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('aRest', new T.BufferAttribute(rest, 3)); g.setAttribute('aFx', new T.BufferAttribute(fx, 4, true)); g.setIndex(idx);
    this.mesh = new T.Mesh(g, animeMaterial(blank(), gust, wet, { ...tint, avg: { value: new T.Vector3(1, 1, 1) } }, false, true)); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.name = 'drape';
  }
  /** All positions in the rider's frame; q turns that frame into the world; wind is the apparent wind there. */
  update(dt: number, l: T.Vector3, r: T.Vector3, neck: T.Vector3, chest: T.Quaternion, hips: T.Vector3, q: T.Quaternion, wind: T.Vector3, t: number) {
    const { W, H, p, o } = this, cape = this.kind === 'cape', steps = 2, h = clamp(dt, 0, 0.033) / steps, back = c.set(0, 0, -1).applyQuaternion(chest).clone(), up = c.set(0, 1, 0).applyQuaternion(chest).clone(), side = c.set(1, 0, 0).applyQuaternion(chest).clone(), pin = new Float32Array(W * 3); qi.copy(q).invert();
    for (let i = 0; i < W; i++) { const u = i * this.rx - 0.5; if (cape) a.copy(l).lerp(r, 0.5 - u * 0.96).addScaledVector(back, 0.085 - 0.05 * Math.abs(u)).addScaledVector(up, 0.055 - 0.05 * Math.abs(u)); else a.copy(neck).addScaledVector(back, 0.075).addScaledVector(up, 0.015).addScaledVector(side, 0.035 + u * 0.1); a.applyQuaternion(q); pin.set([a.x, a.y, a.z], i * 3); }
    if (!this.ready || dt > 0.2) { b.copy(back).multiplyScalar(0.25).addScaledVector(up, -1).normalize().applyQuaternion(q); a.copy(side).applyQuaternion(q); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, e = (i * this.rx - 0.5) * (this.wide[j] - this.wide[0]); for (let d = 0; d < 3; d++) o[k + d] = p[k + d] = pin[i * 3 + d] + b.getComponent(d) * j * this.ry + a.getComponent(d) * e; } this.ready = true; }
    const ws = Math.min(wind.length(), 30), wk = ws > 0.1 ? Math.min(ws, 24) / ws : 0, keep = Math.exp(-h * 3.2);
    for (let s = 0; s < steps && h > 0; s++) {
      for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 3, f = j / (H - 1), g1 = Math.sin(t * 9 - j * 1.1 + i * 0.7) * 0.6 + Math.sin(t * 15.7 - j * 1.9 - i * 1.3) * 0.4, puff = 0.62 + 0.38 * g1;
        for (let d = 0; d < 3; d++) { const v = (p[k + d] - o[k + d]) * keep; o[k + d] = p[k + d]; p[k + d] += v + h * h * (wind.getComponent(d) * wk * 1.05 * puff + (d === 1 ? -9.8 + g1 * ws * 0.75 * f : Math.cos(t * 11 + i * 1.6 - j) * ws * 0.3 * f));
        if (cape) { const sp = (i / (W - 1) - 0.5) * h * h * 26 * f; a.copy(side).applyQuaternion(q); p[k] += a.x * sp; p[k + 1] += a.y * sp; p[k + 2] += a.z * sp; } }
      }
      for (let it = 0; it < 5; it++) {
        p.set(pin, 0);
        const link = (m: number, n: number, L: number, top: boolean) => { const x = p[n] - p[m], y = p[n + 1] - p[m + 1], z = p[n + 2] - p[m + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6, e = (d - L) / d, w = top ? 1 : 0.5; if (!top) { p[m] += x * e * 0.5; p[m + 1] += y * e * 0.5; p[m + 2] += z * e * 0.5; } p[n] -= x * e * w; p[n + 1] -= y * e * w; p[n + 2] -= z * e * w; };
        for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3; link(k - W * 3, k, this.ry, j === 1); if (i) link(k - 3, k, this.wide[j] * this.rx, false); }
      }
      // keep it out of the torso and legs, and off the ground
      for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 3; a.set(p[k], p[k + 1], p[k + 2]).applyQuaternion(qi); const f = clamp((neck.y - a.y) / Math.max(0.05, neck.y - hips.y), 0, 1.6); b.copy(neck).lerp(hips, Math.min(f, 1)); b.y = a.y; c.copy(a).sub(b); const R = f > 1 ? 0.17 : 0.15, d = Math.hypot(c.x, c.z);
        if (d < R) { if (d < 0.02 || c.dot(back) < -0.04) { a.x = b.x + back.x * R; a.z = b.z + back.z * R; } else { a.x = b.x + (c.x / d) * R; a.z = b.z + (c.z / d) * R; } } a.y = Math.max(a.y, 0.03); a.applyQuaternion(q); p[k] = a.x; p[k + 1] = a.y; p[k + 2] = a.z;
      }
    }
    for (let k = 0; k < W * H; k++) { a.set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]).applyQuaternion(qi); this.pos.setXYZ(k, a.x, a.y, a.z); } this.pos.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as T.Material).dispose(); }
}
