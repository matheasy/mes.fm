#!/usr/bin/env python3
"""Writes the birthday texts that must be in the served HTML (search engines and readers without scripts), from the
same data files the page uses (mes.fm/birthday/data/MM.json, made by build_birthdays.py):

  tool_apps_src/birthday/year.html      every day of the year with its best-known people + links to the month pages ({{YEAR}} in content.html)
  tool_apps_src/birthday/preload.html   starts loading this month's people before the page script runs ({{PRELOAD}})
  tool_apps_src/birthday-months/MM.html the body of mes.fm/famous-birthdays-<month> (12 pages) + months.json (titles, texts, JSON-LD)

  python3 build_birthday_pages.py            dry run
  python3 build_birthday_pages.py --apply    write, then: python3 build_tool_apps.py --only=birthday,zodiac,<12 months> --apply

Everything stated is true whatever the date is: years of birth and death, never an age. Tests: node tool_apps_src/birthday-tests.js."""
import html, json, re, sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
DATA, SRC, OUT = ROOT / "mes.fm/birthday/data", ROOT / "tool_apps_src/birthday", ROOT / "tool_apps_src/birthday-months"
APPLY = "--apply" in sys.argv
MONTHS = "January February March April May June July August September October November December".split()
DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
PER_DAY = 8          # people per day on a month page
STONE = ["garnet", "amethyst", "aquamarine", "diamond", "emerald", "pearl", "ruby", "peridot", "sapphire", "opal", "topaz", "turquoise"]
FLOWER = ["carnation", "violet", "daffodil", "daisy", "lily of the valley", "rose", "larkspur", "gladiolus", "aster", "marigold", "chrysanthemum", "narcissus"]
SIGNS = [("Capricorn", "Aquarius", 20), ("Aquarius", "Pisces", 19), ("Pisces", "Aries", 20), ("Aries", "Taurus", 20), ("Taurus", "Gemini", 21), ("Gemini", "Cancer", 21),
         ("Cancer", "Leo", 22), ("Leo", "Virgo", 23), ("Virgo", "Libra", 23), ("Libra", "Scorpio", 23), ("Scorpio", "Sagittarius", 22), ("Sagittarius", "Capricorn", 21)]
esc = lambda s: html.escape(str(s), quote=True)
slug = lambda m: "famous-birthdays-" + MONTHS[m - 1].lower()
wiki = lambda p: p["link"] or "https://en.wikipedia.org/wiki/" + quote(p["wiki"], safe="_-.,()'!:*") if (p["link"] or p["wiki"]) else "https://www.wikidata.org/wiki/" + p["id"]


def names(ps):
    n = [p["name"] for p in ps]
    return n[0] if len(n) == 1 else ", ".join(n[:-1]) + " and " + n[-1]


def life(p):
    return "%s–%s" % (p["dob"][:4], p["dod"][:4]) if p["dod"] else "born " + p["dob"][:4]


def about(p):      # the description without its own "(born 1954)" / "(1856–1924)"
    return re.sub(r"\s*\((?:born |b\. |c\. )?[^()]*\d{3,4}[^()]*\)\s*$", "", p["desc"]).strip()


def load():
    out, fields = {}, {}
    for m in range(1, 13):
        j = json.loads((DATA / ("%02d.json" % m)).read_text(encoding="utf-8"))
        fields = j["fields"]
        ps = [dict(zip(j["cols"], r)) for r in j["rows"]]
        for d in range(1, DAYS[m - 1] + 1):
            out[m, d] = sorted((p for p in ps if int(p["dob"][8:10]) == d), key=lambda p: p["rank"])
    return out, fields


def month_nav(cur=0):
    return '<nav class="bd-mnav" aria-label="Famous birthdays by month">' + "".join(
        '<a href="/%s"%s>%s</a>' % (slug(m), ' aria-current="page"' if m == cur else "", MONTHS[m - 1]) for m in range(1, 13)) + "</nav>"


def year_html(days):
    h = ['<h2>Famous birthdays for every day of the year</h2>', '<p>The best-known people born on each day. Open a month for the full list with dates and what they are known for.</p>', month_nav()]
    for m in range(1, 13):
        n = sum(len(days[m, d]) for d in range(1, DAYS[m - 1] + 1))
        h.append('<details class="bd-ym" data-m="%d"><summary>%s <span>%d people</span></summary><ul>' % (m, MONTHS[m - 1], n))
        for d in range(1, DAYS[m - 1] + 1):
            h.append('<li data-d="%d"><a href="/%s#d%d">%s %d</a> %s</li>' % (d, slug(m), d, MONTHS[m - 1], d, esc(" · ".join(p["name"] for p in days[m, d][:3]))))
        h.append("</ul></details>")
    return "\n".join(h) + "\n"


def month_page(m, days, fields, ver):
    M, nd = MONTHS[m - 1], DAYS[m - 1]
    every = [p for d in range(1, nd + 1) for p in days[m, d]]
    top = sorted((p for p in every if p["id"] not in ("Q352", "Q855")), key=lambda p: p["rank"])      # Hitler and Stalin stay in the lists, not in the headline
    busy = max(range(1, nd + 1), key=lambda d: len(days[m, d]))
    cnt = {}
    for p in every:
        cnt[p["field"]] = cnt.get(p["field"], 0) + 1
    order = [k for k in sorted(cnt, key=lambda k: -cnt[k]) if k != "other"]
    old = min((p for p in every), key=lambda p: p["dob"])
    a, b, ch = SIGNS[m - 1]
    prev, nxt = (m - 2) % 12 + 1, m % 12 + 1
    h = ['<div class="tu" id="bm" data-m="%d" data-v="%s">' % (m, ver), month_nav(m),
         '<div class="tu-card bm-top"><div class="bm-head"><h2>%s at a glance</h2></div>' % M,
         '<p>%s has <strong>%s famous birthdays</strong> in this list. The best-known people born in %s are %s. The fullest day is <a href="#d%d">%s %d</a>, with %d people.</p>' % (M, "{:,}".format(len(every)), M, esc(names(top[:5])), busy, M, busy, len(days[m, busy])),
         '<p>Most people born in %s are %s until about the %s, then %s. The birthstone is %s and the birth flower is the %s. The earliest birth in the list is %s (%s %d, %d).</p>'
         % (M, a, "%d%s" % (ch, {1: "st", 2: "nd", 3: "rd"}.get(ch % 10, "th") if ch not in (11, 12, 13) else "th"), b, STONE[m - 1], FLOWER[m - 1], esc(old["name"]), M, int(old["dob"][8:10]), int(old["dob"][:4])),
         '<div class="bm-bars" role="group" aria-label="Show one field only">']
    mx = cnt[order[0]]
    for k in order:
        h.append('<button type="button" data-f="%s" aria-pressed="false"><span class="bm-bl">%s</span><span class="bm-bb"><i style="width:%d%%"></i></span><b>%d</b></button>' % (k, esc(fields[k]), max(2, round(100 * cnt[k] / mx)), cnt[k]))
    h += ['</div><p class="tu-note">How many people are known for each field. Press one to list all of them below.</p></div>',
          '<div class="tu-card bm-pick"><div class="tu-field"><label for="bm-q">Find a name or a job in %s</label><input id="bm-q" class="tu-input" type="search" autocomplete="off" placeholder="e.g. actor, physicist, Beethoven"></div>' % M,
          '<div class="bm-cal" aria-label="Jump to a day">' + "".join('<a href="#d%d" data-d="%d">%d</a>' % (d, d, d) for d in range(1, nd + 1)) + '</div><p class="bm-none" id="bm-none" role="status" hidden></p></div>', '<div class="bm-days">']
    items = []
    for d in range(1, nd + 1):
        ps = days[m, d]
        t = ps[0]
        pic = ' data-img="%s" data-n="%s"' % (esc(t["img"]), esc(t["name"])) if t.get("img") else ""
        h.append('<section class="bm-day" id="d%d" data-d="%d"><h3><a href="/birthday?d=%02d-%02d">%s %d</a></h3><span class="bm-pic"%s></span><ul>' % (d, d, m, d, M, d, pic))
        for p in ps[:PER_DAY]:
            ab = about(p)
            h.append('<li data-f="%s"><a href="%s" target="_blank" rel="noopener">%s</a> <span class="bm-l">%s</span>%s</li>' % (p["field"], esc(wiki(p)), esc(p["name"]), life(p), '<span class="bm-a">%s</span>' % esc(ab) if ab else ""))
        h.append('</ul><p class="bm-all"><a href="/birthday?d=%02d-%02d">%s</a></p></section>' % (m, d, "All %d people born on %s %d" % (len(ps), M, d) if len(ps) > PER_DAY else "More about %s %d" % (M, d)))
        x = {"@type": "Person", "name": t["name"], "birthDate": t["dob"], "sameAs": wiki(t)}
        if t["dod"]:
            x["deathDate"] = t["dod"]
        if about(t):
            x["description"] = about(t)
        items.append({"@type": "ListItem", "position": d, "item": x})
    h += ["</div>", '<div class="bm-pn"><a class="tu-btn" href="/%s">‹ %s</a><a class="tu-btn tu-btn--primary" href="/birthday">Born today</a><a class="tu-btn" href="/%s">%s ›</a></div>' % (slug(prev), MONTHS[prev - 1], slug(nxt), MONTHS[nxt - 1]),
          '<p class="tu-note bd-src">People and dates: <a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a> (CC0), ordered by how many Wikipedia language editions have an article about them. Dates before the calendar change (1582, later in some countries) are in today&rsquo;s calendar. Portraits: <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a>, loaded from upload.wikimedia.org by your browser; click one for its author and licence.</p>', "</div>"]
    ld = [{"@context": "https://schema.org", "@type": "ItemList", "name": "Best-known person born on each day of " + M, "numberOfItems": nd, "itemListElement": items},
          {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "Famous Birthdays", "item": "https://mes.fm/birthday"},
                                                                                            {"@type": "ListItem", "position": 2, "name": M, "item": "https://mes.fm/" + slug(m)}]}]
    meta = {"slug": slug(m), "h1": "Famous Birthdays in " + M, "title": "%s Birthdays: Famous People Born Each Day | MES" % M,
            "desc": "Famous people born on every day of %s: %s and %s more, with their year of birth and what they are known for." % (M, ", ".join(p["name"] for p in top[:3]), "{:,}".format(len(every) - 3)), "ld": ld}
    return "\n".join(h) + "\n", meta


def main():
    days, fields = load()
    ver = re.search(r'var DATA_V = "([^"]*)"', (SRC / "lib.js").read_text(encoding="utf-8")).group(1)
    files = {SRC / "year.html": year_html(days),
             SRC / "preload.html": '<script>(function(){var q=/[?&]d=(?:\\d{4}-)?(\\d\\d)-\\d\\d/.exec(location.search),m=q?q[1]:("0"+(new Date().getMonth()+1)).slice(-2),l=document.createElement("link");l.rel="preload";l.as="fetch";l.crossOrigin="anonymous";l.href="/birthday/data/"+m+".json?v=%s";document.head.appendChild(l)})()</script>\n' % ver}
    metas = []
    for m in range(1, 13):
        files[OUT / ("%02d.html" % m)], meta = month_page(m, days, fields, ver)
        metas.append(meta)
    files[OUT / "months.json"] = json.dumps(metas, ensure_ascii=False, indent=1) + "\n"
    for f, t in files.items():
        same = f.exists() and f.read_text(encoding="utf-8") == t
        print("%-9s %7d bytes  %s" % ("same" if same else "write" if APPLY else "would", len(t.encode()), f.relative_to(ROOT)))
        if APPLY and not same:
            f.write_text(t, encoding="utf-8")
    if APPLY:
        print("now: python3 build_tool_apps.py --only=birthday,zodiac,%s --apply" % ",".join(x["slug"] for x in metas))


if __name__ == "__main__":
    main()
