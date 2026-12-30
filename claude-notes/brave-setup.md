# brave-setup

- **MES Setup for Brave** (2026-12-29, `mes.fm/brave-setup`, orange `#c2410c`; short links `/brave`, `/debloat-brave`; card in `tools.html`; linked from `/browser` and `/fav`) -- the owner asked about making an own browser; the advice he took was: no browser of our own, a page that shows how to switch off Brave's extras plus our extensions, and `/fav` for bookmarks. Tests: `node tool_apps_src/brave-setup-tests.js`. Build: `python3 build_tool_apps.py --only=brave-setup --apply`.
  - `lib.js` = the steps (`p` = part of the drawn window that goes away, `+x` = part that appears) and `make(os, ids, undo)` for the "completely off" part (Windows .reg, Mac Terminal lines, Linux JSON). Undo removes only our own values, never the whole policy key, so a company's rules stay.
  - Names come from Brave's help pages (articles 38305898674957 and 360039248271) and the menus of Brave 157.1.99. The help site refuses automated fetches (403); it opens in the Browser pane. Recheck the names when Brave changes, then update the date and version on the page.
  - The policy files were NOT run on any computer. The Leo and Web Discovery menu places were taken from Brave's menu words, not clicked through.
  - Ticks: localStorage `mes-brave:v1`. The page can't read or change the real browser. Logo drawn with PIL (`/usr/bin/python3` has it, Homebrew's python does not); AI art can replace it.
