import { LEARNED, ORDER, type Quality, type Tier } from './quality';
/** Live switches Auto may turn while a level runs. Each step is reversible without a reload or a shader compile. */
export interface Dials { scale: number; ao: boolean; shafts: boolean }
/** Cheapest losses first. Resolution goes last: distant detail starts to crawl long before anyone misses a far-off tree. */
const STEPS: ((q: Quality, d: Dials) => void)[] = [
  (q) => { q.view *= 0.85; q.lod *= 0.65; q.card *= 0.8; }, (q, d) => { d.ao = false; q.shadowEvery = Math.max(q.shadowEvery, 2); }, (q, d) => { q.mirror *= 0.85; q.mirrorEvery = 2; d.scale *= 0.94; }, (q) => { q.view *= 0.85; q.card *= 0.75; q.lawn *= 0.7; q.lod *= 0.4; },
  (_q, d) => { d.shafts = false; d.scale *= 0.92; }, (q) => { q.mirror *= 0.85; q.shadowEvery = Math.max(q.shadowEvery, 3); }, (q, d) => { d.scale *= 0.88; q.shadowEvery = Math.max(q.shadowEvery, 4); q.mirrorEvery = 3; q.view *= 0.85; }, (_q, d) => { d.scale *= 0.85; }, (_q, d) => { d.scale *= 0.85; },
];
const LEVEL = 'ember.autoLevel2', START = 3;
/** Watches frame time and walks up or down the steps. Slow to react by design: a level change should never be noticed as flicker. */
export class Governor {
  level = 0; private slow = 0; private fast = 0; private hold = 3; private bounced = 0; private sum = 0; private n = 0;
  /** `fixed`: the player chose this tier. Then it only steps in when the game would be unplayable, and nothing is remembered.
   *  Starts where this device settled last time, so a race never opens with a few slow seconds. */
  constructor(public tier: Tier, private base: Quality, integrated = false, private fixed = false, private top: Tier = 'ultra') { if (fixed) return; const [t, l] = (localStorage.getItem(LEVEL) ?? '').split(':'); this.level = t === tier ? Math.min(STEPS.length, Math.max(0, Number(l) || 0)) : integrated ? START : 0; }
  /** Buffer settings that turned out not to work here must stay off when the level changes. */ rebase(q: Partial<Quality>) { Object.assign(this.base, q); }
  private keep() { if (!this.fixed) localStorage.setItem(LEVEL, `${this.tier}:${this.level}`); }
  /** The processor, not the graphics chip, sets the pace: giving up sharpness would cost looks and win nothing. */ busy = false; private work = 0;
  apply(q: Quality, d: Dials) { Object.assign(q, this.base); d.scale = 1; d.ao = d.shafts = true; for (let i = 0; i < this.level; i++) STEPS[i](q, d); if (this.busy) d.scale = Math.max(d.scale, 0.86); }
  /** returns true when the level changed */
  tick(dt: number, cpu = 0): boolean {
    if (dt > 0.4) return false; if (this.hold > 0) { this.hold -= dt; return false; } this.sum += dt; this.work += cpu; this.n++; if (this.sum < 1) return false; const ms = (this.sum / this.n) * 1000; this.busy = this.work > this.sum * 0.7; this.sum = this.n = this.work = 0;
    const lim = this.fixed ? 30 : 23; if (ms > lim) { this.slow += ms > 34 ? 2 : 1; this.fast = 0; } else if (ms < 17.6) { this.fast++; this.slow = 0; } else { this.slow = Math.max(0, this.slow - 1); this.fast = Math.max(0, this.fast - 1); }
    if (this.slow >= 2 && this.level < STEPS.length) { if (this.fast === 0 && this.level > 0) this.bounced++; this.level++; this.slow = 0; this.hold = 1.5; this.keep(); return true; }
    if (this.slow >= 6) { this.learn(-1); this.slow = 0; } // nothing left to turn down: start lower next time
    if (this.fast >= 8 + this.bounced * 10 && this.level > 0) { this.level--; this.fast = 0; this.hold = 2.5; this.keep(); return true; }
    if (this.fast >= 25 && this.level === 0) { this.learn(1); this.fast = -200; } return false;
  }
  /** Remember a better starting tier for the next level load. */
  private learn(d: number) { if (this.fixed) return; const i = ORDER.indexOf(this.tier) + d; if (i >= 0 && i <= ORDER.indexOf(this.top)) localStorage.setItem(LEARNED, ORDER[i]); }
}
