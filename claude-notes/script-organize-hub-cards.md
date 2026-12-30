# script-organize-hub-cards

- `organize_hub_cards.py` — organises the card hubs `calculators.html` and `tools.html` into categories with a search
  box: cards are grouped by the `PAGES` table (calculators: School & Grades, Money & Finance, Everyday Math & Health,
  Science & Fun; tools: Text & Symbols, Time & Focus, Media & Web, Sky & Space), sorted A-Z inside a category, and emitted
  as one `<section class="hub-cat">` (heading + its own `.tbl` grid) per category under a search input and category chips
  (with counts). `main_js/hub-filter.js` filters live (every word must match title + description; `#<category>` in the URL
  preselects a chip; Esc clears). A **★ Popular** section (4 cards, duplicates) comes first, from the `popular` list in `PAGES` — picked from mes.fm/stats (`curl "https://mes.fm/api/stats?range=30d"`): Grade, Percentage, Weighted Average, GPA; Timer, Speed Reader, Moon, Emoji. The 4th card carries `hub-pop-extra` and is hidden from 900px up (three-column grid) so both the 2-column and 3-column layouts fill their rows with no hole — it shows only on the plain overview (hidden while searching or on another chip) so a search never lists a card twice; re-check the stats occasionally. **To add a calculator or tool:** put its `<td class="calc-container">` card anywhere in
  the page's last table, add its slug to the right category in `PAGES` (unmapped cards land in a trailing "More" section
  and are reported) and re-run. Idempotent; **dry-runs by default, `--apply` writes.**
- **Translated pages last** (2026-12-29, /edits 8119901f3946): `card_order()` sorts A-Z but puts cards whose page has an `<html lang>` other than English after the English ones (`translated()`; `build_all_apps.py` imports it for `/all`, `/games`, `/simulators`). Nothing to list by hand. `gradecalculator/br.html` says `lang="es"` although it is Portuguese (still counts as translated).
