import * as T from 'three';
import { Batch } from '../core/geo';
/** The coin of every mode: a rimmed disc with a star on both sides. */
export function coinGeo() {
  const b = new Batch(), prof = [[0, 0.018], [0.2, 0.018], [0.215, 0.034], [0.262, 0.034], [0.272, 0.02], [0.272, -0.02], [0.262, -0.034], [0.215, -0.034], [0.2, -0.018], [0, -0.018]].map(([x, y]) => new T.Vector2(x, -y));
  b.add('c', new T.LatheGeometry(prof, 36).toNonIndexed()); const sh = new T.Shape(); for (let i = 0; i < 10; i++) { const an = (i / 10) * 6.2832 - Math.PI / 2, R = i % 2 ? 0.062 : 0.145; sh[i ? 'lineTo' : 'moveTo'](Math.cos(an) * R, Math.sin(an) * R); }
  b.add('c', new T.ExtrudeGeometry(sh, { depth: 0.062, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1 }).translate(0, 0, -0.031).rotateX(Math.PI / 2)); const g = b.merged().get('c')!; g.computeVertexNormals(); g.rotateX(Math.PI / 2); return g;
}
export const coinMat = () => new T.MeshStandardMaterial({ color: 0xffb52a, metalness: 1, roughness: 0.2, emissive: 0xff8a10, emissiveIntensity: 0.55, envMapIntensity: 1.9 });
