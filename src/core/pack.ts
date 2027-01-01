import { RIDER_IDS, RIDERS_OPEN, type Riders } from '../../shared/riders';
import { NEW_ROADS, WINDING_ROADS, type RoadId, type Roads, type SeasonId } from '../../shared/settings';
import { SKIES } from '../race/roads';
import type { Outfit } from '../skater/wardrobe';
import { bodyOf, headOf } from '../skater/dresses';
import { isTouch } from './quality';
/** Fetches the whole game (weather, roads, riders, stadiums) before the player needs it, while they are in a menu and never during a run, and keeps it on the device. tools/pwa.ts writes the list; public files are served from the cache by /sw.js. */
export type File = [path: string, bytes: number, hash: string];
interface Now { road: RoadId; season: SeasonId; rider: Outfit; /** the open city can be played */ city?: boolean; /** published roads */ roads?: Roads; /** characters players can choose */ riders?: Riders; /** outfits for everyone that are shown */ dresses?: readonly string[] }
const cityArt = (p: string) => /^\/assets\/(city\/|char\/street-)/.test(p);
export const STORE = 'ember-art', keyOf = ([p, , h]: File) => (p.startsWith('/js/') ? p : `${p}?v=${h}`);
/** 0 is wanted soonest. */
export function rank(p: string, n: Now): number {
  if (p.startsWith('/js/')) return /(woff2|\.css)/.test(p) ? 3 : 0; if (p.startsWith('/assets/ui/')) return 1; const c = /^\/assets\/char\/([a-z]+)-([a-z]+)\./.exec(p); if (p.startsWith('/assets/wear/')) return p.includes(`/${bodyOf(n.rider.rider)}-${n.rider.dress}.`) ? 0 : 5;
  if (p.startsWith('/assets/sky/')) { return SKIES[n.road].some((s) => p.endsWith(`/${s}.webp`)) ? 0 : 2; } if (c) return `${c[1]}-${c[2]}` === (n.rider.dress ? headOf(n.rider.rider) : n.rider.model) ? 0 : c[1] === n.rider.rider ? 2 : 4; return 3;
}
/** Files that only roads still waiting to be published need. */
const waiting = (p: string, roads?: Roads) => { const shut = NEW_ROADS.filter((r) => !roads?.[r]), open = Object.keys(SKIES).filter((r) => !(shut as string[]).includes(r)) as RoadId[]; const winding = WINDING_ROADS.some((r) => roads?.[r]), marine = !!roads?.marine; if (/^\/(js\/lands-|assets\/lands\/)/.test(p)) return !winding; if (/^\/js\/(marine|desi)-/.test(p)) return !marine; if (/^\/js\/rides-/.test(p)) return !winding && !marine; const card = /^\/assets\/ui\/road-([a-z]+)\./.exec(p); if (card) return (shut as string[]).includes(card[1]); const sky = /^\/assets\/sky\/([a-z-]+)\./.exec(p)?.[1]; return !!sky && shut.some((r) => SKIES[r].includes(sky)) && !open.some((r) => SKIES[r].includes(sky)); };
/** Models and pictures of characters the admin does not show. */
const absent = (p: string, riders: Riders = RIDERS_OPEN) => { const m = /^\/assets\/(?:char\/|ui\/(?:face|fit)-)([a-z]+)[-.]/.exec(p); return !!m && (RIDER_IDS as readonly string[]).includes(m[1]) && !riders[m[1] as keyof Riders]; };
/** What a player can use: of the clothes for everyone only those the admin shows, cut for the player's own character (the rest come when somebody is dressed in them), no hidden characters, no admin pages or fitting room, nothing of the open city while it is closed, nothing of roads that are not published. */
export const wanted = (l: File[], city?: boolean, roads?: Roads, riders?: Riders, rider?: Outfit, dresses: readonly string[] = []) => l.filter(([p]) => { const d = /^\/assets\/(?:wear\/([a-z])|ui\/dress)-([a-z]+)\./.exec(p); return !d || (dresses.includes(d[2]) && (!d[1] || (!!rider && d[1] === bodyOf(rider.rider)))); }).filter(([p]) => !/^\/(js\/(admin|preview|fitroom|maker)|assets\/lab\/)/.test(p) && (city || !cityArt(p)) && !waiting(p, roads) && !absent(p, riders));
/** How many files to fetch at a time. 0: only when the player asks, because the connection is very slow or set to save data. */
export function lanes(c: { saveData?: boolean; effectiveType?: string } | undefined, touch: boolean): number { return c?.saveData || /2g/.test(c?.effectiveType ?? '') ? 0 : c?.effectiveType === '3g' ? 1 : touch ? 2 : 3; }
const PARTS: [string, RegExp][] = [['Game and menus', /^\/(js|assets\/ui)\//], ['Weather and skies', /^\/assets\/sky\//], ['Riders and outfits', /^\/assets\/(wear\/|char\/(?!street-))/], ['Roads and stadiums', /^\/assets\/(tex|lands)\//], ['Neon Run', /^\/assets\/(city\/|char\/street-)/]];
export interface Part { name: string; got: number; all: number }
/** Progress of each part of the game, in bytes. */
export function parts(l: File[], have: Set<string>): Part[] { const o = [...PARTS.map(([name]) => ({ name, got: 0, all: 0 })), { name: 'Other files', got: 0, all: 0 }]; for (const f of l) { const i = PARTS.findIndex(([, re]) => re.test(f[0])), p = o[i < 0 ? o.length - 1 : i]; p.all += f[1]; if (have.has(keyOf(f))) p.got += f[1]; } return o.filter((p) => p.all); }
export type PackState = 'idle' | 'loading' | 'paused' | 'ask' | 'done' | 'error' | 'full';
export interface Progress { state: PackState; got: number; all: number; parts: Part[]; /** part being fetched */ now: string }
const wait = (ms: number) => new Promise<void>((k) => setTimeout(k, ms)), nameOf = (p: string) => PARTS.find(([, re]) => re.test(p))?.[0] ?? '';
export const MB = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);
/** Bytes that really came over the network since the page opened, for the loading screen. */
export const net = { bytes: 0, on: undefined as (() => void) | undefined };
try { new PerformanceObserver((l) => { for (const e of l.getEntries() as PerformanceResourceTiming[]) net.bytes += e.transferSize || 0; net.on?.(); }).observe({ type: 'resource', buffered: true }); } catch { /* old browser: the loading screen shows the bar alone */ }

class Pack {
  readonly able = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'caches' in globalThis && import.meta.env.PROD;
  private list: File[] = []; private have = new Set<string>(); private racing = false; private live = false; private forced = false; private state: PackState = 'idle'; private at = ''; private views = new Map<HTMLElement, () => void>(); private now?: Now;
  get on() { return localStorage.getItem('ember.pack') !== '0'; }
  set on(v: boolean) { localStorage.setItem('ember.pack', v ? '1' : '0'); if (v) { this.forced = true; if (this.live) this.say('loading'); else void this.run(); } else { this.forced = false; this.say('paused'); } }
  /** A run is on: the connection and the processor belong to it, so nothing is fetched. */
  busy(racing: boolean) { this.racing = racing; }
  get progress(): Progress { const p = parts(this.list, this.have), sum = (k: 'got' | 'all') => p.reduce((a, x) => a + x[k], 0); return { state: this.state, got: sum('got'), all: sum('all'), parts: p, now: this.at }; }
  /** Worth waiting for before the first run: a download is under way and a fair part is missing. */
  get pending() { const p = this.progress; return this.state === 'loading' && p.all - p.got > 1.5e6; }
  /** Calls `f` now and whenever something changes, for as long as `e` is on the page. */
  watch(e: HTMLElement, f: (p: Progress) => void) { for (const v of this.views.keys()) if (!v.isConnected) this.views.delete(v); const g = () => f(this.progress); this.views.set(e, g); g(); }
  private say(s: PackState) { this.state = s; this.show(); }
  private show() { for (const f of [...this.views.values()]) f(); }
  async start(now: Now) {
    this.now = now; if (!this.able) return;
    try {
      this.list = wanted(await this.names(), now.city, now.roads, now.riders, now.rider, now.dresses); this.have = new Set((await (await caches.open(STORE)).keys()).map((r) => r.url.slice(location.origin.length))); this.show(); await this.adopt(); this.show(); await navigator.serviceWorker.register('/sw.js'); void this.run();
    } catch { /* private windows and old browsers simply load things when needed */ }
    const again = () => void this.run(); (navigator as any).connection?.addEventListener?.('change', again); addEventListener('online', again);
  }
  /** The list of files; without a connection, the one from the last visit. */
  private async names(): Promise<File[]> { const old = await caches.open('ember-page'); try { const r = await fetch('/pack.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); await old.put('/pack.json', r.clone()).catch(() => {}); return await r.json(); } catch (e) { const r = await old.match('/pack.json'); if (r) return r.json(); throw e; } }
  /** What the first visit already loaded sits in the browser's own cache: copy it from there if it is the right version, instead of paying for it twice. Must run before the service worker takes over the requests. */
  private async adopt() {
    if (navigator.serviceWorker.controller || !globalThis.crypto?.subtle) return; const seen = new Set(performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname)), store = await caches.open(STORE);
    for (const f of this.list) { if (!seen.has(f[0]) || this.have.has(keyOf(f))) continue; try { const r = await fetch(f[0], { cache: 'force-cache' }), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join(''); if (r.ok && h.startsWith(f[2])) { await store.put(keyOf(f), r); this.have.add(keyOf(f)); } } catch { /* fetched properly later */ } }
  }
  private async run() {
    if (this.live || !this.list.length || !this.now) return; const n = this.now, todo = this.list.filter((f) => !this.have.has(keyOf(f))).map((f) => ({ f, r: rank(f[0], n) })).sort((a, b) => a.r - b.r || a.f[1] - b.f[1]).map((x) => x.f);
    if (!todo.length) { this.say('done'); return; } if (!this.on) { this.say('paused'); return; } const many = lanes((navigator as any).connection, isTouch()) || (this.forced ? 1 : 0); if (!many) { this.say('ask'); return; }
    this.live = true; this.say('loading'); let bad = 0, full = false;
    try {
      const store = await caches.open(STORE), lane = async () => { while (todo.length && this.on && bad < 4 && !full) {
        if (document.hidden || this.racing) { await wait(1000); continue; } const f = todo.shift()!, k = keyOf(f); this.at = nameOf(f[0]);
        try { const r = await fetch(k, { priority: 'low' } as RequestInit); if (!r.ok) throw new Error(String(r.status)); await store.put(k, r); this.have.add(k); bad = 0; this.show(); } catch (e) { todo.push(f); if ((e as Error).name === 'QuotaExceededError') full = true; else { bad++; await wait(1500 * bad); } }
        await wait(20);
      } }; await Promise.all(Array.from({ length: many }, lane));
    } catch { bad = 4; }
    this.live = false; this.at = ''; const left = this.list.some((f) => !this.have.has(keyOf(f))); this.say(!left ? 'done' : full ? 'full' : !this.on ? 'paused' : 'error'); if (left && this.on && !full && bad < 4) void this.run();
  }
}
export const pack = new Pack();
