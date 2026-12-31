import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/core/assets', () => ({ U: { time: { value: 0 } } })); vi.mock('../src/core/display', () => ({ LOOK: {}, LOOK_GLSL: '' }));
import { join, type Chr } from '../src/skater/chr';
/** One triangle per part: [part, u, v, height]. */
const model = (tris: [number, number, number, number][], fit: [number, number], hair = false): Chr => {
  const n = tris.length * 3, a = (w: number, f: (t: (typeof tris)[0], c: number) => number, C: any, norm = false) => new T.BufferAttribute(C.from({ length: n * w }, (_: unknown, i: number) => f(tris[Math.floor(i / w / 3)], i % w)), w, norm);
  const at: any = { position: a(3, (t, c) => (c === 1 ? t[3] : 0.1), Float32Array), normal: a(4, () => 0, Int8Array, true), uv: a(2, (t, c) => Math.round(t[1 + c] * 65535), Uint16Array, true), skinIndex: a(4, () => 0, Uint8Array), skinWeight: a(4, (_t, c) => (c ? 0 : 255), Uint8Array, true), aFx: a(4, (t, c) => (c ? 0 : t[0] * 60), Uint8Array, true) };
  const g = () => { const o = new T.BufferGeometry(); for (const k in at) o.setAttribute(k, at[k]); o.setIndex(new T.BufferAttribute(Uint16Array.from({ length: n }, (_, i) => i), 1)); return o; };
  return { geo: g(), low: g(), face: g(), springs: hair ? [{ root: 1, stiff: 1, drag: 0 }] : [], fit, bones: [{ name: 'head', parent: -1, pos: new T.Vector3(0, 1.5, 0) }] };
};
describe('joining a character and an outfit', () => {
  const head = model([[0, 0.1, 0.1, 1], [0, 0.4, 0.1, 1.6], [1, 0.3, 0.8, 1], [2, 0.2, 0.4, 1.7], [3, 0.8, 0.1, 1.6]], [2, 0.1], true), dress = model([[1, 0.3, 0.8, 1], [0, 0.1, 0.1, 1]], [1, 0.05]), j = join(head, dress), parts = Array.from({ length: j.geo.attributes.position.count / 3 }, (_, i) => Math.round((j.geo.attributes.aFx.getX(i * 3) * 255) / 60));
  it('keeps face, hair and features of the one, clothes and bare skin of the other', () => { expect(parts).toEqual([0, 2, 3, 1, 0]); expect(j.geo.index!.count).toBe(15); expect(j.springs).toHaveLength(1); });
  it('sets the character down on the soles of this outfit, at the character\'s own size', () => { const y = (i: number) => j.geo.attributes.position.getY(i * 3); expect(y(0)).toBeCloseTo(1.6 + 0.05 * 2); expect(j.bones[0].pos.y).toBeCloseTo(1.6); expect(y(3)).toBeCloseTo(2); expect(head.bones[0].pos.y).toBe(1.5); });
});
