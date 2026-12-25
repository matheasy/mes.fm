/* Speech in the phone apps. The pages speak and listen through the browser's own calls (speechSynthesis, SpeechRecognition). A web view on Android has neither,
   on an iPhone it has only the first, so the missing ones are made here from the native part (native/MesSpeechPlugin.*). Also: options folded away on small screens. */
(function (root) {
	"use strict";
	/* What a phone hears comes as "everything so far", and after a pause some phones start again with an empty line. Keeps the finished parts. */
	function Heard() { this.parts = []; this.now = ""; }
	Heard.prototype.feed = function (t) {
		t = String(t || "").replace(/\s+/g, " ").trim(); var a = this.now.toLowerCase().split(" "), b = t.toLowerCase().split(" ");
		if (!t) return;
		if (this.now && b.length < a.length * 0.6 && b[0] !== a[0]) { this.parts.push(this.now); }
		this.now = t;
	};
	Heard.prototype.end = function () { if (this.now) this.parts.push(this.now); this.now = ""; };
	/* Phones write "twelve" as "12". The passages spell small numbers out, so a digit that is not in the passage is spelled too (0 to 999), else a word read well would count as wrong. */
	var ONE = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TEN = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
	function numWords(n) { return n < 20 ? ONE[n] : n < 100 ? TEN[n / 10 | 0] + (n % 10 ? "-" + ONE[n % 10] : "") : ONE[n / 100 | 0] + " hundred" + (n % 100 ? " " + numWords(n % 100) : ""); }
	function spell(t, passage) { return String(t || "").replace(/\b(\d{1,2}):00\b/g, function (m, d) { return passage.indexOf(":00") >= 0 ? m : d; }).replace(/(^|[\s(])(\d{1,3})(?=$|[\s.,;:!?)])(?![.,:]\d)/g, function (m, a, d) { return new RegExp("(^|\\D)" + d + "($|\\D)").test(passage) ? m : a + numWords(+d); }); }
	if (typeof module !== "undefined" && module.exports) { module.exports = { Heard: Heard, spell: spell, numWords: numWords }; return; }

	var C = root.Capacitor, P = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.MesSpeech, android = !!P && C.getPlatform() === "android";
	if (P) {
		/* ---------- listening ---------- */
		var cur = null, SR = function () { this.lang = "en-US"; this.continuous = true; this.interimResults = true; this.onresult = this.onerror = this.onend = this.onstart = null; };
		var tell = function (r, n, e) { if (typeof r["on" + n] === "function") r["on" + n](e || {}); };
		SR.prototype.start = function () {
			var me = this; if (cur) throw new Error("already started"); cur = me; me.h = new Heard();
			P.listen({ lang: me.lang }).then(function () { if (cur === me) tell(me, "start"); }, function (e) { if (cur !== me) return; cur = null; tell(me, "error", { error: (e && e.code) || "service-not-allowed" }); tell(me, "end"); });
		};
		SR.prototype.stop = function () { if (cur === this) P.hush({ finish: true }).catch(function () { }); };
		SR.prototype.abort = function () { if (cur === this) { cur = null; P.hush({ finish: false }).catch(function () { }); } };
		P.addListener("heard", function (d) {
			var r = cur; if (!r) return; r.h.feed(spell(d.text, (document.getElementById("tv-passage") || {}).textContent || "")); if (d.final) r.h.end(); give(r);
		});
		var give = function (r) {
			var list = r.h.parts.map(function (t) { return Object.assign([{ transcript: t, confidence: 1 }], { isFinal: true }); }); if (r.h.now) list.push(Object.assign([{ transcript: r.h.now, confidence: 0.5 }], { isFinal: false }));
			tell(r, "result", { resultIndex: Math.max(0, list.length - 1), results: list });
		};
		P.addListener("pause", function () { if (cur) cur.h.end(); });   // the service starts again after a pause, the test goes on
		P.addListener("level", function (d) { document.documentElement.style.setProperty("--mic", Math.max(0, Math.min(1, d.v))); });
		P.addListener("ended", function (d) { var r = cur; cur = null; if (!r) return; if (r.h.now) { r.h.end(); give(r); } if (d.error) tell(r, "error", { error: d.error }); tell(r, "end"); });
		addEventListener("pagehide", function () { if (cur) { cur = null; P.hush({ finish: false }).catch(function () { }); } });
		Object.defineProperty(root, "SpeechRecognition", { value: SR, configurable: true, writable: true });
	}
	if (android) {
		/* ---------- speaking (Android's web view has no speechSynthesis) ---------- */
		var U = function (t) { this.text = String(t || ""); this.lang = ""; this.voice = null; this.rate = this.pitch = this.volume = 1; this.onstart = this.onend = this.onerror = null; }, voices = [], live = {}, n = 0, ear = [];
		var SS = { speaking: false, pending: false, paused: false, onvoiceschanged: null,
			getVoices: function () { return voices; },
			speak: function (u) { var id = "u" + (++n); live[id] = u; SS.speaking = true; P.speak({ id: id, text: u.text, voice: (u.voice && u.voice.voiceURI) || "", lang: u.lang || (u.voice && u.voice.lang) || "en-US", rate: u.rate, pitch: u.pitch, volume: u.volume }).catch(function () { over(id, "synthesis-failed"); }); },
			cancel: function () { Object.keys(live).forEach(function (id) { over(id, "canceled"); }); P.silence().catch(function () { }); },
			pause: function () { }, resume: function () { },
			addEventListener: function (t, f) { if (t === "voiceschanged") ear.push(f); }, removeEventListener: function (t, f) { ear = ear.filter(function (x) { return x !== f; }); } };
		var over = function (id, err) { var u = live[id]; if (!u) return; delete live[id]; SS.speaking = Object.keys(live).length > 0; if (err) { if (u.onerror) u.onerror({ error: err, utterance: u }); } else if (u.onend) u.onend({ utterance: u }); };
		P.addListener("saying", function (d) { var u = live[d.id]; if (u && u.onstart) u.onstart({ utterance: u }); });
		P.addListener("said", function (d) { over(d.id, d.error || ""); });
		var ask = function (tries) { P.voices().then(function (r) { voices = (r.voices || []).map(function (v) { return { voiceURI: v.id, name: v.name, lang: v.lang, localService: !v.online, "default": !!v.def }; }); if (!voices.length && tries) return setTimeout(function () { ask(tries - 1); }, 700); ear.forEach(function (f) { f({}); }); if (SS.onvoiceschanged) SS.onvoiceschanged({}); }, function () { }); };
		Object.defineProperty(root, "speechSynthesis", { value: SS, configurable: true }); Object.defineProperty(root, "SpeechSynthesisUtterance", { value: U, configurable: true, writable: true }); ask(8);
		addEventListener("pagehide", function () { P.silence().catch(function () { }); });
	}

	/* ---------- the options of the listening and the speaking test in one fold; away while the test runs ---------- */
	document.addEventListener("DOMContentLoaded", function () {
		/* an iPhone lays its keyboard over the page without making the page smaller: --see is the height that can be seen */
		var vv = root.visualViewport, see = function () { document.documentElement.style.setProperty("--see", Math.round(vv.height) + "px"); }; if (vv) { vv.addEventListener("resize", see); see(); }
		var foc = document.getElementById("tt-focus"); if (foc && document.documentElement.classList.contains("ba-touch")) foc.textContent = "Tap here to start typing";
		var box = document.getElementById("tc") || document.getElementById("tv"); if (!box) return;
		var main = box.querySelector(".tt-main"), id = box.id, d = document.createElement("details"), s = document.createElement("summary"), t = document.createElement("span"), big = matchMedia("(min-width:900px) and (min-height:700px)"), start = document.getElementById(id + "-start");
		d.className = "ty-opts"; t.textContent = "Options"; s.appendChild(t); d.appendChild(s); main.insertBefore(d, main.firstChild);
		Array.prototype.forEach.call(main.querySelectorAll(":scope > .tt-opts, :scope > .tc-voices, :scope > .tt-diffnote"), function (e) { d.appendChild(e); });
		var fit = function () { if (big.matches) d.open = true; else d.open = false; }; fit(); if (big.addEventListener) big.addEventListener("change", fit);
		var say = function () { var a = Array.prototype.map.call(d.querySelectorAll(".tu-seg button[aria-pressed=true]"), function (b) { return b.offsetParent || !d.open ? b.parentNode.id === "tc-pace" ? b.textContent + " WPM" : b.closest("[hidden]") ? "" : b.textContent.trim() : ""; }).filter(Boolean); t.textContent = "Options: " + a.slice(0, 3).join(", ").toLowerCase().replace("wpm", "WPM"); };
		setTimeout(say, 60); d.addEventListener("click", function () { setTimeout(say, 30); });
		/* a button that takes the focus closes the keyboard, the page jumps and the tap misses: the text box keeps the focus until the test is done */
		if (document.documentElement.classList.contains("ba-touch")) { box.addEventListener("mousedown", function (e) { var b = e.target.closest("button"), a = document.activeElement; if (b && a && a.tagName === "TEXTAREA") e.preventDefault(); });
			document.getElementById(id + "-done").addEventListener("click", function () { if (document.activeElement) document.activeElement.blur(); }); }
		if (start) new MutationObserver(function () { var run = document.getElementById(id + "-done"); document.documentElement.classList.toggle("ty-run", !!run && !run.disabled); }).observe(box, { subtree: true, attributes: true, attributeFilter: ["disabled"] });
	});
})(typeof window === "undefined" ? globalThis : window);
