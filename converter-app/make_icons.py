#!/usr/bin/env python3
"""Cuts the icon picture (Gemini, asked for in Brave 2026-12-24) into the phone masters, the desktop icon and the site's picture.
   python3 converter-app/make_icons.py picture.png      then in converter-app: npx capacitor-assets generate"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter
R = Path(__file__).resolve().parent.parent
im = Image.open(sys.argv[1]).convert("RGB").resize((1024, 1024), Image.LANCZOS)
A = R / "converter-app" / "assets"
# the background alone: a smooth blend of the four corners, for the parts of the picture outside the original
c = [im.getpixel(p) for p in ((30, 30), (993, 30), (30, 993), (993, 993))]
g = Image.new("RGB", (2, 2)); g.putdata(c)
def ground(n): return g.resize((n, n), Image.BICUBIC, box=(0.5, 0.5, 1.5, 1.5))
def art(n, k):
    """the picture k times as big as its own square, on a canvas of n; its edge melts into the background"""
    big = im.resize((round(n * k),) * 2, Image.LANCZOS); m = Image.new("L", big.size, 0); e = round(big.width * .07)
    ImageDraw.Draw(m).rectangle((e, e, big.width - e, big.height - e), fill=255); m = m.filter(ImageFilter.GaussianBlur(e / 2.4))
    out = ground(n); o = (n - big.width) // 2; out.paste(big, (o, o), m); return out
main = im.resize((1100, 1100), Image.LANCZOS).crop((38, 38, 1062, 1062))
for n in ("icon.png", "icon-only.png"): main.save(A / n)
art(1024, .82).save(A / "icon-background.png"); Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)).save(A / "icon-foreground.png")
main.resize((512, 512), Image.LANCZOS).save(R / "converter-app/store/android/icon-512.png")
main.resize((512, 512), Image.LANCZOS).quantize(200).save(R / "mes.fm/img/converter-app-icon.png", optimize=True)
# Mac and Windows: the rounded tile with room and a soft shadow, as the other desktop apps
T = 824; k = 4; m = Image.new("L", (T * k, T * k), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, T * k - 1, T * k - 1), 185 * k, fill=255); m = m.resize((T, T), Image.LANCZOS)
out = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); sh = Image.new("L", (1024, 1024), 0); sh.paste(m, (100, 112)); sh = sh.filter(ImageFilter.GaussianBlur(12)).point(lambda v: v * 0.3)
out.putalpha(sh); t = main.resize((T, T), Image.LANCZOS).convert("RGBA"); t.putalpha(m); out.alpha_composite(t, (100, 100)); out.save(R / "desktop-shell/apps/converter/icon.png", optimize=True)
# the splash: the same tile on the app's own dark ground
sp = Image.new("RGB", (2732, 2732), "#0f1716"); tt = t.resize((620, 620), Image.LANCZOS); sp.paste(tt, (1056, 1056), tt); sp.save(A / "splash.png", optimize=True); sp.save(A / "splash-dark.png", optimize=True)
