/** The player's coins and what they have bought. Kept on the device: coins buy looks only, never an advantage. */
import { NO_SALE, quote, type Prices, type Sale } from '../shared/prices';
import { CHARS, MODELS, outfit, type Outfit } from './skater/wardrobe';
import { DRESSES, type Dress } from './skater/dresses';
import { CLOTHS, DECKS, FABRICS, HAIRS, HATS, PLAIN, readLook, type Extras } from './skater/wardrobe-items';
const PURSE = 'ember.coins', OWN = 'ember.own', GIFT = 100;
export interface Item { key: string; name: string; price: number; /** price before the discount */ was?: number }
let book: Prices = {}, sale: Sale = NO_SALE, first = 'kai';
/** Prices and sale from the admin portal. The character everyone starts as is free, with one outfit. */
export const setPrices = (p: Prices, s: Sale, starter = 'kai') => { book = p; sale = s; first = starter; };
const item = (key: string, name: string, base: number): Item => { const q = quote(key, base, book, sale); if (key === `rider:${first}` || key === `fit:${MODELS.find((m) => m.rider === first)?.id}`) return { key, name, price: 0 }; return { key, name, price: q.price, was: q.off ? q.was : undefined }; };
const num = (v: string | null, d: number) => { const n = Math.floor(Number(v)); return v !== null && Number.isFinite(n) && n >= 0 ? Math.min(n, 9_999_999) : d; };
export const coins = () => num(localStorage.getItem(PURSE), GIFT);
export const earn = (n: number) => { if (n > 0) localStorage.setItem(PURSE, String(coins() + Math.floor(n))); return coins(); };
const owned = (): Set<string> => { try { const l = JSON.parse(localStorage.getItem(OWN) ?? '[]'); return new Set(Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
export const has = (i: Item | null) => !i || i.price <= 0 || owned().has(i.key);
export function buy(items: Item[]): boolean { const need = items.filter((i) => !has(i)), sum = need.reduce((a, i) => a + i.price, 0); if (sum > coins()) return false; const o = owned(); for (const i of need) o.add(i.key); localStorage.setItem(PURSE, String(coins() - sum)); localStorage.setItem(OWN, JSON.stringify([...o])); return true; }
export const hairItem = (n: number) => item(`hair:${HAIRS[n].id}`, HAIRS[n].name, HAIRS[n].price), clothItem = (n: number) => item(`cloth:${CLOTHS[n].id}`, CLOTHS[n].name, CLOTHS[n].price), deckItem = (n: number) => item(`deck:${DECKS[n].id}`, DECKS[n].name, DECKS[n].price), hatItem = (n: number) => item(`hat:${HATS[n].id}`, HATS[n].name, HATS[n].price);
/** Riders and ordinary outfits are free unless the admin prices them. */
export const riderItem = (id: string) => item(`rider:${id}`, CHARS.find((c) => c.id === id)?.name ?? id, 0);
/** An ordinary outfit, or the animated fabric it is made of. Clothes for everyone are bought once for all characters. */
export const dressItem = (d: Dress): Item => item(`fit:all-${d.key}`, d.name, 0);
export const fitItem = (o: Outfit): Item => { const id = readLook(o.id).id, d = o.dress && DRESSES.find((x) => x.key === o.dress); return (d && dressItem(d)) || (o.fabric && fabricItem(o.fabric)) || item(`fit:${id}`, outfit(id)?.name ?? o.name, 0); };
/** Buying an animated fabric unlocks it for every rider. */
export const fabricItem = (id: string): Item | null => { const f = FABRICS.find((x) => x.id === id); return f ? item(`fabric:${f.id}`, f.name, f.price) : null; };
/** The parts of a look that still have to be paid for; a colour used twice is paid once. */
export function unpaid(o: Outfit, x: Extras): Item[] { const l = [riderItem(o.rider), fitItem(o), hairItem(x.hair), clothItem(x.top), clothItem(x.pants), deckItem(x.deck), hatItem(x.hat)].filter((i) => !has(i)); return l.filter((i, n) => l.findIndex((j) => j.key === i.key) === n); }
/** Pay for something used at once, such as a revive. */
export function spend(n: number): boolean { const c = coins(); if (n < 0 || c < n) return false; localStorage.setItem(PURSE, String(c - n)); return true; }
export const PLACE_COINS = [0, 60, 40, 25, 10];
/** Stadium runs pay by score, with less for each extra point so one huge combo is not a jackpot. */
export const parkCoins = (score: number) => Math.min(200, Math.floor(Math.sqrt(Math.max(0, score)) * 1.1));
/** Whatever a player already wears stays theirs when it gets a price later. */
export function keepWorn(looks: Outfit[]) { const o = owned(), n = o.size; for (const f of looks) for (const i of unpaid(f, f.extras ?? PLAIN)) o.add(i.key); if (o.size > n) localStorage.setItem(OWN, JSON.stringify([...o])); }
