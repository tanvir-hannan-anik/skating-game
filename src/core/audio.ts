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
  suspend() { void this.c?.suspend(); }
  resume() { void this.c?.resume(); }
}
