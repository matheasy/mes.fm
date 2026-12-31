# sky-app

- **MES Sky** (2026-12-24, `app-bundles/sky/`, `fm.mes.sky`): tonight's sky as the start page and six tools (moon, solar-system-today, solstice, zodiac, flights, maps) that share one place and one date. Phone project `sky-app/`, computer program `desktop-shell/apps/sky/`. MES Weather and MES Sky link to each other. How bundles work: `app-bundles.md`.

## How it works

- `tonight-lib.js` (`MESTonight`, pure: planets, twilight, Moon, what is coming up; test `test-tonight.mjs`), `home-extra.js` (start page, debug `window.MESSkyHome`), `tool-extra-1-place.js` (`window.MESSkyPlace`, in every tool: hands place and time to the page's own boxes and takes changes back; the strip "place · Change").
- Storage: `sky:place`, `sky:t` (chosen time, none = now), `sky:last`, `sky:gave`.
- `/moon` is hand-made, not from `tool_apps_src`: `patches.py` `moon()` cuts its content out of the page (option `src` of a patch). A change to that page that no longer fits stops the build.
- bundle.json `online` {slug: [hosts]}: the only addresses a page may load from; `bundle.py` writes them into the page's security rule and `check.mjs` accepts just those.
- CSS prefix `.tn-`: `.sk` belongs to `moon-sky.css`.
- Tests: `node app-bundles/sky/test-tonight.mjs`, `node app-bundles/sky/test-home.mjs`, `node app-bundles/check.mjs sky --part=1/1 --jobs=3` (also `--desktop`, `--tablet`), `cd desktop-shell && node test/apps.js sky` (needs the internet: live planes, 3D city).

## Which data an app may use (checked 2026-12-24)

- **moon**: MET Norway (CC BY 4.0) and FMI air quality (CC BY 4.0) through `mes.fm/api`. Sun, Moon, planets worked out on the device (Astronomy Engine, MIT). Allowed with credit.
- **flights**: adsb.lol, ODbL, open to everyone; 500 requests a day per address without a key (our server caches; with many users ask adsb.lol for a free key and set `ADSBLOL_API_KEY` in Vercel). Map OpenFreeMap: commercial use allowed, attribution, no view limit.
- **maps**: Natural Earth (public domain), OpenFreeMap, AWS Terrain Tiles (allowed with the credits), Photon search by komoot (fair use, may be slowed down, no guarantee). **Overture's PMTiles are not used in the app**: their page says they are not made for production. The app takes buildings from OpenFreeMap.
- **solar-system-today, solstice, zodiac**: nothing from outside. Star map d3-celestial (BSD-3; Yale / Hipparcos catalogues with credit), birthdays from Wikidata (CC0), towns GeoNames (CC BY), time zones tz-lookup (CC0). Meteor showers: dates and rates after the IMO calendar.
- Nothing had to be left out because of its source. The Stories tab of /maps (films about 9/11, MH370, Hutchison) is not in the app: not about the sky and not for "suitable for everyone".

## Store facts

- App Store **6851990111** "MES Sky: Moon & Planets" (iPhone, iPad, Mac). GitHub release `sky-v1.0.1`. Keystore `~/keystores/sky-release.jks`. `bundle.json` `ios_id` is set, so build 1 already knows its App Store id.
- The owner confirmed on 2026-12-24 for MES Sky: trader yes; free, no ads, no account, no tracking; 13 and up, suitable for everyone; no health features; only https encryption. Data: approximate location (about 1 km), optional, only for the app's function, not linked, not tracking. Place searches and the map area go to the map services.
- **Google Play 4975761589567270745** (created 2026-12-29): code 3 (1.0) sent for review for closed testing, published to closed testing by 2026-12-30. Closed testing (Alpha), all countries, group mes-android-testers, feedback contact@mes.fm, trader yes, no ads / advertising ID / sign-in, 13 and up, "Don't label assets". The owner agreed to the IARC terms for this app on 2026-12-29. Category Education, no health features, IARC all "no" (Everyone / PEGI 3). Data safety: approximate location and in-app search history (typed places go to Photon, flight searches to mes.fm): collected, not shared, encrypted, optional, app functionality only. "Processed ephemerally" = No. Search history was not in the earlier answers; it was added because the code sends it. Pictures: `sky-app/store/android`.
- **Microsoft: nothing created** (new apps from 2027-01-14 at the earliest); texts and pictures are in `desktop-shell/apps/sky/`, rebuild the msix with `release.sh sky win`.
- After approval: links (`build_desktop_apps.py`, cards on /mobile-apps), `apps/latest.json`, `build_app_registry.py --apply`.
- The start page opens at nightfall when it is still day at the place (else it is a blue disc with only the Sun); "Now" beside the slider shows the present sky. The tools always get the present moment unless a time was chosen.
- **State 2026-12-25:** iPhone / iPad 1.0 (build 3) and Mac 1.0.0 are waiting for Apple's review, automatic release. Tried by hand on iPhone 18 Pro Max, iPad (A16), Android and in the packaged Mac program; `check-android.mjs sky` 6/6 upright and 6/6 sideways. Never run: a real phone, a Windows PC.
- **Computer version 1.0.1** (2026-12-25, GitHub release out, 31/31 tests in the packaged program): plain-letter town search (Tromso finds Tromsø; `fold()` in `lib.js`), small fixes in Seasons, Zodiac, Solar System and Flights; built after the merge with the "net" option of MES Tools, live planes checked in it. **Mac App Store:** 1.0.0 stays in the queue (`asc-submit.mjs` does not replace a waiting version); the 1.0.1 build is uploaded. After 1.0.0 is approved, or if Apple rejects it: `cd desktop-shell && node asc-submit.mjs sky --apply` (a first version also needs `out/sky/review-recording.mp4`).
- Known, cosmetic: without a network the message in Flights partly covers the hint "Tap a plane for details" and says "Failed to fetch".
