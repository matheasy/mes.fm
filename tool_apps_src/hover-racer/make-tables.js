// node tool_apps_src/hover-racer/make-tables.js [--apply]
// Writes the physics tables of every track (H.tableOf of the freshly built track) between TABLES:BEGIN / TABLES:END in lib.js,
// then copies lib.js to mes.fm/api/_hover-lib.js. Re-run after changing any track or the track builder. Dry run without --apply.
"use strict";
var fs = require("fs"), path = require("path");
var LIB = path.join(__dirname, "lib.js"), API = path.join(__dirname, "../../mes.fm/api/_hover-lib.js");
var H = require(LIB), out = {};
H.TRACKS.forEach(function (d) { out[d.id] = H.tableOf(H.buildRaw(d.id)); console.log(d.id, "N", H.buildRaw(d.id).N, out[d.id].length, "chars"); });
var src = fs.readFileSync(LIB, "utf8");
var block = "\t/* TABLES:BEGIN (made by tool_apps_src/hover-racer/make-tables.js: never edit by hand) */\n\tH.TABLES = {\n" +
	Object.keys(out).map(function (k) { return "\t\t" + k + ": \"" + out[k] + "\""; }).join(",\n") + "\n\t};\n\t/* TABLES:END */";
var next = src.replace(/\t\/\* TABLES:BEGIN[\s\S]*?\/\* TABLES:END \*\//, block);
if (process.argv.indexOf("--apply") < 0) { console.log(next === src ? "no change" : "would change lib.js (pass --apply)"); process.exit(0); }
fs.writeFileSync(LIB, next); fs.copyFileSync(LIB, API);
console.log("wrote lib.js and", path.relative(process.cwd(), API));
