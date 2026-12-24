/* MES microphone picker: fills a <select> with this device's microphones and names the one the device uses by default
   ("Default: MacBook Pro Microphone"), so people can see which mic will record and change it.
   MESMicPick.attach(select, { value: "<saved deviceId or ''>", onChange(id) }) -> { refresh(), value(), label(), audio(extra) }
   - Value "" = follow the device's default (the system setting), anything else = that deviceId.
   - Before the page may use the microphone, browsers hide the names: the list then offers "Show my microphones…",
     which asks once and fills in the real names.
   - Keeps itself up to date when a mic is plugged in or out (devicechange). */
(function () {
	"use strict";
	var md = navigator.mediaDevices;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function clean(l) { return String(l || "").replace(/^(Default|Communications)\s*-\s*/i, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "").trim(); }

	function attach(sel, opt) {
		opt = opt || {};
		var cur = opt.value || "", named = false, defName = "", mics = [];
		// words can be passed in for translated pages: {def: "Default: {name}", dev, ask, mic: "Microphone {n}", from: "Recording from: {name}"}
		var W = opt.text || {}, tx = function (k, d, v) { return String(W[k] || d).replace(/\{(\w+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; }); };
		if (!md || !md.enumerateDevices) { sel.innerHTML = '<option value="">' + esc(opt.noneText || "This browser's microphone") + "</option>"; sel.disabled = true; return { refresh: function () {}, value: function () { return ""; }, label: function () { return ""; }, audio: function (x) { return x || {}; }, set: function () {}, el: sel }; }
		function paint() {
			var dev = tx("dev", "Device default microphone");
			var h = '<option value="">' + esc(named && defName ? tx("def", "Default: {name}", { name: defName }) : dev) + "</option>";
			h += mics.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(clean(d.label) || tx("mic", "Microphone {n}", { n: i + 1 })) + "</option>"; }).join("");
			if (!named) h += '<option value="__ask">' + esc(tx("ask", "Show my microphones…")) + "</option>";
			sel.innerHTML = h; sel.value = cur; if (sel.value !== cur) sel.value = "";
			setTitle();
		}
		function setTitle() { sel.title = api.label() ? tx("from", "Recording from: {name}", { name: api.label() }) : ""; }
		function refresh() {
			return md.enumerateDevices().then(function (ds) {
				var all = ds.filter(function (d) { return d.kind === "audioinput"; });
				named = all.some(function (d) { return d.label; });
				var def = all.filter(function (d) { return d.deviceId === "default"; })[0];
				mics = all.filter(function (d) { return d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications"; });
				// Chrome lists a "default" entry; Firefox / Safari put the default mic first
				defName = def ? clean(def.label) : mics[0] ? clean(mics[0].label) : "";
				paint();
			}).catch(function () { paint(); });
		}
		var api = {
			refresh: refresh,
			value: function () { return cur; },
			label: function () { if (!cur) return defName; var m = mics.filter(function (d) { return d.deviceId === cur; })[0]; return m ? clean(m.label) : defName; },
			audio: function (extra) { var a = {}; for (var k in (extra || {})) a[k] = extra[k]; if (cur) a.deviceId = { exact: cur }; return a; },
			set: function (id) { cur = id || ""; paint(); },
			el: sel
		};
		sel.addEventListener("change", function () {
			if (sel.value === "__ask") {
				sel.value = cur;
				md.getUserMedia({ audio: true }).then(function (st) { st.getTracks().forEach(function (t) { t.stop(); }); return refresh(); }).catch(function () { sel.title = "The browser was not allowed to use the microphone."; });
				return;
			}
			cur = sel.value; setTitle();
			if (opt.onChange) opt.onChange(cur, api.label());
		});
		if (md.addEventListener) md.addEventListener("devicechange", function () { refresh(); });
		paint(); refresh();
		return api;
	}
	window.MESMicPick = { attach: attach, clean: clean };
})();
