"""Paints the cel-shaded sky panoramas of the painted roads (upper hemisphere, sun at u = 0.5).
Usage: python tools/skypaint/paint.py [clear autumn rain mesa-clear mesa-dusk riyadh-clear riyadh-dusk snow-clear snow-dusk blossom-clear blossom-dusk china-mist]     needs numpy and Pillow"""
import sys, numpy as np
from PIL import Image
W, H = 3072, 768
def value_noise(w, h, cx, cy, rng):                       # tiles horizontally
    g = rng.random((cy + 2, cx)); x = np.linspace(0, cx, w, endpoint=False); y = np.linspace(0, cy, h, endpoint=False)
    xi, yi = x.astype(int), y.astype(int); fx, fy = x - xi, y - yi; fx = fx * fx * (3 - 2 * fx); fy = (fy * fy * (3 - 2 * fy))[:, None]
    a = g[yi][:, xi % cx]; b = g[yi][:, (xi + 1) % cx]; c = g[yi + 1][:, xi % cx]; d = g[yi + 1][:, (xi + 1) % cx]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
def fbm(w, h, cx, cy, rng, o=5): return sum(value_noise(w, h, cx << i, cy << i, rng) * .5 ** (i + 1) for i in range(o))
def st(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
S = {
 'clear':  dict(seed=4, zen='#0b3fae', mid='#1b6fe0', low='#58b2f2', hor='#bfe9f7', lit='#ffffff', half='#dfeafb', shade='#a3bfe9', deep='#7fa3dc', wisp=.85, towers=17, tall=1.0),
 'autumn': dict(seed=11, zen='#2a58a8', mid='#5f93d6', low='#f3c79a', hor='#ffe3b0', lit='#fff6e2', half='#ffdcb4', shade='#d9a9a4', deep='#a98aa8', wisp=.7, towers=14, tall=.8),
 'rain':   dict(seed=23, zen='#5d7188', mid='#7d92a6', low='#a3b5c2', hor='#c4d2d9', lit='#b4c3ce', half='#a7b7c4', shade='#98a9b8', deep='#8a9cae', wisp=0, towers=26, tall=.75),
 'mesa-clear':  dict(seed=31, zen='#1257b4', mid='#2f8ade', low='#8fcdf0', hor='#f4e3cf', lit='#ffffff', half='#f3e9ec', shade='#c3bfdc', deep='#a4a4cc', wisp=.6, towers=10, tall=.62),
 'mesa-dusk':   dict(seed=37, zen='#3b3a86', mid='#a0588f', low='#f58a4e', hor='#ffd07a', lit='#ffe2b4', half='#ffb083', shade='#d9708a', deep='#8f5590', wisp=.9, towers=11, tall=.7),
 'riyadh-clear': dict(seed=43, zen='#3f86c9', mid='#7fb6e0', low='#cfe0e2', hor='#f2e6cc', lit='#ffffff', half='#f6efe4', shade='#dcd8d6', deep='#c8c6cc', wisp=.5, towers=6, tall=.4),
 'riyadh-dusk': dict(seed=47, zen='#232a63', mid='#59467f', low='#d9707a', hor='#ffb878', lit='#ffc9a4', half='#ef9a94', shade='#a8648a', deep='#6d4c80', wisp=.6, towers=8, tall=.5),
 'snow-clear':  dict(seed=53, zen='#2f6fc0', mid='#6fa9e0', low='#bfe0f4', hor='#eef6fb', lit='#ffffff', half='#e8f1fb', shade='#b9cdea', deep='#9db6dc', wisp=.7, towers=12, tall=.6),
 'snow-dusk':   dict(seed=59, zen='#1d2a66', mid='#4a4f97', low='#c78bb0', hor='#ffc9a0', lit='#ffd9c4', half='#e7a5b4', shade='#8f78b8', deep='#5a5a9c', wisp=.6, towers=10, tall=.6),
 'blossom-clear': dict(seed=61, zen='#7288b4', mid='#a5a9cc', low='#f3bfae', hor='#ffd9a0', lit='#ffd7b8', half='#ffb4a0', shade='#c194d8', deep='#8791e2', wisp=.55, towers=13, tall=1.05, sun='#fff3a2'),
 'blossom-dusk':  dict(seed=67, zen='#4c4a98', mid='#8a68b8', low='#ee8bb4', hor='#ffb79c', lit='#ffc3c0', half='#f590ae', shade='#a06cc8', deep='#6460c0', wisp=.7, towers=14, tall=1.05, sun='#ffd9a0'),
 'china-mist':  dict(seed=71, zen='#6f9fb4', mid='#a3c3c8', low='#d8e2d4', hor='#f3ecd6', lit='#ffffff', half='#eef0e8', shade='#cfdad8', deep='#b4c6c8', wisp=.5, towers=8, tall=.5),
}
def paint(name):
    c = S[name]; rng = np.random.default_rng(c['seed']); e = 1 - (np.arange(H) + .5) / H; col = np.zeros((H, W, 3)); E = e[:, None, None]
    col[:] = hexc(c['hor']); col += (hexc(c['low']) - col) * st(0, .13, E); col += (hexc(c['mid']) - col) * st(.1, .36, E); col += (hexc(c['zen']) - col) * st(.32, .85, E)
    if c.get('sun'):                                          # a wide warm glow round the low sun
        gx = (np.arange(W) / W - .5) * 360; d = np.sqrt(gx[None] ** 2 + ((e - .2) * 90)[:, None] ** 2 * 1.15); col += (hexc(c['sun']) - col) * ((1 - st(6, 52, d)) * .92)[..., None]
    # brushed wisps, dense toward the zenith like dry strokes on blue
    if c['wisp']:
        n = fbm(W, H, 10, 14, rng, 5); band = fbm(W, H, 5, 3, rng, 3); yy, xx = np.mgrid[0:H, 0:W]; sx = (xx + (yy * 1.7).astype(int) + (n * 160).astype(int)) % W
        stroke = fbm(W, H, 34, 84, rng, 4)[yy, sx]; m = st(.53, .6, stroke * .7 + band * .36) * st(.3, .5, e)[:, None] * c['wisp']; col += (hexc(c['lit']) - col) * (m * .42)[..., None]
    lit, half, shade, deep = (hexc(c[k]) for k in ('lit', 'half', 'shade', 'deep')); wob = fbm(W, H, 48, 16, rng, 5) - .5; wob2 = fbm(W, H, 110, 30, rng, 4) - .5; wob3 = fbm(W, H, 420, 105, rng, 2) - .4; wob4 = fbm(W, H, 110, 30, rng, 4) - .5
    # each layer: a height field made of overlapping spheres, lit from the upper left, then cut into flat tones
    def layer(balls, fade, flat):
        z = np.full((H, W), -1e9); nx = np.zeros((H, W)); ny = np.zeros((H, W)); base = np.zeros((H, W))
        for x, y, r, zz, b, gx, gy in balls:
            y0, y1 = max(0, int(y - r)), min(H, int(y + r) + 1); X = np.arange(int(x - r), int(x + r) + 1)
            if y1 <= y0: continue
            dy = (np.arange(y0, y1) - y)[:, None] / r; dx = (X - x)[None] / r; q = 1 - dx * dx - dy * dy; ix = np.ix_(np.arange(y0, y1), X % W); h = np.where(q > 0, zz + r * np.sqrt(np.maximum(q, 0)), -1e9); w = h > z[ix]
            for A, B in ((z, h), (nx, np.broadcast_to(dx * .5 + gx * .62, h.shape)), (ny, np.broadcast_to(dy * .55 + gy * .5, h.shape)), (base, np.full(h.shape, b))): t = A[ix]; t[w] = B[w]; A[ix] = t
        warp = np.mgrid[0:H, 0:W]; sy = np.clip(warp[0] + (wob2 * 26 + wob3 * 9).astype(int), 0, H - 1); sx = (warp[1] + (wob4 * 26 + wob3 * 9).astype(int)) % W; z, nx, ny, base = (q[sy, sx] for q in (z, nx, ny, base))   # torn, leafy outlines
        a = z > -1e8; yy = np.arange(H)[:, None]; up = np.clip((base - yy) / 190., 0, 1)              # 0 at the cloud's foot
        l = -nx * .42 - ny * .74 + np.sqrt(np.maximum(0, 1 - nx * nx - ny * ny)) * .36 + wob * 1.25 + wob2 * 1.0 + up * .5 - .28
        t = np.where(a[..., None], deep, 0.); t = t + (shade - t) * st(-.42, -.36, l)[..., None]; t = t + (half - t) * st(.0, .07, l)[..., None]; t = t + (lit - t) * st(.27, .34, l)[..., None]
        foot = st(0, 70, base - yy) * .9 + .1; t = t + (hexc(c['low']) * .55 + hexc(c['hor']) * .45 - t) * (fade * (1 - foot * .8))[..., None]; al = a * (st(-4, flat, base - yy) if flat else 1.)
        col[:] = col * (1 - al[..., None]) + np.clip(t, 0, 1) * al[..., None]
    def heap(cx, foot, w, h, n, z0=0):
        out = []
        for i in range(n):
            k = rng.random() ** .8; half_w = w * (1 - k ** 1.5 * .72); x = cx + rng.normal() * half_w * .5; y = foot - h * k * np.exp(-((x - cx) / (w * .95)) ** 2); r = (.12 + .13 * rng.random()) * w * (1 - k * .35) + 4; gx, gy = np.clip((x - cx) / (w * .62), -1, 1), np.clip(-(foot - y) / h * 1.2 + .25, -1, 1); out.append((x, y, r, z0 + rng.random() * r * .6 - k * 8, foot + 6, gx, gy))
            for _ in range(9): a = -rng.random() * 3.3 + .1; q = r * (.22 + .22 * rng.random()); out.append((x + np.cos(a) * r * .88, y + np.sin(a) * r * .88, q, z0 + r * .35 + q * .3, foot + 6, gx, gy))
        return out
    far = [b for i in range(30) for b in heap(i / 30 * W + rng.normal() * 30, H * .955, 60 + rng.random() * 60, 26 + 40 * rng.random(), 9)] if c['towers'] > 9 else []; far and layer(far, .55, 0)
    n = c['towers']; big = []
    for i in range(n):
        s = rng.random(); big += heap((i + .5 + rng.normal() * .22) / n * W, H * (.955 - .015 * s), 105 + 115 * s, (95 + 250 * rng.random() ** 1.4) * c['tall'], int(30 + 30 * s), i * .01)
    layer(big, .3, 0)
    if name != 'rain': layer([b for _ in range(11) for b in heap(rng.random() * W, H * (.38 + .28 * rng.random()), 22 + 26 * rng.random(), 16, 6)], 0, 10)
    else:                                                    # a ribbed ceiling
        r = fbm(W, H, 12, 9, rng, 5); q = st(.46, .5, r)[..., None] * st(.3, .55, E); col += (shade - col) * q * .55; q = st(.58, .62, r)[..., None] * st(.3, .55, E); col += (lit - col) * q * .5
    col += (hexc(c['hor']) - col) * (1 - st(.0, .06, E)) * .8
    im = Image.fromarray((np.clip(col, 0, 1) * 255 + .5).astype('uint8')); im.save(f'public/assets/sky/{name if '-' in name else 'coast-' + name}.webp', quality=84, method=6); print(name, im.size); return im
for n in (sys.argv[1:] or S): paint(n)
