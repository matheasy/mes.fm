/* the page part of the MES Keys offline reader (built into one file by build-reader.js) */
(function () {
	"use strict";
	var S = MESVault, $ = function (i) { return document.getElementById(i); }, file = null, v = null, urls = [], idle = Date.now(), codes = {}, kfs = [];
	S.argon2 = hashwasm.argon2id;
	function msg(t, bad) { $("msg").textContent = t || ""; $("msg").className = bad ? "e" : ""; }
	function el(t, x, c) { var e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; }
	function got(f, name) { file = f; lock(); $("which").textContent = "Vault: " + (name || "inside this file") + ", saved " + f.rev + (f.rev === 1 ? " time." : " times."); $("kf").hidden = !S.keyFiles(f).length; $("kfl").textContent = S.fileOnly(f) ? "Key file" : "Key file (if your password goes with one)"; $("lock").hidden = false; msg(""); $("pw").focus(); }
	function lock() { v = null; urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; $("items").textContent = ""; $("list").hidden = true; $("q").value = ""; $("pw").value = ""; kfs.forEach(function (k) { S.wipe(k.key); }); kfs = []; $("kfn").textContent = ""; if (file) $("lock").hidden = false; }
	function read(f) { return f.arrayBuffer().then(function (b) { b = new Uint8Array(b); var k = S.readKeyFile(b); if (k) return key(k); return S.parse(b).then(function (x) { got(x, f.name); }); }).catch(function (e) { msg(e.message, true); }); }
	function key(k) { if (!file || S.keyFiles(file).indexOf(k.id) < 0) return msg(file ? "That key file belongs to another vault." : "That is a key file. Open the vault first.", true); kfs = [k].concat(kfs); $("kfn").textContent = "✓ The key file is here"; msg(""); $("pw").focus(); }
	$("kfb").onclick = function () { $("kff").click(); }; $("kff").onchange = function () { var f = this.files[0]; this.value = ""; if (f) f.arrayBuffer().then(function (b) { var k = S.readKeyFile(new Uint8Array(b)); if (!k) throw new Error("That is not a MES Keys key file. Its name starts with \"MES key file\"."); key(k); }).catch(function (e) { msg(e.message, true); }); };
	$("open").onclick = function () { $("f").click(); }; $("f").onchange = function () { if (this.files[0]) read(this.files[0]); this.value = ""; };
	document.addEventListener("dragover", function (e) { e.preventDefault(); }); document.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); });
	$("scan").onclick = function () { $("ph").click(); };
	$("ph").onchange = function () {
		var fs = [].slice.call(this.files); this.value = ""; msg("Reading the codes…");
		fs.reduce(function (p, f) { return p.then(function () { return KVIn.toCanvas(f); }).then(KVIn.qrAll).then(function (a) { a.forEach(function (t) { var c = S.readCode(t); if (!c) return; if (!codes.set || codes.set !== c.set) codes = { set: c.set, n: c.n, plain: c.plain, parts: {} }; codes.parts[c.i] = c.d; }); }); }, Promise.resolve()).then(function () {
			if (!codes.set) return msg("No MES Keys codes were found in the pictures. Take them closer, straight from above, in good light.", true);
			var miss = []; for (var i = 1; i <= codes.n; i++) if (!codes.parts[i]) miss.push(i);
			if (miss.length) return msg("Read " + (codes.n - miss.length) + " of " + codes.n + " codes. Still needed: " + miss.join(", ") + ".", true);
			return S.fromCodes(codes.set, codes.n, codes.parts, codes.plain).then(function (x) { if (codes.plain) { msg(""); $("items").textContent = ""; $("items").appendChild(el("pre", x)); $("list").hidden = false; } else got(x, "from paper"); });
		}).catch(function (e) { msg(e.message, true); });
	};
	$("see").onchange = function () { $("pw").type = this.checked ? "text" : "password"; };
	$("lock").onsubmit = function (e) {
		e.preventDefault(); var p = $("pw").value; msg("Opening… (this takes a moment on purpose)");
		setTimeout(function () { S.open(file, p, kfs).then(function (x) { idle = Date.now(); v = x; $("pw").value = ""; $("lock").hidden = true; $("list").hidden = false; msg(x.warnings.map(function (w) { return "⚠ " + w.msg; }).join(" "), true); draw(); }, function (e) { msg(e.message, true); $("pw").select(); }); }, 30);
	};
	$("close").onclick = function () { lock(); msg("Locked."); }; $("q").oninput = draw;
	function draw() {
		var q = $("q").value.toLowerCase(), box = $("items"); if (!v) return; box.textContent = "";
		v.index.items.filter(function (i) { return !q || [i.title, i.folder, (i.tags || []).join(" "), i.fname].join(" ").toLowerCase().indexOf(q) >= 0; }).forEach(function (i) {
			var d = el("div", null, "it"), r = el("div", null, "r"), b = el("button", "Show"), out = el("div"); d.appendChild(el("b", i.title)); d.appendChild(el("div", [i.era === "old" ? "OLD" : i.era === "new" ? "In use" : "", String(i.folder || "").replace(/\//g, " / "), i.fname, new Date(i.edited).toLocaleDateString()].filter(Boolean).join(" · "), "m")); r.appendChild(b); d.appendChild(r); d.appendChild(out); box.appendChild(d);
			b.onclick = function () {
				if (out.firstChild) { out.textContent = ""; b.textContent = "Show"; return; }
				var pw = null; if (i.own) { pw = prompt("This item has its own password:"); if (pw == null) return; }
				S.getItem(v, i.id, pw).then(function (x) { b.textContent = "Hide"; show(out, i, x); }, function (e) { msg(e.message, true); });
			};
		});
		if (!box.firstChild) box.appendChild(el("p", "Nothing found.", "m"));
	}
	function show(out, i, x) {
		var h = x.head, r = el("div", null, "r"), a = h.about && h.about.of === S.hex(S.sha256(S.utf8(String(h.secret).trim()))).slice(0, 16) ? h.about : {}; if (i.era) out.appendChild(el("div", i.era === "old" ? "Marked as old, replaced" : "Marked as in use", "m")); [["Account", a.account], ["Kind", S.ROLE[a.role] && S.ROLE[a.role].join(": ") + (S.BY[a.by] && a.role !== "ssh" ? " (" + S.BY[a.by] + ")" : "")], ["Public key", a.pub], ["Fingerprint", a.fp], ["Address", h.url], ["User name", h.user], ["", h.secret], ["Notes", h.notes]].forEach(function (f) { if (!f[1]) return; if (f[0]) out.appendChild(el("div", f[0], "m")); var p = el("pre", f[1]); out.appendChild(p); if (!f[0]) { var c = el("button", "Copy"); c.onclick = function () { navigator.clipboard.writeText(f[1]).then(function () { c.textContent = "Copied ✓"; }, function () { var s = getSelection(); s.selectAllChildren(p); msg("Selected: press Ctrl+C (⌘C on a Mac)."); }); }; r.appendChild(c); } });
		if (x.data.length) {
			var u = URL.createObjectURL(new Blob([x.data], { type: /^image\/(png|jpeg|webp|gif)$/.test(h.mime) ? h.mime : "application/octet-stream" })); urls.push(u);
			if (/^image\/(png|jpeg|webp|gif)$/.test(h.mime)) { var im = new Image(); im.src = u; im.alt = i.title; out.appendChild(im); }
			var s = el("button", "Save the file (not encrypted)"); s.onclick = function () { var a = el("a"); a.href = u; a.download = S.safeName(h.fname || i.title); a.click(); }; r.appendChild(s);
		}
		out.appendChild(r);
	}
	["pointerdown", "keydown"].forEach(function (k) { document.addEventListener(k, function () { idle = Date.now(); }, true); });
	setInterval(function () { if (v && Date.now() - idle > 300000) { lock(); msg("Locked after 5 minutes without use."); } }, 5000);
	var emb = $("vault"); if (emb) S.parse(emb.textContent).then(function (f) { got(f); }, function (e) { msg(e.message, true); });
})();
