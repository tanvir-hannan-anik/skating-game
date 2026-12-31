/** Play records: what the game reports while it is open, and how a browser's own words become readable names. */
import { RIDER_IDS } from './riders';
import { ROAD_IDS, cleanName, type SeasonId } from './settings';
export const PULSE = 30_000, /** no word for this long means the player has gone */ GONE = 75_000, SITE_IDS = ['golden', 'neon', 'harbor'] as const;
export type RunMode = 'race' | 'park' | 'free' | 'city';
export interface RunNote { id: string; mode: RunMode; /** a road or a stadium */ place: string; season: SeasonId | ''; rider: string; online: boolean; /** seconds since it began, pauses included */ ago: number; /** seconds really played */ secs: number; score: number; end: 'live' | 'done' | 'quit' }
export interface Pulse { v: string; s: string; name: string; state: 'menu' | 'play' | 'away'; from: string; model: string; osv: string; touch: boolean; brave: boolean; runs: RunNote[] }
const ID = /^[a-f0-9]{24}$/, str = (v: unknown, n: number) => cleanName(v, n), int = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0), one = <T extends string>(v: unknown, l: readonly T[]): T | undefined => (l.includes(v as T) ? (v as T) : undefined);
function cleanRun(x: any): RunNote | null {
  const mode = one<RunMode>(x?.mode, ['race', 'park', 'free', 'city']), end = one(x?.end, ['live', 'done', 'quit'] as const); if (!mode || !end || !ID.test(x.id)) return null;
  const place = mode === 'city' ? '' : one<string>(x.place, mode === 'race' ? ROAD_IDS : SITE_IDS); if (place === undefined) return null;
  return { id: x.id, mode, place, season: one<SeasonId>(x.season, ['clear', 'autumn', 'rain']) ?? '', rider: one<string>(x.rider, RIDER_IDS) ?? '', online: x.online === true, ago: int(x.ago, 86400), secs: int(x.secs, 86400), score: int(x.score, 5_000_000), end };
}
/** Anything in, a safe report out, or null when it is not one. */
export function cleanPulse(x: any): Pulse | null {
  if (!x || !ID.test(x.v) || !ID.test(x.s)) return null; const state = one(x.state, ['menu', 'play', 'away'] as const); if (!state) return null;
  return { v: x.v, s: x.s, name: str(x.name, 16), state, from: str(x.from, 80).toLowerCase(), model: str(x.model, 40), osv: str(x.osv, 20), touch: x.touch === true, brave: x.brave === true, runs: (Array.isArray(x.runs) ? x.runs.slice(0, 8) : []).map(cleanRun).filter((r: RunNote | null): r is RunNote => !!r) };
}

export const isBot = (ua: string) => !ua || /bot\b|crawl|spider|slurp|facebookexternalhit|headless|preview|lighthouse|curl|python|monitor/i.test(ua);
export interface Agent { device: 'Phone' | 'Tablet' | 'Computer'; model: string; os: string; browser: string }
const MAKERS: [RegExp, string][] = [[/^(SM|GT|SC)-/i, 'Samsung'], [/^RMX/i, 'realme'], [/^CPH/i, 'OPPO / OnePlus'], [/^I2\d{3}/, 'iQOO'], [/^V2\d{3}/, 'vivo'], [/^(M2|2[0-9]{3,}[A-Z0-9]*|MI |Mi |Redmi|POCO)/, 'Xiaomi'], [/^Infinix/i, ''], [/^TECNO/i, ''], [/^itel/i, ''], [/^(moto|XT\d)/i, 'Motorola'], [/^(NE|LE|IN|KB|GM)\d{4}/, 'OnePlus']];
const maker = (m: string) => { const b = MAKERS.find(([r]) => r.test(m))?.[1]; return b && !m.toLowerCase().startsWith(b.toLowerCase()) ? `${b} ${m}` : m; };
export function readAgent(ua: string, h: { model?: string; osv?: string; touch?: boolean; brave?: boolean } = {}): Agent {
  const and = /Android/.test(ua), ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && !!h.touch), ios = /iPhone|iPod/.test(ua) || ipad, major = (r: RegExp) => ua.match(r)?.[1] ?? '';
  const told = ua.match(/Android[^;)]*;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/i)?.[1]?.trim() ?? '', named = h.model || (/^(K|Mobile|Tablet|wv|rv:.*)$/i.test(told) ? '' : told);
  const osv = parseInt(h.osv ?? '', 10), os = and ? `Android ${osv || major(/Android (\d+)/)}`.trim() : ios ? (/Macintosh/.test(ua) ? 'iPadOS' : `${ipad ? 'iPadOS' : 'iOS'} ${major(/OS (\d+)[_\d]* like/)}`.trim()) : /Windows/.test(ua) ? (Number.isFinite(osv) ? (osv >= 13 ? 'Windows 11' : 'Windows 10') : 'Windows') : /CrOS/.test(ua) ? 'ChromeOS' : /Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const browser = /FB_IAB\/MESSENGER|FBAN\/Messenger|MessengerForiOS/i.test(ua) ? 'Messenger app' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook app' : /Instagram/.test(ua) ? 'Instagram app' : /TikTok|musical_ly|BytedanceWebview/i.test(ua) ? 'TikTok app' : h.brave ? 'Brave' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\/|EdgiOS/.test(ua) ? 'Edge' : /OPR\/|OPT\/|Opera/.test(ua) ? 'Opera' : /UCBrowser/.test(ua) ? 'UC Browser' : /MiuiBrowser/.test(ua) ? 'Mi Browser' : /VivoBrowser/.test(ua) ? 'vivo Browser' : /HeyTapBrowser/.test(ua) ? 'OPPO Browser' : /DuckDuckGo/.test(ua) ? 'DuckDuckGo' : /YaBrowser/.test(ua) ? 'Yandex' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /; wv\)/.test(ua) ? 'Inside another app' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other';
  const tab = ipad || /Tablet/.test(ua) || (and && !/Mobile/.test(ua)), device = tab ? 'Tablet' : and || ios ? 'Phone' : 'Computer';
  return { device, model: ipad ? 'iPad' : ios ? 'iPhone' : and ? (named ? maker(named) : 'Android, model not given') : device === 'Computer' ? os.replace(/ \d+$/, '') + ' computer' : 'Unknown', os, browser };
}
const SITES: [RegExp, string][] = [[/^room$/, 'Room invite'], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^facebook$|^fb$/, 'Facebook'], [/messenger/, 'Messenger'], [/instagram/, 'Instagram'], [/whatsapp|^wa\.me$/, 'WhatsApp'], [/youtu\.?be/, 'YouTube'], [/tiktok/, 'TikTok'], [/(^|\.)google\./, 'Google'], [/(^|\.)bing\./, 'Bing'], [/telegram|^t\.me$/, 'Telegram'], [/linkedin|lnkd\.in/, 'LinkedIn'], [/reddit/, 'Reddit'], [/discord/, 'Discord'], [/^(t\.co|x\.com|twitter\.com|twitter)$/, 'X']];
/** Where the visit came from: the site that held the link, or the app whose own browser opened it. */
export const readSource = (from: string, browser: string) => SITES.find(([r]) => r.test(from))?.[1] ?? (from || (/^(Facebook|Messenger|Instagram|TikTok) app$/.test(browser) ? browser.replace(' app', '') : 'Direct link'));
