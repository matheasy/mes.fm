/* MES IQ Test page (tool_apps_src/iq-test). Engine: lib.js (MESIQ), word questions: bank.js, server: mes.fm/api/iq.js. window.__iq = debug object. */
(function () {
	"use strict";
	var L = window.MESIQ, root = document.getElementById("iq"); if (!L || !root) return;
	function $(id) { return document.getElementById("iq-" + id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function get(k, d) { try { var v = JSON.parse(localStorage.getItem("mes-iq:" + k)); return v == null ? d : v; } catch (e) { return d; } }
	function put(k, v) { try { if (v == null) localStorage.removeItem("mes-iq:" + k); else localStorage.setItem("mes-iq:" + k, JSON.stringify(v)); } catch (e) { /* private window */ } }
	var toastT; function toast(t) { var x = $("toast"); x.textContent = t; x.classList.add("is-on", "show"); clearTimeout(toastT); toastT = setTimeout(function () { x.classList.remove("is-on", "show"); }, 2600); }
	function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function rseed() { var b = new Uint8Array(12), i = 0; crypto.getRandomValues(b); return L.newSeed(function () { return (b[i++] % 32) / 32; }); }
	function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
	function day(t) { return new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); }

	/* ---------- server, or a stand-in in this browser on localhost / ?mock=1 ---------- */
	var MOCK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	function api(method, x) {
		if (MOCK) return new Promise(function (ok, no) { setTimeout(function () { try { var r = mock(method, x); if (r.error) no(new Error(r.error)); else ok(r); } catch (e) { no(e); } }, 120); });
		var o = method === "GET" ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) };
		return fetch("/api/iq" + (method === "GET" ? "?" + new URLSearchParams(x) : ""), o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "The server did not answer. Try again."); e.status = r.status; throw e; } return j; }); }, function () { throw new Error("No connection. Try again."); });
	}
	function mock(m, x) {
		var d = get("mock", { s: {}, r: {} }), id;
		if (m === "GET") { if (x.r) return d.r[x.r] || { error: "not found" }; var l = Object.keys(d.r).map(function (k) { var e = d.r[k], r = L.decRes(e.res); return { id: k, n: e.n, m: r.mode, iq: r.iq, right: r.right, total: r.total, secs: r.secs, t: e.t }; }).filter(function (e) { return e.m === x.board; }), h = {}; l.forEach(function (e) { h[e.iq] = (h[e.iq] || 0) + 1; }); var rows = l.filter(function (e) { return e.n; }).sort(function (a, b) { return b.iq - a.iq || b.right - a.right || a.secs - b.secs; }); rows.forEach(function (e, i) { e.r = i + 1; }); return { rows: rows, total: rows.length, hist: h, count: l.length }; }
		if (x.a === "start") { id = rseed(); d.s[id] = { seed: rseed(), t: Date.now(), m: x.mode }; put("mock", d); return { id: id, seed: d.s[id].seed, mode: x.mode, secs: L.MODES[x.mode].secs }; }
		if (x.a === "finish") { var s = d.s[x.id]; if (!s) return { error: "This test was already handed in, or it was started too long ago." }; delete d.s[x.id]; var t = L.build(s.seed, s.m), r = L.score(t, L.decAns(x.ans, t.q.length)); r.secs = Math.round((Date.now() - s.t) / 1000); id = rseed(); d.r[id] = { n: "", res: L.encRes(r), t: Date.now() }; put("mock", d); return { rid: id, key: "0", res: L.encRes(r), secs: r.secs, ranked: true, why: "", share: 0.62 }; }
		if (x.a === "name") { d.r[x.rid].n = x.name; put("mock", d); var b = mock("GET", { board: L.decRes(d.r[x.rid].res).mode }), i = b.rows.filter(function (e) { return e.id === x.rid; })[0].r; return { rank: { month: i, all: i } }; }
		if (x.a === "remove") { d.r[x.rid].n = ""; put("mock", d); return { ok: true }; } return { error: "bad request" };
	}

	/* ---------- the running test: R = {mode, seed, id (server) or "", clock, t0, ans, flag, at, seen} ---------- */
	var R = get("run", null), T = null, view = "home", tick = 0, fromList = false, shown = null, hist = get("hist", []), busy = false;
	function keep() { put("run", R); }
	function secs() { return (Date.now() - R.t0) / 1000; }
	function left() { return T.secs - secs(); }
	function open() { return R.ans.reduce(function (a, v, i) { if (v == null) a.push(i); return a; }, []); }
	function begin(mode, clock, seed) {
		if (busy) return; busy = true; stage('<p class="iq-mut">Making your questions…</p>');
		var local = function (note) { go({ id: "", seed: seed || rseed(), mode: mode }, note); };
		function go(s, note) { busy = false; R = { mode: s.mode, seed: s.seed, id: s.id, clock: clock, t0: Date.now(), ans: [], flag: [], at: 0, note: note || "", ch: !!seed }; T = L.build(R.seed, R.mode); R.ans = T.q.map(function () { return null; }); R.flag = T.q.map(function () { return 0; }); keep(); show("test"); }
		if (!clock || seed) return setTimeout(local, 30);
		api("POST", { a: "start", mode: mode }).then(go, function (e) { local("The leaderboard could not be reached (" + e.message + "), so this test is not ranked."); });
	}
	function resume() { T = L.build(R.seed, R.mode); if (!Array.isArray(R.ans) || R.ans.length !== T.q.length) { R = null; keep(); return false; } return true; }
	function stopTick() { clearInterval(tick); tick = 0; }
	function clock() { if (!R || (view !== "test" && view !== "list")) return; var c = $("clock"); if (!R.clock) { c.hidden = true; return; } var l = left(); c.hidden = false; c.textContent = "⏱ " + mmss(l); c.classList.toggle("is-low", l < 120); if (l <= 0 && !busy) { toast("Time is up. Your answers were handed in."); finish(); } }

	/* ---------- drawing ---------- */
	function stage(h) { $("stage").innerHTML = h; }
	function top() { var m = $("main"); if (m.classList.contains("mes-pfill") || m.classList.contains("mes-pside")) { m.scrollTop = 0; $("stage").scrollTop = 0; } else if (m.getBoundingClientRect().top < 0 || (R && view !== "home" && m.getBoundingClientRect().top > window.innerHeight * 0.4)) m.scrollIntoView({ block: "start" }); }
	function show(v) {
		view = v; stopTick(); if (v === "test" || v === "list") { tick = setInterval(clock, 500); clock(); } else $("clock").hidden = true;
		$("listb").hidden = v !== "test"; $("board").hidden = $("mine").hidden = v === "test" || v === "list";
		({ home: home, test: question, list: list, result: result })[v](); top();
	}
	function home() {
		$("title").textContent = "Choose a test"; var last = get("mode", "full"), DS = { full: "Every kind of question. The best estimate.", quick: "A short version with a rougher score.", pics: "Pictures, numbers and logic only. Good if English is not your first language." };
		var c = chal ? '<div class="iq-note"><b>A friend sent you this test.</b> You get exactly the same questions (' + esc(L.MODES[chal.mode].name.toLowerCase()) + ', ' + L.parsePlan(L.MODES[chal.mode].plan).length + " questions). It is not ranked, but you can compare your scores.<div class=\"iq-row\"><button type=\"button\" class=\"tu-btn tu-btn--primary\" data-a=\"chal\">Start my friend's test</button></div></div>" : "";
		stage((R ? '<div class="iq-note is-warn"><b>You have an unfinished test.</b> ' + plural(R.ans.filter(function (v) { return v != null; }).length, "answer") + " so far" + (R.clock ? ", and the clock is still running" : "") + '.<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary" data-a="cont">Continue</button><button type="button" class="tu-btn" data-a="drop">Throw it away</button></div></div>' : "") + c +
			'<p class="iq-note"><b>For fun, not a clinical test.</b> You get a score with a middle of 100, but the levels were set by us and not measured on thousands of people. Real IQ tests are given by a trained person.</p>' +
			'<fieldset class="iq-modes"><legend class="iq-h3">Which one?</legend>' + Object.keys(L.MODES).map(function (k) { var m = L.MODES[k]; return '<label class="iq-mode"><input type="radio" name="iq-mode" value="' + k + '"' + (k === last ? " checked" : "") + "><b>" + m.name + "</b><span>" + L.parsePlan(m.plan).length + " questions, " + m.secs / 60 + ' minutes</span><span class="iq-mut">' + DS[k] + "</span></label>"; }).join("") + "</fieldset>" +
			'<label class="iq-check"><input type="checkbox" id="iq-noclock"> Practice without a clock (not ranked)</label>' +
			'<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary iq-big" data-a="start">Start the test</button></div>' +
			'<p class="iq-mut">You can skip questions, go back and change answers. Before you hand in, you see a list of all questions. An empty answer counts as wrong, so a guess is never worse. Paper and a pencil are fine, a calculator is not.</p>');
		paintBoard(); paintHist();
	}
	function strip() { return '<div class="iq-strip" role="group" aria-label="Questions">' + T.q.map(function (q, i) { return '<button type="button" data-go="' + i + '" class="' + (R.ans[i] != null ? "is-ans" : "") + (R.flag[i] ? " is-flag" : "") + '"' + (i === R.at ? ' aria-current="true"' : "") + ' aria-label="Question ' + (i + 1) + (R.ans[i] != null ? ", answered" : ", no answer yet") + (R.flag[i] ? ", marked" : "") + '"><i></i></button>'; }).join("") + "</div>"; }
	function body(q) { return (q.big ? '<p class="iq-bignum">' + esc(q.big) + "</p>" : "") + (q.say ? '<ul class="iq-say">' + q.say.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" : ""); }
	function ask(q) { return esc(q.cap ? q.q[0].toUpperCase() + q.q.slice(1) : q.q); }
	function question() {
		var i = R.at, q = T.q[i], n = T.q.length, pics = !!q.ch[0].svg, short = !pics && q.ch.every(function (c) { return c.t.length < 9; }); $("title").textContent = "Question " + (i + 1) + " of " + n;
		stage((R.note && i === 0 ? '<p class="iq-note is-warn">' + esc(R.note) + "</p>" : "") + strip() + '<div class="iq-qbox' + (q.fig ? " has-fig" : "") + (q.wide ? " is-wide" : "") + (q.small ? " is-small" : "") + '"><div class="iq-ask"><p class="iq-mut">' + q.dom + " · " + L.NAME[q.kind] + '</p><p class="iq-q" id="iq-q" tabindex="-1">' + ask(q) + "</p>" + body(q) + "</div>" + (q.fig ? '<div class="iq-fig">' + q.fig + "</div>" : "") +
			'<div class="iq-chs' + (pics ? " is-pics" : short ? " is-short" : "") + '" role="radiogroup" aria-labelledby="iq-q">' + q.ch.map(function (c, j) { var on = R.ans[i] === j; return '<button type="button" class="iq-ch" role="radio" data-c="' + j + '" aria-checked="' + on + '" tabindex="' + (on || (R.ans[i] == null && !j) ? 0 : -1) + '"' + (c.svg ? ' aria-label="Picture ' + (j + 1) + '"' : "") + '><kbd aria-hidden="true">' + (j + 1) + "</kbd>" + (c.svg || "<span>" + esc(c.t) + "</span>") + "</button>"; }).join("") + "</div></div>" +
			'<div class="iq-nav"><button type="button" class="tu-btn" data-a="back"' + (i ? "" : " disabled") + '>← Back</button><button type="button" class="tu-btn" data-a="flag" aria-pressed="' + !!R.flag[i] + '">🔖 ' + (R.flag[i] ? "Marked" : "Look again later") + "</button>" + (fromList || i === n - 1 ? '<button type="button" class="tu-btn tu-btn--primary iq-next" data-a="list">' + (fromList ? "Back to the list" : "Check and hand in") + "</button>" : "") + (i < n - 1 ? '<button type="button" class="tu-btn' + (fromList ? "" : ' tu-btn--primary iq-next') + '" data-a="next" id="iq-nextb">' + (R.ans[i] == null ? "Skip →" : "Next →") + "</button>" : "") + "</div>" + '<p class="iq-mut iq-hide">Keys: 1 to ' + q.ch.length + " to choose, Enter for the next question.</p>");
	}
	function pick(j) { if (view !== "test" || !T.q[R.at].ch[j]) return; R.ans[R.at] = R.ans[R.at] === j ? null : j; keep(); [].forEach.call(root.querySelectorAll(".iq-ch"), function (b, k) { b.setAttribute("aria-checked", String(R.ans[R.at] === k)); b.tabIndex = (R.ans[R.at] == null ? 0 : R.ans[R.at]) === k ? 0 : -1; }); var s = root.querySelector('.iq-strip [data-go="' + R.at + '"]'); s.classList.toggle("is-ans", R.ans[R.at] != null); if ($("nextb")) $("nextb").textContent = R.ans[R.at] == null ? "Skip →" : "Next →"; }
	function goTo(i) { R.at = Math.max(0, Math.min(T.q.length - 1, i)); keep(); show("test"); var q = $("q"); if (q) q.focus({ preventScroll: true }); }
	function list() {
		var o = open(), fl = R.flag.filter(Boolean).length, n = T.q.length; $("title").textContent = "Check your answers"; fromList = true;
		stage('<div class="iq-sum"><span>' + (n - o.length) + " of " + n + " answered</span>" + (o.length ? '<span class="is-open">' + o.length + " without an answer</span>" : "") + (fl ? "<span>🔖 " + fl + " marked</span>" : "") + "</div><p>Press a question to go to it. You can come back here at any time.</p>" +
			'<div class="iq-row">' + (o.length ? '<button type="button" class="tu-btn" data-a="firstopen">Go to the first one without an answer</button>' : "") + '<button type="button" class="tu-btn tu-btn--primary" data-a="finish">' + (o.length ? "Hand in with " + o.length + " empty" : "Hand in my answers") + "</button></div>" +
			'<ol class="iq-list">' + T.q.map(function (q, i) { var a = R.ans[i], c = a == null ? null : q.ch[a]; return '<li><button type="button" class="iq-it' + (c ? "" : " is-open") + '" data-go="' + i + '"><span class="iq-num">' + (i + 1) + "</span><span>" + (R.flag[i] ? "🔖 " : "") + L.NAME[q.kind] + "<small>" + (!c ? "No answer yet" : c.svg ? "Your answer: picture " + (a + 1) : "Your answer: " + esc(c.t)) + "</small></span>" + (c && c.svg ? c.svg : "") + "</button></li>"; }).join("") + "</ol>" +
			(n > 12 ? '<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary" data-a="finish">' + (o.length ? "Hand in with " + o.length + " empty" : "Hand in my answers") + "</button></div>" : ""));
	}

	/* ---------- handing in, results ---------- */
	function finish() {
		if (busy || !R) return; busy = true; stopTick(); var t = Math.round(R.clock ? Math.min(T.secs, secs()) : secs()), ans = L.encAns(R.ans, T.q.length), r = L.score(T, R.ans), run = R; r.secs = t;
		var rec = { t: Date.now(), res: L.encRes(r), seed: R.seed, ans: ans, clock: R.clock ? 1 : 0, note: R.id ? "" : R.ch ? "Your friend's questions: not ranked." : R.clock ? "Not ranked: the leaderboard could not be reached when you started." : "Practice without a clock: not ranked." };
		function done() { busy = false; if (R === run) { R = null; keep(); } fromList = false; hist.unshift(rec); hist = hist.slice(0, 60); put("hist", hist); shown = rec; show("result"); }
		if (!R.id) return done(); stage('<p class="iq-mut">Checking your answers…</p>');
		(function send(tries) { api("POST", { a: "finish", id: run.id, mode: run.mode, ans: ans }).then(function (s) { rec.res = s.res; rec.rid = s.rid; rec.key = s.key; rec.ranked = s.ranked ? 1 : 0; rec.share = s.share; rec.note = s.why ? "Not ranked: " + s.why : ""; done(); }, function (e) { if (tries && !e.status) return setTimeout(function () { send(tries - 1); }, 1500); rec.note = "Not ranked: " + e.message; done(); }); })(2);
	}
	function curve(r) { var W = 520, H = 190, x = function (q) { return (q - 50) / 100 * W; }, y = function (q) { return 150 - 120 * Math.exp(-Math.pow((q - 100) / 15, 2) / 2); }, p = "", f = "M0 150", q; for (q = 50; q <= 150; q++) { p += (q === 50 ? "M" : "L") + x(q).toFixed(1) + " " + y(q).toFixed(1); if (q <= r.iq) f += "L" + x(q).toFixed(1) + " " + y(q).toFixed(1); } f += "L" + x(r.iq) + " 150Z"; var tx = Math.max(60, Math.min(W - 60, x(r.iq)));
		return '<svg class="iq-curve" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Bell curve with your score at ' + r.iq + '"><path d="' + f + '" fill="var(--iq-pick)"/><path d="M' + x(r.lo) + " 150H" + x(r.hi) + '" stroke="var(--iq-bar)" stroke-width="7" stroke-linecap="round"/><path d="' + p + '" fill="none" stroke="var(--iq-bar)" stroke-width="3"/><path d="M' + x(r.iq) + " 150V" + (y(r.iq) - 8) + '" stroke="var(--iq-ink)" stroke-width="3"/><text class="iq-you" text-anchor="middle" x="' + tx + '" y="' + Math.max(16, y(r.iq) - 14) + '">' + r.iq + "</text>" + [70, 85, 100, 115, 130].map(function (v) { return '<text text-anchor="middle" x="' + x(v) + '" y="176">' + v + "</text>"; }).join("") + "</svg>"; }
	function resHead(r) { var b = L.below(r.iq); return '<div class="iq-res"><div class="iq-score"><span class="iq-mut">Score</span><b>' + r.iq + "</b><strong>" + L.band(r.iq)[0].toUpperCase() + L.band(r.iq).slice(1) + '</strong><p class="iq-mut">Likely between ' + r.lo + " and " + r.hi + "</p></div><div>" + curve(r) + '<p class="iq-mut">On the usual bell curve ' + (b * 100 < 1 ? "less than 1" : Math.min(99, Math.round(b * 100))) + "% of people score below " + r.iq + ". The thick line shows the likely range.</p></div></div>" + '<div class="iq-sum"><span>' + r.right + " of " + r.total + " right</span><span>⏱ " + mmss(r.secs) + "</span><span>" + L.MODES[r.mode].name + "</span></div>" + '<div class="iq-dom">' + L.DOMS.filter(function (d) { return r.dom[d][1]; }).map(function (d) { var v = r.dom[d]; return "<b>" + d + '</b><div class="iq-track"><i style="width:' + Math.round(v[0] / v[1] * 100) + '%"></i></div><span>' + v[0] + " / " + v[1] + "</span>"; }).join("") + "</div>"; }
	var wrongOnly = true;
	function result() {
		var h = shown, r = L.decRes(h.res); $("title").textContent = h.friend ? "A shared result" : "Your result";
		if (h.friend) { stage((h.n ? "<p><b>" + esc(h.n) + "</b> took this test on " + day(h.t) + ".</p>" : "") + resHead(r) + (h.typed ? '<p class="iq-mut">This result comes from the link itself and was not checked.</p>' : '<p class="iq-mut">Checked by mes.fm.</p>') + '<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary iq-big" data-a="home">Take the test yourself</button></div><p class="iq-note"><b>For fun, not a clinical test.</b></p>'); paintBoard(); paintHist(); return; }
		stage(resHead(r) + (h.share != null ? "<p>You did better than <b>" + Math.round(h.share * 100) + "%</b> of the people who took this test on mes.fm.</p>" : "") + '<p class="iq-note"><b>For fun, not a clinical test.</b> The levels are our own estimate, so an official test could give a clearly different number.</p>' +
			(h.ranked ? '<h3 class="iq-h3">Put it on the leaderboard</h3><div id="iq-rank"></div>' : h.note ? '<p class="iq-mut">' + esc(h.note) + "</p>" : "") +
			'<h3 class="iq-h3">Share or save</h3><div class="iq-row">' + (window.MESScoreShare ? '<button type="button" class="tu-btn tu-btn--primary" data-a="share">' + esc(window.MESScoreShare.label()) + "</button>" : "") + '<button type="button" class="tu-btn" data-a="link">🔗 Copy link to my result</button><button type="button" class="tu-btn" data-a="chalink">🤝 Send a friend the same questions</button><button type="button" class="tu-btn" data-a="hive">⬢ Save to Hive</button><button type="button" class="tu-btn" data-a="home">Another test</button></div><div id="iq-hbox"></div>' +
			'<h3 class="iq-h3">All questions and answers</h3><div class="tu-chips"><button type="button" class="tu-chip" data-a="wrong" aria-pressed="' + wrongOnly + '">Only the ones I missed</button><button type="button" class="tu-chip" data-a="all" aria-pressed="' + !wrongOnly + '">All</button></div><div id="iq-answers"></div>');
		rankBox(); answers(); paintBoard(); paintHist();
	}
	function answers() {
		var h = shown, r = L.decRes(h.res), t; try { t = L.build(h.seed, r.mode); } catch (e) { return; } var a = L.decAns(h.ans, t.q.length); if (!a) return; if (L.score(t, a).right !== r.right) { $("answers").innerHTML = '<p class="iq-mut">The questions were changed since this test, so they cannot be shown any more.</p>'; return; }
		var one = function (q, j) { var c = j == null ? null : q.ch[j]; return !c ? "<b>nothing</b>" : c.svg ? c.svg : "<b>" + esc(c.t) + "</b>"; };
		var s = t.q.map(function (q, i) { var ok = a[i] === q.a; if (ok && wrongOnly) return ""; return '<div class="iq-ans' + (ok ? " is-ok" : "") + (q.wide ? " is-wide" : "") + (q.small ? " is-small" : "") + '"><p><span class="iq-tag">' + (ok ? "✓ Right" : a[i] == null ? "– No answer" : "✗ Wrong") + '</span> <span class="iq-mut">Question ' + (i + 1) + " · " + L.NAME[q.kind] + " · level " + q.d + '</span></p><p class="iq-q">' + ask(q) + "</p>" + body(q) + (q.fig ? '<div class="iq-fig">' + q.fig + "</div>" : "") + '<div class="iq-two">' + (ok ? "" : "<div>Your answer: " + one(q, a[i]) + "</div>") + "<div>Right answer: " + one(q, q.a) + '</div></div><p class="iq-why">' + esc(q.why) + "</p></div>"; }).join("");
		$("answers").innerHTML = s || "<p>You got every question right. 🎉</p>";
	}
	function rankBox(msg, bad) {
		var b = $("rank"), h = shown; if (!b) return;
		b.innerHTML = (h.name ? "<p>You are on the leaderboard as <b>" + esc(h.name) + "</b>" + (h.rank && h.rank.all ? ": <b>number " + h.rank.all + "</b> of all time" + (h.rank.month ? ", number " + h.rank.month + " this month" : "") : "") + '.</p><div class="iq-row"><button type="button" class="tu-btn" data-a="unname">Take my name off</button></div>' :
			'<div class="iq-row"><input id="iq-name" class="tu-input iq-in" type="text" maxlength="24" autocomplete="nickname" aria-label="Name for the leaderboard" placeholder="Name or nickname" value="' + esc(get("name", "")) + '"><button type="button" class="tu-btn tu-btn--primary" data-a="name">Add my name</button></div><p class="iq-mut">Everyone can see the name, the score and the time. Leave it empty if you do not want that.</p>') + (msg ? '<p class="' + (bad ? "iq-err" : "iq-mut") + '" role="status">' + esc(msg) + "</p>" : "");
	}
	function setName(off) {
		var h = shown, n = off ? "" : $("name").value.trim(); if (!off && !n) return rankBox("Type a name first.", 1); if (!off) put("name", n);
		api("POST", off ? { a: "remove", rid: h.rid, key: h.key } : { a: "name", rid: h.rid, key: h.key, name: n }).then(function (r) { h.name = n; h.rank = r.rank || null; put("hist", hist); bmode = L.decRes(h.res).mode; if (shown === h) rankBox(off ? "Your name is off the leaderboard." : ""); paintBoard(true); }, function (e) { if (shown === h) rankBox(e.message, 1); });
	}
	function link(h) { return "https://mes.fm/iq-test?" + (h.rid ? "r=" + h.rid : "v=" + h.res); }
	function copy(t, ok) { var f = function () { window.prompt("Copy this:", t); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(ok); }, f); else f(); }
	function share() {
		var h = shown, r = L.decRes(h.res); window.MESScoreShare.open({ game: "iq-test", name: "MES IQ Test", accent: "#3451b2", icon: "/iq-test/img/logo.png", tag: "iqtest", url: link(h), title: String(r.iq), sub: (r.mode === "pics" ? "No words" : L.MODES[r.mode].name) + ", just for fun", stats: [["Right", r.right + " / " + r.total], ["Time", mmss(r.secs)]].concat(L.DOMS.filter(function (d) { return r.dom[d][1]; }).slice(0, 4).map(function (d) { return [d, r.dom[d][0] + " / " + r.dom[d][1]]; })), text: "🧠 I scored " + r.iq + " on the MES IQ Test (" + r.right + " of " + r.total + " right in " + mmss(r.secs) + "). It is just for fun.",
			board: { w: 100, h: 80, draw: function (c) { var q, y = function (q) { return 66 - 52 * Math.exp(-Math.pow((q - 100) / 15, 2) / 2); }; c.fillStyle = "#ffffff"; c.fillRect(0, 0, 100, 80); c.fillStyle = "#cfdafb"; c.beginPath(); c.moveTo(0, 66); for (q = 50; q <= r.iq; q++) c.lineTo(q - 50, y(q)); c.lineTo(r.iq - 50, 66); c.fill(); c.strokeStyle = "#3451b2"; c.lineWidth = 1.2; c.beginPath(); for (q = 50; q <= 150; q++) c[q === 50 ? "moveTo" : "lineTo"](q - 50, y(q)); c.stroke(); c.strokeStyle = "#1e2733"; c.beginPath(); c.moveTo(r.iq - 50, 66); c.lineTo(r.iq - 50, 11); c.stroke(); c.fillStyle = "#1e2733"; c.textAlign = "center"; c.font = "800 7px system-ui,sans-serif"; c.fillText(r.iq, Math.max(8, Math.min(92, r.iq - 50)), 9); c.font = "4px system-ui,sans-serif"; c.fillStyle = "#56606e";[70, 85, 100, 115, 130].forEach(function (v) { c.fillText(v, v - 50, 73); }); } } });
	}

	/* ---------- saves on Hive: the list of results, locked with the visitor's key unless they say otherwise ---------- */
	function hiveBox(box, msg, bad) {
		var HS = window.MESHiveStore, HV = window.MESHive; if (!HS || !HV) { box.innerHTML = '<p class="iq-mut">The Hive part did not load.</p>'; return; } var u = HV.user && HV.user();
		box.innerHTML = '<div class="iq-note"><p>Saves your list of results to the Hive blockchain with your Hive account. Everything on Hive is public and stays forever, so the copy is locked with your key unless you switch that off.</p>' + (u ? '<label class="iq-check"><input type="checkbox" class="iq-lock" checked> Lock it so only I can read it</label><div class="iq-row"><b>@' + esc(u.name) + '</b><button type="button" class="tu-btn tu-btn--primary" data-h="save">Save ' + plural(hist.length, "result") + '</button><button type="button" class="tu-btn" data-h="load">Open my last save</button></div>' : '<div class="iq-row"><input type="text" class="tu-input iq-in iq-hname" autocapitalize="off" autocomplete="username" spellcheck="false" aria-label="Hive name" placeholder="Hive name"><button type="button" class="tu-btn tu-btn--primary" data-h="login">Log in with Hive</button></div>') + '<p role="status" class="iq-hmsg ' + (bad ? "iq-err" : "iq-mut") + '">' + esc(msg || "") + "</p></div>";
		function say(t, b) { var m = box.querySelector(".iq-hmsg"); if (m) { m.textContent = t; m.className = "iq-hmsg " + (b ? "iq-err" : "iq-mut"); } } function err(e) { say(e.message || String(e), 1); }
		box.onclick = function (e) {
			var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
			if (a === "login") { say("Confirm in Keychain…"); HV.login(box.querySelector(".iq-hname").value.trim().toLowerCase().replace(/^@/, "")).then(function () { hiveBox(box); }, err); }
			if (a === "save") { var lock = box.querySelector(".iq-lock").checked; if (lock && !HS.canEncrypt()) return say("This login cannot lock the copy. Use the Keychain browser extension, or switch the lock off.", 1); if (!hist.length) return say("There is no result to save yet.", 1); HS.save("iq-test", "results", JSON.stringify({ v: 1, hist: hist.map(function (h) { return { t: h.t, res: h.res, seed: h.seed, ans: h.ans, clock: h.clock }; }) }), { encrypt: lock, onProgress: say }).then(function () { say("Saved to Hive" + (lock ? ", locked with your key." : ". Everyone can read it.")); }, err); }
			if (a === "load") { say("Looking…"); HS.list(u.name, {}).then(function (l) { l = (l.saves || l).filter(function (s) { return s.app === "iq-test"; }); if (!l.length) return say("Nothing is saved there yet."); return HS.load(l[0]).then(function (t) { var n = merge(typeof t === "string" ? t : t.data || t.text); hiveBox(box, plural(n, "result") + " added."); paintHist(); }); }).catch(err); }
		};
	}
	function merge(text) { var d = JSON.parse(text), have = {}, n = 0; hist.forEach(function (h) { have[h.t] = 1; }); (d.hist || []).forEach(function (h) { if (h && h.t > 0 && !have[h.t] && L.decRes(h.res) && /^[a-z0-9]{12}$/.test(h.seed) && /^[-0-5]{0,60}$/.test(h.ans)) { hist.push({ t: +h.t, res: String(h.res), seed: h.seed, ans: h.ans, clock: h.clock ? 1 : 0, note: "" }); n++; } }); hist.sort(function (a, b) { return b.t - a.t; }); hist = hist.slice(0, 60); put("hist", hist); return n; }

	/* ---------- leaderboard and own results ---------- */
	var bmode = "full", bper = "all", bn = 0;
	function paintBoard() {
		$("btabs").innerHTML = Object.keys(L.MODES).map(function (k) { return '<button type="button" class="tu-chip" data-m="' + k + '" aria-pressed="' + (k === bmode) + '">' + L.MODES[k].name + "</button>"; }).join("") + '<button type="button" class="tu-chip" data-p="' + (bper === "all" ? "month" : "all") + '" aria-pressed="' + (bper === "month") + '">Only this month</button>';
		var my = ++bn, mine = {}; hist.forEach(function (h) { if (h.rid) mine[h.rid] = 1; }); if (!$("brows").innerHTML) $("brows").innerHTML = '<p class="iq-mut">Loading…</p>';
		api("GET", { board: bmode, p: bper }).then(function (b) { if (my !== bn) return; $("brows").innerHTML = (b.rows.length ? '<table class="iq-tab"><thead><tr><th class="n">#</th><th>Name</th><th class="n">Score</th><th class="n">Right</th><th class="n">Time</th></tr></thead><tbody>' + b.rows.slice(0, 100).map(function (e) { return "<tr" + (mine[e.id] ? ' class="is-me"' : "") + '><td class="n">' + e.r + "</td><td>" + esc(e.n) + '</td><td class="n">' + e.iq + '</td><td class="n">' + e.right + "/" + e.total + '</td><td class="n">' + mmss(e.secs) + "</td></tr>"; }).join("") + "</tbody></table>" : "<p>Nobody is on this list yet. Be the first!</p>") + '<p class="iq-mut">' + (b.count ? plural(b.count, "ranked test") + " taken so far. " : "") + "Same score: more right answers first, then less time.</p>"; }, function (e) { if (my === bn) $("brows").innerHTML = '<p class="iq-mut">The leaderboard cannot be shown right now. ' + esc(e.message) + "</p>"; });
	}
	function paintHist() {
		if (!hist.length) { $("hist").innerHTML = '<p class="iq-mut">Your results show up here. They stay in this browser.</p><div class="iq-row"><button type="button" class="tu-btn" data-a="hive2">⬢ Open results saved on Hive</button></div><div id="iq-hbox2"></div>'; return; }
		$("hist").innerHTML = '<table class="iq-tab"><thead><tr><th>Date</th><th>Test</th><th class="n">Score</th><th class="n">Right</th><th></th></tr></thead><tbody>' + hist.map(function (h, i) { var r = L.decRes(h.res); return "<tr><td>" + day(h.t) + "</td><td>" + L.MODES[r.mode].name + (h.clock ? "" : ", no clock") + '</td><td class="n">' + r.iq + '</td><td class="n">' + r.right + "/" + r.total + '</td><td class="n"><button type="button" class="tu-btn" data-see="' + i + '">Open</button></td></tr>'; }).join("") + '</tbody></table><div class="iq-row"><button type="button" class="tu-btn" data-a="hive2">⬢ Save to or open from Hive</button><button type="button" class="tu-btn" data-a="clear">Clear this list</button></div><div id="iq-hbox2"></div>';
	}

	/* ---------- clicks and keys ---------- */
	var ACT = {
		start: function () { var m = root.querySelector('input[name="iq-mode"]:checked').value; put("mode", m); fromList = false; begin(m, !$("noclock").checked); },
		chal: function () { fromList = false; begin(chal.mode, true, chal.seed); }, cont: function () { if (resume()) { fromList = false; show("test"); } else show("home"); }, drop: function () { R = null; keep(); show("home"); },
		back: function () { goTo(R.at - 1); }, next: function () { goTo(R.at + 1); }, flag: function () { R.flag[R.at] = R.flag[R.at] ? 0 : 1; keep(); question(); }, list: function () { show("list"); }, firstopen: function () { goTo(open()[0]); }, finish: finish,
		home: function () { shown = null; chal = null; if (location.search && !/mock=1/.test(location.search)) history.replaceState(null, "", location.pathname); show("home"); }, wrong: function () { wrongOnly = true; chips(); }, all: function () { wrongOnly = false; chips(); },
		name: function () { setName(); }, unname: function () { setName(true); }, share: share, link: function () { copy(link(shown), "Link copied"); }, chalink: function () { copy("https://mes.fm/iq-test?q=" + L.decRes(shown.res).mode + "." + shown.seed, "Link copied: the same questions, without your answers"); },
		hive: function () { hiveBox($("hbox")); }, hive2: function () { hiveBox($("hbox2")); }, clear: function () { if (window.confirm("Remove all results from this browser?")) { hist = []; put("hist", hist); paintHist(); } }
	};
	function chips() { [].forEach.call(root.querySelectorAll('[data-a="wrong"],[data-a="all"]'), function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-a") === "wrong") === wrongOnly)); }); answers(); }
	root.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || b.disabled || busy) return; var a = b.getAttribute("data-a");
		if (b.id === "iq-listb") return show("list"); if (a && ACT[a]) return ACT[a]();
		if (b.hasAttribute("data-c")) return pick(+b.getAttribute("data-c")); if (b.hasAttribute("data-go")) return goTo(+b.getAttribute("data-go"));
		if (b.hasAttribute("data-m")) { bmode = b.getAttribute("data-m"); return paintBoard(); } if (b.hasAttribute("data-p")) { bper = b.getAttribute("data-p"); return paintBoard(); } if (b.hasAttribute("data-see")) { shown = hist[+b.getAttribute("data-see")]; show("result"); $("main").scrollIntoView({ block: "start" }); }
	});
	document.addEventListener("keydown", function (e) {
		if (view !== "test" || busy || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; var n = T.q[R.at].ch.length, on = e.target.closest && e.target.closest(".iq-ch");
		if (/^[1-6]$/.test(e.key) && +e.key <= n) { e.preventDefault(); if (R.ans[R.at] !== +e.key - 1) pick(+e.key - 1); }
		else if (on && /^Arrow/.test(e.key)) { e.preventDefault(); var j = (+on.getAttribute("data-c") + (/Right|Down/.test(e.key) ? 1 : n - 1)) % n; if (R.ans[R.at] !== j) pick(j); root.querySelectorAll(".iq-ch")[j].focus(); }
		else if (e.key === "Enter" && (on ? R.ans[R.at] === +on.getAttribute("data-c") : !e.target.closest("button, a"))) { e.preventDefault(); if (fromList || R.at === T.q.length - 1) show("list"); else goTo(R.at + 1); }
	});
	function panel() { if (window.MESPanel) window.MESPanel.add($("main"), { bar: $("bar"), stage: $("stage"), title: "IQ Test" }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	var P = new URLSearchParams(location.search), chal = null, m = /^(full|quick|pics)\.([a-z0-9]{12})$/.exec(P.get("q") || ""); if (m) chal = { mode: m[1], seed: m[2] };
	if (R) { try { if (!resume()) R = null; } catch (e) { R = null; } }
	if (L.decRes(P.get("v"))) { shown = { friend: 1, typed: 1, res: P.get("v") }; show("result"); }
	else if (/^[a-z0-9]{12}$/.test(P.get("r") || "")) { stage('<p class="iq-mut">Loading the result…</p>'); api("GET", { r: P.get("r") }).then(function (e) { if (!L.decRes(e.res)) throw 0; shown = { friend: 1, res: e.res, n: e.n, t: e.t }; show("result"); }).catch(function () { show("home"); toast("That result is not kept any more."); }); }
	else show("home");
	window.__iq = { L: L, st: function () { return { R: R, T: T, view: view, shown: shown, hist: hist }; }, pick: pick, goTo: goTo, show: show, finish: finish, fill: function (ok) { T.q.forEach(function (q, i) { R.ans[i] = i % 10 < ok ? q.a : i % 7 ? (q.a + 1) % q.ch.length : null; }); keep(); } };
})();
