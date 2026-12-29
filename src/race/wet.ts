import * as T from 'three';
import { fbm, noise2, rng, smooth } from '../core/noise';
import { LENGTH } from './track';
/** Puddles live in track space (s along the road, t across) so the shader, spray and sound all agree on where water is. */
export const PW = 2048, PH = 32, S0 = -60, SL = LENGTH + 60, TW = 8;
export class PuddleMap {
  data = new Uint8Array(PW * PH); tex: T.DataTexture;
  constructor(amount: number, seed = 5) {
    const r = rng(seed), o = r() * 500, o2 = r() * 90; for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) { const s = S0 + ((i + 0.5) / PW) * SL, t = ((j + 0.5) / PH) * 2 * TW - TW, stretch = fbm(s * 0.03 + 7 + o, t * 0.1 + 3, 3), blob = noise2(s * 0.085 + 40 + o, t * 0.24 + 9 + o2), run = smooth(0.42, 0.6, noise2(s * 0.017 + 2.5 + o, 1.5)); this.data[j * PW + i] = 255 * Math.min(1, Math.max(0, (stretch * 0.5 + blob * 0.55 + run * 0.27 - 0.17 + (amount - 1) * 0.35) * (amount > 0 ? 1 : 0))) * (amount > 0 ? 1 : 0); }
    this.tex = new T.DataTexture(this.data, PW, PH, T.RedFormat); this.tex.minFilter = this.tex.magFilter = T.LinearFilter; this.tex.wrapS = this.tex.wrapT = T.ClampToEdgeWrapping; this.tex.needsUpdate = true;
  }
  /** 0..1 water depth at a road position (same threshold as the shader, without its fine edge noise) */
  at(s: number, t: number) { const i = Math.floor(((s - S0) / SL) * PW), j = Math.floor(((t + TW) / (2 * TW)) * PH); if (i < 0 || i >= PW || j < 0 || j >= PH) return 0; return smooth(0.5, 0.62, this.data[j * PW + i] / 255); }
}
