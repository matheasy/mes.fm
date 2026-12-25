/* MES Tools, on every page of the app: a text or file goes from the list (typed, pasted, dropped, shared by another app) into a tool; questions to mes.fm's own
   services; a voice for Android, whose web view has none. */
(function () {
	"use strict";
	var B = window.MESBUNDLE, D = document, C = window.Capacitor, W = window.MESDeskBridge, native = !!(C && C.isNativePlatform && C.isNativePlatform()), $ = function (i) { return D.getElementById(i); };

	/* ---------- /api/... of mes.fm: a page of the app is no page of mes.fm, so the app itself asks (phones: CapacitorHttp, computers: the program) ---------- */
	var f0 = window.fetch && window.fetch.bind(window);
	if (f0) window.fetch = function (u, o) {
		var s = typeof u === "string" ? u : (u && u.url) || ""; if (s.indexOf(location.origin + "/api/") === 0) s = s.slice(location.origin.length); if (s.indexOf("/api/") !== 0) return f0(u, o);
		if (W && W.api) return W.api(s.slice(5)).then(function (r) { if (!r || r.error) throw new TypeError((r && r.error) || "no answer"); r = r.value; return new Response(r.bytes, { status: r.status, headers: { "Content-Type": r.type } }); });
		if (native && C.Plugins.CapacitorHttp) return C.Plugins.CapacitorHttp.get({ url: "https://mes.fm" + s, responseType: "blob", connectTimeout: 15000, readTimeout: 30000 }).then(function (r) {
			var h = r.headers || {}, t = h["content-type"] || h["Content-Type"] || h["Content-type"] || "", d = r.data, b;
			if (typeof d === "string") { try { var bin = atob(d.replace(/\s/g, "")); b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); } catch (e) { b = d; } } else b = JSON.stringify(d);
			return new Response(b, { status: r.status, headers: { "Content-Type": t } });
		}, function (e) { throw new TypeError((e && e.message) || "no connection"); });
		return f0(u, o);
	};

	/* ---------- the voice of Android ---------- */
	if (native && C.getPlatform() === "android" && !window.speechSynthesis && C.Plugins.Speech) (function () {
		var P = C.Plugins.Speech, lang = navigator.language || "en-US", list = [], heard = [], cur = null, wait = [], n = 0;
		function Utt(t) { this.text = String(t || ""); this.lang = ""; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.l = {}; }
		Utt.prototype.addEventListener = function (k, f) { (this.l[k] = this.l[k] || []).push(f); }; Utt.prototype.removeEventListener = function (k, f) { this.l[k] = (this.l[k] || []).filter(function (x) { return x !== f; }); };
		function fire(u, k, d) { var e = Object.assign({ type: k, utterance: u, charIndex: 0, name: "", elapsedTime: 0 }, d); try { if (typeof u["on" + k] === "function") u["on" + k](e); (u.l[k] || []).forEach(function (f) { f(e); }); } catch (x) { setTimeout(function () { throw x; }); } }
		var S = { speaking: false, pending: false, paused: false, onvoiceschanged: null, getVoices: function () { return list; }, addEventListener: function (k, f) { heard.push(f); }, removeEventListener: function (k, f) { heard = heard.filter(function (x) { return x !== f; }); }, pause: function () { }, resume: function () { },
			cancel: function () { var c = cur; wait = []; cur = null; n++; S.speaking = S.pending = false; P.stop().catch(function () { }); if (c) setTimeout(function () { fire(c, "error", { error: "interrupted" }); }); },
			speak: function (u) { wait.push(u); S.pending = true; S.speaking = true; if (!cur) next(); } };
		function next() {
			var u = cur = wait.shift(), my = n; S.pending = wait.length > 0; S.speaking = !!u; if (!u) { cur = null; return; }
			P.speak({ text: u.text, lang: (u.voice && u.voice.lang) || u.lang || lang, voice: (u.voice && u.voice.name) || "", rate: u.rate, pitch: u.pitch, volume: u.volume }).then(function (r) { return r.result; }, function () { return "error"; }).then(function (r) {
				if (my !== n || cur !== u) return; cur = null; if (r === "done") fire(u, "end"); else fire(u, "error", { error: r === "unavailable" ? "synthesis-unavailable" : "synthesis-failed" }); next();
			});
		}
		P.addListener("start", function () { if (cur) fire(cur, "start"); }); P.addListener("range", function (r) { if (cur) fire(cur, "boundary", { name: "word", charIndex: r.start, charLength: r.end - r.start }); });
		(function ask(k) { P.voices().then(function (r) { list = (r.voices || []).map(function (v) { return { name: v.name, lang: v.lang, voiceURI: v.name, localService: !v.net, default: !!v.def }; }); if (!list.length && k < 12) return setTimeout(ask, 400, k + 1); var e = new Event("voiceschanged"); if (S.onvoiceschanged) S.onvoiceschanged(e); heard.forEach(function (f) { f(e); }); }); })(0);
		window.SpeechSynthesisUtterance = Utt; Object.defineProperty(window, "speechSynthesis", { value: S, configurable: true }); addEventListener("pagehide", function () { S.cancel(); });
	})();

	/* ---------- the thing on its way to a tool ---------- */
	function db(mode, f) { return new Promise(function (ok, no) { var r = indexedDB.open("mes-tools-take", 1); r.onupgradeneeded = function () { r.result.createObjectStore("v"); }; r.onerror = function () { no(r.error); }; r.onsuccess = function () { var t = r.result.transaction("v", mode), q = f(t.objectStore("v")); t.oncomplete = function () { r.result.close(); ok(q && q.result); }; t.onerror = t.onabort = function () { no(t.error); }; }; }); }
	/* files are kept as bytes: some web views cannot keep a File */
	function put(it) { return Promise.all((it.files || []).map(function (f) { return f.arrayBuffer().then(function (b) { return { name: f.name, type: f.type, b: b }; }); })).then(function (l) { return db("readwrite", function (s) { s.put({ files: l, text: it.text || "", t: Date.now() }, "it"); }); }); }
	function get() { return db("readonly", function (s) { return s.get("it"); }).then(function (v) { return v && Date.now() - v.t < 3600000 ? { text: v.text, files: v.files.map(function (f) { return new File([f.b], f.name, { type: f.type }); }) } : null; }); }
	function drop() { return db("readwrite", function (s) { s.delete("it"); }); }
	function send(it, to) { return put(it).then(function () { sessionStorage.setItem("ba:in", to.s + ":" + to.k); window.MESBundleStore.open(to.s, to.s === "cryptography" ? to.k ? "?tab=hash" : "?tab=crack" : to.s === "file-check" && to.k ? "?tab=url" : ""); }, function () { window.MESBundleToast("That is too big to hand over. Open the tool and choose the file there."); }); }
	/* what another app shares: a short text comes as a file "Shared text.txt" */
	function incoming(files) {
		var one = files.length === 1 && files[0], txt = one && window.MESTake.kind(one) === "text" && one.size < 200000 && !/\.(html?|csv|srt)$/i.test(one.name);
		return (txt ? one.text().then(function (t) { return { text: t, files: [] }; }) : Promise.resolve({ files: files })).then(function (it) { if (B.kind === "home" && window.MESToolsShow) return window.MESToolsShow(it); return put(it).then(function () { sessionStorage.setItem("ba:in", "home"); window.MESBundleStore.home(); }); });
	}
	if (window.MESAPP) window.MESAPP.open = incoming;
	window.MESToolsTake = { put: put, get: get, drop: drop, send: send, incoming: incoming };

	function setFiles(id, files) { var i = $(id), dt = new DataTransfer(); files.forEach(function (f) { dt.items.add(f); }); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); }
	function setText(id, t) { var e = $(id); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); return e; }
	function press(id) { var b = $(id); if (b) b.click(); }
	/* how each tool takes it: the same boxes and buttons a person would use */
	var IN = {
		"define": function (x) { $("df-q").value = x.text;   /* no input event: it would open the suggestions over the answer */ press("df-go"); }, "pronounce": function (x) { setText("pr-q", x.text); press("pr-go"); },
		"translate": function (x) { if (x.files.length) setFiles("tr-file", x.files); else { press("tr-tab-text"); setText("tr-in", x.text); } },
		"speedreader": function (x) { if (x.files.length) setFiles("sr-file", x.files); else setText("sr-text", x.text); },
		"latex": function (x) { if (x.files.length) { $("lxo").open = true; setFiles("lxo-file", x.files); } else { setText("latex-source", x.text); press("latex-render"); } },
		"domain-lookup": function (x) { setText("dl-q", x.text); press("dl-go"); }, "ping": function (x) { setText("pg-host", x.text); $("pg-host").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); },
		"file-check": function (x) { if (x.files.length) setFiles("fc-files", x.files); else setText("fc-url", x.text); },
		"cryptography": function (x) { if (x.files.length) setFiles("cg-hfile", x.files); else { setText("cg-ct", x.text); press("cg-crack"); } },
		"fonts": function (x) { if (x.files.length) return setFiles("fn-fileinp", x.files); var b = D.querySelector("#fn .fn-rich,#fn [contenteditable]"); if (b) { b.textContent = x.text; b.dispatchEvent(new Event("input", { bubbles: true })); } },
		"ai-detector": function (x) { var f = x.files[0], k = f && window.MESTake.kind(f); if (k === "pic") setFiles("aid-ifile", x.files); else if (k === "video") { press("aid-t-vid"); setFiles("aid-vfile", x.files); } else { press("aid-t-text"); if (f) setFiles("aid-tfile", x.files); else { setText("aid-text", x.text); press("aid-tgo"); } } },
		"exif-viewer": function (x) { setFiles("ex-file", x.files); }, "font-finder": function (x) { setFiles("ff-file", x.files); }, "parallax": function (x) { setFiles("px-file", x.files); },
		"ascii": function (x) { setFiles(window.MESTake.kind(x.files[0]) === "video" ? "as-vfile" : "as-file", x.files); }
	};
	window.MESToolsIn = IN;
	if (B.kind === "tool") addEventListener("load", function () {
		var w = sessionStorage.getItem("ba:in") || ""; if (w.split(":")[0] !== B.slug || !IN[B.slug]) return; sessionStorage.removeItem("ba:in");
		setTimeout(function () { get().then(function (x) { if (!x) return; IN[B.slug](x); return drop(); }).catch(function (e) { console.error("take " + (e && e.message)); window.MESBundleToast("Could not take that over. Please open it here again."); }); }, 350);
	});
})();
