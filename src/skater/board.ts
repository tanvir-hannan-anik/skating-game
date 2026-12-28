import * as T from 'three';
import { Batch, surface, xf } from '../core/geo';
import { canvasTex } from '../core/assets';
import { rng } from '../core/noise';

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
const styles = [['#e8dfcf', '#d0432b', '#1f2a3a'], ['#16324a', '#f0b233', '#e9e4d8'], ['#e6b33a', '#1c1c22', '#c23a5b'], ['#2f6f5e', '#f3e7cf', '#e0632e']];

export class Board {
  g = new T.Group(); private axles: T.Object3D[] = [];
  constructor(style: number) {
    const [bg, a, b] = styles[style % styles.length], r = rng(style + 5);
    const art = canvasTex(256, 1024, (c) => {
      c.fillStyle = bg; c.fillRect(0, 0, 256, 1024);
      for (let i = 0; i < 7; i++) { c.strokeStyle = i % 2 ? a : b; c.lineWidth = 26; c.beginPath(); for (let y = -40; y < 1070; y += 12) c.lineTo(30 + i * 34 + Math.sin(y / 90 + style + i * 0.25) * 46, y); c.stroke(); }
      c.fillStyle = bg; c.beginPath(); c.arc(128, 512, 92, 0, 7); c.fill(); c.lineWidth = 9; c.strokeStyle = b; c.stroke();
      c.save(); c.translate(128, 512); c.rotate(-Math.PI / 2); c.fillStyle = a; c.font = '900 58px "Big Shoulders Display Variable", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EMBER', 0, 4); c.restore();
      c.globalAlpha = 0.35; for (let i = 0; i < 160; i++) { c.strokeStyle = r() > 0.4 ? '#c9b394' : '#00000055'; c.lineWidth = r() * 2.4; const x = r() * 256, y = r() * 1024; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 70); c.stroke(); }
    });
    const grip = canvasTex(128, 256, (c) => { c.fillStyle = '#17171a'; c.fillRect(0, 0, 128, 256); for (let i = 0; i < 5200; i++) { c.fillStyle = `rgba(${150 + r() * 90},${150 + r() * 80},160,${r() * 0.24})`; c.fillRect(r() * 128, r() * 256, 1, 1); } c.fillStyle = 'rgba(190,175,150,.13)'; c.fillRect(20, 50, 88, 40); c.fillRect(20, 175, 88, 40); });
    const top = surface(8, 40, (u, v, p) => { shape(1 - u, v, 0.0, p); return [u, v]; }), bot = surface(8, 40, (u, v, p) => { shape(u, v, -0.012, p); return [u, v]; });
    const edge = surface(1, 80, (u, v, p) => { const s = v < 0.5 ? 1 : 0, t = v < 0.5 ? v * 2 : 2 - v * 2; shape(s, t, u > 0.5 ? 0 : -0.012, p); });
    const add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = true; this.g.add(o); return o; };
    add(top, new T.MeshStandardMaterial({ map: grip, roughness: 0.96 })); add(bot, new T.MeshStandardMaterial({ map: art, roughness: 0.35 }));
    add(edge, new T.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.7, side: T.DoubleSide }));
    const metal = new Batch();
    for (const s of [-1, 1]) {
      metal.box('m', 0.055, 0.012, 0.085, { m: xf(0, DECK_TOP - 0.019, s * 0.215) }); metal.box('m', 0.04, 0.03, 0.045, { m: xf(0, 0.075, s * 0.212, 0, s * 0.4) });
      metal.cyl('m', 0.009, 0.009, 0.2, 8, { m: xf(0, 0.045, s * 0.212, 0, 0, Math.PI / 2) }); metal.box('m', 0.125, 0.017, 0.022, { m: xf(0, 0.049, s * 0.212) });
    }
    add(metal.merged().get('m')!, new T.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.95, roughness: 0.32 }));
    const wm = new T.MeshStandardMaterial({ color: new T.Color(style % 2 ? '#f1ead9' : '#e25a3c'), roughness: 0.42 });
    for (const s of [-1, 1]) { const ax = new T.Group(); ax.position.set(0, 0.027, s * 0.212); const b2 = new Batch(); for (const x of [-1, 1]) { b2.add('w', wheelGeo(), { m: xf(x * 0.088, 0, 0) }); } const o = new T.Mesh(b2.merged().get('w')!, wm); o.castShadow = true; ax.add(o); this.g.add(ax); this.axles.push(ax); }
  }
  roll(d: number) { for (const a of this.axles) a.rotation.x = (a.rotation.x + d / 0.027) % (Math.PI * 2); }
}
