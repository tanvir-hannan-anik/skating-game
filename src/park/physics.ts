import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { clamp, damp } from '../core/noise';
import { HX, HZ, type ParkLayout, type Rail } from './layout';

export interface PkInput { steer: number; push: boolean; brake: boolean; jump: boolean; flip: boolean; shuv: boolean; grab: boolean }
export type PkEv = { t: 'pop' | 'push' | 'transfer' } | { t: 'land'; k: number } | { t: 'bail'; by: string } | { t: 'grind'; name: string } | { t: 'trick'; name: string; pts: number } | { t: 'combo'; pts: number; mult: number; names: string[] } | { t: 'lost' } | { t: 'save'; by: string };
type Hit = { point: T.Vector3; n: T.Vector3; d: number };
const G = 9.81, Y = new T.Vector3(0, 1, 0), wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class ParkWorld {
  bvh: MeshBVH; private ray = new T.Ray(); private bars: [T.Vector3, T.Vector3][];
  constructor(public layout: ParkLayout) { this.bvh = new MeshBVH(layout.col.merged().get('c')!); this.bars = layout.rails.filter((r) => r.kind === 'rail').flatMap((r) => r.pts.slice(1).map((b, i): [T.Vector3, T.Vector3] => [r.pts[i], b])); }
  /** Metal rails are thin lines, not part of the ground mesh, so wheels never land on them by accident. This is what stops a rider who
   *  moves sideways into one: the push-back direction if stepping from `at` by (dx, dz) would bring them against a bar at body height. */
  bar(at: T.Vector3, dx: number, dz: number): { n: T.Vector3; top: number } | null {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let k = 1; k <= n; k++) { const x = at.x + (dx * k) / n, z = at.z + (dz * k) / n;
      for (const [a, b] of this.bars) {
        if (x < Math.min(a.x, b.x) - BAR || x > Math.max(a.x, b.x) + BAR || z < Math.min(a.z, b.z) - BAR || z > Math.max(a.z, b.z) + BAR) continue;
        const ex = b.x - a.x, ez = b.z - a.z, t = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)), px = a.x + ex * t, pz = a.z + ez * t, y = a.y + (b.y - a.y) * t; if (y < at.y + 0.14 || y > at.y + 1.55) continue;
        let nx = at.x - px, nz = at.z - pz; const from = Math.hypot(nx, nz); if (Math.hypot(x - px, z - pz) >= BAR || nx * dx + nz * dz >= 0) continue; if (from < 1e-3) { nx = -dx; nz = -dz; } return { n: new T.Vector3(nx, 0, nz).normalize(), top: y };
      } }
    return null;
  }
  cast(o: T.Vector3, d: T.Vector3, far: number): Hit | null {
    this.ray.origin.copy(o); this.ray.direction.copy(d);
    const h = this.bvh.raycastFirst(this.ray, T.DoubleSide, 0, far);
    if (!h) return null;
    const n = h.face!.normal.clone(); if (n.dot(d) > 0) n.negate();
    return { point: h.point.clone(), n, d: h.distance };
  }
}

/** half the width a rail takes away from a rider */ const BAR = 0.17;
/** Rolls on any surface by following its normal, flies ballistically, locks to rails. */
export class ParkSkater {
  pos = new T.Vector3(); up = new T.Vector3(0, 1, 0); fwd = new T.Vector3(0, 0, -1); vel = new T.Vector3();
  v = 0; mode: 'ground' | 'air' | 'grind' | 'bail' = 'ground';
  fakie = false; charge = 0; airT = 0; spin = 0; vert = 0; vertT = 1; pushT = -1; steer = 0; bailT = 0; crouch = 0;
  flipT = -1; shuvT = -1; grabT = 0; grind?: Rail; grindD = 0; grindV = 0; private cool = 0; private flips = 0; private shuvs = 0; private grabbed = false; landT = 9; manualBase = 0;
  combo: string[] = []; comboPts = 0; comboT = 0; score = 0; best = 0; ev: PkEv[] = []; safe = new T.Vector3(); private safeF = new T.Vector3(0, 0, -1); grindYaw = 0; /** 1 right after a stumble, fading to 0 as the rider finds their balance */ wob = 0;
  constructor(public w: ParkWorld, x: number, z: number, yaw = 0) { this.spawn(x, z, yaw); }
  spawn(x: number, z: number, yaw: number) {
    const h = this.w.cast(new T.Vector3(x, 8, z), new T.Vector3(0, -1, 0), 20);
    this.pos.set(x, h?.point.y ?? 0, z); this.up.copy(Y); this.fwd.set(Math.sin(yaw), 0, -Math.cos(yaw)); this.vel.set(0, 0, 0); this.v = 0; this.mode = 'ground'; this.safe.copy(this.pos); this.safeF.copy(this.fwd); this.fakie = false; this.reset();
  }
  private reset() { this.spin = 0; this.vert = 0; this.flipT = this.shuvT = -1; this.grabT = 0; this.flips = this.shuvs = 0; this.grabbed = false; this.charge = 0; this.pushT = -1; }
  get speed() { return this.mode === 'air' || this.mode === 'bail' ? this.vel.length() : this.mode === 'grind' ? Math.abs(this.grindV) : this.v; }

  step(dt: number, i: PkInput) {
    this.ev.length = 0; this.wob = Math.max(0, this.wob - dt / 0.9); this.cool = Math.max(0, this.cool - dt); this.landT += dt;
    this.steer = damp(this.steer, i.steer, 10, dt);
    if (this.mode === 'ground') this.ground(dt, i); else if (this.mode === 'air') this.air(dt, i); else if (this.mode === 'grind') this.doGrind(dt, i); else this.bailing(dt);
    if (this.mode === 'ground') { this.comboT -= dt; if (this.comboPts && this.comboT <= 0) this.bank(); }
    for (const [k, lim] of [['x', HX - 0.22], ['z', HZ - 0.22]] as const) if (Math.abs(this.pos[k]) > lim) { const sg = Math.sign(this.pos[k]); this.pos[k] = sg * lim; if (this.vel[k] * sg > 0) this.vel[k] *= -0.3; if (this.mode === 'ground' && this.fwd[k] * sg > 0) { this.fwd[k] *= -0.4; this.fwd.normalize(); this.v *= 0.6; } }
    if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z) || this.pos.y < -4 || Math.abs(this.pos.x) > HX + 1 || Math.abs(this.pos.z) > HZ + 1) this.respawn();
  }
  respawn() { const p = this.safe.clone(); this.pos.copy(p); this.fwd.copy(this.safeF); this.up.copy(Y); this.vel.set(0, 0, 0); this.v = 0; this.mode = 'ground'; this.reset(); }

  private ground(dt: number, i: PkInput) {
    const flat = this.up.y > 0.93;
    this.fwd.applyAxisAngle(this.up, -this.steer * (3 - Math.min(this.v, 12) * 0.11) * dt * (this.v < 0.3 ? 0.8 : 1));
    // gravity along the board, plus a gentle pull of the nose downhill
    const slopeG = -G * this.fwd.y; this.v += slopeG * dt;
    if (!flat) { const side = new T.Vector3().crossVectors(this.up, this.fwd), pull = -side.y * G; this.fwd.addScaledVector(side, (pull * dt * 0.35) / (this.v + 1.5)); }
    this.v -= Math.sign(this.v) * (0.22 + 0.0055 * this.v * this.v) * dt;
    if (i.push && !i.brake) {
      if (flat && this.v < 8.4 && this.pushT < 0 && !this.charge) { this.pushT = 0; this.ev.push({ t: 'push' }); }
      if (!flat && this.v > 1) this.v += 2.1 * dt; // pumping the transition
    }
    if (this.pushT >= 0) { const p = this.pushT; this.pushT += dt / 0.7; if (p > 0.22 && p < 0.64 && flat) this.v += (9.6 - this.v) * 1.15 * dt + dt; if (this.pushT >= 1) this.pushT = -1; }
    if (i.brake) this.v = this.v > 0 ? Math.max(0, this.v - 9 * dt) : Math.min(0, this.v + 9 * dt);
    this.v = clamp(this.v, -14, 14);
    if (this.v < -0.02) { this.fwd.negate(); this.v = -this.v; this.fakie = !this.fakie; }
    if (i.jump) this.charge = Math.min(1, this.charge + dt / 0.45);
    this.crouch = damp(this.crouch, i.jump ? 0.6 + 0.4 * this.charge : !flat ? 0.45 : i.push && this.pushT < 0 ? 0.4 : 0.12, 10, dt);
    if (!i.jump && this.charge > 0) {
      const p = 3.35 + 1.55 * this.charge; this.vel.copy(this.fwd).multiplyScalar(this.v).addScaledVector(this.up, p * (flat ? 1 : 0.55)); if (flat) this.vel.y = Math.max(this.vel.y, p); else this.vel.y += p * 0.35;
      this.pos.addScaledVector(this.up, 0.04); this.ev.push({ t: 'pop' }); this.takeoff(i); return;
    }
    let left = this.v * dt; const o = new T.Vector3(), d = new T.Vector3();
    do {
      const h = Math.min(left, 0.08);
      this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
      const wall = this.w.cast(o.copy(this.pos).addScaledVector(this.up, 0.36), this.fwd, h + 0.3);
      if (wall && wall.n.dot(this.up) < 0.35 && wall.n.dot(this.fwd) < -0.25) {
        const into = -wall.n.dot(this.fwd) * this.v; if (into > 12.5) { this.vel.copy(wall.n).multiplyScalar(2); this.bail('wall'); return; }
        if (into > 4.5) this.stumble('wall', 0.75);
        this.fwd.addScaledVector(wall.n, -1.25 * wall.n.dot(this.fwd)); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)); if (this.fwd.lengthSq() < 0.02) this.fwd.copy(wall.n); this.fwd.normalize(); this.v *= into > 1.5 ? 0.35 : 0.8; return;
      }
      const bar = this.w.bar(this.pos, this.fwd.x * h, this.fwd.z * h);
      if (bar) { // glance off along the rail, or bounce back when hit head-on
        const into = -bar.n.dot(this.fwd) * this.v; if (into > 3) this.stumble('rail', 0.75);
        this.fwd.addScaledVector(bar.n, -1.25 * bar.n.dot(this.fwd)); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)); if (this.fwd.lengthSq() < 0.02) this.fwd.copy(bar.n); this.fwd.normalize(); this.v *= into > 1.5 ? 0.45 : 0.85; return;
      }
      const g = this.w.cast(o.copy(this.pos).addScaledVector(this.fwd, h).addScaledVector(this.up, 0.6), d.copy(this.up).negate(), 0.6 + 0.16);
      if (!g) { this.vel.copy(this.fwd).multiplyScalar(this.v); this.pos.addScaledVector(this.fwd, h); this.takeoff(i, true); return; }
      const rise = 0.6 - g.d, away = this.fwd.dot(g.n);
      if (rise > 0.1 && g.n.dot(this.up) > 0.8) { // tripped on a step
        if (rise < 0.3 && this.v > 1.2) { this.pos.copy(g.point); this.up.copy(g.n); this.stumble('hung up', 0.72); return; } // low enough to bump up onto
        if (this.v > 12.5) { this.vel.copy(this.fwd).multiplyScalar(this.v * 0.6); this.bail('hung up'); return; }
        this.stumble('hung up', 0.3); this.fwd.negate(); this.fakie = !this.fakie; return;
      }
      if ((away > 0.14 && this.v > 3.4) || rise < -0.09) { this.vel.copy(this.fwd).multiplyScalar(this.v); this.pos.addScaledVector(this.fwd, h); this.takeoff(i, true); return; }
      this.pos.copy(g.point); this.up.copy(g.n);
      left -= h;
    } while (left > 1e-5);
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
    if (this.up.y > 0.985 && this.v < 9 && Math.abs(this.pos.x) < HX - 1.2 && Math.abs(this.pos.z) < HZ - 1.2) { this.safe.copy(this.pos); this.safeF.copy(this.fwd); }
  }
  private takeoff(i: PkInput, rolled = false) {
    this.mode = 'air'; this.airT = 0; this.spin = 0; this.vert = 0; this.pushT = -1; this.charge = 0; this.flipT = this.shuvT = -1; this.flips = this.shuvs = 0; this.grabbed = false; this.grabT = 0;
    if (this.up.y < 0.5 && this.vel.y > 0.5) {
      const side = new T.Vector3(this.up.x, 0, this.up.z).normalize(), k = this.vel.dot(side); this.vel.addScaledVector(side, -k);
      if (i.push && this.vel.y < 3.1) { this.vel.addScaledVector(side, -2.1); this.vel.y = Math.max(this.vel.y, 1.9); this.ev.push({ t: 'transfer' }); } // step up onto the deck
      else { this.vel.addScaledVector(side, 0.42); this.vert = 1; this.vertT = Math.max(0.35, (2 * this.vel.y) / G + 0.12); this.pos.addScaledVector(side, 0.03); }
    } else if (rolled && this.vel.y > 0 && this.vel.y < 1) this.vel.y += 0.2;
  }
  private air(dt: number, i: PkInput) {
    this.airT += dt; this.vel.y -= G * dt; this.crouch = damp(this.crouch, i.grab ? 1 : 0.7, 9, dt);
    // Seconds until the wheels are down. A rider spots the landing: late in the air they square up to it and hurry a flip round.
    const under = this.w.cast(this.pos.clone().setY(this.pos.y + 0.2), new T.Vector3(0, -1, 0), 9), h = Math.max(0, (under?.d ?? 9) - 0.2), left = (this.vel.y + Math.sqrt(Math.max(0, this.vel.y * this.vel.y + 2 * G * h))) / G;
    const near = Math.round(this.spin / Math.PI) * Math.PI, settle = left < 0.4 ? 13 : Math.abs(i.steer) < 0.2 ? 4 : 0;
    this.spin -= this.steer * (this.vert ? 6 : 5.4) * clamp((this.airT - 0.05) / 0.2) * (left < 0.4 ? 0.15 : 1) * dt; if (settle) this.spin = damp(this.spin, near, settle, dt);
    const hurry = (t: number, full: number) => Math.min(2.2, Math.max(1, ((1 - t) * full) / Math.max(left, 0.04)));
    if (i.flip && this.flipT < 0 && this.shuvT < 0) this.flipT = 0; if (i.shuv && this.shuvT < 0 && this.flipT < 0) this.shuvT = 0;
    if (this.flipT >= 0) { this.flipT += (dt / 0.46) * hurry(this.flipT, 0.46); if (this.flipT >= 1) { this.flipT = -1; this.flips++; } }
    if (this.shuvT >= 0) { this.shuvT += (dt / 0.42) * hurry(this.shuvT, 0.42); if (this.shuvT >= 1) { this.shuvT = -1; this.shuvs++; } }
    if (i.grab && this.airT > 0.12) { this.grabT += dt; if (this.grabT > 0.2) this.grabbed = true; }
    if (!this.vert) { this.up.lerp(Y, 1 - Math.exp(-3.5 * dt)).normalize(); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize(); }
    if (this.tryGrind()) return;
    const step = new T.Vector3().copy(this.vel).multiplyScalar(dt), len = step.length(), dir = step.clone().divideScalar(len || 1), o = this.pos.clone().addScaledVector(this.up, 0.1);
    const s = this.w.cast(o, dir, len + 0.1);
    if (s && s.n.dot(this.vel) < 0) {
      if (s.n.y > 0.3 || (this.vert && s.n.y > 0.02 && this.vel.y < 0)) { this.pos.copy(s.point); this.land(s.n, i); return; }
      const into = -s.n.dot(this.vel); if (into > 12) { this.vel.addScaledVector(s.n, 1.3 * into); this.bail('wall'); return; } if (into > 5.5) this.stumble('wall', 1);
      this.vel.addScaledVector(s.n, 1.2 * into); this.vert = 0; step.copy(this.vel).multiplyScalar(dt);
    }
    const bar = this.w.bar(this.pos, step.x, step.z);
    if (bar) { // feet nearly over it: the board clips the top and carries on; lower down the rail wins
      if (bar.top - this.pos.y < 0.24 && this.vel.y > -2.5) { this.pos.y = bar.top + 0.02; this.vel.y = Math.max(this.vel.y, 0.6); }
      else { const hit = -this.vel.dot(bar.n); if (hit > 3) this.stumble('rail', 1); this.vel.addScaledVector(bar.n, 1.25 * hit); step.copy(this.vel).multiplyScalar(dt); }
    }
    this.pos.add(step);
    if (this.vel.y < 0.4) { const g = this.w.cast(o.copy(this.pos).setY(this.pos.y + 0.3), new T.Vector3(0, -1, 0), 0.3); if (g && g.n.y > 0.3) { this.pos.copy(g.point); this.land(g.n, i); } }
  }
  private land(n: T.Vector3, _i: PkInput) {
    const impact = -this.vel.dot(n), half = Math.round(this.spin / Math.PI), off = Math.abs(this.spin - half * Math.PI);
    const wasAir = this.airT, sp = this.vel.length();
    // Only a truly hopeless landing ends in a fall: the board upside down, or a drop no knees could take. Anything else is a stumble.
    if (impact > 16) { this.bail('too high'); return; }
    if (this.flipT > 0.22 && this.flipT < 0.68) { this.bail('missed the catch'); return; }
    const rough = impact > 11.5 ? 'too high' : sp > 2.2 && wasAir > 0.3 && off > 1 ? 'over-rotated' : this.flipT >= 0 && this.flipT < 0.78 || this.shuvT >= 0 && this.shuvT < 0.72 ? 'missed the catch' : '';
    if (this.flipT >= 0.68) this.flips++; if (this.shuvT >= 0.6) this.shuvs++;
    this.vel.addScaledVector(n, impact); this.up.copy(n);
    const v = this.vel.length(); if (v > 0.6) this.fwd.copy(this.vel).normalize(); else this.fwd.addScaledVector(n, -this.fwd.dot(n)).normalize();
    this.v = v; this.mode = 'ground'; if (Math.abs(half) % 2) this.fakie = !this.fakie; if (this.vert) this.fakie = this.fakie; // the 180 back in is part of the air itself
    if (rough) this.stumble(rough, 0.7);
    this.landT = 0; this.ev.push({ t: 'land', k: clamp(impact / 7, 0.2, 1) });
    const rot = Math.abs(half) * 180 + (this.vert ? 180 : 0), names: string[] = []; let pts = 0;
    if (Math.abs(half)) { names.push(`${rot}`); pts += Math.abs(half) * 180; }
    if (this.flips) { names.push(this.flips > 1 ? `${this.flips}x Kickflip` : 'Kickflip'); pts += 220 * this.flips; }
    if (this.shuvs) { names.push('Pop Shuvit'); pts += 180 * this.shuvs; }
    if (this.grabbed) { names.push(this.vert ? 'Method' : 'Indy'); pts += 160 + Math.round(this.grabT * 260); }
    if (!names.length && wasAir > 0.55) { names.push(this.vert ? 'Vert air' : wasAir > 0.95 ? 'Huge ollie' : 'Ollie'); pts += Math.round(60 + wasAir * 90); }
    else if (names.length && this.vert) pts = Math.round(pts * 1.35);
    if (names.length) this.add(names.join(' '), rough ? Math.round(pts * 0.5) : pts);
    this.vert = 0; this.reset();
  }
  /** Another skater bumped into this one: roll off in direction `n` at speed `v`. */
  shove(n: T.Vector3, v: number) { if (this.mode !== 'ground') return; this.fwd.copy(n).addScaledVector(this.up, -n.dot(this.up)).normalize(); this.v = v; this.stumble('skater', 1); }
  /** Knocked off balance but still on the board: loses speed, waves the arms about, rides on. */
  private stumble(by: string, keep: number) { this.v *= keep; if (this.wob < 0.35) this.ev.push({ t: 'save', by }); this.wob = 1; this.pushT = -1; }
  private add(name: string, pts: number) { const rep = this.combo.filter((c) => c === name).length, p = Math.round(pts / (1 + rep * 0.7)); this.combo.push(name); this.comboPts += p; this.comboT = 1.7; this.ev.push({ t: 'trick', name, pts: p }); }
  bank() { if (!this.comboPts) return; const mult = Math.min(this.combo.length, 12), pts = this.comboPts * mult; this.score += pts; this.best = Math.max(this.best, pts); this.ev.push({ t: 'combo', pts, mult, names: this.combo.slice() }); this.combo = []; this.comboPts = 0; }

  private tryGrind(): boolean {
    if (this.cool > 0 || this.airT < 0.06 || this.vel.y > 1.6) return false;
    for (const r of this.w.layout.rails) {
      if (r.kind === 'coping' && (this.vert ? this.vel.y > -0.2 : false)) continue;
      for (let k = 1; k < r.pts.length; k++) {
        const a = r.pts[k - 1], b = r.pts[k], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dz * dz, t = ((this.pos.x - a.x) * dx + (this.pos.z - a.z) * dz) / L2;
        if (t < -0.02 || t > 1.02) continue;
        const px = a.x + dx * t, py = a.y + dy * t, pz = a.z + dz * t, reach = r.kind === 'rail' ? 0.48 : 0.3;
        if (Math.hypot(px - this.pos.x, pz - this.pos.z) > reach || this.pos.y - py > 0.2 || this.pos.y - py < -0.34) continue;
        const L = Math.sqrt(L2), hv = (this.vel.x * dx + this.vel.z * dz) / L, hs = Math.hypot(this.vel.x, this.vel.z);
        if (Math.abs(hv) < 1.3 || Math.abs(hv) < hs * 0.5) continue;
        if ((this.flipT >= 0 && this.flipT < 0.7) || (this.shuvT >= 0 && this.shuvT < 0.7)) return false;
        const half = Math.round(this.spin / Math.PI); const pre = [this.flips ? 'Kickflip' : '', this.shuvs ? 'Shuvit' : ''].filter(Boolean).join(' ');
        this.grindYaw = clamp(wrapPi(this.spin - half * Math.PI), -1.2, 1.2) * 0.6; this.mode = 'grind'; this.grind = r; this.grindD = clamp(r.len[k - 1] + (r.len[k] - r.len[k - 1]) * clamp(t), 0.01, r.total - 0.01); this.grindV = Math.sign(hv) * Math.max(hs * 0.97, 2.4);
        if (Math.abs(half) % 2) this.fakie = !this.fakie;
        const board = Math.abs(this.grindYaw) > 0.32; this.reset(); this.ev.push({ t: 'grind', name: r.name }); this.add(`${pre ? pre + ' to ' : ''}${board ? 'Smith on ' : '50-50 '}${r.name}`, 140 + (pre ? 200 : 0));
        return true;
      }
    }
    return false;
  }
  private doGrind(dt: number, i: PkInput) {
    const r = this.grind!; let { p, dir } = this.w.layout.at(r, this.grindD);
    this.grindV += -G * dir.y * dt; this.grindV -= Math.sign(this.grindV) * 0.55 * dt; this.grindD += this.grindV * dt; this.comboPts += Math.round(210 * dt); this.comboT = 1.7;
    if (i.jump) this.charge = Math.min(1, this.charge + dt / 0.35);
    this.crouch = damp(this.crouch, 0.5 + this.charge * 0.4, 9, dt); this.up.lerp(Y, 1 - Math.exp(-10 * dt)).normalize();
    const loop = r.name === 'Pool coping'; if (loop) this.grindD = (this.grindD + r.total) % r.total;
    const end = this.grindD <= 0 || this.grindD >= r.total, pop = !i.jump && this.charge > 0;
    ({ p, dir } = this.w.layout.at(r, clamp(this.grindD, 0, r.total))); this.pos.copy(p); const s = Math.sign(this.grindV) || 1;
    this.fwd.copy(dir).multiplyScalar(s); this.v = Math.abs(this.grindV);
    if (end || pop || this.v < 0.7) {
      this.vel.copy(dir).multiplyScalar(this.grindV); const right = new T.Vector3().crossVectors(this.fwd, Y).normalize();
      // step clear of the obstacle toward the side being steered (or the park side of a coping)
      this.vel.addScaledVector(right, this.steer * 1.8); this.vel.y = pop ? 3.4 + this.charge : Math.max(this.vel.y, 0.7); this.pos.y += 0.05; this.cool = 0.32; this.mode = 'air'; this.airT = 0.05; this.up.copy(Y); this.reset(); this.grind = undefined; if (pop) this.ev.push({ t: 'pop' });
    }
  }
  bail(by: string) { if (this.mode === 'bail') return; this.mode = 'bail'; this.bailT = 0; this.grind = undefined; if (this.vel.lengthSq() < 0.1) this.vel.copy(this.fwd).multiplyScalar(2); this.vel.y = Math.max(this.vel.y, 1.2); this.ev.push({ t: 'bail', by }); if (this.comboPts) this.ev.push({ t: 'lost' }); this.combo = []; this.comboPts = 0; this.reset(); }
  private bailing(dt: number) {
    this.bailT += dt; this.vel.y -= G * dt;
    const d = this.vel.length() * dt, dir = this.vel.clone().normalize(), h = this.w.cast(this.pos.clone().addScaledVector(Y, 0.2), dir, d + 0.15);
    if (h) { const k = this.vel.dot(h.n); if (k < 0) this.vel.addScaledVector(h.n, -1.15 * k); }
    const bar = this.w.bar(this.pos, this.vel.x * dt, this.vel.z * dt); if (bar) this.vel.addScaledVector(bar.n, -1.2 * this.vel.dot(bar.n));
    this.pos.addScaledVector(this.vel, dt);
    const g = this.w.cast(this.pos.clone().setY(this.pos.y + 0.6), new T.Vector3(0, -1, 0), 0.62);
    if (g) { this.pos.copy(g.point); if (this.vel.y < 0) this.vel.y = 0; const f = Math.exp(-(g.n.y > 0.8 ? 2.6 : 0.6) * dt); this.vel.x = this.vel.x * f + g.n.x * 5 * dt; this.vel.z = this.vel.z * f + g.n.z * 5 * dt; }
    this.up.lerp(Y, 1 - Math.exp(-5 * dt)).normalize(); this.fwd.setY(0); if (this.fwd.lengthSq() < 0.01) this.fwd.set(0, 0, -1); this.fwd.normalize();
    if (this.bailT > 1.7) { const flat = g && g.n.y > 0.97; if (!flat) { this.respawn(); return; } this.mode = 'ground'; this.v = 0; this.up.copy(Y); this.reset(); }
  }
}
