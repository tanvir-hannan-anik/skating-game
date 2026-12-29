"""One spray of foliage from scanned leaves (Poly Haven island_tree_01, CC0). python leaves.py <leaves_diff.jpg>"""
import sys, random
import numpy as np
from PIL import Image, ImageFilter
random.seed(4); im = Image.open(sys.argv[1]).convert('RGB'); a = np.asarray(im).astype(float); m = (a.max(2) > 34).astype('uint8') * 255; mask = Image.fromarray(m).filter(ImageFilter.MinFilter(3)); src = im.convert('RGBA'); src.putalpha(mask)
cut = [src.crop(b) for b in [(10, 15, 160, 420), (165, 15, 350, 410), (365, 25, 500, 380), (520, 40, 670, 380), (700, 15, 840, 430), (10, 630, 190, 1000), (210, 585, 370, 1020), (425, 610, 580, 1020)]]
N = 1024; out = Image.new('RGBA', (N, N)); HUES = [(0.95, 0.9, 0.55), (1.35, 1.0, 0.5), (1.55, 1.05, 0.45), (1.1, 0.95, 0.6), (1.45, 0.88, 0.42), (0.8, 0.85, 0.6)]
for i in range(330):
    r = random.random() ** 0.62 * 430; t = random.random() * 6.283; l = random.choice(cut); s = random.uniform(0.2, 0.33); q = l.resize((max(8, int(l.width * s * random.uniform(0.75, 1.15))), int(l.height * s)), Image.LANCZOS); h = random.choice(HUES); d = 0.5 + 0.62 * i / 330; b = np.asarray(q).astype(float); b[..., :3] = np.clip(b[..., :3] * np.array(h) * d * 1.45, 0, 255); q = Image.fromarray(b.astype('uint8'), 'RGBA').rotate(random.uniform(0, 360), Image.BICUBIC, expand=True); out.alpha_composite(q, (max(0, min(N - q.width, int(N / 2 + np.cos(t) * r - q.width / 2))), max(0, min(N - q.height, int(N / 2 + np.sin(t) * r - q.height / 2)))))
b = np.asarray(out).astype(float); al = b[..., 3:] / 255; av = (b[..., :3] * al).sum((0, 1)) / al.sum(); b[..., :3] = b[..., :3] * al + av * (1 - al); out = Image.fromarray(b.astype('uint8'), 'RGBA').resize((512, 512), Image.LANCZOS); out.save('public/assets/city/leaves.webp', quality=84, method=5); print(av)
