/** The songs that come with the game, and the ones the admin adds. Shared by the game, the Worker and the admin page. */
export interface Song { id: string; title: string; artist: string }
export interface Track extends Song { kind: 'calm' | 'song'; licence: string; link: string }
const H = (id: string, title: string): Track => ({ id, title, artist: 'HoliznaCC0', kind: 'calm', licence: 'CC0', link: 'https://freemusicarchive.org/music/holiznacc0/' }), J = (id: string, title: string, page: string): Track => ({ id, title, artist: 'Josh Woodward', kind: 'song', licence: 'CC BY 4.0', link: `https://www.joshwoodward.com/song/${page}` });
export const TRACKS: Track[] = [H('calm-currents', 'Calm Currents'), H('tokyo-sunset', 'Tokyo Sunset'), H('one-night-in-france', 'One Night In France'), H('still-life', 'Still Life'), H('bubbles', 'Bubbles'), H('blue-skies', 'Blue Skies'), J('crazy-glue', 'Crazy Glue', 'CrazyGlue'), J('she-dreams-in-blue', 'She Dreams in Blue', 'SheDreamsinBlue'), J('im-letting-go', "I'm Letting Go", 'ImLettingGo'), J('let-it-in', 'Let It In', 'LetItIn')];
/** The game's own music: no singing, always there unless a player chooses a song. */
export const THEME: Track = H('theme', 'Sense Of Purpose');
export interface Music { /** the theme behind every mode, and songs for whoever wants them */ on: boolean; /** players see the song list and can choose */ radio: boolean; /** songs of the game that are switched off */ off: string[]; /** added by the admin */ own: Song[] }
export const MUSIC: Music = { on: true, radio: true, off: [], own: [] };
export const MAX_SONGS = 30, MAX_BYTES = 12_000_000, PART = 1_000_000, SONG_ID = /^u[a-z0-9]{10}$/;
const text = (v: unknown, n: number) => (typeof v === 'string' ? [...v.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, n).join('') : '');
export const cleanSong = (v: any): Song | null => { const title = text(v?.title, 60); return SONG_ID.test(v?.id) && title ? { id: v.id, title, artist: text(v?.artist, 60) } : null; };
export function cleanMusic(v: any): Music { const own = (Array.isArray(v?.own) ? v.own : []).map(cleanSong).filter((s: Song | null, i: number, l: (Song | null)[]) => s && l.findIndex((o) => o?.id === s.id) === i).slice(0, MAX_SONGS) as Song[]; return { on: v?.on !== false, radio: v?.radio !== false, off: TRACKS.map((t) => t.id).filter((id) => Array.isArray(v?.off) && v.off.includes(id)), own }; }
export const songUrl = (id: string) => (SONG_ID.test(id) ? `/api/song/${id}` : `/assets/music/${id}.mp3`);
/** Songs a player may choose; none of them starts by itself. The admin's own come first. */
export const playlist = (m: Music): Song[] => (m.on && m.radio ? [...m.own, ...TRACKS.filter((x) => !m.off.includes(x.id))] : []);
/** What an uploaded file really is, from its first bytes; its name and type are not trusted. */
export function audioType(b: Uint8Array): string | null { const s = String.fromCharCode(...b.slice(0, 12)); if (s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'audio/mpeg'; if (s.startsWith('OggS')) return 'audio/ogg'; if (s.slice(4, 8) === 'ftyp') return 'audio/mp4'; return null; }
