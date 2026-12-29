import type { RoadId, SeasonId } from '../../shared/settings';
import type { Outfit } from '../skater/wardrobe';
import { isTouch } from './quality';
/** Fetches what the player will need later (other weather, roads, riders, stadiums) while they are in the menu or racing, one small file at a time, and keeps it on the device. tools/pwa.ts writes the list; public files are served from the cache by /sw.js. */
type File = [path: string, bytes: number, hash: string];
interface Now { road: RoadId; season: SeasonId; rider: Outfit; /** the open city can be played */ city?: boolean }
const cityArt = (p: string) => /^\/assets\/(city\/|char\/street-)/.test(p);
export const STORE = 'ember-art', keyOf = ([p, , h]: File) => (p.startsWith('/js/') ? p : `${p}?v=${h}`);
/** 0 is wanted soonest. 0 to 2 are the essentials, all that a metered connection gets. */
export function rank(p: string, n: Now): number {
  if (p.startsWith('/js/')) return /(woff2|\.css|admin|preview)/.test(p) ? 3 : 0; if (p.startsWith('/assets/ui/')) return 1; const c = /^\/assets\/char\/([a-z]+)-([a-z]+)\./.exec(p);
  if (p.startsWith('/assets/sky/')) { const own = n.road === 'hill' ? !/\/(coast|mesa|riyadh)-/.test(p) : p.includes(`/${n.road}-`) || p.endsWith('/coast-rain.webp'); return own ? 0 : 2; } if (c) return `${c[1]}-${c[2]}` === n.rider.model ? 0 : c[1] === n.rider.rider ? 2 : 4; return 3;
}
export type Plan = { most: number; rank: number; lanes: number };
/** How much to fetch on this connection. `null` means nothing. */
export function plan(c: { saveData?: boolean; effectiveType?: string; type?: string } | undefined, touch: boolean): Plan | null {
  if (c?.saveData || /2g/.test(c?.effectiveType ?? '')) return null; const metered = c?.type === 'cellular' || c?.effectiveType === '3g' || (touch && !c?.type); return metered ? { most: 9e6, rank: 2, lanes: 1 } : { most: 1e9, rank: 9, lanes: touch ? 2 : 3 };
}
const wait = (ms: number) => new Promise<void>((k) => setTimeout(k, ms)), MB = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);
class Pack {
  readonly able = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'caches' in globalThis && import.meta.env.PROD; private list: File[] = []; private have = new Set<string>(); private racing = false; private online = false; private live = false; private state = ''; private views = new Set<HTMLElement>(); private now?: Now;
  get on() { return localStorage.getItem('ember.pack') !== '0'; } set on(v: boolean) { localStorage.setItem('ember.pack', v ? '1' : '0'); if (v) void this.run(); this.show(); }
  /** racing: slow down. online: stop, the connection belongs to the race. */
  busy(racing: boolean, online = false) { this.racing = racing; this.online = racing && online; }
  label() { const e = document.createElement('p'); e.style.color = 'var(--dim)'; this.views.forEach((v) => v.isConnected || this.views.delete(v)); this.views.add(e); this.show(); return e; }
  private show() { const all = this.list.reduce((a, f) => a + f[1], 0), got = this.list.reduce((a, f) => a + (this.have.has(keyOf(f)) ? f[1] : 0), 0), t = !all ? 'Weather, roads and riders are fetched ahead so they open at once.' : `${MB(got)} of ${MB(all)} MB is on this device.${this.state ? ` ${this.state}` : ''}`; for (const v of this.views) v.textContent = t; }
  async start(now: Now) {
    this.now = now; if (!this.able) return; try { await navigator.serviceWorker.register('/sw.js'); await wait(2500); this.list = await (await fetch('/pack.json', { cache: 'no-cache' })).json(); this.have = new Set((await (await caches.open(STORE)).keys()).map((r) => r.url.slice(location.origin.length))); this.show(); void this.run(); } catch { /* private windows and old browsers simply load things when needed */ }
    (navigator as any).connection?.addEventListener?.('change', () => void this.run());
  }
  private async run() {
    if (this.live || !this.list.length || !this.on || !this.now) return; const p = plan((navigator as any).connection, isTouch()); if (!p) { this.state = 'Waiting for a better connection.'; this.show(); return; }
    const n = this.now, est = await navigator.storage?.estimate?.().catch(() => undefined), room = est?.quota ? (est.quota - (est.usage ?? 0)) / 3 : 6e7; let left = Math.min(p.most, room);
    const todo = this.list.filter((f) => n.city || !cityArt(f[0])).map((f) => ({ f, r: rank(f[0], n) })).filter((x) => x.r <= p.rank).sort((a, b) => a.r - b.r || a.f[1] - b.f[1]).map((x) => x.f).filter((f) => (left -= f[1]) >= 0 && !this.have.has(keyOf(f))); if (!todo.length) { this.state = ''; this.show(); return; }
    this.live = true; this.state = 'Downloading.'; const store = await caches.open(STORE); let bad = 0;
    const lane = async (i: number) => { while (todo.length && this.on && bad < 4) {
      if (document.hidden || this.online || (this.racing && i > 0)) { await wait(1500); continue; } const f = todo.shift()!, k = keyOf(f);
      try { const r = await fetch(k, { priority: 'low' } as RequestInit); if (!r.ok) throw new Error(String(r.status)); await store.put(k, r); this.have.add(k); this.show(); } catch { bad++; await wait(4000 * bad); }
      await wait(this.racing ? 700 : 60);
    } };
    await Promise.all(Array.from({ length: p.lanes }, (_, i) => lane(i))); this.live = false; this.state = ''; this.show();
  }
}
export const pack = new Pack();
