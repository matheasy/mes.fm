/* MES Math, on every page of the app and before the pages' own scripts: one history for all tools, "Send to" between them (MM.convert in tool-extra-1-lib.js),
   letters with sliders in the calculator, a tool that is as it was left, and on computers other windows as targets. patches.py puts the hooks into the pages. */
(function () {
	"use strict";
	var B = window.MESBUNDLE, D = document, R = D.documentElement, desk = window.MESDeskBridge, S = B.slug, WIN = Math.random().toString(36).slice(2);
	var N = { calculator: "Calculator", "cas-calculator": "CAS", "2d-graphing-calculator": "Graph 2D", "3d-graphing-calculator": "Graph 3D", "derivative-calculator": "Derivative", "integral-calculator": "Integral", "matrix-calculator": "Matrix", "statistics-calculator": "Statistics", geometry: "Geometry", trigonometry: "Trigonometry", primes: "Primes", "shapes-calculator": "Shapes", percentagecalculator: "Percentage" };
	var LANG = { calculator: "calc", "cas-calculator": "cas", "derivative-calculator": "cas", "integral-calculator": "cas", "2d-graphing-calculator": "g2", "3d-graphing-calculator": "g3" };
	var TARGETS = [["2d-graphing-calculator", "g2"], ["3d-graphing-calculator", "g3"], ["cas-calculator", "cas"], ["derivative-calculator", "fn"], ["integral-calculator", "fn"], ["calculator", "calc"]];
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }
	function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full: the oldest half of the history goes */ if (k === HK) try { localStorage.setItem(k, JSON.stringify(v.slice(0, v.length >> 1))); } catch (x) { /* ignore */ } } }
	function sget(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } }
	function sset(k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	function $(q) { return D.querySelector(q); }
	function toast(t) { if (window.MESBundleToast) MESBundleToast(t); }
	function el(tag, cls, html) { var e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
	function open(s, q) { if (D.fullscreenElement) D.exitFullscreen(); MESBundleStore.open(s, q); }

	/* ================= one history for all tools ================= */
	var HK = "mm:hist", MAX = 300;
	var H = window.MMHist = {
		all: function () { var l = get(HK, []); return Array.isArray(l) ? l : []; },
		add: function (e, live) {   /* live: the same piece of work, still being changed: one line, not twenty */
			var l = H.all(), i = -1; e.t = Date.now(); e.s = e.s || S; e.id = e.t.toString(36) + Math.random().toString(36).slice(2, 5);
			if (live && liveId) i = l.findIndex(function (x) { return x.id === liveId; });
			if (i >= 0 && e.t - l[i].t < 9e4) l.splice(i, 1);
			l = l.filter(function (x) { return !(x.s === e.s && x.q === e.q && JSON.stringify(x.p || 0) === JSON.stringify(e.p || 0) && JSON.stringify(x.v || 0) === JSON.stringify(e.v || 0)); });
			l.unshift(e); if (live) liveId = e.id; set(HK, l.slice(0, MAX)); paint();
		},
		calc: function (q, r, a) { var e = { q: q, r: r, a: a }, L = MM.letters(q); if (L) { e.v = {}; L.vars.forEach(function (x) { e.v[x] = val(x); }); } last = { q: q, r: r }; H.add(e); },
		cas: function (q, p, r) { var c = {}; Object.keys(p || {}).forEach(function (k) { if (p[k] !== "" && p[k] != null) c[k] = p[k]; }); H.add({ q: q, r: String(r || "").replace(/^= /, "").slice(0, 160), p: c }); },
		open: function (id) {
			var e = H.all().filter(function (x) { return x.id === id; })[0]; if (!e) return; if (!docked()) shut();
			if (e.k && e.st) { try { localStorage.setItem(e.k, e.st); } catch (x) { /* ignore */ } sset("mm:skip", 1); return open(e.s, e.u || ""); }
			var d = { to: e.s, q: e.q, p: e.p, a: e.a, v: e.v, n: e.n, vals: e.vals, rows: LANG[e.s] === "g2" || LANG[e.s] === "g3" ? [e.q] : null };
			if (e.s === S && receive(d)) return; sset("mm:in", d); open(e.s);
		}
	}, liveId = "", last = null, ALLF = "", findText = "";

	/* ---------- the panel ---------- */
	var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4"/><path d="M3.5 3.8v4.6h4.6M12 7.5V12l3 2"/></svg>', panel, btn;
	function docked() { return innerWidth >= 1240; }
	function shut() { panel.hidden = true; R.classList.remove("mm-dock"); btn.setAttribute("aria-expanded", "false"); if (docked()) set("mm:histopen", 0); dispatchEvent(new Event("resize")); }
	function show(quiet) { panel.hidden = false; btn.setAttribute("aria-expanded", "true"); R.classList.toggle("mm-dock", docked()); if (docked()) set("mm:histopen", 1); paint(); dispatchEvent(new Event("resize")); if (!quiet && !docked()) panel.querySelector(".mm-x").focus({ preventScroll: true }); }
	function when(t) { var d = (Date.now() - t) / 6e4, x = new Date(t); return d < 1 ? "now" : d < 60 ? Math.round(d) + " min" : new Date().toDateString() === x.toDateString() ? x.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : x.toLocaleDateString([], { month: "short", day: "numeric" }); }
	function canGraph(e) { var l = LANG[e.s]; return l && l !== "g2" && l !== "g3" && (!e.p || !e.p.m || /^(simplify|limit|series)$/.test(e.p.m)) && /[a-zα-ω]/i.test(e.q) && (function () { var r = MM.convert(words(e.q, e.s), l, "g2", { deg: e.a === 1, toDeg: false }); return !r.error && r.vars.length; })(); }
	function paint() {
		if (!panel || panel.hidden) return; var all = H.all(), used = []; all.forEach(function (e) { if (used.indexOf(e.s) < 0) used.push(e.s); });
		if (ALLF && used.indexOf(ALLF) < 0) ALLF = "";
		panel.querySelector(".mm-f").innerHTML = used.length > 1 ? [""].concat(used).map(function (s) { return '<button type="button" data-f="' + s + '" aria-pressed="' + (s === ALLF) + '">' + (s ? N[s] : "All") + "</button>"; }).join("") : "";
		var w = findText.toLowerCase(), l = all.filter(function (e) { return (!ALLF || e.s === ALLF) && (!w || (e.q + " " + e.r + " " + N[e.s]).toLowerCase().indexOf(w) >= 0); });
		panel.querySelector(".mm-l").innerHTML = l.slice(0, 120).map(function (e) {
			return '<li><button type="button" class="mm-go" data-id="' + e.id + '" title="Open it again in ' + N[e.s] + '"><b>' + esc(e.q) + "</b>" + (e.v ? "<i>" + Object.keys(e.v).map(function (k) { return k + " = " + esc(e.v[k]); }).join(", ") + "</i>" : "") + (e.r ? "<span>" + (/^[<>≈]|^[^=]{0,40}=/.test(e.r) ? "" : LANG[e.s] === "cas" && /[=<>≤≥]/.test(e.q) ? "Answer: " : "= ") + esc(e.r) + "</span>" : "") + "<small>" + N[e.s] + " · " + when(e.t) + '</small></button><div class="mm-a">' + (e.r ? '<button type="button" data-copy="' + e.id + '">Copy</button>' : "") + (canGraph(e) ? '<button type="button" data-graph="' + e.id + '">Graph</button>' : "") + '<button type="button" data-del="' + e.id + '" aria-label="Delete this line">✕</button></div></li>';
		}).join("") || '<li class="mm-none">' + (all.length ? "Nothing found." : "What you work out in any of the tools is kept here, on this device only.") + "</li>";
		panel.querySelector(".mm-s").hidden = all.length < 10; panel.querySelector(".mm-clear").hidden = !all.length;
	}
	function build() {
		btn = el("button", "", ICON); btn.type = "button"; btn.id = "mm-btn"; btn.title = "History of all tools"; btn.setAttribute("aria-label", btn.title); btn.setAttribute("aria-expanded", "false"); btn.onclick = function () { if (panel.hidden) show(); else shut(); }; $("#ba-bar").insertBefore(btn, $("#ba-fav") || $("#ba-dice"));
		panel = el("aside", "", '<div class="mm-h"><b>History</b><button type="button" class="mm-clear">Clear all</button><button type="button" class="mm-x" aria-label="Close the history">✕</button></div><input type="search" class="mm-s" placeholder="Search the history" aria-label="Search the history" hidden><div class="mm-f" role="group" aria-label="Tools"></div><ul class="mm-l"></ul>'); panel.id = "mm-hist"; panel.setAttribute("aria-label", "History"); panel.hidden = true; D.body.appendChild(panel);
		var clear = panel.querySelector(".mm-clear"), ct; panel.querySelector(".mm-x").onclick = shut;
		clear.onclick = function () { if (clear.dataset.sure) { set(HK, []); liveId = ""; paint(); } clear.dataset.sure = clear.dataset.sure ? "" : "1"; clear.textContent = clear.dataset.sure ? "Really clear?" : "Clear all"; clearTimeout(ct); ct = setTimeout(function () { clear.dataset.sure = ""; clear.textContent = "Clear all"; }, 3500); };
		panel.querySelector(".mm-s").addEventListener("input", function () { findText = this.value; paint(); });
		panel.addEventListener("click", function (ev) {
			var b = ev.target.closest("button"); if (!b) return; var d = b.dataset, one = function (id) { return H.all().filter(function (x) { return x.id === id; })[0]; };
			if (d.f !== undefined) { ALLF = d.f; paint(); } else if (d.id) H.open(d.id); else if (d.del) { set(HK, H.all().filter(function (x) { return x.id !== d.del; })); paint(); }
			else if (d.copy) navigator.clipboard.writeText(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(one(d.copy).r) ? one(d.copy).r.replace(/,/g, "") : one(d.copy).r).then(function () { toast("Copied"); }, function () { });
			else if (d.graph) { var e = one(d.graph); if (!docked()) shut(); send(words(e.q, e.s), LANG[e.s], "2d-graphing-calculator", { deg: e.a === 1, from: e.s }); }
		});
		D.addEventListener("pointerdown", function (e) { if (!panel.hidden && !docked() && !panel.contains(e.target) && !btn.contains(e.target)) shut(); });
		D.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden && !docked()) { shut(); btn.focus(); } });
		addEventListener("resize", function () { var on = !panel.hidden && docked(); if (R.classList.contains("mm-dock") !== on) R.classList.toggle("mm-dock", on); });
		addEventListener("storage", function (e) { if (e.key === HK) paint(); }); setInterval(paint, 6e4);
		if (docked() && get("mm:histopen", 0)) show(true);
	}
	if (desk && desk.onCommand) desk.onCommand(function (c) { if (c === "history" && btn) btn.click(); });
	window.MESBundleExtraBack = function () { if (panel && !panel.hidden && !docked()) { shut(); return true; } return false; };

	/* ================= sending ================= */
	/* "derivative of x^2" and "38 percent of 75" are words the pages understand themselves: the formula in them is what is sent */
	function words(t, s) { t = String(t).trim(); if (!/[a-z]{3,}\s/i.test(t) || !window.MESAsk) return t; try { var w = s === "calculator" ? MESAsk.calc(t) : s === "cas-calculator" ? MESAsk.cas(t) : null; return w ? w.expr || w.q || t : t; } catch (e) { return t; } }
	function degOf(s) { if (s === "calculator") { var c = get("mes-calculator:v1", {}); return c.both ? true : c.deg !== false; } if (s === S && window.MMGraph) return MMGraph.deg(); if (/graphing/.test(s)) return !!get(s[0] === "2" ? "mes-graph2d:v1" : "mes-graph3d:v1", {}).d; return false; }
	function send(text, lang, to, o) {
		o = o || {}; var kind = TARGETS.filter(function (t) { return t[0] === to; })[0][1], deg = o.deg === undefined ? degOf(o.from || S) : o.deg;
		var r = MM.convert(text, lang, kind, { deg: deg, toDeg: kind === "calc" ? deg : kind === "g2" || kind === "g3" ? degOf(to) : false, implicit: to === "derivative-calculator" });
		if (r.error) { toast(r.error); return false; }
		var d = { to: to, from: S && S !== to ? S : "", note: r.note, rows: kind === "g2" || kind === "g3" ? r.rows : null, q: r.rows.join(", "), run: true };
		if (kind === "cas") { if ((lang === "g2" || lang === "g3") && /^[yz] = [^=]+$/.test(d.q) && !/[yz]/.test(d.q.slice(4))) d.q = d.q.slice(4); d.p = r.vars.length ? {} : { m: "evaluate" }; }
		if (kind === "calc" && r.trig) d.a = deg ? 1 : 0;
		other(d, function (there) { if (there) toast("Sent to " + N[to] + " in the other window"); else { sset("mm:in", d); open(to); } });
		return true;
	}
	/* computers: a window that shows the tool already gets it, and this one stays as it is */
	var ch = null, asked = {}; if (desk && window.BroadcastChannel) { ch = new BroadcastChannel("mm"); ch.onmessage = function (e) { var m = e.data; if (m.ask && m.to === S) ch.postMessage({ here: m.ask, win: WIN }); else if (m.here && asked[m.here]) { asked[m.here](m.win); delete asked[m.here]; } else if (m.go && m.win === WIN) receive(m.go); }; }
	function other(d, done) { if (!ch) return done(false); var id = WIN + Date.now(), t = setTimeout(function () { delete asked[id]; done(false); }, 160); asked[id] = function (w) { clearTimeout(t); ch.postMessage({ go: d, win: w }); done(true); }; ch.postMessage({ ask: id, to: d.to }); }

	/* what arrives. true = this page could take it */
	function receive(d) {
		if (d.rows && window.MMGraph) MMGraph.add(d.rows);
		else if (window.MMCas) { MMCas.set(d.q, d.p || {}); if (d.run !== false) MMCas.run(); scrollTo({ top: 0 }); }
		else if (S === "calculator") { var i = $("#mc-expr"); if (d.v) Object.keys(d.v).forEach(function (k) { vals[k] = d.v[k]; }); if (d.a !== undefined) { var b = $('#mc-angle [data-deg="' + d.a + '"]'); if (b && b.getAttribute("aria-pressed") !== "true") { b.click(); if (d.from) d.note = (d.note ? d.note + ", " : "") + (d.a ? "set to degrees" : "set to radians"); } } i.value = d.q; delete i.dataset.fresh; i.dispatchEvent(new Event("input", { bubbles: true })); scrollTo(0, 0); }
		else if (S === "percentagecalculator" && d.vals) percentPut(d);
		else return false;
		if (d.from) { back(d.from); toast("From " + N[d.from] + (d.note ? ": " + d.note : "")); } return true;
	}
	function back(from) { var o = $(".mm-back"); if (o) o.remove(); var bar = $(".mm-send"); if (!bar || !N[from]) return; var b = el("button", "mm-back", "← " + N[from]); b.type = "button"; b.title = "Back to " + N[from]; b.onclick = function () { open(from); }; bar.insertBefore(b, bar.firstChild); }

	/* the row of buttons */
	function bar(label, text, lang, skip) {
		var e = el("div", "mm-send", "<span>" + label + "</span>" + TARGETS.filter(function (t) { return t[0] !== S && (skip || []).indexOf(t[0]) < 0; }).map(function (t) { return '<button type="button" data-away data-to="' + t[0] + '">' + N[t[0]] + "</button>"; }).join("")); e.setAttribute("role", "group"); e.setAttribute("aria-label", label);
		e.addEventListener("mousedown", function (x) { if (x.target.closest("[data-to]")) x.preventDefault(); });
		e.addEventListener("click", function (x) { var b = x.target.closest("[data-to]"); if (b) send(text(), lang, b.dataset.to); }); return e;
	}
	var ansPlain = "";
	window.MMAnswer = function (r) {   /* CAS, derivative, integral: the answer can go on to another tool */
		var box = $("#cs-out .cs-result"); if (!box) return; ansPlain = "";
		/* a phone: the answer is below the keys, so the page goes to it (not when an old answer is put back) */
		if (window.MMCas && innerWidth < 860) setTimeout(function () { var o = $("#cs-out"), y = o.getBoundingClientRect().top; if (y > innerHeight - 260 || y < 0) scrollTo({ top: y + scrollY - 70, behavior: "smooth" }); }, 60);
		if (r.kind === "equation" || r.kind === "system" || r.kind === "inequality" || r.kind === "check" || r.mode === "matrix" || !r.plain) { if (r.kind !== "equation" || !r.solutions || r.solutions.length !== 1) return; ansPlain = r.solutions[0].plain; } else ansPlain = String(r.polynomial_plain || r.plain);
		if (!ansPlain || /[\[\]{};]|\boo\b|Piecewise|Sum\(|Integral\(|\bO\(/.test(ansPlain)) return; box.appendChild(bar("Send the answer to", function () { return ansPlain; }, "cas"));
	};

	/* ================= letters in the calculator ================= */
	var vals = Object.assign({ x: 1 }, get("mm:vars", {})), vt, box, shown = "";
	function val(k) { var v = parseFloat(vals[k]); return isFinite(v) ? v : 1; }
	function known(t) { return (String(t).match(/[A-Za-z]{2,}/g) || []).every(function (w) { return /^[xyzabc]{2,3}$/.test(w) || !/^[a-z]+$/.test(w) || MM._lex(w, "calc").some(function (x) { return x.k === "fn" || (x.k === "const" && x.v !== "e"); }); }); }
	window.MMLetters = function (t) { var L; try { L = known(t) ? MM.letters(t) : null; } catch (e) { return null; } if (!L) return null; var v = {}; L.vars.forEach(function (k) { v[k] = val(k); }); var x = L.fill(v); return x ? { expr: x, vars: L.vars } : null; };
	function letters() {
		if (!box) return; var i = $("#mc-expr"), L = null; try { MM.letters(i.value) && known(i.value) && (L = MM.letters(i.value)); } catch (e) { /* unfinished */ }
		var list = L ? L.vars : [], key = list.join(); if (key === shown) { list.forEach(sync); return; } shown = key; box.hidden = !list.length;
		box.innerHTML = list.map(function (k) { return '<div class="mm-v" data-k="' + k + '"><label for="mm-v-' + k + '">' + k + ' =</label><input id="mm-v-' + k + '" type="text" inputmode="text" autocomplete="off" spellcheck="false"><input type="range" aria-label="' + k + '" min="-10" max="10" step="0.1"></div>'; }).join(""); list.forEach(sync);
	}
	function sync(k) { var e = box.querySelector('[data-k="' + k + '"]'), v = val(k), t = e.querySelector("[type=text]"), r = e.querySelector("[type=range]"), m = Math.max(10, Math.ceil(Math.abs(v) / 10) * 10); r.min = -m; r.max = m; r.step = m / 100; if (D.activeElement !== t) t.value = String(v); if (D.activeElement !== r) r.value = v; }
	function calculator() {
		var i = $("#mc-expr"); box = el("div", "mm-vars"); box.hidden = true; box.setAttribute("aria-label", "Values of the letters"); var d = $("#mc-display"); d.parentNode.insertBefore(box, d.nextSibling);
		box.addEventListener("input", function (e) { var k = e.target.closest("[data-k]").dataset.k, v = parseFloat(String(e.target.value).replace(",", ".").replace("−", "-")); if (!isFinite(v)) return; vals[k] = v; set("mm:vars", vals); sync(k); var keep = i.dataset.fresh; if (!keep) i.dispatchEvent(new Event("input", { bubbles: true })); });
		i.addEventListener("input", function () { clearTimeout(vt); vt = setTimeout(letters, 260); }); $("#mc-pad").addEventListener("click", function () { clearTimeout(vt); vt = setTimeout(letters, 260); });
		$("#mc-hist-card") && ($("#mc-hist-card").classList.add("mm-old"));
		box.parentNode.insertBefore(bar("Send to", function () { return words(i.dataset.fresh === "1" && last ? last.q : i.value, "calculator"); }, "calc"), box.nextSibling);
		/* the display as it was left (another tab, another tool) */
		var k = sget("mm:in") ? null : sget("mm:calc"); if (k && !i.value && !/[?&]q=/.test(location.search)) { i.value = k; i.dispatchEvent(new Event("input", { bubbles: true })); letters(); }
		addEventListener("pagehide", function () { sset("mm:calc", i.value); });
	}

	/* CAS, derivative, integral: the last question with its answer */
	var kk = "mm:keep:" + S; window.MMKeep = { save: function (q, p, r) { var t = JSON.stringify(r); sset(kk, { q: q, p: p, r: t.length < 4e5 ? t : "" }); }, last: function () { return sget("mm:in") ? null : sget(kk); } };
	function cas() {
		var i = MMCas.input, card = i.closest(".tu-card"), acts = card.querySelector(".cs-actions") || $("#cs-go").parentNode; acts.parentNode.insertBefore(bar("Send to", function () { return words(i.value, S); }, "cas"), acts.nextSibling); $("#cs-hist-card") && $("#cs-hist-card").classList.add("mm-old");
		addEventListener("pagehide", function () { var k = sget(kk), q = i.value; if (!k || k.q !== q) sset(kk, { q: q, p: MMCas.params(), r: "" }); });
		setTimeout(function () { try { MESCAS.start().catch(function () { }); } catch (e) { /* later, with the first question */ } }, 350);   /* the engine is in the app: ready before the first question */
	}

	/* graphs: the chosen row can go on; what was drawn and stays goes into the history */
	function graph() {
		var g3 = S[0] === "3", rows = $(g3 ? "#g3-rows" : "#gc-rows"), b = bar("Send the chosen row to", function () { return MMGraph.active(); }, g3 ? "g3" : "g2"); rows.parentNode.insertBefore(b, rows.nextSibling);
		if (!sget("mm:in")) MMGraph.choose(sget("mm:row" + S)); addEventListener("pagehide", function () { sset("mm:row" + S, MMGraph.active()); });
		var seen = {}, was = ""; MMGraph.rows().forEach(function (r) { seen[r.t.trim()] = 1; });
		var look = function (now) { var l = MMGraph.rows(), k = JSON.stringify(l.map(function (r) { return r.t; })); if (k === was || now) l.forEach(function (r) { var t = r.t.trim(); if (t && !r.err && !seen[t] && !/^[a-z]\s*=\s*-?[\d.]+$/i.test(t)) { seen[t] = 1; H.add({ q: t, r: "" }); } }); was = k; };
		setInterval(look, 2500); addEventListener("pagehide", function () { look(true); }); D.addEventListener("click", function (e) { if (btn && btn.contains(e.target)) look(true); }, true);   /* history opened: a graph drawn a moment ago is in it */
	}

	/* the other tools: what was worked out when nothing has changed for two seconds. The tool's own saved state brings it back */
	var txt = function (q, n) { var e = $("#main-content").querySelector(q); return e ? (e.innerText || e.textContent).replace(/\s+/g, " ").trim().slice(0, n || 90) : ""; }, seg = function (q) { return txt(q + ' [aria-pressed="true"]'); };
	var tile = function (root) { var e = Array.prototype.filter.call($("#main-content").querySelectorAll((root || "") + " .tu-stat"), function (x) { return x.offsetParent; })[0]; if (!e) return ""; var l = e.querySelector(".tu-stat__label"), v = e.querySelector(".tu-stat__value"); return v ? (l ? l.textContent.trim() + " = " : "") + v.textContent.replace(/\s+/g, " ").trim() : ""; };
	var mat = function (q) { var t = $("#main-content").querySelector(q); return t ? "[" + Array.prototype.map.call(t.rows, function (r) { return Array.prototype.map.call(r.cells, function (c) { return c.textContent.trim(); }).join(" "); }).join("; ") + "]" : ""; };
	var READ = {
		"matrix-calculator": ["mes-matrix:v1", function (s) { var o = $("#mx-op"), t = o.options[o.selectedIndex].text.replace(/ \(.*\)/, ""), two = /B|b/.test(t); return { q: t + ",  A = [" + s.a + "]" + (two ? ", B = [" + s.b + "]" : ""), r: tile("#mx-out") || mat("#mx-out table") }; }],
		"statistics-calculator": ["mes-statistics-calculator:v1", function (s) { var n = { describe: "Describe", regress: "Regression", dist: "Distribution", tests: "Test", size: "Sample size" }[s.tab]; return { q: n + ": " + String(s.tab === "describe" ? s.dm === "list" ? s.d : s.f : s.tab === "regress" ? s.r : s.tab === "dist" ? s.dist : s.tab === "tests" ? s.test : s.sz).replace(/\s+/g, " ").slice(0, 70), r: tile() }; }],
		trigonometry: ["mes-trigonometry:v1", function (s) { return { q: s.tab === "tri" ? "Triangle: " + Array.prototype.filter.call(D.querySelectorAll("#tg-t-fields input"), function (e) { return e.value; }).map(function (e) { return e.dataset.k + " = " + e.value; }).join(", ") : s.tab === "graph" ? "Trig graph" : s.tab === "tables" ? "Trig table" : "Angle " + (s.tab === "calc" ? s.aDeg : Math.round(s.ang * 100) / 100) + "°", r: s.tab === "calc" || s.tab === "tables" ? "" : tile() }; }],
		geometry: ["mes-geometry:v1", function (s) { return { q: "Geometry: " + ({ tri: "triangle", lines: "lines and angles", circle: "circle", poly: "polygon" }[s.tab] || s.tab), r: tile() }; }],
		primes: ["mes-primes:v1", function (s) { var t = s.tab || "check"; return t === "check" ? { q: "Is " + s.n + " prime?", r: txt(".pm-verdict") + (txt(".pm-fact") ? ": " + txt(".pm-fact") : "") } : null; }],
		"shapes-calculator": ["mes-shapes-calculator:v1", function (s) { var v = s.v[s.s] || {}, k = Object.keys(v).filter(function (x) { return v[x]; }); return k.length && !$("#sh-res").hidden ? { q: txt("#sh-title") + ": " + k.map(function (x) { return x + " = " + v[x]; }).join(", ") + " " + s.u, r: tile("#sh-stats") } : null; }]
	};
	function others() {
		var c = READ[S], t = 0, touched = false, before = "", M = $("#main-content");
		var read = function () { if (!touched) return; touched = false; try { var s = localStorage.getItem(c[0]), e = c[1](JSON.parse(s)); if (!e || !e.q || e.q + e.r === before) return; before = e.q + e.r; e.r = e.r.slice(0, 160); if (s.length < 6000) { e.k = c[0]; e.st = s; } H.add(e, true); } catch (x) { /* nothing to keep */ } };
		if (sget("mm:skip")) sset("mm:skip", null);
		["input", "change", "pointerup", "keyup"].forEach(function (n) { M.addEventListener(n, function (e) { if (n === "keyup" && !/^Arrow|Enter| /.test(e.key)) return; touched = true; clearTimeout(t); t = setTimeout(read, 1800); }); }); addEventListener("pagehide", function () { clearTimeout(t); read(); });
	}
	/* percentages: each of its lines is a small calculator with its own boxes (the mixed fraction has another build than the rest) */
	function pcIns(q) { return Array.prototype.slice.call(q.querySelectorAll(".eq-text input, .mixed-fraction-container input")); }
	function percent() {
		var t = {}; $("#main-content").addEventListener("input", function (e) { var q = e.target.closest(".equation"); if (!q || !q.id) return; clearTimeout(t[q.id]); t[q.id] = setTimeout(function () {
			var ins = pcIns(q), a = (q.querySelector(".answer") || {}).textContent || ""; if (!a.trim() || ins.some(function (i) { return !i.value; })) return;
			var L = q.querySelector(".eq-text"), v = ins.map(function (i) { return i.value; }), line = L ? Array.prototype.map.call(L.childNodes, function (n) { var i = n.nodeName === "INPUT" ? n : n.querySelector && n.querySelector("input"); return i ? i.value : n.nodeName === "SPAN" || n.nodeType === 3 ? n.textContent : ""; }).join("").replace(/\s+/g, " ").trim() : "Percentage of the mixed fraction: " + v[0] + " " + v[1] + "/" + v[2] + " ?"; H.add({ q: line, r: a.trim(), n: q.id, vals: ins.map(function (i) { return i.value; }) }, true); }, 1500); });
	}
	function percentPut(d) { var q = D.getElementById(d.n); if (!q) return; var j = window.jQuery; pcIns(q).forEach(function (i, k) { i.value = d.vals[k]; i.dispatchEvent(new Event("input", { bubbles: true })); if (j) j(i).trigger("keyup"); }); q.scrollIntoView({ block: "center" }); }

	/* ================= several windows (computers) ================= */
	function beside() {
		var b = el("button", "", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M12 4.5v15"/></svg>'), m = el("div", "", "<b>Open beside this window</b>" + TARGETS.map(function (t) { return t[0]; }).concat("matrix-calculator", "statistics-calculator").map(function (s) { return '<button type="button" data-s="' + s + '">' + N[s] + "</button>"; }).join(""));
		b.type = "button"; b.id = "mm-two"; b.title = "Another tool beside this one"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", "false"); m.id = "mm-twom"; m.hidden = true; $("#ba-bar").insertBefore(b, btn); D.body.appendChild(m);
		var tog = function (on) { m.hidden = !on; b.setAttribute("aria-expanded", String(on)); if (on) m.style.right = Math.max(8, innerWidth - b.getBoundingClientRect().right - 40) + "px"; };
		b.onclick = function (e) { e.stopPropagation(); tog(m.hidden); }; D.addEventListener("pointerdown", function (e) { if (!m.contains(e.target) && !b.contains(e.target)) tog(false); }); D.addEventListener("keydown", function (e) { if (e.key === "Escape") tog(false); });
		m.addEventListener("click", function (e) { var x = e.target.closest("[data-s]"); if (x) { tog(false); desk.beside(x.dataset.s); } });
	}

	D.addEventListener("DOMContentLoaded", function () {
		build(); if (desk && desk.beside) beside(); if (B.kind !== "tool") return;
		if (S === "calculator") calculator(); else if (window.MMCas) cas(); else if (window.MMGraph) graph(); else if (READ[S]) others(); else if (S === "percentagecalculator") percent();
		var d = sget("mm:in"); sset("mm:in", null); if (d && d.to === S) receive(d);
	});
	var st = el("style"); st.textContent = "#mm-hist{position:fixed;z-index:905;right:0;top:0;bottom:0;width:min(23.5rem,100vw);display:flex;flex-direction:column;background:#fff;color:#222;box-shadow:-6px 0 26px rgba(0,0,0,.3);font-size:16px}#mm-hist[hidden]{display:none}.dark-mode #mm-hist{background:#1d2027;color:#e9ecf1}.mm-dock #mm-hist{top:48px;z-index:890;box-shadow:none;border-left:1px solid #d5dae2}.dark-mode.dark-mode #mm-hist{border-color:#383d47}.mm-dock #ba-main{margin-right:23.5rem;width:auto}.mes-fill-on #mm-hist,.mes-pfill-on #mm-hist,.ba-fs-on #mm-hist{display:none}.mes-fill-on #ba-main,.mes-pfill-on #ba-main{margin-right:auto}" +
		"#mm-hist :is(div,ul,li){color:inherit}" +   /* the site paints every div #333, dark too */
		".mm-h{display:flex;align-items:center;gap:.3em;padding:.3em .3em .3em .9em;min-height:50px}.mm-h b{flex:1;font-size:1.12em;color:inherit}.mm-h button{min-width:44px;min-height:44px;border:0;background:none;color:inherit;font:inherit;font-size:.9em;cursor:pointer;border-radius:8px}.mm-h .mm-clear{color:#b3261e;font-weight:600;padding:0 .7em}.dark-mode .mm-h .mm-clear{color:#ff9f97}.mm-h button:hover{background:rgba(127,140,160,.18)}" +
		".mm-s{margin:0 .8em .5em;height:42px;padding:0 1em;border-radius:999px;border:1px solid #cfd5dd;background:#f1f3f6;color:#222;font:inherit;-webkit-appearance:none}.mm-s[hidden]{display:none}.dark-mode .mm-s{background:#15171c;color:#eef1f5;border-color:#434b56}.mm-f{display:flex;gap:.4em;overflow-x:auto;flex:none;padding:0 .8em .5em;scrollbar-width:none}.mm-f:empty{display:none}.mm-f button{flex:none;min-height:34px;padding:.2em .85em;border-radius:999px;border:1px solid #c5ccd6;background:none;color:inherit;font:inherit;font-size:.86em;font-weight:600;cursor:pointer}.mm-f button[aria-pressed=true]{background:var(--app-col);border-color:var(--app-col);color:#fff}" +
		".mm-l{flex:1;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0 0 1em;list-style:none}.mm-l li{display:flex;align-items:stretch;border-top:1px solid #e7eaef}.dark-mode .mm-l li{border-color:#333943}.mm-go{flex:1;min-width:0;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:.6em .4em .6em .9em;cursor:pointer}.mm-go:hover{background:rgba(127,140,160,.13)}.mm-go>*{display:block;color:inherit;overflow:hidden;text-overflow:ellipsis}.mm-go b{font-weight:600;max-height:2.7em;overflow-wrap:anywhere;line-height:1.35}.mm-go span{font-weight:700;color:#3338ab;max-height:2.7em;overflow-wrap:anywhere;line-height:1.35}.dark-mode .mm-go span{color:#b3b8ff}.mm-go i{font-size:.86em}.mm-go small{font-size:.78em;color:#5d6675;margin-top:.2em}.dark-mode .mm-go small{color:#a9b1be}" +
		".mm-a{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:.3em .4em}.mm-a button{min-width:54px;min-height:32px;border:0;border-radius:8px;background:rgba(127,140,160,.16);color:inherit;font:inherit;font-size:.8em;font-weight:600;cursor:pointer}.mm-a button[data-del]{background:none}.mm-none{padding:1.2em 1em;color:inherit;line-height:1.5}.mm-old{display:none!important}" +
		"#main-content .mm-send{display:flex;align-items:center;gap:.4em;overflow-x:auto;scrollbar-width:none;margin:.65em 0 .2em;padding:2px 0}.mm-send::-webkit-scrollbar{display:none}.mm-send>span{flex:none;font-size:.9em;font-weight:600;color:inherit;margin-right:.1em}.mm-send button{flex:none;min-height:38px;padding:.25em .85em;border-radius:999px;border:1.5px solid #4347c4;background:none;color:#3338ab;font:inherit;font-size:.9em;font-weight:700;cursor:pointer}.dark-mode .mm-send button{border-color:#8d92f0;color:#c3c7ff}.mm-send button:hover{background:rgba(67,71,196,.13)}#main-content .mm-send .mm-back{background:#4347c4;color:#fff;border-color:#4347c4}" +
		".mm-vars{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17em),1fr));gap:.35em 1.2em;margin:.5em 0 .1em}.mm-vars[hidden]{display:none}.mm-v{display:flex;align-items:center;gap:.5em}.mm-v label{font-weight:700;font-style:italic;color:inherit;margin:0;white-space:nowrap}.mm-v input[type=text]{width:5em;min-height:38px;padding:.2em .5em;border:1px solid #b9c0ca;border-radius:8px;background:#fff;color:#222;font:inherit;font-size:max(16px,1em)}.dark-mode .mm-v input[type=text]{background:#15171c;color:#eef1f5;border-color:#4a505c}.mm-v input[type=range]{flex:1;min-width:0;height:34px;accent-color:#4347c4}" +
		"#mm-twom{position:fixed;top:52px;z-index:2147483601;width:15em;padding:.4em 0;background:#fff;color:#222;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.35);font-size:16px}#mm-twom[hidden]{display:none}.dark-mode #mm-twom{background:#23262d;color:#e9ecf1}#mm-twom b{display:block;padding:.5em 1em;font-size:.88em;color:inherit}#mm-twom button{display:block;width:100%;min-height:40px;padding:.3em 1em;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}#mm-twom button:hover{background:rgba(127,140,160,.18)}" +
		"@media (max-width:639.9px){#mm-hist{width:100%;padding-bottom:0}}@media print{#mm-hist{display:none}}"; D.head.appendChild(st);
})();
