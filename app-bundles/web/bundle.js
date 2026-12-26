/* The app around a tool (and around the home page): bar, favourites, recently used, menu, links, Back, turning the phone. */
(function () {
	"use strict";
	var B = window.MESBUNDLE, D = document, R = D.documentElement, $ = function (i) { return D.getElementById(i); }, desk = !!window.MESDeskBridge, all = B.tools.concat(B.subs || []), sub = (B.subs || []).indexOf(B.slug) >= 0;
	function lget(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }
	function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	var S = window.MESBundleStore = {
		fav: function () { return lget("ba:fav", []).filter(function (s) { return B.tools.indexOf(s) >= 0; }); },
		recent: function () { return lget("ba:recent", []).filter(function (s) { return B.tools.indexOf(s) >= 0; }); },
		toggle: function (s) { var l = S.fav(), i = l.indexOf(s); if (i >= 0) l.splice(i, 1); else l.unshift(s); lset("ba:fav", l); return i < 0; },
		clearRecent: function () { lset("ba:recent", []); },
		open: function (s, q) { location.href = "/" + s + "/index.html" + (q || ""); }, home: function () { location.href = "/index.html"; }
	};

	/* ---------- the bar ---------- */
	if (sub) { $("ba-fav").hidden = true; $("ba-home").onclick = S.home; }
	else if (B.kind === "tool") {
		lset("ba:recent", [B.slug].concat(S.recent().filter(function (s) { return s !== B.slug; })).slice(0, 12));
		var f = $("ba-fav"), paint = function () { var on = S.fav().indexOf(B.slug) >= 0; f.setAttribute("aria-pressed", String(on)); f.title = on ? "Remove from favourites" : "Add to favourites"; };
		f.onclick = function () { var on = S.toggle(B.slug); paint(); toast(on ? "Added to your favourites" : "Removed from your favourites"); }; paint();
		$("ba-home").onclick = S.home;
	}
	function toast(t) { if (window.MESAppToast) return window.MESAppToast(t); var e = D.createElement("div"); e.className = "app-toast"; e.setAttribute("role", "status"); e.textContent = t; D.body.appendChild(e); setTimeout(function () { e.remove(); }, 3200); }
	window.MESBundleToast = toast;
	/* what a tool copies can go straight to somebody: "Share" for some seconds after every copy (phones and tablets) */
	var cb = null, ct = 0;
	if (!desk && navigator.share) window.MESBundleCopied = function (t) {
		if (!t || B.kind !== "tool") return; if (!cb) { cb = D.createElement("button"); cb.type = "button"; cb.id = "ba-share"; cb.textContent = "Share it…"; D.body.appendChild(cb); }
		cb.onclick = function () { hide(); var url = /^https:\/\/\S+$/.test(t); navigator.share(url ? { title: D.title, url: t } : { title: D.title, text: t }).catch(function () { }); };
		(D.fullscreenElement || D.body).appendChild(cb); cb.classList.add("on"); clearTimeout(ct); ct = setTimeout(hide, 7000);
	};
	function hide() { cb.classList.remove("on"); }

	/* ---------- tabs (bundle.json "tabs") ---------- */
	var tabs = $("ba-tabs");
	if (tabs) {
		R.classList.add("ba-tabbed"); if (B.tabs.indexOf(B.slug) >= 0) R.classList.add("ba-ontab");
		tabs.addEventListener("click", function (e) { var a = e.target.closest("a"); if (!a) return; e.preventDefault(); e.stopPropagation(); if (big()) leave(); if (a.hasAttribute("data-more")) { if (B.kind === "home") scrollTo(0, 0); else S.home(); } else if (a.getAttribute("aria-current")) scrollTo({ top: 0, behavior: "smooth" }); else S.open(a.getAttribute("href").slice(1)); });
		/* the keyboard of a phone is open: the tabs step aside, the room belongs to the tool */
		if (!desk) { var typing = function () { var a = D.activeElement; R.classList.toggle("ba-typing", !!a && /^(INPUT|TEXTAREA)$/.test(a.nodeName) && !a.readOnly && !/^(checkbox|radio|range|color|button|file)$/.test(a.type)); }; D.addEventListener("focusin", typing); D.addEventListener("focusout", function () { setTimeout(typing, 60); }); }
	}

	/* ---------- menu ---------- */
	var menu = $("menu");
	menu.addEventListener("click", function (e) {
		var a = e.target.closest("[data-ba]"), t = e.target.closest("[data-ts]");
		if (t) { e.stopPropagation(); var st = [80, 90, 100, 110, 125, 150, 175, 200], v = parseFloat(localStorage.getItem("ba:size")) || 100, i = st.reduce(function (b, x, k) { return Math.abs(x - v) < Math.abs(st[b] - v) ? k : b; }, 0); i = Math.max(0, Math.min(st.length - 1, i + +t.dataset.ts)); try { localStorage.setItem("ba:size", st[i]); } catch (x) { /* ignore */ } size(); dispatchEvent(new Event("resize")); }
		if (!a) return;
		if (a.dataset.ba === "home") S.home();
		if (a.dataset.ba === "share") share();
	}, true);
	function size() { $("ba-tsv").textContent = window.MESBundleSize() + "%"; } size();
	function share() { var u = "https://mes.fm/" + B.slug, t = D.title; if (navigator.share) navigator.share({ title: t, url: u }).catch(function () { }); else if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast("Link copied"); }); }

	/* ---------- links: another tool of this app opens here, everything else on the web ---------- */
	D.addEventListener("click", function (e) {
		var a = e.target.closest && e.target.closest("a[href]"); if (!a || e.defaultPrevented || a.hasAttribute("download")) return;
		var raw = a.getAttribute("href"); if (!raw || raw[0] === "#" || /^(javascript|blob|data|mailto|tel):/i.test(raw)) return;
		var u; try { u = new URL(raw, location.href); } catch (x) { return; }
		var own = u.host === location.host && u.protocol === location.protocol, mes = own || /^(www\.)?mes\.fm$/.test(u.host); if (!mes && !own) { if (!a.target) { e.preventDefault(); window.open(u.href, "_blank", "noopener"); } return; }
		var p = u.pathname.replace(/^\/|\/(index\.html)?$/g, "").replace(/\.html$/, "");
		if (own && p === B.slug && (u.hash || !u.search)) return;
		e.preventDefault();
		if (all.indexOf(p) >= 0 && !a.closest("#menu")) S.open(p, u.search + u.hash);
		else window.open("https://mes.fm" + u.pathname.replace(/\/index\.html$/, "") + u.search + u.hash, "_blank", "noopener");
	});
	/* scripts that go somewhere by themselves (window.open("/other-page")) */
	var wo = window.open.bind(window); window.open = function (u, t, x) { var s = String(u || ""); if (/^\/(?!\/)/.test(s)) { var p = s.slice(1).split(/[?#]/)[0]; if (all.indexOf(p) >= 0) { S.open(p, s.slice(p.length + 1)); return null; } s = "https://mes.fm" + s; } return wo(s || u, t, x); };

	/* ---------- the picture fills the app: leave it with Back, and by turning the phone sideways ---------- */
	/* the 2D and 3D graph have their own "Fill window" (a class on the body): the page shows it as .ba-own, so Back, turning the phone and the clock know it */
	/* (tic-tac-toe and backgammon too) */
	var OWN = "#gc-win,#g3-win,#tt-fill,#bgm-fill", own = D.querySelector(OWN); if (own) { var ownNow = function () { var o = /(^| )(g[c3]-win|tt-filling)( |$)/.test(D.body.className) || R.classList.contains("bgm-filled"); if (o !== R.classList.contains("ba-own")) R.classList.toggle("ba-own", o); }, ownMo = new MutationObserver(ownNow); ownMo.observe(D.body, { attributes: true, attributeFilter: ["class"] }); ownMo.observe(R, { attributes: true, attributeFilter: ["class"] }); ownNow(); }
	function big() { return D.fullscreenElement ? "fs" : R.classList.contains("mes-fill-on") ? "fill" : R.classList.contains("mes-pfill-on") ? "panel" : R.classList.contains("ba-own") ? "own" : ""; }
	function leave() { var b = big(); if (b === "fs") D.exitFullscreen(); else if (b === "fill" && window.MESStage) window.MESStage.leave(); else if (b === "panel" && window.MESPanel) window.MESPanel.close(); else if (b === "own") own.click(); return !!b; }
	window.MESBundleBack = function () { if (leave()) return true; 
		if (window.MESBundleExtraBack && window.MESBundleExtraBack()) return true;
		if (B.start) { if (B.kind === "home") { if (window.MESBundleHomeBack && window.MESBundleHomeBack()) return true; S.open(B.start); return true; } if (B.slug === B.start) return false; if (B.tabs.indexOf(B.slug) >= 0) S.open(B.start); else S.home(); return true; }
		if (B.kind === "tool") { S.home(); return true; } return window.MESBundleHomeBack ? window.MESBundleHomeBack() : false; };
	if (!desk && B.kind === "tool") {
		var auto = false, rot = $("ba-rot"), on = function () { return (B.noside || []).indexOf(B.slug) < 0 && lget("ba:rot", true); }, last = null, seen = function (b) { return b && !b.disabled && b.offsetParent; };
		var shown = function (sel) { return Array.prototype.filter.call(D.querySelectorAll(sel), seen)[0]; };
		var turn = function () {
			var side = innerWidth > innerHeight && innerHeight < 520; if (side === last) return; last = side; if (!on() || /^(INPUT|TEXTAREA|SELECT)$/.test((D.activeElement || {}).nodeName) && D.activeElement.type !== "range") return;
			if (side && !big()) { var b = shown(".mes-sbar [data-fill]") || shown(".mes-pbtn:not([aria-pressed=true])") || shown(OWN); if (b) { b.click(); auto = !!big(); } }
			else if (!side && auto && big()) { leave(); auto = false; }
		};
		addEventListener("resize", function () { setTimeout(turn, 200); }); addEventListener("load", function () { setTimeout(turn, 500); });
		if (rot) { rot.checked = lget("ba:rot", true); rot.onchange = function () { lset("ba:rot", rot.checked); last = null; turn(); }; }
		/* clock and battery line away while the picture fills a phone held sideways */
		var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MesShell, im = false;
		if (P) { var sync = function () { var w = !!big() && innerWidth > innerHeight; if (w !== im) { im = w; P.immersive({ on: w }).catch(function () { }); } }; new MutationObserver(sync).observe(R, { attributes: true, attributeFilter: ["class"] }); addEventListener("resize", sync); }
	} else if ($("ba-rot")) $("ba-rot").checked = lget("ba:rot", true);

	/* the strips under the clock and the home line have the page's colours (native/) */
	var PL = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MesShell, was = null;
	if (PL && PL.look) { var tell = function () { var d = R.classList.contains("dark"), t = R.classList.contains("ba-tabbed") && !R.classList.contains("ba-typing") && innerWidth < 640 && !big(), k = d + " " + t; if (k !== was) { was = k; PL.look({ dark: d, tabs: t }).catch(function () { }); } }; tell(); new MutationObserver(tell).observe(R, { attributes: true, attributeFilter: ["class"] }); addEventListener("resize", tell); }

	/* the introduction above the picture: two lines, a tap opens it (more room for the picture) */
	if (!desk) Array.prototype.forEach.call(D.querySelectorAll('#main-content p[class*="-lead"]'), function (p) { if (p.textContent.length < 110) return; p.classList.add("ba-clamp"); p.title = "Tap to read all"; p.addEventListener("click", function (e) { if (!e.target.closest("a,button")) p.classList.toggle("ba-clamp"); }); });
	/* equations inside the folded text need a size when they are typeset: MathJax runs on load, the text is opened later */
	var how = D.querySelector(".ba-how"); if (how) how.addEventListener("toggle", function () { dispatchEvent(new Event("resize")); });
	/* iOS zooms into a box whose letters are under 16px: lift those, and leave larger ones as the page made them (see bundle.css) */
	if (R.classList.contains("ba-ios")) { var lift = function (e) { var t = e.target; if (t && t.matches && t.matches("input,select,textarea") && parseFloat(getComputedStyle(t).fontSize) < 16) t.style.fontSize = "16px"; }; ["touchstart", "focusin"].forEach(function (n) { D.addEventListener(n, lift, { capture: true, passive: true }); }); }
	/* an empty date or time box shows nothing on an iPhone: bundle.css writes "Tap to choose" into it. The pages fill boxes themselves too, so look now and then */
	if (R.classList.contains("ba-ios")) { var dates = function () { D.querySelectorAll("input[type=date],input[type=time],input[type=month],input[type=datetime-local]").forEach(function (e) { e.classList.toggle("ba-empty", !e.value); }); }; dates(); D.addEventListener("input", dates, true); setInterval(dates, 600); }
	/* Enter on a phone: the answer stands behind the keyboard, so put it away, unless the page went on to another box or Enter was a new line */
	if (R.classList.contains("ba-touch") && B.kind === "tool") addEventListener("keydown", function (e) { var t = e.target; if (e.key !== "Enter" || e.isComposing || !t.matches || !t.matches("input,textarea")) return; setTimeout(function () { if (D.activeElement === t && (t.tagName === "INPUT" || e.defaultPrevented)) t.blur(); }, 80); }, true);
	/* Alt+Left / Escape on a computer: back to the list is a menu command there (desktop.js) */
	window.MESBundleUI = { big: big, leave: leave, share: share, toast: toast };
})();
