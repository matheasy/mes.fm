/* Which tool is offered for a text or file: node app-bundles/tools/test-take.mjs */
import "./tool-extra-1-lib.js"; import fs from "node:fs";
const T = globalThis.MESTake; let n = 0, bad = 0;
const is = (got, first, has = []) => { n++; const l = got.map(x => x.s + (x.k ? ":" + x.k : "")); if ((l[0] || "") !== first || has.some(h => !l.includes(h)) || got.some(x => !x.t)) { bad++; console.log("BAD", first, l); } };
is(T.forText("budget"), "define", ["pronounce", "translate"]); is(T.forText("  ice cream "), "define"); is(T.forText("Größe"), "define"); is(T.forText("mes.fm"), "domain-lookup", ["file-check:url", "ping"]); is(T.forText("https://www.example.co.uk/a?b=1"), "domain-lookup");
is(T.forText("e.g."), "translate"); is(T.forText("3.14"), ""); is(T.forText(""), ""); is(T.forText("$x^2$"), "latex"); is(T.forText("\\frac{1}{2}"), "latex"); is(T.forText("aGVsbG8gd29ybGQgMTIz"), "cryptography"); is(T.forText("Where is the train station, please?"), "translate", ["speedreader"]);
is(T.forText("word ".repeat(80)), "speedreader", ["ai-detector", "translate"]); is(T.forText("photo.jpg"), "translate"); is(T.forText("5d41402abc4b2a76b9719d911017c592"), "cryptography"); is(T.forText("你好"), "define");
const f = (name, type = "") => ({ name, type }); is(T.forFiles([f("a.jpg", "image/jpeg")]), "translate:pic", ["exif-viewer", "ai-detector:pic", "ascii", "latex:pic", "font-finder", "parallax"]); is(T.forFiles([f("a.HEIC")]), "translate:pic"); is(T.forFiles([f("a.mov", "video/quicktime")]), "ai-detector:pic"); is(T.forFiles([f("a.pdf")]), "translate:pic");
is(T.forFiles([f("a.ttf")]), "fonts:file"); is(T.forFiles([f("a.txt", "text/plain")]), "speedreader"); is(T.forFiles([f("a.exe")]), "file-check", ["cryptography:file"]); is(T.forFiles([f("a.jpg"), f("b.png")]), "translate:pic", ["parallax"]); is(T.forFiles([f("a.jpg"), f("b.zip")]), "file-check"); is(T.forFiles([]), "");
/* every tool named is in the app, and tool-extra-2.js knows how to hand things to it */
const cfg = JSON.parse(fs.readFileSync(new URL("./bundle.json", import.meta.url))), all = cfg.groups.flatMap(g => g.tools), src = fs.readFileSync(new URL("./tool-extra-2.js", import.meta.url), "utf8");
for (const k of Object.keys(T.labels)) { const s = k.split(":")[0]; n++; if (!all.includes(s) || !src.includes('"' + s + '": function')) { bad++; console.log("BAD no way into", s); } }
console.log(n - bad + "/" + n + " ok"); process.exit(bad ? 1 : 0);
