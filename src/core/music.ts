import type { Song } from '../../shared/music';
import { THEME, songUrl } from '../../shared/music';
const flag = (k: string) => localStorage.getItem(k) !== '0';
/** The game's theme, and songs for whoever picks one. Music belongs to a run: it starts afresh when a game begins and ends when the player leaves it, so menus are silent. Theme and songs have a switch each. */
export class Player {
  private c?: AudioContext; private g?: GainNode; private a = new Audio(); private list: Song[] = []; /** place in the list, -1 for the theme */ private at = -1; private on = false; private run = false; private bad = 0; private job = 0; private url = ''; private k = 1; private asleep = false; private loaded = false; private themeB?: Promise<Blob>;
  /** 0..1, chosen by the player */ volume = (() => { const v = Number(localStorage.getItem('ember.music') ?? 0.6); return v > 0 && v <= 1 ? v : 0.6; })(); /** the two switches */ theme = flag('ember.theme'); picks = flag('ember.songs'); muted = false; /** a song from the list starts */ onSong?: (s: Song) => void;
  constructor() { this.a.addEventListener('ended', () => void this.step(1)); this.a.addEventListener('error', () => { if (this.loaded) this.fail(); }); }
  get now(): Song | null { return this.at >= 0 ? this.list[this.at] : this.theme ? THEME : null; }
  get songs() { return this.list; }
  get playing() { return this.run && this.loaded && !this.a.paused; }
  private get may() { return this.on && this.run && !this.muted && !this.asleep && (this.at >= 0 ? this.picks : this.theme); }
  /** Call once settings are known: is there music at all, and what may be chosen. */
  use(on: boolean, list: Song[]) { this.on = on; this.list = list; this.at = -1; }
  /** Must follow a tap or a key, or browsers refuse to play. Also fetches the theme early, so a game starts with it. */
  start() { if (!this.c) { try { this.c = new AudioContext(); this.g = this.c.createGain(); this.g.gain.value = 0; this.c.createMediaElementSource(this.a).connect(this.g).connect(this.c.destination); } catch { return; } } void this.c.resume(); if (this.on && this.theme) void this.get(THEME).catch(() => {}); this.go(); }
  /** A game begins: music from the top. Running again without leaving does not interrupt it. */ enter() { if (this.run) return; this.run = true; this.loaded = false; this.go(); }
  /** Back to a menu: fade out and stop. */ leave() { if (!this.run) return; this.run = false; this.halt(); }
  private halt() { const job = ++this.job; this.loaded = false; this.fade(0, 0.09); setTimeout(() => { if (job === this.job) { this.a.pause(); this.a.currentTime = 0; } }, 380); }
  /** Bring what is heard in line with the switches. */
  private go() { if (!this.may) return; if (this.loaded) { void this.a.play().catch(() => {}); this.level(); } else void this.play(this.at); }
  /** A song that will not load is passed over; when several fail in a row the theme returns. */
  private fail() { this.loaded = false; if (this.at >= 0) void this.play(++this.bad < 3 ? (this.at + 1) % this.list.length : -1); }
  step(d: number) { return this.list.length ? this.play(this.at < 0 ? (d > 0 ? 0 : this.list.length - 1) : (this.at + d + this.list.length) % this.list.length) : undefined; }
  /** A song from the list, or the theme. In a menu it is only remembered for the next game. Choosing something also switches it on. */
  pick(id: string) { const i = this.list.findIndex((s) => s.id === id); if (i >= 0) this.save('picks', true); else this.save('theme', true); this.bad = 0; return this.play(i); }
  private save(w: 'theme' | 'picks', v: boolean) { this[w] = v; localStorage.setItem(w === 'theme' ? 'ember.theme' : 'ember.songs', v ? '1' : '0'); }
  /** Switch the background music or the songs on or off. A song that is switched off hands over to the background music. */
  turn(w: 'theme' | 'picks', v: boolean) { this.save(w, v); if (w === 'picks' && !v && this.at >= 0) { this.at = -1; this.halt(); } else if (w === 'theme' && !v && this.at < 0) this.halt(); this.go(); }
  private get(s: Song): Promise<Blob> { const load = async () => { const r = await fetch(songUrl(s.id), { priority: s === THEME ? 'low' : 'high' } as RequestInit); if (!r.ok) throw new Error(String(r.status)); return r.blob(); }; if (s !== THEME) return load(); return (this.themeB ??= load().catch((e) => { this.themeB = undefined; throw e; })); }
  /** The whole file is fetched first: it plays the same in every browser, even those that insist on byte ranges. */
  private async play(i: number) {
    const s = this.list[i] ?? THEME; this.at = this.list[i] ? i : -1; const song = this.at >= 0; if (!this.may) { if (this.loaded) this.halt(); return; } const job = ++this.job; if (song) this.onSong?.(s);
    try { const b = await this.get(s); if (job !== this.job) return; if (!this.a.paused) { this.fade(0, 0.05); await new Promise((k) => setTimeout(k, 180)); if (job !== this.job) return; } this.a.pause(); if (this.url) URL.revokeObjectURL(this.url); this.a.loop = !song; this.a.src = this.url = URL.createObjectURL(b); this.loaded = true; if (!this.may) return; await this.a.play(); this.bad = 0; this.level(0.6); } catch { if (job === this.job && this.may) this.fail(); }
  }
  private fade(v: number, t: number) { if (this.g && this.c) this.g.gain.setTargetAtTime(v, this.c.currentTime, t); }
  private level(t = 0.35) { this.fade(this.may ? this.volume * this.volume * (this.at < 0 ? 0.5 : 0.62) * this.k : 0, t); }
  /** Quieter while somebody is talking: 1 full, 0 silent. */ duck(k: number) { if (Math.abs(k - this.k) < 0.02) return; this.k = k; this.level(); }
  private hold(on: boolean) { if (on) { this.fade(0, 0.05); this.a.pause(); } else this.go(); }
  set(v: number) { this.volume = Math.max(0.05, v); localStorage.setItem('ember.music', String(this.volume)); this.level(0.1); }
  mute(on: boolean) { this.muted = on; this.hold(on); }
  /** the page went to the background, or came back */ sleep(on: boolean) { this.asleep = on; this.hold(on); }
}
