import { expect, it } from 'vitest';
import { RaceSim } from '../src/race/sim';
// A steady player (rival-style line choice, always tucking). Every race has a different road, so judge the average of several, not one draw.
const race = (d: number, seed: number) => { const r = new RaceSim(['a', 'b', 'c', 'd'], d, seed) as any; r.started = true; for (let i = 0; i < 60 * 240 && !r.player.finish; i++) { const inp = r.think({ ...r.player, skill: 9 }, 1); r.step(1 / 60, { ...inp, push: true, brake: false }); } return { place: r.place(0) as number, t: r.player.finish as number }; };
it.each([[0, 1.8], [1, 2.2], [2, 3]])('difficulty %i is winnable on roads of every kind', (d, worst) => {
  const all = [1, 2, 7, 11, 42].map((s) => race(d, s)), avg = all.reduce((a, x) => a + x.place, 0) / all.length; console.log(d, JSON.stringify(all.map((x) => [x.place, +x.t.toFixed(1)])));
  expect(avg).toBeLessThanOrEqual(worst); expect(Math.min(...all.map((x) => x.place))).toBe(1); for (const x of all) { expect(x.t).toBeGreaterThan(90); expect(x.t).toBeLessThan(160); }
}, 20_000);
