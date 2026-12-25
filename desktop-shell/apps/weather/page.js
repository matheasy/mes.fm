/* MES Weather for the desktop: joins the page to the menus and shows the temperature beside the clock (../../src/tray.js). No documents, nothing to save.
   Which place the menu bar / tray shows is chosen in Units (weather-app/glance.js), the short text is weather-app/brief.js. */
(function () {
	"use strict";
	var D = window.MESDesk, W = window.MESWeatherDebug, G = window.MESGlance, X = window.MESWxBrief, $ = function (id) { return document.getElementById(id); }; if (!D || !W || !G) return;
	var B = D.bridge, BAR = B.win ? "tray" : "menu bar", TEMP = "mes-weather:bartemp", last = "";
	function on(k) { try { return localStorage.getItem(k) !== "0"; } catch (e) { return true; } }
	function say(t) { var m = $("wx-msg"); m.textContent = t; m.hidden = !t; clearTimeout(say.t); say.t = setTimeout(function () { if (m.textContent === t) m.hidden = true; }, 6000); }
	/* Windows has no room for words beside a tray icon: the number is the icon */
	function badge(t) {
		if (!B.win) return undefined; if (!t) return ""; var dark = matchMedia("(prefers-color-scheme: dark)").matches, k = t + dark; if (badge.k === k) return badge.v;
		var c = document.createElement("canvas"), g = c.getContext("2d"), n = t.replace("\u00b0", ""); c.width = c.height = 64; g.fillStyle = "#0b63a5"; g.beginPath(); g.roundRect(0, 0, 64, 64, 12); g.fill(); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
		g.font = "700 " + (n.length > 2 ? 34 : 46) + "px 'Segoe UI',sans-serif"; g.fillText(n, 32, 35); badge.k = k; return (badge.v = c.toDataURL());
	}
	function line(p, u) { var b = X.brief(p.rows, Date.now(), p.tz, u); return b && { key: p.lat + "," + p.lon, label: p.n, time: b.temp + "  " + b.text + ", " + b.rain.charAt(0).toLowerCase() + b.rain.slice(1), temp: b.temp, state: "run", acts: [["show", "Open"], ["bar", "Show This One in the " + (B.win ? "Tray" : "Menu Bar")]] }; }
	function push() {
		var g = G.now; if (!g) return; var u = g.units, a = line(g, u), l = (g.places || []).filter(function (p) { return p.lat !== g.lat || p.lon !== g.lon; }).map(function (p) { return line(p, u); }).filter(Boolean), t = a && on(TEMP) ? a.temp : "";
		var s = { items: (a ? [a] : []).concat(l), title: t, ring: [], run: false, alarm: false, badge: badge(t) }, k = JSON.stringify(s); if (k !== last) { last = k; D.call("live", s).catch(function () { last = ""; }); }
	}
	G.often = true; G.on = push; setInterval(push, 60e3);
	B.onAct(function (what, arg) {
		if (what === "refresh") $("wx-refresh").click(); else if (what === "wake") { G.tell(true); if (W.model() && Date.now() >= W.model().b.next) W.refresh(); }
		else if (what === "item") { var c = String(arg.key).split(","), p = G.now && [G.now].concat(G.now.places || []).filter(function (q) { return q.lat === +c[0] && q.lon === +c[1]; })[0]; if (!p) return; if (arg.act === "bar") bar(p); else W.open({ lat: p.lat, lon: p.lon, n: p.n, r: p.r }); }
	});
	function bar(p) { var s = $("wx-glance"), k = p && window.MESWx.cell(p.lat, p.lon).key; if (!s || !k) return; if (![].some.call(s.options, function (o) { return o.value === k; })) k = ""; s.value = k; s.dispatchEvent(new Event("change")); }

	/* ---------- the switches, under Units ---------- */
	G.where = B.win ? "The tray shows" : "The menu bar shows"; var box = document.createElement("div"); box.className = "wx-desk"; box.innerHTML = '<label><input type="checkbox" id="dk-temp"> <span></span></label><label><input type="checkbox" id="dk-keep"> <span></span></label><label id="dk-loginl" hidden><input type="checkbox" id="dk-login"> <span>Open quietly when the computer starts</span></label>';
	box.querySelectorAll("span")[0].textContent = "Show the temperature in the " + BAR; box.querySelectorAll("span")[1].textContent = "Stay in the " + BAR + " when the window is closed"; $("wx-set").appendChild(box);
	$("dk-temp").checked = on(TEMP); $("dk-temp").addEventListener("change", function () { try { localStorage.setItem(TEMP, this.checked ? "1" : "0"); } catch (e) { /* not kept */ } push(); });
	D.call("tray").then(function (s) { $("dk-keep").checked = !s || !s.opts || s.opts.keep !== false; $("dk-loginl").hidden = !(s && s.canLogin); $("dk-login").checked = !!(s && s.login); }).catch(function () { });
	$("dk-keep").addEventListener("change", function () { D.call("tray", { opts: { keep: this.checked } }); });
	$("dk-login").addEventListener("change", function () { var b = this; D.call("tray", { login: b.checked }).then(function (s) { b.checked = !!s.login; }); });
	function click(q) { return function () { var e = document.querySelector(q); if (e) e.click(); }; }
	function unit(v) { return function () { var b = document.querySelector('#wx-units [data-u="temp"][data-v="' + v + '"]') || document.querySelector('#wx-ut [data-u="temp"][data-v="' + v + '"]'); if (b) b.click(); }; }
	document.addEventListener("keydown", function (e) { if (e.key !== "Escape") return; var f = document.querySelector("#wx .mes-pfill .mes-pbtn[aria-pressed=true]"); if (!f && !$("wx-set").hidden) $("wx-ub").click(); });
	D.app({
		doc: function () { return null; }, empty: function () { return true; }, toast: say, menuKeys: "fdrlt123,",
		cmd: {
			find: function () { $("wx").scrollTo({ top: 0 }); $("wx-q").focus(); $("wx-q").select(); }, star: click("#wx-star"), refresh: click("#wx-refresh"), link: click("#wx-share"), "r-24": click('#wx-ranges [data-r="24"]'), "r-48": click('#wx-ranges [data-r="48"]'), "r-all": click('#wx-ranges [data-r="all"]'),
			chart: function () { document.querySelector("#wx-cb .mes-pbtn").click(); }, table: function () { var t = $("wx-tbl"); t.open = !t.open; if (t.open) t.scrollIntoView({ block: "start" }); }, c: unit("c"), f: unit("f"), units: function () { if ($("wx-set").hidden) $("wx-ub").click(); $("wx").scrollTo({ top: 0 }); }
		}
	});
	G.tell(true); push();
})();
