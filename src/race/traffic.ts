import type { RoadId } from '../../shared/settings';
import type { CarKind } from './sim';
/** What drives where. The simulation only knows twelve cars of seven kinds; each road says what those kinds look like there, and how big they are. */
export type RideKind = 'jeep' | 'safari' | 'hardtop' | 'canvas' | 'crates' | 'quad' | 'expedition' | /* Bangladesh */ 'cng' | 'tomtom' | 'chander' | 'scooty' | 'microbus' | 'truck' | 'tourbus';
type Dims = [halfLength: number, halfWidth: number, height: number];
export const RIDE_DIMS: Record<RideKind, Dims> = { jeep: [1.95, 0.88, 1.8], safari: [2.35, 0.95, 2.25], hardtop: [2.3, 0.95, 1.95], canvas: [2.7, 1.05, 2.5], crates: [2.55, 0.98, 1.9], quad: [1.02, 0.6, 1.5], expedition: [3.4, 1.15, 3], cng: [1.3, 0.66, 1.75], tomtom: [1.42, 0.64, 1.85], chander: [2.3, 0.95, 2.35], scooty: [0.95, 0.36, 1.65], microbus: [2.35, 0.92, 2.1], truck: [3.1, 1.08, 2.8], tourbus: [4.7, 1.24, 4] };
type Map7 = Partial<Record<CarKind, RideKind>>;
export const RIDES: Partial<Record<RoadId, Map7>> = {
  jungle: { sedan: 'jeep', hatch: 'quad', suv: 'hardtop', taxi: 'safari', van: 'canvas', pickup: 'crates', bus: 'expedition' },
  marine: { sedan: 'tomtom', hatch: 'scooty', suv: 'chander', taxi: 'cng', van: 'microbus', pickup: 'truck', bus: 'tourbus' },
};
export const rideOf = (road: RoadId, k: CarKind): RideKind | undefined => RIDES[road]?.[k];
