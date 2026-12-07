#!/usr/bin/env python3
"""Read-only archive of the old FastComments comments (2026-12-06).

Source: comments_archive_src/fastcomments-2026-12-06.json = every public comment of FastComments tenant
1RGmGBEjdU (809 of the 823 in the account; the other 14 were spam / unapproved), fetched from the widget's
own public endpoint by comments_archive_src/fetch_fastcomments.py and cleaned by clean_fastcomments.py:
spam, links / ads, rude or self-harm text, non-English "breaking news" spam, duplicates and one-liners under
4 words (unless a question or by MES) were dropped, and replies to a dropped comment go with it.
285 comments on 31 pages are kept. No e-mail addresses or user ids are in it (only display names).

Most of those comments were written on the old <slug>.mes.fm subdomains. FastComments keys a thread on the
page address, so since the Sept 2026 move to mes.fm/<slug> they no longer show on the live pages.
This script maps each old address to today's page and writes
  mes.fm/main_js/comments-archive/index.json  {"fc": true|false, "p": {"/path": [file, count, live]}}
  mes.fm/main_js/comments-archive/<n>.json    [{id, p (parent id), n (name), d (date), t (text), a (by MES)}]
live = 1 when the page's address did not change, so the live FastComments widget still shows those
comments; main.js / comments.js then skip the archive for it while "fc" is true.

Since 2026-12-06 the default is "fc": false: main.js / comments.js load mes.fm's own comments (main_js/mes-comments.js,
api/comments.js) instead of the FastComments widget, and the archive is part of that thread on every page that has one.
--fastcomments writes "fc": true (the FastComments widget again, archive shown under it only on moved pages).

Dry run by default; --apply writes.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(ROOT, "mes.fm")
SRC = os.path.join(ROOT, "comments_archive_src", "fastcomments-2026-12-06.json")
OUT = os.path.join(SITE, "main_js", "comments-archive")

# old address -> page, where the slug alone is not right
FIX = {
    "/gpacalculator/87ea05864ad8": "/gpacalculator",  # an old share link
    "/gradecalculator/midterm-grade-calculator": "/midterm-grade-calculator",
    "/gradecalculator/weighted-average-calculator": "/weighted-average-calculator",
}


def new_path(key):
    u = key.split("://", 1)[1]
    host, _, rest = u.partition("/")
    if host == "mes.fm":
        p, live = "/" + rest, 1
    else:
        p, live = "/" + host.split(".")[0] + ("/" + rest if rest else ""), 0
    p = p.rstrip("/") or "/"
    return FIX.get(p, p), live


def exists(p):
    if p == "/":
        return True
    f = SITE + p
    return os.path.exists(f + ".html") or os.path.exists(os.path.join(f, "index.html"))


def main():
    apply = "--apply" in sys.argv
    fc = "--fastcomments" in sys.argv
    data = json.load(open(SRC, encoding="utf-8"))
    pages = {}
    for key, comments in data.items():
        p, live = new_path(key)
        if not exists(p):
            sys.exit("no page for %s -> %s: add it to FIX" % (key, p))
        e = pages.setdefault(p, {"live": live, "c": {}})
        e["live"] = e["live"] and live
        for c in comments:
            e["c"][c["id"]] = {k: c[k] for k in ("id", "p", "n", "d", "t", "a")}
    index = {"fc": fc, "p": {}}
    files = {}
    for i, p in enumerate(sorted(pages, key=lambda x: (-len(pages[x]["c"]), x))):
        cs = sorted(pages[p]["c"].values(), key=lambda c: (c["d"], c["id"]))
        name = "%d.json" % (i + 1)
        index["p"][p] = [name, len(cs), pages[p]["live"]]
        files[name] = cs
        print("%4d %s%s" % (len(cs), p, "  (still on FastComments)" if pages[p]["live"] else ""))
    print("%d comments on %d pages; fc=%s" % (sum(len(v) for v in files.values()), len(files), fc))
    if not apply:
        print("dry run: --apply writes")
        return
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".json"):
            os.remove(os.path.join(OUT, f))
    for name, cs in files.items():
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
            json.dump(cs, fh, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    print("wrote", OUT)


if __name__ == "__main__":
    main()
