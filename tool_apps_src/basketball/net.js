/* MES Basketball: talking to /api/basketball and to Hive (window.BKNet), with stand-ins for local copies (localhost / ?mock=1). */
(function () {
	"use strict";
	if (typeof window === "undefined" || !document.getElementById("bk")) return;
	var B = window.MESBball, H = B.hive, MOCK = !/[?&]mock=0/.test(location.search) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), KEY = "mes-basketball:";
	function rnd() { return Math.random().toString(36).slice(2, 10); }
	function api(method, body, query) {
		if (MOCK) return Promise.resolve().then(function () { return mock(method, body, query || ""); });
		return fetch("/api/basketball" + (query || ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return { error: "The server answered strangely (" + r.status + ")." }; }).then(function (j) { if (!r.ok && !j.error) j.error = "Error " + r.status; return j; });
		}, function () { return { error: "No connection to mes.fm." }; });
	}
	function get(k) { try { return JSON.parse(localStorage.getItem(KEY + k) || "null"); } catch (e) { return null; } }
	function put(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }
	/* the same rules as the server, kept in localStorage: two tabs can play each other */
	function mock(method, b, q) {
		var now = Date.now(), DUR = B.ROUNDS.B.dur * 10, m;
		function pub(g) { var r = [0, 1].map(function (s) { return get("m:" + g.id + ":" + g.round + ":" + s) || { r: "", e: false }; }), o = { id: g.id, names: g.names, round: g.round, start: g.start, status: g.start ? "play" : "wait", runs: [r[0].r, r[1].r], end: [r[0].e, r[1].e], win: null, why: "" }; o.pts = o.runs.map(function (x) { var k = B.run("B", B.dec(x) || []); return k ? k.pts : 0; }); if (g.start) { if (g.left !== null) { o.status = "over"; o.win = 1 - g.left; o.why = "left"; } else if ((o.end[0] && o.end[1]) || now > g.start + DUR + 5000) { o.status = "over"; o.win = o.pts[0] === o.pts[1] ? -1 : o.pts[0] > o.pts[1] ? 0 : 1; o.why = "score"; } } return o; }
		var chain = get("chain") || [];
		if (method === "GET") {
			if (/lobby/.test(q)) return { open: (get("list") || []).map(function (i) { return get("g:" + i); }).filter(function (g) { return g && !g.start && g.pub && now - g.created < 1200000; }).map(function (g) { return { id: g.id, name: g.names[0], age: now - g.created }; }) };
			var runs = H.parse(chain).filter(H.check);
			if (/htop/.test(q)) { var best = {}; runs.forEach(function (o) { best[o.acct] = Math.max(best[o.acct] || 0, o.p); }); return { top: Object.keys(best).map(function (a) { return { acct: a, p: best[a] }; }).sort(function (x, y) { return y.p - x.p; }), recent: runs.slice().reverse().slice(0, 25).map(function (o) { var s = H.check(o); return { acct: o.acct, g: o.g, p: o.p, m: s.made, n: s.n, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; }) }; }
			if ((m = /hc=([^&]+)/.exec(q))) { var p = decodeURIComponent(m[1]).split("/"), r = runs.filter(function (o) { return o.acct === p[0] && o.g === p[1]; })[0]; return r ? { run: r, answers: runs.filter(function (o) { return o.h === p[0] && o.c === p[1]; }).map(function (o) { return { acct: o.acct, p: o.p }; }) } : { error: "That run is not listed (any more)." }; }
			m = /id=([a-z0-9]+)/.exec(q); var g0 = m && get("g:" + m[1]); return g0 ? { g: pub(g0), now: now } : { error: "Game not found." };
		}
		if (b.act === "hrun") return { ok: true };
		if (b.act === "new") { var g = { id: rnd(), names: [b.name, null], tok: [rnd() + rnd(), null], pub: b.pub, round: 0, start: 0, left: null, created: now }; put("g:" + g.id, g); put("list", [g.id].concat(get("list") || []).slice(0, 20)); return { g: pub(g), key: g.tok[0], seat: 0, now: now }; }
		var gg = get("g:" + b.id); if (!gg) return { error: "Game not found." };
		if (b.act === "join") { if (gg.start) return { error: "Someone else already joined that game." }; gg.tok[1] = rnd() + rnd(); gg.names[1] = b.name; gg.start = now + 6000; put("g:" + gg.id, gg); return { g: pub(gg), key: gg.tok[1], seat: 1, now: now }; }
		var seat = gg.tok.indexOf(b.key); if (seat < 0) return { error: "That isn't your game." };
		if (b.act === "shots") { if (b.round === gg.round && B.valid("B", B.dec(b.r))) put("m:" + gg.id + ":" + gg.round + ":" + seat, { r: b.r, e: !!b.end && now > gg.start + DUR - 1500 }); return { g: pub(gg), now: now }; }
		if (b.act === "leave") { if (pub(gg).status === "play") gg.left = seat; gg.gone = true; put("g:" + gg.id, gg); return { g: pub(gg), now: now }; }
		if (b.act === "rematch") { if (gg.gone) return { error: "The other player has left." }; if (b.round === gg.round && pub(gg).status === "over") { gg.round++; gg.start = now + 6000; gg.left = null; put("g:" + gg.id, gg); } return { g: pub(gg), now: now }; }
		if (b.act === "cancel") { localStorage.removeItem(KEY + "g:" + gg.id); return { ok: true }; }
		return { g: pub(gg), now: now };
	}
	function M() { return window.MESHive || null; }
	var real = {
		user: function () { var u = M() && M().user(); return u ? u.name : ""; },
		login: function (n) { return M() ? M().login(n) : Promise.reject(new Error("The Hive helpers did not load: reload the page.")); },
		logout: function () { if (M()) M().logout(); },
		onChange: function (f) { if (M()) M().onChange(f); else window.addEventListener("load", function () { if (M()) M().onChange(f); }); },
		help: function () { return M() ? M().helpHtml() : ""; },
		send: function (obj, label) { var me = this.user(); return M().keychain().then(function (k) { if (!k) throw new Error("Hive Keychain is not installed in this browser."); return new Promise(function (ok, no) { k.requestCustomJson(me, H.ID, "Posting", JSON.stringify(obj), label, function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); }); }); },
		ops: function (a) { return M().call("condenser_api.get_account_history", [a, -1, 1000, 262144, 0]).then(function (r) { return H.parse(r || [], a); }); }
	}, subs = [];
	var fake = {
		user: function () { try { return sessionStorage.getItem(KEY + "me") || ""; } catch (e) { return ""; } },
		login: function (n) { n = String(n || "").replace(/^@/, "").toLowerCase(); if (!H.ACCT_RE.test(n)) return Promise.reject(new Error("Type a Hive username.")); sessionStorage.setItem(KEY + "me", n); subs.forEach(function (f) { f(); }); return Promise.resolve({ name: n }); },
		logout: function () { sessionStorage.removeItem(KEY + "me"); subs.forEach(function (f) { f(); }); }, onChange: function (f) { subs.push(f); }, help: function () { return ""; },
		send: function (obj) { var c = get("chain") || [], t = rnd() + rnd(); c.push([c.length, { trx_id: t, timestamp: new Date().toISOString().slice(0, 19), op: ["custom_json", { id: H.ID, required_auths: [], required_posting_auths: [this.user()], json: JSON.stringify(obj) }] }]); put("chain", c); return Promise.resolve(t); },
		ops: function (a) { return Promise.resolve(H.parse(get("chain") || [], a)); }
	};
	window.BKNet = { api: api, hive: MOCK ? fake : real, MOCK: MOCK };
})();
