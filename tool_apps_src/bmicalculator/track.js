/* MES BMI Tracker (2026-12-29): the weight / BMI diary under the BMI Calculator (English page) and the whole of mes.fm/bmi-tracker.
 * BMTrack.mount(host, api) draws it. api = { st: {kg, cm, units, scale, history, goal, hw}, save(), page: "calc" | "tracker" }.
 * The page keeps st in localStorage "mes-bmicalculator:v1" (shared with every language page). Pure parts (trend, CSV ...) are in lib.js.
 * Nothing leaves the device by itself. Copies elsewhere: CSV file, the site's cloud-files.js (OneDrive / Dropbox / Google Drive / a synced
 * folder) and hive-store.js (encrypted); these two load only when the person opens "Keep a copy", or when a cloud link was made before. */
(function () {
	"use strict";
	var CKEY = "mes-bmi-tracker:cloud", VKEY = "mes-bmi-tracker:view";
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function p2(n) { return (n < 10 ? "0" : "") + n; }
	function today() { var d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
	function nice(d, short) { var x = new Date(d + "T12:00:00"); return isNaN(x) ? d : x.toLocaleDateString("en", short ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }); }
	var GN = { under: "Underweight", normal: "Healthy", over: "Overweight", obese: "Obese" };
	var BANDS = { who: [18.5, 25, 30], asia: [18.5, 23, 27.5], india: [18, 23, 25] };

	function mount(host, api) {
		var st = api.st, V = { m: "b", r: "a", lb: null }, calMonth = null, editing = null, sel = null, busyOn = false, listeners = [];
		try { V = Object.assign(V, JSON.parse(localStorage.getItem(VKEY) || "{}") || {}); } catch (e) { /* ignore */ }
		function saveV() { try { localStorage.setItem(VKEY, JSON.stringify(V)); } catch (e) { /* ignore */ } }
		// the unit used for typing here: the calculator's choice, else pounds in the US / UK / Liberia / Myanmar style locales
		function lb() { return V.lb == null ? (st.units === "i" || (st.units !== "m" && /-(US|LR|MM|GB)$/i.test(navigator.language || ""))) : !!V.lb; }
		function w(kg, d) { return lb() ? BM.trim(BM.kgToLb(kg), 1) + " lb" : BM.trim(kg, d || 1) + " kg"; }
		function wnum(kg) { return BM.trim(lb() ? BM.kgToLb(kg) : kg, 1); }
		function hgt(cm) { var f = BM.cmToFtIn(cm); return lb() ? f.ft + " ft " + BM.trim(f.inch, 1) + " in" : BM.trim(cm, 1) + " cm"; }
		function list() { return BM.sortEntries(st.history); }
		function last() { var L = list(); return L[L.length - 1] || null; }
		function cat(b) { return BM.category(b, st.scale); }
		var q = function (s) { return host.querySelector(s); };

		host.classList.add("bt");
		host.innerHTML =
			'<div class="tu-card bt-add"><form class="bt-form" autocomplete="off">' +
			'<div class="bt-f"><label for="bt-date">Date</label><input id="bt-date" class="tu-input" type="date"></div>' +
			'<div class="bt-f"><label for="bt-w">Weight</label><div class="bt-wrow"><input id="bt-w" class="tu-input" type="text" inputmode="decimal" placeholder=""><span class="tu-seg bt-u" role="group" aria-label="Weight unit"><button type="button" data-lb="0">kg</button><button type="button" data-lb="1">lb</button></span></div></div>' +
			'<div class="bt-f bt-hbox"><label for="bt-cm">Height</label><div class="bt-wrow"><input id="bt-cm" class="tu-input" type="text" inputmode="decimal" aria-label="Height in cm" placeholder="cm"><input id="bt-ft" class="tu-input" type="text" inputmode="numeric" aria-label="Height, feet" placeholder="ft"><input id="bt-in" class="tu-input" type="text" inputmode="decimal" aria-label="Height, inches" placeholder="in"></div></div>' +
			'<div class="bt-f bt-nbox"><label for="bt-note">Note (optional)</label><input id="bt-note" class="tu-input" type="text" maxlength="60" placeholder="e.g. after holiday"></div>' +
			'<div class="bt-f bt-go"><button type="submit" class="tu-btn tu-btn--primary" id="bt-save">Add</button><button type="button" class="tu-btn tu-btn--ghost" id="bt-cancel" hidden>Cancel</button></div></form>' +
			'<p class="tu-note bt-live" id="bt-live" aria-live="polite"></p></div>' +
			'<div class="bt-body" id="bt-body"></div>' +
			'<div class="tu-card bt-keep"><div class="tu-label">Your diary, your copy</div><p class="tu-note bt-priv">🔒 Your weight stays in this browser. mes.fm never sees it. It goes somewhere else only if you save it there yourself. Clearing your browser data deletes it, so keep a copy.</p>' +
			'<div class="bm-btns"><button type="button" class="tu-btn tu-btn--ghost" data-k="csv">⬇ Save as CSV (Excel)</button><button type="button" class="tu-btn tu-btn--ghost" data-k="copy">Copy table</button><button type="button" class="tu-btn tu-btn--ghost" data-k="open">Open a CSV…</button>' + (api.link ? '<button type="button" class="tu-btn tu-btn--ghost" data-k="link" title="Anyone with the link can read your entries">Copy link with all entries</button>' : '') + '<button type="button" class="tu-btn tu-btn--ghost" data-k="more" aria-expanded="false" hidden>☁ OneDrive, Dropbox, Drive, Hive…</button></div>' +
			'<input type="file" id="bt-file" accept=".csv,.tsv,.txt,text/csv" hidden>' +
			'<div class="bt-more" id="bt-more" hidden></div></div>';

		var say = null;
		function toast(m, undo) {
			if (!say) { say = document.createElement("div"); say.className = "tu-toast bt-toast"; say.setAttribute("role", "status"); }
			var into = document.fullscreenElement || document.querySelector(".mes-pfill") || document.body; if (say.parentNode !== into) into.appendChild(say);
			say.textContent = m; if (undo) { var b = document.createElement("button"); b.type = "button"; b.textContent = "Undo"; b.onclick = function () { say.classList.remove("tu-toast--show"); undo(); }; say.appendChild(b); }
			say.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { say.classList.remove("tu-toast--show"); }, undo ? 7000 : 2600);
		}
		function changed() { q(".bt-priv").classList.toggle("bt-warn", api.save() === false); if (q(".bt-priv").classList.contains("bt-warn")) toast("This browser does not allow saving. Save a CSV before you leave."); render(); listeners.forEach(function (f) { f(); }); }
		function setHistory(h, msg) { var snap = st.history.slice(); st.history = BM.sortEntries(h); changed(); if (msg) toast(msg, function () { st.history = snap; changed(); }); }

		/* ---------- add / change an entry ---------- */
		function readForm() {
			var v = BM.num(q("#bt-w").value), kg = v > 0 ? (lb() ? BM.lbToKg(v) : v) : null, cm = lb() ? BM.ftInToCm(BM.num(q("#bt-ft").value), BM.num(q("#bt-in").value)) : BM.num(q("#bt-cm").value);
			return { kg: kg, cm: cm > 0 ? cm : null, d: q("#bt-date").value, n: q("#bt-note").value };
		}
		function units() {
			var L = lb(); [].forEach.call(host.querySelectorAll(".bt-u button"), function (b) { b.setAttribute("aria-pressed", String((b.dataset.lb === "1") === L)); });
			q("#bt-cm").hidden = L; q("#bt-ft").hidden = q("#bt-in").hidden = !L; q("#bt-w").placeholder = L ? "e.g. 165" : "e.g. 75";
		}
		function putHeight(cm) { cm = BM.num(cm); q("#bt-cm").value = cm > 0 ? BM.trim(cm, 1) : ""; var f = cm > 0 ? BM.cmToFtIn(cm) : null; q("#bt-ft").value = f ? f.ft : ""; q("#bt-in").value = f ? BM.trim(f.inch, 1) : ""; }
		function resetForm(keepDate) {
			editing = null; q("#bt-save").textContent = "Add"; q("#bt-cancel").hidden = true; if (!keepDate) q("#bt-date").value = today(); q("#bt-date").max = today(); q("#bt-w").value = ""; q("#bt-note").value = "";
			var e = last(); putHeight((e && e.cm) || st.cm); live();
		}
		function live() {
			var f = readForm(), b = BM.bmi(f.kg, f.cm), e = last(), t = "";
			if (b != null) { var g = cat(b); t = 'BMI <b>' + BM.fix(b, 1) + '</b> · <span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span>"; if (e && !editing && f.kg) { var df = f.kg - e.kg; if (Math.abs(df) >= 0.05) t += " · " + w(Math.abs(df)) + (df > 0 ? " more" : " less") + " than on " + nice(e.d, 1); } }
			else t = f.cm ? "Type today's weight and press Add." : "Type your weight and your height once. After that only the weight.";
			q("#bt-live").innerHTML = t;
		}
		function startEdit(e) {
			editing = e; q("#bt-date").value = e.d; q("#bt-w").value = wnum(e.kg); putHeight(e.cm); q("#bt-note").value = e.n || ""; q("#bt-save").textContent = "Save change"; q("#bt-cancel").hidden = false; live();
			q(".bt-add").scrollIntoView({ behavior: "smooth", block: "nearest" }); q("#bt-w").focus({ preventScroll: true });
		}
		q(".bt-form").addEventListener("submit", function (ev) {
			ev.preventDefault(); var f = readForm();
			if (!f.kg) { toast("Type your weight first."); q("#bt-w").focus(); return; }
			if (!f.cm) { toast("Type your height once."); q(lb() ? "#bt-ft" : "#bt-cm").focus(); return; }
			var e = BM.cleanEntry(f); if (!e) { toast(f.d ? "Check the weight and the height." : "Pick a date."); return; }
			var old = editing, same = st.history.filter(function (x) { return x !== old && x.d === e.d && x.n === e.n; })[0];
			var h = st.history.filter(function (x) { return x !== old && x !== same; }).concat([e]);
			st.cm = String(e.cm); if (!st.kg || !old) { var L = BM.sortEntries(h); st.kg = String(L[L.length - 1].kg); }
			sel = e.d; calMonth = e.d.slice(0, 7);
			setHistory(h, (old ? "Changed: " : same ? "Replaced " + nice(e.d, 1) + ": " : "Saved: ") + w(e.kg) + ", BMI " + BM.fix(BM.bmi(e.kg, e.cm), 1)); resetForm();
			if (api.onEntry) api.onEntry(e);
		});
		q("#bt-cancel").onclick = function () { resetForm(); };
		["#bt-w", "#bt-cm", "#bt-ft", "#bt-in"].forEach(function (i) { q(i).addEventListener("input", live); });
		q(".bt-u").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; var f = readForm(); V.lb = b.dataset.lb === "1"; saveV(); units(); if (f.kg) q("#bt-w").value = wnum(f.kg); if (f.cm) putHeight(f.cm); live(); render(); });

		/* ---------- everything below the form ---------- */
		function tile(l, v, s, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + (s || "&nbsp;") + "</div></div>"; }
		function sign(kg) { return Math.abs(kg) < 0.05 ? "0" : (kg > 0 ? "+" : "−") + w(Math.abs(kg)); }
		function render() {
			var L = list(), box = q("#bt-body");
			q('[data-k="csv"]').disabled = q('[data-k="copy"]').disabled = !L.length; if (q('[data-k="link"]')) q('[data-k="link"]').disabled = !L.length;
			if (!L.length) {
				box.innerHTML = '<div class="tu-card tu-card--tint bt-start"><b>Start with today\'s weight.</b> From the second entry on you see your line over time here, in the BMI colours, with a calendar and your goal. <button type="button" class="tu-chip" data-demo>See an example</button></div>'; return;
			}
			var a = L[0], z = L[L.length - 1], bz = BM.bmi(z.kg, z.cm), c = cat(bz), t = BM.trend(L), G = goalKg(z.cm), h = "";
			h += '<div class="tu-stats bt-stats">' + tile("Latest BMI", BM.fix(bz, 1), '<span class="bt-tag bt-tag--' + c.group + '">' + esc(c.name) + "</span> · " + nice(z.d), "tu-stat--hero") + tile("Weight", w(z.kg), L.length > 1 ? sign(z.kg - L[L.length - 2].kg) + " since the entry before" : hgt(z.cm)) +
				(L.length > 1 ? tile("Since the start", sign(z.kg - a.kg), "BMI " + BM.fix(BM.bmi(a.kg, a.cm), 1) + " → " + BM.fix(bz, 1) + ", from " + nice(a.d)) : "") +
				(t ? tile("Trend", Math.abs(t.perWeek) < 0.03 ? "steady" : (t.perWeek > 0 ? "+" : "−") + BM.trim(Math.abs(lb() ? BM.kgToLb(t.perWeek) : t.perWeek), 2) + (lb() ? " lb" : " kg"), Math.abs(t.perWeek) < 0.03 ? "over the last weeks" : "a week, over the last weeks") : "") + "</div>";
			h += '<div class="tu-card bt-chartcard"><div class="bt-bar"><span class="tu-seg" role="group" aria-label="Show"><button type="button" data-m="b" aria-pressed="' + (V.m === "b") + '">BMI</button><button type="button" data-m="w" aria-pressed="' + (V.m === "w") + '">Weight</button></span>' +
				'<span class="tu-seg" role="group" aria-label="Time">' + [["1", "1 month"], ["3", "3 months"], ["12", "1 year"], ["a", "All"]].map(function (r) { return '<button type="button" data-r="' + r[0] + '" aria-pressed="' + (V.r === r[0]) + '">' + r[1] + "</button>"; }).join("") + "</span></div>" +
				'<div class="bt-read" id="bt-read" aria-live="polite"></div><div class="bt-chart" id="bt-chart"></div></div>';
			h += '<div class="bt-two"><div class="tu-card bt-goal" id="bt-goal"></div><div class="tu-card bt-cal" id="bt-cal"></div></div>';
			h += '<div class="tu-card bt-listcard"><details' + (V.lo === 0 ? "" : " open") + ' id="bt-det"><summary>All entries (' + L.length + ')</summary><div class="tu-table-wrap bt-tw"><table class="tu-table" id="bt-table"><thead><tr><th>Date</th><th>Weight</th><th>Change</th><th>BMI</th><th>Category</th><th>Note</th><th></th></tr></thead><tbody>' +
				L.map(function (e, i) { var b = BM.bmi(e.kg, e.cm), g = cat(b); return '<tr data-i="' + st.history.indexOf(e) + '"' + (e.d === sel ? ' class="is-sel"' : "") + "><td>" + nice(e.d) + "</td><td>" + w(e.kg) + "</td><td>" + (i ? sign(e.kg - L[i - 1].kg) : "") + "</td><td>" + BM.fix(b, 1) + '</td><td><span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span></td><td>" + esc(e.n) + '</td><td class="bt-acts"><button type="button" data-a="edit" title="Change this entry" aria-label="Change the entry of ' + nice(e.d) + '">✎</button><button type="button" data-a="del" title="Delete this entry" aria-label="Delete the entry of ' + nice(e.d) + '">✕</button></td></tr>'; }).reverse().join("") + "</tbody></table></div></details></div>";
			box.innerHTML = h; goal(); chart(); cal();
			q("#bt-det").addEventListener("toggle", function () { V.lo = this.open ? 1 : 0; saveV(); });
		}
		q("#bt-body").addEventListener("click", function (ev) {
			var b = ev.target.closest("button"), t = ev.target;
			if (b && b.hasAttribute("data-demo")) { demo(); return; }
			if (b && b.dataset.m) { V.m = b.dataset.m; saveV(); render(); return; }
			if (b && b.dataset.r) { V.r = b.dataset.r; saveV(); render(); return; }
			if (b && b.dataset.mv) { var y = +calMonth.slice(0, 4), m = +calMonth.slice(5) - 1 + +b.dataset.mv, d = new Date(y, m, 1); calMonth = d.getFullYear() + "-" + p2(d.getMonth() + 1); cal(); return; }
			if (b && b.dataset.d) { pickDay(b.dataset.d); return; }
			if (b && b.dataset.a) { var e = st.history[+b.closest("tr").dataset.i]; if (!e) return; if (b.dataset.a === "edit") startEdit(e); else { if (editing === e) resetForm(); setHistory(st.history.filter(function (x) { return x !== e; }), "Deleted " + nice(e.d) + "."); } return; }
			if (b && b.dataset.g) { if (b.dataset.g === "clear") { st.goal = null; changed(); } else { var z = last(); st.goal = { bmi: +b.dataset.g }; if (z) changed(); } }
		});
		function pickDay(d) {
			sel = d; var e = list().filter(function (x) { return x.d === d; }).pop();
			if (e) { chart(); cal(); readout(e); [].forEach.call(host.querySelectorAll("#bt-table tr[data-i]"), function (r) { r.classList.toggle("is-sel", st.history[+r.dataset.i].d === d); }); }
			else if (d <= today()) { resetForm(true); q("#bt-date").value = d; cal(); live(); q("#bt-w").focus(); }
		}

		/* ---------- goal: a BMI (so it follows a change of height), set as a weight or with the slider ---------- */
		function goalKg(cm) { return st.goal && st.goal.bmi > 0 ? BM.weightAt(st.goal.bmi, cm) : null; }
		function goal() {
			var z = last(), g = q("#bt-goal"), R = BM.healthyRange(z.cm, st.scale), G = goalKg(z.cm), L = list();
			var h = '<div class="tu-label">Goal</div>', b0 = G ? st.goal.bmi : BM.bmi(z.kg, z.cm), cut = BANDS[st.scale] || BANDS.who, P = function (b) { return Math.max(0, Math.min(100, (b - 16) / 24 * 100)).toFixed(1) + "%"; };
			h += '<p class="bt-gl">' + (G ? "<b>" + w(G) + "</b> · BMI " + BM.fix(st.goal.bmi, 1) : "Move the slider, or type a weight.") + "</p>" +
				'<input type="range" class="bt-gs" min="16" max="40" step="0.1" value="' + Math.max(16, Math.min(40, b0)).toFixed(1) + '" aria-label="Goal BMI" style="background:linear-gradient(90deg,#f0c75e ' + P(cut[0]) + ",#5cb87a " + P(cut[0]) + ",#5cb87a " + P(cut[1]) + ",#ee9a4d " + P(cut[1]) + ",#ee9a4d " + P(cut[2]) + ",#e0605a " + P(cut[2]) + ')">' +
				'<div class="bt-grow"><label>Goal weight <input class="tu-input bt-gw" type="text" inputmode="decimal" value="' + (G ? wnum(G) : "") + '" placeholder="' + wnum((R.lo + R.hi) / 2) + '"> ' + (lb() ? "lb" : "kg") + "</label>" + (G ? '<button type="button" class="tu-chip" data-g="clear">Remove goal</button>' : "") + "</div>";
			h += '<div id="bt-gout">' + goalText(z, G, L, R) + '</div><p class="tu-note">Healthy for ' + hgt(z.cm) + ": " + w(R.lo) + " to " + w(R.hi) + ".</p>";
			g.innerHTML = h;
			var s = g.querySelector(".bt-gs"), wi = g.querySelector(".bt-gw");
			s.addEventListener("input", function () { st.goal = { bmi: +s.value }; var k = goalKg(z.cm); g.querySelector(".bt-gl").innerHTML = "<b>" + w(k) + "</b> · BMI " + BM.fix(st.goal.bmi, 1); wi.value = wnum(k); g.querySelector("#bt-gout").innerHTML = goalText(z, k, L, R); chart(); });
			s.addEventListener("change", changed);
			wi.addEventListener("change", function () { var v = BM.num(wi.value); if (!(v > 0)) st.goal = null; else { var b = BM.bmi(lb() ? BM.lbToKg(v) : v, z.cm); if (b < 10 || b > 80) { toast("That goal does not fit your height."); goal(); return; } st.goal = { bmi: Math.round(b * 100) / 100 }; } changed(); });
		}
		function goalText(z, G, L, R) {
			if (!G) return "";
			var left = G - z.kg, a = L[0], h = "", full = G - a.kg, done = Math.abs(full) < 0.05 ? 1 : Math.max(0, Math.min(1, (z.kg - a.kg) / full));
			if (L.length > 1 && Math.abs(full) >= 0.05) h += '<div class="bt-prog" role="img" aria-label="' + Math.round(done * 100) + ' percent of the way"><i style="width:' + (done * 100).toFixed(1) + '%"></i></div>';
			h += "<p>" + (Math.abs(left) < 0.25 || done >= 1 ? "🎉 You are at your goal." : "<b>" + w(Math.abs(left)) + "</b> to " + (left < 0 ? "lose" : "gain") + (L.length > 1 && done > 0 ? " · " + Math.round(done * 100) + "% of the way" : "") + ".");
			var e = done < 1 && Math.abs(left) >= 0.25 ? BM.eta(L, G) : null; if (e) h += " At the pace of the last weeks: around <b>" + nice(e) + "</b>.";
			h += "</p>"; var b = BM.bmi(G, z.cm);
			if (b < BM.SCALES[st.scale].cuts.filter(function (c) { return c[2] === "under"; }).pop()[0]) h += '<p class="bt-warn">⚠ This goal is under the healthy range. Please talk to a doctor before you aim for it.</p>';
			return h;
		}

		/* ---------- chart: entries as dots, a line through the 7-day averages, category colours behind, goal as a dashed line ---------- */
		var C = null;
		function chart() {
			var box = q("#bt-chart"); if (!box) return; var all = list(), end = BM.dayNo(all[all.length - 1].d), L = V.r === "a" ? all : all.filter(function (e) { return BM.dayNo(e.d) >= end - +V.r * 30.5; });
			var bm = V.m === "b", W = Math.max(300, Math.min(1000, box.clientWidth || 640)), H = W < 480 ? 250 : 290, l = 42, r = 12, t = 12, b = 26, cm = all[all.length - 1].cm;
			var val = function (kg, h) { return bm ? BM.bmi(kg, h || cm) : lb() ? BM.kgToLb(kg) : kg; }, back = function (B) { return bm ? B : val(BM.weightAt(B, cm)); };
			var vs = L.map(function (e) { return val(e.kg, e.cm); }), G = st.goal && st.goal.bmi ? back(st.goal.bmi) : null, lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (G != null) { lo = Math.min(lo, G); hi = Math.max(hi, G); }
			var pad = Math.max((hi - lo) * 0.12, back(1) * 0.6); lo -= pad; hi += pad;
			var x0 = BM.dayNo(L[0].d), x1 = BM.dayNo(L[L.length - 1].d); if (x1 === x0) { x0 -= 3; x1 += 3; }
			var X = function (n) { return l + (n - x0) / (x1 - x0) * (W - l - r); }, Y = function (v) { return t + (hi - v) / (hi - lo) * (H - t - b); }, f1 = function (v) { return v.toFixed(1); };
			var cuts = (BANDS[st.scale] || BANDS.who).map(back), ed = [-1e9].concat(cuts, [1e9]), g = ["under", "normal", "over", "obese"], s = "";
			for (var i = 0; i < 4; i++) { var y0 = Math.max(lo, ed[i]), y1 = Math.min(hi, ed[i + 1]); if (y1 > y0) { s += '<rect class="bm-cb bm-cb--' + g[i] + '" x="' + l + '" y="' + f1(Y(y1)) + '" width="' + (W - l - r) + '" height="' + f1(Y(y0) - Y(y1)) + '"/>'; if (Y(y0) - Y(y1) > 20) s += '<text class="bt-bl" x="' + (W - r - 6) + '" y="' + f1(Y(y1) + 14) + '" text-anchor="end">' + GN[g[i]] + "</text>"; } }
			var span = hi - lo, stp = [0.5, 1, 2, 5, 10, 20, 50].filter(function (x) { return span / x <= 6; })[0] || 100;
			for (var k = Math.ceil(lo / stp) * stp; k <= hi; k += stp) s += '<line class="bm-gl" x1="' + l + '" x2="' + (W - r) + '" y1="' + f1(Y(k)) + '" y2="' + f1(Y(k)) + '"/><text class="bm-ct" x="' + (l - 6) + '" y="' + f1(Y(k) + 4) + '" text-anchor="end">' + BM.trim(k, 1) + "</text>";
			if (G != null) s += '<line class="bt-goalline" x1="' + l + '" x2="' + (W - r) + '" y1="' + f1(Y(G)) + '" y2="' + f1(Y(G)) + '"/><text class="bt-goalt" x="' + (l + 6) + '" y="' + f1(Y(G) - 5) + '">Goal ' + (bm ? BM.fix(G, 1) : BM.trim(G, 1)) + "</text>";
			if (L.length > 4) { var sm = BM.smooth(all).filter(function (e, i) { return L.indexOf(all[i]) >= 0; }); s += '<polyline class="bm-line" points="' + sm.map(function (e, i) { return f1(X(BM.dayNo(e.d))) + "," + f1(Y(val(e.kg, L[i].cm))); }).join(" ") + '"/>'; }
			else if (L.length > 1) s += '<polyline class="bm-line" points="' + L.map(function (e, i) { return f1(X(BM.dayNo(e.d))) + "," + f1(Y(vs[i])); }).join(" ") + '"/>';
			L.forEach(function (e, i) { s += '<circle class="bm-dot' + (e.d === sel ? " is-sel" : "") + '" cx="' + f1(X(BM.dayNo(e.d))) + '" cy="' + f1(Y(vs[i])) + '" r="' + (e.d === sel ? 7 : L.length > 60 ? 3 : 4.5) + '"/>'; });
			s += '<text class="bm-ct" x="' + l + '" y="' + (H - 7) + '">' + nice(BM.isoDay(x0)) + '</text><text class="bm-ct" x="' + (W - r) + '" y="' + (H - 7) + '" text-anchor="end">' + nice(BM.isoDay(x1)) + "</text>";
			box.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + (bm ? "BMI" : "Weight") + " from " + nice(L[0].d) + " to " + nice(L[L.length - 1].d) + ", " + L.length + ' entries">' + s + "</svg>";
			C = { L: L, X: X, W: W }; readout(L.filter(function (e) { return e.d === sel; }).pop() || L[L.length - 1]);
		}
		function readout(e) { var o = q("#bt-read"); if (!o || !e) return; var b = BM.bmi(e.kg, e.cm), g = cat(b); o.innerHTML = "<b>" + nice(e.d) + "</b> · " + w(e.kg) + " · BMI <b>" + BM.fix(b, 1) + '</b> <span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span>" + (e.n ? " · " + esc(e.n) : ""); }
		function near(ev) { var svg = q("#bt-chart svg"); if (!svg || !C) return null; var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * C.W, best = null, bd = 1e9; C.L.forEach(function (e) { var d = Math.abs(C.X(BM.dayNo(e.d)) - x); if (d < bd) { bd = d; best = e; } }); return best; }
		q("#bt-body").addEventListener("pointermove", function (ev) { if (!ev.target.closest || !ev.target.closest("#bt-chart")) return; var e = near(ev); if (e) readout(e); });
		q("#bt-body").addEventListener("click", function (ev) { if (ev.target.closest("#bt-chart")) { var e = near(ev); if (e) { calMonth = e.d.slice(0, 7); pickDay(e.d); } } });

		/* ---------- calendar: every entry in its category colour; an empty day starts an entry for that day ---------- */
		function cal() {
			var box = q("#bt-cal"); if (!box) return; if (!calMonth) calMonth = last().d.slice(0, 7);
			var y = +calMonth.slice(0, 4), m = +calMonth.slice(5) - 1, n = new Date(y, m + 1, 0).getDate(), first = new Date(y, m, 1).getDay(), by = {}, now = today(), wk = 0;
			try { var lc = new Intl.Locale(navigator.language), wi = lc.getWeekInfo ? lc.getWeekInfo() : lc.weekInfo; wk = wi && wi.firstDay ? wi.firstDay % 7 : 0; } catch (e) { wk = 0; }
			list().forEach(function (e) { by[e.d] = e; });
			var h = '<div class="bt-calhead"><button type="button" class="tu-chip" data-mv="-1" aria-label="Month before">‹</button><b>' + new Date(y, m, 1).toLocaleDateString("en", { month: "long", year: "numeric" }) + '</b><button type="button" class="tu-chip" data-mv="1" aria-label="Next month"' + (calMonth >= now.slice(0, 7) ? " disabled" : "") + '>›</button></div><div class="bt-days">';
			for (var i = 0; i < 7; i++) h += "<span>" + ["S", "M", "T", "W", "T", "F", "S"][(i + wk) % 7] + "</span>";
			for (i = 0; i < (first - wk + 7) % 7; i++) h += "<i></i>";
			for (var d = 1; d <= n; d++) { var iso = calMonth + "-" + p2(d), e = by[iso], g = e ? cat(BM.bmi(e.kg, e.cm)).group : ""; h += '<button type="button" data-d="' + iso + '" class="' + (e ? "bt-has bt-has--" + g : "") + (iso === now ? " is-now" : "") + (iso === sel ? " is-sel" : "") + '"' + (iso > now ? " disabled" : "") + ' aria-label="' + nice(iso) + (e ? ", BMI " + BM.fix(BM.bmi(e.kg, e.cm), 1) : ", no entry: add one") + '"><b>' + d + "</b>" + (e ? "<small>" + (V.m === "w" ? BM.trim(lb() ? BM.kgToLb(e.kg) : e.kg, 0) : BM.fix(BM.bmi(e.kg, e.cm), 1)) + "</small>" : "") + "</button>"; }
			box.innerHTML = h + "</div>";
		}

		/* ---------- an example (never saved) ---------- */
		function demo() {
			var L = [], n = BM.dayNo(today()), kg = 84; for (var i = 98; i >= 0; i -= 3) { kg = 84 - (98 - i) * 0.055 + Math.sin(i * 1.7) * 0.55; L.push({ d: BM.isoDay(n - i), kg: Math.round(kg * 10) / 10, cm: 175, n: i === 98 ? "start" : "" }); }
			var real = { h: st.history, g: st.goal }; st.history = L; st.goal = { bmi: 24 }; calMonth = null; sel = null; render();
			var bar = document.createElement("div"); bar.className = "tu-card tu-card--tint bt-demo"; bar.innerHTML = '<b>This is an example.</b> Nothing is saved. <button type="button" class="tu-btn tu-btn--primary">Start my own</button>';
			var end = function () { st.history = real.h; st.goal = real.g; calMonth = null; sel = null; demoOff = null; render(); };
			q("#bt-body").insertBefore(bar, q("#bt-body").firstChild); bar.querySelector("button").onclick = function () { end(); q("#bt-w").focus(); };
			demoOff = end;
		}
		var demoOff = null;      // any real action first puts the real (empty) diary back
		host.addEventListener("submit", function () { if (demoOff) demoOff(); }, true);
		host.addEventListener("click", function (ev) { if (!demoOff) return; var b = ev.target.closest("button, .bt-keep, #bt-goal"); if (b && !b.closest(".bt-demo") && !b.closest(".bt-form") && !b.dataset.m && !b.dataset.r && !b.dataset.mv && !b.dataset.d) { ev.stopPropagation(); ev.preventDefault(); toast("That was the example. Add your first weight above."); demoOff(); } }, true);
		["input", "change"].forEach(function (n) { host.addEventListener(n, function (ev) { if (demoOff && ev.target.closest("#bt-goal")) { ev.stopPropagation(); demoOff(); } }, true); });

		/* ---------- copies: CSV ---------- */
		function readText(t, name) {
			var R = BM.parseCsv(t, { unit: lb() ? "lb" : "kg", cm: BM.num(st.cm) || (last() || {}).cm, dayFirst: !/-(US|CA|PH)$/i.test(navigator.language || "-US") });
			if (!R.entries.length) { toast(!BM.num(st.cm) && !last() && !/height/i.test(t.split("\n")[0]) ? "Type your height above first: the file has none." : "No dates and weights found in " + (name || "that file") + ". It needs a Date and a Weight column."); return 0; }
			var before = st.history.length, m = BM.mergeEntries(st.history, R.entries); if (!BM.num(st.cm)) st.cm = String(m[m.length - 1].cm); if (!BM.num(st.kg)) st.kg = String(m[m.length - 1].kg); calMonth = null;
			setHistory(m, (m.length - before) + (m.length - before === 1 ? " new entry" : " new entries") + " added" + (R.skipped ? ", " + R.skipped + " lines skipped" : "") + "."); resetForm(); return R.entries.length;
		}
		function down(name, text) {
			var b = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
			if (window.MESAppSave) return window.MESAppSave(b, name);
			var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
		}
		function copy(t) { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(function () { toast("Table copied. Paste it into Excel or Google Sheets."); }, function () { toast("Copy failed."); }); toast("Copy failed."); }
		if (window.Capacitor && !window.MESAppSave) q('[data-k="csv"]').hidden = true;      // an app without a save plugin: copy instead
		var web = !window.Capacitor && location.protocol !== "file:" && !window.MESDeskBridge; q('[data-k="more"]').hidden = !web;
		q(".bt-keep").addEventListener("click", function (ev) {
			var b = ev.target.closest("[data-k]"); if (!b) return; var k = b.dataset.k;
			if (k === "csv") down("bmi-tracker-" + today() + ".csv", BM.toCsv(st.history));
			else if (k === "copy") copy(BM.toCsv(st.history).replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, "\t"));
			else if (k === "link") api.link(b);
			else if (k === "open") q("#bt-file").click();
			else if (k === "more") { var m = q("#bt-more"), on = m.hidden; m.hidden = !on; b.setAttribute("aria-expanded", String(on)); if (on) more(); }
		});
		q("#bt-file").addEventListener("change", function () { var f = this.files[0], me = this; if (!f) return; f.text().then(function (t) { readText(t, f.name); me.value = ""; }); });
		host.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
		host.addEventListener("drop", function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (demoOff) demoOff(); f.text().then(function (t) { readText(t, f.name); }); });

		/* ---------- copies: cloud file and Hive (the site's shared code, loaded on demand) ---------- */
		function load(src) { return new Promise(function (ok, no) { if (document.querySelector('script[data-bt="' + src + '"]')) return ok(); var s = document.createElement("script"); s.src = src; s.setAttribute("data-bt", src); s.onload = function () { ok(); }; s.onerror = function () { s.remove(); no(new Error("Could not load. Check your connection and try again.")); }; document.head.appendChild(s); }); }
		var moreP = null, cloud = null, cdoc = { name: "" }, csig = null;
		function sig() { return JSON.stringify(st.history); }
		function more() {
			var m = q("#bt-more"); if (moreP) return moreP;
			m.innerHTML = '<div class="bt-cloud"><div class="tu-label">☁ A file in your own cloud</div><p class="tu-note">Keeps one CSV file up to date in your OneDrive, Dropbox or Google Drive, or in any folder of this computer (also iCloud Drive). It opens in Excel. Anyone who can open that account or folder can read it.</p><div class="bm-btns" id="bt-cloudrow"></div></div>' +
				'<div class="bt-hive"><div class="tu-label">⛓ Encrypted on the Hive blockchain</div><p class="tu-note">For people with a <a href="https://hive.io" target="_blank" rel="noopener">Hive</a> account. The diary is locked in this browser before it is sent. Choose the passphrase lock to be safe from quantum computers too. A save can never be deleted, and others can see that you saved something, not what.</p><div id="bt-hv"></div></div>';
			moreP = load("/main_js/cloud-files.js?v=7").then(cloudInit).catch(function (e) { q("#bt-cloudrow").textContent = e.message; moreP = null; })
				.then(function () { return load("/main_js/hive.js?v=2"); }).then(function () { return load("/main_js/hive-store.js?v=5"); }).then(hiveInit).catch(function (e) { q("#bt-hv").textContent = e.message; moreP = null; });
			return moreP;
		}
		function cloudKeep() { var l = cdoc.__mcl; try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ } }
		function cloudInit() {
			if (cloud || !window.MESCloud) return;
			cloud = window.MESCloud.attach({
				app: "bmi-tracker", folder: "MES Apps/BMI Tracker", what: "BMI file", title: "BMI Tracker", defExt: "csv", btnClass: "tu-btn tu-btn--primary", mount: q("#bt-cloudrow"), replaces: true, toast: function (t) { toast(t); },
				exts: [".csv"], accept: [{ description: "BMI Tracker table", accept: { "text/csv": [".csv"] } }],
				doc: function () { return cdoc; }, name: function (d) { return d.name || "BMI Tracker.csv"; }, writeName: function (n) { return /\.csv$/i.test(n || "") ? n : "BMI Tracker.csv"; },
				bytes: function () { cdoc.try = sig(); return Promise.resolve(new TextEncoder().encode("\ufeff" + BM.toCsv(st.history))); },
				open: function (u8, name) { cdoc = { name: name }; csig = null; var t = new TextDecoder().decode(u8); setTimeout(function () { readText(t, name); cloudKeep(); cloud.changed(cdoc); }, 0); return cdoc; },
				dirty: function () { return csig !== sig(); }, markDirty: function () { csig = null; }, saved: function (d, name) { d.name = name; csig = d.try; cloudKeep(); }
			});
			listeners.push(function () { cloud.changed(cdoc); });
			var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
			function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; csig = null; if (cloud.refresh) cloud.refresh(); }
			if (k && k.p !== "file") put(k.ref);
			else if (k && k.hid && window.indexedDB) { var r = indexedDB.open("mes-cloud"); r.onsuccess = function () { try { var g = r.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } }; }
		}
		// back from the Dropbox / Microsoft sign-in (?code=&state=): cloud-files.js finishes it, so load it now even when nothing was linked before
		function returning() { var s = new URLSearchParams(location.search).get("state"), i = s && JSON.parse(localStorage.getItem("mes-cloud:here:" + s) || "null"); return !!(i && i.app === "bmi-tracker"); }
		try { if (web && (localStorage.getItem(CKEY) || returning())) { q("#bt-more").hidden = false; q('[data-k="more"]').setAttribute("aria-expanded", "true"); setTimeout(more, 0); } } catch (e) { /* ignore */ }
		function hiveInit() {
			var box = q("#bt-hv"), HV = window.MESHive, HS = window.MESHiveStore, A = "bmi-tracker", N = "diary", saves = null; if (!HV || !HS) { box.textContent = "The Hive scripts did not load."; return; }
			function msg(t, bad) { var m = q("#bt-hvmsg"); if (m) { m.textContent = t || ""; m.className = "tu-note" + (bad ? " bt-warn" : ""); } }
			function err(e) { return e && e.code === "cancel" ? "Cancelled." : (e && e.message) || "Something went wrong."; }
			function paint() {
				var u = HV.user();
				if (!u) { box.innerHTML = '<form class="bt-wrow" id="bt-hvlogin"><input class="tu-input" name="u" placeholder="Hive username" aria-label="Hive username" autocapitalize="none" spellcheck="false" maxlength="17"><button class="tu-btn tu-btn--ghost">Log in with Keychain</button></form><p class="tu-note" id="bt-hvmsg" aria-live="polite"></p><div id="bt-hvhelp"></div>'; return; }
				box.innerHTML = '<p class="tu-note">Logged in as <b>@' + esc(u.name) + '</b> <button type="button" class="tu-chip" data-hv="out">Log out</button></p><label class="bt-enc"><input type="checkbox" checked disabled> <span>Encrypted (always on here: this is health data)</span></label><div class="bm-btns"><button type="button" class="tu-btn tu-btn--primary" data-hv="save">Save encrypted to Hive</button><button type="button" class="tu-btn tu-btn--ghost" data-hv="list">Load from Hive</button></div><p class="tu-note" id="bt-hvmsg" aria-live="polite"></p><ul class="bt-hvl" id="bt-hvl"></ul>';
				if (HS.encModeUI) HS.encModeUI(box.querySelector(".bt-enc input"), function () { });
			}
			function run(p) { if (busyOn) return; busyOn = true; p().catch(function (e) { msg(err(e), true); }).then(function () { busyOn = false; }); }
			paint(); HV.onChange(paint);
			box.addEventListener("submit", function (ev) { ev.preventDefault(); var n = ev.target.u.value.trim(); if (!n) return; msg("Confirm the login in Hive Keychain…"); HV.login(n).then(paint, function (e) { msg(err(e), true); if (e.code === "nokeychain") q("#bt-hvhelp").innerHTML = HV.helpHtml(); }); });
			box.addEventListener("click", function (ev) {
				var b = ev.target.closest("[data-hv]"); if (!b) return; var k = b.dataset.hv;
				if (k === "out") { HV.logout(); paint(); }
				else if (k === "save") { if (!st.history.length) { msg("There is nothing to save yet.", true); return; } if (!HS.canEncrypt()) { msg("The Keychain phone app can't use the memo key. Choose the passphrase lock above, then save.", true); return; } run(function () { return HS.save(A, N, { app: "mes-bmi-tracker", saved: new Date().toISOString(), goal: st.goal || null, history: st.history }, { encrypt: true, onProgress: msg }).then(function () { msg("Saved, encrypted: " + st.history.length + " entries."); }); }); }
				else if (k === "list") run(function () { msg("Looking for your saves…"); return HS.list(HV.user().name, { app: A, name: N }).then(function (s) { saves = s.filter(function (x) { return x.complete; }).slice(0, 10); msg(saves.length ? "Pick one:" : "No saves found on this account yet."); q("#bt-hvl").innerHTML = saves.map(function (x, i) { return '<li><button type="button" class="tu-chip" data-hv="get" data-i="' + i + '">' + esc(new Date(/Z$/.test(x.time) ? x.time : x.time + "Z").toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })) + "</button> " + esc(HS.lockLabel(x)) + "</li>"; }).join(""); }); });
				else if (k === "get") run(function () { return HS.load(saves[+b.dataset.i]).then(function (d) { if (!d || !Array.isArray(d.history)) throw new Error("That save is not a BMI diary."); var m = BM.mergeEntries(st.history, d.history), n = m.length - st.history.length; if (!st.goal && d.goal && d.goal.bmi > 0) st.goal = { bmi: +d.goal.bmi }; if (m.length && !BM.num(st.cm)) st.cm = String(m[m.length - 1].cm); calMonth = null; setHistory(m, n + (n === 1 ? " entry" : " entries") + " added from Hive."); resetForm(); msg("Loaded."); }); });
			});
		}

		if (window.ResizeObserver) { var rw = 0; new ResizeObserver(function () { var c = q("#bt-chart"); if (c && c.clientWidth && Math.abs(c.clientWidth - rw) > 8) { rw = c.clientWidth; chart(); } }).observe(host); }
		units(); resetForm(); render();
		return {
			render: function () { if (!demoOff) { units(); render(); if (!editing && !q("#bt-w").value) { putHeight((last() || {}).cm || st.cm); live(); } } },
			prefill: function (kg, cm) { if (demoOff) demoOff(); resetForm(); q("#bt-w").value = wnum(kg); putHeight(cm); live(); host.scrollIntoView({ behavior: "smooth", block: "start" }); q("#bt-save").focus({ preventScroll: true }); },
			readText: readText, demo: demo, list: list, more: more
		};
	}
	window.BMTrack = { mount: mount };
})();
