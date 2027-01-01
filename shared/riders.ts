/** Who can be played. Shared by the game, the Worker and the admin page, which decides who players meet and who they start as. */
export const RIDER_IDS = ['kai', 'mika', 'toma', 'yuki', 'sora', 'rin', 'leo', 'jin', 'kuro', 'zed', 'nox', 'tao', 'raya', 'akane', 'mint', 'nova', 'yuna', 'skye', 'blaze', 'dario', 'sol', 'vera', 'mei', 'shiro'] as const;
import { arrange, type Orders } from './order';
export type RiderId = (typeof RIDER_IDS)[number];
/** The first six are open from the start; everyone else waits until the admin shows them. */
export const FIRST_RIDERS: readonly RiderId[] = RIDER_IDS.slice(0, 6);
export const isNewRider = (r: RiderId) => !FIRST_RIDERS.includes(r);
export type Riders = Record<RiderId, boolean>;
export const RIDERS_OPEN = Object.fromEntries(RIDER_IDS.map((r) => [r, !isNewRider(r)])) as Riders;
export interface Cast { riders: Riders; /** who a new player starts as; always one of those shown */ defaultRider: RiderId; /** goes up by one each time the admin sends everybody back to the starter */ starterRound: number; order?: Orders }
export const isRiderId = (v: unknown): v is RiderId => (RIDER_IDS as readonly unknown[]).includes(v);
/** The characters players see: in the admin's order, or else the default one first. */
export const openRiders = (s: Cast): RiderId[] => (s.order?.rider?.length ? arrange(RIDER_IDS, s.order.rider, (r) => r).filter((r) => s.riders[r]) : [s.defaultRider, ...RIDER_IDS.filter((r) => s.riders[r] && r !== s.defaultRider)]);
/** Accepts anything. Somebody is always shown, and the default is always somebody who is shown. */
export function cleanCast(x: any): Cast {
  const riders = Object.fromEntries(RIDER_IDS.map((r) => [r, typeof x?.riders?.[r] === 'boolean' ? x.riders[r] : RIDERS_OPEN[r]])) as Riders; if (!RIDER_IDS.some((r) => riders[r])) riders.kai = true;
  const want: unknown = x?.defaultRider, round = Number(x?.starterRound); return { riders, starterRound: Number.isSafeInteger(round) && round > 0 ? round : 0, defaultRider: isRiderId(want) && riders[want] ? want : riders.kai ? 'kai' : RIDER_IDS.find((r) => riders[r])! };
}
/** Whether this device still has to go back to the starter: once for every time the admin asked, never again after that. */
export const backToStarter = (s: Cast, seen: string | null) => s.starterRound > (Number(seen) || 0);
