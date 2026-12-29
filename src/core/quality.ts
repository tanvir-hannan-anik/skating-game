/** What the player picks. Auto chooses a tier for the device and then keeps tuning it while playing. */
export type Gfx = 'auto' | 'standard' | 'high' | 'ultra';
/** `lite` is internal: Auto falls back to it on weak phones and software renderers. */
export type Tier = 'lite' | 'standard' | 'high' | 'ultra';
export interface Quality {
  tier: Tier; dpr: number; /** texels per cascade */ shadow: number; /** metres covered by cascaded shadows */ shadowDist: number; /** redraw the shadow map every n frames */ shadowEvery: number; ao: boolean; /** SMAA, otherwise the cheaper FXAA */ smaa: boolean; /** 11-bit HDR buffers: half the memory traffic, no alpha */ thin: boolean; msaa: number; dof: boolean;
  leaves: number; litter: number; trees: number; aniso: number; far: number; texScale: number; lod: number; /** metres of road drawn ahead */ view: number; /** distance at which trees become cards */ card: number;
  /** planar mirror height as a fraction of the screen. Never 0: wet roads without reflections look broken. */ mirror: number; mirrorMsaa: number; /** redraw the mirror every n frames */ mirrorEvery: number; ripples: number; grass: number; lawn: number; rain: number; shafts: number;
  /** eight-bit buffers, for devices that cannot draw into anything finer */ flat?: boolean;
  /** largest side of a rider's texture */ skin?: number; /** strength of the final sharpening; it also sharpens flicker, so low resolutions get less */ sharp?: number;
}
export const TIERS: Record<Tier, Quality> = {
  lite:     { tier: 'lite',     dpr: 1,    shadow: 1024, shadowDist: 60,  shadowEvery: 3, ao: false, smaa: false, thin: true, msaa: 0, dof: false, leaves: 130, litter: 0.3, trees: 0.55, aniso: 2,  far: 2600, texScale: 0.5, lod: 0,   view: 440, card: 70,  mirror: 0.42, mirrorMsaa: 0, mirrorEvery: 2, ripples: 128, grass: 0.35, lawn: 70,  rain: 500,  shafts: 0 },
  standard: { tier: 'standard', dpr: 1.25, shadow: 1536, shadowDist: 95,  shadowEvery: 2, ao: false, smaa: false, thin: true,  msaa: 0, dof: false, leaves: 280, litter: 0.5, trees: 0.72, aniso: 8,  far: 3800, texScale: 1,   lod: 22,  view: 560, card: 95,  mirror: 0.54, mirrorMsaa: 2, mirrorEvery: 1, ripples: 256, grass: 0.5,  lawn: 85,  rain: 900,  shafts: 10 },
  high:     { tier: 'high',     dpr: 1.5,  shadow: 2048, shadowDist: 170, shadowEvery: 1, ao: true,  smaa: true,  thin: false, msaa: 0, dof: true,  leaves: 520, litter: 1,   trees: 1,    aniso: 12, far: 5000, texScale: 1,   lod: 95,  view: 800, card: 260, mirror: 0.85, mirrorMsaa: 4, mirrorEvery: 1, ripples: 384, grass: 1.1,  lawn: 135, rain: 1700, shafts: 22 },
  ultra:    { tier: 'ultra',    dpr: 2,    shadow: 4096, shadowDist: 260, shadowEvery: 1, ao: true,  smaa: true,  thin: false, msaa: 4, dof: true,  leaves: 800, litter: 1.5, trees: 1,    aniso: 16, far: 6000, texScale: 1,   lod: 180, view: 950, card: 440, mirror: 1,    mirrorMsaa: 4, mirrorEvery: 1, ripples: 512, grass: 1.7,  lawn: 180, rain: 2600, shafts: 34 },
};
/**
 * The same levels on phones and tablets. They have sharp screens and fast multisampling but little memory, so the money goes into
 * resolution and clean edges; ambient occlusion, depth of field and 4K shadow maps would only exhaust them.
 */
const POCKET: Record<Tier, Partial<Quality>> = {
  lite:     { dpr: 1.25, msaa: 2, view: 420, skin: 1024, sharp: 0.14, lawn: 60 },
  standard: { dpr: 1.5,  msaa: 4, shadow: 1024, shadowDist: 80, view: 520, skin: 1024, sharp: 0.22, litter: 0.4 },
  high:     { dpr: 1.9,  msaa: 4, shadow: 1536, shadowDist: 120, shadowEvery: 2, ao: false, smaa: false, thin: true, dof: false, leaves: 380, litter: 0.7, trees: 0.85, aniso: 8, far: 4200, lod: 45, view: 620, card: 140, mirror: 0.62, mirrorMsaa: 2, ripples: 256, grass: 0.75, lawn: 100, rain: 1100, shafts: 12, skin: 2048, sharp: 0.22 },
  ultra:    { dpr: 2.4,  msaa: 4, shadow: 2048, shadowDist: 160, shadowEvery: 2, ao: false, smaa: false, thin: true, dof: false, leaves: 520, litter: 1, trees: 1, aniso: 8, far: 5000, lod: 75, view: 740, card: 200, mirror: 0.78, mirrorMsaa: 2, ripples: 320, grass: 1, lawn: 125, rain: 1600, shafts: 16, skin: 2048, sharp: 0.22 },
};
type GL = WebGL2RenderingContext | WebGLRenderingContext;
/** The settings a tier really gets on this device, never asking for more than the graphics chip reports it can do. */
export function preset(t: Tier, gl?: GL, touch = isTouch()): Quality {
  const q: Quality = { ...TIERS[t], ...(touch ? POCKET[t] : {}) }; if (!gl) return q;
  const size = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, samples = (gl.getParameter((gl as WebGL2RenderingContext).MAX_SAMPLES) as number) || 0;
  q.shadow = Math.min(q.shadow, size >> 1); // two cascades sit side by side in one map
  q.msaa = Math.min(q.msaa, samples); q.mirrorMsaa = Math.min(q.mirrorMsaa, samples); if (!gl.getExtension('EXT_color_buffer_float')) q.thin = false; return q;
}
export const ORDER: Tier[] = ['lite', 'standard', 'high', 'ultra'];
export const GFX: [Gfx, string, string][] = [['auto', 'Auto', 'Fits this device and adjusts while you play'], ['standard', 'Standard', 'Clean and quick'], ['high', 'High', 'Sharper mirrors, longer shadows, ambient occlusion'], ['ultra', 'Ultra', 'Everything this device can show']];
export const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const savedGfx = (): Gfx | null => { const s = localStorage.getItem('ember.gfx') as Gfx | null; return s && GFX.some(([g]) => g === s) ? s : null; };

const SHARED = /intel|uhd|iris|radeon\(tm\) graphics|vega \d+ graphics|microsoft/i, nameOf = (gl: WebGL2RenderingContext | WebGLRenderingContext) => { const ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); };
/** Graphics that share memory with the processor: start modestly and climb. */
export const integrated = (gl: WebGL2RenderingContext | WebGLRenderingContext) => { const n = nameOf(gl); return isTouch() || (SHARED.test(n) && !/arc/i.test(n)); };

/** renamed when the presets change, so devices are measured again */ export const LEARNED = 'ember.autoTier2';
/** Starting point for Auto: what earlier sessions measured on this device, otherwise a guess from its hardware. */
export function autoTier(gl?: WebGL2RenderingContext | WebGLRenderingContext): Tier {
  const learned = localStorage.getItem(LEARNED) as Tier | null; if (learned && TIERS[learned]) return learned;
  const mem = (navigator as any).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 4; let name = '';
  if (gl) name = nameOf(gl);
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return 'lite';
  if (mem <= 3 && isTouch()) return 'lite'; // two or three gigabytes of memory, whatever the chip is called
  if (isTouch()) return /adreno \(tm\) [78]\d\d|apple (a1[5-9]|m\d|gpu)|mali-g7[1-9]\d|immortalis|xclipse/i.test(name) || (mem >= 6 && cores >= 8) ? 'standard' : 'lite';
  if (SHARED.test(name) && !/arc/i.test(name)) return mem >= 4 && cores >= 4 ? 'standard' : 'lite';
  return 'high'; // discrete and Apple desktop GPUs; Auto moves on to ultra if frames stay cheap
}
