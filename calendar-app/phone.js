/* MES Calendar on the phone: window.MESAlerts for app.js. The alerts are the phone's own (Capacitor plugin "Reminder", calendar-app/native): they arrive with the app closed. */
(function () {
	"use strict";
	var C = window.Capacitor, P = C && C.Plugins && C.Plugins.Reminder, H = C && C.Plugins && C.Plugins.CapacitorHttp; if (!P) return;
	var android = C.getPlatform() === "android", max = android ? 300 : 60;
	function json(r) { if (r.status !== 200) throw new Error(String(r.status)); return typeof r.data === "string" ? JSON.parse(r.data) : r.data; }
	window.MESAlerts = {
		state: function () { return P.state(); }, ask: function () { return P.ask(); }, settings: function () { return P.settings(); }, share: function (t) { return P.share({ text: t }); }, keep: function (t) { return P.keep({ data: t }).catch(function () { }); }, kept: function () { return P.kept().then(function (r) { return r.data; }); },
		plan: function (items, o) { return P.plan({ list: CP.plan(items, { max: max, from: android, h24: o.h24 }).list }); },
		get: function (u) { return H.request({ url: u, method: "GET" }).then(json); }, post: function (u, b) { return H.request({ url: u, method: "POST", headers: { "Content-Type": "application/json" }, data: b }).then(json); },
		words: "Alerts are this device's own notifications: they arrive with the app closed and without a connection." + (android ? " Some phones stop alerts of apps that you force to stop or that a battery saver puts to sleep; allow MES Calendar to run in the background there." : " The iPhone and iPad hold 64 alerts at a time. The app sets the nearest ones and adds more each time you open it.") 
	};
	function opened() { P.takeOpened().then(function (r) { if (r.item) MESCalApp.openItem(r.item); else if (r.link) MESCalApp.openText(r.link); }); }
	P.addListener("opened", opened); window.addEventListener("load", function () { setTimeout(opened, 60); });
	window.MESAPP.open = function (files) { var f = files[0]; if (f) f.text().then(function (t) { MESCalApp.openText(t.slice(0, 4000)); }); };
	document.body.classList.add("is-phone");
	/* the clock and battery keep fitting the app's own light or dark look */
	var SB = C.Plugins.SystemBars, was = null; function bars() { var d = document.body.classList.contains("dark-mode"); if (SB && d !== was) { was = d; SB.setStyle({ style: d ? "DARK" : "LIGHT" }).catch(function () { }); } }
	new MutationObserver(bars).observe(document.body, { attributes: true, attributeFilter: ["class"] }); bars();
})();
