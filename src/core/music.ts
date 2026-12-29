import type { Song } from '../../shared/music';
import { THEME, songUrl } from '../../shared/music';
/** The game's theme behind every mode. A song from the list only plays when somebody picks one; after that the list carries on until they go back to the theme. Every visit starts with the theme. */
export class Player {
  private c?: AudioContext; private g?: GainNode; private a = new Audio(); private list: Song[] = []; /** place in the list, -1 for the theme */ private at = -1; private on = false; private bad = 0; private job = 0; private url = ''; private k = 1; private asleep = false; private armed = false; private loaded = false;
  /** 0..1, chosen by the player */ volume = (() => { const v = Number(localStorage.getItem('ember.music') ?? 0.6); return v >= 0 && v <= 1 ? v : 0.6; })(); muted = false; /** a song from the list starts */ onSong?: (s: Song) => void;
  constructor() { this.a.addEventListener('ended', () => void this.step(1)); this.a.addEventListener('error', () => this.fail()); }
  get now(): Song { return this.list[this.at] ?? THEME; }
  get songs() { return this.list; }
  get playing() { return this.loaded && !this.a.paused && this.volume > 0 && !this.muted; }
  /** Call once settings are known: is there music at all, and what may be chosen. */
  use(on: boolean, list: Song[]) { this.on = on; this.list = list; this.at = -1; if (this.armed) this.begin(); }
  /** Must follow a tap or a key, or browsers refuse to play. */
  start() { if (!this.c) { try { this.c = new AudioContext(); this.g = this.c.createGain(); this.g.gain.value = 0; this.c.createMediaElementSource(this.a).connect(this.g).connect(this.c.destination); } catch { return; } } void this.c.resume(); this.armed = true; if (!this.loaded && !this.job) this.begin(); }
  private begin() { if (this.on && this.volume > 0 && !this.muted) void this.play(this.at); }
  /** A song that will not load is passed over; when several fail in a row the theme returns. */
  private fail() { if (!this.loaded && !this.job) return; if (this.at >= 0) void this.play(++this.bad < 3 ? (this.at + 1) % this.list.length : -1); }
  step(d: number) { return this.list.length ? this.play(this.at < 0 ? (d > 0 ? 0 : this.list.length - 1) : (this.at + d + this.list.length) % this.list.length) : undefined; }
  /** A song from the list, or the theme. */
  pick(id: string) { if (this.volume <= 0) { this.volume = 0.6; localStorage.setItem('ember.music', '0.6'); } this.bad = 0; return this.play(this.list.findIndex((s) => s.id === id)); }
  /** The whole file is fetched first: it plays the same in every browser, even those that insist on byte ranges. */
  private async play(i: number) {
    const job = ++this.job, s = this.list[i] ?? THEME; this.at = this.list[i] ? i : -1; const song = this.at >= 0; if (song) this.onSong?.(s);
    try { const r = await fetch(songUrl(s.id), { priority: song ? 'high' : 'low' } as RequestInit); if (!r.ok) throw new Error(String(r.status)); const b = await r.blob(); if (job !== this.job) return; if (!this.a.paused) { this.fade(0, 0.05); await new Promise((k) => setTimeout(k, 180)); if (job !== this.job) return; } this.a.pause(); if (this.url) URL.revokeObjectURL(this.url); this.a.loop = !song; this.a.src = this.url = URL.createObjectURL(b); this.loaded = true; if (this.asleep || this.muted || this.volume <= 0) return; await this.a.play(); this.bad = 0; this.level(0.9); } catch { if (job === this.job && !this.asleep) this.fail(); }
  }
  private fade(v: number, t: number) { if (this.g && this.c) this.g.gain.setTargetAtTime(v, this.c.currentTime, t); }
  private level(t = 0.35) { this.fade(this.muted ? 0 : this.volume * this.volume * (this.at < 0 ? 0.5 : 0.62) * this.k, t); }
  /** Quieter while somebody is talking: 1 full, 0 silent. */ duck(k: number) { if (Math.abs(k - this.k) < 0.02) return; this.k = k; this.level(); }
  private wake() { if (!this.armed || this.asleep || this.muted || this.volume <= 0) return; if (!this.loaded) this.begin(); else void this.a.play().catch(() => {}); this.level(); }
  set(v: number) { this.volume = v; localStorage.setItem('ember.music', String(v)); if (v <= 0) { this.level(0.05); this.a.pause(); } else this.wake(); }
  mute(on: boolean) { this.muted = on; if (on) { this.level(0.05); this.a.pause(); } else this.wake(); }
  /** the page went to the background, or came back */ sleep(on: boolean) { this.asleep = on; if (on) this.a.pause(); else this.wake(); }
}
