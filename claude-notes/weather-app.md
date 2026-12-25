# weather-app

- **MES Weather** (2026-12-24, `weather-app/`, `fm.mes.weather`): `mes.fm/weather` as an app for iPhone, iPad, Android, with a home-screen widget, and for Mac and Windows (`desktop-shell/apps/weather/`, temperature in the menu bar / tray). Data rules of the page: `weather-and-moon.md`.

## How it works

- `build-www.py [--test]` packs the page; `--test` answers with a fixed forecast (never upload it: `ios-release.sh` refuses it).
- `glance.js` gives the native side the place; the widgets fetch `mes.fm/api/weather` themselves. iPhone: WidgetKit target `fm.mes.weather.widget`, shares through the keychain group `$(AppIdentifierPrefix)fm.mes.weather.shared` (no App Group needed). Android: AppWidgetProvider + SharedPreferences.
- The words of widget, menu bar and page come from one place, `brief.js` (test `tests/brief.mjs`); looks: `tests/look.mjs`; computer program: `cd desktop-shell && node test/apps.js weather`.
- Store pictures: `make-shots.py` and `scenes.js` (real forecasts; needs mes.fm on 8485).
- `ios-release.sh [--check]`: archive without signing, then both programs are signed again by hand, because an unsigned archive loses the keychain group. `store/asc-fill.mjs [--submit]` = App Store page of the phones.

## Store facts

- App Store **6851984021** "MES Weather: Plain Forecast" (iPhone, iPad, Mac), page filled in 2026-12-24. GitHub release `weather-v1.0.0`. Keystore `~/keystores/weather-release.jks`.
- The owner confirmed on 2026-12-24 for MES Weather: the same answers as for MES Sky (`sky-app.md`, Store facts).
- **Google Play: not created yet** (weekly limit). Bundle in the shared notes folder of the 2026-12-24 round (outside Git): `MES-Weather-1.0-code1.aab`, version code 1. Texts and pictures: `weather-app/store/android`, `set-play.json`. Form answers: app, free, category Weather, no ads, no advertising ID, no sign-in, target age 13 and up, IARC all "no" (Everyone), not news, no health features, no government app, no financial features. Data safety: approximate location, collected, not shared, optional, app functionality, sent over https, not kept. AI pictures: "Don't label assets". First release: closed testing (Alpha), group mes-android-testers.
- **Microsoft: nothing created** (new apps from 2027-01-14 at the earliest); texts and pictures are in `desktop-shell/apps/weather/`, rebuild the msix with `release.sh weather win`.
- After approval: links (`build_desktop_apps.py`, cards on /mobile-apps), `apps/latest.json`, `build_app_registry.py --apply`.
- The headline "Snow stops about 10 am" once hid a bigger snowfall in the afternoon: `summary()` in `tool_apps_src/weather/lib.js` names a later spell with at least 0.5 mm and a quarter of the total ("More snow from about 2 pm until about 6 pm.").
- `tests/look.mjs` needs `build-www.py --test` first and one `sN.localhost` address per tab (tabs share localStorage otherwise); rebuild the live `www` afterwards.
- **State 2026-12-25:** iPhone / iPad 1.0 (build 3) and Mac 1.0.0 are waiting for Apple's review, automatic release. Tried by hand on iPhone 18 Pro Max, iPad (A16) and Android (both widgets, permission, search, sideways, dark, last forecast in airplane mode). Never run: a real phone, a Windows PC.
- **Computer version 1.0.1 is due** (GitHub 1.0.0 and the Mac one in review were built before two fixes): the town search did not find Tromsø, Łódź or Diyarbakır when typed with plain letters (`fold()` in `lib.js`), and town names in the suggestion list were dark on dark in dark mode (`.wx-opt`; the site's base style colours div #333). `tests/look.mjs` now measures the contrast of every text in the open list.
- Trying the position on an emulator without a network position: `adb shell appops set com.android.shell android:mock_location allow`, then `cmd location providers add-test-provider network`, `set-test-provider-enabled network true`, `set-test-provider-location network --location 51.05,-114.07 --accuracy 1500`; remove it again afterwards.
