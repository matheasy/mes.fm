/* MES Taxi Fare Calculator -- mes.fm/taxi-fare-calculator (UI; maths in lib.js, global TX; rates in data.js). Notes: claude-notes/taxi-fare-calculator.md
 * The trip box (places, map, route) is trip.js, started at the end of this file.
 * Links: ?c=vancouver&t=1&km=8&w=5&m=16&tip=15&x=0:1,2:3&f=0 ; own rates: ?own=flag,km,min,least,CAD */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("tx"); if (!root || !window.TX) return;
	var KEY = "mes-taxi-fare:v1", COL = ["Start fare", "Distance", "Waiting and slow traffic", "Extras", "Tip"], S = { c: "vancouver", t: 0, km: 8, w: 5, m: null, x: null, f: null, tip: 0, u: "", own: null }, axis = 20, drag = false, trip = null;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(m) { var t = $("tx-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2000); }
	function clamp(v, a, b, d) { v = parseFloat(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
	function day() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
	(function () {
		try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (TX.city(o.c)) S.c = o.c; S.km = clamp(o.km, 0, 300, 8); S.w = clamp(o.w, 0, 90, 5); if (o.u === "km" || o.u === "mi") S.u = o.u; S.tip = clamp(o.tip, 0, 50, 0); if (o.own && typeof o.own === "object") S.own = o.own; } catch (e) {}
		var q = new URLSearchParams(location.search), a; if (TX.city(q.get("c"))) { S.c = q.get("c"); } if (q.get("own")) { a = q.get("own").split(","); S.own = { flag: a[0], km: a[1], min: a[2], least: a[3], cur: a[4] }; S.c = "own"; } if (q.has("km")) S.km = clamp(q.get("km"), 0, 300, 8); if (q.has("w")) S.w = clamp(q.get("w"), 0, 90, 5); if (q.has("m")) S.m = clamp(q.get("m"), 0, 120, null); if (q.has("tip")) S.tip = clamp(q.get("tip"), 0, 50, 0); if (q.has("t")) S.t = clamp(q.get("t"), 0, 9, 0) | 0; if (q.has("f")) S.f = clamp(q.get("f"), 0, 20, null); if (q.has("x")) { S.x = {}; q.get("x").split(",").forEach(function (p) { p = p.split(":"); if (/^\d+$/.test(p[0])) S.x[p[0]] = clamp(p[1], 0, 20, 1); }); }
	})();
	function C() { return S.c === "own" ? TX.own(S.own || {}) : TX.now(TX.city(S.c), day()); }
	function unit() { return S.u || (/^(USA|United Kingdom)$/.test(C().c) ? "mi" : "km"); } function U(km) { return unit() === "mi" ? km / TX.MI : km; } function K(v) { return unit() === "mi" ? v * TX.MI : v; }
	function n1(v) { return (+v.toFixed(v < 20 ? 1 : 0)).toLocaleString("en-US"); }
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ c: S.c === "own" ? "vancouver" : S.c, km: S.km, w: S.w, u: S.u, tip: S.tip, own: S.own })); } catch (e) {} }
	function opts(km) { var c = C(); return { city: c, tariff: S.t, km: km == null ? S.km : km, wait: S.w, move: S.m == null ? (km == null ? S.km : km) * 2 : S.m, extras: S.x || TX.base(c), flat: km == null ? S.f : null, tip: S.tip, day: day() }; }

	/* ---------- the choices ---------- */
	(function () { var g = {}, o = []; TX.data().forEach(function (c) { if (!g[c.c]) { g[c.c] = []; o.push(c.c); } g[c.c].push(c); }); $("tx-city").innerHTML = o.map(function (k) { return '<optgroup label="' + esc(k) + '">' + g[k].map(function (c) { return '<option value="' + c.id + '" data-search="' + esc(c.r + " " + c.c) + '">' + esc(c.n + (c.c === "Canada" || c.c === "USA" ? ", " + c.r : "")) + "</option>"; }).join("") + "</optgroup>"; }).join("") + '<optgroup label="Another place"><option value="own">My own rates</option></optgroup>'; })();
	if (window.MESSelect) MESSelect.enhance($("tx-city"), { placeholder: "Type a city or country…", noun: "cities" });
	function pick(id) { if (id === "own" && !S.own) S.own = fromCity(); S.c = id; S.t = 0; S.x = null; S.f = null; S.m = null; save(); build(); }
	function fromCity() { var c = C(), t = TX.T(TX.tariffs(c, day())[Math.min(S.t, c.t.length - 1)]); return { flag: String(t.flag), km: String(+t.perKm.toFixed(3)), min: String(+t.perMin.toFixed(3)), least: String(c.min || ""), cur: c.cur }; }
	$("tx-city").onchange = function () { pick(this.value); };
	$("tx-mine").onclick = function () { if (S.c !== "own") { S.own = fromCity(); pick("own"); } var i = root.querySelector('[data-o="flag"]'); i.focus(); i.select(); };
	root.querySelectorAll("[data-o]").forEach(function (i) { i.oninput = i.onchange = function () { S.own = S.own || {}; var v = i.value, k = i.dataset.o; if (k === "km" && unit() === "mi") v = String(parseFloat(v.replace(",", ".")) / TX.MI || 0); S.own[k] = v; save(); draw(); }; });
	function build() {
		var c = C(), ts = TX.tariffs(c, day()), own = S.c === "own"; S.t = Math.min(S.t, ts.length - 1); if (S.f != null && !(c.f && c.f[S.f])) S.f = null; $("tx-city").value = S.c; $("tx-own").hidden = !own;
		$("tx-tw").hidden = ts.length < 2; $("tx-tar").innerHTML = ts.map(function (t, i) { return '<button type="button" data-t="' + i + '">' + esc(t[0]) + (t[1] ? " <small>" + esc(t[1]) + "</small>" : "") + "</button>"; }).join("");
		$("tx-flatw").hidden = !c.f; $("tx-flat").innerHTML = c.f ? '<button type="button" class="tu-chip" data-f="">Use the meter</button>' + c.f.map(function (f, i) { return '<button type="button" class="tu-chip" data-f="' + i + '">' + esc(f[0]) + ": " + TX.money(f[1], c.cur) + "</button>"; }).join("") : "";
		$("tx-xw").hidden = !c.x; var ex = S.x || TX.base(c); $("tx-x").innerHTML = (c.x || []).map(function (x, i) { var many = x[2] === "p" || x[2] === "i", n = ex[i] || 0, amt = x[2][0] === "%" ? "+" + x[1] + "%" : TX.money(x[1], c.cur) + (many ? " each" : ""); return '<div class="tx-x">' + (many ? "<div>" + esc(x[0]) + (x[3] ? "<small>" + esc(x[3]) + "</small>" : "") + "</div>" : '<label><input type="checkbox" data-x="' + i + '"' + (n ? " checked" : "") + "><span>" + esc(x[0]) + (x[3] ? "<small>" + esc(x[3]) + "</small>" : "") + "</span></label>") + (many ? '<div class="st"><b>' + amt + '</b><button type="button" data-m="' + i + ':-1" aria-label="One fewer">−</button><i data-n="' + i + '">' + n + '</i><button type="button" data-m="' + i + ':1" aria-label="One more">+</button></div>' : "<b>" + amt + "</b>") + "</div>"; }).join("");
		if (own) root.querySelectorAll("[data-o]").forEach(function (i) { var v = S.own[i.dataset.o]; i.value = v == null ? "" : i.dataset.o === "km" && unit() === "mi" ? +(parseFloat(String(v).replace(",", ".")) * TX.MI || 0).toFixed(3) : v; });
		$("tx-okl").textContent = unit() === "mi" ? "Per mile" : "Per km"; $("tx-mvw").hidden = !c.both; $("tx-wn").textContent = c.both ? "Extra minutes in jams or at the kerb." : c.ru ? "The meter counts time " + c.ru + "." : ""; setAxis(); draw();
	}
	$("tx-tar").onclick = function (e) { var b = e.target.closest("[data-t]"); if (b) { S.t = +b.dataset.t; draw(); } };
	$("tx-flat").onclick = function (e) { var b = e.target.closest("[data-f]"); if (b) { S.f = b.dataset.f === "" ? null : +b.dataset.f; draw(); } };
	$("tx-x").onclick = function (e) { var b = e.target.closest("[data-m]"), p, x; if (!b) return; p = b.dataset.m.split(":"); x = ext(); x[p[0]] = Math.max(0, Math.min(20, (x[p[0]] || 0) + +p[1])); root.querySelector('[data-n="' + p[0] + '"]').textContent = x[p[0]]; draw(); };
	$("tx-x").onchange = function (e) { if (e.target.dataset.x) { ext()[e.target.dataset.x] = e.target.checked ? 1 : 0; draw(); } };
	function hand() { if (trip) trip.hand(); }
	function ext() { return S.x || (S.x = TX.base(C())); }
	$("tx-tip").onclick = function (e) { var b = e.target.closest("[data-t]"); if (b) { S.tip = +b.dataset.t; save(); draw(); } };
	$("tx-unit").onclick = function (e) { var b = e.target.closest("[data-u]"); if (b) { S.u = b.dataset.u; save(); build(); } };
	// slider: fine for short trips, up to 150 km
	function toR(km) { return Math.sqrt(Math.min(150, km) / 150) * 1000; } function frR(v) { var u = U(v * v / 1e6 * 150); return K(u < 20 ? Math.round(u * 2) / 2 : Math.round(u)); }
	$("tx-km").oninput = function () { S.km = frR(+this.value); hand(); S.f = null; setAxis(); save(); draw("r"); };
	$("tx-kmn").oninput = function () { var v = parseFloat(this.value.replace(",", ".")); if (!(v >= 0)) return; S.km = Math.min(300, K(v)); hand(); S.f = null; setAxis(); save(); draw("n"); };
	$("tx-wt").oninput = function () { S.w = +this.value; save(); draw(); }; $("tx-mv").oninput = function () { S.m = +this.value; draw(); };

	/* ---------- the picture ---------- */
	function setAxis() { if (drag) return; var u = U(S.km) * 1.25; axis = K([5, 10, 20, 40, 60, 100, 200, 400].filter(function (a) { return a >= u; })[0] || 400); }
	var X0 = 58, X1 = 622, Y0 = 208, Y1 = 26; function px(km) { return X0 + km / axis * (X1 - X0); }
	function chart(c) {
		var N = 60, i, k, L = [], top = 0, h = "", f; for (i = 0; i <= N; i++) { f = TX.fare(opts(axis * i / N)); L.push([0, f.start + f.up, f.start + f.up + f.dist, f.meter, f.sub, f.total]); top = Math.max(top, f.total); }
		var step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].filter(function (s) { return top / s <= 5; })[0] || 1e5; top = Math.ceil(top / step) * step || 1; var y = function (v) { return Y0 - v / top * (Y0 - Y1); };
		for (i = 0; i <= top + 1e-9; i += step) h += '<path class="g" d="M' + X0 + " " + y(i) + "H" + X1 + '"/><text x="' + (X0 - 6) + '" y="' + (y(i) + 4) + '" text-anchor="end">' + TX.money(i, c.cur).replace(/\.00$/, "") + "</text>";
		for (k = 0; k < 5; k++) { if (!L.some(function (r) { return r[k + 1] - r[k] > 1e-9; })) continue; var a = "", b = ""; for (i = 0; i <= N; i++) { a += (i ? "L" : "M") + px(axis * i / N).toFixed(1) + " " + y(L[i][k + 1]).toFixed(1); b = "L" + px(axis * i / N).toFixed(1) + " " + y(L[i][k]).toFixed(1) + b; } h += '<path d="' + a + b + 'Z" style="fill:var(--p' + k + ');opacity:.8"/>'; }
		h += '<rect class="road" x="' + X0 + '" y="' + (Y0 + 2) + '" width="' + (X1 - X0) + '" height="30" rx="5"/><path class="dash" d="M' + (X0 + 8) + " " + (Y0 + 17) + "H" + (X1 - 8) + '"/>'; for (i = 0; i <= 5; i++) h += '<text x="' + (X0 + (X1 - X0) * i / 5) + '" y="' + (Y0 + 50) + '" text-anchor="' + (i === 5 ? "end" : "middle") + '">' + n1(U(axis) * i / 5) + (i === 5 ? " " + unit() : "") + "</text>";
		var x = px(Math.min(axis, S.km)), t = TX.fare(opts(S.km)).total; h += '<path class="cur" d="M' + x + " " + y(t) + "V" + (Y0 + 6) + '"/><circle cx="' + x + '" cy="' + y(t) + '" r="6" style="fill:#ffc928;stroke:#1a1400;stroke-width:2"/>';
		h += '<g transform="translate(' + x + " " + (Y0 + 14) + ')"><rect x="-30" y="-20" width="60" height="44" fill="transparent"/><path d="M-26 6V-2q0-4 5-4l6-1 6-8h15l8 8 8 2q4 1 4 5v6z" fill="#ffc928" stroke="#1a1400" stroke-width="1.5"/><path d="M-10-7l4-5h5v5zM2-12h5l5 5H2z" fill="#2b3a4a"/><rect x="-4" y="-20" width="9" height="4" rx="1" fill="#fff" stroke="#1a1400"/><circle cx="-14" cy="7" r="5" fill="#111" stroke="#ccc" stroke-width="1.5"/><circle cx="15" cy="7" r="5" fill="#111" stroke="#ccc" stroke-width="1.5"/></g>'; $("tx-svg").innerHTML = h;
	}
	(function () { var s = $("tx-svg"); function mv(e) { var r = s.getBoundingClientRect(), km = ((e.clientX - r.left) / r.width * 640 - X0) / (X1 - X0) * axis, u = U(Math.max(0, Math.min(axis, km))); S.km = Math.min(300, K(u < 20 ? Math.round(u * 2) / 2 : Math.round(u))); hand(); S.f = null; draw(); } s.addEventListener("pointerdown", function (e) { drag = true; try { s.setPointerCapture(e.pointerId); } catch (x) {} mv(e); }); s.addEventListener("pointermove", function (e) { if (drag) mv(e); }); ["pointerup", "pointercancel"].forEach(function (n) { s.addEventListener(n, function () { if (!drag) return; drag = false; setAxis(); save(); draw(); }); }); })();

	/* ---------- the answer ---------- */
	function seg(id, k, v) { $(id).querySelectorAll("[data-" + k + "]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset[k] === String(v))); }); }
	function draw(from) {
		var c = C(), f = TX.fare(opts()), M = function (v) { return TX.money(v, c.cur); }, u = unit(), per = u === "mi" ? TX.MI : 1, P; seg("tx-tar", "t", S.t); seg("tx-flat", "f", S.f == null ? "" : S.f); seg("tx-tip", "t", S.tip); seg("tx-unit", "u", u);
		if (from !== "r") $("tx-km").value = toR(S.km); if (from !== "n") $("tx-kmn").value = +U(S.km).toFixed(1); $("tx-wt").value = S.w; $("tx-wtv").textContent = S.w + " min"; $("tx-mv").value = opts().move; $("tx-mvv").textContent = Math.round(opts().move) + " min"; $("tx-kmw").classList.toggle("off", S.f != null);
		$("tx-total").textContent = M(f.total); $("tx-pill").textContent = M(f.total); if (trip) trip.paint(); $("tx-sub").textContent = f.flat ? "Fixed fare: " + f.flat[0] : c.n + ", " + n1(U(S.km)) + " " + u + (f.min ? ", " + Math.round(f.min) + " min" + (c.both ? "" : " waiting") : "");
		P = f.flat ? [[0, "Fixed fare", f.meter, f.flat[0]]] : [[0, "Start fare", f.start, f.t.inc ? "covers the first " + (u === "mi" && f.t.inc >= .3 ? +(f.t.inc / TX.MI).toFixed(2) + " miles" : f.t.inc < 1 ? Math.round(f.t.inc * 1000) + " m" : f.t.inc + " km") : ""], [1, "Distance", f.dist, f.pieces.map(function (p) { return +(p.km / per).toFixed(2) + " " + u + " × " + M(p.perKm * per); }).join(" + ")], [2, c.both ? "Time" : "Waiting and slow traffic", f.time, Math.round(f.min) + " min × " + M(f.t.perMin)]].concat(f.up ? [[0, "Up to the smallest fare", f.up, "The smallest fare is " + M(c.min)]] : []);
		f.extras.forEach(function (x) { P.push([3, x.name, x.v, x.n > 1 ? x.n + " ×" : ""]); }); if (f.tip) P.push([4, "Tip", f.tip, S.tip + "%"]);
		$("tx-parts").innerHTML = P.filter(function (p) { return p[2] > 0 || p[0] < 3; }).map(function (p) { return '<div class="tx-part"><i class="c' + p[0] + '"></i><span>' + esc(p[1]) + "</span><b>" + M(p[2]) + "</b>" + (p[3] ? "<small>" + esc(p[3]) + "</small>" : "") + "</div>"; }).join("");
		var B = f.flat ? [f.meter, 0, 0, f.extra, f.tip] : [f.start + f.up, f.dist, f.time, f.extra, f.tip]; $("tx-bar").innerHTML = B.map(function (v, k) { return v > 0 ? '<i class="c' + k + '" style="flex:' + v + ' 0 0" title="' + COL[k] + ": " + M(v) + '">' + (v / f.total > .13 ? M(v) : "") + "</i>" : ""; }).join(""); $("tx-bar").setAttribute("aria-label", B.map(function (v, k) { return v > 0 ? COL[k] + " " + M(v) : ""; }).filter(Boolean).join(", "));
		chart(c); var fut = c.next && day() < c.next.from;
		$("tx-src").innerHTML = c.own ? "<p>These are your own rates. They stay on this device and in the link you copy.</p>" : '<p><b>Official rates:</b> <a href="' + esc(c.s) + '" rel="noopener" target="_blank">' + esc(c.sn) + "</a>, checked " + date(c.next && !fut ? c.next.chk || c.chk : c.chk) + (c.eff && !(c.next && !fut) ? ", in force since " + date(c.eff) : c.next && !fut ? ", in force since " + date(c.next.from) : "") + ".</p><p>" + esc(c.tax ? c.tax + "." : "The source does not say if tax is included.") + (c.nt ? " " + esc(c.nt) : "") + (fut ? " New rates start on " + date(c.next.from) + "; the page changes over by itself." : "") + "</p>";
		var L = c.own ? [] : TX.compare({ city: c, km: S.km, wait: S.w, move: opts().move, day: day() }); $("tx-cmp").hidden = L.length < 2; if (L.length > 1) { $("tx-ct").textContent = "The same " + n1(U(S.km)) + " " + u + " ride in other cities (" + c.cur + ")"; var mx = L[L.length - 1].v; $("tx-cl").innerHTML = L.map(function (x) { return '<button type="button" data-c="' + x.id + '"' + (x.id === c.id ? ' class="on"' : "") + "><span>" + esc(x.n) + '</span><span><u style="width:' + (x.v / mx * 100).toFixed(1) + '%"></u></span><span>' + M(x.v) + "</span></button>"; }).join(""); }
	}
	function date(s) { var p = s.split("-"), m = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][p[1] - 1]; return m + (p[2] ? " " + +p[2] + "," : "") + " " + p[0]; }
	$("tx-cl").onclick = function (e) { var b = e.target.closest("[data-c]"); if (b) { pick(b.dataset.c); $("tx-main").scrollIntoView({ behavior: "smooth", block: "start" }); } };
	function url() { var q = S.c === "own" ? ["own=" + ["flag", "km", "min", "least", "cur"].map(function (k) { return encodeURIComponent(String(S.own[k] || "").replace(",", ".")); }).join(",")] : ["c=" + S.c]; q.push("km=" + +S.km.toFixed(2), "w=" + S.w); if (S.t) q.push("t=" + S.t); if (S.f != null) q.push("f=" + S.f); if (S.m != null) q.push("m=" + S.m); if (S.tip) q.push("tip=" + S.tip); if (S.x) q.push("x=" + Object.keys(S.x).map(function (k) { return k + ":" + S.x[k]; }).join(",")); return "https://mes.fm/taxi-fare-calculator?" + q.join("&") + (trip ? trip.link() : ""); }
	function copy(t, m) { function fb() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy did not work"); } a.remove(); } if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb(); }
	$("tx-link").onclick = function () { copy(url(), "Link copied"); }; $("tx-copy").onclick = function () { copy("Taxi, " + $("tx-sub").textContent + ": about " + $("tx-total").textContent + " (" + $("tx-bar").getAttribute("aria-label") + "). " + url(), "Copied"); };
	// the total stays in sight while the choices are used and the meter is off the screen
	if (window.IntersectionObserver) { var see = {}, io = new IntersectionObserver(function (l) { l.forEach(function (x) { see[x.target.className] = x.isIntersecting; }); $("tx-pill").hidden = !(see["tx-in"] && see["tx-meter"] === false && see["tx-bar"] === false); }); io.observe(root.querySelector(".tx-in")); io.observe(root.querySelector(".tx-meter")); io.observe($("tx-bar")); }
	$("tx-pill").onclick = function () { $("tx-bar").scrollIntoView({ behavior: "smooth", block: "center" }); };
	if (window.MESPanel) MESPanel.add($("tx-main"), { bar: $("tx-mh"), title: "Taxi fare" });
	build();
	if (window.TXTrip) trip = window.TXTrip({ S: S, C: C, pick: pick, toast: toast, esc: esc, unit: unit, U: U, n1: n1,
		set: function (km, min) { S.km = Math.min(300, km); S.m = C().both ? Math.min(120, Math.round(min)) : null; S.f = null; setAxis(); save(); draw(); }, wait: function (w) { S.w = w; save(); draw(); },
		total: function (w) { var o = opts(); o.wait = w; o.flat = null; return TX.fare(o).total; }, money: function (v) { return TX.money(v, C().cur); } });
	window.__tx = { S: S, pick: pick, draw: draw, url: url, trip: trip };
})();
