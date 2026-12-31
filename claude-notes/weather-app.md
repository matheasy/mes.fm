# weather-app

- **MES Weather** (2026-12-24, `weather-app/`, `fm.mes.weather`): `mes.fm/weather` as an app for iPhone, iPad, Android, with a home-screen widget, and for Mac and Windows (`desktop-shell/apps/weather/`, temperature in the menu bar / tray). Data rules of the page: `weather-and-moon.md`.

## How it works

- `build-www.py [--test]` packs the page; `--test` answers with a fixed forecast (never upload it: `ios-release.sh` refuses it).
- `glance.js` gives the native side the place; the widgets fetch `mes.fm/api/weather` themselves. iPhone: WidgetKit target `fm.mes.weather.widget`, shares through the keychain group `$(AppIdentifierPrefix)fm.mes.weather.shared` (no App Group needed). Android: AppWidgetProvider + SharedPreferences.
- The words of widget, menu bar and page come from one place, `brief.js` (test `tests/brief.mjs`); looks: `tests/look.mjs`; computer program: `cd desktop-shell && node test/apps.js weather`.
- Store pictures: `make-shots.py` and `scenes.js` (real forecasts; needs mes.fm on 8485).
- `ios-release.sh [--check]`: archive without signing, then both programs are signed again by hand, because an unsigned archive loses the keychain group. `store/asc-fill.mjs [--submit]` = App Store page of the phones.

## Store facts

- App Store **6851984021** "MES Weather: Plain Forecast" (iPhone, iPad, Mac), page filled in 2026-12-24. GitHub release `weather-v1.0.1`. Keystore `~/keystores/weather-release.jks`.
- The owner confirmed on 2026-12-24 for MES Weather: the same answers as for MES Sky (`sky-app.md`, Store facts).
- **Google Play 4972597202172610188** (created 2026-12-29): code 1 (1.0) sent for review for closed testing, published to closed testing by 2026-12-30. Closed testing (Alpha), all countries, group mes-android-testers, feedback contact@mes.fm, trader yes, no ads / advertising ID / sign-in, 13 and up, "Don't label assets". The owner agreed to the IARC terms for this app on 2026-12-29. Category Weather, no health features, IARC all "no" (Everyone / PEGI 3). Data safety: approximate location: collected, not shared, encrypted, optional, app functionality only. "Processed ephemerally" = No, because our server keeps a forecast up to 12 hours under the rounded spot (the earlier note said "not kept"). Pictures: `weather-app/store/android`.
- **Microsoft: nothing created** (new apps from 2027-01-14 at the earliest); texts and pictures are in `desktop-shell/apps/weather/`, rebuild the msix with `release.sh weather win`.
- After approval: links (`build_desktop_apps.py`, cards on /mobile-apps), `apps/latest.json`, `build_app_registry.py --apply`.
- The headline "Snow stops about 10 am" once hid a bigger snowfall in the afternoon: `summary()` in `tool_apps_src/weather/lib.js` names a later spell with at least 0.5 mm and a quarter of the total ("More snow from about 2 pm until about 6 pm.").
- `tests/look.mjs` needs `build-www.py --test` first and one `sN.localhost` address per tab (tabs share localStorage otherwise); rebuild the live `www` afterwards.
- **State 2026-12-25:** iPhone / iPad 1.0 (build 3) and Mac 1.0.0 are waiting for Apple's review, automatic release. Tried by hand on iPhone 18 Pro Max, iPad (A16) and Android (both widgets, permission, search, sideways, dark, last forecast in airplane mode). Never run: a real phone, a Windows PC.
- **Computer version 1.0.1** (2026-12-25, GitHub release out, 66/66 tests in the packaged program): plain-letter town search (Tromso finds Tromsø; `fold()` in `lib.js`), town names readable in dark mode (`.wx-opt`; the site's base style colours div #333; `tests/look.mjs` measures the contrast of the open list). **Mac App Store:** 1.0.0 stays in the queue (`asc-submit.mjs` does not replace a waiting version); the 1.0.1 build is uploaded. After 1.0.0 is approved, or if Apple rejects it: `cd desktop-shell && node asc-submit.mjs weather --apply` (a first version also needs `out/weather/review-recording.mp4`).
- Trying the position on an emulator without a network position: `adb shell appops set com.android.shell android:mock_location allow`, then `cmd location providers add-test-provider network`, `set-test-provider-enabled network true`, `set-test-provider-location network --location 51.05,-114.07 --accuracy 1500`; remove it again afterwards.
