#!/usr/bin/env python3
"""Captioned store pictures of the four document apps from store/raw (made by shots.mjs).
   python3 office-apps/make-shots.py     needs `python3 -m http.server 8451 --bind 127.0.0.1` in mes.fm/ ; writes <key>-app/store/{ios,android}/"""
import json, os, subprocess, shutil, tempfile, glob
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAP = {
 "notes": ("MES Notes", "#6d3fc4", [("Write, draw and type", "All on the same page"), ("Mark up pictures and PDFs", "With a finger or a pen"), ("Notebooks and sections", "With search over everything"), ("Equations and dark mode", "Plain, lined or squared paper")]),
 "sheets": ("MES Sheets", "#217346", [("Your spreadsheets anywhere", "Open, edit and save"), ("Charts from your numbers", "Column, line, pie and more"), ("Save it the way you need", ".xlsx, .ods or .csv"), ("Easy on the eyes at night", "No ads, no account")]),
 "docx": ("MES Docx", "#2b579a", [("Read .docx, made to fit", "Text wraps to your screen"), ("Find any word", "Jump straight to it"), ("Edit and save", "Text, lists and tables"), ("Dark pages at night", "No ads, no account")]),
 "text": ("MES Text", "#0f766e", [("Text files, easy to read", "Markdown, RTF, logs and more"), ("Code in colour", "With line numbers"), ("Write and see the result", "Live preview"), ("Dark at night", "No ads, no account")]),
}
def one(job):
    key, dev = job; name, brand, caps = CAP[key]; st = os.path.join(R, key + "-app", "store")
    sizes = {"iphone": ["ios69"], "ipad": ["ipad13"], "play": ["play", "feature"]}[dev]
    raw = "ipad" if dev == "ipad" else "iphone"
    d = {"name": name, "sizes": sizes, "style": {"bg": "grad", "frame": {"iphone": "iphone", "ipad": "tablet", "play": "android"}[dev], "autoBrand": False, "brand": brand, "bold": 800, "statusBar": dev != "ipad"},
         "slides": [{"file": "raw/%s-%d.png" % (raw, i + 1), "head": h, "sub": s, "layout": "top"} for i, (h, s) in enumerate(caps)]}
    f = os.path.join(st, "set-%s.json" % dev); json.dump(d, open(f, "w"), indent=1)
    t = tempfile.mkdtemp(); r = subprocess.run(["node", os.path.join(R, "tool_apps_src/app-screenshots/render-set.mjs"), f, t, "http://127.0.0.1:8451/app-screenshots/"], capture_output=True, text=True)
    if r.returncode: return key + dev + r.stderr[-300:]
    pics = sorted(glob.glob(t + "/*/*.png")); out = os.path.join(st, "android" if dev == "play" else "ios"); os.makedirs(out, exist_ok=True); n = 0
    for p in pics:
        if "feature" in os.path.basename(p): shutil.copy(p, out + "/feature-1024x500.png"); continue
        n += 1; shutil.copy(p, "%s/%s-%d.png" % (out, {"play": "phone"}.get(dev, dev), n))
    shutil.rmtree(t); return "%s %s %d" % (key, dev, n)
if __name__ == "__main__":
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(one, [(k, d) for k in CAP for d in ("iphone", "ipad", "play")]): print(r)
