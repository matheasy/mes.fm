/* MES Plant Care: the pure logic (window.MESPlants). No page, no clock: every function gets the date it needs. Tested by plants-tests.js. */
(function (root) {
	"use strict";
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	/* ---------- days: local calendar days as "YYYY-MM-DD" ---------- */
	function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
	function num(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ""); if (!m) return NaN; var t = Date.UTC(+m[1], m[2] - 1, +m[3]); return new Date(t).toISOString().slice(0, 10) === s ? t / 864e5 : NaN; }
	function addDays(s, n) { return new Date((num(s) + Math.round(n)) * 864e5).toISOString().slice(0, 10); }
	function diff(a, b) { return num(b) - num(a); }   // days from a to b
	function resting(day, south) { var m = +day.slice(5, 7); return south ? m >= 5 && m <= 8 : m >= 11 || m <= 2; }   // the dark third of the year

	/* ---------- how many days until the soil is worth a look ----------
	   A first guess by MES from how dry the plant likes its soil; it then learns from what the person finds (k). */
	var CLASS = {
		bog: { d: 2, win: 1.3, look: "The soil should still be wet.", word: "always wet" },
		moist: { d: 4, win: 1.4, look: "Water when the surface just starts to dry.", word: "always lightly moist" },
		top: { d: 7, win: 1.6, look: "Water when the top inch is dry.", word: "top inch dry" },
		half: { d: 8, win: 1.6, look: "Water when the top quarter to third is dry.", word: "top third dry" },
		dry: { d: 11, win: 1.8, look: "Water when it is dry two inches down.", word: "mostly dry" },
		bone: { d: 16, win: 2.2, look: "Water only when it is dry all the way down.", word: "completely dry" },
		air: { d: 7, win: 1, look: "Dunk or rinse the whole plant, then shake it off.", word: "no soil" }
	};
	var POT = { s: 0.75, m: 1, l: 1.3 }, LIGHT = { 1: 1.35, 2: 1.15, 3: 1, 4: 0.85 }, KMIN = 0.35, KMAX = 3.5;
	function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
	function baseDays(sp, my, day, south) {
		var c = CLASS[(sp && sp.w) || my.w || "top"] || CLASS.top, rest = resting(day, south), dy = sp && sp.dy;
		if (sp && sp.grow === "w") rest = !rest;
		var given = dy ? dy[rest ? 1 : 0] : 0, d = given || c.d * (rest ? c.win : 1);
		return (given ? 1 : POT[my.pot] || 1) * (given ? 1 : LIGHT[my.light] || 1) * d;
	}
	function interval(sp, my, day, south) { return clamp(Math.round(baseDays(sp, my, day, south) * (my.k || 1)), 1, 120); }

	/* ---------- the plant's diary ----------
	   my.log = [{ d: day, a: "water" | "wet", s: "ok" | "dry" | "", k: the factor before this entry }], oldest first */
	function lastWater(my) { for (var i = (my.log || []).length - 1; i >= 0; i--) if (my.log[i].a === "water") return my.log[i].d; return ""; }
	function lastWet(my) { var l = my.log || [], e = l[l.length - 1]; return e && e.a === "wet" ? e.d : ""; }
	function snooze(iv) { return clamp(Math.round(iv * 0.25), 1, 10); }
	function next(sp, my, today, south) {
		var w = lastWater(my), wet = lastWet(my);
		if (!w && !wet) return today;
		var d = w ? addDays(w, interval(sp, my, w, south)) : today;
		if (wet) { var n = addDays(wet, snooze(interval(sp, my, wet, south))); if (!w || diff(d, n) > 0) d = n; }
		return d;
	}
	function status(sp, my, today, south) {
		var n = next(sp, my, today, south), left = diff(today, n), w = lastWater(my), iv = interval(sp, my, w || today, south);
		return { next: n, left: left, due: left <= 0, late: left < 0 ? -left : 0, since: w ? diff(w, today) : null, every: iv, part: w ? clamp(1 - left / iv, 0, 1) : 1 };
	}
	/* the person looked: "wet" (don't water yet), "ok" (just right, watered) or "dry" (too dry, watered) or "" (watered, said nothing) */
	function record(sp, my, what, day, south) {
		var w = lastWater(my), k = my.k || 1, e = { d: day, a: what === "wet" ? "wet" : "water", s: what === "wet" ? "" : what || "", k: k }, k2 = k;
		if (w && diff(w, day) > 0) {
			var el = diff(w, day), base = baseDays(sp, my, w, south), cur = base * k;
			if (what === "wet") k2 = Math.max(cur, el) * 1.2 / base;                                 // still wet after el days: the gap is longer
			else if (what === "dry") { if (el <= cur * 1.25) k2 = Math.min(cur, el) * 0.8 / base; }   // too dry although not forgotten: the gap is shorter
			else if (what === "ok" && el > cur * 0.5 && el < cur * 2) k2 = (cur + el) / 2 / base;     // just right: meet in the middle
			k2 = clamp(k2, KMIN, KMAX);
		}
		var o = copy(my); o.log = (my.log || []).concat([e]).slice(-200); o.k = Math.round(k2 * 1000) / 1000; return o;
	}
	function undo(my) { var l = my.log || []; if (!l.length) return my; var o = copy(my), e = l[l.length - 1]; o.log = l.slice(0, -1); o.k = e.k || 1; return o; }
	function copy(o) { var r = {}; for (var k in o) r[k] = o[k]; return r; }

	/* ---------- calendar file: one repeating all-year "check the soil" per plant ---------- */
	function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
	function fold(line) { var out = [], s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = " " + s.slice(74); } out.push(s); return out.join("\r\n"); }
	/* list = [{ id, title, note, day, every }], at = "09:00" (floating: the phone's own time) */
	function ics(list, at, stamp) {
		var t = (at || "09:00").replace(":", "") + "00", L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MES//Plant Care//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
		list.forEach(function (e) {
			L.push("BEGIN:VEVENT", "UID:mes-plant-" + e.id + "@mes.fm", "DTSTAMP:" + stamp, "DTSTART:" + e.day.replace(/-/g, "") + "T" + t, "DURATION:PT10M");
			if (e.every) L.push("RRULE:FREQ=DAILY;INTERVAL=" + e.every);
			L.push("SUMMARY:" + esc(e.title), "DESCRIPTION:" + esc(e.note), "URL:https://mes.fm/plants", "TRANSP:TRANSPARENT",
				"BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(e.title), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
		});
		L.push("END:VCALENDAR"); return L.map(fold).join("\r\n") + "\r\n";
	}

	/* ---------- what is wrong ---------- */
	var TAPPY = { "spider-plant": 1, "dragon-tree": 1, "corn-plant": 1, "lucky-bamboo": 1, "calathea-orbifolia": 1, "peacock-plant": 1, "prayer-plant": 1 };   // their pages name tap water or fluoride
	function rank(D, picked, answers, sp) {
		var sc = {}, hits = {};
		D.SYMPTOMS.forEach(function (s) { if (picked.indexOf(s.id) >= 0) s.c.forEach(function (c) { sc[c[0]] = (sc[c[0]] || 0) + c[1]; hits[c[0]] = (hits[c[0]] || 0) + 1; }); });
		function add(id, n) { if (id in sc) sc[id] += n; }
		D.QUESTIONS.forEach(function (q) { q.o.forEach(function (o) { if (answers && answers[q.id] === o[0]) for (var k in o[2]) add(k, o[2][k]); }); });
		if (sp) {
			add("tap", TAPPY[sp.id] ? 3 : -2);
			if (sp.w === "bone" || sp.w === "dry") { add("wet", 2); add("rot", 1); add("dry", -1); }
			if (sp.w === "moist" || sp.w === "bog") add("dry", 2);
			if (sp.h === 1) add("air", -5); if (sp.h === 3) add("air", 2);
			if (sp.l[1] === 4) add("sun", -2); if (sp.l[1] <= 2) add("sun", 1);
		}
		return Object.keys(sc).filter(function (k) { return sc[k] > 0; }).map(function (k) { return { id: k, score: sc[k], hits: hits[k] }; })
			.sort(function (a, b) { return b.score - a.score || b.hits - a.hits || (a.id < b.id ? -1 : 1); });
	}

	/* ---------- light: Illinois Extension's window table; dir N E S W, feet from the glass; 0 too dark, 1 low, 2 medium, 3 bright, 4 direct sun ---------- */
	var LADDER = { N: [[0, 0], [2, 2], [8, 1]], E: [[0, 0], [1.5, 3], [3, 2], [10, 1]], S: [[1.5, 4], [5, 3], [10, 2], [20, 1]] };
	function lightAt(dir, feet, south, blocked) {
		var d = south ? { N: "S", S: "N" }[dir] || dir : dir, t = LADDER[d === "W" ? "E" : d], v = 0;
		for (var i = 0; i < t.length; i++) if (t[i][0] && feet <= t[i][0]) { v = t[i][1]; break; }
		return Math.max(0, v - (blocked ? 1 : 0));
	}
	function fit(sp, level) {
		if (level < sp.l[0]) return "dark";
		if (level === 4 && sp.l[1] < 4) return "sun";
		return level < sp.l[1] ? "ok" : "good";
	}

	/* ---------- pots: one size up = 1 to 2 inches wider; water = about a quarter of the pot (our estimate) ---------- */
	function potUp(inches) { return [inches + 1, inches + 2]; }
	function potMl(inches) { var d = inches * 2.54, b = d * 0.72, h = d * 0.9; return Math.PI * h / 12 * (d * d + d * b + b * b); }
	function waterMl(inches) { var v = potMl(inches) * 0.25; return v < 100 ? Math.round(v / 10) * 10 : v < 1000 ? Math.round(v / 50) * 50 : Math.round(v / 100) * 100; }

	/* ---------- plants ---------- */
	function sources(sp) {
		var L = [["NC State Extension: " + sp.s, "https://plants.ces.ncsu.edu/plants/" + sp.nc + "/"]];
		if (sp.nc2) L.push(["NC State Extension: " + sp.nc2.replace(/-/g, " "), "https://plants.ces.ncsu.edu/plants/" + sp.nc2 + "/"]);
		if (sp.mb) L.push(["Missouri Botanical Garden: Plant Finder", "https://www.missouribotanicalgarden.org/PlantFinder/PlantFinderDetails.aspx?taxonid=" + sp.mb]);
		if (sp.as) L.push(["ASPCA: toxic and non-toxic plants", "https://www.aspca.org/pet-care/aspca-poison-control/toxic-and-non-toxic-plants/" + sp.as]);
		return L;
	}
	function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
	function find(list, q, f) {
		var words = norm(q).split(" ").filter(Boolean);
		return list.filter(function (p) {
			if (f) {
				if (f.pet && !(p.c === 0 && p.d === 0)) return false;
				if (f.dark && p.l[0] > 1) return false;
				if (f.easy && !(p.w === "bone" || p.w === "dry")) return false;
				if (f.sun && p.l[1] < 4) return false;
				if (f.dryair && p.h !== 1) return false;
			}
			var t = " " + norm(p.n + " " + p.s + " " + (p.a || "")); return words.every(function (w) { return t.indexOf(" " + w) >= 0 || (w.length > 3 && t.indexOf(w) >= 0); });
		}).sort(function (a, b) { var x = norm(q); return x ? (norm(b.n).indexOf(x) === 0) - (norm(a.n).indexOf(x) === 0) : 0; });
	}
	function cf(f) { return Math.round((f - 32) * 5 / 9); }

	/* ---------- backup file ---------- */
	function cleanBackup(o) {
		if (!o || o.app !== "mes-plants" || !Array.isArray(o.plants)) return null;
		var out = [];
		o.plants.slice(0, 500).forEach(function (p, i) {
			if (!p || typeof p !== "object") return;
			var id = /^[a-z0-9]{4,24}$/.test(p.id) ? p.id : "r" + i + "x" + Math.abs(String(p.name || "").length * 7919 + i);
			out.push({
				id: id, sp: /^[a-z0-9-]{0,40}$/.test(p.sp || "") ? p.sp || "" : "", name: String(p.name || "Plant").slice(0, 60), room: String(p.room || "").slice(0, 40),
				pot: POT[p.pot] ? p.pot : "m", light: LIGHT[p.light] ? +p.light : 3, w: CLASS[p.w] ? p.w : "top", note: String(p.note || "").slice(0, 500), pic: !!p.pic,
				k: clamp(+p.k || 1, KMIN, KMAX), log: (Array.isArray(p.log) ? p.log : []).filter(function (e) { return e && !isNaN(num(e.d)) && (e.a === "water" || e.a === "wet"); }).slice(-200)
					.map(function (e) { return { d: e.d, a: e.a, s: e.s === "ok" || e.s === "dry" ? e.s : "", k: clamp(+e.k || 1, KMIN, KMAX) }; })
			});
		});
		return out;
	}
	function merge(old, add) { var by = {}; add.forEach(function (p) { by[p.id] = p; }); var have = {}; var r = old.map(function (p) { have[p.id] = 1; return by[p.id] || p; }); add.forEach(function (p) { if (!have[p.id]) { have[p.id] = 1; r.push(p); } }); return r; }

	var api = { iso: iso, num: num, addDays: addDays, diff: diff, resting: resting, CLASS: CLASS, baseDays: baseDays, interval: interval, lastWater: lastWater, next: next, status: status, record: record, undo: undo, ics: ics, rank: rank, lightAt: lightAt, fit: fit, potUp: potUp, potMl: potMl, waterMl: waterMl, sources: sources, find: find, cf: cf, cleanBackup: cleanBackup, merge: merge, KMIN: KMIN, KMAX: KMAX };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESPlants = api;
})(typeof window !== "undefined" ? window : globalThis);
