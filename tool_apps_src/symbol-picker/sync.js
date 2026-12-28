/* node tool_apps_src/symbol-picker/sync.js : copies the symbols of mes.fm/symbols (js/symbols.js) into mes.fm/main_js/symbol-picker.js.
   --check = only say whether the copy is up to date (exit 1 when it is not; used by symbol-picker-tests.js). */
"use strict";
const fs = require("fs"), path = require("path"), R = path.resolve(__dirname, "../../mes.fm"), F = path.join(R, "main_js/symbol-picker.js");
const s = fs.readFileSync(path.join(R, "symbols/js/symbols.js"), "utf8"), a = s.indexOf("var CATEGORIES = "), b = s.indexOf("\n\t];", a);
if (a < 0 || b < 0) throw new Error("CATEGORIES not found in symbols.js");
const C = new Function("return " + s.slice(a + 17, b + 3))();
const row = i => { const x = [i.c, i.n, i.k || "", i.l || ""]; while (!x[x.length - 1]) x.pop(); return JSON.stringify(x); };
const want = "/* SYMBOLS:START */\n\tvar DATA = [\n" + C.map(c => "\t\t[" + JSON.stringify(c.name) + ", [" + c.items.map(row).join(",") + "]]").join(",\n") + "\n\t];\n\t/* SYMBOLS:END */";
const t = fs.readFileSync(F, "utf8"), n = t.replace(/\/\* SYMBOLS:START \*\/[\s\S]*?\/\* SYMBOLS:END \*\//, () => want);
if (process.argv[2] === "--check") { if (n !== t) { console.log("symbol-picker.js has an old list: run node tool_apps_src/symbol-picker/sync.js"); process.exit(1); } }
else { fs.writeFileSync(F, n); console.log(C.reduce((x, c) => x + c.items.length, 0) + " symbols"); }
