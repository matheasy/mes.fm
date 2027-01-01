# shared-game-kit

- **`main_js/game-kit.js` + `api/arcade.js`** (2026-12-30): what a new arcade game needs for Hive and for keeping its save, written once. Used by /clicker, /rock-rumble, /jet-ski-racing. The older games (blocks, dyeburst, hover-racer ...) keep their own copies.
- **`MESGameKit.make({game, name, lib, toast, desc})`** -> `login(box)`, `saveBox(box, record)` (custom_json `lib.ID` through Keychain, then the API), `board(box, key, columns)`. **`MESGameKit.backup(box, {app, name, folder, file, ext, text(), restore(text), code, toast})`** = file, text, cloud (MESCloud) and Hive (encrypted) copies; returns `{changed()}`.
- **The lib contract** (each game's `lib.js`): `ID`, `LOW` (1 = less is better), `verify(record)` -> `{ok, board, sc, n, key}` or `{ok: false, err}`, `boardOk(key)`, `parseHistory(rows, account)`. A board that starts with `d:YYYY-MM-DD` is daily: ranked on its day or the day after only. `key` = what makes a game an exact copy of another one.
- **Add a game**: `cp` its lib to `mes.fm/api/_<name>-lib.js`, one line in `GAMES` of `api/arcade.js`, `pre_js` hive.js, hive-store.js, cloud-files.js, score-share.js, game-kit.js. Rules must use only + - * / sqrt floor (no sin, pow, exp), or the replay differs between browsers and the server.
- The leaderboard with names (no Hive account) is in `shared-arcade-names.md`.
- Redis prefix `arc:`; no new environment variable. On localhost / `?mock=1` everything runs in localStorage `mes-gamekit:mock`. Tests: `node tool_apps_src/arcade-api-tests.js` (fake Redis + Hive node).
