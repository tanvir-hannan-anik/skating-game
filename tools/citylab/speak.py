"""Speaks lines.json with Chatterbox Turbo (Resemble AI, MIT) from synthetic reference voices, so nobody's real voice is copied.
python speak.py <folder with the onnx files> <folder with <voice>.wav references> <lines.json> <out folder> [takes] [only,ids]
Parts of the model are loaded one after another to fit in a few hundred megabytes of memory."""
import gc, json, os, sys, time
import numpy as np, onnxruntime as ort, soundfile as sf
from tokenizers import Tokenizer
M, REF, LINES, OUT = sys.argv[1:5]; TAKES = int(sys.argv[5]) if len(sys.argv) > 5 else 3; ONLY = set(sys.argv[6].split(',')) if len(sys.argv) > 6 else None; os.makedirs(OUT, exist_ok=True)
lines = [l for l in json.load(open(LINES, encoding='utf8')) if not ONLY or l[0] in ONLY]; so = ort.SessionOptions(); so.intra_op_num_threads = 3; so.enable_mem_pattern = False
load = lambda n: ort.InferenceSession(f'{M}/{n}_q4.onnx', so, providers=['CPUExecutionProvider']); t0 = time.time(); log = lambda *a: print(f'{time.time() - t0:.0f}s', *a, flush=True)
enc = load('speech_encoder'); voice = {}
for v in sorted({l[1] for l in lines}): a, _ = sf.read(f'{REF}/{v}.wav', dtype='float32'); voice[v] = enc.run(None, {'audio_values': a[None, :]}); log('voice', v)
del enc; gc.collect(); tok = Tokenizer.from_file(f'{M}/tokenizer.json'); tok = tok.compile() if hasattr(tok, 'compile') else tok; emb, lm = load('embed_tokens'), load('language_model'); START, STOP, HUSH = 6561, 6562, 4299; past0 = [(i.name, i.type) for i in lm.get_inputs() if 'past_key_values' in i.name]; rnd = np.random.default_rng(11); jobs = []
HOT = {'cass2': .95, 'up1': .95, 'cop1': .9, 'cop4': .9, 'jo2': .9}
for id, v, text in lines:
    for k in range(TAKES):
        temp = HOT.get(id, .8); ids = np.array([tok.encode(text).ids], dtype=np.int64); e = np.concatenate([voice[v][0], emb.run(None, {'input_ids': ids})[0]], 1); n = e.shape[1]; past = {a: np.zeros([1, 16, 0, 64], np.float16 if 'float16' in t else np.float32) for a, t in past0}; mask = np.ones((1, n), np.int64); pos = np.arange(n, dtype=np.int64)[None]; got = []
        for i in range(420):
            o = lm.run(None, dict(inputs_embeds=e, attention_mask=mask, position_ids=pos, **past)); z = o[0][0, -1].astype(np.float64)
            for g in set(got[-200:]): z[g] = z[g] / 1.2 if z[g] > 0 else z[g] * 1.2
            z /= temp; top = np.argsort(z)[::-1][:1000]; p = np.exp(z[top] - z[top[0]]); p /= p.sum(); c = np.cumsum(p); keep = max(1, int(np.searchsorted(c, .95)) + 1); p = p[:keep] / p[:keep].sum(); t = int(top[rnd.choice(keep, p=p)])
            if t == STOP: break
            got.append(t); e = emb.run(None, {'input_ids': np.array([[t]], np.int64)})[0]; mask = np.ones((1, mask.shape[1] + 1), np.int64); pos = pos[:, -1:] + 1; past = {a: o[j + 1] for j, (a, _) in enumerate(past0)}
        jobs.append((id, v, k, [g for g in got if g < 6561])); log(id, k, len(got))
del emb, lm; gc.collect(); dec = load('conditional_decoder')
for id, v, k, g in jobs:
    _, prompt, se, sfe = voice[v]; w = dec.run(None, dict(speech_tokens=np.concatenate([prompt, np.array([g + [HUSH] * 3], np.int64)], 1), speaker_embeddings=se, speaker_features=sfe))[0].squeeze(); sf.write(f'{OUT}/{id}_{k}.wav', w, 24000)
log('done', len(jobs))
