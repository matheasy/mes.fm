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

/* MES Stream Prep page (mes.fm/stream-prep, private). Rules in lib.js (MESStreamPrep). */
(function () {
	"use strict";
	var P = window.MESStreamPrep, KEY = "mes-stream-prep:v1", UIKEY = "mes-stream-prep:ui";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("sp");
	if (!root || !P) return;
	try { localStorage.setItem("mes-owner", "1"); } catch (e) {}

	var S, UI = { edit: false, hide: false, fold: {} };
	try { S = P.normalize(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { S = P.normalize(null); }
	try { Object.assign(UI, JSON.parse(localStorage.getItem(UIKEY) || "{}")); UI.edit = false; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Could not save in this browser."); } }
	function saveUI() { try { localStorage.setItem(UIKEY, JSON.stringify({ hide: UI.hide, fold: UI.fold })); } catch (e) {} }

	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function linkify(s) {
		return esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:)"]/g, function (u) {
			return /<template>|&lt;/.test(u) ? u : '<a href="' + u + '" target="_blank" rel="noopener">' + u + "</a>";
		});
	}
	function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
	function fmtDate(d) { if (!d) return ""; var x = new Date(d + "T12:00:00"); return x.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); }
	var tt;
	function toast(msg, undo) {
		var t = $("sp-toast");
		if (!t) { t = document.createElement("div"); t.id = "sp-toast"; t.className = "sp-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
		t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : "");
		if (undo) t.querySelector("button").onclick = function () { undo(); t.hidden = true; };
		t.hidden = false;
		clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 6000);
	}
	function snapshot() { return JSON.stringify(S); }
	function restoreSnap(j) { S = P.normalize(JSON.parse(j)); save(); render(); }

	// ---------- render ----------
	function render() {
		var r = P.run(S);
		var ch = r ? r.ch : S.ch;
		[].forEach.call($("sp-chan").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.ch === ch)); });
		root.dataset.ch = ch;
		$("sp-empty").hidden = !!r;
		[$("sp-name"), $("sp-date"), $("sp-notes")].forEach(function (el) { el.disabled = !r; });
		if (document.activeElement !== $("sp-name")) $("sp-name").value = r ? r.name : "";
		if (document.activeElement !== $("sp-date")) $("sp-date").value = r ? r.date : "";
		if (document.activeElement !== $("sp-notes")) $("sp-notes").value = r ? r.notes : "";
		$("sp-edit").setAttribute("aria-pressed", String(UI.edit));
		$("sp-hide").setAttribute("aria-pressed", String(UI.hide));
		$("sp-edithint").hidden = !UI.edit;
		$("sp-chname").textContent = P.CHANNELS[ch].short;
		root.classList.toggle("sp-editing", UI.edit);
		var pr = P.progress(r);
		$("sp-prog").hidden = !r;
		$("sp-barfill").style.width = pr.all ? (100 * pr.done / pr.all).toFixed(1) + "%" : "0";
		$("sp-progtxt").textContent = pr.done + " of " + pr.all + " done" + (pr.all && pr.done === pr.all ? " · ready ✓" : "");
		renderPhases(r, pr);
		renderHist();
		document.title = (r && r.name ? r.name + " · " : "") + "Stream Prep | MES";
	}

	function renderPhases(r, pr) {
		var box = $("sp-phases");
		if (!r) { box.innerHTML = ""; return; }
		var h = "";
		P.PHASES.forEach(function (ph) {
			var items = r.items.filter(function (i) { return i.ph === ph[0]; });
			var p = pr.ph[ph[0]] || { done: 0, all: 0 };
			if (!items.length && !UI.edit) return;
			var folded = !!UI.fold[ph[0]];
			var complete = p.all && p.done === p.all;
			h += '<section class="tu-card sp-ph' + (complete ? " is-done" : "") + '" data-ph="' + ph[0] + '">' +
				'<button type="button" class="sp-phh" data-fold="' + ph[0] + '" aria-expanded="' + !folded + '"><span class="sp-arr">' + (folded ? "▸" : "▾") + "</span>" +
				"<h2>" + esc(ph[1]) + '</h2><span class="sp-phc">' + p.done + " / " + p.all + (complete ? " ✓" : "") + "</span></button>";
			if (!folded) {
				h += '<ul class="sp-list">';
				items.forEach(function (it, k) {
					var on = !!r.done[it.id];
					if (UI.hide && on && !UI.edit) return;
					h += '<li class="sp-it' + (on ? " is-on" : "") + '" data-id="' + esc(it.id) + '">';
					if (UI.edit && UI.editing === it.id) {
						h += '<div class="sp-ed"><label class="sp-f"><span>Item</span><input class="tu-input" data-e="t" value="' + esc(it.t) + '"></label>' +
							'<label class="sp-f"><span>How</span><textarea class="tu-input" data-e="how" rows="3">' + esc(it.how) + "</textarea></label>" +
							'<label class="sp-f"><span>Link</span><input class="tu-input" data-e="url" value="' + esc(it.url) + '" placeholder="https://…"></label>' +
							'<label class="sp-f"><span>Phase</span><select class="tu-select" data-e="ph">' + P.PHASES.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === it.ph ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>" +
							'<div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-a="esave">Save</button><button type="button" class="tu-btn tu-btn--ghost" data-a="ecancel">Cancel</button></div></div>';
					} else {
						h += '<label class="sp-ck"><input type="checkbox"' + (on ? " checked" : "") + ' data-a="tick"><span class="sp-t">' + esc(it.t) + "</span></label>";
						if (it.url) h += '<a class="sp-go" href="' + esc(it.url) + '" target="_blank" rel="noopener" title="' + esc(it.url) + '">Open ↗</a>';
						if (UI.edit) h += '<span class="sp-eb"><button type="button" data-a="up" title="Move up"' + (k ? "" : " disabled") + '>↑</button><button type="button" data-a="down" title="Move down"' + (k < items.length - 1 ? "" : " disabled") + '>↓</button><button type="button" data-a="edit" title="Edit">✎</button><button type="button" data-a="del" title="Remove">🗑</button></span>';
						if (it.how) h += '<p class="sp-how">' + linkify(it.how) + "</p>";
					}
					h += "</li>";
				});
				h += "</ul>";
				if (UI.edit) h += '<form class="sp-add" data-ph="' + ph[0] + '"><input class="tu-input" name="t" placeholder="Add an item to ' + esc(ph[1]) + '…" autocomplete="off"><button type="submit" class="tu-btn">＋ Add</button></form>';
			}
			h += "</section>";
		});
		box.innerHTML = h;
	}

	function renderHist() {
		var h = "";
		if (!S.runs.length) { $("sp-hist").innerHTML = '<p class="tu-note">None yet.</p>'; return; }
		h += '<ul class="sp-hl">';
		S.runs.forEach(function (r) {
			var p = P.progress(r);
			h += '<li class="' + (r.id === S.cur ? "is-cur" : "") + '" data-run="' + esc(r.id) + '"><button type="button" class="sp-hopen" data-a="open">' +
				'<b>' + esc(r.name || "(no name)") + "</b> <span>" + esc(P.CHANNELS[r.ch].short) + (r.date ? " · " + esc(fmtDate(r.date)) : "") + " · " + p.done + "/" + p.all + "</span></button>" +
				'<button type="button" class="sp-hdel" data-a="rdel" title="Delete this stream\'s list">🗑</button></li>';
		});
		$("sp-hist").innerHTML = h + "</ul>";
	}

	// ---------- events ----------
	$("sp-chan").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-ch]"); if (!b) return;
		var ch = b.dataset.ch, r = P.run(S);
		if (!r) { S.ch = ch; save(); render(); return; }
		if (r.ch === ch) return;
		var snap = snapshot();
		P.switchChannel(S, r, ch); save(); render();
		toast("This stream's list is now the " + P.CHANNELS[ch].short + " list (ticks kept where the item is the same).", function () { restoreSnap(snap); });
	});
	$("sp-new").addEventListener("click", function () {
		var r0 = P.run(S);
		var ch = r0 ? r0.ch : S.ch;
		var r = P.newRun(S, ch, "", today());
		save(); render();
		$("sp-name").focus();
		toast("New " + P.CHANNELS[ch].short + " stream. Earlier ones are under Past streams.", function () { P.removeRun(S, r.id); if (r0) S.cur = r0.id; save(); render(); });
	});
	function field(id, key) {
		$(id).addEventListener("input", function () { var r = P.run(S); if (!r) return; r[key] = this.value; r.u = Date.now(); save(); if (key !== "notes") renderHist(); });
	}
	field("sp-name", "name"); field("sp-date", "date"); field("sp-notes", "notes");
	$("sp-edit").addEventListener("click", function () { UI.edit = !UI.edit; UI.editing = null; render(); });
	$("sp-hide").addEventListener("click", function () { UI.hide = !UI.hide; saveUI(); render(); });
	$("sp-fold").addEventListener("click", function () {
		var anyOpen = P.PHASE_IDS.some(function (p) { return !UI.fold[p]; });
		P.PHASE_IDS.forEach(function (p) { UI.fold[p] = anyOpen; });
		this.textContent = anyOpen ? "Unfold all" : "Fold all";
		saveUI(); render();
	});
	$("sp-untick").addEventListener("click", function () {
		var r = P.run(S); if (!r || !Object.keys(r.done).length) return;
		var snap = snapshot(); r.done = {}; r.u = Date.now(); save(); render();
		toast("Unticked everything.", function () { restoreSnap(snap); });
	});
	$("sp-reset").addEventListener("click", function () {
		var r = P.run(S); var ch = r ? r.ch : S.ch;
		if (!confirm("Put the " + P.CHANNELS[ch].short + " list back to the default? This stream's list stays as it is.")) return;
		var snap = snapshot(); P.resetTemplate(S, ch); save(); render();
		toast("Default list back for new " + P.CHANNELS[ch].short + " streams.", function () { restoreSnap(snap); });
	});

	$("sp-phases").addEventListener("click", function (e) {
		var f = e.target.closest("[data-fold]");
		if (f) { UI.fold[f.dataset.fold] = !UI.fold[f.dataset.fold]; saveUI(); render(); return; }
		var a = e.target.closest("[data-a]"); if (!a) return;
		var li = a.closest("[data-id]"), r = P.run(S); if (!li || !r) return;
		var id = li.dataset.id, act = a.dataset.a;
		if (act === "tick") return; // handled on change
		if (act === "up" || act === "down") { P.moveItem(S, r, id, act === "up" ? -1 : 1); save(); render(); focusItem(id, act); }
		else if (act === "edit") { UI.editing = id; render(); var i = $("sp-phases").querySelector('[data-id="' + cssq(id) + '"] [data-e="t"]'); if (i) i.focus(); }
		else if (act === "ecancel") { UI.editing = null; render(); }
		else if (act === "esave") {
			var g = function (k) { return li.querySelector('[data-e="' + k + '"]').value; };
			if (!P.editItem(S, r, id, { t: g("t"), how: g("how"), url: g("url"), ph: g("ph") })) { toast("An item needs a name."); return; }
			UI.editing = null; save(); render();
		} else if (act === "del") {
			var snap = snapshot(), t = (r.items.find(function (x) { return x.id === id; }) || {}).t;
			P.removeItem(S, r, id); save(); render();
			toast("Removed \"" + t + "\".", function () { restoreSnap(snap); });
		}
	});
	function cssq(s) { return String(s).replace(/["\\]/g, "\\$&"); }
	function focusItem(id, act) { var b = $("sp-phases").querySelector('[data-id="' + cssq(id) + '"] [data-a="' + act + '"]'); if (b && !b.disabled) b.focus(); }
	$("sp-phases").addEventListener("change", function (e) {
		if (e.target.dataset.a !== "tick") return;
		var r = P.run(S), li = e.target.closest("[data-id]"); if (!r || !li) return;
		P.toggle(r, li.dataset.id, e.target.checked); save(); render();
		var c = $("sp-phases").querySelector('[data-id="' + cssq(li.dataset.id) + '"] input[data-a="tick"]'); if (c) c.focus();
	});
	$("sp-phases").addEventListener("submit", function (e) {
		var fm = e.target.closest(".sp-add"); if (!fm) return;
		e.preventDefault();
		var r = P.run(S), t = fm.t.value.trim(); if (!r || !t) return;
		var it = P.addItem(S, r, fm.dataset.ph, t, "", ""); save(); render();
		var nf = $("sp-phases").querySelector('.sp-add[data-ph="' + fm.dataset.ph + '"] input'); if (nf) nf.focus();
		if (it) toast("Added. Press ✎ on it to add a how note or a link.");
	});
	$("sp-phases").addEventListener("keydown", function (e) {
		if (e.key === "Escape" && UI.editing) { UI.editing = null; render(); }
		if (e.key === "Enter" && e.target.matches('.sp-ed input')) { e.preventDefault(); var b = e.target.closest(".sp-ed").querySelector('[data-a="esave"]'); b.click(); }
	});

	$("sp-hist").addEventListener("click", function (e) {
		var a = e.target.closest("[data-a]"), li = e.target.closest("[data-run]"); if (!a || !li) return;
		var id = li.dataset.run;
		if (a.dataset.a === "open") { S.cur = id; var r = P.run(S); if (r) S.ch = r.ch; UI.editing = null; save(); render(); window.scrollTo({ top: root.getBoundingClientRect().top + scrollY - 70, behavior: "smooth" }); }
		else if (a.dataset.a === "rdel") {
			var r2 = S.runs.find(function (x) { return x.id === id; });
			if (!confirm("Delete the list for \"" + (r2.name || "(no name)") + "\"?")) return;
			var snap = snapshot(); P.removeRun(S, id); save(); render();
			toast("Deleted.", function () { restoreSnap(snap); });
		}
	});

	$("sp-dl").addEventListener("click", function () {
		var blob = new Blob([P.backup(S)], { type: "application/json" });
		var a = document.createElement("a");
		a.href = URL.createObjectURL(blob); a.download = "mes-stream-prep-" + today() + ".json";
		document.body.appendChild(a); a.click(); a.remove();
		setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
	});
	$("sp-up").addEventListener("click", function () { $("sp-file").click(); });
	$("sp-file").addEventListener("change", function () {
		var f = this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (txt) {
			var snap = snapshot();
			try { var res = P.restore(S, txt); } catch (e) { toast("That file is not a Stream Prep backup."); return; }
			save(); render();
			toast("Restored: " + res.added + " new, " + res.updated + " updated.", function () { restoreSnap(snap); });
		});
	});

	window.addEventListener("storage", function (e) {
		if (e.key !== KEY) return;
		try { S = P.normalize(JSON.parse(e.newValue || "null")); render(); } catch (x) {}
	});
	window.MESStreamPrepDebug = { state: function () { return S; }, render: render };
	render();
})();
