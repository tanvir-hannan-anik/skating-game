import { describe, expect, it } from 'vitest';
import { RaceSim, type SkInput } from '../src/race/sim';
import * as K from '../src/race/track';
const idle: SkInput = { steer: 0, push: false, brake: false, jump: false, slide: false, trick: false };
const go = (o: Partial<SkInput> = {}): SkInput => ({ ...idle, push: true, ...o });

describe('track', () => {
  it('is continuous and never folds onto itself inside the paved strip', () => {
    for (let s = 0; s < K.LENGTH - 2; s += 1) {
      const a = K.place(s, 0, 0, { x: 0, y: 0, z: 0 }), b = K.place(s + 1, 0, 0, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(1, 1);
      expect(Math.abs(K.curvature(s))).toBeLessThan(1 / 45);
      expect(Math.abs(K.slope(s))).toBeLessThan(0.12);
    }
  });
  it('nearest() inverts place()', () => {
    for (let s = 20; s < 2100; s += 97) for (const t of [-30, 5, 30]) { const p = K.place(s, t, 0, { x: 0, y: 0, z: 0 }), n = K.nearest(p.x, p.z); expect(Math.abs(n.s - s)).toBeLessThan(3); expect(Math.abs(n.t - t)).toBeLessThan(0.6); }
  });
});
describe('race sim', () => {
  it('holds everyone on the line until the start', () => { const r = new RaceSim(['a', 'b', 'c', 'd']); for (let i = 0; i < 60; i++) r.step(1 / 60, go()); expect(r.player.s).toBeLessThan(K.START); });
  it('always leaves room to get past obstacles', () => {
    const r = new RaceSim(['a']);
    for (let s = 100; s < K.FINISH; s += 1) { let free = 0; for (let x = -6.5; x <= 6.5; x += 0.5) if (!r.obs.some((o) => o.kind === 'barrier' && Math.abs(o.s - s) < 3 && Math.abs(o.x - x) < o.hw + 0.4)) free++; expect(free).toBeGreaterThan(9); }
  });
  it('jump clears a barrier, riding into it does not', () => {
    for (const jump of [true, false]) {
      const r = new RaceSim(['a']); r.started = true; r.cars.length = 0; const o = r.obs.find((q) => q.kind === 'barrier')!, p = r.player;
      p.s = o.s - 8; p.x = o.x; p.v = 12; let bailed = false;
      for (let i = 0; i < 70; i++) { r.step(1 / 60, { ...idle, jump: jump && p.state === 'ride' && o.s - p.s < 4 && o.s > p.s }); p.x = o.x; bailed ||= r.ev.some((e) => e.t === 'bail'); }
      expect(bailed).toBe(!jump);
    }
  });
  it('traffic never overlaps itself or a closed lane', () => {
    const r = new RaceSim(['a', 'b', 'c', 'd']); r.started = true; let hits = 0;
    for (let i = 0; i < 60 * 100; i++) {
      r.step(1 / 60, go({ steer: Math.sin(i / 90) * 0.4 }));
      for (const c of r.cars) { for (const d of r.cars) if (c !== d && Math.abs(c.s - d.s) < c.hl + d.hl - 0.3 && Math.abs(c.x - d.x) < c.hw + d.hw - 0.1) hits++; for (const o of r.obs) if (o.kind === 'barrier' && Math.abs(o.s - c.s) < c.hl && Math.abs(o.x - c.x) < o.hw + c.hw - 0.3 && c.s > r.player.s - 60) hits++; }
    }
    expect(hits).toBe(0);
  });
  it('rivals finish in a sensible time and without constant crashing, across seeds', () => {
    for (const seed of [1, 7, 23]) {
      const r = new RaceSim(['a', 'b', 'c', 'd'], 1, seed); r.started = true; let bails = 0;
      for (let i = 0; i < 60 * 260 && r.sk.slice(1).some((k) => !k.finish); i++) { r.step(1 / 60, idle); r.player.s = Math.max(...r.sk.slice(1).map((k) => k.s)); r.player.x = -9; r.player.state = 'ride'; r.player.safe = 9; bails += r.ev.filter((e) => e.t === 'bail' && e.id > 0).length; }
      const t = r.sk.slice(1).map((k) => +k.finish.toFixed(1));
      console.log('seed', seed, 'rival times', t, 'bails', bails);
      for (const x of t) { expect(x).toBeGreaterThan(80); expect(x).toBeLessThan(220); }
      expect(bails).toBeLessThan(12);
    }
  });
  it('state stays finite and in bounds under random input', () => {
    const r = new RaceSim(['a', 'b', 'c', 'd'], 1, 3); r.started = true; let q = 1; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; let inp = go();
    for (let i = 0; i < 60 * 120; i++) { if (i % 20 === 0) inp = { steer: rnd() * 2 - 1, push: rnd() > 0.3, brake: rnd() > 0.9, jump: rnd() > 0.7, slide: rnd() > 0.7, trick: rnd() > 0.5 }; r.step(1 / 60, inp); for (const k of r.sk) { expect(Number.isFinite(k.s + k.x + k.h + k.v)).toBe(true); expect(Math.abs(k.x)).toBeLessThan(11.5); expect(k.h).toBeGreaterThan(-0.2); } }
  });
});
