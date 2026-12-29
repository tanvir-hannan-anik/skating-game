import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { ParkLayout, HX, HZ, LEVEL } from '../src/park/layout';
import { SITES } from '../src/park/sites';
import { ParkSkater, ParkWorld, type PkInput } from '../src/park/physics';
const W = new ParkWorld(new ParkLayout()), N: PkInput = { steer: 0, push: false, brake: false, jump: false, flip: false, shuv: false, grab: false };
const sk = (x: number, z: number, yaw: number, v = 0) => { const s = new ParkSkater(W, x, z, yaw); s.v = v; return s; };
const E = Math.PI / 2; // yaw: 0 → -Z, +E → +X, -E → -X, PI → +Z
const run = (s: ParkSkater, sec: number, i: Partial<PkInput> | ((t: number) => Partial<PkInput>), cb?: (t: number) => void) => { for (let t = 0; t < sec; t += 1 / 120) { s.step(1 / 120, { ...N, ...(typeof i === 'function' ? i(t) : i) }); cb?.(t); } };

describe.each(SITES.map((s) => s.id))('park geometry: %s', (id) => {
  const W = new ParkWorld(new ParkLayout(id));
  it('has solid ground under every point (no holes)', () => {
    const bad: string[] = [];
    for (let x = -HX + 0.31; x < HX; x += 0.47) for (let z = -HZ + 0.33; z < HZ; z += 0.47) { const h = W.cast(new T.Vector3(x, 5.8, z), new T.Vector3(0, -1, 0), 12); if (!h || h.point.y < -2) bad.push(`${x.toFixed(1)},${z.toFixed(1)}`); }
    expect(bad.slice(0, 8)).toEqual([]);
  });
  it('visual surfaces face up where they are skated on', () => { const g = W.layout.vis.merged(); for (const k of ['floor', 'deck']) { const n = g.get(k)!.attributes.normal; let down = 0; for (let i = 0; i < n.count; i++) if (n.getY(i) < -0.5) down++; if (k === 'floor') expect(down).toBe(0); } for (const k of ['ramp', 'bowl', 'wood']) { if (!g.has(k)) continue; const n = g.get(k)!.attributes.normal; let down = 0; for (let i = 0; i < n.count; i++) if (n.getY(i) < -0.02) down++; expect([k, down]).toEqual([k, 0]); } });
});
describe('riding', () => {
  it('pushes to cruising speed on the flat', () => { const s = sk(-14, 4.8, E); run(s, 3, { push: true }); expect(s.v).toBeGreaterThan(5.5); });
  it('climbs the banks onto the mid platform', () => { const s = sk(16, 17.5, E, 8); let top = 0; run(s, 2.2, { push: true }, () => (top = Math.max(top, s.pos.y))); expect(top).toBeGreaterThan(LEVEL.mid - 0.05); expect(s.mode).not.toBe('bail'); });
  it('rolls down the roll-in, carries up the bank', () => { const s = sk(30.5, -14, Math.PI, 2); let maxV = 0, y = 0; run(s, 5.5, {}, () => { maxV = Math.max(maxV, s.speed); if (s.pos.z > 3) y = Math.max(y, s.pos.y); }); expect(maxV).toBeGreaterThan(6.5); expect(y).toBeGreaterThan(1.4); });
  it('the opening line from the spawn flows down to the south deck without a crash', () => { const s = sk(30.4, -15.5, Math.PI); let z = -99, bail = false; run(s, 9, () => ({ push: s.pos.z < 15, brake: s.pos.z > 24 }), () => { z = Math.max(z, s.pos.z); bail ||= s.mode === 'bail'; }); expect(z).toBeGreaterThan(24); expect(bail).toBe(false); });
  it('airs out of the half pipe and lands back in it', () => {
    const s = sk(-35.5, -2, E, 9.2); let air = 0, bails = 0, lands = 0; run(s, 14, { push: true }, () => { if (s.pos.y > 3.05 && s.mode === 'air') air++; for (const e of s.ev) { if (e.t === 'bail') bails++; if (e.t === 'land') lands++; } });
    expect(air).toBeGreaterThan(20); expect(lands).toBeGreaterThan(2); expect(bails).toBe(0); expect(s.pos.x).toBeLessThan(-26);
  });
  it('carves the bowl without falling through', () => { const s = sk(-37, 21.6, E, 7); let lo = 0; run(s, 8, (t) => ({ push: true, steer: Math.sin(t) * 0.4 }), () => (lo = Math.min(lo, s.pos.y))); expect(lo).toBeLessThan(-1.8); expect(lo).toBeGreaterThan(-2); });
  it('drops down the stairs, and stumbles rather than falls when ridden into them', () => { const a = sk(31, 10.2, -E, 5.5); run(a, 1.6, {}); expect(a.pos.y).toBeLessThan(0.05); const b = sk(22, 10.2, E, 6); let fell = false; let saved = false; run(b, 1.2, {}, () => { fell ||= b.mode === 'bail'; saved ||= b.ev.some((e) => e.t === 'save'); }); expect(fell).toBe(false); expect(saved).toBe(true); });
  it('ollies onto and grinds the flat bar', () => { const s = sk(-10, 15.4, E, 7); let g = 0; run(s, 2, (t) => ({ jump: t < 0.3 }), () => { if (s.mode === 'grind') g++; }); expect(g).toBeGreaterThan(40); });
  it('steering through a jump, and hitting a wall at riding speed, never end in a fall', () => {
    for (const steer of [-1, -0.6, 0.6, 1]) { const s = sk(-14, 4.8, E, 7); let f = false; run(s, 2, (t) => ({ jump: t < 0.4, steer: t > 0.3 ? steer : 0 }), () => (f ||= s.mode === 'bail')); expect(f).toBe(false); }
    const w = sk(20, 22.6, -E, 8); let f = false; run(w, 3, { push: true }, () => (f ||= w.mode === 'bail')); expect(f).toBe(false);
  });
  it('scores a landed kickflip and bails one started right above the ground', () => {
    const a = sk(-14, 4.8, E, 6); run(a, 4, (t) => ({ jump: t < 0.45, flip: t > 0.5 && t < 0.55 })); expect(a.score).toBeGreaterThan(200);
    const b = sk(-14, 4.8, E, 6); let f = false; run(b, 2, (t) => ({ jump: t < 0.45, flip: b.mode === 'air' && b.vel.y < -3.6 }), () => (f ||= b.mode === 'bail')); expect(f).toBe(true);
  });
});
describe('fuzz', () => {
  for (const { id, spawn } of SITES) for (const seed of [1, 2, 3]) it(`never escapes ${id} or breaks (seed ${seed})`, () => {
    const s = new ParkSkater(new ParkWorld(new ParkLayout(id)), ...spawn);
    let q = seed * 7919; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; let bail = 0, resp = 0, prev = new T.Vector3(), modes: Record<string, number> = {}; let i = N;
    for (let n = 0; n < 60 * 240; n++) { if (n % 24 === 0) i = { steer: r() < 0.5 ? 0 : r() * 2 - 1, push: r() > 0.25, brake: r() > 0.95, jump: r() > 0.6, flip: r() > 0.85, shuv: r() > 0.9, grab: r() > 0.85 };
      prev.copy(s.pos); s.step(1 / 60, i); modes[s.mode] = (modes[s.mode] ?? 0) + 1; for (const e of s.ev) if (e.t === 'bail') bail++;
      const j = s.pos.distanceTo(prev); if (j > 0.9) resp++; expect(Number.isFinite(s.pos.x + s.v)).toBe(true); expect(s.pos.y).toBeGreaterThan(-2.2); expect(s.pos.y).toBeLessThan(9); expect(Math.abs(s.fwd.length() - 1)).toBeLessThan(1e-3); }
    console.log('fuzz', seed, 'bails', bail, 'teleports', resp, JSON.stringify(modes), 'score', s.score); expect(resp).toBeLessThan(30);
  });
});
