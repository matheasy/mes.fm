/* MESGameKit: what the newer arcade games share (mes.fm/clicker, /rock-rumble, /jet-ski-racing). Load after hive.js, hive-store.js and
   cloud-files.js (pre_js in build_tool_apps.py).

   K = MESGameKit.make({game: "clicker" (key of api/arcade.js), name, lib, toast(text), desc(rec) -> line Keychain shows})
     K.login(box, done)          who is signed in on Hive, or the login form
     K.saveBox(box, rec)         "sign and save this game" (custom_json lib.ID), then api/arcade.js replays it
     K.board(box, key, cols)     draws a leaderboard; cols = [[heading, fn(row) -> html], ...] after place and player
     K.me()                      Hive name or ""
   MESGameKit.backup(box, {app, name, file, ext, text(), restore(text) -> false | message, onRev}) -> {changed()}
     file, cloud (MESCloud) and Hive (locked with the player's own key) copies of the save game.

   On localhost or with ?mock=1 nothing is signed or sent: the board lives in localStorage "mes-gamekit:mock". */
(function (root) {
	"use strict";
	if (root.MESGameKit) return;
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), API = "/api/arcade", MA = "mes-gamekit:acct";
	var CSS = ".gk-who{margin:.3em 0;display:flex;align-items:center;gap:.5em;flex-wrap:wrap}.gk-who img,.gk-tbl img{width:24px;height:24px;border-radius:50%;vertical-align:middle;margin-right:.35em}" +
		".gk-row{display:flex;gap:.45em;flex-wrap:wrap;margin:.5em 0}.gk-row input{flex:1 1 11em;min-width:0}.gk-row .tu-btn,.gk .tu-btn{min-height:44px}" +
		".gk-tbl{width:100%;border-collapse:collapse}.gk-tbl th,.gk-tbl td{text-align:left;padding:.5em .55em;border-bottom:1px solid rgba(128,128,128,.3);font-variant-numeric:tabular-nums;color:inherit}" +
		".gk-tbl th{font-size:.85em;opacity:.8}.gk-tbl tr.me td{background:rgba(255,200,60,.18)}.gk-box{border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:.7em .9em;margin:.7em 0}" +
		".gk-box h4{margin:0 0 .3em;font-size:1em;color:inherit}.gk p,.gk-p{margin:.35em 0;line-height:1.5;color:inherit}.gk-s{font-size:.92em;opacity:.85}";
	function css() { if (document.getElementById("gk-css")) return; var s = document.createElement("style"); s.id = "gk-css"; s.textContent = CSS; document.head.appendChild(s); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function num(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function btn(t, fn, main) { var b = el("button", "tu-btn" + (main ? " tu-btn--primary" : "")); b.type = "button"; b.textContent = t; b.onclick = fn; return b; }
	function face(n) { return (MOCK ? "" : '<img alt="" loading="lazy" src="https://images.hive.blog/u/' + encodeURIComponent(n) + '/avatar/small">') + "@" + esc(n); }
	function hive() { return root.MESHive || null; }
	function me() { var H = hive(), u = H && H.user && H.user(), m = ""; if (u) return u.name; if (MOCK) try { m = sessionStorage.getItem(MA) || ""; } catch (e) { /* no storage */ } return m; }

	function make(cfg) {
		css();
		var L = cfg.lib, toast = cfg.toast || function () {};
		function login(box, done) {
			var H = hive(), u = me(); box.classList.add("gk"); box.innerHTML = "";
			if (u) {
				var w = el("p", "gk-who", "Signed in as <b>" + face(u) + "</b>"); w.appendChild(btn("Log out", function () { try { sessionStorage.removeItem(MA); } catch (e) { /* no storage */ } if (H && H.user && H.user()) H.logout(); login(box, done); }));
				return box.appendChild(w);
			}
			var r = el("div", "gk-row"), i = el("input", "tu-input"), b = btn("Log in with Hive", go, 1);
			i.placeholder = "Your Hive username"; i.setAttribute("aria-label", "Hive username"); i.autocomplete = "username"; i.autocapitalize = "none"; i.spellcheck = false;
			r.appendChild(i); r.appendChild(b); box.appendChild(r);
			box.appendChild(el("p", "gk-s", MOCK ? "Test copy: any username works here and nothing is signed." : "Hive Keychain (the extension or the phone app) proves the account is yours by signing with your posting key. Your keys never leave Keychain."));
			i.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") go(); });
			function go() {
				var n = i.value.trim().replace(/^@/, "").toLowerCase();
				if (!/^[a-z][a-z0-9.-]{2,15}$/.test(n)) return toast("That is not a Hive username.");
				if (MOCK) { sessionStorage.setItem(MA, n); login(box, done); if (done) done(); return; }
				if (!H) return toast("The Hive helpers did not load: reload the page.");
				b.disabled = true; b.textContent = "Check Keychain…";
				H.login(n).then(function () { login(box, done); if (done) done(); }, function (e) {
					b.disabled = false; b.textContent = "Log in with Hive";
					if (e && /keychain|signer/i.test((e.message || "") + (e.code || "")) && H.helpHtml) box.appendChild(el("div", "", H.helpHtml())); else toast((e && e.message) || "Could not log in.");
				});
			}
		}
		function saveBox(box, rec) {
			box.classList.add("gk"); box.innerHTML = "";
			var v = L.verify(rec), u = me(), H = hive();
			if (!v.ok) { box.appendChild(el("p", "gk-p", "This game cannot be saved: " + esc(v.err))); return; }
			box.appendChild(el("p", "gk-s", "Saves one public, permanent message (custom_json id " + esc(L.ID) + ") from your Hive account, with everything needed to replay this game. It uses only your posting key, through Keychain, and costs no HIVE."));
			var inn = el("div"); box.appendChild(inn);
			if (!u) return login(inn, function () { saveBox(box, rec); });
			inn.appendChild(el("p", "gk-who", "<b>" + face(u) + "</b>"));
			var msg = el("p", "gk-p"), b = btn("Sign and save this game", go, 1); msg.setAttribute("role", "status"); inn.appendChild(b); inn.appendChild(msg);
			function go() {
				b.disabled = true; msg.textContent = "Waiting for Keychain…";
				var p = MOCK && !(H && H.user && H.user()) ? Promise.resolve("mock" + Date.now().toString(16)) : (H ? H.keychain() : Promise.resolve(null)).then(function (kc) {
					if (!kc) throw new Error("Hive Keychain is not available here.");
					return new Promise(function (ok, no) { kc.requestCustomJson(u, L.ID, "Posting", JSON.stringify(rec), cfg.desc ? cfg.desc(rec) : "Save a " + cfg.name + " game", function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); });
				});
				p.then(function (trx) { msg.innerHTML = "Saved on Hive" + (/^mock/.test(trx) || !trx ? "" : ' (<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">transaction</a>)') + ". Checking it for the leaderboard…"; submit(u, trx, rec, msg, 0); }, function (e) { b.disabled = false; msg.textContent = (e && e.message) || "Not saved."; });
			}
		}
		function submit(u, trx, rec, msg, n) {
			api("POST", { act: "submit", g: cfg.game, acct: u, trx: trx }, null, rec).then(function (r) {
				if (r.ok) msg.innerHTML = "On the leaderboard: <b>#" + r.rank + "</b> of " + r.count + "." + (r.best === false ? " Your earlier result there was better, so it stays." : "");
				else if (r.code === 404 && n < 8) { msg.textContent = "Waiting for the next Hive block… (" + (n + 1) + ")"; setTimeout(function () { submit(u, trx, rec, msg, n + 1); }, 3500); }
				else msg.textContent = "Saved on Hive, but not added to the leaderboard: " + String(r.error || "unknown problem").replace(/\.$/, "") + ".";
			});
		}
		function board(box, key, cols, empty) {
			box.classList.add("gk"); box.innerHTML = '<p class="gk-p">Loading…</p>'; box.__k = key;
			return api("GET", null, { g: cfg.game, board: key, n: 50 }).then(function (r) {
				if (box.__k !== key) return;
				if (!r.ok) { box.innerHTML = '<p class="gk-p">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; }
				if (!r.top.length) { box.innerHTML = '<p class="gk-p">' + (empty || "Nobody yet. Finish a game, save it to Hive, and be the first.") + "</p>"; return; }
				var u = me();
				box.innerHTML = '<div style="overflow-x:auto"><table class="gk-tbl"><thead><tr><th>#</th><th>Player</th>' + cols.map(function (c) { return "<th>" + c[0] + "</th>"; }).join("") + "<th>Proof</th></tr></thead><tbody>" + r.top.map(function (x, i) {
					return "<tr" + (x.acct === u ? ' class="me"' : "") + "><td>" + (i + 1) + "</td><td>" + face(x.acct) + "</td>" + cols.map(function (c) { return "<td>" + c[1](x) + "</td>"; }).join("") + "<td>" + (x.trx && !/^mock/.test(x.trx) ? '<a href="https://hivehub.dev/tx/' + esc(x.trx) + '" target="_blank" rel="noopener">on Hive</a>' : "–") + "</td></tr>";
				}).join("") + "</tbody></table></div>" + (r.count > r.top.length ? '<p class="gk-s">' + num(r.count) + " players in all.</p>" : "");
			});
		}
		function api(method, body, query, rec) {
			if (MOCK) return Promise.resolve(mock(method, body, query || {}, rec));
			return fetch(API + (query ? "?" + new URLSearchParams(query).toString() : ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
				return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; if (!r.ok && !j.error) j.error = "HTTP " + r.status; j.ok = r.ok; return j; });
			}, function () { return { ok: false, code: 0, error: "Could not reach mes.fm. The game itself works without a connection." }; });
		}
		function mock(method, b, q, rec) {
			var K = "mes-gamekit:mock", db = {}, g = (b && b.g) || q.g; try { db = JSON.parse(localStorage.getItem(K) || "{}"); } catch (e) { /* empty */ }
			if (method === "GET") { var l = db[g + "|" + q.board] || []; return { ok: true, top: l.slice(0, 50), count: l.length }; }
			var v = L.verify(rec); if (!v.ok) return { ok: false, code: 422, error: v.err };
			var k = g + "|" + v.board, A = db[k] || [], old = A.filter(function (x) { return x.acct === b.acct; })[0], best = !old || (L.LOW ? v.sc < old.sc : v.sc > old.sc);
			if (best) { A = A.filter(function (x) { return x.acct !== b.acct; }); A.push({ acct: b.acct, sc: v.sc, n: v.n, trx: b.trx, ts: Date.now() }); A.sort(function (x, y) { return L.LOW ? x.sc - y.sc : y.sc - x.sc; }); }
			db[k] = A; localStorage.setItem(K, JSON.stringify(db));
			return { ok: true, board: v.board, rank: 1 + A.map(function (x) { return x.acct; }).indexOf(b.acct), count: A.length, best: best };
		}
		return { login: login, saveBox: saveBox, board: board, me: me, mock: MOCK };
	}

	/* ---------- copies of the save game: file, cloud, Hive ---------- */
	function backup(box, o) {
		css(); box.classList.add("gk"); box.innerHTML = "";
		var rev = 0, saved = 0, tried = 0, doc = { __gk: 1 }, cloud = null, say = o.toast || function () {};
		var ext = o.ext, fname = o.file + "." + ext, mime = "application/json";
		function take(text) { var r = o.restore(text); if (r === false) { say("That is not a " + o.name + " save."); return false; } say(r || "Your game is back."); return true; }
		/* a file */
		var f = el("div", "gk-box", "<h4>In a file</h4>"), r = el("div", "gk-row"), inp = el("input"); inp.type = "file"; inp.accept = "." + ext + ",.json," + mime; inp.hidden = true;
		inp.onchange = function () { if (inp.files[0]) inp.files[0].text().then(take); inp.value = ""; };
		r.appendChild(btn("⬇\ufe0e Save a file", function () { var a = el("a"); a.href = URL.createObjectURL(new Blob([o.text()], { type: mime })); a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }, 1));
		r.appendChild(btn("Open a file", function () { inp.click(); })); f.appendChild(inp); f.appendChild(r); box.appendChild(f);
		/* text, for moving to another device by message */
		if (o.code) {
			var t = el("div", "gk-box", "<h4>As text</h4>"), ta = el("textarea", "tu-input"); ta.rows = 3; ta.spellcheck = false; ta.setAttribute("aria-label", "Save game as text"); ta.placeholder = "Paste a save here, then press Use this text"; ta.style.cssText = "font-size:16px;width:100%"; ta.addEventListener("keydown", function (e) { e.stopPropagation(); });
			var tr = el("div", "gk-row"); tr.appendChild(btn("Copy my save", function () { ta.value = o.text(); var ok = function () { say("Copied."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(ok, function () { ta.select(); }); else ta.select(); })); tr.appendChild(btn("Use this text", function () { if (ta.value.trim()) take(ta.value.trim()); }));
			t.appendChild(ta); t.appendChild(tr); box.appendChild(t);
		}
		/* the player's own cloud */
		var c = el("div", "gk-box", "<h4>In your cloud</h4><p class=\"gk-s\">Dropbox, OneDrive, Google Drive, or a file inside a synced folder. Once it is linked it stays up to date by itself. mes.fm never sees it.</p>"), m = el("div", "gk-row"); c.appendChild(m); box.appendChild(c);
		if (root.MESCloud) {
			var E = "." + ext, acc = {}; acc[mime] = [E];
			try {
				cloud = root.MESCloud.attach({ app: o.app, folder: "MES Apps/" + o.folder, what: "save game", title: o.name, defExt: ext, btnClass: "tu-btn", mount: m, toast: say, exts: [E], accept: [{ description: o.name + " save", accept: acc }],
					doc: function () { return doc; }, name: function () { return fname; }, writeName: function (n) { return new RegExp("\\" + E + "$", "i").test(n || "") ? n : String(n || o.file).replace(/\.[A-Za-z0-9]{1,14}$/, "") + E; },
					bytes: function () { tried = rev; return new TextEncoder().encode(o.text()); },
					open: function (u8) { if (!take(new TextDecoder().decode(u8))) throw new Error("That is not a " + o.name + " save."); saved = rev; return doc; },
					dirty: function () { return rev !== saved; }, markDirty: function () { rev++; }, saved: function () { saved = tried; } });
			} catch (e) { m.textContent = "The cloud part could not start. Save a file instead."; }
		} else m.textContent = "The cloud part did not load. Save a file instead.";
		/* Hive */
		var H = hive(), HS = root.MESHiveStore, h = el("div", "gk-box", "<h4>On Hive</h4><p class=\"gk-s\">For people with a Hive account and Hive Keychain. The copy is locked with your own key first, because everything on Hive is public and stays there.</p>"), hr = el("div", "gk-row"), hm = el("p", "gk-p"); hm.setAttribute("role", "status"); h.appendChild(hr); h.appendChild(hm); box.appendChild(h);
		function fail(e) { hm.textContent = (e && e.message) || String(e); }
		function paint() {
			hr.innerHTML = ""; if (!H || !HS) { hm.textContent = "The Hive part did not load."; return; }
			var u = H.user && H.user();
			if (!u) { var i = el("input", "tu-input"); i.placeholder = "Hive username"; i.setAttribute("aria-label", "Hive username"); i.autocapitalize = "none"; i.addEventListener("keydown", function (e) { e.stopPropagation(); }); hr.appendChild(i); hr.appendChild(btn("Log in with Hive", function () { hm.textContent = "Confirm in Keychain…"; H.login(i.value.trim().toLowerCase().replace(/^@/, "")).then(function () { hm.textContent = ""; paint(); }, fail); })); return; }
			hr.appendChild(el("b", "", "@" + esc(u.name)));
			hr.appendChild(btn("Save to Hive", function () { if (!HS.canEncrypt()) { hm.textContent = "The Keychain phone app cannot lock the copy, so it would be public. Use the browser extension, or save a file."; return; } HS.save(o.app, "game", o.text(), { encrypt: true, onProgress: function (t) { hm.textContent = t; } }).then(function () { hm.textContent = "Saved to Hive, locked with your key."; }, fail); }));
			hr.appendChild(btn("Open from Hive", function () { hm.textContent = "Looking…"; HS.list(u.name, {}).then(function (l) { l = (l.saves || l).filter(function (s) { return s.app === o.app; }); if (!l.length) { hm.textContent = "Nothing saved there yet."; return; } return HS.load(l[0]).then(function (t) { hm.textContent = take(typeof t === "string" ? t : t.data || t.text) ? "Opened." : "That copy could not be read."; }); }).catch(fail); }));
		}
		paint();
		return { changed: function () { rev++; if (cloud && cloud.linked && cloud.linked(doc)) cloud.changed(doc); } };
	}
	root.MESGameKit = { make: make, backup: backup, esc: esc, num: num };
})(window);
