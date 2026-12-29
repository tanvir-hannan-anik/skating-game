import * as T from 'three';
import { gunzip } from '../skater/chr';
import type { Assets } from '../core/assets';
/** Scanned surfaces in two texture arrays, so one draw call can show brick, stone, concrete and steel side by side. Colour carries baked occlusion; the second array holds surface direction (red, green) and roughness (blue). */
export const LAYER = { red: 0, tan: 1, dark: 2, concrete: 3, slab: 4, plaster: 5, shutter: 6, granite: 7, roof: 8, rust: 9, pavement: 10, asphalt: 11 } as const;
const FILES = ['red_brick_03', 'brick_wall_003', 'brick_wall_10', 'concrete_wall_007', 'concrete_slab_wall', 'beige_wall_001', 'painted_metal_shutter', 'granite_tile_03', 'bitumen', 'rust_coarse_01', 'concrete_pavement', 'asphalt_01'];
export const SCAN = { tCol: { value: null as T.DataArrayTexture | null }, tNrm: { value: null as T.DataArrayTexture | null } };
const pic = (u: string) => new Promise<HTMLImageElement>((k, no) => { const i = new Image(), go = (n: number) => { i.onerror = () => (n ? setTimeout(() => go(n - 1), 600) : no(new Error(u))); i.src = u; }; i.onload = () => k(i); go(2); });
export async function loadSurfaces(a: Assets) {
  const s = a.q.tier === 'high' || a.q.tier === 'ultra' ? 1024 : 512, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d', { willReadFrequently: true })!;
  const mk = async (suffix: string, srgb: boolean) => { const all = await Promise.all(FILES.map((f) => pic(`/assets/city/s${s}/${f}_${suffix}.webp`))), d = new Uint8Array(s * s * 4 * FILES.length); all.forEach((im, i) => { x.drawImage(im, 0, 0, s, s); d.set(x.getImageData(0, 0, s, s).data, i * s * s * 4); }); const t = new T.DataArrayTexture(d, s, s, FILES.length); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = a.q.aniso; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { (t.image as { data: unknown }).data = null; t.onUpdate = null; }; return t; };
  SCAN.tCol.value?.dispose(); SCAN.tNrm.value?.dispose(); [SCAN.tCol.value, SCAN.tNrm.value] = await Promise.all([mk('c', true), mk('n', false)]);
}
/** `surf` reads a layer on whichever axis the surface faces; results land in sC (colour), sN (world direction), sR (roughness). */
export const SURF_GLSL = `uniform highp sampler2DArray tCol,tNrm; vec3 sC,sN; float sR;
void surfUv(vec2 u,float layer,vec3 tx,vec3 ty,vec3 n,float bump){ sC=texture(tCol,vec3(u,layer)).rgb; vec3 m=texture(tNrm,vec3(u,layer)).xyz; vec2 b=(m.xy*2.-1.)*bump; sN=normalize(n+tx*b.x+ty*b.y); sR=m.z; }
void surf(vec3 p,vec3 n,float layer,float s,float bump){ vec3 a=abs(n); if(a.y>max(a.x,a.z)) surfUv(p.xz*vec2(1.,-1.)*s,layer,vec3(1.,0.,0.),vec3(0.,0.,-1.),n,bump); else if(a.x>a.z) surfUv(vec2(p.z*-sign(n.x),p.y)*s,layer,vec3(0.,0.,-sign(n.x)),vec3(0.,1.,0.),n,bump); else surfUv(vec2(p.x*sign(n.z),p.y)*s,layer,vec3(sign(n.z),0.,0.),vec3(0.,1.,0.),n,bump); }`;
/** Bend a normal by a tangent-space map without stored tangents. */
export const BUMP_GLSL = `vec3 bumped(vec3 p,vec3 n,vec2 uv,vec2 m){ vec3 q0=dFdx(p),q1=dFdy(p); vec2 s0=dFdx(uv),s1=dFdy(uv); vec3 q1p=cross(q1,n),q0p=cross(n,q0); vec3 tt=q1p*s0.x+q0p*s1.x, bb=q1p*s0.y+q0p*s1.y; float d=max(dot(tt,tt),dot(bb,bb)); float k=d==0.?0.:inversesqrt(d); return normalize(tt*m.x*k+bb*m.y*k+n); }`;
/** Scanned street furniture, all on one sheet. */
export async function loadProps(): Promise<Record<string, T.BufferGeometry>> { const j = JSON.parse(new TextDecoder().decode(await gunzip(await (await fetch('/assets/city/props.bin')).arrayBuffer()))) as { name: string; p: number[]; n: number[]; u: number[]; i: number[] }[], o: Record<string, T.BufferGeometry> = {}; for (const m of j) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(m.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(m.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(m.u, 2)); g.setIndex(m.i); o[m.name] = g; } return o; }
