import { DurableObject } from 'cloudflare:workers';
import { MAX_PLAYERS, MIN_PLAYERS, validState, type Member, type Phase, type RoomView, type ToClient, type ToServer } from '../shared/protocol';
import { DEFAULTS, cleanName, cleanRoad, openRoads, type RoadId, type SeasonId, type Settings } from '../shared/settings';
interface M extends Member { pid: string; gone: number }
interface Saved { code: string; phase: Phase; season: SeasonId; road?: RoadId; /** the roads that were published when the room opened */ roads?: RoadId[]; host: number; round: number; startAt: number; loadBy: number; endBy: number; idle: number; members: M[]; tune: Settings['race'] }
interface Tag { pid: string | null; n: number; w: number }
const RIDER = /^[a-z]{2,12}$/, FIT = /^[a-z0-9-]{2,40}$/, MIN_TIME = 55_000, GRACE = 20_000, EMPTY = 10 * 60_000;

/** One race room. Holds up to four players, relays their positions, and decides when a race starts and ends. */
export class RaceRoom extends DurableObject {
  private s: Saved | null = null; private ready: Promise<void>;
  constructor(ctx: DurableObjectState, env: unknown) { super(ctx, env as any); this.ready = ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get<Saved>('s')) ?? null; }); }
  /** false if the code is taken */
  async open(code: string, season: SeasonId, tune: Settings['race'], road: RoadId = 'hill', roads: RoadId[] = openRoads(DEFAULTS)): Promise<boolean> { await this.ready; if (this.s) return false; this.s = { code, phase: 'lobby', season, road, roads, host: 0, round: 0, startAt: 0, loadBy: 0, endBy: 0, idle: Date.now() + EMPTY, members: [], tune: tune ?? DEFAULTS.race }; await this.save(); return true; }
  async peek() { await this.ready; const s = this.s; return s ? { phase: s.phase, players: s.members.filter((m) => m.online).length, max: MAX_PLAYERS, season: s.season } : null; }
  async fetch(): Promise<Response> {
    await this.ready; const { 0: client, 1: server } = new WebSocketPair(); this.ctx.acceptWebSocket(server); server.serializeAttachment({ pid: null, n: 0, w: 0 } satisfies Tag);
    if (!this.s) { this.send(server, { t: 'err', m: 'This room has closed. Ask for a new link.', fatal: true }); server.close(4004, 'gone'); } return new Response(null, { status: 101, webSocket: client });
  }
  private send(w: WebSocket, m: ToClient) { try { w.send(JSON.stringify(m)); } catch { /* closing */ } }
  private socks() { return this.ctx.getWebSockets().map((w) => ({ w, pid: (w.deserializeAttachment() as Tag | null)?.pid })); }
  private view(): RoomView { const s = this.s!; return { code: s.code, phase: s.phase, season: s.season, road: cleanRoad(s.road), host: s.host, round: s.round, startAt: s.startAt, tune: s.tune, members: s.members.map(({ pid: _p, gone: _g, ...m }) => m) }; }
  private cast() { const room = this.view(); for (const { w, pid } of this.socks()) { const m = this.s!.members.find((x) => x.pid === pid); if (m) this.send(w, { t: 'room', you: m.slot, room }); } }
  private async save() { const s = this.s; if (!s) return; await this.ctx.storage.put('s', s); const t = [s.phase === 'loading' ? s.loadBy : 0, s.phase === 'racing' ? s.endBy : 0, ...s.members.filter((m) => !m.online).map((m) => m.gone + GRACE), s.members.some((m) => m.online) ? 0 : s.idle].filter((x) => x > 0); if (t.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...t))); }
  private async sync() { this.advance(); await this.save(); this.cast(); }

  async webSocketMessage(w: WebSocket, raw: string | ArrayBuffer) {
    await this.ready; const s = this.s; if (!s || typeof raw !== 'string' || raw.length > 600) return; const tag = w.deserializeAttachment() as Tag, now = Date.now(), win = Math.floor(now / 1000); tag.n = tag.w === win ? tag.n + 1 : 1; tag.w = win; if (tag.n % 8 === 0 || tag.n === 1) w.serializeAttachment(tag); if (tag.n > 60) return;
    let m: ToServer; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') { this.send(w, { t: 'pong', c: Number(m.c) || 0, s: now }); return; }
    if (m.t === 'hello') { await this.join(w, tag, m); return; }
    const me = s.members.find((x) => x.pid === tag.pid); if (!me) return;
    if (m.t === 's') { if (s.phase !== 'racing' || !validState(m.a)) return; const out = JSON.stringify({ t: 's', i: me.slot, a: m.a } satisfies ToClient); for (const o of this.socks()) if (o.pid && o.pid !== tag.pid) try { o.w.send(out); } catch { /* closing */ } return; }
    if (m.t === 'me') { if (m.name !== undefined) me.name = this.unique(cleanName(m.name) || me.name, me); if (typeof m.rider === 'string' && RIDER.test(m.rider)) me.rider = m.rider; if (typeof m.outfit === 'string' && FIT.test(m.outfit)) me.outfit = m.outfit; if (typeof m.ready === 'boolean') me.ready = m.ready; }
    else if (m.t === 'season' && me.slot === s.host && s.phase === 'lobby' && ['clear', 'autumn', 'rain'].includes(m.v)) s.season = m.v;
    else if (m.t === 'road' && me.slot === s.host && s.phase === 'lobby' && (s.roads ?? openRoads(DEFAULTS)).includes(m.v)) s.road = m.v;
    else if (m.t === 'start' && me.slot === s.host && s.phase === 'lobby') { const on = s.members.filter((x) => x.online); if (on.length < MIN_PLAYERS) { this.send(w, { t: 'err', m: 'You need at least two players to start.', fatal: false }); return; } s.phase = 'loading'; s.round++; s.startAt = 0; s.loadBy = now + 60_000; for (const x of s.members) Object.assign(x, { loaded: false, out: !x.online, time: null, coins: 0 }); }
    else if (m.t === 'loaded' && s.phase === 'loading' && m.round === s.round) me.loaded = true;
    else if (m.t === 'fin' && s.phase === 'racing' && m.round === s.round && me.time === null && !me.out) { const real = now - s.startAt; if (real < MIN_TIME) return; me.time = Math.round(Math.min(real, Math.max(real - 3000, Number(m.time) || real))); me.coins = Math.min(400, Math.max(0, Math.round(Number(m.coins) || 0))); if (!s.members.some((x) => x !== me && x.time !== null)) s.endBy = Math.min(s.endBy, now + 45_000); }
    else if (m.t === 'again' && s.phase === 'results') this.lobby();
    else if (m.t === 'kick' && me.slot === s.host && s.phase === 'lobby' && m.slot !== me.slot) { const k = s.members.find((x) => x.slot === m.slot); if (!k) return; for (const o of this.socks()) if (o.pid === k.pid) { this.send(o.w, { t: 'err', m: 'The host removed you from this room.', fatal: true }); o.w.close(4001, 'removed'); } s.members = s.members.filter((x) => x !== k); }
    else if (m.t === 'bye') { this.drop(me); w.serializeAttachment({ ...tag, pid: null }); w.close(1000, 'bye'); }
    else return; await this.sync();
  }
  private async join(w: WebSocket, tag: Tag, m: Extract<ToServer, { t: 'hello' }>) {
    const s = this.s!; if (typeof m.pid !== 'string' || !/^[\w-]{16,64}$/.test(m.pid)) return; let me = s.members.find((x) => x.pid === m.pid);
    if (!me) {
      if (s.members.length >= MAX_PLAYERS) { const off = s.members.find((x) => !x.online); if (off && s.phase === 'lobby') s.members = s.members.filter((x) => x !== off); else { this.send(w, { t: 'err', m: 'This room is full. Four riders is the limit.', fatal: true }); w.close(4003, 'full'); return; } }
      const slot = [0, 1, 2, 3].find((i) => !s.members.some((x) => x.slot === i))!; me = { pid: m.pid, slot, name: '', rider: 'kai', outfit: '', ready: false, online: true, loaded: false, out: s.phase !== 'lobby', time: null, coins: 0, wins: 0, gone: 0 }; s.members.push(me); s.members.sort((a, b) => a.slot - b.slot); me.name = this.unique(cleanName(m.name) || `Rider ${slot + 1}`, me);
    } else for (const o of this.socks()) if (o.pid === m.pid && o.w !== w) { o.w.serializeAttachment({ pid: null, n: 0, w: 0 }); o.w.close(4000, 'replaced'); }
    if (RIDER.test(String(m.rider))) me.rider = m.rider; if (FIT.test(String(m.outfit))) me.outfit = m.outfit; me.online = true; me.gone = 0; w.serializeAttachment({ ...tag, pid: m.pid }); if (!s.members.some((x) => x.slot === s.host && x.online)) s.host = me.slot; await this.sync();
  }
  private unique(n: string, me: M) { let k = n, i = 2; while (this.s!.members.some((x) => x !== me && x.name.toLowerCase() === k.toLowerCase())) k = `${n.slice(0, 13)} ${i++}`; return k; }
  private drop(m: M) { const s = this.s!; m.online = false; m.gone = Date.now(); m.ready = false; if (s.phase === 'lobby' || s.phase === 'results') s.members = s.members.filter((x) => x !== m); else m.out = m.out || m.time === null; this.host(); }
  private host() { const s = this.s!; if (!s.members.some((x) => x.slot === s.host && x.online)) s.host = s.members.find((x) => x.online)?.slot ?? s.host; if (!s.members.some((x) => x.online)) s.idle = Date.now() + EMPTY; }
  private lobby() { const s = this.s!; s.phase = 'lobby'; s.startAt = 0; s.members = s.members.filter((m) => m.online); for (const m of s.members) Object.assign(m, { ready: false, loaded: false, out: false, time: null }); this.host(); }
  /** Move the race along when everyone still in it has done their part. */
  private advance() {
    const s = this.s!, now = Date.now(), live = s.members.filter((m) => !m.out);
    if (s.phase === 'loading') { if (now >= s.loadBy) for (const m of live) if (!m.loaded) m.out = true; const l = s.members.filter((m) => !m.out); if (l.length < 1 || (l.length < MIN_PLAYERS && !l.some((m) => !m.loaded))) { this.lobby(); return; } if (l.every((m) => m.loaded)) { s.phase = 'racing'; s.startAt = now + 4200; s.endBy = s.startAt + 300_000; for (const { w, pid } of this.socks()) if (l.some((m) => m.pid === pid)) this.send(w, { t: 'go', round: s.round, at: s.startAt, now }); } }
    else if (s.phase === 'racing' && (live.every((m) => m.time !== null) || now >= s.endBy)) { s.phase = 'results'; const win = live.filter((m) => m.time !== null).sort((a, b) => a.time! - b.time!)[0]; if (win) win.wins++; }
  }
  private async lost(w: WebSocket) { await this.ready; const s = this.s, pid = (w.deserializeAttachment() as Tag | null)?.pid; if (!s || !pid) return; const m = s.members.find((x) => x.pid === pid); if (!m || this.socks().some((o) => o.w !== w && o.pid === pid)) return; m.online = false; m.gone = Date.now(); this.host(); await this.sync(); }
  async webSocketClose(w: WebSocket) { try { w.close(1000, 'bye'); } catch { /* already closed */ } await this.lost(w); } async webSocketError(w: WebSocket) { await this.lost(w); }
  async alarm() {
    await this.ready; const s = this.s; if (!s) return; const now = Date.now(), idle = s.phase === 'lobby' || s.phase === 'results';
    for (const m of [...s.members]) if (!m.online && now >= m.gone + GRACE - 60) { if (idle) s.members = s.members.filter((x) => x !== m); else { m.out = m.time === null; m.gone = now + 3_600_000; } } // did not come back in time
    this.host();
    if (!s.members.some((m) => m.online) && now >= s.idle - 60) { this.s = null; await this.ctx.storage.deleteAll(); return; } await this.sync();
  }
}
