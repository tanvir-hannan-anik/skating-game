/** Fully synthesised sound: no audio files to download. */
export class Sound {
  private c?: AudioContext; private out!: GainNode; private nb!: AudioBuffer;
  private roll?: { g: GainNode; f: BiquadFilterNode }; private wind?: { g: GainNode; f: BiquadFilterNode }; private grindN?: { g: GainNode; f: BiquadFilterNode }; private rainN?: { g: GainNode; f: BiquadFilterNode }; private waterN?: { g: GainNode; f: BiquadFilterNode };
  muted = localStorage.getItem('ember.mute') === '1';
  /** Must be called from a user gesture. */
  start() {
    if (this.c) { void this.c.resume(); return; }
    try { this.c = new AudioContext(); } catch { return; }
    const c = this.c;
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.7;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    this.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.nb.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.96 + w * 0.04; d[i] = w * 0.45 + b * 2.2; }
    this.roll = this.loop('bandpass', 420, 0.7); this.wind = this.loop('lowpass', 500, 0.4); this.grindN = this.loop('bandpass', 2600, 3); this.rainN = this.loop('highpass', 1800, 0.3); this.waterN = this.loop('bandpass', 1500, 0.5);
  }
  private loop(type: BiquadFilterType, f: number, q: number) {
    const c = this.c!, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
    s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random()); return { g, f: fl };
  }
  /** Continuous layers; call every frame. */
  layers(speed: number, ground: boolean, grind: boolean, slide: boolean, rain = 0, water = 0) {
    if (!this.c) return; const t = this.c.currentTime, v = Math.min(speed / 20, 1.3);
    this.roll!.g.gain.setTargetAtTime(ground && !grind ? 0.05 + v * 0.34 : 0, t, 0.04); this.roll!.f.frequency.setTargetAtTime(260 + v * 620 + (slide ? 900 : 0), t, 0.08);
    this.wind!.g.gain.setTargetAtTime(v * v * 0.32, t, 0.2); this.wind!.f.frequency.setTargetAtTime(280 + v * 700, t, 0.2);
    this.rainN!.g.gain.setTargetAtTime(rain * 0.2, t, 0.4); this.waterN!.g.gain.setTargetAtTime(Math.max(water, rain * 0.25) * v * 0.42, t, 0.05);
    this.grindN!.g.gain.setTargetAtTime(grind ? 0.5 : slide ? 0.24 : 0, t, 0.03);
  }
  quiet() { this.layers(0, false, false, false); }
  private hit(dur: number, f: number, gain: number, type: BiquadFilterType = 'bandpass', q = 1) {
    if (!this.c) return; const c = this.c, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.nb; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  }
  private tone(f: number, dur: number, gain: number, at = 0, type: OscillatorType = 'sine', to = f) {
    if (!this.c) return; const c = this.c, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur);
  }
  pop() { this.hit(0.07, 1500, 1.5); this.tone(210, 0.09, 0.4, 0, 'triangle', 90); }
  land(k = 1) { this.hit(0.13, 480, 1.1 * k); this.tone(105, 0.14, 0.45 * k, 0, 'sine', 50); }
  push() { this.hit(0.16, 900, 0.22, 'bandpass', 0.6); }
  coin(n = 0) { const p = 1 + (n % 8) * 0.06; this.tone(1180 * p, 0.12, 0.16, 0, 'triangle'); this.tone(1770 * p, 0.28, 0.14, 0.06, 'triangle'); }
  splash(k = 1) { this.hit(0.42, 1300, 1.1 * k, 'bandpass', 0.4); this.hit(0.25, 420, 0.8 * k, 'lowpass'); }
  crash() { this.hit(0.4, 260, 1.8, 'lowpass'); this.tone(120, 0.3, 0.6, 0, 'square', 40); }
  /** hollow plastic */ cone() { this.hit(0.06, 300, 0.7); this.hit(0.05, 900, 0.25); }
  knock() { this.hit(0.09, 700, 1.0); }
  horn() { this.tone(392, 0.4, 0.1, 0, 'sawtooth'); this.tone(494, 0.4, 0.1, 0, 'sawtooth'); }
  beep(hi = false) { this.tone(hi ? 880 : 440, hi ? 0.5 : 0.16, 0.22, 0, 'square'); }
  whoosh() { this.hit(0.3, 1100, 0.45, 'bandpass', 0.5); }
  good() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 0.13, i * 0.07, 'triangle')); }
  toggle() { this.muted = !this.muted; localStorage.setItem('ember.mute', this.muted ? '1' : '0'); if (this.c) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.c.currentTime, 0.02); return this.muted; }
  private clips = new Map<string, Promise<AudioBuffer | null>>(); private raw = new Map<string, Promise<ArrayBuffer | null>>();
  /** Fetch spoken lines ahead of time; decoding waits until the player has allowed sound. */
  speech(urls: string[]) { return Promise.all(urls.map((u) => { let p = this.raw.get(u); if (!p) this.raw.set(u, (p = fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null))); return p; })); }
  /** Speak a line. `horn` sends it through a police loudspeaker. The handle tells how loud it is right now, for moving lips. */
  say(url: string, horn = false): { level(): number; stop(): void } {
    const c = this.c; let src: AudioBufferSourceNode | undefined, an: AnalyserNode | undefined, off = false; const d = new Uint8Array(256); if (c) { let p = this.clips.get(url); if (!p) this.clips.set(url, (p = this.speech([url]).then(([b]) => (b ? c.decodeAudioData(b.slice(0)) : null)).catch(() => null)));
      void p.then((b) => { if (!b || off) return; src = c.createBufferSource(); src.buffer = b; an = c.createAnalyser(); an.fftSize = 256; const g = c.createGain(); g.gain.value = horn ? 1.5 : 1.35; let n: AudioNode = src; if (horn) { const h = c.createBiquadFilter(), l = c.createBiquadFilter(), w = c.createWaveShaper(), e = c.createDelay(1), f = c.createGain(); h.type = 'highpass'; h.frequency.value = 600; l.type = 'lowpass'; l.frequency.value = 2600; const k = new Float32Array(256); for (let i = 0; i < 256; i++) k[i] = Math.tanh((i / 128 - 1) * 4) * 0.6; w.curve = k; n.connect(h).connect(l).connect(w); n = w; e.delayTime.value = 0.19; f.gain.value = 0.3; w.connect(e).connect(f).connect(g); } n.connect(an).connect(g).connect(this.out); src.start(); }); }
    return { level: () => { if (!an) return 0; an.getByteTimeDomainData(d); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x - 128)); return Math.min(1, m / 60); }, stop: () => { off = true; try { src?.stop(); } catch { /* not started */ } } };
  }
  private wail?: { g: GainNode; o: OscillatorNode; l: OscillatorNode };
  /** Police siren, 0 silent to 1 right behind you. */
  siren(k: number) {
    const c = this.c; if (!c) return; if (!this.wail) { if (k <= 0) return; const o = c.createOscillator(), l = c.createOscillator(), m = c.createGain(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 900; l.frequency.value = 0.42; m.gain.value = 360; l.connect(m).connect(o.frequency); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8; g.gain.value = 0; o.connect(f).connect(g).connect(this.out); o.start(); l.start(); this.wail = { g, o, l }; } this.wail.g.gain.setTargetAtTime(k * k * 0.13, c.currentTime, 0.15);
  }
  /** ratchet of a handcuff */ cuff() { for (let i = 0; i < 4; i++) setTimeout(() => this.hit(0.03, 4200 + i * 300, 0.5, 'bandpass', 4), i * 38); this.tone(2300, 0.09, 0.05, 0.16, 'triangle', 1700); }
  /** car door */ door(shut = true) { this.hit(0.05, 2400, 0.35); if (shut) { this.hit(0.16, 140, 2.2, 'lowpass'); this.hit(0.07, 620, 0.7); } }
  thunder() { if (!this.c) return; this.hit(0.5, 1800, 0.9, 'lowpass'); setTimeout(() => { this.hit(3.4, 150, 3.2, 'lowpass', 0.4); this.hit(2.2, 420, 0.8, 'lowpass', 0.3); }, 350); }
  private hum?: { g: GainNode; f: BiquadFilterNode }; private beatAt = 0; private step = 0; /** real music is playing, so the synth pulse stays out of the way */ song = false;
  /** The city's own noise and a quiet synth pulse under it. `music` 0 switches the pulse off. */
  street(noise: number, music: number) {
    const c = this.c; if (!c) return; this.hum ??= this.loop('lowpass', 210, 0.3); this.hum.g.gain.setTargetAtTime(noise * 0.16, c.currentTime, 0.4); if (music <= 0 || this.song) { this.beatAt = 0; return; } const T = 60 / 104 / 4; if (this.beatAt < c.currentTime) { this.beatAt = c.currentTime + 0.05; }
    while (this.beatAt < c.currentTime + 0.25) { const n = this.step++, at = this.beatAt - c.currentTime, bar = Math.floor(n / 16) % 8, root = [55, 55, 43.65, 43.65, 65.41, 65.41, 49, 49][bar]; if (n % 2 === 0) this.tone(root * (n % 8 === 6 ? 2 : 1), T * 1.7, 0.075 * music, at, 'sawtooth'); if (n % 8 === 0) this.tone(118, 0.16, 0.26 * music, at, 'sine', 42); if (bar % 2 && n % 3 === 0) this.tone(root * [8, 12, 9.52, 16][n % 4], 0.22, 0.022 * music, at, 'triangle'); this.beatAt += T; }
  }
  /** Stop everything that belongs to the city. */ hush() { this.siren(0); this.street(0, 0); }
  suspend() { void this.c?.suspend(); }
  resume() { void this.c?.resume(); }
}
