import * as T from 'three';
import type { Quality } from './quality';
/**
 * Keeping the picture alive on every graphics chip. GLSL leaves some maths undefined (a power of a negative number, a normal of zero length): one chip gives a
 * harmless value, another gives NaN, and a single NaN pixel is spread over the whole screen by the bloom, which then turns black.
 */
/** `v` with NaN and infinity taken out. Tests the bits, because compilers may drop isnan(). */
const one = (v: string, c: string) => `((floatBitsToUint(${v}.${c})&0x7f800000u)==0x7f800000u?0.:min(${v}.${c},2000.))`;
export const scrub = (v: string) => `${v}.rgb=vec3(${['r', 'g', 'b'].map((c) => one(v, c)).join()});`;
// Every built-in material ends with this chunk; points and custom shaders are caught again before the bloom.
T.ShaderChunk.premultiplied_alpha_fragment += `\n{ highp vec4 kOut=gl_FragColor; ${scrub('kOut')} gl_FragColor.rgb=kOut.rgb; }\n`;

/** How far the picture has been simplified because this device showed black: 0 not at all, 1 plain buffers, 2 eight-bit buffers. */
const KEY = 'ember.plain'; let level = 0;
export const plain = () => { try { return Math.min(2, Number(localStorage.getItem(KEY)) || 0); } catch { return level; } };
export const plainer = () => { level = plain() + 1; try { localStorage.setItem(KEY, String(level)); } catch { /* private window */ } };
type Need = Pick<Quality, 'thin' | 'msaa' | 'mirrorMsaa' | 'shafts' | 'flat'>;
/** From the wanted buffers to ones that work: `ok` draws a test picture with them. Drops the rarest feature first. */
export function fitBuffers<Q extends Need>(q: Q, from: number, ok: (q: Q) => boolean): Q {
  const steps: Partial<Need>[] = [{}, { shafts: 0 }, { thin: false }, { msaa: 0, mirrorMsaa: 0 }, { flat: true }], o = { ...q };
  for (let i = 0; i < steps.length; i++) { Object.assign(o, steps[i]); if (i >= (from >= 2 ? 4 : from ? 3 : 0) && ok(o)) break; }
  return o;
}
export const bufferType = (q: { flat?: boolean }) => (q.flat ? T.UnsignedByteType : T.HalfFloatType);
const seen = new Map<string, boolean>();
/** Draws a known colour into the same kind of buffer the game uses, resolves it, reads it back. Some phone drivers accept a format and then deliver black. */
export function works(r: T.WebGLRenderer, q: Need): boolean {
  const key = [q.thin, q.msaa, q.shafts > 0, q.flat].join(), was = seen.get(key); if (was !== undefined) return was;
  const n = 16, a = new T.WebGLRenderTarget(n, n, { samples: q.msaa, type: bufferType(q), ...(q.thin && !q.flat ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : {}), ...(q.shafts > 0 ? { depthTexture: new T.DepthTexture(n, n) } : {}) }), b = new T.WebGLRenderTarget(n, n, { depthBuffer: false }), px = new Uint8Array(4);
  const quad = (frag: string, tex: T.Texture | null) => { const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthFunc: T.AlwaysDepth, toneMapped: false, uniforms: { t: { value: tex } }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `uniform sampler2D t; void main(){ gl_FragColor=vec4(${frag},1.); }` })); m.frustumCulled = false; return m; };
  const x = quad('.75,.5,.25', null), y = quad('texture2D(t,vec2(.5)).rgb', a.texture), cam = new T.Camera(), old = r.getRenderTarget(); let ok = false;
  try { r.setRenderTarget(a); r.clear(); r.render(x, cam); r.setRenderTarget(b); r.clear(); r.render(y, cam); r.readRenderTargetPixels(b, 8, 8, 1, 1, px); ok = Math.abs(px[0] - 191) < 12 && Math.abs(px[1] - 128) < 12 && Math.abs(px[2] - 64) < 12; } catch { /* not supported */ }
  r.setRenderTarget(old); a.depthTexture?.dispose(); a.dispose(); b.dispose(); for (const m of [x, y]) { m.geometry.dispose(); m.material.dispose(); } seen.set(key, ok); return ok;
}
/** Looks at the finished picture now and then, without making the processor wait for the graphics chip. */
export class Watch {
  private buf: WebGLBuffer | null = null; private sync: WebGLSync | null = null; private h = 0; private next = 0; private dark = 0;
  constructor(private gl: WebGL2RenderingContext) {}
  reset() { this.dark = 0; this.next = 0; }
  /** Call right after drawing. True when a whole column of the screen, sky to ground, was black several times running. */
  black(now: number): boolean {
    const gl = this.gl;
    if (this.sync) {
      const s = gl.clientWaitSync(this.sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return false; gl.deleteSync(this.sync); this.sync = null; if (s === gl.WAIT_FAILED) return false;
      const d = new Uint8Array(this.h * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 2 || d[i + 1] > 2 || d[i + 2] > 2) lit++;
      this.dark = lit < this.h * 0.02 ? this.dark + 1 : 0; this.next = now + (this.dark ? 250 : 2000); if (this.dark >= 3) { this.dark = 0; return true; } return false;
    }
    if (now < this.next) return false; this.buf ??= gl.createBuffer(); this.h = gl.drawingBufferHeight;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, this.h * 4, gl.STREAM_READ); gl.readPixels(gl.drawingBufferWidth >> 1, 0, 1, this.h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return false;
  }
}
