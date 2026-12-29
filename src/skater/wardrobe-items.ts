/** Everything in the shop that is not a modelled outfit: colours, animated fabrics and boards. No graphics code, so tests and menus can use it. */
export interface Swatch { id: string; name: string; /** display colour, empty for "leave as designed" */ hex: string; price: number; /** animated hair */ fx?: 1 | 2 }
const S = (id: string, name: string, hex: string, price = 0, fx?: 1 | 2): Swatch => ({ id, name, hex, price, fx });
/** Order matters: a look is shared online by its position in these lists. Only ever append. */
export const HAIRS = [S('own', 'Natural', ''), S('ink', 'Ink', '#2b2733'), S('cocoa', 'Cocoa', '#7d4c33'), S('honey', 'Honey', '#eec873'), S('ash', 'Ash', '#d5d9e6'), S('cherry', 'Cherry', '#d2412f'), S('peach', 'Peach pink', '#ff9ac4', 80), S('sky', 'Sky blue', '#5a9bff', 80), S('mint', 'Mint', '#74e3bd', 80), S('grape', 'Grape', '#9b70ff', 80), S('rainbow', 'Living rainbow', '#ff7ad1', 500, 1), S('ember', 'Burning ember', '#ff6a1f', 500, 2)];
export const CLOTHS = [S('own', 'Original', ''), S('chalk', 'Chalk', '#f1ede4'), S('coal', 'Coal', '#33323d'), S('brick', 'Brick', '#cf4a35'), S('ocean', 'Ocean', '#3d78c9'), S('moss', 'Moss', '#5c9a55'), S('sun', 'Sun', '#f4c23f'), S('rose', 'Rose', '#f48bab', 40), S('violet', 'Violet', '#8a6be0', 40), S('teal', 'Teal', '#2fa8a0', 40), S('tang', 'Tangerine', '#f58331', 40), S('wine', 'Wine', '#7d2744', 40)];
/** Animated fabrics. `n` is the shader's number for it. */
export interface Fabric { id: string; n: number; name: string; line: string; price: number; dots: [string, string]; drape: 'cape' | 'scarf' | null }
export const FABRICS: Fabric[] = [
  { id: 'blossom', n: 1, name: 'Falling blossom', line: 'Petals drift down the cloth', price: 600, dots: ['#ffd3e2', '#f5a3c2'], drape: 'scarf' },
  { id: 'tide', n: 2, name: 'Rising tide', line: 'Light ripples over deep water', price: 700, dots: ['#2ec4d6', '#0c4f8a'], drape: 'cape' },
  { id: 'inferno', n: 3, name: 'Inferno', line: 'Flames climb from the hem', price: 900, dots: ['#ff7a1a', '#2a1414'], drape: 'cape' },
  { id: 'circuit', n: 4, name: 'Neon circuit', line: 'Pulses race along glowing lines', price: 900, dots: ['#25e6ff', '#171a30'], drape: null },
  { id: 'galaxy', n: 5, name: 'Galaxy', line: 'Stars twinkle in a slow nebula', price: 1200, dots: ['#7a4dff', '#101038'], drape: 'cape' },
  { id: 'prism', n: 6, name: 'Prism', line: 'Colour shifts as you move', price: 1500, dots: ['#b8fff0', '#ffb6f3'], drape: 'scarf' },
];
export interface Deck { id: string; name: string; price: number; /** background, two accents */ ink: [string, string, string]; art: 'waves' | 'sakura' | 'sunset' | 'carbon' | 'lava' | 'stars' | 'grid'; wheel: string; /** light under the board, colour pair it breathes between */ glow?: [string, string] }
export const DECKS: Deck[] = [
  { id: 'own', name: "Rider's own", price: 0, ink: ['#e8dfcf', '#d0432b', '#1f2a3a'], art: 'waves', wheel: '#e25a3c' },
  { id: 'brick', name: 'Brick wave', price: 0, ink: ['#e8dfcf', '#d0432b', '#1f2a3a'], art: 'waves', wheel: '#e25a3c' }, { id: 'navy', name: 'Navy wave', price: 0, ink: ['#16324a', '#f0b233', '#e9e4d8'], art: 'waves', wheel: '#f1ead9' },
  { id: 'taxi', name: 'Taxi wave', price: 0, ink: ['#e6b33a', '#1c1c22', '#c23a5b'], art: 'waves', wheel: '#e25a3c' }, { id: 'pine', name: 'Pine wave', price: 0, ink: ['#2f6f5e', '#f3e7cf', '#e0632e'], art: 'waves', wheel: '#f1ead9' },
  { id: 'carbon', name: 'Carbon', price: 200, ink: ['#1b1d22', '#3a3f48', '#e8402f'], art: 'carbon', wheel: '#e8402f' }, { id: 'sakura', name: 'Sakura', price: 250, ink: ['#fbe3ea', '#f07fa8', '#7a3350'], art: 'sakura', wheel: '#f7a8c4' }, { id: 'sunset', name: 'Sunset strip', price: 250, ink: ['#2a1850', '#ff7a45', '#ffd15c'], art: 'sunset', wheel: '#ffd15c' },
  { id: 'lava', name: 'Lava flow', price: 600, ink: ['#1a0d0c', '#ff5a14', '#ffc23a'], art: 'lava', wheel: '#ff6a1f', glow: ['#ff4a10', '#ffb02a'] }, { id: 'stardust', name: 'Stardust', price: 700, ink: ['#120f33', '#8a5cff', '#d9f0ff'], art: 'stars', wheel: '#b9a4ff', glow: ['#6a4dff', '#ff5fd0'] }, { id: 'neon', name: 'Neon runner', price: 800, ink: ['#0d1220', '#25e6ff', '#ff3d9a'], art: 'grid', wheel: '#7df4ff', glow: ['#25e6ff', '#ff3d9a'] },
];
/** What a player changed on top of an outfit, as positions in the lists above. */
export interface Extras { hair: number; top: number; pants: number; deck: number }
export const PLAIN: Extras = { hair: 0, top: 0, pants: 0, deck: 0 };
const KEYS: [keyof Extras, string, readonly unknown[]][] = [['hair', 'h', HAIRS], ['top', 't', CLOTHS], ['pants', 'p', CLOTHS], ['deck', 'b', DECKS]];
/** `kai-sunline--h3b9`: short enough to travel in the room protocol's outfit field, readable by older clients as an unknown outfit. */
export const packLook = (id: string, x: Extras) => { const s = KEYS.map(([k, c]) => (x[k] ? c + x[k].toString(36) : '')).join(''); return s ? `${id}--${s}` : id; };
export function readLook(id: string): { id: string; x: Extras } { const [base, s = ''] = id.split('--'), x = { ...PLAIN }; for (let i = 0; i + 1 < s.length; i += 2) { const e = KEYS.find(([, c]) => c === s[i]), n = parseInt(s[i + 1], 36); if (e && n < e[2].length) x[e[0]] = n; } return { id: base, x }; }
