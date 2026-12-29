import * as T from 'three';
import { Watch, fitBuffers, plain, plainer, works } from './safe';
import { Assets, U } from './assets';
import type { Mode } from './mode';
import { Post } from './post';
import { Governor, type Dials } from './governor';
import { LEARNED, autoTier, integrated, isTouch, preset, savedGfx, type Gfx, type Quality } from './quality';

/** Owns the renderer, frame loop, and adaptive resolution. Modes plug into it. */
export class Engine {
  r: T.WebGLRenderer; q: Quality; assets: Assets; manager = new T.LoadingManager(); mode?: Mode; paused = false; onFrame?: (dt: number) => void; fps = 60; gfx: Gfx; gov?: Governor; readonly dials: Dials = { scale: 1, ao: true, shafts: true };
  private watch!: Watch; private post?: Post; private last = 0; private raf = 0; private tick = 0;
  constructor(public canvas: HTMLCanvasElement) {
    this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.watch = new Watch(this.r.getContext() as WebGL2RenderingContext); this.gfx = savedGfx() ?? 'auto'; this.q = this.pick(); this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.info.autoReset = false; this.r.debug.checkShaderErrors = import.meta.env.DEV;
    this.assets = new Assets(this.q, this.manager); addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost(); });
  }
  /** The device took the graphics context away, nearly always because memory ran out. Coming back with the same settings would only repeat it, so step down first. */
  onLost?: () => void;
  private lost() {
    cancelAnimationFrame(this.raf); const now = Date.now(), log = (JSON.parse(sessionStorage.getItem('ember.lost') ?? '[]') as number[]).filter((t) => now - t < 120_000); log.push(now); sessionStorage.setItem('ember.lost', JSON.stringify(log));
    if (document.hidden) { document.addEventListener('visibilitychange', () => location.reload(), { once: true }); return; } // reclaimed in the background: nothing wrong with the settings
    if (log.length > 3) { this.onLost?.(); return; }
    if (this.gfx === 'auto') localStorage.setItem(LEARNED, this.q.tier === 'ultra' ? 'high' : this.q.tier === 'high' ? 'standard' : 'lite'); else this.setGfx(this.gfx === 'ultra' ? 'high' : this.gfx === 'high' ? 'standard' : 'auto');
    sessionStorage.setItem('ember.lowered', '1'); location.reload();
  }
  private fit(q: Quality): Quality { return fitBuffers(q, plain(), (x) => works(this.r, x)); }
  /** The picture went black although the game runs: rebuild the drawing chain with simpler buffers, without leaving the race. */
  private rescue() { if (plain() >= 2 || !this.mode) return; plainer(); const f = this.fit(this.q), keep = { thin: f.thin, msaa: f.msaa, mirrorMsaa: f.mirrorMsaa, shafts: f.shafts, flat: f.flat }; Object.assign(this.q, keep); this.gov?.rebase(keep); this.post?.dispose(); this.chain(this.mode); this.resize(); }
  private chain(m: Mode) { this.post = new Post(this.r, m.scene, m.camera, this.q, m.grade, m.sun, m.light, m.shafts, m.glow); this.post.dials(this.dials.ao, this.dials.shafts); }
  /** Fresh quality settings for the next level. In Auto this also picks up what the last level learned about the device. */
  private pick(): Quality { Object.assign(this.dials, { scale: 1, ao: true, shafts: true }); if (this.gfx === 'auto') { const gl = this.r.getContext(), t = autoTier(gl), base = this.fit(preset(t, gl)); this.gov = new Governor(t, base, integrated(gl), false, isTouch() ? 'high' : 'ultra'); const q = { ...base }; this.gov.apply(q, this.dials); return q; } const base = this.fit(preset(this.gfx, this.r.getContext())); this.gov = new Governor(this.gfx, base, false, true); return { ...base }; }
  setGfx(g: Gfx) { localStorage.setItem('ember.gfx', g); this.gfx = g; }
  clear() { this.post?.dispose(); this.post = undefined; this.mode?.dispose(); this.mode = undefined; this.q = this.pick(); this.assets.dispose(); this.assets = new Assets(this.q, this.manager); }
  async use(m: Mode, progress?: (k: number) => void) {
    await this.assets.settle(this.r, (k) => progress?.(k * 0.6)); this.mode = m; m.scene.matrixWorldAutoUpdate = false; m.scene.updateMatrixWorld(); this.chain(m); this.watch.reset(); this.resize();
    // compile shaders and upload textures behind the loading screen, not on the first seconds of play
    this.r.setRenderTarget(this.post!.composer.inputBuffer); // same output format as real frames, otherwise everything compiles twice
    this.r.compile(m.scene, m.camera); this.r.setRenderTarget(null);
    // Finish linking one program at a time. three's compileAsync polls COMPLETION_STATUS, which stalls for a minute on some Windows drivers with a cold cache.
    const gl = this.r.getContext(), list = [...(this.r.info.programs ?? [])]; let t = performance.now();
    for (let i = 0; i < list.length; i++) { gl.getProgramParameter((list[i] as unknown as { program: WebGLProgram }).program, gl.LINK_STATUS); if (performance.now() - t > 60) { progress?.(0.6 + (0.4 * i) / list.length); await new Promise((k) => setTimeout(k, 0)); t = performance.now(); } }
    this.post!.render(0.016);
  }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return; const full = Math.min(devicePixelRatio, this.q.dpr); this.r.setPixelRatio(Math.max(full * this.dials.scale, Math.min(full, isTouch() ? 1 : 0.7))); this.r.setSize(w, h, false);
    if (this.mode) { this.mode.camera.aspect = w / h; this.mode.camera.updateProjectionMatrix(); } this.post?.size(w, h);
  }
  /**
   * One frame drawn just for a photograph: `cut` is the part of the screen to show, in CSS pixels, drawn afresh at the picture's own size with finer shadows
   * instead of being enlarged from the screen. Everything happens before the browser paints again, so nothing flickers.
   */
  photo(cut: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
    const m = this.mode!, C = m.camera, r = this.r, gl = r.getContext(), touch = isTouch(), mem = (navigator as any).deviceMemory ?? 8, top = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number), W = Math.min(touch ? (mem <= 4 ? 1080 : 1440) : mem <= 4 ? 1440 : 2160, Math.floor(top * 0.8)), H = Math.round((W * cut.h) / cut.w), out = document.createElement('canvas'), s = m.light.shadow, was = s.mapSize.x, fine = Math.min(touch ? 2048 : 4096, top >> 1), blur = m.blur;
    const shade = (n: number) => { if (s.mapSize.x === n) return; s.mapSize.setScalar(n); s.map?.dispose(); (s as { map: unknown }).map = null; };
    try {
      shade(Math.max(was, fine)); r.setPixelRatio(1); r.setSize(W, H, false); this.post!.size(W, H); C.setViewOffset(innerWidth, innerHeight, cut.x, cut.y, cut.w, cut.h); C.updateMatrixWorld(); m.blur = 0;
      for (let i = 0; i < 2; i++) { this.tick = 0; this.draw(0); } // twice: reflections are drawn every other frame on some levels
      out.width = W; out.height = H; out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    } finally { m.blur = blur; C.clearViewOffset(); shade(was); this.resize(); this.tick = 0; this.draw(0); this.last = performance.now(); }
    return out;
  }
  start() { this.last = performance.now(); const f = (t: number) => { this.raf = requestAnimationFrame(f); const raw = (t - this.last) / 1000; this.last = t; this.frame(Math.min(raw, 0.05), raw); }; this.raf = requestAnimationFrame(f); }
  frame(dt: number, raw = dt) {
    const from = performance.now();
    if (raw > 0 && raw < 0.5) this.fps += (1 / raw - this.fps) * 0.05; this.onFrame?.(this.paused ? 0 : dt);
    if (!this.mode || !this.post) return; if (!this.paused) U.time.value += dt; this.draw(dt); if (this.watch.black(performance.now())) this.rescue();
    if (this.gov && !this.paused && this.gov.tick(raw, (performance.now() - from) / 1000)) { this.gov.apply(this.q, this.dials); this.post.dials(this.dials.ao, this.dials.shafts); this.resize(); }
  }
  private draw(dt: number) {
    if (!this.mode || !this.post) return; this.post.set(this.mode.blur, this.mode.hurt); this.post.blurDepth(this.mode.focus ?? null); this.r.info.reset();
    const every = this.q.shadowEvery; this.r.shadowMap.autoUpdate = every < 2; if (every > 1) this.r.shadowMap.needsUpdate = this.tick++ % every === 0;
    this.mode.scene.updateMatrixWorld(); // once per frame, shared by the mirror, shadow and main passes
    this.mode.pre?.(this.r, this.paused ? 0 : dt); this.post.render(dt);
  }
}
