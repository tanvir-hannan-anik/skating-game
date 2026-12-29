import { describe, expect, it } from 'vitest';
import { flow, plunge } from '../src/core/water';
const R = 24000, part = (x: Float32Array, from: number, to: number) => { const n = 2048; let a = 0, all = 0; for (let s = 0; s + n <= x.length; s += n * 2) for (let k = 1; k < n / 2; k += 3) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = x[s + i] * (0.5 - 0.5 * Math.cos((6.2832 * i) / n)); re += w * Math.cos((6.2832 * k * i) / n); im -= w * Math.sin((6.2832 * k * i) / n); } const p = re * re + im * im, f = (k * R) / n; all += p; if (f >= from && f < to) a += p; } return a / all; };
describe('water', () => {
  it('has no sharp edge: almost nothing above 2 kHz', () => { for (const x of [flow(R), plunge(R)]) { expect(part(x, 2000, 12000)).toBeLessThan(0.03); expect(part(x, 150, 1300)).toBeGreaterThan(0.75); } });
  it('loops without a click', () => { const x = flow(R); let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThanOrEqual(m); });
  it('swells into a splash and dies away', () => { const x = plunge(R), loud = (a: number, b: number) => Math.max(...x.slice(a * R, b * R).map(Math.abs)); expect(Math.abs(x[0])).toBeLessThan(0.01); expect(loud(0, 0.005)).toBeLessThan(0.3); expect(loud(0.6, 0.75)).toBeLessThan(0.15); expect(loud(0, 0.75)).toBeCloseTo(0.9, 1); });
});
