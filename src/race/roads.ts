import type { RoadId } from '../../shared/settings';
export const ROADS: { id: RoadId; name: string; line: string }[] = [
  { id: 'coast', name: 'Sky coast', line: 'Sea on one side, mirror puddles, a shrine gate' },
  { id: 'mesa', name: 'Red valley', line: 'Utah, USA: giant red buttes and open desert' },
  { id: 'riyadh', name: 'Riyadh highway', line: 'Saudi Arabia: dunes, palms and the city towers' },
  { id: 'hill', name: 'Bridge hill', line: 'City, forest, small town and the steel bridge' },
  { id: 'snow', name: 'Winter pass', line: 'Snowy pines, lit Christmas trees, warm cabins' },
  { id: 'blossom', name: 'Blossom dusk', line: 'Pink trees and a pink sky in every puddle' },
  { id: 'japan', name: 'Old Kyoto lane', line: 'Japan: red gates, wooden houses, Mount Fuji' },
  { id: 'korea', name: 'Hanok village', line: 'Korea: curved tile roofs, lotus lanterns, ginkgo' },
  { id: 'china', name: 'Lantern valley', line: 'China: golden roofs, bamboo, stone peaks, the Wall' },
  { id: 'jungle', name: 'Deep jungle', line: 'Giant trees, tall grass and a lost temple' },
];
export const isRoad = (x: unknown): x is RoadId => ROADS.some((r) => r.id === x);
