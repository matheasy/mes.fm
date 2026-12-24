/* MESStreamPrep: pure rules for the private livestream checklist (mes.fm/stream-prep).
   Runs in the page and in node (tool_apps_src/stream-prep-tests.js).
   State (localStorage mes-stream-prep:v1):
     {v:1, ch, curs:{mes, truth}, tpl:{mes:[item], truth:[item]}, tu:{mes, truth}, runs:[run]}
     ch = the open tab; curs = the stream open in each tab (cur = the older single value, migrated).
     item = {id, ph, t, how, url}
     run  = {id, ch, name, date, items:[item], done:{itemId: ms}, notes, c, u} */
(function (root) {
	"use strict";
	var P = {};

	P.CHANNELS = {
		mes: { name: "Math Q/A (@mes)", short: "Math Q/A", odysee: "@mes:8", hive: "mes" },
		truth: { name: "MES Truth (@mestruth)", short: "MES Truth", odysee: "@mestruth:9", hive: "mestruth" }
	};
	P.PHASES = [
		["day", "1. Set up the pages"],
		["obs", "2. OBS and chat"],
		["live", "3. On the day"],
		["after", "4. After"]
	];
	var OLD_PHASE = { days: "day", hour: "live" }; // lists made before 2026-12-23 had six sections
	P.PHASE_IDS = P.PHASES.map(function (p) { return p[0]; });

	// seed list; [phase, title, how, url, only ("mes" | "truth" | omitted = both)]
	function rows(ch) {
		var c = P.CHANNELS[ch];
		var truth = ch === "truth";
		var R = [
			truth ? ["day", "Trailer page", "Trailer video / mes.fm trailer page up and linked.", ""] : null,
			["day", "YouTube scheduled", "Title, thumbnail, playlist, description with the reminder link.", "https://studio.youtube.com/"],
			["day", "Rumble scheduled", "Same title and full description, thumbnail, Later time. You tick the two terms boxes and Submit.", "https://rumble.com/live?template=0"],
			["day", "X scheduled", "Producer: Create broadcast, source Prism Live Studio / OBS, Start later.", "https://studio.x.com/producer"],
			truth ? null : ["day", "BitChute saved", "Title, full description, thumbnail, Save.", "https://www.bitchute.com/live"],
			["day", "Odysee published", "Channel " + c.odysee + ", details, Scheduled time. The Visibility step publishes.", "https://odysee.com/$/livestream"],
			["day", "3Speak template updated", "Title, thumbnail, tags, description WITHOUT the MES / Donate footer.", "https://3speak.tv/openpods?tab=templates"],
			["day", "Twitch title updated", "Edit Stream Info: title and go-live notification.", "https://dashboard.twitch.tv/u/matheasysolutions/stream-manager"],
			truth ? ["day", "Hive notes post published", "InLeo first, then edits on PeakD.", "https://inleo.io/"] : null,
			["day", "mes.fm page up with every watch link", truth ? "Notes page mirrored, hub list updated, pushed." : "Page + /math-qa list, pushed with GitHub Desktop.", truth ? "https://mes.fm/livestreams" : "https://mes.fm/math-qa"],
			["day", "Telegram post with the real links", "MES Links: every stream link + the mes.fm page.", "https://t.me/meslinks"],
			truth
				? ["day", "3Speak Pro: buy the 1-time 24-hour Pro", "@mestruth has no Pro; without it the stream stops at 30 minutes.", "https://3speak.tv/wallet/mestruth"]
				: ["day", "3Speak Pro still active", "OBS can only stream to 3Speak with Pro.", "https://3speak.tv/wallet/mes"],
			truth ? null : ["day", "InLeo Premium still active", "", "https://inleo.io/premium"],

			["obs", "3Speak target on " + (truth ? "@mestruth" : "@mes"), "Multiple output > 3Speak > Modify: server https://live.3speak.tv/whip/" + c.hive + "/" + (truth ? "<template>" : "mes-math-qa") + ", Bearer Token = this account's stream secret.", "https://3speak.tv/openpods?tab=templates"],
			["obs", "Odysee target on " + c.odysee, "Paste the " + c.odysee + " stream key (switch Odysee's default channel first).", "https://odysee.com/$/livestream"],
			truth
				? ["obs", "BitChute target OFF", "MES Truth never streams to BitChute.", ""]
				: ["obs", "BitChute target ON", "", ""],
			["obs", "Chat dock links in OBS", "Docks > All Chats > settings: this stream's YouTube link, " + c.odysee + ", Rumble chat popup link" + (truth ? "" : ", BitChute link") + ", 3Speak chat link. Then Save and reconnect.", "https://mes.fm/stream-chat/dock"],

			["live", "OBS: pick this YouTube broadcast", "Manage Broadcast on " + (truth ? "@mestruth" : "@mes") + ".", ""],
			["live", "Mic test", "Right mic, level in the green band.", "https://mes.fm/mic-test"],
			["live", "Scenes work, notes page open", "Starting soon, camera, screen share.", ""],
			["live", "Start streaming + all targets", "Start 3Speak first: error 401 = wrong secret or no Pro.", ""],
			["live", "Every site is live and chat arrives", "YouTube, Rumble, Odysee, X, Twitch, 3Speak" + (truth ? "" : ", BitChute") + ". Send as " + (truth ? "MES Truth" : "Math Easy Solutions") + ".", "https://mes.fm/stream-chat/dock"],

			["after", "Stop the stream and all targets", "", ""],
			["after", "3Speak replay posted, mes.fm page plays it", "", ""],
			["after", "YouTube timestamps", "", "https://studio.youtube.com/"],
			["after", "Replay links on mes.fm, PeakD and Telegram", "", ""],
			["after", "Stats post and page", "", ""]
		];
		return R.filter(Boolean);
	}

	P.slug = function (s) {
		return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
	};
	P.seed = function (ch) {
		var seen = {};
		return rows(ch).map(function (r) {
			var id = P.slug(r[1]), n = 2;
			while (seen[id]) id = P.slug(r[1]) + "-" + n++;
			seen[id] = 1;
			return { id: id, ph: r[0], t: r[1], how: r[2] || "", url: r[3] || "" };
		});
	};

	var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
	P.uid = uid;

	P.cleanItem = function (x) {
		if (!x || typeof x !== "object") return null;
		var t = String(x.t || "").trim().slice(0, 200);
		if (!t) return null;
		var ph = OLD_PHASE[x.ph] || x.ph;
		if (P.PHASE_IDS.indexOf(ph) < 0) ph = "day";
		var url = String(x.url || "").trim().slice(0, 500);
		if (url && !/^https?:\/\//i.test(url) && !/^\//.test(url)) url = "https://" + url;
		return { id: String(x.id || uid()).slice(0, 60), ph: ph, t: t, how: String(x.how || "").slice(0, 1500), url: url };
	};
	function cleanList(a) {
		var seen = {}, out = [];
		(Array.isArray(a) ? a : []).forEach(function (x) {
			var c = P.cleanItem(x);
			if (!c || seen[c.id]) return;
			seen[c.id] = 1;
			out.push(c);
		});
		return out;
	}
	P.cleanRun = function (r) {
		if (!r || typeof r !== "object" || !r.id) return null;
		var items = cleanList(r.items), ids = {};
		items.forEach(function (i) { ids[i.id] = 1; });
		var done = {};
		Object.keys(r.done || {}).forEach(function (k) { if (ids[k] && +r.done[k] > 0) done[k] = +r.done[k]; });
		return {
			id: String(r.id).slice(0, 60), ch: P.CHANNELS[r.ch] ? r.ch : "mes",
			name: String(r.name || "").slice(0, 200), date: /^\d{4}-\d\d-\d\d$/.test(r.date || "") ? r.date : "",
			items: items, done: done, notes: String(r.notes || "").slice(0, 20000),
			c: +r.c || Date.now(), u: +r.u || +r.c || Date.now()
		};
	};
	P.normalize = function (s) {
		s = s && typeof s === "object" ? s : {};
		var o = { v: 1, ch: P.CHANNELS[s.ch] ? s.ch : "mes", tpl: {}, tu: {}, runs: [], curs: {} };
		Object.keys(P.CHANNELS).forEach(function (ch) {
			var l = s.tpl && Array.isArray(s.tpl[ch]) ? cleanList(s.tpl[ch]) : null;
			o.tu[ch] = s.tu && +s.tu[ch] || 0;
			o.tpl[ch] = o.tu[ch] && l && l.length ? l : P.seed(ch); // a list never edited follows the default
		});
		(Array.isArray(s.runs) ? s.runs : []).forEach(function (r) { r = P.cleanRun(r); if (r) o.runs.push(r); });
		o.runs.sort(function (a, b) { return b.c - a.c; });
		Object.keys(P.CHANNELS).forEach(function (ch) {
			var mine = o.runs.filter(function (r) { return r.ch === ch; });
			var want = [s.curs && s.curs[ch], s.cur].filter(function (id) { return mine.some(function (r) { return r.id === id; }); })[0];
			o.curs[ch] = want || (mine[0] ? mine[0].id : "");
		});
		return o;
	};

	P.newRun = function (s, ch, name, date) {
		ch = P.CHANNELS[ch] ? ch : s.ch;
		var now = Date.now();
		var r = { id: uid(), ch: ch, name: name || "", date: date || "", items: s.tpl[ch].map(function (i) { return Object.assign({}, i); }), done: {}, notes: "", c: now, u: now };
		s.runs.unshift(r);
		s.curs[ch] = r.id;
		s.ch = ch;
		return r;
	};
	P.run = function (s) { for (var i = 0; i < s.runs.length; i++) if (s.runs[i].id === s.curs[s.ch]) return s.runs[i]; return null; };
	P.open = function (s, id) { s.runs.forEach(function (r) { if (r.id === id) { s.ch = r.ch; s.curs[r.ch] = id; } }); };
	P.next = function (r) { // first unticked step, in section order
		var hit = null;
		P.PHASE_IDS.forEach(function (ph) { r.items.forEach(function (i) { if (!hit && i.ph === ph && !r.done[i.id]) hit = i; }); });
		return hit;
	};
	// the next scheduled stream of a tab (mes.fm/reminder/upcoming.json) that has no checklist yet -> {name, date} or null
	P.upcoming = function (s, ch, list) {
		var u = (Array.isArray(list) ? list : []).filter(function (x) {
			return x && x.title && x.start && (/Math Q\/A/i.test(x.title) ? "mes" : "truth") === ch && !s.runs.some(function (r) { return r.name.trim() === String(x.title).trim(); });
		}).sort(function (a, b) { return a.start < b.start ? -1 : 1; })[0];
		if (!u) return null;
		return { name: String(u.title), date: new Date(u.start).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" }) };
	};

	P.progress = function (r) {
		var out = { done: 0, all: 0, ph: {} };
		if (!r) return out;
		r.items.forEach(function (i) {
			var p = out.ph[i.ph] || (out.ph[i.ph] = { done: 0, all: 0 });
			p.all++; out.all++;
			if (r.done[i.id]) { p.done++; out.done++; }
		});
		return out;
	};
	P.toggle = function (r, id, on) {
		if (on === undefined) on = !r.done[id];
		if (on) r.done[id] = Date.now(); else delete r.done[id];
		r.u = Date.now();
	};

	// list edits apply to the channel's template AND the current run (same item ids)
	function lists(s, r) { var a = [s.tpl[r.ch]]; a.push(r.items); return a; }
	P.addItem = function (s, r, ph, t, how, url) {
		var it = P.cleanItem({ id: uid(), ph: ph, t: t, how: how, url: url });
		if (!it) return null;
		lists(s, r).forEach(function (l) {
			var at = -1;
			l.forEach(function (x, i) { if (x.ph === ph) at = i; });
			if (at < 0) { // after the last item of an earlier phase
				var pi = P.PHASE_IDS.indexOf(ph);
				l.forEach(function (x, i) { if (P.PHASE_IDS.indexOf(x.ph) < pi) at = i; });
			}
			l.splice(at + 1, 0, Object.assign({}, it));
		});
		s.tu[r.ch] = r.u = Date.now();
		return it;
	};
	P.editItem = function (s, r, id, patch) {
		var ok = false;
		lists(s, r).forEach(function (l) {
			l.forEach(function (x, i) {
				if (x.id !== id) return;
				var c = P.cleanItem(Object.assign({}, x, patch, { id: id }));
				if (c) { l[i] = c; ok = true; }
			});
		});
		if (ok) s.tu[r.ch] = r.u = Date.now();
		return ok;
	};
	P.removeItem = function (s, r, id) {
		lists(s, r).forEach(function (l) {
			for (var i = l.length - 1; i >= 0; i--) if (l[i].id === id) l.splice(i, 1);
		});
		delete r.done[id];
		s.tu[r.ch] = r.u = Date.now();
	};
	// move within its phase (dir -1 up / +1 down); returns true when it moved
	P.moveItem = function (s, r, id, dir) {
		var moved = false;
		lists(s, r).forEach(function (l) {
			var i = -1;
			l.forEach(function (x, k) { if (x.id === id) i = k; });
			if (i < 0) return;
			var j = i + dir;
			while (j >= 0 && j < l.length && l[j].ph !== l[i].ph) j += dir;
			if (j < 0 || j >= l.length) return;
			var x = l.splice(i, 1)[0];
			l.splice(j, 0, x);
			moved = true;
		});
		if (moved) s.tu[r.ch] = r.u = Date.now();
		return moved;
	};
	P.resetTemplate = function (s, ch) { s.tpl[ch] = P.seed(ch); s.tu[ch] = Date.now(); };

	P.removeRun = function (s, id) {
		s.runs = s.runs.filter(function (r) { return r.id !== id; });
		Object.keys(s.curs).forEach(function (ch) {
			if (s.curs[ch] === id) s.curs[ch] = (s.runs.filter(function (r) { return r.ch === ch; })[0] || { id: "" }).id;
		});
	};

	// backup = the whole state; restore merges: runs by id (newer u wins), templates if the file's is newer
	P.backup = function (s) { return JSON.stringify({ app: "mes-stream-prep", v: 1, saved: new Date().toISOString(), data: s }, null, 1); };
	P.restore = function (s, text) {
		var j = JSON.parse(text);
		var d = P.normalize(j && j.data ? j.data : j);
		var by = {}, added = 0, updated = 0;
		s.runs.forEach(function (r) { by[r.id] = r; });
		d.runs.forEach(function (r) {
			if (!by[r.id]) { s.runs.push(r); added++; }
			else if (r.u > by[r.id].u) { Object.assign(by[r.id], r); updated++; }
		});
		s.runs.sort(function (a, b) { return b.c - a.c; });
		Object.keys(P.CHANNELS).forEach(function (ch) {
			if ((d.tu[ch] || 0) > (s.tu[ch] || 0)) { s.tpl[ch] = d.tpl[ch]; s.tu[ch] = d.tu[ch]; }
		});
		Object.keys(P.CHANNELS).forEach(function (ch) { if (!s.curs[ch]) s.curs[ch] = (s.runs.filter(function (r) { return r.ch === ch; })[0] || { id: "" }).id; });
		return { added: added, updated: updated };
	};

	if (typeof module !== "undefined" && module.exports) module.exports = P;
	root.MESStreamPrep = P;
})(typeof window !== "undefined" ? window : globalThis);
