/** Riders, their outfits and the player's current choice. Admin-made colourways arrive from the server and merge in here. */
import { CLOTHS, FABRICS, HAIRS, PLAIN, packLook, readLook, type Extras } from './wardrobe-items';
import { FIRST_RIDERS, openRiders, type Cast, type RiderId } from '../../shared/riders';
import { DRESSES } from './dresses';
export type CharId = RiderId;
export const CHARS: { id: CharId; name: string; line: string; board: number; tint: string }[] = [
  { id: 'kai', name: 'Kai', line: 'Loose trucks, big grin', board: 0, tint: '#ffd15c' }, { id: 'mika', name: 'Mika', line: 'Zero brakes', board: 1, tint: '#ff7d6e' }, { id: 'toma', name: 'Toma', line: 'Tall, loud, bigger ollies', board: 2, tint: '#63cfc8' },
  { id: 'yuki', name: 'Yuki', line: 'Silver hair, cold nerves', board: 3, tint: '#c4f3e1' }, { id: 'sora', name: 'Sora', line: 'Clean lines only', board: 0, tint: '#8fd0fb' }, { id: 'rin', name: 'Rin', line: 'Headphones on, world off', board: 1, tint: '#cdbcff' },
  { id: 'leo', name: 'Leo', line: 'Big quiff, bigger smile', board: 0, tint: '#f4cd3f' },
  { id: 'jin', name: 'Jin', line: 'Says little, lands everything', board: 1, tint: '#7fd3dc' },
  { id: 'kuro', name: 'Kuro', line: 'Night rider', board: 2, tint: '#cf4a43' },
  { id: 'zed', name: 'Zed', line: 'Wired for speed', board: 3, tint: '#62e3da' },
  { id: 'nox', name: 'Nox', line: 'Small rider, loud wheels', board: 0, tint: '#4fb9c5' },
  { id: 'tao', name: 'Tao', line: 'Cargo pockets full of tricks', board: 1, tint: '#ee6f3c' },
  { id: 'raya', name: 'Raya', line: 'Never looks back', board: 2, tint: '#c078c8' },
  { id: 'akane', name: 'Akane', line: 'First to the corner', board: 3, tint: '#e23a3c' },
  { id: 'mint', name: 'Mint', line: 'Cool head, quick feet', board: 0, tint: '#a8e6e0' },
  { id: 'nova', name: 'Nova', line: 'Maps every line', board: 1, tint: '#43d5c3' },
  { id: 'yuna', name: 'Yuna', line: 'Half human, all balance', board: 2, tint: '#bfe3ee' },
  { id: 'skye', name: 'Skye', line: 'Rides for the view', board: 3, tint: '#8fcbea' },
  { id: 'blaze', name: 'Blaze', line: 'Takes the long gap', board: 0, tint: '#ee4b34' },
  { id: 'dario', name: 'Dario', line: 'Smooth as wet paint', board: 1, tint: '#5fb3bb' },
  { id: 'sol', name: 'Sol', line: 'Half zip, full send', board: 2, tint: '#f6df48' },
  { id: 'vera', name: 'Vera', line: 'Unimpressed, unbeaten', board: 3, tint: '#c7de58' },
  { id: 'mei', name: 'Mei', line: 'Quiet wheels, dark cloth', board: 0, tint: '#a79bb0' },
  { id: 'shiro', name: 'Shiro', line: 'Old ways, new tricks', board: 1, tint: '#cbbfae' },
];
/** hue shift in degrees, saturation and brightness multipliers */
export type Hsv = [number, number, number];
export interface Adj { top?: Hsv; pants?: Hsv; hair?: Hsv }
export interface Outfit { id: string; rider: CharId; /** model file in assets/char */ model: string; name: string; dots: [string, string]; adj?: Adj; /** animated fabric (shop) */ fabric?: string; /** an outfit any character can wear, joined to this one when it is put on */ dress?: string; /** the player's own colours and board; part of the id after `--` */ extras?: Extras }
const O = (rider: CharId, l: [string, string, string, string][]): Outfit[] => l.map(([k, name, a, b]) => ({ id: `${rider}-${k}`, rider, model: `${rider}-${k}`, name, dots: [a, b] }));
export const MODELS: Outfit[] = [
  ...O('kai', [['sunline', 'Sunline bomber', '#ffd15c', '#aab2c4'], ['courtside', 'Courtside varsity', '#6fa8e8', '#c9d6ea'], ['meadow', 'Meadow plaid', '#9bd8a6', '#efe4cd'], ['cloudline', 'Cloudline puffer', '#8fc7f2', '#ffe2a8']]),
  ...O('mika', [['coral', 'Coral hoodie', '#ff7d6e', '#ecd9b6'], ['cherry', 'Cherry varsity', '#ff9fb0', '#f7efe6'], ['butter', 'Butter dots', '#fff0b8', '#b7d9c3'], ['rosewater', 'Rosewater tie-dye', '#ffc9d6', '#d9ddf0']]),
  ...O('toma', [['tidal', 'Tidal windbreaker', '#63cfc8', '#f0876a'], ['sherbet', 'Sherbet tie-dye', '#ffb0a0', '#a9dcd6'], ['harbor', 'Harbor stripe', '#8fb9ee', '#f2e6cf'], ['apricot', 'Apricot bomber', '#ffb98a', '#cdbfd6']]),
  ...O('yuki', [['mint', 'Mint panel tee', '#c4f3e1', '#b9c79c'], ['snowcap', 'Snowcap puffer', '#c9f0f2', '#e6e0f2'], ['seaglass', 'Seaglass plaid', '#9fdcc9', '#f5ecd9'], ['moonrise', 'Moonrise hoodie', '#b9b4f0', '#eceaf8']]),
  ...O('sora', [['skyway', 'Skyway shell', '#8fd0fb', '#f3e8d5'], ['voltage', 'Voltage shell', '#c5d2ff', '#b9c4ee'], ['haze', 'Lilac camo', '#ded6f5', '#e9e6f2'], ['lemonade', 'Lemonade tee', '#fff3a6', '#a8d8f5']]),
  ...O('rin', [['lavender', 'Lavender stripe', '#cdbcff', '#dfe3ee'], ['bubblegum', 'Bubblegum split', '#ffb3d9', '#f6f1fb'], ['aurora', 'Aurora shell', '#a8f0e0', '#cfd3f3'], ['daisy', 'Daisy tee', '#fff9ef', '#bfe3b4']]),
  ...O('leo', [['own', 'Sunny zip hoodie', '#f4cd3f', '#d8c39c']]),
  ...O('jin', [['own', 'Split hoodie', '#302d33', '#6fd0de']]),
  ...O('kuro', [['own', 'Red pocket hoodie', '#2c2b2f', '#cf4a43']]),
  ...O('zed', [['own', 'Tech jacket', '#3d494e', '#62e3da']]),
  ...O('nox', [['own', 'Teal panel jacket', '#ebe5e3', '#4fb9c5']]),
  ...O('tao', [['own', 'Orange cargo jacket', '#ee6f3c', '#3c2c30']]),
  ...O('raya', [['own', 'Violet hoodie', '#99609f', '#2c292d']]),
  ...O('akane', [['own', 'Red track top', '#e23a3c', '#3b393e']]),
  ...O('mint', [['own', 'Cape sleeve hoodie', '#f3eff3', '#3a383f']]),
  ...O('nova', [['own', 'White anorak', '#f5f4f8', '#43d5c3']]),
  ...O('yuna', [['own', 'Off-shoulder knit', '#efe8ee', '#9fd3db']]),
  ...O('skye', [['own', 'Crop and bolero', '#f8f4f7', '#93cfe0']]),
  ...O('blaze', [['own', 'Quilted jacket', '#ee4b34', '#58565d']]),
  ...O('dario', [['own', 'Mountain hoodie', '#3b3841', '#a7d7e0']]),
  ...O('sol', [['own', 'Two-tone half zip', '#f6df48', '#7090b6']]),
  ...O('vera', [['own', 'Long parka', '#8f867e', '#c7de58']]),
  ...O('mei', [['own', 'Cowl set', '#3b363b', '#2f2b2f']]),
  ...O('shiro', [['own', 'Wrapped kimono', '#2c3849', '#cbbfae']]),
];
/** One premium outfit per rider and fabric, each cut from the garment that shows it best. */
const CUT: Partial<Record<CharId, [string, string]>> = { kai: ['cloudline', 'sunline'], mika: ['coral', 'cherry'], toma: ['tidal', 'apricot'], yuki: ['moonrise', 'snowcap'], sora: ['skyway', 'voltage'], rin: ['aurora', 'lavender'] };
export const PREMIUM: Outfit[] = CHARS.flatMap((c) => FABRICS.map((f, i) => ({ id: `${c.id}-${f.id}`, rider: c.id, model: `${c.id}-${CUT[c.id]?.[i % 2] ?? 'own'}`, name: f.name, dots: f.dots, fabric: f.id })));
/** Clothes for everyone. Nobody is offered their own outfit twice. */
export const SHARED: Outfit[] = CHARS.flatMap((c) => DRESSES.filter((d) => d.owner !== c.id).map((d) => ({ id: `${c.id}-${d.key}`, rider: c.id, model: `${c.id}+${d.key}`, name: d.name, dots: d.dots, dress: d.key })));
let list: Outfit[] = [...MODELS, ...PREMIUM], worn: Outfit[] = [];
/** The outfits for everyone that the admin shows. Whoever wears one that is hidden later goes back to an outfit of their own. */
export const setDresses = (keys: readonly string[]) => { list = list.filter((o) => !o.dress); worn = SHARED.filter((o) => keys.includes(o.dress!)); list.splice(list.findIndex((o) => o.fabric) < 0 ? list.length : list.findIndex((o) => o.fabric), 0, ...worn); };
/** Server rows: hidden built-ins, renamed built-ins and extra colourways. */
export interface OutfitRow { id: string; rider: string; model: string; name: string; adj: Adj | null; enabled: boolean; sort: number }
export function mergeOutfits(rows: OutfitRow[]) {
  const by = new Map(rows.map((r) => [r.id, r])), out = MODELS.filter((m) => by.get(m.id)?.enabled !== false).map((m) => ({ ...m, name: by.get(m.id)?.name ?? m.name }));
  for (const r of rows) { const m = MODELS.find((x) => x.id === r.model); if (r.enabled && m && !MODELS.some((x) => x.id === r.id)) out.push({ ...m, id: r.id, name: r.name, adj: r.adj ?? undefined, dots: [shift(m.dots[0], r.adj?.top), shift(m.dots[1], r.adj?.pants)] }); }
  list = [...(out.length ? out : MODELS), ...worn, ...PREMIUM.filter((p) => by.get(p.id)?.enabled !== false)];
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
/** The characters the admin shows to players, in the admin's order, and the one new players start as. */
let cast: CharId[] = [...FIRST_RIDERS], lead: CharId = FIRST_RIDERS[0];
export const setCast = (s: Cast) => { cast = openRiders(s); lead = cast.includes(s.defaultRider) ? s.defaultRider : cast[0]; };
export const roster = () => cast.map((id) => CHARS.find((c) => c.id === id)!), starter = () => lead;
/** Whoever was asked for, if players may use them; otherwise the starter. */
export const playable = (x: unknown): CharId => (cast.includes(x as CharId) ? (x as CharId) : starter());
/** Company for a run: other shown characters first, then, when only a few are shown, familiar faces in different clothes. */
export function rivals(me: Outfit, n: number, saved: (r: CharId) => string | null | undefined = () => null): Outfit[] {
  const out = cast.filter((r) => r !== me.rider).slice(0, n).map((r) => wear(r, saved(r))), used = new Set([readLook(me.id).id, ...out.map((o) => readLook(o.id).id)]), more = cast.flatMap((r) => outfits(r)).filter((o) => !used.has(o.id)).sort((a, b) => Number(!!a.fabric) - Number(!!b.fabric));
  while (out.length < n) out.push(more.shift() ?? wear(cast[out.length % cast.length])); return out;
}

/** CPU twin of the shader's recolouring, for swatches in menus. */
export function shift(hex: string, h?: Hsv) {
  if (!h) return hex; const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255), a = (h[0] * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a), k = (1 - co) / 3, q = Math.sqrt(1 / 3) * si;
  const m = [co + k, k - q, k + q, k + q, co + k, k - q, k - q, k + q, co + k], r = [0, 1, 2].map((i) => c[0] * m[i * 3] + c[1] * m[i * 3 + 1] + c[2] * m[i * 3 + 2]), l = r[0] * 0.3 + r[1] * 0.59 + r[2] * 0.11;
  return '#' + r.map((x) => Math.round(Math.min(1, Math.max(0, (l + (x - l) * h[1]) * h[2])) * 255).toString(16).padStart(2, '0')).join('');
}
