# define

- **MES Dictionary** (2026-10-27, `mes.fm/define`, blue `#1e5aa8`; card in `tools.html` "Text & Symbols"; tools sidebar + bottom ad).
  - **Build:** `build_tool_apps.py` from `tool_apps_src/define/` (`lib_from=["speedreader","pronounce"]`, `pre_js` site-search.js). `lib.js` = `MESDef`, pure; tests `node tool_apps_src/define-tests.js` (108 checks, recorded fixtures in `define/fixtures/`).
  - **Definitions:** Wiktionary REST `page/definition/<word>` (HTML parsed into text plus clickable words). The page wikitext (`action=parse&prop=wikitext&origin=*`) adds:
    - `{{lb}}` labels and `#: {{syn}}` / `{{ant}}` per meaning (matched to the REST meanings by text);
    - etymology (`etyTpl` renders der / inh / bor / m / cog / af / suffix, with a language-name table `LANG`);
    - forms from en-noun / en-verb (incl. `run<,,ran,run>`) / en-adj, and multi-line `{{col}}` derived and related terms;
    - IPA by accent, `{{audio}}` (Commons MP3 transcode URL from an MD5 of the file name) and translation tables.
    - dictionaryapi.dev is only the fallback (often 502).
  - **Pronunciation:** MES Pronounce's CMU shards (`MESPron.forms`).
  - **Actions:** Read aloud, Translate (`/translate?from=en&to=&q=`), Share (`?w=`; `/define/<word>` via the vercel rewrite), Fill window.
  - **Saved state** (localStorage `mes-define:v1`): saved words (backup / restore, `?list=` links), recent lookups, flashcards (boxes 0-5 at 1 / 2 / 4 / 8 / 16 days), quiz.
  - **Word of the day:** `WOTD` in lib.js (our own short meanings; a fixed step through the list by local date).
  - **"On MES" cards:** `mesPick()` on `MESSearch.search()`: whole word or stem in the title or description, calculators and tools first, at most one meme.
  - `track.js` drops its query.
  - **Art:** PIL placeholder logos until Grok art (`import_grok_art.py define --apply`, then bump the tools.html card `?v=`).
  - **Rebuild:** `build_tool_apps.py --only=define --apply` + `add_tool_page_controls` / `add_sidebar` / `add_bottom_ad` / `add_cross_links` (`git checkout` the churn).
