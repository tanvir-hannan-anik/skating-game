import * as T from 'three';
import { SkaterRig, restPose, type Free, type Pose } from '../skater/rig';
import type { Assets } from '../core/assets';
import { clamp, lerp, smooth } from '../core/noise';
import { lit } from './air';
/** The crew. Whoever plays gets one of these at random. */
export const CREW = ['cass', 'dre', 'jo', 'milo', 'ty', 'remi', 'koko'] as const;
export type Who = (typeof CREW)[number] | 'cop' | 'cop2';
export const NAMES: Record<Who, string> = { cass: 'Cass', dre: 'Dre', jo: 'Jo', milo: 'Milo', ty: 'Ty', remi: 'Remi', koko: 'Koko', cop: 'Police', cop2: 'Police' };
const DECK: Record<Who, number> = { cass: 1, dre: 4, jo: 6, milo: 3, ty: 5, remi: 7, koko: 2, cop: 1, cop2: 1 };
/** Real light with a hand-painted finish: brushed colour, a warm lit side, a cool shaded side and a thin rim of sky. */
const paint = (map: T.Texture) => lit(new T.MeshStandardMaterial({ map, roughness: 0.82, alphaTest: 0.5, side: T.DoubleSide, envMapIntensity: 0.9 }), 'person', {
  vhead: 'attribute vec4 aFx; varying float vPart; varying vec2 vPU;', vert: 'vPart=aFx.x*4.25; vPU=uv;', head: 'varying float vPart; varying vec2 vPU;', pre: 'float br=cN(vPU*vec2(260.,70.))*.6+cN(vPU*90.)*.4; diffuseColor.rgb*=.93+.15*br; diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11))),diffuseColor.rgb,1.12);', rough: 'roughnessFactor=mix(roughnessFactor,vPart<.5?.55:.8,.8); roughnessFactor*=1.-.4*cRain*step(.5,vPart);',
  post: '{ vec3 Vv=normalize(vViewPosition); float nv=max(dot(normalize(normal),Vv),0.), l=clamp(dot(reflectedLight.directDiffuse,vec3(.4))/max(dot(diffuseColor.rgb,vec3(.4)),.03),0.,1.); vec3 b=diffuseColor.rgb; outgoingLight+=b*mix(vec3(.17,.165,.19),vec3(.08,.06,.04),l); outgoingLight*=mix(vec3(.95,.98,1.07),vec3(1.05,1.,.95),l); outgoingLight+=pow(1.-nv,3.5)*(b*.5+.08)*mix(vec3(.5,.62,.85),vec3(.55,.35,.8),cNight)*.55; }',
});
export async function person(a: Assets, who: Who) { const r = await SkaterRig.person(a, `street-${who}`, paint, DECK[who]); r.layer(1); return r; }
export interface Actor { who: Who; rig: SkaterRig; pose: Pose; x: number; y: number; z: number; yaw: number }
export const actor = (who: Who, rig: SkaterRig): Actor => ({ who, rig, pose: restPose(), x: 0, y: 0, z: 0, yaw: 0 });
export function place(c: Actor, dt: number) { c.rig.root.position.set(c.x, c.y, c.z); c.rig.root.rotation.set(0, c.yaw, 0); c.rig.update(dt, c.pose); }

// ---- poses, all as functions of time
const { sin, cos, PI, abs, max } = Math, HIP = 0.955, F = 0.092;
/** Standing about, shifting weight. `g` 0..1 adds talking hands. */
export function stand(t: number, g = 0, o: { arms?: 'crossed' | 'hips' | 'board' | 'cuffed'; look?: number } = {}): Free {
  const s = sin(t * 0.55), b = sin(t * 1.7) * 0.006, a = sin(t * 3.1) * g, e = sin(t * 2.3 + 1) * g; let L = [0.26 + 0.05 * a, 0.86 + b, 0.1], R = [-0.26, 0.86 + b, 0.08], elbow: number[] | undefined; if (g > 0) { L = [lerp(0.26, 0.24, g), lerp(0.86, 1.14 + 0.13 * a, g), lerp(0.1, 0.36 + 0.08 * e, g)]; R = [lerp(-0.26, -0.2, g), lerp(0.86, 1.08 + 0.1 * e, g), lerp(0.08, 0.32 - 0.07 * a, g)]; }
  if (o.arms === 'crossed') { L = [-0.12, 1.2 + b, 0.24]; R = [0.12, 1.16 + b, 0.27]; elbow = [0.8, -0.5, 0.3]; } if (o.arms === 'hips') { L = [0.2, 1.0, 0.04]; R = [-0.2, 1.0, 0.04]; elbow = [1, 0, -0.5]; } if (o.arms === 'board') R = [-0.36, 0.92, 0.14]; if (o.arms === 'cuffed') { L = [0.06, 0.93, -0.2]; R = [-0.06, 0.93, -0.2]; elbow = [0.9, 0.1, -0.7]; }
  return { hip: [0.03 * s, HIP - 0.018 + b, 0], hipR: [0.05 * s, 0, 0.035 * s], chest: [0.06 * s + 0.1 * a, 0.03 + b * 3, -0.03 * s], head: [(o.look ?? 0) + 0.12 * sin(t * 0.8) + 0.06 * a, 0.02 + 0.05 * abs(a) * g, 0.03 * e], L, R, fl: [0.13, F, 0.03, 0.22], fr: [-0.13, F, -0.02, -0.22], elbow, knee: [0.15, 0.1, 1], board: o.arms === 'board' ? [-0.5, 0.42, 0.12, 0.1, -PI / 2 + 0.08, 0] : [0.75, 0, 0.25, 0.5, 0, 0] };
}
/** Sitting on a ledge of the given height. */
export function sit(t: number, h: number, g = 0, swing = 0): Free { const s = sin(t * 0.7), a = sin(t * 2.9) * g, k = sin(t * 2.2) * swing; return { hip: [0, h + 0.1, -0.08], hipR: [0, -0.12, 0], chest: [0.08 * s, 0.24 + 0.02 * s, 0.03 * s], head: [0.14 * s + 0.1 * a, 0.06, 0.05 * a], L: g > 0 ? [0.2, h + 0.42 + 0.1 * a, 0.34] : [0.17, h + 0.2, 0.33], R: [-0.17, h + 0.19 + 0.05 * max(0, a), 0.34], fl: [0.13, max(F, h - 0.33), 0.42 + 0.1 * k, 0.15, 0.1 * k], fr: [-0.13, max(F, h - 0.33), 0.44 - 0.1 * k, -0.15, -0.1 * k], knee: [0.15, 1, 0.4], elbow: [0.6, -0.4, -0.5], board: [0.55, 0, 0.5, 1.2, 0, 0] }; }
export function pushup(t: number, tired = 0): Free { const k = 0.5 - 0.5 * cos(t * lerp(3.4, 1.7, tired)), y = lerp(0.2, 0.47, k); return { hip: [0, y + 0.03 + 0.05 * tired * sin(t * 9) * 0.2, -0.16], hipR: [0, 1.36 + 0.06 * k, 0], chest: [0, 1.3 - 0.05 * k, 0], head: [0, 0.75, 0.04 * sin(t * 8) * tired], L: [0.31, 0.05, 0.36], R: [-0.31, 0.05, 0.36], fl: [0.09, 0.12, -1.04, 0, 1.15], fr: [-0.09, 0.12, -1.04, 0, 1.15], knee: [0.05, -1, 0.1], elbow: [1, 0.25, -0.7], board: [1.1, 0, 0.1, 0.2, 0, 0] }; }
/** Spinning on the head: legs scissor open and shut, hands tap the floor to keep it going. Turn the whole rig to spin. */
export function headspin(t: number): Free { const a = t * 2.1, o = 0.32 + 0.16 * sin(t * 1.3), y = 0.8, tap = max(0, sin(t * 5)); return { hip: [0.02 * sin(t * 3), y, 0.02 * cos(t * 3)], hipR: [0, PI, 0.05 * sin(t * 2)], chest: [0, PI + 0.03 * sin(t * 2.3), 0], head: [0, PI - 0.08, 0], L: [0.42, 0.06 + 0.2 * tap, -0.16], R: [-0.42, 0.06 + 0.2 * (1 - tap), -0.16], fl: [(o + 0.1) * cos(a * 0.5) + 0.05, y + 0.62, o * sin(a * 0.5), 0, PI - 0.6], fr: [-(o + 0.1) * cos(a * 0.5) - 0.05, y + 0.6, -o * sin(a * 0.5), 0, PI - 0.6], knee: [0.3, 0.3, 0.9], elbow: [1, 0.6, 0.1], board: [1.3, 0, 0.6, 0.8, 0, 0] }; }
export function walk(t: number, k = 1, arms: 'swing' | 'cuffed' | 'hold' = 'swing'): Free { const p = t * 5.6, s = sin(p), foot = (q: number) => { const u = sin(q), v = cos(q); return [F + 0.11 * k * max(0, v), 0.3 * k * u, 0.35 * max(0, v) * k - 0.35 * max(0, -u) * max(0, -v + 0.4)]; }, a = foot(p), b = foot(p + PI), sw = 0.24 * s * k; return { hip: [0.018 * cos(p), HIP - 0.03 + 0.016 * cos(p * 2), 0], hipR: [0.1 * s, 0.03, 0.03 * cos(p)], chest: [-0.1 * s, arms === 'cuffed' ? 0.16 : 0.06, 0], head: [0, arms === 'cuffed' ? 0.34 : 0.03, 0], L: arms === 'cuffed' ? [0.05, 0.92, -0.2] : arms === 'hold' ? [0.3, 1.12, 0.3] : [0.25, 0.86, 0.04 - sw], R: arms === 'cuffed' ? [-0.05, 0.92, -0.2] : [-0.25, 0.86, 0.04 + sw], fl: [0.09, a[0], a[1], 0.05, a[2]], fr: [-0.09, b[0], b[1], -0.05, b[2]], knee: [0.05, 0.1, 1], elbow: arms === 'cuffed' ? [0.9, 0.1, -0.7] : [0.35, -0.5, -0.8], board: null }; }
export const ease = (a: number, b: number, t: number) => smooth(a, b, clamp(t, Math.min(a, b), Math.max(a, b)));
