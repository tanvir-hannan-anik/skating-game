import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RIDER_IDS, FIRST_RIDERS, cleanCast, openRiders } from '../shared/riders';
import { DEFAULTS, cleanSettings } from '../shared/settings';
import { wanted, type File } from '../src/core/pack';
import { riderItem, setPrices } from '../src/shop';
import { CHARS, MODELS, PREMIUM, playable, rivals, roster, setCast, starter, wear } from '../src/skater/wardrobe';
import { NO_SALE } from '../shared/prices';
import { parseScore } from '../worker/validate';
const files = new Set(Object.keys(import.meta.glob(['../public/assets/ui/*.webp', '../public/assets/char/*'], { query: '?url' })).map((p) => p.slice(3))), existsSync = (p: string) => files.has(p);
beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
const only = (...on: string[]) => cleanCast({ riders: Object.fromEntries(RIDER_IDS.map((r) => [r, on.includes(r)])), defaultRider: on[0] });
afterEach(() => { setCast(cleanCast({})); setPrices({}, NO_SALE); });
describe('which characters players see', () => {
  it('new characters start hidden and the first six open, also for settings saved before they existed', () => { for (const s of [DEFAULTS, cleanSettings({}), cleanSettings({ announcement: 'x' })]) { expect(openRiders(s)).toEqual([...FIRST_RIDERS]); expect(s.defaultRider).toBe('kai'); } });
  it('the admin can show any four and choose the default among them', () => { const s = cleanSettings({ riders: { ...only('zed', 'raya', 'shiro', 'kai').riders }, defaultRider: 'zed' }); expect(openRiders(s)).toEqual(['zed', 'kai', 'raya', 'shiro']); });
  it('somebody is always shown and the default is never a hidden character', () => { expect(openRiders(only())).toEqual(['kai']); expect(cleanCast({ riders: only('leo', 'mei').riders, defaultRider: 'kai' }).defaultRider).toBe('leo'); expect(cleanCast({ riders: 'x', defaultRider: 7 }).defaultRider).toBe('kai'); expect(cleanCast({ riders: { bob: true } }).riders).not.toHaveProperty('bob'); });
  it('a player whose character was hidden goes on as the default', () => { setCast(only('leo', 'mika')); expect(roster().map((c) => c.id)).toEqual(['leo', 'mika']); expect(starter()).toBe('leo'); expect(playable('kai')).toBe('leo'); expect(playable('mika')).toBe('mika'); expect(playable(null)).toBe('leo'); });
  it('rivals are only ever characters that are shown, three different looks even when few are', () => { for (const on of [['leo'], ['kai'], ['kai', 'zed'], ['zed', 'raya', 'shiro', 'kai'], [...RIDER_IDS]]) { setCast(only(...on)); const me = wear(starter()), r = rivals(me, 3); expect(r).toHaveLength(3); for (const o of r) expect(on).toContain(o.rider); expect(new Set([me, ...r].map((o) => o.id)).size).toBe(4); } });
  it('the default character is free whatever the price list says', () => { const p = { 'rider:zed': { price: 500 }, 'rider:leo': { price: 300 } }; setPrices(p, NO_SALE, 'zed'); expect(riderItem('zed').price).toBe(0); expect(riderItem('leo').price).toBe(300); });
});
describe('files of the characters', () => {
  it('every character has a model, a face and a picture of every outfit', () => { expect(CHARS.map((c) => c.id).sort()).toEqual([...RIDER_IDS].sort()); for (const c of CHARS) expect(existsSync(`public/assets/ui/face-${c.id}.webp`), c.id).toBe(true); for (const m of MODELS) for (const f of [`char/${m.model}.chr`, `char/${m.model}.webp`, `ui/fit-${m.id}.webp`]) expect(existsSync(`public/assets/${f}`), f).toBe(true); for (const p of PREMIUM) expect(existsSync(`public/assets/ui/fit-${p.id}.webp`), p.id).toBe(true); });
  it('nothing of a hidden character is downloaded', () => { const l: File[] = ['/assets/char/kai-sunline.chr', '/assets/char/leo-own.chr', '/assets/ui/face-leo.webp', '/assets/ui/fit-leo-own.webp', '/assets/ui/fit-kai-sunline.webp', '/assets/char/street-jo.chr', '/assets/ui/hat-ember.webp'].map((p) => [p, 1, 'x']); const got = (r?: any) => wanted(l, true, undefined, r).map((f) => f[0]); expect(got()).not.toContain('/assets/char/leo-own.chr'); expect(got()).toHaveLength(4); expect(got(only('leo').riders)).toEqual(['/assets/char/leo-own.chr', '/assets/ui/face-leo.webp', '/assets/ui/fit-leo-own.webp', '/assets/char/street-jo.chr', '/assets/ui/hat-ember.webp']); });
  it('the fitting room is never downloaded by players', () => { const l: File[] = ['/js/index-1.js', '/js/fitroom-2.js', '/js/maker-3.js', '/assets/lab/Vita.vrm', '/assets/lab/th/w-r1.webp'].map((p) => [p, 1, 'x']); expect(wanted(l, true).map((f) => f[0])).toEqual(['/js/index-1.js']); });
  it('scores of new characters are accepted', () => { expect(parseScore({ mode: 'park', name: 'A', rider: 'shiro', score: 5 })).toMatchObject({ rider: 'shiro' }); expect(parseScore({ mode: 'park', name: 'A', rider: 'bob', score: 5 })).toBe('Unknown rider.'); });
});
