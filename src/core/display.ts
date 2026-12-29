import * as T from 'three';
import type { Grade } from './post';
type V3 = [number, number, number];
const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081), sat1 = (v: number) => Math.min(1, Math.max(0, v)), st = (a: number, b: number, x: number) => { const t = sat1((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** What the post chain does to a colour: exposure, ACES, then the season's grade. CPU twin of post.ts, colours linear in and out. */
export function shown([x, y, z]: V3, g: Grade): V3 {
  const e = g.exposure / 0.6; x *= e; y *= e; z *= e;
  const r = fit(0.59719 * x + 0.35458 * y + 0.04823 * z), n = fit(0.076 * x + 0.90834 * y + 0.01566 * z), b = fit(0.0284 * x + 0.13383 * y + 0.83777 * z);
  const c = [1.60475 * r - 0.53108 * n - 0.07367 * b, -0.10208 * r + 1.10813 * n - 0.00605 * b, -0.00327 * r - 0.07276 * n + 1.07602 * b].map((v) => { const q = Math.sqrt(sat1(v)); return q + (q * q * (3 - 2 * q) - q) * g.con; }), l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, k = st(0.05, 0.75, l);
  return c.map((v, i) => { const q = Math.max(0, (l + (v - l) * g.sat) * (g.lo[i] + (g.hi[i] - g.lo[i]) * k)); return q * q; }) as V3;
}
/** Brightest scene value used, so a white shirt or eye never blooms. */
const TOP = 3.2;
/** The scene colour that ends up on screen as `want`, or the nearest one the grade can produce. */
export function unshown(want: V3, g: Grade): V3 {
  const x: V3 = want.map((v) => Math.max(0.002, v * 0.7)) as V3;
  for (let n = 0; n < 26; n++) { const y = shown(x, g); let off = 0; for (let i = 0; i < 3; i++) { off = Math.max(off, Math.abs(y[i] - want[i])); x[i] = Math.min(TOP, Math.max(0.0002, x[i] * Math.min(2.5, Math.max(0.4, (want[i] + 0.0008) / (y[i] + 0.0008))) ** 0.8)); } if (off < 0.0015) break; }
  return x;
}
export const LUT = 16;
/** Riders look up this table so their colours are the same in every season, stadium and graphics level. */
export const LOOK = { tLook: { value: null as T.Data3DTexture | null } };
let key = '';
export function keepColours(g: Grade) {
  const k = JSON.stringify(g); if (k === key) return; key = k; const d = new Uint16Array(LUT ** 3 * 4), h = T.DataUtils.toHalfFloat, n = LUT - 1; let o = 0;
  for (let b = 0; b < LUT; b++) for (let gr = 0; gr < LUT; gr++) for (let r = 0; r < LUT; r++) { const x = unshown([(r / n) ** 2, (gr / n) ** 2, (b / n) ** 2], g); d[o++] = h(x[0]); d[o++] = h(x[1]); d[o++] = h(x[2]); d[o++] = h(1); }
  const t = new T.Data3DTexture(d, LUT, LUT, LUT); t.type = T.HalfFloatType; t.format = T.RGBAFormat; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; LOOK.tLook.value?.dispose(); LOOK.tLook.value = t;
}
export const LOOK_GLSL = `uniform highp sampler3D tLook; vec3 onScreen(vec3 c){ return texture(tLook,sqrt(clamp(c,0.,.94))*${((LUT - 1) / LUT).toFixed(5)}+${(0.5 / LUT).toFixed(5)}).rgb; }`;
export const PLAIN_GRADE: Grade = { lo: [1, 1, 1], hi: [1, 1, 1], sat: 1, con: 0, bloom: 0, exposure: 1, ao: 0 };
