import * as T from 'three';
import { EffectComposer, RenderPass, EffectPass, Effect, Pass, BloomEffect, SMAAEffect, SMAAPreset, FXAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, EffectAttribute, BlendFunction, DepthOfFieldEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { THIN } from './mirror';
import { bufferType, scrub } from './safe';
import { keepColours } from './display';
import type { Quality } from './quality';
import type { SunLight } from 'three/examples/jsm/lights/SunLight.js';

/** Radial motion blur that leaves the skater sharp; falls back to a light unsharp mask when still. */
class SpeedEffect extends Effect {
  constructor() {
    super('Speed', `uniform float amount; uniform vec2 focus; uniform float sharp;
      void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){
        vec2 d=uv-focus; d.x*=aspect; float r=length(d); float m=smoothstep(.2,.85,r)*amount;
        vec2 px=texelSize; 
        if(m<.003){ vec3 b=(texture2D(inputBuffer,uv+vec2(px.x,0.)).rgb+texture2D(inputBuffer,uv-vec2(px.x,0.)).rgb+texture2D(inputBuffer,uv+vec2(0.,px.y)).rgb+texture2D(inputBuffer,uv-vec2(0.,px.y)).rgb)*.25;
          vec3 k=clamp(i.rgb-b,vec3(-.12),vec3(.12)); o=vec4(max(i.rgb+k*sharp,0.),i.a); ${scrub('o')} return; }
        vec2 st=(uv-focus)*m*.062; float j=fract(sin(dot(uv,vec2(12.9898,78.233)))*43758.5453)-.5; vec3 c=vec3(0.);
        for(int n=0;n<SAMPLES;n++){ c+=min(texture2D(inputBuffer,uv-st*((float(n)+j)/float(SAMPLES))).rgb,vec3(12.)); }
        o=vec4(c/float(SAMPLES),i.a); ${scrub('o')} }`, {
      attributes: EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, defines: new Map([['SAMPLES', '9']]),
      uniforms: new Map<string, T.Uniform>([['amount', new T.Uniform(0)], ['focus', new T.Uniform(new T.Vector2(0.5, 0.45))], ['sharp', new T.Uniform(0.45)]]),
    });
  }
}
/** Split-tone grade applied after tone mapping. */
class GradeEffect extends Effect {
  constructor() {
    super('Grade', `uniform vec3 lo,hi; uniform float sat,con,hurt;
      void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){
        vec3 c=sqrt(max(i.rgb,0.)); c=mix(c,c*c*(3.-2.*c),con); float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(l),c,sat); c*=mix(lo,hi,smoothstep(.05,.75,l));
        c=mix(c,vec3(l)*vec3(1.1,.85,.8),hurt*.5); c+=(fract(sin(dot(uv*resolution,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
        o=vec4(c*c,i.a); }`, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, T.Uniform>([['lo', new T.Uniform(new T.Vector3(1, 1, 1))], ['hi', new T.Uniform(new T.Vector3(1, 1, 1))], ['sat', new T.Uniform(1.08)], ['con', new T.Uniform(0.25)], ['hurt', new T.Uniform(0)]]),
    });
  }
}
/** Volumetric light: marches the view ray through the sun's shadow map at quarter resolution, so beams really are cut by branches and girders. */
class ShaftPass extends Pass {
  rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false }); private m: T.ShaderMaterial;
  constructor(private cam: T.PerspectiveCamera, private light: SunLight, sun: T.Vector3, steps: number) {
    super('ShaftPass'); this.needsSwap = false; this.needsDepthTexture = true;
    this.m = new T.ShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, defines: { STEPS: steps }, uniforms: { tD: { value: null }, tS: { value: null }, inv: { value: new T.Matrix4() }, sm0: { value: new T.Matrix4() }, sm1: { value: new T.Matrix4() }, split: { value: new T.Vector2() }, fwd: { value: new T.Vector3() }, eye: { value: new T.Vector3() }, sun: { value: sun }, base: { value: 0 }, t: { value: 0 } },
      vertexShader: 'out vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: `precision highp float; precision highp sampler2DShadow; in vec2 u; out vec4 o; uniform sampler2D tD; uniform sampler2DShadow tS; uniform mat4 inv,sm0,sm1; uniform vec2 split; uniform vec3 fwd; uniform vec3 eye,sun; uniform float base;
        void main(){ float z=texture(tD,u).r; vec4 p=inv*vec4(vec3(u,z)*2.-1.,1.); vec3 w=p.xyz/p.w, d=w-eye; float L=min(length(d),85.); d=normalize(d); float st=L/float(STEPS); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float a=0.,g=0.;
          for(int i=0;i<STEPS;i++){ float q=(float(i)+j)*st; vec3 x=eye+d*q; float vz=dot(x-eye,fwd); vec4 c=(vz<split.x?sm0:sm1)*vec4(x,1.); vec3 s=c.xyz/c.w; float in1=step(vz,split.y); float lit=mix(.55,texture(tS,vec3(s.xy,s.z-.0012)),in1); float h=exp(-max(x.y-base,0.)*.055); a+=lit*h*st; }
          float c=dot(d,sun); g=.12+.88*pow(max(c,0.),5.)+.2*max(c,0.); o=vec4(vec3((1.-exp(-a*.02))*g),1.); }` });
    this.fullscreenMaterial = this.m;
  }
  setDepthTexture(t: T.Texture) { this.m.uniforms.tD.value = t; }
  setSize(w: number, h: number) { this.rt.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); }
  render(r: T.WebGLRenderer) { const map = this.light.shadow.map, u = this.m.uniforms; if (!map?.depthTexture) return; u.tS.value = map.depthTexture; const sh = this.light.shadow as any; u.sm0.value.copy(sh.getMatrix(0)); u.sm1.value.copy(sh.getMatrix(1)); u.split.value.set(sh._cascadeData[0].y, sh._cascadeData[1].y); this.cam.getWorldDirection(u.fwd.value); u.inv.value.copy(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse).invert(); u.eye.value.copy(this.cam.position); u.base.value = this.cam.position.y - 6; r.setRenderTarget(this.rt); r.render(this.scene, this.camera); }
}
class ShaftFx extends Effect { constructor(t: T.Texture, col: T.Color, k: number) { super('Shafts', `uniform sampler2D tex; uniform vec3 col; uniform float k; void mainImage(const in vec4 i,const in vec2 uv,out vec4 o){ vec2 p=texelSize*3.; float s=(texture2D(tex,uv).r*2.+texture2D(tex,uv+vec2(p.x,p.y*.4)).r+texture2D(tex,uv-vec2(p.x,p.y*.4)).r+texture2D(tex,uv+vec2(-p.x*.4,p.y)).r+texture2D(tex,uv-vec2(-p.x*.4,p.y)).r)/6.; o=vec4(i.rgb+col*s*k,i.a); }`, { blendFunction: BlendFunction.SRC, uniforms: new Map<string, T.Uniform>([['tex', new T.Uniform(t)], ['col', new T.Uniform(col)], ['k', new T.Uniform(k)]]) }); } }
export interface Grade { lo: [number, number, number]; hi: [number, number, number]; sat: number; con: number; bloom: number; exposure: number; ao: number }

export class Post {
  private ao?: any; private shaftPass?: ShaftPass; private shaftFx?: ShaftFx; private shaftK = 0; private dof?: DepthOfFieldEffect; private dofPass?: EffectPass; readonly focus = new T.Vector3();
  /** Switch costly passes on or off without recompiling anything. */
  dials(ao: boolean, shafts: boolean) { if (this.ao) this.ao.enabled = ao; if (this.shaftPass) { this.shaftPass.enabled = shafts; this.shaftFx!.uniforms.get('k')!.value = shafts ? this.shaftK : 0; } }
  /** Depth of field for menus and finishes only; play stays sharp. */
  blurDepth(at: T.Vector3 | null) { if (!this.dofPass) return; this.dofPass.enabled = !!at; if (at) this.focus.copy(at); }
  composer: EffectComposer; private sharp = 0.22;
  private speedFx = new SpeedEffect(); private gradeFx = new GradeEffect();
  constructor(private r: T.WebGLRenderer, scene: T.Scene, private cam: T.PerspectiveCamera, q: Quality, g: Grade, sunDir: T.Vector3, light: SunLight, shafts: number, glow: [number, number, number]) {
    r.toneMapping = T.NoToneMapping; r.toneMappingExposure = g.exposure; keepColours(g);
    this.composer = new EffectComposer(r, { frameBufferType: bufferType(q), multisampling: q.msaa });
    this.composer.addPass(new RenderPass(scene, cam));
    if (q.ao) {
      const ao: any = new N8AOPostPass(scene, cam);
      ao.setQualityMode(q.tier === 'ultra' ? 'Medium' : 'Performance');
      Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: g.ao, halfRes: q.tier !== 'ultra' });
      ao.configuration.color = new T.Color(0.05, 0.02, 0.03);
      this.composer.addPass(ao); this.ao = ao;
    }
    const sp = q.shafts && shafts > 0 ? new ShaftPass(cam, light, sunDir, q.shafts) : undefined; if (sp) this.composer.addPass(sp); this.shaftPass = sp;
    if (q.dof) { this.dof = new DepthOfFieldEffect(cam, { focusDistance: 6, focusRange: 5, bokehScale: 3.2, resolutionScale: 0.6 }); this.dof.target = this.focus; this.dofPass = new EffectPass(cam, this.dof); this.dofPass.enabled = false; this.composer.addPass(this.dofPass); }
    const lo = this.gradeFx.uniforms, set = (k: string, v: any) => (lo.get(k)!.value = v);
    set('lo', new T.Vector3(...g.lo)); set('hi', new T.Vector3(...g.hi)); set('sat', g.sat); set('con', g.con);
    this.sharp = q.sharp ?? 0.22;
    const fx: Effect[] = [this.speedFx];
    if (sp) fx.push((this.shaftFx = new ShaftFx(sp.rt.texture, new T.Color(...glow), (this.shaftK = shafts * 1.9))));
    const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.6, intensity: g.bloom, radius: 0.78, levels: q.tier === 'lite' ? 3 : 7 }), lum = bloom.luminanceMaterial; lum.fragmentShader = lum.fragmentShader.replace('vec4 texel=texture2D(inputBuffer,vUv);', `highp vec4 texel=texture2D(inputBuffer,vUv); ${scrub('texel')}`); fx.push(bloom); // the bloom must never see a broken pixel: it would spread it over the screen
    fx.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), this.gradeFx, new VignetteEffect({ offset: 0.28, darkness: 0.5 }));
    this.composer.addPass(new EffectPass(cam, ...fx));
    this.composer.outputBuffer.samples = 0; // only the scene itself needs multisampling, not the full-screen passes after it
    if (!q.msaa || (q.thin && q.tier !== 'lite')) this.composer.addPass(new EffectPass(cam, q.smaa ? new SMAAEffect({ preset: SMAAPreset.HIGH }) : new FXAAEffect()));
    // last, because effects copy the buffer type when they are added and need alpha themselves
    if (q.thin && !q.flat) for (const b of [this.composer.inputBuffer, this.composer.outputBuffer]) { Object.assign(b.texture, THIN); b.dispose(); }
  }
  set(speedBlur: number, hurt: number, focus?: T.Vector2) {
    this.speedFx.uniforms.get('amount')!.value = speedBlur; this.speedFx.uniforms.get('sharp')!.value = this.sharp * (1 - 0.7 * Math.min(1, speedBlur / 0.5)); // sharpening a fast-moving picture only makes it sparkle
    this.gradeFx.uniforms.get('hurt')!.value = hurt;
    if (focus) this.speedFx.uniforms.get('focus')!.value.copy(focus);
  }
  size(w: number, h: number) { this.composer.setSize(w, h, false); }
  render(dt: number) {
    this.composer.render(dt);
  }
  dispose() { this.composer.dispose(); }
}
