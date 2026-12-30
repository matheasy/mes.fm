#!/usr/bin/env python3
"""First and second assists for mes.fm/nhl-stats -> mes.fm/nhl-stats/data/assists.json (never edit that file by hand).

Source: fastRhockey-nhl-data by SportsDataverse (CC BY 4.0), the table "scoring": one row a goal, with its assists in order.
  1. python3 -m venv v && v/bin/pip install pyarrow            (in a scratch folder: only this script needs it)
  2. python3 build_assists.py <folder> --fetch LAST            (downloads scoring_2010 ... scoring_LAST+1.parquet, 9 MB; any python)
  3. v/bin/python -I build_assists.py <folder> [--apply]       (without --apply: only the report)
Run it after every new databank.json / wikipedia.json. A player's split is kept when first + second assists give exactly the assists
of our other sources, or are off by at most 2 or 7% (the page marks those with a star); anything else is left out and shows as missing. 2009-10 is the
only season with many stars: the source itself lacks 43 goals there and names other passers for some more (its play-by-play table has the same gaps). Players: number in the Databank, or name-birthyear for newer ones."""
import collections, json, os, re, sys, unicodedata, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "..", "mes.fm", "nhl-stats", "data")
URL = "https://raw.githubusercontent.com/sportsdataverse/fastRhockey-nhl-data/main/nhl/scoring/parquet/scoring_%d.parquet"
FIRST = 2009
# first names that the sources write differently (checked by birth year, team and totals through the exact-total rule)
NICK = [set(x.split()) for x in ("alexander alex alexandre aleksander alexei alexey aleksandr sasha", "michael mike mikhail michal", "christopher chris kris", "nicholas nick nicolas nicklas niklas nikolai nikolay", "matthew matt mathew",
        "vaclav vinny", "cristoval boo", "jean jc", "jp j", "benoit bo", "tobias toby", "daniel dan danny daniil danil", "joseph joe joey", "joshua josh", "zachary zach zack zac", "jonathan jon john johnny jonny", "samuel sam sammy", "thomas tom tommy tomas", "william will bill billy", "maxim max maxime maksim",
        "patrick pat", "evgeny evgeni yevgeni evgenii yevgeny", "dmitry dmitri dmitriy dimitri", "jacob jake jakob", "anthony tony", "robert rob bob bobby robbie", "james jim jimmy jamie", "vincent vinny vinnie vincent",
        "timothy tim timmy", "steven steve stephen", "phillip philip phil filip", "benjamin ben", "cameron cam", "andrew andy drew andrei andrey", "gregory greg", "edward ed eddie", "ronald ron ronnie", "peter petr", "yegor egor", "vyacheslav slava",
        "jeffrey jeff geoff", "bradley brad", "calvin cal", "freddy frederick freddie frederik fredrik", "gabriel gabe", "kenneth kenny ken", "mitchell mitch", "oliver ollie", "pierre pa", "raymond ray", "sergei sergey", "tj timothy", "vasily vasili", "zenon zenith")]


def norm(s):
    s = unicodedata.normalize("NFD", s)
    return re.sub(r"[^a-z0-9 ]", "", "".join(c for c in s if not unicodedata.combining(c)).lower())


def tidy(s):
    return norm(s.replace("-", " ").replace("ø", "o").replace("ß", "ss").replace("æ", "ae")).replace("mueller", "muller").replace("vande velde", "vandevelde")


def first_ok(a, b):
    return a == b or a[:3] == b[:3] or any(a in n and b in n for n in NICK)


def esc(s):
    return re.sub(r"\\+u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s)


def fetch(folder, last):
    os.makedirs(folder, exist_ok=True)
    for y in range(FIRST + 1, last + 2):
        f = os.path.join(folder, "%d.parquet" % y)
        if os.path.exists(f) and y <= last:
            continue
        with urllib.request.urlopen(urllib.request.Request(URL % y, headers={"User-Agent": "Python-urllib"}), timeout=60) as r, open(f, "wb") as o:
            o.write(r.read())
        print("got", y)


def season(path):
    """{source player id: [name, first, second, {teams}, goals]} of the regular season, shootouts left out"""
    import pyarrow.parquet as pq
    t = pq.read_table(path, columns=["game_id", "period_type", "assists", "teamAbbrev.default", "playerId", "firstName.default", "lastName.default"]).to_pylist()
    out, games, bad = {}, set(), 0
    row = lambda i, n: out.setdefault(i, [n, 0, 0, set(), 0])
    for g in t:
        if str(g["game_id"])[4:6] != "02" or g["period_type"] == "SO":
            continue
        games.add(g["game_id"])
        p = row(g["playerId"], "%s %s" % (g["firstName.default"], g["lastName.default"])); p[4] += 1; p[3].add(g["teamAbbrev.default"])
        s = str(g["assists"] or "").replace("\\n", "\n").replace("\\t", "\t").replace('\\"', '"')
        m = re.search(r"shape: \((\d+),\)", s)
        k = int(m.group(1)) if m else 0
        a = re.findall(r'\{(\d{7}),\{"((?:[^"\\]|\\.)*)"[^{}]*\},\{"((?:[^"\\]|\\.)*)"', s)
        if len(a) != k or k > 2:
            bad += 1
            continue
        for n, (i, f, l) in enumerate(a):
            q = row(int(i), esc(f) + " " + esc(l)); q[1 + n] += 1; q[3].add(g["teamAbbrev.default"])
    return out, len(games), bad


def main():
    folder = sys.argv[1]
    if "--fetch" in sys.argv:
        return fetch(folder, int(sys.argv[sys.argv.index("--fetch") + 1]))
    A = json.load(open(os.path.join(DATA, "databank.json"))); B = json.load(open(os.path.join(DATA, "wikipedia.json")))
    base = B["base"]; P = {i: p for i, p in enumerate(A["P"]) if p}; P.update({base + i: p for i, p in enumerate(B["P"]) if p})
    S = dict(A["S"]); S.update(B["S"])
    out, tot = {}, [0, 0, 0]
    for y in range(FIRST, max(map(int, S)) + 1):
        f = os.path.join(folder, "%d.parquet" % (y + 1))
        if not os.path.exists(f) or str(y) not in S:
            print(y, "no file"); continue
        src, games, bad = season(f)
        rows = [(int(c[0]), c[1], int(c[3] or 0), int(c[4] or 0)) for c in (l.split(",") for l in S[str(y)].split("\n"))]
        by = collections.defaultdict(list)
        for i, v in src.items():
            by[tidy(v[0])].append((i, v)); by["~" + tidy(v[0]).split(" ")[-1]].append((i, v))
        got, used, miss = [], set(), []
        near = [0]
        def take(r, l, far=0):
            l = [x for x in l if x[0] not in used]
            if far:
                l = [x for x in l if 0 < abs(x[1][1] + x[1][2] - r[3]) <= max(2, 0.07 * r[3]) and abs(x[1][4] - r[2]) <= 2]
            else:
                l = [x for x in l if x[1][1] + x[1][2] == r[3] and x[1][4] == r[2]] or [x for x in l if x[1][1] + x[1][2] == r[3]]
            if len(l) != 1:
                return False
            near[0] += l[0][1][1] + l[0][1][2] != r[3]
            used.add(l[0][0]); got.append((r[0], l[0][1][1], l[0][1][2])); return True
        left = [r for r in rows if r[3] and not take(r, by[tidy(P[r[0]][0])])]
        like = lambda r: (lambda w: [x for x in by["~" + w[-1]] if first_ok(w[0], tidy(x[1][0]).split(" ")[0])])(tidy(P[r[0]][0]).split(" "))
        left = [r for r in left if not take(r, like(r))]
        for r in left:
            w = tidy(P[r[0]][0]).split(" ")
            if not take(r, by[tidy(P[r[0]][0])], 1) and not take(r, like(r), 1):
                miss.append((P[r[0]][0], r[3], [(x[1][0], x[1][1] + x[1][2]) for x in by[tidy(P[r[0]][0])] or by["~" + w[-1]]][:2]))
        n = sum(1 for r in rows if r[3]); a = sum(r[3] for r in rows); k = sum(g[1] + g[2] for g in got)
        tot[0] += n; tot[1] += len(got); tot[2] += bad
        print("%d-%02d: %d games, %d of %d players, %.1f%% of the assists, first share %.3f, off by a little %d, unreadable goals %d" % (y, (y + 1) % 100, games, len(got), n, 100 * k / a, sum(g[1] for g in got) / k, near[0], bad))
        if "-v" in sys.argv:
            for m in miss: print("   missing", m)
        key = lambda i: str(i) if i < base else norm(P[i][0]).replace(" ", "-") + "-" + str(P[i][2] or 0)
        out[str(y)] = "\n".join("%s,%d,%d" % (key(i), a1, a2) for i, a1, a2 in sorted(got))
    print("players with a split: %d of %d; unreadable goals %d" % (tot[1], tot[0], tot[2]))
    if "--apply" in sys.argv:
        d = dict(source="fastRhockey-nhl-data by SportsDataverse, https://github.com/sportsdataverse/fastRhockey-nhl-data", licence="CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
                 changes="First and second assists of each player in each regular season were counted from the list of goals and matched by name to our other sources. Players whose totals differ were left out.", first=FIRST, A=out)
        p = os.path.join(DATA, "assists.json"); json.dump(d, open(p, "w"), ensure_ascii=False, separators=(",", ":")); print("wrote", p, os.path.getsize(p))


main()
