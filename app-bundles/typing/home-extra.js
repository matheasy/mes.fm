/* The Progress page of MES Typing Test: the results of all three tests, kept only on this device. Sums: progress-lib.js */
(function () {
	"use strict";
	var D = document, $ = function (i) { return D.getElementById(i); }, B = window.MESBUNDLE, desk = !!window.MESDeskBridge;
	var KINDS = { type: ["Type", "typing-test"], listen: ["Listen", "typing-test-transcribe"], speak: ["Speak", "typing-test-voice"] }, RANGES = { 7: "7 days", 30: "30 days", 0: "All" };
	function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }
	function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var S = Object.assign({ kind: "", range: 0, what: "wpm", more: 0 }, get("ty:view", {})), all = [], keys = {};
	S.more = 0;
	function load() { var t = get("mes-typingtest:v1", {}) || {}, l = get("mes-transcribe:v1", {}) || {}; keys = t.keys || {}; all = TP.gather(t.hist, l.hist, get("mes-voicetest:hist", [])); if (!KINDS[S.kind]) S.kind = all.length ? all[all.length - 1].kind : "type"; }
	function when(ts, long) { var d = new Date(ts); return d.toLocaleDateString(undefined, long ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" }); }
	function r0(v) { return String(Math.round(v)); }
	function seg(id, map, cur) { $(id).innerHTML = Object.keys(map).map(function (k) { return '<button type="button" data-v="' + k + '" aria-pressed="' + (String(k) === String(cur)) + '">' + map[k] + "</button>"; }).join(""); }
	function tile(v, t, x) { return '<div class="ty-tile"><b>' + v + "</b><span>" + t + "</span>" + (x ? "<small>" + x + "</small>" : "") + "</div>"; }

	function chart(list) {
		var l = list.slice(-120), v = l.map(function (x) { return S.what === "wpm" ? x.wpm : x.acc; }), W = Math.max(300, Math.min(1100, $("ty-out").clientWidth - 34 || 640)), H = W < 500 ? 210 : 250, L = 38, R = 12, T = 12, Bm = 26;
		var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), tk = TP.scale(S.what === "wpm" ? Math.max(0, lo - 5) : Math.max(0, lo - 2), S.what === "wpm" ? hi + 3 : 100, 4), a = tk[0], b = tk[tk.length - 1];
		var X = function (i) { return l.length > 1 ? L + (W - L - R) * i / (l.length - 1) : (L + W - R) / 2; }, Y = function (y) { return T + (H - T - Bm) * (1 - (y - a) / (b - a)); }, tr = TP.trend(v, 10), g = "";
		tk.forEach(function (t) { g += '<line class="g" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text x="' + (L - 7) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + t + (S.what === "acc" ? "%" : "") + "</text>"; });
		var n = Math.min(W < 500 ? 3 : 6, l.length), said = ""; for (var i = 0; i < n; i++) { var k = n === 1 ? 0 : Math.round(i * (l.length - 1) / (n - 1)), s = when(l[k].ts); if (s !== said) g += '<text x="' + X(k) + '" y="' + (H - 7) + '" text-anchor="' + (n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle") + '">' + esc(s) + "</text>"; said = s; }
		if (l.length > 2) g += '<polyline class="t" points="' + tr.map(function (y, j) { return X(j).toFixed(1) + "," + Y(y).toFixed(1); }).join(" ") + '"/>';
		var r = l.length > 60 ? 3 : 4.5;
		g += l.map(function (x, j) { return '<circle class="k-' + x.kind + '" cx="' + X(j).toFixed(1) + '" cy="' + Y(v[j]).toFixed(1) + '" r="' + r + '"/>'; }).join("");
		return { html: '<div class="ty-head"><h2>' + (S.what === "wpm" ? "Speed, test by test" : "Accuracy, test by test") + '</h2><div class="ty-seg" id="ty-what" role="group" aria-label="What the chart shows"><button type="button" data-v="wpm" aria-pressed="' + (S.what === "wpm") + '">WPM</button><button type="button" data-v="acc" aria-pressed="' + (S.what === "acc") + '">Accuracy</button></div></div>' +
			'<p class="ty-read" id="ty-read"></p><svg id="ty-chart" viewBox="0 0 ' + W + " " + H + '" style="height:' + H + 'px" role="img" aria-label="' + l.length + " results, newest " + r0(v[v.length - 1]) + '">' + g + '<g id="ty-cur" hidden><line y1="' + T + '" y2="' + (H - Bm) + '"/><circle r="7"/></g></svg>' +
			'<div class="ty-leg">' + (l.length > 2 ? '<span><i class="line"></i>average of the last 10</span>' : "") + "</div>",
			on: function () {
				var svg = $("ty-chart"), out = $("ty-read"), cur = $("ty-cur"), tip = l.length > 1 ? (desk ? "Point at the chart to read a result." : "Slide a finger along the chart to read a result.") : "One result so far. The line grows with every test."; out.textContent = tip;
				function at(e) { var b = svg.getBoundingClientRect(), x = (e.clientX - b.left) * W / b.width, i = l.length > 1 ? Math.max(0, Math.min(l.length - 1, Math.round((x - L) / (W - L - R) * (l.length - 1)))) : 0, q = l[i]; cur.removeAttribute("hidden"); cur.firstChild.setAttribute("x1", X(i)); cur.firstChild.setAttribute("x2", X(i)); cur.lastChild.setAttribute("cx", X(i)); cur.lastChild.setAttribute("cy", Y(v[i])); out.innerHTML = "<b>" + r0(q.wpm) + " WPM, " + r0(q.acc) + "%</b> · " + KINDS[q.kind][0] + ", " + esc(q.name) + " · " + esc(when(q.ts, true)); }
				svg.addEventListener("pointermove", at); svg.addEventListener("pointerdown", at); svg.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { cur.setAttribute("hidden", ""); out.textContent = tip; } });
				$("ty-what").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.what = b.dataset.v; keep(); paint(); } };
			} };
	}
	function week(now) {   // the last 14 days: how many tests each day
		var days = [], i, d; for (i = 13; i >= 0; i--) { d = new Date(now); d.setDate(d.getDate() - i); days.push({ d: d, n: all.filter(function (x) { return TP.day(x.ts) === TP.day(+d); }).length }); }
		var mx = Math.max.apply(null, days.map(function (x) { return x.n; })) || 1;
		return '<section class="ty-card"><h2>The last 14 days, all tests</h2><div class="ty-days" role="img" aria-label="Tests on each of the last 14 days: ' + days.map(function (x) { return x.n; }).join(", ") + '">' + days.map(function (x, j) { return '<div title="' + esc(when(+x.d)) + ": " + x.n + (x.n === 1 ? " test" : " tests") + '"><em>' + (x.n || "") + '</em><i style="height:' + (x.n ? Math.max(8, 100 * x.n / mx) : 0) + '%"></i><span>' + (j === 13 ? "Today" : x.d.toLocaleDateString(undefined, { weekday: "narrow" })) + "</span></div>"; }).join("") + "</div></section>";
	}
	function keymap() {
		var l = TP.letters(keys), any = Object.keys(l).some(function (c) { return l[c].a >= 5; }), w = TP.weak(keys, 5); if (!any) return "";
		return '<section class="ty-card"><h2>Your keys in the Typing Test</h2><div class="ty-kb">' + ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map(function (row) { return "<div>" + row.split("").map(function (c) { var o = l[c], p = o && o.a ? 100 * o.m / o.a : 0; return '<button type="button" data-c="' + c + '" style="--p:' + Math.min(1, p / 15).toFixed(2) + '" aria-label="' + c.toUpperCase() + ": " + (o && o.a ? p.toFixed(1) + " percent wrong" : "not typed yet") + '"><span>' + c.toUpperCase() + "</span></button>"; }).join("") + "</div>"; }).join("") + '</div><p class="ty-read" id="ty-key">Redder = more mistakes. ' + (desk ? "Click" : "Tap") + " a key for its numbers.</p>" +
			(w.length ? '<div class="ty-weak"><span>Hardest for you: <b>' + w.map(function (x) { return x.c.toUpperCase(); }).join(" ") + '</b></span><button type="button" class="ty-btn p" data-weak="' + w.map(function (x) { return x.c; }).join("") + '">Practise these keys</button></div>' : "") + "</section>";
	}
	function rows(l, cls) { return l.map(function (x) { return '<tr><td>' + esc(x.name) + "</td><td><b>" + r0(x.wpm) + "</b></td><td>" + r0(x.acc) + "%</td><td>" + esc(when(x.ts, cls)) + "</td></tr>"; }).join(""); }
	function table(l, long) { return '<div class="ty-tw"><table><thead><tr><th>Test</th><th>WPM</th><th>Accuracy</th><th>When</th></tr></thead><tbody>' + rows(l, long) + "</tbody></table></div>"; }

	function paint() {
		var now = Date.now(), kinds = {}; Object.keys(KINDS).forEach(function (k) { if (B.tools.indexOf(KINDS[k][1]) >= 0 || all.some(function (x) { return x.kind === k; })) kinds[k] = KINDS[k][0]; });
		seg("ty-kind", kinds, S.kind); seg("ty-range", RANGES, S.range);
		var from = +S.range ? new Date(now) : null; if (from) { from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - S.range + 1); }
		var l = all.filter(function (x) { return x.kind === S.kind && (!from || x.ts >= +from); }), out = $("ty-out"), h;
		if (!all.length) h = '<section class="ty-card ty-none"><h2>No results yet</h2><p>Finish a test and it shows here: your speed over time, your best results and the keys that slow you down.</p><button type="button" class="ty-btn p" data-go="typing-test">Start with a 30 second test</button></section>';
		else if (!l.length) h = '<section class="ty-card ty-none"><p>' + (all.some(function (x) { return x.kind === S.kind; }) ? 'No results in these days.</p><button type="button" class="ty-btn" data-all="1">Show all days</button>' : "No results of this test yet.</p>" + (B.tools.indexOf(KINDS[S.kind][1]) >= 0 ? '<button type="button" class="ty-btn p" data-go="' + KINDS[S.kind][1] + '">Start one</button>' : "")) + "</section>";
		else {
			var s = TP.sums(l, now), st = TP.streak(all, now), c = chart(l), b = TP.bests(l), rec = l.slice().reverse();
			h = '<div class="ty-tiles">' + tile(r0(s.best), "best WPM") + tile(r0(s.last10), "WPM, last 10", s.gain === null ? "" : (s.gain >= 0 ? "+" : "") + r0(s.gain) + " since the start") + tile(r0(s.acc10) + "%", "accuracy, last 10") + tile(st, st === 1 ? "day in a row" : "days in a row") + tile(s.n, s.n === 1 ? "test" : "tests", s.secs ? TP.time(s.secs) + " of practice" : "") + "</div>" +
				'<section class="ty-card">' + c.html + '</section><div class="ty-two">' + week(now) + (S.kind === "type" ? keymap() : "") + "</div>" +
				'<section class="ty-card"><h2>Personal bests</h2>' + table(b.slice(0, 8)) + '</section><section class="ty-card"><h2>All results</h2>' + table(rec.slice(0, 15 + S.more), true) + (rec.length > 15 + S.more ? '<button type="button" class="ty-btn" id="ty-more">Show more (' + (rec.length - 15 - S.more) + ")</button>" : "") +
				'<div class="ty-foot"><button type="button" class="ty-btn" id="ty-csv">Save all as CSV</button><button type="button" class="ty-btn d" id="ty-clear">Delete all results</button></div></section>';
		}
		if (B.tools.indexOf("typing-test-voice") < 0) h += '<p class="ty-note">Prefer to speak? The <a href="https://mes.fm/typing-test-voice" target="_blank" rel="noopener">Voice Typing Test</a> needs the speech recognition of a browser, so on a computer it opens on mes.fm. It is built into the phone and tablet app.</p>';
		out.innerHTML = h; if (c) c.on();
	}
	function keep() { set("ty:view", { kind: S.kind, range: S.range, what: S.what }); }
	function save(name, text) { var a = D.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = name; D.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
	addEventListener("DOMContentLoaded", function () {
		load();
		$("ty-kind").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.kind = b.dataset.v; S.more = 0; keep(); paint(); } };
		$("ty-range").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.range = +b.dataset.v; S.more = 0; keep(); paint(); } };
		$("ty-out").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.go) window.MESBundleStore.open(b.dataset.go);
			else if (b.dataset.weak) window.MESBundleStore.open("typing-test", "?weak=" + b.dataset.weak);
			else if (b.dataset.all) { S.range = 0; keep(); paint(); }
			else if (b.dataset.c) { var o = TP.letters(keys)[b.dataset.c]; $("ty-key").textContent = b.dataset.c.toUpperCase() + ": " + (o && o.a ? o.m + " wrong of " + o.a + " (" + (100 * o.m / o.a).toFixed(1) + "%)" : "not typed yet"); }
			else if (b.id === "ty-more") { S.more += 50; paint(); }
			else if (b.id === "ty-csv") save("typing-results.csv", TP.csv(all));
			else if (b.id === "ty-clear" && confirm("Delete all results of all tests on this device? This cannot be undone.")) { ["mes-typingtest:v1", "mes-transcribe:v1"].forEach(function (k) { var o = get(k, null); if (o) { o.hist = []; if (o.keys) o.keys = {}; set(k, o); } }); var v = get("mes-voicetest:v1", null); if (v) { v.best = {}; set("mes-voicetest:v1", v); } set("mes-voicetest:hist", []); load(); paint(); }
		});
		paint(); var w = innerWidth; addEventListener("resize", function () { if (innerWidth !== w) { w = innerWidth; paint(); } }); addEventListener("storage", function () { load(); paint(); });
	});
})();
