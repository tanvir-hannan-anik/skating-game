import type { RoadId } from '../../shared/settings';
import type { CarKind } from './sim';
/** What drives where. The simulation only knows twelve cars of seven kinds; each road says what those kinds look like there, and how big they are. */
export type RideKind = 'jeep' | 'safari' | 'hardtop' | 'canvas' | 'crates' | 'quad' | 'expedition' | 'skirack' | 'treecar' | 'plough' | 'sledge' | 'keitruck' | 'keivan' | 'trike';
type Dims = [halfLength: number, halfWidth: number, height: number];
export const RIDE_DIMS: Record<RideKind, Dims> = { jeep: [1.95, 0.88, 1.8], safari: [2.35, 0.95, 2.25], hardtop: [2.3, 0.95, 1.95], canvas: [2.7, 1.05, 2.5], crates: [2.55, 0.98, 1.9], quad: [1.02, 0.6, 1.5], expedition: [3.4, 1.15, 3], skirack: [2.3, 0.95, 2], treecar: [2.55, 0.98, 2.1], plough: [3.5, 1.35, 2.9], sledge: [1.45, 0.58, 1.5], keitruck: [1.7, 0.74, 1.8], keivan: [1.7, 0.74, 1.9], trike: [1.4, 0.66, 1.75] };
type Map7 = Partial<Record<CarKind, RideKind>>;
const ASIA: Map7 = { hatch: 'keitruck', van: 'keivan' };
export const RIDES: Partial<Record<RoadId, Map7>> = {
  jungle: { sedan: 'jeep', hatch: 'quad', suv: 'hardtop', taxi: 'safari', van: 'canvas', pickup: 'crates', bus: 'expedition' },
  snow: { sedan: 'hardtop', hatch: 'sledge', suv: 'skirack', taxi: 'jeep', pickup: 'treecar', bus: 'plough' },
  blossom: ASIA, japan: ASIA, korea: { hatch: 'keitruck' }, china: { hatch: 'trike', van: 'keivan', pickup: 'trike' },
};
export const rideOf = (road: RoadId, k: CarKind): RideKind | undefined => RIDES[road]?.[k];
