import './style.css';
import { best, saveBest, topScores, type GameMode, type Row } from '../api';
import type { Input } from '../core/input';
import { GFX, isTouch, type Gfx } from '../core/quality';
import type { Outfit } from '../skater/wardrobe';
import { CHARS } from '../skater/wardrobe';
import { DEFAULTS, type Settings as Site } from '../../shared/settings';
import * as K from '../race/track';
import { SEASONS, type Season } from '../core/weather-names';
import type { RoadId } from '../../shared/settings';
import { saleOn } from '../../shared/prices';
import { ROADS } from '../race/roads';
import { isNew } from '../../shared/settings';
import { MB, net, pack } from '../core/pack';
import { boardName, postRun, willRetry, type Run } from '../board';
import { downloadButton, downloads } from './downloads';
import { CityMap } from './citymap';
import type { CitySim } from '../city/sim';
import { SITES, type SiteId } from '../park/sites';
import { mySite, sorted } from '../order';
import { greet, met, profile } from '../profile';
import type { Player } from '../core/music';
import { THEME, TRACKS, type Song } from '../../shared/music';
import { purse } from './closet';
import { face, hello } from './hello';

const root = document.getElementById('ui')!;
type Kid = Node | string | false | null | undefined;
/** Tiny element helper; text is always set as text, never parsed as HTML. */
export function el<T extends keyof HTMLElementTagNameMap>(tag: T, attrs: Record<string, any> = {}, ...kids: Kid[]): HTMLElementTagNameMap[T] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || (v === false && !k.startsWith('aria'))) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'svg') e.innerHTML = v; else e.setAttribute(k, v === true && !k.startsWith('aria') ? '' : String(v)); }
  for (const k of kids) if (k || k === '') e.append(k as any); return e;
}
const NOTE = '<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M6 3.2 15.5 1.5v10.7a2.6 2.6 0 1 1-1.8-2.5V5.6L7.8 6.7v7.4A2.6 2.6 0 1 1 6 11.6z"/></svg>', PAUSE = '<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><rect x="3" y="2" width="4" height="14" rx="1"/><rect x="11" y="2" width="4" height="14" rx="1"/></svg>', ARROW = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5"/></svg>';
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const nf = (n: number) => Math.round(n).toLocaleString('en-US');
const ord = (n: number) => ['', 'st', 'nd', 'rd', 'th'][n] ?? 'th';

export interface Hooks { play(m: GameMode, timed: boolean): void; road(r: RoadId): void; friends(): void; dress(): void; season(s: Season): void; quality(t: Gfx): void; mute(): boolean; resume(): void; restart(): void; menu(): void; pause(): void; click(): void; skip(): void; photo(): void; /** open or close the song list; the run waits meanwhile */ songs(open: boolean): void }
export interface Settings { fit: Outfit; gfx: Gfx; muted: boolean; difficulty: number; season: Season; road: RoadId }

export function seg<V extends string | number>(label: string, opts: [V, string][], val: V, on: (v: V) => void) { const g = el('div', { class: 'seg', role: 'group', 'aria-label': label }, ...opts.map(([v, t]) => el('button', { 'aria-pressed': v === val, onclick: (e: Event) => { g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); on(v); } }, t))); return g; }
export class UI {
  site: Site = DEFAULTS;
  private cur?: HTMLElement; private overlay?: HTMLElement; private hudEl?: HTMLElement; private h: Record<string, HTMLElement> = {}; private touchEl?: HTMLElement; private bar?: HTMLElement; private note?: HTMLElement; private loadEl?: HTMLElement; private hints = 0; private hintAt = 0; private mapDots: SVGCircleElement[] = []; private mapAt?: (s: number) => [number, number];
  constructor(private hooks: Hooks, public set: Settings, private input: Input, private music: Player) { document.body.classList.toggle('istouch', isTouch()); addEventListener('touchstart', () => document.body.classList.add('istouch'), { once: true, passive: true }); }

  loading(on: boolean, k = 0, text = '') {
    if (!on) { const l = this.loadEl; this.loadEl = undefined; net.on = undefined; if (l) { l.style.transition = 'opacity .5s'; l.style.opacity = '0'; l.style.pointerEvents = 'none'; setTimeout(() => l.remove(), 520); } return; }
    if (!this.loadEl) { this.bar = el('i'); this.note = el('p', { role: 'status' }); const from = net.bytes, got = el('p', { class: 'got' }); net.on = () => { const n = net.bytes - (from > 3e5 ? from : 0); got.textContent = n > 2e5 ? `${MB(n)} MB downloaded` : ''; }; net.on(); this.loadEl = el('div', { class: 'screen load' }, el('h1', {}, 'Emberline'), el('div', { class: 'deck' }, this.bar), this.note, got); root.append(this.loadEl); }
    this.bar!.style.width = `${Math.max(6, k * 100)}%`; this.note!.textContent = text;
  }
  fail(msg: string) { this.loading(false); this.show(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, "Couldn't start"), el('p', { style: 'margin-bottom:18px' }, msg), el('button', { class: 'btn hot', onclick: () => location.reload() }, 'Reload')))); }
  /** swap the full-screen layer (menu, lobby, wardrobe) */
  show(e?: HTMLElement) { this.cur?.remove(); this.cur = e; if (e) root.append(e); }
  over(e?: HTMLElement) { this.overlay?.remove(); this.overlay = e; this.fitting?.stop(); if (e) { root.append(e); this.fit(e); (e.querySelector('[data-first]') as HTMLElement)?.focus({ preventScroll: true }); } }
  closeOver() { this.over(); }
  private fitting?: { stop(): void };
  /** The results never scroll: spacing tightens first, then the top list gets shorter until everything fits. */
  private fit(box: HTMLElement) {
    this.fitting?.stop(); this.fitting = undefined; const p = box.querySelector<HTMLElement>('.panel'); if (!p || !box.classList.contains('finale')) return;
    const run = () => { const over = () => p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1, top = p.querySelector<HTMLElement>('.top10'), rows = [...p.querySelectorAll<HTMLElement>('.top10 li')]; p.classList.remove('tight', 'tighter', 'mini'); if (top) top.hidden = false; rows.forEach((r) => (r.hidden = false)); if (over()) p.classList.add('tight'); const drop = [...rows.filter((r) => !r.classList.contains('me'))].reverse(); while (over() && drop.length) drop.shift()!.hidden = true; if (over() || (rows.length && rows.every((r) => r.hidden))) { if (top) top.hidden = true; } if (over()) p.classList.add('tighter'); if (over()) p.classList.add('mini'); const n = rows.filter((r) => !r.hidden).length, h = p.querySelector('.top10 .mid'); if (h && n && !rows[0].classList.contains('note')) h.textContent = n < rows.length ? `Top ${n}` : 'Top ten'; mo.takeRecords(); };
    const mo = new MutationObserver(run), ro = new ResizeObserver(run); mo.observe(p, { childList: true, subtree: true, characterData: true }); ro.observe(box); addEventListener('load', run, { once: true }); this.fitting = { stop: () => { mo.disconnect(); ro.disconnect(); } }; run();
  }

  menu() {
    this.over(); this.hud(null);
    const card = (img: string, name: string, line: string, go: () => void) => el('button', { class: 'mode', style: `background-image:url(/assets/ui/card-${img}.webp)`, onclick: () => { this.hooks.click(); go(); } }, el('span', { class: 'go', svg: ARROW }), el('span', { class: 'in' }, el('b', {}, name), el('small', {}, line))), me = profile(), f = this.set.fit, who = CHARS.find((c) => c.id === f.rider)!, S = this.site, open = SEASONS.filter((x) => S.seasons[x.id]);
    const season = seg<Season>('Weather', open.map((x) => [x.id, x.name] as [Season, string]), this.set.season, (v) => { if (v === this.set.season) return; this.hooks.click(); this.set.season = v; this.hooks.season(v); });
    this.show(el('div', { class: 'screen menu' },
      el('header', {}, el('button', { class: 'me', 'aria-label': 'Your profile', onclick: () => { this.hooks.click(); this.over(hello(false, () => { this.over(); this.menu(); })); } }, face(me.face, me.name || 'You', 36), el('span', {}, me.name || 'Add your name')), S.announcement && el('p', { class: 'news' }, S.announcement), el('button', { class: 'txt', onclick: () => this.how() }, 'Controls'), S.leaderboard && el('button', { class: 'txt', onclick: () => this.board('race') }, 'Leaderboard'), el('button', { class: 'txt', onclick: () => this.settings() }, 'Settings'), pack.able && downloadButton(() => { this.hooks.click(); this.downloads(); }), S.music.on && S.music.radio && el('button', { class: 'txt', onclick: () => { this.hooks.click(); this.songs(); } }, 'Music')),
      el('div', { class: 'main' }, el('h1', {}, 'Ember', el('span', {}, 'line')), el('p', { class: 'lede' }, 'Race by the sea, through the desert or into the city, or work the stadium for a high score.'),
        el('div', { class: `modes n${2 + (S.multiplayer ? 1 : 0) + (S.city ? 1 : 0)}` }, S.city && card('city', 'Neon Run', 'Open city. Outrun the police until you fall', () => this.hooks.play('city', false)), card('race', 'Street race', `${['', 'One road', 'Two roads', 'Three roads', 'Four roads', 'Five roads', 'Six roads', 'Seven roads', 'Eight roads', 'Nine roads', 'Ten roads', 'Eleven roads'][this.roads().length]}, traffic, coins and three rivals`, () => this.roadPick()), S.multiplayer && card('friends', 'Race friends', 'Two to four players, one link', () => this.hooks.friends()), card('park', 'Skate stadium', 'Ramps, rails and a bowl', () => this.parkPick())),
        el('button', { class: 'closetcard', onclick: () => { this.hooks.click(); this.hooks.dress(); } }, el('img', { src: `/assets/ui/face-${who.id}.webp`, alt: '', width: 58, height: 58 }), el('span', { class: 'grow' }, el('b', {}, 'Riders and wardrobe'), el('small', {}, `${who.name}, ${f.name}`), saleOn(S.sale) && el('span', { class: 'sale' }, S.sale.name || 'Sale', el('b', {}, `-${S.sale.off}%`))), purse(), el('span', { class: 'go', svg: ARROW })), open.length > 1 && el('div', { class: 'riders' }, el('span', {}, 'Weather'), season)),
      el('footer', {}, 'Textures: Poly Haven (CC0). Riders built from VRoid sample models (CC0). City people: Microsoft Rocketbox (MIT). ', el('a', { href: '/licences.txt', target: '_blank' }, 'Licences'), ' The game records what is played, on which device and roughly where.')));
    if (!met()) this.over(hello(true, () => { greet(); this.over(); this.menu(); }));
  }
  closed(text: string) { this.loading(false); this.show(el('div', { class: 'screen load' }, el('h1', {}, 'Emberline'), el('p', {}, text), el('button', { class: 'btn', onclick: () => location.reload() }, 'Check again'))); }
  /** Online races cannot pause, so this menu floats over live play. */
  netMenu(leave: () => void) { this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Still racing'), el('p', { class: 'dim', style: 'margin-bottom:16px' }, "Online races don't pause."), el('div', { class: 'stack' }, el('button', { class: 'btn hot', 'data-first': true, onclick: () => this.over() }, 'Keep skating'), el('button', { class: 'btn', onclick: leave }, 'Leave the race'))))); }
  ask(title: string, text: string, label: string, go: () => void) { this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, title), el('p', { style: 'margin-bottom:18px' }, text), el('button', { class: 'btn hot', 'data-first': true, onclick: () => { this.over(); go(); } }, label)))); }
  /** the admin is looking at roads that are not published yet */ draft = false;
  roads() { return sorted('road', ROADS, (r) => r.id).filter((r) => this.site.roads[r.id]); }
  private roadPick() {
    let id = this.set.road; const list = el('div', { class: `sites two2${this.roads().length > 4 ? ' many' : ''}`, role: 'group', 'aria-label': 'Road' }), go = () => { this.over(); this.hooks.road(id); };
    const draw = () => list.replaceChildren(...this.roads().map((s) => el('button', { class: 'sitecard', 'aria-pressed': s.id === id, style: `background-image:url(/assets/ui/road-${s.id}.webp)`, onclick: () => { this.hooks.click(); id = s.id; draw(); } }, el('span', {}, el('b', {}, s.name), el('small', {}, s.line)), isNew(s.id) && el('i', { class: 'newtag' }, 'New')))); draw();
    this.over(el('div', { class: 'screen over', onclick: (e: Event) => e.target === e.currentTarget && this.over() }, el('div', { class: `panel wide${this.roads().length > 4 ? ' picks' : ''}` }, el('h2', {}, 'Pick a road'), this.draft && el('p', { class: 'dim', style: 'margin-bottom:12px' }, 'Admin preview: you see every road. Players only see the ones you publish.'), list, el('div', { class: 'row', style: 'margin-top:18px' }, el('button', { class: 'btn hot', 'data-first': true, onclick: go }, 'Race'), el('button', { class: 'btn', onclick: () => this.over() }, 'Back')))));
  }
  private parkPick() {
    let id: SiteId = mySite().id; const list = el('div', { class: 'sites', role: 'group', 'aria-label': 'Stadium' }), go = (timed: boolean) => { localStorage.setItem('ember.site', id); this.over(); this.hooks.play('park', timed); };
    const draw = () => list.replaceChildren(...sorted('site', SITES, (s) => s.id).map((s) => el('button', { class: 'sitecard', 'aria-pressed': s.id === id, style: `background-image:url(/assets/ui/site-${s.id}.webp)`, onclick: () => { this.hooks.click(); id = s.id; draw(); } }, el('span', {}, el('b', {}, s.name), el('small', {}, s.line))))); draw();
    this.over(el('div', { class: 'screen over', onclick: (e: Event) => e.target === e.currentTarget && this.over() }, el('div', { class: 'panel wide' }, el('h2', {}, 'Pick a stadium'), list, el('div', { class: 'row', style: 'margin-top:18px' }, el('button', { class: 'btn hot', 'data-first': true, onclick: () => go(true) }, 'Two-minute score run'), el('button', { class: 'btn', onclick: () => go(false) }, 'Free skate'), el('button', { class: 'btn', onclick: () => this.over() }, 'Back')))));
  }
  how(then?: () => void) {
    const t = document.body.classList.contains('istouch'), rows: [keys: string[], does: string, more?: string][] = t
      ? [[['Left pad'], 'Steer', 'In the air: spin'], [['Jump'], 'Jump', 'Stadium: hold, then let go'], [['Flip'], 'Kickflip', 'While in the air'], [['Slide / Grab'], 'Slide or grab', 'Bends: slide. Air: grab'], [['Brake'], 'Slow down', 'Pushing is automatic']]
      : [[['A', 'D'], 'Steer', 'In the air: spin'], [['W'], 'Push, then tuck', 'On ramps: pump'], [['Space'], 'Jump', 'Stadium: hold, then let go'], [['Shift'], 'Slide', 'Through bends, in a race'], [['J', 'K'], 'Kickflip, pop shuvit', 'While in the air'], [['L'], 'Grab', 'While in the air'], [['S'], 'Brake'], [['Esc', 'R'], 'Pause, restart']];
    this.over(el('div', { class: 'screen over' }, el('div', { class: `panel ctl${t ? ' taps' : ''}` }, el('h2', {}, 'Controls'), el('ul', {}, ...rows.map(([keys, does, more]) => el('li', {}, el('span', { class: 'caps' }, ...keys.map((x) => el('kbd', {}, x))), el('span', {}, el('b', {}, does), more && el('small', {}, more))))), el('p', {}, 'Rails and ledges lock on when you land along them. Finish a flip before you touch down.'), el('button', { class: 'btn hot', 'data-first': true, onclick: () => { this.hooks.click(); this.over(); then?.(); } }, then ? 'Drop in' : 'Got it'))));
  }
  /** The download section. `play`: shown before a run, which then starts by itself. */
  downloads(play?: () => void) { this.over(downloads(() => this.over(), play && (() => { this.over(); play(); }))); }
  settings(back?: () => void) {
    const start = this.set.gfx; let tier = start; const about = el('p', { style: 'color:var(--dim)' }, GFX.find(([g]) => g === start)![2]); const done = () => { this.hooks.click(); this.over(); if (tier !== start) this.hooks.quality(tier); else back?.(); };
    this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Settings'), el('div', { class: 'set' },
      el('span', {}, 'Graphics'), el('div', { class: 'stack' }, seg<Gfx>('Graphics', GFX.map(([g, n]) => [g, n] as [Gfx, string]), tier, (v) => { tier = v; about.textContent = GFX.find(([g]) => g === v)![2]; }), about),
      el('span', {}, 'Rivals'), seg('Rivals', [[0, 'Relaxed'], [1, 'Quick'], [2, 'Fierce']], this.set.difficulty, (v) => { this.set.difficulty = v; localStorage.setItem('ember.diff', String(v)); }),
      el('span', {}, 'Sound'), seg('Sound', [[0, 'On'], [1, 'Off']], this.set.muted ? 1 : 0, (v) => { if (!!v !== this.set.muted) this.set.muted = this.hooks.mute(); }),
      ...this.switches().flatMap(([n, s]) => [el('span', {}, n), s]), ...(this.site.music.on ? [el('span', {}, 'Music volume'), this.volume()] : []),
      ...(pack.able ? [el('span', {}, 'Downloads'), seg('Downloads', [[1, 'Ahead of time'], [0, 'Only when needed']], pack.on ? 1 : 0, (v) => { pack.on = !!v; })] : [])), el('p', { style: 'color:var(--dim);margin-bottom:18px' }, back ? 'Changing graphics restarts the level.' : 'Changing graphics reloads the scene.'), el('button', { class: 'btn hot', 'data-first': true, onclick: done }, 'Done'))));
  }
  pause() { this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Paused'), el('div', { class: 'stack' }, el('button', { class: 'btn hot', 'data-first': true, onclick: () => this.hooks.resume() }, 'Keep skating'), el('button', { class: 'btn', onclick: () => this.hooks.restart() }, 'Restart'), this.site.music.on && this.site.music.radio && el('button', { class: 'btn', onclick: () => this.songs(() => this.pause()) }, 'Music'), el('button', { class: 'btn', onclick: () => this.settings(() => this.pause()) }, 'Settings'), el('button', { class: 'btn', onclick: () => this.hooks.menu() }, 'Quit to menu'))))); }
  /** Background music and songs, each with its own switch. */
  private switches(then = () => {}): [string, HTMLElement][] { const m = this.music, S = this.site.music, one = (n: string, w: 'theme' | 'picks'): [string, HTMLElement] => [n, seg(n, [[1, 'On'], [0, 'Off']], m[w] ? 1 : 0, (v) => { m.turn(w, !!v); then(); })]; return S.on ? [one('Background music', 'theme'), ...(S.radio ? [one('Songs', 'picks')] : [])] : []; }
  private volume() { return el('input', { type: 'range', class: 'vol', min: 5, max: 100, step: 5, value: Math.round(this.music.volume * 100), 'aria-label': 'Music volume', oninput: (e: any) => this.music.set(Number(e.target.value) / 100) }); }
  /** The song list: tap one to play it. `back` is where Done leads; without it the run goes on. */
  songs(back?: () => void) {
    const m = this.music, sw = el('div', { class: 'set' }), list = el('div', { class: 'songs', role: 'group', 'aria-label': 'Songs' }), fill = () => { sw.replaceChildren(...this.switches(draw).flatMap(([n, s]) => [el('span', {}, n), s])); }, draw = () => list.replaceChildren(...[THEME, ...m.songs].map((s) => el('button', { 'aria-pressed': s.id === m.now?.id, onclick: () => { void m.pick(s.id); fill(); draw(); } }, el('i', { svg: NOTE }), el('span', { class: 'grow' }, el('b', {}, s === THEME ? 'Background music' : s.title), el('small', {}, s === THEME ? "The game's own, no singing" : s.artist)), s !== THEME && TRACKS.find((t) => t.id === s.id)?.kind === 'calm' && el('small', { class: 'tag' }, 'Calm')))), was = m.onSong; m.onSong = (s) => { was?.(s); draw(); }; fill(); draw();
    const close = () => { m.onSong = was; if (back) back(); else { this.over(); this.hooks.songs(false); } };
    this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel musicp' }, el('h2', {}, 'Music'), sw, !this.hudEl && el('p', { class: 'dim hint2' }, 'Music plays during a game. Your choice starts with the next one.'), list, el('label', { class: 'volrow' }, 'Volume', this.volume()), el('div', { class: 'row end' }, el('button', { class: 'btn hot', 'data-first': true, onclick: close }, 'Done'), el('button', { class: 'btn', onclick: () => { if (!m.picks) m.turn('picks', true); void m.step(1); fill(); draw(); } }, 'Next song'), el('a', { class: 'dim', href: '/licences.txt', target: '_blank' }, 'Credits')))));
  }
  private tune?: HTMLElement; private tuneT = 0;
  /** The name of a new song slides in at the top for a few seconds. */
  nowPlaying(s: Song) { if (!this.site.music.radio || !this.hudEl) return; this.tune?.remove(); clearTimeout(this.tuneT); this.tune = el('div', { class: 'tune', role: 'status' }, el('i', { svg: NOTE }), el('span', {}, el('b', {}, s.title), el('small', {}, s.artist))); root.append(this.tune); this.tuneT = window.setTimeout(() => { this.tune?.remove(); this.tune = undefined; }, 5200); }
  photoButton() { return el('button', { class: 'btn', onclick: () => { this.hooks.click(); this.hooks.photo(); } }, 'Take a photo'); }
  /** put the results away while a photo is framed */ tuck(on: boolean) { if (this.overlay) this.overlay.hidden = on; }
  private list(mode: GameMode, me?: { name: string; score: number }) {
    const ol = el('ol', { class: 'lb pics', 'aria-live': 'polite' }, el('li', { class: 'note' }, 'Loading scores')); 
    topScores(mode).then((rows: Row[]) => { ol.replaceChildren(...(rows.length ? rows.map((r, i) => el('li', { class: me && r.name === me.name && r.score === me.score ? 'me' : '' }, el('b', {}, String(i + 1)), face(r.avatar, r.name), el('span', {}, r.name), el('span', {}, nf(r.score)))) : [el('li', { class: 'note' }, 'No scores yet. Finish a run to be the first.')])); }).catch(() => ol.replaceChildren(el('li', { class: 'note' }, "Can't reach the leaderboard right now."))); return ol;
  }
  board(mode: GameMode) { const box = el('div', {}, this.list(mode)); this.over(el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Leaderboard'), el('div', { style: 'margin-bottom:12px' }, seg<GameMode>('Mode', [['race', 'Street race'], ['park', 'Skate stadium']], mode, (m) => box.replaceChildren(this.list(m)))), box, el('button', { class: 'btn hot', style: 'margin-top:18px', 'data-first': true, onclick: () => this.over() }, 'Close')))); }
  /** Sends a finished run to the leaderboard and says how it went. */
  private async post(run: Run, msg: HTMLElement) {
    msg.textContent = 'Saving to the leaderboard'; try { const r = await postRun(run); msg.textContent = `Saved as ${r.name}. This run is number ${r.rank}.`; return { name: r.name, score: run.score }; } catch (e) { msg.textContent = willRetry(e) ? "Can't reach the leaderboard. This run is kept and goes up later." : `Not on the leaderboard: ${(e as Error).message}`; return { name: boardName(), score: run.score }; }
  }
  results(mode: GameMode, title: string, rows: [string, string][], score: number, extra: { time_ms?: number; coins?: number }, dance?: () => void) {
    const city = mode === 'city', pb = saveBest(mode, score), sends = !city && score > 0 && this.site.leaderboard, box = city ? el('div') : el('div', {}, ...(sends ? [] : [this.list(mode)])), msg = el('p', { class: 'dim', role: 'status' });
    if (sends) void this.post({ mode, score, rider: this.set.fit.rider, ...extra }, msg).then((me) => box.replaceChildren(this.list(mode, me)));
    this.over(el('div', { class: `screen over${dance || city ? ' finale' : ''}` }, el('div', { class: 'panel wide' }, el('h2', {}, title), el('div', { class: 'two' }, el('div', {}, el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]), el('dt', { class: 'tot' }, 'Score'), el('dd', { class: 'tot' }, nf(score))), el('p', { style: 'margin-top:8px;color:var(--dim)' }, pb ? 'New personal best.' : `Personal best: ${nf(best(mode))}`), !city && msg), !city && el('div', { class: 'top10' }, el('div', { class: 'mid', style: 'margin-bottom:8px' }, 'Top ten'), box)), el('div', { class: 'row acts' }, el('button', { class: 'btn hot', 'data-first': true, onclick: () => this.hooks.restart() }, mode === 'race' ? 'Race again' : city ? 'Run again' : 'Another run'), this.photoButton(), dance && el('button', { class: 'btn', onclick: dance }, 'Change dance'), el('button', { class: 'btn', onclick: () => this.hooks.menu() }, 'Menu')))));
  }

  // --- in-game
  hud(mode: GameMode | null, timed = true) {
    this.hudEl?.remove(); this.touchEl?.remove(); this.hudEl = this.touchEl = undefined; Object.assign(this.input.touch, { active: false, steer: 0, push: false, brake: false, jump: false, slide: false, flip: false, shuv: false, grab: false }); if (!mode) return; this.show();
    const h = (this.h = { place: el('span'), of: el('sup'), time: el('div', { class: 'mid' }), gap: el('div', { class: 'sub' }), speed: el('span'), coins: el('span'), style: el('div', { class: 'sub' }), score: el('div', { class: 'big' }), combo: el('div', { class: 'combo' }), toasts: el('div', { class: 'toasts', 'aria-live': 'polite' }) }), pause = el('button', { class: 'icon', 'aria-label': 'Pause', svg: PAUSE, onclick: () => this.hooks.pause() }), song = this.site.music.on && this.site.music.radio ? el('button', { class: 'icon', 'aria-label': 'Music', svg: NOTE, onclick: () => this.hooks.songs(true) }) : false, keys = el('div', { class: 'keys' }, song, pause);
    const sp = el('div', { class: 'bl' }, el('div', { class: 'big' }, h.speed, el('span', { class: 'unit' }, 'km/h')));
    this.hudEl = mode === 'race' ? el('div', { class: 'hud race' }, el('div', { class: 'tl' }, el('div', { class: 'big' }, h.place, h.of), h.gap), el('div', { class: 'tc' }, h.time), el('div', { class: 'tr' }, keys, this.map()), sp, el('div', { class: 'br' }, el('div', { class: 'mid' }, el('i', { class: 'coin' }), h.coins), h.style), h.toasts)
      : mode === 'city' ? el('div', { class: 'hud city' }, el('div', { class: 'tl' }, h.score, h.style), el('div', { class: 'tc' }, h.time, h.gap), el('div', { class: 'tr' }, keys, (this.cmap = new CityMap(isTouch() ? 132 : 190)).e), sp, el('div', { class: 'br' }, el('div', { class: 'mid' }, el('i', { class: 'coin' }), h.coins), h.place), h.toasts)
      : el('div', { class: 'hud park' }, el('div', { class: 'tl' }, h.score, h.style), timed && el('div', { class: 'tc' }, h.time), el('div', { class: 'tr' }, keys), sp, h.combo, h.toasts); root.prepend(this.hudEl); this.touchPad(mode);
  }
  private map() {
    const N = 120, p = Array.from({ length: N + 1 }, (_, i) => K.centre((i / N) * K.FINISH)), xs = p.map((q) => q.x), zs = p.map((q) => q.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = Math.min(58 / (x1 - x0), 180 / (z1 - z0)), at = (s: number): [number, number] => { const q = K.centre(Math.min(s, K.FINISH)); return [37 + (q.x - (x0 + x1) / 2) * k, 5 + (q.z - z0) * k]; }; this.mapAt = at;
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 74 190'); svg.setAttribute('class', 'map'); svg.setAttribute('aria-hidden', 'true'); const path = (a: number, b: number, c = '') => { const e = document.createElementNS(NS, 'path'); let d = ''; for (let s = a; s <= b; s += 15) { const [x, y] = at(s); d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; } e.setAttribute('d', d); if (c) e.setAttribute('class', c); svg.append(e); }; if (K.road !== 'hill') path(30, K.FINISH); else { path(30, K.BRIDGE0); path(K.BRIDGE0, K.FINISH, 'br2'); }
    this.mapDots = [3, 2, 1, 0].map((i) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', i ? '4' : '6.5'); c.setAttribute('fill', i ? '#1a1410' : '#ef4f26'); c.setAttribute('stroke', '#f8ecd8'); c.setAttribute('stroke-width', '2'); svg.append(c); return c; }).reverse(); return svg;
  }
  private tx(k: string, v: string) { const e = this.h[k]; if (e && e.textContent !== v) e.textContent = v; }
  race(d: { place: number; n: number; time: number; v: number; coins: number; style: number; gap: string; bend: boolean; s: number[] }) { this.tx('place', String(d.place)); this.tx('of', ord(d.place)); this.tx('time', clock(d.time)); this.tx('speed', String(Math.round(d.v * 3.6))); this.tx('coins', String(d.coins)); this.tx('style', `${nf(d.style)} style`); this.tx('gap', d.gap); if (d.bend && this.hints < 2 && performance.now() - this.hintAt > 9000) { this.hints++; this.hintAt = performance.now(); this.toast(document.body.classList.contains('istouch') ? 'Hold Slide' : 'Hold Shift', 'to slide through the bend'); } d.s.forEach((s, i) => { const [x, y] = this.mapAt!(s), c = this.mapDots[i]; c?.setAttribute('cx', x.toFixed(1)); c?.setAttribute('cy', y.toFixed(1)); }); }
  park(d: { score: number; time: number; v: number; combo: string[]; pts: number }) { this.tx('score', nf(d.score)); this.tx('style', `Best ${nf(best('park'))}`); this.tx('time', clock(d.time)); this.h.time.classList.toggle('low', d.time < 10); this.tx('speed', String(Math.round(d.v * 3.6))); const t = d.pts ? `${nf(d.pts)} × ${Math.min(d.combo.length, 12)}` : ''; if (this.h.combo.dataset.t !== t) { this.h.combo.dataset.t = t; this.h.combo.replaceChildren(...(t ? [el('b', {}, t), el('span', {}, d.combo.slice(-4).join(' + '))] : [])); } }
  private cmap?: CityMap; drawMap(s: CitySim, t: number) { if (this.cmap?.e.isConnected) this.cmap.draw(s, t); }
  city(d: { score: number; dist: number; v: number; coins: number; clock: string; sky: string; lives: number }) { this.tx('score', nf(d.score)); this.tx('style', `${nf(d.dist)} m`); this.tx('time', d.clock); this.tx('gap', d.sky); this.tx('speed', String(Math.round(d.v * 3.6))); this.tx('coins', nf(d.coins)); this.tx('place', d.lives === 1 ? '1 revive left' : d.lives ? `${d.lives} revives left` : 'Last chance'); }
  private filmEl?: HTMLElement; private capEl?: HTMLElement; private fadeEl?: HTMLElement;
  /** Black bars, subtitles and a skip button while a film plays. */
  film(on: boolean) { this.filmEl?.remove(); this.filmEl = undefined; if (!on) return; this.show(); this.capEl = el('p', { class: 'cap', 'aria-live': 'polite' }); this.fadeEl = el('div', { class: 'fade' }); this.filmEl = el('div', { class: 'screen film' }, this.fadeEl, el('i', { class: 'bar1' }), el('i', { class: 'bar2' }), this.capEl, el('button', { class: 'btn skip', onclick: () => this.hooks.skip() }, 'Skip')); root.append(this.filmEl); }
  caption(who: string, text: string) { this.capEl?.replaceChildren(...(text ? [el('b', {}, who), el('span', {}, text)] : [])); }
  fade(k: number) { if (this.fadeEl) this.fadeEl.style.opacity = String(k); }
  /** After a fall: pay to get up, or give up. */
  fallen(price: number, have: number, left: number, yes: () => void, no: () => void) { const ok = have >= price; this.over(el('div', { class: 'screen over low' }, el('div', { class: 'panel' }, el('h2', {}, 'You went down'), el('p', { style: 'margin-bottom:6px' }, ok ? 'The police are right behind you. Get up now?' : `Getting up costs ${price} coins and you have ${nf(have)}.`), el('p', { class: 'dim', style: 'margin-bottom:18px' }, el('i', { class: 'coin' }), ` ${nf(have)} coins. ${left > 1 ? 'You can revive twice in a run.' : 'This is your last revive.'}`), el('div', { class: 'row' }, el('button', { class: 'btn hot', disabled: !ok, 'data-first': ok, onclick: yes }, `Revive for ${price} coins`), el('button', { class: 'btn', 'data-first': !ok, onclick: no }, 'Give up'))))); }
  toast(t: string, sub = '', bad = false) { const b = this.h.toasts; if (!b?.isConnected) return; while (b.children.length > 1) b.firstChild!.remove(); const e = el('div', { class: 'toast' + (bad ? ' bad' : '') }, el('b', {}, t), sub && el('i', {}, sub)); b.append(e); setTimeout(() => e.remove(), 1500); }
  /** quiet one-line notice during online play */ status(t: string) { let s = this.hudEl?.querySelector('.status') as HTMLElement | null; if (!s && t && this.hudEl) { s = el('div', { class: 'status', role: 'status' }); this.hudEl.append(s); } if (s) s.textContent = t; }
  count(t: string) { const e = el('div', { class: 'count' }, t); this.hudEl?.append(e); setTimeout(() => e.remove(), 820); }
  private touchPad(mode: GameMode) {
    const t = this.input.touch, knob = el('u'), pad = el('i', {}, knob), stick = el('div', { class: 'stick', 'aria-hidden': 'true' }, pad); let id = -1, x0 = 0;
    const move = (e: PointerEvent) => { if (e.pointerId !== id) return; const d = Math.max(-1, Math.min(1, (e.clientX - x0) / 52)); t.steer = Math.abs(d) < 0.1 ? 0 : Math.sign(d) * Math.pow(Math.abs(d), 1.25); knob.style.transform = `translateX(${d * 52}px)`; }, end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; t.steer = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; x0 = e.clientX; stick.setPointerCapture(id); e.preventDefault(); }); stick.addEventListener('pointermove', move); stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    const btn = (c: string, label: string, keys: ('jump' | 'slide' | 'grab' | 'flip' | 'brake' | 'shuv')[]) => { const b = el('button', { class: `tb ${c}`, tabindex: -1 }, label), on = (v: boolean) => { for (const k of keys) t[k] = v; if (keys.includes('brake')) t.push = !v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); on(true); navigator.vibrate?.(8); e.preventDefault(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => on(false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; };
    this.touchEl = el('div', { class: 'touch' }, stick, btn('j', 'Jump', ['jump']), btn('a', mode === 'park' ? 'Grab' : 'Slide', ['slide', 'grab']), btn('f', 'Flip', ['flip']), btn('k', 'Brake', ['brake'])); const sync = () => { const on = document.body.classList.contains('istouch'); this.touchEl!.hidden = !on; if (on) { t.active = true; t.push = true; } }; sync(); addEventListener('touchstart', () => this.touchEl && sync(), { once: true, passive: true }); root.prepend(this.touchEl);
  }
}
