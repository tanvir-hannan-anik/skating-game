import * as T from 'three';
import { extrasOf, type Adj, type Hsv, type Outfit } from './wardrobe';
import { CLOTHS, FABRICS, HAIRS } from './wardrobe-items';
import TONES from './tones.json';
import { bodyOf, headOf } from './dresses';
import { U, type Assets } from '../core/assets';
import { LOOK, LOOK_GLSL } from '../core/display';

/** Packed character produced by tools/charlab: quantised vertices, three index lists (LOD0, LOD1, face features), skeleton, hair springs. */
export interface Chr { geo: T.BufferGeometry; low: T.BufferGeometry; face: T.BufferGeometry; bones: { name: string; parent: number; pos: T.Vector3 }[]; springs: { root: number; stiff: number; drag: number }[]; /** size and height off the ground this model was made at */ fit: [number, number] }
/** Models are stored gzipped, less than half the size. Browsers without a built-in unpacker (before iOS 16.4) fetch a small one. */
export async function gunzip(b: ArrayBuffer): Promise<ArrayBuffer> {
  const h = new Uint8Array(b, 0, 2); if (h[0] !== 0x1f || h[1] !== 0x8b) return b; if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u = (await import('three/examples/jsm/libs/fflate.module.js')).gunzipSync(new Uint8Array(b)); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}
const cache = new Map<string, Promise<Chr>>();
export function loadChr(a: Assets, id: string, dir = 'char') {
  let p = cache.get(id); if (!p) cache.set(id, (p = (async () => {
    const buf = await gunzip((await new T.FileLoader(a.manager).setResponseType('arraybuffer').loadAsync(`/assets/${dir}/${id}.chr`)) as ArrayBuffer), hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))); let o = 4 + ((hl + 3) & ~3);
    const take = <A,>(C: new (b: ArrayBuffer, o: number, n: number) => A, i: number, bytes: number) => { const r = new C(buf, o, h.lens[i]); o += (h.lens[i] * bytes + 3) & ~3; return r; };
    const P = take(Int16Array, 0, 2), N = take(Int8Array, 1, 1), UV = take(Uint16Array, 2, 2), SI = take(Uint8Array, 3, 1), SW = take(Uint8Array, 4, 1), A = take(Uint8Array, 5, 1), ix = [take(Uint16Array, 6, 2), take(Uint16Array, 7, 2), take(Uint16Array, 8, 2)], pos = new Float32Array(h.n * 3); for (let i = 0; i < h.n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = (P[i * 4 + c] / 32767) * h.q;
    const at: Record<string, T.BufferAttribute> = { position: new T.BufferAttribute(pos, 3), normal: new T.BufferAttribute(N, 4, true), uv: new T.BufferAttribute(UV, 2, true), skinIndex: new T.BufferAttribute(SI, 4), skinWeight: new T.BufferAttribute(SW, 4, true), aFx: new T.BufferAttribute(A, 4, true) };
    const mk = (i: number) => { const g = new T.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new T.BufferAttribute(ix[i], 1)); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.6); return g; };
    return { geo: mk(0), low: mk(1), face: mk(2), fit: h.fit ?? [1, 0], springs: h.springs, bones: h.bones.map((b: any[]) => ({ name: b[0], parent: b[1], pos: new T.Vector3(b[2], b[3], b[4]) })) };
  })())); p.catch(() => cache.delete(id)); return p;
}
const NAMES = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'aFx'];
/** One model out of two: head, hair and skeleton of a character, clothes and bare skin from an outfit cut for the same body. Shoes differ in height, so the character is set down on the soles of this pair. */
export function join(h: Chr, d: Chr): Chr {
  const A = h.geo.attributes, B = d.geo.attributes, nA = A.position.count, k = h.fit[0] / d.fit[0], dy = (h.fit[1] - d.fit[1]) * h.fit[0], keep = new Uint8Array(nA);
  for (let i = 0; i < nA; i++) { const part = Math.round((A.aFx.getX(i) * 255) / 60), u = A.uv.getX(i), v = A.uv.getY(i); keep[i] = part > 1 || (part === 0 && u > 0.249 && u < 0.501 && v < 0.251) ? 1 : 0; }
  const map = new Int32Array(nA).fill(-1); let n = 0; const from: number[] = []; for (let i = 0; i < nA; i++) if (keep[i]) { map[i] = n++; from.push(i); }
  const nB = B.position.count, at: Record<string, T.BufferAttribute> = {}; for (const name of NAMES) { const x = A[name] as T.BufferAttribute, y = B[name] as T.BufferAttribute, w = x.itemSize, arr = new (x.array.constructor as any)((n + nB) * w); from.forEach((i, j) => { for (let c = 0; c < w; c++) arr[j * w + c] = x.array[i * w + c]; }); arr.set(y.array, n * w); at[name] = new T.BufferAttribute(arr, w, x.normalized); }
  const P = at.position.array; for (let i = 0; i < n; i++) P[i * 3 + 1] += dy; for (let i = n * 3; i < (n + nB) * 3; i++) P[i] *= k;
  const mk = (g: 'geo' | 'low' | 'face') => { const a = h[g].index!.array, b = d[g].index!.array, out: number[] = []; for (let i = 0; i < a.length; i += 3) if (keep[a[i]] && keep[a[i + 1]] && keep[a[i + 2]]) out.push(map[a[i]], map[a[i + 1]], map[a[i + 2]]); for (let i = 0; i < b.length; i++) out.push(b[i] + n); const o = new T.BufferGeometry(); for (const name of NAMES) o.setAttribute(name, at[name]); o.setIndex(new T.BufferAttribute(Uint16Array.from(out), 1)); o.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.6); return o; };
  return { geo: mk('geo'), low: mk('low'), face: mk('face'), springs: h.springs, fit: [h.fit[0], d.fit[1]], bones: h.bones.map((b) => ({ ...b, pos: b.pos.clone().setY(b.pos.y + dy) })) };
}
/** The model and picture of a whole look. `own`: the picture belongs to this rider alone and goes when they go. */
export async function loadLook(a: Assets, fit: Outfit): Promise<{ c: Chr; map: T.Texture; own: boolean }> {
  if (!fit.dress) { const map = a.tex(`char/${fit.model}.webp`, true, false); map.flipY = false; const [c] = await Promise.all([loadChr(a, fit.model), a.ready(map)]); return { c, map, own: false }; }
  const head = headOf(fit.rider), wear = `${bodyOf(fit.rider)}-${fit.dress}`, pic = new T.ImageLoader(a.manager), [h, d, hi, di] = await Promise.all([loadChr(a, head), loadChr(a, wear, 'wear'), pic.loadAsync(`/assets/char/${head}.webp`), pic.loadAsync(`/assets/wear/${wear}.webp`)]);
  // skin, face and hair come from the character, everything else from the outfit, whose picture leaves out the top quarter
  const S = Math.round(2048 * Math.min(1, a.q.texScale, (a.q.skin ?? 2048) / 2048)), q = S / 4, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!; x.imageSmoothingQuality = 'high'; const W = hi.width / 4, D = di.width / 4; x.drawImage(hi, 0, 0, W * 4, W, 0, 0, S, q); x.drawImage(hi, 0, W, W * 2, W, 0, q, q * 2, q); x.drawImage(di, D * 2, 0, D * 2, D, q * 2, q, q * 2, q); x.drawImage(di, 0, D, D * 4, D * 2, 0, q * 2, S, q * 2);
  const map = new T.CanvasTexture(cv); map.colorSpace = T.SRGBColorSpace; map.anisotropy = a.q.aniso; map.flipY = false; return { c: join(h, d), map, own: true };
}
export interface Tint { top: { value: T.Vector3 }; pants: { value: T.Vector3 }; hair: { value: T.Vector3 };
  /** solid dyes: rgb in display space, w = on */ dTop: { value: T.Vector4 }; dPants: { value: T.Vector4 }; dHair: { value: T.Vector4 }; /** average brightness of top, trousers and hair as painted, so a dye keeps folds and seams */ avg: { value: T.Vector3 }; /** animated fabric, animated hair */ fx: { value: T.Vector2 }; /** on, height and depth of the head bone, height of the hat band above it */ hat: { value: T.Vector4 } }
const vec = (h?: Hsv) => new T.Vector3((h?.[0] ?? 0) * (Math.PI / 180), h?.[1] ?? 1, h?.[2] ?? 1);
export const tintUniforms = (a?: Adj): Tint => ({ top: { value: vec(a?.top) }, pants: { value: vec(a?.pants) }, hair: { value: vec(a?.hair) }, dTop: { value: new T.Vector4(0, 0, 0, 0) }, dPants: { value: new T.Vector4(0, 0, 0, 0) }, dHair: { value: new T.Vector4(0, 0, 0, 0) }, avg: { value: new T.Vector3(0.5, 0.5, 0.5) }, fx: { value: new T.Vector2() }, hat: { value: new T.Vector4() } });
const dye = (v: T.Vector4, hex: string) => { const n = parseInt(hex.slice(1) || '0', 16); v.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, hex ? 1 : 0); };
/** Everything the player chose, applied to a live rider without reloading it. */
export function setLook(t: Tint, o: Outfit) { setTint(t, o.adj); const x = extrasOf(o); dye(t.dTop.value, CLOTHS[x.top].hex); dye(t.dPants.value, CLOTHS[x.pants].hex); dye(t.dHair.value, HAIRS[x.hair].hex); t.fx.value.set(FABRICS.find((f) => f.id === o.fabric)?.n ?? 0, HAIRS[x.hair].fx ?? 0); }
const tones = new Map<string, T.Vector3>();
/** The painted brightness of each region: from tones.json for the built-in models, otherwise measured by looking up the atlas under every vertex. */
export function measure(id: string, g: T.BufferGeometry, map: T.Texture): T.Vector3 {
  let r = tones.get(id); if (r) return r; const known = (TONES as unknown as Record<string, [number, number, number]>)[id]; if (known) { tones.set(id, (r = new T.Vector3(...known))); return r; } r = new T.Vector3(0.5, 0.5, 0.5); const img = map.image as CanvasImageSource | undefined; if (!img) return r;
  const c = document.createElement('canvas'), n = 256; c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, uv = g.attributes.uv, a = g.attributes.aFx, sum = [0, 0, 0], k = [0, 0, 0];
  for (let i = 0; i < uv.count; i++) { const part = Math.round((a.getX(i) * 255) / 60); if (part !== 1 && part !== 2) continue; const u = uv.getX(i), v = uv.getY(i), p = (Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))) * 4; if (d[p + 3] < 128) continue; const j = part === 2 ? 2 : v > 0.5 && u > 0.5 ? 1 : 0; sum[j] += (d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11) / 255; k[j]++; }
  r.set(...(sum.map((s, i) => Math.max(0.06, k[i] ? s / k[i] : 0.5)) as [number, number, number])); tones.set(id, r); return r;
}
export function setTint(t: Tint, a?: Adj) { t.top.value.copy(vec(a?.top)); t.pants.value.copy(vec(a?.pants)); t.hair.value.copy(vec(a?.hair)); }
/** Recolour by atlas region (garment top, trousers) and by part (hair). Works in display space so results match the menu swatches. */
const TINT = `uniform vec3 tTop,tPants,tHair; vec3 tint1(vec3 c,vec3 h){ c=sqrt(max(c,0.)); float co=cos(h.x),si=sin(h.x),k=(1.-co)/3.,q=.57735*si; c=vec3(dot(c,vec3(co+k,k-q,k+q)),dot(c,vec3(k+q,co+k,k-q)),dot(c,vec3(k-q,k+q,co+k))); float l=dot(c,vec3(.3,.59,.11)); c=clamp((l+(c-l)*h.y)*h.z,0.,1.); return c*c; }
uniform vec4 dTop,dPants,dHair; uniform vec3 uAvg; uniform vec2 uFx; uniform float uTime; varying vec3 vRest;
vec3 dyed(vec3 c,vec4 d,float avg){ if(d.a<.5) return c; float k=clamp(dot(sqrt(max(c,0.)),vec3(.3,.59,.11))/avg,0.,2.); vec3 t=k<1.?d.rgb*mix(.3,1.,k):mix(d.rgb,vec3(1.),(k-1.)*.4); return t*t; }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float f2(vec2 p){ return n2(p)*.55+n2(p*2.1+7.)*.3+n2(p*4.3+3.)*.15; }
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); }
/** Unrolls the rest pose: round the torso, along the arms, round each leg. The seam runs down the front, where jackets have one anyway. */
vec2 wrapped(vec3 q){
#ifdef DRAPE
  return q.xy;
#else
  if(q.y>1.&&abs(q.x)>.19) return vec2(atan(q.y-1.33,-q.z)*.07,1.52-abs(q.x)); if(q.y<.82) return vec2(atan(q.x-sign(q.x)*.09,-q.z)*.1+sign(q.x),q.y); return vec2(atan(q.x,-q.z)*.17,q.y);
#endif
}
/** Animated fabrics, drawn in the garment's rest pose so the pattern stays on the cloth. p: metres, a = distance round the body. */
vec3 fabric(float id,vec3 q,float nv,float shade,out vec3 glow){
  glow=vec3(0.); vec3 res; vec2 p=wrapped(q); float t=uTime;
  if(id<1.5){ vec3 c=mix(vec3(1.,.6,.76),vec3(1.,.84,.9),n2(p*3.+t*.1)); for(int i=0;i<2;i++){ float s=i==0?9.:14.; vec2 g=p*s+vec2(sin(t*.7+p.y*4.)*.5,t*(i==0?1.1:1.7)); vec2 id2=floor(g); float r=h2(id2+float(i)*7.); if(r<.5) continue; vec2 o=fract(g)-.5-(vec2(h2(id2+3.),h2(id2+5.))-.5)*.4; float a=t*(1.+r)+r*6.3; o=mat2(cos(a),-sin(a),sin(a),cos(a))*o; float pt=smoothstep(.055,.03,dot(o*vec2(1.,1.9),o*vec2(1.,1.9))); c=mix(c,mix(vec3(.93,.28,.5),vec3(1.,.5,.68),r),pt); glow+=vec3(.3,.05,.14)*pt; } res= c*shade; }
  else if(id<2.5){ float d=smoothstep(.35,1.45,p.y); vec3 c=mix(vec3(.01,.08,.28),vec3(.03,.5,.62),d+.15*sin(t*.8+p.x*5.)); vec2 w=p*7.; float a=0.; for(int i=0;i<3;i++){ w+=vec2(sin(w.y*1.3+t*1.3+float(i)),cos(w.x*1.2-t*1.1+float(i)*2.)); a+=.33/abs(sin(w.x+w.y*.6)*4.+.12); } a=min(a*.22,1.); glow=vec3(.25,.95,1.)*pow(a,2.)*1.1; float foam=smoothstep(.03,.0,abs(p.y-.95-.1*sin(p.x*6.+t*1.4)-.18*sin(t*.55))); glow+=foam*vec3(.7,.9,1.)*.6; res= (c+a*.12)*shade; }
  else if(id<3.5){ float y=(p.y-.32)/1.05, n=f2(vec2(p.x*7.,p.y*5.-t*1.9)), m=f2(vec2(p.x*15.+4.,p.y*10.-t*3.1)); float h=clamp((n*.75+m*.45)*1.5-y*1.05,0.,1.); glow=(vec3(1.9,.38,.04)*smoothstep(.28,.6,h)+vec3(.8,.75,.15)*smoothstep(.62,.95,h))*mix(.4,1.,smoothstep(.02,.4,p.y)); float em=step(.985,h2(floor(vec2(p.x*60.,p.y*60.-t*22.)))); glow+=em*vec3(2.4,.8,.15); res= vec3(.055,.03,.032)*shade*(1.+n); }
  else if(id<4.5){ vec2 g=p*vec2(11.,9.), c=floor(g), f=fract(g)-.5; float r=h2(c), ln=0.; ln=max(ln,smoothstep(.075,.03,abs(r<.55?f.y:f.x))); if(r>.3&&r<.7) ln=max(ln,smoothstep(.17,.12,length(f))); float run=r<.55?c.y*3.1+g.x:c.x*2.3+g.y; float pl=pow(.5+.5*sin(run*1.5-t*6.),8.); vec3 col=mix(vec3(.05,.85,1.),vec3(1.,.12,.6),.5+.5*sin(p.y*4.+t*.9)); glow=col*ln*(.45+2.6*pl); res= vec3(.03,.035,.075)*shade; }
  else if(id<5.5){ float n=f2(p*3.2+vec2(t*.07,-t*.05)), m=f2(p*5.5-vec2(t*.09,0.)+9.); vec3 c=mix(vec3(.012,.012,.07),vec3(.2,.05,.5),smoothstep(.35,.7,n)); glow=vec3(.75,.12,.7)*pow(m,3.)*.8*smoothstep(.4,.7,n)+vec3(.05,.25,.8)*pow(1.-m,4.)*.6; for(int i=0;i<2;i++){ float s=i==0?26.:44.; vec2 g=p*s+vec2(t*.12*float(i+1),0.), k=floor(g); float r=h2(k+float(i)*13.); if(r>.86){ vec2 o=fract(g)-.5; float tw=.35+.65*pow(.5+.5*sin(t*(2.+r*5.)+r*60.),2.); glow+=mix(vec3(.7,.85,1.),vec3(1.,.8,.6),h2(k+2.))*smoothstep(.2,.0,length(o))*tw*2.2; } } res= c*shade; }
  else { vec3 c=hue(nv*.9+p.y*.55+p.x*.25+t*.12); vec3 b=mix(vec3(.9,.93,1.),c,.34); float s=pow(.5+.5*sin((nv*3.+p.y*3.+t*.5)*6.283),6.); glow=mix(c,vec3(1.),.3)*s*.34; res=b*b*mix(.55,1.,shade); }
  return res; }
vec3 livingHair(float id,vec3 q,out vec3 glow){ vec3 res; if(id<1.5){ vec3 c=hue(q.y*1.3-uTime*.22+q.x*.3); glow=c*c*.16; c=mix(c,vec3(1.),.18); res=c*c; } else { float n=f2(vec2(q.x*16.+q.z*9.,q.y*9.-uTime*1.6)); glow=vec3(2.2,.5,.05)*smoothstep(.45,.75,n); res=mix(vec3(.12,.02,.01),vec3(.75,.16,.02),n); } return res; }`;
export interface Gust { value: number } // shared per rider: 0 still .. 1 flat out
const WIND = `uniform float uTime,uGust; uniform vec4 uHat; attribute vec4 aFx; varying vec3 vFx; varying vec3 vRest;
vec3 flutter(vec3 p, vec3 n){ float f=aFx.z; if(f<.01) return vec3(0.); float s=.25+uGust; float w=sin(p.y*17.+p.x*9.-uTime*(7.+9.*uGust))*.55+sin(p.y*31.-p.x*23.+uTime*(11.+13.*uGust))*.3+sin(uTime*2.3+p.x*5.)*.35;
  return n*(w*.016*s+.017*uGust)*f; }
/** Under a hat, hair above the band is pressed against the skull and a cap that belongs to the outfit disappears. */
vec3 tuck(vec3 p){ if(uHat.x<.5) return p; vec3 o=vec3(0.,uHat.y,uHat.z), q=p-o; if(q.y<.05||length(q.xz)>.26) return p; float part=aFx.x*255./60.; if(part>.5&&part<1.5&&q.y>.1) return o+vec3(0.,.12,0.);
  vec3 c=vec3(0.,.1,-.004), R=vec3(.111,.114,.12); float band=uHat.w+q.z*.2; vec3 d=(q-c)/R; float l=length(d), k=smoothstep(band-.016,band+.008,q.y); return l>.97?o+mix(q,c+d/l*.97*R,k):p; }`;
let ramp: T.DataTexture | undefined;
/** Soft three-tone ramp: crisp enough to read as anime, soft enough to avoid banding. */
function gradient() { if (ramp) return ramp; const n = 64, d = new Uint8Array(n * 4), st = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; for (let i = 0; i < n; i++) { const x = i / (n - 1), v = 0.2 + 0.42 * st(0.4, 0.5, x) + 0.38 * st(0.62, 0.76, x); d.fill(v * 255, i * 4, i * 4 + 3); d[i * 4 + 3] = 255; } ramp = new T.DataTexture(d, n, 1); ramp.minFilter = ramp.magFilter = T.LinearFilter; ramp.needsUpdate = true; return ramp; }

/** `drape`: a cape or scarf whose vertices are simulated; its pattern reads the `aRest` attribute instead of the moving position. */
export function animeMaterial(map: T.Texture, gust: Gust, wet: { value: number }, tint: Tint, face = false, drape = false) {
  const m = new T.MeshToonMaterial({ map, gradientMap: gradient(), side: face ? T.FrontSide : T.DoubleSide, alphaTest: face ? 0.02 : 0.5, transparent: face, depthWrite: !face });
  if (drape) m.defines = { DRAPE: 1 };
  if (face) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, LOOK, { uTime: U.time, uGust: gust, uSunDir: U.sunDir, uSunCol: U.sunColor, uWet: wet, tTop: tint.top, tPants: tint.pants, tHair: tint.hair, dTop: tint.dTop, dPants: tint.dPants, dHair: tint.dHair, uAvg: tint.avg, uFx: tint.fx, uHat: tint.hat });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}${drape ? '\nattribute vec3 aRest;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vFx=aFx.xyz; vRest=${drape ? 'aRest' : 'position'}; ${drape ? '' : 'transformed=tuck(transformed);'} transformed+=flutter(position,normal);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx; uniform vec3 uSunDir,uSunCol; uniform float uWet; vec3 gFx;\n' + LOOK_GLSL + TINT)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>${drape ? '\n if(dot(normal,vViewPosition)<0.) normal=-normal;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n gFx=vec3(0.); { float pt=vFx.x*255./60.; float nv0=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        if(pt>1.5&&pt<2.5){ float l=dot(sqrt(diffuseColor.rgb),vec3(.3,.59,.11))/uAvg.z; if(uFx.y>.5) diffuseColor.rgb=livingHair(uFx.y,vRest,gFx)*clamp(.45+.55*l,.3,1.4); else diffuseColor.rgb=dyed(tint1(diffuseColor.rgb,tHair),dHair,uAvg.z); }
        else if(pt>.5&&pt<1.5){ bool legs=vMapUv.y>.5&&vMapUv.x>.5; float av=legs?uAvg.y:uAvg.x; vec4 dy=legs?dPants:dTop; float l=dot(sqrt(diffuseColor.rgb),vec3(.3,.59,.11))/av; if(uFx.x>.5&&dy.a<.5){ diffuseColor.rgb=fabric(uFx.x,vRest,nv0,clamp(.4+.6*l,.35,1.25),gFx); } else diffuseColor.rgb=dyed(tint1(diffuseColor.rgb,legs?tPants:tTop),dy,av); } }`)
      .replace('#include <opaque_fragment>', `{
        // Riders carry their own soft key light, fixed to the camera. Season and time of day may cast a light shadow on cloth, never on the face.
        float part=vFx.x*255./60.; float gl=vFx.y; vec3 K=vec3(-.34,.62,.707), E=normalize(vViewPosition), H=normalize(K+E), Nn=normalize(normal), up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
        vec3 base=diffuseColor.rgb, c; float kd=dot(Nn,K), nh=max(dot(Nn,H),0.), nv=clamp(dot(Nn,E),0.,1.), rim=pow(1.-nv,3.2), lit=clamp(dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(base*uSunCol,vec3(.33)),.02)*.55,0.,1.);
        if(part>2.5) c=base; else if(part<.5) c=base*mix(vec3(.9,.77,.76),vec3(1.),smoothstep(-.15,.3,kd));
        else if(part<1.5){ // coated fabric: a broad soft sheen, a tight highlight, bright grazing edge
          float g=max(gl,uWet*.9), v=.5*smoothstep(-.12,.06,kd)+.5*smoothstep(.3,.5,kd); c=base*mix(vec3(.56,.54,.66),vec3(1.),v)*mix(.87,1.,lit);
          c+=(smoothstep(.72,.98,nh)*.07+smoothstep(.955,.985,nh)*.2)*g*(.4+.6*lit)+mix(base,vec3(1.),.4)*rim*(.08+.2*g)*(.35+.65*smoothstep(-.2,.7,dot(Nn,up))); }
        else { // hair: ring highlight that slides with the view
          vec3 T0=normalize(cross(Nn,cross(up,Nn))+Nn*.12); float th=dot(T0,H), ring=pow(max(0.,sqrt(max(0.,1.-th*th))),70.); c=base*mix(vec3(.62,.58,.7),vec3(1.),smoothstep(-.1,.35,kd)); c+=mix(base,vec3(1.),.5)*smoothstep(.25,.75,ring)*.16+base*rim*.35; }
        outgoingLight=onScreen(c)+gFx; }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'anime4' + (face ? 1 : 0) + (drape ? 'd' : ''); return m;
}
export function outlineMaterial(map: T.Texture, gust: Gust, tint?: Tint) {
  const m = new T.MeshBasicMaterial({ map, side: T.BackSide, alphaTest: 0.5, color: 0x6a5a68 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, LOOK, { uTime: U.time, uGust: gust, uHat: tint?.hat ?? { value: new T.Vector4() } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n vFx=aFx.xyz; vRest=position; transformed=tuck(transformed); transformed+=flutter(position,normal)+normal*.0026;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx;\n' + LOOK_GLSL).replace('#include <opaque_fragment>', 'outgoingLight=onScreen(outgoingLight*(outgoingLight*.55+.1));\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'anime-line3'; return m;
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
