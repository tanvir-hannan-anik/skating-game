import { clamp, lerp, smooth } from '../core/noise';
/**
 * Celebration moves as pure functions of the beat. Local frame of the rider: +X left, +Y up, +Z forward.
 * Hands are offsets from the shoulder in arm lengths, in the chest's frame. Feet are ground positions plus lift.
 */
export interface Moves { hip: number[]; /** yaw, roll */ hipR: number[]; /** yaw, pitch, roll */ chest: number[]; head: number[]; L: number[]; R: number[]; /** x, z, lift */ fl: number[]; fr: number[]; /** hop height, body spin */ body: number[] }
const { sin, cos, abs, max, PI, tanh } = Math;
const still = (): Moves => ({ hip: [0, -0.03, 0], hipR: [0, 0], chest: [0, 0.04, 0], head: [0, 0, 0], L: [0.3, -0.8, 0.2], R: [-0.3, -0.8, 0.2], fl: [0.14, 0.02, 0], fr: [-0.14, 0.02, 0], body: [0, 0] });
type Move = (b: number) => Partial<Moves>;
const groove: Move = (b) => { const s = sin(PI * b), k = sin(PI * b + 0.9); return { hip: [0.08 * s, -0.05 - 0.045 * abs(cos(PI * b)), 0], hipR: [0.12 * s, 0.13 * s], chest: [-0.24 * s, 0.1, -0.1 * s], head: [0.12 * s, 0.06 * abs(s), 0.1 * s], L: [0.36, -0.36 + 0.26 * k, 0.6], R: [-0.36, -0.36 - 0.26 * k, 0.6], fl: [0.17 + 0.1 * max(0, s), 0.02, 0.1 * max(0, -s) ** 0.7], fr: [-0.17 - 0.1 * max(0, -s), 0.02, 0.1 * max(0, s) ** 0.7] }; };
const floss: Move = (b) => { const q = tanh(2.4 * sin(PI * b)), z = tanh(2.4 * sin((PI * b) / 2 + 0.6)); return { hip: [-0.12 * q, -0.05, 0], hipR: [0, 0.16 * q], chest: [0, 0.06, -0.07 * q], head: [0, 0.03, 0.05 * q], L: [0.02 + 0.72 * q, -0.72, 0.42 * z], R: [-0.02 + 0.72 * q, -0.72, -0.42 * z], fl: [0.17, 0, 0], fr: [-0.17, 0, 0] }; };
const disco: Move = (b) => { const s = sin((PI * b) / 2), k = smooth(-0.35, 0.35, s), p = abs(sin(PI * b)); return { hip: [0.08 * s, -0.04 - 0.03 * p, 0], hipR: [0.1, 0.2 * s], chest: [lerp(0.38, -0.32, k), 0.04, 0.1 * s], head: [lerp(0.2, -0.45, k), lerp(0.2, -0.28, k), 0], L: [0.42, -0.62, 0.02], R: [lerp(0.55, -0.62, k), lerp(-0.62, 0.72, k), lerp(0.48, 0.18, k)], fl: [0.2, 0.05, 0.05 * p * (1 - k)], fr: [-0.2, 0, 0.05 * p * k] }; };
const pump: Move = (b) => { const h = abs(sin(PI * b)); return { hip: [0, -0.13 * (1 - h), 0], hipR: [0, 0], chest: [0.12 * sin((PI * b) / 2), 0.1 * (1 - h), 0], head: [0, -0.18 * h, 0], L: [0.3, 0.42 + 0.4 * h, 0.22], R: [-0.3, 0.42 + 0.4 * h, 0.22], fl: [0.17 + 0.05 * h, 0, 0], fr: [-0.17 - 0.05 * h, 0, 0], body: [0.17 * h, 0] }; };
const wave: Move = (b) => { const w = (o: number) => sin(PI * b - o); return { hip: [0.06 * w(1.2), -0.05, 0], hipR: [0, 0.1 * w(1.2)], chest: [0.1 * w(1.2), 0.03, 0.15 * w(1.2)], head: [0.3 * w(0.8), 0, -0.1 * w(1.2)], L: [0.88, 0.05 + 0.38 * w(0), 0.16], R: [-0.88, 0.05 + 0.38 * w(2.4), 0.16], fl: [0.18, 0, 0.05 * max(0, w(0))], fr: [-0.18, 0, 0.05 * max(0, w(PI))] }; };
const spin: Move = (b) => { const f = b % 4, k = smooth(0.2, 2.1, f), t = smooth(0.1, 0.5, f) * (1 - smooth(1.9, 2.4, f)), g = groove(b); return { ...g, hip: [0.04 * t, -0.03 - 0.05 * (1 - t), 0], L: [lerp(0.62, 0.02, t), lerp(0.35, -0.22, t), lerp(0.2, 0.48, t)], R: [lerp(-0.62, -0.02, t), lerp(0.35, -0.3, t), lerp(0.2, 0.44, t)], chest: [0, 0.04, 0], fl: [lerp(0.17, 0.08, t), 0, 0], fr: [lerp(-0.17, -0.1, t), 0, 0.12 * t], body: [0.03 * t, k * PI * 2] }; };
const slump: Move = (b) => ({ hip: [0, -0.12, -0.06], hipR: [0, 0], chest: [0.05 * sin(PI * b * 0.25), 0.62 + 0.03 * sin(PI * b * 0.5), 0], head: [0.3 * sin((PI * b) / 2), 0.42, 0], L: [0.1, -0.86, 0.3], R: [-0.1, -0.86, 0.3], fl: [0.16, 0.03, 0], fr: [-0.16, -0.02, 0] });
const clap: Move = (b) => { const o = abs(sin(PI * b)), s = sin((PI * b) / 2); return { hip: [0.05 * s, -0.04 - 0.02 * o, 0], hipR: [0, 0.07 * s], chest: [0.1 * s, 0.08, -0.05 * s], head: [0.1 * s, 0.06 * (1 - o), 0], L: [lerp(-0.2, 0.2, o), -0.12, 0.62], R: [lerp(0.2, -0.2, o), -0.12, 0.62], fl: [0.16, 0, 0.04 * max(0, s)], fr: [-0.16, 0, 0.04 * max(0, -s)] }; };
export const MOVES: Move[] = [pump, floss, disco, spin, wave, groove, clap, slump];
/** how many of them a player can flip through */ export const DANCES = 6;
/** What a rider does by default after finishing in a given place: winners go all out, last place takes a moment first. */
const SETS = { win: [0, 1, 3, 2, 4, 5], ok: [6, 5, 4, 1], lose: [7, 6, 5, 4] } as const;
export const moveFor = (place: number, riders: number, b: number) => { const l = place <= 1 ? SETS.win : riders > 2 && place >= riders ? SETS.lose : SETS.ok, i = Math.floor(b / 8); return l[i < l.length ? i : 1 + ((i - 1) % (l.length - 1))]; };
const KEYS = Object.keys(still()) as (keyof Moves)[];
/** Pose at a beat, cross-faded from the previous move. */
export function dance(move: number, prev: number, k: number, b: number): Moves {
  const o = Object.assign(still(), MOVES[move % MOVES.length](b)); if (k >= 1 || prev === move) return o; const p = Object.assign(still(), MOVES[prev % MOVES.length](b)), e = smooth(0, 1, clamp(k));
  for (const n of KEYS) o[n] = o[n].map((x, i) => (n === 'body' && i === 1 ? x : lerp(p[n][i], x, e))); return o;
}
