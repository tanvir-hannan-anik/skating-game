import * as T from 'three';
import type { Grade } from './post';

/** One season = one consistent set of light, sky, foliage, ground and weather. Nothing is mixed across seasons. */
export { SEASONS, type Season } from './weather-names';
import type { Season } from './weather-names';
export interface Look {
  sky: 'clear' | 'autumn' | 'rain' | 'sunset'; sun: T.Vector3; key: number; keyI: number; glow: [number, number, number]; hemi: [number, number, number]; fog: [number, number, number]; fogD: number; mist: number; skyK: number; env: number;
  leaves: number[]; pine: boolean; ground: 'forest_leaves_02' | 'leafy_grass'; groundTint: number; far: [number, number, number]; grass: [number, number]; grassK: number; falling: number; litter: number;
  wet: number; puddles: number; rain: number; water: number; shafts: number; /** strength of drifting cloud shadows */ cloud: number; grade: Grade; ambLeaf: [number, number, number]; dust: number;
}
const S = (az: number, el: number) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
const AUT = [0xff8a1a, 0xf76d12, 0xffa325, 0xffbe35, 0xf0560f, 0xffce4a, 0xf98216, 0xe0581a], GRN = [0x5fae3a, 0x4a9a34, 0x7cc142, 0x3f8a36, 0x6db53c, 0x8fcb4e, 0x55a23a, 0x479238], WETG = [0x4d8f45, 0x3f7f40, 0x5f9f4c, 0x387440, 0x558f48, 0x6aa552, 0x44864a, 0x4a8a40];
export const RACE: Record<Season, Look> = {
  clear: { sky: 'clear', sun: S(-118, 46), key: 0xfff1d6, keyI: 4.6, glow: [1, 0.95, 0.82], hemi: [0xcfe8ff, 0x9fc070, 1.7], fog: [0.42, 0.64, 0.84], fogD: 0.00036, mist: 0.12, skyK: 1.12, env: 0.95, leaves: GRN, pine: true, ground: 'leafy_grass', groundTint: 0xb4e06a, far: [0x4f8f3c, 0x3d7a3a, 0x9aa98a], grass: [0x3f8a2c, 0xa9e052], grassK: 1, falling: 0.12, litter: 0.05,
    wet: 0.3, puddles: 1, rain: 0, water: 0x0f7fa0, shafts: 0.35, cloud: 0.55, dust: 0xbfc4c4, ambLeaf: [0.5, 0.55, 0.5], grade: { lo: [0.96, 0.99, 1.06], hi: [1.02, 1.01, 0.98], sat: 1.2, con: 0.22, bloom: 0.45, exposure: 1.08, ao: 2 } },
  autumn: { sky: 'autumn', sun: S(62, 30), key: 0xffcf98, keyI: 5.2, glow: [1, 0.72, 0.42], hemi: [0xc9dcf5, 0x9a6238, 1.1], fog: [0.62, 0.58, 0.58], fogD: 0.0004, mist: 0.1, skyK: 1.0, env: 0.85, leaves: AUT, pine: false, ground: 'forest_leaves_02', groundTint: 0xffffff, far: [0x5a5a2a, 0xa35a22, 0x9a8a78], grass: [0x8a6a24, 0xe8b54a], grassK: 0.65, falling: 1.25, litter: 1.5,
    wet: 0, puddles: 0, rain: 0, water: 0x2f6f8a, shafts: 0.38, cloud: 0.35, dust: 0xc9a988, ambLeaf: [0.42, 0.34, 0.32], grade: { lo: [0.98, 0.96, 1.06], hi: [1.04, 1.0, 0.94], sat: 1.2, con: 0.24, bloom: 0.6, exposure: 1.02, ao: 2.6 } },
  rain: { sky: 'rain', sun: S(-60, 50), key: 0xd5e4f0, keyI: 1.5, glow: [0.6, 0.68, 0.74], hemi: [0xc6d8e6, 0x5f7660, 1.9], fog: [0.47, 0.56, 0.63], fogD: 0.0014, mist: 1, skyK: 0.95, env: 1.0, leaves: WETG, pine: true, ground: 'leafy_grass', groundTint: 0x86b066, far: [0x3b6a42, 0x35603e, 0x75837f], grass: [0x2f6a34, 0x7fb85a], grassK: 1, falling: 0.18, litter: 0.12,
    wet: 1, puddles: 1.15, rain: 1, water: 0x3f6470, shafts: 0, cloud: 0, dust: 0xaebcc4, ambLeaf: [0.5, 0.56, 0.55], grade: { lo: [0.95, 0.99, 1.08], hi: [0.99, 1.01, 1.02], sat: 1.06, con: 0.22, bloom: 0.5, exposure: 1.06, ao: 1.8 } },
};
/** A stadium after dark: floodlights and neon carry the scene, the season still decides rain and puddles. */
export const atNight = (l: Look): Look => ({ ...l, sky: 'sunset', sun: S(-120, 52), key: 0xc4d4ff, keyI: 2.3, glow: [0.55, 0.62, 0.95], hemi: [0x6470b8, 0x40304a, 0.95], fog: [0.045, 0.05, 0.12], fogD: Math.max(l.fogD, 0.0032), mist: l.mist * 0.5, skyK: 0.13, env: 0.55, cloud: 0, shafts: 0, dust: 0x8a90b0, ambLeaf: [0.2, 0.2, 0.32], water: 0x101a3a, grade: { lo: [0.94, 0.95, 1.12], hi: [1.02, 0.99, 1.04], sat: 1.22, con: 0.24, bloom: 0.95, exposure: 1.25, ao: 1.8 } });
/** The stadium keeps its own light but obeys the same weather rules. */
export const PARK: Record<Season, Look> = {
  clear: { ...RACE.clear, sun: S(-128, 44), fog: [0.5, 0.68, 0.84], fogD: 0.0016, grade: { ...RACE.clear.grade, exposure: 0.92, sat: 1.12 } },
  autumn: { ...RACE.autumn, sky: 'sunset', sun: S(-126, 24), key: 0xffba86, keyI: 5, glow: [1, 0.64, 0.42], hemi: [0xdcd0ee, 0x9a7058, 1.05], fog: [0.66, 0.5, 0.52], fogD: 0.002, skyK: 1.1, grade: { ...RACE.autumn.grade, lo: [0.99, 0.95, 1.04], hi: [1.05, 0.99, 0.94], sat: 1.08, exposure: 1.0 } },
  rain: { ...RACE.rain, sun: S(-128, 48), fogD: 0.0042 },
};
