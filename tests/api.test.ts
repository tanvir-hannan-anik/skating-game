import { describe, expect, it } from 'vitest'; import { parseScore } from '../worker/validate';
const ok = { mode: 'race', name: ' Tan  vir ', rider: 'kai', score: 4200, time_ms: 130000, coins: 40 };
describe('score validation', () => {
  it('normalises a good run', () => expect(parseScore(ok)).toMatchObject({ name: 'Tan vir', score: 4200 }));
  it('accepts Bangla names', () => expect(parseScore({ ...ok, name: 'তানভীর' })).toMatchObject({ name: 'তানভীর' }));
  it.each([[null], [{ ...ok, mode: 'x' }], [{ ...ok, name: '' }], [{ ...ok, name: 'x'.repeat(17) }], [{ ...ok, name: '\u200b\u0000' }], [{ ...ok, rider: 'bob' }], [{ ...ok, score: 1.5 }], [{ ...ok, score: -1 }], [{ ...ok, score: 1e9 }], [{ ...ok, time_ms: 5 }], [{ ...ok, coins: 9999 }]])('rejects %j', (b) => expect(typeof parseScore(b)).toBe('string'));
});
