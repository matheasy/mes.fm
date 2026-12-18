/* MESSpook: the Spook Calculator's maths. Pure, works in node (tests: tool_apps_src/spook-calculator-tests.js).
   (1) audience(): how many of a channel's followers and active chatters are spooks / bots / AI and how many are real people,
       from the person's own estimates (the "70% Spooks / AI, 5% chat, 99% Spooks / AI" chart).
   (2) score(): a checklist of spook signs MES documents on mes.fm/911spooks and in the 9/11 Spooks Database, turned into a
       0-100 spook score for one account, with the database groups the ticked signs point to.
   (3) findPerson(): look a name up in the database (spooks.json) by name or a few known aliases. */
(function (root) {
  "use strict";

  var PRESETS = [
    // id, label, followers, active %, spooks in followers %, spooks in chat %
    ["chart", "The MES chart", 10000, 5, 70, 99],
    ["live", "9/11 Truth livestream", 2500, 8, 60, 90],
    ["hive", "Hive post about the 9/11 evidence", 1200, 3, 50, 80],
    ["x", "Viral post on X", 50000, 1, 80, 95],
    ["hopeful", "Hopeful (mostly real people)", 5000, 10, 20, 30],
  ];

  // Spook signs. w = weight (1-3), g = the database group it points to (spooks.json "groups" keys), plus plain-English why.
  var SIGNS = [
    { id: "djw", w: 3, g: "truth", label: "Attacks or smears Dr. Judy Wood instead of discussing her evidence",
      why: "The clearest tell MES documents: going after the person (\"disinfo\", \"crazy\", \"Dr. Judy WoodS\") instead of the 2,000+ pages of evidence in Where Did the Towers Go?" },
    { id: "avoid", w: 3, g: "media", label: "Is shown the 9/11 dustification evidence and keeps avoiding it",
      why: "Big alt-media names cover everything about 9/11 except the dustification. Being made aware and still never touching it is gatekeeping." },
    { id: "hangout", w: 2, g: "ae911", label: "Pushes a limited hangout (thermite, nukes, \"controlled demolition\") as the whole answer",
      why: "A partial truth that stops people at the point the perpetrators can live with. Thermite cannot turn two 110-story towers to dust in mid-air." },
    { id: "gate", w: 2, g: "media", label: "Gatekeeps: won't platform, link or debate the evidence",
      why: "Bans, blocks, \"we don't go there\", deleting comments with the WTC dust or Hutchison Effect evidence." },
    { id: "befriend", w: 3, g: "science", label: "Befriended the researcher, then worked to split the evidence apart",
      why: "Like the man who befriended MES and John Hutchison to upload Hutchison videos while distancing the Hutchison Effect from 9/11 dustification." },
    { id: "hutch", w: 2, g: "science", label: "Covers up or mocks the Hutchison Effect",
      why: "The Hutchison Effect is the lab-scale version of what happened to the WTC: metal that dustifies, jellifies, bends cold. Burying it hides the mechanism." },
    { id: "spam", w: 2, g: "online", label: "Spams copy-paste comments, links or the same talking point everywhere",
      why: "Paid or automated accounts repeat. Real people answer what was actually said." },
    { id: "ai", w: 2, g: "online", label: "Writes like an AI: polished, empty, never answers a direct question",
      why: "Bots and AI replies fill chats. Long, smooth, agreeable text that dodges the specifics is the giveaway." },
    { id: "new", w: 1, g: "online", label: "Brand-new or empty account, no history, no face, no voice",
      why: "Throwaway accounts are cheap. A long public history is not proof of honesty, but none at all is a flag." },
    { id: "derail", w: 1, g: "flat", label: "Derails to flat earth, \"no planes\" noise or other side shows",
      why: "Mixing a solid subject with a ridiculous one makes the solid one look ridiculous by association." },
    { id: "grift", w: 1, g: "science", label: "Sells a grift: courses, a coin, a fund, \"buy my book to learn the truth\"",
      why: "MH370 teleportation, cold fusion \"engineers\", tip-jar gurus: follow where the money goes." },
    { id: "mock", w: 1, g: "debunk", label: "Mocks with \"LOL\", memes or insults but never engages the data",
      why: "The debunker playbook: ridicule works on the audience even when it answers nothing." },
    { id: "slander", w: 2, g: "truth", label: "Slanders MES or others who show the 9/11 evidence (\"grifter\", \"agent\", \"con man\")",
      why: "Projecting: the same labels get thrown at whoever brings up the evidence they are paid to keep out." },
    { id: "mainstream", w: 1, g: "media", label: "Gets a sudden mainstream or big-platform boost",
      why: "Algorithms and big shows choose who becomes the face of a movement. Controlled opposition gets the microphone." },
    { id: "socks", w: 2, g: "online", label: "Runs or is backed by several accounts (sock puppets)",
      why: "One operator, many voices: the same phrasing, the same times, likes from the same few accounts." },
    { id: "pivot", w: 1, g: "truth", label: "Was a \"truther\" for years, then flipped on the evidence",
      why: "A long, trusted run first makes the later betrayal land harder. Watch what someone does when the dustification evidence comes up." },
    { id: "label", w: 2, g: "truth", label: "Steers the talk to the \"DEW\" label (or fights over the weapon's name) instead of the evidence",
      why: "The evidence is what happened: two towers turned to dust in mid-air, toasted cars, jellified steel, the missing rubble. Making it all about a label like \"DEW\" pulls attention off that evidence and onto a name that is easy to mock." },
  ];
  var MAXW = SIGNS.reduce(function (a, s) { return a + s.w; }, 0);

  var LEVELS = [
    // min score, id, label, colour
    [0, "clear", "No spook signs ticked", "#16a34a"],
    [1, "watch", "Keep an eye on them", "#ca8a04"],
    [20, "sus", "Suspicious", "#ea580c"],
    [40, "likely", "Likely a spook", "#dc2626"],
    [65, "spook", "Spook. Add them to the database?", "#991b1b"],
  ];

  function num(v, d) { var n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(/[,\s_]/g, "")); return isFinite(n) ? n : (d || 0); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  // followers (whole number), act / sf / sc = percentages 0-100.
  function audience(o) {
    var F = Math.max(0, Math.round(num(o.followers))), act = clamp(num(o.active), 0, 100), sf = clamp(num(o.spookFollow), 0, 100), sc = clamp(num(o.spookChat), 0, 100);
    var spF = Math.round(F * sf / 100), realF = F - spF;
    var C = Math.round(F * act / 100), spC = Math.round(C * sc / 100), realC = C - spC;
    var warn = [];
    // The chatters are part of the followers: they can't hold more spooks (or more real people) than there are.
    if (spC > spF) warn.push("more spooks chatting (" + spC + ") than spooks following (" + spF + "): raise the spooks-in-followers share or lower the chat one");
    if (realC > realF) warn.push("more real chatters (" + realC + ") than real followers (" + realF + ")");
    var quiet = F - C, spQ = Math.max(0, spF - spC), realQ = Math.max(0, realF - realC);
    var per100 = C ? realC / C * 100 : 0;
    // How much more likely a spook / bot is to chat than a real follower.
    var spRate = spF ? spC / spF : 0, realRate = realF ? realC / realF : 0;
    var lean = realRate > 0 ? spRate / realRate : (spRate > 0 ? Infinity : 0);
    return { followers: F, active: act, spookFollow: sf, spookChat: sc, spookFollowers: spF, realFollowers: realF,
      chatters: C, spookChatters: spC, realChatters: realC, quiet: quiet, spookQuiet: spQ, realQuiet: realQ,
      realPer100: per100, spooksPer100: C ? spC / C * 100 : 0, lean: lean, warn: warn,
      quietRealPct: quiet ? realQ / quiet * 100 : 0 };
  }

  // Real people among N comments, if every chatter writes the same number of comments.
  function realIn(comments, a) { return Math.round(Math.max(0, num(comments)) * (a.chatters ? a.realChatters / a.chatters : 0)); }

  function level(sc) { var l = LEVELS[0]; for (var i = 0; i < LEVELS.length; i++) if (sc >= LEVELS[i][0]) l = LEVELS[i]; return { id: l[1], label: l[2], color: l[3] }; }

  // ticked: array of sign ids (or an object id -> true).
  function score(ticked) {
    var set = {}; (Array.isArray(ticked) ? ticked : Object.keys(ticked || {}).filter(function (k) { return ticked[k]; })).forEach(function (k) { set[k] = 1; });
    var w = 0, groups = {}, list = [];
    SIGNS.forEach(function (s) { if (set[s.id]) { w += s.w; groups[s.g] = (groups[s.g] || 0) + s.w; list.push(s.id); } });
    var sc = w ? Math.max(1, Math.round(w / MAXW * 100 * 1.6)) : 0;   // x1.6: nobody shows every sign, a third of them is already a lot
    sc = Math.min(100, sc);
    var gs = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a] || (a < b ? -1 : 1); });
    return { score: sc, weight: w, max: MAXW, ticked: list, groups: gs, level: level(sc) };
  }

  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’.]/g, "").replace(/^@/, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function slug(n) { return String(n || "").toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
  var ALIAS = { "fully charged zone": ["dallas gier", "fullychargedzone"], "flat earth dave": ["dave weiss"], "alex jones": ["infowars"], "james corbett": ["corbett report"],
    "luke rudkowski": ["we are change"], "ryan christian": ["last american vagabond", "tlav"], "sgt report": ["sgtreport"], "richard gage": ["ae911truth", "ae911"],
    "dollar vigilante": ["jeff berwick"], "simon shack": ["september clues"], "norman swaneopoel": ["norman swanepoel", "911 revisionist", "9/11 revisionist"],
    "valued customer": ["valued-customer"], "patrick bet david": ["pbd"], "jimmy dore": ["the jimmy dore show"], "witney webb": ["whitney webb"],
    "bob greenyer": ["bg", "martin fleischmann memorial project", "mfmp"], "david hughes": ["dr david hughes"], "ashton forbes": ["mh370"] };

  // people = spooks.json "people". Returns [{p, how}] best first (exact > alias > all words > part), max 6.
  function findPerson(q, people) {
    var n = norm(q); if (n.length < 2) return [];
    var words = n.split(" "), out = [];
    (people || []).forEach(function (p) {
      var pn = norm(p.name), al = (ALIAS[pn] || []).map(norm), r = 0;
      if (pn === n) r = 100; else if (al.indexOf(n) >= 0) r = 90;
      else if (words.every(function (w) { return (" " + pn + " ").indexOf(" " + w) >= 0; })) r = 60 + Math.min(20, n.length);
      else if (al.some(function (a) { return a.indexOf(n) >= 0; }) || pn.replace(/ /g, "").indexOf(n.replace(/ /g, "")) >= 0) r = 40;
      if (r) out.push({ p: p, rank: r, id: slug(p.name) });
    });
    out.sort(function (a, b) { return b.rank - a.rank || (a.p.name < b.p.name ? -1 : 1); });
    return out.slice(0, 6);
  }

  // Example people per group for "Known examples" chips: the ones with the most MES posts first.
  function examples(people, g, n) {
    return (people || []).filter(function (p) { return p.group === g; })
      .sort(function (a, b) { return (b.posts || []).length - (a.posts || []).length || (a.name < b.name ? -1 : 1); })
      .slice(0, n || 4).map(function (p) { return { name: p.name, id: slug(p.name) }; });
  }

  // Share link: ?f=&a=&s=&c= (+ &n=name&k=sign ids joined by .)
  function toQuery(o) {
    var q = ["f=" + Math.round(num(o.followers)), "a=" + num(o.active), "s=" + num(o.spookFollow), "c=" + num(o.spookChat)];
    if (o.name) q.push("n=" + encodeURIComponent(String(o.name).slice(0, 60)));
    if (o.ticked && o.ticked.length) q.push("k=" + o.ticked.join("."));
    return "?" + q.join("&");
  }
  function fromQuery(search) {
    var p = {}; String(search || "").replace(/^\?/, "").split("&").forEach(function (kv) { var i = kv.indexOf("="); if (i > 0) { try { p[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " ")); } catch (e) { /* ignore */ } } });
    if (p.f == null && p.k == null && p.n == null) return null;
    var ids = SIGNS.map(function (s) { return s.id; });
    return { followers: p.f != null ? Math.max(0, Math.round(num(p.f))) : null, active: p.a != null ? clamp(num(p.a), 0, 100) : null,
      spookFollow: p.s != null ? clamp(num(p.s), 0, 100) : null, spookChat: p.c != null ? clamp(num(p.c), 0, 100) : null,
      name: p.n ? String(p.n).slice(0, 60) : "", ticked: (p.k || "").split(".").filter(function (k) { return ids.indexOf(k) >= 0; }) };
  }

  function fmt(n) { n = Math.round(n); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pct(n) { return (Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)) + "%"; }

  var api = { PRESETS: PRESETS, SIGNS: SIGNS, LEVELS: LEVELS, MAXW: MAXW, audience: audience, realIn: realIn, score: score, level: level,
    norm: norm, slug: slug, findPerson: findPerson, examples: examples, toQuery: toQuery, fromQuery: fromQuery, fmt: fmt, pct: pct };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MESSpook = api;
})(typeof self !== "undefined" ? self : this);

/* MES Spook Calculator: page UI on top of MESSpook (lib.js). */
(function () {
	"use strict";
	var K = window.MESSpook, $ = function (id) { return document.getElementById(id); };
	if (!K || !$("sk")) return;
	var KEY = "mes-spook-calculator:v1";
	var S = { followers: 10000, active: 5, spookFollow: 70, spookChat: 99, comments: 300, name: "", ticked: [] };
	var DB = null, GROUPS = {}, last = null;

	function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); ["followers", "active", "spookFollow", "spookChat", "comments"].forEach(function (k) { if (typeof o[k] === "number") S[k] = o[k]; }); } catch (e) { /* ignore */ } }
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ followers: S.followers, active: S.active, spookFollow: S.spookFollow, spookChat: S.spookChat, comments: S.comments })); } catch (e) { /* ignore */ } }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2200); }
	function copy(t, msg) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(msg); }, function () { window.prompt("Copy this:", t); }); }

	/* ---------- inputs ---------- */
	var SL = [["active", "sk-a", "sk-an"], ["spookFollow", "sk-s", "sk-sn"], ["spookChat", "sk-c", "sk-cn"]];
	function setInputs() {
		$("sk-f").value = K.fmt(S.followers);
		SL.forEach(function (x) { $(x[1]).value = S[x[0]]; $(x[2]).value = S[x[0]]; });
		$("sk-cm").value = K.fmt(S.comments);
	}
	function presets() {
		$("sk-pre").innerHTML = K.PRESETS.map(function (p) { return '<button type="button" data-p="' + p[0] + '">' + esc(p[1]) + "</button>"; }).join("");
		$("sk-pre").addEventListener("click", function (e) {
			var b = e.target.closest("button[data-p]"); if (!b) return;
			var p = K.PRESETS.filter(function (x) { return x[0] === b.dataset.p; })[0];
			S.followers = p[2]; S.active = p[3]; S.spookFollow = p[4]; S.spookChat = p[5];
			setInputs(); update();
		});
	}
	function markPreset() {
		Array.prototype.forEach.call($("sk-pre").children, function (b) {
			var p = K.PRESETS.filter(function (x) { return x[0] === b.dataset.p; })[0];
			b.setAttribute("aria-pressed", String(p[2] === S.followers && p[3] === S.active && p[4] === S.spookFollow && p[5] === S.spookChat));
		});
	}
	function wire() {
		$("sk-f").addEventListener("input", function () { var v = Math.round(parseFloat(this.value.replace(/[,\s_]/g, ""))); if (isFinite(v) && v >= 0) { S.followers = Math.min(v, 1e10); update(); } });
		$("sk-f").addEventListener("blur", function () { this.value = K.fmt(S.followers); });
		SL.forEach(function (x) {
			$(x[1]).addEventListener("input", function () { S[x[0]] = +this.value; $(x[2]).value = this.value; update(); });
			$(x[2]).addEventListener("input", function () { var v = parseFloat(this.value.replace(",", ".")); if (isFinite(v)) { S[x[0]] = Math.min(100, Math.max(0, v)); $(x[1]).value = S[x[0]]; update(); } });
			$(x[2]).addEventListener("blur", function () { this.value = S[x[0]]; });
		});
		$("sk-cm").addEventListener("input", function () { var v = Math.round(parseFloat(this.value.replace(/[,\s_]/g, ""))); if (isFinite(v) && v >= 0) { S.comments = v; result(); save(); } });
		$("sk-cm").addEventListener("blur", function () { this.value = K.fmt(S.comments); });
		$("sk-copy").addEventListener("click", function () { copy(summary(), "Result copied"); });
		$("sk-link").addEventListener("click", function () { copy(location.origin + location.pathname + K.toQuery(S), "Share link copied"); });
		$("sk-png").addEventListener("click", png);
	}

	/* ---------- chart ---------- */
	var NS = "http://www.w3.org/2000/svg", RED = "#e11d48", RED2 = "#9f1239", GRN = "#22c55e", GRN2 = "#15803d", TXT = "#f1f5f9", SUB = "#94a3b8";
	var DEFS = '<defs>' +
		'<linearGradient id="sk-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#111a33"/><stop offset="1" stop-color="#070b18"/></linearGradient>' +
		'<linearGradient id="sk-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f43f5e"/><stop offset="1" stop-color="#be123c"/></linearGradient>' +
		'<linearGradient id="sk-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#16a34a"/></linearGradient>' +
		'<filter id="sk-glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>' +
		'<symbol id="sk-spy" viewBox="0 0 100 100"><path d="M18 46 Q50 36 82 46 L76 40 Q70 14 58 16 L50 22 L42 16 Q30 14 24 40 Z"/><ellipse cx="50" cy="47" rx="44" ry="7"/><path d="M27 55 Q50 50 73 55 Q74 74 50 86 Q26 74 27 55 Z"/><path d="M14 100 Q16 84 34 80 Q50 92 66 80 Q84 84 86 100 Z"/><path d="M31 60 H69 V66 Q62 71 55 66 L50 63 L45 66 Q38 71 31 66 Z" fill="#0b1120" opacity="0.55"/></symbol>' +
		'<symbol id="sk-bot" viewBox="0 0 100 100"><rect x="22" y="22" width="56" height="56" rx="8" fill="none" stroke="currentColor" stroke-width="7"/><g stroke="currentColor" stroke-width="6"><path d="M36 8V22M50 8V22M64 8V22M36 78V92M50 78V92M64 78V92M8 36H22M8 50H22M8 64H22M78 36H92M78 50H92M78 64H92"/></g><text x="50" y="62" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="30" fill="currentColor">AI</text></symbol>' +
		'<symbol id="sk-per" viewBox="0 0 100 100"><circle cx="50" cy="30" r="20"/><path d="M12 96 Q14 58 50 58 Q86 58 88 96 Z"/></symbol>' +
		'<symbol id="sk-ppl" viewBox="0 0 140 100"><circle cx="70" cy="26" r="18"/><circle cx="30" cy="36" r="14"/><circle cx="110" cy="36" r="14"/><path d="M38 96 Q40 56 70 56 Q100 56 102 96 Z"/><path d="M4 92 Q6 60 30 58 Q42 58 48 66 Q36 76 36 92 Z"/><path d="M136 92 Q134 60 110 58 Q98 58 92 66 Q104 76 104 92 Z"/></symbol>' +
		'<symbol id="sk-chat" viewBox="0 0 100 100"><path d="M50 12 C78 12 94 28 94 46 C94 64 78 80 50 80 C42 80 35 79 29 76 L12 88 L17 69 C10 63 6 55 6 46 C6 28 22 12 50 12 Z" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="30" cy="46" r="6"/><circle cx="50" cy="46" r="6"/><circle cx="70" cy="46" r="6"/></symbol>' +
		'</defs>';
	function T(x, y, s, size, o) {
		o = o || {};
		return '<text x="' + x + '" y="' + y + '" font-family="Arial,Helvetica,sans-serif" font-size="' + size + '" font-weight="' + (o.w || 700) + '" fill="' + (o.f || TXT) + '"' +
			(o.a ? ' text-anchor="' + o.a + '"' : "") + '>' + esc(s) + "</text>";
	}
	function U(id, x, y, w, h, fill) { return '<use href="#sk-' + id + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '" color="' + fill + '"/>'; }
	function draw(a) {
		var P = K.pct, s = DEFS + '<rect width="1280" height="640" rx="18" fill="url(#sk-bg)"/>';
		// Row 1: followers
		s += U("ppl", 72, 66, 112, 80, "#cbd5e1") + T(128, 190, "Total", 34, { a: "middle" }) + T(128, 228, "Followers", 34, { a: "middle" }) + T(128, 264, K.fmt(a.followers), 24, { a: "middle", f: SUB, w: 400 });
		var X0 = 240, X1 = 1250, BW = X1 - X0, y0 = 96, bh = 140, rw = Math.round(BW * a.spookFollow / 100), gw = BW - rw;
		s += '<rect x="' + X0 + '" y="' + y0 + '" width="' + BW + '" height="' + bh + '" rx="16" fill="#1e293b"/>';
		s += '<clipPath id="sk-c1"><rect x="' + X0 + '" y="' + y0 + '" width="' + BW + '" height="' + bh + '" rx="16"/></clipPath><g clip-path="url(#sk-c1)">';
		if (rw > 0) s += '<rect x="' + X0 + '" y="' + y0 + '" width="' + rw + '" height="' + bh + '" fill="url(#sk-r)"/>';
		if (gw > 0) s += '<rect x="' + (X0 + rw) + '" y="' + y0 + '" width="' + gw + '" height="' + bh + '" fill="url(#sk-g)"/>';
		s += "</g>";
		s += '<rect x="' + X0 + '" y="' + y0 + '" width="' + BW + '" height="' + bh + '" rx="16" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>';
		// labels inside the red part: icons when wide, else just numbers; outside the bar when too narrow
		function seg(x, w, pctTxt, word, icons, col, dark) {
			var out = "";
			if (w >= 250) {
				var tx = x + w - 24;
				out += T(tx, y0 + 80, pctTxt, w >= 360 ? 76 : 60, { a: "end" }) + T(tx, y0 + 118, word, 28, { a: "end" });
				if (icons && w >= 560) out += U("spy", x + 40, y0 + 28, 86, 86, dark) + U("bot", x + 128, y0 + 30, 82, 82, dark) + U("spy", x + 210, y0 + 28, 86, 86, dark);
				else if (icons && w >= 420) out += U("spy", x + 30, y0 + 28, 86, 86, dark);
				else if (!icons && w >= 420) out += U("ppl", x + 26, y0 + 34, 104, 74, dark);
			} else if (w >= 110) {
				out += T(x + w / 2, y0 + 78, pctTxt, 42, { a: "middle" }) + T(x + w / 2, y0 + 112, word.split(" ")[0], 22, { a: "middle" });
			} else if (w > 0) {
				out += T(x + w / 2, y0 + bh + 34, pctTxt + " " + word, 22, { a: x + w / 2 < 700 ? "start" : "end", f: col });
			}
			return out;
		}
		s += seg(X0, rw, P(a.spookFollow), "Spooks / AI", true, "#fb7185", "#1a0610");
		s += seg(X0 + rw, gw, P(100 - a.spookFollow), "Non-Spooks", false, "#4ade80", "#052e16");
		// Row 2: active chatters
		var y1 = 302, h1 = 44, C0 = 400, CW = X1 - C0, cw = Math.max(a.active > 0 ? 10 : 0, Math.round(CW * a.active / 100));
		s += U("chat", 30, y1 - 14, 74, 74, "#cbd5e1") + T(116, y1 + 6, "Chat", 26) + T(116, y1 + 36, "Participants", 26) + T(116, y1 + 66, "(Active)", 26, { f: "#93c5fd" });
		s += T(378, y1 + 34, P(a.active), 52, { a: "end" }) + T(378, y1 + 64, "of followers", 21, { a: "end", f: SUB, w: 400 });
		s += '<rect x="' + C0 + '" y="' + y1 + '" width="' + CW + '" height="' + h1 + '" rx="10" fill="#334155" stroke="#94a3b8" stroke-opacity="0.6" stroke-width="2"/>';
		if (cw > 0) {
			var crw = Math.round(cw * a.spookChat / 100);
			s += '<clipPath id="sk-c2"><rect x="' + C0 + '" y="' + y1 + '" width="' + cw + '" height="' + h1 + '" rx="10"/></clipPath><g clip-path="url(#sk-c2)">' +
				'<rect x="' + C0 + '" y="' + y1 + '" width="' + crw + '" height="' + h1 + '" fill="' + RED + '"/>' +
				'<rect x="' + (C0 + crw) + '" y="' + y1 + '" width="' + (cw - crw) + '" height="' + h1 + '" fill="' + GRN + '"/></g>';
			s += '<rect x="' + C0 + '" y="' + y1 + '" width="' + cw + '" height="' + h1 + '" rx="10" fill="none" stroke="#fda4af" stroke-width="3" filter="url(#sk-glow)" opacity="0.7"/>';
		}
		// Callout
		var bw = 320, bx = Math.max(250, Math.min(C0 + cw / 2 - 60, 900)), by = 400, bhh = 180;
		s += '<path d="M' + C0 + " " + (y1 + h1) + " L" + (bx + 16) + " " + by + " M" + (C0 + Math.max(cw, 10)) + " " + (y1 + h1) + " L" + (bx + bw - 16) + " " + by + '" stroke="#fda4af" stroke-width="2.5" stroke-dasharray="7 6" fill="none"/>';
		s += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bhh + '" rx="16" fill="' + RED + '" opacity="0.45" filter="url(#sk-glow)"/>';
		s += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bhh + '" rx="16" fill="#1a0a12" stroke="#fb7185" stroke-width="3"/>';
		s += U("spy", bx + 30, by + 14, 70, 70, RED) + T(bx + 130, by + 50, P(a.spookChat), 44) + T(bx + 130, by + 78, "Spooks / AI", 22, { w: 600 });
		s += '<path d="M' + (bx + 24) + " " + (by + 92) + " H" + (bx + bw - 24) + '" stroke="#fb7185" stroke-opacity="0.5" stroke-width="2"/>';
		s += U("per", bx + 38, by + 102, 56, 56, GRN) + T(bx + 130, by + 138, P(100 - a.spookChat), 40) + T(bx + 130, by + 166, "Non-Spooks", 22, { w: 600 });
		// The numbers, to the right of the callout
		var nx = bx + bw + 44; if (nx > 820) nx = 820;
		var lines = [
			[K.fmt(a.chatters) + " chatters", TXT, 30],
			[K.fmt(a.spookChatters) + " spooks / bots", "#fb7185", 24],
			[K.fmt(a.realChatters) + " real people", "#4ade80", 24],
			["", SUB, 10],
			["Quiet followers: " + K.fmt(a.quiet), TXT, 24],
			[K.fmt(a.realQuiet) + " real (" + K.pct(a.quietRealPct) + ")", "#4ade80", 22],
		];
		var ly = by + 30;
		lines.forEach(function (l) { if (l[0]) s += T(nx, ly, l[0], l[2], { f: l[1], w: l[2] > 26 ? 700 : 600 }); ly += l[2] + 12; });
		s += T(1250, 622, "mes.fm/spook-calculator", 18, { a: "end", f: "#64748b", w: 400 });
		$("sk-svg").innerHTML = s;
	}

	/* ---------- results ---------- */
	function stat(l, v, sub, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function result() {
		var a = last;
		$("sk-stats").innerHTML =
			stat("Real people per 100 comments", (a.realPer100 < 10 && a.realPer100 % 1 ? a.realPer100.toFixed(1) : Math.round(a.realPer100)), Math.round(a.spooksPer100) + " of every 100 come from spooks / bots", "tu-stat--hero sk-hero") +
			stat("Real followers", K.fmt(a.realFollowers), K.pct(100 - a.spookFollow) + " of " + K.fmt(a.followers)) +
			stat("Spooks / bots / AI following", K.fmt(a.spookFollowers), K.pct(a.spookFollow) + " of your followers") +
			stat("Real people in the chat", K.fmt(a.realChatters), "of " + K.fmt(a.chatters) + " active chatters") +
			stat("Spooks chat more", a.lean === Infinity ? "∞" : (a.lean ? (a.lean >= 10 ? Math.round(a.lean) : a.lean.toFixed(1)) + "×" : "—"), "as likely to comment as a real follower");
		var sent = "Of your " + K.fmt(a.followers) + " followers, " + K.fmt(a.realFollowers) + " are real people. Only " + K.fmt(a.chatters) + " chat, and " +
			(a.realChatters === 1 ? "just 1 of them is" : K.fmt(a.realChatters) + " of them are") + " real. The other " + K.fmt(a.realQuiet) + " real people are reading quietly.";
		$("sk-sent").textContent = sent;
		$("sk-cmr").textContent = K.fmt(K.realIn(S.comments, a));
		var w = $("sk-warn"); w.hidden = !a.warn.length; w.textContent = a.warn.length ? "⚠ These don't fit together: " + a.warn.join("; ") + "." : "";
	}
	function summary() {
		var a = last;
		return "Spook Calculator: " + K.fmt(a.followers) + " followers, " + K.pct(a.spookFollow) + " spooks / bots / AI = " + K.fmt(a.realFollowers) + " real people. " +
			K.pct(a.active) + " chat (" + K.fmt(a.chatters) + "), " + K.pct(a.spookChat) + " of them spooks / bots = " + K.fmt(a.realChatters) + " real chatters, about " +
			(Math.round(a.realPer100 * 10) / 10) + " real people per 100 comments. mes.fm/spook-calculator";
	}
	function update() {
		last = K.audience(S); draw(last); result(); markPreset(); save();
	}
	function png() {
		var svg = $("sk-svg").outerHTML.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" ');
		var img = new Image();
		img.onload = function () {
			var c = document.createElement("canvas"); c.width = 1280; c.height = 640; c.getContext("2d").drawImage(img, 0, 0);
			c.toBlob(function (b) { var u = URL.createObjectURL(b), l = document.createElement("a"); l.href = u; l.download = "spook-calculator.png"; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }, "image/png");
		};
		img.onerror = function () { toast("Could not make the picture in this browser."); };
		img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
	}

	/* ---------- account check ---------- */
	function signs() {
		$("sk-signs").innerHTML = K.SIGNS.map(function (s) {
			return '<li><label class="sk-sign"><input type="checkbox" data-s="' + s.id + '"' + (S.ticked.indexOf(s.id) >= 0 ? " checked" : "") + '>' +
				'<span class="sk-st"><b>' + esc(s.label) + '</b><span class="sk-w" title="Weight">' + "●".repeat(s.w) + '</span><small>' + esc(s.why) + "</small></span></label></li>";
		}).join("");
		$("sk-signs").addEventListener("change", function (e) {
			if (!e.target.dataset.s) return;
			S.ticked = Array.prototype.filter.call($("sk-signs").querySelectorAll("input:checked"), function () { return true; }).map(function (i) { return i.dataset.s; });
			check();
		});
		$("sk-clear").addEventListener("click", function () { S.ticked = []; Array.prototype.forEach.call($("sk-signs").querySelectorAll("input"), function (i) { i.checked = false; }); check(); });
		$("sk-name").addEventListener("input", function () { S.name = this.value; found(); });
	}
	function check() {
		var r = K.score(S.ticked);
		$("sk-gfill").style.width = r.score + "%";
		$("sk-gfill").style.background = r.level.color;
		$("sk-gscore").textContent = r.score;
		$("sk-lvl").textContent = (S.name ? S.name + ": " : "") + r.level.label;
		$("sk-lvl").style.color = r.level.color;
		$("sk-res").dataset.l = r.level.id;
		if (!DB || !r.groups.length) { $("sk-groups").innerHTML = r.groups.length ? "" : '<span class="tu-note">Tick the signs you have seen.</span>'; return; }
		$("sk-groups").innerHTML = '<span class="sk-gh">Signs like these, in the 9/11 Spooks Database:</span>' + r.groups.slice(0, 3).map(function (g) {
			return '<div class="sk-grp"><b>' + esc(GROUPS[g] || g) + '</b> ' + K.examples(DB.people, g, 5).map(function (p) {
				return '<a class="sk-chip" href="/911spooks-database#' + p.id + '">' + esc(p.name) + "</a>";
			}).join("") + "</div>";
		}).join("");
	}
	function found() {
		var box = $("sk-found"), q = S.name.trim();
		check();
		if (!q || !DB) { box.innerHTML = ""; return; }
		var m = K.findPerson(q, DB.people);
		if (!m.length) { box.innerHTML = '<p class="sk-none">Not in the 9/11 Spooks Database yet. Know something? <a href="/contact?subject=' + encodeURIComponent("9/11 Spooks Database: " + q) + '">Send it in</a>.</p>'; return; }
		var top = m[0], p = top.p;
		var posts = (p.posts || []).slice(0, 4).map(function (x) { return '<li><a href="' + esc(x.href) + '">' + esc(x.title) + "</a></li>"; }).join("");
		box.innerHTML = '<div class="sk-hit">' + (p.img ? '<img src="' + esc(p.img) + '" alt="" width="64" height="64" loading="lazy">' : '<span class="sk-ini">' + esc(p.name.slice(0, 1)) + "</span>") +
			'<div><b>' + esc(p.name) + '</b> is in the 9/11 Spooks Database <span class="sk-tag">' + esc(GROUPS[p.group] || p.group) + "</span>" +
			(p.note ? '<p>' + esc(p.note) + "</p>" : "") + (posts ? "<ul>" + posts + "</ul>" : "") +
			'<a class="tu-btn sk-open" href="/911spooks-database#' + top.id + '">Open their entry →</a></div></div>' +
			(m.length > 1 ? '<p class="sk-also">Also: ' + m.slice(1).map(function (x) { return '<a href="/911spooks-database#' + x.id + '">' + esc(x.p.name) + "</a>"; }).join(", ") + "</p>" : "");
	}
	function loadDb() {
		fetch("/911spooks-database/spooks.json").then(function (r) { return r.json(); }).then(function (d) { DB = d; GROUPS = d.groups || {}; found(); }).catch(function () { /* page still works without it */ });
	}

	/* ---------- start ---------- */
	load();
	var q = K.fromQuery(location.search);
	if (q) {
		["followers", "active", "spookFollow", "spookChat"].forEach(function (k) { if (q[k] != null) S[k] = q[k]; });
		S.name = q.name; S.ticked = q.ticked;
		try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* ignore */ }
	}
	presets(); setInputs(); wire(); signs(); $("sk-name").value = S.name; update(); check(); loadDb();
	function panel() { if (window.MESPanel) MESPanel.add($("sk-view"), { bar: $("sk-vbtns") }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);
	window.MESSpookDebug = { S: S, update: update, last: function () { return last; } };
})();
