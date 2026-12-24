/* MES Calendar for the desktop: joins the calendar and the reminders (calendar-app/app.js: MESCalApp, MESCalView) to the menus and to the tray. No documents, nothing to save. */
(function () {
	"use strict";
	var X = window.MESCalApp, V = window.MESCalView, A = window.MESAlerts, D = window.MESDesk, $ = function (id) { return document.getElementById(id); }; if (!D || !X) return;
	function web() { $("ca-web").href = "https://mes.fm/" + (X.tab() === "rem" ? "reminder" : "calendar"); } window.addEventListener("mes-tab", web); web();
	function tab(id) { return function () { X.show(id); }; }
	function cal(f) { return function () { if (X.tab() !== "cal" || X.busy()) X.show("cal"); f(); }; }
	D.bridge.onAct(function (what, arg) {
		if (what === "note") { if (arg.act === "snooze10") A.snooze(arg.id, 10); else if (arg.id) X.openItem(arg.id); else X.show("rem"); }
		else if (what === "item") X.openItem(arg.key); else if (what === "new") X.make(); else if (what === "wake") A.wake();
	});
	$("dk-keep").checked = A.getKeep(); $("dk-keep").addEventListener("change", function () { A.setKeep(this.checked); });
	D.call("tray").then(function (s) { $("dk-loginl").hidden = !(s && s.canLogin); $("dk-login").checked = !!(s && s.login); }).catch(function () { });
	$("dk-login").addEventListener("change", function () { var b = this; D.call("tray", { login: b.checked }).then(function (s) { b.checked = !!s.login; }); });
	window.MESSaveFile = function (a) { fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) { return D.saveFile(b, a.download); }).then(function (n) { if (n) X.toast("Saved " + n); }, function (e) { X.toast(String(e && e.message || e)); }); };
	D.app({
		doc: function () { return null; }, empty: function () { return true; }, toast: X.toast, menuKeys: "nleTtg123",
		cmd: {
			"new": function () { X.back(); X.make(); }, link: function () { X.back(); $("ca-paste").click(); }, "export": X.exportAll, "tab-cal": tab("cal"), "tab-rem": tab("rem"), "tab-dates": tab("dates"), side: cal(function () { $("ca-sidebtn").click(); }),
			today: cal(V.today), next: cal(function () { V.step(1); }), prev: cal(function () { V.step(-1); }), month: cal(function () { V.view("month"); }), year: cal(function () { V.view("year"); }), show: cal(function () { X.sheet("show"); }), "goto": cal(function () { X.sheet("jump"); }), help: function () { X.sheet("help"); }
		}
	});
})();
