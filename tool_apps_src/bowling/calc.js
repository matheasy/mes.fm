/* MES Bowling: the score sheet, the scoring calculator, the step-by-step lessons and the quiz (window.BWCalc; needs MESBowl, no 3D) */
(function () {
	"use strict";
	if (typeof window === "undefined" || typeof document === "undefined" || !window.MESBowl) return;
	var B = window.MESBowl, C = window.BWCalc = {}, K, S, $, esc;
	/* ---------- the score sheet as a table ----------
	   players [{name, rolls}], o: {type, mode, turn, edit: {p, i}, pick: {p, f}, hot: [throw numbers with a bonus], tap: true} */
	C.sheet = function (players, o) {
		var h = '<table class="bw-sh"><thead><tr><th class="bw-nm">Player</th>', f; for (f = 1; f <= 10; f++) h += "<th" + (o.pick && o.pick.f === f - 1 ? ' class="is-pick"' : "") + ">" + f + "</th>"; h += '<th>Total</th></tr></thead><tbody>';
		players.forEach(function (P, pi) {
			var a = B.analyse(o.type, P.rolls, o.mode), nb = o.type === "ten" ? 2 : 3; h += "<tr" + (o.turn === pi ? ' class="is-turn"' : "") + '><th class="bw-nm" scope="row">' + (P.color ? '<i style="background:' + P.color + '"></i>' : "") + esc(P.name) + "</th>";
			for (f = 0; f < 10; f++) {
				var q = a.frames[f], m = q ? B.marks(o.type, q, f, o.mode) : [], n = f === 9 && o.mode !== "now" ? 3 : nb, on = o.turn === pi && a.cur && a.cur.f === f, bx = "";
				for (var b = 0; b < n; b++) {
					var k = b, txt = m[b] === undefined ? "" : m[b], id = q && m[b] !== undefined ? q.i + b : -1; if (f < 9 && q && q.strike && nb === 2) { txt = b === 1 ? "X" : ""; id = b === 1 ? q.i : -1; }
					var cl = (txt === "X" ? "is-x " : txt === "/" ? "is-s " : "") + (o.hot && id >= 0 && o.hot.indexOf(id) >= 0 ? "is-hot " : "") + (o.edit && o.edit.p === pi && o.edit.i === id && id >= 0 ? "is-edit " : "") + (on && a.cur.b === k ? "is-next" : "");
					bx += o.tap && id >= 0 ? '<button type="button" class="' + cl + '" data-p="' + pi + '" data-i="' + id + '" title="Change this throw">' + txt + "</button>" : '<span class="' + cl + '" data-r="' + id + '">' + txt + "</span>";
				}
				h += '<td class="' + (on ? "is-on " : "") + (o.pick && o.pick.p === pi && o.pick.f === f ? "is-pick" : "") + '" data-p="' + pi + '" data-f="' + f + '"><div class="bw-bx">' + bx + '</div><div class="bw-cum">' + (q && q.cum !== null ? q.cum : q && q.done ? "…" : "&nbsp;") + "</div></td>";
			}
			h += '<td class="bw-tot">' + a.total + "</td></tr>";
		});
		return h + "</tbody></table>";
	};
	/* the pins from above as SVG; down = mask of fallen pins */
	C.rack = function (t, down, o) {
		o = o || {}; var A = B.TYPES[t].at, k = 78, ys = A.map(function (p) { return p[1]; }), my = Math.max.apply(null, ys), r = t === "five" ? 17 : 13, W = 120, Ht = my * k * 1.05 + 2 * r + 10, F = B.TYPES[t].val, h = '<svg class="bw-rack" viewBox="0 0 ' + W + " " + Ht.toFixed(0) + '" role="group" aria-label="Pins">';
		A.forEach(function (p, i) { var x = 60 + p[0] * (t === "five" ? 92 : 102), y = r + 5 + (my - p[1]) * k * 1.05, d = !!(down & 1 << i), g = !!((o.gone || 0) & 1 << i); h += '<g class="bw-pin' + (d ? " is-down" : "") + (g ? " is-gone" : "") + '"' + (o.tap && !g ? ' role="button" tabindex="0" aria-pressed="' + d + '" aria-label="Pin ' + (t === "five" ? "worth " + F[i] : i + 1) + '"' : "") + ' data-pin="' + i + '"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r + '"/><text x="' + x.toFixed(1) + '" y="' + (y + 4.4).toFixed(1) + '">' + (t === "five" ? F[i] : i + 1) + "</text></g>"; });
		return h + "</svg>";
	};
	/* typeset one equation (falls back to plain text until MathJax is there) */
	C.tex = function (el, src, n) {
		el.setAttribute("data-src", src); el.textContent = "\\(" + src + "\\)"; var M = window.MathJax;
		if (M && M.typesetPromise && M.startup && M.startup.promise) M.startup.promise.then(function () { if (el.getAttribute("data-src") !== src) return; try { M.typesetClear([el]); } catch (e) { /* first time */ } el.textContent = "\\(" + src + "\\)"; return M.typesetPromise([el]); }).catch(function () { /* plain text stays */ });
		else { el.textContent = src.replace(/\\underbrace\{([^}]*)\}_\{\\text\{([^}]*)\}\}/g, "$1").replace(/\\(?:text|mathbf|boxed)\{([^}]*)\}/g, "$1").replace(/\\qquad|\\quad|\\,|\\;/g, "  ").replace(/\\times/g, "×").replace(/\\Rightarrow/g, "⇒").replace(/[{}\\]/g, ""); if ((n || 0) < 40) setTimeout(function () { if (el.isConnected && el.getAttribute("data-src") === src) C.tex(el, src, (n || 0) + 1); }, 400); }
	};
	function frameTex(t, rolls, f, mode) {
		var tm = B.terms(t, rolls, f, mode), a = B.analyse(t, rolls, mode), q = a.frames[f]; if (!q) return ""; var own = tm.filter(function (x) { return x.own; }).map(function (x) { return x.v; }), bon = tm.filter(function (x) { return x.bonus; }).map(function (x) { return x.v; }), P = B.TYPES[t].total;
		if (mode === "now" && (q.strike || q.spare)) return "\\text{Frame " + (f + 1) + "} = " + (q.strike ? "\\mathbf{30}\\quad\\text{(a strike is always 30)}" : "10 + " + q.r[0] + " = \\mathbf{" + q.score + "}");
		if (f === 9) return "\\text{Frame 10} = " + own.join(" + ") + (q.score !== null ? " = \\mathbf{" + q.score + "}" : " + \\text{?}");
		var left = (q.strike || q.spare) ? "\\underbrace{" + P + "}_{\\text{" + (q.strike ? "strike" : "spare") + "}}" : "\\underbrace{" + own.join(" + ") + "}_{\\text{pins}}", need = q.strike ? 2 : q.spare ? 1 : 0; while (bon.length < need) bon.push("\\text{?}");
		return "\\text{Frame " + (f + 1) + "} = " + left + (need ? " + \\underbrace{" + bon.join(" + ") + "}_{\\text{next " + (need === 2 ? "two throws" : "throw") + "}}" : "") + (q.score !== null ? " = \\mathbf{" + q.score + "}" : "");
	}
	function words(t, rolls, f, mode) {
		var a = B.analyse(t, rolls, mode), q = a.frames[f], P = B.TYPES[t].total; if (!q) return "Nothing thrown in this frame yet.";
		if (f === 9 && mode !== "now") return "The tenth frame: just add its throws. The extra throws after a strike or spare count once, they give no bonus again.";
		if (q.strike) return mode === "now" ? "A strike is worth 30, whatever comes next." : "A strike: " + P + " plus the points of the next two throws" + (q.score === null ? ". Those are not thrown yet, so the frame has to wait." : ".");
		if (q.spare) return mode === "now" ? "A spare: 10 plus the first throw of this same frame." : "A spare: " + P + " plus the points of the next throw" + (q.score === null ? ", which is still to come." : ".");
		if (q.clear) return "All pins are down, but it took three throws: " + P + " points without a bonus."; return q.done ? "An open frame: only the pins that fell." : "This frame is not finished.";
	}
	C.frameTex = frameTex; C.words = words;

	/* ---------- the calculator ---------- */
	C.init = function (kit) {
		K = kit; S = K.S; $ = K.$; esc = K.esc; var c = S.calc; if (!c || !c.pl || !c.pl.length) c = S.calc = { type: "ten", mode: "std", pl: [{ name: "Player 1", rolls: [] }], cur: 0, foul: {} };
		var down = 0, edit = null, pick = null, undo = [];
		// a game that came with the link: #g=ten.std.10-7-3_10-10
		function fromHash() { var m = /[#&]g=([a-z]+)\.(std|now)\.([0-9_-]*)(?:\.([^&]*))?/.exec(location.hash); if (!m || !B.TYPES[m[1]]) return false; var nm = (m[4] ? decodeURIComponent(m[4]).split("|") : []); c.type = m[1]; c.mode = m[1] === "ten" ? m[2] : "std"; c.pl = m[3].split("_").slice(0, 8).map(function (s, i) { var r = []; s.split("-").forEach(function (v) { if (v !== "" && B.legal(c.type, r, +v, c.mode)) r.push(+v); }); return { name: (nm[i] || "Player " + (i + 1)).slice(0, 20), rolls: r }; }); c.cur = 0; return true; }
		function link() { return "https://mes.fm/bowling#g=" + c.type + "." + c.mode + "." + c.pl.map(function (p) { return p.rolls.join("-"); }).join("_") + "." + encodeURIComponent(c.pl.map(function (p) { return p.name.replace(/[|.]/g, " "); }).join("|")).replace(/\./g, "%2E"); }
		function snap() { undo.push(JSON.stringify([c.pl, c.cur])); if (undo.length > 60) undo.shift(); }
		function A(p) { return B.analyse(c.type, c.pl[p === undefined ? c.cur : p].rolls, c.mode); }
		/* what stood before throw i of the current player */
		function before() { var r = c.pl[c.cur].rolls; return B.analyse(c.type, edit ? r.slice(0, edit.i) : r, c.mode).cur; }
		function put(v) {
			var P = c.pl[c.cur], r = P.rolls; if (edit) { var tail = r.slice(edit.i + 1), nr = r.slice(0, edit.i); if (!B.legal(c.type, nr, v, c.mode)) return; snap(); nr.push(v); var cut = 0; tail.forEach(function (x) { if (!cut && B.legal(c.type, nr, x, c.mode)) nr.push(x); else cut++; }); P.rolls = nr; edit = null; if (cut) K.toast(cut + (cut === 1 ? " later throw no longer fits and was" : " later throws no longer fit and were") + " removed."); }
			else {
				if (!B.legal(c.type, r, v, c.mode)) return; snap(); var f0 = A().cur.f; r.push(v); var a = A(); pick = { p: c.cur, f: f0 };
				if (c.pl.length > 1 && (a.over || a.cur.f > f0)) for (var i = 1; i <= c.pl.length; i++) { var n = (c.cur + i) % c.pl.length; if (!A(n).over) { c.cur = n; break; } }
			}
			down = 0; K.save(); draw();
		}
		function draw() {
			var P = c.pl[c.cur], a = A(), cur = before(), T = B.TYPES[c.type], up = cur ? cur.up : 0; $("ctype").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === c.type)); }); $("cmode").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === c.mode)); }); $("cmodew").hidden = c.type !== "ten";
			$("csheet").innerHTML = C.sheet(c.pl, { type: c.type, mode: c.mode, turn: c.cur, edit: edit && { p: c.cur, i: edit.i }, pick: pick, hot: pick && c.pl[pick.p] ? B.terms(c.type, c.pl[pick.p].rolls, pick.f, c.mode).filter(function (x) { return x.bonus; }).map(function (x) { return x.i; }) : null, tap: true }); C.follow($("csheet"));
			$("cwho").textContent = edit ? "Change throw " + (edit.b + 1) + " of frame " + (edit.f + 1) + ", " + P.name : cur ? P.name + ": frame " + (cur.f + 1) + ", throw " + (cur.b + 1) : P.name + ": the game is finished";
			// pins that fell earlier in this frame are only known when they were tapped; otherwise the numbers are enough
			var gone = goneMask(cur); $("crack").innerHTML = cur ? C.rack(c.type, down | (gone || 0), { tap: gone !== null, gone: gone || 0 }) : ""; $("crackn").textContent = !cur ? "" : gone === null ? "Use the numbers for this throw: the page does not know which pins fell before." : down ? B.pts(c.type, down) + (c.type === "five" ? " points" + (B.nameOf(c.type, down) ? " (" + B.nameOf(c.type, down) + ")" : "") : " pins") + ". Press Enter." : "Tap the pins that fell, or press a number.";
			var bt = "", vals = B.subsets(c.type).filter(function (v) { return cur && B.legal(c.type, edit ? P.rolls.slice(0, edit.i) : P.rolls, v, c.mode); }), first = cur && up === T.total; vals.forEach(function (v) { var x = v === up; bt += '<button type="button" class="bw-n' + (x ? " bw-n--all" : "") + '" data-v="' + v + '">' + (x ? (first ? "X" : cur.b === 1 || cur.f === 9 ? "/" : v) + "<small>" + (first ? "strike" : cur.b === 1 || (cur.f === 9 && T.balls === 2) ? "spare" : "all") + "</small>" : v === 0 ? "–<small>miss</small>" : v) + "</button>"; }); $("cnums").innerHTML = bt; $("center").hidden = !down; $("center").textContent = "Enter " + B.pts(c.type, down);
			$("cundo").disabled = !undo.length; $("ctotal").innerHTML = '<div class="tu-stat"><b>' + a.total + "</b><span>" + (a.over ? "final score" : "score so far") + '</span></div>' + (a.over ? "" : '<div class="tu-stat"><b>' + a.max + "</b><span>best still possible</span></div>") + stat(a);
			target(); var pk = pick && c.pl[pick.p] && B.analyse(c.type, c.pl[pick.p].rolls, c.mode).frames[pick.f]; $("cexp").hidden = !pk; if (pk) { $("cexpt").textContent = words(c.type, c.pl[pick.p].rolls, pick.f, c.mode); C.tex($("cexpm"), frameTex(c.type, c.pl[pick.p].rolls, pick.f, c.mode)); }
			$("cplayers").innerHTML = c.pl.map(function (p, i) { return '<span class="bw-pl' + (i === c.cur ? " is-on" : "") + '"><button type="button" class="bw-sel" data-sel="' + i + '" aria-pressed="' + (i === c.cur) + '" title="Enter throws for this player">' + (i + 1) + '</button><input class="tu-input" data-name="' + i + '" value="' + esc(p.name) + '" maxlength="20" aria-label="Name of player ' + (i + 1) + '">' + (c.pl.length > 1 ? '<button type="button" class="bw-x" data-del="' + i + '" aria-label="Remove ' + esc(p.name) + '">✕</button>' : "") + "</span>"; }).join("") + (c.pl.length < 8 ? '<button type="button" class="sp-vb" id="bw-cadd">+ Player</button>' : "");
			if (document.activeElement !== $("ctext")) $("ctext").value = text(P.rolls);
		}
		function stat(a) { var x = 0, s = 0, o = 0; a.frames.forEach(function (q) { if (q.strike) x++; else if (q.spare) s++; else if (q.done) o++; }); return '<div class="tu-stat"><b>' + x + "</b><span>strikes</span></div><div class=\"tu-stat\"><b>" + s + "</b><span>spares</span></div><div class=\"tu-stat\"><b>" + o + "</b><span>open frames</span></div>"; }
		function text(r) { var a = B.analyse(c.type, r, c.mode); return a.frames.map(function (q, i) { return B.marks(c.type, q, i, c.mode).join(c.type === "five" ? " " : ""); }).join(c.type === "five" ? " | " : " "); }
		var masks = {};
		function goneMask(cur) { if (!cur || cur.b === 0 || cur.up === B.TYPES[c.type].total) return 0; var P = c.pl[c.cur], n = edit ? edit.i : P.rolls.length, m = 0, k = n - 1, left = B.TYPES[c.type].total - cur.up; while (left > 0 && k >= 0) { var q = masks[key(c.cur, k)]; if (!q || q.v !== P.rolls[k]) return null; m |= q.m; left -= q.v; k--; } return m; }
		function key(p, i) { return p + ":" + i; }
		function target() { var t = parseInt($("cgoal").value, 10), el = $("cneed"); if (!(t > 0)) { el.textContent = ""; return; } var r = c.pl[c.cur].rolls, n = B.need(c.type, r, t, c.mode), nm = c.pl[c.cur].name; el.textContent = n.done ? nm + " already has " + t + "." : !n.ok ? t + " is out of reach: the best possible is " + n.max + "." : n.strikes === 0 && n.first ? "A clear with the next throw is enough." : n.strikes === 0 ? t + " is nearly there: any few pins will do." : (n.first ? "Clear the pins that stand, then " : "") + n.strikes + (n.strikes === 1 ? " strike" : " strikes in a row") + " would be enough, even with nothing after that."; }
		$("ctype").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === c.type) return; var any = c.pl.some(function (p) { return p.rolls.length; }); if (any && !confirm("Change the game? The scores on this sheet will be cleared.")) return; c.type = b.getAttribute("data-v"); if (c.type !== "ten") c.mode = "std"; c.pl.forEach(function (p) { p.rolls = []; }); clear(); });
		$("cmode").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === c.mode) return; c.mode = b.getAttribute("data-v"); c.pl.forEach(function (p) { var r = []; p.rolls.forEach(function (v) { if (B.legal(c.type, r, v, c.mode)) r.push(v); }); p.rolls = r; }); edit = null; pick = null; undo = []; K.save(); draw(); });
		function clear() { c.cur = 0; edit = null; pick = null; down = 0; undo = []; masks = {}; K.save(); draw(); }
		$("cnums").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) put(+b.getAttribute("data-v")); });
		function tap(e) { var g = e.target.closest("[data-pin]"); if (!g || g.classList.contains("is-gone") || !g.hasAttribute("tabindex")) return; if (e.type === "keydown") { if (e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); } var i = +g.getAttribute("data-pin"); down ^= 1 << i; draw(); var n = $("crack").querySelector('[data-pin="' + i + '"]'); if (n && e.type === "keydown") n.focus(); }
		$("crack").addEventListener("click", tap); $("crack").addEventListener("keydown", tap);
		$("center").addEventListener("click", function () { var v = B.pts(c.type, down), i = edit ? edit.i : c.pl[c.cur].rolls.length; masks[key(c.cur, i)] = { v: v, m: down }; put(v); });
		$("cundo").addEventListener("click", function () { if (edit) { edit = null; draw(); return; } var u = undo.pop(); if (!u) return; u = JSON.parse(u); c.pl = u[0]; c.cur = u[1]; down = 0; pick = null; K.save(); draw(); });
		$("cclear").addEventListener("click", function () { if (c.pl.some(function (p) { return p.rolls.length; })) { snap(); var u = undo; c.pl.forEach(function (p) { p.rolls = []; }); clear(); undo = u; draw(); K.toast("Sheet cleared. Undo brings it back."); } });
		$("csheet").addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"), td = e.target.closest("td[data-f]"); if (b) { var p = +b.getAttribute("data-p"), i = +b.getAttribute("data-i"), a = A(p), f = 0; a.frames.forEach(function (q, n) { if (q.i <= i) f = n; }); c.cur = p; edit = { i: i, f: f, b: i - a.frames[f].i }; pick = { p: p, f: f }; down = 0; draw(); } else if (td) { pick = { p: +td.getAttribute("data-p"), f: +td.getAttribute("data-f") }; draw(); } });
		$("cplayers").addEventListener("click", function (e) { var b; if (e.target.id === "bw-cadd") { c.pl.push({ name: "Player " + (c.pl.length + 1), rolls: [] }); K.save(); draw(); } else if ((b = e.target.closest("[data-sel]"))) { c.cur = +b.getAttribute("data-sel"); edit = null; down = 0; K.save(); draw(); } else if ((b = e.target.closest("[data-del]"))) { var i = +b.getAttribute("data-del"); if (c.pl[i].rolls.length && !confirm("Remove " + c.pl[i].name + " and the score?")) return; snap(); c.pl.splice(i, 1); c.cur = Math.min(c.cur, c.pl.length - 1); masks = {}; edit = null; pick = null; K.save(); draw(); } });
		$("cplayers").addEventListener("change", function (e) { var i = e.target.getAttribute("data-name"); if (i !== null) { c.pl[+i].name = e.target.value.trim() || "Player " + (+i + 1); K.save(); draw(); } });
		$("ctext").addEventListener("change", function () { var p = B.parse(c.type, this.value, c.mode); snap(); c.pl[c.cur].rolls = p.rolls; edit = null; pick = null; down = 0; K.save(); $("ctextm").textContent = p.bad === null ? "" : 'Stopped at "' + p.bad + '": that does not fit there.'; this.blur(); draw(); });
		$("cgoal").addEventListener("input", target); $("clink").addEventListener("click", function () { K.copy(link(), "Link to this score sheet copied."); });
		$("cshare").addEventListener("click", function () { C.share(c.type, c.pl[c.cur].name, c.pl[c.cur].rolls, c.mode, link()); });
		var hs = fromHash(); if (hs) K.save(); draw(); lesson(); quiz(); window.addEventListener("hashchange", function () { if (fromHash()) { clear(); K.show("calc"); } }); C.reload = function () { if (S.calc !== c) { c = S.calc; masks = {}; undo = []; edit = null; pick = null; down = 0; } draw(); }; return hs;
	};
	/* keep the frame that is played in sight (phones: the sheet scrolls sideways) */
	C.follow = function (box) { var t = box.querySelector(".is-turn .is-on") || null; if (t && box.scrollWidth > box.clientWidth + 4) box.scrollLeft = Math.max(0, t.offsetLeft - box.clientWidth / 2); };
	C.share = function (t, name, rolls, mode, nl) {
		var a = B.analyse(t, rolls, mode), x = a.frames.filter(function (q) { return q.strike; }).length, s = a.frames.filter(function (q) { return q.spare; }).length, T = B.TYPES[t]; if (!window.MESScoreShare) { K.copy(a.total + " in " + T.name + " bowling: https://mes.fm/bowling", "Score copied."); return; }
		MESScoreShare.open({ game: "bowling", name: "MES Bowling", accent: "#b0232f", icon: "/bowling/img/logo.png", tag: "bowling", url: "https://mes.fm/bowling", title: String(a.total), sub: T.name + (a.over ? ", full game" : ", so far") + (nl ? ", no path line" : ""), stats: [["Strikes", x], ["Spares", s], ["Best possible", T.max]], text: "🎳 " + a.total + " in " + T.name + " bowling with " + x + (x === 1 ? " strike" : " strikes") + " and " + s + (s === 1 ? " spare" : " spares") + (nl ? ", without the path line!" : "!"),
			board: { w: 5, h: 5, draw: function (g) { g.fillStyle = "#d8a765"; g.fillRect(0, 0, 5, 5); for (var i = 0; i < 13; i++) { g.fillStyle = i % 2 ? "#c9924e" : "#e2b87c"; g.fillRect(i * 0.385, 0, 0.385, 5); } T.at.forEach(function (p) { var X = 2.5 + p[0] * 3.6, Y = 2.7 - p[1] * 2.6; g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(X + 0.07, Y + 0.05, 0.3, 0.3, 0, 0, 7); g.fill(); g.fillStyle = "#fffdf6"; g.beginPath(); g.arc(X, Y, 0.29, 0, 7); g.fill(); g.strokeStyle = "#c9202b"; g.lineWidth = 0.07; g.beginPath(); g.arc(X, Y, 0.17, 0, 7); g.stroke(); }); g.fillStyle = "#b0232f"; g.beginPath(); g.arc(2.95, 4.05, 0.52, 0, 7); g.fill(); g.fillStyle = "#111"; [[2.85, 3.85], [3.05, 3.85], [2.95, 4.07]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 0.06, 0, 7); g.fill(); }); } } });
	};

	/* ---------- lessons: every step = the throws so far, the frame it is about and what to say ---------- */
	var L = {
		ten: { name: "Ten-pin", intro: "The game most people know. The example is the one from the MES video.", s: [
			["", 0, "The game", "Ten pins, ten frames. In every frame you have <b>two throws</b> to knock down all ten pins. Your score is the sum of the ten frames."],
			["X", 0, "Frame 1: a strike", "All ten pins fall with the first throw. That is a <b>strike</b>, written <b>X</b>. The frame is over at once. A strike is worth 10 <b>plus your next two throws</b>, so its score has to wait."],
			["X X", 0, "Frame 2: another strike", "The first of the two bonus throws is another 10. One more throw is needed before frame 1 can be written down."],
			["X X 7", 0, "Frame 3, first throw: 7", "Now frame 1 is complete: 10 for the strike, plus the next two throws, 10 and 7."],
			["X X 7/", 1, "Frame 3, second throw: the other 3", "All ten pins in two throws is a <b>spare</b>, written <b>/</b>. It also completes frame 2: 10 plus the next two throws, 7 and 3. Add it to frame 1: 27 + 20 = 47."],
			["X X 7/ 5", 2, "Frame 4, first throw: 5", "A spare is worth 10 <b>plus your next one throw</b>. So frame 3 is 10 + 5 = 15, and the running total is 62."],
			["X X 7/ 52", 3, "Frame 4, second throw: 2", "Three pins are left standing: an <b>open frame</b>. No bonus, only the 7 pins that fell. Total 69."],
			["X X 7/ 52 9- 8/ X 71 X XX7", 9, "Frame 10 is special", "A strike in the tenth frame gives <b>two extra throws</b>, a spare gives <b>one</b>. They only complete the tenth frame and are counted once: 10 + 10 + 7 = 27. The most you can get here is 30."],
			["XXXXXXXXXXXX", 9, "The perfect game", "Twelve strikes in a row: every frame is worth 10 + 10 + 10 = 30, and ten frames make <b>300</b>."] ] },
		five: { name: "Five-pin", intro: "The Canadian game with a small ball without holes, three throws a frame, and pins with different values.", s: [
			["", 0, "The game", "Five pins stand in a V. The head pin is worth <b>5</b>, the next two <b>3</b> each, the outside pins <b>2</b> each: together <b>15</b>. You have up to <b>three throws</b> in each of the ten frames."],
			["X", 0, "Frame 1: a strike", "All five pins with the first throw. A strike is worth 15 <b>plus your next two throws</b>."],
			["X 3", 0, "Frame 2, first throw: 3", "One of the 3-pins falls. That is the first bonus throw for frame 1."],
			["X 3 /", 0, "Frame 2, second throw: a spare", "The other pins, worth 12, fall with the second throw: a <b>spare</b>. Frame 1 is complete now: 15 + 3 + 12 = 30."],
			["X 3 / 5", 1, "Frame 3, first throw: 5", "Only the head pin falls. A spare is worth 15 <b>plus the next one throw</b>: 15 + 5 = 20, total 50."],
			["X 3 / 5 3 4", 2, "Frame 3: three throws", "5, 3 and then 4 (both 2-pins). A 3-pin is still standing, so the frame is worth just its points: 12. Total 62."],
			["X 3 / 5 3 4 8 5 2", 3, "Clearing with the third ball is no spare", "8, 5 and 2 make 15, but it took three throws. You get the <b>15 points and no bonus</b>."],
			["X 3 / 5 3 4 8 5 2 X 13 / 10 3 2 X 8 / X 5 /", 9, "Frame 10", "Always three throws. After a strike or spare the pins are set up again. The throws are simply added: 15 + 5 + 10 = 30."],
			["X X X X X X X X X X X X", 9, "The perfect game", "Every frame is worth 15 + 15 + 15 = 45. Ten frames: <b>450</b>."] ] },
		candle: { name: "Candlepin and duckpin", intro: "Small balls, three throws a frame, ten pins. Strikes and spares work as in ten-pin.", s: [
			["", 0, "The game", "Both games use a small ball you hold in your palm and give you <b>three throws</b> a frame. <b>Candlepins</b> are tall and thin, and the fallen ones <b>stay on the lane</b>: you may use them. <b>Duckpins</b> are short and fat, and fallen pins are cleared away."],
			["4", 0, "First throw: 4", "Four pins down, six to go."],
			["4 3", 0, "Second throw: 3", "Seven down. A spare is no longer possible: that needs all ten in two throws."],
			["4 3 3", 0, "Third throw: the last 3", "All ten, but with three throws: worth <b>10, without a bonus</b>. It is called a ten."],
			["4 3 3 5/", 1, "Frame 2: a spare", "All ten with two throws. It is worth 10 plus the next throw."],
			["4 3 3 5/ X", 1, "Frame 3: a strike", "Rare with these small balls. Frame 2 gets the bonus: 10 + 10 = 20. The strike itself waits for two throws."],
			["4 3 3 5/ X 423", 2, "Frame 4", "4 and 2 are the two bonus throws: 10 + 6 = 16."] ] },
		now: { name: "Current-frame", intro: "The simple ten-pin scoring used in some international events: no waiting for later throws.", s: [
			["", 0, "No bonus throws", "Every frame is complete on its own, so everybody can follow the score."],
			["X", 0, "A strike is 30", "Always, whatever you throw next."],
			["X 7/", 1, "A spare is 10 plus its first throw", "7 and then a spare: 10 + 7 = 17. The harder you hit with the first ball, the more the spare is worth."],
			["X 7/ 52", 2, "An open frame is just the pins", "5 + 2 = 7."],
			["X 7/ 52 XXXXXXX", 9, "No extra throws", "The tenth frame is a frame like all others. Ten strikes make 300."] ] }
	};
	function lesson() {
		var g = S.les && L[S.les] ? S.les : "ten", n = 0;
		function T0() { return g === "now" ? "ten" : g; } function M() { return g === "now" ? "now" : "std"; }
		function draw() {
			var l = L[g], s = l.s[n], r = B.parse(T0(), s[0], M()).rolls, a = B.analyse(T0(), r, M()); $("ltype").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === g)); }); $("lintro").textContent = l.intro;
			$("lt").textContent = s[2]; $("lx").innerHTML = s[3]; $("lsheet").innerHTML = C.sheet([{ name: "You", rolls: r }], { type: T0(), mode: M(), pick: r.length ? { p: 0, f: s[1] } : null, hot: r.length ? B.terms(T0(), r, s[1], M()).filter(function (x) { return x.bonus; }).map(function (x) { return x.i; }) : null });
			var v = r.length ? r[r.length - 1] : 0, eq = $("leq"); eq.hidden = !r.length; if (r.length) { var tx = frameTex(T0(), r, s[1], M()), q = a.frames[s[1]], pv = s[1] && a.frames[s[1] - 1].cum; if (q && q.cum !== null && s[1]) tx += "\\qquad \\text{total } " + pv + " + " + q.score + " = \\mathbf{" + q.cum + "}"; C.tex(eq, tx); }
			$("lpins").innerHTML = C.rack(T0(), pinsOf(T0(), r, a, M())); $("lcount").textContent = "Step " + (n + 1) + " of " + l.s.length; $("lprev").disabled = n === 0; $("lnext").disabled = n === l.s.length - 1; $("lnext").textContent = n === l.s.length - 1 ? "That is all!" : "Next ▶"; arrows(a.frames[s[1]], s[1]);
		}
		/* arrows from the bonus throws to the frame that gets them */
		function arrows(q, f) {
			var sv = $("larr"), box = $("lsheet"), h = ""; sv.innerHTML = ""; if (!q || !q.bonus.length) return; var o = box.getBoundingClientRect(), cell = box.querySelector('td[data-f="' + f + '"] .bw-cum'); if (!cell || !o.width) return; var c = cell.getBoundingClientRect(), W = box.scrollWidth; sv.setAttribute("viewBox", "0 0 " + W + " 34"); sv.style.width = W + "px"; $("larw").scrollLeft = box.scrollLeft; var x0 = c.left - o.left + c.width / 2 + box.scrollLeft;
			q.bonus.forEach(function (i, k) { var el = box.querySelector('[data-r="' + i + '"]'); if (!el) return; var r = el.getBoundingClientRect(), x = r.left - o.left + r.width / 2 + box.scrollLeft; h += '<path d="M' + x.toFixed(0) + " 2 C " + x.toFixed(0) + " " + (24 + k * 8) + ", " + (x0 + k * 5).toFixed(0) + " " + (24 + k * 8) + ", " + (x0 + k * 5).toFixed(0) + ' 7"/><path class="bw-ah" d="M' + (x0 + k * 5 - 5).toFixed(0) + " 10 l5 -8 l5 8z\"/>"; }); sv.innerHTML = h;
		}
		$("lsheet").addEventListener("scroll", function () { $("larw").scrollLeft = this.scrollLeft; });
		$("ltype").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { g = S.les = b.getAttribute("data-v"); n = 0; K.save(); draw(); } }); $("lprev").addEventListener("click", function () { if (n) { n--; draw(); } }); $("lnext").addEventListener("click", function () { if (n < L[g].s.length - 1) { n++; draw(); } }); window.addEventListener("resize", function () { if (!$("p-learn").hidden) draw(); });
		C.lesson = draw; C.lessons = L; C.goto = function (t, i) { g = t; n = i; draw(); }; draw();
	}
	/* a likely picture of the pins after the last throw: fill the wanted points with pins from the front */
	function pinsOf(t, r, a, mode) { if (!r.length) return 0; var T = B.TYPES[t], q = a.frames[a.frames.length - 1], up = T.total, pt = T.total; q.r.forEach(function (v) { up -= v; pt = up; if (up === 0) up = T.total; }); if (pt === 0) return B.full(t); var want = T.total - pt, m; for (m = 1; m < B.full(t); m++) if (B.pts(t, m) === want && (t !== "five" ? true : want !== 5 || m === 4)) return m; return 0; }

	/* ---------- quiz: score a random game ---------- */
	function quiz() {
		var g = "ten", rolls, f, ans, right = 0, asked = 0;
		function next() {
			g = S.les === "five" || S.les === "candle" ? S.les : "ten"; var a, n = 2 + Math.floor(Math.random() * 4); rolls = []; do { a = B.analyse(g, rolls); if (!a.over && a.frames.length >= n && a.frames[n - 1].cum !== null) break; if (a.over) break; var c = B.subsets(g).filter(function (v) { return v !== 0 && B.legal(g, rolls, v); }); rolls.push(Math.random() < 0.42 ? a.cur.up : c[Math.floor(Math.random() * c.length)]); } while (true); f = n - 1; ans = a.frames[f].cum; asked++;
			$("qsheet").innerHTML = C.sheet([{ name: "?", rolls: rolls }], { type: g, pick: { p: 0, f: f } }).replace(/<div class="bw-cum">[^<]*<\/div>/g, '<div class="bw-cum">?</div>').replace(/<td class="bw-tot">\d+/, '<td class="bw-tot">?'); $("qt").textContent = B.TYPES[g].name + ": what is the running total after frame " + (f + 1) + "?"; $("qin").value = ""; $("qm").textContent = ""; $("qeq").hidden = true;
		}
		function check() { var v = parseInt($("qin").value, 10); if (isNaN(v)) return; var good = v === ans, a = B.analyse(g, rolls); if (good) right++; $("qm").textContent = good ? "Right! ⭐ " + right + " so far." : "Not quite. It is " + ans + "."; $("qsheet").innerHTML = C.sheet([{ name: "", rolls: rolls }], { type: g, pick: { p: 0, f: f } }); $("qeq").hidden = false; C.tex($("qeq"), a.frames.slice(0, f + 1).map(function (q) { return q.score; }).join(" + ") + " = \\mathbf{" + ans + "}"); }
		$("qgo").addEventListener("click", check); $("qin").addEventListener("keydown", function (e) { if (e.key === "Enter") check(); }); $("qnext").addEventListener("click", next); next(); C.quiz = function () { return { ans: ans, rolls: rolls, f: f }; }; C.quizNext = next;
	}
})();
