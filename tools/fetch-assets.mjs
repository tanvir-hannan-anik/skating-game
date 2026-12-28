// Downloads the open-licence source assets and converts them to web-sized files in public/assets.
//   Textures: Poly Haven (CC0).  Rider source models: VRoid sample avatars (CC0), used by tools/charlab.
// Usage: FFMPEG=/path/to/ffmpeg CACHE=/path/to/cache node tools/fetch-assets.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
const run = promisify(execFile);
const FF = process.env.FFMPEG || 'ffmpeg';
const CACHE = process.env.CACHE || '.asset-cache';
const OUT = 'public/assets';
const TEX = ['asphalt_02', 'concrete_floor_worn_001', 'concrete_wall_006', 'bark_brown_02', 'forest_leaves_02', 'rock_face', 'brick_4', 'brown_planks_03', 'concrete_pavers_02', 'leafy_grass'];
const VRM = ['HairSample_Male', 'Sakurada_Fumiriya', 'Sendagaya_Shino', 'Sendagaya_Shibu', 'Victoria_Rubin', 'Vita'];

async function get(url, file) {
  try { if ((await fs.stat(file)).size > 0) return file; } catch {}
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90000), headers: { 'user-agent': 'asset-fetch/1.0' } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, Buffer.from(await r.arrayBuffer()));
      return file;
    } catch (e) { if (i === 2) throw e; }
  }
}
const conv = (src, vf, out, q = 82) => run(FF, ['-loglevel', 'error', '-y', '-i', src, '-vf', vf, '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), out]);
const jobs = [];
for (const t of TEX) for (const [m, q] of [['diff', 80], ['nor_gl', 86], ['arm', 78]]) jobs.push(async () => {
  const f = await get(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${t}/${t}_${t === 'forest_leaves_02' && m === 'diff' ? 'diffuse' : m}_1k.jpg`, `${CACHE}/${t}_${m}.jpg`);
  await conv(f, 'scale=1024:1024', `${OUT}/tex/${t}_${m}.webp`, q);
});
for (const v of VRM) jobs.push(() => get(`https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/${v}.vrm`, `tools/charlab/vrm/${v}.vrm`));
await fs.mkdir(`${OUT}/tex`, { recursive: true });
let i = 0, bad = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { bad++; console.error('FAIL', String(e.message).slice(0, 300)); } } }));
console.log(`done ${jobs.length - bad}/${jobs.length}`);
process.exit(bad ? 1 : 0);
