/* Grade Calculator: class boards (UI). Rules in board-lib.js (MESGradeBoard), server mes.fm/api/grade-board.js.
   Runs before app.js (js_parts); it only touches its own #gb-* elements and reads the saved courses from localStorage
   ("mes-gradecalculator:v1") when someone posts, so the calculator itself needs no changes.
   This browser keeps: mes-gradeboard:v1 = {vid, nm, hive, boards:[{id, n, key?, e?}]}. 127.0.0.1 / ?mock=1 = in-browser stand-in server. */
(function () {
	"use strict";
	var GB = window.MESGradeBoard, GC = window.GC;
	var box = document.getElementById("gb");
	if (!GB || !box) return;
	var $ = function (id) { return document.getElementById(id); };
	var LS = "mes-gradeboard:v1", CALC = "mes-gradecalculator:v1", T0 = Date.now();
	var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1\b/.test(location.search);
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function load() { try { var s = JSON.parse(localStorage.getItem(LS) || "null"); if (s && s.vid) return s; } catch (e) {} return { vid: hex(16), nm: "", hive: "", boards: [] }; }
	function hex(n) { var a = new Uint8Array(n); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (x, i) { a[i] = Math.random() * 256; }); return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
	var st = load();
	function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
	save();
	function mineOf(id) { for (var i = 0; i < st.boards.length; i++) if (st.boards[i].id === id) return st.boards[i]; return null; }
	function remember(id, patch) { var m = mineOf(id); if (!m) { m = { id: id }; st.boards.unshift(m); st.boards = st.boards.slice(0, 20); } Object.assign(m, patch); save(); return m; }
	function pct(n) { return n == null ? "–" : (Math.round(n * 10) / 10) + "%"; }
	function toast(msg) {
		var t = document.querySelector(".tu-toast"); if (!t) { t = document.createElement("div"); t.className = "tu-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200);
	}
	function link(id) { return location.origin + "/gradecalculator?board=" + id; }

	/* ---------- server (or the in-browser stand-in) ---------- */
	function api(method, body, q) {
		if (MOCK) return Promise.resolve(mock(method, body, q));
		var opt = method === "GET" ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
		return fetch("/api/grade-board" + (q ? "?" + q : ""), opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ("HTTP " + r.status)); e.status = r.status; e.resign = j.resign; throw e; } return j; });
		});
	}
	function mock(method, b, q) {
		var M = {}; try { M = JSON.parse(localStorage.getItem("mes-gradeboard:mock") || "{}"); } catch (e) {}
		function put() { localStorage.setItem("mes-gradeboard:mock", JSON.stringify(M)); }
		function fail(msg, status) { var e = new Error(msg); e.status = status || 400; throw e; }
		function view(id) {
			var bd = M[id], list = Object.keys(bd.e).map(function (k) { return GB.publicEntry(k, bd.e[k], bd.names, false); });
			list.sort(function (x, y) { return (y.g == null ? -1 : y.g) - (x.g == null ? -1 : x.g) || y.u - x.u; });
			return { board: { id: id, n: bd.n, d: bd.d, names: bd.names, c: bd.c, x: !!bd.x }, entries: list, stats: GB.stats(list), now: Date.now() };
		}
		if (method === "GET") { var gid = new URLSearchParams(q).get("id"); if (!M[gid]) fail("board not found", 404); return view(gid); }
		if (b.act === "new") { var c = GB.cleanBoard(b); if (c.error) fail(c.error); var id = ""; for (var i = 0; i < 6; i++) id += GB.ID_ABC[Math.floor(Math.random() * GB.ID_ABC.length)]; M[id] = Object.assign(c.board, { c: Date.now(), k: "k" + id, x: 0, e: {} }); put(); return { id: id, key: "k" + id }; }
		var bd = M[b.id]; if (!bd) fail("board not found", 404);
		var eid = (b.vid || "").slice(0, 16);
		if (b.act === "post") {
			if (bd.x) fail("The board's maker has closed it.", 409);
			var ce = GB.cleanEntry(b); if (ce.error) fail(ce.error);
			if (b.hive) ce.entry.h = b.hive.acct;
			bd.e[eid] = GB.mergeEntry(bd.e[eid] || null, ce.entry, Date.now()); put();
			return { ok: true, e: eid, line: GB.publicEntry(eid, bd.e[eid], "show", true) };
		}
		if (b.act === "leave") { delete bd.e[eid]; put(); return { ok: true }; }
		if (b.act === "report") return { ok: true, hidden: false };
		if (b.act === "manage") {
			if (b.key !== bd.k) fail("This browser does not have the board's maker key.", 403);
			if (b.do === "del") { delete M[b.id]; put(); return { ok: true, deleted: true }; }
			if (b.do === "kick") delete bd.e[b.e];
			if (b.do === "close" || b.do === "open") bd.x = b.do === "close" ? 1 : 0;
			if (b.do === "edit") { var cb = GB.cleanBoard({ n: b.n == null ? bd.n : b.n, d: b.d == null ? bd.d : b.d, names: b.names || bd.names }); if (cb.error) fail(cb.error); Object.assign(bd, cb.board); }
			put(); return Object.assign({ ok: true }, view(b.id));
		}
		fail("unknown action");
	}

	/* ---------- what the calculator has for the open course ---------- */
	function myCourse() {
		try {
			var w = JSON.parse(localStorage.getItem(CALC) || "null"); if (!w || !w.courses) return null;
			var c = w.courses.filter(function (x) { return x.id === w.cur; })[0] || w.courses[0]; if (!c) return null;
			var R = GC.compute(c);
			return { name: c.name, g: R.current, t: R.target, fw: R.remaining != null && R.remaining > 0 ? R.remaining : null, nd: R.needed, status: R.status };
		} catch (e) { return null; }
	}

	/* ---------- drawing ---------- */
	var cur = null;   // {id, view}
	function spark(hs) {
		if (!hs || hs.length < 2) return "";
		var w = 70, h = 18, lo = Math.min.apply(null, hs.map(function (p) { return p[1]; })), hi = Math.max.apply(null, hs.map(function (p) { return p[1]; }));
		if (hi - lo < 4) { lo -= 2; hi += 2; }
		var pts = hs.map(function (p, i) { return (i / (hs.length - 1) * (w - 4) + 2).toFixed(1) + "," + (h - 2 - (p[1] - lo) / (hi - lo) * (h - 4)).toFixed(1); }).join(" ");
		var up = hs[hs.length - 1][1] - hs[0][1];
		return '<svg class="gb-spark" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Course grade over time: ' + hs.map(function (p) { return p[1]; }).join(", ") + '"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
			+ '<span class="gb-trend ' + (up > 0 ? "gb-up" : up < 0 ? "gb-down" : "") + '">' + (up > 0 ? "+" : "") + (Math.round(up * 10) / 10) + "</span>";
	}
	function ago(ms) { var s = Math.max(0, (Date.now() - ms) / 1000); return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " days ago"; }
	function renderHome() {
		$("gb-open").hidden = true; $("gb-home").hidden = false;
		var list = $("gb-mine");
		list.innerHTML = st.boards.length ? '<span class="tu-label" style="display:block;margin:0.8em 0 0.3em;">My boards</span>' + st.boards.map(function (b) {
			return '<button type="button" class="tu-chip" data-gb-go="' + esc(b.id) + '">' + esc(b.n || b.id) + (b.key ? " ★" : "") + "</button>";
		}).join(" ") : "";
		var c = myCourse(); if (c && !$("gb-newname").value && c.name && c.name !== "My course") $("gb-newname").value = c.name;
	}
	function renderBoard() {
		var v = cur.view, b = v.board, m = mineOf(b.id) || {}, S = v.stats;
		$("gb-home").hidden = true; $("gb-open").hidden = false;
		$("gb-title").textContent = b.n;
		$("gb-note").textContent = b.d || ""; $("gb-note").hidden = !b.d;
		$("gb-code").textContent = b.id;
		$("gb-closed").hidden = !b.x;
		var tiles = [["People", S.n, S.graded < S.n ? S.graded + " with a course grade" : ""], ["Class average", pct(S.avg), S.median != null ? "median " + pct(S.median) : ""],
			["Range", S.lo == null ? "–" : pct(S.lo) + " – " + pct(S.hi), ""], ["Can still reach their target", S.withNeeded ? S.reachable + " of " + S.withNeeded : "–", S.avgNeeded != null ? "average needed on the final " + pct(S.avgNeeded) : ""]];
		var mine = v.entries.filter(function (e) { return e.e === m.e; })[0], place = mine && GB.place(v.entries, mine.g);
		if (place) tiles.push(["Your place", GB.ordinal(place.rank) + " of " + place.of, "at or above " + place.pctile + "% of the class"]);
		$("gb-stats").innerHTML = tiles.map(function (x, i) { return '<div class="tu-stat' + (i === 1 ? " tu-stat--hero" : "") + '"><div class="tu-stat__label">' + x[0] + '</div><div class="tu-stat__value">' + esc(x[1]) + '</div>' + (x[2] ? '<div class="tu-stat__sub">' + esc(x[2]) + "</div>" : "") + "</div>"; }).join("");
		var sp = S.spread, tot = S.graded || 1;
		$("gb-spread").innerHTML = S.graded ? ["A", "B", "C", "D", "F"].map(function (k) {
			return '<div class="gb-bar"><span class="gb-bk">' + k + '</span><span class="gb-bt"><span class="gb-bf gb-' + k + '" style="width:' + (sp[k] / tot * 100).toFixed(1) + '%"></span></span><span class="gb-bn">' + sp[k] + "</span></div>";
		}).join("") + '<p class="tu-note" style="margin:0.3em 0 0;">Letters by course grade now: 90+ A, 80+ B, 70+ C, 60+ D (the common US scale; yours may differ).</p>' : '<p class="tu-note">Nobody has posted a course grade yet. Be the first: fill in your course above and press Post.</p>';
		var key = !!m.key;
		$("gb-rows").innerHTML = '<thead><tr><th>Name</th><th>Course grade</th><th>Target</th><th>Needed on the final</th><th>Over time</th><th>Updated</th>' + (key ? "<th></th>" : "") + "</tr></thead><tbody>"
			+ v.entries.map(function (e) {
				var isMe = e.e === m.e;
				var nm = e.h ? '<a href="https://peakd.com/@' + esc(e.h) + '" target="_blank" rel="noopener">@' + esc(e.h) + '</a> <span class="gb-ok" title="Signed with Hive Keychain">✓</span>' : esc(e.nm || (isMe ? st.nm : "") || (b.names === "hide" ? "(names hidden)" : "Anonymous"));
				var nd = e.nd == null ? "–" : e.nd <= 0 ? "Secured" : e.nd > 100 ? "Out of reach (" + pct(e.nd) + ")" : pct(e.nd);
				return '<tr class="' + (isMe ? "gb-me" : "") + '"><td>' + nm + (isMe ? ' <span class="gb-you">you</span>' : "") + "</td><td><b>" + pct(e.g) + "</b> " + (e.g != null ? '<span class="gb-l">' + GC.letter(e.g) + "</span>" : "") + "</td><td>" + pct(e.t) + "</td><td>" + nd + "</td><td>" + spark(e.hs) + "</td><td>" + ago(e.u) + "</td>"
					+ (key ? '<td><button type="button" class="gb-x" data-gb-kick="' + esc(e.e) + '" title="Remove this line">×</button></td>' : "") + "</tr>";
			}).join("") + "</tbody>";
		$("gb-maker").hidden = !key;
		if (key) { $("gb-m-close").textContent = b.x ? "Open the board again" : "Close the board (no new posts)"; $("gb-m-names").textContent = b.names === "hide" ? "Show names" : "Hide names"; }
		$("gb-leave").hidden = !mine;
		$("gb-names-note").textContent = b.names === "hide" ? "On this board names are hidden from everyone (the board's maker too); only the numbers are shared." : "On this board everyone can see the names next to the numbers.";
		renderPost();
	}
	function renderPost() {
		var c = myCourse(), p = $("gb-preview");
		if (!c || (c.g == null && c.t == null)) { p.innerHTML = "Fill in your course in the calculator above first; your current course grade, target and the grade you need on the final are what gets posted."; $("gb-post").disabled = true; return; }
		$("gb-post").disabled = false;
		p.innerHTML = "From <b>" + esc(c.name) + "</b>: course grade now <b>" + pct(c.g) + "</b>, target <b>" + pct(c.t) + "</b>" + (c.nd != null ? ", needed on the final <b>" + pct(c.nd) + "</b>" : "") + ".";
	}
	function open(id, quiet) {
		$("gb-msg").textContent = quiet ? "" : "Loading the board…";
		return api("GET", null, "id=" + encodeURIComponent(id)).then(function (v) {
			cur = { id: id, view: v }; remember(id, { n: v.board.n }); $("gb-msg").textContent = ""; renderBoard();
		}).catch(function (e) {
			$("gb-msg").textContent = e.status === 404 ? "No board with the code " + id + " (it may have been deleted, or expired after 400 days without changes)." : e.status === 410 ? "This board was hidden after reports." : "Could not load the board: " + e.message;
			if (e.status === 404) { st.boards = st.boards.filter(function (b) { return b.id !== id; }); save(); renderHome(); }
		});
	}

	/* ---------- Hive (optional): sign GB.hiveMessage with Keychain's posting key ---------- */
	function hiveLib() {
		if (window.MESHive) return Promise.resolve(window.MESHive);
		return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/main_js/hive.js?v=2"; s.onload = function () { res(window.MESHive); }; s.onerror = function () { rej(new Error("Could not load the Hive script.")); }; document.head.appendChild(s); });
	}
	function hiveSig(id, acct) {
		var k = "mes-gradeboard:sig:" + id + ":" + acct, c = null;
		try { c = localStorage.getItem(k); } catch (e) {}
		if (c) return Promise.resolve(c);
		if (MOCK) return Promise.resolve("0".repeat(130));
		return hiveLib().then(function (H) { return H.keychain(1500); }).then(function (kc) {
			if (!kc) throw new Error("Hive Keychain (the browser extension or the phone app) is needed to show your Hive account.");
			return new Promise(function (res, rej) {
				kc.requestSignBuffer(acct, GB.hiveMessage(id, acct), "Posting", function (r) {
					if (!r || !r.success || !r.result) return rej(new Error((r && r.message) || "Cancelled in Keychain."));
					try { localStorage.setItem(k, String(r.result)); } catch (e) {}
					res(String(r.result));
				}, null, "Show my Hive account on this class board");
			});
		});
	}

	/* ---------- actions ---------- */
	function err(e) { $("gb-msg").textContent = e.message || String(e); }
	box.addEventListener("click", function (ev) {
		var go = ev.target.closest("[data-gb-go]"); if (go) { open(go.dataset.gbGo); return; }
		var kick = ev.target.closest("[data-gb-kick]");
		if (kick && cur) { if (!confirm("Remove this line from the board?")) return; manage("kick", { e: kick.dataset.gbKick }); }
	});
	function manage(what, extra) {
		var m = mineOf(cur.id); if (!m || !m.key) return;
		return api("POST", Object.assign({ act: "manage", id: cur.id, key: m.key, do: what }, extra || {})).then(function (v) {
			if (what === "del") { st.boards = st.boards.filter(function (b) { return b.id !== cur.id; }); save(); cur = null; renderHome(); toast("Board deleted"); return; }
			cur.view = v; renderBoard();
		}).catch(err);
	}
	$("gb-make").onclick = function () {
		api("POST", { act: "new", n: $("gb-newname").value, names: $("gb-newhide").checked ? "hide" : "show", d: $("gb-newnote").value }).then(function (r) {
			remember(r.id, { key: r.key, n: $("gb-newname").value.trim() }); return open(r.id);
		}).then(function () { toast("Board made: copy the link and send it to your class"); }).catch(err);
	};
	function joinCode() {
		var v = $("gb-code-in").value.trim(), m = v.match(/board=([a-z0-9]{6})/i) || v.match(/^([a-z0-9]{6})$/i);
		if (!m) { $("gb-msg").textContent = "Type the 6-letter board code or paste the board's link."; return; }
		open(m[1].toLowerCase());
	}
	$("gb-join").onclick = joinCode;
	$("gb-code-in").addEventListener("keydown", function (e) { if (e.key === "Enter") joinCode(); });
	$("gb-back").onclick = function () { cur = null; renderHome(); };
	$("gb-refresh").onclick = function () { if (cur) open(cur.id, true).then(function () { toast("Up to date"); }); };
	$("gb-copy").onclick = function () {
		var t = link(cur.id);
		(navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Board link copied"); }, function () { prompt("Copy the board's link:", t); });
	};
	$("gb-name").value = st.nm || "";
	$("gb-usehive").checked = !!st.hive; $("gb-hiveacct").value = st.hive || ""; $("gb-hiverow").hidden = !st.hive;
	$("gb-usehive").onchange = function () { $("gb-hiverow").hidden = !this.checked; if (!this.checked) { st.hive = ""; save(); } };
	$("gb-post").onclick = function () {
		var c = myCourse(); if (!c || !cur) return;
		st.nm = $("gb-name").value.trim(); save();
		var body = { act: "post", id: cur.id, vid: st.vid, nm: st.nm, g: c.g == null ? null : Math.round(c.g * 100) / 100, t: c.t, fw: c.fw, nd: c.nd == null ? null : Math.max(-9999, Math.min(9999, Math.round(c.nd * 100) / 100)), ms: Date.now() - T0, hp: $("gb-hp").value };
		var acct = $("gb-usehive").checked ? $("gb-hiveacct").value.trim().toLowerCase().replace(/^@/, "") : "";
		var go = function () { return api("POST", body); };
		var p;
		if (acct) {
			if (!GB.validHive(acct)) { $("gb-msg").textContent = "That is not a valid Hive username."; return; }
			st.hive = acct; save();
			$("gb-msg").textContent = "Confirm in Hive Keychain (a signature, nothing is posted to Hive)…";
			p = hiveSig(cur.id, acct).then(function (sig) { body.hive = { acct: acct, sig: sig }; return go(); }).catch(function (e) {
				if (e.resign) try { localStorage.removeItem("mes-gradeboard:sig:" + cur.id + ":" + acct); } catch (x) {}
				throw e;
			});
		} else p = go();
		p.then(function (r) { remember(cur.id, { e: r.e }); $("gb-msg").textContent = ""; toast("Posted to the board"); return open(cur.id, true); }).catch(err);
	};
	$("gb-leave").onclick = function () {
		if (!confirm("Remove your line from this board?")) return;
		api("POST", { act: "leave", id: cur.id, vid: st.vid }).then(function () { remember(cur.id, { e: "" }); return open(cur.id, true); }).catch(err);
	};
	$("gb-forget").onclick = function () { st.boards = st.boards.filter(function (b) { return b.id !== cur.id; }); save(); cur = null; renderHome(); };
	$("gb-report").onclick = function () {
		var r = prompt("Why are you reporting this board? Type one: spam, hate, sexual, personal (someone's private details), other", "other");
		if (!r) return; r = r.trim().toLowerCase(); if (GB.REASONS.indexOf(r) < 0) r = "other";
		api("POST", { act: "report", id: cur.id, vid: st.vid, r: r }).then(function () { toast("Thank you: reported"); }).catch(err);
	};
	$("gb-m-close").onclick = function () { manage(cur.view.board.x ? "open" : "close"); };
	$("gb-m-names").onclick = function () { manage("edit", { names: cur.view.board.names === "hide" ? "show" : "hide" }); };
	$("gb-m-rename").onclick = function () { var n = prompt("Board name:", cur.view.board.n); if (n != null) manage("edit", { n: n }); };
	$("gb-m-del").onclick = function () { if (confirm("Delete this board and every line on it for everyone? This cannot be undone.")) manage("del"); };
	// the calculator saves on every change: keep the preview in step
	window.addEventListener("input", function () { if (cur) setTimeout(renderPost, 0); });
	window.addEventListener("storage", function (e) { if (e.key === CALC && cur) renderPost(); });

	var q = new URLSearchParams(location.search), bid = (q.get("board") || "").toLowerCase();
	renderHome();
	if (GB.ID_RE.test(bid)) {
		q.delete("board"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
		document.addEventListener("DOMContentLoaded", function () { box.scrollIntoView({ block: "start" }); });
		open(bid);
	}
})();
