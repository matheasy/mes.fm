#!/usr/bin/env python3
"""Builds the mes.fm mirrors of the MES math tutorial articles listed on mes.fm/sequences-series, /vectors, /vector-functions
and /spherical-harmonics (38 Hive articles), plus one page per section video listed at the bottom of each article
("Sections Playlist and Thumbnails"), like mes.fm/vector-functions-problems-plus and its problems-plus-N pages.

Main article page = the BUILT mes.fm/vector-functions-problems-plus/index.html shell (Jump-to sidebar + search, folds,
Collapse All, Standard | Wide | Theatre, rail, comments, ads), the same way build_em304_article.py builds
/space-shuttle-columbia: Full Video chapter (3Speak with runtime manifest + YouTube fallback, or the YouTube embed for
the 2019 posts that have no 3Speak copy), the article's notes as folds, and a Grid / List "Playlist" chapter of its
section-video pages (the Hive sections block itself is left out of the page, the Playlist replaces it).

Section page = cubic-formula/child-template.html shell (like the cubic formula step pages): the clip (YouTube, or
3Speak + YouTube fallback where the section has its own 3Speak upload), its thumbnail, Watch on links and the matching
part of the main article's notes. Which notes belong to which clip is worked out by an in-order alignment of the clip
titles with the article's headings (`align()`; numbers like "Example 5" / "Problems Plus 12" ~ "Problem 12" count
double); NOTES_OVERRIDE pins a clip to headings by hand, and a clip that matches nothing gets no notes box (it links the
main page instead). `-v` prints every clip's notes headings so the matching can be checked.

Sources (committed, so the build is offline): math_mirrors_src/articles.json (main slug, hub, Hive permlink, section-page
slugs in playlist order) and math_mirrors_src/posts/<permlink>.md / .json (the Hive post, cached). `--fetch` re-reads the
posts from Hive. The slugs were signed off by the owner on 2026-12-04 (math_mirrors_src/urls.md); never rename a live page.

    python3 build_math_article_mirrors.py            # dry run
    python3 build_math_article_mirrors.py -v         # + notes matching report
    python3 build_math_article_mirrors.py --apply    # write the pages
    python3 build_math_article_mirrors.py --only=dot-product --apply

After a run: add_sidebar_math.py --apply and add_bottom_ad.py --apply (section pages), build_sitemap.py,
build_search_index.py, build_aside_recs.py --apply. Markdown -> HTML uses the Problems Plus folder's `marked` (needs node).
"""
import html, json, os, re, subprocess, sys, urllib.request
from datetime import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
MES = os.path.join(ROOT, "mes.fm")
SRC = os.path.join(ROOT, "math_mirrors_src")
TEMPLATE = os.path.join(MES, "vector-functions-problems-plus", "index.html")
CHILD_TEMPLATE = os.path.join(MES, "cubic-formula", "child-template.html")
MARKED = os.path.join(MES, "vector-functions-problems-plus", "node_modules", "marked", "lib", "marked.esm.js")
esc = lambda t: html.escape(t, quote=True)

HUBS = {
    "sequences-series": ("Infinite Sequences and Series", "https://www.youtube.com/playlist?list=PLai3U8-WIK0EXHAJ3vRg0T_kKEyPah1Lz"),
    "vectors": ("Vectors and the Geometry of Space", "https://www.youtube.com/playlist?list=PLai3U8-WIK0FjJpwnxwdrOR7L8Ul8VZoZ"),
    "vector-functions": ("Vector Functions", ""),
    "spherical-harmonics": ("Spherical Harmonics", ""),
}

# Hand fixes of the automatic notes matching: section slug -> list of exact heading texts of the main article
# (each heading's notes run to the next heading of the same or a higher level). [] = no notes box.
NOTES_OVERRIDE = {
    # infinite-sequences
    "infinite-sequences-introduction": ["Introduction to Sequences and Series"],
    "infinite-sequences-definition-notation": ["!Sequences", "!Notation", "!Example 1", "!Example 2", "!Example 3:"],
    "infinite-sequences-limit-sequence": ["Limit of a Sequence", "Definition 1"],
    "infinite-sequences-precise-limit-definition": ["A more precise version", "Theorem 1", "Infinite Limits of Sequences", "Definition 3"],
    "infinite-sequences-squeeze-theorem": ["The Squeeze Theorem can also", "Theorem 2"],
    "infinite-sequences-limit-examples": ["Example 4", "Example 5", "Example 6", "Example 7"],
    "infinite-sequences-sequence-in-function": ["Theorem 3", "Example 8", "Example 9"],
    "infinite-sequences-monotonic-sequences": ["Monotonic Sequences", "Example 11", "Example 12"],
    "infinite-sequences-induction-recursive-limit": ["Example 13"],
    "infinite-sequences-monotonic-sequence-theorem": ["Now Let's Now Go Over", "Monotonic Sequence Theorem"],
    "infinite-sequences-fibonacci-rabbits": ["Exercise 4:"],
    "infinite-sequences-fibonacci-history": ["Finally, Let's Go", "Now Let's Quickly go", "Some Golden"],
    # infinite-series
    "infinite-series-geometric-series-sum": ["!Example 1: Geometric Series", "Summary of Example 1"],
    "infinite-series-geometric-series-examples": ["Example 2", "Example 3"],
    "infinite-series-repeating-decimal-fraction": ["Example 4"],
    "infinite-series-sum-of-x-to-the-n": ["Example 5"],
    "infinite-series-telescoping-sum": ["Example 6: Telescoping Sum"],
    "infinite-series-harmonic-series": ["Example 7"],
    # taylor-polynomials, blackbody, problems plus
    "taylor-polynomials-cube-root": ["Example 1"],
    "taylor-polynomials-sin-x-error": ["Example 2", "What If We Use", "What About Graphical"],
    "taylor-polynomials-relativity-kinetic-energy": ["Applications to Ph", "Example 3"],
    "taylor-polynomials-optical-refraction": ["Optical Physics"],
    "blackbody-plancks-law-uv-catastrophe": [],
    "blackbody-plancks-law-history": ["!Quick Review of Planck's Law"],
    "problems-plus-0-taylor-recap": ["Example"],
    # vectors
    "3d-coordinates-introduction": ["Three-Dimensional Coordinate Systems", "Example 1"],
    "3d-coordinates-vertical-horizontal-planes": ["Equations of Vertical or Horizontal Planes"],
    "3d-coordinates-circle-cylinder": ["Example 2"],
    "3d-coordinates-y-equals-x-plane": ["Example 3"],
    "3d-coordinates-distance-formula": ["Distance Formula in 2D", "Example 4"],
    "3d-coordinates-equation-sphere": ["Example 5"],
    "3d-coordinates-sphere-examples": ["Example 6", "Example 7"],
    "vector-basics-unit-vectors": ["Unit Vectors", "Example 6"],
    "vector-basics-forces": ["Applications"],
    "rotation-matrices-complex-numbers": ["!Complex Numbers"],
    "rotation-matrices-matrix-equals-complex-number": ["Relating the Complex Plane"],
    "rotation-matrices-complex-rotations": [],
    "dot-product-work": ["Vectors in Physics"],
    "cross-product-definition-derivation": ["The Cross Product"],
    "cross-product-right-hand-rule": ["Cross Product Orthogonality Proof", "Right-Hand Rule"],
    "cross-product-length-proof": ["Cross Product Length"],
    "cross-product-parallel-vectors": ["Corollary"],
    "cross-product-parallelogram-area": ["Geometric Characterization of Theorem 2"],
    "cross-product-properties": ["Properties of the Cross Product"],
    "cross-product-triple-products": ["Triple Products"],
    "cross-product-torque": ["Torque"],
    "tetrahedron-volume": ["Question 2"],
    "tetrahedron-equation-of-a-plane": ["The Equation of a Plane"],
    "lines-planes-vector-equation-of-a-line": ["Parametric Equations of a Line", "Example 1"],
    "lines-planes-parametric-equations": ["Parametric Equations of a Line", "Example 1"],
    "lines-planes-symmetric-equations": ["Direction Numbers", "Symmetric Equations of a Line", "Example 2"],
    "lines-planes-line-segment": ["Equation of a Line Segment", "Example 3"],
    "lines-planes-skew-lines": [],
    "lines-planes-equations-of-a-plane": ["Scalar Equation of a Plane", "Example 4"],
    "lines-planes-linear-equation": ["Linear Equation of a Plane", "Example 5", "Example 6"],
    "lines-planes-parallel-planes": ["Parallel Planes", "Example 7", "Note 1:"],
    "lines-planes-intersecting-planes": ["Note 2:"],
    "lines-planes-point-to-plane": ["Example 8: Distance from a Point to a Plane"],
    "lines-planes-parallel-planes-distance": ["Example 9"],
    "lines-planes-skew-lines-distance": ["Example 10"],
    "3d-perspective-projection-formula": ["Projecting 3D on to 2D"],
    "vectors-review-vector-basics": ["Question 1", "Question 2", "Question 3"],
    "vectors-review-position-vector": ["Question 4"],
    "vectors-review-dot-product": ["Question 5", "Question 6"],
    "vectors-review-projections": ["Question 7"],
    "vectors-review-cross-product": ["Question 8", "Question 9"],
    "vectors-review-area-volume": ["Question 10"],
    "vectors-review-normal-vector": ["Question 11"],
    "vectors-review-angle-between-planes": ["Question 12"],
    "vectors-review-equations-of-a-line": ["Question 13"],
    "vectors-review-equations-of-a-plane": ["Question 14"],
    "vectors-review-parallel-perpendicular": ["Question 15"],
    "vectors-review-collinear-points": ["!Question 16", "Solution to (a): 3 Points"],
    "vectors-review-coplanar-points": ["Solution to B: 4 Points"],
    "vectors-review-point-to-line": ["!Question 17", "Solution to (a): Distance from a Point to a Line"],
    "vectors-review-point-to-plane": ["Solution to (b): Distance from a Point to a Plane"],
    "vectors-review-distance-between-lines": ["Solution to (c): Distance between Two Lines"],
    "vectors-review-traces": ["Question 18"],
    "vectors-review-quadric-surfaces": ["Question 19"],
    # vector functions
    "vector-derivatives-definition": [],
    "motion-in-space-tangential-normal": ["!Tangential and Normal Components of Acceleration"],
    "motion-in-space-tangential-normal-formulas": ["Acceleration Vector in terms of", "Example 7"],
    "keplers-laws-first-law": ["Proof of Kepler's First Law"],
    "keplers-laws-second-law": ["Problem 1:", "Solution to Problem 1:"],
    "keplers-laws-third-law": ["Problem 2:", "Solution to Problem 2:"],
    "keplers-laws-earths-orbit": ["Problem 3:", "Solution to Problem 3:"],
    "keplers-laws-geosynchronous-satellite": ["Problem 4:", "Solution to Problem 4:", "More info on Arthur C. Clarke"],
    "vector-functions-review-concept-check": ["Concept Check..Solution to Question 1: Vector equation of a line"],
    "vector-functions-review-tangent-line": [],
    "vector-functions-review-true-false-quiz": ["Solution to Question 1: Vector equation of a line..END"],
}

PREAMBLE = re.compile(r"view video notes|calculus book|book reference|topics to cover|^timestamps|sections in|^video sections|"
                      r"playlist|thumbnails|^mes update|^intro$|^summary$", re.I)


# ---------------------------------------------------------------- helpers
def hive(method, params):
    req = urllib.request.Request("https://api.hive.blog", data=json.dumps({"jsonrpc": "2.0", "method": method,
          "params": params, "id": 1}).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=30))["result"]

def fetch(arts):
    for a in arts:
        p = hive("bridge.get_post", {"author": "mes", "permlink": a["permlink"]})
        open(os.path.join(SRC, "posts", a["permlink"] + ".md"), "w", encoding="utf-8").write(p["body"])
        meta = {k: p[k] for k in ("author", "permlink", "category", "title", "created", "children", "reblogs")}
        meta["votes"] = p["stats"]["total_votes"]
        meta["image"] = (p["json_metadata"].get("image") or [""])[0]
        json.dump(meta, open(os.path.join(SRC, "posts", a["permlink"] + ".json"), "w"), indent=1)
        print("fetched", a["permlink"])

def bold_fix(md):
    """PeakD's parser bolds **x** even right next to letters / inline HTML (proj**<sub>a</sub> b**); `marked` (CommonMark)
    does not, so pairs on one line become <strong> first (code blocks untouched)."""
    out, fence = [], False
    for line in md.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        if not fence and "**" in line:
            line = re.sub(r"\*\*(?=\S)(.+?)(?<=\S)\*\*", r"<strong>\1</strong>", line)
        out.append(line)
    return "\n".join(out)

def md_to_html(md):
    md = bold_fix(md)
    js = ("import {marked} from %s; let s='';process.stdin.setEncoding('utf8');"
          "process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>process.stdout.write(marked.parse(s)));") % json.dumps("file://" + MARKED)
    return subprocess.run(["node", "--input-type=module", "-e", js], input=md, capture_output=True, text=True, check=True).stdout

def slugify(plain):
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", plain.lower())) or "section"

def plain_text(inner):
    return html.unescape(re.sub(r"<[^>]+>", "", inner)).strip()

def md_plain(t):
    return re.sub(r"[*_`]|\[([^\]]*)\]\([^)]*\)", r"\1", t).replace("<sub>", "").replace("</sub>", "").strip()

def secs(stamp):
    t = 0
    for p in stamp.split(":"):
        t = t * 60 + int(p)
    return t

def nice_date(iso):
    d = datetime.fromisoformat(iso)
    return f"{d.strftime('%B')} {d.day}, {d.year}"

def sub1(pattern, repl, text, flags=re.S):
    new, n = re.subn(pattern, lambda m: repl, text, flags=flags)
    if n != 1:
        raise SystemExit(f"template drift: {pattern!r} matched {n}x")
    return new


# ---------------------------------------------------------------- the Hive post
SEC_RE = re.compile(r"\n(#{1,4}) ([^\n]+)\n\s*\n?\s*((?:\[[^\]]+\]\([^)]+\)\s*-?\s*)+)\n")

def sections(body):
    """The section videos listed in the post: [{title, links{label:url}, start, end, image}] in order (the whole-video
    entry, which has Rumble / Odysee links, is left out)."""
    items = []
    for m in SEC_RE.finditer(body):
        line = m.group(3)
        if "youtu" not in line:
            continue
        links = {}
        for a, u in re.findall(r"\[([^\]]+)\]\((https?://[^)]+)\)", line):
            links.setdefault(a.strip(), u)
        items.append({"title": m.group(2).strip(), "links": links, "start": m.start(), "lstart": m.start(3), "lend": m.end()})
    items = [s for s in items if not re.match(r"(Sections? Playlist|Playlists)", s["title"], re.I)]
    items = [s for s in items if not ("Rumble" in s["links"] or "Odysee" in s["links"])]
    for i, s in enumerate(items):
        nxt = items[i + 1]["start"] if i + 1 < len(items) else len(body)
        chunk = body[s["lend"]:nxt]
        chunk = re.split(r"\n#{1,4} ", chunk)[0]
        im = re.search(r"!\[[^\]]*\]\((https?://[^)\s]+)\)|^(https?://snipboard\.io/\S+\.(?:jpe?g|png))\s*$", chunk, re.M)
        s["image"] = (im.group(1) or im.group(2)) if im else ""
    return items

def section_cut(body, items):
    """Where the sections block begins: the "Sections Playlist ..." heading before the first section video (or the
    first section video itself)."""
    if not items:
        return len(body)
    first = items[0]["start"]
    heads = [m for m in re.finditer(r"^#{1,4} [^\n]*$", body[:first + 1], re.M)]
    for m in reversed(heads):
        if re.search(r"section|playlist|thumbnail", m.group(0), re.I):
            if first - m.start() < 3000:
                return m.start()
            break
    # the whole-video entry with Rumble / Odysee links right before the first section belongs to the block too
    prev = [m for m in SEC_RE.finditer(body) if m.start() < first and m.start() > first - 2500]
    return prev[-1].start() if prev else first

def media(body, cut=None):
    """(3Speak 'owner/permlink' or '', YouTube id) of the post's full video. The YouTube id comes from (in order) a bare
    YouTube link in the first lines, the [YouTube](...) link on the line with the 3Speak link, the whole-video entry of the
    sections block, or the first [YouTube](...) link near the top -- never from links further down the article."""
    YT = r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|live/))([\w-]{11})"
    sp = re.search(r"3speak\.tv/(?:watch|embed)\?v=(mes/[\w-]+)", body[:6000])
    speak = sp.group(1) if sp else ""
    yt = ""
    for line in body.split("\n")[:8]:
        m = re.match(r"^\s*(?:<center>)?\s*https?://(?:www\.)?" + YT, line)
        if m:
            yt = m.group(1); break
    if not yt and speak:
        for line in body[:8000].split("\n"):
            if speak in line and "YouTube" in line:
                m = re.search(r"\[[^\]]*YouTube[^\]]*\]\(https?://(?:www\.)?" + YT, line)
                if m:
                    yt = m.group(1); break
    if not yt and cut is not None:
        for m in SEC_RE.finditer(body[cut:]):
            if "Rumble" in m.group(3) or "Odysee" in m.group(3):
                y = re.search(r"\[YouTube\]\(https?://(?:www\.)?" + YT, m.group(3))
                if y:
                    yt = y.group(1); break
    if not yt:
        m = re.search(r"\[YouTube\]\(https?://(?:www\.)?" + YT, body[:5000])
        yt = m.group(1) if m else ""
    return speak, yt

def playlist_links(body):
    out = {}
    for a, u in re.findall(r"\[([^\]]+)\]\((https://www\.youtube\.com/playlist\?list=[\w-]+)\)", body):
        out.setdefault(a.strip().lower(), u)
    return out


# ---------------------------------------------------------------- notes matching
STOP = set("a an the of and in on to is as by for its it via using with their from that this are be if or into at not than "
           "our can do does we vs".split())

def toks(t):
    t = t.lower().replace("'s", "").replace("’s", "")
    out = set()
    for w in re.findall(r"[a-z0-9]+", t):
        if w in STOP:
            continue
        if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
            w = w[:-1]
        out.add(w)
    return out

LABEL = re.compile(r"\b(example|exercise|problem|question|theorem|definition|corollary|task|part)s?\s*#?\s*"
                   r"(\d+(?:\s*(?:,|-|–|and|to|&)\s*\d+)*)", re.I)

def labels(t):
    """{(kind, n)} of numbered parts named in a title: "Questions 3,4" / "Questions 1 to 4" / "Problems Plus 12"."""
    t = re.sub(r"problems plus", "problem", t, flags=re.I)
    out = set()
    for kind, nums in LABEL.findall(t):
        kind = kind.lower()
        parts = re.split(r"\s*(?:,|and|&)\s*", nums)
        for part in parts:
            r = re.split(r"\s*(?:-|–|to)\s*", part)
            if len(r) == 2 and r[0].isdigit() and r[1].isdigit() and int(r[0]) < int(r[1]) <= int(r[0]) + 30:
                out.update((kind, str(n)) for n in range(int(r[0]), int(r[1]) + 1))
            else:
                out.update((kind, x) for x in r if x.isdigit())
    return out

def sim(title, head):
    a, b = toks(title), toks(head)
    la, lb = labels(title), labels(head)
    if la and lb:
        if la & lb:
            return 2.0 + len(a & b) / (len(a) or 1)
        return 0.0           # both numbered and the numbers differ: never the same part
    if not a or not b:
        return 0.0
    return len(a & b) / (len(a) * max(len(b), 2)) ** 0.5

def headings(md, title=""):
    """Notes headings of the article: [(level, text, pos)] without the preamble ones and the article's own title."""
    out = []
    tt = toks(title)
    for m in re.finditer(r"^(#{1,4})\s+(.+?)\s*#*\s*$", md, re.M):
        text = md_plain(m.group(2))
        if not text or PREAMBLE.search(text):
            continue
        if tt and len(toks(text) & tt) >= 0.8 * max(len(toks(text)), 1) and len(toks(text)) >= 3:
            continue
        out.append((len(m.group(1)), text, m.start()))
    return out

def align(titles, heads):
    """Non-decreasing heading index per clip maximising the total similarity (in-order alignment)."""
    n, m = len(titles), len(heads)
    if not m:
        return [None] * n, [0.0] * n
    S = [[sim(t, h[1]) for h in heads] for t in titles]
    NEG = -1e9
    best = [[NEG] * m for _ in range(n)]
    back = [[0] * m for _ in range(n)]
    for j in range(m):
        best[0][j] = S[0][j]
    for i in range(1, n):
        run, arg = NEG, 0
        for j in range(m):
            if best[i - 1][j] > run:
                run, arg = best[i - 1][j], j
            best[i][j] = run + S[i][j]
            back[i][j] = arg
    j = max(range(m), key=lambda k: best[n - 1][k])
    idx = [0] * n
    for i in range(n - 1, -1, -1):
        idx[i] = j
        j = back[i][j]
    return idx, [S[i][idx[i]] for i in range(n)]

THRESH = 0.3

def notes_for(md, heads, idx, scores, i, slug, cut, titles):
    """Markdown of clip i's notes + the list of heading texts it covers."""
    if slug in NOTES_OVERRIDE:
        def find(h):
            k = next((k for k, x in enumerate(heads) if x[1] == h), None)
            if k is None:
                k = next((k for k, x in enumerate(heads) if x[1].startswith(h)), None)
            if k is None:
                raise SystemExit(f"{slug}: NOTES_OVERRIDE heading not found: {h!r}")
            return k
        spans = []
        for h in NOTES_OVERRIDE[slug]:
            if ".." in h:
                a0, b0 = h.split("..")
                k = find(a0)
                pos, end = heads[k][2], (cut if b0 == "END" else heads[find(b0)][2])
            else:
                own = h.startswith("!")
                k = find(h.lstrip("!"))
                lvl, _, pos = heads[k]
                end = (heads[k + 1][2] if k + 1 < len(heads) else cut) if own else next((x[2] for x in heads[k + 1:] if x[0] <= lvl), cut)
            spans.append((pos, end))
        spans.sort()
        merged = []
        for a0, a1 in spans:                     # overlapping blocks (a heading inside another one's block) only once
            if merged and a0 < merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], a1))
            else:
                merged.append((a0, a1))
        out = [md[a0:a1] for a0, a1 in merged]
        used = [x[1] for x in heads if any(a0 <= x[2] < a1 for a0, a1 in merged)]
        return "\n".join(out), used
    j = idx[i]
    if j is None or scores[i] < THRESH:
        return "", []
    def block(k):
        lvl, _, pos = heads[k]
        return pos, next((x[2] for x in heads[k + 1:] if x[0] <= lvl), cut)
    mine = labels(titles[i])
    if mine and labels(heads[j][1]) & mine:
        # a numbered part: the blocks of every heading naming one of its numbers ("Question 3", "Solution to Question 3"),
        # from its own heading up to the next heading that another clip starts at with the same number
        starts = {idx[k] for k in range(len(idx)) if k != i and scores[k] >= THRESH}
        out, used, last_end = [], [], -1
        for k in range(j, len(heads)):
            hl = labels(heads[k][1])
            if k != j and k in starts and hl & mine:
                break
            if k == j or (hl & mine and k not in starts):
                a0, a1 = block(k)
                if a0 < last_end:
                    continue
                out.append(md[a0:a1]); last_end = a1
                used += [h[1] for h in heads if a0 <= h[2] < a1]
        return "\n".join(out), used
    nxt = next((idx[k] for k in range(i + 1, len(idx)) if idx[k] != j and scores[k] >= THRESH), None)
    start = heads[j][2]
    end = heads[nxt][2] if nxt is not None else block(j)[1]
    used = [h[1] for h in heads if start <= h[2] < end]
    return md[start:end], used


# ---------------------------------------------------------------- main page
def preprocess(md, speak, yt):
    # Steemit-era posts separate lines with tab-only lines: PeakD breaks there, `marked` only on a truly empty line
    md = re.sub(r"(?m)^[ \t]+$", "", md)
    lines = md.split("\n")
    out = []
    for l in lines[:12]:
        if speak and re.match(r"^\s*(<center>)?\s*\[?!?\[?[^\n]*\]?\(?https?://(play\.)?3speak\.tv/(embed|watch)\?v=" + re.escape(speak) + r"\)?\s*(</center>)?\s*$", l):
            continue
        if re.match(r"^\s*https?://(play\.)?3speak\.tv/(embed|watch)\?v=\S+\s*$", l):
            continue
        if yt and re.match(r"^\s*https?://(youtu\.be/|(www\.)?youtube\.com/watch\?v=)" + re.escape(yt) + r"\S*\s*$", l):
            continue
        out.append(l)
    md = "\n".join(out + lines[12:])
    md = re.sub(r"\]\((mes\.fm/)", r"](https://\1", md)
    return md

def postprocess(body, speak, yt):
    def ts(m):
        href, text = m.group(1), m.group(2)
        if not re.fullmatch(r"\d+(:\d\d){1,2}", text):
            return m.group(0)
        h = html.unescape(href)
        if not ((speak and speak in h) or (yt and yt in h)):
            return m.group(0)
        tm = re.search(r"[?&]t=(\d+)", h)
        t = int(tm.group(1)) if tm else secs(text)
        return f'<a class="ts-link" data-t="{t}" href="{href}">{text}</a>'
    body = re.sub(r'<a href="([^"]+)">([^<]+)</a>', ts, body)
    n = [0]
    def lazy(m):
        n[0] += 1
        return m.group(0) if n[0] == 1 or "loading=" in m.group(0) else m.group(0).replace("<img ", '<img loading="lazy" ', 1)
    return re.sub(r"<img\b[^>]*>", lazy, body)

def video_html(poster, speak, yt):
    badge = (f'<a class="video-badge" href="https://3speak.tv/watch?v={speak}" target="_blank" rel="noopener">View on 3Speak &nearr;</a>'
             if speak else f'<a class="video-badge" href="https://youtu.be/{yt}" target="_blank" rel="noopener">View on YouTube &nearr;</a>')
    return ('<div class="video-embed" id="emVideoEmbed" google-side-rail-overlap="false">'
            f'<video id="speak-video-1" controls playsinline preload="metadata" poster="{esc(poster)}"></video>'
            '<button class="theater-toggle-btn wide-toggle-btn" type="button" aria-pressed="false" style="top:46px;">Wide View</button>'
            '<button class="theater-toggle-btn" type="button" aria-pressed="false" style="top:82px;">Theater Mode</button>'
            + badge + '</div>\n')

def chapterize(body, poster, speak, yt):
    heads = list(re.finditer(r"<h([12])>([\s\S]*?)</h\1>", body))
    seen, toc = {"overview": 1}, []
    def mkid(plain):
        s = slugify(plain); k = seen.get(s, 0) + 1; seen[s] = k
        return s if k == 1 else f"{s}-{k}"
    strip_hr = lambda s: re.sub(r"(\s*<hr>\s*)+$", "\n", s.strip() + "\n") if s.strip() else ""
    chapters = [{"id": "overview", "title": "Full Video", "intro": video_html(poster, speak, yt) + (body[:heads[0].start()] if heads else body), "subs": []}]
    seen_h1 = False
    ids = []
    for i, m in enumerate(heads):
        lvl, inner = m.group(1), m.group(2).strip()
        content = body[m.end(): heads[i + 1].start() if i + 1 < len(heads) else len(body)]
        plain = plain_text(inner)
        hid = mkid(plain)
        ids.append((plain, hid))
        if lvl == "1" or not seen_h1:
            if lvl == "1":
                seen_h1 = True
            chapters.append({"id": hid, "title": inner, "label": plain, "intro": content, "subs": []})
        else:
            chapters[-1]["subs"].append({"id": hid, "title": inner, "label": plain, "content": content})
    out = []
    for c in chapters:
        toc.append((c["id"], c.get("label", c["title"]), False))
        subs = ""
        for s in c["subs"]:
            toc.append((s["id"], s["label"], True))
            subs += (f'<div class="chapter-toggle chapter-sub" id="{s["id"]}">\n'
                     f'<h2 class="chapter-toggle-header" onclick="toggleChapter(\'{s["id"]}-list\')">{s["title"]} <span id="arrowIcon-{s["id"]}-list" class="arrow-icon">&#9660;</span></h2>\n'
                     f'<div id="{s["id"]}-list" class="chapter-toggle-list">{strip_hr(s["content"])}</div>\n</div>\n')
        out.append((f'<div class="chapter-toggle" id="{c["id"]}">\n'
                    f'<h2 class="chapter-toggle-header chapter-top" onclick="toggleChapter(\'{c["id"]}-list\')"><center>{c["title"]} <span id="arrowIcon-{c["id"]}-list" class="arrow-icon">&#9660;</span></center></h2>\n'
                    f'<div id="{c["id"]}-list" class="chapter-toggle-list">{strip_hr(c["intro"])}{subs}</div>\n</div>\n'))
    return "<hr>\n".join(out), toc, ids

VIDEO_JS = r"""<script>
    // speak-video-hls (build_math_article_mirrors.py): the 3Speak manifest is resolved at RUNTIME from
    // play.3speak.tv/api/embed; if 3Speak fails (or the video has no 3Speak copy) the player becomes the YouTube embed.
    // Timestamp links (a.ts-link[data-t]) seek whichever player is showing.
    (function () {
      var SLUG = '@@SPEAK@@', YT_ID = '@@YT@@';
      var embed = document.getElementById('@@EMBED@@');
      var video = document.getElementById('@@VIDEO@@');
      if (!embed || !video) return;
      var fellBack = false, frame = null;
      function toYouTube(start) {
        if (fellBack || !YT_ID) return;
        fellBack = true;
        frame = document.createElement('iframe');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + YT_ID + '?enablejsapi=1&origin=' + encodeURIComponent(location.origin) +
          (start ? '&start=' + start + '&autoplay=1' : '');
        frame.title = 'YouTube video';
        frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        frame.allowFullscreen = true;
        embed.replaceChild(frame, video);
        var badge = embed.querySelector('.video-badge');
        if (badge) { badge.href = 'https://youtu.be/' + YT_ID; badge.innerHTML = 'View on YouTube &nearr;'; }
        embed.classList.remove('controls-hidden');
      }
      function play(src) {
        if (!src) { toYouTube(); return; }
        if (window.Hls && Hls.isSupported()) {
          var hls = new Hls();
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, function (e, data) { if (data && data.fatal) toYouTube(); });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src;
          video.addEventListener('error', function () { toYouTube(); });
        } else {
          toYouTube();
        }
      }
      if (!SLUG) toYouTube();
      else fetch('https://play.3speak.tv/api/embed?v=' + SLUG)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { play(d && d.success !== false && d.videoUrl); })
        .catch(function () { toYouTube(); });

      document.addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('a.ts-link[data-t]');
        if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        var t = parseInt(a.getAttribute('data-t'), 10) || 0;
        if (window.MESChapters && window.MESChapters.seek(t, embed)) return;
        var y = embed.getBoundingClientRect().top + window.pageYOffset - 70;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        if (fellBack) {
          if (frame) frame.src = 'https://www.youtube-nocookie.com/embed/' + YT_ID + '?enablejsapi=1&start=' + t + '&autoplay=1';
          return;
        }
        try { video.currentTime = t; } catch (err) {}
        var p = video.play(); if (p && p.catch) p.catch(function () {});
      });
    })();
  </script>"""

def video_js(speak, yt, embed="emVideoEmbed", video="speak-video-1"):
    return (VIDEO_JS.replace("@@SPEAK@@", speak).replace("@@YT@@", yt)
            .replace("@@EMBED@@", embed).replace("@@VIDEO@@", video))

CSS = r"""
    /* ---- math article mirrors (build_math_article_mirrors.py) ---- */
    .post-body a.ts-link { font-variant-numeric: tabular-nums; font-weight: 600; }
    .post-body { overflow-wrap: anywhere; }
    .post-body table { display: block; max-width: 100%; overflow-x: auto; }
"""

LP_SITES = ("youtube", "3speak", "telegram")

def playlist_chapter(cards, intro):
    grid, rows = [], []
    for k in cards:
        attrs = f'data-lp-def="mes" data-l-mes="{esc(k["url"])}"' + "".join(
            f' data-l-{l.lower()}="{esc(h)}"' for l, h in k["watch"] if l.lower() in LP_SITES)
        grid.append(f'<a class="link-card lp-a" {attrs} href="{esc(k["url"])}">\n'
                    f'  <span class="link-card-thumb" style="background-image:url(\'{esc(k["image"])}\')"></span>\n'
                    '  <span class="link-card-body">\n'
                    f'    <span class="link-card-title">{esc(k["title"])}</span>\n'
                    '    <span class="link-card-readmore"><span class="lp-ic" data-s="mes" aria-hidden="true"></span><span class="lp-name">View on MES.fm</span> &rarr;</span>\n'
                    '  </span>\n</a>')
        links = [("Notes", k["url"])] + k["watch"]
        rows.append(f'<h2><a class="lp-a" href="{esc(k["url"])}" {attrs}>{esc(k["title"])}<span class="lp-ic" data-s="mes" aria-hidden="true"></span></a></h2>\n'
                    "<p>" + " - ".join(f'<a href="{esc(h)}" target="_blank" rel="noopener">{esc(l)}</a>' for l, h in links) + "</p>\n"
                    + (f'<img loading="lazy" class="playlist-row-thumb" src="{esc(k["image"])}" alt="">' if k["image"] else ""))
    return ('<div class="chapter-toggle" id="playlist">\n'
            '<h2 class="chapter-toggle-header chapter-top" onclick="toggleChapter(\'playlist-list\')"><center>Playlist <span id="arrowIcon-playlist-list" class="arrow-icon">&#9660;</span></center></h2>\n'
            '<div id="playlist-list" class="chapter-toggle-list">\n' + intro +
            '<div class="view-toggle">\n  <button type="button" class="view-toggle-btn active" id="playlistGridBtn">Grid View</button>\n'
            '  <button type="button" class="view-toggle-btn" id="playlistListBtn">List View</button>\n</div>\n'
            '<div class="card-grid" id="playlistGrid">\n' + "\n".join(grid) + '\n</div>\n'
            '<div class="playlist-list-view view-hidden" id="playlistList">\n' + "\n".join(rows) + '\n</div>\n</div>\n</div>\n')


# ---------------------------------------------------------------- section page
CHILD_CSS = r"""
    /* build_math_article_mirrors.py section pages */
    .em-notes h1, .em-notes h2 { margin-top: 1.2em; font-size: 1.35em; }
    .em-notes h3, .em-notes h4 { margin-top: 1em; }
    .em-notes img { max-width: 100%; height: auto; border-radius: 4px; }
    .em-notes table { display: block; max-width: 100%; overflow-x: auto; }
    .em-notes blockquote { margin: 1em 0; padding: 0.4em 1em; border-left: 4px solid #277bb6; background: rgba(39,123,182,0.07); }
    body.dark .em-notes blockquote { border-left-color: #6cb6f5; background: rgba(108,182,245,0.08); }
    article a.ts-link { font-variant-numeric: tabular-nums; font-weight: 600; }
    article { overflow-wrap: anywhere; }
"""
CHILD_JS = ('  <script src="https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"></script>\n'
            '  <script src="/main_js/video-speed-hold.js?v=1" defer></script>\n'
            '  <script src="/main_js/video-chapters.js?v=1" defer></script>\n  ')

def watch_links(s):
    L = s["links"]
    out = []
    yt = next((u for k, u in L.items() if "youtu" in u), "")
    sp = next((u for k, u in L.items() if "3speak.tv" in u), "")
    if sp:
        out.append(("3Speak", sp))
    if yt:
        out.append(("YouTube", yt))
    for k, u in L.items():
        if u in (yt, sp):
            continue
        lab = "Telegram" if "t.me/" in u else ("Summary" if k.lower() == "summary" else k)
        out.append((lab, u))
    return out

def build_child(a, meta, s, slug, notes_md, notes_used, main_title, ids, hub):
    yt = re.search(r"(?:youtu\.be/|v=|shorts/)([\w-]{11})", next((u for u in s["links"].values() if "youtu" in u), "")).group(1)
    spm = re.search(r"3speak\.tv/(?:watch|embed)\?v=(mes/[\w-]+)", " ".join(s["links"].values()))
    speak = spm.group(1) if spm else ""
    title = md_plain(s["title"])
    poster = s["image"] or f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg"
    watch = watch_links(s)
    main_url = f"/{a['slug']}"
    peakd = f"https://peakd.com/{meta['category']}/@mes/{meta['permlink']}"
    notes = ""
    if notes_md:
        notes = md_to_html(re.sub(r"\]\((mes\.fm/)", r"](https://\1", notes_md))
        notes = re.sub(r"<img (?!loading)", '<img loading="lazy" ', notes)
        notes = re.sub(r'<a href="(https?://)', r'<a target="_blank" rel="noopener" href="\1', notes)
    idmap = {}
    for plain, hid in ids:
        idmap.setdefault(plain, hid)
    anchor = next((idmap[h] for h in notes_used if h in idmap), "")
    watch_html = " &middot; ".join(f'<a href="{esc(h)}" target="_blank" rel="noopener">{esc(l)}</a>' for l, h in watch)
    badge = (f'<a class="video-badge" href="https://3speak.tv/watch?v={speak}" target="_blank" rel="noopener">View on 3Speak &nearr;</a>'
             if speak else f'<a class="video-badge" href="https://youtu.be/{yt}" target="_blank" rel="noopener">View on YouTube &nearr;</a>')
    hub_title, hub_pl = HUBS[hub]
    sec_pl = a.get("_sections_pl", "")
    art = (f'      <div class="video-embed" id="videoEmbed" google-side-rail-overlap="false">\n'
           f'        <video id="qVideo" controls playsinline preload="metadata" poster="{esc(poster)}"></video>\n'
           '        <button class="theater-toggle-btn" id="wideToggle" type="button" aria-pressed="false" style="top:46px;">Wide View</button>\n'
           '        <button class="theater-toggle-btn" id="theaterToggle" type="button" aria-pressed="false" style="top:82px;">Theater Mode</button>\n'
           f'        {badge}\n      </div>\n\n'
           f'      <p>A section of <a href="{main_url}">{esc(main_title)}</a>: the full video with all its notes is on that page.</p>\n')
    if notes:
        art += ('\n      <details class="written-solution em-notes" open>\n'
                f'        <summary>Notes: {esc(title)}</summary>\n'
                f'        <p class="ws-note">Written notes &mdash; from <a href="{main_url}{("#" + anchor) if anchor else ""}">{esc(main_title)}</a>.</p>\n'
                + notes + '      </details>\n')
    art += ('\n      <ul class="source-list">\n'
            f'        <li>Watch on: {watch_html}</li>\n'
            f'        <li>Full video and written notes: <a href="{main_url}">{esc(main_title)}</a></li>\n'
            + (f'        <li>Sections playlist: <a href="{sec_pl}" target="_blank" rel="noopener">{esc(main_title)} (YouTube)</a></li>\n' if sec_pl else "")
            + f'        <li>More: <a href="/{hub}">{esc(hub_title)}</a> &middot; <a href="https://mes.fm/math">mes.fm/math</a></li>\n      </ul>\n'
            + (f'\n      <img loading="lazy" src="{esc(s["image"])}" alt="{esc(title)}" style="max-width:100%;height:auto;border-radius:4px;display:block;margin:1.2em 0;">\n' if s["image"] else "")
            + '\n      <hr>\n\n'
            f'      <a class="source-link" href="{peakd}" target="_blank" rel="noopener">Notes originally posted on the Hive blockchain &rarr;</a>\n'
            f'      <div class="retrieved-note">Notes retrieved from the Hive blockchain ({esc(meta["title"])}, {nice_date(meta["created"])}).</div>')
    desc = f"{title}: video tutorial with notes, a section of {main_title}."
    T = open(CHILD_TEMPLATE, encoding="utf-8").read()
    rep = {"@@DESC@@": esc(desc), "@@SLUG@@": slug, "@@TITLE@@": esc(title), "@@OGIMAGE@@": esc(poster),
           "@@PARTOF@@": f'Part of <a href="{main_url}">{esc(main_title)}</a> &middot; <a href="/{hub}">{esc(hub_title)}</a>',
           "@@SUBTITLE@@": f'Video &middot; a section of <a href="{main_url}">{esc(main_title)}</a>',
           "@@VIDEO_SCRIPTS@@": CHILD_JS + video_js(speak, yt, "videoEmbed", "qVideo"),
           "@@ARTICLE@@": art}
    for k, v in rep.items():
        T = T.replace(k, v)
    if "@@" in T:
        raise SystemExit(f"unfilled placeholder in {slug}")
    i = T.index("</style>")
    T = T[:i] + CHILD_CSS + T[i:]
    card = {"title": title, "image": poster, "watch": watch, "url": f"https://mes.fm/{slug}"}
    return T, card


# ---------------------------------------------------------------- one article
def build_article(a, verbose=False):
    meta = json.load(open(os.path.join(SRC, "posts", a["permlink"] + ".json"), encoding="utf-8"))
    md = open(os.path.join(SRC, "posts", a["permlink"] + ".md"), encoding="utf-8").read().replace("\r", "")
    items = sections(md)
    if len(items) != len(a["children"]):
        raise SystemExit(f"{a['slug']}: {len(items)} section videos in the post, {len(a['children'])} slugs in articles.json")
    cut = section_cut(md, items)
    pls = playlist_links(md[cut:]) if items else {}
    a["_sections_pl"] = pls.get("sections playlist") or pls.get("playlist") or pls.get("video sections") or ""
    speak, yt = media(md, cut)
    title = md_plain(meta["title"])
    notes_md_all = md[:cut]
    body = postprocess(md_to_html(preprocess(notes_md_all, speak, yt)), speak, yt)
    content, toc, ids = chapterize(body, meta["image"], speak, yt)

    heads = headings(notes_md_all, title)
    idx, scores = align([s["title"] for s in items], heads) if items else ([], [])
    pages, cards = [], []
    for i, (s, slug) in enumerate(zip(items, a["children"])):
        nmd, used = notes_for(notes_md_all, heads, idx, scores, i, slug, cut, [x["title"] for x in items])
        if verbose:
            print(f"    {slug:52} {scores[i]:.2f}  {' / '.join(used)[:110] or '(no notes)'}")
        page, card = build_child(a, meta, s, slug, nmd, used, title, ids, a["hub"])
        pages.append((slug, page)); cards.append(card)
    if cards:
        hub_title, hub_pl = HUBS[a["hub"]]
        intro = (f'<p>Each section of the video has its own page with the matching notes.'
                 + (f' YouTube: <a href="{a["_sections_pl"]}" target="_blank" rel="noopener">sections playlist</a>' if a["_sections_pl"] else "")
                 + (f' &middot; <a href="{hub_pl}" target="_blank" rel="noopener">{esc(hub_title)} playlist</a>' if hub_pl else "") + '</p>\n')
        content = playlist_chapter(cards, intro) + "<hr>\n" + content
        toc.insert(0, ("playlist", "Playlist", False))

    first_p = ""
    for pm in re.finditer(r"<p>([\s\S]*?)</p>", body):   # the first real sentence, not the "Watch on" links line
        t = plain_text(re.sub(r"<a [^>]*>[\s\S]*?</a>", "", pm.group(1)))
        if len(t) >= 80 and not t.lower().startswith(("download these notes", "view these notes")):
            first_p = plain_text(pm.group(1)); break
    desc = first_p if len(first_p) <= 155 else first_p[:155].rsplit(" ", 1)[0].rstrip(",;:") + "..."
    if len(desc) < 60:
        desc = f"{title}: full video tutorial with written notes and examples, by MES (Math Easy Solutions)."
    og = meta["image"] or (f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg" if yt else "")
    T = open(TEMPLATE, encoding="utf-8").read()
    head = f"""<meta name="description" content="{esc(desc)}">
  <meta name="author" content="MES">
  <link rel="canonical" href="https://mes.fm/{a['slug']}" />
  <!-- OG-TAGS:START -->
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="MES Truth">
  <meta property="og:url" content="https://mes.fm/{a['slug']}">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:image" content="{esc(og)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@MathEasySolns">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <meta name="twitter:image" content="{esc(og)}">
  <!-- OG-TAGS:END -->"""
    T = sub1(r'<meta name="description".*?<!-- OG-TAGS:END -->', head, T)
    T = sub1(r"<title>.*?</title>", f"<title>{esc(title)} | Math Easy Solutions</title>", T)
    i = T.index("</style>")
    T = T[:i] + CSS + T[i:]
    cls = ' class="toc-sub"'
    links = "\n".join(f'      <a{cls if sub else ""} href="#{i}">{esc(label)}</a>' for i, label, sub in toc)
    T = sub1(r'(?<=Collapse All</button>\n    </div>\n).*?(?=\n  </nav>)', links, T)
    T = sub1(r'(?<=<nav class="toc-links" aria-label="Table of contents">\n).*?(?=\n      </nav>)', links, T)
    T = sub1(r"<h1>.*?</h1>", f"<h1>{esc(title)}</h1>", T)
    date = nice_date(meta["created"])
    T = sub1(r'<div class="post-meta">.*?</div>',
             f'<div class="post-meta">\n      <span>By {esc(meta["author"])}</span>\n      <span>{date}</span>\n      <span>{meta["votes"]} votes</span>\n'
             f'      <span>{meta["children"]} comments</span>\n      <span>{meta["reblogs"]} reblogs</span>\n    </div>', T)
    peakd = f"https://peakd.com/{meta['category']}/@mes/{meta['permlink']}"
    T = T.replace("https://peakd.com/hive-128780/@mes/vector-functions-problems-p-729", peakd)
    T = sub1(r'(?<=onclick="toggleAllChapters\(\)">Collapse All</button>\n</div>\n).*?(?=\n    </div>\n    <!-- FASTCOMMENTS-BLOCK)', content, T)
    T = sub1(r"<script>\s*// speak-video-hls:.*?</script>", video_js(speak, yt), T)
    T = sub1(r'(?<=at build time \().*?(?=\) and are not live)', date, T)
    T = sub1(r"(?<=let target = document\.getElementById\(decodeURIComponent\(hash\.slice\(1\)\)\);\n      let list;\n)",
             "      const own = target && target.classList.contains('chapter-toggle') && document.getElementById(target.id + '-list');\n"
             "      if (own && own.classList.contains('hidden')) {\n"
             "        own.classList.remove('hidden');\n"
             "        const ownArrow = document.getElementById('arrowIcon-' + own.id);\n"
             "        if (ownArrow) ownArrow.textContent = '▲';\n"
             "      }\n", T)
    if "vector-functions-problems-p-729" in T.split("<!-- FASTCOMMENTS-BLOCK")[0].split("<body")[1]:
        raise SystemExit(f"{a['slug']}: leftover template permlink")
    return T, toc, pages


def main():
    arts = json.load(open(os.path.join(SRC, "articles.json"), encoding="utf-8"))
    only = next((x.split("=", 1)[1].split(",") for x in sys.argv if x.startswith("--only=")), None)
    if "--fetch" in sys.argv:
        fetch(arts)
    sys.path.insert(0, ROOT)
    from add_hive_marker import mark_html
    apply, verbose = "--apply" in sys.argv, "-v" in sys.argv
    total = 0
    for a in arts:
        if only and a["slug"] not in only:
            continue
        if verbose:
            print(f"== {a['slug']}")
        out, toc, pages = build_article(a, verbose)
        total += 1 + len(pages)
        print(f"{a['slug']:32} {len(out)//1024:5} KB  {sum(1 for t in toc if not t[2]):3} chapters  {len(pages):3} section pages")
        if apply:
            dest = os.path.join(MES, a["slug"], "index.html")
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            open(dest, "w", encoding="utf-8").write(mark_html(out)[0])
            for slug, page in pages:
                d = os.path.join(MES, slug, "index.html")
                os.makedirs(os.path.dirname(d), exist_ok=True)
                open(d, "w", encoding="utf-8").write(mark_html(page)[0])
    print(f"{total} pages" + ("" if apply else "   (dry run; pass --apply to write)"))

if __name__ == "__main__":
    main()
