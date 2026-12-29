import * as T from 'three';
import type { Sound } from '../core/audio';
import { clamp, lerp, smooth } from '../core/noise';
import { E, KERB, P } from './grid';
import { headspin, place, pushup, sit, stand, walk, type Actor, type Who } from './people';
import type { Town } from './town';
/** The two short films. A film is a list of shots; each knows where the camera is, who speaks and what everybody does. Timing follows the recorded lines. */
export interface Line { id: string; who: Who; text: string; len: number; horn?: boolean }
const L = (id: string, who: Who, len: number, text: string, horn = false): Line => ({ id, who, len, text, horn });
export const LINES: Record<string, Line> = Object.fromEntries([
  L('dre1', 'dre', 2.7, 'Golden hour, baby. Best light in the whole city.'), L('jo1', 'jo', 2.8, 'You said that yesterday. And then you ate concrete.'), L('dre2', 'dre', 0.8, 'That was art.'),
  L('milo1', 'milo', 1.5, 'Ninety-eight... ninety-nine...'), L('remi1', 'remi', 1.8, 'You started at ninety-five, Milo.'), L('koko1', 'koko', 2.2, 'Is everybody else spinning, or is it just me?'),
  L('ty1', 'ty', 4.0, "They're tearing this place down next week. Glass towers, all of it."), L('cass1', 'cass', 3.7, 'Then tonight we ride it end to end. Every street, till sunrise.'), L('jo2', 'jo', 1.4, 'Wait. Do you hear that?'),
  L('cop1', 'cop', 2.5, 'This is the police! Step away from the boards!', true), L('dre3', 'dre', 1.3, "Yeah... that's not happening."), L('cass2', 'cass', 2.3, "Go, go, go! Don't stop, and don't look back!"), L('up1', 'jo', 1.1, 'Get up! Come on, move!'), L('cop2', 'cop', 2.3, 'End of the line, kid. Nice run, though.'), L('cop3', 'cop2', 1.9, 'Unit twelve. We got one.'),
].map((l) => [l.id, l]));
export const voiceUrl = (id: string) => `/assets/city/voice/${id}.mp3`;
interface Shot { len: number; say?: [number, string][]; /** k 0..1 through the shot, t seconds into it */ cam: (k: number, t: number) => { at: T.Vector3; look: T.Vector3; fov: number }; act: (t: number, film: number) => void; siren?: number; cut?: boolean }
export interface Stage { actors: Map<Who, Actor>; town: Town; snd: Sound; caption(who: string, text: string): void; /** 0 clear, 1 black */ fade(k: number): void }
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z), mixV = (a: T.Vector3, b: T.Vector3, k: number) => a.clone().lerp(b, k), seat = KERB + 0.42, face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
export class Film {
  t = 0; done = false; private at = 0; private from = 0; private said = new Set<string>(); private voice?: { level(): number; stop(): void }; private who?: Who; private until = 0; readonly cam = { at: V(0, 5, 0), look: V(0, 0, 0), fov: 50 };
  constructor(private s: Stage, private shots: Shot[], private portrait: () => boolean) {}
  get length() { return this.shots.reduce((a, b) => a + b.len, 0); }
  /** how open the speaker's mouth is */ talking(w: Who) { return this.who === w && this.t < this.until ? this.voice?.level() || 0.35 + 0.35 * Math.sin(this.t * 17) * Math.sin(this.t * 7.3) : 0; }
  update(dt: number) {
    if (this.done) return; this.t += dt; while (this.t - this.from >= this.shots[this.at].len) { this.from += this.shots[this.at].len; if (++this.at >= this.shots.length) { this.finish(); return; } }
    const q = this.shots[this.at], t = this.t - this.from, k = t / q.len; for (const [when, id] of q.say ?? []) { const key = `${this.at}:${id}`; if (t < when || this.said.has(key)) continue; this.said.add(key); const l = LINES[id]; this.voice?.stop(); this.voice = this.s.snd.say(voiceUrl(id), l.horn); this.who = l.who; this.until = this.t + l.len; this.s.caption(l.who, l.text); } if (this.who && this.t > this.until + 0.35) { this.who = undefined; this.s.caption('', ''); }
    q.act(t, this.t); for (const a of this.s.actors.values()) { if (!a.rig.root.visible) continue; a.pose.talk = this.talking(a.who); place(a, dt); } this.s.snd.siren(q.siren ?? 0); const c = q.cam(k, t); this.cam.at.copy(c.at); this.cam.look.copy(c.look); this.cam.fov = c.fov * (this.portrait() ? 1.32 : 1); this.s.fade(this.at === 0 && t < 1 ? 1 - t : 0);
  }
  finish() { if (this.done) return; this.done = true; this.voice?.stop(); this.s.caption('', ''); this.s.fade(0); }
}
/** Under the railway, last light. */
export function opening(s: Stage, start: { x: number; z: number }, lead: Who, portrait: () => boolean): Film {
  const A = (w: Who) => s.actors.get(w)!, put = (w: Who, x: number, z: number, yaw: number, y = KERB) => { const a = A(w); a.x = x; a.y = y; a.z = z; a.yaw = yaw; a.rig.root.visible = true; return a; }, free = (w: Who, f: any) => { A(w).pose.free = f; };
  const ride = (w: Who, x: number, z: number, yaw: number, speed: number, o: any = {}) => { const a = put(w, x, z, yaw, o.y ?? KERB); Object.assign(a.pose, { free: null, speed, steer: o.steer ?? 0, lean: o.lean ?? 0, crouch: o.crouch ?? 0.25, pushT: o.pushT ?? -1, air: !!o.air, airT: o.airT ?? 0, vy: o.vy ?? 0, flipT: o.flipT ?? -1 }); };
  const jump = (t: number, t0: number) => { const u = t - t0; return u > 0 && u < 0.86 ? { air: true, airT: u, vy: 4.6 - 10.5 * u, y: KERB + 4.6 * u - 5.25 * u * u, flipT: u > 0.12 && u < 0.62 ? (u - 0.12) / 0.5 : -1 } : {}; }, L1 = 37;
  /** everybody's place while nothing special happens */
  const idle = (f: number, x: Partial<Record<Who, () => void>> = {}) => {
    const T0: Record<string, () => void> = { koko: () => { put('koko', 29.6, 30.4, f * 7.5); free('koko', headspin(f)); }, jo: () => { put('jo', L1 - 0.12, 41, -Math.PI / 2 - 0.25); free('jo', sit(f, seat - KERB, s2('jo'), 1)); }, remi: () => { put('remi', L1 - 0.12, 43.1, -Math.PI / 2 - 0.05); free('remi', sit(f + 3, seat - KERB, s2('remi'))); }, milo: () => { put('milo', 31.5, 36.5, -Math.PI / 2 - 0.5); free('milo', pushup(f, 1)); }, dre: () => { put('dre', 22.6, 40.4, face(22.6, 40.4, 33, 41)); free('dre', stand(f, s2('dre') || 0.15)); }, ty: () => { put('ty', 19.4, 39.2, face(19.4, 39.2, 22, 43)); free('ty', stand(f + 5, s2('ty'), { arms: s2('ty') ? undefined : 'crossed' })); }, cass: () => { put('cass', 20.6, 43.4, face(20.6, 43.4, 22, 38)); free('cass', stand(f + 2, s2('cass'), { arms: s2('cass') ? undefined : 'board' })); } };
    for (const [w, go] of Object.entries(T0)) (x[w as Who] ?? go)();
  }; const s2 = (w: Who) => (film.talking(w) > 0 ? 1 : 0);
  const cops = (d: number, on = true, v = 9) => { s.town.police = [0, 1, 2].map((i) => ({ x: [4, 1.7, 5.9][i], z: d + [0, 8.5, 15][i], yaw: Math.PI, on, v })); };
  const rider = (w: Who, f: number, dt = 0) => { void dt; const order = (['cass', 'dre', 'jo', 'milo', 'ty', 'remi', 'koko'] as Who[]).filter((q) => q !== lead), i = order.indexOf(w); return w === lead ? { x: start.x, z: start.z } : { x: [6.15, 1.95, 4.4, 5.6, 2.6, 3.6][i], z: start.z - [7, 10, 13, 9, 7.6, 16.5][i] - Math.sin(f * 1.3 + i) * 0.4 }; };
  const shots: Shot[] = [
    { len: 6.4, act: (t, f) => { cops(400, false); idle(f, { cass: () => ride('cass', 30 - t * 2.2, 52 + Math.sin(t) * 2, -Math.PI / 2, 5, { pushT: (t % 1.4) / 0.8 < 1 ? (t % 1.4) / 0.8 : -1 }), dre: () => ride('dre', 16 + t * 2, 50, Math.PI / 2, 5) }); }, cam: (k) => { const e = smooth(0, 1, k); return { at: V(lerp(-26, 13.4, e), lerp(40, 3.1, e), lerp(118, 60, e)), look: V(lerp(16, 25, e), lerp(16, 1.7, e), lerp(20, 34, e)), fov: lerp(54, 46, e) }; } },
    { len: 1.3 + LINES.dre1.len + 0.5, say: [[1.3, 'dre1']], act: (t, f) => { const x = 13.5 + t * 4.3, j = jump(t, 1.05); idle(f, { dre: () => ride('dre', x, 47.4, Math.PI / 2, 6.5, { crouch: t < 1.05 ? 0.25 + 0.4 * smooth(0.6, 1, t) : 0.2, ...j }), cass: () => ride('cass', x - 3.4, 49.2, Math.PI / 2, 6.5, { pushT: (t % 1.3) / 0.8 < 1 ? (t % 1.3) / 0.8 : -1 }) }); }, cam: (_k, t) => ({ at: V(16.4 + t * 3.9, 0.62, 52.4), look: V(13.2 + t * 4.3, 1.25, 47.6), fov: 44 }) },
    { len: LINES.jo1.len + LINES.dre2.len + 1.3, say: [[0.3, 'jo1'], [LINES.jo1.len + 0.65, 'dre2']], act: (_t, f) => idle(f), cam: (k, t) => (t < LINES.jo1.len + 0.5 ? { at: V(33.6 - k * 0.5, 1.2, 40.1), look: V(37, 1.12, 41.9), fov: 38 } : { at: V(24.9, 1.62, 39.6), look: V(22.5, 1.56, 40.5), fov: 36 }) },
    { len: LINES.milo1.len + LINES.remi1.len + 0.9, say: [[0.25, 'milo1'], [LINES.milo1.len + 0.45, 'remi1']], act: (_t, f) => idle(f), cam: (_k, t) => (t < LINES.milo1.len + 0.35 ? { at: V(28.3, 0.42, 37.9 - t * 0.12), look: V(31.4, 0.5, 36.6), fov: 38 } : { at: V(34.6, 1.25, 44.5), look: V(37, 1.2, 43), fov: 34 }) },
    { len: LINES.koko1.len + 1.5, say: [[0.9, 'koko1']], act: (_t, f) => idle(f), cam: (_k, t) => { const a = -0.5 + t * 0.3; return { at: V(29.6 + Math.sin(a) * 3.3, 0.55 + t * 0.07, 30.4 + Math.cos(a) * 3.3), look: V(29.6, 0.86, 30.4), fov: 42 }; } },
    { len: LINES.ty1.len + LINES.cass1.len + 1.1, say: [[0.3, 'ty1'], [LINES.ty1.len + 0.6, 'cass1']], act: (_t, f) => idle(f), cam: (_k, t) => (t < LINES.ty1.len + 0.45 ? { at: V(21.5 - t * 0.05, 1.66, 41.3), look: V(19.3, 1.58, 39.1), fov: 40 } : { at: V(21.7, 1.55, 40.9 + (t - LINES.ty1.len) * 0.06), look: V(20.5, 1.56, 43.4), fov: 36 }) },
    { len: LINES.jo2.len + 1.4, siren: 0.35, say: [[0.35, 'jo2']], act: (t, f) => { cops(190 - t * 6, true); idle(f, { jo: () => { put('jo', L1 - 0.55, 41, -Math.PI / 2 - 0.25); const g = stand(f, 0, { look: 1.1 * smooth(0, 0.6, t) }); g.hip[1] = lerp(0.7, 0.94, smooth(0, 0.7, t)); free('jo', g); } }); }, cam: (k) => ({ at: V(34.3, 1.5, 40.2), look: V(36.4, lerp(1.35, 1.6, k), 41), fov: 34 }) },
    { len: LINES.cop1.len + 1.1, siren: 0.8, say: [[0.7, 'cop1']], act: (t, f) => { cops(128 - t * 13, true, 13); idle(f); }, cam: (k) => ({ at: V(8.4, lerp(0.7, 1.1, k), 80), look: V(4, 1.6, 104), fov: lerp(40, 34, k) }) },
    { len: LINES.dre3.len + 0.6, siren: 0.75, say: [[0.2, 'dre3']], act: (_t, f) => { cops(96, true, 0); idle(f, { dre: () => { put('dre', 22.6, 40.4, face(22.6, 40.4, 6, 62)); free('dre', stand(f, s2('dre'))); }, koko: () => { put('koko', 29.6, 30.4, -0.9); free('koko', stand(f + 1, 0, { arms: 'hips' })); } }); }, cam: (k) => ({ at: V(20.4, 1.52, 43.1 - k * 0.3), look: V(22.8, 1.58, 40.1), fov: 38 }) },
    { len: Math.max(3.9, LINES.cass2.len + 0.9), siren: 0.95, say: [[0.25, 'cass2']], act: (t, f) => { const go = t * 9; cops(start.z + 27 - t * 2.4, true, 9); for (const w of s.actors.keys()) if (w !== 'cop' && w !== 'cop2') { const q = rider(w, f); ride(w, q.x, q.z, Math.PI, 9, { y: 0, crouch: 0.35, pushT: ((t + q.x) % 1.1) / 0.75 < 1 ? ((t + q.x) % 1.1) / 0.75 : -1, lean: 0.12 * Math.sin(f * 2 + q.x) }); } void go; }, cam: (k) => { const e = smooth(0.32, 1, k), a = lerp(0.25, Math.PI, e), R = lerp(4.7, 3.6, e); return { at: V(start.x - 1.4 * (1 - e) + Math.sin(a) * R * 0.75, lerp(0.85, 1.75, e), start.z - Math.cos(a) * R), look: mixV(V(start.x - 0.8, 1.1, start.z + 6), V(start.x, 1.15, start.z - 8), e), fov: lerp(44, 62, e) }; } },
  ];
  const film: Film = new Film(s, shots, portrait); return film;
}
/** Caught: cuffed, walked to the car, driven off, the board left behind. `f` is the direction of the street, `o` a clear spot on it. */
export function arrest(s: Stage, lead: Who, o: { x: number; z: number; yaw: number }, portrait: () => boolean): Film {
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), rx = -fz, rz = fx, at = (a: number, b: number, y = 0) => V(o.x + fx * a + rx * b, y, o.z + fz * a + rz * b), me = s.actors.get(lead)!, c1 = s.actors.get('cop')!, c2 = s.actors.get('cop2')!; for (const a of s.actors.values()) a.rig.root.visible = [me, c1, c2].includes(a);
  const put = (a: Actor, p: T.Vector3, yaw: number, free: any) => { a.x = p.x; a.y = 0; a.z = p.z; a.yaw = yaw; Object.assign(a.pose, { free, bailT: -1, speed: 0, pushT: -1, air: false, flipT: -1, shuvT: -1, grab: false, steer: 0, lean: 0 }); }, cars = (away = 0) => { const p = at(6.2 + away, 0.4), q = at(-9.5, -2.2); s.town.police = [{ x: p.x, z: p.z, yaw: o.yaw + 0.42 * smooth(4, 0, away), on: true, v: away ? 8 : 0 }, { x: q.x, z: q.z, yaw: o.yaw + 0.2, on: true, v: 0 }]; }, board = [0.9, 0.02, 0.4, 1.1, 0, 0];
  const shots: Shot[] = [
    { len: 2.7, siren: 0.45, act: (t) => { cars(); put(me, at(0, 0), o.yaw, { ...stand(t, 0, { arms: 'cuffed' }), head: [0.2, 0.5, 0], board }); put(c1, at(-0.34, 0.66), o.yaw - 0.45, { ...stand(t + 1, 0), L: [0.05, 0.98, 0.42], R: [-0.16, 0.98, 0.42], board: null }); put(c2, at(3.4, 2.3), o.yaw + Math.PI + 0.7, { ...stand(t + 4, 0, { arms: 'hips' }), board: null }); }, cam: (k) => ({ at: at(3.6 - k * 0.5, -2.2, 0.75), look: at(-0.2, 0.2, 1.12), fov: 42 }) },
    { len: Math.max(3.6, LINES.cop2.len + 0.8), siren: 0.25, say: [[0.35, 'cop2']], act: (t) => { cars(); const d = Math.min(4.1, t * 1.15), w = d < 4.1 ? 1 : 0; put(me, at(d, 0.1 + d * 0.32), o.yaw - 0.1, walk(t, w, 'cuffed')); put(c1, at(d - 0.3, 0.78 + d * 0.32), o.yaw - 0.1, { ...walk(t + 0.5, w, 'hold') }); put(c2, at(3.6, 3.3), o.yaw + Math.PI + 1, { ...stand(t + 4, 0), board: null }); }, cam: (_k, t) => ({ at: at(4.9 + t * 0.32, -1.9, 1.35), look: at(Math.min(4.1, t * 1.15), 0.5, 1.32), fov: 40 }) },
    { len: Math.max(4.4, LINES.cop3.len + 2.4), siren: 0.5, say: [[0.4, 'cop3']], act: (t) => { cars(Math.max(0, t - 1.4) ** 2 * 1.9); put(me, at(0, 0), o.yaw, null); me.rig.root.visible = t < 0.05; c1.rig.root.visible = false; put(c2, at(1.2, 2.6), o.yaw + 0.2, { ...stand(t, 0), L: [0.12, 1.42, 0.16], board: [-0.9, 0.02, 0.7, 1.1, 0, 0] }); const q = s.town.extra; q.length = 0; }, cam: (k) => ({ at: at(-2.9 - k * 0.5, 1.3, 0.42), look: at(8, 0.9, 1.3), fov: 46 }) },
  ];
  return new Film(s, shots, portrait);
}
export { E, P, clamp };
