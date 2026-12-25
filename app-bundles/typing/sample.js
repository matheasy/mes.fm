/* invented results for the store pictures and the check: six weeks of practice */
(function () {
	var r = 7, f = function () { r = (r * 16807) % 2147483647; return r / 2147483647; }, day = 864e5, now = Date.now(), T = [], L = [], V = [], K = {};
	for (var d = 42; d >= 0; d--) { if (d > 9 && f() < 0.35) continue; for (var i = 0, m = 1 + Math.floor(f() * 3); i < m; i++) { var ts = now - d * day - (m - i) * 6e5, g = (42 - d) * 0.45, k = f(); 
		if (k < 0.62) T.push({ ts: ts, k: "x", mode: "time", len: f() < 0.7 ? 30 : 60, diff: f() < 0.6 ? "medium" : "easy", f: "000000", wpm: Math.round((38 + g + f() * 9) * 10) / 10, raw: 55, acc: Math.round((91 + f() * 6 + g / 8) * 10) / 10, cons: 70, secs: 30 });
		else if (k < 0.85) L.push({ ts: ts, src: "passage", len: "short", pace: 100, wait: 1, caps: 0, strict: 0, wpm: Math.round(30 + g + f() * 7), acc: Math.round(90 + f() * 8), rep: 0, secs: 74 }); else V.push({ ts: ts, len: "short", strict: 0, wpm: Math.round(96 + g + f() * 14), acc: Math.round(91 + f() * 7), secs: 33 }); } }
	"abcdefghijklmnopqrstuvwxyz".split("").forEach(function (c, i) { var a = 60 + Math.floor(f() * 300), hard = "pqbxz".indexOf(c) >= 0; K[c] = { a: a, m: Math.round(a * (hard ? 0.09 + f() * 0.05 : 0.01 + f() * 0.03)), ms: a * 190, n: a }; });
	var o = JSON.parse(localStorage.getItem("mes-typingtest:v1") || "{}"); o.hist = T; o.keys = K; localStorage.setItem("mes-typingtest:v1", JSON.stringify(o)); o = JSON.parse(localStorage.getItem("mes-transcribe:v1") || "{}"); o.hist = L; localStorage.setItem("mes-transcribe:v1", JSON.stringify(o)); localStorage.setItem("mes-voicetest:hist", JSON.stringify(MESBUNDLE.tools.indexOf("typing-test-voice") < 0 ? [] : V));
})();
