/** Riders, their outfits and the player's current choice. Admin-made colourways arrive from the server and merge in here. */
import { CLOTHS, FABRICS, HAIRS, PLAIN, packLook, readLook, type Extras } from './wardrobe-items';
export type CharId = 'kai' | 'toma' | 'sora' | 'mika' | 'yuki' | 'rin';
export const CHARS: { id: CharId; name: string; line: string; board: number; tint: string }[] = [
  { id: 'kai', name: 'Kai', line: 'Loose trucks, big grin', board: 0, tint: '#ffd15c' }, { id: 'mika', name: 'Mika', line: 'Zero brakes', board: 1, tint: '#ff7d6e' }, { id: 'toma', name: 'Toma', line: 'Tall, loud, bigger ollies', board: 2, tint: '#63cfc8' },
  { id: 'yuki', name: 'Yuki', line: 'Silver hair, cold nerves', board: 3, tint: '#c4f3e1' }, { id: 'sora', name: 'Sora', line: 'Clean lines only', board: 0, tint: '#8fd0fb' }, { id: 'rin', name: 'Rin', line: 'Headphones on, world off', board: 1, tint: '#cdbcff' },
];
/** hue shift in degrees, saturation and brightness multipliers */
export type Hsv = [number, number, number];
export interface Adj { top?: Hsv; pants?: Hsv; hair?: Hsv }
export interface Outfit { id: string; rider: CharId; /** model file in assets/char */ model: string; name: string; dots: [string, string]; adj?: Adj; /** animated fabric (shop) */ fabric?: string; /** the player's own colours and board; part of the id after `--` */ extras?: Extras }
const O = (rider: CharId, l: [string, string, string, string][]): Outfit[] => l.map(([k, name, a, b]) => ({ id: `${rider}-${k}`, rider, model: `${rider}-${k}`, name, dots: [a, b] }));
export const MODELS: Outfit[] = [
  ...O('kai', [['sunline', 'Sunline bomber', '#ffd15c', '#aab2c4'], ['courtside', 'Courtside varsity', '#6fa8e8', '#c9d6ea'], ['meadow', 'Meadow plaid', '#9bd8a6', '#efe4cd'], ['cloudline', 'Cloudline puffer', '#8fc7f2', '#ffe2a8']]),
  ...O('mika', [['coral', 'Coral hoodie', '#ff7d6e', '#ecd9b6'], ['cherry', 'Cherry varsity', '#ff9fb0', '#f7efe6'], ['butter', 'Butter dots', '#fff0b8', '#b7d9c3'], ['rosewater', 'Rosewater tie-dye', '#ffc9d6', '#d9ddf0']]),
  ...O('toma', [['tidal', 'Tidal windbreaker', '#63cfc8', '#f0876a'], ['sherbet', 'Sherbet tie-dye', '#ffb0a0', '#a9dcd6'], ['harbor', 'Harbor stripe', '#8fb9ee', '#f2e6cf'], ['apricot', 'Apricot bomber', '#ffb98a', '#cdbfd6']]),
  ...O('yuki', [['mint', 'Mint panel tee', '#c4f3e1', '#b9c79c'], ['snowcap', 'Snowcap puffer', '#c9f0f2', '#e6e0f2'], ['seaglass', 'Seaglass plaid', '#9fdcc9', '#f5ecd9'], ['moonrise', 'Moonrise hoodie', '#b9b4f0', '#eceaf8']]),
  ...O('sora', [['skyway', 'Skyway shell', '#8fd0fb', '#f3e8d5'], ['voltage', 'Voltage shell', '#c5d2ff', '#b9c4ee'], ['haze', 'Lilac camo', '#ded6f5', '#e9e6f2'], ['lemonade', 'Lemonade tee', '#fff3a6', '#a8d8f5']]),
  ...O('rin', [['lavender', 'Lavender stripe', '#cdbcff', '#dfe3ee'], ['bubblegum', 'Bubblegum split', '#ffb3d9', '#f6f1fb'], ['aurora', 'Aurora shell', '#a8f0e0', '#cfd3f3'], ['daisy', 'Daisy tee', '#fff9ef', '#bfe3b4']]),
];
/** One premium outfit per rider and fabric, each cut from the garment that shows it best. */
const CUT: Record<CharId, [string, string]> = { kai: ['cloudline', 'sunline'], mika: ['coral', 'cherry'], toma: ['tidal', 'apricot'], yuki: ['moonrise', 'snowcap'], sora: ['skyway', 'voltage'], rin: ['aurora', 'lavender'] };
export const PREMIUM: Outfit[] = CHARS.flatMap((c) => FABRICS.map((f, i) => ({ id: `${c.id}-${f.id}`, rider: c.id, model: `${c.id}-${CUT[c.id][i % 2]}`, name: f.name, dots: f.dots, fabric: f.id })));
let list: Outfit[] = [...MODELS, ...PREMIUM];
/** Server rows: hidden built-ins, renamed built-ins and extra colourways. */
export interface OutfitRow { id: string; rider: string; model: string; name: string; adj: Adj | null; enabled: boolean; sort: number }
export function mergeOutfits(rows: OutfitRow[]) {
  const by = new Map(rows.map((r) => [r.id, r])), out = MODELS.filter((m) => by.get(m.id)?.enabled !== false).map((m) => ({ ...m, name: by.get(m.id)?.name ?? m.name }));
  for (const r of rows) { const m = MODELS.find((x) => x.id === r.model); if (r.enabled && m && !MODELS.some((x) => x.id === r.id)) out.push({ ...m, id: r.id, name: r.name, adj: r.adj ?? undefined, dots: [shift(m.dots[0], r.adj?.top), shift(m.dots[1], r.adj?.pants)] }); }
  list = [...(out.length ? out : MODELS), ...PREMIUM.filter((p) => by.get(p.id)?.enabled !== false)];
}
export const outfits = (rider?: CharId) => (rider ? list.filter((o) => o.rider === rider) : list);
export const outfit = (id: string | null | undefined): Outfit | undefined => list.find((o) => o.id === id);
/** The same outfit with the player's colours and board on top. */
export function dressUp(o: Outfit, x: Extras): Outfit { const base = outfit(readLook(o.id).id) ?? o; return { ...base, id: packLook(base.id, x), extras: x, dots: [CLOTHS[x.top].hex || base.dots[0], CLOTHS[x.pants].hex || base.dots[1]] }; }
export const extrasOf = (o: Outfit): Extras => o.extras ?? PLAIN;
export const hairHex = (o: Outfit) => HAIRS[extrasOf(o).hair].hex;
/** An outfit that certainly exists for this rider, whatever was asked for. */
export const wear = (rider: CharId, id?: string | null): Outfit => { const { id: base, x } = readLook(id ?? ''), o = outfit(base), got = o && o.rider === rider ? o : outfits(rider).find((q) => !q.fabric) ?? MODELS.find((m) => m.rider === rider)!; return id?.includes('--') ? dressUp(got, x) : got; };
export const isRider = (x: unknown): x is CharId => CHARS.some((c) => c.id === x);

/** CPU twin of the shader's recolouring, for swatches in menus. */
export function shift(hex: string, h?: Hsv) {
  if (!h) return hex; const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255), a = (h[0] * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a), k = (1 - co) / 3, q = Math.sqrt(1 / 3) * si;
  const m = [co + k, k - q, k + q, k + q, co + k, k - q, k - q, k + q, co + k], r = [0, 1, 2].map((i) => c[0] * m[i * 3] + c[1] * m[i * 3 + 1] + c[2] * m[i * 3 + 2]), l = r[0] * 0.3 + r[1] * 0.59 + r[2] * 0.11;
  return '#' + r.map((x) => Math.round(Math.min(1, Math.max(0, (l + (x - l) * h[1]) * h[2])) * 255).toString(16).padStart(2, '0')).join('');
}
