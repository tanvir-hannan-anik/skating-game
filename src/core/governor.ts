import { ORDER, TIERS, type Quality, type Tier } from './quality';
/** Live switches Auto may turn while a level runs. Each step is reversible without a reload or a shader compile. */
export interface Dials { scale: number; ao: boolean; shafts: boolean }
const STEPS: ((q: Quality, d: Dials) => void)[] = [
  (q) => { q.view *= 0.85; q.lod *= 0.65; q.card *= 0.8; }, (_q, d) => { d.ao = false; d.scale *= 0.9; }, (q, d) => { d.scale *= 0.92; q.shadowEvery = Math.max(q.shadowEvery, 2); q.mirror *= 0.9; }, (q) => { q.view *= 0.85; q.card *= 0.75; q.lawn *= 0.7; q.lod *= 0.4; },
  (_q, d) => { d.scale *= 0.9; }, (q) => { q.mirror *= 0.85; q.shadowEvery = Math.max(q.shadowEvery, 3); }, (_q, d) => { d.shafts = false; d.scale *= 0.9; }, (_q, d) => { d.scale *= 0.9; },
];
const LEVEL = 'ember.autoLevel', START = 3;
/** Watches frame time and walks up or down the steps. Slow to react by design: a level change should never be noticed as flicker. */
export class Governor {
  level = 0; private slow = 0; private fast = 0; private hold = 3; private bounced = 0; private sum = 0; private n = 0;
  /** Starts where this device settled last time, so a race never opens with a few slow seconds. */
  constructor(public tier: Tier, integrated = false) { const [t, l] = (localStorage.getItem(LEVEL) ?? '').split(':'); this.level = t === tier ? Math.min(STEPS.length, Math.max(0, Number(l) || 0)) : integrated ? START : 0; }
  private keep() { localStorage.setItem(LEVEL, `${this.tier}:${this.level}`); }
  apply(q: Quality, d: Dials) { Object.assign(q, TIERS[this.tier]); d.scale = 1; d.ao = d.shafts = true; for (let i = 0; i < this.level; i++) STEPS[i](q, d); }
  /** returns true when the level changed */
  tick(dt: number): boolean {
    if (dt > 0.4) return false; if (this.hold > 0) { this.hold -= dt; return false; } this.sum += dt; this.n++; if (this.sum < 1) return false; const ms = (this.sum / this.n) * 1000; this.sum = this.n = 0;
    if (ms > 23) { this.slow += ms > 34 ? 2 : 1; this.fast = 0; } else if (ms < 17.6) { this.fast++; this.slow = 0; } else { this.slow = Math.max(0, this.slow - 1); this.fast = Math.max(0, this.fast - 1); }
    if (this.slow >= 2 && this.level < STEPS.length) { if (this.fast === 0 && this.level > 0) this.bounced++; this.level++; this.slow = 0; this.hold = 1.5; this.keep(); return true; }
    if (this.slow >= 6) { this.learn(-1); this.slow = 0; } // nothing left to turn down: start lower next time
    if (this.fast >= 8 + this.bounced * 10 && this.level > 0) { this.level--; this.fast = 0; this.hold = 2.5; this.keep(); return true; }
    if (this.fast >= 25 && this.level === 0) { this.learn(1); this.fast = -200; } return false;
  }
  /** Remember a better starting tier for the next level load. */
  private learn(d: number) { const i = ORDER.indexOf(this.tier) + d; if (i >= 0 && i < ORDER.length) localStorage.setItem('ember.autoTier', ORDER[i]); }
}
