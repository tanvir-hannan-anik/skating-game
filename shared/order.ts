/** In which order players meet things: roads, characters, clothes, boards. The admin arranges them; anything not arranged keeps the place it has in the game, after the arranged ones. Only the menus follow this order. Looks and rooms refer to things by id or by their fixed position, so arranging never changes what a player wears. */
export const ORDER_KINDS = ['road', 'rider', 'fit', 'dress', 'fabric', 'deck', 'hat', 'cloth', 'hair', 'site'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];
export type Orders = Partial<Record<OrderKind, string[]>>;
const MAX = 400, ID = /^[a-z0-9-]{1,40}$/;
/** Accepts anything; keeps known kinds and sound ids, each once. */
export function cleanOrder(x: unknown): Orders {
  const out: Orders = {}; if (!x || typeof x !== 'object') return out;
  for (const k of ORDER_KINDS) { const l = (x as Record<string, unknown>)[k]; if (!Array.isArray(l)) continue; const ids = [...new Set(l.filter((v): v is string => typeof v === 'string' && ID.test(v)))].slice(0, MAX); if (ids.length) out[k] = ids; }
  return out;
}
export function arrange<T>(list: readonly T[], order: readonly string[] | undefined, id: (x: T) => string): T[] {
  if (!order?.length) return [...list]; const at = new Map(order.map((k, i) => [k, i])), far = order.length; return list.map((x, i) => ({ x, n: at.get(id(x)) ?? far + i })).sort((a, b) => a.n - b.n).map((e) => e.x);
}
