import { DurableObject } from 'cloudflare:workers';
/** Songs the admin uploads, kept in parts because one row holds at most two megabytes. Only finished songs can be played. */
export class SongBox extends DurableObject {
  private db: SqlStorage;
  constructor(ctx: DurableObjectState, env: unknown) { super(ctx, env as any); this.db = ctx.storage.sql; this.db.exec('CREATE TABLE IF NOT EXISTS part (id TEXT, n INTEGER, at INTEGER, data BLOB, PRIMARY KEY (id, n)); CREATE TABLE IF NOT EXISTS song (id TEXT PRIMARY KEY, type TEXT, parts INTEGER, size INTEGER)'); }
  /** false when the song is already finished */
  put(id: string, n: number, data: ArrayBuffer): boolean { this.db.exec('DELETE FROM part WHERE at < ? AND id NOT IN (SELECT id FROM song)', Date.now() - 3_600_000); if (this.db.exec('SELECT 1 FROM song WHERE id = ?', id).toArray().length) return false; this.db.exec('INSERT OR REPLACE INTO part (id, n, at, data) VALUES (?, ?, ?, ?)', id, n, Date.now(), data); return true; }
  first(id: string): ArrayBuffer | null { const [r] = this.db.exec<{ d: ArrayBuffer }>('SELECT substr(data, 1, 16) AS d FROM part WHERE id = ? AND n = 0', id).toArray(); return r?.d ?? null; }
  /** Closes an upload once every part is there; returns its size, or 0 if something is missing. */
  finish(id: string, parts: number, type: string): number { const [r] = this.db.exec<{ c: number; m: number; s: number }>('SELECT count(*) AS c, max(n) AS m, sum(length(data)) AS s FROM part WHERE id = ?', id).toArray(); if (!r || r.c !== parts || r.m !== parts - 1) return 0; this.db.exec('INSERT OR REPLACE INTO song (id, type, parts, size) VALUES (?, ?, ?, ?)', id, type, parts, r.s); return r.s; }
  about(id: string): { type: string; parts: number; size: number } | null { return this.db.exec<{ type: string; parts: number; size: number }>('SELECT type, parts, size FROM song WHERE id = ?', id).toArray()[0] ?? null; }
  part(id: string, n: number): ArrayBuffer | null { return this.db.exec<{ data: ArrayBuffer }>('SELECT data FROM part WHERE id = ? AND n = ?', id, n).toArray()[0]?.data ?? null; }
  drop(id: string) { this.db.exec('DELETE FROM song WHERE id = ?', id); this.db.exec('DELETE FROM part WHERE id = ?', id); }
}
