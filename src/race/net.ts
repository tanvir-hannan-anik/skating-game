import { STATE_LEN, type RoomView, type ToClient, type ToServer } from '../../shared/protocol';
import { clamp, lerp } from '../core/noise';
import { AIR_G, FLIP, type RaceSim, type Skater } from './sim';
const FLAG = { air: 1, bail: 2 } as const, r3 = (n: number) => Math.round(n * 1000) / 1000;
export const pack = (k: Skater, ms: number) => [Math.round(ms), r3(k.s), r3(k.x), r3(k.h), r3(k.v), r3(k.vx), r3(k.vh), (k.state === 'air' ? FLAG.air : 0) | (k.state === 'bail' ? FLAG.bail : 0), r3(k.steer), r3(k.crouch), r3(k.pushT), r3(k.trick), r3(k.bailT), r3(k.slide)];
/** Recent snapshots of one remote rider. Playback runs slightly in the past for smoothness, then is carried forward so positions on the road stay honest. */
export class Track {
  buf: number[][] = []; delay = 120;
  push(a: number[], now: number) { if (a.length !== STATE_LEN) return; const l = this.buf[this.buf.length - 1]; if (l && a[0] <= l[0]) return; this.buf.push(a); if (this.buf.length > 24) this.buf.shift(); const late = now - a[0]; this.delay = clamp(Math.max(this.delay * 0.985, late + 45), 90, 400); }
  apply(k: Skater, now: number) {
    const b = this.buf; if (!b.length) return; const t = now - this.delay; let i = b.length - 1; while (i > 0 && b[i][0] > t) i--; const A = b[i], B = b[i + 1], near = B && t - A[0] > (B[0] - A[0]) / 2 ? B : A, dt = clamp((t - near[0]) / 1000, -0.4, 0.5);
    if (B && t >= A[0]) { const f = (t - A[0]) / Math.max(1, B[0] - A[0]); k.s = lerp(A[1], B[1], f); k.x = lerp(A[2], B[2], f); k.h = Math.max(0, lerp(A[3], B[3], f)); k.v = lerp(A[4], B[4], f); k.vx = lerp(A[5], B[5], f); k.steer = lerp(A[8], B[8], f); k.crouch = lerp(A[9], B[9], f); }
    else { const e = clamp((t - A[0]) / 1000, 0, 0.45); k.s = A[1] + A[4] * e; k.x = clamp(A[2] + A[5] * e * 0.5, -10.4, 10.4); k.h = A[7] & FLAG.air ? Math.max(0, A[3] + A[6] * e - 0.5 * AIR_G * e * e) : A[3]; k.v = A[4]; k.vx = A[5]; k.steer = A[8]; k.crouch = A[9]; }
    k.s += k.v * (this.delay / 1000); // carry forward: who is ahead must match what the other player sees
    const was = k.state; k.state = near[7] & FLAG.bail ? 'bail' : near[7] & FLAG.air ? 'air' : 'ride'; k.vh = near[6]; k.airT = k.state === 'air' ? (was === 'air' ? k.airT + 1 / 60 : 0) : 0; k.pushT = near[10] < 0 ? -1 : clamp(near[10] + dt / 0.72, 0, 0.999); k.trick = near[11] < 0 ? -1 : clamp(near[11] + dt / FLIP, 0, 0.999); k.bailT = k.state === 'bail' ? Math.max(0, near[12] + dt) : 0; k.slide = near[13];
  }
}
export type RoomEvent = { t: 'room'; room: RoomView; you: number } | { t: 'go'; at: number; round: number } | { t: 'link'; up: boolean } | { t: 'err'; m: string; fatal: boolean };
/** One player's connection to a room: joins, keeps a shared clock, and reconnects by itself. */
export class RoomClient {
  room?: RoomView; you = -1; up = false; private ws?: WebSocket; private dead = false; private tries = 0; private off = 0; private rtt = 1e9; private beat = 0; private pongAt = 0; private lastSend = 0; tracks = new Map<number, Track>(); listen: (e: RoomEvent) => void = () => {};
  readonly pid: string;
  constructor(readonly code: string, public me: { name: string; rider: string; outfit: string }) { const k = 'ember.pid'; let p = sessionStorage.getItem(k); if (!p) sessionStorage.setItem(k, (p = crypto.randomUUID())); this.pid = p; this.open(); document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake); }
  static async create(season: string, road: string): Promise<string> { const r = await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ season, road }), signal: AbortSignal.timeout(12000) }), b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error ?? "Couldn't make a room."); return b.code; }
  private wake = () => { if (!document.hidden && !this.up && !this.dead) { this.tries = 0; this.open(); } };
  private open() {
    if (this.dead) return; const old = this.ws; if (old && old.readyState < 2) return; const w = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${this.code}/ws`));
    this.pongAt = performance.now(); clearInterval(this.beat); let last = this.pongAt;
    this.beat = window.setInterval(() => { const n = performance.now(), slept = n - last > 4000, quiet = n - this.pongAt; last = n; if (!slept && quiet > (w.readyState === 0 ? 9000 : 5500)) this.lost(w); else this.ping(); }, 1500); // a background tab ticks rarely, which is not a lost link
    w.onopen = () => { this.pongAt = performance.now(); this.raw({ t: 'hello', pid: this.pid, ...this.me }); for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 220); };
    w.onmessage = (e) => { if (this.ws !== w) return; let m: ToClient; try { m = JSON.parse(e.data); } catch { return; } this.on(m); };
    w.onclose = w.onerror = () => this.lost(w);
  }
  /** Leave a dead socket behind at once. A lost network never completes the closing handshake, so waiting for it would freeze the race. */
  private lost(w: WebSocket) {
    if (this.ws !== w) return; this.ws = undefined; clearInterval(this.beat); w.onclose = w.onerror = w.onmessage = w.onopen = null; try { w.close(); } catch { /* already gone */ }
    if (this.up) { this.up = false; this.listen({ t: 'link', up: false }); } if (!this.dead) setTimeout(() => this.open(), Math.min(5000, 250 * 2 ** this.tries++) * (0.8 + Math.random() * 0.4));
  }
  private raw(m: ToServer) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(m: ToServer) { this.raw(m); }
  private ping() { this.raw({ t: 'ping', c: performance.now() }); }
  /** the room's clock, in ms */ now() { return performance.now() + this.off; }
  private on(m: ToClient) {
    if (m.t === 'pong') { const n = performance.now(), r = n - m.c; this.pongAt = n; if (r < this.rtt * 1.15 + 4) { const o = m.s - (m.c + r / 2); this.off = this.rtt > 1e8 ? o : this.off + (o - this.off) * (r < this.rtt ? 0.7 : 0.2); this.rtt = Math.min(r, this.rtt * 1.02); } return; }
    if (m.t === 'room') { this.room = m.room; this.you = m.you; if (!this.up) { this.up = true; this.tries = 0; this.listen({ t: 'link', up: true }); } this.listen({ t: 'room', room: m.room, you: m.you }); return; }
    if (m.t === 'go') { if (this.rtt > 1e8) this.off = m.now - performance.now(); this.tracks.clear(); this.listen({ t: 'go', at: m.at, round: m.round }); return; }
    if (m.t === 's') { let t = this.tracks.get(m.i); if (!t) this.tracks.set(m.i, (t = new Track())); t.push(m.a, this.now() - (this.room?.startAt || this.now())); return; }
    if (m.t === 'err') { if (m.fatal) this.close(false); this.listen(m); }
  }
  update(p: Partial<{ name: string; rider: string; outfit: string }>) { Object.assign(this.me, p); this.raw({ t: 'me', ...p }); }
  /** about 15 snapshots a second, a little faster while something is happening */
  share(sim: RaceSim) { const n = performance.now(), k = sim.player; if (n - this.lastSend < (k.state === 'ride' ? 66 : 45)) return; this.lastSend = n; this.raw({ t: 's', a: pack(k, sim.time * 1000) }); }
  close(bye = true) { this.dead = true; clearInterval(this.beat); document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); if (bye) this.raw({ t: 'bye' }); const w = this.ws; this.ws = undefined; setTimeout(() => w?.close(), 60); this.up = false; }
}
