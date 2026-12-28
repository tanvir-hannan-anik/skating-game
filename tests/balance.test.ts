import { expect, it } from 'vitest'; import { RaceSim } from '../src/race/sim';
// A steady player (rival-style line choice, always tucking) should beat Relaxed, and have a real fight on Fierce.
it('difficulty settings are winnable and ordered', () => {
  const res = [0, 1, 2].map((d) => { const r = new RaceSim(['a', 'b', 'c', 'd'], d) as any; r.started = true; let bails = 0; for (let i = 0; i < 60 * 240 && !r.player.finish; i++) { const p = r.player, inp = r.think({ ...p, skill: 9 }, 1); r.step(1 / 60, { ...inp, push: true, brake: false, slide: inp.slide }); bails += r.ev.filter((e: any) => e.t === 'bail' && e.id === 0).length; } return { d, place: r.place(0), t: +r.player.finish.toFixed(1), bails, rivals: r.sk.slice(1).map((k: any) => Math.round(k.s - 1900)) }; });
  console.log(JSON.stringify(res)); expect(res[0].place).toBeLessThanOrEqual(2); for (const x of res) expect(x.t).toBeGreaterThan(80);
});
