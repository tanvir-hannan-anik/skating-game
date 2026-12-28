import * as T from 'three';
import { Assets, U } from './assets';
import type { Mode } from './mode';
import { Post } from './post';
import { TIERS, detectTier, type Quality, type Tier } from './quality';

/** Owns the renderer, frame loop, and adaptive resolution. Modes plug into it. */
export class Engine {
  r: T.WebGLRenderer; q: Quality; assets: Assets; manager = new T.LoadingManager(); mode?: Mode; paused = false; onFrame?: (dt: number) => void; fps = 60; scale = 1;
  private post?: Post; private last = 0; private slow = 0; private fast = 0; private raf = 0; private tick = 0; private cuts = 0; private fixed = false; private before = 0;
  constructor(public canvas: HTMLCanvasElement) {
    this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.q = { ...TIERS[detectTier(this.r.getContext())] }; this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.info.autoReset = false; this.r.debug.checkShaderErrors = import.meta.env.DEV;
    this.assets = new Assets(this.q, this.manager); addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  }
  setTier(t: Tier) { localStorage.setItem('ember.tier', t); this.q = { ...TIERS[t] }; this.cuts = 0; this.fixed = false; this.assets = new Assets(this.q, this.manager); this.scale = 1; }
  clear() { this.post?.dispose(); this.post = undefined; this.mode?.dispose(); this.mode = undefined; this.assets = new Assets(this.q, this.manager); }
  async use(m: Mode, progress?: (k: number) => void) {
    this.mode = m; m.scene.matrixWorldAutoUpdate = false; m.scene.updateMatrixWorld(); this.post = new Post(this.r, m.scene, m.camera, this.q, m.grade, m.sun, m.light, m.shafts, m.glow); this.resize();
    // compile shaders and upload textures behind the loading screen, not on the first seconds of play
    this.r.setRenderTarget(this.post.composer.inputBuffer); // same output format as real frames, otherwise everything compiles twice
    this.r.compile(m.scene, m.camera); this.r.setRenderTarget(null);
    // Finish linking one program at a time. three's compileAsync polls COMPLETION_STATUS, which stalls for a minute on some Windows drivers with a cold cache.
    const gl = this.r.getContext(), list = [...(this.r.info.programs ?? [])]; let t = performance.now();
    for (let i = 0; i < list.length; i++) { gl.getProgramParameter((list[i] as unknown as { program: WebGLProgram }).program, gl.LINK_STATUS); if (performance.now() - t > 60) { progress?.(i / list.length); await new Promise((k) => setTimeout(k, 0)); t = performance.now(); } }
    this.post.render(0.016);
  }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return; this.r.setPixelRatio(Math.min(devicePixelRatio, this.q.dpr) * this.scale); this.r.setSize(w, h, false);
    if (this.mode) { this.mode.camera.aspect = w / h; this.mode.camera.updateProjectionMatrix(); } this.post?.size(w, h);
  }
  start() { this.last = performance.now(); const f = (t: number) => { this.raf = requestAnimationFrame(f); const raw = (t - this.last) / 1000; this.last = t; this.frame(Math.min(raw, 0.05), raw); }; this.raf = requestAnimationFrame(f); }
  frame(dt: number, raw = dt) {
    if (raw > 0 && raw < 0.5) this.fps += (1 / raw - this.fps) * 0.05; this.onFrame?.(this.paused ? 0 : dt);
    if (!this.mode || !this.post) return; if (!this.paused) U.time.value += dt;
    this.post.set(this.mode.blur, this.mode.hurt); this.r.info.reset();
    // on small GPUs refresh the shadow map every other frame
    if (this.q.tier === 'low' || this.q.tier === 'medium') { this.r.shadowMap.autoUpdate = false; this.r.shadowMap.needsUpdate = (this.tick++ & 1) === 0; } else this.r.shadowMap.autoUpdate = true;
    this.mode.scene.updateMatrixWorld(); // once per frame, shared by the mirror, shadow and main passes
    this.mode.pre?.(this.r); this.post.render(dt); this.adapt(raw);
  }
  private adapt(raw: number) {
    if (this.paused || raw > 0.4) return; if (raw > 1 / 42) { this.slow += raw; this.fast = 0; } else { this.slow = Math.max(0, this.slow - raw * 0.7); this.fast += raw; }
    if (this.slow > 1.5) {
      this.slow = 0;
      if (this.cuts < 3) { this.cuts++; this.q.mirror = Math.round(this.q.mirror * 0.87); this.q.view *= 0.85; this.q.card *= 0.75; this.q.lod *= 0.7; } // draw less scenery first
      else if (!this.fixed && this.scale > 0.6) {
        // then lower resolution, but undo it if the last cut did not help (not pixel-bound)
        if (this.before && this.fps < this.before * 1.06) { this.scale = Math.min(1, this.scale / 0.86); this.fixed = true; } else { this.before = this.fps; this.scale *= 0.86; } this.resize();
      }
    } else if (this.fast > 14 && this.scale < 1 && raw < 1 / 56) { this.scale = Math.min(1, this.scale * 1.1); this.fast = 0; this.resize(); }
  }
}
