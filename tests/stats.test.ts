// @ts-expect-error the page's types do not cover Node
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { cleanPulse, isBot, readAgent, readSource, type Pulse, type RunNote } from '../shared/stats';
import { Records, dayStart } from '../worker/records';
const id = (n: number) => n.toString(16).padStart(24, '0'), NOON = Date.UTC(2026, 11, 30, 6), PHONE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', DHAKA = { ua: PHONE, country: 'BD', region: 'Dhaka', city: 'Dhaka' };
const run = (n: number, o: Partial<RunNote> = {}): RunNote => ({ id: id(n), mode: 'race', place: 'coast', season: 'clear', rider: 'kai', online: false, ago: 0, secs: 0, score: 0, end: 'live', ...o });
const note = (v: number, s: number, o: Partial<Pulse> = {}): Pulse => ({ v: id(v), s: id(s), name: `P${v}`, state: 'menu', from: '', model: 'SM-A155F', osv: '14.0.0', touch: true, brave: false, runs: [], ...o });
function box() { const db = new DatabaseSync(':memory:'), c = { t: NOON }, r = new Records((q, ...a) => db.prepare(q).all(...a), () => c.t); return { r, c }; }

describe('reading a browser', () => {
  it('names phones, systems and browsers', () => {
    expect(readAgent(PHONE, { model: 'SM-A155F', osv: '14.0.0' })).toEqual({ device: 'Phone', model: 'Samsung SM-A155F', os: 'Android 14', browser: 'Chrome' });
    expect(readAgent(PHONE)).toMatchObject({ model: 'Android, model not given', os: 'Android 10' });
    expect(readAgent('Mozilla/5.0 (Linux; Android 15; I2405 Build/AP3A.1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0;]')).toEqual({ device: 'Phone', model: 'iQOO I2405', os: 'Android 15', browser: 'Facebook app' });
    expect(readAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1')).toEqual({ device: 'Phone', model: 'iPhone', os: 'iOS 18', browser: 'Safari' });
    expect(readAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', { touch: true })).toMatchObject({ device: 'Tablet', model: 'iPad', os: 'iPadOS' });
    expect(readAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0', { osv: '15.0.0' })).toEqual({ device: 'Computer', model: 'Windows computer', os: 'Windows 11', browser: 'Edge' });
    expect(readAgent('Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0')).toMatchObject({ device: 'Phone', model: 'Android, model not given', browser: 'Firefox' });
  });
  it('names where a visit came from', () => { expect(readSource('l.facebook.com', 'Chrome')).toBe('Facebook'); expect(readSource('', 'Messenger app')).toBe('Messenger'); expect(readSource('', 'Chrome')).toBe('Direct link'); expect(readSource('room', 'Chrome')).toBe('Room invite'); expect(readSource('blog.example.com', 'Chrome')).toBe('blog.example.com'); });
  it('leaves robots out', () => { expect(isBot('Googlebot/2.1')).toBe(true); expect(isBot('')).toBe(true); expect(isBot(PHONE)).toBe(false); });
});
describe('notes from the game', () => {
  it('drops what does not belong', () => {
    expect(cleanPulse({ ...note(1, 1), v: "x' OR 1" })).toBeNull(); expect(cleanPulse({ ...note(1, 1), state: 'x' })).toBeNull();
    const p = cleanPulse({ ...note(1, 1), name: ' তানভীর\u0000 ', runs: [run(1), run(2, { place: 'moon' }), { ...run(3), score: 1e12, secs: -4 }, null] })!; expect(p.name).toBe('তানভীর'); expect(p.runs.map((r) => [r.score, r.secs])).toEqual([[0, 0], [5_000_000, 0]]);
  });
});
describe('play records', () => {
  it('shows a player live, then keeps them once they are gone', () => {
    const { r, c } = box(); r.pulse(note(1, 1), DHAKA); c.t += 30_000; r.pulse(note(1, 1, { state: 'play', runs: [run(1, { ago: 20, secs: 18 })] }), DHAKA);
    expect(r.live().here).toMatchObject([{ name: 'P1', state: 'play', city: 'Dhaka', secs: 30, model: 'Samsung SM-A155F', run: { place: 'coast', how: 'live', secs: 18 } }]);
    c.t += 80_000; expect(r.live().here).toHaveLength(0); expect(r.live().left).toHaveLength(1); c.t += 7_200_000; expect(r.live().left).toHaveLength(0);
    expect(r.player(id(1))).toMatchObject({ totals: { visits: 1, runs: 1, secs: 18 }, visits: [{ on: false, runs: [{ place: 'coast' }] }] }); expect(r.player(id(9))).toBeNull();
  });
  it('leaves at once when the page is closed, and does not count time away', () => { const { r, c } = box(); r.pulse(note(1, 1), DHAKA); c.t += 10_000; r.pulse(note(1, 1, { state: 'away' }), DHAKA); expect(r.live().here).toHaveLength(0); c.t += 60_000; r.pulse(note(1, 1), DHAKA); expect(r.live().here[0].secs).toBe(10); });
  it('takes a repeated note once, and nobody else can touch the run', () => {
    const { r, c } = box(), done = note(1, 1, { runs: [run(1, { ago: 90, secs: 80, score: 900, end: 'done' })] }); r.pulse(note(1, 1), DHAKA); c.t += 100_000; r.pulse(done, DHAKA); r.pulse(done, DHAKA); r.pulse(note(2, 2, { runs: [run(1, { score: 9999 })] }), DHAKA); r.pulse(note(2, 1, { name: 'thief' }), DHAKA);
    expect(r.report('today').totals).toMatchObject({ visitors: 2, players: 1, runs: 1, done: 1, secs: 80 }); expect(r.player(id(1))!.visits[0]).toMatchObject({ name: 'P1', runs: [{ score: 900 }] });
  });
  it('adds up roads, weather, places and days in Bangladesh time', () => {
    const { r, c } = box(), play = (v: number, s: number, runs: RunNote[], w = DHAKA) => { r.pulse(note(v, s), w); c.t += 400_000; r.pulse(note(v, s, { runs }), w); };
    play(1, 1, [run(1, { ago: 300, secs: 200, end: 'done' }), run(2, { ago: 90, secs: 50, end: 'quit' })]); play(2, 2, [run(3, { place: 'mesa', season: 'rain', ago: 100, secs: 90, end: 'done' }), run(4, { mode: 'free', place: 'neon', ago: 300, secs: 280, end: 'quit' })], { ...DHAKA, country: 'IN', city: 'Kolkata' }); r.pulse(note(3, 3), DHAKA);
    c.t += 86_401_000; r.pulse(note(1, 5), DHAKA); const x = r.report('7');
    expect(x.roads).toMatchObject([{ k: 'coast', runs: 2, players: 1, secs: 250, timed: 2, done: 1 }, { k: 'mesa', done: 1 }]); expect(x.sites).toMatchObject([{ k: 'neon', timed: 0 }]); expect(x.seasons[0].k).toBe('clear');
    expect(x.cities[0]).toMatchObject({ k: 'Kolkata', c: 'IN', visitors: 1, players: 1, secs: 370 }); expect(x.countries.find((k) => k.k === 'BD')).toMatchObject({ visitors: 2, players: 1, runs: 2 });
    expect(x.totals).toMatchObject({ visitors: 3, players: 2, runs: 4, back: 1 }); expect(x.days).toHaveLength(7); expect(x.days.slice(-2).map((d) => [d.visitors, d.runs])).toEqual([[3, 4], [1, 0]]); expect(x.hours[12]).toBe(4);
    expect(r.report('today').before).toMatchObject({ visitors: 3 }); expect(r.report('all').days).toHaveLength(2); expect(r.report('today').totals.runs).toBe(0);
  });
  it('starts the day at midnight in Dhaka', () => expect(new Date(dayStart(NOON)).toISOString()).toBe('2026-12-29T18:00:00.000Z'));
  it('finds players by name and by whether they played', () => {
    const { r, c } = box(); r.pulse(note(1, 1, { name: 'তানভীর' }), DHAKA); c.t += 60_000; r.pulse(note(1, 1, { name: 'তানভীর', runs: [run(1, { ago: 50, secs: 40 })] }), DHAKA); r.pulse(note(2, 2, { name: '100%' }), DHAKA);
    expect(r.players('today', '', '').map((p) => p.name)).toEqual(['তানভীর', '100%']); expect(r.players('today', 'তান', '')).toHaveLength(1); expect(r.players('today', '%', '')).toHaveLength(1); expect(r.players('today', '', 'played')).toMatchObject([{ runs: 1, secs: 40 }]); expect(r.players('today', '', 'opened')).toMatchObject([{ name: '100%' }]);
  });
  it('forgets after a year', () => { const { r, c } = box(); r.pulse(note(1, 1), DHAKA); c.t += 366 * 86_400_000; r.pulse(note(2, 2), DHAKA); expect(r.player(id(1))).toBeNull(); });
});
