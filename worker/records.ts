import { GONE, readAgent, readSource, type Pulse } from '../shared/stats';
/** Runs one statement and returns its rows; the Durable Object and the tests each bring their own. */
export type Sql = (q: string, ...a: (string | number)[]) => any[];
export interface Where { ua: string; country: string; region: string; city: string }
export type Range = 'today' | '7' | '30' | 'all';
const DAY = 86_400_000, /** Bangladesh, UTC+6 the whole year */ BD = 6 * 3_600_000, KEEP = 365 * DAY;
export const dayStart = (t: number) => Math.floor((t + BD) / DAY) * DAY - BD;
export const SCHEMA = [
  // only columns that never change are indexed, so a report costs a row or two and no more
  `CREATE TABLE IF NOT EXISTS visit (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL, secs INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, name TEXT NOT NULL, country TEXT NOT NULL, region TEXT NOT NULL, city TEXT NOT NULL, device TEXT NOT NULL, model TEXT NOT NULL, os TEXT NOT NULL, browser TEXT NOT NULL, source TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS visit_at ON visit (at)`, `CREATE INDEX IF NOT EXISTS visit_who ON visit (visitor)`,
  `CREATE TABLE IF NOT EXISTS run (id TEXT PRIMARY KEY, visit TEXT NOT NULL, visitor TEXT NOT NULL, at INTEGER NOT NULL, mode TEXT NOT NULL, place TEXT NOT NULL, season TEXT NOT NULL, rider TEXT NOT NULL, online INTEGER NOT NULL, secs INTEGER NOT NULL, score INTEGER NOT NULL, how TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS run_at ON run (at)`, `CREATE INDEX IF NOT EXISTS run_visit ON run (visit)`,
];
/** A visit counts in every period it touches. The first test only lets the index skip old rows. */
const IN = 'v.at >= ? AND v.last >= ? AND v.at < ?', span = (a: number, b: number) => [a - 2 * DAY, a, b] as const;
/** Free skating has no finish line, so it stays out of the finish rate. */
const RUN = `count(*) AS runs, count(DISTINCT r.visitor) AS players, sum(r.secs) AS secs, sum(r.mode <> 'free') AS timed, sum(r.how = 'done' AND r.mode <> 'free') AS done`;

export class Records {
  private swept = 0;
  constructor(private sql: Sql, private clock: () => number = Date.now) { for (const q of SCHEMA) sql(q); }
  private sweep(now: number) { if (now - this.swept < DAY) return; this.swept = now; this.sql('DELETE FROM run WHERE at < ?', now - KEEP); this.sql('DELETE FROM visit WHERE at < ?', now - KEEP); }

  pulse(p: Pulse, w: Where) {
    const now = this.clock(), [was] = this.sql('SELECT visitor, at, last, state FROM visit WHERE id = ?', p.s); this.sweep(now);
    if (was && was.visitor !== p.v) return;
    if (was) { const add = was.state !== 'away' && now - was.last < GONE ? Math.round((now - was.last) / 1000) : 0; this.sql('UPDATE visit SET last = ?, secs = secs + ?, state = ?, name = ? WHERE id = ?', now, add, p.state, p.name, p.s); }
    else { const a = readAgent(w.ua, p); this.sql('INSERT INTO visit (id, visitor, at, last, secs, state, name, country, region, city, device, model, os, browser, source) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', p.s, p.v, now, now, p.state, p.name, w.country, w.region, w.city, a.device, a.model, a.os, a.browser, readSource(p.from, a.browser)); }
    const began = was?.at ?? now;
    for (const r of p.runs) { const at = Math.max(began, now - r.ago * 1000), secs = Math.min(r.secs, Math.round((now - at) / 1000) + 5);
      this.sql(`INSERT INTO run (id, visit, visitor, at, mode, place, season, rider, online, secs, score, how) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET secs = max(secs, excluded.secs), score = max(score, excluded.score), how = CASE WHEN how = 'live' THEN excluded.how ELSE how END WHERE visit = excluded.visit`, r.id, p.s, p.v, at, r.mode, r.place, r.season, r.rider, r.online ? 1 : 0, secs, r.score, r.end); }
  }
  /** Everyone here now, then everyone who left within the last hour, each with their latest run. */
  live() {
    const now = this.clock(), rows = this.sql(`SELECT v.id, v.visitor, v.name, v.at, v.last, v.secs, v.state, v.country, v.city, v.device, v.model, v.os, v.browser, v.source FROM visit v WHERE v.at > ? AND v.last > ? ORDER BY v.last DESC LIMIT 200`, now - 2 * DAY, now - 3_600_000);
    const list = rows.map((v) => ({ ...v, on: v.state !== 'away' && now - v.last < GONE, run: this.sql('SELECT mode, place, season, rider, online, secs, score, how, at FROM run WHERE visit = ? ORDER BY at DESC LIMIT 1', v.id)[0] ?? null })); return { now, here: list.filter((v) => v.on).sort((a, b) => a.at - b.at), left: list.filter((v) => !v.on) };
  }
  private from(range: Range, now: number) { const today = dayStart(now); return range === 'today' ? today : range === 'all' ? dayStart(this.sql('SELECT min(at) AS a FROM visit')[0]?.a ?? now) : today - (Number(range) - 1) * DAY; }
  private totals(a: number, b: number) {
    const [v] = this.sql(`SELECT count(DISTINCT v.visitor) AS visitors, count(*) AS visits FROM visit v WHERE ${IN}`, ...span(a, b)), [r] = this.sql(`SELECT ${RUN} FROM run r WHERE r.at >= ? AND r.at < ?`, a, b);
    return { visitors: v.visitors, visits: v.visits, players: r.players, runs: r.runs, secs: r.secs ?? 0, timed: r.timed ?? 0, done: r.done ?? 0 };
  }
  report(range: Range) {
    const now = this.clock(), a = this.from(range, now), b = now + 1, len = range === 'today' ? DAY : Number(range) * DAY;
    const visits = (col: string, not = '') => this.sql(`SELECT ${col}, count(DISTINCT v.visitor) AS visitors, count(DISTINCT r.visitor) AS players, count(r.id) AS runs, coalesce(sum(r.secs), 0) AS secs FROM visit v LEFT JOIN run r ON r.visit = v.id AND r.at >= ? WHERE ${IN} ${not} GROUP BY ${col.replace(/ AS \w+/g, '')} ORDER BY secs DESC, visitors DESC LIMIT 25`, a, ...span(a, b));
    const runs = (col: string, only = '') => this.sql(`SELECT r.${col} AS k, ${RUN} FROM run r WHERE r.at >= ? AND r.at < ? ${only} GROUP BY r.${col} ORDER BY secs DESC, runs DESC LIMIT 25`, a, b);
    const day = `CAST((at + ${BD}) / ${DAY} AS INTEGER)`, days = new Map<number, any>(), put = (rows: any[]) => rows.forEach((r) => Object.assign(days.get(r.d) ?? {}, r));
    for (let t = a; t <= now; t += DAY) { const d = Math.floor((t + BD) / DAY); days.set(d, { d, visitors: 0, players: 0, runs: 0, secs: 0 }); }
    put(this.sql(`SELECT ${day} AS d, count(DISTINCT visitor) AS visitors FROM visit WHERE at >= ? GROUP BY d`, a)); put(this.sql(`SELECT ${day} AS d, count(DISTINCT visitor) AS players, count(*) AS runs, sum(secs) AS secs FROM run WHERE at >= ? GROUP BY d`, a));
    const hours = Array.from({ length: 24 }, () => 0); for (const r of this.sql(`SELECT CAST((at + ${BD}) / 3600000 AS INTEGER) % 24 AS h, count(*) AS n FROM run WHERE at >= ? GROUP BY h`, a)) hours[r.h] = r.n;
    const [back] = this.sql(`SELECT count(*) AS n FROM (SELECT visitor FROM visit WHERE visitor IN (SELECT v.visitor FROM visit v WHERE ${IN}) GROUP BY visitor HAVING count(DISTINCT ${day}) > 1)`, ...span(a, b));
    return { from: a, now, totals: { ...this.totals(a, b), back: back.n }, /** the period of the same length before this one, up to the same hour */ before: range === 'all' ? null : this.totals(a - len, now - len),
      since: this.sql('SELECT min(at) AS a FROM visit')[0]?.a ?? null, days: [...days.values()].map((d) => ({ ...d, at: d.d * DAY - BD })), hours,
      countries: visits('v.country AS k'), cities: visits('v.city AS k, v.country AS c', `AND v.city <> ''`), sources: visits('v.source AS k'), devices: visits('v.device AS k'), models: visits('v.model AS k'), systems: visits('v.os AS k'), browsers: visits('v.browser AS k'),
      modes: runs('mode'), roads: runs('place', `AND r.mode = 'race'`), sites: runs('place', `AND r.mode IN ('park', 'free')`), seasons: runs('season', `AND r.season <> ''`), riders: runs('rider', `AND r.rider <> ''`) };
  }
  players(range: Range, q: string, kind: string) {
    const now = this.clock(), a = this.from(range, now), like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    // with one max(), SQLite takes the other columns from that same row: the latest visit
    return this.sql(`SELECT p.*, coalesce(r.runs, 0) AS runs, coalesce(r.secs, 0) AS secs, coalesce(r.best, 0) AS best FROM (SELECT v.visitor, max(v.last) AS last, v.state, v.name, v.country, v.city, v.device, v.model, v.browser, count(*) AS visits FROM visit v WHERE ${IN} GROUP BY v.visitor) p LEFT JOIN (SELECT visitor, count(*) AS runs, sum(secs) AS secs, max(score) AS best FROM run WHERE at >= ? GROUP BY visitor) r ON r.visitor = p.visitor WHERE p.name LIKE ? ESCAPE '\\' ${kind === 'played' ? 'AND r.runs > 0' : kind === 'opened' ? 'AND r.runs IS NULL' : ''} ORDER BY secs DESC, last DESC LIMIT 200`, ...span(a, now + 1), a, like).map((p) => ({ ...p, on: p.state !== 'away' && now - p.last < GONE }));
  }
  player(id: string) {
    const now = this.clock(), visits = this.sql('SELECT id, name, at, last, secs, state, country, region, city, device, model, os, browser, source FROM visit WHERE visitor = ? ORDER BY at DESC LIMIT 60', id); if (!visits.length) return null;
    const [t] = this.sql(`SELECT count(DISTINCT v.id) AS visits, count(r.id) AS runs, coalesce(sum(r.secs), 0) AS secs, coalesce(max(r.score), 0) AS best, min(v.at) AS first FROM visit v LEFT JOIN run r ON r.visit = v.id WHERE v.visitor = ?`, id);
    return { now, totals: t, visits: visits.map((v) => ({ ...v, on: v.state !== 'away' && now - v.last < GONE, runs: this.sql('SELECT mode, place, season, rider, online, at, secs, score, how FROM run WHERE visit = ? ORDER BY at DESC LIMIT 60', v.id) })) };
  }
}
