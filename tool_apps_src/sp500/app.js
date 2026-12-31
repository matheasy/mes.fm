(function () {   // kept to itself: the page's own $ must not replace the site's jQuery $
	/* MES S&P 500 Tracker: the page. The maths is in lib.js (MESSP, tested by tool_apps_src/sp500-tests.js), the numbers come from /api/sp500. */
	var L = window.MESSP, KEY = "mes-sp500", SNAP = "/sp500/data/sample.json";
	var $ = function (id) { return document.getElementById(id); }, root = $("sp");
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function get(k, d) { try { var v = JSON.parse(localStorage.getItem(KEY + ":" + k)); return v == null ? d : v; } catch (e) { return d; } }
	function put(k, v) { try { localStorage.setItem(KEY + ":" + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
	var D = null, by = {}, idx = {}, snap = false, shared = null, shown = 60, H = {}, dlgSym = null, dlgR = "y1", dlgM = "pct", back = null;
	var V = Object.assign({ view: "table", list: "all", sec: "", per: "d1", rel: false, set: "over", cols: ["p", "d1", "ytd", "mc"], sk: "mc", sd: -1, size: "mc", cb: "rg", cmp: [["AAPL", 0], ["MSFT", 1], ["NVDA", 2]], cr: "y1", cm: "pct", one: true }, get("view", {}));
	if (!/^(table|map|tiles|sectors|chart|lists)$/.test(V.view)) V.view = "table"; if (!L.RET[V.per]) V.per = "d1"; if (!Array.isArray(V.cols)) V.cols = ["p", "d1"]; V.cols = V.cols.filter(function (k) { return L.COLS[k]; });
	if (!Array.isArray(V.cmp)) V.cmp = []; V.cmp = V.cmp.filter(function (x) { return Array.isArray(x) && L.SYM.test(x[0]) && x[1] >= 0 && x[1] < 6; }).slice(0, 6); if (!L.COLS[V.sk] && V.sk !== "s") V.sk = "mc"; if (!L.CHART.some(function (c) { return c[0] === V.cr; })) V.cr = "y1";
	var lists = L.cleanLists(get("lists", []));
	function keep() { put("view", V); }
	function keepLists() { if (!put("lists", lists)) toast("This browser did not let the page save your lists."); }
	function toast(t) { var e = $("sp-toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, 3200); }

	/* ---------- number formats ---------- */
	var nf = function (d) { return new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }, n2 = nf(2), n1 = nf(1), n0 = nf(0), DASH = '<span class="na" title="Not available at the source">–</span>';
	function big(v) { var u = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]]; for (var i = 0; i < 4; i++) if (v >= u[i][0]) return (v / u[i][0]).toFixed(v / u[i][0] >= 100 ? 0 : v / u[i][0] >= 10 ? 1 : 2) + u[i][1]; return String(v); }
	function pc(v, rel) { if (v == null) return "–"; var a = Math.abs(v); return (v > 0 ? "+" : v < 0 ? "−" : "") + (a >= 1000 ? n0 : a >= 100 ? n1 : n2).format(a) + (rel ? " pts" : "%"); }
	function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : ""; }
	function day(s, y) { var d = new Date(s + "T12:00:00Z"); return isNaN(d) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: y === false ? undefined : "numeric", timeZone: "UTC" }); }
	function dot(s) { return s === L.IDX ? "S&P 500" : s.replace("-", "."); }
	function val(o, k) { return L.val(o, k, V.rel, idx); }
	function isR() { return V.rel; }
	function cell(o, k) {
		var c = L.COLS[k], t = c[1], v = o === idx ? L.val(o, k) : val(o, k); if (t === "s") return o.w ? spark(o.w) : DASH; if (v == null) return DASH;
		if (t === "c") { var rel = V.rel && L.RET[k] && o !== idx; return '<span class="' + cls(v) + '">' + pc(v, rel).replace(" pts", "") + "</span>"; }
		if (t === "w") return v.toFixed(v < 0.1 ? 3 : 2) + "%";
		return t === "n" ? n2.format(v) : t === "p" ? (k === "vo" ? n1 : n2).format(v) + "%" : t === "x" ? n2.format(v) : t === "b" ? "$" + big(v) : t === "i" ? big(v) : t === "d" ? day(v) + (k === "ed" && o.ee ? '<span title="Estimated date">*</span>' : "") : t === "l" ? '<a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=' + esc(v) + '&amp;type=10-K" target="_blank" rel="noopener">Filings</a>' : esc(v);
	}
	/* both lines start at the same height: the share and the index from the share's first known week */
	function spark(w) {
		var a = L.grow(w), b = L.grow(w.map(function (v, i) { return v == null ? null : D.index.w[i]; })), all = a.concat(b).filter(L.ok), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), n = w.length - 1; if (all.length < 4) return DASH; if (hi === lo) hi = lo + 1;
		var p = function (s) { var o = "", pen = "M"; s.forEach(function (v, i) { if (v == null) { pen = "M"; return; } o += pen + (i / n * 100).toFixed(1) + " " + (29 - (v - lo) / (hi - lo) * 28).toFixed(1); pen = "L"; }); return o; };
		return '<svg class="sp-spk" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path class="i" d="' + p(b) + '"/><path d="' + p(a) + '"/></svg>';
	}

	/* ---------- which companies are on show ---------- */
	function listOf(id) { return id === "shared" ? shared : lists.filter(function (l) { return l.id === id; })[0]; }
	/* what a line is called: "GOOGL + GOOG" for a company with two share classes on one line */
	function lab(o) { return (o.all || [o.s]).map(dot).join(" + "); }
	function twins(s) { var o = by[s]; return o && o.cik ? D.rows.filter(function (x) { return x.cik === o.cik && x.s !== s; }) : []; }
	function rows() {
		var R = pickRows(); if (!V.one) return R; var h = {}; R.forEach(function (o) { h[o.s] = 1; });
		if (V.list === "all") R = D.rows.filter(function (o) { return h[o.s] || twins(o.s).some(function (x) { return h[x.s]; }); });
		return L.merge(R);
	}
	function pickRows() { if (!D) return []; var l = V.list === "all" ? null : listOf(V.list), q = $("sp-q").value, m = l && {}; if (l) l.s.forEach(function (s) { m[s] = 1; }); return D.rows.filter(function (o) { return (!m || m[o.s]) && (!V.sec || o.sec === V.sec) && (!q || L.find(o, q)); }); }
	function isFav(s) { return lists[0].s.indexOf(s) >= 0; }
	function star(s) { var f = isFav(s); return '<button type="button" class="sp-star" data-star="' + s + '" aria-pressed="' + f + '" aria-label="Favourite: ' + dot(s) + '">' + (f ? "★" : "☆") + "</button>"; }
	function toggle(l, s) { var i = l.s.indexOf(s); if (i >= 0) l.s.splice(i, 1); else l.s.push(s); keepLists(); fillLists(); }

	/* ---------- drawing ---------- */
	function perName() { return L.PER.filter(function (p) { return p[0] === V.per; })[0][1]; }
	function kpis() {
		var all = L.group(D.rows, V.per, idx), have = D.rows.filter(function (o) { return L.ok(o[V.per]); }), s = L.sortRows(have, V.per, -1, function (o, k) { return o[k]; }), a = s[0], z = s[s.length - 1], w = perName().toLowerCase();
		var who = function (o, t) { return o ? '<button type="button" class="sp-kpi" data-open="' + o.s + '"><small>' + t + ", " + w + "</small><b>" + dot(o.s) + ' <span class="' + cls(o[V.per]) + '">' + pc(o[V.per]) + "</span></b><small>" + esc(o.n) + "</small></button>" : ""; };
		$("sp-kpis").innerHTML = '<div class="sp-kpi"><small>S&amp;P 500, ' + day(D.day, false) + "</small><b>" + n2.format(idx.p) + '</b><small class="' + cls(idx.d1) + '">' + pc(idx.d1) + " on the day</small></div>" +
			'<div class="sp-kpi"><small>S&amp;P 500, ' + w + '</small><b class="' + cls(idx[V.per]) + '">' + pc(idx[V.per]) + "</b><small>Average company " + pc(all.avg) + "</small></div>" +
			'<div class="sp-kpi"><small>Up or down, ' + w + "</small><b>" + all.up + " up · " + all.down + ' down</b><span class="sp-split" aria-hidden="true"><i class="u" style="flex:' + all.up + '"></i><i style="flex:' + (all.have - all.up - all.down) + '"></i><i class="d" style="flex:' + all.down + '"></i></span></div>' +
			'<div class="sp-kpi"><small>Did better than the index</small><b>' + (all.beat == null ? "–" : all.beat + " of " + all.have) + "</b><small>" + (all.beat == null || !all.have ? "" : Math.round(all.beat / all.have * 100) + "%, " + w) + "</small></div>" + top10() + who(a, "Biggest rise") + who(z, "Biggest fall");
	}
	function top10() {
		var W = L.sortRows(L.merge(D.rows), "wi", -1, function (o, k) { return o[k]; }).slice(0, 10); if (!W[9] || !L.ok(W[9].wi)) return "";
		return '<div class="sp-kpi" title="' + esc(W.map(function (o) { return o.n + " " + o.wi.toFixed(1) + "%"; }).join(", ")) + '"><small>The 10 heaviest companies</small><b>' + W.reduce(function (t, o) { return t + o.wi; }, 0).toFixed(1) + "% of the index</b><small>" + esc(W[0].n) + " alone " + W[0].wi.toFixed(1) + "%</small></div>";
	}
	function colsNow() { if (V.set === "own") return V.cols; var s = L.SETS.filter(function (x) { return x[0] === V.set; })[0] || L.SETS[0]; return s[2]; }
	function title(k) { var c = L.COLS[k]; return (c[2] || c[0]) + (c[3] ? ". " + c[3] : ""); }
	function sorted(R) { return V.sk === "s" ? L.sortRows(R, "s", V.sd, function (o) { return o.s; }) : L.sortRows(R, V.sk, V.sd, val); }
	function table(R) {
		var C = colsNow();
		$("sp-sets").innerHTML = L.SETS.concat([["own", "My columns"]]).map(function (s) { return '<button type="button" data-set="' + s[0] + '" aria-pressed="' + (V.set === s[0]) + '">' + s[1] + "</button>"; }).join("");
		$("sp-pick").hidden = V.set !== "own"; if (V.set === "own" && !$("sp-pick").firstChild) $("sp-pick").innerHTML = Object.keys(L.COLS).map(function (k) { return '<label title="' + esc(title(k)) + '"><input type="checkbox" data-col="' + k + '"' + (V.cols.indexOf(k) >= 0 ? " checked" : "") + "> " + esc(L.COLS[k][2] || L.COLS[k][0]) + "</label>"; }).join("");
		var th = function (k, t, l, tip) { var on = V.sk === k, sort = k !== "sp"; return "<th" + (l ? ' class="l"' : "") + (on ? ' aria-sort="' + (V.sd > 0 ? "ascending" : "descending") + '"' : "") + ' title="' + esc(tip) + '">' + (sort ? '<button type="button" data-sort="' + k + '">' + t + (on ? (V.sd > 0 ? " ▲" : " ▼") : "") + "</button>" : "<span>" + t + "</span>") + "</th>"; };
		var txt = function (k) { return /^[tdl]$/.test(L.COLS[k][1]); };
		$("sp-table").tHead.innerHTML = "<tr>" + th("s", "Company", 1, "Sort by symbol") + C.map(function (k) { return th(k, esc(L.COLS[k][0]) + (V.rel && L.RET[k] ? " vs index" : ""), txt(k), title(k)); }).join("") + "</tr>";
		var tr = function (o, i) { return "<tr" + (i ? ' class="idx"' : "") + '><td><div class="sp-c1">' + (i ? '<span class="sp-star"></span><span class="sp-nm"><b>S&amp;P 500</b><small>the index itself</small></span>' : star(o.s) + '<button type="button" class="sp-nm" data-open="' + o.s + '" title="' + esc(o.n) + '"><b>' + lab(o) + "</b><small>" + esc(o.n) + (o.all ? " · " + o.all.length + " share classes" : "") + "</small></button>") + "</div></td>" + C.map(function (k) { return "<td" + (txt(k) ? ' class="l' + (L.COLS[k][1] === "t" ? " wrap" : "") + '"' : "") + ">" + (i && !(L.ok(idx[k]) || k === "oh") ? "" : cell(o, k)) + "</td>"; }).join("") + "</tr>"; };
		$("sp-table").tBodies[0].innerHTML = (R.length ? tr(idx, 1) : "") + sorted(R).map(function (o) { return tr(o, 0); }).join("") || '<tr><td colspan="' + (C.length + 1) + '"><div class="sp-empty">' + emptyText() + "</div></td></tr>";
		var all = V.one ? L.merge(D.rows).length : D.rows.length, tw = V.one && R.filter(function (o) { return o.all; }).length; $("sp-count").textContent = R.length + " of " + all + (V.one ? " companies" : " lines");
		$("sp-one").checked = V.one; $("sp-tnote").innerHTML = (D.wd ? "Weight = share of the SPY fund, which holds the index, on <b>" + day(D.wd) + "</b> (State Street). " : "") + (tw ? "On a line with two share classes the weight is both together; price and changes are those of the first one." : "");
	}
	function emptyText() { return V.list !== "all" && listOf(V.list) && !listOf(V.list).s.length ? "This list is empty. Choose “All companies” and press a star to add some." : "Nothing matches. Clear the search or choose another list or sector."; }

	/* heat map: the colour goes from grey to full at LIM (in % or points) */
	var LIM = { d1: 3, w1: 6, m1: 12, m3: 20, m6: 30, ytd: 40, y1: 40, y3: 100, y5: 150, y10: 300 }, POLE = { rg: [[176, 32, 48], [10, 122, 60]], bo: [[176, 82, 10], [27, 100, 190]] }, MID = [84, 92, 104];
	function colour(v) { if (v == null) return "repeating-linear-gradient(45deg,#5b6470 0 4px,#4a525d 4px 8px)"; var t = Math.min(1, Math.abs(v) / LIM[V.per]), p = POLE[V.cb === "bo" ? "bo" : "rg"][v > 0 ? 1 : 0]; return "rgb(" + MID.map(function (m, i) { return Math.round(m + (p[i] - m) * t); }).join(",") + ")"; }
	function map(R) {
		var sz = function (o) { return V.size === "eq" ? 1 : V.size === "wi" ? o.wi : o.wt; };
		var box = $("sp-map"), W = box.clientWidth, HH = box.clientHeight, eq = V.size === "eq", A = R.filter(function (o) { return L.ok(sz(o)); }), G = {}, out = "", sum = function (a) { return a.reduce(function (s, o) { return s + sz(o); }, 0); };
		A.forEach(function (o) { (G[o.sec] = G[o.sec] || []).push(o); });
		var S = Object.keys(G).map(function (k) { return { k: k, r: G[k].sort(function (a, b) { return (sz(b) || 0) - (sz(a) || 0); }), v: sum(G[k]) }; }).sort(function (a, b) { return b.v - a.v; });
		L.squarify(S.map(function (s) { return s.v; }), W, HH).forEach(function (q) {
			var s = S[q.i], h = q.h > 60 && q.w > 60 ? 18 : 0; if (h) out += '<button type="button" class="sp-sech" data-sec="' + esc(s.k) + '" style="left:' + q.x.toFixed(1) + "px;top:" + q.y.toFixed(1) + "px;width:" + q.w.toFixed(1) + 'px">' + esc(s.k) + "</button>";
			L.squarify(s.r.map(sz), q.w - 3, q.h - h - 3).forEach(function (c) {
				var o = s.r[c.i], v = val(o, V.per), f = Math.min(30, c.w / (dot(o.s).length * 0.72 + 0.6), c.h / 1.5), two = c.h > 28 && c.w > 40; if (two) f = Math.min(f, c.h / 2.4, (c.w - 4) / (pc(v, V.rel).replace(" pts", "").length * 0.5));
				out += '<button type="button" class="sp-cell" data-open="' + o.s + '" data-tip="' + o.s + '" aria-label="' + esc(o.n) + " " + pc(v, V.rel) + '" style="left:' + (q.x + c.x).toFixed(1) + "px;top:" + (q.y + h + c.y).toFixed(1) + "px;width:" + c.w.toFixed(1) + "px;height:" + c.h.toFixed(1) + "px;background:" + colour(v) + ";font-size:" + f.toFixed(1) + 'px">' + (f >= 8 ? "<b>" + dot(o.s) + "</b>" + (two && f >= 10 ? "<span>" + pc(v, V.rel).replace(" pts", "") + "</span>" : "") : "") + "</button>";
			});
		});
		box.innerHTML = out || '<div class="sp-empty">' + (R.length && !eq ? "The sizes are not loaded yet, or missing for these companies." : emptyText()) + "</div>";
		var p = POLE[V.cb === "bo" ? "bo" : "rg"], m = LIM[V.per], u = V.rel ? " pts" : "%"; $("sp-legend").innerHTML = "−" + m + u + ' <i style="background:linear-gradient(90deg,rgb(' + p[0] + "),rgb(" + MID + "),rgb(" + p[1] + '))"></i> +' + m + u + " " + (V.rel ? "against the index" : "") + ", " + perName().toLowerCase();
		var miss = R.length - A.length; $("sp-mapnote").textContent = "Press a company for its chart, a sector name to see only that sector." + (V.size === "wi" && D.wd ? " Size = weight in the index on " + day(D.wd) + "." : "") + (miss ? " Not drawn because the " + (V.size === "wi" ? "weight" : "market cap") + " is missing at the source: " + R.filter(function (o) { return !L.ok(sz(o)); }).map(function (o) { return dot(o.s); }).slice(0, 15).join(", ") + (miss > 15 ? " and " + (miss - 15) + " more" : "") + "." : "");
	}
	function tiles(R) {
		var S = sorted(R); $("sp-tsort").value = V.sk + (V.sd > 0 ? "+" : "-");
		$("sp-tiles").innerHTML = S.slice(0, shown).map(function (o) { var v = val(o, V.per); return '<div class="sp-tile" tabindex="0" role="button" data-open="' + o.s + '">' + star(o.s) + "<b>" + lab(o) + "</b><small>" + esc(o.n) + "</small>" + (o.w ? spark(o.w) : DASH) + '<div class="r"><span>' + (o.p == null ? DASH : "$" + n2.format(o.p)) + '</span><span class="' + cls(v) + '" title="' + perName() + '">' + pc(v, V.rel) + "</span></div></div>"; }).join("") || '<div class="sp-empty">' + emptyText() + "</div>";
		$("sp-more").hidden = S.length <= shown; $("sp-more").textContent = "Show more (" + (S.length - shown) + " left)";
	}
	function sectors(R) {
		var G = {}; R.forEach(function (o) { (G[o.sec] = G[o.sec] || []).push(o); });
		var S = Object.keys(G).map(function (k) { var a = L.capAvg(G[k], V.per); return { k: k, a: a == null ? null : V.rel ? (L.ok(idx[V.per]) ? L.r(a - idx[V.per]) : null) : a, w: G[k].every(function (o) { return !L.ok(o.wi); }) ? null : G[k].reduce(function (t, o) { return t + (o.wi || 0); }, 0), g: L.group(G[k], V.per, idx) }; }).sort(function (a, b) { return (b.a == null ? -1e9 : b.a) - (a.a == null ? -1e9 : a.a); });
		var ix = V.rel ? 0 : idx[V.per], vals = S.map(function (s) { return s.a; }).concat([0, ix]).filter(L.ok), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), span = (hi - lo) || 1; lo -= lo < 0 ? span * 0.16 : 0; hi += span * 0.16; var x = function (v) { return (v - lo) / (hi - lo) * 100; };
		$("sp-secnote").textContent = "Change over " + perName().toLowerCase() + (V.rel ? ", in points against the index" : "") + ", weighted by company size at the start. " + (V.rel ? "" : "The upright line is the S&P 500 (" + pc(ix) + "). ") + "Worked out from today’s members. Press a sector to see its companies.";
		$("sp-secs").innerHTML = S.map(function (s) { var g = s.g; return '<button type="button" class="sp-secr" data-sec="' + esc(s.k) + '"><span><b>' + esc(s.k) + "</b><small>" + g.n + (V.one ? g.n === 1 ? " company" : " companies" : g.n === 1 ? " line" : " lines") + (s.w == null ? "" : " · " + s.w.toFixed(1) + "% of the index") + '</small></span><span class="sp-track"><s style="left:' + x(0) + '%"></s>' + (s.a == null ? "<em>–</em>" : '<i class="' + (s.a < 0 ? "d" : "u") + '" style="left:' + Math.min(x(0), x(s.a)) + "%;width:" + Math.abs(x(s.a) - x(0)) + '%"></i><em style="' + (s.a < 0 ? "right:" + (100 - x(s.a)) : "left:" + x(s.a)) + '%">' + pc(s.a, V.rel) + "</em>") + (V.rel || !L.ok(ix) ? "" : '<u style="left:' + x(ix) + '%"></u>') + "</span><small>" + g.up + " up, " + g.down + " down" + (g.beat == null ? "" : "<br>" + g.beat + " of " + g.have + " beat the index") + "</small></button>"; }).join("") || '<div class="sp-empty">' + emptyText() + "</div>";
	}

	/* ---------- line chart (SVG): {t, s: [{n, c: css colour, v: [], dash}]}, unit "%" or "$" ---------- */
	function nice(lo, hi, n) { var raw = (hi - lo) / n || 1, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, st = (f > 5 ? 10 : f > 2 ? 5 : f > 1 ? 2 : 1) * p, o = []; for (var v = Math.ceil(lo / st) * st; v <= hi + st * 1e-6; v += st) o.push(Math.abs(v) < st * 1e-6 ? 0 : v); return o; }
	function chart(box, t, S, unit) {
		box._c = [t, S, unit]; var W = box.clientWidth, HH = box.clientHeight, all = []; if (!W) return; S.forEach(function (s) { s.v.forEach(function (v) { if (v != null) all.push(v); }); }); if (all.length < 2) { box.innerHTML = '<div class="sp-empty">No price history for this period.</div>'; return; }
		var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad; if (unit === "%") { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
		var lab = S.length <= 4, l = 58, r = lab ? 62 : 12, T = 10, B = 24, T0 = Date.parse(t[0]), T1 = Date.parse(t[t.length - 1]), X = t.map(function (d) { return l + (Date.parse(d) - T0) / ((T1 - T0) || 1) * (W - l - r); }), y = function (v) { return T + (hi - v) / (hi - lo) * (HH - T - B); }, big1 = Math.max(Math.abs(lo), Math.abs(hi)) >= 20, f = function (v) { return unit === "$" ? "$" + (big1 ? n0 : n2).format(v) : (v > 0 ? "+" : v < 0 ? "−" : "") + (big1 ? n0 : n1).format(Math.abs(v)) + "%"; };
		var h = nice(lo, hi, Math.max(3, Math.min(7, HH / 55))).map(function (v) { return '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="var(' + (v === 0 && unit === "%" ? "--sp-in" : "--sp-grid") + ')"/><text x="' + (l - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + f(v) + "</text>"; }).join("");
		var days = (T1 - T0) / 864e5, n = Math.max(2, Math.min(7, Math.floor((W - l - r) / 85)));
		for (var i = 0; i < n; i++) { var x = l + (W - l - r) * i / (n - 1), d = new Date(T0 + (T1 - T0) * i / (n - 1)); h += '<text x="' + x.toFixed(1) + '" y="' + (HH - 6) + '" text-anchor="' + (i ? i === n - 1 ? "end" : "middle" : "start") + '">' + d.toLocaleDateString("en-US", days > 2500 ? { year: "numeric", timeZone: "UTC" } : days > 330 ? { month: "short", year: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" }) + "</text>"; }
		var ends = []; S.forEach(function (s) { var p = "", pen = "M", e = null; s.v.forEach(function (v, k) { if (v == null) return; p += pen + X[k].toFixed(1) + " " + y(v).toFixed(1); pen = "L"; e = v; }); h += '<path d="' + p + '" fill="none" stroke="' + s.c + '" stroke-width="' + (s.dash ? 1.6 : 2) + '" stroke-linejoin="round"' + (s.dash ? ' stroke-dasharray="5 4"' : "") + "/>"; if (e != null) ends.push([y(e), s.n]); });
		if (lab) { ends.sort(function (a, b) { return a[0] - b[0]; }); ends.forEach(function (e, k) { if (k && e[0] < ends[k - 1][0] + 14) e[0] = ends[k - 1][0] + 14; }); var over = ends.length ? ends[ends.length - 1][0] - (HH - B) : 0; ends.forEach(function (e) { h += '<text class="e" x="' + (W - r + 5) + '" y="' + (e[0] - Math.max(0, over) + 4).toFixed(1) + '">' + esc(e[1]) + "</text>"; }); }
		box.innerHTML = '<svg role="img" aria-label="Price chart">' + h + '<line class="x" y1="' + T + '" y2="' + (HH - B) + '" stroke="var(--sp-mut)" visibility="hidden"/></svg><div class="sp-ctip" hidden></div>';
		var tip = box.querySelector(".sp-ctip"), line = box.querySelector(".x"), move = function (ev) { var q = box.getBoundingClientRect(), mx = (ev.clientX - q.left), a = 0, b = X.length - 1; while (b - a > 1) { var m = (a + b) >> 1; if (X[m] <= mx) a = m; else b = m; } var k = Math.abs(X[a] - mx) < Math.abs(X[b] - mx) ? a : b; line.setAttribute("x1", X[k]); line.setAttribute("x2", X[k]); line.setAttribute("visibility", "visible");
			tip.innerHTML = "<b>" + day(t[k]) + "</b>" + S.map(function (s) { return [s, s.v[k]]; }).sort(function (a, b) { return (b[1] == null ? -1e9 : b[1]) - (a[1] == null ? -1e9 : a[1]); }).map(function (z) { return '<br><i style="--k:' + z[0].c + '"></i>' + esc(z[0].n) + " <b>" + (z[1] == null ? "–" : unit === "$" ? "$" + n2.format(z[1]) : pc(z[1])) + "</b>"; }).join(""); tip.hidden = false; var w = tip.offsetWidth; tip.style.left = Math.max(0, X[k] + 14 + w > W ? X[k] - w - 14 : X[k] + 14) + "px"; tip.style.top = "14px"; };
		box.onpointermove = box.onpointerdown = move; box.onpointerleave = function () { tip.hidden = true; line.setAttribute("visibility", "hidden"); };
	}
	/* price history: asked for once per company and grain. When the server does not answer, the 53 weekly closes the page already has are used and the page says so */
	function hist(syms, rng) {
		var g = L.CHART.filter(function (c) { return c[0] === rng; })[0][2], need = syms.filter(function (s) { return !H[g + s]; }).sort(), wk = function () { return { weekly: true, t: D.weeks, s: syms.concat([L.IDX]).reduce(function (o, s) { o[s] = (s === L.IDX ? D.index : by[s] || {}).w || D.weeks.map(function () { return null; }); return o; }, {}) }; };
		var join = function () { var all = {}, o = { t: [], s: {} }, k = syms.concat([L.IDX]); k.forEach(function (s) { var h = H[g + s]; if (h) h.t.forEach(function (d) { all[d] = 1; }); }); o.t = Object.keys(all).sort(); k.forEach(function (s) { var h = H[g + s], m = {}; if (h) h.t.forEach(function (d, i) { m[d] = h.c[i]; }); o.s[s] = o.t.map(function (d) { return m[d] == null ? null : m[d]; }); }); return L.cut(o, rng); };
		if (!syms.length && !H[g + L.IDX]) need = [D.rows[0].s]; if (!need.length) return Promise.resolve(join());
		return (snap ? Promise.reject() : fetch("/api/sp500?h=" + need.join(",") + "&r=" + g).then(function (r) { if (!r.ok) throw 0; return r.json(); })).then(function (j) { Object.keys(j.s).forEach(function (s) { H[g + s] = { t: j.t, c: j.s[s] }; }); return join(); }).catch(function () { var w = wk(); return /^(m1|m3|m6|ytd|y1)$/.test(rng) ? Object.assign(L.cut(w, rng), { weekly: true }) : null; });
	}
	function idxLine(h) { return { n: "S&P 500", c: "var(--sp-idx)", dash: true, v: L.grow(h.s[L.IDX]) }; }
	var OFF = "The price history did not load. Try again in a minute.", WK = "Only one price a week: the detailed history did not load.";
	function rngBtns(cur) { return L.CHART.map(function (c) { return '<button type="button" data-r="' + c[0] + '" class="' + (cur === c[0] ? "is-active" : "") + '" aria-pressed="' + (cur === c[0]) + '">' + c[1] + "</button>"; }).join(""); }
	function press(box, k, v) { [].forEach.call(box.children, function (b) { var on = b.dataset[k] === v; b.setAttribute("aria-pressed", on); b.classList.toggle("is-active", on); }); }
	function compare() {
		V.cmp = V.cmp.filter(function (x) { return by[x[0]]; }); var C = V.cmp, my = compare.n = (compare.n || 0) + 1; $("sp-crng").innerHTML = rngBtns(V.cr); press($("sp-cmode"), "m", V.cm);
		$("sp-cleg").innerHTML = C.map(function (x) { return '<span class="sp-lg" style="--k:var(--c' + x[1] + ')"><i></i><b>' + dot(x[0]) + "</b> " + esc(by[x[0]].n) + '<button type="button" data-rm="' + x[0] + '" aria-label="Remove ' + dot(x[0]) + '">×</button></span>'; }).join("") + (V.cm === "pct" ? '<span class="sp-lg n" style="--k:var(--sp-idx)"><i></i><b>S&amp;P 500</b></span>' : "");
		var P = L.PER.slice(1); $("sp-ctable").innerHTML = '<thead><tr><th class="l"><span>Price change</span></th>' + P.map(function (p) { return "<th><span>" + L.COLS[p[0]][0] + "</span></th>"; }).join("") + "<th><span>Volatility</span></th><th><span>Beta</span></th></tr></thead><tbody>" + C.map(function (x) { var o = by[x[0]]; return '<tr><td><button type="button" class="sp-nm" data-open="' + o.s + '"><b>' + dot(o.s) + "</b></button></td>" + P.map(function (p) { return "<td" + ">" + (o[p[0]] == null ? DASH : '<span class="' + cls(o[p[0]]) + '">' + pc(o[p[0]]) + "</span>") + "</td>"; }).join("") + "<td>" + cell(o, "vo") + "</td><td>" + cell(o, "be") + "</td></tr>"; }).join("") + '<tr class="idx"><td>S&amp;P 500</td>' + P.map(function (p) { return "<td>" + (idx[p[0]] == null ? DASH : '<span class="' + cls(idx[p[0]]) + '">' + pc(idx[p[0]]) + "</span>") + "</td>"; }).join("") + "<td>" + cell(idx, "vo") + "</td><td>" + cell(idx, "be") + "</td></tr></tbody>";
		var box = $("sp-cchart"); if (!C.length && V.cm === "rel") { box.innerHTML = '<div class="sp-empty">Add a company to compare it with the index.</div>'; $("sp-cnote").textContent = ""; return; }
		if (!box.firstChild) box.innerHTML = '<div class="sp-empty">Loading…</div>';
		hist(C.map(function (x) { return x[0]; }), V.cr).then(function (h) {
			if (my !== compare.n) return; if (!h) { box.innerHTML = '<div class="sp-empty">' + OFF + "</div>"; return; }
			var S = C.map(function (x) { return { n: dot(x[0]), c: "var(--c" + x[1] + ")", v: V.cm === "rel" ? L.against(h.s[x[0]], h.s[L.IDX]) : L.grow(h.s[x[0]]) }; }); if (V.cm === "pct") S.push(idxLine(h)); chart(box, h.t, S, "%"); var late = C.filter(function (x) { return h.s[x[0]][0] == null; });
			$("sp-cnote").textContent = (V.cm === "rel" ? "Price divided by the index: a rising line is doing better than the S&P 500. " : "") + "Price only, without dividends. " + (h.weekly ? WK + " " : "") + (late.length ? late.map(function (x) { return dot(x[0]); }).join(", ") + " started trading later: that line starts at 0% on its first day." : "");
		});
	}

	/* ---------- one company ---------- */
	var VOTE = { GOOGL: "GOOGL is the class A share, with one vote each. GOOG is class C, without a vote. Both own the same part of Google.", FOXA: "FOXA is the class A share, normally without a vote. FOX is class B, which votes.", NWSA: "NWSA is the class A share, normally without a vote. NWS is class B, which votes." };
	function both(o) {
		var T = twins(o.s); if (!T.length) return ""; var m = L.merge([o].concat(T))[0], h = Object.keys(VOTE).filter(function (k) { return m.all.indexOf(k) >= 0; })[0];
		return '<div class="sp-two"><b>One company, ' + m.all.length + " share classes.</b> " + (h ? esc(VOTE[h]) + " " : "") + (L.ok(m.wi) ? "Weight in the index: " + m.all.map(function (s) { return dot(s) + " " + by[s].wi.toFixed(by[s].wi < 0.1 ? 3 : 2) + "%"; }).join(" + ") + " = <b>" + m.wi.toFixed(m.wi < 0.1 ? 3 : 2) + "%</b>. " : "") + T.map(function (x) { return '<button type="button" class="sp-btn" data-open="' + x.s + '">Open ' + dot(x.s) + "</button>"; }).join(" ") + "</div>";
	}
	function open(s, from) {
		var o = by[s]; if (!o) return; var first = !dlgSym; if (first) back = from || document.activeElement; dlgSym = s; $("sp-dlg").hidden = false; if (first) document.documentElement.style.overflow = "hidden";
		var F = [["wi"], ["mc"], ["pe"], ["fpe"], ["eps"], ["pb"], ["dy"], ["ed"], ["hi"], ["lo"], ["oh"], ["m50"], ["m200"], ["vo"], ["be"], ["dd"], ["v"], ["av"]], I = ["sec", "sub", "hq", "f", "add"];
		var fact = function (k) { var r = V.rel; V.rel = false; var c = cell(o, k); V.rel = r; return '<dt title="' + esc(title(k)) + '">' + esc(L.COLS[k][2] || L.COLS[k][0]) + "</dt><dd>" + c + "</dd>"; };
		$("sp-dbox").innerHTML = '<button type="button" class="sp-x" data-x aria-label="Close">×</button><div class="sp-dh">' + star(s) + '<div><h3 id="sp-dt">' + esc(o.n) + "</h3><small>" + dot(s) + " · " + esc(o.sec) + '</small></div><div class="p"><b>' + (o.p == null ? "–" : "$" + n2.format(o.p)) + '</b><span class="' + cls(o.d1) + '">' + pc(o.d1) + "</span> <small>" + day(o.as || D.day) + '</small></div></div><div class="sp-bar"><span class="tu-seg" id="sp-dr" role="group" aria-label="Period">' + rngBtns(dlgR) + '</span><span class="tu-seg" id="sp-dm" role="group" aria-label="Show"><button type="button" data-m="pct">With the S&amp;P 500</button><button type="button" data-m="rel">Against it</button><button type="button" data-m="usd">Price</button></span></div><div class="sp-chart" id="sp-dchart"><div class="sp-empty">Loading…</div></div><p class="tu-note" id="sp-dnote"></p>' + both(o) +
			'<div class="sp-dcols"><div><h4>Change in price</h4><div class="sp-twrap sp-twrap--free"><table class="sp-table"><thead><tr><th class="l"><span>Period</span></th><th><span>' + dot(s) + "</span></th><th><span>S&amp;P 500</span></th><th><span>Difference</span></th></tr></thead><tbody>" + L.PER.map(function (p) { var k = p[0], d = L.val(o, k, true, idx), c = function (v, r) { return v == null ? DASH : '<span class="' + cls(v) + '">' + pc(v, r) + "</span>"; }; return "<tr><td>" + p[1] + "</td><td>" + c(o[k]) + "</td><td>" + c(idx[k]) + "</td><td>" + c(d, 1) + '</td></tr>'; }).join("") + '</tbody></table></div></div><div><h4>Key numbers</h4><dl class="sp-facts">' + F.map(function (k) { return fact(k[0]); }).join("") + "</dl></div><div><h4>Company</h4><dl class=\"sp-facts\">" + I.map(fact).join("") + '</dl><h4 style="margin-top:1em">In my lists</h4><div>' + lists.map(function (l) { return '<label class="sp-check"><input type="checkbox" data-inl="' + l.id + '"' + (l.s.indexOf(s) >= 0 ? " checked" : "") + "> " + esc(l.n) + "</label>"; }).join("") + '</div><div class="sp-row" style="margin-top:0.8em"><button type="button" class="tu-btn tu-btn--ghost" data-cmp="' + s + '">Add to Compare</button><button type="button" class="tu-btn tu-btn--ghost" data-link="#s=' + s + '">Copy link</button></div><p class="tu-note"><a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=' + esc(o.cik) + '&amp;type=10-K" target="_blank" rel="noopener">Yearly reports (SEC)</a> · <a href="https://finance.yahoo.com/quote/' + s + '" target="_blank" rel="noopener">Yahoo Finance</a> · <a href="/investment-tracker">Investment Tracker</a></p></div></div>';
		$("sp-dbox").scrollTop = 0; $("sp-dbox").querySelector(".sp-x").focus({ preventScroll: true }); dchart();
	}
	function dchart() {
		var s = dlgSym, r = dlgR; press($("sp-dr"), "r", r); press($("sp-dm"), "m", dlgM);
		hist([s], r).then(function (h) { if (s !== dlgSym || r !== dlgR) return; if (!h) { $("sp-dchart").innerHTML = '<div class="sp-empty">' + OFF + "</div>"; $("sp-dnote").textContent = ""; return; } var k0 = h.s[s].findIndex(function (v) { return v != null; }), young = k0 > 0 && dlgR !== "max"; if (k0 > 0) h = { weekly: h.weekly, t: h.t.slice(k0), s: { [s]: h.s[s].slice(k0), [L.IDX]: h.s[L.IDX].slice(k0) } }; var c = h.s[s], m = { n: dot(s), c: "var(--sp-line1)" }; if (dlgM === "usd") chart($("sp-dchart"), h.t, [Object.assign(m, { v: c })], "$"); else if (dlgM === "rel") chart($("sp-dchart"), h.t, [Object.assign(m, { v: L.against(c, h.s[L.IDX]) })], "%"); else chart($("sp-dchart"), h.t, [Object.assign(m, { v: L.grow(c) }), idxLine(h)], "%"); $("sp-dnote").textContent = (dlgM === "rel" ? "Price divided by the index: a rising line is doing better than the S&P 500. " : dlgM === "usd" ? "Older prices are adjusted for share splits. " : "") + "Price only, without dividends." + (young ? " First price in this source: " + day(h.t[0]) + ", so both lines start there." : "") + (h.weekly ? " " + WK : ""); });
	}
	function close() { if (!dlgSym) return; dlgSym = null; $("sp-dlg").hidden = true; document.documentElement.style.overflow = ""; if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); draw(); }

	/* ---------- lists ---------- */
	function fillLists() { var s = $("sp-list"); if (V.list !== "all" && !listOf(V.list)) V.list = "all"; s.innerHTML = '<option value="all">All companies</option>' + (shared ? '<option value="shared">Shared: ' + esc(shared.n) + "</option>" : "") + lists.map(function (l) { return '<option value="' + l.id + '">' + (l.id === "fav" ? "★ " : "") + esc(l.n) + " (" + l.s.length + ")</option>"; }).join(""); s.value = V.list; }
	function drawLists() {
		$("sp-lists").innerHTML = lists.map(function (l) { return '<div class="sp-box" data-l="' + l.id + '"><div class="sp-lh"><h3>' + (l.id === "fav" ? "★ " : "") + esc(l.n) + " <small>(" + l.s.length + ')</small></h3><span class="sp-right"><button type="button" class="sp-btn" data-a="show">Show</button><button type="button" class="sp-btn" data-a="cmp"' + (l.s.length ? "" : " disabled") + '>Chart</button><button type="button" class="sp-btn" data-a="share"' + (l.s.length ? "" : " disabled") + ">Share link</button>" + (l.id === "fav" ? "" : '<button type="button" class="sp-btn" data-a="name">Rename</button><button type="button" class="sp-btn" data-a="del">Delete</button>') + '</span></div><div class="sp-syms">' + (l.s.map(function (s) { return '<span class="sp-sym"><button type="button" data-open="' + s + '" title="' + esc(by[s] ? by[s].n : "No longer in the index") + '">' + dot(s) + (by[s] ? "" : " (left the index)") + '</button><button type="button" data-out="' + s + '" aria-label="Remove ' + dot(s) + '">×</button></span>'; }).join("") || '<span class="tu-note">Empty.</span>') + '</div><div class="sp-row" style="margin-top:0.6em"><input class="tu-input" type="text" data-in placeholder="Add symbols: AAPL, KO" aria-label="Add symbols to ' + esc(l.n) + '" spellcheck="false" autocapitalize="characters"><button type="button" class="sp-btn" data-a="add">Add</button></div></div>'; }).join("");
	}
	function known(t) { var a = L.typed(t), g = a.filter(function (s) { return by[s]; }), b = a.filter(function (s) { return !by[s]; }); if (b.length) toast("Not in the S&P 500: " + b.map(dot).slice(0, 8).join(", ")); return g; }
	function copy(t, msg) { var alt = function () { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; $("sp-view").appendChild(a); a.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* below */ } a.remove(); if (ok) toast(msg); else window.prompt("Copy this:", t); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(msg); }, alt); else alt(); }
	function link(h) { return location.origin + "/sp500" + h; }
	function down(name, text, type) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
	function bring(L2, from) { var b = lists.reduce(function (n, l) { return n + l.s.length; }, 0); lists = L.mergeLists(lists, L2); keepLists(); fillLists(); draw(); var a = lists.reduce(function (n, l) { return n + l.s.length; }, 0) - b; toast(from + ": " + (a ? a + " added to your lists." : "you already had all of it.")); }
	function free() { var u = V.cmp.map(function (x) { return x[1]; }); for (var i = 0; i < 6; i++) if (u.indexOf(i) < 0) return i; return -1; }
	function addCmp(s) { if (!by[s] || V.cmp.some(function (x) { return x[0] === s; })) return true; var c = free(); if (c < 0) { toast("Six companies at most. Remove one first."); return false; } V.cmp.push([s, c]); return true; }

	/* ---------- everything on show ---------- */
	function draw() {
		if (!D) return; keep(); press($("sp-tabs"), "v", V.view); ["table", "map", "tiles", "sectors", "chart", "lists"].forEach(function (v) { $("sp-p-" + v).hidden = V.view !== v; }); $("sp-filters").hidden = V.view === "chart" || V.view === "lists";
		kpis(); var R = rows(); if (V.view === "table") table(R); else if (V.view === "map") map(R); else if (V.view === "tiles") tiles(R); else if (V.view === "sectors") sectors(R); else if (V.view === "chart") compare(); else drawLists();
	}
	function take(j, f) {
		if (j) { D = j; by = {}; D.rows.forEach(function (o) { by[o.s] = o; }); idx = D.index; idx.s = L.IDX; }
		if (f && D) { D.wd = f.wd || null; D.rows.forEach(function (o) { Object.assign(o, f.f[o.s] || {}); }); Object.assign(idx, f.idx); var n = {}; D.rows.forEach(function (o) { n[o.cik] = (n[o.cik] || 0) + 1; }); D.rows.forEach(function (o) { o.wt = L.ok(o.mc) ? o.mc / n[o.cik] : null; }); }
	}
	function stamp() {
		var t = D.time ? new Date(D.time * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " New York time" : day(D.day);
		$("sp-asof").innerHTML = "Prices from Yahoo Finance, last trading day <b>" + day(D.day) + "</b>. Changes are price only, without dividends.";
		$("sp-updated").textContent = "Index price of " + t + " · read " + new Date(D.generated).toLocaleString() + " · members of the index: Wikipedia" + (D.list && !D.list.ok ? " (saved copy)" : "") + " · US dollars";
	}
	function selects() {
		var S = {}; D.rows.forEach(function (o) { S[o.sec] = (S[o.sec] || 0) + 1; }); if (V.sec && !S[V.sec]) V.sec = ""; $("sp-sec").innerHTML = '<option value="">All sectors</option>' + Object.keys(S).sort().map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + " (" + S[k] + ")</option>"; }).join(""); $("sp-sec").value = V.sec;
		$("sp-add").innerHTML = '<option value="">Add a company…</option>' + L.sortRows(D.rows, "n", 1, function (o) { return o.n; }).map(function (o) { return '<option value="' + o.s + '">' + esc(o.n) + " (" + dot(o.s) + ")</option>"; }).join(""); if (window.MESSelect) window.MESSelect.auto(root, 10);
	}
	var MOCK = /[?&]mock=1/.test(location.search);
	function getJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
	function load(again) {
		$("sp-refresh").disabled = true; var st = $("sp-status"), F = MOCK ? Promise.reject() : getJson("/api/sp500?part=fund");
		F.catch(function () {}); 
		return (MOCK ? Promise.reject() : getJson("/api/sp500")).then(function (j) { snap = false; st.hidden = true; take(j); return F.then(function (f) { take(null, f); }, function () { st.hidden = false; st.textContent = "Market cap, price / earnings, dividends and the 3 to 10 year changes did not load. The rest is up to date."; }); }).catch(function () {
			if (again && D) { st.hidden = false; st.textContent = "The new prices did not load. The page still shows the earlier ones."; return; }
			return getJson(SNAP).then(function (j) { snap = true; take(j.main, j.fund); st.hidden = false; st.innerHTML = "Live prices did not load. These are saved numbers from <b>" + day(D.day) + "</b>."; }, function () { st.hidden = false; st.textContent = "The prices did not load. Check your connection and press Refresh."; });
		}).then(function () { $("sp-refresh").disabled = false; if (!D) return; if (again) H = {}; stamp(); selects(); fillLists(); fromHash(); draw(); });
	}
	function fromHash() {
		var h = location.hash, m = h.match(/^#s=([A-Za-z0-9.\-]+)$/), c = h.match(/^#cmp=([A-Za-z0-9.\-]+)$/), l = L.decList(h);
		if (l) { shared = { id: "shared", n: l.n, s: l.s }; V.list = "shared"; V.sec = ""; if (V.view === "chart" || V.view === "lists") V.view = "table"; $("sp-shared").hidden = false; $("sp-shared").innerHTML = "<span>Shared list: <b>" + esc(l.n) + "</b> (" + l.s.length + ')</span><button type="button" class="sp-btn" data-sh="save">Save to my lists</button><button type="button" class="sp-btn" data-sh="no">Close it</button>'; fillLists(); $("sp-sec").value = ""; }
		if (c) { V.cmp = []; L.typed(c[1].split(".").join(" ")).slice(0, 6).forEach(addCmp); V.view = "chart"; }
		if (m) open(L.typed(m[1])[0]);
		if (l || c || m) history.replaceState(null, "", location.pathname + location.search);
	}

	/* ---------- events ---------- */
	$("sp-per").innerHTML = L.PER.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + "</option>"; }).join(""); $("sp-per").setAttribute("data-native", ""); $("sp-per").value = V.per; $("sp-rel").checked = V.rel; $("sp-size").value = V.size; $("sp-cb").value = V.cb;
	$("sp-tsort").innerHTML = [["mc-", "Biggest company"], ["wi-", "Most weight in the index"], ["s+", "Symbol A to Z"]].concat(L.PER.reduce(function (a, p) { return a.concat([[p[0] + "-", p[1] + ": best first"], [p[0] + "+", p[1] + ": worst first"]]); }, [])).map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join(""); $("sp-tsort").removeAttribute("data-native");
	$("sp-tabs").onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) { V.view = b.dataset.v; draw(); } };
	var qT; $("sp-q").oninput = function () { clearTimeout(qT); qT = setTimeout(function () { shown = 60; draw(); }, 120); };
	$("sp-list").onchange = function () { V.list = this.value; shown = 60; draw(); }; $("sp-sec").onchange = function () { V.sec = this.value; shown = 60; draw(); }; $("sp-per").onchange = function () { V.per = this.value; draw(); }; $("sp-rel").onchange = function () { V.rel = this.checked; draw(); }; $("sp-size").onchange = function () { V.size = this.value; draw(); }; $("sp-cb").onchange = function () { V.cb = this.value; draw(); };
	$("sp-tsort").onchange = function () { V.sk = this.value.slice(0, -1); V.sd = this.value.slice(-1) === "+" ? 1 : -1; draw(); }; $("sp-more").onclick = function () { shown += 120; draw(); }; $("sp-refresh").onclick = function () { load(true); };
	$("sp-add").onchange = function () { var s = this.value; this.value = ""; if (s && addCmp(s)) draw(); };
	$("sp-crng").onclick = function (e) { var b = e.target.closest("[data-r]"); if (b) { V.cr = b.dataset.r; draw(); } }; $("sp-cmode").onclick = function (e) { var b = e.target.closest("[data-m]"); if (b) { V.cm = b.dataset.m; draw(); } };
	$("sp-one").onchange = function () { V.one = this.checked; draw(); };
	$("sp-pick").onchange = function (e) { var k = e.target.dataset.col; if (!k) return; var on = {}; [].forEach.call(this.querySelectorAll("input:checked"), function (i) { on[i.dataset.col] = 1; }); V.cols = Object.keys(L.COLS).filter(function (c) { return on[c]; }); draw(); };
	$("sp-csv").onclick = function () { var C = colsNow().filter(function (k) { return k !== "sp"; }), R = sorted(rows()); if (!R.length) return; down("sp500-" + D.day + ".csv", "\ufeff" + L.csv(["Symbol", "Company"].concat(C.map(function (k) { return (L.COLS[k][2] || L.COLS[k][0]) + (L.COLS[k][1] === "c" || L.COLS[k][1] === "p" || k === "wi" ? (V.rel && L.RET[k] ? " vs S&P 500, points" : " %") : ""); }), ["Prices of"]), R.map(function (o) { return [lab(o), o.n].concat(C.map(function (k) { return val(o, k); }), [o.as || D.day]); })), "text/csv;charset=utf-8"); toast("Saved " + R.length + " lines as CSV."); };
	root.addEventListener("click", function (e) {
		var b = e.target.closest("[data-star],[data-open],[data-sort],[data-set],[data-sec],[data-rm],[data-x],[data-cmp],[data-link],[data-sh]"); if (!b) { if (e.target === $("sp-dlg")) close(); return; } var d = b.dataset;
		if (d.star) { toggle(lists[0], d.star); var f = isFav(d.star); [].forEach.call(root.querySelectorAll('[data-star="' + d.star + '"]'), function (x) { x.setAttribute("aria-pressed", f); x.textContent = f ? "★" : "☆"; }); var ck = root.querySelector('[data-inl="fav"]'); if (ck && dlgSym === d.star) ck.checked = f; if (V.list === "fav" && !dlgSym) draw(); }
		else if (d.open) { if (by[d.open]) open(d.open, b); else toast(dot(d.open) + " is not in the index any more."); }
		else if (d.sort) { if (V.sk === d.sort) V.sd = -V.sd; else { V.sk = d.sort; V.sd = d.sort === "s" || /^[tdl]$/.test((L.COLS[d.sort] || [])[1]) ? 1 : -1; } draw(); var n = root.querySelector('[data-sort="' + d.sort + '"]'); if (n) n.focus({ preventScroll: true }); }
		else if (d.set) { V.set = d.set; draw(); }
		else if (d.sec != null) { V.sec = V.sec === d.sec && V.view === "map" ? "" : d.sec; $("sp-sec").value = V.sec; if (V.view === "sectors") V.view = "table"; draw(); }
		else if (d.rm) { V.cmp = V.cmp.filter(function (x) { return x[0] !== d.rm; }); draw(); }
		else if (d.x != null) close(); else if (d.cmp) { if (addCmp(d.cmp)) { V.view = "chart"; close(); } } else if (d.link) copy(link(d.link), "Link copied.");
		else if (d.sh) { if (d.sh === "save") bring([{ id: "x", n: shared.n, s: shared.s }], shared.n); shared = null; V.list = "all"; $("sp-shared").hidden = true; fillLists(); draw(); }
	});
	$("sp-dlg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.r) { dlgR = b.dataset.r; dchart(); } else if (b.dataset.m) { dlgM = b.dataset.m; dchart(); } });
	$("sp-dlg").addEventListener("change", function (e) { var id = e.target.dataset.inl; if (!id) return; toggle(listOf(id), dlgSym); if (id === "fav") { var x = $("sp-dbox").querySelector("[data-star]"), f = isFav(dlgSym); x.setAttribute("aria-pressed", f); x.textContent = f ? "★" : "☆"; } });
	document.addEventListener("keydown", function (e) {
		if (dlgSym) { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (e.key === "Tab") { var f = [].filter.call($("sp-dbox").querySelectorAll("button,a[href],input"), function (x) { return x.offsetParent; }), a = document.activeElement; if (!f.length) return; if (e.shiftKey ? a === f[0] : a === f[f.length - 1] || !$("sp-dbox").contains(a)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); } } }
		else if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("sp-tile")) { e.preventDefault(); open(e.target.dataset.open, e.target); }
	}, true);
	$("sp-lists").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a],[data-out]"); if (!b) return; var box = b.closest("[data-l]"), l = listOf(box.dataset.l), a = b.dataset.a; if (b.dataset.out) { toggle(l, b.dataset.out); drawLists(); return; }
		if (a === "show") { V.list = l.id; V.view = "table"; V.sec = ""; $("sp-sec").value = ""; $("sp-q").value = ""; fillLists(); draw(); } else if (a === "cmp") { V.cmp = []; l.s.filter(function (s) { return by[s]; }).slice(0, 6).forEach(addCmp); V.view = "chart"; draw(); if (l.s.length > 6) toast("The chart shows the first six."); } else if (a === "share") copy(link(L.encList(l)), "Link copied. Anyone who opens it sees this list.");
		else if (a === "name") { var n = window.prompt("New name:", l.n); if (n && n.trim()) { l.n = n; lists = L.cleanLists(lists); keepLists(); fillLists(); drawLists(); } } else if (a === "del") { if (window.confirm("Delete the list “" + l.n + "”?")) { lists = lists.filter(function (x) { return x !== l; }); keepLists(); fillLists(); drawLists(); } }
		else if (a === "add") { var i = box.querySelector("[data-in]"), g = known(i.value); if (g.length) { l.s = L.syms(l.s.concat(g)); keepLists(); fillLists(); drawLists(); } }
	});
	$("sp-lists").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.matches("[data-in]")) e.target.closest("[data-l]").querySelector('[data-a="add"]').click(); });
	$("sp-nadd").onclick = function () { if (lists.length >= 50) { toast("Fifty lists at most."); return; } var n = $("sp-nn").value.trim(); if (!n) { $("sp-nn").focus(); return; } lists.push({ id: "m" + Date.now().toString(36), n: n, s: known($("sp-ns").value) }); lists = L.cleanLists(lists); keepLists(); $("sp-nn").value = $("sp-ns").value = ""; fillLists(); drawLists(); };
	$("sp-bak").onclick = function () { down("mes-sp500-lists.json", JSON.stringify({ app: "mes-sp500", v: 1, saved: new Date().toISOString(), lists: lists }, null, 1), "application/json"); }; $("sp-rst").onclick = function () { $("sp-file").click(); };
	$("sp-file").onchange = function () { var f = this.files[0]; this.value = ""; if (!f || f.size > 1e6) return; f.text().then(function (t) { var j = JSON.parse(t); if (!Array.isArray(j.lists)) throw 0; bring(j.lists, "File"); }).catch(function () { toast("That is not a backup file of this page."); }); };

	/* one tooltip for the heat map */
	$("sp-map").addEventListener("pointermove", function (e) { var c = e.target.closest("[data-tip]"), t = $("sp-tip"); if (!c || e.pointerType === "touch") { t.hidden = true; return; } var o = by[c.dataset.tip]; t.innerHTML = "<b>" + esc(o.n) + "</b> (" + dot(o.s) + ")<br>" + esc(o.sub) + "<br>$" + n2.format(o.p) + " · " + (o.mc ? "$" + big(o.mc) : "market cap –") + (L.ok(o.wi) ? " · " + L.merge([o].concat(V.one ? twins(o.s) : []))[0].wi.toFixed(2) + "% of the index" : "") + "<br>" + perName() + ": <b class=\"" + cls(o[V.per]) + '">' + pc(o[V.per]) + "</b> · index " + pc(idx[V.per]); t.hidden = false; t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 14) + "px"; t.style.top = (e.clientY + 16 + t.offsetHeight > innerHeight ? e.clientY - t.offsetHeight - 10 : e.clientY + 16) + "px"; });
	$("sp-map").addEventListener("pointerleave", function () { $("sp-tip").hidden = true; });

	/* ---------- Hive (MESHive + MESHiveStore, like /investment-tracker) ---------- */
	var HAPP = "sp500", hvL = null, hvBusy = false, HV = window.MESHive, HS = window.MESHiveStore;
	function hmsg(t, c) { var m = $("sp-hv-msg"); m.textContent = t || ""; m.className = "sp-msg" + (c ? " is-" + c : ""); }
	function hErr(e) { return e && e.code === "cancel" ? "Cancelled." : (e && e.message) || "Something went wrong."; }
	function hvWarn() { var w = $("sp-hv-warn"), enc = $("sp-hv-enc").checked, can = !HS.canEncrypt || HS.canEncrypt(); w.className = "sp-warn" + (enc && can ? "" : " is-bad"); w.textContent = !can ? "Logged in with the Keychain phone app: it cannot use your memo key. Choose the passphrase lock, or the save is public." : enc ? (HS.lockMode && HS.lockMode() === "pass" ? "Locked with your passphrase (quantum-safe)." : "Locked with your memo key.") + " Others can see that a save exists and its size, not what is in it. Hive saves are permanent." : "Public: anyone could read your lists on the Hive blockchain, forever."; }
	function hvUser() {
		var box = $("sp-hv-user"); if (!HV || !HS) { box.innerHTML = '<p class="tu-note">The Hive scripts did not load. Reload the page to try again.</p>'; return; } var u = HV.user(); $("sp-hv-main").hidden = !u;
		if (u) { box.innerHTML = "<p>Logged in as <b>@" + esc(u.name) + '</b> <button type="button" class="sp-btn" data-h="out">Log out</button></p>'; var c = $("sp-hv-enc"), can = !HS.canEncrypt || HS.canEncrypt(); c.checked = can ? get("enc", true) !== false : false; c.disabled = !can; hvWarn(); }
		else box.innerHTML = '<p class="tu-note">Optional: keep your lists on the Hive blockchain, encrypted, and open them on any device. Needs a Hive account and Hive Keychain.</p><div class="sp-row"><input class="tu-input" id="sp-hv-name" type="text" placeholder="Your Hive username" aria-label="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Keychain</button></div>';
	}
	function hvSet(on) { hvBusy = on; $("sp-hv-save").disabled = $("sp-hv-load").disabled = on; }
	function hvFind(quiet) { var u = HV.user(); if (!u || hvBusy) return; hvSet(true); if (!quiet) hmsg("Looking for your saves on Hive…"); HS.list(u.name, { app: HAPP, pages: 30 }).then(function (s) { hvL = s.filter(function (e) { return e.name === "lists"; }).slice(0, 10); hvPaint(); if (!quiet) hmsg(hvL.length ? "Found " + hvL.length + "." : "No saves of this page found on @" + u.name + "."); }).catch(function (e) { hmsg("Could not read from Hive: " + hErr(e), "err"); }).then(function () { hvSet(false); }); }
	function hvPaint() { $("sp-hv-list").innerHTML = hvL && hvL.length ? '<ul class="sp-hvl">' + hvL.map(function (e, i) { return "<li><span><b>" + esc(new Date(/Z$/.test(e.time) ? e.time : e.time + "Z").toLocaleString()) + "</b> <small>" + esc(HS.lockLabel(e)) + " · " + (e.bytes / 1024).toFixed(1) + " KB" + (e.complete ? "" : " · incomplete") + "</small></span>" + (e.complete ? '<button type="button" class="sp-btn" data-h="add" data-i="' + i + '">Add to my lists</button>' : "") + "</li>"; }).join("") + "</ul>" : ""; }
	hvUser();
	if (HV && HS) {
		if (HS.encModeUI) HS.encModeUI($("sp-hv-enc"), hvUser); $("sp-hv-enc").onchange = function () { put("enc", this.checked); hvWarn(); }; $("sp-hv-load").onclick = function () { hvFind(); };
		$("sp-hv-save").onclick = function () { if (hvBusy) return; if (!lists.some(function (l) { return l.s.length; })) { hmsg("Your lists are empty.", "err"); return; } var enc = $("sp-hv-enc").checked; if (!enc && !window.confirm("Save without encryption? Anyone can read your lists on Hive, forever.")) return; hvSet(true); HS.save(HAPP, "lists", { v: 1, lists: lists }, { encrypt: enc, onProgress: function (m) { hmsg(m); } }).then(function (r) { hmsg("Saved to Hive (" + (r.bytes / 1024).toFixed(1) + " KB" + (enc ? ", encrypted" : ", public") + ").", "ok"); setTimeout(function () { hvFind(true); }, 4000); }).catch(function (e) { hmsg(hErr(e), "err"); }).then(function () { hvSet(false); }); };
		$("sp-hive").addEventListener("click", function (e) { var b = e.target.closest("[data-h]"); if (!b) return; var a = b.dataset.h;
			if (a === "in") { var n = $("sp-hv-name").value.trim().replace(/^@/, "").toLowerCase(); if (!n) { $("sp-hv-name").focus(); return; } hmsg("Confirm the login in Hive Keychain…"); HV.login(n).then(function () { hmsg(""); hvUser(); hvFind(true); }).catch(function (x) { var no = x && x.code === "nokeychain"; hmsg(no ? "Hive Keychain is not installed in this browser." : hErr(x), "err"); if (no) $("sp-hv-help").innerHTML = HV.helpHtml(); }); }
			else if (a === "out") { HV.logout(); hvL = null; hvPaint(); hvUser(); } else if (a === "add") { if (hvBusy) return; hvSet(true); hmsg("Opening the save…"); HS.load(hvL[+b.dataset.i]).then(function (d) { hmsg("Loaded.", "ok"); bring(d && d.lists, "Hive"); }).catch(function (x) { hmsg(hErr(x), "err"); }).then(function () { hvSet(false); }); } });
		if (HV.onChange) HV.onChange(function () { hvL = null; hvPaint(); hvUser(); });
	}

	/* ---------- size changes, start ---------- */
	function redraw() { if (!D) return; if (V.view === "map") map(rows()); ["sp-cchart", "sp-dchart"].forEach(function (id) { var b = $(id); if (b && b._c && b.offsetParent) chart(b, b._c[0], b._c[1], b._c[2]); }); }
	var rT; window.addEventListener("resize", function () { clearTimeout(rT); rT = setTimeout(redraw, 120); }); window.addEventListener("hashchange", function () { if (D && location.hash.length > 1) { fromHash(); draw(); } });
	if (window.MESPanel) window.MESPanel.add($("sp-view"), { bar: $("sp-top"), stage: $("sp-stage"), title: "S&P 500", onChange: function () { fbar(); setTimeout(redraw, 60); } });
	/* the bar of Fill window / full screen (2026-12-29): panel, text size, dark mode, full screen and close always in the same place, with words on them.
	   It replaces panel-view.js's own small side tab and buttons on this page; with the side panel hidden the views move into it. */
	function fbar() {
		var v = $("sp-view"), b = $("sp-fbar"), tabs = $("sp-tabs"), on = v.classList.contains("mes-pfill"), side = on && v.classList.contains("mes-pside"), mini = v.classList.contains("mes-pmini"), fs = document.fullscreenElement === v;
		if (side ? b.parentNode !== $("sp-stage") : b.parentNode !== v) { if (side) $("sp-stage").insertBefore(b, $("sp-stage").firstChild); else v.insertBefore(b, v.firstChild); }
		var home = side && mini ? $("sp-ftabs") : $("sp-top"); if (tabs.parentNode !== home) home.insertBefore(tabs, home.firstChild);
		v.classList.toggle("sp-side", side); if (!on) v.classList.remove("sp-nof");
		var off = side ? mini : v.classList.contains("sp-nof"); $("sp-fp").innerHTML = (off ? "\u2630 Show" : "\u2039 Hide") + (side ? '<span class="sp-w"> side</span> panel' : " filters"); $("sp-fp").setAttribute("aria-pressed", String(!off));
		var d = document.body.classList.contains("dark-mode"); $("sp-fdark").textContent = d ? "\u2600\uFE0E" : "\u263E"; $("sp-fdark").title = d ? "Light mode" : "Dark mode"; $("sp-fdark").setAttribute("aria-label", $("sp-fdark").title);
		$("sp-ffull").hidden = !(v.requestFullscreen || v.webkitRequestFullscreen); $("sp-ffull").innerHTML = '\u26F6<span class="sp-w"> ' + (fs ? "Exit full" : "Full") + " screen</span>"; $("sp-ffull").title = fs ? "Exit full screen" : "Full screen"; $("sp-ffull").setAttribute("aria-label", $("sp-ffull").title);
		b.querySelector('[data-f="close"]').hidden = fs; b.querySelector('[data-f="flip"]').hidden = !side || mini;
	}
	$("sp-fp").onclick = function () { var v = $("sp-view"), t = v.querySelector(".mes-phide"); if (v.classList.contains("mes-pside") && t) t.click(); else v.classList.toggle("sp-nof"); fbar(); };
	$("sp-fbar").addEventListener("click", function (e) {
		var b = e.target.closest("[data-f]"), p = $("sp-view").__mesPanel, press = function (id) { var x = $(id); if (x) x.click(); }; if (!b) return;
		({ less: function () { press("textSizeDownBtn"); }, more: function () { press("textSizeUpBtn"); }, dark: function () { press("themeToggleBtn"); }, flip: function () { var x = $("sp-view").querySelector(".mes-pflip"); if (x) x.click(); },
			full: function () { if (p && p.fs) p.fs.click(); }, close: function () { if (window.MESPanel) window.MESPanel.close(); } })[b.dataset.f]();
		setTimeout(function () { fbar(); redraw(); }, 60);
	});
	fbar();
	window.__sp = { V: V, open: open, close: close, draw: draw, get D() { return D; }, get lists() { return lists; } };
	load();
})();
