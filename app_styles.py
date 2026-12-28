"""Shared by the MES apps' build-www.py: the two <style> blocks an app takes from a built tool page, found by what is in them.

own_css(html) -> (reset, own): the site's reset, and the page's own block (tool shell + _shared.css + app.css + dark rules).
Other blocks (sidebar, App Store pills) are web-only and left out. Stops the build when a block is missing or doubtful: MES Upscale
1.0 went to both stores without its own CSS, because a CSS comment said "<body>" and the page was cut there, in the middle of
the block. So never cut a page at the text "<body" before reading its styles.
"""
import re

STYLE = re.compile(r"<style[^>]*>(.*?)</style>", re.S)
RESET = "html, body, div, span, applet, object, iframe"


def own_css(html, rid=None):
    """rid = id of the tool block (<div class="tu ..." id="...">); found by itself when left out."""
    if rid is None:
        m = re.search(r'<div class="tu(?: [^"]*)?" id="(\w+)"', html)
        if not m:
            raise SystemExit('app_styles: no <div class="tu" id="..."> in the page')
        rid = m.group(1)
    blocks = STYLE.findall(html)
    reset = [b for b in blocks if b.lstrip().startswith(RESET)]
    own = [b for b in blocks if re.search(r"\.tu\s*\{", b) and re.search(r"#%s\b" % re.escape(rid), b)]
    if len(reset) != 1 or len(own) != 1:
        raise SystemExit("app_styles: expected 1 reset block and 1 block with the page's own CSS (.tu and #%s), found %d and %d. "
                         "The app would look broken: check the <style> blocks of the page." % (rid, len(reset), len(own)))
    return reset[0], own[0]


def page_css(html, rid=None):
    return "\n".join(own_css(html, rid))
