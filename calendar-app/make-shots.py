#!/usr/bin/env python3
"""Captioned store pictures of MES Calendar from store/raw (made by shots.mjs).
   python3 calendar-app/make-shots.py     needs `python3 -m http.server 8475 --bind 127.0.0.1` in mes.fm/ ; writes store/{ios,android}/"""
import json, os, subprocess, shutil, tempfile, glob
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); st = os.path.join(R, "calendar-app", "store")
CAP = [("Your month at a glance", "Holidays, moon phases and your reminders"), ("Reminders that really ring", "Also when the app is closed"), ("Just type it in words", "It fills in the date and time"),
       ("Watch it count down", "On the whole screen if you want"), ("The whole year", "Press a day to see more"), ("Days between two dates", "Weeks and business days too")]
def one(dev):
    sizes = {"iphone": ["ios69"], "ipad": ["ipad13"], "play": ["play", "feature"]}[dev]; raw = "ipad" if dev == "ipad" else "iphone"
    d = {"name": "MES Calendar", "sizes": sizes, "style": {"bg": "grad", "frame": {"iphone": "iphone", "ipad": "tablet", "play": "android"}[dev], "autoBrand": False, "brand": "#1f4fb0", "bold": 800, "statusBar": dev != "ipad"},
         "slides": [{"file": "raw/%s-%d.png" % (raw, i + 1), "head": h, "sub": s, "layout": "top"} for i, (h, s) in enumerate(CAP)]}
    f = os.path.join(st, "set-%s.json" % dev); json.dump(d, open(f, "w"), indent=1)
    t = tempfile.mkdtemp(); r = subprocess.run(["node", os.path.join(R, "tool_apps_src/app-screenshots/render-set.mjs"), f, t, "http://127.0.0.1:8475/app-screenshots/"], capture_output=True, text=True)
    if r.returncode: return dev + r.stderr[-300:]
    out = os.path.join(st, "android" if dev == "play" else "ios"); os.makedirs(out, exist_ok=True); n = 0
    for p in sorted(glob.glob(t + "/*/*.png")):
        if "feature" in os.path.basename(p): shutil.copy(p, out + "/feature-1024x500.png"); continue
        n += 1; shutil.copy(p, "%s/%s-%d.png" % (out, {"play": "phone"}.get(dev, dev), n))
    shutil.rmtree(t); return "%s %d" % (dev, n)
if __name__ == "__main__":
    with ThreadPoolExecutor(3) as ex: print(*ex.map(one, ("iphone", "ipad", "play")), sep="\n")
