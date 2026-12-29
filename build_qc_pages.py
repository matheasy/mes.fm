#!/usr/bin/env python3
"""
build_qc_pages.py -- writes mes.fm/qc/pages.json: every page of the site for the private Quality Control list (mes.fm/qc).

Per page: address, title, section, the date it was added, the date it was last really updated, and the kinds of MES app it is also in.
  addresses, titles, sections   mes.fm/site-index/pages.json (build_site_index.py), plus new top-level pages that list does not know yet
  dates                         one `git log` pass (build_hub_meta.git_log). "Updated" = the newest commit that touched the page or its own
                                folder and changed at most MAX_FILES files, so repo-wide passes do not make every page look new
  apps                          mes.fm/apps/apps.json (build_app_registry.py)
Views are not in here: the page asks api/qc.js for them.

Rows are lists in the order of "cols". Idempotent, dry-runs by default, --apply writes. The pre-commit hook runs it when a page changes.
"""
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

from build_hub_meta import MAX_FILES, RENAMED, git_log

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
OUT = SITE / "qc" / "pages.json"
SKIP = {"httrack", "redirect-stub", "not-found-stub"}
KINDS = {"ios": "iphone", "android": "android", "mac": "mac", "macIntel": "mac", "win": "windows", "msstore": "windows"}
ORDER = ["iphone", "android", "mac", "windows"]
PRIVATE = "Private pages"
# served by the finance app (another Vercel project, see the rewrites in vercel.json): no file here, so no dates
FINANCE = [("/portfolio", "Portfolio"), ("/taxes", "Taxes"), ("/sov", "SOV"), ("/lp", "LP"), ("/assets", "Assets"), ("/random-wallets", "Random Wallets"),
           ("/cash", "Cash"), ("/tokens", "Tokens"), ("/strategy", "Strategy"), ("/summary", "Summary"), ("/ai-trading", "AI Trading"), ("/mfa", "MikeFA")]
OWN = {"/ads", "/search-console", "/dashboard", "/polls-stats", "/comments", "/edits", "/qc", "/stream-prep", "/galleries-studio", "/hf32-simulator"}


def page_file(url):
    rel = url.strip("/")
    for cand in ([rel + "/index.html", rel + ".html"] if rel else ["index.html"]):
        if (SITE / cand).is_file():
            return "mes.fm/" + cand
    return None


def dates(files):
    """page file -> (added, updated). A file belongs to the page whose folder is the closest one above it."""
    folders = {f[:-len("/index.html")]: f for f in files if f.endswith("/index.html") and f != "mes.fm/index.html"}
    old = {"mes.fm/%s/index.html" % a: "mes.fm/%s/index.html" % b for b, a in RENAMED.items()}

    def owner(path):
        if path in files:
            return path
        d = path
        while "/" in d:
            d = d.rsplit("/", 1)[0]
            if d in folders:
                return folders[d]
        return None

    added, updated = {}, {}
    for when, changed in git_log():      # newest first
        small = len(changed) <= MAX_FILES
        for path, st in changed.items():
            f = path if path in files else old.get(path)
            if f and st == "A":
                added[f] = when          # the oldest one wins
            if small:
                o = owner(path)
                if o:
                    updated.setdefault(o, when)
    return {f: (added.get(f, ""), max(updated.get(f, ""), added.get(f, ""))) for f in files}


def build():
    d = json.loads((SITE / "site-index" / "pages.json").read_text(encoding="utf-8"))
    names, rows = [s[1] for s in d["sections"]], {}
    for r in d["p"]:
        if d["templates"][r[3]][0] in SKIP or not page_file(r[0]):
            continue
        rows[r[0]] = [r[1], PRIVATE if r[0] in OWN else names[r[2]]]
    for f in sorted(SITE.glob("*/index.html")):
        url = "/" + f.parent.name
        if url in rows or f.parent.name.startswith("_"):
            continue
        text = f.read_text(encoding="utf-8", errors="replace")
        m = re.search(r"<title>(.*?)</title>", text, re.S)
        title = html.unescape(m.group(1)).strip() if m else url
        if re.search(r"page not found|http-equiv=[\"']refresh", text[:6000], re.I):
            continue
        rows[url] = [title, PRIVATE if url in OWN else "New (not in the Site Index yet)"]
    for url, title in FINANCE:
        rows.setdefault(url, [title, PRIVATE])

    apps = {}
    for a in json.loads((SITE / "apps" / "apps.json").read_text(encoding="utf-8"))["apps"].values():
        for p in a.get("pages", []):
            apps.setdefault("/" + p.strip("/"), set()).update(KINDS[k] for k in a.get("links", {}) if k in KINDS)

    files = {u: page_file(u) for u in rows}
    when = dates({f for f in files.values() if f})
    sections = sorted({r[1] for r in rows.values()}, key=str.lower)
    out = []
    for u in sorted(rows):
        a, b = when.get(files[u], ("", ""))
        if files[u] and not a:
            a = b = b or date.today().isoformat()
        out.append([u, rows[u][0], sections.index(rows[u][1]), a, b, [k for k in ORDER if k in apps.get(u, ())]])
    return {"cols": ["path", "title", "section", "added", "updated", "apps"], "sections": sections, "p": out}


def main():
    data = build()
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    if {k: old.get(k) for k in data} == data:
        print("qc/pages.json up to date (%d pages)" % len(data["p"]))
        return
    print("%d pages, %d sections, %d pages also in an app" % (len(data["p"]), len(data["sections"]), sum(1 for r in data["p"] if r[5])))
    if "--apply" in sys.argv:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        head = json.dumps({"generated": date.today().isoformat(), "cols": data["cols"], "sections": data["sections"]}, ensure_ascii=False, separators=(",", ":"))
        lines = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in data["p"])   # one page per line: small diffs
        OUT.write_text(head[:-1] + ',"p":[\n' + lines + "\n]}\n", encoding="utf-8")
        print("wrote", OUT)
    else:
        print("(dry run -- pass --apply)")


if __name__ == "__main__":
    main()
