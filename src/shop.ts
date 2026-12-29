/** The player's coins and what they have bought. Kept on the device: coins buy looks only, never an advantage. */
import { CLOTHS, DECKS, FABRICS, HAIRS, type Extras } from './skater/wardrobe-items';
import type { Outfit } from './skater/wardrobe';
const PURSE = 'ember.coins', OWN = 'ember.own', GIFT = 100;
export interface Item { key: string; name: string; price: number }
const num = (v: string | null, d: number) => { const n = Math.floor(Number(v)); return v !== null && Number.isFinite(n) && n >= 0 ? Math.min(n, 9_999_999) : d; };
export const coins = () => num(localStorage.getItem(PURSE), GIFT);
export const earn = (n: number) => { if (n > 0) localStorage.setItem(PURSE, String(coins() + Math.floor(n))); return coins(); };
const owned = (): Set<string> => { try { const l = JSON.parse(localStorage.getItem(OWN) ?? '[]'); return new Set(Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
export const has = (i: Item | null) => !i || i.price <= 0 || owned().has(i.key);
export function buy(items: Item[]): boolean { const need = items.filter((i) => !has(i)), sum = need.reduce((a, i) => a + i.price, 0); if (sum > coins()) return false; const o = owned(); for (const i of need) o.add(i.key); localStorage.setItem(PURSE, String(coins() - sum)); localStorage.setItem(OWN, JSON.stringify([...o])); return true; }
export const hairItem = (n: number): Item => ({ key: `hair:${HAIRS[n].id}`, name: HAIRS[n].name, price: HAIRS[n].price }), clothItem = (n: number): Item => ({ key: `cloth:${CLOTHS[n].id}`, name: CLOTHS[n].name, price: CLOTHS[n].price }), deckItem = (n: number): Item => ({ key: `deck:${DECKS[n].id}`, name: DECKS[n].name, price: DECKS[n].price });
/** Buying an animated fabric unlocks it for all six riders. */
export const fabricItem = (id: string): Item | null => { const f = FABRICS.find((x) => x.id === id); return f ? { key: `fabric:${f.id}`, name: f.name, price: f.price } : null; };
/** The parts of a look that still have to be paid for; a colour used twice is paid once. */
export function unpaid(o: Outfit, x: Extras): Item[] { const l = [o.fabric ? fabricItem(o.fabric) : null, hairItem(x.hair), clothItem(x.top), clothItem(x.pants), deckItem(x.deck)].filter((i): i is Item => !!i && !has(i)); return l.filter((i, n) => l.findIndex((j) => j.key === i.key) === n); }
export const PLACE_COINS = [0, 60, 40, 25, 10];
/** Stadium runs pay by score, with less for each extra point so one huge combo is not a jackpot. */
export const parkCoins = (score: number) => Math.min(200, Math.floor(Math.sqrt(Math.max(0, score)) * 1.1));
