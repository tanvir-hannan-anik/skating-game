import * as T from 'three';
import { U, WET } from '../core/assets';
import { SKYU } from '../core/sky';
import type { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { airAt, flash, sunOf, type Air } from './cycle';
import { P } from './grid';
/** Light that belongs to the city itself: lamps, shop glow, lightning and police beacons, evaluated in every surface's shader from the street grid. No real lights, so a street with a hundred lamps costs the same as one with none. */
/** Random greys, 64 cells square: smooth noise for one texture read instead of four hashes. */
const grain = (() => { const n = 64, d = new Uint8Array(n * n); let q = 77; for (let i = 0; i < d.length; i++) d[i] = ((q = (q * 16807) % 2147483647) / 2147483647) * 255; const t = new T.DataTexture(d, n, n, T.RedFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; })();
export const CITY = { cGrain: { value: grain }, cNight: { value: 0 }, cFlash: { value: 0 }, cPol: { value: [new T.Vector4(0, -99, 0, 0), new T.Vector4(0, -99, 0, 0)] }, cT: U.time, cRain: { value: 0 } };
export const LAMP_GLSL = `uniform sampler2D cGrain; uniform float cNight,cFlash,cT,cRain; uniform vec4 cPol[2]; varying vec3 vCW;
float cH(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float cN(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(cGrain,(i+f+.5)/64.,0.).r; }
vec3 neon(float h){ return h<.2?vec3(1.,.16,.42):h<.4?vec3(.1,.75,1.):h<.55?vec3(1.,.5,.14):h<.72?vec3(.66,.24,1.):h<.86?vec3(.1,1.,.72):vec3(1.,.78,.4); }
vec3 lampAt(vec3 p,vec3 n,vec2 q,vec3 c){ vec3 d=vec3(q.x,7.5,q.y)-p; float r2=dot(d,d),il=inversesqrt(r2); return c*(max(dot(n,d)*il,0.)*.85+.15)*smoothstep(.12,.8,d.y*il)*(135./(r2+16.)); }
vec3 cityLight(vec3 p,vec3 n){ vec3 c=vec3(0.);
 if(cNight>.02){ float lx=floor(p.x/${P}.+.5)*${P}., lz=floor(p.z/${P}.+.5)*${P}., sx=(floor(p.x/28.)+.5)*28., sz=(floor(p.z/28.)+.5)*28.; vec3 ca=cH(vec2(lx,3.))<.6?vec3(1.,.66,.34):vec3(.72,.86,1.), cb=cH(vec2(lz,7.))<.5?vec3(1.,.7,.4):vec3(.95,.74,1.);
  c=lampAt(p,n,vec2(lx-6.3,sz),ca)+lampAt(p,n,vec2(lx+6.3,sz),ca)+lampAt(p,n,vec2(sx,lz-6.3),cb)+lampAt(p,n,vec2(sx,lz+6.3),cb);
  float dx=abs(abs(p.x-lx)-11.5), dz=abs(abs(p.z-lz)-11.5), hy=exp(-max(p.y,0.)*.2); vec2 sa=vec2(lx+sign(p.x-lx),floor(p.z/13.)), sb=vec2(lz+sign(p.z-lz),floor(p.x/13.));
  float fa=fract(p.z/13.), fb=fract(p.x/13.); c+=(neon(cH(sa))*exp(-dx*.36)*sin(fa*3.14)*.95+neon(cH(sb+31.))*exp(-dz*.36)*sin(fb*3.14)*.95)*hy; c*=cNight; }
 for(int i=0;i<2;i++){ vec3 d=cPol[i].xyz-p; float r2=dot(d,d); if(r2<1600.){ float s=sin(cT*15.+float(i)*2.); c+=(s>0.?vec3(1.,.05,.08):vec3(.08,.2,1.))*(max(dot(n,d)*inversesqrt(r2),0.)*.8+.2)*cPol[i].w*(70./(r2+16.)); } }
 return c+cFlash*vec3(1.6,1.9,2.6)*(.45+.55*n.y); }`;
/** Adds the city's own light to any lit material. `pre` runs right after the base colour, `post` after everything else. */
export function lit<M extends T.Material>(m: M, name: string, o: { pre?: string; rough?: string; nor?: string; emi?: string; post?: string; head?: string; vhead?: string; vert?: string; uniforms?: Record<string, { value: any }> } = {}): M {
  const prev = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, CITY, o.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vCW; ${o.vhead ?? ''}`).replace('#include <project_vertex>', `#include <project_vertex>\n { vec4 cw=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      cw=instanceMatrix*cw;
      #endif
      vCW=(modelMatrix*cw).xyz; ${o.vert ?? ''} }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LAMP_GLSL}\n${o.head ?? ''}`).replace('#include <color_fragment>', `#include <color_fragment>\n${o.pre ?? ''}`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.rough ?? ''}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.nor ?? ''}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emi ?? ''}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse+=diffuseColor.rgb*cityLight(vCW,inverseTransformDirection(normal,viewMatrix))*.62;').replace('#include <opaque_fragment>', `${o.post ?? ''}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `city:${name}:${was}`; return m;
}
const SKY = `uniform vec3 zen,hor,sunD,sunC,fogC; uniform float cloud,stars,cT,cFlash,wind,cNight,sunK; uniform sampler2D nz;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 sky(vec3 n,float fine){ float y=max(n.y,0.); vec3 c=mix(hor,zen,pow(y,.46)); float s=max(dot(n,sunD),0.); c+=sunC*sunK*(pow(s,6.)*.13+pow(s,40.)*.3);
 float disc=smoothstep(.99925,.9996,s); c+=mix(sunC*14.,vec3(1.5,1.7,2.1),step(.5,cNight))*disc*sunK*fine; 
 if(stars>.02&&y>.05){ vec2 g=vec2(atan(n.z,n.x)*46.,n.y*70.), i=floor(g); float r=h1(i); vec2 f=fract(g)-.5; c+=stars*step(.93,r)*smoothstep(.16,.0,length(f-(vec2(h1(i+3.),h1(i+7.))-.5)*.6))*(.5+.5*sin(cT*(1.+r*3.)+r*90.))*vec3(.8,.9,1.2)*smoothstep(.05,.4,y)*fine; }
 vec2 q=n.xz/(y+.16)*.085+vec2(cT*.0011,cT*.0004)*(.6+wind); float a=texture2D(nz,q).r*.55+texture2D(nz,q*2.3+.3).g*.28+texture2D(nz,q*5.1-.2).r*.17; float d=smoothstep(.72-cloud*.5,.98-cloud*.42,a+.08);
 float thick=smoothstep(.45,.95,a); vec3 under=mix(hor,zen,.35)*(1.-.45*thick)+sunC*sunK*(.16+.5*pow(s,3.))*(1.-thick*.6); under=mix(under,vec3(.1,.065,.14)+hor*.6,cNight*.75); c=mix(c,under,d*smoothstep(.0,.16,n.y)*.92); c+=cFlash*vec3(.8,.95,1.4)*(.35+d);
 return mix(fogC,c,smoothstep(-.015,.11,n.y)); }`;
export class Weather {
  now: Air = airAt(0); readonly sun = new T.Vector3(0, 1, 0); dome: T.Mesh; readonly fog = new T.FogExp2(0xffffff, 0.002); hemi = new T.HemisphereLight(0xffffff, 0x888888, 1); flashK = 0;
  private u: Record<string, { value: any }>; private map = new T.WebGLRenderTarget(256, 128, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: false }); private flat = new T.Scene(); private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); private pm: T.PMREMGenerator; private env?: T.WebGLRenderTarget; private envScene = new T.Scene(); private baked = -99; private drawn = -99; private flashAt = 0;
  constructor(private r: T.WebGLRenderer, private scene: T.Scene, private light: SunLight) {
    const N = 256, d = new Uint8Array(N * N * 4), G = 64, H = Array.from({ length: G * G * 2 }, (_, i) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1), val = (x: number, y: number, f: number, o: number) => { x = (x / N) * f; y = (y / N) * f; const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (i: number, j: number) => H[(((j % f) * 61 + (i % f) * 17 + o * 331) % H.length + H.length) % H.length]; return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, k = (s: number) => val(x, y, 5, s) * 0.46 + val(x, y, 11, s + 1) * 0.28 + val(x, y, 23, s + 2) * 0.16 + val(x, y, 47, s + 3) * 0.1; d[o] = 255 * k(1); d[o + 1] = 255 * k(6); d[o + 3] = 255; }
    const nz = new T.DataTexture(d, N, N); nz.wrapS = nz.wrapT = T.RepeatWrapping; nz.magFilter = T.LinearFilter; nz.minFilter = T.LinearMipmapLinearFilter; nz.generateMipmaps = true; nz.needsUpdate = true;
    this.u = { zen: { value: new T.Vector3() }, hor: { value: new T.Vector3() }, sunD: { value: this.sun }, sunC: { value: new T.Vector3() }, fogC: { value: new T.Vector3() }, cloud: { value: 0 }, stars: { value: 0 }, wind: { value: 0 }, sunK: { value: 1 }, nz: { value: nz }, cT: U.time, cFlash: CITY.cFlash, cNight: CITY.cNight };
    const mat = (vs: string, fs: string) => new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false, uniforms: this.u, vertexShader: vs, fragmentShader: `${SKY} varying vec3 d; void main(){ ${fs} }` });
    this.dome = new T.Mesh(new T.SphereGeometry(10, 32, 16), mat('varying vec3 d; void main(){ d=position; gl_Position=(projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.)).xyww; }', 'gl_FragColor=vec4(sky(normalize(d),1.),1.);')); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.layers.enable(1); this.dome.name = 'sky'; scene.add(this.dome);
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat('varying vec3 d; void main(){ d=vec3(uv,0.); gl_Position=vec4(position.xy,0.,1.); }', 'float a=(d.x-.5)*6.2831853, e=d.y*1.5707963; vec3 n=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e)); gl_FragColor=vec4(min(sky(n,0.),vec3(9.)),1.);')); (quad.material as T.ShaderMaterial).side = T.DoubleSide; quad.frustumCulled = false; this.flat.add(quad);
    const far = new T.Mesh(this.dome.geometry, mat('varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', 'gl_FragColor=vec4(min(sky(normalize(d),0.),vec3(9.)),1.);')); this.envScene.add(far);
    this.map.texture.wrapS = T.RepeatWrapping; SKYU.map.value = this.map.texture; SKYU.rot.value = 0; SKYU.k.value = 1; WET.tRef.value = this.map.texture; this.pm = new T.PMREMGenerator(r); scene.fog = this.fog; this.hemi.layers.enable(1); scene.add(this.hemi); CITY.cPol.value.forEach((p) => p.set(0, -99, 0, 0));
  }
  get skyMap() { return this.map.texture; }
  /** `t` is the time in the weather loop. Returns true on the first frame of a lightning strike. */
  update(t: number, eye: T.Vector3, force = false): boolean {
    const a = (this.now = airAt(t)), u = this.u, v3 = (k: string, c: number[], s = 1) => (u[k].value as T.Vector3).set(c[0] * s, c[1] * s, c[2] * s); this.sun.set(...sunOf(a)); v3('zen', a.zenith); v3('hor', a.horizon); v3('sunC', a.key); const f = a.horizon.map((c, i) => c * 0.82 + a.zenith[i] * 0.18); v3('fogC', f); u.cloud.value = a.cloud; u.stars.value = a.stars; u.wind.value = a.wind; u.sunK.value = Math.min(1.2, a.keyI / 4) * (1 - a.rain); CITY.cNight.value = a.night; CITY.cRain.value = a.rain;
    const fl = flash(t, a.storm), hit = fl > 0.5 && t - this.flashAt > 1.5; if (hit) this.flashAt = t; this.flashK = fl; CITY.cFlash.value = fl; this.fog.color.setRGB(f[0] + fl * 0.35, f[1] + fl * 0.4, f[2] + fl * 0.6); this.fog.density = a.fogD;
    const l = this.light; l.color.setRGB(...a.key); l.intensity = a.keyI; l.position.copy(this.sun); l.shadow.radius = a.soft; this.hemi.color.setRGB(...a.sky); this.hemi.groundColor.setRGB(...a.ground); this.hemi.intensity = a.hemi * (1 - 0.35 * a.night);
    U.sunDir.value.copy(this.sun); U.sunColor.value.setRGB(...a.key).multiplyScalar(Math.min(1, a.keyI / 4)); U.wind.value = a.wind; U.cloud.value = 0.35 * (1 - a.night); WET.uWet.value = a.wet; WET.uPud.value = a.puddle; WET.uRain.value = a.rain; this.scene.environmentIntensity = a.env; this.r.toneMappingExposure = a.exposure; this.dome.position.copy(eye);
    if (force || Math.abs(t - this.drawn) > 0.4) { this.drawn = t; const old = this.r.getRenderTarget(), k = CITY.cFlash.value; CITY.cFlash.value = 0; this.r.setRenderTarget(this.map); this.r.render(this.flat, this.cam); this.r.setRenderTarget(old); CITY.cFlash.value = k; }
    if (force || Math.abs(t - this.baked) > 9) { this.baked = t; const old = this.env, was = this.r.getRenderTarget(), k = CITY.cFlash.value; CITY.cFlash.value = 0; this.env = this.pm.fromScene(this.envScene, 0, 0.1, 100, { size: 64 } as any); this.scene.environment = this.env.texture; old?.dispose(); this.r.setRenderTarget(was); CITY.cFlash.value = k; } return hit;
  }
  dispose() { this.env?.dispose(); this.map.dispose(); this.pm.dispose(); (this.u.nz.value as T.Texture).dispose(); }
}
