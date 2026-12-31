import * as T from 'three';
import { BUMP_GLSL } from '../city/surface';
import type { Assets } from './assets';
import { U, WET } from './assets';
import { LOOK, LOOK_GLSL } from './display';
import { TOON, brushTex } from './toon';
/** Natural surfaces of the winding roads. Scanned detail (bark, mud, stone, planks, snow) is laid over each road's own colours, bends the light, and gathers moss, snow or petals on whatever faces up. Colours still go through the look table, so a road keeps its palette on every device. */
const FILES = ['japanese_camphor_bark', 'weathered_brown_planks', 'japanese_stone_wall', 'mossy_rock', 'white_plaster_rough_01', 'thatch_roof_angled', 'brown_mud_03', 'forest_leaves_03', 'leafy_grass', 'snow_02', 'asphalt_04', 'rock_wall_08', 'stone_pavers', 'rough_wood', 'forest_ground_04', 'muddy_tracks'];
/** Order as in tools/lands-textures.py. */
export const L = { bark: 0, planks: 1, blocks: 2, rock: 3, plaster: 4, thatch: 5, mud: 6, litter: 7, grass: 8, snow: 9, asphalt: 10, rubble: 11, slabs: 12, wood: 13, gravel: 14, clay: 15 } as const;
const V3 = (h: string) => { const c = new T.Color(h); return new T.Vector3(c.r, c.g, c.b); };
export const RICH = { tScan: { value: null as T.DataArrayTexture | null }, tScanN: { value: null as T.DataArrayTexture | null }, /** what settles on top: colour, amount, layer */ uCover: { value: new T.Vector4(1, 1, 1, 0) }, uCoverL: { value: 9 }, uSoil: { value: new T.Vector3() }, uPatch: { value: new T.Vector3() }, /** layers of the verge, the open ground, its patches, and steep places */ uGround: { value: new T.Vector4() }, uSky: { value: new T.Vector3(0.5, 0.6, 0.8) }, uBounce: { value: new T.Vector3(0.4, 0.4, 0.3) }, uGlowR: { value: 0 } };
const pic = (u: string) => new Promise<HTMLImageElement>((k, no) => { const i = new Image(), go = (n: number) => { i.onerror = () => (n ? setTimeout(() => go(n - 1), 600) : no(new Error(u))); i.src = u; }; i.onload = () => k(i); go(2); });
let ready: Promise<void> | undefined;
/** Loads the scans once and keeps them; `small` halves them for weak graphics chips. */
export function loadScans(a: Assets) {
  const s = a.q.tier === 'lite' ? 256 : 512; thrifty = a.q.tier === 'lite' || a.q.tier === 'standard'; if (ready && RICH.tScan.value?.image.width === s) return ready; const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d', { willReadFrequently: true })!;
  const mk = async (k: string) => { const all = await Promise.all(FILES.map((f) => pic(`/assets/lands/${f}_${k}.webp`))), d = new Uint8Array(s * s * 4 * FILES.length); all.forEach((im, i) => { x.drawImage(im, 0, 0, s, s); d.set(x.getImageData(0, 0, s, s).data, i * s * s * 4); }); const t = new T.DataArrayTexture(d, s, s, FILES.length); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, a.q.aniso); t.needsUpdate = true; return t; };
  ready = (async () => { const [p, q] = await Promise.all([mk('c'), mk('n')]); RICH.tScan.value?.dispose(); RICH.tScanN.value?.dispose(); RICH.tScan.value = p; RICH.tScanN.value = q; })(); ready.catch(() => { ready = undefined; }); return ready;
}
export interface Dress { cover?: [string, number, number]; soil: string; patch: string; ground: [number, number, number, number]; sky: string; bounce: string }
export function dressLand(d: Dress) { const [c, k, l] = d.cover ?? ['#ffffff', 0, 9], v = V3(c); RICH.uCover.value.set(v.x, v.y, v.z, k); RICH.uCoverL.value = l; RICH.uSoil.value.copy(V3(d.soil)); RICH.uPatch.value.copy(V3(d.patch)); RICH.uGround.value.set(...d.ground); RICH.uSky.value.copy(V3(d.sky)); RICH.uBounce.value.copy(V3(d.bounce)); }
export interface Rich { kind?: 'plain' | 'ground' | 'road' | 'leaf' | 'tile' | 'blade'; layer?: number; /** repeats per metre */ scale?: number; bump?: number; /** follow the shape's own uv (metres) instead of the world: bark, grain, thatch */ uv?: boolean; gloss?: number; /** strength of the scan's light and dark */ detail?: number; /** share of the road's moss or snow it takes on */ cover?: number; /** what a road is made of */ pave?: 'asphalt' | 'mud' | 'snow' | 'slabs'; /** road paint: this much of it has worn away */ worn?: number }
const f1 = (n: number) => n.toFixed(4);
const HEAD = `uniform mediump sampler2DArray tScan,tScanN; uniform sampler2D tBrush; uniform vec4 uCover,uGround,uR; uniform vec3 uR2; uniform float uCoverL,uKey,uDrift,uGlowR,uWetR; uniform vec3 uSoil,uPatch,uSky,uBounce,uLit,uDark,uSunR; varying vec3 vRW,vRN; varying vec2 vRU; vec3 gN; float gRough,gGlos;
/** the way across the road, in the world */
vec3 sideR(){ vec3 q0=dFdx(vRW),q1=dFdy(vRW); vec2 a=dFdx(vRU),b=dFdy(vRU); vec3 t=(q0*b.y-q1*a.y)*sign(a.x*b.y-b.x*a.y); float l=dot(t,t); return l>1e-12?t*inversesqrt(l):vec3(0.); }
float rh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float rn(vec2 p){ return texture2D(tBrush,p*.0235).g; }
/** scan on whichever axis the surface faces: xyz colour, w height; bends gN */
vec3 scan(vec3 p,vec3 n,float layer,float s,float bump){ vec3 a=abs(n); vec2 u; vec3 tx,ty; if(a.y>max(a.x,a.z)*.82){ u=p.xz*vec2(1.,-1.); tx=vec3(1.,0.,0.); ty=vec3(0.,0.,-1.); } else if(a.x>a.z){ u=vec2(p.z*-sign(n.x),p.y); tx=vec3(0.,0.,-sign(n.x)); ty=vec3(0.,1.,0.); } else { u=vec2(p.x*sign(n.z),p.y); tx=vec3(sign(n.z),0.,0.); ty=vec3(0.,1.,0.); } vec3 c=texture(tScan,vec3(u*s,layer)).rgb, m=texture(tScanN,vec3(u*s,layer)).xyz; gN=normalize(gN+(tx*(m.x*2.-1.)+ty*(m.y*2.-1.))*bump); gRough=m.z; return c*2.; }
/** the same across the ground only, hiding the repeat with a second, larger and turned reading */
vec3 flatScan(vec2 q,float layer,float s,out vec3 nm){
#ifdef THRIFTY
 nm=texture(tScanN,vec3(q*s,layer)).xyz; return texture(tScan,vec3(q*s,layer)).rgb*2.;
#else
 vec3 a=texture(tScan,vec3(q*s,layer)).rgb, b=texture(tScan,vec3(mat2(.80,.60,-.60,.80)*q*s*.37+.31,layer)).rgb; nm=texture(tScanN,vec3(q*s,layer)).xyz; return mix(a,b,.42)*2.;
#endif
}`;
let thrifty = false;
/** Puts `rich` paint on a Lambert material. Use after `patch` when it also needs puddles or wind. */
export function rich(m: T.MeshLambertMaterial, o: Rich) {
  TOON.tBrush.value ??= brushTex(); const prev = m.onBeforeCompile, was = m.customProgramCacheKey?.() ?? '', k = o.kind ?? 'plain', lay = 'uR.x', sc = 'uR.y', bump = 'uR.z', det = 'uR.w', cov = 'uR2.x', gl = 'uR2.y', own = { uR: { value: new T.Vector4(o.layer ?? 4, o.scale ?? 0.4, o.bump ?? 0.6, o.detail ?? 1) }, uR2: { value: new T.Vector3(o.cover ?? 1, o.gloss ?? 0.25, 0.28 + (o.worn ?? 0) * 0.3) } };
  const moss = `{ float cv=uCover.w*${cov}; if(cv>.01){ vec3 cn=normalize(vRN); float nz=texture2D(tBrush,vRW.xz*.11+vRW.y*.07).a*.6+texture2D(tBrush,vRW.xz*.43+vRW.yy*.21).g*.4; float w=smoothstep(.06,.24,gN.y*.35+cn.y*.65-1.02+cv*.98+(nz-.5)*.95); if(w>.01){ vec3 mc=texture(tScan,vec3(vRW.xz*.55+vRW.y*.3,uCoverL)).rgb*2.; diffuseColor.rgb=mix(diffuseColor.rgb,uCover.rgb*mix(vec3(1.),mc,.85)*(.82+.36*nz),w); gN=normalize(mix(gN,cn,w*.6)); gGlos*=1.-w*.6; } } }`;
  const BODY: Record<string, string> = {
    plain: o.worn !== undefined ? `float wn=texture2D(tBrush,vRW.xz*.05).g*.3+texture2D(tBrush,vRW.xz*.83).a*.42+texture2D(tBrush,vRW.xz*2.7).b*.28; if(wn<uR2.z) discard; diffuseColor.rgb*=flatScan(vRW.xz,10.,.42,gN)*(.8+.3*wn); gN=normalize(vRN);` : o.uv ? `vec2 ru=vRU*${sc}; vec3 rc=texture(tScan,vec3(ru,${lay})).rgb*2., rm=texture(tScanN,vec3(ru,${lay})).xyz; gRough=rm.z; normal=bumpedR(-vViewPosition,normal,ru,(rm.xy*2.-1.)*${bump}); gN=normalize((vec4(normal,0.)*viewMatrix).xyz); diffuseColor.rgb*=mix(vec3(1.),rc,${det}); ${moss}`
      : `diffuseColor.rgb*=mix(vec3(1.),scan(vRW,gN,${lay},${sc},${bump}),${det}); diffuseColor.rgb*=.86+.28*texture2D(tBrush,vRW.xz*.041+vRW.y*.05).g; ${moss}`,
    // barrel tiles: ridges and courses are worked out, not painted, so they catch the light; every tile has its own shade
    tile: `vec2 tu=vRU*vec2(3.4,2.5); float row=floor(tu.y), px=fract(tu.x)-.5, py=fract(tu.y); float id=rh(vec2(floor(tu.x),row)+7.), ar=cos(px*6.2832); float far=clamp((fwidth(tu.x)-.25)*2.2,0.,1.); vec2 tn=vec2(sin(px*6.2832)*1.05,-smoothstep(.12,.0,py)*1.4+.12)*(1.-far); normal=bumpedR(-vViewPosition,normal,vRU,tn*.75); gN=normalize((vec4(normal,0.)*viewMatrix).xyz); vec3 tc=texture(tScan,vec3(vRU*.8+id,4.)).rgb*2.; diffuseColor.rgb*=mix(mix(.52,1.12,smoothstep(-1.,.4,ar))*mix(.5,1.,smoothstep(.0,.13,py))*(.8+.36*id),.86,far)*mix(vec3(1.),tc,.6); float mo=texture2D(tBrush,vRW.xz*.05+vRW.y*.03).a; diffuseColor.rgb*=mix(1.,.72,smoothstep(.52,.66,mo)); gGlos*=1.5; gRough=.45; ${moss}`,
    // verge, open ground and patches fight for the surface by height, so stones and leaves poke through instead of fading
    ground: `float at=abs(vRU.x), dist=length(vViewPosition); vec3 n0,n1,n2; vec2 q=vRW.xz; float big=rn(q), mid=texture2D(tBrush,q*.021+.37).a, fine=texture2D(tBrush,q*.19).b; vec3 a=flatScan(q,uGround.y,.36,n1), b=flatScan(q+3.7,uGround.z,.42,n2); float hb=dot(b,vec3(.33)), ha=dot(a,vec3(.33)); float wp=smoothstep(-.12,.12,(big*.65+mid*.5-.62)*1.5+(hb-ha)*.28);
      vec3 base=diffuseColor.rgb; vec3 col=mix(base*a*(.8+.42*mid),uPatch*b*(.82+.36*fine),wp), nm=mix(n1,n2,wp); if(at<13.&&dist<160.){ vec3 s=flatScan(q,uGround.x,.5,n0); float ws=smoothstep(-.14,.14,9.5-at+(mid-.5)*4.6+(fine-.5)*1.3+(dot(s,vec3(.33))-ha)*.5); col=mix(col,uSoil*s*(.82+.36*fine),ws); nm=mix(nm,n0,ws); }
      float st=1.-smoothstep(.56,.74,gN.y+(fine-.5)*.14); if(st>.01){ vec3 keep=gN; vec3 r=scan(vRW,gN,uGround.w,.24,.8); col=mix(col,mix(base,vec3(dot(base,vec3(.33))),.55)*r,st); gN=normalize(mix(keep,gN,st)); }
      gN=normalize(gN+vec3(nm.x*2.-1.,0.,-(nm.y*2.-1.))*.95*(1.-st)*(1.-smoothstep(60.,170.,dist)*.7)); gRough=nm.z; diffuseColor.rgb=col; gGlos*=.5;`,
    leaf: '', blade: '',
    road: ({
      asphalt: `vec2 rs=vRU*4.; float ax=abs(rs.x); vec3 nm; vec3 a=flatScan(rs,10.,.42,nm); float wear=0.; for(int i=0;i<4;i++){ float c=i==0?1.15:i==1?2.75:i==2?4.7:6.3; float e=(ax-c)/.42; wear+=exp(-e*e); } float n1=texture2D(tBrush,rs*vec2(.03,.008)).g, n2=texture2D(tBrush,rs*.11+.2).a; diffuseColor.rgb*=a*(1.-.16*wear*(.5+n1))*(.86+.3*n1); float pa=step(.71,rh(floor(rs/vec2(3.7,9.))+3.))*smoothstep(.0,.05,min(min(fract(rs.x/3.7),1.-fract(rs.x/3.7)),min(fract(rs.y/9.),1.-fract(rs.y/9.))*2.4)); diffuseColor.rgb*=1.-.13*pa; float cr=abs(texture2D(tBrush,rs*vec2(.034,.021)+.6).g-.5); float crk=(1.-smoothstep(.0,.0045+fwidth(cr)*.7,cr))*smoothstep(.45,.6,n2)*(1.-smoothstep(18.,45.,length(vViewPosition))); diffuseColor.rgb*=1.-.5*crk; vec3 so; vec3 s=flatScan(rs*vec2(1.,-1.),uGround.x,.5,so); float ed=smoothstep(-.12,.2,ax-7.25+(n2-.5)*1.5+(texture2D(tBrush,rs*.31).b-.5)*.7); diffuseColor.rgb=mix(diffuseColor.rgb,uSoil*s,ed*.92); nm=mix(nm,so,ed); gN=normalize(gN+vec3(nm.x*2.-1.,0.,nm.y*2.-1.)*.6); gRough=nm.z; gGlos*=.8;`,
      // a wet forest track: wheel ruts, stones, leaves blown in from the sides, grass down the middle
      mud: `vec2 rs=vRU*4.; float ax=abs(rs.x); vec3 nm,ng,nl; vec2 q=rs*vec2(1.,-1.); vec3 a=flatScan(q,6.,.4,nm), g=flatScan(q+2.1,14.,.55,ng), l=flatScan(q+5.3,7.,.5,nl); float n1=texture2D(tBrush,rs*vec2(.028,.009)).g, n2=texture2D(tBrush,rs*.13+.2).a, n3=texture2D(tBrush,rs*.33+.6).b; float wob=(n1-.5)*.9; float rut=0.,sl=0.; for(int i=0;i<4;i++){ float c=i==0?1.15:i==1?2.75:i==2?4.7:6.3; float e=(ax+wob-c)/.33; float w=exp(-e*e); rut+=w; sl+=-2.*e*w; } float hg=dot(g,vec3(.33)); vec3 col=diffuseColor.rgb*a*(.78+.44*n1); float wg=smoothstep(-.1,.2,(n2-.52)*1.6+(hg-1.)*.35-rut*.55); col=mix(col,diffuseColor.rgb*vec3(1.16,1.14,1.08)*g,wg*.75); col*=1.-.4*min(rut,1.)*(.55+n2*.7); float lug=smoothstep(.35,.6,sin(rs.y*21.+sign(rs.x)*abs(fract(ax*2.2)-.5)*9.))*min(rut,1.)*(1.-smoothstep(7.,22.,length(vViewPosition))); col*=1.-.26*lug;
        float mid=(1.-smoothstep(.25,.75,abs(ax-0.)))+(1.-smoothstep(.2,.55,abs(ax-3.72)))*.8; float wl=smoothstep(-.1,.16,(ax-6.75)*.7+(n2-.5)*1.5+(n3-.5)*.7)+smoothstep(.1,.3,mid*.62+(n2-.62)*1.5+(n3-.5)*.5)*.0; wl=clamp(wl,0.,1.); col=mix(col,uPatch*l*1.05,wl); float gr=smoothstep(.0,.25,mid*.7-.42+(n2-.5)*1.5+(n3-.5)*.9); vec3 gg=texture(tScan,vec3(q*.7,8.)).rgb*2.; col=mix(col,uCover.rgb*gg*.92,gr*.85); nm=mix(mix(nm,ng,wg),nl,wl); diffuseColor.rgb=col; gN=normalize(gN+vec3(nm.x*2.-1.,0.,nm.y*2.-1.)*1.05); gN=normalize(gN+sideR()*sl*sign(rs.x)*.34); gRough=mix(nm.z,.35,min(rut,1.)*.6); gGlos*=1.+min(rut,1.)*1.6;`,
      snow: `vec2 rs=vRU*4.; float ax=abs(rs.x); vec3 nm,ns; vec2 q=rs*vec2(1.,-1.); vec3 a=flatScan(q,10.,.42,nm), s=flatScan(q,9.,.3,ns); float n1=texture2D(tBrush,rs*vec2(.05,.007)).r, n2=texture2D(tBrush,rs*.12+.2).a, n3=texture2D(tBrush,rs*.4).b; float wear=0.; for(int i=0;i<4;i++){ float c=i==0?1.15:i==1?2.75:i==2?4.7:6.3; float e=(ax+(n1-.5)*.5-c)/.6; wear+=exp(-e*e); } float ws=smoothstep(-.12,.2,.3+smoothstep(6.3,7.6,ax)*.9-wear*.95+(n1-.5)*1.5+(n2-.5)*.9+(n3-.5)*.4); vec3 wet=diffuseColor.rgb*a*vec3(.62,.65,.7); vec3 sn=vec3(.86,.92,1.)*mix(vec3(1.),s,.7)*(.86+.2*n2); float sl=smoothstep(.0,.5,ws)*(1.-ws); diffuseColor.rgb=mix(wet,sn,ws)*(1.-.18*sl); nm=mix(nm,ns,ws); gN=normalize(gN+vec3(nm.x*2.-1.,0.,nm.y*2.-1.)*.7); gRough=mix(.3,.7,ws); gGlos*=mix(2.2,.7,ws);`,
      slabs: `vec2 rs=vRU*4.; float ax=abs(rs.x); vec3 nm; vec2 q=rs*vec2(1.,-1.); vec3 a=texture(tScan,vec3(q*.42,12.)).rgb*2.; nm=texture(tScanN,vec3(q*.42,12.)).xyz; float n1=texture2D(tBrush,rs*vec2(.03,.008)).g, n2=texture2D(tBrush,rs*.11+.2).a; float id=rh(floor(q*.42*vec2(2.,4.)+vec2(0.,0.))); diffuseColor.rgb*=mix(vec3(1.),a,1.25)*(.8+.3*n1)*(.9+.2*id); float wear=exp(-(ax-1.95)*(ax-1.95)*.83)+exp(-(ax-5.5)*(ax-5.5)*.83); diffuseColor.rgb*=1.+.09*wear; vec3 so; vec3 s=flatScan(q,uGround.x,.5,so); float ed=smoothstep(-.1,.2,ax-7.3+(n2-.5)*1.3); diffuseColor.rgb=mix(diffuseColor.rgb,uSoil*s,ed*.9); nm=mix(nm,so,ed); gN=normalize(gN+vec3(nm.x*2.-1.,0.,nm.y*2.-1.)*.8); gRough=nm.z; gGlos*=1.2;`,
    } as Record<string, string>)[o.pave ?? 'asphalt'],
  };
  const leafy = k === 'leaf' || k === 'blade';
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, RICH, own, { tBrush: TOON.tBrush, uKey: TOON.uKey, uLit: TOON.uLit, uDark: TOON.uDark, uDrift: TOON.uDrift, uSunR: U.sunDir, uWetR: WET.uWet, uTime: U.time }, LOOK);
    const time = /uniform float uTime/.test(s.fragmentShader) ? '' : 'uniform float uTime;';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW,vRN; varying vec2 vRU;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRU=uv;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 tw=vec4(transformed,1.); vec3 tn=normal;
      #ifdef USE_INSTANCING
      tw=instanceMatrix*tw; tn=mat3(instanceMatrix)*tn;
      #endif
      vRW=(modelMatrix*tw).xyz; vRN=normalize(mat3(modelMatrix)*tn); }`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${time}\n${HEAD}\n${BUMP_GLSL.replace('vec3 bumped(', 'vec3 bumpedR(')}\n${LOOK_GLSL}`);
    if (leafy) f = f.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    if (leafy && m.map) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n { vec2 ts=vMapUv*${f1(1024)}; float ml=max(0.,.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts)))+1e-6)); diffuseColor.a*=1.+ml*.3; }`);
    f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n gN=normalize(vRN); ${k === 'plain' || k === 'tile' ? 'if(!gl_FrontFacing) gN=-gN;' : ''} gRough=.7; gGlos=${gl}; { ${BODY[k]} } ${leafy ? '' : 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);'}`)
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `vec3 tb=min(diffuseColor.rgb,vec3(1.15)); float tl=clamp(dot(reflectedLight.directDiffuse,vec3(.3333))/max(dot(diffuseColor.rgb,vec3(.3333))*uKey,1e-4),0.,1.5);
        if(uDrift>0.) tl*=1.-uDrift*.8*smoothstep(.5,.62,texture2D(tBrush,vRW.xz*.0017+uTime*vec2(.0019,.0011)).g);
        vec3 vd=normalize(cameraPosition-vRW); float up=gN.y*.5+.5; vec3 amb=mix(uBounce,uSky,smoothstep(.1,.95,up))*(.72+.28*up);
        ${leafy ? `tl=mix(tl,tl*.6+.4*max(tl,.35*step(.02,tl)),.6); float back=pow(max(dot(-vd,uSunR),0.),2.2); amb*=1.22; float k=clamp(tl*1.3,0.,1.);` : 'float k=clamp(tl*1.36,0.,1.); k=mix(k,k*k*(3.-2.*k),.3);'}
        vec3 lt=mix(amb,uLit,k); float wetk=smoothstep(.5,1.,uWetR); tb*=1.-.24*wetk*${leafy ? '.4' : '1.'}; vec3 cc=tb*lt;
        ${leafy ? `{ vec3 p0=vRW*.031; float v0=texture2D(tBrush,p0.xz+p0.yy*.7).g-.5, v1=texture2D(tBrush,vRW.xz*.17).a-.5; cc*=1.+v0*.5+v1*.28; cc=mix(cc,cc*vec3(1.16,1.02,.66),clamp(v0*1.6+.1,0.,.7)*${k === 'blade' ? '1.' : '.5'}); } cc+=tb*uLit*mix(vec3(1.),vec3(1.1,1.05,.55),step(tb.r,tb.g))*back*(.35+.65*k)*.85; cc+=tb*uLit*(1.-abs(dot(normalize(normal),normalize(vViewPosition))))*.05;` : `float gq=clamp(gGlos*(1.35-gRough)+wetk*.45,0.,1.); vec3 hv=normalize(vd+uSunR); cc+=uLit*pow(max(dot(gN,hv),0.),mix(10.,130.,gq))*gq*k*.6; cc+=uSky*pow(1.-max(dot(gN,vd),0.),4.)*(.05+.3*gq)*(.4+.6*up);`}
        vec3 outgoingLight=onScreen(cc)+totalEmissiveRadiance;`);
    s.fragmentShader = f;
  };
  if (thrifty) m.defines = { ...m.defines, THRIFTY: 1 };
  m.customProgramCacheKey = () => `rich-${k}${k === 'plain' ? (o.worn !== undefined ? 'w' : o.uv ? 'u' : 'p') : k === 'road' ? o.pave ?? '' : ''}${m.map ? 'm' : ''}:${was}`; return m;
}
