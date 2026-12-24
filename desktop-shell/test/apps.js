// node test/apps.js [app ...]: runs every app's own test (apps/<id>/test.js) with the real program, side by side
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(root, "apps")).filter((a) => fs.existsSync(path.join(root, "apps", a, "test.js")));
Promise.all(ids.map((id) => new Promise((done) => {
	let out = ""; const p = spawn(process.execPath, [path.join("apps", id, "test.js")], { cwd: root });
	p.stdout.on("data", (b) => { out += b; }); p.stderr.on("data", (b) => { out += b; });
	p.on("exit", (code) => { console.log("== " + id + (code ? " FAILED" : "") + "\n" + (code ? out : out.trim().split("\n").pop())); done(code); });
}))).then((codes) => process.exit(codes.some(Boolean) ? 1 : 0));
