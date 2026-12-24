# desktop-shell

One Electron program for all MES desktop apps. `apps/<id>/` holds what differs: `app.json` (name, ids, file types, how documents open),
`build.py` (text changes to the web page), `icon.png`, `test.js`, and `store/` (texts, pictures).

| Step | Command |
|---|---|
| Once | copy `node_modules/` and `vendor-cache/` from another checkout (or `npm install`) |
| Make the pages | `python3 build-www.py <app>` (from `mes.fm/<slug>/`, after `build_tool_apps.py`) |
| Try it | `MES_APP=<app> npm start` |
| Tests | `npm test` and `node test/apps.js [app ...]` (add `MES_BIN=<path of a built program>` to test a build) |
| Test inside Apple's sandbox | `test/sandbox.sh <app>` (after `./release.sh <app> mas`) |
| Mac App Store profile (once per app, yearly) | `node profiles.mjs <app>` |
| Build, sign, notarize | `./release.sh <app>` (or only `mac`, `win`, `mas`) into `out/<app>/dist/` |
| Store pictures | `python3.14 store-art.py <app>`, `node shots.js <app>` |
| Mac App Store | `xcrun altool --upload-app -t macos -f <pkg> --apiKey ... --apiIssuer ...`, then `node asc-submit.mjs <app> --apply` |
| GitHub release | tag `<app>-v<version>` with the two .dmg files and the Setup .exe, then the `/download/<app>-...` lines in `mes.fm/vercel.json` |
| Microsoft Store | Partner Center: upload the .msix, texts from `store/listing.json`, pictures `win-*.png` |

A new app: make `apps/<id>/` like the others, reserve its names, add it to `build_desktop_apps.py`, give the page a `mes-deskcard` and a
`mes.fm/<slug>/desktop.json`. The traps already hit are in `claude-notes/desktop-shell.md`.
