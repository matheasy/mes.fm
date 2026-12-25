# app-bundles

- **One generator for apps that hold many tools** (2026-12-24, `app-bundles/`). First bundle: MES Simulators (`fm.mes.simulators`, 55 tools). It takes built pages (`mes.fm/<slug>/`) and makes one app out of them: a start page (search, groups, favourites, recently used), one tool at a time in its own document, libraries packed once, shared light / dark and text size. The same config feeds the phone shell (Capacitor, `<key>-app/`) and `desktop-shell/` (Mac, Windows).

## The next bundle, step by step

1. **Config:** copy `app-bundles/simulators/bundle.json` to `app-bundles/<key>/bundle.json`: `key` (a-z only), `name` ("MES ..."), `id` (`fm.mes.<key>`), `version`, `build`, `ios_id` (once it exists), colours `color` / `bar` / `bard` (bar in dark mode), `nouns`, `groups` (title + slugs), `others` (tools with an app of their own: shown as a link), `left_out` (slug: reason). Every slug needs a card on `/all`: name, sentence and icon come from there.
2. **Try it:** `python3.14 app-bundles/bundle.py <key>` -> `app-bundles/out/<key>/` (python3 has no PIL). It stops when a file is missing or advertising / counting code is left, and lists what is still loaded from the internet. Libraries from a CDN: add them to `VENDOR` in bundle.py (or `VENDOR` in the bundle's own `patches.py`).
3. **What only makes sense on the website** goes into `app-bundles/<key>/patches.py`: `PATCH = {slug: {html: [(old, new)], js: [...], css: "...", cut: ['<div class="..."']}}`. A change whose old text is gone stops the build.
4. **Check every tool:** `for i in 1 2 3; do node app-bundles/check.mjs <key> --part=$i/9 --jobs=3 & done; wait`, then 4 5 6 and 7 8 9 (about 2 minutes for 55 tools; a run is stopped after 80 s; add `--desktop` after `bundle.py <key> --desktop`). Upright, dark and sideways: errors, missing files, internet requests, overflow, faint text, empty picture, how much of the screen the picture gets sideways, Back, every control used once, sound. A tool that fails is tried again alone. Look at the pictures in `out/check-<key>/` too. `--only=slug --probe='return ...'` looks at something in the page. Accepted messages: `check-ok.json`.
   A real fault is fixed in `tool_apps_src/<slug>/` (then `build_tool_apps.py --only=a,b,c --apply` once for all), not in the bundle.
5. **Icon:** a square picture without rounded corners, 1024 px, as `app-bundles/<key>/icon.png`. For the computer: `python3.14 desktop-shell/icon.py <key> app-bundles/<key>/icon.png`.
6. **Phone:** `python3.14 app-bundles/phone.py <key> --new` makes `<key>-app/` from `text-app/` (no file types, photo permission text, colours). Then `cd <key>-app && npm ci && npx capacitor-assets generate && npx cap sync`. Later only `python3 build-www.py && npx cap sync`. Raise `build` in bundle.json for every upload; phone.py writes it into both projects. `www/` is not in Git.
7. **Mac and Windows:** `desktop-shell/apps/<key>/app.json` with `"bundle": "<key>", "docs": "bundle", "types": []`, `noun` / `plural`; `test.js` = one line (`../../test/bundle-test.js`); then `release.sh <key>` as for the other apps (`desktop-shell.md`).
8. **Links:** `python3 build_app_registry.py --apply`, then `node app-bundles/test-registry.mjs`.

## How it works

- Folders in the app are the same as on the website, so page scripts run unchanged. `boot.js` changes the address from `/orbit-simulator/index.html` to `/orbit-simulator`; if the web view restarts there it gets the start page, which sends it on.
- `web/boot.js` (first script): address, look, text size, and a stand-in for the full screen of a browser, which web views do not have (`.ba-fs`; `:fullscreen` in styles is rewritten). `web/bundle.js`: bar, menu, favourites, links (a tool of this app opens here, anything else on mes.fm in the browser), Back. Turning a phone sideways presses the page's own "Fill window" button (setting in the menu).
- `native/`: the web view stays inside the safe area, because the pages use `position: fixed; 0`. The native side paints the strips under the clock and the home line. `MesShell.immersive` hides the clock while a picture fills a phone held sideways. Saving and sharing: `office-apps/native.js` + AppSave.
- Settings in localStorage: `ba:fav`, `ba:recent`, `ba:size`, `ba:rot`, `mes-app:look`; every tool keeps its own keys as on the website.

## Which app holds which page

- `mes.fm/apps/apps.json` is the one list of all apps (pages, single or bundle, ids, links and state per store). It is made by `build_app_registry.py` from the places where these facts are entered: `tool_apps_src/installs/lib.js` (ids), `main_js/android-testers.js` (`ios` filled in = live), `APP_STORE` in `build_tool_apps.py`, `build_desktop_apps.py` + `desktop.json`, `app-bundles/*/bundle.json`. Pages in none of those: `PAGES` in the script. Run it after every store approval; it names disagreements.
- `main_js/app-links.js` (loaded by `site-search.js`, so no page is rebuilt) shows "Get the app" on a tool page: own app first, then its bundle; never beside another app note, never inside our apps, never without a link for this device; the x hides it for 90 days.
- **"Get it for Mac / Windows" near the top** (2026-12-24, owner's question about the low download cards): same file, on computers only, for every page whose app has a computer version (`apps.json`), no page rebuilt. A page with a "Free app: Download on iPhone ..." row gets "Get for Mac" as its first link (a bundle is named: "MES Calculators for Mac"); any other page gets its own row under the description ("MES Draw: Get it for Mac x", "One of 55 tools in MES Simulators: ..."). The link scrolls to the page's `.mes-deskcard` (yellow outline for 2.5 s), else opens `/desktop-apps#<app>`; never a file directly, because Safari hides the Mac's chip. Menus get "Mac App" / "Windows App" after the iPhone / Android item, else above Mobile Apps; the header row shows it only when it fits (`info-bar-fit.js`). x = 90 days (the shared row: its own key, for good); the menu item stays. `/screenshot` has no row (its download buttons are at the top). A new computer app needs nothing here: it shows once `build_app_registry.py --apply` lists its link.

## MES Simulators: decisions

- Left out: Brick Builder and Car Sandbox (own apps, linked), GTA stunt jump (another company's game), GNM (health claims against accepted medicine: both phone stores refuse that).
- Quantum Cryptography goes without its live post-quantum tab: ML-KEM is real encryption, and the apps state that they hold none that must be reported (`ITSAppUsesNonExemptEncryption` false).
- Videos open on YouTube; the hand tracker (20 MB, camera) of hand-anatomy stays on the website, its page says so.

## MES Simulators: ids and store state (2026-12-24)

- App Store 6851836183 ("MES Simulators: Science Lab", iPhone + Mac, one record), Microsoft 9N4PSCWHKP54 ("MES Simulators"), GitHub release `simulators-v1.0.0`, Google Play package `fm.mes.simulators`.
- iPhone build 2 (build 1 plus its App Store id for the update notice; the export raised the number by itself, `project.yml` still says 1) and Mac 1.0.0 are uploaded; the App Store pages are filled by `app-bundles/asc-phone.mjs simulators --fill|--submit` and `desktop-shell/asc-submit.mjs simulators --apply`.
- State on 2026-12-24: iPhone 1.0 and Mac 1.0.0 waiting for review (automatic release), Microsoft in certification, Play app 4974431524702852660: closed testing (Alpha) release 1 (1.0) sent for review. App-level trader status = yes, confirmed by the owner for this app (a legal statement: ask again for each new app).
- Play answers: Education, 13 and up, no data, no ads, no advertising ID, IARC Everyone, health = "Medical reference and education" (heart, neuron and hand explain the body and illnesses; the description says it is no medical device). Play needs both the advertising ID and the app-level trader status before "Submit for review" works, and lists them only in Publishing overview.
- **Computer version 1.0.1** (2026-12-24): in 1.0.0 the number boxes of Quaternions took only plain numbers, because √2 or π/4 was read with `Function(...)`, which the program refuses. `sqrt(2)` and `2π` failed everywhere, also on the website. Now read by a small parser, tested; `apps/simulators/test.js` types them in the real program. The phones get `sqrt(2)` with their next build. GitHub is out, Microsoft in certification; the Mac build is uploaded and waits for Apple's answer on 1.0.0, then: `cd desktop-shell && node asc-submit.mjs simulators --apply --news "Quaternions: typed values such as √2/2, sqrt(2) or π/4 work."`.
- **After approval:** store links (`msstore`, `macstore`, `ios_id` in `build_desktop_apps.py`, cards on /mobile-apps), `simulators` in `main_js/android-testers.js` + `androidMenu()` in site-search, `apps/latest.json` `{"android": 1, "name": "1.0"}`, then `build_app_registry.py --apply`.
- **Big files into store pages:** a small local page (own free port, check that nobody else has it: 8467 was another session's) opened by a real click on an injected button sends the files with `postMessage` to the site's tab, which puts them on the file input. Works for GitHub (three files at once) and Partner Center (one picture at a time; the currency list loses spaces when typed, click the option).
- Microsoft asks for a privacy address as soon as a package with `runFullTrust` is uploaded, whatever was answered before.

## MES Calculators: decisions (2026-12-24)

- 68 calculators in 8 groups, `app-bundles/calculators/`. Left out (reasons in `left_out`): youtubemoney and pokemongocalculator (other companies' names), practice-tests (a quiz, candidate for MES Tools), gradecalculator/br (Portuguese copy), and 15 simulators that belong to MES Simulators.
- Percentage, Grade, GPA, BMI and the fitness calculators are in this app too; their pages show their own app first, the bundle second. The App Store review text says what the collection does that the small apps do not (one search over all, answers sums).
- The search box answers sums and unit conversions itself (`web/home.js`). The health and pregnancy groups carry a `note` under each calculator: general information, no medical device.
- **Options of MES Sky:** `online` {slug: [hosts]} = the only addresses a page may load from (written into its security rule, accepted by `check.mjs`); a patch with `src` packs a hand-made page such as /moon that has no `tool_apps_src`. A new bundle needs `npx capacitor-assets generate` before the first Android build, or it stops for want of a splash picture.
- **Options this bundle added to bundle.json:** group `note`, `search` (text in the box), `keywords` (more search words per calculator), `only_named` (pack pictures only when named), `words_js` ("in this browser" becomes "on this device" in scripts too), `dashboard` (the check fills boxes with the page's examples and wants numbers, no NaN), `css`, `icon_scale` (room for Android's round icons). `store.json` `age` = extra answers for Apple's age questions.
- `check.mjs --tablet` = tablet upright and sideways, 320 px phone, half a computer window.
- `phone.py` writes only `<key>-app/www`; `check.mjs` and `shots.mjs` look at `out/<key>`: run `bundle.py` as well or you test the old version.
- `app-bundles/ios-release.sh <key> [--check]` = profile, archive and upload of any bundle.
- **Graphs were empty in the computer app** although the check was green: the desktop security rule refuses `new Function`. `EVAL` in bundle.py names the pages that may do it (2D and 3D graphs, trigonometry; Quaternions reads typed formulas itself since Simulators 1.0.1, `parseNum` in its lib.js), the build stops if another page builds functions from text, and check.mjs now counts a refusal as an error. Look at the store pictures too.
- iPhone date boxes overflowed and the "$" of the tip calculator was behind its box; both fixed in the base / the page.

## MES Calculators: ids and store state (2026-12-24)

- App Store 6851895119 ("MES Calculators: All in One", iPhone + Mac), Microsoft 9P6Q86C5NNB1, Google Play 4974826976087613706, GitHub release `calculators-v1.0.0`.
- iPhone / iPad 1.0 (build 1) and Mac 1.0.0 waiting for review (automatic release), Microsoft in certification, Play closed testing (Alpha) release 1 (1.0) sent for review, GitHub published. Tested by hand on iPhone 17 and iPad (A16) simulators and the Android emulator; the Mac program by a script that clicks and types; the Windows build was never run on a real PC.
- Play answers: Tools, 13 and up, no data, no ads, health = activity, nutrition, period, sleep, reproductive; trader = yes and health answers confirmed by the owner for this app. Apple: health topics = yes in the age questions, no medical device, no data collected. Microsoft: all age questions No; privacy question must be "Yes" to get the address box, which is required.
- **After approval:** the same steps as for MES Simulators above, with `"6851895119": "calculators"` in `androidMenu()` and `calculators` in android-testers.js.

## MES Math: decisions (2026-12-24)

- 13 math tools that work together (`app-bundles/math/`): opens on the calculator, tab bar (Calculator, CAS, Graph 2D, Graph 3D, Matrix, More), "Send to" between tools, one shared history, on computers two tools side by side. Percentage Calculator is in "More" only; its page shows its own app and no MES Math line.
- **Options this bundle added to bundle.json:** `start` (first page), `tabs`, `first` (this app before the other bundles on these pages), `own_first`; app.json `menu` (View menu of the computer program). `tool-extra*.js` in the bundle's folder is packed into every page.
- Storage: `mm:hist` (history), `mm:vars` (letters of the calculator), `mm:histopen`; per window (session) `mm:in`, `mm:calc`, `mm:keep:<slug>`. Windows tell each other through the BroadcastChannel `mm`.
- The hooks for sending (`MMGraph`, `MMCas`, `MMKeep`) are put into the packed pages by `patches.py`, the website has none; the build stops when a page changed so much that a patch no longer fits.
- Tests: `test-math.mjs` (sending between notations), `test-app.mjs` (the app as a user sees it, also the contrast of the history), `desktop-shell/apps/math/test.js`.
- Traps: the site's reset paints **every div and span `#333`**, in dark mode too, so an own panel needs `:is(div,ul,li){color:inherit}`; the history was nearly unreadable. The strip under a tab bar needs the bar's colour from the native side (`look({dark, tabs})`). The graph pages have their own Fill window (`gc-win` / `g3-win`), mirrored as `html.ba-own` so Back and turning the phone know about it. Several equations in the CAS preview need a LaTeX environment, else they run together (fixed in `main_js/cas/cas-ui.js`, v3, for website and app).
- Two checks at once are fine, four are not: `check.mjs` then runs into its 80 s limit.

## MES Math: ids and store state (2026-12-24)

- App Store 6851929877 ("MES Math: Graphing Calculator", iPhone, iPad and Mac): 1.0 (build 1) and Mac 1.0.0 waiting for review, automatic release. Microsoft 9N22HSDSNM8R: 1.0.0 refused, see the next line. GitHub release `math-v1.0.0` published.
- **Microsoft refused it on 2026-12-24 because of the account, not the app:** policy 1000.2.4 "Store Account Not in Good Standing", "repeated excessive submissions", "You will be able to submit a new app on 01/14/2027". Nothing in the package or the listing was criticised. Do not press "Resubmit for certification" and do not create new Microsoft products before 2027-01-14; the draft is complete, so then it is one press. From then on send Microsoft few submissions, spread out.
- **Google Play: not created.** "You've reached your weekly limit for creating new apps. Try again next week." Ready: `math-app/android` (`./gradlew bundleRelease`, version code 1), `math-app/store/android`, texts in `desktop-shell/apps/math/store/listing.json`. Answers confirmed by the owner for this app: trader = yes, no data, no ads, no health features, 13 and up, rated for everyone. Category Education, closed testing (Alpha) with mes-android-testers, "Don't label assets".
- **Google Play refused MES Calculators on 2026-12-24:** its health answers need an organization account ("Some types of apps can only be distributed by organizations"). MES Math declares no health features.
  Compared on 2026-12-24 (Play Console, Health apps form): MES Fitness is accepted with Activity, Nutrition and Sleep, all under "Health and fitness". MES Calculators also ticked Period tracking and, under "Medical", "Reproductive and sexual health": the only Medical box, so the likely trigger (Google does not name the box). Google's help (answer/14738291): Period tracking = cycle, ovulation, fertility awareness; the Medical box = managing reproductive health issues, fertility treatment, sexual disease, sex education. Due date, contraction and feeding tools are in neither list. Fix tried 2026-12-24 with the owner's yes: that Medical box unticked, all 68 tools kept, sent for review again (Alpha, 1.0 (1)). Do not remove tools ahead of a refusal (owner).
- Microsoft: "No" to the personal information question leaves Properties incomplete for a runFullTrust package, so it is "Yes" + privacy address, as for every MES program.
- **After approval:** the same steps as for MES Simulators above, with `"6851929877": "math"` in `androidMenu()` and `math` in android-testers.js.

## MES Tools: decisions (2026-12-24)

- 32 everyday tools (`app-bundles/tools/`, `fm.mes.tools`, `tools-app/`, `desktop-shell/apps/tools/`). Which pages and why others are not in it: `bundle.json` "groups" and "left_out".
- **"What do you want to do with it?"**: typed, pasted, opened, dropped or shared text / links / pictures / files are recognised (`tool-extra-1-lib.js`, `MESTake.forText / forFiles`) and offered to the tools that fit (`home-extra.js`). The hand-over goes through IndexedDB `mes-tools-take` + sessionStorage `ba:in` and is given to the page by `MESToolsIn.<slug>` (`tool-extra-2.js`).
- **Options this bundle added to bundle.json:** `net` (hosts per tool; everything else is refused), `api` (names under mes.fm/api the app may ask, through the native side; also `"api"` in the computer program's app.json), `subs` (a page's own sub pages, without a card), `cards` (card texts for pages without one on /all), `may_name`, `no_side` (no side panel sideways), `phone` (`mic`, `cam`, `speak`, `share`, `types`: blocks in AndroidManifest and Info.plist), patches `drop` (leave a script out), `wrap` (class on `#ba-main`), `FILE_WORDS` (words for a script several tools share: a change for one tool only is lost when an earlier tool packed it, the build now stops).
- Android's web view has no speech: `native-extra/SpeechPlugin.java` stands in for `speechSynthesis`.
- Encryption: the AES password tab and the quantum part are cut from Cryptography, RSA is limited to small numbers, so "no non-exempt encryption" is true.
- Tests: `node app-bundles/tools/test-take.mjs` = recognising (47), `node app-bundles/tools/test-app.mjs [--ai] [--only=a|b]` = the paths of a user, `node desktop-shell/apps/tools/test.js` = the program. Page tests as usual.
- Trap: a hidden file input is shown by the site's bootstrap (`input[type=file]{display:block}`): `input[type=file][hidden]{display:none!important}` in the bundle's css.

## MES Tools: ids and store state (2026-12-25)

- `fm.mes.tools`, App Store Connect 6851988764 "MES Tools: Everyday Toolbox" (one record for iPhone, iPad and Mac; content rights "uses third-party content": Wiktionary, Wikipedia, emoji drawings, fonts), profiles "fm.mes.tools App Store" and "MES tools Mac App Store". 174 of 175 countries (not China). Age: infrequent bad language (dictionary entries).
- Submitted 2026-12-25 with recordings, released by itself after approval: iPhone / iPad 1.0 (build 1) and Mac 1.0.1, both WAITING_FOR_REVIEW.
- Tried by hand: iPhone 17e and iPad Pro 13" simulators (all 32 opened, sideways, dictionary, photo to text, microphone, save to Photos), Android emulator (all 32, shared picture and text, camera, microphone, voice, save), the notarized Mac program and the store version in Apple's sandbox (34/34 each). Never run: a real phone, Windows.
- Downloads: GitHub release `tools-v1.0.1` (Mac Apple chip / Intel, Windows). 1.0.0 showed the app's own address in Timezone Converter and pinged itself instead of mes.fm.
- Google Play and Microsoft: not created (weekly limit / not before 2027-01-14). The answers are in the hand-over note `tools.md`, the pictures in `tools-app/store/android` and `desktop-shell/apps/tools/store`.
- After approval: `"6851988764": "tools"` in `androidMenu` (`site-search.js`), `android-testers.js`, `apps/latest.json`, store links on the cards.
- Help texts about browsers and "your computer" are changed at the end of `patches.py`: a page that rewrites such a sentence stops the build with "the page changed, this text is gone"; copy the new sentence there.

## Traps

- `add_tool_page_controls.py` lightened every coloured variable for dark mode, also near-black picture backgrounds (`--xx-bg:#05070d` became bright blue). Fixed 2026-12-24 (`SURFACE_VAR`) and applied to the simulators only: `python3 add_tool_page_controls.py --apply` does the other ~35 pages.
- A picture centred with `margin: 0 auto` had no width in Fill window with hidden controls (stage-ctl.js), so it vanished on a phone held sideways. In `.mes-pfill` (panel-view.js) a page that sets `display: flex` itself breaks the side panel.
- Time Dilation froze for good at cruising speed 0 (endless loop, saved). The check's "SLOW" lines name a control that blocks the page.
- The check needs a real drawing (`Page.captureScreenshot`) before it measures: a tab behind the others does not run requestAnimationFrame.
- Full screen ended at once on every simulator with the controls panel beside it (website and desktop app): `stage-ctl.js` took the stage out of the panel's box, and moving an element ends its full screen. `cpRelease(cp, keep)` leaves it there. The first test only looked whether full screen was *asked* for; `bundle-test.js` waits 0.9 s and looks again.
- The check once photographed the wrong part of scrolled pages (`Page.captureScreenshot` clips in page coordinates, not window coordinates), so "picture is not empty" proved nothing there. Fixed 2026-12-24; look at the pictures as well.
- `quantum-computing`: its picture is a circuit made of page elements, so the check counts `.qx-circ`. No tool has an accepted fault (`check-ok.json` does not exist).

- Readability is checked in light mode too since 2026-12-24 (site reset `#333` on words over dark boxes): found and fixed in orbit-simulator, double-pendulum (speed box) and mandelbrot / julia (the *c* in a button).
- **Stretched drawings** (2026-12-24): a canvas sized by its own code can end up shown in another shape, mostly when Fill window caps the stage. `check.mjs` compares each canvas's pixels with its place on the screen (4 % allowed). Found and fixed in atomic-clock / fountain-clock, michelson-morley, quantum (tunnelling), fluid, luders-bands and hutchison: after setting a stage's height read `clientHeight` back, use the canvas's own `clientWidth` (the parent's includes padding), and choose the upright layout by the shape of the window, not by width < 640 alone.
- Android's web view has no `navigator.share`: `boot.js` sends links to `MesShell.share` (the phone's share sheet).
- **Android's build unpacks `.gz` files and takes `.gz` off their name** (2026-12-25): the app then asks for a file that is not there and the reader (tesseract) waits for ever, without an error, on Android only. Pack such a file under a name without `.gz` (`gzip: false` for tesseract, it still unpacks by itself). `bundle.py` stops at any `.gz`.
- An address relative to the page is the app itself: "ping mes.fm" measured 0 ms, share links read `capacitor://localhost/...`. Look for `location.href`, `location.origin` and `/file` addresses that mean the website.
- **First version for Apple: with a screen recording** (rule of 2026-12-24). `asc-phone.mjs` attaches `<key>-app/store/review-recording.mp4` (simulator: `xcrun simctl io <udid> recordVideo --codec h264`), `asc-submit.mjs` attaches `desktop-shell/out/<app>/review-recording.mp4` (`node apps/<app>/film.js`); both refuse a first version without one. Say in the notes that it was made in the simulator.
- `shots.mjs <key>` makes the store pictures of the phones from `<key>/shots.json`.
- iPhone archive without a registered device: archive with `CODE_SIGNING_ALLOWED=NO`, then `-exportArchive` with manual signing and an App Store profile made through the API.
- `check-android.mjs <key> [--sideways]` opens every tool in the real app (debug build) on an emulator: errors, missing files, width, empty screen, filled sideways. About 3 s per tool.
- Android's status bar: the bar of the app is blue in both looks, so the icons are always light (`SystemBars` style DARK, `MainActivity.bars()` again after 700 ms and after a turn, `noBars` for `office-apps/native.js`, which would set them back).
