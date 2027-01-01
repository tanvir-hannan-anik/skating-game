/** Everything the admin can tune without a deploy. Shared by the game, the Worker and the admin page. */
import { MUSIC, cleanMusic, type Music } from './music';
import { NO_SALE, cleanPrices, cleanSale, type Prices, type Sale } from './prices';
import { cleanDresses, type DressKey } from './dresses';
import { arrange, cleanOrder, type Orders } from './order';
import { RIDERS_OPEN, cleanCast, type RiderId, type Riders } from './riders';
export type SeasonId = 'clear' | 'autumn' | 'rain';
/** Order matters only for menus. */
export const ROAD_IDS = ['coast', 'mesa', 'riyadh', 'hill', 'snow', 'blossom', 'japan', 'korea', 'china', 'jungle', 'marine'] as const;
export type RoadId = (typeof ROAD_IDS)[number];
/** The roads that double back on themselves (race/lands.ts). */
export const WINDING_ROADS = ['snow', 'blossom', 'japan', 'korea', 'china', 'jungle'] as const;
/** Roads that stay hidden from players until the admin publishes them. */
export const NEW_ROADS = [...WINDING_ROADS, 'marine'] as const;
export const isNew = (r: RoadId) => (NEW_ROADS as readonly string[]).includes(r);
export type Roads = Record<RoadId, boolean>;
const ROADS_OPEN = Object.fromEntries(ROAD_IDS.map((r) => [r, !isNew(r)])) as Roads;
/** The roads players may pick, in menu order. */
export const openRoads = (s: { roads: Roads; order?: Orders }): RoadId[] => arrange(ROAD_IDS, s.order?.road, (r) => r).filter((r) => s.roads[r]);
/** `want` if it is published, otherwise the first road that is. */
export const openRoad = (s: { roads: Roads; order?: Orders }, want: RoadId): RoadId => (s.roads[want] ? want : openRoads(s)[0]);
/** An older room or link that names no road means the first one there was. */
export const cleanRoad = (v: unknown): RoadId => (ROAD_IDS.includes(v as RoadId) ? (v as RoadId) : 'hill');
export interface Settings {
  announcement: string; maintenance: boolean; maintenanceText: string; seasons: Record<SeasonId, boolean>; defaultSeason: SeasonId; defaultGfx: 'auto' | 'standard' | 'high' | 'ultra'; leaderboard: boolean; multiplayer: boolean; /** Neon Run, the open city; the admin opens it for a while */ city: boolean; /** which roads players can race on */ roads: Roads; /** which characters players can choose */ riders: Riders; /** who a new player starts as */ defaultRider: RiderId; /** how often everybody was sent back to the starter */ starterRound: number; /** which of the outfits for everyone players can wear */ dresses: DressKey[]; /** the order of things in the menus */ order: Orders;
  race: { traffic: number; rivalPace: number; topSpeed: number; coinValue: number }; park: { seconds: number }; prices: Prices; sale: Sale; music: Music;
}
export const DEFAULTS: Settings = { announcement: '', maintenance: false, maintenanceText: "We're waxing the rails. Back soon.", seasons: { clear: true, autumn: true, rain: true }, defaultSeason: 'clear', defaultGfx: 'auto', leaderboard: true, multiplayer: true, city: false, roads: ROADS_OPEN, riders: RIDERS_OPEN, defaultRider: 'kai', starterRound: 0, dresses: [], order: {}, race: { traffic: 12, rivalPace: 1, topSpeed: 1, coinValue: 50 }, park: { seconds: 120 }, prices: {}, sale: NO_SALE, music: MUSIC };
export const LIMITS = { traffic: [0, 12, 1], rivalPace: [0.7, 1.3, 0.05], topSpeed: [0.8, 1.2, 0.05], coinValue: [0, 500, 10], seconds: [30, 600, 10] } as const;
const num = (v: unknown, [lo, hi]: readonly [number, number, number], d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d), text = (v: unknown, n: number, d: string) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : d), one = <T extends string>(v: unknown, l: readonly T[], d: T) => (l.includes(v as T) ? (v as T) : d);
/** Accepts anything, returns a complete and in-range settings object. */
export function cleanSettings(x: any): Settings {
  const D = DEFAULTS, seasons = { clear: bool(x?.seasons?.clear, true), autumn: bool(x?.seasons?.autumn, true), rain: bool(x?.seasons?.rain, true) }; if (!seasons.clear && !seasons.autumn && !seasons.rain) seasons.clear = true;
  let def = one<SeasonId>(x?.defaultSeason, ['clear', 'autumn', 'rain'], D.defaultSeason); if (!seasons[def]) def = (Object.keys(seasons) as SeasonId[]).find((s) => seasons[s])!;
  const roads = Object.fromEntries(ROAD_IDS.map((r) => [r, bool(x?.roads?.[r], ROADS_OPEN[r])])) as Roads; if (!ROAD_IDS.some((r) => roads[r])) roads.coast = true;
  return { announcement: text(x?.announcement, 160, ''), maintenance: bool(x?.maintenance, false), maintenanceText: text(x?.maintenanceText, 200, D.maintenanceText) || D.maintenanceText, seasons, defaultSeason: def, defaultGfx: one(x?.defaultGfx, ['auto', 'standard', 'high', 'ultra'] as const, 'auto'), leaderboard: bool(x?.leaderboard, true), multiplayer: bool(x?.multiplayer, true), city: bool(x?.city, false), roads, ...cleanCast(x), dresses: cleanDresses(x?.dresses), order: cleanOrder(x?.order),
    race: { traffic: Math.round(num(x?.race?.traffic, LIMITS.traffic, 12)), rivalPace: num(x?.race?.rivalPace, LIMITS.rivalPace, 1), topSpeed: num(x?.race?.topSpeed, LIMITS.topSpeed, 1), coinValue: Math.round(num(x?.race?.coinValue, LIMITS.coinValue, 50)) }, park: { seconds: Math.round(num(x?.park?.seconds, LIMITS.seconds, 120)) }, prices: cleanPrices(x?.prices), sale: cleanSale(x?.sale), music: cleanMusic(x?.music) };
}
export const cleanName = (v: unknown, max = 16) => (typeof v === 'string' ? [...v.normalize('NFC').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, max).join('').trim() : '');
