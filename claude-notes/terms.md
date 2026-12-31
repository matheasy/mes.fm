# terms

- **Terms of Use** (2026-12-29, finished and linked 2026-12-30 on the owner's "Finish and link it", `mes.fm/terms.html`, /edits b3d4286c88f2) -- plain-language page in the shell of `privacy-policy.html`; hand-edited, no generator. No ads, comments, ratings or sidebar.
  - **Owner's decisions filled in 2026-12-30** (/edits 9f72cd0b97fd): run by Mathiew Estepho; law "Canada" plus "the law of the province MES is run from" (no province named: still to ask the owner); no postal address on the page unless one is required; age 13+ for posting, paying and AI, said plainly that nobody checks (the owner left it to us); no refunds beyond the draft's promise; liability cap = what was paid in the last 12 months. No yellow marks are left.
  - Facts it leans on: shop.mes.fm sells through Fourthwall, Inc. (its own terms say so); `LICENSE` = code MIT, content all rights reserved; ad-free and MES AI prices as on those pages; the privacy policy.
  - **Linked** after "Privacy Policy" in the shared footer by `update_footer_terms_link.py` (`--core` = templates, generators, home, contact, privacy, terms; without it every page; idempotent, dry-run by default). Also in the privacy policy, `llms.txt` and `/site-index`.
  - When a rule changes, change the "last updated" line; a big change also gets a note on the site (section 15 promises it).
