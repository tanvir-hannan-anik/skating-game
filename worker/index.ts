import { neon } from '@neondatabase/serverless';
import { parseScore } from './validate';
interface Env { DATABASE_URL: string; ASSETS: { fetch(r: Request): Promise<Response> }; POSTS: { limit(o: { key: string }): Promise<{ success: boolean }> } }
const json = (b: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const u = new URL(req.url);
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (u.pathname !== '/api/scores') return json({ error: 'Not found.' }, 404);
    try {
      const sql = neon(env.DATABASE_URL);
      if (req.method === 'GET') {
        const mode = u.searchParams.get('mode'); if (mode !== 'race' && mode !== 'park') return json({ error: 'Unknown mode.' }, 400);
        // one row per name: their best
        const scores = await sql`SELECT name, score, rider, time_ms FROM (SELECT DISTINCT ON (lower(name)) name, score, rider, time_ms, created_at FROM scores WHERE mode = ${mode} ORDER BY lower(name), score DESC, created_at) t ORDER BY score DESC, created_at LIMIT 10`;
        return json({ scores });
      }
      if (req.method === 'POST') {
        const o = req.headers.get('origin'); if (o && new URL(o).host !== u.host) return json({ error: 'Not allowed.' }, 403);
        if (!(await env.POSTS.limit({ key: req.headers.get('cf-connecting-ip') ?? 'local' })).success) return json({ error: 'Too many posts. Wait a minute.' }, 429);
        const text = await req.text(); if (text.length > 1000) return json({ error: 'Too large.' }, 413);
        let body: unknown; try { body = JSON.parse(text); } catch { return json({ error: 'Send a JSON body.' }, 400); }
        const s = parseScore(body); if (typeof s === 'string') return json({ error: s }, 400);
        await sql`INSERT INTO scores (mode, name, rider, score, time_ms, coins) VALUES (${s.mode}, ${s.name}, ${s.rider}, ${s.score}, ${s.time_ms}, ${s.coins})`;
        const [r] = await sql`SELECT 1 + count(DISTINCT lower(name))::int AS rank FROM scores WHERE mode = ${s.mode} AND score > ${s.score} AND lower(name) <> lower(${s.name})`;
        return json({ rank: r.rank }, 201);
      }
      return json({ error: 'Method not allowed.' }, 405, { allow: 'GET, POST' });
    } catch (e) { console.error('scores', e instanceof Error ? e.message : e); return json({ error: 'The leaderboard is unavailable right now.' }, 503); }
  },
};
