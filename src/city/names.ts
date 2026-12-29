import { P, onRoad, seedOf } from './grid';
/** Street names, the same every time a street is visited. */
const AV = ['Ember', 'Harlow', 'Mercer', 'Union', 'Cedar', 'Foundry', 'Bishop', 'Lantern', 'Quarry', 'Vesper', 'Dockside', 'Orchard', 'Pearl', 'Castle', 'Juniper', 'Marlowe', 'Tanner', 'Beacon', 'Rosewood', 'Signal', 'Garnet', 'Fulton', 'Willow', 'Copper'], ST = ['Canal', 'Mill', 'Hudson', 'Baker', 'Spring', 'Station', 'Market', 'Chapel', 'Prince', 'Bridge', 'Elm', 'Crown', 'Ferry', 'Grove', 'King', 'Laurel', 'Mason', 'North', 'Oak', 'Porter', 'Queen', 'River', 'Slate', 'Tower'];
const pick = (l: string[], n: number, salt: number) => l[(((n * 7 + salt) % l.length) + l.length) % l.length];
export const streetName = (axis: 'x' | 'z', line: number) => (axis === 'z' ? (line === 0 ? 'Ember Ave' : `${pick(AV, line, 0)} ${seedOf(line, 1) % 3 ? 'Ave' : 'Blvd'}`) : `${pick(ST, line, 3)} ${seedOf(line, 2) % 4 ? 'St' : 'Ln'}`);
/** Where somebody is, the way a local would say it. */
export function whereIs(x: number, z: number, yaw: number) { const i = Math.round(x / P), j = Math.round(z / P), dx = Math.abs(x - i * P), dz = Math.abs(z - j * P), north = dx < 9 && dz < 9 ? Math.abs(Math.cos(yaw)) > 0.7 : dx < dz, name = north ? streetName('z', i) : streetName('x', j); return onRoad(x, z) || Math.min(dx, dz) < 11.5 ? name : `Alley off ${name}`; }
