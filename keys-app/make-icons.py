#!/usr/bin/env python3
"""make-icons.py -- all icons and start pictures of the phone apps from assets/icon.png (ChatGPT, 1024, no round corners). Run with python3.14 (Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
A = Path(__file__).resolve().parent; RES = A / "android/app/src/main/res"; XC = A / "ios/App/App/Assets.xcassets"
full = Image.open(A / "assets/icon.png").convert("RGB"); G = full.getpixel((512, 12)); BG = (11, 91, 47)
def cut(n, r, soft=0, im=full):
    s = im.resize((n * 4 if n < 300 else n,) * 2, Image.LANCZOS).convert("RGBA"); k = s.width; m = Image.new("L", (k, k), 0); p = int(soft * 2)
    ImageDraw.Draw(m).rounded_rectangle([p, p, k - 1 - p, k - 1 - p], radius=int(k * r), fill=255); s.putalpha(m.filter(ImageFilter.GaussianBlur(soft)) if soft else m); return s.resize((n, n), Image.LANCZOS)
fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); a = cut(610, .2, 16); fg.paste(a, (207, 207), a)
for d, n in dict(ldpi=36, mdpi=48, hdpi=72, xhdpi=96, xxhdpi=144, xxxhdpi=192).items():
    p = RES / ("mipmap-" + d); f = n * 108 // 48
    cut(n, .2).save(p / "ic_launcher.png"); cut(n, .5, 0, Image.alpha_composite(Image.new("RGBA", (1024, 1024), G + (255,)), fg).crop((171, 171, 853, 853)).convert("RGB")).save(p / "ic_launcher_round.png")
    Image.new("RGB", (f, f), G).save(p / "ic_launcher_background.png"); fg.resize((f, f), Image.LANCZOS).save(p / "ic_launcher_foreground.png")
for n in ("ic_launcher.xml", "ic_launcher_round.xml"):
    (RES / "mipmap-anydpi-v26" / n).write_text('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_background" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n')
full.save(XC / "AppIcon.appiconset/AppIcon-512@2x.png")
def splash(f):
    w, h = Image.open(f).size; k = int(min(w, h) * .24); t = Image.new("RGB", (w, h), BG); s = cut(k, .2); t.paste(s, ((w - k) // 2, (h - k) // 2), s); t.save(f, optimize=True)
for f in list(RES.glob("drawable*/splash.png")) + list((XC / "Splash.imageset").glob("*.png")): splash(f)
