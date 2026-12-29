import type { RoadId } from '../../shared/settings';
export const ROADS: { id: RoadId; name: string; line: string }[] = [
  { id: 'coast', name: 'Sky coast', line: 'Sea on one side, mirror puddles, a shrine gate' },
  { id: 'mesa', name: 'Red valley', line: 'Utah, USA: giant red buttes and open desert' },
  { id: 'riyadh', name: 'Riyadh highway', line: 'Saudi Arabia: dunes, palms and the city towers' },
  { id: 'hill', name: 'Bridge hill', line: 'City, forest, small town and the steel bridge' },
];
export const isRoad = (x: unknown): x is RoadId => ROADS.some((r) => r.id === x);
