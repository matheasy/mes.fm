#!/usr/bin/env python3
"""Adds the "More like this" side column (300x250 ad slot + a short list of related pages) to individual
calculator / article / meme / fact pages -- NOT the wide gallery/hub pages.

Layout (main_js/aside.css, behaviour main_js/aside.js):
  >= 1200px  two columns: the usual content column + a 300px aside, sticky under the floating bar, with a small
             button that moves it to the other side (remembered in localStorage).
  <  1200px  no columns, no ad -- the related-pages list just sits under the content.

Each page gets, all delimited by markers so a re-run replaces rather than duplicates:
  * <!-- MES-ASIDE-HEAD -->  aside.css link + a tiny inline script applying the saved side before first paint
  * class `has-aside` on #outer-container
  * <!-- MES-ASIDE -->       the <aside> itself, just before the .outer-page-content close (right after .page-content)
  * <!-- MES-ASIDE-JS -->    aside.js (flip button, ad injection, one random card from main_js/aside-random.json)

Related pages are static links (crawlable, so they double as internal linking), picked deterministically by rotating
through the family's list so every page gets about the same number of inbound links; one extra random card is added
client-side.

AD SLOT: it is a placeholder until you create a 300x250 display ad unit in AdSense and run
    python3 add_sidebar.py --apply --ad-slot 1234567890
(re-running without --ad-slot keeps whatever slot each page already has). With no slot the ad box is hidden and
nothing is requested; append ?aside-debug to any page URL to see where it will sit. Never put the slot on pages that
must stay ad-free (youtubemoney, contact/privacy/donate, graphic 9/11 mirrors) -- they are not in FAMILIES.

Pilot family: percentagecalculator. Add a family to FAMILIES to roll it out.
Idempotent; **dry-runs by default (-v lists every page), --apply writes.**  --remove strips the aside again.
"""
import argparse
import hashlib
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(ROOT, "mes.fm")
ASSET_V = "2"  # bump when aside.css / aside.js change (cache-busting ?v=)

DEFAULT_SLOT = "8429975111"  # AdSense display unit "Sidebar 300x250" (fixed 300x250)

# Calculators offered as the cross-link card (the family's own is left out); logo is /<slug>/img/logo.png.
CALCS = [
    ("Percentage Calculator", "/percentagecalculator"),
    ("Grade Calculator", "/gradecalculator"),
    ("GPA Calculator", "/gpacalculator"),
    ("BMI Calculator", "/bmicalculator"),
    ("Mortgage Calculator", "/mortgagecalculator"),
]

# A family = one calculator/tool mini-site under mes.fm/<slug>. `sections` are its gallery-item folders (dir, card label,
# ring offsets or None for the default); the top-level pages that are not galleries (tutorials, formulas ...) become
# the "articles". Gallery/list pages (HUB-WIDE-LAYOUT), numeric pagination pages, tool-shell pages (data-tool) and `skip`
# files never get an aside. Left out on purpose: pokemongocalculator (a page or two, own layout; vatcalculator became a tool-shell page in the "tools" collection, 2026-10-03),
# timer + speedreader tool pages, and the build.mjs / Hive-mirror pages.
FAMILIES = {
    "percentagecalculator": {
        "name": "Percentage Calculator",
        "article_kind": "Tutorial",
        "sections": [("memes", "Meme", (1, 13)), ("interesting-facts", "Interesting fact", (1, 7))],
    },
    "gradecalculator": {
        "name": "Grade Calculator",
        "article_kind": "Tutorial",
        "skip": ["br.html"],  # the Portuguese page
        "sections": [("memes", "Meme", None), ("study-tips", "Study tip", None)],
    },
    "gpacalculator": {"name": "GPA Calculator", "article_kind": "Guide", "sections": []},
    "bmicalculator": {
        "name": "BMI Calculator",
        "article_kind": "Guide",
        "sections": [("memes", "Meme", None), ("health-tips", "Health tip", None), ("sports", "Sports BMI list", None)],
    },
    "mortgagecalculator": {
        "name": "Mortgage Calculator",
        "article_kind": "Guide",
        "sections": [("dream-homes", "Dream home", None), ("financial-advice", "Financial advice", None)],
    },
    "inflationcalculator": {
        "name": "Inflation Calculator",
        "article_kind": "Guide",
        "sections": [("money-facts", "Money fact", None)],
    },
    # mes.fm-level galleries: no calculator of their own -- the "calc" card is the gallery hub, thumbnails live in mes.fm/img/
    "memes": {
        "name": "MES Memes",
        "hub": {"url": "/memes", "title": "More Math Memes", "kind": "Gallery", "img": "/img/memes-icon.jpg"},
        "thumb_dir": "img/memes-thumbnail",
        "articles": False,
        "sections": [("", "Meme", None)],
    },
    "puzzles": {
        "name": "MES Puzzles",
        "hub": {"url": "/puzzles", "title": "More Math Puzzles", "kind": "Gallery", "img": "/img/puzzles-icon.jpg"},
        "thumb_dir": "img/memes-thumbnail",  # puzzle thumbnails share the memes folder
        "articles": False,
        "hide_files": ["solution.html"],  # solution pages get the aside but are never recommended
        "sections": [("", "Puzzle", None)],
    },
    # the stand-alone tools and rebuilt calculators (separate folders, tool-shell pages): one collection, each recommends the others.
    # Not "stats": its wide table needs the full 75em, so it has no sidebar (commit 7d9da3f98) and must not be re-added.
    "tools": {
        "name": "MES Tools",
        "hub": {"url": "/tools", "title": "All MES Tools", "kind": "Gallery", "img": "/img/tools-icon.jpg"},
        "collection": [
            ("emoji", "Tool"), ("paste", "Tool"), ("pdf-tools", "Tool"), ("chords", "Tool"), ("metronome", "Tool"), ("tuner", "Tool"), ("notes", "Tool"), ("notes-record", "Tool", "hide"), ("compress", "Tool"), ("compress-video", "Tool"), ("video", "Tool"), ("convert-video", "Tool"), ("docx", "Tool"), ("text", "Tool"), ("excel", "Tool"), ("font-finder", "Tool"), ("fonts", "Tool"), ("llm-simulator", "Tool"), ("projectile-motion-simulator", "Tool"), ("circuit-simulator", "Tool"), ("hookes-law-simulator", "Tool"), ("lens-mirror-simulator", "Tool"), ("half-life-simulator", "Tool"), ("standing-wave-simulator", "Tool"), ("ideal-gas-simulator", "Tool"), ("school-physics", "Tool"), ("letter-recognition", "Tool"), ("neural-network-playground", "Tool"), ("redshift-simulator", "Tool"), ("youtubemoney", "Calculator"), ("vatcalculator", "Calculator"), ("mortgagecalculator", "Calculator"), ("gradecalculator", "Calculator"), ("gpacalculator", "Calculator"), ("calculadora-gpa", "Calculator", "hide"), ("calculateur-gpa", "Calculator", "hide"), ("calculadora-gpa-pt", "Calculator", "hide"), ("gpa-jisuanqi", "Calculator", "hide"), ("gpa-calculator-hindi", "Calculator", "hide"), ("bmicalculator", "Calculator"), ("calculadora-imc", "Calculator", "hide"), ("calculadora-imc-pt", "Calculator", "hide"), ("kalkulator-bmi", "Calculator", "hide"), ("calcul-imc", "Calculator", "hide"), ("bmi-rechner", "Calculator", "hide"), ("calcolo-bmi", "Calculator", "hide"), ("vucut-kitle-indeksi", "Calculator", "hide"), ("tinh-chi-so-bmi", "Calculator", "hide"), ("kalkulator-bmi-pl", "Calculator", "hide"), ("hasibat-kutlat-al-jism", "Calculator", "hide"), ("bmi-calculator-hindi", "Calculator", "hide"), ("photo", "Tool"), ("draw", "Tool"), ("3d-studio", "Tool"), ("911-3d", "Tool"), ("brick-builder", "Tool"), ("brick-crash-test", "Tool"), ("audio", "Tool"), ("audio-editor-hindi", "Tool", "hide"), ("audio-editor-bangla", "Tool", "hide"), ("audio-editor-tamil", "Tool", "hide"), ("audio-editor-telugu", "Tool", "hide"), ("audio-editor-marathi", "Tool", "hide"), ("audio-editor-urdu", "Tool", "hide"), ("editor-de-audio", "Tool", "hide"), ("editor-de-audio-pt", "Tool", "hide"), ("editor-audio", "Tool", "hide"), ("pdf", "Tool"), ("merge-pdf", "Tool"), ("split-pdf", "Tool"), ("organize-pdf", "Tool"), ("jpg-to-pdf", "Tool"), ("pdf-to-jpg", "Tool"), ("compress-pdf", "Tool"), ("bmr-calculator", "Calculator"), ("midterm-grade-calculator", "Calculator"), ("cwa-calculator", "Calculator"), ("primes", "Calculator"), ("cryptography", "Tool"), ("quantum-cryptography", "Tool"), ("quantum-safe-check", "Tool"), ("relative-speed-calculator", "Calculator"), ("relative-time-calculator", "Calculator"), ("practice-tests", "Tool"), ("fsa-grade-4-numeracy", "Tool"), ("fsa-grade-4-literacy", "Tool"), ("fsa-grade-7-numeracy", "Tool"), ("fsa-grade-7-literacy", "Tool"), ("grade-3-math-practice-test", "Tool"), ("grade-5-math-practice-test", "Tool"), ("grade-6-math-practice-test", "Tool"), ("grade-8-math-practice-test", "Tool"), ("grade-10-numeracy-practice-test", "Tool"), ("bmi-tracker", "Calculator"), ("bmi-calculator-kids", "Calculator"), ("shear-stress-calculator", "Calculator"), ("bending-stress-calculator", "Calculator"), ("luders-bands", "Calculator"), ("ductile-fracture-simulator", "Calculator"), ("tensile-test-simulator", "Calculator"), ("youngs-modulus-calculator", "Calculator"), ("materials", "Calculator"), ("matrix-calculator", "Calculator"), ("trigonometry", "Calculator"), ("geometry", "Calculator"), ("shapes-calculator", "Calculator"), ("pregnancy-calorie-calculator", "Calculator"), ("body-surface-area-calculator", "Calculator"), ("one-rep-max-calculator", "Calculator"), ("sleep-calculator", "Calculator"), ("calories-burned-calculator", "Calculator"), ("protein-intake-calculator", "Calculator"), ("pace-calculator", "Calculator"), ("waist-to-hip-ratio-calculator", "Calculator"), ("heart-rate-zone-calculator", "Calculator"), ("tdee-calculator", "Calculator"), ("water-intake-calculator", "Calculator"), ("ideal-weight-calculator", "Calculator"), ("macro-calculator", "Calculator"), ("body-fat-calculator", "Calculator"), ("weighted-average-calculator.html", "Calculator"), ("latex", "Tool"), ("timezone", "Tool"), ("symbols", "Tool"),
            ("speedreader", "Tool"), ("pronounce", "Tool"), ("define", "Tool"), ("bible", "Tool"), ("tetragrammaton", "Tutorial"), ("timer", "Tool"), ("clock", "Tool"), ("reminder", "Tool"), ("jump-start", "Tool"), ("plants", "Tool"), ("how-a-car-works", "Tool"), ("workout-planner", "Tool"), ("birthday", "Tool"), ("zodiac", "Tool"), ("enigma", "Tool"), ("countdown-timer", "Tool"), ("stopwatch", "Tool"), ("alarm-clock", "Tool"), ("pomodoro-timer", "Tool"), ("interval-timer", "Tool"), ("new-year-countdown", "Tool"), ("new-years-resolutions", "Tool"), ("countdown-to-date", "Tool"), ("youtube-thumbnail", "Tool"), ("share", "Tool"), ("search", "Tool"), ("calendar", "Tool"), ("copy-text", "Tool"), ("crm", "Tool"), ("translate", "Tool"), ("image-to-text", "Tool"), ("unit-conversion", "Calculator"), ("calculator", "Calculator"), ("2d-graphing-calculator", "Calculator"), ("3d-graphing-calculator", "Calculator"), ("days-between-dates-calculator", "Calculator"),
            ("cas-calculator", "Calculator"), ("ovulation-calculator", "Calculator"), ("period-calculator", "Calculator"), ("due-date-calculator", "Calculator"), ("baby-growth-percentile-calculator", "Calculator"), ("baby-feeding-log", "Tool"), ("contraction-timer", "Tool"), ("pregnancy-test-calculator", "Calculator"), ("conception-date-calculator", "Calculator"), ("weeks-pregnant-calculator", "Calculator"), ("derivative-calculator", "Calculator"), ("integral-calculator", "Calculator"),
            ("blocks", "Game"), ("hover-racer", "Game"), ("droplet", "Game"), ("bubble-burst", "Game"), ("clicker", "Game"), ("rock-rumble", "Game"), ("jet-ski-racing", "Game"), ("parking-game", "Game"), ("avatar", "Tool"), ("landsnip", "Game"), ("solstice", "Tool"), ("optical-illusions", "Tool"), ("falling-plank-simulator", "Tool"), ("protractor", "Tool"), ("eye-test", "Tool"), ("darkroom", "Tool"), ("image-converter", "Tool"), ("upscale", "Tool"), ("scan", "Tool"), ("watermark-remover", "Tool"), ("ascii", "Tool"), ("app-screenshots", "Tool"), ("parallax", "Tool"), ("shaders", "Tool"), ("sfx", "Tool"), ("pet-lookalike", "Game"), ("spook-calculator", "Tool"), ("record", "Tool"), ("screenshot", "Tool"), ("reverse-image-search", "Tool"), ("ai-detector", "Tool"), ("exif-viewer", "Tool"), ("gps-camera", "Tool"), ("gallery", "Tool"), ("maps", "Tool"), ("flights", "Tool"), ("weather", "Tool"), ("domain-lookup", "Tool"), ("site-traffic", "Tool"), ("ping", "Tool"), ("feeds", "Tool"), ("narration", "Tool"), ("audiobook", "Tool"), ("polls", "Tool"), ("email", "Tool"), ("ai", "Tool"), ("ai-es", "Tool", "hide"), ("ai-pt", "Tool", "hide"), ("ai-fr", "Tool", "hide"), ("ai-de", "Tool", "hide"), ("ai-tr", "Tool", "hide"), ("ai-ru", "Tool", "hide"), ("ai-zh", "Tool", "hide"), ("ai-hi", "Tool", "hide"), ("ai-id", "Tool", "hide"), ("ai-vi", "Tool", "hide"), ("ai-ar", "Tool", "hide"), ("ai-fa", "Tool", "hide"), ("party", "Tool"), ("stream-chat", "Tool"), ("typing-test", "Tool"), ("typing-test-transcribe", "Tool"), ("typing-test-voice", "Tool"), ("mic-test", "Tool"), ("youtube-audio", "Tool"), ("transcript", "Tool"), ("watch", "Tool"), ("database", "Tool"), ("telegram", "Tool"), ("x", "Tool"), ("file-check", "Tool"), ("password-check", "Tool"), ("crypto-explorer", "Tool"), ("hive-security", "Tool"), ("storage", "Tool"), ("files", "Tool"), ("browser-storage", "Tool"), ("signals", "Tool"), ("signals-fa", "Tool", "hide"), ("signals-ar", "Tool", "hide"), ("signals-es", "Tool", "hide"), ("signals-pt", "Tool", "hide"), ("signals-tr", "Tool", "hide"), ("signals-ru", "Tool", "hide"), ("signals-zh", "Tool", "hide"), ("signals-hi", "Tool", "hide"), ("signals-id", "Tool", "hide"), ("signals-vi", "Tool", "hide"), ("signals-de", "Tool", "hide"), ("signals-fr", "Tool", "hide"), ("elections", "Tool"), ("world-war-odds", "Tool"), ("iran-war-tracker", "Tool"), ("iran-war-tracker-fa", "Tool", "hide"), ("iran-war-tracker-ar", "Tool", "hide"), ("iran-war-tracker-es", "Tool", "hide"), ("iran-war-tracker-pt", "Tool", "hide"), ("iran-war-tracker-tr", "Tool", "hide"), ("iran-war-tracker-ru", "Tool", "hide"), ("iran-war-tracker-zh", "Tool", "hide"), ("iran-war-tracker-hi", "Tool", "hide"), ("iran-war-tracker-id", "Tool", "hide"), ("iran-war-tracker-vi", "Tool", "hide"), ("iran-war-tracker-de", "Tool", "hide"), ("iran-war-tracker-fr", "Tool", "hide"), ("debt-clock", "Tool"), ("market-cap", "Tool"), ("sp500", "Tool"), ("investment-tracker", "Tool"), ("compound-interest-calculator", "Calculator"), ("expense-splitter", "Calculator"), ("compound-interest-explained", "Tutorial"), ("loan-calculator", "Calculator"), ("time-calculator", "Calculator"), ("shared-dna-calculator", "Calculator"), ("taxi-fare-calculator", "Calculator"), ("fuel-cost-calculator", "Calculator"), ("tip-calculator", "Calculator"), ("age-calculator", "Calculator"), ("poker", "Tool"), ("backgammon", "Tool"), ("math-duel", "Tool"), ("tic-tac-toe", "Tool"), ("minesweeper", "Tool"), ("solitaire", "Game"), ("spider-solitaire", "Game"), ("click-test", "Tool"), ("connect-four", "Tool"), ("free-kick", "Game"), ("golf", "Game"), ("basketball", "Game"), ("bowling", "Game"), ("curling", "Game"), ("chess", "Tool"), ("billiards", "Tool"), ("8-ball", "Tool"), ("9-ball", "Tool"), ("snooker", "Tool"), ("nba-picks", "Tool"), ("nfl-picks", "Tool"), ("mlb-picks", "Tool"), ("nhl-picks", "Tool"), ("la-liga-picks", "Tool"), ("premier-league-picks", "Tool"), ("march-madness", "Tool"), ("statistics-calculator", "Calculator"), ("birthday-personality", "Tool"), ("animal-personality", "Tool"), ("seo", "Tool"), ("random-number-generator", "Tool"), ("nhl-stats", "Tool"), ("iq-test", "Tool"), ("random-generators", "Tool"), ("dice-roller", "Tool"), ("dice-templates", "Tool"), ("archive", "Tool"), ("tracking", "Tool"), ("time-dilation-explained", "Tutorial"), ("julia-set-explorer", "Tool"), ("browser", "Tool"), ("videospeed", "Tool"), ("read-aloud", "Tool"), ("dark-mode", "Tool"), ("volume-booster", "Tool"), ("text-size", "Tool"), ("brave-setup", "Tool"), ("fluid-simulator", "Tool"), ("light-in-a-medium", "Tool"), ("black-hole-simulator", "Tool"), ("mandelbrot", "Tool"), ("buddhabrot", "Tool"), ("time-dilation", "Tool"), ("metric-tensor", "Tool"), ("orbit-simulator", "Tool"), ("space-shuttle-simulator", "Tool"), ("double-pendulum", "Tool"), ("crash-physics", "Tool"), ("bridge-builder", "Tool"), ("car-sandbox", "Tool"), ("bike-ride", "Tool"), ("vancouver-train-ride", "Tool"), ("flight-simulator", "Game"), ("gta", "Tool"), ("gta-stunt-jump-simulator", "Tool"), ("gta-6-countdown", "Tool"), ("gta-6-download-time", "Tool"), ("gta-6-map", "Tool"), ("gta-music", "Tool"), ("neuron-simulator", "Tool"), ("spin-simulator", "Tool"), ("multibody-simulator", "Tool"), ("gyroscope-simulator", "Tool"), ("spin-half", "Tool"), ("quaternions", "Tool"), ("maxwell-vortices", "Tool"), ("spin-wave-field", "Tool"), ("gnm", "Tool"), ("negative-index", "Tool"), ("hologram", "Tool"), ("quantum-computing", "Tool"), ("heart-simulator", "Tool"), ("hand-anatomy", "Tool"), ("quantum", "Tool"), ("quantum-tunneling", "Tool"), ("quantum-double-slit", "Tool"), ("quantum-entanglement", "Tool"), ("hydrogen-atom", "Tool"), ("quantum-calculator", "Tool"), ("hutchison-effect-simulator", "Tool"), ("electromagnetic-fields-simulator", "Tool"), ("magnetic-isopotentials", "Tool"), ("grounding-rod-simulator", "Tool"), ("home-wiring", "Tool"), ("3d-fluid-simulator", "Tool"), ("photoelectric-effect-simulator", "Tool"), ("faster-than-light-shadow-simulator", "Tool"), ("reynolds-number-calculator", "Calculator"), ("sum-of-integers-calculator", "Calculator"), ("infinite-series-calculator", "Calculator"), ("alternating-series-calculator", "Calculator"), ("gematria", "Calculator"), ("impermanent-loss-calculator", "Calculator"), ("earth-curvature-calculator", "Calculator"), ("search-engines", "Tool"),
        ],
        "articles": False,
        "sections": [("", "Tool", None)],
    },
    # the 2016 YouTuber-earnings meme pages (the calculator itself is a tools-family page, built by build_tool_apps.py). Ad-free: see NO_AD_DIRS.
    "youtubemoney": {
        "name": "YouTube Money Calculator",
        "calc_title": "YouTube Money Calculator",
        "calc_kind": "Calculator",
        "calc_patch": False,
        "articles": False,
        "sections": [("youtubers", "YouTuber (2016)", None)],
    },
    "pokemongocalculator": {"name": "Pokemon Go Calculator", "article_kind": "Guide", "sections": []},
    "timer": {  # only the inspirational-quotes pages: the Timer page itself is a tool shell
        "name": "Timer",
        "calc_title": "Timer",
        "calc_kind": "Tool",
        "calc_patch": False,
        "article_kind": "Guide",
        "sections": [("inspirational-quotes", "Quote", None)],
    },
}

HEAD_BLOCK = (
    '<!-- MES-ASIDE-HEAD --><link rel="stylesheet" href="/main_js/aside.css?v={v}">'
    "<script>try{{if(localStorage.getItem('asideSide')==='left')document.documentElement.classList.add('aside-left')}}catch(e){{}}try{{if(localStorage.getItem('pageWide')==='1')document.documentElement.classList.add('page-wide')}}catch(e){{}}try{{if(localStorage.getItem('pageMode')==='theatre')document.documentElement.classList.add('page-theatre')}}catch(e){{}}try{{if(localStorage.getItem('asideHidden')==='1')document.documentElement.classList.add('aside-hidden')}}catch(e){{}}</script>"
    "<!-- /MES-ASIDE-HEAD -->"
)
JS_BLOCK = '<!-- MES-ASIDE-JS --><script src="/main_js/aside.js?v={v}" defer></script><!-- /MES-ASIDE-JS -->'

BLOCK_RE = re.compile(r"<!-- MES-ASIDE -->.*?<!-- /MES-ASIDE -->\n?", re.S)
HEAD_RE = re.compile(r"<!-- MES-ASIDE-HEAD -->.*?<!-- /MES-ASIDE-HEAD -->", re.S)
JS_RE = re.compile(r"<!-- MES-ASIDE-JS -->.*?<!-- /MES-ASIDE-JS -->", re.S)
SLOT_RE = re.compile(r'class="mes-aside__ad" data-ad-slot="([^"]*)"')
OUTER_RE = re.compile(r'(<div id="outer-container" class="outer-container)( has-aside)?(")')
TITLE_RE = re.compile(r'<h1 class="page-title">(.*?)</h1>', re.S)
MAIN_IMG_RE = re.compile(r'data-src="[^"]*/img/memes/([^"/]+)\.[A-Za-z]+"')
NUMERIC_STUB = re.compile(r"^\d+\.html$")  # 1.html, 2.html ... are "Page Not Found" pagination stubs


def read(path):
    with open(path, encoding="utf-8", newline="") as f:  # newline="": keep CRLF pages byte-for-byte
        return f.read()


def title_of(text, fallback):
    m = TITLE_RE.search(text)
    t = re.sub(r"<[^>]+>", "", m.group(1)).strip() if m else ""
    return re.sub(r"\s+", " ", t) or fallback


def is_gallery(text):
    return "HUB-WIDE-LAYOUT" in text


def thumb_index(fam_dir, thumb_dir=None):
    """{stem: url} of every *-thumbnail(-2) image under the family's img/ folder (or under SITE/<thumb_dir>)."""
    if thumb_dir:
        base, prefix = os.path.join(SITE, thumb_dir), "/" + thumb_dir
    else:
        base, prefix = os.path.join(fam_dir, "img"), "/%s/img" % os.path.basename(fam_dir)
    idx = {}
    for p in glob.glob(os.path.join(base, "**", "*-thumbnail*.*"), recursive=True):
        stem = os.path.splitext(os.path.basename(p))[0]
        idx.setdefault(stem, prefix + "/" + os.path.relpath(p, base).replace(os.sep, "/"))
    return idx


def page_url(family, path):
    rel = os.path.relpath(path, os.path.join(SITE, family)).replace(os.sep, "/")[:-5]
    return "/" + family + ("" if rel == "index" else "/" + rel)


def build_catalog(family, cfg):
    fam_dir = os.path.join(SITE, family)
    logo = "/%s/img/logo.png" % family
    thumbs = {} if cfg.get("collection") else thumb_index(fam_dir, cfg.get("thumb_dir"))
    if cfg.get("hub"):  # no calculator page: the "calc" card is a gallery hub and nothing is patched for it
        h = cfg["hub"]
        calc = {"path": None, "url": h["url"], "title": h["title"], "img": h["img"], "logo": False, "kind": h["kind"], "patch": False}
        logo = h["img"]
    else:
        index_path = os.path.join(fam_dir, "index.html")
        calc = {"path": index_path, "url": "/" + family, "title": cfg.get("calc_title") or title_of(read(index_path), cfg["name"]),
                "img": logo, "logo": True, "kind": cfg.get("calc_kind", "Calculator"), "patch": cfg.get("calc_patch", True)}
    cat = {"calc": calc, "articles": [], "sections": []}
    hide_files = cfg.get("hide_files", [])
    if cfg.get("articles", True):
        for path in sorted(glob.glob(os.path.join(fam_dir, "*.html"))):
            fn = os.path.basename(path)
            text = read(path)
            if fn == "index.html" or fn in cfg.get("skip", []) or NUMERIC_STUB.match(fn) or is_gallery(text) or "data-tool" in text:
                continue
            cat["articles"].append({"path": path, "url": page_url(family, path), "title": title_of(text, fn[:-5]),
                                    "img": logo, "logo": True, "kind": cfg["article_kind"]})
    if cfg.get("collection"):
        items = []
        for entry in cfg["collection"]:
            slug, kind = entry[0], entry[1]     # a 3rd element "hide": the page gets the sidebar but is never recommended (translated BMI pages)
            sub_page = slug.endswith(".html")   # "<folder>/<page>.html": a tool page inside another site's folder (Weighted Average Calculator)
            path = os.path.join(SITE, slug) if sub_page else os.path.join(SITE, slug, "index.html")
            logo_url = "/%s/img/logo.png" % slug.split("/")[0]
            if sub_page: slug = slug[:-5]
            if not os.path.exists(path):   # listed by a session whose page is not built yet: skip it instead of crashing every run
                print("  (skipping %s: page not built yet)" % slug)
                continue
            if not os.path.exists(os.path.join(SITE, logo_url.lstrip("/"))):   # sub-pages of a brand (timer family, weighted average) have no folder of their own
                for alt in ("/img/%s-logo.png" % slug, "/gradecalculator/img/logo-512.png" if slug == "weighted-average-calculator" else "", "/pdf/img/logo.png" if slug.endswith("-pdf") or slug in ("jpg-to-pdf", "pdf-to-jpg") else ""):
                    if alt and os.path.exists(os.path.join(SITE, alt.lstrip("/"))):
                        logo_url = alt
                        break
            items.append({"path": path, "url": "/" + slug, "title": title_of(read(path), slug), "img": logo_url, "logo": True,
                          "kind": kind, "section": 0, "hide": len(entry) > 2 and entry[2] == "hide"})
        cat["sections"].append(items)
        return cat
    for d, kind, _ in cfg["sections"]:
        items = []
        for path in sorted(glob.glob(os.path.join(fam_dir, d, "**", "*.html"), recursive=True)):
            fn = os.path.basename(path)
            text = read(path)
            if NUMERIC_STUB.match(fn) or is_gallery(text) or "data-tool" in text:
                continue
            slug = fn[:-5]
            img = thumbs.get(slug + "-thumbnail-2") or thumbs.get(slug + "-thumbnail")
            if not img:  # slug differs from the image name (double hyphens ...): go by the page's own main image
                m = MAIN_IMG_RE.search(text)
                if m:
                    img = thumbs.get(m.group(1) + "-thumbnail-2") or thumbs.get(m.group(1) + "-thumbnail")
            items.append({"path": path, "url": page_url(family, path), "title": title_of(text, slug),
                          "img": img or logo, "logo": img is None, "kind": kind, "section": len(cat["sections"]),
                          "hide": fn in hide_files})
        cat["sections"].append(items)
    return cat


def rot(items, i, offsets, exclude=()):
    """Pick one item per offset from a ring, starting after index i, skipping self / duplicates."""
    out, n = [], len(items)
    if not n:
        return out
    for off in offsets:
        for step in range(n):
            cand = items[(i + off + step) % n]
            if cand["url"] not in exclude and cand not in out:
                out.append(cand)
                break
    return out


def hpick(items, key, count, exclude=()):
    """Pick `count` items for one page by a fixed hash of (page, item) ("rendezvous hashing"), skipping `exclude` urls. Every page gets its
    own spread of picks, inbound links stay even, and adding or removing an item only changes the few pages where that item ranks in the top
    `count`. (Until 2026-11-05 picks rotated by the page's position in the list, so one new tool reshuffled ~170 pages on the next run.)"""
    ranked = sorted((c for c in items if c["url"] not in exclude), key=lambda c: hashlib.md5((key + "|" + c["url"]).encode("utf-8")).hexdigest())
    out = []
    for c in ranked:
        if c not in out:
            out.append(c)
        if len(out) >= count:
            break
    return out


def other_calc(family, key, count, exclude=()):
    others = [{"url": u, "title": t, "img": u + "/img/logo.png", "logo": True, "kind": "Calculator"}
              for t, u in CALCS if u != "/" + family]
    return hpick(others, key + "#calc", count, exclude)


MAX_STATIC = 4  # + 1 random card added client-side: keeps the sticky aside (ad + list) shorter than a laptop viewport


def recs_for(family, page, cat, cfg):
    """The static related cards for one page (the extra random one is added by aside.js)."""
    calc = cat["calc"]
    self_url = page["url"]
    if page.get("section") is not None:
        items = [it for it in cat["sections"][page["section"]] if not it.get("hide")]
        offs = cfg["sections"][page["section"]][2] or (1, max(2, len(items) // 7))
        i = items.index(page) if page in items else len(self_url)  # hidden (e.g. solution) pages: stable spread
        near = rot(items, i, offs[:1], (self_url,))   # the next item in the list (adding one changes only its neighbour)
        cards = near + hpick(items, self_url, len(offs) - 1, (self_url,) + tuple(c["url"] for c in near)) + [calc] + other_calc(family, self_url, 1, (self_url,))
    else:  # the calculator itself, or a tutorial/article page
        arts = cat["articles"]
        j = arts.index(page) if page in arts else -1
        ordered = arts[j + 1:] + arts[:j] if j >= 0 else arts
        first = [it for it in next((sec for sec in cat["sections"] if sec), []) if not it.get("hide")]
        cards = ordered[:2] + ([calc] if page is not calc else []) + other_calc(family, self_url, 1 if first else 3, (self_url,))
        cards += hpick(first, self_url, 1, (self_url,))
    seen, out = set(), []
    for c in cards:
        if c["url"] != self_url and c["url"] not in seen:
            seen.add(c["url"])
            out.append(c)
    return out[:MAX_STATIC]


def card_html(c):
    return (
        '<li><a class="mes-aside__card" href="{u}"><img class="mes-aside__img{lg}" src="{i}" width="56" height="56" '
        'loading="lazy" alt=""><span class="mes-aside__text"><span class="mes-aside__name">{t}</span>'
        '<span class="mes-aside__tag">{k}</span></span></a></li>'
    ).format(u=html.escape(c["url"], quote=True), i=html.escape(c["img"], quote=True),
             lg=" mes-aside__img--logo" if c.get("logo") else "", t=c["title"], k=c["kind"])


AD_OK_PAGES = ("youtubemoney/index.html",)   # the YouTube Money calculator itself carries ads since 2026-11-13; its 2016 meme archive does not
NO_AD_DIRS = ("youtubemoney",)   # these pages must never carry ads (except AD_OK_PAGES): empty slot (no top ad) + data-no-ads (aside.js skips the 300x600 unit)


def aside_html(family, cfg, cards, slot, no_ads=False):
    return (
        "<!-- MES-ASIDE -->\n"
        '<aside id="mes-aside" class="mes-aside" data-aside-family="{fam}"' + (' data-no-ads="1"' if no_ads else "") + ' aria-label="More from {name}">'
        '<div class="mes-aside__sticky">'
        '<div class="mes-aside__ad" data-ad-slot="{slot}"></div>'
        '<div class="mes-aside__head"><h2 class="mes-aside__title-h">More like this</h2>'
        '<button type="button" class="mes-aside__flip" aria-label="Move this sidebar to the other side" '
        'title="Move sidebar to the other side">&#8644;</button></div>'
        '<ul class="mes-aside__list">{cards}</ul>'
        "</div></aside>\n"
        "<!-- /MES-ASIDE -->\n"
    ).format(fam=family, name=cfg["name"], slot=html.escape(slot, quote=True), cards="".join(card_html(c) for c in cards))


def insert_aside(text, block):
    """Put the block just before the </div> that closes .outer-page-content (the last </div> before <!-- side bar -->)."""
    marker = text.find("<!-- side bar -->")
    if marker == -1:
        return None
    end = text.rfind("</div>", 0, marker)
    if end == -1 or 'class="outer-page-content"' not in text[:marker]:
        return None
    return text[:end] + block + text[end:]


def patch_page(text, block, remove):
    """Return new text, or None when the page has no anchor to insert at."""
    text = BLOCK_RE.sub("", text)
    text = HEAD_RE.sub("", text)
    text = JS_RE.sub("", text)
    text = OUTER_RE.sub(lambda m: m.group(1) + m.group(3), text)
    if remove:
        return text
    if "</head>" not in text or "</body>" not in text or '<div id="outer-container" class="outer-container"' not in text:
        return None
    new = insert_aside(text, block)
    if new is None:
        return None
    new = new.replace("</head>", HEAD_BLOCK.format(v=ASSET_V) + "</head>", 1)
    # keep a stable order with add_bottom_ad.py's script tag (aside first, bottom ad last) so either can be re-run
    anchor = "<!-- MES-BOTTOM-AD-JS -->" if "<!-- MES-BOTTOM-AD-JS -->" in new else "</body>"
    new = new.replace(anchor, JS_BLOCK.format(v=ASSET_V) + anchor, 1)
    new, n = re.subn(r'(<div id="outer-container" class="outer-container)(")', r"\1 has-aside\2", new, count=1)
    return new if n else None


def only_match(path, only, site):
    """--only: True when the page is one of the named ones (folder slug = its index.html, or a path relative to mes.fm/)."""
    if not only:
        return True
    rel = os.path.relpath(str(path), str(site)).replace(os.sep, "/")
    return any(rel in (o, o + "/index.html", o + ".html") for o in only)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry run)")
    ap.add_argument("-v", "--verbose", action="store_true", help="list every page")
    ap.add_argument("--family", action="append", help="only this family (repeatable); default all in FAMILIES")
    ap.add_argument("--ad-slot", default=None, help="AdSense data-ad-slot for the 300x250 unit (default: keep each page's, else the Sidebar 300x250 unit)")
    ap.add_argument("--remove", action="store_true", help="strip the aside from the selected families")
    ap.add_argument("--only", default="", help="only these pages, by folder (comma separated, e.g. --only=photo,fonts; a page file without a folder: weighted-average-calculator): the other pages are left alone, so a one-tool rebuild touches only that tool")
    args = ap.parse_args()
    only = [o.strip().strip("/") for o in args.only.split(",") if o.strip()]

    total = changed = 0
    skipped = []
    random_json = {}
    for family, cfg in FAMILIES.items():
        if args.family and family not in args.family:
            continue
        cat = build_catalog(family, cfg)
        items = [it for sec in cat["sections"] for it in sec]
        random_json[family] = [{"u": c["url"], "t": html.unescape(c["title"]), "i": c["img"], "k": c["kind"]} for c in items if not c.get("hide")]  # aside.js sets textContent: decode &#039; / &quot; / emoji entities
        pages = ([cat["calc"]] if cat["calc"]["patch"] else []) + cat["articles"] + items
        print("%s: %d pages (%s; %d articles), %d section items without a thumbnail" % (
            family, len(pages), ", ".join("%d %s" % (len(sec), cfg["sections"][n][0]) for n, sec in enumerate(cat["sections"])) or "no sections",
            len(cat["articles"]), sum(1 for m in items if m["logo"])))
        for page in pages:
            if not only_match(page["path"], only, SITE):
                continue
            total += 1
            old = read(page["path"])
            if args.ad_slot is not None:
                slot = args.ad_slot
            else:
                m = SLOT_RE.search(old)
                slot = m.group(1) if m else DEFAULT_SLOT
            rel = os.path.relpath(page["path"], SITE)
            no_ads = rel.split(os.sep)[0] in NO_AD_DIRS and rel not in AD_OK_PAGES
            if no_ads:
                slot = ""
            block = "" if args.remove else aside_html(family, cfg, recs_for(family, page, cat, cfg), slot, no_ads)
            new = patch_page(old, block, args.remove)
            if new is None:
                skipped.append(os.path.relpath(page["path"], ROOT))
                continue
            if new != old:
                changed += 1
                if args.verbose:
                    print("  %s %s" % ("write" if args.apply else "would write", os.path.relpath(page["path"], ROOT)))
                if args.apply:
                    with open(page["path"], "w", encoding="utf-8", newline="") as f:
                        f.write(new)
    if not args.remove:
        out = os.path.join(SITE, "main_js", "aside-random.json")
        payload = json.dumps(random_json, ensure_ascii=False, separators=(",", ":"))
        existing = read(out) if os.path.exists(out) else None
        if existing is not None and args.family:  # merge so a partial run doesn't drop other families
            merged = json.loads(existing)
            merged.update(random_json)
            payload = json.dumps(merged, ensure_ascii=False, separators=(",", ":"))
        if existing != payload:
            print("aside-random.json: %s" % ("written" if args.apply else "would change"))
            if args.apply:
                with open(out, "w", encoding="utf-8") as f:
                    f.write(payload)
    print("%s: %d of %d pages %s" % ("APPLIED" if args.apply else "DRY RUN", changed, total,
                                     "changed" if args.apply else "would change"))
    if skipped:
        print("Skipped (no insertion anchor): %d" % len(skipped))
        for s in skipped[:20]:
            print("  " + s)
    if not args.apply:
        print("(dry run -- pass --apply to write)")


if __name__ == "__main__":
    sys.exit(main())
