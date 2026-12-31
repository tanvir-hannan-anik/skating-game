# Emberline Skate

3D skateboarding in the browser: a downhill street race (solo or 2 to 4 players online) and a freestyle stadium.
Three.js + TypeScript + Vite, served by a Cloudflare Worker. Rooms run on Durable Objects; scores, settings and outfits live in Neon Postgres.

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
- `src/admin` admin portal, served at `/admin`
- `src/ui` menu, wardrobe (`closet.ts`), profile (`hello.ts`), lobby, HUD
- `src/shop.ts`, `src/profile.ts` coins and purchases, name and picture (kept on the device)
- `shared` room protocol and site settings, used by both the game and the Worker
- `worker`, `db` public API, race rooms (`room.ts`), admin API (`admin.ts`), schema
- `tools/charlab` offline workshop: builds the six riders (`roster.ts`) and ray-marches the sky panoramas

## Graphics

Standard, High and Ultra are fixed presets in `src/core/quality.ts`; phones and tablets get their own version of each (more resolution and multisampling, no memory-hungry passes), capped to what the graphics chip reports. If a chosen level turns out unplayable it is eased down while it runs, and if the device takes the graphics context away the game reloads one level lower. Auto picks one from the device, then `src/core/governor.ts` turns single features down or up from measured frame times and remembers where it settled. Wet roads keep their planar mirror at every level.

Riders carry their own light and are shown in fixed on-screen colours: `src/core/display.ts` inverts exposure, tone mapping and the season's grade into a small lookup table, so a face looks the same at every level, in every weather and stadium. Levels change resolution, shadows and scenery, never the rider.

## Music

`shared/music.ts` lists the songs in `public/assets/music` with their licences (credits in `public/licences.txt`; CC BY songs must stay credited there). `src/core/music.ts` always plays the theme (`THEME`, no singing); songs from the list only play when a player picks one. Music starts when a game begins (`enter`) and stops when the player leaves it (`leave`); background music and songs each have a player switch. Water sounds are built in `src/core/water.ts`. The admin page "Music" switches music and the players' song list on or off, hides songs and uploads new ones; uploads live in the `SongBox` Durable Object (`worker/songs.ts`) and are served from `/api/song/<id>`. Songs are left out of the offline pack.

## Neon Run (open city)

`src/city`, off until the admin switches on "Neon Run, the open city" in the settings (`Settings.city`). `grid.ts` makes every block from its coordinates alone, so the city has no end and needs no storage. `sim.ts` is the ride, traffic, signals, crashes and the two revives (`REVIVES`, 30 and 60 coins; the third crash ends the run). `cycle.ts` is the clock and the weather: one looping list of keyframes, everything blended. `air.ts` turns it into sky, sun, fog and wetness and holds `CITY`/`lit()`, which computes street lamps, shop glow, lightning and police lights inside every material from the street grid instead of using real lights. `kit.ts` has the shapes and shaders, `town.ts` refills a fixed set of instanced meshes around the camera. `people.ts` has the crew and their poses, `film.ts` the opening and the arrest. A run gives the player a random member of the crew. To try it without the admin switch: `/dev.html?m=city&t=standard&h=165` (`h` is the second in the weather loop).

`tools/citylab` makes its art: `people.html` packs Microsoft Rocketbox avatars (FBX and PNG copies of the colour textures go in `.asset-cache/people`), `art.html` paints graffiti, screens and signs, voices are described below. `drive.mjs` runs a lab page without a window; `save-art.mjs` and `charlab/save.mjs` write the results.

The city aims for realism: `surface.ts` loads twelve scanned surfaces (Poly Haven) into two texture arrays, 1024 px on High and Ultra, 512 px below; `kit.ts` maps them in world space, cuts windows and shopfronts into the wall in the shader, and mirrors the sky photograph and the opposite houses in glass and car paint (`around` in `air.ts`). `skyVis` and `cBounce` stand in for sky occlusion and bounced sunlight. Eight sky photographs are cross-faded by `cycle.ts`. Below High, `setSimple` swaps the physical light model for Lambert on everything but cars and people. `src/world/autos.ts` lofts the cars and draws their glass, seams, lamps and trim into mask sheets. People have normal and gloss maps (`char/street-*_n.webp`) and play motion capture on foot (`skater/clips.ts`). `town.ts` skips street-level things behind buildings (`blocked`). Sources: `tools/citylab/surfaces.py`, `leaves.py`, `props.html` (furniture and clips), `people.html`, `art.html`.

`police.ts` is the pursuit: cars on the player's tail, cars that come from ahead or the side, and junctions closed one or two ways out of three, never all. Touching any car, or stopping with police close, ends the run. `src/ui/citymap.ts` draws the round map. `tools/citylab/bot.mts` rides many runs without graphics and reports how long they last; run it after changing traffic or police.

Voices: `lines.json` in `tools/citylab` has the script with cues such as `[laugh]`; `speak.py` speaks it with Chatterbox Turbo from synthetic reference voices (`refs.mjs`), `pick.mjs` transcribes every take, keeps the best and writes the recordings and `src/city/lines.json`.

`src/ui/photo.ts` is the photo at the end of every mode. Phones get their share sheet; computers copy or save the picture, because websites cannot post a picture to Facebook or Instagram for someone.

Streets are planned on a straight grid (`grid.ts`) and then bent (`warp.ts`). Rules and collisions with walls use the plan; whatever is seen or measured in metres uses the world: `toWorld`, `toPlan`, `pose`. Buildings, roads and street furniture are bent in the vertex shader (`lit`, with matching shadows from `depthOf`); cars and people keep their shape and are placed by `pose` (`rigid: true`). The formula exists twice, in TypeScript and in `WARP_GLSL`: change both. Nothing bends within 62 m of the meeting place, so the opening film fits. `themeOf` gives each quarter its own look, `names.ts` its street names. `CHECK=1` with `tools/citylab/bot.mts` counts cars that overlap.

## Roads

`src/race/roads.ts` lists them and `setRoad` in `track.ts` switches the route; all have the same length and drop, so scores compare. Bridge hill is built by `scenery.ts`. Sky coast (`coast.ts`), Red valley (`mesa.ts`, Monument Valley) and Riyadh highway (`riyadh.ts`, dunes then the city) are cel-shaded and share one workshop, `cel.ts`: vertex colours, no ground textures, few draw calls, light enough for weak phones. Their skies are painted by `tools/skypaint/paint.py`, their light is in `weather.ts`. To add a road: an id in `ROAD_IDS`, a heading, height and terrain in `track.ts`, looks in `ROAD_LOOKS`, a builder in `BUILD` (`mode.ts`), and `road-<id>.webp`. Online the host picks the road in the lobby. Cones tip over when hit (`tumble.ts`) and barely slow the rider.

### Winding roads and publishing
Winter pass, Blossom dusk, Old Kyoto lane, Hanok village, Lantern valley and Deep jungle share one builder, `src/race/lands.ts`, with a theme for each (plants, lots, roadside, finish, horizon) and a building kit in `halls.ts`. Their bends are lists of directions in `track.ts` (`TURNS`), and `country()` shapes the land from the distance to the nearest bit of road, so two arms of a bend meet without a seam. They load as a separate file.

They look natural rather than painted. `src/core/rich.ts` lays sixteen scanned surfaces (Poly Haven, CC0, packed by `tools/lands-textures.py`) over each road's own colours, bends the light with them and lets moss, snow or petals gather on whatever faces up; Lite and Standard read each scan once instead of twice. `flora.ts` grows the trees, grass, logs and rocks, `props.ts` holds the jungle's temples, huts and bridges. Skies come from real captures (`tools/skypaint/capture.py`), except the painted one of Blossom dusk. Repeated things are built once and stamped (`put` in `lands.ts`).

`src/race/traffic.ts` says what drives on each road (jeeps, trucks and quads in the jungle, a plough and snowmobiles in the snow, small carriers in Asia) and how big it is, so the simulation and `src/world/rides.ts` agree. Far vehicles switch to a plain model.

`settings.roads` says which roads players may ride; new ones start hidden. The admin page Maps publishes or hides a road, and its "Try it" link (`/?try=snow`) unlocks every road for a signed-in admin only. Rooms accept published roads only, and `wanted()` in `pack.ts` keeps the files of hidden roads out of the background download.

## Black screens

GLSL leaves some maths undefined (`pow` of a negative number, `normalize` of a zero vector): one graphics chip gives a harmless value, another gives NaN, and the bloom spreads a single NaN pixel over the whole screen. `src/core/safe.ts` removes such pixels at the end of every built-in material and again before the bloom, tests at start that the wanted buffers really give a picture, and watches the finished picture while playing: if it stays black, the drawing chain is rebuilt with simpler buffers without leaving the race (remembered as `ember.plain` in local storage). In shaders write `x*x`, never `pow(x,2.)`; `tests/safe.test.ts` checks this.

## Background downloads

`tools/pwa.ts` writes `pack.json` (every file with its size and hash) and `sw.js` after a build. `src/core/pack.ts` then fetches the whole game (about 21 MB, 33 MB with the open city), only while the player is in a menu and never during a run. With data saver or 2G it asks first. The Downloads section in the menu (`src/ui/downloads.ts`) shows progress for each part and can pause it; before the first run it offers to wait. Files are replaced by hash, so a deploy never leaves old art behind, and the game opens offline.

## Races

Obstacles, coins and traffic come from a seed that changes every race (`RaceSim`), so no two are alike; the roadside, houses and puddles have their own seed that lasts as long as the loaded world. Online, both seeds are derived from the room code and round, so everyone gets the same road. After the line riders park, step off the board and dance (`src/skater/dance.ts`).

## Online races

The host makes a room and shares `/?room=CODE`; opening that link joins it. `worker/room.ts` holds up to four players, relays positions and decides start and finish. Traffic is computed from the race clock, so every player sees the same cars without sending them. A dropped player reconnects to the same slot.

## Wardrobe

Three tabs: character and hair, outfit and colours, board. Six riders with four modelled outfits each (`src/skater/wardrobe.ts`), plus six animated fabrics, dyes and boards in `src/skater/wardrobe-items.ts`. Fabrics are drawn in the rider shader (`chr.ts`); capes and scarves are simulated cloth (`drape.ts`). Deck graphics are painted in code (`deckart.ts`, also the shop thumbnails) and premium boards leave a trail (`trail.ts`). A look travels online inside the outfit id, as list positions (`kai-inferno--h5b8`), so only ever append to those lists. Coins collected in races and earned in the stadium pay for the premium items; they are stored on the device and buy looks only. The admin portal can rename or hide them, add recoloured versions, and set prices and discounts without a deploy: `shared/prices.ts` holds the rules (the bigger of the item's discount and the store-wide sale applies, the starter rider stays free, and what a player already wears stays theirs). New garments come from `tools/charlab/roster.ts` (see below).

### Hats, board trails and pictures
`src/skater/hats.ts` models the headwear on the head bone; `tuck` in `chr.ts` presses the hair under it. A look stores the hat as `c` and a backwards peak as `r`. `trail.ts` draws what premium boards leave behind: a strip on the road plus puffs that move on the graphics chip. Outfits and hats are chosen by picture: after changing a model, open `/tools/shoplab/index.html` on the dev server, export the pictures and run `python tools/shoplab/save.py`.

## Stadiums

Metal rails stop riders who roll into them from the side (`ParkWorld.bar`); they are kept out of the ground mesh so that wheels never land on one by accident.

`src/park/sites.ts` lists them, `layout.ts` builds each one's ramps, collision and grind lines, `scenery.ts` its surroundings. In the air riders square up to the landing by themselves; a rough landing or a knock is a stumble (`save`), and only an upside-down board, a huge drop or a full-speed wall is a fall.

## Leaderboard

Every finished race and stadium run, solo or online, is posted by itself (`src/board.ts`). Players without a name get a numbered one that stays on the device. A run that cannot be sent is kept in local storage and goes up later.

## Leaderboard pictures

Optional. The browser crops a photo to 96 px and re-encodes it, `shared/avatar.ts` checks it on both sides, and it is stored with the score (`scores.avatar`). Admins can remove pictures under Leaderboard. Run `db/migrate.mjs` before deploying a Worker that uses a new column.

## Analytics

The first page of the admin portal. An open game posts a small note to `/api/pulse` every 30 seconds and whenever a run starts or ends (`src/stats.ts`); a run that ended is sent again until the server has it. `shared/stats.ts` checks the note and turns the browser's description into names. `worker/records.ts` stores visits and runs and does all the sums; it lives in one SQLite Durable Object (`StatBox`), not in Neon. No IP address is stored, only the country, region and city Cloudflare works out from it. Records are deleted after a year. Days and hours are counted in Bangladesh time. A player silent for 75 seconds counts as gone.

The tests run it on Node's own SQLite, hence the flag in `npm test`.

## Admin portal

`/admin` signs in with an email and password. Passwords are stored as bcrypt hashes of a peppered value. To create the account or reset its password, run

    node --env-file=.env db/admin-link.mjs you@example.com https://your-site.workers.dev

(add `--open` to open it in your browser on Windows) and open the printed one-time link within three days to choose a password.

## Deploying to another Cloudflare account

`npx wrangler login`, then `npm run build` and `npx wrangler deploy --secrets-file .dev.vars`. The site appears at `emberline.<account subdomain>.workers.dev`. `.dev.vars` needs `DATABASE_URL`, `PANEL_DATABASE_URL` and `ADMIN_PEPPER`.

## Short address

`pages/` is a small Cloudflare Pages project (emberline-skate.pages.dev) that hands every request to the `emberline` Worker in the same account. Deploying the Worker updates both addresses; redeploy `pages/` only if the forwarder changes: `cd pages && npx wrangler pages deploy --branch main`.

## Seasons

`After the rain` (blue sky, puddles, no rain), `Autumn` (dry road, falling leaves), `Monsoon` (rain, wet road). Each is one preset in `src/core/weather.ts` that drives light, shadow softness, bloom, sky, foliage, ground, water and weather together. Airborne water is lit from its own thickness (`src/core/splash.ts`), so it takes on the colour of each season's sky.

## Rebuilding the riders

Run `npm run assets` once to fetch the source avatars, then `npm run dev` and open `/tools/charlab/`. In the console, `await run()` returns the packed riders; save that JSON and run `node tools/charlab/save.mjs file.json` (models are stored gzipped). `/tools/charlab/view.html` previews them with the in-game shader.

Secrets live in `.env` (database owner) and `.dev.vars` (limited `skate_app` and `skate_admin` roles). Both are git-ignored.

Art: city people start from Microsoft Rocketbox (MIT, see `public/licences.txt`), voices are made with Chatterbox Turbo (MIT) and Kokoro (Apache-2.0). Textures from Poly Haven (CC0). Riders start from VRoid sample avatars released under CC0; their outfits, colours and shoes are made in `tools/charlab`. Everything else is generated in code.
