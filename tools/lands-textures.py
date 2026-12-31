"""Packs scanned surfaces (Poly Haven, CC0) for the winding roads: detail without its own average colour, so each road tints it, and a second picture with direction (red, green), roughness (blue).
Usage: python tools/lands-textures.py    downloads into .asset-cache/lands, writes public/assets/lands"""
import os, sys, urllib.request
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
# order = layer number in src/race/scan.ts; the number is how much of the scan's own colour variety stays
LAYERS = [('japanese_camphor_bark', .7), ('weathered_brown_planks', .7), ('japanese_stone_wall', .6), ('mossy_rock', .9), ('white_plaster_rough_01', .6), ('thatch_roof_angled', .6), ('brown_mud_03', .7), ('forest_leaves_03', .9), ('leafy_grass', .8), ('snow_02', .5), ('asphalt_04', .5), ('rock_wall_08', .6), ('stone_pavers', .7), ('rough_wood', .7), ('forest_ground_04', .9), ('muddy_tracks', .7)]
SRC, OUT, S = '.asset-cache/lands', 'public/assets/lands', 512
def get(n, m):
    f = f'{SRC}/{n}_{m}.jpg'
    if not os.path.exists(f):
        for name in ((m, 'diffuse') if m == 'diff' else (m,)):
            try: b = urllib.request.urlopen(urllib.request.Request(f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{n}/{n}_{name}_1k.jpg', headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60).read(); open(f, 'wb').write(b); break
            except Exception as e: err = e
        else: raise RuntimeError(f'{n} {m}: {err}')
    return Image.open(f).convert('RGB').resize((S * 2, S * 2), Image.LANCZOS)
def pack(a):
    (n, keep) = a; d = np.asarray(get(n, 'diff')).astype('f4') / 255; arm = np.asarray(get(n, 'arm')).astype('f4') / 255; nor = np.asarray(get(n, 'nor_gl'))
    d = d * (.5 + .5 * arm[..., :1]); lum = d @ np.array([.3, .59, .11], 'f4'); m = d.mean((0, 1)); k = d / m; g = (lum / lum.mean())[..., None]; k = g + (k - g) * keep; k = np.clip(.5 * k ** .9, 0, 1)      # 0.5 = leave the tint as it is
    f = lambda x: Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype('u1')).resize((S, S), Image.LANCZOS); f(k).save(f'{OUT}/{n}_c.webp', quality=84, method=6); f(np.dstack([nor[..., 0] / 255., nor[..., 1] / 255., arm[..., 1]])).save(f'{OUT}/{n}_n.webp', quality=88, method=6); return n, [round(float(v), 2) for v in m], round(float(lum.std() / lum.mean()), 2)
if __name__ == '__main__':
    os.makedirs(SRC, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(6) as p: [print(*r) for r in p.map(pack, LAYERS)]
