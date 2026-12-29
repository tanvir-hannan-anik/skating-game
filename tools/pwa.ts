import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
/** After a build: lists every file worth keeping on the device (pack.json) and writes the service worker that serves them. */
export function pwa(): Plugin {
  let out = 'dist'; return { name: 'ember-pwa', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir); }, closeBundle() {
    const files: [string, number, string][] = [], walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'music') walk(f); /* songs are fetched when they are played */ } else { const b = fs.readFileSync(f); files.push(['/' + path.relative(out, f).split(path.sep).join('/'), b.length, createHash('sha256').update(b).digest('hex').slice(0, 10)]); } } };
    for (const d of ['js', 'assets']) if (fs.existsSync(path.join(out, d))) walk(path.join(out, d)); files.sort((a, b) => (a[0] < b[0] ? -1 : 1)); if (!files.length) return;
    fs.writeFileSync(path.join(out, 'pack.json'), JSON.stringify(files)); const art = Object.fromEntries(files.filter((f) => f[0].startsWith('/assets/')).map((f) => [f[0], f[2]])), js = files.filter((f) => f[0].startsWith('/js/')).map((f) => f[0]);
    fs.writeFileSync(path.join(out, 'sw.js'), WORKER.replace('__ART__', JSON.stringify(art)).replace('__JS__', JSON.stringify(js)));
  } };
}
const WORKER = `// Written by tools/pwa.ts. Art is served from the device while its content hash matches this build; pages come from the network first.
const ART = __ART__, JS = new Set(__JS__), STORE = 'ember-art', PAGE = 'ember-page';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(PAGE).then((c) => c.add(new Request('/', { cache: 'no-cache' }))).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(STORE); for (const r of await c.keys()) { const u = new URL(r.url), ok = u.pathname.startsWith('/js/') ? JS.has(u.pathname) : ART[u.pathname] === u.searchParams.get('v'); if (!ok) await c.delete(r); }
  await self.clients.claim();
})()));
const keep = async (key, res, store) => { if (res.ok && res.status === 200) { const copy = res.clone(); try { await (await caches.open(store)).put(key, copy); } catch { /* device full */ } } return res; };
const held = async (key, req) => { try { const hit = await (await caches.open(STORE)).match(key); if (hit) return hit; } catch { /* storage unavailable */ } return keep(key, await fetch(req), STORE); };
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin || q.headers.has('range')) return; const p = u.pathname;
  if (ART[p] && !u.search) { e.respondWith(held(p + '?v=' + ART[p], new Request(p + '?v=' + ART[p]))); return; }
  if (JS.has(p) && !u.search) { e.respondWith(held(p, q)); return; }
  if (q.mode === 'navigate' && (p === '/' || p === '/index.html')) e.respondWith((async () => {
    const old = async () => { try { return await (await caches.open(PAGE)).match('/'); } catch { return undefined; } }, net = fetch(q).then((r) => keep('/', r, PAGE));
    try { const slow = new Promise((k) => setTimeout(k, 5000)), first = await Promise.race([net, slow]); return first || (await old()) || (await net); } catch { return (await old()) || Response.error(); }
  })());
});
`;
