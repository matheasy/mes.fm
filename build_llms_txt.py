#!/usr/bin/env python3
"""Write mes.fm/llms.txt: a plain-text guide to mes.fm for AI tools and AI search
(the llms.txt convention, https://llmstxt.org). Built from the site search index
(mes.fm/search/index.json, written by build_search_index.py), so re-run this after
that script. Lists every calculator, tool and math tutorial with its one-line
description, plus the topic hubs; leaves out memes, single posts and redirects.

Dry run by default (prints a summary), --apply writes the file. Idempotent.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(ROOT, "mes.fm")
INDEX = os.path.join(SITE, "search", "index.json")
OUT = os.path.join(SITE, "llms.txt")
BASE = "https://mes.fm"

# Hub pages worth naming even though their sections are not listed one by one.
HUBS = [
    ("/math", "Math tutorials hub: video lessons, Problems Plus, Math Q/A livestream replays"),
    ("/calculators", "All calculators, by category, with search"),
    ("/tools", "All tools (text, time, media, photos, simulations, games), with search"),
    ("/all", "Every MES calculator, tool, game, simulator, mobile app and browser extension"),
    ("/games", "Free browser games (chess, billiards, solitaire, blocks, minesweeper ...)"),
    ("/simulators", "Physics and science simulators"),
    ("/mobile-apps", "MES mobile apps for iPhone and Android"),
    ("/browser", "MES browser extensions"),
    ("/memes", "Math memes"),
    ("/puzzles", "Math puzzles with solutions"),
    ("/livestreams", "MES livestream replays"),
    ("/science", "MES Science hub"),
    ("/crypto", "MES Crypto hub (Bitcoin, Hive)"),
    ("/911", "9/11 Truth hub"),
    ("/hutchison", "Hutchison Effect hub"),
    ("/conspiracy", "Conspiracy hub"),
    ("/search", "Site search"),
    ("/feeds", "RSS feeds"),
]


def clean(s):
    s = " ".join(str(s or "").split())
    return s.replace("[", "(").replace("]", ")")


def short(desc, n=170):
    desc = clean(desc)
    if len(desc) <= n:
        return desc
    cut = desc[:n]
    for end in (". ", "! ", "? "):
        i = cut.rfind(end)
        if i > 60:
            return cut[: i + 1]
    return cut.rsplit(" ", 1)[0] + "..."


def hub_paths():
    """Paths of the cards on calculators.html / tools.html (the real calculators and tools)."""
    import re
    out = set()
    for f in ("calculators.html", "tools.html"):
        fp = os.path.join(SITE, f)
        if not os.path.exists(fp):
            continue
        h = open(fp, encoding="utf-8").read()
        for m in re.finditer(r'<td class="calc-container[^"]*"[^>]*>.*?href="([^"]+)"', h, re.S):
            u = m.group(1).split("#")[0].split("?")[0]
            u = re.sub(r"^https?://(www\.)?mes\.fm", "", u).rstrip("/") or "/"
            if u.endswith(".html"):
                u = u[:-5]
            out.add(u)
    return out


def main():
    apply = "--apply" in sys.argv
    with open(INDEX, encoding="utf-8") as f:
        idx = json.load(f)
    cats = [c[0] for c in idx["cats"]]
    groups = {"calculators": [], "tools": [], "math": []}
    cards = hub_paths()
    seen = set()
    for p in idx["p"]:
        path, title, _where, desc, ci = p[0], p[1], p[2], p[3], p[4]
        cat = cats[ci] if ci < len(cats) else ""
        if path in cards and cat not in groups:
            cat = "calculators"
        if cat not in groups or path in seen:
            continue
        if cat in ("calculators", "tools") and cards and path not in cards:
            continue
        if cat == "math" and path.count("/") > 1:
            continue
        seen.add(path)
        groups[cat].append((clean(title), path, short(desc)))
    for k in groups:
        groups[k].sort(key=lambda t: t[0].lower())

    lines = [
        "# MES.fm (Math Easy Solutions)",
        "",
        "> Free math video tutorials, online calculators, browser tools, physics simulators and games by Math Easy Solutions (MES). "
        "Everything runs in the browser: no sign-up, no account, and files people open in the tools (photos, PDFs, videos, audio) "
        "stay on their own device unless a page clearly says otherwise.",
        "",
        "Notes for AI tools:",
        "- Link to pages without the .html ending (https://mes.fm/percentagecalculator, not /percentagecalculator.html).",
        "- Most calculators accept share links with their inputs in the query string; open the page to see the format.",
        "- /api/* are private serverless functions for these pages, not a public API.",
        "- Full page list: " + BASE + "/sitemap.xml",
        "",
        "## Hubs",
        "",
    ]
    for path, text in HUBS:
        lines.append("- [%s](%s%s): %s" % (path.strip("/").replace("-", " ").title() or "Home", BASE, path, text))
    titles = {"calculators": "Calculators", "tools": "Tools", "math": "Math tutorials"}
    for k in ("calculators", "tools", "math"):
        lines += ["", "## " + titles[k], ""]
        for title, path, desc in groups[k]:
            lines.append("- [%s](%s%s)%s" % (title, BASE, path, (": " + desc) if desc else ""))
    lines += ["", "## Optional", "", "- [Privacy policy](" + BASE + "/privacy-policy)", "- [Terms of use](" + BASE + "/terms)", "- [Contact](" + BASE + "/contact)", ""]
    text = "\n".join(lines)

    old = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else None
    counts = ", ".join("%s %d" % (k, len(v)) for k, v in groups.items())
    if old == text:
        print("llms.txt already up to date (%s)" % counts)
        return
    if apply:
        with open(OUT, "w", encoding="utf-8") as f:
            f.write(text)
        print("wrote %s (%d bytes; %s)" % (os.path.relpath(OUT, ROOT), len(text.encode()), counts))
    else:
        print("would write %s (%d bytes; %s). Run with --apply." % (os.path.relpath(OUT, ROOT), len(text.encode()), counts))


if __name__ == "__main__":
    main()
