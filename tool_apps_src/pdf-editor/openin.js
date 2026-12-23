/* MES PDF Editor: "Open in app" on mes.fm/pdf and "Open on mes.fm" in the apps (the same button, #pd-openin). Nothing is uploaded.
   - computer: a copy is saved to Downloads and mespdf://open?name=&size= starts the desktop app, which opens exactly that file (pdf-desktop/src/main.js);
   - phone: the share sheet hands the PDF itself to the MES PDF app;
   - back: the app saves the PDF and opens mes.fm/pdf#open=<name>, where the page asks for that file (an app can't put a file into a web page).
   A page can't know whether an app is installed, so the box always says where to get it. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, desk = window.MESPdfDesk, phone = window.MESAppSave, dev = M.deviceOf(navigator.userAgent, navigator.maxTouchPoints || 0);
	function box(title, body, btns) { PD.dialog("<h3>" + title + "</h3>" + body + '<div class="pd-note" id="pd-oi-st" role="status"></div><div class="pd-end">' + btns + "</div>"); var x = $("pd-oi-x"); if (x) x.onclick = PD.closeDialog; }
	function btn(id, label, main) { return '<button type="button" class="pd-btn' + (main ? " pd-btn--primary" : "") + '" id="' + id + '">' + label + "</button>"; }
	function say(t) { var s = $("pd-oi-st"); if (s) s.textContent = t; }
	PD.on("open", function () { if (PD.doc && !PD.doc.snap0) PD.doc.snap0 = PD.snapshot(); });
	// the PDF as it is now; one that was not changed goes over as it came (a locked PDF stays as it is)
	async function now() {
		PD.endEdit(); var d = PD.doc, s = d.srcs[0];
		if (s && s.bytes && !d.savedOnce && d.snap0 === PD.snapshot()) return new Uint8Array(s.bytes);
		var r = await PD.exportBytes({ flatten: PD.hasBlack(), dpi: 150 }); return r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes);
	}
	var BLACK = '<p class="pd-note pd-warn">Your black boxes are made permanent in this copy: its pages become pictures, so nobody can read what is under them.</p>';
	function get() {
		if (dev === "android") return '<a href="/mobile-apps#android-pdf" target="_blank" rel="noopener">Get it for Android</a>';
		if (dev === "ios") return '<a href="https://apps.apple.com/us/app/id6840862916" target="_blank" rel="noopener">Get it on the App Store</a>';
		return '<a href="/desktop-apps#pdf" target="_blank" rel="noopener">Get it for Mac and Windows</a>';
	}
	// an unknown link type does nothing in a hidden frame; in the page itself some browsers would show an error page or ask to leave
	function start(url) { var f = document.createElement("iframe"); f.hidden = true; f.style.display = "none"; f.src = url; document.body.appendChild(f); setTimeout(function () { f.remove(); }, 5000); }
	async function toApp() {
		var d = PD.doc, touch = dev === "android" || dev === "ios";
		if (!d && touch) return PD.toast("Open a PDF first");
		if (!d) { start(M.appLink()); return PD.toast("Starting MES PDF. Nothing happened? Get it at mes.fm/desktop-apps", 6000); }
		if (dev === "other") return PD.toast("The MES PDF app is for Mac, Windows, iPhone and Android. Use Download PDF here.", 5000);
		box("Open in the MES PDF app", (touch ? '<p class="pd-note">Press <b>Share</b>, then pick <b>MES PDF</b> in the list.</p>' : '<p class="pd-note">A copy is saved in your <b>Downloads</b> folder and opens in MES PDF. If the browser asks, allow it to open MES PDF.</p>')
			+ (PD.hasBlack() ? BLACK : "") + '<p class="pd-note">No MES PDF app' + (touch ? " in the list" : " yet, or nothing happens") + "? " + get() + (touch ? "." : ' (version 1.1 or newer).') + "</p>", btn("pd-oi-x", "Close") + btn("pd-oi-go", touch ? "Share" : "Open in MES PDF", 1));
		var go = $("pd-oi-go"), bytes, name = M.editedName(d.name); go.disabled = true; say("Getting the PDF ready...");   // made first: browsers only allow the next step right after a press
		try { bytes = await now(); if (d.snap0 === PD.snapshot() && !d.savedOnce) name = M.editedName(d.name).replace(/-edited\.pdf$/, ".pdf"); } catch (e) { console.error(e); return say("Could not get the PDF ready: " + ((e && e.message) || e)); }
		if (!go.isConnected) return; say("");
		var file = touch ? new File([bytes], name, { type: "application/pdf" }) : null;
		if (touch && !(navigator.canShare && navigator.canShare({ files: [file] }))) { say("This browser can't share files. Use Download PDF, then open the file from your Files app with MES PDF."); return; }
		go.disabled = false; go.focus();
		go.onclick = function () {
			if (touch) { navigator.share({ files: [file] }).then(PD.closeDialog, function (e) { if (e && e.name !== "AbortError") say("Could not share it: " + e.message); }); return; }
			PD.saveFile(bytes, name); say("Saved " + name + ". Starting MES PDF...");
			setTimeout(function () { start(M.appLink(name, bytes.length)); }, 400);
		};
	}
	async function toWeb() {
		var d = PD.doc;
		if (desk) {
			if (d && (!d.home || PD.dirty) && !(await PD.saveHome())) return;   // the browser opens the file on the disk, so it has to be there
			return desk.web(d ? d.home.path : "").catch(function (e) { PD.toast("Could not open the browser: " + e.message, 5000); });
		}
		if (!d) { window.open(M.webLink(), "_blank"); return; }
		var name = M.editedName(d.name);
		box("Open on mes.fm", '<p class="pd-note"><b>1.</b> Save the PDF on this phone.<br><b>2.</b> Open mes.fm/pdf and choose that PDF there. It is not uploaded.</p>' + (PD.hasBlack() ? BLACK : ""), btn("pd-oi-x", "Close") + btn("pd-oi-save", "1. Save", 1) + btn("pd-oi-go", "2. Open mes.fm"));
		$("pd-oi-save").onclick = async function () { this.disabled = true; say("Getting the PDF ready..."); try { var b = await now(); say(""); phone(new Blob([b], { type: "application/pdf" }), name); } catch (e) { say("Could not save it: " + ((e && e.message) || e)); } this.disabled = false; };
		$("pd-oi-go").onclick = function () { window.open(M.webLink(name), "_blank"); };
	}
	// mes.fm/pdf#open=name, opened by an app: ask for that PDF
	function asked() {
		var name = M.fromHash(location.hash); if (!name) return; history.replaceState(null, "", location.pathname + location.search);
		box("Open " + M.esc(name) + " here", '<p class="pd-note">Press <b>Choose the PDF</b> and pick <b>' + M.esc(name) + "</b>" + (dev === "mac" || dev === "win" ? ", or drag it onto this page from the folder MES PDF just showed you" : "") + ". It stays on your device.</p>", btn("pd-oi-x", "Close") + btn("pd-oi-go", "Choose the PDF", 1));
		$("pd-oi-go").onclick = function () { PD.closeDialog(); $("pd-file").click(); }; $("pd-oi-go").focus();
		var dlg = $("pd-modal"); dlg.ondragover = function (e) { e.preventDefault(); };
		dlg.ondrop = function (e) { e.preventDefault(); var l = [].filter.call(e.dataTransfer.files, function (f) { return /pdf/i.test(f.type) || /\.pdf$/i.test(f.name); }); if (l.length) { PD.closeDialog(); l.reduce(function (p, f) { return p.then(function () { return PD.open(f); }); }, Promise.resolve()); } };
	}
	PD.openInInit = function () {
		var b = $("pd-openin"), app = desk || phone; if (!b) return;
		if (app) { b.innerHTML = "&#8599; Open on mes.fm"; b.title = "Open this PDF on the mes.fm/pdf website in your browser"; }
		b.onclick = app ? toWeb : toApp; PD.openOnWeb = toWeb;
		if (!app) { asked(); window.addEventListener("hashchange", asked); }
	};
})();
