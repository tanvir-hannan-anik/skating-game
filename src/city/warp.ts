import { smooth } from '../core/noise';
/**
 * The city is planned on a straight grid and then bent. Everything that decides (streets, lanes, collisions with walls, lamps) works on the plan;
 * everything that is seen or felt works in the world. `toWorld` bends a plan point, `toPlan` undoes it. The same formula runs in the shaders (WARP_GLSL).
 * Around the crew's meeting place the plan and the world are the same, so the opening film needs no bending.
 */
export type P2 = [number, number];
const HX = 30, HZ = 40, { sin, hypot } = Math;
export function shift(x: number, z: number): P2 {
  const r = hypot(x - HX, z - HZ); if (r < 62) return [0, 0]; const a = smooth(62, 300, r), b = smooth(62, 700, r);
  return [a * (12 * sin(z / 61 + 1.3 + 0.5 * sin(x / 170)) + 3.2 * sin(z / 27 + x / 210 + 0.5) + 7 * sin(x / 83 + 2)) + b * 36 * sin(z / 310 + x / 900 + 0.7), a * (11 * sin(x / 57 + 0.4 + 0.5 * sin(z / 190)) + 3 * sin(x / 29 + z / 230 + 2.1) + 7 * sin(z / 89 + 0.9)) + b * 34 * sin(x / 290 - z / 800 + 1.9)];
}
export const toWorld = (x: number, z: number): P2 => { const d = shift(x, z); return [x + d[0], z + d[1]]; };
/** How the bend stretches and turns the plan at a point: [dX/dx, dX/dz, dZ/dx, dZ/dz]. */
export function jac(x: number, z: number): [number, number, number, number] { const e = 0.5, c = shift(x, z), a = shift(x + e, z), b = shift(x, z + e); return [1 + (a[0] - c[0]) / e, (b[0] - c[0]) / e, (a[1] - c[1]) / e, 1 + (b[1] - c[1]) / e]; }
export function toPlan(X: number, Z: number, guess?: P2): P2 { let x = guess ? guess[0] : X, z = guess ? guess[1] : Z; if (!guess) { const d = shift(X, Z); x -= d[0]; z -= d[1]; } for (let n = 0; n < 7; n++) { const w = toWorld(x, z), ex = w[0] - X, ez = w[1] - Z; if (Math.abs(ex) + Math.abs(ez) < 1e-4) break; const [a, b, c, d] = jac(x, z), q = 1 / (a * d - b * c); x -= (d * ex - b * ez) * q; z -= (a * ez - c * ex) * q; } return [x, z]; }
/** A heading on the plan as it looks in the world, and back. 0 faces +z. */
export const yawToWorld = (x: number, z: number, yaw: number) => { const [a, b, c, d] = jac(x, z), s = Math.sin(yaw), k = Math.cos(yaw); return Math.atan2(a * s + b * k, c * s + d * k); };
export const yawToPlan = (x: number, z: number, yaw: number) => { const [a, b, c, d] = jac(x, z), s = Math.sin(yaw), k = Math.cos(yaw); return Math.atan2(d * s - b * k, a * k - c * s); };
/** Where something placed on the plan really stands and faces. */
export function pose(x: number, z: number, yaw: number): { x: number; z: number; yaw: number } { const [X, Z] = toWorld(x, z); return { x: X, z: Z, yaw: yawToWorld(x, z, yaw) }; }
/** A small step in the world, as a step on the plan. */
export function stepToPlan(x: number, z: number, dx: number, dz: number): P2 { const [a, b, c, d] = jac(x, z), q = 1 / (a * d - b * c); return [(d * dx - b * dz) * q, (a * dz - c * dx) * q]; }
/** A point as a car standing on the plan at (cx, cz) sees it, in real metres: how far in front, how far to its left. */
export function seenFrom(cx: number, cz: number, yaw: number, x: number, z: number): P2 { const [X, Z] = toWorld(cx, cz), [px, pz] = toWorld(x, z), w = yawToWorld(cx, cz, yaw), s = Math.sin(w), k = Math.cos(w), dx = px - X, dz = pz - Z; return [dx * s + dz * k, dx * k - dz * s]; }
/** A line on the plan as a bent line in the world. */
export function bend(x0: number, z0: number, x1: number, z1: number, step = 9): P2[] { const n = Math.max(1, Math.ceil(hypot(x1 - x0, z1 - z0) / step)), o: P2[] = []; for (let i = 0; i <= n; i++) o.push(toWorld(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n)); return o; }
/** `cAffA` (world and plan position of the lens) and `cAffJ` (the inverse bend there) let rigid things such as cars find their place on the plan cheaply. */
export const WARP_GLSL = `uniform vec4 cAffA,cAffJ;
vec2 wShift(vec2 p){ float r=distance(p,vec2(${HX}.,${HZ}.)); if(r<62.) return vec2(0.); float a=smoothstep(62.,300.,r), b=smoothstep(62.,700.,r); return vec2(a*(12.*sin(p.y/61.+1.3+.5*sin(p.x/170.))+3.2*sin(p.y/27.+p.x/210.+.5)+7.*sin(p.x/83.+2.))+b*36.*sin(p.y/310.+p.x/900.+.7), a*(11.*sin(p.x/57.+.4+.5*sin(p.y/190.))+3.*sin(p.x/29.+p.y/230.+2.1)+7.*sin(p.y/89.+.9))+b*34.*sin(p.x/290.-p.y/800.+1.9)); }
vec4 wJac(vec2 p){ vec2 c=wShift(p), a=(wShift(p+vec2(.5,0.))-c)*2., b=(wShift(p+vec2(0.,.5))-c)*2.; return vec4(1.+a.x,b.x,a.y,1.+b.y); }
vec2 wPlan(vec2 w){ vec2 d=w-cAffA.xy, l=cAffA.zw+vec2(dot(cAffJ.xy,d),dot(cAffJ.zw,d)); d=w-l-wShift(l); return l+vec2(dot(cAffJ.xy,d),dot(cAffJ.zw,d)); }`;
/** For fragment shaders: vJ is the bend at this pixel. toW turns a plan normal into a world one, toL the other way, dirL a world direction onto the plan. */
export const BEND_GLSL = `vec3 toW(vec3 n){ return normalize(vec3(vJ.w*n.x-vJ.z*n.z,n.y*(vJ.x*vJ.w-vJ.y*vJ.z),vJ.x*n.z-vJ.y*n.x)); } vec3 toL(vec3 n){ return normalize(vec3(vJ.x*n.x+vJ.z*n.z,n.y,vJ.y*n.x+vJ.w*n.z)); } vec3 dirL(vec3 v){ float q=1./(vJ.x*vJ.w-vJ.y*vJ.z); return vec3((vJ.w*v.x-vJ.y*v.z)*q,v.y,(vJ.x*v.z-vJ.z*v.x)*q); }`;
