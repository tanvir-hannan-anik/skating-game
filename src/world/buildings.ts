import * as T from 'three';
import { Batch, xf } from '../core/geo';
import { canvasTex, patch, type Assets } from '../core/assets';
import { rng } from '../core/noise';

type R = () => number; const pick = <A,>(r: R, a: A[]) => a[Math.floor(r() * a.length)];
const BRICK = [0xffffff, 0xe8c9b4, 0xd6a58c, 0xf0ddc8, 0xb98f80, 0xcdb7a0], TRIM = [0xe6dccb, 0xcfc4b0, 0x8f8576, 0xf1ebdf, 0x5b5550], AWN = [0xa8321f, 0x1f5a50, 0x24405f, 0xc77b22, 0x5a2436];
/** Row house / corner shop. Local frame: front facade on z=0 facing +Z, ground at y=0. */
export function house(b: Batch, M: T.Matrix4, w: number, floors: number, r: R) {
  const at = (x: number, y: number, z: number, ry = 0, rx = 0) => xf(x, y, z, ry, rx).premultiply(M), fh = 3.35, H = floors * fh + 0.9, D = 10, tr = pick(r, TRIM), br = pick(r, BRICK), shop = r() < 0.5;
  b.box(r() < 0.72 ? 'brick' : 'plaster', w, H + 3, D, { m: at(0, (H - 3) / 2, -D / 2), color: br, uv: 0.42 });
  b.box('stone', w + 0.06, 3.7, 0.16, { m: at(0, -1.15, 0.05), color: tr });
  b.box('stone', w + 0.3, 0.32, 0.55, { m: at(0, H - 0.1, 0.12), color: tr }); b.box('stone', w + 0.14, 0.2, 0.32, { m: at(0, H - 0.42, 0.08), color: tr }); b.box('stone', w + 0.1, 0.55, 0.3, { m: at(0, H + 0.3, -0.05), color: tr });
  const nb = Math.round(w / 0.7); for (let i = 0; i < nb; i++) b.box('stone', 0.14, 0.24, 0.3, { m: at((i + 0.5 - nb / 2) * (w / nb), H - 0.36, 0.2), color: tr });
  const win = (x: number, y: number, ww: number, wh: number, lit: boolean) => {
    b.box('trimwood', ww + 0.2, wh + 0.2, 0.1, { m: at(x, y, 0.02), color: 0x2b2622 }); b.add(lit ? 'glasslit' : 'glass', new T.PlaneGeometry(ww, wh), { m: at(x, y, 0.075) });
    b.box('trimwood', ww, 0.06, 0.05, { m: at(x, y + 0.05, 0.085), color: 0xd9d2c4 }); b.box('trimwood', 0.05, wh, 0.05, { m: at(x, y, 0.085), color: 0xd9d2c4 });
    b.box('stone', ww + 0.42, 0.13, 0.26, { m: at(x, y - wh / 2 - 0.12, 0.1), color: tr }); b.box('stone', ww + 0.36, 0.24, 0.14, { m: at(x, y + wh / 2 + 0.17, 0.06), color: tr });
  };
  const cols = Math.max(2, Math.round(w / 2.7));
  for (let f = 1; f < floors; f++) for (let c = 0; c < cols; c++) win((c + 0.5 - cols / 2) * (w / cols), f * fh + 1.95, 1.15, 1.85, r() < 0.24);
  if (shop) {
    b.box('trimwood', w - 0.5, 3.0, 0.2, { m: at(0, 2.05, 0.02), color: pick(r, [0x23322e, 0x3a2620, 0x1f2a38, 0x2d2d2d]) }); const n = Math.max(2, Math.round(w / 3));
    for (let i = 0; i < n; i++) b.add('glasslit', new T.PlaneGeometry((w - 1) / n - 0.22, 2.1), { m: at((i + 0.5 - n / 2) * ((w - 1) / n), 1.9, 0.135) });
    const col = pick(r, AWN), sl = new T.BoxGeometry(w - 0.6, 0.05, 1.5); b.add('awning', sl, { m: at(0, 3.35, 0.78, 0, 0.42), color: col }); b.box('awning', w - 0.6, 0.26, 0.04, { m: at(0, 2.95, 1.45), color: col });
  } else {
    const dx = (r() < 0.5 ? -1 : 1) * (w / 2 - 1.5); b.box('stone', 1.75, 3.0, 0.24, { m: at(dx, 2.3, 0.08), color: tr }); b.box('trimwood', 1.2, 2.45, 0.12, { m: at(dx, 2.05, 0.18), color: pick(r, [0x6e1f16, 0x1d3f36, 0x24344f, 0x2a2420]) }); b.add('glasslit', new T.PlaneGeometry(1.0, 0.4), { m: at(dx, 3.0, 0.245) });
    for (let i = 0; i < 4; i++) b.box('stone', 1.9, 0.2, 0.34 * (4 - i), { m: at(dx, 0.1 + i * 0.2, 0.17 * (4 - i)), color: tr });
    for (let c = 0; c < cols; c++) { const x = (c + 0.5 - cols / 2) * (w / cols); if (Math.abs(x - dx) > 1.6) win(x, 2.15, 1.2, 1.8, r() < 0.35); }
  }
  if (r() < 0.7) { const x = (r() - 0.5) * (w - 2); b.box('brick', 0.9, 1.7, 0.7, { m: at(x, H + 0.9, -3), color: br }); b.box('stone', 1.05, 0.15, 0.85, { m: at(x, H + 1.78, -3), color: tr }); }
}
/** Tall background block using a tiled window facade. */
export function tower(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, kind: number, r: R) {
  const key = ['facadeA', 'facadeB', 'facadeC'][kind % 3], step = r() < 0.55, h1 = step ? h * 0.72 : h, M = xf(x, y, z, yaw), col = new T.Color().setHSL(0.07 + r() * 0.03, 0.12 + r() * 0.15, 0.62 + r() * 0.3);
  const put = (ww: number, hh: number, dd: number, y0: number) => { b.box(key, ww, hh, dd, { m: xf(0, y0 + hh / 2, 0).premultiply(M), uv: 1 / 14, color: col }); b.box('stone', ww + 0.8, 0.9, dd + 0.8, { m: xf(0, y0 + hh + 0.4, 0).premultiply(M), color: 0xb7a994 }); };
  put(w, h1 + 12, d, -12); if (step) put(w * 0.66, h - h1, d * 0.66, h1);
  if (r() < 0.35) { b.cyl('trimwood', 1.7, 1.7, 3.4, 12, { m: xf(w * 0.2, h1 + 3.2, d * 0.2).premultiply(M), color: 0x6a4a34 }); b.add('stone', new T.ConeGeometry(1.9, 1.3, 12), { m: xf(w * 0.2, h1 + 5.5, d * 0.2).premultiply(M), color: 0x57483c }); }
}
function facade(kind: number) {
  const N = 6, S = 512, r = rng(kind + 20), cell = S / N, base = ['#b9a48c', '#9a7360', '#8d8f94'][kind], glass = ['#2c3a46', '#262f38', '#33475a'][kind]; const lit: [number, number, number, number][] = [];
  const map = canvasTex(S, S, (c) => {
    c.fillStyle = base; c.fillRect(0, 0, S, S); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,220'},${r() * 0.07})`; c.fillRect(r() * S, r() * S, 2 + r() * 16, 1 + r() * 5); }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const w = kind === 2 ? cell * 0.9 : cell * 0.48, h = kind === 2 ? cell * 0.56 : cell * 0.66, x = i * cell + (cell - w) / 2, y = j * cell + (cell - h) / 2; c.fillStyle = 'rgba(0,0,0,.38)'; c.fillRect(x - 3, y - 5, w + 6, h + 7); const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, glass); g.addColorStop(1, '#0f151b'); c.fillStyle = g; c.fillRect(x, y, w, h); c.fillStyle = 'rgba(235,225,205,.65)'; c.fillRect(x, y + h * 0.48, w, 2); c.fillRect(x + w / 2 - 1, y, 2, h); c.fillStyle = 'rgba(255,248,232,.55)'; c.fillRect(x - 5, y + h + 1, w + 10, 5); if (r() < 0.26) lit.push([x, y, w, h]); }
  });
  const emi = canvasTex(S, S, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, S, S); for (const [x, y, w, h] of lit) { c.fillStyle = `rgba(255,${170 + r() * 50},90,${0.35 + r() * 0.6})`; c.fillRect(x, y, w, h * (0.6 + r() * 0.4)); } });
  for (const t of [map, emi]) t.wrapS = t.wrapT = T.RepeatWrapping; return new T.MeshStandardMaterial({ map, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.7, vertexColors: true });
}
export function buildingMats(a: Assets): Record<string, T.Material> {
  return {
    brick: a.pbr('brick_4', { fx: { macro: 0.4 } }), plaster: a.pbr('concrete_wall_006', { fx: { macro: 0.35 }, color: 0xf3dfc4 }), stone: a.pbr('concrete_wall_006', { fx: { macro: 0.25 }, color: new T.Color(1.9, 1.8, 1.65) }),
    trimwood: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), awning: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: T.DoubleSide }),
    glass: new T.MeshStandardMaterial({ color: 0x4a5a68, roughness: 0.07, metalness: 0.9, envMapIntensity: 1.5 }), glasslit: patch(new T.MeshStandardMaterial({ color: 0x3a2a1c, emissive: 0xffa552, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.2 }), { macro: 0.5, macroScale: 1.2 }),
    facadeA: facade(0), facadeB: facade(1), facadeC: facade(2),
  };
}
