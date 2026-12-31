#!/usr/bin/env python3
"""Builds mes.fm mirrors of the Hive video posts listed on the hub pages (/edits 143ce7d9115b, 2026-12-14): every card of
mes.fm/experiments-series, /antigravity-series, /free-energy-series, /911truth, the Hutchison sections, /science-tutorials,
/physics, /mh370-videos, /bg-videos, /flatearth-videos and /occult-series whose only notes were a Hive / PeakD post.

Slugs = experiments_mirrors_src/pages.json (proposed in experiments_mirrors_src/urls.md, approved by the owner; never rename
a live page). The Hive posts are cached in experiments_mirrors_src/posts/<author>__<permlink>.md / .json (`--fetch` reads
the missing ones from Hive, `--refetch` all of them), so a build is offline.

Page = a copy of the hand-made mes.fm/911truth-33-emf-911 mirror (the math-hub mirror shell with every repo-wide pass
already in it: compact bar, A-/A+/moon, search, lightbox zoom, video speed / chapters, Hive comments tab, comments), with
the hub's own brand (logo, name, tagline, info bar) swapped in from that hub's generated index.html, the post's notes
(Markdown -> HTML with the Problems Plus folder's `marked`, like build_math_article_mirrors.py) and the math mirrors' player:
3Speak manifest resolved at runtime, YouTube embed when there is no 3Speak copy or it fails; timestamp links seek it.
A post listed on several hubs gets one page whose "Part of" box names every hub (the first one decides the sidebar).

    python3 build_hive_mirrors.py --fetch          # cache the posts (network)
    python3 build_hive_mirrors.py                  # dry run: what would be written
    python3 build_hive_mirrors.py --apply          # write the pages
    python3 build_hive_mirrors.py --only=experiments-0-introduction --apply
    python3 build_hive_mirrors.py --cards --apply  # point the hub cards (sections.mjs) at the mirrors

After a run: add_sidebar_math.py --only=<slugs> --apply, add_bottom_ad.py --only=<slugs> --apply, `npm run build` in each
changed hub (git checkout its link-meta.json if it churns), build_sitemap.py, build_search_index.py, build_aside_recs.py --apply.
"""
import html, json, os, re, subprocess, sys, urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.abspath(__file__))
MES = os.path.join(ROOT, "mes.fm")
SRC = os.path.join(ROOT, "experiments_mirrors_src")
POSTS = os.path.join(SRC, "posts")
REF = os.path.join(MES, "911truth-33-emf-911", "index.html")
sys.path.insert(0, ROOT)
import build_math_article_mirrors as M  # md_to_html, preprocess, postprocess, video_js, nice_date

esc = lambda t: html.escape(t, quote=True)
HUBS = ["experiments", "antigravity", "free-energy", "911", "hutchison", "science", "mh370", "bg", "flatearth", "occult"]
# section id -> its page (almost always the same name)
SEC_PAGE = {"911-truth": "911truth", "articles": "hutchison-articles"}
SEC_LABEL = {"911-truth": "Video Series", "experiments-series": "Series", "antigravity-series": "Series",
             "free-energy-series": "Series", "occult-series": "Videos", "science-tutorials": "Tutorials"}
# hub -> short name for <title> / og:site_name
SITE = {"experiments": "MES Experiments", "antigravity": "MES Anti-Gravity", "free-energy": "MES Free Energy",
        "911": "MES Truth", "hutchison": "MES Hutchison Effect", "science": "MES Science", "mh370": "MES MH370",
        "bg": "Bob Greenyer", "flatearth": "MES Flat Earth", "occult": "MES Occult"}
# "Part of" box names (the hubs' header titles are long)
PART = {"experiments": "MES Experiments", "antigravity": "MES Anti-Gravity", "free-energy": "MES Free Energy",
        "911": "MES 9/11 Truth", "hutchison": "MES Hutchison Effect", "science": "MES Science", "mh370": "MES MH370",
        "bg": "Bob Greenyer", "flatearth": "MES Flat Earth", "occult": "MES Occult"}
# slug -> {dead picture address in the post: page-local copy}
IMAGES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "experiments_mirrors_src/images.json"), encoding="utf-8"))
# title fixes where the hub card is wrong
TITLE_FIX = {"experiments-55-faradays-paradox-individual-magnets": "#MESExperiments 55: Faraday's Paradox using Individual Magnets"}

# hand-written meta descriptions, for posts whose text is only a list of links
DESC = {"judy-wood-dust-baggie-question": "Dr. Judy Wood asks what a dust baggie has to do with what happened to the towers on 9/11: a short clip from the 9/11 Observable Evidence video, with sources."}


def hive(method, params):
    req = urllib.request.Request("https://api.hive.blog", data=json.dumps({"jsonrpc": "2.0", "method": method,
          "params": params, "id": 1}).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=30))["result"]


def post_path(key, ext):
    return os.path.join(POSTS, key.replace("/", "__") + ext)


def fetch(pages, all_=False):
    os.makedirs(POSTS, exist_ok=True)
    for p in pages:
        if not all_ and os.path.exists(post_path(p["hive"], ".json")):
            continue
        a, pl = p["hive"].split("/", 1)
        r = hive("bridge.get_post", {"author": a, "permlink": pl})
        if not r:
            print("MISSING on Hive:", p["hive"]); continue
        open(post_path(p["hive"], ".md"), "w", encoding="utf-8").write(r["body"])
        jm = r.get("json_metadata") or {}
        meta = {k: r[k] for k in ("author", "permlink", "category", "title", "created")}
        meta["image"] = (jm.get("image") or [""])[0] if isinstance(jm.get("image"), list) else ""
        meta["app"] = jm.get("app", "") if isinstance(jm.get("app"), str) else ""
        meta["video"] = bool(jm.get("video"))
        meta["fetched"] = date.today().isoformat() + "T00:00:00"
        json.dump(meta, open(post_path(p["hive"], ".json"), "w"), indent=1)
        print("fetched", p["hive"])


def hub_items():
    raw = subprocess.run(["node", os.path.join(SRC, "dump_sections.mjs")] + HUBS, cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return json.loads(raw)


def hive_key(url):
    m = re.search(r"@([\w.-]+)/([^/?#\s]+)", url or "")
    return f"{m.group(1)}/{m.group(2)}" if m and re.search(r"peakd\.com|hive\.blog|ecency\.com|inleo\.io", url) else ""


def brand(hub):
    """logo, title, tag, info-bar <li>s from the hub's own generated page."""
    t = open(os.path.join(MES, hub, "index.html"), encoding="utf-8").read()
    logo = re.search(r'<img[^>]*id="logo"[^>]*src="([^"]+)"', t) or re.search(r'id="logo"[^>]*src="([^"]+)"', t)
    logo = re.sub(r"^https://mes\.fm", "", logo.group(1))
    title = html.unescape(re.search(r'<p class="calculator-title">([^<]+)</p>', t).group(1)).strip()
    tag = html.unescape(re.search(r'<p class="tag-line">([^<]+)</p>', t).group(1)).strip()
    ul = re.search(r'<ul id="info-bar"[^>]*>(.*?)</ul>', t, re.S).group(1)
    icon = re.search(r'<link rel="icon"[^>]*>', t).group(0)
    return {"logo": logo, "title": title, "tag": tag, "infobar": ul, "icon": icon}


def media(md, links, meta):
    s = " ".join(u for _, u in links) + " " + md
    sp = re.search(r"3speak\.tv/(?:watch|embed)\?v=([\w.-]+/[\w-]+)", s)
    speak = sp.group(1) if sp else ""
    if not speak and (meta.get("app", "").startswith("3speak") or meta.get("video")):
        speak = f'{meta["author"]}/{meta["permlink"]}'
    ytl = next((u for l, u in links if "youtu" in u), "")
    ym = re.search(r"(?:youtu\.be/|[?&]v=|shorts/|embed/)([\w-]{11})", ytl) or \
         re.search(r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/))([\w-]{11})", md)
    return speak, (ym.group(1) if ym else "")


def describe(md, title):
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", md)
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"<[^>]+>", " ", t)
    t = re.sub(r"https?://\S+", " ", t)
    for para in re.split(r"\n\s*\n", t):
        p = re.sub(r"[#*_>`|-]+", " ", para)
        p = re.sub(r"\s+", " ", p).strip()
        if len(p) >= 60 and not re.match(r"(?i)(watch|video links|timestamps|sources)\b", p):
            if len(p) <= 158:
                return p
            cut = p[:158]
            e = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
            return cut[:e + 1] if e >= 100 else cut[:cut.rfind(" ")].rstrip(",;:") + "…"
    return f"{title}: video with notes by Math Easy Solutions (MES)."


HEAD_DROP = re.compile(r"^\s*(\[!\[[^\]]*\]\([^)]*\)\]\(https?://[^)]*(3speak|youtu)[^)]*\)|▶️.*|https?://\S*(3speak\.tv|youtu\.be|youtube\.com)\S*|<center>\s*</center>)\s*$")


def clean_head(md):
    """Drop the post's top block: linked thumbnail, the "▶️ Watch on ..." row (its links go to the Watch on row
    instead), the bare video URL, an empty <center>, then a leading ---. Returns (md, links from the row)."""
    lines = md.split("\n")
    extra = []
    for i, l in enumerate(lines[:16]):
        if HEAD_DROP.match(l):
            if l.strip().startswith("▶"):
                extra += re.findall(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", l)
            lines[i] = ""
    md = "\n".join(lines)
    md = re.sub(r"^\s*<center>\s*</center>\s*", "", md)
    md = re.sub(r"^\s*(?:-{3,}|\*{3,})\s*\n", "", md.lstrip())
    return md, extra


TS = re.compile(r"\b(\d{1,2}:\d{2}(?::\d{2})?)\b")


def link_timestamps(body, yt=""):
    """A list item that starts or ends with a timestamp (0:57) gets it as a seek link."""
    def li(m):
        inner = m.group(2)
        if "ts-link" in inner:
            return m.group(0)
        t = re.match(r"(\s*)(\d{1,2}:\d{2}(?::\d{2})?)(\b.*)", inner, re.S) or re.match(r"(.*?\s)(\d{1,2}:\d{2}(?::\d{2})?)(\s*)$", inner, re.S)
        if not t:
            return m.group(0)
        return m.group(1) + t.group(1) + f'<a class="ts-link" data-t="{M.secs(t.group(2))}" href="{("https://youtu.be/" + yt + "?t=" + str(M.secs(t.group(2)))) if yt else "#"}">{t.group(2)}</a>' + t.group(3) + "</li>"
    return re.sub(r"(<li>)((?:(?!</?li>).)*?)</li>", li, body, flags=re.S)


KEYMAP = {}
SKIP_LINK = re.compile(r"peakd\.com|hive\.blog|ecency\.com|inleo\.io|mes\.fm/")


def fix_hash(t):
    """Old thumbnails have a raw "#" in the file name: the browser cuts the address there and the picture is broken (%23).
    A bare "%", as in "70% Weight", is refused by the server (%25)."""
    return re.sub(r'(https://cdn\.steemitimages\.com/\w+/)#([^"<>\n]*?\.(?:jpe?g|png|gif))',
                  lambda m: m.group(1) + "%23" + re.sub(r"%(?![0-9A-Fa-f]{2})", "%25", m.group(2)), t)


def build(page, items, brands, today):
    key = page["hive"]
    meta = json.load(open(post_path(key, ".json"), encoding="utf-8"))
    md = open(post_path(key, ".md"), encoding="utf-8").read().replace("\r", "")
    first = items[0]
    links = first["links"]
    speak, yt = media(md, links, meta)
    title = TITLE_FIX.get(page["slug"], first["title"])
    if first["hub"] == "911" and title.startswith("Part "):
        title = "#911Truth " + title
    poster = first["image"] or meta["image"] or (f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg" if yt else "")
    poster = re.sub(r"^https://images\.hive\.blog/\d+x\d+/", "", fix_hash(poster))
    peakd = f'https://peakd.com/{meta["category"]}/@{meta["author"]}/{meta["permlink"]}'
    md_body, extra = clean_head(md)
    # old Steemit-era posts separate their lines with tab-only lines ("\t\n\t\n"): PeakD shows a break there, `marked`
    # (CommonMark) only breaks on a truly empty line, so the text and pictures ran together in one paragraph
    md_body = re.sub(r"(?m)^[ \t]+$", "", md_body)
    md_body = md_body.replace("Old Testament, ?????", "Old Testament, \u05d9\u05d4\u05d5\u05d4")   # Hebrew lost on chain (#AntiGravity Part 1)
    body = M.postprocess(M.md_to_html(M.preprocess(md_body, speak, yt)), speak, yt)
    body = fix_hash(body)   # before `poster not in body` below, else the thumbnail is added twice
    # pictures whose old host is gone (ipfs.busy.org) are page-local copies
    for old, new in IMAGES.get(page["slug"], {}).items():
        body = body.replace(f'src="{esc(old)}"', f'src="{new}"')
    if speak or yt:
        body = link_timestamps(body, yt)
    # links to another mirrored Hive post go to its mes.fm page
    def to_mirror(m):
        k = hive_key(html.unescape(m.group(1)))
        return f'<a href="{KEYMAP[k]}"' if k in KEYMAP and k != key else m.group(0)
    body = re.sub(r'<a href="(https?://(?:peakd\.com|hive\.blog|ecency\.com|inleo\.io)/[^"]+)"', to_mirror, body)
    body = re.sub(r'<a href="(https?://)', r'<a target="_blank" rel="noopener" href="\1', body)
    # the post's own image of the thumbnail stays where the author put it; the poster image goes to the bottom
    watch = [(l, u) for l, u in links if not SKIP_LINK.search(u)]
    have = {u.rstrip("/") for _, u in watch}
    for l, u in extra:
        l = re.sub(r"(?i)^watch on\s+", "", l).strip()
        if not SKIP_LINK.search(u) and u.rstrip("/") not in have and l.lower() not in {x.lower() for x, _ in watch}:
            watch.append((l, u)); have.add(u.rstrip("/"))
    hubs = []
    for it in items:
        if it["hub"] not in [h for h, _ in hubs]:
            hubs.append((it["hub"], it["sec"]))
    b0 = brands[hubs[0][0]]
    part = " &middot; ".join(
        f'<a href="https://mes.fm/{h}">{esc(PART[h])}</a> &middot; '
        f'<a href="https://mes.fm/{SEC_PAGE.get(s, s)}">{esc(SEC_LABEL.get(s, next(i["secTitle"] for i in items if i["hub"] == h and i["sec"] == s)))}</a>'
        for h, s in hubs)
    art = ""
    if speak or yt:
        badge = (f'<a class="video-badge" href="https://3speak.tv/watch?v={speak}" target="_blank" rel="noopener">View on 3Speak &nearr;</a>'
                 if speak else f'<a class="video-badge" href="https://youtu.be/{yt}" target="_blank" rel="noopener">View on YouTube &nearr;</a>')
        art += ('      <div class="video-embed" id="videoEmbed" google-side-rail-overlap="false">\n'
                f'        <video id="pVideo" controls playsinline preload="metadata" poster="{esc(poster)}"></video>\n'
                '        <button class="theater-toggle-btn" id="wideToggle" type="button" aria-pressed="false" style="top:46px;">Wide View</button>\n'
                '        <button class="theater-toggle-btn" id="theaterToggle" type="button" aria-pressed="false" style="top:82px;">Theater Mode</button>\n'
                f'        {badge}\n      </div>\n\n')
    art += '      <div class="hive-notes">\n' + body + '      </div>\n'
    if poster and poster not in body:
        art += f'\n      <img loading="lazy" src="{esc(poster)}" alt="{esc(title)}" style="max-width:100%;height:auto;border-radius:4px;display:block;margin:1.4em 0;">\n'
    more = " &middot; ".join(f'<a href="https://mes.fm/{h}">mes.fm/{h}</a>' for h, _ in hubs)
    art += ('\n      <ul class="source-list">\n'
            + (f'        <li>Watch on: ' + " &middot; ".join(f'<a href="{esc(u)}" target="_blank" rel="noopener">{esc(l)}</a>' for l, u in watch) + '</li>\n' if watch else "")
            + f'        <li>More: {more}</li>\n      </ul>\n\n      <hr>\n\n'
            f'      <a class="source-link" href="{peakd}" target="_blank" rel="noopener">Originally posted on the Hive blockchain &rarr;</a>\n'
            f'      <div class="retrieved-note">Text and images retrieved from the Hive blockchain ({esc(meta["title"])}, {M.nice_date(meta["created"])}) on {M.nice_date(meta["fetched"])}.</div>\n')
    desc = DESC.get(page["slug"]) or describe(md_body, title)

    T = open(REF, encoding="utf-8").read()
    # ---- head
    site = SITE[hubs[0][0]]
    T = re.sub(r"<title>.*?</title>", f"<title>{esc(title)} | {esc(site)}</title>", T, count=1, flags=re.S)
    T = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + esc(desc), T, count=1)
    for prop in ("og:description", "twitter:description"):
        T = re.sub(r'(<meta (?:property|name)="' + prop + r'" content=")[^"]*', lambda m: m.group(1) + esc(desc), T, count=1)
    for prop in ("og:title", "twitter:title"):
        T = re.sub(r'(<meta (?:property|name)="' + prop + r'" content=")[^"]*', lambda m: m.group(1) + esc(title), T, count=1)
    for prop in ("og:image", "twitter:image"):
        T = re.sub(r'(<meta (?:property|name)="' + prop + r'" content=")[^"]*', lambda m: m.group(1) + esc(poster), T, count=1)
    T = re.sub(r'(<meta property="og:site_name" content=")[^"]*', lambda m: m.group(1) + esc(site), T, count=1)
    T = T.replace("https://mes.fm/911truth-33-emf-911", f"https://mes.fm/{page['slug']}")
    T = re.sub(r'<meta name="mes:hive" content="[^"]*">', f'<meta name="mes:hive" content="{esc(key)}">', T, count=1)
    if hubs[0][0] != "911":
        T = re.sub(r'<link rel="icon"[^>]*>', b0["icon"], T, count=1)
        T = T.replace("/img/911-truth-logo.jpg", b0["logo"])
        T = T.replace('alt="MES 9/11 Truth logo"', f'alt="{esc(b0["title"])} logo"')
        for a in ('<a href="/911" tabindex="-1">', 'class="compact-nav-title" href="/911"', 'class="site-brand-logo-link" href="/911"', 'class="site-brand-title" href="/911"'):
            T = T.replace(a, a.replace('"/911"', f'"/{hubs[0][0]}"'), 1)
        T = T.replace('tabindex="-1">MES 9/11 Truth</a>', f'tabindex="-1">{esc(b0["title"])}</a>', 1)
        T = T.replace('class="site-brand-title" href="/' + hubs[0][0] + '">MES 9/11 Truth</a>', f'class="site-brand-title" href="/{hubs[0][0]}">{esc(b0["title"])}</a>', 1)
        T = T.replace('<p class="site-brand-tag">Videos, livestreams and research on 9/11.</p>', f'<p class="site-brand-tag">{esc(b0["tag"])}</p>', 1)
        T = re.sub(r'(<ul id="info-bar"[^>]*>)(.*?)(</ul>)', lambda m: m.group(1) + b0["infobar"].replace("\n        ", "\n        ") + m.group(3), T, count=1, flags=re.S)
    # ---- body
    T = re.sub(r'<div class="part-of">.*?</div>', f'<div class="part-of">Part of {part}</div>', T, count=1, flags=re.S)
    T = re.sub(r"<h1>.*?</h1>", f"<h1>{esc(title)}</h1>", T, count=1, flags=re.S)
    T = re.sub(r'<div class="page-subtitle">.*?</div>',
               f'<div class="page-subtitle">Video &middot; {M.nice_date(meta["created"])} &middot; mirrored from the '
               f'<a href="{peakd}" target="_blank" rel="noopener">Hive blockchain</a></div>', T, count=1, flags=re.S)
    T = re.sub(r"<article>.*?</article>", lambda m: "<article>\n" + art + "    </article>", T, count=1, flags=re.S)
    vj = M.video_js(speak, yt, "videoEmbed", "pVideo") if (speak or yt) else ""
    T, n = re.subn(r"<script>\s*// cw-video:.*?</script>", lambda m: vj, T, count=1, flags=re.S)
    if n != 1:
        raise SystemExit("reference page: cw-video script not found")
    if "'mes/grpqbovi'" in T or 'canonical" href="https://mes.fm/911truth-33' in T or 'content="mes/grpqbovi"' in T:
        raise SystemExit(f"{page['slug']}: leftover from the reference page")
    i = T.index("</style>")
    T = T[:i] + CSS + T[i:]
    T = fix_hash(T)
    return T


CSS = """
    /* build_hive_mirrors.py */
    .hive-notes img { max-width: 100%; height: auto; border-radius: 4px; display: block; margin: 0.8em 0; }
    .hive-notes td img, .hive-notes th img { display: inline-block; margin: 0.2em; }
    .hive-notes table { display: block; max-width: 100%; overflow-x: auto; }
    .hive-notes blockquote { margin: 1em 0; padding: 0.4em 1em; border-left: 4px solid #277bb6; background: rgba(39,123,182,0.07); }
    body.dark .hive-notes blockquote { border-left-color: #6cb6f5; background: rgba(108,182,245,0.08); }
    .hive-notes iframe { max-width: 100%; }
    article a.ts-link { font-variant-numeric: tabular-nums; font-weight: 600; }
    article { overflow-wrap: anywhere; }
"""


def cards(pages, apply):
    """Point the hub cards at the mirrors: the post's link becomes ["Notes", mes.fm/<slug>], ["Hive", <post>]."""
    by_key = {p["hive"]: p["slug"] for p in pages}
    for hub in HUBS:
        f = os.path.join(MES, hub, "sections.mjs")
        t = open(f, encoding="utf-8").read()
        n = 0
        def rep(m):
            nonlocal n
            k = hive_key(m.group(2))
            if not k or k not in by_key:
                return m.group(0)
            n += 1
            return f'["Notes", "https://mes.fm/{by_key[k]}"], ["Hive", "{m.group(2)}"]'
        # only items that do not link a mes.fm page yet
        out = []
        for chunk in re.split(r"(?<=\})(?=\s*,?\s*\{ ?title:|\s*,\s*\n\s*\{)", t):
            if "https://mes.fm/" in chunk and re.search(r'\["[^"]+", "https://mes\.fm/', chunk):
                out.append(chunk); continue
            out.append(re.sub(r'\["([^"]+)", "(https://(?:peakd\.com|hive\.blog|ecency\.com|inleo\.io)/[^"]+)"\]', rep, chunk, count=1))
        new = "".join(out)
        if new != t:
            print(f"{hub}: {n} cards")
            if apply:
                open(f, "w", encoding="utf-8").write(new)


def main():
    args = sys.argv[1:]
    apply = "--apply" in args
    only = next((a.split("=", 1)[1].split(",") for a in args if a.startswith("--only=")), None)
    pages = json.load(open(os.path.join(SRC, "pages.json"), encoding="utf-8"))
    KEYMAP.update({p["hive"]: "https://mes.fm/" + p["slug"] for p in pages})
    if "--fetch" in args or "--refetch" in args:
        fetch(pages, "--refetch" in args)
        return
    if "--cards" in args:
        cards(pages, apply)
        return
    items = hub_items()
    for it in items:  # posts that already had a mes.fm mirror
        mes = next((u for _, u in it["links"] if u.startswith("https://mes.fm/")), "") or (it["href"] if "mes.fm/" in it["href"] else "")
        k = next((hive_key(u) for _, u in it["links"] if hive_key(u)), "")
        if mes and k:
            KEYMAP.setdefault(k, mes)
    by_key = {}
    for it in items:
        if it["href"] and "mes.fm" in it["href"]:
            continue
        k = next((hive_key(u) for _, u in it["links"] if hive_key(u)), "")
        if k:
            by_key.setdefault(k, []).append(it)
    brands = {h: brand(h) for h in HUBS}
    today = date.today().strftime("%B %-d, %Y")
    n = 0
    for p in pages:
        if only and p["slug"] not in only:
            continue
        its = by_key.get(p["hive"])
        if not its:
            print("not on any hub:", p["slug"]); continue
        # experiments first, so a post on Experiments and Physics is branded Experiments
        its.sort(key=lambda i: HUBS.index(i["hub"]))
        html_ = build(p, its, brands, today)
        out = os.path.join(MES, p["slug"], "index.html")
        old = open(out, encoding="utf-8").read() if os.path.exists(out) else None
        if old == html_:
            continue
        n += 1
        print(("update " if old else "new    ") + p["slug"])
        if apply:
            os.makedirs(os.path.dirname(out), exist_ok=True)
            open(out, "w", encoding="utf-8").write(html_)
    print(f"{n} page(s) {'written' if apply else 'would be written (dry run, --apply writes)'}")


if __name__ == "__main__":
    main()
