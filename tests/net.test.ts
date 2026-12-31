import { describe, expect, it } from 'vitest';
import { makeCode, CODE, validState } from '../shared/protocol';
import { cleanName, cleanSettings, DEFAULTS } from '../shared/settings';
import { pack, Track } from '../src/race/net';
import { RaceSim, type SkInput } from '../src/race/sim';
import { mergeOutfits, MODELS, outfit, outfits, wear } from '../src/skater/wardrobe';
const go: SkInput = { steer: 0, push: true, brake: false, jump: false, slide: false, trick: false };
const online = (slots: number[], seed = 7) => { const r = new RaceSim(slots.map((s) => 'p' + s), 0, seed, { grid: slots }); r.started = true; return r; };
describe('online traffic', () => {
  it('is identical for every player at the same clock, wherever they are', () => {
    const a = online([0, 1]), b = online([1, 0]); let met = 0;
    for (let i = 0; i < 60 * 70; i++) { a.step(1 / 60, go); b.step(1 / 60, { ...go, push: i % 200 < 110 }); b.time = a.time; if (i % 30) continue; for (const c of a.cars) for (const d of b.cars) if (c.dir === d.dir && c.kind === d.kind && Math.abs(c.s - d.s) < 20 && Math.abs(c.s - a.player.s) < 250 && Math.abs(d.s - b.player.s) < 250) { met++; expect(Math.abs(c.s - d.s)).toBeLessThan(0.5); expect(Math.abs(c.x - d.x)).toBeLessThan(0.2); } }
    expect(met).toBeGreaterThan(100);
  });
  it.each([7, 1, 23, 99, 1234, 777777])('never drives through a closed lane or another car, and moves smoothly, seed %i', (seed) => {
    const r = online([0, 1], seed); let hits = 0, jump = 0; const px = new Map<object, [number, number]>();
    for (let i = 0; i < 60 * 110; i++) { r.step(1 / 60, go); r.player.safe = 9; for (const c of r.cars) { const w = px.get(c); if (w && Math.abs(c.s - w[0]) < 2) jump = Math.max(jump, Math.abs(c.x - w[1])); px.set(c, [c.s, c.x]); for (const o of r.obs) if (o.kind === 'barrier' && Math.abs(o.s - c.s) < c.hl && Math.abs(o.x - c.x) < o.hw + c.hw - 0.25) hits++; for (const d of r.cars) if (c !== d && Math.abs(c.s - d.s) < c.hl + d.hl - 0.3 && Math.abs(c.x - d.x) < c.hw + d.hw - 0.1) hits++; } }
    expect(hits).toBe(0); expect(jump).toBeLessThan(0.09);
  });
});
describe('remote riders', () => {
  it('follow the real path closely through lag, jitter and loss', () => {
    const src = online([1, 0]), dst = online([0, 1]), t = new Track(), wire: { at: number; a: number[] }[] = []; let seed = 5, worst = 0, jerk = 0, last = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60 * 40; i++) { src.step(1 / 60, { ...go, steer: Math.sin(i / 70) * 0.5, jump: i % 300 === 0 }); src.player.safe = 9; dst.step(1 / 60, go); dst.time = src.time; const now = src.time * 1000; if (i % 4 === 0 && rnd() > 0.05) wire.push({ at: now + 60 + rnd() * 80, a: pack(src.player, now) }); while (wire.length && wire[0].at <= now) t.push(wire.shift()!.a, now); const k = dst.sk[1]; t.apply(k, now); if (i > 400) { worst = Math.max(worst, Math.abs(k.s - src.player.s)); jerk = Math.max(jerk, Math.abs(k.s - last - src.player.v / 60)); } last = k.s; }
    expect(worst).toBeLessThan(2); expect(jerk).toBeLessThan(0.7);
  });
  it('packed state passes validation, junk does not', () => { expect(validState(pack(online([0, 1]).player, 5))).toBe(true); for (const j of [null, [1], Array(14).fill(NaN), Array(14).fill('1'), Array(14).fill(1e12)]) expect(validState(j)).toBe(false); });
});
describe('settings and wardrobe', () => {
  it('any junk becomes complete, in-range settings', () => { for (const j of [null, 4, {}, { race: { traffic: 999, topSpeed: 'x', rivalPace: -4 }, seasons: { clear: false, autumn: false, rain: false }, defaultSeason: 'snow', announcement: 'a\n\u0000b'.repeat(200) }]) { const s = cleanSettings(j); expect(Object.keys(s).sort()).toEqual(Object.keys(DEFAULTS).sort()); expect(s.race.traffic).toBeLessThanOrEqual(12); expect(s.race.rivalPace).toBeGreaterThanOrEqual(0.7); expect(s.seasons[s.defaultSeason]).toBe(true); expect(s.announcement.length).toBeLessThanOrEqual(160); } });
  it('names and codes', () => { expect(cleanName('  তানভীর \n x ')).toBe('তানভীর x'); expect(cleanName(5)).toBe(''); for (let i = 0; i < 50; i++) expect(makeCode()).toMatch(CODE); });
  it('server outfits merge, hide and always leave something to wear', () => { mergeOutfits([{ id: 'kai-sunline', rider: 'kai', model: 'kai-sunline', name: 'Renamed', adj: null, enabled: true, sort: 0 }, { id: 'kai-meadow', rider: 'kai', model: 'kai-meadow', name: 'x', adj: null, enabled: false, sort: 0 }, { id: 'kai-new', rider: 'kai', model: 'kai-sunline', name: 'Pink sun', adj: { top: [120, 1, 1] }, enabled: true, sort: 1 }, { id: 'bad', rider: 'kai', model: 'nope', name: 'x', adj: null, enabled: true, sort: 0 }]); expect(outfit('kai-sunline')!.name).toBe('Renamed'); expect(outfit('kai-meadow')).toBeUndefined(); expect(outfit('kai-new')!.model).toBe('kai-sunline'); expect(outfits('kai').filter((o) => !o.fabric && !o.dress)).toHaveLength(4); expect(wear('kai', 'kai-meadow').rider).toBe('kai'); mergeOutfits(MODELS.map((m) => ({ ...m, adj: null, enabled: false, sort: 0 }))); expect(outfits('rin').length).toBeGreaterThan(0); mergeOutfits([]); });
});
