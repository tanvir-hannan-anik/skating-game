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
export type TrailId = 'fire' | 'dragon' | 'stars' | 'light' | 'aurora' | 'frost' | 'bolt';
export interface Deck { id: string; name: string; price: number; line?: string; /** background, two accents */ ink: [string, string, string]; art: 'stripes' | 'wave' | 'checker' | 'ridge' | 'carbon' | 'sakura' | 'sunset' | 'koi' | 'tiger' | 'facet' | 'hotrod' | 'lava' | 'stars' | 'grid' | 'dragon' | 'aurora' | 'frost' | 'thunder'; wheel: string; /** light under the board, colour pair it breathes between */ glow?: [string, string]; /** what it leaves behind on the road */ trail?: TrailId; /** the picture itself scrolls */ flow?: boolean }
export const DECKS: Deck[] = [
  { id: 'own', name: "Rider's own", price: 0, ink: ['#efe6d6', '#d0432b', '#1f2a3a'], art: 'stripes', wheel: '#e25a3c' },
  { id: 'brick', name: 'Retro stripe', price: 0, ink: ['#efe6d6', '#d0432b', '#1f2a3a'], art: 'stripes', wheel: '#e25a3c' }, { id: 'navy', name: 'Great wave', price: 0, ink: ['#14334d', '#d9472f', '#f7f1e2'], art: 'wave', wheel: '#f1ead9' },
  { id: 'taxi', name: 'Checker cab', price: 0, ink: ['#f2b92e', '#17171c', '#f7f1e2'], art: 'checker', wheel: '#17171c' }, { id: 'pine', name: 'Pine ridge', price: 0, ink: ['#2f6f7e', '#f0a86a', '#f3e7cf'], art: 'ridge', wheel: '#f1ead9' },
  { id: 'carbon', name: 'Carbon GT', price: 200, ink: ['#1b1d22', '#3a3f48', '#e8402f'], art: 'carbon', wheel: '#e8402f' }, { id: 'sakura', name: 'Sakura moon', price: 250, ink: ['#fbe3ea', '#f07fa8', '#6e3047'], art: 'sakura', wheel: '#f7a8c4' }, { id: 'sunset', name: 'Sunset drive', price: 250, ink: ['#2a1850', '#ff7a45', '#ffd15c'], art: 'sunset', wheel: '#ffd15c' },
  { id: 'lava', name: 'Lava flow', price: 600, line: 'Leaves embers and flames', ink: ['#1a0d0c', '#ff5a14', '#ffc23a'], art: 'lava', wheel: '#ff6a1f', glow: ['#ff4a10', '#ffb02a'], trail: 'dragon', flow: true }, { id: 'stardust', name: 'Stardust', price: 700, line: 'Leaves a trail of stars', ink: ['#120f33', '#8a5cff', '#d9f0ff'], art: 'stars', wheel: '#b9a4ff', glow: ['#6a4dff', '#ff5fd0'], trail: 'stars' }, { id: 'neon', name: 'Neon runner', price: 800, line: 'Draws two lines of light', ink: ['#0d1220', '#25e6ff', '#ff3d9a'], art: 'grid', wheel: '#7df4ff', glow: ['#25e6ff', '#ff3d9a'], trail: 'light', flow: true },
  { id: 'koi', name: 'Koi pond', price: 300, ink: ['#125468', '#f0572f', '#fff6ea'], art: 'koi', wheel: '#fff6ea' }, { id: 'tiger', name: 'Tiger', price: 300, ink: ['#ff8c1f', '#1a1412', '#ffe14a'], art: 'tiger', wheel: '#1a1412' }, { id: 'facet', name: 'Prism facets', price: 350, ink: ['#3a7bff', '#ff4fa0', '#ffffff'], art: 'facet', wheel: '#7de0ff' }, { id: 'hotrod', name: 'Hot rod', price: 350, ink: ['#14161d', '#e8301c', '#ffc02a'], art: 'hotrod', wheel: '#e8301c' },
  { id: 'dragon', name: 'Golden dragon', price: 1200, line: 'Flames run along both sides', ink: ['#5c0f10', '#ff4a1a', '#ffc64a'], art: 'dragon', wheel: '#ffc64a', glow: ['#ff3a10', '#ffd04a'], trail: 'dragon' }, { id: 'frost', name: 'Frostbite', price: 1200, line: 'Freezes the ground behind you', ink: ['#a8ddf7', '#4aa8ee', '#ffffff'], art: 'frost', wheel: '#dff6ff', glow: ['#5ab8ff', '#e8fbff'], trail: 'frost' },
  { id: 'aurora', name: 'Northern lights', price: 1400, line: 'A soft glow low behind you', ink: ['#0c2142', '#3dffb0', '#a86bff'], art: 'aurora', wheel: '#7dffd0', glow: ['#2dffa8', '#9a5cff'], trail: 'aurora' }, { id: 'thunder', name: 'Thunderstruck', price: 1600, line: 'Lightning chases the board', ink: ['#1a1f48', '#7fb4ff', '#c79bff'], art: 'thunder', wheel: '#cfe2ff', glow: ['#5a8cff', '#d6c2ff'], trail: 'bolt' },
];
export type HatKind = 'cap' | 'snapback' | 'trucker' | 'beanie' | 'bucket' | 'straw' | 'cowboy' | 'tophat' | 'santa' | 'beret' | 'kasa' | 'crown';
export interface Hat { id: string; name: string; price: number; kind: HatKind; /** cloth, trim, badge */ ink: [string, string, string]; mark?: 'flame' | 'star' | 'bolt' | 'E' | 'ears' | 'stripe' }
const H = (id: string, name: string, price: number, kind: HatKind, ink: Hat['ink'], mark?: Hat['mark']): Hat => ({ id, name, price, kind, ink, mark });
/** Position in this list travels in a look, so only ever append. */
export const HATS: Hat[] = [
  H('none', 'No hat', 0, 'cap', ['#d8cbb4', '#d8cbb4', '#d8cbb4']), H('ember', 'Ember cap', 0, 'cap', ['#e2512f', '#8f2a1c', '#ffd15c'], 'flame'), H('ink', 'Ink cap', 0, 'cap', ['#2b2c38', '#14151d', '#f4efe4'], 'E'), H('sky', 'Sky cap', 60, 'cap', ['#7cc0f2', '#ffffff', '#ffffff'], 'star'), H('blush', 'Blush cap', 60, 'cap', ['#ffb3cd', '#f47fa8', '#ffffff'], 'star'),
  H('volt', 'Volt snapback', 120, 'snapback', ['#272a3a', '#c8f135', '#c8f135'], 'bolt'), H('royal', 'Royal snapback', 120, 'snapback', ['#3a5fd0', '#ffd24a', '#ffd24a'], 'star'), H('trucker', 'Road trucker', 100, 'trucker', ['#2f7a63', '#fff4dc', '#e2512f'], 'flame'),
  H('snowball', 'Snowball beanie', 120, 'beanie', ['#d8432f', '#fff6ec', '#ffffff'], 'stripe'), H('kitty', 'Kitty beanie', 180, 'beanie', ['#3a3550', '#57507a', '#ff9ac4'], 'ears'), H('bucket', 'Bucket hat', 140, 'bucket', ['#f2d9a8', '#c79a5c', '#e2512f']), H('straw', 'Summer straw', 160, 'straw', ['#f3d487', '#dcb35c', '#d8432f']), H('beret', 'Artist beret', 160, 'beret', ['#a63446', '#6d1f2f', '#6d1f2f']),
  H('kasa', 'Rice hat', 180, 'kasa', ['#ecd7a0', '#c9a765', '#b5382c']), H('santa', 'Santa hat', 220, 'santa', ['#d62f2a', '#ffffff', '#ffffff']), H('cowboy', 'Cowboy hat', 240, 'cowboy', ['#a9713f', '#5f3b22', '#f2c14a']), H('tophat', 'Magician top hat', 300, 'tophat', ['#23222e', '#b3324a', '#f2c14a']), H('crown', 'Golden crown', 900, 'crown', ['#ffc93c', '#d8921c', '#ff3f5e']),
];
/** Hats with a peak can be worn either way round. */
export const turns = (h: Hat) => h.kind === 'cap' || h.kind === 'snapback' || h.kind === 'trucker';
/** What a player changed on top of an outfit, as positions in the lists above. */
export interface Extras { hair: number; top: number; pants: number; deck: number; hat: number; /** 1 = the peak points backwards */ back: number }
export const PLAIN: Extras = { hair: 0, top: 0, pants: 0, deck: 0, hat: 0, back: 0 };
const KEYS: [keyof Extras, string, readonly unknown[]][] = [['hair', 'h', HAIRS], ['top', 't', CLOTHS], ['pants', 'p', CLOTHS], ['deck', 'b', DECKS], ['hat', 'c', HATS], ['back', 'r', [0, 1]]];
/** `kai-sunline--h3b9`: short enough to travel in the room protocol's outfit field, readable by older clients as an unknown outfit. */
export const packLook = (id: string, x: Extras) => { const s = KEYS.map(([k, c]) => (x[k] ? c + x[k].toString(36) : '')).join(''); return s ? `${id}--${s}` : id; };
export function readLook(id: string): { id: string; x: Extras } { const [base, s = ''] = id.split('--'), x = { ...PLAIN }; for (let i = 0; i + 1 < s.length; i += 2) { const e = KEYS.find(([, c]) => c === s[i]), n = parseInt(s[i + 1], 36); if (e && n < e[2].length) x[e[0]] = n; } return { id: base, x }; }
