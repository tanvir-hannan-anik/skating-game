import * as T from 'three';
import type { Quality } from './quality';
import { SKYU, SKY_GLSL } from './sky';
import { RIP } from './ripples';
import { LENGTH } from '../race/track';

/** Uniforms shared by every patched material. */
export const U = {
  time: { value: 0 },
  wind: { value: 1 },
  sunDir: { value: new T.Vector3(0, 0.4, -1).normalize() },
  sunColor: { value: new T.Color(1, 0.8, 0.55) },
  gust: { value: 1 },
  /** distance at which grass has shrunk to nothing */ lawn: { value: 85 },
  /** drifting cloud shadows over sunlit ground */ cloud: { value: 0 },
  mist: { value: new T.Vector4(0, 0, 0.02, 0) }, // strength, base height, falloff, unused
};
/** Everything a wet surface needs; one set shared by all of them. */
export const WET = { uWet: { value: 0 }, uPud: { value: 0 }, uRain: { value: 0 }, tPud: { value: null as T.Texture | null }, tRef: { value: null as T.Texture | null }, uRefM: { value: new T.Matrix4() }, uRefOn: { value: 0 }, uPudMode: { value: 0 }, uWetN: { value: new T.Vector3(0, 1, 0) } };

// Sun-tinted aerial perspective: distant geometry warms up when looking toward the sun.
T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogV;\n#endif';
T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogV = mvPosition.xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogV;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear; uniform float fogFar;
 #endif
#endif`;
export function setFogSun(dir: T.Vector3, sun: [number, number, number] = [1.45, 1.16, 0.86], mist: [number, number, number] = [0, 0, 0.05]) {
  const f = (n: number) => n.toFixed(5);
  T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 #ifdef FOG_EXP2
  float fogFactor = 1.0 - exp( - fogDensity * vFogDepth );
 #else
  float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
 #endif
 vec3 fogDir = normalize( ( vec4( vFogV, 0.0 ) * viewMatrix ).xyz );
 float mistK = 0.0;
 fogFactor = clamp( fogFactor + MISTA * ( 1.0 - exp( - vFogDepth * 0.006 ) ) * exp( - max( ( vec4( vFogV, 0.0 ) * viewMatrix ).y + cameraPosition.y - MISTY, 0.0 ) * MISTF ), 0.0, 1.0 );
 float fogSun = pow( max( dot( fogDir, vec3(${f(dir.x)},${f(dir.y)},${f(dir.z)}) ), 0.0 ), 5.0 );
 gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix( vec3(1.0), vec3(FSUN), fogSun ), fogFactor );
#endif`.replace('vec3(FSUN)', `vec3(${sun.map(f).join()})`).replace('MISTA', f(mist[0])).replace('MISTY', f(mist[1])).replace('MISTF', f(mist[2]));
}

export class Assets {
  private cache = new Map<string, T.Texture>();
  private loader: T.TextureLoader;
  constructor(public q: Quality, public manager: T.LoadingManager) { this.loader = new T.TextureLoader(manager); }

  tex(path: string, srgb = false, repeat = true): T.Texture {
    const k = path + srgb;
    let t = this.cache.get(k);
    if (!t) {
      let done!: () => void; const wait = new Promise<void>((k) => (done = k)); const url = `/assets/${path}`, got = (tx: T.Texture) => { this.shrink(tx, path.startsWith('char/') ? this.q.skin : undefined); done(); };
      t = this.loader.load(url, got, undefined, () => { // one dropped request must not leave a hole in the world for the whole session
        const own = t!, again = (n: number) => setTimeout(() => this.loader.load(url, (tx) => { own.image = tx.image; own.needsUpdate = true; got(own); }, undefined, () => (n ? again(n - 1) : done())), 700); again(2);
      }); this.waits.set(t, wait);
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      if (srgb) t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = this.q.aniso;
      this.cache.set(k, t);
    }
    return t;
  }
  /** Frees textures no material holds, such as the sky panorama. */ dispose() { for (const t of this.cache.values()) t.dispose(); this.cache.clear(); }
  private waits = new Map<T.Texture, Promise<void>>();
  ready(t: T.Texture) { return this.waits.get(t); }
  /** Resolves when every texture asked for so far is in memory, uploading each to the graphics chip as it arrives so none of it happens during play. */
  async settle(r: T.WebGLRenderer, progress?: (k: number) => void, limit = 25_000) {
    let n = 0; const all = [...this.waits], late = new Promise<void>((k) => setTimeout(k, limit));
    await Promise.race([late, Promise.all(all.map(async ([t, w]) => { await w; if (t.image) r.initTexture(t); progress?.(++n / all.length); }))]);
  }
  /** Smaller textures on small GPUs: half the size is a quarter of the memory. */
  private shrink(t: T.Texture, max?: number) {
    const img = t.image as HTMLImageElement;
    if (!img?.width || img.width < 1024 || img.width > 2048) return; const k = Math.min(this.q.texScale, max ? max / img.width : 1); if (k >= 1) return;
    const c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    t.image = c; t.needsUpdate = true;
  }
  /** PBR material from a Poly Haven set (diffuse + GL normal + packed AO/rough/metal). */
  pbr(name: string, o: T.MeshStandardMaterialParameters & { fx?: Fx } = {}) {
    const { fx, ...rest } = o;
    const arm = this.tex(`tex/${name}_arm.webp`);
    const m = new T.MeshStandardMaterial({
      map: this.tex(`tex/${name}_diff.webp`, true), normalMap: this.tex(`tex/${name}_nor_gl.webp`),
      roughnessMap: arm, aoMap: arm, metalness: 0, roughness: 1, vertexColors: true, ...rest,
    });
    return patch(m, fx ?? { macro: 0.35 });
  }
}

export interface Fx {
  /** strength of large-scale colour/roughness variation, hides tiling */ macro?: number; macroScale?: number;
  /** fraction of paint worn away */ worn?: number;
  /** vertex sway amount in metres */ wind?: number;
  /** backlit foliage glow */ glow?: number;
  /** grime gradient: darkens near world height y=grime[0] over grime[1] metres */ grime?: [number, number];
  /** short grass: roots stay put, tips whip in the wind */ blade?: boolean;
  /** rain-darkened, puddled and mirror-reflective: 'road' reads the puddle map, 'flat' uses world noise */ wet?: 'road' | 'flat' | 'damp';
  /** broad darker tyre lanes / polish for asphalt, uses uv.x in metres */ lanes?: boolean;
}
const NOISE = `
float fxH(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float fxN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(fxH(i),fxH(i+vec2(1,0)),f.x),mix(fxH(i+vec2(0,1)),fxH(i+vec2(1,1)),f.x),f.y); }
float fxF(vec2 p){ return fxN(p)*.5+fxN(p*2.13+7.)*.3+fxN(p*4.7+3.)*.2; }`;

export function patch<M extends T.MeshStandardMaterial | T.MeshLambertMaterial>(m: M, fx: Fx): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.uniforms.uTime = U.time; s.uniforms.uSunDir = U.sunDir; s.uniforms.uSunCol = U.sunColor; s.uniforms.uWind = U.wind; s.uniforms.uLawn = U.lawn;
    s.uniforms.fxA = { value: new T.Vector4(fx.macro ?? 0, fx.macroScale ?? 0.11, 1 - (fx.worn ?? 0), fx.glow ?? 0) }; s.uniforms.fxB = { value: new T.Vector2(...(fx.grime ?? [0, 1])) }; s.uniforms.fxW = { value: fx.wind ?? 0 };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime; uniform float uWind; uniform float fxW; uniform float uLawn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${fx.wind ? `{ vec3 o=vec3(0.);
          #ifdef USE_INSTANCING
          o=instanceMatrix[3].xyz;
          #endif
          float a=smoothstep(1.5,9.,position.y); float ph=o.x*.13+o.z*.11;
          float g=sin(uTime*.9+ph)+.5*sin(uTime*2.1+ph*2.);
          transformed.x+=(g*.35*a+sin(uTime*3.3+position.x*1.7+position.y*2.3+ph)*.22)*fxW*uWind;
          transformed.z+=(cos(uTime*.8+ph)*.25*a+cos(uTime*3.9+position.z*2.1+position.y*1.1+ph)*.2)*fxW*uWind;
          transformed.y+=sin(uTime*4.1+position.x*2.7+position.z*1.9+ph)*.1*fxW*uWind; }` : ''}
        ${fx.blade ? `{ vec3 o=vec3(0.);
 #ifdef USE_INSTANCING
 o=instanceMatrix[3].xyz;
 #endif
 float h=position.y<.62?position.y*position.y:.384+(position.y-.62)*.26; float wv=sin(uTime*2.1+o.x*.21+o.z*.27)*.5+.5; wv=wv*wv; float fl=sin(uTime*7.3+o.x*3.1+o.z*2.3+position.x*9.); transformed.x+=(wv*1.25+fl*.16)*h*1.5; transformed.z+=(wv*.6+cos(uTime*6.1+o.z*2.9)*.14)*h*1.5; transformed.y-=wv*h*.45; transformed*=1.-smoothstep(uLawn*.5,uLawn*.92,distance(o,cameraPosition)); }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wp=instanceMatrix*wp;
          #endif
          vWP=(modelMatrix*wp).xyz; }`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uTime; uniform vec4 fxA; uniform vec2 fxB;\n${NOISE}`);
    let col = '', rough = '', emi = '', nor = '', out = '';
    if (fx.macro) {
      col += `{ vec2 q=vWP.xz+vWP.y*vec2(.7,1.3); float n=fxF(q*fxA.y)*.65+fxF(q*fxA.y*5.3+9.)*.35; diffuseColor.rgb*=1.+(n-.5)*2.*fxA.x; }`;
      rough += `{ vec2 q=vWP.xz+vWP.y*vec2(.7,1.3); roughnessFactor=clamp(roughnessFactor*(1.+(fxF(q*fxA.y*2.7+31.)-.5)*(fxA.x*1.2)),.04,1.); }`;
    }
    if (fx.grime) col += `{ float d=1.-smoothstep(0.,fxB.y,vWP.y-fxB.x+fxF(vWP.xz*1.7)*.5); diffuseColor.rgb*=1.-.42*d; }`;
    if (fx.lanes) {
      col += `{ float l=abs(vMapUv.x*4.); float tr=0.; for(int i=0;i<4;i++){ float c=i==0?1.05:i==1?2.75:i==2?4.6:6.2; float e=(l-c)/.38; tr+=exp(-e*e); } float n=fxF(vWP.xz*.4); diffuseColor.rgb*=1.-.2*tr*(.5+n)+.12*(n-.5); }`;
      rough += `roughnessFactor*=.86+.2*fxF(vWP.xz*.23);`;
    }
    if (fx.wet) {
      Object.assign(s.uniforms, WET, RIP, { skyMap: SKYU.map, skyRot: SKYU.rot, skyK: SKYU.k });
      f = f.replace('void main() {', `uniform float uWet,uPud,uRain,uRefOn; uniform sampler2D tPud,tRef,tRip,tWav; uniform mat4 uRefM; uniform vec3 uWetN; uniform vec4 uRipO; float gPud,gDamp,gDeep; vec2 gRip; ${SKY_GLSL}\nvoid main() {`);
      // where water stands: an antialiased shoreline, a depth estimate and a damp margin around it
      col += fx.wet === 'road' ? `{ vec2 st=vMapUv*4.; float pm=texture2D(tPud,vec2((st.y+60.)/${(LENGTH + 60).toFixed(1)},(st.x+8.)/16.)).r; pm+=(fxF(vWP.xz*1.3)-.5)*.2*step(.05,pm); float aa=clamp(fwidth(pm),.012,.09); gPud=smoothstep(.53-aa,.53+aa,pm)*min(uPud,1.); gDeep=smoothstep(.5,.78,pm)*gPud; gDamp=max(uWet,smoothstep(.3,.52,pm)*min(uPud,1.)); }`
        : fx.wet === 'flat' ? `{ float pm=fxF(vWP.xz*.11+3.)*.62+fxF(vWP.xz*.45)*.38; float fl=smoothstep(.985,.999,normalize(cross(dFdx(vWP),dFdy(vWP))).y); float aa=clamp(fwidth(pm),.006,.05); gPud=smoothstep(.58-aa,.58+aa,pm)*min(uPud,1.)*fl*step(abs(vWP.y),.02); gDeep=smoothstep(.57,.72,pm)*gPud; gDamp=max(uWet,smoothstep(.4,.57,pm)*min(uPud,1.)*fl); }` : `gPud=0.; gDeep=0.; gDamp=uWet;`;
      col += `gRip=vec2(0.); if(gPud>.01){ vec2 w1=texture2D(tWav,vWP.xz*.19+uTime*vec2(.017,.011)).rg+texture2D(tWav,vWP.zx*.47-uTime*vec2(.021,.029)).rg-1.; gRip=w1*(.05+.1*uRain); vec2 ru=(vWP.xz-uRipO.xy)*uRipO.z+.5; vec2 ed=min(ru,1.-ru); if(uRipO.w>.5&&min(ed.x,ed.y)>0.){ float e=.0045; gRip+=vec2(texture2D(tRip,ru-vec2(e,0.)).r-texture2D(tRip,ru+vec2(e,0.)).r,texture2D(tRip,ru-vec2(0.,e)).r-texture2D(tRip,ru+vec2(0.,e)).r)*.8; } }
        diffuseColor.rgb*=mix(1.,.56,gDamp); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.42,.5,.52),gPud*(.45+.55*gDeep));`;
      rough += `roughnessFactor=mix(roughnessFactor,.34,gDamp*.85); roughnessFactor=mix(roughnessFactor,.05,gPud);`;
      nor += `{ vec3 fl=normalize((viewMatrix*vec4(normalize(uWetN+vec3(gRip.x,0.,gRip.y)*.55),0.)).xyz); normal=normalize(mix(normal,fl,gPud*.98)); }`;
      out += `{ vec3 V=normalize(cameraPosition-vWP); float dist=length(cameraPosition-vWP); vec3 N=normalize(uWetN+vec3(gRip.x,0.,gRip.y)*.55); float cs=max(dot(V,N),0.); float fr=mix(.5,1.,pow(1.-cs,2.2))*mix(.72,1.,gDeep); vec3 rd=reflect(-V,N); rd.y=max(rd.y,.008); vec3 sk=skyAt(rd,gPud>.5?0.:4.); vec3 rf=sk;
        if(uRefOn>.5){ vec2 dst=gRip*(.075/(1.+dist*.035)); vec4 rc=uRefM*vec4(vWP,1.); vec2 ru=rc.xy/rc.w+vec2(dst.x,dst.y); vec2 ed=min(ru,1.-ru); float ok=smoothstep(0.,.03,min(ed.x,ed.y))*(1.-smoothstep(70.,150.,dist)*.85);
          if(gPud>.01){ rf=mix(sk,textureLod(tRef,ru,(1.-gPud)*3.).rgb,ok); } else if(gDamp>.05){ vec3 st=textureLod(tRef,ru,3.).rgb+textureLod(tRef,ru-vec2(0.,.035),3.4).rgb+textureLod(tRef,ru+vec2(0.,.035),3.4).rgb+textureLod(tRef,ru-vec2(0.,.08),4.).rgb; rf=mix(sk,st*.25,ok); } }
        rf*=mix(vec3(1.),vec3(.93,.98,1.),gPud); float gl=pow(max(dot(rd,uSunDir),0.),900.)*gPud*(1.-uRain); float k=gPud*fr*.96+(1.-gPud)*gDamp*pow(1.-cs,3.)*.72;
        outgoingLight=mix(outgoingLight,rf,clamp(k,0.,1.))+uSunCol*gl*5.; float lip=gPud*(1.-gPud)*4.; outgoingLight*=1.-lip*.22; }`;
    }
    // Bumps smaller than a pixel turn into roughness; otherwise far-off surfaces sparkle as the camera moves.
    if ((m as T.MeshStandardMaterial).isMeshStandardMaterial && (m as T.MeshStandardMaterial).normalMap) nor = `{ vec3 dn=fwidth(normal); roughnessFactor=sqrt(min(1.,roughnessFactor*roughnessFactor+min(dot(dn,dn)*.6,.4))); }` + nor;
    if (fx.worn) col += `{ float n=fxF(vWP.xz*2.3)*.55+fxN(vWP.xz*19.)*.45; if(n>fxA.z) discard; diffuseColor.rgb*=.72+.5*fxN(vWP.xz*7.); }`;
    if (fx.glow) emi += `{ vec3 vd=normalize(vWP-cameraPosition); float b=pow(max(dot(vd,uSunDir),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*fxA.w*(.22+b*1.5); }`;
    if (fx.glow) { // foliage: keep crown normals on both faces, and keep alpha coverage when mip-mapped
      f = f.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
      col += `{ vec2 ts=vMapUv*512.; float ml=max(0.,.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts)))+1e-6)); diffuseColor.a*=1.+ml*.32; }`;
    }
    s.uniforms.uCloud = U.cloud; f = f.replace('void main() {', 'uniform float uCloud;\nvoid main() {').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n if(uCloud>0.){ float cl=1.-uCloud*smoothstep(.46,.66,fxF(vWP.xz*.0075+uTime*vec2(.011,.006))); reflectedLight.directDiffuse*=cl; reflectedLight.directSpecular*=cl; }`);
    f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${col}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${nor}`).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emi}`);
    s.fragmentShader = f;
  };
  const key = 'fx:' + Object.entries(fx).filter(([, v]) => v).map(([k, v]) => (k === 'wet' ? k + v : k)).filter((k) => k !== 'macroScale').sort().join();
  m.customProgramCacheKey = () => key;
  return m;
}

export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
