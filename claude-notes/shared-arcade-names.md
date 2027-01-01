# shared-arcade-names

- **`main_js/arcade-names.js` (`MESArcadeNames`) + the acts `name` / `rename` / `forget` of `api/arcade.js`** (2026-12-31, /edits a0f9671af676): an online leaderboard with player names for children without a Hive account. Used by /rock-rumble and /jet-ski-racing, next to their Hive boards.
- **`MESArcadeNames.make({game, lib, toast, onName})`** -> `name()`, `ask()` (makes up a name like "Sunny Otter" when there is none), `nameBox(box, done)`, `postBox(box, record, done)`, `board(box, key, columns, empty)`. Name and a random secret are in localStorage `mes-arcade:me`, shared by the games; only a short piece of a hash of it is public.
- **Names** go through `cleanName` of the avatar kit, on the page and again on the server: letters and numbers, 16 characters, no rude words, no long numbers. The page asks for a nickname, never a real name.
- **The server** replays the whole record with the game's own lib (`verify`), exactly like the Hive boards, and keeps the best 200 per board. Limits: 80 posts an hour per address, 9,000 characters. Redis: `arc:nb:` boards, `arc:nr:` records, `arc:nn:` names, `arc:ns:`, `arc:nv:`. No new environment variable.
- **Add a game**: allow its key for the name acts in `api/arcade.js`, put `/main_js/arcade-names.js?v=...` last in `pre_js`. The avatar kit must be loaded too (without it the page only strips signs; the server still checks fully).
- **On localhost / `?mock=1`** nothing is sent: boards live in `mes-arcade:mock`. Tests: `node tool_apps_src/arcade-api-tests.js`.
