/** Six original riders. Bodies, faces and hair start from VRoid's CC0 samples; every outfit here is built in garments.ts / lab.ts. */
export interface Look {
  id: string; body: string; hair: string; hairScale?: number; hairY?: number; hairZ?: number; tall: number; hairCol: [string, string, string]; hairTip?: [string, string, string]; eye?: string; brow: string; smile: number;
  top: { kind: 'jacket' | 'hoodie' | 'tee'; base: string; yoke?: string; sleeve?: string; rib: string; lining: string; tee: string; stripe?: string; trim: string; open: boolean; collar?: boolean; gloss: number };
  pants: { base: string; pocket: string; strap?: string; short?: boolean; cuff: string; gloss: number };
  shoes: [string, string, string, string]; sock: string; cap?: [string, string]; phones?: [string, string];
}
export const ROSTER: Look[] = [
  { id: 'kai', body: 'HairSample_Male', hair: 'HairSample_Male', tall: 1.76, hairCol: ['#12131c', '#2b2e40', '#7c86a8'], brow: '#1c1d28', eye: '#d98a2b', smile: 0.25,
    top: { kind: 'jacket', base: '#ffd15c', rib: '#454b5c', lining: '#ff9f45', tee: '#fbf8f1', trim: '#454b5c', open: true, collar: true, gloss: 0.95 }, pants: { base: '#aab2c4', pocket: '#97a0b4', strap: '#454b5c', cuff: '#8b94a8', gloss: 0.5 }, shoes: ['#ffffff', '#fdf6e3', '#ffbf3d', '#ffffff'], sock: '#ffffff' },
  { id: 'toma', body: 'Sakurada_Fumiriya', hair: 'Sakurada_Fumiriya', tall: 1.82, hairCol: ['#a8262f', '#f2645c', '#ffc2a8'], hairTip: ['#5b1c2c', '#93313f', '#d9756b'], brow: '#8a2a2e', eye: '#e8b13a', smile: 0.5,
    top: { kind: 'jacket', base: '#63cfc8', yoke: '#ff9d62', rib: '#3aa39f', lining: '#e9fbf6', tee: '#fff6e6', trim: '#ffffff', open: true, gloss: 1 }, pants: { base: '#f0876a', pocket: '#e2765a', cuff: '#d9694f', short: true, gloss: 0.55 }, shoes: ['#ffffff', '#e9f3ff', '#5aa9f0', '#ff7f5c'], sock: '#ffffff' },
  { id: 'sora', body: 'HairSample_Male', hair: 'Vita', tall: 1.74, hairCol: ['#7f8fc0', '#dfe6fa', '#ffffff'], brow: '#8d97bd', eye: '#3fa7f0', smile: 0.15,
    top: { kind: 'jacket', base: '#8fd0fb', yoke: '#f7fbff', rib: '#4f7fc4', lining: '#ffffff', tee: '#4f7fc4', trim: '#ffffff', open: false, collar: true, gloss: 1 }, pants: { base: '#f3e8d5', pocket: '#e6d8c0', strap: '#4f7fc4', cuff: '#dccbb0', gloss: 0.5 }, shoes: ['#ffffff', '#f6faff', '#6fb8f7', '#ffffff'], sock: '#8fd0fb' },
  { id: 'mika', body: 'Sendagaya_Shino', hair: 'Sendagaya_Shino', tall: 1.66, hairCol: ['#15131d', '#2f2b3f', '#8f86b5'], brow: '#201d2b', eye: '#c9482f', smile: 0.35,
    top: { kind: 'hoodie', base: '#ff7d6e', rib: '#fff4ec', lining: '#ffd9cf', tee: '#ffffff', trim: '#ffffff', open: false, gloss: 0.8 }, pants: { base: '#ecd9b6', pocket: '#dec9a2', strap: '#4a4350', cuff: '#d2bb92', gloss: 0.5 }, shoes: ['#ffffff', '#fff4ec', '#ff7d6e', '#ffffff'], sock: '#ffffff', cap: ['#4a4350', '#ff7d6e'] },
  { id: 'yuki', body: 'Victoria_Rubin', hair: 'Sendagaya_Shino', tall: 1.7, hairCol: ['#a79fd0', '#efeafc', '#ffffff'], brow: '#a29bc6', eye: '#3dc7b0', smile: 0.3,
    top: { kind: 'tee', base: '#c4f3e1', yoke: '#ffffff', rib: '#8adbc0', lining: '#ffffff', tee: '#ffffff', stripe: '#8adbc0', trim: '#5fc4a6', open: false, gloss: 0.7 }, pants: { base: '#b9c79c', pocket: '#a8b789', strap: '#6d7a56', cuff: '#9cab7d', gloss: 0.5 }, shoes: ['#fff7ea', '#f0cf9c', '#8adbc0', '#ffffff'], sock: '#ffffff' },
  { id: 'rin', body: 'Sendagaya_Shibu', hair: 'Sendagaya_Shibu', tall: 1.64, hairCol: ['#2c2350', '#5b4797', '#c3a8ff'], brow: '#3a2f66', eye: '#4fb4ff', smile: 0.35,
    top: { kind: 'hoodie', base: '#cdbcff', sleeve: '#cdbcff', stripe: '#ffffff', rib: '#a993f0', lining: '#efe8ff', tee: '#ffffff', trim: '#ffffff', open: false, gloss: 0.9 }, pants: { base: '#dfe3ee', pocket: '#ced4e3', cuff: '#bfc6d9', gloss: 0.6 }, shoes: ['#ffffff', '#ffffff', '#cdbcff', '#f7a8d8'], sock: '#ffffff', phones: ['#ffffff', '#f79ad0'] },
];
