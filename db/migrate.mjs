// Applies db/schema.sql and creates the least-privilege role the Worker uses.
// Usage: ADMIN_DATABASE_URL=... APP_DB_PASSWORD=... node db/migrate.mjs
import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';
const { ADMIN_DATABASE_URL: url, APP_DB_PASSWORD: pw } = process.env;
if (!url || !/^[A-Za-z0-9]{24,}$/.test(pw ?? '')) throw new Error('Set ADMIN_DATABASE_URL and an alphanumeric APP_DB_PASSWORD (24+ characters)');
const sql = neon(url);
for (const s of fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').split(';').map((x) => x.trim()).filter(Boolean)) await sql.query(s);
const [r] = await sql.query("SELECT 1 AS ok FROM pg_roles WHERE rolname = 'skate_app'");
await sql.query(`${r ? 'ALTER' : 'CREATE'} ROLE skate_app WITH LOGIN PASSWORD '${pw}'`);
await sql.query('GRANT USAGE ON SCHEMA public TO skate_app');
await sql.query('GRANT SELECT, INSERT ON scores TO skate_app');
console.log('migrated');
