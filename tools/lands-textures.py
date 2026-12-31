"""Calm surface pictures for trees and the jungle's props (Poly Haven scans, CC0): brought close to mid grey, fine grain blurred away, so nothing flickers when the road rushes past.
Usage: python tools/lands-textures.py    downloads into .asset-cache/lands, writes public/assets/lands"""
import os, urllib.request
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = '.asset-cache/lands', 'public/assets/lands'
for n, out, strength in (('japanese_camphor_bark', 'bark', .55), ('rough_wood', 'wood', .5), ('rock_wall_08', 'stone', .4)):
    f = f'{SRC}/{n}_diff.jpg'; os.makedirs(SRC, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{n}/{n}_diff_1k.jpg', headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60).read())
    a = np.asarray(Image.open(f).convert('L').filter(ImageFilter.GaussianBlur(2.6)).resize((256, 256), Image.LANCZOS)).astype('f4'); a = a / a.mean(); a = np.clip(.5 * (1 + (a - 1) * strength), 0, 1)
    Image.fromarray((a * 255 + .5).astype('u1')).convert('RGB').save(f'{OUT}/{out}.webp', quality=84, method=6)
