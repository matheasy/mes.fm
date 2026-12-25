#!/usr/bin/env python3
"""Captioned store pictures from store/raw (shots.js: the page at 440x956 and 1032x1376).
   python3 converter-app/store/make-shots.py     needs `python3 -m http.server 8461 --bind 127.0.0.1` in mes.fm/ ; writes <key>-app/store/{ios,android}/"""
import json, os, subprocess, shutil, tempfile, glob
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CAP = {
 "converter": ("MES Converter", "#0b6e66", [("Convert anything, many at once", "Pictures, videos, sound, archives"), ("Pick the format you need", "JPG, PNG, WebP, AVIF, PDF and more"), ("Compare before and after", "See what a smaller file looks like"), ("Make videos smaller", "Everything stays on your device")]),
}
def one(job):
    key, dev = job; name, brand, caps = CAP[key]; st = os.path.join(R, key + "-app", "store")
    sizes = {"iphone": ["ios69"], "ipad": ["ipad13"], "play": ["play", "feature"]}[dev]
    raw = "ipad" if dev == "ipad" else "iphone"
    d = {"name": name, "sizes": sizes, "style": {"bg": "grad", "frame": {"iphone": "iphone", "ipad": "tablet", "play": "android"}[dev], "autoBrand": False, "brand": brand, "bold": 800, "statusBar": dev != "ipad"},
         "slides": [{"file": "raw/%s-%d.png" % (raw, i + 1), "head": h, "sub": s, "layout": "top"} for i, (h, s) in enumerate(caps)]}
    f = os.path.join(st, "set-%s.json" % dev); json.dump(d, open(f, "w"), indent=1)
    t = tempfile.mkdtemp(); r = subprocess.run(["node", os.path.join(R, "tool_apps_src/app-screenshots/render-set.mjs"), f, t, "http://127.0.0.1:8461/app-screenshots/"], capture_output=True, text=True)
    if r.returncode: return key + dev + r.stderr[-300:]
    pics = sorted(glob.glob(t + "/*/*.png")); out = os.path.join(st, "android" if dev == "play" else "ios"); os.makedirs(out, exist_ok=True); n = 0
    for p in pics:
        if "feature" in os.path.basename(p): shutil.copy(p, out + "/feature-1024x500.png"); continue
        n += 1; shutil.copy(p, "%s/%s-%d.png" % (out, {"play": "phone"}.get(dev, dev), n))
    shutil.rmtree(t); return "%s %s %d" % (key, dev, n)
if __name__ == "__main__":
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(one, [(k, d) for k in CAP for d in ("iphone", "ipad", "play")]): print(r)
