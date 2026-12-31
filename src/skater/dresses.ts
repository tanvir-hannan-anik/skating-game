import type { DressKey } from '../../shared/dresses';
import type { RiderId } from '../../shared/riders';
/** Outfits every character can wear. Each is cut once per body; the wearer's head, hair and skin are joined to it when it is put on (chr.ts). Made in tools/fitroom. */
export interface Dress { key: DressKey; name: string; dots: [string, string]; /** its id in the fitting room */ room: string; /** whose own outfit it is */ owner?: RiderId }
const D = (key: DressKey, room: string, name: string, a: string, b: string, owner?: RiderId): Dress => ({ key, room, name, dots: [a, b], owner });
export const DRESSES: Dress[] = [
  D('ember', 'c1', 'Ember hoodie', '#f3ede1', '#7fa3cc'),
  D('block', 'c2', 'Colour block', '#1fa69a', '#ff7a59'),
  D('sunset', 'c3', 'Sunset fade', '#ff7f86', '#8a5bd6'),
  D('rainbow', 'c4', 'Rainbow sleeve', '#2a2d3a', '#ffb13d'),
  D('mintzip', 'c5', 'Mint zip hoodie', '#a9dfc9', '#a9c3de'),
  D('denim', 'c6', 'Open denim', '#5b87bd', '#2c2f38'),
  D('letter', 'c7', 'Letter jacket', '#20386b', '#f7efdf'),
  D('bomber', 'c8', 'Olive bomber', '#5b6a49', '#ff8a3d'),
  D('flannel', 'c9', 'Open flannel', '#d9483b', '#6d92bf'),
  D('aloha', 'c10', 'Aloha shirt', '#0f8f93', '#ff9d6b'),
  D('wave', 'c11', 'Great wave', '#f6f1e4', '#1f4f7a'),
  D('coast', 'c12', 'Coast windbreaker', '#3fb7c9', '#ff8f6b'),
  D('track', 'c13', 'Track suit', '#b3283a', '#ffc94d'),
  D('puffer', 'c14', 'Lilac puffer', '#b9a5ee', '#ece8f7'),
  D('cloud', 'c15', 'Cloud sweatshirt', '#8fc4f2', '#fbf6ea'),
  D('twotone', 'c16', 'Two-tone hoodie', '#ff6f61', '#2f5fd0'),
  D('white', 'n1', 'White tee', '#f7f7f9', '#5f86b8'),
  D('grey', 'n2', 'Grey hoodie', '#bfc4cd', '#31343d'),
  D('black', 'n3', 'Black tee', '#2d3038', '#dccba6'),
  D('navy', 'n4', 'Navy bomber', '#2f4468', '#a9afb9'),
  D('sage', 'n5', 'Sage sweatshirt', '#93ac8a', '#f1e8d6'),
  D('stripe', 'n6', 'Striped tee', '#3a5c92', '#f7f7f9'),
  D('maroon', 'n7', 'Maroon long sleeve', '#8c3340', '#c9b084'),
  D('sky', 'n8', 'Sky shirt', '#b3d0ec', '#f1ece2'),
  D('sunny', 'r1', 'Sunny zip hoodie', '#f4cd3f', '#d8c39c', 'leo'),
  D('split', 'r2', 'Split hoodie', '#302d33', '#6fd0de', 'jin'),
  D('redpocket', 'r3', 'Red pocket hoodie', '#2c2b2f', '#cf4a43', 'kuro'),
  D('tech', 'r4', 'Tech jacket', '#3d494e', '#62e3da', 'zed'),
  D('panel', 'r5', 'Teal panel jacket', '#ebe5e3', '#4fb9c5', 'nox'),
  D('cargo', 'r6', 'Orange cargo jacket', '#ee6f3c', '#3c2c30', 'tao'),
  D('violet', 'r7', 'Violet hoodie', '#99609f', '#2c292d', 'raya'),
  D('sprint', 'r8', 'Red track top', '#e23a3c', '#3b393e', 'akane'),
  D('cape', 'r9', 'Cape sleeve hoodie', '#f3eff3', '#3a383f', 'mint'),
  D('anorak', 'r10', 'White anorak', '#f5f4f8', '#43d5c3', 'nova'),
  D('knit', 'r11', 'Off-shoulder knit', '#efe8ee', '#9fd3db', 'yuna'),
  D('bolero', 'r12', 'Crop and bolero', '#f8f4f7', '#93cfe0', 'skye'),
  D('quilt', 'r13', 'Quilted jacket', '#ee4b34', '#58565d', 'blaze'),
  D('mountain', 'r14', 'Mountain hoodie', '#3b3841', '#a7d7e0', 'dario'),
  D('halfzip', 'r15', 'Two-tone half zip', '#f6df48', '#7090b6', 'sol'),
  D('parka', 'r16', 'Long parka', '#8f867e', '#c7de58', 'vera'),
  D('cowl', 'r17', 'Cowl set', '#3b363b', '#2f2b2f', 'mei'),
  D('kimono', 'r18', 'Wrapped kimono', '#2c3849', '#cbbfae', 'shiro'),
];
/** The five bodies, by the letter their clothes are filed under. */
export type Body = 'm' | 's' | 'g' | 'h' | 'v';
const BODIES: Partial<Record<RiderId, Body>> = { toma: 's', rin: 'h', yuki: 'v', mika: 'g', raya: 'g', akane: 'g', mint: 'g', nova: 'g', yuna: 'g', skye: 'g', vera: 'g', mei: 'g' };
export const bodyOf = (r: RiderId): Body => BODIES[r] ?? 'm';
/** Where a character's head comes from: a model of theirs without anything on the hair. */
const HEADS: Partial<Record<RiderId, string>> = { kai: 'kai-sunline', mika: 'mika-butter', toma: 'toma-tidal', yuki: 'yuki-mint', sora: 'sora-skyway', rin: 'rin-lavender', skye: 'skye-head', sol: 'sol-head' };
export const headOf = (r: RiderId) => HEADS[r] ?? `${r}-own`;
