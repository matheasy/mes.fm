# nancy-articles

- `build_nancy_physics_article.py` — builds `mes.fm/hutchison-nancy-physics-system` (2026-09-30): Nancy Hutchison's 46-page report
  "John Hutchison and the Physics of the System" (Final Draft 7) as a long article, listed first in the `articles` section of
  `mes.fm/hutchison/sections.mjs` (so on `mes.fm/hutchison-articles`, renamed from `/articles` 2026-10-07, which 308s there; the hub's own `img/articles-icon.jpg` tile was deliberately left alone).
  Shell = a copy of `vector-functions-problems-plus/index.html` (Jump-to sidebar + mobile "Jump to section", Collapse All, per-chapter folds)
  re-branded MES Hutchison Effect like `hutchison-cancer-treatment`; no sidebar ad column (Jump-to pages are excluded from
  `add_sidebar_math.py`). Chapters: About This Draft, Part One/Two/Three, Appendix A (top-level folds); every numbered section
  is a sub-fold listed in Jump to (`#s7`, `#s17-3`, ... are also deep-link ids; Jump-to links and `§6.2.2` cross-references unfold
  whatever they target). The body is `nancy_physics_src/content.html` + `toc.json`, generated from the PDF by
  `nancy_physics_src/pdf_to_content.py` (needs `pip install pymupdf pillow`; roles recovered from fonts: Carlito-Bold sizes = headings,
  DejaVuSerif = display equation, filled rectangles = callouts, Symbol = bullets; also exports the report's two figures to
  `hutchison-nancy-physics-system/img/`). Equations are MathJax 4 (jsDelivr, `displayOverflow: linebreak` so long arrow chains wrap
  on phones instead of scrolling): plain word chains are converted automatically, anything with subscripts/Greek/functions has a
  hand-checked TeX entry in `nancy_physics_src/equations.py` (the converter stops and names any that is missing; `1420 MHz = Hydrogen_Form`
  is the one the text says must NOT be written, so it gets a red "not to be written" accent). Never hand-edit the generated page: edit the
  sources, re-run `pdf_to_content.py` then `python3 build_nancy_physics_article.py --apply`. After adding/changing it re-run
  `build_sitemap.py` and `build_search_index.py`. The card thumbnail/og:image is `img/physics-of-the-system.jpg` (top of figure 1, 1200x630);
  `mes.fm/hutchison/link-meta.json` has its entry seeded by hand because the build can't scrape a page that isn't deployed yet.

- **Imagining Motion** (2026-10-26, `mes.fm/imagining-motion`): Nancy Hutchison's conversation excerpt for John ("Imagining Motion: Pain, Cancer, RETURN, and Volition") as a Jump-to article, built by `build_nancy_imagining_motion_article.py --apply` (a clone of the TURN, RETURN builder: shell = the built Nancy physics report) from `nancy_imagining_motion_src/content.html` (hand-converted from the PDF, wording unchanged; arrow chains are `<div class="chain">`, one step per line). The PDF is hosted beside it (`imagining-motion/imagining-motion.pdf`, Author metadata set to Nancy Hutchison). Picture = the owner's image (`img/imagining-motion.jpg`, share `img/imagining-motion-share.jpg`); it is first on `/nancy` and the /nancy hub tile `img/nancy-icon.jpg` is now a crop of it (`iconVersion` 2). Same day: the Open-in switch gained a **PDF** site (`shared/link-pref.mjs`, matches `mes.fm/<slug>-pdf` and `.pdf` URLs, tested before the other sites, caption "View the PDF"), used for one-card-per-book on `/911-andrew-johnson-books`; `/911spooks` has a books tile. Grok art imported for hutchison-effect-simulator, docx, pronounce and nba-picks (the docx / nba icons had a dark border: re-cropped to their coloured tile).

- **Nancy articles:** the three Nancy Hutchison articles have the jump-aside rail (`jump-aside.js` FAMILY "hutchison"; the builders end with `with_jump_aside()`). Run the Nancy builders with python3.14 (the system 3.9 can't parse them).
