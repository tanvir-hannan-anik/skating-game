import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { canvasTex } from '../core/assets';
import { lerp } from '../core/noise';
import { C, V } from './cel';
/** Chander nouka, the moon boat of Cox's Bazar: a broad black belly, painted planks above it, striped rubbing strakes, a tall sharp bow and a forest of flags. Bow toward +Z, keel at y = 0, about 9.8 m long and 3.4 m wide. */
type M4 = T.Matrix4;
export interface Hull { body: string; stem: string; trim: string; lines: [string, string]; belly: string; flags: string[] }
export const HULLS: Hull[] = [
  { body: '#16a085', stem: '#c8283c', trim: '#a3243a', lines: ['#f0e6cc', '#c8283c'], belly: '#1e1c1d', flags: ['#ff6a3a', '#1d1d22', '#ff6a3a'] },
  { body: '#d42a36', stem: '#2f78b8', trim: '#7f1a2a', lines: ['#f59a2c', '#f6d9a0'], belly: '#1e1c1d', flags: ['#ff6a3a', '#8fd63a', '#ff6a3a'] },
  { body: '#1f78c0', stem: '#f0a024', trim: '#c8283c', lines: ['#f59a2c', '#f4efe2'], belly: '#1e1c1d', flags: ['#e8382e', '#ff8a4a', '#1d1d22'] },
  { body: '#f0ac1e', stem: '#1a8a68', trim: '#a3243a', lines: ['#c8283c', '#f6ecd0'], belly: '#22201f', flags: ['#ff6a3a', '#1d1d22', '#f0ac1e'] },
  { body: '#22b498', stem: '#f0ac1e', trim: '#1c5f9a', lines: ['#1f78c0', '#f4efe2'], belly: '#1e1c1d', flags: ['#1d1d22', '#ff6a3a', '#8fd63a'] },
  { body: '#7a4632', stem: '#3f9ad0', trim: '#3f9ad0', lines: ['#3f9ad0', '#f0ac1e'], belly: '#2a211d', flags: ['#ff8a4a', '#f4efe2', '#8fd63a'] },
];
/** Names painted on the bows. */
export const names = () => { const t = canvasTex(512, 512, (c) => { c.clearRect(0, 0, 512, 512); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff8e6'; c.font = '900 84px "Noto Sans Bengali", "Nirmala UI", "Bangla Sangam MN", "Vrinda", sans-serif'; ['মায়ের দোয়া', 'সাগর কন্যা', 'সোনার বাংলা', 'এফ বি মদিনা'].forEach((s, i) => c.fillText(s, 256, 64 + i * 128, 490)); }); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4; return t; };
const L = 4.9, both = (b: Batch, m: M4, c: string, nu: number, nv: number, f: (u: number, v: number, p: T.Vector3) => void) => { b.add('solid', surface(nu, nv, f), { m, color: C(c) }); b.add('solid', surface(nu, nv, (u, v, p) => f(1 - u, v, p)), { m, color: C(c) }); };
const keel = (u: number) => (u > 0 ? 3.25 * u ** 3.1 : 2.3 * (-u) ** 3), rim = (u: number) => (u > 0 ? 1.92 + 3.35 * u ** 2.5 : 1.92 + 2.35 * (-u) ** 2.4), wide = (u: number) => 1.7 * Math.max(0, 1 - Math.abs(u) ** (u > 0 ? 2.5 : 3)) ** 0.72;
/** Point on the planking: u from stern (-1) to bow (1), v from keel to gunwale. */
function skin(u: number, v: number, s: number, p: T.Vector3, k = 1) { const sharp = lerp(0.55, 1.25, Math.abs(u) ** 2.2), x = Math.sin(Math.min(1, v * 1.12) * 1.5708) ** sharp * (1 - 0.07 * v ** 5); return p.set(s * wide(u) * k * x, lerp(keel(u), rim(u), v), u * L * lerp(0.9, 1.02, v ** 0.8)); }
export function moonBoat(b: Batch, m: M4, h: Hull, seed: number, lite = false) {
  const nu = lite ? 9 : 18, at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => m.clone().multiply(xf(x, y, z, ry, rx, rz)), box = (w: number, hh: number, d: number, q: M4, c: string) => b.box('solid', w, hh, d, { m: q, color: C(c) }), bar = (p: T.Vector3, q: T.Vector3, r: number, c: string, n = 5) => b.bar('solid', p.clone().applyMatrix4(m), q.clone().applyMatrix4(m), r, n, { color: C(c) });
  const wale = (v0: number, v1: number, c: string | T.Color, rows = 1, u0 = -1, u1 = 1, out = 0, n = nu) => { for (const s of [-1, 1]) b.add('solid', surface(n, rows, (u, v, p) => { const k = s > 0 ? 1 - u : u; skin(lerp(u0, u1, k), lerp(v0, v1, v), s, p); p.x += s * out; }), { m, color: typeof c === 'string' ? C(c) : c }); };
  /** One band from end to end; the last bit at bow and stern can take another colour, and shares its edge with the rest so the join is clean. */
  const band = (v0: number, v1: number, c: string | T.Color, rows = 1, out = 0, bow: string | T.Color = c, stern: string | T.Color = c) => { wale(v0, v1, c, rows, -0.9, 0.9, out); wale(v0, v1, bow, rows, 0.9, 1, out, lite ? 2 : 5); wale(v0, v1, stern, rows, -1, -0.9, out, lite ? 2 : 4); }, aft = '#2a2321';
  // tarred belly, two painted strakes, then the planks: neighbours differ a little, so the boards read without thin lines
  band(0, 0.37, h.belly, lite ? 2 : 4); band(0.36, 0.42, h.lines[0], 1, 0.03); band(0.42, 0.47, h.lines[1], 1, 0.03); const body = C(h.body), P = lite ? 1 : 5; for (let i = 0; i < P; i++) band(lerp(0.47, 0.93, i / P), lerp(0.47, 0.93, (i + 1) / P), body.clone().multiplyScalar(i % 2 ? 0.88 : 1), 1, 0, h.stem, aft); band(0.92, 1, h.trim, 1, 0.025);
  if (!lite) { for (const s of [-1, 1]) b.add('names', surface(6, 1, (u, v, p) => { skin(lerp(0.44, 0.76, s > 0 ? 1 - u : u), lerp(0.6, 0.82, v), s, p); p.x += s * 0.035; return [u, 1 - (seed % 4) / 4 - 0.25 * (1 - v)]; }), { m, color: C('#ffffff') }); }
  // rail along the gunwale and the sharp stem
  const R = lite ? 6 : 14; for (const s of [-1, 1]) for (let i = 0; i < R; i++) bar(skin(lerp(-1, 1, i / R), 1, s, V()), skin(lerp(-1, 1, (i + 1) / R), 1, s, V()), 0.055, lite ? h.trim : '#e9dcc0', 4); bar(skin(1, 0, 1, V()), skin(1, 1, 1, V()), 0.07, h.stem); bar(skin(1, 1, 1, V()), skin(1, 1, 1, V()).add(V(0, 0.62, 0.1)), 0.05, h.stem); bar(skin(-1, 0, 1, V()), skin(-1, 1, 1, V()).add(V(0, 0.3, -0.05)), 0.07, '#2a2321');
  // inside: dark planks, deck, ribs and benches
  for (const s of [-1, 1]) b.add('solid', surface(nu, 1, (u, v, p) => { skin(lerp(-0.99, 0.99, s > 0 ? u : 1 - u), lerp(0.4, 0.99, v), s, p, 0.93); }), { m, color: C('#5a3d2e') }); b.add('solid', surface(2, nu, (u, v, p) => { const q = lerp(-0.8, 0.8, v); p.set(-(u * 2 - 1) * wide(q) * 0.9, lerp(keel(q), rim(q), 0.56), q * L * 0.97); }), { m, color: C('#a07a54') }); for (const u of lite ? [-0.3, 0.35] : [-0.66, -0.42, -0.16, 0.12, 0.4, 0.66]) { const p = skin(u, 0.9, 1, V()); box(p.x * 1.92, 0.08, 0.22, at(0, p.y, p.z), '#b98e62'); }
  const streamer = (x: number, y: number, z: number, H: number, cols: string[], k: number, w = 0.62, l = 0.85) => { bar(V(x, y, z), V(x * 1.04, y + H, z), 0.035, '#cdb58c'); cols.forEach((c, i) => both(b, at(x * 1.04, y + H - 0.04 - i * l, z, k), c, 3, 1, (u, v, p) => { const yy = v + i; p.set(u * w * (1 - 0.05 * yy), -v * l, Math.sin(u * 3.4 + yy * 1.5 + seed + k * 3) * 0.13 * u); })); };
  if (lite) { streamer(-1, 1.9, 1.5, 3.2, [h.flags[0], h.flags[1]], 0.5); streamer(0.9, 1.9, -1.6, 2.9, [h.flags[2]], 0.9); return; }
  // rack of bamboo with floats, a life ring, nets and the engine box
  for (const z of [1.5, 0.35]) { for (const x of [-1.32, 1.32]) bar(V(x, 1.5, z), V(x, 3.55, z), 0.05, '#8a5c40'); bar(V(-1.62, 3.3, z), V(1.62, 3.3, z), 0.05, h.trim); bar(V(-1.5, 2.85, z), V(1.5, 2.85, z), 0.04, '#e0b23a'); } for (const x of [-1.32, 1.32]) bar(V(x, 3.38, 1.6), V(x, 3.38, 0.25), 0.045, h.trim);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.add('solid', new T.IcosahedronGeometry(0.15, 1), { m: at(s * 1.42 + ((i % 2) - 0.5) * 0.24, 3.16 - Math.floor(i / 2) * 0.23, 1.62 + (i % 3) * 0.06), color: C(i === 4 ? '#ff8a4a' : '#f6f4ec') }); b.add('solid', new T.TorusGeometry(0.33, 0.1, 7, 16), { m: at(-0.45, 2.95, 1.62), color: C('#f5a81e') }); for (let i = 0; i < 7; i++) b.add('solid', new T.IcosahedronGeometry(1, 1).scale(0.5, 0.3, 0.46), { m: at((i % 2) * 0.8 - 0.4, 1.36 + (i > 4 ? 0.3 : 0), -0.5 - i * 0.16, i), color: C(['#2f8f9a', '#3aa88a', '#2a6f9a'][i % 3]) }); box(1.5, 0.85, 1.25, at(0, 1.66, -2.3), h.body); box(1.72, 0.1, 1.5, at(0, 2.13, -2.3), h.trim);
  const [a, c, d] = h.flags; streamer(-1.34, 3.4, 1.5, 3.1, [a, c, a], 0.35); streamer(1.34, 3.4, 0.35, 2.5, [d, d, c], 0.8); streamer(-1.3, 1.9, -1.5, 3.6, [d, a], 0.55); streamer(1.1, 2, -2.9, 3.1, [a, c], 1.0); if (seed % 3 === 0) { bar(V(0, 2.1, -3.1), V(0, 5.3, -3.1), 0.035, '#cdb58c'); both(b, at(0, 5.26, -3.1, 0.6), '#0c6a4a', 3, 1, (u, v, p) => { p.set(u * 1.1, -v * 0.66, Math.sin(u * 4) * 0.08 * u); }); for (const s of [0, Math.PI]) b.add('solid', new T.CircleGeometry(0.2, 12), { m: at(0, 5.26, -3.1, 0.6).multiply(xf(0.5, -0.33, s ? 0.03 : 0.13, s)), color: C('#e22a3a') }); }
}
/** What a boat on land rests on. */
export function chocks(b: Batch, m: M4) { for (const z of [-1.9, 1.7]) { b.cyl('solid', 0.24, 0.24, 2.5, 8, { m: m.clone().multiply(xf(0, -0.18, z, 0, 0, Math.PI / 2)), color: C('#8a6446') }); for (const x of [-0.95, 0.95]) b.beam('solid', V(x * 1.25, -0.4, z).applyMatrix4(m), V(x, 0.62, z).applyMatrix4(m), 0.16, 0.16, { color: C('#a37a54') }); } }
