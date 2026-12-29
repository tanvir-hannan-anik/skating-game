# Neon Run: open-city mode

Approved in chat on 2026-12-29.

## What the player gets
- **Opening film** (skippable): golden afternoon under an elevated railway. A crew skates, sits, trains and headspins, and talks in English. Police arrive with sirens, everyone rides off, and control passes to the player.
- **One random character per run** out of seven street looks taken from `reference/new update.jpg`. No wardrobe, no picker. Riders of the other modes never appear here.
- **An endless city**: streets in a grid, free steering, towers, neon billboards, graffiti, traffic with lights, an elevated metro, plazas with ledges and ramps, a canal.
- **Time and weather never stop**: afternoon, sunset, night, rain, storm, foggy dawn, autumn morning, day, afternoon again.
- **A crash ends the run** unless revived: first revive 30 coins, second 60, the third crash is final (a rewarded ad may go there later). Declining, or the third crash, plays the arrest film and then the results.
- **Photo and share** at the end of every mode: the phone's share sheet, or download and copy on a computer.
- **Admin switch** `city` in the settings, off until the admin turns it on.

## Look
Realistic light, shadow, water, cars and city. People have natural proportions with a light painted finish, not anime. No third-party logos.

## Parts
| File | Job |
|---|---|
| `src/city/grid.ts` | Pure function from cell to streets, buildings, props, solids, graffiti slots |
| `src/city/sim.ts` | Player physics, traffic, signals, pursuit, crash and revive rules (no graphics) |
| `src/city/cycle.ts` | Time of day and weather as one continuous function of time |
| `src/city/air.ts` | Sky, sun, fog, environment light and wetness driven by the cycle |
| `src/city/kit.ts`, `town.ts` | Geometry and materials; instanced streaming around the camera |
| `src/city/people.ts` | Street models on the existing rider rig, free poses |
| `src/city/film.ts` | Opening and arrest films, voices, subtitles |
| `src/city/mode.ts` | Ties it together as a `Mode` |
| `src/ui/photo.ts` | Photo and sharing for all modes |
| `tools/citylab` | Offline: packs people, paints atlases, renders voices |

## Speed on phones
A fixed set of instanced meshes is refilled as the player moves, so draw calls stay constant however far they ride. Street lamps are computed in the shader from the grid, not as real lights. Quality follows the existing presets and governor. Target 60 fps on an 8 GB phone; real phones must still be tried.

## Leaderboard
City scores stay on the device for now (personal best only), so no database change is needed.

## Real-world map (third round)
Winding streets, five quarters (downtown, old town, market, industrial, garden), blocks cut into uneven houses with alleys, cobbled streets, street names and a map drawn from the real outlines. Traffic does not enter a crossing that is not clear; patrol cars drive the streets round a block, never through it; a falling rider stops at walls and cars; standing still for five seconds means arrest, also in an alley.
