import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RaceSim, type SkInput } from '../src/race/sim';
import * as K from '../src/race/track';
import { coneFall } from '../src/race/tumble';
import { ROAD_IDS, cleanRoad } from '../shared/settings';
const idle: SkInput = { steer: 0, push: false, brake: false, jump: false, slide: false, trick: false };
const go = (o: Partial<SkInput> = {}): SkInput => ({ ...idle, push: true, ...o });

describe.each(ROAD_IDS)('track: %s', (road) => {
  beforeAll(() => K.setRoad(road)); afterAll(() => K.setRoad('hill'));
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
const SEEDS = [1, 7, 23, 99, 1234, 777777];
describe('variety', () => {
  const road = (r: RaceSim) => r.obs.filter((o) => ['plank', 'barrier', 'kicker', 'cone'].includes(o.kind)).map((o) => `${o.kind}${o.s.toFixed(1)}:${o.x.toFixed(1)}`).join(), side = (r: RaceSim) => r.obs.filter((o) => ['tree', 'lamp', 'rock', 'planter'].includes(o.kind)).map((o) => `${o.kind}${o.s.toFixed(1)}`).join(), cars = (r: RaceSim) => r.cars.map((c) => `${c.kind}${c.s.toFixed(0)}:${c.x}`).join();
  it('a new seed changes obstacles, coins and traffic but keeps the built roadside', () => {
    const a = new RaceSim(['a'], 1, 5, { world: 3 }), b = new RaceSim(['a'], 1, 6, { world: 3 }), c = new RaceSim(['a'], 1, 5, { world: 4 });
    expect(road(a)).not.toBe(road(b)); expect(cars(a)).not.toBe(cars(b)); expect(side(a)).toBe(side(b)); expect(side(a)).not.toBe(side(c)); expect(road(a)).toBe(road(c));
  });
});
describe('jump and finish', () => {
  it('a jump is a clean arc with a sensible height and hang time, whatever the frame rate', () => {
    for (const hz of [30, 60, 144]) { const r = new RaceSim(['a'], 1, 7); r.started = true; r.cars.length = 0; r.obs.length = 0; const p = r.player; p.v = 12; let top = 0, air = 0; for (let i = 0; i < hz * 2; i++) { r.step(1 / hz, { ...idle, jump: i === 0 }); top = Math.max(top, p.h); if (p.state === 'air') air += 1 / hz; } expect(top).toBeGreaterThan(0.78); expect(top).toBeLessThan(0.9); expect(air).toBeGreaterThan(0.66); expect(air).toBeLessThan(0.82); }
  });
  it('a jump pressed just before landing fires on touchdown instead of a doomed flip', () => {
    const r = new RaceSim(['a'], 1, 7); r.started = true; r.cars.length = 0; r.obs.length = 0; const p = r.player; p.v = 12; let jumps = 0, sent = false;
    for (let i = 0; i < 120; i++) { const late = p.state === 'air' && p.vh < 0 && p.h < 0.4 && !sent; if (late) sent = true; r.step(1 / 60, { ...idle, jump: i === 0 || late }); jumps += r.ev.filter((e) => e.t === 'jump').length; expect(p.state).not.toBe('bail'); }
    expect(jumps).toBe(2);
  });
  it('every rider stops at a separate spot past the line, out of the traffic', () => {
    for (const v of [3, 15, 29]) { const r = new RaceSim(['a', 'b', 'c', 'd']); r.started = true; r.sk.forEach((k, i) => { k.s = K.FINISH - 2; k.x = 5 - i; k.v = v; }); for (let i = 0; i < 60 * 14; i++) r.step(1 / 60, go()); for (const k of r.sk) { expect(k.v).toBe(0); expect(k.s).toBeLessThan(K.BRIDGE1); expect(k.x).toBeLessThan(0); for (const o of r.sk) if (o !== k) expect(Math.hypot(o.s - k.s, o.x - k.x)).toBeGreaterThan(1.4); } }
  });
});
describe('race sim', () => {
  it('holds everyone on the line until the start', () => { const r = new RaceSim(['a', 'b', 'c', 'd']); for (let i = 0; i < 60; i++) r.step(1 / 60, go()); expect(r.player.s).toBeLessThan(K.START); });
  it('always leaves room to get past obstacles', () => {
    for (const seed of SEEDS) { const r = new RaceSim(['a'], 1, seed), shut = r.obs.filter((o) => o.kind === 'barrier');
    for (let s = 100; s < K.FINISH; s += 1) { let free = 0; for (let x = -6.5; x <= 6.5; x += 0.5) if (!shut.some((o) => Math.abs(o.s - s) < 3 && Math.abs(o.x - x) < o.hw + 0.4)) free++; if (free <= 9) throw new Error(`blocked at ${s}, seed ${seed}`); }
    expect(r.coins.length).toBeLessThanOrEqual(400); }
  });
  it('jump clears a barrier, riding into it does not', () => {
    for (const jump of [true, false]) {
      const r = new RaceSim(['a']); r.started = true; r.cars.length = 0; const o = r.obs.find((q) => q.kind === 'barrier')!, p = r.player;
      p.s = o.s - 8; p.x = o.x; p.v = 12; let bailed = false;
      for (let i = 0; i < 70; i++) { r.step(1 / 60, { ...idle, jump: jump && p.state === 'ride' && o.s - p.s < 4 && o.s > p.s }); p.x = o.x; bailed ||= r.ev.some((e) => e.t === 'bail'); }
      expect(bailed).toBe(!jump);
    }
  });
  it.each(SEEDS)('traffic never overlaps itself or a closed lane, seed %i', (seed) => {
    const r = new RaceSim(['a', 'b', 'c', 'd'], 1, seed); r.started = true; let hits = 0;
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
describe.each(['coast', 'mesa', 'riyadh'] as const)('painted road: %s', (road) => {
  beforeAll(() => K.setRoad(road)); afterAll(() => K.setRoad('hill'));
  it('is as fast as the hill, so scores compare, and rivals ride it cleanly', () => {
    for (const seed of [1, 7]) { const r = new RaceSim(['a', 'b', 'c', 'd'], 1, seed); r.started = true; let bails = 0; for (let i = 0; i < 60 * 200 && r.sk.slice(1).some((k) => !k.finish); i++) { r.step(1 / 60, idle); r.player.s = Math.max(...r.sk.slice(1).map((k) => k.s)); r.player.x = -9; r.player.state = 'ride'; r.player.safe = 9; bails += r.ev.filter((e) => e.t === 'bail' && e.id > 0).length; } const t = r.sk.slice(1).map((k) => k.finish); console.log(road, seed, t.map((x) => x.toFixed(1)), bails); for (const x of t) { expect(x).toBeGreaterThan(90); expect(x).toBeLessThan(165); } expect(bails).toBeLessThan(12); }
  });
  it('keeps riders beside the road, never in the sea or under the ground', () => { let rail = 0; for (let s = 0; s < K.FINISH; s += 2) { if (K.railed(s)) rail++; expect(K.reach(s, 1)).toBeLessThanOrEqual(10.35); expect(K.reach(s, -1)).toBeLessThanOrEqual(10.35); for (const t of [-10.3, 10.3]) { const p = K.place(s, t, 0, { x: 0, y: 0, z: 0 }); expect(K.roadY(s) + K.terrain(s, t, p.x, p.z)).toBeGreaterThan(4); expect(Math.abs(K.terrain(s, t, p.x, p.z))).toBeLessThan(0.6); } } expect(rail > 60).toBe(road === 'coast'); });
  it('land beside the road never sinks below the open country', () => { if (road !== 'coast') for (let s = 0; s < K.LENGTH; s += 7) for (const t of [-95, -60, -20, 20, 60, 95]) { const p = K.place(s, t, 0, { x: 0, y: 0, z: 0 }); expect(K.roadY(s) + K.terrain(s, t, p.x, p.z)).toBeGreaterThan(K.plain(p.z) + 0.2); } });
});
describe('traffic cones', () => {
  const ride = (cone: boolean) => { const r = new RaceSim(['a'], 1, 7); r.started = true; r.cars.length = 0; r.obs = cone ? [{ kind: 'cone', s: 306, x: 0.1, hl: 0.17, hw: 0.17, h: 0.6 }] : []; const p = r.player; p.s = 300; p.x = 0; p.v = 15; let ev = 0; for (let i = 0; i < 60; i++) { r.step(1 / 60, go()); ev += r.ev.filter((e) => e.t === 'cone').length; } return { v: p.v, state: p.state, ev, o: r.obs[0] }; };
  it('fall over without stopping the rider', () => { const a = ride(true), b = ride(false); expect(a.ev).toBe(1); expect(a.o.hit).toBeGreaterThan(0); expect(a.state).toBe('ride'); expect(a.v / b.v).toBeGreaterThan(0.97); expect(a.v).toBeLessThan(b.v); });
  it('tumble smoothly, stay above the road and end lying down', () => { for (const v of [3, 9, 14, 28]) for (const side of [-0.3, 0, 0.3]) { let q = coneFall(0, v, side, 50); expect(Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z)).toBeLessThan(1e-6); for (let t = 0; t < 3; t += 1 / 60) { const n = coneFall(t, v, side, 50); expect(Math.hypot(n.x - q.x, n.y - q.y, n.z - q.z)).toBeLessThan(0.5); const mid = n.y + 0.24 * Math.cos(n.rx); expect(mid).toBeGreaterThan(0.11); expect(mid).toBeLessThan(1.1); q = n; } expect(Math.abs(Math.cos(q.rx))).toBeLessThan(0.02); } });
});
it('every road name survives a room, anything else means the first road', () => { for (const r of ROAD_IDS) expect(cleanRoad(r)).toBe(r); for (const x of [undefined, null, 'moon', 4]) expect(cleanRoad(x)).toBe('hill'); });
