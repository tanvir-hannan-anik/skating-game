import { describe, expect, it } from 'vitest';
import { E, P, R, across, cell, near } from '../src/city/grid';
import { CitySim, IDLE, carPos } from '../src/city/sim';
import { Police } from '../src/city/police';
import { streetName, whereIs } from '../src/city/names';
import { jac, pose, shift, toPlan, toWorld, yawToPlan, yawToWorld } from '../src/city/warp';

describe('winding streets', () => {
  it('leaves the meeting place alone, so the opening film fits', () => { for (const [x, z] of [[4, 62], [24, 17], [30, 40], [37, 41], [4, 80]]) expect(shift(x, z)).toEqual([0, 0]); });
  it('can always be undone and never folds over', () => { for (let x = -4000; x < 4000; x += 157) for (let z = -4000; z < 4000; z += 163) { const p = toPlan(...toWorld(x, z)); expect(Math.hypot(p[0] - x, p[1] - z)).toBeLessThan(0.002); const [a, b, c, d] = jac(x, z); expect(a * d - b * c).toBeGreaterThan(0.55); } });
  it('turns headings there and back', () => { for (let k = 0; k < 200; k++) { const x = k * 37 - 3000, z = k * 53 - 2000, y = (k % 13) - 6; expect(Math.cos(yawToPlan(x, z, yawToWorld(x, z, y)) - y)).toBeGreaterThan(0.99999); } });
  it('really bends the streets, and keeps every road wide enough for two cars', () => { const at = [0, 1, 2, 3, 4, 5].map((k) => pose(5 * P, -300 - k * P, 0).yaw); expect(Math.max(...at) - Math.min(...at)).toBeGreaterThan(0.15); for (let x = -3000; x < 3000; x += 91) for (let z = -3000; z < 3000; z += 97) expect(across('z', x, z) * R * 2).toBeGreaterThan(8.5); });
  it('gives every block its own alleys: houses never overlap, never stand on the pavement, and lanes are wide enough to skate', () => {
    let lanes = 0, blocks = 0; const themes = new Set<string>(), shapes = new Set<string>(); for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) { const c = cell(i, j); themes.add(c.theme); if (c.kind !== 'towers') continue; blocks++; shapes.add(c.b.map((b) => `${b.w.toFixed(1)}x${b.d.toFixed(1)}`).join()); let has = false;
      c.b.forEach((a, n) => { expect(a.x - a.w / 2).toBeGreaterThan(i * P + E - 0.01); expect(a.x + a.w / 2).toBeLessThan(i * P + P - E + 0.01); for (const b of c.b.slice(n + 1)) { const gx = Math.abs(a.x - b.x) - (a.w + b.w) / 2, gz = Math.abs(a.z - b.z) - (a.d + b.d) / 2, g = Math.max(gx, gz); expect(g).toBeGreaterThan(-0.01); if (g > 0.01 && Math.min(gx, gz) < -0.01) { expect(g).toBeGreaterThan(4.3); has = true; } } }); if (has) lanes++; }
    expect(themes.size).toBe(5); expect(lanes / blocks).toBeGreaterThan(0.75); expect(shapes.size).toBeGreaterThan(blocks * 0.75);
  });
  it('names streets the same every time', () => { expect(streetName('z', 0)).toBe('Ember Ave'); expect(streetName('x', 5)).toBe(streetName('x', 5)); expect(whereIs(P / 2, P / 2 + 1, 0)).toMatch(/^Alley off/); });
});
describe('solid things stay solid', () => {
  const inside = (s: CitySim) => { let hit = false; near(s.p.x, s.p.z, (c) => { for (const q of c.solids) if (q.t === 'wall' && s.p.y < q.h - 0.3 && s.p.x > q.x0 && s.p.x < q.x1 && s.p.z > q.z0 && s.p.z < q.z1) hit = true; }, 3); return hit; };
  it('stops a falling rider at the wall', () => { let falls = 0; for (let k = 0; k < 40; k++) { const s = new CitySim(k + 1, 0), b = cell(2 + (k % 5), -4 - (k % 7)).b[0]; if (!b) continue; Object.assign(s.p, { x: b.x + b.w * 0.2, z: b.z - b.d / 2 - 1.2, yaw: (k % 9) * 0.08 - 0.3, v: 12, state: 'down', downT: 0, y: 0.15 }); falls++; for (let n = 0; n < 150; n++) { s.step(1 / 60, IDLE); expect(inside(s)).toBe(false); } } expect(falls).toBeGreaterThan(15); });
  it('keeps a rider who steers at random out of every wall', () => { for (let k = 0; k < 8; k++) { const s = new CitySim(k + 50, 10); Object.assign(s.p, { x: P * k + 1, z: -P * 4 + 30, v: 8 }); for (let n = 0; n < 1500; n++) { s.p.safe = 1; s.step(1 / 60, { ...IDLE, push: true, steer: Math.sin(n * 0.013 * (k + 1)) * 0.9, jump: n % 170 === 0 }); expect(inside(s)).toBe(false); } } });
  it('lets no traffic meet in a crossing', () => { const s = new CitySim(9, 64); s.p.v = 0; let bad = 0; for (let n = 0; n < 60 * 90; n++) { s.step(1 / 60, { ...IDLE, brake: true }); if (n % 12) continue; for (const a of s.cars) for (const b of s.cars) { if (a.axis !== 'x' || b.axis !== 'z' || a.line > 900 || b.line > 900) continue; const p = carPos(a), q = carPos(b); if (Math.abs(p[0] - q[0]) < 2.9 && Math.abs(p[1] - q[1]) < 2.9) bad++; } } expect(bad).toBe(0); });
  it('sends patrol cars round the block, not through it', () => { const s = new CitySim(4, 0), p = s.p; s.live = true; s.police.start(p); Object.assign(p, { x: 1.9, z: -200, yaw: Math.PI }); s.trail.length = 0; s.police.start(p); for (let n = 0; n < 60 * 25; n++) { const w = Math.floor(n / 240) % 4; p.safe = 1; p.yaw = [Math.PI, Math.PI / 2, 0, Math.PI / 2][w]; s.step(1 / 60, { ...IDLE, push: true }); for (const u of s.police.units) { const q = Police.street(u), off = q.axis === 'z' ? Math.abs(u.x - q.line * P) : Math.abs(u.z - q.line * P); expect(off).toBeLessThan(7); } } });
});
