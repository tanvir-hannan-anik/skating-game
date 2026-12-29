import { cleanAvatar } from '../shared/avatar';
export interface ScoreIn { mode: 'race' | 'park'; name: string; rider: string; score: number; time_ms: number | null; coins: number | null; avatar: string | null }
const RIDERS = ['kai', 'mika', 'toma', 'yuki', 'sora', 'rin'], int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** Shape and plausibility checks. The game runs on the player's machine, so this limits nonsense rather than proving a run. */
export function parseScore(b: any): ScoreIn | string {
  if (!b || typeof b !== 'object') return 'Send a JSON body.';
  if (b.mode !== 'race' && b.mode !== 'park') return 'Unknown mode.';
  if (typeof b.name !== 'string') return 'Enter a name.';
  const name = b.name.normalize('NFC').replace(/[\p{C}\p{Z}]+/gu, ' ').trim();
  if (!name || [...name].length > 16) return 'Names are 1 to 16 characters.';
  if (!RIDERS.includes(b.rider)) return 'Unknown rider.';
  if (!int(b.score, 1, b.mode === 'race' ? 60000 : 5000000)) return 'That score is out of range.';
  if (b.mode === 'race' && (!int(b.time_ms, 60000, 1200000) || !int(b.coins, 0, 400))) return 'That run is out of range.';
  return { mode: b.mode, name, rider: b.rider, score: b.score, time_ms: b.mode === 'race' ? b.time_ms : null, coins: b.mode === 'race' ? b.coins : null, avatar: cleanAvatar(b.avatar) };
}
