import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanPrices, cleanSale, NO_SALE, quote, saleOn } from '../shared/prices';
import { cleanSettings } from '../shared/settings';
import { plan, rank } from '../src/core/pack';
import { buy, coins, deckItem, earn, fabricItem, fitItem, has, keepWorn, riderItem, setPrices, unpaid } from '../src/shop';
import { wear } from '../src/skater/wardrobe';
import { PLAIN } from '../src/skater/wardrobe-items';
const store = new Map<string, string>(); beforeEach(() => { store.clear(); setPrices({}, NO_SALE); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
describe('admin prices', () => {
  it('junk never reaches the shop', () => { for (const j of [null, 5, [], 'x', { 'deck:koi': 9 }, { 'deck:koi': { price: 'free' } }, { '__proto__': { price: 1 } }, { 'evil key': { price: 1 } }, { 'rider:kai': { price: 50 } }]) expect(cleanPrices(j)).toEqual({}); expect(cleanPrices({ 'deck:koi': { price: 1e12, off: 500 }, 'hair:sky': { price: -4 } })).toEqual({ 'deck:koi': { price: 100000, off: 90 }, 'hair:sky': { price: 0 } }); expect(cleanSale({ off: 'x', name: 'a\nb', until: NaN })).toEqual({ off: 0, name: 'a b', until: 0 }); });
  it('settings keep prices and a settings save without them does not wipe them', () => { const a = cleanSettings({ prices: { 'deck:koi': { price: 5 } }, sale: { off: 20, name: 'Eid', until: 0 } }), { prices: _p, sale: _s, ...rest } = cleanSettings({ announcement: 'hi' }); const b = cleanSettings({ ...a, ...rest }); expect(b.prices).toEqual(a.prices); expect(b.sale.off).toBe(20); expect(b.announcement).toBe('hi'); });
  it('discounts: the bigger one wins, a sale ends on time, nothing paid becomes free', () => { const s = { off: 25, name: '', until: 1000 }; expect(quote('deck:x', 200, {}, s, 500).price).toBe(150); expect(quote('deck:x', 200, {}, s, 1000).price).toBe(200); expect(quote('deck:x', 200, { 'deck:x': { off: 50 } }, s, 500)).toEqual({ was: 200, price: 100, off: 50 }); expect(quote('deck:x', 1, {}, { ...s, off: 90 }, 5).price).toBe(1); expect(quote('deck:x', 0, {}, s, 5)).toEqual({ was: 0, price: 0, off: 0 }); expect(quote('rider:kai', 900, {}, NO_SALE).price).toBe(0); expect(saleOn({ off: 0, name: '', until: 0 })).toBe(false); });
  it('characters and regular outfits can be sold, and buying charges the discounted price once', () => {
    setPrices({ 'rider:yuki': { price: 300 }, 'fit:yuki-mint': { price: 200, off: 50 }, 'deck:koi': { price: 80 } }, NO_SALE); const o = wear('yuki', 'yuki-mint'), due = unpaid(o, PLAIN); expect(due.map((i) => [i.key, i.price, i.was])).toEqual([['rider:yuki', 300, undefined], ['fit:yuki-mint', 100, 200]]); expect(buy(due)).toBe(false); earn(400); expect(buy(due)).toBe(true); expect(coins()).toBe(100); expect(unpaid(o, PLAIN)).toEqual([]); expect(deckItem(11).price).toBe(80); expect(has(riderItem('mika'))).toBe(true); expect(fitItem(wear('kai', 'kai-tide')).key).toBe('fabric:tide');
  });
  it('a sale reaches every paid item', () => { setPrices({}, { off: 50, name: 'Eid', until: 0 }); expect(fabricItem('inferno')).toMatchObject({ price: 450, was: 900 }); });
  it('what a player already wears stays theirs when it gets a price', () => { setPrices({ 'rider:rin': { price: 500 }, 'fit:rin-daisy': { price: 90 } }, NO_SALE); const o = wear('rin', 'rin-daisy'); keepWorn([o]); expect(unpaid(o, PLAIN)).toEqual([]); expect(has(fitItem(wear('mika')))).toBe(true); expect(coins()).toBe(100); });
});
describe('background downloads', () => {
  const now = { road: 'coast' as const, season: 'clear' as const, rider: wear('kai') };
  it('respects data saver and slow or metered links', () => { expect(plan({ saveData: true, type: 'wifi' }, true)).toBeNull(); expect(plan({ effectiveType: 'slow-2g' }, true)).toBeNull(); expect(plan({ type: 'cellular', effectiveType: '4g' }, true)!.most).toBeLessThan(1e7); expect(plan(undefined, true)!.lanes).toBe(1); expect(plan({ type: 'wifi', effectiveType: '4g' }, true)!.most).toBeGreaterThan(1e8); });
  it('wants the current road and rider first', () => { expect(rank('/assets/sky/coast-rain.webp', now)).toBeLessThan(rank('/assets/sky/rain.webp', now)); expect(rank('/assets/char/kai-sunline.chr', now)).toBeLessThan(rank('/assets/char/kai-meadow.chr', now)); expect(rank('/assets/char/kai-meadow.chr', now)).toBeLessThan(rank('/assets/char/rin-daisy.chr', now)); expect(rank('/assets/tex/brick_4_diff.webp', now)).toBeGreaterThan(2); });
});
