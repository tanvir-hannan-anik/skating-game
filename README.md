# Emberline Skate

3D skateboarding in the browser: a downhill street race and a freestyle stadium.
Three.js + TypeScript + Vite, served by a Cloudflare Worker, leaderboard on Neon Postgres.

| Command | What it does |
|---|---|
| `npm run dev` | Game on http://127.0.0.1:5199 (`/dev.html?m=park&t=high` opens one mode directly) |
| `npx wrangler dev --port 8799` | API for the dev server (reads `.dev.vars`) |
| `npm test` | Track, race, park physics, balance and API validation tests |
| `npm run deploy` | Typecheck, build, deploy to Cloudflare |
| `node --env-file=.env db/migrate.mjs` | Apply `db/schema.sql` |
| `npm run assets` | Re-download and convert source art (needs ffmpeg) |

- `src/core` renderer, post-processing (volumetric light, bloom, grading), planar mirror, seasons (`weather.ts`), quality tiers, input, sound, particles
- `src/race` track, simulation (no graphics), puddle map, scenery, mode controller
- `src/park` layout (one source for visuals, collision and grind lines), physics, scenery, mode controller
- `src/skater` board, packed-character loader with anime shading and hair physics, IK-driven rig
- `src/world` trees and grass, buildings, cars
- `worker`, `db` leaderboard API and schema
- `tools/charlab` offline workshop: builds the six riders (`roster.ts`) and ray-marches the sky panoramas

## Seasons

`After the rain` (blue sky, puddles, no rain), `Autumn` (dry road, falling leaves), `Monsoon` (rain, wet road). Each is one preset in `src/core/weather.ts` that drives light, sky, foliage, ground, water and weather together.

## Rebuilding the riders

Run `npm run assets` once to fetch the source avatars, then `npm run dev` and open `/tools/charlab/`. In the console, `await run()` returns the packed riders; save that JSON and run `node tools/charlab/save.mjs file.json`. `/tools/charlab/view.html` previews them with the in-game shader.

Secrets live in `.env` (database owner) and `.dev.vars` (limited `skate_app` role). Both are git-ignored.

Art: textures from Poly Haven (CC0). Riders start from VRoid sample avatars released under CC0; their outfits, colours and shoes are made in `tools/charlab`. Everything else is generated in code.
