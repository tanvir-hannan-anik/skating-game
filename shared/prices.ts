/** Shop prices the admin can set without a deploy. Items without an entry keep the price written in the game. */
export interface PriceRow { /** coins, 0 = free */ price?: number; /** percent off this item */ off?: number }
export interface Sale { /** percent off everything */ off: number; name: string; /** last moment of the sale (ms), 0 = until switched off */ until: number }
export type Prices = Record<string, PriceRow>;
export const PRICE_MAX = 100_000, OFF_MAX = 90, NO_SALE: Sale = { off: 0, name: '', until: 0 };
/** What every new player starts with. These stay free, or nobody could begin. */
export const STARTER: readonly string[] = ['rider:kai', 'fit:kai-sunline'];
const KEY = /^(rider|fit|hair|cloth|fabric|deck|hat):[a-z0-9-]{1,40}$/, int = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : undefined);
export function cleanPrices(x: unknown): Prices {
  const out: Prices = {}; if (!x || typeof x !== 'object' || Array.isArray(x)) return out; let n = 0;
  for (const [k, v] of Object.entries(x as Record<string, any>)) { if (!KEY.test(k) || STARTER.includes(k) || !v || typeof v !== 'object') continue; const price = int(v.price, PRICE_MAX), off = int(v.off, OFF_MAX), r: PriceRow = {}; if (price !== undefined) r.price = price; if (off) r.off = off; if (r.price === undefined && !r.off) continue; out[k] = r; if (++n >= 600) break; }
  return out;
}
export const cleanSale = (x: any): Sale => ({ off: int(x?.off, OFF_MAX) ?? 0, name: typeof x?.name === 'string' ? x.name.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 40) : '', until: int(x?.until, 8.64e15) ?? 0 });
export const saleOn = (s: Sale, now = Date.now()) => s.off > 0 && (!s.until || now < s.until);
/** The larger of the item's own discount and the sale applies; they never add up. A discount never makes a paid item free. */
export function quote(key: string, base: number, p: Prices, s: Sale, now = Date.now()): { was: number; price: number; off: number } {
  if (STARTER.includes(key)) return { was: 0, price: 0, off: 0 }; const r = p[key], was = r?.price ?? base, off = Math.max(r?.off ?? 0, saleOn(s, now) ? s.off : 0); return { was, price: was > 0 ? Math.max(1, Math.round((was * (100 - off)) / 100)) : 0, off: was > 0 ? off : 0 };
}
