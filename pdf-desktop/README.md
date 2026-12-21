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

## Release (needs the owner's OK)

1. GitHub release `pdf-v1.0.0` on matheasy/mes.fm with the two DMGs and the .exe.
2. `mes.fm/vercel.json`, next to the `/download/screenshot-*` lines (307, `"permanent": false`):
   `/download/pdf-mac` -> `MES-PDF-1.0.0-mac-arm64.dmg`, `/download/pdf-mac-intel` -> `MES-PDF-1.0.0-mac-x64.dmg`, `/download/pdf-windows` -> `MES-PDF-Setup-1.0.0.exe`.
3. `build_desktop_apps.py` APPS `pdf`: `mac="/download/pdf-mac"`, `macIntel="/download/pdf-mac-intel"`, `win="/download/pdf-windows"`, `release="https://github.com/matheasy/mes.fm/releases/tag/pdf-v1.0.0"`; run it with `--apply`, then `build_all_apps.py --apply`.
4. `mes.fm/pdf/desktop.json`: version and the same three links (the page then shows the download buttons; no rebuild).

## Stores (needs the owner)

- **Microsoft Store:** Partner Center > new product "MES PDF" > reserve the name; put its Package/Identity/Name in `build-msix.py`; `npm run dist:win && npm run dist:msix`; upload the .msix.
- **Mac App Store:** App ID `fm.mes.pdfdesktop` + a Mac App Store provisioning profile saved as `build/MES_PDF_Mac_App_Store.provisionprofile` (git-ignored), new macOS app in App Store Connect; `npm run dist:mas`.
  Not built or tested yet. In the sandbox, writing back to PDFs opened by double-click has to be checked first.
