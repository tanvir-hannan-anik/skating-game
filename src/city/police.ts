import { clamp, damp } from '../core/noise';
import { P, isMetro } from './grid';
import { jac, seenFrom } from './warp';
/**
 * The pursuit. There is always a car behind the player; others come in from the sides or head-on, and junctions ahead are closed with parked cars.
 * A plan never closes every way out of a junction: at least one street stays open. No graphics, so it can be tested.
 */
export type Axis = 'x' | 'z';
/** x east, z south; `yaw` 0 faces +z like everything else */
export interface Unit { x: number; z: number; yaw: number; v: number; /** tail: follows the player's own path; cut: drives the streets towards them */ mode: 'tail' | 'cut'; /** metres behind, for a tail */ gap: number; axis: Axis; line: number; dir: 1 | -1; near: boolean; age: number; /** how far along the street the wheel tracks are; the car itself swings after them round corners */ s: number }
export interface Block { /** the closed stretch: street, where on it, which junction it belongs to */ axis: Axis; line: number; s: number; ji: number; jj: number; cars: { x: number; z: number; yaw: number }[]; age: number }
export interface Junction { i: number; j: number; open: number[]; shut: number[] }
export interface Target { x: number; z: number; yaw: number; v: number; safe: number }
/** the four ways out of a junction: +z, +x, -z, -x */
export const WAYS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
export const HALF = [2.65, 0.98] as const;
/** Police use the strip between the lanes, beside the piers under the railway. */
const strip = (axis: Axis, line: number, dir: number) => (axis === 'z' && isMetro(line) ? -dir * 1.75 : 0);
const spot = (axis: Axis, line: number, s: number, dir: number): [number, number] => (axis === 'z' ? [line * P + strip(axis, line, dir), s] : [s, line * P + strip(axis, line, dir)]);
const yawOf = (axis: Axis, dir: number) => (axis === 'z' ? (dir > 0 ? 0 : Math.PI) : (dir * Math.PI) / 2), turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const edge = (i: number, j: number, w: number) => (w === 0 ? `z${i},${j}` : w === 2 ? `z${i},${j - 1}` : w === 1 ? `x${j},${i}` : `x${j},${i - 1}`), edgeOf = (b: Block) => `${b.axis}${b.line},${Math.floor(b.s / P)}`;

export class Police {
  units: Unit[] = []; blocks: Block[] = []; /** the junction being closed, for the map */ plan: Junction | null = null; time = 0; private next = 9; private cut = 14; private still = 0; /** everybody else on the road */ traffic: { axis: Axis; line: number; s: number; dir: number; hl: number }[] = [];
  constructor(private r: () => number) {}
  /** 0 calm start .. 1 everything they have, over about two minutes */
  get level() { return clamp(this.time / 120); }
  start(t: Target) { this.units = [{ ...this.blank(), gap: 24 }, { ...this.blank(), gap: 37 }]; for (const u of this.units) this.seat(u, t.x - Math.sin(t.yaw) * u.gap, t.z - Math.cos(t.yaw) * u.gap, t.yaw); this.still = 0; this.blocks = []; this.routes.clear(); this.plan = null; this.time = 0; this.next = 9; this.cut = 16; }
  /** Room to breathe after a revive. */
  back(t: Target) { this.blocks = this.blocks.filter((b) => b.cars.every((c) => Math.hypot(c.x - t.x, c.z - t.z) > 60)); this.units = this.units.filter((u) => u.mode === 'tail').slice(0, 2); this.routes.clear(); if (!this.units.length) this.units.push(this.blank()); this.units.forEach((u, i) => { u.gap = 42 + i * 14; this.seat(u, t.x - Math.sin(t.yaw) * u.gap, t.z - Math.cos(t.yaw) * u.gap, t.yaw); }); this.still = 0; this.next = Math.max(this.next, this.time + 9); this.cut = Math.max(this.cut, this.time + 12); }
  private blank(): Unit { return { x: 0, z: 0, yaw: 0, v: 10, mode: 'tail', gap: 26, axis: 'z', line: 0, dir: 1, near: false, age: 0, s: 0 }; }
  /** Put a car on the nearest street. */ private seat(u: Unit, x: number, z: number, yaw: number) { const q = Police.street({ x, z, yaw }); Object.assign(u, q); [u.x, u.z] = spot(q.axis, q.line, q.s, q.dir); u.yaw = yawOf(q.axis, q.dir); }
  /** The street a point is on, and the way it is heading along it. */
  static street(t: { x: number; z: number; yaw: number }): { axis: Axis; line: number; dir: 1 | -1; s: number } { const lx = Math.round(t.x / P), lz = Math.round(t.z / P), dx = Math.abs(t.x - lx * P), dz = Math.abs(t.z - lz * P), cz = Math.cos(t.yaw), cx = Math.sin(t.yaw), axis: Axis = dx < 9 && dz < 9 ? (Math.abs(cz) > Math.abs(cx) ? 'z' : 'x') : dx < dz ? 'z' : 'x'; return axis === 'z' ? { axis, line: lx, dir: cz >= 0 ? 1 : -1, s: t.z } : { axis, line: lz, dir: cx >= 0 ? 1 : -1, s: t.x }; }

  /** `behind` gives a point on the player's own path. Returns true when a car has caught up with a player who stopped. */
  step(dt: number, t: Target, behind: (d: number) => { x: number; z: number; yaw: number } | null, ev: (e: { t: 'plan'; plan: Junction } | { t: 'cutoff'; from: number }) => void): boolean {
    this.time += dt; let caught = false; const tails = this.units.filter((u) => u.mode === 'tail').sort((a, b) => a.gap - b.gap);
    tails.forEach((u, i) => { // the further back, the harder they drive; close in, they match a rider at full tilt but not a slow one
      u.age += dt; const floor = 5.5 + i * 7.5, want = u.gap > 40 ? 15.5 : u.gap > 24 ? 12.6 : 10.4 + this.level * 0.9; if (t.safe <= 0 || u.gap > 30) u.gap += (t.v - want) * dt; u.gap = clamp(u.gap, floor, 70); if (i && u.gap < tails[i - 1].gap + 7.5) u.gap = tails[i - 1].gap + 7.5;
      const b = behind(u.gap); if (Math.hypot(u.x - t.x, u.z - t.z) > 72) { const q = behind(58 + i * 9); /* held up too long: a fresh car takes over, well behind and out of sight */ if (q && (q.x - t.x) * Math.sin(t.yaw) + (q.z - t.z) * Math.cos(t.yaw) < -25 && !this.units.some((o) => o !== u && Math.hypot(o.x - q.x, o.z - q.z) < 9)) { u.gap = 58 + i * 9; this.seat(u, q.x, q.z, q.yaw); this.routes.delete(u); } } if (b) this.follow(u, b, dt, t.v); if (u.gap < 7.5 && t.v < 3.5 && t.safe <= 0 && Math.hypot(u.x - t.x, u.z - t.z) < 9.5) caught = true; });
    this.still = t.v < 2 && t.safe <= 0 ? this.still + dt : 0; if (this.still > 5) caught = true; // hiding in an alley only helps while moving: officers come on foot
    for (const u of this.units) if (u.mode === 'cut') this.drive(u, dt, t);
    this.units = this.units.filter((u) => u.mode === 'tail' || (Math.hypot(u.x - t.x, u.z - t.z) < 260 && u.age < 40)); this.join(t);
    this.blocks = this.blocks.filter((b) => { b.age += dt; const d = Math.hypot(b.cars[0].x - t.x, b.cars[0].z - t.z); const f = (b.cars[0].x - t.x) * Math.sin(t.yaw) + (b.cars[0].z - t.z) * Math.cos(t.yaw); return d < 230 && (b.age < 55 || d > 95) && b.age < 90 && !(f < -45 && b.age > 6); }); if (this.plan && !this.blocks.some((b) => b.ji === this.plan!.i && b.jj === this.plan!.j)) this.plan = null;
    if (this.time > this.next && this.blocks.length < 5) { const p = this.close(t); if (p) { this.next = this.time + 15 - this.level * 5 + this.r() * 5; ev({ t: 'plan', plan: p }); } else this.next = this.time + 1; }
    if (this.time > this.cut && this.units.filter((u) => u.mode === 'cut').length < (this.level > 0.45 ? 2 : 1)) { const u = this.send(t); if (u) { this.units.push(u); this.cut = this.time + 17 - this.level * 7 + this.r() * 6; ev({ t: 'cutoff', from: Math.atan2(u.x - t.x, u.z - t.z) }); } else this.cut = this.time + 1.5; } return caught;
  }
  /** Is there a car in the way within `d` metres in front of this one, on its own strip of road or crossing it? */
  private jam(u: Unit, d: number): boolean {
    const [x, z] = spot(u.axis, u.line, u.s, u.dir), lat = u.axis === 'z' ? x : z; for (const o of this.traffic) { if (o.axis === u.axis) continue; const a = (o.line * P - u.s) * u.dir; if (a > -1 && a < d + 5 && Math.abs(o.s - lat) < o.hl + 1.6) return true; }
    for (const o of this.units) { if (o === u) continue; const a = ((u.axis === 'z' ? o.z : o.x) - u.s) * u.dir, l = Math.abs((u.axis === 'z' ? o.x : o.z) - lat); if (a > 0.5 && a < d + 2.6 && l < 2.1 && (u.mode === 'cut' || o.mode === 'cut' || o.gap < u.gap)) return true; } return false;
  }
  /** Two patrol cars never share a spot. If the one in the way is meant to be further back, they trade places in the queue. */
  private crowd(u: Unit, s: number) { const [x, z] = spot(u.axis, u.line, s, u.dir); for (const o of this.units) { if (o === u) continue; const d = Math.hypot(o.x - x, o.z - z); if (d > 6.6 || d >= Math.hypot(o.x - u.x, o.z - u.z)) continue; if (o.mode === 'tail' && o.gap > u.gap) { const g = o.gap; o.gap = u.gap; u.gap = g; } return true; } return false; }
  /** Drive the streets to a point on the player's path. Whoever cuts through a block is met on the other side; closed streets are driven round. */
  private follow(u: Unit, b: { x: number; z: number; yaw: number }, dt: number, tv: number) {
    const g = Police.street(b), old = this.routes.get(u); let w = old && old.until > this.time ? old.w : null; if (!w) { w = this.way(u, g); if (w && w.rest) this.routes.set(u, { w, until: this.time + 0.3 }); else this.routes.delete(u); } if (w) {
      const far = Math.abs(w.to - u.s) + w.rest, sp = Math.min(17.5, w.rest || far > 9 ? Math.max(tv, 9) + far * 0.35 : tv * 0.6 + far * 1.6), dir = w.to > u.s ? 1 : -1; if (!w.rest && dir !== u.dir && far < 16) u.v = damp(u.v, 0, 6, dt); // overshot a little: wait rather than back up
      else if (this.jam(u, 5 + u.v * 0.35)) u.v = damp(u.v, 0, 9, dt); else { u.v = damp(u.v, sp, 4, dt); if (far > 0.3) u.dir = dir; const [q0, q1, q2, q3] = jac(u.x, u.z), k = u.axis === 'x' ? Math.hypot(q0, q2) : Math.hypot(q1, q3), m = Math.min(Math.abs(w.to - u.s), (u.v * dt) / k); if (this.crowd(u, u.s + dir * Math.min(1, Math.abs(w.to - u.s)))) u.v = damp(u.v, 0, 12, dt); else u.s += dir * m; if (Math.abs(w.to - u.s) < 1e-6 && w.turn) { if (w.turn.axis !== u.axis) { const s0 = u.line * P; u.line = Math.round(w.to / P); u.axis = w.turn.axis; u.s = s0; } u.dir = w.turn.dir; u.s += u.dir * 1e-3; this.routes.delete(u); } }
    } else u.v = damp(u.v, 0, 6, dt);
    const [x, z] = spot(u.axis, u.line, u.s, u.dir), dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz); u.x = damp(u.x, x, 6, dt); u.z = damp(u.z, z, 6, dt); const want = d > 0.8 && u.v > 1.5 ? Math.atan2(dx, dz) : yawOf(u.axis, u.dir); u.yaw += turn(want - u.yaw) * Math.min(1, dt * 6);
  }
  private routes = new Map<Unit, { w: NonNullable<ReturnType<Police['way']>>; until: number }>();
  private cutOff(axis: Axis, line: number, a: number, b: number) { return this.blocks.some((k) => k.axis === axis && k.line === line && k.s > Math.min(a, b) - 4 && k.s < Math.max(a, b) + 4); }
  /** Shortest way along open streets: where to on this street, how far after that, and which way to turn there. */
  private way(u: Unit, g: { axis: Axis; line: number; s: number }): { to: number; rest: number; turn?: { axis: Axis; dir: 1 | -1 } } | null {
    const cost = new Map<string, number>(), key = (i: number, j: number) => `${i},${j}`, i0 = Math.round(u.x / P), j0 = Math.round(u.z / P), node = (axis: Axis, line: number, n: number): [number, number] => (axis === 'z' ? [line, n] : [n, line]); let best: ReturnType<Police['way']> = null, bc = 1e9; if (u.axis === g.axis && u.line === g.line && !this.cutOff(u.axis, u.line, u.s, g.s)) return { to: g.s, rest: 0 };
    const gn = Math.floor(g.s / P); for (const n of [gn, gn + 1]) if (!this.cutOff(g.axis, g.line, g.s, n * P)) cost.set(key(...node(g.axis, g.line, n)), Math.abs(n * P - g.s));
    for (let pass = 0, more = true; more && pass < 12; pass++) { more = false; for (const [k, c] of [...cost]) { const [i, j] = k.split(',').map(Number); for (const [dx, dz] of WAYS) { const a = i + dx, b = j + dz; if (Math.abs(a - i0) > 4 || Math.abs(b - j0) > 4) continue; const q = key(a, b), v = c + P; if (v >= (cost.get(q) ?? 1e9) || (dx ? this.cutOff('x', j, i * P, a * P) : this.cutOff('z', i, j * P, b * P))) continue; cost.set(q, v); more = true; } } }
    const f = u.s / P, ends = Math.abs(f - Math.round(f)) < 1e-6 ? [Math.round(f)] : [Math.floor(f), Math.ceil(f)]; for (const n of ends) { const [i, j] = node(u.axis, u.line, n), c = cost.get(key(i, j)); if (c === undefined || this.cutOff(u.axis, u.line, u.s, n * P)) continue; const tot = c + Math.abs(n * P - u.s); if (tot >= bc) continue; let t: { axis: Axis; dir: 1 | -1 } | undefined, tc = 1e9; const ga: [number, number] = g.axis === 'z' ? [g.line, g.s / P] : [g.s / P, g.line]; if ((g.axis === 'z' ? i : j) === g.line && Math.abs((g.axis === 'z' ? j : i) - g.s / P) <= 1) { t = { axis: g.axis, dir: (g.axis === 'z' ? ga[1] > j : ga[0] > i) ? 1 : -1 }; tc = c; }
      for (const [dx, dz] of WAYS) { const v = cost.get(key(i + dx, j + dz)); if (v === undefined || v + P > tc - 0.01 || (dx ? this.cutOff('x', j, i * P, (i + dx) * P) : this.cutOff('z', i, j * P, (j + dz) * P))) continue; tc = v + P; t = { axis: dx ? 'x' : 'z', dir: (dx + dz) as 1 | -1 }; } if (!t) continue; bc = tot; best = { to: n * P, rest: Math.max(c, 0.01), turn: t }; } return best;
  }
  /** The next junction ahead that is still far enough away to be closed in time. */
  ahead(t: Target, min = 78): { i: number; j: number; w: number } { const s = Police.street(t), first = s.dir > 0 ? Math.ceil((s.s + min) / P) : Math.floor((s.s - min) / P); return s.axis === 'z' ? { i: s.line, j: first, w: s.dir > 0 ? 0 : 2 } : { i: first, j: s.line, w: s.dir > 0 ? 1 : 3 }; }
  private close(t: Target): Junction | null {
    const { i, j, w } = this.ahead(t); if (this.plan?.i === i && this.plan.j === j) return null; const ways = [w, (w + 1) % 4, (w + 3) % 4], have = new Set(this.blocks.map(edgeOf)), was = ways.filter((k) => have.has(edge(i, j, k))), free = ways.filter((k) => { if (was.includes(k)) return false; const [dx, dz] = WAYS[k], x = i * P + dx * 27, z = j * P + dz * 27; return !this.units.some((u) => Math.hypot(u.x - x, u.z - z) < 24); }); let n = (this.level > 0.2 && this.r() < 0.35 + this.level * 0.5 ? 2 : 1) - was.length; const shut = [...was];
    while (n-- > 0 && free.length && ways.length - shut.length > 1) { const k = free.splice(Math.floor(this.r() * free.length), 1)[0]; shut.push(k); this.blocks.push(this.wall(i, j, k)); } if (!shut.length || shut.length === was.length) return null; this.plan = { i, j, shut, open: ways.filter((k) => !shut.includes(k)) }; return this.plan;
  }
  /** Two cars nose to nose across a street, a third behind the gap once they mean it. The pavements stay free for someone brave. */
  private wall(i: number, j: number, w: number): Block {
    const [dx, dz] = WAYS[w], axis: Axis = dx ? 'x' : 'z', line = dx ? j : i, s = (dx ? i : j) * P + (dx + dz) * 27, metro = axis === 'z' && isMetro(line), cars = [-1, 1].map((e) => { const lat = e * (metro ? 3.9 : 3.35), lean = e * 0.34 * (this.r() < 0.5 ? 1 : -1), x = axis === 'z' ? line * P + lat : s + e * 0.7, z = axis === 'z' ? s + e * 0.7 : line * P + lat; return { x, z, yaw: (axis === 'z' ? Math.PI / 2 : 0) + (e > 0 ? Math.PI : 0) + lean }; }); return { axis, line, s, ji: i, jj: j, cars, age: 0 };
  }
  /** A car that comes at the player from a side street or head-on, never out of thin air close by. */
  private send(t: Target): Unit | null {
    const { i, j, w } = this.ahead(t, 40), side = this.r(), k = side < 0.34 ? w : side < 0.67 ? (w + 1) % 4 : (w + 3) % 4; if (this.blocks.some((b) => edgeOf(b) === edge(i, j, k))) return null; const [dx, dz] = WAYS[k], axis: Axis = dx ? 'x' : 'z', line = dx ? j : i, dir = (-(dx + dz)) as 1 | -1, s = (dx ? i : j) * P + (dx + dz) * (k === w ? 95 : 78), [x, z] = spot(axis, line, s, dir); if (Math.hypot(x - t.x, z - t.z) < 90) return null; return { ...this.blank(), x, z, yaw: yawOf(axis, dir), v: 13, mode: 'cut', axis, line, dir };
  }
  private drive(u: Unit, dt: number, t: Target) {
    u.age += dt; const d = Math.hypot(t.x - u.x, t.z - u.z), s = u.axis === 'z' ? u.z : u.x, me = Police.street(t), same = me.axis === u.axis && me.line === u.line, ahead = ((u.axis === 'z' ? t.z : t.x) - s) * u.dir; let block = 1e9; for (const b of this.blocks) if (b.axis === u.axis && b.line === u.line) { const q = (b.s - s) * u.dir - 7; if (q > -3) block = Math.min(block, q); } u.s = s; const held = this.jam(u, 6 + u.v * 0.6); if (held) { block = Math.min(block, 6); if (d > 45) u.age += dt * 6; }
    const top = d < 30 ? 9.5 : 14.5; u.v = damp(u.v, block < 14 ? 0 : top, held ? 10 : block < 14 ? 3 : 1.4, dt); const n0 = Math.floor(s / P), s1 = s + u.v * u.dir * dt; if (u.axis === 'z') u.z = s1; else u.x = s1;
    // on the same street it edges across towards the rider, but only as far as a car could steer; a quick swerve gets past
    let lat = strip(u.axis, u.line, u.dir); if (same && ahead > 0 && ahead < 45 && !this.traffic.some((o) => o.axis === u.axis && o.line === u.line && Math.abs(o.s - s) < o.hl + 12)) { const want = (u.axis === 'z' ? t.x : t.z) - u.line * P; lat = clamp(want, lat - 2.6, lat + 2.6); if (u.axis === 'z' && isMetro(u.line)) lat = -u.dir * clamp(Math.abs(lat), 1.9, 5); } const now = u.axis === 'z' ? u.x - u.line * P : u.z - u.line * P, to = now + clamp(lat - now, -2.1 * dt, 2.1 * dt); if (u.axis === 'z') u.x = u.line * P + to; else u.z = u.line * P + to; const drift = clamp((to - now) / Math.max(dt, 1e-3) / Math.max(u.v, 3), -0.3, 0.3), yaw = yawOf(u.axis, u.dir) + (u.axis === 'z' ? drift * u.dir : -drift * u.dir); u.yaw += turn(yaw - u.yaw) * Math.min(1, dt * 4.5);
    const n1 = Math.floor(s1 / P); if (n1 !== n0 && !same) { // a junction: take whichever way leads towards the rider
      const line = u.dir > 0 ? n1 : n0, off = (u.axis === 'z' ? t.x : t.z) - u.line * P, on = ((u.axis === 'z' ? t.z : t.x) - line * P) * u.dir; if (Math.abs(off) > 30 && (on < 50 || Math.abs(off) > on) && !this.cutOff(u.axis === 'z' ? 'x' : 'z', line, u.line * P, u.line * P + Math.sign(off) * 60)) { const old = u.line; u.line = line; u.dir = off > 0 ? 1 : -1; u.axis = u.axis === 'z' ? 'x' : 'z'; void old; } }
  }
  /** Once past the rider, a car swings round and joins the tail, up to three. */
  private join(t: Target) { for (const u of this.units) { if (u.mode !== 'cut') continue; const d = Math.hypot(t.x - u.x, t.z - u.z), f = (u.x - t.x) * Math.sin(t.yaw) + (u.z - t.z) * Math.cos(t.yaw); if (d < 26) u.near = true; if (u.near && f < -16) { if (this.units.filter((q) => q.mode === 'tail').length < 3) { u.mode = 'tail'; u.gap = clamp(d + 12, 28, 60); this.settle(u); this.routes.delete(u); } else u.age = 99; } } }
  private settle(u: Unit) { const q = Police.street(u); u.axis = q.axis; u.line = q.line; u.s = q.s; u.dir = q.dir; }
  /** True when a circle touches any police car. Tails are left out: they stop short by themselves. */
  hits(x: number, z: number, r: number): { x: number; z: number } | null { const test = (c: { x: number; z: number; yaw: number }) => { if (Math.abs(x - c.x) > 9 || Math.abs(z - c.z) > 9) return false; const [f, l] = seenFrom(c.x, c.z, c.yaw, x, z); return Math.abs(f) < HALF[0] + r && Math.abs(l) < HALF[1] + r; }; for (const b of this.blocks) for (const c of b.cars) if (test(c)) return c; for (const u of this.units) if (u.mode === 'cut' && test(u)) return u; return null; }
  /** Everything with flashing lights, nearest first. */
  all(t: { x: number; z: number }) { return [...this.units.map((u) => ({ x: u.x, z: u.z, yaw: u.yaw, v: u.v })), ...this.blocks.flatMap((b) => b.cars.map((c) => ({ ...c, v: 0 })))].sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z)); }
}
