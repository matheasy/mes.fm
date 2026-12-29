/* MES Keys on a computer, before the page's own script: window.KVApp = what the program can do that a browser can't (src/vault.js) */
(function () {
	"use strict";
	function V() { return MESDesk.call.apply(null, ["vault"].concat([].slice.call(arguments))); }
	function cancel() { var e = new Error(""); e.code = "cancel"; return e; }
	window.KV_VENDOR = "/vendor/keys/";
	var X = window.KVApp = { app: true, desk: true, noCloud: true, noHive: true, device: MESDesk.mac ? "This Mac" : "This computer",
		save: function (bytes, name) { return MESDesk.saveFile(new Blob([bytes]), name).then(function (n) { if (!n) throw cancel(); }); },
		clip: function (t, secs) { return V("clip", t, secs || 0); } };
	V("bio").then(function (ok) {
		if (!ok) return;
		X.bio = { name: "Touch ID", has: function (id) { return V("has", id).then(function (y) { return y ? "Touch ID" : ""; }); }, get: function (id) { return V("get", id); }, remove: function (id) { return V("remove", id); },
			save: function (id, key) { return V("save", id, key).then(function (y) { if (!y) throw cancel(); }); } };
		if (window.KVRedraw) window.KVRedraw();
	}, function () { });
})();
