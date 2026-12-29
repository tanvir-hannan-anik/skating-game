/** The stadiums. Data only: the shape of each park lives in layout.ts, its surroundings in scenery.ts. */
export type SiteId = 'golden' | 'neon' | 'harbor';
export interface Site {
  id: SiteId; name: string; line: string; /** x, z, yaw */ spawn: [number, number, number]; /** where the other skaters roam */ roam: [number, number][];
  /** sign over the gate, and the words painted on the floor */ sign: string; mark: [string, string]; /** x, z, turn */ markAt: [number, number, number];
  /** perimeter fence runs: x0, z0, x1, z1, height of the ground under it */ fence: [number, number, number, number, number][];
  /** concrete tint multiplier, painted accents */ stone: number; night?: boolean;
}
const edge = (h: { n: number; s: number; w: number; e: number }): Site['fence'] => [[-46.2, -30.2, 46.2, -30.2, h.n], [-46.2, -30, -46.2, 30, h.w], [46.2, -30, 46.2, 30, h.e], [-46.2, 30.2, -14, 30.2, h.s], [0, 30.2, 46.2, 30.2, h.s]];
export const SITES: Site[] = [
  { id: 'golden', name: 'Golden Hour', line: 'Half pipe, bowl and a long roll-in', spawn: [30.4, -15.5, Math.PI], roam: [[-4, -4], [-22, -16], [-35, -2], [4, 6], [16, -8], [9, -20], [22, 17.5], [-4, 14], [-30, 21], [14, 2], [-12, -12], [-20, 5]], sign: 'EMBERLINE SKATE STADIUM', mark: ['EMBER', 'LINE'], markAt: [16.5, -0.5, 0.2], stone: 0xffffff,
    fence: [[-46.2, -30.2, 8, -30.2, 2.4], [8, -30.2, 46.2, -30.2, 3.4], [-46.2, -30, -46.2, -14, 0], [-46.2, -14, -46.2, 10, 3], [-46.2, 10, -46.2, 30, 0], [46.2, -30, 46.2, -12, 3.4], [46.2, -5, 46.2, 20, 1.6], [-46.2, 30.2, -14, 30.2, 0], [0, 30.2, 8, 30.2, 0], [8, 30.2, 46.2, 30.2, 0.5]] },
  { id: 'neon', name: 'Neon Bowls', line: 'Night session: twin bowls, a spine and big walls', spawn: [0, 21, 0], roam: [[-20, 0], [20, 0], [0, 16], [0, -18], [-34, 18], [34, 18], [-30, -18], [30, -18], [12, 20], [-12, 20]], sign: 'NEON BOWLS', mark: ['NEON', 'NIGHT'], markAt: [0, 21, 0], stone: 0xc9cfe8, night: true, fence: edge({ n: 2.8, s: 0, w: 2.2, e: 2.2 }) },
  { id: 'harbor', name: 'Harbor Plaza', line: 'Street lines: stairs, ledges and long rails', spawn: [-39, -4, Math.PI / 2], roam: [[-20, -4], [-8, 8], [6, -8], [20, 4], [32, -14], [12, 18], [-14, 18], [0, 0], [26, 18], [-20, -20]], sign: 'HARBOR PLAZA', mark: ['HARBOR', 'PLAZA'], markAt: [22, -3, -0.2], stone: 0xf4e4d2, fence: edge({ n: 0, s: 0, w: 1.6, e: 2.4 }) },
];
export const siteOf = (id: unknown): Site => SITES.find((s) => s.id === id) ?? SITES[0];
