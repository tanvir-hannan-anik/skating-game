// Creates a one-time link for choosing (or resetting) the admin password. The password itself is never seen here.
// Usage: node --env-file=.env db/admin-link.mjs admin@example.com https://your-site.workers.dev
import { neon } from '@neondatabase/serverless';
import { createHash, randomBytes } from 'node:crypto';
const [email, site] = process.argv.slice(2); if (!/^\S+@\S+\.\S+$/.test(email ?? '') || !/^https?:\/\//.test(site ?? '')) throw new Error('Usage: admin-link.mjs <email> <site url>');
const sql = neon(process.env.ADMIN_DATABASE_URL), token = randomBytes(32).toString('base64url'), hash = createHash('sha256').update(token).digest('hex');
const [u] = await sql`INSERT INTO admin_users (email) VALUES (${email.toLowerCase()}) ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id`;
await sql`DELETE FROM admin_setup WHERE user_id = ${u.id}`; await sql`INSERT INTO admin_setup (token_hash, user_id, expires_at) VALUES (${hash}, ${u.id}, now() + interval '3 days')`;
console.log(`${site.replace(/\/$/, '')}/admin#setup=${token}`);
