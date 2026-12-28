#!/usr/bin/env python3
"""Links the owner's series lessons to the two series calculators, and gives the two lessons that Google shows
thousands of times without a click a title and description that say what is on the page.

  python3 add_series_calc_links.py            dry run
  python3 add_series_calc_links.py --apply    write

PAGES: slug -> (which calculator, formula to open it with, first n, one or two sentences "In short" or None).
The box goes straight under the page's <h1> between SERIES-CALC markers and is replaced on every run, so edit the
text here, never in the pages. HEADS: slug -> (title, description) for <title>, description, og: and twitter: tags;
the visible <h1> is left as the owner wrote it. Verdicts written here must match the calculator:
node tool_apps_src/infinite-series-calculator-tests.js runs every formula in PAGES."""
import html, re, sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent / "mes.fm"
APPLY = "--apply" in sys.argv
ALT, INF = ("alternating-series-calculator", "Alternating Series Calculator"), ("infinite-series-calculator", "Infinite Series Calculator")

PAGES = {
    "alternating-series": (ALT, "(-1)^(n+1)/n", 1, "An alternating series switches between plus and minus. It converges when the sizes of its terms shrink steadily to 0 (the alternating series test), and the error of a partial sum is then never larger than the first term left out."),
    "infinite-series": (INF, "1/2^n", 1, None),
    "infinite-series-definition-notation": (INF, "1/2^n", 1, None),
    "infinite-series-geometric-series-sum": (INF, "3*(1/2)^n", 0, "A geometric series multiplies by the same number r every time. If r is between -1 and 1 it converges, and its sum is the first term divided by 1 - r."),
    "infinite-series-geometric-series-examples": (INF, "4^n/3^(n-1)", 1, "Divide any term by the one before it. If the answer is always the same number r, the series is geometric. It converges when r is between -1 and 1, with the sum first term / (1 - r), and diverges otherwise."),
    "infinite-series-telescoping-sum": (INF, "1/(n(n+1))", 1, None),
    "infinite-series-harmonic-series": (INF, "1/n", 1, None),
    "infinite-series-divergence-test": (INF, "n^2/(5n^2+4)", 1, None),
    "infinite-series-adding-series": (INF, "3/(n(n+1)) + 1/2^n", 1, None),
    "integral-test": (INF, "1/(n^2+1)", 1, None),
    "integral-test-introduction": (INF, "1/n^2", 1, None),
    "integral-test-convergence": (INF, "1/(n^2+1)", 1, None),
    "integral-test-ln-n-over-n": (INF, "ln(n)/n", 1, None),
    "integral-test-p-series": (INF, "1/n^3", 1, None),
    "integral-test-remainder-estimate": (INF, "1/n^3", 1, None),
    "comparison-tests": (INF, "5/(2n^2+4n+3)", 1, None),
    "ratio-root-tests": (INF, "(-1)^n n^3/3^n", 1, None),
    "testing-series": (INF, "n*e^(-n^2)", 1, None),
    "sequences-series": (INF, "1/n^2", 1, None),
    "sequences-series-review": (INF, "1/n^2", 1, None),
    "review-1-sequence-vs-series": (INF, "1/n", 1, None),
    "review-3-geometric-p-series": (INF, "1/n^2", 1, None),
}
HEADS = {
    "alternating-series": ("Alternating Series Test: Proof, Examples & Error Bound", "What an alternating series is, when it converges, the proof of the alternating series test, worked examples and the error estimate. Video, full notes and a calculator with steps."),
    "infinite-series-geometric-series-examples": ("Geometric Series: Does It Converge or Diverge? Examples", "How to tell if a geometric series converges or diverges: find the ratio r, check that |r| is less than 1, then find the sum. Worked examples, video and a calculator with steps."),
}
STYLE = ("<style>.scl{margin:0.9em 0 1.2em;padding:0.8em 1.1em;border:1px solid #c9c6f2;border-left:0.35em solid #4338ca;border-radius:0.45em;background:#f3f2ff;line-height:1.5}"
         ".scl p{margin:0 0 0.55em;color:#222}.scl p:last-child{margin:0}.scl a{color:#3730a3;font-weight:700}"
         "body.dark-mode .scl{background:#1d1c33;border-color:#4a45a0}body.dark-mode .scl p{color:#e6e6ea}body.dark-mode .scl a{color:#b9b4ff}</style>")
MARK = re.compile(r"\n?<!-- SERIES-CALC -->.*?<!-- /SERIES-CALC -->", re.S)


def box(calc, a, n, short):
    link = "/%s?a=%s&amp;n=%d" % (calc[0], quote(a, safe="()"), n)
    out = "\n<!-- SERIES-CALC -->%s<div class=\"scl\">" % STYLE
    if short:
        out += "<p><strong>In short:</strong> %s</p>" % html.escape(short, quote=False)
    return out + ('<p><a href="%s">%s</a>: type any series and see whether it converges, the test that proves it, every step, and a chart of the sum.</p></div><!-- /SERIES-CALC -->' % (link, calc[1]))


def head(s, title, desc):
    t, d = html.escape(title), html.escape(desc)
    s, k = re.subn(r"<title>.*?</title>", lambda m: "<title>%s | MES</title>" % t, s, count=1, flags=re.S)
    for pat, v in ((r'(name="description" content=")[^"]*', d), (r'(property="og:title" content=")[^"]*', t), (r'(property="og:description" content=")[^"]*', d),
                   (r'(name="twitter:title" content=")[^"]*', t), (r'(name="twitter:description" content=")[^"]*', d)):
        s, j = re.subn(pat, lambda m, v=v: m.group(1) + v, s, count=1)
        k += j
    if k != 6:
        print("  only %d of 6 head tags found" % k)
    return s


changed = 0
for slug, (calc, a, n, short) in PAGES.items():
    f = ROOT / slug / "index.html"
    old = f.read_text(encoding="utf-8")
    s = MARK.sub("", old)
    i = s.find("</h1>")
    if i < 0:  # some section pages have a second <h1> further down: the first one is the title
        print("NO <h1>:", slug)
        continue
    s = s[:i + 5] + box(calc, a, n, short) + s[i + 5:]
    if slug in HEADS:
        s = head(s, *HEADS[slug])
    if s != old:
        changed += 1
        print("update", slug)
        if APPLY:
            f.write_text(s, encoding="utf-8")
print("%d page(s) %s" % (changed, "written" if APPLY else "would change (dry run)"))
