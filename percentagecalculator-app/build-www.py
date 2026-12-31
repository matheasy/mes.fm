#!/usr/bin/env python3
"""
build-www.py — assemble percentagecalculator-app/www/ from the live site pages
at mes.fm/percentagecalculator/.

Idempotent: wipes and regenerates www/ (except vendor/, which is checked in)
each run. Re-run whenever the calculator, tutorial, or how-to page changes on
the site.

What it does per page (index / tutorial / how-to):
  * strips HTTrack mirror comments and <base>
  * removes Google Tag Manager, the deferred-AdSense loader, the auto-ads gap
    guard, the FastComments widget + Comments toggle, lazysizes, main.js,
    track.js  (ads come back later via the AdMob native SDK, not web AdSense)
  * de-lazyloads images  (data-src -> src, drop the .lazyload class)
  * rewrites links:
      /percentagecalculator            -> index.html
      /percentagecalculator/tutorial   -> tutorial.html
      /percentagecalculator/how-...    -> how-do-you-calculate-percentages.html
      /percentagecalculator/interesting-facts, /memes, /contact, /privacy-...,
      and every other absolute http(s) link  -> full https://mes.fm/... opened
      in the system browser (target="_blank")
  * drops the "iPhone App" / "Android App" nav items (we're already in the app)
  * swaps the script tail for local jquery + calculator.js + app-nav.js
"""

import re
import shutil
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SRC = REPO / "mes.fm" / "percentagecalculator"
WWW = APP / "www"
EXT = "https://mes.fm"

# Since v1.1 (2026-10-11) the app builds from the LIVE calculator page and script (js/percentagecalculator.js: saved values, labels + saves, clear all, copy-an-answer,
# smarter number parsing, link sharing -- most of it ported from this app's own features) instead of the frozen pre-modernisation copy it used for v1.0. The page markup
# is unchanged, so the rewrite rules and app-nav.js still apply; vendor/app-features.js only adds the theme toggle + A-/A+, and vendor/app-migrate.js copies a v1.0 user's
# labels (and, when it is safe, saved calculations) into the new storage keys before the calculator starts.

PAGES = ["index.html", "tutorial.html", "how-do-you-calculate-percentages.html"]

# Since v1.3 (2026-11-01): the five translated calculator pages (generated on the site by build_percentage_translations.py,
# same script, strings in window.PC_I18N) are bundled as www/<code>.html, and "Type it in words" (main_js/mes-ask.js) works offline.
LANGS = {"es": "calculadora-de-porcentaje", "pt-BR": "calculadora-de-porcentagem", "id": "kalkulator-persen",
         "fr": "calcul-pourcentage", "de": "prozentrechner"}
LANG_FILES = {code + ".html": slug for code, slug in LANGS.items()}

# index/tutorial/how-to map 1:1 to the three #info-bar tabs (see app-nav.js's
# active-tab highlight, which reads MES_Vars.current_tab) -- must stay in the
# same order as PAGES above.
TAB_INDEX = {name: i for i, name in enumerate(PAGES)}
TAB_INDEX.update({fn: 0 for fn in LANG_FILES})


def script_tail(page_name: str, i18n: str = "", ask: str = "") -> str:
    return (
        '<script src="vendor/jquery.min.js"></script>\n'
        "<script>var MES_Vars={mobile:false,hide_search:true,current_tab:%d};"
        "</script>\n"
        '<script src="vendor/app-migrate.js"></script>\n'
        + i18n.replace("%", "%%") +
        '<script src="js/pc-kit.js"></script>\n'   # charts + smart number boxes (2026-12-04), needed by calculator.js
        '<script src="js/calculator.js?v=3.3"></script>\n'
        '<script src="vendor/app-nav.js"></script>\n'
        '<script src="vendor/app-features.js"></script>\n'
        '<script>var _y=document.getElementById("copyright-year");'
        "if(_y)_y.textContent=new Date().getFullYear();</script>\n"
        + ask.replace("%", "%%") + LANG_JS +
        "</body>"
    ) % TAB_INDEX[page_name]

# remember the language picked in the language menu and reopen it on the next cold start
LANG_JS = ('<script>try{sessionStorage.setItem("mes-pc-app:started","1");}catch(e){}'
           '[].slice.call(document.querySelectorAll(".pc-lang a")).forEach(function(a){a.addEventListener("click",function(){'
           'try{localStorage.setItem("mes-pc-app:lang",a.getAttribute("href"));}catch(e){}});});</script>\n')
HEAD_REDIRECT = ('<script>try{var _l=localStorage.getItem("mes-pc-app:lang");'
                 'if(_l&&_l!=="index.html"&&/^[a-zA-Z-]+\\.html$/.test(_l)&&!sessionStorage.getItem("mes-pc-app:started"))location.replace(_l);}catch(e){}</script>')

ROOT_LINKS = ("contact", "privacy-policy", "terms", "calculators.html", "tools.html", "calculators", "tools",
              "mobile-apps.html", "links", "donate.html")

# every real external link is already marked target="_blank" by the rules
# below, so one rule marks all of them as "leaves the app" -- except the
# icon-only social links, which have no visible text to attach it to.
HEAD_EXTRA = (
    "<style>a[target=\"_blank\"]:not(.social__link)"
    ":not(.info-bar__logo-container)::after"
    "{content:\"\\00a0\\2197\";font-size:0.75em;opacity:0.6;}</style>\n"
    '<link rel="stylesheet" href="vendor/app-features.css">\n'
    "</head>"
)


def strip_lazyload(cls: str) -> str:
    parts = [c for c in cls.split() if c != "lazyload"]
    return " ".join(parts)


def clean(html: str, page_name: str) -> str:
    # --- HTTrack cruft -------------------------------------------------------
    html = re.sub(r"<!-- Mirrored from .*?-->\s*", "", html, flags=re.S)
    html = re.sub(r"<!-- Added by HTTrack -->.*?<!-- /Added by HTTrack -->", "",
                  html, flags=re.S)
    html = re.sub(r"<base\b[^>]*>", "", html)
    html = re.sub(r'<link rel="canonical"[^>]*>', "", html)
    html = re.sub(r"<!-- PC-HREFLANG -->.*?<!-- /PC-HREFLANG -->", "", html, flags=re.S)
    # language menu (PC-LANGS): the other languages are bundled pages
    for fn, slug in LANG_FILES.items():
        html = html.replace('href="/%s"' % slug, 'href="%s"' % fn)
    # languages added on the web after this app build (hi / vi / tr / ja / ar, 2026-12-03) are not bundled: drop their menu items
    # (a "/slug" link would leave the app); bundle one by adding it to LANGS above
    html = re.sub(r'<li><a href="/[^"]*" hreflang="[^"]*" lang="[^"]*"(?: aria-current="page")?>[^<]*</a></li>', "", html)

    # the web's "More like this" side column (add_sidebar.py): ad slot + links to
    # web-only pages, none of which belongs in the app
    html = re.sub(r"<!-- MES-ASIDE -->.*?<!-- /MES-ASIDE -->\s*", "", html, flags=re.S)
    html = re.sub(r"<!-- MES-ASIDE-HEAD -->.*?<!-- /MES-ASIDE-HEAD -->", "", html, flags=re.S)
    html = re.sub(r"<!-- MES-ASIDE-JS -->.*?<!-- /MES-ASIDE-JS -->", "", html, flags=re.S)
    html = html.replace(" has-aside", "")

    # the removed HTTrack block carried the only charset declaration; the app
    # WebView has no HTTP charset header, so without this it decodes UTF-8 as
    # latin-1 and mangles curly quotes / dashes in the page copy
    html = html.replace("<head>", '<head><meta charset="utf-8">', 1)

    # normalise single-quoted href/src/target attrs so the rules below (all
    # double-quote) catch the info-bar nav too
    html = re.sub(r"\bhref='([^']*)'", r'href="\1"', html)
    html = re.sub(r"\bsrc='([^']*)'", r'src="\1"', html)
    html = html.replace(" target='_blank'", ' target="_blank"')

    # --- ads / analytics / comments --------------------------------------
    # everything from the GTM comment to </head> is ad/analytics JS
    # (GTM was removed from the web pages by remove_gtm.py; the "Legacy Universal Analytics removed" comment that followed it is the anchor now)
    html = re.sub(r"(?:<!-- Google Tag Manager -->|<!-- Legacy Universal Analytics removed).*?</head>", lambda m: HEAD_EXTRA,
                  html, count=1, flags=re.S)
    html = re.sub(r"<!-- Google Tag Manager \(noscript\) -->.*?"
                  r"<!-- End Google Tag Manager \(noscript\) -->", "",
                  html, flags=re.S)
    # Comments toggle button + FastComments box
    html = re.sub(r'<div id="comments-button"[^>]*>.*?</div>\s*'
                  r'(?=<div id="comments-box"[^>]*>)', "", html, flags=re.S)
    html = re.sub(r'<div id="comments-box"[^>]*>\s*'
                  r'<div id="fastcomments-widget"></div>\s*</div>', "",
                  html, flags=re.S)
    # inline AdSense units (tutorial / how-to carry manual <ins> slots)
    html = re.sub(r'<ins class="adsbygoogle".*?</ins>', "", html, flags=re.S)
    html = re.sub(r"<script>\s*\(adsbygoogle = window\.adsbygoogle \|\| \[\]\)"
                  r"\.push\(\{\}\);\s*</script>", "", html, flags=re.S)
    html = re.sub(r"<script[^>]*googlesyndication[^>]*>\s*</script>", "", html)
    html = re.sub(r"<!-- PC \([^)]*\)[^>]*-->", "", html)

    # YouTube embeds fail from the capacitor:// origin ("Error 153"); swap the
    # iframe for a button that opens the video in the system browser
    html = re.sub(
        r'<div class="yt-embed">.*?youtube(?:-nocookie)?\.com/embed/'
        r'([A-Za-z0-9_-]+).*?</div></div>',
        r'<p class="sentence" style="text-align:center;margin:1.2em 0;">'
        r'<a class="button" style="display:inline-block;padding:0.6em 1.1em;" '
        r'target="_blank" rel="noopener" '
        r'href="https://www.youtube.com/watch?v=\1">'
        r'&#9654;&nbsp; Watch the Video Tutorial on YouTube</a></p>',
        html, flags=re.S)

    # --- nav: drop the store-link items ------------------------------------
    html = re.sub(r'<li class="navbar__item"><a target="_blank" '
                  r'class="navbar__link" href="https://itunes\.apple\.com[^"]*">'
                  r'iPhone App</a></li>', "", html)
    html = re.sub(r'<li class="navbar__item"><a target="_blank" '
                  r'class="navbar__link" href="https://play\.google\.com[^"]*">'
                  r'Android App</a></li>', "", html)

    # --- images: de-lazyload -------------------------------------------------
    html = html.replace(" data-src=", " src=")
    # a couple of source pages have a malformed attr: src=https://...png"
    html = re.sub(r'src=(https://mes\.fm/main_img/mes-logo-small\.png)"',
                  r'src="\1"', html)
    html = re.sub(r'class="([^"]*)"',
                  lambda m: 'class="%s"' % strip_lazyload(m.group(1)), html)

    # --- links ------------------------------------------------------------
    html = html.replace(' target="_self"', "").replace(" target='_self'", "")

    html = html.replace('href="/percentagecalculator/interesting-facts"',
                        'href="%s/percentagecalculator/interesting-facts"'
                        ' target="_blank" rel="noopener"' % EXT)
    html = html.replace('href="/percentagecalculator/memes"',
                        'href="%s/percentagecalculator/memes"'
                        ' target="_blank" rel="noopener"' % EXT)
    html = html.replace('href="/percentagecalculator/tutorial"',
                        'href="tutorial.html"')
    html = html.replace('href="/percentagecalculator/how-do-you-calculate-'
                        'percentages"',
                        'href="how-do-you-calculate-percentages.html"')
    html = re.sub(r"href=(['\"])/percentagecalculator/?\1",
                  r'href="index.html"', html)

    # guide pages and other site pages the app does not bundle (2026-12-02 guides, translated guides) -> the website, in the browser
    html = re.sub(r'href="(/percentagecalculator/[a-z0-9-]+|/(?:%s)/[a-z0-9-]+)"' % "|".join(re.escape(x) for x in LANGS.values()),
                  r'href="%s\1" target="_blank" rel="noopener"' % EXT, html)
    # remaining page-local asset refs
    html = html.replace('"/percentagecalculator/', '"')
    html = html.replace("'/percentagecalculator/", "'")
    html = html.replace("https://mes.fm/main_img/mes-logo-small.png",
                        "img/mes-logo-small.png")

    # mes.fm root pages -> full external URL, open in browser
    html = re.sub(r'href="/(%s)"' % "|".join(re.escape(x) for x in ROOT_LINKS),
                  r'href="%s/\1" target="_blank" rel="noopener"' % EXT, html)

    # every other absolute http(s) link that has no target -> new browser tab
    html = re.sub(r'<a (?![^>]*\btarget=)([^>]*href="https?://[^"]+")',
                  r'<a target="_blank" rel="noopener" \1', html)

    # --- drop the "Share Calculations" feature -------------------------
    # it POSTs to a relative /api/share that doesn't exist in the app
    # bundle (always 404s); the app's own Save feature covers this need
    html = re.sub(r'<div id="share-calc-button"[^>]*>.*?</div>\s*'
                  r'<div id="share-calc-url-container"[^>]*>.*?</div>\s*',
                  "", html, flags=re.S)

    # --- top nav bar: internal links only -------------------------------
    # keep Home / Tutorial / Percentages How-To; drop every info-bar item
    # that now leaves the app (they stay reachable from the hamburger menu)
    html = re.sub(r'<li class="info-bar__item"><a [^>]*\btarget="_blank"[^>]*>'
                  r'[^<]*</a></li>\s*', "", html)
    # the always-visible "MES.fm" item (add_mes_home_link.py) pointed at "/", which is nothing inside the app
    html = re.sub(r'<li class="info-bar__item info-bar__item--mes">.*?</li>', "", html, flags=re.S)
    # the web nav cross-links to the Tools hub (add_cross_links.py) -- not part of the app
    html = re.sub(r'<li class="info-bar__item"><a class="info-bar__item__text" href=\'https://mes\.fm/tools\'>Tools</a></li>\s*', "", html)
    html = re.sub(r'<li class="(?:navbar__item|info-bar__item)[^"]*pc-applink"[^>]*>.*?</li>\s*', "", html, flags=re.S)   # the website's iPhone App links (add_percentage_app_link.py)
    html = re.sub(r'<li class="navbar__item"><a class="navbar__link" href="/browser">Browser Extensions</a></li>\s*', "", html)   # the site menu's Browser Extensions link (add_browser_extensions_nav.py)
    # the responsive CSS hides the info-bar "Home" item on mobile (the site
    # logo links home on the web) -- the path rewrite above turned its
    # selector into a[href="index.html"]; the app wants Home visible, so drop
    # just that clause from the hide rule
    html = re.sub(r'#info-bar > \.info-bar__item:has\(a\[href="index\.html"\]\),'
                  r'\s*', "", html)
    # "Percentages How-To" is long enough that it wraps to 2 lines in the
    # narrow info-bar tab strip (unlike "Home"/"Tutorial"), making that page's
    # top bar taller than the other two -- shorten just this tab's label.
    # The hamburger-menu link and inline body links keep the full text.
    html = html.replace(
        '<a class="info-bar__item__text" '
        'href="how-do-you-calculate-percentages.html">Percentages How-To</a>',
        '<a class="info-bar__item__text" '
        'href="how-do-you-calculate-percentages.html">How-To</a>')

    # --- drop links to external payment / subscription pages ------------
    # App Review (Guideline 2.1(b)) flagged the "Subscribe" link (Substack)
    # as a possible paid-content path outside In-App Purchase. The app has no
    # paid content at all, so remove every link that leads to a place where
    # money changes hands: Substack, the merch Store, and Donate.
    # hamburger-menu <li> items
    html = re.sub(r'<li class="navbar__item"><a [^>]*href="https://'
                  r'(?:matheasy\.substack\.com|teespring\.com)[^"]*"[^>]*>'
                  r'[^<]*</a></li>', "", html)
    # hidden info-bar Donate item (display:none, but still in the DOM)
    html = re.sub(r'\s*<li class="info-bar__item[^"]*"[^>]*><a [^>]*href="'
                  r'https://(?:mes\.fm/donate\.html|matheasy\.substack\.com/)"'
                  r'[^>]*>[^<]*</a></li>', "", html)
    # footer links, each with its trailing " | " separator
    html = re.sub(r'<a class="footer__text"[^>]*href="https://'
                  r'(?:matheasy\.substack\.com/|mes\.fm/donate\.html)"[^>]*>'
                  r'[^<]*</a>(?:<span class="footer__separator"> \| </span>)?',
                  "", html)
    # the Contact / Privacy row now ends on a dangling separator
    html = re.sub(r'((?:Privacy Policy|Terms of Use)</a>)<span class="footer__separator"> \| '
                  r'</span>(\s*<div class="footer__text--extra-info">)',
                  r"\1\2", html)

    # the ad box at the bottom of the web pages: in the app it was an empty space with "Advertisement" above it
    html = re.sub(r"\s*<!-- MES-BOTTOM-AD -->.*?<!-- /MES-BOTTOM-AD -->", "", html, flags=re.S)
    html = re.sub(r"\s*<!-- MES-BOTTOM-AD-(HEAD|JS|CSS) -->.*?<!-- /MES-BOTTOM-AD-\1 -->", "", html, flags=re.S)
    html = re.sub(r'<li class="navbar__item"><a [^>]*href="https://mes\.fm/shop"[^>]*>[^<]*</a></li>', "", html)   # the shop, like Donate below 2.1(b)
    if page_name == "index.html":   # help text: the buttons of 1.6; no Fill window in an app
        html, n = re.subn(r'<p class="sentence"><b>Custom layout</b>.*?</p>', '<p class="sentence">Press <b>&#8943;</b> on a calculation to move it up or down, fold it or hide it. '
                          '<b>Reset layout</b> puts everything back.</p>', html, flags=re.S)
        assert n == 1, "the Layout help text changed"

    # web-only "Android testers wanted" banner (see mes.fm/percentagecalculator)
    html = re.sub(r"\s*<!-- (PC-SEO-EN|PC-GUIDE-LINKS|PC-GUIDES|PC-STUCK) -->.*?<!-- /\1 -->", "", html, flags=re.S)   # web-only how-to / related links + FAQ JSON-LD (2026-12-02)
    html = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?"
                  r"<!-- /ANDROID-TESTERS-BANNER -->", "", html, flags=re.S)

    # --- script tail ------------------------------------------------------
    m = re.search(r"<script>window\.PC_I18N = .*?</script>", html, flags=re.S)
    i18n = m.group(0) + "\n" if m else ""
    m = re.search(r"<!-- PC-ASK-JS -->(.*?)<!-- /PC-ASK-JS -->", html, flags=re.S)
    ask = re.sub(r'src="/main_js/mes-ask\.js(?:\?v=\d+)?" defer', 'src="js/mes-ask.js"', m.group(1)) + "\n" if m else ""   # any ?v=: with v=6 the box was missing
    assert (page_name not in ("index.html",) + tuple(LANG_FILES)) or ('"js/mes-ask.js"' in ask), "PC-ASK-JS block not found in " + page_name
    html = re.sub(r'<script src="(?:https://ajax\.googleapis\.com/ajax/libs/jquery|/main_js/jquery-)'
                  r".*?</body>", lambda _m: script_tail(page_name, i18n, ask), html, flags=re.S)
    if page_name == "index.html":
        html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + HEAD_REDIRECT, 1)

    return html


def main() -> None:
    if not SRC.is_dir():
        raise SystemExit("source not found: %s" % SRC)

    # reset www/ but keep the checked-in vendor/ dir
    for child in WWW.iterdir():
        if child.name == "vendor":
            continue
        shutil.rmtree(child) if child.is_dir() else child.unlink()

    (WWW / "js").mkdir(exist_ok=True)
    cjs = (SRC / "js" / "percentagecalculator.js").read_text(encoding="utf-8")
    assert "'/main_js/pick-list.js?v=1'" in cjs, "pick-list loader changed"
    (WWW / "js" / "calculator.js").write_text(cjs.replace("'/main_js/pick-list.js?v=1'", "'js/pick-list.js'"), encoding="utf-8")
    shutil.copy(SRC / "js" / "pc-kit.js", WWW / "js" / "pc-kit.js")
    (WWW / "img").mkdir(exist_ok=True)
    # mes.fm "Math Easy Solutions" header badge — checked in under vendor/
    shutil.copy(WWW / "vendor" / "mes-logo-small.png",
                WWW / "img" / "mes-logo-small.png")

    shutil.copy(REPO / "mes.fm" / "main_js" / "mes-ask.js", WWW / "js" / "mes-ask.js")
    # suggestions for the boxes of your own calculations (the script asks for it when that form opens)
    shutil.copy(REPO / "mes.fm" / "main_js" / "pick-list.js", WWW / "js" / "pick-list.js")
    pages = {}
    for name in PAGES + list(LANG_FILES):
        src = SRC / name if name in PAGES else REPO / "mes.fm" / LANG_FILES[name] / "index.html"
        out = clean(src.read_text(encoding="utf-8"), name)
        (WWW / name).write_text(out, encoding="utf-8")
        pages[name] = out

    # copy only the images the three bundled pages actually reference
    wanted = {"faviconc619.ico"}
    for out in pages.values():
        wanted.update(re.findall(r'(?:src|href)="img/([^"?]+)', out))
    for rel in sorted(wanted):
        src_img = SRC / "img" / rel
        if src_img.exists():
            dst = WWW / "img" / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src_img, dst)
        elif rel != "mes-logo-small.png":
            print("  missing image: img/%s" % rel)

    for name, out in pages.items():

        leftovers = []
        for probe in ("googletagmanager", "Advertisement", "adsbygoogle", "fastcomments",
                      '"/percentagecalculator/', "'/percentagecalculator/",
                      " data-src=", "main_js/", "googlesyndication"):
            if probe in out:
                leftovers.append("%s x%d" % (probe, out.count(probe)))
        flag = "  <-- CHECK: " + ", ".join(leftovers) if leftovers else ""
        print("  %-42s %6d bytes%s" % (name, len(out), flag))

    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    import app_update
    app_update.inject(Path(__file__).resolve().parent, 'pct', '6809222891', 'fm.mes.percentagecalculator', '*')


if __name__ == "__main__":
    main()
    add_update_note()
