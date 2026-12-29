export type GameMode = 'race' | 'park' | 'city';
export interface Row { name: string; score: number; rider: string; time_ms: number | null; avatar?: string | null }
const j = async (r: Response) => { const b = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(b.error ?? `Request failed (${r.status})`), { status: r.status }); return b; };
export const topScores = async (mode: GameMode): Promise<Row[]> => (await j(await fetch(`/api/scores?mode=${mode}`, { signal: AbortSignal.timeout(9000) }))).scores;
export const submitScore = async (b: { mode: GameMode; name: string; score: number; rider: string; time_ms?: number; coins?: number; avatar?: string | null }): Promise<{ rank: number }> => j(await fetch('/api/scores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), signal: AbortSignal.timeout(9000) }));
const K = (m: GameMode) => `ember.best.${m}`;
export const best = (m: GameMode) => Number(localStorage.getItem(K(m)) ?? 0);
export const saveBest = (m: GameMode, s: number) => { if (s <= best(m)) return false; localStorage.setItem(K(m), String(s)); return true; };
