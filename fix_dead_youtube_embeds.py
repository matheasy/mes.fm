#!/usr/bin/env python3
"""
fix_dead_youtube_embeds.py -- mirror pages whose video is gone from YouTube (removed, or not allowed to play elsewhere) AND from
3Speak: the player becomes Odysee, and Rumble / BitChute if Odysee does not answer (/edits 3ae6451a9c97, 2026-12-23).

The usual player (speak-video-hls) tries 3Speak and then YouTube, so on these pages it ended on YouTube's "Video unavailable".
To add a page: one line in PAGES. Idempotent; dry run by default, --apply writes. --check asks YouTube and 3Speak about every
mirror page and lists the ones that have neither left.
"""
import concurrent.futures as cf
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

SITE = Path(__file__).resolve().parent / "mes.fm"
# slug: [(kind, embed id, page address)], first = the player, the others = what is tried next
PAGES = {
    "911truth-7-controlled-opposition-alex-jones": [
        ("odysee", "@mes:8/911truth-part-7-how-controlled:8", "https://odysee.com/@mes:8/911truth-part-7-how-controlled:8"),
        ("rumble", "v24mrl4", "https://rumble.com/v278wbu-911truth-part-7-how-controlled-opposition-works-alex-jones-cali-dew-fires-f.html")],
    "911truth-2-official-narrative": [
        ("odysee", "@mes:8/911truth-part-2-official-government:c", "https://odysee.com/@mes:8/911truth-part-2-official-government:c"),
        ("bitchute", "cMTcGcds26CE", "https://www.bitchute.com/video/cMTcGcds26CE/")],
    "experiments-47-ping-pong-ball-water-vortex-vacuum": [
        ("odysee", "MESExperiments-47-Ball-Floats-Water-Vortex-Vacuum-Chamber:a8e40b87ff1e4cddf58d9e304fa205e3912f227b",
         "https://odysee.com/MESExperiments-47-Ball-Floats-Water-Vortex-Vacuum-Chamber:a8e40b87ff1e4cddf58d9e304fa205e3912f227b"),
        ("rumble", "v6l3dbu", "https://rumble.com/v6nba09-mesexperiments-47-ping-pong-ball-floats-in-a-water-vortex-when-inside-a-vac.html")],
    "pope-paul-vi-hall-fazzini-sculpture": [
        ("odysee", "@mes:8/pope-paul-vi-audience-hall-fazzini:7", "https://odysee.com/@mes:8/pope-paul-vi-audience-hall-fazzini:7"),
        ("bitchute", "W8J9it1kQdhk", "https://www.bitchute.com/video/W8J9it1kQdhk/")],
    "hutchison-vancouver-apartment-2007": [
        ("odysee", "@mes:8/Hutchison-Effect-Vancouver-2007:9", "https://odysee.com/@mes:8/Hutchison-Effect-Vancouver-2007:9"),
        ("rumble", "v4nqb0f", "https://rumble.com/v4qbi69-rare-footage-of-the-hutchison-effect-inside-johns-vancouver-apartment-2007.html")],
}

JS = r"""    // other-hosts player (fix_dead_youtube_embeds.py): this video is gone from YouTube and 3Speak, so the player is the first
    // of HOSTS that answers. An iframe never says that it failed, so Odysee is asked first whether it still has the video
    // (text/plain on purpose: with application/json the browser asks for permission first and Odysee refuses that).
    // Timestamp links (a.ts-link[data-t]) start the showing player at that time.
    (function () {
      var HOSTS = @@HOSTS@@;
      var embed = document.getElementById('videoEmbed');
      var video = document.getElementById('pVideo');
      if (!embed || !video) return;
      var cur = -1, frame = null, timer = null;
      var NAMES = { odysee: 'Odysee', rumble: 'Rumble', bitchute: 'BitChute' };
      function address(h, t) {
        if (h.kind === 'odysee') return 'https://odysee.com/$/embed/' + h.id + (t ? '?t=' + t + '&autoplay=true' : '');
        if (h.kind === 'rumble') return 'https://rumble.com/embed/' + h.id + '/' + (t ? '?start=' + t + '&autoplay=2' : '');
        return 'https://www.bitchute.com/embed/' + h.id + '/' + (t ? '?start=' + t : '');
      }
      function show(i, t) {
        if (i >= HOSTS.length) return;
        cur = i;
        var h = HOSTS[i], f = document.createElement('iframe');
        f.src = address(h, t);
        f.title = NAMES[h.kind] + ' video';
        f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
        f.allowFullscreen = true;
        clearTimeout(timer);
        timer = setTimeout(function () { if (frame === f) show(i + 1, t); }, 15000);
        f.addEventListener('load', function () { if (frame === f) clearTimeout(timer); });
        embed.replaceChild(f, frame || video);
        frame = f;
        var badge = embed.querySelector('.video-badge');
        if (badge) { badge.href = h.url; badge.innerHTML = 'View on ' + NAMES[h.kind] + ' &nearr;'; }
        embed.classList.remove('controls-hidden');
      }
      show(0);
      if (HOSTS[0].kind === 'odysee') {
        var uri = 'lbry://' + HOSTS[0].id.replace(/:/g, '#'), ctl = window.AbortController ? new AbortController() : null;
        var late = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
        fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=resolve', {
          method: 'POST', headers: { 'Content-Type': 'text/plain' }, signal: ctl ? ctl.signal : undefined,
          body: JSON.stringify({ jsonrpc: '2.0', method: 'resolve', params: { urls: [uri] }, id: 1 })
        }).then(function (r) { if (!r.ok) throw new Error('odysee'); return r.json(); })
          .then(function (d) { var c = d && d.result && d.result[uri]; if (!c || c.error) throw new Error('gone'); })
          .catch(function () { if (cur === 0) show(1); })
          .then(function () { clearTimeout(late); });
      }

      document.addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('a.ts-link[data-t]');
        if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        var y = embed.getBoundingClientRect().top + window.pageYOffset - 70;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        show(cur < 0 ? 0 : cur, parseInt(a.getAttribute('data-t'), 10) || 0);
      });
    })();
  </script>"""
OLD = re.compile(r"    // speak-video-hls \(build_math_article_mirrors\.py\).*?\n  </script>", re.S)
NEW = re.compile(r"    // other-hosts player \(fix_dead_youtube_embeds\.py\).*?\n  </script>", re.S)


def status(url):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=12).status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0


def check():
    rows = []
    for f in sorted(SITE.glob("*/index.html")):
        m = re.search(r"var SLUG = '([^']*)', YT_ID = '([^']*)'", f.read_text(encoding="utf-8", errors="ignore"))
        if m:
            rows.append((f.parent.name, m[1], m[2]))

    def one(r):
        yt = status("https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=" + r[2]) if r[2] else 404
        return r, yt, (status("https://play.3speak.tv/api/embed?v=" + r[1]) if r[1] else 404) if yt != 200 else None
    with cf.ThreadPoolExecutor(16) as ex:
        bad = [x for x in ex.map(one, rows) if x[1] != 200 and x[2] != 200]
    print(f"{len(rows)} pages with the 3Speak / YouTube player, {len(bad)} with neither:")
    for r, yt, sp in bad:
        print(" ", r[0], "youtube", r[2] or "-", yt, "| 3speak", r[1], sp)


def main():
    if "--check" in sys.argv:
        return check()
    for slug, hosts in PAGES.items():
        p = SITE / slug / "index.html"
        s = p.read_text(encoding="utf-8")
        js = JS.replace("@@HOSTS@@", json.dumps([dict(kind=k, id=i, url=u) for k, i, u in hosts]))
        rx = NEW if NEW.search(s) else OLD
        out, n = rx.subn(lambda m: js, s)
        if n != 1 or 'id="pVideo"' not in s or 'id="videoEmbed"' not in s:
            print("SKIPPED (player not found once)", slug, n)
            continue
        if out == s:
            print("up to date", slug)
        else:
            if "--apply" in sys.argv:
                p.write_text(out, encoding="utf-8")
            print("changed" if "--apply" in sys.argv else "would change", slug)


main()
