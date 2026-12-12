/* MESStreamPrep: pure rules for the private livestream checklist (mes.fm/stream-prep).
   Runs in the page and in node (tool_apps_src/stream-prep-tests.js).
   State (localStorage mes-stream-prep:v1):
     {v:1, ch, cur, tpl:{mes:[item], truth:[item]}, tu:{mes, truth}, runs:[run]}
     item = {id, ph, t, how, url}
     run  = {id, ch, name, date, items:[item], done:{itemId: ms}, notes, c, u} */
(function (root) {
	"use strict";
	var P = {};

	P.CHANNELS = {
		mes: { name: "@mes (Math Easy Solutions)", short: "@mes", odysee: "@mes:8", hive: "mes" },
		truth: { name: "MES Truth (@mestruth)", short: "MES Truth", odysee: "@mestruth:9", hive: "mestruth" }
	};
	P.PHASES = [
		["days", "Days before"],
		["day", "Day before"],
		["obs", "OBS (switch per channel)"],
		["hour", "1 hour before"],
		["live", "Going live"],
		["after", "After"]
	];
	P.PHASE_IDS = P.PHASES.map(function (p) { return p[0]; });

	// seed list; [phase, title, how, url, only ("mes" | "truth" | omitted = both)]
	function rows(ch) {
		var c = P.CHANNELS[ch];
		var truth = ch === "truth";
		var R = [
			["days", "YouTube: stream scheduled", "Title, description, thumbnail, playlist. On the " + (truth ? "MES Truth (@mestruth)" : "Math Easy Solutions (@mes)") + " channel.", "https://studio.youtube.com/"],
			["days", "Reminder link in the YouTube description", "Make the mes.fm/r/... link on the Reminder page (Next MES Stream fills it in) and paste it into the description.", "https://mes.fm/reminder"],
			["days", "Trailer page", "Trailer video / mes.fm trailer page up and linked.", ""],

			truth ? null : ["day", "InLeo Premium active (Math Q/A)", "Needed for longer texts and better visibility: threadcasts, upvotes from LeoFinance etc.", "https://inleo.io/premium"],
			["day", "Hive notes post published", "Draft and post on InLeo first (LEO tokens), then do the edits on PeakD.", "https://inleo.io/"],
			["day", "mes.fm notes page mirrored", "Mirror the Hive post to its mes.fm page (and the hub list).", ""],
			["day", "Rumble livestream page", "Legacy page: title, the FULL YouTube description incl. the footer, categories, thumbnail, channel, schedule a Later time. Then YOU tick the two terms boxes and press Submit.", "https://rumble.com/live?template=0"],
			["day", "Odysee livestream", "Fill in the Details step only (channel " + c.odysee + ", title, description, thumbnail). YOU click Visibility (that publishes).", "https://odysee.com/$/livestream"],
			["day", "X Producer broadcast scheduled", "Media Studio > Producer: new broadcast, title, scheduled time.", "https://studio.x.com/producer"],
			["day", "3Speak template saved", "Stream Studio: title, description WITHOUT the MES / Donate footer, thumbnail, tags.", "https://3speak.tv/openpods"],
			truth
				? ["day", "3Speak Pro for @mestruth: buy the 1-time 24-hour Pro", "OBS streaming to 3Speak needs a Pro account. @mestruth has no Pro: buy the one-time 24-hour Pro in the wallet before the stream (without it the stream stops at 30 minutes). The free 24-hour Pro trial was used on 2026-12-11, so from now on it is the paid 24-hour Pro.", "https://3speak.tv/wallet/mestruth"]
				: ["day", "3Speak Pro still active on @mes", "OBS streaming to 3Speak needs a Pro account. @mes has Pro: check in the wallet that it has not run out.", "https://3speak.tv/wallet/mes"],
			["day", "Telegram MES Links post", "One post with every stream link (YouTube, Rumble, Odysee, X, 3Speak" + (truth ? "" : ", BitChute") + ", notes page).", "https://t.me/meslinks"],
			["day", "Rumble link added everywhere", "After Rumble Submit: put the stream's own Rumble link in the PeakD post, the mes.fm page and the Telegram post.", ""],

			["obs", "OBS: YouTube = this broadcast", "Settings > Stream > Manage Broadcast on the right account (" + (truth ? "@mestruth" : "@mes") + "), pick this scheduled broadcast.", ""],
			["obs", "OBS: 3Speak target switched", "Multiple output dock (profile Untitled). WHIP server https://live.3speak.tv/whip/" + c.hive + "/<template> and THIS account's stream secret as the Bearer Token (Dec 9 failed with HTTP 401 = key / account mismatch, or no Pro on that account). Give 3Speak an Opus audio encoder if possible.", ""],
			["obs", "OBS: Rumble = this stream's key", "The target still holds the LAST stream's key: paste the new one from the Rumble live page.", ""],
			["obs", "OBS: Odysee = " + c.odysee + " key", "Switch Odysee's default channel to " + c.odysee + " and copy its stream key into the target.", "https://odysee.com/$/livestream"],
			truth
				? ["obs", "OBS: BitChute target OFF", "MES Truth never streams to BitChute (a second BitChute channel costs extra).", ""]
				: ["obs", "OBS: BitChute target ON", "@mes streams to BitChute.", ""],
			["obs", "OBS: X and Twitch unchanged", "Leave as they are; just check they are enabled.", ""],
			["obs", "OBS: encoder settings", "OBS > Settings > Output, Output Mode Advanced, Streaming tab: Rate Control CBR, Keyframe Interval 2 s, B-frames off (Apple VT: untick Use B-Frames; x264: bframes=0 in x264 Options). Targets in the Multiple output dock set to \"use stream encoder\" share these; a target with its own encoder: its Edit window.", ""],
			["obs", "OBS scenes ready", "Starting soon, main, screen share scenes; sources working.", ""],
			["hour", "Chat dock: links for this stream", "YouTube = this stream's video link, Odysee channel " + c.odysee + ", Rumble chat popup link (after Submit)" + (truth ? "" : ", BitChute") + ", 3Speak chat link (Templates page, Pro only).", "https://mes.fm/stream-chat/dock"],
			["hour", "Chat dock: Send as the right YouTube channel", "\"Send as\" = " + (truth ? "MES Truth (@mestruth)" : "Math Easy Solutions (@mes)") + ".", "https://mes.fm/stream-chat/dock"],
			["hour", "Mic test", "Level in the green / target band, right mic picked.", "https://mes.fm/mic-test"],
			["hour", "Notes page open", "The mes.fm notes page open in a tab to read from.", ""],
			["hour", "Test outputs: every target connects", "Start each output once (3Speak first: 401 = wrong secret / account). Stop again before going live if needed.", ""],

			["live", "Start all OBS outputs", "Start streaming + the Multiple output targets.", ""],
			["live", "Every platform shows the stream live", "YouTube, Rumble, Odysee, X, Twitch, 3Speak" + (truth ? "" : ", BitChute") + ".", ""],
			["live", "Chat dock shows every chat", "Messages arrive from each platform.", "https://mes.fm/stream-chat/dock"],
			truth ? ["live", "3Speak: still live after 30 minutes", "If it stopped at 30 min the account has no Pro.", ""] : null,

			["after", "Stop all outputs", "Stop the stream and every Multiple output target.", ""],
			["after", "Mirror the stream pages", "mes.fm stream page(s) and the hub / livestreams list.", "https://mes.fm/livestreams"],
			["after", "Stats page", "Stream stats screenshot mirrored as the livestream-N-stats page.", ""],
			["after", "YouTube timestamps", "Heading \"Timestamps (added by Claude AI):\" after the date, links + hashtags below it.", ""],
			["after", "Update links", "Swap scheduled links for the recordings on PeakD, mes.fm, Telegram.", ""]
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
		var ph = P.PHASE_IDS.indexOf(x.ph) >= 0 ? x.ph : "day";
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
		var o = { v: 1, ch: P.CHANNELS[s.ch] ? s.ch : "mes", tpl: {}, tu: {}, runs: [], cur: "" };
		Object.keys(P.CHANNELS).forEach(function (ch) {
			var l = s.tpl && Array.isArray(s.tpl[ch]) ? cleanList(s.tpl[ch]) : null;
			o.tpl[ch] = l && l.length ? l : P.seed(ch);
			o.tu[ch] = s.tu && +s.tu[ch] || 0;
		});
		(Array.isArray(s.runs) ? s.runs : []).forEach(function (r) { r = P.cleanRun(r); if (r) o.runs.push(r); });
		o.runs.sort(function (a, b) { return b.c - a.c; });
		o.cur = o.runs.some(function (r) { return r.id === s.cur; }) ? s.cur : (o.runs[0] ? o.runs[0].id : "");
		return o;
	};

	P.newRun = function (s, ch, name, date) {
		ch = P.CHANNELS[ch] ? ch : s.ch;
		var now = Date.now();
		var r = { id: uid(), ch: ch, name: name || "", date: date || "", items: s.tpl[ch].map(function (i) { return Object.assign({}, i); }), done: {}, notes: "", c: now, u: now };
		s.runs.unshift(r);
		s.cur = r.id;
		s.ch = ch;
		return r;
	};
	P.run = function (s) { for (var i = 0; i < s.runs.length; i++) if (s.runs[i].id === s.cur) return s.runs[i]; return null; };

	// switch a run to the other channel: its list becomes that channel's template, ticks kept where the item id matches
	P.switchChannel = function (s, r, ch) {
		if (!P.CHANNELS[ch] || r.ch === ch) return r;
		var done = {};
		r.items = s.tpl[ch].map(function (i) { if (r.done[i.id]) done[i.id] = r.done[i.id]; return Object.assign({}, i); });
		r.done = done; r.ch = ch; r.u = Date.now(); s.ch = ch;
		return r;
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
		if (s.cur === id) s.cur = s.runs[0] ? s.runs[0].id : "";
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
		if (!s.cur && s.runs[0]) s.cur = s.runs[0].id;
		return { added: added, updated: updated };
	};

	if (typeof module !== "undefined" && module.exports) module.exports = P;
	root.MESStreamPrep = P;
})(typeof window !== "undefined" ? window : globalThis);
