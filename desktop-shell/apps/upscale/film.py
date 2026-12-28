# film.py <folder of film.js> <out.mp4>: puts the line of text under each frame and joins them
import json, sys, os, subprocess
from PIL import Image, ImageDraw, ImageFont
F, out = sys.argv[1:3]; L = json.load(open(F + '/list.json')); font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 19)
w, h = Image.open(f'{F}/{L[0][0]}').size; W = 1280; H = round(h * W / w); bars = {}
for c in {x[2] for x in L}:
    b = Image.new('RGB', (W, 60), '#111827'); d = ImageDraw.Draw(b); words, lines = c.split(), ['']
    for x in words:
        if d.textlength((lines[-1] + ' ' + x).strip(), font) > W - 40: lines.append('')
        lines[-1] = (lines[-1] + ' ' + x).strip()
    for i, l in enumerate(lines[:2]): d.text((W / 2, 30 + (i - (min(len(lines), 2) - 1) / 2) * 25), l, '#ffffff', font, 'mm')
    bars[c] = b
fps, T0 = 15, L[0][1]; N = int((L[-1][1] - T0) / 1000 * fps) + 1; H2 = (H + 60) // 2 * 2
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H2}', '-r', str(fps), '-i', '-', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '23', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
k = -1; i = 0; raw = b''
for f in range(N):
    t = T0 + f * 1000 / fps
    while i + 1 < len(L) and L[i + 1][1] <= t: i += 1
    if i != k: im = Image.new('RGB', (W, H2)); im.paste(Image.open(f'{F}/{L[i][0]}').convert('RGB').resize((W, H)), (0, 0)); im.paste(bars[L[i][2]], (0, H)); raw = im.tobytes(); k = i
    p.stdin.write(raw)
p.stdin.close(); p.wait(); print(round(N / fps), 's', os.path.getsize(out))
