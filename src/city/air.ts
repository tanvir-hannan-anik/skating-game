import * as T from 'three';
import { U, WET } from '../core/assets';
import { SKYU, SKY_GLSL } from '../core/sky';
import type { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { SKIES, airAt, flash, sunOf, type Air, type SkyId } from './cycle';
import type { Assets } from '../core/assets';
import { P } from './grid';
import { BEND_GLSL, WARP_GLSL, jac, toPlan, type P2 } from './warp';
/** Light that belongs to the city itself: lamps, shop glow, lightning and police beacons, evaluated in every surface's shader from the street grid. No real lights, so a street with a hundred lamps costs the same as one with none. */
/** Random greys, 64 cells square: smooth noise for one texture read instead of four hashes. */
const grain = (() => { const n = 64, d = new Uint8Array(n * n); let q = 77; for (let i = 0; i < d.length; i++) d[i] = ((q = (q * 16807) % 2147483647) / 2147483647) * 255; const t = new T.DataTexture(d, n, n, T.RedFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; })();
export const CITY = { cGrain: { value: grain }, cNight: { value: 0 }, cFlash: { value: 0 }, cPol: { value: [new T.Vector4(0, -99, 0, 0), new T.Vector4(0, -99, 0, 0)] }, cT: U.time, cRain: { value: 0 }, /** sunlight thrown back by the street and the walls */ cBounce: { value: new T.Vector3() }, cEnv: { value: 1 }, cAffA: { value: new T.Vector4() }, cAffJ: { value: new T.Vector4(1, 0, 0, 1) }, skyMap: SKYU.map, skyRot: SKYU.rot, skyK: SKYU.k };
/** Call once a frame before drawing: lets cars and people find their place on the street plan. Returns the lens on the plan. */
export function lensAt(e: T.Vector3): P2 { const p = toPlan(e.x, e.z), [a, b, c, d] = jac(p[0], p[1]), q = 1 / (a * d - b * c); CITY.cAffA.value.set(e.x, e.z, p[0], p[1]); CITY.cAffJ.value.set(d * q, -b * q, -c * q, a * q); return p; }
/** Shadows of bent things have to bend too. One per material, since cut-out leaves need their own. */
const depths = new WeakMap<T.Material, T.MeshDepthMaterial>();
export function depthOf(m: T.Material) { let d = depths.get(m); if (!d) { d = new T.MeshDepthMaterial(); d.onBeforeCompile = (s) => { Object.assign(s.uniforms, { cAffA: CITY.cAffA, cAffJ: CITY.cAffJ }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WARP_GLSL}`).replace('#include <project_vertex>', `#include <project_vertex>\n { vec4 cw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n cw=instanceMatrix*cw;\n#endif\n cw=modelMatrix*cw; cw.xz+=wShift(cw.xz); mvPosition=viewMatrix*cw; gl_Position=projectionMatrix*mvPosition; }`); }; d.customProgramCacheKey = () => 'city-depth'; depths.set(m, d); } return d; }
export const LAMP_GLSL = `uniform sampler2D cGrain; uniform float cNight,cFlash,cT,cRain; uniform vec4 cPol[2]; uniform vec3 cBounce; uniform float cEnv; varying vec3 vCW,vWW; varying vec4 vJ; ${BEND_GLSL} SKYPARS
float cH(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float cN(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(cGrain,(i+f+.5)/64.,0.).r; }
vec3 neon(float h){ return h<.16?vec3(1.,.2,.3):h<.32?vec3(.35,.75,1.):h<.52?vec3(1.,.6,.28):h<.64?vec3(.7,.45,1.):h<.74?vec3(.35,.95,.8):h<.9?vec3(1.,.86,.66):vec3(.92,.96,1.); }
/** how much open sky a point sees between the towers */
float skyVis(vec3 p,vec3 n){ vec2 a=abs(mod(p.xz+42.,84.)-42.); float wall=smoothstep(3.2,.0,11.5-min(max(a.x,0.),max(a.y,0.)))*exp(-max(p.y,0.)*.35); float o=smoothstep(-6.,38.,p.y); return mix(.52,1.,o)*(1.-.22*wall*max(n.y,0.)); }
/** what glass and paint mirror: the photographed sky above, the opposite side of the street below */
vec3 around(vec3 p,vec3 r){ float a=atan(r.z,r.x), hz=(.2+.34*cN(vec2(a*3.2,floor(p.x*.02)+floor(p.z*.02)*7.))+.1*cN(vec2(a*11.,2.)))*(1.-smoothstep(8.,95.,p.y)*.8); vec3 s=skyAt(vec3(r.x,max(r.y,.012),r.z),0.); vec2 g=vec2(a*34.,r.y*52.), i=floor(g), f=fract(g); float w=step(.22,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.82); float amb=dot(skyAt(vec3(0.,1.,0.),4.),vec3(.33)); vec3 b=vec3(.5,.46,.42)*(amb*.42+cBounce*1.5+cNight*.035)*(.7+.5*cN(vec2(a*9.,4.)))*mix(1.,.55,w); b+=cNight*w*step(.62,cH(i))*vec3(1.,.72,.42)*.5; b=mix(b,vec3(.05)*(amb+cNight*.4),smoothstep(.03,-.05,r.y)); return mix(b,s,smoothstep(hz-.012,hz+.012,r.y)); }
vec3 lampAt(vec3 p,vec3 n,vec2 q,vec3 c){ vec3 d=vec3(q.x,7.5,q.y)-p; float r2=dot(d,d),il=inversesqrt(r2); return c*(max(dot(n,d)*il,0.)*.85+.15)*smoothstep(.12,.8,d.y*il)*(150./(r2+16.)); }
vec3 cityLight(vec3 p,vec3 n){ vec3 c=vec3(0.);
 if(cNight>.02){ float lx=floor(p.x/${P}.+.5)*${P}., lz=floor(p.z/${P}.+.5)*${P}., sx=(floor(p.x/28.)+.5)*28., sz=(floor(p.z/28.)+.5)*28.; vec3 ca=cH(vec2(lx,3.))<.6?vec3(1.,.64,.34):vec3(.95,.94,1.), cb=cH(vec2(lz,7.))<.5?vec3(1.,.7,.42):vec3(1.,.95,.9);
  c=lampAt(p,n,vec2(lx-6.3,sz),ca)+lampAt(p,n,vec2(lx+6.3,sz),ca)+lampAt(p,n,vec2(sx,lz-6.3),cb)+lampAt(p,n,vec2(sx,lz+6.3),cb);
  float dx=abs(abs(p.x-lx)-11.5), dz=abs(abs(p.z-lz)-11.5), hy=exp(-max(p.y,0.)*.2); vec2 sa=vec2(lx+sign(p.x-lx),floor(p.z/13.)), sb=vec2(lz+sign(p.z-lz),floor(p.x/13.));
  float fa=fract(p.z/13.), fb=fract(p.x/13.); c+=(neon(cH(sa))*exp(-dx*.36)*sin(fa*3.14)*.55+neon(cH(sb+31.))*exp(-dz*.36)*sin(fb*3.14)*.55)*hy; c*=cNight; }
 for(int i=0;i<2;i++){ vec3 d=cPol[i].xyz-p; float r2=dot(d,d); if(r2<1600.){ float s=sin(cT*15.+float(i)*2.); c+=(s>0.?vec3(1.,.05,.08):vec3(.08,.2,1.))*(max(dot(n,d)*inversesqrt(r2),0.)*.8+.2)*cPol[i].w*(70./(r2+16.)); } }
 return c+cFlash*vec3(1.6,1.9,2.6)*(.45+.55*n.y); }`.replace('SKYPARS', SKY_GLSL);
/** Wet surfaces bring their own copy of the sky lookup further down; this only announces it. */
const LATER = 'vec3 skyAt(vec3 n,float lod);\n';
/** Adds the city's own light to any lit material. `pre` runs right after the base colour, `post` after everything else. */
export function lit<M extends T.Material>(m: M, name: string, o: { pre?: string; /** right after the material's own roughness, before rain works on it */ r0?: string; /** the same for the normal */ n0?: string; rough?: string; nor?: string; emi?: string; post?: string; head?: string; vhead?: string; vert?: string; /** already placed in the world, like a car or a person; everything else stands on the plan and is bent with its street */ rigid?: boolean; uniforms?: Record<string, { value: any }> } = {}): M {
  const prev = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, CITY, o.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vCW,vWW; varying vec4 vJ; ${WARP_GLSL} ${BEND_GLSL} ${o.vhead ?? ''}`).replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>\n${o.rigid ? 'vJ=vec4(1.,0.,0.,1.);' : `{ vec4 q0=vec4(position,1.);
      #ifdef USE_INSTANCING
      q0=instanceMatrix*q0;
      #endif
      vJ=wJac((modelMatrix*q0).xz); transformedNormal=(viewMatrix*vec4(toW(inverseTransformDirection(transformedNormal,viewMatrix)),0.)).xyz; }`}`).replace('#include <project_vertex>', `#include <project_vertex>\n { vec4 cw=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      cw=instanceMatrix*cw;
      #endif
      vCW=(modelMatrix*cw).xyz; vWW=vCW; ${o.rigid ? 'vCW.xz=wPlan(vWW.xz);' : 'vWW.xz+=wShift(vCW.xz); mvPosition=viewMatrix*vec4(vWW,1.); gl_Position=projectionMatrix*mvPosition;'} ${o.vert ?? ''} }`).replace('vWP=(modelMatrix*wp).xyz;', 'vWP=vWW;').replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
      worldPosition.xyz=vWW;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${/skyAt\(vec3 n/.test(s.fragmentShader) ? `${LATER}` : ''}${/skyAt\(vec3 n/.test(s.fragmentShader) ? LAMP_GLSL.replace(SKY_GLSL, '') : LAMP_GLSL}\n${o.head ?? ''}`).replace('#include <color_fragment>', `#include <color_fragment>\n${o.pre ?? ''}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.r0 ?? ''}`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.rough ?? ''}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.n0 ?? ''}\n${o.nor ?? ''}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emi ?? ''}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n { vec3 wN=inverseTransformDirection(normal,viewMatrix); float sv=skyVis(vCW,wN); ' + ((m as unknown as T.MeshLambertMaterial).isMeshLambertMaterial ? 'reflectedLight.indirectDiffuse+=diffuseColor.rgb*skyAt(normalize(vec3(wN.x,max(wN.y,0.)*.9+.28,wN.z)),5.)*cEnv*(.62+.38*wN.y); ' : '') + 'reflectedLight.indirectDiffuse*=sv; reflectedLight.indirectSpecular*=sv; reflectedLight.indirectDiffuse+=diffuseColor.rgb*(cityLight(vCW,toL(wN))*.62+cBounce*(1.-.45*max(wN.y,0.))*exp(-max(vCW.y,0.)*.03)); }').replace('#include <opaque_fragment>', `${o.post ?? ''}\n#include <opaque_fragment>`).split('cameraPosition-vCW').join('cameraPosition-vWW');
  };
  m.customProgramCacheKey = () => `city:${name}:${was}`; return m;
}
const SKY = `uniform vec3 sunD,sunC,fogC,gA,gB; uniform float cloud,cT,cFlash,wind,cNight,sunK,mixK,rA,rB; uniform sampler2D nz,pA,pB;
vec3 dec(vec3 e){ e*=e; return e/(1.012-e); }
vec3 sky(vec3 n,float fine){ float y=max(n.y,0.), az=atan(n.z,n.x)/6.2831853+.5+cT*.00006*(1.+wind), v=clamp(asin(y)/1.5707963,.004,.996); vec3 c=dec(textureLod(pA,vec2(az-rA,v),0.).rgb)*gA; if(mixK>.003) c=mix(c,dec(textureLod(pB,vec2(az-rB,v),0.).rgb)*gB,mixK); float s=max(dot(n,sunD),0.); c+=sunC*sunK*(pow(s,24.)*.12+pow(s,220.)*.55); c+=mix(sunC*20.,vec3(1.1,1.15,1.25),step(.5,cNight))*smoothstep(.99945,.99972,s)*sunK*fine;
 if(cloud>.6){ vec2 q=n.xz/(y+.2)*.07+vec2(cT*.0016,cT*.0006)*(.6+wind); float a=texture2D(nz,q).r*.6+texture2D(nz,q*2.7+.3).g*.4; float d=smoothstep(.42,.8,a)*(cloud-.6)*1.6; c*=1.-.45*d; c+=cFlash*vec3(.7,.8,1.1)*(.25+d*1.4)*smoothstep(.0,.2,y); } else c+=cFlash*vec3(.5);
 c+=cNight*vec3(.085,.06,.042)*exp(-y*6.5); return mix(fogC,c,smoothstep(-.01,.085,n.y)); }`;
/** Each photograph has its sun in the middle; this turns it to where that hour's sun stands. */
const AZ: Record<SkyId, number> = { afternoon: -34, sunset: -40, dusk: -42, night: 118, overcast: 118, mist: 92, morning: 84, day: 72 }, turn = (k: SkyId) => { const h = (AZ[k] * Math.PI) / 180; return Math.atan2(-Math.cos(h), Math.sin(h)) / (Math.PI * 2); };
export class Weather {
  now: Air = airAt(0); readonly sun = new T.Vector3(0, 1, 0); dome: T.Mesh; readonly fog = new T.FogExp2(0xffffff, 0.002); hemi = new T.HemisphereLight(0xffffff, 0x888888, 1); flashK = 0;
  private u: Record<string, { value: any }>; private map = new T.WebGLRenderTarget(256, 128, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: false }); private flat = new T.Scene(); private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); private pm: T.PMREMGenerator; private env?: T.WebGLRenderTarget; private envScene = new T.Scene(); private baked = -99; private drawn = -99; private flashAt = 0;
  private pics = {} as Record<SkyId, T.Texture>;
  /** Fetch every sky first, so nothing pops in later. */
  static async load(a: Assets) { const all = SKIES.map((k) => a.tex(`city/sky-${k}.webp`)); all.forEach((t) => { t.wrapT = T.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = T.LinearFilter; }); await Promise.all(all.map((t) => a.ready(t))); return all; }
  constructor(private r: T.WebGLRenderer, private scene: T.Scene, private light: SunLight, pics: T.Texture[]) { SKIES.forEach((k, i) => (this.pics[k] = pics[i]));
    const N = 256, d = new Uint8Array(N * N * 4), G = 64, H = Array.from({ length: G * G * 2 }, (_, i) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1), val = (x: number, y: number, f: number, o: number) => { x = (x / N) * f; y = (y / N) * f; const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (i: number, j: number) => H[(((j % f) * 61 + (i % f) * 17 + o * 331) % H.length + H.length) % H.length]; return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, k = (s: number) => val(x, y, 5, s) * 0.46 + val(x, y, 11, s + 1) * 0.28 + val(x, y, 23, s + 2) * 0.16 + val(x, y, 47, s + 3) * 0.1; d[o] = 255 * k(1); d[o + 1] = 255 * k(6); d[o + 3] = 255; }
    const nz = new T.DataTexture(d, N, N); nz.wrapS = nz.wrapT = T.RepeatWrapping; nz.magFilter = T.LinearFilter; nz.minFilter = T.LinearMipmapLinearFilter; nz.generateMipmaps = true; nz.needsUpdate = true;
    this.u = { gA: { value: new T.Vector3() }, gB: { value: new T.Vector3() }, pA: { value: pics[0] }, pB: { value: pics[0] }, mixK: { value: 0 }, rA: { value: 0 }, rB: { value: 0 }, sunD: { value: this.sun }, sunC: { value: new T.Vector3() }, fogC: { value: new T.Vector3() }, cloud: { value: 0 }, wind: { value: 0 }, sunK: { value: 1 }, nz: { value: nz }, cT: U.time, cFlash: CITY.cFlash, cNight: CITY.cNight };
    const mat = (vs: string, fs: string) => new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false, uniforms: this.u, vertexShader: vs, fragmentShader: `${SKY} varying vec3 d; void main(){ ${fs} }` });
    this.dome = new T.Mesh(new T.SphereGeometry(10, 32, 16), mat('varying vec3 d; void main(){ d=position; gl_Position=(projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.)).xyww; }', 'gl_FragColor=vec4(sky(normalize(d),1.),1.);')); this.dome.frustumCulled = false; this.dome.renderOrder = 6; this.dome.layers.enable(1); this.dome.name = 'sky'; scene.add(this.dome);
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat('varying vec3 d; void main(){ d=vec3(uv,0.); gl_Position=vec4(position.xy,0.,1.); }', 'float a=(d.x-.5)*6.2831853, e=d.y*1.5707963; vec3 n=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e)); gl_FragColor=vec4(min(sky(n,0.),vec3(9.)),1.);')); (quad.material as T.ShaderMaterial).side = T.DoubleSide; quad.frustumCulled = false; this.flat.add(quad);
    const far = new T.Mesh(this.dome.geometry, mat('varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', 'gl_FragColor=vec4(min(sky(normalize(d),0.),vec3(9.)),1.);')); this.envScene.add(far);
    this.map.texture.wrapS = T.RepeatWrapping; SKYU.map.value = this.map.texture; SKYU.rot.value = 0; SKYU.k.value = 1; WET.tRef.value = this.map.texture; this.pm = new T.PMREMGenerator(r); scene.fog = this.fog; this.hemi.layers.enable(1); scene.add(this.hemi); CITY.cPol.value.forEach((p) => p.set(0, -99, 0, 0));
  }
  get skyMap() { return this.map.texture; }
  /** `t` is the time in the weather loop. Returns true on the first frame of a lightning strike. */
  update(t: number, eye: T.Vector3, force = false): boolean {
    const a = (this.now = airAt(t)), u = this.u, v3 = (k: string, c: number[], s = 1) => (u[k].value as T.Vector3).set(c[0] * s, c[1] * s, c[2] * s); this.sun.set(...sunOf(a)); v3('gA', a.gain); v3('gB', a.gain); u.pA.value = this.pics[a.pic]; u.pB.value = this.pics[a.next]; u.mixK.value = a.blend; u.rA.value = turn(a.pic); u.rB.value = turn(a.next); CITY.cBounce.value.set(a.key[0], a.key[1] * 0.94, a.key[2] * 0.86).multiplyScalar(a.keyI * (0.25 + this.sun.y) * 0.034 * (1 - a.night * 0.7)); v3('sunC', a.key); const f = a.horizon.map((c, i) => c * 0.82 + a.zenith[i] * 0.18); v3('fogC', f); u.cloud.value = a.cloud; u.wind.value = a.wind; u.sunK.value = Math.min(1, a.keyI / 5) * (1 - a.rain) * (a.night > 0.5 ? 0.25 : 1); CITY.cNight.value = a.night; CITY.cRain.value = a.rain;
    const fl = flash(t, a.storm), hit = fl > 0.5 && t - this.flashAt > 1.5; if (hit) this.flashAt = t; this.flashK = fl; CITY.cFlash.value = fl; this.fog.color.setRGB(f[0] + fl * 0.35, f[1] + fl * 0.4, f[2] + fl * 0.6); this.fog.density = a.fogD;
    const l = this.light; l.color.setRGB(...a.key); l.intensity = a.keyI; l.position.copy(this.sun); l.shadow.radius = a.soft; this.hemi.color.setRGB(...a.sky); this.hemi.groundColor.setRGB(...a.ground); this.hemi.intensity = a.hemi;
    U.sunDir.value.copy(this.sun); U.sunColor.value.setRGB(...a.key).multiplyScalar(Math.min(1, a.keyI / 4)); U.wind.value = a.wind; U.cloud.value = 0.35 * (1 - a.night); WET.uWet.value = a.wet; WET.uPud.value = a.puddle; WET.uRain.value = a.rain; this.scene.environmentIntensity = a.env; CITY.cEnv.value = a.env; this.r.toneMappingExposure = a.exposure; this.dome.position.copy(eye);
    if (force || Math.abs(t - this.drawn) > 0.4) { this.drawn = t; const old = this.r.getRenderTarget(), k = CITY.cFlash.value; CITY.cFlash.value = 0; this.r.setRenderTarget(this.map); this.r.render(this.flat, this.cam); this.r.setRenderTarget(old); CITY.cFlash.value = k; }
    if (force || Math.abs(t - this.baked) > 9) { this.baked = t; const old = this.env, was = this.r.getRenderTarget(), k = CITY.cFlash.value; CITY.cFlash.value = 0; this.env = this.pm.fromScene(this.envScene, 0, 0.1, 100, { size: 64 } as any); this.scene.environment = this.env.texture; old?.dispose(); this.r.setRenderTarget(was); CITY.cFlash.value = k; } return hit;
  }
  dispose() { this.env?.dispose(); this.map.dispose(); this.pm.dispose(); (this.u.nz.value as T.Texture).dispose(); }
}
