import { clamp, damp, rng, smooth } from '../core/noise';
import { RIDE_DIMS, rideOf } from './traffic';
import { BRIDGE0, BRIDGE1, CURB, FINISH, LANES, ROAD_HALF, START, curvature, hasWalk, LENGTH, reach, road, slope, zoneAt } from './track';

export interface SkInput { steer: number; push: boolean; brake: boolean; jump: boolean; slide: boolean; trick: boolean }
export type SkState = 'ride' | 'air' | 'bail';
export interface Skater {
  id: number; name: string; ai: boolean; /** driven by another player over the network */ net: boolean; s: number; x: number; h: number; v: number; vx: number; vh: number;
  state: SkState; bailT: number; safe: number; airT: number; pushT: number; slide: number; crouch: number; steer: number;
  trick: number; trickDone: boolean; coins: number; style: number; finish: number; lane: number; skill: number; think: number; bailDir: number; bumpT: number; /** wind-up before a jump leaves the ground, -1 when idle */ load: number; /** a jump pressed just before landing still counts */ buf: number;
}
export type ObKind = 'plank' | 'barrier' | 'kicker' | 'tree' | 'lamp' | 'rock' | 'cone' | 'planter';
export interface Obstacle { kind: ObKind; s: number; x: number; hl: number; hw: number; h: number; hit?: number; /** how it was struck: rider speed, and which side it flies to */ by?: { v: number; side: number } }
export interface Coin { s: number; x: number; h: number; got: number }
export type CarKind = 'sedan' | 'hatch' | 'suv' | 'van' | 'pickup' | 'taxi' | 'bus';
export interface Car { kind: CarKind; s: number; x: number; lane: number; v: number; vt: number; dir: 1 | -1; hl: number; hw: number; h: number; brake: boolean; blink: number; near: boolean; color: number }
export type Ev =
  | { t: 'coin'; i: number; id: number } | { t: 'jump' | 'push' | 'curb' | 'rail'; id: number } | { t: 'land'; id: number; k: number }
  | { t: 'bail'; id: number; by: string } | { t: 'plank' | 'cone'; id: number } | { t: 'near' | 'trick' | 'slide'; id: number; pts: number; text: string }
  | { t: 'pass'; id: number; who: number; pts: number } | { t: 'horn'; i: number } | { t: 'finish'; id: number; place: number };

const G = 9.81, VMAX = 30, LOAD = 0.06;
/** Pull while airborne (a touch stronger than on the ground, so jumps have weight), launch speed of a jump, and seconds per flip. */
export const AIR_G = 12.5, POP = 4.6, FLIP = 0.44;
/** Where each start slot parks after the finish: all left of the centre line, clear of cars leaving on the right. */
const PARK_X = [-0.7, -2.6, -4.5, -6.2], PARK_S = [34, 36.2, 34.8, 37], IDLE: SkInput = { steer: 0, push: false, brake: false, jump: false, slide: false, trick: false };
export const CAR_DIMS: Record<CarKind, [number, number, number]> = { sedan: [2.3, 0.92, 1.45], hatch: [2.0, 0.89, 1.5], suv: [2.35, 0.98, 1.78], van: [2.6, 1.0, 2.15], pickup: [2.7, 0.99, 1.85], taxi: [2.3, 0.92, 1.6], bus: [5.2, 1.26, 3.05] };

const LAST_ONCOMING = 70; // seconds
export interface Tune { traffic: number; rivalPace: number; topSpeed: number; coinValue: number }
export interface SimOpts { tune?: Tune; /** online race: every other rider is remote, traffic follows the shared clock, and grid[i] is rider i's start slot */ grid?: number[]; /** seed of the roadside, which is built once and outlives a race */ world?: number }
export class RaceSim {
  sk: Skater[] = []; obs: Obstacle[] = []; coins: Coin[] = []; cars: Car[] = []; ev: Ev[] = [];
  time = 0; private lead: number[] = []; started = false; placed = 0; private coinIdx = 0; private r: () => number; private phase = [0, 0]; private pattern: number[] = [];
  readonly tune: Tune; readonly online: boolean;
  constructor(names: string[], public difficulty = 1, seed = 7, private opts: SimOpts = {}) {
    this.tune = opts.tune ?? { traffic: 12, rivalPace: 1, topSpeed: 1, coinValue: 50 }; this.online = !!opts.grid; const G4 = [2, 5.4, -1.6, -5], slot = (i: number) => opts.grid?.[i] ?? i;
    this.r = rng(seed);
    names.forEach((name, i) => this.sk.push({
      id: i, name, ai: i > 0, net: this.online && i > 0, s: this.online ? START - 3 : START - (i === 0 ? 3 : 0) - (i > 0 ? (i - 1) * 1.5 : 0), x: G4[slot(i)] ?? 0, h: 0, v: 0, vx: 0, vh: 0,
      state: 'ride', bailT: 0, safe: 0, airT: 0, pushT: -1, slide: 0, crouch: 0, steer: 0, trick: -1, trickDone: false, coins: 0, style: 0, finish: 0,
      lane: [2, 5.4, -1.6, -5][i] ?? 0, skill: 0.9 + 0.06 * i, think: this.r(), bailDir: 1, bumpT: 0, load: -1, buf: 0,
    }));
    this.layout();
  }

  private layout() {
    const r = this.r, O = (kind: ObKind, s: number, x: number, hl: number, hw: number, h: number) => this.obs.push({ kind, s, x, hl, hw, h });
    // Road obstacles: a new mix every race, always leaving at least two lanes open.
    let s = 105 + r() * 45, last = '';
    const cones = (q: number, x: number) => { O('cone', q - 9, x - 1.2, 0.17, 0.17, 0.6); O('cone', q - 9, x + 1.2, 0.17, 0.17, 0.6); };
    while (s < FINISH - 60) {
      const br = road === 'hill' && s > BRIDGE0 - 50 && s < BRIDGE1, k = r(), lane = LANES[Math.floor(r() * 4)];
      if (k < 0.2 || (br && k < 0.5)) { O('plank', s, lane, 0.17, 1.7, 0.09); O('plank', s + 5 + r() * 3, lane + (r() - 0.5), 0.17, 1.7, 0.09); last = 'plank'; }
      else if (k < 0.28) { const d = lane > 0 ? -1 : 1; for (let i = 0; i < 3; i++) O('plank', s + i * 9, lane + d * i * 3.6, 0.17, 1.7, 0.09); s += 18; last = 'plank'; }
      else if (k < 0.52) { O('barrier', s, lane, 0.12, 1.55, 0.5); cones(s, lane); last = 'barrier'; }
      else if (k < 0.62 && !br) { O('barrier', s, 0, 0.12, 3, 0.5); cones(s, 0); last = 'barrier'; }
      else if (k < 0.74 && !br) { // staggered closures, one on each side of the centre line so traffic can still get by
        const sd = r() < 0.5 ? -1 : 1, a = sd * (r() < 0.5 ? 1.95 : 5.5), b = -sd * (r() < 0.5 ? 1.95 : 5.5); O('barrier', s, a, 0.12, 1.55, 0.5); cones(s, a); s += 19 + r() * 6; O('barrier', s, b, 0.12, 1.55, 0.5); last = 'barrier';
      } else if (k < 0.84) { const c = lane * 0.9, d = r() < 0.5 ? -1 : 1; for (let i = 0; i < 5; i++) O('cone', s + i * 5.5, c + (i % 2 ? d : -d) * 0.85, 0.17, 0.17, 0.6); s += 22; last = 'cone'; }
      else if (last !== 'kicker') { O('kicker', s, lane, 1.1, 1.15, 0.55); last = 'kicker'; }
      s += 46 + r() * 38;
    }
    // Roadside furniture that can be hit. The scenery builder reads these so what you see is what you hit.
    const w = rng(this.opts.world ?? 7);
    for (const side of [-1, 1]) for (let q = 14 + w() * 6; q < LENGTH - 30; ) {
      const z = zoneAt(q);
      if (z === 'city' || z === 'town') { O('tree', q, side * 9.75, 0.28, 0.28, 6); q += 13 + w() * 3; if (w() < 0.55) O('lamp', q - 6.5, side * 8.15, 0.12, 0.12, 6); else if (w() < 0.3) O('planter', q - 6.5, side * 9.6, 0.9, 0.45, 0.6); }
      else if (z === 'forest') {
        if (side < 0 || q % 3 < 2) O('tree', q, side * (11.6 + w() * 1.8), 0.4, 0.4, 7);
        if (side < 0 && w() < 0.4) O('rock', q + 4, side * (10.9 + w() * 0.8), 0.9, 0.9, 1);
        q += 8.5 + w() * 4;
      } else q += 20;
    }
    this.obs.sort((a, b) => a.s - b.s);
    // Coin lines: straights, weaves and arcs over the jumps.
    for (const o of this.obs) if (o.kind === 'barrier' || o.kind === 'kicker') {
      const n = 5, len = o.kind === 'kicker' ? 11 : 7, hh = o.kind === 'kicker' ? 1.7 : 1.0;
      for (let i = 0; i < n; i++) { const k = i / (n - 1); this.coins.push({ s: o.s + (o.kind === 'kicker' ? 1.5 : -len / 2) + k * len, x: o.x, h: 0.95 + Math.sin(k * Math.PI) * hh * 0.75, got: 0 }); }
    }
    for (let q = 80; q < FINISH - 40; q += 58 + r() * 34) {
      const l0 = LANES[Math.floor(r() * 4)], l1 = LANES[Math.floor(r() * 4)], n = 7;
      if (this.obs.some((o) => (o.kind === 'barrier' || o.kind === 'kicker') && o.s > q - 12 && o.s < q + 32)) continue;
      for (let i = 0; i < n; i++) { const k = i / (n - 1), e = k * k * (3 - 2 * k); this.coins.push({ s: q + i * 3.2, x: l0 + (l1 - l0) * e, h: 0.95, got: 0 }); }
    }
    this.coins.sort((a, b) => a.s - b.s);
    // Traffic. Same-direction cars on the right, oncoming on the left; order, lanes, gaps and pace differ every race.
    const kinds: CarKind[] = ['sedan', 'hatch', 'suv', 'taxi', 'van', 'sedan', 'pickup', 'bus', 'suv', 'hatch', 'taxi', 'sedan'];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const flip = r() < 0.5 ? 0 : 1; let q = 110 + r() * 50; this.phase = [r(), r()]; for (let i = 0; i < 32; i++) this.pattern.push(r() < 0.5 ? 0 : 1);
    kinds.slice(0, this.tune.traffic).forEach((kind, i) => {
      const dir: 1 | -1 = (i + flip) % 2 ? 1 : -1, ride = rideOf(road, kind), [hl, hw, h] = ride ? RIDE_DIMS[ride] : CAR_DIMS[kind], c: Car = { kind, s: q, x: 0, lane: 0, v: 0, vt: 0, dir, hl, hw, h, brake: false, blink: 0, near: false, color: Math.floor(r() * 1e6) };
      this.deal(c); c.s = this.clear(c); this.cars.push(c); q += 48 + r() * 30;
    });
  }
  /** A car's lane and pace, drawn again each time it re-enters the road. */
  private deal(c: Car) { const r = this.r; c.lane = c.x = c.dir > 0 ? LANES[2 + Math.floor(r() * 2)] : LANES[Math.floor(r() * 2)]; c.v = c.vt = (c.dir > 0 ? 9 : 10) + r() * 1.8; c.near = false; }
  /** First spot from c.s on that is clear of closed lanes and of cars going the same way. */
  private clear(c: Car) { let s = c.s; for (let n = 0; n < 16 && (this.cars.some((o) => o !== c && o.dir === c.dir && Math.abs(o.s - s) < 30) || this.obs.some((o) => (o.kind === 'barrier' || o.kind === 'kicker') && Math.abs(o.s - s) < 30 && Math.abs(o.x - c.lane) < o.hw + c.hw)); n++) s += 31; return s; }
  get player() { return this.sk[0]; }
  /** 1-based race position. */
  place(id: number) {
    const me = this.sk[id], key = (k: Skater) => (k.finish ? 1e6 - k.finish : k.s);
    return 1 + this.sk.filter((k) => k !== me && key(k) > key(me)).length;
  }

  step(dt: number, input: SkInput) {
    this.ev.length = 0;
    if (this.started) this.time += dt;
    if (this.online) this.sharedTraffic(); else this.traffic(dt);
    for (const k of this.sk) {
      if (k.net) continue;
      const inp = k.finish ? IDLE : k.ai ? this.think(k, dt) : input;
      if (this.started) this.move(k, inp, dt);
    }
    this.contact(); const p = this.player;
    if (this.started && !p.finish && p.s > 70) for (const o of this.sk) if (o.ai) { const g = p.s - o.s, was = this.lead[o.id] ?? -1; if (was < 0 && g > 1.5) { this.lead[o.id] = 1; p.style += 250; this.ev.push({ t: 'pass', id: 0, who: o.id, pts: 250 }); } else if (was > 0 && g < -4) this.lead[o.id] = -1; }
  }

  private move(k: Skater, i: SkInput, dt: number) {
    k.safe = Math.max(0, k.safe - dt); k.bumpT = Math.max(0, k.bumpT - dt);
    const sl = slope(k.s), cur = curvature(k.s), wasX = k.x;
    if (k.state === 'bail') {
      k.bailT += dt; k.v = Math.max(0, k.v - (k.bailT < 0.9 ? 9 : 16) * dt); k.vx *= Math.exp(-3 * dt); k.h = Math.max(0, k.h + k.vh * dt); k.vh -= G * dt;
      k.s += k.v * dt; k.x = clamp(k.x + k.vx * dt, -this.edge(k.s, -1), this.edge(k.s, 1));
      if (k.bailT > 2.15) { k.state = 'ride'; k.safe = 1.8; k.v = 3; k.h = 0; k.vh = 0; k.x = clamp(k.x, -6.6, 6.6); }
      return;
    }
    const ground = k.state === 'ride'; k.buf = Math.max(0, k.buf - dt);
    if (ground && k.finish) { this.park(k, dt); return; }
    k.steer = damp(k.steer, i.steer, 9, dt);
    if (ground) {
      const want = i.push && !i.slide;
      // Kick-push below cruising speed, tuck above it.
      if (want && k.v < 10.5 && k.pushT < 0) { k.pushT = 0; this.ev.push({ t: 'push', id: k.id }); }
      const tuck = want && k.pushT < 0, ts = this.tune.topSpeed;
      if (k.pushT >= 0) { const p = k.pushT; k.pushT += dt / 0.72; if (p > 0.22 && p < 0.66) k.v += (13.5 - Math.min(k.v, 13)) * 0.95 * dt + 1.6 * dt; if (k.pushT >= 1) k.pushT = -1; }
      const drag = (tuck ? 0.0053 : 0.0092) / (ts * ts), off = Math.abs(k.x) > ROAD_HALF && !hasWalk(k.s);
      k.v += (-G * sl * 1.55 + (tuck ? 2.7 : 0.35) - drag * k.v * k.v - (off ? k.v * 0.55 : 0)) * dt;
      if (i.brake) k.v -= 8.5 * dt;
      const sliding = i.slide && k.v > 6 && Math.abs(k.steer) > 0.15;
      if (sliding) { k.v -= 1.9 * dt; k.slide += dt; k.style += dt * 60 * Math.min(1, Math.abs(cur) * 160); }
      else { if (k.slide > 0.45) { const pts = Math.round(k.slide * 90); k.style += pts; this.ev.push({ t: 'slide', id: k.id, pts, text: 'Slide' }); } k.slide = 0; }
      k.crouch = damp(k.crouch, sliding ? 1 : tuck ? 0.85 : 0.18, 7, dt);
      const lat = k.steer * (2.6 + k.v * (sliding ? 0.42 : 0.27)) * Math.min(1, k.v / 3);
      const drift = cur * k.v * k.v * (sliding ? 0.12 : 0.5); // bends push you to the outside unless you slide
      k.vx = damp(k.vx, lat - drift, sliding ? 6 : 8, dt);
      if ((i.jump || k.buf > 0) && k.load < 0) { k.load = 0; k.buf = 0; k.pushT = -1; }
      if (k.load >= 0) { k.crouch = damp(k.crouch, 1, 26, dt); k.load += dt; if (k.load >= LOAD) this.launch(k, POP); }
    } else {
      k.airT += dt; k.h += k.vh * dt - 0.5 * AIR_G * dt * dt; k.vh -= AIR_G * dt; k.vx = damp(k.vx, k.steer * 5, 2.2, dt);
      const left = (k.vh + Math.sqrt(Math.max(0, k.vh * k.vh + 2 * AIR_G * Math.max(0, k.h)))) / AIR_G; // seconds until the wheels are down
      if (i.jump && left < 0.2) k.buf = 0.24; else if ((i.trick || i.jump) && left > FLIP * 0.6 && k.trick < 0 && !k.trickDone) k.trick = 0;
      if (k.trick >= 0) { k.trick += dt / FLIP; if (k.trick >= 1) { k.trick = -1; k.trickDone = true; } }
    }
    k.v = clamp(k.v, 0, VMAX); k.s += k.v * dt; k.x += k.vx * dt;
    // Edges: curb + sidewalk in town, guard rail over the valley, dirt verge by the hillside.
    const e = this.edge(k.s, Math.sign(k.x));
    if (Math.abs(k.x) > e) {
      k.x = Math.sign(k.x) * e; if (Math.abs(k.vx) > 0.8 && k.bumpT <= 0) { this.ev.push({ t: 'rail', id: k.id }); k.v *= 0.86; k.bumpT = 0.4; }
      k.vx = -k.vx * 0.35;
    }
    const base = this.base(k.s, k.x), was = this.base(k.s, wasX);
    if (base > was && ground && k.bumpT <= 0) { k.v *= 0.9; k.bumpT = 0.4; this.ev.push({ t: 'curb', id: k.id }); }
    if (!ground && k.vh <= 0 && k.h <= base) {
      const hard = -k.vh; k.v -= Math.min(k.v * 0.08, Math.max(0, hard - 4) * 0.25 + Math.abs(k.vx) * 0.08);
      if (k.trick >= 0 && k.trick < 0.8 && k.safe <= 0) { this.bail(k, 'sketchy landing'); return; }
      k.state = 'ride'; k.h = base; k.vh = 0;
      if (k.trickDone || k.trick >= 0) { const pts = 150; k.style += pts; this.ev.push({ t: 'trick', id: k.id, pts, text: 'Kickflip' }); }
      else if (k.airT > 1.15) { k.style += 80; this.ev.push({ t: 'trick', id: k.id, pts: 80, text: 'Big air' }); }
      k.trick = -1; this.ev.push({ t: 'land', id: k.id, k: clamp(hard / 6, 0.3, 1) });
    }
    if (k.state === 'ride') k.h = damp(k.h, base, 22, dt);
    if (!k.finish && k.s >= FINISH) { k.finish = this.time; this.placed++; this.ev.push({ t: 'finish', id: k.id, place: this.placed }); }
  }
  private launch(k: Skater, vh: number) { k.state = 'air'; k.vh = vh; k.airT = 0; k.load = -1; k.buf = 0; k.trick = -1; k.trickDone = false; k.pushT = -1; this.ev.push({ t: 'jump', id: k.id }); }
  /** Over the line: slide to a stop at this rider's own spot, ready to celebrate. */
  private park(k: Skater, dt: number) {
    const n = this.opts.grid?.[k.id] ?? k.id, d = FINISH + PARK_S[n % 4] - k.s, dx = PARK_X[n % 4] - k.x, top = Math.sqrt(22 * Math.max(0, d)), v = d < 0.12 ? 0 : Math.max(Math.min(k.v, top), Math.min(4, top)), sliding = v > 7;
    k.v = v; k.vx = damp(k.vx, clamp(dx * 1.6, -5, 5) * Math.min(1, v / 3), 8, dt); k.s += v * dt; k.x += k.vx * dt; k.h = damp(k.h, this.base(k.s, k.x), 22, dt);
    k.pushT = k.load = -1; k.slide = sliding ? k.slide + dt : 0; k.steer = damp(k.steer, sliding ? Math.sign(dx || 1) : clamp(dx * 0.4, -0.5, 0.5) * Math.min(1, v / 3), 7, dt); k.crouch = damp(k.crouch, sliding ? 0.9 : 0.15, 7, dt);
  }
  edge(s: number, side: number) { return reach(s, side); }
  base(s: number, x: number) { return hasWalk(s) && Math.abs(x) > ROAD_HALF ? CURB : 0; }

  bail(k: Skater, by: string) {
    if (k.state === 'bail' || k.safe > 0) return;
    k.state = 'bail'; k.bailT = 0; k.vh = 2.2; k.pushT = -1; k.trick = -1; k.slide = 0; k.bailDir = k.vx >= 0 ? 1 : -1;
    this.ev.push({ t: 'bail', id: k.id, by });
  }

  private lo(s: number) { let a = 0, b = this.obs.length; while (a < b) { const m = (a + b) >> 1; if (this.obs[m].s < s) a = m + 1; else b = m; } return a; }
  private contact() {
    for (const k of this.sk) {
      if (k.net || k.state === 'bail' || k.finish) continue;
      for (let j = this.lo(k.s - 1.6); j < this.obs.length && this.obs[j].s < k.s + 1.6; j++) {
        const o = this.obs[j], ds = k.s - o.s, dx = k.x - o.x;
        if (Math.abs(dx) > o.hw + 0.22) continue;
        if (o.kind === 'kicker') {
          if (k.state === 'ride' && Math.abs(ds) < o.hl) { k.h = Math.max(k.h, (o.h * (ds + o.hl)) / (2 * o.hl)); if (ds > o.hl - 0.45 && k.v > 3) { this.launch(k, 3.4 + Math.min(k.v, 20) * 0.19); } }
          continue;
        }
        if (Math.abs(ds) > o.hl + 0.32 || k.h > o.h) continue;
        if (o.kind === 'plank') { if (k.state === 'ride' && k.bumpT <= 0) { k.v *= 0.93; k.bumpT = 0.25; k.h += 0.1; this.ev.push({ t: 'plank', id: k.id }); o.hit = this.time; } continue; }
        if (o.kind === 'cone') { if (!o.hit) { o.hit = this.time || 0.001; o.by = { v: k.v, side: dx }; k.v *= 0.985; this.ev.push({ t: 'cone', id: k.id }); } continue; }
        if (o.kind === 'barrier' && k.h > o.h * 0.72) continue; // clipped the top, let it go
        this.bail(k, o.kind); if (o.kind === 'barrier') o.hit = this.time;
      }
      for (let ci = 0; ci < this.cars.length; ci++) {
        const c = this.cars[ci], ds = Math.abs(k.s - c.s), dx = Math.abs(k.x - c.x);
        if (ds < c.hl + 0.4 && dx < c.hw + 0.28 && k.h < c.h) { if (k.safe <= 0) { k.v = c.dir > 0 ? Math.min(k.v, c.v) : 1; k.vx = Math.sign(k.x - c.x || 1) * 4; c.v *= 0.2; this.bail(k, 'traffic'); this.ev.push({ t: 'horn', i: ci }); } }
        else if (!k.ai && !k.finish && ds < c.hl && dx < c.hw + 1.05 && !c.near && k.v > 7) { c.near = true; k.style += 100; this.ev.push({ t: 'near', id: k.id, pts: 100, text: 'Near miss' }); }
        else if (!k.ai && ds > 14) c.near = false;
      }
      for (const o of this.sk) if (o.id > k.id && o.state !== 'bail' && !o.finish && Math.abs(o.s - k.s) < 0.95 && Math.abs(o.h - k.h) < 1) {
        const d = o.x - k.x; if (Math.abs(d) < 0.7) { const p = (0.7 - Math.abs(d)) * 0.5 * Math.sign(d || 1); if (!o.net) { o.x += p; o.vx += p * 3; } k.x -= p; k.vx -= p * 3; }
      }
      if (!k.ai) {
        while (this.coinIdx < this.coins.length && this.coins[this.coinIdx].s < k.s - 2) this.coinIdx++;
        for (let j = this.coinIdx; j < this.coins.length && this.coins[j].s < k.s + 1; j++) { const c = this.coins[j]; if (!c.got && Math.abs(c.s - k.s) < 0.9 && Math.abs(c.x - k.x) < 0.95 && Math.abs(c.h - k.h - 0.8) < 1.15) { c.got = this.time; k.coins++; this.ev.push({ t: 'coin', i: j, id: k.id }); } }
      }
    }
  }

  /**
   * Online traffic is a pure function of the race clock: an endless convoy per direction, so every player meets the same car
   * in the same lane at the same moment without sending any of it.
   */
  private sharedTraffic() {
    const p = this.player, t = this.time;
    for (const dir of [1, -1] as const) {
      const pool = this.cars.filter((c) => c.dir === dir), n = pool.length; if (!n) continue; const D = 600 / n, v = dir > 0 ? 9.6 : 10.6, off = this.phase[dir > 0 ? 0 : 1] * D, first = Math.ceil((p.s - 80 - dir * v * t - off) / D);
      for (let j = 0; j < n; j++) { const i = first + j, c = pool[((i % n) + n) % n], s = i * D + off + dir * v * t, lanes = dir > 0 ? [LANES[2], LANES[3]] : [LANES[1], LANES[0]], side = this.pattern[((i % 32) + 32) % 32], home = lanes[side], other = lanes[1 - side]; let w = 0;
        if (dir < 0 && s + v * t > FINISH + v * LAST_ONCOMING) { c.s = -500 - j * 40; continue; } // the last oncoming car is through the gate before anyone arrives
        for (let q = this.lo(s - 60); q < this.obs.length && this.obs[q].s < s + 60; q++) { const o = this.obs[q]; if ((o.kind !== 'barrier' && o.kind !== 'kicker') || Math.abs(o.x - home) >= o.hw + c.hw) continue; const a = (o.s - s) * dir; w = Math.max(w, a >= 0 ? 1 - smooth(16 + c.hl, 46, a) : 1 - smooth(6 + c.hl, 34, -a)); }
        const x = home + (other - home) * w; c.near = Math.abs(c.s - s) < 60 && c.near; const dx = x - c.x; c.blink = Math.abs(c.s - s) < 5 && Math.abs(dx) > 0.004 ? Math.sign(dx) : 0; c.s = s; c.x = x; c.lane = home; c.v = v; c.brake = false; }
    }
  }
  private traffic(dt: number) {
    const p = this.player;
    for (const c of this.cars) {
      let vt = c.vt;
      // Signal and change lane around closed lanes.
      let tx = c.lane;
      const j0 = c.dir > 0 ? c.s - 6 : c.s - 60;
      for (let j = this.lo(j0); j < this.obs.length && this.obs[j].s < j0 + 66; j++) {
        const o = this.obs[j]; if (o.kind !== 'barrier' && o.kind !== 'kicker') continue;
        if (Math.abs(o.x - tx) < o.hw + c.hw) {
          const alt = c.dir > 0 ? [LANES[2], LANES[3]] : [LANES[0], LANES[1]], other = alt.find((l) => Math.abs(l - c.lane) > 1)!;
          if (Math.abs(o.x - other) >= o.hw + c.hw) tx = other; else tx = o.x > 0 ? o.x - o.hw - c.hw - 0.4 : o.x + o.hw + c.hw + 0.4;
        }
      }
      // Follow distance to other cars and to skaters, in both the current lane and the one being entered.
      let hold = false;
      for (const o of this.cars) if (o !== c && o.dir === c.dir && Math.abs(tx - c.x) > 0.05 && Math.abs(o.x - c.x) >= 1.8 && Math.abs(o.x - tx) < 2.4) {
        const g = (o.s - c.s) * c.dir, room = o.hl + c.hl + 2.5;
        if (Math.abs(g) < room) { hold = true; if (g >= 0) vt = Math.min(vt, o.v * 0.35); } else if (g > 0 && g < room + 14) vt = Math.min(vt, o.v);
        else if (g < 0 && -g < room + 9) hold = true;
      }
      if (hold) { // wait behind the closed lane for a gap
        for (const o of this.obs) if (o.kind === 'barrier' || o.kind === 'kicker') { const g = (o.s - c.s) * c.dir - c.hl; if (g > -1 && g < 24 && Math.abs(o.x - c.x) < o.hw + c.hw) vt = Math.min(vt, c.vt * clamp((g - 3) / 18)); }
      }
      for (const o of this.cars) if (o !== c && o.dir === c.dir && Math.abs(o.x - c.x) < 1.8) { const g = (o.s - c.s) * c.dir - o.hl - c.hl; if (g > 0 && g < 20) vt = Math.min(vt, o.v * clamp((g - 3) / 12)); }
      for (const k of this.sk) if (!k.finish && Math.abs(k.x - c.x) < c.hw + 0.5) { const g = (k.s - c.s) * c.dir - c.hl, lim = c.dir > 0 ? 11 : 7; if (g > 0 && g < lim) vt = Math.min(vt, c.dir > 0 ? Math.min(c.vt, k.v) * clamp(g / 5) : c.vt * 0.45); }
      c.brake = vt < c.v - 0.4; c.v = damp(c.v, vt, vt < c.v ? 4 : 1.1, dt);
      const dx = tx - c.x; c.blink = Math.abs(dx) > 0.25 ? Math.sign(dx) : 0;
      if (!hold) c.x += clamp(dx, -1.7 * dt, 1.7 * dt) * Math.min(1, c.v / 3); c.s += c.v * c.dir * dt;
      // Recycle far behind → far ahead, never inside another car.
      const rel = c.s - p.s;
      if (rel < -70 || rel > 480) {
        let s = p.s + 260 + this.r() * 180;
        if (rel > 480) s = p.s + 200 + this.r() * 100;
        this.deal(c); c.s = s; c.s = this.clear(c);
        if (c.dir < 0 && c.s > FINISH - 10) c.s = -500; // nothing drives through the finish area toward the riders
      }
    }
  }

  /** Rival brain: score a few lateral lines a couple of seconds ahead and take the cheapest. */
  private think(k: Skater, dt: number): SkInput {
    const out: SkInput = { steer: 0, push: true, brake: false, jump: false, slide: false, trick: false };
    k.think -= dt;
    const look = Math.max(12, k.v * 1.9);
    if (k.think <= 0) {
      k.think = 0.16; let best = 1e9;
      for (let x = -6.4; x <= 6.41; x += 0.8) {
        let cost = Math.abs(x - k.x) * 0.55 + Math.abs(x - ([0, 4.2, -0.6, -3.6][k.id] ?? 0)) * 0.16;
        for (let j = this.lo(k.s + 0.5); j < this.obs.length && this.obs[j].s < k.s + look; j++) { const o = this.obs[j]; if (Math.abs(o.x - x) < o.hw + 0.5) cost += o.kind === 'barrier' ? 5 : o.kind === 'plank' ? 1.2 : o.kind === 'kicker' ? -0.6 : 3; }
        for (const c of this.cars) {
          const rel = c.s - k.s, close = k.v - c.v * c.dir; if (rel < -c.hl - 2) continue;
          const tt = (rel - c.hl) / Math.max(close, 0.5);
          if (Math.abs(c.x - x) < c.hw + 0.65 && tt < 2.6) cost += 40 - tt * 9;
          if (rel < c.hl + 3 && Math.sign(x - c.x) !== Math.sign(k.x - c.x)) cost += 60;
        }
        for (const o of this.sk) if (o !== k && Math.abs(o.x - x) < 0.95 && o.s - k.s > -1 && o.s - k.s < 6) cost += 4;
        if (cost < best) { best = cost; k.lane = x; }
      }
    }
    out.steer = clamp((k.lane - k.x) * 0.9 - k.vx * 0.16 + curvature(k.s) * k.v * k.v * 0.09, -1, 1);
    for (let j = this.lo(k.s + 0.3); j < this.obs.length && this.obs[j].s < k.s + Math.max(2.2, k.v * 0.3); j++) { const o = this.obs[j]; if (o.kind === 'barrier' && Math.abs(o.x - k.x) < o.hw + 0.5 && k.state === 'ride') out.jump = k.v < 4 || o.s - k.s < k.v * 0.3; }
    for (const c of this.cars) { const rel = c.s - k.s - c.hl; if (rel > 0 && rel < 7 && Math.abs(c.x - k.x) < c.hw + 0.35 && c.dir > 0 && k.v > c.v) out.brake = true; }
    if (k.state === 'air' && k.vh > 2.4 && k.id === 1 + (Math.floor(k.s / 90) % 3)) out.trick = true;
    // Gentle rubber band keeps the pack racing together.
    const gap = k.s - this.player.s, cap = (17.6 + this.difficulty * 1.8) * this.tune.rivalPace * this.tune.topSpeed * k.skill * (gap > 0 ? clamp(1 - gap / 170, 0.7, 1) : clamp(1 - gap / 240, 1, 1.22));
    if (k.v > cap) { out.push = false; if (k.v > cap + 1.2) out.brake = true; }
    out.slide = Math.abs(curvature(k.s)) > 0.0068 && k.v > 17;
    return out;
  }
  result() {
    const p = this.player, place = this.place(0), t = p.finish || this.time;
    const bonus = [0, 2000, 1200, 700, 300][place] ?? 0, timeB = Math.max(0, Math.round((205 - t) * 25));
    return { place, time: t, coins: p.coins, style: Math.round(p.style), bonus, timeBonus: timeB, score: Math.round(p.coins * this.tune.coinValue + p.style + bonus + timeB) };
  }
}
