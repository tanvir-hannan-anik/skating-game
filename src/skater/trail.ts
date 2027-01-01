import * as T from 'three';
import { U } from '../core/assets';
import { scrub } from '../core/safe';
import type { TrailId } from './wardrobe-items';
/** Style number in the shaders; half width of the ground strip at the board and at the tail; height of the two side curtains (0 = none); seconds the strip lingers. */
const STYLE: Record<TrailId, [number, number, number, number, number]> = { fire: [1, 0.13, 0.4, 0, 0.6], dragon: [7, 0.13, 0.42, 0.44, 0.6], stars: [2, 0.16, 0.7, 0, 0.75], light: [3, 0.15, 0.24, 0, 0.9], aurora: [4, 0.14, 0.42, 0.24, 0.7], frost: [5, 0.16, 0.75, 0, 0.95], bolt: [6, 0.16, 0.6, 0, 0.45] };
/** What flies off the board: [kind, puffs a second at full speed, seconds it lives, size, share of the rider's speed it keeps, rise, sideways spread]. Puffs keep most of the speed, so they stay in view behind the board instead of flashing past the camera. */
type Puff = [number, number, number, number, number, number, number];
const PUFFS: Record<TrailId, Puff[]> = {
  fire: [[0, 62, 0.5, 0.33, 0.8, 1.2, 0.55], [1, 46, 0.85, 0.03, 0.72, 2.1, 1.7], [2, 13, 0.95, 0.5, 0.74, 1.5, 0.5]],
  stars: [[0, 34, 0.75, 0.5, 0.78, 0.35, 0.7], [1, 58, 0.95, 0.12, 0.76, 0.9, 1.5]],
  light: [[1, 40, 0.5, 0.035, 0.7, 0.9, 1.6], [0, 16, 0.4, 0.34, 0.85, 0.15, 0.2]],
  dragon: [[1, 15, 0.7, 0.022, 0.72, 1.3, 1.5]],
  aurora: [[1, 6, 0.9, 0.03, 0.76, 0.35, 0.8]],
  frost: [[0, 26, 0.85, 0.46, 0.77, 0.45, 0.8], [1, 30, 1.1, 0.075, 0.76, 1, 1.4], [2, 46, 0.8, 0.42, 0, 0, 0.6]],
  bolt: [[0, 34, 0.13, 0.95, 0.86, 0, 0], [1, 60, 0.5, 0.028, 0.7, 1.9, 2.4], [2, 12, 0.3, 0.6, 0.86, 0.1, 0.2]],
};
const N = 34, MAX = 150, a = new T.Vector3(), up = new T.Vector3(), side = new T.Vector3(), fwd = new T.Vector3();
const NOISE = `float sq(float x){ return x*x; } float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15; }`;
/** What premium boards leave behind: a glowing strip that lies on the road along the path the board really took, and soft puffs, sparks, flakes or arcs thrown off its tail. */
export class Trail {
  mesh = new T.Group(); private strip: T.Mesh; private pts: { p: T.Vector3; s: T.Vector3; u: T.Vector3; t: number; k: number }[] = []; private pos: T.BufferAttribute; private inf: T.BufferAttribute; private st: (typeof STYLE)[TrailId]; private m: T.ShaderMaterial;
  private air: T.Mesh; private am: T.ShaderMaterial; private at: T.InstancedBufferAttribute[]; private next = 0; private owed: number[]; private last = 0; private busy = -9;
  constructor(private id: TrailId, ink: [string, string]) {
    this.st = STYLE[id]; const g = new T.BufferGeometry(), idx: number[] = [], tall = this.st[3] > 0; this.pos = new T.BufferAttribute(new Float32Array(N * 6 * 3), 3); this.inf = new T.BufferAttribute(new Float32Array(N * 6 * 4), 4); this.pos.setUsage(T.DynamicDrawUsage); this.inf.setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('inf', this.inf);
    for (let i = 0; i < N - 1; i++) for (let s = 0; s < (tall ? 3 : 1); s++) { const q = i * 6 + s * 2; idx.push(q, q + 1, q + 6, q + 1, q + 7, q + 6); } g.setIndex(idx); const c1 = { value: new T.Color(ink[0]) }, c2 = { value: new T.Color(ink[1]) };
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, ...(id === 'dragon' ? { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation } as const : { blending: T.AdditiveBlending } as const), polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7, uniforms: { t: U.time, c1, c2 }, defines: { KIND: this.st[0] },
      vertexShader: 'attribute vec4 inf; varying vec4 v; varying float near; void main(){ v=inf; vec4 mv=viewMatrix*vec4(position,1.); near=smoothstep(.5,1.6,-mv.z); gl_Position=projectionMatrix*mv; }',
      // v: age 0..1, across 0..1 (up the curtain on the sides), distance along the path in metres, strip (0 road, 1 and 2 curtains) + strength
      fragmentShader: `uniform float t; uniform vec3 c1,c2; varying vec4 v; varying float near; ${NOISE}
        vec2 cell(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); float d=length(g+vec2(h(i+g),h(i+g+31.))-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return vec2(a,b-a); }
        void main(){ float age=v.x, y=v.y, z=v.z, st=floor(v.w+.001), k=fract(v.w+.001)*1.02, fade=max(0.,1.-age)*(1.-age*.4)*k; vec3 c=vec3(0.); bool road=st<.5; float mid=clamp(1.-abs(y*2.-1.),0.,1.);
        #if KIND==1
          // the ground stays hot: a bright line that cools through orange to red, breaking into embers
          float hot=pow(mid,1.6)*(1.-age), n1=fb(vec2(z*5.,y*5.)), q=hot*(.55+.9*n1); c=mix(vec3(.5,.03,.0),mix(c1,vec3(1.,.42,.08),.4),smoothstep(.1,.45,q))*smoothstep(.04,.4,q)*1.15; c+=vec3(1.,.72,.28)*smoothstep(.5,.85,q)*1.6; c+=c2*step(.965,h(floor(vec2(z*24.,y*12.))))*(.5+.5*sin(t*9.+z*30.))*(1.-age)*mid*2.; c*=k;
        #elif KIND==7
          // the dragon: two low walls of fire, one along each side, so that the board between them stays in sight
          if(road){ c=c1*pow(mid,1.5)*.34*fade*(.5+.7*fb(vec2(z*3.,y*4.)))*smoothstep(.06,.3,age); }
          else { float f=fb(vec2(z*4.5,y*2.6-t*3.4)), q=clamp(f*1.55-y*1.25-age*.75+.12,0.,1.); c=(c1*1.9*smoothstep(.08,.45,q)+c2*2.*smoothstep(.4,.85,q))*k*smoothstep(0.,.1,age); c+=c2*2.4*step(.992,h(floor(vec2(z*26.,y*18.-t*12.))))*fade; }
        #elif KIND==2
          float d=fb(vec2(z*1.5-t*.25,y*2.2)), e=fb(vec2(z*3.1+9.,y*3.+t*.2)); c=mix(c1,c2,smoothstep(.3,.7,d))*smoothstep(.25,.8,e+mid*.4)*pow(mid,1.3)*1.05*fade; vec2 g=vec2(z*13.,y*8.), i=floor(g); float r=h(i); c+=mix(vec3(1.),c2,.3)*smoothstep(.16,.0,length(fract(g)-.5))*step(.86,r)*(.35+.65*pow(.5+.5*sin(t*(3.+r*6.)+r*60.),3.))*2.2*fade*smoothstep(.1,.5,mid);
        #elif KIND==3
          float l=abs(y-.2), r=abs(y-.8), run=pow(.5+.5*sin(z*3.2+t*11.),10.)*1.4+.75, soft=.0009; vec3 A=c1*(soft/(l*l+soft))*1.5+vec3(1.)*smoothstep(.034,.006,l)*1.5, B=c2*(soft/(r*r+soft))*1.5+vec3(1.)*smoothstep(.034,.006,r)*1.5; c=(A+B)*run*fade; c+=mix(c1,c2,smoothstep(.1,.9,y))*.2*pow(mid,.7)*fade;
        #elif KIND==4
          if(road) c=mix(c1,c2,.5+.5*sin(z*.5+t*.5))*pow(mid,1.6)*.3*fade*(.7+.5*n(vec2(z*1.4,y*2.+t*.3)));
          else { float soft=n(vec2(z*.8-t*.3,st*7.3)); c=mix(c1,c2,clamp(y*.8+soft*.5-.1,0.,1.))*smoothstep(0.,.12,y)*sq(max(0.,1.-y))*(.45+.55*soft)*.62*fade*smoothstep(0.,.14,age); }
        #elif KIND==5
          vec2 q=cell(vec2(z*3.1,y*2.6)), w=cell(vec2(z*8.3+4.,y*6.7)); float grow=smoothstep(.0,.05,age), edge=smoothstep(.02,.4,mid-.5*n(vec2(z*4.,2.))*(.4+age)); c=(c1*.3*(.6+.6*n(vec2(z*6.,y*5.)))+vec3(.82,.95,1.)*(smoothstep(.07,.0,q.y)*.95+smoothstep(.06,.0,w.y)*.4))*edge*grow*fade; c+=vec3(1.)*step(.975,h(floor(vec2(z*30.,y*16.))))*(.3+.7*sin(t*8.+z*40.))*edge*fade*1.4;
        #else
          float s=floor(t*15.), fl=.55+.45*h(vec2(s,2.)); c=c2*pow(mid,1.8)*.5*fade*fl; for(int i=0;i<3;i++){ float o=float(i)*13.7, p=.5+(n(vec2(z*2.1+o,s*1.7+o))-.5)*.8+(n(vec2(z*7.+o,s+o))-.5)*.34+(n(vec2(z*23.+o,s))-.5)*.1, d=abs(y-p), on=step(.42,h(vec2(s+o,floor(z*.5)))); c+=(mix(c1,c2,.4)*.0022/(d*d+.0022)*.8+vec3(.92,.95,1.)*smoothstep(.03,.0,d)*1.9)*on*fade*(i==0?1.:.55); }
        #endif
        c*=near; ${scrub('c')} if(max(c.r,max(c.g,c.b))<.004) discard;
        #if KIND==7
          gl_FragColor=vec4(c,clamp(max(c.r,c.g)*.85,0.,.92)); // covers what is behind it, so fire stays orange over blue water and white clouds
        #else
          gl_FragColor=vec4(c,1.);
        #endif
        }` });
    this.strip = new T.Mesh(g, this.m); this.strip.frustumCulled = false; this.strip.renderOrder = 19; this.strip.name = 'trail'; this.strip.layers.enable(1); this.strip.visible = false;
    // --- the puffs move by themselves on the graphics chip; the processor only writes the new ones
    const ig = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(2, 2); ig.index = quad.index; ig.setAttribute('position', quad.attributes.position); this.at = [3, 3, 4, 1].map((n) => { const b = new T.InstancedBufferAttribute(new Float32Array(MAX * n), n); b.setUsage(T.DynamicDrawUsage); return b; }); this.at[2].array.fill(-99); ['iP', 'iV', 'iA', 'iK'].forEach((n, i) => ig.setAttribute(n, this.at[i])); ig.instanceCount = MAX;
    this.am = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, uniforms: { t: U.time, c1, c2 }, defines: { KIND: id === 'dragon' ? 1 : this.st[0] },
      vertexShader: `attribute vec3 iP,iV; attribute vec4 iA; attribute float iK; uniform float t; varying vec2 u; varying vec4 q; varying float near;
        void main(){ float el=t-iA.x, age=el/iA.y; u=position.xy; q=vec4(age,iK,iA.w,el); if(age<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float drag=1.7, go=(1.-exp(-drag*el))/drag, s=iA.z; vec3 p=iP; vec4 mv; vec3 vc=(viewMatrix*vec4(iV,0.)).xyz;
        #if KIND==6
          if(iK<.5){ p+=normalize(iV+1e-5)*0.; vec3 A=(viewMatrix*vec4(iP,1.)).xyz; vec3 d=vc; vec3 sd=normalize(cross(d,A)+1e-5); mv=vec4(A+d*(position.x*.5)+sd*position.y*.3*s,1.); near=smoothstep(.5,1.6,-mv.z); gl_Position=projectionMatrix*mv; return; }
        #endif
          p+=iV*go; float w=iA.w*6.283;
        #if KIND==1
          if(iK<.5) s*=.5+1.05*pow(age,.6); else if(iK>1.5) s*=.7+1.8*age; else { p.y-=el*el*1.1; p.x+=sin(el*11.+w)*.05; p.z+=cos(el*9.+w)*.05; }
        #elif KIND==2
          if(iK<.5) s*=.6+1.3*age; else { p.y+=sin(el*3.+w)*.06; s*=(.45+.9*fract(iA.w*7.))*smoothstep(0.,.12,age); }
        #elif KIND==5
          if(iK<.5) s*=.6+1.5*age; else if(iK<1.5){ p.y-=el*el*.55; p.x+=sin(el*3.+w)*.1; } else p.y+=0.;
        #else
          if(iK>.5&&iK<1.5) p.y-=el*el*(KIND==4?.0:2.2); else s*=.8+.8*age;
        #endif
          p.y=max(p.y,iP.y-.03); mv=viewMatrix*vec4(p,1.); vec2 o=position.xy;
        #if KIND==5
          if(iK>1.5){ vec3 upv=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; float tall=s*(.5+1.1*fract(iA.w*9.))*smoothstep(0.,.13,age)*(1.-smoothstep(.72,1.,age)*.6); mv.xyz+=vec3(o.x*s*.2,0.,0.)+(upv+vec3((fract(iA.w*5.)-.5)*.7,0.,0.))*(o.y*.5+.5)*tall; near=smoothstep(.5,1.5,-mv.z); gl_Position=projectionMatrix*mv; return; }
        #endif
          bool dart=iK>.5&&iK<1.5&&(KIND==1||KIND==3||KIND==6); if(dart){ vec2 d=vc.xy-vec2(0.,el*3.); float l=length(d); d=l>.01?d/l:vec2(0.,1.); mv.xy+=(d*o.y*(1.+min(l,4.)*.9)+vec2(-d.y,d.x)*o.x)*s; }
          else { float r=w+(iK<.5?age*1.2:el*1.6)*(iA.w>.5?1.:-1.); if(KIND==1&&iK<.5) r=(iA.w-.5)*.9; mat2 R=mat2(cos(r),-sin(r),sin(r),cos(r)); mv.xy+=R*(o*(KIND==1&&iK<.5?vec2(.78,1.25):vec2(1.)))*s; }
          near=smoothstep(.55,2.1,-mv.z); gl_Position=projectionMatrix*mv; vec4 fr=projectionMatrix*vec4(mv.xy,min(mv.z+.9,-.31),1.); gl_Position.z=fr.z/fr.w*gl_Position.w; }`,
      fragmentShader: `uniform float t; uniform vec3 c1,c2; varying vec2 u; varying vec4 q; varying float near; ${NOISE}
        void main(){ float age=q.x,k=q.y,sd=q.z*40.,d=length(u),al=0.; vec3 c=vec3(0.);
        #if KIND==1
          if(k<.5){ // a tongue of flame: a soft drop eaten away from the edges and the top by rising noise
            vec2 p=u*vec2(1.,.8)+vec2(0.,.12); float nn=fb(p*1.9+vec2(sd,sd*1.7-q.w*3.4)); p.x+=(nn-.5)*.7*(u.y*.5+.6); float body=1.-length(p*vec2(1.25+.45*u.y,1.)); float f=body*1.35+(nn-.5)*1.25-age*1.05; float m=smoothstep(.0,.34,f); float heat=clamp(f*1.05-age*.28,0.,1.);
            c=mix(vec3(.55,.035,.0),vec3(1.,.27,.02),smoothstep(.03,.28,heat)); c=mix(c,vec3(1.,.64,.14),smoothstep(.24,.55,heat)); c=mix(c,vec3(1.,.93,.66),smoothstep(.7,1.05,heat)); c=mix(c,c*mix(vec3(1.),c1*1.6+.15,.35),.6)*m*(1.02-age*.35); al=m*.62*(1.-age*.5); }
          else if(k<1.5){ float g=smoothstep(1.,.0,d); c=(mix(c2,vec3(1.,.85,.5),.5)*g*g*2.6+vec3(1.)*smoothstep(.4,.0,d))*(1.-age)*(.55+.45*sin(q.w*38.+sd)); }
          else { float s=smoothstep(1.,.15,d+(fb(u*1.6+sd+q.w*.7)-.5)*1.1)*smoothstep(0.,.35,age)*(1.-age); al=s*.2; c=mix(vec3(.05,.035,.04),vec3(.5,.12,.03),(1.-age)*.45)*al; }
        #elif KIND==2
          if(k<.5){ float f=fb(u*1.5+sd+q.w*.35), s=smoothstep(1.,.0,d+(f-.5)*.9); s*=s*(1.-age)*smoothstep(0.,.18,age); c=mix(c1,c2,smoothstep(.35,.65,fb(u*1.1+sd*2.)))*s*.62; al=s*.08; }
          else { float tw=.3+.7*sq(.5+.5*sin(q.w*(6.+fract(sd)*9.)+sd)), arm=.035/(abs(u.x)*abs(u.y)*22.+d*d*1.4+.035); float s=arm*smoothstep(1.,.35,d); c=(mix(c2,vec3(1.),.55)*s*1.25+vec3(1.)*smoothstep(.2,.0,d)*1.6)*tw*(1.-age*age); }
        #elif KIND==3
          if(k<.5){ float s=pow(max(0.,1.-d),2.2)*(1.-age); c=mix(c1,c2,fract(sd))*s*.35; } else { float s=smoothstep(1.,.0,abs(u.x))*smoothstep(1.,.2,abs(u.y)); c=(mix(fract(sd)>.5?c1:c2,vec3(1.),.35)*s*2.2+vec3(1.)*s*s)*(1.-age); }
        #elif KIND==4
          float g=max(0.,1.-d); c=(mix(c1,c2,fract(sd))*sq(g)*1.6+vec3(1.)*smoothstep(.25,.0,d))*(1.-age)*smoothstep(0.,.15,age)*(.5+.5*sin(q.w*7.+sd));
        #elif KIND==5
          if(k<.5){ float s=smoothstep(1.,.0,d+(fb(u*1.4+sd+q.w*.5)-.5)*1.)*(1.-age)*smoothstep(0.,.2,age); al=s*.3; c=mix(vec3(.72,.86,.98),c1,.3)*al*1.25; }
          else if(k<1.5){ float an=atan(u.y,u.x), se=1.0472, w=abs(mod(an+se*.5,se)-se*.5); vec2 p=vec2(cos(w),sin(w))*d; float l=smoothstep(.075,.02,p.y)*step(p.x,.94); for(int i=0;i<3;i++){ float b=.34+float(i)*.22; vec2 e=p-vec2(b,0.); float al2=dot(e,vec2(.62,.78)), pe=abs(dot(e,vec2(-.78,.62))); l=max(l,smoothstep(.06,.015,pe)*step(0.,al2)*step(al2,.3-float(i)*.06)); } l=max(l,smoothstep(.16,.1,d)); float s=l*(1.-age*age); c=vec3(.9,.97,1.)*s*1.35; al=s*.45; c+=c1*sq(max(0.,1.-d))*.4*(1.-age); }
          else { float y=u.y*.5+.5, w=(1.-y)*.95+.02, in1=smoothstep(w,w-.12,abs(u.x)); float fac=u.x+(y-.5)*.35>0.?1.:.55; float s=in1*(1.-smoothstep(.7,1.,age)); vec3 ice=mix(c1*.75,vec3(.93,.98,1.),y*.55+.2)*fac; ice+=vec3(1.)*smoothstep(.09,.0,abs(u.x+(y-.5)*.35))*.7+vec3(1.)*smoothstep(.12,.0,abs(abs(u.x)-w+.05))*.45; al=s*.62; c=ice*s*.95; }
        #else
          if(k<.5){ float s=floor(t*24.)+sd, x=u.x*2.2+sd, e=1.-u.x*u.x; float y=((n(vec2(x*1.6,s))-.5)*1.1+(n(vec2(x*5.,s+3.))-.5)*.5+(n(vec2(x*15.,s+5.))-.5)*.16)*e; float dd=abs(u.y-y), fk=y+(u.x-.1)*(n(vec2(s,3.))-.5)*2.2, d2=abs(u.y-fk)+step(u.x,.1)*9.; float on=e*(1.-age*age); c=(mix(c1,vec3(.7,.8,1.),.35)*(.0035/(dd*dd+.0035))*1.1+vec3(1.)*smoothstep(.045,.0,dd)*3.)*on; c+=(c2*(.002/(d2*d2+.002))*.7+vec3(1.)*smoothstep(.03,.0,d2)*1.2)*on*(1.-u.x); }
          else if(k<1.5){ float s=smoothstep(1.,.0,abs(u.x))*smoothstep(1.,.1,abs(u.y)); c=(mix(c1,vec3(1.),.45)*s*2.4+vec3(1.)*s*s)*(1.-age)*(.6+.4*sin(q.w*60.+sd)); }
          else { float s=sq(max(0.,1.-d))*(1.-age); c=mix(c1,c2,.5)*s*.5*(.4+.6*h(vec2(floor(t*20.),sd))); }
        #endif
          c*=near; al=clamp(al*near,0.,1.); ${scrub('c')} if(max(al,max(c.r,max(c.g,c.b)))<.004) discard; gl_FragColor=vec4(c,al); }` });
    this.air = new T.Mesh(ig, this.am); this.air.frustumCulled = false; this.air.renderOrder = 20; this.air.name = 'trail'; this.air.layers.enable(1); this.air.visible = false; this.owed = PUFFS[id].map(() => 0); this.mesh.add(this.strip, this.air);
  }
  private dist = 0;
  private toss(dt: number, root: T.Object3D, speed: number) {
    const now = U.time.value, k = Math.min(1, (speed - 1.2) / 9), [P, V, A, K] = this.at; fwd.set(0, 0, 1).applyQuaternion(root.quaternion); let made = false;
    PUFFS[this.id].forEach(([kind, rate, life, size, keep, rise, spread], i) => {
      this.owed[i] = Math.min(6, this.owed[i] + rate * dt * (0.35 + 0.65 * k)); while (this.owed[i] >= 1) { this.owed[i]--; made = true; const j = this.next; this.next = (j + 1) % MAX; const r = Math.random, back = -0.16 - r() * 0.3, sx = r() - 0.5;
        a.copy(root.position).addScaledVector(fwd, back - r() * speed * dt).addScaledVector(side, sx * 0.17).addScaledVector(up, 0.05 + r() * 0.05); let vx = sx * 2 * spread, vy = rise * (0.6 + r() * 0.8), vz = speed * keep * (0.92 + r() * 0.12);
        if (this.id === 'bolt' && kind === 0) { a.addScaledVector(fwd, -r() * 0.9).addScaledVector(up, r() * 0.3); vz = -(0.7 + r() * 1.2); vx = (r() - 0.5) * 1.5; vy = (r() - 0.35) * 0.9; } if (this.id === 'frost' && kind === 2) { a.addScaledVector(fwd, -0.25).addScaledVector(side, Math.sign(sx) * (0.08 + r() * 0.3)).addScaledVector(up, -0.06); vx = vy = vz = 0; }
        P.setXYZ(j, a.x, a.y, a.z); a.set(0, 0, 0).addScaledVector(fwd, vz).addScaledVector(side, vx).addScaledVector(up, vy); if (this.id !== 'bolt' || kind) a.addScaledVector(fwd, 0); V.setXYZ(j, a.x, a.y, a.z); A.setXYZW(j, now - r() * dt, life * (0.75 + r() * 0.5), size * (0.75 + r() * 0.5) * (kind ? 1 : 0.6 + 0.4 * k), r()); K.setX(j, kind); }
    }); if (made) { this.busy = now; for (const b of this.at) b.needsUpdate = true; }
  }
  /** root: rider position and orientation; on: laying a trail right now */
  update(dt: number, root: T.Object3D, speed: number, on: boolean) {
    const P = this.pts, life = this.st[4]; for (const q of P) q.t += dt; while (P.length && P[P.length - 1].t > life) P.pop(); up.set(0, 1, 0).applyQuaternion(root.quaternion); side.set(1, 0, 0).applyQuaternion(root.quaternion); a.set(0, 0.012, -0.24).applyQuaternion(root.quaternion).add(root.position); const last = P[0], gap = last ? last.p.distanceTo(a) : 1; if (gap > 5) P.length = 0;
    if (on && speed > 1.2 && dt > 0) { const k = Math.min(1, (speed - 1.2) / 6); if (!P.length || (P[1] ? P[1].p.distanceTo(a) : 1) > Math.max(0.22, (speed * life) / (N - 4))) { this.dist += Math.min(gap, 2); P.unshift({ p: a.clone(), s: side.clone(), u: up.clone(), t: 0, k }); if (P.length > N) P.pop(); } else { P[0].p.copy(a); P[0].s.copy(side); P[0].u.copy(up); P[0].t = 0; P[0].k = k; } if (dt < 0.1) this.toss(dt, root, speed); }
    this.air.visible = U.time.value - this.busy < 1.6 && U.time.value >= this.last; this.last = U.time.value - 0.5; this.strip.visible = P.length > 1; if (!this.strip.visible) return; const [, w0, w1, tall] = this.st; let z = this.dist; const X = this.pos, I = this.inf, tm = U.time.value;
    for (let i = 0; i < N; i++) { const q = P[Math.min(i, P.length - 1)], age = i >= P.length ? 1 : Math.min(1, q.t / life), w = w0 + (w1 - w0) * Math.sqrt(age), hgt = tall * (0.3 + 0.7 * Math.min(1, age * 9)), dead = i >= P.length ? 0 : q.k * 0.96; if (i && i < P.length) z -= q.p.distanceTo(P[i - 1].p);
      for (let s = 0; s < 3; s++) for (let e = 0; e < 2; e++) { const j = i * 6 + s * 2 + e; a.copy(q.p); if (s === 0) a.addScaledVector(q.s, (e ? 1 : -1) * w * 1.5); else { const d = s === 1 ? 1 : -1, fold = tall ? (Math.sin(z * 2.3 + tm * 2.1 + s * 2) * 0.13 + Math.sin(z * 5.1 - tm * 1.3) * 0.05) * (e ? 1.5 : 0.7) * Math.min(1, age * 6) : 0; a.addScaledVector(q.s, d * (w + (e ? hgt * 0.3 : 0)) + fold); if (e) a.addScaledVector(q.u, hgt); } X.setXYZ(j, a.x, a.y, a.z); I.setXYZW(j, age, e, z, s + dead); } }
    X.needsUpdate = I.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); for (const m of [this.strip, this.air]) m.geometry.dispose(); this.m.dispose(); this.am.dispose(); }
}
