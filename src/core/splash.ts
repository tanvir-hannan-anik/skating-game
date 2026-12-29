import * as T from 'three';
import { clamp, fbm, noise2, rng, smooth } from './noise';
/**
 * Four frozen splashes, side by side. R = thickness of the water film (thin and torn inside, a heavy rim on top that breaks into
 * fingers), G = loose drops above it. The particle shader tears the film as it ages and lights it from its own thickness.
 */
let tex: T.DataTexture | undefined;
export function splashTex(): T.DataTexture {
  if (tex) return tex; const n = 192, d = new Uint8Array(n * 4 * n * 4);
  for (let v = 0; v < 4; v++) {
    const r = rng(41 + v * 7), o = v * 31.7, F = new Float32Array(n * n), D = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n - 0.5, y = (j + 0.5) / n, px = x, py = y + 0.12, a = Math.atan2(px, py), p = Math.hypot(px, py), w = fbm(x * 6 + o, y * 6, 3) - 0.5, ang = a + w * 0.16;
      const reach = 0.56 + 0.26 * noise2(ang * 5 + o, 1.3) + 0.2 * Math.pow(noise2(ang * 17 + o, 4.7), 3), k = p / reach, side = 1 - smooth(0.42, 0.62, Math.abs(ang) + 0.1 * noise2(ang * 9, p * 8 + o));
      const ribs = noise2(ang * 34 + o, p * 3.1 + w * 2), lace = Math.abs(fbm(ang * 9 + w * 3 + o, p * 7 - w * 2, 4) - 0.5) * 2, film = 0.16 + 0.42 * ribs * ribs + 0.5 * Math.pow(1 - lace, 5), rim = Math.exp(-(((k - 0.93) / 0.065) ** 2)) * (0.55 + 0.45 * noise2(ang * 26 + o, 8));
      F[j * n + i] = clamp((k < 1 ? film * smooth(0.02, 0.2, y) * (1 - 0.35 * smooth(0.55, 0.9, k)) : 0) + rim * 0.8) * side * (k < 1.12 ? 1 : 0);
    }
    for (let q = 0; q < 150; q++) { const a = (r() - 0.5) * 1.15, p = 0.5 + r() * 0.55, x = (Math.sin(a) * p + 0.5) * n, y = (Math.cos(a) * p - 0.12) * n, R = 0.7 + r() ** 4 * 4.2, L = 1 + r() * 1.6; for (let j = Math.floor(y - R * L - 1); j <= y + R * L + 1; j++) for (let i = Math.floor(x - R - 1); i <= x + R + 1; i++) { if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) continue; const e = Math.hypot((i - x) / R, (j - y) / (R * L)), c = clamp((1.15 - e) * 2.2); D[j * n + i] = Math.max(D[j * n + i], c * (0.35 + 0.65 * Math.sqrt(clamp(1 - e * e)))); } }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = smooth(0, 0.05, Math.min(i, n - 1 - i, n - 1 - j) / n), k = (j * n * 4 + v * n + i) * 4; d[k] = F[j * n + i] * e * 255; d[k + 1] = D[j * n + i] * e * 255; d[k + 3] = 255; }
  }
  tex = new T.DataTexture(d, n * 4, n); tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true; return tex;
}
/** Lighting for water in flight: it has no colour of its own, it bends the sky (bright from below, dark from above) and glints at the sun. */
export const WATER_GLSL = `uniform sampler2D splash; uniform vec3 wSky,wDeep,wSun; uniform vec2 wDir;
vec4 lit(vec2 g,float thick,float a){ vec3 n=normalize(vec3(-g,1.)); float up=n.y*.5+.5; vec3 c=mix(wSky*1.12,wDeep,smoothstep(.2,.95,up)*.75); float fr=1.-n.z; c=mix(c,wSky*1.25,fr*.65); vec3 h=normalize(vec3(wDir,.75)); c+=wSun*pow(max(dot(n,h),0.),38.)*1.5; return vec4(c,clamp(a*(.5+.6*fr+.25*thick),0.,1.)); }
vec4 sheet(vec2 q,float v,float age){ vec2 b=vec2((q.x*.985+.0075+v)*.25,q.y); vec2 e=vec2(1./768.,1./192.)*1.4; float f=texture2D(splash,b).r; float tear=age*.62; float keep=smoothstep(tear-.04,tear+.13,f); vec2 g=vec2(texture2D(splash,b+vec2(e.x,0.)).r-texture2D(splash,b-vec2(e.x,0.)).r,texture2D(splash,b+vec2(0.,e.y)).r-texture2D(splash,b-vec2(0.,e.y)).r); vec4 c=lit(g*3.4,f,f*1.25*keep*(1.-age*age));
  vec2 b2=b; float d=texture2D(splash,b2).g; vec2 gd=vec2(texture2D(splash,b2+vec2(e.x,0.)).g-texture2D(splash,b2-vec2(e.x,0.)).g,texture2D(splash,b2+vec2(0.,e.y)).g-texture2D(splash,b2-vec2(0.,e.y)).g); vec4 k=lit(gd*2.6,d,d*(1.-age*age*age)); return mix(c,k,k.a*step(c.a,k.a)); }
vec4 drop(vec2 q){ vec2 p=q*2.-1.; float r=length(p); if(r>1.) return vec4(0.); vec4 c=lit(p*1.9*r,.6,1.); c.a*=smoothstep(1.,.72,r)*(.5+.5*r); return c; }`;
/** Rain hitting the road: rings that open and fade, with a tiny crown, on the plane the rider is on. */
export class RainSplash {
  mesh: T.Mesh; private m: T.ShaderMaterial;
  constructor(n: number, sky: T.Color) {
    const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(2, 2), r = rng(12), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = r(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('seed', new T.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { t: { value: 0 }, at: { value: new T.Vector3() }, nor: { value: new T.Vector3(0, 1, 0) }, fwd: { value: new T.Vector3(0, 0, -1) }, col: { value: sky } },
      vertexShader: `attribute vec4 seed; uniform float t; uniform vec3 at,nor,fwd; varying vec2 u; varying float a,k,crown; void main(){ float life=.34+.2*seed.w, c=t/life+seed.z*17.; k=fract(c); float id=floor(c); vec2 h=fract(sin(vec2(dot(vec2(id,seed.x*91.),vec2(12.99,78.23)),dot(vec2(id,seed.y*57.),vec2(39.35,11.13))))*43758.5);
        vec2 B=vec2(17.,26.); vec3 side=normalize(cross(fwd,nor)); vec3 w=at+side*((h.x-.5)*B.x)+fwd*(h.y*B.y-3.); crown=step(.7,seed.w); float dist=distance(w,cameraPosition);
        if(crown>.5){ float s=.022+.022*seed.x; vec3 cr=normalize(cross(vec3(0.,1.,0.),cameraPosition-w)); w+=cr*position.x*s*(.7+k)+vec3(0.,1.,0.)*(position.y*.5+.5)*s*2.2*sin(min(k*1.4,1.)*3.1416); } else { float s=(.03+.075*seed.x)*(.25+k); w+=side*position.x*s+fwd*position.y*s+nor*.006; }
        u=position.xy; a=smoothstep(24.,9.,dist)*smoothstep(.5,1.6,dist)*(1.-k); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform vec3 col; varying vec2 u; varying float a,k,crown; void main(){ float o; if(crown>.5){ float y=u.y*.5+.5; vec2 p=vec2(u.x,y); o=smoothstep(.5,.0,length(vec2(p.x*(1.6-y*.5),y*.9)))*.45; for(int i=0;i<4;i++){ float f=float(i); vec2 d=vec2((f-1.5)*.42,.45+.3*fract(f*.618)); o=max(o,smoothstep(.17,.05,length(p-d))*.7); } } else { float r=length(u); o=smoothstep(.22,.0,abs(r-.78))*.6; } if(o*a<.01) discard; gl_FragColor=vec4(col,o*a); }` });
    this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 17; this.mesh.name = 'rain-splash';
  }
  update(t: number, at: T.Vector3, nor: T.Vector3, fwd: T.Vector3) { const u = this.m.uniforms; u.t.value = t; u.at.value.copy(at); u.nor.value.copy(nor); u.fwd.value.copy(fwd).addScaledVector(nor, -fwd.dot(nor)).normalize(); }
}
