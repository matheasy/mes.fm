#!/usr/bin/env python3
"""Build the data files of MES Bible (mes.fm/bible) from public-domain Bible texts + openbible.info cross references.

Sources (downloaded once into ~/.cache/mes-bible, `--download` fetches them again):
  KJV, WEB, ASV, YLT, Darby  = eBible.org "vpl" (verse per line) files, all public domain
                               (https://ebible.org/Scriptures/<id>_vpl.zip; "World English Bible" is an eBible.org trademark)
  BSB                        = Berean Standard Bible, public domain since 2023 (https://bereanbible.com/bsb.txt)
  cross references           = openbible.info, CC BY (https://a.openbible.info/data/cross-references.zip): credit it on the page

Writes (dry run by default, --apply writes):
  mes.fm/bible/data/index.json      versions + books (names, short names, chapters, verse counts of each chapter)
  mes.fm/bible/data/<ver>.json      [book][chapter][verse] = text (66 books, Protestant canon; a verse a version lacks = "")
  mes.fm/bible/data/x/<n>.json      cross references of book n: [chapter][verse] = "b.c.v;b.c.v-v2;b.c.v-c2.v2" (0-based book,
                                    most-voted first, at most XMAX per verse, votes >= XMIN)
KJV's [brackets] (words the translators added, printed in italics) are kept: the page shows them in italics.
"""
import json, os, re, sys, zipfile, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "mes.fm", "bible", "data")
CACHE = os.path.expanduser("~/.cache/mes-bible")
XMAX, XMIN = 15, 2

# id, name, eBible code, openbible code, short name, extra aliases
BOOKS = [
    ("gen", "Genesis", "GEN", "Gen", "Gen", "ge gn"), ("exo", "Exodus", "EXO", "Exod", "Exod", "ex exod"),
    ("lev", "Leviticus", "LEV", "Lev", "Lev", "le lv"), ("num", "Numbers", "NUM", "Num", "Num", "nu nm nb"),
    ("deu", "Deuteronomy", "DEU", "Deut", "Deut", "dt deut de"), ("jos", "Joshua", "JOS", "Josh", "Josh", "jsh jos"),
    ("jdg", "Judges", "JDG", "Judg", "Judg", "jdg jg judg"), ("rut", "Ruth", "RUT", "Ruth", "Ruth", "ru rth"),
    ("1sa", "1 Samuel", "1SA", "1Sam", "1 Sam", "1sa 1sm 1 sm"), ("2sa", "2 Samuel", "2SA", "2Sam", "2 Sam", "2sa 2sm 2 sm"),
    ("1ki", "1 Kings", "1KI", "1Kgs", "1 Kgs", "1ki 1kgs 1 kgs"), ("2ki", "2 Kings", "2KI", "2Kgs", "2 Kgs", "2ki 2kgs 2 kgs"),
    ("1ch", "1 Chronicles", "1CH", "1Chr", "1 Chr", "1ch 1chr 1 chron"), ("2ch", "2 Chronicles", "2CH", "2Chr", "2 Chr", "2ch 2chr 2 chron"),
    ("ezr", "Ezra", "EZR", "Ezra", "Ezra", "ezr"), ("neh", "Nehemiah", "NEH", "Neh", "Neh", "ne"),
    ("est", "Esther", "EST", "Esth", "Esth", "es esth"), ("job", "Job", "JOB", "Job", "Job", "jb"),
    ("psa", "Psalms", "PSA", "Ps", "Ps", "ps psa psalm pss pslm"), ("pro", "Proverbs", "PRO", "Prov", "Prov", "pr prv prov"),
    ("ecc", "Ecclesiastes", "ECC", "Eccl", "Eccl", "ec ecc eccl qoh"), ("sng", "Song of Solomon", "SOL", "Song", "Song", "song sos song of songs canticles ss"),
    ("isa", "Isaiah", "ISA", "Isa", "Isa", "is"), ("jer", "Jeremiah", "JER", "Jer", "Jer", "je jr"),
    ("lam", "Lamentations", "LAM", "Lam", "Lam", "la"), ("ezk", "Ezekiel", "EZE", "Ezek", "Ezek", "eze ezk"),
    ("dan", "Daniel", "DAN", "Dan", "Dan", "da dn"), ("hos", "Hosea", "HOS", "Hos", "Hos", "ho"),
    ("jol", "Joel", "JOE", "Joel", "Joel", "jl"), ("amo", "Amos", "AMO", "Amos", "Amos", "am"),
    ("oba", "Obadiah", "OBA", "Obad", "Obad", "ob"), ("jon", "Jonah", "JON", "Jonah", "Jonah", "jnh"),
    ("mic", "Micah", "MIC", "Mic", "Mic", "mi"), ("nah", "Nahum", "NAH", "Nah", "Nah", "na"),
    ("hab", "Habakkuk", "HAB", "Hab", "Hab", "hb"), ("zep", "Zephaniah", "ZEP", "Zeph", "Zeph", "zp zph"),
    ("hag", "Haggai", "HAG", "Hag", "Hag", "hg"), ("zec", "Zechariah", "ZEC", "Zech", "Zech", "zc zch"),
    ("mal", "Malachi", "MAL", "Mal", "Mal", "ml"),
    ("mat", "Matthew", "MAT", "Matt", "Matt", "mt mat"), ("mrk", "Mark", "MAR", "Mark", "Mark", "mk mr mrk"),
    ("luk", "Luke", "LUK", "Luke", "Luke", "lk lu"), ("jhn", "John", "JOH", "John", "John", "jn jhn joh"),
    ("act", "Acts", "ACT", "Acts", "Acts", "ac"), ("rom", "Romans", "ROM", "Rom", "Rom", "ro rm"),
    ("1co", "1 Corinthians", "1CO", "1Cor", "1 Cor", "1co 1cor"), ("2co", "2 Corinthians", "2CO", "2Cor", "2 Cor", "2co 2cor"),
    ("gal", "Galatians", "GAL", "Gal", "Gal", "ga"), ("eph", "Ephesians", "EPH", "Eph", "Eph", "ep"),
    ("php", "Philippians", "PHI", "Phil", "Phil", "php pp"), ("col", "Colossians", "COL", "Col", "Col", "cl"),
    ("1th", "1 Thessalonians", "1TH", "1Thess", "1 Thess", "1th 1thes 1 thes"), ("2th", "2 Thessalonians", "2TH", "2Thess", "2 Thess", "2th 2thes 2 thes"),
    ("1ti", "1 Timothy", "1TI", "1Tim", "1 Tim", "1ti 1tm"), ("2ti", "2 Timothy", "2TI", "2Tim", "2 Tim", "2ti 2tm"),
    ("tit", "Titus", "TIT", "Titus", "Titus", "ti"), ("phm", "Philemon", "PHM", "Phlm", "Phlm", "phm philem pm"),
    ("heb", "Hebrews", "HEB", "Heb", "Heb", "he"), ("jas", "James", "JAM", "Jas", "Jas", "jm ja jam"),
    ("1pe", "1 Peter", "1PE", "1Pet", "1 Pet", "1pe 1pt 1p"), ("2pe", "2 Peter", "2PE", "2Pet", "2 Pet", "2pe 2pt 2p"),
    ("1jn", "1 John", "1JO", "1John", "1 John", "1jn 1jo 1j"), ("2jn", "2 John", "2JO", "2John", "2 John", "2jn 2jo 2j"),
    ("3jn", "3 John", "3JO", "3John", "3 John", "3jn 3jo 3j"), ("jud", "Jude", "JUD", "Jude", "Jude", "jd jud"),
    ("rev", "Revelation", "REV", "Rev", "Rev", "re rv revelations apocalypse"),
]
VERSIONS = [
    # id, short, name, source, note
    ("kjv", "KJV", "King James Version", "eng-kjv", "1611 / 1769. Public domain (outside the UK). Words in italics were added by the translators."),
    ("bsb", "BSB", "Berean Standard Bible", "bsb", "2023. Modern, accurate and easy to read. Public domain."),
    ("web", "WEB", "World English Bible", "eng-web", "Modern English update of the ASV. Public domain."),
    ("asv", "ASV", "American Standard Version", "eng-asv", "1901. Public domain."),
    ("ylt", "YLT", "Young's Literal Translation", "engylt", "1898. Very literal, word for word. Public domain."),
    ("dby", "Darby", "Darby Translation", "engDBY", "1890. Public domain."),
]
URLS = {"eng-kjv": "https://ebible.org/Scriptures/eng-kjv_vpl.zip", "eng-web": "https://ebible.org/Scriptures/eng-web_vpl.zip",
        "eng-asv": "https://ebible.org/Scriptures/eng-asv_vpl.zip", "engylt": "https://ebible.org/Scriptures/engylt_vpl.zip",
        "engDBY": "https://ebible.org/Scriptures/engDBY_vpl.zip", "bsb": "https://bereanbible.com/bsb.txt",
        "xref": "https://a.openbible.info/data/cross-references.zip"}


def download():
    os.makedirs(CACHE, exist_ok=True)
    for k, u in URLS.items():
        dst = os.path.join(CACHE, k + (".txt" if k == "bsb" else ".zip"))
        print("get", u)
        req = urllib.request.Request(u, headers={"User-Agent": "mes.fm-bible-builder/1.0"})
        with urllib.request.urlopen(req) as r, open(dst, "wb") as f:
            f.write(r.read())
        if dst.endswith(".zip"):
            with zipfile.ZipFile(dst) as z:
                z.extractall(os.path.join(CACHE, k))


def clean(t):
    t = t.replace("¶", "").replace("﻿", "")
    t = re.sub(r"\s+", " ", t).strip()
    return t


def empty():
    return [[] for _ in BOOKS]


def put(bible, bi, c, v, text):
    chs = bible[bi]
    while len(chs) < c:
        chs.append([])
    vs = chs[c - 1]
    while len(vs) < v:
        vs.append("")
    vs[v - 1] = text


def read_vpl(src):
    code = {b[2]: i for i, b in enumerate(BOOKS)}
    path = os.path.join(CACHE, src, src + "_vpl.txt")
    bible = empty()
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            m = re.match(r"^(\w{3}) (\d+):(\d+) (.*)$", line.rstrip("\n"))
            if not m or m.group(1) not in code:
                continue
            put(bible, code[m.group(1)], int(m.group(2)), int(m.group(3)), clean(m.group(4)))
    return bible


def read_bsb():
    names = {b[1]: i for i, b in enumerate(BOOKS)}
    names["Psalm"] = names["Psalms"]
    bible = empty()
    with open(os.path.join(CACHE, "bsb.txt"), encoding="utf-8-sig") as f:
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) < 2:
                continue
            m = re.match(r"^(.+) (\d+):(\d+)$", p[0])
            if not m or m.group(1) not in names:
                continue
            put(bible, names[m.group(1)], int(m.group(2)), int(m.group(3)), clean(p[1]))
    return bible


def read_xref(kjv):
    ob = {b[3]: i for i, b in enumerate(BOOKS)}
    per = {}  # (b, c, v) -> [(votes, str)]

    def ref(s):
        m = re.match(r"^(\w+)\.(\d+)\.(\d+)$", s)
        return (ob[m.group(1)], int(m.group(2)), int(m.group(3))) if m and m.group(1) in ob else None

    with open(os.path.join(CACHE, "xref", "cross_references.txt"), encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) < 3:
                continue
            votes = int(p[2]) if p[2].lstrip("-").isdigit() else 0
            if votes < XMIN:
                continue
            a = ref(p[0])
            tgt = p[1].split("-")
            t1 = ref(tgt[0])
            t2 = ref(tgt[1]) if len(tgt) > 1 else None
            if not a or not t1:
                continue
            s = "%d.%d.%d" % t1
            if t2 and t2[0] == t1[0]:
                if t2[1] == t1[1] and t2[2] > t1[2]:
                    s += "-%d" % t2[2]
                elif t2[1] > t1[1]:
                    s += "-%d.%d" % (t2[1], t2[2])
            per.setdefault(a, []).append((votes, s))
    out = []
    for bi in range(len(BOOKS)):
        chs = []
        for ci, vs in enumerate(kjv[bi]):
            row = []
            for vi in range(len(vs)):
                lst = sorted(per.get((bi, ci + 1, vi + 1), []), key=lambda x: -x[0])[:XMAX]
                row.append(";".join(s for _, s in lst))
            while row and not row[-1]:
                row.pop()
            chs.append(row)
        out.append(chs)
    return out


def main():
    apply = "--apply" in sys.argv
    if "--download" in sys.argv:
        download()
    data = {}
    for vid, short, name, src, note in VERSIONS:
        data[vid] = read_bsb() if src == "bsb" else read_vpl(src)
        n = sum(len(c) for b in data[vid] for c in b)
        missing = [BOOKS[i][1] for i, b in enumerate(data[vid]) if not b]
        print("%-4s %6d verses%s" % (vid, n, ("  MISSING " + ", ".join(missing)) if missing else ""))
        if missing:
            sys.exit("a version lacks books")
    kjv = data["kjv"]
    books = []
    for i, b in enumerate(BOOKS):
        # verse counts: the most verses any version has in that chapter
        chs = max(len(data[v][i]) for v in data)
        counts = []
        for c in range(chs):
            counts.append(max(len(data[v][i][c]) if c < len(data[v][i]) else 0 for v in data))
        books.append({"id": b[0], "n": b[1], "s": b[4], "a": b[5].split(), "nt": i >= 39, "v": counts})
    index = {"v": 1, "versions": [{"id": v[0], "s": v[1], "n": v[2], "note": v[4]} for v in VERSIONS], "books": books,
             "xref": "Cross references: openbible.info (CC BY)"}
    xr = read_xref(kjv)
    nx = sum(len([x for x in v if x]) for b in xr for v in b)
    print("cross references: %d verses have some" % nx)
    files = {"index.json": index}
    for vid in data:
        files[vid + ".json"] = data[vid]
    for i, x in enumerate(xr):
        files["x/%d.json" % i] = x
    total = 0
    for name, obj in files.items():
        s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        total += len(s.encode())
        if apply:
            p = os.path.join(OUT, name)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(s)
    print("%d files, %.1f MB%s" % (len(files), total / 1e6, "" if apply else "  (dry run: --apply writes)"))


if __name__ == "__main__":
    main()
