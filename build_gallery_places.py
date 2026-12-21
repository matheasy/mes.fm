#!/usr/bin/env python3
"""
build_gallery_places.py -- the offline "which town is this?" list behind the place search of mes.fm/gallery.

Writes mes.fm/gallery/data/places.json from GeoNames' cities15000 (towns of 15,000+ people; CC BY 4.0, credited on the page), so a photo's GPS
position becomes "Vancouver, British Columbia, Canada" inside the browser: no position is ever sent anywhere.
  {"v": 1, "c": [["CA","Canada"],...], "a": [["British Columbia", country index],...], "n": "Vancouver\\nBurnaby\\n...", "p": [lat*100, lon*100, admin index, people in thousands, ...]}
Sections of a city (PPLX) are left out: a photo downtown should say Vancouver, not West End.

Dry run by default; --apply writes, --download re-fetches the source files into ~/.cache/mes-gallery-places.
"""
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parent
OUT = REPO / "mes.fm/gallery/data/places.json"
CACHE = Path.home() / ".cache/mes-gallery-places"
BASE = "https://download.geonames.org/export/dump/"
FILES = ["cities15000.zip", "admin1CodesASCII.txt", "countryInfo.txt"]


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    for f in FILES:
        if "--download" in sys.argv or not (CACHE / f).exists():
            urllib.request.urlretrieve(BASE + f, CACHE / f)
    countries = {}
    for ln in (CACHE / "countryInfo.txt").read_text(encoding="utf-8").splitlines():
        if ln and not ln.startswith("#"):
            p = ln.split("\t")
            countries[p[0]] = p[4]
    admin = {}
    for ln in (CACHE / "admin1CodesASCII.txt").read_text(encoding="utf-8").splitlines():
        p = ln.split("\t")
        admin[p[0]] = p[1]
    rows = []
    with zipfile.ZipFile(CACHE / "cities15000.zip") as z:
        for ln in z.read("cities15000.txt").decode("utf-8").splitlines():
            p = ln.split("\t")
            if p[7] in ("PPLX", "PPLH", "PPLQ", "PPLW") or re.match(r"(Paris|Lyon|Marseille) \d\d", p[1]):
                continue
            rows.append((p[8], admin.get(p[8] + "." + p[10], ""), p[1], float(p[4]), float(p[5]), int(p[14] or 0)))
    rows.sort(key=lambda r: -r[5])   # biggest first: a tie goes to the bigger town
    cl, ci, al, ai, names, pos = [], {}, [], {}, [], []
    for cc, ad, name, lat, lon, pop in rows:
        if cc not in ci:
            ci[cc] = len(cl)
            cl.append([cc, countries.get(cc, cc)])
        k = (ad, ci[cc])
        if k not in ai:
            ai[k] = len(al)
            al.append([ad, ci[cc]])
        names.append(name)
        pos += [round(lat * 100), round(lon * 100), ai[k], max(1, round(pop / 1000))]
    s = json.dumps({"v": 2, "src": "GeoNames.org cities15000, CC BY 4.0", "c": cl, "a": al, "n": "\n".join(names), "p": pos}, ensure_ascii=False, separators=(",", ":"))
    print("%d towns, %d regions, %d countries, %d KB" % (len(names), len(al), len(cl), len(s.encode()) // 1024))
    if "--apply" in sys.argv:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(s, encoding="utf-8")
        print("wrote", OUT.relative_to(REPO))
    else:
        print("dry run: add --apply to write")


if __name__ == "__main__":
    main()
