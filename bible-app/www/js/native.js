/* MES Bible app glue.
 * window.MESAppShare({title, text, url}) -> Promise   the phone's share sheet (@capacitor/share)
 * window.MESAppTTS.speak(text, rate) -> Promise (resolves when it has been read), .stop()   read aloud (@capacitor-community/text-to-speech;
 *   Android's WebView has no speechSynthesis)
 * iOS WKWebView answers fetch() of the app's own files with status 0: they are reported as 200 (the Bible data is fetched). */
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
	function plug(n) { return (C.Plugins && C.Plugins[n]) || (C.registerPlugin && C.registerPlugin(n)); }
	var Share = plug("Share"), TTS = plug("TextToSpeech");
	if (Share) window.MESAppShare = function (o) { return Share.share({ title: o.title || "", text: o.text || "", url: o.url || undefined, dialogTitle: "Share" }); };
	if (TTS) window.MESAppTTS = {
		speak: function (text, rate) { return TTS.speak({ text: String(text || ""), lang: "en-US", rate: rate || 1, pitch: 1, volume: 1, category: "playback" }); },
		stop: function () { try { return TTS.stop(); } catch (e) {} }
	};
})();
