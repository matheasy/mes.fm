// Joins tool_apps_src/avatar/kit/*.js into the one self-contained file mes.fm/main_js/avatar-kit.js (window.MESAvatar).
//   node tool_apps_src/avatar/make-kit.js
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, 'kit');
const parts = fs.readdirSync(dir).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
const head = `/* MESAvatar: draws the people made on mes.fm/avatar, for any mes.fm page or app. Self-contained: no network, no other file.
   MADE BY tool_apps_src/avatar/make-kit.js from tool_apps_src/avatar/kit/*.js: edit those, never this file.

   MESAvatar.current()                      the chosen avatar on this device, or null (localStorage "mes-avatar:v1")
   MESAvatar.list()                         every saved avatar
   MESAvatar.draw(ctx, avatar, x, y, size, {crop: "full" | "face" | "bust", round: true, bg: true | "#rrggbb", pet: true, rel: true})
                                            fills the square x, y, size, size; synchronous; the context is left as it was
   MESAvatar.encode(avatar) / decode(code)  short share code ("A1..."); decode also takes a whole mes.fm/avatar link; null = not a code
   MESAvatar.useCode(code)                  save a pasted code on this device and make it current() (for the phone apps) */
(function (root) {
"use strict";
`;
const tail = `
root.MESAvatar = API;
if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
`;
const out = head + parts.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n').replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + tail;   // ASCII only: works on a page of any charset
const file = path.join(__dirname, '../../mes.fm/main_js/avatar-kit.js');
if (process.argv.includes('--check')) { if (fs.readFileSync(file, 'utf8') !== out) { console.error('avatar-kit.js is out of date: run node tool_apps_src/avatar/make-kit.js'); process.exit(1); } }
else { fs.writeFileSync(file, out); console.log('avatar-kit.js', out.length, 'bytes'); }
