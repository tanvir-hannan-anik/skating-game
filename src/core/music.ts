import type { Song } from '../../shared/music';
import { songUrl } from '../../shared/music';
/** Music behind every mode. Without a list for players it wanders through the calm pieces; with one it plays what they pick and carries on from there. */
export class Player {
  private c?: AudioContext; private g?: GainNode; private a = new Audio(); private list: Song[] = []; private at = -1; private bad = 0; private job = 0; private url = ''; private k = 1; private asleep = false; private armed = false;
  /** 0..1, chosen by the player */ volume = (() => { const v = Number(localStorage.getItem('ember.music') ?? 0.6); return v >= 0 && v <= 1 ? v : 0.6; })(); muted = false; onSong?: (s: Song) => void;
  constructor() { this.a.addEventListener('ended', () => void this.step(1)); this.a.addEventListener('error', () => this.fail()); }
  get now(): Song | undefined { return this.list[this.at]; }
  get songs() { return this.list; }
  get playing() { return this.at >= 0 && !this.a.paused && this.volume > 0 && !this.muted; }
  /** Call with the songs once settings are known. */
  use(list: Song[]) { this.list = list; this.at = -1; if (this.armed) this.begin(); }
  /** Must follow a tap or a key, or browsers refuse to play. */
  start() { if (!this.c) { try { this.c = new AudioContext(); this.g = this.c.createGain(); this.g.gain.value = 0; this.c.createMediaElementSource(this.a).connect(this.g).connect(this.c.destination); } catch { return; } } void this.c.resume(); this.armed = true; if (this.at < 0) this.begin(); }
  private begin() { if (!this.list.length || this.volume <= 0 || this.muted) return; const last = this.list.findIndex((s) => s.id === localStorage.getItem('ember.song')); void this.play(last >= 0 ? last : Math.floor(Math.random() * this.list.length), false); }
  private fail() { if (this.a.getAttribute('src') && ++this.bad < Math.min(4, this.list.length)) void this.step(1); }
  step(d: number) { return this.list.length ? this.play((this.at + d + this.list.length) % this.list.length, true) : undefined; }
  pick(id: string) { const i = this.list.findIndex((s) => s.id === id); if (i >= 0) { localStorage.setItem('ember.song', id); if (this.volume <= 0) this.set(0.6); return this.play(i, true); } }
  /** The whole file is fetched first: it plays the same in every browser, even those that insist on byte ranges. */
  private async play(i: number, tell: boolean) {
    const job = ++this.job, s = this.list[i]; this.at = i; if (tell) this.onSong?.(s);
    try { const r = await fetch(songUrl(s.id), { priority: tell ? 'high' : 'low' } as RequestInit); if (!r.ok) throw new Error(String(r.status)); const b = await r.blob(); if (job !== this.job) return; if (!this.a.paused) { this.fade(0, 0.05); await new Promise((k) => setTimeout(k, 180)); if (job !== this.job) return; } this.a.pause(); if (this.url) URL.revokeObjectURL(this.url); this.a.src = this.url = URL.createObjectURL(b); if (this.asleep || this.muted || this.volume <= 0) return; await this.a.play(); this.bad = 0; this.level(0.9); if (!tell) this.onSong?.(s); } catch { if (job === this.job && !this.asleep) this.fail(); }
  }
  private fade(v: number, t: number) { if (this.g && this.c) this.g.gain.setTargetAtTime(v, this.c.currentTime, t); }
  private level(t = 0.35) { this.fade(this.muted ? 0 : this.volume * this.volume * 0.62 * this.k, t); }
  /** Quieter while somebody is talking: 1 full, 0 silent. */ duck(k: number) { if (Math.abs(k - this.k) < 0.02) return; this.k = k; this.level(); }
  private wake() { if (!this.armed || this.asleep || this.muted || this.volume <= 0) return; if (this.at < 0) this.begin(); else if (this.a.src) void this.a.play().catch(() => {}); this.level(); }
  set(v: number) { this.volume = v; localStorage.setItem('ember.music', String(v)); if (v <= 0) { this.level(0.05); this.a.pause(); } else this.wake(); }
  mute(on: boolean) { this.muted = on; if (on) { this.level(0.05); this.a.pause(); } else this.wake(); }
  /** the page went to the background, or came back */ sleep(on: boolean) { this.asleep = on; if (on) this.a.pause(); else this.wake(); }
}
