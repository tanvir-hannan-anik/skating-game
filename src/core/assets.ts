import * as T from 'three';
import type { Quality } from './quality';
import { SKYU, SKY_GLSL } from './sky';

/** Uniforms shared by every patched material. */
export const U = {
  time: { value: 0 },
  wind: { value: 1 },
  sunDir: { value: new T.Vector3(0, 0.4, -1).normalize() },
  sunColor: { value: new T.Color(1, 0.8, 0.55) },
  gust: { value: 1 },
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
      let done!: () => void; const wait = new Promise<void>((k) => (done = k)); t = this.loader.load(`/assets/${path}`, (tx) => { this.shrink(tx); done(); }, undefined, done); this.waits.set(t, wait);
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      if (srgb) t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = this.q.aniso;
      this.cache.set(k, t);
    }
    return t;
  }
  private waits = new Map<T.Texture, Promise<void>>();
  ready(t: T.Texture) { return this.waits.get(t); }
  /** Halve texture resolution on small GPUs (a quarter of the memory). */
  private shrink(t: T.Texture) {
    const img = t.image as HTMLImageElement;
    if (this.q.texScale >= 1 || !img?.width || img.width < 1024 || img.width > 2048) return;
    const c = document.createElement('canvas');
    c.width = img.width * this.q.texScale; c.height = img.height * this.q.texScale;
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
    s.uniforms.uTime = U.time; s.uniforms.uSunDir = U.sunDir; s.uniforms.uSunCol = U.sunColor; s.uniforms.uWind = U.wind;
    s.uniforms.fxA = { value: new T.Vector4(fx.macro ?? 0, fx.macroScale ?? 0.11, 1 - (fx.worn ?? 0), fx.glow ?? 0) }; s.uniforms.fxB = { value: new T.Vector2(...(fx.grime ?? [0, 1])) }; s.uniforms.fxW = { value: fx.wind ?? 0 };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime; uniform float uWind; uniform float fxW;')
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
 float h=position.y*position.y; float wv=sin(uTime*2.1+o.x*.21+o.z*.27)*.5+.5; wv=wv*wv; float fl=sin(uTime*7.3+o.x*3.1+o.z*2.3+position.x*9.); transformed.x+=(wv*1.25+fl*.16)*h*1.5; transformed.z+=(wv*.6+cos(uTime*6.1+o.z*2.9)*.14)*h*1.5; transformed.y-=wv*h*.45; }` : ''}`)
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
      col += `{ float l=abs(vMapUv.x*4.); float tr=0.; for(int i=0;i<4;i++){ float c=i==0?1.05:i==1?2.75:i==2?4.6:6.2; tr+=exp(-pow((l-c)/.38,2.)); } float n=fxF(vWP.xz*.4); diffuseColor.rgb*=1.-.2*tr*(.5+n)+.12*(n-.5); }`;
      rough += `roughnessFactor*=.86+.2*fxF(vWP.xz*.23);`;
    }
    if (fx.wet) {
      Object.assign(s.uniforms, WET, { skyMap: SKYU.map, skyRot: SKYU.rot, skyK: SKYU.k });
      f = f.replace('void main() {', `uniform float uWet,uPud,uRain,uRefOn; uniform sampler2D tPud,tRef; uniform mat4 uRefM; uniform vec3 uWetN; float gPud,gDamp; vec2 gRip; ${SKY_GLSL}
        vec2 rip(vec2 p,float t){ vec2 g=vec2(0.); for(int k=0;k<2;k++){ vec2 q=p*(k==0?1.35:2.3)+float(k)*7.3; vec2 c=floor(q); float h=fxH(c+float(k)*3.7); float ph=fract(t*(.9+h*.5)+h*7.); vec2 o=q-c-.5-(vec2(fxH(c+1.3),fxH(c+4.1))-.5)*.5; float d=length(o); float w=sin((d-ph*.5)*52.)*smoothstep(.07,0.,abs(d-ph*.5))*(1.-ph); g+=o/(d+.001)*w; } return g; }\nvoid main() {`);
      col += fx.wet === 'road' ? `{ vec2 st=vMapUv*4.; float pm=texture2D(tPud,vec2((st.y+60.)/2220.,(st.x+8.)/16.)).r; pm+=(fxF(vWP.xz*1.3)-.5)*.2*step(.05,pm); gPud=smoothstep(.5,.56,pm)*min(uPud,1.); gDamp=max(uWet,smoothstep(.3,.52,pm)*min(uPud,1.)); }`
        : fx.wet === 'flat' ? `{ float pm=fxF(vWP.xz*.11+3.)*.62+fxF(vWP.xz*.45)*.38; float fl=smoothstep(.985,.999,normalize(cross(dFdx(vWP),dFdy(vWP))).y); gPud=smoothstep(.56,.6,pm)*min(uPud,1.)*fl*step(abs(vWP.y),.02); gDamp=max(uWet,smoothstep(.4,.57,pm)*min(uPud,1.)*fl); }` : `gPud=0.; gDamp=uWet;`;
      col += `gRip=uRain>.01?rip(vWP.xz,uTime)*uRain:vec2(0.); gRip+=vec2(fxN(vWP.xz*2.1+uTime*.6)-.5,fxN(vWP.zx*2.3-uTime*.5)-.5)*.1; diffuseColor.rgb*=mix(1.,.5,gDamp); diffuseColor.rgb*=mix(1.,.55,gPud);`;
      rough += `roughnessFactor=mix(roughnessFactor,.34,gDamp*.85); roughnessFactor=mix(roughnessFactor,.06,gPud);`;
      nor += `{ vec3 fl=normalize((viewMatrix*vec4(normalize(uWetN+vec3(gRip.x,0.,gRip.y)*.16),0.)).xyz); normal=normalize(mix(normal,fl,gPud*.97)); }`;
      out += `{ vec3 V=normalize(cameraPosition-vWP); float cs=max(dot(V,uWetN),0.); float fr=mix(.42,1.,pow(1.-cs,2.4)); vec2 dst=gRip*(.02+.03*gPud); vec3 rf; vec3 rd=reflect(-V,normalize(uWetN+vec3(dst.x,0.,dst.y)*2.)); rd.y=max(rd.y,.01);
        if(uRefOn>.5){ vec4 rc=uRefM*vec4(vWP,1.); vec2 ru=rc.xy/rc.w+dst; float lb=(1.-gPud)*3.2; rf=textureLod(tRef,clamp(ru,.002,.998),lb).rgb; if(gPud<.5) rf=rf*.6+textureLod(tRef,clamp(ru-vec2(0.,.03),.002,.998),4.).rgb*.4; } else rf=skyAt(rd,gPud>.5?1.:4.)*.8;
        float k=gPud*fr*.94+(1.-gPud)*gDamp*pow(1.-cs,3.)*.62; outgoingLight=mix(outgoingLight,rf,clamp(k,0.,1.)); }`;
    }
    if (fx.worn) col += `{ float n=fxF(vWP.xz*2.3)*.55+fxN(vWP.xz*19.)*.45; if(n>fxA.z) discard; diffuseColor.rgb*=.72+.5*fxN(vWP.xz*7.); }`;
    if (fx.glow) emi += `{ vec3 vd=normalize(vWP-cameraPosition); float b=pow(max(dot(vd,uSunDir),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*fxA.w*(.22+b*1.5); }`;
    if (fx.glow) { // foliage: keep crown normals on both faces, and keep alpha coverage when mip-mapped
      f = f.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
      col += `{ vec2 ts=vMapUv*512.; float ml=max(0.,.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts)))+1e-6)); diffuseColor.a*=1.+ml*.32; }`;
    }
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
