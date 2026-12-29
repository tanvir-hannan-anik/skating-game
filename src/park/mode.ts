import * as T from 'three';
import { U, WET, setFogSun, type Assets } from '../core/assets';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { Ripples } from '../core/ripples';
import { Mirror } from '../core/mirror';
import { PARK, atNight, type Look, type Season } from '../core/weather';
import type { Sound } from '../core/audio';
import type { Input } from '../core/input';
import type { Mode } from '../core/mode';
import type { Quality } from '../core/quality';
import { clamp, damp, smooth } from '../core/noise';
import { Burst, FallingLeaves, Rain } from '../core/particles';
import { makeSky } from '../core/sky';
import { disposeScene } from '../race/mode';
import { DANCES, moveFor } from '../skater/dance';
import { SkaterRig, restPose, type CharId, type Pose } from '../skater/rig';
import { wear, type Outfit } from '../skater/wardrobe';
import { leafTex } from '../world/trees';
import { ParkLayout } from './layout';
import { siteOf, type Site, type SiteId } from './sites';
import { ParkSkater, ParkWorld, type PkEv, type PkInput } from './physics';
import { buildPark, crowdTime } from './scenery';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Y = V(0, 1, 0);
const NO: PkInput = { steer: 0, push: false, brake: false, jump: false, flip: false, shuv: false, grab: false };
export type ParkOut = PkEv | { t: 'count'; n: number } | { t: 'done' };
interface Npc { k: ParkSkater; rig: SkaterRig; pose: Pose; q: T.Quaternion; aim: number; t: number; hold: number }

export class ParkMode implements Mode {
  scene = new T.Scene(); camera = new T.PerspectiveCamera(62, 1, 0.25, 2500); blur = 0; hurt = 0; look!: Look; season!: Season; sun!: T.Vector3; shafts = 0; glow: [number, number, number] = [1, 1, 1]; grade!: Look['grade']; private mirror?: Mirror; private rain?: Rain; private wetU = { value: 0 };
  world: ParkWorld; player: ParkSkater; readonly site: Site; phase: 'attract' | 'play' | 'done' = 'attract'; time = 120; onEvent?: (e: ParkOut) => void;
  private rig!: SkaterRig; private pose = restPose(); private q4 = new T.Quaternion(); private npc: Npc[] = []; private env!: { update(c: T.Vector3): void }; light = new SunLight(0xffffff, 4); private rip?: Ripples; focus: T.Vector3 | null = null; private fx!: Burst; private leaves!: FallingLeaves; private sky?: { dispose(): void };
  private yaw: number; private cp = V(); private aim = V(); private shake = 0; private fov = 62; private wasV = 0; private lag = V(); private endT = 0; private side = 0; private move = -1;
  private constructor(private qual: Quality, private snd: Sound, public timed: boolean, private secs: number, site: SiteId) { this.site = siteOf(site); this.world = new ParkWorld(new ParkLayout(this.site.id)); this.player = new ParkSkater(this.world, ...this.site.spawn); this.yaw = this.site.spawn[2]; }
  static async load(r: T.WebGLRenderer, a: Assets, q: Quality, snd: Sound, fit: Outfit, timed: boolean, secs: number, season: Season, site: SiteId, tick: (t: string) => Promise<void>) {
    const m = new ParkMode(q, snd, timed, secs, site), s = m.scene, l = (m.look = m.site.night ? atNight(PARK[season]) : PARK[season]); m.season = season; m.sun = l.sun; m.grade = l.grade; m.shafts = l.shafts * 0.7; m.glow = l.glow; setFogSun(l.sun, l.rain ? [1, 1, 1] : [1.3, 1.1, 0.9], [l.mist * 0.12, 0, 0.08]); U.sunDir.value.copy(l.sun); U.sunColor.value.setRGB(...l.glow); U.wind.value = l.rain ? 1.5 : 1; s.fog = new T.FogExp2(new T.Color(...l.fog), l.fogD);
    await tick(l.rain ? 'Gathering the clouds' : 'Setting the sun'); const map = a.tex(`sky/${l.sky}.webp`, true); await a.ready(map); m.sky = makeSky(r, s, a, l, map); const hemi = new T.HemisphereLight(l.hemi[0], l.pine ? 0x8a8378 : l.hemi[1], l.hemi[2]); hemi.layers.enable(1); s.add(hemi);
    m.wetU.value = l.wet * 0.9; WET.uWet.value = l.wet; WET.uPud.value = l.puddles; WET.uRain.value = l.rain; WET.uRefOn.value = 0; WET.uWetN.value.set(0, 1, 0); if (q.mirror && l.puddles) { m.mirror = new Mirror(q.mirror, q.mirrorMsaa, q.thin); m.mirror.slot = WET.tRef; m.mirror.idle = map; WET.tRef.value = m.mirror.rt.texture; WET.uRefM.value = m.mirror.matrix; } else WET.tRef.value = map; if (l.puddles) m.rip = new Ripples(q.ripples, 18, l.rain); U.cloud.value = l.cloud * 0.8;
    const k = m.light; k.color.set(l.key); k.intensity = l.keyI; k.layers.enable(1); k.castShadow = true; k.shadow.mapSize.setScalar(q.shadow); k.position.copy(l.sun); k.shadow.camera.near = 0.5; k.shadow.camera.far = Math.min(q.shadowDist, 130); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.05; k.shadow.radius = l.soft; s.add(k);
    await tick('Pouring concrete'); m.env = buildPark(s, a, q, m.world.layout, l); m.fx = new Burst(q.tier === 'lite' ? 160 : 320, new T.Color(1, 0.82, 0.68)); s.add(m.fx.mesh); m.leaves = new FallingLeaves(Math.round(q.leaves * 0.3 * Math.min(1, l.falling + 0.1)), l.leaves, leafTex(), new T.Color(...l.ambLeaf)); s.add(m.leaves.mesh); if (l.rain) { m.rain = new Rain(q.rain); s.add(m.rain.mesh); }
    await tick('Waxing the ledges'); const others = (['mika', 'toma', 'rin', 'kai'] as CharId[]).filter((c) => c !== fit.rider).slice(0, q.tier === 'lite' ? 1 : 2), rigs = await Promise.all([fit, ...others.map((o) => wear(o))].map((c) => SkaterRig.load(a, c, m.wetU))); m.rig = rigs[0]; rigs.forEach((g) => { g.layer(1); s.add(g.root); });
    [[...m.site.roam[5], 0.5], [...m.site.roam[1], 1.4]].slice(0, others.length).forEach(([x, z, y], i) => m.npc.push({ k: new ParkSkater(m.world, x, z, y), rig: rigs[i + 1], pose: restPose(), q: new T.Quaternion(), aim: i * 5, t: 0, hold: 0 })); m.sync(1); m.cam(1, true); return m;
  }
  start() { this.player.spawn(...this.site.spawn); this.player.score = this.player.best = 0; this.player.combo = []; this.player.comboPts = 0; this.time = this.secs; this.phase = 'play'; this.yaw = this.site.spawn[2]; this.cam(1, true); }
  /** Skaters do not pass through each other: the slower one is nudged aside, the player only loses a little speed. */
  private crowd() {
    const all = this.phase === 'attract' ? this.npc.map((n) => n.k) : [this.player, ...this.npc.map((n) => n.k)];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j], d = V(b.pos.x - a.pos.x, 0, b.pos.z - a.pos.z), L = d.length(); if (L > 0.72 || Math.abs(a.pos.y - b.pos.y) > 1.3 || a.mode === 'bail' || b.mode === 'bail') continue; if (L < 1e-3) d.set(1, 0, 0); d.normalize(); if (a.fwd.dot(d) * a.v - b.fwd.dot(d) * b.v < 0.2) continue; const push = Math.max(2.2, a.speed * 0.7); b.shove(d, push); if (a === this.player) a.v *= 0.85; else a.shove(d.clone().negate(), 2); }
  }
  private brain(n: Npc, dt: number): PkInput {
    const k = n.k, roam = this.site.roam, [tx, tz] = roam[n.aim % roam.length], d = V(tx - k.pos.x, 0, tz - k.pos.z); n.t += dt; if (d.length() < 3.5 || n.t > 9) { n.aim = Math.floor(Math.random() * roam.length); n.t = 0; } d.normalize(); const f = V(k.fwd.x, 0, k.fwd.z).normalize(), cr = f.z * d.x - f.x * d.z, dot = f.dot(d); n.hold -= dt; if (k.mode === 'ground' && n.hold < -2.4 && k.v > 4 && Math.random() < dt * 0.7) n.hold = 0.3;
    return { ...NO, steer: k.mode === 'ground' ? clamp(-(dot < 0 ? Math.sign(cr || 1) : cr) * 1.3, -1, 1) : 0, push: k.v < 6.5, jump: n.hold > 0, flip: k.mode === 'air' && k.airT < 0.1 && k.vel.y > 3.6 && Math.random() < 0.1 };
  }
  update(dt: number, input: Input) {
    const n = input.now, p = this.player, on = this.phase === 'play', base: PkInput = on ? { steer: n.steer, push: n.push, brake: n.brake, jump: n.jump, flip: input.pressed.has('flip'), shuv: input.pressed.has('shuv'), grab: n.grab } : this.phase === 'done' ? { ...NO, brake: p.up.y > 0.97 } : NO; if (this.phase === 'done') { this.endT += dt; if (this.endT > 1 && (['jump', 'flip', 'shuv', 'grab'].some((k) => input.pressed.has(k)))) this.nextMove(); }
    const sub = Math.max(1, Math.ceil(dt / 0.0168)); for (let i = 0; i < sub; i++) { const h = dt / sub; if (this.phase !== 'attract') { p.step(h, i ? { ...base, flip: false, shuv: false } : base); this.events(p, true); } for (const c of this.npc) { c.k.step(h, this.brain(c, h)); this.events(c.k, false); } this.crowd(); }
    if (on && this.timed && dt > 0) { const was = this.time; this.time = Math.max(0, this.time - dt); if (this.time < 10 && Math.ceil(was) !== Math.ceil(this.time)) { this.snd.beep(false); this.onEvent?.({ t: 'count', n: Math.ceil(this.time) }); } if (this.time <= 0 && p.mode === 'ground') { p.bank(); this.events(p, true); this.phase = 'done'; this.endT = 0; this.move = -1; this.snd.good(); this.onEvent?.({ t: 'done' }); } }
    this.sync(dt); this.cam(dt); this.snd.layers(on ? p.speed : 0, p.mode === 'ground', p.mode === 'grind', false, this.look.rain, 0);
  }
  /** Next celebration move. */
  /** 1 leaves space beside the dancer for the results, 0 puts them in the middle for a photo */ room = 1;
  nextMove() { if (this.phase !== 'done') return; this.move = ((this.move < 0 ? moveFor(1, 1, this.endT * 2) : this.move) + 1) % DANCES; this.snd.knock(); }
  private events(k: ParkSkater, me: boolean) {
    const s = this.snd, at = k.pos.clone(), dv = k.mode === 'ground' ? k.fwd.clone().multiplyScalar(k.v * 0.5) : k.vel.clone().multiplyScalar(0.4);
    for (const e of k.ev) {
      if (me) { if (e.t === 'pop') s.pop(); if (e.t === 'push') s.push(); if (e.t === 'land') { s.land(e.k); this.shake = Math.max(this.shake, e.k * 0.5); } if (e.t === 'bail') { s.crash(); this.shake = 1; this.hurt = 1; } if (e.t === 'save') { s.knock(); this.shake = Math.max(this.shake, 0.4); } if (e.t === 'combo') s.good(); if (e.t === 'transfer') s.knock(); this.onEvent?.(e); }
      if (e.t === 'land') this.fx.emit('dust', 10, at, { vel: dv, spread: 2.2, up: 0.5, size: [0.12, 0.8], life: 0.6, color: [0xd8cbb8], alpha: 0.24 }); if (e.t === 'bail') this.fx.emit('dust', 22, at, { vel: dv, spread: 3, up: 1.3, size: [0.2, 1.3], life: 0.9, color: [0xd8cbb8], alpha: 0.32, jitter: 0.5 });
    }
    k.ev.length = 0;
  }
  private poseOf(k: ParkSkater, rig: SkaterRig, po: Pose, q: T.Quaternion, dt: number) {
    const f = k.fwd.clone().addScaledVector(k.up, -k.fwd.dot(k.up)); if (f.lengthSq() < 1e-4) f.set(0, 0, 1); f.normalize(); if (k.fakie) f.negate();
    const over = k === this.player && this.phase === 'done', party = over && k.mode === 'ground' && k.v < 0.7 && k.up.y > 0.9;
    let a = k.mode === 'air' ? k.spin : 0; if (k.mode === 'air' && k.vert) a += Math.PI * smooth(0.12, 0.9, k.airT / k.vertT) * (k.spin >= 0 ? 1 : -1);
    const x = V().crossVectors(k.up, f), want = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, k.up, f)); if (a) want.premultiply(new T.Quaternion().setFromAxisAngle(k.up, a));
    // when the direction of travel reverses the rider keeps facing the same way, so the target never jumps
    q.slerp(want, 1 - Math.exp(-(k.mode === 'air' ? 30 : 18) * dt)); rig.root.quaternion.copy(q); rig.root.position.copy(k.pos);
    Object.assign(po, { speed: k.speed, steer: k.steer * (k.fakie ? -1 : 1), lean: k.mode === 'ground' ? clamp(k.steer * Math.min(k.v / 7, 1) * 0.75, -0.8, 0.8) * (k.fakie ? -1 : 1) : 0, crouch: k.crouch, pushT: k.pushT, air: k.mode === 'air', airT: k.airT, vy: k.vel.y, flipT: k.flipT, shuvT: k.shuvT, grab: k.grabT > 0.05 && k.mode === 'air', grind: k.mode === 'grind', boardYaw: k.mode === 'grind' ? k.grindYaw : 0, bailT: k.mode === 'bail' ? k.bailT * 1.29 : -1, wob: k.wob, fakie: k.fakie, landT: k.landT, landK: clamp(k.airT / 1.1, 0.25, 1), cheer: over && !party ? 1 : 0, party: party ? { t: this.endT, move: this.move >= 0 ? this.move : moveFor(1, 1, this.endT * 2) } : null }); rig.update(dt, po);
    rig.ground(k.mode === 'ground' ? 0 : 9);
    if (k.mode === 'grind') { const w = k.pos.clone().addScaledVector(k.fwd, (Math.random() - 0.5) * 0.42); this.fx.emit('spark', k.grind!.kind === 'rail' || k.grind!.kind === 'coping' ? 3 : 1, w, { vel: k.fwd.clone().multiplyScalar(-1.6), spread: 2.4, up: 1.7, size: [0.022, 0.008], life: 0.4, color: [0xffb347, 0xffd98a], alpha: 1, jitter: 0.05 }); }
    else if (k.mode === 'ground' && k.v > 5 && Math.random() < dt * k.v * 0.9) this.look.wet > 0.5 ? (this.fx.emit('water', 3, k.pos, { vel: k.fwd.clone().multiplyScalar(k.v * 0.72).setY(0.5), exact: true, spread: 2.4, up: 1.6, size: [0.02, 0.012], life: 0.6, alpha: 0.9, jitter: 0.12 }), this.fx.emit('mist', 1, k.pos, { vel: k.fwd.clone().multiplyScalar(k.v * 0.6).setY(0.6), exact: true, spread: 0.6, up: 0.4, size: [0.1, 0.5], life: 0.5, color: [0xdfeaf2], alpha: 0.14 })) : this.fx.emit('dust', 1, k.pos, { vel: k.fwd.clone().multiplyScalar(k.v * 0.3), spread: 0.5, up: 0.3, size: [0.05, 0.36], life: 0.5, color: [0xd8cbb8], alpha: 0.09 });
  }
  private sync(dt: number) {
    crowdTime.value = U.time.value; this.poseOf(this.player, this.rig, this.pose, this.q4, dt); for (const n of this.npc) this.poseOf(n.k, n.rig, n.pose, n.q, dt);
    this.focus = this.phase === 'done' ? this.player.pos.clone().add(V(0, 1, 0)) : null;
    this.fx.update(dt); this.leaves.update(this.camera.position, 0); this.env.update(this.camera.position); if (this.rain) this.rain.update(this.camera.position, V(this.player.vel.x, 0, this.player.vel.z).multiplyScalar(0.3)); for (const n of this.npc) n.rig.detail(n.k.pos.distanceTo(this.camera.position) < 16); this.hurt = damp(this.hurt, 0, 1.8, dt);
  }
  private cam(dt: number, snap = false) {
    const p = this.player, C = this.camera, t = U.time.value, tall = C.aspect < 0.8 ? 1 : 0; let want: T.Vector3, look: T.Vector3, fov = 62, k = 8;
    if (this.phase === 'attract') { const a = 2.45 + Math.sin(t * 0.06) * 0.5; want = V(Math.sin(a) * 33, 9.5 + Math.sin(t * 0.09) * 2, Math.cos(a) * -27); look = V(-2, 0.6, -2); fov = 50 + tall * 16; k = 1.4; }
    else {
      const v = p.speed, hz = Math.hypot(p.mode === 'air' ? p.vel.x : p.fwd.x, p.mode === 'air' ? p.vel.z : p.fwd.z), dir = p.mode === 'air' || p.mode === 'bail' ? p.vel : p.fwd;
      if (v > 1.2 && hz > (p.mode === 'air' ? 2.2 : 0.55)) { const ty = Math.atan2(dir.x, -dir.z), dy = Math.atan2(Math.sin(ty - this.yaw), Math.cos(ty - this.yaw)); this.yaw += dy * (1 - Math.exp(-(Math.abs(dy) > 2.2 ? 1.5 : 3.1) * dt)); }
      const back = 3.5 + v * 0.05 + tall * 1.3, f = V(Math.sin(this.yaw), 0, -Math.cos(this.yaw)), mid = p.pos.clone().add(V(0, 1.15, 0)); want = p.pos.clone().addScaledVector(f, -back).add(V(0, 1.72 + tall * 0.6 + (p.up.y < 0.6 && p.mode === 'ground' ? 0.5 : 0), 0)); look = p.pos.clone().addScaledVector(f, 2.6).add(V(0, 0.95, 0)); fov = 62 + 15 * smooth(4, 13, v) + tall * 10;
      if (this.phase === 'done') { if (this.endT < 0.7 || (p.v > 0.3 && this.endT < 6)) { // film from the first side with a clear view, starting with the face
          const f0 = Math.atan2(p.fwd.x, p.fwd.z) + (p.fakie ? Math.PI : 0), room = (o: number) => this.world.cast(mid, V(Math.sin(f0 + o), 0.08, Math.cos(f0 + o)).normalize(), 5)?.d ?? 5, tries = [0, 0.7, -0.7, 1.3, -1.3, 2.2, -2.2, Math.PI]; this.side = tries.find((o) => room(o) >= 5 && room(o + 0.45) > 4.4 && room(o - 0.45) > 4.4) ?? tries.reduce((b, o) => (room(o) > room(b) ? o : b), 0);
        }
        const a = Math.atan2(p.fwd.x, p.fwd.z) + (p.fakie ? Math.PI : 0) + this.side + 0.45 * Math.sin(this.endT * 0.4), sh = smooth(3, 4.6, this.endT) * this.room, sd = V(Math.cos(a), 0, -Math.sin(a)); want = p.pos.clone().add(V(Math.sin(a) * 4.5, 1.35, Math.cos(a) * 4.5)); look = p.pos.clone().add(V(0, 0.98 - tall * 0.95 * sh, 0)).addScaledVector(sd, (1 - tall) * 1.35 * sh); fov = 46; k = 3; }
      const d = want.clone().sub(mid), L = d.length(), h = this.world.cast(mid, d.divideScalar(L), L + 0.3); if (h) { want.copy(mid).addScaledVector(d, Math.max(0.9, h.d - 0.35)); want.y += 0.25 * (1 - h.d / L); }
    }
    if (snap) { this.cp.copy(want); this.aim.copy(look); this.fov = fov; this.lag.copy(p.pos); } else { if (this.phase === 'play') { const mv = p.pos.clone().sub(this.lag); if (mv.length() > 3) mv.set(0, 0, 0); mv.y *= 0.35; this.cp.add(mv); this.aim.add(mv); } this.lag.copy(p.pos); this.cp.lerp(want, 1 - Math.exp(-k * dt)); this.aim.lerp(look, 1 - Math.exp(-(k + 3) * dt)); this.fov = damp(this.fov, fov, 4, dt); }
    if (this.phase !== 'attract') { const g = this.world.cast(this.cp.clone().add(V(0, 1.4, 0)), V(0, -1, 0), 1.8); if (g && g.n.y > 0.2) this.cp.y = Math.max(this.cp.y, g.point.y + 0.4); }
    this.shake = damp(this.shake, 0, 6, dt); const s = this.shake * 0.09; C.position.copy(this.cp).add(V(Math.sin(t * 47) * s, Math.sin(t * 59) * s, 0)); C.up.copy(Y); C.lookAt(this.aim); if (this.phase === 'play') C.rotateZ(clamp(-p.steer * Math.min(p.speed, 9) * 0.0065, -0.06, 0.06)); C.fov = this.fov; C.updateProjectionMatrix(); C.updateMatrixWorld(); this.blur = damp(this.blur, this.phase === 'play' ? smooth(8, 15, p.speed) * 0.55 : 0, 5, dt); this.wasV = p.v; void this.wasV;
  }
  pre(r: T.WebGLRenderer, dt: number) {
    if (this.rip) { const p = this.player; [p, ...this.npc.map((n) => n.k)].forEach((k, i) => this.rip!.wake(i, k.pos.x, k.pos.z, k.mode === 'ground' && k.pos.y < 0.03 ? clamp(k.v / 26, 0, 0.35) : 0)); this.rip.update(r, dt, p.pos.x + Math.sin(this.yaw) * 4, p.pos.z - Math.cos(this.yaw) * 4, U.time.value); } if (!this.mirror) return; this.mirror.height = this.qual.mirror; this.mirror.render(r, this.scene, this.camera, V(0, 0.004, 0), Y); WET.uRefOn.value = this.mirror.on.value; }
  dispose() { this.mirror?.dispose(); this.rip?.dispose(); this.sky?.dispose(); this.scene.environment = null; disposeScene(this.scene); }
}
