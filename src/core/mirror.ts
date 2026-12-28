import * as T from 'three';
const n = new T.Vector3(), rp = new T.Vector3(), cp = new T.Vector3(), v = new T.Vector3(), t = new T.Vector3(), la = new T.Vector3(), rm = new T.Matrix4(), pl = new T.Plane(), cl = new T.Vector4(), q = new T.Vector4();
/** The mirrored view is a little wider than the screen, so rippled and curved water never samples past its edge. */
const OVER = 1.16;
/** R11F_G11F_B10F: HDR colour without alpha in 4 bytes. On integrated graphics memory traffic is the bottleneck. */
export const THIN = { format: T.RGBFormat, type: T.UnsignedInt101111Type } as const;
/** Planar reflection. Renders only layer 1 (sky, trees, riders, cars, structures) from the mirrored eye at reduced resolution. */
export class Mirror {
  rt: T.WebGLRenderTarget; cam = new T.PerspectiveCamera(); matrix = new T.Matrix4(); on = { value: 0 };
  /** wet materials read the mirror; while drawing into it they must be pointed at something else (WebGL forbids the feedback loop) */ slot?: { value: T.Texture | null }; idle: T.Texture | null = null;
  /** fraction of the drawing buffer height */
  constructor(public height: number, samples = 4, thin = false) { this.rt = new T.WebGLRenderTarget(16, 16, { ...(thin ? THIN : { type: T.HalfFloatType }), generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples }); this.cam.layers.set(1); }
  render(r: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, point: T.Vector3, normal: T.Vector3) {
    const h = Math.max(240, Math.round((r.domElement.height * this.height) / 8) * 8), w = Math.max(16, Math.round((h * camera.aspect) / 8) * 8); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    n.copy(normal); rp.copy(point); cp.setFromMatrixPosition(camera.matrixWorld); v.subVectors(rp, cp); if (v.dot(n) > 0) { this.on.value = 0; return; }
    v.reflect(n).negate().add(rp); rm.extractRotation(camera.matrixWorld); la.set(0, 0, -1).applyMatrix4(rm).add(cp); t.subVectors(rp, la).reflect(n).negate().add(rp); const c = this.cam; c.position.copy(v); c.up.set(0, 1, 0).applyMatrix4(rm).reflect(n); c.lookAt(t); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrix.elements[0] /= OVER; c.projectionMatrix.elements[5] /= OVER;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    pl.setFromNormalAndCoplanarPoint(n, rp).applyMatrix4(c.matrixWorldInverse); cl.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const P = c.projectionMatrix, e = P.elements; q.set((Math.sign(cl.x) + e[8]) / e[0], (Math.sign(cl.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cl.multiplyScalar(2 / cl.dot(q)); e[2] = cl.x; e[6] = cl.y; e[10] = cl.z + 1 - 0.003; e[14] = cl.w; c.projectionMatrixInverse.copy(P).invert();
    const au = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate, old = r.getRenderTarget(); r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; const was = this.on.value; this.on.value = 0; if (this.slot) this.slot.value = this.idle; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); if (this.slot) this.slot.value = this.rt.texture; r.setRenderTarget(old); r.shadowMap.autoUpdate = au; r.shadowMap.needsUpdate = nu; void was; this.on.value = 1;
  }
  dispose() { this.rt.dispose(); }
}
