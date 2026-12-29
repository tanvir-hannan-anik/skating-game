/** Flight of a cone knocked over by a skater: thrown forward and aside, tipping over (or somersaulting when hit fast), a few shrinking hops, then lying on its side. It never passes through upright again.
 *  A pure function of the time since the hit, so it needs no physics state and looks the same at any frame rate. */
const H = 0.24, LIE = 0.115;
export function coneFall(age: number, v: number, side: number, seed: number) {
  const t = Math.max(0, age), k = Math.min(1, Math.max(0.25, v / 20)), rnd = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1, glide = 1 - Math.exp(-t * 2.6), spin = 1 - (1 - Math.min(1, t / 0.75)) ** 2;
  const far = 0.7 + k * 4.4, aside = (Math.sign(side || rnd - 0.5) * (0.35 + 0.5 * k) + side * 0.8) * (0.8 + rnd * 0.4), rx = Math.PI * (v > 11 ? 1.5 : 0.5) * spin, ry = aside * 1.4 * glide + (rnd - 0.5) * 0.8 * glide;
  let y = 0, at = 0, dur = 0.3 + 0.24 * k, up = 0.16 + 0.42 * k; for (let i = 0; i < 4; i++) { if (t < at + dur) { const u = (t - at) / dur; y = up * 4 * u * (1 - u); break; } at += dur; dur *= 0.62; up *= 0.3; } // each hop is lower and quicker
  const centre = Math.max(LIE, Math.abs(Math.cos(rx)) * H + Math.abs(Math.sin(rx)) * LIE) + y; // height of the middle: upright on its base or lying on its flank
  // the model stands on its origin, so turn it about its middle
  return { x: aside * glide - H * Math.sin(rx) * Math.sin(ry), y: centre - H * Math.cos(rx), z: far * glide - H * Math.sin(rx) * Math.cos(ry), rx, ry };
}
