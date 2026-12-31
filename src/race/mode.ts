import * as T from 'three';
import { Assets, U, WET, setFogSun } from '../core/assets';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { Ripples } from '../core/ripples';
import { Mirror } from '../core/mirror';
import { ROAD_LOOKS, type Look, type Season } from '../core/weather';
import { keepColours } from '../core/display';
import { buildCoast } from './coast';
import { buildMesa } from './mesa';
import { buildRiyadh } from './riyadh';
import { PuddleMap } from './wet';
import { clamp, damp, lerp, smooth } from '../core/noise';
import type { Input } from '../core/input';
import type { Mode } from '../core/mode';
import type { Quality } from '../core/quality';
import type { Sound } from '../core/audio';
import { makeSky } from '../core/sky';
import { Burst, FallingLeaves, Rain } from '../core/particles';
import { RainSplash } from '../core/splash';
import { CarModel } from '../world/cars';
import type { Ride } from '../world/rides';
import { rideOf } from './traffic';
import { CHARS, SkaterRig, restPose, type Pose } from '../skater/rig';
import { DANCES, moveFor } from '../skater/dance';
import type { Outfit } from '../skater/wardrobe';
import { xf } from '../core/geo';
import { coinGeo, coinMat } from '../world/coin';
import { RaceSim, type Ev, type SkInput, type Skater, type Tune } from './sim';
import type { RoomClient } from './net';
import { buildRace, onTrack, type RaceScene } from './scenery';
import * as K from './track';

const BUILD: Partial<Record<K.RoadId, typeof buildRace>> = { hill: buildRace, coast: buildCoast, mesa: buildMesa, riyadh: buildRiyadh };
/** The winding roads come in a file of their own, fetched the first time one is played. */
const builder = async (road: K.RoadId, a: Assets): Promise<typeof buildRace> => { const b = BUILD[road]; if (b) return b; const [{ buildLand }, { loadScans }] = await Promise.all([import('./lands'), import('../core/rich')]); await loadScans(a); return (...x) => buildLand(road, ...x); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }, dice = () => Math.floor(Math.random() * 2 ** 31);
export interface Online { room: RoomClient; /** room slot of each rider, the local player first */ slots: number[] }
/** seconds of celebration before the results come up */ const SHOW = 5.2;
export type RacePhase = 'attract' | 'dress' | 'wait' | 'intro' | 'count' | 'race' | 'done';

export class RaceMode implements Mode {
  scene = new T.Scene(); camera = new T.PerspectiveCamera(60, 1, 0.3, 6000); blur = 0; hurt = 0; look!: Look; sun!: T.Vector3; shafts = 0; glow: [number, number, number] = [1, 1, 1]; grade!: Look['grade']; season!: Season; road!: K.RoadId;
  sim: RaceSim; phase: RacePhase = 'attract'; phaseT = 0; private rigs: SkaterRig[] = []; private poses: Pose[] = []; private cars: (CarModel | Ride)[] = []; private env!: RaceScene;
  light = new SunLight(0xffffff, 4); private rip?: Ripples; focus: T.Vector3 | null = null; private mirror?: Mirror; private pud!: PuddleMap; private rain?: Rain; private patter?: RainSplash; private haze = [0xffffff]; private wetU = { value: 0 }; private vel = V(); private wasIn: boolean[] = []; private leaves!: FallingLeaves; fx!: Burst; private coin!: T.InstancedMesh; private sky?: { dome: T.Mesh; dispose(): void };
  private cp = V(0, 3, 6); private aim = V(); private shake = 0; private roll = 0; private yawOff = 0; private fov = 60; private yv: number[] = []; private combo = 0; private comboT = 0; private count = 4; private air: { up: boolean; vh: number; t: number; k: number; tilt: number }[] = []; private dip = 0; private dipV = 0; private move = -1; onEvent?: (e: Ev | { t: 'count'; n: number } | { t: 'done' }) => void;
  private constructor(private a: Assets, private q: Quality, private snd: Sound, public crew: Outfit[], public names: string[], difficulty: number, private tune: Tune, public online: Online | undefined, /** seed of everything that is built once: roadside, houses, puddles */ readonly world: number) { this.sim = this.fresh(difficulty); }
  /** Every race gets its own obstacles, coins and traffic. Online the seed comes from the room and round, so all players get the same road. */
  static roll?: number; /** fixes the road for tests */
  static worldFor(o?: Online) { return o ? hash(o.room.code) : RaceMode.roll ?? dice(); }
  private fresh(d: number) { const o = this.online; return new RaceSim(this.names, d, o ? hash(`${o.room.code}:${o.room.room?.round ?? 0}`) : RaceMode.roll ?? dice(), { tune: this.tune, grid: o?.slots, world: this.world }); }

  static async load(r: T.WebGLRenderer, a: Assets, q: Quality, snd: Sound, crew: Outfit[], names: string[], difficulty: number, tune: Tune, online: Online | undefined, season: Season, road: K.RoadId, tick: (t: string) => Promise<void>) {
    K.setRoad(road); const m = new RaceMode(a, q, snd, crew, names, difficulty, tune, online, RaceMode.worldFor(online)), s = m.scene, l = (m.look = ROAD_LOOKS[road][season]); m.season = season; m.road = road; keepColours(l.grade); m.sun = l.sun; m.grade = l.grade; m.shafts = l.shafts; m.glow = l.glow;
    setFogSun(l.sun, l.rain ? [1, 1, 1] : season === 'autumn' ? [1.28, 1.08, 0.88] : [1.12, 1.08, 1.0], [l.mist * 0.5, 4, 0.035]); U.sunDir.value.copy(l.sun); U.sunColor.value.setRGB(...l.glow); U.wind.value = season === 'autumn' ? 1.15 : l.rain ? 1.6 : 1;
    s.fog = new T.FogExp2(new T.Color(...l.fog), l.fogD); m.camera.far = q.far;
    await tick(l.rain ? 'Gathering the clouds' : 'Raising the sun'); const map = a.tex(`sky/${l.sky}.webp`, true); await a.ready(map); m.sky = makeSky(r, s, a, l, map);
    const hemi = new T.HemisphereLight(l.hemi[0], l.hemi[1], l.hemi[2]); s.add(hemi); hemi.layers.enable(1);
    m.pud = new PuddleMap(l.puddles, m.world); m.wetU.value = l.wet * 0.9; WET.uWet.value = l.wet; WET.uPud.value = l.puddles; WET.uRain.value = l.rain; WET.tPud.value = m.pud.tex; WET.uRefOn.value = 0; if (q.mirror && l.puddles) { m.mirror = new Mirror(q.mirror, q.mirrorMsaa, q.thin); m.mirror.slot = WET.tRef; m.mirror.idle = map; WET.tRef.value = m.mirror.rt.texture; WET.uRefM.value = m.mirror.matrix; } else WET.tRef.value = map; if (l.puddles) m.rip = new Ripples(q.ripples, 22, l.rain); U.cloud.value = l.painted ? 0 : l.cloud;
    const k = m.light; k.color.set(l.key); k.intensity = l.keyI; k.layers.enable(1); k.castShadow = true; k.shadow.mapSize.setScalar(q.shadow); k.position.copy(l.sun); k.shadow.camera.near = 0.5; k.shadow.camera.far = q.shadowDist; k.shadow.bias = -0.0004; k.shadow.normalBias = 0.05; k.shadow.radius = l.soft; s.add(k);
    await tick('Paving the road'); const build = await builder(road, a); m.env = build(s, a, q, m.sim, () => m.sim.time, l, (x, y) => m.pud.at(x, y) * Math.min(1, l.puddles), m.world);
    await tick('Shaking the trees'); m.leaves = new FallingLeaves(Math.round(q.leaves * l.falling), l.leaves, m.env.leafT, new T.Color(...l.ambLeaf)); if (l.rain) { m.rain = new Rain(q.rain); s.add(m.rain.mesh); m.patter = new RainSplash(Math.round(q.rain * 0.42), new T.Color(...l.fog).lerp(new T.Color(1, 1, 1), 0.55)); s.add(m.patter.mesh); } s.add(m.leaves.mesh); m.fx = new Burst(q.tier === 'lite' ? 260 : l.puddles ? 1000 : 340, new T.Color(...l.glow).lerp(new T.Color(1, 1, 1), 0.3)); s.add(m.fx.mesh); { const sky = new T.Color(...l.fog).lerp(new T.Color(1, 1, 1), l.rain ? 0.35 : 0.5), w = m.fx.water; w.wSky.value.copy(sky); w.wDeep.value.copy(sky).multiplyScalar(0.24).lerp(new T.Color(l.water), 0.25); w.wSun.value.setRGB(...l.glow).multiplyScalar(l.rain ? 0.35 : 1.6); m.haze = [sky.getHex()]; }
    const own = K.winding ? await import('../world/rides') : undefined;
    m.cars = m.sim.cars.map((c) => { const ride = own && rideOf(road, c.kind), x = ride ? new own.Ride(ride, c.color, m.env.blob, road === 'jungle' ? 'mud' : road === 'snow' ? 'snow' : 'clean') : new CarModel(c.kind, c.color, m.env.blob, l.painted && !K.winding ? 'cel' : q.tier === 'high' || q.tier === 'ultra' ? 'full' : 'lean'); s.add(x.g); x.g.traverse((o) => { if ((o as T.Mesh).material !== m.env.blob) o.layers.enable(1); }); return x; });
    m.makeCoins(); await tick('Calling the crew'); crew.forEach(() => { m.poses.push(restPose()); m.yv.push(0); });
    const join = async (c: Outfit, i: number) => { const g = await SkaterRig.load(a, c, m.wetU); if (m.gone) { g.dispose(); return; } g.layer(1); s.add(g.root); m.rigs[i] = g; };
    // On a slow connection the menu should not wait for the rivals: they step into the picture as they arrive, and a race starts once all are here.
    const rest = () => Promise.all(crew.slice(1).map((c, i) => join(c, i + 1))).then(() => { m.whole = true; }); if (online) { await Promise.all([join(crew[0], 0), rest()]); } else { await join(crew[0], 0); m.crewIn = rest(); m.crewIn.catch(() => {}); }
    for (let i = 0; i < 2; i++) m.sync(0.016); m.cam(1, true); return m;
  }
  private makeCoins() {
    const g = coinGeo();
    this.coin = new T.InstancedMesh(g, coinMat(), 90); this.coin.castShadow = true; this.coin.frustumCulled = false; this.coin.instanceMatrix.setUsage(T.DynamicDrawUsage); this.scene.add(this.coin);
  }
  /** Fresh race on the already-built world. Only the obstacles and traffic change; the scenery stays. */
  restart(difficulty = this.sim.difficulty) { this.phase = 'intro'; this.sim = this.fresh(difficulty); this.env.relay(this.sim.obs); this.hurt = this.shake = this.combo = this.dip = this.dipV = 0; this.move = -1; this.air.length = this.yv.length = 0; this.crew.forEach(() => this.yv.push(0)); this.poses.forEach((p) => Object.assign(p, restPose())); this.sync(0.016); this.cam(1, true); }
  start() { this.phase = this.online ? 'wait' : 'intro'; this.phaseT = 0; this.count = 4; }
  /** Reuse this world for another online round when nothing about it changed. */
  rejoin(o: Online, names: string[]) { this.online = o; this.names = names; this.startAt = 0; this.restart(0); this.start(); }
  sameTune(t: Tune) { return JSON.stringify(t) === JSON.stringify(this.tune); }
  /** apply a changed rider name to the grid */ settle() { this.sim.sk.forEach((k, i) => (k.name = this.names[i])); }
  private startAt = 0; go(at: number) { this.startAt = at; }
  private token = 0;
  /** Swap the local rider's outfit on the spot (wardrobe). */
  async dress(fit: Outfit) { const t = ++this.token, on = this.rigs[0]; if (on && on.fit.model === fit.model) { on.apply(fit); this.crew[0] = fit; return; } const rig = await SkaterRig.load(this.a, fit, this.wetU); if (t !== this.token || !this.rigs[0]) { rig.dispose(); return; } const last = this.rigs[0], old = last.root; rig.layer(1); rig.root.position.copy(old.position); rig.root.quaternion.copy(old.quaternion); this.scene.remove(old); last.dispose(); this.scene.add(rig.root); this.rigs[0] = rig; this.crew[0] = fit; this.sync(0.2); }
  spin = 0.35; /** wardrobe: look at the whole rider or down at the board */ low = false; /** wardrobe: close to the face, for hats */ near = false;
  /** Next celebration move for the local rider. */
  /** 1 leaves space beside the dancer for the results, 0 puts them in the middle for a photo */ room = 1;
  nextMove() { if (this.phase !== 'done') return; const b = Math.max(0, this.sim.time - this.sim.player.finish) * 2; this.move = ((this.move < 0 ? moveFor(this.sim.place(0), this.sim.sk.length, b) : this.move) + 1) % DANCES; this.snd.knock(); }
  get place() { return this.sim.place(0); }

  update(dt: number, input: Input) {
    this.phaseT += dt; const n = input.now, sim = this.sim, p = sim.player; let inp: SkInput = { steer: 0, push: false, brake: false, jump: false, slide: false, trick: false };
    if (this.online) { // the room's clock drives the start, so everyone leaves the line together
      const o = this.online.room, t = this.startAt ? (o.now() - this.startAt) / 1000 : -99; if (this.phase === 'wait' && t > -4.2) { this.phase = 'intro'; this.phaseT = Math.max(0, t + 4.2) + 0.9; } if (this.phase === 'intro' && t > -2.55) { this.phase = 'count'; } if (this.phase === 'count') this.phaseT = t + 2.55; if (sim.started) sim.time = Math.max(sim.time, t);
      this.online.slots.forEach((slot, i) => { if (!i) return; const k = sim.sk[i], m = o.room?.members.find((x) => x.slot === slot); if (sim.started) o.tracks.get(slot)?.apply(k, sim.time * 1000); if (m?.time != null && !k.finish) k.finish = m.time / 1000; });
    } else if (this.phase === 'intro' && this.phaseT > 2.6) { this.phase = 'count'; this.phaseT = 0; }
    if (this.phase === 'count') { const c = 3 - Math.floor(this.phaseT / 0.85); if (c !== this.count) { this.count = c; this.onEvent?.({ t: 'count', n: c }); this.snd.beep(c <= 0); if (c <= 0) { this.phase = 'race'; this.phaseT = 0; sim.started = true; } } }
    if (this.phase === 'race' || this.phase === 'done') inp = { steer: n.steer, push: n.push, brake: n.brake, jump: input.pressed.has('jump'), slide: n.slide, trick: input.pressed.has('flip') || input.pressed.has('shuv') || input.pressed.has('grab') };
    if (this.phase === 'done' && this.phaseT > 1 && ['jump', 'flip', 'shuv', 'grab', 'slide'].some((k) => input.pressed.has(k))) this.nextMove();
    const sub = Math.max(1, Math.ceil(dt / 0.0168)); // fixed-ish physics step so slow frames never tunnel through obstacles
    for (let i = 0; i < sub; i++) { sim.step(dt / sub, i ? { ...inp, jump: false, trick: false } : inp); this.events(); }
    if (this.online && sim.started) this.online.room.share(sim);
    this.sync(dt); this.cam(dt); this.snd.layers(p.v, p.state === 'ride', false, p.slide > 0, this.look.rain, p.state === 'ride' ? this.pud.at(p.s, p.x) * Math.min(1, this.look.puddles) : 0);
    if (p.finish && this.phase === 'race') { this.phase = 'done'; this.phaseT = 0; } if (this.phase === 'done' && this.phaseT > SHOW && this.phaseT - dt <= SHOW) this.onEvent?.({ t: 'done' });
  }
  private events() {
    const s = this.snd, me = 0;
    for (const e of this.sim.ev) {
      const k = 'id' in e ? this.sim.sk[e.id] : undefined, mine = k?.id === me, at = (k && this.rigs[k.id]?.root.position.clone()) ?? V(), fwd = k ? V(Math.sin(K.heading(k.s)), 0, -Math.cos(K.heading(k.s))).multiplyScalar(k.v) : V();
      if (e.t === 'coin') { this.combo++; this.comboT = 1.2; s.coin(this.combo); const c = this.sim.coins[e.i], q = K.place(c.s, c.x, c.h, V()); this.fx.emit('star', 12, q, { vel: fwd.clone().multiplyScalar(0.75), spread: 3.4, up: 2.4, size: [0.17, 0.02], life: 0.55, color: [0xffc23a, 0xffe08a], alpha: 1 }); }
      if (e.t === 'jump' && mine) s.pop(); if (e.t === 'push' && mine) s.push();
      if (e.t === 'land') { if (mine) { s.land(e.k); this.shake = Math.max(this.shake, e.k * 0.22); this.dipV -= 0.5 + e.k * 1.1; } this.fx.emit('dust', 9, at, { vel: fwd.clone().multiplyScalar(0.45), spread: 2.2, up: 0.7, size: [0.15, 0.95], life: 0.65, color: [this.look.dust], alpha: 0.26 }); this.fx.emit('leaf', 7, at, { vel: fwd.clone().multiplyScalar(0.4), spread: 2.6, up: 2.4, size: [0.13, 0.13], life: 1.2, color: this.look.leaves, jitter: 0.7 }); }
      if (e.t === 'bail') { if (mine) { s.crash(); this.shake = 1; this.hurt = 1; } this.fx.emit('dust', 22, at, { vel: fwd.clone().multiplyScalar(0.5), spread: 3.4, up: 1.6, size: [0.25, 1.5], life: 0.9, color: [this.look.dust], alpha: 0.32, jitter: 0.5 }); this.fx.emit('leaf', 22, at, { vel: fwd.clone().multiplyScalar(0.5), spread: 4, up: 4, size: [0.14, 0.14], life: 1.5, color: this.look.leaves, jitter: 1 }); }
      if (e.t === 'rail' && mine) { s.knock(); this.shake = 0.35; const sd = Math.sign(k!.x); if (K.railed(k!.s) || K.zoneAt(k!.s) !== 'forest')  this.fx.emit('spark', 12, at.clone().add(V(Math.cos(K.heading(k!.s)) * sd * 0.3, 0.5, Math.sin(K.heading(k!.s)) * sd * 0.3)), { vel: fwd.clone().multiplyScalar(0.6), spread: 3, up: 2, size: [0.03, 0.01], life: 0.4, color: [0xffb040], alpha: 1 }); }
      if ((e.t === 'plank' || e.t === 'curb') && mine) { s.knock(); this.shake = Math.max(this.shake, 0.18); }
      if (e.t === 'cone' && mine) { s.cone(); this.shake = Math.max(this.shake, 0.07); }
      if (e.t === 'pass') s.good();
      if (e.t === 'near' || e.t === 'trick') if (mine) s.whoosh(); if (e.t === 'horn') s.horn(); if (e.t === 'finish' && mine) s.good();
      if (mine || e.t === 'finish') this.onEvent?.(e);
    }
  }
  /** every rider has loaded */ whole = false; crewIn: Promise<void> = Promise.resolve(); private gone = false;
  private owed: number[] = []; private beat = 0;
  private sync(dt: number) {
    this.beat++; const hiRes = this.q.tier === 'high' || this.q.tier === 'ultra' || this.phase === 'attract' || this.phase === 'done';
    const sim = this.sim, t = U.time.value, m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(); this.comboT -= dt; if (this.comboT < 0) this.combo = 0;
    sim.sk.forEach((k, i) => {
      const rig = this.rigs[i]; if (!rig) return; const po = this.poses[i], h = K.heading(k.s), cv = K.curvature(k.s), yaw = Math.atan2(k.vx, Math.max(k.v, 3)) * 0.85;
      const ar = (this.air[i] ??= { up: false, vh: 0, t: 9, k: 0, tilt: -Math.atan(K.slope(k.s)) }), up = k.state === 'air'; ar.t += dt; if (ar.up && !up) { ar.t = 0; ar.k = clamp((-ar.vh - 1.5) / 5.5, 0.1, 1); } ar.up = up; if (up) ar.vh = k.vh;
      // the board follows its own arc in the air: nose up on the way out, down on the way in
      const tilt = (ar.tilt = damp(ar.tilt, -Math.atan(K.slope(k.s)) - (up ? clamp((k.vh / Math.max(k.v, 8)) * 0.4, -0.07, 0.2) : 0), 13, dt)), party = k.finish && k.v < 1.2 && k.state === 'ride';
      K.place(k.s, k.x, k.h + 0.035, rig.root.position); this.yv[i] = damp(this.yv[i], k.state === 'bail' ? 0 : yaw, 12, dt);
      rig.root.quaternion.setFromEuler(e.set(tilt, Math.PI - h - this.yv[i], 0, 'YXZ')).multiply(q.setFromAxisAngle(V(0, 0, 1), K.bank(k.s) * (k.state === 'air' ? 0 : 1)));
      Object.assign(po, { speed: k.v, steer: k.steer, lean: clamp(k.steer * 0.7 + cv * k.v * k.v * 0.05, -1, 1) * (k.state === 'air' ? 0.4 : 1), crouch: k.crouch, load: k.load >= 0, landT: ar.t, landK: ar.k, pushT: k.pushT, air: k.state === 'air', airT: k.airT, vy: k.vh, flipT: k.trick, slide: k.slide > 0 ? Math.sign(k.steer) * -0.85 : 0, bailT: k.state === 'bail' ? k.bailT : -1, cheer: 0, show: this.phase === 'dress' && this.low && i === 0, party: party ? { t: Math.max(0, sim.time - k.finish), move: i === 0 && this.move >= 0 ? this.move : moveFor(sim.place(i), sim.sk.length, Math.max(0, sim.time - k.finish) * 2) } : null });
      if (this.phase === 'attract' && i) K.place([0, 26.4, 28.2, 25][i], [0, 0.1, -1.9, -4.6][i], 0.035, rig.root.position); // framed clear of the menu
      if (k.state === 'ride' && !sim.started) { po.pushT = -1; po.crouch = 0.12 + 0.05 * Math.sin(t * 1.6 + i); }
      rig.ground(k.state === 'bail' ? 9 : Math.max(0, k.h - sim.base(k.s, k.x)));
      { const gap = i ? Math.abs(k.s - sim.player.s) : 0; this.owed[i] = (this.owed[i] ?? 0) + dt; if (dt > 0.1 || !i || (gap < 30 && (hiRes || (this.beat + i) % 2 === 0)) || (gap < 260 && (this.beat + i) % 3 === 0)) { rig.update(this.owed[i], po); this.owed[i] = 0; } } // far riders move their limbs at a third of the rate
      rig.root.visible = Math.abs(k.s - sim.player.s) < 260 && !(this.phase === 'dress' && i) && !(k.net && this.online?.room.room?.members.find((m) => m.slot === this.online!.slots[i])?.out); if (k.state !== 'bail' && k.safe > 0 && k.id === 0) rig.root.visible = Math.sin(t * 26) > -0.55;
      { const g = Math.abs(k.s - sim.player.s), hi = this.q.tier === 'high' || this.q.tier === 'ultra'; rig.detail(i === 0 || g < (hi ? 26 : 8) || this.phase === 'attract' || this.phase === 'wait', i === 0 || (hi && g < 14) || this.phase === 'attract'); }
      const f = V(Math.sin(h), 0, -Math.cos(h)), side = V(Math.cos(h), 0, Math.sin(h)), base = rig.root.position, pool = k.state === 'ride' ? this.pud.at(k.s, k.x) * Math.min(1, this.look.puddles) : 0, wet = Math.max(pool, this.look.wet * 0.35), close = Math.abs(k.s - sim.player.s) < 45;
      if (close && k.v > 3 && k.state === 'ride' && wet > 0.12) this.spray(k, i, base, f, side, pool, wet, dt);
      if (pool > 0.5 && !this.wasIn[i] && close && k.v > 3) { // hitting the edge of a puddle throws a curtain up on both sides
        if (i === 0) this.snd.splash(clamp(k.v / 18, 0.25, 1)); const hit = clamp(k.v / 20, 0.3, 1); this.rip?.splash(base.x, base.z, 0.5 * hit);
        for (const e2 of [-1, 1]) { for (let w = 0; w < 4; w++) this.fx.emit('sheet', 1, base.clone().addScaledVector(side, e2 * 0.16).addScaledVector(f, 0.3 - w * 0.16), { vel: f.clone().multiplyScalar(k.v * 0.86).addScaledVector(side, e2 * (1.6 + 2 * hit)).setY(1.5 + 1.7 * hit), exact: true, spread: 0.5, up: 0.4, size: [0.22, 0.8], life: 0.55, alpha: 1 }); this.fx.emit('water', 26, base.clone().addScaledVector(side, e2 * 0.14), { vel: f.clone().multiplyScalar(k.v * 0.8).addScaledVector(side, e2 * 2.6 * hit).setY(2.2 * hit), exact: true, spread: 2.6, up: 1.8, size: [0.026, 0.016], life: 0.8, alpha: 0.95, jitter: 0.2 }); } }
      this.wasIn[i] = pool > 0.5;
      if (k.state === 'ride' && k.v > 7 && wet < 0.2 && Math.random() < dt * (k.slide > 0 ? 55 : k.v * 0.75)) { const back = base.clone().addScaledVector(f, -0.4); this.fx.emit('dust', 1, back, { vel: f.clone().multiplyScalar(k.v * 0.35), spread: 0.8, up: 0.5, size: [0.08, k.slide > 0 ? 1.0 : 0.5], life: 0.7, color: [this.look.dust], alpha: k.slide > 0 ? 0.26 : 0.1 }); if (this.look.litter > 0.5 && Math.random() < 0.6) this.fx.emit('leaf', 1, back, { vel: f.multiplyScalar(k.v * 0.5), spread: 2.2, up: 2.1, size: [0.13, 0.13], life: 1.2, color: this.look.leaves, jitter: 0.5 }); }
    });
    sim.cars.forEach((c, i) => { const g = this.cars[i].g, near = Math.abs(c.s - sim.player.s) < 420 && c.s > -50 && c.s < K.LENGTH - 5; g.visible = near; if (!near) return; const ride = this.cars[i]; if ('far' in ride) ride.far(Math.abs(c.s - sim.player.s) > (this.q.tier === 'high' || this.q.tier === 'ultra' ? 42 : 20)); m.copy(onTrack(c.s, c.x, 0.03, c.dir > 0 ? 0 : Math.PI)); m.decompose(g.position, g.quaternion, g.scale); if (c.dir < 0) g.quaternion.setFromEuler(e.set(Math.atan(K.slope(c.s)), Math.PI - K.heading(c.s) + Math.PI, 0, 'YXZ')); this.cars[i].update(dt, c.v, c.brake, c.blink * c.dir, t + i); });
    let n = 0; const s0 = sim.player.s; for (const c of sim.coins) { if (n >= 90) break; if (c.s < s0 - 6 || c.s > s0 + 130 || c.got) continue; const p = K.place(c.s, c.x, c.h + Math.sin(t * 2.4 + c.s) * 0.06, V()), sc = 1.12 * smooth(130, 112, c.s - s0); m.compose(p, q.setFromAxisAngle(V(0, 1, 0), t * 2.8 + c.s * 0.25), V(sc, sc, sc)); this.coin.setMatrixAt(n++, m); } this.coin.count = n; this.coin.instanceMatrix.needsUpdate = true;
    this.env.update(dt, this.camera.position, s0); this.focus = this.phase === 'attract' || this.phase === 'dress' || this.phase === 'wait' || (this.phase === 'done' && this.phaseT > 1) ? this.rigs[0]?.root.position.clone().add(V(0, 1, 0)) ?? null : null; this.leaves.update(this.camera.position, K.roadY(s0) - 14); if (this.rain) { const h = K.heading(s0); this.vel.set(Math.sin(h), K.slope(s0), -Math.cos(h)).multiplyScalar(sim.player.v); this.rain.update(this.camera.position, this.vel); } { const h = K.heading(s0); this.fx.camVel.set(Math.sin(h), K.slope(s0), -Math.cos(h)).multiplyScalar(sim.player.v); } this.fx.update(dt); for (const d of this.fx.fallen) this.rip?.splash(d.x, d.z, 0.1); this.hurt = damp(this.hurt, 0, 1.8, dt); void lerp;
  }
  /** Water thrown by a rolling board: a curved sheet off each side, drops that arc away and fall back, and a rooster tail of mist. */
  private spray(k: Skater, i: number, base: T.Vector3, f: T.Vector3, side: T.Vector3, pool: number, wet: number, dt: number) {
    const sp = clamp(k.v / 20, 0.15, 1.2), carve = k.slide > 0 ? 1.7 : 1, near = i === 0 ? 1 : 0.45, count = (r: number) => Math.floor(r * near * dt + Math.random()), out = k.slide > 0 ? -Math.sign(k.steer) : 0;
    const from = (e: number, z: number) => { const at = base.clone().addScaledVector(f, z).addScaledVector(side, e * 0.1); at.y += 0.02; return at; }, go = (fw: number, sd: number, up: number) => f.clone().multiplyScalar(k.v * fw).addScaledVector(side, sd).setY(f.y * k.v * fw + up);
    if (pool > 0.2) {
      for (let n = count(46 * sp * pool * carve); n > 0; n--) { const e = Math.random() < 0.5 ? -1 : 1, r = Math.random(); this.fx.emit('sheet', 1, from(e, 0.3 - r * 0.62), { vel: go(0.86, (e + out) * (0.9 + 1.7 * sp), 0.5 + 1.5 * sp * (0.5 + 0.5 * r)), exact: true, spread: 0.45, up: 0.35, size: [0.11, 0.3 + 0.42 * sp * (0.6 + 0.4 * r)], life: 0.42, alpha: 0.95 * pool, jitter: 0.05 }); }
      for (let n = count(210 * sp * pool * carve); n > 0; n--) { const e = Math.random() < 0.5 ? -1 : 1, r = Math.random(), big = r * r * r; this.fx.emit('water', 1, from(e, Math.random() < 0.5 ? 0.24 : -0.26), { vel: go(0.6 + Math.random() * 0.34, (e + out) * (0.6 + 3.4 * sp * Math.random()), 0.7 + 2.7 * sp * Math.random()), exact: true, spread: 0.6, up: 0.4, size: [0.012 + 0.026 * big, 0.01 + 0.018 * big], life: 0.85, alpha: 0.95, jitter: 0.06 }); }
    }
    for (let n = count((9 + 20 * pool) * sp * wet * carve); n > 0; n--) this.fx.emit('mist', 1, from(0, -0.42), { vel: go(0.62, out * 1.5, 0.5 + 0.9 * sp), exact: true, spread: 0.8, up: 0.5, size: [0.12, 0.45 + 0.6 * sp * (0.4 + 0.6 * pool)], life: 0.6, color: this.haze, alpha: 0.1 + 0.1 * pool, jitter: 0.1 });
    if (pool <= 0.2) for (let n = count(95 * sp * wet); n > 0; n--) this.fx.emit('water', 1, from(Math.random() < 0.5 ? -1 : 1, -0.3), { vel: go(0.7 + Math.random() * 0.18, (Math.random() - 0.5) * 1.2, 0.6 + 1.6 * sp * Math.random()), exact: true, spread: 0.35, up: 0.3, size: [0.014, 0.009], life: 0.45, alpha: 0.85 });
  }
  private cam(dt: number, snap = false) {
    const p = this.sim.player, t = U.time.value, C = this.camera; let want: T.Vector3, look: T.Vector3, fov = 62, kPos = 9, blur = 0, rl = 0;
    const portrait = C.aspect < 0.8 ? 1 : 0;
    if (this.phase === 'attract') { const s = p.s + 1; want = K.place(s + 5.6, 5.2 + Math.sin(t * 0.13) * 1.1, 1.0 + Math.sin(t * 0.21) * 0.25, V()); look = K.place(s - 5.5, 2.5, 1.5, V()); if (portrait) look = K.place(s - 4, 1, 1.8, V()); fov = 46; kPos = 2; }
    else if (this.phase === 'dress') { const a = this.spin, lo = this.low ? 1 : 0, R = (3.5 + portrait * 2.6) * (1 + (portrait ? 0.1 : -0.05) * lo), q = this.rigs[0]?.root.position ?? K.place(p.s, p.x, 0, V()), h = K.heading(p.s) + a; want = q.clone().add(V(Math.sin(h) * R, lerp(1.12, 0.85, lo), -Math.cos(h) * R)); look = q.clone().add(V(0, lerp(0.92 - portrait * 0.92, 0.8 - portrait * 1.12, lo), 0)); const rt = V(-Math.cos(h), 0, -Math.sin(h)); if (!portrait) look.addScaledVector(rt, 0.62 * (1 - 0.1 * lo)); if (this.near) { const y = (this.rigs[0]?.point('head').y ?? q.y + 1.5) + 0.11, k = 1.75 + portrait * 1.05; want = V(q.x + Math.sin(h) * k, y + 0.16, q.z - Math.cos(h) * k); look = V(q.x, y - portrait * 0.42, q.z).addScaledVector(rt, portrait ? 0 : 0.34); } fov = 34; kPos = 9; }
    else if (this.phase === 'wait') { want = K.place(p.s + 4.6, p.x + 2.6 + Math.sin(t * 0.3) * 0.5, 1.25, V()); look = K.place(p.s, p.x, 0.95, V()); fov = 46; kPos = 3; }
    else if (this.phase === 'intro') { const k = smooth(0, 2.6, this.phaseT); want = K.place(lerp(p.s + 5.5, p.s - 5, k), lerp(6.2, p.x, k) + Math.sin(k * Math.PI) * 3, lerp(1.0, 2.35, k), V()); look = K.place(lerp(p.s, p.s + 8, k), lerp(1, p.x * 0.8, k), lerp(1.1, 1.2, k), V()); fov = lerp(44, 62, k); kPos = 14; }
    else {
      const v = p.v, fast = smooth(6, 24, v), tr = this.rigs[0]?.trails ? 1 : 0, back = lerp(3.15, 2.75, fast) + portrait * 1.5 + tr * 0.95, hh = p.h; this.yawOff = damp(this.yawOff, clamp(-p.vx * 0.075, -0.75, 0.75), 3.2, dt);
      want = K.place(p.s - back, p.x + this.yawOff, lerp(1.62, 1.3, fast) + hh * 0.32 + portrait * 0.45 + tr * 0.3, V()); look = K.place(p.s + 9, p.x * 0.94 + p.vx * 0.3 + this.yawOff * 0.4, lerp(1.0, 1.12, fast) + hh * 0.62 - K.slope(p.s) * 2, V()); fov = lerp(60, 82, fast) + portrait * 8; blur = smooth(14, 28, v) * 0.6; rl = clamp(-p.vx * 0.021 - K.curvature(p.s) * v * v * 0.036 - (p.slide > 0 ? p.steer * 0.07 : 0), -0.3, 0.3); kPos = 13;
      if (p.state === 'bail') { want.y += 0.9; blur = 0; } if (this.phase === 'done') { const k = smooth(0.2, 2.2, this.phaseT), a = 0.42 * Math.sin(0.4 + this.phaseT * 0.32), R = lerp(4.3, 4.9, portrait), sh = smooth(SHOW - 0.2, SHOW + 1.2, this.phaseT) * this.room; // faces the dancer, then makes room for the results panel
        want.lerp(K.place(p.s + R * Math.cos(a), p.x + R * Math.sin(a), 1.35, V()), k); look.lerp(K.place(p.s, p.x + (portrait ? 0 : -1.35 * sh), 0.98 - (portrait ? 0.95 * sh : 0), V()), k); fov = lerp(fov, 46, k); blur *= 1 - k; rl *= 1 - k; }
    }
    if (snap) { this.cp.copy(want); this.aim.copy(look); this.fov = fov; } else {
      // follow in the player's moving frame so high speed never leaves the camera behind
      const fwd = K.place(p.s, 0, 0, V()).sub(K.place(p.s - p.v * dt, 0, 0, V())); if (this.phase === 'race' || this.phase === 'done') { this.cp.add(fwd); this.aim.add(fwd); }
      this.cp.lerp(want, 1 - Math.exp(-kPos * dt)); this.aim.lerp(look, 1 - Math.exp(-(kPos + 3) * dt)); this.fov = damp(this.fov, fov, 4, dt);
    }
    // keep the lens out of vehicles that pass behind the skater
    if (this.phase === 'race') for (const c of this.sim.cars) { const ds = p.s - 3 - c.s; if (Math.abs(ds) < c.hl + 0.9 && Math.abs(c.x - p.x) < c.hw + 0.7) this.cp.y = Math.max(this.cp.y, K.roadY(c.s) + c.h + 0.45); }
    this.shake = damp(this.shake, 0, 5, dt); const sh = this.shake * 0.11 + blur * 0.006; { const h = Math.min(dt, 0.033); this.dipV += (-this.dip * 190 - this.dipV * 17) * h; this.dip += this.dipV * h; } C.position.copy(this.cp).add(V(Math.sin(t * 47) * sh, Math.sin(t * 59 + 1) * sh + this.dip, 0)); C.up.set(0, 1, 0); C.lookAt(this.aim); this.roll = damp(this.roll, rl, 5, dt); C.rotateZ(this.roll); C.fov = this.fov; C.updateProjectionMatrix(); C.updateMatrixWorld(); this.blur = damp(this.blur, blur, 6, dt);
  }
  pre(r: T.WebGLRenderer, dt: number) {
    if (this.rip) { const p = this.sim.player, C = K.place(p.s + 5, clamp(p.x, -5, 5), 0, V()); for (const k of this.sim.sk) { if (!this.rigs[k.id]) continue; const q = this.rigs[k.id].root.position, pool = k.state === 'ride' && Math.abs(k.s - p.s) < 16 ? this.pud.at(k.s, k.x) : 0; this.rip.wake(k.id, q.x, q.z, pool > 0.2 ? pool * clamp(k.v / 24, 0.08, 0.42) : 0); } this.rip.update(r, dt, C.x, C.z, U.time.value); }
    const p = this.sim.player, at = K.place(p.s + 1.2, p.x, 0.036, V()), h = K.heading(p.s + 3), g = Math.atan(K.slope(p.s + 3)), n = V(-Math.sin(h) * Math.sin(g), Math.cos(g), Math.cos(h) * Math.sin(g)); WET.uWetN.value.copy(n); this.patter?.update(U.time.value, at, n, V(Math.sin(h), Math.sin(g), -Math.cos(h))); { const c = this.camera, d = this.sun.clone().transformDirection(c.matrixWorldInverse); this.fx.water.wDir.value.set(d.x, d.y); }
    if (!this.mirror) return; let near = this.look.wet > 0.5; for (let s = p.s - 5; s < p.s + 70 && !near; s += 2.5) for (let t = -7; t <= 7; t += 1.75) if (this.pud.at(s, t) > 0.3) { near = true; break; }
    const strong = this.q.tier === 'high' || this.q.tier === 'ultra'; this.mirror.height = this.q.mirror; if (near && this.turn++ % (K.winding && !strong ? 2 : this.q.mirrorEvery) === 0) { const back = this.env.near(p.s, this.q.tier === 'lite' || (K.winding && !strong) ? 110 : this.q.tier === 'standard' ? 170 : 330); this.mirror.render(r, this.scene, this.camera, at, n); back(); } else if (!near) this.turn = 0; WET.uRefOn.value = near && this.mirror.on.value ? 1 : 0;
  }
  /** counts frames between mirror redraws; a skipped frame reuses the last picture with its own projection, so it stays in place on the road */ private turn = 0;
  /** debug / screenshots */ jump(s: number) { this.sim.player.s = s; this.sim.sk.forEach((k, i) => { if (i) k.s = s + 5 + i * 5; }); this.cam(1, true); }
  dispose() { this.gone = true; this.mirror?.dispose(); this.rip?.dispose(); this.pud.tex.dispose(); this.sky?.dispose(); this.scene.environment = null; disposeScene(this.scene); }
}
/** Frees everything a level put on the graphics chip. Shared textures (brushes, blobs) are dropped too: three uploads them again when they are next drawn. */
export function disposeScene(s: T.Scene) {
  const seen = new Set<unknown>(), drop = (x: any) => { if (x?.isTexture && !x.isRenderTargetTexture && !seen.has(x)) { seen.add(x); x.dispose(); } };
  s.traverse((o: any) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } if (o.skeleton && !seen.has(o.skeleton)) { seen.add(o.skeleton); o.skeleton.dispose(); }
    for (const m of [].concat(o.material ?? []) as any[]) if (!seen.has(m)) { seen.add(m); Object.values(m).forEach(drop); for (const u of Object.values(m.uniforms ?? {}) as any[]) drop(u?.value); m.dispose(); }
    if (o.isInstancedMesh) o.dispose(); if (o.shadow) o.shadow.dispose(); else if (o.isLight) o.dispose?.();
  }); s.clear();
}
export { xf };
