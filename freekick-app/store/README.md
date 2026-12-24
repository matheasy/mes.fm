# MES Free Kicks app (fm.mes.freekick): store state

App Store Connect 6847472156.

- iPhone 1.0.1 build 2 (2026-12-23): submitted, automatic release. Holding a finger on the logo > Save to Photos closed the app (no
  `NSPhotoLibraryAddUsageDescription`): text added. www is the 1.0 content with new version strings: the "Share my score on Hive" button of
  the web page (2026-12-22) is NOT in it yet; run build-www.py and test it for the next normal update. Android unchanged.
- ios/App/project.yml had blocks-app's bundle id until 2026-12-23 (an `xcodegen generate` would have built the wrong app): fixed.
