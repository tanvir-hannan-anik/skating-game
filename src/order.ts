import { arrange, type OrderKind, type Orders } from '../shared/order';
import { SITES, siteOf } from './park/sites';
/** The admin's order of things, for every menu. */
let orders: Orders = {};
export const setOrder = (o: Orders) => { orders = o; };
export const sorted = <T>(kind: OrderKind, list: readonly T[], id: (x: T) => string): T[] => arrange(list, orders[kind], id);
/** For lists whose first entry means "nothing chosen": that one stays first. Each entry comes with its fixed position, which is what a look stores. */
export function ranked<T extends { id: string }>(kind: OrderKind, list: readonly T[]): [T, number][] { const all = list.map((x, n): [T, number] => [x, n]); return [all[0], ...sorted(kind, all.slice(1), ([x]) => x.id)]; }
/** The stadium this player used last, or the first one on the list. */
export const mySite = () => siteOf(localStorage.getItem('ember.site') ?? sorted('site', SITES, (s) => s.id)[0].id);
