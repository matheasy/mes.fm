/* MES Pet & Owner Lookalike -- mes.fm/pet-lookalike (UI). Maths in lib.js (global MESLook).
 * State: localStorage mes-pet-lookalike:v1 = {mode, n, score:{pick|match|eyes:{r,n,rounds}}, seen:[ids]}. Photos in "Compare your own" never leave the browser. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("pl"), L = window.MESLook;
	if (!root || !L || !L.PAIRS.length) return;
	var KEY = "mes-pet-lookalike:v1", BY = {};
	L.PAIRS.forEach(function (p) { BY[p.id] = p; });
	var S = { mode: "pick", n: 3, score: {}, seen: [] };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { if (/^(pick|match|eyes)$/.test(sv.mode)) S.mode = sv.mode; if (sv.n >= 2 && sv.n <= 4) S.n = sv.n; if (sv.score) S.score = sv.score; if (Array.isArray(sv.seen)) S.seen = sv.seen.slice(-12); } } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function src(id, k) { return L.IMG + id + "-" + k + ".jpg"; }
	var rnd = L.rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
	var COLORS = ["#2563eb", "#c2410c", "#15803d", "#9333ea"];

	/* ---------- tabs ---------- */
	var tabs = root.querySelectorAll(".pl-tabs [role=tab]");
	function showTab(id) {
		tabs.forEach(function (t) { var on = t.getAttribute("aria-controls") === id; t.setAttribute("aria-selected", on); $(t.getAttribute("aria-controls")).hidden = !on; });
		if (id === "pl-all") allPairs();
		if (id === "pl-sci") studyBars();
	}
	tabs.forEach(function (t) { t.addEventListener("click", function () { showTab(t.getAttribute("aria-controls")); try { history.replaceState(null, "", "#" + t.id.slice(5)); } catch (e) {} }); });
	$("pl-goall").addEventListener("click", function (e) { e.preventDefault(); showTab("pl-all"); });

	/* ---------- picture helpers ---------- */
	var imgCache = {};
	function loadImg(url) { if (!imgCache[url]) imgCache[url] = new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = no; im.src = url; }); return imgCache[url]; }
	// eye strip of a picture as a canvas (3:1), lined up on the two eyes
	function eyeCanvas(id, k) {
		var c = document.createElement("canvas"); c.width = 360; c.height = 120;
		loadImg(src(id, k)).then(function (im) {
			var e = BY[id][k === "o" ? "eo" : "ep"] || L.DEFAULT_EYES, W = im.naturalWidth, H = im.naturalHeight;
			var ax = e[0][0] * W, ay = e[0][1] * H, bx = e[1][0] * W, by = e[1][1] * H, d = Math.hypot(bx - ax, by - ay), cx = (ax + bx) / 2, cy = (ay + by) / 2;
			var g = c.getContext("2d"), sw = d * 2.4, sh = sw / 3;
			g.save(); g.translate(180, 60); g.rotate(-Math.atan2(by - ay, bx - ax)); g.drawImage(im, cx - sw / 2, cy - sh / 2, sw, sh, -180, -60, 360, 120); g.restore();
		});
		return c;
	}
	function tile(id, k, cls, eyes) {
		var b = document.createElement("button"); b.type = "button"; b.className = "pl-tile " + (cls || "") + (eyes ? " is-eye" : "");
		b.dataset.id = id; b.dataset.k = k;
		if (eyes) { var c = eyeCanvas(id, k); c.setAttribute("role", "img"); c.setAttribute("aria-label", (k === "o" ? "An owner's eyes" : "A pet's eyes")); b.appendChild(c); }
		else { var im = document.createElement("img"); im.src = src(id, k); im.alt = k === "o" ? "An owner (illustration)" : "A " + BY[id].pet + " (illustration)"; im.width = 480; im.height = 480; im.loading = "lazy"; b.appendChild(im); }
		return b;
	}

	/* ---------- game ---------- */
	var R = null, picks = {}, selOwner = null, done = false;
	function setMode(m) {
		S.mode = m; save();
		root.querySelectorAll(".pl-modes button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === m); });
		$("pl-nrow").hidden = m !== "match";
		newRound(); scoreBars();
	}
	root.querySelectorAll(".pl-modes button").forEach(function (b) { b.addEventListener("click", function () { setMode(b.dataset.m); }); });
	root.querySelectorAll("#pl-n button").forEach(function (b) { b.addEventListener("click", function () { S.n = +b.dataset.n; root.querySelectorAll("#pl-n button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); save(); newRound(); scoreBars(); }); });
	function newRound() {
		R = L.round(L.PAIRS, S.mode, S.n, rnd, S.seen);
		R.owners.forEach(function (id) { S.seen.push(id); }); S.seen = S.seen.slice(-Math.min(12, L.PAIRS.length - 4));
		picks = {}; selOwner = null; done = false;
		$("pl-res").textContent = ""; $("pl-res").className = "pl-res"; $("pl-next").hidden = true;
		draw();
	}
	function row(label) { var r = document.createElement("div"); r.className = "pl-row"; if (label) { var l = document.createElement("div"); l.className = "pl-rowl"; l.textContent = label; r.appendChild(l); } return r; }
	function draw() {
		var B = $("pl-board"), eyes = R.mode === "eyes";
		B.innerHTML = ""; B.className = "pl-board is-" + (R.mode === "match" ? "match" : "pick") + (eyes ? " is-eyes" : "");
		if (R.mode === "match") {
			$("pl-ask").textContent = done ? "Here are the real pairs." : (selOwner ? "Now tap this person's pet." : "Tap an owner, then the pet you think is theirs.");
			var ro = row("Owners"), rp = row("Pets");
			R.owners.forEach(function (id, i) {
				var t = tile(id, "o", "pl-owner"), col = COLORS[i];
				t.appendChild(badge(i + 1, col)); t.setAttribute("aria-label", "Owner " + (i + 1));
				if (selOwner === id) t.classList.add("is-sel");
				if (done) t.classList.add(picks[id] === id ? "is-ok" : "is-bad");
				t.addEventListener("click", function () { if (done) return; selOwner = selOwner === id ? null : id; draw(); });
				ro.appendChild(t);
			});
			var order = done ? R.owners : R.pets;
			order.forEach(function (pid) {
				var t = tile(pid, "p", "pl-pet"), oi = -1;
				Object.keys(picks).forEach(function (o) { if (picks[o] === pid) oi = R.owners.indexOf(o); });
				if (done) oi = R.owners.indexOf(pid);
				if (oi >= 0) { t.appendChild(badge(oi + 1, COLORS[oi])); t.style.borderColor = COLORS[oi]; }
				if (done) { var ok = picks[pid] === pid; t.appendChild(mark(ok)); t.appendChild(cap(BY[pid])); }
				t.setAttribute("aria-label", "Pet" + (oi >= 0 ? ", matched to owner " + (oi + 1) : ""));
				t.addEventListener("click", function () {
					if (done) return;
					if (!selOwner) { var who = Object.keys(picks).filter(function (o) { return picks[o] === pid; })[0]; if (who) { delete picks[who]; draw(); } return; }
					Object.keys(picks).forEach(function (o) { if (picks[o] === pid) delete picks[o]; });
					picks[selOwner] = pid;
					var next = R.owners.filter(function (o) { return !picks[o]; })[0]; selOwner = next || null;
					draw();
				});
				rp.appendChild(t);
			});
			B.appendChild(ro); B.appendChild(rp);
			$("pl-check").hidden = done || Object.keys(picks).length < R.owners.length;
		} else {
			var o = R.owners[0];
			$("pl-ask").textContent = done ? "" : (eyes ? "These are someone's eyes. Which eyes belong to their pet?" : "Which of these two pets belongs to this person?");
			var r1 = row(), r2 = row(), ot = tile(o, "o", "pl-owner", eyes); ot.tabIndex = -1; ot.setAttribute("aria-label", "The owner");
			r1.appendChild(ot);
			R.pets.forEach(function (pid, i) {
				var t = tile(pid, "p", "pl-pet", eyes);
				t.setAttribute("aria-label", "Pet " + (i === 0 ? "A" : "B"));
				t.appendChild(badge(i === 0 ? "A" : "B", "#475569"));
				if (done) { var right = pid === o; if (right || picks.a === pid) { t.classList.add(right ? "is-ok" : "is-bad"); t.appendChild(mark(right)); } if (right) t.appendChild(cap(BY[pid])); }
				t.addEventListener("click", function () { if (done) return; picks.a = pid; finish(); });
				r2.appendChild(t);
			});
			B.appendChild(r1); B.appendChild(r2);
			if (done && eyes) { var r3 = row("The full pictures"); [tile(o, "o"), tile(o, "p")].forEach(function (t) { t.tabIndex = -1; r3.appendChild(t); }); B.appendChild(r3); }
			$("pl-check").hidden = true;
		}
	}
	function badge(t, col) { var s = document.createElement("span"); s.className = "pl-badge"; s.style.background = col; s.textContent = t; return s; }
	function mark(ok) { var s = document.createElement("span"); s.className = "pl-mark"; s.textContent = ok ? "✅" : "❌"; s.setAttribute("aria-label", ok ? "right" : "wrong"); return s; }
	function cap(p) { var s = document.createElement("span"); s.className = "pl-cap"; s.textContent = p.t; return s; }
	function finish() {
		var res = L.check(R, R.mode === "match" ? picks : picks.a);
		L.addScore(S.score, R.mode, res.right, res.of); save();
		done = true; draw();
		var el = $("pl-res");
		if (R.mode === "match") { el.textContent = res.right + " of " + res.of + " right" + (res.right === res.of ? " 🎉" : ""); el.className = "pl-res " + (res.right * 2 >= res.of ? "is-ok" : "is-bad"); }
		else { el.textContent = res.right ? "Right! 🎉" : "Not this time."; el.className = "pl-res " + (res.right ? "is-ok" : "is-bad"); }
		$("pl-next").hidden = false; $("pl-next").focus({ preventScroll: true });
		scoreBars();
	}
	$("pl-check").addEventListener("click", finish);
	$("pl-next").addEventListener("click", newRound);
	$("pl-reset").addEventListener("click", function () { if (!confirm("Reset your game score?")) return; S.score = {}; save(); scoreBars(); });

	function bar(label, v, col, txt) { return '<div class="pl-bar"><span>' + label + '</span><i><span style="width:' + Math.round(Math.max(0, Math.min(1, v)) * 100) + '%;background:' + col + '"></span></i><b>' + (txt != null ? txt : Math.round(v * 100) + "%") + "</b></div>"; }
	var MNAME = { pick: "Which pet is theirs?", match: "Match them up", eyes: "Eyes only" };
	function scoreBars() {
		var m = S.mode, sc = S.score[m], h = "";
		if (sc && sc.n) h += bar("You (" + MNAME[m] + ")", sc.r / sc.n, "var(--pl-you)", Math.round(sc.r / sc.n * 100) + "%");
		else h += bar("You (" + MNAME[m] + ")", 0, "var(--pl-you)", "–");
		var ch = m === "match" ? 1 / S.n : 0.5;
		h += bar("Guessing" + (m === "match" ? " (" + S.n + " pairs)" : ""), ch, "var(--pl-gs)");
		if (m !== "match") { h += bar("Study judges, purebred dogs (2004)", 0.64, "var(--pl-st)", "≈64%"); h += bar("Study judges in Japan (2009)", 0.8, "var(--pl-st)", "≈80%"); }
		$("pl-bars").innerHTML = h;
		var v = sc && sc.n ? L.verdict(sc.r, sc.n, m === "match" ? 1 / S.n : 0.5) : null;
		$("pl-verdict").textContent = sc && sc.n ? "You got " + sc.r + " of " + sc.n + " right. " + v.text : "Play a round to see your score.";
	}
	function studyBars() {
		$("pl-studybars").innerHTML = bar("Guessing", 0.5, "var(--pl-gs)") + bar("Roy & Christenfeld 2004, purebred dogs", 0.64, "var(--pl-st)", "≈64%") + bar("Roy & Christenfeld 2004, mixed breeds", 0.35, "var(--pl-st)", "≈35%") + bar("Nakajima et al. 2009 (Japan)", 0.8, "var(--pl-st)", "≈80%") + (S.score.pick && S.score.pick.n ? bar("You, on this page", S.score.pick.r / S.score.pick.n, "var(--pl-you)") : "");
	}

	/* ---------- all pairs + what the maths would say ---------- */
	var allBuilt = false, analysed = {};
	function imgData(im, max) { var s = Math.min(1, (max || 320) / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s); var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, c.width, c.height); var d = g.getImageData(0, 0, c.width, c.height); return { w: d.width, h: d.height, d: d.data }; }
	function analysePair(id, k) {
		var key = id + k; if (analysed[key]) return analysed[key];
		return (analysed[key] = loadImg(src(id, k)).then(function (im) { return L.analyse(imgData(im), BY[id][k === "o" ? "eo" : "ep"]); }));
	}
	function allPairs() {
		if (allBuilt) return; allBuilt = true;
		var G = $("pl-grid");
		L.PAIRS.forEach(function (p) {
			var b = document.createElement("button"); b.type = "button"; b.className = "pl-pair";
			b.innerHTML = '<span class="pl-pp"><img src="' + src(p.id, "o") + '" alt="Owner (illustration)" width="480" height="480" loading="lazy"><img src="' + src(p.id, "p") + '" alt="' + esc(p.pet) + ' (illustration)" width="480" height="480" loading="lazy"></span><span class="pl-cap"><b>' + esc(p.t) + '</b><span class="pl-mscore" data-id="' + p.id + '">Tap to score it</span></span>';
			b.addEventListener("click", function () { useInCompare(p.id); });
			G.appendChild(b);
		});
		// the machine game: for each owner, would the maths pick their own pet over every other pet of the same kind?
		var ids = L.PAIRS.map(function (p) { return p.id; });
		Promise.all(ids.map(function (id) { return Promise.all([analysePair(id, "o"), analysePair(id, "p")]); })).then(function (all) {
			var A = {}; ids.forEach(function (id, i) { A[id] = all[i]; });
			var wins = 0, tries = 0;
			ids.forEach(function (id) {
				var own = L.compare(A[id][0], A[id][1]).total, el = root.querySelector('.pl-mscore[data-id="' + id + '"]');
				if (el) el.textContent = "Our maths: " + Math.round(own * 100) + "% alike (" + L.band(own) + ")";
				ids.forEach(function (j) { if (j === id) return; tries++; if (own > L.compare(A[id][0], A[j][1]).total) wins++; });
			});
			$("pl-machine").textContent = "Picture maths against people: shown each owner with their own pet and one other pet, the score picks the right one " + Math.round(wins / tries * 100) + "% of the time (" + wins + " of " + tries + " pairings; guessing gets 50%). Can you beat it?";
		}).catch(function () {});
	}

	/* ---------- compare your own ---------- */
	var P = { o: null, p: null };
	function setup(k) {
		var box = $("pl-d-" + k), dz = box.querySelector(".pl-dz"), inp = box.querySelector("input"), cv = dz.querySelector("canvas");
		dz.addEventListener("click", function (e) { if (P[k] && e.target !== dz.querySelector(".pl-change")) return; inp.click(); });
		dz.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !P[k]) { e.preventDefault(); inp.click(); } });
		inp.addEventListener("change", function () { if (inp.files[0]) loadFile(k, inp.files[0]); inp.value = ""; });
		dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("is-over"); });
		dz.addEventListener("dragleave", function () { dz.classList.remove("is-over"); });
		dz.addEventListener("drop", function (e) { e.preventDefault(); dz.classList.remove("is-over"); var f = e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) loadFile(k, f); });
		return { box: box, dz: dz, cv: cv };
	}
	var UI = { o: setup("o"), p: setup("p") };
	document.addEventListener("paste", function (e) {
		if ($("pl-mine").hidden) return;
		var f = Array.prototype.filter.call(e.clipboardData ? e.clipboardData.files : [], function (x) { return /^image\//.test(x.type); })[0];
		if (f) loadFile(!P.o ? "o" : !P.p ? "p" : "p", f);
	});
	function loadFile(k, f) {
		var url = URL.createObjectURL(f), im = new Image();
		im.onload = function () { usePicture(k, im, null); URL.revokeObjectURL(url); };
		im.onerror = function () { alert("That picture could not be opened in this browser."); };
		im.src = url;
	}
	function usePicture(k, im, eyes) {
		var u = UI[k], max = 640, s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
		u.cv.width = Math.round(im.naturalWidth * s); u.cv.height = Math.round(im.naturalHeight * s);
		u.cv.getContext("2d").drawImage(im, 0, 0, u.cv.width, u.cv.height); u.cv.hidden = false;
		u.dz.querySelector(".pl-dzt").hidden = true; u.dz.classList.add("has-img");
		P[k] = { eyes: (eyes || L.DEFAULT_EYES).map(function (e) { return e.slice(); }) };
		u.box.querySelector(".pl-eyehint").hidden = false;
		u.dz.querySelectorAll(".pl-dot,.pl-change").forEach(function (x) { x.remove(); });
		var ch = document.createElement("button"); ch.type = "button"; ch.className = "pl-change"; ch.textContent = "Change photo";
		ch.addEventListener("click", function (e) { e.stopPropagation(); u.box.querySelector("input").click(); }); u.dz.appendChild(ch);
		P[k].eyes.forEach(function (e, i) { u.dz.appendChild(dot(k, i)); });
		placeDots(k); compute();
	}
	function dot(k, i) {
		var d = document.createElement("span"); d.className = "pl-dot"; d.dataset.i = i; d.tabIndex = 0; d.setAttribute("role", "slider"); d.setAttribute("aria-label", (i ? "Right" : "Left") + " eye position (arrow keys move it)");
		d.addEventListener("pointerdown", function (e) {
			e.preventDefault(); e.stopPropagation(); d.setPointerCapture(e.pointerId);
			function mv(ev) { var r = UI[k].cv.getBoundingClientRect(); P[k].eyes[i] = [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))]; placeDots(k); }
			function up() { d.removeEventListener("pointermove", mv); d.removeEventListener("pointerup", up); d.removeEventListener("pointercancel", up); compute(); }
			d.addEventListener("pointermove", mv); d.addEventListener("pointerup", up); d.addEventListener("pointercancel", up);
		});
		d.addEventListener("keydown", function (e) { var st = e.shiftKey ? 0.04 : 0.01, m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key]; if (!m) return; e.preventDefault(); var p = P[k].eyes[i]; p[0] = Math.max(0, Math.min(1, p[0] + m[0])); p[1] = Math.max(0, Math.min(1, p[1] + m[1])); placeDots(k); clearTimeout(d._t); d._t = setTimeout(compute, 250); });
		return d;
	}
	function placeDots(k) {
		var u = UI[k], r = u.cv.getBoundingClientRect(), b = u.dz.getBoundingClientRect();
		u.dz.querySelectorAll(".pl-dot").forEach(function (d) { var e = P[k].eyes[+d.dataset.i]; d.style.left = (r.left - b.left + e[0] * r.width) + "px"; d.style.top = (r.top - b.top + e[1] * r.height) + "px"; });
	}
	window.addEventListener("resize", function () { if (P.o) placeDots("o"); if (P.p) placeDots("p"); });
	// measured at the same size as the "All pairs" scores (320 px), so the two always agree
	function canvasData(cv) { var s = Math.min(1, 320 / Math.max(cv.width, cv.height)), c = document.createElement("canvas"); c.width = Math.round(cv.width * s); c.height = Math.round(cv.height * s); var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(cv, 0, 0, c.width, c.height); var d = g.getImageData(0, 0, c.width, c.height); return { w: d.width, h: d.height, d: d.data }; }
	var lastA = null;
	function compute() {
		if (!P.o || !P.p) return;
		var A = L.analyse(canvasData(UI.o.cv), P.o.eyes), B = L.analyse(canvasData(UI.p.cv), P.p.eyes), s = L.compare(A, B);
		lastA = { A: A, B: B, s: s };
		$("pl-out").hidden = false;
		var pct = Math.round(s.total * 100);
		$("pl-pct").textContent = pct + "%"; $("pl-band").textContent = L.band(s.total);
		$("pl-rfg").style.strokeDashoffset = (326.7 * (1 - s.total)).toFixed(1);
		$("pl-parts").innerHTML = Object.keys(L.WEIGHTS).map(function (key) { return '<div class="pl-part">' + bar(L.LABELS[key][0], s[key], "var(--accent)") + "<small>" + L.LABELS[key][1] + "</small></div>"; }).join("");
		function pal(x, who) { return "<div><b style='min-width:4.2em'>" + who + "</b>" + x.palette.map(function (c) { return '<span title="' + L.hex(c.rgb) + '" style="width:' + Math.max(0.6, c.w * 9).toFixed(2) + 'em;background:' + L.hex(c.rgb) + '"></span>'; }).join("") + "</div>"; }
		$("pl-pal").innerHTML = pal(A, "Owner") + pal(B, "Pet");
		$("pl-hair").innerHTML = "<div><b style='min-width:4.2em'>Hair</b><span style='width:3em;background:" + L.hex(A.hair.rgb) + "'></span> " + L.hex(A.hair.rgb) + "</div><div><b style='min-width:4.2em'>Fur</b><span style='width:3em;background:" + L.hex(B.hair.rgb) + "'></span> " + L.hex(B.hair.rgb) + "</div>";
		var st = $("pl-strips"); st.innerHTML = "";
		[A.strip, B.strip].forEach(function (S2) { var c = document.createElement("canvas"); c.width = S2.w; c.height = S2.h; var g = c.getContext("2d"), id = g.createImageData(S2.w, S2.h); for (var i = 0; i < S2.g.length; i++) { var v = S2.g[i]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); st.appendChild(c); });
	}
	function useInCompare(id) {
		showTab("pl-mine");
		Promise.all([loadImg(src(id, "o")), loadImg(src(id, "p"))]).then(function (ims) { usePicture("o", ims[0], BY[id].eo); usePicture("p", ims[1], BY[id].ep); $("pl-out").scrollIntoView({ behavior: "smooth", block: "nearest" }); });
	}
	$("pl-try").addEventListener("click", function () { useInCompare(L.PAIRS[Math.floor(rnd() * L.PAIRS.length)].id); });
	$("pl-card").addEventListener("click", function () {
		if (!lastA) return;
		var c = document.createElement("canvas"); c.width = 1200; c.height = 700; var g = c.getContext("2d");
		g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, 1200, 700);
		[UI.o.cv, UI.p.cv].forEach(function (cv, i) { var s = Math.max(480 / cv.width, 480 / cv.height), w = cv.width * s, h = cv.height * s, x = 60 + i * 600; g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, 60, 480, 480, 24) : g.rect(x, 60, 480, 480); g.clip(); g.drawImage(cv, x + (480 - w) / 2, 60 + (480 - h) / 2, w, h); g.restore(); });
		g.fillStyle = "#c2410c"; g.beginPath(); g.arc(600, 300, 92, 0, Math.PI * 2); g.fill();
		g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "800 56px system-ui, sans-serif"; g.fillText(Math.round(lastA.s.total * 100) + "%", 600, 318);
		g.fillStyle = "#3a2f22"; g.font = "800 46px system-ui, sans-serif"; g.fillText(L.band(lastA.s.total), 600, 610);
		g.font = "400 26px system-ui, sans-serif"; g.fillStyle = "#5b5560"; g.fillText("Pet & Owner Lookalike score, for fun · mes.fm/pet-lookalike", 600, 660);
		c.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "pet-lookalike.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }, "image/png");
	});

	/* ---------- start ---------- */
	root.querySelectorAll(".pl-modes button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === S.mode); });
	root.querySelectorAll("#pl-n button").forEach(function (b) { b.setAttribute("aria-pressed", +b.dataset.n === S.n); });
	$("pl-nrow").hidden = S.mode !== "match";
	newRound(); scoreBars();
	var h = (location.hash || "").slice(1); if (/^(mine|all|sci)$/.test(h)) showTab("pl-" + h);
	window.MESLookDebug = { S: S, round: function () { return R; }, answer: function (a) { if (R.mode === "match") { picks = a; finish(); } else { picks.a = a; finish(); } }, compare: useInCompare };
})();
