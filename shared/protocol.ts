import type { RoadId, SeasonId, Settings } from './settings';
/** Room protocol. Clients simulate themselves; the room owns membership, the clock, the start and the result. */
export const MAX_PLAYERS = 4, MIN_PLAYERS = 2, CODE = /^[A-HJ-NP-Z2-9]{5}$/;
export const makeCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(5)); return [...b].map((x) => A[x % 32]).join(''); };
export interface Member { slot: number; name: string; rider: string; outfit: string; ready: boolean; online: boolean; loaded: boolean; out: boolean; time: number | null; coins: number; wins: number }
export type Phase = 'lobby' | 'loading' | 'racing' | 'results';
export interface RoomView { code: string; phase: Phase; season: SeasonId; road: RoadId; host: number; round: number; startAt: number; members: Member[]; tune: Settings['race'] }
export type ToServer = { t: 'hello'; pid: string; name: string; rider: string; outfit: string } | { t: 'me'; name?: string; rider?: string; outfit?: string; ready?: boolean } | { t: 'season'; v: SeasonId } | { t: 'road'; v: RoadId } | { t: 'start' } | { t: 'loaded'; round: number } | { t: 's'; a: number[] } | { t: 'fin'; round: number; time: number; coins: number } | { t: 'again' } | { t: 'kick'; slot: number } | { t: 'ping'; c: number } | { t: 'bye' };
export type ToClient = { t: 'room'; you: number; room: RoomView } | { t: 'go'; round: number; at: number; now: number } | { t: 's'; i: number; a: number[] } | { t: 'pong'; c: number; s: number } | { t: 'err'; m: string; fatal: boolean };
/** packed rider state: [clock ms, s, x, h, v, vx, vh, flags, steer, crouch, push, trick, bail, slide] */
export const STATE_LEN = 14;
export const validState = (a: unknown): a is number[] => Array.isArray(a) && a.length === STATE_LEN && a.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9);
