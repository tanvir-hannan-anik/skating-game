import { neon } from '@neondatabase/serverless';
import { cleanName, cleanSettings } from '../shared/settings';
import { json, type Env } from './env';
const DAYS = 7, COOKIE = '__Host-emb';
const hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Mix in a Worker-only secret before the database bcrypts it, so a database leak alone cannot be brute-forced. */
const pepper = async (env: Env, pw: string) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ADMIN_PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(pw.normalize('NFKC')))))); };
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]!), cookie = (v: string, age: number) => `${COOKIE}=${v}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
const weak = (p: unknown) => (typeof p !== 'string' || [...p].length < 10 ? 'Use at least 10 characters.' : p.length > 200 ? 'That password is too long.' : /^(.)\1+$/.test(p) || /^(password|1234567890|qwertyuiop)/i.test(p) ? 'Pick something harder to guess.' : null);
const hsv = (v: any) => { if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined; const c = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n)); return [c(v[0], -180, 180), c(v[1], 0, 2), c(v[2], 0.4, 1.4)]; };

export async function admin(req: Request, env: Env, path: string): Promise<Response> {
  const u = new URL(req.url), sql = neon(env.PANEL_DATABASE_URL), m = req.method, ip = req.headers.get('cf-connecting-ip') ?? 'local';
  if (m !== 'GET') { if (req.headers.get('origin') !== u.origin) return json({ error: 'Not allowed.' }, 403); if (!/^application\/json/.test(req.headers.get('content-type') ?? '')) return json({ error: 'Send JSON.' }, 415); }
  const body: any = m === 'GET' ? {} : await req.json().catch(() => ({})), log = (a: string, d = '') => sql`INSERT INTO admin_log (action, detail) VALUES (${a}, ${d.slice(0, 200)})`;
  const open = async (id: number) => { const t = token(); await sql`DELETE FROM admin_sessions WHERE expires_at < now()`; await sql`INSERT INTO admin_sessions (token_hash, user_id, expires_at, agent) VALUES (${await hex(t)}, ${id}, now() + make_interval(days => ${DAYS}), ${(req.headers.get('user-agent') ?? '').slice(0, 160)})`; await sql`UPDATE admin_users SET last_login = now(), failed = 0, locked_until = NULL WHERE id = ${id}`; return json({ ok: true }, 200, { 'set-cookie': cookie(t, DAYS * 86400) }); };

  if ((path === 'login' || path === 'setup') && m === 'POST') {
    if (!(await env.LOGINS.limit({ key: ip })).success) return json({ error: 'Too many tries. Wait a minute.' }, 429);
    if (path === 'setup') {
      const bad = weak(body.password); if (bad) return json({ error: bad }, 400); if (typeof body.token !== 'string') return json({ error: 'This link is not valid.' }, 400);
      const [r] = await sql`DELETE FROM admin_setup WHERE token_hash = ${await hex(body.token)} AND expires_at > now() RETURNING user_id`; if (!r) return json({ error: 'This link was already used or has expired. Create a new one.' }, 400);
      await sql`UPDATE admin_users SET pw_hash = crypt(${await pepper(env, body.password)}, gen_salt('bf', 11)) WHERE id = ${r.user_id}`; await sql`DELETE FROM admin_sessions WHERE user_id = ${r.user_id}`; await log('Password set from setup link'); return open(r.user_id);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '', pw = await pepper(env, typeof body.password === 'string' ? body.password.slice(0, 200) : ''), no = () => json({ error: 'Email or password is wrong.' }, 401);
    const [r] = await sql`SELECT id, coalesce(locked_until > now(), false) AS locked, pw_hash IS NOT NULL AND pw_hash = crypt(${pw}, pw_hash) AS ok FROM admin_users WHERE email = ${email}`;
    if (!r) { await sql`SELECT crypt(${pw}, gen_salt('bf', 11))`; return no(); } // same work for unknown emails
    if (r.locked) return json({ error: 'Too many wrong passwords. Try again in a few minutes.' }, 429);
    if (!r.ok) { await sql`UPDATE admin_users SET failed = failed + 1, locked_until = CASE WHEN failed + 1 >= 10 THEN now() + interval '10 minutes' END WHERE id = ${r.id}`; await sql`UPDATE admin_users SET failed = 0 WHERE id = ${r.id} AND failed >= 10`; await log('Failed sign-in'); return no(); }
    await log('Signed in'); return open(r.id);
  }
  // everything below needs a session
  const raw = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)__Host-emb=([\w-]+)/)?.[1], th = raw ? await hex(raw) : '', [me] = raw ? await sql`SELECT u.id, u.email FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ${th} AND s.expires_at > now()` : [];
  if (!me) return json({ error: 'Sign in first.' }, 401);
  const key = `${m} ${path}`;
  if (key === 'GET me') return json({ email: me.email });
  if (key === 'POST logout') { await sql`DELETE FROM admin_sessions WHERE token_hash = ${th}`; return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) }); }
  if (key === 'POST password') { const bad = weak(body.next); if (bad) return json({ error: bad }, 400); const [r] = await sql`UPDATE admin_users SET pw_hash = crypt(${await pepper(env, body.next)}, gen_salt('bf', 11)) WHERE id = ${me.id} AND pw_hash = crypt(${await pepper(env, String(body.current ?? '').slice(0, 200))}, pw_hash) RETURNING id`; if (!r) return json({ error: 'The current password is wrong.' }, 400); await sql`DELETE FROM admin_sessions WHERE user_id = ${me.id} AND token_hash <> ${th}`; await log('Password changed'); return json({ ok: true }); }
  if (key === 'GET overview') { const [[t], days, logs] = await Promise.all([sql`SELECT count(*)::int AS scores, count(DISTINCT lower(name))::int AS players, (count(*) FILTER (WHERE created_at > now() - interval '1 day'))::int AS today, (count(*) FILTER (WHERE mode = 'race'))::int AS race, (count(*) FILTER (WHERE mode = 'park'))::int AS park FROM scores`, sql`SELECT to_char(d, 'DD Mon') AS day, count(s.id)::int AS n FROM generate_series(current_date - 13, current_date, interval '1 day') d LEFT JOIN scores s ON s.created_at::date = d::date GROUP BY d ORDER BY d`, sql`SELECT at, action, detail FROM admin_log ORDER BY id DESC LIMIT 15`]); return json({ totals: t, days, logs }); }
  if (key === 'GET scores') { const mode = u.searchParams.get('mode') === 'park' ? 'park' : 'race', q = `%${(u.searchParams.get('q') ?? '').slice(0, 40).replace(/[\\%_]/g, '\\$&')}%`; return json({ scores: await sql`SELECT id::text, name, score, rider, time_ms, coins, avatar, created_at FROM scores WHERE mode = ${mode} AND name ILIKE ${q} ORDER BY score DESC, created_at LIMIT 100` }); }
  if (key === 'DELETE scores') { const ids = Array.isArray(body.ids) ? body.ids.filter((x: any) => /^\d{1,18}$/.test(String(x))).slice(0, 100).map(String) : [], r = ids.length ? await sql`DELETE FROM scores WHERE id = ANY(${ids}::bigint[]) RETURNING name, score` : []; if (r.length) await log('Scores deleted', r.map((x) => `${x.name} ${x.score}`).join(', ')); return json({ deleted: r.length }); }
  if (key === 'POST scores/avatar') { const ids = Array.isArray(body.ids) ? body.ids.filter((x: any) => /^\d{1,18}$/.test(String(x))).slice(0, 100).map(String) : [], r = ids.length ? await sql`UPDATE scores SET avatar = NULL WHERE id = ANY(${ids}::bigint[]) AND avatar IS NOT NULL RETURNING name` : []; if (r.length) await log('Pictures removed', r.map((x) => x.name).join(', ')); return json({ removed: r.length }); }
  if (key === 'GET settings') { const [r] = await sql`SELECT value FROM site_settings`; return json({ settings: cleanSettings(r?.value) }); }
  if (key === 'PUT settings') { const [old] = await sql`SELECT value FROM site_settings`, s = cleanSettings({ ...(old?.value ?? {}), ...(body.settings && typeof body.settings === 'object' ? body.settings : {}) }); await sql`INSERT INTO site_settings (id, value) VALUES (1, ${JSON.stringify(s)}::jsonb) ON CONFLICT (id) DO UPDATE SET value = excluded.value, updated_at = now()`; await log(body.settings?.prices ? 'Prices saved' : 'Settings saved', body.settings?.prices ? `${Object.keys(s.prices).length} set, sale ${s.sale.off}%` : ''); return json({ settings: s }); }
  if (key === 'GET outfits') return json({ outfits: await sql`SELECT id, rider, model, name, adj, enabled, sort FROM outfits ORDER BY sort, id` });
  if (key === 'PUT outfits') { const o = body.outfit ?? {}, name = cleanName(o.name, 32); if (!/^[a-z0-9-]{2,40}$/.test(o.id) || !/^[a-z]{2,12}$/.test(o.rider) || !/^[a-z0-9-]{2,40}$/.test(o.model) || !name) return json({ error: 'Give the outfit a name first.' }, 400); const adj: any = {}; for (const k of ['top', 'pants', 'hair']) { const v = hsv(o.adj?.[k]); if (v) adj[k] = v; } await sql`INSERT INTO outfits (id, rider, model, name, adj, enabled, sort) VALUES (${o.id}, ${o.rider}, ${o.model}, ${name}, ${JSON.stringify(adj)}::jsonb, ${o.enabled !== false}, ${Math.trunc(Number(o.sort)) || 0}) ON CONFLICT (id) DO UPDATE SET name = excluded.name, adj = excluded.adj, enabled = excluded.enabled, sort = excluded.sort, updated_at = now()`; await log('Outfit saved', name); return json({ ok: true }); }
  if (key === 'DELETE outfits') { const [r] = await sql`DELETE FROM outfits WHERE id = ${String(body.id ?? '')} RETURNING name`; if (r) await log('Outfit deleted', r.name); return json({ ok: true }); }
  return json({ error: 'Not found.' }, 404);
}
