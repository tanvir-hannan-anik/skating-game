import * as T from 'three';
import { Batch, surface, xf, type AddOpts } from '../core/geo';
import { siteOf, type Site, type SiteId } from './sites';

/** Skatepark design. DOM-free: produces visual geometry, collision geometry and grind lines from the same calls. */
export interface Rail { pts: T.Vector3[]; len: number[]; total: number; kind: 'rail' | 'ledge' | 'coping'; name: string }
export const HX = 46, HZ = 30;
export const LEVEL = { low: 0.5, mid: 1.6, half: 3, high: 3.4 };
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
type Pt = [number, number];
interface Seg { pts: Pt[]; key?: string }
interface Hole { x0: number; x1: number; z0: number; z1: number }
interface Bowl { x: number; z: number; depth: number; /** half length, half width */ rx: number; rz: number; /** how deep the waist cuts in */ waist: number; color: number }

export class ParkLayout {
  vis = new Batch(); col = new Batch(); rails: Rail[] = [];
  /** rectangular openings in the slab, one per bowl */ holes: Hole[] = []; readonly site: Site;
  constructor(id: SiteId = 'golden') { this.site = siteOf(id); if (id === 'neon') this.neon(); else if (id === 'harbor') this.harbor(); else this.golden(); this.walls(); }

  solid(key: string, g: T.BufferGeometry, o: AddOpts = {}) { this.vis.add(key, g, o); this.col.add('c', g, o); }
  rail(kind: Rail['kind'], name: string, ...pts: T.Vector3[]) {
    const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.rails.push({ pts, len, total: len[len.length - 1], kind, name });
  }
  /**
   * Extruded ramp. Local +Z runs up the ramp, X is width; `segs` are profile runs of [z, y].
   * Points inside one run are smooth-shaded, separate runs meet in a crease.
   */
  ramp(key: string, m: T.Matrix4, w: number, segs: Seg[], yb = 0, sideKey = 'side') {
    let arc = 0;
    for (const s of segs) {
      const n = s.pts.length - 1, start = arc, L = [0];
      for (let i = 1; i <= n; i++) L.push(L[i - 1] + Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]));
      const g = surface(Math.max(1, Math.round(w / 4)), n, (u, v, p) => { const i = Math.round(v * n); p.set((0.5 - u) * w, s.pts[i][1], s.pts[i][0]); return [(u * w) * 0.4, (start + L[i]) * 0.4]; });
      this.solid(s.key ?? key, g, { m }); arc += L[n];
    }
    const pts = segs.flatMap((s, i) => (i ? s.pts.slice(1) : s.pts)), pos: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const sx of [-1, 1]) for (let i = 1; i < pts.length; i++) {
      const [z0, y0] = pts[i - 1], [z1, y1] = pts[i], x = (sx * w) / 2;
      if (y0 - yb < 1e-4 && y1 - yb < 1e-4) continue;
      const q = [[x, yb, z0], [x, yb, z1], [x, y1, z1], [x, y0, z0]]; if (sx > 0) q.reverse();
      quad(q[0], q[1], q[2], q[3]);
    }
    for (const [e, sgn] of [[pts[0], -1], [pts[pts.length - 1], 1]] as [Pt, number][]) if (e[1] - yb > 0.01) {
      const q = [[w / 2, yb, e[0]], [-w / 2, yb, e[0]], [-w / 2, e[1], e[0]], [w / 2, e[1], e[0]]]; if (sgn > 0) q.reverse();
      quad(q[0], q[1], q[2], q[3]);
    }
    if (pos.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); this.solid(sideKey, g, { m, uv: 0.4 }); }
  }
  arc(R: number, h: number, z0 = 0, n = 14): Pt[] { const t = Math.acos(1 - h / R); return Array.from({ length: n + 1 }, (_, i) => { const a = (t * i) / n; return [z0 + R * Math.sin(a), R * (1 - Math.cos(a))] as Pt; }); }
  /** Quarter pipe whose transition starts at (x,z); yaw 0 climbs toward +Z. */
  quarter(x: number, z: number, yaw: number, w: number, h: number, R: number, deck: number, color?: number) {
    const m = xf(x, 0, z, yaw), a = this.arc(R, h), e = a[a.length - 1];
    this.ramp('ramp', m, w, [{ pts: a }, { pts: [[e[0], h], [e[0] + deck, h]], key: 'deck' }]);
    const p = (lx: number) => V(lx, h + 0.015, e[0] + 0.005).applyMatrix4(m);
    this.vis.bar('steel', p(-w / 2), p(w / 2), 0.045, 10);
    this.rail('coping', 'Lip grind', p(-w / 2), p(w / 2));
    // painted band below the coping
    if (color !== undefined) {
      const n = a.length - 1, band = surface(1, 2, (u, v, q) => { const f = a[n - 2 + Math.round(v * 2)]; const nx = -Math.sin(Math.acos(1 - f[1] / R)), ny = 1 - f[1] / R; q.set((0.5 - u) * w, f[1] + ny * 0.008, f[0] + nx * 0.008); return [u * w * 0.4, v]; });
      this.vis.add('paint', band, { m, color });
    }
    return e[0];
  }
  box(key: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, color?: number) { this.solid(key, new T.BoxGeometry(w, h, d), { m: xf(x, y + h / 2, z, yaw), uv: 0.4, color }); }
  /** Grindable concrete ledge with steel angle on both long edges. */
  ledge(x: number, z: number, L: number, w: number, h: number, yaw: number, y = 0) {
    this.box('ledge', x, y, z, L, h, w, yaw); const m = xf(x, y, z, yaw);
    for (const s of [-1, 1]) {
      const a = V(-L / 2, h, (s * w) / 2).applyMatrix4(m), b = V(L / 2, h, (s * w) / 2).applyMatrix4(m);
      this.vis.box('steel', L + 0.01, 0.05, 0.05, { m: xf(0, h - 0.02, (s * w) / 2, 0).premultiply(m) }); this.rail('ledge', 'Ledge grind', a, b);
    }
  }
  /** Round or square metal rail on posts following a polyline. */
  metalRail(pts: T.Vector3[], name: string, o: { square?: boolean; posts?: number[]; color?: number; ground?: (p: T.Vector3) => number } = {}) {
    const col = o.color, key = col === undefined ? 'steel' : 'coated';
    for (let i = 1; i < pts.length; i++) o.square ? this.vis.beam(key, pts[i - 1], pts[i], 0.07, 0.07, { color: col }) : this.vis.bar(key, pts[i - 1], pts[i], 0.032, 10, { color: col });
    if (!o.square) for (const p of pts.slice(1, -1)) this.vis.add(key, new T.SphereGeometry(0.033, 8, 6), { m: xf(p.x, p.y, p.z), color: col });
    this.rail('rail', name, ...pts.map((p) => p.clone().setY(p.y + 0.035)));
    const r = this.rails[this.rails.length - 1];
    for (const f of o.posts ?? [0.08, 0.5, 0.92]) {
      const p = this.at(r, f * r.total).p, gy = o.ground ? o.ground(p) : 0;
      this.vis.bar(key, V(p.x, gy, p.z), V(p.x, p.y - 0.05, p.z), 0.026, 8, { color: col });
      this.vis.cyl('steel', 0.09, 0.09, 0.015, 12, { m: xf(p.x, gy + 0.01, p.z) });
    }
  }
  at(r: Rail, d: number) {
    let i = 1; while (i < r.pts.length - 1 && d > r.len[i]) i++;
    const a = r.pts[i - 1], b = r.pts[i], L = r.len[i] - r.len[i - 1], dir = b.clone().sub(a).divideScalar(L);
    return { p: a.clone().addScaledVector(dir, d - r.len[i - 1]), dir };
  }

  private golden() {
    const E = Math.PI / 2, RED = 0xc8412b, BLUE = 0x2f8fb8, YEL = 0xe2a52b;
    // --- ground slab with a rectangular opening for the bowl
    const B = { x0: -43, x1: -17, z0: 13.6, z1: 29.6 };
    const slab = (x0: number, x1: number, z0: number, z1: number) => { const nx = Math.ceil((x1 - x0) / 4), nz = Math.ceil((z1 - z0) / 4); this.solid('floor', surface(nx, nz, (u, v, p) => { p.set(x0 + (x1 - x0) * u, 0, z1 - (z1 - z0) * v); return [p.x * 0.25, -p.z * 0.25]; })); };
    slab(-HX, HX, -HZ, B.z0); slab(-HX, B.x0, B.z0, HZ); slab(B.x1, HX, B.z0, HZ); slab(B.x0, B.x1, B.z1, HZ);
    this.kidney(B, { x: -30, z: 21.6, depth: 1.9, rx: 11.6, rz: 6.6, waist: 0.26, color: BLUE });
    // --- north wall: long quarter, then a vert section that shares its deck with the high platform
    this.quarter(-16, -23.2, Math.PI, 48, 2.4, 2.9, 3.95, RED);
    this.quarter(16, -22.4, Math.PI, 16, LEVEL.high, 3.6, 4.0, BLUE);
    // --- high platform (north-east)
    const H = LEVEL.high, M = LEVEL.mid, lo = LEVEL.low;
    this.box('deck', 35, 0, -21, 22, H, 18);
    this.quarter(20.41, -17, E, 9.4, H, 3.6, 0.02, BLUE);
    // roll-in down to the plaza, then a bank up to the mid level: the park's signature flow line
    this.ramp('ramp', xf(30.4, 0, 0.6, Math.PI), 6.4, [{ pts: [[0, 0], [12.6, H]] }]);
    this.ramp('ramp', xf(31, 0, 1.6, 0), 6, [{ pts: [[0, 0], [4.4, M]] }]);
    this.ramp('ramp', xf(40, 0, -5, Math.PI), 12, [{ pts: [[0, M], [7, H]] }]);
    // --- mid platform
    this.box('deck', 40, 0, 0.5, 12, M, 11); this.box('deck', 37, 0, 13, 18, M, 14);
    this.ramp('ramp', xf(37, 0, 25, Math.PI), 18, [{ pts: [[0, lo], [5, M]] }]); // full width, so the roll-in line carries through to the south deck
    this.ramp('ramp', xf(22, 0, 17.5, E), 5, [{ pts: [[0, 0], [6, M]] }]);
    // stairs with handrail and hubbas
    const rise = M / 8, run = 0.36, z0 = 11;
    for (let i = 0; i < 8; i++) { const h = M - rise * i; if (h > 0.01 && i > 0) this.box('stair', 28 - run * (i - 0.5), 0, z0, run, h, 4); }
    for (let i = 1; i < 8; i++) this.vis.box('paint', 0.05, 0.012, 3.98, { m: xf(28 - run * i + 0.03, M - rise * i + 0.004, z0), color: YEL });
    const sx = 28 - run * 7;
    this.metalRail([V(28.7, M + 0.62, z0), V(28.1, M + 0.62, z0), V(sx - 0.1, 0.72, z0), V(sx - 0.7, 0.72, z0)], 'Handrail', { posts: [0.06, 0.36, 0.66, 0.94], color: 0x9b2f22, ground: (p) => (p.x > 28 ? M : Math.max(0, M - rise * Math.ceil((28 - p.x) / run))) });
    for (const s of [-1, 1]) {
      const z = z0 + s * 2.32, top = 0.42;
      this.ramp('ledge', xf(sx - 0.55, 0, z, E), 0.6, [{ pts: [[0, top], [0.55, top]] }, { pts: [[0.55, top], [28 - sx + 0.55, M + top]] }, { pts: [[28 - sx + 0.55, M + top], [28 - sx + 1.5, M + top]] }], 0, 'graffiti');
      for (const e of [-0.3, 0.3]) { const p = [V(sx - 0.55, top, z + e), V(sx, top, z + e), V(28, M + top, z + e), V(28.95, M + top, z + e)]; for (let i = 1; i < 4; i++) this.vis.beam('steel', p[i - 1], p[i], 0.05, 0.05); this.rail('ledge', 'Hubba grind', ...p); }
    }
    // --- low platform along the south edge
    this.box('deck', 28, 0, 27.5, 36, lo, 5); this.ramp('ramp', xf(7.4, 0, 27.5, E), 5, [{ pts: [[0, 0], [2.6, lo]] }]);
    this.vis.beam('steel', V(10, lo - 0.02, 25), V(34, lo - 0.02, 25), 0.05, 0.05); this.rail('ledge', 'Long ledge', V(10, lo, 25), V(34, lo, 25));
    // --- west half pipe, back deck banks down into the street area
    this.quarter(-40.3, -2, -E, 24, LEVEL.half, 3.2, 2.5, BLUE); this.quarter(-31, -2, E, 24, LEVEL.half, 3.2, 2, RED);
    this.ramp('ramp', xf(-15.8, 0, -2, -E), 24, [{ pts: [[0, 0], [10, LEVEL.half]] }]);
    // --- pyramid with a kinked rail
    this.pyramid(-4, -4, 6, 4, 1, 3.6);
    this.metalRail([V(-10.4, 0.5, -4), V(-7, 1.44, -4), V(-1, 1.44, -4), V(2.4, 0.5, -4)], 'Kink rail', { color: YEL, posts: [0.04, 0.27, 0.5, 0.73, 0.96], ground: (p) => Math.max(0, Math.min(1, p.x < -7 ? (p.x + 10.6) / 3.6 : p.x > -1 ? (2.6 - p.x) / 3.6 : 1)) });
    // --- launch, gap, landing table
    this.ramp('wood', xf(-15.5, 0, -14, E), 3.4, [{ pts: this.arc(4.2, 0.85, 0, 8) }], 0, 'woodside');
    this.ramp('ramp', xf(-9.3, 0, -14, E), 4, [{ pts: [[0, 0.8], [4.5, 0.8]] }, { pts: [[4.5, 0.8], [8.3, 0]] }]);
    this.rail('ledge', 'Table edge', V(-9.3, 0.8, -12), V(-4.8, 0.8, -12)); this.vis.beam('steel', V(-9.3, 0.78, -12), V(-4.8, 0.78, -12), 0.05, 0.05);
    // --- street plaza
    this.box('ledge', -2, 0, 9.5, 6.4, 0.2, 2.6); this.vis.box('paint', 6.42, 0.05, 2.62, { m: xf(-2, 0.17, 9.5), color: RED });
    this.ledge(9, 6.5, 6.5, 0.7, 0.45, 0); this.ledge(9, 10.4, 5, 1.1, 0.34, 0.0); this.ledge(-11, 9, 5, 0.6, 0.5, E * 0.86);
    this.metalRail([V(-6, 0.42, 15.4), V(2, 0.42, 15.4)], 'Flat bar', { square: true, color: RED });
    const curve = Array.from({ length: 19 }, (_, i) => { const a = Math.PI * (1.08 + (0.84 * i) / 18); return V(11 + Math.cos(a) * 5.2, 0.45, 21.6 + Math.sin(a) * 5.2); });
    this.metalRail(curve, 'Curved rail', { posts: [0.03, 0.25, 0.5, 0.75, 0.97] });
    this.metalRail([V(9, 0.8, -12.5), V(9, 0.8, -5)], 'High rail', { color: BLUE, posts: [0.05, 0.35, 0.65, 0.95] });
    const arch = Array.from({ length: 15 }, (_, i) => { const k = i / 14; return V(15, 0.12 + Math.sin(k * Math.PI) * 0.85, -13 + k * 7.5); });
    this.metalRail(arch, 'Rainbow rail', { color: RED, posts: [0.25, 0.5, 0.75] });
    this.metalRail([V(20, 0.75, -4), V(20, 0.75, -0.5), V(20, 0.3, 3.2), V(20, 0.3, 6)], 'Down rail', { posts: [0.05, 0.34, 0.72, 0.96] });
    this.box('graffiti', -3, 0, 22.8, 6, 0.85, 0.32); this.rail('ledge', 'Wall grind', V(-6, 0.85, 22.8), V(0, 0.85, 22.8)); this.vis.box('steel', 6.02, 0.05, 0.34, { m: xf(-3, 0.835, 22.8) });
    this.ramp('ramp', xf(-3, 0, 20.4, 0), 6, [{ pts: this.arc(3.4, 0.62, 0, 6) }]);
    this.ramp('wood', xf(18, 0, 13.4, Math.PI), 2.4, [{ pts: this.arc(3.6, 0.5, 0, 6) }], 0, 'woodside');
    // --- safety rails on the drop sides of the high decks
    const guard = (a: T.Vector3, b: T.Vector3) => this.guard(a, b);
    guard(V(24.1, H, -12.1), V(27, H, -12.1)); guard(V(28.1, M, 6.2), V(28.1, M, 8.3));
    guard(V(-45, LEVEL.half, 9.9), V(-43.7, LEVEL.half, 9.9)); guard(V(-45, LEVEL.half, -13.9), V(-43.7, LEVEL.half, -13.9));
  }
  /** Night park: two bowls either side of a spine, a tall wall to the north and hips in the corners. */
  private neon() {
    const E = Math.PI / 2, PINK = 0xff3d9a, CYAN = 0x25d3f2, VIO = 0x8a5cff;
    const W: Hole = { x0: -35, x1: -9, z0: -9, z1: 7 }, O: Hole = { x0: 9, x1: 35, z0: -9, z1: 7 };
    this.slab([W, O]); this.kidney(W, { x: -22, z: -1, depth: 1.9, rx: 11.6, rz: 6.6, waist: 0.24, color: PINK }); this.kidney(O, { x: 22, z: -1, depth: 1.98, rx: 11.2, rz: 7, waist: 0, color: CYAN });
    // walls: a long quarter with a taller vert section in the middle
    this.quarter(-28.5, -24.4, Math.PI, 33, 2.8, 3.2, 2.5, PINK); this.quarter(28.5, -24.4, Math.PI, 33, 2.8, 3.2, 2.5, CYAN); this.quarter(0, -23.6, Math.PI, 24, 3.6, 3.9, 2.6, VIO);
    this.quarter(-41, 0, -E, 34, 2.2, 2.7, 2.5, VIO); this.quarter(41, 0, E, 34, 2.2, 2.7, 2.5, VIO);
    // spine between the bowls: two transitions sharing one coping
    this.quarter(-2.62, -1, E, 12, 1.5, 2.4, 0.16, CYAN); this.quarter(2.62, -1, -E, 12, 1.5, 2.4, 0.16, PINK);
    // north flat: kickers over a rainbow rail
    const arch = (x: number, z: number, L: number, c: number) => this.metalRail(Array.from({ length: 15 }, (_, i) => { const k = i / 14; return V(x + (k - 0.5) * L, 0.12 + Math.sin(k * Math.PI) * 0.8, z); }), 'Rainbow rail', { color: c, posts: [0.25, 0.5, 0.75] });
    arch(-20, -15, 9, PINK); arch(20, -15, 9, CYAN); this.metalRail([V(-5, 0.45, -14.5), V(5, 0.45, -14.5)], 'Flat bar', { square: true, color: VIO });
    // south side: pyramid lines and glowing ledges
    this.pyramid(-22, 18.5, 5, 3, 0.9, 3.2); this.pyramid(22, 18.5, 5, 3, 0.9, 3.2);
    this.metalRail([V(-27.7, 0.45, 18.5), V(-24.5, 1.33, 18.5), V(-19.5, 1.33, 18.5), V(-16.3, 0.45, 18.5)], 'Kink rail', { color: CYAN, posts: [0.04, 0.3, 0.7, 0.96], ground: (p) => Math.max(0, Math.min(0.9, (5.7 - Math.abs(p.x + 22)) * 0.281)) });
    this.ledge(22, 25.6, 9, 0.7, 0.42, 0); this.ledge(-22, 25.6, 9, 0.7, 0.42, 0); this.ledge(-7.4, 14, 6, 0.6, 0.36, E); this.ledge(7.4, 14, 6, 0.6, 0.36, E);
    this.ramp('wood', xf(-36, 0, 20.5, 0), 3, [{ pts: this.arc(3.6, 0.6, 0, 6) }], 0, 'woodside'); this.ramp('wood', xf(36, 0, 20.5, 0), 3, [{ pts: this.arc(3.6, 0.6, 0, 6) }], 0, 'woodside');
  }
  /** Street plaza: a raised terrace flowing down stairs and banks into a square full of things to slide along. */
  private harbor() {
    const E = Math.PI / 2, RED = 0xd9542f, TEAL = 0x2f9c95, YEL = 0xe8b13a, M = LEVEL.mid; this.slab([]);
    // terrace along the west side, with three ways down
    this.box('deck', -38.5, 0, 0, 15, M, 60); this.ramp('ramp', xf(-25, 0, -4, -E), 9, [{ pts: [[0, 0], [6, M]] }]); this.ramp('ramp', xf(-25.6, 0, 22, -E), 12, [{ pts: [[0, 0], [5.4, M]] }]); this.ramp('ramp', xf(-25.6, 0, -23, -E), 12, [{ pts: [[0, 0], [5.4, M]] }]);
    this.stairs(-31, 7.6, 5, M, RED); this.ledge(-37, 7.6, 7, 0.8, 0.4, 0, M); this.ledge(-37.5, -14, 6, 0.8, 0.4, E, M); this.metalRail([V(-40, M + 0.42, 20), V(-34, M + 0.42, 20)], 'Terrace bar', { square: true, color: TEAL, ground: () => M });
    this.guard(V(-31.1, M, -16.6), V(-31.1, M, -8.8)); this.guard(V(-31.1, M, 11), V(-31.1, M, 15.7));
    // stepped island in the middle, skated from every side
    this.box('ledge', 0, 0, 2, 9, 0.24, 9); this.box('ledge', 0, 0.24, 2, 5, 0.3, 5); this.edges(0, 2, 4.5, 4.5, 0.24, 'Island edge'); this.edges(0, 2, 2.5, 2.5, 0.54, 'Island top');
    this.metalRail([V(-12, 0.45, -10), V(12, 0.45, -10)], 'Long rail', { color: YEL, posts: [0.03, 0.25, 0.5, 0.75, 0.97] }); this.metalRail([V(-10, 0.42, 14), V(-2, 0.42, 14)], 'Flat bar', { square: true, color: TEAL });
    for (const [x, z, L, h, y] of [[-15, 3, 7, 0.4, E], [14, 9, 8, 0.42, 0], [14, -15.5, 9, 0.38, 0], [-6, -17, 8, 0.45, 0], [4, 20.5, 10, 0.36, 0], [-14, 20.5, 6, 0.44, 0]] as const) this.ledge(x, z, L, 0.8, h, y);
    const curve = Array.from({ length: 21 }, (_, i) => { const a = Math.PI * (0.1 + (0.8 * i) / 20); return V(23 + Math.cos(a) * 6.5, 0.45, 12.5 + Math.sin(a) * 6.5); }); this.metalRail(curve, 'Wave rail', { color: RED, posts: [0.03, 0.25, 0.5, 0.75, 0.97] });
    // east: pyramid with a hubba over it, and a bank to turn round on
    this.pyramid(23, -3, 5, 5, 1, 3.6); this.quarter(40.8, 0, E, 60, 2.4, 2.9, 2.6, TEAL);
    this.ramp('ramp', xf(16, 0, 25.6, 0), 60, [{ pts: this.arc(5, 1.2, 0, 9) }, { pts: [[3.25, 1.2], [4.8, 1.2]], key: 'deck' }]); this.ramp('ramp', xf(8, 0, -25.6, Math.PI), 66, [{ pts: this.arc(5, 1.2, 0, 9) }, { pts: [[3.25, 1.2], [4.8, 1.2]], key: 'deck' }]);
    this.ramp('wood', xf(31.5, 0, -13, Math.PI), 2.6, [{ pts: this.arc(3.6, 0.55, 0, 6) }], 0, 'woodside');
  }
  /** Flight of eight steps going down toward +X from the edge at x, with a handrail in the middle and a ledge on each side. */
  private stairs(x: number, z: number, w: number, top: number, color: number) {
    const n = 8, rise = top / n, run = 0.38, foot = x + run * (n - 1);
    for (let i = 1; i < n; i++) { const h = top - rise * i; this.box('stair', x + run * (i - 0.5), 0, z, run, h, w); this.vis.box('paint', 0.05, 0.012, w - 0.02, { m: xf(x + run * i - 0.03, h + 0.004, z), color: 0xe2a52b }); }
    this.metalRail([V(x - 0.7, top + 0.6, z), V(x - 0.1, top + 0.6, z), V(foot + 0.1, 0.7, z), V(foot + 0.7, 0.7, z)], 'Handrail', { color, posts: [0.06, 0.36, 0.66, 0.94], ground: (p) => (p.x < x ? top : Math.max(0, top - rise * Math.ceil((p.x - x) / run))) });
    for (const s of [-1, 1]) {
      const zz = z + s * (w / 2 + 0.32), lip = 0.42, M = xf(foot + 0.55, 0, zz, -Math.PI / 2), L = foot + 0.55 - x;
      this.ramp('ledge', M, 0.6, [{ pts: [[0, lip], [0.55, lip]] }, { pts: [[0.55, lip], [L, top + lip]] }, { pts: [[L, top + lip], [L + 0.95, top + lip]] }], 0, 'graffiti');
      for (const e of [-0.3, 0.3]) { const p = [V(foot + 0.55, lip, zz + e), V(foot, lip, zz + e), V(x, top + lip, zz + e), V(x - 0.95, top + lip, zz + e)]; for (let i = 1; i < 4; i++) this.vis.beam('steel', p[i - 1], p[i], 0.05, 0.05); this.rail('ledge', 'Hubba grind', ...p); }
    }
  }
  /** steel edges and grind lines around a square block */
  private edges(x: number, z: number, hx: number, hz: number, y: number, name: string) { const c = [V(x - hx, y, z - hz), V(x + hx, y, z - hz), V(x + hx, y, z + hz), V(x - hx, y, z + hz)]; c.forEach((a, i) => { const b = c[(i + 1) % 4]; this.vis.beam('steel', a.clone().setY(y - 0.02), b.clone().setY(y - 0.02), 0.05, 0.05); this.rail('ledge', name, a, b); }); }
  /** Ground slab with the bowl openings left out. */
  private slab(holes: Hole[]) {
    const cut = (lo: number, hi: number, v: number[]) => [...new Set([lo, hi, ...v])].sort((a, b) => a - b), xs = cut(-HX, HX, holes.flatMap((h) => [h.x0, h.x1])), zs = cut(-HZ, HZ, holes.flatMap((h) => [h.z0, h.z1]));
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) { const x0 = xs[i - 1], x1 = xs[i], z0 = zs[j - 1], z1 = zs[j]; if (holes.some((h) => x0 >= h.x0 && x1 <= h.x1 && z0 >= h.z0 && z1 <= h.z1)) continue; this.solid('floor', surface(Math.ceil((x1 - x0) / 4), Math.ceil((z1 - z0) / 4), (u, v, p) => { p.set(x0 + (x1 - x0) * u, 0, z1 - (z1 - z0) * v); return [p.x * 0.25, -p.z * 0.25]; })); }
  }
  private guard(a: T.Vector3, b: T.Vector3) {
      const n = Math.max(1, Math.round(a.distanceTo(b) / 1.8));
      for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); this.vis.bar('coated', p, p.clone().setY(p.y + 1.05), 0.022, 6, { color: 0x24303a }); }
      for (const h of [0.4, 0.72, 1.05]) this.vis.bar('coated', a.clone().setY(a.y + h), b.clone().setY(b.y + h), 0.02, 6, { color: 0x24303a });
      const c = a.clone().add(b).multiplyScalar(0.5), d = a.distanceTo(b), along = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
      this.col.add('c', new T.BoxGeometry(along ? d : 0.06, 1.1, along ? 0.06 : d), { m: xf(c.x, a.y + 0.55, c.z) });
  }
  private walls() {
    for (const [x, z, w, d] of [[0, -HZ - 0.3, 2 * HX + 2, 0.6], [0, HZ + 0.3, 2 * HX + 2, 0.6], [-HX - 0.3, 0, 0.6, 2 * HZ + 2], [HX + 0.3, 0, 0.6, 2 * HZ + 2]]) this.col.add('c', new T.BoxGeometry(w, 14, d), { m: xf(x, 6, z) });
  }

  private pyramid(cx: number, cz: number, w: number, d: number, h: number, L: number) {
    const a = w / 2, b = d / 2, A = a + L, C = b + L;
    const face = (key: string, ...p: number[][]) => { const g = new T.BufferGeometry(); const [q0, q1, q2, q3] = p; g.setAttribute('position', new T.Float32BufferAttribute([...q0, ...q1, ...q2, ...q0, ...q2, ...q3], 3)); g.computeVertexNormals(); this.solid(key, g, { m: xf(cx, 0, cz), uv: 0.4 }); };
    face('ramp', [-A, 0, C], [A, 0, C], [a, h, b], [-a, h, b]); face('ramp', [A, 0, -C], [-A, 0, -C], [-a, h, -b], [a, h, -b]);
    face('ramp', [A, 0, C], [A, 0, -C], [a, h, -b], [a, h, b]); face('ramp', [-A, 0, -C], [-A, 0, C], [-a, h, b], [-a, h, -b]);
    face('deck', [-a, h, b], [a, h, b], [a, h, -b], [-a, h, -b]);
  }

  /** Sunken kidney bowl: a radial mesh from the slab opening, over the lip, down the transition to the flat. */
  private kidney(B: Hole, o: Bowl) {
    this.holes.push(B); const { x, z, depth } = o, N = 112, R = 2.15, tm = Math.acos(1 - depth / R), K = 14, D = R * Math.sin(tm);
    const lipR = (a: number) => { const c = Math.cos(a), s = Math.sin(a), e = 1 / Math.sqrt((c / o.rx) ** 2 + (s / o.rz) ** 2); return e * (1 - o.waist * Math.exp(-(((a + Math.PI / 2) / 0.62) ** 2))); };
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const lip = (i: number) => { const a = wrap(-(i / N) * Math.PI * 2), r = lipR(a); return V(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); };
    const inward = (i: number) => { const t = lip(i + 0.5).sub(lip(i - 0.5)); return V(-t.z, 0, t.x).normalize().multiplyScalar(1); };
    const L = Array.from({ length: N + 1 }, (_, i) => lip(i)), I = Array.from({ length: N + 1 }, (_, i) => { const n = inward(i); return n.dot(V(x, 0, z).sub(lip(i))) < 0 ? n.negate() : n; });
    // slab between the lip and the rectangular opening
    this.solid('floor', surface(N, 1, (u, v, p) => {
      const l = L[Math.round(u * N)]; if (v > 0.5) p.copy(l); else { const dx = l.x - x, dz = l.z - z, k = Math.min(dx > 0 ? (B.x1 - x) / dx : dx < 0 ? (B.x0 - x) / dx : 1e9, dz > 0 ? (B.z1 - z) / dz : dz < 0 ? (B.z0 - z) / dz : 1e9); p.set(x + dx * k, 0, z + dz * k); }
      return [p.x * 0.25, -p.z * 0.25];
    }));
    // corner fillers (the radial projection cuts the rectangle's corners)
    for (const [cx, cz] of [[B.x0, B.z0], [B.x1, B.z0], [B.x0, B.z1], [B.x1, B.z1]]) {
      const ps = L.map((l) => { const dx = l.x - x, dz = l.z - z, k = Math.min(dx > 0 ? (B.x1 - x) / dx : dx < 0 ? (B.x0 - x) / dx : 1e9, dz > 0 ? (B.z1 - z) / dz : dz < 0 ? (B.z0 - z) / dz : 1e9); return V(x + dx * k, 0, z + dz * k); });
      for (let i = 0; i < N; i++) { const a = ps[i], b = ps[i + 1], onA = Math.abs(a.x - cx) < 1e-3, onB = Math.abs(b.z - cz) < 1e-3, onA2 = Math.abs(a.z - cz) < 1e-3, onB2 = Math.abs(b.x - cx) < 1e-3; if ((onA && onB && !onA2) || (onA2 && onB2 && !onA)) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([a.x, 0, a.z, cx, 0, cz, b.x, 0, b.z], 3)); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setAttribute('position', new T.Float32BufferAttribute([b.x, 0, b.z, cx, 0, cz, a.x, 0, a.z], 3)); g.computeVertexNormals(); } this.solid('floor', g, { uv: 0.25 }); } }
    }
    this.solid('bowl', surface(N, K, (u, v, p) => { const i = Math.round(u * N), a = tm * (1 - v), l = L[i], n = I[i], d = D - R * Math.sin(a); p.set(l.x + n.x * d, -depth + R * (1 - Math.cos(a)), l.z + n.z * d); return [(i / N) * 22, (tm - a) * R * 0.4]; }));
    this.solid('bowl', surface(N, 4, (u, v, p) => { const i = Math.round(u * N), l = L[i], n = I[i]; p.set(l.x + n.x * D, 0, l.z + n.z * D).lerp(V(x, 0, z), v * 0.999); p.y = -depth; return [p.x * 0.4, -p.z * 0.4]; }));
    const cp = L.map((l) => l.clone().setY(0.012));
    for (let i = 1; i <= N; i++) this.vis.bar('steel', cp[i - 1], cp[i], 0.045, 7);
    this.vis.add('paint', surface(N, 1, (u, v, p) => { const i = Math.round(u * N); p.copy(L[i]).addScaledVector(I[i], -0.05 - 0.32 * (1 - v)); p.y = 0.006; return [u * 40, v]; }), { color: o.color });
    this.rail('coping', 'Pool coping', ...cp);
  }
}
