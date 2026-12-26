/* MES PDF Editor: saving back to the file a PDF was opened from. doc.home = where it lives:
   { name, same(home) -> bool|Promise, ready() (optional: ask for permission inside the key press), changed() -> Promise<bool>, write(Uint8Array) -> Promise }.
   Made by the installed web app (manifest file_handlers -> launchQueue, below) and by the MES PDF desktop app (pdf-desktop/desktop.js,
   which also sets PD.pickHome = "Save as" and PD.saveCopy). A PDF opened with the normal file box has no home: Ctrl+S then shows Download. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M;
	// a question with buttons [[id, label, primary]] in the page's own dialog -> Promise of the id, or null when it is closed
	PD.ask = function (title, text, btns) {
		return new Promise(function (res) {
			var done = false; function fin(v) { if (done) return; done = true; res(v); }
			PD.dialog('<h3>' + M.esc(title) + '</h3><p class="pd-note">' + M.esc(text) + '</p><div class="pd-end">' + btns.map(function (b) { return '<button type="button" class="pd-btn' + (b[2] ? " pd-btn--primary" : "") + '" data-ask="' + b[0] + '">' + M.esc(b[1]) + '</button>'; }).join("") + '</div>', function () { fin(null); });
			var all = document.querySelectorAll("#pd-dlg [data-ask]"); [].forEach.call(all, function (b) { b.onclick = function () { fin(b.getAttribute("data-ask")); PD.closeDialog(); }; if (b.classList.contains("pd-btn--primary")) b.focus(); });
		});
	};
	PD.hasBlack = function () { return PD.doc.pages.some(function (p) { return p.annots.some(function (a) { return a.t === "rect" && /^#0{6}$/.test(a.fill || "") && !a.alpha; }); }); };
	var OVER = [["copy", "Save a copy instead", 1], ["over", "Save over it", 0], ["no", "Cancel", 0]], ONLY = [["over", "Save", 1], ["no", "Cancel", 0]];
	function choices() { return PD.pickHome ? OVER : ONLY; }
	/* Save to doc.home (or, with as = true or no home yet, to a place picked with PD.pickHome). Resolves true when the file was written. */
	async function run(as) {
		PD.endEdit(); var d = PD.doc, h = as ? null : d.home, ans;
		if (h) {
			if (h.ready) await h.ready();
			if (await h.changed()) { ans = await PD.ask(h.name + " was changed by another program", "It is not the same as when you opened it here. Saving over it loses those other changes.", choices()); if (ans === "copy") h = null; else if (ans !== "over") return false; }
		}
		var flat = PD.hasBlack();
		if (h && flat && !d.flatOk) {
			ans = await PD.ask("Save with the black boxes made permanent?", "So nobody can read what is under your black boxes, every page is saved as a picture. The text of " + h.name + " can no longer be selected or searched, and this cannot be undone in the file.", choices());
			if (ans === "copy") h = null; else if (ans === "over") d.flatOk = true; else return false;
		}
		if (!h) { if (!PD.pickHome) return false; h = await PD.pickHome(d.home && !as ? M.editedName(d.name) : d.name, d); if (!h) return false; }
		var rev = PD.snapshot(), r; PD.busy(true, "Saving " + h.name + "...");
		try { r = await PD.exportBytes({ flatten: flat, dpi: 150 }); } finally { PD.busy(false); }
		if (r.flattened && !flat && !d.flatOk && d.home === h) {
			ans = await PD.ask("Only pictures of the pages can be saved", "This PDF is locked with a password (or built in a way that can't be rewritten), so its pages can only be saved as pictures, without the password. Keep the original and save a copy?", choices());
			if (ans === "over") d.flatOk = true; else if (ans === "copy" && PD.pickHome) { h = await PD.pickHome(M.editedName(d.name), d); if (!h) return false; } else return false;
		}
		await h.write(r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes));
		var first = !d.savedOnce; d.savedOnce = true; d.home = h; d.name = h.name; PD.dirty = PD.snapshot() !== rev; PD.status(); PD.emit("saved", d);
		PD.toast("Saved " + h.name + (first ? ". What you added stays editable until you close this PDF." : ""), first ? 4500 : 2000);
		return true;
	}
	PD.saving = null;   // tabs.js waits for it: a save must finish before another PDF is shown
	PD.saveHome = function (as) {
		if (!PD.doc) { PD.toast("Open a PDF first"); return Promise.resolve(false); }
		if (PD.saving) return PD.saving;
		var p = run(!!as).catch(function (e) { console.error(e); PD.toast("Not saved: " + ((e && e.message) || e), 7000); return false; }).then(function (ok) { PD.saving = null; return ok; });
		PD.saving = p; return p;
	};
	/* open a file that has a home; a PDF that is already open is shown again instead of opened twice */
	var chain = Promise.resolve();
	PD.openHome = function (file, home) {
		chain = chain.then(async function () {
			var docs = PD.openDocs ? PD.openDocs() : [];
			for (var i = 0; i < docs.length; i++) if (docs[i].home && await docs[i].home.same(home)) { await PD.showDoc(docs[i]); return true; }
			var before = PD.doc; await PD.open(file); if (!PD.doc || PD.doc === before) return false;
			PD.doc.home = home; PD.emit("saved", PD.doc); return true;
		}).catch(function (e) { console.error(e); PD.toast("Could not open " + home.name, 5000); return false; });
		return chain;
	};
	/* the installed web app: "Open with MES PDF" (mes.fm/pdf/manifest.webmanifest file_handlers) hands over file handles, so Ctrl+S can write back */
	PD.handleHome = function (h, f) {
		var lm = f.lastModified;
		return {
			name: f.name, handle: h,
			same: function (o) { return o.handle && h.isSameEntry ? h.isSameEntry(o.handle) : false; },
			ready: async function () { if (h.requestPermission && (await h.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("the browser was not allowed to write to " + f.name + ". Use Download PDF for a copy."); },
			changed: async function () { return (await h.getFile()).lastModified !== lm; },
			write: async function (u8) { var w = await h.createWritable(); await w.write(u8); await w.close(); lm = (await h.getFile()).lastModified; }
		};
	};
	PD.openHandles = async function (list) { for (var i = 0; i < list.length; i++) { if (list[i].kind === "directory") continue; var f = await list[i].getFile(); await PD.openHome(f, PD.handleHome(list[i], f)); } };
	PD.homeInit = function () {
		if (window.MESPdfDesk) return;
		// the Install button (Chrome / Edge / Brave offer it) and, once the builds are uploaded (desktop.json), the desktop downloads
		var ib = PD.$("pd-install"), note = PD.$("pd-instnote"), ev = null;
		if (ib) {
			window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); ev = e; ib.hidden = false; });
			ib.onclick = function () { if (!ev) return; ev.prompt(); ev.userChoice.then(function (r) { if (r && r.outcome === "accepted") ib.hidden = true; ev = null; }); };
			window.addEventListener("appinstalled", function () { ib.hidden = true; note.textContent = "Installed. Now make it the default, as described above."; });
			if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) note.textContent = "You are using the installed app: only making it the default is left.";
			fetch("/pdf/desktop.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
				var list = j ? [["mac", "Mac (Apple chip)"], ["macIntel", "Mac (Intel)"], ["msstore", "Microsoft Store"], ["win", "Windows"]].filter(function (x) { return j[x[0]]; }) : []; if (!list.length) return;
				PD.$("pd-dlrow").innerHTML = list.map(function (x) { return '<a class="tu-btn tu-btn--primary" href="' + M.esc(j[x[0]]) + '" rel="nofollow">' + x[1] + "</a> "; }).join(""); PD.$("pd-desk").hidden = false;
			}).catch(function () {});
		}
		if ("launchQueue" in window) window.launchQueue.setConsumer(function (lp) {
			if (lp.files && lp.files.length) PD.openHandles([].slice.call(lp.files)).then(function () { if (PD.doc && PD.doc.home) PD.toast("Ctrl+S (Cmd+S on a Mac) saves back to " + PD.doc.name, 5000); });
		});
	};
})();
