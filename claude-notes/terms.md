# terms

- **Terms of Use, DRAFT** (2026-12-29, `mes.fm/terms.html`, /edits b3d4286c88f2) -- plain-language draft in the shell of `privacy-policy.html`; hand-edited, no generator. `noindex`, a "Draft, not in force" box, no ads, comments, ratings or sidebar, linked from nowhere, left out of the sitemap, search and `/site-index` (`build_site_index.py` skips it only while it is noindex).
  - Yellow "to decide" marks = the owner's open questions (in his `claude-advice` list): who runs MES, minimum age, refunds, liability, country / law, postal address.
  - Facts it leans on: shop.mes.fm sells through Fourthwall, Inc. (its own terms say so); `LICENSE` = code MIT, content all rights reserved; ad-free and MES AI prices as on those pages; the privacy policy.
  - To publish: settle the marks, remove the draft box, the date line's "Draft" and the robots tag, add `/terms` links to the footer (`update_footer_apps_links.py` shows how the footer is changed) and rebuild the sitemap.
