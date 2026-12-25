/* MES Games: what every game of the app shares (runs before the game's own script).
   1. One sound switch for all games (menu; localStorage mg:sound), and small sounds for the games whose web page has none: window.MGS("move" | "disc" | "card" ...), called by patches.py.
   2. The board comes first: the page's card with level, opponent and variants becomes a sheet that opens from one line above the board ("Computer · Medium · White"). */
(function () {
	"use strict";
	var D = document, B = window.MESBUNDLE, off = false, list = [];
	try { off = localStorage.getItem("mg:sound") === "0"; } catch (e) { /* on, then */ }

	/* ---------- sound ---------- */
	var Real = window.AudioContext || window.webkitAudioContext;
	if (Real) {
		var Ctx = class extends Real {
			constructor(o) { super(o || {}); list.push(this); if (off) super.suspend().catch(function () { }); }
			resume() { return off ? Promise.resolve() : super.resume(); }
			hush() { return super.suspend(); }
		};
		window.AudioContext = window.webkitAudioContext = Ctx;
	}
	/* the phone rings, or another app comes in front: silence, and the sound comes back with the game */
	D.addEventListener("visibilitychange", function () {
		list.forEach(function (c) { if (D.hidden) { if (c.state === "running") { c._mg = true; c.hush().catch(function () { }); } } else if (c._mg) { c._mg = false; c.resume().catch(function () { }); } });
	});
	addEventListener("pointerdown", function () { list.forEach(function (c) { if (c.state === "interrupted") c.resume().catch(function () { }); }); }, true);
	var ac = null, noise = null, last = {};
	/* [kind of wave or "n" = noise, frequency, starts after s, lasts s, loudness, slides to] */
	var SND = {
		move: [["n", 900, 0, 0.05, 0.5], ["sine", 190, 0, 0.07, 0.35]], disc: [["n", 1500, 0.02, 0.04, 0.3], ["triangle", 240, 0.28, 0.08, 0.35], ["n", 700, 0.28, 0.05, 0.35]],
		card: [["n", 3200, 0, 0.05, 0.28]], deal: [["n", 3000, 0, 0.045, 0.24], ["n", 3300, 0.07, 0.045, 0.24], ["n", 2900, 0.14, 0.045, 0.24], ["n", 3200, 0.21, 0.045, 0.24]],
		tap: [["n", 2200, 0, 0.025, 0.25]], open: [["triangle", 520, 0, 0.05, 0.16, 700]], flag: [["triangle", 420, 0, 0.05, 0.24], ["triangle", 620, 0.05, 0.06, 0.24]],
		boom: [["n", 160, 0, 0.6, 1], ["sine", 90, 0, 0.5, 0.7, 35]], dice: [["n", 1700, 0, 0.03, 0.4], ["n", 1300, 0.07, 0.03, 0.4], ["n", 1900, 0.13, 0.03, 0.3], ["n", 1100, 0.2, 0.04, 0.35]],
		chip: [["sine", 2600, 0, 0.05, 0.16], ["sine", 3300, 0.045, 0.06, 0.14]], win: [["triangle", 523, 0, 0.16, 0.3], ["triangle", 659, 0.12, 0.16, 0.3], ["triangle", 784, 0.24, 0.16, 0.3], ["triangle", 1047, 0.36, 0.4, 0.3]],
		lose: [["triangle", 330, 0, 0.18, 0.28], ["triangle", 262, 0.16, 0.18, 0.28], ["triangle", 196, 0.32, 0.4, 0.28]], draw: [["triangle", 392, 0, 0.16, 0.26], ["triangle", 392, 0.18, 0.25, 0.26]]
	};
	window.MGS = function (k) {
		if (off || !Ctx || D.hidden || !SND[k]) return; var t = Date.now(); if (t - (last[k] || 0) < 45) return; last[k] = t;
		try {
			if (!ac) { ac = new Ctx(); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
			if (ac.state !== "running") ac.resume();
			var now = ac.currentTime + 0.005;
			SND[k].forEach(function (x) {
				var g = ac.createGain(), s, a = now + x[2]; g.gain.setValueAtTime(0.0001, a); g.gain.linearRampToValueAtTime(x[4] * 0.5, a + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, a + x[3]);
				if (x[0] === "n") { var f = ac.createBiquadFilter(); s = ac.createBufferSource(); s.buffer = noise; f.type = x[1] < 300 ? "lowpass" : "bandpass"; f.frequency.value = x[1]; f.Q.value = 1.1; s.connect(f); f.connect(g); s.start(a, Math.random() * 0.3); }
				else { s = ac.createOscillator(); s.type = x[0]; s.frequency.setValueAtTime(x[1], a); if (x[5]) s.frequency.exponentialRampToValueAtTime(x[5], a + x[3]); s.connect(g); s.start(a); }
				g.connect(ac.destination); s.stop(a + x[3] + 0.03);
			});
		} catch (e) { /* a game without sound is still a game */ }
	};
	var menu = D.getElementById("menu"), row = D.createElement("label"), first = menu && menu.querySelector("label.r");
	if (first) {
		row.className = "r"; row.innerHTML = 'Sound in all games <input type="checkbox" id="mg-snd">'; first.parentNode.insertBefore(row, first);
		var box = row.querySelector("input"); box.checked = !off;
		box.addEventListener("change", function () { off = !box.checked; try { localStorage.setItem("mg:sound", off ? "0" : "1"); } catch (e) { /* ignore */ } list.forEach(function (c) { (off ? c.hush() : c.resume()).catch(function () { }); }); if (!off) window.MGS("win"); });
	}
	if (B.kind !== "tool") return;

	/* ---------- phones and tablets ---------- */
	var touch = D.documentElement.classList.contains("ba-touch"), ACTION = ["billiards", "snooker", "hover-racer", "flight-simulator", "droplet"], act = ACTION.indexOf(B.slug) >= 0;
	/* sideways: is the side panel open? Every game remembers it for itself; games with their buttons on the picture start with the picture alone (droplet keeps its panel: walking and hopping are there) */
	try { var SK = "mes-panel:side", mine = "mg:side:" + B.slug, had = localStorage.getItem(mine); localStorage.setItem(SK, had || JSON.stringify({ r: false, m: touch && act && B.slug !== "droplet" })); addEventListener("pagehide", function () { var v = localStorage.getItem(SK); if (v) localStorage.setItem(mine, v); }); } catch (e) { /* ignore */ }
	/* the lines about keys are for computers */
	if (touch) Array.prototype.forEach.call(D.querySelectorAll("#main-content .tu-note"), function (n) { if (/^\s*(Keys|Mouse):/.test(n.textContent) || (/Keys:/.test(n.textContent) && n.querySelector("kbd"))) n.classList.add("mg-keys"); });
	/* these are played with the picture filling the phone; ✕ Close brings the page with its records and texts back */
	if (touch && act) addEventListener("load", function () { setTimeout(function () { var U = window.MESBundleUI, b = Array.prototype.filter.call(D.querySelectorAll("#main-content .mes-pbtn:not(.mg-inbig)"), function (x) { return x.offsetParent; })[0]; if (b && U && !U.big()) b.click(); }, 350); });

	/* in the computer program every board fills the window from the start, so that all of it is in sight; a game somebody closed that way opens as a page next time (mg:page:<slug>) */
	if (!touch && ["poker", "click-test", "pet-lookalike"].indexOf(B.slug) < 0) addEventListener("load", function () {
		var PK = "mg:page:" + B.slug, U = window.MESBundleUI, page = false; try { page = localStorage.getItem(PK) === "1"; } catch (e) { /* ignore */ }
		setTimeout(function () {
			var b = Array.prototype.filter.call(D.querySelectorAll("#main-content .mes-pbtn:not(.mg-inbig),#tt-fill,#bgm-fill"), function (x) { return x.offsetParent; })[0]; if (b && U && !page && !U.big()) b.click();
			setTimeout(function () { var was = U && U.big(); new MutationObserver(function () { var n = U.big(); if (!!n === !!was) return; was = n; try { if (n) localStorage.removeItem(PK); else localStorage.setItem(PK, "1"); } catch (e) { /* ignore */ } }).observe(D.documentElement, { attributes: true, attributeFilter: ["class"] }); }, 400);
		}, 250);
	});

	/* ---------- the board first, the options in a sheet ---------- */
	var set = D.querySelector('#main-content .tu-card[class*="-setup"]:not(#pk-setup)'); if (!set) return;
	var line = D.createElement("button"), scrim = D.createElement("div"), head = D.createElement("div"), foot = D.createElement("div"), extra = null;
	line.type = "button"; line.id = "mg-line"; line.setAttribute("aria-haspopup", "dialog"); scrim.id = "mg-scrim"; set.classList.add("mg-sheet"); set.setAttribute("role", "dialog"); set.setAttribute("aria-label", "Game options");
	head.className = "mg-head"; head.innerHTML = '<b>Game options</b><button type="button" aria-label="Close">✕</button>'; foot.className = "mg-foot"; foot.innerHTML = '<button type="button" class="tu-btn tu-btn--primary">Back to the game</button>';
	set.insertBefore(head, set.firstChild); set.appendChild(foot); set.parentNode.insertBefore(line, set); set.parentNode.insertBefore(scrim, set);
	/* chess has a second box of choices (board, pieces, colours, rooms) above the board: on a phone it belongs to the options too */
	var look = D.getElementById("ch-dbar") || D.querySelector("#ch-view .ch-dbar"); if (touch && look) { set.insertBefore(look, foot); look.classList.add("mg-look"); }
	function shown(e) { for (; e && e !== set; e = e.parentElement) if (e.hidden || e.style.display === "none" || getComputedStyle(e).display === "none") return false; return true; }
	function sum() {
		var out = [], was = set.style.display; if (getComputedStyle(set).display === "none") set.style.display = "block";
		Array.prototype.forEach.call(set.querySelectorAll(".tu-field"), function (f) {
			if (out.length > 3 || f.closest("details") || !shown(f)) return;
			var s = f.querySelector("select"), b = f.querySelector('[aria-pressed="true"]'), t = s ? (s.options[s.selectedIndex] || {}).text : b ? b.textContent : ""; t = String(t || "").replace(/\s*\(.*?\)\s*/g, " ").trim(); if (t && !/^No clock$/.test(t) && t.length < 34) out.push(t);
		});
		set.style.display = was; line.innerHTML = '<span aria-hidden="true">⚙</span><span class="mg-sum"></span><b>Change</b>'; line.querySelector(".mg-sum").textContent = out.join(" · ") || "Game options"; line.setAttribute("aria-label", "Game options: " + out.join(", "));
	}
	function open(on) {
		if (on) { var fs = D.fullscreenElement; if (fs && !fs.contains(set)) D.exitFullscreen(); }
		set.classList.toggle("on", on); scrim.classList.toggle("on", on); D.documentElement.classList.toggle("mg-open", on); if (on) { set.scrollTop = 0; head.querySelector("button").focus({ preventScroll: true }); } else { sum(); line.focus({ preventScroll: true }); dispatchEvent(new Event("resize")); }
	}
	line.onclick = function () { open(true); }; scrim.onclick = head.querySelector("button").onclick = foot.querySelector("button").onclick = function () { open(false); };
	window.MESBundleExtraBack = function () { if (!set.classList.contains("on")) return false; open(false); return true; };
	/* Escape closes the sheet before anything else hears it; the letter keys of a game rest while it is open */
	addEventListener("keydown", function (e) { if (!set.classList.contains("on")) return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); open(false); } else if (!set.contains(e.target)) e.stopImmediatePropagation(); }, true);
	set.addEventListener("change", function () { setTimeout(sum, 60); }); set.addEventListener("click", function () { setTimeout(sum, 60); });
	addEventListener("load", function () {
		sum(); setTimeout(sum, 600);
		var bar = D.querySelector("#main-content .mes-pbtns"); if (!bar) return;
		extra = D.createElement("button"); extra.type = "button"; extra.className = "mes-pbtn mg-inbig"; extra.textContent = "⚙ Options"; extra.onclick = function () { open(true); }; bar.appendChild(extra);
	});
})();
