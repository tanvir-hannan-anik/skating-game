/** Outfits any character can wear, by key. They stay hidden until the admin shows them. */
export const DRESS_KEYS = ['ember', 'block', 'sunset', 'rainbow', 'mintzip', 'denim', 'letter', 'bomber', 'flannel', 'aloha', 'wave', 'coast', 'track', 'puffer', 'cloud', 'twotone', 'white', 'grey', 'black', 'navy', 'sage', 'stripe', 'maroon', 'sky', 'sunny', 'split', 'redpocket', 'tech', 'panel', 'cargo', 'violet', 'sprint', 'cape', 'anorak', 'knit', 'bolero', 'quilt', 'mountain', 'halfzip', 'parka', 'cowl', 'kimono'] as const;
export type DressKey = (typeof DRESS_KEYS)[number];
/** Accepts anything; keeps the known ones, each once, in wardrobe order. */
export const cleanDresses = (x: unknown): DressKey[] => (Array.isArray(x) ? DRESS_KEYS.filter((k) => x.includes(k)) : []);
