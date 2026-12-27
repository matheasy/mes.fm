/* MES Timer for the desktop: tells the shell (src/tray.js) what runs, does what is pressed in the menu bar / tray and in the small window, and shows its switches. */
(function () {
	"use strict";
	var H = window.MESTimerHook, $ = function (id) { return document.getElementById(id); }, B = window.MESDeskBridge, call = window.MESDesk && MESDesk.call; if (!call || !H) return;
	var PAGE = { cd: "countdown-timer", sw: "stopwatch", al: "alarm-clock", po: "pomodoro-timer", iv: "interval-timer", ev: "countdown-to-date" }, BAR = B.win ? "tray" : "menu bar", last = "", D = null, evAt = Date.now();
	document.querySelectorAll("[data-barname]").forEach(function (x) { x.textContent = BAR; });
	function clock(ms) { return TM.clock(Math.max(0, ms), true, false); }

	/* ---------- what runs ---------- */
	function items() {
		var now = Date.now(), S = H.state(), out = [];
		H.items().forEach(function (i) {
			var k = i.key.charAt(0), go = i.state === "run" ? "Pause" : "Resume", x = { key: i.key, label: i.label, time: i.time, state: i.state, pct: i.pct >= 0 ? Math.round(i.pct) : -1, phase: i.phase || "" };
			if (i.key === "po") { x.label = (S.po.label ? S.po.label + " · " : "") + i.kind; x.acts = [["go", go], ["skip", "Skip"], ["reset", "Reset"]]; }
			else if (i.key === "iv") { x.label = (S.iv.label ? S.iv.label + " · " : "") + i.kind; x.acts = [["go", go], ["reset", "Reset"]]; }
			else if (k === "t") x.acts = [["go", go], ["add1", "1 More Minute"], ["reset", "Reset"]];
			else if (k === "s") x.acts = i.state === "run" ? [["go", go], ["lap", "Lap"], ["reset", "Reset"]] : [["go", go], ["reset", "Reset"]];
			else if (k === "a") { var a = S.alarms.filter(function (y) { return "a:" + y.id === i.key; })[0], next = a && a.on && H.alarmNext(a); if (!next) return; x.label = (a.label || "Alarm") + " · " + new Date(next).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); x.time = clock(next - now); x.far = !a.cd && next - now > 12 * 3600000; x.acts = [["off", "Turn Off"]]; }
			else if (k === "e") { var e = S.ev.filter(function (y) { return "e:" + y.id === i.key; })[0]; if (!e || e.at < now || e.at - now > 864e5) return; }
			if (i.state !== "done") out.push(x);   // an ended timer waits in the big window only
		});
		return out;
	}
	function badge(t, ring) {   /* Windows: a tray icon with the minutes left (seconds in the last minute) */
		if (!B.win) return undefined; if (!t && !ring) return ""; var ms = ring ? 0 : TM.parseDuration(t.split(" ")[0]) || 0, s = Math.ceil(ms / 1000), n = ring ? "!" : s < 60 ? String(s) : s < 6000 ? String(Math.floor(s / 60)) : Math.floor(s / 3600) + "h", key = n + (s < 60);
		if (badge.k === key) return badge.v; var c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 64; g.fillStyle = s < 60 ? "#c0392b" : "#a86706"; g.beginPath(); g.roundRect(0, 0, 64, 64, 12); g.fill(); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 " + (n.length > 2 ? 34 : 48) + "px 'Segoe UI',sans-serif"; g.fillText(n, 32, 35); badge.k = key; return (badge.v = c.toDataURL());
	}
	function push() {
		var S = H.state(), ring = H.ringing(), t = H.title().replace(/ \| [A-Z][a-z]+$/, ""), run = S.timers.some(function (x) { return x.st === "run"; }) || S.po.st === "run" || S.iv.st === "run";
		var s = { items: items(), title: t, ring: ring, run: run, alarm: S.alarms.some(function (a) { return a.on; }), badge: badge(t, ring.length) }, k = JSON.stringify(s); if (k !== last) { last = k; call("live", s); }
		var now = Date.now(); S.ev.forEach(function (e) { if (e.at > evAt && e.at <= now && S.optNotify) call("ring", e.name || "Countdown", "The date you were counting down to is here.", ""); }); evAt = now;
	}
	window.MESTimerDesk = { ring: function (r, note) { if (!r) return; call("ring", r.msg, r.say || (r.type === "a" ? "Your alarm is ringing." : "Time is up."), r.type, !!note); setTimeout(push, 0); }, push: push };
	setInterval(push, 250);

	/* ---------- what is pressed outside this window ---------- */
	B.onAct(function (what, arg) {
		var S = H.state();
		if (what === "ring") H.ringAct(arg); else if (what === "new") H.start(arg * 60000);
		else if (what === "item") H.act(arg.key, arg.act === "off" ? "go" : arg.act);
		else if (what === "stopwatch") { var w = S.sws.filter(function (x) { return x.st !== "run"; })[0]; if (w) H.act("s:" + w.id, "go"); }
		else if (what === "pomodoro") { if (S.po.st !== "run") H.act("po", "go"); }
		else if (what === "away") H.away(!!arg); else if (what === "desk") fill(arg);
		push();
	});

	/* ---------- settings ---------- */
	var card = $("tm-settings"), scrim = document.createElement("div"); scrim.id = "dt-scrim"; scrim.hidden = true; $("tm").appendChild(scrim);
	function settings(on) { on = on === undefined ? !card.classList.contains("open") : on; card.classList.toggle("open", on); scrim.hidden = !on; if (on) { $("dt-lay").value = H.state().layout === "stack" ? "stack" : "auto"; $("dt-close").focus(); } }
	scrim.onclick = $("dt-close").onclick = function () { settings(false); };
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && card.classList.contains("open")) { settings(false); e.stopImmediatePropagation(); } }, true);
	$("dt-box").innerHTML = '<div class="tu-label">On this computer</div>' + (B.mac ? '<label for="dt-bar">Beside the clock in the menu bar</label><select id="dt-bar" class="tu-select" data-opt="bar"><option value="next">The next one to ring (or the one you pin)</option><option value="all">All running ones, up to three</option><option value="icon">Only the icon</option></select>' : "") + '<label for="dt-dock">' + (B.win ? "Time on the taskbar button" : "Time on the Dock icon") + '</label><select id="dt-dock" class="tu-select" data-opt="dock"><option value="away">When this window is minimized or closed</option><option value="always">Always</option><option value="off">Never</option></select><p class="tu-note">' + (B.win ? "The window title has the time too: you see it when the mouse is over the taskbar button." : "The window title has the time too: you see it when the mouse is over the minimized window in the Dock.") + ' To choose which timer, use the small ' + BAR + ' button on it.</p><label for="dt-lay">Timers in this window</label><select id="dt-lay" class="tu-select"><option value="auto">Side by side, as many as fit</option><option value="stack">One below the other</option></select>' +
		'<label class="tm-check"><input type="checkbox" data-opt="keep"> Keep running in the ' + BAR + ' when I close the window</label><label class="tm-check"><input type="checkbox" data-opt="ringWin"> Show the small window when something rings</label><label class="tm-check"><input type="checkbox" data-mini> Small window with the times, on top of everything</label>' +
		'<label class="tm-check"><input type="checkbox" data-opt="awakeRun"> Keep the computer awake while a timer runs</label><label class="tm-check"><input type="checkbox" data-opt="awakeAlarm"> Keep the computer awake while an alarm is set</label><label class="tm-check" data-login hidden><input type="checkbox"> Open MES Timer when I log in</label>' +
		'<p class="tu-note"><b>What rings when?</b> With the window closed, everything still rings: MES Timer goes on in the ' + BAR + ". After you quit it, nothing can ring. Running timers then go on by the clock, and what ended is listed when you open it again. A sleeping computer can't ring either: it catches up as soon as it wakes.</p>";
	function fill(d) {
		D = d || D; if (!D) return; document.querySelectorAll("[data-opt]").forEach(function (x) { if (x.type === "checkbox") x.checked = !!D.opts[x.dataset.opt]; else x.value = D.opts[x.dataset.opt]; });
		document.querySelector("[data-mini]").checked = D.mini; document.querySelectorAll("[data-minib]").forEach(function (b) { b.setAttribute("aria-pressed", String(D.mini)); }); var l = document.querySelector("[data-login]"); l.hidden = !D.canLogin; l.firstChild.checked = D.login;
	}
	function tray(ch) { return call("tray", ch).then(fill); }
	document.addEventListener("change", function (e) {
		var t = e.target; if (t.id === "dt-lay") { var lb = bar.querySelector('[data-l="' + t.value + '"]') || bar.querySelector("[data-l]"); if (lb) lb.click(); }
		else if (t.dataset.opt) { var c = {}; c[t.dataset.opt] = t.type === "checkbox" ? t.checked : t.value; tray({ opts: c }); }
		else if (t.dataset.mini !== undefined) tray({ mini: t.checked }); else if (t.closest("[data-login]")) tray({ login: t.checked });
	});

	/* ---------- the bar on top gets the program's own buttons (it is drawn again and again) ---------- */
	var bar = $("tm-addbar");
	function dress() {
		var one = H.visible(), web = "https://mes.fm/" + (one.length === 1 ? PAGE[one[0]] : "timer"), a = bar.querySelector(".dt-links a");
		if (a) { if (a.href !== web) a.href = web; } else {
			var w = bar.querySelector("[data-win]"); if (w) w.remove(); var c = bar.querySelector("[data-compact]"); if (c) c.remove(); var f = bar.querySelector(".tm-facesel"); if (f) f.remove(); var s = bar.querySelector(".tm-addbar__l"); if (s) s.remove();
			var dp = bar.querySelector("[data-dp]"), m = document.createElement("button"); m.type = "button"; m.className = "tu-btn tu-btn--ghost"; m.dataset.minib = "1"; m.textContent = "⧉ Small window"; m.title = "The running times in a small window on top of everything"; dp.parentNode.insertBefore(m, dp.nextSibling);
			var x = document.createElement("span"); x.className = "dt-links"; x.innerHTML = '<button type="button" class="tu-btn tu-btn--ghost" data-set="1">⚙ Settings</button><a href="' + web + '" title="Open this tool on mes.fm">On mes.fm ↗</a><a href="https://mes.fm/all" title="More MES apps">More apps ↗</a>'; bar.appendChild(x); fill();
		}
		document.querySelectorAll("[data-barname]").forEach(function (y) { if (y.textContent !== BAR) y.textContent = BAR; }); if (D) document.querySelectorAll("#tm-alarms ~ .tu-note [data-opt]").forEach(function (y) { y.checked = !!D.opts[y.dataset.opt]; });
	}
	new MutationObserver(dress).observe(bar, { childList: true }); dress();
	bar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.set) settings(); else if (b.dataset.minib) tray({ mini: !(D && D.mini) }); });

	var cmd = { settings: function () { settings(); }, mini: function () { tray({ mini: !(D && D.mini) }); }, display: function () { settings(false); H.display(); }, stop: function () { H.ringAct("stop"); }, bigger: function () { H.zoom(1.1); }, smaller: function () { H.zoom(1 / 1.1); }, normal: function () { H.zoom(0); }, "new-5": function () { H.start(300000); }, "new-10": function () { H.start(600000); }, "new-25": function () { H.start(1500000); },
		"go-cd": go("cd"), "go-sw": go("sw"), "go-al": go("al"), "go-po": go("po"), "go-iv": go("iv"), "go-ev": go("ev") };
	function go(v) { return function () { H.show(v); }; }
	MESDesk.app({ doc: function () { return null; }, empty: function () { return true; }, menuKeys: "nmd123456", cmd: cmd, start: function () { return tray().then(push); } });
})();
