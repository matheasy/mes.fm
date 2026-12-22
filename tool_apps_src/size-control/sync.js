/* node tool_apps_src/size-control/sync.js : copies size.js into mes.fm/main_js/photo-prep.js (which has to work on its own, on any page).
   --check = only say whether the copy is up to date (exit 1 when it is not; used by size-control-tests.js). */
var fs = require("fs"), path = require("path"), src = path.join(__dirname, "size.js"), dst = path.join(__dirname, "../../mes.fm/main_js/photo-prep.js");
var A = "/* SIZE-CONTROL:START (copy of tool_apps_src/size-control/size.js: edit there, then run its sync.js) */\n", B = "/* SIZE-CONTROL:END */\n";
var t = fs.readFileSync(dst, "utf8"), i = t.indexOf(A), j = t.indexOf(B), want = A + fs.readFileSync(src, "utf8").trim() + "\n" + B;
if (i < 0 || j < 0) { if (process.argv[2] === "--check") { console.log("no copy in photo-prep.js"); process.exit(1); } t = want + t; }
else { if (t.slice(i, j + B.length) === want) { console.log("size control in photo-prep.js: up to date"); process.exit(0); } t = t.slice(0, i) + want + t.slice(j + B.length); }
if (process.argv[2] === "--check") { console.log("photo-prep.js has an old copy: run node tool_apps_src/size-control/sync.js"); process.exit(1); }
fs.writeFileSync(dst, t); console.log("copied into photo-prep.js");
