import { clamp, damp, rng, smooth } from '../core/noise';
import { Police, type Junction } from './police';
import { jac, seenFrom, stepToPlan, toWorld, yawToPlan, yawToWorld } from './warp';
import { E, KERB, P, R, cell, floorAt, isMetro, laneOf, near, type Solid } from './grid';
/** Everything that decides what happens in the city. No graphics, so it can be tested. Forward is (sin yaw, cos yaw); turning right lowers yaw. */
export interface Steer { steer: number; push: boolean; brake: boolean; jump: boolean; slide: boolean; flip: boolean; shuv: boolean; grab: boolean }
export const IDLE: Steer = { steer: 0, push: false, brake: false, jump: false, slide: false, flip: false, shuv: false, grab: false };
export type CityEv = { t: 'jump' | 'push' | 'kerb' | 'scrape' | 'grind' | 'horn' | 'cone' } | { t: 'land'; k: number } | { t: 'crash'; by: Blow } | { t: 'plan'; plan: Junction } | { t: 'cutoff'; from: number } | { t: 'trick'; name: string; pts: number } | { t: 'near'; pts: number } | { t: 'coin'; x: number; z: number; h: number };
export type Blow = 'car' | 'wall' | 'post' | 'police' | 'caught';
export interface Rider { x: number; y: number; z: number; yaw: number; v: number; vy: number; steer: number; state: 'ride' | 'air' | 'grind' | 'down'; airT: number; downT: number; landT: number; landK: number; /** how far the board is tipped into the turn, -1..1; it lags behind the feet */ lean: number; /** seconds until a crouched jump leaves the ground */ load: number; pushT: number; flipT: number; shuvT: number; grab: boolean; slide: number; wob: number; crouch: number; /** seconds nothing can hurt */ safe: number }
export type CarType = 'sedan' | 'hatch' | 'suv' | 'van' | 'pickup' | 'taxi' | 'bus' | 'classic' | 'police';
export const CARS: Record<CarType, [number, number, number]> = { sedan: [2.3, 0.92, 1.45], hatch: [2.0, 0.89, 1.5], suv: [2.35, 0.98, 1.78], van: [2.6, 1.0, 2.15], pickup: [2.7, 0.99, 1.85], taxi: [2.3, 0.92, 1.6], bus: [5.2, 1.26, 3.05], classic: [2.65, 0.98, 1.46], police: [2.65, 0.98, 1.46] };
export interface Car { kind: CarType; axis: 'x' | 'z'; line: number; s: number; dir: 1 | -1; v: number; top: number; color: number; brake: boolean; passed: boolean; honked: boolean }
export const carPos = (c: Car): [number, number, number] => (c.axis === 'z' ? [c.line * P - c.dir * laneOf('z', c.line), c.s, c.dir > 0 ? 0 : Math.PI] : [c.s, c.line * P + c.dir * laneOf('x', c.line), c.dir > 0 ? Math.PI / 2 : -Math.PI / 2]);
const CYCLE = 30;
/** 'go', 'slow' or 'stop' for traffic along an axis. */
export const signal = (time: number, axis: 'x' | 'z'): 'go' | 'slow' | 'stop' => { const t = (((time + (axis === 'x' ? CYCLE / 2 : 0)) % CYCLE) + CYCLE) % CYCLE; return t < 11.5 ? 'go' : t < 13.8 ? 'slow' : 'stop'; };
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const REVIVES = [30, 60] as const;
/** Real gravity; a clean ollie clears about ninety centimetres. */
export const G = 9.81, JUMP = 4.25, REACH = 230;
/** what one push adds at walking pace, and what bearings, rough tarmac and air take away */
const PUSH = 3.5, ROLL = 0.22, AIR = 0.0042;
const RAD = 0.34;
/** Cars are unforgiving: brushing one at more than a crawl is a fall. */
const TOUCH = 0.6;

export class CitySim {
  p: Rider = { x: 4.1, y: 0, z: 62, yaw: Math.PI, v: 0, vy: 0, steer: 0, state: 'ride', airT: 0, downT: 0, landT: 9, landK: 0, lean: 0, load: -1, pushT: -1, flipT: -1, shuvT: -1, grab: false, slide: 0, wob: 0, crouch: 0.1, safe: 0 };
  time = 0; dist = 0; style = 0; coins = 0; near = 0; revived = 0; cars: Car[] = []; ev: CityEv[] = []; got = new Set<string>(); fallen = new Set<string>(); /** where the player has been, for whoever follows */ trail: [number, number][] = []; /** the pursuit; it runs while `live` */ police: Police; live = false; /** streets the police keep empty: nobody drives in, whoever is there is gone */ closed: { x0: number; x1: number; z0: number; z1: number } | null = null; /** other skaters on the road, so that traffic brakes for them too */ others: { x: number; z: number }[] = [];
  private r: () => number; private rail?: { x0: number; z0: number; x1: number; z1: number; y: number; s: number }; private moves: string[] = [];
  constructor(seed = 1, private traffic = 22) { this.r = rng(seed); this.police = new Police(rng(seed + 7)); for (let i = 0; i < traffic; i++) this.cars.push(this.spawn(true)); }
  get player() { return this.p; }
  get score() { return Math.round(this.dist * 2 + this.style + this.coins * 25); }
  get over() { return this.p.state === 'down' && this.revived >= REVIVES.length; }
  get price() { return REVIVES[this.revived] ?? null; }

  private spawn(first = false): Car {
    const r = this.r, kinds: CarType[] = ['sedan', 'classic', 'classic', 'hatch', 'suv', 'van', 'pickup', 'taxi', 'taxi', 'bus'];
    for (let n = 0; n < 24; n++) {
      const axis = r() < 0.5 ? 'x' : 'z', along = axis === 'x' ? this.p.x : this.p.z, across = axis === 'x' ? this.p.z : this.p.x, line = Math.round(across / P) + (r() < 0.42 ? 0 : Math.round((r() - 0.5) * 3.2)), bus = axis === 'z' && isMetro(line) ? 1 : 0 /* the lanes beside the railway piers are too tight for one */, s = along + (first ? (r() - 0.5) * 2 * REACH : (r() < 0.5 ? -1 : 1) * (REACH * (0.72 + 0.24 * r()))), dir = r() < 0.5 ? 1 : -1, kind = kinds[Math.floor(r() * (kinds.length - bus))];
      if (first && axis === 'z' && line === 0 && Math.abs(s - along) < 110) continue; const near = Math.abs(((s % P) + P) % P - P / 2) < P / 2 - 21; if (!near) continue; if (this.closed && this.shutAt(...(axis === 'x' ? [s, line * P] : [line * P, s]) as [number, number], 12)) continue; const c: Car = { kind, axis, line, s, dir, v: 0, top: kind === 'bus' ? 8 : 8.5 + r() * 3.5, color: Math.floor(r() * 1e6), brake: false, passed: false, honked: false }; c.v = c.top;
      if (this.cars.some((o) => o.axis === axis && o.line === line && o.dir === dir && Math.abs(o.s - s) < CARS[o.kind][0] + CARS[kind][0] + 7) || this.police.blocks.some((b) => b.axis === axis && b.line === line && Math.abs(b.s - s) < 16)) continue; return c;
    }
    return { kind: 'sedan', axis: 'x', line: 9999, s: 0, dir: 1, v: 0, top: 9, color: 1, brake: false, passed: false, honked: false };
  }
  private shutAt(x: number, z: number, m = 0) { const q = this.closed; return !!q && x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m; }
  /** Empty a district for a scene. */ close(q: CitySim['closed']) { this.closed = q; if (q) this.cars.forEach((c, i) => { const [a, b] = carPos(c); if (this.shutAt(a, b, 8)) this.cars[i] = { ...c, line: 9999 }; }); }
  /** The nearest clear stretch of road, facing the way the player was going. */
  spot() { const p = this.p, lx = Math.round(p.x / P), lz = Math.round(p.z / P), vert = Math.abs(p.x - lx * P) <= Math.abs(p.z - lz * P), f = (vert ? Math.cos(p.yaw) : Math.sin(p.yaw)) >= 0 ? 1 : -1, off = vert && isMetro(lx) ? 2.2 : 0.4; return vert ? { x: lx * P - f * off, z: p.z, yaw: f > 0 ? 0 : Math.PI } : { x: p.x, z: lz * P + f * off, yaw: (f * Math.PI) / 2 }; }
  /** Send traffic away from a place, for the films. */ clear(x: number, z: number, r = 70) { this.cars.forEach((c, i) => { const [a, b] = carPos(c); if (Math.hypot(a - x, b - z) < r) this.cars[i] = { ...c, line: 9999 }; }); }
  /** Back on the board on the nearest clear stretch of road. */
  revive() {
    const p = this.p; if (p.state !== 'down' || this.revived >= REVIVES.length) return false; this.revived++;
    Object.assign(p, this.spot());
    Object.assign(p, { y: 0, vy: 0, v: 3, state: 'ride', downT: 0, airT: 0, landT: 9, flipT: -1, shuvT: -1, grab: false, slide: 0, wob: 0, steer: 0, lean: 0, load: -1, safe: 3.2 }); this.rail = undefined; this.trail.length = 0; this.police.back(p); this.clear(p.x + Math.sin(p.yaw) * 12, p.z + Math.cos(p.yaw) * 12, 22); return true;
  }
  private down(by: Blow) { const p = this.p; if (p.safe > 0 || p.state === 'down') return; p.state = 'down'; p.downT = 0; p.flipT = p.shuvT = p.pushT = p.load = -1; p.grab = false; this.rail = undefined; this.ev.push({ t: 'crash', by }); }

  step(dt: number, i: Steer) {
    this.ev.length = 0; this.time += dt; this.drive(dt); const p = this.p; p.landT += dt; p.safe = Math.max(0, p.safe - dt); p.wob = Math.max(0, p.wob - dt * 1.3);
    if (p.state === 'down') { p.downT += dt; p.v = Math.max(0, p.v - 9 * dt); const f = floorAt(p.x, p.z, p.y + 0.2); p.vy -= G * dt; p.y = Math.max(f, p.y + p.vy * dt); if (p.y === f) p.vy = 0; if (p.v > 0.05) { this.move(dt); this.lie(); } return; }
    if (this.live) { this.police.traffic = this.cars.map((c) => ({ axis: c.axis, line: c.line, s: c.s, dir: c.dir, hl: CARS[c.kind][0] })); if (this.police.step(dt, p, (d) => this.behind(d), (e) => { if (e.t === 'plan') for (const b of this.police.blocks) this.cars.forEach((c, n) => { if (b.age < 0.1 && c.axis === b.axis && c.line === b.line && Math.abs(c.s - b.s) < 12) this.cars[n] = { ...c, line: 9999 }; }); this.ev.push(e); })) { this.down('caught'); return; } }
    p.steer = damp(p.steer, i.steer, 9, dt); const ground = p.state === 'ride';
    if (ground) {
      // The board only gains speed while a foot is driving it; between pushes it rolls and slowly loses pace. A foot brake scrubs off about half a g.
      const fast = clamp(p.v / 12.6), drag = ROLL + AIR * p.v * p.v; p.v = Math.max(0, p.v - (i.brake ? 6.2 + p.v * 0.25 : drag) * dt); if (p.pushT >= 0.27 && p.pushT < 0.62 && !i.brake) p.v = Math.min(12.8, p.v + (PUSH * (1.12 - fast * 0.72) * dt) / (0.35 * 0.72));
      p.slide = i.slide && Math.abs(p.steer) > 0.15 && p.v > 4 ? Math.sign(p.steer) : 0; if (p.slide) p.v = Math.max(3.5, p.v - (3.6 + 2.6 * Math.abs(p.steer)) * dt);
      // Turning comes from leaning on the trucks: the lean builds up, and grip limits how hard a fast board can turn.
      p.lean = damp(p.lean, p.steer, p.slide ? 14 : 8.5, dt); const grip = p.slide ? 15 : 11.5, rate = Math.min(2.7, (grip * 0.92) / Math.max(p.v, 1.5)); p.yaw -= p.lean * rate * (p.slide ? 1.35 : 1) * dt; p.v = Math.max(0, p.v - Math.abs(p.lean) * p.v * 0.045 * dt);
      p.crouch = damp(p.crouch, p.load >= 0 ? 0.78 : p.slide ? 0.62 : p.v > 11 ? 0.44 : 0.16 + Math.abs(p.lean) * 0.24, p.load >= 0 ? 26 : 6, dt);
      if (p.pushT >= 0) { p.pushT += dt / 0.72; if (p.pushT >= 1 || i.brake) p.pushT = -1; } else if (!i.brake && p.load < 0 && !p.slide && Math.abs(p.lean) < 0.8 && p.landT > 0.25 && p.v < (i.push ? 11.6 : 7.4)) { p.pushT = 0; this.ev.push({ t: 'push' }); }
      if (i.jump && p.load < 0) { p.load = 0.055; p.pushT = -1; } // the knees bend before the pop
      if (p.load >= 0 && (p.load -= dt) <= 0) { p.load = -1; p.state = 'air'; p.vy = Math.max(p.vy, 0) + JUMP; p.airT = 0; p.pushT = -1; p.slide = 0; p.v *= 0.985; this.moves.length = 0; this.ev.push({ t: 'jump' }); }
    } else if (p.state === 'air') {
      p.airT += dt; p.v = Math.max(0, p.v - AIR * p.v * p.v * dt); p.lean = damp(p.lean, p.steer * 0.35, 5, dt); p.yaw -= p.steer * 0.75 * dt; if (i.flip && p.flipT < 0) p.flipT = 0; if (i.shuv && p.shuvT < 0) p.shuvT = 0; if (i.grab && !p.grab) this.moves.push('Grab'); p.grab = i.grab && p.flipT < 0 && p.shuvT < 0;
    }
    for (const [k, n] of [['flipT', 'Kickflip'], ['shuvT', 'Shuvit']] as const) if (p[k] >= 0) { p[k] += dt / 0.46; if (p[k] >= 1) { p[k] = -1; this.moves.push(n); } }
    if (p.state === 'grind') this.slideOn(dt, i); else { if (p.state === 'air') { p.vy -= G * dt; p.y += p.vy * dt; } this.move(dt); this.hit(); if ((p.state as string) !== 'down') this.stand(dt); }
    if (this.p.state === 'down') return; this.dist += p.v * dt; this.pick();
    const l = this.trail[this.trail.length - 1]; if (!l || Math.hypot(l[0] - p.x, l[1] - p.z) > 0.8) { this.trail.push([p.x, p.z]); if (this.trail.length > 220) this.trail.shift(); }
  }
  /** Straight ahead means straight in the world: on a winding street the rider has to follow the bend. */
  private move(dt: number) { const p = this.p, w = yawToWorld(p.x, p.z, p.yaw), [dx, dz] = stepToPlan(p.x, p.z, Math.sin(w) * p.v * dt, Math.cos(w) * p.v * dt); p.x += dx; p.z += dz; p.yaw += turn(yawToPlan(p.x, p.z, w) - p.yaw); }
  /** Someone sliding along the ground stops at whatever is in the way. */
  private lie() { const p = this.p, R = 0.62; const stop = (x0: number, x1: number, z0: number, z1: number) => { const a = [p.x + R - x0, x1 - p.x + R, p.z + R - z0, z1 - p.z + R], m = Math.min(...a); if (m <= 0) return; const k = a.indexOf(m); if (k < 2) p.x += k ? m : -m; else p.z += k > 2 ? m : -m; p.v *= 0.35; }; near(p.x, p.z, (c) => { for (const s of c.solids) if (s.t !== 'soft' && s.h > p.y + 0.12) { if (s.t === 'car') this.shove((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 2.3, 0.95, s.x1 - s.x0 > s.z1 - s.z0 ? Math.PI / 2 : 0, R); else stop(s.x0, s.x1, s.z0, s.z1); } }, 4); for (const c of this.cars) { const [x, z, yaw] = carPos(c); if (Math.abs(x - p.x) < 9 && Math.abs(z - p.z) < 9) this.shove(x, z, CARS[c.kind][0], CARS[c.kind][1], yaw, R); } if (this.live) for (const b of this.police.blocks) for (const c of b.cars) this.shove(c.x, c.z, 2.65, 0.98, c.yaw, R); }
  private shove(x: number, z: number, hl: number, hw: number, yaw: number, r: number) { const p = this.p, t = this.touch(x, z, hl, hw, yaw, r); if (!t) return; const [dx, dz] = stepToPlan(p.x, p.z, t.nx * t.m, t.nz * t.m); p.x += dx; p.z += dz; p.v *= 0.35; }
  /** Overlap with a car's real outline: how deep, and the way out in the world. */
  private touch(x: number, z: number, hl: number, hw: number, yaw: number, r: number) { const p = this.p, [f, l] = seenFrom(x, z, yaw, p.x, p.z), a = hl + r - Math.abs(f), b = hw + r - Math.abs(l); if (a <= 0 || b <= 0) return null; const w = yawToWorld(x, z, yaw), s = Math.sin(w), k = Math.cos(w); return a < b ? { m: a, nx: s * Math.sign(f || 1), nz: k * Math.sign(f || 1), f, l } : { m: b, nx: k * Math.sign(l || 1), nz: -s * Math.sign(l || 1), f, l }; }
  /** The same rules as `bump`, against a car: brushing one at more than a crawl is a fall. `v` is the car's own speed. */
  private brush(x: number, z: number, hl: number, hw: number, yaw: number, v: number): boolean {
    const p = this.p, t = this.touch(x, z, hl, hw, yaw, RAD); if (!t) return false; const cw = yawToWorld(x, z, yaw), w = yawToWorld(p.x, p.z, p.yaw), into = -((Math.sin(w) * p.v - Math.sin(cw) * v) * t.nx + (Math.cos(w) * p.v - Math.cos(cw) * v) * t.nz), [dx, dz] = stepToPlan(p.x, p.z, t.nx * t.m, t.nz * t.m); p.x += dx; p.z += dz;
    if (into > TOUCH) { this.down('car'); if (p.state === 'down') { p.v = Math.min(p.v * 0.35, 3); return true; } } if (into > 0.2) { const tx = t.nz, tz = -t.nx, e = Math.sin(w) * tx + Math.cos(w) * tz >= 0 ? 1 : -1; p.yaw = yawToPlan(p.x, p.z, w + clamp(turn(Math.atan2(tx * e, tz * e) - w), -0.3, 0.3)); p.v = Math.max(1.5, p.v * (1 - clamp(into * 0.05, 0.01, 0.3))); this.ev.push({ t: 'scrape' }); } return true;
  }
  private stand(dt: number) {
    const p = this.p, h = floorAt(p.x, p.z, p.y);
    if (p.state === 'ride') {
      const up = h - p.y; if (up < -0.05) { // rolled off something: a ramp throws, a ledge just drops
        p.state = 'air'; p.airT = 0; this.moves.length = 0; if (up > -0.17) { p.state = 'ride'; p.y = h; p.vy = 0; this.ev.push({ t: 'kerb' }); } return; }
      if (up > 0.1 && up < 0.2 && dt > 0) { p.v *= 0.93; this.ev.push({ t: 'kerb' }); } p.vy = dt > 0 && up < 0.1 ? clamp(up / dt, 0, 5.2) : 0; p.y = h; return;
    }
    if (p.vy < 0 && this.catchRail()) return;
    if (p.y <= h && p.vy <= 0) {
      const k = clamp((-p.vy - 1.5) / 6, 0.1, 1); p.y = h; p.vy = 0; p.state = 'ride'; p.landT = 0; p.landK = k; p.v *= 1 - 0.07 * k - 0.04 * Math.abs(p.steer); p.wob = Math.max(p.wob, k > 0.62 ? (k - 0.62) * 1.6 : 0); p.grab = false; this.ev.push({ t: 'land', k });
      if ((p.flipT >= 0 && p.flipT < 0.7) || (p.shuvT >= 0 && p.shuvT < 0.7)) { p.wob = 1; p.v *= 0.8; this.moves.length = 0; } else { if (p.flipT >= 0) this.moves.push('Kickflip'); if (p.shuvT >= 0) this.moves.push('Shuvit'); if (p.airT > 1) this.moves.push('Big air'); if (this.moves.length) { const pts = this.moves.length * 150 * this.moves.length; this.style += pts; this.ev.push({ t: 'trick', name: this.moves.join(' + '), pts }); } } p.flipT = p.shuvT = -1; this.moves.length = 0;
    }
  }
  private catchRail() {
    const p = this.p; let best: typeof this.rail, d = 0.55; near(p.x, p.z, (c) => { for (const q of c.rails) { if (p.y > q.y + 0.3 || p.y < q.y - 0.22) continue; const along = q.x0 !== q.x1, a = along ? p.x : p.z, lo = along ? q.x0 : q.z0, hi = along ? q.x1 : q.z1, off = Math.abs(along ? p.z - q.z0 : p.x - q.x0), dir = along ? Math.sin(p.yaw) : Math.cos(p.yaw); if (a < lo || a > hi || off > d || Math.abs(dir) < 0.76 || p.v < 2.5) continue; d = off; best = { ...q, s: Math.sign(dir) }; } });
    if (!best) return false; this.rail = best; p.state = 'grind'; p.vy = 0; p.y = best.y; p.landT = 0; p.landK = 0.3; if (p.flipT >= 0) this.moves.push('Kickflip'); p.flipT = p.shuvT = -1; p.grab = false; this.moves.push('Grind'); this.ev.push({ t: 'grind' }); return true;
  }
  private slideOn(dt: number, i: Steer) {
    const p = this.p, q = this.rail!, along = q.x0 !== q.x1, yaw = along ? (q.s * Math.PI) / 2 : q.s > 0 ? 0 : Math.PI; p.yaw = yaw; p.v = Math.max(2.5, p.v - 1.5 * dt); this.move(dt); if (along) p.z = damp(p.z, q.z0, 18, dt); else p.x = damp(p.x, q.x0, 18, dt); this.style += 160 * dt;
    const a = along ? p.x : p.z, off = a < (along ? q.x0 : q.z0) || a > (along ? q.x1 : q.z1); if (i.jump || off) { p.state = 'air'; p.airT = 0; p.vy = i.jump ? JUMP * 0.85 : 0.6; if (i.jump) this.ev.push({ t: 'jump' }); this.rail = undefined; }
  }
  /** Push out of a box. A shallow angle scrapes along it, a square hit is a crash. */
  private bump(x0: number, x1: number, z0: number, z1: number, vx: number, vz: number, hard: number, by: Blow): boolean {
    const p = this.p, dx0 = p.x + RAD - x0, dx1 = x1 - p.x + RAD, dz0 = p.z + RAD - z0, dz1 = z1 - p.z + RAD; if (dx0 <= 0 || dx1 <= 0 || dz0 <= 0 || dz1 <= 0) return false;
    const m = Math.min(dx0, dx1, dz0, dz1), nx = m === dx0 ? -1 : m === dx1 ? 1 : 0, nz = nx ? 0 : m === dz0 ? -1 : 1, fx = Math.sin(p.yaw) * p.v, fz = Math.cos(p.yaw) * p.v, into = -((fx - vx) * nx + (fz - vz) * nz);
    p.x += nx * m; p.z += nz * m; if (into > hard) { this.down(by); if (p.state === 'down') { p.v = Math.min(p.v * 0.35, 3); return true; } }
    if (into > 0.2) { const tx = nx ? 0 : Math.sign(fx) || 1, tz = nz ? 0 : Math.sign(fz) || 1, to = Math.atan2(tx, tz); let d = to - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += clamp(d, -0.3, 0.3); p.v = Math.max(1.5, p.v * (1 - clamp(into * 0.05, 0.01, 0.3))); this.ev.push({ t: 'scrape' }); } return true;
  }
  private hit() {
    const p = this.p; near(p.x, p.z, (c) => { c.solids.forEach((s: Solid, n) => {
      if (p.state === 'down' || p.y > s.h - 0.12 || p.x < s.x0 - 1 || p.x > s.x1 + 1 || p.z < s.z0 - 1 || p.z > s.z1 + 1) return;
      if (s.t === 'soft') { const k = `${c.i},${c.j},${n}`; if (this.fallen.has(k) || p.x < s.x0 - RAD || p.x > s.x1 + RAD || p.z < s.z0 - RAD || p.z > s.z1 + RAD) return; this.fallen.add(k); p.v *= 0.9; this.ev.push({ t: 'cone' }); return; }
      if (s.t === 'ledge') { if (s.h - p.y < 0.13) return; const low = s.h - p.y < 0.3; this.bump(s.x0, s.x1, s.z0, s.z1, 0, 0, low ? 99 : 7, 'wall'); return; }
      if (s.t === 'car') { const w = s.x1 - s.x0 > s.z1 - s.z0; this.brush((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 2.3, 0.925, w ? Math.PI / 2 : 0, 0); return; }
      this.bump(s.x0, s.x1, s.z0, s.z1, 0, 0, s.t === 'post' ? 4.5 : 5.6, s.t === 'post' ? 'post' : 'wall'); }); }, 4);
    if ((p.state as string) === 'down') return;
    if (this.live && p.y < 1.3 && p.safe <= 0 && this.police.hits(p.x, p.z, 0.26)) { this.down('police'); p.v = Math.min(p.v * 0.3, 3); return; }
    for (const c of this.cars) { const [x, z, yaw] = carPos(c), [hl, hw, h] = CARS[c.kind]; if (Math.abs(x - p.x) > hl + 4 || Math.abs(z - p.z) > hl + 4 || p.y > h) continue;
      if (this.brush(x, z, hl, hw, yaw, c.v)) { if ((p.state as string) === 'down') return; continue; } if (c.passed) continue; const [f, l] = seenFrom(x, z, yaw, p.x, p.z), cw = yawToWorld(x, z, yaw), w = yawToWorld(p.x, p.z, p.yaw), rel = Math.hypot(Math.sin(w) * p.v - Math.sin(cw) * c.v, Math.cos(w) * p.v - Math.cos(cw) * c.v); if (rel > 7 && Math.abs(f) < hl + 1.05 && Math.abs(l) < hw + 1.05) { c.passed = true; this.near++; this.style += 100; this.ev.push({ t: 'near', pts: 100 }); } }
  }
  private pick() { const p = this.p; near(p.x, p.z, (c) => c.coins.forEach((q, n) => { if (Math.abs(q.x - p.x) > 1 || Math.abs(q.z - p.z) > 1 || Math.abs(q.h - p.y - 0.5) > 1.1) return; const k = `${c.i},${c.j},${n}`; if (this.got.has(k)) return; this.got.add(k); this.coins++; this.ev.push({ t: 'coin', x: q.x, z: q.z, h: q.h }); }), 2); }
  /** Traffic: keep distance, obey the lights, brake for a skater in the lane. */
  private drive(dt: number) {
    const p = this.p; this.cars.forEach((c, n) => {
      const [hl] = CARS[c.kind], along = c.axis === 'x' ? p.x : p.z, across = c.axis === 'x' ? p.z : p.x; if (Math.abs(c.s - along) > REACH || Math.abs(c.line * P - across) > REACH) { this.cars[n] = this.spawn(); return; }
      let gap = 1e9; const f = c.s * c.dir; for (const o of this.cars) if (o !== c && o.axis === c.axis && o.line === c.line && o.dir === c.dir) { const d = o.s * o.dir - f - hl - CARS[o.kind][0]; if (d > -1 && d < gap) gap = d; }
      for (const b of this.police.blocks) if (b.axis === c.axis && b.line === c.line) { const d = b.s * c.dir - f - hl - 5; if (d > -3 && d < gap) gap = Math.max(0, d); } if (this.live) for (const u of this.police.units) { const v = c.axis === 'z', d = ((v ? u.z : u.x) - c.s) * c.dir - hl, lat = Math.abs((v ? u.x : u.z) - (v ? carPos(c)[0] : carPos(c)[1])), k = Math.abs(v ? Math.cos(u.yaw) : Math.sin(u.yaw)), ul = 2.65 * k + 0.98 * (1 - k), uw = 2.65 * (1 - k) + 0.98 * k; if (d - ul > -1.5 && d - ul < 7 && lat < uw + CARS[c.kind][1] + 0.15) gap = Math.min(gap, Math.max(0, d - ul)); }
      const next = c.dir > 0 ? Math.floor((c.s + hl + 13) / P) * P + (((c.s + hl + 13) % P + P) % P < 0.01 ? 0 : P) : Math.ceil((c.s - hl - 13) / P) * P - P; { const d = Math.abs(next - c.s) - hl - 13, sg = signal(this.time, c.axis); if (sg === 'stop' && d < 40) gap = Math.min(gap, d + 2); if (sg === 'slow' && d < 40 && d > c.v * 0.9) gap = Math.min(gap, d + 2); if (d < 16 && this.full(c, next, hl)) gap = Math.min(gap, d + 2); }
      const [x, z] = carPos(c); if (this.closed) for (let a = 4; a <= 22; a += 3) if (this.shutAt(c.axis === 'x' ? x + c.dir * (hl + a) : x, c.axis === 'z' ? z + c.dir * (hl + a) : z)) { gap = Math.min(gap, a - 3); break; } for (const o of this.others) { const a = ((c.axis === 'x' ? o.x : o.z) - c.s) * c.dir - hl; if (a > -1 && a < 16 && Math.abs(c.axis === 'x' ? o.z - z : o.x - x) < 1.7) gap = Math.min(gap, Math.max(0, a)); } const side = c.axis === 'x' ? p.z - z : p.x - x, ahead = (along - c.s) * c.dir - hl; if (Math.abs(side) < 1.5 && ahead > -0.5 && ahead < 22 && p.y < 2) { gap = Math.min(gap, ahead - 0.8); if (!c.honked && ahead < 11 && c.v > 5) { c.honked = true; this.ev.push({ t: 'horn' }); } }
      const want = clamp((gap - 2) * 0.75, 0, c.top); c.brake = want < c.v - 0.8 || (c.v < 0.5 && want < 1); c.v = c.v < want ? Math.min(want, c.v + 3.2 * dt) : Math.max(want, c.v - (gap < 7 ? 11 : 6.5) * dt); if (c.v > 0) { const j = jac(x, z); c.s += (c.v * c.dir * dt) / (c.axis === 'x' ? Math.hypot(j[0], j[2]) : Math.hypot(j[1], j[3])); } if (Math.abs(c.s - along) > 40) c.passed = c.honked = false;
    });
  }
  /** Nobody drives into a crossing that is not empty, that they could not leave again, or that a siren is heading for. */
  private full(c: Car, at: number, hl: number) {
    const cross = Math.round(at / P), here = c.line * P; for (const o of this.cars) { if (o === c) continue; const h = CARS[o.kind][0]; if (o.axis !== c.axis) { if (o.line === cross && Math.abs(o.s - here) < 9.5 + h) return true; } else if (o.line === c.line && o.dir === c.dir) { const d = (o.s - at) * c.dir; if (d > -8 && d - h < 11 + hl * 2 && o.v < 3.5) return true; } }
    if (this.live) for (const u of this.police.units) { const x = c.axis === 'z' ? u.x : u.z, z = c.axis === 'z' ? u.z : u.x, dx = here - x; if (Math.abs(z - at) < 8 && Math.abs(dx) < 46 && (Math.abs(dx) < 12 || dx * (c.axis === 'z' ? Math.sin(u.yaw) : Math.cos(u.yaw)) > 0)) return true; if (Math.abs(x - here) < 9 && Math.abs(z - at) < 9) return true; } return false;
  }
  /** A point on the path the player took, `back` metres behind. */
  behind(back: number): { x: number; z: number; yaw: number } | null { const t = this.trail, p = this.p; let d = 0, x = p.x, z = p.z; for (let i = t.length - 1; i >= 0; i--) { const s = Math.hypot(t[i][0] - x, t[i][1] - z); if (d + s >= back && s > 1e-6) { const k = (back - d) / s; return { x: x + (t[i][0] - x) * k, z: z + (t[i][1] - z) * k, yaw: Math.atan2(x - t[i][0], z - t[i][1]) }; } d += s; x = t[i][0]; z = t[i][1]; } /* a path shorter than that: its beginning */ return t.length > 1 ? { x, z, yaw: Math.atan2(t[1][0] - t[0][0], t[1][1] - t[0][1]) } : null; }
}
export { E, KERB, P, R, cell };
