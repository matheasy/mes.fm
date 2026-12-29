/* node test/core-tests.js : the pure parts of the MES PDF desktop app */
"use strict";
const C = require("../src/core.js"), path = require("path"), fs = require("fs"), os = require("os");
let n = 0, bad = 0;
function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
const W = path.win32, X = path.posix;
eq(C.filesFromArgv(["MES PDF.exe", "C:\\Users\\x\\My file.PDF"], "C:\\", W), ["C:\\Users\\x\\My file.PDF"], "windows double-click");
eq(C.filesFromArgv(["app", "--allow-file-access", "b.pdf", "/t/a.pdf", "/t/a.pdf", "notes.txt", "."], "/home/x", X), ["/home/x/b.pdf", "/t/a.pdf"], "relative, repeated, switches, other files");
eq(C.filesFromArgv(["/x/first.pdf"], "/", X), [], "the program's own name is not a file"); eq(C.filesFromArgv(null, "/", X), [], "nothing");
if (process.platform !== "win32") eq(C.filesFromArgv(["a", "file:///t/a%20b.pdf"], "/", X), ["/t/a b.pdf"], "file: link");
eq(C.pathKey("/A/b.PDF", "darwin") === C.pathKey("/a/B.pdf", "darwin"), true, "mac ignores capitals"); eq(C.pathKey("C:/A/b.pdf", "win32") === C.pathKey("c:\\a\\B.pdf", "win32"), true, "windows slashes");
eq(C.pathKey("/A.pdf", "linux") === C.pathKey("/a.pdf", "linux"), false, "linux does not"); eq(C.pathKey("/e\u0301.pdf", "darwin") === C.pathKey("/\u00e9.pdf", "darwin"), true, "accents stored two ways");
eq(C.assetPath("/www", "mes-app://pdf/", X), "/www/index.html", "home page"); eq(C.assetPath("/www", "mes-app://pdf/js/pdf.js?v=1", X), "/www/js/pdf.js", "asset");
eq(C.assetPath("/www", "mes-app://pdf/..%2f..%2fetc/passwd", X), null, "no way out of www"); eq(C.assetPath("C:\\www", "mes-app://pdf/..%5c..%5cx", W), null, "nor with backslashes"); eq(C.assetPath("/www", "nonsense", X), null, "not a link");
eq(C.safeName("a/b:c*?.pdf"), "a-b-c-.pdf", "bad characters"); eq(C.safeName(" ..  "), "document.pdf", "empty name"); eq(C.safeName("scan"), "scan.pdf", "ending added");
eq(C.windowTitle({ name: "a.pdf", dirty: true }), "● a.pdf – MES PDF", "title"); eq(C.windowTitle({}), "MES PDF", "no file");
eq(C.closeQuestion([]), null, "nothing unsaved"); eq(C.closeQuestion(["a.pdf"]).message, "Save the changes to a.pdf?", "one"); eq(C.closeQuestion(["a", "b"]).buttons, ["Save all", "Cancel", "Don't save"], "two"); eq(/and 2 more/.test(C.closeQuestion("abcdefghij".split("")).detail), true, "long list");
eq(/read-only/.test(C.friendly({ code: "EPERM" }, "a.pdf")), true, "read-only message"); eq(C.friendly(new Error("x")), "x", "other errors as they are");
eq(C.parseLink("mespdf://open?name=Form%20%26%20co.pdf&size=123"), { name: "Form & co.pdf", size: 123 }, "link from mes.fm/pdf"); eq([C.parseLink("mespdf://open"), C.parseLink("mespdf://open/?name=x.exe&size=3"), C.parseLink("mespdf://open?name=a.pdf&size=-1")], [{}, {}, {}], "only starts the app"); eq([C.parseLink("https://mes.fm"), C.parseLink("mespdf://delete?name=a.pdf&size=1"), C.parseLink("")], [null, null, null], "other links"); eq(C.parseLink("mespdf://open?name=..%2F..%2Fetc%2Fa.pdf&size=9").name, "a.pdf", "no folders");
eq(C.linkFromArgv(["MES PDF.exe", "--x", "mespdf://open"]), "mespdf://open", "link on Windows' command line"); eq(C.filesFromArgv(["a", "mespdf://open?name=a.pdf"], "/", X), [], "is not taken for a file");
const DL = [{ file: "Form.pdf", size: 9, mtimeMs: 1e6 }, { file: "Form (1).pdf", size: 9, mtimeMs: 1.1e6 }, { file: "Form (2).pdf", size: 8, mtimeMs: 1.2e6 }, { file: "Other.pdf", size: 9, mtimeMs: 1.2e6 }];
eq(C.pickDownload(DL, { name: "Form.pdf", size: 9 }, 1.2e6).file, "Form (1).pdf", "the newest copy with the right size"); eq(C.pickDownload(DL, { name: "Form.pdf", size: 9 }, 9e6), null, "not an old one"); eq(C.pickDownload(DL, { name: "Form.pdf", size: 7 }, 1.2e6), null, "size has to fit");
const A = [{ x: 0, y: 25, width: 1440, height: 875 }];
eq(C.fitBounds({ x: 10, y: 30, width: 900, height: 700 }, A), { x: 10, y: 30, width: 900, height: 700 }, "window back where it was"); eq(C.fitBounds({ x: 3000, y: 30, width: 900, height: 700 }, A), null, "screen gone"); eq(C.fitBounds(null, A), null, "first start");
(async () => {
	const d = fs.mkdtempSync(path.join(os.tmpdir(), "mespdf-")), f = path.join(d, "a.pdf"), t = path.join(d, "tmp"), F = fs.promises, pdf = s => new Uint8Array(Buffer.from("%PDF-1.7 " + s));
	await C.writeSafely(F, f, pdf("one"), t); eq(fs.readFileSync(f, "latin1"), "%PDF-1.7 one", "new file"); const ino = fs.statSync(f).ino;
	await C.writeSafely(F, f, pdf("two"), t); eq(fs.readFileSync(f, "latin1"), "%PDF-1.7 two", "written over"); eq(fs.statSync(f).ino, ino, "still the same file on disk"); eq(fs.readdirSync(t), [], "no copy left behind");
	let msg = ""; await C.writeSafely(F, f, new Uint8Array([1, 2, 3, 4, 5, 6]), t).catch(e => { msg = e.message; }); eq(/not complete/.test(msg), true, "never writes something that is not a PDF"); eq(fs.readFileSync(f, "latin1"), "%PDF-1.7 two", "and leaves the file alone");
	let calls = 0; const broken = Object.assign({}, { readFile: F.readFile, mkdir: F.mkdir, rm: F.rm, stat: F.stat, writeFile: async (p, b) => { if (p === f && !calls++) { await F.writeFile(p, b.slice(0, 6)); const e = new Error("full"); e.code = "ENOSPC"; throw e; } return F.writeFile(p, b); } });
	msg = ""; await C.writeSafely(broken, f, pdf("three"), t).catch(e => { msg = e.code; }); eq(msg, "ENOSPC", "disk full is reported"); eq(fs.readFileSync(f, "latin1"), "%PDF-1.7 two", "disk full: the old PDF is put back");
	fs.chmodSync(f, 0o444); msg = ""; if (process.getuid && process.getuid() !== 0) { await C.writeSafely(F, f, pdf("four"), t).catch(e => { msg = e.code; }); eq(msg, "EACCES", "read-only file"); eq(fs.readFileSync(f, "latin1"), "%PDF-1.7 two", "read-only file untouched"); }
	fs.rmSync(d, { recursive: true, force: true });
	/* recent PDFs */
	const mk = (p, t) => ({ path: p, time: t });
	let l = C.pushRecent([mk("/a/x.pdf", 1), mk("/a/y.pdf", 2)], mk("/A/X.pdf", 3), "darwin"); eq(l.map(x => x.path), ["/A/X.pdf", "/a/y.pdf"], "opened again: one line, on top (a Mac ignores capitals)");
	eq(C.pushRecent([mk("/a/x.pdf", 1)], mk("/a/X.pdf", 2), "linux").length, 2, "Linux does not"); eq(C.pushRecent(Array.from({ length: 40 }, (_, i) => mk("/f" + i + ".pdf", i)), mk("/n.pdf", 99), "darwin").length, 30, "30 at most");
	eq(C.dropRecent([mk("C:\\D\\x.pdf"), mk("C:\\y.pdf")], "c:/d/X.PDF", "win32").map(x => x.path), ["C:\\y.pdf"], "taken off the list");
	eq([C.readRecent("broken"), C.readRecent("null"), C.readRecent('{"off":true,"list":[{"path":"/a.pdf","time":5,"bm":"QQ=="},{"path":"/etc/hosts"},null]}')], [{ off: false, list: [] }, { off: false, list: [] }, { off: true, list: [{ path: "/a.pdf", time: 5, bm: "QQ==" }] }], "a damaged list, and only PDFs");
	eq(C.recentLabels([mk("/t/2025/form.pdf"), mk("/t/2026/Form.pdf"), mk("/t/A & B.pdf")], require("path").posix), ["form.pdf \u2013 2025", "Form.pdf \u2013 2026", "A && B.pdf"], "menu lines");
	eq([/not there any more/.test(C.recentTrouble("ENOENT", "x.pdf", true).message), /did not let/.test(C.recentTrouble("EPERM", "x.pdf", true).message)], [true, true], "moved, or no permission");
	eq([C.strayApp("/Volumes/MES PDF 1.2.0-arm64/MES PDF.app/x"), C.strayApp("/private/var/folders/a/AppTranslocation/B/d/MES PDF.app/x"), C.strayApp("/Applications/MES PDF.app/x"), C.strayApp("C:\\x.exe")], [true, true, false, false], "started from the download");
	console.log(n - bad + "/" + n + " passed"); if (bad) process.exit(1);
})();
