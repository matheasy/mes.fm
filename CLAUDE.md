# CLAUDE.md

Guidance for Claude Code in this repository. **Keep this file short** (every session and helper loads all of it).
Details about one tool, page or script live in `claude-notes/<name>.md` and are read only when you work on that thing.

## Read the notes first

- Before changing a page, tool, app or script, read its notes: `claude-notes/<slug>.md`, or
  `grep -il "<page slug or script name>" claude-notes/*.md` (`claude-notes/INDEX.md` lists every file). They hold the
  design decisions, the test command, the build command and the traps already hit. Read only the files you need.
- After building or changing something, write what is not obvious from the code into **that tool's notes file** (new tool =
  new file `claude-notes/<slug>.md`, starting with `# <slug>` and a `- **Title** (date, ...)` bullet). Never add tool notes
  to this file. Only a rule that applies to the whole site belongs here, in one line. The pre-commit hook rebuilds the index.
- Files worth knowing: `building-tool-pages.md` (rebuild follow-ups), `hubs.md` + `hubs-build-mjs.md` (hub pages with a
  `build.mjs`), `script-<name>.md` (one per repo-wide script), and the shared parts of pages: `shared-page-scripts.md`
  (search, ratings, bug reports, date / time boxes, voice, grips, searchable selects, key names), `shared-simulator-stage.md`
  (View bar, Fill window, controls panel), `shared-calculator-layout.md` (dashboard, number steps), `shared-sidebar.md`,
  `shared-header-and-width.md`, `shared-cloud-files.md`, `shared-hive-login.md`, `shared-mobile-apps.md`,
  `shared-jump-to.md`, `rounds.md` (older mixed notes and general gotchas).

## What this repository is

Static websites for `mes.fm`. Almost everything is in `mes.fm/` (one folder = one page, `mes.fm/<slug>/index.html`), served
as plain HTML / JS / CSS by Vercel, with small functions in `mes.fm/api/`. The other `*.mes.fm/` folders are the old
subdomains: redirects only, not connected to Git on purpose. `*-app/` = Capacitor phone apps, `*-desktop/` = Electron apps,
both built from the web pages by their own `build-www.py`. There is no bundler, package manager or CI: do not add one.

- The site came from an HTTrack mirror. `_http_` / `_https_` folders and mirror comments are expected: leave them alone.
- `mes.fm/vercel.json` holds redirects, rewrites and headers. Pushing `main` deploys (the owner pushes with GitHub Desktop).
  `cleanUrls` is on: no `.html` and no trailing slash in links, page-local assets need root-relative paths (`/slug/img/x.png`).
  Vercel is case-sensitive about file names, macOS is not. Vercel allows 2,048 routes: add a short link as one line, near the
  limit run `compact_redirects.py`.
- `mes.fm/main_js/` = scripts shared by all pages, `mes.fm/shared/` = modules shared by the hub generators.

## Tool pages (calculators, tools, games, simulators)

- Source in `tool_apps_src/<slug>/` (`content.html`, `app.js`, `app.css`, optional pure `lib.js`), one `APPS` entry in
  `build_tool_apps.py`. **Never hand-edit the built page.** Build: `python3 build_tool_apps.py --only=<slug> --apply`
  (runs the follow-ups that add the floating bar, dark theme, sidebar and bottom ad). Bump `js_v` whenever a script changes
  (on every page that shares the script). Then check the built page has `compact-nav`, `TOOL-DARK` and, where it should,
  `MES-ASIDE` / `MES-BOTTOM-AD`.
- Tests are `node tool_apps_src/<slug>-tests.js`; run them after touching `lib.js`. A `lib.js` with a copy in `mes.fm/api/_*.js`
  must stay byte-identical (`cp` it; the tests check).
- New tool: register it in `add_tool_page_controls.py` (TOOLS), `add_sidebar.py` (tools collection), `add_bottom_ad.py`,
  `add_cross_links.py`, `build_search_index.py`, `organize_hub_cards.py`; put a card in `tools.html` or `calculators.html`;
  add short links in `vercel.json`; then run `organize_hub_cards.py --apply`, `build_sitemap.py`, `build_search_index.py`,
  `build_rating_pages.py --apply`, `build_aside_recs.py --apply`, `build_site_index.py --apply`,
  `build_redirects_index.py --apply`, `build_links_page.py`.
- **Dark mode:** colours are custom properties restated under `html body.dark-mode #<id>.<class>`. The generated TOOL-DARK block
  rewrites literal colours and beats plain class rules, so hand-written dark rules need the id prefix. The site's reset paints
  div / span / p `#333`. Check every text node in dark mode (the owner uses it).
- **Every page** gets: Standard | Wide | Theatre, Fill window as well as Full screen (`main_js/panel-view.js` or
  `stage-ctl.js`), a layout that works on a 375px phone and on a phone held sideways, a search box on any list of 10+
  choices, a visual and interactive way in, plain-language text. Overlays and toasts must sit inside the element that fills
  the window.
- **Keys:** never use MES Screenshot's (Cmd+Shift+S, Cmd/Ctrl+Alt + A S W R M). Save = Cmd/Ctrl+S, Save as = Cmd/Ctrl+Alt+Shift+S (`shared-page-scripts.md`).
- Pages that put private input in the address must be in `main_js/track.js`'s query-dropping list.

## Hub and article pages

- Pages with a `build.mjs` (911, hutchison, conspiracy, science, math, livestreams, bg, mh370 ...) are generated: edit
  `sections.mjs` / `build.mjs`, newest item first, `npm run build`, then **diff before accepting**: a rebuild can drop patches
  that repo-wide scripts made to the output. `git checkout` a `link-meta.json` that only churned. Read `hubs-build-mjs.md`.
- A new mirror needs a build in its hub and its parent hubs; `python3 check_hub_all.py` names what is missing. Before mirroring
  a Hive post, `git grep` its permlink and tell the owner if a page already exists. Never rename a live address.
- Never iframe 3Speak's player; ads stay off the graphic 9/11 clips and contact / privacy / donate pages.

## Repo-wide scripts

Python scripts at the root (`python3 <script>.py`) are the way to fix something on many pages; prefer them to hand edits.
Nearly all dry-run by default and write with `--apply`; read the report. When something is broken on one page, check whether
the same thing is broken on its siblings, templates (`tool_page_template.html`, `hive_mirror_template.html`,
`math_qa_mirror_template.html`, `cubic-formula/child-template.html`) and generators.

## Working in this tree

- Other sessions may share this checkout. Stage only your own paths and commit with `git commit -m "..." -- <paths>`; never
  `git add -A`, and never `git checkout` files another session is changing. Commit hand edits before running clean-ups.
- Write full, descriptive commit messages. Do not push: the owner does.
- Local preview: `python3 -m http.server 8430 --bind 127.0.0.1` in `mes.fm/` from Bash in the background, then the Browser
  pane (`preview_start {name}` cannot read ~/Documents). There is no `/api` locally: most pages have a stand-in there or with
  `?mock=1`. `requestAnimationFrame` does not run in a hidden pane; most tools expose a debug object on `window` for that.
- Never publish secrets: this repository is public. Keys live in Vercel as plain project-level variables (shared ones do not
  reach the functions on this account).
- The owner's request list is https://mes.fm/edits (`claude-notes/edits.md` says how to read and update it with curl; the queue
  = open items with `qo`, in that order). Advice for the owner also goes there, in the list `claude-advice`.
