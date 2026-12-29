import * as T from 'three';
/**
 * Interactive water surface: a small wave-equation heightfield that follows the camera over the ground.
 * Wheels carve wakes into it and raindrops ring it; every wet surface reads the same field.
 */
export const RIP = { tRip: { value: null as T.Texture | null }, uRipO: { value: new T.Vector4(0, 0, 1, 0) }, tWav: { value: null as T.Texture | null } };
const SEGS = 10;
/** Tileable fine-wave normals (xy packed in rg), built once. */
function waves() {
  const n = 128, d = new Uint8Array(n * n * 4), H = (x: number, y: number) => { let s = 0; for (const [a, b, k, p] of [[2, 3, 1, 0.3], [-3, 5, 0.8, 1.9], [6, -2, 0.55, 4.1], [7, 9, 0.32, 2.2], [-12, 8, 0.2, 5.3], [15, 13, 0.12, 0.7], [-21, 18, 0.07, 3.3]]) s += k * Math.sin(((x * a + y * b) / n) * Math.PI * 2 + p + Math.sin(((x * b - y * a) / n) * Math.PI * 2) * 0.6); return s; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; d[i] = 128 + (H(x + 1, y) - H(x - 1, y)) * 95; d[i + 1] = 128 + (H(x, y + 1) - H(x, y - 1)) * 95; d[i + 2] = 255; d[i + 3] = 255; }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export class Ripples {
  private a: T.WebGLRenderTarget; private b: T.WebGLRenderTarget; private m: T.ShaderMaterial; private s = new T.Scene(); private c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); private o = new T.Vector2(NaN, NaN); private acc = 0; private seg: T.Vector4[] = []; private str: number[] = []; private last = new Map<number, T.Vector2>(); private queue: { a: T.Vector2; b: T.Vector2; k: number }[] = [];
  constructor(private n = 256, private size = 20, private rain = 0) {
    const mk = () => new T.WebGLRenderTarget(n, n, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); this.a = mk(); this.b = mk(); for (let i = 0; i < SEGS; i++) { this.seg.push(new T.Vector4()); this.str.push(0); }
    this.m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, sh: { value: new T.Vector2() }, px: { value: 1 / n }, seg: { value: this.seg }, str: { value: this.str }, w: { value: size }, org: { value: new T.Vector2() }, rain: { value: rain }, time: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 u; uniform sampler2D t; uniform vec2 sh,org; uniform float px,w,rain,time; uniform vec4 seg[${SEGS}]; uniform float str[${SEGS}];
        float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        void main(){ vec2 q=u+sh; vec4 c=texture2D(t,q); float in1=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); c*=in1; float s=(texture2D(t,q+vec2(px,0.)).r+texture2D(t,q-vec2(px,0.)).r+texture2D(t,q+vec2(0.,px)).r+texture2D(t,q-vec2(0.,px)).r)*in1;
          float h=(s*.5-c.g)*.975; vec2 p=org+(u-.5)*w; for(int i=0;i<${SEGS};i++){ if(str[i]==0.) continue; vec2 a=seg[i].xy,b=seg[i].zw,ab=b-a; float k=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-5),0.,1.); float d=length(p-a-ab*k); h+=str[i]*(smoothstep(.17,0.,d)-.55*smoothstep(.3,.14,d)*step(.0,d)); }
          if(rain>0.){ vec2 g=p*1.15, cl=floor(g); float r=h1(cl+floor(time*9.)*.37); if(r>.955){ vec2 o=fract(g)-.5-(vec2(h1(cl+time),h1(cl.yx-time))-.5)*.6; h-=rain*.24*(1.-smoothstep(.0,.09,length(o))); } }
          float e=min(min(u.x,1.-u.x),min(u.y,1.-u.y)); h*=smoothstep(0.,.06,e); if((floatBitsToUint(h)&0x7f800000u)==0x7f800000u) h=0.; gl_FragColor=vec4(clamp(h,-1.5,1.5),c.r,0.,1.); }` });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.m); quad.frustumCulled = false; this.s.add(quad); RIP.tWav.value ??= waves(); RIP.tRip.value = this.a.texture;
  }
  /** Drag something through the water: call every frame while it is wet, with k = 0 to lift it out. */
  wake(id: number, x: number, z: number, k: number) { const p = this.last.get(id); if (k <= 0.01) { this.last.delete(id); return; } const q = new T.Vector2(x, z); if (p && p.distanceTo(q) < 3 && this.queue.length < SEGS) this.queue.push({ a: p, b: q, k }); this.last.set(id, q); }
  splash(x: number, z: number, k: number) { if (this.queue.length < SEGS) this.queue.push({ a: new T.Vector2(x, z), b: new T.Vector2(x + 0.01, z), k }); }
  update(r: T.WebGLRenderer, dt: number, x: number, z: number, t: number) {
    this.acc = Math.min(this.acc + dt, 0.05); const texel = this.size / this.n, ox = Math.round(x / texel) * texel, oz = Math.round(z / texel) * texel, u = this.m.uniforms; if (Number.isNaN(this.o.x)) this.o.set(ox, oz);
    const old = r.getRenderTarget(); let first = true;
    while (this.acc >= 1 / 60 || first) {
      this.acc -= 1 / 60; for (let i = 0; i < SEGS; i++) { const q = first ? this.queue[i] : undefined; this.str[i] = q ? q.k : 0; if (q) this.seg[i].set(q.a.x, q.a.y, q.b.x, q.b.y); }
      u.t.value = this.a.texture; u.sh.value.set(first ? (ox - this.o.x) / this.size : 0, first ? (oz - this.o.y) / this.size : 0); u.org.value.set(ox, oz); u.time.value = t % 50; r.setRenderTarget(this.b); r.render(this.s, this.c); const k = this.a; this.a = this.b; this.b = k; first = false; if (this.acc < 0) { this.acc = 0; break; }
    }
    this.queue.length = 0; this.o.set(ox, oz); r.setRenderTarget(old); RIP.tRip.value = this.a.texture; RIP.uRipO.value.set(ox, oz, 1 / this.size, 1);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.m.dispose(); RIP.uRipO.value.w = 0; RIP.tRip.value = null; }
}
