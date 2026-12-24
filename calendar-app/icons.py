#!/usr/bin/env python3
"""python3 icons.py <picture> : the app icon (made in Brave with ChatGPT, 2026-12-24) -> assets/ masters, web picture and desktop icon source.
Then: npx capacitor-assets generate (and delete www/manifest.json). The picture fills the square, so Android's round icon gets it at 72 %."""
import sys
from pathlib import Path
from PIL import Image, ImageFilter
A = Path(__file__).resolve().parent
im = Image.open(sys.argv[1]).convert("RGB").resize((1024, 1024), Image.LANCZOS)
(A / "assets").mkdir(exist_ok=True)
im.save(A / "assets/icon.png"); im.save(A / "assets/icon-only.png")
# around the picture: its own colours, blurred and stretched outwards
def on(canvas, size):
    bg = im.resize((canvas, canvas), Image.LANCZOS)
    edge = Image.new("RGB", (canvas, canvas))
    l, t = [(canvas - size) // 2] * 2
    small = im.resize((size, size), Image.LANCZOS)
    edge.paste(small.crop((0, 0, size, 1)).resize((size, t)), (l, 0)); edge.paste(small.crop((0, size - 1, size, size)).resize((size, canvas - t - size)), (l, t + size))
    edge.paste(small, (l, t))
    edge.paste(edge.crop((l, 0, l + 1, canvas)).resize((l, canvas)), (0, 0)); edge.paste(edge.crop((l + size - 1, 0, l + size, canvas)).resize((canvas - l - size, canvas)), (l + size, 0))
    soft = edge.filter(ImageFilter.GaussianBlur(canvas // 40)); soft.paste(small, (l, t)); return soft
on(1024, 740).save(A / "assets/icon-background.png"); Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)).save(A / "assets/icon-foreground.png")
sp = Image.new("RGB", (2732, 2732), "#173a94"); r = im.resize((620, 620), Image.LANCZOS); m = Image.new("L", (2480, 2480), 0)
from PIL import ImageDraw
ImageDraw.Draw(m).rounded_rectangle((0, 0, 2479, 2479), 560, fill=255); sp.paste(r, (1056, 1056), m.resize((620, 620), Image.LANCZOS))
sp.save(A / "assets/splash.png"); sp.save(A / "assets/splash-dark.png")
im.resize((512, 512), Image.LANCZOS).save(A.parent / "mes.fm/img/calendar-app-icon.png", optimize=True)
(A / "store/android").mkdir(parents=True, exist_ok=True); im.resize((512, 512), Image.LANCZOS).save(A / "store/android/icon-512.png")
