import * as T from 'three';
import { U } from '../core/assets';
import type { TrailId } from './wardrobe-items';
/** Style number in the shader, half width at the board and at the tail, height of the two side curtains, seconds it lingers. */
const STYLE: Record<TrailId, [number, number, number, number, number]> = { fire: [1, 0.12, 0.44, 0.5, 0.6], stars: [2, 0.16, 0.8, 0.36, 0.75], light: [3, 0.13, 0.2, 0.1, 0.8], aurora: [4, 0.16, 0.95, 0.9, 0.95], frost: [5, 0.16, 0.85, 0.2, 0.9], bolt: [6, 0.18, 0.85, 0.42, 0.5] };
const N = 34, a = new T.Vector3(), up = new T.Vector3(), side = new T.Vector3();
/** Light left behind by premium boards: a strip on the road between two leaning curtains, following the path the board really took, jumps included. */
export class Trail {
  mesh: T.Mesh; private pts: { p: T.Vector3; s: T.Vector3; u: T.Vector3; t: number; k: number }[] = []; private pos: T.BufferAttribute; private inf: T.BufferAttribute; private st: (typeof STYLE)[TrailId]; private m: T.ShaderMaterial;
  constructor(id: TrailId, ink: [string, string]) {
    this.st = STYLE[id]; const g = new T.BufferGeometry(), idx: number[] = []; this.pos = new T.BufferAttribute(new Float32Array(N * 6 * 3), 3); this.inf = new T.BufferAttribute(new Float32Array(N * 6 * 4), 4); this.pos.setUsage(T.DynamicDrawUsage); this.inf.setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('inf', this.inf);
    for (let i = 0; i < N - 1; i++) for (let s = 0; s < 3; s++) { const q = i * 6 + s * 2; idx.push(q, q + 1, q + 6, q + 1, q + 7, q + 6); } g.setIndex(idx);
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7, uniforms: { t: U.time, c1: { value: new T.Color(ink[0]) }, c2: { value: new T.Color(ink[1]) } }, defines: { KIND: this.st[0] },
      vertexShader: 'attribute vec4 inf; varying vec4 v; varying float near; void main(){ v=inf; vec4 mv=viewMatrix*vec4(position,1.); near=smoothstep(.6,1.7,-mv.z); gl_Position=projectionMatrix*mv; }',
      // v: age 0..1, across 0..1 (up the curtain on the sides), distance along the path in metres, strip (0 road, 1 and 2 curtains) + strength
      fragmentShader: `uniform float t; uniform vec3 c1,c2; varying vec4 v; varying float near;
        float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15; }
        vec2 cell(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); float d=length(g+vec2(h(i+g),h(i+g+31.))-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return vec2(a,b-a); }
        float star(vec2 p,float s){ vec2 g=p*s,i=floor(g),f=fract(g)-.5; float r=h(i); if(r<.72) return 0.; f-=(vec2(h(i+3.),h(i+9.))-.5)*.5; float tw=.4+.6*sin(t*(5.+r*9.)+r*50.); float q=max(0.,.09/(abs(f.x)*9.+abs(f.y)*1.4+.05)-.12)+max(0.,.09/(abs(f.y)*9.+abs(f.x)*1.4+.05)-.12); return q*max(tw,0.); }
        void main(){ float age=v.x, y=v.y, z=v.z, st=floor(v.w+.001), k=fract(v.w+.001)*1.02, fade=(1.-age)*k; vec3 c=vec3(0.); bool road=st<.5; float mid=1.-abs(y*2.-1.);
        #if KIND==1
          if(road){ float e=pow(mid,1.5); c=c1*e*.8*fade*(.6+.6*fb(vec2(z*3.,y*4.))); } else { float f=fb(vec2(z*4.5,y*2.6-t*3.4)); float q=clamp(f*1.55-y*1.25-age*.75+.12,0.,1.); c=(c1*1.9*smoothstep(.08,.45,q)+c2*2.*smoothstep(.4,.85,q))*k; c+=c2*3.*step(.992,h(floor(vec2(z*26.,y*18.-t*12.))))*fade; }
        #elif KIND==2
          float d=fb(vec2(z*1.7-t*.4,y*2.+st*5.)); c=mix(c1,c2,d)*pow(road?mid:1.-y,1.6)*.75*fade*d*1.5; c+=mix(vec3(1.),c2,.35)*star(vec2(z,y*(road?1.1:.45)+st*3.),road?6.:7.)*2.*fade;
        #elif KIND==3
          if(road){ float l=smoothstep(.13,.0,abs(y-.12)), r=smoothstep(.13,.0,abs(y-.88)); float p=.65+.35*pow(.5+.5*sin(z*5.+t*14.),6.)*2.; c=(c1*l+c2*r)*2.5*p*fade+mix(c1,c2,y)*.28*fade; c+=vec3(1.)*(smoothstep(.045,.0,abs(y-.12))+smoothstep(.045,.0,abs(y-.88)))*1.4*fade; } else c=(st<1.5?c1:c2)*pow(1.-y,2.)*.9*fade;
        #elif KIND==4
          if(road) c=mix(c1,c2,.5+.5*sin(z*.8+t))*pow(mid,1.4)*.5*fade; else { float w=n(vec2(z*1.3-t*.9,st*7.)); float ray=.45+.55*n(vec2(z*11.+t*1.2,st*3.)); float b=smoothstep(0.,.1,y)*pow(1.-y,1.5+w); c=mix(c1,c2,clamp(y*1.5+w*.5-.2,0.,1.))*b*ray*2.3*fade*smoothstep(0.,.09,age+.05); }
        #elif KIND==5
          vec2 q=cell(vec2(z*3.4,y*2.4+st*4.)); float grow=smoothstep(.0,.07,age); if(road){ float edge=smoothstep(.0,.25,mid-.35*n(vec2(z*5.,st))); c=(c1*.45+vec3(.9,1.,1.)*smoothstep(.09,.02,q.y)*1.5)*edge*grow*fade; c+=vec3(1.)*star(vec2(z,y),9.)*fade; } else { float sp=step(y,.35+.65*h(vec2(floor(z*9.),st)))*smoothstep(.5,.1,abs(fract(z*9.)-.5)+y*.32); c=mix(c1,vec3(1.),.4)*sp*grow*1.2*fade; }
        #else
          float s=floor(t*18.); for(int i=0;i<2;i++){ float o=float(i)*13.+st*5.; float p=.5+(n(vec2(z*2.6+o,s+o))-.5)*.95+(n(vec2(z*9.+o,s))-.5)*.35; float d=abs(y-p); float on=step(.35,h(vec2(s+o,floor(z*.4)))); c+=(c1*.05/(d+.03)*.8+vec3(1.)*smoothstep(.045,.0,d)*2.4)*on*fade; } if(road) c+=c2*pow(mid,2.)*.35*fade;
        #endif
        c*=near; if(max(c.r,max(c.g,c.b))<.004) discard; gl_FragColor=vec4(c,1.); }` });
    this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.name = 'trail'; this.mesh.layers.enable(1); this.mesh.visible = false;
  }
  private dist = 0;
  /** root: rider position and orientation; on: laying a trail right now */
  update(dt: number, root: T.Object3D, speed: number, on: boolean) {
    const P = this.pts, life = this.st[4]; for (const q of P) q.t += dt; while (P.length && P[P.length - 1].t > life) P.pop(); a.set(0, 0.012, -0.24).applyQuaternion(root.quaternion).add(root.position); const last = P[0], gap = last ? last.p.distanceTo(a) : 1; if (gap > 5) P.length = 0;
    if (on && speed > 1.2 && dt > 0) { up.set(0, 1, 0).applyQuaternion(root.quaternion); side.set(1, 0, 0).applyQuaternion(root.quaternion); const k = Math.min(1, (speed - 1.2) / 6); if (!P.length || (P[1] ? P[1].p.distanceTo(a) : 1) > Math.max(0.22, (speed * life) / (N - 4))) { this.dist += Math.min(gap, 2); P.unshift({ p: a.clone(), s: side.clone(), u: up.clone(), t: 0, k }); if (P.length > N) P.pop(); } else { P[0].p.copy(a); P[0].s.copy(side); P[0].u.copy(up); P[0].t = 0; P[0].k = k; } }
    this.mesh.visible = P.length > 1; if (!this.mesh.visible) return; const [, w0, w1, tall] = this.st; let z = this.dist; const X = this.pos, I = this.inf;
    for (let i = 0; i < N; i++) { const q = P[Math.min(i, P.length - 1)], age = i >= P.length ? 1 : Math.min(1, q.t / life), w = w0 + (w1 - w0) * Math.sqrt(age), hgt = tall * (0.3 + 0.7 * Math.min(1, age * 9)), dead = i >= P.length ? 0 : q.k * 0.96; if (i && i < P.length) z -= q.p.distanceTo(P[i - 1].p);
      for (let s = 0; s < 3; s++) for (let e = 0; e < 2; e++) { const j = i * 6 + s * 2 + e; a.copy(q.p); if (s === 0) a.addScaledVector(q.s, (e ? 1 : -1) * w * 1.5); else { const d = s === 1 ? 1 : -1; a.addScaledVector(q.s, d * (w + (e ? hgt * 0.42 : 0))); if (e) a.addScaledVector(q.u, hgt); } X.setXYZ(j, a.x, a.y, a.z); I.setXYZW(j, age, e, z, s + dead); } }
    X.needsUpdate = I.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.m.dispose(); }
}
