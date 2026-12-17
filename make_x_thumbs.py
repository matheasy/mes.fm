#!/usr/bin/env python3
"""Small picture thumbnails for mes.fm/x from the owner's X archive zip(s).

Reads data/tweets_media/<post id>-<key>.(jpg|png|mp4: a frame via ffmpeg) straight out of the zip (no unzipping; the parts are ~50 GB),
keeps the first picture of each post, writes mes.fm/x/thumbs/<post id>.webp (320 px wide, quality 70).
Then run `node tool_apps_src/x/import.js` (with --apply) so the posts get th: 1 and the page shows our copy.
Dry run by default; --apply writes. Usage: python3.14 make_x_thumbs.py ~/Downloads/twitter-...-part1.zip [--apply]
"""
import io, os, re, sys, zipfile
from PIL import Image
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'mes.fm', 'x', 'thumbs')
args = [a for a in sys.argv[1:] if not a.startswith('--')]
APPLY = '--apply' in sys.argv
RE = re.compile(r'(?:^|/)data/tweets_media/(\d{6,25})-[^/]+\.(jpe?g|png|mp4)$', re.I)
made = have = 0
for zp in args:
    z = zipfile.ZipFile(zp)
    best = {}
    for info in z.infolist():
        m = RE.search(info.filename)
        key = lambda i: (i.filename.lower().endswith('.mp4'), i.filename)   # a picture beats a video frame
        if m and (m.group(1) not in best or key(info) < key(best[m.group(1)])):
            best[m.group(1)] = info
    print(f'{os.path.basename(zp)}: pictures for {len(best)} posts')
    if APPLY: os.makedirs(OUT, exist_ok=True)
    for pid, info in best.items():
        dst = os.path.join(OUT, pid + '.webp')
        if os.path.exists(dst): have += 1; continue
        if not APPLY: made += 1; continue
        try:
            if info.filename.lower().endswith('.mp4'):   # first frame after 1 s (or the very first) via ffmpeg
                import subprocess, tempfile
                with tempfile.TemporaryDirectory() as td:
                    src = os.path.join(td, 'v.mp4'); open(src, 'wb').write(z.read(info)); png = os.path.join(td, 'f.png')
                    for ss in ('1', '0'):
                        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', ss, '-i', src, '-frames:v', '1', png], check=False)
                        if os.path.exists(png): break
                    im = Image.open(png); im.load()
            else:
                im = Image.open(io.BytesIO(z.read(info)))
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
            if im.width > 320: im = im.resize((320, max(1, round(im.height * 320 / im.width))), Image.LANCZOS)
            if im.height > 480: im = im.crop((0, 0, im.width, 480))
            im.save(dst, 'WEBP', quality=70, method=6); made += 1
        except Exception as e:
            print('  skip', info.filename, e)
print(('Made' if APPLY else 'Would make'), made, 'thumbnails;', have, 'already there.' + ('' if APPLY else ' Add --apply to write.'))
