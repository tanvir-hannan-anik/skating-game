import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanAvatar, FACE_MAX } from '../shared/avatar';
import { buy, coins, earn, fabricItem, has, parkCoins, spend, unpaid } from '../src/shop';
import { CHARS, dressUp, outfits, PREMIUM, wear } from '../src/skater/wardrobe';
import { CLOTHS, DECKS, FABRICS, HAIRS, HATS, packLook, PLAIN, readLook } from '../src/skater/wardrobe-items';
import { parseScore } from '../worker/validate';
const store = new Map<string, string>(); beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
const full = { hair: HAIRS.length - 1, top: CLOTHS.length - 1, pants: 3, deck: DECKS.length - 1, hat: HATS.length - 1, back: 1 };
describe('looks', () => {
  it('every look survives the trip through a room and fits its outfit field', () => { for (const o of outfits()) { const d = dressUp(o, full), back = wear(o.rider, d.id); expect(d.id).toMatch(/^[a-z0-9-]{2,40}$/); expect(back).toEqual(d); expect(readLook(d.id)).toEqual({ id: o.id, x: full }); } });
  it('nonsense in a look falls back to the plain outfit', () => { expect(readLook('kai-sunline--hzbz').x).toEqual(PLAIN); expect(wear('kai', 'mika-coral--h3').rider).toBe('kai'); expect(wear('kai', 'nope').fabric).toBeUndefined(); expect(packLook('a', PLAIN)).toBe('a'); });
  it('each rider has every animated outfit, cut from a model of their own', () => { expect(PREMIUM).toHaveLength(CHARS.length * FABRICS.length); for (const p of PREMIUM) expect(p.model.startsWith(p.rider)).toBe(true); });
});
describe('coins', () => {
  it('a revive takes its price, and nothing when there is too little', () => { const n = coins(); expect(spend(30)).toBe(true); expect(coins()).toBe(n - 30); expect(spend(n)).toBe(false); expect(spend(-5)).toBe(false); expect(coins()).toBe(n - 30); });
  it('buying takes the price once and unlocks for good', () => { earn(2000); const start = coins(), o = wear('kai', 'kai-inferno'), due = unpaid(o, PLAIN); expect(due.map((i) => i.price)).toEqual([900]); expect(buy(due)).toBe(true); expect(coins()).toBe(start - 900); expect(has(fabricItem('inferno'))).toBe(true); expect(unpaid(wear('mika', 'mika-inferno'), PLAIN)).toEqual([]); expect(buy(due)).toBe(true); expect(coins()).toBe(start - 900); });
  it('refuses when short, and charges a colour used twice once', () => { const x = { ...PLAIN, top: 7, pants: 7 }, due = unpaid(wear('kai'), x); expect(due).toHaveLength(1); expect(buy([{ key: 'z', name: 'z', price: 1e6 }])).toBe(false); expect(coins()).toBe(100); });
  it('damaged storage never breaks the shop', () => { store.set('ember.coins', 'NaN'); store.set('ember.own', '{oops'); expect(coins()).toBe(100); expect(has(fabricItem('tide'))).toBe(false); store.set('ember.coins', '-5'); expect(coins()).toBe(100); expect(parkCoins(-1)).toBe(0); expect(parkCoins(5e6)).toBe(200); });
});
describe('pictures', () => {
  const webp = 'data:image/webp;base64,' + btoa('RIFF\x10\x00\x00\x00WEBPVP8 ' + 'x'.repeat(60)), jpg = 'data:image/jpeg;base64,' + btoa('\xff\xd8\xff\xe0' + 'x'.repeat(60));
  it('accepts riders and real small photos', () => { for (const v of ['face:kai', webp, jpg]) expect(cleanAvatar(v)).toBe(v); });
  it.each([null, 5, '', 'face:bob', 'https://x.test/a.png', 'data:image/svg+xml;base64,' + btoa('<svg onload=alert(1)>'.repeat(4)), webp.replace('webp', 'jpeg'), 'data:image/webp;base64,' + btoa('<script>'.repeat(9)), webp + '" onerror="x', webp + 'A'.repeat(FACE_MAX)])('drops %j', (v) => expect(cleanAvatar(v)).toBeNull());
  it('a bad picture does not lose the score', () => expect(parseScore({ mode: 'park', name: 'A', rider: 'kai', score: 5, avatar: 'javascript:alert(1)' })).toMatchObject({ score: 5, avatar: null }));
});
