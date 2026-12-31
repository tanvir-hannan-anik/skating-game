"""Turns real sky captures (Poly Haven "puresky" HDRIs, CC0) into the panoramas of the winding roads: upper hemisphere, sun in the middle.
Usage: python tools/skypaint/capture.py [name ...]    downloads tone-mapped 4k pictures into .asset-cache/sky, writes public/assets/sky"""
import sys, os, urllib.request, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter
# road-weather: capture, exposure, saturation, tint at the horizon (colour, strength)
S = {
 'lands-day': ('kloofendal_48d_partly_cloudy_puresky', 1.16, .96, ('#dbe6d8', .55)), 'snow-clear': ('table_mountain_1_puresky', 1.04, .92, ('#e6eef7', .4)),
 'korea-clear': ('autumn_field_puresky', 1.06, 1.0, ('#e6ecee', .35)), 'china-mist': ('sunflowers_puresky', 1.2, .85, ('#eef0e6', .9)), 'lands-dusk': ('belfast_sunset_puresky', 1.1, 1.3, ('#ffb27a', .35)), 'snow-dusk': ('qwantani_dusk_2_puresky', 1.06, 1.35, ('#d8a8b8', .35)), 'lands-rain': ('kloofendal_overcast_puresky', .95, .8, ('#b9c4cc', .5)),
}
SRC, W, H = '.asset-cache/sky', 3072, 768; hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
def get(n):
    f = f'{SRC}/{n}.jpg'
    if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/{n}.jpg', headers={'User-Agent': 'asset-fetch/1.0'}), timeout=90).read())
    im = Image.open(f).convert('RGB'); return im.resize((4096, 2048), Image.LANCZOS)
def make(k):
    n, ex, sat, (hz, hk) = S[k]; a = np.asarray(get(n)).astype('f4')[:1024] / 255; blur = np.asarray(Image.fromarray((a * 255).astype('u1')).resize((256, 64)).filter(ImageFilter.GaussianBlur(3))).astype('f4').sum(2); y, x = np.unravel_index(np.argmax(blur * (1 if 'rain' not in k else 1)), blur.shape); a = np.roll(a, 2048 - int((x + .5) * 16), axis=1)
    a = np.stack([a[..., 0] * .95, a[..., 1] * 1.03, a[..., 2]], -1) if 'dusk' not in k else a; l = (a @ np.array([.3, .59, .11], 'f4'))[..., None]; a = np.clip((l + (a - l) * sat) * ex, 0, 1); e = (1 - np.arange(1024) / 1024.)[:, None, None]; w = np.clip(1 - e / .12, 0, 1) ** 1.6 * hk; a = a * (1 - w) + hexc(hz) * w
    im = Image.fromarray((a * 255).astype('u1')).resize((W, H), Image.LANCZOS); im.save(f'public/assets/sky/{k}.webp', quality=82, method=6); return k, n, 'sun height', round(90 * (1 - (y + .5) / 64)), os.path.getsize(f'public/assets/sky/{k}.webp') // 1024
if __name__ == '__main__':
    os.makedirs(SRC, exist_ok=True)
    with ThreadPoolExecutor(4) as p: [print(*r) for r in p.map(make, sys.argv[1:] or S)]
    if len(sys.argv) < 2: o = Image.new('RGB', (1200, 300 * len(S))); [o.paste(Image.open(f'public/assets/sky/{k}.webp').resize((1200, 298)), (0, i * 300)) for i, k in enumerate(S)]; o.save('.wrangler/s.png')
