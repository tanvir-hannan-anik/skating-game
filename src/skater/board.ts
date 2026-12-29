import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { canvasTex } from '../core/assets';
import { rng } from '../core/noise';
import type { Deck } from './wardrobe-items';

export const DECK_TOP = 0.118;
const L = 0.82, W = 0.208;
/** deck surface: rounded outline, kicked nose/tail, slight concave */
const shape = (u: number, v: number, off: number, p: T.Vector3) => {
  const z = (v - 0.5) * L, a = Math.abs(z), end = L / 2 - W / 2;
  const hw = a > end ? Math.sqrt(Math.max(0, (W / 2) ** 2 - (a - end) ** 2)) : W / 2;
  const k = Math.max(0, a - 0.25), x = (u - 0.5) * 2 * hw;
  p.set(x, DECK_TOP + off + k * k * 2.1 + k * 0.12 + (x / (W / 2)) ** 2 * 0.006, z);
};
const wheelGeo = () => new T.CylinderGeometry(0.027, 0.027, 0.034, 18).rotateZ(Math.PI / 2);
/** Deck graphics. Animated boards scroll or pulse the same picture. */
function paint(c: CanvasRenderingContext2D, d: Deck, r: () => number) {
  const [bg, a, b] = d.ink; c.fillStyle = bg; c.fillRect(0, 0, 256, 1024); const word = (col: string) => { c.save(); c.translate(128, 512); c.rotate(-Math.PI / 2); c.fillStyle = col; c.font = '900 58px "Big Shoulders Display Variable", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EMBER', 0, 4); c.restore(); };
  if (d.art === 'waves') { for (let i = 0; i < 7; i++) { c.strokeStyle = i % 2 ? a : b; c.lineWidth = 26; c.beginPath(); for (let y = -40; y < 1070; y += 12) c.lineTo(30 + i * 34 + Math.sin(y / 90 + bg.charCodeAt(1) + i * 0.25) * 46, y); c.stroke(); } c.fillStyle = bg; c.beginPath(); c.arc(128, 512, 92, 0, 7); c.fill(); c.lineWidth = 9; c.strokeStyle = b; c.stroke(); word(a); }
  if (d.art === 'carbon') { for (let y = 0; y < 1024; y += 16) for (let x = 0; x < 256; x += 16) { c.fillStyle = ((x + y) / 16) % 2 ? a : '#24272e'; c.fillRect(x, y, 15, 15); } c.fillStyle = b; c.fillRect(0, 392, 256, 14); c.fillRect(0, 618, 256, 14); word('#f3f3f3'); }
  if (d.art === 'sakura') { c.strokeStyle = b; c.lineCap = 'round'; for (const [x, k] of [[-10, 1], [266, -1]]) { c.lineWidth = 16; c.beginPath(); c.moveTo(x, 1024); c.bezierCurveTo(x + 150 * k, 760, x + 20 * k, 420, x + 170 * k, 60); c.stroke(); } for (let i = 0; i < 110; i++) { const x = r() * 256, y = r() * 1024, q = 8 + r() * 13; c.save(); c.translate(x, y); c.rotate(r() * 7); for (let k = 0; k < 5; k++) { c.rotate(1.2566); c.fillStyle = r() < 0.5 ? a : '#ffb6cf'; c.beginPath(); c.ellipse(0, q * 0.62, q * 0.42, q * 0.62, 0, 0, 7); c.fill(); } c.fillStyle = '#ffe9a8'; c.beginPath(); c.arc(0, 0, q * 0.2, 0, 7); c.fill(); c.restore(); } }
  if (d.art === 'sunset') { const g = c.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, bg); g.addColorStop(0.45, '#c23a7a'); g.addColorStop(0.7, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, 256, 1024); c.fillStyle = b; c.beginPath(); c.arc(128, 560, 100, 0, 7); c.fill(); for (let i = 0; i < 7; i++) { c.fillStyle = '#a2306e'; c.fillRect(0, 556 + i * 17, 256, 3 + i * 1.8); } }
  if (d.art === 'lava') { for (let i = 0; i < 46; i++) { const x = r() * 256, y = r() * 1024; for (const [w, col] of [[16, '#8a1c08'], [8, a], [3, b]] as const) { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'round'; for (const o of [-1024, 0, 1024]) { const q = rng(i + 3); c.beginPath(); c.moveTo(x, y + o); let u = x, v = y + o; for (let k = 0; k < 6; k++) { u += (q() - 0.5) * 100; v += 20 + q() * 38; c.lineTo(u, v); } c.stroke(); } } } }
  if (d.art === 'stars') { for (let i = 0; i < 26; i++) { const x = r() * 256, y = r() * 1024, R = 60 + r() * 90, g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, (r() < 0.5 ? a : '#d23fa0') + '66'); g.addColorStop(1, a + '00'); c.fillStyle = g; c.fillRect(0, 0, 256, 1024); } for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.7 ? b : '#ffe3b0'; c.globalAlpha = 0.4 + r() * 0.6; c.beginPath(); c.arc(r() * 256, r() * 1024, 0.7 + r() * r() * 5, 0, 7); c.fill(); } c.globalAlpha = 1; }
  if (d.art === 'grid') { for (let y = 0; y < 1024; y += 64) { c.fillStyle = a; c.fillRect(0, y, 256, 5); } for (let x = 0; x <= 256; x += 42.6) { c.fillStyle = a; c.fillRect(x - 2, 0, 4, 1024); } for (let y = 0; y < 1024; y += 128) { c.strokeStyle = b; c.lineWidth = 15; c.beginPath(); c.moveTo(30, y + 92); c.lineTo(128, y + 26); c.lineTo(226, y + 92); c.stroke(); } }
  if (!d.glow) { c.globalAlpha = 0.35; for (let i = 0; i < 160; i++) { c.strokeStyle = r() > 0.4 ? '#c9b394' : '#00000055'; c.lineWidth = r() * 2.4; const x = r() * 256, y = r() * 1024; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 70); c.stroke(); } c.globalAlpha = 1; }
}

export class Board {
  g = new T.Group(); private axles: T.Object3D[] = []; private live?: { art: T.Texture; bot: T.MeshStandardMaterial; edge: T.MeshStandardMaterial; halo: T.MeshBasicMaterial; a: T.Color; b: T.Color };
  constructor(d: Deck) {
    const r = rng(d.id.length + 5), art = canvasTex(256, 1024, (c) => paint(c, d, r)); art.wrapS = art.wrapT = T.RepeatWrapping;
    const grip = canvasTex(128, 256, (c) => { c.fillStyle = '#17171a'; c.fillRect(0, 0, 128, 256); for (let i = 0; i < 5200; i++) { c.fillStyle = `rgba(${150 + r() * 90},${150 + r() * 80},160,${r() * 0.24})`; c.fillRect(r() * 128, r() * 256, 1, 1); } c.fillStyle = 'rgba(190,175,150,.13)'; c.fillRect(20, 50, 88, 40); c.fillRect(20, 175, 88, 40); });
    const top = surface(8, 40, (u, v, p) => { shape(1 - u, v, 0.0, p); return [u, v]; }), bot = surface(8, 40, (u, v, p) => { shape(u, v, -0.012, p); return [u, v]; });
    const edge = surface(1, 80, (u, v, p) => { const s = v < 0.5 ? 1 : 0, t = v < 0.5 ? v * 2 : 2 - v * 2; shape(s, t, u > 0.5 ? 0 : -0.012, p); });
    const add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = true; this.g.add(o); return o; };
    add(top, new T.MeshStandardMaterial({ map: grip, roughness: 0.96 })); const under = new T.MeshStandardMaterial({ map: art, roughness: 0.35 }), rim = new T.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.7, side: T.DoubleSide }); add(bot, under); add(edge, rim);
    if (d.glow) {
      const [a, b] = d.glow.map((h) => new T.Color(h)), halo = new T.MeshBasicMaterial({ map: canvasTex(64, 128, (c) => { c.scale(1, 2); const g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#777'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), blending: T.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
      const h = new T.Mesh(new T.PlaneGeometry(0.95, 1.7).rotateX(-Math.PI / 2), halo); h.position.y = 0.014; h.renderOrder = 2; this.g.add(h); under.emissiveMap = art; under.emissive.set(0xffffff); rim.color.set(0x101014); this.live = { art, bot: under, edge: rim, halo, a, b };
    }
    const metal = new Batch();
    for (const s of [-1, 1]) {
      metal.box('m', 0.055, 0.012, 0.085, { m: xf(0, DECK_TOP - 0.019, s * 0.215) }); metal.box('m', 0.04, 0.03, 0.045, { m: xf(0, 0.075, s * 0.212, 0, s * 0.4) });
      metal.cyl('m', 0.009, 0.009, 0.2, 8, { m: xf(0, 0.045, s * 0.212, 0, 0, Math.PI / 2) }); metal.box('m', 0.125, 0.017, 0.022, { m: xf(0, 0.049, s * 0.212) });
    }
    add(metal.merged().get('m')!, new T.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.95, roughness: 0.32 }));
    const wm = new T.MeshStandardMaterial({ color: new T.Color(d.wheel), emissive: new T.Color(d.glow ? d.wheel : '#000'), emissiveIntensity: 0.9, roughness: 0.42 });
    for (const s of [-1, 1]) { const ax = new T.Group(); ax.position.set(0, 0.027, s * 0.212); const b2 = new Batch(); for (const x of [-1, 1]) { b2.add('w', wheelGeo(), { m: xf(x * 0.088, 0, 0) }); } const o = new T.Mesh(b2.merged().get('w')!, wm); o.castShadow = true; ax.add(o); this.g.add(ax); this.axles.push(ax); }
  }
  /** animated boards: the picture flows and the light breathes */
  tick(t: number) { const l = this.live; if (!l) return; const k = 0.5 + 0.5 * Math.sin(t * 2.6), p = 0.8 + 0.2 * Math.sin(t * 7.3); l.art.offset.y = (t * 0.16) % 1; l.bot.emissiveIntensity = 1.1 * p; l.halo.color.copy(l.a).lerp(l.b, k).multiplyScalar(1.25 * p); l.edge.emissive.copy(l.a).lerp(l.b, 1 - k); l.edge.emissiveIntensity = 2.2 * p; }
  dispose() { this.g.traverse((o) => { const m = o as T.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const x = m.material as T.MeshStandardMaterial; x.map?.dispose(); x.dispose(); }); }
  roll(d: number) { for (const a of this.axles) a.rotation.x = (a.rotation.x + d / 0.027) % (Math.PI * 2); }
}
