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
