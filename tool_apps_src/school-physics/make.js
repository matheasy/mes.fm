/* Writes the topic list from lib.js into content.html (between the LIST comments), so the page works and is searchable without scripts. */
const fs = require("fs"), path = require("path"), S = require("./lib.js"), f = path.join(__dirname, "content.html");
const s = fs.readFileSync(f, "utf8"), a = "<!-- LIST -->", b = "<!-- /LIST -->", i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < 0) throw new Error("LIST markers missing");
fs.writeFileSync(f, s.slice(0, i + a.length) + "\n" + S.html() + "\n" + s.slice(j)); console.log(S.items().length + " points, " + S.items().filter(x => x.gap).length + " gaps");
