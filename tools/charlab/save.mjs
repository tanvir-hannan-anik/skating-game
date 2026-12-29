// Writes the lab's exported riders (JSON from window.run()) into public/assets/char
import fs from 'node:fs'; import { gzipSync } from 'node:zlib'; const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const o = typeof j === 'string' ? JSON.parse(j) : j;
for (const [id, c] of Object.entries(o)) { fs.writeFileSync(`public/assets/char/${id}.chr`, gzipSync(Buffer.from(c.chr, 'base64'), { level: 9 })); fs.writeFileSync(`public/assets/char/${id}.webp`, Buffer.from(c.webp, 'base64')); console.log(id, JSON.stringify(c.stats)); }
