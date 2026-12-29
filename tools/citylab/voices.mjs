// Renders the film's lines with Kokoro (Apache-2.0). Run from a folder that has kokoro-js and ffmpeg-static installed:
//   node voices.mjs <lines.json> <output folder>
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.cwd(), 'x.js')), { KokoroTTS } = await import(pathToFileURL(req.resolve('kokoro-js')).href), ff = req('ffmpeg-static'), [, , list, out] = process.argv; fs.mkdirSync(out, { recursive: true });
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' }), len = {};
for (const [id, voice, speed, text] of JSON.parse(fs.readFileSync(list, 'utf8'))) {
  const a = await tts.generate(text, { voice, speed }), wav = path.join(out, `${id}.wav`); await a.save(wav); const trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5';
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', wav, '-af', trim, '-ar', '24000', '-ac', '1', '-b:a', '56k', path.join(out, `${id}.mp3`)]); fs.unlinkSync(wav); len[id] = +(fs.statSync(path.join(out, `${id}.mp3`)).size / 7000).toFixed(2); console.log(id, len[id]);
}
console.log(JSON.stringify(len));
