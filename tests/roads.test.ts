import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, ROAD_IDS, WINDING_ROADS, cleanSettings, openRoad, openRoads } from '../shared/settings';
import { RaceSim, type SkInput } from '../src/race/sim';
import * as K from '../src/race/track';
const idle: SkInput = { steer: 0, push: false, brake: false, jump: false, slide: false, trick: false }, P = () => ({ x: 0, y: 0, z: 0 });
describe.each(WINDING_ROADS)('winding road: %s', (road) => {
  beforeAll(() => K.setRoad(road)); afterAll(() => K.setRoad('hill'));
  it('bends far more than the older roads, both ways, and is straight at both ends', () => {
    let turn = 0, l = 0, r = 0; for (let s = 0; s < K.FINISH; s++) { const c = K.curvature(s); turn += Math.abs(c); if (c > 0.012) r++; if (c < -0.012) l++; } K.setRoad('coast'); let old = 0; for (let s = 0; s < K.FINISH; s++) old += Math.abs(K.curvature(s)); K.setRoad(road);
    expect(turn).toBeGreaterThan(old * 1.35); expect(l).toBeGreaterThan(200); expect(r).toBeGreaterThan(200); for (const s of [0, 30, 60, 2200, 2320, 2560]) expect(K.heading(s)).toBe(0);
  });
  it('no two arms of a bend come close to each other', () => { let least = 1e9; for (let a = 0; a < K.LENGTH; a += 4) { const p = K.centre(a); for (let b = a + 200; b < K.LENGTH; b += 4) { const q = K.centre(b); least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z)); } } expect(least).toBeGreaterThan(48); });
  it('the land meets the road, never covers it, and stays above the open country', () => {
    for (let s = 0; s < K.LENGTH; s += 5) { const c = K.centre(s); expect(K.plain(c.z)).toBeLessThan(K.roadY(s) - 1.2); for (const t of [-10.3, 10.3]) { const p = K.place(s, t, 0, P()); expect(Math.abs(K.roadY(s) + K.terrain(s, t, p.x, p.z) - p.y)).toBeLessThan(0.35); } for (const t of [-100, -60, -25, 25, 60, 100]) { const p = K.place(s, t, 0, P()), n = K.nearest(p.x, p.z), y = K.roadY(s) + K.terrain(s, t, p.x, p.z); if (n.d < 9) expect(y).toBeLessThan(K.roadY(n.s) - 0.5); else if (n.d > 10.4) expect(y).toBeGreaterThan(K.plain(p.z) + 0.2); } }
  });
  it('rivals ride it cleanly, in a time that compares with the other roads', () => {
    for (const seed of [1, 7]) { const r = new RaceSim(['a', 'b', 'c', 'd'], 1, seed); r.started = true; let bails = 0, rails = 0; for (let i = 0; i < 60 * 200 && r.sk.slice(1).some((k) => !k.finish); i++) { r.step(1 / 60, idle); r.player.s = Math.max(...r.sk.slice(1).map((k) => k.s)); r.player.x = -9; r.player.state = 'ride'; r.player.safe = 9; for (const e of r.ev) if ('id' in e && e.id > 0) { if (e.t === 'bail') bails++; if (e.t === 'rail') rails++; } } const t = r.sk.slice(1).map((k) => k.finish); console.log(road, seed, t.map((x) => x.toFixed(1)), bails, rails); for (const x of t) { expect(x).toBeGreaterThan(90); expect(x).toBeLessThan(170); } expect(bails).toBeLessThan(12); expect(rails).toBeLessThan(6); }
  });
  it('a player who steers can hold the tightest bend at speed', () => {
    const r = new RaceSim(['a'], 1, 3); r.started = true; r.cars.length = 0; r.obs.length = 0; const p = r.player; let wide = 0; for (let i = 0; i < 60 * 150 && !p.finish; i++) { const c = K.curvature(p.s + p.v * 0.25), steer = Math.max(-1, Math.min(1, -p.x * 0.35 - p.vx * 0.12 + c * p.v * p.v * 0.1)); r.step(1 / 60, { ...idle, push: true, steer, slide: Math.abs(c) > 0.012 && p.v > 17 }); wide = Math.max(wide, Math.abs(p.x)); } expect(p.finish).toBeGreaterThan(60); expect(wide).toBeLessThan(7.5);
  });
});
describe('marine drive', () => {
  beforeAll(() => K.setRoad('marine')); afterAll(() => K.setRoad('hill'));
  it('runs level above the tide, hills on the left and the sea on the right', () => {
    for (let s = 200; s < 2200; s += 20) if (!K.creek(s)) for (const t of [30, 45, 60]) { const p = K.place(s, t, 0, P()); expect(K.terrain(s, t, p.x, p.z)).toBeGreaterThan(1.5 - (1.5 / 11) * t); } // seen from 1.5 m up, past the edge 11 m away, the whole beach shows
    let hill = 0, n = 0; for (let s = 0; s < K.FINISH; s += 4) { const p = K.place(s, 112, 0, P()); expect(K.roadY(s)).toBeGreaterThan(4.6); expect(K.roadY(s)).toBeLessThan(8.5); expect(K.roadY(s) + K.terrain(s, 112, p.x, p.z)).toBeLessThan(0); const q = K.place(s, -100, 0, P()); n++; if (K.roadY(s) + K.terrain(s, -100, q.x, q.z) > 15) hill++; } expect(hill / n).toBeGreaterThan(0.7);
  });
  it('riders never leave solid ground: railings on the bridge, a level verge elsewhere', () => { for (let s = 0; s < K.FINISH; s += 2) for (const sd of [-1, 1]) { const t = sd * Math.min(9.4, K.reach(s, sd)), p = K.place(s, t, 0, P()); expect(Math.abs(K.terrain(s, t, p.x, p.z))).toBeLessThan(0.35); if (K.creek(s) > 0.5) expect(K.reach(s, sd)).toBeLessThan(8.3); } });
  it('rivals ride it cleanly, in a time that compares with the other roads', () => {
    for (const seed of [1, 7]) { const r = new RaceSim(['a', 'b', 'c', 'd'], 1, seed); r.started = true; let bails = 0; for (let i = 0; i < 60 * 200 && r.sk.slice(1).some((k) => !k.finish); i++) { r.step(1 / 60, idle); r.player.s = Math.max(...r.sk.slice(1).map((k) => k.s)); r.player.x = -9; r.player.state = 'ride'; r.player.safe = 9; bails += r.ev.filter((e) => e.t === 'bail' && e.id > 0).length; } const t = r.sk.slice(1).map((k) => k.finish); console.log('marine', seed, t.map((x) => x.toFixed(1)), bails); for (const x of t) { expect(x).toBeGreaterThan(90); expect(x).toBeLessThan(165); } expect(bails).toBeLessThan(12); }
  });
  it('the bridge comes first, then the one stretch with boats on both sides, in the middle of the road', () => { expect(K.BOATS0).toBeGreaterThan(K.CREEK1); expect(K.BOATS0 / K.FINISH).toBeGreaterThan(0.45); expect(K.BOATS1 / K.FINISH).toBeLessThan(0.65); expect(K.BOATS1 - K.BOATS0).toBeLessThan(150); for (let s = K.BOATS0; s < K.BOATS1; s++) expect(K.cliff(s)).toBe(0); });
  it('local vehicles fill the traffic, and no two share a lane on top of each other', () => { const r = new RaceSim(['a'], 1, 3); expect(r.cars.filter((c) => c.hl < 1).length).toBeGreaterThanOrEqual(2); expect(new Set(r.cars.map((c) => c.h)).size).toBe(7); for (const a of r.cars) for (const b of r.cars) if (a !== b && a.dir === b.dir) expect(Math.abs(a.s - b.s)).toBeGreaterThan(a.hl + b.hl); });
});
describe('publishing roads', () => {
  it('new roads start hidden and old ones open, also for settings saved before they existed', () => { for (const s of [DEFAULTS, cleanSettings({}), cleanSettings({ announcement: 'x' })]) expect(openRoads(s)).toEqual(['coast', 'mesa', 'riyadh', 'hill']); });
  it('the admin can open any of them, and at least one stays open', () => { expect(openRoads(cleanSettings({ roads: { snow: true, hill: false, moon: true } }))).toEqual(['coast', 'mesa', 'riyadh', 'snow']); expect(openRoads(cleanSettings({ roads: Object.fromEntries(ROAD_IDS.map((r) => [r, false])) }))).toEqual(['coast']); });
  it('a hidden road falls back to one that is open', () => { expect(openRoad(DEFAULTS, 'snow')).toBe('coast'); expect(openRoad(DEFAULTS, 'mesa')).toBe('mesa'); });
});
