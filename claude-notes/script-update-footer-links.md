# script-update-footer-links

- `update_footer_links.py` — site-wide footer tweak: the bottom-row "MES Links" title link becomes "MES.fm" (→
  `https://mes.fm`), and the company name in the copyright line is plain text instead of a link. Patches every
  `*.html` (and `build.mjs` template) with the shared `<div id="footer">`; idempotent.
