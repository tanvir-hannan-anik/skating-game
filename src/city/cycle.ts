import { clamp, lerp, smooth } from '../core/noise';
/** Time of day and weather as one continuous, repeating function of time. Every number is blended, so nothing ever switches. */
type C3 = [number, number, number];
export const SKIES = ['afternoon', 'sunset', 'dusk', 'night', 'overcast', 'mist', 'morning', 'day'] as const;
export type SkyId = (typeof SKIES)[number];
export interface Air { /** seconds into the loop */ t: number; name: string; /** the sky photograph now, the next one, and how far between them */ pic: SkyId; next: SkyId; blend: number; /** brightness and tint of the photograph */ gain: C3; /** compass and height of the sun or moon, degrees */ az: number; el: number; key: C3; keyI: number; sky: C3; ground: C3; hemi: number; zenith: C3; horizon: C3; fogD: number; cloud: number; /** street lamps, windows and neon, 0..1 */ night: number; stars: number; rain: number; /** soaked tarmac, 0..1 */ wet: number; puddle: number; storm: number; leaves: number; wind: number; env: number; exposure: number; soft: number }
type Key = Omit<Air, 't'> & { at: number };
const K = (at: number, name: string, o: Partial<Key>): Partial<Key> => ({ at, name, ...o });
const RAW: Partial<Key>[] = [
  K(0, 'Afternoon', { pic: 'afternoon', gain: [0.82, 0.78, 0.72], az: -34, el: 29, key: [1, 0.82, 0.62], keyI: 7.6, sky: [0.52, 0.62, 0.8], ground: [0.34, 0.29, 0.24], hemi: 0.5, zenith: [0.2, 0.3, 0.44], horizon: [0.5, 0.47, 0.42], fogD: 0.0014, cloud: 0.35, night: 0, stars: 0, rain: 0, wet: 0.04, puddle: 0.35, storm: 0, leaves: 0.12, wind: 0.6, env: 1.45, exposure: 1.08, soft: 1.4 }),
  K(75, 'Sunset', { pic: 'sunset', gain: [1.0, 0.8, 0.66], az: -40, el: 9, key: [1, 0.56, 0.3], keyI: 4.4, sky: [0.5, 0.5, 0.64], ground: [0.3, 0.24, 0.2], hemi: 0.5, zenith: [0.18, 0.2, 0.33], horizon: [0.62, 0.42, 0.32], cloud: 0.5, night: 0.25, env: 1.35, exposure: 1.12 }),
  K(115, 'Dusk', { pic: 'dusk', gain: [0.34, 0.33, 0.42], az: -42, el: 3, key: [0.8, 0.45, 0.4], keyI: 0, sky: [0.34, 0.37, 0.52], ground: [0.2, 0.18, 0.18], hemi: 0.5, zenith: [0.08, 0.1, 0.19], horizon: [0.2, 0.17, 0.2], fogD: 0.0024, night: 0.9, stars: 0.2, env: 0.95, exposure: 1.15 }),
  K(125, 'Dusk', { az: 118, el: 44, key: [0.62, 0.72, 1], keyI: 0 }),
  K(160, 'Night', { pic: 'night', gain: [0.034, 0.036, 0.046], keyI: 0.6, sky: [0.2, 0.24, 0.34], ground: [0.16, 0.13, 0.1], hemi: 0.42, zenith: [0.016, 0.02, 0.032], horizon: [0.062, 0.054, 0.052], fogD: 0.0029, cloud: 0.25, night: 1, stars: 1, wet: 0.1, puddle: 0.7, env: 1.2, exposure: 1.36, soft: 1.8 }),
  K(225, 'Night rain', { pic: 'overcast', gain: [0.075, 0.07, 0.07], keyI: 0.22, zenith: [0.026, 0.026, 0.03], horizon: [0.072, 0.064, 0.062], fogD: 0.0056, cloud: 0.9, stars: 0, rain: 0.75, wet: 1, puddle: 1, wind: 1, hemi: 0.75, env: 1.5, exposure: 1.62 }),
  K(280, 'Storm', { gain: [0.085, 0.082, 0.088], keyI: 0.22, hemi: 0.95, exposure: 1.75, horizon: [0.062, 0.057, 0.058], fogD: 0.0078, cloud: 1, rain: 1, storm: 1, wind: 2.2, leaves: 0.4 }),
  K(320, 'Storm', { storm: 0.8, rain: 0.9, keyI: 0 }),
  K(330, 'Clearing', { gain: [0.16, 0.165, 0.18], az: 96, el: 8, key: [0.8, 0.82, 0.9], keyI: 0, storm: 0, rain: 0.35, wind: 0.9, leaves: 0.08 }),
  K(375, 'Foggy dawn', { pic: 'mist', gain: [0.98, 0.95, 0.93], az: 92, el: 11, key: [1, 0.86, 0.74], keyI: 1.2, sky: [0.6, 0.64, 0.7], ground: [0.36, 0.34, 0.32], hemi: 0.75, zenith: [0.4, 0.44, 0.5], horizon: [0.53, 0.53, 0.54], fogD: 0.0125, cloud: 0.7, night: 0.45, stars: 0, rain: 0, wet: 0.75, puddle: 1, wind: 0.35, env: 1.1, exposure: 1.04, soft: 2.6 }),
  K(440, 'Autumn morning', { pic: 'morning', gain: [1.05, 0.98, 0.9], az: 84, el: 21, key: [1, 0.86, 0.68], keyI: 5.4, sky: [0.55, 0.66, 0.86], ground: [0.36, 0.3, 0.24], hemi: 0.5, zenith: [0.2, 0.32, 0.5], horizon: [0.6, 0.6, 0.58], fogD: 0.0026, cloud: 0.35, night: 0, wet: 0.15, puddle: 0.75, leaves: 0.8, wind: 1.1, env: 1.4, exposure: 1.05, soft: 1.4 }),
  K(505, 'Clear day', { pic: 'day', gain: [1.02, 1, 0.98], az: 72, el: 44, key: [1, 0.96, 0.9], keyI: 6, sky: [0.6, 0.72, 0.92], ground: [0.36, 0.33, 0.29], hemi: 0.5, zenith: [0.17, 0.27, 0.5], horizon: [0.56, 0.62, 0.7], fogD: 0.0015, cloud: 0.4, wet: 0.04, puddle: 0.4, leaves: 0.2, wind: 0.8, env: 1.35, exposure: 1.0 }),
  K(550, 'Clear day', { az: 72, el: 30, keyI: 0.9, cloud: 0.85 }), // a cloud bank passes while the light changes sides
  K(560, 'Clear day', { az: -30, el: 36, keyI: 0.9, cloud: 0.8 }),
];
export const LOOP = 620;
const KEYS: Key[] = []; for (const k of RAW) KEYS.push({ ...(KEYS[KEYS.length - 1] ?? {}), ...k } as Key); KEYS.push({ ...KEYS[0], at: LOOP });
const mix = (a: C3, b: C3, k: number): C3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export function airAt(time: number): Air {
  const t = ((time % LOOP) + LOOP) % LOOP; let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1].at) i++; const a = KEYS[i], b = KEYS[i + 1], k = smooth(0, 1, clamp((t - a.at) / (b.at - a.at))), out: any = { t, name: k < 0.5 ? a.name : b.name, pic: a.pic, next: b.pic, blend: a.pic === b.pic ? 0 : k };
  for (const n of Object.keys(a) as (keyof Key)[]) { if (n === 'at' || n === 'name' || n === 'pic' || n === 'next' || n === 'blend') continue; const x = a[n], y = b[n]; out[n] = Array.isArray(x) ? mix(x, y as C3, k) : lerp(x as number, y as number, k); }
  return out as Air;
}
/** Direction towards the sun or moon. */
export const sunOf = (a: Pick<Air, 'az' | 'el'>): C3 => { const h = (a.az * Math.PI) / 180, e = (Math.max(a.el, 5) * Math.PI) / 180; return [Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e)]; };
/** Lightning as a brightness, the same for everyone at the same moment. */
export function flash(time: number, storm: number) { if (storm < 0.3) return 0; const n = Math.floor(time / 5.5), r = Math.abs(Math.sin(n * 91.7) * 43758.5) % 1; if (r > 0.75) return 0; const u = time - n * 5.5 - r * 3.4; return u < 0 || u > 0.55 ? 0 : storm * (Math.exp(-u * 16) + 0.7 * Math.exp(-Math.abs(u - 0.2) * 24)); }
