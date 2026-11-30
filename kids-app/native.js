/* MES Kids app: small fixes for the app WebView (no plugin calls, nothing leaves the phone).
 * iOS: the app's own files (capacitor://localhost/...) come back from fetch() with status 0 although the body is there, so code that checks
 * response.ok (the voice-clip index) thinks they failed. Report them as 200. */
(function () {
	var C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
	var android = C.getPlatform && C.getPlatform() === "android";
	if (!android && window.fetch) {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			var own = !/^[a-z]+:/i.test(url) || url.indexOf(location.origin) === 0;
			return f0(input, init).then(function (r) {
				if (!own || r.status !== 0 || r.type === "opaque") return r;
				return r.arrayBuffer().then(function (b) {
					if (!b.byteLength) return r;
					return new Response(b, { status: 200, statusText: "OK", headers: r.headers });
				});
			});
		};
	}
})();

/* Android: the WebView has no speechSynthesis. A small stand-in with the same shape (speak / cancel / getVoices, utterance onstart /
 * onend / onerror) speaks through the phone's own text-to-speech engine (SpeechPlugin.java), so sentences without a pre-made voice clip
 * (math questions) are still said out loud. One voice is listed: the phone's default. */
(function () {
	var C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform() || C.getPlatform() !== "android" || window.speechSynthesis) return;
	var P = (C.Plugins && C.Plugins.Speech) || (C.registerPlugin && C.registerPlugin("Speech")); if (!P) return;
	var lang = (navigator.language || "en-US");
	var VOICE = { name: "Phone voice", lang: lang, voiceURI: "android-tts", localService: true, default: true };
	function Utt(text) { this.text = String(text || ""); this.lang = lang; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onstart = this.onend = this.onerror = this.onboundary = null; }
	window.SpeechSynthesisUtterance = Utt;
	var gen = 0, queue = Promise.resolve();
	var S = {
		speaking: false, pending: false, paused: false, onvoiceschanged: null,
		getVoices: function () { return [VOICE]; },
		addEventListener: function () {}, removeEventListener: function () {},
		pause: function () {}, resume: function () {},
		cancel: function () { gen++; S.speaking = false; P.stop().catch(function () {}); },
		speak: function (u) {
			var g = gen;
			queue = queue.then(function () {
				if (g !== gen) return;
				S.speaking = true;
				var started = false, t = setTimeout(function () { if (!started && u.onstart) { started = true; u.onstart({}); } }, 60);
				return P.speak({ text: u.text, lang: (u.voice && u.voice.lang) || u.lang || lang, rate: u.rate, pitch: u.pitch, volume: u.volume }).then(function (r) {
					clearTimeout(t); S.speaking = false;
					if (!started && u.onstart && r && r.result === "done") u.onstart({});
					if (r && (r.result === "error" || r.result === "unavailable")) { if (u.onerror) u.onerror({ error: "synthesis-failed" }); }
					else if (u.onend) u.onend({});
				}, function () { clearTimeout(t); S.speaking = false; if (u.onerror) u.onerror({ error: "synthesis-failed" }); });
			});
		}
	};
	window.speechSynthesis = S;
})();
