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
