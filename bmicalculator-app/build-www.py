#!/usr/bin/env python3
"""
build-www.py -- assemble bmicalculator-app/www/ from the live BMI Calculator page
(mes.fm/bmicalculator/index.html + js/bmicalculator.js).

Unlike the Percentage Calculator app (which wraps the whole legacy page), the BMI page is a
tool-shell page whose calculator is one self-contained block, <div class="tu" id="bm">, plus the
page's own inline CSS and a vanilla script. So this keeps exactly those three things and writes a
small app shell around them (header with logo + title + light/dark toggle, the calculator, a
health disclaimer with the data sources, footer links). Everything web-only is left out: the site
header / info bar / side menu / floating bar, AdSense, the sidebar, bottom ad, FastComments,
Google Tag Manager, display-controls.js, site search, main.js, track.js.

Idempotent: wipes and regenerates www/ each run. Re-run whenever mes.fm/bmicalculator changes
(after build_tool_apps.py --only=bmicalculator), then `npx cap sync`.
"""

import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app_ask  # noqa: E402  ("Ask in words" box, shared by the calculator apps)

APP = Path(__file__).resolve().parent
REPO = APP.parent
SRC = REPO / "mes.fm" / "bmicalculator"
WWW = APP / "www"
EXT = "https://mes.fm"
VERSION = "1.2"


def balanced(fragment: str) -> str:
    """Trim trailing </div>s the extraction picked up from the parent containers."""
    opens = len(re.findall(r"<div\b", fragment))
    closes = len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    assert closes == opens, "unbalanced calculator markup: %d open, %d close" % (opens, closes)
    return fragment


# Since 1.1 (2026-11-01) the app also carries the 11 translated BMI pages (one www/<code>.html each, same script: it reads the
# language from <div id="bm" data-lang>) and the Kids & Teens calculator (www/kids.html, mes.fm/bmi-calculator-kids).
LANGS = {"es": "calculadora-imc", "pt-BR": "calculadora-imc-pt", "id": "kalkulator-bmi", "fr": "calcul-imc", "de": "bmi-rechner",
         "it": "calcolo-bmi", "tr": "vucut-kitle-indeksi", "vi": "tinh-chi-so-bmi", "pl": "kalkulator-bmi-pl",
         "ar": "hasibat-kutlat-al-jism", "hi": "bmi-calculator-hindi"}
LOCAL = {"/bmicalculator": "index.html", "/bmi-calculator-kids": "kids.html"}
LOCAL.update({"/" + slug: code + ".html" for code, slug in LANGS.items()})


def extract(html: str, rid: str = "bm"):
    html = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", html, flags=re.S)  # web-only tester note (main_js/android-testers.js)
    head = html.split("<body", 1)[0]
    styles = re.findall(r"<style>(.*?)</style>", head, flags=re.S)
    # first two are the shell reset + the page's own CSS (tool shell, _shared.css, app.css, derived dark block);
    # later ones are the web sidebar's (MES-ASIDE-HEAD)
    css = "\n".join(styles[:2])
    start = re.search(r'<div class="tu[^"]*" id="%s"' % rid, html).start()
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = balanced(html[start:end].rstrip())
    return css, tool


def rewrite_links(tool: str) -> str:
    tool = re.sub(r'\s*<script src="/main_js/calc-dash\.js[^"]*"[^>]*></script>', "", tool)   # web-only dashboard view
    # the language menu and the Kids & Teens link stay inside the app
    tool = re.sub(r'href="(/[^"?#]*)"', lambda m: 'href="%s"' % LOCAL[m.group(1)] if m.group(1) in LOCAL else m.group(0), tool)
    # site-relative links -> the real site, opened in the system browser
    tool = re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r"href='/([^']*)'", r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r'<a (?![^>]*\btarget=)([^>]*href="https?://[^"]+")',
                  r'<a target="_blank" rel="noopener" \1', tool)
    tool = re.sub(r'(<a [^>]*target="_blank"[^>]*)\s+target="_blank"', r"\1", tool)
    return tool


TAG_EN = "Body mass index, healthy weight range and progress. Free, private, works offline."

APP_CSS = """
/* Adults | Kids & Teens switch (1.1) */
.app-tabs{display:flex;gap:.4em;margin:0 0 1em;padding:.3em;background:#f6edf4;border-radius:999px;}
.app-tabs a{flex:1;text-align:center;padding:.55em .6em;border-radius:999px;font-weight:700;color:#8a3d79;text-decoration:none;font-size:.95em;}
.app-tabs a[aria-current]{background:#b3529d;color:#fff;}
body.dark-mode .app-tabs{background:#2a2230;}
body.dark-mode .app-tabs a{color:#e7a5d7;}
body.dark-mode .app-tabs a[aria-current]{background:#8a3d79;color:#fff;}
:where(body.dark-mode #kb) :is(div,span,b,strong,p,li,small,label,td,th,output,h2,h3,dt,dd){color:#e6e6e6;}
html,body{margin:0;padding:0;background:#fff;overscroll-behavior-y:none;}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#222;
  -webkit-text-size-adjust:100%;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
#status-cover{position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top);background:#b3529d;z-index:2147483000;pointer-events:none;}
body.dark-mode #status-cover{background:#5b2a50;}
/* full header (scrolls away) */
#app-bar{display:flex;align-items:center;gap:.8em;background:#b3529d;color:#fff;
  padding:calc(env(safe-area-inset-top) + .8em) 1em .9em 1em;box-shadow:0 1px 6px rgba(0,0,0,.25);}
#app-bar img{width:64px;height:64px;border-radius:15px;background:#fff;flex:none;}
#app-bar .t{flex:1;min-width:0;color:#fff;}
#app-bar .name{font-size:1.45em;font-weight:700;line-height:1.1;color:#fff;}
#app-bar .tag{font-size:.82em;line-height:1.3;margin-top:.25em;opacity:.95;color:#fff;}
.hb{all:unset;cursor:pointer;color:#fff;font-weight:600;text-align:center;box-sizing:border-box;}
#menu-btn{width:44px;height:44px;border:1.5px solid rgba(255,255,255,.75);border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
/* floating compact bar: appears once the full header has scrolled away; can be hidden */
#cbar{position:fixed;left:0;right:0;top:env(safe-area-inset-top);z-index:2147482000;display:flex;align-items:center;gap:.4em;
  background:#b3529d;color:#fff;padding:.4em .6em .4em .8em;box-shadow:0 2px 8px rgba(0,0,0,.3);
  transform:translateY(-140%);transition:transform .2s ease;visibility:hidden;}
#cbar.show{transform:translateY(0);visibility:visible;}
body.dark-mode #cbar{background:#5b2a50;}
#cbar img{width:28px;height:28px;border-radius:7px;background:#fff;flex:none;}
#cbar .cn{flex:1;min-width:0;font-weight:700;font-size:1em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff;}
#cbar .hb{border:1.5px solid rgba(255,255,255,.7);border-radius:999px;padding:.35em .6em;min-width:2.1em;font-size:.88em;}
#cbar .hb.ic{padding:.3em;width:2.2em;height:2.2em;display:flex;align-items:center;justify-content:center;border-radius:10px;}
#cbar .hb.ic svg{width:18px;height:18px;stroke:#fff;}
.js-theme .sun{display:none;}
body.dark-mode .js-theme .sun{display:inline-flex;}
body.dark-mode .js-theme .moon{display:none;}
.js-theme span{display:inline-flex;align-items:center;justify-content:center;}
#menu .btn.ic{padding:.3em .75em;}
#menu .btn.ic svg{width:20px;height:20px;stroke:#8a3d79;}
body.dark-mode #menu .btn.ic svg{stroke:#e7a5d7;}
#ctab{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 4px);z-index:2147482000;background:#b3529d;color:#fff;border-radius:0 0 10px 10px;
  padding:.2em 1.1em .3em;font-size:.95em;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,.3);display:none;cursor:pointer;}
body.dark-mode #ctab{background:#5b2a50;}
body.cbar-hidden.past #ctab{display:block;}
body.cbar-hidden #cbar{display:none;}
/* burger menu */
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 66px);z-index:2147483001;width:min(20em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.35);padding:.5em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 90px);overflow:auto;}
#menu.open{display:block;}
#menu .row{display:flex;align-items:center;justify-content:space-between;padding:.6em 1em;gap:.6em;font-size:.95em;color:#222;}
#menu .row b{color:#222;}
#menu .btn{border:1.5px solid #b3529d;color:#8a3d79;border-radius:999px;padding:.35em .8em;font-weight:700;}
#menu a{display:block;padding:.7em 1em;color:#8a3d79;font-weight:600;text-decoration:none;border-top:1px solid #eee;font-size:.95em;}
#menu .sec{padding:.5em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #eee;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
body.dark-mode #menu{background:#23262b;color:#e6e6e6;}
body.dark-mode #menu .row,body.dark-mode #menu .row b{color:#e6e6e6;}
body.dark-mode #menu a{color:#e7a5d7;border-top-color:#3a3e45;}
body.dark-mode #menu .sec{color:#9aa0a8;border-top-color:#3a3e45;}
body.dark-mode #menu .btn{border-color:#e7a5d7;color:#e7a5d7;}
#app-main{max-width:46em;margin:0 auto;padding:1em 1em 0 1em;}
#app-foot{max-width:46em;margin:0 auto;padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#8a3d79;font-weight:600;}
#app-foot .links a{margin-right:1.1em;}
body.dark-mode{background:#16181c;color:#e6e6e6;}
body.dark-mode #app-bar{background:#5b2a50;}
body.dark-mode #app-foot,body.dark-mode #app-foot p{color:#b9bdc4;}
body.dark-mode #app-foot a{color:#e7a5d7;}
.tu .tu-seo{display:none;}
#app-foot strong{color:inherit;}
/* the page's reset paints every bare div/span/b/strong #333, and the web build leaves dark mode to display-controls.js;
   :where() keeps this at type-selector specificity so any class that sets its own colour (category colours, chips) still wins */
:where(body.dark-mode #bm) :is(div,span,b,strong,p,li,small,label,td,th){color:#e6e6e6;}
"""

MOON = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
SUN = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
THEME_BTN = '<span class="moon">%s</span><span class="sun">%s</span>' % (MOON, SUN)

BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  try{ sessionStorage.setItem("mes-bmi-app:started","1"); }catch(e){}
  [].slice.call(document.querySelectorAll(".bm-lang a")).forEach(function(a){ a.addEventListener("click",function(){ try{ localStorage.setItem("mes-bmi-app:lang",a.getAttribute("href")); }catch(e){} }); });
  var b=document.body, KS="mes-bmi-app:textscale", KT="mes-bmi-app:theme", KH="mes-bmi-app:cbarhide";
  var steps=[0.85,1,1.15,1.3,1.5,1.75], i=1;
  try{ var v=parseInt(localStorage.getItem(KS),10); if(v>=0&&v<steps.length) i=v; }catch(e){}
  var m=document.getElementById("app-main"), f=document.getElementById("app-foot");
  function all(sel){ return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function applyScale(){ m.style.zoom=f.style.zoom=steps[i];
    all(".js-down").forEach(function(e){ e.style.opacity=i===0?".4":"1"; }); all(".js-up").forEach(function(e){ e.style.opacity=i===steps.length-1?".4":"1"; });
    try{localStorage.setItem(KS,i);}catch(e){} }
  all(".js-down").forEach(function(e){ e.addEventListener("click",function(){ if(i>0){i--;applyScale();} }); });
  all(".js-up").forEach(function(e){ e.addEventListener("click",function(){ if(i<steps.length-1){i++;applyScale();} }); });
  applyScale();
  function pref(){ try{ var v=localStorage.getItem(KT); if(v) return v; }catch(e){} return window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"; }
  function applyTheme(v){ b.classList.toggle("dark-mode",v==="dark"); b.classList.toggle("dark",v==="dark"); }
  applyTheme(pref());
  all(".js-theme").forEach(function(e){ e.addEventListener("click",function(){ var v=b.classList.contains("dark-mode")?"light":"dark"; try{localStorage.setItem(KT,v);}catch(e){} applyTheme(v); }); });
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggleMenu(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  all(".js-menu").forEach(function(e){ e.addEventListener("click",function(ev){ ev.stopPropagation(); toggleMenu(!menu.classList.contains("open")); }); });
  scrim.addEventListener("click",function(){ toggleMenu(false); });
  menu.addEventListener("click",function(ev){ if(ev.target.tagName==="A") toggleMenu(false); });
  var cbar=document.getElementById("cbar"), bar=document.getElementById("app-bar");
  try{ if(localStorage.getItem(KH)==="1") b.classList.add("cbar-hidden"); }catch(e){}
  document.getElementById("cbar-hide").addEventListener("click",function(){ b.classList.add("cbar-hidden"); try{localStorage.setItem(KH,"1");}catch(e){} });
  document.getElementById("ctab").addEventListener("click",function(){ b.classList.remove("cbar-hidden"); try{localStorage.setItem(KH,"0");}catch(e){} });
  function onScroll(){ var past=bar.getBoundingClientRect().bottom<0; cbar.classList.toggle("show",past); b.classList.toggle("past",past); }
  window.addEventListener("scroll",onScroll,{passive:true}); onScroll();
})();
"""


def page(css: str, tool: str, lang="en", name="BMI Calculator", tag=TAG_EN, tabs="", scripts='<script src="js/bmicalculator.js"></script>', headjs="") -> str:
    return """<!DOCTYPE html>
<html lang="%(lang)s">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%(name)s</title>%(headjs)s
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<div id="status-cover"></div>
<header id="app-bar" role="banner">
  <img src="img/logo.png" alt="" width="64" height="64">
  <div class="t"><div class="name">%(name)s</div><div class="tag">%(tag)s</div></div>
  <button id="menu-btn" class="hb js-menu" type="button" aria-label="Menu">%(burger)s</button>
</header>
<div id="cbar" role="toolbar" aria-label="Quick controls">
  <img src="img/logo.png" alt="" width="28" height="28">
  <div class="cn">%(name)s</div>
  <button class="hb js-down" type="button" aria-label="Smaller text">A&minus;</button>
  <button class="hb js-up" type="button" aria-label="Larger text">A+</button>
  <button class="hb ic js-theme" type="button" aria-label="Switch between light and dark mode">%(theme_btn)s</button>
  <button class="hb ic js-menu" type="button" aria-label="Menu">%(burger)s</button>
  <button id="cbar-hide" class="hb" type="button" aria-label="Hide this bar">&#9650;</button>
</div>
<div id="ctab" role="button" aria-label="Show the quick controls bar">&#9660;</div>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu">
  <div class="row"><b>Text size</b><span><button class="hb btn js-down" type="button">A&minus;</button> <button class="hb btn js-up" type="button">A+</button></span></div>
  <div class="row"><b>Theme</b><button class="hb btn ic js-theme" type="button" aria-label="Switch between light and dark mode">%(theme_btn)s</button></div>
  <div class="sec">Learn more</div>
  <a href="%(ext)s/bmicalculator/body-mass-index" target="_blank" rel="noopener">What is BMI?</a>
  <a href="%(ext)s/bmicalculator/bmi-chart" target="_blank" rel="noopener">BMI chart</a>
  <a href="%(ext)s/bmicalculator/bmi-formula" target="_blank" rel="noopener">BMI formula</a>
  <a href="%(ext)s/bmicalculator/health-tips" target="_blank" rel="noopener">Health tips</a>
  <div class="sec">About</div>
  <a href="%(ext)s/bmicalculator" target="_blank" rel="noopener">BMI Calculator website</a>
  <a href="%(ext)s/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tabs)s%(tool)s
</main>
<div id="app-foot">
  <p><strong>Not medical advice.</strong> BMI is a screening number, not a diagnosis: it does not measure body fat, muscle, age, sex or fitness. Talk to a doctor or dietitian before starting a diet or exercise plan, and before making any medical decision. Children and teens (2&ndash;19) are judged with BMI-for-age percentiles, not these cut-offs: use the <a href="kids.html">Kids &amp; Teens</a> calculator.</p>
  <p><strong>How it is calculated.</strong> BMI = weight (kg) &divide; height (m)&sup2;. Categories follow the World Health Organization adult classification (underweight below 18.5, normal 18.5&ndash;24.9, overweight 25&ndash;29.9, obese 30 and over) or, if you choose it, the WHO Asia-Pacific cut-offs (overweight from 23, obese from 27.5). Healthy weight range = the weights that give a BMI of 18.5 to 24.9 at your height. Source: <a href="https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index" target="_blank" rel="noopener">WHO Body mass index</a>; <a href="https://www.cdc.gov/bmi/adult-calculator/index.html" target="_blank" rel="noopener">CDC adult BMI</a>.</p>
  <p><strong>Your data stays on this device.</strong> Weight, height and saved measurements are stored only in the app on your phone. There are no accounts, no ads and no tracking, and nothing you enter is sent anywhere.</p>
  <p class="links"><a href="%(ext)s/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/bmicalculator" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
%(scripts)s
<script>%(controls)s</script>
</body>
</html>
""" % dict(css=css, app_css=APP_CSS, tool=tool, ext=EXT, version=VERSION, controls=CONTROLS_JS, burger=BURGER, theme_btn=THEME_BTN,
                lang=lang, name=name, tag=tag, tabs=tabs, scripts=scripts, headjs=headjs)


# cold start: reopen the language the person last picked in the language menu
HEAD_REDIRECT = ('<script>try{var _l=localStorage.getItem("mes-bmi-app:lang");'
                 'if(_l&&_l!=="index.html"&&/^[a-zA-Z-]+\.html$/.test(_l)&&!sessionStorage.getItem("mes-bmi-app:started"))location.replace(_l);}catch(e){}</script>')


def tabs(cur: str) -> str:
    a = lambda href, label, on: '<a href="%s"%s>%s</a>' % (href, ' aria-current="page"' if on else "", label)
    return '<nav class="app-tabs" aria-label="Calculator">%s%s</nav>\n' % (
        a("index.html", "Adults (20+)", cur == "adult"), a("kids.html", "Kids &amp; Teens (2&ndash;19)", cur == "kids"))


def drop_print(tool: str, rid: str) -> str:
    # window.print() does nothing inside the iOS / Android WebView, so a Print button would be a dead control (App Review 2.1)
    tool, n = re.subn(r'\s*<button[^>]*(?:\b%s-print\b)[^>]*>[^<]*</button>' % rid, "", tool)
    assert n == 1, "Print button not found in #%s: page markup changed" % rid
    return tool


def short_title(html: str) -> str:
    h1 = re.search(r'<h1 class="page-title">([^<]*)', html).group(1).strip()
    return re.sub(r"\s*\([^)]*\)\s*$", "", h1)


def main() -> None:
    if not SRC.is_dir():
        raise SystemExit("source not found: %s" % SRC)
    if WWW.exists():
        shutil.rmtree(WWW)
    (WWW / "js").mkdir(parents=True)
    (WWW / "img").mkdir()

    pages = []
    # adult calculator: English + 11 languages (same script, the block's data-lang picks the strings)
    for code, folder in [("en", "bmicalculator")] + list(LANGS.items()):
        html = (REPO / "mes.fm" / folder / "index.html").read_text(encoding="utf-8")
        css, tool = extract(html)
        tool = drop_print(rewrite_links(tool), "bm")
        tool = tool.replace("stay in this browser", "stay on this device")
        name = "BMI Calculator" if code == "en" else short_title(html)
        fn = "index.html" if code == "en" else code + ".html"
        out = page(css, tool, lang=code, name=name, tag=TAG_EN if code == "en" else "",
                   tabs=tabs("adult") if code == "en" else "", headjs=HEAD_REDIRECT if code == "en" else "")
        if code != "en":
            out = out.replace('<div class="tag"></div>', "")
        (WWW / fn).write_text(out, encoding="utf-8")
        pages.append(fn)

    # Kids & Teens (CDC BMI-for-age), English only
    kh = (REPO / "mes.fm" / "bmi-calculator-kids" / "index.html").read_text(encoding="utf-8")
    kcss, ktool = extract(kh, "kb")
    ktool = drop_print(rewrite_links(ktool), "kb")
    ktool = ktool.replace("stay in this browser", "stay on this device").replace("in this browser", "on this device")
    (WWW / "kids.html").write_text(page(kcss, ktool, name="BMI for Kids &amp; Teens", tag="BMI-for-age percentile for ages 2 to 19 (CDC growth charts).",
                                        tabs=tabs("kids"), scripts='<script src="js/bmi-calculator-kids.js"></script>'), encoding="utf-8")
    pages.append("kids.html")

    js = (SRC / "js" / "bmicalculator.js").read_text(encoding="utf-8")
    # share links must point at the website (the app's own origin is capacitor://localhost)
    n = js.count("location.origin")
    js = js.replace("location.origin", '"%s"' % EXT)
    # the page script wires the Print button; with the button removed that line would throw, so guard it
    js = js.replace('document.querySelector("#bm .bm-print").onclick = function () { window.print(); };',
                    'var _pb = document.querySelector("#bm .bm-print"); if (_pb) _pb.onclick = function () { window.print(); };')
    assert "var _pb" in js, "print handler line changed"
    (WWW / "js" / "bmicalculator.js").write_text(app_ask.enable(js, "bmicalculator.js"), encoding="utf-8")
    app_ask.bundle(WWW)

    kjs = (REPO / "mes.fm" / "bmi-calculator-kids" / "js" / "bmi-calculator-kids.js").read_text(encoding="utf-8")
    a = "$('kb-print').onclick = function () { window.print(); };"
    assert kjs.count(a) == 1, "kids print handler line changed"
    kjs = kjs.replace(a, "if ($('kb-print')) " + a)
    assert "location.origin" not in kjs and "fetch(" not in kjs
    (WWW / "js" / "bmi-calculator-kids.js").write_text(kjs, encoding="utf-8")

    shutil.copy(SRC / "img" / "logo-512.png", WWW / "img" / "logo.png")

    for fn in pages:
        out = (WWW / fn).read_text(encoding="utf-8")
        bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", "main_js/", "googlesyndication",
                           'href="/', 'src="/', "data-src=") if p in out]
        print("  %-12s %7d bytes%s" % (fn, len(out), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("  js patched: location.origin x%d" % n)
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    import app_update
    app_update.inject(Path(__file__).resolve().parent, 'bmi', '6824009307', 'fm.mes.bmicalculator', 'index.html')


if __name__ == "__main__":
    main()
    add_update_note()
