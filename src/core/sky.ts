import * as T from 'three';
import type { Assets } from './assets';
import { U } from './assets';
import { LOOK, LOOK_GLSL } from './display';
import { scrub } from './safe';
import type { Look } from './weather';

export const SKYU = { map: { value: null as T.Texture | null }, rot: { value: 0 }, k: { value: 1 } };
/** Sample the panorama (upper hemisphere) by direction; shared by the dome and by wet surfaces without a planar mirror. */
export const SKY_GLSL = `uniform sampler2D skyMap; uniform float skyRot,skyK; vec3 skyAt(vec3 n,float lod){ float u=(atan(n.z,n.x)-skyRot)/6.2831853+.5; float e=asin(clamp(n.y,-1.,1.))/1.5707963; return textureLod(skyMap,vec2(u,clamp(e,.006,.994)),lod).rgb*skyK; }`;
/** Painted-cloud dome plus image-based lighting baked from that same dome, so reflections, ambient light and sky always agree. */
export function makeSky(r: T.WebGLRenderer, scene: T.Scene, a: Assets, l: Look, map: T.Texture) {
  const rot = Math.atan2(l.sun.z, l.sun.x), fog = new T.Color(...l.fog), disc = l.rain ? 0 : 1; map.wrapS = T.RepeatWrapping; map.wrapT = T.ClampToEdgeWrapping; SKYU.map.value = map; SKYU.rot.value = rot; SKYU.k.value = l.skyK;
  const mat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { skyMap: SKYU.map, skyRot: SKYU.rot, skyK: SKYU.k, sun: { value: l.sun }, fogC: { value: fog }, glow: { value: new T.Vector3(...l.glow) }, disc: { value: disc }, low: { value: l.painted ? 0.012 : l.rain ? 0.16 : 0.05 }, ...LOOK },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; ${SKY_GLSL} ${l.painted ? LOOK_GLSL : ''} uniform vec3 sun,fogC,glow; uniform float disc,low; void main(){ vec3 n=normalize(d); float e=asin(clamp(n.y,-1.,1.))/1.5707963; vec3 c=skyAt(n,0.); c=${l.painted ? 'onScreen(c)' : 'c*c*.35+c*.75'}; float s=max(dot(n,sun),0.); c+=glow*disc*${l.painted ? '.35' : '1.'}*(pow(s,14.)*.2+pow(s,120.)*.7+smoothstep(.9993,.9998,s)*16.); vec3 f=fogC*mix(vec3(1.),vec3(1.3,1.12,.9),pow(s,5.)*disc); c=mix(f,c,smoothstep(-.004,low,e)); ${scrub('c')} gl_FragColor=vec4(c,1.); }` });
  const dome = new T.Mesh(new T.SphereGeometry(10, 48, 24), mat); dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'sky'; dome.layers.enable(1);
  const s2 = new T.Scene(); s2.add(dome); const pm = new T.PMREMGenerator(r), rt = pm.fromScene(s2, 0, 0.1, 100); pm.dispose(); scene.add(dome); scene.environment = rt.texture; scene.environmentIntensity = l.env; void a; void U;
  return { dome, dispose() { rt.dispose(); mat.dispose(); dome.geometry.dispose(); } };
}
