import { expect, it } from 'vitest';
import { shown, unshown } from '../src/core/display';
import { COAST, PARK, RACE, atNight } from '../src/core/weather';
const looks = [...Object.values(RACE), ...Object.values(COAST), ...Object.values(PARK), atNight(PARK.clear)];
// skin, lips, eye white, brown and dark eyes, hair, denim
it.each([[0.86, 0.72, 0.6], [0.7, 0.33, 0.25], [0.82, 0.8, 0.78], [0.35, 0.16, 0.05], [0.03, 0.02, 0.03], [0.1, 0.1, 0.16], [0.2, 0.3, 0.5]])('colour %f %f %f looks the same in every season and stadium', (...c) => { for (const l of looks) { const y = shown(unshown(c as [number, number, number], l.grade), l.grade); y.forEach((v, i) => expect(Math.abs(Math.sqrt(v) - Math.sqrt(c[i]))).toBeLessThan(0.02)); } });
