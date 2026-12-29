# MES PDF for Mac and Windows

The mes.fm/pdf editor as a desktop app (Electron 45), made the same way as `screenshot-desktop/`.

- `build-www.py` puts the built pages (`mes.fm/pdf`, the six PDF tools) + `desktop.js` + pdf.js, pdf-lib, fonts and the text reader into `www/` (offline).
- `src/main.js` window, menus, files, printing, close question · `src/core.js` pure parts · `src/preload.js` the bridge (`window.MESPdfDesk`).
- `after-pack.js` icon / name / version of the Windows program (no Wine) · `build/installer.nsh` registers it for .pdf on Windows.

## Build

    cp -Rc ../screenshot-desktop/node_modules .   # or: npm install && node node_modules/electron/install.js
    npm test && npm run www && npm run test:app   # the pure parts, then the real app (opening, tabs, saving, OCR, quitting)
    npm run dist:win                              # dist/MES-PDF-Setup-1.0.0.exe (unsigned, like MES Screenshot)
    APPLE_API_KEY=~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 APPLE_API_KEY_ID=PAZX29S7Z3 APPLE_API_ISSUER=48353edb-bcf4-474b-9942-58d13d645de4 npm run dist:mac
    # then notarize + staple each DMG: xcrun notarytool submit <dmg> --key ... --wait ; xcrun stapler staple <dmg>

`node test/app-test.js "dist/mac-arm64/MES PDF.app/Contents/MacOS/MES PDF"` runs the app test on the finished program.

`./release.sh [mac] [win] [mas]` does all three kinds side by side (builds, notarizes, staples; logs in `dist/*.log`), after `npm run www` and the tests.
`test/sandbox.sh` = the App Store build in Apple's sandbox. `native/build.sh` makes `src/macos.node` again after a change in `native/macos.m`.

## Release (1.0.0 uploaded 2026-12-21; same steps for the next version)

1. GitHub release `pdf-v1.0.0` on matheasy/mes.fm with the two DMGs and the .exe.
2. `mes.fm/vercel.json`, next to the `/download/screenshot-*` lines (307, `"permanent": false`):
   `/download/pdf-mac` -> `MES-PDF-1.0.0-mac-arm64.dmg`, `/download/pdf-mac-intel` -> `MES-PDF-1.0.0-mac-x64.dmg`, `/download/pdf-windows` -> `MES-PDF-Setup-1.0.0.exe`.
3. `build_desktop_apps.py` APPS `pdf`: `mac="/download/pdf-mac"`, `macIntel="/download/pdf-mac-intel"`, `win="/download/pdf-windows"`, `release="https://github.com/matheasy/mes.fm/releases/tag/pdf-v1.0.0"`; run it with `--apply`, then `build_all_apps.py --apply`.
4. `mes.fm/pdf/desktop.json`: version and the same three links (the page then shows the download buttons; no rebuild).

**1.1.0** (built 2026-12-23): same steps with tag `pdf-v1.1.0` and the 1.1.0 file names. Mac App Store: upload the .pkg, then `node pdf-desktop/asc-submit.mjs --apply` once Apple has finished with 1.0.0.

**1.2.0** (2026-12-28): GitHub `pdf-v1.2.0`, links, `desktop.json` and `latest-desktop.json` done. Mac App Store: the .pkg is uploaded, but 1.0.0 is still waiting for review and Apple takes no second version before that: run `node pdf-desktop/asc-submit.mjs --apply` afterwards. Microsoft: nothing before 2027-01-14; then `./release.sh win` and upload the .msix. Also 5.: `mes.fm/apps/latest-desktop.json` (version + SHA-256 of the three files) makes the installed programs offer the update.

## Stores (every version goes to both)

- **Microsoft Store:** product MES PDF, Store ID 9NVN1FD0MVVB, identity `MathEasySolutions.MESPDF`. `npm run dist:win && npm run dist:msix`, upload the .msix in Partner Center. Texts and pictures: `store/listing.md`, `store/win-*.png`. The `runFullTrust` warning is expected (reason: a desktop program that opens and saves the PDFs the person picks).
- **Mac App Store:** app 6850415378 "MES PDF Desktop: Edit & Sign", bundle `fm.mes.pdfdesktop`, profile `build/MES_PDF_Mac_App_Store.provisionprofile` (git-ignored, download it again from developer.apple.com). `npm run dist:mas`, upload the .pkg with `xcrun altool --upload-app -t macos`. Pictures: `store/mac-*.png`.
  Checked in the sandbox: open, save into the same file, a second PDF as a tab, the print dialog (needs `com.apple.security.print`).
- After approval add the store links: `msstore` in `mes.fm/pdf/desktop.json` and the `pdf` entry of `build_desktop_apps.py`.
