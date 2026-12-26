/* MES Weather page (mes.fm/weather and the app). Maths and words: lib.js (MESWx); clock maths: clock/lib.js (CK); nearest town: gallery/meta.js
   (MESGalleryMeta.Places); Moon: /moon/js/astronomy.browser.min.js + /moon/js/moon-phase.js, shared with mes.fm/moon.
   The browser keeps places, units and the last forecasts in localStorage mes-weather:v1 / :fc. Positions are rounded to about 1 km before anything
   leaves the browser, and the address bar is cleaned at once, so no position reaches the visit counter (main_js/track.js drops the query too). */
(function () {
	"use strict";
	var root = document.getElementById("wx"); if (!root) return;
	var W = window.MESWx, F = W.F, HR = W.HR, $ = function (id) { return document.getElementById(id); };
	var KEY = "mes-weather:v1", FKEY = KEY + ":fc", HOST = window.MESWeatherHost || {}, DATA = HOST.data || "/weather/data/", TOWNS = HOST.towns || "/gallery/data/places.json";
	var LOCAL = !HOST.api && (/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) && !/[?&]live=1/.test(location.search) || /[?&]mock=1/.test(location.search));
	function rd(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
	function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function place(p) { var c = p && W.cell(p.lat, p.lon); return c ? { lat: c.lat, lon: c.lon, n: W.cleanName(p.n) || c.lat + ", " + c.lon, r: W.cleanName(p.r) } : null; }

	var TZ = ""; try { TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* the language decides */ }
	// S.up = the units the person picked themselves; until then they follow where the device's clock is (before 2026-12-22 a guess was saved as if picked)
	var S = rd(KEY, {}); S.up = S.up && typeof S.up === "object" ? S.up : {}; if (S.u) Object.keys(S.u).forEach(function (k) { if (!S.up[k]) delete S.u[k]; });
	var U = W.cleanUnits(S.u, navigator.language, TZ), FC = rd(FKEY, {});
	S.places = (Array.isArray(S.places) ? S.places : []).map(place).filter(Boolean).slice(0, 20);
	S.cur = place(S.cur); S.metric = S.metric || "temp"; S.range = S.range || "48"; S.lay = Object.assign({ days: "", tbl: "down" }, S.lay);
	function save() { S.u = U; wr(KEY, S); }
	function key(p) { return W.cell(p.lat, p.lon).key; }

	var cur = null, M = null, day = null, cursor = null, busy = 0, guess = false;   // M = the model of the shown forecast

	/* ---- small helpers ---- */
	function toast(t) { var e = document.createElement("div"); e.className = "tu-toast"; e.textContent = t; (document.fullscreenElement || document.body).appendChild(e); requestAnimationFrame(function () { e.classList.add("tu-toast--show"); }); setTimeout(function () { e.remove(); }, 2600); }
	/* a temperature on a tile: in "both" the °F goes small under (or beside) the °C */
	function dg(c, cls) { if (U.temp !== "b") return F.deg(c, U); return F.deg(c, { temp: "c" }) + '<small class="wx-f2' + (cls ? " " + cls : "") + '">' + F.degF(c) + "</small>"; }
	function say(t) { var m = $("wx-msg"); m.hidden = !t; m.textContent = t || ""; }
	function P(ms) { return window.CK.partsIn(new Date(ms), M ? M.tz : ""); }
	function clock(ms) { return ms == null ? "–" : F.hour(P(ms), U); }
	var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	function dayName(d) { var k = W.dayKey(P(Date.now())); if (d.key === k) return "Today"; if (d.key === W.dayKey(P(Date.now() + 864e5)) && d.key !== k) return "Tomorrow"; return WD[d.wd]; }
	function arrow(dir) { return dir == null ? "" : '<svg class="wx-arrow" viewBox="0 0 20 20" aria-hidden="true"><path transform="rotate(' + Math.round(dir + 180) + ' 10 10)" d="M10 2l5.500 15-5.500-3.500L4.500 17Z" fill="currentColor"/></svg>'; }

	/* ---- loading ---- */
	function url(c) { return (HOST.api || "") + "/api/weather?lat=" + c.lat + "&lon=" + c.lon; }
	function sample(p) {   // the local preview has no /api: a recorded forecast, moved to today
		return fetch(DATA + "sample.json").then(function (r) { return r.json(); }).then(function (b) {
			var d = Math.floor((Date.now() / HR - b.d.rows[0][0]) / 24) * 24; b.d.rows.forEach(function (r) { r[0] += d; }); (b.pop || []).forEach(function (r) { r[0] += d; });
			b.t = Date.now(); b.next = b.t + 30 * 60e3; b.sample = true; b.lat = p.lat; b.lon = p.lon; b.al.forEach(function (a) { a.on = a.on && a.on + d * HR; a.off = a.off && a.off + d * HR; }); return b;
		});
	}
	function ask(p) {
		if (LOCAL) return sample(p);
		var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 20000);
		return fetch(url(W.cell(p.lat, p.lon)), ctl ? { signal: ctl.signal, referrerPolicy: "no-referrer" } : {}).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); }).finally(function () { clearTimeout(t); });
	}
	function keep(p, b) {
		FC[key(p)] = b; var ks = Object.keys(FC).sort(function (a, b) { return FC[b].t - FC[a].t; }), mine = {}; S.places.concat([p]).forEach(function (q) { mine[key(q)] = 1; });
		ks.forEach(function (k, i) { if (i >= 21 || (!mine[k] && i >= 4)) delete FC[k]; });
		if (!wr(FKEY, FC)) { FC = {}; FC[key(p)] = b; wr(FKEY, FC); }
	}
	function open(p, opt) {
		p = place(p); if (!p) return; opt = opt || {};
		var moved = !cur || key(cur) !== key(p); cur = p; guess = !!opt.guess; if (!opt.guess) { S.cur = p; save(); }
		$("wx-name").textContent = p.n; $("wx-region").textContent = p.r;
		if (moved) { day = null; cursor = null; say(opt.guess ? "Showing " + p.n + ", a guess from your time zone. Search your town above, or press Where I am." : ""); }
		var old = FC[key(p)]; paintSaved();
		if (old) show(old); else { M = null; $("wx-cols").classList.add("is-old"); $("wx-cols").setAttribute("aria-busy", "true"); $("wx-ago").textContent = "Getting the forecast…"; }
		if (!old || Date.now() >= old.next || opt.force) load(p, opt.force);
	}
	function load(p, byHand) {
		var my = ++busy; $("wx-refresh").disabled = true;
		ask(p).then(function (b) {
			if (!b || !b.d || !b.d.rows) throw new Error("The answer was not a forecast.");
			keep(p, b); if (my !== busy) return; $("wx-refresh").disabled = false; show(b); if (byHand) toast("Up to date");
		}).catch(function (e) {
			if (my !== busy) return; $("wx-refresh").disabled = false;
			var old = FC[key(p)], off = navigator.onLine === false, why = off ? "You are offline." : e && e.message && !/fetch|abort|load failed|network|json|token/i.test(e.message) ? e.message : "The forecast could not be loaded.";
			if (old) { say(why + " This is the forecast saved " + ago(old.t) + "."); paintAgo(); }
			else { say(why + " Try again in a minute."); $("wx-ago").textContent = ""; $("wx-now").innerHTML = '<p class="wx-wait">No forecast to show yet.</p>'; ["wx-words", "wx-sky", "wx-chartcard", "wx-days"].forEach(function (i) { $(i).hidden = true; }); $("wx-alerts").innerHTML = ""; $("wx-cols").classList.remove("is-old"); $("wx-cols").setAttribute("aria-busy", "false"); }
		});
	}
	function ago(t) { var m = Math.max(0, Math.round((Date.now() - t) / 60e3)); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; }

	/* ---- the model ---- */
	function show(b) {
		var fresh = !M || M.b !== b; M = { b: b, tz: window.CK.valid(b.tz) ? b.tz : "UTC" };
		M.st = W.steps(b.d, b.pop); M.hasPop = M.st.some(function (x) { return x.pop != null; }); M.days = W.days(M.st, P); M.end = M.st[M.st.length - 1].t; M.sun = sunTimes();
		if (day && !M.days.some(function (d) { return d.key === day; })) day = null;
		if (Date.now() - b.t < 45 * 60e3 && !b.stale && !guess && fresh) say(b.sample ? "Local preview: a recorded forecast, not today's weather." : "");
		if (b.stale) say("The forecast service is slow to answer right now, so this is the last forecast we have.");
		$("wx-cols").classList.remove("is-old"); $("wx-cols").setAttribute("aria-busy", "false"); paint();
	}
	function sunTimes() {   // rise and set for each day shown, and the nights in between
		var A = window.Astronomy, out = { days: {}, nights: [] }; if (!A || !cur) return out;
		var ob = new A.Observer(cur.lat, cur.lon, 0), t0 = Math.min(M.st[0].t, Date.now()) - 864e5, ev = [];
		function run(body, dir) { var a = [], t = new Date(t0), i; for (i = 0; i < 13; i++) { var r = null; try { r = A.SearchRiseSet(body, ob, dir, t, 1.6); } catch (e) { /* polar day or night */ } if (r) { a.push(+r.date); t = new Date(+r.date + 60e3); } else t = new Date(+t + 1.500 * 864e5); if (+t > M.end + 864e5) break; } return a; }
		out.rise = run(A.Body.Sun, 1); out.set = run(A.Body.Sun, -1); out.mrise = run(A.Body.Moon, 1); out.mset = run(A.Body.Moon, -1);
		out.set.forEach(function (s) { var r = out.rise.filter(function (x) { return x > s; })[0]; if (r && r - s < 864e5) out.nights.push([s, r]); });
		if (out.rise.length && (!out.set.length || out.rise[0] < out.set[0])) out.nights.unshift([out.rise[0] - 12 * HR, out.rise[0]]);
		if (!out.rise.length && !out.set.length) { var e = A.Equator(A.Body.Sun, new Date(), ob, true, true); out.polar = A.Horizon(new Date(), ob, e.ra, e.dec, "normal").altitude > 0 ? "day" : "night"; if (out.polar === "night") out.nights.push([t0, M.end + 864e5]); }
		return out;
	}
	function isNight(ms) { return M.sun.nights.some(function (n) { return ms >= n[0] && ms < n[1]; }); }
	function on(list, ms) { var k = W.dayKey(P(ms)); return (list || []).filter(function (t) { return W.dayKey(P(t)) === k; })[0]; }

	/* ---- painting ---- */
	function paint() { paintSaved(); paintAlerts(); paintNow(); paintWords(); paintSky(); paintTabs(); paintDays(); paintHours(); draw(); paintTable(); paintAgo(); paintUnits(); tell(); }
	/* the apps: the menu bar, the tray and the home-screen widget show the same place (weather-app/, desktop-shell/apps/weather/) */
	function tell() { if (HOST.shown && M && cur) try { HOST.shown({ place: cur, places: S.places, guess: guess, units: U, b: M.b, st: M.st, tz: M.tz, night: isNight, words: M.words, fc: function (p) { return FC[key(p)]; } }); } catch (e) { /* the page goes on without */ } }
	function paintSaved() {
		var on_ = cur && S.places.some(function (p) { return key(p) === key(cur); }), st = $("wx-star");
		st.setAttribute("aria-pressed", String(!!on_)); st.textContent = on_ ? "★ Saved" : "☆ Save place";
		$("wx-saved").innerHTML = S.places.map(function (p, i) {
			var b = FC[key(p)], t = "";
			if (b && Date.now() - b.t < 6 * HR) { var s = W.steps(b.d); t = " <b>" + F.deg(W.lerp(s, Date.now(), "temp"), U.temp === "b" ? { temp: "c" } : U) + "</b>"; }
			return '<span class="wx-pl' + (cur && key(p) === key(cur) ? " is-on" : "") + '"><button type="button" data-go="' + i + '">' + esc(p.n) + t + '</button><button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(p.n) + '">✕</button></span>';
		}).join("");
	}
	function paintAlerts() {
		var now = Date.now(), C = ["Notice", "Take care", "Serious", "Extreme"];
		var had = {}; $("wx-alerts").querySelectorAll("details[open]").forEach(function (d) { had[d.dataset.id] = 1; });
		var bad = Object.keys(M.b.as || {}).filter(function (k) { return M.b.as[k] === "error"; });
		$("wx-alerts").innerHTML = (M.b.al || []).filter(function (a) { return !a.off || a.off > now; }).map(function (a) {
			var t = (a.on && a.on > now ? "from " + stamp(a.on) + " " : "") + (a.off ? "until " + stamp(a.off) : "");
			return '<details class="wx-al" style="--wx-sev:var(--wx-sev' + a.sev + ')" data-id="' + esc(a.id) + '"' + (had[a.id] ? " open" : "") + "><summary><i>⚠︎ " + C[a.sev] + ":</i> " + esc(a.ev) + "<small>" + esc(t) + " · " + esc(a.src) + '</small></summary><div>' + esc(a.text) + (a.tip ? "\n\n" + esc(a.tip) : "") + (a.area ? "\n\nArea: " + esc(a.area) : "") + '\n<a href="' + esc(a.url) + '" target="_blank" rel="noopener">Official warnings page</a></div></details>';
		}).join("") + (bad.length ? '<p class="wx-msg">Official warnings could not be checked just now. Look at your national weather service if the weather looks bad.</p>' : "");
	}
	function stamp(ms) { var p = P(ms), n = P(Date.now()); return (p.d === n.d && p.mo === n.mo ? "" : WD[p.wd] + " ") + F.hour({ h: p.h, m: p.m }, U); }
	var SKY = { day: ["#17609f", "#2b74b8"], night: ["#131b33", "#2a3763"], grey: ["#46566a", "#586a80"], wet: ["#2f4358", "#46607a"], snow: ["#456079", "#56728e"], fog: ["#55616f", "#66727f"] };
	function paintNow() {
		var now = Date.now(), x = W.at(M.st, now), t = W.lerp(M.st, now, "temp"), fl = W.lerp(M.st, now, "feel"), s = W.sym(x.sym), n = isNight(now), pr = W.lerp(M.st, now, "pres"), p3 = W.lerp(M.st, now + 3 * HR, "pres");
		var bg = s.wet ? (s.kind === "snow" ? SKY.snow : SKY.wet) : s.kind === "fog" ? SKY.fog : n ? SKY.night : s.kind === "cloudy" ? SKY.grey : SKY.day;
		var el = $("wx-now"); el.style.setProperty("--wx-h1", bg[0]); el.style.setProperty("--wx-h2", bg[1]);
		var d = M.days.filter(function (q) { return q.key === W.dayKey(P(now)); })[0];
		if (!d || d.part) { d = { hi: -99, lo: 99 }; M.st.forEach(function (q) { if (q.t + q.hrs * HR > now && q.t < now + 24 * HR) { d.hi = Math.max(d.hi, q.temp); d.lo = Math.min(d.lo, q.temp); } }); d.next = true; }
		function f(l, v) { return "<div><span>" + l + "</span><b>" + v + "</b></div>"; }
		el.innerHTML = '<div class="wx-big">' + W.icon(x.sym, 92) + '<span class="wx-t">' + dg(t) + '</span><span class="wx-bigr"><b>' + s.text + "</b>Feels like " + F.deg(fl, U) + (d.hi < -90 ? "" : "<br>" + (d.next ? "Next 24 h: " + F.deg(d.lo, U) + " to " + F.deg(d.hi, U) : "High " + F.deg(d.hi, U) + ", low " + F.deg(d.lo, U))) + "</span></div>" +
			'<div class="wx-facts">' + f("Wind", arrow(x.dir) + " " + F.wind(x.wind, U)) + f(W.BWORD[W.bft(x.wind)], "from " + W.compass(x.dir)) + f("Humidity", Math.round(x.hum) + "%") + f("Pressure", F.pres(pr, U) + (p3 - pr > 1 ? " ↑" : p3 - pr < -1 ? " ↓" : "")) +
			f("Cloud", Math.round(x.cloud) + "%") + f("Dew point", F.deg(x.dew, U)) + (x.uv != null ? f("UV now", (Math.round(x.uv * 10) / 10) + ", " + W.uvWord(x.uv)) : "") + f("Local time", clock(now)) + "</div>";
	}
	function paintWords() {
		var s = W.summary(M.st, M.days, Date.now(), P, U), e = $("wx-words"); e.hidden = false; M.words = s;
		e.innerHTML = "<ul>" + s.lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" + (s.tips.length ? '<div class="wx-tips">' + s.tips.map(function (t) { return "<span>" + t[0] + " " + esc(t[1]) + "</span>"; }).join("") + "</div>" : "");
	}
	function paintSky() {
		var A = window.Astronomy, MP = window.MESMoonPhase, e = $("wx-sky"), now = Date.now(); if (!A || !MP) { e.hidden = true; return; }
		e.hidden = false; var r = on(M.sun.rise, now), s = on(M.sun.set, now), m = MP.now(A, new Date(now)), len = r && s && s > r ? s - r : null;
		function b(l, v) { return "<div><span>" + l + "</span><b>" + v + "</b></div>"; }
		var hm = function (ms) { return Math.floor(ms / HR) + " h " + Math.round((ms % HR) / 60e3) + " min"; }, dt = function (d) { if (!d) return ""; var p = P(+d); return WD[p.wd] + " " + p.d + " " + MO[p.mo - 1]; };
		var next = m.full && m["new"] ? (m.full < m["new"] ? "Full Moon " + dt(m.full) : "New Moon " + dt(m["new"])) : "";
		e.innerHTML = (M.sun.polar ? "<p>The Sun " + (M.sun.polar === "day" ? "does not set" : "does not rise") + " here at the moment.</p>" : "") + '<div class="wx-sun">' + b("Sunrise", clock(r)) + b("Sunset", clock(s)) + b("Daylight", len ? hm(len) : "–") + "</div>" +
			'<div class="wx-moon">' + MP.svg(m.lit, m.wax, 46) + "<div><b>" + m.name + "</b>, " + Math.round(m.lit * 100) + "% lit<br>Up " + clock(on(M.sun.mrise, now)) + ", down " + clock(on(M.sun.mset, now)) + (next ? "<br>" + next : "") + ' · <a href="' + (HOST.site || "") + '/moon"' + (HOST.site ? ' target="_blank" rel="noopener"' : "") + ">tonight's sky</a></div></div>";
	}

	/* ---- chart ---- */
	var MET = {
		temp: { t: "Temperature", c: "temp", k: "temp", v: function (x) { return U.temp === "f" ? x * 1.8 + 32 : x; }, f: function (x) { return F.deg(x, U); }, k2: "feel", c2: "feel", n2: "feels like" },
		rain: { t: "Rain", c: "rain", k: "rate", bars: true, v: function (x) { return F.rainN(x, U); }, f: function (x) { return F.rain(x, U); }, unit: function () { return U.rain + " per hour"; }, min: 0, top: function () { return U.rain === "in" ? 0.08 : 2; } },
		pop: { t: "Chance of rain", c: "rain", k: "pop", bars: true, pct: true, v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100, unit: function () { return "% chance of rain or snow"; } },
		wind: { t: "Wind", c: "wind", k: "wind", v: function (x) { return F.windN(x, U); }, f: function (x, s) { return F.wind(x, U) + (s ? " from " + W.compass(s.dir) : ""); }, unit: function () { return W.UNITS.wind[U.wind]; }, min: 0, top: function () { return F.windN(6, U); }, k2: "gust", c2: "feel", n2: "gusts" },
		pres: { t: "Pressure", c: "pres", k: "pres", v: function (x) { return F.presN(x, U); }, f: function (x) { return F.pres(x, U); }, unit: function () { return W.UNITS.pres[U.pres]; }, span: function () { return U.pres === "inhg" ? 0.3 : 10; } },
		uv: { t: "UV", c: "uv", k: "uv", v: function (x) { return x; }, f: function (x) { return (Math.round(x * 10) / 10) + " (" + W.uvWord(x) + ", clear sky)"; }, min: 0, top: function () { return 4; }, area: true },
		hum: { t: "Humidity", c: "hum", k: "hum", v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100 },
		cloud: { t: "Cloud", c: "cloud", k: "cloud", v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100, area: true }
	};
	if (!MET[S.metric]) S.metric = "temp";
	function paintTabs() {
		$("wx-chartcard").hidden = false;
		$("wx-metrics").innerHTML = Object.keys(MET).filter(function (k) { return k !== "pop" || M.hasPop; }).map(function (k) { return '<button type="button" data-m="' + k + '" aria-pressed="' + (k === S.metric) + '">' + MET[k].t + "</button>"; }).join("");
		var D = day && M.days.filter(function (d) { return d.key === day; })[0];
		$("wx-ranges").innerHTML = [["24", "24 hours"], ["48", "2 days"], ["all", "All days"]].map(function (r) { return '<button type="button" data-r="' + r[0] + '" aria-pressed="' + (!day && S.range === r[0]) + '">' + r[1] + "</button>"; }).join("") + (D ? '<button type="button" data-r="day" aria-pressed="true">' + dayName(D) + " ✕</button>" : "");
	}
	function span() {
		var now = Date.now(), a = Math.max(M.st[0].t, Math.floor(now / HR) * HR), D = day && M.days.filter(function (d) { return d.key === day; })[0];
		if (D) return [Math.max(M.st[0].t, D.t0), Math.min(M.end, Math.max(D.t1, D.t0 + 6 * HR))];
		return [a, Math.min(M.end, S.range === "24" ? a + 24 * HR : S.range === "48" ? a + 48 * HR : M.end)];
	}
	function nice(lo, hi, n) { var r = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log(r) / Math.LN10)), m = r / p, s = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; return s; }
	var G = null;
	/* the filled chart gets all the height the buttons and the hours leave */
	function room() { var c = $("wx-chartcard"), st = getComputedStyle(c), n = c.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom); [].forEach.call(c.children, function (e) { if (e === ch || !e.offsetHeight) return; var m = getComputedStyle(e); n -= e.offsetHeight + parseFloat(m.marginTop) + parseFloat(m.marginBottom); }); return n - 6; }
	function draw() {
		if (!M) return; var box = $("wx-chart"), w = Math.round(box.clientWidth); if (w < 50) return;
		var fill = $("wx-view").classList.contains("mes-pfill"), big = $("wx-chartcard").classList.contains("mes-pfill"), h = Math.round(big ? Math.max(150, room()) : fill ? Math.max(170, Math.min(window.innerHeight * 0.4, 420)) : w < 460 ? 190 : 230);
		if (S.metric === "pop" && !M.hasPop) S.metric = "rain";
		var m = MET[S.metric], R = span(), L = 44, T = 14, B = 34, both = S.metric === "temp" && U.temp === "b", x0 = L, x1 = w - (both ? 40 : 8), y0 = h - B, X = function (t) { return x0 + (t - R[0]) / (R[1] - R[0]) * (x1 - x0); };
		var pts = M.st.filter(function (s) { return s.t >= R[0] - 6 * HR && s.t <= R[1] + 6 * HR && s[m.k] != null; }), inn = pts.filter(function (s) { return s.t >= R[0] && s.t <= R[1]; });
		var vals = []; inn.forEach(function (s) { vals.push(m.v(s[m.k])); if (m.k2 && s[m.k2] != null) vals.push(m.v(s[m.k2])); });
		if (!vals.length) { box.innerHTML = '<p class="wx-wait">' + (S.metric === "uv" ? "The source gives UV for the next two to three days only. Pick an earlier day." : "No numbers for this stretch.") + "</p>"; $("wx-read").innerHTML = ""; G = null; return; }
		var lo = m.min != null ? m.min : Math.min.apply(0, vals), hi = m.max != null ? m.max : Math.max.apply(0, vals);
		if (m.top) hi = Math.max(hi, m.top()); if (m.span && hi - lo < m.span()) { var mid = (hi + lo) / 2; lo = mid - m.span() / 2; hi = mid + m.span() / 2; }
		if (S.metric === "temp" && hi - lo < 6) { hi += 3; lo -= 3; }
		var st = nice(lo, hi, 4); if (m.min == null) lo = Math.floor(lo / st) * st; hi = m.max != null ? m.max : Math.ceil(hi / st - 1e-9) * st;
		var Y = function (v) { return y0 - (v - lo) / (hi - lo) * (y0 - T); }, s = "", v, dec = st < 0.1 ? 2 : st < 1 ? 1 : 0;
		M.sun.nights.forEach(function (n) { var a = Math.max(n[0], R[0]), b = Math.min(n[1], R[1]); if (b > a) s += '<rect x="' + X(a).toFixed(1) + '" y="' + T + '" width="' + (X(b) - X(a)).toFixed(1) + '" height="' + (y0 - T) + '" style="fill:var(--wx-dark)"/>'; });
		for (v = lo; v <= hi + st / 100; v += st) s += '<path d="M' + x0 + " " + Y(v).toFixed(1) + "H" + x1 + '" style="stroke:var(--wx-line)" stroke-width="1"/><text x="' + (x0 - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (Math.abs(v) < 1e-9 ? 0 : v).toFixed(dec).replace("-", "−") + (S.metric === "temp" ? "°" : "") + "</text>" + (both ? '<text x="' + (x1 + 6) + '" y="' + (Y(v) + 4).toFixed(1) + '">' + F.degF(v) + "</text>" : "");
		if (S.metric === "temp") { var z = m.v(0); if (z > lo && z < hi) s += '<path d="M' + x0 + " " + Y(z).toFixed(1) + "H" + x1 + '" style="stroke:var(--wx-rain)" stroke-width="1" stroke-dasharray="2 4"/>'; }
		if (m.unit) s += '<text x="' + (x0 + 6) + '" y="' + (T + 12) + '">' + m.unit() + "</text>";
		// time axis: hours, and day names under them
		var hrs = (R[1] - R[0]) / HR, px = (x1 - x0) / hrs, every = [1, 2, 3, 6, 12, 24].filter(function (q) { return q * px >= (U.clock === "12" ? 46 : 42); })[0] || 48, lastD = "", dayX = [];
		for (var t = Math.ceil(R[0] / HR) * HR; t <= R[1]; t += HR) {
			var p = P(t), k = W.dayKey(p);
			if (k !== lastD) { dayX.push([X(t), WD[p.wd] + (hrs > 60 ? "" : " " + p.d)]); if (lastD) s += '<path d="M' + X(t).toFixed(1) + " " + T + "V" + (y0 + 4) + '" style="stroke:var(--wx-mut)" stroke-width="1" opacity=".55"/>'; lastD = k; }
			if (every < 24 && p.h % every === 0 && p.m === 0 && X(t) < x1 - 12) s += '<text x="' + X(t).toFixed(1) + '" y="' + (y0 + 15) + '" text-anchor="middle">' + (U.clock === "24" ? (p.h < 10 ? "0" : "") + p.h : (p.h % 12 || 12) + (p.h < 12 ? "am" : "pm")) + "</text>";
		}
		dayX.forEach(function (d, i) { var nx = i + 1 < dayX.length ? dayX[i + 1][0] : x1; if (nx - d[0] > 26) s += '<text class="wx-dn" x="' + ((d[0] + nx) / 2).toFixed(1) + '" y="' + (h - 4) + '" text-anchor="middle">' + d[1] + "</text>"; });
		var col = "var(--wx-" + m.c + ")", clip = "wxclip"; s += '<clipPath id="' + clip + '"><rect x="' + x0 + '" y="0" width="' + (x1 - x0) + '" height="' + (h - B + 2) + '"/></clipPath><g clip-path="url(#' + clip + ')">';
		function path(k) { var d = ""; pts.forEach(function (q) { if (q[k] == null) return; d += (d ? "L" : "M") + X(q.t).toFixed(1) + " " + Y(m.v(q[k])).toFixed(1); }); return d; }
		if (m.bars) pts.forEach(function (q) { var bv = q[m.k]; if (!bv) return; var a = X(q.t) + 1, b = X(q.t + q.hrs * HR) - 1, y = Math.min(Y(m.v(bv)), y0 - 2); s += '<path d="M' + a.toFixed(1) + " " + y0 + "V" + (y + 3).toFixed(1) + "q0-3 3-3H" + Math.max(a + 3, b - 3).toFixed(1) + "q3 0 3 3V" + y0 + 'Z" style="fill:' + col + '"/>'; });
		else {
			var d1 = path(m.k); if (m.area) s += '<path d="' + d1 + "L" + X(pts[pts.length - 1].t).toFixed(1) + " " + y0 + "L" + X(pts[0].t).toFixed(1) + " " + y0 + 'Z" style="fill:' + col + '" opacity=".16"/>';
			if (m.k2) s += '<path d="' + path(m.k2) + '" style="stroke:var(--wx-' + m.c2 + ')" fill="none" stroke-width="1.800" stroke-dasharray="5 4"/>';
			s += '<path d="' + d1 + '" style="stroke:' + col + '" fill="none" stroke-width="2.500" stroke-linejoin="round"/>';
		}
		s += '</g><g id="wx-cur"></g>';
		box.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" height="' + h + '">' + s + "</svg>";
		G = { X: X, Y: Y, R: R, x0: x0, x1: x1, y0: y0, T: T, m: m, w: w, col: col }; read();
	}
	function read() {
		if (!G) return; var m = G.m, now = Date.now(), t = cursor == null ? Math.max(G.R[0], Math.min(G.R[1], now)) : Math.max(G.R[0], Math.min(G.R[1], cursor)), q = W.at(M.st, t), v = m.bars ? q[m.k] : W.lerp(M.st, t, m.k), p = P(t), c = document.getElementById("wx-cur");
		var h = "<b>" + (cursor == null && !day ? "Now" : WD[p.wd] + " " + clock(t)) + "</b>";
		if (m.bars) h += "<i>" + (q.mm ? esc(F.rain(q.mm, U)) + (q.hrs > 1 ? " in " + q.hrs + " hours" : " in the hour") : "no rain") + (q.pop != null ? ", " + W.popText(q.pop, q.popq) + " chance" : "") + "</i>";
		else { h += '<i><span class="wx-key" style="border-color:' + G.col + '"></span>' + (v == null ? "–" : m.f(v, q)) + "</i>"; if (m.k2) { var v2 = W.lerp(M.st, t, m.k2); if (v2 != null) h += '<i><span class="wx-key wx-key--d" style="border-color:var(--wx-' + m.c2 + ')"></span>' + m.n2 + " " + m.f(v2) + "</i>"; } }
		h += "<i>" + W.sym(q.sym).text + "</i>"; $("wx-read").innerHTML = h;
		var x = G.X(t).toFixed(1); c.innerHTML = '<path d="M' + x + " " + G.T + "V" + G.y0 + '" style="stroke:var(--wx-fg)" stroke-width="1"/>' + (v == null || m.bars ? "" : '<circle cx="' + x + '" cy="' + G.Y(m.v(v)).toFixed(1) + '" r="5" style="fill:' + G.col + ';stroke:var(--wx-bg)" stroke-width="2"/>');
		var hs = $("wx-hours").querySelectorAll(".wx-h"), i; for (i = 0; i < hs.length; i++) hs[i].classList.toggle("is-on", cursor != null && +hs[i].dataset.t === q.t);
	}
	function paintHours() {
		var R = span(), k0 = "", now = Date.now(), L = M.st.filter(function (x) { return x.t + x.hrs * HR > R[0] && x.t < R[1] && x.hrs; });
		$("wx-hours").innerHTML = L.map(function (x) {
			var p = P(x.t), k = W.dayKey(p), sep = k !== k0 && k0 ? '<span class="wx-hd">' + WD[p.wd] + "</span>" : ""; k0 = k;
			return sep + '<button type="button" class="wx-h" data-t="' + x.t + '"><small>' + (x.t <= now && x.t + x.hrs * HR > now ? "Now" : clock(x.t)) + "</small>" + W.icon(x.sym, 34) + "<b>" + dg(x.temp) + "</b><em>" + (x.mm >= 0.05 ? esc(F.rain(x.mm, U)) : "") + "</em>" + (M.hasPop ? '<em class="wx-pc" title="Chance of rain or snow">' + (x.pop >= 5 ? W.popText(x.pop, x.popq) : "") + "</em>" : "") + "<small>" + arrow(x.dir) + " " + (U.wind === "bft" ? W.bft(x.wind) : Math.round(F.windN(x.wind, U))) + "</small></button>";
		}).join(""); $("wx-hours").scrollLeft = 0;
	}
	function paintDays() {
		var e = $("wx-days"), D = M.days, lo = Math.min.apply(0, D.map(function (d) { return d.lo; })), hi = Math.max.apply(0, D.map(function (d) { return d.hi; })), W_ = Math.max(1, hi - lo); e.hidden = false; paintLays();
		var across = lay("days") === "across", B = $("wx-dlist"), keepX = B.scrollLeft; B.classList.toggle("is-across", across);
		if (across) {
			B.innerHTML = D.map(function (d) {
				var a = (d.lo - lo) / W_ * 100, b = (d.hi - lo) / W_ * 100;
				return '<button type="button" class="wx-dc" data-d="' + d.key + '" aria-pressed="' + (day === d.key) + '"><b>' + dayName(d) + "</b><small>" + d.d + " " + MO[d.mo - 1] + "</small>" + W.icon(d.sym, 40) + '<span class="wx-hi">' + dg(d.hi) + '</span><span class="wx-vbar"><i style="bottom:' + a.toFixed(1) + "%;height:max(8px," + (b - a).toFixed(1) + '%)"></i></span><span class="wx-lo">' + dg(d.lo) + '</span><span class="wx-dr">' + (d.mm >= 0.1 ? "<b>" + esc(F.rain(d.mm, U)) + "</b>" : "dry") + (d.pop != null && (d.mm >= 0.1 || d.pop >= 5) ? ' <b class="wx-pc" title="Chance of rain or snow">' + W.popText(d.pop, d.popq) + "</b>" : "") + "<br>" + F.wind(d.wind, U) + "</span></button>";
			}).join(""); B.scrollLeft = keepX; return;
		}
		B.innerHTML = D.map(function (d) {
			var a = (d.lo - lo) / W_ * 100, b = (d.hi - lo) / W_ * 100;
			return '<button type="button" class="wx-d" data-d="' + d.key + '" aria-pressed="' + (day === d.key) + '"><span>' + dayName(d) + "<small>" + d.d + " " + MO[d.mo - 1] + "</small></span>" + W.icon(d.sym, 40) + '<span class="wx-lo">' + dg(d.lo) + '</span><span class="wx-bar"><i style="left:' + a.toFixed(1) + "%;width:max(8px," + (b - a).toFixed(1) + '%)"></i></span><span class="wx-hi">' + dg(d.hi) + '</span><span class="wx-dr">' + (d.mm >= 0.1 ? "<b>" + esc(F.rain(d.mm, U)) + "</b>" : "dry") + (d.pop != null && (d.mm >= 0.1 || d.pop >= 5) ? ' <b class="wx-pc" title="Chance of rain or snow">' + W.popText(d.pop, d.popq) + "</b>" : "") + "<br>" + F.wind(d.wind, U) + "</span></button>";
		}).join("");
	}
	function paintTable() {
		if (!$("wx-tbl").open || !M) return; var now = Date.now(); paintLays();
		if (lay("tbl") === "across") {
			var H = M.st.filter(function (x) { return x.t + x.hrs * HR > now; }), k0 = "", rows = [
				["Weather", function (x) { return W.icon(x.sym, 30) + "<small>" + W.sym(x.sym).text + "</small>"; }], ["Temp.", function (x) { return "<b>" + dg(x.temp) + "</b>"; }], ["Feels", function (x) { return dg(x.feel); }],
				["Rain", function (x) { return x.mm == null ? "–" : esc(F.rain(x.mm, U)) + (x.hrs > 1 ? "<small>in " + x.hrs + " h</small>" : ""); }]].concat(M.hasPop ? [["Chance", function (x) { return W.popText(x.pop, x.popq) || "–"; }]] : [], [ ["Wind", function (x) { return F.wind(x.wind, U) + "<small>" + W.compass(x.dir) + "</small>"; }], ["Humidity", function (x) { return Math.round(x.hum) + "%"; }],
				["Cloud", function (x) { return Math.round(x.cloud) + "%"; }], ["Pressure", function (x) { return F.pres(x.pres, U); }], ["UV", function (x) { return x.uv == null ? "–" : Math.round(x.uv); }]]);
			$("wx-tblbox").innerHTML = '<table class="tu-table wx-ta"><thead><tr><th scope="col">Time</th>' + H.map(function (x) { var p = P(x.t), k = W.dayKey(p), nw = k !== k0; k0 = k; return '<th scope="col"' + (nw ? ' class="is-new"' : "") + ">" + WD[p.wd] + "<br>" + clock(x.t) + "</th>"; }).join("") + "</tr></thead><tbody>" +
				rows.map(function (r) { var q = ""; return '<tr><th scope="row">' + r[0] + "</th>" + H.map(function (x) { var k = W.dayKey(P(x.t)), nw = k !== q; q = k; return "<td" + (nw ? ' class="is-new"' : "") + ">" + r[1](x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>"; return;
		}
		$("wx-tblbox").innerHTML = '<table class="tu-table"><thead><tr><th scope="col">Time</th><th scope="col">Weather</th><th scope="col">Temp.</th><th scope="col">Feels</th><th scope="col">Rain</th>' + (M.hasPop ? '<th scope="col">Chance</th>' : "") + '<th scope="col">Wind</th><th scope="col">Humidity</th><th scope="col">Cloud</th><th scope="col">Pressure</th><th scope="col">UV</th></tr></thead><tbody>' +
			M.st.filter(function (x) { return x.t + x.hrs * HR > now; }).map(function (x) { var p = P(x.t); return "<tr><td>" + WD[p.wd] + " " + clock(x.t) + "</td><td>" + W.sym(x.sym).text + "</td><td>" + F.deg(x.temp, U) + "</td><td>" + F.deg(x.feel, U) + "</td><td>" + (x.mm == null ? "–" : esc(F.rain(x.mm, U))) + (x.hrs > 1 ? " in " + x.hrs + " h" : "") + "</td>" + (M.hasPop ? "<td>" + (W.popText(x.pop, x.popq) || "–") + "</td>" : "") + "<td>" + F.wind(x.wind, U) + " " + W.compass(x.dir) + "</td><td>" + Math.round(x.hum) + "%</td><td>" + Math.round(x.cloud) + "%</td><td>" + F.pres(x.pres, U) + "</td><td>" + (x.uv == null ? "–" : Math.round(x.uv)) + "</td></tr>"; }).join("") + "</tbody></table>";
	}
	/* rows or across: the days (until picked: across when there is room) and the hourly table */
	var LAYS = { down: "☰ Down", across: "▥ Across" };
	function lay(k) { return S.lay[k] || (k === "days" && $("wx-days").clientWidth >= 640 ? "across" : "down"); }
	function paintLays() { root.querySelectorAll("[data-lay]").forEach(function (g) { var k = g.dataset.lay, on_ = lay(k); g.innerHTML = Object.keys(LAYS).map(function (v) { return '<button type="button" data-l="' + v + '" aria-pressed="' + (v === on_) + '">' + LAYS[v] + "</button>"; }).join(""); }); }
	function paintAgo() { if (M) $("wx-ago").textContent = "Forecast checked " + ago(M.b.t) + (M.b.d.up ? ", made " + clock(Date.parse(M.b.d.up)) + (M.tz !== (Intl.DateTimeFormat().resolvedOptions().timeZone) ? " (all times are local to " + cur.n + ")" : "") : "") + "."; }
	var UL = { temp: "Temperature", wind: "Wind", rain: "Rain", pres: "Pressure", clock: "Clock" };
	function paintUnits() {
		$("wx-ut").innerHTML = [["c", "°C"], ["f", "°F"], ["b", "Both"]].map(function (v) { return '<button type="button" data-u="temp" data-v="' + v[0] + '" aria-pressed="' + (U.temp === v[0]) + '">' + v[1] + "</button>"; }).join("");
		$("wx-units").innerHTML = Object.keys(UL).map(function (k) { return "<div><span>" + UL[k] + '</span><div class="wx-tabs" role="group" aria-label="' + UL[k] + '">' + Object.keys(W.UNITS[k]).map(function (v) { return '<button type="button" data-u="' + k + '" data-v="' + v + '" aria-pressed="' + (U[k] === v) + '">' + W.UNITS[k][v] + "</button>"; }).join("") + "</div></div>"; }).join("");
	}

	/* ---- search ---- */
	var towns = null, near = null, hits = [], sel = -1, tp = null;
	function getTowns() { if (!tp) tp = fetch(TOWNS).then(function (r) { if (!r.ok) throw new Error("x"); return r.json(); }).then(function (j) { towns = new W.Towns(j); near = new window.MESGalleryMeta.Places(j); return towns; }).catch(function (e) { tp = null; throw e; }); return tp; }
	function list(open_) { var l = $("wx-list"); l.hidden = !open_; $("wx-q").setAttribute("aria-expanded", String(!!open_)); if (!open_) $("wx-q").removeAttribute("aria-activedescendant"); }
	function search() {
		var q = $("wx-q").value; if (W.fold(q).length < 2) { hits = []; list(false); return; }
		if (!towns) { $("wx-list").innerHTML = '<div class="wx-opt wx-opt--none">Loading the list of towns…</div>'; list(true); getTowns().then(search, function () { $("wx-list").innerHTML = '<div class="wx-opt wx-opt--none">The list of towns could not be loaded. Check your connection and try again.</div>'; }); return; }
		hits = towns.find(q, 8); sel = hits.length ? 0 : -1; paintHits();
	}
	function paintHits() {
		$("wx-list").innerHTML = hits.length ? hits.map(function (h, i) { return '<div class="wx-opt" role="option" id="wx-o' + i + '" data-i="' + i + '" aria-selected="' + (i === sel) + '">' + esc(h.n) + " <small>" + esc(h.r) + "</small></div>"; }).join("") : '<div class="wx-opt wx-opt--none">No town of that name with 15,000 people or more. Try the nearest bigger town, or press Where I am.</div>';
		list(true); if (sel >= 0) { $("wx-q").setAttribute("aria-activedescendant", "wx-o" + sel); var o = $("wx-o" + sel); if (o.scrollIntoView) o.scrollIntoView({ block: "nearest" }); }
	}
	function pick(i) { var h = hits[i]; if (!h) return; list(false); $("wx-q").value = ""; $("wx-q").blur(); open(h); }
	$("wx-q").addEventListener("focus", function () { getTowns().catch(function () { /* said when typing */ }); });
	$("wx-q").addEventListener("input", search);
	$("wx-q").addEventListener("keydown", function (e) {
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (hits.length) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; paintHits(); } }
		else if (e.key === "Escape") { list(false); }
	});
	$("wx-sform").addEventListener("submit", function (e) { e.preventDefault(); if (hits.length) pick(Math.max(0, sel)); else search(); });
	$("wx-list").addEventListener("pointerdown", function (e) { e.preventDefault(); });
	$("wx-list").addEventListener("click", function (e) { var o = e.target.closest("[data-i]"); if (o) pick(+o.dataset.i); });
	document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".wx-sbox")) list(false); });

	/* ---- where I am: only on a click ---- */
	$("wx-here").addEventListener("click", function () {
		var G_ = HOST.geo || navigator.geolocation, b = this; if (!G_) { say("This browser cannot tell a page where it is. Search your town instead."); return; }
		b.disabled = true; say("Asking for your position…");
		G_.getCurrentPosition(function (g) {
			var c = W.cell(g.coords.latitude, g.coords.longitude); b.disabled = false; say(""); if (!c) return;
			var go = function () { var n = near && near.at(c.lat, c.lon); open({ lat: c.lat, lon: c.lon, n: n ? n.city || n.admin || n.country : "Where I am", r: n ? [n.city && n.admin !== n.city ? n.admin : "", n.country].filter(Boolean).join(", ") : "" }); };
			getTowns().then(go, go);
		}, function (e) { b.disabled = false; say(e && e.code === 1 ? "The position was not allowed. Search your town instead, or allow location for this " + (HOST.api ? "app in the phone's settings." : "site in the browser's settings.") : "Your position could not be found just now. Search your town instead."); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60e3 });
	});

	/* ---- clicks ---- */
	$("wx-saved").addEventListener("click", function (e) {
		var g = e.target.closest("[data-go]"), r = e.target.closest("[data-rm]");
		if (g) open(S.places[+g.dataset.go]); else if (r) { S.places.splice(+r.dataset.rm, 1); save(); paintSaved(); }
	});
	$("wx-star").addEventListener("click", function () {
		if (!cur) return; var i = S.places.findIndex(function (p) { return key(p) === key(cur); });
		if (i >= 0) S.places.splice(i, 1); else if (S.places.length >= 20) { toast("20 places is the most: remove one first"); return; } else S.places.push(cur);
		if (guess) { guess = false; S.cur = cur; say(""); } save(); paintSaved();
	});
	$("wx-metrics").addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; S.metric = b.dataset.m; save(); var sl = this.scrollLeft; paintTabs(); this.scrollLeft = sl; draw(); });
	function range() { cursor = null; paintTabs(); paintDays(); paintHours(); draw(); }
	$("wx-ranges").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (!b) return; day = null; if (b.dataset.r !== "day") { S.range = b.dataset.r; save(); } range(); });
	$("wx-days").addEventListener("click", function (e) { var b = e.target.closest("[data-d]"); if (!b) return; day = day === b.dataset.d ? null : b.dataset.d; range(); var f = $("wx-days").querySelector('[data-d="' + b.dataset.d + '"]'); if (f) f.focus({ preventScroll: true }); var r = $("wx-chart").getBoundingClientRect(); if (r.top < 60 || r.top > window.innerHeight - 120) $("wx-chartcard").scrollIntoView({ block: "center", behavior: "smooth" }); });
	$("wx-hours").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) { cursor = +b.dataset.t; read(); } });
	var ch = $("wx-chart");
	function move(e) { if (!G) return; var r = ch.getBoundingClientRect(), x = (e.clientX - r.left) * G.w / r.width; cursor = G.R[0] + Math.max(0, Math.min(1, (x - G.x0) / (G.x1 - G.x0))) * (G.R[1] - G.R[0]); read(); }
	ch.addEventListener("pointermove", move); ch.addEventListener("pointerdown", move);
	ch.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { cursor = null; read(); } });
	ch.addEventListener("keydown", function (e) { if (!G || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return; e.preventDefault(); var t = cursor == null ? Math.max(G.R[0], Date.now()) : cursor; cursor = Math.max(G.R[0], Math.min(G.R[1], Math.round(t / HR) * HR + (e.key === "ArrowLeft" ? -HR : HR) * (e.shiftKey ? 6 : 1))); read(); });
	$("wx-ub").addEventListener("click", function () { var s = $("wx-set"); s.hidden = !s.hidden; this.setAttribute("aria-expanded", String(!s.hidden)); });
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-lay] [data-l]"); if (!b) return; var g = b.closest("[data-lay]"), k = g.dataset.lay, v = b.dataset.l; S.lay[k] = v; save(); if (k === "days") paintDays(); else paintTable(); paintLays(); var f = g.querySelector('[data-l="' + v + '"]'); if (f) f.focus({ preventScroll: true }); });
	["wx-units", "wx-ut"].forEach(function (id) { $(id).addEventListener("click", function (e) { var b = e.target.closest("[data-u]"); if (!b) return; U[b.dataset.u] = b.dataset.v; S.up[b.dataset.u] = 1; save(); if (M) paint(); else paintUnits(); var f = $(id).querySelector('[data-u="' + b.dataset.u + '"][data-v="' + b.dataset.v + '"]'); if (f) f.focus({ preventScroll: true }); }); });
	$("wx-tbl").addEventListener("toggle", paintTable);
	$("wx-refresh").addEventListener("click", function () { if (!cur) return; var b = FC[key(cur)]; if (b && Date.now() < b.next && Date.now() - b.t < 5 * 60e3) toast("This is the newest forecast. The next one is due about " + clock(b.next) + "."); else load(cur, true); });
	$("wx-share").addEventListener("click", function () {
		if (!cur) return; var l = W.link(cur), words = M && M.words ? cur.n + ": " + M.words.lines[0] : cur.n;
		if (HOST.share) { HOST.share({ title: "Weather in " + cur.n, text: words, url: l }); return; }
		(navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(function () { toast("Link copied"); }, function () { window.prompt("Copy this link:", l); });
	});

	/* ---- keeping up to date: only while someone is looking ---- */
	setInterval(function () { if (document.hidden || !cur || !M) return; paintAgo(); if (Date.now() >= M.b.next && navigator.onLine !== false) load(cur); else if (cursor == null && Date.now() % (5 * 60e3) < 60e3) { paintNow(); draw(); tell(); } if (HOST.warm) warm(); }, 60e3);
	/* in the apps every saved place is kept fresh while the app is open, so it can be read later with no connection: one at a time, never before a new forecast is due */
	var warming = 0;
	function warm() {
		if (warming || document.hidden || navigator.onLine === false) return; var now = Date.now(), p = S.places.filter(function (q) { var o = FC[key(q)]; return (!cur || key(q) !== key(cur)) && (!o || now >= o.next) && now - (warm.at[key(q)] || 0) > 10 * 60e3; })[0]; if (!p) return;
		warming = 1; warm.at[key(p)] = now; ask(p).then(function (b) { if (b && b.d && b.d.rows) { keep(p, b); paintSaved(); tell(); } }).catch(function () { /* later */ }).then(function () { setTimeout(function () { warming = 0; warm(); }, 1200); });
	}
	warm.at = {}; if (HOST.warm) setTimeout(warm, 4000);
	function back() { if (document.hidden || !cur) return; if (M) paint(); if (!M || Date.now() >= M.b.next) load(cur); }
	document.addEventListener("visibilitychange", back); window.addEventListener("online", function () { if (cur && (!M || Date.now() >= M.b.next)) load(cur); });
	var raf = 0, lw = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = ch.clientWidth; if (w === lw) return; lw = w; cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }).observe(ch); else window.addEventListener("resize", draw);
	var dw = -1; if (window.ResizeObserver) new ResizeObserver(function () { var w = $("wx-days").clientWidth >= 640; if (w === dw || !M) { dw = w; return; } dw = w; if (!S.lay.days) requestAnimationFrame(paintDays); }).observe($("wx-days"));
	if (window.MESPanel) [["wx-chartcard", "wx-cb", "Chart"], ["wx-days", "wx-db", "Day by day"], ["wx-tbl", "wx-tb", "Every hour"]].forEach(function (q) { window.MESPanel.add($(q[0]), { bar: $(q[1]), title: q[2], onChange: function () { lw = 0; setTimeout(draw, 30); } }); });
	if (window.MESPanel) window.MESPanel.add($("wx-view"), { bar: $("wx-vb"), title: "Weather", remember: "weather", onChange: function () { lw = 0; setTimeout(draw, 30); } });

	/* ---- start: a link, the last place, a saved place, else a guess from the time zone ---- */
	paintUnits(); paintSaved();
	var asked = W.parseQuery(location.search);
	if (asked && history.replaceState) history.replaceState(null, "", location.pathname + (/[?&]live=1/.test(location.search) ? "?live=1" : "") + location.hash);
	if (asked) open(asked); else if (S.cur || S.places[0]) open(S.cur || S.places[0]);
	else {
		var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* none */ }
		fetch(DATA + "zones.json").then(function (r) { return r.json(); }).then(function (j) { if (cur) return; var c = j[z]; if (c) open({ lat: c[0], lon: c[1], n: window.CK.city(z), r: "" }, { guess: true }); else throw new Error("x"); })
			.catch(function () { if (cur) return; $("wx-name").textContent = "Choose a place"; $("wx-now").innerHTML = '<p class="wx-wait">Search your town above, or press Where I am.</p>'; $("wx-cols").setAttribute("aria-busy", "false"); });
	}
	window.MESWeatherDebug = { refresh: function () { $("wx-refresh").click(); }, cur: function () { return cur; }, units: function () { return U; }, tell: tell, repaint: function () { if (M) paint(); }, open: open, model: function () { return M; }, draw: draw, state: S, words: function () { return M && M.words; }, set: function (b) { show(b); } };
})();
