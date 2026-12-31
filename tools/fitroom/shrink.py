"""Makes the sample bodies light enough for the admin page: pictures at the size the maker reads, everything it never looks at blanked. Writes public/assets/lab/*.vrm
Usage: python tools/fitroom/shrink.py"""
import io, json, os, struct
from PIL import Image
KEEP = {'Body': 512, 'Face': 512, 'Mouth': 256, 'Eye': 256, 'Brow': 256, 'Hair': 512}
os.makedirs('public/assets/lab', exist_ok=True)
for name in ('HairSample_Male', 'Sakurada_Fumiriya', 'Sendagaya_Shino', 'Sendagaya_Shibu', 'Victoria_Rubin', 'Vita'):
    b = open(f'tools/charlab/vrm/{name}.vrm', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[20 + n + 8:]; size = {}
    for m in j['materials']:
        t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if not t: continue
        i = j['textures'][t['index']]['source']; k = next((v for q, v in KEEP.items() if q.lower() in m['name'].lower()), 8)
        size[i] = max(size.get(i, 0), k)
    pics = {im['bufferView']: size.get(i, 8) for i, im in enumerate(j['images'])}; out = bytearray(); by = {im['bufferView']: im for im in j['images']}
    for v, bv in enumerate(j['bufferViews']):
        d = data[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        if v in pics:
            im = Image.open(io.BytesIO(d)); s = min(pics[v], max(im.size)); im = im.resize((s, max(1, round(im.size[1] * s / im.size[0]))), Image.LANCZOS); o = io.BytesIO(); im.save(o, 'WEBP', quality=92, exact=True); d = o.getvalue(); by[v]['mimeType'] = 'image/webp'
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out); bv['byteLength'] = len(d); out += d
    while len(out) % 4: out.append(0)
    j['buffers'][0]['byteLength'] = len(out); h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    f = struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(out)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(out), b'BIN\0') + out
    open(f'public/assets/lab/{name}.vrm', 'wb').write(f); print(name, round(len(b) / 1e6, 1), '->', round(len(f) / 1e6, 1), 'MB')
