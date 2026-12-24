/* MES Timer -- pure helpers (no DOM). Browser global `TM`; node: require('./tool_apps_src/timer/lib.js'); tests: node tool_apps_src/timer-tests.js */
(function (root) {
	"use strict";
	function pad(n, w) { n = String(Math.floor(n)); while (n.length < (w || 2)) n = "0" + n; return n; }
	// ms -> { h, m, s, t (tenths), ms }  (a countdown rounds UP so 0.2 s left still reads 00:00:01; a stopwatch rounds down)
	function parts(ms, up) {
		ms = Math.max(0, ms);
		var total = up ? Math.ceil(ms / 1000) : Math.floor(ms / 1000), h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
		return { h: h, m: m, s: s, t: Math.floor(ms % 1000 / 100), ms: Math.floor(ms % 1000) };
	}
	// 3725000 -> "1:02:05" ; 125000 -> "02:05" (hours shown only when needed unless alwaysH)
	function clock(ms, up, alwaysH) { var p = parts(ms, up); return (p.h || alwaysH ? p.h + ":" + pad(p.m) : pad(p.m)) + ":" + pad(p.s); }
	// stopwatch / lap time with centiseconds: "1:02:05.37" / "02:05.37"
	function precise(ms) { var p = parts(ms, false); return (p.h ? p.h + ":" + pad(p.m) : pad(p.m)) + ":" + pad(p.s) + "." + pad(Math.floor(p.ms / 10)); }
	// "25", "25m", "1h 30m", "90s", "1:30" (m:s), "1:30:00" (h:m:s), "1.5h" -> ms or null.  A bare number is minutes.
	function parseDuration(str) {
		var t = String(str == null ? "" : str).trim().toLowerCase().replace(/,/g, ".");
		if (!t) return null;
		var m = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(t);
		if (m) return m[3] != null ? ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 : ((+m[1]) * 60 + (+m[2])) * 1000;
		if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t) * 60000);
		var total = 0, any = false, rx = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g, left = t, mm;
		while ((mm = rx.exec(t))) { any = true; var v = parseFloat(mm[1]), u = mm[2].charAt(0); total += u === "h" ? v * 3600000 : u === "m" ? v * 60000 : v * 1000; left = left.replace(mm[0], ""); }
		return any && !/[a-z0-9]/.test(left.replace(/\s/g, "")) ? Math.round(total) : null;
	}
	function hmsToMs(h, m, s) { return (Math.max(0, +h || 0) * 3600 + Math.max(0, +m || 0) * 60 + Math.max(0, +s || 0)) * 1000; }
	// "in 3 h 20 min" style
	function human(ms) {
		var tot = Math.round(Math.max(0, ms) / 1000), h = Math.floor(tot / 3600), m = Math.floor(tot % 3600 / 60), s = tot % 60, o = [];
		if (h) o.push(h + " h"); if (m) o.push(m + " min"); if (!h && !m) o.push(s + " s"); else if (!h && s >= 30) o.push("");
		return o.join(" ").trim();
	}
	// stopwatch laps: totals [ms...] -> [{n, lap, total}] + fastest / slowest index (needs 3+ laps to mark)
	function laps(totals) {
		var out = totals.map(function (t, i) { return { n: i + 1, total: t, lap: t - (i ? totals[i - 1] : 0) }; }), fast = -1, slow = -1;
		if (out.length >= 3) out.forEach(function (l, i) { if (fast < 0 || l.lap < out[fast].lap) fast = i; if (slow < 0 || l.lap > out[slow].lap) slow = i; });
		return { rows: out, fast: fast, slow: slow };
	}
	// next time "HH:MM" occurs after `now` (a Date): -> timestamp ms
	function nextAlarm(hhmm, now) {
		var m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ""); if (!m) return null;
		var d = new Date(now.getTime()); d.setHours(+m[1], +m[2], 0, 0);
		if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
		return d.getTime();
	}
	// days / hours / minutes / seconds until (or since) a moment: ms may be negative (-> past: true)
	function dhms(ms) {
		var past = ms < 0, t = Math.floor(Math.abs(ms) / 1000), d = Math.floor(t / 86400), h = Math.floor(t % 86400 / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
		return { d: d, h: h, m: m, s: s, past: past };
	}
	// local "YYYY-MM-DD" + optional "HH:MM" -> timestamp (local time) or null
	function parseDateTime(date, time) {
		var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || ""); if (!m) return null;
		var t = /^(\d{1,2}):(\d{2})$/.exec(time || "") || [0, 0, 0], d = new Date(+m[1], +m[2] - 1, +m[3], +t[1], +t[2], 0, 0);
		return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d.getTime() : null;
	}
	// Pomodoro: which phase follows. round = the focus session just done / being done (1..rounds)
	function pomoNext(phase, round, rounds) {
		if (phase === "focus") return { phase: round >= rounds ? "long" : "short", round: round };
		if (phase === "short") return { phase: "focus", round: round + 1 };
		return { phase: "focus", round: 1 };
	}
	// Interval training: a list of segments { phase: "prep" | "work" | "rest", round, ms } (no rest after the last round) and helpers
	function itvPlan(c) {
		var out = [], prep = Math.max(0, +c.prep || 0) * 1000, work = Math.max(1, +c.work || 1) * 1000, rest = Math.max(0, +c.rest || 0) * 1000, rounds = Math.max(1, Math.min(99, Math.floor(+c.rounds || 1)));
		if (prep) out.push({ phase: "prep", round: 0, ms: prep });
		for (var r = 1; r <= rounds; r++) { out.push({ phase: "work", round: r, ms: work }); if (rest && r < rounds) out.push({ phase: "rest", round: r, ms: rest }); }
		return out;
	}
	function itvTotal(plan) { return plan.reduce(function (a, s) { return a + s.ms; }, 0); }
	// where `elapsed` ms into the plan we are: { idx, seg, into, left, done }
	function itvAt(plan, elapsed) {
		var acc = 0;
		for (var i = 0; i < plan.length; i++) { if (elapsed < acc + plan[i].ms) return { idx: i, seg: plan[i], into: elapsed - acc, left: acc + plan[i].ms - elapsed, done: false }; acc += plan[i].ms; }
		return { idx: plan.length, seg: null, into: 0, left: 0, done: true };
	}
	var TM = { dhms: dhms, parseDateTime: parseDateTime, pomoNext: pomoNext, itvPlan: itvPlan, itvTotal: itvTotal, itvAt: itvAt, pad: pad, parts: parts, clock: clock, precise: precise, parseDuration: parseDuration, hmsToMs: hmsToMs, human: human, laps: laps, nextAlarm: nextAlarm };
	if (typeof module !== "undefined" && module.exports) module.exports = TM; else root.TM = TM;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Timer 3.0 -- mes.fm/timer and its family pages (countdown-timer, stopwatch, alarm-clock, pomodoro-timer, interval-timer, countdown-to-date).
 * ONE script for all of them: <div id="tm" data-views="cd,sw,al" data-customize="1"> decides which panels the page shows. /timer shows countdown + stopwatch + alarm
 * together by default (and lets you add Pomodoro, Interval and Date countdown); the other pages show one panel, big.
 * All timing is from Date.now() timestamps (a background tab, reload or throttled interval never drifts). State: localStorage "mes-timer:v1". Helpers: lib.js (TM).
 * Links: ?t=25m&label=Focus&start=1 (countdown), ?date=2026-12-25&name=Christmas (date countdown), ?show=cd,sw,po (which panels).
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("tm");
	if (!root || !window.TM) return;
	var KEY = "mes-timer:v1", BASE_TITLE = document.title, memOnly = false;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
	var PRESETS = [["30s", 30000], ["1m", 60000], ["2m", 120000], ["5m", 300000], ["10m", 600000], ["15m", 900000], ["20m", 1200000], ["25m", 1500000], ["30m", 1800000], ["45m", 2700000], ["1h", 3600000]];
	var PANELS = { cd: ["Countdown Timer", "/countdown-timer"], sw: ["Stopwatch", "/stopwatch"], al: ["Alarm Clock", "/alarm-clock"], po: ["Pomodoro", "/pomodoro-timer"], iv: ["Interval Timer", "/interval-timer"], ev: ["Countdown to a Date", "/countdown-to-date"] };
	var ORDER = ["cd", "sw", "al", "po", "iv", "ev"];
	var PAGE_VIEWS = (root.dataset.views || "cd,sw,al").split(",").filter(function (v) { return PANELS[v]; });
	var CUSTOM = root.dataset.customize === "1", SOLO = PAGE_VIEWS.length === 1;

	/* ---------- state ---------- */
	function newTimer(total) { return { id: uid(), label: "", say: "", total: total || 300000, rem: total || 300000, end: 0, st: "idle" }; }
	function newSw() { return { id: uid(), label: "", st: "idle", startAt: 0, base: 0, laps: [] }; }
	function newAlarm() { return { id: uid(), time: "", label: "", say: "", daily: false, cd: false, on: false, at: 0, snooze: 0 }; }
	var S = {
		show: ["cd", "sw", "al"], display: null, muted: [], nosb: [], order: ["cd", "sw", "al", "po", "iv", "ev"], layout: "auto", zoom: 1, fit: false, win: false, nobar: false, fs: "win", collapsed: {}, sound: "friendly", vol: 80, repeat: 1, optTitle: true, compact: false, titleSrc: "auto", optAwake: true, optNotify: false, optTenths: false, optSpeak: true, optSpeakAll: false, optLeave: true, voice: "", face: "digital", dpFace: "digital", headTimes: true,
		timers: [newTimer(300000)], sws: [newSw()], alarms: [newAlarm()],
		po: { label: "", focus: 25, short: 5, long: 15, rounds: 4, auto: true, phase: "focus", round: 1, st: "idle", end: 0, rem: 25 * 60000, day: "", done: 0 },
		iv: { label: "", prep: 10, work: 20, rest: 10, rounds: 8, st: "idle", startAt: 0, base: 0 },
		ev: []
	};
	var missed = [];
	function num(v, d, lo, hi) { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }
	function load() {
		try {
			var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (!s) return;
			if (typeof s.sound === "string") S.sound = s.sound;
			if (typeof s.soundPrev === "string") S.soundPrev = s.soundPrev;
			S.vol = num(s.vol, 80, 0, 100); if (s.repeat === 0 || s.repeat === 1 || s.repeat === 3) S.repeat = s.repeat;
			if (typeof s.voice === "string") S.voice = s.voice.slice(0, 300);
			if (/^(digital|analog|both)$/.test(s.face)) S.face = s.face; if (/^(digital|analog|both)$/.test(s.dpFace)) S.dpFace = s.dpFace;
			["optTitle", "optAwake", "optNotify", "optTenths", "compact", "optSpeak", "optSpeakAll", "optLeave", "headTimes"].forEach(function (k) { if (typeof s[k] === "boolean") S[k] = s[k]; });
			if (Array.isArray(s.show)) S.show = s.show.filter(function (v) { return PANELS[v]; });
			if (Array.isArray(s.order)) { var o = s.order.filter(function (v) { return PANELS[v]; }); ORDER.forEach(function (v) { if (o.indexOf(v) < 0) o.push(v); }); S.order = o; }
			S.layout = s.layout === "stack" ? "stack" : "auto";
			S.zoom = num(s.zoom, 1, 0.4, 2.5); S.fit = !!s.fit; S.win = !!s.win; S.nobar = !!s.nobar; if (s.fs === "screen") S.fs = "screen";
			if (s.collapsed && typeof s.collapsed === "object") S.collapsed = s.collapsed;
			if (Array.isArray(s.muted)) S.muted = s.muted.filter(function (k) { return typeof k === "string"; }).slice(0, 60);
			if (Array.isArray(s.nosb)) S.nosb = s.nosb.filter(function (k) { return typeof k === "string"; }).slice(0, 60);
			if (Array.isArray(s.display)) S.display = s.display.filter(function (k) { return typeof k === "string"; }).slice(0, 60);
			if (Array.isArray(s.timers) && s.timers.length) S.timers = s.timers.slice(0, 8).map(function (t) { return { id: String(t.id || uid()), label: String(t.label || "").slice(0, 60), say: String(t.say || "").slice(0, 240), total: +t.total > 0 ? +t.total : 300000, rem: +t.rem >= 0 ? +t.rem : (+t.total || 300000), end: +t.end || 0, st: /^(idle|run|pause|done)$/.test(t.st) ? t.st : "idle" }; });
			var swl = Array.isArray(s.sws) ? s.sws : (s.sw && typeof s.sw === "object" ? [s.sw] : []);
			if (swl.length) S.sws = swl.slice(0, 6).map(function (w) { return { id: String(w.id || uid()), label: String(w.label || "").slice(0, 60), st: /^(idle|run|pause)$/.test(w.st) ? w.st : "idle", startAt: +w.startAt || 0, base: +w.base || 0, laps: Array.isArray(w.laps) ? w.laps.map(Number).filter(isFinite).slice(0, 500) : [] }; });
			var al = Array.isArray(s.alarms) ? s.alarms : (s.al && typeof s.al === "object" ? [s.al] : []);
			if (al.length) S.alarms = al.slice(0, 6).map(function (a) { return { id: String(a.id || uid()), time: String(a.time || ""), label: String(a.label || "").slice(0, 60), say: String(a.say || "").slice(0, 240), daily: !!a.daily, cd: !!a.cd, on: !!a.on, at: +a.at || 0, snooze: +a.snooze || 0 }; });
			if (s.po && typeof s.po === "object") { var p = s.po; S.po = { label: String(p.label || "").slice(0, 60), focus: num(p.focus, 25, 1, 180), short: num(p.short, 5, 1, 60), long: num(p.long, 15, 1, 90), rounds: Math.round(num(p.rounds, 4, 1, 12)), auto: p.auto !== false, phase: /^(focus|short|long)$/.test(p.phase) ? p.phase : "focus", round: Math.round(num(p.round, 1, 1, 12)), st: /^(idle|run|pause)$/.test(p.st) ? p.st : "idle", end: +p.end || 0, rem: +p.rem > 0 ? +p.rem : 25 * 60000, day: String(p.day || ""), done: Math.round(num(p.done, 0, 0, 999)) }; }
			if (s.iv && typeof s.iv === "object") { var v = s.iv; S.iv = { label: String(v.label || "").slice(0, 60), prep: num(v.prep, 10, 0, 120), work: num(v.work, 20, 1, 3600), rest: num(v.rest, 10, 0, 3600), rounds: Math.round(num(v.rounds, 8, 1, 99)), st: /^(idle|run|pause)$/.test(v.st) ? v.st : "idle", startAt: +v.startAt || 0, base: +v.base || 0 }; }
			if (Array.isArray(s.ev)) S.ev = s.ev.slice(0, 12).map(function (e) { return { id: String(e.id || uid()), name: String(e.name || "").slice(0, 60), at: +e.at || 0 }; }).filter(function (e) { return e.at; });
		} catch (e) { memOnly = true; }
		var now = Date.now();
		S.timers.forEach(function (t) { if (t.st === "run" && t.end <= now) { t.st = "done"; t.rem = 0; missed.push((t.label || "Timer") + " finished at " + new Date(t.end).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })); } });
		S.alarms.forEach(function (a) {
			if (a.on && a.at && a.at <= now && !(a.snooze > now)) { missed.push("The alarm" + (a.label ? " “" + a.label + "”" : "") + " for " + a.time + " went off"); if (a.daily) a.at = TM.nextAlarm(a.time, new Date()); else { a.on = false; a.at = 0; } }
		});
		if (S.po.st === "run" && S.po.end <= now) { S.po.st = "pause"; S.po.rem = 0; missed.push("A Pomodoro phase ended"); }
		if (S.po.day !== today()) { S.po.day = today(); S.po.done = 0; }
	}
	function today() { var d = new Date(); return d.getFullYear() + "-" + TM.pad(d.getMonth() + 1) + "-" + TM.pad(d.getDate()); }
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(S, function (k, v) { return k === "titleSrc" ? undefined : v; })); memOnly = false; } catch (e) { memOnly = true; }
		var n = $("tm-store-note"); if (n) n.textContent = memOnly ? "Your browser is blocking storage, so timers will not survive a reload." : "Your timers and settings are saved in this browser.";
	}
	function toast(msg) {
		var t = $("tm-toast"); if (!t) { t = document.createElement("div"); t.id = "tm-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200);
	}
	function copyText(text, msg) {
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch (e) { toast("Copy failed"); } document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); }, fb); else fb();
	}

	/* ---------- sound ---------- */
	var snd = { ctx: null, audio: {}, loopT: null, left: 0, active: false };
	function unlock() {
		try { if (!snd.ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) snd.ctx = new AC(); } if (snd.ctx && snd.ctx.state === "suspended") snd.ctx.resume(); } catch (e) {}
		if (!snd.audio.friendly) { snd.audio.friendly = new Audio("/timer/audio/grandfather_alarm_clock.mp3"); snd.audio.annoying = new Audio("/timer/audio/annoying_alarm_clock.mp3"); snd.audio.friendly.preload = snd.audio.annoying.preload = "auto"; }
	}
	function vol() { return Math.max(0, Math.min(1, S.vol / 100)); }
	var live = [];
	function tone(freq, start, dur, type, peak) {
		var c = snd.ctx; if (!c || S.sound === "off") return;
		var o = c.createOscillator(), g = c.createGain(); o.type = type || "sine"; o.frequency.value = freq;
		g.gain.setValueAtTime(0.0001, c.currentTime + start); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (peak || 0.5) * vol()), c.currentTime + start + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
		o.connect(g); g.connect(c.destination); o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05); live.push(o); o.onended = function () { var k = live.indexOf(o); if (k >= 0) live.splice(k, 1); };
	}
	/* a tone that glides from f0 to f1 (bird chirps) */
	function sweep(f0, f1, start, dur, peak) {
		var c = snd.ctx; if (!c || S.sound === "off") return;
		var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + start; o.type = "sine";
		o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
		g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (peak || 0.3) * vol()), t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05); live.push(o); o.onended = function () { var k = live.indexOf(o); if (k >= 0) live.splice(k, 1); };
	}
	/* struck metal: a few inharmonic partials that ring out (bell, gong) */
	function strike(base, ratios, start, dur, peak) { ratios.forEach(function (r, i) { tone(base * r, start, dur / (1 + i * 0.35), "sine", peak / (1 + i * 0.6)); }); }
	function cue(freq, dur) { unlock(); tone(freq, 0, dur || 0.18, "sine", 0.5); }   // short cue beeps (interval timer, pomodoro phase change)
	function playOnce(kind) {
		unlock();
		if (kind === "off") return 0;
		if (kind === "beep") { for (var i = 0; i < 3; i++) tone(880, i * 0.28, 0.16, "square", 0.25); return 1300; }
		if (kind === "chime") { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, i * 0.32, 1.2, "sine", 0.45); }); return 2600; }
		if (kind === "bell") { strike(880, [1, 2.76, 5.4, 8.93], 0, 2.6, 0.4); strike(880, [1, 2.76, 5.4], 1.1, 2.4, 0.3); return 3700; }
		if (kind === "birds") { [[2600, 4200, 0, 0.09], [2800, 4400, 0.13, 0.09], [4300, 2500, 0.32, 0.14], [3000, 4600, 0.75, 0.08], [3100, 4700, 0.86, 0.08], [3200, 4800, 0.97, 0.08], [4500, 2900, 1.12, 0.18], [2400, 3600, 1.6, 0.1], [3800, 2300, 1.74, 0.16]].forEach(function (b) { sweep(b[0], b[1], b[2], b[3], 0.25); }); return 2200; }
		if (kind === "digital") { for (var j = 0; j < 4; j++) { tone(4000, j * 0.5, 0.07, "square", 0.12); tone(4000, j * 0.5 + 0.12, 0.07, "square", 0.12); } return 2100; }
		if (kind === "gong") { strike(110, [1, 1.47, 2.09, 2.56, 3.18, 4.3], 0, 6, 0.55); return 6000; }
		var a = snd.audio[kind]; if (!a) return 0;
		try { a.volume = vol(); a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
		return (isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : 6000) + 400;
	}
	/* the ring: sound, then (when the timer / alarm has a message) the message read aloud, repeated as the Repeat setting says.
	   A long sound file is cut after 4 s so the words come quickly; with Silent the message is just spoken ("until I stop it" = 5 times at most). */
	var SAY = window.MESSay && window.MESSay.ok ? window.MESSay : null;
	function startRing(count, say) {
		stopSound(); say = SAY && S.optSpeak ? String(say || "").trim() : "";
		if (S.sound === "off" && !say) return;
		snd.active = true; var n = 0, max = count === 0 ? (S.sound === "off" ? 5 : Infinity) : count;
		(function next() {
			if (!snd.active) return; var ms = S.sound === "off" ? 0 : playOnce(S.sound); n++;
			var wait = say ? Math.min(ms, 4000) : Math.max(800, ms);
			snd.loopT = setTimeout(function () {
				if (!snd.active) return;
				function after() { if (!snd.active) return; if (n >= max) { snd.active = false; return; } snd.loopT = setTimeout(next, say ? 700 : 0); }
				if (!say) { after(); return; }
				["friendly", "annoying"].forEach(function (k) { if (snd.audio[k]) { try { snd.audio[k].pause(); } catch (e) {} } });
				SAY.speak(say, { voice: S.voice, vol: Math.max(0.15, vol()) }).then(function (r) { if (r === "blocked") { var a = $("tm-arm"); if (a) { a.hidden = false; a.classList.add("tm-arm--now"); } } after(); });
			}, wait);
		})();
	}
	function stopSound() { if (SAY) SAY.stop(); snd.active = false; live.slice().forEach(function (o) { try { o.stop(); } catch (e) {} }); live.length = 0; clearTimeout(snd.loopT); ["friendly", "annoying"].forEach(function (k) { if (snd.audio[k]) { try { snd.audio[k].pause(); snd.audio[k].currentTime = 0; } catch (e) {} } }); }

	/* ---------- ringing banner ---------- */
	var ringing = [], blinkT = null;     // items: {type: "t"|"a"|"p"|"i", id}
	function findTimer(id) { for (var i = 0; i < S.timers.length; i++) if (S.timers[i].id === id) return S.timers[i]; return null; }
	function findAlarm(id) { for (var i = 0; i < S.alarms.length; i++) if (S.alarms[i].id === id) return S.alarms[i]; return null; }
	function notify(title) { if (!S.optNotify || !("Notification" in window) || Notification.permission !== "granted") return; try { new Notification(title, { body: "mes.fm/timer", tag: "mes-timer" }); } catch (e) {} }
	/* per-item mute (Display tiles): a muted timer / alarm / Pomodoro / interval still shows its banner, it just makes no sound */
	function itemKey(it) { return it.type === "p" ? "po" : it.type === "i" ? "iv" : it.type + ":" + it.id; }
	function isMuted(k) { return S.muted.indexOf(k) >= 0; }
	var MUTE_ON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
	var MUTE_OFF = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
	function muteBtn(keys) { return '<button type="button" class="tm-icon tm-mute" data-mute="' + esc(keys) + '" aria-pressed="false" title="Mute the sound of this one" aria-label="Mute sound">' + MUTE_ON + "</button>"; }
	function paintMute() {
		var gb = document.querySelector(".tm-dp__snd"); if (gb) { var off = S.sound === "off"; gb.setAttribute("aria-pressed", String(off)); gb.innerHTML = (off ? MUTE_OFF : MUTE_ON) + (off ? " Sound off" : " Sound on"); gb.title = off ? "All sounds are off: click to turn them back on" : "Turn every sound off"; }
		[].forEach.call(document.querySelectorAll("[data-mute]"), function (b) {
			var ks = b.dataset.mute.split(",").filter(Boolean), on = ks.length && ks.every(isMuted);
			b.setAttribute("aria-pressed", String(!!on)); var t = on ? "Muted: click to turn the sound back on" : "Mute the sound of this one"; if (b.title !== t) { b.title = t; b.innerHTML = on ? MUTE_OFF : MUTE_ON; }
		});
	}
	function toggleMute(keys) {
		var ks = keys.split(",").filter(Boolean), all = ks.every(isMuted);
		S.muted = S.muted.filter(function (k) { return ks.indexOf(k) < 0; }); if (!all) S.muted = S.muted.concat(ks);
		if (ringing.length && ringing.every(function (r) { return isMuted(itemKey(r)); })) stopSound();
		save(); paintMute(); toast(all ? "Sound on" : "Muted: still shows, no sound");
	}
	function toggleAllSound() {
		if (S.sound === "off") { S.sound = S.soundPrev && S.soundPrev !== "off" ? S.soundPrev : "friendly"; toast("Sound on"); }
		else { S.soundPrev = S.sound; S.sound = "off"; stopSound(); toast("All sounds off: timers still show when they finish"); }
		var sel = $("tm-sound"); if (sel) sel.value = S.sound; save(); paintMute();
	}
	function ring(item, msg, say) {
		ringing.push(item); item.msg = msg; item.say = say || ""; notify("⏰ " + (say || msg)); if (!isMuted(itemKey(item))) startRing(S.repeat, say || (S.optSpeakAll ? msg.replace(/ · .*$/, "") : "")); drawRing();
		if (!blinkT) blinkT = setInterval(function () { document.title = document.title.charAt(0) === "⏰" ? BASE_TITLE : "⏰ " + (ringing[0] ? ringing[0].msg : "Time's up!"); }, 800);
	}
	function drawRing() {
		var box = $("tm-ring"); box.hidden = !ringing.length; box.style.animation = "";
		var dr = $("tm-dp-ring"); if (dr) dr.hidden = !ringing.length;
		if (!ringing.length) { clearInterval(blinkT); blinkT = null; lastTitle = ""; updateTitle(); return; }
		$("tm-ring-msg").innerHTML = "⏰ " + esc(ringing.map(function (r) { return r.msg; }).join(" · ")) + ringing.filter(function (r) { return r.say; }).map(function (r) { return '<div class="tm-ring__say">🗣 ' + esc(r.say) + "</div>"; }).join("");
		var hasAlarm = ringing.some(function (r) { return r.type === "a"; }), hasTimer = ringing.some(function (r) { return r.type === "t"; });
		if (dr) { dr.firstChild.innerHTML = "⏰ " + esc(ringing.map(function (r) { return r.msg; }).join(" · ")); dr.lastChild.innerHTML = '<button type="button" data-r="stop">Stop</button>' + (hasAlarm ? '<button type="button" data-r="snooze5">Snooze 5 min</button><button type="button" data-r="snooze10">Snooze 10 min</button>' : "") + (hasTimer ? '<button type="button" data-r="add1">+1 min</button><button type="button" data-r="add5">+5 min</button>' : ""); }
		$("tm-ring-btns").innerHTML = '<button type="button" data-r="stop">Stop</button>' + (hasAlarm ? '<button type="button" class="alt" data-r="snooze5">Snooze 5 min</button><button type="button" class="alt" data-r="snooze10">Snooze 10 min</button>' : "") + (hasTimer ? '<button type="button" class="alt" data-r="add1">+1 min</button><button type="button" class="alt" data-r="add5">+5 min</button>' : "") + (SAY && ringing.some(function (r) { return r.say; }) ? '<button type="button" class="alt" data-r="again">🔊 Say it again</button>' : "");
	}
	function ringAct(a) {
		if (a === "again") { var w = ringing.filter(function (r) { return r.say; }).map(function (r) { return r.say; }).join(". "); if (SAY) { SAY.stop(); SAY.speak(w, { voice: S.voice, vol: Math.max(0.15, vol()) }); } return; }
		var now = Date.now(); stopSound();
		ringing.forEach(function (r) {
			if (r.type === "t") { var t = findTimer(r.id); if (t && (a === "add1" || a === "add5")) { var ms = a === "add1" ? 60000 : 300000; t.st = "run"; t.total = ms; t.end = now + ms; } }
			else if (r.type === "a") { var al = findAlarm(r.id); if (al && (a === "snooze5" || a === "snooze10")) { al.snooze = now + (a === "snooze5" ? 300000 : 600000); al.on = true; if (!al.at || al.at < now) al.at = al.snooze; } }
		});
		ringing = []; drawRing(); renderTimers(); renderAlarms(); save();
	}
	$("tm-ring-btns").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) ringAct(b.dataset.r); });

	/* ================= panels ================= */
	var BODY = {
		cd: '<div id="tm-timers"></div><div class="tm-btns tm-addrow"><button type="button" class="tu-btn tu-btn--ghost" id="tm-add">+ Add another timer</button></div><p class="tu-note">Type a time such as <code>25</code>, <code>1h 30m</code> or <code>2:30</code>, or press a preset. <kbd>Space</kbd> starts or pauses the first timer.</p>',
		sw: '<div id="tm-sws"></div><div class="tm-btns tm-addrow"><button type="button" class="tu-btn tu-btn--ghost" id="tm-sw-add">+ Add another stopwatch</button></div><p class="tu-note"><kbd>Space</kbd> starts or pauses the first stopwatch &middot; <kbd>L</kbd> records a lap &middot; they keep counting if you reload the page.</p>',
		al: '<div class="tm-face tm-face--al" id="tm-al-now" aria-live="off">--:--:--</div><div id="tm-al-cds" class="tm-al-cds"></div><div id="tm-alarms"></div><div class="tm-btns tm-btns--center tm-addrow"><button type="button" class="tu-btn tu-btn--ghost" id="tm-al-add">+ Add another alarm</button></div><p class="tu-note"><b>Keep this page open.</b> The alarm rings from your browser, so the tab has to stay open (a background tab is fine) and your computer awake. On a phone, a countdown timer with the screen kept awake is more reliable.</p>',
		po: '<div class="tm-solo-label"><span data-pinslot="po"></span><input class="tm-label" id="tm-po-label" type="text" maxlength="60" autocomplete="off" placeholder="What are you working on? (label)" aria-label="Pomodoro label"></div><div class="tm-po-tabs" id="tm-po-tabs" role="group" aria-label="Pomodoro phase"><button type="button" data-p="focus">Focus</button><button type="button" data-p="short">Short break</button><button type="button" data-p="long">Long break</button></div><div class="tm-face" id="tm-po-face">25:00</div><div class="tm-bar"><i id="tm-po-bar"></i></div><p class="tm-status" id="tm-po-info"></p><div class="tm-btns tm-btns--center"><button type="button" class="tu-btn tu-btn--primary tm-big" id="tm-po-go">Start</button><button type="button" class="tu-btn tm-big" id="tm-po-skip">Skip</button><button type="button" class="tu-btn tu-btn--ghost tm-big" id="tm-po-reset">Reset</button><button type="button" class="tu-btn tu-btn--ghost tm-big tm-hide-fs" data-fs-for="po">⤢ Full screen</button></div><div class="tm-po-set tm-hide-fs"><label>Focus <input class="tu-input" data-po="focus" type="text" inputmode="numeric"> min</label><label>Short break <input class="tu-input" data-po="short" type="text" inputmode="numeric"> min</label><label>Long break <input class="tu-input" data-po="long" type="text" inputmode="numeric"> min</label><label>Rounds <input class="tu-input" data-po="rounds" type="text" inputmode="numeric"></label><label class="tm-check"><input type="checkbox" data-po="auto"> Start the next phase automatically</label></div><p class="tu-note tm-hide-fs">The Pomodoro technique: work in focused 25-minute blocks, take a short break after each, and a longer one after four.</p>',
		iv: '<div class="tm-solo-label"><span data-pinslot="iv"></span><input class="tm-label" id="tm-iv-label" type="text" maxlength="60" autocomplete="off" placeholder="Workout name (label)" aria-label="Interval label"></div><div class="tm-presets" id="tm-iv-presets"></div><div class="tm-iv-face" id="tm-iv-box" data-phase="idle"><div class="tm-iv-phase" id="tm-iv-phase">Ready</div><div class="tm-face" id="tm-iv-face">00:00</div><div class="tm-iv-info" id="tm-iv-info"></div></div><div class="tm-bar"><i id="tm-iv-bar"></i></div><div class="tm-btns tm-btns--center"><button type="button" class="tu-btn tu-btn--primary tm-big" id="tm-iv-go">Start</button><button type="button" class="tu-btn tu-btn--ghost tm-big" id="tm-iv-reset">Reset</button><button type="button" class="tu-btn tu-btn--ghost tm-big tm-hide-fs" data-fs-for="iv">⤢ Full screen</button></div><div class="tm-po-set tm-hide-fs"><label>Get ready <input class="tu-input" data-iv="prep" type="text" inputmode="numeric"> s</label><label>Work <input class="tu-input" data-iv="work" type="text" inputmode="numeric"> s</label><label>Rest <input class="tu-input" data-iv="rest" type="text" inputmode="numeric"> s</label><label>Rounds <input class="tu-input" data-iv="rounds" type="text" inputmode="numeric"></label></div><p class="tu-note tm-hide-fs" id="tm-iv-total"></p>',
		ev: '<div class="tm-ev-form"><div class="tu-field" style="flex:2 1 12em;"><label for="tm-ev-name">What are you counting down to?</label><input id="tm-ev-name" class="tu-input" type="text" maxlength="60" autocomplete="off" placeholder="e.g. Christmas, exam, holiday"></div><div class="tu-field" style="flex:1 1 10em;"><label for="tm-ev-date">Date</label><input id="tm-ev-date" class="tu-input" type="date"></div><div class="tu-field" style="flex:0 1 8em;"><label for="tm-ev-time">Time (optional)</label><input id="tm-ev-time" class="tu-input" type="time"></div><div class="tu-field" style="flex:0 0 auto;"><button type="button" class="tu-btn tu-btn--primary" id="tm-ev-add">+ Add</button></div></div><div class="tm-chips-ev tu-chips" id="tm-ev-quick" style="margin:0.4em 0 0.8em;"></div><div id="tm-events"></div>'
	};
	var visible = [];
	function chosen() { return CUSTOM ? S.order.filter(function (v) { return S.show.indexOf(v) >= 0; }) : PAGE_VIEWS; }
	function buildPanels() {
		visible = chosen(); if (!visible.length) visible = ["cd"];
		$("tm-secs").className = "tm-secs" + (SOLO ? " tm-solo" : "") + " tm-n" + visible.length + (!SOLO && S.layout !== "stack" ? " tm-row" : "");
		$("tm-secs").innerHTML = visible.map(function (v) {
			var col = !SOLO && S.collapsed[v];
			return '<section class="tu-card tm-sec' + (col ? " is-collapsed" : "") + '" data-v="' + v + '" id="tm-s-' + v + '">' + (SOLO ? "" : '<div class="tm-sec__h">' + (CUSTOM && visible.length > 1 ? '<button type="button" class="tm-grip" title="Drag to move this timer" aria-label="Move ' + PANELS[v][0] + ': drag, or use the arrow keys" data-grip="sec">⠿</button>' : "") + '<button type="button" class="tm-sec__t" aria-expanded="' + !col + '">' + PANELS[v][0] + '<span class="tm-sec__time" data-ht hidden></span></button><a class="tm-sec__l" href="' + PANELS[v][1] + '" title="Open ' + PANELS[v][0] + ' on its own page">Full page ↗</a></div>') + '<div class="tm-sec__b tm-fsable" id="tm-b-' + v + '" data-v="' + v + '">' + BODY[v] + "</div></section>";
		}).join("");
		drawAddBar(); applyZoom();
		bindPanels(); renderAll(); scheduleFit();
	}
	function toolsHtml() {
		return '<button type="button" class="tu-btn tu-btn--ghost tm-dpbtn" data-dp="1" title="Show just the times, big (D)">📺 Display</button>' +
			(winOn ? '<button type="button" class="tu-btn tu-btn--ghost" data-nobar="1" title="Hide this menu bar to save space (M). A small Menu button stays in the corner.">▲ Hide menu</button>' : "") + '<button type="button" class="tu-btn tu-btn--ghost" data-win="1" aria-pressed="' + winOn + '" title="Hide the rest of the page and fill the browser window with just the timers (W)">' + (winOn ? "✕ Exit window view" : "⤢ Window view") + '</button>' +
			faceSeg(S.face, "data-facem") + '<span class="tm-size" role="group" aria-label="Size of the timers"><button type="button" data-z="-" title="Smaller (-)" aria-label="Smaller">−</button><button type="button" class="tm-zl" data-z="0" title="Back to 100% (0)">' + Math.round(S.zoom * 100) + '%</button><button type="button" data-z="+" title="Bigger (+)" aria-label="Bigger">+</button><button type="button" data-z="fit" aria-pressed="' + S.fit + '" title="Fit every timer into the window and keep it fitted as the window changes">⤡ Fit</button></span>';
	}
	function drawAddBar() {
		var bar = $("tm-addbar"); bar.hidden = false;
		if (!CUSTOM || SOLO) { bar.innerHTML = '<span class="tm-addbar__sp"></span>' + toolsHtml(); return; }
		bar.innerHTML = '<span class="tm-addbar__l">Show:</span>' + ORDER.map(function (v) { var on = visible.indexOf(v) >= 0; return '<button type="button" class="tu-chip" data-v="' + v + '" aria-pressed="' + on + '">' + (on ? "✓ " : "+ ") + PANELS[v][0] + "</button>"; }).join("") + '<span class="tm-addbar__sp"></span>' + toolsHtml() + '<span class="tm-addbar__l">Layout:</span><span class="tu-seg tm-lay" role="group" aria-label="Layout"><button type="button" data-l="auto" aria-pressed="' + (S.layout !== "stack") + '" title="As many side by side as fit the window">▥ Auto</button><button type="button" data-l="stack" aria-pressed="' + (S.layout === "stack") + '" title="One under the other">☰ Stacked</button></span><button type="button" class="tu-btn tu-btn--ghost" data-compact="1" aria-pressed="' + S.compact + '" title="Hide the hint text and the add-another buttons for a tidier page">▤ Compact</button>';
	}
	/* ---- size, fit and window view ---- */
	var winOn = false, fitLastH = 0, fitT = 0, zSaveT = 0;
	function applyZoom() { var sc = $("tm-secs"); if (sc) sc.style.fontSize = S.zoom === 1 ? "" : S.zoom + "em"; [].forEach.call(document.querySelectorAll(".tm-zl"), function (l) { l.textContent = Math.round(S.zoom * 100) + "%"; }); [].forEach.call(document.querySelectorAll('[data-z="fit"]'), function (b) { b.setAttribute("aria-pressed", String(S.fit)); }); }
	function setZoom(z, keepFit) { S.zoom = Math.round(Math.max(0.4, Math.min(2.5, z)) * 100) / 100; if (!keepFit) S.fit = false; applyZoom(); clearTimeout(zSaveT); zSaveT = setTimeout(save, 300); }
	function fitNow() {
		var box = $("tm"), sc = $("tm-secs"); if (!winOn || !box || !sc) return;
		function ok(z) { sc.style.fontSize = z + "em"; return box.scrollHeight <= box.clientHeight + 1; }
		var lo = 0.4, hi = 2.5, best = 0.4;
		if (ok(hi)) best = hi; else { for (var i = 0; i < 14; i++) { var mid = (lo + hi) / 2; if (ok(mid)) { lo = mid; best = mid; } else hi = mid; } }
		setZoom(best, true); fitLastH = sc.offsetHeight;
	}
	function scheduleFit() { if (!S.fit || !winOn) return; clearTimeout(fitT); fitT = setTimeout(fitNow, 200); }
	window.addEventListener("resize", scheduleFit);
	if (window.MutationObserver) new MutationObserver(function () { if (S.fit && winOn && Math.abs($("tm-secs").offsetHeight - fitLastH) > 2) scheduleFit(); }).observe($("tm-secs"), { childList: true, subtree: true });
	function applyCompact() { document.body.classList.toggle("tm-compact", !!S.compact); var c = $("tm-opt-compact"); if (c) c.checked = !!S.compact; [].forEach.call(document.querySelectorAll("[data-compact]"), function (b) { b.setAttribute("aria-pressed", String(!!S.compact)); }); }
	function setCompact(on) { S.compact = !!on; applyCompact(); save(); scheduleFit(); }
	function applyBar() { document.body.classList.toggle("tm-nobar", winOn && S.nobar); }
	function setBar(hide) { S.nobar = hide; applyBar(); save(); scheduleFit(); }
	(function () { var b = document.createElement("button"); b.type = "button"; b.id = "tm-barbtn"; b.textContent = "☰ Menu"; b.title = "Show the menu bar (M)"; b.onclick = function () { setBar(false); }; $("tm").appendChild(b); })();
	function setWin(on) {
		winOn = on; S.win = on; document.body.classList.toggle("tm-win", on); applyBar(); drawAddBar(); save();
		if (on) { $("tm").scrollTop = 0; if (S.fit) fitNow(); }
	}
	(function sizeGestures() {
		var box = $("tm"), grip = document.createElement("div"); grip.id = "tm-grip"; grip.title = "Drag to resize the TIMERS (not the browser window): up-left smaller, down-right bigger. Pinching or Ctrl+scroll also works."; grip.setAttribute("aria-hidden", "true");
		grip.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg><span class="tm-grip__t"><span class="tm-zl">' + Math.round(S.zoom * 100) + '%</span></span>'; box.appendChild(grip);
		grip.addEventListener("pointerdown", function (e) {
			e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch (x) {}
			var x0 = e.clientX, y0 = e.clientY, z0 = S.zoom;
			function mv(ev) { setZoom(z0 * Math.exp(((ev.clientX - x0) + (ev.clientY - y0)) / 500)); }
			function up() { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); }
			grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
		});
		var pts = {}, pd = 0, pz = 1;
		function dist() { var k = Object.keys(pts); if (k.length < 2) return 0; var a = pts[k[0]], b = pts[k[1]]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
		box.addEventListener("pointerdown", function (e) { if (!winOn || e.pointerType !== "touch") return; pts[e.pointerId] = [e.clientX, e.clientY]; if (Object.keys(pts).length === 2) { pd = dist(); pz = S.zoom; } });
		box.addEventListener("pointermove", function (e) { if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY]; if (pd && Object.keys(pts).length === 2) setZoom(pz * dist() / pd); });
		function end(e) { delete pts[e.pointerId]; pd = 0; }
		box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
		box.addEventListener("wheel", function (e) { if (!winOn || !e.ctrlKey) return; e.preventDefault(); setZoom(S.zoom * Math.exp(-e.deltaY / 200)); }, { passive: false });
	})();
	$("tm-addbar").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.dp) { openDisplay(); return; }
		if (b.dataset.facem) { setFace(b.dataset.facem); return; }
			if (b.dataset.compact) { setCompact(!S.compact); return; }
		if (b.dataset.win) { setWin(!winOn); return; }
		if (b.dataset.nobar) { setBar(true); return; }
		if (b.dataset.z) { var z = b.dataset.z; if (z === "fit") { S.fit = !S.fit; if (S.fit) { if (!winOn) setWin(true); else fitNow(); } applyZoom(); save(); } else if (z === "0") setZoom(1); else setZoom(S.zoom * (z === "+" ? 1.1 : 1 / 1.1)); return; }
		if (!CUSTOM) return;
		if (b.dataset.l) { S.layout = b.dataset.l; save(); buildPanels(); return; }
		var v = b.dataset.v, i = S.show.indexOf(v);
		if (i >= 0) { if (S.show.length === 1) { toast("Keep at least one timer on the page"); return; } S.show.splice(i, 1); } else S.show.push(v);
		save(); buildPanels();
	});
	$("tm-secs").addEventListener("click", function (e) {
		var t = e.target.closest(".tm-sec__t"); if (!t) return; var sec = t.closest(".tm-sec"), v = sec.dataset.v, c = !sec.classList.contains("is-collapsed");
		sec.classList.toggle("is-collapsed", c); t.setAttribute("aria-expanded", String(!c)); S.collapsed[v] = c; save();
	});

	/* ---- countdown timers ---- */
	function remaining(t) { var now = Date.now(); return t.st === "run" ? Math.max(0, t.end - now) : t.st === "done" ? 0 : t.rem; }
	function faceText(t) {
		var ms = remaining(t);
		if (S.optTenths && t.st === "run" && ms < 60000) { var q = TM.parts(ms, false), s = TM.pad(q.m) + ":" + TM.pad(q.s) + "<small>." + q.t + "</small>"; return q.h ? q.h + ":" + s : s; }
		return TM.clock(ms, true, false);
	}
	function barPct(t) { return t.total > 0 ? Math.max(0, Math.min(100, (1 - remaining(t) / t.total) * 100)).toFixed(2) : 0; }
	function btnsFor(t) {
		var b = function (a, label, cls) { return '<button type="button" class="tu-btn ' + (cls || "") + ' tm-big" data-a="' + a + '">' + label + "</button>"; };
		if (t.st === "idle") return b("go", "Start", "tu-btn--primary");
		if (t.st === "run") return b("pause", "Pause", "tu-btn--primary") + b("add1", "+1 min", "") + b("reset", "Reset", "tu-btn--ghost");
		if (t.st === "pause") return b("go", "Resume", "tu-btn--primary") + b("add1", "+1 min", "") + b("reset", "Reset", "tu-btn--ghost");
		return b("restart", "Restart", "tu-btn--primary") + b("reset", "Dismiss", "tu-btn--ghost");
	}
	function cardHtml(t, i) {
		var p = TM.parts(t.total, false), idle = t.st === "idle" || t.st === "done", old = $("tm-timers").querySelector('.tm-timer[data-id="' + t.id + '"]'), isFs = old && old.classList.contains("tm-fs");
		return '<div class="tm-timer tm-fsable is-' + (t.st === "run" ? "running" : t.st) + (isFs ? " tm-fs" : "") + '" data-id="' + t.id + '">' +
			'<div class="tm-head">' + (S.timers.length > 1 ? '<button type="button" class="tm-grip" title="Drag to move this timer" aria-label="Move timer ' + (i + 1) + ': drag, or use the arrow keys" data-grip="timer">⠿</button>' : "") + '<input class="tm-label" type="text" maxlength="60" autocomplete="off" placeholder="Timer ' + (i + 1) + '" aria-label="Label for timer ' + (i + 1) + '" value="' + esc(t.label) + '">' +
			sayBtn(t) + pinBtn("t:" + t.id) + '<button type="button" class="tm-icon" data-a="full" title="Full screen" aria-label="Full screen">' + (isFs ? "✕ Close" : "⤢") + "</button>" + (S.timers.length > 1 ? '<button type="button" class="tm-icon" data-a="del" title="Remove this timer" aria-label="Remove this timer">✕</button>' : "") + "</div>" +
			sayRow(t, "e.g. Take the cookies out of the oven") + '<div class="tm-face" data-face>' + faceText(t) + '</div><div class="tm-bar"><i data-bar style="width:' + barPct(t) + '%"></i></div>' +
			(idle ? '<div class="tm-presets">' + PRESETS.map(function (x) { return '<button type="button" class="tu-chip" data-p="' + x[1] + '">' + x[0] + "</button>"; }).join("") + '</div>' : "") +
			'<div class="tm-ctl">' + (idle ? '<div class="tm-set"><input class="tu-input" data-k="h" type="text" inputmode="numeric" value="' + p.h + '" aria-label="Hours"><span>h</span><input class="tu-input" data-k="m" type="text" inputmode="numeric" value="' + p.m + '" aria-label="Minutes"><span>m</span><input class="tu-input" data-k="s" type="text" inputmode="numeric" value="' + p.s + '" aria-label="Seconds"><span>s</span></div>' : "") +
			'<div class="tm-btns tm-btns--center">' + btnsFor(t) + "</div></div></div>";
	}
	/* spoken message per timer / alarm: the 🗣 button opens a text box; {label} is filled in. Read aloud after the sound when it rings. */
	var sayOpen = {};
	function sayFor(x, kind) { var t = String(x.say || "").trim(); return t && window.MESSay ? window.MESSay.fill(t, { label: x.label || kind }) : ""; }
	function sayBtn(x) { return SAY ? '<button type="button" class="tm-icon tm-saybtn tm-hide-fs' + (x.say ? " is-set" : "") + '" data-a="say" aria-pressed="' + String(!!(x.say || sayOpen[x.id])) + '" title="' + (x.say ? "Message read aloud: " + esc(x.say) : "Add a message to read aloud when it rings") + '" aria-label="Message to read aloud">🗣</button>' : ""; }
	function sayRow(x, eg) {
		if (!SAY || !(x.say || sayOpen[x.id])) return "";
		return '<div class="tm-sayrow tm-hide-fs"><input class="tm-say" type="text" maxlength="240" autocomplete="off" placeholder="Message to read aloud, ' + esc(eg) + '" aria-label="Message to read aloud when it rings" value="' + esc(x.say) + '"><button type="button" class="tm-icon" data-a="sayhear" title="Hear it" aria-label="Hear the message">▶</button></div>';
	}
	function sayToggle(x) { if (x.say) return true; sayOpen[x.id] = !sayOpen[x.id]; return sayOpen[x.id]; }     // with a message the box stays (empty it to remove it)
	function sayHear(x, kind) { var t = sayFor(x, kind) || ((x.label || kind) + (kind === "Timer" ? " is done" : "")); if (!SAY) return; SAY.stop(); SAY.speak(t, { voice: S.voice, vol: Math.max(0.15, vol()) }).then(function (r) { if (r === "failed") toast("That voice did not speak: pick another voice under Sound and options"); }); }
	function keepFocus(box, cardSel, fid, cls) { if (!fid || !cls) return; var el = box.querySelector(cardSel + '[data-id="' + fid + '"] .' + cls); if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; } }
	function renderTimers() {
		var box = $("tm-timers"); if (!box) return;
		var af = document.activeElement, fid = af && af.closest && af.closest(".tm-timer") ? af.closest(".tm-timer").dataset.id : null, cls = af && (/tm-label/.test(af.className || "") ? "tm-label" : /tm-say/.test(af.className || "") ? "tm-say" : "");
		box.innerHTML = S.timers.map(cardHtml).join("");
		keepFocus(box, ".tm-timer", fid, cls);
		var add = $("tm-add"); if (add) add.hidden = S.timers.length >= 8;
	}
	function readInputs(card, t) { var v = {}; [].forEach.call(card.querySelectorAll(".tm-set input"), function (i) { v[i.dataset.k] = i.value; }); if (card.querySelector(".tm-set")) t.total = TM.hmsToMs(v.h, v.m, v.s); }
	function clearRingFor(type, id) { var n = ringing.length; ringing = ringing.filter(function (r) { return !(r.type === type && r.id === id); }); if (n !== ringing.length) { if (!ringing.length) stopSound(); drawRing(); } }

	/* ---- stopwatches ---- */
	function findSw(id) { for (var i = 0; i < S.sws.length; i++) if (S.sws[i].id === id) return S.sws[i]; return null; }
	function swElapsed(w) { return w.st === "run" ? w.base + (Date.now() - w.startAt) : w.base; }
	function swText(w) { var ms = swElapsed(w), p = TM.parts(ms, false); return (p.h ? p.h + ":" + TM.pad(p.m) : TM.pad(p.m)) + ":" + TM.pad(p.s) + "<small>." + TM.pad(Math.floor(p.ms / 10)) + "</small>"; }
	function swCard(w, i) {
		var old = $("tm-sws").querySelector('.tm-swc[data-id="' + w.id + '"]'), isFs = old && old.classList.contains("tm-fs"), L = TM.laps(w.laps);
		var b = function (a, label, cls, dis) { return '<button type="button" class="tu-btn ' + (cls || "") + ' tm-big" data-a="' + a + '"' + (dis ? " disabled" : "") + ">" + label + "</button>"; };
		return '<div class="tm-timer tm-swc tm-fsable is-' + (w.st === "run" ? "running" : "idle") + (isFs ? " tm-fs" : "") + '" data-id="' + w.id + '"><div class="tm-head">' + (S.sws.length > 1 ? '<button type="button" class="tm-grip" title="Drag to move this stopwatch" aria-label="Move stopwatch ' + (i + 1) + ': drag, or use the arrow keys" data-grip="sw">⠿</button>' : "") +
			'<input class="tm-label" type="text" maxlength="60" autocomplete="off" placeholder="Stopwatch ' + (i + 1) + '" aria-label="Label for stopwatch ' + (i + 1) + '" value="' + esc(w.label) + '">'+ pinBtn("s:" + w.id) + '<button type="button" class="tm-icon" data-a="full" title="Full screen" aria-label="Full screen">' + (isFs ? "✕ Close" : "⤢") + "</button>" + (S.sws.length > 1 ? '<button type="button" class="tm-icon" data-a="del" title="Remove this stopwatch" aria-label="Remove this stopwatch">✕</button>' : "") + "</div>" +
			'<div class="tm-face tm-face--sw" data-face>' + swText(w) + '</div><div class="tm-btns tm-btns--center">' + b("go", w.st === "run" ? "Pause" : w.st === "pause" ? "Resume" : "Start", "tu-btn--primary") + b("lap", "Lap", "", w.st !== "run") + b("reset", "Reset", "tu-btn--ghost", w.st === "idle" && !w.laps.length) + "</div>" +
			(L.rows.length ? '<div class="tm-hide-fs"><div class="tu-table-wrap"><table class="tu-table tm-laps"><thead><tr><th>Lap</th><th>Lap time</th><th>Total</th></tr></thead><tbody>' + L.rows.slice().reverse().map(function (r) { var k = r.n - 1; return '<tr class="' + (k === L.fast ? "tm-fast" : k === L.slow ? "tm-slow" : "") + '"><td>' + r.n + (k === L.fast ? " ▲ fastest" : k === L.slow ? " ▼ slowest" : "") + "</td><td>" + TM.precise(r.lap) + "</td><td>" + TM.precise(r.total) + '</td></tr>'; }).join("") + '</tbody></table></div><div class="tm-btns"><button type="button" class="tu-btn tu-btn--ghost" data-a="copy">Copy laps</button></div></div>' : "") + "</div>";
	}
	function renderSw() {
		var box = $("tm-sws"); if (!box) return; var af = document.activeElement, fid = af && af.closest && af.closest(".tm-swc") && /tm-label/.test(af.className || "") ? af.closest(".tm-swc").dataset.id : null;
		box.innerHTML = S.sws.map(swCard).join("");
		if (fid) { var el = box.querySelector('.tm-swc[data-id="' + fid + '"] .tm-label'); if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; } }
		var add = $("tm-sw-add"); if (add) add.hidden = S.sws.length >= 6;
	}

	/* ---- alarms ---- */
	function alarmNext(a) { return a.snooze > Date.now() ? a.snooze : a.at; }
	function alarmStatus(a) {
		var now = Date.now(), next = alarmNext(a); if (!a.on || !next) return "Off";
		var d = new Date(next), when = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + (d.toDateString() !== new Date().toDateString() ? " tomorrow" : "");
		return (a.snooze > now ? "Snoozed until " : "Rings at ") + when + (a.daily && a.snooze <= now ? ", every day" : "") + " (in " + TM.human(next - now) + ")";
	}
	function alarmCd(a, any) {
		var next = alarmNext(a); if ((!a.cd && !any) || !a.on || !next) return "";
		var t = Math.max(0, Math.ceil((next - Date.now()) / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60;
		return (h ? h + ":" + TM.pad(m) : m) + ":" + TM.pad(sec);
	}
	var PIN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M3 7l2-3h6l2 3"/></svg>';
	function pinBtn(key) { var on = S.optTitle && S.titleSrc === key; return '<button type="button" class="tm-icon tm-tabpin" data-tabpin="' + esc(key) + '" aria-pressed="' + on + '" title="' + (on ? "Showing in the browser tab. Click to go back to automatic." : "Show this one in the browser tab") + '" aria-label="Show in the browser tab">' + PIN_SVG + (on ? "<b>✓</b>" : "") + "</button>"; }
	var PIN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M3 7l2-3h6l2 3"/></svg>';
	function pinBtn(key, cls) { var on = S.optTitle && S.titleSrc === key; return '<button type="button" class="tm-icon tm-tabpin ' + (cls || "") + '" data-tabpin="' + esc(key) + '" aria-pressed="' + on + '" title="' + (on ? "Showing in the browser tab. Click to go back to automatic." : "Show this one in the browser tab") + '" aria-label="Show in the browser tab">' + PIN_SVG + (on ? "<b>✓</b>" : "") + "</button>" + (cls === "tm-tabpin--dp" ? "" : sbBtn(key, cls === "tm-tabpin--al" ? "tm-sbpin--al" : "")); }
	/* per-item "Show in the status bar" switch: only in the MES Timer phone app (native.js leaves keys in S.nosb out of the
	   Android status-bar chip / notification and the iPhone Live Activity). The app's global setting stays the master switch. */
	var APP = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
	var SB_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M6 6.5h12"/><path d="M9 4.3h2"/></svg>';
	function sbOn(key) { return S.nosb.indexOf(key) < 0; }
	function sbInner(on) { return SB_SVG + "<span>" + (on ? "Status bar" : "Not in status bar") + "</span>"; }
	function sbTitle(on) { return on ? "Shown in the status bar while it runs. Tap to keep this one out of the status bar." : "Kept out of the status bar. Tap to show it there again."; }
	function sbBtn(key, cls) { if (!APP) return ""; var on = sbOn(key); return '<button type="button" class="tm-icon tm-sbpin ' + (cls || "") + '" data-sbpin="' + esc(key) + '" aria-pressed="' + on + '" title="' + sbTitle(on) + '" aria-label="Show in the status bar">' + sbInner(on) + "</button>"; }
	function refreshSb() { [].forEach.call(document.querySelectorAll("[data-sbpin]"), function (b) { var on = sbOn(b.dataset.sbpin); b.setAttribute("aria-pressed", String(on)); b.title = sbTitle(on); b.innerHTML = sbInner(on); }); }
	document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-sbpin]"); if (!b) return; e.stopPropagation(); var k = b.dataset.sbpin, on = sbOn(k); S.nosb = S.nosb.filter(function (x) { return x !== k; }); if (on) S.nosb.push(k); save(); refreshSb(); toast(on ? "This one stays out of the status bar" : "Shown in the status bar"); }, true);
	function alarmCds() {
		var box = $("tm-al-cds"); if (!box) return;
		var l = S.alarms.filter(function (a) { return a.cd && a.on && alarmNext(a); }).sort(function (a, b) { return alarmNext(a) - alarmNext(b); });
		var h = l.map(function (a, i) { var d = new Date(alarmNext(a)), nm = (a.label ? a.label + " · " : "") + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); return '<div class="tm-al-cd' + (i ? " tm-al-cd--more" : "") + '"><span class="tm-al-cd__t">' + esc(alarmCd(a, true)) + '</span><span class="tm-al-cd__l">until ' + esc(nm) + "</span></div>"; }).join("");
		if (box._h !== h) { box._h = h; box.innerHTML = h; }
	}
	function renderAlarms() {
		var box = $("tm-alarms"); if (!box) return;
		var af = document.activeElement, focusId = af && af.closest && af.closest(".tm-alarm") ? af.closest(".tm-alarm").dataset.id : null, fcls = af && (/tm-label/.test(af.className || "") ? "tm-label" : /tm-say/.test(af.className || "") ? "tm-say" : "");
		box.innerHTML = S.alarms.map(function (a, i) {
			return '<div class="tm-alarm' + (a.on ? " is-on" : "") + '" data-id="' + a.id + '"><div class="tm-alarm__row"><input class="tu-input tu-input--big tm-time" data-k="time" type="time" step="60" value="' + esc(a.time) + '" aria-label="Alarm ' + (i + 1) + ' time"><input class="tm-label" data-k="label" type="text" maxlength="60" autocomplete="off" placeholder="Label (optional)" value="' + esc(a.label) + '" aria-label="Alarm ' + (i + 1) + ' label">' +
				'<label class="tm-check"><input type="checkbox" data-k="daily"' + (a.daily ? " checked" : "") + '> Daily</label><label class="tm-check" title="Show a big countdown to this alarm"><input type="checkbox" data-k="cd"' + (a.cd ? " checked" : "") + '> Countdown</label><button type="button" class="tu-btn ' + (a.on ? "tu-btn--ghost" : "tu-btn--primary") + '" data-a="toggle">' + (a.on ? "Turn off" : "Turn on") + "</button>" + sayBtn(a) + (S.alarms.length > 1 ? '<button type="button" class="tm-icon" data-a="del" aria-label="Remove alarm" title="Remove">✕</button>' : "") + '</div>' + sayRow(a, "e.g. Reminder: your ICBC driver's licence test is in 30 minutes") + '<div class="tm-alarm__cd" data-cd' + (alarmCd(a) ? "" : " hidden") + '>' + esc(alarmCd(a)) + '</div><div class="tm-alarm__st" data-st>' + esc(alarmStatus(a)) + "</div>" + pinBtn("a:" + a.id, "tm-tabpin--al") + "</div>";
		}).join("");
		keepFocus(box, ".tm-alarm", focusId, fcls);
		var add = $("tm-al-add"); if (add) add.hidden = S.alarms.length >= 6; alarmCds();
	}

	/* ---- pomodoro ---- */
	var PO_LABEL = { focus: "Focus", short: "Short break", long: "Long break" };
	function poLen(phase) { return Math.round((phase === "focus" ? S.po.focus : phase === "short" ? S.po.short : S.po.long) * 60000); }
	function poRemaining() { return S.po.st === "run" ? Math.max(0, S.po.end - Date.now()) : S.po.rem; }
	function renderPo() {
		if (!$("tm-po-go")) return; var p = S.po;
		[].forEach.call($("tm-po-tabs").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.p === p.phase)); });
		$("tm-po-go").textContent = p.st === "run" ? "Pause" : p.st === "pause" ? "Resume" : "Start";
		$("tm-po-info").innerHTML = (p.phase === "focus" ? "Focus session <b>" + p.round + "</b> of " + p.rounds : esc(PO_LABEL[p.phase])) + " · " + p.done + " focus " + (p.done === 1 ? "session" : "sessions") + " finished today";
		[].forEach.call(root.querySelectorAll("[data-po]"), function (i) { if (document.activeElement === i) return; if (i.type === "checkbox") i.checked = p.auto; else i.value = p[i.dataset.po]; });
		var pl = $("tm-po-label"); if (pl && document.activeElement !== pl) pl.value = p.label;
		$("tm-b-po").dataset.phase = p.phase; poFace();
	}
	function poFace() { var p = S.po, ms = poRemaining(); $("tm-po-face").textContent = TM.clock(ms, true, false); $("tm-po-bar").style.width = (poLen(p.phase) > 0 ? Math.max(0, Math.min(100, (1 - ms / poLen(p.phase)) * 100)) : 0).toFixed(2) + "%"; }
	function poSetPhase(phase, round, run) {
		var p = S.po; p.phase = phase; p.round = round; p.rem = poLen(phase); p.st = run ? "run" : "idle"; p.end = run ? Date.now() + p.rem : 0; renderPo(); updateAwake(); save();
	}

	/* ---- interval ---- */
	var IV_PRESETS = [["Tabata 20/10 × 8", { prep: 10, work: 20, rest: 10, rounds: 8 }], ["30 / 15 × 10", { prep: 10, work: 30, rest: 15, rounds: 10 }], ["40 / 20 × 6", { prep: 10, work: 40, rest: 20, rounds: 6 }], ["45 / 15 × 8", { prep: 10, work: 45, rest: 15, rounds: 8 }], ["EMOM 60 × 10", { prep: 10, work: 60, rest: 0, rounds: 10 }], ["Boxing 3 min × 12", { prep: 10, work: 180, rest: 60, rounds: 12 }]];
	function ivElapsed() { return S.iv.st === "run" ? S.iv.base + (Date.now() - S.iv.startAt) : S.iv.base; }
	function ivPlan() { return TM.itvPlan(S.iv); }
	var ivLast = -1, ivSec = -1;
	function renderIv() {
		if (!$("tm-iv-go")) return; var v = S.iv;
		$("tm-iv-presets").innerHTML = IV_PRESETS.map(function (x, i) { var same = x[1].work === v.work && x[1].rest === v.rest && x[1].rounds === v.rounds && x[1].prep === v.prep; return '<button type="button" class="tu-chip" data-i="' + i + '" aria-pressed="' + same + '">' + x[0] + "</button>"; }).join("");
		[].forEach.call(root.querySelectorAll("[data-iv]"), function (i) { if (document.activeElement !== i) i.value = v[i.dataset.iv]; });
		var il = $("tm-iv-label"); if (il && document.activeElement !== il) il.value = v.label;
		$("tm-iv-go").textContent = v.st === "run" ? "Pause" : v.st === "pause" ? "Resume" : "Start";
		var plan = ivPlan(); $("tm-iv-total").textContent = "Total workout time: " + TM.clock(TM.itvTotal(plan), false) + " (" + v.rounds + " rounds of " + v.work + " s work" + (v.rest ? " and " + v.rest + " s rest" : "") + (v.prep ? ", after a " + v.prep + " s get-ready" : "") + ").";
		ivFace();
	}
	function ivFace() {
		var plan = ivPlan(), at = TM.itvAt(plan, ivElapsed()), box = $("tm-iv-box"); if (!box) return;
		if (S.iv.st === "idle" && !S.iv.base) { box.dataset.phase = "idle"; $("tm-iv-phase").textContent = "Ready"; $("tm-iv-face").textContent = TM.clock((plan[0] ? plan[0].ms : 0), true, false); $("tm-iv-info").textContent = ""; $("tm-iv-bar").style.width = "0%"; return; }
		if (at.done) { box.dataset.phase = "done"; $("tm-iv-phase").textContent = "Done! 🎉"; $("tm-iv-face").textContent = "00:00"; $("tm-iv-info").textContent = "All " + S.iv.rounds + " rounds complete"; $("tm-iv-bar").style.width = "100%"; return; }
		box.dataset.phase = at.seg.phase; $("tm-iv-phase").textContent = at.seg.phase === "prep" ? "Get ready" : at.seg.phase === "work" ? "WORK" : "REST";
		$("tm-iv-face").textContent = TM.clock(at.left, true, false);
		$("tm-iv-info").textContent = (at.seg.round ? "Round " + at.seg.round + " of " + S.iv.rounds + " · " : "") + TM.clock(Math.max(0, TM.itvTotal(plan) - ivElapsed()), true) + " left in total";
		$("tm-iv-bar").style.width = (ivElapsed() / TM.itvTotal(plan) * 100).toFixed(2) + "%";
	}

	/* ---- events ---- */
	function renderEvents() {
		var box = $("tm-events"); if (!box) return;
		box.innerHTML = S.ev.length ? S.ev.slice().sort(function (a, b) { return a.at - b.at; }).map(function (e) { return evHtml(e); }).join("") : '<p class="tu-note">Add an event above to see how long is left, down to the second.</p>';
		var q = $("tm-ev-quick"); if (q && !q.innerHTML) { var y = new Date().getFullYear(), n = Date.now(); var cand = [["Christmas", y + "-12-25"], ["New Year", (y + 1) + "-01-01"], ["Halloween", y + "-10-31"], ["Valentine's Day", y + "-02-14"], ["Summer solstice", y + "-06-21"]].map(function (c) { var at = TM.parseDateTime(c[1], ""); if (at && at < n) { var d = c[1].split("-"); at = TM.parseDateTime((+d[0] + 1) + "-" + d[1] + "-" + d[2], ""); c[1] = (+d[0] + 1) + "-" + d[1] + "-" + d[2]; } return c; }); q.innerHTML = '<span class="tm-addbar__l">Quick add:</span>' + cand.map(function (c) { return '<button type="button" class="tu-chip" data-n="' + esc(c[0]) + '" data-d="' + c[1] + '">' + esc(c[0]) + "</button>"; }).join(""); }
	}
	function evHtml(e) {
		var p = TM.dhms(e.at - Date.now()), d = new Date(e.at), when = d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + (d.getHours() || d.getMinutes() ? ", " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");
		return '<div class="tm-event tm-fsable' + (p.past ? " is-past" : "") + '" data-id="' + e.id + '"><div class="tm-head"><b class="tm-ev-name">' + esc(e.name || "Event") + '</b><button type="button" class="tm-icon" data-a="full" title="Full screen" aria-label="Full screen">⤢</button><button type="button" class="tm-icon" data-a="del" title="Remove" aria-label="Remove event">✕</button></div><div class="tm-ev-when">' + esc(when) + '</div><div class="tm-ev-face" data-evface>' + evFace(p) + "</div></div>";
	}
	function evFace(p) { return (p.past ? '<div class="tm-ev-past">🎉 It is time! (' + (p.d ? p.d + " d " : "") + p.h + " h ago)</div>" : '<span><b>' + p.d + '</b> days</span><span><b>' + TM.pad(p.h) + '</b> hours</span><span><b>' + TM.pad(p.m) + '</b> min</span><span><b>' + TM.pad(p.s) + "</b> sec</span>"); }

	/* ================= wiring ================= */
	function renderAll() { renderTimers(); renderSw(); renderAlarms(); renderPo(); renderIv(); renderEvents(); }
	function bindPanels() {
		var tb = $("tm-timers");
		if (tb) {
			tb.onclick = function (e) {
				var card = e.target.closest(".tm-timer"); if (!card) return; var t = findTimer(card.dataset.id); if (!t) return;
				var chip = e.target.closest("[data-p]"); if (chip) { t.total = t.rem = +chip.dataset.p; t.st = "idle"; renderTimers(); save(); return; }
				var btn = e.target.closest("[data-a]"); if (!btn) return; var a = btn.dataset.a, now = Date.now(); unlock();
				if (a === "go" || a === "restart") { if (t.st === "idle" || t.st === "done") { readInputs(card, t); if (t.total <= 0) { toast("Set a time first"); return; } t.rem = t.total; } t.end = now + t.rem; t.st = "run"; }
				else if (a === "pause") { t.rem = Math.max(0, t.end - now); t.st = "pause"; }
				else if (a === "add1") { if (t.st === "run") t.end += 60000; else t.rem += 60000; t.total += 60000; }
				else if (a === "reset") { clearRingFor("t", t.id); t.st = "idle"; t.rem = t.total; }
				else if (a === "del") { clearRingFor("t", t.id); S.timers = S.timers.filter(function (x) { return x !== t; }); }
				else if (a === "full") { toggleFull(card); return; }
				else if (a === "say") { var op = sayToggle(t); renderTimers(); if (op) { var si = $("tm-timers").querySelector('.tm-timer[data-id="' + t.id + '"] .tm-say'); if (si) si.focus(); } return; }
				else if (a === "sayhear") { sayHear(t, "Timer"); return; }
				renderTimers(); updateAwake(); updateTitle(); save();
			};
			tb.oninput = function (e) {
				var card = e.target.closest(".tm-timer"); if (!card) return; var t = findTimer(card.dataset.id); if (!t) return;
				if (e.target.classList.contains("tm-label")) { t.label = e.target.value; save(); return; }
				if (e.target.classList.contains("tm-say")) { t.say = e.target.value.slice(0, 240); var sb0 = card.querySelector(".tm-saybtn"); if (sb0) sb0.classList.toggle("is-set", !!t.say); save(); return; }
				if (e.target.dataset.k) { readInputs(card, t); if (t.st === "idle") t.rem = t.total; card.querySelector("[data-face]").innerHTML = faceText(t); save(); }
			};
			tb.onkeydown = function (e) { if (e.key === "Enter" && e.target.dataset.k) { var b = e.target.closest(".tm-timer").querySelector('[data-a="go"]'); if (b) b.click(); } };
			$("tm-add").onclick = function () { if (S.timers.length >= 8) return; S.timers.push(newTimer(300000)); renderTimers(); save(); var l = tb.querySelector(".tm-timer:last-child .tm-label"); if (l) l.focus(); };
		}
		var sb = $("tm-sws");
		if (sb) {
			sb.onclick = function (e) {
				var card = e.target.closest(".tm-swc"), btn = e.target.closest("[data-a]"); if (!card || !btn) return; var w = findSw(card.dataset.id); if (!w) return; var a = btn.dataset.a, now = Date.now(); unlock();
				if (a === "go") { if (w.st === "run") { w.base += now - w.startAt; w.st = "pause"; } else { w.startAt = now; w.st = "run"; } }
				else if (a === "lap") { if (w.st !== "run") return; w.laps.push(swElapsed(w)); }
				else if (a === "reset") { w.st = "idle"; w.startAt = 0; w.base = 0; w.laps = []; }
				else if (a === "del") S.sws = S.sws.filter(function (x) { return x !== w; });
				else if (a === "copy") { var L = TM.laps(w.laps); copyText("Lap\tLap time\tTotal\n" + L.rows.map(function (r) { return r.n + "\t" + TM.precise(r.lap) + "\t" + TM.precise(r.total); }).join("\n"), "Laps copied"); return; }
				else if (a === "full") { toggleFull(card); return; }
				renderSw(); updateAwake(); updateTitle(); save();
			};
			sb.oninput = function (e) { var card = e.target.closest(".tm-swc"); if (!card || !e.target.classList.contains("tm-label")) return; var w = findSw(card.dataset.id); if (w) { w.label = e.target.value; save(); } };
			$("tm-sw-add").onclick = function () { if (S.sws.length >= 6) return; S.sws.push(newSw()); renderSw(); save(); var l = sb.querySelector(".tm-swc:last-child .tm-label"); if (l) l.focus(); };
			wireSw();
		}
		var ab = $("tm-alarms");
		if (ab) {
			ab.onclick = function (e) {
				var row = e.target.closest(".tm-alarm"), btn = e.target.closest("[data-a]"); if (!row || !btn) return; var a = findAlarm(row.dataset.id); if (!a) return; unlock();
				if (btn.dataset.a === "say") { var op = sayToggle(a); renderAlarms(); if (op) { var si = ab.querySelector('.tm-alarm[data-id="' + a.id + '"] .tm-say'); if (si) si.focus(); } return; }
				if (btn.dataset.a === "sayhear") { sayHear(a, "Alarm"); return; }
				if (btn.dataset.a === "del") { clearRingFor("a", a.id); S.alarms = S.alarms.filter(function (x) { return x !== a; }); }
				else if (a.on) { a.on = false; a.at = 0; a.snooze = 0; clearRingFor("a", a.id); }
				else { if (!a.time) { toast("Pick a time first"); var t = row.querySelector(".tm-time"); if (t) t.focus(); return; } a.at = TM.nextAlarm(a.time, new Date()); a.snooze = 0; a.on = true; }
				renderAlarms(); save();
			};
			ab.onchange = ab.oninput = function (e) {
				var row = e.target.closest(".tm-alarm"); if (!row) return; var a = findAlarm(row.dataset.id); if (!a) return;
				if (e.target.classList.contains("tm-say")) { a.say = e.target.value.slice(0, 240); var sb1 = row.querySelector(".tm-saybtn"); if (sb1) sb1.classList.toggle("is-set", !!a.say); save(); return; }
				var k = e.target.dataset.k; if (!k) return;
				if (k === "daily" || k === "cd") { a[k] = e.target.checked; if (k === "cd") { alarmCds(); var cdEl = row.querySelector("[data-cd]"); cdEl.textContent = alarmCd(a); cdEl.hidden = !a.cd || !alarmCd(a); } } else a[k] = e.target.value;
				if (k === "time" && a.on) { a.at = TM.nextAlarm(a.time, new Date()); a.snooze = 0; }
				save();
			};
			$("tm-al-add").onclick = function () { if (S.alarms.length >= 6) return; S.alarms.push(newAlarm()); renderAlarms(); save(); };
		}
		if ($("tm-po-go")) {
			$("tm-po-go").onclick = function () {
				unlock(); var p = S.po, now = Date.now();
				if (p.st === "run") { p.rem = Math.max(0, p.end - now); p.st = "pause"; } else { if (p.rem <= 0) p.rem = poLen(p.phase); p.end = now + p.rem; p.st = "run"; }
				renderPo(); updateAwake(); updateTitle(); save();
			};
			$("tm-po-skip").onclick = function () { unlock(); var n = TM.pomoNext(S.po.phase, S.po.round, S.po.rounds); poSetPhase(n.phase, n.round, S.po.st === "run"); };
			$("tm-po-reset").onclick = function () { S.po.phase = "focus"; S.po.round = 1; S.po.rem = poLen("focus"); S.po.st = "idle"; S.po.end = 0; renderPo(); updateAwake(); updateTitle(); save(); };
			$("tm-po-label").oninput = function () { S.po.label = this.value; save(); };
			$("tm-po-tabs").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; poSetPhase(b.dataset.p, S.po.round, false); };
			root.addEventListener("input", function (e) {
				var k = e.target.dataset && e.target.dataset.po; if (!k) return; var p = S.po;
				if (k === "auto") p.auto = e.target.checked; else { var lim = { focus: [1, 180], short: [1, 60], long: [1, 90], rounds: [1, 12] }[k]; p[k] = Math.round(num(e.target.value, p[k], lim[0], lim[1])); if (k === "rounds" && p.round > p.rounds) p.round = p.rounds; if (k === p.phase && p.st === "idle") p.rem = poLen(p.phase); }
				poFace(); save();
			});
		}
		if ($("tm-iv-go")) {
			$("tm-iv-go").onclick = function () { unlock(); var v = S.iv, now = Date.now(); if (v.st === "run") { v.base += now - v.startAt; v.st = "pause"; } else { if (TM.itvAt(ivPlan(), v.base).done) v.base = 0; v.startAt = now; v.st = "run"; ivLast = -1; } renderIv(); updateAwake(); updateTitle(); save(); };
			$("tm-iv-reset").onclick = function () { S.iv.st = "idle"; S.iv.base = 0; S.iv.startAt = 0; ivLast = -1; renderIv(); updateAwake(); updateTitle(); save(); };
			$("tm-iv-label").oninput = function () { S.iv.label = this.value; save(); };
			$("tm-iv-presets").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; var x = IV_PRESETS[+b.dataset.i][1]; for (var k in x) S.iv[k] = x[k]; S.iv.st = "idle"; S.iv.base = 0; renderIv(); save(); };
			root.addEventListener("input", function (e) {
				var k = e.target.dataset && e.target.dataset.iv; if (!k) return; var lim = { prep: [0, 120], work: [1, 3600], rest: [0, 3600], rounds: [1, 99] }[k]; S.iv[k] = Math.round(num(e.target.value, S.iv[k], lim[0], lim[1]));
				if (S.iv.st === "idle") S.iv.base = 0; var plan = ivPlan(); $("tm-iv-total").textContent = "Total workout time: " + TM.clock(TM.itvTotal(plan), false) + "."; ivFace(); save();
			});
		}
		if ($("tm-ev-add")) {
			var add = function (name, date, time) {
				var at = TM.parseDateTime(date, time); if (!at) { toast("Pick a date"); return; }
				if (S.ev.length >= 12) { toast("You can keep up to 12 events"); return; } S.ev.push({ id: uid(), name: (name || "").trim().slice(0, 60), at: at }); renderEvents(); save();
			};
			$("tm-ev-add").onclick = function () { add($("tm-ev-name").value, $("tm-ev-date").value, $("tm-ev-time").value); $("tm-ev-name").value = ""; };
			var wireWhen = function () {
				var form = root.querySelector(".tm-ev-form"); if (!window.MESWhen || !form || (form.nextElementSibling && form.nextElementSibling.classList.contains("mes-when"))) return;
				MESWhen.attach({ after: form, date: "tm-ev-date", time: "tm-ev-time", label: "Or type it in words", placeholder: "Christmas, Dec 31 11:59 pm, next Friday 5pm PT", doneText: "Added",
					onApply: function (r, api) {
						var date = r.date, time = r.time || "";
						if (r.zone && r.ms != null) { var lz = Intl.DateTimeFormat().resolvedOptions().timeZone, w = MESWhen.wallIn(r.ms, lz); date = w.y + "-" + ("0" + w.mo).slice(-2) + "-" + ("0" + w.d).slice(-2); time = ("0" + w.h).slice(-2) + ":" + ("0" + w.mi).slice(-2); }
						api.setVal("tm-ev-date", date); api.setVal("tm-ev-time", time);
						add($("tm-ev-name").value || api.input.value, date, time); $("tm-ev-name").value = "";
					} });
			};
			if (window.MESWhen) wireWhen(); else document.addEventListener("DOMContentLoaded", wireWhen);
			$("tm-ev-quick").onclick = function (e) { var b = e.target.closest("button[data-d]"); if (b) add(b.dataset.n, b.dataset.d, ""); };
			$("tm-events").onclick = function (e) { var b = e.target.closest("[data-a]"); if (!b) return; var card = b.closest(".tm-event"); if (b.dataset.a === "del") { S.ev = S.ev.filter(function (x) { return x.id !== card.dataset.id; }); renderEvents(); save(); } else toggleFull(card); };
		}
		[].forEach.call(root.querySelectorAll("[data-fs-for]"), function (b) { b.onclick = function () { toggleFull($("tm-b-" + b.dataset.fsFor)); }; });
		if (!sortWired) { wireSections(); sortWired = true; }
		wireTimers();      // #tm-timers is a new element after every rebuild of the panels
		refreshPins();
	}
	var sortWired = false;

	/* ---------- drag to reorder (mouse, touch, pen) + arrow keys on the grip ---------- */
	var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	function sortable(box, itemSel, done) {
		function items() { return [].filter.call(box.children, function (c) { return c.matches(itemSel); }); }
		function isStack() { var it = items(); return it.length < 2 || Math.abs(it[1].getBoundingClientRect().top - it[0].getBoundingClientRect().top) > it[0].getBoundingClientRect().height / 2; }
		function flip(moving, fn) {
			var others = items().filter(function (o) { return o !== moving; }), first = others.map(function (o) { return o.getBoundingClientRect(); });
			fn();
			if (reduceMotion) return;
			others.forEach(function (o, i) {
				var r = o.getBoundingClientRect(), dx = first[i].left - r.left, dy = first[i].top - r.top; if (!dx && !dy) return;
				o.style.transition = "none"; o.style.transform = "translate(" + dx + "px," + dy + "px)"; void o.offsetWidth;
				o.style.transition = "transform 220ms cubic-bezier(.2,.8,.3,1)"; o.style.transform = "";
				setTimeout(function () { o.style.transition = ""; }, 260);
			});
		}
		box.addEventListener("keydown", function (e) {
			var g = e.target.closest && e.target.closest(".tm-grip"); if (!g || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return; var item = g.closest(itemSel); if (!item || item.parentNode !== box) return;
			e.preventDefault(); var it = items(), i = it.indexOf(item), j = i + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1); if (j < 0 || j >= it.length) return;
			flip(item, function () { box.insertBefore(item, j > i ? it[j].nextSibling : it[j]); }); done(items()); var ng = item.querySelector(".tm-grip"); if (ng) ng.focus();
		});
		box.addEventListener("pointerdown", function (e) {
			var g = e.target.closest(".tm-grip"); if (!g || (e.pointerType === "mouse" && e.button !== 0)) return; var item = g.closest(itemSel); if (!item || item.parentNode !== box) return;
			e.preventDefault(); var r0 = item.getBoundingClientRect(), gx = e.clientX - r0.left, gy = e.clientY - r0.top, lx = e.clientX, ly = e.clientY, raf = 0, active = true, pid = e.pointerId;
			item.classList.add("tm-dragging"); item.style.transition = "none"; box.classList.add("tm-sorting");
			function follow() { item.style.transform = "none"; var b = item.getBoundingClientRect(); item.style.transform = "translate(" + (lx - gx - b.left) + "px," + (ly - gy - b.top) + "px) scale(1.02)"; }
			function place() {
				var others = items().filter(function (o) { return o !== item; }), hit = null;
				others.forEach(function (o) { var b = o.getBoundingClientRect(); if (lx >= b.left && lx <= b.right && ly >= b.top && ly <= b.bottom) hit = o; });
				if (hit) { var b = hit.getBoundingClientRect(), stack = isStack(), after = stack ? ly > b.top + Math.min(b.height / 2, 70) : lx > b.left + Math.min(b.width / 2, 120),   /* tall panels: passing their top edge is enough */ cur = items(); if (cur.indexOf(item) < cur.indexOf(hit) !== after || true) { var wantAfter = after, isAfter = cur.indexOf(item) < cur.indexOf(hit); if (wantAfter === isAfter) { item.style.transform = "none"; flip(item, function () { box.insertBefore(item, wantAfter ? hit.nextSibling : hit); }); } } }
				follow();
			}
			function onMove(ev) { if (ev.pointerId !== pid) return; lx = ev.clientX; ly = ev.clientY; place(); }
			function tickScroll() { if (!active) return; var edge = 70, sp = 0; if (ly < edge) sp = -Math.ceil((edge - ly) / 5); else if (ly > innerHeight - edge) sp = Math.ceil((ly - (innerHeight - edge)) / 5); if (sp) { window.scrollBy(0, sp); place(); } raf = requestAnimationFrame(tickScroll); }
			function end(ev) {
				if (!active || (ev && ev.pointerId !== undefined && ev.pointerId !== pid)) return; active = false; cancelAnimationFrame(raf);
				window.removeEventListener("pointermove", onMove, true); window.removeEventListener("pointerup", end, true); window.removeEventListener("pointercancel", end, true);
				item.classList.remove("tm-dragging"); box.classList.remove("tm-sorting");
				if (reduceMotion) { item.style.transition = ""; item.style.transform = ""; } else { void item.offsetWidth; item.style.transition = "transform 200ms cubic-bezier(.2,.8,.3,1)"; item.style.transform = ""; setTimeout(function () { item.style.transition = ""; }, 260); }
				done(items());
			}
			window.addEventListener("pointermove", onMove, true); window.addEventListener("pointerup", end, true); window.addEventListener("pointercancel", end, true); follow(); raf = requestAnimationFrame(tickScroll);
		});
	}
	function wireSections() { if (CUSTOM) sortable($("tm-secs"), ".tm-sec", function (els) { var seen = els.map(function (x) { return x.dataset.v; }); S.order = seen.concat(S.order.filter(function (v) { return seen.indexOf(v) < 0; })); save(); }); }
	function wireSw() { var sb = $("tm-sws"); if (sb) sortable(sb, ".tm-swc", function (els) { var ids = els.map(function (x) { return x.dataset.id; }); S.sws.sort(function (a, b) { return ids.indexOf(a.id) - ids.indexOf(b.id); }); save(); renderSw(); }); }
	function wireTimers() { var tb = $("tm-timers"); if (tb) sortable(tb, ".tm-timer", function (els) { var ids = els.map(function (x) { return x.dataset.id; }); S.timers.sort(function (a, b) { return ids.indexOf(a.id) - ids.indexOf(b.id); }); save(); renderTimers(); }); }

	/* ---------- analog dial: Digital / Analog / Both (S.face = the page's timers, S.dpFace = Display tiles) ---------- */
	var FACES = { digital: "Digital", analog: "Analog", both: "Both" };
	function faceSeg(cur, attr) { return '<span class="tu-seg tm-facesel" role="group" aria-label="Clock face">' + Object.keys(FACES).map(function (k) { return '<button type="button" ' + attr + '="' + k + '" aria-pressed="' + (cur === k) + '" title="' + (k === "digital" ? "Numbers only" : k === "analog" ? "A clock dial only" : "Dial and numbers") + '">' + (k === "analog" ? "🕐 " : k === "digital" ? "12:00 " : "") + FACES[k] + "</button>"; }).join("") + "</span>"; }
	function faceTag(el, has) { if (el) el.classList.toggle("has-dial", has !== false); }
	function applyFace() {
		var r = $("tm"); if (r) { r.classList.toggle("tm-f-analog", S.face === "analog"); r.classList.toggle("tm-f-both", S.face === "both"); }
		var d = $("tm-dp"); if (d) { d.classList.toggle("f-analog", S.dpFace === "analog"); d.classList.toggle("f-both", S.dpFace === "both"); }
		[].forEach.call(document.querySelectorAll("[data-facem]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.facem === S.face)); });
		[].forEach.call(document.querySelectorAll("[data-dpface]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.dpface === S.dpFace)); });
		var s1 = $("tm-face-sel"), s2 = $("tm-dpface-sel"); if (s1) s1.value = S.face; if (s2) s2.value = S.dpFace;
	}
	function setFace(v, dp) { if (!FACES[v]) return; if (dp) S.dpFace = v; else S.face = v; applyFace(); save(); tick(); scheduleFit(); }
	var DR = 92;
	function dialMarkup(kind) {
		var t = "", n = "", i, a, r1, x, y;
		for (i = 0; i < 60; i++) { a = i * Math.PI / 30; r1 = i % 5 ? 86 : 79; t += '<line x1="' + (Math.sin(a) * r1).toFixed(2) + '" y1="' + (-Math.cos(a) * r1).toFixed(2) + '" x2="' + (Math.sin(a) * 91).toFixed(2) + '" y2="' + (-Math.cos(a) * 91).toFixed(2) + '"' + (i % 5 ? "" : ' class="tmd-maj"') + "/>"; }
		if (kind === "clk" || kind === "sw") for (i = 0; i < 12; i++) { a = i * Math.PI / 6; x = (Math.sin(a) * 66).toFixed(1); y = (-Math.cos(a) * 66 + 7).toFixed(1); n += '<text x="' + x + '" y="' + y + '">' + (kind === "clk" ? (i || 12) : (i ? i * 5 : 60)) + "</text>"; }
		return '<svg class="tmd tmd--' + kind + '" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false"><circle class="tmd-face" r="97"/><path class="tmd-span"/><path class="tmd-sec"/><g class="tmd-ticks">' + t + '</g><g class="tmd-nums">' + n + '</g><path class="tmd-am" d="M0 -95 L-6 -83 L6 -83 Z"/>' +
			'<line class="tmd-h" x1="0" y1="10" x2="0" y2="-46"/><line class="tmd-m" x1="0" y1="12" x2="0" y2="-70"/><line class="tmd-s" x1="0" y1="18" x2="0" y2="-80"/><circle class="tmd-hub" r="5"/></svg>';
	}
	function sectorD(f, a0) {   // a filled slice from angle a0 (degrees, 0 = 12 o'clock) clockwise over the fraction f of the dial
		f = Math.max(0, Math.min(1, f)); if (f <= 0.0005) return ""; a0 = a0 || 0;
		if (f >= 0.9995) return "M0 -" + DR + " A" + DR + " " + DR + " 0 1 1 0 " + DR + " A" + DR + " " + DR + " 0 1 1 0 -" + DR + " Z";
		var s = a0 * Math.PI / 180, e = (a0 + f * 360) * Math.PI / 180;
		return "M0 0 L" + (Math.sin(s) * DR).toFixed(2) + " " + (-Math.cos(s) * DR).toFixed(2) + " A" + DR + " " + DR + " 0 " + (f > 0.5 ? 1 : 0) + " 1 " + (Math.sin(e) * DR).toFixed(2) + " " + (-Math.cos(e) * DR).toFixed(2) + " Z";
	}
	function dialAttr(el, sel, name, v) { var x = el.querySelector(sel); if (x && x._v !== v) { x._v = v; if (v == null) x.style.display = "none"; else { x.style.display = ""; x.setAttribute(name, v); } } }
	function rot(deg) { return "rotate(" + (Math.round(deg * 10) / 10) + ")"; }
	// o = {k:"cd", f: fraction left, el: ms gone (seconds hand), st, ph} | {k:"sw", ms, st} | {k:"clk", d: Date, al: next alarm ms or 0}
	function dialSet(box, o) {
		if (!box) return; var kind = o.k === "clk" ? "clk" : o.k === "sw" ? "sw" : "cd";
		if (box._k !== kind) { box._k = kind; box.innerHTML = dialMarkup(kind); }
		var svg = box.firstChild, cls = "tmd tmd--" + kind + (o.st ? " tmd-" + o.st : "") + (o.ph ? " tmd-ph-" + o.ph : "");
		if (svg.getAttribute("class") !== cls) svg.setAttribute("class", cls);
		if (kind === "cd") {
			dialAttr(svg, ".tmd-sec", "d", sectorD(o.f)); dialAttr(svg, ".tmd-span", "d", null); dialAttr(svg, ".tmd-am", "transform", null);
			dialAttr(svg, ".tmd-h", "transform", null); dialAttr(svg, ".tmd-m", "transform", rot(360 * Math.max(0, Math.min(1, o.f))));
			dialAttr(svg, ".tmd-s", "transform", o.st === "run" || o.st === "pause" ? rot((o.el / 1000 % 60) * 6) : null);
		} else if (kind === "sw") {
			var ms = Math.max(0, o.ms); dialAttr(svg, ".tmd-sec", "d", ms >= 60000 ? sectorD((ms / 3600000) % 1) : ""); dialAttr(svg, ".tmd-span", "d", null); dialAttr(svg, ".tmd-am", "transform", null); dialAttr(svg, ".tmd-h", "transform", null);
			dialAttr(svg, ".tmd-m", "transform", rot(ms / 60000 % 60 * 6)); dialAttr(svg, ".tmd-s", "transform", rot(ms / 1000 % 60 * 6));
		} else {
			var d = o.d, hh = d.getHours() % 12 + d.getMinutes() / 60 + d.getSeconds() / 3600, mm = d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 60000;
			dialAttr(svg, ".tmd-h", "transform", rot(hh * 30)); dialAttr(svg, ".tmd-m", "transform", rot(mm * 6)); dialAttr(svg, ".tmd-s", "transform", rot((d.getSeconds() + d.getMilliseconds() / 1000) * 6));
			var left = o.al ? o.al - d.getTime() : 0;
			if (o.al && left > 0) { var ad = new Date(o.al), ah = ad.getHours() % 12 + ad.getMinutes() / 60; dialAttr(svg, ".tmd-am", "transform", rot(ah * 30)); dialAttr(svg, ".tmd-span", "d", left < 43200000 ? sectorD(left / 43200000, hh * 30) : null); }
			else { dialAttr(svg, ".tmd-am", "transform", null); dialAttr(svg, ".tmd-span", "d", null); }
			dialAttr(svg, ".tmd-sec", "d", null);
		}
	}
	function dialBox(face) {   // the dial element that sits just before a numbers element (made the first time)
		if (!face) return null; var p = face.previousElementSibling;
		if (p && p.classList.contains("tm-dial")) return p;
		var d = document.createElement("div"); d.className = "tm-dial"; face.parentNode.insertBefore(d, face); faceTag(face); return d;
	}
	/* ---------- display mode: just the times of the timers you pick, big, full screen ---------- */
	var dpOpen = false, dpKeys = "";
	function plain(ms, up) { return TM.clock(ms, up, false); }
	function dpItems() {
		var out = [], now = Date.now();
		S.timers.forEach(function (t, i) { out.push({ key: "t:" + t.id, label: t.label || "Timer " + (i + 1), kind: "Countdown", time: plain(remaining(t), true), state: t.st === "run" ? "run" : t.st === "done" ? "done" : t.st === "pause" ? "pause" : "idle", pct: +barPct(t), dial: { k: "cd", f: t.total > 0 ? remaining(t) / t.total : 0, el: t.total - remaining(t), st: t.st } }); });
		S.sws.forEach(function (w, i) { var ms = swElapsed(w), p = TM.parts(ms, false); out.push({ key: "s:" + w.id, label: w.label || "Stopwatch " + (i + 1), kind: "Stopwatch", time: (p.h ? p.h + ":" + TM.pad(p.m) : TM.pad(p.m)) + ":" + TM.pad(p.s), state: w.st === "run" ? "run" : w.st === "pause" ? "pause" : "idle", pct: -1, dial: { k: "sw", ms: ms, st: w.st } }); });
		S.alarms.forEach(function (a, i) { if (!a.time && !a.on) return; var next = alarmNext(a); var at12 = a.time ? new Date(2000, 0, 1, +a.time.split(":")[0], +a.time.split(":")[1]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "--"; out.push({ key: "a:" + a.id, label: a.label || "Alarm " + (i + 1), kind: "Alarm", time: new Date(now).toLocaleTimeString(), time2: a.cd && a.on && next ? alarmCd(a, true) : "", sub: a.on && next ? "alarm " + at12 + " · rings in " + TM.human(next - now) : "alarm " + at12 + " · off", state: a.on ? "run" : "idle", pct: -1, dial: { k: "clk", d: new Date(now), al: a.on && next ? next : 0 } }); });
		var p = S.po; out.push({ key: "po", label: p.label || "Pomodoro", kind: PO_LABEL[p.phase], time: plain(poRemaining(), true), state: p.st === "run" ? "run" : p.st === "pause" ? "pause" : "idle", pct: poLen(p.phase) ? (1 - poRemaining() / poLen(p.phase)) * 100 : 0, dial: { k: "cd", f: poLen(p.phase) ? poRemaining() / poLen(p.phase) : 0, el: poLen(p.phase) - poRemaining(), st: p.st, ph: p.phase === "focus" ? "" : "brk" } });
		var v = S.iv, at = TM.itvAt(ivPlan(), ivElapsed()); out.push({ key: "iv", label: v.label || "Interval", kind: v.st === "idle" && !v.base ? "Ready" : at.done ? "Done" : at.seg.phase === "work" ? "WORK" : at.seg.phase === "rest" ? "REST" : "Get ready", time: at.done || (v.st === "idle" && !v.base) ? plain(at.done ? 0 : (ivPlan()[0] || { ms: 0 }).ms, true) : plain(at.left, true), state: v.st === "run" ? "run" : v.st === "pause" ? "pause" : "idle", pct: -1, phase: !at.done && v.st !== "idle" ? at.seg.phase : "", dial: { k: "cd", f: at.done ? 0 : v.st === "idle" && !v.base ? 1 : at.left / at.seg.ms, el: at.done || (v.st === "idle" && !v.base) ? 0 : at.into, st: v.st, ph: !at.done && v.st !== "idle" ? at.seg.phase : "" } });
		S.ev.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (e) { var d = TM.dhms(e.at - now); out.push({ key: "e:" + e.id, label: e.name || "Event", kind: "Countdown to a date", time: d.past ? "🎉 now" : (d.d ? d.d + "d " : "") + TM.pad(d.h) + ":" + TM.pad(d.m) + ":" + TM.pad(d.s), state: d.past ? "done" : "run", pct: -1 }); });
		return out;
	}
	function dpCtl(key) {
		var m = /^([tsa]):(.+)$/.exec(key), n;
		if (m && m[1] === "t") { var t = findTimer(m[2]); if (!t) return ""; return [["go", t.st === "run" ? "Pause" : t.st === "pause" ? "Resume" : t.st === "done" ? "Restart" : "Start"], ["add1", "+1 min"], ["edit", "\u270e Adjust"], ["reset", "Reset"]].map(ctlBtn).join(""); }
		if (m && m[1] === "s") { var w = findSw(m[2]); if (!w) return ""; return [["go", w.st === "run" ? "Pause" : w.st === "pause" ? "Resume" : "Start"], ["lap", "Lap"], ["reset", "Reset"]].map(ctlBtn).join(""); }
		if (m && m[1] === "a") { var a = findAlarm(m[2]); return a ? ctlBtn(["go", a.on ? "Turn off" : "Turn on"]) + ctlBtn(["edit", "\u270e Change time"]) + ctlBtn(["cd", a.cd ? "Hide countdown" : "Show countdown"]) : ""; }
		if (key === "po") return [["go", S.po.st === "run" ? "Pause" : S.po.st === "pause" ? "Resume" : "Start"], ["skip", "Skip"], ["reset", "Reset"]].map(ctlBtn).join("");
		if (key === "iv") return [["go", S.iv.st === "run" ? "Pause" : S.iv.st === "pause" ? "Resume" : "Start"], ["reset", "Reset"]].map(ctlBtn).join("");
		return "";
	}
	function ctlBtn(x) { return '<button type="button" data-act="' + x[0] + '">' + x[1] + "</button>"; }
	function dpAct(key, act) {
		var m = /^([tsa]):(.+)$/.exec(key), now = Date.now(); unlock();
		if (act === "edit") { openEd(key); return; }
		if (m && m[1] === "t") {
			var t = findTimer(m[2]); if (!t) return;
			if (act === "go") { if (t.st === "run") { t.rem = Math.max(0, t.end - now); t.st = "pause"; } else { if (t.st === "idle" || t.st === "done") { if (t.total <= 0) { toast("Set a time first"); return; } t.rem = t.total; } t.end = now + t.rem; t.st = "run"; } }
			else if (act === "add1") { if (t.st === "run") t.end += 60000; else t.rem += 60000; t.total += 60000; }
			else if (act === "reset") { clearRingFor("t", t.id); t.st = "idle"; t.rem = t.total; }
			renderTimers();
		} else if (m && m[1] === "s") {
			var w = findSw(m[2]); if (!w) return;
			if (act === "go") { if (w.st === "run") { w.base += now - w.startAt; w.st = "pause"; } else { w.startAt = now; w.st = "run"; } }
			else if (act === "lap") { if (w.st === "run") w.laps.push(swElapsed(w)); }
			else if (act === "reset") { w.st = "idle"; w.startAt = 0; w.base = 0; w.laps = []; }
			renderSw();
		} else if (m && m[1] === "a") {
			var a = findAlarm(m[2]); if (!a) return;
			if (act === "cd") a.cd = !a.cd;
			else if (a.on) { a.on = false; a.at = 0; a.snooze = 0; clearRingFor("a", a.id); } else { if (!a.time) { toast("Pick a time first"); return; } a.at = TM.nextAlarm(a.time, new Date()); a.snooze = 0; a.on = true; }
			renderAlarms();
		} else if (key === "po") {
			var p = S.po;
			if (act === "go") { if (p.st === "run") { p.rem = Math.max(0, p.end - now); p.st = "pause"; } else { if (p.rem <= 0) p.rem = poLen(p.phase); p.end = now + p.rem; p.st = "run"; } renderPo(); }
			else if (act === "skip") { var nx = TM.pomoNext(p.phase, p.round, p.rounds); poSetPhase(nx.phase, nx.round, p.st === "run"); }
			else if (act === "reset") { p.phase = "focus"; p.round = 1; p.rem = poLen("focus"); p.st = "idle"; p.end = 0; renderPo(); }
		} else if (key === "iv") {
			var v = S.iv;
			if (act === "go") { if (v.st === "run") { v.base += now - v.startAt; v.st = "pause"; } else { if (TM.itvAt(ivPlan(), v.base).done) v.base = 0; v.startAt = now; v.st = "run"; ivLast = -1; } renderIv(); }
			else if (act === "reset") { v.st = "idle"; v.base = 0; v.startAt = 0; ivLast = -1; renderIv(); }
		}
		updateAwake(); updateTitle(); save(); renderDisplay();
	}
	/* ---------- adjust a timer / alarm without leaving the display ---------- */
	var edKey = "";
	function edFmt(ms) { return plain(ms, true); }
	function edNow() {
		var m = /^([ta]):(.+)$/.exec(edKey || ""); if (!m) return null;
		if (m[1] === "t") { var t = findTimer(m[2]); return t ? { t: t } : null; }
		var a = findAlarm(m[2]); return a ? { a: a } : null;
	}
	function openEd(key) {
		if (!/^[ta]:/.test(key || "")) return;
		edKey = key; var o = edNow(); if (!o) { edKey = ""; return; }
		closePick(); var el = $("tm-dp-ed"), h;
		var nb = function (d, txt) { return '<button type="button" data-ed="n" data-d="' + d + '">' + txt + "</button>"; };
		if (o.t) {
			var t = o.t, i = S.timers.indexOf(t);
			h = '<div class="tm-dp__pt">Adjust ' + esc(t.label || "Timer " + (i + 1)) + '<button type="button" class="tm-dp__px" data-ed="x" aria-label="Close" title="Close (Esc)">✕</button></div>' +
				'<div class="tm-ed__now"><span data-edl></span> <b data-edv></b></div>' +
				'<div class="tm-ed__row tm-ed__nudge">' + nb(-300000, "−5 min") + nb(-60000, "−1 min") + nb(-10000, "−10 s") + nb(10000, "+10 s") + nb(60000, "+1 min") + nb(300000, "+5 min") + "</div>" +
				'<label class="tm-ed__lab">Set to <input type="text" data-edin inputmode="text" autocomplete="off" placeholder="e.g. 25, 1:30, 1h 15m" aria-label="New time"></label>' +
				'<div class="tm-ed__row tm-ed__pre">' + [1, 2, 5, 10, 15, 20, 25, 30, 45, 60].map(function (n) { return '<button type="button" data-ed="p" data-v="' + n * 60000 + '">' + (n === 60 ? "1 h" : n + " min") + "</button>"; }).join("") + "</div>" +
				'<label class="tm-ed__lab">Label <input type="text" data-edlabel maxlength="60" autocomplete="off" value="' + esc(t.label) + '" placeholder="Timer ' + (i + 1) + '"></label>' +
				'<div class="tm-ed__row tm-ed__end"><button type="button" class="tm-ed__go" data-ed="set">Set</button><button type="button" data-ed="x">Done</button></div>' +
				'<p class="tm-ed__hint">Changes apply right away, even while it runs. Enter = Set, Esc = close.</p>';
		} else {
			var a = o.a, j = S.alarms.indexOf(a);
			h = '<div class="tm-dp__pt">Change ' + esc(a.label || "Alarm " + (j + 1)) + '<button type="button" class="tm-dp__px" data-ed="x" aria-label="Close" title="Close (Esc)">✕</button></div>' +
				'<div class="tm-ed__now"><span data-edl></span> <b data-edv></b></div>' +
				'<label class="tm-ed__lab">Ring at <input type="time" data-edtime value="' + esc(a.time) + '" aria-label="Alarm time"></label>' +
				'<div class="tm-ed__row tm-ed__nudge">' + nb(-60, "−1 h") + nb(-5, "−5 min") + nb(-1, "−1 min") + nb(1, "+1 min") + nb(5, "+5 min") + nb(60, "+1 h") + "</div>" +
				'<div class="tm-ed__row tm-ed__pre"><button type="button" data-ed="in" data-v="5">In 5 min</button><button type="button" data-ed="in" data-v="15">In 15 min</button><button type="button" data-ed="in" data-v="30">In 30 min</button><button type="button" data-ed="in" data-v="60">In 1 h</button></div>' +
				'<label class="tm-ed__lab">Label <input type="text" data-edlabel maxlength="60" autocomplete="off" value="' + esc(a.label) + '" placeholder="Alarm ' + (j + 1) + '"></label>' +
				'<label class="tm-ed__chk"><input type="checkbox" data-eddaily' + (a.daily ? " checked" : "") + '> Every day</label>' +
				'<div class="tm-ed__row tm-ed__end"><button type="button" class="tm-ed__go" data-ed="on">' + (a.on ? "Done" : "Turn on") + '</button>' + (a.on ? '<button type="button" data-ed="off">Turn off</button>' : '<button type="button" data-ed="x">Close</button>') + "</div>" +
				'<p class="tm-ed__hint">The alarm moves as soon as you change the time. Esc = close.</p>';
		}
		el.innerHTML = h; el.hidden = false; edLive(); placeEd();
		var f = el.querySelector("[data-edin], [data-edtime]"); if (f) { try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); } }
		if (!el._w) {
			el._w = 1;
			el.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.matches("[data-edin]")) { e.preventDefault(); edSet(); } else if (e.key === "Enter" && e.target.matches("input[type=text], input[type=time]")) { e.preventDefault(); closeEd(); } });
			el.addEventListener("input", function (e) {
				var o = edNow(); if (!o) return;
				if (e.target.matches("[data-edlabel]")) { (o.t || o.a).label = e.target.value.slice(0, 60); dpKeys = ""; edDone(); }
				else if (e.target.matches("[data-edtime]") && e.target.value) { o.a.time = e.target.value; if (o.a.on) { o.a.at = TM.nextAlarm(o.a.time, new Date()); o.a.snooze = 0; } edDone(); }
			});
			el.addEventListener("change", function (e) { var o = edNow(); if (o && o.a && e.target.matches("[data-eddaily]")) { o.a.daily = e.target.checked; edDone(); } });
		}
	}
	// keep the Adjust box below the Display bar (the bar wraps onto 2 rows in a thin window and used to cover the box's top and its ✕)
	function placeEd() {
		var el = $("tm-dp-ed"); if (!el || el.hidden) return;
		var bar = document.querySelector("#tm-dp .tm-dp__bar"), top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0, avail = Math.max(160, window.innerHeight - top - 16);
		el.style.maxHeight = avail + "px"; el.style.transform = "translateX(-50%)";
		el.style.top = (top + 8 + Math.max(0, (avail - el.offsetHeight) / 2)) + "px";
	}
	window.addEventListener("resize", placeEd);
	function closeEd() { var el = $("tm-dp-ed"); if (el && !el.hidden) { el.hidden = true; el.innerHTML = ""; edKey = ""; return true; } edKey = ""; return false; }
	function edDone() { if (S.timers.length) renderTimers(); if (S.alarms.length) renderAlarms(); updateAwake(); updateTitle(); save(); renderDisplay(); }
	function edTimerSet(t, ms, rel) {
		var now = Date.now(), cur = remaining(t);
		if (rel) ms = cur + ms;
		ms = Math.max(1000, Math.min(ms, 100 * 3600000 - 1000));
		if (t.st === "done") { clearRingFor("t", t.id); t.st = "idle"; }
		if (t.st === "run") { t.end = now + ms; t.total = rel ? Math.max(ms, t.total + (ms - cur)) : ms; }
		else if (t.st === "pause") { t.rem = ms; t.total = rel ? Math.max(ms, t.total + (ms - cur)) : ms; }
		else { t.total = t.rem = ms; }
	}
	function edAlarmShift(a, mins) {
		var hm = (a.time || new Date().toTimeString().slice(0, 5)).split(":"), tot = ((+hm[0] * 60 + +hm[1] + mins) % 1440 + 1440) % 1440;
		a.time = TM.pad(Math.floor(tot / 60)) + ":" + TM.pad(tot % 60);
		if (a.on) { a.at = TM.nextAlarm(a.time, new Date()); a.snooze = 0; }
		var f = document.querySelector("#tm-dp-ed [data-edtime]"); if (f) f.value = a.time;
	}
	function edSet() {
		var o = edNow(), f = document.querySelector("#tm-dp-ed [data-edin]"); if (!o || !o.t || !f) return;
		var ms = TM.parseDuration(f.value); if (ms == null || ms <= 0) { toast("Type a time such as 25, 1:30 or 1h 15m"); f.focus(); return; }
		edTimerSet(o.t, ms, false); f.value = ""; edDone(); toast("Set to " + edFmt(ms));
	}
	function edClick(e) {
		var b = e.target.closest("[data-ed]"); if (!b) return; unlock();
		var o = edNow(), k = b.dataset.ed; if (k === "x") { closeEd(); return; } if (!o) { closeEd(); return; }
		if (o.t) {
			if (k === "n") edTimerSet(o.t, +b.dataset.d, true);
			else if (k === "p") edTimerSet(o.t, +b.dataset.v, false);
			else if (k === "set") { edSet(); return; }
		} else {
			var a = o.a;
			if (k === "n") edAlarmShift(a, +b.dataset.d);
			else if (k === "in") { var d = new Date(Date.now() + (+b.dataset.v) * 60000); a.time = TM.pad(d.getHours()) + ":" + TM.pad(d.getMinutes()); a.on = true; a.snooze = 0; a.at = TM.nextAlarm(a.time, new Date()); var f = document.querySelector("#tm-dp-ed [data-edtime]"); if (f) f.value = a.time; }
			else if (k === "on") { if (!a.on) { if (!a.time) { toast("Pick a time first"); return; } a.on = true; a.snooze = 0; a.at = TM.nextAlarm(a.time, new Date()); } edDone(); closeEd(); return; }
			else if (k === "off") { a.on = false; a.at = 0; a.snooze = 0; clearRingFor("a", a.id); edDone(); closeEd(); return; }
		}
		edDone();
	}
	function edLive() {
		if (!edKey) return; var el = $("tm-dp-ed"); if (!el || el.hidden) return; var o = edNow(); if (!o) { closeEd(); return; }
		var l = el.querySelector("[data-edl]"), v = el.querySelector("[data-edv]"), lt, vt;
		if (o.t) { lt = o.t.st === "run" ? "Time left:" : o.t.st === "pause" ? "Paused at:" : "Starts from:"; vt = edFmt(remaining(o.t)); }
		else { var nx = o.a.on ? alarmNext(o.a) : 0; lt = nx ? "Rings in:" : "Alarm is off"; vt = nx ? TM.human(nx - Date.now()) : ""; }
		if (l.textContent !== lt) l.textContent = lt; if (v.textContent !== vt) v.textContent = vt;
	}
	function dpSelected(items) {
		if (!S.display) return items.filter(function (i) { return i.state === "run" || i.state === "pause" || i.state === "done"; }).map(function (i) { return i.key; }).concat(items.filter(function (i) { return i.state === "idle" && /^[ts]:/.test(i.key); }).map(function (i) { return i.key; }).slice(0, 0));
		return S.display;
	}
	function ensureDisplay() {
		var el = $("tm-dp"); if (el) return el;
		el = document.createElement("div"); el.id = "tm-dp"; el.className = "tm-dp"; el.hidden = true; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Timer display");
		el.innerHTML = '<div class="tm-dp__bar"><span class="tm-dp__hint" id="tm-dp-hint"></span>' + faceSeg(S.dpFace, "data-dpface") + '<button type="button" class="tm-dp__btn tm-dp__snd" data-d="snd" aria-pressed="false"></button><button type="button" class="tm-dp__btn" data-d="pick">Choose timers</button><button type="button" class="tm-dp__btn" data-d="fs">⛶ Full screen</button><button type="button" class="tm-dp__btn" data-d="close">✕ Close</button></div><div class="tm-dp__ring" id="tm-dp-ring" hidden><span></span><span class="tm-dp__rb"></span></div><div class="tm-dp__pick" id="tm-dp-pick" hidden></div><div class="tm-dp__ed" id="tm-dp-ed" hidden role="dialog" aria-label="Adjust"></div><div class="tm-dp__grid" id="tm-dp-grid"></div>';
		document.body.appendChild(el);
		sortable($("tm-dp-grid"), ".tm-dp__tile", function (els) { var ks = []; els.forEach(function (x) { if (x.dataset.k === "alarms") ks = ks.concat((x.dataset.members || "").split(",").filter(Boolean)); else ks.push(x.dataset.k); }); S.display = ks.concat((S.display || []).filter(function (k) { return ks.indexOf(k) < 0; })); dpKeys = ""; save(); renderDisplay(); });
		el.addEventListener("click", function (e) {
			if (!e.target.closest('#tm-dp-pick, [data-d="pick"]')) closePick();   // a click anywhere outside the list closes it
			var rb = e.target.closest("#tm-dp-ring [data-r]"); if (rb) { ringAct(rb.dataset.r); return; }
			var mu = e.target.closest("[data-mute]"); if (mu) { toggleMute(mu.dataset.mute); return; }
			if (e.target.closest("#tm-dp-ed")) { edClick(e); return; }
			var et = e.target.closest("[data-edt]"); if (et) { var tt = et.closest(".tm-dp__tile"); openEd(et.dataset.gc || (tt && tt.dataset.k)); return; }
			var ab = e.target.closest("[data-act]"); if (ab) { var tl = ab.closest(".tm-dp__tile"); if (tl) dpAct(ab.dataset.ak || tl.dataset.k, ab.dataset.act); return; }
			var fb = e.target.closest("[data-dpface]"); if (fb) { setFace(fb.dataset.dpface, true); return; }
			var b = e.target.closest("[data-d]"); if (b) { if (b.dataset.d === "close") closeDisplay(); else if (b.dataset.d === "snd") toggleAllSound(); else if (b.dataset.d === "fs") toggleScreen(); else if (b.dataset.d === "pickclose") closePick(); else if (b.dataset.d === "pick") { var pk = $("tm-dp-pick"); pk.hidden = !pk.hidden; if (!pk.hidden) drawPick(); } return; }
			if (e.target.matches("#tm-dp-pick input[type=checkbox]")) {
				var cur = S.display || dpSelected(dpItems()), k = e.target.dataset.k, i = cur.indexOf(k); cur = cur.slice(); if (e.target.checked && i < 0) cur.push(k); else if (!e.target.checked && i >= 0) cur.splice(i, 1);
				S.display = cur; save(); dpKeys = ""; renderDisplay();
			}
		});
		return el;
	}
	function at12(hm) { if (!hm) return "no time set"; var x = hm.split(":"); return new Date(2000, 0, 1, +x[0], +x[1]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
	// the line after each name in "Choose timers", so six alarms (or timers) can be told apart
	function pickDetail(i) {
		var m = /^([tsae]):(.+)$/.exec(i.key);
		if (m && m[1] === "a") { var a = findAlarm(m[2]); if (!a) return ""; return (a.daily ? "daily" : "once") + (function () { var nx = a.on && a.time ? alarmNext(a) : 0; return nx ? " · rings in " + alarmCd(a, true) : ""; })(); }
		if (m && m[1] === "t") { var t = findTimer(m[2]); if (!t) return ""; var len = t.total > 0 ? plain(t.total, true) : "no time set"; return t.st === "run" || t.st === "pause" ? len + " · " + i.time + " left" + (t.st === "pause" ? " (paused)" : "") : t.st === "done" ? len + " · done" : len; }
		if (m && m[1] === "s") return i.time + (i.state === "run" ? " · running" : i.state === "pause" ? " · paused" : "");
		if (m && m[1] === "e") return i.time;
		return i.kind + " · " + i.time + (i.state === "pause" ? " (paused)" : "");
	}
	// alarms: "Alarm 1 · 12:00 PM" (their label, or the default name, plus the set time) and "Alarm (on)" / "Alarm (off)"
	function pickName(i) {
		var m = /^a:(.+)$/.exec(i.key), a = m && findAlarm(m[1]);
		return a ? i.label + " · " + at12(a.time) : i.label;
	}
	function pickKind(i) {
		var m = /^a:(.+)$/.exec(i.key), a = m && findAlarm(m[1]);
		if (a) return "Alarm (" + (a.on && a.time && alarmNext(a) ? "on" : "off") + ")";
		return (i.kind === "Countdown" || i.kind === "Stopwatch" || i.kind === "Countdown to a date" ? i.kind : (i.key === "po" ? "Pomodoro" : "Interval")) + (i.state === "idle" ? " (not started)" : "");
	}
	function drawPick() {
		var items = dpItems(), sel = dpSelected(items);
		$("tm-dp-pick").innerHTML = '<div class="tm-dp__pt">Choose what the display shows<button type="button" class="tm-dp__px" data-d="pickclose" aria-label="Close this list" title="Close (Esc)">✕</button></div>' + items.map(function (i) { return '<label><input type="checkbox" data-k="' + esc(i.key) + '"' + (sel.indexOf(i.key) >= 0 ? " checked" : "") + '> <span class="tm-dp__pn"><b>' + esc(pickName(i)) + '</b> <span class="tm-dp__pd" data-pd="' + esc(i.key) + '">' + esc(pickDetail(i)) + '</span></span><small>' + esc(pickKind(i)) + "</small></label>"; }).join("");
	}
	function pickLive(items) {
		var pk = $("tm-dp-pick"); if (!pk || pk.hidden) return;
		items.forEach(function (i) { var el = pk.querySelector('[data-pd="' + i.key.replace(/"/g, "") + '"]'); if (el) { var v = pickDetail(i); if (el.textContent !== v) el.textContent = v; } });
	}
	function closePick() { var pk = $("tm-dp-pick"); if (pk && !pk.hidden) { pk.hidden = true; return true; } return false; }
	function dpAlarmGroup(shown) {
		var al = shown.filter(function (i) { return i.kind === "Alarm"; });
		if (al.length < 2) return shown;
		var first = shown.indexOf(al[0]), out = shown.filter(function (i) { return i.kind !== "Alarm"; });
		out.splice(Math.min(first, out.length), 0, { key: "alarms", kind: "AlarmGroup", alarms: al, state: "run", pct: -1 });
		return out;
	}
	function dpGroupFill(tile, g) {
		var now = Date.now(), rows = g.alarms.map(function (i, n) { var a = findAlarm(i.key.slice(2)); return { i: i, a: a, n: n, nx: a && a.on ? alarmNext(a) : 0 }; });
		rows.sort(function (x, y) { return (x.nx ? 0 : 1) - (y.nx ? 0 : 1) || (x.nx - y.nx) || x.n - y.n; });
		var sig = rows.map(function (r) { return r.i.key + (r.nx ? "1" : "0") + r.i.at12; }).join("|");
		if (tile._sig !== sig) {
			tile._sig = sig; var hero = rows[0].nx ? rows[0] : null;
			tile.querySelector("[data-g]").innerHTML = '<div class="tm-dpg__now"><span class="tm-dpg__nl">Now</span> <span data-gnow></span></div>' +
				(hero ? '<div class="tm-dpg__hero"><div class="tm-dp__l">' + esc(hero.i.label) + '</div><div class="tm-dpg__big" data-gc="' + esc(hero.i.key) + '"></div><div class="tm-dp__s">alarm ' + esc(hero.i.at12) + ' · next to ring</div>' + '<div class="tm-dp__ctl">' + ctlBtn(["go", "Turn off"]).replace("<button", '<button data-ak="' + esc(hero.i.key) + '"') + ctlBtn(["edit", "\u270e Change time"]).replace("<button", '<button data-ak="' + esc(hero.i.key) + '"') + '</div></div>' : '<div class="tm-dpg__hero"><div class="tm-dp__l">All alarms are off</div></div>') +
				'<div class="tm-dpg__rows">' + rows.filter(function (r) { return r !== (hero || {}); }).map(function (r) { return '<div class="tm-dpg__row' + (r.nx ? "" : " is-off") + '"><span class="tm-dpg__rl">' + esc(r.i.label) + '</span><span class="tm-dpg__rt">' + esc(r.i.at12) + '</span><span class="tm-dpg__rc" data-gc="' + esc(r.i.key) + '"></span><button type="button" data-act="edit" data-ak="' + esc(r.i.key) + '" title="Change this alarm" aria-label="Change ' + esc(r.i.label) + '">\u270e</button><button type="button" data-act="go" data-ak="' + esc(r.i.key) + '">' + (r.nx ? "Turn off" : "Turn on") + '</button></div>'; }).join("") + '</div>';
			var pk = tile.querySelector(".tm-tabpin"); if (pk) pk.remove();
			if (hero) tile.insertAdjacentHTML("afterbegin", pinBtn(hero.i.key, "tm-tabpin--dp"));
		}
		var bg = tile.querySelector(".tm-dpg__big"); if (bg && !bg.hasAttribute("data-edt")) { bg.setAttribute("data-edt", ""); bg.setAttribute("role", "button"); bg.tabIndex = 0; bg.title = "Click to change this alarm"; }
		tile.querySelector("[data-gnow]").textContent = new Date(now).toLocaleTimeString();
		var gh = tile.querySelector(".tm-dpg__big"); if (gh && S.dpFace !== "digital") dialSet(dialBox(gh), { k: "clk", d: new Date(now), al: rows[0] && rows[0].nx ? rows[0].nx : 0 });
		rows.forEach(function (r) { var el = tile.querySelector('[data-gc="' + r.i.key.replace(/"/g, "") + '"]'); if (el) { var v = r.nx ? alarmCd(r.a, true) : "off"; if (el.textContent !== v) el.textContent = v; } });
	}
	function renderDisplay() {
		if (!dpOpen) return;   // buttons outside the page (phone notification, menu bar) act while the display is closed
		var items = dpItems(), sel = dpSelected(items), picked = sel.map(function (k) { return items.filter(function (i) { return i.key === k; })[0]; }).filter(Boolean);
		picked.forEach(function (i) { if (i.kind === "Alarm") i.at12 = (i.sub.match(/^alarm (.+?) ·/) || [0, ""])[1]; });
		var shown = dpAlarmGroup(picked), keys = shown.map(function (i) { return i.key; }).join(",") + "#" + picked.length;
		var grid = $("tm-dp-grid"), hint = $("tm-dp-hint");
		hint.textContent = shown.length ? "" : "Nothing selected yet: press Choose timers, or start a timer.";
		if (keys !== dpKeys) {   // the set of tiles changed: rebuild
			dpKeys = keys; grid.className = "tm-dp__grid tm-dp__n" + Math.min(shown.length, 9);
			grid.innerHTML = shown.map(function (i) { var grip = shown.length > 1 ? '<button type="button" class="tm-grip" title="Drag to rearrange (or focus and use the arrow keys)" aria-label="Move ' + esc(i.label || "alarms") + ': drag, or use the arrow keys">\u283f</button>' : "";
				if (i.kind === "AlarmGroup") return '<div class="tm-dp__tile tm-dp__group" data-k="alarms" data-members="' + esc(i.alarms.map(function (a) { return a.key; }).join(",")) + '">' + grip + muteBtn(i.alarms.map(function (a) { return a.key; }).join(",")) + '<div data-g></div></div>';
				return '<div class="tm-dp__tile" data-k="' + esc(i.key) + '">' + grip + pinBtn(i.key, "tm-tabpin--dp") + (i.kind === "Stopwatch" ? "" : muteBtn(i.key)) + '<div class="tm-dp__l">' + esc(i.label) + '</div>' + (i.dial ? '<div class="tm-dial" data-dial></div>' : "") + '<div class="tm-dp__t" data-t' + (/^[ta]:/.test(i.key) ? ' data-edt role="button" tabindex="0" title="Click to adjust"' : "") + '></div><div class="tm-dp__t2" data-t2></div><div class="tm-dp__s" data-s></div><div class="tm-dp__b"><i data-b></i></div><div class="tm-dp__ctl" data-ctl></div></div>'; }).join("");
		}
		shown.forEach(function (i) {
			var tile = grid.querySelector('.tm-dp__tile[data-k="' + i.key.replace(/"/g, "") + '"]'); if (!tile) return;
			if (i.kind === "AlarmGroup") { tile.className = "tm-dp__tile tm-dp__group is-run"; tile.dataset.members = i.alarms.map(function (a) { return a.key; }).join(","); var mb = tile.querySelector("[data-mute]"); if (mb) mb.dataset.mute = tile.dataset.members; dpGroupFill(tile, i); return; }
			tile.className = "tm-dp__tile is-" + i.state + (i.phase ? " ph-" + i.phase : "") + (i.kind === "Alarm" ? " is-clock" : "") + (i.dial ? "" : " no-dial");
			if (i.dial && S.dpFace !== "digital") dialSet(tile.querySelector("[data-dial]"), i.dial);
			tile.querySelector("[data-t]").textContent = i.time; var t2 = tile.querySelector("[data-t2]"); t2.hidden = !i.time2; if (t2.textContent !== (i.time2 || "")) t2.textContent = i.time2 || ""; tile.classList.toggle("has-t2", !!i.time2); tile.querySelector("[data-s]").textContent = i.sub || i.kind + (i.state === "pause" ? " · paused" : i.state === "done" ? " · done" : "");
			var cl = tile.querySelector("[data-ctl]"), ch = dpCtl(i.key); if (cl._h !== ch) { cl._h = ch; cl.innerHTML = ch; }
				var b = tile.querySelector(".tm-dp__b"); b.style.visibility = i.pct >= 0 ? "visible" : "hidden"; tile.querySelector("[data-b]").style.width = Math.max(0, Math.min(100, i.pct)).toFixed(1) + "%";
		});
		paintMute(); pickLive(items); edLive();
	}
	function openDisplay() {
		var el = ensureDisplay(); dpOpen = true; dpKeys = ""; el.hidden = false; $("tm-dp-pick").hidden = true; document.body.classList.add("tm-dp-on");
		if (!S.display) { var items = dpItems(), act = dpSelected(items); if (!act.length) { S.display = items.filter(function (i) { return /^[tsp]/.test(i.key) && i.key !== "iv" && i.key !== "po"; }).map(function (i) { return i.key; }); } }
		applyFace(); renderDisplay(); drawRing(); updateDpFs(); if (S.fs === "screen") enterScreen();
		updateAwake();
	}
	function closeDisplay() { closeEd(); dpOpen = false; var el = $("tm-dp"); if (el) el.hidden = true; document.body.classList.remove("tm-dp-on"); leaveScreen(); updateAwake(); }
	document.addEventListener("keydown", function (e) { if (dpOpen && (e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("[data-edt]")) { e.preventDefault(); e.stopImmediatePropagation(); var et = e.target.closest("[data-edt]"), tt = et.closest(".tm-dp__tile"); openEd(et.dataset.gc || (tt && tt.dataset.k)); return; } });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && dpOpen) { if (!closeEd() && !closePick()) closeDisplay(); } else if (e.key === "Escape" && document.querySelector(".tm-fs")) toggleFull(document.querySelector(".tm-fs")); else if (e.key === "Escape" && winOn && !inScreen()) setWin(false); else if ((e.key === "d" || e.key === "D") && !/^(input|textarea|select)$/i.test(e.target.tagName || "") && !e.ctrlKey && !e.metaKey && !e.altKey) { dpOpen ? closeDisplay() : openDisplay(); } });

	/* ---------- full screen ---------- */
	function inScreen() { return !!document.fullscreenElement; }
	function enterScreen() { try { var r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
	function leaveScreen() { if (document.fullscreenElement && document.exitFullscreen) { try { document.exitFullscreen(); } catch (e) {} } }
	function toggleScreen() { if (inScreen()) { S.fs = "win"; leaveScreen(); } else { S.fs = "screen"; enterScreen(); } save(); drawFsBar(); updateDpFs(); }
	function updateDpFs() { var b = document.querySelector('#tm-dp [data-d="fs"]'); if (b) b.textContent = inScreen() ? "⛶ Exit full screen" : "⛶ Full screen"; }
	function drawFsBar() {
		var any = document.querySelector(".tm-fs"), bar = $("tm-fsbar");
		if (!any) { if (bar) bar.remove(); return; }
		if (!bar) {
			bar = document.createElement("div"); bar.id = "tm-fsbar"; bar.className = "tm-fsbar"; bar.innerHTML = '<button type="button" data-f="screen"></button><button type="button" data-f="close">✕ Close</button>';
			bar.onclick = function (e) { var x = e.target.closest("button"); if (!x) return; if (x.dataset.f === "screen") toggleScreen(); else { var c = document.querySelector(".tm-fs"); if (c) toggleFull(c); } };
			document.body.appendChild(bar);
		}
		bar.firstChild.textContent = inScreen() ? "⛶ Exit full screen" : "⛶ Full screen";
	}
	// fills the browser window; the bar's "Full screen" button (remembered) also asks the browser for real full screen
	function toggleFull(el) {
		var on = !el.classList.contains("tm-fs"); document.querySelectorAll(".tm-fs").forEach(function (x) { x.classList.remove("tm-fs"); });
		if (on) { el.classList.add("tm-fs"); if (S.fs === "screen") enterScreen(); } else leaveScreen();
		drawFsBar(); renderTimers(); renderSw();
	}
	document.addEventListener("fullscreenchange", function () { drawFsBar(); updateDpFs(); });

	/* ---------- settings ---------- */
	function fillSettings() { $("tm-sound").value = S.sound; $("tm-repeat").value = String(S.repeat); $("tm-vol").value = S.vol; $("tm-opt-title").checked = S.optTitle; $("tm-opt-awake").checked = S.optAwake; $("tm-opt-notify").checked = S.optNotify; $("tm-opt-tenths").checked = S.optTenths; $("tm-opt-speak").checked = S.optSpeak; $("tm-opt-speakall").checked = S.optSpeakAll; $("tm-opt-leave").checked = S.optLeave; $("tm-opt-headtimes").checked = S.headTimes; $("tm-voicef").hidden = !SAY || !S.optSpeak; applyFace(); }
	$("tm-sound").onchange = function () { S.sound = this.value; save(); if (typeof testT !== "undefined" && testT) { stopSound(); testDone(); } };
	$("tm-repeat").onchange = function () { S.repeat = +this.value; save(); };
			$("tm-vol").oninput = function () { S.vol = +this.value; save(); };
	var testT = 0;
	function testDone() { clearTimeout(testT); testT = 0; $("tm-test").textContent = "▶ Test sound"; }
	$("tm-test").onclick = function () {
		if (testT) { stopSound(); testDone(); return; }
		stopSound(); unlock(); if (S.sound === "off") { toast("Sound is set to Silent"); return; }
		var ms = playOnce(S.sound); if (!ms) return; $("tm-test").textContent = "■ Stop"; testT = setTimeout(testDone, ms);
	};
	$("tm-opt-compact").onchange = function () { setCompact(this.checked); };
	$("tm-opt-headtimes").onchange = function () { S.headTimes = this.checked; save(); tick(); };
	$("tm-face-sel").onchange = function () { setFace(this.value); };
	$("tm-dpface-sel").onchange = function () { setFace(this.value, true); };
	$("tm-opt-title").onchange = function () { S.optTitle = this.checked; updateTitle(); save(); refreshPins(); };
	function refreshPins() {
		[].forEach.call(document.querySelectorAll("[data-pinslot]"), function (sl) { if (!sl.firstChild) sl.innerHTML = pinBtn(sl.dataset.pinslot); });
		[].forEach.call(document.querySelectorAll("[data-tabpin]"), function (b) { var on = S.optTitle && S.titleSrc === b.dataset.tabpin; b.setAttribute("aria-pressed", String(on)); b.title = on ? "Showing in the browser tab. Click to go back to automatic." : "Show this one in the browser tab"; b.innerHTML = PIN_SVG + (on ? "<b>✓</b>" : ""); });
	}
	function pickTitle(v) { S.titleSrc = v; try { sessionStorage.setItem(KEY + ":tab", v); } catch (e) {} lastTitle = ""; updateTitle(); save(); if ($("tm-timers")) renderTimers(); if ($("tm-sws")) renderSw(); if ($("tm-alarms")) renderAlarms(); dpKeys = ""; if (dpOpen) renderDisplay(); refreshPins(); }
	document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-tabpin]"); if (!b) return; e.stopPropagation(); var k = b.dataset.tabpin, on = S.optTitle && S.titleSrc === k; if (!S.optTitle) { S.optTitle = true; $("tm-opt-title").checked = true; } pickTitle(on ? "auto" : k); toast(on ? "Browser tab: automatic" : "Showing this one in the browser tab"); }, true);
	$("tm-opt-awake").onchange = function () { S.optAwake = this.checked; updateAwake(); save(); };
	$("tm-opt-tenths").onchange = function () { S.optTenths = this.checked; save(); };
	$("tm-opt-speak").onchange = function () { S.optSpeak = this.checked; $("tm-voicef").hidden = !SAY || !S.optSpeak; save(); };
	$("tm-opt-speakall").onchange = function () { S.optSpeakAll = this.checked; save(); };
	$("tm-opt-leave").onchange = function () { S.optLeave = this.checked; save(); };
	if (SAY) SAY.voiceSelect($("tm-voice"), S.voice, function (v) { S.voice = v; save(); });
	else { ["tm-opt-speak", "tm-opt-speakall"].forEach(function (id) { var b = $(id); b.disabled = true; b.parentNode.title = "This browser cannot speak"; }); }
	/* something that will ring if the tab stays open: a running countdown, an alarm that is on, a running Pomodoro or interval workout */
	function armed() { return S.timers.some(function (t) { return t.st === "run"; }) || S.alarms.some(function (a) { return a.on; }) || S.po.st === "run" || S.iv.st === "run"; }
	if (window.MESSay) {
		window.MESSay.armNote($("tm-arm"), armed);
		window.MESSay.leaveGuard(function () { return S.optLeave && armed(); });
	}
	$("tm-opt-notify").onchange = function () {
		var box = this; S.optNotify = box.checked;
		if (box.checked) {
			if (!("Notification" in window)) { toast("This browser does not support notifications"); box.checked = S.optNotify = false; }
			else if (Notification.permission === "denied") { toast("Notifications are blocked for this site in your browser settings"); box.checked = S.optNotify = false; }
			else if (Notification.permission !== "granted") Notification.requestPermission().then(function (p) { if (p !== "granted") { box.checked = S.optNotify = false; toast("Notifications were not allowed"); } save(); });
		}
		save();
	};

	/* ---------- screen awake / tab title ---------- */
	var lock = null, lockAsked = false;
	function anyRunning() { return S.sws.some(function (w) { return w.st === "run"; }) || S.po.st === "run" || S.iv.st === "run" || S.timers.some(function (t) { return t.st === "run"; }); }
	function updateAwake() {
		if (!("wakeLock" in navigator)) return;
		var want = !away && (dpOpen || (S.optAwake && anyRunning()));
		if (want && !lock && !lockAsked) { lockAsked = true; navigator.wakeLock.request("screen").then(function (l) { lockAsked = false; lock = l; l.addEventListener("release", function () { if (lock === l) lock = null; }); updateAwake(); }, function () { lockAsked = false; }); }
		else if (!want && lock) { var old = lock; lock = null; old.release().catch(function () {}); }
	}
	var away = false;   // the desktop app: its window is closed or minimised while the timers go on
	document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { lock = null; updateAwake(); } });
	var lastTitle = "";
	function titleFor(key) {
		var m = /^([tsa]):(.+)$/.exec(key), now = Date.now();
		if (m && m[1] === "t") { var t = findTimer(m[2]); return t ? TM.clock(remaining(t), true) + (t.label ? " " + t.label : "") + " | Timer" : null; }
		if (m && m[1] === "s") { var w = findSw(m[2]); return w ? TM.clock(swElapsed(w), false) + (w.label ? " " + w.label : "") + " | Stopwatch" : null; }
		if (m && m[1] === "a") { var a = findAlarm(m[2]); if (!a) return null; var c = alarmCd(a, true); return (c || a.time || "") + (a.label ? " " + a.label : "") + " | Alarm" + (c ? "" : " off"); }
		if (key === "po") return TM.clock(poRemaining(), true) + " " + (S.po.label || PO_LABEL[S.po.phase]) + " | Pomodoro";
		if (key === "iv") { var at = TM.itvAt(ivPlan(), ivElapsed()); return at.done ? null : TM.clock(at.left, true) + " " + (at.seg.phase === "work" ? "WORK" : at.seg.phase === "rest" ? "REST" : "Get ready") + (S.iv.label ? " " + S.iv.label : "") + " | Interval"; }
		if (m && m[1] === "e") return null;
		return null;
	}
	function titleNow() {
		var t = "";
		var picked = S.titleSrc !== "auto" ? titleFor(S.titleSrc) : null;
		if (picked) t = picked;
		else {
			var runs = S.timers.filter(function (x) { return x.st === "run"; }).sort(function (a, b) { return a.end - b.end; }), cands = [];
			if (runs.length) cands.push([remaining(runs[0]), TM.clock(remaining(runs[0]), true) + (runs[0].label ? " " + runs[0].label : "") + " | Timer"]);
			if (S.po.st === "run") cands.push([poRemaining(), TM.clock(poRemaining(), true) + " " + (S.po.label || PO_LABEL[S.po.phase]) + " | Pomodoro"]);
			if (S.iv.st === "run") { var at = TM.itvAt(ivPlan(), ivElapsed()); if (!at.done) cands.push([at.left, TM.clock(at.left, true) + " " + (at.seg.phase === "work" ? "WORK" : at.seg.phase === "rest" ? "REST" : "Get ready") + (S.iv.label ? " " + S.iv.label : "") + " | Interval"]); }
			cands.sort(function (a, b) { return a[0] - b[0]; });
			if (cands.length) t = cands[0][1]; else { var rw = S.sws.filter(function (w) { return w.st === "run"; })[0]; if (rw) t = TM.clock(swElapsed(rw), false) + (rw.label ? " " + rw.label : "") + " | Stopwatch"; }
		}
		return t;
	}
	function updateTitle() {
		if (ringing.length) return; var t = (S.optTitle && titleNow()) || BASE_TITLE;
		if (t !== lastTitle) { document.title = t; lastTitle = t; }
	}

	function paintDials(now) {
		if (visible.indexOf("cd") >= 0) [].forEach.call(document.querySelectorAll("#tm-timers .tm-timer"), function (card) { var t = findTimer(card.dataset.id); if (t) dialSet(dialBox(card.querySelector("[data-face]")), { k: "cd", f: t.total > 0 ? remaining(t) / t.total : 0, el: t.total - remaining(t), st: t.st }); });
		if (visible.indexOf("sw") >= 0) [].forEach.call(document.querySelectorAll("#tm-sws .tm-swc"), function (card) { var w = findSw(card.dataset.id); if (w) dialSet(dialBox(card.querySelector("[data-face]")), { k: "sw", ms: swElapsed(w), st: w.st }); });
		if (visible.indexOf("al") >= 0 && $("tm-al-now")) { var nx = 0; S.alarms.forEach(function (a) { var n = a.on && alarmNext(a); if (n && (!nx || n < nx)) nx = n; }); dialSet(dialBox($("tm-al-now")), { k: "clk", d: new Date(now), al: nx }); }
		if (visible.indexOf("po") >= 0 && $("tm-po-face")) { var p = S.po, L = poLen(p.phase), r = poRemaining(); dialSet(dialBox($("tm-po-face")), { k: "cd", f: L ? r / L : 0, el: L - r, st: p.st, ph: p.phase === "focus" ? "" : "brk" }); }
		if (visible.indexOf("iv") >= 0 && $("tm-iv-face")) { var v = S.iv, at = TM.itvAt(ivPlan(), ivElapsed()), idle = v.st === "idle" && !v.base; dialSet(dialBox($("tm-iv-face")), { k: "cd", f: at.done ? 0 : idle ? 1 : at.left / at.seg.ms, el: at.done || idle ? 0 : at.into, st: v.st, ph: !at.done && !idle ? at.seg.phase : "" }); }
	}
	/* times on a collapsed panel's bar (what is running or paused inside it), so a folded timer still shows its time */
	function headTimes(v, now) {
		var o = [], p2 = TM.pad;
		if (v === "cd") S.timers.forEach(function (t) { if (t.st === "run" || t.st === "pause" || t.st === "done") o.push((t.st === "pause" ? "❚❚ " : "") + (t.st === "done" ? "0:00" : TM.clock(remaining(t), true, false))); });
		else if (v === "sw") S.sws.forEach(function (w) { if (w.st !== "idle") { var q = TM.parts(swElapsed(w), false); o.push((w.st === "pause" ? "❚❚ " : "") + (q.h ? q.h + ":" + p2(q.m) : p2(q.m)) + ":" + p2(q.s)); } });
		else if (v === "al") S.alarms.forEach(function (a) { var c = a.on && alarmNext(a) ? alarmCd(a, true) : ""; if (c) o.push("⏰ " + c); });
		else if (v === "po") { var p = S.po; if (p.st !== "idle") o.push((p.st === "pause" ? "❚❚ " : "") + TM.clock(poRemaining(), true, false)); }
		else if (v === "iv") { var iv = S.iv; if (iv.st !== "idle") { var at = TM.itvAt(ivPlan(), ivElapsed()); o.push((iv.st === "pause" ? "❚❚ " : "") + (at.done ? "done" : TM.clock(at.left, true, false))); } }
		else if (v === "ev") S.ev.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (e) { var d = TM.dhms(e.at - now); if (!d.past) o.push((d.d ? d.d + "d " : "") + p2(d.h) + ":" + p2(d.m) + ":" + p2(d.s)); });
		return o.length > 3 ? o.slice(0, 3).join(" · ") + " +" + (o.length - 3) : o.join(" · ");
	}
	function paintHeadTimes(now) {
		[].forEach.call(document.querySelectorAll(".tm-sec"), function (sec) {
			var el = sec.querySelector("[data-ht]"); if (!el) return;
			var t = S.headTimes && sec.classList.contains("is-collapsed") ? headTimes(sec.dataset.v, now) : "";
			if (el.textContent !== t) el.textContent = t; el.hidden = !t;
		});
	}
	/* ---------- the tick ---------- */
	var cache = {};
	function tick() {
		var now = Date.now(), changed = false;
		S.timers.forEach(function (t) { if (t.st === "run" && t.end <= now) { t.st = "done"; t.rem = 0; changed = true; ring({ type: "t", id: t.id }, (t.label || "Timer") + " is done", sayFor(t, "Timer")); renderTimers(); } });
		S.alarms.forEach(function (a) {
			if (!a.on) return; var next = alarmNext(a);
			if (next && next <= now) {
				ring({ type: "a", id: a.id }, (a.label || "Alarm") + " · " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), sayFor(a, "Alarm")); changed = true;
				if (a.snooze && a.snooze <= now) { a.snooze = 0; if (!a.daily && a.at <= now) { a.on = false; a.at = 0; } }
				else if (a.daily) a.at = TM.nextAlarm(a.time, new Date(now + 1000)); else { a.on = false; a.at = 0; }
				renderAlarms();
			}
		});
		var p = S.po;
		if (p.st === "run" && p.end <= now) {
			var wasFocus = p.phase === "focus"; if (wasFocus) { if (p.day !== today()) { p.day = today(); p.done = 0; } p.done++; }
			var n = TM.pomoNext(p.phase, p.round, p.rounds); ring({ type: "p" }, (p.label ? p.label + ": " : "") + (wasFocus ? "Focus session done: time for a " + (n.phase === "long" ? "long" : "short") + " break" : "Break over: back to focus"));
			poSetPhase(n.phase, n.round, p.auto); changed = true;
		}
		var v = S.iv;
		if (v.st === "run") {
			var at = TM.itvAt(ivPlan(), ivElapsed());
			if (at.done) { v.st = "idle"; v.base = TM.itvTotal(ivPlan()); ring({ type: "i" }, (v.label ? v.label + ": " : "") + "Workout complete: " + v.rounds + " rounds done"); renderIv(); changed = true; }
			else {
				if (at.idx !== ivLast) { if (ivLast !== -1 || at.into < 1000) if (!isMuted("iv")) cue(at.seg.phase === "work" ? 988 : at.seg.phase === "rest" ? 523 : 698, 0.35); ivLast = at.idx; ivSec = -1; }
				var sec = Math.ceil(at.left / 1000); if (sec <= 3 && sec >= 1 && sec !== ivSec) { ivSec = sec; if (!isMuted("iv")) cue(784, 0.12); }
			}
		}
		if (changed) { updateAwake(); save(); }
		var f;
		if (visible.indexOf("cd") >= 0) [].forEach.call(document.querySelectorAll("#tm-timers .tm-timer"), function (card) {
			var t = findTimer(card.dataset.id); if (!t) return; f = faceText(t) + "|" + barPct(t);
			if (cache[t.id] !== f) { cache[t.id] = f; card.querySelector("[data-face]").innerHTML = faceText(t); card.querySelector("[data-bar]").style.width = barPct(t) + "%"; }
		});
		if (visible.indexOf("sw") >= 0) [].forEach.call(document.querySelectorAll("#tm-sws .tm-swc"), function (card) { var w = findSw(card.dataset.id); if (w && w.st === "run") card.querySelector("[data-face]").innerHTML = swText(w); });
		if (visible.indexOf("al") >= 0) { alarmCds(); var nw = new Date().toLocaleTimeString(); if (cache.al !== nw) { cache.al = nw; $("tm-al-now").textContent = nw; [].forEach.call(document.querySelectorAll("#tm-alarms .tm-alarm"), function (row) { var a = findAlarm(row.dataset.id); if (a) row.querySelector("[data-st]").textContent = alarmStatus(a); }); } [].forEach.call(document.querySelectorAll("#tm-alarms .tm-alarm"), function (row) { var a = findAlarm(row.dataset.id), c = a && alarmCd(a), el = row.querySelector("[data-cd]"); if (el) { el.hidden = !c; if (c && el.textContent !== c) el.textContent = c; } }); }
		if (visible.indexOf("po") >= 0 && p.st === "run") poFace();
		if (visible.indexOf("iv") >= 0 && v.st === "run") ivFace();
		if (visible.indexOf("ev") >= 0) { var sk = Math.floor(now / 1000); if (cache.ev !== sk) { cache.ev = sk; [].forEach.call(document.querySelectorAll("#tm-events .tm-event"), function (card) { var e = S.ev.filter(function (x) { return x.id === card.dataset.id; })[0]; if (e) { var pp = TM.dhms(e.at - now); card.classList.toggle("is-past", pp.past); card.querySelector("[data-evface]").innerHTML = evFace(pp); } }); } }
		if (S.face !== "digital") paintDials(now);
		paintHeadTimes(now);
		if (dpOpen) renderDisplay();
		updateTitle();
	}

	/* ---------- keys ---------- */
	document.addEventListener("keydown", function (e) {
		var tag = (e.target.tagName || "").toLowerCase(); if (/^(input|textarea|select|button)$/.test(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === " ") {
			var b; if (visible[0] === "cd" || !SOLO) b = document.querySelector("#tm-timers .tm-timer [data-a=go], #tm-timers .tm-timer [data-a=pause]");
			if (visible.indexOf("sw") >= 0 && (SOLO || !b)) b = document.querySelector("#tm-sws .tm-swc [data-a=go]") || b;
			if (SOLO) b = { po: $("tm-po-go"), iv: $("tm-iv-go") }[visible[0]] || b;
			if (b) { e.preventDefault(); b.click(); }
		} else if ((e.key === "l" || e.key === "L") && $("tm-sws")) { var lb = document.querySelector("#tm-sws .tm-swc.is-running [data-a=lap]"); if (lb) lb.click(); }
		else if (e.key === "w" || e.key === "W") setWin(!winOn);
		else if ((e.key === "m" || e.key === "M") && winOn) setBar(!S.nobar);
		else if (e.key === "+" || e.key === "=") setZoom(S.zoom * 1.1);
		else if (e.key === "-" || e.key === "_") setZoom(S.zoom / 1.1);
		else if (e.key === "0") setZoom(1);
		else if (e.key === "f" || e.key === "F") { var first = document.querySelector(SOLO ? ".tm-timer, .tm-sec__b" : ".tm-timer"); if (first) toggleFull(first); }
	});

	/* the phone app (timer-app/native.js) applies changes made with its notification buttons (Pause, Cancel, Sound...); the desktop app
	   (desktop-shell/apps/timer/page.js) shows the times in the menu bar / tray and in its small window, and its buttons there end up here */
	window.MESTimerHook = {
		apply: function (fn) { fn(S); renderAll(); updateAwake(); updateTitle(); save(); if (dpOpen) renderDisplay(); },
		state: function () { return S; }, items: dpItems, act: dpAct, title: titleNow, alarmNext: alarmNext, stopSound: stopSound,
		ringing: function () { return ringing.map(function (r) { return { type: r.type, id: r.id, msg: r.msg, say: r.say }; }); }, ringAct: ringAct,
		start: function (ms, label) {   // a new countdown: the first unused one, else one more, else the one that ended first
			var t = S.timers.filter(function (x) { return x.st === "idle" && !x.label; })[0] || (S.timers.length < 8 ? (S.timers.push(newTimer(ms)), S.timers[S.timers.length - 1]) : S.timers.filter(function (x) { return x.st === "done" || x.st === "idle"; })[0]);
			if (!t) { toast("All eight timers are in use"); return false; }
			clearRingFor("t", t.id); t.total = t.rem = ms; if (label) t.label = label; t.st = "run"; t.end = Date.now() + ms; if (S.show.indexOf("cd") < 0 && CUSTOM) { S.show.push("cd"); buildPanels(); } else renderTimers(); updateAwake(); updateTitle(); save(); if (dpOpen) renderDisplay(); return true;
		},
		show: function (v, only) { if (!CUSTOM || !PANELS[v]) return; if (only) S.show = [v]; else if (S.show.indexOf(v) < 0) S.show.push(v); else if (S.show.length > 1) S.show.splice(S.show.indexOf(v), 1); S.collapsed[v] = false; save(); buildPanels(); },
		visible: function () { return visible.slice(); }, display: function () { if (dpOpen) closeDisplay(); else openDisplay(); }, zoom: function (z) { setZoom(z ? S.zoom * z : 1); }, away: function (on) { away = on; updateAwake(); }
	};

	/* ---------- init ---------- */
	load(); applyCompact(); try { S.titleSrc = (sessionStorage.getItem(KEY + ":tab") || "auto").slice(0, 40); } catch (e) {} fillSettings();
	var q = new URLSearchParams(location.search);
	if (SOLO && $("tm-onmain")) {
		var v0 = PAGE_VIEWS[0], ob = $("tm-onmain-box"); $("tm-onmain").hidden = false; ob.checked = S.show.indexOf(v0) >= 0;
		$("tm-onmain-txt").innerHTML = "Also show this on the <a href=\"/timer\">All Timers page</a>, together with your other timers (they share the same saved timers)";
		ob.onchange = function () { var i = S.show.indexOf(v0); if (ob.checked && i < 0) S.show.push(v0); else if (!ob.checked && i >= 0) S.show.splice(i, 1); save(); toast(ob.checked ? "It will show on the All Timers page" : "Removed from the All Timers page"); };
	}
	if (CUSTOM && q.get("show")) { var sh = q.get("show").split(",").filter(function (v) { return PANELS[v]; }); if (sh.length) S.show = sh; }
	buildPanels();
	if (q.get("t") && $("tm-timers")) {
		var ms = TM.parseDuration(q.get("t"));
		if (ms) { var t0 = S.timers[0].st === "idle" ? S.timers[0] : (S.timers.push(newTimer(ms)), S.timers[S.timers.length - 1]); t0.total = t0.rem = ms; t0.label = (q.get("label") || "").slice(0, 60); if (q.get("start") === "1") { t0.st = "run"; t0.end = Date.now() + ms; } renderTimers(); }
	}
	if (q.get("date") && $("tm-events")) { var at = TM.parseDateTime(q.get("date"), q.get("time") || ""); if (at && !S.ev.some(function (x) { return x.at === at && x.name === (q.get("name") || ""); })) { S.ev.push({ id: uid(), name: (q.get("name") || "").slice(0, 60), at: at }); renderEvents(); } }
	/* drop the timer's own settings from the address bar, but leave ad / campaign tags (gclid, utm_*...): track.js reads them and removes them itself */
	if (q.toString()) {
		var keep = new URLSearchParams();
		q.forEach(function (v, k) { if (/^(gclid|gbraid|wbraid|gad_source|gad_campaignid|msclkid|fbclid)$/i.test(k) || /^utm_/i.test(k)) keep.append(k, v); });
		var ks = keep.toString();
		history.replaceState(null, "", location.pathname + (ks ? "?" + ks : "") + location.hash);
	}
	if (S.win || q.get("window") === "1") setWin(true);
	save(); updateAwake();
	if (q.get("display") === "1") setTimeout(function () { try { openDisplay(); } catch (e) {} }, 300);
	if (missed.length) { var box = $("tm-ring"); box.hidden = false; $("tm-ring-msg").textContent = "While this page was closed: " + missed.join("; ") + "."; $("tm-ring-btns").innerHTML = '<button type="button" data-r="stop">OK</button>'; ringing = []; box.style.animation = "none"; }
	setInterval(tick, 100); tick();
})();
