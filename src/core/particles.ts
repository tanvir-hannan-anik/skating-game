import * as T from 'three';
import { U, canvasTex } from './assets';
import { maple } from '../world/trees';
import { rng } from './noise';

/** Ambient falling leaves: positions are computed on the GPU in a box that wraps around the camera. */
export class FallingLeaves {
  mesh: T.Mesh; private m: T.ShaderMaterial;
  constructor(n: number, palette: number[], tex: T.Texture, amb: T.Color, public size = new T.Vector3(46, 15, 46)) {
    const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1, 2, 1), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 0.9);
    g.index = q.index; g.setAttribute('position', p); g.setAttribute('uv', q.attributes.uv);
    const r = rng(77), s = new Float32Array(n * 4), c = new Float32Array(n * 3), k = new T.Color();
    for (let i = 0; i < n; i++) { s.set([r(), r(), r(), r()], i * 4); k.set(palette[Math.floor(r() * palette.length)]); c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('seed', new T.InstancedBufferAttribute(s, 4)); g.setAttribute('tint', new T.InstancedBufferAttribute(c, 3)); g.instanceCount = n;
    this.m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: U.time, cam: { value: new T.Vector3() }, box: { value: size }, map: { value: tex }, sun: U.sunDir, sunC: U.sunColor, amb: { value: amb }, floorY: { value: -1e3 } },
      vertexShader: `attribute vec4 seed; attribute vec3 tint; uniform float t,floorY; uniform vec3 cam,box; varying vec2 u; varying vec3 c; varying vec3 n; varying float fade;
        mat3 ry(float a){float s=sin(a),k=cos(a);return mat3(k,0,-s,0,1,0,s,0,k);} mat3 rx(float a){float s=sin(a),k=cos(a);return mat3(1,0,0,0,k,s,0,-s,k);}
        void main(){ u=uv; c=tint; float sp=.8+seed.w*.9; vec3 p=seed.xyz*box; p.y-=t*sp; p.x+=t*(1.1+seed.x*.7)+sin(t*(.8+seed.z)+seed.w*30.)*.9; p.z+=t*.5+cos(t*(.7+seed.x)+seed.y*30.)*.8;
          vec3 d=mod(p-cam+box*.5,box)-box*.5; fade=smoothstep(.5,.4,abs(d.x)/box.x)*smoothstep(.5,.4,abs(d.z)/box.z)*smoothstep(1.2,3.5,length(d)); p=cam+d+vec3(0.,box.y*.18,0.);
          mat3 R=ry(t*(1.+seed.y*2.)+seed.x*6.28)*rx(t*(1.5+seed.z*2.)+seed.w*6.28); n=R*vec3(0,0,1); vec3 w=p+R*(position*(.13+.1*seed.y)); if(w.y<floorY) fade=0.; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(fade<.02) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sun,sunC,amb; varying vec2 u; varying vec3 c,n; varying float fade; void main(){ vec4 m=texture2D(map,u); if(m.a<.5) discard; float d=abs(dot(normalize(n),sun)); gl_FragColor=vec4(c*m.rgb*(amb+sunC*(.35+d*.95)),1.); }` });
    this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.name = 'falling-leaves';
  }
  update(cam: T.Vector3, floor: number) { this.m.uniforms.cam.value.copy(cam); this.m.uniforms.floorY.value = floor; }
}
/** Falling rain: camera-wrapped streaks that slant with the rider's own speed. */
export class Rain {
  mesh: T.Mesh; private m: T.ShaderMaterial;
  constructor(n: number) {
    const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); const r = rng(8), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = r(); g.setAttribute('seed', new T.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.m = new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, uniforms: { t: U.time, cam: { value: new T.Vector3() }, vel: { value: new T.Vector3() }, col: { value: new T.Color(0.72, 0.8, 0.88) } },
      vertexShader: `attribute vec4 seed; uniform float t; uniform vec3 cam,vel; varying float a; varying vec2 u; void main(){ vec3 B=vec3(17.,10.,17.); vec3 f=vec3(1.4,-12.5-seed.w*3.,.6); vec3 p=seed.xyz*B+f*t; vec3 d=mod(p-cam+B*.5,B)-B*.5; vec3 w=cam+d; vec3 rel=normalize(f-vel); float dist=length(d); vec3 side=normalize(cross(rel,d)); float len=.32+.02*length(vel)+seed.w*.18; w+=rel*position.y*len+side*position.x*(.006+.0011*dist); a=(.34+.34*seed.w)*(1.-smoothstep(7.,11.,dist))*smoothstep(.6,1.6,dist); u=position.xy+.5; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform vec3 col; varying float a; varying vec2 u; void main(){ float k=a*sin(u.y*3.1416)*(1.-abs(u.x-.5)*1.6); gl_FragColor=vec4(col,k); }` });
    this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 18; this.mesh.name = 'rain';
  }
  update(cam: T.Vector3, vel: T.Vector3) { this.m.uniforms.cam.value.copy(cam); this.m.uniforms.vel.value.copy(vel); }
}
const KIND = { dust: 0, spark: 1, leaf: 2, star: 3, water: 4, sheet: 5, mist: 6 } as const;
/** droplets and sheets of water are stretched along their flight */ const WET = (k: number) => k === 4 || k === 5;
export type FxKind = keyof typeof KIND;
interface P { p: T.Vector3; v: T.Vector3; life: number; max: number; s0: number; s1: number; c: T.Color; a: number; k: number; g: number; rot: number; vr: number; drag: number; /** height the particle was thrown from: water stops there */ y0: number }
/** One pooled billboard system for dust, sparks, kicked leaves and coin sparkles (single draw call). */
export class Burst {
  /** velocity of the chase camera, so spray streaks fan out the way the eye sees them */ camVel = new T.Vector3(); /** where drops came back down this frame, for rings on the surface */ readonly fallen: T.Vector3[] = [];
  mesh: T.Mesh; private live: P[] = []; private A: Record<string, T.InstancedBufferAttribute> = {}; private geo = new T.InstancedBufferGeometry();
  constructor(private max: number, private light: T.Color) {
    const q = new T.PlaneGeometry(1, 1); this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position); this.geo.setAttribute('uv', q.attributes.uv);
    for (const [n, s] of [['ip', 4], ['ic', 4], ['iv', 4]] as const) { const a = new T.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(T.DynamicDrawUsage); this.A[n] = a; this.geo.setAttribute(n, a); }
    const r = rng(31), atlas = canvasTex(1024, 128, (c) => { c.scale(2, 2);
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.5, 'rgba(255,255,255,.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      const h = c.createRadialGradient(96, 32, 0, 96, 32, 30); h.addColorStop(0, '#fff'); h.addColorStop(0.35, 'rgba(255,255,255,.7)'); h.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = h; c.fillRect(64, 0, 64, 64);
      c.save(); c.translate(160, 34); maple(c, 27, '#fff'); c.restore(); c.save(); c.translate(224, 32); c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, R = i % 2 ? 6 : 30; c.lineTo(Math.cos(a) * R, Math.sin(a) * R); } c.fill(); c.restore();
      // teardrop: bright rim, clear body, so a drop reads as water rather than a white dot
      { const d = c.createRadialGradient(288, 36, 2, 288, 32, 28); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(0.3, 'rgba(235,246,255,.75)'); d.addColorStop(0.72, 'rgba(205,228,245,.5)'); d.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = d; c.beginPath(); c.ellipse(288, 32, 26, 28, 0, 0, 6.283); c.fill(); }
      // splash sheet: ragged fingers that break into drops at the top
      c.save(); c.beginPath(); c.rect(321, 1, 62, 62); c.clip(); for (let i = 0; i < 46; i++) { const x = 352 + (r() - 0.5) * 46, top = 6 + r() * 34, w = 0.8 + r() * 2.6, g2 = c.createLinearGradient(0, 62, 0, top); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.35, `rgba(240,248,255,${0.16 + r() * 0.2})`); g2.addColorStop(1, `rgba(255,255,255,${0.35 + r() * 0.5})`); c.strokeStyle = g2; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(352 + (x - 352) * 0.45, 60); c.quadraticCurveTo(x, 40, x + (r() - 0.5) * 6, top); c.stroke(); } for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`; c.beginPath(); c.arc(326 + r() * 52, 4 + r() * 30, 0.5 + r() * 1.5, 0, 6.283); c.fill(); } c.restore();
      // fine mist: a soft clump with uneven density
      for (let i = 0; i < 26; i++) { const x = 416 + (r() - 0.5) * 30, y = 32 + (r() - 0.5) * 30, R = 6 + r() * 9, m2 = c.createRadialGradient(x, y, 0, x, y, R); m2.addColorStop(0, 'rgba(255,255,255,.17)'); m2.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = m2; c.fillRect(385, 1, 62, 62); }
    });
    const m = new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { map: { value: atlas }, camV: { value: this.camVel } },
      vertexShader: `uniform vec3 camV; attribute vec4 ip,ic,iv; varying vec2 u; varying vec4 c; varying float k; void main(){ k=iv.w; u=vec2((uv.x+k)*.125,uv.y); c=ic; vec4 mv=viewMatrix*vec4(ip.xyz,1.); float close=k>3.5?smoothstep(.5,2.6,-mv.z):1.; c.a*=close; vec2 q=position.xy*ip.w*(k==4.?.45+.55*close:1.); if(k==1.||k==4.){ vec3 vv=(viewMatrix*vec4(iv.xyz-(k==4.?camV*.8:vec3(0.)),0.)).xyz; vec2 d=normalize(vv.xy+1e-4); float l=1.+min(length(vv.xy)*(k==4.?.9:.9),k==4.?6.:9.); q=d*q.y*l+vec2(-d.y,d.x)*q.x; } else if(k==5.){ vec3 vv=(viewMatrix*vec4(iv.xyz-camV*.9,0.)).xyz; vec2 d=normalize(vv.xy+vec2(0.,.35)+1e-4); float l=1.+min(length(vv.xy)*.16,.9); q=d*q.y*l+vec2(d.y,-d.x)*q.x; } else { float s=sin(iv.x),o=cos(iv.x); q=vec2(q.x*o-q.y*s,q.x*s+q.y*o); if(k==2.) q.x*=.35+.65*abs(cos(iv.y)); } mv.xy+=q; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 u; varying vec4 c; varying float k; void main(){ vec4 m=texture2D(map,u); float a=m.a*c.a; if(k==2.&&m.a<.4) discard; if(a<.003) discard; bool add=k==1.||k==3.; gl_FragColor=vec4(c.rgb*(k==2.?m.rgb:vec3(1.))*a,add?0.:a); }` });
    this.mesh = new T.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.geo.instanceCount = 0;
  }
  emit(kind: FxKind, n: number, at: T.Vector3, o: { vel?: T.Vector3; spread?: number; up?: number; size?: [number, number]; life?: number; color?: number[]; alpha?: number; jitter?: number; gravity?: number; /** use vel as given instead of varying its strength */ exact?: boolean }) {
    for (let i = 0; i < n; i++) {
      if (this.live.length >= this.max) this.live.shift();
      const R = () => Math.random() - 0.5, sp = o.spread ?? 1, cs = o.color ?? [0xffffff], c = new T.Color(cs[Math.floor(Math.random() * cs.length)]); const k = KIND[kind]; if (k === 0 || k === 2) c.multiply(this.light);
      else if (k < 4) c.multiplyScalar(k === 1 ? 7 : 3.2);
      const v = new T.Vector3(R() * sp, Math.random() * (o.up ?? 1), R() * sp); if (o.vel) v.addScaledVector(o.vel, o.exact ? 0.94 + Math.random() * 0.12 : 0.6 + Math.random() * 0.6); const life = (o.life ?? 0.6) * (0.6 + Math.random() * 0.7), [s0, s1] = o.size ?? [0.1, 0.5], j = o.jitter ?? 0.1;
      this.live.push({ p: at.clone().add(new T.Vector3(R() * j, Math.random() * j * 0.5, R() * j)), v, life, max: life, s0, s1, c, a: o.alpha ?? 0.5, k, g: o.gravity ?? (k === 1 || WET(k) ? 9 : k === 6 ? 1.2 : k === 2 ? 2.6 : k === 3 ? 1.5 : -0.25), rot: Math.random() * 6.28, vr: R() * 9, drag: k === 1 ? 0.6 : WET(k) ? 0.9 : 2.2, y0: at.y });
    }
  }
  update(dt: number) {
    const { ip, ic, iv } = this.A; let n = 0, m = 0; this.fallen.length = 0;
    for (const q of this.live) { q.life -= dt; if (q.k === 4 && q.v.y < 0 && q.p.y < q.y0 - 0.06) { if (this.fallen.length < 4) this.fallen.push(q.p); continue; } if (q.life > 0) this.live[m++] = q; } this.live.length = m;
    for (const q of this.live) { q.v.y -= q.g * dt; q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.p.addScaledVector(q.v, dt); q.rot += q.vr * dt; const k = 1 - q.life / q.max; ip.setXYZW(n, q.p.x, q.p.y, q.p.z, q.s0 + (q.s1 - q.s0) * Math.sqrt(k)); ic.setXYZW(n, q.c.r, q.c.g, q.c.b, q.a * (q.k === 2 ? 1 : 1 - k * k) * Math.min(1, k * 12)); if (q.k === 1 || WET(q.k)) iv.setXYZW(n, q.v.x, q.v.y, q.v.z, q.k); else iv.setXYZW(n, q.rot, q.rot * 1.7, 0, q.k); n++; }
    this.geo.instanceCount = n; ip.needsUpdate = ic.needsUpdate = iv.needsUpdate = true;
  }
}
