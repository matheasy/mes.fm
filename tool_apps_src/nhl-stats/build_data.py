#!/usr/bin/env python3
"""Data files of mes.fm/nhl-stats.

  python3 -I tool_apps_src/nhl-stats/build_data.py <hdb folder> <wikipedia folder> [--fetch]

<hdb folder>:  Hockey Databank v13.0 (Scoring.csv, Goalies.csv, Teams.csv, Master.csv), seasons 1917-18 to 2017-18. The original site is gone;
               mirror used: github.com/rippinrobr/hockey-databank. Licence (readme.txt): free use, also commercial, with its notice shown in full.
<wikipedia folder>: <year>.json per season from 2018-19 on, {title: {rev, t: wikitext}}; --fetch downloads the seasons that are missing (slowly, and it
               waits when Wikipedia says 429) and the categories of new players (_pos.json), which give their position. CC BY-SA 4.0.
Writes mes.fm/nhl-stats/data/databank.json and wikipedia.json: two files on purpose, the licences differ. A NEW SEASON: raise LAST, run with --fetch,
read the report (goals against the standings), bump DATA_V in app.js."""
import csv, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
FIRST, LAST = 2018, 2025
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../mes.fm/nhl-stats/data")
args = [a for a in sys.argv[1:] if not a.startswith("--")]
HDB, WP = args[0], args[1]
label = lambda y: "%d–%02d" % (y, (y + 1) % 100)

# ---------- Wikipedia: fetch ----------
def api(**p):
    p.update(format="json", formatversion="2", maxlag="5")
    for _ in range(8):
        try:
            r = urllib.request.Request("https://en.wikipedia.org/w/api.php", data=urllib.parse.urlencode(p).encode(), headers={"User-Agent": "hockey-season-table-reader/1.0 (one-off, small batch)"})
            d = json.load(urllib.request.urlopen(r, timeout=60))
            if "error" not in d: return d
            time.sleep(8)
        except urllib.error.HTTPError as e: time.sleep(min(180, int(e.headers.get("Retry-After") or 45) + 5))
        except OSError: time.sleep(15)
    raise SystemExit("Wikipedia did not answer")
def pages(titles, **p):
    out = {}
    for i in range(0, len(titles), 50 if p.get("prop") == "categories" else 20):
        chunk, cont = titles[i:i + (50 if p.get("prop") == "categories" else 20)], {}
        while True:
            q = api(action="query", redirects="1", titles="|".join(chunk), **p, **cont)
            to = {m["from"]: m["to"] for m in q["query"].get("normalized", []) + q["query"].get("redirects", [])}; back = {}
            for a in chunk:
                b = a
                for _ in range(3): b = to.get(b, b)
                back.setdefault(b, []).append(a)
            for g in q["query"]["pages"]:
                for a in back.get(g["title"], [g["title"]]): yield g, a
            if "continue" not in q: break
            cont = q["continue"]
        time.sleep(3)
def fetch():
    for y in range(FIRST, LAST + 2):   # one more: its team articles name players of the last season
        f = os.path.join(WP, "%d.json" % y)
        if os.path.exists(f): continue
        s = label(y); d = api(action="query", list="categorymembers", cmtitle="Category:%s NHL season by team" % s, cmlimit="100", cmnamespace="0")
        t = [m["title"] for m in d["query"]["categorymembers"] if m["title"].endswith("season") and "NHL season" not in m["title"]]
        t += ["Template:%s NHL %s standings" % (s, x) for x in ("Eastern Conference", "Western Conference", "Atlantic Division", "Metropolitan Division", "Central Division", "Pacific Division")] + ["Template:%s NHL standings" % s]
        got = {g["title"]: dict(rev=g["revisions"][0]["revid"], t=g["revisions"][0]["slots"]["main"]["content"]) for g, _ in pages(t, prop="revisions", rvprop="content|ids", rvslots="main") if g.get("revisions")}
        json.dump(got, open(f, "w")); print(s, len(got), flush=True)

# ---------- Wikipedia: read the tables ----------
def plain(s):
    s = re.sub(r"<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->", "", s, flags=re.S); s = re.sub(r"<sup>.*?</sup>|<small>|</small>|<br ?/?>|<[^>]+>", " ", s)
    s = re.sub(r"\{\{(?:sort|sorttext|nts|ntsh)\|([^{}|]*)(?:\|([^{}|]*))?\}\}", lambda m: m.group(2) or m.group(1), s, flags=re.I)
    return s
def cellv(s):  # "style=... | value" -> value
    m = re.match(r"^\s*(?:(?:style|align|scope|class|data-sort-value|rowspan|colspan|bgcolor|width|nowrap)\b[^|\[{]*)\|(?!\|)", s, re.I)
    return s[m.end():] if m else s
def num(s):
    s = re.sub(r"\[\[[^\]]*\]\]|\{\{[^}]*\}\}|'''?|[,†‡*^#↑↓+\s]", "", plain(s)).replace("−", "-").replace("–", "-").replace("—", "-")
    m = re.match(r"^-?\d*\.?\d+", s); return float(m.group(0)) if m else None
def who(s):  # -> (link title, shown name)
    s = plain(s); m = re.search(r"\{\{\s*sort ?name\s*\|([^{}]*)\}\}", s, re.I)
    if m:
        p, kw = [], {}
        for x in m.group(1).split("|"):
            a = x.split("=", 1)
            if len(a) == 2: kw[a[0].strip()] = a[1].strip()
            else: p.append(x.strip())
        p = p or [kw.get("1", ""), kw.get("2", "")]
        nm = (p[0] + " " + (p[1] if len(p) > 1 else "")).strip(); link = p[2] if len(p) > 2 and p[2] else kw.get("link") or nm + (" (%s)" % kw["dab"] if kw.get("dab") else ""); return link, nm
    m = re.search(r"\[\[([^|\]]+)(?:\|([^\]]+))?\]\]", s)
    if m:
        nm = (m.group(2) or m.group(1)).strip()
        if re.match(r"^[^,]+, [^,]+$", nm): nm = " ".join(reversed(nm.split(", ")))
        return m.group(1).strip(), re.sub(r"\s*\(.*\)$", "", nm)
    return None
def tables(t):
    for m in re.finditer(r"\{\|.*?\n\s*\|\}", t, re.S):
        tb = m.group(0); rows = []
        for r in re.split(r"\n\s*\|-[^\n]*", tb):
            c = []
            for ln in r.split("\n"):
                ln = ln.strip()
                if ln.startswith(("|+", "{|", "|}")) or not ln: continue
                if ln[0] == "!": c += [cellv(x) for x in re.split(r"!!|\|\|", ln[1:])]
                elif ln[0] == "|": c += [cellv(x) for x in re.split(r"\|\|", ln[1:])]
                elif c: c[-1] += " " + ln
            if c: rows.append(c)
        yield m.start(), tb, rows
HD = lambda s: re.sub(r"[^A-Za-z%+/−–-]", "", re.sub(r"\{\{abbr\|([^|}]*)\|[^}]*\}\}|\{\{tooltip\|([^|}]*)\|[^}]*\}\}|\{\{ref[^}]*\}\}|\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", lambda m: m.group(1) or m.group(2) or m.group(3) or "", plain(s), flags=re.I)).upper()
def stats(t):
    """-> (skaters [(link, name, gp, g, a, pim, pm)], goalies [(link, name, gp, min, w, l, ot, sho, ga, sa)])"""
    t = re.sub(r"<!--.*?-->", "", t, flags=re.S); found = {"s": [], "g": []}
    for at, tb, rows in tables(t):
        for hi, r in enumerate(rows[:3]):
            h = [HD(x) for x in r]
            if "PLAYER" in h and "GP" not in h and h[-1] == "REGULARSEASON" and hi + 1 < len(rows): h = h[:-1] + [HD(x) for x in rows[hi + 1]]; hi += 1   # two rows of headings
            if "GP" in h and ("PIM" in h or "GAA" in h) and ("PLAYER" in h or "NAME" in h): break
        else: continue
        cap = (re.search(r"\|\+(.*)", tb) or [0, ""])[1].lower() + " " + t[max(0, at - 250):at].lower().split("|}")[-1]; po = max(cap.find("playoff"), cap.find("postseason")) >= 0 and "regular" not in cap
        kind = "g" if "GAA" in h or "SO" in h else "s"; ix = {k: h.index(k) for k in h}; nm = ix.get("PLAYER", ix.get("NAME")); out = []
        for r in rows[hi + 1:]:
            if len(r) < len(h) - 1: continue
            p = who(r[nm])
            if not p: continue
            def v(*ks):
                for k in ks:
                    if k in ix and ix[k] < len(r): return num(r[ix[k]])
                return None
            if kind == "s": pm = next((num(r[i]) for i, k in enumerate(h) if k.startswith("+/") and i < len(r)), None); out.append((p[0], p[1], v("GP"), v("G"), v("A"), v("PIM"), pm))
            else:
                k = "TOI" if "TOI" in ix else "MIN" if "MIN" in ix else None; mt = re.match(r"\s*([\d,]+)", plain(r[ix[k]])) if k else None
                out.append((p[0], p[1], v("GP"), float(mt.group(1).replace(",", "")) if mt else None, v("W"), v("L"), v("OT", "OTL", "T"), v("SO"), v("GA"), v("SA")))
        if out: found[kind].append((po, out))
    pick = lambda l: next((o for po, o in l if not po), [])
    return pick(found["s"]), pick(found["g"])
# ---------- a player's own article: one season of the career table ----------
def career(t, y, team, goalie):
    """-> [gp, g, a, pim] or [gp, min, w, l, ot, so, ga, sa] for that team, or None"""
    s = re.compile(r"%d[–-](%02d|%d)\b" % (y, (y + 1) % 100, y + 1)); t = re.sub(r"<!--.*?-->", "", t, flags=re.S); last = ""
    for _, tb, rows in tables(t):
        if "NHL" not in tb: continue
        for r in rows:
            c = [plain(x) for x in r]; i = next((k for k, x in enumerate(c[:5]) if re.search(r"\bNHL\b", x) and not re.search(r"\d{4}", x)), None)
            if i is None or i < 1: continue
            if s.search(" ".join(c[:i])): last = "y"
            elif re.search(r"\d{4}[–-]\d\d", " ".join(c[:i])): last = ""
            if last != "y" or norm(team) not in norm(c[i - 1]): continue
            v = [num(x) for x in c[i + 1:]]
            if goalie:
                if len(v) < 9 or v[0] is None: return None
                gp, w, l, ot = v[:4]; m = re.match(r"\s*([\d,]+)", c[i + 5]); mn = float(m.group(1).replace(",", "")) if m else None; ga, so, sv = v[5], v[6], v[8]
                return None if mn is None or ga is None else [gp, mn, w or 0, l or 0, ot or 0, so or 0, ga, round(ga / (1 - sv)) if sv and sv < 1 else None]
            return [v[0], v[1], v[2], v[4] or 0] if len(v) >= 5 and v[0] and v[1] is not None and v[2] is not None else None
    return None
def infobox(t, p):   # position and year of birth from the article itself
    m = re.search(r"\|\s*position\s*=\s*([^\n]*)", t); s = plain(m.group(1)).lower() if m else (re.search(r"'''[^\n]*", t) or [""])[0][:900].lower()
    b = re.search(r"\|\s*birth_date\s*=[^\n]*?(\d{4})", t)
    return [p[0] or ("G" if "goal" in s else "D" if "defen" in s else "F" if re.search(r"cent(re|er)|wing|forward", s) else ""), p[1] or (int(b.group(1)) if b else 0)]
# players whose names stand in no table and no link of the season article
EXTRA = {(2020, "Arizona Coyotes"): "Drake Caggiula",
         (2025, "Chicago Blackhawks"): "Teuvo Teräväinen, André Burakovsky, Ilya Mikheyev, Ryan Donato, Oliver Moore (ice hockey), Oliver Moore, Ryan Greene (ice hockey), Ryan Greene, Alex Vlasic, Artyom Levshunov, Ethan Del Mastro, Landon Slaggert, Nick Lardis, Kevin Korchinski, Lukas Reichel, Sacha Boisvert, Nolan Allan, Roman Kantserov"}
# another spelling of the first name -> the name to use (the report lists new pairs under "perhaps the same man")
SAME = {"williamborgen": "Will Borgen", "jacobmiddleton": "Jake Middleton", "joeldaccord": "Joey Daccord", "josephveleno": "Joe Veleno", "artyomzub": "Artem Zub", "williamlockwood": "Will Lockwood", "janismoser": "J.J. Moser",
        "yegorchinakhov": "Egor Chinakhov", "matthewboldy": "Matt Boldy", "mattdumba": "Mathew Dumba", "nicholasabruzzese": "Nick Abruzzese", "mikeyeyssimont": "Michael Eyssimont", "matthewcoronato": "Matt Coronato", "matthewpoitras": "Matt Poitras",
        "maxwellcrozier": "Max Crozier", "sammyblais": "Samuel Blais"}
# wrong rows on Wikipedia (read 2026-12-26). (gp, g, a, pim), or None = never played for that team
FIX = {(2020, "DET", "jakubvrana"): (11, 8, 3, 2),   # the table said 23, 13, 5; the career totals of the same article leave 11, 8, 3
       (2025, "STL", "nickperbix"): None,            # his Nashville row stands in the St. Louis article too
       (2025, "STL", "ryanufko"): None,              # the same
       (2021, "PHI", "maxwillman"): (41, 4, 2, 16)}  # the table said 1 goal, 4 assists; his own article and the box scores say 4 and 2
WTM = {"ANA": "ANA", "ARI": "ARI", "BOS": "BOS", "BUF": "BUF", "CAR": "CAR", "CBJ": "CBS", "CGY": "CAL", "CHI": "CHI", "COL": "COL", "DAL": "DAL", "DET": "DET", "EDM": "EDM", "FLA": "FLO", "LAK": "LAK", "MIN": "MIN", "MTL": "MTL", "NJD": "NJD", "NSH": "NAS", "NYI": "NYI", "NYR": "NYR", "OTT": "OTT", "PHI": "PHI", "PIT": "PIT", "SEA": "SEA", "SJS": "SJS", "STL": "STL", "TBL": "TBL", "TOR": "TOR", "UTA": "UTA", "VAN": "VAN", "VGK": "VEG", "WPG": "WPG", "WSH": "WAS"}
norm = lambda s: re.sub(r"[^a-z]", "", unicodedata.normalize("NFKD", s.replace("ø", "o").replace("Ø", "O").replace("æ", "ae").replace("ł", "l").replace("đ", "d")).encode("ascii", "ignore").decode().lower())

# ---------- Hockey Databank ----------
def rd(f): return list(csv.DictReader(open(os.path.join(HDB, f), encoding="utf-8", errors="replace")))
I = lambda s: int(s) if s not in ("", None) else None
def cs(row): return ",".join("" if v is None else str(int(v)) if isinstance(v, float) else str(v) for v in row).rstrip(",")
def databank():
    mast = {m["playerID"]: m for m in rd("Master.csv")}; S, G, T, used = {}, {}, {}, {}
    for r in rd("Teams.csv"):
        if r["lgID"] == "NHL": T.setdefault(int(r["year"]), []).append([r["tmID"], r["name"], I(r["G"]), I(r["W"]), I(r["L"]), I(r["T"]), I(r["OTL"]), I(r["Pts"]), I(r["GF"]), I(r["GA"]), r["playoff"] or None])
    def merge(D, r, vals):
        k = (int(r["year"]), r["playerID"]); e = D.setdefault(k, [[], [None] * len(vals), []]); e[0].append((int(r["stint"]), r["tmID"])); e[2].append(r.get("pos") or "")
        for i, v in enumerate(vals):
            if v is not None: e[1][i] = (e[1][i] or 0) + v
    for r in rd("Scoring.csv"):
        if r["lgID"] == "NHL" and (I(r["GP"]) or 0) > 0: merge(S, r, [I(r[c]) for c in ("GP", "G", "A", "PIM", "+/-", "PPG", "SOG")])
    for r in rd("Goalies.csv"):
        if r["lgID"] == "NHL" and (I(r["GP"]) or 0) > 0: merge(G, r, [I(r[c]) for c in ("GP", "Min", "W", "L", "T/OL", "SHO", "GA", "SA")])
    ids = sorted({k[1] for k in list(S) + list(G)}); pos = {}
    goalie = {k[1] for k in G}; gg, sg = {}, {}
    for k, e in G.items(): gg[k[1]] = gg.get(k[1], 0) + (e[1][0] or 0)
    for k, e in S.items(): sg[k[1]] = sg.get(k[1], 0) + (e[1][0] or 0)
    P = []
    for i, p in enumerate(ids):
        used[p] = i; m = mast[p]; nm = (m["firstName"] + " " + m["lastName"]).strip(); po = "G" if p in goalie and ("G" in (m["pos"] or "G") or gg[p] >= sg.get(p, 0) > 3) else "D" if (m["pos"] or "").split("/")[0] == "D" else "F"
        P.append([nm, po, I(m["birthYear"]) or 0])
    lines = lambda D: {str(y): "\n".join(cs([used[p], "/".join(t for _, t in sorted(e[0]))] + e[1]) for (yy, p), e in sorted(D.items()) if yy == y) for y in sorted(T)}
    return dict(P=P, T={str(y): T[y] for y in sorted(T)}, S=lines(S), G=lines(G)), ids, S, G
NOTICE = "The information used herein was obtained free of charge from and is copyrighted by the Hockey Databank project.  For more information about the Hockey Databank project please visit http://sports.groups.yahoo.com/group/hockey-databank"
ALIAS = [("david", "dave"), ("mirco", "mirko"), ("jon", "jonathon"), ("micheal", "michael"), ("boo", "cristoval"), ("louie", "louis"), ("evgenii", "evgeny"), ("alex", "alexander", "aleksander", "alexandre", "aleksandr"), ("matt", "matthew", "matthieu"), ("mitch", "mitchell"), ("mike", "michael"), ("nick", "nicholas", "nicolas", "nikolai"), ("chris", "christopher"), ("josh", "joshua"), ("jake", "jacob"), ("tony", "anthony"), ("zach", "zachary", "zack"), ("dan", "daniel", "danny"), ("tom", "thomas", "tommy"), ("will", "william", "bill"), ("sam", "samuel"), ("ben", "benjamin"), ("cal", "calvin", "callan"), ("max", "maxime", "maxim", "maksim"), ("joe", "joseph"), ("jon", "jonathan", "john", "johnny"), ("steve", "steven", "stephen"), ("pat", "patrick"), ("jt", "jonathan"), ("evgeni", "evgeny", "yevgeni"), ("andrei", "andrej", "andrey"), ("nate", "nathan"), ("vinnie", "vincent"), ("gabe", "gabriel"), ("jimmy", "james"), ("tj", "timothy"), ("yegor", "egor"), ("dmitri", "dmitry"), ("artemi", "artem"), ("jeff", "jeffrey"), ("greg", "gregory"), ("rob", "robert", "bobby"), ("charlie", "charles"), ("ty", "tyler"), ("cam", "cameron"), ("olli", "oliver"), ("phil", "phillip", "philip"), ("vladislav", "vlad"), ("alexei", "alexey"), ("sergei", "sergey"), ("ej", "erik"), ("andy", "andrew"), ("brad", "bradley"), ("drew", "andrew"), ("frederik", "freddie", "fredrik"), ("jacob", "jakob"), ("lukas", "luke"), ("casey", "kasey")]

def main():
    if "--fetch" in sys.argv: fetch()
    os.makedirs(OUT, exist_ok=True); D, ids, S, G = databank(); names, last, teams = {}, {}, {}
    for D0 in (S, G):
        for (y, p), e in D0.items():
            if y >= last.get(p, 0): last[p] = y; teams[p] = {t for _, t in e[0]}
    for i, p in enumerate(ids): names.setdefault(norm(D["P"][i][0]), []).append(p)
    lastn = {}
    for i, p in enumerate(ids):
        if last[p] >= 2012: a = D["P"][i][0].split(" ", 1); lastn.setdefault(norm(a[1] if len(a) > 1 else a[0]), []).append((norm(a[0]), p))
    T, SK, GL, new, link2id, rep, revs = {}, {}, {}, {}, {}, [], []
    def pid(link, nm, y, tm, goalie):
        key = link.replace("_", " ").strip()
        if key in link2id: return link2id[key]
        ok = lambda p: last[p] >= 2012 and (D["P"][ids.index(p)][1] == "G") == goalie
        nm = SAME.get(norm(nm), nm)
        c = [p for p in names.get(norm(nm), []) if ok(p)] or ([p for p in names.get(norm(nm), []) if last[p] >= 2016] if not goalie else [])
        if not c:
            a = nm.split(" ", 1); f, l = norm(a[0]), norm(a[1] if len(a) > 1 else a[0])
            c = [p for q, p in lastn.get(l, []) if ok(p) and last[p] >= 2014 and (any(f in g and q in g for g in ALIAS) or f == q)]
        if len(c) > 1: c2 = [p for p in c if last[p] >= 2016]; c = c2 or c
        if len(c) > 1: rep.append(("several", nm, label(y), tm, c)); c = [p for p in c if tm in teams[p]] or c[:1]
        if c: r = ids.index(c[0])
        else:   # new players: one name = one man, whatever the link looks like, except the two Elias Petterssons
            nk = norm(nm); nk += "2" if nk == "eliaspettersson" and key != "Elias Pettersson" else ""
            if nk not in byname: byname[nk] = new.setdefault(key, len(new))
            r = len(ids) + byname[nk]
        link2id[key] = r; info.setdefault(r, (key, nm, goalie, y)); return r
    info = {}; byname = {}; bad = []; own = {}; pl = os.path.join(WP, "_players.json"); PL = json.load(open(pl)) if os.path.exists(pl) else {}; RAW = {}; want = set()
    for y in range(FIRST, LAST + 2):
        if not os.path.exists(os.path.join(WP, "%d.json" % y)): continue
        pg = json.load(open(os.path.join(WP, "%d.json" % y)))
        for k, v in pg.items():
            if not k.startswith("Template"): RAW[y, k.split(" ", 1)[1].rsplit(" ", 1)[0]] = (stats(v["t"]), v["t"])
    for y in range(FIRST, LAST + 1):
        pg = json.load(open(os.path.join(WP, "%d.json" % y))); st = {}; nms = {}
        for k, v in pg.items():
            if not k.startswith("Template"): continue
            for m in re.finditer(r"\|\s*(win|loss|OTloss|gf|ga|status)_(\w+)\s*=\s*([^|\n]*)", v["t"]): st.setdefault(m.group(2), {}).setdefault(m.group(1), m.group(3).strip())
            for m in re.finditer(r"\|\s*name_(\w+)\s*=\s*\[\[[^|\]]*\|([^\]]*)\]\]", v["t"]): nms.setdefault(m.group(1), m.group(2))
        rows, SS, GG = [], {}, {}
        for ab, s in sorted((a, s) for a, s in st.items() if "win" in s):
            n = lambda k: int(re.match(r"\d+", s[k]).group(0)); w, l, o, gf, ga = n("win"), n("loss"), n("OTloss"), n("gf"), n("ga"); nm = nms[ab]; tm = WTM[ab]
            rows.append([tm, nm, w + l + o, w, l, 0, o, 2 * w + o, gf, ga, "y" if s.get("status") and "e" not in s["status"] else None])
            art = pg.get("%s %s season" % (label(y), nm)) or next(v for k, v in pg.items() if norm(nm) in norm(k)); sk, gl = stats(art["t"]); revs.append(art["rev"])
            short = lambda: not -9 <= sum(x[3] or 0 for x in sk) - gf <= 1 or abs(sum(x[2] or 0 for x in sk if x[0] not in {q[0] for q in gl}) / (18 * (w + l + o)) - 1) > 0.012 or sum(x[4] or 0 for x in gl) != w
            if short():   # the season article has no table, or an unfinished one: read the players' own articles
                cand = {}
                for yy in (y - 1, y, y + 1):
                    (a1, b1), raw = RAW.get((yy, nm), (([], []), ""))
                    for x in a1: cand.setdefault(x[0].replace("_", " "), (x[1], False))
                    for x in b1: cand[x[0].replace("_", " ")] = (x[1], True)
                every = {x[0].replace("_", " "): (x[1], k) for (a1, b1), _ in RAW.values() for k, l1 in ((False, a1), (True, b1)) for x in l1}
                for lk, sh in re.findall(r"\[\[([^|\]#]+)(?:\|([^\]]*))?", art["t"] + RAW.get((y + 1, nm), (0, ""))[1]):   # every link that looks like a person
                    if lk in every: cand.setdefault(lk, every[lk])
                    elif re.match(r"[A-Z][\w.'’-]+ [\w.'’ -]+( \([^)]*\))?$", lk) and not re.search(r"season|NHL|Hockey|Arena|Cup|Draft|Trophy|League|Cent(er|re)\b|United|States|New |Los |San |St\.? |Award|Center|Garden|Place|Television|Network|Sports|University|College", lk): cand.setdefault(lk, (re.sub(r" \(.*", "", lk), PL.get(lk, "") and "goaltender" in PL[lk][:2500].lower()))
                yy = re.compile(r"%d[–-](%02d|%d)\b" % (y, (y + 1) % 100, y + 1))
                for lk, x in PL.items():   # anybody already read whose table names this team and season
                    if lk not in cand and x and nm in x and yy.search(x): cand[lk] = every.get(lk) or (re.sub(r" \(.*", "", lk), "goaltender" in x[:2500].lower())
                for lk in EXTRA.get((y, nm), "").split(", "): lk and cand.setdefault(lk, (re.sub(r" \(.*", "", lk), False))
                want |= {k for k in cand if not PL.get(k)}
                for k, (pn, goalie) in cand.items():
                    c = career(PL.get(k, ""), y, nm, goalie)
                    if not c or not c[0]: continue
                    if goalie: gl = [x for x in gl if x[0].replace("_", " ") != k and (norm(x[1]) != norm(pn) or x[2] != c[0])] + [(k, pn) + tuple(c)]
                    old = [x for x in sk if x[0].replace("_", " ") == k]
                    if not goalie: sk = [x for x in sk if x[0].replace("_", " ") != k and (norm(x[1]) != norm(pn) or x[2] != c[0])] + [(k, pn) + tuple(c) + ((old[0][6] if old and old[0][2] == c[0] else None),)]
                own[label(y) + " " + nm] = len(cand)
            seen = {}   # the same man under two titles (Matt / Mathew Dumba): same last name and the same numbers
            for x in list(sk):
                q = (norm(x[1].split(" ")[-1]),) + tuple(x[2:6])
                if x[2] and x[2] > 5 and q in seen: sk.remove(x)
                seen[q] = 1
            sk = [x if (y, tm, norm(x[1])) not in FIX else x[:2] + FIX[y, tm, norm(x[1])] + (None,) for x in sk if FIX.get((y, tm, norm(x[1])), 1)]
            tg = 0
            for (link, pn, gp, g, a, pim, pm) in sk:
                if not gp: continue
                if g is None or a is None: bad.append((label(y), nm, pn)); continue
                tg += g; e = SS.setdefault(("s", link, pn), [[], [0, 0, 0, 0, None]]); e[0].append(tm)
                for i, v in enumerate((gp, g, a, pim or 0)): e[1][i] += v
                if pm is not None: e[1][4] = (e[1][4] or 0) + pm
            gw = gm = 0
            for (link, pn, gp, mn, w1, l1, ot, so, ga1, sa) in gl:
                if not gp: continue
                if mn is None or ga1 is None: bad.append((label(y), nm, pn, "goalie")); continue
                gw += w1 or 0; gm += mn; e = GG.setdefault((link, pn), [[], [0] * 8]); e[0].append(tm)
                for i, v in enumerate((gp, mn, w1, l1, ot, so, ga1, sa)): e[1][i] += v or 0
            sg = sum(x[2] for x in sk if x[2] and x[0] not in {q[0] for q in gl})
            if not -14 <= tg - gf <= 1 or gw != w or abs(gm / (60.6 * (w + l + o)) - 1) > 0.03 or abs(sg / (18 * (w + l + o)) - 1) > 0.02: rep.append(("check", label(y), nm, "goals %d of %d" % (tg, gf), "goalie wins %d of %d" % (gw, w), "min %d" % gm, "skater games %d of %d" % (sg, 18 * (w + l + o))))
        T[str(y)] = rows
        gk = {k[0] for k in GG}
        def one(X, idx):   # a man whose link is spelled differently in two teams' tables: one row
            M = {}
            for (l, n), e in X:
                i = pid(l, n, y, e[0][0], idx)
                if not idx and i < len(ids) and D["P"][i][1] == "G": continue   # a goalie in the table of the skaters
                if i not in M: M[i] = [list(e[0]), list(e[1])]; continue
                if set(e[0]) & set(M[i][0]): rep.append(("twice in a team", n, label(y), e[0])); continue
                M[i][0] += e[0]; M[i][1] = [None if a is None and b is None else (a or 0) + (b or 0) for a, b in zip(M[i][1], e[1])]
            return "\n".join(cs([i, "/".join(e[0])] + e[1]) for i, e in sorted(M.items()))
        SK[str(y)] = one([((l, n), e) for (_, l, n), e in SS.items() if l not in gk], False)
        GL[str(y)] = one(GG.items(), True)
    pf = os.path.join(WP, "_pos.json"); pos = json.load(open(pf)) if os.path.exists(pf) else {}
    want |= {k for k in new if pos.get(k, ["", 0])[0] == "" and not PL.get(k)}
    if want and "--fetch" in sys.argv:
        print("reading", len(want), "player articles; run again afterwards", flush=True)
        for g, asked in pages(sorted(want), prop="revisions", rvprop="content", rvslots="main"):
            if g.get("revisions"): PL[asked] = g["revisions"][0]["slots"]["main"]["content"]
        for k in want: PL.setdefault(k, "")
        json.dump(PL, open(pl, "w"))
    print("filled from player articles:", own)
    need = [k for k in new if not pos.get(k, [""])[0]]
    if need and "--fetch" in sys.argv:
        cats = {}
        for g, asked in pages(need, prop="categories", cllimit="500"): cats.setdefault(asked, []).extend(c["title"] for c in g.get("categories", []))
        for k, c in cats.items():
            j = " ".join(c).lower(); b = re.search(r"category:(\d{4}) births", j); pos[k] = ["G" if "goaltenders" in j else "D" if "defencemen" in j or "defensemen" in j else "F" if re.search(r"cent(re|er)s|wingers|forwards", j) else "", int(b.group(1)) if b else 0]
        json.dump(pos, open(pf, "w"))
    NP = [None] * len(new)
    for k, i in new.items(): q = info[len(ids) + i]; p = pos.get(k) or ["", 0]; p = p if p[0] and p[1] else infobox(PL.get(k, ""), p); NP[i] = [q[1], "G" if q[2] else p[0], p[1]]
    json.dump(dict(source="Hockey Databank v13.0", notice=NOTICE, **D), open(os.path.join(OUT, "databank.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(dict(source="English Wikipedia, NHL team season articles and standings templates", licence="CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/", changes="Tables were extracted, combined and reformatted. This adapted data is available under the same licence.", first=FIRST, base=len(ids), P=NP, T=T, S=SK, G=GL), open(os.path.join(OUT, "wikipedia.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    for r in rep: print(r)
    print("unread rows:", bad); print("players", len(ids), "+", len(new), "no position:", [n[0] for n in NP if not n[1]][:40], len([1 for n in NP if not n[1]]))
    dup = {}   # same last name and year of birth: perhaps one man under two first names (then into SAME)
    for i, q in enumerate(NP): dup.setdefault((norm(q[0].split(" ")[-1]), q[2]), []).append(q[0])
    for i, p in enumerate(ids):
        q = D["P"][i]
        if last[p] >= 2014: dup.setdefault((norm(q[0].split(" ")[-1]), q[2] if len(q) > 2 else 0), []).append("(old) " + q[0])
    print("perhaps the same man:", [v for v in dup.values() if len(v) > 1 and any("(old)" not in x for x in v)])
    early = sorted((info[len(ids) + i][1], info[len(ids) + i][3]) for k, i in new.items()); print("new in the first season:", [n for n, y in early if y == FIRST])
    for f in ("databank.json", "wikipedia.json"): print(f, os.path.getsize(os.path.join(OUT, f)))
main()
