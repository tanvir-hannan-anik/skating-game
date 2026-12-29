import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Governor } from '../src/core/governor';
import { LEARNED, ORDER, preset } from '../src/core/quality';
const gl = (size: number, samples: number, float = true) => ({ MAX_TEXTURE_SIZE: 1, MAX_SAMPLES: 2, getParameter: (k: number) => (k === 1 ? size : samples), getExtension: () => (float ? {} : null) }) as any;
const store = new Map<string, string>(); beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }); });
describe('graphics presets', () => {
  it('never ask a device for more than it reports', () => { for (const t of ORDER) for (const touch of [true, false]) { const q = preset(t, gl(4096, 2, false), touch); expect(q.shadow * 2).toBeLessThanOrEqual(4096); expect(q.msaa).toBeLessThanOrEqual(2); expect(q.mirrorMsaa).toBeLessThanOrEqual(2); expect(q.thin).toBe(false); } });
  it('phones skip the memory-hungry passes, and each tier is still a step up', () => { const l = ORDER.map((t) => preset(t, gl(8192, 4), true)); for (const q of l) { expect(q.ao || q.dof).toBe(false); expect(q.shadow).toBeLessThanOrEqual(2048); expect(q.msaa).toBeGreaterThan(0); } for (let i = 1; i < l.length; i++) { expect(l[i].dpr).toBeGreaterThan(l[i - 1].dpr); expect(l[i].view).toBeGreaterThan(l[i - 1].view); } });
});
describe('governor', () => {
  const run = (g: Governor, ms: number, s: number) => { for (let t = 0; t < s; t += ms / 1000) g.tick(ms / 1000); };
  it('a chosen tier is left alone at a playable speed, rescued when it is not, and nothing is remembered', () => { const a = new Governor('high', preset('high', undefined, true), false, true); run(a, 26, 40); expect(a.level).toBe(0); run(a, 60, 20); expect(a.level).toBeGreaterThan(1); expect(store.size).toBe(0); });
  it('Auto lowers distance before resolution and remembers', () => { const base = preset('standard', undefined, true), g = new Governor('standard', base), q = { ...base }, d = { scale: 1, ao: true, shafts: true }; run(g, 40, 7); expect(g.level).toBeGreaterThan(0); g.level = 2; g.apply(q, d); expect(d.scale).toBe(1); expect(q.view).toBeLessThan(base.view); expect(store.has(LEARNED) || store.size > 0).toBe(true); });
});
