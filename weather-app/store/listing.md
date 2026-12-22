# MES Weather (fm.mes.weather)

**Status 2026-12-22: project ready, debug builds made, NOT in any store.** No App Store Connect or Play Console record exists, no signing key was made, nothing was uploaded. The owner decides after looking at mes.fm/weather.

Capacitor 8 shell copied from dyeburst-app, plus @capacitor/geolocation and @capacitor/share.
Rebuild: `python3.14 build-www.py && npx cap sync` (add `--test` for recorded forecasts before mes.fm/api/weather is deployed; never release a `--test` build).
iOS: `cd ios/App && xcodegen generate`, then build. Android: JDK 21, `cd android && ./gradlew assembleDebug`.

App name (both stores): MES Weather
Subtitle (App Store, max 30): Forecast in plain words
Category: Weather. Price: free. No ads, no purchases, no account, no tracking.
Version 1.0 (1).

## Short description (Play, max 80)

The forecast in plain words: when it rains, how cold it gets, what to take.

## Full description

MES Weather tells you what matters first, in a sentence: "Rain starts about 4 pm and stops about 9 pm. Take an umbrella."

Under that are the numbers, hour by hour and for up to ten days:

• A chart you slide along with your finger: temperature, feels like, rain, wind, pressure, UV, humidity and cloud
• Tap a day to see it hour by hour
• Official warnings for Canada, the United States and Norway
• Sunrise, sunset, length of the day, and the Moon
• Up to 20 saved places
• Your units: °C or °F; km/h, mph, m/s, knots or Beaufort; mm or inches; hPa, inHg or mmHg; 12 or 24 hours
• Light and dark, portrait and landscape
• The last forecast stays readable without a connection

No ads. No account. No tracking. Your position is read only when you press "Where I am", and it is rounded to about one kilometre on your phone before a forecast is asked for. Your places stay on your phone.

Forecast based on data from MET Norway (CC BY 4.0). Warnings from Environment and Climate Change Canada, the US National Weather Service and MET Norway. This app is not made or endorsed by any of them. Do not rely on it alone when your safety depends on the weather.

Made by Math Easy Solutions (mes.fm).

## Keywords (App Store, max 100)

forecast,rain,hourly,10 day,wind,uv,storm,warnings,sunrise,moon,no ads,offline,snow,pressure

## What's new

First version.

## URLs

Support: https://mes.fm/contact  Marketing: https://mes.fm/weather  Privacy: https://mes.fm/privacy-policy#weather

## App Review notes

No account needed. Location is optional and asked for only when "Where I am" is pressed; the town search works without it. The position is rounded to two decimals on the device, sent to https://mes.fm/api/weather for the forecast and not stored with anything about the user. No background location. Forecast data: MET Norway, CC BY 4.0, credited at the bottom of the main screen.

## Questionnaires

Age rating: nothing to declare. Data safety / privacy label: approximate location, used for app functionality, not linked to the user, not shared, not used for tracking, optional. Play location declaration: foreground, approximate only (ACCESS_COARSE_LOCATION; the precise permission is declared for Android 11 and older only).

## Pictures

ios/icon-1024.png, android/icon-512.png, android/feature-1024x500.png (Grok art). Phone screenshots still to be made (mes.fm/app-screenshots) once the forecast service is live.

## If the owner says yes

1. Deploy mes.fm first: the app needs https://mes.fm/api/weather.
2. New store records and signing key as for the other apps; closed testing with the mes-android-testers group; put the App Store id into IOS_ID in build-www.py.
3. After approval: store links (mobile-apps.html, android-testers.js, build_tool_apps.py APP_STORE / APP_ANDROID, installs list) and a "weather" key in mes.fm/apps/latest.json.
4. Every phone shares one connection to MET Norway through mes.fm (limit 20 requests a second in all), so thousands of users are fine; a hit app would need their written agreement.
