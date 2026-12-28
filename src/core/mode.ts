import type * as T from 'three';
import type { Grade } from './post';
import type { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import type { Input } from './input';
export interface Mode {
  scene: T.Scene; camera: T.PerspectiveCamera; grade: Grade; sun: T.Vector3;
  light: SunLight; /** point to keep sharp while the scene is a backdrop, null in play */ focus?: T.Vector3 | null; shafts: number; glow: [number, number, number];
  /** runs right before the frame is drawn (planar mirror) */ pre?(r: T.WebGLRenderer, dt: number): void;
  update(dt: number, input: Input): void; dispose(): void;
  /** post-processing drivers, 0..1 */ blur: number; hurt: number;
}
