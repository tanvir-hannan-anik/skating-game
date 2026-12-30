"""Writes the wardrobe pictures (JSON of name -> webp data URL from tools/shoplab) into public/assets/ui. Usage: python tools/shoplab/save.py pics.json"""
import sys, json, base64
for k, v in json.load(open(sys.argv[1])).items(): open(f'public/assets/ui/{k}.webp', 'wb').write(base64.b64decode(v.split(',', 1)[1]))
