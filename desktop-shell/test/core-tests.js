/* node test/core-tests.js : the pure parts of the shell, and every app.json */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), C = require("../src/core.js"), info = require("../app-info.js");
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x)); } }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const cfg = { types: [{ name: "Text", exts: ["txt", "log"] }, { name: "Table", exts: ["csv"] }], anyFile: true, never: ["pdf"], defExt: "txt", writes: ["txt", "csv"] }, shut = Object.assign({}, cfg, { anyFile: false }), W = path.win32;
eq(["a.TXT", "a.b.csv", "noext", ".hidden", ""].map(C.extOf), ["txt", "csv", "", "hidden", ""], "endings");
ok(C.canOpen(cfg, "a.txt") && C.canOpen(cfg, "a.xyz") && !C.canOpen(cfg, "a.pdf") && !C.canOpen(shut, "a.xyz") && !C.canOpen(cfg, null), "which files it opens");
eq(C.filesFromArgv(["app", "--x", "a.txt", "C:\\b\\c.csv", "a.txt", "mespdf://open", "z.pdf"], "C:\\d", cfg, W), ["C:\\d\\a.txt", "C:\\b\\c.csv"], "files on the command line");
eq(C.filesFromArgv(["app", "file:///tmp/a%20b.txt"], "/", cfg, path.posix), ["/tmp/a b.txt"], "file:// names");
ok(C.pathKey("/A/É.txt", "darwin") === C.pathKey("/a/e\u0301.TXT".replace("e", "É".normalize("NFD")[0]), "darwin") && C.pathKey("C:/A/b", "win32") === "c:\\a\\b" && C.pathKey("/A", "linux") === "/A", "one key per file");
const R = "/x/www", pp = path.posix; eq(["mes-app://t/", "mes-app://t/js/a.js?v=1", "mes-app://t/../../etc/passwd", "mes-app://t/%2e%2e%2f%2e%2e%2fetc", "mes-app://t/a%00b", "mes-app://t/a%5cb", "nonsense"].map(u => C.assetPath(R, u, pp)), ["/x/www/index.html", "/x/www/js/a.js", "/x/www/etc/passwd", null, null, null, null], "only files of the app are served");
eq([C.safeName('a/b:c*?"<>|.txt'), C.safeName("", "txt"), C.safeName("  .x. ", "md"), C.safeName("note", "txt"), C.safeName("a.md", "txt")], ["a-b-c-.txt", "Untitled.txt", "x.md", "note.txt", "a.md"], "file names");
ok(C.reserved("con.txt") && C.reserved("LPT1") && !C.reserved("console.txt"), "names Windows keeps for itself");
eq([C.windowTitle({ name: "a", dirty: true }, "App"), C.windowTitle({ name: "a" }, "App"), C.windowTitle(null, "App")], ["● a – App", "a – App", "App"], "window title");
ok(C.closeQuestion([], "x") === null && C.closeQuestion(["a"]).buttons.join() === "Save,Cancel,Don't Save" && /and 2 more/.test(C.closeQuestion("abcdefghij".split("")).detail), "the question about unsaved work");
eq([{ code: "ENOENT" }, { code: "EPERM" }, {}].map(C.domName), ["NotFoundError", "NoModificationAllowedError", ""], "problem names the page knows"); ok(/read-only/.test(C.friendly({ code: "EROFS" }, "a")) && /disk is full/.test(C.friendly({ code: "ENOSPC" })), "problems in plain words");
const scr = [{ x: 0, y: 0, width: 1440, height: 900 }]; ok(C.fitBounds({ x: 10, y: 10, width: 900, height: 700 }, scr) && !C.fitBounds({ x: 5000, y: 10, width: 900, height: 700 }, scr) && !C.fitBounds({ x: 0, y: 0, width: 100, height: 100 }, scr) && !C.fitBounds(null, scr), "a window that is off the screen is not restored");
eq(C.pushRecent([{ path: "/a" }, { path: "/B" }], { path: "/b" }, "darwin").map(x => x.path), ["/b", "/a"], "recent files"); ok(C.pushRecent(Array.from({ length: 30 }, (_, i) => ({ path: "/" + i })), { path: "/x" }, "darwin").length === 12, "twelve at most");
eq(C.saveFilters(cfg, "a.csv").map(f => f.extensions[0]), ["csv", "txt", "*"], "Save As offers the file's own kind first"); eq(C.saveFilters(cfg, "a.py").map(f => f.extensions[0]), ["py", "txt", "csv", "*"], "and keeps an ending it does not know");
for (const id of fs.readdirSync(path.join(__dirname, "..", "apps")).filter(x => fs.existsSync(path.join(__dirname, "..", "apps", x, "app.json")))) {
	const A = info(id), cmds = JSON.stringify(A.menu || {}).match(/"cmd":"[^"]+"/g) || [], page = fs.readFileSync(path.join(A.dir, "page.js"), "utf8") + fs.readFileSync(path.join(__dirname, "../src/desk.js"), "utf8");
	ok(A.id === id && /^fm\.mes\.[a-z]+$/.test(A.appId) && /^MES /.test(A.name) && /^\d+\.\d+\.\d+$/.test(A.version) && /^https:\/\/mes\.fm\//.test(A.web) && /^MathEasySolutions\.MES[A-Za-z]+$/.test(A.msIdentity), id + ": names and version");
	ok(new Set(A.exts).size === A.exts.length && A.exts.every(e => /^[a-z0-9]+$/.test(e)), id + ": every ending once"); ok(!(A.never || []).some(e => A.exts.includes(e)), id + ": opens nothing it says it never opens");
	cmds.forEach(c => { c = JSON.parse("{" + c + "}").cmd; ok(new RegExp('(^|[{,\\s])"?' + c + '"?:', "m").test(page) || page.includes('"' + c + '"') || (/^chart-/.test(c) && page.includes('"' + c.slice(6) + '"')), id + ": menu command " + c + " exists in the page"); });
	const keys = []; JSON.stringify(A.menu || {}, (k, v) => { if (k === "key" && typeof v === "string") keys.push(v); return v; }); const own = ["CmdOrCtrl+N", "CmdOrCtrl+O", "CmdOrCtrl+S", "CmdOrCtrl+Shift+S", "CmdOrCtrl+P", "CmdOrCtrl+W", "CmdOrCtrl+Z", "CmdOrCtrl+F", "CmdOrCtrl+=", "CmdOrCtrl+-", "CmdOrCtrl+0"].concat(A.docs === "library" ? ["CmdOrCtrl+N"] : []); const dup = keys.filter((k, i) => keys.indexOf(k) !== i || (own.includes(k) && !(A.docs === "library" && k === "CmdOrCtrl+N"))); eq(dup, [], id + ": no shortcut used twice");
	ok(!/'/.test(A.nsh.split("\n").filter(l => /ApplicationDescription/.test(l)).join("").replace(/^[^']*'|'$/g, "")), id + ": installer text"); ok(A.docTypes.length >= A.types.length, id + ": Mac file types");
}
(async () => {
	const d = fs.mkdtempSync(path.join(os.tmpdir(), "core-")), f = path.join(d, "a.txt"), t = path.join(d, "tmp"); await C.writeSafely(fs.promises, f, Buffer.from("one"), t); await C.writeSafely(fs.promises, f, Buffer.from("two!"), t);
	ok(fs.readFileSync(f, "utf8") === "two!" && !fs.readdirSync(t).length, "a file is written and no copy is left behind"); let k = 0; const broken = Object.assign({}, { readFile: fs.promises.readFile, mkdir: fs.promises.mkdir, stat: fs.promises.stat, rm: fs.promises.rm, writeFile: (p, b) => (p === f && !k++ ? fs.promises.writeFile(p, "t").then(() => { throw Object.assign(new Error("x"), { code: "ENOSPC" }); }) : fs.promises.writeFile(p, b)) });
	let e = null; await C.writeSafely(broken, f, Buffer.from("three"), t).catch(x => { e = x; }); ok(e && fs.readFileSync(f, "utf8") === "two!", "a save that breaks off leaves the old file"); fs.rmSync(d, { recursive: true });
	console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
})();
