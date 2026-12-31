import * as T from 'three';
import { U } from './assets';
import { LOOK, LOOK_GLSL } from './display';
/** Flat cel shading: one lit tone, one shaded tone and brushed edges between them. Costs about a third of the physical materials, so weak phones get the same picture as strong PCs. */
export const TOON = { uKey: { value: 1 }, uLit: { value: new T.Vector3(1, 1, 1) }, uDark: { value: new T.Vector3(0.4, 0.5, 0.7) }, uDrift: { value: 0 }, /** lit windows, 0 by day */ uGlow: { value: 0 }, tBrush: { value: null as T.Texture | null } };
/** Tileable brush strokes. R: long dry strokes along v, G: soft blotches, B: short dashes along u, A: fine leaves. */
function brush() {
  const N = 256, d = new Uint8Array(N * N * 4), H = new Float32Array(4096); let q = 9; for (let i = 0; i < 4096; i++) H[i] = (q = (q * 16807) % 2147483647) / 2147483647;
  const val = (x: number, y: number, cx: number, cy: number, o: number) => { x *= cx / N; y *= cy / N; const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (i: number, j: number) => H[((((j % cy) * 57 + (i % cx) * 131 + o * 977) % 4096) + 4096) % 4096]; return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, k = (c: number, r: number, s: number) => val(x, y, c, r, s) * 0.5 + val(x, y, c * 2, r * 2, s + 1) * 0.3 + val(x, y, c * 4, r * 4, s + 2) * 0.2; d[o] = 255 * k(20, 3, 1); d[o + 1] = 255 * k(6, 6, 5); d[o + 2] = 255 * k(7, 30, 9); d[o + 3] = 255 * k(26, 26, 13); }
  const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** `crown`: leaves with a picture on them; geometry without one marks itself by uv.x (2 keeps its own colour, 3 takes the tree's). */
export type ToonKind = 'flat' | 'leaf' | 'crown' | 'grass' | 'road' | 'sea' | 'paint' | 'sand' | 'facade' | 'curtain';
/** What each surface paints on itself. `tb` is the colour as it should look on screen, `tl` the light on it (0..1). */
const KIND: Record<ToonKind, string> = {
  flat: '',
  leaf: `vec2 lp=vTW.xz*.23+vTW.yy*vec2(.21,.17); float lf=texture2D(tBrush,lp).a; tl+=(lf-.5)*1.1; tb*=mix(vec3(.86,.93,.9),vec3(1.),smoothstep(.44,.5,texture2D(tBrush,lp*.61+.3).a)); tb*=1.+vec3(.3,.22,-.05)*smoothstep(.86,.96,tl);`,
  crown: `float lf=texture2D(tBrush,vTW.xz*.17+vTW.yy*vec2(.16,.13)).a; tl+=(lf-.5)*.5; tb*=1.+vec3(.16,.12,-.02)*smoothstep(.8,1.,tl);`,
  grass: `float g1=texture2D(tBrush,vTW.xz*.013).g, g2=texture2D(tBrush,vec2(vTW.x*.055+vTW.z*.03,vTW.z*.05-vTW.x*.02)).b; tb*=mix(vec3(.72,.88,.72),vec3(1.),smoothstep(.45,.49,g1+(g2-.5)*.35)); tb*=mix(vec3(1.),vec3(1.12,1.08,.86),smoothstep(.6,.64,g2)); tl+=(g2-.5)*.35;`,
  road: `vec2 rs=vMapUv*4.; float r1=texture2D(tBrush,vec2(rs.x*.052+.31,rs.y*.0061)).r, r2=texture2D(tBrush,vec2(rs.x*.13,rs.y*.013+.4)).r, r3=texture2D(tBrush,rs*vec2(.045,.02)).g; tb*=mix(vec3(.83,.84,.9),vec3(1.),smoothstep(.43,.48,r1)); tb*=mix(vec3(1.),vec3(1.2,1.19,1.17),smoothstep(.56,.62,r2)*.8); tb*=mix(.9,1.,smoothstep(.4,.45,r3)); tb*=mix(.8,1.,smoothstep(.28,.36,texture2D(tBrush,vec2(rs.y*.011,.2)).g+abs(7.7-abs(rs.x))*.55)); tl+=(r2-.5)*.25;`,
  sea: `vec2 sp=vTW.xz*.0042; float s1=texture2D(tBrush,sp+uTime*vec2(.0016,.0007)).g, s2=texture2D(tBrush,vTW.xz*vec2(.0105,.0075)-uTime*vec2(.003,.0022)).b, s3=texture2D(tBrush,vTW.xz*vec2(.031,.022)+uTime*vec2(.007,.004)).b; tb*=mix(vec3(.74,.86,.93),vec3(1.),smoothstep(.44,.48,s1)); tb=mix(tb,tb*1.25+vec3(.03,.09,.1),smoothstep(.55,.59,s2)); tb=mix(tb,vec3(.82,.95,.98),smoothstep(.655,.69,s3*.72+s2*.32)*.75); tl=1.;`,
  sand: `float g1=texture2D(tBrush,vTW.xz*.011).g, g2=texture2D(tBrush,vec2(vTW.x*.05+vTW.z*.021,vTW.z*.034-vTW.x*.012)).b, g3=texture2D(tBrush,vTW.xz*vec2(.17,.09)).b; tb*=mix(vec3(.86,.83,.84),vec3(1.),smoothstep(.45,.49,g1+(g2-.5)*.3)); tb*=mix(vec3(1.),vec3(1.1,1.07,1.),smoothstep(.6,.64,g2)); tb*=mix(1.,.93,smoothstep(.6,.66,g3)); tl+=(g2-.5)*.3;`,
  facade: `vec2 fu=vTU/vec2(3.1,3.5), fc=fract(fu), fi=floor(fu); float fw=fwidth(fu.x)+fwidth(fu.y), far=smoothstep(.3,.9,fw); float ww=smoothstep(.2,.2+fw,fc.x)*smoothstep(.8,.8-fw,fc.x)*smoothstep(.28,.28+fw,fc.y)*smoothstep(.84,.84-fw,fc.y); ww=mix(ww,.3,far)*step(.6,vTU.y); float hh=fract(sin(dot(fi+floor(vTW.xz*.02),vec2(12.99,78.23)))*43758.5), on=mix(step(1.-.55*uGlow,hh),.5*uGlow,far); vec3 gl=mix(vec3(.13,.22,.33),vec3(.4,.58,.72),smoothstep(.45,.5,fract(fc.x*.7+fc.y*.6+hh))); tb=mix(tb,mix(gl,vec3(1.,.8,.46),on),ww); tl=mix(tl,1.,ww*on);`,
  curtain: `vec2 fu=vTU/vec2(2.6,3.8), fc=fract(fu), fi=floor(fu); float fw=fwidth(fu.x)+fwidth(fu.y), far=smoothstep(.3,.9,fw); float ln=max(1.-smoothstep(.08,.08+fw,fc.x),1.-smoothstep(.12,.12+fw,fc.y))*(1.-far)*step(0.,vTU.y); float hh=fract(sin(dot(fi,vec2(12.99,78.23)))*43758.5), on=mix(step(1.-.4*uGlow,hh),.38*uGlow,far)*step(0.,vTU.y); tb*=mix(vec3(.78,.84,.9),vec3(1.12,1.1,1.06),smoothstep(.48,.52,texture2D(tBrush,vTU*vec2(.004,.006)).g)); tb=mix(tb,vec3(1.,.82,.5),on*.85); tb*=1.-.28*ln; tl=mix(tl,1.,max(on*.8,.25));`,
  paint: `tb*=mix(.8,1.,smoothstep(.36,.44,texture2D(tBrush,vTW.xz*.07).a));`,
};
/** Turns a Lambert material into a painted one. Apply after `patch` when the surface also needs puddles or wind. */
export function toon(m: T.MeshLambertMaterial, kind: ToonKind = 'flat') {
  TOON.tBrush.value ??= brush(); const prev = m.onBeforeCompile, was = m.customProgramCacheKey?.() ?? '';
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, TOON, LOOK, { uTime: U.time });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 tw=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      tw=instanceMatrix*tw;
      #endif
      vTW=(modelMatrix*tw).xyz; }`);
    if (kind === 'leaf') s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if(uv.x>.5) vColor.rgb=color.rgb;'); // trunks share the crown's mesh but not its tint
    if (kind === 'crown') { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if(uv.x>1.5&&uv.x<2.5) vColor.rgb=color.rgb;'); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'if(vMapUv.x<1.4){\n#include <map_fragment>\n}'); }
    const city = kind === 'facade' || kind === 'curtain'; if (city) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTU;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vTU=uv;');
    const time = /uniform float uTime/.test(s.fragmentShader) ? '' : 'uniform float uTime;';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vTW; ${city ? 'varying vec2 vTU;' : ''} uniform float uKey,uDrift,uGlow; uniform vec3 uLit,uDark; uniform sampler2D tBrush; ${time}\n${LOOK_GLSL}`)
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `vec3 tb=diffuseColor.rgb; float tl=dot(reflectedLight.directDiffuse,vec3(.3333))/max(dot(tb,vec3(.3333))*uKey,1e-4);
        ${kind === 'leaf' || kind === 'crown' || kind === 'sea' ? '' : 'if(uDrift>0.) tl*=1.-uDrift*smoothstep(.55,.58,texture2D(tBrush,vTW.xz*.0017+uTime*vec2(.0019,.0011)).g);'} ${KIND[kind]}
        vec3 outgoingLight=onScreen(tb*mix(uDark,uLit,smoothstep(.2,.3,tl)))+totalEmissiveRadiance;`);
  };
  m.customProgramCacheKey = () => `toon-${kind}:${was}`; return m;
}
