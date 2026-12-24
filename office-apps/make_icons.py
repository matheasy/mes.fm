#!/usr/bin/env python3
"""Cuts the four icon pictures (one 2x2 sheet from ChatGPT, asked for in Brave) into the capacitor-assets masters of each app.
   python3 office-apps/make_icons.py sheet.png     then in each app: npx capacitor-assets generate
One picture for one app (photo, draw): python3.14 office-apps/make_icons.py photo picture.png"""
import sys, os
from PIL import Image, ImageFilter, ImageDraw, ImageChops
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ONE = sys.argv[1] if len(sys.argv) > 2 else ""
sheet = Image.open(sys.argv[-1]).convert("RGB"); h = sheet.width // 2
for key, q in ({ONE: None} if ONE else {"notes": (0, 0), "sheets": (1, 0), "docx": (0, 1), "text": (1, 1)}).items():
    im = sheet.crop((4, 4, sheet.width - 4, sheet.height - 4)) if ONE else sheet.crop((q[0] * h + 4, q[1] * h + 4, q[0] * h + h - 4, q[1] * h + h - 4)); n = im.width
    px = [im.getpixel((x, y)) for x in range(6, n - 6, 9) for y in (6, n - 7)]
    bg = tuple(sorted(p[c] for p in px)[len(px) // 2] for c in range(3))
    diff = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L").point(lambda v: 255 if v > 60 else 0)
    x0, y0, x1, y1 = diff.getbbox(); cx, cy, size = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0)
    def art(canvas, target):
        """the object, centred, `target` px across, on the flat colour"""
        k = target / size; big = im.resize((round(n * k),) * 2, Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
        m = Image.new("L", big.size, 0); e = round(14 * k)
        ImageDraw.Draw(m).rectangle((e, e, big.width - e, big.height - e), fill=255); m = m.filter(ImageFilter.GaussianBlur(e / 2.4))
        out = Image.new("RGB", (canvas, canvas), bg); out.paste(big, (round(canvas / 2 - cx * k), round(canvas / 2 - cy * k)), m); return out
    d = os.path.join(R, key + "-app", "assets"); os.makedirs(d, exist_ok=True)
    main = art(1024, 760)
    main.save(d + "/icon.png"); main.save(d + "/icon-only.png")
    art(1024, 610).save(d + "/icon-background.png"); Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)).save(d + "/icon-foreground.png")
    sp = art(2732, 620); sp.save(d + "/splash.png"); sp.save(d + "/splash-dark.png")
    main.resize((512, 512), Image.LANCZOS).save(os.path.join(R, "mes.fm", "img", key + "-app-icon.png"), optimize=True)
    st = os.path.join(R, key + "-app", "store", "android"); os.makedirs(st, exist_ok=True)
    main.resize((512, 512), Image.LANCZOS).save(st + "/icon-512.png")
    print(key, bg, (x0, y0, x1, y1), n)
