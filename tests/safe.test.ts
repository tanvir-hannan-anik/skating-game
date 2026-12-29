import { expect, it } from 'vitest';
import { fitBuffers } from '../src/core/safe';
const want = { thin: true, msaa: 4, mirrorMsaa: 2, shafts: 10, flat: undefined as boolean | undefined };
it('buffers that work are left alone', () => expect(fitBuffers(want, 0, () => true)).toEqual(want));
it('a chip that fails with thin multisampled buffers still gets a picture', () => { const q = fitBuffers(want, 0, (x) => !x.thin && !x.msaa); expect(q).toMatchObject({ thin: false, msaa: 0, mirrorMsaa: 0 }); expect(q.flat).toBeFalsy(); });
it('the last resort is eight-bit buffers, whatever the test says', () => { expect(fitBuffers(want, 0, () => false)).toMatchObject({ flat: true, thin: false, msaa: 0 }); expect(fitBuffers(want, 2, () => true).flat).toBe(true); });
it('after one black screen the plain buffers are used straight away', () => expect(fitBuffers(want, 1, () => true)).toMatchObject({ thin: false, msaa: 0, shafts: 0 }));
it('no shader squares with pow(x,2.): undefined for a negative x, and black on some phones', () => {
  const src = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>; expect(Object.keys(src).length).toBeGreaterThan(40);
  for (const [f, text] of Object.entries(src)) for (const m of text.matchAll(/(?<!Math\.)\bpow\(([^;]{0,60}?),2\.\)/g)) expect(m[1], f).toMatch(/^(a|mid|1\.-y|\.5\+\.5\*sin\(.*\))$/);
});
