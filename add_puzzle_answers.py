#!/usr/bin/env python3
"""Add a folded "Show the answer" box (and "Show a hint" where the puzzle has one)
to every mes.fm/puzzles/<slug>.html page, just above the Comments bar.

Why (/edits 361c22b67f10, from the old-comments review 0b17b3f03e87): readers like
posting their answers in the comments, and trick puzzles (find-the-hidden-8) made
some readers leave angry when they could not find the answer. The box invites them
to post their own answer in Comments first, then lets them check it in place.

The answer is the solution picture from the puzzle's own solution.html (every
puzzle's solution is a picture). It is not downloaded until the box is opened
(data-pz-src -> src on the first click), so readers who never open it don't load
it and image search doesn't pair it with the puzzle page. A puzzle whose solution
picture can't be found gets a link to its solution page instead.

The bars are the site's own `hide-div-button button` bars (outlined while folded,
filled while open, dark mode from display-controls.js), toggled by main.js's
generic .hide-div-button handler; the small inline script only loads the picture
and swaps the "Show" / "Hide" words.

Hints: the ones the puzzles already give in their description, in HINTS below.
find-the-hidden-8 keeps its own PUZZLE-HINT fold under the picture, so no second hint.

Marker-delimited (PUZZLE-ANSWER), so a re-run replaces the block in place:
idempotent. Dry-runs by default (-v lists pages), --apply writes. --remove strips it.
"""
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mes.fm", "puzzles")

HINTS = {
    "can-you-solve-for-n": "Try to get it in the form of a quadratic equation.",
    "connect-the-dots-puzzle": "Think outside the box ;)",
    "counting-triangles-puzzle": "Don't forget the large triangle!",
    "dark-coin-riddle": "The solution is very simple and depends on the fact that if a pile has N coins facing silver side up, then the remaining coins are gold side up, and vice versa.",
    "einsteins-riddle": "Make a 5x5 table with house number vs house information to help organize your investigation.",
    "hardest-easy-geometry-problem": "If you try to solve it using basic elementary methods, you will be stuck for a while. Try adding an extra isosceles triangle...",
    "how-many-squares-puzzle": "Remember to include the large square encompassing all the smaller squares!",
}

START, END = "<!-- PUZZLE-ANSWER -->", "<!-- /PUZZLE-ANSWER -->"
BLOCK_RE = re.compile(r"\n?" + re.escape(START) + r".*?" + re.escape(END) + r"\n?", re.S)

CSS = (
    "<style>"
    ".pz-ans{margin:1.2em 0 0.4em}"
    ".pz-ans-note{margin:0 0 0.2em;text-align:center;font-size:0.95em;color:#555}"
    "body.dark-mode .pz-ans-note{color:#c8c8c8}"
    ".pz-ans .hide-div-button{width:100%;box-sizing:border-box;min-height:44px;display:flex;align-items:center;justify-content:center;font-weight:600}"
    ".pz-ans-body{margin:0.2em 0 0.9em}"
    ".pz-ans-body p{margin:0.5em 0;line-height:1.5}"
    ".pz-ans-hint{padding:0.7em 0.9em;border:1px solid #c9d3e6;border-radius:0.5em;background:#f5f8fd}"
    "body.dark-mode .pz-ans-hint{border-color:#3a4a63;background:#1d2533;color:#e6e6e6}"
    ".pz-ans-link{text-align:center}"
    "</style>"
)

SCRIPT = (
    "<script>(function(){var b=document.querySelectorAll('.pz-ans .hide-div-button');"
    "for(var i=0;i<b.length;i++){b[i].addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();this.click();}});b[i].addEventListener('click',function(){var t=this,box=t.nextElementSibling;"
    "setTimeout(function(){var open=t.classList.contains('selected');"
    "if(!t.getAttribute('data-show'))t.setAttribute('data-show',t.textContent);t.textContent=t.getAttribute(open?'data-hide':'data-show');"
    "if(open&&box){var im=box.querySelectorAll('img[data-pz-src]');for(var j=0;j<im.length;j++){im[j].src=im[j].getAttribute('data-pz-src');im[j].removeAttribute('data-pz-src');}}},0);});}})();</script>"
)


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def bar(show, hide):
    return '<div class="hide-div-button button" role="button" tabindex="0" data-hide="%s">%s</div>' % (hide, show)


def solution_img(slug):
    p = os.path.join(ROOT, slug, "solution.html")
    if not os.path.exists(p):
        return None, None
    t = open(p, encoding="utf-8").read()
    m = re.search(r'<img class="single-img[^"]*"[^>]*?data-src="([^"]+)"[^>]*?alt="([^"]*)"', t)
    if not m:
        return None, None
    src = re.sub(r"^https://mes\.fm", "", m.group(1))
    if not os.path.exists(os.path.join(ROOT, "..", src.lstrip("/"))):
        return None, None
    return src, m.group(2)


def block(slug, title):
    src, alt = solution_img(slug)
    parts = [START, '<div class="pz-ans">', CSS,
             '<p class="pz-ans-note">Think you\'ve solved it? Post your answer in the Comments below first, then check it here.</p>']
    hint = HINTS.get(slug)
    if hint:
        parts.append(bar("Show a hint", "Hide the hint"))
        parts.append('<div class="hide pz-ans-body"><p class="pz-ans-hint"><b>Hint:</b> %s</p></div>' % esc(hint))
    parts.append(bar("Show the answer", "Hide the answer"))
    sol = "/puzzles/%s/solution" % slug
    if src:
        parts.append('<div class="hide pz-ans-body"><img class="single-img" width="692" height="auto" data-pz-src="%s" alt="%s">'
                     '<p class="pz-ans-link"><a class="link" href="%s">Open the solution page</a></p></div>' % (src, esc(alt or title + " (SOLUTION)"), sol))
    else:
        parts.append('<div class="hide pz-ans-body"><p class="pz-ans-link">The answer is on the <a class="link" href="%s">solution page</a>.</p></div>' % sol)
    parts.append("</div>" + SCRIPT)
    parts.append(END)
    return "\n".join(parts) + "\n"


def main():
    apply_ = "--apply" in sys.argv
    remove = "--remove" in sys.argv
    verbose = "-v" in sys.argv
    changed = skipped = 0
    for name in sorted(os.listdir(ROOT)):
        if not name.endswith(".html") or re.match(r"^\d+\.html$", name):
            continue
        slug = name[:-5]
        path = os.path.join(ROOT, name)
        t = open(path, encoding="utf-8").read()
        new = BLOCK_RE.sub("", t)
        if not remove:
            m = re.search(r'<h1 class="page-title">(.*?)</h1>', new, re.S)
            title = re.sub(r"<[^>]+>", "", m.group(1)).strip() if m else slug
            i = new.find('<div id="comments-button"')
            if i < 0:
                skipped += 1
                print("skip (no Comments bar):", name)
                continue
            new = new[:i] + "\n" + block(slug, title) + new[i:]
        if new != t:
            changed += 1
            if verbose:
                print(("would update" if not apply_ else "updated"), name, "(hint)" if slug in HINTS else "")
            if apply_:
                open(path, "w", encoding="utf-8").write(new)
    print("%d page(s) %s, %d skipped%s" % (changed, "changed" if apply_ else "to change", skipped,
                                            "" if apply_ else " (dry run; --apply writes)"))


if __name__ == "__main__":
    main()
