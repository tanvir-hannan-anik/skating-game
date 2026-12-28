export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Quality {
  tier: Tier; dpr: number; shadow: number; shadowDist: number; ao: boolean; rays: boolean; smaa: boolean; bloom: boolean;
  msaa: number; leaves: number; litter: number; trees: number; aniso: number; far: number; texScale: number; lod: number; /** metres of road drawn ahead */ view: number; /** distance at which trees become cards */ card: number; /** planar mirror height in px, 0 = sky-only reflections */ mirror: number; grass: number; rain: number; shafts: boolean;
}
export const TIERS: Record<Tier, Quality> = {
  low:    { tier: 'low',    dpr: 1.0,  shadow: 1024, shadowDist: 38, ao: false, rays: false, smaa: false, bloom: true, msaa: 0, leaves: 130, litter: 0.3,  trees: 0.55, aniso: 2,  far: 2600, texScale: 0.5, lod: 0, view: 480, card: 70, mirror: 0, grass: 0.35, rain: 500, shafts: false },
  medium: { tier: 'medium', dpr: 1.25, shadow: 1536, shadowDist: 52, ao: false, rays: false, smaa: true,  bloom: true, msaa: 0, leaves: 260, litter: 0.45, trees: 0.7,  aniso: 4,  far: 3600, texScale: 0.5, lod: 18, view: 520, card: 80, mirror: 300, grass: 0.45, rain: 900, shafts: true },
  high:   { tier: 'high',   dpr: 1.5,  shadow: 2048, shadowDist: 72, ao: true,  rays: true,  smaa: true,  bloom: true, msaa: 0, leaves: 480, litter: 1,    trees: 1,    aniso: 8,  far: 5000, texScale: 1,   lod: 95, view: 780, card: 260, mirror: 500, grass: 1, rain: 1700, shafts: true },
  ultra:  { tier: 'ultra',  dpr: 2,    shadow: 4096, shadowDist: 95, ao: true,  rays: true,  smaa: true,  bloom: true, msaa: 4, leaves: 700, litter: 1.4,  trees: 1,    aniso: 16, far: 6000, texScale: 1,   lod: 170, view: 900, card: 420, mirror: 760, grass: 1.3, rain: 2400, shafts: true },
};
export const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function detectTier(gl?: WebGL2RenderingContext | WebGLRenderingContext): Tier {
  const saved = localStorage.getItem('ember.tier') as Tier | null;
  if (saved && TIERS[saved]) return saved;
  const mem = (navigator as any).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 4;
  if (isTouch()) return mem >= 6 && cores >= 8 ? 'medium' : 'low';
  let name = '';
  if (gl) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return 'low';
  if (/intel|uhd|iris|radeon\(tm\) graphics|vega \d+ graphics/i.test(name) && !/arc/i.test(name)) return 'medium';
  return 'high';
}
