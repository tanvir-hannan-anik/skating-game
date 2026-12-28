import * as T from 'three';
import type { Adj, Hsv } from './wardrobe';
import { U, type Assets } from '../core/assets';

/** Packed character produced by tools/charlab: quantised vertices, three index lists (LOD0, LOD1, face features), skeleton, hair springs. */
export interface Chr { geo: T.BufferGeometry; low: T.BufferGeometry; face: T.BufferGeometry; bones: { name: string; parent: number; pos: T.Vector3 }[]; springs: { root: number; stiff: number; drag: number }[] }
const cache = new Map<string, Promise<Chr>>();
export function loadChr(a: Assets, id: string) {
  let p = cache.get(id); if (!p) cache.set(id, (p = (async () => {
    const buf = (await new T.FileLoader(a.manager).setResponseType('arraybuffer').loadAsync(`/assets/char/${id}.chr`)) as ArrayBuffer, hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))); let o = 4 + ((hl + 3) & ~3);
    const take = <A,>(C: new (b: ArrayBuffer, o: number, n: number) => A, i: number, bytes: number) => { const r = new C(buf, o, h.lens[i]); o += (h.lens[i] * bytes + 3) & ~3; return r; };
    const P = take(Int16Array, 0, 2), N = take(Int8Array, 1, 1), UV = take(Uint16Array, 2, 2), SI = take(Uint8Array, 3, 1), SW = take(Uint8Array, 4, 1), A = take(Uint8Array, 5, 1), ix = [take(Uint16Array, 6, 2), take(Uint16Array, 7, 2), take(Uint16Array, 8, 2)], pos = new Float32Array(h.n * 3); for (let i = 0; i < h.n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = (P[i * 4 + c] / 32767) * h.q;
    const at: Record<string, T.BufferAttribute> = { position: new T.BufferAttribute(pos, 3), normal: new T.BufferAttribute(N, 4, true), uv: new T.BufferAttribute(UV, 2, true), skinIndex: new T.BufferAttribute(SI, 4), skinWeight: new T.BufferAttribute(SW, 4, true), aFx: new T.BufferAttribute(A, 4, true) };
    const mk = (i: number) => { const g = new T.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new T.BufferAttribute(ix[i], 1)); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.6); return g; };
    return { geo: mk(0), low: mk(1), face: mk(2), springs: h.springs, bones: h.bones.map((b: any[]) => ({ name: b[0], parent: b[1], pos: new T.Vector3(b[2], b[3], b[4]) })) };
  })())); return p;
}
export interface Tint { top: { value: T.Vector3 }; pants: { value: T.Vector3 }; hair: { value: T.Vector3 } }
const vec = (h?: Hsv) => new T.Vector3((h?.[0] ?? 0) * (Math.PI / 180), h?.[1] ?? 1, h?.[2] ?? 1);
export const tintUniforms = (a?: Adj): Tint => ({ top: { value: vec(a?.top) }, pants: { value: vec(a?.pants) }, hair: { value: vec(a?.hair) } });
export function setTint(t: Tint, a?: Adj) { t.top.value.copy(vec(a?.top)); t.pants.value.copy(vec(a?.pants)); t.hair.value.copy(vec(a?.hair)); }
/** Recolour by atlas region (garment top, trousers) and by part (hair). Works in display space so results match the menu swatches. */
const TINT = `uniform vec3 tTop,tPants,tHair; vec3 tint1(vec3 c,vec3 h){ c=sqrt(max(c,0.)); float co=cos(h.x),si=sin(h.x),k=(1.-co)/3.,q=.57735*si; c=vec3(dot(c,vec3(co+k,k-q,k+q)),dot(c,vec3(k+q,co+k,k-q)),dot(c,vec3(k-q,k+q,co+k))); float l=dot(c,vec3(.3,.59,.11)); c=clamp((l+(c-l)*h.y)*h.z,0.,1.); return c*c; }`;
export interface Gust { value: number } // shared per rider: 0 still .. 1 flat out
const WIND = `uniform float uTime,uGust; attribute vec4 aFx; varying vec3 vFx;
vec3 flutter(vec3 p, vec3 n){ float f=aFx.z; if(f<.01) return vec3(0.); float s=.25+uGust; float w=sin(p.y*17.+p.x*9.-uTime*(7.+9.*uGust))*.55+sin(p.y*31.-p.x*23.+uTime*(11.+13.*uGust))*.3+sin(uTime*2.3+p.x*5.)*.35;
  return n*(w*.016*s+.017*uGust)*f; }`;
let ramp: T.DataTexture | undefined;
/** Soft three-tone ramp: crisp enough to read as anime, soft enough to avoid banding. */
function gradient() { if (ramp) return ramp; const n = 64, d = new Uint8Array(n * 4), st = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; for (let i = 0; i < n; i++) { const x = i / (n - 1), v = 0.2 + 0.42 * st(0.4, 0.5, x) + 0.38 * st(0.62, 0.76, x); d.fill(v * 255, i * 4, i * 4 + 3); d[i * 4 + 3] = 255; } ramp = new T.DataTexture(d, n, 1); ramp.minFilter = ramp.magFilter = T.LinearFilter; ramp.needsUpdate = true; return ramp; }

export function animeMaterial(map: T.Texture, gust: Gust, wet: { value: number }, tint: Tint, face = false) {
  const m = new T.MeshToonMaterial({ map, gradientMap: gradient(), side: face ? T.FrontSide : T.DoubleSide, alphaTest: face ? 0.02 : 0.5, transparent: face, depthWrite: !face });
  if (face) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: U.time, uGust: gust, uSunDir: U.sunDir, uSunCol: U.sunColor, uWet: wet, tTop: tint.top, tPants: tint.pants, tHair: tint.hair });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n vFx=aFx.xyz; transformed+=flutter(position,normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx; uniform vec3 uSunDir,uSunCol; uniform float uWet;\n' + TINT)
      .replace('#include <map_fragment>', `#include <map_fragment>\n { float pt=vFx.x*255./60.; if(pt>1.5&&pt<2.5) diffuseColor.rgb=tint1(diffuseColor.rgb,tHair); else if(pt>.5&&pt<1.5) diffuseColor.rgb=tint1(diffuseColor.rgb,vMapUv.y>.5&&vMapUv.x>.5?tPants:tTop); }`)
      .replace('#include <opaque_fragment>', `{
        float part=vFx.x*255./60.; float gl=vFx.y; vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz), E=normalize(vViewPosition), H=normalize(L+E), Nn=normalize(normal);
        vec3 base=diffuseColor.rgb; { vec3 id=reflectedLight.indirectDiffuse, am=id/max(base,vec3(.02)); outgoingLight+=(base*dot(am,vec3(.3,.5,.2))*vec3(1.03,.985,1.)-id)*.8; } /* grass bounce would turn skin and white cloth green */ float lit=clamp(dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(base*uSunCol,vec3(.33)),.02)*.55,0.,1.);
        float nh=max(dot(Nn,H),0.), nv=max(dot(Nn,E),0.), rim=pow(1.-nv,3.2); vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
        if(part<.5||part>2.5){ outgoingLight=mix(outgoingLight*vec3(1.05,.9,.88),outgoingLight,smoothstep(.1,.6,lit)); outgoingLight+=base*vec3(1.,.55,.42)*rim*.22; if(part>2.5) outgoingLight+=base*.28; }
        else if(part<1.5){ // coated fabric: a broad soft sheen, a tight highlight, bright grazing edge
          float g=max(gl,uWet*.9); outgoingLight+=uSunCol*(smoothstep(.72,.98,nh)*.16+smoothstep(.955,.985,nh)*.34)*g*lit; outgoingLight+=mix(base,vec3(1.),.45)*rim*(.2+.45*g)*(.35+.65*smoothstep(-.2,.7,dot(Nn,up))); outgoingLight*=1.-.14*uWet; }
        else { // hair: ring highlight that slides with the view
          vec3 T0=normalize(cross(Nn,cross(up,Nn))+Nn*.12); float th=dot(T0,H), ring=pow(max(0.,sqrt(1.-th*th)),70.); outgoingLight+=mix(base,vec3(1.),.5)*uSunCol*smoothstep(.25,.75,ring)*.34*(.3+.7*lit); outgoingLight+=base*rim*.7; }
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'anime' + (face ? 1 : 0); return m;
}
export function outlineMaterial(map: T.Texture, gust: Gust) {
  const m = new T.MeshBasicMaterial({ map, side: T.BackSide, alphaTest: 0.5, color: 0x6a5a68 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTime: U.time, uGust: gust }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n vFx=aFx.xyz; transformed+=flutter(position,normal)+normal*.0026;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx;').replace('#include <opaque_fragment>', 'outgoingLight*=outgoingLight*.8+.12;\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'anime-line'; return m;
}
const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), q1 = new T.Quaternion(), q2 = new T.Quaternion();
/** Verlet hair in world orientation, translation-free so 90 km/h does not tear it off the head. */
export class HairSim {
  private j: { bone: T.Bone; par: number; i: number; axis: T.Vector3; len: number; cur: T.Vector3; prev: T.Vector3; rest: T.Vector3; q: T.Quaternion; p: T.Vector3; stiff: number; drag: number; depth: number }[] = []; private ready = false; private byIndex = new Map<number, number>();
  constructor(c: Chr, bones: T.Bone[], private head: number, private skull: T.Vector3, private skullR: number) {
    const kids = (i: number) => c.bones.map((b, k) => [b.parent, k]).filter(([p]) => p === i).map(([, k]) => k), add = (i: number, s: Chr['springs'][0], depth: number) => { const ch = kids(i), off = ch.length ? c.bones[ch[0]].pos.clone().sub(c.bones[i].pos) : c.bones[i].pos.clone().sub(c.bones[c.bones[i].parent].pos), len = Math.max(0.02, Math.min(off.length(), 0.16)); this.byIndex.set(i, this.j.length); this.j.push({ bone: bones[i], par: c.bones[i].parent, i, axis: off.normalize(), len, cur: new T.Vector3(), prev: new T.Vector3(), rest: bones[i].position.clone(), q: new T.Quaternion(), p: new T.Vector3(), stiff: s.stiff, drag: s.drag, depth }); for (const k of ch) add(k, s, depth + 1); }; for (const s of c.springs) add(s.root, s, 0);
  }
  /** headP/headQ in the rider's local frame, root = rider orientation in the world, wind = apparent wind (m/s, world) */
  update(dt: number, headP: T.Vector3, headQ: T.Quaternion, root: T.Quaternion, wind: T.Vector3, t: number) {
    const h = Math.min(dt, 0.033), HP = v3.copy(headP).applyQuaternion(root).clone(), HQ = q2.copy(root).multiply(headQ).clone(), sk = this.skull.clone().applyQuaternion(HQ).add(HP), ws = wind.length();
    for (const o of this.j) {
      const pk = this.byIndex.get(o.par), PQ = pk === undefined ? HQ : this.j[pk].q, PP = pk === undefined ? HP : this.j[pk].p; o.p.copy(o.rest).applyQuaternion(PQ).add(PP); const rest = v1.copy(o.axis).applyQuaternion(PQ);
      if (!this.ready || dt > 0.2) { o.cur.copy(o.p).addScaledVector(rest, o.len); o.prev.copy(o.cur); }
      const vel = v2.copy(o.cur).sub(o.prev).multiplyScalar(Math.exp(-h * (5 + o.drag * 9))); o.prev.copy(o.cur); o.cur.add(vel); const loose = 0.35 + 0.65 * Math.min(1, o.depth / 3); o.cur.addScaledVector(rest, h * h * lerp(95, 34, loose) * (0.55 + o.stiff * 0.5)); o.cur.y -= h * h * 5.5 * loose;
      const g = Math.min(ws, 26) * (0.55 + 0.45 * Math.sin(t * 13 + o.i * 1.7) * Math.sin(t * 5.3 + o.i)); if (ws > 0.1) { o.cur.addScaledVector(wind, (h * h * g * 1.35 * loose) / ws); o.cur.y += h * h * Math.sin(t * 17 + o.i * 2.3) * ws * 0.42 * loose; o.cur.x += h * h * Math.cos(t * 11 + o.i) * ws * 0.3 * loose; }
      v2.copy(o.cur).sub(sk); const d = v2.length(), R = this.skullR * 0.93; if (d < R && o.depth > 0) o.cur.addScaledVector(v2, (R - d) / (d || 1));
      v2.copy(o.cur).sub(o.p).normalize(); o.cur.copy(o.p).addScaledVector(v2, o.len); q1.setFromUnitVectors(rest, v2); o.q.copy(q1).multiply(PQ); o.bone.quaternion.copy(PQ).invert().multiply(o.q);
    }
    this.ready = true;
  }
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
