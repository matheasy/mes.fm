/* MESSport: the small shared page kit of the sports games (curling, bowling, basketball; js_parts "../sport-kit/kit.js").
   var K = MESSport.kit("cu", "mes-curling:v1", defaults)
     K.$(name) = element "cu-<name>",  K.S settings (localStorage) + K.save(),  K.esc / clamp / toast / copy
     K.seg(name, key, fn)     a .tu-seg group bound to S[key];  K.sel(name, key, fn) a <select>;  K.chk(name, key, fn) a checkbox
     K.tabs(fn(tab))          the section tabs (data-t);  K.show(tab)
     K.sound.tone / noise     synthesised sounds, silent when S.snd is false;  K.soundButton(name)
     K.keys(fn(e, key))       key presses while the game is on screen and nobody is typing
     K.panel(onChange)        Fill window + Full screen (panel-view.js) on cu-view / cu-pbar / cu-stage
     K.zoom(fn() -> stage)    + and - buttons on the picture (.sp-zoom; each page says where in its app.css) and the keys + -
     K.banner(html, [{t, fn, main}]) / K.hideBanner()
     K.share(o)               main_js/score-share.js;  K.hiveBackup(el, app, get, put) = save / load settings on Hive */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESSport) return;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function kit(p, KEY, defs) {
		var root = document.getElementById(p); if (!root) return null;
		var K = { root: root, S: defs, esc: esc, MOCK: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), TOUCH: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches };
		var S = K.S;
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) for (var k in sv) S[k] = sv[k]; } catch (e) { /* defaults */ }
		K.save = function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
		var $ = K.$ = function (id) { return document.getElementById(p + "-" + id); };
		K.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
		K.rnd = function () { return Math.random().toString(36).slice(2, 10); };
		K.ago = function (ms) { var m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
		K.dark = function () { return document.body.classList.contains("dark-mode"); };
		var tt = 0;
		K.toast = function (msg, html) { var t = $("toast"); var f = document.fullscreenElement || document.querySelector(".mes-pfill"), h = f && f.contains && f !== document.documentElement ? f : t._home || (t._home = t.parentNode); if (!t._home) t._home = t.parentNode; if (t.parentNode !== h) h.appendChild(t); if (html) t.innerHTML = msg; else t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 4200); };
		K.copy = function (text, done) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { K.toast(done); }, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text); };
		K.seg = function (id, key, fn) {
			var g = $(id);
			function sync() { [].forEach.call(g.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(S[key]))); }); }
			g.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; var v = b.getAttribute("data-v"); S[key] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v; K.save(); sync(); if (fn) fn(S[key]); });
			sync(); return sync;
		};
		K.sel = function (id, key, fn) { var e = $(id); e.value = String(S[key]); if (e.selectedIndex < 0) e.selectedIndex = 0; e.addEventListener("change", function () { S[key] = /^-?\d+(\.\d+)?$/.test(e.value) ? +e.value : e.value; K.save(); if (fn) fn(S[key]); }); };
		K.chk = function (id, key, fn) { var e = $(id); e.checked = !!S[key]; e.addEventListener("change", function () { S[key] = e.checked; K.save(); if (fn) fn(S[key]); }); };
		var tabFn = null;
		K.show = function (t) {
			[].forEach.call($("tabs").querySelectorAll("[data-t]"), function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; $("p-" + b.getAttribute("data-t")).hidden = !on; });
			K.tab = t; if (tabFn) tabFn(t);
		};
		K.tabs = function (fn) {
			tabFn = fn; K.tab = "play";
			$("tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) K.show(b.getAttribute("data-t")); });
			$("tabs").addEventListener("keydown", function (e) { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; var l = [].slice.call(this.querySelectorAll("[data-t]")), i = l.indexOf(document.activeElement); if (i < 0) return; i = (i + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length; l[i].focus(); K.show(l[i].getAttribute("data-t")); e.preventDefault(); e.stopPropagation(); });
		};
		/* sound */
		var AC = null, nb = null;
		function audio() {
			if (S.snd === false) return null;
			try { if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (AC.state === "suspended") AC.resume(); } catch (e) { return null; }
			return AC;
		}
		K.sound = {
			tone: function (dur, type, f0, f1, vol, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			noise: function (dur, type, f0, f1, q, vol, att, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), n = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; n.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(t); n.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			/* a sound that keeps going (rumble of a stone, a rolling ball): set(volume 0..1, frequency), 0 = off */
			loop: function (type, q) { var n = null, fl, g; return function (vol, f) { if (!vol || !audio()) { if (g) g.gain.setTargetAtTime(0, AC.currentTime, 0.05); return; } try { if (!n) { n = AC.createBufferSource(); n.buffer = nb; n.loop = true; fl = AC.createBiquadFilter(); fl.type = type; fl.Q.value = q; g = AC.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(); } g.gain.setTargetAtTime(vol, AC.currentTime, 0.06); fl.frequency.setTargetAtTime(f, AC.currentTime, 0.06); } catch (e) { /* optional */ } }; },
			cheer: function (v) { K.sound.noise(2.2, "bandpass", 700, 950, 0.6, 0.3 * (v || 1), 0.3); K.sound.noise(2, "bandpass", 1300, 1700, 0.8, 0.13 * (v || 1), 0.3, 0.1); }
		};
		K.soundButton = function (id) { var b = $(id); function sy() { b.textContent = S.snd !== false ? "🔊" : "🔇"; b.setAttribute("aria-pressed", String(S.snd !== false)); } b.addEventListener("click", function () { S.snd = S.snd === false; K.save(); sy(); if (S.snd) K.sound.tone(0.06, "sine", 900, 900, 0.08); }); sy(); };
		K.keys = function (fn) {
			document.addEventListener("keydown", function (e) {
				if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), select, textarea, [contenteditable]")) return;
				if (e.ctrlKey || e.metaKey || e.altKey) return;
				if (K.tab && K.tab !== "play") return;
				if (document.querySelector("[aria-modal=true]:not([hidden])")) return;
				fn(e, e.key.length === 1 ? e.key.toLowerCase() : e.key);
			});
		};
		K.panel = function (onChange) {
			function add() { window.MESPanel.add($("view"), { bar: $("pbar"), stage: $("stage"), onChange: function () { setTimeout(onChange, 30); } }); }
			if (window.MESPanel) add(); else window.addEventListener("load", function () { if (window.MESPanel) add(); });
		};
		K.zoom = function (get) {
			var w = document.createElement("div"); w.className = "sp-zoom"; w.id = p + "-zoom"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "Zoom");
			function go(k) { var s = get(); if (s) s.zoom(k); }
			[["−", "Zoom out (-)", 1.25], ["+", "Zoom in (+)", 0.8]].forEach(function (x) { var b = document.createElement("button"); b.type = "button"; b.className = "sp-ob"; b.textContent = x[0]; b.title = x[1]; b.setAttribute("aria-label", x[1].slice(0, -4)); b.addEventListener("click", function () { go(x[2]); }); w.appendChild(b); });
			$("stage").appendChild(w); K.keys(function (e, k) { if (k === "+" || k === "=") go(0.8); else if (k === "-" || k === "_") go(1.25); }); return w;
		};
		K.banner = function (html, btns) {
			var b = $("banner"); b.innerHTML = '<div class="sp-bin">' + html + (btns && btns.length ? '<div class="sp-bbtns"></div>' : "") + "</div>"; b.hidden = false; b.classList.toggle("is-plain", !(btns && btns.length));
			(btns || []).forEach(function (x, i) { var q = document.createElement("button"); q.type = "button"; q.className = "sp-big" + (i ? " sp-big--2" : ""); q.textContent = x.t; q.addEventListener("click", x.fn); b.querySelector(".sp-bbtns").appendChild(q); if (!i) setTimeout(function () { try { q.focus({ preventScroll: true }); } catch (e) { /* old */ } }, 40); });
		};
		/* a small button on a control panel that folds it away (remembered) */
		K.fold = function (id, label) {
			var el = $(id), b = document.createElement("button"), k = "fold_" + id; b.type = "button"; b.className = "sp-ob sp-fold"; el.insertBefore(b, el.firstChild);
			function sy() { el.classList.toggle("is-folded", !!S[k]); b.textContent = S[k] ? "⚙ " + label : "▾"; b.title = S[k] ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!S[k])); }
			b.addEventListener("click", function () { S[k] = !S[k]; K.save(); sy(); }); sy();
		};
		K.hideBanner = function () { $("banner").hidden = true; };
		K.canvas = function (c, w, h) { var d = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } c.style.width = w + "px"; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return x; };
		/* save / load the page's settings and statistics on Hive (main_js/hive.js + hive-store.js) */
		K.hiveBackup = function (box, app, what, get, put) {
			function H() { return window.MESHive; } function ST() { return window.MESHiveStore; }
			function draw() {
				var u = H() && H().user(), n = u ? u.name : "";
				if (!H() || !ST()) { box.innerHTML = '<p class="tu-note">The Hive helpers did not load: reload the page to save on Hive.</p>'; return; }
				box.innerHTML = n ? '<p>Signed in as <b>@' + esc(n) + '</b></p><div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-h="save">⬢ Save to Hive</button><button type="button" class="tu-btn" data-h="load">Load from Hive</button><button type="button" class="tu-btn" data-h="out">Log out</button></div>' :
					'<div class="sp-row"><input class="tu-input sp-user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>';
			}
			box.addEventListener("click", function (e) {
				var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
				if (a === "in") { H().login(box.querySelector(".sp-user").value).then(function () { draw(); }, function (er) { if (/keychain|signer/i.test((er && er.message) || "")) { var d = document.createElement("div"); d.innerHTML = H().helpHtml(); box.appendChild(d); } else K.toast((er && er.message) || "Could not log in."); }); return; }
				if (a === "out") { H().logout(); draw(); return; }
				b.disabled = true;
				var me = H().user().name, st = ST(), P = a === "save" ? st.save(app, "all", get(), { encrypt: false }) :
					st.list(me, { app: app, name: "all", first: true }).then(function (l) { l = l.filter(function (x) { return x.complete; }); return l.length ? st.load(l[0]) : null; });
				P.then(function (r) { b.disabled = false; if (a === "save") K.toast("Saved on Hive (" + what + ")."); else if (!r) K.toast("Nothing saved on Hive yet."); else { put(typeof r === "string" ? r : r.text !== undefined ? r.text : r); K.toast("Loaded from Hive."); } }, function (er) { b.disabled = false; K.toast((er && er.message) || "That did not work."); });
			});
			if (H()) H().onChange(draw); draw(); K.hiveRedraw = draw;
		};
		return K;
	}
	window.MESSport = { kit: kit, esc: esc };
})();
