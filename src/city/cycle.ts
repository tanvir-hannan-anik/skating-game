import { clamp, lerp, smooth } from '../core/noise';
/** Time of day and weather as one continuous, repeating function of time. Every number is blended, so nothing ever switches. */
type C3 = [number, number, number];
export interface Air { /** seconds into the loop */ t: number; name: string; /** compass and height of the sun or moon, degrees */ az: number; el: number; key: C3; keyI: number; sky: C3; ground: C3; hemi: number; zenith: C3; horizon: C3; fogD: number; cloud: number; /** street lamps, windows and neon, 0..1 */ night: number; stars: number; rain: number; /** soaked tarmac, 0..1 */ wet: number; puddle: number; storm: number; leaves: number; wind: number; env: number; exposure: number; soft: number }
type Key = Omit<Air, 't'> & { at: number };
const K = (at: number, name: string, o: Partial<Key>): Partial<Key> => ({ at, name, ...o });
const RAW: Partial<Key>[] = [
  K(0, 'Afternoon', { az: -58, el: 27, key: [1, 0.77, 0.5], keyI: 6.2, sky: [0.5, 0.62, 0.86], ground: [0.45, 0.32, 0.22], hemi: 0.72, zenith: [0.16, 0.33, 0.55], horizon: [0.84, 0.6, 0.32], fogD: 0.0015, cloud: 0.42, night: 0, stars: 0, rain: 0, wet: 0.05, puddle: 0.35, storm: 0, leaves: 0.15, wind: 0.6, env: 0.7, exposure: 1.0, soft: 1.3 }),
  K(75, 'Sunset', { az: -62, el: 9, key: [1, 0.5, 0.24], keyI: 4.4, sky: [0.62, 0.55, 0.72], ground: [0.48, 0.32, 0.28], hemi: 0.7, zenith: [0.13, 0.17, 0.38], horizon: [0.95, 0.38, 0.17], cloud: 0.5, night: 0.25, env: 0.85, exposure: 1.08 }),
  K(115, 'Dusk', { az: -64, el: 3, key: [0.8, 0.36, 0.4], keyI: 0, sky: [0.36, 0.36, 0.62], ground: [0.24, 0.2, 0.3], hemi: 0.95, zenith: [0.07, 0.1, 0.27], horizon: [0.5, 0.24, 0.36], fogD: 0.0026, night: 0.9, stars: 0.25, env: 0.7, exposure: 1.15 }),
  K(125, 'Dusk', { az: 118, el: 44, key: [0.5, 0.62, 1], keyI: 0 }),
  K(160, 'Night', { keyI: 0.85, sky: [0.2, 0.25, 0.5], ground: [0.16, 0.13, 0.24], hemi: 0.85, zenith: [0.018, 0.026, 0.075], horizon: [0.13, 0.085, 0.19], fogD: 0.003, cloud: 0.3, night: 1, stars: 1, wet: 0.1, puddle: 0.7, env: 0.75, exposure: 1.2, soft: 1.8 }),
  K(225, 'Night rain', { keyI: 0.35, zenith: [0.022, 0.028, 0.06], horizon: [0.12, 0.09, 0.17], fogD: 0.0058, cloud: 0.95, stars: 0, rain: 0.75, wet: 1, puddle: 1, wind: 1, exposure: 1.22 }),
  K(280, 'Storm', { keyI: 0.25, horizon: [0.1, 0.085, 0.15], fogD: 0.0078, cloud: 1, rain: 1, storm: 1, wind: 2.2, leaves: 0.5 }),
  K(320, 'Storm', { storm: 0.8, rain: 0.9, keyI: 0 }),
  K(330, 'Clearing', { az: 96, el: 8, key: [0.8, 0.8, 0.9], keyI: 0, storm: 0, rain: 0.35, wind: 0.9, leaves: 0.1 }),
  K(375, 'Foggy dawn', { az: 92, el: 11, key: [1, 0.82, 0.68], keyI: 1.5, sky: [0.66, 0.7, 0.8], ground: [0.42, 0.4, 0.42], hemi: 1.45, zenith: [0.4, 0.47, 0.58], horizon: [0.72, 0.66, 0.66], fogD: 0.0125, cloud: 0.7, night: 0.45, stars: 0, rain: 0, wet: 0.75, puddle: 1, wind: 0.35, env: 1, exposure: 1.05, soft: 2.6 }),
  K(440, 'Autumn morning', { az: 84, el: 24, key: [1, 0.82, 0.58], keyI: 4.6, sky: [0.68, 0.78, 0.94], ground: [0.55, 0.42, 0.3], hemi: 0.85, zenith: [0.17, 0.36, 0.66], horizon: [0.74, 0.64, 0.5], fogD: 0.0021, cloud: 0.35, night: 0, wet: 0.15, puddle: 0.75, leaves: 1, wind: 1.1, exposure: 1, soft: 1.3 }),
  K(505, 'Clear day', { az: 72, el: 44, key: [1, 0.94, 0.84], keyI: 5, sky: [0.7, 0.84, 1], ground: [0.5, 0.45, 0.38], hemi: 0.9, zenith: [0.1, 0.29, 0.64], horizon: [0.52, 0.66, 0.8], fogD: 0.0014, cloud: 0.45, wet: 0.05, puddle: 0.4, leaves: 0.3, wind: 0.8, exposure: 0.98 }),
  K(550, 'Clear day', { az: 72, el: 30, keyI: 0.9, cloud: 0.85 }), // a cloud bank passes while the light changes sides
  K(560, 'Clear day', { az: -54, el: 34, keyI: 0.9, cloud: 0.8 }),
];
export const LOOP = 620;
const KEYS: Key[] = []; for (const k of RAW) KEYS.push({ ...(KEYS[KEYS.length - 1] ?? {}), ...k } as Key); KEYS.push({ ...KEYS[0], at: LOOP });
const mix = (a: C3, b: C3, k: number): C3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export function airAt(time: number): Air {
  const t = ((time % LOOP) + LOOP) % LOOP; let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1].at) i++; const a = KEYS[i], b = KEYS[i + 1], k = smooth(0, 1, clamp((t - a.at) / (b.at - a.at))), out: any = { t, name: k < 0.5 ? a.name : b.name };
  for (const n of Object.keys(a) as (keyof Key)[]) { if (n === 'at' || n === 'name') continue; const x = a[n], y = b[n]; out[n] = Array.isArray(x) ? mix(x, y as C3, k) : lerp(x as number, y as number, k); }
  return out as Air;
}
/** Direction towards the sun or moon. */
export const sunOf = (a: Pick<Air, 'az' | 'el'>): C3 => { const h = (a.az * Math.PI) / 180, e = (Math.max(a.el, 5) * Math.PI) / 180; return [Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e)]; };
/** Lightning as a brightness, the same for everyone at the same moment. */
export function flash(time: number, storm: number) { if (storm < 0.3) return 0; const n = Math.floor(time / 5.5), r = Math.abs(Math.sin(n * 91.7) * 43758.5) % 1; if (r > 0.75) return 0; const u = time - n * 5.5 - r * 3.4; return u < 0 || u > 0.55 ? 0 : storm * (Math.exp(-u * 16) + 0.7 * Math.exp(-Math.abs(u - 0.2) * 24)); }
