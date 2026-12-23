/* node tool_apps_src/school-physics-tests.js : the School Physics list: every link has a page, ids are unique, content.html is up to date. */
const fs = require("fs"), path = require("path"), S = require("./school-physics/lib.js"), R = path.join(__dirname, "..", "mes.fm"); let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } }
const all = S.items(), ids = new Set(S.TOPICS.map(t => "t-" + t.id)); ok(S.TOPICS.length === new Set(S.TOPICS.map(t => t.id)).size, "topic ids");
all.forEach(i => { ok(!ids.has(i.id), "id twice: " + i.id); ids.add(i.id); ok(/^(G|A|GA)$/.test(i.lv), "level " + i.id); ok(i.learn.length > 10 && /[.]$/.test(i.learn), "learn " + i.id); ok(i.links.length || i.gap, "no page and no gap: " + i.id); i.links.forEach(l => { ok(l[1], "no name for " + l[0]); ok(fs.existsSync(path.join(R, l[0], "index.html")) || fs.existsSync(path.join(R, l[0] + ".html")), "missing page /" + l[0]); }); });
const c = fs.readFileSync(path.join(__dirname, "school-physics", "content.html"), "utf8"); ok(c.includes(S.html()), "content.html is old: run make.js");
(c.replace(/<!-- LIST -->[^]*<!-- \/LIST -->/, "").match(/href="\/([a-z0-9-]+)"/g) || []).forEach(h => { const s = h.slice(7, -1); ok(fs.existsSync(path.join(R, s, "index.html")) || fs.existsSync(path.join(R, s + ".html")), "missing page /" + s); });
console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
