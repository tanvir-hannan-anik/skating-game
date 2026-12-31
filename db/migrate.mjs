// Applies db/schema.sql and (re)creates the two limited roles the Worker uses.
//   skate_app   public API: read/insert scores, read settings and outfits
//   skate_admin admin API: sessions, settings, outfits, moderation
// Usage: node --env-file=.env db/migrate.mjs   (ADMIN_DATABASE_URL, APP_DB_PASSWORD, PANEL_DB_PASSWORD)
import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';
const { ADMIN_DATABASE_URL: url, APP_DB_PASSWORD: app, PANEL_DB_PASSWORD: panel } = process.env, ok = (p) => /^[A-Za-z0-9]{24,}$/.test(p ?? '');
if (!url || !ok(app) || !ok(panel)) throw new Error('Set ADMIN_DATABASE_URL and alphanumeric APP_DB_PASSWORD / PANEL_DB_PASSWORD (24+ characters)');
const sql = neon(url), q = (s) => sql.query(s);
for (const s of fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').split(';').map((x) => x.trim()).filter(Boolean)) await q(s);
for (const [role, pw] of [['skate_app', app], ['skate_admin', panel]]) { const [r] = await sql.query('SELECT 1 AS ok FROM pg_roles WHERE rolname = $1', [role]); await q(`${r ? 'ALTER' : 'CREATE'} ROLE ${role} WITH LOGIN PASSWORD '${pw}'`); await q(`GRANT USAGE ON SCHEMA public TO ${role}`); }
await q('GRANT SELECT, INSERT ON scores TO skate_app'); await q('GRANT SELECT ON site_settings, outfits TO skate_app');
await q('GRANT SELECT, DELETE ON scores TO skate_admin'); await q('GRANT UPDATE (avatar) ON scores TO skate_admin'); await q('GRANT SELECT, INSERT, UPDATE ON site_settings, fitroom TO skate_admin'); await q('GRANT SELECT, INSERT, UPDATE, DELETE ON outfits, admin_sessions TO skate_admin'); await q('GRANT SELECT, DELETE ON admin_setup TO skate_admin'); await q('GRANT SELECT, UPDATE ON admin_users TO skate_admin'); await q('GRANT SELECT, INSERT ON admin_log TO skate_admin');
console.log('migrated');
