/* MES Comments moderation page (mes.fm/comments, behind the middleware.js password).
   Live comments from /api/comments-admin + the earlier (old FastComments) comments from /main_js/comments-archive/.
   On 127.0.0.1 / localhost (no /api) it reads and writes the site widget's local stand-in (localStorage mes-comments:mock). */
(function () {
	"use strict";
	var C = window.MESCmt;
	var root = document.getElementById("cm");
	if (!root || !C) return;
	try { localStorage.setItem("mes-owner", "1"); } catch (e) {}
	var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var $ = function (id) { return document.getElementById(id); };
	var all = [], hide = {}, f = { s: "look", q: "", pg: "", sort: "new" }, shown = 50;
	var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	var CHIPS = [["look", "Needs a look"], ["all", "All"], ["live", "New comments"], ["ok", "Shown"], ["spam", "Spam"], ["removed", "Removed"], ["hive", "Hive accounts"], ["archived", "Earlier comments"]];

	function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; }
	function day(ms) { var d = new Date(ms); return MON[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear() + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
	function toast(msg) {
		var t = document.querySelector(".tu-toast") || document.body.appendChild(el("div", "tu-toast"));
		t.textContent = msg; t.classList.add("tu-toast--show");
		clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2600);
	}

	/* ---- data ---- */
	function mockDb() { try { return JSON.parse(localStorage.getItem("mes-comments:mock") || "{}"); } catch (e) { return {}; } }
	function mockSave(d) { try { localStorage.setItem("mes-comments:mock", JSON.stringify(d)); } catch (e) {} }
	function api(body) {
		if (MOCK) {
			var d = mockDb(), list = [];
			Object.keys(d).forEach(function (pg) { if (pg !== "__hide") (d[pg] || []).forEach(function (c) { c.pg = pg; list.push(c); }); });
			if (!body) return Promise.resolve({ comments: list, hide: d.__hide || [] });
			if (body.act === "arch") {
				var h = d.__hide || []; h = h.filter(function (x) { return x !== body.id; }); if (body.hide) h.push(body.id); d.__hide = h; mockSave(d); return Promise.resolve({ ok: true });
			}
			if (body.act === "reply") {
				var c = { id: Math.random().toString(36).slice(2, 12).padEnd(10, "x"), p: body.p || "", n: "MES", t: body.t, d: Date.now(), s: "ok", a: 1 };
				(d[body.page] = d[body.page] || []).push(c); mockSave(d); c.pg = body.page; return Promise.resolve({ comment: c });
			}
			var hit = null;
			Object.keys(d).forEach(function (pg) { if (pg !== "__hide") (d[pg] || []).forEach(function (x) { if (x.id === body.id) hit = [pg, x]; }); });
			if (!hit) return Promise.reject(new Error("not found"));
			if (body.act === "del") { d[hit[0]] = d[hit[0]].filter(function (x) { return x !== hit[1]; }); mockSave(d); return Promise.resolve({ ok: true }); }
			if (body.act === "set") { hit[1].s = body.s; if (body.s === "ok") hit[1].r = 0; mockSave(d); hit[1].pg = hit[0]; return Promise.resolve({ comment: hit[1] }); }
		}
		var opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" };
		return fetch("/api/comments-admin", opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; });
		});
	}
	function archive() {
		return fetch("/main_js/comments-archive/index.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (ix) {
			if (!ix || !ix.p) return [];
			var pages = Object.keys(ix.p);
			return Promise.all(pages.map(function (pg) {
				return fetch("/main_js/comments-archive/" + ix.p[pg][0]).then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
					return list.map(function (c) { return { id: c.id, p: c.p || "", n: c.n, t: c.t, d: Date.parse(c.d + "T12:00:00Z") || 0, a: c.a, pg: pg, arch: 1, s: "ok" }; });
				}).catch(function () { return []; });
			})).then(function (lists) { return [].concat.apply([], lists); });
		}).catch(function () { return []; });
	}
	function load() {
		$("cm-meta").textContent = "Loading…";
		Promise.all([api(null), archive()]).then(function (r) {
			hide = {};
			(r[0].hide || []).forEach(function (id) { hide[id] = 1; });
			all = (r[0].comments || []).concat(r[1].map(function (c) { if (hide[c.id]) c.s = "hidden"; return c; }));
			var pages = {};
			all.forEach(function (c) { pages[c.pg] = (pages[c.pg] || 0) + 1; });
			var sel = $("cm-pg"), cur = sel.value;
			sel.innerHTML = '<option value="">Every page</option>';
			Object.keys(pages).sort().forEach(function (p) { var o = el("option", "", p + " (" + pages[p] + ")"); o.value = p; sel.appendChild(o); });
			sel.value = cur;
			if (f.s === "look" && !all.some(needsLook)) f.s = "all";
			$("cm-meta").innerHTML = "";
			$("cm-meta").appendChild(document.createTextNode((MOCK ? "Test mode (comments made on this computer only). " : "") + "Updated " + day(Date.now()) + "."));
			draw();
		}).catch(function (e) { $("cm-meta").textContent = "Could not load the comments: " + e.message; });
	}
	function needsLook(c) { return !c.arch && (c.s === "held" || (c.r > 0 && c.s === "ok")); }

	/* ---- drawing ---- */
	function tiles() {
		var t = C.tally(all.filter(function (c) { return !c.arch || true; }), Date.now());
		var look = all.filter(needsLook).length;
		var box = $("cm-tiles"); box.innerHTML = "";
		[["look", "Needs a look", look, look ? "waiting for you" : "nothing waiting"],
		 ["live", "New comments", t.live, t.d30 + " in the last 30 days"],
		 ["spam", "Marked spam", t.spam || 0, (t.removed || 0) + " removed"],
		 ["archived", "Earlier comments", t.arch, t.archHidden + " hidden from the site"]].forEach(function (x) {
			var s = el("button", "tu-stat" + (x[0] === "look" && look ? " tu-stat--hero" : ""));
			s.type = "button";
			s.appendChild(el("span", "tu-stat__label", x[1]));
			s.appendChild(el("span", "tu-stat__value", Number(x[2]).toLocaleString()));
			s.appendChild(el("small", "", x[3]));
			s.onclick = function () { f.s = x[0]; shown = 50; draw(); };
			box.appendChild(s);
		});
	}
	function chips() {
		var box = $("cm-chips"); box.innerHTML = "";
		CHIPS.forEach(function (x) {
			var n = x[0] === "look" ? all.filter(needsLook).length : x[0] === "all" ? all.length : C.filter(all, { s: x[0] }).length;
			var b = el("button", "tu-chip", x[1] + " (" + n + ")");
			b.type = "button"; b.setAttribute("aria-pressed", f.s === x[0] ? "true" : "false");
			b.onclick = function () { f.s = x[0]; shown = 50; draw(); };
			box.appendChild(b);
		});
	}
	function act(c, body, msg) {
		return api(body).then(function (r) {
			if (body.act === "del") all = all.filter(function (x) { return x !== c; });
			else if (body.act === "arch") { c.s = body.hide ? "hidden" : "ok"; if (body.hide) hide[c.id] = 1; else delete hide[c.id]; }
			else if (body.act === "set") { c.s = body.s; if (body.s === "ok") c.r = 0; }
			else if (body.act === "reply" && r.comment) { r.comment.pg = r.comment.pg || body.page; all.unshift(r.comment); }
			toast(msg); draw();
		}).catch(function (e) { toast("Not done: " + e.message); });
	}
	function btn(label, cls, fn, title) { var b = el("button", "tu-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.onclick = fn; if (title) b.title = title; return b; }
	function row(c) {
		var r = el("div", "cm-row" + (c.arch ? " is-arch" : ""));
		var hd = el("div", "cm-hd");
		if (c.h) { var ha = el("a", "cm-n", "@" + c.h); ha.href = "https://peakd.com/@" + encodeURIComponent(c.h); ha.target = "_blank"; ha.rel = "noopener"; hd.appendChild(ha); hd.appendChild(el("span", "cm-b", "Hive")); }
		else hd.appendChild(el("span", "cm-n", c.n || "Someone"));
		if (c.a) hd.appendChild(el("span", "cm-b", "✓ MES"));
		var label = c.arch ? (c.s === "hidden" ? "hidden from site" : "earlier comment") : { ok: "shown", held: "needs a look", spam: "spam", removed: "removed" }[c.s] || c.s;
		hd.appendChild(el("span", "cm-pill s-" + c.s, label));
		if (c.r > 0) hd.appendChild(el("span", "cm-rep", "⚑ " + c.r + (c.r === 1 ? " report" : " reports")));
		hd.appendChild(el("span", "", c.arch ? day(c.d).replace(/ \d\d:\d\d$/, "") : day(c.d) + (c.e ? " · edited" : "")));
		var a = el("a", "", c.pg); a.href = c.pg + "#comment-" + c.id; a.target = "_blank"; a.rel = "noopener";
		hd.appendChild(a);
		r.appendChild(hd);
		if (c.p) {
			var par = all.filter(function (x) { return x.id === c.p; })[0];
			if (par) r.appendChild(el("div", "cm-par", "Reply to " + par.n + ": " + par.t.slice(0, 160) + (par.t.length > 160 ? "…" : "")));
		}
		r.appendChild(el("div", "cm-t", c.t));
		var acts = el("div", "cm-acts");
		if (c.arch) {
			if (c.s === "hidden") acts.appendChild(btn("Show on the site", "", function () { act(c, { act: "arch", id: c.id, hide: false }, "Shown on the page again"); }));
			else acts.appendChild(btn("Hide from the site", "cm-danger", function () { act(c, { act: "arch", id: c.id, hide: true }, "Hidden from the page"); }));
		} else {
			if (c.s !== "ok" || c.r > 0) acts.appendChild(btn(c.s === "ok" ? "Keep (clear reports)" : "Show", "tu-btn--primary", function () { act(c, { act: "set", id: c.id, s: "ok" }, "Shown on the page"); }));
			if (c.s !== "spam") acts.appendChild(btn("Spam", "cm-danger", function () { act(c, { act: "set", id: c.id, s: "spam" }, "Marked as spam"); }));
			if (c.s !== "removed") acts.appendChild(btn("Remove", "cm-danger", function () { act(c, { act: "set", id: c.id, s: "removed" }, "Removed from the page"); }, "Take it off the page but keep it here"));
			acts.appendChild(btn("Delete", "cm-danger", function () { if (confirm("Delete this comment for good?")) act(c, { act: "del", id: c.id }, "Deleted"); }, "Delete for good"));
		}
		acts.appendChild(btn("Reply as MES", "", function () {
			if (r.querySelector(".cm-reply")) return;
			var w = el("div", "cm-reply"), ta = el("textarea"); ta.maxLength = 2000; ta.placeholder = "Your reply (shows with an MES badge)";
			var go = btn("Post reply", "tu-btn--primary", function () {
				if (ta.value.trim().length < 2) return;
				go.disabled = true;
				act(c, { act: "reply", page: c.pg, p: c.id, t: ta.value }, "Reply posted");
			});
			var cx = btn("Cancel", "", function () { w.remove(); });
			var rr = el("div", "cm-acts"); rr.appendChild(go); rr.appendChild(cx);
			w.appendChild(ta); w.appendChild(rr); r.appendChild(w); ta.focus();
		}));
		r.appendChild(acts);
		return r;
	}
	function draw() {
		tiles(); chips();
		var list = f.s === "look" ? C.filter(all.filter(needsLook), { q: f.q, pg: f.pg, sort: f.sort }) : C.filter(all, f);
		var box = $("cm-list"); box.innerHTML = "";
		if (!list.length) box.appendChild(el("p", "cm-empty", f.s === "look" ? "Nothing needs a look right now." : "No comments here."));
		list.slice(0, shown).forEach(function (c) { box.appendChild(row(c)); });
		var more = $("cm-more");
		more.hidden = list.length <= shown;
		more.textContent = "Show more (" + (list.length - shown) + " more)";
	}

	$("cm-q").addEventListener("input", function () { f.q = this.value; shown = 50; draw(); });
	$("cm-pg").addEventListener("change", function () { f.pg = this.value; shown = 50; draw(); });
	$("cm-sort").addEventListener("change", function () { f.sort = this.value; draw(); });
	$("cm-more").addEventListener("click", function () { shown += 50; draw(); });
	$("cm-refresh").addEventListener("click", load);
	document.addEventListener("keydown", function (e) {
		if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) load();
	});
	if (window.MESSelect) window.MESSelect.auto(root, 10);
	load();
})();
