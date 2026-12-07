/* MES CRM (mes.fm/crm): pure logic, no DOM. Runs in the page and in node (tests: node tool_apps_src/crm-tests.js).
   A database = { v, cur, stages, contacts, companies, deals, acts, tomb }. Every record has id, c (created ms), u (updated ms).
   tomb = {id: ms deleted}: deletes travel through merges (cloud file, Hive, backup files) like edits do. */
(function (root) {
	"use strict";
	var M = {};
	M.V = 1;
	M.KINDS = ["contacts", "companies", "deals", "acts"];
	M.ACT_KINDS = [["call", "📞", "Call"], ["email", "✉️", "Email"], ["meeting", "🤝", "Meeting"], ["note", "📝", "Note"], ["task", "✅", "Task"]];
	M.DEFAULT_STAGES = [
		{ id: "lead", name: "Lead", p: 10 }, { id: "qualified", name: "Qualified", p: 25 }, { id: "proposal", name: "Proposal", p: 50 },
		{ id: "negotiation", name: "Negotiation", p: 75 }, { id: "won", name: "Won", p: 100, end: "won" }, { id: "lost", name: "Lost", p: 0, end: "lost" }
	];

	/* ---------- small helpers ---------- */
	function str(v, max) { v = v == null ? "" : String(v); v = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim(); return max ? v.slice(0, max) : v; }
	function text(v, max) { v = v == null ? "" : String(v); v = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ""); return v.replace(/^\s+|\s+$/g, "").slice(0, max || 20000); }
	function num(v) { var n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
	function ms(v) { var n = +v; return isFinite(n) && n > 0 ? Math.round(n) : 0; }
	function day(v) { v = str(v); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""; }
	function idv(v) { v = str(v, 40); return /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : ""; }
	M.str = str;
	M.uid = function () {
		var a = "", c = "abcdefghijklmnopqrstuvwxyz0123456789", r;
		if (root.crypto && root.crypto.getRandomValues) { r = new Uint8Array(12); root.crypto.getRandomValues(r); for (var i = 0; i < 12; i++) a += c[r[i] % 36]; }
		else for (var j = 0; j < 12; j++) a += c[Math.floor(Math.random() * 36)];
		return a;
	};
	M.tags = function (v) {
		var list = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[,;|]| ::: /);
		var out = [], seen = {};
		list.forEach(function (t) { t = str(t, 40).replace(/^#/, ""); var k = t.toLowerCase(); if (t && !seen[k] && out.length < 30) { seen[k] = 1; out.push(t); } });
		return out;
	};
	M.digits = function (p) { return String(p || "").replace(/\D/g, ""); };
	M.pad = function (n) { return (n < 10 ? "0" : "") + n; };
	M.today = function (d) { d = d || new Date(); return d.getFullYear() + "-" + M.pad(d.getMonth() + 1) + "-" + M.pad(d.getDate()); };
	M.addDays = function (s, n) { var p = s.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2] + n); return M.today(d); };
	M.daysBetween = function (a, b) { function t(s) { var p = s.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); } return Math.round((t(b) - t(a)) / 864e5); };

	/* ---------- cleaning ---------- */
	function base(r, now) { return { id: idv(r.id) || M.uid(), c: ms(r.c) || now, u: ms(r.u) || ms(r.c) || now }; }
	M.cleanContact = function (r, now) {
		r = r || {}; now = now || Date.now();
		var o = base(r, now);
		o.name = str(r.name, 120); o.co = idv(r.co); o.title = str(r.title, 120);
		o.emails = (Array.isArray(r.emails) ? r.emails : str(r.emails).split(/[,;\s]+/)).map(function (e) { return str(e, 160).toLowerCase(); }).filter(function (e) { return /^[^\s@]+@[^\s@]+$/.test(e); }).slice(0, 6);
		o.phones = (Array.isArray(r.phones) ? r.phones : str(r.phones).split(/[,;]+/)).map(function (p) { return str(p, 40); }).filter(function (p) { return M.digits(p).length >= 3; }).slice(0, 6);
		o.tags = M.tags(r.tags); o.notes = text(r.notes, 20000); o.addr = text(r.addr, 400); o.web = str(r.web, 300);
		if (!o.name) o.name = o.emails[0] || o.phones[0] || "Unnamed";
		return o;
	};
	M.cleanCompany = function (r, now) {
		r = r || {}; now = now || Date.now();
		var o = base(r, now);
		o.name = str(r.name, 120) || "Unnamed company"; o.web = str(r.web, 300); o.phone = str(r.phone, 40); o.ind = str(r.ind, 80);
		o.tags = M.tags(r.tags); o.notes = text(r.notes, 20000); o.addr = text(r.addr, 400);
		return o;
	};
	M.cleanDeal = function (r, now, stages) {
		r = r || {}; now = now || Date.now();
		var o = base(r, now);
		o.title = str(r.title, 160) || "New deal"; o.val = num(r.val); o.stage = idv(r.stage);
		if (stages && !stages.some(function (s) { return s.id === o.stage; })) o.stage = stages[0] ? stages[0].id : "lead";
		if (!o.stage) o.stage = "lead";
		o.ct = idv(r.ct); o.co = idv(r.co); o.close = day(r.close); o.notes = text(r.notes, 20000); o.ord = isFinite(+r.ord) ? +r.ord : 0;
		return o;
	};
	M.cleanAct = function (r, now) {
		r = r || {}; now = now || Date.now();
		var o = base(r, now);
		o.k = M.ACT_KINDS.some(function (k) { return k[0] === r.k; }) ? r.k : "note";
		o.t = text(r.t, 4000); o.at = ms(r.at) || o.c; o.due = day(r.due); o.done = ms(r.done);
		o.ct = idv(r.ct); o.co = idv(r.co); o.dl = idv(r.dl);
		return o;
	};
	M.cleanStages = function (list) {
		var out = [], seen = {};
		(Array.isArray(list) ? list : []).forEach(function (s) {
			var id = idv(s && s.id); if (!id || seen[id] || out.length >= 12) return; seen[id] = 1;
			out.push({ id: id, name: str(s.name, 40) || id, p: Math.max(0, Math.min(100, Math.round(+s.p || 0))), end: s.end === "won" || s.end === "lost" ? s.end : undefined });
		});
		return out.length ? out : M.DEFAULT_STAGES.map(function (s) { return Object.assign({}, s); });
	};
	M.empty = function () { return { v: M.V, cur: "USD", stages: M.cleanStages(), su: 0, contacts: [], companies: [], deals: [], acts: [], tomb: {} }; };
	M.normalize = function (db) {
		db = db && typeof db === "object" ? db : {};
		var o = M.empty(), now = Date.now();
		o.cur = /^[A-Z]{3}$/.test(db.cur) ? db.cur : "USD";
		o.stages = M.cleanStages(db.stages); o.su = ms(db.su);
		var tomb = db.tomb && typeof db.tomb === "object" ? db.tomb : {};
		Object.keys(tomb).forEach(function (k) { if (idv(k) && ms(tomb[k])) o.tomb[k] = ms(tomb[k]); });
		function list(a, f) { var seen = {}; return (Array.isArray(a) ? a : []).map(function (r) { return f(r, now, o.stages); }).filter(function (r) { if (seen[r.id] || (o.tomb[r.id] && o.tomb[r.id] >= r.u)) return false; seen[r.id] = 1; return true; }); }
		o.contacts = list(db.contacts, M.cleanContact); o.companies = list(db.companies, M.cleanCompany);
		o.deals = list(db.deals, M.cleanDeal); o.acts = list(db.acts, M.cleanAct);
		return o;
	};

	/* ---------- changes ---------- */
	M.put = function (db, kind, rec, now) {
		now = now || Date.now();
		var f = { contacts: M.cleanContact, companies: M.cleanCompany, deals: M.cleanDeal, acts: M.cleanAct }[kind];
		var r = f(Object.assign({}, rec, { u: now }), now, db.stages);
		var i = db[kind].findIndex(function (x) { return x.id === r.id; });
		if (i >= 0) { r.c = db[kind][i].c; db[kind][i] = r; } else db[kind].push(r);
		delete db.tomb[r.id];
		return r;
	};
	M.remove = function (db, kind, id, now) {
		now = now || Date.now();
		var before = db[kind].length;
		db[kind] = db[kind].filter(function (x) { return x.id !== id; });
		if (db[kind].length === before) return false;
		db.tomb[id] = now;
		// links to it are cleared (the linked records keep their other data)
		if (kind === "companies") { db.contacts.forEach(function (c) { if (c.co === id) { c.co = ""; c.u = now; } }); db.deals.forEach(function (d) { if (d.co === id) { d.co = ""; d.u = now; } }); db.acts.forEach(function (a) { if (a.co === id) { a.co = ""; a.u = now; } }); }
		if (kind === "contacts") { db.deals.forEach(function (d) { if (d.ct === id) { d.ct = ""; d.u = now; } }); db.acts.forEach(function (a) { if (a.ct === id) { a.ct = ""; a.u = now; } }); }
		if (kind === "deals") db.acts.forEach(function (a) { if (a.dl === id) { a.dl = ""; a.u = now; } });
		return true;
	};
	M.byId = function (db, kind, id) { if (!id) return null; for (var i = 0; i < db[kind].length; i++) if (db[kind][i].id === id) return db[kind][i]; return null; };
	M.stage = function (db, id) { for (var i = 0; i < db.stages.length; i++) if (db.stages[i].id === id) return db.stages[i]; return db.stages[0]; };
	M.companyNamed = function (db, name) {
		var k = str(name).toLowerCase(); if (!k) return null;
		for (var i = 0; i < db.companies.length; i++) if (db.companies[i].name.toLowerCase() === k) return db.companies[i];
		return null;
	};
	M.ensureCompany = function (db, name, now) {
		name = str(name, 120); if (!name) return "";
		var c = M.companyNamed(db, name); if (c) return c.id;
		return M.put(db, "companies", { name: name }, now).id;
	};
	// move a deal to a stage (and place it before `beforeId` in that column, or at the end)
	M.moveDeal = function (db, id, stage, beforeId, now) {
		var d = M.byId(db, "deals", id); if (!d) return null;
		now = now || Date.now();
		var col = db.deals.filter(function (x) { return x.stage === stage && x.id !== id; }).sort(function (a, b) { return a.ord - b.ord; });
		var at = beforeId ? col.findIndex(function (x) { return x.id === beforeId; }) : -1;
		if (at < 0) at = col.length;
		col.splice(at, 0, d);
		col.forEach(function (x, i) { if (x.ord !== i || x === d) { x.ord = i; x.u = now; } });
		d.stage = stage; d.u = now;
		return d;
	};

	/* ---------- merging two copies (cloud file, Hive, backup): by id, newer `u` wins, deletes (tomb) beat older edits ---------- */
	M.merge = function (a, b) {
		a = M.normalize(a); b = M.normalize(b);
		var out = M.empty(), added = 0, updated = 0, removed = 0;
		out.stages = (b.su > a.su) ? b.stages : a.stages; out.su = Math.max(a.su, b.su);
		out.cur = b.su > a.su ? b.cur : a.cur;
		var tomb = Object.assign({}, a.tomb);
		Object.keys(b.tomb).forEach(function (k) { tomb[k] = Math.max(tomb[k] || 0, b.tomb[k]); });
		M.KINDS.forEach(function (k) {
			var map = {}, order = [];
			a[k].forEach(function (r) { map[r.id] = r; order.push(r.id); });
			b[k].forEach(function (r) {
				var o = map[r.id];
				if (!o) { map[r.id] = r; order.push(r.id); added++; }
				else if (r.u > o.u) { map[r.id] = r; updated++; }
			});
			out[k] = order.map(function (id) { return map[id]; }).filter(function (r) { if (tomb[r.id] && tomb[r.id] >= r.u) { if (a[k].some(function (x) { return x.id === r.id; })) removed++; return false; } return true; });
		});
		out.tomb = tomb;
		// keep the tombstone list from growing forever: 400 days
		var old = Date.now() - 400 * 864e5; Object.keys(out.tomb).forEach(function (k) { if (out.tomb[k] < old) delete out.tomb[k]; });
		return { db: out, added: added, updated: updated, removed: removed };
	};
	M.sig = function (db) { var s = db.su + "|" + db.cur; M.KINDS.forEach(function (k) { db[k].forEach(function (r) { s += "|" + r.id + ":" + r.u; }); }); return s + "|" + Object.keys(db.tomb).length; };

	/* ---------- backup file ---------- */
	M.backup = function (db) { return { app: "mes-crm", v: M.V, saved: new Date().toISOString(), data: M.normalize(db) }; };
	M.readBackup = function (t) {
		var j; try { j = typeof t === "string" ? JSON.parse(t) : t; } catch (e) { throw new Error("This file is not a MES CRM backup (it is not JSON)."); }
		if (j && j.app === "mes-crm" && j.data) return M.normalize(j.data);
		if (j && Array.isArray(j.contacts)) return M.normalize(j);
		throw new Error("This file is not a MES CRM backup.");
	};

	/* ---------- searching / views ---------- */
	function fold(s) { return String(s || "").toLowerCase().normalize ? String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : String(s || "").toLowerCase(); }
	M.fold = fold;
	M.hay = function (db, kind, r) {
		if (kind === "contacts") { var co = M.byId(db, "companies", r.co); return fold([r.name, r.title, co ? co.name : "", r.emails.join(" "), r.phones.join(" ") + " " + r.phones.map(M.digits).join(" "), r.tags.join(" "), r.notes, r.addr, r.web].join(" ")); }
		if (kind === "companies") return fold([r.name, r.web, r.phone, r.ind, r.tags.join(" "), r.notes, r.addr].join(" "));
		if (kind === "deals") { var c = M.byId(db, "contacts", r.ct), o = M.byId(db, "companies", r.co); return fold([r.title, r.notes, c ? c.name : "", o ? o.name : "", M.stage(db, r.stage).name].join(" ")); }
		var ct = M.byId(db, "contacts", r.ct), cp = M.byId(db, "companies", r.co), dl = M.byId(db, "deals", r.dl);
		return fold([r.t, r.k, ct ? ct.name : "", cp ? cp.name : "", dl ? dl.title : ""].join(" "));
	};
	// every word must match (a "-word" must not)
	M.matches = function (hay, q) {
		var words = fold(q).split(/\s+/).filter(Boolean);
		return words.every(function (w) { if (w[0] === "-" && w.length > 1) return hay.indexOf(w.slice(1)) < 0; return hay.indexOf(w) >= 0; });
	};
	M.find = function (db, kind, q, opt) {
		opt = opt || {};
		var tag = opt.tag ? opt.tag.toLowerCase() : "";
		var list = db[kind].filter(function (r) {
			if (tag && !(r.tags || []).some(function (t) { return t.toLowerCase() === tag; })) return false;
			if (opt.co && r.co !== opt.co) return false;
			if (opt.ct && r.ct !== opt.ct) return false;
			return !q || M.matches(M.hay(db, kind, r), q);
		});
		var sort = opt.sort || "name";
		var key = kind === "deals" ? "title" : kind === "acts" ? "t" : "name";
		if (sort === "new") list.sort(function (a, b) { return b.c - a.c; });
		else if (sort === "upd") list.sort(function (a, b) { return b.u - a.u; });
		else if (sort === "val") list.sort(function (a, b) { return (b.val || 0) - (a.val || 0); });
		else if (sort === "touch") { var last = M.lastTouch(db); list.sort(function (a, b) { return (last[a.id] || 0) - (last[b.id] || 0); }); }
		else list.sort(function (a, b) { return String(a[key]).localeCompare(String(b[key]), undefined, { sensitivity: "base", numeric: true }); });
		return list;
	};
	M.allTags = function (db, kind) {
		var n = {}, name = {};
		(kind ? db[kind] : db.contacts.concat(db.companies)).forEach(function (r) { (r.tags || []).forEach(function (t) { var k = t.toLowerCase(); n[k] = (n[k] || 0) + 1; if (!name[k]) name[k] = t; }); });
		return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b); }).map(function (k) { return { tag: name[k], n: n[k] }; });
	};
	// last logged activity per contact / company / deal (ms)
	M.lastTouch = function (db) {
		var o = {};
		db.acts.forEach(function (a) { if (a.due && !a.done) return; var t = a.done || a.at; [a.ct, a.co, a.dl].forEach(function (id) { if (id && (!o[id] || o[id] < t)) o[id] = t; }); });
		return o;
	};
	// open follow-ups (an activity with a due date and not done), split by today
	M.followups = function (db, today) {
		today = today || M.today();
		var r = { overdue: [], today: [], soon: [], later: [] };
		db.acts.forEach(function (a) {
			if (!a.due || a.done) return;
			var d = M.daysBetween(today, a.due);
			(d < 0 ? r.overdue : d === 0 ? r.today : d <= 7 ? r.soon : r.later).push(a);
		});
		function by(a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : a.c - b.c; }
		r.overdue.sort(by); r.today.sort(by); r.soon.sort(by); r.later.sort(by);
		return r;
	};
	M.timeline = function (db, f) {
		return db.acts.filter(function (a) { return (f.ct && a.ct === f.ct) || (f.co && a.co === f.co) || (f.dl && a.dl === f.dl); }).sort(function (a, b) { return (b.done || b.at) - (a.done || a.at); });
	};
	M.pipeline = function (db) {
		var out = db.stages.map(function (s) { return { stage: s, deals: [], sum: 0, weighted: 0 }; });
		var idx = {}; out.forEach(function (c, i) { idx[c.stage.id] = i; });
		db.deals.forEach(function (d) { var c = out[idx[d.stage] != null ? idx[d.stage] : 0]; c.deals.push(d); c.sum += d.val; c.weighted += d.val * c.stage.p / 100; });
		out.forEach(function (c) { c.deals.sort(function (a, b) { return a.ord - b.ord || a.c - b.c; }); c.sum = Math.round(c.sum * 100) / 100; c.weighted = Math.round(c.weighted * 100) / 100; });
		var open = out.filter(function (c) { return !c.stage.end; });
		return {
			cols: out,
			open: open.reduce(function (a, c) { return a + c.sum; }, 0),
			forecast: Math.round(open.reduce(function (a, c) { return a + c.weighted; }, 0) * 100) / 100,
			won: out.filter(function (c) { return c.stage.end === "won"; }).reduce(function (a, c) { return a + c.sum; }, 0),
			nOpen: open.reduce(function (a, c) { return a + c.deals.length; }, 0)
		};
	};

	/* ---------- CSV ---------- */
	M.parseCSV = function (t) {
		t = String(t || "").replace(/^\ufeff/, "");
		var first = t.split(/\r?\n/)[0] || "", sep = ",";
		[";", "\t"].forEach(function (s) { if (first.split(s).length > first.split(sep).length) sep = s; });
		var rows = [], row = [], f = "", q = false, i = 0, c;
		for (; i < t.length; i++) {
			c = t[i];
			if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
			if (c === '"' && f === "") q = true;
			else if (c === sep) { row.push(f); f = ""; }
			else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some(function (x) { return x !== ""; })) rows.push(row); row = []; }
			else f += c;
		}
		row.push(f); if (row.some(function (x) { return x !== ""; })) rows.push(row);
		return rows;
	};
	function csvCell(v) { v = v == null ? "" : String(v); return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
	M.toCSV = function (rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; };

	// a CSV of contacts (Google Contacts old + new format, Outlook, or plain columns) -> [{name, company, title, emails, phones, tags, notes, addr, web}]
	M.contactsFromCSV = function (t) {
		var rows = M.parseCSV(t); if (rows.length < 2) return { list: [], format: "empty" };
		var h = rows[0].map(function (x) { return fold(x).trim(); });
		function col(re) { var out = []; h.forEach(function (x, i) { if (re.test(x)) out.push(i); }); return out; }
		function one(re) { var a = col(re); return a.length ? a[0] : -1; }
		var fmt = h.indexOf("e-mail 1 - value") >= 0 || h.indexOf("labels") >= 0 || h.indexOf("group membership") >= 0 ? "google" : h.indexOf("e-mail address") >= 0 ? "outlook" : "plain";
		var iFull = one(/^(name|full name|display name|contact name|contact)$/), iFirst = one(/^(first name|given name|firstname|first)$/), iMid = one(/^(middle name|additional name)$/), iLast = one(/^(last name|family name|lastname|surname|last)$/);
		var iCo = one(/^(organization 1 - name|organization name|company|company name|organization|organisation|business|account name)$/), iTitle = one(/^(organization 1 - title|organization title|job title|title|position|role)$/);
		var iEm = col(/(e-?mail)( \d+)?( address)?( - value)?$|^e-?mail( \d+)?( address)?( \d+)?$/).filter(function (i) { return !/type|label|display/.test(h[i]); });
		var iPh = col(/phone|mobile|^tel|telephone|fax|pager|cell/).filter(function (i) { return !/type|label/.test(h[i]); });
		var iTags = col(/^(labels|group membership|categories|tags|tag|groups|group)$/), iNotes = col(/^(notes|note|comments|description)$/);
		var iWeb = one(/^(website 1 - value|web page|website|web|url|business web page|personal web page)$/);
		var iAddr = one(/^(address 1 - formatted|business address|home address|address|street address|address 1 - street|business street|home street)$/);
		var list = [];
		rows.slice(1).forEach(function (r) {
			function g(i) { return i >= 0 && i < r.length ? str(r[i]) : ""; }
			var name = g(iFull) || [g(iFirst), g(iMid), g(iLast)].filter(Boolean).join(" ");
			var emails = []; iEm.forEach(function (i) { g(i).split(/ ::: |[,;\s]+/).forEach(function (e) { if (/@/.test(e) && emails.indexOf(e.toLowerCase()) < 0) emails.push(e.toLowerCase()); }); });
			var phones = []; iPh.forEach(function (i) { g(i).split(/ ::: |;/).forEach(function (p) { p = str(p); if (M.digits(p).length >= 3 && !phones.some(function (x) { return M.digits(x) === M.digits(p); })) phones.push(p); }); });
			var tags = []; iTags.forEach(function (i) { M.tags(g(i)).forEach(function (x) { if (!/^\* ?myContacts$|^myContacts$|^\* ?starred$/i.test(x)) tags.push(x.replace(/^\* ?/, "")); }); });
			var notes = iNotes.map(g).filter(Boolean).join("\n");
			var co = g(iCo);
			if (!name && !emails.length && !phones.length && !co) return;
			list.push({ name: name || co || emails[0] || phones[0], company: co, title: g(iTitle), emails: emails, phones: phones, tags: M.tags(tags), notes: notes, addr: g(iAddr), web: g(iWeb) });
		});
		return { list: list, format: fmt };
	};
	// contacts -> CSV in Google Contacts' format (imports into Google, Outlook reads it too) or Outlook's
	M.contactsCSV = function (db, list, fmt) {
		list = list || db.contacts;
		function split(n) { var p = n.trim().split(/\s+/); return p.length < 2 ? [n, ""] : [p.slice(0, -1).join(" "), p[p.length - 1]]; }
		if (fmt === "outlook") {
			var rows = [["First Name", "Last Name", "Company", "Job Title", "E-mail Address", "E-mail 2 Address", "Mobile Phone", "Business Phone", "Business Street", "Web Page", "Categories", "Notes"]];
			list.forEach(function (c) { var n = split(c.name), co = M.byId(db, "companies", c.co); rows.push([n[0], n[1], co ? co.name : "", c.title, c.emails[0] || "", c.emails[1] || "", c.phones[0] || "", c.phones[1] || "", c.addr, c.web, c.tags.join(";"), c.notes]); });
			return M.toCSV(rows);
		}
		var r = [["First Name", "Last Name", "Organization Name", "Organization Title", "E-mail 1 - Value", "E-mail 2 - Value", "Phone 1 - Value", "Phone 2 - Value", "Address 1 - Formatted", "Website 1 - Value", "Labels", "Notes"]];
		list.forEach(function (c) { var n = split(c.name), co = M.byId(db, "companies", c.co); r.push([n[0], n[1], co ? co.name : "", c.title, c.emails[0] || "", c.emails[1] || "", c.phones[0] || "", c.phones[1] || "", c.addr, c.web, c.tags.join(" ::: "), c.notes]); });
		return M.toCSV(r);
	};
	M.dealsCSV = function (db) {
		var r = [["Deal", "Value", "Currency", "Stage", "Chance %", "Contact", "Company", "Expected close", "Created", "Notes"]];
		db.deals.forEach(function (d) { var s = M.stage(db, d.stage), c = M.byId(db, "contacts", d.ct), o = M.byId(db, "companies", d.co); r.push([d.title, d.val, db.cur, s.name, s.p, c ? c.name : "", o ? o.name : "", d.close, new Date(d.c).toISOString().slice(0, 10), d.notes]); });
		return M.toCSV(r);
	};

	/* ---------- vCard ---------- */
	function vUnesc(s) { return s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1"); }
	function qp(s) { try { return decodeURIComponent(s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, "%$1")); } catch (e) { return s; } }
	M.parseVCard = function (t) {
		var lines = String(t || "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").replace(/=\n/g, "=\n").split("\n");
		// quoted-printable soft breaks: join a line ending in "=" with the next
		var joined = [];
		for (var i = 0; i < lines.length; i++) { var l = lines[i]; while (/QUOTED-PRINTABLE/i.test(l) && /=$/.test(l) && i + 1 < lines.length) l = l.slice(0, -1) + lines[++i]; joined.push(l); }
		var out = [], cur = null;
		joined.forEach(function (l) {
			if (/^BEGIN:VCARD/i.test(l)) { cur = { name: "", company: "", title: "", emails: [], phones: [], tags: [], notes: "", addr: "", web: "", n: "" }; return; }
			if (/^END:VCARD/i.test(l)) { if (cur) { cur.name = cur.name || cur.n || cur.company || cur.emails[0] || cur.phones[0] || ""; delete cur.n; if (cur.name) out.push(cur); } cur = null; return; }
			if (!cur) return;
			var k = l.indexOf(":"); if (k < 0) return;
			var head = l.slice(0, k), val = l.slice(k + 1);
			var prop = head.split(";")[0].replace(/^item\d+\./i, "").toUpperCase();
			if (/ENCODING=QUOTED-PRINTABLE/i.test(head)) val = qp(val);
			if (prop === "FN") cur.name = vUnesc(val).trim();
			else if (prop === "N") { var p = val.split(";").map(vUnesc); cur.n = [p[3], p[1], p[2], p[0], p[4]].filter(function (x) { return x && x.trim(); }).join(" ").trim(); }
			else if (prop === "ORG") cur.company = vUnesc(val.split(";")[0]).trim();
			else if (prop === "TITLE") cur.title = vUnesc(val).trim();
			else if (prop === "EMAIL") { val = val.replace(/^mailto:/i, "").trim().toLowerCase(); if (val && cur.emails.indexOf(val) < 0) cur.emails.push(val); }
			else if (prop === "TEL") { val = val.replace(/^tel:/i, "").trim(); if (val) cur.phones.push(val); }
			else if (prop === "NOTE") cur.notes = vUnesc(val).trim();
			else if (prop === "CATEGORIES") cur.tags = M.tags(vUnesc(val).split(","));
			else if (prop === "URL" && !cur.web) cur.web = vUnesc(val).trim();
			else if (prop === "ADR" && !cur.addr) cur.addr = val.split(";").map(vUnesc).map(function (x) { return x.trim(); }).filter(Boolean).join(", ");
		});
		return out;
	};
	function vEsc(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1"); }
	M.toVCard = function (db, list) {
		return (list || db.contacts).map(function (c) {
			var co = M.byId(db, "companies", c.co), p = c.name.trim().split(/\s+/), last = p.length > 1 ? p.pop() : "";
			var l = ["BEGIN:VCARD", "VERSION:3.0", "FN:" + vEsc(c.name), "N:" + vEsc(last) + ";" + vEsc(p.join(" ")) + ";;;"];
			if (co) l.push("ORG:" + vEsc(co.name)); if (c.title) l.push("TITLE:" + vEsc(c.title));
			c.emails.forEach(function (e) { l.push("EMAIL;TYPE=INTERNET:" + e); });
			c.phones.forEach(function (x) { l.push("TEL:" + x); });
			if (c.addr) l.push("ADR:;;" + vEsc(c.addr) + ";;;;"); if (c.web) l.push("URL:" + c.web);
			if (c.tags.length) l.push("CATEGORIES:" + c.tags.map(vEsc).join(","));
			if (c.notes) l.push("NOTE:" + vEsc(c.notes));
			l.push("END:VCARD"); return l.join("\r\n");
		}).join("\r\n") + "\r\n";
	};

	/* ---------- adding imported people: same email / phone / name = the same person (details are added, nothing is lost) ---------- */
	M.findDuplicate = function (db, p) {
		var em = (p.emails || []).map(function (e) { return e.toLowerCase(); }), ph = (p.phones || []).map(M.digits).filter(function (d) { return d.length >= 7; });
		var nm = fold(p.name).trim();
		for (var i = 0; i < db.contacts.length; i++) {
			var c = db.contacts[i];
			if (c.emails.some(function (e) { return em.indexOf(e) >= 0; })) return c;
			if (c.phones.some(function (x) { var d = M.digits(x); return d.length >= 7 && ph.some(function (y) { return y.slice(-9) === d.slice(-9); }); })) return c;
			if (nm && fold(c.name).trim() === nm && !em.length && !ph.length) return c;
		}
		return null;
	};
	M.importContacts = function (db, list, now) {
		now = now || Date.now();
		var added = 0, merged = 0;
		list.forEach(function (p) {
			var co = p.company ? M.ensureCompany(db, p.company, now) : "";
			var d = M.findDuplicate(db, p);
			if (d) {
				var r = Object.assign({}, d);
				r.emails = d.emails.concat((p.emails || []).filter(function (e) { return d.emails.indexOf(e) < 0; }));
				r.phones = d.phones.concat((p.phones || []).filter(function (x) { return !d.phones.some(function (y) { return M.digits(y) === M.digits(x); }); }));
				r.tags = M.tags(d.tags.concat(p.tags || []));
				if (!r.co && co) r.co = co; if (!r.title && p.title) r.title = p.title;
				if (p.notes && r.notes.indexOf(p.notes) < 0) r.notes = (r.notes ? r.notes + "\n\n" : "") + p.notes;
				if (!r.addr && p.addr) r.addr = p.addr; if (!r.web && p.web) r.web = p.web;
				M.put(db, "contacts", r, now); merged++;
			} else { M.put(db, "contacts", { name: p.name, co: co, title: p.title, emails: p.emails, phones: p.phones, tags: p.tags, notes: p.notes, addr: p.addr, web: p.web }, now); added++; }
		});
		return { added: added, merged: merged };
	};

	/* ---------- money ---------- */
	M.money = function (v, cur, loc) {
		try { return new Intl.NumberFormat(loc, { style: "currency", currency: cur || "USD", minimumFractionDigits: (v || 0) % 1 && Math.abs(v) < 1000 ? 2 : 0, maximumFractionDigits: (v || 0) % 1 && Math.abs(v) < 1000 ? 2 : 0 }).format(v || 0); }
		catch (e) { return (cur || "") + " " + (Math.round((v || 0) * 100) / 100); }
	};
	M.example = function (now) {
		now = now || Date.now();
		var db = M.empty(), t = M.today(new Date(now));
		var a = M.ensureCompany(db, "Northwind Bakery", now), b = M.ensureCompany(db, "Blue Harbor Dental", now), c = M.ensureCompany(db, "Ridge Line Builders", now);
		M.byId(db, "companies", a).web = "northwind.example"; M.byId(db, "companies", a).ind = "Food"; M.byId(db, "companies", b).ind = "Health"; M.byId(db, "companies", c).ind = "Construction";
		var p1 = M.put(db, "contacts", { name: "Maria Lopez", co: a, title: "Owner", emails: ["maria@northwind.example"], phones: ["+1 604 555 0142"], tags: ["customer", "vip"], notes: "Prefers email. Two shops, opening a third in spring." }, now);
		var p2 = M.put(db, "contacts", { name: "Sam Chen", co: b, title: "Office manager", emails: ["sam@blueharbor.example"], phones: ["604-555-0177"], tags: ["lead"] }, now);
		var p3 = M.put(db, "contacts", { name: "Jordan Ellis", co: c, title: "Project lead", emails: ["jordan@ridgeline.example"], tags: ["lead", "referral"] }, now);
		var p4 = M.put(db, "contacts", { name: "Priya Shah", emails: ["priya.shah@example.com"], phones: ["+44 20 7946 0958"], tags: ["partner"], notes: "Met at the spring trade show." }, now);
		var d1 = M.put(db, "deals", { title: "Website for the third shop", val: 4800, stage: "proposal", ct: p1.id, co: a, close: M.addDays(t, 21) }, now);
		M.put(db, "deals", { title: "Booking system", val: 2500, stage: "qualified", ct: p2.id, co: b, close: M.addDays(t, 35) }, now);
		M.put(db, "deals", { title: "Site photos, monthly", val: 900, stage: "lead", ct: p3.id, co: c }, now);
		M.put(db, "deals", { title: "Logo refresh", val: 1200, stage: "won", ct: p1.id, co: a }, now);
		M.put(db, "acts", { k: "call", t: "Talked about the new shop's opening date and what the site needs.", at: now - 3 * 864e5, ct: p1.id, co: a, dl: d1.id }, now);
		M.put(db, "acts", { k: "task", t: "Send the proposal PDF", due: t, ct: p1.id, co: a, dl: d1.id }, now);
		M.put(db, "acts", { k: "email", t: "Follow up on the booking system demo", due: M.addDays(t, -2), ct: p2.id, co: b }, now);
		M.put(db, "acts", { k: "meeting", t: "Coffee to talk about referrals", due: M.addDays(t, 4), ct: p4.id }, now);
		return db;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = M; else root.MESCRM = M;
})(typeof window !== "undefined" ? window : globalThis);
