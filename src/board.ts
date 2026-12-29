import { submitScore, type GameMode } from './api';
import { profile } from './profile';
/** Every finished run goes to the leaderboard by itself. A run that cannot be sent (no connection, server busy) waits on the device and goes later. */
export interface Run { mode: Exclude<GameMode, 'city'>; score: number; rider: string; time_ms?: number; coins?: number }
type Held = Run & { name: string; id: number };
const BOX = 'ember.unsent', GUEST = 'ember.guest', MOST = 20;
const held = (): Held[] => { try { const v = JSON.parse(localStorage.getItem(BOX) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }, keep = (l: Held[]) => { try { localStorage.setItem(BOX, JSON.stringify(l.slice(-MOST))); } catch { /* full or private */ } };
/** The player's name, or a made-up one that stays the same on this device. */
export function boardName() { const n = profile().name; if (n) return n; let g = localStorage.getItem(GUEST); if (!g) { g = `Rider ${10000 + Math.floor(Math.random() * 90000)}`; try { localStorage.setItem(GUEST, g); } catch { /* private window */ } } return g; }
/** worth trying again: no answer at all, too many posts, or a fault on the server */
const later = (e: any) => !e?.status || e.status === 429 || e.status >= 500;
let serial = Date.now();
async function send(h: Held): Promise<number> {
  const { id, ...b } = h, drop = () => keep(held().filter((x) => x.id !== id));
  try { const r = await submitScore({ ...b, avatar: profile().name === h.name ? profile().face : null }); drop(); return r.rank; } catch (e) { if (!later(e)) drop(); throw e; }
}
/** Posts a finished run and returns its place. Kept on the device first, so closing the page cannot lose it. */
export async function postRun(r: Run): Promise<{ name: string; rank: number }> { const h: Held = { ...r, name: boardName(), id: serial++ }; keep([...held(), h]); const rank = await send(h); void sendHeld(); return { name: h.name, rank }; }
export const willRetry = later;
let busy = false;
/** Sends what is waiting, one at a time; stops at the first sign of trouble. */
export async function sendHeld() { if (busy) return; busy = true; try { for (const h of held().slice(0, 4)) { try { await send(h); } catch (e) { if (later(e)) break; } } } finally { busy = false; } }
