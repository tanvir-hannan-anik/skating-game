import * as T from 'three';
/** Editable triangle soup with skin weights, all in bind space (T-pose, +Z forward, +X left, metres). */
export interface Soup { p: number[]; n: number[]; uv: number[]; w: [number, number][][]; idx: number[]; part: number[]; flow: number[]; gloss: number[] }
export const soup = (): Soup => ({ p: [], n: [], uv: [], w: [], idx: [], part: [], flow: [], gloss: [] });
export const count = (s: Soup) => s.p.length / 3;
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function clone(s: Soup): Soup { return { p: [...s.p], n: [...s.n], uv: [...s.uv], w: s.w.map((x) => x.map((y) => [...y] as [number, number])), idx: [...s.idx], part: [...s.part], flow: [...s.flow], gloss: [...s.gloss] }; }
export function append(a: Soup, b: Soup) { const o = count(a); for (const k of ['p', 'n', 'uv', 'part', 'flow', 'gloss'] as const) for (const x of b[k]) a[k].push(x); for (const x of b.w) a.w.push(x); for (const i of b.idx) a.idx.push(i + o); return a; }
export function fill(s: Soup, part: number, gloss: number, flow = 0) { const n = count(s); s.part = Array(n).fill(part); s.gloss = Array(n).fill(gloss); if (s.flow.length !== n) s.flow = Array(n).fill(flow); return s; }
export function filterTris(s: Soup, keep: (a: number, b: number, c: number) => boolean) { const o: number[] = []; for (let i = 0; i < s.idx.length; i += 3) if (keep(s.idx[i], s.idx[i + 1], s.idx[i + 2])) o.push(s.idx[i], s.idx[i + 1], s.idx[i + 2]); s.idx = o; return s; }
export const at = (s: Soup, i: number) => V(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]);
export function each(s: Soup, f: (p: T.Vector3, n: T.Vector3, i: number) => void) { for (let i = 0; i < count(s); i++) { const p = at(s, i), n = V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]); f(p, n, i); s.p[i * 3] = p.x; s.p[i * 3 + 1] = p.y; s.p[i * 3 + 2] = p.z; } return s; }
export const weight = (s: Soup, i: number, f: (b: number) => boolean) => s.w[i].reduce((a, [b, w]) => a + (f(b) ? w : 0), 0);
/** Smooth normals across UV seams by welding on position. */
export function normals(s: Soup) {
  const key = (i: number) => `${Math.round(s.p[i * 3] * 5e3)},${Math.round(s.p[i * 3 + 1] * 5e3)},${Math.round(s.p[i * 3 + 2] * 5e3)}`, acc = new Map<string, T.Vector3>(), a = V(), b = V();
  for (let i = 0; i < s.idx.length; i += 3) { const [x, y, z] = [s.idx[i], s.idx[i + 1], s.idx[i + 2]], o = at(s, x); a.copy(at(s, y)).sub(o); b.copy(at(s, z)).sub(o); a.cross(b); for (const q of [x, y, z]) { const k = key(q); (acc.get(k) ?? acc.set(k, V()).get(k)!).add(a); } }
  for (let i = 0; i < count(s); i++) { const v = acc.get(key(i)); if (!v) continue; v.normalize(); const old = V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]); const q = v.dot(old) < 0 && old.lengthSq() > 0 ? v.clone().negate() : v; s.n[i * 3] = q.x; s.n[i * 3 + 1] = q.y; s.n[i * 3 + 2] = q.z; }
  return s;
}
/** Midpoint subdivision so coarse source meshes can take folds and pockets. */
export function subdivide(s: Soup) {
  const m = new Map<string, number>(), mid = (a: number, b: number) => { const k = a < b ? `${a}_${b}` : `${b}_${a}`; let i = m.get(k); if (i !== undefined) return i; i = count(s); m.set(k, i); for (let c = 0; c < 3; c++) { s.p.push((s.p[a * 3 + c] + s.p[b * 3 + c]) / 2); s.n.push((s.n[a * 3 + c] + s.n[b * 3 + c]) / 2); } s.uv.push((s.uv[a * 2] + s.uv[b * 2]) / 2, (s.uv[a * 2 + 1] + s.uv[b * 2 + 1]) / 2); const w = new Map<number, number>(); for (const [q, v] of [...s.w[a], ...s.w[b]]) w.set(q, (w.get(q) ?? 0) + v / 2); s.w.push([...w].sort((x, y) => y[1] - x[1]).slice(0, 4)); return i; };
  const o: number[] = []; for (let i = 0; i < s.idx.length; i += 3) { const [a, b, c] = [s.idx[i], s.idx[i + 1], s.idx[i + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); o.push(a, x, z, x, b, y, z, y, c, x, y, z); } s.idx = o; return s;
}
/** Parametric patch. f returns the position; `w` gives skin weights per point. Colour comes from a palette swatch (uv filled later). */
export function patch(nu: number, nv: number, f: (u: number, v: number) => T.Vector3, w: (p: T.Vector3, v: number) => [number, number][], swatch: number, gloss = 0.4, closedOut?: T.Vector3): Soup {
  const s = soup(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); s.p.push(p.x, p.y, p.z); s.n.push(0, 0, 0); s.uv.push(-1 - swatch, 0); s.w.push(w(p, j / nv)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; s.idx.push(a, b, d, a, d, c); }
  normals(s); if (closedOut) { let d = 0; for (let i = 0; i < count(s); i++) d += V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]).dot(at(s, i).sub(closedOut)); if (d < 0) { for (let i = 0; i < s.idx.length; i += 3) { const t = s.idx[i]; s.idx[i] = s.idx[i + 1]; s.idx[i + 1] = t; } s.n = s.n.map((x) => -x); } }
  return fill(s, 1, gloss);
}
export function boxS(c: T.Vector3, sx: number, sy: number, sz: number, w: [number, number][], swatch: number, gloss = 0.3, rx = 0): Soup {
  const g = new T.BoxGeometry(sx, sy, sz).rotateX(rx).translate(c.x, c.y, c.z), s = soup(); s.p = [...g.attributes.position.array]; s.n = [...g.attributes.normal.array]; s.idx = [...g.index!.array]; for (let i = 0; i < count(s); i++) { s.uv.push(-1 - swatch, 0); s.w.push(w); } return fill(s, 1, gloss);
}
/** Chunky sneaker lofted from heel to toe. Swatches: 0 sole, 1 upper, 2 accent, 3 laces, 4 lining */
export function sneaker(side: number, ankle: T.Vector3, k: number, foot: number, toe: number, sw: number[]): Soup {
  const out = soup(), L = 0.262 * k, z0 = ankle.z - 0.072 * k, cx = ankle.x + side * 0.004, ball = 0.64, wt = (p: T.Vector3): [number, number][] => { const t = sm(ball - 0.06, ball + 0.08, (p.z - z0) / L); return t <= 0 ? [[foot, 1]] : t >= 1 ? [[toe, 1]] : [[foot, 1 - t], [toe, t]]; };
  const half = (v: number) => { const e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 3.4))); return e * lerp(0.041, 0.053, sm(0.2, 0.68, v)) * k; }, bow = (v: number) => side * 0.007 * k * Math.sin(v * Math.PI), top = (v: number) => (v < 0.36 ? lerp(0.128, 0.118, v / 0.36) : lerp(0.118, 0.062, sm(0.36, 0.9, v)) - 0.02 * sm(0.88, 1, v)) * k, spring = (v: number) => 0.012 * k * sm(0.72, 1, v), SH = 0.036 * k;
  const c = V(cx, 0.05, z0 + L / 2);
  const V2 = (v: number) => 0.5 - 0.5 * Math.cos(v * Math.PI);
  append(out, patch(28, 16, (u, vv) => { const v = V2(vv), a = u * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), q = (n: number) => Math.sign(n) * Math.pow(Math.abs(n), 0.28); return V(cx + bow(v) + q(x) * (half(v) * 1.1 + 0.002), SH / 2 + (q(y) * SH) / 2 + spring(v), z0 - 0.006 + (L + 0.012) * v); }, wt, sw[0], 0.35, c));
  append(out, patch(22, 20, (u, vv) => { const v = V2(vv), a = Math.PI * u, x = -Math.cos(a), h = Math.pow(Math.sin(a), 0.62), y0 = SH * 0.8 + spring(v), taper = 1 - 0.34 * h * h * (1 - sm(0.5, 0.9, v) * 0.6); return V(cx + bow(v) + x * half(v) * 1.02 * taper + x * 0.006 * Math.sin(h * 3.1), y0 + (top(v) - SH * 0.8) * h, z0 + L * v); }, wt, sw[1], 0.75, c));
  append(out, patch(18, 6, (u, v) => { const vv = lerp(0.79, 0.995, v), a = Math.PI * u, x = -Math.cos(a), h = Math.pow(Math.sin(a), 0.62); return V(cx + bow(vv) + x * (half(vv) * 1.02 + 0.003), SH * 0.8 + spring(vv) + (top(vv) - SH * 0.8) * h + 0.0028, z0 + L * vv + 0.002); }, wt, sw[2], 0.75, c));
  for (const e of [-1, 1]) append(out, patch(6, 2, (u, v) => { const z = lerp(0.2, 0.62, u), h = lerp(0.3, 0.62, v) * lerp(1, 0.8, u) + u * 0.06; const a = Math.PI * (e < 0 ? lerp(0.05, 0.25, h) : 1 - lerp(0.05, 0.25, h)), x = -Math.cos(a), hh = Math.pow(Math.sin(a), 0.62), tp = 1 - 0.34 * hh * hh; return V(cx + bow(z) + x * half(z) * 1.02 * tp + x * 0.0095, SH * 0.8 + (top(z) - SH * 0.8) * hh, z0 + L * z); }, wt, sw[2], 0.8, c));
  for (let i = 0; i < 5; i++) { const v = 0.42 + i * 0.075; append(out, boxS(V(cx + bow(v), top(v) + 0.0035, z0 + L * v), 0.044 * k * (1 - i * 0.03), 0.007, 0.0095, wt(V(0, 0, z0 + L * v)), sw[3], 0.2, 0.33)); }
  append(out, patch(8, 4, (u, v) => { const x = (u - 0.5) * 0.048 * k; return V(cx + x, lerp(0.112, 0.155, v) * k - Math.abs(u - 0.5) * 0.012, z0 + L * lerp(0.42, 0.33, v) + 0.004); }, wt, sw[1], 0.6));
  append(out, boxS(V(cx, 0.112 * k, z0 + 0.004), 0.026 * k, 0.04 * k, 0.012, [[foot, 1]], sw[2], 0.5)); return out;
}
/** Sock / ankle sleeve */
export function sock(x: number, z: number, y0: number, y1: number, r0: number, r1: number, calf: number, foot: number, swatch: number) { return patch(16, 5, (u, v) => V(x + Math.cos(u * 6.2832) * lerp(r0, r1, v), lerp(y0, y1, v), z + Math.sin(u * 6.2832) * lerp(r0, r1, v) * 1.08), (_p, v) => [[calf, sm(0, 0.6, v)], [foot, 1 - sm(0, 0.6, v)]].filter((x) => x[1] > 0.001) as [number, number][], swatch, 0.15, V(x, (y0 + y1) / 2, z)); }
/** Standing jacket collar with an open front */
export function collar(c: T.Vector3, rx: number, rz: number, h: number, gap: number, flare: number, chest: number, neck: number, swatch: number, inner: number) {
  const s = soup(), f = (off: number) => (u: number, v: number) => { const a = Math.PI / 2 + gap + u * (Math.PI * 2 - gap * 2), k = 1 + flare * v - off, back = -Math.sin(a) * 0.5 + 0.5; return V(c.x + Math.cos(a) * rx * k, c.y + h * v * lerp(0.82, 1.1, back) + lerp(-0.012, 0.022, back), c.z + Math.sin(a) * rz * k); }, w = (_: T.Vector3, v: number): [number, number][] => [[chest, 1 - 0.35 * v], [neck, 0.35 * v]];
  append(s, patch(30, 4, f(0), w, swatch, 0.8, V(c.x, c.y + h / 2, c.z))); const inn = patch(30, 4, f(0.07), w, inner, 0.3, V(c.x, c.y + h / 2, c.z)); for (let i = 0; i < inn.idx.length; i += 3) { const t = inn.idx[i]; inn.idx[i] = inn.idx[i + 1]; inn.idx[i + 1] = t; } inn.n = inn.n.map((x) => -x); append(s, inn);
  append(s, patch(30, 1, (u, v) => f(v * 0.07)(u, 1), w, swatch, 0.8)); return s;
}
/** Baseball cap fitted over a head sphere */
export function cap(c: T.Vector3, r: number, head: number, sw: number, brim: number): Soup {
  const w = (): [number, number][] => [[head, 1]], s = patch(28, 10, (u, v) => { const a = u * 6.2832, e = (v * Math.PI) / 2; return V(c.x + Math.cos(a) * Math.cos(e) * r, c.y + Math.sin(e) * r * 0.94, c.z - 0.004 + Math.sin(a) * Math.cos(e) * r * 1.09); }, w, sw, 0.5, c);
  append(s, patch(16, 6, (u, v) => { const a = lerp(0.16, 0.84, u) * Math.PI, R = r * 1.09 * lerp(0.99, 1.62, v * (0.55 + 0.45 * Math.sin(a))); return V(c.x + Math.cos(a) * lerp(r, r * 1.02, v), c.y + 0.012 - 0.028 * v * v - 0.03 * Math.pow(Math.cos(a), 2), c.z + Math.sin(a) * R); }, w, brim, 0.5, V(c.x, c.y - 0.3, c.z)));
  append(s, patch(16, 6, (u, v) => { const a = lerp(0.16, 0.84, u) * Math.PI, R = r * 1.09 * lerp(0.99, 1.62, v * (0.55 + 0.45 * Math.sin(a))); return V(c.x + Math.cos(a) * lerp(r, r * 1.02, v), c.y + 0.008 - 0.028 * v * v - 0.03 * Math.pow(Math.cos(a), 2), c.z + Math.sin(a) * R); }, w, brim, 0.2, V(c.x, c.y + 0.3, c.z)));
  append(s, patch(8, 4, (u, v) => { const a = u * 6.2832, e = (v * Math.PI) / 2; return V(c.x + Math.cos(a) * Math.cos(e) * 0.011, c.y + r * 0.94 + Math.sin(e) * 0.007, c.z + Math.sin(a) * Math.cos(e) * 0.011); }, w, brim, 0.4, V(c.x, c.y, c.z))); return s;
}
/** Headphones resting around the neck */
export function headphones(c: T.Vector3, r: number, chest: number, neck: number, band: number, cup: number): Soup {
  const w: [number, number][] = [[chest, 0.7], [neck, 0.3]], s = patch(24, 8, (u, v) => { const a = lerp(-0.1, 1.1, u) * Math.PI, b = v * 6.2832, R = r + Math.cos(b) * 0.009; return V(c.x + Math.cos(a) * R, c.y + Math.sin(b) * 0.013 + 0.02 * Math.sin(a), c.z - Math.sin(a) * R * 0.95); }, () => w, band, 0.8, V(c.x, c.y, c.z - r * 0.4));
  for (const e of [-1, 1]) for (const [R, d, sw] of [[0.036, 0.03, cup], [0.028, 0.038, band]] as const) { const o = V(c.x + e * (r - 0.004), c.y - 0.012, c.z + 0.026); append(s, patch(20, 3, (u, v) => { const a = u * 6.2832, k = v < 0.34 ? 0 : 1, rr = v === 0 || v === 1 ? 0.001 : R; return V(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr, o.z + (k - 0.5) * d + Math.abs(Math.cos(a)) * 0); }, () => w, sw, 0.8, o)); } return s;
}
