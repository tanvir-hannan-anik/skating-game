"""Packs scanned surfaces and sky captures (Poly Haven, CC0) for the open city.
python tools/citylab/surfaces.py <folder with tex/*.jpg and sky/*.hdr> <maps folder with character normal/specular tga> <png output for the people lab>"""
import sys, os, glob
import numpy as np
from multiprocessing import Pool
from PIL import Image
SRC, MAPS, LAB = sys.argv[1:4]; OUT = 'public/assets/city'
LAYERS = ['red_brick_03', 'brick_wall_003', 'brick_wall_10', 'concrete_wall_007', 'concrete_slab_wall', 'beige_wall_001', 'painted_metal_shutter', 'granite_tile_03', 'bitumen', 'rust_coarse_01', 'concrete_pavement', 'asphalt_01']
SKIES = {'afternoon': 'qwantani_late_afternoon', 'sunset': 'belfast_sunset', 'dusk': 'qwantani_dusk_2', 'night': 'qwantani_moonrise', 'overcast': 'kloofendal_overcast', 'mist': 'kloofendal_misty_morning', 'morning': 'kloppenheim_06', 'day': 'kloofendal_48d_partly_cloudy'}
def tex(n):
    d = Image.open(f'{SRC}/tex/{n}_diff.jpg').convert('RGB'); a = np.asarray(Image.open(f'{SRC}/tex/{n}_arm.jpg').convert('RGB').resize(d.size)); m = np.asarray(Image.open(f'{SRC}/tex/{n}_nor_gl.jpg').convert('RGB').resize(d.size))
    ao = 0.55 + 0.45 * a[..., :1] / 255.0; d = Image.fromarray((np.asarray(d) * ao).astype('uint8')); p = Image.fromarray(np.dstack([m[..., 0], m[..., 1], a[..., 1]]))
    for s in (1024, 512):
        os.makedirs(f'{OUT}/s{s}', exist_ok=True); d.resize((s, s), Image.LANCZOS).save(f'{OUT}/s{s}/{n}_c.webp', quality=82, method=5); p.resize((s, s), Image.LANCZOS).save(f'{OUT}/s{s}/{n}_n.webp', quality=88, method=5)
    return n
def hdr(p):
    f = open(p, 'rb'); 
    while f.readline().strip(): pass
    _, h, _, w = f.readline().split(); h, w = int(h), int(w); raw = np.frombuffer(f.read(), 'uint8'); out = np.empty((h, w, 4), 'uint8'); q = 0
    for y in range(h):
        q += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(raw[q])
                if n > 128: out[y, x:x + n - 128, c] = raw[q + 1]; x += n - 128; q += 2
                else: out[y, x:x + n, c] = raw[q + 1:q + 1 + n]; x += n; q += n + 1
    return out[..., :3].astype('float32') * np.ldexp(1.0, out[..., 3].astype(int) - 136)[..., None]
def sky(kv):
    k, n = kv; a = hdr(f'{SRC}/sky/{n}.hdr'); h, w, _ = a.shape; a = a[:h // 2]; lum = a.mean(2); y, x = np.unravel_index(np.argmax(lum), lum.shape); a = np.roll(a, w // 2 - x, axis=1)  # the sun always sits in the middle of the picture
    med = np.median(lum); a = a / med * 0.5; a = np.minimum(a, 12); e = np.sqrt(a / (1 + a)); Image.fromarray((e * 255).astype('uint8')).save(f'{OUT}/sky-{k}.webp', quality=84, method=5); av = a.mean((0, 1)); return k, float(90 * (1 - y / (h / 2))), [round(float(v), 2) for v in av]
def person(f):
    n = os.path.basename(f)[:-4]; Image.open(f).convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{LAB}/{n}.png', compress_level=1); return n
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with Pool(4) as p:
        a = p.map_async(tex, LAYERS); b = p.map_async(sky, SKIES.items()); c = p.map_async(person, glob.glob(MAPS + '/*.tga')); print(a.get()); [print(*x) for x in b.get()]
        try: print(len(c.get()))
        except Exception as e: print('people maps:', e)
