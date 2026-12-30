import type { RaceRoom } from './room';
import type { SongBox } from './songs';
import type { StatBox } from './stats';
interface Limiter { limit(o: { key: string }): Promise<{ success: boolean }> }
export interface Env { DATABASE_URL: string; PANEL_DATABASE_URL: string; ADMIN_PEPPER: string; ASSETS: { fetch(r: Request): Promise<Response> }; POSTS: Limiter; LOGINS: Limiter; ROOM_LIMIT: Limiter; ROOMS: DurableObjectNamespace<RaceRoom>; SONGS: DurableObjectNamespace<SongBox>; STATS: DurableObjectNamespace<StatBox>; PULSES: Limiter; CROWD: Limiter }
export const songBox = (env: Env) => env.SONGS.get(env.SONGS.idFromName('songs'));
export const statBox = (env: Env) => env.STATS.get(env.STATS.idFromName('stats'));
export const json = (b: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h } });
