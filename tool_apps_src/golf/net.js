/* MES Golf: talking to /api/golf and to Hive (window.GFNet), with stand-ins for local copies (localhost / ?mock=1). */
(function () {
	"use strict";
	if (typeof window === "undefined" || !document.getElementById("gf")) return;
	var G = window.MESGolf, H = G.hive, MOCK = !/[?&]mock=0/.test(location.search) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), KEY = "mes-golf:";
	function rnd() { return Math.random().toString(36).slice(2, 10); }
	function api(method, body, query) {
		if (MOCK) return Promise.resolve().then(function () { return mock(method, body, query || ""); });
		return fetch("/api/golf" + (query || ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return { error: "The server answered strangely (" + r.status + ")." }; }).then(function (j) { if (!r.ok && !j.error) j.error = "Error " + r.status; return j; });
		}, function () { return { error: "No connection to mes.fm." }; });
	}
	function get(k) { try { return JSON.parse(localStorage.getItem(KEY + k) || "null"); } catch (e) { return null; } }
	function put(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }
	/* the same rules as the server, kept in localStorage: two tabs can play each other */
	function mock(method, b, q) {
		var now = Date.now(), m, chain = get("chain") || [];
		function pub(g) {
			var o = { id: g.id, o: g.o, pub: g.pub, round: g.round, start: g.start, status: g.start ? "play" : "wait", win: [], players: g.p.map(function (p, i) { var r = get("m:" + g.id + ":" + g.round + ":" + i) || { r: "", n: 0, to: 0, thru: 0, done: false }; return { name: p.n, r: r.r, n: r.n, to: r.to, thru: r.thru, done: r.done, left: !!p.left, idle: false }; }) };
			if (g.start) { var inn = o.players.filter(function (p) { return !p.left; }), d = o.players.filter(function (p) { return p.done; }); if (inn.length < 2 || inn.every(function (p) { return p.done; })) { o.status = "over"; var best = Math.min.apply(null, d.map(function (p) { return p.n; })); o.players.forEach(function (p, i) { if (d.length ? p.done && p.n === best : inn.length === 1 && inn[0] === p) o.win.push(i); }); } } return o;
		}
		if (method === "GET") {
			if (/lobby/.test(q)) return { open: (get("list") || []).map(function (i) { return get("g:" + i); }).filter(function (g) { return g && !g.start && g.pub && g.p.length < 4 && now - g.created < 1800000; }).map(function (g) { return { id: g.id, name: g.p[0].n, o: g.o, players: g.p.length, age: now - g.created }; }) };
			var runs = H.parse(chain).map(function (o) { o.res = H.check(o); return o; }).filter(function (o) { return o.res; });
			if ((m = /htop=(\w+)/.exec(q))) { var best = {}; runs.forEach(function (o) { if (G.board(G.optParse(o.o)) === m[1] && (!best[o.acct] || o.res.to < best[o.acct].to)) best[o.acct] = { acct: o.acct, to: o.res.to, n: o.n, g: o.g, o: o.o }; }); return { top: Object.keys(best).map(function (a) { return best[a]; }).sort(function (x, y) { return x.to - y.to; }), recent: runs.slice().reverse().slice(0, 25).map(function (o) { return { acct: o.acct, g: o.g, o: o.o, n: o.n, par: o.res.par, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; }) }; }
			if ((m = /hc=([^&]+)/.exec(q))) { var p = decodeURIComponent(m[1]).split("/"), r = runs.filter(function (o) { return o.acct === p[0] && o.g === p[1]; })[0]; return r ? { run: { acct: r.acct, g: r.g, o: r.o, r: r.r, n: r.n, to: r.to }, answers: runs.filter(function (o) { return o.h === p[0] && o.c === p[1]; }).map(function (o) { return { acct: o.acct, n: o.n }; }) } : { error: "That round is not listed (any more)." }; }
			m = /id=([a-z0-9]+)/.exec(q); var g0 = m && get("g:" + m[1]); return g0 ? { g: pub(g0), now: now } : { error: "Game not found." };
		}
		if (b.act === "hrun") return { ok: true };
		if (b.act === "new") { var g = { id: (rnd() + "abcdefgh").slice(0, 8), o: b.o, pub: b.pub, round: 0, start: 0, created: now, p: [{ n: b.name, k: rnd() + rnd() }] }; put("g:" + g.id, g); put("list", [g.id].concat(get("list") || []).slice(0, 20)); return { g: pub(g), key: g.p[0].k, seat: 0, now: now }; }
		var gg = get("g:" + b.id); if (!gg) return { error: "Game not found." };
		if (b.act === "join") { if (gg.start) return { error: "That game has started already." }; if (gg.p.length > 3) return { error: "That game is full." }; gg.p.push({ n: b.name, k: rnd() + rnd() }); put("g:" + gg.id, gg); return { g: pub(gg), key: gg.p[gg.p.length - 1].k, seat: gg.p.length - 1, now: now }; }
		var seat = -1; gg.p.forEach(function (p, i) { if (p.k === b.key) seat = i; }); if (seat < 0) return { error: "That isn't your game." };
		function draw() { var o = G.optParse(gg.o); o.s = Math.floor(Math.random() * 46656); gg.o = G.optCode(o); gg.round++; gg.start = now; put("g:" + gg.id, gg); }
		if (b.act === "start") { if (gg.p.length < 2) return { error: "Nobody has joined yet." }; if (!gg.start && seat === 0) draw(); return { g: pub(gg), now: now }; }
		if (b.act === "shots") { var s = b.round === gg.round && G.dec(b.r), res = s && G.run(G.optParse(gg.o), s); if (!res) return { error: "Those shots aren't possible.", now: now }; put("m:" + gg.id + ":" + gg.round + ":" + seat, { r: b.r, n: res.n, to: res.to, thru: res.thru, done: res.done }); return { g: pub(gg), now: now }; }
		if (b.act === "leave") { gg.p[seat].left = true; put("g:" + gg.id, gg); return { g: pub(gg), now: now }; }
		if (b.act === "rematch") { if (gg.p.filter(function (p) { return !p.left; }).length < 2) return { error: "The others have left." }; if (b.round === gg.round && pub(gg).status === "over") draw(); return { g: pub(gg), now: now }; }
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
	window.GFNet = { api: api, hive: MOCK ? fake : real, MOCK: MOCK };
})();
