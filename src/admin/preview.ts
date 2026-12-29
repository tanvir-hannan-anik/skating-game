import * as T from 'three';
import { Assets, U } from '../core/assets';
import { PLAIN_GRADE, keepColours } from '../core/display';
import { TIERS } from '../core/quality';
import { setTint } from '../skater/chr';
import { SkaterRig, restPose } from '../skater/rig';
import { MODELS, type Adj } from '../skater/wardrobe';
/** Small live view of one outfit, drawn with the game's own shader. */
export class Preview {
  private r: T.WebGLRenderer; private s = new T.Scene(); private c = new T.PerspectiveCamera(26, 340 / 440, 0.1, 50); private a = new Assets({ ...TIERS.high }, new T.LoadingManager()); private rig?: SkaterRig; private id = ''; private yaw = 0.4; private adj: Adj = {}; private stop = false; private tok = 0;
  constructor(cv: HTMLCanvasElement) {
    this.r = new T.WebGLRenderer({ canvas: cv, antialias: true }); this.r.setPixelRatio(Math.min(2, devicePixelRatio)); this.r.setSize(cv.clientWidth || 340, cv.clientHeight || 440, false); this.r.toneMapping = T.ACESFilmicToneMapping; keepColours(PLAIN_GRADE); this.c.aspect = (cv.clientWidth || 340) / (cv.clientHeight || 440); this.c.updateProjectionMatrix(); this.s.background = new T.Color(0xaed8f2); const sun = new T.Vector3(-0.5, 0.75, 0.6).normalize(); U.sunDir.value.copy(sun); U.sunColor.value.set(1, 0.93, 0.8); const d = new T.DirectionalLight(0xfff0d8, 3); d.position.copy(sun); this.s.add(d, new T.HemisphereLight(0xcfe6ff, 0xb59a88, 1.6)); this.c.position.set(0, 1.15, 4.6); this.c.lookAt(0, 0.9, 0);
    let x = 0, on = false; cv.addEventListener('pointerdown', (e) => { on = true; x = e.clientX; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', (e) => { if (on) { this.yaw += (e.clientX - x) * 0.01; x = e.clientX; } }); cv.addEventListener('pointerup', () => (on = false)); let last = performance.now(); const f = (t: number) => { if (this.stop) return; requestAnimationFrame(f); const dt = Math.min(0.05, (t - last) / 1000); last = t; U.time.value += dt; if (this.rig) { this.rig.root.rotation.y = this.yaw; this.rig.root.updateMatrixWorld(); this.rig.update(dt, restPose()); } this.r.render(this.s, this.c); }; requestAnimationFrame(f);
  }
  async show(model: string, adj: Adj) { this.adj = adj; if (this.id !== model) { this.id = model; const k = ++this.tok, m = MODELS.find((x) => x.id === model)!, rig = await SkaterRig.load(this.a, { ...m, adj }); if (k !== this.tok || this.stop) return; if (this.rig) this.s.remove(this.rig.root); this.rig = rig; this.s.add(rig.root); } if (this.rig) setTint(this.rig.adj, this.adj); }
  close() { this.stop = true; this.r.dispose(); }
}
