import { describe, expect, it } from 'vitest';
import { MAX_SONGS, MUSIC, TRACKS, audioType, cleanMusic, playlist, songUrl } from '../shared/music';
import { cleanSettings } from '../shared/settings';
import { cell } from '../src/city/grid';
import { CitySim, IDLE, carPos } from '../src/city/sim';
import { LINES, dreAt } from '../src/city/film';
describe('songs', () => {
  const own = { id: 'uabcdefghi1', title: 'Amar gaan', artist: 'Me' };
  it('ships every song on the list, with its licence and credit', () => { const credits = Object.values(import.meta.glob('../public/licences.txt', { query: '?raw', import: 'default', eager: true }))[0] as string, files = Object.keys(import.meta.glob('../public/assets/music/*.mp3')); for (const t of TRACKS) { expect(files).toContain(`../public${songUrl(t.id)}`); expect(credits).toContain(t.title); expect(credits).toContain(t.artist); expect(['CC0', 'CC BY 4.0']).toContain(t.licence); } });
  it('is on until the admin says otherwise, also for settings saved before there was music', () => expect(cleanSettings({ city: true }).music).toEqual(MUSIC));
  it('keeps only sound entries', () => { const m = cleanMusic({ on: true, radio: 0, off: ['bubbles', 'nope'], own: [own, own, { id: '../x', title: 'a' }, { id: 'uabcdefghi2', title: '  ' }, null] }); expect(m.off).toEqual(['bubbles']); expect(m.own).toEqual([own]); expect(cleanMusic({ own: Array.from({ length: 50 }, (_, i) => ({ id: `u${String(i).padStart(10, '0')}`, title: 'x' })) }).own.length).toBe(MAX_SONGS); });
  it('gives players the whole list, or only calm music when the list is off, or nothing', () => { expect(playlist({ ...MUSIC, own: [own] })[0]).toEqual(own); expect(playlist({ ...MUSIC, own: [own] }).length).toBe(TRACKS.length + 1); const calm = playlist({ ...MUSIC, radio: false, own: [own] }); expect(calm.length).toBeGreaterThan(3); expect(calm.every((s) => TRACKS.find((t) => t.id === s.id)?.kind === 'calm')).toBe(true); expect(playlist({ ...MUSIC, on: false })).toEqual([]); });
  it('knows real audio files from others', () => { const b = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0))); expect(audioType(b('ID3aaaaaaaaaaa'))).toBe('audio/mpeg'); expect(audioType(new Uint8Array([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('audio/mpeg'); expect(audioType(b('OggSaaaaaaaaa'))).toBe('audio/ogg'); expect(audioType(b('\0\0\0\x20ftypM4A '))).toBe('audio/mp4'); expect(audioType(b('<!doctype html'))).toBeNull(); });
});
describe('the opening', () => {
  it('keeps the skaters clear of ledges, walls and the ramp', () => { const c = cell(0, 0); for (let t = -1; t < LINES.dre1.len + 2; t += 0.03) for (const [x, z] of [dreAt(t).slice(0, 2), [dreAt(t)[0], dreAt(t)[1] + 1.8]]) { for (const s of c.solids) expect(x > s.x0 - 0.45 && x < s.x1 + 0.45 && z > s.z0 - 0.45 && z < s.z1 + 0.45).toBe(false); for (const r of c.ramps) expect(Math.abs(x - r.x) < 2.2 && Math.abs(z - r.z) < 2.2).toBe(false); } });
  it('leaves the avenue to the police', () => { const q = { x0: -46, x1: 60, z0: -40, z1: 330 }; for (let seed = 1; seed < 6; seed++) { const s = new CitySim(seed, 64); s.close(q); s.p.v = 0; for (let n = 0; n < 60 * 40; n++) { s.step(1 / 60, { ...IDLE, brake: true }); if (n % 20) continue; for (const c of s.cars) { const [x, z] = carPos(c); expect(x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1).toBe(false); } } s.close(null); expect(s.closed).toBeNull(); } });
});
