#!/usr/bin/env python3
"""
build_app_registry.py -- writes mes.fm/apps/apps.json: every MES app in one list (name, single or bundle, the pages it holds, ids, links
and state per store). main_js/app-links.js reads it to show "Get the app" on a tool page.

It invents nothing: the facts stay where they were, and this script joins them. So a store approval is still entered at its old place:
  ids, web page       tool_apps_src/installs/lib.js  (I.APPS)
  iPhone / Android    mes.fm/main_js/android-testers.js (APPS: "ios" filled in = live in the App Store; listed = Play closed testing)
  pages of an app     build_tool_apps.py (APP_STORE), ANDROID_PAGES in PAGES below (site-search.js androidMenu has the same ones)
  Mac / Windows       build_desktop_apps.py (APPS) and mes.fm/<page>/desktop.json
  bundles             app-bundles/<key>/bundle.json (pages = its groups)

    python3 build_app_registry.py            says what would change, and where two sources disagree
    python3 build_app_registry.py --apply    writes it
    python3 build_app_registry.py --check    test: ends with 1 when the file is old or sources disagree
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
OUT = SITE / "apps" / "apps.json"
# pages that belong to an app and stand in no other list (APP_STORE only knows apps that are live in the App Store)
PAGES = {
    "pct": ["percentagecalculator"], "bmi": ["bmi-calculator-kids"], "notes": ["notes"], "sheets": ["excel"], "docx": ["docx"], "text": ["text"],
    "brickbuilder": ["brick-builder", "brick-crash-test"], "dyeburst": ["bubble-burst"], "avatar": ["avatar"], "landsnip": ["landsnip"],
    "music": ["chords", "metronome", "tuner"],
    "photo": ["photo"], "draw": ["draw"],
    "calendar": ["calendar", "reminder"],
    "weather": ["weather"],
    "loudness": ["youtube-audio"], "upscale": ["upscale"], "ai": ["ai"],
    "converter": ["image-converter", "convert-video", "compress", "compress-video"],
}
NAMES = {"fit": "fitness"}   # the installs page and the Android notes use two keys for one app


def node(code):
    return json.loads(subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True, cwd=ROOT).stdout)


def literal(text, start):
    """the {...} that follows start, read by node"""
    i = text.index(start) + len(start)
    depth = 0
    for j in range(i, len(text)):
        depth += {"{": 1, "[": 1, "}": -1, "]": -1}.get(text[j], 0)
        if not depth:
            return text[i:j + 1]


def build():
    bad, apps = [], {}
    say = bad.append
    lib = node("const I=require('./tool_apps_src/installs/lib.js');console.log(JSON.stringify(I.APPS.map(a=>({k:a.k,name:a.name,id:a.bundle,ios:a.ios,play:a.android,web:a.web}))))")
    testers = node("const A=%s;console.log(JSON.stringify(A))" % literal((SITE / "main_js/android-testers.js").read_text(encoding="utf-8"), "var APPS = "))
    sys.path.insert(0, str(ROOT))
    argv, sys.argv = sys.argv, ["x"]
    import build_desktop_apps
    import build_tool_apps
    sys.argv = argv
    store = build_tool_apps.APP_STORE
    seen = set()
    for a in lib:
        k = NAMES.get(a["k"], a["k"])
        t = testers.get(k)
        if not t:
            t = {"pkg": a["play"], "ios": "", "name": "MES " + a["name"], "new": True}   # made, but not yet in Google Play's testing: no link
        name = t["name"]
        seen.add(k)
        if t["pkg"] != a["play"]:
            say("%s: Android id %s in installs/lib.js, %s in android-testers.js" % (k, a["play"], t["pkg"]))
        m = re.search(r"id(\d+)", t.get("ios") or "")
        if m and m.group(1) != a["ios"]:
            say("%s: App Store id %s in installs/lib.js, %s in android-testers.js" % (k, a["ios"], m.group(1)))
        pages = [s for s, (n, u) in store.items() if re.search(r"id%s$" % a["ios"], u or "")] + PAGES.get(k, [])
        web = a["web"].strip("/")
        if "#" not in web and web not in pages:
            pages.insert(0, web)
        if [1 for s in pages if s in store] and not m:
            say("%s: in APP_STORE of build_tool_apps.py, but android-testers.js has no App Store link" % k)
        app = dict(name=name, kind="bundle" if k in ("fitness", "kids") else "single", id=a["id"], pages=sorted(set(pages), key=pages.index), ids={}, links={}, state={})
        if a["ios"]:
            app["ids"]["ios"] = a["ios"]
            app["state"]["ios"] = "live" if t.get("ios") else "not live yet"
            if t.get("ios"):
                app["links"]["ios"] = t["ios"]
        app["ids"]["play"] = a["play"]
        app["state"]["android"] = "not live yet" if t.get("new") else "closed testing"
        if not t.get("new"):
            app["links"]["android"] = "/mobile-apps#android-" + k
        apps[k] = app
    for k in testers:
        if k not in seen:
            say("%s: in android-testers.js, not in installs/lib.js" % k)
    for s, (n, u) in store.items():
        if not any(s in a["pages"] for a in apps.values()):
            say("%s: in APP_STORE, but its App Store id belongs to no app of installs/lib.js" % s)
    for d in build_desktop_apps.APPS:
        k, page = d["id"], d["web"].strip("/")
        a = apps.setdefault(k, dict(name=d["name"], kind="single", id="fm.mes." + k, pages=[page], ids={}, links={}, state={}))
        if page not in a["pages"] and "#" not in page and a["kind"] == "single":
            a["pages"].append(page)
        f = SITE / page.split("#")[0] / "desktop.json"
        j = json.loads(f.read_text()) if f.exists() else {}
        for n in ("mac", "macIntel", "win", "msstore", "macstore"):
            if f.exists() and (d.get(n) or "") != (j.get(n) or ""):
                say("%s: %s is %r in build_desktop_apps.py, %r in %s" % (k, n, d.get(n), j.get(n), f.relative_to(ROOT)))
            if d.get(n):
                a["links"][n] = d[n]
        if f.exists() and d["version"] != j.get("version"):
            say("%s: version %s in build_desktop_apps.py, %s in %s" % (k, d["version"], j.get("version"), f.relative_to(ROOT)))
        a["state"]["mac"] = "App Store" if d.get("macstore") else "download"
        a["state"]["win"] = "Microsoft Store" if d.get("msstore") else "download"
        m = re.search(r"detail/(\w+)", d.get("msstore") or "")
        if m:
            a["ids"]["ms"] = m.group(1)
    for f in sorted((ROOT / "app-bundles").glob("*/bundle.json")):
        c = json.loads(f.read_text(encoding="utf-8"))
        a = apps.setdefault(c["key"], dict(name=c["name"], kind="bundle", id=c["id"], pages=[], ids={}, links={}, state={}))
        a["kind"], a["pages"] = "bundle", [s for g in c["groups"] for s in g["tools"]]
        if c.get("first"):   # MES Math: closer to its pages than the bundle that holds everything
            a["first"] = True
        if c.get("own_first"):   # pages of this bundle whose own app is the one to show, with no line for the bundle
            a["quiet"] = c["own_first"]
        if a["id"] != c["id"]:
            say("%s: id %s, but %s in %s" % (c["key"], a["id"], c["id"], f.relative_to(ROOT)))
    for k, a in apps.items():
        for s in a["pages"]:
            if not (SITE / s / "index.html").exists() and not (SITE / (s + ".html")).exists():
                say("%s: no page mes.fm/%s" % (k, s))
    head = "Every MES app, made by build_app_registry.py (edit its sources, not this file). links.android leads to the two taps of Google Play's closed testing. Read by main_js/app-links.js."
    body = ",\n".join("  %s: %s" % (json.dumps(k), json.dumps(a, ensure_ascii=False)) for k, a in apps.items())
    return '{\n "_about": %s,\n "apps": {\n%s\n }\n}\n' % (json.dumps(head), body), bad, apps


if __name__ == "__main__":
    text, bad, apps = build()
    same = OUT.exists() and OUT.read_text(encoding="utf-8") == text
    print("%d apps, %d pages, %d bundles; %s" % (len(apps), sum(len(a["pages"]) for a in apps.values()), sum(a["kind"] == "bundle" for a in apps.values()), "up to date" if same else "apps.json would change"))
    for b in bad:
        print("  DISAGREE", b)
    if "--apply" in sys.argv and not same:
        OUT.write_text(text, encoding="utf-8")
        print("written", OUT.relative_to(ROOT))
    if "--check" in sys.argv:
        sys.exit(0 if same and not bad else 1)
