# calendar

- **Calendar** (2026-09-30, `mes.fm/calendar`, a tools-hub tool: card in `tools.html` "Time & Focus", blue `#2f5fd0`). Built like `share`/`search` by
  `build_tool_apps.py` from `tool_apps_src/calendar/`; new here: an optional `lib.js` in an app's source folder is prepended to `app.js` so
  one `js/calendar.js` is served. `lib.js` = pure maths, runs in node too (`require`): moon phases (Meeus ch. 49, checked against the 2026
  new/full moon table to the minute), equinoxes/solstices (ch. 27), Western Easter, Lunar New Year (the new moon falling Jan 21-Feb 20 in UTC+8,
  or +7 for Vietnam), Hebrew and Islamic (Umm al-Qura, approximate) dates by scanning the year with `Intl`'s `hebrew` / `islamic-umalqura`
  calendars (month *names* are matched, so re-check them if a browser engine changes its labels), and the per-year holiday tables for Canada / USA /
  UK / Australia / Vietnam with weekend "observed" days. The eclipse list (`EC`, 2026-2028) is hand-entered; extend it by hand. `app.js` = month /
  year views (year: per-month fold, Collapse all), filter chips (groups in `GROUPS`; state in localStorage `mes-calendar:v1`), selected-day card,
  days-between / add-days calculator, `?y=&m=&d=&v=year` links. Year view has a month-size switch (A / A / A = Small, Medium, Large; `state.ys`, default Medium: the `.cl-year` font-size is 1 / 1.25 / 1.6em and the grid's `14.5em` column minimum scales with it, so Large is ~2x and gives more columns in Wide / Theatre). Same-day events from several regions are merged ("Good Friday CA UK AU").
  After editing the sources run `build_tool_apps.py --apply`, `add_tool_page_controls.py --apply`, `add_sidebar.py --apply`,
  `add_bottom_ad.py --apply` (the first strips what the other three add), then `build_search_index.py`. Logo files are placeholders until Grok art lands
  (`calendar/img/logo.png`, `calendar/img/logo-big.png` 1200x630, `img/calendar-logo.png`: same names).
- **MES Calendar, the app** (2026-12-24, `fm.mes.calendar`; Calendar + Reminder + date calculator in one, phones, iPad, Mac, Windows). Phones: `calendar-app/`
  (Capacitor 8). Computers: `desktop-shell/apps/calendar/`, same page (`calendar-app/app.html`, `app.css`, `app.js`, put together by `compose.py`) with
  `phone.js` or the desktop `page.js` + `alerts.js` beside it. `plan.js` = pure: what is due when, repeats, lead times, time zones, .ics, reading a pasted link.
  It uses `tool_apps_src/calendar/lib.js` and `reminder/lib.js`, so a change there needs a rebuild of the app.
  - Build: `/usr/bin/python3 calendar-app/build-www.py` (the python of Homebrew lacks a module), then `npx cap sync`; Gradle needs
    `JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home`. Keystore `~/keystores/calendar-release.jks`, passwords in the ignored
    `android/keystore.properties` (copy: `~/keystores/calendar-keystore.properties.bak`). Desktop: `python3.14 desktop-shell/build-www.py calendar`.
  - Tests: `node tool_apps_src/calendar-app-tests.js` (968), `node tool_apps_src/reminder-tests.js`, `node desktop-shell/apps/calendar/test.js` (110, runs the real
    program), `calendar-app/tests/Run.java` + `main.swift` (the native date sums), `tests/cdp.mjs '<js>'` runs a line in the app on an emulator (debug build).
  - Alerts: Android keeps the list in the native part (`native/ReminderAlarms.java`) and arms **only the next** exact alarm; the receiver shows it and arms the following
    one, also after a restart, an update, a new time zone or a changed clock. So `dumpsys alarm` never shows more than one. iPhone: local notifications, planned
    ahead. Computer: only while the program runs in the menu bar / tray; after a quit or sleep it says what was missed. Permission is asked at the first reminder.
  - A "Snooze 10 min" goes from the moment it is pressed. The word box of Reminder is `.mes-when__in`.
  - Side panel: `#ca-grip` is dragged (width in localStorage `mes-calendar-app:sidew`); the parts answer to **their own** width with container queries: a narrow month
    shows dots, a narrow panel puts the date above the event.
  - Left out of the app: the page's read-aloud messages and the microphone. No reading or syncing of Google / Apple calendars in 1.0.
  - Links: `/r/<id>` opens the app (`.well-known/apple-app-site-association`, `assetlinks.json` with Play key + upload key; a new Android app with links is added to that
    file). The long `mes.fm/reminder?title=&t=&tz=` stays with the browser on purpose; it is pasted or shared into the app.
  - Stores: App Store 6851872045 (iPhone 1.0 and Mac 1.0.0, one record, `store/asc-fill.mjs [--submit]`), Play 4973143275281953451 (Alpha track 4701404230339663145),
    Microsoft 9N73H17890HV, GitHub release `calendar-v1.0.0`. Declared: "Other user content" collected, only when "Share a short link" is pressed, not linked, no tracking.
    Play asks for the exact-alarm declaration at the first release: "Calendar".
  - **After approval:** App Store / Play / Microsoft links on the `/mobile-apps` card (`id="calendar"`, plus `<details class="android-testers" data-mes-tester="calendar">`; the entry
    in `main_js/android-testers.js` exists) and on the desktop card; `calendar/desktop.json` `msstore` / `macstore`; `build_tool_apps.py` APP_STORE / APP_ANDROID "MES Calendar";
    `main_js/site-search.js` path map `"/calendar": "calendar", "/reminder": "calendar"` (near line 307).
  - Checked by hand on 2026-12-24: iPhone 18 Pro Max and iPad Air 11 simulators, Android emulator (phone and tablet size), the Mac. The Windows build was **not** run on a PC.
- **Today is a holiday, dark mode** (2026-12-25): the date was red on red in the month and year view, because `.is-hol` beat `.is-today`. Fixed on the page; the phone and computer apps of 1.0 still have it and get it with their next version. Such a fault shows only on the day itself: try a holiday as "today".
