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

/* MES Plant Care: the plant guide (window.MESPlantData). Every fact was read on the source pages listed for that plant (Dec 2026) and is
   written in our own words; a field is left out when no source gives it. Order = the picture sheets img/s1-s4.webp (4 x 4 each).
   n name, s botanical name, a other names, l [least light it puts up with, best light] 1 low 2 medium 3 bright 4 direct sun, lt light words,
   w dryness class (moist / top / half / dry / bone / air / bog), wt watering words, win winter words, t [low, high] comfortable F, min F lowest,
   tt temperature words, h humidity 1 dry air is fine 2 average 3 high, ht humidity words, p pot and soil, f feeding, x trouble to watch for,
   c / d / k cats, dogs, children: 1 harmful 0 not toxic (left out = no source says), kt words, dy [summer, winter] days when the source itself gives a
   rhythm. nc = NC State Extension plant page, as = ASPCA page, mb = Missouri Botanical Garden Plant Finder id. */
(function (root) {
	"use strict";
	var OX = "Sap has needle-like crystals: chewing it burns and swells the mouth.";
	var P = [
	/* ---------- sheet 1 ---------- */
	{ id: "pothos", n: "Pothos", s: "Epipremnum aureum", a: "Golden pothos, Devil's ivy, Marble Queen, Taro vine", l: [1, 3], lt: "Bright light without direct sun is best, but it lives for a long time in low light.", w: "dry", wt: "Let the mix dry out between waterings.", win: "Feed nothing and water a bit less while it rests.", h: 3, ht: "Likes extra humidity: a tray of wet pebbles or a humidifier.", p: "Well-drained mix. Good in a hanging basket.", f: "Every other month, not in winter.", x: "Too much water rots the roots and blackens leaf edges. In low light the yellow marbling fades.", c: 1, d: 1, k: 1, kt: OX, nc: "epipremnum-aureum", as: "golden-pothos", mb: "276360" },
	{ id: "snake-plant", n: "Snake plant", s: "Dracaena trifasciata", a: "Sansevieria, Mother-in-law's tongue, Good luck plant", l: [1, 2], lt: "A few hours of sun a day is good, and it puts up with very low light. Keep it out of hot afternoon sun.", w: "bone", wt: "From spring to autumn, let the soil dry between waterings. Pour at the edge, not into the middle of the leaves.", win: "Water only every one to two months.", dy: [0, 42], min: 50, tt: "Copes with cool rooms down to about 50 °F.", h: 1, ht: "Dry air is fine.", p: "Well-drained mix. A clay pot that is wider than it is tall keeps it from tipping over.", x: "Overwatering rots the roots.", c: 1, d: 1, k: 1, kt: "Mildly poisonous if eaten: can upset the stomach.", nc: "dracaena-trifasciata", as: "snake-plant", mb: "458447" },
	{ id: "monstera", n: "Monstera", s: "Monstera deliciosa", a: "Swiss cheese plant, Split-leaf philodendron, Ceriman, Hurricane plant", l: [2, 3], lt: "Fairly bright, but no direct sun. Kinds with white in the leaves need more light.", w: "half", wt: "Water well, then wait until the top quarter to third of the pot is dry.", win: "Water less from autumn to late winter.", t: [60, 85], h: 3, ht: "Likes high humidity.", p: "Peaty, soil-based mix. Give it a pole to climb. Repot in spring when needed.", x: "Few problems. Wipe dust off the leaves.", c: 1, d: 1, k: 1, kt: OX, nc: "monstera-deliciosa", as: "swiss-cheese-plant", mb: "276378" },
	{ id: "peace-lily", n: "Peace lily", s: "Spathiphyllum", a: "White sails, Spathe flower", l: [1, 2], lt: "Shade to soft filtered light. Never direct sun.", w: "top", wt: "Keep it lightly moist, not soggy, and let it dry a little between waterings. Watering from below works well.", t: [68, 85], min: 40, tt: "Cold draughts between 40 and 60 °F slow it down; below 40 °F it is damaged.", h: 3, ht: "Dry air browns the leaf tips.", p: "Rich mix. Likes to be a little tight in its pot. Repot in February or March.", f: "Very little: a quarter of the strength on the label, and rinse the soil through now and then.", x: "Brown tips: too much sun, too little water, dry air or too much feed.", c: 1, d: 1, k: 1, kt: OX, nc: "spathiphyllum", as: "peace-lily", mb: "264610" },
	{ id: "spider-plant", n: "Spider plant", s: "Chlorophytum comosum", a: "Ribbon plant, Spider ivy, Walking anthericum", l: [1, 2], lt: "Medium light. Copes with deep shade, but not with direct sun.", w: "top", wt: "Grows best in lightly moist soil, but survives drying out.", win: "Water less in winter.", t: [55, 70], min: 45, h: 2, ht: "Average air is fine.", p: "Good in a hanging basket. Repot before the thick roots burst the pot.", f: "Go easy: too much feed means fewer baby plants.", x: "Chlorine and fluoride in tap water can burn the leaf tips.", c: 0, d: 0, nc: "chlorophytum-comosum", as: "spider-plant", mb: "281868" },
	{ id: "zz-plant", n: "ZZ plant", s: "Zamioculcas zamiifolia", a: "Zanzibar gem, Eternity plant, Emerald palm", l: [1, 3], lt: "Best in bright light without direct sun, but grows in very low light, even under office lamps.", w: "bone", wt: "Let the soil dry out completely. About twice a month in summer, and only if it is dry.", win: "About once a month.", dy: [15, 30], min: 60, tt: "Bring it in when it gets below 60 °F.", p: "Well-drained mix. It stores water in thick roots and hates wet feet.", f: "Balanced liquid feed once or twice a year.", x: "Direct sun scorches the leaves brown.", c: 1, d: 1, k: 1, kt: "Eating a lot of the leaves can cause vomiting and diarrhoea.", nc: "zamioculcas-zamiifolia", mb: "276468" },
	{ id: "rubber-plant", n: "Rubber plant", s: "Ficus elastica", a: "Rubber tree, Indian rubber plant", l: [2, 3], lt: "Bright light without direct sun, or part shade. Keep it out of afternoon sun.", w: "top", wt: "Water regularly while it grows, but never keep it wet.", win: "Cut back from autumn to late winter.", min: 55, tt: "Keep above 55 °F, away from draughts.", h: 2, p: "Soil-based mix. Pick one spot and leave it there.", x: "Drops leaves after overwatering, a cold draught or a sudden cold spell. A few yellow bottom leaves are normal.", c: 1, d: 1, nc: "ficus-elastica", mb: "291685" },
	{ id: "fiddle-leaf-fig", n: "Fiddle-leaf fig", s: "Ficus lyrata", a: "Banjo fig", l: [2, 3], lt: "Bright light without direct sun. Protect it from afternoon sun.", w: "top", wt: "Keep it lightly moist and well drained. It is sensitive to overwatering.", win: "Water less from autumn to late winter.", min: 55, tt: "Keep above 55 °F and steady.", h: 2, p: "Well-drained, soil-based mix.", x: "Direct sun scorches the leaves. Brown spots can come from swings in room temperature.", c: 1, d: 1, k: 1, kt: "Harmful if eaten; the sap can irritate skin.", nc: "ficus-lyrata", mb: "282753" },
	{ id: "weeping-fig", n: "Weeping fig", s: "Ficus benjamina", a: "Benjamin tree, Small-leaved rubber plant", l: [2, 3], lt: "Best in bright light without harsh afternoon sun; survives in shade.", w: "top", wt: "Water just often enough that the soil never dries out completely.", win: "Water less from autumn to late winter.", tt: "Dislikes cold and draughts.", p: "Soil-based mix. Prune in late autumn or winter.", f: "Lightly when new shoots form and again at the end of summer.", x: "Drops leaves when it is moved, then grows new ones for the new light.", c: 1, d: 1, nc: "ficus-benjamina", as: "weeping-fig", mb: "282745" },
	{ id: "heartleaf-philodendron", n: "Heartleaf philodendron", s: "Philodendron hederaceum", a: "Sweetheart plant, Parlor ivy", l: [1, 2], lt: "Medium light is best. It lives for a long time in very low light, but the stems get thin.", w: "top", wt: "Keep the soil slightly moist.", win: "Slow down on water.", h: 2, ht: "Puts up with dry air, but likes a little more.", p: "Soil-based mix. Pinch the tips to keep it bushy.", x: "Roots rot in soil that stays wet.", c: 1, d: 1, k: 1, kt: OX, nc: "philodendron-hederaceum", as: "heartleaf-philodendron", mb: "276387" },
	{ id: "chinese-evergreen", n: "Chinese evergreen", s: "Aglaonema", a: "Poison dart plant", l: [1, 2], lt: "Soft or indirect light. One of the best plants for a dim room.", w: "top", wt: "Lightly moist from spring to autumn, with a little drying between waterings. Don't use cold water.", win: "Less water, but don't let it dry out.", t: [70, 80], min: 60, tt: "Can't stand cold draughts.", h: 3, ht: "Likes humid air but copes with drier air.", p: "Rich, well-drained, peaty mix.", x: "Leaves can go brown in very dry or draughty places. Too much water rots the roots.", c: 1, d: 1, k: 1, kt: OX, nc: "aglaonema", as: "chinese-evergreen" },
	{ id: "dieffenbachia", n: "Dieffenbachia", s: "Dieffenbachia seguine", a: "Dumb cane, Leopard lily", l: [2, 3], lt: "Bright light, no direct sun.", w: "top", wt: "Water well, then wait until the top inch is completely dry.", win: "Water less from autumn to late winter.", tt: "Moderate, away from cold draughts.", h: 3, ht: "Prefers humid air but takes some dryness.", p: "Loose, rich, well-drained mix.", x: "Roots rot when it stays wet.", c: 1, d: 1, k: 1, kt: "One of the more harmful house plants: chewing it burns and swells the mouth and tongue.", nc: "dieffenbachia-seguine", as: "dieffenbachia", mb: "276553" },
	{ id: "dragon-tree", n: "Dragon tree", s: "Dracaena marginata", a: "Madagascar dragon tree, Red-edged dracaena", l: [1, 3], lt: "Bright light, no direct sun. Takes low light, but the colour fades.", w: "top", wt: "Let it dry between waterings, but not bone dry.", win: "Water less from autumn to late winter.", p: "Well-drained mix.", f: "Needs little: a slow-release feed in spring, summer and autumn.", x: "Fluoride in tap water discolours the leaves: use distilled or fluoride-free water.", c: 1, d: 1, k: 1, kt: "Eating it upsets mouth and stomach; the sap can irritate skin.", nc: "dracaena-marginata", as: "red-marginated-dracaena", mb: "282199" },
	{ id: "corn-plant", n: "Corn plant", s: "Dracaena fragrans", a: "Mass cane, Janet Craig, Warneckii, Cornstalk dracaena", l: [2, 3], lt: "Bright to moderate filtered light. Direct sun burns it; too dark and the leaves grow narrow.", w: "top", wt: "Keep it moist while it grows. Let it dry slightly, but never fully.", win: "Cut back on water.", t: [70, 80], min: 50, h: 2, ht: "Dry winter air browns the tips: a humidifier helps.", p: "Potting soil in a pot with holes. Repot when roots come out of the bottom or it lifts itself up.", x: "Fluoride and built-up salts brown the leaves: rinse the soil through monthly.", c: 1, d: 1, k: 1, nc: "dracaena-fragrans", as: "corn-plant", mb: "282260" },
	{ id: "lucky-bamboo", n: "Lucky bamboo", s: "Dracaena sanderiana", a: "Water bamboo, Friendship bamboo", l: [2, 3], lt: "Bright light without direct sun, all year.", w: "moist", wt: "Keep the soil moist, or grow it in chlorine-free water and change the water every week.", p: "In water, put pebbles in the bottom for the roots to hold on to.", f: "Weak liquid feed.", x: "Too much water in soil: yellow leaves and rotting stems. Dry air: brown tips.", c: 1, d: 1, k: 1, kt: "Not for eating; the sap can irritate skin.", nc: "dracaena-sanderiana", as: "dracaena", mb: "282309" },
	{ id: "parlor-palm", n: "Parlor palm", s: "Chamaedorea elegans", a: "Neanthe bella palm, Good luck palm", l: [1, 3], lt: "Bright light without direct sun, for example near a north or east window. Copes with low light.", w: "top", wt: "Let the soil dry slightly between waterings.", win: "Less water.", tt: "Keep it away from cold draughts by windows, doors and vents.", h: 2, ht: "Low to medium humidity is fine.", p: "Rich, well-drained mix. Repot only when needed, about every other year.", f: "Now and then while it grows, none in winter.", x: "Spider mites and mealybugs: wipe or mist the leaves.", c: 0, d: 0, kt: "Juice from the berries can irritate skin.", nc: "chamaedorea-elegans", as: "parlor-palm", mb: "276650" },
	/* ---------- sheet 2 ---------- */
	{ id: "areca-palm", n: "Areca palm", s: "Dypsis lutescens", a: "Butterfly palm, Golden cane palm, Yellow palm", l: [2, 3], lt: "A bright spot. Strong direct sun indoors can scorch it.", w: "moist", wt: "Keep it moist but not soggy while it grows.", min: 60, tt: "Average to warm rooms, not below 60 °F.", h: 3, ht: "Likes humid air.", p: "Well-drained potting soil. Repot every 2 or 3 years.", x: "Scale insects, whiteflies and spider mites.", c: 0, d: 0, kt: "Don't eat the growing tip of the stem: it contains cyanide compounds.", nc: "dypsis-lutescens", as: "areca-palm", mb: "291457" },
	{ id: "yucca", n: "Yucca", s: "Yucca gigantea", a: "Spineless yucca, Giant yucca, Yucca elephantipes", l: [3, 4], lt: "As much sun as you can give it.", w: "dry", wt: "Takes drought well. Too much water is the bigger risk.", min: 50, tt: "Normal room warmth, no cold draughts or sudden changes.", h: 1, ht: "Normal room air is fine.", p: "Very fast-draining: one part potting mix to three parts perlite or sand.", x: "Overwatering rots the roots.", c: 1, d: 1, k: 1, kt: "Leaves and roots are toxic.", nc: "yucca-gigantea", as: "yucca" },
	{ id: "bird-of-paradise", n: "Bird of paradise", s: "Strelitzia reginae", a: "Crane flower, Strelitzia", l: [3, 4], lt: "A well-lit, sunny spot.", w: "top", wt: "Water freely in spring and summer.", win: "Keep it drier.", t: [55, 65], tt: "55 to 65 °F at night suits it.", p: "Rich, loamy, well-drained mix.", f: "Regularly in spring and summer.", x: "Roots rot in wet or badly drained soil.", c: 1, d: 1, k: 1, kt: "Mild: mostly the fruit and seeds upset the stomach.", nc: "strelitzia-reginae", as: "bird-paradise-flower" },
	{ id: "ponytail-palm", n: "Ponytail palm", s: "Beaucarnea recurvata", a: "Elephant-foot tree, Bottle palm", l: [3, 4], lt: "A sunny window.", w: "bone", wt: "In summer water deeply, then let it dry out. The fat trunk stores water.", win: "Much less water.", min: 50, h: 1, ht: "Fine in dry, heated air.", p: "Cactus and succulent mix.", x: "Stems rot when it stays wet.", c: 0, d: 0, nc: "beaucarnea-recurvata", as: "pony-tail" },
	{ id: "calathea-orbifolia", n: "Calathea orbifolia", s: "Goeppertia orbifolia", a: "Round-leaf calathea, Prayer plant", l: [2, 3], lt: "Bright light without direct sun, or part shade.", w: "moist", wt: "Always lightly moist, never soggy. Rainwater or distilled water is better than tap water.", t: [65, 75], tt: "Steady warmth, no cold draughts.", h: 3, ht: "At least 60% humidity.", p: "Well-drained, slightly acid mix.", f: "Monthly while it grows.", x: "Brown edges: dry air or fluoride in tap water. Curling: thirsty or dry air. Fading: too dark.", c: 0, d: 0, nc: "goeppertia-orbifolia", as: "calathea" },
	{ id: "peacock-plant", n: "Peacock plant", s: "Goeppertia makoyana", a: "Calathea makoyana, Cathedral windows, Peacock calathea", l: [2, 3], lt: "Bright light without direct sun, or part shade.", w: "moist", wt: "Moist, not soggy. Use rainwater or distilled water.", win: "Less water and no feed.", t: [65, 75], h: 3, ht: "About 60% humidity.", p: "Rich mix with perlite so it drains.", f: "Every 4 weeks while it grows.", x: "Dry air rolls or browns the leaves; direct sun burns them.", c: 0, d: 0, nc: "goeppertia-makoyana", as: "calathea" },
	{ id: "venus-flytrap", n: "Venus flytrap", s: "Dionaea muscipula", a: "Venus fly trap", l: [3, 4], lt: "Full sun to part shade.", w: "bog", wt: "Keep the soil wet and never let it dry out. Only rainwater or distilled water: tap water can kill it.", h: 3, ht: "Needs high humidity.", p: "Wet, sandy soil.", f: "Never use fertilizer.", x: "Tap water and plant food are the usual killers.", c: 0, d: 0, nc: "dionaea-muscipula", as: "venus-fly-trap" },
	{ id: "prayer-plant", n: "Prayer plant", s: "Maranta leuconeura", a: "Herringbone plant, Rabbit tracks, Maranta", l: [2, 3], lt: "Bright or medium light, no direct sun: too much bleaches the leaves.", w: "moist", wt: "Evenly moist while it grows.", win: "Hold back and let the soil dry out.", tt: "No cold and no draughts.", h: 3, ht: "Needs humid air: a pebble tray or humidifier.", p: "Well-drained mix.", x: "Fluoride and too much feed burn the leaves. Low light fades them.", c: 0, d: 0, nc: "maranta-leuconeura", as: "prayer-plant", mb: "292048" },
	{ id: "boston-fern", n: "Boston fern", s: "Nephrolepis exaltata", a: "Sword fern, Fluffy ruffles", l: [2, 3], lt: "Bright light without direct sun.", w: "moist", wt: "Keep it moist and never let it dry out.", win: "Water less while it rests: wet winter soil rots the roots.", t: [60, 70], h: 3, ht: "Needs high humidity: kitchens and bathrooms suit it.", p: "Good in a hanging basket.", x: "Dry air brings scale and spider mites. Neat rows of brown dots under the leaves are spores, not a pest.", c: 0, d: 0, nc: "nephrolepis-exaltata", as: "boston-fern", mb: "285753" },
	{ id: "maidenhair-fern", n: "Maidenhair fern", s: "Adiantum raddianum", a: "Delta maidenhair", l: [2, 2], lt: "Part shade. Full sun and deep shade both weaken it.", w: "moist", wt: "Moist to wet: the roots must not dry out.", h: 3, ht: "Does well in a bathroom or a terrarium.", nc: "adiantum-raddianum", mb: "285805" },
	{ id: "birds-nest-fern", n: "Bird's nest fern", s: "Asplenium nidus", a: "Nest fern", l: [2, 3], lt: "Bright filtered light or light shade, such as a north window. Too much sun turns it yellow.", w: "moist", wt: "Evenly moist. It can't stand drying out.", t: [60, 70], min: 40, h: 3, ht: "A pebble tray helps.", p: "Rich, airy fern mix.", f: "Weak liquid feed once a month while it grows.", x: "Keep it away from direct heat and draughts.", nc: "asplenium-nidus", mb: "285707" },
	{ id: "staghorn-fern", n: "Staghorn fern", s: "Platycerium bifurcatum", a: "Elkhorn fern", l: [2, 3], lt: "Bright filtered light, no full sun.", w: "top", wt: "Let the roots dry slightly, never completely. Pots can be watered from below.", h: 3, ht: "Warm, humid rooms.", p: "Orchid or sphagnum moss mix, a basket, or tied to a board.", x: "The flat shield leaves at the base go brown with age: that is normal, leave them on.", c: 0, d: 0, nc: "platycerium-bifurcatum", as: "common-staghorn-fern", mb: "291406" },
	{ id: "asparagus-fern", n: "Asparagus fern", s: "Asparagus setaceus", a: "Plumosa fern, Lace fern", l: [2, 3], lt: "Bright light, no direct sun.", w: "top", wt: "Water regularly from spring to autumn.", win: "Water sparingly.", t: [55, 70], h: 3, ht: "Likes high humidity: dry air browns the tips.", p: "Moist, peaty, well-drained mix. The thick roots fill a pot quickly.", x: "Yellow needles that drop: too dark, too dry or too wet.", c: 1, d: 1, k: 1, kt: "The berries are poisonous and the plant can irritate skin.", nc: "asparagus-setaceus", as: "asparagus-fern" },
	{ id: "cast-iron-plant", n: "Cast iron plant", s: "Aspidistra elatior", a: "Barroom plant, Iron plant", l: [1, 2], lt: "Shade. Good for dark rooms; no direct sun.", w: "dry", wt: "Water regularly from spring to autumn. It takes drought well.", win: "Water sparingly.", min: 50, h: 1, ht: "Doesn't need humid air.", p: "Well-drained mix; not fussy about soil.", x: "Rarely has pests.", c: 0, d: 0, nc: "aspidistra-elatior", as: "cast-iron-plant", mb: "282290" },
	{ id: "norfolk-pine", n: "Norfolk Island pine", s: "Araucaria heterophylla", a: "House pine, Living Christmas tree", l: [3, 4], lt: "A bright room. Takes low light for a few years, then drops needles and lower branches.", w: "top", wt: "Water regularly from spring to autumn, never too wet.", win: "Water sparingly and mist it in heated rooms.", t: [55, 65], tt: "Prefers a cool room but adapts to a warm one.", h: 2, p: "Sandy, peaty, slightly acid, well-drained mix.", f: "Weak liquid feed every week or two from spring to autumn.", x: "Lower branches that drop don't grow back.", c: 0, d: 0, nc: "araucaria-heterophylla", as: "australian-pine", mb: "276635" },
	{ id: "money-tree", n: "Money tree", s: "Pachira aquatica", a: "Malabar chestnut, Guiana chestnut", l: [2, 3], lt: "Indirect light, or a mix of sun and shade. Direct sun scorches it.", w: "top", wt: "Keep it moist but well drained. Never leave it standing in water.", t: [65, 75], min: 45, h: 3, ht: "Likes humid air.", p: "Peat, perlite and loam or sand.", x: "Too dry: leaves drop. Dry air or hungry soil: yellow leaves.", c: 0, d: 0, kt: "ASPCA lists it as not toxic to cats and dogs, but NC State marks it as a problem for cats: keep cats from chewing it.", nc: "pachira-aquatica", as: "money-tree" },
	/* ---------- sheet 3 ---------- */
	{ id: "aloe-vera", n: "Aloe vera", s: "Aloe vera", a: "Medicine plant, Barbados aloe", l: [3, 4], lt: "Full sun to part shade.", w: "bone", wt: "Let the soil dry completely between waterings.", win: "As little water as possible.", min: 40, tt: "Can go down to 40 °F in winter.", h: 1, ht: "Dry air is fine.", p: "Succulent mix in a clay pot with several holes.", x: "Overwatering rots the roots.", c: 1, d: 1, k: 1, kt: "Mildly poisonous if eaten.", nc: "aloe-vera", as: "aloe", mb: "282195" },
	{ id: "jade-plant", n: "Jade plant", s: "Crassula ovata", a: "Money plant, Lucky plant, Jade tree", l: [3, 4], lt: "A sunny spot with some afternoon shade.", w: "bone", wt: "Water moderately, and only when the soil is dry.", win: "Less water from autumn to late winter.", tt: "Average to cool rooms.", h: 1, ht: "Fine in fairly dry air.", p: "Well-drained, loamy mix.", x: "Leaves fall and roots rot when it is watered too much.", c: 1, d: 1, nc: "crassula-ovata", as: "jade-plant", mb: "279445" },
	{ id: "echeveria", n: "Echeveria", s: "Echeveria", a: "Mexican snowball, Hens and chicks (Mexican)", l: [3, 4], lt: "Sun: the leaf colours get better with it.", w: "bone", wt: "Needs little water.", tt: "No frost: bring it in for winter.", p: "Very well-drained soil.", x: "Bottom leaves drying up is normal.", c: 0, d: 0, nc: "echeveria", as: "blue-echeveria" },
	{ id: "zebra-haworthia", n: "Zebra haworthia", s: "Haworthiopsis attenuata", a: "Zebra plant, Haworthia", l: [2, 3], lt: "Bright light without direct sun. Copes with lower light.", w: "dry", wt: "Let the soil dry out between waterings.", t: [60, 80], min: 50, h: 1, ht: "Normal room air is fine.", p: "Cactus or succulent mix. Stays small.", x: "Too much water rots it; direct sun scorches it; too dark and the stripes fade.", c: 0, d: 0, k: 0, nc: "haworthiopsis-attenuata", as: "zebra-haworthia" },
	{ id: "burros-tail", n: "Burro's tail", s: "Sedum morganianum", a: "Donkey's tail, Lamb's tail", l: [3, 4], lt: "A window sill with at least some sun.", w: "bone", wt: "Let the soil dry out. Use lukewarm water.", win: "Less water.", p: "Shallow pot or hanging basket with well-drained soil.", f: "Lightly, once or twice while it grows.", x: "Leaves fall off at a touch. They root easily.", c: 0, d: 0, nc: "sedum-morganianum", as: "burros-tail" },
	{ id: "string-of-pearls", n: "String of pearls", s: "Curio rowleyanus", a: "String of beads, Rosary vine, Senecio rowleyanus", l: [3, 3], lt: "Bright light without direct sun, which scorches it.", w: "dry", wt: "Water rarely and let the roots dry between waterings, but don't forget it for months.", t: [70, 80], tt: "70 to 80 °F in summer, a cool 50 to 60 °F in winter.", p: "Cactus mix, or potting soil with sand or perlite. Think about repotting every spring.", x: "Soggy soil kills it. Limp beads can mean too dry or too wet.", c: 1, d: 1, k: 1, kt: "Leaves and sap are mildly toxic; the sap can irritate skin.", nc: "curio-rowleyanus", mb: "457444" },
	{ id: "kalanchoe", n: "Kalanchoe", s: "Kalanchoe blossfeldiana", a: "Florist kalanchoe, Christmas kalanchoe", l: [3, 3], lt: "6 to 8 hours of bright light a day, with shade in the afternoon.", w: "dry", wt: "Let the soil dry out, then water deeply.", t: [60, 70], min: 45, tt: "60 °F at night and 70 °F by day.", p: "Cactus or succulent mix.", x: "To flower again it needs 14 hours of full darkness a day for at least 6 weeks in autumn.", c: 1, d: 1, k: 1, kt: "Keep it out of reach: toxic if eaten.", nc: "kalanchoe-blossfeldiana", as: "kalanchoe", mb: "279373" },
	{ id: "poinsettia", n: "Poinsettia", s: "Euphorbia pulcherrima", a: "Christmas star", l: [3, 3], lt: "Bright with part shade.", w: "top", wt: "Water when the surface feels dry. Don't overwater.", t: [65, 70], tt: "Away from heat vents, fireplaces and cold draughts.", p: "Well-drained mix.", f: "Start in spring.", x: "For red leaves at Christmas it needs 16 hours of darkness a day from late September.", c: 1, d: 1, k: 1, kt: "Mild, but the milky sap irritates skin and mouth.", nc: "euphorbia-pulcherrima", as: "poinsettia", mb: "280089" },
	{ id: "cyclamen", n: "Cyclamen", s: "Cyclamen persicum", a: "Florist's cyclamen", l: [2, 3], lt: "Bright light without direct sun.", w: "top", wt: "Only when the soil feels dry, along the edge of the pot. Water on the middle rots the tuber.", win: "This is its growing and flowering time: keep checking it.", t: [60, 65], tt: "Cool: about 65 °F.", h: 2, p: "Rich, well-drained mix.", x: "In summer the leaves go yellow and drop: it is asleep, not dead. Water less until autumn.", c: 1, d: 1, k: 1, kt: "The tuber is the poisonous part.", grow: "w", nc: "cyclamen-persicum", as: "cyclamen" },
	{ id: "christmas-cactus", n: "Christmas cactus", s: "Schlumbergera", a: "Thanksgiving cactus, Holiday cactus, Crab cactus", l: [2, 3], lt: "Bright light, no direct sun.", w: "top", wt: "Every 1 to 2 weeks, or when the soil is nearly dry.", dy: [10, 14], t: [70, 80], h: 3, ht: "Likes humid air: a bathroom works well.", p: "Well-drained mix with sand or perlite. Likes to be a little tight; repot about every three years.", f: "Monthly from spring, less in autumn.", x: "Buds drop after sudden changes in warmth or light, or when it is thirsty. Long dark nights make it flower.", c: 0, d: 0, k: 0, nc: "schlumbergera", as: "christmas-cactus", nc2: "schlumbergera-x-buckleyi", mb: "278432" },
	{ id: "pincushion-cactus", n: "Pincushion cactus", s: "Mammillaria", a: "Cactus, Nipple cactus", l: [3, 4], lt: "Full sun or bright light, with some shade on hot afternoons.", w: "bone", wt: "Let the soil dry out completely.", win: "Stop watering while it sleeps.", dy: [0, 60], t: [70, 80], tt: "In winter it prefers 45 to 55 °F.", h: 1, p: "Cactus mix. Repot every 2 to 3 years.", x: "Too much water or stale air brings rot.", c: 0, d: 0, k: 0, kt: "Not poisonous, but the spines are sharp.", nc: "mammillaria" },
	{ id: "amaryllis", n: "Amaryllis", s: "Hippeastrum", a: "Dutch amaryllis, Knight's star lily", l: [3, 4], lt: "Full sun or part shade.", w: "top", wt: "Keep it lightly moist while it grows.", win: "After flowering and growing it needs a rest with little water, 8 to 10 weeks at 50 to 55 °F.", t: [70, 75], min: 35, p: "Bury only the lower half of the bulb.", x: "Few problems; mealybugs now and then.", c: 1, d: 1, k: 1, nc: "hippeastrum", as: "amaryllis" },
	{ id: "living-stones", n: "Living stones", s: "Lithops", a: "Pebble plants, Stone plants", l: [3, 4], lt: "4 to 5 hours of morning sun, part shade in the afternoon.", w: "bone", wt: "Late spring to early summer: water. Midsummer: stop. From late summer while it flowers: every 2 weeks.", win: "No water at all in winter and early spring.", dy: [0, 90], t: [65, 80], min: 40, p: "Gritty cactus mix.", x: "Too much water: yellow, mushy or split leaves. Too dark: it stretches.", c: 0, d: 0, nc: "lithops", as: "living-stones" },
	{ id: "air-plant", n: "Air plant", s: "Tillandsia", a: "Tillandsia, Sky plant", l: [3, 4], lt: "The brightest window you have.", w: "air", wt: "It drinks through its leaves: dunk the whole plant or hold it under the shower at least once a week.", dy: [7, 7], p: "No pot and no soil needed.", x: "Crown rot when water stays in it.", nc: "tillandsia" },
	{ id: "moth-orchid", n: "Moth orchid", s: "Phalaenopsis", a: "Orchid, Moon orchid", l: [2, 2], lt: "An east window sill is best; a west or south one needs shading.", w: "half", wt: "About once a week, more often in summer heat, with lukewarm water in the morning. Let it drain fully.", dy: [7, 8], h: 3, ht: "Warm and humid.", p: "Orchid bark, not potting soil. Repot about every two years, after flowering.", f: "Balanced feed at half strength twice a month.", x: "Wrinkled leaves mean no water is reaching them: too dry, or the roots have rotted.", c: 0, d: 0, nc: "phalaenopsis", as: "phalaenopsis-orchid", mb: "264608" },
	{ id: "african-violet", n: "African violet", s: "Streptocarpus ionanthus", a: "Saintpaulia", l: [2, 3], lt: "Bright, filtered light.", w: "top", wt: "Water from below and keep the leaves dry. Let the surface dry first. No cold water.", t: [60, 80], min: 60, tt: "Below 60 °F at night it stops growing.", h: 3, ht: "Dislikes dry air: a pebble tray helps.", p: "Rich, free-draining mix, with the crown above the soil.", x: "Overwatering is the number one problem. Water on the leaves leaves rings.", c: 0, d: 0, nc: "streptocarpus-ionanthus", as: "african-violet", mb: "280890" },
	/* ---------- sheet 4 ---------- */
	{ id: "hoya", n: "Hoya", s: "Hoya carnosa", a: "Wax plant, Porcelain flower, Honey plant", l: [3, 3], lt: "Bright light without direct sun, all year.", w: "dry", wt: "Let the soil dry out between waterings. Use water at room temperature.", min: 50, h: 3, ht: "Loves humid air.", p: "Loose, fast-draining mix. Happy when tight in its pot; go up 2 inches at most, and not while it is in bud.", x: "Drops leaves when too wet or too dry.", c: 0, d: 0, nc: "hoya-carnosa", as: "wax-plant", mb: "276833" },
	{ id: "baby-rubber-plant", n: "Baby rubber plant", s: "Peperomia obtusifolia", a: "Peperomia, Oval-leaf peperomia", l: [1, 3], lt: "Bright light without direct sun. Takes low light for months.", w: "dry", wt: "Likes it on the dry side, but not bone dry.", h: 1, ht: "Medium to low humidity.", tt: "No draughts.", p: "Well-drained mix.", x: "Yellow leaves usually mean too much water.", c: 0, d: 0, nc: "peperomia-obtusifolia", as: "baby-rubber-plant", mb: "285088" },
	{ id: "ripple-peperomia", n: "Ripple peperomia", s: "Peperomia caperata", a: "Emerald ripple", l: [1, 2], lt: "Medium light, like sun through a thin curtain. Fine under office lamps.", w: "dry", wt: "Let the soil dry between waterings, not bone dry.", h: 1, ht: "Medium to low humidity.", tt: "No draughts.", p: "Airy, well-drained mix.", x: "Roots rot easily in wet soil.", c: 0, d: 0, nc: "peperomia-caperata", as: "emerald-ripple-peperomia", mb: "285110" },
	{ id: "chinese-money-plant", n: "Chinese money plant", s: "Pilea peperomioides", a: "Pilea, Pancake plant, UFO plant, Coin plant", l: [2, 3], lt: "Bright light without direct sun.", w: "top", wt: "Lightly moist, well drained.", tt: "Away from cold draughts and heaters.", h: 2, ht: "Likes a bit of humidity; normal rooms are fine.", p: "Well-drained mix.", x: "Too dark: long, thin stems. Too wet: root rot.", c: 0, d: 0, k: 0, nc: "pilea-peperomioides" },
	{ id: "arrowhead-plant", n: "Arrowhead plant", s: "Syngonium podophyllum", a: "Syngonium, Nephthytis, Arrowhead vine", l: [2, 3], lt: "Bright but shady: direct sun burns or bleaches it.", w: "moist", wt: "Keep the soil lightly moist.", tt: "A warm spot.", h: 3, ht: "High humidity.", p: "Repot every few years and trim the roots to keep it small.", x: "Watch for aphids, mealybugs and spider mites.", c: 1, d: 1, k: 1, kt: OX, nc: "syngonium-podophyllum", as: "arrow-head-vine", mb: "276453" },
	{ id: "english-ivy", n: "English ivy", s: "Hedera helix", a: "Common ivy", l: [1, 4], lt: "Anything from shade to sun.", w: "top", wt: "Moist but well drained.", p: "Keep it in a pot: planted outside it is invasive in many places.", x: "Spider mites, aphids, mealybugs and scale.", c: 1, d: 1, k: 1, kt: "Leaves and berries are poisonous; the sap can irritate skin.", nc: "hedera-helix", as: "english-ivy", mb: "276595" },
	{ id: "inch-plant", n: "Inch plant", s: "Tradescantia zebrina", a: "Wandering dude, Tradescantia", l: [2, 3], lt: "Filtered sun. Too dark and the stems go bare and the stripes fade.", w: "top", wt: "Water regularly, but let the soil dry between waterings.", win: "Less water.", t: [65, 75], h: 2, ht: "Normal room air is fine.", p: "Well-drained mix. Cut it back hard every spring.", x: "Soggy soil rots roots and stems.", c: 1, d: 1, k: 1, kt: "The watery sap can irritate skin.", nc: "tradescantia-zebrina", as: "inch-plant", mb: "279286" },
	{ id: "begonia", n: "Begonia", s: "Begonia", a: "Rex begonia, Polka dot begonia", l: [2, 3], lt: "Part shade.", w: "top", wt: "Moist but well drained. Water at the base, not over the leaves.", min: 55, h: 3, ht: "Needs very humid air (about 75%).", p: "Rich, slightly acid mix.", x: "Roots rot very easily when overwatered.", c: 1, d: 1, k: 1, nc: "begonia", as: "begonia" },
	{ id: "anthurium", n: "Anthurium", s: "Anthurium andraeanum", a: "Flamingo flower, Laceleaf, Tail flower", l: [3, 3], lt: "Bright light without direct sun.", w: "top", wt: "When the top inch feels dry.", t: [65, 80], tt: "No cold draughts or sudden changes.", h: 3, ht: "60 to 80% humidity.", p: "Well-drained mix. Repot in spring every 2 to 3 years.", f: "Liquid feed weekly while it grows.", x: "Few flowers: too dark or hungry. Yellow leaves: too wet or hungry.", c: 1, d: 1, k: 1, kt: OX, nc: "anthurium-andraeanum", as: "flamingo-flower", mb: "276219" },
	{ id: "croton", n: "Croton", s: "Codiaeum variegatum", a: "Joseph's coat", l: [3, 4], lt: "Bright light with some direct sun gives the best colours. Too dark: it loses lower leaves.", w: "top", wt: "Water generously from spring to autumn.", win: "Water sparingly.", min: 50, h: 2, ht: "Low to medium; a pebble tray helps.", p: "Rich, well-drained soil.", x: "Spider mites love it.", k: 1, kt: "The sap can irritate skin.", nc: "codiaeum-variegatum", mb: "280233" },
	{ id: "umbrella-plant", n: "Umbrella plant", s: "Heptapleurum arboricola", a: "Dwarf umbrella tree, Schefflera", l: [2, 3], lt: "Filtered light from a south, west or east window. Direct sun burns the leaves.", w: "dry", wt: "Let the soil dry out, then soak it well.", min: 60, h: 3, ht: "Likes humid air: use a pebble tray.", p: "Rich, well-drained mix.", x: "Leaves drop when it is too wet or too dry. Watch for red spider mites.", c: 1, d: 1, k: 1, nc: "heptapleurum-arboricola", as: "schefflera", mb: "276622" },
	{ id: "alocasia", n: "Alocasia", s: "Alocasia × amazonica", a: "African mask, Elephant's ear, Polly", l: [2, 3], lt: "Bright light without direct sun.", w: "moist", wt: "Lightly moist, well drained.", win: "Less water.", min: 60, h: 3, ht: "Warm and humid.", p: "Rich, loamy, well-drained mix.", x: "Spider mites. Too much water rots roots and stems.", c: 1, d: 1, k: 1, kt: OX, nc: "alocasia-x-amazonica", as: "alocasia", mb: "264582" },
	{ id: "polka-dot-plant", n: "Polka dot plant", s: "Hypoestes phyllostachya", a: "Freckle face, Pink splash", l: [2, 3], lt: "Bright, filtered light. Too much sun curls the leaves; too little fades them.", w: "top", wt: "Well drained: roots rot in wet soil.", p: "Pots and terrariums.", x: "Gets long and thin when it is too dark.", c: 0, d: 0, nc: "hypoestes-phyllostachya", as: "polka-dot-plant", mb: "275332" },
	{ id: "satin-pothos", n: "Satin pothos", s: "Scindapsus pictus", a: "Silver pothos, Silk pothos", l: [2, 3], lt: "Bright light without direct sun.", w: "top", wt: "Lightly moist, well drained.", t: [65, 85], min: 60, tt: "Doesn't take cool air.", p: "Train it up a stake or let it hang.", x: "Yellow leaves: often too wet. Curling leaves: often too dry.", c: 1, d: 1, nc: "scindapsus-pictus", as: "satin-pothos", mb: "297512" },
	{ id: "purple-shamrock", n: "Purple shamrock", s: "Oxalis triangularis", a: "False shamrock, Love plant, Oxalis", l: [3, 4], lt: "Full sun to part shade.", w: "top", wt: "Let the surface dry between waterings.", win: "It may go to sleep: cut back on water until new leaves come.", p: "Loamy, well-drained mix.", x: "Dying back in autumn or in heat is a rest, not the end.", c: 1, d: 1, k: 1, kt: "Only a worry when a lot of it is eaten.", nc: "oxalis-triangularis", as: "shamrock-plant" },
	{ id: "nerve-plant", n: "Nerve plant", s: "Fittonia albivenis", a: "Mosaic plant, Fittonia", l: [2, 3], lt: "Bright to medium light, also under lamps. No direct sun.", w: "moist", wt: "About twice a week. It flops when dry and stands up again after a drink.", dy: [4, 5], min: 55, tt: "Average to cool rooms, no draughts.", h: 2, ht: "Medium humidity.", p: "A small pot: the roots are shallow.", x: "Yellow leaves can mean too much water.", c: 0, d: 0, nc: "fittonia-albivenis", as: "nerve-plant", mb: "263705" }
	];
	/* general pages the calculator, the light helper and the symptom checker are built on */
	var S = {
		umdDiag: ["University of Maryland Extension: Diagnose indoor plant problems", "https://extension.umd.edu/resource/diagnose-indoor-plant-problems"],
		umdOver: ["University of Maryland Extension: Overwatered indoor plants", "https://extension.umd.edu/resource/overwatered-indoor-plants"],
		umdDry: ["University of Maryland Extension: Drought stress", "https://extension.umd.edu/resource/drought-stress-indoor-plants"],
		umdRot: ["University of Maryland Extension: Root rots", "https://extension.umd.edu/resource/root-rots-indoor-plants"],
		umdSun: ["University of Maryland Extension: Excess light", "https://extension.umd.edu/resource/excess-light-indoor-plants"],
		umdDim: ["University of Maryland Extension: Low light", "https://extension.umd.edu/resource/low-light-impacts-indoor-plants"],
		umdSalt: ["University of Maryland Extension: Fertilizer and salts", "https://extension.umd.edu/resource/fertilizer-toxicity-or-high-soluble-salts-indoor-plants"],
		umdSpot: ["University of Maryland Extension: Fungal leaf spots", "https://extension.umd.edu/resource/fungal-leaf-spots-indoor-plants"],
		umdMealy: ["University of Maryland Extension: Mealybugs", "https://extension.umd.edu/resource/mealybugs-indoor-plants"],
		umdScale: ["University of Maryland Extension: Scale insects", "https://extension.umd.edu/resource/scale-insects-indoor-plants"],
		umdGnat: ["University of Maryland Extension: Fungus gnats", "https://extension.umd.edu/resource/fungus-gnats"],
		umdWhite: ["University of Maryland Extension: Whiteflies", "https://extension.umd.edu/resource/whiteflies-indoor-plants"],
		umdMildew: ["University of Maryland Extension: Powdery mildew", "https://extension.umd.edu/resource/powdery-mildew-indoor-plants"],
		umdGray: ["University of Maryland Extension: Gray mold", "https://extension.umd.edu/resource/gray-mold-or-botrytis-blight-indoor-plants"],
		umdTemp: ["University of Maryland Extension: Temperature and humidity", "https://extension.umd.edu/resource/temperature-and-humidity-indoor-plants"],
		umdVirus: ["University of Maryland Extension: Viruses", "https://extension.umd.edu/resource/viruses-indoor-plants"],
		mbg: ["Missouri Botanical Garden: Problems common to many indoor plants", "https://www.missouribotanicalgarden.org/gardens-gardening/your-garden/help-for-the-home-gardener/advice-tips-resources/visual-guides/problems-common-to-many-indoor-plants"],
		ilLight: ["Illinois Extension: Lighting for houseplants", "https://extension.illinois.edu/houseplants/lighting"],
		umdLight: ["University of Maryland Extension: Lighting for indoor plants", "https://extension.umd.edu/resource/natural-lighting-indoor-plants"],
		ilWater: ["Illinois Extension: Watering houseplants", "https://extension.illinois.edu/houseplants/watering"],
		wis: ["Wisconsin Horticulture: Houseplant care", "https://hort.extension.wisc.edu/articles/houseplant-care/"],
		rhs: ["Royal Horticultural Society: How to grow houseplants", "https://www.rhs.org.uk/plants/types/houseplants/growing-guide"],
		csu: ["Colorado State University Extension: Repotting houseplants", "https://planttalk.colostate.edu/topics/houseplants/1316-houseplants-repotting/"],
		psu: ["Penn State Extension: Repotting houseplants", "https://extension.psu.edu/repotting-houseplants"],
		ncRubber: ["NC State Extension: Ficus elastica (yellow lower leaves)", "https://plants.ces.ncsu.edu/plants/ficus-elastica/"]
	};
	/* causes: n name, why, chk how to check it is this one, fix what to do, q the check answers that point to it (see QUESTIONS), src keys of S */
	var CAUSES = {
		wet: { n: "Too much water", why: "Wet soil has no air in it, so the fine roots die and the plant can't drink, even though the pot is full of water.", chk: "Push a finger two inches in: is it wet days after watering? Slide the plant out: healthy roots are firm and light, drowned ones are brown and soft.", fix: ["Stop watering until the soil has dried as far as this plant likes.", "Empty the saucer, and make sure the pot has holes.", "Mostly brown, soft roots? See “Root rot”."], src: ["umdOver", "mbg", "ilWater"] },
		dry: { n: "Too little water", why: "The roots can't supply the leaves, so they hang, curl, then go brown and fall.", chk: "The pot feels light, the soil is dry two inches down or has pulled away from the side of the pot.", fix: ["Water until it runs out of the bottom.", "Very dry soil lets water run past it: water several times, or stand the pot in a few inches of water until the top is damp.", "Pour away what is left in the saucer."], src: ["umdDry", "mbg", "ilWater"] },
		rot: { n: "Root rot", why: "A fungus that thrives in wet soil turns the roots to mush.", chk: "The plant wilts though the soil is wet. Roots are brown to black and soft, and the outside pulls off like a sleeve. It may smell bad.", fix: ["Cut away every soft root and stem and replant the healthy rest in fresh mix, in a clean pot with holes.", "Take cuttings from healthy shoots as a backup.", "If hardly any firm roots are left, throw it away."], src: ["umdRot", "umdDiag", "mbg"] },
		dim: { n: "Not enough light", why: "The plant stretches towards the light, grows pale and sheds older leaves.", chk: "Thin stems with long gaps, leaning to the window, small or pale new leaves, few flowers.", fix: ["Move it closer to the window or to a brighter one, or add a grow lamp (up to 16 hours a day).", "Check the spot with the Light helper."], src: ["umdDim", "umdLight", "mbg"] },
		sun: { n: "Sunburn", why: "Strong sun breaks down the green in the leaves.", chk: "Bleached, tan or brown patches on the side that faces the window, worse if the soil was dry too.", fix: ["Move it out of direct sun or hang a sheer curtain.", "Burnt patches don't heal: cut them off if you like.", "Moving a plant outside? Start with two hours of sun a day."], src: ["umdSun", "mbg"] },
		salt: { n: "Too much feed or salt build-up", why: "Leftover fertilizer and minerals from tap water collect in the soil and burn the root tips.", chk: "Brown tips or edges, a white crust on the soil or the outside of the pot.", fix: ["Run plenty of plain water through the pot three or four times and let it drain.", "For a small pot, change the soil instead.", "Feed less, and hardly at all in winter."], src: ["umdSalt", "mbg"] },
		air: { n: "Dry air", why: "Heated winter air is too dry for most house plants (cacti and succulents don't mind).", chk: "Only the tips or edges are brown and crisp, the soil is fine, and it started with the heating season.", fix: ["Stand the pot on a tray of pebbles and water, with the pot above the water line.", "Group plants together or run a humidifier.", "Move it away from radiators and vents."], src: ["umdTemp", "mbg", "rhs"] },
		tap: { n: "Chlorine or fluoride in tap water", why: "Some plants, such as spider plants, dracaenas and calatheas, get burnt tips from it.", chk: "Brown tips on one of those plants although water and air are right.", fix: ["Use rainwater or distilled water.", "Letting tap water stand for a day lets chlorine out.", "Never use water from a salt-based softener."], src: ["rhs", "wis", "ilWater"] },
		cold: { n: "Cold or a draught", why: "Most house plants come from the tropics: even temperatures above freezing can hurt them.", chk: "Leaves go dark, limp or drop within about a week of a cold night, an open window or a trip home from the shop.", fix: ["Keep it above 50 °F (10 °C), away from cold glass, doors and drawn curtains in winter.", "Cut off the damaged leaves once it has settled."], src: ["umdDiag", "mbg", "rhs"] },
		move: { n: "A change of place", why: "Less light, drier air or a new temperature makes many plants drop leaves at first.", chk: "It was moved, bought or brought indoors in the last few weeks, and soil and roots look fine.", fix: ["Leave it where it is and keep the watering steady: it usually adapts.", "Don't repot or feed it now."], src: ["mbg", "umdLight"] },
		old: { n: "Old leaves", why: "Lower leaves of many plants turn yellow and fall as new ones grow.", chk: "Only one or two of the lowest leaves, and the rest looks healthy.", fix: ["Nothing to do. Take the leaf off."], src: ["ncRubber"] },
		hungry: { n: "Short of food", why: "Soil in a pot runs out of nutrients.", chk: "The oldest leaves yellow from the edge inwards, growth is slow, and it has had no feed or fresh soil for a long time.", fix: ["Feed with a normal houseplant fertilizer at the strength on the label, from spring to autumn.", "Yellow new leaves with green veins point to too little iron instead."], src: ["mbg", "wis"] },
		bound: { n: "The pot is too small", why: "Roots fill the pot, so there is little soil left to hold water and food.", chk: "Roots come out of the holes or circle round the soil, and it dries out much faster than it used to.", fix: ["Repot in spring into a pot one to two inches wider.", "See the Pot helper."], src: ["wis", "psu", "csu"] },
		mites: { n: "Spider mites", why: "Tiny mites suck the leaves from below. They love warm, dry air.", chk: "Fine pale dots on the leaves and thin webbing. Tap a leaf over white paper: do dots the size of pepper grains move?", fix: ["Rinse the plant well, under the leaves too, and repeat it regularly.", "Keep it away from other plants.", "If that is not enough, use a spray made for house plants. Throw away a plant that is badly hit."], src: ["umdDiag", "mbg", "wis"] },
		mealy: { n: "Mealybugs", why: "Slow, waxy insects that suck sap.", chk: "White cotton-like tufts where leaves meet stems, under leaves or on the pot, often with sticky leaves.", fix: ["Move the plant away from the others.", "Dab each one with a cotton swab dipped in rubbing alcohol, without wetting the leaf.", "Many of them: insecticidal soap for house plants, more than once. A badly infested plant is best thrown away."], src: ["umdMealy", "umdDiag"] },
		scale: { n: "Scale insects", why: "Insects that sit still under a small shield and suck sap.", chk: "Brown, tan or white bumps on stems and under leaves that you can scrape off, and sticky leaves or floor.", fix: ["Keep the plant apart and pick or rub the bumps off.", "Use a product labelled for indoor plants if needed.", "A heavily infested plant is best thrown away."], src: ["umdScale", "mbg"] },
		aphid: { n: "Aphids", why: "Small soft insects that gather on new growth.", chk: "Clusters of insects about 1/8 inch long on tips and under leaves, twisted new leaves, sticky surfaces.", fix: ["Wash them off with a stream of water.", "If they come back, use a spray made for house plants."], src: ["mbg", "umdDiag"] },
		thrips: { n: "Thrips", why: "Very thin insects that scrape the leaf and drink the juice.", chk: "Silvery streaks on leaves or flowers and crippled new growth. The insects themselves are hard to see.", fix: ["Remove the worst leaves and flowers and rinse the plant.", "Keep it apart and use a product labelled for thrips on house plants."], src: ["mbg"] },
		white: { n: "Whiteflies", why: "Tiny white insects that suck sap.", chk: "A small white cloud flies up when you touch the plant, and there are flat pale discs under the leaves.", fix: ["Spray the undersides of the leaves with insecticidal soap labelled for that plant."], src: ["umdWhite", "mbg"] },
		gnat: { n: "Fungus gnats", why: "Their larvae live in soil that stays damp. The flies are a nuisance but do little harm to grown plants.", chk: "Tiny dark flies around the pot, the lamp or the window.", fix: ["Let the soil dry out more between waterings: the larvae die in dry soil.", "Yellow sticky traps catch the flies.", "A soil drench with Bti kills the larvae."], src: ["umdGnat", "mbg"] },
		spot: { n: "Leaf spot (fungus or bacteria)", why: "Germs settle on leaves that stay wet.", chk: "Round tan, reddish or black spots that grow and join up.", fix: ["Take off the spotted leaves and throw them away.", "Water the soil, not the leaves, early in the day.", "Give the plant more space and air."], src: ["umdSpot", "umdDiag"] },
		oedema: { n: "Water blisters (oedema)", why: "The roots took up water faster than the leaves could use it, and cells burst.", chk: "Small corky blisters, mostly under the leaves, that don't scrape off. Often after uneven watering.", fix: ["Water more evenly.", "The marks stay, but new leaves will be fine."], src: ["mbg"] },
		mildew: { n: "Powdery mildew", why: "A fungus that grows on top of the leaf.", chk: "White, flour-like spots that wipe off and spread.", fix: ["Pick off the affected leaves.", "Give the plant space and moving air, and keep the leaves dry."], src: ["umdMildew", "umdDiag"] },
		gray: { n: "Gray mold", why: "A fungus that starts on old flowers and leaves when it is cool and damp.", chk: "Fuzzy gray growth on tan patches or faded flowers.", fix: ["Remove old flowers and the affected parts.", "Keep the leaves dry and let air move around it."], src: ["umdGray", "umdDiag"] },
		virus: { n: "A virus", why: "Spread by sap on hands and tools and by insects. There is no cure.", chk: "A mosaic of light and dark green, yellow rings, and crippled growth that doesn't get better.", fix: ["Throw the plant away and don't take cuttings.", "Wash your hands and tools."], src: ["umdVirus", "umdDiag"] }
	};
	/* symptoms in the order of the picture sheet img/sym.webp (4 x 3): c = [cause, starting weight], best first */
	var SYMPTOMS = [
		{ id: "yellow", n: "Yellow leaves", d: "Leaves turn pale, then yellow", c: [["wet", 6], ["dry", 4], ["dim", 3], ["hungry", 3], ["old", 3], ["rot", 3], ["mites", 2], ["scale", 1], ["bound", 1]] },
		{ id: "tips", n: "Brown tips or edges", d: "Dry, crisp ends", c: [["air", 5], ["salt", 5], ["dry", 4], ["tap", 4], ["wet", 1]] },
		{ id: "droop", n: "Drooping, wilting", d: "The whole plant hangs", c: [["dry", 6], ["wet", 5], ["rot", 4], ["cold", 2], ["bound", 2]] },
		{ id: "spots", n: "Spots or patches", d: "Brown or black marks", c: [["spot", 5], ["sun", 4], ["cold", 2], ["oedema", 2], ["wet", 2], ["virus", 1]] },
		{ id: "leggy", n: "Long, thin stems", d: "Stretched, with gaps", c: [["dim", 8], ["salt", 1]] },
		{ id: "drop", n: "Leaves falling off", d: "Green or yellow ones", c: [["move", 5], ["wet", 4], ["dry", 4], ["cold", 4], ["dim", 3], ["scale", 1]] },
		{ id: "bleach", n: "Pale, bleached patches", d: "White, tan or papery", c: [["sun", 7], ["mites", 4], ["thrips", 2]] },
		{ id: "webs", n: "Fine webs, tiny dots", d: "Dusty, speckled leaves", c: [["mites", 9], ["thrips", 2]] },
		{ id: "cotton", n: "White fluff or powder", d: "Cotton tufts or flour", c: [["mealy", 7], ["mildew", 5], ["gray", 3], ["salt", 1]] },
		{ id: "bumps", n: "Bumps, sticky leaves", d: "Small shields, shiny film", c: [["scale", 8], ["aphid", 4], ["mealy", 4], ["white", 2], ["oedema", 2]] },
		{ id: "flies", n: "Little flies", d: "Around the pot or window", c: [["gnat", 8], ["white", 4]] },
		{ id: "mushy", n: "Soft, dark stem", d: "Mushy at the bottom", c: [["rot", 8], ["wet", 5], ["cold", 2]] },
		{ id: "curl", n: "Curled or twisted leaves", d: "Rolled up or crippled", c: [["dry", 5], ["air", 4], ["aphid", 4], ["thrips", 2], ["virus", 1]] }
	];
	/* quick checks that move the causes up or down */
	var QUESTIONS = [
		{ id: "soil", q: "How is the soil two inches down?", o: [["wet", "Wet", { wet: 6, rot: 5, gnat: 2, dry: -6, bound: -2 }], ["damp", "Lightly damp", { dry: -2 }], ["dry", "Dry", { dry: 6, bound: 2, wet: -5, rot: -4 }]] },
		{ id: "light", q: "How much sun does it get?", o: [["sun", "Sun shines on it", { sun: 5, dim: -5 }], ["bright", "Bright, no sun", { sun: -2, dim: -1 }], ["dark", "Rather dark", { dim: 5, wet: 1, sun: -5 }]] },
		{ id: "new", q: "What changed in the last month?", o: [["move", "Moved or new", { move: 5, cold: 1 }], ["cold", "Cold or a draught", { cold: 6 }], ["heat", "Heating came on", { air: 4, mites: 2, dry: 1 }], ["none", "Nothing", { move: -4, cold: -2 }]] },
		{ id: "where", q: "Which leaves?", o: [["low", "Only the lowest one or two", { old: 6, hungry: 1, virus: -1 }], ["new", "The new ones", { aphid: 2, thrips: 2, virus: 1, old: -6 }], ["all", "All over", { old: -4, wet: 1 }]] },
		{ id: "crust", q: "White crust on the soil or pot?", o: [["yes", "Yes", { salt: 6 }], ["no", "No", { salt: -2 }]] }
	];
	var api = { PLANTS: P, SOURCES: S, CAUSES: CAUSES, SYMPTOMS: SYMPTOMS, QUESTIONS: QUESTIONS };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESPlantData = api;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Plant Care (/plants): the page. Logic in lib.js (MESPlants), facts in data.js (MESPlantData). List in localStorage mes-plants:v1, photos in IndexedDB mes-plants. */
(function () {
	"use strict";
	var L = window.MESPlants, D = window.MESPlantData, $ = function (id) { return document.getElementById(id); }, root = $("pl"); if (!root || !L || !D) return;
	var KEY = "mes-plants:v1", BY = {}; D.PLANTS.forEach(function (p, i) { p.i = i; BY[p.id] = p; });
	var LIGHTW = ["Too dark", "Low", "Medium", "Bright", "Direct sun"], POTW = { s: "Small", m: "Medium", l: "Large" };
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

	/* ---------- store ---------- */
	var S = { plants: [], unit: /^(en-US|en-LR|my)/i.test(navigator.language || "") || !navigator.language ? "f" : "c", south: guessSouth(), at: "09:00", bell: false, told: "", sort: "next", tab: "mine" };
	function guessSouth() { try { return /^(Australia|Antarctica)|Auckland|Sao_Paulo|Buenos_Aires|Argentina|Santiago|Montevideo|Asuncion|Johannesburg|Harare|Maputo|Lima|La_Paz/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { return false; } }
	function load() {
		try {
			var o = JSON.parse(localStorage.getItem(KEY) || "null"); if (!o) return;
			["unit", "south", "at", "bell", "told", "sort", "tab"].forEach(function (k) { if (o[k] !== undefined) S[k] = o[k]; });
			S.plants = L.cleanBackup({ app: "mes-plants", plants: o.plants || [] }) || [];
		} catch (e) {}
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("This browser would not save the change (storage is full or blocked). Save a backup file."); } }
	function changed() { S.rev = (S.rev || 0) + 1; save(); drawMine(); if (cloud && cloud.linked(S)) cloud.changed(S); }
	window.addEventListener("storage", function (e) { if (e.key === KEY) { load(); drawMine(); } });
	function today() { return NOW || L.iso(new Date()); }
	var NOW = "";   // tests set a day through window.MESPlantsDebug

	/* ---------- photos ---------- */
	var URLS = {}, MEM = {};
	function db() { return new Promise(function (ok, no) { if (!window.indexedDB) return no(new Error("none")); var r = indexedDB.open("mes-plants", 1); r.onupgradeneeded = function () { r.result.createObjectStore("pic"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction("pic", mode), q = fn(t.objectStore("pic")); t.oncomplete = function () { d.close(); ok(q && q.result); }; t.onerror = t.onabort = function () { d.close(); no(t.error); }; }); }); }
	function getPic(id) { return MEM[id] ? Promise.resolve(MEM[id]) : tx("readonly", function (s) { return s.get(id); }).catch(function () { return null; }); }
	function putPic(id, blob) { if (URLS[id]) { URL.revokeObjectURL(URLS[id]); delete URLS[id]; } return tx("readwrite", function (s) { return s.put(blob, id); }).catch(function () { MEM[id] = blob; toast("The photo could not be stored and is lost when you close the page."); }); }
	function dropPic(id) { if (URLS[id]) { URL.revokeObjectURL(URLS[id]); delete URLS[id]; } delete MEM[id]; return tx("readwrite", function (s) { return s.delete(id); }).catch(function () {}); }
	function shrink(file, max) {
		return new Promise(function (ok, no) {
			var im = new Image(), u = URL.createObjectURL(file);
			im.onload = function () { var k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(function (b) { b ? ok(b) : no(new Error("empty")); }, "image/jpeg", 0.85); };
			im.onerror = function () { URL.revokeObjectURL(u); no(new Error("not a picture")); }; im.src = u;
		});
	}

	/* ---------- pictures ---------- */
	function sheet(name, cell) { return "background-image:url(/plants/img/" + name + ".webp);background-position:" + (cell % 4) * 33.3333 + "% " + Math.floor(cell / 4) * 33.3333 + "%"; }
	function pic(sp, cls) { return '<span class="pl-pic ' + (cls || "") + '"' + (sp ? ' style="' + sheet("s" + (Math.floor(sp.i / 16) + 1), sp.i % 16) + '"' : "") + ' aria-hidden="true">' + (sp ? "" : "&#x1FAB4;") + "</span>"; }
	function symPic(i, cls) { return '<span class="pl-pic ' + (cls || "") + '" style="' + sheet("sym", i) + '" aria-hidden="true"></span>'; }
	function myPic(my, cls) { return my.pic ? '<span class="pl-pic pl-photo ' + (cls || "") + '" data-photo="' + my.id + '" aria-hidden="true"></span>' : pic(BY[my.sp], cls); }
	function fillPhotos(el) { [].forEach.call(el.querySelectorAll("[data-photo]"), function (x) { var id = x.getAttribute("data-photo"); function set() { x.style.backgroundImage = "url(" + URLS[id] + ")"; } if (URLS[id]) return set(); getPic(id).then(function (b) { if (!b) return; if (!URLS[id]) URLS[id] = URL.createObjectURL(b); set(); }); }); }

	/* ---------- words ---------- */
	function days(n) { return n + (n === 1 ? " day" : " days"); }
	function whenW(left) { return left < -1 ? "Check the soil (" + days(-left) + " late)" : left <= 0 ? "Check the soil today" : left === 1 ? "Check tomorrow" : "Check in " + days(left); }
	function ago(n) { return n === null ? "never" : n <= 0 ? "today" : n === 1 ? "yesterday" : days(n) + " ago"; }
	function dayW(d) { return new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }
	function deg(f) { return S.unit === "c" ? L.cf(f) + " °C" : f + " °F"; }
	function degs(t) { return S.unit === "c" ? L.cf(t[0]) + " to " + L.cf(t[1]) + " °C" : t[0] + " to " + t[1] + " °F"; }
	function temps(s) { return S.unit === "c" ? s.replace(/(\d+)(?: (to|and) (\d+))? °F/g, function (m, a, w, b) { return b ? L.cf(+a) + " " + w + " " + L.cf(+b) + " °C" : L.cf(+a) + " °C"; }) : s; }
	function size(i) { return S.unit === "c" ? Math.round(i * 2.54) + " cm" : i + " in"; }
	function dist(ft) { return S.unit === "c" ? (ft * 0.3048).toFixed(1) + " m" : ft + " ft"; }
	function vol(ml) { return S.unit === "c" ? (ml < 1000 ? ml + " ml" : (ml / 1000).toFixed(1) + " l") : ml < 950 ? (Math.round(ml / 236.6 * 4) / 4 || 0.25) + (ml / 236.6 > 1.1 ? " cups" : " cup") : (ml / 946).toFixed(1) + " quarts"; }
	function vars(a) { return a.map(function (s) { return '<a href="' + s[1] + '" target="_blank" rel="noopener">' + esc(s[0]) + "</a>"; }).join(" · "); }

	/* ---------- toast ---------- */
	var tT; function toast(msg, undo) { var t = $("pl-toast"); t.innerHTML = "<span>" + esc(msg) + "</span>" + (undo ? ' <button type="button">Undo</button>' : ""); t.hidden = false; if (undo) t.querySelector("button").onclick = function () { t.hidden = true; undo(); }; clearTimeout(tT); tT = setTimeout(function () { t.hidden = true; }, undo ? 9000 : 5000); }

	/* ---------- tabs ---------- */
	var TABS = ["mine", "guide", "sick", "light"];
	function tab(t, focus) {
		if (TABS.indexOf(t) < 0) t = "mine"; S.tab = t; save();
		TABS.forEach(function (x) { var on = x === t, b = $("pl-t-" + x); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; $("pl-p-" + x).hidden = !on; if (on && focus) b.focus(); });
		if (t === "guide" && !$("pl-guide").firstChild) drawGuide(); if (t === "sick") { drawSelect(); drawSick(); } if (t === "light") { drawLight(); drawPot(); }
	}
	$("pl-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) tab(b.getAttribute("data-t")); });
	$("pl-tabs").addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); tab(TABS[(TABS.indexOf(S.tab) + d + 4) % 4], true); });
	function seg(id, get, set) { var el = $(id); function draw() { [].forEach.call(el.children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === get()); }); } el.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { set(b.getAttribute("data-v")); draw(); } }); draw(); return draw; }

	/* ---------- my plants ---------- */
	function st(my) { return L.status(BY[my.sp], my, today(), S.south); }
	function find(id) { return S.plants.find(function (p) { return p.id === id; }); }
	function put(p) { S.plants = S.plants.map(function (x) { return x.id === p.id ? p : x; }); }
	function look(my) { return L.CLASS[(BY[my.sp] || my).w || "top"].look; }
	function did(id, what) {
		var my = find(id); if (!my) return; var before = my, sp = BY[my.sp], n = L.record(sp, my, what, today(), S.south); put(n); changed();
		var s = st(n); toast((what === "wet" ? "Still wet, so wait. " : "Watered " + n.name + ". ") + "Next look: " + (s.left === 1 ? "tomorrow" : "in " + days(s.left)) + ".", function () { put(before); changed(); if (openId === id) openMine(id); });
		if (openId === id) openMine(id);
	}
	var ACT = '<div class="pl-acts" role="group" aria-label="How is the soil?"><button type="button" class="pl-a pl-a--wet" data-do="wet"><b>Still wet</b><small>wait</small></button><button type="button" class="pl-a pl-a--ok" data-do="ok"><b>Ready</b><small>watered</small></button><button type="button" class="pl-a pl-a--dry" data-do="dry"><b>Bone dry</b><small>watered</small></button></div>';
	function ring(s) { var c = 2 * Math.PI * 16, p = s.since === null ? 0 : 1 - s.part; return '<svg class="pl-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" class="pl-r0"/><circle cx="20" cy="20" r="16" class="pl-r1" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 20 20)"/><path d="M20 11c4 5.2 6 8 6 10.7a6 6 0 0 1-12 0C14 19 16 16.200 20 11z" class="pl-r2"/></svg>'; }
	function drawMine() {
		var all = S.plants.map(function (p) { return { p: p, s: st(p) }; }), due = all.filter(function (x) { return x.s.due; }).sort(function (a, b) { return a.s.left - b.s.left; }), T = $("pl-today");
		var bd = $("pl-badge"); bd.hidden = !due.length; bd.textContent = due.length; bd.setAttribute("aria-label", due.length + " to check today");
		if (!all.length) {
			T.innerHTML = '<div class="pl-hello"><h2>Which plant do you have?</h2><p>Tap one to add it. The page then tells you when to check its soil.</p><div class="pl-grid pl-grid--s">' + ["pothos", "monstera", "snake-plant", "peace-lily", "spider-plant", "moth-orchid", "aloe-vera", "boston-fern", "zz-plant", "jade-plant", "fiddle-leaf-fig"].map(function (id) { return tile(BY[id], "data-new"); }).join("") + '<button type="button" class="pl-tile pl-tile--more" data-new=""><span class="pl-pic" aria-hidden="true">+</span><b>Another plant</b></button></div></div>';
		} else {
			T.innerHTML = '<h2 class="pl-th">' + (due.length ? "Check the soil today: " + due.length : "Nothing to check today") + "</h2>" + (due.length
				? '<div class="pl-due">' + due.map(function (x) { return '<div class="pl-dc" data-id="' + x.p.id + '"><button type="button" class="pl-dp" data-open aria-label="Open ' + esc(x.p.name) + '">' + myPic(x.p) + '</button><div class="pl-dt"><b>' + esc(x.p.name) + "</b><small>" + (x.p.room ? esc(x.p.room) + " · " : "") + "last watered " + ago(x.s.since) + "</small><p>" + look(x.p) + "</p></div>" + ACT + "</div>"; }).join("") + "</div>"
				: '<p class="pl-ok">Next: ' + (function () { var n = all.slice().sort(function (a, b) { return a.s.left - b.s.left; })[0]; return "<b>" + esc(n.p.name) + "</b>, " + (n.s.left === 1 ? "tomorrow" : "in " + days(n.s.left)); })() + ".</p>");
		}
		$("pl-minebar").hidden = $("pl-tools").hidden = !all.length; $("pl-mq").hidden = all.length < 10; $("pl-sort").hidden = all.length < 2;
		var q = $("pl-mq").value.trim().toLowerCase(), list = all.filter(function (x) { return !q || (x.p.name + " " + x.p.room + " " + ((BY[x.p.sp] || {}).n || "")).toLowerCase().indexOf(q) >= 0; });
		var by = { next: function (a, b) { return a.s.left - b.s.left; }, name: function (a, b) { return a.p.name.localeCompare(b.p.name); }, room: function (a, b) { return (a.p.room || "~").localeCompare(b.p.room || "~") || a.s.left - b.s.left; } }[S.sort] || function () { return 0; };
		$("pl-mine").innerHTML = list.sort(by).map(function (x) { return '<button type="button" class="pl-tile pl-mt' + (x.s.due ? " is-due" : "") + '" data-id="' + x.p.id + '" data-open>' + myPic(x.p) + ring(x.s) + "<b>" + esc(x.p.name) + "</b><small>" + whenW(x.s.left) + (x.p.room ? "<br>" + esc(x.p.room) : "") + "</small></button>"; }).join("") || (q ? "<p>No plant found.</p>" : "");
		fillPhotos(T); fillPhotos($("pl-mine"));
	}
	$("pl-p-mine").addEventListener("click", function (e) {
		var n = e.target.closest("[data-new]"); if (n) { n.getAttribute("data-new") ? form(null, n.getAttribute("data-new")) : pick(); return; }
		var h = e.target.closest("[data-id]"); if (!h) return; var a = e.target.closest("[data-do]"); if (a) return did(h.getAttribute("data-id"), a.getAttribute("data-do")); if (e.target.closest("[data-open]")) openMine(h.getAttribute("data-id"));
	});
	$("pl-add").onclick = function () { pick(); }; $("pl-mq").addEventListener("input", drawMine);
	seg("pl-sort", function () { return S.sort; }, function (v) { S.sort = v; save(); drawMine(); });
	seg("pl-unit", function () { return S.unit; }, function (v) { S.unit = v; save(); });
	seg("pl-south", function () { return S.south ? "s" : "n"; }, function (v) { S.south = v === "s"; changed(); });

	/* ---------- dialog ---------- */
	var ov = $("pl-ov"), dlg = $("pl-dlg"), openId = "", back = null;
	function show(html, label) { if (ov.hidden) back = document.activeElement; dlg.innerHTML = '<button type="button" class="pl-x" aria-label="Close">&times;</button>' + html; dlg.setAttribute("aria-label", label); ov.hidden = false; dlg.scrollTop = 0; document.documentElement.classList.add("pl-lock"); fillPhotos(dlg); dlg.focus({ preventScroll: true }); }
	function hide() { if (ov.hidden) return; ov.hidden = true; dlg.innerHTML = ""; openId = ""; document.documentElement.classList.remove("pl-lock"); addr(""); if (back && back.isConnected) back.focus({ preventScroll: true }); }
	ov.addEventListener("pointerdown", function (e) { if (e.target === ov) hide(); });
	dlg.addEventListener("click", function (e) { if (e.target.closest(".pl-x")) hide(); });
	document.addEventListener("keydown", function (e) {
		if (ov.hidden) return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); hide(); return; }
		if (e.key === "Tab") { var f = [].filter.call(dlg.querySelectorAll("button,a[href],input,select,textarea,summary"), function (x) { return x.offsetParent && !x.disabled; }); if (!f.length) return; var a = document.activeElement; if (e.shiftKey && (a === f[0] || a === dlg)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
	}, true);
	function addr(p) { try { history.replaceState(history.state, "", location.pathname + (p ? "?p=" + p : "") + location.hash); } catch (e) {} }

	/* ---------- add / edit ---------- */
	function tile(p, attr) { return '<button type="button" class="pl-tile" ' + attr + '="' + p.id + '">' + pic(p) + "<b>" + esc(p.n) + "</b></button>"; }
	function pick() {
		show('<h2>Add a plant</h2><input type="search" class="tu-input" id="pl-pq" placeholder="Search 64 plants, or type your own name" aria-label="Search plants"><button type="button" class="tu-btn pl-own" id="pl-own"></button><div class="pl-grid pl-grid--s" id="pl-pl"></div>', "Add a plant");
		var q = $("pl-pq"), own = $("pl-own");
		function draw() { var v = q.value.trim(); $("pl-pl").innerHTML = L.find(D.PLANTS, v).map(function (p) { return tile(p, "data-s"); }).join("") || '<p class="tu-note">Not in the guide. Add it under your own name.</p>'; own.textContent = v ? "Add “" + v + "” as my own plant" : "My plant is not in the list"; }
		q.oninput = draw; own.onclick = function () { form(null, "", q.value.trim()); }; $("pl-pl").onclick = function (e) { var b = e.target.closest("[data-s]"); if (b) form(null, b.getAttribute("data-s")); }; draw(); if (matchMedia("(pointer:fine)").matches) q.focus();
	}
	function segHtml(id, label, list, val) { return '<div class="tu-field"><span class="tu-label">' + label + '</span><span class="tu-seg pl-fseg" data-f="' + id + '" role="group" aria-label="' + label + '">' + list.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (String(val) === String(o[0])) + '">' + o[1] + "</button>"; }).join("") + "</span></div>"; }
	function form(my, spId, name) {
		var isNew = !my, sp = BY[isNew ? spId : my.sp], v = my || { id: uid(), sp: spId || "", name: name || (sp ? sp.n : ""), room: "", pot: "m", light: sp ? Math.min(3, sp.l[1]) : 3, w: "top", note: "", k: 1, log: [], pic: false }, f = { pot: v.pot, light: v.light, w: v.w }, photo = null, drop = false;
		var rooms = S.plants.map(function (p) { return p.room; }).filter(function (r, i, a) { return r && a.indexOf(r) === i; }).concat(["Living room", "Kitchen", "Bedroom", "Bathroom", "Office", "Hall"]).filter(function (r, i, a) { return a.indexOf(r) === i; });
		show("<h2>" + (isNew ? "Add " + (sp ? esc(sp.n) : "your plant") : "Change " + esc(my.name)) + '</h2><div class="pl-form"><button type="button" class="pl-fp" id="pl-fp">' + myPic(v, "pl-big") + "<span>&#x1F4F7; " + (v.pic ? "Change photo" : "Add a photo") + '</span></button><input type="file" id="pl-ff" accept="image/*" hidden><div class="pl-ffs">' +
			'<div class="tu-field"><label for="pl-fn">Name</label><input class="tu-input" id="pl-fn" maxlength="60" value="' + esc(v.name) + '" placeholder="For example: Fern by the door"></div>' +
			'<div class="tu-field"><label for="pl-fr">Room</label><input class="tu-input" id="pl-fr" maxlength="40" value="' + esc(v.room) + '" list="pl-rooms"><datalist id="pl-rooms">' + rooms.map(function (r) { return '<option value="' + esc(r) + '">'; }).join("") + "</datalist></div>" +
			(isNew ? '<div class="tu-field"><label for="pl-fd">Last watered</label><input type="date" class="tu-input" id="pl-fd" max="' + today() + '"><small class="tu-note">Leave it empty if you don’t know.</small></div>' : "") +
			segHtml("pot", "Pot size", [["s", "Small<small>under " + size(5) + "</small>"], ["m", "Medium<small>" + (S.unit === "c" ? "13 to 23 cm" : "5 to 9 in") + "</small>"], ["l", "Large<small>over " + size(9) + "</small>"]], f.pot) +
			segHtml("light", "Light in this spot", [[1, "Low"], [2, "Medium"], [3, "Bright"], [4, "Sun"]], f.light) +
			(sp ? "" : segHtml("w", "When does it want water?", [["moist", "Always moist"], ["top", "Top inch dry"], ["dry", "Mostly dry"], ["bone", "Fully dry"]], f.w)) + '<p class="tu-note" id="pl-ffit"></p>' +
			'<div class="tu-field"><label for="pl-ft2">Notes</label><textarea class="tu-input" id="pl-ft2" rows="2" maxlength="500">' + esc(v.note) + "</textarea></div>" +
			'</div></div><div class="pl-btns pl-end">' + (v.pic ? '<button type="button" class="tu-btn tu-btn--ghost" id="pl-fx">Remove photo</button>' : "") + '<button type="button" class="tu-btn tu-btn--primary" id="pl-fok">' + (isNew ? "Add this plant" : "Save") + "</button></div>", isNew ? "Add a plant" : "Change plant");
		openId = "";
		function fitW() { var t = ""; if (sp) { var x = L.fit(sp, +f.light); t = x === "dark" ? "That is darker than this plant can take for long." : x === "sun" ? "Direct sun can burn this plant." : ""; } $("pl-ffit").textContent = t; }
		dlg.querySelectorAll("[data-f]").forEach(function (g) { g.onclick = function (e) { var b = e.target.closest("[data-v]"); if (!b) return; f[g.getAttribute("data-f")] = b.getAttribute("data-v"); [].forEach.call(g.children, function (c) { c.setAttribute("aria-pressed", c === b); }); fitW(); }; }); fitW();
		$("pl-fp").onclick = function () { $("pl-ff").click(); };
		$("pl-ff").onchange = function () { var file = this.files[0]; if (!file) return; shrink(file, 900).then(function (b) { photo = b; drop = false; var x = dlg.querySelector(".pl-fp .pl-pic"); if (!x) return; x.className = "pl-pic pl-photo pl-big"; x.textContent = ""; x.removeAttribute("data-photo"); x.style.cssText = "background-image:url(" + URL.createObjectURL(b) + ")"; }, function () { toast("That picture could not be opened."); }); };
		if ($("pl-fx")) $("pl-fx").onclick = function () { drop = true; photo = null; this.hidden = true; dlg.querySelector(".pl-fp .pl-pic").outerHTML = pic(sp, "pl-big"); };
		$("pl-fok").onclick = function () {
			var o = {}; for (var k in v) o[k] = v[k]; o.name = $("pl-fn").value.trim() || (sp ? sp.n : "My plant"); o.room = $("pl-fr").value.trim(); o.note = $("pl-ft2").value.trim(); o.pot = f.pot; o.light = +f.light; o.w = f.w; if (photo) o.pic = true; else if (drop) o.pic = false;
			if (isNew) { var d = $("pl-fd").value; if (d && !isNaN(L.num(d)) && L.diff(d, today()) >= 0) o = L.record(sp, o, "", d, S.south); }
			(photo ? putPic(o.id, photo) : drop ? dropPic(o.id) : Promise.resolve()).then(function () { if (isNew) S.plants = S.plants.concat([o]); else put(o); hide(); tab("mine"); changed(); toast(isNew ? "Added " + o.name + ". " + whenW(st(o).left) + "." : "Saved."); });
		};
	}

	/* ---------- one of my plants ---------- */
	function openMine(id) {
		var my = find(id); if (!my) return; var sp = BY[my.sp], s = st(my), log = my.log.slice().reverse();
		show('<div class="pl-one"><div>' + myPic(my, "pl-big") + '</div><div><h2>' + esc(my.name) + '</h2><p class="pl-sub">' + [my.room && esc(my.room), sp && my.name !== sp.n && esc(sp.n), POTW[my.pot] + " pot", LIGHTW[my.light] + " light"].filter(Boolean).join(" · ") + '</p><p class="pl-next' + (s.due ? " is-due" : "") + '">' + ring(s) + "<span><b>" + whenW(s.left) + "</b><br>" + look(my) + "</span></p>" + ACT +
			'<p class="tu-note">Gap now: about ' + days(s.every) + (my.k && Math.abs(my.k - 1) > 0.02 ? ", learned from what you found" : ", our first guess") + ". Last watered " + ago(s.since) + ".</p>" + (my.note ? '<p class="pl-notes">' + esc(my.note) + "</p>" : "") + '<div class="pl-btns">' + (sp ? '<button type="button" class="tu-btn" id="pl-o-g">Care guide</button>' : "") + '<button type="button" class="tu-btn" id="pl-o-s">What’s wrong with it?</button><button type="button" class="tu-btn tu-btn--ghost" id="pl-o-e">Change</button><button type="button" class="tu-btn tu-btn--ghost" id="pl-o-d">Delete</button></div></div></div>' +
			"<h3>History" + (log.length ? ' <button type="button" class="pl-mini" id="pl-o-u">Undo last</button>' : "") + "</h3>" + (log.length ? '<ul class="pl-log">' + log.slice(0, 40).map(function (e) { return "<li><i class='pl-dot pl-dot--" + (e.a === "wet" ? "wet" : e.s || "ok") + "'></i><b>" + dayW(e.d) + "</b> " + (e.a === "wet" ? "Still wet, not watered" : "Watered" + (e.s === "dry" ? ", it was bone dry" : e.s === "ok" ? ", just right" : "")) + "</li>"; }).join("") + "</ul>" : '<p class="tu-note">Nothing yet. Check the soil and tap what you find.</p>'), my.name);
		openId = id;
		dlg.querySelector(".pl-acts").onclick = function (e) { var a = e.target.closest("[data-do]"); if (a) did(id, a.getAttribute("data-do")); };
		if (sp) $("pl-o-g").onclick = function () { openGuide(sp.id); }; $("pl-o-e").onclick = function () { form(find(id)); }; $("pl-o-s").onclick = function () { hide(); sick.sp = "my:" + id; tab("sick"); };
		if ($("pl-o-u")) $("pl-o-u").onclick = function () { put(L.undo(find(id))); changed(); openMine(id); };
		$("pl-o-d").onclick = function () { var old = S.plants, p = find(id); S.plants = old.filter(function (x) { return x.id !== id; }); hide(); changed(); toast("Deleted " + p.name + ".", function () { S.plants = old; changed(); }); };   // the photo stays until the next visit, so Undo brings it back too
	}
	function sweep() { tx("readonly", function (s) { return s.getAllKeys(); }).then(function (keys) { (keys || []).forEach(function (k) { if (!find(k)) dropPic(k); }); }).catch(function () {}); }

	/* ---------- guide ---------- */
	var F = {}, FILT = [["pet", "Safe for cats and dogs"], ["dark", "Lives in low light"], ["easy", "OK if I forget to water"], ["sun", "Loves sun"], ["dryair", "Fine in dry air"]];
	$("pl-filt").innerHTML = FILT.map(function (f) { return '<button type="button" class="tu-chip" data-f="' + f[0] + '" aria-pressed="false">' + f[1] + "</button>"; }).join("");
	$("pl-filt").onclick = function (e) { var b = e.target.closest("[data-f]"); if (!b) return; var k = b.getAttribute("data-f"); F[k] = !F[k]; b.setAttribute("aria-pressed", F[k]); drawGuide(); };
	$("pl-gq").oninput = drawGuide;
	function dots(n, of, cls) { var h = "<u>" + (cls === "pl-dots--sun" ? "&#x2600;&#xFE0F;" : "&#x1F4A7;") + "</u>"; for (var i = 1; i <= of; i++) h += "<i" + (i <= n ? ' class="on"' : "") + "></i>"; return '<span class="pl-dots ' + cls + '" aria-hidden="true">' + h + "</span>"; }
	var WETN = { bog: 5, moist: 4, top: 3, half: 3, dry: 2, bone: 1, air: 1 };
	function drawGuide() {
		var list = L.find(D.PLANTS, $("pl-gq").value, F); $("pl-gcount").textContent = list.length === 64 ? "" : list.length ? list.length + (list.length === 1 ? " plant" : " plants") : "No plant found. Try fewer buttons or another name.";
		$("pl-guide").innerHTML = list.map(function (p) { return '<button type="button" class="pl-tile" data-g="' + p.id + '">' + pic(p) + "<b>" + esc(p.n) + "</b><small>" + dots(p.l[1], 4, "pl-dots--sun") + dots(WETN[p.w], 5, "pl-dots--water") + (p.c === 1 || p.d === 1 ? '<em class="pl-bad">Toxic to pets</em>' : p.c === 0 && p.d === 0 ? '<em class="pl-good">Pet safe</em>' : "") + "</small></button>"; }).join("");
	}
	$("pl-guide").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) openGuide(b.getAttribute("data-g")); };
	function fact(ic, h, big, txt) { return big || txt ? '<div class="pl-f"><h3><span aria-hidden="true">' + ic + "</span> " + h + "</h3>" + (big ? '<p class="pl-fb">' + big + "</p>" : "") + (txt ? "<p>" + txt + "</p>" : "") + "</div>" : ""; }
	function lightBar(l) { return '<span class="pl-lb" role="img" aria-label="Lives in ' + LIGHTW[l[0]].toLowerCase() + ", best in " + LIGHTW[l[1]].toLowerCase() + '">' + [1, 2, 3, 4].map(function (i) { return '<i class="' + (i === l[1] ? "best" : i >= l[0] && i < l[1] ? "ok" : "") + '">' + LIGHTW[i].replace("Direct sun", "Sun") + "</i>"; }).join("") + "</span>"; }
	function openGuide(id) {
		var p = BY[id]; if (!p) return; openId = "";
		var tox = p.c === undefined && p.k === undefined ? '<p class="pl-tox">We found no source that says whether it is safe for pets or children.</p>' : '<div class="pl-tox">' + [["c", "Cats"], ["d", "Dogs"], ["k", "Children"]].map(function (x) { var v = p[x[0]]; return v === undefined ? "" : '<span class="' + (v ? "pl-bad" : "pl-good") + '">' + (v ? "&#x26A0;&#xFE0E; " : "&#x2713; ") + x[1] + ": " + (v ? "harmful" : "not toxic") + "</span>"; }).join("") + (p.kt ? "<p>" + esc(p.kt) + "</p>" : "") + (p.c || p.d || p.k ? "<p>Someone ate it? Call your vet, doctor or poison line.</p>" : "") + "</div>";
		var hum = ["", "Dry air is fine", "Average", "Likes it humid"][p.h || 0];
		show('<div class="pl-one"><div>' + pic(p, "pl-big") + '</div><div><h2>' + esc(p.n) + '</h2><p class="pl-sub"><i>' + esc(p.s) + "</i><br>Also called " + esc(p.a) + "</p>" + tox + '<div class="pl-btns"><button type="button" class="tu-btn tu-btn--primary" id="pl-g-a">+ Add to my plants</button><button type="button" class="tu-btn" id="pl-g-l">Copy link</button></div></div></div><div class="pl-facts">' +
			fact("&#x2600;&#xFE0F;", "Light", lightBar(p.l), esc(p.lt)) + fact("&#x1F4A7;", "Water", { bog: "Always wet", moist: "Always lightly moist", top: "When the top inch is dry", half: "When the top third is dry", dry: "When it is mostly dry", bone: "When it is fully dry", air: "Dunk it weekly" }[p.w], esc(p.wt) + (p.win ? "<br><b>Winter:</b> " + esc(p.win) : "")) +
			fact("&#x1F321;&#xFE0F;", "Warmth", [p.t && degs(p.t), p.min && "not below " + deg(p.min)].filter(Boolean).join(", "), p.tt && esc(temps(p.tt))) + fact("&#x1F4A6;", "Air", hum, p.ht && esc(p.ht)) + fact("&#x1FAB4;", "Pot and soil", "", p.p && esc(p.p)) + fact("&#x1F33F;", "Feeding", "", p.f && esc(p.f)) + fact("&#x1F50D;", "Watch for", "", p.x && esc(p.x)) + '</div><p class="tu-note">Sources: ' + vars(L.sources(p)) + ".</p>", p.n);
		addr(id); $("pl-g-a").onclick = function () { addr(""); form(null, id); };
		$("pl-g-l").onclick = function () { var u = "https://mes.fm/plants?p=" + id, b = this; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { toast(u); }); };
	}

	/* ---------- what is wrong ---------- */
	var sick = { s: [], a: {}, sp: "" };
	$("pl-sym").innerHTML = D.SYMPTOMS.map(function (s, i) { return '<button type="button" class="pl-tile" data-y="' + s.id + '" aria-pressed="false">' + symPic(i) + "<b>" + s.n + "</b></button>"; }).join("");
	$("pl-sym").onclick = function (e) { var b = e.target.closest("[data-y]"); if (!b) return; var id = b.getAttribute("data-y"), i = sick.s.indexOf(id); if (i < 0) sick.s.push(id); else sick.s.splice(i, 1); drawSick(); };
	$("pl-jump").onclick = function () { $("pl-resh").scrollIntoView({ behavior: "smooth", block: "start" }); };
	$("pl-qs").innerHTML = D.QUESTIONS.map(function (q, i) { return '<div class="pl-q1">' + (i === 0 ? symPic(13, "pl-q1p") : "") + "<div><b>" + q.q + '</b><div class="tu-chips" data-q="' + q.id + '" role="group" aria-label="' + q.q + '">' + q.o.map(function (o) { return '<button type="button" class="tu-chip" data-v="' + o[0] + '" aria-pressed="false">' + o[1] + "</button>"; }).join("") + "</div></div></div>"; }).join("");
	$("pl-qs").onclick = function (e) { var b = e.target.closest("[data-v]"); if (!b) return; var q = b.parentNode.getAttribute("data-q"), v = b.getAttribute("data-v"); if (sick.a[q] === v) delete sick.a[q]; else sick.a[q] = v; drawSick(); };
	var selBuilt = false;
	function drawSelect() {
		var s = $("pl-sp"), mine = S.plants.map(function (p) { return '<option value="my:' + p.id + '">' + esc(p.name) + "</option>"; }).join("");
		s.innerHTML = '<option value="">Any plant</option>' + (mine ? '<optgroup label="My plants">' + mine + "</optgroup>" : "") + '<optgroup label="Guide">' + D.PLANTS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.n) + "</option>"; }).join("") + "</optgroup>"; s.value = sick.sp; if (s.selectedIndex < 0) { s.value = sick.sp = ""; }
		if (window.MESSelect && !selBuilt) { selBuilt = true; try { window.MESSelect.enhance(s, { placeholder: "Search plants", noun: "plants" }); } catch (e) {} } else s.dispatchEvent(new Event("mes-refresh"));
	}
	$("pl-sp").onchange = function () { sick.sp = this.value; drawSick(); };
	function sickPlant() { var v = sick.sp; if (v.indexOf("my:") === 0) { var m = find(v.slice(3)); return { my: m, sp: m && BY[m.sp] }; } return { sp: BY[v] }; }
	function drawSick() {
		[].forEach.call($("pl-sym").children, function (b) { b.setAttribute("aria-pressed", sick.s.indexOf(b.getAttribute("data-y")) >= 0); });
		[].forEach.call($("pl-qs").querySelectorAll("[data-v]"), function (b) { b.setAttribute("aria-pressed", sick.a[b.parentNode.getAttribute("data-q")] === b.getAttribute("data-v")); });
		var w = sickPlant(), r = L.rank(D, sick.s, sick.a, w.sp).slice(0, 6), max = r.length ? r[0].score : 1, R = $("pl-res"), open = {}; [].forEach.call(R.querySelectorAll("details[open]"), function (d) { open[d.getAttribute("data-c")] = 1; });
		R.innerHTML = r.length ? '<p class="tu-note">Most likely first. Check before you act.</p>' + r.map(function (x, i) { var c = D.CAUSES[x.id]; return '<details class="pl-c" data-c="' + x.id + '"' + (i === 0 || open[x.id] ? " open" : "") + '><summary><span class="pl-cn">' + (i + 1) + "</span><b>" + c.n + '</b><span class="pl-cb" aria-hidden="true"><i style="width:' + Math.max(8, Math.round(x.score / max * 100)) + '%"></i></span></summary><div>' + (x.id === "rot" || x.id === "wet" ? symPic(15, "pl-cp") : "") + "<p>" + c.why + "</p><p><b>Check:</b> " + c.chk + "</p><p><b>Do:</b></p><ul>" + c.fix.map(function (f) { return "<li>" + f + "</li>"; }).join("") + '</ul><p class="tu-note">Sources: ' + vars(c.src.map(function (k) { return D.SOURCES[k]; })) + "</p></div></details>"; }).join("") : '<div class="pl-empty">' + symPic(0, "pl-big") + "<p>Pick a picture. You can pick more than one.</p></div>";
		if (w.sp && r.length) R.insertAdjacentHTML("beforeend", '<p><button type="button" class="tu-btn" id="pl-sg">Care guide: ' + esc(w.sp.n) + "</button></p>"), $("pl-sg").onclick = function () { openGuide(w.sp.id); };
		$("pl-jump").hidden = !r.length; if (r.length) $("pl-jump").textContent = "Likely cause: " + D.CAUSES[r[0].id].n + " \u2193";
		if (!askDirty) $("pl-aq").value = question(w);
	}
	var askDirty = false, askPic = null, askWait = null; $("pl-aq").oninput = function () { askDirty = !!this.value.trim(); };
	function question(w) {
		var s = D.SYMPTOMS.filter(function (x) { return sick.s.indexOf(x.id) >= 0; }).map(function (x) { return x.n.toLowerCase(); }), a = D.QUESTIONS.filter(function (q) { return sick.a[q.id]; }).map(function (q) { return q.q + " " + q.o.find(function (o) { return o[0] === sick.a[q.id]; })[1] + "."; });
		var m = w.my, last = m && L.lastWater(m);
		return "What is wrong with my house plant" + (w.sp ? " (" + w.sp.n + ", " + w.sp.s + ")" : m ? " (" + m.name + ")" : "") + "? Please look at the photo.\n" + (s.length ? "I see: " + s.join(", ") + ".\n" : "") + (a.length ? a.join(" ") + "\n" : "") + (last ? "Last watered " + ago(L.diff(last, today())) + ".\n" : "") + "Give the likely causes in order, how I can check which one it is, and what to do. Use plain words and say how sure you are.";
	}
	$("pl-aphoto").onclick = function () { $("pl-afile").click(); };
	$("pl-afile").onchange = function () { var f = this.files[0]; if (f) askWait = shrink(f, 1400).then(function (b) { askPic = b; $("pl-aphoto").classList.add("has"); $("pl-aphoto").style.backgroundImage = "url(" + URL.createObjectURL(b) + ")"; $("pl-apic").textContent = "Change photo"; }, function () { toast("That picture could not be opened."); }); };
	/* the photo goes to /ai through IndexedDB "mes-handoff" (same browser, never uploaded here): the format of image-converter/lib.js */
	function handoff(blob) {
		return new Promise(function (ok, no) {
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), r = indexedDB.open("mes-handoff", 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onerror = function () { no(r.error); };
			r.onsuccess = function () { var t = r.result.transaction("h", "readwrite"); t.objectStore("h").put({ t: Date.now(), files: [{ name: "plant.jpg", type: "image/jpeg", blob: blob }] }, id); t.oncomplete = function () { r.result.close(); ok(id); }; t.onerror = function () { no(t.error); }; };
		});
	}
	$("pl-ago").onclick = function () {
		var url = "/ai?q=" + encodeURIComponent($("pl-aq").value.trim().slice(0, 4000)), w = null;
		if (!askPic && !askWait) { window.open(url, "_blank", "noopener"); return; }
		try { w = window.open("about:blank", "_blank"); } catch (e) {}
		function go(u) { if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = u; } else location.href = u; }
		Promise.resolve(askWait).then(function () { return handoff(askPic); }).then(function (id) { go(url + "&handoff=" + id); }, function () { go(url); });
	};

	/* ---------- light ---------- */
	var lt = { d: "S", ft: 4 }, RW = 640, RH = 300, X0 = 70, X1 = 610, FMAX = 25;
	function xOf(ft) { return X0 + (X1 - X0) * Math.sqrt(ft / FMAX); }   // near the window gets more room: that is where the light changes
	function ftOf(x) { var v = Math.pow(Math.max(0, Math.min(1, (x - X0) / (X1 - X0))), 2) * FMAX; return Math.max(0.5, Math.min(FMAX, Math.round(v * 2) / 2)); }
	seg("pl-dir", function () { return lt.d; }, function (v) { lt.d = v; drawLight(); });
	$("pl-ft").oninput = function () { lt.ft = +this.value; drawLight(); }; $("pl-block").onchange = drawLight;
	function drawLight() {
		var bl = $("pl-block").checked, lv = L.lightAt(lt.d, lt.ft, S.south, bl), h = "", prev = null, x0 = X0;
		var cut = []; for (var f = 0.5; f <= FMAX; f += 0.5) { var v = L.lightAt(lt.d, f, S.south, bl); if (v !== prev) { cut.push([f === 0.5 ? 0 : f - 0.5, v]); prev = v; } }
		cut.forEach(function (c, i) { var a = xOf(c[0]), b = i + 1 < cut.length ? xOf(cut[i + 1][0]) : X1 + 30, m = (a + b) / 2; h += '<rect x="' + a + '" y="250" width="' + (b - a) + '" height="34" class="pl-z pl-z' + c[1] + (c[1] === lv ? " on" : "") + '"/>' + (b - a > 74 ? '<text x="' + m + '" y="272" text-anchor="middle" class="pl-zt pl-zt' + c[1] + '">' + ["Dark", "Low", "Medium", "Bright", "Sun"][c[1]] + "</text>" : ""); });
		var far = 0; cut.forEach(function (c, i) { if (c[1] > 0) far = i + 1 < cut.length ? cut[i + 1][0] : FMAX; }); var bx = xOf(Math.max(1, far)), x = xOf(lt.ft), sun = L.lightAt(lt.d, 0.5, S.south, false);
		$("pl-room").innerHTML = '<svg viewBox="0 0 ' + RW + " " + RH + '" role="img" aria-label="A room with a window on the left and a plant ' + dist(lt.ft) + ' away: ' + LIGHTW[lv] + ' light"><defs><linearGradient id="pl-beam" x1="0" x2="1"><stop offset="0" stop-color="#ffd54a" stop-opacity="' + (bl ? 0.35 : 0.3 + sun * 0.15) + '"/><stop offset="1" stop-color="#ffd54a" stop-opacity="0"/></linearGradient><clipPath id="pl-pc"><rect width="130" height="130"/></clipPath></defs>' +
			'<rect width="' + RW + '" height="' + RH + '" class="pl-wall"/><rect y="250" width="' + RW + '" height="50" class="pl-floor"/><rect width="58" height="250" class="pl-out"/><circle cx="28" cy="' + (sun === 4 ? 60 : sun === 3 ? 90 : 130) + '" r="' + (10 + sun * 2) + '" class="pl-sun"' + (sun < 3 ? ' opacity=".45"' : "") + "/>" + (bl ? '<path d="M4 250V150q10-40 26-40t24 40v100z" class="pl-tree"/>' : "") +
			'<rect x="52" width="14" height="250" class="pl-frame"/><rect x="54" y="42" width="10" height="160" class="pl-glass"/><path d="M66 42L' + bx + " 250H66z" + '" fill="url(#pl-beam)"/>' + h +
			'<g class="pl-drag" id="pl-drag" transform="translate(' + (x - 55) + ' 141)"><rect width="110" height="110" fill="transparent"/><g class="pl-pg"><path d="M55 74C50 40 30 34 22 40c2 18 16 26 33 30zM55 74C60 34 82 28 92 34c-2 22-20 30-37 34zM55 74C48 44 52 18 58 10c12 16 8 44-3 64z"/><path d="M35 74h40l-6 34H41z" class="pl-pot0"/><path d="M32 70h46v9H32z" class="pl-pot1"/></g></g></svg>';
		$("pl-ft").value = lt.ft; $("pl-ftv").textContent = dist(lt.ft);
		$("pl-lout").innerHTML = '<b class="pl-lv pl-lv' + lv + '">' + (lv ? LIGHTW[lv] + (lv < 4 ? " light" : "") : "Too dark") + "</b> " + ["No plant does well here without a grow lamp.", "Enough for shade plants. They grow slowly.", "Good for many leafy plants.", "The best place for most house plants. Little or no hard sun.", "Sun shines right on it: great for cacti and succulents, too strong for many leafy plants."][lv];
		var like = lv ? D.PLANTS.filter(function (p) { return L.fit(p, lv) === "good" && (p.l[1] === lv || lv === 1); }) : []; if (lv === 1) like = D.PLANTS.filter(function (p) { return p.l[0] === 1; });
		$("pl-likes").innerHTML = like.length ? like.map(function (p) { return tile(p, "data-g"); }).join("") : '<p class="tu-note">Move it closer to the window.</p>';
	}
	$("pl-likes").onclick = $("pl-guide").onclick;
	(function () { var on = false, el = $("pl-room"); function mv(e) { var r = el.firstChild.getBoundingClientRect(); lt.ft = ftOf((e.clientX - r.left) / r.width * RW); drawLight(); }
		el.addEventListener("pointerdown", function (e) { if (e.button) return; on = true; try { el.setPointerCapture(e.pointerId); } catch (x) {} mv(e); e.preventDefault(); }); el.addEventListener("pointermove", function (e) { if (on) mv(e); }); ["pointerup", "pointercancel"].forEach(function (t) { el.addEventListener(t, function () { on = false; }); }); })();

	/* ---------- pot ---------- */
	$("pl-pot").oninput = drawPot; $("pl-signs").onchange = drawPot;
	function potSvg(cx, d, k, cls, label) { var w = d * k, h = w * 0.86, y = 178 - h; return '<path d="M' + (cx - w / 2) + " " + (y + w * 0.1) + "h" + w + "l" + -w * 0.13 + " " + h * 0.88 + "h" + -w * 0.74 + 'z" class="pl-pot0 ' + cls + '"/><rect x="' + (cx - w / 2 - w * 0.03) + '" y="' + y + '" width="' + w * 1.06 + '" height="' + w * 0.18 + '" rx="2" class="pl-pot1 ' + cls + '"/><text x="' + cx + '" y="198" text-anchor="middle" class="pl-pt">' + label + "</text>"; }
	function drawPot() {
		var d = +$("pl-pot").value, up = L.potUp(d), k = 150 / Math.max(up[1], 8), n = 0; [].forEach.call($("pl-signs").querySelectorAll("input:checked"), function (x) { n += +x.getAttribute("data-s"); });
		$("pl-potv").textContent = size(d);
		$("pl-pots").innerHTML = '<svg viewBox="0 0 420 206" role="img" aria-label="Pot now ' + size(d) + ", next pot " + size(up[0]) + " to " + size(up[1]) + '">' + potSvg(110, d, k, "", "Now: " + size(d)) + '<path d="M196 110h26m-9-9l9 9-9 9" class="pl-arr"/>' + potSvg(318, up[1], k, "pl-ghost", "") + potSvg(318, up[0], k, "", "Next: " + size(up[0]) + " to " + size(up[1])) + "</svg>";
		$("pl-potout").innerHTML = "<b>" + (n >= 3 ? "Yes, repot it in spring" : n ? "Maybe: slide the plant out and look at the roots" : "No sign yet: leave it where it is") + "</b><br>A pot of " + size(d) + " needs roughly " + vol(L.waterMl(d)) + " of water at a time.";
	}

	/* ---------- reminders ---------- */
	function down(name, text, type) { var a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type: type })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
	function events() { return S.plants.map(function (p) { var s = st(p); return { id: p.id, title: "Check the soil: " + p.name + (p.room ? " (" + p.room + ")" : ""), note: look(p) + "\nThen tell the page what you found: https://mes.fm/plants", day: s.due ? today() : s.next, every: s.every }; }); }
	$("pl-at").onchange = function () { if (/^\d\d:\d\d$/.test(this.value)) { S.at = this.value; S.told = ""; save(); } };
	$("pl-ics").onclick = function () { if (!S.plants.length) return toast("Add a plant first."); down("plants.ics", L.ics(events(), S.at, new Date().toISOString().replace(/[-:]|\.\d+/g, "")), "text/calendar;charset=utf-8"); };
	function bell() { var p = "Notification" in window ? Notification.permission : "none"; $("pl-bell").setAttribute("aria-pressed", !!S.bell); $("pl-bell").classList.toggle("tu-btn--primary", !!S.bell); if (S.bell) $("pl-bellmsg").textContent = p === "granted" ? "On. An alert shows at " + S.at + " while this page is open somewhere." : "On, but this browser doesn’t allow pop-up alerts for the page, so it shows inside the page only."; }
	$("pl-bell").onclick = function () { S.bell = !S.bell; S.told = ""; save(); if (S.bell && "Notification" in window && Notification.permission === "default") Notification.requestPermission().then(bell); bell(); if (!S.bell) $("pl-bellmsg").textContent = "Off. A calendar file works even when the browser is closed."; };
	function tick() {
		var d = new Date(), t = today(); if (tick.day && tick.day !== t) drawMine(); tick.day = t;
		if (!S.bell || S.told === t || ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) < S.at) return;
		var due = S.plants.filter(function (p) { return st(p).due; }); S.told = t; save(); if (!due.length) return;
		var txt = due.map(function (p) { return p.name; }).slice(0, 6).join(", ") + (due.length > 6 ? " and more" : ""); toast("Check the soil today: " + txt);
		if ("Notification" in window && Notification.permission === "granted") try { var n = new Notification("Check the soil today", { body: txt, icon: "/plants/img/logo.png", tag: "mes-plants" }); n.onclick = function () { window.focus(); tab("mine"); n.close(); }; } catch (e) {}
	}
	setInterval(tick, 30000); document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });

	/* ---------- backup and cloud ---------- */
	function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsDataURL(blob); }); }
	function pack() {
		var pics = {}; return Promise.all(S.plants.map(function (p) { return p.pic ? getPic(p.id).then(function (b) { return b && b64(b).then(function (s) { pics[p.id] = s; }); }) : null; })).then(function () { return JSON.stringify({ app: "mes-plants", v: 1, saved: today(), unit: S.unit, south: S.south, plants: S.plants, photos: pics }); });
	}
	function unpack(text, replace) {
		var o; try { o = JSON.parse(text); } catch (e) { return Promise.reject(new Error("This is not a MES Plant Care backup.")); }
		var list = L.cleanBackup(o); if (!list) return Promise.reject(new Error("This is not a MES Plant Care backup."));
		var ph = o.photos && typeof o.photos === "object" ? o.photos : {};
		return Promise.all(list.map(function (p) { var s = ph[p.id]; if (!p.pic || typeof s !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) { if (!find(p.id) || !find(p.id).pic) p.pic = false; return; } var bin = atob(s.slice(s.indexOf(",") + 1)), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return putPic(p.id, new Blob([u], { type: s.slice(5, s.indexOf(";")) })); })).then(function () { S.plants = replace ? list : L.merge(S.plants, list); changed(); return list.length; });
	}
	$("pl-save").onclick = function () { pack().then(function (t) { down("mes-plants-" + today() + ".json", t, "application/json"); }); };
	$("pl-open").onclick = function () { $("pl-file").click(); };
	$("pl-file").onchange = function () { var f = this.files[0], me = this, old = S.plants; if (!f) return; f.text().then(function (t) { return unpack(t); }).then(function (n) { toast(n + (n === 1 ? " plant" : " plants") + " loaded.", function () { S.plants = old; changed(); }); }, function (e) { toast(e.message); }).then(function () { me.value = ""; }); };
	var cloud = null;
	function cloudInit() {
		if (cloud || !window.MESCloud) return;
		try {
			cloud = window.MESCloud.attach({ app: "plants", folder: "MES Apps/Plants", what: "plant list", title: "Plant Care", defExt: "json", btnClass: "tu-btn", mount: $("pl-files"), toast: function (m) { toast(m); }, exts: [".json"], accept: [{ description: "MES Plant Care list", accept: { "application/json": [".json"] } }],
				doc: function () { return S; }, name: function () { return "my-plants.json"; }, writeName: function (n) { return /\.json$/i.test(n || "") ? n : "my-plants.json"; },
				bytes: function () { var r = S.rev || 0; return pack().then(function (t) { S.tryRev = r; return new TextEncoder().encode(t); }); },
				open: function (u8) { return unpack(new TextDecoder().decode(u8), true).then(function () { S.okRev = S.rev; return S; }); },
				dirty: function () { return (S.rev || 0) !== (S.okRev || 0); }, markDirty: function () { S.rev = (S.rev || 0) + 1; }, saved: function () { S.okRev = S.tryRev; }, replaces: true });
		} catch (e) { cloud = null; }
	}

	/* ---------- start ---------- */
	load(); [["pl-unit", S.unit], ["pl-south", S.south ? "s" : "n"], ["pl-sort", S.sort]].forEach(function (x) { [].forEach.call($(x[0]).children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === x[1]); }); });
	$("pl-at").value = S.at; bell(); drawMine(); sweep(); tick();
	var want = /[?&]p=([a-z0-9-]+)/.exec(location.search), wt = /[?&]tab=(\w+)/.exec(location.search); tab(want ? "guide" : wt ? { guide: "guide", wrong: "sick", light: "light" }[wt[1]] || "mine" : S.tab); if (want && BY[want[1]]) openGuide(want[1]);
	function late() { cloudInit(); if (window.MESPanel) window.MESPanel.add($("pl-app"), { bar: $("pl-vb"), title: "Plant care", step: false, remember: "plants" }); if (S.tab === "sick") drawSelect(); }
	if (document.readyState === "complete") late(); else window.addEventListener("load", late);
	window.MESPlantsDebug = { S: S, day: function (d) { NOW = d; drawMine(); }, pack: pack, unpack: unpack, tick: tick, events: events, sick: sick };
})();
