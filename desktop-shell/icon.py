#!/usr/bin/env python3.14
"""icon.py <app> <picture> -- apps/<app>/icon.png (1024 px) from a square picture without rounded corners: Apple's shape and margin
(824 of 1024, radius 185, soft shadow). build-msix.py and after-pack.js cut the margin off again for Windows."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

app, src = sys.argv[1:3]
S = 4
art = Image.open(src).convert("RGB")
side = min(art.size)
art = art.crop(((art.width - side) // 2, (art.height - side) // 2, (art.width + side) // 2, (art.height + side) // 2)).resize((824, 824), Image.LANCZOS)
mask = Image.new("L", (824 * S, 824 * S), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 824 * S - 1, 824 * S - 1), 185 * S, fill=255)
mask = mask.resize((824, 824), Image.LANCZOS)
out = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
sh = Image.new("L", (1024, 1024), 0)
sh.paste(mask.point(lambda v: v * 77 // 255), (100, 112))
sh = sh.filter(ImageFilter.GaussianBlur(14))
out.putalpha(sh)
im = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
im.paste(art, (100, 100), mask)
out = Image.alpha_composite(out, im)
p = Path(__file__).resolve().parent / "apps" / app / "icon.png"
out.save(p, optimize=True)
print(p)
