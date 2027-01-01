/* MESArcadeNames: a leaderboard with names, for players without a Hive account (mes.fm/rock-rumble, /jet-ski-racing).
   A = MESArcadeNames.make({game: "rock-rumble" (key of api/arcade.js), lib, toast(text), onName(name)})
     A.name()                          the player's name ("" = none chosen yet)
     A.ask(then)                       the same, but makes one up first when there is none
     A.nameBox(box, done)              a line to change the name (also on every result that is already on a board)
     A.postBox(box, rec, done)         "Put it on the leaderboard": name, button, then the place
     A.board(box, key, cols, empty)    draws the board; cols = [[heading, fn(row) -> html], ...] after place and name
   The name and a random secret are kept in localStorage "mes-arcade:me" and shared by the games. Names are checked by
   MESAvatar.cleanName (main_js/avatar-kit.js) here and again on the server. Call it a nickname: children play these games.
   On localhost or with ?mock=1 nothing is sent: the boards live in localStorage "mes-arcade:mock". */
(function (root) {
	"use strict";
	if (root.MESArcadeNames) return;
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), KEY = "mes-arcade:me", API = "/api/arcade", me = null;
	var A1 = "Sunny Happy Brave Jolly Lucky Swift Cosmic Mighty Clever Bouncy Golden Starry Breezy Zippy Cheeky Royal".split(" "), A2 = "Panda Otter Fox Koala Tiger Owl Dolphin Lynx Puffin Gecko Llama Falcon Turtle Dragon Penguin Badger".split(" ");
	/* the same look as game-kit.js, which only adds its styles when its Hive parts are drawn */
	var CSS = ".gk-row{display:flex;gap:.45em;flex-wrap:wrap;margin:.5em 0}.gk-row input{flex:1 1 9em;min-width:0}.gk .tu-btn{min-height:44px}.gk-tbl{width:100%;border-collapse:collapse}.gk-tbl th,.gk-tbl td{text-align:left;padding:.5em .55em;border-bottom:1px solid rgba(128,128,128,.3);font-variant-numeric:tabular-nums;color:inherit}.gk-tbl th{font-size:.85em;opacity:.8}.gk-tbl tr.me td{background:rgba(255,200,60,.18)}.gk p,.gk-p{margin:.35em 0;line-height:1.5;color:inherit}.gk-s{font-size:.92em;opacity:.85}", sty = document.createElement("style"); sty.textContent = CSS; document.head.appendChild(sty);
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function btn(t, fn, main) { var b = el("button", "tu-btn" + (main ? " tu-btn--primary" : "")); b.type = "button"; b.textContent = t; b.onclick = fn; return b; }
	function clean(s) { s = String(s == null ? "" : s); return root.MESAvatar && root.MESAvatar.cleanName ? root.MESAvatar.cleanName(s) : s.replace(/[^\p{L}\p{M}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 16); }
	function hex() { var q = new Uint8Array(16), s = ""; crypto.getRandomValues(q); q.forEach(function (b) { s += ("0" + b.toString(16)).slice(-2); }); return s; }
	function load() { if (me) return me; try { me = JSON.parse(localStorage.getItem(KEY)); } catch (e) { me = null; } if (!me || !/^[0-9a-f]{32}$/.test(me.id)) me = { id: hex(), name: "", m: "" }; me.name = clean(me.name); return me; }
	function keep() { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { /* stays for this visit */ } }
	function made() { var n = ""; try { n = root.MESAvatar && MESAvatar.current() && clean(MESAvatar.current().name); } catch (e) { /* no people */ } return n || A1[Math.floor(Math.random() * A1.length)] + " " + A2[Math.floor(Math.random() * A2.length)]; }
	window.addEventListener("storage", function (e) { if (e.key === KEY) { me = null; load(); } });

	function api(body, query) {
		if (MOCK) return Promise.resolve(mock(body, query));
		return fetch(API + (query ? "?" + new URLSearchParams(query).toString() : ""), body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.ok = r.ok; if (!r.ok && !j.error) j.error = "The server answered " + r.status + "."; return j; }); }, function () { return { ok: false, error: "Could not reach mes.fm. The game itself works without a connection." }; });
	}
	var libs = {};
	function mock(b, q) {
		var K = "mes-arcade:mock", db = { b: {}, n: {} }, L, l, v, k, m = b ? b.id.slice(0, 20) : ""; try { db = JSON.parse(localStorage.getItem(K)) || db; } catch (e) { /* empty */ }
		if (!b) { l = db.b[q.g + "|" + q.board] || []; v = l.findIndex(function (x) { return x.m === q.me; }); return { ok: true, top: l.slice(0, 50).map(function (x) { return { m: x.m, name: db.n[x.m] || "Player", sc: x.sc, n: x.n, ts: x.ts }; }), count: l.length, me: v < 0 ? null : { rank: v + 1, sc: l[v].sc } }; }
		if (b.act === "forget") { v = 0; for (k in db.b) { l = db.b[k].filter(function (x) { return x.m !== m; }); v += db.b[k].length - l.length; db.b[k] = l; } delete db.n[m]; localStorage.setItem(K, JSON.stringify(db)); return { ok: true, n: v }; }
		if (!clean(b.name)) return { ok: false, error: "Please choose another name: letters and numbers, no rude words." }; db.n[m] = clean(b.name); if (b.act === "rename") { localStorage.setItem(K, JSON.stringify(db)); return { ok: true, name: db.n[m] }; }
		L = libs[b.g]; v = L.verify(b.rec); if (!v.ok) return { ok: false, error: v.err }; k = b.g + "|" + v.board; l = db.b[k] || []; var old = l.filter(function (x) { return x.m === m; })[0], best = !old || (L.LOW ? v.sc < old.sc : v.sc > old.sc);
		if (best) { l = l.filter(function (x) { return x.m !== m; }); l.push({ m: m, sc: v.sc, n: v.n, ts: Date.now() }); l.sort(function (x, y) { return L.LOW ? x.sc - y.sc : y.sc - x.sc; }); } db.b[k] = l; localStorage.setItem(K, JSON.stringify(db));
		return { ok: true, board: v.board, rank: 1 + l.findIndex(function (x) { return x.m === m; }), count: l.length, best: best, sc: v.sc, name: db.n[m], m: m };
	}

	function make(cfg) {
		var toast = cfg.toast || function () {}; libs[cfg.game] = cfg.lib;
		function setName(t) { var n = clean(t); if (!n) return false; load(); me.name = n; keep(); if (cfg.onName) cfg.onName(n); if (me.m) api({ act: "rename", id: me.id, name: n }).then(function (r) { if (!r.ok) toast(r.error); }); return true; }
		function ask() { load(); if (!me.name) { me.name = made(); keep(); } return me.name; }
		function field(box, done) {
			var r = el("div", "gk-row"), i = el("input", "tu-input"); ask(); i.value = me.name; i.maxLength = 16; i.setAttribute("aria-label", "Your player name"); i.autocomplete = "off"; i.spellcheck = false; i.style.fontSize = "16px";
			function put() { if (i.value.trim() === me.name) return true; if (!setName(i.value)) { toast("Please choose another name: letters and numbers, no rude words."); i.focus(); return false; } i.value = me.name; if (done) done(me.name); return true; }
			i.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { if (put()) { toast("Your name is " + me.name + "."); i.blur(); } } }); i.addEventListener("change", put);
			r.appendChild(i); r.appendChild(btn("🎲 Another", function () { var n; do { n = A1[Math.floor(Math.random() * A1.length)] + " " + A2[Math.floor(Math.random() * A2.length)]; } while (n.length > 16); setName(n); i.value = me.name; if (done) done(me.name); })); box.appendChild(r); return { input: i, put: put };
		}
		function nameBox(box, done) { box.classList.add("gk"); box.innerHTML = ""; field(box, done); box.appendChild(el("p", "gk-s", "Use a nickname, not your real name: everyone can see it.")); }
		function postBox(box, rec, done) {
			box.classList.add("gk"); box.innerHTML = ""; box.appendChild(el("p", "gk-p", "<b>Your name on the leaderboard</b>")); var f = field(box), msg = el("p", "gk-p"), b = btn("Put it on the leaderboard", go, 1); msg.setAttribute("role", "status"); box.appendChild(b); box.appendChild(msg);
			box.appendChild(el("p", "gk-s", "Use a nickname, not your real name. No account needed."));
			function go() { if (!f.put()) return; b.disabled = true; msg.textContent = "mes.fm is playing your game again to check it…"; api({ act: "name", g: cfg.game, id: load().id, name: me.name, rec: rec }).then(function (r) { if (!r.ok) { b.disabled = false; msg.textContent = r.error || "That did not work. Try again."; return; } me.m = r.m; keep(); b.hidden = true; msg.innerHTML = (r.rank ? "You are <b>#" + r.rank + "</b> of " + r.count + "." : "Saved, but not among the best 200 yet.") + (r.best === false ? " Your earlier result is better, so that one stays." : ""); if (done) done(r); }); }
		}
		function board(box, key, cols, empty) {
			box.classList.add("gk"); box.innerHTML = '<p class="gk-p">Loading…</p>'; box.__k = key; load(); var q = { g: cfg.game, board: key, names: 1, n: 50 }; if (me.m) q.me = me.m;
			return api(null, q).then(function (r) {
				if (box.__k !== key) return; if (!r.ok) { box.innerHTML = '<p class="gk-p">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; } if (!r.top.length) { box.innerHTML = '<p class="gk-p">' + (empty || "Nobody yet. Be the first!") + "</p>"; return; }
				box.innerHTML = '<div style="overflow-x:auto"><table class="gk-tbl"><thead><tr><th>#</th><th>Player</th>' + cols.map(function (c) { return "<th>" + c[0] + "</th>"; }).join("") + "</tr></thead><tbody>" + r.top.map(function (x, i) { return "<tr" + (x.m === me.m ? ' class="me"' : "") + "><td>" + (["🥇", "🥈", "🥉"][i] || i + 1) + "</td><td>" + esc(x.name) + (x.m === me.m ? " (you)" : "") + "</td>" + cols.map(function (c) { return "<td>" + c[1](x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>" + (r.me && r.me.rank > r.top.length ? '<p class="gk-s">You are #' + r.me.rank + " of " + r.count + ".</p>" : "");
				if (me.m && r.me) { var p = el("p", "gk-s"), b = btn("Take my results off the leaderboards", function () { if (!b.sure) { b.sure = 1; b.textContent = "Really take them off? Press again"; return; } api({ act: "forget", id: me.id }).then(function (z) { toast(z.ok ? "Your results are gone from the leaderboards." : z.error); if (z.ok) { me.m = ""; keep(); board(box, key, cols, empty); } }); }); p.appendChild(b); box.appendChild(p); }
			});
		}
		return { name: function () { return load().name; }, ask: ask, setName: setName, nameBox: nameBox, postBox: postBox, board: board, mock: MOCK };
	}
	root.MESArcadeNames = { make: make, clean: clean, esc: esc };
})(window);
