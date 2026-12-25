/* Only for debug builds (tests/selftest.sh puts it into the phone projects, never into www/): seven quick taps on the app's name convert the files of /__test/ in the app,
   and hand every result to the phone's side, where the script on the computer picks them up (tmp/out or cache/out) and compares them. */
(function () {
	"use strict"; var n = 0, t = 0, P = window.Capacitor && Capacitor.Plugins.AppSave; if (!P) return;
	document.querySelector(".cv-bar b").addEventListener("click", function () { var now = Date.now(); n = now - t < 1500 ? n + 1 : 1; t = now; if (n === 7) go().catch(function (e) { put("report.json", new Blob([JSON.stringify({ err: String(e && e.stack || e), rep: rep })])); }); });
	var rep = [], X;
	async function put(name, b) { await P.outBegin({ name: name }); for (var at = 0; at < b.size; at += 2097152) { var u = new Uint8Array(await b.slice(at, at + 2097152).arrayBuffer()), s = ""; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); await P.outChunk({ data: btoa(s) }); } }
	function until(f) { return new Promise(function (r) { (function w() { f() ? r() : setTimeout(w, 100); })(); }); }
	async function go() {
		X = window.MESConvert; await P.outClear(); var list = await (await fetch("/__test/list.json")).json(); await put("start.json", new Blob(["1"]));
		for (var j = 0; j < list.jobs.length; j++) {
			var J = list.jobs[j]; X.clear(); var fs = []; for (var i = 0; i < J.files.length; i++) fs.push(new File([await (await fetch("/__test/" + J.files[i].replace(/gz$/, "gz_"))).blob()], J.files[i])); X.add(fs); await until(function () { return !X.busy(); });
			for (var k = 0; k < J.make.length; k++) {
				var M = J.make[k], t0 = Date.now(); Object.keys(M.set).forEach(function (q) { Object.assign(X.S[q], M.set[q]); }); X.options(); X.run(); await new Promise(function (r) { setTimeout(r, 200); }); await until(function () { return !X.running(); });
				for (var a = 0; a < X.items().length; a++) { var it = X.items()[a]; for (var o = 0; o < it.outs.length; o++) await put(M.name + "/" + it.name + "/" + it.outs[o].name, await it.outs[o].file()); rep.push([M.name, it.name, it.status, it.err || "", it.note || "", it.outs.map(function (x) { return x.name; }), Date.now() - t0]); }
			}
		}
		await put("report.json", new Blob([JSON.stringify({ rep: rep, ua: navigator.userAgent })])); X.toast("Self-test finished", 60000);
	}
})();
