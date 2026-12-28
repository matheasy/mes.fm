/* made by desktop-shell/sync-update.py from src/update-ui.js: change it there. Runs beside the page (its own world), so no page has to know about it. */
"use strict";
/* The card and the button for update.js, in the page of every MES desktop program. No page has to load it: main.js puts it into every window of the shared shell, and update-preload.js (made by sync-update.py) does it in
   pdf-desktop, screenshot-desktop and gallery-desktop.
   MESUpdateUI({ on: cb => ..., call: (ch, what) => Promise, mac, bars: [[bar, the element the button stands in front of], ...] })
   The button stays in the top bar until the new version is installed; a program without a bar here shows the card alone. The card never covers a
   full-screen picture, takes no focus from what is being typed, and Later puts it away for 3 days. */
window.MESUpdateUI = function (o) {
	"use strict";
	var call = o.call;
	var late = false, c = null, txt, bar, go, later, b = null, news = null, doing = false;
	var BARS = o.bars || [];
	var st = document.createElement("style");
	st.textContent = ".desk-upd{position:fixed;right:14px;bottom:14px;z-index:2147483600;width:min(340px,calc(100vw - 28px));box-sizing:border-box;padding:12px 14px;border-radius:12px;background:#fffbe6;border:1px solid #d9b84a;box-shadow:0 8px 28px rgba(0,0,0,.3);font:14px/1.4 system-ui,sans-serif;text-align:left}.desk-upd *{color:#2b2410!important;font-family:inherit}.desk-upd p{margin:4px 0 10px}.desk-upd i{display:block;height:4px;width:0;border-radius:2px;background:#a07a00;margin-bottom:8px}.desk-upd button{font:inherit;padding:6px 14px;border-radius:7px;border:1px solid #a07a00;background:#fff;cursor:pointer;margin-right:8px}.desk-upd button.is-go{background:#7d5f00;color:#fff!important;font-weight:700}.desk-upd button[hidden]{display:none}"
		+ "button.desk-upb.desk-upb.desk-upb{flex:none;margin:0 4px;padding:6px 12px;border-radius:8px;border:1px solid #b98f12!important;background:#ffd54a!important;color:#2b2410!important;font:700 13px/1.3 system-ui,sans-serif;white-space:nowrap;cursor:pointer;width:auto;height:auto}button.desk-upb.desk-upb.desk-upb:hover{background:#ffe07a!important}@media print{.desk-upd,.desk-upb{display:none!important}}";
	function button() {
		if (b && b.isConnected) { b.textContent = "\u2B06\uFE0E Update to " + news.v; return; }
		for (var i = 0; i < BARS.length; i++) {
			var t = document.querySelector(BARS[i][0]), n = t && t.querySelector(BARS[i][1]); if (!t) continue;
			b = document.createElement("button"); b.type = "button"; b.className = "desk-upb"; b.textContent = "\u2B06\uFE0E Update to " + news.v; b.title = news.name + " " + news.v + " is ready. You have " + news.now + ".";
			b.onclick = function () { if (c && !doing) { c.remove(); c = null; } else if (!c) card(); }; t.insertBefore(b, n && n.parentNode === t ? n : null); return;
		}
	}
	function place() {
		if (!c || !b || !b.isConnected) return; var r = b.getBoundingClientRect(); if (!r.width) return;
		c.style.bottom = "auto"; c.style.right = "auto"; c.style.top = r.bottom + 8 + "px"; c.style.left = Math.max(14, Math.min(r.left, innerWidth - c.offsetWidth - 14)) + "px";
	}
	function card() {
		var v = news; if (c) c.remove(); if (document.fullscreenElement) { document.addEventListener("fullscreenchange", function f() { document.removeEventListener("fullscreenchange", f); if (!c) card(); }); return; } c = document.createElement("div"); c.setAttribute("role", "status"); c.className = "desk-upd";
		c.innerHTML = "<b></b><p></p><i></i><button type='button' class='is-go'>Update</button><button type='button'>Later</button>";
		c.querySelector("b").textContent = v.name + " " + v.v + " is ready"; txt = c.querySelector("p"); txt.textContent = (v.what || "You have version " + v.now + ".") + (v.store ? " You get it in the " + v.store + "." : ""); bar = c.querySelector("i"); go = c.querySelectorAll("button")[0]; later = c.querySelectorAll("button")[1]; if (v.store) go.textContent = "Open the " + v.store;
		later.onclick = function () { call("update", "later"); c.remove(); c = null; };
		go.onclick = function () {
			if (v.store) { call("update", "get").then(function () { txt.textContent = "Press Update in the " + v.store + ". It may be under way already: the store also updates by itself."; later.textContent = "Close"; }, function (e) { txt.textContent = e.message || String(e); }); return; }
			go.hidden = true; doing = true; txt.textContent = "Downloading…";
			call("update", "get").then(function (r) { if (!r) throw new Error("The download did not start."); if (r.restart) { txt.textContent = v.name + " closes now and opens again" + (o.mac ? " with your files." : " when the installer is done."); return; } txt.textContent = r.mac ? "The new version is open in Finder. Close " + v.name + ", drag the new one onto Applications and choose Replace. Your files and settings stay." : "The installer is open. Follow it; your files and settings stay."; later.textContent = "Close"; }).catch(function (e) { go.hidden = false; go.textContent = "Try again"; txt.textContent = e.message || String(e); }).then(function () { doing = false; });
		};
		(document.body || document.documentElement).appendChild(c); place();
	}
	addEventListener("resize", place);
	function got(v) {
		if (!v) return; if (v.held) { if (!c) card(); txt.textContent = "The new version goes in when you close " + news.name + "."; go.hidden = false; go.textContent = "Restart now"; go.onclick = function () { call("update", "restart"); }; return; }
		if (v.progress != null) { if (c && doing) { txt.textContent = v.step || "Downloading… " + v.progress + "%"; bar.style.width = v.progress + "%"; } return; }
		news = v; if (!st.isConnected) document.head.appendChild(st); button(); if ((v.card || v.due && !v.card && late && !b) && !doing) card(); late = false;
	}
	function ask() { call("update", "state").then(function (v) { late = !!v; got(v); }, function () { }); }
	o.on(got); if (document.readyState === "complete") ask(); else addEventListener("load", ask);
};
(function () {
	const { ipcRenderer } = require("electron"); if (window.top !== window) return;
	MESUpdateUI({ mac: process.platform === "darwin", bars: [["#pd .pd-top-l", "#none"], ["#ab", "#ab-folder"], ["#bar", "#b-lib"]],
		on: cb => ipcRenderer.on("mes:update", (e, v) => cb(v)),
		call: (ch, what) => ipcRenderer.invoke("mes:" + ch, what).then(r => { if (r && r.error) throw new Error(r.error); return r ? r.value : null; }) });
})();
