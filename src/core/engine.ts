import * as T from 'three';
import { Assets, U } from './assets';
import type { Mode } from './mode';
import { Post } from './post';
import { Governor, type Dials } from './governor';
import { TIERS, autoTier, integrated, savedGfx, type Gfx, type Quality } from './quality';

/** Owns the renderer, frame loop, and adaptive resolution. Modes plug into it. */
export class Engine {
  r: T.WebGLRenderer; q: Quality; assets: Assets; manager = new T.LoadingManager(); mode?: Mode; paused = false; onFrame?: (dt: number) => void; fps = 60; gfx: Gfx; gov?: Governor; readonly dials: Dials = { scale: 1, ao: true, shafts: true };
  private post?: Post; private last = 0; private raf = 0; private tick = 0;
  constructor(public canvas: HTMLCanvasElement) {
    this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.gfx = savedGfx() ?? 'auto'; this.q = this.pick(); this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.info.autoReset = false; this.r.debug.checkShaderErrors = import.meta.env.DEV;
    this.assets = new Assets(this.q, this.manager); addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  }
  /** Fresh quality settings for the next level. In Auto this also picks up what the last level learned about the device. */
  private pick(): Quality { Object.assign(this.dials, { scale: 1, ao: true, shafts: true }); if (this.gfx === 'auto') { const t = autoTier(this.r.getContext()); this.gov = new Governor(t, integrated(this.r.getContext())); const q = { ...TIERS[t] }; this.gov.apply(q, this.dials); return q; } this.gov = undefined; return { ...TIERS[this.gfx] }; }
  setGfx(g: Gfx) { localStorage.setItem('ember.gfx', g); this.gfx = g; }
  clear() { this.post?.dispose(); this.post = undefined; this.mode?.dispose(); this.mode = undefined; this.q = this.pick(); this.assets = new Assets(this.q, this.manager); }
  async use(m: Mode, progress?: (k: number) => void) {
    this.mode = m; m.scene.matrixWorldAutoUpdate = false; m.scene.updateMatrixWorld(); this.post = new Post(this.r, m.scene, m.camera, this.q, m.grade, m.sun, m.light, m.shafts, m.glow); this.post.dials(this.dials.ao, this.dials.shafts); this.resize();
    // compile shaders and upload textures behind the loading screen, not on the first seconds of play
    this.r.setRenderTarget(this.post.composer.inputBuffer); // same output format as real frames, otherwise everything compiles twice
    this.r.compile(m.scene, m.camera); this.r.setRenderTarget(null);
    // Finish linking one program at a time. three's compileAsync polls COMPLETION_STATUS, which stalls for a minute on some Windows drivers with a cold cache.
    const gl = this.r.getContext(), list = [...(this.r.info.programs ?? [])]; let t = performance.now();
    for (let i = 0; i < list.length; i++) { gl.getProgramParameter((list[i] as unknown as { program: WebGLProgram }).program, gl.LINK_STATUS); if (performance.now() - t > 60) { progress?.(i / list.length); await new Promise((k) => setTimeout(k, 0)); t = performance.now(); } }
    this.post.render(0.016);
  }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return; this.r.setPixelRatio(Math.min(devicePixelRatio, this.q.dpr) * this.dials.scale); this.r.setSize(w, h, false);
    if (this.mode) { this.mode.camera.aspect = w / h; this.mode.camera.updateProjectionMatrix(); } this.post?.size(w, h);
  }
  start() { this.last = performance.now(); const f = (t: number) => { this.raf = requestAnimationFrame(f); const raw = (t - this.last) / 1000; this.last = t; this.frame(Math.min(raw, 0.05), raw); }; this.raf = requestAnimationFrame(f); }
  frame(dt: number, raw = dt) {
    if (raw > 0 && raw < 0.5) this.fps += (1 / raw - this.fps) * 0.05; this.onFrame?.(this.paused ? 0 : dt);
    if (!this.mode || !this.post) return; if (!this.paused) U.time.value += dt;
    this.post.set(this.mode.blur, this.mode.hurt); this.post.blurDepth(this.mode.focus ?? null); this.r.info.reset();
    const every = this.q.shadowEvery; this.r.shadowMap.autoUpdate = every < 2; if (every > 1) this.r.shadowMap.needsUpdate = this.tick++ % every === 0;
    this.mode.scene.updateMatrixWorld(); // once per frame, shared by the mirror, shadow and main passes
    this.mode.pre?.(this.r, this.paused ? 0 : dt); this.post.render(dt);
    if (this.gov && !this.paused && this.gov.tick(raw)) { this.gov.apply(this.q, this.dials); this.post.dials(this.dials.ao, this.dials.shafts); this.resize(); }
  }
}
