#!/usr/bin/env python3
"""Print files of the MES Math Duel deck (54 cards, 63 x 88 mm). Not served: this folder is outside mes.fm/.

    python3.14 print/math-duel/make.py      # needs Google Chrome and PIL; rewrites everything below

  cards.pdf        54 pages, one per card in deck order, 69.35 x 94.35 mm = 63 x 88 mm + 3.175 mm (1/8 inch) bleed on every side
  back.pdf         the shared back, same size
  home-letter.pdf  to try it at home: nine cards a page on US Letter with cut lines, then a page of backs
  png/             the same cards as pictures, 819 x 1114 px at 300 dpi with bleed, for printers that take one picture per card
  deck.json        what is in the deck and how many of each (checked by tool_apps_src/math-duel-tests.js)
Text and shapes stay 3.175 mm or more inside the cut line. Colours are RGB. Cards 6 and 9 are underlined.
"""
import json
import pathlib
import shutil
import subprocess
import tempfile

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W, H, B = 63, 88, 3.175
FW, FH = W + 2 * B, H + 2 * B
PX, PY = 819, 1114
COL = [("blue", "#1d4ed8", '<circle cx="5" cy="5" r="4.4"/>'), ("red", "#b91c1c", '<path d="M5 .3 9.7 5 5 9.7 .3 5Z"/>'),
       ("green", "#15803d", '<path d="M5 .6 9.8 9.2H.2Z"/>'), ("orange", "#a04b00", '<rect x=".9" y=".9" width="8.2" height="8.2"/>')]
SPEC = [("sq", "x<sup>2</sup>", "Square", "Multiply one number by itself.<br>5 becomes 25"), ("rt", "&radic;x", "Root", "Take the square root of one number, if it comes out exactly.<br>9 becomes 3"),
        ("pw", "x<sup>y</sup>", "Power", "Raise one number to another.<br>2 and 5 become 2<sup>5</sup> = 32")]


def number(n, c):
    name, col, shape = COL[c]
    six = ' class="u"' if n in (6, 9) else ""
    corner = f'<b{six}>{n}</b><svg viewBox="0 0 10 10" fill="{col}">{shape}</svg>'
    return f'<div class="c num" style="color:{col}"><div class="k">{corner}</div><div class="big{" two" if n > 9 else ""}"><b{six}>{n}</b></div><div class="k r">{corner}</div></div>'


def special(s):
    k, face, name, how = s
    return f'<div class="c sp"><div class="k"><b>{face}</b></div><div class="big">{face}</div><h2>{name}</h2><p>{how}</p><div class="k r"><b>{face}</b></div></div>'


RULES = '''<div class="c ru"><h2>Make 24</h2>
<p>Turn up <b>four number cards</b>. Use each one exactly once, with + &minus; &times; &divide; and brackets, to make <b>24</b>.</p>
<p>See a way? Say <b>&ldquo;24!&rdquo;</b> and show it. Right: take the four cards. Wrong: sit out this hand.</p>
<p>Nobody sees it and all agree? Put the hand under the pack and turn up four new cards. About one hand in eight can&rsquo;t be done.</p>
<p>When the pack runs out, most cards wins.</p><p class="ex">3, 3, 8, 8 &rarr; 8 &divide; (3 &minus; 8 &divide; 3)</p></div>'''
POWER = '''<div class="c ru"><h2>Powers game</h2>
<p>Keep the 12 yellow cards in their own pile. Turn up one beside the four numbers. It <b>must be used once</b>, on a card or on a result along the way.</p>
<p><b>x<sup>2</sup></b> square a number<br><b>&radic;x</b> root, if it is exact<br><b>x<sup>y</sup></b> one number to the power of another</p>
<p><b>First games:</b> take out the 7s, 9s and 10s and skip the yellow cards.</p>
<p>Check any hand, or play free:</p><p class="ex">mes.fm/math-duel</p></div>'''
BACK = '''<div class="c ba"><div class="in"><div class="h"><strong>24</strong><span>MES MATH DUEL</span></div><div class="h r"><strong>24</strong><span>MES MATH DUEL</span></div></div></div>'''

deck = [dict(kind="number", n=n, colour=COL[c][0], copies=1, file=f"{COL[c][0]}-{n:02d}", html=number(n, c)) for c in range(4) for n in range(1, 11)]
deck += [dict(kind="special", sp=s[0], copies=4, file="special-" + s[2].lower(), html=special(s)) for s in SPEC]
deck += [dict(kind="rules", copies=1, file="rules-1", html=RULES), dict(kind="rules", copies=1, file="rules-2-powers", html=POWER)]

CSS = f'''*{{box-sizing:border-box;margin:0;padding:0}} html{{-webkit-print-color-adjust:exact;print-color-adjust:exact}} body{{font-family:Arial,Helvetica,sans-serif}}
.c{{position:relative;width:{FW}mm;height:{FH}mm;overflow:hidden;background:#fffdf8;font-size:4mm}}
.k{{position:absolute;left:{B + 4.5}mm;top:{B + 4.2}mm;width:9mm;text-align:center;line-height:1}} .k.r{{left:auto;top:auto;right:{B + 4.5}mm;bottom:{B + 4.2}mm;transform:rotate(180deg)}}
.k b{{display:block;font-size:7.4mm}} .k svg{{width:4mm;height:4mm;margin-top:1.4mm}} .u{{text-decoration:underline;text-decoration-thickness:.09em;text-underline-offset:.1em}}
.big{{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:44mm;line-height:1}} .big.two{{font-size:36mm;letter-spacing:-.04em}}
.sp{{background:#fbbf24;color:#2b1a00}} .sp .big{{font-size:25mm;bottom:26mm}} .sp sup{{font-size:.55em;line-height:0;vertical-align:.75em}}
.sp h2{{position:absolute;left:0;right:0;top:{B + 50}mm;text-align:center;font-size:7mm}} .sp p{{position:absolute;left:{B + 6}mm;right:{B + 6}mm;top:{B + 59}mm;text-align:center;font-size:3.5mm;line-height:1.35}}
.sp .k b{{font-size:5mm}} .sp .k.r{{bottom:{B + 4}mm}}
.ru{{padding:{B + 5}mm {B + 5.5}mm;color:#1f2430;line-height:1.3;font-size:3.1mm}} .ru h2{{font-size:6mm;color:#5b21b6;margin-bottom:1.5mm}} .ru p{{margin-bottom:1.5mm}} .ru sup{{font-size:.65em;line-height:0}}
.ru .ex{{text-align:center;font-weight:bold;font-size:3.7mm;background:#ede7fb;border-radius:1.5mm;padding:1.4mm 1mm;margin:0}}
.ba{{background:#4c1d95;color:#fff}} .ba .in{{position:absolute;inset:{B + 5}mm;border:.7mm solid #fbbf24;border-radius:3mm;background:repeating-linear-gradient(45deg,#5b21b6 0 2mm,#4c1d95 2mm 4mm)}}
.ba .h{{position:absolute;left:0;right:0;top:0;height:50%;text-align:center;padding-top:8mm}} .ba .h.r{{top:50%;transform:rotate(180deg)}} .ba strong{{display:block;font-size:20mm;line-height:1;color:#fbbf24}} .ba span{{display:block;font-size:3.6mm;font-weight:bold;letter-spacing:.12em;margin-top:1.5mm}}'''


def page(css, body):
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><title>MES Math Duel</title><style>{CSS}{css}</style></head><body>{body}</body></html>'


def chrome(tmp, name, html, *args):
    f = tmp / (name + ".html")
    f.write_text(html)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={tmp / 'profile'}", "--hide-scrollbars", *args, f.as_uri()], check=True, capture_output=True, timeout=90)


def main():
    tmp = pathlib.Path(tempfile.mkdtemp())
    one = f"@page{{size:{FW}mm {FH}mm;margin:0}} .c{{break-after:page}} .c:last-child{{break-after:auto}}"
    pdf = lambda n: ("--no-pdf-header-footer", f"--print-to-pdf={HERE / n}")
    every = [c["html"] for c in deck for _ in range(c["copies"])]
    chrome(tmp, "cards", page(one, "".join(every)), *pdf("cards.pdf"))
    chrome(tmp, "back", page(one, BACK), *pdf("back.pdf"))
    # home sheet: the card cut to 63 x 88 (bleed hidden), hairlines between
    cut = lambda h: f'<div class="t"><div style="margin:-{B}mm">{h}</div></div>'
    sheets = [every[i:i + 9] for i in range(0, 54, 9)] + [[BACK] * 9]
    chrome(tmp, "home", page(f"@page{{size:215.9mm 279.4mm;margin:0}} .s{{width:215.9mm;height:279mm;padding:7.5mm 0 0 13.4mm;display:grid;grid-template-columns:repeat(3,{W}mm);grid-auto-rows:{H}mm;break-after:page}} .s:last-child{{break-after:auto}} .t{{width:{W}mm;height:{H}mm;overflow:hidden;outline:.15mm solid #999}}",
                           "".join('<div class="s">' + "".join(map(cut, s)) + "</div>" for s in sheets)), *pdf("home-letter.pdf"))
    # pictures: one big screenshot, cut up
    pics = deck + [dict(file="back", html=BACK)]
    cols, z = 8, PX / (FW * 96 / 25.4)
    rows = -(-len(pics) // cols)
    cells = "".join(f'<div style="position:absolute;left:{i % cols * PX}px;top:{i // cols * PY}px;width:{PX}px;height:{PY}px;overflow:hidden;background:#fffdf8"><div style="zoom:{z * 1.0008}">{c["html"]}</div></div>' for i, c in enumerate(pics))
    chrome(tmp, "pics", page("", cells), f"--window-size={cols * PX},{rows * PY}", "--force-device-scale-factor=1", f"--screenshot={tmp / 'all.png'}")
    big = Image.open(tmp / "all.png").convert("RGB")
    assert big.size == (cols * PX, rows * PY), big.size
    shutil.rmtree(HERE / "png", ignore_errors=True)
    (HERE / "png").mkdir()
    for i, c in enumerate(pics):
        x, y = i % cols * PX, i // cols * PY
        big.crop((x, y, x + PX, y + PY)).quantize(128, dither=Image.Dither.NONE).save(HERE / "png" / (c["file"] + ".png"), dpi=(300, 300), optimize=True)
    (HERE / "deck.json").write_text(json.dumps([{k: v for k, v in c.items() if k != "html"} for c in deck], indent=1) + "\n")
    shutil.rmtree(tmp, ignore_errors=True)
    print(sum(c["copies"] for c in deck), "cards,", len(pics), "pictures")


main()
