import * as T from 'three';
import type { Grade } from './post';

/** One season = one consistent set of light, sky, foliage, ground and weather. Nothing is mixed across seasons. */
export { SEASONS, type Season } from './weather-names';
import type { Season } from './weather-names';
export interface Look {
  /** file in assets/sky */ sky: string; /** the panorama is shown exactly as painted */ painted?: boolean; sun: T.Vector3; key: number; keyI: number; glow: [number, number, number]; hemi: [number, number, number]; fog: [number, number, number]; fogD: number; mist: number; skyK: number; env: number;
  leaves: number[]; pine: boolean; ground: 'forest_leaves_02' | 'leafy_grass'; groundTint: number; far: [number, number, number]; grass: [number, number]; grassK: number; falling: number; litter: number;
  wet: number; puddles: number; rain: number; water: number; shafts: number; /** which of a road's three colour sets to use, when it is not the one the light suggests */ tone?: Season; /** what drifts through the air: the road's own flakes, petals or leaves */ flake?: 'snow' | 'petal'; /** strength of drifting cloud shadows */ cloud: number; /** brightness of the asphalt */ road: number; /** how much sky the lake shows */ lake: number; /** sharpness of cast shadows: small = crisp */ soft: number; grade: Grade; ambLeaf: [number, number, number]; dust: number;
}
const S = (az: number, el: number) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
const AUT = [0xff8a1a, 0xf76d12, 0xffa325, 0xffbe35, 0xf0560f, 0xffce4a, 0xf98216, 0xe0581a], GRN = [0x5fae3a, 0x4a9a34, 0x7cc142, 0x3f8a36, 0x6db53c, 0x8fcb4e, 0x55a23a, 0x479238], WETG = [0x63a955, 0x529a4e, 0x7ab85c, 0x4a8e4c, 0x6aab56, 0x86c264, 0x58a058, 0x5fa450];
export const RACE: Record<Season, Look> = {
  clear: { sky: 'clear', sun: S(-118, 46), key: 0xfff1d6, keyI: 4.6, glow: [1, 0.95, 0.82], hemi: [0xcfe8ff, 0x9fc070, 1.7], fog: [0.42, 0.64, 0.84], fogD: 0.00036, mist: 0.12, skyK: 1.12, env: 0.95, leaves: GRN, pine: true, ground: 'leafy_grass', groundTint: 0xb4e06a, far: [0x4f8f3c, 0x3d7a3a, 0x9aa98a], grass: [0x3f8a2c, 0xa9e052], grassK: 1, falling: 0.12, litter: 0.05,
    wet: 0.3, puddles: 1, rain: 0, water: 0x0f7fa0, shafts: 0.3, cloud: 0.5, road: 1.5, lake: 1.1, soft: 1.5, dust: 0xbfc4c4, ambLeaf: [0.5, 0.55, 0.5], grade: { lo: [0.96, 0.99, 1.06], hi: [1.02, 1.01, 0.98], sat: 1.18, con: 0.17, bloom: 0.42, exposure: 1.1, ao: 2 } },
  autumn: { sky: 'autumn', sun: S(38, 37), key: 0xffd3a0, keyI: 6.4, glow: [1, 0.76, 0.48], hemi: [0xbfd6f7, 0xb07a4c, 1.35], fog: [0.6, 0.62, 0.68], fogD: 0.00028, mist: 0.05, skyK: 1.05, env: 0.95, leaves: AUT, pine: false, ground: 'forest_leaves_02', groundTint: 0xffffff, far: [0x5a5a2a, 0xa35a22, 0x9a8a78], grass: [0x8a6a24, 0xe8b54a], grassK: 0.65, falling: 1.25, litter: 1.5,
    wet: 0, puddles: 0, rain: 0, water: 0x1f6483, shafts: 0.24, cloud: 0.3, road: 2.1, lake: 0.6, soft: 1.3, dust: 0xc9a988, ambLeaf: [0.42, 0.34, 0.32], grade: { lo: [0.98, 0.96, 1.06], hi: [1.04, 1.0, 0.94], sat: 1.16, con: 0.15, bloom: 0.5, exposure: 1.04, ao: 2.4 } },
  rain: { sky: 'rain', sun: S(-60, 50), key: 0xe2ecf5, keyI: 2.1, glow: [0.62, 0.7, 0.76], hemi: [0xd3e2ee, 0x9fb59a, 2.55], fog: [0.46, 0.55, 0.62], fogD: 0.00105, mist: 0.5, skyK: 1.0, env: 1.25, leaves: WETG, pine: true, ground: 'leafy_grass', groundTint: 0x86b066, far: [0x3b6a42, 0x35603e, 0x75837f], grass: [0x2f6a34, 0x7fb85a], grassK: 1, falling: 0.18, litter: 0.12,
    wet: 1, puddles: 1.15, rain: 1, water: 0x2c4f5c, shafts: 0, cloud: 0, road: 2, lake: 0.55, soft: 2.6, dust: 0xaebcc4, ambLeaf: [0.5, 0.56, 0.55], grade: { lo: [0.95, 0.99, 1.08], hi: [0.99, 1.01, 1.02], sat: 1.05, con: 0.14, bloom: 0.62, exposure: 1.1, ao: 1.6 } },
};
/** The coast road is painted, so its light only decides where shadows fall; the colours live in race/coast.ts. */
const CEL = { painted: true, skyK: 1, dust: 0xb9c0cf, road: 1 } as const;
export const COAST: Record<Season, Look> = {
  clear: { ...RACE.clear, ...CEL, sky: 'coast-clear', sun: S(-128, 47), glow: [1, 0.97, 0.9], fog: [0.36, 0.66, 0.9], fogD: 0.00028, mist: 0, env: 1, puddles: 1.12, wet: 0.12, shafts: 0, cloud: 0.6, falling: 0.1, litter: 0, soft: 1.1, water: 0x2f86c8, grade: { lo: [1, 1, 1.02], hi: [1, 1, 1], sat: 1.06, con: 0.08, bloom: 0.3, exposure: 1.1, ao: 0.9 } },
  autumn: { ...RACE.autumn, ...CEL, sky: 'coast-autumn', sun: S(-122, 34), fog: [0.86, 0.68, 0.5], fogD: 0.00028, mist: 0, env: 1, shafts: 0, cloud: 0.5, falling: 1, litter: 0, soft: 1.1, water: 0x3a6fae, grade: { lo: [1, 0.99, 1.02], hi: [1.01, 1, 0.98], sat: 1.05, con: 0.08, bloom: 0.34, exposure: 1.05, ao: 0.9 } },
  rain: { ...RACE.rain, ...CEL, sky: 'coast-rain', sun: S(-120, 52), fog: [0.42, 0.52, 0.6], fogD: 0.0011, mist: 0, env: 1.1, litter: 0, soft: 2.4, water: 0x3d5f74, grade: { lo: [1, 1, 1.03], hi: [1, 1, 1.01], sat: 1, con: 0.08, bloom: 0.4, exposure: 1.08, ao: 0.8 } },
};
const DUST = [0xd98a5a, 0xc9774a, 0xe3a878, 0xb9683f, 0xd98a5a, 0xc9774a, 0xe3a878, 0xb9683f], SAND = [0xe8cf9c, 0xd9bd86, 0xf0dcb0, 0xcfae78, 0xe8cf9c, 0xd9bd86, 0xf0dcb0, 0xcfae78];
/** Monument Valley. `autumn` is its low evening sun. */
export const MESA: Record<Season, Look> = {
  clear: { ...COAST.clear, sky: 'mesa-clear', leaves: DUST, fog: [0.62, 0.62, 0.72], fogD: 0.00026, dust: 0xd9a27e, sun: S(-122, 44) }, autumn: { ...COAST.autumn, sky: 'mesa-dusk', leaves: DUST, fog: [0.95, 0.52, 0.36], fogD: 0.0003, dust: 0xd9946c, falling: 0.4, sun: S(-124, 24), cloud: 0.3 }, rain: { ...COAST.rain, leaves: DUST, falling: 0.08 },
};
/** Riyadh. `autumn` is dusk, with the city lights on. */
export const RIYADH: Record<Season, Look> = {
  clear: { ...COAST.clear, sky: 'riyadh-clear', leaves: SAND, fog: [0.78, 0.76, 0.7], fogD: 0.00036, dust: 0xe0c79a, sun: S(-126, 50), cloud: 0.25 }, autumn: { ...COAST.autumn, sky: 'riyadh-dusk', leaves: SAND, fog: [0.62, 0.42, 0.46], fogD: 0.00036, dust: 0xcaa98c, falling: 0.25, sun: S(-118, 26), cloud: 0 }, rain: { ...COAST.rain, leaves: SAND, falling: 0.05 },
};
const all = (l: Record<Season, Look>, x: Partial<Look>): Record<Season, Look> => ({ clear: { ...l.clear, ...x }, autumn: { ...l.autumn, ...x }, rain: { ...l.rain, ...x } });
const FLAKE = [0xffffff, 0xf2f8ff, 0xe4effc, 0xffffff, 0xf2f8ff, 0xe4effc, 0xffffff, 0xf7fbff], PETAL = [0xffb3d0, 0xff8fbb, 0xffd0e2, 0xf77fb2, 0xffc2d8, 0xffa3c6, 0xffe0ec, 0xf592c0], GINKGO = [0xf7c52e, 0xf0b020, 0xffd95a, 0xe89a1c, 0xf6cf47, 0xeeb530, 0xffe27a, 0xe2a024];
/** Winter pass. `clear` is a bright cold day, `autumn` the blue hour with every light on, `rain` heavy snowfall. */
const SNOW: Record<Season, Look> = {
  clear: { ...COAST.clear, sky: 'snow-clear', leaves: FLAKE, flake: 'snow', fog: [0.7, 0.82, 0.94], fogD: 0.0006, dust: 0xf4f9ff, falling: 1.1, puddles: 0.78, wet: 0.1, water: 0x7fb4d8, sun: S(-124, 34), cloud: 0.35, ambLeaf: [0.55, 0.6, 0.7] },
  autumn: { ...COAST.autumn, sky: 'snow-dusk', leaves: FLAKE, flake: 'snow', fog: [0.42, 0.36, 0.58], fogD: 0.0008, dust: 0xd6dcf6, falling: 1.4, puddles: 0.78, wet: 0.1, water: 0x4a5fa8, sun: S(-34, 19), key: 0xffd9c8, cloud: 0, ambLeaf: [0.5, 0.5, 0.68], grade: { ...COAST.autumn.grade, bloom: 0.6 } },
  rain: { ...COAST.clear, tone: 'rain', sky: 'lands-rain', leaves: FLAKE, flake: 'snow', key: 0xe8f0fa, keyI: 3, fog: [0.6, 0.68, 0.76], fogD: 0.0034, dust: 0xffffff, falling: 4.2, puddles: 0.6, wet: 0.15, water: 0x7f9db4, cloud: 0, soft: 2.4, ambLeaf: [0.6, 0.64, 0.7] },
};
/** Blossom dusk: the sun stands low straight ahead, so the whole sky lies in the puddles. */
const BLOSSOM: Record<Season, Look> = {
  clear: { ...COAST.clear, sky: 'blossom-clear', leaves: PETAL, flake: 'petal', key: 0xffe2c0, glow: [1, 0.84, 0.56], fog: [0.62, 0.48, 0.72], fogD: 0.0003, dust: 0xe3c4e0, falling: 1, puddles: 1.32, wet: 0.28, water: 0x8a78c8, sun: S(10, 23), cloud: 0, tone: 'clear', pine: false, ambLeaf: [0.62, 0.5, 0.62], grade: { ...COAST.clear.grade, bloom: 0.5 } },
  autumn: { ...COAST.autumn, sky: 'blossom-dusk', leaves: PETAL, flake: 'petal', key: 0xffc6b8, glow: [1, 0.66, 0.56], fog: [0.6, 0.36, 0.6], fogD: 0.0005, dust: 0xd8a8d8, falling: 1.2, puddles: 1.25, wet: 0.28, water: 0x7a5cb8, sun: S(-12, 21), cloud: 0, ambLeaf: [0.6, 0.45, 0.6], grade: { ...COAST.autumn.grade, bloom: 0.55 } },
  rain: { ...COAST.rain, sky: 'blossom-dusk', leaves: PETAL, flake: 'petal', fog: [0.56, 0.44, 0.62], fogD: 0.0011, falling: 0.6, water: 0x6a5aa0, sun: S(-20, 40) },
};
const JAPAN: Record<Season, Look> = { clear: { ...COAST.clear, sky: 'lands-day', leaves: PETAL, flake: 'petal', fog: [0.6, 0.72, 0.84], fogD: 0.0011, falling: 0.55, grade: { lo: [0.99, 1, 1.02], hi: [1.02, 1.01, 0.97], sat: 1.1, con: 0.18, bloom: 0.36, exposure: 1.1, ao: 1.6 } }, autumn: { ...COAST.autumn, sky: 'lands-dusk', leaves: AUT, falling: 1.1, fog: [0.72, 0.52, 0.46], fogD: 0.0009, sun: S(-36, 18), cloud: 0.2, grade: { ...COAST.autumn.grade, con: 0.16, bloom: 0.55 } }, rain: { ...COAST.rain, sky: 'lands-rain', leaves: PETAL, flake: 'petal', falling: 0.3 } };
const KOREA: Record<Season, Look> = { clear: { ...COAST.clear, sky: 'korea-clear', leaves: GINKGO, fog: [0.7, 0.76, 0.82], fogD: 0.001, falling: 0.7, sun: S(-124, 40), grade: { lo: [0.99, 1, 1.02], hi: [1.02, 1.01, 0.97], sat: 1.1, con: 0.18, bloom: 0.36, exposure: 1.1, ao: 1.6 } }, autumn: { ...COAST.autumn, sky: 'lands-dusk', leaves: GINKGO, fog: [0.78, 0.52, 0.44], fogD: 0.0009, falling: 1.1, sun: S(-36, 18), cloud: 0.2 }, rain: { ...COAST.rain, sky: 'lands-rain', leaves: GINKGO, falling: 0.3 } };
const CHINA: Record<Season, Look> = { clear: { ...COAST.clear, sky: 'china-mist', fog: [0.76, 0.82, 0.78], fogD: 0.0011, falling: 0.35, sun: S(-126, 44), cloud: 0.3, grade: { lo: [0.99, 1, 1.02], hi: [1.02, 1.01, 0.97], sat: 1.1, con: 0.18, bloom: 0.36, exposure: 1.1, ao: 1.6 } }, autumn: { ...COAST.autumn, sky: 'lands-dusk', fog: [0.6, 0.38, 0.44], fogD: 0.0011, falling: 0.7, sun: S(-36, 18), cloud: 0, grade: { ...COAST.autumn.grade, bloom: 0.55 } }, rain: { ...COAST.rain, sky: 'lands-rain', falling: 0.2 } };
const JUNGLE: Record<Season, Look> = all({ clear: { ...COAST.clear, sky: 'lands-day', fog: [0.6, 0.7, 0.62], fogD: 0.0027, sun: S(-130, 50), cloud: 0.7, shafts: 0.4, puddles: 0.9, key: 0xfff0cc, grade: { lo: [0.98, 1, 1], hi: [1.03, 1.01, 0.94], sat: 1.08, con: 0.24, bloom: 0.4, exposure: 1.1, ao: 1.8 } }, autumn: { ...COAST.autumn, sky: 'lands-dusk', fog: [0.72, 0.5, 0.36], fogD: 0.0026, sun: S(-36, 19), shafts: 0.55, grade: { ...COAST.autumn.grade, con: 0.15, ao: 1.6 } }, rain: { ...COAST.rain, sky: 'lands-rain', fog: [0.44, 0.52, 0.5], fogD: 0.0052, grade: { ...COAST.rain.grade, con: 0.13, ao: 1.4 } } }, { leaves: GRN, falling: 0.4 });
export const ROAD_LOOKS = { hill: RACE, coast: COAST, mesa: MESA, riyadh: RIYADH, snow: SNOW, blossom: BLOSSOM, japan: JAPAN, korea: KOREA, china: CHINA, jungle: JUNGLE };
/** A stadium after dark: floodlights and neon carry the scene, the season still decides rain and puddles. */
export const atNight = (l: Look): Look => ({ ...l, sky: 'sunset', sun: S(-120, 52), key: 0xc4d4ff, keyI: 2.3, glow: [0.55, 0.62, 0.95], hemi: [0x6470b8, 0x40304a, 0.95], fog: [0.045, 0.05, 0.12], fogD: Math.max(l.fogD, 0.0032), mist: l.mist * 0.5, skyK: 0.13, env: 0.55, cloud: 0, shafts: 0, dust: 0x8a90b0, ambLeaf: [0.2, 0.2, 0.32], water: 0x101a3a, grade: { lo: [0.94, 0.95, 1.12], hi: [1.02, 0.99, 1.04], sat: 1.22, con: 0.24, bloom: 0.95, exposure: 1.25, ao: 1.8 } });
/** The stadium keeps its own light but obeys the same weather rules. */
export const PARK: Record<Season, Look> = {
  clear: { ...RACE.clear, sun: S(-128, 44), fog: [0.5, 0.68, 0.84], fogD: 0.0016, grade: { ...RACE.clear.grade, exposure: 0.92, sat: 1.12 } },
  autumn: { ...RACE.autumn, sky: 'sunset', sun: S(-126, 24), key: 0xffba86, keyI: 5, glow: [1, 0.64, 0.42], hemi: [0xdcd0ee, 0x9a7058, 1.05], fog: [0.66, 0.5, 0.52], fogD: 0.002, skyK: 1.1, grade: { ...RACE.autumn.grade, lo: [0.99, 0.95, 1.04], hi: [1.05, 0.99, 0.94], sat: 1.08, exposure: 1.0 } },
  rain: { ...RACE.rain, sun: S(-128, 48), fogD: 0.0042 },
};
