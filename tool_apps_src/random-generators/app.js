/* MES Random Generators: the page. lib.js = MESRG (engine), data.js = word lists, ../random/lib.js = MESRand (random numbers). */
(function () {
	"use strict";
	var L = window.MESRG, R = window.MESRand, D = window.MESRGData, $ = function (i) { return document.getElementById("rg-" + i); };
	if (!$("main")) return;
	var KEY = "mes-random-generators:v1", SV = {}; try { SV = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { /* private window */ }
	SV.o = SV.o || {}; SV.fav = SV.fav || []; SV.hist = SV.hist || [];
	function save() { try { localStorage.setItem(KEY, JSON.stringify(SV)); } catch (e) { /* full or blocked: the page still works */ } }
	var g, o, steps = [], res = null, locks = {}, geo = null, geoP = null, rot = 0, spinT = 0, tick = 0, left = 0, calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var tt; function toast(t) { var e = $("toast"), host = document.fullscreenElement || document.querySelector(".mes-pfill") || $("main").parentNode; if (e.parentNode !== host) host.appendChild(e); e.textContent = t; e.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { e.classList.remove("tu-toast--show"); }, 2200); }
	function copy(t, m) { function old() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m || "Copied"); } catch (e) { toast("Copying is blocked here"); } a.remove(); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(m || "Copied"); }, old); else old(); }
	function file(name, text, type) { var a = document.createElement("a"), u = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: type || "text/plain;charset=utf-8" })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }

	/* ---------- the world map (Natural Earth shapes, public domain, shared with mes.fm/maps) ---------- */
	function loadGeo() {
		if (geoP) return geoP;
		geoP = fetch("/maps/data/countries-110m.json").then(function (r) { return r.json(); }).then(function (t) {
			geo = L.readGeo(t);
			return geo;
		}).catch(function () { geoP = null; return null; });
		return geoP;
	}
	var mapPath = "";
	function mapSvg(items) {
		if (!mapPath && geo) mapPath = geo.map(function (c) { return c.p.map(function (p) { return p.map(function (r) { var hi = Math.max.apply(null, r.map(function (q) { return q[0]; })), lo = Math.min.apply(null, r.map(function (q) { return q[0]; })); return [0].concat(hi > 180.01 ? [-360] : [], lo < -180.01 ? [360] : []).map(function (s) { return "M" + r.map(function (q) { return ((q[0] + s + 180) * 2).toFixed(1) + " " + ((90 - q[1]) * 2).toFixed(1); }).join("L") + "z"; }).join(""); }).join(""); }).join(""); }).join("") + "M0 349H720V360H0z";
		var gr = ""; for (var i = 1; i < 12; i++) gr += "M" + i * 60 + " 0V360"; for (i = 1; i < 6; i++) gr += "M0 " + i * 60 + "H720";
		return '<svg class="rg-map" viewBox="0 0 720 360" role="img" aria-label="World map with the chosen places"><rect class="sea" width="720" height="360"/><path class="land" d="' + mapPath + '"/><path class="grat" d="' + gr + '"/>' + items.map(function (p, i) { var x = (p.lon + 180) * 2, y = (90 - p.lat) * 2; return '<circle class="pin" cx="' + x + '" cy="' + y + '" r="6"/>' + (items.length > 1 ? '<text x="' + (x + 8) + '" y="' + (y + 4) + '">' + (i + 1) + "</text>" : ""); }).join("") + "</svg>";
	}

	/* ---------- drawing the results ---------- */
	function hueC(h, s, l) { var c = L.hsl2rgb(h, s, l); while (l > 12 && L.contrast(c, [255, 255, 255]) < 5) c = L.hsl2rgb(h, s, --l); return L.hex(c); }   // dark enough for white words on it
	function inner(it, i) {
		var t = '<span class="rg-t">' + esc(it.t) + "</span>", s = it.s ? '<span class="rg-s">' + esc(it.s) + "</span>" : "";
		if (it.k === "word") return (it.e ? '<span class="rg-e">' + it.e + "</span>" : "") + t + s;
		if (it.k === "pic") return '<span class="rg-e">' + it.e + "</span>" + t + (it.s2 ? '<span class="rg-s">' + esc(it.s2) + "</span>" : "") + (it.quiz ? '<span class="rg-s rg-hid" data-a="' + esc(it.s) + '">Press to see the capital</span>' : s);
		if (it.k === "name") return '<span class="rg-av" style="background:' + hueC(it.hue, 55, 36) + '">' + esc(it.ini) + "</span>" + t + s;
		if (it.k === "color") return t + '<span class="rg-s">' + esc(it.name) + "</span><span class=\"rg-s\">rgb " + it.rgb.join(", ") + "<br>hsl " + it.hsl[0] + ", " + it.hsl[1] + "%, " + it.hsl[2] + "%</span>";
		if (it.k === "art") return it.svg + (g.id === "monsters" ? t : "") + s;
		if (it.k === "story") return '<span class="rg-parts">' + it.parts.map(function (p) { return "<b>" + p[0] + " " + p[1] + "</b><span>" + esc(p[2]) + "</span>"; }).join("") + "</span>";
		if (it.k === "wyr") return '<span class="rg-s">Would you rather</span><span class="rg-wyr"><span>' + esc(it.a) + "</span><i>or</i><span>" + esc(it.b) + "</span></span>";
		if (it.k === "ball") return '<span class="rg-ball"><b>' + esc(it.t) + "</b></span>";
		if (it.k === "date") return '<span class="rg-date"><span>' + it.mm + " " + it.yy + "</span><b>" + it.dd + '</b></span><span class="rg-s">' + it.wd + "</span>";
		if (it.k === "clock") { var k = "", a, q; for (q = 0; q < 12; q++) k += '<line class="k" x1="50" y1="8" x2="50" y2="14" transform="rotate(' + q * 30 + ' 50 50)"/>'; a = it.m * 6; return '<svg class="rg-clock" viewBox="0 0 100 100" aria-hidden="true"><circle class="f" cx="50" cy="50" r="46"/>' + k + '<line class="h" x1="50" y1="50" x2="50" y2="27" transform="rotate(' + ((it.h % 12) * 30 + it.m / 2) + ' 50 50)"/><line class="m" x1="50" y1="50" x2="50" y2="14" transform="rotate(' + a + ' 50 50)"/></svg>' + t + s; }
		if (it.k === "place") return '<span class="rg-t">' + (res.items.length > 1 ? i + 1 + ". " : "") + esc(it.s || "Point") + '</span><span class="rg-s">' + esc(it.t) + "</span>";
		if (it.k === "code") return t + '<span class="rg-s">' + (it.bits >= 80 ? "very hard to guess" : it.bits >= 50 ? "hard to guess" : "fine for vouchers, not for passwords") + "</span>";
		return t + s;
	}
	function kindClass(it) { return { quote: "word", line: "line", big: "big", art: "art", pal: "pal", color: "color", story: "story", code: "code", name: "name" }[it.k] || it.k; }
	function isFav(t) { return SV.fav.some(function (f) { return f.t === t && f.g === g.id; }); }
	function favText(it) { return it.k === "pic" ? it.e + " " + it.t : it.t; }
	function paint(fresh) {
		var out = $("out"), h = "", x = res && res.one; clearTimeout(spinT);
		if (!res) { out.innerHTML = '<p class="rg-notel">Press Draw.</p>'; return; }
		if (res.err) { out.innerHTML = '<p class="rg-err">' + esc(res.err) + "</p>"; return; }
		if (x && x.items) return wheel(x, fresh);
		if (x && x.teams) { out.innerHTML = (x.note ? '<p class="rg-notel">' + esc(x.note) + "</p>" : "") + '<div class="rg-teams">' + x.teams.map(function (t, i) { return '<div class="rg-team rg-in" style="--h:' + hueC(t.hue, 60, 33) + ";animation-delay:" + i * 60 + 'ms"><h4>' + esc(t.name) + "<small>" + t.p.length + (t.p.length === 1 ? " person" : " people") + (x.skill ? ", skill " + Math.round(t.sum * 10) / 10 : "") + "</small></h4><ul>" + t.p.map(function (n, j) { return "<li>" + (j === t.cap ? "⭐ <b>" + esc(n) + "</b>" : esc(n)) + "</li>"; }).join("") + "</ul></div>"; }).join("") + "</div>"; return; }
		if (x && x.pairs) { out.innerHTML = '<div class="rg-gifts">' + x.pairs.slice().sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (p, i) { return '<button type="button" class="rg-gift rg-in" aria-pressed="false" data-to="' + esc(p[1]) + '"><b>' + esc(p[0]) + "</b><span>🎁 press to see</span></button>"; }).join("") + "</div>"; return; }
		if (g.special === "table") { out.innerHTML = '<div class="rg-tblw" tabindex="0"><table class="tu-table"><thead><tr>' + g.head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + res.items.map(function (r) { return "<tr>" + r.cells.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; return; }
		var it0 = res.items[0], cls = it0.k === "line" || it0.k === "pal" || it0.k === "story" || it0.k === "wyr" ? " rg-grid--line" : it0.k === "art" ? " rg-grid--art" : it0.k === "big" ? " rg-grid--small" : "";
		if (o.q) h += '<p class="rg-q">' + esc(o.q) + "</p>";
		if (g.geo) h += mapSvg(res.items);
		if (res.short) h += '<p class="rg-notel">Only ' + res.items.length + " fit those options, so that is all of them.</p>";
		h += '<div class="rg-grid' + cls + '" data-n="' + res.items.length + '">' + res.items.map(function (it, i) {
			var lk = !!locks[i], st = it.k === "color" ? ' style="background:' + it.hex + ";border-color:" + it.hex + '"' : "", ink = it.k === "color" ? ' style="color:' + it.ink + '"' : "";
			var body = it.k === "pal" ? '<div class="rg-body"><span class="rg-pal">' + it.cols.map(function (c) { return '<button type="button" data-hex="' + c.hex + '" style="background:' + c.hex + ";color:" + c.ink + '" title="' + c.name + ": press to copy\">" + c.hex.slice(1) + "</button>"; }).join("") + '</span><span class="rg-s">' + esc(it.s) + "</span></div>"
				: '<button type="button" class="rg-body" data-i="' + i + '"' + ink + ' title="' + (it.quiz ? "Show the answer" : it.k === "art" ? "Save the picture" : it.href ? "Look it up in the dictionary" : it.k === "place" ? "Open the map" : "Copy") + '">' + inner(it, i) + "</button>";
			if (it.k === "color") body = body.replace(/class="rg-s"/g, 'class="rg-s" style="color:' + it.ink + '"').replace('class="rg-t"', 'class="rg-t" style="color:' + it.ink + '"');
			return '<div class="rg-it rg-it--' + kindClass(it) + (lk ? " is-lock" : "") + (fresh && !lk ? " rg-in" : "") + '"' + (st || (fresh ? ' style="animation-delay:' + Math.min(i, 14) * 35 + 'ms"' : "")) + ">" + body + '<div class="rg-ctl"' + "><button type=\"button\" data-lock=\"" + i + '" aria-pressed="' + lk + '"' + ink + ' title="' + (lk ? "Locked: it stays when you draw again" : "Lock: keep this one and draw the others again") + '" aria-label="Lock">' + (lk ? "🔒" : "🔓") + '</button><button type="button" data-fav="' + i + '" aria-pressed="' + isFav(favText(it)) + '"' + ink + ' title="Save to your list" aria-label="Save">' + (isFav(favText(it)) ? "★" : "☆") + "</button></div></div>";
		}).join("") + "</div>";
		out.innerHTML = h;
	}
	function wheel(x, fresh) {
		var tot = x.items.reduce(function (s, a) { return s + a.w; }, 0), at = 0, n = x.items.length, s = "";
		x.items.forEach(function (a, i) {
			var a0 = at / tot * Math.PI * 2, a1 = (at + a.w) / tot * Math.PI * 2, mid = (a0 + a1) / 2, big = a1 - a0 > Math.PI ? 1 : 0; at += a.w;
			var hue = Math.round(i * 360 / n * (n > 6 && n % 2 ? 1 : 1) + (i % 2) * 24 + 262) % 360, c = hueC(hue, 64, i % 2 ? 46 : 38), fs = Math.max(6, Math.min(21, (a1 - a0) * 95)), txt = a.n.length > 18 ? a.n.slice(0, 17) + "…" : a.n;
			s += '<path d="M200 200L' + (200 + 192 * Math.sin(a0)).toFixed(2) + " " + (200 - 192 * Math.cos(a0)).toFixed(2) + "A192 192 0 " + big + " 1 " + (200 + 192 * Math.sin(a1)).toFixed(2) + " " + (200 - 192 * Math.cos(a1)).toFixed(2) + 'z" fill="' + c + '" stroke="#ffffff" stroke-width="' + (n > 40 ? 0.5 : 1.5) + '"/>' + (n <= 90 ? '<text x="' + 184 + '" y="0" transform="translate(200 200) rotate(' + (mid * 180 / Math.PI - 90).toFixed(2) + ')" text-anchor="end" dominant-baseline="central" font-size="' + fs.toFixed(1) + '" font-weight="700" fill="#ffffff">' + esc(txt) + "</text>" : "");
		});
		var end = -x.frac * 360, prev = rot, out = $("out");
		out.innerHTML = '<div class="rg-wheelbox"><div class="rg-ptr"></div><svg class="rg-wheel" viewBox="0 0 400 400" role="img" aria-label="Wheel with ' + n + ' choices">' + s + '<circle cx="200" cy="200" r="22" fill="#ffffff" stroke="#1e2733" stroke-width="4"/></svg></div><p class="rg-win" id="rg-win" aria-live="assertive"></p>';
		var w = out.querySelector(".rg-wheel"), done = function () { var e = $("win"); if (e) e.innerHTML = "🎉 " + esc(x.items[x.i].n) + "<small>chance: " + (Math.round(x.share * 1000) / 10) + "%</small>"; };
		if (!fresh || calm || document.hidden) { rot = end; w.style.transition = "none"; w.style.transform = "rotate(" + end + "deg)"; done(); return; }
		rot = end; w.style.transition = "none"; w.style.transform = "rotate(" + (prev % 360) + "deg)"; w.getBoundingClientRect(); w.style.transition = "";
		var from = prev % 360, to = end; while (to < from + 1440) to += 360; w.style.transform = "rotate(" + to + "deg)"; rot = to; spinT = setTimeout(done, 4050);
	}

	/* ---------- options ---------- */
	function field(x) {
		var id = "rg-o-" + x.k, v = o[x.k];
		if (x.type === "sel") return '<div class="tu-field"><label for="' + id + '">' + esc(x.label) + '</label><select id="' + id + '" class="tu-select" data-k="' + x.k + '">' + L.choices(x).map(function (c) { return '<option value="' + esc(c[0]) + '"' + (c[0] === v ? " selected" : "") + ">" + esc(c[1]) + "</option>"; }).join("") + "</select></div>";
		if (x.type === "check") return '<label class="rg-check"><input type="checkbox" id="' + id + '" data-k="' + x.k + '"' + (v ? " checked" : "") + "> " + esc(x.label) + "</label>";
		if (x.type === "area") return '<div class="tu-field rg-farea"><label for="' + id + '">' + esc(x.label) + '</label><textarea id="' + id + '" class="tu-input" data-k="' + x.k + '" spellcheck="false" placeholder="' + esc(x.ph) + '">' + esc(v) + "</textarea></div>";
		if (x.type === "num") return '<div class="tu-field rg-fnum"><label for="' + id + '">' + esc(x.label) + '</label><input id="' + id + '" class="tu-input" data-k="' + x.k + '" type="text" inputmode="numeric" autocomplete="off" value="' + esc(v) + '"' + (x.d === "" ? ' placeholder="any"' : "") + "></div>";
		return '<div class="tu-field' + (x.max > 60 ? " rg-farea" : "") + '"><label for="' + id + '">' + esc(x.label) + '</label><input id="' + id + '" class="tu-input" data-k="' + x.k + '" type="' + (x.type === "text" ? "text" : x.type) + '" autocomplete="off" value="' + esc(v) + '"' + (x.ph ? ' placeholder="' + esc(x.ph) + '"' : "") + "></div>";
	}
	function paintOpts() { $("opts").innerHTML = g.opts.map(field).join(""); if (window.MESSelect) window.MESSelect.auto($("opts"), 10); $("n").value = o.n; $("less").disabled = o.n <= 1; $("more").disabled = o.n >= g.n[1]; marks(); }
	function marks() { [].forEach.call($("ex").children, function (b, i) { var e = L.clean(g, Object.assign({}, L.defaults(g), g.ex[i][1])); b.setAttribute("aria-pressed", String(JSON.stringify(e) === JSON.stringify(L.clean(g, o)))); }); }
	function hasList() { return g.opts.some(function (x) { return x.priv; }); }
	function open(id, opts, st, quiet) {
		g = L.gen(id) || L.gen("words"); stopTimer(); o = L.clean(g, opts || SV.o[g.id] || {}); locks = {}; rot = 0; SV.last = g.id;
		$("ico").textContent = g.icon; $("title").textContent = g.name; $("about").textContent = g.about; $("sel").value = g.id;
		$("nbox").hidden = g.n[1] === 1; $("draw").textContent = g.id === "wheel" ? "🎡 Spin" : g.id === "teams" ? "👥 Make teams" : g.id === "gifts" ? "🎁 Draw names" : g.id === "yesno" ? "🎱 Ask" : "🎲 Draw";
		$("ex").innerHTML = g.ex.map(function (e, i) { return '<button type="button" class="tu-chip" data-ex="' + i + '">' + esc(e[0]) + "</button>"; }).join("");
		$("use").innerHTML = g.use.map(function (u) { return "<li>" + esc(u).replace(/mes\.fm\/([a-z-]+)/g, '<a href="/$1">mes.fm/$1</a>') + "</li>"; }).join("");
		$("timer").hidden = !g.timer; timerText(); $("link").hidden = !!g.secret || hasList(); $("linkl").hidden = !hasList();
		paintOpts(); tilesMark();
		if (st && st.length) { steps = st; need(function () { res = L.run(g.id, o, steps, { geo: geo }); paint(true); }); } else draw(quiet ? "quiet" : "");
	}
	function need(fn) { if (g.geo && !geo) { $("out").innerHTML = '<p class="rg-notel">Loading the map…</p>'; loadGeo().then(function (x) { if (!x) toast("The map could not be loaded, so countries are not named."); fn(); }); } else fn(); }
	function hint() { $("hint").textContent = g.special ? (g.id === "wheel" ? "Or press the space bar." : "") : Object.keys(locks).length ? "🔒 " + Object.keys(locks).length + " locked: Draw changes only the others." : "Space bar = draw. 🔓 keeps one while the others change, ☆ saves it."; }
	function address() { if (!history.replaceState) return; try { history.replaceState(history.state, "", location.pathname + L.encode(g.id, o, hasList() ? [] : steps, false)); } catch (e) { /* file: pages */ } }
	function draw(how) {
		var keep = Object.keys(locks).map(Number);
		if (g.id === "wheel" && o.rm && how !== "quiet" && res && res.one && res.one.items && !how) { var gone = false; o.list = o.list.split("\n").filter(function (l) { if (!gone && L.parseWheel(l)[0] && L.parseWheel(l)[0].n === res.one.items[res.one.i].n) { gone = true; return false; } return true; }).join("\n"); var ta = $("o-list"); if (ta) ta.value = o.list; }
		var st = { s: L.newSeed(), k: keep };
		need(function () {
			if (g.secret) res = L.draw(g, o, R.cryptoRng(), keep.reduce(function (a, i) { a[i] = res.items[i]; return a; }, {}), {});
			else if (keep.length && steps.length && steps.length < 40) { steps = steps.concat([st]); res = L.run(g.id, o, steps, { geo: geo }); }
			else { if (keep.length) { locks = {}; toast("Too many locked draws in a row: starting fresh"); } steps = [{ s: st.s, k: [] }]; res = L.run(g.id, o, steps, { geo: geo }); }
			if (res.items) Object.keys(locks).forEach(function (i) { if (+i >= res.items.length) delete locks[i]; });
			SV.o[g.id] = o; if (how !== "quiet" && !res.err && !g.secret && g.id !== "gifts" && g.special !== "table") { SV.hist.unshift({ g: g.id, t: L.textOf(g.id, res, o).slice(0, 400) }); SV.hist = SV.hist.slice(0, 30); paintHist(); }
			save(); paint(how !== "quiet"); hint(); address(); marks();
		});
	}
	function setOpt(k, v) { var b = o.n; o[k] = v; o = L.clean(g, o); if (k !== "n") o.n = b; locks = {}; }

	/* ---------- tiles ---------- */
	function sample(x) {
		var r = L.run(x.id, { n: x.id === "emoji" || x.id === "colors" ? 5 : x.id === "art" || x.id === "monsters" ? 2 : x.id === "words" || x.id === "animals" || x.id === "countries" ? 3 : x.id === "letters" ? 4 : 1 }, [{ s: L.newSeed() }], {}), it = r.items;
		if (x.id === "teams") return "Ann, Chloe, Dev 🆚 Ben, Ella, Finn"; if (x.id === "wheel") return "🎉 " + esc(r.one.items[r.one.i].n); if (x.id === "gifts") return "Ann 🎁 → ?"; if (x.id === "testdata") return esc(it[0].cells.slice(1, 4).join(", ")); if (x.id === "places") return esc(it[0].t); if (!it) return "";
		if (it[0].k === "color") return it.map(function (c) { return '<i style="background:' + c.hex + '"></i>'; }).join(""); if (it[0].k === "pal") return it[0].cols.map(function (c) { return '<i style="background:' + c.hex + '"></i>'; }).join(""); if (it[0].k === "art") return it.map(function (a) { return a.svg; }).join("");
		return esc(it.map(function (a) { return a.k === "pic" || a.e ? a.e + " " + a.t : a.t; }).join(x.id === "emoji" || x.id === "letters" ? " " : ", ")).slice(0, 150);
	}
	function tiles() {
		var groups = [], by = {}; L.G.forEach(function (x) { if (!by[x.group]) { by[x.group] = ""; groups.push(x.group); } by[x.group] += '<a class="rg-tile" href="' + esc(L.encode(x.id, {}, [])) + '" data-g="' + x.id + '" data-f="' + esc((x.name + " " + x.about + " " + x.ex.map(function (e) { return e[0]; }).join(" ") + " " + x.opts.map(function (q) { return q.type === "sel" ? L.choices(q).map(function (c) { return c[1]; }).join(" ") : ""; }).join(" ")).toLowerCase()) + '"><span aria-hidden="true">' + x.icon + "</span><b>" + esc(x.name) + '</b><span class="rg-samp">' + sample(x) + "</span></a>"; });
		by["Numbers and games"] = L.LINKS.map(function (x) { return '<a class="rg-tile" href="' + x[2] + '" data-f="' + esc((x[1] + " " + x[3]).toLowerCase()) + '"><span aria-hidden="true">' + x[0] + "</span><b>" + esc(x[1]) + '</b><span class="rg-samp">' + esc(x[3]) + "</span></a>"; }).join(""); groups.push("Numbers and games");
		$("tiles").innerHTML = groups.map(function (n) { return '<div class="rg-grp"><h3 class="rg-gh">' + esc(n) + '</h3><div class="rg-tg">' + by[n] + "</div></div>"; }).join(""); find(); tilesMark();
	}
	function tilesMark() { [].forEach.call($("tiles").querySelectorAll("[data-g]"), function (a) { if (a.getAttribute("data-g") === g.id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }); }
	function find() { var q = $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean), any = false; [].forEach.call($("tiles").children, function (gp) { var s = false; [].forEach.call(gp.querySelectorAll(".rg-tile"), function (t) { var y = q.every(function (w) { return t.getAttribute("data-f").indexOf(w) >= 0; }); t.hidden = !y; if (y) s = any = true; }); gp.hidden = !s; }); $("none").hidden = any; }

	/* ---------- saved + history ---------- */
	function paintFav() { $("favs").innerHTML = SV.fav.length ? SV.fav.map(function (f, i) { return "<li><span>" + (L.gen(f.g) ? L.gen(f.g).icon + " " : "") + esc(f.t) + '</span><button type="button" data-fc="' + i + '">Copy</button><button type="button" data-fx="' + i + '" aria-label="Remove">✕</button></li>'; }).join("") : "<li><span>Nothing saved yet. Press ☆ on a result you like.</span></li>"; $("favcopy").hidden = $("favclear").hidden = !SV.fav.length; }
	function paintHist() { $("hist").innerHTML = SV.hist.length ? SV.hist.map(function (f, i) { return "<li><span>" + (L.gen(f.g) ? L.gen(f.g).icon + " " : "") + esc(f.t) + '</span><button type="button" data-hc="' + i + '">Copy</button></li>'; }).join("") : "<li><span>No draws yet.</span></li>"; }

	/* ---------- timer ---------- */
	function mmss(s) { return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function timerText() { $("timer").textContent = tick ? "⏱ " + mmss(left) + " · stop" : "⏱ Start " + (g.timer >= 120 ? g.timer / 60 + " minutes" : g.timer + " seconds"); }
	function stopTimer() { clearInterval(tick); tick = 0; }
	function beep() { try { var C = new (window.AudioContext || window.webkitAudioContext)(), q = C.createOscillator(), v = C.createGain(); q.frequency.value = 660; v.gain.setValueAtTime(0.2, C.currentTime); v.gain.exponentialRampToValueAtTime(0.001, C.currentTime + 0.9); q.connect(v); v.connect(C.destination); q.start(); q.stop(C.currentTime + 0.9); setTimeout(function () { C.close(); }, 1200); } catch (e) { /* no sound here */ } }

	/* ---------- wiring ---------- */
	$("sel").innerHTML = (function () { var h = "", last = ""; L.G.forEach(function (x) { if (x.group !== last) { h += (last ? "</optgroup>" : "") + '<optgroup label="' + x.group + '">'; last = x.group; } h += '<option value="' + x.id + '">' + x.icon + " " + esc(x.name) + "</option>"; }); return h + "</optgroup>"; })();
	if (window.MESSelect) window.MESSelect.enhance($("sel"), { placeholder: "Search generators…", noun: "generators" });
	$("sel").addEventListener("change", function () { open(this.value); });
	$("draw").addEventListener("click", function () { draw(); });
	function count(v) { var b = o.n; setOpt("n", v); if (o.n !== b || true) { paintOpts(); draw("n"); } }
	$("less").addEventListener("click", function () { count(o.n - 1); }); $("more").addEventListener("click", function () { count(o.n + 1); }); $("n").addEventListener("change", function () { count(this.value); });
	$("ex").addEventListener("click", function (e) { var b = e.target.closest("[data-ex]"); if (!b) return; o = L.clean(g, Object.assign({}, L.defaults(g), g.ex[+b.getAttribute("data-ex")][1])); locks = {}; paintOpts(); draw("ex"); });
	$("opts").addEventListener("change", function (e) { var k = e.target.getAttribute("data-k"); if (!k) return; setOpt(k, e.target.type === "checkbox" ? e.target.checked : e.target.value); if (e.target.type !== "checkbox") e.target.value = o[k]; if (g.id === "wheel" && k === "rm") { SV.o[g.id] = o; save(); marks(); return; } draw("opt"); });
	$("opts").addEventListener("input", function (e) { if (e.target.tagName === "TEXTAREA") { o[e.target.getAttribute("data-k")] = e.target.value; SV.o[g.id] = o; save(); } });
	function png(it, name) { var im = new Image(), c = document.createElement("canvas"); c.width = c.height = 1200; im.onload = function () { c.getContext("2d").drawImage(im, 0, 0, 1200, 1200); c.toBlob(function (b) { if (window.MESAppSave && window.MESAppSave.blob) window.MESAppSave.blob(b, name); else file(name, b); toast("Saved as a picture"); }, "image/png"); }; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(it.svg.replace("<svg ", '<svg width="1200" height="1200" ')); }
	$("out").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var i;
		if (b.hasAttribute("data-hex")) { copy(b.getAttribute("data-hex"), "Copied " + b.getAttribute("data-hex")); return; }
		if (b.classList.contains("rg-gift")) { var on = b.getAttribute("aria-pressed") !== "true"; [].forEach.call($("out").querySelectorAll(".rg-gift"), function (x) { x.setAttribute("aria-pressed", "false"); x.querySelector("span").textContent = "🎁 press to see"; }); if (on) { b.setAttribute("aria-pressed", "true"); b.querySelector("span").textContent = "gives to " + b.getAttribute("data-to") + " (press to hide)"; } return; }
		if (b.hasAttribute("data-lock")) { i = +b.getAttribute("data-lock"); if (locks[i]) delete locks[i]; else locks[i] = 1; paint(false); hint(); var nb = $("out").querySelector('[data-lock="' + i + '"]'); if (nb) nb.focus(); return; }
		if (b.hasAttribute("data-fav")) { i = +b.getAttribute("data-fav"); var t = favText(res.items[i]); if (isFav(t)) SV.fav = SV.fav.filter(function (f) { return f.t !== t || f.g !== g.id; }); else SV.fav.unshift({ g: g.id, t: t }); SV.fav = SV.fav.slice(0, 200); save(); paintFav(); paint(false); return; }
		if (b.hasAttribute("data-i")) {
			var it = res.items[+b.getAttribute("data-i")], hid = b.querySelector(".rg-hid");
			if (hid) { hid.textContent = hid.textContent === hid.getAttribute("data-a") ? "Press to see the capital" : hid.getAttribute("data-a"); return; }
			if (it.href) { window.open(it.href, "_blank", "noopener"); return; }
			if (it.k === "place") { window.open("https://www.openstreetmap.org/?mlat=" + it.lat + "&mlon=" + it.lon + "#map=6/" + it.lat + "/" + it.lon, "_blank", "noopener"); return; }
			if (it.k === "art") { png(it, "mes-" + g.id + ".png"); return; }
			copy(favText(it), "Copied");
		}
	});
	$("copy").addEventListener("click", function () { var t = L.textOf(g.id, res, o); if (t) copy(t, "Copied"); else toast("Nothing to copy yet"); });
	$("link").addEventListener("click", function () { copy("https://mes.fm/random-generators" + L.encode(g.id, o, steps, false), "Link copied: it opens this same result"); });
	$("linkl").addEventListener("click", function () { copy("https://mes.fm/random-generators" + L.encode(g.id, o, steps, true), "Link copied, with your list and this result in it"); });
	$("save").addEventListener("click", function () { var t = L.textOf(g.id, res, o), it = res && res.items && res.items[0]; if (!t) { toast("Nothing to save yet"); return; } if (it && it.k === "art") { if (res.items.length === 1) png(it, "mes-" + g.id + ".png"); else { var c = Math.ceil(Math.sqrt(res.items.length)), rws = Math.ceil(res.items.length / c); file("mes-" + g.id + ".svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + c * 420 + " " + rws * 420 + '">' + res.items.map(function (a, i) { return a.svg.replace("<svg ", '<svg x="' + (i % c) * 420 + '" y="' + Math.floor(i / c) * 420 + '" width="400" height="400" '); }).join("") + "</svg>", "image/svg+xml"); toast("Saved as one picture"); } return; } var csv = g.special === "table"; file("mes-" + g.id + (csv ? ".csv" : ".txt"), (csv ? "\ufeff" : "") + t, csv ? "text/csv;charset=utf-8" : ""); toast("Saved"); });
	$("timer").addEventListener("click", function () { if (tick) { stopTimer(); timerText(); return; } left = g.timer; tick = setInterval(function () { left--; if (left <= 0) { stopTimer(); beep(); toast("Time is up!"); } timerText(); }, 1000); timerText(); });
	$("tiles").addEventListener("click", function (e) { var a = e.target.closest("[data-g]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(a.getAttribute("data-g")); $("main").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }); });
	$("find").addEventListener("input", find); $("mix").addEventListener("click", tiles);
	$("favs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.hasAttribute("data-fc")) copy(SV.fav[+b.getAttribute("data-fc")].t); else { SV.fav.splice(+b.getAttribute("data-fx"), 1); save(); paintFav(); paint(false); } });
	$("hist").addEventListener("click", function (e) { var b = e.target.closest("[data-hc]"); if (b) copy(SV.hist[+b.getAttribute("data-hc")].t); });
	$("favcopy").addEventListener("click", function () { copy(SV.fav.map(function (f) { return f.t; }).join("\n")); });
	$("favclear").addEventListener("click", function () { if (this.textContent !== "Really clear?") { var b = this; b.textContent = "Really clear?"; setTimeout(function () { b.textContent = "Clear"; }, 3000); return; } SV.fav = []; save(); this.textContent = "Clear"; paintFav(); paint(false); });
	document.addEventListener("keydown", function (e) { if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey) return; var t = e.target; if (t && t.closest && t.closest("input, textarea, select, button, a, summary, [contenteditable], [role=listbox], [role=dialog]")) return; var r = $("main").getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; e.preventDefault(); draw(); });
	function panel() { if (window.MESPanel) window.MESPanel.add($("main"), { bar: $("bar"), stage: $("stage"), title: "Random Generators" }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	var q = L.decode(location.search, location.hash);
	open(q ? q.id : SV.last || "words", q ? Object.assign({}, SV.o[q.id] && !q.steps.length ? SV.o[q.id] : {}, q.o) : null, q && q.steps.length ? q.steps : null, true);
	hint(); tiles(); paintFav(); paintHist();
	window.__mesRG = { open: open, draw: draw, state: function () { return { g: g.id, o: o, res: res, steps: steps, locks: locks }; } };
})();
