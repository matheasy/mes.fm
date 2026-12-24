"""store-art.py <app>: the Microsoft Store's own pictures from apps/<app>/icon.png: win-icon-300.png and win-poster.png (720x1080)"""
import sys
from pathlib import Path
from PIL import Image
d = Path(__file__).resolve().parent / "apps" / sys.argv[1]
ic = Image.open(d / "icon.png").convert("RGBA").crop((100, 100, 924, 924))
ic.resize((300, 300), Image.LANCZOS).save(d / "store" / "win-icon-300.png", optimize=True)
p = Image.new("RGB", (720, 1080), (34, 38, 46)); i = ic.resize((440, 440), Image.LANCZOS); p.paste(i, (140, 320), i); p.save(d / "store" / "win-poster.png", optimize=True)
