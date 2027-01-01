#!/usr/bin/env python3
"""Rebuild the four stand-alone calculator apps (listed on calculators.html) (earth-curvature-calculator, gematria, impermanent-loss-calculator,
unit-conversion) as proper tools-hub pages, like mes.fm/emoji, /latex, /stats: logo header + tool-coloured nav bar,
Site Navigation menu, standard footer, FastComments bar, and (via add_tool_page_controls.py) the floating header bar,
A-/A+/moon controls and derived dark mode. Before, they were bare pages with no header at all, so a floating bar had
nothing to float away from.

Shell = tool_page_template.html (the emoji page's shell with @@tokens@@). For each app the script lifts, from the old
page: meta description, the <style> rules (re-scoped under #main-content so they can't leak into the shell), and the
body between the ad block and the "MES Links" link (inputs, tables, inline calculator scripts stay in place, in order).
The old page's own ad divs / h1 / MES Links / footer are dropped -- the shell provides those.

Two modes per app. *Legacy*: convert the old ChatGPT-era page in place (run once; converted pages, which have an
`#info-bar`, are skipped). *Source* (preferred, used by all four now): if `tool_apps_src/<slug>/content.html` exists the
page is rebuilt from it -- `_shared.css` (the `.tu-*` widget kit, filled with the app's colours) + optional `app.css`,
`content.html` for the body and `app.js` copied to `mes.fm/<slug>/js/<slug>.js`. Source-mode apps are rebuilt every
run (`--rebuild` is implied), so edit the sources and re-run both scripts. Afterwards run
`python3 add_tool_page_controls.py --apply` (these slugs are in its TOOLS list) for the floating bar + controls + dark.
The per-app logos are placeholder artwork (mes.fm/<slug>/img/logo.png, img/<slug>-logo.png) -- replace the files, same
names, when real art exists. `--only=slug,slug` rebuilds just those apps (the default rebuilds all). **Dry-runs by default; `--apply` writes.**
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
TEMPLATE = ROOT / "tool_page_template.html"
APPLY = "--apply" in sys.argv

SRC = ROOT / "tool_apps_src"
CAS_JS = ["/main_js/cas/cas-client.js?v=2", "/main_js/cas/cas-ui.js?v=3"]
# the browser-extension pages (download pages of our extensions + the /browser hub) carry an "Extensions" tab right after Tools in the info bar (the burger menu has Browser Extensions on every page)
EXT_TAB = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/browser'>Extensions</a></li>"

# simulator pages whose boxes (.fl-wrap, .lm-wrap, ...) get the shared View bar from main_js/stage-ctl.js
STAGE_CTL = {"half-life-simulator", "falling-plank-simulator", "standing-wave-simulator", "ideal-gas-simulator", "projectile-motion-simulator", "circuit-simulator", "hookes-law-simulator", "lens-mirror-simulator", "multibody-simulator", "julia-set-explorer", "fluid-simulator", "light-in-a-medium", "black-hole-simulator", "mandelbrot", "buddhabrot", "time-dilation", "metric-tensor", "orbit-simulator", "double-pendulum", "electromagnetic-fields-simulator", "photoelectric-effect-simulator", "solar-system-today", "atomic-clock-simulator",
             "michelson-morley-experiment", "faster-than-light-shadow-simulator", "fountain-clock", "magnetic-isopotentials", "hutchison-effect-simulator", "heart-simulator", "hand-anatomy", "neuron-simulator", "negative-index", "spin-simulator", "hologram", "maxwell-vortices","spin-wave-field", "spin-half", "quaternions", "crash-physics", "quantum", "quantum-tunneling", "quantum-double-slit", "quantum-entanglement", "hydrogen-atom", "quantum-calculator"}

# PDF family nav (2026-10-16): Home = the PDF Tools hub, then the editor and the six tools, ahead of Calculators / Tools
PDF_NAV_INFO = '<li class="info-bar__item"><a class="info-bar__item__text" href=\'/pdf\'>Editor</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/merge-pdf\'>Merge</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/split-pdf\'>Split</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/organize-pdf\'>Organize</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/jpg-to-pdf\'>Images to PDF</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/pdf-to-jpg\'>PDF to images</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/compress-pdf\'>Compress</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/scan\'>Scan</a></li><li class="info-bar__item"><a class="info-bar__item__text" href=\'/desktop-apps#pdf\'>Mac &amp; Windows app</a></li>'
PDF_NAV_MENU = '<li class="navbar__item"><a class="navbar__link" href="/pdf">Editor</a></li><li class="navbar__item"><a class="navbar__link" href="/merge-pdf">Merge</a></li><li class="navbar__item"><a class="navbar__link" href="/split-pdf">Split</a></li><li class="navbar__item"><a class="navbar__link" href="/organize-pdf">Organize</a></li><li class="navbar__item"><a class="navbar__link" href="/jpg-to-pdf">Images to PDF</a></li><li class="navbar__item"><a class="navbar__link" href="/pdf-to-jpg">PDF to images</a></li><li class="navbar__item"><a class="navbar__link" href="/compress-pdf">Compress</a></li><li class="navbar__item"><a class="navbar__link" href="/scan">Scan documents</a></li><li class="navbar__item"><a class="navbar__link" href="/desktop-apps#pdf">Mac &amp; Windows app</a></li>'

# MES Mechanics of Materials family nav (2026-10-20): Home = /materials (all tools as tabs), then the three single-topic pages and the materials table
# Storage family nav (2026-11-07): the Storage Analyzer (disk folders) and Browser Storage & Memory (what mes.fm keeps in this browser) link each other
# MES Notes family nav (2026-12-21): the notebook and the page with all its recordings
NT_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/notes-record'>Recordings</a></li>"
NT_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/notes-record\">MES Notes Recordings</a></li>"
ST_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/browser-storage'>Browser Storage</a></li>"
ST_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/browser-storage\">Browser Storage &amp; Memory</a></li>"
CG_BRAND = dict(slug="cryptography", title="MES Cryptography Lab", tag="Encrypt, decrypt and crack. See how it works.")
CG_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/quantum-cryptography'>Quantum</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/quantum-safe-check'>Quantum-Safe Check</a></li>"
CG_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/quantum-cryptography\">Quantum Cryptography</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/quantum-safe-check\">Quantum-Safe Website Checker</a></li>"
CG_PARTS = ["qlib.js", "quantum.js"]
TR_BRAND = dict(slug="translate", title="MES Translate", tag="Translate text, photos and PDFs, on your device when it can.")
TR_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/image-to-text'>Image to Text</a></li>"
TR_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/image-to-text\">Image to Text (OCR)</a></li>"
# MES Picks (2026-10-27): one source (tool_apps_src/nba-picks, lib = MESNBA, shared by api/nba-standings.js + api/nba-picks.js as _nba-lib.js) for six leagues.
PICKS = [("nba", "nba-picks", "NBA"), ("nfl", "nfl-picks", "NFL"), ("mlb", "mlb-picks", "MLB"), ("nhl", "nhl-picks", "NHL"), ("laliga", "la-liga-picks", "La Liga"), ("epl", "premier-league-picks", "Premier League")]
def _picks_vars(lg, intro, long):
    nav = "".join('<a href="/%s"%s>%s</a>' % (sl, ' aria-current="page"' if l == lg else "", nm) for l, sl, nm in PICKS)
    return {"LG": lg, "LEAGUES": nav, "INTRO": intro, "LONG": long, "SEO": "@seo/%s.html" % lg}
PICKS_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm.replace("Premier League", "EPL")) for l, sl, nm in PICKS)
PICKS_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s Picks</a></li>' % (sl, nm) for l, sl, nm in PICKS)
MAT_BRAND = dict(slug="materials", title="MES Mechanics of Materials", tag="Stress, strain, shear, torsion and bending, with the pictures.")
SIG_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/world-war-odds'>War Odds</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/crypto'>Crypto</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/market-cap'>Market Cap</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/sp500'>S&amp;P 500</a></li>"
SIG_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/world-war-odds\">MES World War Odds</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/crypto\">MES Crypto</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/market-cap\">MES Market Cap</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/sp500\">MES S&amp;P 500 Tracker</a></li>"
CI_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/compound-interest-explained'>Explained</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/loan-calculator'>Loan</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/mortgagecalculator'>Mortgage</a></li>"
CI_NAV_MENU = "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/compound-interest-explained\">Compound Interest Explained</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/loan-calculator\">Loan Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/mortgagecalculator\">Mortgage Calculator</a></li>"
BIB_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/tetragrammaton'>The Name YHWH</a></li>"
BIB_NAV_MENU = '<li class="navbar__item"><a class="navbar__link" href="/tetragrammaton">The Name of God (YHWH)</a></li>'
BPA_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/animal-personality'>Animal Test</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/birthday'>Famous Birthdays</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/zodiac'>Zodiac</a></li>"
BPA_NAV_MENU = '<li class="navbar__item"><a class="navbar__link" href="/animal-personality">Animal Personality Test</a></li><li class="navbar__item"><a class="navbar__link" href="/birthday">Famous Birthdays</a></li><li class="navbar__item"><a class="navbar__link" href="/zodiac">Zodiac &amp; Birth Chart</a></li>'
MAT_NAV_INFO = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/youngs-modulus-calculator'>Young's Modulus</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/tensile-test-simulator'>Tensile Test</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/shear-stress-calculator'>Shear &amp; Torsion</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bending-stress-calculator'>Bending</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/luders-bands'>Lüders Bands</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/ductile-fracture-simulator'>Voids &amp; Fracture</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/materials?tab=table'>Materials Table</a></li>"
MAT_NAV_MENU = '<li class="navbar__item"><a class="navbar__link" href="/youngs-modulus-calculator">Young\'s Modulus Calculator</a></li><li class="navbar__item"><a class="navbar__link" href="/tensile-test-simulator">Tensile Test Simulator</a></li><li class="navbar__item"><a class="navbar__link" href="/shear-stress-calculator">Shear &amp; Torsion Calculator</a></li><li class="navbar__item"><a class="navbar__link" href="/bending-stress-calculator">Bending Stress &amp; Beam Calculator</a></li><li class="navbar__item"><a class="navbar__link" href="/luders-bands">Lüders Band Simulator</a></li><li class="navbar__item"><a class="navbar__link" href="/ductile-fracture-simulator">Voids &amp; Ductile Fracture Simulator</a></li><li class="navbar__item"><a class="navbar__link" href="/materials?tab=table">Materials Table</a></li>'

# Standard | Wide | Theatre without a sidebar (the private /ads and /search-console dashboards): the hub pages' head snippet
# (Wide by default, same saved "pageMode"), main_js/hub-theatre.js builds the switch when the page has data-page-modes="3".
PAGE3_HEAD = ('<!-- HUB-THEATRE-HEAD --><link rel="stylesheet" href="/main_js/hub-theatre.css?v=1"><script>try{var m=localStorage.getItem("pageMode")||"wide",'
              'c=document.documentElement.classList;if(m==="theatre")c.add("page-theatre");if(m!=="std")c.add("page-wide")}catch(e){}</script><!-- /HUB-THEATRE-HEAD -->')
# MES Kids (2026-10-29): one source (tool_apps_src/kids, lib = MESKids) for the hub /kids and five activity pages; data-mode on #kd picks the page.
# Ad-free (no_ads) on purpose: children's pages. Animal recordings = public-domain / CC0 Wikimedia Commons and freesound.org files in mes.fm/kids/sounds (credits in lib.js SOUNDS).
KIDS_BRAND = dict(slug="kids", title="MES Kids", tag="Talking flashcards, animal sounds, ABC, counting, math and Bible stories.")
KIDS_PAGES = [("kids-flashcards", "Flashcards"), ("kids-animal-sounds", "Animal Sounds"), ("kids-abc", "ABC"), ("kids-shapes", "Shapes"), ("kids-numbers", "Numbers"), ("kids-math", "Math"), ("kids-bible", "Bible Stories")]
# Photo tools family (2026-11-14): Photo Editor, Darkroom, Draw, Gallery and Image Converter link each other in the info bar + burger menu.
# Music family (2026-12-23): Chords & Scales, Metronome, Tuner link to each other; shared parts = tool_apps_src/music-kit (lib.js = MESMusic, kit.js = MESKitM) + _music.css
MUSIC_FAM = [("chords", "Chords &amp; Scales"), ("metronome", "Metronome"), ("tuner", "Tuner")]
def _music(me):
    o = [(sl, nm) for sl, nm in MUSIC_FAM if sl != me]
    return dict(nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in o),
                menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in o),
                css_extra=["_music.css"], lib_from=["music-kit"], js_parts=["../music-kit/kit.js"], faq_ld=True)
PHOTO_FAM = [("photo", "Photo Editor"), ("darkroom", "Darkroom"), ("draw", "Draw"), ("gallery", "Gallery"), ("image-converter", "Image Converter")]
def _photo_nav(me):
    o = [(sl, nm) for sl, nm in PHOTO_FAM if sl != me]
    return dict(nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in o),
                menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in o))
KIDS_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm) for sl, nm in KIDS_PAGES)
KIDS_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % (sl, nm if nm != "Shapes" else "Shapes &amp; Colours") for sl, nm in KIDS_PAGES)
def _kids(slug, mode, seo, title, page_title, desc, tab, accent, dark, tint):
    d = dict(title=title, page_title=page_title, tag=KIDS_BRAND["tag"], accent=accent, dark=dark, tint=tint, desc=desc, js_v="16", no_ads=True,
             src="kids", js_parts=["bible.js"], vars={"MODE": mode, "BODY": "@hub.html" if mode == "hub" else "@player.html", "SEO": "@seo/%s.html" % seo},
             pre_js=[] if mode == "hub" else ["/main_js/voice-picker.js?v=1"], nav_extra=KIDS_NAV_INFO, menu_extra=KIDS_NAV_MENU,
             head_extra=PAGE3_HEAD)
    if slug != "kids":
        d.update(js_path="kids/js/kids.js", brand=KIDS_BRAND, tab=tab)
    return d
# MES Practice Tests (2026-11-02): one source (tool_apps_src/practice-tests: lib.js = MESPT generators + scoring, passages.js = the literacy bank) for the hub
# /practice-tests and four FSA-style test pages; data-page / data-grade / data-subject on #pt pick the page. Ads kept. Rebuild all five together, bump js_v on all.
PT_BRAND = dict(slug="practice-tests", title="MES Practice Tests", tag="Free math and reading practice tests for Grades 3 to 10, with FSA-style tests for Grades 4 and 7.")
PT_PAGES = [("grade-3-math-practice-test", "Gr 3"), ("fsa-grade-4-numeracy", "Gr 4"), ("grade-5-math-practice-test", "Gr 5"), ("grade-6-math-practice-test", "Gr 6"),
            ("fsa-grade-7-numeracy", "Gr 7"), ("grade-8-math-practice-test", "Gr 8"), ("grade-10-numeracy-practice-test", "Gr 10")]
PT_MENU = [("grade-3-math-practice-test", "Grade 3 Math"), ("fsa-grade-4-numeracy", "Grade 4 Numeracy (FSA)"), ("fsa-grade-4-literacy", "Grade 4 Literacy (FSA)"), ("grade-5-math-practice-test", "Grade 5 Math"),
           ("grade-6-math-practice-test", "Grade 6 Math"), ("fsa-grade-7-numeracy", "Grade 7 Numeracy (FSA)"), ("fsa-grade-7-literacy", "Grade 7 Literacy (FSA)"), ("grade-8-math-practice-test", "Grade 8 Math"),
           ("grade-10-numeracy-practice-test", "Grade 10 Numeracy (GNA style)")]
PT_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm) for sl, nm in PT_PAGES)
PT_NAV_MENU = "".join('<li class="navbar__link-wrap navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % (sl, nm) for sl, nm in PT_MENU).replace('navbar__link-wrap navbar__item', 'navbar__item')
PT_FSA = "Practice questions in the style of British Columbia's Foundation Skills Assessment (FSA). Every question was written for MES; this is not the official test and is not connected to the B.C. Ministry of Education."
PT_GNA = "Practice questions in the style of British Columbia's Graduation Numeracy Assessment (GNA), which students usually write in Grade 10. Every question was written for MES; this is not the official assessment and is not connected to the B.C. Ministry of Education."
def _pt(slug, grade, subj, title, page_title, desc, tab):
    disc = PT_GNA if grade == 10 else PT_FSA if grade in (0, 4, 7) else "Practice questions written for MES to match what Grade %d math covers in B.C. and the rest of Canada. Not an official test." % grade
    if grade == 0: disc = "Free practice tests written for MES. The Grade 4 and 7 tests follow the style of British Columbia's Foundation Skills Assessment (FSA) and the Grade 10 test the Graduation Numeracy Assessment (GNA); none of them is official or connected to the B.C. Ministry of Education."
    d = dict(title=title, page_title=page_title, tag=PT_BRAND["tag"], accent="#0f6e8c", dark="#0b5670", tint="#e0f1f6", desc=desc, js_v="3",
             src="practice-tests", js_parts=["passages.js"], nav_extra=PT_NAV_INFO, menu_extra=PT_NAV_MENU,
             vars={"PAGE": "hub" if not grade else "test", "GRADE": str(grade or ""), "SUBJ": subj or "", "BODY": "@hub.html" if not grade else "@test.html", "DISCLAIM": disc,
                   "SEO": "@seo/%s.html" % ("hub" if not grade else "g%d-%s" % (grade, subj))})
    if slug != "practice-tests":
        d.update(js_path="practice-tests/js/practice-tests.js", brand=PT_BRAND, tab=tab)
    return d
# MES Billiards (2026-11-09): one source (tool_apps_src/billiards: lib.js = MESBilliards physics + rules + computer + Hive protocol, also
# mes.fm/api/_billiards-lib.js for api/billiards.js; app.js = the page, also its own Web Worker) for /billiards and the 8-ball, 9-ball and snooker pages.
# data-start on #bl = the game a page opens with. Rebuild all four together, bump js_v on all.
BL_PAGES = [("billiards", "All games"), ("8-ball", "8-Ball"), ("9-ball", "9-Ball"), ("snooker", "Snooker")]
BL_BRAND = dict(slug="billiards", title="MES Billiards", tag="Pool and snooker with real physics: play the computer, a friend or online.")
BL_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm) for sl, nm in BL_PAGES[1:])
BL_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % (sl, nm) for sl, nm in BL_PAGES[1:])
def _bl(slug, start, title, page_title, desc, tab, meta_desc):
    fam = "".join('<a href="/%s"%s>%s</a>' % (sl, ' aria-current="page"' if sl == slug else "", nm) for sl, nm in BL_PAGES)
    d = dict(title=title, page_title=page_title, tag=BL_BRAND["tag"], accent="#0f7a4a", dark="#0b5a36", tint="#dff3e8", desc=desc, meta_desc=meta_desc, js_v="34",
             src="billiards", js_parts=["view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"], nav_extra=BL_NAV_INFO, menu_extra=BL_NAV_MENU,
             vars={"START": start, "FAM": fam, "SEO": "@seo/%s.html" % slug})
    if slug != "billiards":
        d.update(js_path="billiards/js/billiards.js", brand=BL_BRAND, tab=tab)
    return d
# MES Solitaire (2026-11-25) + Spider Solitaire's own page (2026-11-27): one source tool_apps_src/solitaire, one script solitaire/js/solitaire.js;
# data-start on #sl = the game a page opens in, seo/<slug>.html = its own text. Rebuild both together, bump js_v on both.
SOL_BRAND = dict(slug="solitaire", title="MES Solitaire", tag="Klondike, Spider and FreeCell, even offline.")
SOL_PAGES = [("solitaire", "Solitaire"), ("spider-solitaire", "Spider")]
SOL_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm) for sl, nm in SOL_PAGES[1:])
SOL_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s Solitaire</a></li>' % (sl, nm) for sl, nm in SOL_PAGES[1:])
def _sol(slug, start, title, page_title, desc, tab, meta_desc):
    d = dict(title=title, page_title=page_title, tag=SOL_BRAND["tag"], accent="#15803d", dark="#14532d", tint="#e3f4e8", desc=desc, meta_desc=meta_desc,
             js_v="6", src="solitaire", pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"], nav_extra=SOL_NAV_INFO, menu_extra=SOL_NAV_MENU,
             vars={"START": start, "SEO": "@seo/%s.html" % slug})
    if slug != "solitaire":
        d.update(js_path="solitaire/js/solitaire.js", brand=SOL_BRAND, own_logo=True, tab=tab)
    return d
# MES GTA 6 Hub (2026-11-07): one source (tool_apps_src/gta: lib.js = MESGTA physics + countdown + download maths, also mes.fm/api/_gta-lib.js for the
# news function api/gta-news.js; sim.js = the stunt jump simulator UI; app.js = hub / countdown / download / jump calculator) for the hub /gta and three pages.
# data-page on #gt picks the page. Unofficial fan pages (no Rockstar art or names beyond the game title). Rebuild all four together, bump js_v on all.
GTA_BRAND = dict(slug="gta", title="MES GTA 6 Hub", tag="Unofficial GTA 6 tools: a players' map of Leonida, launch times, download time and stunt jumps.")
GTA_PAGES = [("gta", "Hub"), ("gta-stunt-jump-simulator", "Stunt Jump Simulator"), ("gta-6-countdown", "Launch Times"), ("gta-6-download-time", "Download Time"), ("gta-6-map", "Map"), ("gta-music", "Music")]
GTA_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm.replace("Stunt Jump Simulator", "Stunt Jump")) for sl, nm in GTA_PAGES[1:])
GTA_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">GTA 6 %s</a></li>' % (sl, nm) for sl, nm in GTA_PAGES[1:])
GTA_DOC_TITLES = {   # the <title> Google shows; page queries in Search Console (2026-12-27) ask for a "calculator" and name the console
    "gta": "GTA 6 Hub: Map, Download Time, News & Tools | MES",
    "gta-stunt-jump-simulator": "Stunt Jump Simulator: Real Car Physics, Free | MES",
    "gta-6-countdown": "GTA 6 Release Times: When It Came Out by City | MES",
    "gta-6-download-time": "GTA 6 Download Time Calculator: PS5 & Xbox (212 GB)",
    "gta-6-map": "GTA 6 Map: Secrets, Animals & Hidden Gems | MES",
    "gta-music": "GTA 6 Music & Radio: Songs, Stations, Albums | MES",
}
def _gta(slug, page, title, page_title, desc, tab, meta_desc):
    fam = "".join('<a href="/%s"%s>%s</a>' % (sl, ' aria-current="page"' if sl == slug else "", "GTA 6 Hub" if sl == "gta" else nm) for sl, nm in GTA_PAGES)
    d = dict(title=title, page_title=page_title, tag=GTA_BRAND["tag"], accent="#c2185b", dark="#8e1145", tint="#fce4ec", desc=desc, meta_desc=meta_desc, js_v="25", pre_js=["/main_js/zone-fix.js?v=1"], doc_title=GTA_DOC_TITLES[slug], faq_ld=True,
             src="gta", lib_from=["clock"], js_parts=["sim3d.js", "sim.js", "map.js"], nav_extra=GTA_NAV_INFO, menu_extra=GTA_NAV_MENU,
             vars={"PAGE": page, "FAM": fam, "BODY": "@%s.html" % page, "SEO": "@seo/%s.html" % page})
    if slug != "gta":
        d.update(js_path="gta/js/gta.js", brand=GTA_BRAND, tab=tab)
    return d
# MES Quantum Lab (2026-11-10): ONE source (tool_apps_src/quantum: lib.js = MESQ core (FFT, constants, formatting, tab registry), lib-<x>.js = pure physics
# (node tests tool_apps_src/quantum-<x>-tests.js), ui-<x>.js = one simulator each, panel-<x>.html = its markup, app.js = tab router) and one served script
# quantum/js/quantum.js for six pages; data-views on #qm picks the tabs. Rebuild all six together, bump js_v on all. Stage boxes .qm-wrap get the stage-ctl View bar.
QM_BRAND = dict(slug="quantum", title="MES Quantum Lab", tag="Tunnelling, the double slit, entanglement and the atom, live.")
QM_PAGES = [("quantum", "Quantum Lab"), ("quantum-tunneling", "Tunnelling"), ("quantum-double-slit", "Double Slit"), ("quantum-entanglement", "Entanglement"), ("hydrogen-atom", "Hydrogen Atom"), ("quantum-calculator", "Calculators")]
QM_NAV_INFO = "".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % (sl, nm.replace("Calculators", "Quantum Calculators")) for sl, nm in QM_PAGES[1:])
QM_NAV_MENU = "".join('<li class="navbar__item"><a class="navbar__link" href="/%s">Quantum %s</a></li>' % (sl, nm) for sl, nm in QM_PAGES[1:])
QM_PARTS = ["lib-tunnel.js", "lib-slit.js", "lib-ent.js", "lib-atom.js", "ui-tunnel.js", "ui-box.js", "ui-slit.js", "ui-uncert.js", "ui-ent.js", "ui-sg.js", "ui-atom.js", "ui-calc.js"]
def _qm(slug, views, title, page_title, tag, desc, tab, meta_desc=None):
    fam = "".join('<a href="/%s"%s>%s</a>' % (sl, ' aria-current="page"' if sl == slug else "", nm) for sl, nm in QM_PAGES)
    v = {"VIEWS": views, "PAGE": slug, "FAM": fam, "SEO": "@seo/%s.html" % slug}
    for p in ("tunnel", "box", "slit", "uncert", "ent", "sg", "atom", "calc"):
        v["P_" + p.upper()] = "@panel-%s.html" % p
    d = dict(title=title, page_title=page_title, tag=tag, accent="#5b3fd6", dark="#4329b0", tint="#ece8fd", desc=desc, js_v="2",
             src="quantum", js_parts=QM_PARTS, nav_extra=QM_NAV_INFO, menu_extra=QM_NAV_MENU, vars=v)
    if meta_desc: d["meta_desc"] = meta_desc
    if slug != "quantum":
        d.update(js_path="quantum/js/quantum.js", brand=QM_BRAND, tab=tab)
    return d
# the Grade Calculator brand's info bar + burger links (gradecalculator, weighted-average-calculator, midterm-grade-calculator)
GC_NAV_INFO = ("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/weighted-average-calculator'>Weighted Average</a></li>"
               "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/midterm-grade-calculator'>Midterm</a></li>"
               "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/gradecalculator/memes'>Memes</a></li>")
GC_NAV_MENU = ("<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/weighted-average-calculator\">Weighted Average</a></li>"
               "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/midterm-grade-calculator\">Midterm Grade Calculator</a></li>"
               "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gradecalculator/memes\">Memes</a></li>"
               "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gradecalculator/study-tips\">Study Tips</a></li>"
               "<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gradecalculator/tutorial\">Tutorial</a></li>")

APPS = {
    "earth-curvature-calculator": dict(title="MES Earth Curvature Calculator", page_title="Earth Curvature Calculator",
                                       tag="How much does the Earth curve over a distance?", accent="#0b6f6d", dark="#075250", tint="#e2f3f2",
                                       desc="Free Earth curvature calculator: curvature drop, horizon, hidden height, refraction, angles and a flat vs globe view. Drag the diagram, sliders and chart to explore.",
                                       share_img="earth-curvature-calculator/img/share.jpg", js_v="4"),
    "gematria": dict(title="MES Gematria Calculator", page_title="Gematria Calculator",
                     tag="Ordinal, reduction, Sumerian and more.", accent="#3538ab", dark="#262a80", tint="#e8e9f8",
                     desc="Free gematria calculator: type a word or phrase and get its Ordinal, Reverse, Reduction, Standard and Sumerian gematria values with a letter-by-letter breakdown.",
                     js_v="2"),
    "impermanent-loss-calculator": dict(title="MES Impermanent Loss Calculator", page_title="Impermanent Loss Calculator",
                                        tag="Impermanent loss vs. simply holding.", accent="#c2500e", dark="#933b08", tint="#fbece1",
                                        desc="Free impermanent loss calculator for constant-product liquidity pools: see your loss versus holding, the pool token amounts, break-even fees and an impermanent loss chart for any price change.",
                                        js_v="2"),
    "unit-conversion": dict(title="MES Unit Conversion Calculator", page_title="Unit Conversion Calculator",
                            tag="Convert length, weight, temperature, speed and more.", accent="#00838f", dark="#005f68", tint="#dff2f4",
                            desc="Free unit converter with search: type “10 miles to km” or pick a category to convert length, mass, temperature, area, volume, speed, time, pressure, energy, power, data and more.",
                            js_v="3", pre_js=["/main_js/unit-price.js?v=1"]),
    # a tools-hub tool, not a calculator (listed on tools.html), but built the same way
    "share": dict(title="MES Share Launcher", page_title="Share Launcher",
                  tag="Cross-post one video or link to 30+ sites.", accent="#5b3cc4", dark="#43299a", tint="#eeeafb",
                  desc="Free social media share launcher: paste your post once and get ready-to-paste text for X, Facebook, Instagram, TikTok, YouTube, Threads, Bluesky, Reddit and 20+ more sites, with the link placed where each site wants it.",
                  js_v="33", pre_js=["/main_js/zone-fix.js?v=1", "/main_js/panel-view.js", "/main_js/split-view.js"]),
    # site search: the page is only the results UI; the engine + index loader is /main_js/site-search.js (also the header
    # magnifier on every page), loaded first via pre_js. The index itself comes from build_search_index.py.
    "search": dict(title="MES Site Search", page_title="Site Search",
                   tag="Search every page on mes.fm.", accent="#0f766e", dark="#0b5a54", tint="#e2f3f1",
                   desc="Search all of mes.fm in one place: calculators, tools, math tutorials and Math Q/A livestreams, memes, quotes, puzzles, and the 9/11, Hutchison Effect, science and crypto posts, with section filters and shareable results.",
                   js_v="1", pre_js=["/main_js/site-search.js?v=1"]),
    # the calendar: lib.js (moon phases, seasons, holiday tables; pure functions) is prepended to app.js into one mes.fm/calendar/js/calendar.js
    # the general-purpose calculator: expression parser + keypad, plus multiply/divide, squares, fractions, factors, bases, list stats panels
    # (lib.js = pure maths, node-testable; app.js = UI). A calculator, so it gets the Home | Calculators | Tools info bar like unit-conversion.
    "calculator": dict(title="MES Calculator", page_title="Calculator",
                       tag="Multiply, divide, squares, roots and more.", accent="#c2255c", dark="#8f1a43", tint="#fbe6ee",
                       desc="Free online calculator: type any expression or use the keypad for multiplication, division, squares, square roots, powers, percentages, fractions, factorials, logarithms and trigonometry, plus exact big-number maths, prime factors, GCD, LCM and more.",
                       js_v="7", pre_js=["/main_js/mes-ask.js?v=1", "/main_js/unit-price.js?v=1"]),
    # 2D graphing calculator (Desmos-style): lib.js = tokenizer/parser -> compiled JS functions + key-point numerics (node-testable), app.js = canvas UI.
    # Slug keeps the capital D as requested (Vercel is case-sensitive on static paths).
    "2d-graphing-calculator": dict(title="MES 2D Graphing Calculator", page_title="2D Graphing Calculator",
                                   tag="Plot functions, equations and inequalities.", accent="#2160d0", dark="#1646a0", tint="#e3ecfb",
                                   desc="Free online 2D graphing calculator: plot functions, equations, inequalities, parametric and polar curves, use sliders, and find zeros, maximums, minimums and intersections. Zoom, pan, share a link or save a PNG.",
                                   js_v="14", logo_v="3", pre_js=["/main_js/mes-ask.js?v=1", "/main_js/eq-view.js?v=1", "/main_js/color-pick.js?v=1", "/main_js/graph-mark.js?v=1", "/main_js/key-names.js?v=1", "/main_js/graph-help.js?v=1"]),
    # 3D graphing calculator: lib.js = the 2D page's whitelist compiler extended to x,y,z,u,v,t + meshing (grid surfaces with jump detection,
    # surface nets for implicit F(x,y,z)=G, curve pieces; node-testable), app.js = UI + three.js renderer (core module imported lazily from jsDelivr).
    "3d-graphing-calculator": dict(title="MES 3D Graphing Calculator", page_title="3D Graphing Calculator",
                                   tag="Plot surfaces in 3D and rotate them", accent="#6a3fc4", dark="#4c2a94", tint="#ece6fa",
                                   desc="Free online 3D graphing calculator: plot surfaces z = f(x, y), equations in x, y and z like spheres and tori, parametric curves and surfaces, with sliders. Rotate, zoom, colour by height, share a link or save a PNG.",
                                   js_v="21", logo_v="3", pre_js=["/main_js/mes-ask.js?v=1", "/main_js/eq-view.js?v=1", "/main_js/color-pick.js?v=1", "/main_js/graph-mark.js?v=1", "/main_js/key-names.js?v=1", "/main_js/graph-help.js?v=1"]),
    # days between two dates: own lib.js (DC, date maths) + the calendar's holiday engine (MESCal) via lib_from. Real page at the keyword URL; /days etc. redirect (mes.fm/vercel.json).
    # Ovulation / period / due date: one source (tool_apps_src/ovulation-calculator: lib.js = MESCycle, app.js, app.css, content.html with {{VIEWS}} / {{SEO}}),
    # three pages; tests: node tool_apps_src/ovulation-calculator-tests.js. Dates live only in localStorage mes-cycle:v1 (shared by the three pages).
    "ovulation-calculator": dict(title="MES Ovulation Calculator", page_title="Ovulation Calculator: Fertile Window and Ovulation Date",
                                 tag="Find your fertile window, ovulation day and next period.", accent="#0d9488", dark="#0a6f66", tint="#dcf3ef",
                                 desc="Free ovulation calculator: enter your last period and cycle length to find your fertile window, ovulation day, next period and the best days to conceive. Works for any cycle length, irregular cycles and LH tests. Private, adds to your phone calendar.",
                                 js_v="3", vars={"VIEWS": "ov", "SEO": "@seo/ovulation-calculator.html"}),
    "period-calculator": dict(title="MES Period Calculator", page_title="Period Calculator and Cycle Tracker",
                              tag="Predict your next period and track your cycle.", accent="#be123c", dark="#8c0d2d", tint="#fbe3e9", src="ovulation-calculator", js_path="ovulation-calculator/js/ovulation-calculator.js",
                              desc="Free period calculator and cycle tracker: see when your next period is due, the next 12 months, your fertile days, and log your cycles to get your own average and how regular you are. Private, no sign-up, adds to your phone calendar.",
                              js_v="3", vars={"VIEWS": "per", "SEO": "@seo/period-calculator.html"}),
    "due-date-calculator": dict(title="MES Pregnancy Due Date Calculator", page_title="Pregnancy Due Date Calculator",
                                tag="Due date, weeks pregnant and key dates.", accent="#6d5bd0", dark="#4d3fa6", tint="#e8e4fa", src="ovulation-calculator", js_path="ovulation-calculator/js/ovulation-calculator.js",
                                desc="Free pregnancy due date calculator: from your last period, conception date, IVF transfer or ultrasound. See how many weeks pregnant you are, your trimester, days to go, key dates and a week-by-week calendar. Private, adds to your phone calendar.",
                                js_v="3", vars={"VIEWS": "due", "SEO": "@seo/due-date-calculator.html"}),
    "pregnancy-test-calculator": dict(title="MES When to Take a Pregnancy Test", page_title="When to Take a Pregnancy Test: Test Date Calculator",
                              tag="Find the best day to take a pregnancy test.", accent="#0284c7", dark="#075985", tint="#dcefff", src="ovulation-calculator", js_path="ovulation-calculator/js/ovulation-calculator.js",
                              desc="Free pregnancy test calculator: find out when to take a pregnancy test from your last period or ovulation date. See implantation days, the earliest sensitive test day, the day a test is dependable and your days past ovulation (DPO). Private, adds to your phone calendar.",
                              js_v="3", vars={"VIEWS": "dpo", "SEO": "@seo/pregnancy-test-calculator.html"}),
    "conception-date-calculator": dict(title="MES Conception Date Calculator", page_title="Conception Date Calculator: When Did I Conceive?",
                              tag="Work out when you conceived.", accent="#ea580c", dark="#b83f06", tint="#ffe8d9", src="ovulation-calculator", js_path="ovulation-calculator/js/ovulation-calculator.js",
                              desc="Free conception date calculator: find your most likely conception date from your due date, last period, IVF transfer or ultrasound, with the days sex could have led to the pregnancy and your estimated ovulation date. Private and quick.",
                              js_v="3", vars={"VIEWS": "conc", "SEO": "@seo/conception-date-calculator.html"}),
    "weeks-pregnant-calculator": dict(title="MES How Many Weeks Pregnant Am I? Week-by-Week Calculator", page_title="How Many Weeks Pregnant Am I? Week-by-Week Calculator",
                              tag="Weeks pregnant today and week by week.", accent="#4d7c0f", dark="#365a0a", tint="#e6f2d4", src="ovulation-calculator", js_path="ovulation-calculator/js/ovulation-calculator.js",
                              desc="Free weeks pregnant calculator: see how many weeks and days pregnant you are today, your trimester, due date and days to go, plus a week-by-week table with start dates and baby size. From your last period, conception, IVF or ultrasound. Private.",
                              js_v="3", vars={"VIEWS": "weeks", "SEO": "@seo/weeks-pregnant-calculator.html"}),
    "contraction-timer": dict(title="MES Contraction Timer", page_title="Contraction Timer for Labour (5-1-1 Rule)",
                              tag="One big button to time contractions.", accent="#c026d3", dark="#8f1b9f", tint="#f7e1fa",
                              desc="Free contraction timer: tap once when a contraction starts and again when it ends. See how long each lasted, how far apart they are, your average over the last hour and an alert when they follow the 5-1-1 rule. Saved on your phone, keeps the screen on, no sign-up.",
                              js_v="3"),
    # MES Ping Test (2026-10-28, mes.fm/ping): HTTP round-trip times (browsers can't send ICMP), several targets, chart, ping-style log. lib.js = MESPing, tests tool_apps_src/ping-tests.js.
    # mes.fm's own target is the static file mes.fm/ping/pong.txt (cache-busted), so no API is needed.
    # MES Stream Chat (2026-10-31, mes.fm/stream-chat + bare OBS pages stream-chat/dock.html, overlay.html written by hand): YouTube (via api/yt-chat.js),
    # Twitch (anonymous IRC WebSocket) and Odysee (comment WebSocket + comment.List) chats in one feed, read straight from the page. lib.js = MESChat,
    # byte-identical copy at mes.fm/api/_stream-chat-lib.js; tests node tool_apps_src/stream-chat-tests.js. Widget CSS = mes.fm/stream-chat/stream-chat.css (shared, hand-written).
    "stream-chat": dict(title="MES Stream Chat", page_title="Stream Chat: YouTube, Twitch, Odysee, Rumble and BitChute Live Chat in One Window (OBS Dock and Overlay)",
                 tag="All your live chats in one place.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe",
                 desc="Free multistream chat: see your YouTube, Twitch and Odysee live chats in one window with Super Chats, memberships, bits and tips highlighted, then add it to OBS as a chat dock and on-screen overlay. Nothing to install.",
                 js_parts=["send.js"], js_v="34", pre_js=["/main_js/panel-view.js"]),
    # MES Polls (2026-10-31, mes.fm/polls; a poll = mes.fm/v/<id>, vercel.json rewrite to /polls?p=<id>): make a poll and share it. Storage = mes.fm/api/poll.js (Upstash),
    # lib.js = MESPoll (page helpers); tests: node tool_apps_src/polls-tests.js (fake Redis). On localhost the page uses an in-browser stand-in (no /api).
    # MES Mail (2026-11-17, mes.fm/email): quantum-safe encrypted mail between Hive accounts. lib.js = MESMail (X-Wing = ML-KEM-768 + X25519
    # key wrap from @noble/post-quantum 0.7.1 hybrid.js loaded at runtime, AES-256-GCM body, custom_json id "mes_mail" + 0.001 HBD notice transfer);
    # tests tool_apps_src/email-tests.js (NOBLE=<node_modules> for the real KEM). On localhost / ?mock=1 it runs on a pretend chain in localStorage.
    # MES AI (2026-11-18, mes.fm/ai; the AI Trading wallet app moved to /ai-trading): Claude / ChatGPT chat, GPT Image / Grok pictures, Grok videos, paid per message in HBD.
    # Shared rules + prices tool_apps_src/ai/lib.js (= MESAI; byte-identical copy at mes.fm/api/_ai-lib.js), server mes.fm/api/ai.js,
    # tests tool_apps_src/ai-tests.js. On localhost / ?mock=1 the page runs on an in-browser stand-in.
    "ai": dict(title="MES AI", page_title="MES AI: Free AI Chat or Top Models, Pay per Message in HBD",
               tag="Free AI on your own computer, 10 free messages a day with Hive, or top AI models paid per message.", accent="#4f46e5", dark="#3730a3", tint="#ecebfd",
               desc="Chat with AI for free: small models run privately in your browser with no account, and every Hive account gets 10 free messages a day. For harder work use Claude, ChatGPT, GPT Image 2 or Grok Imagine and pay per message in HBD, with the exact price shown first. No plan, no sign-up; chats stay in your browser.",
               meta_desc="Free AI chat that runs privately in your browser, 10 free messages a day with Hive, or Claude, ChatGPT and Grok paid per message in HBD. No plan, no sign-up.",
               js_v="36", js_parts=["rich.js", "local.js", "agent.js", "paper.js"], pre_js=["/main_js/desktop-card.js?v=1", "/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=3", "/main_js/link-open.js?v=2"]),
    "email": dict(title="MES Mail", page_title="MES Mail: Quantum-Safe Encrypted Email for Hive",
                  tag="Private, end-to-end encrypted mail between Hive accounts.", accent="#3b4cca", dark="#2c3a9e", tint="#e6e9fb",
                  desc="Free encrypted email for Hive: send end-to-end encrypted messages to any Hive account, stored on the blockchain and readable only by the people you write to. Quantum-safe (ML-KEM-768 + X25519 and AES-256), threads and replies, Sent folder, classic memo reader. No server, no sign-up.",
                  meta_desc="Free quantum-safe encrypted email for Hive accounts: end-to-end encrypted messages on the blockchain, threads, replies and a classic memo reader.",
                  js_v="6", pre_js=["/main_js/hive.js?v=2", "/main_js/panel-view.js"]),
    "polls": dict(title="MES Polls", page_title="Make a Poll: Free Online Poll Maker, No Sign-Up",
                  tag="Ask a question, share one link, watch the votes come in.", accent="#3b5bdb", dark="#2c47b0", tint="#e7ecfb",
                  desc="Free online poll maker: type a question and up to 20 answers, choose one or several picks, when voting ends and who sees the results, then share one short link. Live result bars and a pie chart, one vote per person, no sign-up.",
                  meta_desc="Free poll maker: make a poll in seconds, share one short link and watch live results. Single or multiple choice, closing time, no sign-up.",
                  js_v="4"),
    # MES Galleries (2026-11-24): private client galleries (encrypted photos + videos on Cloudflare R2) and e-signed contracts, a ShootProof
    # replacement for Karo (alpinewestcreative.com). Client page mes.fm/galleries (?g=<gallery> / ?c=<contract>&t=<token>), owner page
    # mes.fm/galleries-studio (behind middleware.js, karo / rome). One source tool_apps_src/galleries/ (lib.js = MESGal, also mes.fm/api/_galleries-lib.js).
    "galleries": dict(title="MES Galleries", page_title="Private Client Galleries",
                  tag="Private photo and video galleries.", accent="#7a5c3e", dark="#5b442d", tint="#f5ede4",
                  desc="Your private photo and video gallery: open it with the link and your email address, mark favourites, download and sign agreements.",
                  js_v="11", no_ads=True, no_comments=True, vars={"MODE": "client", "SEO": "@seo/galleries.html"},
                  head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    "galleries-studio": dict(title="MES Galleries", page_title="MES Galleries: Studio",
                  tag="Galleries and contracts for your clients.", accent="#7a5c3e", dark="#5b442d", tint="#f5ede4",
                  desc="Private owner page: make galleries, upload photos and videos, send contracts for signing.",
                  js_v="11", no_ads=True, no_comments=True, src="galleries", js_path="galleries/js/galleries.js", logo_from="galleries",
                  vars={"MODE": "studio", "SEO": "@seo/studio.html"},
                  head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Paste (2026-12-21, mes.fm/paste; a paste = mes.fm/pb/<id>, vercel.json rewrite to the ad-free noindex page /paste-view): text / code sharing.
    # Shared rules tool_apps_src/paste/lib.js (= MESPaste; byte-identical copy at mes.fm/api/_paste-lib.js), server mes.fm/api/paste.js (Upstash),
    # tests tool_apps_src/paste-tests.js. One script for both pages: rebuild them together. On localhost / ?mock=1 it runs on an in-browser stand-in.
    "paste": dict(title="MES Paste", page_title="Free Pastebin: Share Text and Code, Private or Public", doc_title="Free Pastebin: Share Text and Code Privately | MES Paste",
                  tag="Paste it, get a link. Private if you want.", accent="#b5472f", dark="#8a3421", tint="#fbe9e4",
                  desc="Free pastebin: paste text or code, get one short link. Colours for 50 languages, line numbers, an end date, delete after reading, and private pastes encrypted in your browser with an optional password. Save as text, PDF or Word, to your own OneDrive, Dropbox or Google Drive, or keep it forever with a permanent link on the Hive blockchain. No sign-up.",
                  meta_desc="Free pastebin: share text and code with one short link. Encrypted private pastes, delete after reading, end dates, PDF and Word export. No sign-up.",
                  js_v="4", faq_ld=True, lib_from=["text", "image-converter"], js_parts=["../ai/rich.js"],
                  pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=4", "/main_js/select-search.js?v=2", "/main_js/text-size.js?v=2", "/main_js/panel-view.js"]),
    "paste-view": dict(title="MES Paste", page_title="Shared Paste",
                  tag="Paste it, get a link. Private if you want.", accent="#b5472f", dark="#8a3421", tint="#fbe9e4",
                  desc="Text shared with MES Paste.",
                  js_v="4", src="paste", content="view.html", js_path="paste/js/paste.js", lib_from=["text", "image-converter"], js_parts=["../ai/rich.js"], logo_from="paste", no_ads=True, no_comments=True,
                  pre_js=["/main_js/text-size.js?v=2", "/main_js/panel-view.js"],
                  head_extra='<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="origin"><script>document.documentElement.setAttribute("data-no-rating","")</script>' + PAGE3_HEAD),
    # MES Party (2026-11-07, mes.fm/party; an invitation is mes.fm/p/<id> = vercel rewrite to /party?e=<id>): invitations + RSVPs like Partiful.
    # Shared core tool_apps_src/party/lib.js (= MESParty; byte-identical copy at mes.fm/api/_party-lib.js), server mes.fm/api/party.js (Upstash),
    # tests tool_apps_src/party-tests.js. On localhost / ?mock=1 the page runs on an in-browser stand-in.
    "party": dict(title="MES Party", page_title="Party Invitations and RSVP: Free Online Invite Maker, No Sign-Up",
                  tag="Make an invite, send one link, see who's coming.", accent="#d6246e", dark="#a8164f", tint="#fde7f0",
                  desc="Free online party invitations with RSVP: pick a theme, add the date, place and details, send one short link by text, WhatsApp or email, and guests reply Going, Maybe or Can't go with no app or account. Plus-ones, guest limit with a waitlist, reply-by date, questions, a what-to-bring list, updates to guests, calendar buttons and a guest list download.",
                  meta_desc="Free party invitation maker with RSVP: themes, one short link, Going / Maybe / Can't go replies, plus-ones, waitlist, what to bring. No sign-up for anyone.",
                  js_v="4", pre_js=["/main_js/zone-fix.js?v=1"]),
    # MES Narration (2026-11-12, mes.fm/narration): text -> voice-over in the browser. Engine = /main_js/narrate.js + narrate-worker.js (shared with
    # the Video Editor's Narration button): Kokoro-82M stock voices (Apache-2.0, kokoro-js 1.2.1) or Chatterbox (Resemble AI, MIT, Transformers.js 4.3.2)
    # copying the visitor's own voice from a 10-20 s sample (IndexedDB "mes-narrate"; ~1.5 GB model, WebGPU). Tests tool_apps_src/narration-tests.js.
    "audiobook": dict(title="MES Audiobook", page_title="Audiobook Maker and Player: Listen to Any Book in the Voice You Like",
                 tag="Open a book. Choose a voice. Listen.", accent="#8a3b12", dark="#6b2c0b", tint="#fbeadf",
                 desc="Turn a book (EPUB, PDF, Word, text) into an audiobook: natural voices, your device's voices, a copy of your own voice, or you reading it yourself. Bookmarks, sleep timer, MP3 with chapters, cloud saving, and thousands of free audiobooks.",
                 meta_desc="Free audiobook maker and player: open an EPUB, PDF, Word or text file and hear it in natural voices or your own. Bookmarks, sleep timer, MP3 export, free audiobooks.",
                 js_v="3", js_parts=["../rec-sections/sections.js", "store.js", "voice.js"], pre_js=["/main_js/panel-view.js?v=2", "/main_js/link-open.js?v=3", "/main_js/hive.js?v=2", "/main_js/cloud-files.js?v=6", "/main_js/narrate.js?v=1", "/main_js/mic-pick.js?v=1"]),
    "narration": dict(title="MES Narration", page_title="Text to Speech in Your Own Voice: Free Narration Tool (MP3, M4A, WAV)",
                 tag="Type it. Hear it. In your own voice.", accent="#6d28d9", dark="#4c1d95", tint="#ede9fe",
                 desc="Free text to speech narration tool: type a script and get a voice-over in 28 natural English voices or in your own voice from a 15-second sample. Runs in your browser, nothing uploaded. Download MP3, M4A or WAV, or add it to the MES Video Editor.",
                 js_v="8", js_parts=["../rec-sections/sections.js"], pre_js=["/main_js/voice-picker.js?v=1", "/main_js/tab-progress.js?v=1", "/main_js/narrate.js?v=1", "/main_js/mic-pick.js?v=1"]),
    # MES Feeds (2026-11-23, mes.fm/feeds): RSS feeds written by build_feeds.py (feeds/*.xml + index.json), copy / Feedly / Inoreader
    # buttons, and an owner-only Podping sender (custom_json pp_<medium>_update via MESHive). Source tool_apps_src/feeds/.
    "feeds": dict(title="MES Feeds", page_title="RSS Feeds: Follow MES Without an Account",
                  tag="Follow MES your way.", accent="#c2410c", dark="#9a3412", tint="#fdeee4",
                  desc="Free RSS feeds for everything new on MES: calculators and tools, posts on 9/11, the Hutchison Effect, conspiracy, science and crypto, livestreams and YouTube videos. Paste a link into any feed reader; new items are announced on Hive with Podping.",
                  meta_desc="RSS feeds for everything new on MES: tools, posts, livestreams and videos. Paste a link into any feed reader; updates are announced on Hive with Podping.",
                  js_v="1", pre_js=["/main_js/hive.js?v=2"],
                  head_extra='<link rel="alternate" type="application/rss+xml" title="Everything new on MES" href="https://mes.fm/feeds/everything.xml">'),
    "ping": dict(title="MES Ping Test", page_title="Ping Test: Continuous Latency, Jitter and Packet Loss Test",
                 tag="Like ping -t, in your browser.", accent="#0e7490", dark="#155e75", tint="#dcf1f6",
                 desc="Free continuous ping test: check latency, jitter and packet loss to Cloudflare 1.1.1.1, Google 8.8.8.8, mes.fm or any website, with a live chart, ping-style log and plain-word verdicts for gaming, calls and streaming. Nothing to install.",
                 js_v="2"),
    # MES YouTube Audio Analyzer (2026-11-04, mes.fm/youtube-audio): waveform, loudness (LUFS / true peak / LRA), spectrogram, average spectrum,
    # silences, loudest moments, clipping, platform targets. Sources: a dropped file (MESConvEngine for AVI / MKV ...), a direct media link the
    # browser may fetch, or tab audio (getDisplayMedia) while the video plays in the site's own embedded player. No server: YouTube's audio is
    # never downloaded. lib.js = MESYA (streaming BS.1770 analyzer), tests tool_apps_src/youtube-audio-tests.js.
    "youtube-audio": dict(title="MES YouTube Audio Analyzer", page_title="YouTube Audio and Music Analyzer: Spectrogram, Tempo, Key and Loudness", doc_title="YouTube Audio Analyzer: Spectrogram, BPM, Key, Loudness | MES", faq_ld=True,
                     tag="See and measure the sound of any video or song.", accent="#c2410c", dark="#9a3412", tint="#fdeee4",
                     desc="Free YouTube music and audio analyzer: see the spectrogram and waveform of a video or song, its tempo (BPM), key and notes, bass and treble, and how loud it is (LUFS). Works with YouTube, 3Speak, Rumble, Odysee, BitChute, X and your own audio or video files. Nothing is uploaded.",
                     meta_desc="See the spectrogram of a YouTube video or song and find its tempo (BPM), key, notes and loudness (LUFS). Free. Your own audio and video files work too.",
                     js_v="9", lib_from=["convert-video"], js_parts=["../convert-video/engine.js"], pre_js=["/main_js/desktop-card.js?v=1"]),
    # MES Transcript & Timestamps (2026-11-14, mes.fm/transcript): YouTube captions via api/yt-transcript.js (YouTube's player API as its Android app,
    # no key), Whisper (transformers.js 3.7.6) in the browser for 3Speak / Odysee / files, chapter-timestamp drafts (TextTiling) + AI request, exports.
    # lib.js = MESTx, tests tool_apps_src/transcript-tests.js. MESYA (youtube-audio lib) parses links / reads 3Speak; convert-video engine for odd files.
    "transcript": dict(title="MES Transcript & Timestamps", page_title="YouTube Transcript and Chapter Timestamps Generator",
                       tag="Every word, every timestamp.", accent="#b91c1c", dark="#991b1b", tint="#fde8e8",
                       desc="Free YouTube transcript generator: paste a link to get the video's captions with clickable times, search them, and copy or download them as text, paragraphs, SRT or VTT. Make chapter timestamps for your description. 3Speak, Odysee and your own files get a transcript from speech recognition in your browser.",
                       meta_desc="Get any YouTube video's transcript with clickable times, make chapter timestamps for your description, and download TXT, SRT or VTT. Also 3Speak, Odysee and your own files.",
                       js_v="2", lib_from=["youtube-audio", "convert-video"], js_parts=["../convert-video/engine.js"]),
    # MES Watch (2026-11-07, mes.fm/watch): a plain player for YouTube (IFrame API, nocookie), 3Speak (HLS) and Odysee (file) in our own <video>,
    # Rumble / BitChute / X embeds; Up next / Saved / History with resume, in localStorage mes-watch:v1. lib.js = MESWatch on top of
    # youtube-audio's MESYA.parseLink (lib_from). Tests: node tool_apps_src/watch-tests.js.
    "watch": dict(title="MES Watch", page_title="Watch YouTube, 3Speak, Rumble and Odysee Videos Without Distractions",
                  tag="Just the video. No feed, no comments.", accent="#be185d", dark="#9d174d", tint="#fce7f1",
                  desc="Free distraction-free video player: paste YouTube, 3Speak, Odysee, Rumble, BitChute or X links and watch them on a plain page with no recommendations or comments. Up next list, save for later, resume where you stopped, speed up to 16x. Nothing is uploaded.",
                  meta_desc="Watch YouTube, 3Speak, Odysee and Rumble videos on a plain page: no recommendations, no comments. Up next list, save for later, resume, speed control.",
                  js_v="51", lib_from=["youtube-audio"], js_parts=["sync.js", "youtube.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=3", "/main_js/desktop-card.js?v=1"]),
    # MES Mic Test (2026-10-28, mes.fm/mic-test): live dBFS meter (OBS style), verdict, noise floor, 10 s recording, spectrogram, speaker test; OBS / macOS / Yeti help.
    # lib.js = MESMic, tests tool_apps_src/mic-test-tests.js. Audio never leaves the browser.
    "mic-test": dict(title="MES Mic Test", page_title="Mic Test: Check Your Microphone Level in dBFS (OBS, Yeti, Mac)",
                     tag="See your real microphone level.", accent="#7c3aed", dark="#5b21b6", tint="#efe7fd",
                     desc="Free online mic test: see your microphone's real input level in dBFS on an OBS-style meter, find out if you are too quiet or clipping, measure room noise, record and compare takes, and test your speakers left and right. Private.",
                     js_v="2"),
    # MES Video Database (2026-10-30, mes.fm/database): every public MES video with its links on YouTube, Hive, 3Speak, Rumble, Odysee, BitChute,
    # Telegram, mes.fm and the PDF notes; search, series / topic / platform chips, sort, Grid / List / Table, share links (?q=&s=&p=&yr=&sort=&view=).
    # Data = mes.fm/database/data.json from update_video_database.py (the owner's xlsx + the repo's YouTube / Hive lists + yt-dlp); lib.js = MESVDB,
    # tests tool_apps_src/database-tests.js.
    "database": dict(title="MES Video Database", page_title="MES Video Database: Every Video and Where to Watch It",
                     tag="Every MES video, every place to watch it.", accent="#1d5fa8", dark="#164a85", tint="#e2ecf8",
                     desc="Search every Math Easy Solutions video since 2011: math tutorials, livestreams, #911Truth, Hutchison Effect, experiments and more, with links to YouTube, Hive, 3Speak, Rumble, Odysee, BitChute and Telegram. Filter by series, topic or site, sort by date, views or length.",
                     meta_desc="Search every Math Easy Solutions video since 2011, with links to YouTube, Hive, 3Speak, Rumble, Odysee, BitChute and Telegram. Filter by series, topic or site.",
                     js_v="1"),
    # MES Telegram Archive (2026-11-02, mes.fm/telegram): every post of t.me/meslinks. Data = mes.fm/telegram/data/index.json + c<k>.json from
    # update_telegram_archive.py (t.me/s web preview, parsed by lib.js = MESTg through cli.js); newer posts at runtime from api/tg-latest.js
    # (_tg-lib.js = byte-identical copy of lib.js). Tests: node tool_apps_src/telegram-tests.js.
    "telegram": dict(title="MES Telegram Archive", page_title="MES Links Telegram Archive: Search Every Post of t.me/meslinks",
                     tag="Every post of the MES Links channel, searchable.", accent="#0e6f9e", dark="#0b5679", tint="#e1f2fb",
                     desc="Search every post of the MES Links Telegram channel (t.me/meslinks) since 2021: new videos and livestreams, #911Truth, the Hutchison Effect, math, science, crypto and Hive, memes and more. Filter by topic, year, kind of post or the site a post links to.",
                     meta_desc="Search every post of the MES Links Telegram channel (t.me/meslinks): videos, livestreams, 9/11 Truth, Hutchison Effect, math, crypto and memes.",
                     js_v="4"),
    # MES X Archive (2026-12-15, mes.fm/x): every post of x.com/MathEasySolns, cloned from the Telegram Archive page. Data = mes.fm/x/data/index.json +
    # c<k>.json from tool_apps_src/x/import.js (the owner's own X data archive zip, plus single posts from X's syndication answer: --seed / --id);
    # lib.js = MESX. No runtime top-up (X has no keyless feed). Tests: node tool_apps_src/x-tests.js.
    "x": dict(title="MES X Archive", page_title="MES X Archive: Search Every Post of @MathEasySolns",
              tag="Every post of @MathEasySolns, searchable.", accent="#1f2937", dark="#111827", tint="#eceef1",
              desc="Search the posts of Math Easy Solutions on X (@MathEasySolns): new videos and livestreams, math, #911Truth, the Hutchison Effect, science, crypto and Hive, memes and more. Filter by topic, year, kind of post or the site a post links to.",
              meta_desc="Search the posts of Math Easy Solutions on X (@MathEasySolns): videos, livestreams, math, 9/11 Truth, Hutchison Effect, science, crypto and memes.",
              js_v="3"),
    # MES Storage Analyzer (2026-10-29, mes.fm/storage): WinDirStat / DaisyDisk in the browser. lib.js = MESStorage (scan of a FileSystemDirectoryHandle,
    # also run as a Blob Web Worker from its own source; model in typed arrays, squarify, sunburst, lists, CSV/JSON), tests tool_apps_src/storage-tests.js.
    "storage": dict(title="MES Storage Analyzer", page_title="Storage Analyzer: See What Is Taking Up Space in a Folder",
                    tag="Find what fills your disk.", accent="#0d7a5f", dark="#0a5c48", tint="#dff2ec",
                    desc="Free disk usage analyzer in your browser, like WinDirStat or DaisyDisk: look at a folder, your browsers (Brave, Chrome, Edge, Firefox, Safari) or the whole computer and see what takes up the space as a sunburst or treemap, with a folder table, largest files, file types, old and large files, duplicates, empty folders, and which OneDrive / iCloud / Dropbox files are only in the cloud. Nothing is uploaded.",
                    js_v="10", js_parts=["places.js"], pre_js=["/main_js/desktop-card.js?v=1"], nav_extra=ST_NAV_INFO, menu_extra=ST_NAV_MENU),
    # MES Files (2026-12-27, mes.fm/files, /edits 998e66aba94e): file manager; lib.js = the rules, web.js = folders in a browser. Desktop: desktop-shell/apps/files.
    "files": dict(title="MES Files", page_title="File Manager Online: Two Sides, Tabs and Batch Rename",
                  tag="Tidy up your folders.", accent="#1f5fbf", dark="#174a96", tint="#e3edfb",
                  desc="Free file manager in your browser, and a program for Mac and Windows: two folders side by side, tabs, folder sizes, search by size and kind, previews, and new names for many files at once. An alternative to Finder and File Explorer where nothing is written over and deleting can be undone. Nothing is uploaded.",
                  meta_desc="Free file manager with two sides, tabs, folder sizes, previews and batch rename. An alternative to Finder and File Explorer. Nothing is uploaded.",
                  js_v="1", js_parts=["lib.js", "web.js"], pre_js=["/main_js/desktop-card.js?v=1", "/main_js/panel-view.js"]),
    # Browser Storage & Memory (2026-11-07, mes.fm/browser-storage): a sub-page of the Storage Analyzer brand. Measures what mes.fm keeps in this browser
    # (localStorage, sessionStorage, IndexedDB, Cache storage, OPFS, cookies, service workers), names the tool each piece belongs to, deletes per item / tool,
    # asks for persistent storage, backs up / restores saved settings; this tab's JS memory (performance.memory) with a live chart; a per-browser guide
    # for every site's storage and per-tab memory (pages can't see those). lib.js = MESBS (node tests tool_apps_src/browser-storage-tests.js).
    "browser-storage": dict(title="Browser Storage & Memory", page_title="Browser Storage and Memory: What This Site Keeps in Your Browser",
                    tag="See and clear what mes.fm stores in this browser.", accent="#0d7a5f", dark="#0a5c48", tint="#dff2ec",
                    desc="See what mes.fm keeps in your browser, tool by tool: saved settings (localStorage), autosaved projects (IndexedDB), downloaded AI models (Cache storage), private files and cookies, with sizes, the browser's storage limit and a delete button for each. Plus this tab's memory over time and where your browser shows every site's storage and every tab's memory. Nothing is uploaded.",
                    meta_desc="See and clear what mes.fm stores in your browser: settings, autosaved projects, AI model downloads and cookies, with sizes and the storage limit, plus this tab's memory.",
                    brand=dict(slug="storage", title="MES Storage Analyzer", tag="Find what fills your disk."), tab=1,
                    nav_extra=ST_NAV_INFO, menu_extra=ST_NAV_MENU, js_v="1"),
    # MES File Safety Check (2026-10-29, mes.fm/file-check): what a file really is (magic bytes vs name), common malware tricks (disguised programs, double
    # endings, RLO, Office macros / template injection / DDE, PDF JavaScript / Launch, password zips, zip bombs, phishing HTML, shortcuts), EICAR, hashes with
    # VirusTotal / MalwareBazaar links, a link checker and an honest "how to really scan your computer" guide. Not an antivirus. lib.js = MESScan (node tests
    # tool_apps_src/file-check-tests.js); MESImg (image-converter) only for building the example docm. Everything stays in the browser.
    "file-check": dict(title="MES File Safety Check", page_title="Is This File Safe? File Safety Check and Suspicious Link Checker",
                       tag="See what a file really is and spot common malware tricks.", accent="#b42318", dark="#8a1a12", tint="#fde7e4",
                       desc="Free file safety check: drop files or a whole folder to see what each one really is and spot the tricks malware uses, like programs disguised as PDFs, double endings, Office macros, PDF JavaScript, password-protected zips and phishing pages. Get SHA-256 hashes to look up on VirusTotal, check suspicious links, and learn how to really scan your computer. Nothing is uploaded.",
                       meta_desc="Free file safety check: spot disguised programs, macros, PDF JavaScript, zip bombs and phishing files, get hashes for VirusTotal and check links. Nothing is uploaded.",
                       js_v="1", lib_from=["image-converter"]),
    # MES Password Breach Check (2026-11-30, mes.fm/password-check): is a password in Have I Been Pwned's Pwned Passwords? The SHA-1 is made in the
    # browser and only its first 5 hex characters go to api.pwnedpasswords.com/range/ (k-anonymity, Add-Padding), plus a pattern-based strength estimate,
    # a pasted-list check and an EFF-word-list passphrase maker. lib.js = MESPw (node tests tool_apps_src/password-check-tests.js). Nothing stored.
    "password-check": dict(title="MES Password Breach Check", page_title="Has My Password Been Leaked? Private Password Breach Check",
                           tag="See if a password was leaked, without sending it.", accent="#2b4acb", dark="#1e3799", tint="#e7ecfd",
                           desc="Free, private password breach check: see if a password appears in over a billion leaked passwords from Have I Been Pwned, without ever sending it. Only the first 5 characters of its fingerprint leave your browser, and you can see exactly what is sent. Plus how long it would take to guess, tips to fix it, a check for a whole list, and a strong random passphrase maker. Nothing is stored.",
                           meta_desc="Free private password breach check with Have I Been Pwned: only 5 characters of the hash leave your browser. Strength estimate, list check, passphrase maker.",
                           js_v="1"),
    # MES Password Strength (2026-12-30, mes.fm/password-strength, /edits afc8b556a583): how long a password holds against different guessers. lib.js = MESPS on
    # top of MESPw (lib_from), tests node tool_apps_src/password-strength-tests.js. secure=True like /keys: no ads, comments, sidebar or foreign code, strict
    # Content-Security-Policy in vercel.json, so that "what you type stays here" is enforced by the browser. Notes: claude-notes/password-strength.md.
    "password-strength": dict(title="MES Password Strength Checker", page_title="Password Strength Checker: How Long Would It Take to Crack?",
                              tag="See how long your password would hold.", accent="#6d3fc4", dark="#55309c", tint="#f0eafb",
                              desc="Free, private password strength checker: see how long a password would hold against a login page, one graphics card or a thousand, by trying everything, by guessing smartly, or when somebody already knows a part of it. With 25 examples, real hashing speeds, a length table, quantum computers explained honestly, and a maker of strong passwords and passphrases. Nothing you type leaves your browser.",
                              meta_desc="Free private password strength checker: time to crack for real attackers, 25 examples, quantum computers explained, and a strong password maker. Nothing is sent.",
                              js_v="1", no_ads=True, no_comments=True, no_sidebar=True, secure=True, lib_from=["password-check"], pre_js=["/main_js/panel-view.js?v=2"], head_extra=PAGE3_HEAD),
    # MES Keys (2026-12-29, mes.fm/keys): encrypted vault for key files and secrets. lib.js = MESVault (format + crypto, tests node tool_apps_src/keys-tests.js),
    # import.js = KVIn (PDF / QR / OCR), reader.* = the offline reader (node tool_apps_src/keys/build-reader.js). secure=True: harden_page.py runs last (no
    # code from other sites, no inline scripts: strict Content-Security-Policy in vercel.json). No ads, comments, sidebar. Notes: claude-notes/keys.md.
    "keys": dict(title="MES Keys", page_title="Encrypted Vault for Private Keys, Recovery Phrases and Key Files",
                 tag="Lock your keys away, online and on paper.", accent="#146c54", dark="#0e5240", tint="#e1efe9",
                 desc="Free encrypted vault for private keys, recovery phrases, passwords, SSH keys and key PDFs. Everything is locked in your browser with AES-256 before it is stored. Pick the keys out of a PDF, a photo or a QR code, use several passwords, keep the vault on a USB stick, on paper as QR codes, in a folder or in your own cloud, and open it without internet. No account, nothing is sent to mes.fm.",
                 meta_desc="Free encrypted vault for private keys, recovery phrases and key files. Locked in your browser; keep it on USB, on paper or in your own cloud. Works offline.",
                 js_v="7", no_ads=True, no_comments=True, no_sidebar=True, secure=True, lib_from=["password-check"], js_parts=["bip39.js", "roles.js", "import.js"],
                 pre_js=["/keys/js/vendor/argon2.js?v=1", "/main_js/select-search.js?v=3", "/main_js/cloud-files.js?v=6", "/main_js/desktop-card.js?v=1", "/main_js/app-links.js?v=4"],
                 head_extra='<link rel="prefetch" href="/keys/js/reader-html.js?v=5"><link rel="prefetch" href="/keys/js/vendor/jsqr.js"><link rel="prefetch" href="/keys/js/vendor/qrcode.js"><link rel="prefetch" href="/keys/js/vendor/pdf.min.js"><link rel="prefetch" href="/keys/js/vendor/pdf.worker.min.js"><link rel="prefetch" href="/main_js/photo-prep.js?v=3">' + PAGE3_HEAD),
    # MES Crypto Explorer (2026-12-26, mes.fm/crypto-explorer, /edits 2eca58d63978): XRP, Hive and Bitcoin accounts / transactions / blocks from the chains' own
    # public servers (no key); only the leaderboards use a function, api/crypto-rich.js (lib copy api/_crypto-lib.js). lib.js = MESCX, tests node tool_apps_src/crypto-explorer-tests.js. What is looked up stays after the # of the address.
    "crypto-explorer": dict(title="MES Crypto Explorer", page_title="Crypto Explorer: XRP, Bitcoin, Litecoin, Hive and Pixa Look Up",
                          tag="Look up any XRP, Bitcoin, Litecoin, Hive or Pixa account and follow the money.", accent="#0f6e84", dark="#0a5163", tint="#e0f1f5",
                          desc="Free explorer for XRP, Bitcoin, Litecoin, Hive, Pixa (Pixagram), Steem and Blurt in plain words: type an address, an account name, a transaction or a block number and see the balance, the history and a picture of where the money came from and went. Live blocks, destination tags, memos, tokens, rewards and fees, CSV download. Leaderboards show the biggest holders of each coin and of 200 XRP Ledger tokens, with charts you can tap. No login, no keys.",
                          meta_desc="Free XRP, Bitcoin, Litecoin, Hive and Pixa explorer: balances, payments, memos, blocks and a map of where the money went, in plain words. No login, no keys.",
                          js_v="4"),
    # MES Hive Security Check (2026-12-13, mes.fm/hive-security, /edits e8da8936a178): who can sign for a Hive account (owner / active / posting
    # account_auths + keys), known closed services (@helios.trader ...), recovery, power-down routes, security history; Remove = account_update
    # signed in Keychain / HiveAuth (Active). lib.js = MESHiveSec, tests node tool_apps_src/hive-security-tests.js.
    "hive-security": dict(title="MES Hive Security Check", page_title="Hive Account Security Check: Who Can Sign for Your Account?",
                          tag="See which apps can sign for a Hive account, and remove the ones you don't use.", accent="#c2410c", dark="#9a3412", tint="#fdeee6",
                          desc="Free Hive account security check: type any Hive username and see every app and account that can sign Owner, Active or Posting transactions for it, which of those services have closed (like hive.trading's @helios.trader), extra or reused keys, the recovery account, waiting recovery changes, power-down routes and key changes in its history, in plain English. Remove an app in one click with Hive Keychain. No login, no keys.",
                          meta_desc="Check any Hive account: which apps can sign Active / Posting for it, closed services like @helios.trader, reused keys, recovery and power-down routes. Remove with Keychain.",
                          js_v="1", pre_js=["/main_js/hive.js?v=2"]),
    # MES Gallery (2026-11-02, mes.fm/gallery): view your own photos and videos from a folder, nothing uploaded. lib.js = MESGallery (types, header sizes, EXIF dates,
    # sort / filter / group, justified / square / masonry / list layout, viewer fit maths, video speed + A-B loop; node tests tool_apps_src/gallery-tests.js);
    # MESExif (exif-viewer) for dates and the details panel. PWA manifest gallery/manifest.webmanifest (file_handlers -> launchQueue).
    "gallery": dict(title="MES Gallery", page_title="Photo and Video Viewer for Your Folders, Private and Fast",
                    tag="Your photos and videos, beautifully, nothing uploaded.", accent="#7c3aed", dark="#5b21b6", tint="#ede7fd",
                    desc="Free photo and video viewer in your browser: open a folder (with subfolders) and see thousands of pictures and videos in rows, squares, masonry or a list, grouped by day, month, folder or type. Search in plain words by date, place, camera, tags and stars, or by what a picture shows with AI that runs on your device. Big viewer with zoom, slideshow, rotation, favourites and star ratings, and video speed controls from 0.25x to 4x with frame steps and A-B loops. Nothing is uploaded.",
                    meta_desc="Free photo and video viewer for your folders with plain-words search: dates, places, tags, stars and on-device AI. Slideshow, zoom, video speed. No uploads.",
                    js_v="9", lib_from=["exif-viewer"], js_parts=["meta.js", "search.js", "ai.js"], pre_js=["/main_js/desktop-card.js?v=1"],
                    head_extra='<link rel="manifest" href="/gallery/manifest.webmanifest"><meta name="theme-color" content="#5b21b6">', **_photo_nav("gallery")),
    # MES GPS Camera (2026-12-14, /edits be383bff37fc): camera with a live location stamp (place, address, coordinates in DD / DMS / DDM / UTM / MGRS / Plus Code,
    # altitude, accuracy, compass, date + zone, small OpenFreeMap map via MapLibre, project / note / extra line, logo), 6 stamp styles, EXIF GPS written into the JPEG,
    # stamping photos you already have (their own EXIF GPS / date via MESExif), gallery in IndexedDB, ZIP / CSV / GPX / KML. lib.js = MESGeoCam (node: tool_apps_src/gps-camera-tests.js).
    # Address: Photon (komoot, OSM) then BigDataCloud's client-side API; only the coordinates are sent. App: gps-camera-app/ (fm.mes.gpscamera).
    "gps-camera": dict(title="MES GPS Camera", page_title="GPS Map Camera: Stamp Location, Address, Date and Time on Photos",
                       tag="Photos with the place, coordinates, date and time stamped on them.", accent="#0f766e", dark="#0a5750", tint="#dcf2ef",
                       desc="Free GPS camera: take photos with the address, latitude and longitude, map, altitude, compass direction, date and time stamped on them, or stamp photos you already have. Six stamp styles, your logo and notes, UTM / MGRS / DMS coordinates, location saved in the photo file. Private: photos never leave your device.",
                       meta_desc="Free GPS map camera: stamp address, coordinates, map, date and time on photos. Your logo, notes, UTM / DMS. Stamp old photos too. Nothing uploaded.",
                       js_v="3", share_img="gps-camera/img/share.jpg", lib_from=["exif-viewer", "image-converter"], pre_js=["/main_js/zone-fix.js?v=1", "/main_js/select-search.js?v=2"], vars={"SEO": "@seo.html"}),
    "exif-viewer": dict(title="MES EXIF Viewer", page_title="EXIF Viewer: Photo Metadata, GPS Location and AI Flags",
                        tag="See the hidden data in a photo.", accent="#0f766e", dark="#0a5750", tint="#dcf2ef",
                        desc="Free EXIF viewer: drop a photo to see the camera, date, settings, GPS location, editing software and AI / Content Credentials flags hidden in it, and save a clean copy with all metadata removed. Private: the photo never leaves your browser.",
                        js_v="1"),
    # MES AI Detector (2026-11-20, mes.fm/ai-detector): evidence, not a verdict. lib.js = MESAID (C2PA / IPTC digital source type / generator PNG text / XMP / EXIF
    # signals, MP4 container walk, text statistics, ELA + noise maps; tests: node tool_apps_src/ai-detector-tests.js). Optional in-browser models via transformers.js 3.7.6:
    # onnx-community/ai-image-detect-distilled-ONNX (MIT, 15 MB) and Xenova/distilgpt2 (Apache 2.0, ~85 MB). Paid opinion = copies a prompt and opens /ai.
    "ai-detector": dict(title="MES AI Detector", page_title="AI Detector for Pictures, Videos and Text: Evidence, Not Guesses",
                        tag="Was it made with AI? Was it copied? See the evidence.", accent="#9333ea", dark="#6b21a8", tint="#f5ebfe",
                        desc="Free AI detector for pictures, videos and text: reads Content Credentials (C2PA), the IPTC AI label and Stable Diffusion / Midjourney / ComfyUI traces, runs an optional on-device model, shows error-level and noise views, checks text for chatbot patterns, and finds out if a post, article or picture was copied (exact-phrase and reverse image searches). Honest: evidence, not a verdict. Nothing is uploaded.",
                        meta_desc="Free AI detector for pictures, videos and text, plus a was-it-copied check. Reads C2PA Content Credentials and AI labels, checks text patterns. Evidence, not guesses.",
                        js_v="6", lib_from=["exif-viewer", "reverse-image-search"], pre_js=["/main_js/panel-view.js"]),
    # Domain Lookup (2026-10-14): lib.js = findings from the API answer (tests: tool_apps_src/domain-lookup-tests.js), mes.fm/api/domain-lookup.js = RDAP + DNS over HTTPS + RDAP for IPs + Internet Archive.
    "domain-lookup": dict(title="MES Domain Lookup", page_title="Domain Lookup: Whois, Domain Age, Owner and Hosting",
                          tag="Who is behind a website, and how old is it?", accent="#1d4ed8", dark="#1e3a8a", tint="#e1e9fc",
                          desc="Free domain lookup (whois / RDAP): see when a domain was registered and how old the website is, the registrar, expiry date, name servers, who hosts it, DNS and email setup, when the Internet Archive first saved it, and warning signs like a brand-new domain.",
                          js_v="1"),
    # Site Traffic & Rank: Tranco popularity rank (+30-day history), domain age / hosting (domain-lookup's lib via lib_from + its API), Wayback history, opt-in tech detection (api/site-traffic.js).
    # Visits = a rough range estimated from the rank (MESTraffic.estimate; Similarweb's real numbers are proprietary); rank history kept in Upstash so the chart grows past 30 days;
    # optional free sources: Chrome UX Report (env CRUX_API_KEY) and Cloudflare Radar (env CLOUDFLARE_RADAR_TOKEN). Tests: node tool_apps_src/site-traffic-tests.js.
    "site-traffic": dict(title="MES Site Traffic & Rank", page_title="Website Traffic Checker: Site Rank, Popularity and Age",
                         tag="How popular is a website, and for how long?", accent="#0f766e", dark="#134e4a", tint="#d9f2ee",
                         desc="Free website traffic checker: a site's popularity rank, a rough estimate of its monthly visits, a history chart, the phone / desktop split of real Chrome visitors, domain age, hosting and what technology it uses.",
                         js_v="3", lib_from=["domain-lookup"]),
    # MES Market Signals (2026-10-24, mes.fm/signals; part of MES Crypto): data = mes.fm/api/signals.js (one aggregator, keyless sources); lib.js is shared with the API
    # as mes.fm/api/_signals-lib.js (byte-identical copy). Tests: node tool_apps_src/signals-tests.js. Informational only, never advice.
    "signals": dict(title="MES Market Signals", page_title="Market Signals: Fear & Greed, Fed Rate, Yield Curve and Crypto Dashboard",
                    tag="Fear & greed, prices, rates, the Fed and the odds, free in one place.", accent="#277bb6", dark="#1b5c8a", tint="#e3eef8",
                    desc="Free market signals dashboard: the Crypto Fear & Greed Index, a stock-market fear & greed reading, Bitcoin and crypto prices, the S&P 500, gold and oil, the fed funds rate, Treasury yields and the yield curve, the next Fed meeting, prediction-market odds on the economy and on wars and ceasefires, the Doomsday Clock and the day's headlines, each explained in plain English. Not financial advice.",
                    js_v="9",
                    nav_extra=SIG_NAV_INFO, menu_extra=SIG_NAV_MENU),
    # MES World War Odds (2026-12-11, mes.fm/world-war-odds; /edits af03d1e04d16): a sub-page of the Market Signals brand (tab 1, "War Odds" in
    # SIG_NAV_INFO). The prediction markets' own Yes prices on questions closest to a world war (Polymarket; Kalshi had none), grouped by
    # MESWW.GROUPS; a calculator that only does the visitor's own arithmetic; the Doomsday Clock (MESSig.DOOMSDAY) and MESSig.WAR_COSTS.
    # Data = mes.fm/api/world-war.js; lib.js shared as mes.fm/api/_ww-lib.js (byte-identical copy). Tests: node tool_apps_src/world-war-odds-tests.js.
    # Top of the page (2026-12-12, /edits 63ef1f1960e7): MESWW.model() settings model (model.js) + shared settings board mes.fm/api/ww-model.js.
    "world-war-odds": dict(title="MES World War Odds", page_title="World War 3 Odds: What Prediction Markets Say About a World War",
                    tag="What traders pay on Taiwan, NATO and Russia, nuclear weapons and other big-power clashes.", accent="#277bb6", dark="#1b5c8a", tint="#e3eef8",
                    desc="Free world war odds page: the prediction markets' own prices on a Chinese invasion or blockade of Taiwan, NATO and Russia, US clashes with Russia or China, nuclear tests and other questions closest to a world war, a calculator to combine them with your own judgement, the Doomsday Clock since 1947 and what the Iran war has cost. Readings, not forecasts.",
                    meta_desc="World War 3 odds from prediction markets: Taiwan, NATO and Russia, nuclear tests, US-China clashes, a calculator to combine them, and the Doomsday Clock.",
                    js_v="3", lib_from=["signals"], js_parts=["model.js"], vars={"SEO": "@seo/en.html"}, pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6"], brand=dict(slug="signals", title="MES Market Signals", tag="Fear & greed, prices, rates, the Fed and the odds, free in one place.", own_look=True), tab=1,
                    share_img="world-war-odds/img/share.jpg", nav_extra=SIG_NAV_INFO, menu_extra=SIG_NAV_MENU),
    # MES Iran War Tracker (2026-12-10, mes.fm/iran-war-tracker): strike map (hand-entered, dated, each with its source: data.js), Strait of Hormuz
    # transits (IMF PortWatch), energy damage + oil / gas prices, US cost estimates (MESSig.WAR_COSTS via lib_from signals), prediction markets,
    # news and official statements. Live parts = mes.fm/api/iran-war.js (keyless); lib.js shared as mes.fm/api/_iran-lib.js (byte-identical copy).
    # 12 more languages like Market Signals: IW_LANG_SLUGS + _iran_pages(), translations tool_apps_src/iran-war-tracker/i18n/<code>.json.
    # Tests: node tool_apps_src/iran-war-tracker-tests.js. Neutral wording; no forecasts of our own.
    "iran-war-tracker": dict(title="MES Iran War Tracker", page_title="Iran War Tracker: Strike Map, Strait of Hormuz, Oil Prices and Costs",
                    tag="Where strikes were reported, what happened to Hormuz shipping and energy, with every source linked.", accent="#4a5d73", dark="#2f3e4f", tint="#e5ebf2",
                    desc="Free Iran war tracker: a map of reported strikes on Iran and by Iran and its allies in the June 2025 and 2026 wars, each dated and linked to its source; ships through the Strait of Hormuz each day (IMF PortWatch); reported damage to energy sites; oil and gas prices; published US cost estimates; prediction-market odds; news headlines and official statements.",
                    meta_desc="Iran war tracker: map of reported strikes both ways with sources, Strait of Hormuz ship traffic, energy damage, oil prices, war costs and news.",
                    js_v="7", lib_from=["signals"], js_parts=["data.js"], pre_js=["/main_js/panel-view.js"],
                    nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/signals?tab=geo'>Signals</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/world-war-odds'>War Odds</a></li>",
                    menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/signals?tab=geo\">MES Market Signals</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/world-war-odds\">MES World War Odds</a></li>"),
    # MES Debt Clock (2026-10-25, mes.fm/debt-clock): US / world / Canada government debt as running estimates (last official figure + average change over a stated window).
    # Data = mes.fm/api/debt.js (one aggregator, keyless: Treasury Fiscal Data, FRED, IMF DataMapper, Statistics Canada, Bank of Canada); lib.js is shared with the API as
    # mes.fm/api/_debt-lib.js (byte-identical copy). Snapshot mes.fm/debt-clock/data/sample.json (`node mes.fm/api/debt.js --write`). Tests: node tool_apps_src/debt-clock-tests.js.
    # Jump-Start a Car (2026-10-29, mes.fm/jump-start): SVG simulator (drag the four clamps in order; wrong moves explained: reversed polarity, black on dead -,
    # clamps touching), jump-pack and push-start modes, battery date-code decoder, cold-power slider + chart, drain calculator, voltmeter, options/risks, printable
    # checklist. lib.js = MESJump (rules + maths; tests tool_apps_src/jump-start-tests.js). Fill window / Full screen via /main_js/panel-view.js. Keeps ads.
    "jump-start": dict(title="MES Jump-Start a Car", page_title="How to Jump-Start a Car: Interactive Simulator, Battery Age and Voltage Check",
                       tag="Practise the clamp order, read your battery's date code and see why it died.", accent="#b4261c", dark="#861b14", tint="#fbe7e5",
                       desc="Free interactive guide to jump-starting a car: drag the jumper cable clamps in the right order on a simulated engine bay and see what goes wrong if you don't, use a jump pack, push-start a manual, decode your battery's date code (like F-15), see how cold cuts cranking power, and check the battery's voltage.",
                       meta_desc="Jump-start a car step by step: drag the clamps in order on a simulator, decode your battery's date code, and check its voltage and cold cranking power.",
                       js_v="5"),
    # MES Plant Care (2026-12-23, mes.fm/plants): my plants with a learned "check the soil" gap, a sourced guide to 64 house plants, a symptom checker and a
    # light / pot helper. lib.js = MESPlants (pure, tests tool_apps_src/plants-tests.js), data.js = MESPlantData. Notes: claude-notes/plants.md.
    "plants": dict(title="MES Plant Care", page_title="Plant Care: When to Water House Plants, Free Guide and Problem Checker",
                   tag="See which plants need a look today, how to care for 64 house plants, and what is wrong with a sick one.", accent="#2f7d3b", dark="#215a2a", tint="#e4f3e6",
                   desc="Free house plant care with no account: add your plants and get a check-the-soil day that learns from what you find, reminders in your phone's calendar, a guide to 64 house plants with light, water and pet safety from named sources, a picture symptom checker, and a light and pot size helper.",
                   meta_desc="Free plant care: when to check and water each house plant, a sourced guide to 64 plants with pet safety, a picture symptom checker and light help.",
                   js_v="2", js_parts=["data.js"], pre_js=["/main_js/select-search.js?v=2", "/main_js/cloud-files.js?v=3"]),
    # MES How a Car Works (2026-11-30, mes.fm/how-a-car-works): 16 interactive lessons, one system at a time (engine, ignition, fuel, cooling, oil, electrics,
    # manual / automatic gearboxes, differential, brakes + ABS, steering, suspension, tyres, EV / hybrid, exhaust). Own SVG drawings; lib.js = MESHow (pure maths,
    # tests tool_apps_src/how-a-car-works-tests.js); lessons in lessons1-3.js (window.HCW_DEFS), page core app.js. Progress in localStorage. Keeps ads.
    "how-a-car-works": dict(title="MES How a Car Works", page_title="How a Car Works: Interactive Lessons on the Engine, Gearbox, Brakes and More",
                       tag="Sixteen moving drawings: one car system at a time, explained in plain English.", accent="#1f5fbf", dark="#164a96", tint="#e3edfb",
                       desc="Free interactive lessons on how a car works: watch a four-stroke engine fire, see the spark, fuel injection, cooling and oil systems, the battery, starter and alternator, the clutch and gearbox, automatic and CVT transmissions, the differential, brakes and ABS, steering, suspension, tyres and grip, electric and hybrid drive and the catalytic converter. Every drawing moves and has sliders to play with.",
                       meta_desc="How a car works, one system at a time: interactive moving drawings of the engine, gearbox, differential, brakes, steering, suspension, EVs and more.",
                       js_v="2", js_parts=["lessons1.js", "lessons2.js", "lessons3.js"]),
    # MES Flight Tracker (2026-11-24, mes.fm/flights): live air traffic on a MapLibre GL 5.24.1 map (OpenFreeMap tiles). Positions = mes.fm/api/flights.js
    # (adsb.lol, ODbL; grid-snapped cells cached in Upstash so visitors share upstream calls); lib.js = MESFlights, byte-identical copy at
    # mes.fm/api/_flights-lib.js; tests: node tool_apps_src/flights-tests.js. Local / ?mock=1 = mes.fm/flights/data/sample.json (node mes.fm/api/flights.js --sample).
    # extra_js moon-data.js = the forecast for mes.fm/moon (bump its ?v= in moon/index.html).
    # MES Weather (2026-12-22, mes.fm/weather; next to mes.fm/moon, which keeps its own page): plain-word forecast, hours, 10 days, draggable chart, official warnings.
    # Data = mes.fm/api/weather.js (MET Norway, CC BY 4.0, cached per 1 km cell in Upstash; warnings NWS / ECCC / MET Norway); lib.js = MESWx, byte-identical copy at
    # mes.fm/api/_weather-lib.js. Town search + nearest town = gallery/data/places.json; Moon = moon/js/moon-phase.js (shared with /moon). Tests: node tool_apps_src/weather-tests.js.
    # Local preview data: node mes.fm/api/weather.js 49.25 -123.1 --sample. App: weather-app/ (fm.mes.weather, not in the stores).
    "weather": dict(title="MES Weather", page_title="Weather Forecast in Plain Words: Hourly, 10 Days and Warnings",
                    tag="When the rain starts, how cold it gets, what to take with you.", accent="#0b63a5", dark="#084a7c", tint="#dcecfa",
                    desc="Free weather forecast that says it in plain words: when rain starts and stops, how cold it gets and what to take with you. Hour by hour and ten days for any town, with charts you can slide along for temperature, rain, wind, pressure, UV, humidity and cloud, official warnings for Canada, the United States and Norway, sunrise, sunset and the Moon. Saved places, your own units, and the last forecast stays readable offline. No account.",
                    meta_desc="Free weather forecast in plain words: when rain starts, how cold it gets, what to take. Hourly and 10-day charts, warnings, sunrise and Moon.",
                    js_v="8", extra_js={"moon-data.js": ["lib.js", "moon.js"]}, lib_from=["clock"], js_parts=["../gallery/meta.js"], share_img="weather/img/share.jpg", faq_ld=True,
                    pre_js=["/main_js/desktop-card.js?v=1", "/main_js/zone-fix.js?v=1", "/main_js/panel-view.js", "/moon/js/astronomy.browser.min.js", "/moon/js/moon-phase.js?v=1"]),
    "flights": dict(title="MES Flight Tracker", page_title="Flight Tracker: Live Air Traffic Map of Planes Near You",
                    tag="Every plane in the sky near you, live, free and without an account.", accent="#0e5aa7", dark="#0a3f78", tint="#dbeafe",
                    desc="Free live flight tracker: see the planes flying near you or anywhere on a world map, coloured by altitude and moving almost in real time. Click a plane for its flight number, registration, aircraft type, altitude, speed, climb rate, squawk, usual route and the trail it has flown; follow it, filter by altitude, military, helicopters or emergencies, and search by callsign or registration. Open ADS-B data from adsb.lol.",
                    meta_desc="Free live flight tracker map: planes near you by altitude, with flight number, aircraft type, route, speed and trail. Search by callsign. No sign-up.",
                    js_v="4", pre_js=["/main_js/panel-view.js"]),
    "debt-clock": dict(title="MES Debt Clock", page_title="Debt Clock: US National Debt, World Debt and Canada's Debt, Live Estimate",
                       tag="The national debt, ticking: from official figures, with the maths shown.", accent="#9b1c31", dark="#6b1220", tint="#f9e3e6",
                       desc="Free live debt clock: a running estimate of the US national debt from the Treasury's daily figures, plus world government debt and Canada's federal debt, the share per person, household and taxpayer, debt-to-GDP, interest per second, the deficit, and charts back to 1790. Every number shows its source and how it is estimated.",
                       meta_desc="Live US national debt clock from Treasury data, plus world and Canada debt: per person, debt-to-GDP, interest per second and charts since 1790.",
                       js_v="1"),
    # MES Market Cap (2026-12-09, mes.fm/market-cap; part of MES Crypto / Market Signals): biggest companies, crypto, gold + silver ranked live (list, treemap, bars)
    # + an animated race since 2010. Live data = mes.fm/api/market-cap.js (keyless: Yahoo screener + charts, CoinGecko); lib.js is shared with it as
    # mes.fm/api/_market-cap-lib.js (byte-identical copy). Snapshot mes.fm/market-cap/data/sample.json (`node mes.fm/api/market-cap.js --write`);
    # race = mes.fm/market-cap/data/race.json (`python3 build_market_cap_race.py --apply`). Tests: node tool_apps_src/market-cap-tests.js.
    "market-cap": dict(title="MES Market Cap", page_title="Largest Companies, Crypto and Gold by Market Cap, Live Ranking and Race Chart",
                       tag="Who is worth the most right now, and how the leaders raced since 2010.", accent="#1f6f5c", dark="#14503f", tint="#dff2ec",
                       desc="Free live ranking of the world's biggest assets by market value: the largest companies, Bitcoin and the top cryptocurrencies, gold and silver, as a sortable list, a treemap or bars, plus an animated bar chart race of the leaders year by year since 2010. Every number shows where it comes from; gold, silver and the race are labelled estimates. Not financial advice.",
                       meta_desc="Live ranking of the biggest companies, cryptocurrencies, gold and silver by market cap: list, treemap and an animated race chart since 2010.",
                       js_v="1", pre_js=["/main_js/panel-view.js"],
                       nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/signals'>Signals</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/sp500'>S&amp;P 500</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/crypto'>Crypto</a></li>",
                       menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/signals\">MES Market Signals</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/sp500\">MES S&amp;P 500 Tracker</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/crypto\">MES Crypto</a></li>"),
    # MES S&P 500 Tracker (2026-12-26, mes.fm/sp500): mes.fm/api/sp500.js (Yahoo Finance + Wikipedia, keyless); lib.js = mes.fm/api/_sp500-lib.js (byte-identical). Notes: claude-notes/sp500.md.
    "sp500": dict(title="MES S&amp;P 500 Tracker", page_title="S&amp;P 500 Tracker: All Companies, Price History, Heat Map and Comparison with the Index",
                  tag="Every company in the index: price, history, and how it did against the S&amp;P 500.", accent="#1b4f8f", dark="#123763", tint="#e1ecf9",
                  desc="Free S&amp;P 500 tracker: every company of the index with price, price history, market cap, P/E, dividend, risk and changes from 1 day to 10 years, each compared with the index. Sortable table with your own columns, heat map, tiles, sectors, comparison chart, favourites and lists you can share, export or save encrypted to Hive. Information only, not advice.",
                  meta_desc="All S&amp;P 500 companies in a sortable table, heat map and charts, each compared with the index. Your own lists, CSV export, no account.",
                  js_v="4", pre_js=["/main_js/panel-view.js", "/main_js/select-search.js?v=2", "/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6"],
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/signals'>Signals</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/market-cap'>Market Cap</a></li>",
                  menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/signals\">MES Market Signals</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/market-cap\">MES Market Cap</a></li>"),
    # MES Elections (2026-10-27, mes.fm/elections): US 2026 midterms (Polymarket race-by-race + Kalshi control prices, build-your-own outcome), Canada 2025 + House of
    # Commons today, BC 2024 / 2026 (Elections BC live), election calendar. Data = mes.fm/api/elections.js (keyless); lib.js is shared with it as mes.fm/api/_elections-lib.js
    # (byte-identical copy). Snapshot mes.fm/elections/data/sample.json (`node mes.fm/api/elections.js --write`). Tests: node tool_apps_src/elections-tests.js.
    # MES Investment Tracker (2026-11-23, mes.fm/investment-tracker): stocks, funds, crypto and wallets in one portfolio, kept in the browser.
    # Prices / history / search / wallet balances = mes.fm/api/invest.js (keyless sources, Upstash cache). lib.js = MESInv; tests: node tool_apps_src/investment-tracker-tests.js.
    "investment-tracker": dict(title="MES Investment Tracker", page_title="Investment Tracker: Free Portfolio Tracker for Stocks, ETFs and Crypto",
                      tag="Stocks, funds, crypto and wallets in one place. Private, no sign-up.", accent="#15803d", dark="#166534", tint="#dcfce7",
                      desc="Free portfolio tracker for stocks, ETFs, mutual funds and crypto: add your trades or import a CSV from your broker or exchange, add Bitcoin, Ethereum, Hive, XRP and Solana wallet addresses, and see live value, gains and losses, dividends, realized gains by tax year (average cost or FIFO), value over time and allocation charts in any currency. No account: your portfolio stays in your browser.",
                      meta_desc="Free private portfolio tracker for stocks, ETFs and crypto: live prices, gains, dividends, tax-year realized gains, wallet balances, CSV import. No sign-up.",
                      js_v="6", pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=3"]),
    "elections": dict(title="MES Elections", page_title="Elections Tracker: 2026 US Midterms, Canada and BC Results, Election Calendar",
                      tag="Results and market odds side by side, with every source. No spin.", accent="#0f6e6e", dark="#0a4f4f", tint="#dff3f2",
                      desc="Free, neutral elections tracker: the 2026 US midterms with every House, Senate and governor race priced by Polymarket and Kalshi, a build-your-own-outcome seat map, Canada's 2025 federal election and today's House of Commons, British Columbia's 2024 and 2026 elections with seats-versus-votes and majority tools, and a calendar of upcoming elections worldwide with sources.",
                      meta_desc="Neutral 2026 midterm tracker with race-by-race market odds and a seat builder, plus Canada and BC election results and a world election calendar.",
                      js_v="2"),
    # MES NBA Picks (2026-10-26, mes.fm/nba-picks): predicted final standings (15 teams per conference) scored against the live standings (exact, within 1/2/3, tier, points,
    # closeness, Spearman). Standings = mes.fm/api/nba-standings.js (ESPN, keyless); leaderboard = mes.fm/api/nba-picks.js (Upstash). lib.js is shared with both as
    # mes.fm/api/_nba-lib.js (byte-identical copy). Snapshot mes.fm/nba-picks/data/sample.json (`node mes.fm/api/nba-standings.js --write`). Tests: node tool_apps_src/nba-picks-tests.js.
    "nba-picks": dict(title="MES NBA Picks", page_title="NBA Standings and Playoff Predictions Tracker: How Many of Your Picks Are Right?",
                      tag="Your predicted standings and playoffs vs the live table, scored every way.", accent="#c2410c", dark="#9a3412", tint="#fdeee4",
                      desc="Free NBA standings predictions tracker: put the East, the West, the whole league or the divisions in the order you think they will finish, pick the playoff bracket, and see how many you have right against the live standings and results: exact spots, within one to three spots, the right playoff / play-in / lottery tier, points and rank correlation, with a picture of every pick. Save several sets, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Track your NBA standings and playoff predictions: East, West, whole league, divisions and bracket, scored against the live table. Compare with friends, join the leaderboard.",
                      js_v="4", vars=_picks_vars("nba", "Drag the teams into the order you think they will finish (or paste your list), pick your playoff bracket, and the score updates against today&rsquo;s standings.", "NBA"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=1),
    "nfl-picks": dict(title="MES NFL Picks", page_title="NFL Standings, Playoff Seeds and Super Bowl Predictions Tracker",
                      tag="Your AFC, NFC and Super Bowl picks vs the live standings.", accent="#c2410c", dark="#9a3412", tint="#fdeee4", src="nba-picks", js_path="nba-picks/js/nba-picks.js",
                      desc="Free NFL predictions tracker: put the AFC and NFC (your playoff seeds), the eight divisions or all 32 teams in the order you think they will finish, pick the playoff bracket to the Super Bowl, and see how many you have right against the live standings and results, with a picture of every pick. Save several sets, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Track your NFL standings, playoff seeds and Super Bowl picks against the live table: AFC, NFC, divisions, whole league and bracket. Compare with friends.",
                      js_v="4", vars=_picks_vars("nfl", "Drag the teams into the order you think they will finish (the conference order is your playoff seeding), pick the bracket to the Super Bowl, and the score updates against today&rsquo;s standings.", "NFL"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=2),
    "mlb-picks": dict(title="MES MLB Picks", page_title="MLB Standings and World Series Predictions Tracker",
                      tag="Your AL, NL and World Series picks vs the live standings.", accent="#c2410c", dark="#9a3412", tint="#fdeee4", src="nba-picks", js_path="nba-picks/js/nba-picks.js",
                      desc="Free MLB predictions tracker: put the American and National League, the six divisions or all 30 teams in the order you think they will finish, pick the postseason bracket to the World Series, and see how many you have right against the live standings and results, with a picture of every pick. Save several sets, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Track your MLB standings and World Series predictions against the live table: AL, NL, divisions, whole league and postseason bracket. Compare with friends.",
                      js_v="4", vars=_picks_vars("mlb", "Drag the teams into the order you think they will finish (or paste your list), pick your postseason bracket, and the score updates against the standings.", "MLB"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=3),
    "nhl-picks": dict(title="MES NHL Picks", page_title="NHL Standings and Stanley Cup Predictions Tracker",
                      tag="Your East, West and Stanley Cup picks vs the live standings.", accent="#c2410c", dark="#9a3412", tint="#fdeee4", src="nba-picks", js_path="nba-picks/js/nba-picks.js",
                      desc="Free NHL predictions tracker: put the Eastern and Western Conference, the four divisions or all 32 teams in the order you think they will finish, pick the playoff bracket to the Stanley Cup, and see how many you have right against the live standings and results, with a picture of every pick. Save several sets, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Track your NHL standings and Stanley Cup predictions against the live table: East, West, divisions, whole league and playoff bracket. Compare with friends.",
                      js_v="4", vars=_picks_vars("nhl", "Drag the teams into the order you think they will finish (or paste your list), pick your playoff bracket, and the score updates against today&rsquo;s standings.", "NHL"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=4),
    "la-liga-picks": dict(title="MES La Liga Picks", page_title="La Liga Table Predictions Tracker: How Many of Your Picks Are Right?",
                      tag="Your predicted La Liga table vs the live standings.", accent="#c2410c", dark="#9a3412", tint="#fdeee4", src="nba-picks", js_path="nba-picks/js/nba-picks.js",
                      desc="Free La Liga table predictor and tracker: put the 20 clubs in the order you think they will finish and see how many you have right against the live table: exact places, within one to three places, the right zone (Champions League, Europe, mid-table, relegation), points and rank correlation, with a picture of every pick. Save several tables, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Predict the La Liga table and track it against the live standings: top 4, Europe, relegation, exact places and more. Compare with friends, join the leaderboard.",
                      js_v="4", vars=_picks_vars("laliga", "Drag the clubs into the order you think they will finish (or paste your table), and the score updates against today&rsquo;s standings.", "La Liga"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=5),
    "premier-league-picks": dict(title="MES Premier League Picks", page_title="Premier League Table Predictions Tracker: How Many of Your Picks Are Right?",
                      tag="Your predicted Premier League table vs the live standings.", accent="#c2410c", dark="#9a3412", tint="#fdeee4", src="nba-picks", js_path="nba-picks/js/nba-picks.js",
                      desc="Free Premier League table predictor and tracker: put the 20 clubs in the order you think they will finish and see how many you have right against the live table: exact places, within one to three places, the right zone (Champions League, Europe, mid-table, relegation), points and rank correlation, with a picture of every pick. Save several tables, share a link, compare with friends and join the leaderboard.",
                      meta_desc="Predict the Premier League table and track it against the live standings: top 4, Europe, relegation, exact places and more. Compare with friends.",
                      js_v="4", vars=_picks_vars("epl", "Drag the clubs into the order you think they will finish (or paste your table), and the score updates against today&rsquo;s standings.", "Premier League"),
                      nav_extra=PICKS_NAV_INFO, menu_extra=PICKS_NAV_MENU, tab=6),
    # MES March Madness (2026-10-27, mes.fm/march-madness): NCAA men's + women's bracket builder with a transparent win-probability model (seed history + seed ratings
    # + season-record nudge), live ESPN results / live win probability, scoring, share links and a leaderboard. Bracket data = mes.fm/api/mm-bracket.js (ESPN scoreboard,
    # keyless); leaderboard = mes.fm/api/mm-picks.js (Upstash). lib.js is shared with both as mes.fm/api/_mm-lib.js (byte-identical copy). Snapshots of past tournaments
    # mes.fm/march-madness/data/<m|w>-<year>.json + index.json (`node mes.fm/api/mm-bracket.js --write <year>`). Tests: node tool_apps_src/march-madness-tests.js.
    "march-madness": dict(title="MES March Madness", page_title="March Madness Bracket Maker with Win Probability, Live Scores and a Leaderboard",
                          tag="Fill in your bracket, see the odds of every pick, follow it live.", accent="#1d4ed8", dark="#1e3a8a", tint="#e0e9fd",
                          desc="Free March Madness bracket maker for the NCAA men's and women's tournaments: tap teams to fill in your bracket and see the chance of every pick, the odds of a perfect bracket, a chalk-or-upset meter and your upset count. During the tournament the real scores and ESPN's live win probability come in by themselves and your points and maximum update. Save several brackets, share a link, download a picture, print it, and join the leaderboard. Until Selection Sunday, play the last tournament with its real bracket.",
                          meta_desc="Free March Madness bracket maker: the odds of every pick, a perfect-bracket chance, live scores and win probability, saving, sharing and a leaderboard.",
                          js_v="1"),
    "baby-growth-percentile-calculator": dict(title="MES Baby Growth Percentile Calculator", page_title="Baby Growth Percentile Calculator (WHO Weight, Length, Head)",
                          tag="Weight, length and head percentiles on the WHO chart.", accent="#15803d", dark="#0f5f2c", tint="#dcf3e3", src="baby-growth", js_path="baby-growth/js/baby-growth.js", js_parts=["data.js"],
                          desc="Free baby growth percentile calculator using the WHO Child Growth Standards: enter age, weight, length and head circumference to see the percentile and z-score on the growth chart, corrected age for premature babies, and a private growth log that shows your baby's trend.",
                          js_v="4"),
    "baby-feeding-log": dict(title="MES Baby Feeding Log", page_title="Baby Feeding Log and Breastfeeding Timer",
                          tag="One-tap feeds, bottles and diapers.", accent="#d97706", dark="#a85b04", tint="#fdebd0",
                          desc="Free baby feeding log and breastfeeding timer: tap left or right to time each feed, get a reminder of which side is next, log bottles, pumping and wet or dirty diapers, and see today's totals and the gap between feeds. Private, saved on your phone, no sign-up.",
                          js_v="3"),
    # MES Package Tracker (2026-11-16, mes.fm/tracking): paste / scan / photograph a tracking number -> the carrier's own tracking page (Royal Mail, USPS, UPS, FedEx, DHL,
    # Canada Post ... ~55 carriers + universal trackers). lib.js = MESTrack (patterns, UPU S10 / UPS / USPS / FedEx check digits, extract from emails and tracking links;
    # node: tool_apps_src/tracking-tests.js). No server: live status is not shown on purpose (carriers' APIs need business accounts). Saved parcels in localStorage.
    "tracking": dict(title="MES Package Tracker", page_title="Package Tracker: Find the Tracking Page for Any Tracking Number",
                     tag="Paste any tracking number. We find the carrier.", accent="#b45309", dark="#92400e", tint="#fdf0e1",
                     desc="Free universal package tracker: paste a tracking number, a shipping email or a link, or scan the label, and get the right tracking page for Royal Mail, USPS, UPS, FedEx, DHL, Canada Post, Amazon, Australia Post, China Post and 50 more carriers, with typo checks and a saved list of your parcels.",
                     meta_desc="Universal package tracker: paste or scan any tracking number and open the right carrier's tracking page: USPS, UPS, FedEx, DHL, Royal Mail, Canada Post and 50 more.",
                     js_v="2", pre_js=["/main_js/select-search.js?v=2"], head_extra='<link rel="search" type="application/opensearchdescription+xml" title="MES Package Tracker" href="https://mes.fm/tracking/opensearch.xml" />'),
    # Archive (2026-10-14): one address -> Wayback Machine, archive.today, Ghostarchive, Megalodon, Arquivo.pt, RemovePaywall, ArcHive (Hive blockchain) + the user's own sites. lib.js = engine table (shared with the
    # MES Archive extension in mes.fm/archive/extension via build_archive_extension.py), tests: node tool_apps_src/archive-tests.js.
    "archive": dict(tools_extra=EXT_TAB, title="MES Archive", page_title="Archive Any Web Page: Wayback Machine, archive.today and More",
                    tag="Save or find any page on every web archive.", accent="#1e3a8a", dark="#152a66", tint="#e3e9fb",
                    desc="Free web archive tool: paste an address and open the Wayback Machine, archive.today, Ghostarchive, Megalodon and more at once to save a copy or find old ones, add your own archive sites, send it to the Hive blockchain, and get the one-click MES Archive browser extension.",
                    js_v="5"),
    # Time Dilation Explained: a static article (content.html is generated from source.md: $..$ inline TeX, $$..$$ display TeX, MathJax via /main_js/mes-math.js). No sidebar scripts of its own.
    "time-dilation-explained": dict(title="Time Dilation Explained", page_title="Time Dilation Explained: The Equations and Their Derivation",
                    tag="Where the Lorentz factor comes from, step by step.", accent="#be185d", dark="#9d174d", tint="#fce7f3",
                    desc="Time dilation explained step by step: derive the Lorentz factor from a light clock and Pythagoras, then length contraction, the twin paradox, constant-acceleration travel and the energy needed, with worked examples, a gamma table and practice questions.",
                    brand=dict(slug="time-dilation", title="MES Time Dilation Simulator", tag="Fast ships, slow clocks."), tab=1,
                    nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/time-dilation-explained'>Explained</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/time-dilation-explained\">Time Dilation Explained</a></li>",
                    js_v="3"),
    "days-between-dates-calculator": dict(title="MES Days Between Dates Calculator", page_title="Days Between Dates Calculator",
                                          tag="Days, weeks, months, hours and business days between two dates.", accent="#2f7d32", dark="#1f5a23", tint="#e4f2e4",
                                          desc="Free days between dates calculator: count the days, weeks, months, years, hours, minutes and seconds between any two dates, with optional end-date inclusion, business days (custom weekends and holidays), time of day and shareable links.",
                                          js_v="4", lib_from=["calendar"]),
    # the three CAS pages: SymPy running in the browser (Pyodide in a Web Worker), shared engine + UI in mes.fm/main_js/cas/ (engine.py,
    # cas-worker.js, cas-client.js, cas-ui.js; loaded via pre_js) and the shared CSS tool_apps_src/_cas.css (css_extra, inlined so the
    # derived dark theme covers it). Each page's own app.js only builds requests and renders results. Tests: tool_apps_src/cas-engine-tests.py.
    "cas-calculator": dict(title="MES CAS Calculator", page_title="CAS Calculator",
                           tag="Solve, simplify, factor, limits and series.", accent="#334155", dark="#1e293b", tint="#e8ecf1",
                           desc="Free online CAS calculator (computer algebra system): solve equations, systems and inequalities with steps, find every real root of hard equations numerically, simplify, factor, expand, partial fractions, limits, series, sums and matrices.",
                           js_v="3", pre_js=CAS_JS + ["/main_js/mes-ask.js?v=1"], css_extra=["_cas.css"]),
    "derivative-calculator": dict(title="MES Derivative Calculator", page_title="Derivative Calculator",
                                  tag="Derivatives with every step explained.", accent="#c026d3", dark="#86198f", tint="#fae8ff",
                                  desc="Free derivative calculator with steps: differentiate any function using the power, product, quotient and chain rules, get higher-order, partial and implicit derivatives, evaluate at a point and plot f and f′.",
                                  js_v="1", pre_js=CAS_JS, css_extra=["_cas.css"]),
    "integral-calculator": dict(title="MES Integral Calculator", page_title="Integral Calculator",
                                tag="Antiderivatives and definite integrals with steps.", accent="#b45309", dark="#7c3a06", tint="#fdf0d9",
                                desc="Free integral calculator with steps: indefinite and definite integrals by substitution, integration by parts, partial fractions and trig rules, improper integrals with infinite bounds, numeric values when there is no closed form, and a plot of the area.",
                                js_v="1", pre_js=CAS_JS, css_extra=["_cas.css"]),
    # YouTube Money Calculator (rewritten 2026-10-02 from the 2016 jQuery page). Ads ON since 2026-11-13 (the calculator is original maths +
    # text; owner's decision). The 2016 meme archive at /youtubemoney/youtubers and the /how-much-do-youtubers-make page stay ad-free.
    "youtubemoney": dict(meta_desc="Free YouTube money calculator: estimate what a video or channel earns from views by topic, Shorts or long-form and viewer location.", share_img="youtubemoney/img/logo-big.png",
                  title="YouTube Money Calculator", page_title="YouTube Money Calculator",
                         tag="How much do YouTubers make?", accent="#cc1f1f", dark="#9a1515", tint="#fbe9e9",
                         desc="Free YouTube money calculator: estimate how much a video or channel earns from views, by topic, Shorts or long-form and viewer location, or work out how many views you need to hit an income goal. Uses your own RPM if you know it.",
                         js_v="4",
                         nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/how-much-do-youtubers-make'>Channels</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/youtubemoney/youtubers'>YouTubers</a></li>",
                         menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/how-much-do-youtubers-make\">How much do YouTubers make? (channels)</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/youtubemoney/youtubers\">YouTuber earnings archive</a></li>"),
    "calendar": dict(title="MES Calendar", page_title="Calendar",
                     tag="Moon phases, holidays and more, month by month.", accent="#2f5fd0", dark="#1f44a0", tint="#e6edfb",
                     desc="Free online calendar for any year: month and year views with today highlighted, new and full moon times, Canada, USA, UK, Australia and Vietnam holidays, Christian, Jewish and Islamic dates, seasons, eclipses, daylight-saving changes and a days-between calculator.",
                     pre_js=["/main_js/desktop-card.js?v=1"], js_v="4"),
    # VAT Calculator 2.0 (rewritten 2026-10-03 from the 2013 jQuery page): lib.js = exact-rational maths + the country rate table (node-testable:
    # tool_apps_src/vatcalculator-tests.js), app.js = UI. Keeps ads (not an ad-free page); old /vatcalculator/s/<id> links still resolve via /api/share?calc=vat.
    "vatcalculator": dict(meta_desc="Free VAT calculator for 60+ countries: add or remove VAT, find the VAT amount or rate, and total itemised invoices with up-to-date rates.", share_img="vatcalculator/img/logo-big.png",
                  title="VAT Calculator", page_title="VAT Calculator",
                          tag="Add or remove VAT, GST and sales tax.", accent="#7a6200", dark="#574600", tint="#f6f0d6",
                          desc="Free VAT calculator for 60+ countries: add VAT to a net price, remove it from a gross price, or find the VAT amount or rate. Itemised invoices grouped by rate, UK, EU, Canada, US, India and more, with up-to-date rates, exact rounding and shareable links.",
                          js_v="3"),
    # Speed Reader 2.0 (rewritten 2026-10-03 from the 2016 jQuery/Bootstrap page; keeps its red accent + Grok logos): lib.js = pure logic (tokenising, focus letter, chunking,
    # pacing, speech chunking, voice choice; node-testable: tool_apps_src/speedreader-tests.js), app.js = RSVP + Web Speech UI. Keeps ads (like the old page).
    "speedreader": dict(meta_desc="Free speed reader and read-aloud tool: flash text one word at a time at 60 to 1500 words per minute, or listen with each word highlighted.", share_img="speedreader/img/logo-big.png",
                  title="Speed Reader and Read Aloud", page_title="Speed Reader",
                        tag="Read faster, or have any text read aloud.", accent="#e52503", dark="#bf190d", tint="#fdeceb",
                        desc="Free online speed reader and read-aloud tool: flash text one word at a time with a red focus letter at 60 to 1500 words per minute, or listen with the spoken word highlighted. Paste text or drop a file; nothing leaves your browser.",
                        js_v="7", pre_js=["/main_js/voice-picker.js?v=1"]),
    # Copy Text: a clipboard shelf (notes on boards, click to copy, localStorage only). Normal-width tool with the "More like this" sidebar.
    # MES CRM (2026-12-07): contacts, companies, deals pipeline board (drag), activity log + follow-ups, CSV (Google / Outlook) + vCard import / export.
    # localStorage "mes-crm:v1"; cloud file (MESCloud, MES Apps/CRM), Hive backup (MESHiveStore app "mes-crm", passphrase lock = quantum-safe), JSON backup. lib.js = MESCRM (tests: node tool_apps_src/crm-tests.js).
    "crm": dict(title="MES CRM", page_title="Free CRM: Contacts, Deals Pipeline and Follow-ups",
                tag="Contacts, deals and follow-ups, private in your browser.", accent="#2f5fd0", dark="#2449a8", tint="#e3ebfc",
                desc="Free private CRM in your browser: contacts, companies, a drag-and-drop sales pipeline, call and email notes, follow-up reminders, Google / Outlook CSV and vCard import and export. Sync through your own Dropbox, OneDrive, Google Drive or a folder, or back up encrypted to Hive. No sign-up.",
                meta_desc="Free private CRM: contacts, companies, drag-and-drop deals pipeline, follow-up reminders, CSV and vCard import. Sync to your own cloud or encrypted Hive.",
                js_v="1", pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=3", "/main_js/panel-view.js", "/main_js/select-search.js?v=2"]),
    "copy-text": dict(title="MES Copy Text", page_title="Copy Text",
                      tag="Save text once, copy it anytime, synced to your own cloud.", accent="#a16207", dark="#7a4a05", tint="#fbf1d9",
                      desc="Free online copy and paste notepad: save the texts you paste again and again (replies, signatures, addresses, links, hashtags, prompts) on boards and copy any of them with one click. Private, kept in your browser, with file backups and optional encrypted backups to your Hive account.",
                      meta_desc="Free copy and paste notepad: save texts you reuse on boards, copy any with one click. Private, in your browser, with encrypted Hive backups.",
                      js_v="24", js_parts=["sync.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/text-size.js?v=2", "/main_js/panel-view.js"]),
    # Typing Test: WPM / accuracy / consistency test (time, words, passage, own text; 5 difficulty levels; weak-key practice; challenge links). lib.js = word lists, seeded text,
    # typing state machine + results maths (node-testable: tool_apps_src/typing-test-tests.js), app.js = UI. Medium-wide page, no sidebar. localStorage "mes-typingtest:v1".
    "typing-test": dict(title="MES Typing Test", page_title="Typing Test",
                        tag="How fast and accurate is your typing?", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                        desc="Free typing speed test: measure your words per minute (WPM), accuracy and consistency. Timed, word-count, passage and your-own-text tests, five difficulty levels, a keyboard map of your weak keys, personal bests and challenge links. No sign-up.",
                        js_v="33", pre_js=["/main_js/ad-quiet.js?v=1", "/main_js/panel-view.js", "/main_js/text-size.js?v=2"],
                        nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-transcribe'>Transcribe</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-voice'>Voice</a></li>",
                        menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-transcribe\">Transcription Typing Test</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-voice\">Voice Typing Test</a></li>"),
    # Transcription Typing Test (mes.fm/typing-test-transcribe): the text is spoken (Web Speech API) and you type what you hear; scored against the spoken text. A sub-page of the Typing Test
    # brand (same logo / header; brand option). lib.js = passages, chunking, pacing, alignment + scoring (node-testable: tool_apps_src/typing-transcribe-tests.js) on top of typing-test's lib (lib_from);
    # the voice list uses the shared searchable picker main_js/voice-picker.js. Ranked boards "tr-<pace>-<length>" live in api/typing-leaderboard.js.
    "typing-test-transcribe": dict(title="MES Transcription Typing Test", page_title="Transcription Typing Test",
                        tag="Type what you hear: transcription practice.", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                        desc="Free transcription typing test: listen to text read aloud and type what you hear. Scores your words per minute and accuracy against the spoken text, with adjustable pace and voice and leaderboards.",
                        js_v="6", lib_from=["typing-test"], pre_js=["/main_js/voice-picker.js?v=1", "/main_js/ad-quiet.js?v=1", "/main_js/panel-view.js"], tab=1,
                        brand=dict(slug="typing-test", title="MES Typing Test", tag="Type what you hear: transcription practice."),
                        nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-transcribe'>Transcribe</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-voice'>Voice</a></li>",
                        menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-transcribe\">Transcription Typing Test</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-voice\">Voice Typing Test</a></li>"),
    # Voice Typing Test (new 2026-10-06, mes.fm/typing-test-voice; aliases /voice-typing-test /dictation-test /speech-to-text-test /voice-test): you read a passage aloud, the browser's SpeechRecognition types it, scored against
    # the passage with the transcription test's lib (lib_from). Same Typing Test brand ("Voice" tab). Boards "tv-<short|medium|long>" (+ "tv-all") live in api/typing-leaderboard.js; posted with d="v".
    "typing-test-voice": dict(title="MES Voice Typing Test", page_title="Voice Typing Speed Test",
                        tag="How fast can you talk to type?", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                        desc="Free voice typing speed test: read a passage out loud and your browser's speech recognition types it. Scores your voice-to-text words per minute and accuracy, with a leaderboard kept apart from the keyboard tests.",
                        js_v="3", lib_from=["typing-test", "typing-test-transcribe"], pre_js=["/main_js/ad-quiet.js?v=1", "/main_js/panel-view.js"], tab=2,
                        brand=dict(slug="typing-test", title="MES Typing Test", tag="How fast can you talk to type?"),
                        nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-transcribe'>Transcribe</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test-voice'>Voice</a></li>",
                        menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-transcribe\">Transcription Typing Test</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test-voice\">Voice Typing Test</a></li>"),
    # Solar System Today: where the Sun, planets, Moon and Halley's Comet are on any date. lib.js = Astronomy Engine wrapper (node-testable), view.js = canvas renderer
    # (shared with the mes.fm/moon widget through the extra_js bundle), app.js = UI. Astronomy Engine itself is the copy that /moon already ships (pre_js).
    "solar-system-today": dict(no_sidebar=True, title="MES Solar System Today", page_title="Solar System Today",
                               tag="Where Earth, the Moon and planets are today.", accent="#3730a3", dark="#292477", tint="#e6e5f8",
                               desc="See where Earth, the Moon, the Sun and the planets are in the solar system today, or on any date: an interactive 3D-style map you can rotate and play forward or backward in time, with distances, light travel times, retrograde planets, eclipses and oppositions.",
                               js_v="7", pre_js=["/moon/js/astronomy.browser.min.js"], js_parts=["view.js"],
                               extra_js={"orrery-embed.js": ["lib.js", "view.js", "embed.js"]}),
    # Solstice & Seasons (2026-12-12, /edits 13a21ab01a1e): 3D Sun + Earth with the tilt fixed in space (three.js 0.170.0 via import map, Earth texture from the
    # Space Shuttle simulator's map.js = SXMap), exact solstices / equinoxes / perihelion from Astronomy Engine, "stand here" day length, sun path, tilt what-if.
    # lib.js = MESSeason (node-tested: tool_apps_src/solstice-tests.js). Tools sidebar, Wide by default, Fill window via panel-view.js.
    "solstice": dict(title="MES Solstice & Seasons", page_title="Solstice and Seasons: Earth's Tilt in 3D",
                     tag="Why seasons happen, and when the solstices are.", accent="#c2570c", dark="#9a3412", tint="#ffedd5",
                     desc="See why we have seasons in 3D: the Earth goes round the Sun with its axis tilted 23.44 degrees. Exact solstice and equinox times for this year in your time zone, day length, sunrise and the sun's path at your place, sunshine per square metre, and what would happen with no tilt or a 90 degree tilt.",
                     meta_desc="Earth's tilt and the seasons in 3D: exact solstice and equinox times in your time zone, day length and the sun's path at your place, and a what-if tilt slider.",
                     js_v="5", extra_js={"season-embed.js": ["lib.js", "orbit-layout.js", "embed.js"]}, pre_js=["/moon/js/astronomy.browser.min.js", "/main_js/select-search.js?v=2"], js_parts=["../space-shuttle-simulator/map.js"]),
    # Fluid Simulator: incompressible Navier-Stokes in 2D (stable-fluids solver with MacCormack advection, node-tested: tool_apps_src/fluid-simulator-tests.js).
    # lib.js = solver + scenarios, app.js = UI + canvas. Wide page (like the graphing calculators), not in add_sidebar.py.
    "fluid-simulator": dict(title="MES Fluid Simulator", page_title="Fluid Simulator: Newtonian and Non-Newtonian Fluids in 2D",
                            tag="Stir, heat and block a live fluid.", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                            desc="A free 2D fluid simulator that solves the Navier-Stokes equations live in your browser: Karman vortex streets behind a cylinder, lid-driven cavity, rising hot plumes, Kelvin-Helmholtz rolls and merging vortices. Change the Reynolds number, stir with your finger, draw walls. Choose Newtonian or non-Newtonian fluids: water, honey, paint, ketchup, toothpaste or oobleck.",
                            meta_desc="Free 2D fluid simulator: stir Newtonian and non-Newtonian fluids such as water, honey, ketchup and oobleck, and watch vortices, wakes and plumes live.",
                            js_v="6", js_parts=["rheo.js", "rheo-ui.js"], css_extra=["fluid-simulator/rheo.css"]),
    # Light in a Medium: 2D wave simulator with a painted refractive index (c = 1/n), mirror walls, point / beam sources and a Snell's-law ray overlay (lib.js node-tested:
    # tool_apps_src/light-in-a-medium-tests.js). Normal-width page in the tools sidebar collection, Wide by default (inline snippet), own fullscreen button.
    "light-in-a-medium": dict(title="MES Light in a Medium Simulator", page_title="Light in a Medium: Refraction and Slow Light Simulator",
                              tag="Paint glass. Watch light bend.", accent="#be185d", dark="#9d174d", tint="#fce7f3",
                              desc="A free simulator of light moving through a medium: paint glass, water or any refractive index and watch a live wave slow down, bend (Snell's law), focus in a lens, reflect inside a fibre or curve through a mirage. Compare the wave with rays, draw mirror walls for a double slit, or try a gravity-lens analogue.",
                              js_v="2"),
    # Light & Metamaterials Lab (2026-11-01, mes.fm/negative-index): negative refraction (Snell with signed n, Veselago flat lens), the perfect-lens transfer function,
    # a 2D TMz FDTD with Drude eps AND mu (ADE currents), Fraunhofer diffraction (slit / double slit / grating / white light) and ten "what light can do" demos
    # (lib.js = MESMeta, node-tested: tool_apps_src/negative-index-tests.js). Normal-width page in the tools sidebar collection, Wide by default, stage-ctl prefix ni.
    # Hologram Simulator (2026-11-02, mes.fm/hologram): recording (|R + ΣO|² live on a zoomable plate patch, draggable points, partial coherence), numerical playback
    # (angular spectrum via FFT: virtual / real / zero order, spectrum filter, camera opening for parallax), coherence, types (transmission, Gabor, Denisyuk with Kogelnik's
    # Bragg curve, rainbow, embossed, Pepper's ghost), Gerchberg-Saxton CGH (lib.js = MESHolo, node-tested: tool_apps_src/hologram-tests.js). Tools sidebar, Wide by default, stage-ctl prefix hg.
    # MES Maps (2026-11-07, mes.fm/maps): 28 projections drawn by d3 7.9.0 + d3-geo-projection 4.0.0 (loaded on start) with animated morphs between them,
    # Tissot circles and an area-distortion overlay, a spinning globe with day / night that unrolls into any projection, countries & capitals explorer
    # (Natural Earth data built by build_maps_data.py into mes.fm/maps/data/), states / provinces of 9 countries, a True size drag tool, great-circle vs
    # rhumb-line distances and a quiz. lib.js = MESMaps (node-tested: tool_apps_src/maps-tests.js). Tools sidebar, Wide by default.
    "maps": dict(title="MES Maps", page_title="World Map Projections, Globe, Countries and Capitals: Interactive Maps",
                 tag="Every way to flatten the Earth.", accent="#1c7ed6", dark="#1864ab", tint="#d0ebff",
                 desc="Free interactive world maps: morph between 28 map projections (Mercator, Equal Earth, Robinson, Winkel tripel, the azimuthal 'flat earth' map...) and see what each one stretches with Tissot circles, spin a globe with day and night, explore every country with its capital, population and states or provinces, drag countries to compare their true size, measure great-circle routes, play a geography quiz, and fly over or walk through any place on Earth as a 3D city.",
                 js_parts=["buildings.js", "stories.js", "story.js", "city-lib.js", "city.js"], js_v="34", pre_js=["/main_js/select-search.js?v=2"]),
    "hologram": dict(title="MES Hologram Simulator", page_title="Hologram Simulator: How Holograms Are Recorded and Played Back",
                     tag="Record light. Play it back in 3D.", accent="#0d9488", dark="#0f766e", tint="#ccfbf1",
                     desc="A free hologram simulator: record the interference fringes of a reference beam and object points live, play the hologram back with real wave optics to see the virtual image, the twin and parallax, explore coherence, compare transmission, reflection, rainbow and embossed holograms and Pepper's ghost, and compute a phase hologram of your own drawing.",
                     js_v="1"),
    # Optical Illusions (2026-12-21, /edits 7cc15109a884): 49 illusions drawn on canvas, each with a "Prove it" slider, knobs, colour picker + ruler, why / who / make it yourself,
    # guided walk, quiz, PNG / video, share links. lib.js = MESIllusion (maths, node tests tool_apps_src/optical-illusions-tests.js), data.js = words, draw.js = pictures.
    "optical-illusions": dict(title="MES Optical Illusions", page_title="Optical Illusions: 49 Interactive Illusions You Can Take Apart",
                     tag="See it. Doubt it. Prove it.", accent="#4c51bf", dark="#3c3f99", tint="#e9eafb",
                     desc="49 interactive optical illusions drawn live in your browser: a bird that vanishes when you pause it, the checker shadow, turning wheels, impossible objects and more. Prove each one with a slider, a colour picker and a ruler, read why your brain does it and who found it, make your own, and take the quiz.",
                     meta_desc="49 interactive optical illusions: see each one, prove it with a slider, colour picker and ruler, learn why your brain is fooled, then take the quiz.",
                     js_v="1", js_parts=["data.js", "draw.js"], vars={"SEO": "@seo.html"}, faq_ld=True),
    # Quantum Computer Simulator (2026-11-13): state-vector circuit simulator, up to 10 qubits, drag-and-drop gates, Bloch sphere, shots, presets, QASM
    "quantum-computing": dict(title="MES Quantum Computer Simulator", page_title="Quantum Computer Simulator: Build Quantum Circuits Online",
                              tag="Build circuits. Watch the qubits.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe",
                              desc="A free quantum computer simulator in your browser: drag gates (H, X, Y, Z, S, T, Rx, Ry, Rz, CNOT, CZ, swap, Toffoli, measure) onto up to 10 qubits, watch the state vector and the Bloch sphere step by step, run measurement shots, load Bell, GHZ, teleportation, Deutsch-Jozsa, Grover, QFT and Shor examples, and import or export OpenQASM.",
                              js_v="1"),
    "negative-index": dict(title="MES Light & Metamaterials Lab", page_title="Negative Refraction, Metamaterials and Diffraction: What Light Can Do",
                           tag="Bend light the wrong way.", accent="#4f46e5", dark="#4338ca", tint="#e0e7ff",
                           desc="A free light and metamaterials lab: see negative refraction and the Veselago flat lens with rays, the perfect lens and its loss limit, a live Maxwell simulation of a material with negative permittivity and permeability, a diffraction calculator for slits and gratings, and ten live demos of reflection, refraction, dispersion, interference, polarization, slow light and cloaking.",
                           js_v="1"),
    # Black Hole Simulator: Schwarzschild light rays (shadow, photon sphere, optical analogue), orbits (precession, ISCO, plunge, clocks), a ray-traced picture (lensed stars + thin disk) and SI numbers
    # (lib.js node-tested: tool_apps_src/black-hole-simulator-tests.js). Four tabs. Normal-width page in the tools sidebar collection, Wide by default, own fullscreen button for the picture.
    "black-hole-simulator": dict(title="MES Black Hole Simulator", page_title="Black Hole Simulator: Light Bending, Orbits and Shadow",
                                 tag="Bend light. Orbit the dark.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe",
                                 desc="A free black hole simulator: watch light bend around a Schwarzschild black hole and find the shadow and photon sphere, follow orbits that precess, plunge or sit at the innermost stable orbit, see a ray-traced picture of a disk and lensed stars, and compute the size, tides and temperature of any black hole. Includes the optical analogue: a glass-like medium that bends light the same way.",
                                 js_v="5"),
    # Electromagnetic Fields Simulator: electric charges (field lines, equipotentials, Gauss's law, test charges), currents (Ampere, forces), a charged particle in E and B (Boris pusher, relativistic option),
    # Maxwell waves (2D FDTD Yee solver with glass / metal / absorber, slits, cavity, probe) and a 3D plane wave. (lib.js node-tested: tool_apps_src/electromagnetic-fields-simulator-tests.js.) Normal-width page in the tools sidebar collection.
    "electromagnetic-fields-simulator": dict(title="MES Electromagnetic Fields Simulator", page_title="Electromagnetic Fields Simulator: Electric, Magnetic and Light Waves",
                                             tag="See the fields. Watch the waves.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                                             desc="A free electromagnetism simulator: place charges and see field lines, equipotentials and Gauss's law, add current-carrying wires and check Ampere's law, turn bar magnets and see their flux lines and magnetic isopotentials, steer a charged particle through electric and magnetic fields, watch Maxwell's equations make waves reflect, refract and diffract, and explore a 3D electromagnetic plane wave.",
                                             js_v="14", vars={"MAGNETS": "@panel-magnets.html"}),
    # Magnetic Isopotentials (2026-10-25): the Magnets tab of the EM Fields Simulator as its own page (own URL, text, FAQ, logos). Shares that app's source folder (src) and served script (js_path);
    # content-magnets.html carries only the magnets panel (the same panel-magnets.html, via vars) + its own text; data-only="mg" tells app.js to run just that panel.
    "magnetic-isopotentials": dict(title="MES Magnetic Isopotentials", page_title="Magnetic Isopotentials and Flux Lines of Bar Magnets",
                                   tag="Flux lines and isopotentials, live.", accent="#b91c1c", dark="#991b1b", tint="#fee2e2",
                                   desc="Free magnet simulator: drag and turn bar magnets and see their magnetic flux lines and isopotential lines (equal magnetic scalar potential) at once, with compasses, field strength colours, horseshoe and Halbach examples.",
                                   src="electromagnetic-fields-simulator", content="content-magnets.html", js_path="electromagnetic-fields-simulator/js/electromagnetic-fields-simulator.js",
                                   js_v="14", vars={"MAGNETS": "@panel-magnets.html"}),
    # Heart Simulator (2026-10-31): time-varying elastance LV/LA + Bernoulli valves + Windkessel (Wiggers diagram, PV loop, presets), lead II rhythm trainer with calipers / quiz / QTc,
    # hemodynamics calculator (lib.js = MESHeart, node-tested: tool_apps_src/heart-simulator-tests.js). Normal-width page in the tools sidebar collection, Wide by default, stage-ctl prefix hs.
    "heart-simulator": dict(title="MES Heart Simulator", page_title="Heart Simulator: Cardiac Cycle, Wiggers Diagram, PV Loop and ECG Rhythms",
                            tag="Every valve, every wave, every beat.", accent="#be123c", dark="#9f1239", tint="#ffe4e6",
                            desc="A free heart and circulation simulator for students and health professionals: an animated heart synced to a Wiggers diagram, pressure-volume loops with preload, afterload and contractility sliders and disease presets, an ECG rhythm trainer with calipers, QTc and a quiz, and a hemodynamics calculator.",
                            js_v="2"),
    # How Your Hand Works (2026-11-30): finger cut lengthwise (bones, FDP / FDS / extensor / small muscles, A1-A5 + C1-C3 pulleys, nerve + artery), tendons pulled by sliders or by dragging
    # their forearm handles, joint angles from an energy balance, bowstringing when pulleys are cut, tendon / pulley cuts and conditions (trigger finger, mallet, boutonniere, claw), a
    # pull-vs-bend chart; a 3D whole hand with poses and an optional MediaPipe webcam mode; wrist tenodesis; grip / pinch statics + fingertip pressure map. lib.js = MESHand
    # (node: tool_apps_src/hand-anatomy-tests.js). Normal-width page in the tools sidebar collection, Wide by default, stage-ctl prefix ha.
    "hand-anatomy": dict(title="MES How Your Hand Works", page_title="How Your Hand Works: Finger Tendons, Pulleys and Joints Simulator",
                         tag="No muscle in your finger. Just strings.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                         desc="A free interactive hand anatomy simulator: a finger cut lengthwise with its bones, joints, bending and straightening tendons and pulleys; pull the tendons and watch the joints bend, cut a pulley to see bowstringing, cut a tendon to see which joint stops working, try trigger finger, mallet finger and claw hand, turn a 3D hand (or copy your own with the webcam), see the wrist tenodesis trick and the tendon forces behind a grip or pinch.",
                         js_v="3"),
    # Hutchison Effect Simulator (2026-10-26): top-down lab floor of John Hutchison's apparatus (Tesla coils, Van de Graaff, RF, spark gaps, tanks, inductors, field shaper ...), field superposition
    # heat maps (drive / |E| / |B| / overlap / standing waves / glitch risk / animated), samples with best-estimate effect rates (levitation, jelly metal, fracturing ...), target camera, schematic + equipment views.
    # (lib.js = MESHut, node-tested: tool_apps_src/hutchison-effect-simulator-tests.js.) Normal-width page in the tools sidebar collection, Wide by default.
    "hutchison-effect-simulator": dict(title="MES Hutchison Effect Simulator", page_title="Hutchison Effect Simulator: Tesla Coils, Fields and Levitation",
                                       tag="Cross the fields. Watch the samples.", accent="#b45309", dark="#92400e", tint="#fef3c7",
                                       desc="A free Hutchison Effect simulator: lay out John Hutchison's apparatus (Tesla coils, Van de Graaff, RF transmitters, spark gaps, tank circuits, inductors, field shaper), see where their fields cross, and watch samples levitate, bend like jelly, fracture, glow, smoke and bubble. Includes George Hathaway's LADS Phase I lab, a schematic view and an equipment guide for planning a replication.",
                                       js_v="5"),
    # Spin & Angular Momentum Simulator (2026-11-01): neutron interferometer (the 720 degree spinor turn, Rauch / Werner 1975: live Poisson counts, Larmor dial, field scan + period fit),
    # Einstein-de Haas (rod on a torsion fibre, AC resonance, g' readout, angular-momentum bookkeeping) and Barnett (magnetization by rotation). lib.js = MESSpin (node: tool_apps_src/spin-simulator-tests.js).
    # Normal-width page in the tools sidebar collection, Wide by default; boxes .sn-wrap get the stage-ctl View bar.
    "spin-simulator": dict(title="MES Spin & Angular Momentum Simulator", page_title="Spin Simulator: Neutron 720° Rotation, Einstein-de Haas and Barnett Effects",
                           tag="Turn it twice. Spin is real.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe",
                           desc="A free spin simulator: a neutron interferometer where the spin must turn 720 degrees, not 360, to come back (Rauch and Werner, 1975), with live counts and a field scan; the Einstein-de Haas effect, where flipping a hanging iron rod's magnetization makes it turn; and the Barnett effect, where spinning iron magnetizes it.",
                           js_v="1"),
    # Gyroscope & Spinning Top (reworked 2026-12-06, one step at a time for MES's review): step 1 = precession of a top on glass, derived from
    # dL/dt = torque with claim labels (textbook / derived here / model choice / estimate) + a Newton-Euler simulator (lib.js = MESGyro,
    # node: tool_apps_src/gyroscope-simulator-tests.js). Old version: git history before 2026-12-06. 2026-12-13: simplified to precession only (no nutation /
    # slowing), numbered equations with step-by-step proofs (details + pop-up), surface chips (ice ... glass, dimple), centre-of-mass path.
    # MES Multibody Dynamics Simulator (2026-12-14, /edits eb7082020d18): planar rigid bodies + pins / welds / sliders / rods / gears / belts / chains / motion drivers,
    # springs, DC motors, servos, penalty contact; Lagrange-multiplier solver with RK4 + projection (lib.js = MESMultibody, node-tested: tool_apps_src/multibody-simulator-tests.js).
    "multibody-simulator": dict(title="MES Multibody Dynamics Simulator", page_title="Multibody Dynamics Simulator: Linkages, Gears, Engines and Suspension",
                                tag="Build a machine. See every joint force.", accent="#1f6fb2", dark="#175a92", tint="#dbeafe",
                                desc="A free multibody dynamics simulator: rigid parts joined by pins, sliders, welds, gears, belts and chains, with springs, dampers, motors and contact. Run a slider-crank engine, a four-bar linkage, a gear train, a planetary gear, a car suspension, a robot arm or Newton's cradle, or build your own, and plot joint forces, torques and energy.",
                                js_v="1", pre_js=["/main_js/select-search.js?v=2"]),
    "gyroscope-simulator": dict(title="MES Gyroscope & Spinning Top", page_title="Spinning Top Precession Step by Step: Every Equation Proved and Simulated",
                                tag="Why doesn't it fall? Every step worked out.", accent="#0e7490", dark="#155e75", tint="#cffafe",
                                desc="How fast a spinning top precesses and where its centre of mass goes, worked out step by step: every equation proved with free body diagrams, on ice, Teflon, wood or glass, with a simulator that shows which laws it uses and checks each formula.",
                                js_v="35", pre_js=["/main_js/panel-view.js", "/main_js/num-step.js"]),
    # Maxwell's Vortices (2026-11-03): a charge going round is a magnet (3D Biot-Savart: wire, bending, loop, Bohr electron, proton / neutron models, dipole far field),
    # Maxwell's 1861 spinning cells + idle wheels on a square lattice (current, loop, induction, elastic waves), two dipole magnets with Maxwell-stress check
    # (lib.js = MESVortex, node-tested: tool_apps_src/maxwell-vortices-tests.js). Inspired by Chantal Roth's Mechanical Universe demos (credited on the page).
    "maxwell-vortices": dict(title="MES Maxwell's Vortices", page_title="Maxwell's Spinning Cells and Idle Wheels: A Mechanical Model of Magnetism",
                             tag="Spin is the field. Rolling wheels are the current.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                             desc="A free interactive model of magnetism: see a current-carrying wire bend into a loop and become a magnet, a single orbiting charge and the Bohr electron make a magnetic moment, Maxwell's 1861 spinning vortex cells and idle wheels carry currents, induction and waves, and two bar magnets attract or repel with force, torque and Maxwell's stresses.",
                             js_v="1"),
    # Quaternion Lab (2026-11-03): i, j, k half-turns on a 3D hand, a robot arm comparing SLERP with Euler-angle blending, a rotation calculator
    # (axis-angle / quaternion / matrix / six Euler orders, products, q v q*), and the 720° spinor with a belt-trick ribbon (lib.js = MESQuat, node-tested: tool_apps_src/quaternions-tests.js).
    "quaternions": dict(title="MES Quaternion Lab", page_title="Quaternion Lab: i, j, k Half-Turns, Rotations, SLERP and Spinors",
                        tag="Half-turns, SLERP and the 720° turn.", accent="#0f766e", dark="#115e59", tint="#ccfbf1",
                        desc="A free interactive quaternion lab: multiply i, j and k and watch each one turn a 3D hand half a turn, see why i² = −1 after a full 360° turn, compare SLERP with Euler-angle blending on a robot arm (gimbal lock included), convert between axis-angle, quaternions, rotation matrices and Euler angles, and see the 720° spinor turn.",
                        js_v="2"),
    # Spin Wave Field (2026-11-03): double slit drawn with a crowd of people turning with the wave's phase (Huygens sum), a spin-1/2 phase field (arrow = phi, sign = cos(phi/2), 360 vs 720 degree flipper)
    # and a 3D height field of a driven medium with tracers. Inspired by Chantal Roth's Mechanical Universe demos. lib.js = MESSpinWave (node: tool_apps_src/spin-wave-field-tests.js). Boxes .sw-wrap get the stage-ctl View bar.
    "spin-wave-field": dict(title="MES Spin Wave Field", page_title="Spin Wave Field: Double Slit with a Wave of People and Spin-½ Phase",
                            tag="Every person turns with the wave.", accent="#1d4ed8", dark="#1e40af", tint="#dbeafe",
                            desc="A free double-slit simulator where a crowd of people turns with the phase of the wave, so you can watch interference fringes form (d sin θ = mλ); a spin-½ phase field where a 360° turn in one slit flips the sign and shifts the fringes by half, and 720° brings them back; and a 3D wave field with tracer particles.",
                            js_v="1"),
    # Spin-1/2 Lab (2026-11-03): the belt / plate trick with ribbons and an untangling move at 720 deg, five pictures of "back after 720 deg", the spin-1/2 torus,
    # a twisted elastic sheet (lib.js = MESHalf, node-tested: tool_apps_src/spin-half-tests.js). Inspired by Chantal Roth's Mechanical Universe; boxes .sh-wrap get the View bar.
    "quantum": _qm("quantum", "tunnel,box,slit,uncert,ent,sg,atom,calc", "MES Quantum Lab", "Quantum Mechanics Simulator: Tunnelling, Double Slit, Entanglement, Hydrogen Atom",
                   QM_BRAND["tag"], "A free quantum mechanics lab in your browser: watch a wave packet tunnel through a barrier, see the energy levels of wells, fire electrons one at a time through a double slit (with pilot-wave paths), run a Bell test on entangled pairs, send atoms through Stern-Gerlach magnets, explore hydrogen orbitals, and use quantum calculators. Real equations, solved live.", 0,
                   "Free quantum mechanics simulator: tunnelling, energy levels, the double slit, a Bell test on entangled pairs, Stern-Gerlach, hydrogen orbitals and calculators."),
    "quantum-tunneling": _qm("quantum-tunneling", "tunnel,box,calc", "Quantum Tunneling Simulator", "Quantum Tunneling Simulator: Wave Packet Through a Barrier",
                   "Watch a wave go through a wall it cannot climb.", "A free quantum tunnelling simulator: a wave packet solving the time-dependent Schrödinger equation hits a barrier, step, well or double barrier, and part of it gets through. Live transmission and reflection, the exact transmission curve, energy levels of wells, alpha decay and the tunnelling calculator.", 1,
                   "Free quantum tunneling simulator: a wave packet hits a barrier and part of it gets through. Transmission, reflection, wells, energy levels and a calculator."),
    "quantum-double-slit": _qm("quantum-double-slit", "slit,uncert", "Double Slit Experiment Simulator", "Double Slit Experiment Simulator: Electrons One at a Time, Which-Path and Pilot Waves",
                   "One particle at a time, and the stripes still build up.", "A free double-slit experiment simulator: send electrons, neutrons, buckyballs or photons through two slits one at a time and watch the interference pattern build up dot by dot; turn on a which-path detector and the stripes go away; see Bohmian pilot-wave paths; and explore the uncertainty principle with wave packets.", 2,
                   "Free double slit experiment simulator: particles arrive one at a time and build stripes; which-path detector, pilot-wave paths and the uncertainty principle."),
    "quantum-entanglement": _qm("quantum-entanglement", "ent,sg", "Quantum Entanglement Simulator", "Quantum Entanglement and Bell Test Simulator: Spooky Action at a Distance",
                   "Spooky action at a distance, measured.", "A free quantum entanglement simulator: make entangled pairs, set Alice's and Bob's detectors, and run a Bell (CHSH) test against a local hidden-variable model. See the correlations break the classical limit of 2, why no message can travel faster than light, and Stern-Gerlach magnets in a row.", 3,
                   "Free quantum entanglement simulator: run a Bell (CHSH) test on entangled pairs against hidden variables, see why no signal goes faster than light, and Stern-Gerlach."),
    "hydrogen-atom": _qm("hydrogen-atom", "atom,calc", "Hydrogen Atom Orbitals", "Hydrogen Atom Simulator: Orbitals, Energy Levels and Spectral Lines",
                   "Orbitals, energy levels and the colours of hydrogen.", "A free hydrogen atom simulator: draw the 1s, 2p, 3d, 4f and any other orbital as a cloud or a 3D surface, see the radial probability, energy levels, electron jumps and the Lyman, Balmer and Paschen lines with their real colours.", 4,
                   "Free hydrogen atom simulator: orbitals as clouds or 3D shapes, radial probability, energy levels, electron jumps and the Balmer lines in colour."),
    "quantum-calculator": _qm("quantum-calculator", "calc", "Quantum Calculators", "Quantum Physics Calculator: de Broglie Wavelength, Photon Energy, Tunneling, Uncertainty",
                   "de Broglie, photons, tunnelling and uncertainty.", "Free quantum physics calculators: de Broglie wavelength, photon energy from wavelength or frequency, the Heisenberg uncertainty principle, tunnelling probability through a barrier, particle in a box energy levels, the Bohr model and hydrogen spectral lines. Every formula shown.", 5,
                   "Free quantum physics calculators: de Broglie wavelength, photon energy, uncertainty principle, tunneling probability, particle in a box and the Bohr model."),
    "spin-half": dict(title="MES Spin-½ Lab", page_title="Spin-½ Lab: The Belt Trick, 720° and the Dirac String",
                      tag="One turn tangles. Two turns untangle.", accent="#a21caf", dark="#86198f", tint="#fae8ff",
                      desc="A free interactive spin-1/2 lab: Dirac's belt trick in 3D, where a ball tied to a wall by ribbons is tangled after 360 degrees but can be untangled after 720; five pictures of why a spinor needs two turns; a torus coloured by phase; and an elastic sheet that lies flat again only after 720 degrees. With quaternions, live readouts and the maths.",
                      js_v="1"),
    # Neuron Simulator (2026-10-31): Hodgkin-Huxley action potential (RK4, current / voltage clamp, TTX / TEA / lidocaine / K+ / temperature), HH cable with myelin damage (MS slowing, block, Uhthoff),
    # synaptic summation neuron + neuromuscular junction (train-of-four, myasthenia, blockers, Lambert-Eaton), Nernst / GHK calculator (lib.js = MESNeuro, node-tested: tool_apps_src/neuron-simulator-tests.js).
    # Normal-width page in the tools sidebar collection, Wide by default; boxes .nr-wrap get the stage-ctl View bar.
    # German New Medicine explorer (2026-11-01): Hamer's two-phase chart with a draggable marker (classic / hanging healing / recurrence / unresolved), "describe your symptoms"
    # keyword matcher (no AI), organs by germ layer with body + brain-relay diagrams, the Five Biological Laws with diagrams, glossary popovers (lib.js = MESGNM, node-tested: tool_apps_src/gnm-tests.js).
    # 2026-11-13: "Read a report or article": PDF / .docx / text / photo / link -> G.reviewReport (report words, tissue-aware, dates -> timeline); article links via api/page-text.js.
    "gnm": dict(title="MES German New Medicine Explorer", page_title="German New Medicine (GNM): Interactive Chart of the 5 Biological Laws",
                tag="Two phases. Three levels. Five laws.", accent="#4d7c0f", dark="#3f6212", tint="#ecfccb",
                desc="An interactive, visual guide to German New Medicine (GNM) by Dr. Ryke Geerd Hamer: drag a marker along the two-phase chart (DHS, conflict-active phase, conflictolysis, PCL-A, epileptoid crisis, PCL-B), see what GNM expects for psyche, brain relay and organ by germ layer, describe your symptoms in plain words, read a medical report or article (PDF, Word, link) the GNM way, and explore the Five Biological Laws and a glossary.",
                js_v="32", pre_js=["/main_js/link-open.js?v=2"]),
    "neuron-simulator": dict(title="MES Neuron Simulator", page_title="Neuron Simulator: Action Potential, Nerve Conduction and Synapses",
                             tag="Spike, conduct, connect.", accent="#0e7490", dark="#155e75", tint="#cffafe",
                             desc="A free neuron simulator: the Hodgkin-Huxley action potential with sodium and potassium gates, threshold and refractory periods, TTX, TEA, lidocaine, hyperkalaemia and temperature; saltatory conduction along myelinated and unmyelinated axons with multiple sclerosis demyelination and block; EPSP and IPSP summation; the neuromuscular junction with myasthenia gravis and train-of-four; and a Nernst and Goldman equation calculator.",
                             js_v="1"),
    # Double Pendulum: live chaotic pendulum (RK4, copies for the butterfly effect, angle and divergence graphs, Lyapunov estimate) + a flip-time chaos map of every starting pair of angles
    # (lib.js node-tested: tool_apps_src/double-pendulum-tests.js). Normal-width page in the tools sidebar collection, Wide by default.
    # Crash Physics Simulator (2026-11-05): "Hit a target" (Poncelet penetration / plug / bending / denting / eroding + hypervelocity crater, ballistic limit, thickness to stop)
    # and "Crash & drop test" (springs in series with restitution hysteresis, two vehicles by reduced mass, belted / airbag / unbelted occupant, HIC15 + chest 3 ms clip).
    # lib.js = MESCrash, node tests: tool_apps_src/crash-physics-tests.js. Stage prefix "cr" in stage-ctl.js.
    "crash-physics": dict(title="MES Crash Physics", page_title="Crash Physics Simulator: Impacts, Penetration and Car Crashes",
                            tag="What happens when it hits?", accent="#b4321f", dark="#8f2416", tint="#fbe7e2",
                            desc="Free impact and crash physics simulator: pick what flies (material, shape, size, speed, angle) and what it hits (material, thickness) to see whether it bounces, sticks, shatters or goes through, the exit speed, ballistic limit and thickness needed to stop it. Crash cars into walls or each other, or drop eggs and phones, with g-forces, crush and injury risk.",
                            js_v="1"),
    # MES Bridge Builder (2026-11-11): 2D pin-jointed truss editor + stiffness-method analysis, influence-line traffic envelope, wind / quake load cases, auto-size,
    # cheapest-design search, vibration modes and a live explicit-dynamics test (cars, wind, earthquake, members snap / buckle). lib.js = MESBridge (tests tool_apps_src/bridge-builder-tests.js).
    "bridge-builder": dict(title="MES Bridge Builder", page_title="Bridge Builder: Free Truss Bridge Simulator and Calculator",
                            tag="Design it, price it, drive over it, shake it.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                            desc="Free bridge simulator and truss calculator: draw a bridge from steel, timber, cables and concrete or start from Warren, Pratt, Howe, K, arch, cable-stayed and suspension designs, see every member's force and buckling check, auto-size it to the cheapest safe design, then drive cars, buses and trucks over it, blow wind across it and shake it with an earthquake.",
                            meta_desc="Free bridge simulator: build truss, arch and cable bridges, check every member, auto-size for the lowest cost, then test with traffic, wind and earthquakes.",
                            js_v="3", vars={"SEO": "@seo.html"}),
    # MES Car Sandbox (2026-11-12): free-roam 3D driving with Rapier rigid-body physics (raycast-vehicle cars, grip limited by wheel load, heightfield terrain, ramps, loop,
    # half pipe, loose objects, computer cars, dents) on Earth / Moon / Mars / Ceres / Jupiter-g worlds with a gravity slider. lib.js = MESCar (tests tool_apps_src/car-sandbox-tests.js).
    "car-sandbox": dict(title="MES Car Sandbox", page_title="3D Car Sandbox: Drive on the Moon, Mars and a Test Track with Real Physics",
                            tag="Drive anywhere. Crash anything. Change gravity.", accent="#d9480f", dark="#a63a0b", tint="#ffe8d9",
                            desc="A free 3D driving sandbox with real physics: drive 20 vehicles (sports, family and muscle cars, a race car, police car, taxi, limo, ambulance, fire truck, bus, monster truck, buggy, lunar rover, a working forklift ...) across 2.4 km worlds: an Earth test track with mountains, the Moon, Mars or Ceres, fly a light plane, a stunt jet, a fighter jet, an airliner or a helicopter, play 22 missions with stars (races, deliveries, a police chase, rescues, landings, stunts), jump ramps, loop the loop, crash into computer cars and knock over crates, walls, dominoes and watermelons, and change gravity from zero to the Sun's.",
                            meta_desc="Free 3D car sandbox with real physics: drive on a test track, the Moon, Mars or Ceres, crash into cars and objects, jump ramps and change gravity.",
                            # manifest + apple-mobile-web-app-capable: on iPhone (no Fullscreen API) Add to Home Screen opens it with no Safari bars.
                            head_extra='<link rel="manifest" href="/car-sandbox/manifest.webmanifest"><meta name="theme-color" content="#d9480f">'
                                       '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">'
                                       '<meta name="apple-mobile-web-app-title" content="Car Sandbox"><link rel="apple-touch-icon" href="/car-sandbox/img/logo.png">',
                            js_v="34", vars={"START": "", "SEO": "@seo/car-sandbox.html"}),
    # MES Flight Simulator (2026-12-11): Car Sandbox's own source + script started in the plane (data-start="plane" on #cs: light plane on the runway,
    # the Fly box with ring courses + dogfight open). Own title / text (seo/flight-simulator.html) / art. Rebuild with car-sandbox, bump js_v on both.
    "flight-simulator": dict(title="MES Flight Simulator", page_title="Free Flight Simulator Online: Fly a Plane, Race Rings and Dogfight",
                            tag="Take off, race the rings, win the dogfight.", accent="#1d6fb8", dark="#155a96", tint="#e2effb",
                            desc="A free 3D flight simulator in your browser: take off in a light plane, a stunt jet, a fighter jet or an airliner, play missions with stars, fly over mountains, forests and a race track, race through ring courses, dogfight computer planes or friends online, and switch between easy flying and realistic controls with stalls, flaps and landings.",
                            meta_desc="Free online flight simulator: fly a plane or a jet in 3D, race through ring courses and dogfight computer planes or friends. Easy or realistic controls, no download.",
                            share_img="flight-simulator/img/share.jpg", src="car-sandbox", js_path="car-sandbox/js/car-sandbox.js", js_v="34", vars={"START": "plane", "SEO": "@seo/flight-simulator.html"},
                            head_extra='<meta name="theme-color" content="#1d6fb8"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">'
                                       '<meta name="apple-mobile-web-app-title" content="Flight Simulator"><link rel="apple-touch-icon" href="/flight-simulator/img/logo.png">'),
    "double-pendulum": dict(title="MES Double Pendulum", page_title="Double Pendulum Simulator: Chaos and the Butterfly Effect",
                            tag="Two arms. One butterfly effect.", accent="#7e22ce", dark="#6b21a8", tint="#f3e8ff",
                            desc="A free double pendulum simulator: drag the balls to set the start, watch the chaotic motion and its colourful trail, launch a fan of copies to see the butterfly effect, read the divergence graph, and explore the fractal chaos map of how long it takes to flip.",
                            js_v="7"),
    # Orbit Simulator: Newtonian N-body sandbox (Yoshida leapfrog, adaptive step) with 12 systems (planets, Halley, Trojans, Earth-Moon, figure-eight, gravity assist ...), launch-by-drag, Kepler's laws overlays, SI orbit calculator
    # (lib.js node-tested: tool_apps_src/orbit-simulator-tests.js). Normal-width page in the tools sidebar collection, Wide by default.
    "orbit-simulator": dict(title="MES Orbit Simulator", page_title="Orbit Simulator: Planets, Gravity and Kepler's Laws",
                            tag="Launch a planet. Watch gravity work.", accent="#9a3412", dark="#7c2d12", tint="#ffedd5",
                            desc="A free orbit and gravity simulator: launch planets and comets by dragging, watch the inner planets, Halley's comet, Jupiter's Trojans, the Moon, a gravity assist and the figure-eight three-body orbit, see Kepler's laws and equal areas live, and compute orbit speeds, periods and Hohmann transfers.",
                            js_v="6"),
    # MES Space Shuttle Simulator (2026-11-19): a 3D Earth (three.js, map texture drawn from mes.fm/maps land shapes) with the Shuttle in orbit, live elements,
    # planned burns (prograde / normal / radial, draggable in 3D), Hohmann raises, plane changes, rendezvous with the ISS / Hubble + a station (LVLH) view,
    # a de-orbit planner with a drag-tracking lifting entry and landing footprint, ground-track map, an orbit calculator and an honest Moon tab.
    # lib.js = MESShuttle (SI two-body + J2 secular, US Std 1976 layers; tests tool_apps_src/space-shuttle-simulator-tests.js).
    "space-shuttle-simulator": dict(title="MES Space Shuttle Simulator", page_title="Space Shuttle Simulator: Orbits, Burns, Rendezvous and De-orbit",
                            tag="Fly it, catch the station, bring it home.", accent="#1e40af", dark="#1e3a8a", tint="#dbeafe",
                            desc="A free 3D Space Shuttle orbit simulator with real physics: plan prograde, normal and radial burns on a real-sized Earth, raise the orbit with a Hohmann transfer, tilt it, catch the ISS or Hubble, then plan the de-orbit burn and watch the entry glide down to Kennedy or Edwards on a ground-track map. Plus an orbit calculator and why the Shuttle could never reach the Moon.",
                            meta_desc="Free 3D Space Shuttle simulator: plan orbit burns, Hohmann transfers and rendezvous with the ISS, then de-orbit and land. Real physics, ground track and calculator.",
                            js_v="2", js_parts=["map.js", "view3d.js", "tabs.js"]),
    # Metric Tensor Explorer: curvature calculator (Christoffel, Riemann, Ricci, Einstein, Kretschmann, geodesic equations via SymPy in the CAS worker) + a geodesic shooter drawn on surfaces
    # (engine ops metric / geodesics in main_js/cas/engine.py, tests: tool_apps_src/metric-engine-tests.py). Normal-width page in the tools sidebar collection.
    "metric-tensor": dict(title="MES Metric Tensor Explorer", page_title="Metric Tensor Calculator: Christoffel, Riemann and Einstein Tensors",
                          tag="From metric to curvature.", accent="#0f766e", dark="#115e59", tint="#ccfbf1",
                          desc="Free metric tensor calculator for general relativity: pick Schwarzschild, de Sitter, FLRW, a wormhole or type your own metric and get the Christoffel symbols, geodesic equations, Riemann, Ricci and Einstein tensors and the Kretschmann scalar, plus geodesics drawn on spheres, tori and hyperbolic planes.",
                          js_v="2", pre_js=CAS_JS, css_extra=["_cas.css"]),
    # Mandelbrot Explorer: Mandelbrot / Burning Ship / Tricorn / Multibrot sets and their Julia sets; worker-pool rendering of smooth escape counts, instant recolouring, Julia preview, orbit overlay,
    # point calculator (lib.js node-tested: tool_apps_src/mandelbrot-tests.js). Normal-width page in the tools sidebar collection, Wide by default.
    # Julia Set Explorer (2026-10-14): the Mandelbrot Explorer's script and template in data-mode="julia" (main picture = the Julia set of c, a draggable c map in the corner, c inputs, walk c around the cardioid).
    "julia-set-explorer": dict(title="MES Julia Set Explorer", page_title="Julia Set Explorer: Drag c and Watch the Fractal Change",
                    tag="One number, infinite shapes.", accent="#0f766e", dark="#0b5a54", tint="#dcf3ef", src="mandelbrot", js_path="mandelbrot/js/mandelbrot.js",
                    desc="A free Julia set explorer: drag a point on a map of the Mandelbrot set and watch its Julia set change live, type any constant c, walk c around the cardioid, zoom and cycle the colours, save pictures and share links. Runs in your browser.",
                    nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/mandelbrot'>Mandelbrot</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/buddhabrot'>Buddhabrot</a></li>",
                    menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/mandelbrot\">Mandelbrot Explorer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/buddhabrot\">Buddhabrot Explorer</a></li>",
                    content="content.html", js_v="10", vars={"MODE": "julia", "SEO": "@seo/julia.html"}),
    "mandelbrot": dict(title="MES Mandelbrot Explorer", page_title="Mandelbrot Set Explorer: Zoom, Julia Sets and Fractals",
                       tag="Zoom into infinity.", accent="#1e40af", dark="#1e3a8a", tint="#dbeafe",
                       desc="A free Mandelbrot set explorer: drag and zoom through the famous fractal in your browser, see the Julia set of any point live, trace the orbit under the pointer, try the Burning Ship, Tricorn and Multibrot sets, cycle the colours and test any number with the point calculator.",
                       nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/julia-set-explorer'>Julia Set</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/buddhabrot'>Buddhabrot</a></li>",
                       menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/julia-set-explorer\">Julia Set Explorer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/buddhabrot\">Buddhabrot Explorer</a></li>",
                       js_v="10", vars={"MODE": "mandelbrot", "SEO": "@seo/mandelbrot.html"}),
    # Buddhabrot Explorer: density plot of the orbits of the points that ESCAPE the Mandelbrot iteration (Melinda Green's technique; Lori Gardi named it); worker-pool random sampling into
    # Uint32 count buffers (lib.js = MESBuddha, node-tested: tool_apps_src/buddhabrot-tests.js), Nebulabrot (3 limits = RGB), Anti-Buddhabrot, z^3 / z^4, instant re-toning, orbit lab.
    "buddhabrot": dict(title="MES Buddhabrot Explorer", page_title="Buddhabrot and Nebulabrot Explorer: Watch the Fractal Fill In",
                       tag="The orbits that escape.", accent="#312e81", dark="#1e1b4b", tint="#e0e7ff",
                       desc="Render the Buddhabrot fractal live in your browser: millions of random Mandelbrot orbits are traced and piled into a glowing seated figure. Try the three-colour Nebulabrot, the Anti-Buddhabrot and cubic versions, pick any point to see its orbit, and read how Melinda Green found it and Lori Gardi named it.",
                       nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/mandelbrot'>Mandelbrot</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/julia-set-explorer'>Julia Set</a></li>",
                       menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/mandelbrot\">Mandelbrot Explorer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/julia-set-explorer\">Julia Set Explorer</a></li>",
                       js_v="5"),
    # Time Dilation Simulator: two people (one at home, one on a fast ship) with year clocks, heartbeats, molecules and a life-long ageing figure; the light clock; the twin trip
    # (constant speed or constant 1 g, spacetime diagram with proper-time dots); a calculator (lib.js = MESRel, node-tested: tool_apps_src/time-dilation-tests.js). Normal-width page in the tools sidebar collection, Wide by default.
    "time-dilation": dict(title="MES Time Dilation Simulator", page_title="Time Dilation Calculator and Simulator: How Much Would You Age?",
                          tag="Fast ships, slow clocks.", accent="#be185d", dark="#9d174d", tint="#fce7f3",
                          desc="A free time dilation simulator and calculator: watch a traveller's clock, heartbeat and ageing slow down as a ship approaches the speed of light, see the light clock that explains why, fly the twin paradox at constant speed or a steady 1 g, explore spacetime diagrams, the interval and a 3D light cone, and calculate how much you would age.",
                          js_v="7", js_parts=["spacetime.js"],
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/time-dilation-explained'>Explained</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/time-dilation-explained\">Time Dilation Explained</a></li>"),
    # Photo Editor: layers, selections, text labels, arrows / callouts / step badges, retouch, adjustments, PSD, all in the browser (canvas). lib.js = MESPixel (pure pixel maths, node-tested:
    # tool_apps_src/photo-editor-tests.js), js_parts = engine (core.js layers / history / selection) + tools + dialogs; lib_from = image-converter's lib (MESImg: formats, zip). Wide page, always-dark workspace.
    # MES Draw (2026-11-10, mes.fm/draw): a vector drawing pad (brushes incl. pressure pen / symmetry, 30 shapes, text, emoji + symbols,
    # templates / examples / colouring pages, select-move-resize-rotate, PNG / JPEG / SVG export, .mesdraw files, drawings kept in IndexedDB
    # "mes-draw"). lib.js = MESDraw (pure; node tool_apps_src/draw-tests.js), app.js = UI. lib_from image-converter for the Photo Editor hand-over.
    "draw": dict(title="MES Draw", page_title="Drawing Pad: Draw, Sketch and Doodle Online Free",
                 tag="Sketch, doodle, diagram and colour in, right in your browser.", accent="#7048e8", dark="#5235b8", tint="#ede8fd",
                 desc="Free online drawing pad: sketch with a pen, marker, pencil, highlighter, calligraphy, neon or spray brush, add 30 shapes, arrows, text, emoji and symbols, start from templates (grid and lined paper, comic strips, mind maps, flowcharts, thumbnails, icons) or colouring pages, then download a PNG, JPEG or SVG. No sign-up; drawings stay in your browser.",
                 meta_desc="Free drawing pad: brushes, shapes, text, emoji, templates and colouring pages. Export PNG, JPEG or SVG. No sign-up, saved in your browser.",
                 js_v="11", lib_from=["image-converter"], js_parts=["../size-control/size.js"], pre_js=["/main_js/desktop-card.js?v=1", "/main_js/key-names.js?v=1", "/main_js/cloud-files.js?v=3"], **_photo_nav("draw")),
    # MES Darkroom (2026-11-14, mes.fm/darkroom; /lightroom etc. 308 here): a free Lightroom-Classic-style photo library + RAW developer. lib.js = MESDR (settings, curves,
    # white balance, auto tone, presets, copy groups, export names, RAW embedded-preview finder, Lightroom XMP import, catalogue filter / sort; node tests
    # tool_apps_src/darkroom-tests.js), engine.js = DREngine (WebGL2: the whole develop pipeline in one fragment shader, same code for preview and export),
    # app.js = UI. RAW decoding = libraw-wasm 1.6.0 self-hosted in mes.fm/main_js/libraw/1.6.0/ (LibRaw, LGPL / CDDL). Never call the page "Lightroom" (Adobe's trademark).
    "darkroom": dict(title="MES Darkroom", page_title="Free Photo Library and RAW Editor, a Lightroom Alternative",
                     tag="Organise, develop and export your photos. No upload. No subscription.", accent="#c2690f", dark="#8a4708", tint="#fbefe1",
                     desc="Free photo library and RAW editor in your browser, an alternative to Adobe Lightroom Classic: open a folder, rate, flag, label and keyword your photos, then develop them with white balance, exposure, highlights, shadows, tone curves, colour mixer, colour grading, sharpening, noise reduction, crop, healing and masks. Batch export to JPEG, PNG or WebP. Your photos never leave your computer.",
                     meta_desc="Free Lightroom alternative in your browser: photo library, RAW developer, tone curves, HSL, colour grading, masks, healing and batch export. Nothing is uploaded.",
                     js_v="8", js_parts=["engine.js", "ai.js"], lib_from=["image-converter", "exif-viewer"], **_photo_nav("darkroom")),
    "photo": dict(title="MES Photo Editor", src="photo-editor", page_title="Free Online Photo Editor with Layers",
                         tag="Pro tools. No upload. No sign-up.", accent="#7c3aed", dark="#5b21b6", tint="#f1eafe",
                         desc="Free online photo editor with layers, selections, magic wand, clone stamp, levels and curves. Add text labels, arrows, callouts and blur boxes to screenshots, combine images, keep transparency, open PSD and GIMP (.xcf) files and export PNG, JPEG or WebP. Private: nothing is uploaded.",
                         js_v="94", js_parts=["../size-control/size.js", "core.js", "tools.js", "tools2.js", "dialogs.js", "ai.js", "aiort.js", "erase.js", "upscale.js", "equation.js", "xcf.js", "files.js", "projects.js", "psd.js", "round7.js", "layerstyle.js", "fontcat.js", "fontpick.js", "icons.js", "adjust.js", "cloud.js", "tabs.js", "compact.js", "effects.js"], lib_from=["image-converter"], pre_js=["/main_js/desktop-card.js?v=1", "/main_js/key-names.js?v=1", "/main_js/cloud-files.js?v=5", "/main_js/vfx.js?v=1"], **_photo_nav("photo")),
    # MES Audio Editor (mes.fm/audio): Audacity-style multi-track editor with AI noise removal. lib.js = MESAudio (clip model, edits, mixdown, peaks, fades, EQ,
    # BS.1770 loudness / true peak, limiter, compressor, de-click, WAV; node-tested with the shared denoiser: tool_apps_src/audio-tests.js), app.js = UI.
    # The noise removal is the shared /main_js/denoise.js (MESDenoise: DeepFilterNet3 ONNX + RNNoise wasm + spectral gate), also used by the video editor.
    "audio": dict(title="MES Audio Editor", page_title="Free Online Audio Editor with AI Noise Removal",
                         tag="Cut, clean and export audio. No upload. No sign-up.", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                         desc="Free online audio editor with AI noise removal: open audio or the sound of a video, remove background noise, hum and clicks, cut, fade and arrange tracks, set the loudness to -14 or -16 LUFS and export WAV, MP3 or M4A. Runs in your browser: nothing is uploaded.",
                         meta_desc="Free online audio editor with AI noise removal. Cut, fade, clean up voice, set LUFS loudness and export WAV, MP3 or M4A. Runs in your browser, nothing uploaded.",
                         js_v="39", pre_js=["/main_js/desktop-card.js?v=1", "/main_js/key-names.js?v=1", "/main_js/tab-progress.js?v=1", "/main_js/denoise.js?v=2", "/main_js/mic-pick.js?v=1", "/main_js/cloud-files.js?v=3", "/main_js/vfx.js?v=1"], lib_from=["convert-video"], js_parts=["../convert-video/engine.js", "../rec-sections/sections.js"]),
    # Bulk Image Converter: PNG / JPEG / WebP in bulk in the browser (canvas), optional resize, ZIP download. lib.js = MESImg (formats, sizes, names, ZIP writer; node-tested: tool_apps_src/image-converter-tests.js), shared with the photo editor.
    "image-converter": dict(title="MES Bulk Image Converter", page_title="Bulk Image Converter: PNG to JPG, JPG to PNG, WebP",
                         tag="Convert many images at once. Nothing is uploaded.", accent="#0f766e", dark="#0b5a54", tint="#e2f3f1",
                         desc="Free bulk image converter: convert PNG to JPG, JPG to PNG or WebP in one go. Drop a whole folder, set the quality and size, and download everything as a ZIP. Runs in your browser, nothing is uploaded and there is no limit on files.",
                         js_v="2", **_photo_nav("image-converter")),
    # MES Upscale (2026-11-16): AI picture upscaler in the browser. Real-ESRGAN x4 models (BSD-3, self-hosted in mes.fm/upscale/models/: general x4v3 for photos,
    # anime video v3 (fixed 256x256 input) for drawings) via onnxruntime-web, WebGPU first; pixel-art / plain-resize modes; 8x = two passes. lib.js = MESUp
    # (sizes, pass plan, tile plans, tensor packing; node: tool_apps_src/upscale-tests.js). Nothing is uploaded.
    "upscale": dict(title="MES Upscale", page_title="MES Upscale: Free AI Image Upscaler", doc_title="MES Upscale: Free AI Image Upscaler, No Upload | MES",
                    tag="Make small pictures 2, 4 or 8 times bigger with AI. Free, private, in your browser.", accent="#6d28d9", dark="#5b21b6", tint="#efe9fb",
                    desc="Make photos, screenshots, logos, anime and drawings 2x, 3x, 4x or 8x bigger, or exactly 4K wide, with sharp edges. The AI runs on your own device: nothing is uploaded, no account, no watermark.",
                    meta_desc="MES Upscale makes photos, anime and drawings 2x, 4x or 8x bigger, or 4K wide, with sharp detail. Free AI upscaler in your browser: no upload, no watermark.",
                    js_v="6", faq_ld=True, lib_from=["image-converter"], pre_js=["/main_js/panel-view.js", "/main_js/desktop-card.js?v=1", "/main_js/tab-progress.js?v=1"], share_img="upscale/img/share.jpg",
                    nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in [("photo", "Photo Editor"), ("compress", "Compressor"), ("image-converter", "Image Converter")]),
                    menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in [("photo", "Photo Editor"), ("compress", "Compressor"), ("image-converter", "Image Converter")])),
    # MES Watermark Remover (2026-12-09, /edits 928107935ed6): paint over a watermark / small object on your own picture, LaMa inpainting fills it (same model + cache as the
    # Photo Editor's Magic eraser), optional Real-ESRGAN 2x / 4x (/upscale's self-hosted model); handoff to /photo and /upscale. lib.js = MESWm (node: tool_apps_src/watermark-remover-tests.js).
    "watermark-remover": dict(title="MES Watermark Remover", page_title="Watermark Remover &amp; Magic Eraser for Your Own Photos",
                    tag="Paint over a watermark or object, AI fills it in. Free, private, in your browser.", accent="#2563eb", dark="#1d4ed8", tint="#e8effd",
                    desc="Free AI watermark remover and magic eraser for your own pictures: paint over a watermark, logo, date stamp, text or small object and AI fills the area from its surroundings, then make it 2x or 4x bigger with AI upscaling. Runs in your browser: nothing is uploaded. Only for pictures you own or have permission to edit.",
                    meta_desc="Free AI watermark remover and magic eraser for your own photos: paint over a watermark, date stamp or object, AI fills it in; 2x / 4x upscale. Nothing uploaded.",
                    js_v="1", lib_from=["image-converter"],
                    nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in [("photo", "Photo Editor"), ("upscale", "Upscale"), ("image-converter", "Image Converter")]),
                    menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in [("photo", "Photo Editor"), ("upscale", "Upscale"), ("image-converter", "Image Converter")])),
    # MES Pet & Owner Lookalike (2026-12-16, /edits 27d5dbef496f): match AI-illustrated owners to their pets (like Roy & Christenfeld 2004,
    # Nakajima 2013 eyes-only), and a for-fun in-browser lookalike score for your own two photos. lib.js = MESLook (node: tool_apps_src/pet-lookalike-tests.js).
    "pet-lookalike": dict(title="MES Pet &amp; Owner Lookalike", page_title="Do Pets Look Like Their Owners? Pet &amp; Owner Lookalike Game",
                tag="Match pets to their owners, and score your own lookalike.", accent="#c2410c", dark="#9a3412", tint="#fdece1",
                desc="Do dogs look like their owners? Play the matching game the studies used (pick which pet belongs to which person, or match only the eyes), compare your score with guessing and with the research, and get a for-fun lookalike score for a photo of you and your pet, worked out in your browser. Nothing is uploaded.",
                meta_desc="Do pets look like their owners? Match AI-illustrated owners to their pets, try the eyes-only test from the studies, and score you and your pet. Nothing uploaded.",
                js_v="1"),
    # MES Sound Effect Maker (2026-11-28): retro game sounds, a port of sfxr / jsfxr (Unlicense). lib.js = MESSfx (synth, presets, mutate, share code, WAV; node: tool_apps_src/sfx-tests.js).
    # MES Spook Calculator (2026-12-16, /edits 1be77b7fc7fa): followers vs active chatters, the user's own spook / bot / AI shares, the chart
    # from the owner's picture drawn live (SVG), real people per 100 comments; a spook-signs checklist that scores an account and links the
    # 9/11 Spooks Database (spooks.json, fetched by the page). lib.js = MESSpook (node: tool_apps_src/spook-calculator-tests.js).
    "spook-calculator": dict(title="MES Spook Calculator", page_title="Spook Calculator: How Many of Your Followers Are Spooks, Bots or AI?",
                tag="How many of your followers and chatters are real people?", accent="#be123c", dark="#9f1239", tint="#fde8ec",
                desc="Spook Calculator: put in your followers, how many of them chat, and how many you think are spooks, bots or AI. See the chart, how many real people you have and how few of every 100 comments come from a real person. Plus a spook-signs checklist that scores an account against the 9/11 Spooks Database.",
                meta_desc="How many of your followers are spooks, bots or AI? Live chart, real people per 100 comments, and a spook-signs checklist linked to the 9/11 Spooks Database.",
                js_v="2", nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/911spooks'>9/11 Spooks</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/911spooks-database'>Database</a></li>",
                menu_extra='<li class="navbar__item"><a class="navbar__link" href="/911spooks">9/11 Spooks</a></li><li class="navbar__item"><a class="navbar__link" href="/911spooks-database">9/11 Spooks Database</a></li>'),
    "sfx": dict(title="MES Sound Effect Maker", page_title="Sound Effect Maker: Retro 8-Bit Game Sounds",
                tag="Make retro game sound effects and download them as WAV.", accent="#7c3aed", dark="#5b21b6", tint="#efe9fb",
                desc="Free sound effect maker for games and videos: make 8-bit coin, laser, explosion, jump, power up and hit sounds, change every setting with sliders, see the waveform and pitch, and download a WAV file. Runs in your browser, nothing is uploaded.",
                meta_desc="Free 8-bit sound effect maker: coin, laser, explosion, jump and power up sounds, every setting on a slider, download WAV. Runs in your browser.",
                js_v="1", lib_from=["image-converter"]),
    # MES 3D Photo & Parallax (2026-12-12, /edits c8d2d750c1f0): flat pictures as cards at different distances + a moving camera (parallax, the
    # MH370 "3D cards" trick), AI depth (Depth Anything V2 Small) splits one photo into cards or bends it, MP4 via WebCodecs, hand-off to /video.
    # lib.js = MESPar (node: tool_apps_src/parallax-tests.js).
    "parallax": dict(title="MES 3D Photo &amp; Parallax", page_title="3D Photo &amp; Parallax Maker: Fake 3D Camera Moves from Flat Pictures",
                     tag="Turn flat pictures into a 3D camera move. Free, in your browser.", accent="#0e7490", dark="#155e75", tint="#e0f2f7",
                     desc="Free 3D photo and parallax maker: put flat pictures on cards at different distances, or let AI split one photo into depth layers, then move the camera past them (push in, slide, swing round, vertigo zoom) and save an MP4. See the camera and the scene of cards side by side, send the video to the MES Video Editor. Nothing is uploaded.",
                     meta_desc="Free 3D photo / parallax maker: AI splits a photo into depth layers or use your own cut-outs, move the camera past them and save an MP4. Nothing uploaded.",
                     js_v="4", lib_from=["image-converter"], js_parts=["engine.js"], extra_js={"parallax-engine.js": ["lib.js", "engine.js"]}, pre_js=["/main_js/cloud-files.js?v=3"]),
    # MES Shader Gallery (2026-12-22, /edits 5840c6414ebc): 30 animated shaders (/main_js/shader-art.js = MESShaders, built by tool_apps_src/shaders/build.mjs),
    # shared with the Video Editor's Backgrounds. lib.js = MESShx (node: tool_apps_src/shaders-tests.js).
    "shaders": dict(title="MES Shader Gallery", page_title="Animated Backgrounds Made by Code: Free Shader Gallery",
                    tag="Moving backgrounds you can change and save. Free, in your browser.", accent="#6d28d9", dark="#5b21b6", tint="#ede7fb",
                    desc="Free animated backgrounds made only by code: silk, smoke, neon, northern lights, snow, confetti, space and more. Change the colours, speed and shape with sliders, then save a picture or a video that loops without a jump, in 16:9, 9:16 or square, or use it as a live background in the MES Video Editor. Nothing is uploaded.",
                    meta_desc="Free animated backgrounds made by code: change colours, speed and shape, save a PNG or a looping MP4 (16:9, 9:16, square). In your browser, nothing uploaded.",
                    js_v="1", lib_from=["image-converter"], pre_js=["/main_js/shader-art.js?v=1"]),
    # MES App Store Screenshot Maker (2026-12-18, /edits b5ad97508165): raw app screenshots -> store screenshots with a headline, pill, phone
    # frame and brand-coloured background, every App Store / Google Play size as a ZIP. lib.js = MESShots (node: tool_apps_src/app-screenshots-tests.js).
    "app-screenshots": dict(title="MES App Store Screenshot Maker", page_title="App Store Screenshot Maker: Captions, Phone Frames and Every Store Size",
                            tag="Turn plain app screenshots into store-ready pictures. Free, in your browser.", accent="#4338ca", dark="#3730a3", tint="#e8e7fb",
                            desc="Free App Store and Google Play screenshot maker: drop your app's screenshots, add a headline and a pill caption, put each one in an iPhone, Android or tablet frame on a gradient or soft-blob background in your app's colour, and download every size the stores ask for (iPhone 6.9\" and 6.5\", iPad 13\", Google Play phone and feature graphic) as one ZIP. Nothing is uploaded.",
                            meta_desc="Free App Store and Google Play screenshot maker: headline, pill caption, phone frames and brand-coloured backgrounds, every store size as one ZIP. Nothing uploaded.",
                            js_v="2", lib_from=["image-converter"]),
    # MES ASCII Camera (2026-11-28): webcam / photo / video / pasted picture -> live ASCII art with /main_js/ascii-art.js (MESAscii). Copy text / HTML, PNG, .txt, WebM recording.
    "ascii": dict(title="MES ASCII Camera", page_title="ASCII Art Camera: Turn Your Webcam or a Photo into Text Art",
                  tag="Live ASCII art from your camera, a photo or a video.", accent="#15803d", dark="#166534", tint="#e3f4e8",
                  desc="Free ASCII art camera and generator: turn your webcam, a photo or a video into live ASCII art. Choose the detail, characters and colours (green terminal, amber, full colour, CRT scanlines), then copy the text, download a PNG or record a video. Nothing is uploaded.",
                  meta_desc="Free ASCII art camera: turn your webcam, a photo or a video into live text art. Copy the text, download PNG or record a video. Nothing uploaded.",
                  js_v="1", pre_js=["/main_js/ascii-art.js?v=1"]),
    # MES Screenshot (2026-12-13, /edits 0b9d077e4a02): screen / window / tab (getDisplayMedia, one frame; delay 3/5/10 s or "when I leave this page"),
    # paste / open a picture, crop (ratios), marks (pen, highlighter, arrow, line, box, circle, text, numbered steps, blur, pixelate), copy / download,
    # hand-offs to /photo and /draw. lib.js = MESShot (node tests tool_apps_src/screenshot-tests.js). Shots kept in IndexedDB "mes-screenshot".
    "screenshot": dict(title="MES Screenshot", page_title="Free Screenshot Tool: Capture, Crop and Mark Up Your Screen Online",
                    tag="Capture your screen, crop it, add arrows and text. Nothing uploaded.", accent="#2563eb", dark="#1d4ed8", tint="#e6eefc",
                    desc="Free online screenshot tool: capture your whole screen, one window or a browser tab, or paste a screenshot, then crop it, add arrows, boxes, circles, text and numbered steps, blur or pixelate anything private, and copy or download it as PNG, JPG or WebP. No install, no account, nothing uploaded.",
                    meta_desc="Free online screenshot tool: capture your screen, a window or a tab, crop, add arrows, text and numbered steps, blur private parts, copy or download. Nothing uploaded.",
                    js_v="9", lib_from=["image-converter"], js_parts=["../size-control/size.js"],
                    nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in [("record", "Screen Recorder"), ("photo", "Photo Editor"), ("draw", "Draw")]),
                    menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in [("record", "Screen Recorder"), ("photo", "Photo Editor"), ("draw", "Draw")])),
    # MES Screen Recorder (2026-11-20): screens / windows / tabs + camera + microphones on one picture (canvas, drag / resize boxes), sound mixing, screenshots,
    # MP4 / WebM, save into a folder, hand-offs to the Video / Audio / Photo editors. lib.js = MESRec (node tests tool_apps_src/screen-recorder-tests.js).
    "record": dict(title="MES Screen Recorder", src="screen-recorder", page_title="Free Screen Recorder: Record Your Screen, Camera and Voice Online",
                    tag="Record your screen, camera and voice. No install, no upload.", accent="#b91c1c", dark="#991b1b", tint="#fde8e8",
                    desc="Free online screen recorder: record your screen, a window or a browser tab together with your camera and microphone, several at once on one picture you arrange yourself. Pause any time and mark sections, so a mistake never means starting over. Mix the sound, take screenshots, and save MP4 or WebM into a folder. No install, no account, no watermark, nothing uploaded.",
                    meta_desc="Free online screen recorder: record screen, window or tab with camera and mic, pause, mark sections, save MP4. No install, no watermark, nothing uploaded.",
                    js_v="14", lib_from=["image-converter"], js_parts=["../notes/recs.js", "../rec-check/check.js"], pre_js=["/main_js/mini-player.js?v=2"],
                    nav_extra="".join("<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>%s</a></li>" % x for x in [("video", "Video Editor"), ("audio", "Audio Editor"), ("photo", "Photo Editor")]),
                    menu_extra="".join('<li class="navbar__item"><a class="navbar__link" href="/%s">%s</a></li>' % x for x in [("video", "Video Editor"), ("audio", "Audio Editor"), ("photo", "Photo Editor")])),
    # Atomic Clock Simulator: caesium clock loop (quartz locked to atoms), Ramsey fringes / fountain, clock race, Allan-deviation chart, drift calculator.
    # lib.js = physics + drift maths (node-tested: tool_apps_src/atomic-clock-simulator-tests.js), app.js = UI. Wide page, dark stages, own Theatre button, no sidebar.
    "atomic-clock-simulator": dict(no_sidebar=True, title="MES Atomic Clock Simulator", page_title="Atomic Clock Simulator",
                            tag="How atoms keep time.", accent="#1e4fb3", dark="#173d8a", tint="#e4ecfa",
                            desc="Free atomic clock simulator: see how a caesium clock locks a quartz oscillator to atoms, tune Ramsey fringes in a fountain clock, race quartz against rubidium, caesium and optical clocks, compare their stability, and work out how far any clock drifts.",
                            js_v="4"),
    # Michelson-Morley Experiment Simulator: interferometer on a rotating table with live fringes, the aether-frame light-path picture, a noisy 16-point turntable run + fit, the historic experiments, and a fringe-shift calculator.
    # lib.js = exact arm-time / fringe maths (node-tested: tool_apps_src/michelson-morley-tests.js), app.js = UI. Wide page, dark stages, own Theatre button, no sidebar.
    "michelson-morley-experiment": dict(no_sidebar=True, title="MES Michelson-Morley Experiment Simulator", page_title="Michelson-Morley Experiment Simulator",
                            tag="Did the Earth move through the aether?", accent="#047857", dark="#065f46", tint="#dcf5ea",
                            desc="Free Michelson-Morley experiment simulator: turn an interferometer through an aether wind and watch the fringes shift, see why the two light paths take different times, run a 16-point turntable measurement with noise, compare the 1881 and 1887 experiments, and calculate the expected fringe shift.",
                            js_v="2"),
    # Faster-Than-Light Shadow Simulator: a swung torch beam or a finger's shadow on a far screen moves faster than c; the beam is drawn with true light-travel delay (history buffer), a space-time diagram shows why no message goes with it, calculator.
    # lib.js = exact spot-speed formula + parsers (node-tested: tool_apps_src/faster-than-light-shadow-tests.js), app.js = UI. Wide page, dark stages, own Theatre button, no sidebar.
    "faster-than-light-shadow-simulator": dict(title="MES Faster-Than-Light Shadow Simulator", page_title="Faster-Than-Light Shadow Simulator",
                            tag="A shadow can outrun light.", accent="#b45309", dark="#92400e", tint="#fdf0dc",
                            desc="Free faster-than-light shadow simulator: swing a torch beam or move a finger in front of a lamp and watch the spot or shadow on the Moon or a far screen move faster than the speed of light, with the real light-travel delay, and see why no message can ride on it.",
                            js_v="6"),
    # Fountain Clock: the 3D fountain tab of the Atomic Clock Simulator as its own page (own URL, title, share image and text). Shares that app's source folder (src) and its served script
    # (js_path); content-fountain.html carries only the fountain panel + its own text (data-only="fountain" tells app.js to run just that panel).
    "fountain-clock": dict(no_sidebar=True, title="MES Caesium Fountain Clock", page_title="Caesium Fountain Clock Simulator (3D)",
                            tag="Toss cold atoms up and keep time.", accent="#1e4fb3", dark="#173d8a", tint="#e4ecfa",
                            desc="Watch a caesium fountain atomic clock in 3D: six lasers cool a ball of atoms, it is launched up through the microwave cavity and falls back. Change the flight time and the atom temperature and see why throwing higher stops helping.",
                            src="atomic-clock-simulator", content="content-fountain.html", js_path="atomic-clock-simulator/js/atomic-clock-simulator.js", js_v="4"),
    # Reynolds Number Calculator: Re from fluid, speed and size (any units), regime for the geometry, solve for speed / size, pipe friction, drag, shedding, boundary layer. lib.js node-tested.
    # Grounding & Ground Rod Simulator (2026-10-14): rod resistance (Dwight + mutual), shock/fault cases, lightning step voltage, static decay, regional rules, Ufer (concrete-encased) footing ground (tab 6, ?tab=ufer). lib.js node-tested: tool_apps_src/grounding-rod-simulator-tests.js
    "grounding-rod-simulator": dict(title="MES Grounding Rod Simulator", page_title="Ground Rod Calculator: Earthing, Lightning and Shock Safety",
                            tag="See what a ground rod really does.", accent="#a16207", dark="#854d0e", tint="#fbf1d6",
                            desc="Free ground rod calculator and earthing simulator: find a rod's resistance for your soil, how many rods you need, why a rod does not trip a breaker, lightning step and touch voltages, static discharge time, how an Ufer (concrete-encased) footing ground compares with rods, and the grounding rules for the US, Canada, UK, Australia, Europe and Vietnam.",
                            js_v="24", js_parts=["photos.js", "breaker.js", "static.js", "ufer.js"]),
    # MES Home Wiring Simulator (2026-11-30): six SVG scenes (light + switch, stairway switches, outlets & overload, short & ground fault, GFCI / RCD shock
    # protection, solar panels), North America 120 V or Europe 230 V. lib.js = MESWire, node-tested: tool_apps_src/home-wiring-tests.js. Fill window via panel-view.js.
    "home-wiring": dict(title="MES Home Wiring Simulator", page_title="Home Wiring Simulator: Switches, Breakers, GFCI / RCD and Solar Panels",
                        tag="Switch it, overload it, break it, and see what happens.", accent="#0b5ea8", dark="#084a85", tint="#e3eefa",
                        desc="Free interactive home wiring simulator: see current flow through a light and switch, wire stairway (3-way / two-way) switches, overload a kitchen circuit until the breaker trips, cause a short circuit and a ground fault, see how a GFCI or RCD saves you from a shock, and watch solar panels, a battery and the grid share a day. North American and European wiring.",
                        meta_desc="Interactive home wiring simulator: light switches, stairway switches, overloads and breakers, short circuits, GFCI / RCD shock protection and solar panels.",
                        js_v="3"),
    "reynolds-number-calculator": dict(title="MES Reynolds Number Calculator", page_title="Reynolds Number Calculator",
                            tag="Laminar or turbulent? Find out.", accent="#0e7490", dark="#155e75", tint="#e0f4f8",
                            desc="Free Reynolds number calculator: enter the fluid, speed and size in any units to get Re, whether the flow is laminar or turbulent, pipe friction and pressure drop, drag and vortex-shedding frequency. Or solve for the speed or size that gives a target Re.",
                            js_v="3"),
    # MES Mechanics of Materials (2026-10-20): ONE source (tool_apps_src/materials: lib.js = MESMech, node tests tool_apps_src/materials-tests.js; app.js, app.css, content.html with {{VIEWS}} / {{PAGE}} / {{SEO}},
    # seo/<slug>.html) and one served script (materials/js/materials.js) for four pages; data-views on #mt picks the tabs: axial, tensile, shear, torsion, poisson, thermal, table.
    # /materials shows all seven; the other three use the materials brand (logo, header, Home). State: localStorage mes-materials:v1 (shared). Share links are plain query strings.
    "materials": dict(title="MES Mechanics of Materials", page_title="Mechanics of Materials Calculator: Stress, Strain, Young's Modulus, Shear, Torsion",
                      tag="Stress, strain, shear, torsion and bending, with the pictures.", accent="#2f6690", dark="#22496a", tint="#e1edf6",
                      desc="Free mechanics of materials calculators: stress and strain with Young's modulus, a tensile test simulator with the stress-strain curve, shear stress in bolts and pins, torsion of shafts, beam bending with shear and moment diagrams, Poisson's ratio and 3D Hooke's law, thermal stress, and a table of 30 materials. SI and US units.",
                      js_v="13", vars={"VIEWS": "axial,tensile,shear,torsion,bending,poisson,thermal,table", "PAGE": "materials", "SEO": "@seo/materials.html"}, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    "youngs-modulus-calculator": dict(title="Young's Modulus Calculator", page_title="Young's Modulus Calculator: Stress, Strain and Elongation",
                      tag="Stress, strain and stretch from any four values.", accent="#2f6690", dark="#22496a", tint="#e1edf6", src="materials", js_path="materials/js/materials.js",
                      desc="Free Young's modulus calculator: find stress, strain, elongation or the modulus of elasticity from the force, area and length, with a live picture of the stretched bar, safety factor, buckling load and 30 materials. SI and US units, every formula shown.",
                      js_v="13", vars={"VIEWS": "axial,tensile,table", "PAGE": "youngs", "SEO": "@seo/youngs-modulus-calculator.html"}, brand=MAT_BRAND, tab=1, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    "tensile-test-simulator": dict(title="Tensile Test Simulator", page_title="Tensile Test Simulator: Stress-Strain Curve, Yield, UTS and Necking",
                      tag="Pull a bar until it breaks and watch the curve.", accent="#2f6690", dark="#22496a", tint="#e1edf6", src="materials", js_path="materials/js/materials.js",
                      desc="Free tensile test simulator: pull steel, aluminium, cast iron, glass, plastics, rubber and more until they break and watch the stress-strain curve being drawn: yield, 0.2% offset, Lüders plateau, UTS, necking, unloading, true stress, resilience and toughness. Compare three materials.",
                      js_v="13", vars={"VIEWS": "tensile,table", "PAGE": "tensile", "SEO": "@seo/tensile-test-simulator.html"}, brand=MAT_BRAND, tab=2, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    "shear-stress-calculator": dict(title="Shear Stress Calculator", page_title="Shear Stress Calculator: Bolts, Pins, Punching and Shaft Torsion",
                      tag="Shear in bolts and pins, and twisted shafts.", accent="#2f6690", dark="#22496a", tint="#e1edf6", src="materials", js_path="materials/js/materials.js",
                      desc="Free shear stress calculator: shear stress and strain in bolts and pins in single or double shear, glued joints and punching, shear modulus from E and Poisson's ratio, and torsion of solid and hollow shafts with the angle of twist and motor power. Safety factors and sizes.",
                      js_v="13", vars={"VIEWS": "shear,torsion,table", "PAGE": "shear", "SEO": "@seo/shear-stress-calculator.html"}, brand=MAT_BRAND, tab=3, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    "bending-stress-calculator": dict(title="Bending Stress Calculator", page_title="Bending Stress and Beam Deflection Calculator: Shear and Moment Diagrams",
                      tag="Beams, loads you can drag, and the bending stress.", accent="#2f6690", dark="#22496a", tint="#e1edf6", src="materials", js_path="materials/js/materials.js",
                      desc="Free bending stress and beam deflection calculator: simply supported, cantilever, fixed, propped and overhanging beams with point loads, spread loads and moments you drag along the beam. Live shear-force and bending-moment diagrams, the deflected shape, σ = Mc/I for I-beams, channels, tubes and rectangles, safety factor and the L/360 check. SI and US units.",
                      js_v="13", vars={"VIEWS": "bending,table", "PAGE": "bending", "SEO": "@seo/bending-stress-calculator.html"}, brand=MAT_BRAND, tab=4, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    # Lüders Band Simulator (2026-11-10, mes.fm/luders-bands): 6th page of the materials brand but its OWN source (tool_apps_src/luders-bands: lib.js = MESLuders, a slice model of a
    # flat tensile bar with pinned / front / hardened states and the machine as a series spring; tests node tool_apps_src/luders-bands-tests.js). photos.html = licensed real photos.
    "luders-bands": dict(title="Lüders Band Simulator", page_title="Lüders Bands: Simulator and Explanation (Yield Point, Plateau, Stretcher Strains)",
                      tag="Watch a yield band run along a steel bar.", accent="#2f6690", dark="#22496a", tint="#e1edf6",
                      desc="Free interactive Lüders band simulator: pull a mild steel bar and watch the yield band form at the shoulder and run along the bar at 55° while the force stays flat. Upper and lower yield, the Lüders plateau, band speed, machine stiffness, notches, strain ageing and bake hardening, real photos and the full explanation.",
                      js_v="11", share_img="luders-bands/img/logo-big.png", vars={"PHOTOS": "@photos.html", "SEO": "@seo.html"}, brand=MAT_BRAND, tab=5, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    # Voids & Ductile Fracture Simulator (2026-11-18, mes.fm/ductile-fracture-simulator): 7th page of the materials brand, OWN source (tool_apps_src/ductile-fracture-simulator:
    # lib.js = MESVoid = GTN porous plasticity (growth, nucleation, shear term, coalescence) + a necking round bar with Bridgman triaxiality, crack from the centre, cup and cone,
    # dimples; tests node tool_apps_src/ductile-fracture-simulator-tests.js). Based on Cornell's "How and When Metals Fail" video (EeiwCbtJWyI).
    "ductile-fracture-simulator": dict(title="Voids & Ductile Fracture Simulator", page_title="Ductile Fracture Simulator: Voids in Metals, Necking and the Cup-and-Cone Fracture",
                      tag="Watch voids grow and link inside a metal until it breaks.", accent="#2f6690", dark="#22496a", tint="#e1edf6",
                      desc="Free interactive ductile fracture simulator: pull a copper or steel bar and watch the microscopic voids inside it grow and link into a crack that starts in the middle of the neck, then the cup-and-cone break and the dimpled fracture surface. Zoom in on one void, change the stress triaxiality and see when it fails (GTN model).",
                      js_v="1", share_img="ductile-fracture-simulator/img/logo-big.png", vars={"SEO": "@seo.html"}, brand=MAT_BRAND, tab=6, nav_extra=MAT_NAV_INFO, menu_extra=MAT_NAV_MENU),
    # Photoelectric Effect Simulator: light on a metal, electrons, stopping voltage, I-V and KE-vs-f graphs, and a "measure h" lab. lib.js node-tested (tool_apps_src/photoelectric-effect-tests.js). Normal-width page with the sidebar (Wide by default); opensearch.xml lets browsers add it as a search engine.
    "photoelectric-effect-simulator": dict(title="MES Photoelectric Effect Simulator", page_title="Photoelectric Effect Simulator",
                            tag="Light knocks electrons out of metal.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe",
                            desc="Free photoelectric effect simulator: change the metal, wavelength, intensity and voltage and watch electrons leave the surface. See the threshold frequency, stopping voltage, kinetic energy and current graphs, and measure Planck's constant from your own data.",
                            js_v="5"),
    # Sum of Integers & Series Calculator: 1..n, any range, k-th powers (Faulhaber, exact BigInt), odd / even, multiples, arithmetic / geometric series, Fibonacci, Sigma of a formula. lib.js node-tested (tool_apps_src/sum-of-integers-tests.js). Keyword aliases redirect in vercel.json.
    "sum-of-integers-calculator": dict(title="MES Sum of Integers Calculator", page_title="Sum of Integers, Squares & Series Calculator",
                            tag="Add up integers, squares, cubes and series.", accent="#7c3aed", dark="#5b21b6", tint="#f1eafe",
                            desc="Free sum of integers calculator: add 1 to n, any range, squares, cubes or any power, odd or even numbers, multiples, arithmetic and geometric series, Fibonacci numbers, or Σ of your own formula. Exact answers for huge numbers with the formula and worked steps.",
                            js_v="2"),
    # Infinite + Alternating Series Calculators (2026-12-27): one engine and one script for two pages (data-page on #sr picks the default view). lib.js = MESSeries (the verdict, from the
    # expansion of a_n for large n), steps.js = the worked solution in words. Tests: node tool_apps_src/infinite-series-calculator-tests.js. Bump js_v on both.
    "infinite-series-calculator": dict(title="MES Infinite Series Calculator", page_title="Infinite Series Calculator: Converge or Diverge?", doc_title="Infinite Series Calculator: Converge or Diverge? | MES",
                            tag="Does it converge? See why, step by step.", accent="#4338ca", dark="#3730a3", tint="#eef0fe",
                            desc="Free infinite series calculator: type the nth term and see whether the series converges absolutely, conditionally or diverges, which convergence test proves it, every step worked out, the sum when it is known and an interactive chart of the partial sums.",
                            meta_desc="Type a series and see if it converges or diverges, which test proves it, the steps, the sum and a chart of its partial sums. Free, with examples and lessons.",
                            js_v="1", js_parts=["steps.js"], faq_ld=True, pre_js=[CAS_JS[1], "/main_js/panel-view.js", "/main_js/select-search.js?v=2"], css_extra=["_cas.css"]),
    "alternating-series-calculator": dict(title="MES Alternating Series Calculator", page_title="Alternating Series Calculator with Steps & Error Bound", doc_title="Alternating Series Test Calculator with Steps | MES",
                            tag="Plus, minus, plus: where does it land?", accent="#4338ca", dark="#3730a3", tint="#eef0fe",
                            desc="Free alternating series calculator: runs the alternating series test step by step, tells absolute from conditional convergence, finds the sum, shows the error bound and how many terms you need, with a picture of the sum closing in hop by hop.",
                            meta_desc="Alternating series test with steps: absolute or conditional convergence, the sum, the error bound and how many terms you need, with a picture you can drag.",
                            src="infinite-series-calculator", content="content-alternating.html", js_path="infinite-series-calculator/js/infinite-series-calculator.js",
                            js_v="1", js_parts=["steps.js"], faq_ld=True, pre_js=[CAS_JS[1], "/main_js/panel-view.js", "/main_js/select-search.js?v=2"], css_extra=["_cas.css"]),
    # Prime Numbers (2026-11-10): checker + factorization (BigInt Miller-Rabin + Pollard rho), coprime / GCD / LCM with Venn + Euclid, animated sieve, Ulam / Sacks spiral,
    # primes in a range, nth prime, pi(x) chart. lib.js = MESPrime (node tests: tool_apps_src/primes-tests.js), app.js = UI.
    # Cryptography Lab (2026-11-13, mes.fm/cryptography; NOT /crypto = the Bitcoin/Hive hub): classical ciphers + cracking (frequency, IoC, Kasiski), textbook RSA step by step,
    # Diffie-Hellman (paint + numbers, baby-step giant-step), hashes (pure MD5 / SHA-256 + Web Crypto) with the avalanche picture, AES-256-GCM text / file encryption,
    # encoders and modular maths. lib.js = MESCrypto on top of MESPrime (lib_from primes); node tests: tool_apps_src/cryptography-tests.js.
    "cryptography": dict(title="MES Cryptography Lab", page_title="Cryptography Lab: Ciphers, RSA, Hashes & AES",
                   tag="Encrypt, decrypt and crack. See how it works.", accent="#166534", dark="#14532d", tint="#e7f5ec",
                   desc="Free cryptography tools in your browser: Caesar, Vigen\u00e8re, affine, Atbash and rail fence ciphers, crack secret messages with letter frequencies, build an RSA key from two primes step by step, Diffie-Hellman key exchange, MD5 and SHA-256 hashes, and real AES encryption with a password.",
                   meta_desc="Encrypt, decrypt and crack Caesar, Vigen\u00e8re and other ciphers, build RSA keys from primes step by step, try Diffie-Hellman, hashes and real AES password encryption.",
                   lib_from=["primes"], js_parts=CG_PARTS, nav_extra=CG_NAV_INFO, menu_extra=CG_NAV_MENU, js_v="5", pre_js=["/main_js/panel-view.js", "/main_js/split-view.js"]),
    # Quantum Cryptography + Quantum-Safe Website Checker (2026-11-13): sub-pages of the Cryptography Lab, same source folder and ONE served script
    # (cryptography/js/cryptography.js = MESPrime + MESCrypto + qlib.js (MESQC) + quantum.js + app.js); bump js_v on all three together.
    # qlib tests: tool_apps_src/quantum-cryptography-tests.js; the checker's server side is api/pq-check.js + api/_pq-tls.js (tests: tool_apps_src/quantum-safe-check-tests.js).
    "quantum-cryptography": dict(title="Quantum Cryptography", page_title="Quantum Cryptography & Post-Quantum Encryption",
                   tag="BB84, Shor, Grover and quantum-safe encryption.", accent="#166534", dark="#14532d", tint="#e7f5ec",
                   desc="Quantum cryptography and quantum computing, hands-on: send a key with photons (BB84) and catch an eavesdropper, watch Shor's algorithm factor a number and Grover's search find an answer, see which encryption is quantum-safe, and run real post-quantum ML-KEM (Kyber) and ML-DSA in your browser.",
                   meta_desc="Try quantum key distribution (BB84), Shor's and Grover's algorithms, check which encryption is quantum-safe, and run real post-quantum ML-KEM (Kyber) and ML-DSA in your browser.",
                   src="cryptography", content="content-quantum.html", js_path="cryptography/js/cryptography.js", lib_from=["primes"], js_parts=CG_PARTS,
                   brand=CG_BRAND, tab=1, nav_extra=CG_NAV_INFO, menu_extra=CG_NAV_MENU, share_img="quantum-cryptography/img/share.jpg", js_v="5"),
    "quantum-safe-check": dict(title="Quantum-Safe Website Checker", page_title="Is This Website Quantum-Safe? Post-Quantum TLS Checker",
                   tag="Does a site use post-quantum encryption?", accent="#166534", dark="#14532d", tint="#e7f5ec",
                   desc="Free quantum-safe website checker: paste one or more links and see if each site's HTTPS uses post-quantum encryption (X25519MLKEM768 with ML-KEM / Kyber), plus its TLS version, cipher and certificate, graded A to F, with how to switch your own server on.",
                   meta_desc="Is this website quantum-safe? Paste links to check if a site uses post-quantum TLS (X25519MLKEM768 / ML-KEM), plus TLS version, cipher and certificate. Free, A to F.",
                   src="cryptography", content="content-check.html", js_path="cryptography/js/cryptography.js", lib_from=["primes"], js_parts=CG_PARTS,
                   brand=CG_BRAND, tab=2, nav_extra=CG_NAV_INFO, menu_extra=CG_NAV_MENU, share_img="quantum-safe-check/img/share.jpg", js_v="5"),
    "primes": dict(title="MES Prime Numbers", page_title="Prime Number Checker, Factors, GCD & Sieve",
                   tag="Is it prime? Factors, divisors, coprime, sieve.", accent="#0e7c66", dark="#0b5e4e", tint="#e3f4ef",
                   desc="Free prime number checker: is it prime, its prime factorization with a factor tree, every divisor, coprime check with GCD and LCM, an animated Sieve of Eratosthenes, the Ulam prime spiral, primes in a range, the nth prime and the prime counting function. Works for huge numbers.",
                   meta_desc="Is it prime? Check any number, see its prime factors and divisors, test if numbers are coprime (GCD, LCM), watch the Sieve of Eratosthenes and the Ulam spiral.",
                   js_v="2"),
    # 3D Fluid Simulator: CPU stable-fluids solver in a 3D box (lib.js, node-tested: tool_apps_src/3d-fluid-simulator-tests.js) + WebGL2 ray-marched smoke with an orbit camera
    # (flat canvas fallback without WebGL2). Wide page like the 2D simulator (own Theatre button, no sidebar).
    "3d-fluid-simulator": dict(title="MES 3D Fluid Simulator", page_title="3D Fluid Simulator: Smoke and Non-Newtonian Fluids",
                            tag="Rotate real 3D smoke, rings and wakes.", accent="#0e7490", dark="#155e75", tint="#e0f4f8",
                            desc="A free 3D fluid simulator in your browser: a rising hot smoke plume, smoke ring cannon, colliding vortex rings, wind past a sphere and a smoke tank you can stir. The Navier-Stokes equations are solved live in 3D; rotate and zoom the smoke. Fill the box with a Newtonian or non-Newtonian fluid such as honey, paint, ketchup or oobleck.",
                            meta_desc="Free 3D fluid simulator: smoke plumes, vortex rings and wakes you can rotate, in Newtonian and non-Newtonian fluids from honey to ketchup and oobleck.",
                            js_v="6", js_parts=["../fluid-simulator/rheo.js", "../fluid-simulator/rheo-ui.js"], css_extra=["fluid-simulator/rheo.css"]),
    # Search Engines: type one search and open it in many engines (tabs, tiled windows or same tab); sets for censorship / SEO / privacy comparisons; own engines.
    # lib.js = engine table + URL builder (node-testable: tool_apps_src/search-engines-tests.js), app.js = UI. Wide page, no sidebar.
    # Reverse Image Search (2026-10-14): companion of search-engines. lib.js = engine table + URL builder (node tests: tool_apps_src/reverse-image-search-tests.js), app.js = UI.
    "reverse-image-search": dict(title="MES Reverse Image Search", page_title="Reverse Image Search",
                                 tag="One picture, every reverse image search.", accent="#4f46e5", dark="#3730a3", tint="#e8e7fb",
                                 desc="Free reverse image search on Google Lens, Bing, TinEye, Yandex, Baidu, SauceNAO and more at once: paste an image link or upload, drop or paste a picture, search just part of it, flip it, and open every site together. Private: your picture is never uploaded to mes.fm.",
                                 js_v="4",
                                 head_extra='<link rel="search" type="application/opensearchdescription+xml" title="MES Reverse Image Search" href="https://mes.fm/reverse-image-search/opensearch.xml" />'),
    "search-engines": dict(title="MES Search Engines", page_title="Search Engines",
                           tag="One search, every search engine.", accent="#c2410c", dark="#9a3412", tint="#fdeadf",
                           desc="Type your search once and open it in Google (.com, .ca, .co.uk and more), Bing, DuckDuckGo, Brave, Yandex and 60+ other search engines, AI assistants and video sites, in tabs or tiled windows. Compare results, check censorship and bias, and add your own engines.",
                           js_v="9",
                           head_extra='<link rel="search" type="application/opensearchdescription+xml" title="MES Search Engines" href="https://mes.fm/search-engines/opensearch.xml" />'),
    # Mortgage Calculator 2.0 (rewritten 2026-10-03 from the 2013-2018 jQuery page): lib.js = exact-cents maths + the country rules tables (CMHC, minimum down payment, stress test, SDLT;
    # node-testable: tool_apps_src/mortgagecalculator-tests.js), app.js = UI. Keeps ads; old /mortgagecalculator/s/<id> links still resolve via /api/share?calc=mc.
    "mortgagecalculator": dict(meta_desc="Free mortgage calculator for the US, Canada, UK and Australia: monthly payment, taxes, PMI or CMHC, affordability and amortization schedule.", share_img="mortgagecalculator/img/logo-big.png",
                  title="Mortgage Calculator", page_title="Mortgage Calculator",
                               tag="Payments, affordability and amortization for the US, Canada and UK.", accent="#0e7490", dark="#0a5568", tint="#e0f2f7",
                               desc="Free mortgage calculator for the US, Canada, UK and Australia: monthly payment with taxes, insurance, PMI or CMHC premium, how much house you can afford, full amortization schedule and charts, extra payments, bi-weekly and accelerated payments, and side-by-side comparison.",
                               js_v="3"),
    # Grade Calculator family nav (Home | Weighted Average | Midterm | Memes): GC_NAV_INFO / GC_NAV_MENU are defined above APPS.
    # Grade Calculator 2.0 (rewritten 2026-10-06 from the 2013 jQuery page; old js/calculatorffaf.js deleted): lib.js = maths + share encoding (node-testable:
    # tool_apps_src/gradecalculator-tests.js), app.js = UI (saved courses, assignments, what-if). Keeps ads. Old /gradecalculator/s/<id> links resolve via /api/share?calc=gc.
    "gradecalculator": dict(meta_desc="Free final grade calculator: what grade do you need on your final exam to pass or get an A? Type your current grade and the final's weight, or your assignments.", share_img="gradecalculator/img/share.jpg",
                            doc_title="Final Grade Calculator: What Do I Need on My Final? | MES", faq_ld=True,
                            howto=dict(name="How to calculate the grade you need on your final exam", steps=[
                                "Find your current grade in the course as a percentage.", "Find how much the final exam counts for (its weight in %).",
                                "Multiply your current grade by (100 - final weight) / 100: these are the points you already have.",
                                "Subtract them from the course grade you want, divide by the final's weight and multiply by 100."]),
                  title="Grade Calculator", page_title="Final Grade Calculator",
                            tag="What do you need on your final exam?", accent="#575fab", dark="#434a8a", tint="#e9eaf6",
                            desc="Free final grade calculator: find out what grade you need on your final exam to get the course grade you want. Enter your current grade or your assignments, save all your courses, try what-if scores and share your results to another device.",
                            pre_js=["/main_js/meter-drag.js?v=4", "/main_js/mes-ask.js?v=2"], js_v="11",
                            js_parts=["board-lib.js", "board.js"], css_extra=["gradecalculator/board.css"],   # class boards (api/grade-board.js)
                            nav_extra=GC_NAV_INFO,
                            menu_extra=GC_NAV_MENU),
    # Weighted Average Calculator 2.0 (rewritten 2026-10-06 from the 2013 jQuery page): lives at /weighted-average-calculator (the old URL is kept: ~2,300 views / 30 days) as a sub-page of the
    # Grade Calculator brand (brand + url + out + js_path options). lib.js = maths + share encoding (tests: tool_apps_src/weighted-average-tests.js), app.js = UI. Keeps ads.
    "weighted-average-calculator": dict(meta_desc="Free weighted average calculator: grades or marks with weights, credits or percentages give your weighted average, plain average and every step.", share_img="gradecalculator/img/weighted-average-share.jpg",
                            doc_title="Weighted Average Calculator: Grades, Marks & Credits | MES", faq_ld=True,
                            howto=dict(name="How to calculate a weighted average", steps=[
                                "Multiply each grade or mark by its weight (credits, credit points or its percentage of the course).", "Add up those products.",
                                "Add up the weights.", "Divide the first total by the second."]),
                  title="Weighted Average Calculator", page_title="Weighted Average Calculator",
                            tag="Average grades that count for different amounts.", accent="#575fab", dark="#434a8a", tint="#e9eaf6",
                            desc="Free weighted average calculator: enter grades with their weights, credits or percentages and get the weighted average, the plain average and a step-by-step table. Paste from a spreadsheet, save your list and open it on any device with a link.",
                            js_v="5", url="weighted-average-calculator", out="weighted-average-calculator.html",
                            js_path="gradecalculator/js/weighted-average-calculator.js", tab=1,
                            brand=dict(slug="gradecalculator", title="Grade Calculator", tag="What do you need on your final exam?"),
                            nav_extra=GC_NAV_INFO,
                            menu_extra=GC_NAV_MENU),
    # Midterm Grade Calculator (2026-12-06, /edits b3dd08932553: Search Console had "midterm grade calculator", "midterm calculator high school" ... ~1,250
    # impressions / 90 days landing on /gradecalculator): a sub-page of the Grade Calculator brand (brand + tab). lib.js = MT on top of the Grade Calculator's
    # GC (lib_from): what you need on the midterm, your grade after it (+ the final then needed), high school semester grade (Q1 + Q2 + midterm exam).
    # Tests: tool_apps_src/midterm-grade-calculator-tests.js. Keeps ads.
    "midterm-grade-calculator": dict(meta_desc="Free midterm grade calculator: what you need on your midterm, your grade after it, and high school semester grades from two quarters and a midterm exam.",
                            share_img="gradecalculator/img/share.jpg", lib_from=["gradecalculator"],
                            title="Midterm Grade Calculator", page_title="Midterm Grade Calculator",
                            tag="What do you need on your midterm?", accent="#575fab", dark="#434a8a", tint="#e9eaf6",
                            desc="Free midterm grade calculator: see what score you need on your midterm to keep the grade you want, what your grade becomes after the midterm (and what you will then need on the final), or work out a high school semester grade from two quarter grades and a midterm exam.",
                            pre_js=["/main_js/meter-drag.js?v=4", "/main_js/mes-ask.js?v=2"], js_v="8", doc_title="Midterm Grade Calculator: What Do I Need on My Midterm? | MES", faq_ld=True, tab=2,
                            howto=dict(name="How to calculate the grade you need on your midterm", steps=[
                                "Find your grade so far as a percentage.", "Find how much the midterm counts for (its weight in %).",
                                "Multiply your grade so far by (100 - midterm weight) / 100: these are the points you already have.",
                                "Subtract them from the grade you want, divide by the midterm's weight and multiply by 100."]),
                            brand=dict(slug="gradecalculator", title="Grade Calculator", tag="What do you need on your final exam?"),
                            nav_extra=GC_NAV_INFO, menu_extra=GC_NAV_MENU),
    # GPA Calculator 2.0 (rewritten 2026-10-06 from the 2013 jQuery page; old js/calculatorffaf.js deleted): letters or percentages (mixed) per course, 4.0 / 4.33 scales, honors / AP weighting, several terms +
    # prior GPA / credits for a cumulative GPA, "what GPA do I need next". lib.js = maths + share encoding (tests: tool_apps_src/gpa-tests.js). Keeps ads; old /gpacalculator/s/<id> links resolve via /api/share?calc=gpa.
    "gpacalculator": dict(meta_desc="Type your percentages (92 85 78) and get your GPA at once, on the 4.0, 4.33 or your school's own scale. Letter grades, credits, weighted and cumulative GPA too.", doc_title="GPA Calculator with Percentages or Letter Grades (4.0, 4.33) | MES", faq_ld=True, share_img="gpacalculator/img/share.jpg",
                  title="GPA Calculator", page_title="GPA Calculator with Percentages or Letter Grades",
                          tag="Grade point average, term by term.", accent="#5a812d", dark="#436022", tint="#edf3dc",
                          desc="Free GPA calculator for high school and college: type your percentages or letter grades and get your GPA on the 4.0, 4.33, 5.0 or 10-point scale (or your school's own). Charts of your grades, weighted GPA for honors and AP, a cumulative GPA across terms, a what-GPA-do-I-need-next planner, and links to save your work on any device.",
                          js_v="14",
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/cwa-calculator'>CWA</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/gpacalculator/tutorial'>Tutorial</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/gpacalculator/grade-point-average'>What is GPA?</a></li>",
                          menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/cwa-calculator\">CWA / WAM Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/tutorial\">Tutorial</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/grade-point-average\">What is GPA?</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/gpa-scale-4\">4.0 GPA Scale</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/gpa-scale-433\">4.33 GPA Scale</a></li>"),
    # CWA / WAM Calculator (2026-12-03, /edits 161ea237d0b2: Search Console showed "cwa calculator" landing on the weighted-average page from AU / UK / Ghana): a sub-page of the
    # GPA Calculator brand (brand + tab). lib.js = maths, grade bands (AU HD-F, Melbourne H1-N, UK classes, Ghana classes), planner, share encoding (tests: tool_apps_src/cwa-tests.js). Keeps ads.
    "cwa-calculator": dict(meta_desc="Free CWA / WAM calculator: enter your marks and credit points to get your credit weighted average, grade band and the marks you need next.", share_img="gpacalculator/img/share.jpg",
                  title="CWA Calculator", page_title="CWA / WAM Calculator",
                          tag="Credit weighted average of your marks.", accent="#5a812d", dark="#436022", tint="#edf3dc",
                          desc="Free CWA calculator (credit weighted average, also called WAM): enter each course's mark out of 100 and its credit points to get your CWA, its grade band (HD, D, CR, P on Australian scales, or UK and Ghana classes), charts, and the average mark you need in your remaining courses to reach a target.",
                          js_v="2", doc_title="CWA Calculator (WAM): Credit Weighted Average | MES", tab=1, brand=dict(slug="gpacalculator", title="GPA Calculator", tag="Grade point average, term by term."),
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/cwa-calculator'>CWA</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/gpacalculator/tutorial'>Tutorial</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/gpacalculator/grade-point-average'>What is GPA?</a></li>",
                          menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/cwa-calculator\">CWA / WAM Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/tutorial\">Tutorial</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/grade-point-average\">What is GPA?</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/gpa-scale-4\">4.0 GPA Scale</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/gpacalculator/gpa-scale-433\">4.33 GPA Scale</a></li>"),
    # BMI Calculator 2.0 (rewritten 2026-10-06 from the 2013 jQuery page; old js/calculatorffaf.js deleted; the folder's chart / formula / what-is-BMI / health-tips / memes / sports pages are untouched):
    # kg / cm are the truth with both unit systems mirrored, WHO or Asian cut-offs, healthy range, gain / lose to normal, BMI Prime, Ponderal Index, gauge, saved measurements with a BMI-over-time chart.
    # lib.js = maths + share encoding (tests: tool_apps_src/bmi-tests.js). Keeps ads; old /bmicalculator/s/<id> links resolve via /api/share?calc=bmi.
    "bmicalculator": dict(meta_desc="Free BMI calculator for adults in kg/cm or lb/ft/in: your body mass index, WHO or Asian category, healthy weight for your height and a BMI chart.", share_img="bmicalculator/img/share.jpg",
                          doc_title="BMI Calculator: Body Mass Index for Adults (kg or lb) | MES", faq_ld=True,
                  title="BMI Calculator", page_title="BMI Calculator",
                          tag="Body mass index, healthy weight range and progress.", accent="#b3529d", dark="#8a3d79", tint="#f8e2ed",
                          desc="Free BMI calculator: enter your weight and height in kg/cm or lb/ft/in to get your body mass index, your category, your healthy weight range and how much to gain or lose. WHO or Asian cut-offs, a gauge, and saved measurements with a BMI-over-time chart.",
                          js_v="20", js_parts=["i18n.js", "track.js"], css_extra=["bmicalculator/track.css"],
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-tracker'>BMI Tracker</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-calculator-kids'>Kids &amp; Teens</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/health-tips'>Health Tips</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/memes'>Memes</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/body-mass-index'>What is BMI?</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/bmi-chart'>BMI Chart</a></li>",
                          menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-tracker\">BMI Tracker</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-calculator-kids\">BMI for Kids &amp; Teens</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/health-tips\">Health Tips</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/memes\">Memes</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/body-mass-index\">What is BMI?</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-chart\">BMI Chart</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-formula\">BMI Formula</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/sports\">Sports Articles</a></li>"),
    # BMI Tracker (2026-12-29): the BMI Calculator's weight / BMI diary (bmicalculator/track.js + track.css + lib.js) on a page of its own, for "bmi tracker" searches. Same localStorage as the calculator.
    "bmi-tracker": dict(title="BMI Tracker", page_title="BMI Tracker: Weight and BMI Log with Chart and Calendar",
                          doc_title="BMI Tracker: Free Weight and BMI Log, Chart and Calendar | MES",
                          tag="Your weight and BMI over time, on your own device.", accent="#b3529d", dark="#8a3d79", tint="#f8e2ed",
                          desc="Free BMI tracker: log your weight in kg or lb and see your BMI over time on a chart and a calendar, with a goal and your trend. Private: the diary stays in your browser. Opens and saves CSV for Excel.",
                          meta_desc="Free BMI tracker without an account: log your weight in kg or lb, see your BMI on a chart and calendar, set a goal, save to Excel. Stays on your device.",
                          share_img="bmicalculator/img/share.jpg", lib_from=["bmicalculator"], js_parts=["../bmicalculator/track.js"], css_extra=["bmicalculator/track.css"], js_v="3", tab=1, faq_ld=True,
                          brand=dict(slug="bmicalculator", title="BMI Calculator", tag="Body mass index, healthy weight range and progress."),
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-tracker'>BMI Tracker</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-calculator-kids'>Kids &amp; Teens</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/health-tips'>Health Tips</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/memes'>Memes</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/body-mass-index'>What is BMI?</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/bmi-chart'>BMI Chart</a></li>",
                          menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-tracker\">BMI Tracker</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-calculator-kids\">BMI for Kids &amp; Teens</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/health-tips\">Health Tips</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/memes\">Memes</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/body-mass-index\">What is BMI?</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-chart\">BMI Chart</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-formula\">BMI Formula</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/sports\">Sports Articles</a></li>"),
    # BMI Calculator for Kids and Teens (2026-10-27): BMI-for-age percentiles from the CDC 2000 growth charts (LMS, data.js from build_cdc_bmi_data.py) + the CDC 2022 extended
    # percentiles above the 95th and severe obesity (>= 120% of the 95th). A sub-page of the BMI Calculator brand. lib.js = KB (tests: node tool_apps_src/bmi-kids-tests.js). Keeps ads.
    "bmi-calculator-kids": dict(title="BMI Calculator for Kids and Teens", page_title="BMI Calculator for Kids and Teens (BMI-for-Age Percentile)",
                          tag="BMI-for-age percentile on the CDC growth charts, ages 2 to 19.", accent="#b3529d", dark="#8a3d79", tint="#f8e2ed",
                          desc="Free BMI calculator for children and teens aged 2 to 19: enter age, sex, weight and height in kg/cm or lb/ft/in to get the BMI-for-age percentile and CDC category (underweight, healthy weight, overweight, obesity, severe obesity), on an interactive CDC growth chart.",
                          meta_desc="Free BMI calculator for kids and teens (ages 2-19): BMI-for-age percentile and CDC category on an interactive growth chart, in kg/cm or lb/ft/in.",
                          share_img="bmicalculator/img/share.jpg", src="bmi-kids", js_parts=["data.js"], js_v="1", tab=1,
                          brand=dict(slug="bmicalculator", title="BMI Calculator", tag="Body mass index, healthy weight range and progress."),
                          nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-tracker'>BMI Tracker</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmi-calculator-kids'>Kids &amp; Teens</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/health-tips'>Health Tips</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/memes'>Memes</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/body-mass-index'>What is BMI?</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/bmicalculator/bmi-chart'>BMI Chart</a></li>",
                          menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-tracker\">BMI Tracker</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmi-calculator-kids\">BMI for Kids &amp; Teens</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/health-tips\">Health Tips</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/memes\">Memes</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/body-mass-index\">What is BMI?</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-chart\">BMI Chart</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/bmi-formula\">BMI Formula</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/bmicalculator/sports\">Sports Articles</a></li>"),
    # BMR Calculator (2026-10-14): basal metabolic rate + TDEE + calories for a goal. Mifflin-St Jeor / revised Harris-Benedict / Katch-McArdle / Cunningham, kg/cm mirrored with lb/ft/in,
    # activity levels, goal table with a safety floor, equation comparison. lib.js = maths (tests: tool_apps_src/bmr-calculator-tests.js). Share links are plain query strings; keeps ads.
    "bmr-calculator": dict(title="BMR Calculator", page_title="BMR Calculator: Basal Metabolic Rate and Daily Calories",
                           tag="How many calories your body burns each day.", accent="#237a35", dark="#1f6a2f", tint="#e3f4e6",
                           desc="Free BMR calculator: find your basal metabolic rate and daily calories (TDEE) from your age, sex, weight and height. Mifflin-St Jeor, Harris-Benedict, Katch-McArdle and Cunningham equations, calories to lose or gain weight, kcal and kJ, no sign-up.",
                           js_v="3"),
    # TDEE Calculator (2026-10-14): the BMR calculator's script and page in a TDEE-first mode (data-mode="tdee" on #br: hero leads with maintenance calories, own text in content-tdee.html).
    "tdee-calculator": dict(title="TDEE Calculator", page_title="TDEE Calculator: Maintenance Calories and Calories to Lose Weight",
                            tag="Your maintenance calories for any goal.", accent="#b45309", dark="#8a3f07", tint="#fbebd6",
                            desc="Free TDEE calculator: find your total daily energy expenditure (maintenance calories) from your age, sex, weight, height and activity, then see the calories to lose, maintain or gain weight, with a what-if slider and week-by-week projection.",
                            src="bmr-calculator", content="content-tdee.html", js_path="bmr-calculator/js/bmr-calculator.js", js_v="3"),
    # Body Fat Calculator (2026-10-14): U.S. Navy tape method + Deurenberg BMI estimate, ACE categories, fat / lean split, goal slider (lean mass held), hands the % to the BMR calculator.
    # lib.js = maths (tests: tool_apps_src/body-fat-calculator-tests.js). Keeps ads; share links are plain query strings.
    "body-fat-calculator": dict(title="Body Fat Calculator", page_title="Body Fat Calculator: U.S. Navy Method and BMI Estimate",
                                tag="Estimate your body fat percentage with a tape measure.", accent="#5b21b6", dark="#43188a", tint="#ede7fb",
                                desc="Free body fat calculator: estimate your body fat percentage with the U.S. Navy tape-measure method (neck, waist, hips) or the BMI method. See your category, fat and lean mass, set a body-fat goal, and send the result to the BMR calculator.",
                                js_v="1"),
    # Macro Calculator (2026-10-14): BMR (lib_from the BMR calculator) -> TDEE -> goal calories -> protein / carbs / fat grams by preset split or custom sliders, donut, per-meal table, protein g/kg check.
    # lib.js = MC (tests: tool_apps_src/macro-calculator-tests.js). Keeps ads; share links are plain query strings.
    "macro-calculator": dict(title="Macro Calculator", page_title="Macro Calculator: Daily Protein, Carbs and Fat for Your Goal",
                             tag="Protein, carbs and fat for your goal.", accent="#1f6a2f", dark="#154d21", tint="#e0f1e3",
                             desc="Free macro calculator: get your daily calories and grams of protein, carbs and fat for losing, maintaining or gaining weight. Pick a balanced, high-protein, low-carb or keto split or set your own, see it per meal, and check your protein per kg.",
                             js_v="2", lib_from=["bmr-calculator"]),
    # Ideal Weight Calculator (2026-10-14): Devine / Robinson / Miller / Hamwi + the healthy BMI band, range chart, ideal weight at every height. lib.js = IW (tests: tool_apps_src/ideal-weight-calculator-tests.js).
    "ideal-weight-calculator": dict(title="Ideal Weight Calculator", page_title="Ideal Weight Calculator: Devine, Robinson, Miller and Hamwi Formulas",
                                    tag="Four formulas and your healthy weight range.", accent="#0e7490", dark="#0a5668", tint="#dff1f6",
                                    desc="Free ideal weight calculator: enter your height and sex to see your ideal body weight by the Devine, Robinson, Miller and Hamwi formulas next to the healthy BMI range, with charts of where the formulas land and ideal weight at every height.",
                                    js_v="2"),
    # Water Intake Calculator (2026-10-14): 32 ml/kg + 12 ml/min of exercise + climate + pregnancy / breastfeeding, split bar, sip plan, a daily tracker (localStorage only) with a 14-day chart and streak. lib.js = WI (tests: tool_apps_src/water-intake-calculator-tests.js).
    "water-intake-calculator": dict(title="Water Intake Calculator", page_title="Water Intake Calculator: How Much Water Should I Drink a Day?",
                                    tag="Your daily water target, with a tracker.", accent="#0369a1", dark="#075985", tint="#e0f0fb",
                                    desc="Free water intake calculator: how much water to drink a day for your weight, exercise, climate, pregnancy or breastfeeding. See where the number comes from, get an hourly sip plan, and track today's drinks with a 14-day chart.",
                                    js_v="2"),
    # Heart Rate Zone / Waist-to-Hip Ratio / Running Pace / Protein Intake calculators (2026-10-14; lib.js tests: tool_apps_src/<slug>-tests.js). Keep ads; plain-query share links.
    "heart-rate-zone-calculator": dict(title="Heart Rate Zone Calculator", page_title="Heart Rate Zone Calculator: Max Heart Rate and Training Zones",
                                    tag="Your max heart rate and five training zones.", accent="#d9453b", dark="#a8332b", tint="#fbe4e1",
                                    desc="Free heart rate zone calculator: find your maximum heart rate (Tanaka, Fox, Gellish, HUNT or your own tested max) and your five training zones, with the Karvonen method if you know your resting heart rate. Zone chart, pulse counter and zones by age.",
                                    js_v="2"),
    "waist-to-hip-ratio-calculator": dict(title="Waist-to-Hip Ratio Calculator", page_title="Waist-to-Hip Ratio Calculator: WHR, Waist-to-Height and Body Shape",
                                       tag="Waist-to-hip, waist-to-height and body shape.", accent="#7c3a8a", dark="#5d2a69", tint="#f0e4f3",
                                       desc="Free waist-to-hip ratio calculator with WHO risk levels, plus waist-to-height ratio and waist size, apple or pear shape, gauges, and a what-if slider showing how a smaller waist changes your numbers.",
                                       js_v="1"),
    "pace-calculator": dict(title="Running Pace Calculator", page_title="Running Pace Calculator: Pace, Time, Distance, Splits and Race Predictor",
                         tag="Pace, time, distance and race splits.", accent="#0f7a5a", dark="#0a5b43", tint="#dcf2ea",
                         desc="Free running pace calculator: enter any two of distance, time and pace to get the third. Get km and mile paces, even, negative or positive splits with a chart, Riegel race time predictions for 5K to marathon, and treadmill speeds.",
                         js_v="2"),
    "protein-intake-calculator": dict(title="Protein Intake Calculator", page_title="Protein Intake Calculator: How Much Protein Per Day?",
                                   tag="How much protein you need a day.", accent="#a8452b", dark="#82331f", tint="#f7e3dc",
                                   desc="Free protein intake calculator: how many grams of protein per day for your weight and goal (muscle, fat loss, endurance, over 65, pregnancy). See your range against every goal, a per-meal spread, and build your day from common foods.",
                                   js_v="2"),
    # Calories Burned (MET compendium, 85 activities, activity builder with weekly total + 150-minute guideline bar) and Sleep Calculator (90-minute cycles, hypnogram, evening plan, naps, weekly sleep debt). 2026-10-14; tests: tool_apps_src/<slug>-tests.js.
    "calories-burned-calculator": dict(title="Calories Burned Calculator", page_title="Calories Burned Calculator: Walking, Running, Gym and 80+ Activities",
                                       tag="Calories burned by activity, per session and per week.", accent="#c2410c", dark="#8f2f08", tint="#fbe6d8",
                                       desc="Free calories burned calculator: pick from 80+ activities (walking, running, cycling, swimming, gym, sports, housework) and see calories burned for your weight using MET values. Build a weekly plan, see the 150-minute guideline, and how long to burn any number of calories.",
                                       js_v="2"),
    "sleep-calculator": dict(title="Sleep Calculator", page_title="Sleep Calculator: Best Bedtime and Wake-Up Time by Sleep Cycle",
                             tag="Wake up at the end of a sleep cycle.", accent="#3730a3", dark="#28237a", tint="#e6e5f8",
                             desc="Free sleep calculator: find the best bedtime for the time you need to wake up, or the best wake-up time if you go to bed now, using 90-minute sleep cycles. See your night's sleep stages, an evening plan, nap times and your weekly sleep debt.",
                             js_v="2"),
    # Relative Time Calculator (2026-11-07; tests: tool_apps_src/relative-time-calculator-tests.js): how long a span "feels" at another age (share of life / square-root / clock models) or as a share of another lifespan.
    "relative-time-calculator": dict(title="Relative Time Calculator", page_title="Relative Time Calculator: How Long Does an Hour Feel at Another Age?",
                             tag="An hour for a baby is how long for a grandparent?", accent="#6d28d9", dark="#521ea6", tint="#ede6fb",
                             desc="Free relative time calculator: see how long a span of time feels at another age. One hour for a 9-week-old baby is the same share of life as 16.9 days for a 70-year-old. Compare the share-of-life and square-root models, see how much of your felt life is behind you, and compare animal lifespans.",
                             nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/relative-speed-calculator'>Animal Speed &amp; Strength</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/relative-speed-calculator\">Relative Speed, Strength, Jump and Fall Calculator</a></li>",
                             js_v="1"),
    "relative-speed-calculator": dict(title="Relative Speed, Strength, Jump and Fall Calculator", page_title="Relative Speed and Strength Calculator: Animals Scaled to Human Size (Running, Flying, Jumps, Falls)",
                             tag="If a beetle were your size, how fast would it run?", accent="#6d28d9", dark="#521ea6", tint="#ede6fb",
                             desc="Free relative speed and strength calculator: turn an animal's speed into body lengths per second and scale it to human size (a tiger beetle's 2.5 m/s is about 790 km/h for a person), for runners, birds, insects and swimmers. Also how much animals lift for their weight (dung beetles, ants), how high they jump (fleas, squirrels, cats) and why mice and cats survive falls, with the fair square-cube and Froude comparisons.",
                             nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/relative-time-calculator'>Relative Time</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/relative-time-calculator\">Relative Time Calculator</a></li>",
                             js_v="2"),
    # One-Rep Max, Body Surface Area and Pregnancy / Breastfeeding Calorie calculators (2026-10-15; tests: tool_apps_src/<slug>-tests.js). The pregnancy page builds on the BMR calculator's lib (lib_from).
    "one-rep-max-calculator": dict(title="One-Rep Max Calculator", page_title="One-Rep Max (1RM) Calculator: 7 Formulas, Rep Chart, Plates and Strength Level",
                                   tag="Estimate your 1RM and load the bar.", accent="#b91c1c", dark="#8f1414", tint="#fbe1e1",
                                   desc="Free one-rep max calculator: enter the weight and reps of a hard set to estimate your 1RM with seven formulas (Epley, Brzycki, Lander and more). Get a rep and percentage chart, training zones, a plate loader for the barbell, and your strength level for squat, bench, deadlift and overhead press.",
                                   js_v="2"),
    "body-surface-area-calculator": dict(title="Body Surface Area Calculator", page_title="Body Surface Area (BSA) Calculator: Mosteller, Du Bois, Haycock and More",
                                         tag="BSA by ten formulas, plus clinical helpers.", accent="#0f766e", dark="#0a5750", tint="#dcf2ef",
                                         desc="Free body surface area (BSA) calculator for adults and children with ten formulas: Mosteller, Du Bois, Haycock, Gehan and George, Boyd and more. See them side by side, how BSA changes with weight, and quick helpers for dose by BSA, cardiac index and GFR.",
                                         js_v="1"),
    # Volume, Area & Surface Area calculator (2026-10-18; tests: node tool_apps_src/shapes-calculator-tests.js): 12 flat shapes + 15 solids, units, litres / gallons / acres, work-it-backwards.
    "shapes-calculator": dict(title="Volume, Area & Surface Area Calculator", page_title="Volume, Area and Surface Area Calculator: Cylinder, Sphere, Cone, Box and More",
                              tag="Volume, area and surface area of 27 shapes.", accent="#0f6cbd", dark="#0a4f8c", tint="#dcebf8",
                              desc="Free volume, area, surface area and perimeter calculator for 27 shapes: cube, box, cylinder, cone, sphere, pyramid, torus, circle, triangle, trapezoid and more. Shows every formula, converts to litres, gallons and acres, and works backwards from a target volume.",
                              js_v="9"),
    # Geometry & Angle Lab (2026-10-18; tests: node tool_apps_src/geometry-tests.js): drag triangles (similar triangles, circles, Euler line), parallel lines + transversal, circle theorems, angle types and polygon angles.
    "geometry": dict(title="Geometry & Angle Lab", page_title="Geometry Angle Calculator and Simulator: Triangles, Parallel Lines, Circles and Polygons",
                     tag="Drag shapes and watch the angles update.", accent="#6d3fd1", dark="#522ca3", tint="#ece4fb",
                     desc="Free interactive geometry lab: drag triangle corners to see angles, sides, area and similar triangles; explore parallel lines and transversals (corresponding, alternate, co-interior angles); test circle theorems; classify any angle and find polygon angle sums.",
                     js_v="3"),
    # Trigonometry Calculator (2026-10-18; tests: node tool_apps_src/trigonometry-tests.js): unit circle, six functions + exact values + inverses, triangle solver (SSS/SAS/ASA/AAS/SSA ambiguous, right triangles), sinusoid graphs, tables and identity checker.
    "trigonometry": dict(title="Trigonometry Calculator", page_title="Trigonometry Calculator: Unit Circle, Sin Cos Tan, Triangle Solver and Graphs",
                         tag="Unit circle, triangles, graphs and tables.", accent="#c2410c", dark="#9a3412", tint="#fbe6da",
                         desc="Free trigonometry calculator and simulator: drag the unit circle, get sin, cos, tan, csc, sec and cot with exact values, solve any triangle (SSS, SAS, ASA, AAS and the ambiguous SSA case), graph sinusoids, build trig tables and check identities.",
                         js_v="11"),
    "pregnancy-calorie-calculator": dict(title="Pregnancy Calorie Calculator", page_title="Pregnancy and Breastfeeding Calorie Calculator: Extra Calories and Weight Gain",
                                         tag="How many calories you need, week by week.", accent="#be185d", dark="#8f1146", tint="#fbe1ee",
                                         desc="Free pregnancy and breastfeeding calorie calculator: how many extra calories you need by trimester or baby's age, healthy weight gain by week for your BMI (with twins), a chart to plot your own weight, foods for the extra calories, and key nutrients.",
                                         js_v="1", lib_from=["bmr-calculator"]),
    # PDF Editor (2026-10-15, mes.fm/pdf; /pdf-editor, /edit-pdf, /sign-pdf ... redirect): open / sign / fill / annotate / redact / edit text / rearrange pages, all in the browser (pdf.js 3.11.174 + pdf-lib 1.17.1 from cdnjs, loaded on first open).
    # lib.js = PDM (pure: viewport maths, text wrapping and grouping, hit tests, stroke simplifying, history; tests: tool_apps_src/pdf-editor-tests.js), js_parts = core (model, rendering, history) + tools + sign + export. Wide page, always-dark workspace like the Photo Editor.
    "pdf": dict(title="MES PDF Editor", page_title="Free PDF Editor: Sign, Fill, Annotate, Redact and Edit PDFs Online",
                tag="Sign, fill in, annotate and redact PDFs in your browser.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                desc="Free online PDF editor and signer: add a typed, drawn or uploaded signature, fill in forms, draw and highlight, add comments, edit text, black out private details, and rotate, delete or reorder pages. Private: your PDF never leaves your browser.",
                js_v="47", src="pdf-editor", tab=1, head_extra='<link rel="manifest" href="/pdf/manifest.webmanifest"><meta name="theme-color" content="#a82a31">', nav_extra=PDF_NAV_INFO, menu_extra=PDF_NAV_MENU, home="/pdf-tools", js_parts=["core.js", "tools.js", "form.js", "sign.js", "outline.js", "export.js", "home.js", "openin.js", "find.js", "textsel.js", "tabs.js", "recent.js", "panes.js", "same.js"], pre_js=["/main_js/cloud-files.js?v=3", "/main_js/link-open.js?v=3", "/main_js/find-bar.js?v=1"]),
    # PDF Tools family (2026-10-15): one script (tool_apps_src/pdf-tools/app.js, helpers lib.js = PT, tests tool_apps_src/pdf-tools-tests.js) and one content template; data-mode on #pt picks merge / split / organize / images / toimg / compress, vars.SEO = seo/<mode>.html. Same brand as the PDF editor (slug pdf). pdf.js + pdf-lib from cdnjs on first use; ZIPs use MESImg (lib_from image-converter).
    "merge-pdf": dict(title="Merge PDF", page_title="Merge PDF: Combine PDF Files Online for Free", tag="Combine PDFs into one file.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free online PDF merger: combine two or more PDF files into a single document, put them in any order, and pick which pages to use from each. Private: your files never leave your browser. No sign-up, no watermark.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "merge", "SEO": "@seo/merge.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=2,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    "split-pdf": dict(title="Split PDF", page_title="Split PDF: Separate Pages or Extract a Page Range", tag="Split a PDF or extract pages.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free online PDF splitter: cut a PDF by page range, every N pages or into single pages, or extract just the pages you pick into a new PDF. Download the pieces separately or as a ZIP. Private, no upload, no watermark.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "split", "SEO": "@seo/split.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=3,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    "organize-pdf": dict(title="Organize PDF", page_title="Rotate, Delete and Rearrange PDF Pages Online", tag="Rotate, delete and reorder pages.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free online PDF page organizer: see every page as a thumbnail, drag pages into a new order, rotate, delete, duplicate or add blank pages, and save the new PDF. Private: your file never leaves your browser.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "organize", "SEO": "@seo/organize.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=4,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    "jpg-to-pdf": dict(title="JPG to PDF", page_title="JPG to PDF: Convert Images to a PDF Online", tag="Turn pictures into a PDF.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free JPG to PDF converter: turn JPG, PNG, WebP, GIF or BMP pictures into one PDF. Order and rotate the pictures, choose A4, Letter or same-size pages and a margin. Private: nothing is uploaded.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "images", "SEO": "@seo/images.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=5,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    "pdf-to-jpg": dict(title="PDF to JPG", page_title="PDF to JPG: Convert PDF Pages to Images Online", tag="Save PDF pages as pictures.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free PDF to JPG converter: save every page of a PDF, or only the pages you choose, as JPG or PNG images at 72 to 300 dpi, singly or in one ZIP. Private: your PDF stays in your browser.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "toimg", "SEO": "@seo/toimg.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=6,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    "compress-pdf": dict(title="Compress PDF", page_title="Compress PDF: Reduce PDF File Size Online", tag="Make a PDF smaller.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free online PDF compressor: shrink a large PDF to email or upload, with a light level that keeps text selectable and stronger levels that rebuild pages as pictures. See exactly how much smaller it gets. Private, no upload.",
                    src="pdf-tools", js_path="merge-pdf/js/merge-pdf.js", js_v="3", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2"], vars={"MODE": "compress", "SEO": "@seo/compress.html"},
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), own_logo=True, home="/pdf-tools", tab=7,
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    # Timer family (rewritten 2026-10-06): ONE script (tool_apps_src/timer/app.js) + one content template; each page sets which panels it shows (`vars.VIEWS`) and its own text (`vars.SEO` = seo/<slug>.html).
    # /timer shows countdown + stopwatch + alarm together by default (customizable: add Pomodoro / Interval / Date countdown, stacked or side by side, drag to reorder); the others are one big panel.
    # All use the Timer brand (logo, header, Home link) via `brand`; timer/img + timer/audio + the quote galleries stay in mes.fm/timer/. Tests: tool_apps_src/timer-tests.js.
    "timer": dict(meta_desc="Free online timer: countdown timer, stopwatch and alarm clock on one page, plus Pomodoro, interval and date countdowns. No sign-up.", share_img="timer/img/share.jpg",
                  title="Timer by MES", page_title="Timer", tag='Online timer, stopwatch, alarm clock and inspirational quotes!', accent="#a86706", dark="#7d4c04", tint="#fdf0dc",
                  desc='Free online timer: a countdown timer, stopwatch and alarm clock all on one page, plus Pomodoro, interval and date countdowns. Run several at once, auto-fitting side by side or stacked, drag to reorder, resize and fit to a small window, full screen, sounds you choose, messages read aloud when time is up, time in your browser tab. No sign-up.', pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  vars={"VIEWS": 'cd,sw,al', "CUSTOMIZE": "1", "SEO": "@seo/timer.html"},
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "countdown-timer": dict(meta_desc="Free online countdown timer: type a time or tap a preset, run several labelled timers at once, go full screen and pick your alarm sound.", share_img="timer/img/share.jpg",
                  title="Countdown Timer", page_title='Online Countdown Timer', tag='Count down anything, as many as you like.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free online countdown timer: type a time or press a preset, run several labelled timers at once, add a minute, go full screen and see the time left in your browser tab. Sounds you choose, a message read aloud when it ends, share links, no sign-up.', vars={"VIEWS": 'cd', "CUSTOMIZE": "0", "SEO": "@seo/countdown-timer.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=1,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "stopwatch": dict(meta_desc="Free online stopwatch with lap times to the hundredth of a second, fastest and slowest laps marked, full screen, and it keeps going on reload.", share_img="timer/img/share.jpg",
                  title="Stopwatch", page_title='Online Stopwatch', tag='A precise stopwatch with laps.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free online stopwatch with lap times: hundredths of a second, fastest and slowest laps marked, copy your laps, full screen, and it keeps counting if you reload the page or switch tabs. No sign-up.', vars={"VIEWS": 'sw', "CUSTOMIZE": "0", "SEO": "@seo/stopwatch.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=2,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "alarm-clock": dict(meta_desc="Free online alarm clock: set up to six labelled alarms, repeat daily, snooze and choose your sound. Rings in your browser. No sign-up.", share_img="timer/img/share.jpg",
                  title="Alarm Clock", page_title='Online Alarm Clock', tag='Set one or more alarms for any time of day.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free online alarm clock: set up to six alarms with labels, repeat daily, snooze, choose your sound and have your own message read aloud when it rings. Rings from your browser while the page is open. No sign-up.', vars={"VIEWS": 'al', "CUSTOMIZE": "0", "SEO": "@seo/alarm-clock.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=3,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "pomodoro-timer": dict(meta_desc="Free Pomodoro timer: 25-minute focus sessions with short and long breaks that start by themselves, adjustable lengths and a daily count.", share_img="timer/img/share.jpg",
                  title="Pomodoro Timer", page_title='Pomodoro Timer', tag='Focus in blocks, rest in between.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free Pomodoro timer: 25-minute focus sessions with short and long breaks that start automatically, a count of sessions finished today, adjustable lengths, the time in your browser tab and alerts. No sign-up.', vars={"VIEWS": 'po', "CUSTOMIZE": "0", "SEO": "@seo/pomodoro-timer.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=4,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "interval-timer": dict(meta_desc="Free interval timer for HIIT, Tabata and boxing: set work, rest and rounds, with a big WORK / REST display, beeps and a 3-2-1 countdown.", share_img="timer/img/share.jpg",
                  title="Interval Timer", page_title='Interval Timer for HIIT and Tabata', tag='Work, rest, repeat.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free interval timer for HIIT, Tabata, boxing and circuit workouts: set get-ready, work and rest times and rounds, big WORK and REST display, beep cues and a three-second countdown, full screen. No sign-up.', vars={"VIEWS": 'iv', "CUSTOMIZE": "0", "SEO": "@seo/interval-timer.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=5,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    "countdown-to-date": dict(meta_desc="Free countdown to a date: the days, hours, minutes and seconds until Christmas, a birthday, wedding, exam or any event, ticking live.", share_img="timer/img/share.jpg",
                  title="Countdown to a Date", page_title='Countdown to a Date', tag='Days, hours, minutes and seconds until your date.', accent="#a86706", dark="#7d4c04", tint="#fdf0dc", src="timer", js_path="timer/js/timer.js", pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="36",
                  desc='Free countdown to a date: see the days, hours, minutes and seconds until Christmas, a birthday, wedding, exam, holiday or any event, ticking live. Save up to 12 events, full-screen display, share links.', vars={"VIEWS": 'ev', "CUSTOMIZE": "0", "SEO": "@seo/countdown-to-date.html"},
                  brand=dict(slug="timer", title="Timer by MES", tag="Online timer, stopwatch, alarm clock and inspirational quotes!"), tab=6,
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-timer'>Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/stopwatch'>Stopwatch</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/alarm-clock'>Alarm</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/pomodoro-timer'>Pomodoro</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/interval-timer'>Interval</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/clock'>Clock</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer/inspirational-quotes'>Quotes</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-timer\">Countdown Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/stopwatch\">Stopwatch</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/alarm-clock\">Alarm Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/pomodoro-timer\">Pomodoro Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/interval-timer\">Interval Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Countdown to a Date</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/clock\">Clock</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer/inspirational-quotes\">Inspirational Quotes</a></li>"),
    # Clock (new 2026-10-06, mes.fm/clock; companion of the Timer): big digital / analog / both clock for any time zone, colour themes (incl. a red night mode), full screen with wake lock, up to eight
    # world clocks. lib.js = Intl-based zone maths (tests: tool_apps_src/clock-tests.js). Placeholder PIL logos until Grok art.
    # Enigma machine (new 2026-10-06, mes.fm/enigma; aliases /enigma-machine /enigma-simulator /enigma-decoder): simulator of the Enigma I, M3 and M4 (rotors I-VIII, Beta, Gamma, reflectors A/B/C and thin B/C, rings, plugboard, double step),
    # encode / decode (reciprocal), lampboard, signal-path table, and a crib search (start positions, optionally every rotor order). lib.js = pure maths (node tests: tool_apps_src/enigma-tests.js; checked against py-enigma on 270 random configs).
    "enigma": dict(title="MES Enigma Machine", page_title="Enigma Machine Simulator",
                   tag="Encode, decode and break Enigma messages.", accent="#8a5a14", dark="#5f3d0c", tint="#f6ecd9",
                   desc="Free online Enigma machine simulator: Enigma I, M3 and M4 with every rotor, ring setting, reflector and plugboard. Encode and decode messages, watch the signal path light the lamps, and use the crib search to find the settings of a coded message.",
                   js_v="2", pre_js=["/main_js/panel-view.js", "/main_js/split-view.js"]),
    "clock": dict(title="Clock by MES", page_title="Online Clock",
                  tag="A big, clean clock for any time zone.", accent="#2563a8", dark="#1c4a80", tint="#e3eefb",
                  desc="Free online clock: a big digital, analog or both clock for your location or any city, 12 or 24 hour, with colour themes including a red night mode, a full-screen display that keeps your screen awake, and world clocks for up to eight cities.",
                  js_v="5", pre_js=["/main_js/zone-fix.js?v=1"],
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer'>Timer</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li>",
                  menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer\">Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li>"),
    # Reminder (new 2026-10-21, mes.fm/reminder; aliases /remind /remindme /reminders /notify): share link for a livestream / event (the whole event is in the query string,
    # nothing stored on a server): countdown in the viewer's zone, Google / .ics (with alarms, weekly events keep the host's TZID) / Outlook.com buttons, and in-browser alerts
    # (notification + chime while a tab is open). lib.js = RM on top of the Clock's CK (lib_from); tests: tool_apps_src/reminder-tests.js. PIL placeholder logos until Grok art.
    # MES Translate + Image to Text (new 2026-10-24, mes.fm/translate and mes.fm/image-to-text; one source tool_apps_src/translate, one served script translate/js/translate.js;
    # data-mode on #tr: "translate" = text first, "ocr" = picture first). Engines: the browser's on-device Translator / LanguageDetector APIs (Chrome 138+), else MyMemory (online, keyless).
    # OCR = Tesseract.js 6.0.1 (jsDelivr) in the browser, PDFs via pdf.js 3.11.174. lib.js = MESTr (tests: node tool_apps_src/translate-tests.js). PIL placeholder logos until Grok art.
    "translate": dict(title="MES Translate", page_title="Translate Text and Pictures",
                      tag="Translate text, photos and PDFs, on your device when it can.", accent="#0b7285", dark="#085563", tint="#e0f3f6",
                      desc="Free translator for text, photos, screenshots and PDFs in about 85 languages. Chrome and Edge translate on your own device, so nothing is sent anywhere; other browsers use a free online service. Reads the text in pictures right in your browser.",
                      meta_desc="Free translator for text, photos and PDFs in 85 languages. Chrome and Edge translate on your device; pictures are read in your browser, never uploaded.",
                      js_v="34", pre_js=["/main_js/text-size.js?v=2", "/main_js/panel-view.js"], vars={"MODE": "translate", "SEO": "@seo/translate.html"},
                      nav_extra=TR_NAV_INFO, menu_extra=TR_NAV_MENU),
    "image-to-text": dict(title="Image to Text (OCR)", page_title="Image to Text: Free OCR in Your Browser",
                          tag="Copy the text out of photos, screenshots and PDFs.", accent="#0b7285", dark="#085563", tint="#e0f3f6", src="translate", js_path="translate/js/translate.js",
                          desc="Free image to text converter (OCR): drop a photo, screenshot, scan or PDF and copy its text, in about 80 languages. The picture is read right in your browser and never uploaded. Fix the text, save it as .txt or translate it.",
                          meta_desc="Free image to text (OCR): copy the text from photos, screenshots and scanned PDFs in 80 languages. Runs in your browser, nothing is uploaded.",
                          js_v="32", pre_js=["/main_js/text-size.js?v=2", "/main_js/panel-view.js"], vars={"MODE": "ocr", "SEO": "@seo/image-to-text.html"}, brand=TR_BRAND, tab=1, share_img="image-to-text/img/logo-big.png",
                          nav_extra=TR_NAV_INFO, menu_extra=TR_NAV_MENU),
    # MES Pronounce (new 2026-10-26, mes.fm/pronounce; aliases /pronunciation /how-to-pronounce /syllables /ipa ...): hear words and sentences in the device's accents,
    # syllables + stress + IPA + respelling from the CMU Pronouncing Dictionary (shards in mes.fm/pronounce/data/, build_pronounce_data.py), UK forms by hand,
    # recordings via dictionaryapi.dev (Wikimedia Commons). lib.js = MESPron (tests: node tool_apps_src/pronounce-tests.js) + the Speed Reader's SRLib (voices).
    "pronounce": dict(title="MES Pronounce", page_title="How to Pronounce: Hear Words, Syllables and IPA",
                      tag="Hear any word in different accents, with syllables, stress and IPA.", accent="#9d174d", dark="#6f1037", tint="#fbe7f0",
                      desc="Free pronunciation tool: type a word or sentence and hear it in US, UK, Australian, Indian, Irish and other accents. See its syllables with the stressed one bigger, IPA, an easy respelling, US and UK forms, real recordings, slow syllable-by-syllable playback and practice with your microphone.",
                      meta_desc="Hear how to pronounce any word in US, UK, Australian and other accents, with syllables, stress, IPA, an easy respelling and slow playback.",
                      js_v="2", lib_from=["speedreader"], pre_js=["/main_js/voice-picker.js?v=1"]),
    # MES Dictionary (2026-10-27, mes.fm/define; /define?w=word, also /define/<word> when vercel.json rewrites it): Wiktionary REST definitions + the page wikitext
    # (labels, synonyms / antonyms, etymology, forms, related terms, translations; CC BY-SA, credited), dictionaryapi.dev fallback, MES Pronounce's CMU data (lib_from),
    # read aloud, translate (MES Translate link), saved words + flashcards + quiz (localStorage mes-define:v1), word of the day (our list in lib.js), "On MES" cards
    # from the site search index (pre_js site-search.js). lib.js = MESDef; tests: node tool_apps_src/define-tests.js (recorded fixtures in define/fixtures/).
    # MES Bible (2026-12-15, /edits e3c12bf9f1c8): read + search six public-domain Bibles (KJV, BSB, WEB, ASV, YLT, Darby; data from build_bible_data.py in
    # mes.fm/bible/data), verses by topic (MESBible.TOPICS), verse study (every version, context, OpenBible.info cross references CC BY, notes, highlights),
    # listen, AI explain / find (MES AI's on-device model via ../ai/local.js, or mes.fm/ai?q=). ESV / NIV are linked out (copyrighted).
    # lib.js = MESBible (node: tool_apps_src/bible-tests.js). App: bible-app/ (fm.mes.bible).
    "bible": dict(title="MES Bible", page_title="Bible Search and Reader: Find Verses by Topic, Compare Versions",
                  tag="Search, read and study the Bible: verses by topic, every version, cross references, plain-English help.", accent="#7a3e12", dark="#5c2e0d", tint="#f8ede3",
                  desc="Free Bible search and reader: find verses by topic in your own words (verses about anxiety, forgiveness, money), look up any reference, search words or exact phrases, and read six versions side by side (KJV, BSB, WEB, ASV, YLT, Darby). Tap a verse for its context, cross references, every version and a plain-English explanation with AI. Listen, highlight, take notes. Works offline.",
                  meta_desc="Free Bible search: verses by topic in plain words, any reference, KJV, BSB, WEB and more side by side, cross references, context, AI plain-English help.",
                  js_v="5", lib_from=["ai"], js_parts=["../ai/local.js"], share_img="bible/img/share.jpg", nav_extra=BIB_NAV_INFO, menu_extra=BIB_NAV_MENU,
                  pre_js=["/main_js/select-search.js?v=2", "/main_js/panel-view.js", "/main_js/voice-picker.js?v=1", "/main_js/text-size.js?v=2"]),
    # The Tetragrammaton (2026-12-17, /edits 6d4df75eb730): article on the name YHWH (letters, I AM, LORD in small capitals, counts per version,
    # Yeshua = "YHWH saves"), a sub-page of the MES Bible brand. Its "try it" box uses MESBible.nameText (lib_from bible), the reader's own rules.
    "tetragrammaton": dict(title="The Name of God: the Tetragrammaton (YHWH)", page_title="The Tetragrammaton: YHWH, the Name of God, and Why Bibles Print LORD",
                  tag="YHWH, I AM, and the name of Jesus.", accent="#7a3e12", dark="#5c2e0d", tint="#f8ede3",
                  desc="The Tetragrammaton explained: the four Hebrew letters YHWH (yod he vav he), YHWH or YHVH, what the name means (I AM, Exodus 3:14), why most Bibles print LORD in small capitals, Jehovah and Yahweh, how many times the name appears (about 6,828 in the Hebrew Bible, counted in six English versions), and why Jesus (Yeshua) means YHWH saves.",
                  meta_desc="YHWH, the name of God: the four Hebrew letters, I AM, why Bibles print LORD, Yahweh vs Jehovah, how often it appears, and Jesus = Yeshua, YHWH saves.",
                  brand=dict(slug="bible", title="MES Bible", tag="Search, read and study the Bible: verses by topic, every version, cross references, plain-English help."), tab=1,
                  nav_extra=BIB_NAV_INFO, menu_extra=BIB_NAV_MENU, lib_from=["bible"], js_v="1", share_img="bible/img/share.jpg"),
    "define": dict(title="MES Dictionary", page_title="Dictionary: Define Any Word, Hear It, Translate It",
                   tag="Meanings, pronunciation, origins and translations of any English word.", accent="#1e5aa8", dark="#164580", tint="#e6effa",
                   desc="Free English dictionary: look up any word for its meanings, examples, synonyms and antonyms, where it comes from, its forms and its translations. Hear it said, read the definitions aloud, save words to your own list and learn them with flashcards and a quiz.",
                   meta_desc="Free English dictionary: meanings, examples, synonyms, etymology and translations of any word. Hear it, save it, and learn it with flashcards.",
                   js_v="2", lib_from=["speedreader", "pronounce"], pre_js=["/main_js/site-search.js?v=1"]),
    "reminder": dict(plain_header=True, title="Event Reminder", page_title="Livestream and Event Reminder",
                     tag="One link: a countdown and a calendar reminder in everyone's time zone.", accent="#b4235a", dark="#86183f", tint="#fbe6ee",
                     desc="Free event reminder link: make one link for a livestream, class or meeting and share it. Everyone who opens it sees a countdown and the time in their own time zone, and can add it to Google Calendar, Apple Calendar, Outlook or their phone with alerts, or get a browser notification that reads their own message aloud.",
                     pre_js=["/main_js/voice-picker.js?v=1", "/main_js/say-aloud.js?v=1", "/main_js/desktop-card.js?v=1"], js_v="17", lib_from=["clock"],
                     nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timezone'>Time Zones</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/timer'>Timer</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/calendar'>Calendar</a></li>",
                     menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timezone\">Time Zone Converter</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/timer\">Timer</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/calendar\">Calendar</a></li>"),
    # Workout Planner (2026-10-29, mes.fm/workout-planner): weekly plan with a rotating "Currently at" marker, training lists (checklists +
    # rotations), drag and drop, history / streak / heatmap, CSV + Excel import / export, share links. lib.js = MESWP (tests tool_apps_src/workout-planner-tests.js).
    "workout-planner": dict(title="MES Workout Planner", page_title="Workout Routine Planner",
                            tag="Plan your week, rotate your workouts, track your streak.", accent="#1d7a46", dark="#155c34", tint="#e2f3e8",
                            desc="Free workout routine planner: plan each day of your week with times and activities in your own categories, keep a Currently-at marker that moves to the next workout when you finish one, run training lists and rotations, drag and drop everything, log workouts and see your streak and calendar. Import from Excel, print, share as a link. No sign-up.",
                            meta_desc="Free workout routine planner: plan your week, rotate workouts with a Currently-at marker, drag and drop, track your streak, and import or export Excel.",
                            js_v="5", pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6"]),
    # Famous Birthdays (new 2026-10-21, mes.fm/birthday; aliases /birthdays /celebrity-birthdays /famous-birthdays /born-today ...): who shares your birthday, born today,
    # name search, filters (field / country / era / living), same date + same year + nearest. Data = mes.fm/birthday/data/MM.json + index.json from Wikidata (CC0),
    # written by build_birthdays.py (+ birthday_extras.json). lib.js = BD (helpers + loader; tests tool_apps_src/birthday-tests.js); Sun sign / Chinese animal from the
    # zodiac page's ZD (lib_from) on Astronomy Engine (pre_js). Bump nothing by hand: build_birthdays.py --apply updates BD's DATA_V cache-buster.
    "birthday": dict(title="MES Famous Birthdays", page_title="Famous Birthdays Today and on Any Day", doc_title="Famous Birthdays Today & Who Shares Yours | MES",
                     tag="Who was born on your day?", accent="#b45309", dark="#8a3f06", tint="#fdf0e1",
                     desc="See which famous people were born today, or on your birthday: actors, musicians, athletes, scientists and leaders, with photos, ages and zodiac signs. Pick any day, or search 12,000 people by name.",
                     meta_desc="Famous birthdays today: actors, musicians, athletes, scientists and leaders born on this day, with photos and ages. Pick any date to see who shares your birthday.",
                     js_v="7", faq_ld=True, vars={"YEAR": "@year.html", "PRELOAD": "@preload.html"}, pre_js=["/main_js/zone-fix.js?v=1", "/moon/js/astronomy.browser.min.js", "/main_js/panel-view.js"], lib_from=["clock", "zodiac", "birthday-personality"],
                     nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/zodiac'>Zodiac</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/calendar'>Calendar</a></li>",
                     menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/zodiac\">Zodiac &amp; Birth Chart</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/calendar\">Calendar</a></li>"),
    # Zodiac & Birth Chart (new 2026-10-21, mes.fm/zodiac; aliases /birth-chart /natal-chart /horoscope /star-sign ...): Sun / Moon / rising sign, planets in signs + retrograde,
    # whole-sign or equal houses, Moon phase, Chinese zodiac by Lunar New Year, SVG wheel, famous people with your day / Sun sign, compare with a celebrity.
    # lib.js = ZD (tropical, Astronomy Engine; tests tool_apps_src/zodiac-tests.js); people from the birthday data via BD (lib_from).
    "zodiac": dict(title="MES Zodiac & Birth Chart", page_title="Zodiac Sign and Birth Chart Calculator",
                   tag="Sun, Moon and rising sign, for fun.", accent="#6b3fa0", dark="#4e2c78", tint="#efe8f8",
                   desc="Free birth chart calculator: find your Sun sign, Moon sign and rising sign, where the planets were when you were born, the Moon phase and your Chinese zodiac animal, with a chart wheel. Compare your signs with famous people born on your day.",
                   js_v="6", pre_js=["/main_js/zone-fix.js?v=1", "/moon/js/astronomy.browser.min.js", "/main_js/panel-view.js"], lib_from=["clock", "birthday", "birthday-personality"],
                   nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/birthday'>Birthdays</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/moon'>Moon</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/solar-system-today'>Solar System</a></li>",
                   menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/birthday\">Famous Birthdays</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/moon\">Moon</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/solar-system-today\">Solar System Today</a></li>"),
    # Short Links (new 2026-10-06, mes.fm/go; aliases /redirects /short-links /shortlinks /urls): every redirect of vercel.json, categorized + searchable + a helper that writes the next line.
    # Data = mes.fm/go/redirects.json written by build_redirects_index.py (only `redirects`, never the private finance `rewrites`); notes in mes.fm/go/notes.json. Wide, ad-free, like Site Index.
    # Browser: recommended browser extensions / apps (moved from the "Recommended Browser Extensions" list of mes.fm/links). Static list, no app logic. Ad-free like /go.
    "browser": dict(tools_extra=EXT_TAB, title="MES Browser Extensions", page_title="Browser Extensions",
                    tag="Recommended browser extensions and apps.", accent="#2563a8", dark="#1a4a80", tint="#e3edf8",
                    desc="Recommended free browser extensions for Chrome, Brave and Edge: the MES Video Speed Controller, a volume booster, text to speech (read aloud) and a web page archiver, plus an Android reader app.",
                    js_v="3"),
    # Video Speed Controller: download + install page of MES's own browser extension (source in mes.fm/videospeed/extension/, zipped by
    # build_video_speed_extension.py; tests node tool_apps_src/videospeed-tests.js). app.js only fills in the version from the extension's manifest.
    "videospeed": dict(tools_extra=EXT_TAB, title="MES Video Speed Controller", page_title="Video Speed Controller",
                       tag="Play any video faster or slower.", accent="#d9480f", dark="#a8360a", tint="#fdece3",
                       desc="Free MES Video Speed Controller browser extension for Chrome, Brave and Edge: speed up or slow down any HTML5 video from 0.1x to 16x with keyboard shortcuts or an on-video control. Private, no tracking, with install steps.",
                       js_v="2"),
    # Read Aloud: download + install page of MES's own text-to-speech browser extension with on-page word highlighting (source in
    # mes.fm/read-aloud/extension/, zipped by build_read_aloud_extension.py, which also copies the Speed Reader's lib.js into it as srlib.js;
    # tests node tool_apps_src/read-aloud-tests.js). app.js only fills in the version from the extension's manifest.
    "read-aloud": dict(tools_extra=EXT_TAB, title="MES Read Aloud", page_title="Read Aloud",
                       tag="Listen to any page with the words highlighted.", accent="#15803d", dark="#105f2c", tint="#e3f4ea",
                       desc="Free MES Read Aloud browser extension for Chrome, Brave and Edge: reads any web page or selected text aloud and highlights the word and sentence being read, right on the page. Private, no tracking, setups for different voices and speeds.",
                       js_v="3"),
    # Dark Mode: download + install page of MES's own dark / light mode browser extension (source in mes.fm/dark-mode/extension/, zipped by
    # build_dark_mode_extension.py; tests node tool_apps_src/dark-mode-tests.js). app.js only fills in the version from the extension's manifest.
    "dark-mode": dict(tools_extra=EXT_TAB, title="MES Dark Mode", page_title="Dark Mode",
                      tag="Dark mode (or light mode) for any website.", accent="#4338ca", dark="#312e81", tint="#e9e8fb",
                      desc="Free MES Dark Mode browser extension for Chrome, Brave and Edge: dark mode for any website, or light mode for dark ones, with per-site control, a schedule, setups and brightness, sepia and contrast tweaks. Private, no tracking.",
                      js_v="3"),
    # Volume Booster / Text Size: download + install pages of MES's own browser extensions (sources in mes.fm/<slug>/extension/, zipped by
    # build_<name>_extension.py; tests node tool_apps_src/<name>-tests.js). app.js only fills in the version from the extension's manifest.
    "volume-booster": dict(tools_extra=EXT_TAB, title="MES Volume Booster", page_title="Volume Booster",
                           tag="Make quiet videos louder, up to 600%.", accent="#b45309", dark="#7c3a06", tint="#fdf0e1",
                           desc="Free MES Volume Booster browser extension for Chrome, Brave and Edge: make quiet videos (YouTube and more) louder than the site allows, up to 600%, with a soft limiter, presets, keyboard shortcuts and per-site memory. Private, no tracking.",
                           js_v="2"),
    "text-size": dict(tools_extra=EXT_TAB, title="MES Text Size", page_title="Text Size",
                      tag="Bigger or smaller text on any website.", accent="#0e7490", dark="#0b5568", tint="#e3f4f8",
                      desc="Free MES Text Size browser extension for Chrome, Brave and Edge: A- and A+ for any website, changing only the text (not pictures or layout), remembered per site, from 50% to 300%. Private, no tracking.",
                      js_v="2"),
    # Brave setup (2026-12-29): a checklist for hiding Brave's extras, with a drawn window; lib.js = the steps + Brave's own policy files.
    "brave-setup": dict(tools_extra=EXT_TAB, title="MES Setup for Brave", page_title="MES Setup for Brave",
                        tag="A quiet Brave browser in five minutes.", accent="#c2410c", dark="#8f2f08", tint="#fdeee5",
                        desc="Turn off Brave's extras step by step: wallet, Leo AI, VPN, Rewards, news and sponsored pictures. Tick each step and watch the browser window get cleaner, then add useful free extensions.",
                        js_v="1"),
    # Contact page (mes.fm/contact = contact.html, rebuilt 2026-10-25 from the 2016 classic page). The Zotabox form (embed in content.html,
    # widget zbwid-4d9973a2) still delivers the mail; /main_js/contact-prefill.js fills it from ?name=&email=&subject=&message= (used by the
    # rating row, the Android tester banners and the homepage suggestion link: keep that contract) and exposes window.MESContactFill for the
    # topic buttons. Assets live in contact-page/ (js_path, logo_from) so no contact/ folder sits beside contact.html. Ad-free, no sidebar.
    "contact": dict(no_sidebar=True, title="Contact MES", page_title="Contact Us",
                    tag="Questions, ideas and corrections: we read everything.", accent="#1a5fb4", dark="#134a8e", tint="#e6effa",
                    desc="Contact Math Easy Solutions (MES.fm) with questions, feedback, corrections or ideas for new math videos, calculators and tools.",
                    meta_desc="Contact Math Easy Solutions (MES.fm) with questions, feedback, corrections or ideas for new math videos, calculators and tools. We read every message.",
                    js_v="1", no_ads=True, url="contact", out="contact.html", js_path="contact-page/js/contact.js", logo_from="contact-page", no_comments=True, home="/", tab=3),
    "go": dict(no_sidebar=True, title="MES Short Links", page_title="Short Links",
               tag="Every mes.fm short link, searchable.", accent="#0e8a6a", dark="#0a6650", tint="#e0f4ee",
               desc="Every MES short link in one searchable list: mes.fm/pomodoro, mes.fm/physics-playlist and more. Filter by category or topic, copy any short link, and get the line for a new one.",
               js_v="1", no_ads=True),
    # Site Index: a page inventory + template audit of the whole of mes.fm. Data = mes.fm/site-index/pages.json written by build_site_index.py (fetched lazily by app.js);
    # app.js = dashboard, filterable / sortable table, group-by, URL tree, template gallery, CSV / Markdown export; tests: tool_apps_src/site-index-tests.py. Wide page, no sidebar, ad-free (an internal audit page).
    "site-index": dict(no_sidebar=True, title="MES Site Index", page_title="Site Index",
                       tag="Every page on mes.fm, by template.", accent="#1d6fa5", dark="#14507a", tint="#e3f0f8",
                       desc="Complete index of every page on mes.fm, classified by the template, shell and generator it uses, with feature flags and an audit of missing descriptions, share images, canonical tags and broken references. Search, filter, group, browse the URL tree and export to CSV.",
                       js_v="2", no_ads=True),
    # MES Ads: private money page (mes.fm/ads, behind the middleware.js password like /portfolio, noindex, no card anywhere): AdSense earnings vs
    # Google Ads spend per day / page / country / device / campaign + the "do ad visitors come back?" table (moved from /stats). Data = /api/earnings
    # (pushed daily by google-ads/ads-dashboard-gads-script.js and ads-dashboard-adsense-script.js) + /api/ads-returns. Script and logos live under
    # /earnings/ (js_path, logo_from): ad blockers block anything under /ads/. Wide, ad-free, no sidebar. Tests: tool_apps_src/earnings-tests.js.
    "ads": dict(title="MES Ads", page_title="Ads: Earnings vs Spend",
                tag="AdSense earnings vs Google Ads spend.", accent="#2e7d32", dark="#1b5e20", tint="#e8f5e9",
                desc="AdSense earnings against Google Ads spend per day, landing page, country, device and campaign, and whether ad visitors come back.",
                js_v="24", no_ads=True, js_path="earnings/js/earnings.js", logo_from="earnings",
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Search Console (private, mes.fm/search-console, behind the middleware.js password like /ads): Google Search Console
    # (pushed by google-ads/search-console-gsc-script.js -> api/search-console-ingest.js) + Bing Webmaster API (env BING_WEBMASTER_KEY),
    # read through api/search-console.js. AI search panel = console exports imported in the browser (lib.js = MESSCAI) -> api/search-console-ai.js.
    # Wide, ad-free, no sidebar, noindex. Tests: tool_apps_src/search-console-tests.js.
    "search-console": dict(title="MES Search Console", page_title="Search Console: Google and Bing Search Performance",
                tag="Google and Bing search clicks, impressions and positions.", accent="#1a73e8", dark="#1557b0", tint="#e8f0fe",
                desc="Private dashboard: Google Search Console and Bing Webmaster clicks, impressions, CTR and average position for mes.fm, by day, query, page, country and device.",
                js_v="13", no_ads=True,
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Dashboard (private, mes.fm/dashboard, behind the middleware.js password like /ads): stats, comments and notifications of @mes and
    # @mestruth on YouTube, Rumble, Odysee, BitChute, 3Speak and Hive, read by api/dashboard.js (one adapter per platform; optional env
    # YOUTUBE_API_KEY / ODYSEE_AUTH_TOKEN; daily history in Upstash). lib.js = MESDash, byte-identical copy at api/_dash-lib.js. Wide, ad-free,
    # no sidebar, noindex. Tests: tool_apps_src/dashboard-tests.js.
    # MES Edits (private, mes.fm/edits, behind the middleware.js password like /ads): the list of fixes and new-app ideas that used to live in
    # two Telegram groups. Data = api/edits.js (Upstash hash edits:items); rules in lib.js (MESEdits), byte-identical copy at api/_edits-lib.js.
    # JSON download / restore, encrypted Hive backup (MESHiveStore app "edits"), Telegram Desktop export import. Ad-free, no comments, noindex.
    # Tests: node tool_apps_src/edits-tests.js.
    "edits": dict(title="MES Edits", page_title="MES Edits: Fixes and New App Ideas",
                tag="Fixes and new app ideas, in one list.", accent="#b4234f", dark="#8a1a3c", tint="#fdeaf0",
                desc="Private list of fixes and new app ideas for mes.fm.",
                js_v="29", no_ads=True, no_comments=True,
                pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/select-search.js?v=3", "/main_js/panel-view.js"],
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Quality Control (private, mes.fm/qc, behind the middleware.js password like /edits; /edits 9a106775dba6): every page with dates, views,
    # checks and its edits. pages.json = build_qc_pages.py, checks + views = api/qc.js (lib.js copy at api/_qc-lib.js), edits = api/edits.js (list "qc").
    # Tests: node tool_apps_src/qc-tests.js. Notes: claude-notes/qc.md.
    "qc": dict(title="MES Quality Control", page_title="MES Quality Control: Every Page, Checked",
                tag="Every page, what was checked, and what is left to fix.", accent="#0b6b5d", dark="#084d43", tint="#e3f5f1",
                desc="Private list of every page on mes.fm with its dates, views, checks and edits.",
                js_v="6", no_ads=True, no_comments=True, logo_from="edits", lib_from=["edits"],
                pre_js=["/main_js/select-search.js?v=3", "/main_js/panel-view.js"],
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Stream Prep (private, mes.fm/stream-prep, behind the middleware.js password like /edits): the checklist ticked off before each
    # livestream, per channel (@mes / MES Truth): Days before / Day before / 1 hour before / Going live / After, editable lists (edits go into the
    # current stream AND the channel's list new streams start from), past streams, notes, JSON backup. localStorage only (mes-stream-prep:v1).
    # lib.js = MESStreamPrep (seed lists). Tests: node tool_apps_src/stream-prep-tests.js.
    "stream-prep": dict(title="MES Stream Prep", page_title="MES Stream Prep: Livestream Checklist",
                tag="Everything to switch before a livestream.", accent="#c0392b", dark="#962d22", tint="#fdecea",
                desc="Private checklist for MES livestreams: YouTube, Rumble, Odysee, X, 3Speak, BitChute, OBS and chat settings per channel.",
                js_v="5", no_ads=True, no_comments=True, logo_from="dashboard",
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES Polls owner page (private, mes.fm/polls-stats, behind the middleware.js password like /ads): polls made over time, votes, /polls page
    # views, question types, the reported / hidden queue (hide / unhide / keep / delete) and a searchable list of every kept poll, read from
    # api/polls-admin.js (index ZSET poll:all written by api/poll.js); Hive polls made with mes.fm from polls.hivehub.dev. lib.js = MESPollStats.
    # Wide, ad-free, no sidebar, noindex. Tests: node tool_apps_src/polls-stats-tests.js.
    "polls-stats": dict(title="MES Polls Stats", page_title="MES Polls Stats: Polls, Votes and Reports",
                tag="How people use MES Polls.", accent="#3b5bdb", dark="#2f4ac0", tint="#e7ecff",
                desc="Private page: polls made over time, votes, kinds of question, reported polls and every poll on MES Polls.",
                js_v="2", no_ads=True, no_comments=True, logo_from="polls",
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES HF32 Simulator (private, mes.fm/hf32-simulator, own login in middleware.js): Pixa hardfork 32 (PXS conversions need PXP) from the review PDF:
    # chain sliders, one account, five-account sandbox, exit run, November replay, feed, payouts. lib.js = MESHF32. Tests: node tool_apps_src/hf32-simulator-tests.js.
    "hf32-simulator": dict(title="MES HF32 Simulator", page_title="Pixa Hardfork 32 Simulator",
                tag="PXS conversions with PXP, in and out.", accent="#1f6fc4", dark="#17559a", tint="#e6f1fc",
                desc="Private simulator of Pixa hardfork 32: weekly power, debt ratio, leasing, conversions and payouts.",
                js_v="4", no_ads=True, no_comments=True, logo_from="crypto-explorer", pre_js=["/main_js/panel-view.js"],
                head_extra='<meta name="robots" content="noindex, nofollow"><script>document.documentElement.setAttribute("data-no-rating","")</script>' + PAGE3_HEAD),
    # MES Comments moderation (private, mes.fm/comments, behind the middleware.js password like /ads): mes.fm's own comments (api/comments.js,
    # site widget main_js/mes-comments.js) that replace FastComments, plus the earlier FastComments comments (main_js/comments-archive/, read-only;
    # build_comments_archive.py). Show / spam / remove / delete / reply as MES; hide or show an earlier comment. lib.js = MESCmt, byte-identical copy at
    # api/_comments-lib.js. Tests: node tool_apps_src/comments-tests.js.
    "comments": dict(title="MES Comments", page_title="MES Comments: Moderation",
                tag="Every comment on mes.fm, in one place.", accent="#1d6fa5", dark="#155a87", tint="#e7f1fa",
                desc="Private page: the comments people leave on mes.fm pages, with spam, remove, delete and reply.",
                js_v="2", no_ads=True, no_comments=True, logo_from="dashboard",
                pre_js=["/main_js/select-search.js?v=2"],
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    "dashboard": dict(title="MES Dashboard", page_title="MES Dashboard: Channels, Comments and Notifications",
                tag="Every MES channel in one place.", accent="#4f46e5", dark="#3730a3", tint="#eef2ff",
                desc="Private dashboard: followers, views, uploads, comments and notifications of the MES channels on YouTube, Rumble, Odysee, BitChute, 3Speak, Hive, Pixagram, Instagram and Substack.",
                js_v="10", no_ads=True, no_comments=True,
                head_extra='<meta name="robots" content="noindex, nofollow">' + PAGE3_HEAD),
    # MES App Installs (public, mes.fm/installs): installs of the MES mobile apps on iPhone (App Store Connect Sales and Trends) and Android
    # (Google Play installs CSVs in the developer's Cloud Storage bucket), read by api/installs.js (env APPSTORE_* / PLAY_*; lib.js = MESInst,
    # byte-identical copy at api/_installs-lib.js). Wide, Standard | Wide | Theatre without a sidebar like /ads, ad-free. Tests: tool_apps_src/installs-tests.js.
    "installs": dict(title="MES App Installs", page_title="MES App Installs: Phone, Mac and Windows Downloads",
                tag="How many people install the MES apps.", accent="#1d6fd1", dark="#1557b0", tint="#e8f0fe",
                desc="Live install numbers for the free MES apps on iPhone and Android by day, app, country, device and version, plus downloads of the Mac and Windows apps and users of the browser extensions.",
                js_v="17", no_ads=True, head_extra=PAGE3_HEAD),
    # How much do YouTubers make?: leaderboard of big channels with ESTIMATED ad revenue (companion of /youtubemoney, ad-free like it). Data = mes.fm/how-much-do-youtubers-make/data/channels.json
    # (update_youtuber_snapshot.py), live refresh = mes.fm/api/youtuber-stats.js; lib.js = maths + a copy of the calculator's RPM tables (node-testable:
    # tool_apps_src/how-much-do-youtubers-make-tests.js), app.js = UI. Wide page, no sidebar.
    "how-much-do-youtubers-make": dict(no_sidebar=True, title="How Much Do YouTubers Make?", page_title="How Much Do YouTubers Make?",
                                       tag="Estimated YouTube earnings of the biggest channels.", accent="#cc1f1f", dark="#9a1515", tint="#fbe9e9",
                                       desc="How much do YouTubers make? Estimated YouTube ad earnings per month and per year for 50+ of the biggest channels, from subscribers and recent views, by topic and viewer location. Sortable, searchable and clearly labelled estimates.",
                                       js_v="2", no_ads=True, tab=1,
                                       brand=dict(slug="youtubemoney", title="YouTube Money Calculator", tag="How much do YouTubers make?"),
                                       nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/how-much-do-youtubers-make'>Channels</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/youtubemoney/youtubers'>YouTubers</a></li>",
                                       menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/how-much-do-youtubers-make\">How much do YouTubers make? (channels)</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/youtubemoney/youtubers\">YouTuber earnings archive</a></li>"),
    # MES Document Scanner (2026-12-12, /edits 92cfd6f5b597): camera / photos -> paper edges found (biggest bright area -> max-area hull quad) -> homography flatten ->
    # looks (colour scan / greyscale / adaptive black & white / no shadows / photo, from the Naynawa scanner's paper-brightness field) + text straightening -> PDF (pdf-lib,
    # optional invisible OCR text via Tesseract.js 6.0.1), JPG / PNG / ZIP, text, Open in PDF Editor. lib.js = MESScan (node: tool_apps_src/scan-tests.js). Nothing uploaded.
    "scan": dict(title="MES Scanner", page_title="Document Scanner: Scan to PDF with Your Phone or Webcam",
                 tag="Scan documents to a clean PDF with your camera. Free, private, no watermark.", accent="#2563eb", dark="#1d4ed8", tint="#e8effd",
                 desc="Free online document scanner: scan pages with your phone or webcam, or use photos. It finds the paper's edges, flattens pages shot at an angle, straightens the text, removes shadows and makes clean colour, greyscale or black-and-white scans. Save a searchable PDF, pictures or the text. Everything runs on your device: nothing is uploaded.",
                 meta_desc="Free document scanner: scan pages to PDF with your phone or webcam. Auto edges, flatten, remove shadows, black and white, searchable text. Nothing uploaded.",
                 js_v="2", lib_from=["image-converter"], pre_js=["/main_js/link-open.js?v=2", "/main_js/cloud-files.js?v=3"], vars={"SEO": "@seo.html"}, tab=8,
                 nav_extra=PDF_NAV_INFO, menu_extra=PDF_NAV_MENU),
    "pdf-tools": dict(title="PDF Tools", page_title="Free PDF Tools: Edit, Merge, Split, Compress and Convert", tag="Free, private PDF tools.", accent="#d9363e", dark="#a82a31", tint="#fbe3e4",
                    desc="Free online PDF tools that run in your browser: edit and sign, merge, split, organize pages, compress, and convert PDFs to images and images to PDF. Private: files are never uploaded. No sign-up, no watermark.",
                    src="pdf-tools-hub", js_v="1",
                    brand=dict(slug="pdf", title="MES PDF Tools", tag="Edit, sign, merge, split and convert PDFs in your browser."), home="/pdf-tools",
                    nav_extra=PDF_NAV_INFO,
                    menu_extra=PDF_NAV_MENU),
    # MES Favourites: personal groups of page tiles (drag / copy / rename / fold), stored in localStorage, moved between devices by a link that contains the list.
    # Wide + ad-free like the Site Index; the page index and search engine come from /main_js/site-search.js (pre_js).
    # MES Kids hub + activities (ad-free; see KIDS_BRAND above). Rebuild all seven together and bump js_v on all of them when app.js / lib.js change.
    "kids": _kids("kids", "hub", "hub", "MES Kids", "MES Kids: Free Learning Games for Toddlers (No Ads)",
                  "Free talking flashcards for toddlers and young kids: animals with real animal sounds, ABC, shapes and colours, numbers and counting, with a gentle What's this? game. Big bright cards, kid-proof full screen, no ads, nothing uploaded.",
                  0, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-flashcards": _kids("kids-flashcards", "cards", "flashcards", "Kids Flashcards", "Flashcards for Toddlers: Talking Picture Cards (Free, No Ads)",
                  "Free talking flashcards for toddlers: big shuffled picture cards of animals, colours, shapes, food, things, vehicles and body parts that say each word aloud, plus a What's this? picture game. Swipe, kid-proof full screen, no ads.",
                  1, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-animal-sounds": _kids("kids-animal-sounds", "animals", "animals", "Animal Sounds for Kids", "Animal Sounds for Kids: Tap 45 Real Animal Sounds (Free, No Ads)",
                  "Animal sounds for toddlers and kids: tap 45 animals on a sound board to hear real recordings, from dog, cow and donkey to lion, elephant and whale. Farm, wild and bird groups, an animal alphabet, guessing games and cards to print. Free, no ads.",
                  2, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-abc": _kids("kids-abc", "abc", "abc", "ABC for Kids", "ABC Flashcards for Toddlers: Talking Alphabet A to Z (Free, No Ads)",
                  "Talking ABC flashcards for toddlers and preschoolers: every letter A to Z big, with a picture and word (A is for apple), said out loud, plus an animal alphabet with real sounds, a Find the letter game and alphabet flash cards to print. Free, no ads.",
                  3, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-shapes": _kids("kids-shapes", "shapes", "shapes", "Shapes and Colours for Kids", "Shapes and Colours for Toddlers: Talking Flashcards (Free, No Ads)",
                  "Learn shapes and colours: big bright talking cards of 12 shapes (circle, square, triangle, star, heart...) and 11 colours, with a Find the shape game for toddlers and preschoolers. Free, no ads, works on tablets.",
                  4, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-numbers": _kids("kids-numbers", "numbers", "numbers", "Numbers for Kids", "Numbers for Toddlers: Count 1 to 10 or 20 Out Loud (Free, No Ads)",
                  "Counting flashcards for toddlers and preschoolers: each number from 1 to 10 (or 20) big, with that many pictures to count, said and counted out loud, plus a Find the number game. Free, no ads.",
                  5, "#c2410c", "#9a3412", "#fff0e0"),
    # MES GTA 6 Hub (see GTA_BRAND above)
    "billiards": _bl("billiards", "", "MES Billiards", "Billiards: Play 8-Ball, 9-Ball and Snooker Free Online",
                "Free billiards with real physics: 8-ball, 9-ball, 10-ball and snooker against the computer at five levels, a friend on the same device, or online as a guest or on the Hive blockchain, plus practice racks and trick-shot challenges.", 0,
                "Play 8-ball, 9-ball, 10-ball and snooker free: real ball physics with spin, a computer at five levels, a friend, or online and on Hive. No download."),
    "8-ball": _bl("8-ball", "8", "MES 8-Ball Pool", "8-Ball Pool: Play Free Against the Computer or a Friend",
                "Play 8-ball pool free in your browser: break, take solids or stripes and pot the 8, with real spin and cushion physics, a computer opponent at five levels, two players on one device, or online and on Hive.", 1,
                "Play 8-ball pool free: solids or stripes, then the 8. Real spin and cushion physics, a computer at five levels, a friend, or online. No download."),
    "9-ball": _bl("9-ball", "9", "MES 9-Ball Pool", "9-Ball Pool: Play Free Online With Real Physics",
                "Play 9-ball pool free: hit the lowest ball first and pot the 9 to win, with real spin, combinations and cushion physics, against the computer, a friend or online. 10-ball is included too.", 2,
                "Play 9-ball (and 10-ball) free: hit the lowest ball first, pot the 9 to win. Real spin and physics, a computer at five levels, a friend or online."),
    "snooker": _bl("snooker", "S15", "MES Snooker", "Snooker: Play Free on a Full-Size 12-Foot Table",
                "Play snooker free on a full-size 12-foot table: reds and colours, breaks, fouls and the black ball finish, with real spin and cushion physics, against the computer, a friend or online. Six-red snooker included.", 3,
                "Play snooker free on a full-size table: reds, colours, breaks and fouls with real spin physics, against the computer, a friend or online. Six-red too."),
    "gta": _gta("gta", "hub", "MES GTA 6 Hub", "GTA 6 Hub: Map, Launch Times, Download Time and Stunt Jumps (Unofficial)",
                "Unofficial GTA 6 hub, now that the game is out: a players' map of Leonida for secrets and hidden gems, launch times around the world, a download time and storage calculator for the up-to-212 GB install, a stunt jump simulator with real car physics, and the latest GTA headlines.", 0,
                "GTA 6 is out: a players' map of Leonida, launch times around the world, download time and storage check, a real-physics stunt jump simulator and GTA news."),
    "gta-stunt-jump-simulator": _gta("gta-stunt-jump-simulator", "jump", "Stunt Jump Simulator", "Stunt Jump Simulator: Real Car Physics for Ramps, Gaps and Landings",
                "A free stunt jump simulator with real car physics: suspension, tyre grip, engine power and air drag. Jump cars, bikes and monster trucks over gaps and canyons, see airtime, rotation and landing g-force, and find the speed window for a clean landing.", 1,
                "Free stunt jump simulator with real car physics: ramps, gaps, canyons, airtime, rotation and landing g-force, plus the speed window for a clean landing."),
    "gta-6-countdown": _gta("gta-6-countdown", "countdown", "GTA 6 Is Out", "GTA 6 Is Out: Launch Times Around the World and How Long It Has Been Out",
                "GTA 6 came out on November 19, 2026: how long it has been out in your time zone, when it unlocked in 18 cities, the official unlock rules for PlayStation and Xbox, and what to know on launch day.", 2,
                "GTA 6 is out: how long since it unlocked where you are, launch times in 18 cities, PlayStation and Xbox unlock rules and launch-day facts."),
    "gta-6-download-time": _gta("gta-6-download-time", "download", "GTA 6 Download Time", "GTA 6 Download Time Calculator for PS5 and Xbox (212 GB)",
                "How long will GTA 6 take to download? Enter your internet speed to see the time for the up-to-212 GB install, when it finishes, and whether it fits on your PS5 or Xbox Series X|S.", 3,
                "How long does GTA 6 take to download? About 5 to 6 hours at 100 Mbps. Enter your speed for PS5, PS5 Slim, Pro, Xbox Series X or S, and check if it fits."),
    "gta-6-map": _gta("gta-6-map", "map", "GTA 6 Map", "GTA 6 Map: Secrets, Animals, Fishing Spots and Hidden Gems (Community Pins)",
                "A free community GTA 6 map of Leonida, redrawn on launch day from the real geography: click the map to pin a secret, a rare animal, a fishing spot, an Easter egg or a hidden gem, and vote other players' pins real or fake so the best finds rise to the top.", 4,
                "Community GTA 6 map: pin secrets, rare animals, fishing spots and hidden gems, and vote other players' finds real or fake. Free, no sign-up."),
    "gta-music": _gta("gta-music", "music", "GTA Radio & Music", "GTA Radio & Music: Copyright-Free GTA Albums, Trailers and Every Game's Stations",
                "Listen to music for GTA fans: Panda Beats' copyright-free Grand Theft Panda album made for GTA 6 on 3Speak, YouTube or Spotify, the songs in the GTA VI trailers, and the radio stations of every GTA game.", 5,
                "GTA music: the copyright-free Grand Theft Panda album made for GTA 6 (3Speak, YouTube, Spotify), the GTA VI trailer songs and every GTA game's radio stations."),
    "practice-tests": _pt("practice-tests", 0, "", "MES Practice Tests", "Free Math Practice Tests for Grades 3 to 10 + FSA Practice (Grade 4 and 7, B.C.)",
                  "Free practice tests: math for Grades 3, 5, 6 and 8, FSA-style numeracy and reading for B.C. Grades 4 and 7, and Grade 10 numeracy in the style of the Graduation Numeracy Assessment. New random questions every time, results by topic and every answer explained. No sign-up.", 0),
    "grade-3-math-practice-test": _pt("grade-3-math-practice-test", 3, "numeracy", "Grade 3 Math Practice Test", "Grade 3 Math Practice Test: Free, New Questions Every Time",
                  "Free Grade 3 math practice test: place value to 1 000, adding and subtracting, multiplication facts, sharing equally, fractions of a group, money, clocks and calendars, measuring and perimeter, shapes, skip counting, tally charts and pictographs. Easy to hard, worked answers.", 1),
    "fsa-grade-4-numeracy": _pt("fsa-grade-4-numeracy", 4, "numeracy", "Grade 4 Numeracy Practice Test", "Grade 4 Numeracy Practice Test (FSA Style): Free, New Questions Every Time",
                  "Free Grade 4 numeracy practice test in the style of B.C.'s FSA: place value, money and change, clocks and elapsed time, fractions, number lines, area, shapes, patterns and graphs. Random numbers every time, easy to hard, results by topic and worked answers.", 2),
    "fsa-grade-4-literacy": _pt("fsa-grade-4-literacy", 4, "literacy", "Grade 4 Literacy Practice Test", "Grade 4 Reading Practice Test (FSA Style Literacy): Free Passages and Questions",
                  "Free Grade 4 reading practice in the style of B.C.'s FSA literacy test: original stories, information texts, poems and notices with multiple-choice, choose-two, put-in-order and written questions. Results by skill and every answer explained.", 2),
    "grade-5-math-practice-test": _pt("grade-5-math-practice-test", 5, "numeracy", "Grade 5 Math Practice Test", "Grade 5 Math Practice Test: Free, New Questions Every Time",
                  "Free Grade 5 math practice test: large numbers and rounding, multiplying 2-digit numbers, long division, factors and primes, mixed numbers, decimals, money, elapsed time, volume, area, triangles, moving shapes on a grid, one-step equations, surveys and chance. Worked answers.", 3),
    "grade-6-math-practice-test": _pt("grade-6-math-practice-test", 6, "numeracy", "Grade 6 Math Practice Test", "Grade 6 Math Practice Test: Free, New Questions Every Time",
                  "Free Grade 6 math practice test: factors and multiples, order of operations, integers, multiplying and dividing decimals, percent, fractions of amounts, ratios and unit rates, expressions, angles, area, coordinates, 24-hour time, mean, median, mode and probability. Worked answers.", 4),
    "fsa-grade-7-numeracy": _pt("fsa-grade-7-numeracy", 7, "numeracy", "Grade 7 Numeracy Practice Test", "Grade 7 Numeracy Practice Test (FSA Style): Free, New Questions Every Time",
                  "Free Grade 7 numeracy practice test in the style of B.C.'s FSA: integers, order of operations, decimals, percent and sales tax, fractions, ratios and rates, equations, area, circles, angles, coordinates, statistics and probability. Worked answers, results by topic.", 5),
    "fsa-grade-7-literacy": _pt("fsa-grade-7-literacy", 7, "literacy", "Grade 7 Literacy Practice Test", "Grade 7 Reading Practice Test (FSA Style Literacy): Free Passages and Questions",
                  "Free Grade 7 reading practice in the style of B.C.'s FSA literacy test: original short stories, science articles, poems, a notice and an opinion letter with inference, theme, author's craft and written-response questions. Every answer explained.", 5),
    "grade-8-math-practice-test": _pt("grade-8-math-practice-test", 8, "numeracy", "Grade 8 Math Practice Test", "Grade 8 Math Practice Test: Free, New Questions Every Time",
                  "Free Grade 8 math practice test: squares and square roots, the Pythagorean theorem, multiplying and dividing fractions and integers, percent problems, two-step equations, linear relations and slope, surface area and volume, circles, angles, rates, statistics and probability.", 6),
    "grade-10-numeracy-practice-test": _pt("grade-10-numeracy-practice-test", 10, "numeracy", "Grade 10 Numeracy Practice Test", "Grade 10 Numeracy Practice Test (B.C. GNA Style): Free Real-Life Math",
                  "Free Grade 10 numeracy practice in the style of B.C.'s Graduation Numeracy Assessment: pay and overtime, sales tax and tips, interest, budgets, currency, better buys, maps and scale, percent change, unit conversions, volume, phone plans, travel time, right triangles, two-way tables and averages.", 7),
    "kids-math": _kids("kids-math", "math", "math", "Math for Kids", "Math Games for Kids Ages 2 to 7: Count, Add and Take Away (Free, No Ads)",
                  "Free talking math games for toddlers and young kids: count pictures, which has more, add and take away with pictures, before and after, sums to 20, skip counting and patterns. Pick ages 2-3, 4-5 or 6-7. No ads.",
                  6, "#c2410c", "#9a3412", "#fff0e0"),
    "kids-bible": _kids("kids-bible", "bible", "bible", "Bible Stories for Kids", "Bible Stories for Kids: Read Aloud With Pictures, Plus a Quiz (Free, No Ads)",
                  "Free Bible stories for kids, read aloud: Creation, Noah's ark, Joseph, baby Moses, David and Goliath, Jonah, Daniel and the lions, baby Jesus, the lost sheep and more, in simple words with big pictures, plus a gentle Bible quiz for ages 2 to 7. No ads.",
                  7, "#c2410c", "#9a3412", "#fff0e0"),
    "fav": dict(no_sidebar=True, title="MES Favourites", page_title="MES Favourites: Your Own Start Page and Bookmarks",
                tag="Your favourite MES pages, your way.", accent="#a15c07", dark="#7a4505", tint="#fdf0d8",
                desc="Make your own start page of favourite mes.fm calculators, tools and tutorials: search to add, drag tiles into groups, and take the list to another device with one link. Plus bookmarks of any website: bring in your browser's bookmarks and keep them in a folder on your computer, your own cloud, or encrypted on Hive.",
                js_v="7", js_parts=["bookmarks.js"], pre_js=["/main_js/site-search.js?v=1", "/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5"], no_ads=True),
    # MES Ratings (mes.fm/ratings): results of the "Rate this page" stars every public page carries (main_js/rating.js, loaded lazily by
    # site-search.js; votes = /api/rating, Upstash): Top rated (Bayesian average), Most rated, Recently rated, section chips, and a feedback box
    # that only sends by email / the contact form. Local preview falls back to ratings/data/sample.json. Wide, ad-free, no sidebar.
    # Tests: node tool_apps_src/rating-api-tests.js.
    # MES Premium (mes.fm/premium, 2026-10-30): no ads on mes.fm for 1 HBD a month, crypto only, no accounts. Hive Keychain login + a recurrent
    # transfer (or a one-time transfer) to @mes; /api/premium reads the chain; localStorage "mes-adfree" = {user, until} is respected by the AdSense
    # loaders (add_adfree_guard.py), aside.js and bottom-ad.js. Uses main_js/hive.js (MESHive). Ad-free, no sidebar. Tests: tool_apps_src/premium-api-tests.js.
    "premium": dict(title="MES Premium", page_title="Premium: No Ads on mes.fm for 1 HBD a Month",
                tag="No ads on mes.fm for 1 HBD a month, paid on Hive.", accent="#8a6508", dark="#6b4e06", tint="#fbf3dc",
                desc="Turn off every ad on mes.fm for 1 HBD a month: log in with Hive Keychain, subscribe with a Hive recurrent transfer or pay once, or pay about 1 USD of XRP a month or 12 USD of Bitcoin a year, and the site shows no ads in your browser. No account, no card, checked on the blockchain.",
                js_v="4", no_ads=True, pre_js=["/main_js/hive.js?v=2"], head_extra=PAGE3_HEAD),
    # MES Things I Use (2026-12-03, mes.fm/things-i-use): products the owner uses, short notes, Amazon Associates links. ONE data table = PRODUCTS + TAG
    # at the top of tool_apps_src/things-i-use/app.js (empty TAG = plain Amazon links; paste exact SiteStripe links into ca / us). Standard | Wide | Theatre, no sidebar.
    "things-i-use": dict(plain_header=True, no_sidebar=True, title="Things I Use", page_title="Things I Use: Products MES Recommends",
                tag="Things I actually use and like.", accent="#c2410c", dark="#9a3412", tint="#fff1e6",
                desc="The products MES uses every day: five-finger toe socks, cocoa powder, the gyroscopes from the MES Experiments videos, a Samsung curved monitor, a standing desk and more, each with a short note on why. Amazon.ca and Amazon.com links.",
                js_v="9", head_extra=PAGE3_HEAD),
    "ratings": dict(no_sidebar=True, title="MES Ratings", page_title="MES Ratings: Top Rated Pages and Feedback",
                tag="Top rated pages, by the people who use them.", accent="#b45309", dark="#8a3f07", tint="#fdf0dd",
                desc="The top rated, most rated and recently rated mes.fm calculators, tools and tutorials, from the Rate this page stars at the bottom of every page. Fair Bayesian ranking, filter by section, and send us feedback through the contact form.",
                js_v="4", no_ads=True),
    # MES Compressor: pictures (canvas re-encode, target size), PDFs (embedded JPEGs re-saved smaller with pdf-lib; Extreme = rasterise) and audio (decode -> MP3 with lamejs), all in the browser.
    # Decisions in lib.js (MESCmp, node tests tool_apps_src/compress-tests.js); /compress-pdf stays as the PDF-specific landing page. Video is not supported yet.
    # MES Word Viewer (2026-10-26, mes.fm/docx): .docx files as tabs, page layout view (docx-preview 0.4.1 in a shadow root), outline / find / info / comments / pictures, print / save as PDF,
    # Edit = mammoth 1.13.0 -> contentEditable, saved as a new .docx by lib.js (MESDocx.toDocxParts; node tests tool_apps_src/docx-tests.js). Nothing is uploaded.
    # MES Text Viewer (2026-11-12, mes.fm/text): txt / md / rtf / csv / json / html / logs / code in a Reading view (formatted: marked + DOMPurify, own RTF reader in lib.js)
    # or a Code view (line numbers, highlight.js 11.9.0). Opens files, drops, pastes, links (link-open.js), files handed over by /pdf, /docx and the MES Read Aloud extension. Tests: tool_apps_src/text-tests.js.
    "text": dict(title="MES Text Viewer", page_title="Text File Viewer: Open TXT, RTF, Markdown, CSV and Code Online",
                 tag="Open text, RTF, Markdown and code files in your browser.", accent="#0f766e", dark="#0b5a54", tint="#dff3f0",
                 desc="Free online text file viewer: open .txt, .md, .rtf, .csv, .json, .html, .log and code files in your browser. Read them laid out nicely (Markdown and RTF formatted, CSV as a table) or as code with line numbers and colours, read them aloud, change the font and size, edit and download. Private: nothing is uploaded.",
                 meta_desc="Free text file viewer: open TXT, RTF, Markdown, CSV, JSON and code files in a formatted reading view or a code view with line numbers. Read aloud, edit. No upload.",
                 js_v="38", pre_js=["/main_js/desktop-card.js?v=1", "/main_js/height-grip.js?v=2", "/main_js/cloud-files.js?v=3", "/main_js/link-open.js?v=3", "/main_js/text-size.js?v=2", "/main_js/find-bar.js?v=1", "/main_js/split-view.js", "/main_js/symbol-picker.js?v=1"]),
    # MES Notes (2026-12-07, mes.fm/notes): OneNote-style notebooks > sections > pages; text boxes anywhere, pen ink with pressure + hover dot,
    # pictures, embedded videos (YouTube / Vimeo / Odysee / Rumble), video files, LaTeX equations, PDF pages to write on; lasso, laser, undo.
    # Record the page (Region Capture) or any screen with mic + sound + camera circle. Import OneNote (Graph, Notes.Read), Word, PDF, files.
    # lib.js = MESNotes (node tests tool_apps_src/notes-tests.js); record.js / import.js are js_parts; IndexedDB "mes-notes".
    "notes": dict(title="MES Notes", page_title="Free Online Notebook: Type, Write with a Pen and Record Your Notes",
                  tag="Type, write with a pen, add videos and record lessons. Like OneNote, in your browser.", accent="#6d3fc4", dark="#4f2b93", tint="#efe8fb",
                  desc="Free OneNote-style notebook in your browser: notebooks, coloured sections and pages; click anywhere to type, write over it with a pen or tablet (pressure, highlighter, eraser, lasso, laser pointer), add pictures, YouTube and Vimeo videos, video files, PDFs and LaTeX equations. Record the page as a video while you write and talk: pause any time and mark sections, so a slip never means starting over. Import your OneNote notebooks, and keep everything in your own OneDrive, Dropbox or Google Drive. Private: nothing goes through mes.fm.",
                  meta_desc="Free OneNote-style notebook: type anywhere, write with a pen, add pictures and equations, record lessons as video, pause any time and redo only one part.",
                  js_v="65", nav_extra=NT_NAV_INFO, menu_extra=NT_NAV_MENU, lib_from=["image-converter", "screen-recorder", "calculator"], js_parts=["../size-control/size.js", "../photo-editor/fontcat.js", "recs.js", "../rec-check/check.js", "record.js", "history.js", "import.js"],
                  pre_js=["/main_js/desktop-card.js?v=1", "/main_js/cloud-files.js?v=4", "/main_js/panel-view.js", "/main_js/select-search.js?v=1", "/main_js/mini-player.js?v=2", "/main_js/num-step.js", "/main_js/math-keys.js?v=1", "/main_js/cmd-search.js?v=1", "/main_js/symbol-picker.js?v=1"]),
    # MES Notes Recordings (2026-12-21, mes.fm/notes-record): a sub-page of the MES Notes brand over the same IndexedDB "mes-notes" recordings. Search, filter,
    # sort, group, own order, multi-select, player with section jumps, open several in /video by id, download, delete (kept a day), storage left. The store itself =
    # tool_apps_src/notes/recs.js (MESNotesRecs, shared with /notes, /video, /record; tests: node tool_apps_src/notes-recs-tests.js).
    "notes-record": dict(title="MES Notes Recordings", page_title="Notes Recordings: Sort, Play and Send Your Lesson Videos to the Editor",
                  tag="All the videos you recorded in MES Notes.", accent="#6d3fc4", dark="#4f2b93", tint="#efe8fb",
                  desc="Every video you recorded in MES Notes on one page: search, sort and group them by notebook, section or page, put them in order, play them section by section, name the sections, and open one or many in the MES Video Editor with their section marks. Download or delete several at once and see how much more fits. Private: the videos stay in your browser.",
                  meta_desc="All your MES Notes recordings on one page: search, sort, play by section, put in order and open many in the Video Editor at once. Stays in your browser.",
                  brand=dict(slug="notes", title="MES Notes", tag="Type, write with a pen, add videos and record lessons."), tab=1, nav_extra=NT_NAV_INFO, menu_extra=NT_NAV_MENU,
                  js_v="6", lib_from=["screen-recorder"], js_parts=["../notes/recs.js"],
                  pre_js=["/main_js/cloud-files.js?v=3", "/main_js/panel-view.js", "/main_js/select-search.js?v=1", "/main_js/mini-player.js?v=2"]),
    "docx": dict(title="MES Word Viewer", page_title="DOCX Viewer and Editor: Open Word Documents Online, No Upload",
                 tag="Open, read and edit Word documents in your browser.", accent="#2b579a", dark="#1e3f73", tint="#e3ebf7",
                 desc="Free online DOCX viewer and editor: open Word documents in your browser with the real page layout, zoom, outline, search, word count, comments and tracked changes. Print or save as PDF, edit the text and download a new .docx, or save as HTML, Markdown or text. Private: nothing is uploaded.",
                 meta_desc="Free DOCX viewer and editor: open Word files with the real page layout, search, word count and comments, edit, then save as .docx, PDF, HTML or text. No upload.",
                 js_v="39", pre_js=["/main_js/desktop-card.js?v=1", "/main_js/height-grip.js?v=2", "/main_js/cloud-files.js?v=3", "/main_js/link-open.js?v=3", "/main_js/text-size.js?v=2", "/main_js/find-bar.js?v=1", "/main_js/omml.js?v=1", "/main_js/symbol-picker.js?v=1"]),
    # MES Spreadsheet Viewer & Editor (2026-10-30, mes.fm/excel): .xlsx / .xlsm / .xls / .ods / .csv / .tsv read and written by SheetJS CE 0.20.3 (Apache-2.0,
    # self-hosted in /main_js/sheetjs/0.20.3/, loaded on first open), virtualised grid, own formula engine + dependency recalc in lib.js (MESXL, node tests
    # tool_apps_src/excel-tests.js), sort / filter view, rows / columns / sheets, undo, print, recent files + autosave in IndexedDB "mes-excel". Nothing is uploaded.
    # 2026-11-01: ooxml.js (MESXLO) reads what SheetJS CE drops (styles + theme, tables, charts, pictures, freeze panes, conditional formatting) and grafts it back on save.
    "excel": dict(title="MES Spreadsheet Viewer", page_title="Excel Viewer and Editor: Open XLSX, XLS, ODS and CSV Files Online, No Upload",
                  tag="Open, view and edit spreadsheets in your browser.", accent="#1e7145", dark="#155a36", tint="#e1f1e7",
                  desc="Free online spreadsheet viewer and editor: open Excel files (.xlsx, .xlsm, .xls), LibreOffice .ods and CSV in your browser, with every sheet, number formats and formulas. Edit cells and simple formulas, find, sort and filter, add rows and columns, then save as .xlsx, .ods or CSV, or print to PDF. Fast with big files. Private: nothing is uploaded.",
                  meta_desc="Free spreadsheet viewer and editor: open Excel .xlsx / .xls, .ods and CSV files, edit cells and formulas, sort, filter, save as .xlsx or CSV. No upload.",
                  js_v="64", js_parts=["formulas.js", "edit.js", "ooxml.js", "parts.js", "pivot.js", "crypt.js"], pre_js=["/main_js/desktop-card.js?v=1", "/main_js/height-grip.js?v=2", "/main_js/cloud-files.js?v=3", "/main_js/cmd-search.js?v=1", "/main_js/symbol-picker.js?v=1"]),
    "compress": dict(title="MES Compressor", page_title="Compressor: Compress Images, PDFs and Audio Online",
                       tag="Make pictures, PDFs and audio smaller.", accent="#4338ca", dark="#3730a3", tint="#e8e9fb",
                       desc="Free online compressor for pictures, PDFs and audio: shrink JPG, PNG and WebP to a quality or file size you choose, make PDFs smaller while keeping text selectable, and save audio as smaller MP3s. Before and after preview, ZIP download. Private: nothing is uploaded.",
                       js_v="4", pre_js=["/main_js/tab-progress.js?v=1"], lib_from=["image-converter"]),
    # MES Video Compressor (2026-10-18): WebCodecs fast path (mp4box.js demux, VideoDecoder -> VideoEncoder, mp4-muxer / webm-muxer, optional File System Access streaming to disk),
    # real-time canvas + MediaRecorder fallback. Decisions in lib.js (MESVid, node tests tool_apps_src/compress-video-tests.js).
    # 2026-10-20: "Choose a quality" = constant quality (per-frame H.264 quantizer, size measured on a short probe of each video), 10 s key frames.
    "compress-video": dict(title="MES Video Compressor", page_title="Video Compressor: Make Videos Smaller Online, No Upload",
                       tag="Make videos smaller, privately.", accent="#0f766e", dark="#115e59", tint="#dcf5f1",
                       desc="Free online video compressor: shrink MP4 and MOV videos to a file size you choose (say 25 MB for email or chat) or a quality, lower the resolution and frame rate, and save as MP4 or WebM. Fast with your computer's own video encoder, a queue for several files, and nothing is uploaded.",
                       js_v="7", pre_js=["/main_js/tab-progress.js?v=1"]),
    # MES Video Converter (2026-10-28): any video -> MP4 (H.264 + AAC) for Camtasia etc. AVI + H.264 is remuxed by our own AVI reader (lib.js = MESConv, node tests
    # tool_apps_src/convert-video-tests.js; engine.js = MESConvEngine, shared with the MES Video Editor), everything else goes through ffmpeg.wasm (self-hosted
    # /main_js/ffmpeg/0.12.15/ + @ffmpeg/core 0.12.10 from jsDelivr, loaded on first use). lib_from image-converter for the ZIP writer.
    "convert-video": dict(title="MES Video Converter", page_title="Video Converter: AVI, MKV, WMV, MOV to MP4 Online, No Upload",
                       tag="Any video to MP4, privately.", accent="#4338ca", dark="#3730a3", tint="#e9e8fd",
                       desc="Free online video converter: turn AVI, MKV, WMV, FLV, MOV, WebM and MPG files into MP4 (H.264 + AAC) that Camtasia, Premiere and every phone can open. AVI screen recordings with H.264 are copied without re-encoding, so even big files take seconds. A queue for many files, ZIP or save to a folder, nothing is uploaded.",
                       js_v="3", pre_js=["/main_js/tab-progress.js?v=1"], js_parts=["engine.js"], lib_from=["image-converter"]),
    # MES Video Editor (2026-10-28): Camtasia-lite timeline editor. lib.js = MESVed (pure timeline maths, node tests tool_apps_src/video-tests.js); js_parts = the converter's
    # engine (imports any format: AVI + H.264 remux / ffmpeg.wasm), core (state, IndexedDB, media analysis, compositor), preview, timeline, export (WebCodecs + mp4-muxer).
    # Noise removal comes from window.MESDenoise (/main_js/denoise.js, written for mes.fm/audio). Normal page in the tools sidebar collection, always-dark workspace (--vd-*).
    # MES 3D Studio (2026-10-31): beginner 3D modeler for 3D printing. three.js 0.170.0 + addons and three-bvh-csg 0.0.17 via the page's import map (jsDelivr).
    # lib.js = MES3D (lengths, plate fit, watertight check, overhangs, filament, 2D shapes, 3MF, picture -> relief mesh; node tests tool_apps_src/3d-studio-tests.js), templates.js = ready-made models,
    # photo3d.js = Photo to 3D dialog (Depth Anything V2 Small + IS-Net via transformers.js, started by app.js).
    "3d-studio": dict(title="MES 3D Studio", page_title="Free Online 3D Modeler for 3D Printing: Make STL and 3MF Files",
                      tag="Build 3D models from shapes and print them. No sign-up.", accent="#2563eb", dark="#1d4ed8", tint="#e0ecff",
                      desc="Free online 3D modeling app for beginners and 3D printing: add boxes, cylinders, spheres, 3D text and more, cut holes, group shapes, revolve and extrude your own drawings, start from templates like a name keychain, phone stand or gear, check that it fits your printer and is watertight, estimate filament and cost, and export STL, 3MF, OBJ or GLB. Runs in your browser: nothing is uploaded.",
                      meta_desc="Free online 3D modeler for beginners: build models from shapes, holes and 3D text, check them for 3D printing and export STL or 3MF. Runs in your browser, nothing uploaded.",
                      js_v="11", js_parts=["templates.js", "photo3d.js"], lib_from=["image-converter"], pre_js=["/main_js/cloud-files.js?v=3"]),
    # MES 9/11 3D (2026-12-20, /edits bab03e8c099b): the WTC before / after 3D print models in one viewer (wipe, side by side, ghost, measure, heights),
    # photos of MES's prints and print-ready 3MF / STL downloads (+ "Open in 3D Studio"). Models are made by build_911_3d.py from the owner's
    # OneDrive "3D Model/LiDAR/Trade Files.zip"; lib.js = MES911 (node tool_apps_src/911-3d-tests.js). three.js via the page's import map.
    "911-3d": dict(title="MES 9/11 3D", page_title="9/11 WTC 3D Model: Before and After, LiDAR and 3D Print Files",
                   tag="The World Trade Center before and after 9/11 in 3D. Turn it, compare, measure and print it.", accent="#b91c1c", dark="#991b1b", tint="#fde8e8",
                   desc="Interactive 3D models of the World Trade Center before and after September 11, 2001: drag a wipe line between the before model and the October 1, 2001 LiDAR of Ground Zero, view them side by side or as a ghost, point at any building to see its height and measure distances. See photos of MES's 3D prints and download the 3MF and STL files to print the models yourself or open them in the MES 3D Studio.",
                   meta_desc="WTC before and after 9/11 in 3D: compare the twin towers with the Oct 1, 2001 LiDAR of Ground Zero, measure heights, see the 3D prints and download 3MF / STL files.",
                   js_v="8", share_img="911-3d/img/share.jpg", nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/911'>9/11 Truth</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/3d-studio'>3D Studio</a></li>",
                   menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/911\">MES 9/11 Truth</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/3d-studio\">MES 3D Studio</a></li>"),
    # MES Brick Builder (2026-11-10): 3D building-brick simulator with example builds, bridges and a simple strength test. lib = MESBrick (tests: node tool_apps_src/brick-builder-tests.js), examples in templates.js
    "brick-builder": dict(title="MES Brick Builder", page_title="Brick Builder: Build with 3D Bricks Online, Free", doc_title="Brick Builder: Build with Bricks Online in 3D, Free | MES", faq_ld=True,
                      tag="Build with virtual bricks in 3D. Test how strong your bridge is.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                      desc="Stack bricks in 3D, or follow a ready-made house, car, cat or dinosaur one glowing brick at a time. Then test how strong it is, share it or smash it. Free, no sign-up, nothing to install.",
                      meta_desc="Build with bricks online in 3D, free and without an account. Follow a house, car, cat or dinosaur one glowing brick at a time, test its strength, share it or smash it.",
                      js_v="9", js_parts=["templates.js", "crash.js"], vars={"START": "", "SEO": "@seo/builder.html"}, nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/brick-crash-test'>Crash test</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/brick-crash-test\">Brick Crash Test</a></li>"),
    "brick-crash-test": dict(title="MES Brick Crash Test", page_title="Brick Crash Test: Smash Your Brick Builds with a Truck, Wrecking Ball or Drop (Free 3D Simulator)", doc_title="Brick Crash Simulator: Smash Brick Builds in 3D, Free | MES", faq_ld=True,
                      tag="Build a car, pick a speed, smash it into a wall.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                      desc="Free 3D smash simulator for brick builds: ram your house or castle with a truck, swing a wrecking ball, drop it from high up or crash a brick car into a wall. Watch in slow motion which studs let go and how many pieces fly off.",
                      meta_desc="Crash test your brick builds in 3D: smash a car into a concrete wall, brick wall or another car at any speed and see in slow motion which studs let go.",
                      src="brick-builder", js_path="brick-builder/js/brick-builder.js", js_v="9", js_parts=["templates.js", "crash.js"], vars={"START": "crash", "SEO": "@seo/crash.html"},
                      brand=dict(slug="brick-builder", title="MES Brick Builder", tag="Build with virtual bricks in 3D."), tab=1, nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/brick-crash-test'>Crash test</a></li>", menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/brick-crash-test\">Brick Crash Test</a></li>"),
    "video": dict(title="MES Video Editor", page_title="Free Online Video Editor: Cut, Join, Add Titles, Clean Up Sound",
                       tag="Cut, join, add titles, clean up the sound. No upload.", accent="#be123c", dark="#9f1239", tint="#fde4ea",
                       desc="Free online video editor in your browser: put videos, sound and pictures on a multi-track timeline, trim and split clips, join many videos in order, add titles and overlays, cross-fade, remove background noise, even out the loudness and export MP4 up to 4K. Record your voice in sections and redo only the part that went wrong. Opens AVI, MKV, WMV and MOV too. Nothing is uploaded.",
                       js_v="132", pre_js=["/main_js/desktop-card.js?v=1", "/main_js/key-names.js?v=1", "/main_js/tab-progress.js?v=1", "/main_js/cloud-files.js?v=5", "/main_js/select-search.js?v=1", "/main_js/mic-pick.js?v=1", "/main_js/vfx.js?v=1", "/main_js/shader-art.js?v=1"], lib_from=["convert-video"], js_parts=["../convert-video/engine.js", "../notes/recs.js", "../rec-sections/sections.js", "footage-lib.js", "core.js", "preview.js", "timeline.js", "export.js", "footage.js"]),
    # MES Font Preview and Finder (2026-10-19): text in every font the browser really has (+ optional Google Fonts), effects, PNG / CSS export, compare, and a picture matcher. lib.js = MESFont (node tests tool_apps_src/fonts-tests.js).
    "fonts": dict(title="MES Font Preview and Finder", page_title="Font Preview: See Your Text in Every Font, and Find a Font from a Picture",
                  tag="See your text in every font.", accent="#7c2d92", dark="#5f2070", tint="#f3e5f8",
                  desc="Free online font previewer: type your text and see it in every font on your computer at once, with size, colour, shadow, outline, gradient and glow. Make marketing text, download a transparent PNG or copy the CSS, compare fonts side by side, and find a font from a picture. Private: nothing is uploaded.",
                  js_v="9", js_parts=["../photo-editor/fontcat.js"],
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/font-finder'>Font Finder</a></li>",
                  menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/font-finder\">Font Finder (from a picture)</a></li>"),
    # MES Font Finder (2026-11-06): find a font from a picture. Letter index = mes.fm/font-finder/data (build_font_finder_data.py); lib = MESFF (tests: node tool_apps_src/font-finder-tests.js); MESFont.LOCAL from the fonts lib
    "font-finder": dict(title="MES Font Finder", page_title="Font Finder: What Font Is This? Identify a Font from an Image, Free",
                  tag="What font is this? Find it from a picture.", accent="#7c2d92", dark="#5f2070", tint="#f3e5f8",
                  desc="Free font finder: drop, paste or link a picture and find the font. Your letters are compared with 3,300+ styles of over 2,000 free fonts (Google Fonts and Fontsource) plus the fonts on your computer, with your letters shown next to each match. Private: the picture never leaves your browser.",
                  meta_desc="What font is this? Free font finder: identify a font from an image among 2,000+ free Google Fonts and the fonts on your computer. Private, no upload, no sign-up.",
                  js_v="2", lib_from=["fonts"], vars={"SEO": "@seo/font-finder.html"},
                  nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/fonts'>Font Preview</a></li>",
                  menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/fonts\">Font Preview</a></li>"),
    # Machine-learning teaching tools (2026-10-19): matrix calculator (lib = MESMat), neural network playground (MESNN), letter / digit recognition (MESOCR, uses MESNN), toy language model (MESLM). Node tests: tool_apps_src/<slug>-tests.js
    "matrix-calculator": dict(title="MES Matrix Calculator", page_title="Matrix Calculator with Steps: Multiply, Inverse, Determinant, Eigenvalues, SVD and Machine Learning",
                  tag="Linear algebra with the working shown, plus machine-learning tools.", accent="#0369a1", dark="#075985", tint="#e0f2fe",
                  desc="Free matrix calculator with steps: type or paste matrices into a grid (from Excel, MATLAB, NumPy or LaTeX), then multiply, invert, find the determinant, rank, RREF, eigenvalues, SVD and QR, or solve A·x = b. Also softmax, activations, a dense layer and attention for machine learning.",
                  js_v="2"),
    "neural-network-playground": dict(title="MES Neural Network Playground", page_title="Neural Network Playground: Train a Network in Your Browser and Watch It Learn",
                  tag="Train a neural network and watch it learn.", accent="#c2410c", dark="#9a3412", tint="#ffedd5",
                  desc="Free neural network playground: choose a dataset, inputs, layers, neurons and activation, then train a real network in your browser and watch the decision boundary, the loss curve and what every hidden neuron has learned. Follow one point through the maths. Private: nothing is uploaded.",
                  js_v="1"),
    "letter-recognition": dict(title="MES Letter and Digit Recognition", page_title="Letter and Digit Recognition: Train a Neural Network and Test It by Drawing",
                  tag="Teach a network to read, then test it.", accent="#6d28d9", dark="#5b21b6", tint="#ede9fe", lib_from=["neural-network-playground"],
                  desc="Train a small neural network in your browser to recognise printed digits and letters, draw a character and see what it thinks with its confidence, look at what its hidden neurons do, test it on fonts it has never seen, and teach it your handwriting. Private: nothing is uploaded.",
                  js_v="1"),
    "llm-simulator": dict(title="MES Toy Language Model Simulator", page_title="How a Language Model Works: Tokens, Next-Word Prediction, Embeddings and Attention",
                  tag="See how a language model works, in miniature.", accent="#047857", dark="#065f46", tint="#d1fae5",
                  desc="A tiny language model you can poke: see text split into tokens (words, characters or BPE pieces), how a model scores the next word, what temperature, top-k and top-p do, how words become vectors, and how attention mixes words. Paste your own text. Private: nothing is uploaded.",
                  js_v="1"),
    # School Physics (2026-12-22, /edits 9ce073ef2019): hub + simulators for GCSE / A-Level / high school topics. Shared kit = tool_apps_src/school-physics-kit/lib.js (MESKit)
    # + tool_apps_src/_phys.css; each page has its own lib.js (pure physics, node tests tool_apps_src/<name>-tests.js). See claude-notes/school-physics.md.
    "projectile-motion-simulator": dict(title="MES Projectile Motion Simulator", page_title="Projectile Motion Simulator: Range, Height and Time, with or without Air Resistance",
                  tag="Throw something. See the physics.", accent="#b4400e", dark="#8a300a", tint="#fdeade", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free projectile motion simulator and calculator: drag an arrow to throw a ball, turn air resistance on or off, try the Moon, Mars and other planets, hit a target, and see range, height and time worked out step by step with your numbers.",
                  js_v="1"),
    # Falling plank (2026-12-26, /edits 25a1b6be1a1c): lib.js = MESPlank, tests tool_apps_src/falling-plank-simulator-tests.js, notes claude-notes/falling-plank-simulator.md
    "falling-plank-simulator": dict(title="MES Falling Plank Simulator", page_title="Falling Plank Paradox Simulator: Can a Plank Fall Faster than a Ball?",
                  tag="Which one lands first?", accent="#4a3aa0", dark="#352a78", tint="#eceafb", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free falling plank simulator: let go of a hinged plank and a ball at the same moment and see which lands first. Change the angle, length, gravity and an added weight, watch in slow motion, see coins float and a cup catch the ball, with graphs and the torque and moment of inertia worked out step by step.",
                  meta_desc="Free falling plank paradox simulator: a hinged plank against a dropped ball, in slow motion, with graphs and every step worked out.",
                  js_v="1"),
    "circuit-simulator": dict(title="MES Circuit Simulator", page_title="Circuit Simulator: Build DC Circuits with Batteries, Bulbs and Meters",
                  tag="Drag, connect, watch the current flow.", accent="#1d4ed8", dark="#173ca8", tint="#e2eafe", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free circuit simulator for school physics: drag batteries, bulbs, resistors, switches, ammeters and voltmeters onto a grid, watch the charges move, and see every voltage, current and power, with series and parallel examples and the total resistance worked out step by step.",
                  js_v="1"),
    "hookes-law-simulator": dict(title="MES Hooke's Law & Springs Simulator", page_title="Hooke's Law Simulator: Springs, Force-Extension Graph, Energy and Oscillation",
                  tag="Stretch it, measure it, let it bounce.", accent="#0f766e", dark="#0b5a54", tint="#dcf3f0", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free Hooke's law simulator: hang masses on one spring or on springs in series and parallel, plot the force-extension graph, find the spring constant, see the elastic limit and stored energy, and let the mass go to measure the period of oscillation.",
                  js_v="1"),
    "lens-mirror-simulator": dict(title="MES Lens & Mirror Simulator", page_title="Lens and Mirror Simulator: Ray Diagrams for Converging and Diverging Lenses",
                  tag="Drag the object, find the image.", accent="#6d28d9", dark="#5320a8", tint="#ede7fd", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free ray diagram simulator: drag an object in front of a converging lens, diverging lens, concave, convex or plane mirror and watch the principal rays form the image. See its position, size and type, the lens equation with your numbers, and real rays with aberration.",
                  js_v="1"),
    "half-life-simulator": dict(title="MES Half-Life Simulator", page_title="Half-Life Simulator and Calculator: Radioactive Decay, Activity and Carbon Dating",
                  tag="Random atoms, a perfect curve.", accent="#a16207", dark="#7c4a03", tint="#fdf3d0", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free half-life simulator and calculator: watch hundreds of unstable nuclei decay at random, compare the count with the decay curve, drag the half-life, pick from 16 real isotopes, and work out what is left, the activity and the age of a sample step by step.",
                  js_v="1"),
    # Music tools (2026-12-23, /edits ab6fe52128be): notes in claude-notes/chords.md, metronome.md, tuner.md
    "chords": dict(title="MES Chords & Scales", page_title="Chords and Scales: Piano, Guitar, Circle of Fifths and Chord Finder",
                  tag="See it, hear it, play it.", accent="#6d3fc0", dark="#4f2b91", tint="#eee7fb", **_music("chords"),
                  desc="Free chord and scale finder with sound: see any chord or scale on piano, guitar, ukulele and bass, get guitar shapes you can really play, find which chords fit a key, explore the circle of fifths and a map of neighbouring chords, and name the chord you are playing.",
                  meta_desc="Free chord and scale finder with sound: piano, guitar, ukulele and bass, playable shapes, circle of fifths, chords in a key, and a chord namer.",
                  pre_js=["/main_js/select-search.js", "/main_js/panel-view.js", "/main_js/desktop-card.js?v=1"], js_v="1"),
    "metronome": dict(title="MES Metronome", page_title="Online Metronome: Steady Beat, Tap Tempo, Any Time Signature",
                  tag="A steady beat from 20 to 300.", accent="#b4400e", dark="#8a2f08", tint="#fdebe1", **_music("metronome"),
                  desc="Free online metronome from 20 to 300 BPM: rock-steady clicks, tap tempo, any time signature, accents on each beat, triplets, swing, a speed trainer, silent bars, two rhythms at once and a pendulum you can drag. No sign-up.",
                  meta_desc="Free online metronome, 20 to 300 BPM: tap tempo, time signatures, accents, swing, speed trainer, silent bars and a pendulum you can drag.",
                  pre_js=["/main_js/select-search.js", "/main_js/panel-view.js", "/main_js/desktop-card.js?v=1"], js_v="1"),
    "tuner": dict(title="MES Tuner", page_title="Online Tuner: Guitar, Bass, Ukulele, Violin and Any Note",
                  tag="Play a note, see how far off it is.", accent="#0b7a63", dark="#075646", tint="#dcf4ee", **_music("tuner"),
                  desc="Free online tuner that uses your microphone: guitar, bass, ukulele, violin, cello, banjo, mandolin and many other tunings, or any note. Needle, note, cents and frequency, reference tones, adjustable A4. The sound stays on your device.",
                  meta_desc="Free online tuner with your microphone: guitar, bass, ukulele, violin and more, or any note, with cents and reference tones. Nothing is recorded.",
                  pre_js=["/main_js/select-search.js", "/main_js/panel-view.js", "/main_js/desktop-card.js?v=1", "/main_js/mic-pick.js"], js_v="1"),
    "standing-wave-simulator": dict(title="MES Standing Wave Simulator", page_title="Standing Wave Simulator: Strings, Pipes, Harmonics and Sound",
                  tag="See the notes, then hear them.", accent="#0369a1", dark="#024a72", tint="#dff1fb", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free standing wave simulator with sound: drag the frequency to find the harmonics of a string, an open pipe or a closed pipe, see nodes and antinodes, split the wave into two moving waves, and hear the note. Guitar, violin, flute, clarinet and resonance tube examples, worked out step by step.",
                  js_v="1"),
    "ideal-gas-simulator": dict(title="MES Ideal Gas Simulator", page_title="Ideal Gas Simulator and Calculator: pV = nRT, Boyle's Law and Molecular Speeds",
                  tag="Push the piston, feel the pressure.", accent="#be185d", dark="#8f1046", tint="#fde4ef", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="Free ideal gas simulator and calculator: push a piston, heat or cool the gas, add more gas and watch the molecules hit the walls. Boyle's law, Charles's law and the pressure law on live graphs, molecular speeds, work done, and pV = nRT worked out step by step.",
                  js_v="1"),
    "school-physics": dict(title="MES School Physics", page_title="School Physics: Free Simulators and Calculators for GCSE, A-Level and High School",
                  tag="Every topic, with something to play with.", accent="#0f5c8c", dark="#0b4569", tint="#e0eff8", css_extra=["_phys.css"], lib_from=["school-physics-kit"], faq_ld=True,
                  desc="School physics by topic, for GCSE, A-Level and high school: a checklist of forces, energy, electricity, waves, light, matter, radioactivity, fields and space, each with free simulators and calculators, what you learn and the level. Tick off what you know.",
                  js_v="2"),
    # Redshift & Blueshift Simulator (2026-10-16): gravity (a pulse between a place near and far from a mass, drawn as a refractive-index gradient with two clocks), Doppler (relativistic
    # wavefronts), spectrum shifter / calculator (motion x gravity x expansion), expanding universe. lib.js = MESRed (node tests tool_apps_src/redshift-simulator-tests.js).
    "redshift-simulator": dict(title="MES Redshift & Blueshift Simulator", page_title="Redshift and Blueshift Simulator: Doppler, Gravitational and Cosmological",
                               tag="Why light changes colour.", accent="#be123c", dark="#9f1239", tint="#ffe4e8",
                               desc="Free redshift and blueshift simulator: watch light shift near and far from a heavy mass (gravitational redshift, clocks and refractive-index view), moving sources with relativistic Doppler wavefronts, a spectrum shifter that combines motion, gravity and cosmic expansion, and an expanding-universe calculator with lookback time and distance.",
                               js_v="8"),
    # Round 2026-10-23: SEO checker, birthday personality, random / dice, statistics, backgammon, poker (see CLAUDE.md for each).
    "seo": dict(title="MES SEO Checker", page_title="SEO Checker: Free On-Page SEO Audit for Any Page",
                tag="What search engines see on a page.", accent="#1d4ed8", dark="#1e3a8a", tint="#e0e9ff",
                desc="Free SEO checker: enter any web page and get a clear on-page SEO audit: title and meta description length, headings, canonical, robots, Open Graph and social cards, structured data, image alt text, links, mobile viewport, HTTPS, speed hints, plus a report of every mes.fm page.",
                js_v="1"),
    "birthday-personality": dict(title="MES Birthday Personality", page_title="What Your Birthday Says About You: Birthday Personality for Every Day",
                tag="A character sketch for every day of the year.", accent="#9d174d", dark="#831843", tint="#fde7f1",
                desc="Free birthday personality reader: pick your birthday and read a playful character sketch for that exact day, its archetype name, strengths, challenges, love and work style, lucky numbers and colours, plus famous people born that day. For fun, not prediction.",
                js_v="1", nav_extra=BPA_NAV_INFO, menu_extra=BPA_NAV_MENU),
    # Animal Personality (2026-12-07, /edits 821f677ffde6): sub-page of the Birthday Personality brand; 24-statement animal test, rarity ladder, trait map, birthday animal.
    "animal-personality": dict(title="MES Animal Personality", page_title="Animal Personality Test: Which Animal Are You and How Rare Is It?",
                tag="Which of 20 animals are you, and how rare is it?", accent="#9d174d", dark="#831843", tint="#fde7f1",
                desc="Free animal personality test: answer 24 quick statements and find which of 20 animals matches you, from everyday Cat and Dog to rare Wolf and Raven and legendary Phoenix and Dragon. See how rare your animal is, your four traits, an interactive animal map and your birthday animal. For fun.",
                brand=dict(slug="birthday-personality", title="MES Birthday Personality", tag="A character sketch for every day of the year."), tab=1,
                lib_from=["birthday-personality"], nav_extra=BPA_NAV_INFO, menu_extra=BPA_NAV_MENU, js_v="2"),
    # MES Random Generators (2026-12-25, /edits a2520caf7b99): 29 generators on one engine (lib.js MESRG, data.js word lists); the random numbers = random/lib.js (MESRand)
    # New Year pair (2026-12-27, /edits 804dfbc32acd): countdown lib.js = NY (on the Clock's CK and the Calendar's MESCal), resolutions lib.js = NR; tests tool_apps_src/new-year-countdown-tests.js, new-years-resolutions-tests.js; notes claude-notes/new-year-countdown.md, new-years-resolutions.md
    "new-year-countdown": dict(title="MES New Year Countdown", page_title="New Year Countdown: Live New Year's Eve Clock for Any City", doc_title="New Year Countdown: Live New Year's Eve Clock, Any City",
                tag="How long until midnight?", accent="#4338a8", dark="#2f2780", tint="#e8e6fa",
                desc="Free New Year countdown: the days, hours, minutes and seconds until midnight in your time zone or any city, full screen with fireworks at zero. See which place gets the new year next on a world map, share it with your own message, or count down to the Lunar New Year, Nowruz and other New Years.",
                meta_desc="How long until New Year? Live countdown clock to midnight in your time zone or any city. Full screen for the TV, with fireworks. See who celebrates first.",
                js_v="3", vars={"SEO": "@seo.html"}, faq_ld=True, lib_from=["clock", "calendar"], pre_js=["/main_js/zone-fix.js?v=1", "/main_js/panel-view.js", "/main_js/select-search.js?v=2"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/new-years-resolutions'>Resolutions</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/countdown-to-date'>Date Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/calendar'>Calendar</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/new-years-resolutions\">Resolutions</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/countdown-to-date\">Date Countdown</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/calendar\">Calendar</a></li>"),
    "new-years-resolutions": dict(title="MES New Year's Resolutions", page_title="New Year's Resolutions Tracker: Ideas, Streaks and a Printable Card",
                tag="Small steps, all year.", accent="#1c7a50", dark="#125538", tint="#e0f4ea",
                desc="Free New Year's resolutions tracker: choose from 60 ideas or write your own, tick them off each day, see your streak and whether you are on track for the year, and print a card for the wall. No sign-up: your goals stay on your device.",
                meta_desc="Free New Year's resolutions tracker: 60 ideas, daily ticks, streaks, progress for the whole year and a card to print. Private, no sign-up.",
                js_v="1", vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js", "/main_js/select-search.js?v=2"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/new-year-countdown'>New Year Countdown</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/workout-planner'>Workout Planner</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/calendar'>Calendar</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/new-year-countdown\">New Year Countdown</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/workout-planner\">Workout Planner</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/calendar\">Calendar</a></li>"),
    # Shared DNA (2026-12-28, /edits d3ac4b913c56): lib.js = SD, data.js = simulated ranges written by gen.js; tests tool_apps_src/shared-dna-calculator-tests.js, notes claude-notes/shared-dna-calculator.md
    "shared-dna-calculator": dict(title="MES Shared DNA Calculator", page_title="Shared DNA Calculator: How Much DNA Do Cousins and Relatives Share?",
                tag="How much DNA do we share?", accent="#0b6e8a", dark="#084f63", tint="#dff1f6",
                desc="Free shared DNA calculator: click any relative on a family tree to see the average percentage of DNA you share, the usual range and the centimorgans (cM), with the reason in plain words. Half relatives, removed cousins, double cousins and twins included, and the way back from a cM number to the likely relationships.",
                meta_desc="How much DNA do you share with a cousin, aunt or half sibling? Click the family tree for the percentage and cM range, or go from cM to the relationship.",
                js_v="1", js_parts=["data.js"], vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js", "/main_js/select-search.js?v=2"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/age-calculator'>Age Calculator</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/birthday'>Famous Birthdays</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/statistics-calculator'>Statistics</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/age-calculator\">Age Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/birthday\">Famous Birthdays</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/statistics-calculator\">Statistics</a></li>"),
    # Taxi fares (2026-12-28, /edits 8ff2d83e430b): lib.js = TX, data.js = official rates with source and day checked; tests tool_apps_src/taxi-fare-calculator-tests.js, notes claude-notes/taxi-fare-calculator.md
    "taxi-fare-calculator": dict(title="MES Taxi Fare Calculator", page_title="Taxi Fare Calculator: Pickup to Destination, Official City Rates",
                tag="What does the ride cost?", accent="#8a6100", dark="#5c4100", tint="#fdf1d2",
                desc="Free taxi fare calculator for 55 cities: type or tap the pickup and the destination on a map, get the road distance and the drive time, and see the fare with every part of it: start fare, distance, time, extras and tip. Official rates with a link to the source, day and night tariffs, fixed airport fares, and your own rates for any other place.",
                meta_desc="Estimate a taxi fare from pickup to destination on a map, with official meter rates for Vancouver, Toronto, New York, London and 50 more cities.",
                js_v="4", js_parts=["data.js", "trip.js"], vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js", "/main_js/select-search.js?v=2"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/fuel-cost-calculator'>Fuel Cost</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/tip-calculator'>Tip Calculator</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/percentagecalculator'>Percentages</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/fuel-cost-calculator\">Fuel Cost</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/tip-calculator\">Tip Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/percentagecalculator\">Percentages</a></li>"),
    # Protractor (2026-12-26, /edits e8f38d27ce38): lib.js = MESAngle (angles, side-view correction, edge snapping, tilt), tests tool_apps_src/protractor-tests.js, notes claude-notes/protractor.md
    "protractor": dict(title="MES Protractor", page_title="Online Protractor: Measure Angles on a Photo, with the Camera or a Level",
                tag="Measure the angle of anything.", accent="#a8480a", dark="#7d3506", tint="#fdebdc",
                desc="Free online protractor: open a photo or use the camera and drag three points to read the angle, measure the angle between two lines or the slope of a roof or ramp, correct photos taken from the side, lay small things on the on-screen protractor, use the phone as a level, and find the height of a tree. Private: pictures stay on your device.",
                meta_desc="Free online protractor: measure angles on a photo or with the camera, on the screen, or with your phone as a level. Private, no sign-up.",
                js_v="1", vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/geometry'>Geometry</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/trigonometry'>Trigonometry</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/geometry\">Geometry &amp; Angle Lab</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/trigonometry\">Trigonometry</a></li>"),
    # Eye test (2026-12-26, /edits 6ef63c133312): lib.js = MESEye (sizes, staircase, contrast, colour plates), tests tool_apps_src/eye-test-tests.js, notes claude-notes/eye-test.md
    "eye-test": dict(title="MES Eye Test", page_title="Free Eye Test at Home: 20/20 Vision, Each Eye, Near and Far",
                tag="Which eye sees better? Find out.", accent="#0c6b78", dark="#084d57", tint="#dff2f4",
                desc="Free eye test for each eye on its own: 20/20 sharpness far and near with letters in their real size (set with a bank card), reading, astigmatism lines, faint gray, colour vision, leading eye, a grid for the centre of your sight and your blind spot. Compare left and right. Private: results stay on your device. A home check, not a diagnosis.",
                meta_desc="Free eye test at home: 20/20 vision for each eye, near and far, astigmatism, contrast and colour. Real letter sizes. Results stay with you.",
                js_v="1", vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/optical-illusions'>Illusions</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/optical-illusions\">Optical Illusions</a></li>"),
    "iq-test": dict(title="MES IQ Test", page_title="Free IQ Test: 36 Fresh Puzzles, Instant Score, Every Answer Explained",
                tag="Fresh puzzles, a score, every answer explained.", accent="#3451b2", dark="#263c86", tint="#e4ebfd",
                desc="Free online IQ test for fun: 36 fresh puzzles in 30 minutes (or 12 in 10) with patterns, folded paper, turned shapes, number series, words and logic. Check all your questions before you hand in, see your score at once with every answer explained, and join the leaderboard. No sign-up. Not a clinical test.",
                meta_desc="Free IQ test for fun: 36 fresh puzzles, instant score, every answer explained, leaderboard. No sign-up, no e-mail. Not a clinical test.",
                js_v="1", js_parts=["bank.js"], vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/panel-view.js", "/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/score-share.js?v=1"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/typing-test'>Typing Test</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/optical-illusions'>Illusions</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/typing-test\">Typing Test</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/optical-illusions\">Optical Illusions</a></li>"),
    "nhl-stats": dict(title="MES NHL Stats", page_title="NHL Stats Since 1917, Adjusted to Any Era: Compare Players Across History",
                tag="Real and adjusted stats, by your rules.", accent="#0b5c9e", dark="#083f6d", tint="#dcebfa",
                desc="Every NHL skater, goalie and team since 1917-18, with real and adjusted stats. Drag Gretzky's 1981-82 into today's NHL, rank the best seasons and careers by league scoring, best scorers, team or your own formula, compare players in one chart, and see how scoring changed over 108 seasons.",
                meta_desc="NHL stats since 1917, real and adjusted: move any season to any era, rank seasons and careers, compare players, set your own rules and formula.",
                js_v="4", vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/select-search.js?v=2", "/main_js/panel-view.js"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/statistics-calculator'>Statistics</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/percentagecalculator'>Percentage</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/statistics-calculator\">Statistics Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/percentagecalculator\">Percentage Calculator</a></li>"),
    "random-generators": dict(title="MES Random Generators", page_title="Random Generators: Words, Names, Teams, Wheel, Colors and More",
                tag="Words, names, teams, colors and 25 more.", accent="#6d28d9", dark="#5b21b6", tint="#ede7fd",
                desc="29 free random generators on one page: random words, sentences, letters, people and fantasy names, team names, a fair team maker, a spinning wheel, Secret Santa, conversation questions, writing and drawing prompts, charades, colors, palettes, art, monsters, countries, places on a map, dates, codes and test data. Lock what you like, draw the rest again, share the result.",
                meta_desc="29 free random generators: words, names, fair teams, a spinning wheel, Secret Santa, prompts, charades, colors, art, countries, dates and more.",
                js_v="1", lib_from=["random"], js_parts=["data.js"], vars={"SEO": "@seo.html"}, faq_ld=True, pre_js=["/main_js/select-search.js?v=2", "/main_js/panel-view.js"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/random-number-generator'>Numbers</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/dice-roller'>Dice</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/random-number-generator\">Random Number Generator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/dice-roller\">Dice Roller</a></li>"),
    "random-number-generator": dict(title="MES Random Number Generator", page_title="Random Number Generator, Dice Roller, Coin Flip and Picker",
                tag="Fair random numbers, dice, coins, cards and picks.", accent="#be185d", dark="#9d174d", tint="#fde4ef", src="random",
                desc="Free random number generator: pick numbers in any range with or without repeats, roll any dice (2d6, 4d6 drop lowest, d20 with advantage), flip coins, draw cards, shuffle or pick from a list, with history and statistics. Uses your browser's secure random generator.",
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/dice-roller'>Dice</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/statistics-calculator'>Statistics</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/dice-roller\">Dice Roller</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/statistics-calculator\">Statistics Calculator</a></li>",
                content="content.html", js_v="4", vars={"MODE": "numbers", "SEO": "@seo/numbers.html"}),
    # MES Dice Templates (2026-12-31, /edits 59ddce7a4241, mes.fm/dice-templates): printable nets for d3 to d120, glue tabs or no-glue slits, giant dice over
    # several sheets, PDF / SVG / STL, 3D folding view. lib.js = MESDice; tests tool_apps_src/dice-templates-tests.js; notes claude-notes/dice-templates.md
    "dice-templates": dict(title="MES Dice Templates", doc_title="Printable Dice Templates: d4, d6, d8, d10, d12, d20 (PDF) | MES", page_title="Printable Dice Templates: d4, d6, d20 and Giant Paper Dice (PDF)",
                tag="Print, fold and roll your own dice.", accent="#0f766e", dark="#0b5a54", tint="#ddf3f0",
                desc="Free printable dice templates: 29 kinds of paper dice from d3 to d120, with glue tabs or folds that need no glue. Any paper size, exact size, or a giant die over many sheets. Numbers, dots, your own words, emoji or photos on the sides, a 3D view that folds the paper into the die, and a true-to-size PDF. Nothing is uploaded.",
                meta_desc="Free printable dice templates: d4 to d120, no-glue or glue tabs, giant dice over several sheets, your own words or photos. True-to-size PDF.",
                js_v="1", vars={"SEO": "@seo.html"}, pre_js=["/main_js/select-search.js?v=3", "/main_js/panel-view.js"],
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/dice-roller'>Dice Roller</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/3d-studio'>3D Studio</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/dice-roller\">Dice Roller</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/3d-studio\">3D Studio</a></li>"),
    "dice-roller": dict(title="MES Dice Roller", page_title="Dice Roller: Roll Any Dice Online (d4, d6, d20, 2d6+3)",
                tag="Roll any dice, see the odds.", accent="#be185d", dark="#9d174d", tint="#fde4ef", src="random", js_path="random-number-generator/js/random-number-generator.js",
                brand=dict(slug="random-number-generator", title="MES Random Number Generator", tag="Fair random numbers, dice, coins, cards and picks."), tab=1,
                desc="Free online dice roller: roll d4, d6, d8, d10, d12, d20 and d100 or type dice notation like 2d6+3, 4d6 drop lowest or d20 with advantage, see every roll, totals, the exact probability of each total and a chart of your rolls.",
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/dice-roller'>Dice</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/statistics-calculator'>Statistics</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/dice-roller\">Dice Roller</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/statistics-calculator\">Statistics Calculator</a></li>",
                content="content.html", js_v="4", vars={"MODE": "dice", "SEO": "@seo/dice.html"}),
    "statistics-calculator": dict(title="MES Statistics Calculator", page_title="Statistics Calculator: Mean, Median, Standard Deviation, Regression",
                tag="Paste numbers, get every statistic.", accent="#4f46e5", dark="#3730a3", tint="#e7e7fd",
                desc="Free statistics calculator: paste a list of numbers to get the mean, median, mode, standard deviation, variance, quartiles, box plot, histogram and z-scores, with the working shown; linear regression and correlation for x-y data, and normal, binomial and Poisson probabilities.",
                js_v="1"),
    "backgammon": dict(title="MES Backgammon", page_title="Backgammon: Play Free Online Against the Computer",
                tag="Play backgammon, learn the odds.", accent="#7c2d12", dark="#5c210d", tint="#fbeadf",
                desc="Play backgammon free in your browser against the computer at three levels, with legal-move hints, the doubling cube, undo, a pip count, the odds of every roll and your win / loss statistics kept on your device.",
                js_v="5"),
    # MES Math Duel (2026-12-30, mes.fm/math-duel; /edits 9548e7d92f0f): make 24 from four cards, four levels (Powers = a square / root / power card),
    # alone, daily five, against the computer, two players on one screen, solver. lib.js = MESDuel, tests math-duel-tests.js. Printed deck: print/math-duel/.
    "math-duel": dict(title="MES Math Duel", page_title="Make 24 Card Game: Play Math Duel Free, Alone, Against the Computer or 2 Players",
                tag="Four cards. Make 24. Be first.", accent="#6d28d9", dark="#4c1d95", tint="#ede7fb",
                desc="Free make 24 math card game: use four number cards with plus, minus, times and divide to make 24. Every hand can be solved. Four levels, with square, root and power cards, five daily hands, a computer opponent, two players on one screen and a solver for real cards.",
                meta_desc="Make 24 from four cards. Free math card game with solvable hands only: play alone, race the computer or a friend on one screen, plus a 24 solver.",
                js_v="1", pre_js=["/main_js/panel-view.js"], vars={"SEO": "@seo/en.html"}, faq_ld=True),
    "tic-tac-toe": dict(title="MES Tic-Tac-Toe", page_title="Tic-Tac-Toe: Play Free Against the Computer, a Friend or Online",
                tag="Fifteen ways to play noughts and crosses.", accent="#0b6e99", dark="#08557a", tint="#ddf0f9",
                desc="Play tic-tac-toe free against the computer at three levels, a friend on the same device or someone online (as a guest or on the Hive blockchain), with 15 variants: classic, misère, wild, numerical, 4 × 4, gomoku, drop four, ultimate tic-tac-toe, 3D Qubic, Notakto, Order & Chaos and your own board size.",
                js_v="3", pre_js=["/main_js/hive.js?v=2"]),
    # 2026-11-07: Minesweeper (results / daily board on Hive, verified leaderboard in api/mines.js) and Connect Four (variants, computer, guests, Hive like tic-tac-toe, api/c4.js).
    # MES Click Speed Test (2026-11-18, mes.fm/click-test): CPS test for mouse clicks, taps (one finger or every finger) and keyboard presses;
    # 1-100 s and custom, live CPS, chart, best scores in localStorage, Guinness 760-in-60-s comparison. lib.js = MESClick, tests click-test-tests.js.
    "click-test": dict(title="MES Click Speed Test", page_title="Click Speed Test (CPS Test): How Many Clicks per Second?",
                tag="How many clicks can you fit in a second?", accent="#c2410c", dark="#9a3412", tint="#fdeee4",
                desc="Free click speed test: count your mouse clicks or screen taps in 1, 5, 10, 30, 60 or 100 seconds and see your clicks per second (CPS) live, your fastest second, a speed chart and your best scores. Phone mode counts every finger, and there is a Space-bar mode. Compare with the 760-clicks-in-a-minute world record.",
                meta_desc="Free CPS test: how many clicks or taps can you do in 1 to 100 seconds? Live clicks per second, speed chart, best scores and the 760-clicks-a-minute record.",
                js_v="1"),
    "minesweeper": dict(title="MES Minesweeper", page_title="Minesweeper: Play Free Online, Daily Board and Hive Leaderboard",
                tag="Classic Minesweeper, a daily board and best times.", accent="#475569", dark="#334155", tint="#e7ebf0",
                desc="Play Minesweeper free in your browser: Beginner, Intermediate, Expert and custom boards, a daily board that is the same for everyone, no-guess boards, chording, flags, touch controls and your best times, with the option to save results to the Hive blockchain for a verified leaderboard.",
                js_v="4", pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Solitaire (2026-11-25, mes.fm/solitaire): tool_apps_src/solitaire (lib.js = MESSolitaire rules / seeded deals / Klondike solver /
    # replay check, also mes.fm/api/_solitaire-lib.js for api/solitaire.js: cp after editing). Hive custom_json id mes_solitaire, verified
    # leaderboard in api/solitaire.js. Offline: mes.fm/solitaire-sw.js (service worker for this page only). Tests: solitaire-tests.js.
    "solitaire": _sol("solitaire", "", "MES Solitaire", "Solitaire: Play Klondike, Spider and FreeCell Free Online (Works Offline)",
                "Play Solitaire free in your browser: Klondike (draw 1 or draw 3), Spider (1, 2 or 4 suits) and FreeCell with numbered deals, three levels, winnable deals only, undo, hints, auto-finish, drag or tap to move, keyboard controls, statistics and a daily deal that is the same for everyone, with a Hive-verified leaderboard. Works offline after your first visit.",
                0, "Free Solitaire: Klondike, Spider and FreeCell with winnable deals, undo, hints, a daily deal for everyone and a Hive leaderboard. Works offline."),
    "spider-solitaire": _sol("spider-solitaire", "s1", "Spider Solitaire", "Spider Solitaire: Play Free Online, 1, 2 or 4 Suits (Works Offline)",
                "Play Spider Solitaire free in your browser: one suit (easy), two suits or four suits, two decks in ten columns, unlimited undo, hints, drag or tap to move, keyboard controls, statistics and a daily Spider deal that is the same for everyone, with a Hive-verified leaderboard. Works offline after your first visit.",
                1, "Free Spider Solitaire: 1, 2 or 4 suits, unlimited undo, hints, a daily deal for everyone and a Hive leaderboard. No sign-up, works offline."),
    # MES Falling Blocks (2026-11-20, mes.fm/blocks; never call it "Tetris": a trademark of The Tetris Company): tool_apps_src/blocks
    # (lib.js = MESBlocks rules / SRS / scoring / replay check, also mes.fm/api/_blocks-lib.js for api/blocks.js: cp after editing;
    # view3d.js = the 3D well; app.js = the page). Hive custom_json id mes_blocks, verified leaderboard + live races in api/blocks.js. Tests: blocks-tests.js.
    "blocks": dict(title="MES Falling Blocks", page_title="Falling Blocks: Play Free Online, Sprint, Ultra, Races and a Hive Leaderboard",
                tag="Seven shapes, one well: clear the lines.", accent="#6d28d9", dark="#4c1d95", tint="#efe7ff",
                desc="Play a free falling-block puzzle game in your browser: Marathon, Sprint 40 lines, Ultra 2 minutes and Zen, modern rules (7-bag, wall kicks, hold, ghost piece, T-spins, combos, back-to-back), keyboard, touch and gamepad controls, 2D or 3D, a daily race on the same pieces for everyone, live races against a friend or the computer, and a Hive-verified leaderboard.",
                meta_desc="Free falling-block puzzle game: Marathon, Sprint 40, Ultra and Zen, T-spins, hold and ghost, 2D or 3D, live races and a Hive-verified daily leaderboard.",
                js_v="9", js_parts=["view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Hover Racer (2026-11-30, mes.fm/hover-racer): tool_apps_src/hover-racer (lib.js = MESHover tracks / physics / computer pilots / ghosts,
    # node tests hover-racer-tests.js + hover-racer-api-tests.js; view3d.js = the three.js view; app.js = the page). Original names and art (no F-Zero /
    # Wipeout lookalikes). Hive leaderboard: api/hover.js replays saved Time attack runs with mes.fm/api/_hover-lib.js (make-tables.js writes it).
    "hover-racer": dict(title="MES Hover Racer", page_title="Hover Racer: Free Anti-Gravity Racing Game in 3D, 500 km/h, Loops and Ghosts",
                tag="Anti-gravity racing at 500 km/h.", accent="#0b7fae", dark="#075a7c", tint="#e0f4fb",
                desc="A free anti-gravity racing game in your browser: fly a hover ship at over 400 km/h down four twisting, banked tracks with loops, corkscrews and tunnels, race five computer pilots at four levels or race the clock and the ghost of your best lap, with boost pads, airbrakes, slipstream, chase and cockpit cameras, keyboard, touch and gamepad controls, and a Hive leaderboard where every run is replayed and checked.",
                meta_desc="Free 3D anti-gravity racing game: 500 km/h hover ships, loops and corkscrews, boost pads, computer racers, time trials with a ghost of your best lap.",
                js_v="11", js_parts=["view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Avatar (2026-12-23, mes.fm/avatar): dress-up avatar maker + village. tool_apps_src/avatar (kit/*.js -> make-kit.js -> mes.fm/main_js/avatar-kit.js, shared
    # with other games; lib.js = words / photo / village model; scene.js = houses and furniture; app.js = the page). Tests: node tool_apps_src/avatar-tests.js.
    "avatar": dict(title="MES Avatar", page_title="Avatar Maker: Create Your Own Avatar, Dress It Up and Build a Village",
                tag="Make a person, dress them up, give them a home.", accent="#7c4dea", dark="#4f2ba8", tint="#efe7ff",
                desc="Free avatar maker for kids and grown-ups: choose girl or boy and any age from baby to grandparent, then hundreds of hair styles, eyes, make-up, clothes, team shirts, shoes, bags, bottles, clickers, pets and cars in any colour, and bedazzle it with gems. Describe a person in words or by voice, or start from a photo that never leaves your device. Save every person, download profile pictures, swap codes with friends, decorate houses in your own village, and play 110 games with the person you made: parking and picking people up, block puzzles, action, sport and memory, each at Easy, Normal, Hard or rising.",
                meta_desc="Free avatar maker: 50 hairstyles, clothes, team shirts, make-up, gems, pets and cars in any colour. Profile pictures, friend codes and a village to decorate.",
                js_v="9", js_parts=["scene.js", "../parking-game/lib.js", "../parking-game/view.js", "games.js", "games-more.js", "games-new.js", "games-kit.js", "games-jam.js", "games-think.js", "games-brain.js", "games-action.js", "games-sport.js", "games-plus.js", "games-list.js"], pre_js=["/main_js/avatar-kit.js?v=4", "/main_js/voice-input.js?v=1", "/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5"]),
    # MES Bubble Burst (2026-12-21, mes.fm/bubble-burst; the page was mes.fm/dyeburst until 2026-12-30, "MES Dyeburst" until 2026-12-23): bubble shooter whose coins repaint the bubbles. tool_apps_src/dyeburst (lib.js = MESDye rules + replay check,
    # byte-identical copy mes.fm/api/_dyeburst-lib.js for api/dyeburst.js; levels.js written by make-levels.js, every level solved by its bot). Tests: dyeburst-tests.js.
    "bubble-burst": dict(title="MES Bubble Burst", src="dyeburst", page_title="Bubble Burst: Free Bubble Shooter Where Coins Repaint the Bubbles",
                tag="Pop bubbles. Earn coins. Repaint the board.", accent="#7a3df0", dark="#4a1fa3", tint="#efe8ff",
                desc="A free bubble shooter in your browser with a twist: every bubble you burst pays a coin, and coins buy dye to change the colour of the bubble you shoot or of the bubbles on the board. 250 full boards that can all be won without spending, hearts, blocks, clear glass and other bubble looks, a daily board that is the same for everyone, endless and relax modes, bombs, fireballs, rainbows, undo and hints, shapes for colour-blind players, mouse, touch, keyboard and gamepad, and a Hive-verified leaderboard. No real money, and it works offline.",
                meta_desc="Free bubble shooter with a twist: burst bubbles, earn coins, repaint the board. 250 levels, hearts, blocks and glass looks, a daily board. Works offline.",
                js_v="5", js_parts=["levels.js", "ink.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Clicker (2026-12-30, mes.fm/clicker, /edits beb2fa41a80d): tool_apps_src/clicker (lib.js = MESClick: the long game + the ranked 60 second Rush, byte-identical
    # copy mes.fm/api/_clicker-lib.js for api/arcade.js; art.js = every drawing; sound.js = every sound). Leaderboard + save copies: main_js/game-kit.js. Tests: clicker-tests.js.
    "clicker": dict(title="MES Clicker", page_title="Clicker Game: Design Your Own Cookie, Key or Duck and Tap Away",
                tag="Design it. Tap it. Watch the sprinkles fly.", accent="#c2255c", dark="#8f1a43", tint="#ffe3ec",
                desc="A free clicker game where you design the thing you click: a cookie, a donut, a rubber duck, a clicky key cap, a paw and more, in any colours, with toppings, faces, 26 sounds and tunes that play as you tap. Hire helpers from a puppy to a star whale, catch lucky stars, finish goals, throw parties, and come back to the sprinkles they made while you were away. Play the 60 second Rush for the Hive leaderboard. Nothing to buy, works offline, and your game can be saved to a file, your cloud or Hive.",
                meta_desc="Free clicker game you design yourself: cookies, donuts, key caps, any colours, 26 sounds and tunes. Helpers, offline progress and a 60 second Rush.",
                js_v="1", js_parts=["art.js", "sound.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5", "/main_js/score-share.js?v=1", "/main_js/game-kit.js?v=1"]),
    # MES Rock Rumble (2026-12-30, mes.fm/rock-rumble): cannon cart against bouncing numbered rocks, riders from /avatar. tool_apps_src/rock-rumble
    # (lib.js = MESRock rules + bot + ranked records, art.js, sound.js, app.js). Tests: rock-rumble-tests.js.
    "rock-rumble": dict(title="MES Rock Rumble", page_title="Rock Rumble: Blast the Bouncing Rocks, 120 Levels",
                tag="Slide the cart. Break the rocks. Mind your head.", accent="#b4430f", dark="#83300a", tint="#ffe8db",
                desc="A free rock blasting game. Slide your cannon cart under bouncing rocks and shoot their numbers down to zero: every rock breaks into smaller ones, and they bounce off each other. 120 levels in twelve places, twelve bosses, power-ups, and a workshop for the coins you catch. Slide, or teleport to wherever you press. Play online as a team of two to four, with your own MES avatar in the cart, and put your name on the leaderboard (or save your games to Hive). Nothing to buy, works offline.",
                meta_desc="Free rock blasting game: slide the cannon, break bouncing rocks, beat 120 levels and 12 bosses, alone or online as a team, with your own avatar. No sign-up.",
                js_v="2", js_parts=["art.js", "sound.js", "net.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5", "/main_js/score-share.js?v=1", "/main_js/game-kit.js?v=1", "/main_js/arcade-names.js?v=1"]),
    # MES Jet Ski Racing (2026-12-31, mes.fm/jet-ski-racing): 3D jet ski and speedboat racing on real waves. tool_apps_src/jet-ski-racing (lib.js = MESJet:
    # waves, hull physics, computer riders, ranked time trials; view.js = three.js; sound.js; app.js). Tests: jet-ski-racing-tests.js.
    "jet-ski-racing": dict(title="MES Jet Ski Racing", page_title="Jet Ski Racing: 3D Boat Racing on Real Waves",
                tag="Read the waves. Hit the gates. Fly.", accent="#0b6fa4", dark="#084f76", tint="#dff2fb",
                desc="A free 3D jet ski and speedboat racing game in the browser. The water has real waves: they lift the hull, slow you down or push you on, and throw you into the air. Ten courses: a lagoon, a smuggler's cave, a neon harbour, a glacier, a storm, a lake of pink trees, a red canyon, a jungle river, the northern lights and a volcano. Gates and flips charge the boost. Four jet skis, two boats, two cups, four levels, your own avatar as the driver, and time trials with a ghost and an online leaderboard.",
                meta_desc="Free 3D jet ski racing game: real waves, jumps and flips, 10 courses, two cups, your avatar drives, online leaderboard. Keyboard, touch or gamepad.",
                js_v="2", js_parts=["view.js", "sound.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5", "/main_js/score-share.js?v=1", "/main_js/game-kit.js?v=1", "/main_js/arcade-names.js?v=1"]),
    # MES Parking Game (2026-12-31, mes.fm/parking-game): 400 levels that take turns, parking and picking people up. tool_apps_src/parking-game (lib.js = MESPark:
    # vehicles, generated levels, physics, a planner + driver that proves every level; view.js = 3D picture on a 2D canvas; both also part of /avatar). Tests: parking-game-tests.js.
    "parking-game": dict(title="MES Parking Game", page_title="Parking Game: Park, Pick People Up, 400 Levels",
                tag="Park it. Pick them up. Drop them off.", accent="#0f766e", dark="#0b4f4a", tint="#d9f3ef",
                desc="A free parking and bus driving game in the browser with 400 levels that take turns: parallel parking, bays, garages and cones, then rides where people wait at the stops, get on and want to be brought home. Twelve vehicles from a tiny car to a double-decker, three levels of difficulty, traffic, red lights, road works, snow and night. The computer can show you how to park from where you stand.",
                meta_desc="Free parking game with 400 levels: parallel parking, then pick people up with your bus and drop them off. 12 vehicles, Easy to Hard. No download.",
                js_v="1", js_parts=["view.js", "sound.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/cloud-files.js?v=5", "/main_js/game-kit.js?v=1"]),
    # MES Landsnip (2026-12-23, mes.fm/landsnip): land-capture game (leave your land, draw a loop, come home). tool_apps_src/landsnip (lib.js = MESSnip rules + maps +
    # computer players, skins.js = the shop, art.js = drawing, app.js = the page). Tests: landsnip-tests.js. Avatars come from /main_js/avatar-kit.js when it exists.
    "landsnip": dict(title="MES Landsnip", page_title="Landsnip: Capture Land, Snip Trails, Free Online Game",
                tag="Draw a loop. Take the land. Mind your trail.", accent="#d9480f", dark="#a63608", tint="#ffeadd",
                desc="A free land-capture game in your browser: leave your land, draw a loop with your trail and come home to take everything inside, but do not let anybody snip the trail while you are out. Six modes (classic, two minutes, small arena, teams, party and relaxed), eight maps, computer players from easy to expert, two players on one screen, and 120 skins, trails and effects you buy with coins earned by playing. Touch, mouse, keyboard and gamepad. No real money, and it works offline.",
                meta_desc="Free land-capture game: draw loops to take land and snip rival trails. 6 modes, 8 maps, 2 players, 96 skins for coins you earn. Works offline.",
                js_v="5", js_parts=["skins.js", "art.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Droplet (2026-12-14, mes.fm/droplet): tool_apps_src/droplet (lib.js = MESDroplet rules + 18 levels + solver, node tests droplet-tests.js;
    # app.js = the page, canvas drawing, keyboard / touch / gamepad, stars + best times in localStorage). Original game, own art.
    "droplet": dict(title="MES Droplet", page_title="Droplet: Water, Ice and Steam Puzzle Platformer, Free Online",
                tag="Be the water: flow, freeze and float to the seed.", accent="#0b6fb8", dark="#084f85", tint="#e3f1fc",
                desc="A free physics puzzle platformer in your browser: play a drop of water that freezes into heavy, slippery ice and boils into rising steam. Drip through grates, flow through pipes, press switches and break cracked floors as ice, ride fans as steam, and reach the thirsty seed in 18 hand-made levels with stars, snowflakes and best times. Keyboard, touch and gamepad.",
                meta_desc="Free puzzle platformer: a water drop that turns into ice and steam. Heaters, coolers, fans, pipes and switches across 18 levels with stars and best times.",
                js_v="3", pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Chess (2026-11-12): tool_apps_src/chess (lib.js = MESChess rules + engine + PGN + Hive protocol, also mes.fm/api/_chess-lib.js for api/chess.js:
    # cp after editing; view3d.js = the 3D board and venues (three.js on demand); app.js = the page + the computer's Web Worker). Tests: chess-tests.js, chess-api-tests.js.
    "chess": dict(title="MES Chess", page_title="Chess: Play Free Against the Computer, a Friend, Online or on Hive",
                tag="Play chess in 2D or 3D, against anyone.", accent="#7a4a1e", dark="#5a3514", tint="#f5ead9",
                desc="Play chess free against the computer at four levels, a friend on the same device, or someone online as a guest or on the Hive blockchain (live or correspondence), on a 2D board or a 3D board in a chess club, tournament hall, park or space. Chess960, King of the Hill and Three-check, clocks, hints, analysis, PGN and FEN.",
                meta_desc="Free chess: play the computer at four levels, a friend, or online as a guest or on Hive. 2D or 3D boards, Chess960, clocks, hints, PGN and FEN.",
                js_v="19", js_parts=["view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    "connect-four": dict(title="MES Connect Four", page_title="Connect Four: Play Free Against the Computer, a Friend or Online",
                tag="Four in a row, and every variation.", accent="#1d4ed8", dark="#1e3a8a", tint="#e0e9ff",
                desc="Play Connect Four free against the computer at several levels, a friend on the same device or someone online (as a guest or on the Hive blockchain), with variants: connect 3, 5 or 6, bigger and smaller boards, Pop Out, PopTen-style rules, misere, three players and your own size.",
                js_v="4", pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Free Kicks & Penalties (2026-11-23): tool_apps_src/free-kick (lib.js = MESFreeKick physics + rules + computer + Hive protocol, also
    # mes.fm/api/_free-kick-lib.js for api/free-kick.js: cp after editing; view3d.js = FK3D). Tests: node tool_apps_src/free-kick-tests.js.
    "free-kick": dict(title="MES Free Kicks & Penalties", page_title="Free Kicks & Penalties: Curl It, Dip It, Beat the Keeper",
                tag="Set pieces with real ball physics: kick, keep, play anyone.", accent="#1b7a3a", dark="#145c2b", tint="#dff1e4",
                desc="Take free kicks from any spot, curl them around the wall or dip them over it, hit knuckleballs and win penalty shootouts. Real ball physics (drag, curl, dip, knuckle), a wall that can jump and a keeper that dives. Play the computer, a friend, someone online or a Hive user, as the kicker or the goalkeeper, in 3D or 2D.",
                meta_desc="Free kicks and penalty shootouts with real ball physics: curl, dip, knuckleballs, a jumping wall and a diving keeper. Play the computer, a friend or online.",
                js_v="10", js_parts=["view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Bike Ride (2026-12-28): tool_apps_src/bike-ride (lib.js = MESRide landscapes + bike physics; view3d.js = BikeView) on ride-kit/scene.js = MESRideKit
    # (sky, sea, ground tiles, grass, plants, sounds; shared with vancouver-train-ride). Notes: claude-notes/bike-ride.md. Tests: node tool_apps_src/bike-ride-tests.js.
    "bike-ride": dict(title="MES Bike Ride", page_title="Bike Ride: A Calm 3D Ride to the Sea That Steers Itself",
                tag="No score, no clock. Just roll.", accent="#1f7a5c", dark="#12503b", tint="#e1f3ec",
                desc="A calm mountain bike ride in first person: roll down long trails through grass, flowers and autumn woods to the sea. The bike can steer itself, or you take the handlebar. Five places, any time of day, real rolling physics, wind and tyre sound, and an optional breathing guide.",
                meta_desc="A calm first-person bike ride in your browser: endless 3D trails to the sea, sunrise to northern lights, a ride that steers itself and a breathing guide. Free.",
                share_img="bike-ride/img/share.jpg", faq_ld=True, js_v="1", css_extra=["_sport.css"], js_parts=["../ride-kit/scene.js", "../sport-kit/kit.js", "view3d.js"], pre_js=["/main_js/sport3d.js?v=1"]),
    # MES Vancouver Train Ride (2026-12-28): tool_apps_src/vancouver-train-ride (lib.js = MESTrain route + train physics; view3d.js = TrainView) on ride-kit/scene.js.
    # Map data: build_train_ride_data.py -> mes.fm/vancouver-train-ride/data/route.json. Notes: claude-notes/vancouver-train-ride.md. Tests: node tool_apps_src/vancouver-train-ride-tests.js.
    "vancouver-train-ride": dict(title="MES Vancouver Train Ride", page_title="Vancouver Train Ride: 3D Simulator from Surrey to Downtown",
                tag="Front seat from Surrey to downtown.", accent="#17767c", dark="#0f4c51", tint="#dff1f2",
                desc="Ride the train from Surrey Central to Stadium–Chinatown in 3D: the real curves, bridges and stations of Vancouver's Expo Line from open map data, the cable-stayed bridge over the Fraser, mountains and city. Look out of the front or side windows, or drive it yourself and stop on the mark. Independent, not an official TransLink product.",
                meta_desc="Ride or drive a train from Surrey to downtown Vancouver in 3D, on the real Expo Line track: Fraser River bridge, Metrotown, mountains. Free, unofficial.",
                share_img="vancouver-train-ride/img/share.jpg", faq_ld=True, js_v="2", css_extra=["_sport.css"], js_parts=["../ride-kit/scene.js", "../sport-kit/kit.js", "life.js", "view3d.js"], pre_js=["/main_js/sport3d.js?v=1", "/main_js/select-search.js?v=2"]),
    # MES Bowling (2026-12-26): tool_apps_src/bowling (lib.js = MESBowl scoring of 10-pin / 5-pin / candlepin / duckpin + ball motion; pins.js = pin deck in
    # Rapier; view3d.js = BW3D alley; calc.js = score sheet, calculator, lessons, quiz). Notes: claude-notes/bowling.md. Tests: node tool_apps_src/bowling-tests.js.
    "golf": dict(title="MES Golf", page_title="Golf and Mini-Golf in 3D: Play Alone, With Friends or Online",
                tag="Two courses, a mini-golf garden and every golf word explained.", accent="#1b7a43", dark="#0d4a26", tint="#e2f4e8",
                desc="Full golf and mini-golf in 3D with a real ball flight: wind, spin, slopes, sand and water. Play alone, against the computer, with friends on one device or online. A caddie helps beginners, and a visual guide explains par, birdie, bogey, driver, putter and the rest.",
                meta_desc="Free golf and mini-golf game in 3D: two courses, 9 mini-golf lanes, online rounds without an account, a leaderboard on Hive and a visual guide to golf scores, clubs and words.",
                js_v="3", css_extra=["_sport.css"], js_parts=["../sport-kit/kit.js", "net.js", "school.js", "view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/sport3d.js?v=2", "/main_js/score-share.js?v=1", "/main_js/cloud-files.js?v=5"]),
    "basketball": dict(title="MES Basketball", page_title="Arcade Basketball: Shoot Hoops Alone or Against Someone Online",
                tag="45 seconds, five balls, one hoop.", accent="#b8480b", dark="#7e3006", tint="#fdeadd",
                desc="The hoop machine from the arcade, with real ball physics. Play five rounds with a moving hoop, race the computer or a friend on the same device, play live against someone online, or race a run that somebody saved on Hive.",
                meta_desc="Free arcade basketball hoop game with real ball physics: five rounds, two players on one device, live online races and Hive challenges. No account needed.",
                js_v="2", css_extra=["_sport.css"], js_parts=["../sport-kit/kit.js", "net.js", "view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/sport3d.js?v=2", "/main_js/score-share.js?v=1"]),
    "bowling": dict(title="MES Bowling", page_title="Bowling: 3D Game and Score Calculator for 10-Pin, 5-Pin and More",
                tag="Strike, spare, and where the points come from.", accent="#b0232f", dark="#7a141d", tint="#f9e4e5",
                desc="Bowl in 3D with real ball and pin physics, or use the score calculator for a real game: ten-pin, five-pin, candlepin and duckpin. The lessons show step by step how strikes and spares are scored, with pictures and equations.",
                meta_desc="Free 3D bowling game and bowling score calculator for 10-pin, 5-pin, candlepin and duckpin, with a step-by-step guide to scoring strikes and spares.",
                js_v="2", css_extra=["_sport.css"], js_parts=["../sport-kit/kit.js", "pins.js", "view3d.js", "calc.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/sport3d.js?v=2", "/main_js/score-share.js?v=1"]),
    # MES Curling Simulator (2026-12-26): tool_apps_src/curling (lib.js = MESCurl ice physics + rules + computer; view3d.js = CU3D). Shared by the sports
    # games: main_js/sport3d.js (MESSport3D stage), sport-kit/kit.js (MESSport page kit), _sport.css. Tests: node tool_apps_src/curling-tests.js.
    "curling": dict(title="MES Curling Simulator", page_title="Curling Simulator: Throw, Sweep and Score in 3D",
                tag="Real ice physics: draw, guard, take out, hurry hard.", accent="#1c5fb8", dark="#12407f", tint="#dfeaf8",
                desc="Play curling in 3D with real ice physics: throw draws, guards and takeouts, sweep to carry a stone further, and play full matches with ends, the hammer and the free guard zone against the computer or a friend. Draw contest, shot puzzles, rules and scoring explained.",
                meta_desc="Free 3D curling simulator with real ice physics: draws, takeouts, sweeping, ends and the hammer. Play the computer or a friend, and learn the scoring.",
                js_v="2", css_extra=["_sport.css"], js_parts=["../sport-kit/kit.js", "view3d.js"], pre_js=["/main_js/hive.js?v=2", "/main_js/hive-store.js?v=6", "/main_js/sport3d.js?v=2", "/main_js/score-share.js?v=1"]),
    "poker": dict(title="MES Poker", page_title="Texas Hold'em Poker: Play Free and Calculate Your Odds",
                tag="Play Hold'em, see your odds.", accent="#166534", dark="#14532d", tint="#dcf3e3",
                desc="Play Texas Hold'em poker free against computer players with play money, plus a poker odds calculator: your chance to win against random hands, outs, pot odds and hand rankings, and your session statistics kept on your device.",
                js_v="2"),

    # MES Expense Splitter (2026-11-19): split a group trip's costs by nights stayed, shares, exact amounts or tags (no alcohol, kid half share),
    # multi-currency with typed rates, fewest payments to settle up (exact subset DP up to 14 people), share link ?s= (deflate-raw, no server),
    # several trips in localStorage. lib.js = MESSplit (tests: node tool_apps_src/expense-splitter-tests.js). Keeps ads; track.js drops its query.
    "expense-splitter": dict(title="MES Expense Splitter", page_title="Expense Splitter: Split Trip and Group Costs Fairly",
                tag="Who owes whom after a group trip.", accent="#0d7c66", dark="#0a5e4e", tint="#dcf3ec",
                desc="Free expense splitter for group trips: add who came and for how many nights, who paid for what, and split each bill equally, by nights, by shares or exact amounts, leaving out people who don't drink or weren't there. Kids at half share, several currencies, the fewest payments to settle up, and a share link. No sign-up, nothing uploaded.",
                meta_desc="Free trip expense splitter: split costs by nights stayed, shares or exact amounts, leave out non-drinkers, several currencies, fewest payments to settle up.",
                js_v="1"),

    # Round 2026-10-23 (b): everyday calculators. compound-interest + loan share tool_apps_src/money-growth/ (data-mode), the others are standalone.
    "compound-interest-calculator": dict(title="MES Compound Interest Calculator", page_title="Compound Interest Calculator with Monthly Deposits",
                tag="Watch money grow, year by year.", accent="#047857", dark="#065f46", tint="#d9f5ea", src="money-growth",
                desc="Free compound interest calculator: starting amount, monthly or yearly deposits, any interest rate and compounding, inflation and tax, with a year-by-year table and growth chart, the rule of 72, and how much to save to reach a goal.",
                nav_extra=CI_NAV_INFO, menu_extra=CI_NAV_MENU,
                content="content.html", js_v="3", vars={"MODE": "grow", "BODY": "@grow.html", "SEO": "@seo/grow.html"}),
    "loan-calculator": dict(title="MES Loan Calculator", page_title="Loan Calculator: Monthly Payment, Interest and Payoff Schedule",
                tag="Payments, interest and payoff date.", accent="#047857", dark="#065f46", tint="#d9f5ea", src="money-growth", js_path="compound-interest-calculator/js/compound-interest-calculator.js",
                tab=1,
                desc="Free loan calculator for car loans, personal loans and student loans: monthly payment, total interest, payoff date and full amortization schedule, extra payments, how much you can borrow, and the APR of a loan with fees.",
                nav_extra="<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/loan-calculator'>Loan</a></li><li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/mortgagecalculator'>Mortgage</a></li>",
                menu_extra="<li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/loan-calculator\">Loan Calculator</a></li><li class=\"navbar__item\"><a class=\"navbar__link\" href=\"/mortgagecalculator\">Mortgage Calculator</a></li>",
                content="content.html", js_v="3", vars={"MODE": "loan", "BODY": "@loan.html", "SEO": "@seo/loan.html"}),
    # Compound Interest Explained (2026-10-24): a derivation article, sub-page of the Compound Interest Calculator brand (like time-dilation-explained). Static content.html with
    # MathJax (.mes-tex via /main_js/mes-math.js) + small interactive figures in app.js (lib.js = CIX, tests: node tool_apps_src/compound-interest-explained-tests.js).
    "compound-interest-explained": dict(title="Compound Interest Explained", page_title="Compound Interest Explained: The Formula and Its Derivation",
                tag="Where A = P(1 + r/n)^(nt) comes from, step by step.", accent="#047857", dark="#065f46", tint="#d9f5ea",
                desc="Compound interest explained step by step: simple vs compound interest, deriving A = P(1 + r/n)^(nt), continuous compounding and e, APY, the future value of regular deposits, solving for time with logarithms, the rule of 72, real returns after inflation, worked examples and practice questions.",
                brand=dict(slug="compound-interest-calculator", title="MES Compound Interest Calculator", tag="Watch money grow, year by year."), tab=1,
                nav_extra=CI_NAV_INFO, menu_extra=CI_NAV_MENU, js_v="1"),
    "age-calculator": dict(title="MES Age Calculator", page_title="Age Calculator: Exact Age in Years, Months and Days",
                tag="How old, exactly?", accent="#b45309", dark="#8a3f06", tint="#fdf0e1",
                desc="Free age calculator: exact age in years, months and days from a date of birth, total months, weeks, days, hours and seconds lived, next birthday countdown, the weekday you were born, age on any date and the age difference between two people.",
                js_v="2", lib_from=["days-between-dates-calculator"]),
    "tip-calculator": dict(title="MES Tip Calculator", page_title="Tip Calculator and Bill Splitter",
                tag="Tip, tax and who pays what.", accent="#0e7490", dark="#155e75", tint="#dcf2f7",
                desc="Free tip calculator and bill splitter: tip by percent or amount, before or after tax, split evenly or by what each person ordered, round up to whole amounts, and tipping customs for the US, Canada, UK, Europe, Australia and more.",
                js_v="1"),
    "time-calculator": dict(title="MES Time Calculator", page_title="Time Calculator: Hours Between Times, Add and Subtract Time",
                tag="Hours and minutes, added up.", accent="#4338ca", dark="#3730a3", tint="#e6e6fb",
                desc="Free time calculator: the hours and minutes between two times (overnight shifts included), add and subtract hours, minutes and seconds, total a list of times like a timesheet with breaks, and convert to decimal hours for payroll.",
                js_v="2"),
    "fuel-cost-calculator": dict(title="MES Fuel Cost Calculator", page_title="Fuel Cost Calculator: Trip Gas Cost and Fuel Economy",
                tag="What will the trip cost?", accent="#b91c1c", dark="#991b1b", tint="#fde2e2",
                desc="Free fuel cost calculator: the gas cost of a trip from distance, fuel economy (L/100 km, mpg US or UK, km/L) and price per litre or gallon, round trips and cost per person, fuel economy from a fill-up, and an electric car comparison.",
                js_v="1"),

}


# ---------- BMI Calculator in other languages (2026-10-20) ----------
# One calculator, many languages: every page is built from tool_apps_src/bmicalculator/ (same lib.js / app.js, one served bmicalculator/js/bmicalculator.js);
# all UI strings + page meta live in tool_apps_src/bmicalculator/i18n.js (read here through node), the explanation / FAQ in seo/<code>.html.
# Each page: own URL, <html lang>, title, description, og:locale, canonical; hreflang links to every language (x-default = English) and a language menu above the calculator.
BMI_LANG_SLUGS = {"es": "calculadora-imc", "pt-BR": "calculadora-imc-pt", "id": "kalkulator-bmi", "fr": "calcul-imc", "de": "bmi-rechner",
                  "it": "calcolo-bmi", "tr": "vucut-kitle-indeksi", "vi": "tinh-chi-so-bmi", "pl": "kalkulator-bmi-pl",
                  "ar": "hasibat-kutlat-al-jism", "hi": "bmi-calculator-hindi"}


def _bmi_i18n():
    import subprocess
    out = subprocess.run(["node", "-e", "process.stdout.write(JSON.stringify(require(process.argv[1])))", str(SRC / "bmicalculator" / "i18n.js")],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def _bmi_pages():
    I = _bmi_i18n()
    tbl = I["table"]
    codes = ["en"] + list(BMI_LANG_SLUGS)
    url = lambda c: "https://mes.fm" + tbl[c]["path"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="%s" />' % (c, url(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="%s" />' % url("en")

    def switcher(code):
        T = tbl[code]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (tbl[c]["path"], c, c, ' aria-current="page"' if c == code else "", tbl[c]["name"]) for c in codes)
        return ('\t\t<nav class="bm-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (T["langLabel"], T["name"], items))

    def strings(code):
        T, E = tbl[code], tbl["en"]
        return {k: (T.get(k) if isinstance(T.get(k), str) else E[k]) for k in E if isinstance(E[k], str)}
    base = APPS["bmicalculator"]
    base.update(i18n=strings("en"), head_extra=hreflang, vars={"SEO": "@seo/en.html", "LANGSW": switcher("en")})
    for code, slug in BMI_LANG_SLUGS.items():
        T = tbl[code]
        assert T["path"] == "/" + slug, (code, T["path"])
        m = T["meta"]
        APPS[slug] = dict(title=m["title"], page_title=m["h1"], tag=m["tag"], desc=m["desc"], accent=base["accent"], dark=base["dark"], tint=base["tint"],
                          js_v=base["js_v"], js_parts=base["js_parts"], src="bmicalculator", js_path="bmicalculator/js/bmicalculator.js", logo_from="bmicalculator",
                          lang=code, og_locale=m["ogLocale"], doc_title=m["docTitle"], i18n=strings(code),
                          head_extra=hreflang, vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code)})


_bmi_pages()


# ---------- Famous birthdays by month (2026-12-28): mes.fm/famous-birthdays-january ... -december ----------
# Bodies, titles and JSON-LD are written by build_birthday_pages.py from the birthday data (tool_apps_src/birthday-months/); logo and share picture of /birthday.
def _birthday_months():
    f = SRC / "birthday-months" / "months.json"
    if not f.exists():
        return
    b = APPS["birthday"]
    for i, x in enumerate(json.loads(f.read_text(encoding="utf-8")), 1):
        ld = "".join('<script type="application/ld+json">%s</script>' % json.dumps(y, ensure_ascii=False).replace("</", "<\\/") for y in x["ld"])
        APPS[x["slug"]] = dict(title="MES " + x["h1"], page_title=x["h1"], doc_title=x["title"], tag=b["tag"], accent=b["accent"], dark=b["dark"], tint=b["tint"], desc=x["desc"], js_v="1",
                               src="birthday-months", content="%02d.html" % i, js_path="birthday/js/months.js", brand=dict(slug="birthday", title=b["title"], tag=b["tag"]), head_extra=ld + PAGE3_HEAD, no_sidebar=True,
                               ld_type="CollectionPage", nav_extra=b["nav_extra"], menu_extra=b["menu_extra"], pre_js=["/main_js/panel-view.js"])


_birthday_months()


# ---------- MES Market Signals in other languages (2026-11-17) ----------
# One page script (signals/js/signals.js) for every language. All UI text goes through MESSig.T(english) in app.js / lib.js; each language's
# translations are tool_apps_src/signals/i18n/<code>.json ({meta, s: {English: translation}, g: glossary}, list of keys = i18n/en.json from
# `node tool_apps_src/signals/i18n/extract.js`, checked by `... --check`). The build writes mes.fm/signals/js/i18n-<code>.js
# (window.SG_I18N, loaded before the page script) and fills {{tr:...}} in content.html; the explanation / FAQ is seo/<code>.html.
# A language file that is missing (not translated yet) is simply not built.
SIG_LANG_SLUGS = {"fa": "signals-fa", "ar": "signals-ar", "es": "signals-es", "pt-BR": "signals-pt", "tr": "signals-tr", "ru": "signals-ru",
                  "zh-CN": "signals-zh", "hi": "signals-hi", "id": "signals-id", "vi": "signals-vi", "de": "signals-de", "fr": "signals-fr"}


def _signals_pages():
    import hashlib
    d = SRC / "signals" / "i18n"
    packs = {c: json.loads((d / (c + ".json")).read_text(encoding="utf-8")) for c in SIG_LANG_SLUGS if (d / (c + ".json")).exists()}
    codes = ["en"] + [c for c in SIG_LANG_SLUGS if c in packs]
    path = lambda c: "/signals" if c == "en" else "/" + SIG_LANG_SLUGS[c]
    name = lambda c: "English" if c == "en" else packs[c]["meta"]["name"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="https://mes.fm%s" />' % (c, path(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="https://mes.fm/signals" />'

    def switcher(code):
        label = "Language" if code == "en" else packs[code]["meta"]["lang_label"]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (path(c), c, c, ' aria-current="page"' if c == code else "", name(c)) for c in codes)
        return '\t\t<nav class="sg-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (label, name(code), items)
    base = APPS["signals"]
    base.update(head_extra=hreflang, vars={"SEO": "@seo/en.html", "LANGSW": switcher("en"), "SGATTR": "", "IWLINK": "/iran-war-tracker"})
    out = SITE / "signals" / "js"
    for code, P in packs.items():
        m = P["meta"]
        js = "window.SG_I18N = " + json.dumps({"code": code, "name": m["name"], "locale": m["locale"], "dir": m["dir"], "s": P["s"], "g": P.get("g", {})}, ensure_ascii=False, separators=(",", ":")) + ";\n"
        v = hashlib.md5(js.encode("utf-8")).hexdigest()[:8]
        if "--apply" in sys.argv:
            out.mkdir(parents=True, exist_ok=True)
            f = out / ("i18n-%s.js" % code)
            if not f.exists() or f.read_text(encoding="utf-8") != js:
                f.write_text(js, encoding="utf-8")
        APPS[SIG_LANG_SLUGS[code]] = dict(base, title=m["title"], page_title=m["page_title"], tag=m["tag"], desc=m["desc"], src="signals", js_path="signals/js/signals.js",
                                          logo_from="signals", lang=code, og_locale=m["og_locale"], doc_title=m["doc_title"], tr=P["s"], rtl=m["dir"] == "rtl",
                                          pre_js=base.get("pre_js", []) + ["/signals/js/i18n-%s.js?v=%s" % (code, v)], head_extra=hreflang,
                                          vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code), "SGATTR": ' lang="%s"%s' % (code, ' dir="rtl"' if m["dir"] == "rtl" else ""),
                                                "IWLINK": "/iran-war-tracker" + SIG_LANG_SLUGS[code][len("signals"):]})


_signals_pages()



# ---------- MES Iran War Tracker in other languages (2026-12-10) ----------
# Same scheme as Market Signals: one script (iran-war-tracker/js/iran-war-tracker.js); every UI string goes through MESIran.T(english);
# translations = tool_apps_src/iran-war-tracker/i18n/<code>.json ({meta, s}); key list = i18n/en.json from `node .../i18n/extract.js`
# (`--check -v` lists what is missing). The build writes mes.fm/iran-war-tracker/js/i18n-<code>.js (window.IW_I18N); FAQ = seo/<code>.html.
# Hand-entered event descriptions stay in English (with their English sources) on every page.
IW_LANG_SLUGS = {"fa": "iran-war-tracker-fa", "ar": "iran-war-tracker-ar", "es": "iran-war-tracker-es", "pt-BR": "iran-war-tracker-pt", "tr": "iran-war-tracker-tr",
                 "ru": "iran-war-tracker-ru", "zh-CN": "iran-war-tracker-zh", "hi": "iran-war-tracker-hi", "id": "iran-war-tracker-id", "vi": "iran-war-tracker-vi",
                 "de": "iran-war-tracker-de", "fr": "iran-war-tracker-fr"}


def _iran_pages():
    import hashlib
    d = SRC / "iran-war-tracker" / "i18n"
    packs = {c: json.loads((d / (c + ".json")).read_text(encoding="utf-8")) for c in IW_LANG_SLUGS if (d / (c + ".json")).exists()}
    codes = ["en"] + [c for c in IW_LANG_SLUGS if c in packs]
    path = lambda c: "/iran-war-tracker" if c == "en" else "/" + IW_LANG_SLUGS[c]
    name = lambda c: "English" if c == "en" else packs[c]["meta"]["name"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="https://mes.fm%s" />' % (c, path(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="https://mes.fm/iran-war-tracker" />'

    def switcher(code):
        label = "Language" if code == "en" else packs[code]["meta"]["lang_label"]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (path(c), c, c, ' aria-current="page"' if c == code else "", name(c)) for c in codes)
        return '\t\t<nav class="iw-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (label, name(code), items)
    base = APPS["iran-war-tracker"]
    base.update(head_extra=hreflang, vars={"SEO": "@seo/en.html", "LANGSW": switcher("en"), "IWATTR": ""})
    out = SITE / "iran-war-tracker" / "js"
    for code, P in packs.items():
        m = P["meta"]
        js = "window.IW_I18N = " + json.dumps({"code": code, "name": m["name"], "locale": m["locale"], "dir": m["dir"], "s": P["s"]}, ensure_ascii=False, separators=(",", ":")) + ";\n"
        v = hashlib.md5(js.encode("utf-8")).hexdigest()[:8]
        if "--apply" in sys.argv:
            out.mkdir(parents=True, exist_ok=True)
            f = out / ("i18n-%s.js" % code)
            if not f.exists() or f.read_text(encoding="utf-8") != js:
                f.write_text(js, encoding="utf-8")
        APPS[IW_LANG_SLUGS[code]] = dict(base, title=m["title"], page_title=m["page_title"], tag=m["tag"], desc=m["desc"], meta_desc=m["desc"], src="iran-war-tracker",
                                         js_path="iran-war-tracker/js/iran-war-tracker.js", logo_from="iran-war-tracker", lang=code, og_locale=m["og_locale"],
                                         doc_title=m["doc_title"], tr=P["s"], rtl=m["dir"] == "rtl",
                                         pre_js=base.get("pre_js", []) + ["/iran-war-tracker/js/i18n-%s.js?v=%s" % (code, v)], head_extra=hreflang,
                                         vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code), "IWATTR": ' lang="%s"%s' % (code, ' dir="rtl"' if m["dir"] == "rtl" else "")})


_iran_pages()

# ---------- MES AI in other languages (2026-11-19) ----------
# Same scheme as Market Signals: one page script (ai/js/ai.js); every UI string goes through T(english) in app.js, translations are
# tool_apps_src/ai/i18n/<code>.json ({meta, s: {English: translation}}; key list = i18n/en.json from `node tool_apps_src/ai/i18n/extract.js`,
# `... --check -v` lists what is missing). The build writes mes.fm/ai/js/i18n-<code>.js (window.AI_I18N) and fills {{tr:...}};
# the explanation / FAQ is seo/<code>.html. The page sends its language with each chat quote, and the server tells the model to answer in it
# (MESAI.systemFor(model, lang)). A missing language file is simply not built.
AI_LANG_SLUGS = {"es": "ai-es", "pt-BR": "ai-pt", "fr": "ai-fr", "de": "ai-de", "tr": "ai-tr", "ru": "ai-ru", "zh-CN": "ai-zh",
                 "hi": "ai-hi", "id": "ai-id", "vi": "ai-vi", "ar": "ai-ar", "fa": "ai-fa"}


def _ai_pages():
    import hashlib
    d = SRC / "ai" / "i18n"
    packs = {c: json.loads((d / (c + ".json")).read_text(encoding="utf-8")) for c in AI_LANG_SLUGS if (d / (c + ".json")).exists()}
    codes = ["en"] + [c for c in AI_LANG_SLUGS if c in packs]
    path = lambda c: "/ai" if c == "en" else "/" + AI_LANG_SLUGS[c]
    name = lambda c: "English" if c == "en" else packs[c]["meta"]["name"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="https://mes.fm%s" />' % (c, path(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="https://mes.fm/ai" />'

    def switcher(code):
        if len(codes) < 2:
            return ""
        label = "Language" if code == "en" else packs[code]["meta"]["lang_label"]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (path(c), c, c, ' aria-current="page"' if c == code else "", name(c)) for c in codes)
        return '\t\t<nav class="ai-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (label, name(code), items)
    base = APPS["ai"]
    base.update(head_extra=hreflang, vars={"SEO": "@seo/en.html", "LANGSW": switcher("en"), "AIATTR": ""})
    out = SITE / "ai" / "js"
    for code, P in packs.items():
        m = P["meta"]
        js = "window.AI_I18N = " + json.dumps({"code": code, "name": m["name"], "locale": m["locale"], "dir": m["dir"], "s": P["s"]}, ensure_ascii=False, separators=(",", ":")) + ";\n"
        v = hashlib.md5(js.encode("utf-8")).hexdigest()[:8]
        if "--apply" in sys.argv:
            out.mkdir(parents=True, exist_ok=True)
            f = out / ("i18n-%s.js" % code)
            if not f.exists() or f.read_text(encoding="utf-8") != js:
                f.write_text(js, encoding="utf-8")
        APPS[AI_LANG_SLUGS[code]] = dict(base, title=m["title"], page_title=m["page_title"], tag=m["tag"], desc=m["desc"], meta_desc=m["meta_desc"], src="ai", js_path="ai/js/ai.js",
                                         logo_from="ai", lang=code, og_locale=m["og_locale"], doc_title=m["doc_title"], tr=P["s"], rtl=m["dir"] == "rtl",
                                         pre_js=base.get("pre_js", []) + ["/ai/js/i18n-%s.js?v=%s" % (code, v)], head_extra=hreflang,
                                         vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code), "AIATTR": ' lang="%s"%s' % (code, ' dir="rtl"' if m["dir"] == "rtl" else "")})


_ai_pages()


# ---------- MES Audio Editor in other languages (2026-11-22; India is most of the /audio traffic) ----------
# Same scheme as Market Signals / MES AI: one page script (audio/js/audio.js); every UI string goes through T(english) in app.js, translations are
# tool_apps_src/audio/i18n/<code>.json ({meta, s: {English: translation}}; key list = i18n/en.json from `node tool_apps_src/audio/i18n/extract.js`,
# `... --check -v` lists what is missing). The build writes mes.fm/audio/js/i18n-<code>.js (window.AU_I18N) and fills {{tr:...}};
# the explanation / FAQ is seo/<code>.html. Urdu is right-to-left inside the page text only (the timeline and the site shell stay LTR).
# A missing language file is simply not built.
AU_LANG_SLUGS = {"hi": "audio-editor-hindi", "bn": "audio-editor-bangla", "ta": "audio-editor-tamil", "te": "audio-editor-telugu", "mr": "audio-editor-marathi",
                 "ur": "audio-editor-urdu", "es": "editor-de-audio", "pt-BR": "editor-de-audio-pt", "id": "editor-audio"}


def _audio_pages():
    import hashlib
    d = SRC / "audio" / "i18n"
    packs = {c: json.loads((d / (c + ".json")).read_text(encoding="utf-8")) for c in AU_LANG_SLUGS if (d / (c + ".json")).exists()}
    codes = ["en"] + [c for c in AU_LANG_SLUGS if c in packs]
    path = lambda c: "/audio" if c == "en" else "/" + AU_LANG_SLUGS[c]
    name = lambda c: "English" if c == "en" else packs[c]["meta"]["name"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="https://mes.fm%s" />' % (c, path(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="https://mes.fm/audio" />'

    def switcher(code):
        if len(codes) < 2:
            return ""
        label = "Language" if code == "en" else packs[code]["meta"]["lang_label"]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (path(c), c, c, ' aria-current="page"' if c == code else "", name(c)) for c in codes)
        return '\t\t<nav class="au-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (label, name(code), items)
    base = APPS["audio"]
    base.update(head_extra=hreflang if len(codes) > 1 else "", vars={"SEO": "@seo/en.html", "LANGSW": switcher("en"), "AUATTR": ""})
    out = SITE / "audio" / "js"
    for code, P in packs.items():
        m = P["meta"]
        js = "window.AU_I18N = " + json.dumps({"code": code, "name": m["name"], "locale": m["locale"], "dir": m["dir"], "s": P["s"]}, ensure_ascii=False, separators=(",", ":")) + ";\n"
        v = hashlib.md5(js.encode("utf-8")).hexdigest()[:8]
        if "--apply" in sys.argv:
            out.mkdir(parents=True, exist_ok=True)
            f = out / ("i18n-%s.js" % code)
            if not f.exists() or f.read_text(encoding="utf-8") != js:
                f.write_text(js, encoding="utf-8")
        APPS[AU_LANG_SLUGS[code]] = dict(base, title=m["title"], page_title=m["page_title"], tag=m["tag"], desc=m["desc"], meta_desc=m["meta_desc"], src="audio", js_path="audio/js/audio.js",
                                         logo_from="audio", lang=code, og_locale=m["og_locale"], doc_title=m["doc_title"], tr=P["s"], rtl=m["dir"] == "rtl",
                                         pre_js=["/audio/js/i18n-%s.js?v=%s" % (code, v)] + base.get("pre_js", []), head_extra=hreflang,
                                         vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code), "AUATTR": ' lang="%s"%s' % (code, ' dir="rtl"' if m["dir"] == "rtl" else "")})


_audio_pages()


# ---------- GPA Calculator in other languages (2026-12-03) ----------
# Same scheme as the Audio Editor: one page script (gpacalculator/js/gpacalculator.js); every UI string goes through T(english) in app.js, translations are
# tool_apps_src/gpacalculator/i18n/<code>.json ({meta, s: {English: translation}}; key list = i18n/en.json from `node tool_apps_src/gpacalculator/i18n/extract.js`,
# `... --check -v` lists what is missing). The build writes mes.fm/gpacalculator/js/i18n-<code>.js (window.GP_I18N) and fills {{tr:...}}; the FAQ is seo/<code>.html.
GP_LANG_SLUGS = {"es": "calculadora-gpa", "fr": "calculateur-gpa", "pt-BR": "calculadora-gpa-pt", "zh-CN": "gpa-jisuanqi", "hi": "gpa-calculator-hindi"}


def _gpa_pages():
    import hashlib
    d = SRC / "gpacalculator" / "i18n"
    packs = {c: json.loads((d / (c + ".json")).read_text(encoding="utf-8")) for c in GP_LANG_SLUGS if (d / (c + ".json")).exists()}
    codes = ["en"] + [c for c in GP_LANG_SLUGS if c in packs]
    path = lambda c: "/gpacalculator" if c == "en" else "/" + GP_LANG_SLUGS[c]
    name = lambda c: "English" if c == "en" else packs[c]["meta"]["name"]
    hreflang = "".join('<link rel="alternate" hreflang="%s" href="https://mes.fm%s" />' % (c, path(c)) for c in codes) + '<link rel="alternate" hreflang="x-default" href="https://mes.fm/gpacalculator" />'

    def switcher(code):
        if len(codes) < 2:
            return ""
        label = "Language" if code == "en" else packs[code]["meta"]["lang_label"]
        items = "".join('<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>' % (path(c), c, c, ' aria-current="page"' if c == code else "", name(c)) for c in codes)
        return '\t\t<nav class="gp-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>' % (label, name(code), items)
    base = APPS["gpacalculator"]
    base.update(head_extra=hreflang if len(codes) > 1 else "", vars={"SEO": "@seo/en.html", "LANGSW": switcher("en"), "GPATTR": ""})
    out = SITE / "gpacalculator" / "js"
    for code, P in packs.items():
        m = P["meta"]
        js = "window.GP_I18N = " + json.dumps({"code": code, "s": P["s"]}, ensure_ascii=False, separators=(",", ":")) + ";\n"
        v = hashlib.md5(js.encode("utf-8")).hexdigest()[:8]
        if "--apply" in sys.argv:
            out.mkdir(parents=True, exist_ok=True)
            f = out / ("i18n-%s.js" % code)
            if not f.exists() or f.read_text(encoding="utf-8") != js:
                f.write_text(js, encoding="utf-8")
        APPS[GP_LANG_SLUGS[code]] = dict(base, title=m["title"], page_title=m["page_title"], tag=m["tag"], desc=m["desc"], meta_desc=m["meta_desc"], src="gpacalculator",
                                         js_path="gpacalculator/js/gpacalculator.js", logo_from="gpacalculator", lang=code, og_locale=m["og_locale"], doc_title=m["doc_title"], tr=P["s"],
                                         pre_js=["/gpacalculator/js/i18n-%s.js?v=%s" % (code, v)] + base.get("pre_js", []), head_extra=hreflang,
                                         vars={"SEO": "@seo/%s.html" % code, "LANGSW": switcher(code), "GPATTR": ' lang="%s"' % code})


_gpa_pages()
LEGACY_SEL = re.compile(r"\.outer-container|\.outer-page-content|\.side-bar|\.page-box|^img$|^table$")


def light_accent(hex_color, bg="#1a1a1a", target=6.0):
    """The accent lightened (same hue) until it reads on the dark-mode page background: used for links, outlines and filled buttons in dark mode."""
    import colorsys

    def lin(c):
        c /= 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    def lum(rgb):
        return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    bgc = tuple(int(bg.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    hh, ll, ss = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    while ll < 0.95:
        rr, gg, bb = (round(v * 255) for v in colorsys.hls_to_rgb(hh, ll, ss))
        if (lum((rr, gg, bb)) + 0.05) / (lum(bgc) + 0.05) >= target:
            break
        ll += 0.01
    return "#%02x%02x%02x" % (rr, gg, bb)


def css_items(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    items, i, n = [], 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        depth, k = 1, j + 1
        while k < n and depth:
            depth += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        items.append((css[i:j].strip(), css[j + 1:k - 1]))
        i = k
    return items


def scope(css):
    out = []
    for sel, body in css_items(css):
        if sel.startswith("@media"):
            if "768" in sel and LEGACY_SEL.search(body):
                continue  # the repo-wide responsive fix block, not part of the app
            inner = scope(body)
            if inner:
                out.append("\t%s {\n%s\n\t}" % (sel, inner))
            continue
        parts = []
        for s in re.split(r",(?![^(]*\))", sel):
            s = s.strip()
            if not s or LEGACY_SEL.search(s) or s.startswith("html"):
                continue
            parts.append("#main-content" + s[4:] if re.match(r"^body\b", s) else "#main-content " + s)
        if parts:
            out.append("\t%s {%s}" % (",\n\t".join(parts), re.sub(r"\s+", " ", body).strip()))
    return "\n".join(out)


def build(slug, cfg, old, tpl):
    style = re.search(r"<style[^>]*>(.*?)</style>", old, re.S)
    desc = re.search(r'<meta name="description" content="([^"]*)"', old).group(1)
    body_open = re.search(r"<body[^>]*>", old).end()
    ends = [old.find(m, body_open) for m in ('<h2><a href="https://mes.fm/links/">', '<div style="clear: both;"></div>')]
    end = min(e for e in ends if e >= 0)
    content = old[body_open:end]
    # drop the old page's chrome: ad divs, header/h1, stray async ad scripts
    content = re.sub(r'<div style="text-align: center;[^"]*">\s*<script async src="https://pagead2[^<]*</script>\s*</div>', "", content, flags=re.S)
    content = re.sub(r"<script async src=\"https://pagead2[^<]*</script>", "", content, flags=re.S)
    content = re.sub(r"<header>\s*<h1>.*?</h1>\s*</header>", "", content, flags=re.S)
    # unit-conversion's h1 doubles as the expand/collapse-all toggle: keep the behaviour as a sub-heading
    content = re.sub(r'<h1 class="list-header" onclick="toggleAllLists\(\)">[^<]*(<span id="arrowIconAll"[^>]*>[^<]*</span>)\s*</h1>',
                     r'<h2 class="list-header" onclick="toggleAllLists()">All converters \1</h2>', content, flags=re.S)
    content = re.sub(r"<h1[^>]*>.*?</h1>", "", content, count=1, flags=re.S)
    ld = json.dumps({"@context": "https://schema.org", "@type": "WebApplication", "name": cfg["title"],
                     "url": "https://mes.fm/" + slug, "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any",
                     "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "description": desc}, ensure_ascii=False)
    page = tpl
    # the shell paints every <a> white (for the nav bar / footer); inside the tool, links get the tool colour again
    link_css = "\t#main-content {overflow-x: auto;}   /* wide tables / big inputs scroll inside the tool instead of the page */\n\t#main-content a {color: %s; text-decoration: underline !important;}\n\t#main-content a:hover {color: %s;}\n" % (cfg["accent"], cfg["dark"])
    fills = {"@@TOOL_CSS@@": link_css + (scope(style.group(1)) if style else ""), "@@CONTENT@@": content.strip("\n"), "@@SCRIPTS@@": "",
             "@@LDJSON@@": ld, "@@DESC@@": desc.replace('"', "&quot;"), "@@TITLE@@": cfg["title"], "@@SLUG@@": slug,
             "@@TAGLINE@@": cfg["tag"], "@@PAGE_TITLE@@": cfg["page_title"], "@@PAGE_DESC@@": desc,
             "@@ACCENT@@": cfg["accent"], "@@ACCENT_DARK@@": cfg["dark"]}
    for k in ("@@TOOL_CSS@@", "@@CONTENT@@", "@@LDJSON@@"):     # big / unescaped ones first so their text is never re-scanned
        page = page.replace(k, fills[k])
    for k, v in fills.items():
        if k not in ("@@TOOL_CSS@@", "@@CONTENT@@", "@@LDJSON@@"):
            page = page.replace(k, v)
    # these are calculators, not tools-hub tools: the info-bar's section link goes to the calculators page
    page = page.replace("href='https://mes.fm/tools.html'>Tools</a>", "href='https://mes.fm/calculators.html'>Calculators</a>")
    return page


# iPhone apps (released 2026-10-30): pages whose calculator is also an App Store app get an "iPhone App" link in the info bar (hide-able
# utility item after Tools), in the burger menu (before Browser Extensions: app links rank above extensions) and a small pill under the page
# description. All three carry `mes-applink`, which the apps' build-www.py scripts never extract (they only take the tool's own block).
_APP_FIT = ("MES Fitness Calculators", "https://apps.apple.com/us/app/id6824113713")
APP_STORE = {
    "bmicalculator": ("MES BMI Calculator", "https://apps.apple.com/us/app/id6824009307"),
    "gradecalculator": ("MES Grade Calculator", "https://apps.apple.com/us/app/id6824035179"),
    "weighted-average-calculator": ("MES Grade Calculator", "https://apps.apple.com/us/app/id6824035179"),
    "gpacalculator": ("MES GPA Calculator", "https://apps.apple.com/us/app/id6824052607"),
    "polls": ("MES Polls", "https://apps.apple.com/us/app/id6833587418"),
    "copy-text": ("MES Copy Text", "https://apps.apple.com/us/app/id6836608312"),
    "audio": ("MES Audio Editor & Recorder", "https://apps.apple.com/us/app/id6837411404"),
    "car-sandbox": ("MES Car Sandbox", "https://apps.apple.com/us/app/id6841189194"),
    "blocks": ("MES Falling Blocks", "https://apps.apple.com/us/app/id6845909584"),
    "storage": ("MES Storage", "https://apps.apple.com/us/app/id6846637645"),
    "gps-camera": ("MES GPS Map Camera", "https://apps.apple.com/us/app/id6847478686"),
    "bible": ("MES Bible", "https://apps.apple.com/us/app/id6847975052"),
    "scan": ("MES Scanner", "https://apps.apple.com/us/app/id6846637539"),
    "free-kick": ("MES Free Kicks", "https://apps.apple.com/us/app/id6847472156"),
    "landsnip": ("MES Landsnip", "https://apps.apple.com/us/app/id6851357290"),
    "avatar": ("MES Avatar", "https://apps.apple.com/us/app/id6851374973"),
    "bubble-burst": ("MES Bubble Burst", "https://apps.apple.com/us/app/id6850784010"),
    "notes": ("MES Notes", "https://apps.apple.com/us/app/id6851542052"),
    "docx": ("MES Docx", "https://apps.apple.com/us/app/id6851543192"),
    "text": ("MES Text", "https://apps.apple.com/us/app/id6851542766"),
    "video": ("MES Video Editor", "https://apps.apple.com/us/app/id6851840033"),
    "photo": ("MES Photo Editor", "https://apps.apple.com/us/app/id6851834817"),
    "draw": ("MES Draw", "https://apps.apple.com/us/app/id6851835165"),
    **{s: ("MES Calendar", "https://apps.apple.com/us/app/id6851872045") for s in ("calendar", "reminder")},
    **{s: ("MES Music", "https://apps.apple.com/us/app/id6851825191") for s in ("chords", "metronome", "tuner")},
    # MES Weather, MES Converter and the bundles (Simulators, Calculators, Math, Tools, Typing Test, Sky) are not here: main_js/app-links.js shows those from apps.json
    **{s: ("MES Gallery", "https://apps.apple.com/us/app/id6850480337") for s in ("gallery", "watch")},
    **{s: ("MES Kids", "https://apps.apple.com/us/app/id6841188586") for s in ("kids", "kids-flashcards", "kids-animal-sounds", "kids-abc", "kids-shapes",
                                                                           "kids-numbers", "kids-math", "kids-bible")},
    **{s: ("MES PDF", "https://apps.apple.com/us/app/id6840862916") for s in ("pdf", "pdf-tools", "merge-pdf", "split-pdf", "organize-pdf",
                                                                       "jpg-to-pdf", "pdf-to-jpg", "compress-pdf")},
    **{s: ("MES Timer", "https://apps.apple.com/us/app/id6833587925") for s in ("timer", "countdown-timer", "stopwatch", "alarm-clock",
                                                                            "pomodoro-timer", "interval-timer", "countdown-to-date")},
    **{s: _APP_FIT for s in ("bmr-calculator", "tdee-calculator", "body-fat-calculator", "ideal-weight-calculator", "waist-to-hip-ratio-calculator",
                             "macro-calculator", "protein-intake-calculator", "water-intake-calculator", "heart-rate-zone-calculator",
                             "calories-burned-calculator", "pace-calculator", "one-rep-max-calculator", "sleep-calculator")},
}
_PHONE = ('<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" style="width:1.1em;height:1.1em;vertical-align:-0.2em;margin-right:0.4em;" fill="none" '
          'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2.5"></rect><path d="M11 18.5h2"></path></svg>')


# The Android key of each app on /mobile-apps (main_js/android-testers.js APPS): the note links /mobile-apps#android-<key>.
APP_ANDROID = {"MES BMI Calculator": "bmi", "MES Grade Calculator": "grade", "MES GPA Calculator": "gpa", "MES Fitness Calculators": "fitness",
               "MES Polls": "polls", "MES Copy Text": "copytext", "MES Audio Editor & Recorder": "audio", "MES Car Sandbox": "car",
               "MES PDF": "pdf", "MES Timer": "timer", "MES Falling Blocks": "blocks", "MES Storage": "storage",
               "MES GPS Map Camera": "gpscamera", "MES Bible": "bible", "MES Kids": "kids", "MES Scanner": "scan", "MES Free Kicks": "freekick",
               "MES Gallery": "gallery", "MES Landsnip": "landsnip", "MES Avatar": "avatar", "MES Bubble Burst": "dyeburst",
               "MES Notes": "notes", "MES Docx": "docx", "MES Text": "text", "MES Video Editor": "video", "MES Photo Editor": "photo", "MES Draw": "draw",
               "MES Calendar": "calendar", "MES Music": "music"}
# every app in APP_STORE is on Android too: a missing one silently lost its "Get on Android" link (GPS Camera and Bible, 2026-12-21)
assert not {n for n, _ in APP_STORE.values()} - set(APP_ANDROID), "add these to APP_ANDROID: %s" % sorted({n for n, _ in APP_STORE.values()} - set(APP_ANDROID))

APP_NOTE_CSS = ('.mes-apppill{display:flex;align-items:center;flex-wrap:wrap;gap:.3em .9em;width:fit-content;max-width:100%;box-sizing:border-box;margin:.5em 0 .3em;'
                'padding:.2em .2em .2em .85em;border:1px solid currentColor;border-radius:1.4em;font-size:.95em;line-height:1.35}'
                '.mes-apppill[hidden]{display:none}.mes-apppill__t{display:flex;align-items:center;gap:.4em;opacity:.85}'
                '.mes-apppill__t svg{flex:none;margin:0!important}.mes-apppill a{font-weight:700;text-decoration:none;white-space:nowrap;padding:.2em 0}'
                '.mes-apppill a:hover{text-decoration:underline}.mes-apppill a{color:#1560b0!important;text-decoration:none!important}body.dark-mode .mes-apppill a{color:#8cc4ff!important}'
                '.mes-apppill__x{flex:none;display:flex;align-items:center;justify-content:center;width:1.9em;height:1.9em;padding:0;margin:0 0 0 -.4em;border:0;border-radius:50%;'
                'background:none;color:inherit;font:inherit;font-size:1.25em;line-height:1;cursor:pointer;opacity:.7}'
                '.mes-apppill__x:hover,.mes-apppill__x:focus-visible{opacity:1;background:rgba(127,127,127,.22)}')


def app_pill(name, url):
    """One small row under the page description (2026-12-06, /edits ed7e004be8b1): "Free app: Download on iPhone · Get on Android", with a
    close button (hidden per app in localStorage). Android goes to the app's steps on /mobile-apps (android-testers.js hides its own big note
    on pages that have this row)."""
    key = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    andr = APP_ANDROID.get(name)
    links = '<a href="%s" target="_blank" rel="noopener" title="%s on the App Store">Download on iPhone</a>' % (url, name)
    if andr:
        links += '<a href="/mobile-apps#android-%s" title="%s on Android">Get on Android</a>' % (andr, name)
    return ('<p class="mes-applink mes-apppill" id="mes-apppill" data-app="%s"><span class="mes-apppill__t">%sFree app:</span>%s'
            '<button type="button" class="mes-apppill__x" aria-label="Close" title="Hide this note">&times;</button></p>'
            '<script>(function(){var p=document.getElementById("mes-apppill");if(!p)return;var k="mes-apppill:"+p.getAttribute("data-app");'
            'try{if(localStorage.getItem(k))p.hidden=true}catch(e){}p.querySelector("button").onclick=function(){p.hidden=true;try{localStorage.setItem(k,"1")}catch(e){}}})()</script>'
            '<style>%s</style>' % (key, _PHONE, links, APP_NOTE_CSS))


def add_app_links(page, slug):
    if slug not in APP_STORE or "mes-applink" in page:
        return page
    name, url = APP_STORE[slug]
    title = "Get the free %s app on the App Store" % name
    info = ('<li class="info-bar__item info-bar__item--utility mes-applink" style="display:none !important;"><a class="info-bar__item__text" href="%s" target="_blank" '
            'rel="noopener" title="%s">%siPhone App</a></li>' % (url, title, _PHONE))
    nav = '<li class="navbar__item mes-applink"><a class="navbar__link" href="%s" target="_blank" rel="noopener" title="%s">%siPhone App</a></li>' % (url, title, _PHONE)
    pill = app_pill(name, url)
    tools = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='https://mes.fm/tools.html'>Tools</a></li>"
    be = '<li class="navbar__item"><a class="navbar__link" href="/browser">Browser Extensions</a></li>'
    page = page.replace(tools, tools + info, 1).replace(be, nav + be, 1)
    import re as _re
    page = _re.sub(r'(<p class="page-description">.*?</p>)', lambda m: m.group(1) + pill, page, count=1, flags=_re.S)
    return page


def _plain(h):
    """HTML fragment -> plain text for JSON-LD (tags dropped, entities decoded, spaces folded)."""
    import html as _h
    return re.sub(r"\s+", " ", _h.unescape(re.sub(r"<[^>]+>", "", h))).strip()


def faq_pairs(content):
    """[(question, answer)] from the .tu-seo block: <h4>Q</h4> + the <p>s after it, or <dt>Q</dt><dd>A</dd>."""
    i = content.find('class="tu-seo')
    seo = content[i:] if i >= 0 else content
    out = []
    for m in re.finditer(r"<h4[^>]*>([\s\S]*?)</h4>\s*((?:<p[^>]*>[\s\S]*?</p>\s*)+)", seo):
        out.append((_plain(m.group(1)), _plain(m.group(2))))
    for m in re.finditer(r"<dt[^>]*>([\s\S]*?)</dt>\s*<dd[^>]*>([\s\S]*?)</dd>", seo):
        out.append((_plain(m.group(1)), _plain(m.group(2))))
    return [(q, a) for q, a in out if q and a]


def build_from_source(slug, cfg, tpl):
    d = SRC / cfg.get("src", slug)    # `src`: share another app's source folder (the Timer family: one script, several pages)
    css = (SRC / "_shared.css").read_text(encoding="utf-8")
    for extra in cfg.get("css_extra", []):    # shared CSS of a family of apps (e.g. _cas.css), before the app's own
        css += "\n" + (SRC / extra).read_text(encoding="utf-8")
    if (d / "app.css").exists():
        css += "\n" + (d / "app.css").read_text(encoding="utf-8")
    css = (css.replace("@@ACCENT_LIGHT@@", light_accent(cfg["accent"])).replace("@@ACCENT@@", cfg["accent"]).replace("@@ACCENT_DARK@@", cfg["dark"]).replace("@@TINT@@", cfg["tint"])
           .replace("var(--tint)", cfg["tint"]))
    content = (d / cfg.get("content", "content.html")).read_text(encoding="utf-8")
    for k, v in cfg.get("vars", {}).items():       # {{KEY}} placeholders in a shared content template; a value starting with "@" is a file in the source folder
        content = content.replace("{{%s}}" % k, (d / v[1:]).read_text(encoding="utf-8").strip("\n") if v.startswith("@") else v)
    # {{tr:English text}} = that text in the page's language (Market Signals: cfg['tr'] = {English: translation}; English pages just drop the marker)
    content = re.sub(r"\{\{tr:([\s\S]*?)\}\}", lambda m: (cfg.get("tr") or {}).get(m.group(1)) or m.group(1), content)
    if cfg.get("i18n") is not None:   # {{t:key}} = a UI string of the page's language (the BMI pages: tool_apps_src/bmicalculator/i18n.js)
        content = re.sub(r"\{\{t:(\w+)\}\}", lambda m: cfg["i18n"][m.group(1)], content)
        assert "{{" not in content, re.findall(r"\{\{[^}]*\}\}", content)[:3]
        content = re.sub(r'<option value="[a-z]+"></option>', "", content)    # an option whose label is empty in this language is not offered (the BMI India scale)
    desc = cfg["desc"]
    ldd = {"@context": "https://schema.org", "@type": "WebApplication", "name": cfg["title"],
           "url": "https://mes.fm/" + slug, "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any",
           "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "description": desc}
    if cfg.get("ld_type"):            # a page that is not a tool (the birthday month lists): only what is true of it
        ldd = {"@context": "https://schema.org", "@type": cfg["ld_type"], "name": cfg["page_title"], "url": "https://mes.fm/" + slug, "description": desc}
    if cfg.get("lang"):
        ldd["inLanguage"] = cfg["lang"]
    ld = json.dumps(ldd, ensure_ascii=False)
    # faq_ld: the page's own questions (<h4>/<dt> question + the <p>/<dd> answer after it, inside .tu-seo) also go out as FAQPage JSON-LD;
    # howto: {name, steps: [...]} -> HowTo JSON-LD (2026-12-06, the Percentage Calculator's SEO pass applied to the tool-shell calculators)
    extra_ld = []
    if cfg.get("faq_ld"):
        qa = faq_pairs(content)
        assert qa, "%s: faq_ld but no <h4>/<dt> questions found in .tu-seo" % slug
        extra_ld.append({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in qa]})
    if cfg.get("howto"):
        h = cfg["howto"]
        extra_ld.append({"@context": "https://schema.org", "@type": "HowTo", "name": h["name"],
                         "step": [{"@type": "HowToStep", "position": i + 1, "text": t} for i, t in enumerate(h["steps"])]})
    for x in extra_ld:
        if cfg.get("lang"):
            x["inLanguage"] = cfg["lang"]
        ld += '\n    </script>\n    <script type="application/ld+json">\n        ' + json.dumps(x, ensure_ascii=False).replace("</", "<\\/")
    scripts = "".join('<script src="%s" defer></script>' % u for u in cfg.get("pre_js", []))
    if slug in STAGE_CTL:             # the shared View bar (Small / Medium / Large, corner grip, Fill window) above the simulation boxes
        scripts += '<script src="/main_js/stage-ctl.js?v=2" defer></script>'
    jsrel = cfg.get("js_path", "%s/js/%s.js" % (slug, slug))       # where the page script is served from (js_path: a page that lives inside another site's folder)
    scripts += '<script src="/%s?v=%s" defer></script>' % (jsrel, cfg["js_v"])
    page = tpl
    if "HUB-THEATRE-HEAD" in (cfg.get("head_extra") or ""):    # PAGE3_HEAD alone is only the restore snippet: the Standard | Wide | Theatre switch also needs
        if "data-page-modes" not in content:                 # data-page-modes="3" on the tool root + hub-theatre.js (/edits shipped without them, 2026-11-17)
            content = re.sub(r'(<div class="tu\b[^"]*")', r'\1 data-page-modes="3"', content, count=1)
        if "hub-theatre.js" not in content:
            content = content.rstrip("\n") + '\n\t<script src="/main_js/hub-theatre.js?v=2" defer></script>\n'
        assert "data-page-modes" in content, "%s: PAGE3_HEAD but no <div class=\"tu ...\"> to put data-page-modes on" % slug
    for k, v in (("@@TOOL_CSS@@", css), ("@@CONTENT@@", content.strip("\n")), ("@@LDJSON@@", ld)):
        page = page.replace(k, v)
    if cfg.get("head_extra"):
        page = page.replace("</title>", "</title>" + cfg["head_extra"], 1)
    meta_desc = cfg.get("meta_desc", desc)   # meta_desc: a shorter text for <meta name=description> / og / twitter (Google shows ~920 px); the page and JSON-LD keep desc
    for k, v in {"@@SCRIPTS@@": scripts, "@@DESC@@": meta_desc.replace('"', "&quot;"), "@@TITLE@@": cfg["title"], "@@SLUG@@": slug,
                 "@@TAGLINE@@": cfg["tag"], "@@PAGE_TITLE@@": cfg["page_title"], "@@PAGE_DESC@@": desc,
                 "@@ACCENT@@": cfg["accent"], "@@ACCENT_DARK@@": cfg["dark"]}.items():
        page = page.replace(k, v)
    if cfg.get("rtl"):                # a right-to-left language (Persian, Arabic): the page's own title, tagline and description run right to left; the shared site shell stays LTR
        for a in ('<h1 class="page-title"', '<p class="page-description"', '<p class="tag-line"'):
            page = page.replace(a, a.replace(' class=', ' dir="rtl" class='), 1)
    if cfg.get("lang"):               # a page in another language: <html lang>, og:locale
        page = page.replace('<html lang="en">', '<html lang="%s">' % cfg["lang"], 1)
        page = page.replace('<meta property="og:description"', '<meta property="og:locale" content="%s" />        <meta property="og:description"' % cfg.get("og_locale", cfg["lang"]), 1)
    if cfg.get("doc_title"):          # <title> / og:title / twitter:title other than "<title> | Math Easy Solutions"
        dt = cfg["doc_title"].replace('"', "&quot;")
        for old_t in ("<title>%s | Math Easy Solutions</title>" % cfg["title"], '<meta property="og:title" content="%s | Math Easy Solutions" />' % cfg["title"], '<meta name="twitter:title" content="%s">' % cfg["title"]):
            assert old_t in page, old_t
        page = page.replace("<title>%s | Math Easy Solutions</title>" % cfg["title"], "<title>%s</title>" % dt, 1)
        page = page.replace('<meta property="og:title" content="%s | Math Easy Solutions" />' % cfg["title"], '<meta property="og:title" content="%s" />' % dt, 1)
        page = page.replace('<meta name="twitter:title" content="%s">' % cfg["title"], '<meta name="twitter:title" content="%s">' % dt, 1)
    if cfg.get("logo_v"):             # a new picture in <slug>/img/logo.png: browsers fetch it again
        page = page.replace("/%s/img/logo.png?v=2" % slug, "/%s/img/logo.png?v=%s" % (slug, cfg["logo_v"]))
    if cfg.get("logo_from"):          # the same brand's logo / favicon / share image, but this page's own name, links and Home
        page = page.replace("/%s/img/logo" % slug, "/%s/img/logo" % cfg["logo_from"])
    page = add_app_links(page, slug)
    # these are calculators: the info bar reads Home | Calculators | Tools (cross-link both ways, see add_cross_links.py)
    tools_li = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='https://mes.fm/tools.html'>Tools</a></li>"
    page = page.replace(tools_li, "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='https://mes.fm/calculators'>Calculators</a></li>" + tools_li.replace("tools.html", "tools"))
    if cfg.get("tools_extra"):        # an extra info-bar tab right after Tools (Extensions on the browser-extension pages)
        tools_here = tools_li.replace("tools.html", "tools")
        assert tools_here in page
        page = page.replace(tools_here, tools_here + cfg["tools_extra"], 1)
    if cfg.get("no_ads"):             # ad-free page: drop the deferred AdSense loader + the Auto-ads placement guard (they sit between the GTM block and </head>)
        a = page.find("<!-- ADSENSE-DEFERRED")
        b = page.find("</head>")
        assert a > 0 and b > a, "ad block markers not found in tool_page_template.html"
        page = page[:a] + page[b:]
        assert "adsbygoogle" not in page and "googlesyndication" not in page
    if cfg.get("no_comments"):        # no Comments bar / FastComments box (e.g. the contact page)
        page, n = re.subn(r'<div id="comments-button"[^>]*>Comments</div>\s*<div id="comments-box" class="hide">\s*<div id="fastcomments-widget"></div>\s*</div>', "", page, count=1)
        assert n == 1, "comments block not found in tool_page_template.html"
    if cfg.get("nav_extra"):          # extra info-bar tab after Home, and an entry in the Site Navigation menu
        home = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='/%s'>Home</a></li>" % slug
        assert home in page
        page = page.replace(home, home + cfg["nav_extra"], 1)
        nav_home = re.search(r'<li class="navbar__item"><a class="navbar__link navbar__link--first" href="/%s">Home</a></li>' % slug, page)
        assert nav_home
        page = page[:nav_home.end()] + cfg["menu_extra"] + page[nav_home.end():]
    if cfg.get("brand"):              # a sub-page of another site (e.g. the channels page of YouTube Money): the other site's logo, name, tagline and Home link
        b = cfg["brand"]
        if not b.get("own_look"):          # own_look: keep this page's own logo, favicon, name and tagline (only Home / the header links go to the brand)
            for pat in ("/%s/img/logo" % slug,):                      # favicon, header logo, og:image / twitter:image
                page = page.replace(pat, "/%s/img/logo" % b["slug"])
            page = page.replace('<p class="calculator-title">%s</p>' % cfg["title"], '<p class="calculator-title">%s</p>' % b["title"], 1)
            page = page.replace('<p class="tag-line">%s</p>' % cfg["tag"], '<p class="tag-line">%s</p>' % b["tag"], 1)
        page = page.replace("<a class=\"calculator-title-link\" href='/%s'>" % slug, "<a class=\"calculator-title-link\" href='/%s'>" % b["slug"], 1)
        page = page.replace("<a class=\"logo-image-container\" href='/%s'>" % slug, "<a class=\"logo-image-container\" href='/%s'>" % b["slug"], 1)
        page = page.replace("href='/%s'>Home</a>" % slug, "href='/%s'>Home</a>" % b["slug"], 1)
        page = page.replace('class="navbar__link navbar__link--first" href="/%s">Home</a>' % slug, 'class="navbar__link navbar__link--first" href="/%s">Home</a>' % b["slug"], 1)
        page = page.replace("current_tab:0", "current_tab:%d" % cfg.get("tab", 0), 1)
    elif cfg.get("tab"):
        page = page.replace("current_tab:0", "current_tab:%d" % cfg["tab"], 1)
    if cfg.get("own_logo"):           # a brand sub-page with an icon of its own (<slug>/img/logo.png) in the header and the browser tab; name, links and share image stay the brand's
        page = page.replace("/%s/img/logo.png" % cfg["brand"]["slug"], "/%s/img/logo.png" % slug)
    if cfg.get("home"):               # Home points somewhere other than the site / brand page (the PDF family: the PDF Tools hub)
        hs = cfg.get("brand", {}).get("slug", slug)
        page = page.replace("href='/%s'>Home</a>" % hs, "href='%s'>Home</a>" % cfg["home"], 1)
        page = page.replace('class="navbar__link navbar__link--first" href="/%s">Home</a>' % hs, 'class="navbar__link navbar__link--first" href="%s">Home</a>' % cfg["home"], 1)
    if cfg.get("url"):                # the public path differs from the slug (e.g. weighted-average-calculator): canonical / og:url / JSON-LD
        for old_u in ('href="https://mes.fm/%s"' % slug, 'content="https://mes.fm/%s"' % slug, '"url": "https://mes.fm/%s"' % slug):
            page = page.replace(old_u, old_u.replace("/" + slug + '"', "/" + cfg["url"] + '"'))
    if cfg.get("share_img"):          # a 1200x630 share picture (site-relative path, e.g. "timer/img/share.jpg") instead of the square logo-big.png: og:image + size, twitter:image, summary_large_image
        from set_share_images import apply_share
        page = apply_share(page, "https://mes.fm/" + cfg["share_img"])
    js_dir = (SITE / jsrel).parent
    js_dir.mkdir(parents=True, exist_ok=True)
    js = (d / "app.js").read_text(encoding="utf-8")
    for part in reversed(cfg.get("js_parts", [])):   # more of the app's own source files (e.g. a canvas renderer), between lib.js and app.js
        js = (d / part).read_text(encoding="utf-8") + "\n" + js
    if (d / "lib.js").exists():       # optional shared/pure code (e.g. calendar maths), prepended so one file is served
        js = (d / "lib.js").read_text(encoding="utf-8") + "\n" + js
    for other in reversed(cfg.get("lib_from", [])):   # another app's lib.js (e.g. the calendar's holiday engine), prepended before our own
        js = (SRC / other / "lib.js").read_text(encoding="utf-8") + "\n" + js
    for out_name, parts in cfg.get("extra_js", {}).items():   # additional bundles served next to the page script (e.g. the mes.fm/moon widget)
        bundle = "\n".join((d / x).read_text(encoding="utf-8") for x in parts)
        if APPLY:
            (js_dir / out_name).write_text(bundle, encoding="utf-8")
    return page, js, SITE / jsrel


def run_followups(slugs):
    """A rebuild writes the bare template page, which has NO floating bar / A- A+ moon / dark theme, no "More like this" sidebar and no
    bottom ad: add_tool_page_controls / add_sidebar / add_bottom_ad / add_cross_links add those afterwards. Forgetting them shipped
    mes.fm/darkroom without any of it (2026-11-14), so they now run here, limited (--only) to the pages just rebuilt. Each script only
    touches pages registered in its own lists, so ad-free / sidebar-less pages stay as they are. --no-followups skips this."""
    import subprocess
    pages = []
    for k in slugs:
        out = APPS[k].get("out", k + "/index.html")
        pages.append(out[:-len("/index.html")] if out.endswith("/index.html") else out[:-len(".html")])
    if not pages:
        return
    only = "--only=" + ",".join(pages)
    for script in ("add_tool_page_controls.py", "add_sidebar.py", "add_bottom_ad.py"):
        print("== follow-up: %s %s" % (script, only if len(pages) <= 8 else "--only=(%d pages)" % len(pages)))
        r = subprocess.run([sys.executable, str(ROOT / script), only, "--apply"], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            print(r.stdout[-1500:] + r.stderr[-1500:])
            print("!! %s failed: run it by hand" % script)
    r = subprocess.run([sys.executable, str(ROOT / "add_cross_links.py"), "--apply"], cwd=ROOT, capture_output=True, text=True)
    if r.returncode:
        print("!! add_cross_links.py failed: run it by hand\n" + r.stderr[-1500:])
    from build_code_zips import SLUGS as CODE_SLUGS
    zips = [k for k in slugs if k in CODE_SLUGS]
    if zips:                             # the "Download the code" zip + box of the physics simulators
        r = subprocess.run([sys.executable, str(ROOT / "build_code_zips.py"), "--only=" + ",".join(zips), "--apply"], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            print("!! build_code_zips.py failed: run it by hand\n" + r.stderr[-1500:])
    for k, pg in zip(slugs, pages):      # pages for secrets: no foreign or inline code (after every script that adds some)
        if APPS[k].get("secure"):
            from harden_page import harden
            harden(pg, True)
    # Guard (2026-11-18, mes.fm/stream-chat shipped for weeks without the sidebar / Standard | Wide | Theatre switch because its slug was
    # never added to add_sidebar.py's tools collection): every rebuilt page must end up with the floating bar and EITHER the "More like this"
    # sidebar (which carries the width switch) OR the sidebar-less Standard | Wide | Theatre switch (data-page-modes="3"). A page that is
    # sidebar-less on purpose (own wide layout) sets no_sidebar=True in its APPS entry to silence this.
    for k, pg in zip(slugs, pages):
        cfg = APPS[k]
        try:
            html = (SITE / cfg.get("out", k + "/index.html")).read_text(encoding="utf-8")
        except OSError:
            continue
        miss = []
        if "compact-nav" not in html:
            miss.append("floating bar (add to add_tool_page_controls.py TOOLS)")
        if not cfg.get("no_sidebar") and "MES-ASIDE" not in html and 'data-page-modes="3"' not in html:
            miss.append("sidebar + Standard | Wide | Theatre (add to add_sidebar.py's tools collection, or use PAGE3_HEAD, or set no_sidebar=True)")
        if miss:
            print("!!!!! %s is MISSING: %s" % (pg, "; ".join(miss)))


# The name at the top of every tool page reads "MES <name>" (owner, 2026-12-09: people should remember and search "MES ...").
# Only the header line (<p class="calculator-title">) changes: <title>, og:title and JSON-LD keep the plain name for Google.
# "X by MES" becomes "MES X"; a name with MES in it already is left alone; plain_header=True in an APPS entry opts out
# (/reminder is deliberately neutral). brand_header_names.py applies the same rule to pages already built.
def mes_name(t):
    t = t.strip()
    m = re.match(r"^(.*\S)\s+by MES$", t)
    if m:
        return "MES " + m.group(1)
    if re.search(r"\bMES\b", t):
        return t
    return "MES " + t


def mes_header(page, cfg):
    if cfg.get("plain_header"):
        return page
    return re.sub(r'(<p class="calculator-title">)([^<]*)(</p>)', lambda m: m.group(1) + mes_name(m.group(2)) + m.group(3), page, count=1)


def main():
    tpl = TEMPLATE.read_text(encoding="utf-8")
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)   # --only=slug,slug rebuilds just those apps
    for slug, cfg in APPS.items():
        if only and slug not in only:
            continue
        p = SITE / cfg.get("out", slug + "/index.html")
        if (SRC / cfg.get("src", slug) / cfg.get("content", "content.html")).exists():
            new, js, jsp = build_from_source(slug, cfg, tpl)
            new = mes_header(new, cfg)
            print("%-30s source mode -> %d bytes html, %d bytes js" % (slug, len(new), len(js)))
            if APPLY:
                p.parent.mkdir(parents=True, exist_ok=True)      # a new page folder (countdown-timer, stopwatch ...)
                p.write_text(new, encoding="utf-8")
                jsp.write_text(js, encoding="utf-8")
            continue
        old = p.read_text(encoding="utf-8")
        if 'id="info-bar"' in old:
            print("%-30s already converted" % slug)
            continue
        new = mes_header(build(slug, cfg, old, tpl), cfg)
        print("%-30s %d -> %d bytes" % (slug, len(old), len(new)))
        if APPLY:
            p.write_text(new, encoding="utf-8")
    print("" if APPLY else "(dry run -- pass --apply)")
    if APPLY and "--no-followups" not in sys.argv:
        run_followups([k for k in APPS if not only or k in only])
    if APPLY:       # keep the "Newest calculators / tools" strip (mes.fm/newest.json) current whenever a tool page is (re)built
        import subprocess
        subprocess.run([sys.executable, str(ROOT / "build_newest.py"), "--apply"], check=False)


if __name__ == "__main__":
    main()
