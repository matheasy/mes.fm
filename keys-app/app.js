/* MES Keys, app part: joins the page (tool_apps_src/keys/app.js, window.KVApp) to the phone's own parts (plugins MESKeys + AppSave). Loaded before the page's script. */
(function () {
	"use strict";
	var C = window.Capacitor, K = C && C.Plugins && C.Plugins.MESKeys, native = !!(C && C.isNativePlatform && C.isNativePlatform() && K), A = window.MESAPP, X = window.KVApp = { noCloud: true, noHive: true, noFs: true, app: true, device: /iPad/.test(navigator.userAgent) ? "This iPad" : /iPhone/.test(navigator.userAgent) ? "This iPhone" : "This phone" };
	function b64(u) { return btoa(String.fromCharCode.apply(null, u)); }
	function un64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
	var wipeT = 0; function wipe(ms) { clearTimeout(wipeT); if (native) wipeT = setTimeout(function () { K.wipe(); }, ms || 0); }

	X.save = function (bytes, name) { return new Promise(function (res) { A.saved = function () { wipe(60000); res(); }; window.MESAppSave(new Blob([bytes], { type: "application/octet-stream" }), name); }); };
	X.print = function (html) {
		var css = [].map.call(document.querySelectorAll("style"), function (s) { return s.textContent; }).join("\n");
		var d = new DOMParser().parseFromString('<!doctype html><html class="kv-printing"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>MES Keys</title></head><body></body></html>', "text/html"), st = d.createElement("style"), p = d.createElement("div");
		st.textContent = css.replace(/@media print\s*\{/g, "@media all{") + "\nhtml,body{overflow:visible!important;height:auto!important;background:#fff!important}"; d.head.appendChild(st); p.id = "kv-print"; p.innerHTML = html; d.body.appendChild(p);
		return Promise.resolve(window.MESAppPrintDoc(d, "MES Keys")).then(function () { wipe(20000); });
	};
	if (native) {
		X.clip = function (t, secs) { return K.clip({ text: t, secs: secs || 0 }); };
		var has = {};
		X.bio = {
			name: "Face ID / fingerprint",
			has: function (id) { return K.bioHas({ id: id }).then(function (r) { return r.has ? X.bio.name : ""; }); },
			save: function (id, key) { return K.bioSave({ id: id, key: b64(key) }).then(function (r) { if (r && r.cancel) { var e = new Error("Not turned on."); e.code = "cancel"; throw e; } }); },
			get: function (id) { return K.bioGet({ id: id }).then(function (r) { if (r.key) return un64(r.key); if (r.gone) throw new Error("The faces or fingerprints of this device changed, so quick unlock was switched off. Type your password, then turn it on again under Passwords."); return null; }); },
			remove: function (id) { return K.bioRemove({ id: id }); }
		};
		K.bioInfo().then(function (r) { if (!r.ok) delete X.bio; else X.bio.name = r.name; if (window.KVRedraw) window.KVRedraw(); }, function () { delete X.bio; });
	}
	/* files other apps opened in or shared with MES Keys: read them, then delete the plain copies the phone made */
	A.open = function (files) { return Promise.all(files.map(function (f) { return f.arrayBuffer().then(function (b) { return new File([b], f.name, { type: f.type }); }); })).then(function (l) { wipe(0); (function go(n) { if (window.KVTake) window.KVTake(l); else if (n) setTimeout(function () { go(n - 1); }, 200); })(50); }); };
	A.back = function () { return !!(window.KVBack && window.KVBack()); };
})();
