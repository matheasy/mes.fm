/* MES Tools, the list: a word, link, text, picture or file goes straight to the tool that can do something with it */
(function () {
	"use strict";
	var D = document, T = window.MESTake, esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }, now = null, $ = function (i) { return D.getElementById(i); };
	function names() { var o = {}; window.MESBUNDLE_LIST.groups.forEach(function (g) { g.tools.forEach(function (t) { o[t.s] = t.t; }); }); return o; }
	function rows(l, src) { var n = names(); return '<div class="mt-for" data-src="' + src + '">' + l.map(function (x) { return '<button type="button" data-to="' + x.s + ":" + x.k + '"><img src="/bundle/icons/' + x.s + '.webp" alt="" width="40" height="40"><span><b>' + esc(x.t) + "</b><small>" + esc(n[x.s] || "") + "</small></span></button>"; }).join("") + "</div>"; }
	function quoted(t) { t = t.trim().replace(/\s+/g, " "); return "“" + esc(t.length > 60 ? t.slice(0, 57) + "…" : t) + "”"; }
	/* typed in the search box: below the tools found, or alone when none is */
	function typed(t) { var l = t.trim().length > 1 ? T.forText(t) : []; return l.length ? '<section class="ba-sec"><h2>Use ' + quoted(t) + "</h2>" + rows(l, "q") + "</section>" : ""; }
	window.MESBundleAnswer = function (t) { return T.host(t.trim()) || !known(t) ? typed(t) : ""; };
	window.MESBundleAfter = function (t) { return T.host(t.trim()) || !known(t) ? "" : typed(t); };
	/* is it (part of) the name of a tool? Then the tools come first */
	function known(t) { t = t.trim().toLowerCase(); return window.MESBUNDLE_LIST.groups.some(function (g) { return g.tools.some(function (x) { return (x.t + " " + x.d + " " + (x.k || "")).toLowerCase().indexOf(t) >= 0; }); }); }

	/* ---------- the box for things that are not typed ---------- */
	var bar = D.createElement("div"); bar.className = "mt-bar";
	bar.innerHTML = '<button type="button" id="mt-paste">Paste</button><button type="button" id="mt-open">Open a picture or file</button><input type="file" id="mt-file" multiple hidden>'; D.querySelector(".ba-search").after(bar);
	var box = D.createElement("section"); box.className = "mt-box"; box.id = "mt-box"; box.hidden = true; box.setAttribute("aria-live", "polite"); bar.after(box);
	function show(it) {
		var files = it.files || [], l = files.length ? T.forFiles(files) : T.forText(it.text); if (!files.length && !(it.text || "").trim()) return toast("Nothing to paste. Copy a text or picture first.");
		if (now && now.url) URL.revokeObjectURL(now.url); now = { files: files, text: it.text || "", url: files.length === 1 && T.kind(files[0]) === "pic" ? URL.createObjectURL(files[0]) : "" };
		box.innerHTML = '<div class="mt-head">' + (now.url ? '<img src="' + now.url + '" alt="">' : "") + "<div><h2>What do you want to do with it?</h2><p>" + (files.length > 1 ? files.length + " files" : files.length ? esc(files[0].name) : quoted(now.text)) + '</p></div><button type="button" id="mt-x" aria-label="Close">&#10005;</button></div>' + (l.length ? rows(l, "it") : "<p>No tool here fits this one.</p>");
		box.hidden = false; scrollTo(0, 0); var i = box.querySelector(".mt-head img"); if (i) i.onerror = function () { i.remove(); };
	}
	function close() { box.hidden = true; box.innerHTML = ""; if (now && now.url) URL.revokeObjectURL(now.url); now = null; window.MESToolsTake.drop().catch(function () { }); }
	function toast(t) { window.MESBundleToast(t); }
	window.MESToolsShow = show;
	D.addEventListener("click", function (e) { var b = e.target.closest("[data-to]"); if (!b) return; var p = b.dataset.to.split(":"); window.MESToolsTake.send(b.parentNode.dataset.src === "q" ? { text: $("ba-q").value } : now, { s: p[0], k: p[1] }); });
	box.addEventListener("click", function (e) { if (e.target.closest("#mt-x")) close(); });
	$("mt-open").onclick = function () { $("mt-file").click(); }; $("mt-file").onchange = function () { var l = [].slice.call(this.files); this.value = ""; if (l.length) show({ files: l }); };
	$("mt-paste").onclick = function () {
		var c = navigator.clipboard, text = function () { return c.readText().then(function (t) { show({ text: t }); }); }, no = function () { toast(window.MESDeskBridge ? "Nothing to paste. Copy a text or picture first." : "Touch and hold the search box and choose Paste."); };
		if (!c) return no(); if (!c.read || /Android/.test(navigator.userAgent)) return text().catch(no);
		c.read().then(function (l) { var i = l[0], t = i && i.types.filter(function (x) { return /^image\//.test(x); })[0]; if (t) return i.getType(t).then(function (b) { show({ files: [new File([b], "Pasted picture." + (t.split("/")[1] || "png").replace("jpeg", "jpg"), { type: t })] }); }); return i && i.types.indexOf("text/plain") >= 0 ? i.getType("text/plain").then(function (b) { return b.text(); }).then(function (x) { show({ text: x }); }) : no(); }).catch(no);
	};
	D.addEventListener("paste", function (e) { var d = e.clipboardData; if (!d) return; if (d.files.length) { e.preventDefault(); show({ files: [].slice.call(d.files) }); } else if (e.target.id !== "ba-q" && d.getData("text")) { e.preventDefault(); show({ text: d.getData("text") }); } });
	["dragenter", "dragover"].forEach(function (k) { D.addEventListener(k, function (e) { e.preventDefault(); D.body.classList.add("mt-over"); }); }); ["dragleave", "drop"].forEach(function (k) { D.addEventListener(k, function (e) { if (k === "drop" || !e.relatedTarget) D.body.classList.remove("mt-over"); }); });
	D.addEventListener("drop", function (e) { e.preventDefault(); var d = e.dataTransfer, l = [].slice.call(d.files); if (l.length) show({ files: l }); else if (d.getData("text")) show({ text: d.getData("text") }); });
	addEventListener("DOMContentLoaded", function () {
		var hb = window.MESBundleHomeBack; window.MESBundleHomeBack = function () { if (!box.hidden) { close(); return true; } return hb ? hb() : false; };
		if (sessionStorage.getItem("ba:in") === "home") { sessionStorage.removeItem("ba:in"); window.MESToolsTake.get().then(function (x) { if (x) show(x); }); }
	});
})();
