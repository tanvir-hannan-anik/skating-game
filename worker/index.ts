import { neon } from '@neondatabase/serverless';
import { CODE, makeCode } from '../shared/protocol';
import { cleanName, cleanRoad, cleanSettings, openRoad, openRoads, type Settings } from '../shared/settings';
import { admin } from './admin';
import { SONG_ID } from '../shared/music';
import { cleanPulse, isBot } from '../shared/stats';
import { json, songBox, statBox, type Env } from './env';
import { parseScore } from './validate';
export { RaceRoom } from './room';
export { SongBox } from './songs';
export { StatBox } from './stats';

let memo: { at: number; body: { settings: Settings; outfits: unknown[] } } | null = null;
/** Public settings and outfits, remembered briefly per isolate so page loads rarely touch the database. */
async function config(env: Env) { if (memo && Date.now() - memo.at < 20_000) return memo.body; try { const sql = neon(env.DATABASE_URL), [[s], outfits] = await Promise.all([sql`SELECT value FROM site_settings`, sql`SELECT id, rider, model, name, adj, enabled, sort FROM outfits ORDER BY sort, id`]); memo = { at: Date.now(), body: { settings: cleanSettings(s?.value), outfits } }; } catch (e) { console.error('config', e instanceof Error ? e.message : e); if (!memo) return { settings: cleanSettings({}), outfits: [] }; } return memo.body; }

async function scores(req: Request, env: Env, u: URL, ip: string) {
  const sql = neon(env.DATABASE_URL);
  if (req.method === 'GET') { const mode = u.searchParams.get('mode'); if (mode !== 'race' && mode !== 'park') return json({ error: 'Unknown mode.' }, 400); // one row per name: their best
    return json({ scores: await sql`SELECT name, score, rider, time_ms, avatar FROM (SELECT DISTINCT ON (lower(name)) name, score, rider, time_ms, avatar, created_at FROM scores WHERE mode = ${mode} ORDER BY lower(name), score DESC, created_at) t ORDER BY score DESC, created_at LIMIT 10` }); }
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, { allow: 'GET, POST' });
  if (!(await env.POSTS.limit({ key: ip })).success) return json({ error: 'Too many posts. Wait a minute.' }, 429); if (!(await config(env)).settings.leaderboard) return json({ error: 'The leaderboard is closed right now.' }, 403);
  const text = await req.text(); if (text.length > 14_000) return json({ error: 'Too large.' }, 413); let body: unknown; try { body = JSON.parse(text); } catch { return json({ error: 'Send a JSON body.' }, 400); } const s = parseScore(body); if (typeof s === 'string') return json({ error: s }, 400);
  await sql`INSERT INTO scores (mode, name, rider, score, time_ms, coins, avatar) VALUES (${s.mode}, ${s.name}, ${s.rider}, ${s.score}, ${s.time_ms}, ${s.coins}, ${s.avatar})`; const [r] = await sql`SELECT 1 + count(DISTINCT lower(name))::int AS rank FROM scores WHERE mode = ${s.mode} AND score > ${s.score} AND lower(name) <> lower(${s.name})`; return json({ rank: r.rank }, 201);
}
/** A note from an open game. The network's rough place is kept, the address itself is not. */
async function pulse(req: Request, env: Env, ip: string) {
  const none = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }), ua = (req.headers.get('user-agent') ?? '').slice(0, 400); if (isBot(ua)) return none();
  const text = await req.text(); if (text.length > 6000) return json({ error: 'Too large.' }, 413); let x: unknown; try { x = JSON.parse(text); } catch { return json({ error: 'Send a JSON body.' }, 400); } const p = cleanPulse(x); if (!p) return json({ error: 'Not a play note.' }, 400);
  // a campus or a phone network shares one address, so the address gets a wide limit and each player a narrow one
  if (!(await env.CROWD.limit({ key: ip })).success || !(await env.PULSES.limit({ key: p.v })).success) return json({ error: 'Too many notes.' }, 429);
  const cf = (req.cf ?? {}) as { country?: string; region?: string; city?: string }, s = (v: unknown, n: number) => cleanName(v, n); await statBox(env).pulse(p, { ua, country: s(cf.country ?? req.headers.get('cf-ipcountry'), 2), region: s(cf.region, 60), city: s(cf.city, 60) }); return none();
}
/** A song never changes once it is up, so browsers may keep it. Parts are read one after another as the player takes them. */
async function song(env: Env, id: string) {
  const box = songBox(env), about = SONG_ID.test(id) ? await box.about(id) : null; if (!about) return json({ error: 'No such song.' }, 404); let n = 0;
  return new Response(new ReadableStream({ async pull(c) { const b = n < about.parts ? await box.part(id, n++) : null; if (b) c.enqueue(new Uint8Array(b)); else c.close(); } }), { headers: { 'content-type': about.type, 'content-length': String(about.size), 'cache-control': 'public, max-age=2592000, immutable', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline' } });
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const u = new URL(req.url), p = u.pathname, ip = req.headers.get('cf-connecting-ip') ?? 'local'; if (!p.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (p.startsWith('/api/admin/')) { const r = await admin(req, env, p.slice(11)); if (req.method !== 'GET') memo = null; return r; }
      const o = req.headers.get('origin'), foreign = !!o && o !== u.origin; if (foreign && (req.method !== 'GET' || req.headers.get('upgrade'))) return json({ error: 'Not allowed.' }, 403);
      if (p === '/api/config' && req.method === 'GET') return json(await config(env));
      if (p.startsWith('/api/song/') && req.method === 'GET') return await song(env, p.slice(10));
      if (p === '/api/pulse' && req.method === 'POST') return await pulse(req, env, ip);
      if (p === '/api/scores') return await scores(req, env, u, ip);
      if (p === '/api/rooms' && req.method === 'POST') { const { settings: s } = await config(env); if (!s.multiplayer || s.maintenance) return json({ error: 'Multiplayer is closed right now.' }, 403); if (!(await env.ROOM_LIMIT.limit({ key: ip })).success) return json({ error: 'Too many rooms. Wait a minute.' }, 429); const b: any = await req.json().catch(() => ({})), season = ['clear', 'autumn', 'rain'].includes(b?.season) ? b.season : s.defaultSeason; for (let i = 0; i < 5; i++) { const code = makeCode(); if (await env.ROOMS.get(env.ROOMS.idFromName(code)).open(code, season, s.race, openRoad(s, cleanRoad(b?.road)), openRoads(s))) return json({ code }, 201); } return json({ error: "Couldn't make a room. Try again." }, 503); }
      const r = p.match(/^\/api\/rooms\/([A-Z0-9]{5})(\/ws)?$/); if (r) { if (!CODE.test(r[1])) return json({ error: 'That room code is not valid.' }, 404); const room = env.ROOMS.get(env.ROOMS.idFromName(r[1])); if (r[2]) return req.headers.get('upgrade') === 'websocket' ? room.fetch(req) : json({ error: 'Expected a WebSocket.' }, 426); const info = await room.peek(); return info ? json(info) : json({ error: 'This room has closed.' }, 404); }
      return json({ error: 'Not found.' }, 404);
    } catch (e) { console.error(p, e instanceof Error ? e.message : e); return json({ error: 'Something went wrong on our side. Try again.' }, 503); }
  },
};
