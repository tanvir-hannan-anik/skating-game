import * as T from 'three';
import { SkaterRig, restPose, type Free, type Pose } from '../skater/rig';
import type { Assets } from '../core/assets';
import { clamp, lerp, smooth } from '../core/noise';
import { lit } from './air';
import { BUMP_GLSL } from './surface';
import { pose } from './warp';
/** The crew. Whoever plays gets one of these at random. */
export const CREW = ['cass', 'dre', 'jo', 'milo', 'ty', 'remi', 'koko'] as const;
export type Who = (typeof CREW)[number] | 'cop' | 'cop2';
export const NAMES: Record<Who, string> = { cass: 'Cass', dre: 'Dre', jo: 'Jo', milo: 'Milo', ty: 'Ty', remi: 'Remi', koko: 'Koko', cop: 'Police', cop2: 'Police' };
const DECK: Record<Who, number> = { cass: 1, dre: 4, jo: 6, milo: 3, ty: 5, remi: 7, koko: 2, cop: 1, cop2: 1 };
/** Skin, hair and cloth under real light: measured surface direction and gloss from the scans, blood-warm light bleed at the edge of shadow on skin, a soft fibre sheen on cloth, and hems that move in the wind. */
const paint = (nor: T.Texture) => (map: T.Texture, gust: { value: number }) => { const m = lit(new T.MeshStandardMaterial({ map, alphaTest: 0.5, side: T.DoubleSide }), 'person2', { rigid: true,
  uniforms: { tP: { value: nor }, uGust: gust }, vhead: 'attribute vec4 aFx; varying float vPart; uniform float cT,uGust;', vert: 'vPart=aFx.x*4.25;', head: `varying float vPart; uniform sampler2D tP; ${BUMP_GLSL} float skinK;`,
  pre: '{ vec3 c=diffuseColor.rgb; float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)); float warm=smoothstep(.12,.3,(c.r-c.b)/max(mx,.01))*step(c.b,c.g)*step(c.g,c.r)*smoothstep(.02,.06,mx); skinK=vPart<.5?warm:0.; if(vPart>1.5) diffuseColor.rgb*=.8; }',
  r0: 'vec3 pm=texture2D(tP,vMapUv).xyz; roughnessFactor=vPart<.5?mix(pm.z,.46,.35*skinK):vPart>1.5?.5:mix(max(pm.z,.6),.38,cRain*.7);', n0: 'normal=bumped(-vViewPosition,normal,vMapUv,(pm.xy*2.-1.)*vec2(1.,-1.)*(vPart>1.5?0.:1.));',
  post: '{ vec3 Vv=normalize(vViewPosition); float nv=clamp(dot(normalize(normal),Vv),0.,1.); vec3 b=diffuseColor.rgb; float dl=dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(b,vec3(.33)),.02); float edge=smoothstep(.0,.35,dl)*smoothstep(1.3,.3,dl); outgoingLight+=skinK*b*vec3(.55,.1,.04)*edge*.35; outgoingLight+=(1.-skinK)*step(.5,vPart)*pow(1.-nv,4.)*b*.55*(reflectedLight.indirectDiffuse/max(b,vec3(.03))+dl*.25); outgoingLight+=b*mix(vec3(.02),vec3(.035,.032,.03),cNight); }',
}), was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n if(aFx.z>.01){ float w=sin(position.y*23.+position.x*13.-cT*(5.+9.*uGust))*.55+sin(position.y*41.-position.z*31.+cT*(8.+12.*uGust))*.3+sin(position.x*57.+cT*17.)*.15; transformed+=normal*(w*(.0016+.0075*uGust)+.003*uGust)*aFx.z; }'); }; return m; };
export async function person(a: Assets, who: Who) { const n = a.tex(`char/street-${who}_n.webp`, false, false); n.flipY = false; const r = await SkaterRig.person(a, `street-${who}`, paint(n), DECK[who]); r.layer(1); return r; }
export interface Actor { who: Who; rig: SkaterRig; pose: Pose; x: number; y: number; z: number; yaw: number; /** x, z and yaw are already in the world, not on the street plan */ raw?: boolean }
export const actor = (who: Who, rig: SkaterRig): Actor => ({ who, rig, pose: restPose(), x: 0, y: 0, z: 0, yaw: 0 });
/** Feet stay where they are planted: someone sitting or standing is placed by the lowest sole. */
export function place(c: Actor, dt: number) { const w = c.raw ? c : pose(c.x, c.z, c.yaw); c.rig.root.position.set(w.x, c.y, w.z); c.rig.root.rotation.set(0, w.yaw, 0); c.rig.update(dt, c.pose); }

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
export function headspin(t: number): Free { const a = t * 2.1, o = 0.32 + 0.16 * sin(t * 1.3), y = 0.8, tap = max(0, sin(t * 5)); return { hip: [0.02 * sin(t * 3), y, 0.02 * cos(t * 3)], hipR: [0, PI, 0.05 * sin(t * 2)], chest: [0, PI + 0.03 * sin(t * 2.3), 0], head: [0, PI - 0.08, 0], L: [0.42, 0.06 + 0.2 * tap, -0.16], R: [-0.42, 0.06 + 0.2 * (1 - tap), -0.16], fl: [(o + 0.1) * cos(a * 0.5) + 0.05, y + 0.62, o * sin(a * 0.5), 0, PI - 0.6], fr: [-(o + 0.1) * cos(a * 0.5) - 0.05, y + 0.6, -o * sin(a * 0.5), 0, PI - 0.6], knee: [0.3, 0.3, -0.9], elbow: [1, 0.6, 0.1], board: [1.3, 0, 0.6, 0.8, 0, 0] }; }
export function walk(t: number, k = 1, arms: 'swing' | 'cuffed' | 'hold' = 'swing'): Free { const p = t * 5.6, s = sin(p), foot = (q: number) => { const u = sin(q), v = cos(q); return [F + 0.11 * k * max(0, v), 0.3 * k * u, 0.35 * max(0, v) * k - 0.35 * max(0, -u) * max(0, -v + 0.4)]; }, a = foot(p), b = foot(p + PI), sw = 0.24 * s * k; return { hip: [0.018 * cos(p), HIP - 0.03 + 0.016 * cos(p * 2), 0], hipR: [0.1 * s, 0.03, 0.03 * cos(p)], chest: [-0.1 * s, arms === 'cuffed' ? 0.16 : 0.06, 0], head: [0, arms === 'cuffed' ? 0.34 : 0.03, 0], L: arms === 'cuffed' ? [0.05, 0.92, -0.2] : arms === 'hold' ? [0.3, 1.12, 0.3] : [0.25, 0.86, 0.04 - sw], R: arms === 'cuffed' ? [-0.05, 0.92, -0.2] : [-0.25, 0.86, 0.04 + sw], fl: [0.09, a[0], a[1], 0.05, a[2]], fr: [-0.09, b[0], b[1], -0.05, b[2]], knee: [0.05, 0.1, 1], elbow: arms === 'cuffed' ? [0.9, 0.1, -0.7] : [0.35, -0.5, -0.8], board: null }; }
/** Recorded movement for people on foot. `off` keeps two people from moving together. */
export const act = (name: string, t: number, off = 0, o: { w?: number; cycle?: boolean; hands?: boolean; legs?: boolean } = {}) => ({ name, t: t + off, w: o.w ?? 1, cycle: o.cycle, hands: o.hands, legs: o.legs });
export const ease = (a: number, b: number, t: number) => smooth(a, b, clamp(t, Math.min(a, b), Math.max(a, b)));
