#!/usr/bin/env python3
"""Read-only: lists mirror pages that belong to a hub (their "Part of" box names it) but are missing from its mes.fm/<hub>-all page.

The All pages collect them at build time (mes.fm/shared/all-extra.mjs), so a hit means: run `npm run build` in mes.fm/<hub>.
Run it after adding a mirror. A parent hub that lists a sub-hub (RELATED in all-extra.mjs) is checked for that sub-hub's pages too.
Exit code 1 when something is missing."""
import glob, os, re, sys

MES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mes.fm")
js = open(os.path.join(MES, "shared", "all-extra.mjs"), encoding="utf-8").read()
block = js[js.index("export const RELATED"):js.index("};", js.index("export const RELATED"))]
RELATED = {m[0].strip('"'): re.findall(r'\["([\w-]+)",', m[1]) for m in re.findall(r'^\s+("?[\w-]+"?): (\[\[.*\]\]),$', block, re.M)}
on = {}
for f in glob.glob(MES + "/*-all/index.html"):
    hub = f.split(os.sep)[-2][:-4]
    on[hub] = set(re.findall(r'"https://mes\.fm/([\w.-]+)"', open(f, encoding="utf-8").read()))
bad = 0
for f in sorted(glob.glob(MES + "/*/index.html")):
    slug, s = f.split(os.sep)[-2], open(f, encoding="utf-8", errors="ignore").read()
    part = re.search(r'<div class="part-of">(.*?)</div>', s, re.S)
    if not part or "<article" not in s or re.search(r'name="robots" content="[^"]*noindex', s):
        continue
    hubs = set(re.findall(r'href="(?:https://mes\.fm)?/([\w.-]+)"', part.group(1)))
    for hub in on:
        if slug not in on[hub] and (hub in hubs or hubs & set(RELATED.get(hub, []))):
            bad += 1
            print(f"{hub}-all lacks /{slug}")
print("All pages are complete." if not bad else f"{bad} missing: npm run build in those hubs")
sys.exit(1 if bad else 0)
