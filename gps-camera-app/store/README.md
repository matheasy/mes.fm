# MES GPS Map Camera (fm.mes.gpscamera)

Capacitor 8 shell around mes.fm/gps-camera (copied from scan-app, 2026-12-14).

- App Store Connect: app id **6847478686**, SKU `mes-gpscamera`, name "MES GPS Map Camera: Geotag",
  subtitle "Location stamp on photos", Photo & Video / Productivity, free, all countries but China mainland,
  privacy "Data Not Collected", automatic release. Bundle id registered; profile "GPS Camera App Store".
- Google Play: app id **4975496302143237017**, closed testing Alpha (178 countries, group
  mes-android-testers@googlegroups.com), release 1 (1.0) sent for review 2026-12-14.
- Android keystore: `~/keystores/gpscamera-release.jks`, alias `gpscamera` (passwords in
  `android/keystore.properties`, gitignored; backup `~/keystores/gpscamera-keystore.properties.bak`).
- Store art: `store/ios/` (1206x2622 iPhone screenshots, the size ASC takes for "medium display";
  `iphone69-*` are 1320x2868 copies), `store/android/` (phone shots, feature graphic, icon), listing text in `listing.md`.

## Rebuild

    python3.14 build-www.py          # needs Pillow; copies mes.fm/gps-camera into www/
    npx cap sync
    # Android
    cd android && ./gradlew bundleRelease   # JDK 21 -> app/build/outputs/bundle/release/app-release.aab
    # iOS (needs an Apple account signed in to Xcode > Settings > Accounts)
    cd ios/App && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release \
      -destination 'generic/platform=iOS' -archivePath ../build/App.xcarchive -skipMacroValidation CODE_SIGNING_ALLOWED=NO
    xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist \
      -exportPath ../build/export -allowProvisioningUpdates      # destination upload = sends it to ASC

Bump versionCode / CURRENT_PROJECT_VERSION for every upload. After approval add the store links
(mobile-apps.html, main_js/android-testers.js, build_tool_apps.py APP_STORE, installs I.APPS, apps/latest.json).

## iOS upload (2026-12-15)
`xcodebuild -exportArchive` cannot see the Xcode sign-in ("App Store Connect access ... is required"). Upload through Xcode Organizer instead:
archive with `CODE_SIGNING_ALLOWED=NO DEVELOPMENT_TEAM=BS5YQPDA5X`, copy it to `~/Library/Developer/Xcode/Archives/<date>/`, codesign the frameworks and App.app with "Apple Distribution: Mathiew Estepho (BS5YQPDA5X)" (entitlements: application-identifier BS5YQPDA5X.fm.mes.gpscamera, team-identifier), set `ApplicationProperties:Team` / `SigningIdentity` in the archive Info.plist, open it, Distribute App > App Store Connect > Distribute.
Build 2 adds NSLocationAlwaysAndWhenInUseUsageDescription (ITMS-90683 warning on build 1: the geolocation plugin references the Always API).
