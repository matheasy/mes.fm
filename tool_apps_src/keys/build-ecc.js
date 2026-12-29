/* node tool_apps_src/keys/build-ecc.js <folder of @noble/curves> <folder of @noble/hashes> : makes mes.fm/keys/js/vendor/ecc.js (window.KVEcc), the
   maths behind "private key -> public key". Get the folders with `npm pack @noble/curves@1.9.7 @noble/hashes@1.8.0` and unpack them. No bundler:
   the CommonJS files are put side by side as they are. */
const fs = require("fs"), path = require("path"), [C, H] = process.argv.slice(2).map(x => path.resolve(x)), mods = {}, ids = [];
function find(from, r) { let f = r.startsWith("@noble/hashes/") ? path.join(H, r.slice(14)) : path.resolve(path.dirname(from), r); if (!f.endsWith(".js")) f += ".js"; return f; }
function add(f) {
	const id = (f.startsWith(C) ? "c" + f.slice(C.length) : "h" + f.slice(H.length)).replace(/\.js$/, ""); if (id in mods) return id; mods[id] = ""; const s = fs.readFileSync(f, "utf8").replace(/\/\/# sourceMappingURL.*/g, "");
	mods[id] = s.replace(/require\("([^"]+)"\)/g, (m, r) => 'require("' + add(find(f, r)) + '")'); ids.push(id); return id;
}
const a = add(path.join(C, "secp256k1.js")), b = add(path.join(H, "legacy.js")), ver = d => JSON.parse(fs.readFileSync(path.join(d, "package.json"))).version;
const out = `/* secp256k1 and RIPEMD-160 from @noble/curves ${ver(C)} and @noble/hashes ${ver(H)}, MIT License, (c) Paul Miller (paulmillr.com). Put together by tool_apps_src/keys/build-ecc.js */
(function (root) {
"use strict";
var defs = {\n${ids.map(i => JSON.stringify(i) + ": function (exports, require, module) {\n" + mods[i] + "\n}").join(",\n")}\n}, done = {};
function req(i) { if (!done[i]) { var m = done[i] = { exports: {} }; defs[i](m.exports, req, m); } return done[i].exports; }
var K = req("${a}").secp256k1, api = { pub: function (d) { return K.getPublicKey(d, true); }, ripemd160: req("${b}").ripemd160 };
if (typeof module === "object" && module.exports) module.exports = api; else root.KVEcc = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
`;
fs.writeFileSync(path.join(__dirname, "../../mes.fm/keys/js/vendor/ecc.js"), out); console.log("ecc.js", out.length, ids.length + " parts");
