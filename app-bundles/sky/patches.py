"""What the sky pages need changed inside MES Sky (notes: claude-notes/sky-app.md). The data they load comes from mes.fm (MET Norway, FMI, adsb.lol)
and from OpenFreeMap, Photon and AWS Terrain Tiles. Overture's building tiles are "for data inspection", so the app does without them."""
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SITE = ROOT / "mes.fm"
CDNJS, NPM = "https://cdnjs.cloudflare.com/ajax/libs/", "https://cdn.jsdelivr.net/npm/"
VENDOR = [
    dict(url=CDNJS + "d3/7.9.0/", to="/vendor/d3/", dir="d3", files=["d3.min.js"]),
    dict(url=NPM + "d3-geo-projection@4.0.0/dist/", to="/vendor/d3-geo-projection/", dir="d3-geo-projection", files=["d3-geo-projection.min.js"]),
    dict(url=NPM + "topojson-client@3.1.0/dist/", to="/vendor/topojson/", dir="topojson", files=["topojson-client.min.js"]),
    dict(url=NPM + "maplibre-gl@5.24.1/dist/", to="/vendor/maplibre/", dir="maplibre", files=["maplibre-gl.js", "maplibre-gl.css"]),
]
src = lambda f: (ROOT / "tool_apps_src" / f).read_text(encoding="utf-8")
NAV = ['<nav class="mes-snav"']


def moon(t):
    """mes.fm/moon is hand-made: its styles, scripts and the part below the page's header, put together like a tool page"""
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", t.split("<body", 1)[0], flags=re.S))
    css = re.sub(r"(?m)^\s*(?:html|body|\*)\s*\{[^}]*\}", "", css)
    css += "\n" + "\n".join((SITE / "moon/js" / f).read_text(encoding="utf-8") for f in ("moon-weather.css", "moon-dash.css", "moon-sky.css"))
    a, b = t.index('<div class="location-bar">'), t.index("<!-- FASTCOMMENTS-BLOCK")
    body = t[a:b]
    k = body.index('<div class="sections-toolbar">')
    j, e = body.index('<details class="toc-mobile">'), body.index("</details>") + 10
    body = body[:j] + body[e:]
    k = body.index('<div class="sections-toolbar">')
    k = body.index("</div>", k) + 6
    body = body[:k] + body[k:]
    dash = t.index("// Live Sun / Moon dashboard.")
    fold = t.index("// Make each <h2> section a collapsible")
    one = lambda i: t[t.rindex("<script>", 0, i):t.index("</script>", i) + 9]
    names = re.findall(r'<script src="(/(?:moon|weather|solar-system-today|solstice)/js/[^"]+|/main_js/zone-fix[^"]+)"', t)
    assert len(names) >= 11, names
    return ('<html><head><style>%s</style></head><body><div id="main-content"><div class="container moonpage">%s</div></div>%s%s%s</body></html>'
            % (css, body, "".join('<script src="%s"></script>' % n for n in names), one(fold), one(dash)))


STORIES = [(src("maps/stories.js"), ""), (src("maps/story.js"), "")]   # the films about 9/11, MH370 and Hutchison: not about the sky, and not for an app rated for everyone
OSM_ONLY = "Buildings come from OpenStreetMap: neighbouring houses can be merged, and a missing height is shown as a plain 5 m."
PATCH = {
    "moon": {"src": moon, "inline": ["// Make each <h2> section a collapsible", "// Live Sun / Moon dashboard."],
             "html": [("Set location</button>", "Set place</button>"), ("Place search\n    runs in your browser over a list of towns", "Place search\n    runs on your device over a list of towns")],
             "css": "#main-content .container.moonpage{max-width:1000px;width:auto;padding:0}.moonpage :is(.location-bar,#locStatus){display:none}"},
    "solstice": {"cut": NAV},
    "solar-system-today": {"cut": NAV},
    "zodiac": {"css": "@media (orientation:landscape) and (max-height:520px){.tu .zd-sky.mes-pfill .zd-wheel svg{width:min(100%,calc(100dvh - 5.5em))!important}.tu .zd-sky.mes-pfill .zd-chartrow{grid-template-columns:auto minmax(0,1fr)!important}.tu .zd-sky.mes-pfill .zd-wheelnote{display:none}.tu .zd-sky.mes-pfill .zd-wheel{width:calc(100dvh - 5.5em)}}", "js": [
        ('LOCAL = (Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";', 'PLACE = window.MESSkyPlace && MESSkyPlace.get(), LOCAL = (PLACE && PLACE.tz) || (Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";'),
        ("	function localCity() {\n", "	function localCity() {\n		if (PLACE) return { name: PLACE.n, country: \"\", lat: PLACE.lat, lon: PLACE.lon, tz: PLACE.tz };\n"),
        ('city ? city.name + ", " + city.country : ""', 'city ? city.name + (city.country ? ", " + city.country : "") : ""')]},
    "flights": {"cut": NAV, "js": [
        ("['https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/', 'https://unpkg.com/maplibre-gl@5.24.1/dist/']", "['https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/']"),
        ("qs.get('mock') === '1' || /^(127\\.0\\.0\\.1|localhost)$/.test(location.hostname)", "false"),
        ("fetch('/flights/data/sample.json', { cache: 'no-cache' })", "fetch('data:application/json,{}')"),
        ("			if (!window.maplibregl || !maplibregl.setRTLTextPlugin) return;\n", "			return;\n"),
        ("maplibregl.setRTLTextPlugin('https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js', true)", "Promise.resolve()"),
        ("try { maplibregl.setRTLTextPlugin('https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js', true); } catch (e) { /* ignore */ }", ""),
        ("'/api/flights", "'https://mes.fm/api/flights"),
        ("if (!navigator.geolocation) { toast('This browser cannot share its location.'); return; }", "var sp = window.MESSkyPlace && MESSkyPlace.get(); if (sp) { map.flyTo({ center: [sp.lon, sp.lat], zoom: 8.5 }); return; }")],
        "html": [("&#x1F4CD; Near me", "&#x1F4CD; My place")]},
    "maps": {"cut": NAV, "css": "#main-content #mp .mp-ppop.is-common{color:#1d1c20!important}", "js": STORIES + [
        ('"quiz", "stories", "city"]', '"quiz", "city"]'),
        ('if (Q0.get("story")) S.tab = "stories";', ""),
        ('bsrc: "ovt"', 'bsrc: "osm"'), ('bcol: "source"', 'bcol: "height"'),
        ('  function ovt(which) {\n', '  function ovt(which) {\n    return Promise.reject(new Error("no"));\n'),
        ('"Overture\'s buildings could not load (" + e.message + "), so these come from OpenFreeMap: neighbouring houses are merged and a missing height is a plain 5 m."', '""'),
        (" · OpenMapTiles · Overture Maps Foundation", " · OpenMapTiles"),
        ('.catch(function () { return import("https://unpkg.com/three@0.170.0/build/three.module.min.js"); })', ""),
        ("trees: !small", "trees: false"),
        ],
        "html": [
        ('<button type="button" role="tab" data-tab="stories" aria-selected="false">📽️ Stories</button>', ""),
        ('<label>Look <select id="mp-look"><option value="normal">Coloured</option><option value="engraved">Engraved paper</option></select></label>', '<select id="mp-look" hidden><option value="normal">Coloured</option></select>'),
        ('<option value="ovt">Overture Maps (OpenStreetMap + Google + Microsoft)</option>', ""),
        ('<option value="source">Where the outline came from</option>', ""),
        ('(OpenStreetMap, Google Open Buildings, Microsoft via Overture Maps)', '(OpenStreetMap)'),
        (' · <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture</a></span>', "</span>"),
        ('<label><input type="checkbox" id="mpc-trees"> Trees <small>(up to 4 MB more)</small></label>', '<input type="checkbox" id="mpc-trees" hidden>'),
        ]},
}
_P = PATCH["maps"]["html"]


def _between(slug, a, b, new):
    """the text of a page from a to b (both included) is replaced by new; read from the source, so a changed page stops the build"""
    t = src(slug + "/content.html")
    i = t.index(a)
    return t[i:t.index(b, i) + len(b)], new


_P += [_between("maps", '<p class="tu-note mp-bnote">', "</p>", '<p class="tu-note mp-bnote">Building outlines load as small map tiles from <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL).</p>'),
       _between("maps", "<li>Buildings and single trees:", "</li>", "<li>Buildings: OpenFreeMap as well. " + OSM_ONLY + "</li>")]
FILE_WORDS = {"/weather/js/moon-data.js": [('fetch("/api/weather?', 'fetch("https://mes.fm/api/weather?'), ("function local() { return ", "function local() { return false && ")]}


def EXTRA(B):
    w = B.www / "bundle"
    for n, f in enumerate(["mes.fm/moon/js/astronomy.browser.min.js", "mes.fm/main_js/zone-fix.js", "mes.fm/weather/js/moon-data.js", "mes.fm/moon/js/moon-sky-lib.js", "app-bundles/sky/tonight-lib.js"]):
        shutil.copy(ROOT / f, w / ("home-extra-%d.js" % n))
    # the time zone of a place, without asking anybody (CC0); goes before the shared place on every page
    t = (SITE / "api/_tz-lookup.js").read_text(encoding="utf-8")
    p = w / "tool-extra-1-place.js"
    p.write_text(t.replace('"undefined"!=typeof module&&(module.exports=tzlookup)', "window.tzlookup=tzlookup") + "\n" + p.read_text(encoding="utf-8"), encoding="utf-8")
    assert "window.tzlookup=tzlookup" in p.read_text(encoding="utf-8")
    for f in ("/gallery/data/places.json", "/weather/data/zones.json", "/solstice/data/sky.json"):
        B.add(f)
    for f in sorted((SITE / "birthday/data").glob("*.json")):   # famous people of the zodiac page (Wikidata, CC0)
        B.add("/" + str(f.relative_to(SITE)))
