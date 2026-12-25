"""What the calculators need changed inside the app (everything else is the web page as it is)."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
VENDOR = [dict(url="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/", to="/vendor/chart/", dir="chart", files=["chart.umd.js"])]
JQ = "/main_js/jquery-1.11.3.min.js"
PATCH = {
    "percentagecalculator": {
        "derive": True, "first": [JQ], "inline": ["getElementById('pc-ask')"],
        # the natural AI voices are a 92 MB download: the device's own voices speak in the app
        "js": [("/^en\\b/i.test(LANG) && !window.Capacitor && window.Worker", "false && window.Worker"), ("'/main_js/narrate.js?v=1'", "''")]},
    # the class board is a service of the website (it sends grades to our server)
    "gradecalculator": {"cut": ['<div class="tu-card" id="gb">'], "html": [("<h2>Class board: compare with your class</h2>", "")], "js": [('"/main_js/hive.js?v=2"', '""')]},
    # other languages and pages that only the website has
    "bmicalculator": {"cut": ['<nav class="bm-lang"']},
    "gpacalculator": {"cut": ['<nav class="gp-lang"']},
    "quantum-calculator": {"cut": ['<nav class="qm-fam"']},
    "earth-curvature-calculator": {"cut": ['<nav class="mes-snav"']},
    "3d-graphing-calculator": {"js": [(", 'https://unpkg.com/three@0.170.0/build/three.module.min.js']", "]")]},
    # the figures are packed in; the page on the web refreshes them from the publishers
    "inflationcalculator": {
        "derive": True, "first": ["/vendor/chart/chart.umd.js"],
        "js": [("if (++fails === 2 && !DATA) fatal('The inflation data could not be loaded. Please check your connection and reload.')", "if (!DATA) fatal('The inflation data could not be read.')"),
               ("    fetchJSON('/api/inflation', 25000).then(function (d) { isLive = true; setData(d, true); }, failed);\n", ""),
               ("' (live refresh in progress)'", "''"), ("sc.src = 'https://unpkg.com/chart.js@4.4.7/dist/chart.umd.js'", "sc.src = '/vendor/chart/chart.umd.js'")]},
    # today's rate comes from a service on the internet; in the app the rate really paid is typed in
    "expense-splitter": {"css": ".xs-rate [data-fetch]{display:none!important}", "html": [(", or fetch today's rate.", ".")]},
}


def EXTRA(b):
    """the maths behind the answers in the search box (home-extra.js)"""
    out = b.www / "bundle"
    calc = (ROOT / "tool_apps_src/calculator/lib.js").read_text(encoding="utf-8")
    units = (ROOT / "tool_apps_src/unit-conversion/app.js").read_text(encoding="utf-8")
    end = '	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();'
    assert units.count(end) == 1
    units = units.replace(end, '	window.MESUnitsQuick = function (q) { var p = parseQuick(q); return p && { from: fmt(p.v, "auto") + " " + p.a.sym, to: fmt(convert(p.v, p.a, p.b), "auto") + " " + p.b.sym }; };')
    (out / "home-extra-lib.js").write_text(calc + "\n" + units + "\n" + (ROOT / "mes.fm/main_js/mes-ask.js").read_text(encoding="utf-8"), encoding="utf-8")
