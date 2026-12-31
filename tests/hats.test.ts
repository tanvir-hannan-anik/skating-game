import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanPrices } from '../shared/prices';
import { DEFAULTS, NEW_ROADS, ROAD_IDS, cleanSettings, type Roads } from '../shared/settings';
import { wanted, type File } from '../src/core/pack';
import { ROADS, SKIES } from '../src/race/roads';
import { hatItem, unpaid } from '../src/shop';
import { hatGeometry } from '../src/skater/hats';
import { dressUp, extrasOf, outfits, wear } from '../src/skater/wardrobe';
import { HATS, PLAIN, turns } from '../src/skater/wardrobe-items';
const files = Object.keys(import.meta.glob(['../public/assets/ui/*.webp', '../public/assets/sky/*.webp'], { query: '?url' })).map((p) => p.slice(9)), there = (p: string) => files.includes(p);
beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
describe('hats', () => {
  it('every hat is a sound shape that sits on the head, both ways round', () => { for (const h of HATS.slice(1)) for (const back of turns(h) ? [false, true] : [false]) { const g = hatGeometry(h, back), p = g.attributes.position, n = g.attributes.normal; let top = 0; for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i) + n.getX(i) + n.getY(i) + n.getZ(i))).toBe(true); expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(0.32); top = Math.max(top, p.getY(i)); } expect(top).toBeGreaterThan(0.2); expect(top).toBeLessThan(0.37); expect(g.index!.count / 3).toBeLessThan(9000); } });
  it('a peak points forwards, or backwards when turned', () => { for (const h of HATS.slice(1).filter(turns)) { const reach = (back: boolean) => { const p = hatGeometry(h, back).attributes.position; let a = 0, b = 0; for (let i = 0; i < p.count; i++) { a = Math.max(a, p.getZ(i)); b = Math.min(b, p.getZ(i)); } return [a, -b]; }; const [f, r] = reach(false), [f2, r2] = reach(true); expect(f).toBeGreaterThan(r + 0.04); expect(r2).toBeGreaterThan(f2 + 0.04); } });
  it('a hat travels in a look, costs what the shop says and older looks have none', () => { const d = dressUp(wear('kai'), { ...PLAIN, hat: 3, back: 1 }); expect(extrasOf(wear('kai', d.id))).toMatchObject({ hat: 3, back: 1 }); expect(unpaid(d, extrasOf(d)).map((i) => i.key)).toEqual(['hat:sky']); expect(hatItem(0).price).toBe(0); expect(extrasOf(wear('kai', 'kai-sunline--h3'))).toMatchObject({ hat: 0, back: 0 }); expect(cleanPrices({ 'hat:sky': { price: 5 } })).toEqual({ 'hat:sky': { price: 5 } }); });
  it('every outfit, hat and road has its picture', () => { for (const o of outfits()) expect(there(`/assets/ui/fit-${o.id}.webp`), o.id).toBe(true); for (const h of HATS.slice(1)) expect(there(`/assets/ui/hat-${h.id}.webp`), h.id).toBe(true); for (const r of ROADS) { expect(there(`/assets/ui/road-${r.id}.webp`), r.id).toBe(true); for (const s of SKIES[r.id]) expect(there(`/assets/sky/${s}.webp`), s).toBe(true); } expect(ROADS.map((r) => r.id).sort()).toEqual([...ROAD_IDS].sort()); });
});
describe('downloads of hidden roads', () => {
  const f = (p: string): File => [p, 1, 'x'], all = ['/js/index-1.js', '/js/lands-2.js', '/js/rides-4.js', '/assets/lands/bark_c.webp', '/js/admin-3.js', ...ROAD_IDS.map((r) => `/assets/ui/road-${r}.webp`), ...files.filter((p) => p.startsWith('/assets/sky/'))].map(f), get = (roads?: Roads) => wanted(all, false, roads).map((x) => x[0]);
  it('nothing of a road is fetched before it is published', () => { for (const got of [get(), get(DEFAULTS.roads)]) { expect(got).toContain('/js/index-1.js'); expect(got).toContain('/assets/sky/mesa-dusk.webp'); expect(got).toContain('/assets/ui/road-coast.webp'); expect(got.filter((p) => /lands|rides|rich|snow|blossom|china|japan|korea|jungle|admin/.test(p))).toEqual([]); } });
  it('a published road brings its own files and no other', () => { const got = get(cleanSettings({ roads: { snow: true } }).roads); expect(got.filter((p) => /lands|rides|snow|blossom|china|japan|korea|jungle/.test(p)).sort()).toEqual(['/assets/lands/bark_c.webp', '/assets/sky/lands-rain.webp', '/assets/sky/snow-clear.webp', '/assets/sky/snow-dusk.webp', '/assets/ui/road-snow.webp', '/js/lands-2.js', '/js/rides-4.js']); const every = get(cleanSettings({ roads: Object.fromEntries(NEW_ROADS.map((r) => [r, true])) }).roads); expect(every).toHaveLength(all.length - 1); });
});
