/* MES Loudness for the desktop: a list of files, measured several at once by workers (meter.js) that read them piece by piece; the page of
   mes.fm/youtube-audio (window.MESYAApp) shows the one that is chosen. Copies at the goal loudness are written next to nothing: always new files. */
(function () {
	"use strict";
	var X = window.MESYAApp, Y = X && X.Y, $ = function (id) { return document.getElementById(id); }, KEY = "mes-loudness:desk", root = $("ya"); if (!window.MESDesk || !X) return;
	var O = { goal: "-14", own: -14, ceil: -1, limit: false, album: false, kind: "same", sort: "", down: false, mic: "" }; try { O = Object.assign(O, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* first start */ }
	function keep() { localStorage.setItem(KEY, JSON.stringify(O)); }
	var GOALS = [["-14", "YouTube, Spotify, Amazon: −14"], ["-16", "Podcasts, Apple Music: −16"], ["-23", "TV, Europe: −23"], ["-24", "TV, North America: −24"], ["own", "My own number"]], EXT = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|aifc?|aiff|mp4|m4v|mov|webm|mkv|m2ts|mts|ts)$/i, VIDEO = /^(mp4|m4v|mov|webm|mkv)$/;
	var list = [], cur = null, seq = 0, job = null, SEP = MESDesk.mac ? "/" : "\\";
	function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
	function plural(n) { return n + (n === 1 ? " file" : " files"); }

	/* ---------- the window ---------- */
	var main = document.createElement("main"); main.id = "ya-main"; [].slice.call(root.children).forEach(function (c) { if (c.id !== "yl" && c.id !== "ya-toast") main.appendChild(c); }); $("yl").after(main);
	var hi = document.createElement("div"); hi.className = "yl-hi"; hi.innerHTML = '<div class="yl-ico">🎚️</div><b>Drop songs, podcasts, videos or whole folders here</b><span>You see how loud each one really is (LUFS), its highest peak, and what YouTube, Spotify or TV would do to it. Then make copies at the right loudness. Your files stay on this computer and are never changed.</span><button type="button" class="tu-btn" data-c="add">Add files…</button>'; main.appendChild(hi);
	var one = document.createElement("div"); one.className = "yl-one"; $("ya-res").prepend(one);
	$("yl").innerHTML = '<div class="yl-top"><button type="button" class="tu-btn" data-c="add">Add files…</button><button type="button" class="tu-btn tu-btn--ghost" data-c="folder">Add a folder…</button><button type="button" class="tu-btn tu-btn--ghost" data-c="link">Link…</button><button type="button" class="tu-btn tu-btn--ghost" data-c="listen" id="yl-mic">🎤 Listen live…</button></div>'
		+ '<div class="yl-set"><label>Goal <select class="tu-input" id="yl-goal">' + GOALS.map(function (g) { return '<option value="' + g[0] + '">' + g[1] + "</option>"; }).join("") + '</select></label><label id="yl-ownl"><input class="tu-input" type="number" id="yl-own" min="-40" max="-5" step="0.5" aria-label="My own goal in LUFS"> LUFS</label>'
		+ '<label>Highest peak <input class="tu-input" type="number" id="yl-ceil" min="-9" max="0" step="0.5"> dBTP</label><label title="Without this, a file is only turned up as far as its peaks allow."><input type="checkbox" id="yl-limit"> Soften loud peaks when needed to reach the goal</label><label title="Keeps quiet and loud songs of an album apart: all get the same change."><input type="checkbox" id="yl-album"> Same change for all (album)</label></div>'
		+ '<div class="yl-box"><table class="yl-t"><thead><tr><th data-s="name">File</th><th data-s="integrated" title="Loudness of the whole file (integrated)">LUFS</th><th data-s="truePeak" title="Highest peak, also between samples">Peak dBTP</th><th data-s="range" title="Loudness range">Range</th><th data-s="duration">Length</th><th data-s="change" title="What a copy at the goal gets">Change</th><th></th></tr></thead><tbody id="yl-b"></tbody></table></div>'
		+ '<div class="yl-go"><button type="button" class="tu-btn" data-c="save-as" id="yl-all">Make copies…</button><label>as <select class="tu-input" id="yl-kind"><option value="same">the same kind of file</option><option value="wav">WAV, 24 bit</option></select></label><button type="button" class="tu-btn tu-btn--ghost" data-c="table" id="yl-csv">Save the table…</button><span class="yl-note" id="yl-note" role="status"></span><span class="yl-links"><a href="https://mes.fm/youtube-audio" target="_blank">Open on mes.fm</a><a href="https://mes.fm/all" target="_blank">More MES apps</a></span></div>';
	var pop = document.createElement("form"); pop.className = "yl-pop"; pop.hidden = true; root.appendChild(pop);
	function closePop() { pop.hidden = true; pop.onsubmit = null; }
	function openPop(html, at) { pop.innerHTML = html; pop.hidden = false; var r = (at || $("yl-mic")).getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px"; pop.style.top = r.bottom + 6 + "px"; var f = pop.querySelector("input,select"); if (f) f.focus(); }
	document.addEventListener("pointerdown", function (e) { if (!pop.hidden && !pop.contains(e.target)) closePop(); }); document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !pop.hidden) { closePop(); e.stopPropagation(); } }, true);

	/* ---------- the workers: measuring first come, first served; a few files at once ---------- */
	var MAX = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), idle = [], made = 0, wait = [], runs = {}, jobN = 0;
	function pump() {
		while (wait.length && (idle.length || made < MAX)) {
			var j = wait.shift(); if (j.off) continue; var w = idle.pop(); if (!w) { w = new Worker("/js/meter.js"); made++; w.onmessage = told; w.onerror = broke; } w.job = j; j.w = w; runs[j.id] = j; j.start(w);
		}
	}
	function broke(e) { e.preventDefault(); var j = this.job; made--; this.terminate(); if (j) { delete runs[j.id]; j.no(new Error("This file can't be read (" + (e.message || "the reader stopped") + ").")); } pump(); }
	function told(e) {
		var m = e.data, j = runs[m.id]; if (!j) return;
		if (m.prog != null) { if (j.prog) j.prog(m.prog); return; }
		if (m.write) { var w = this; j.out.write({ type: "write", position: m.write.pos, data: m.write.data }).then(function () { w.postMessage({ id: j.id, do: "ack", k: m.write.k }); }, function (er) { w.postMessage({ id: j.id, do: "ack", k: m.write.k, error: String(er && er.message || er) }); }); return; }
		delete runs[m.id]; this.job = null; idle.push(this); if (m.error) j.no(new Error(m.error)); else j.yes(m.done); pump();
	}
	function work(what, file, o) { var j; o = o || {}; var p = new Promise(function (yes, no) { j = { id: ++jobN, yes: yes, no: no, prog: o.prog, out: o.out, start: function (w) { w.postMessage({ id: j.id, do: what, file: file, opt: o.opt }); } }; if (o.first) wait.unshift(j); else wait.push(j); }); p.job = j; pump(); return p; }
	function halt(j) { if (!j) return; if (j.w && runs[j.id]) j.w.postMessage({ id: j.id, do: "stop" }); else { j.off = true; j.no(new Error("stopped")); } }

	/* ---------- the list ---------- */
	function fileOf(it) { return it.file ? Promise.resolve(it.file) : MESDesk.bigFile(it.path); }
	function add(files) {   // [{path, name}] or File objects that know their path
		var fresh = [], l = files.filter(function (f) { return EXT.test(f.name); }), odd = files.length - l.length;
		l.forEach(function (f) { if (f.path && list.some(function (x) { return MESDesk.samePath(x.path, f.path); })) return; var it = { id: ++seq, name: f.name, path: f.path || "", deskPath: f.path || "", file: f.path ? null : f.file, status: "wait", prog: 0 }; list.push(it); fresh.push(it); });
		if (odd) X.toast(plural(odd) + " left out: no sound or video this program reads"); else if (!fresh.length && l.length) X.toast(l.length === 1 ? l[0].name + " is in the list already" : "They are in the list already");
		fresh.forEach(function (it) { read(it); }); if (fresh.length && (!cur || !list.includes(cur))) choose(fresh[0]); paint(); return fresh;
	}
	function read(it, first) {
		it.status = "wait"; it.prog = 0; var again = !!it.sum;
		return fileOf(it).then(function (f) { if (it.gone) throw new Error("stopped"); it.size = f.size; var p = work("measure", f, { first: first, prog: function (x) { it.status = "busy"; it.prog = x; bar(it); } }); it.job = p.job; return p; }).then(function (r) {
			var Z = r.Z; [Z.kblk, Z.rblk, Z.zblk, Z.spec].concat(Z.wmin, Z.wmax).forEach(function (g) { Object.setPrototypeOf(g, Y.Grow.prototype); g.T = g.a.constructor; }); Object.setPrototypeOf(Z, Y.Analyzer.prototype);
			it.job = null; it.status = "done"; it.err = ""; it.codec = r.codec; it.video = r.video; it.nch = r.nch; it.rate = r.rate; it.Z = Z; it.sum = Z.summary(); it.k = Z.kblk.view().slice(); it.seen = ++seq; room(); if (cur === it) show(it); if (!again) note();
		}).catch(function (e) { it.job = null; if (it.gone) return; it.status = "err"; it.err = e.message === "stopped" ? "Stopped" : e.message || String(e); if (cur === it) show(it); }).then(paint);
	}
	/* the curves of a file are kept while there is room (about 300 MB), then only its numbers: it is read again when chosen */
	function weight(it) { var z = it.Z; return z ? z.spec.a.byteLength + 2 * z.wmin.reduce(function (s, g) { return s + g.a.byteLength; }, 0) : 0; }
	var ROOM = 3e8; function room() { var l = list.filter(function (x) { return x.Z && x !== cur && x.path; }).sort(function (a, b) { return a.seen - b.seen; }), sum = list.reduce(function (s, x) { return s + weight(x); }, 0); while (sum > ROOM && l.length) { var o = l.shift(); sum -= weight(o); o.Z = null; } }
	function choose(it) { cur = it; if (it) it.seen = ++seq; show(it); paint(); }
	var shown = null, url = null;
	function show(it) {
		var on = !!it && it.status === "done"; main.classList.toggle("is-empty", !on); hi.hidden = list.length > 0 || X.listening(); X.msg(it && it.status === "err" ? esc(it.name + ": " + it.err) : "");
		if (!on) { shown = null; X.hide(); return; } if (!it.Z) { X.hide(); if (!it.job && it.status === "done") read(it, true); return; }
		if (shown === it.Z) return oneBar(); shown = it.Z; if (url) { URL.revokeObjectURL(url); url = null; }
		showing = true; try { X.show(it.Z, it.src || { kind: "file", title: it.name, size: it.size }, it.link || null); } finally { showing = false; } oneBar();
		if (it.path) MESDesk.bigFile(it.path).then(function (f) { if (cur !== it || shown !== it.Z) return; url = URL.createObjectURL(f); X.sound(url); }).catch(function () { });
	}
	var showing = false;
	window.MESLoudDesk = {
		done: function (Z, sum, src) {   // a link or the microphone was measured by the page itself
			if (showing) return; var it = { id: ++seq, name: src.title || "Sound", path: "", src: src, link: src.link || "", status: "done", Z: Z, sum: sum, k: Z.kblk.view().slice(), video: false, seen: ++seq, mem: true }; if (src.kind !== "direct" && src.kind !== "odysee") it.link = "";
			shown = Z; list.push(it); cur = it; main.classList.remove("is-empty"); hi.hidden = true; oneBar(); paint();
		},
		input: function () { return navigator.mediaDevices.getUserMedia({ audio: { deviceId: O.mic ? { ideal: O.mic } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); },
		inputName: function () { var d = new Date(); return "Live, " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); },
		live: function (on) { $("yl-mic").textContent = on ? "■ Stop listening" : "🎤 Listen live…"; if (on) { cur = null; shown = null; X.msg(""); main.classList.remove("is-empty"); hi.hidden = true; paint(); } else if (!cur) { main.classList.add("is-empty"); hi.hidden = list.length > 0; } }
	};

	/* ---------- what a copy at the goal gets ---------- */
	function goal() { return O.goal === "own" ? +O.own : +O.goal; }
	function measured() { return list.filter(function (x) { return x.sum && isFinite(x.sum.integrated); }); }
	/* one change for all: the loudness of everything together, as if played one after the other */
	function common() { var l = measured(); if (!l.length) return 0; var n = 0; l.forEach(function (x) { n += x.k.length; }); var all = new Float64Array(n), o = 0; l.forEach(function (x) { all.set(x.k, o); o += x.k.length; }); var L = Y.Analyzer.prototype.loudness.call({ kblk: { view: function () { return all; } } }).integrated, g = goal() - L; if (!O.limit) g = Math.min.apply(null, [g].concat(l.map(function (x) { return O.ceil - x.sum.truePeak; }))); return g; }
	function change(it, all) {
		var s = it.sum; if (!s || !isFinite(s.integrated)) return null; var want = O.album ? all : goal() - s.integrated, left = O.ceil - s.truePeak, over = want > left + 0.02;
		return { db: over && !O.limit ? Math.min(want, left) : want, soft: over && O.limit, held: over && !O.limit, end: s.integrated + (over && !O.limit ? Math.min(want, left) : want) };
	}
	function db(x) { return (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1); }

	/* ---------- drawing ---------- */
	function val(it, k, all) { if (k === "name") return it.name.toLowerCase(); if (k === "change") { var c = change(it, all); return c ? c.db : -1e9; } return it.sum ? it.sum[k] : -1e9; }
	function order(all) { if (!O.sort) return list; var s = O.down ? -1 : 1; return list.slice().sort(function (a, b) { var x = val(a, O.sort, all), y = val(b, O.sort, all); return (O.sort === "name" ? x.localeCompare(y, undefined, { numeric: true }) : x - y) * s || a.id - b.id; }); }
	var rows = new Map(), later = 0; function paint() { if (!later) later = setTimeout(draw, 30); }
	function draw() {
		later = 0; var all = O.album ? common() : 0, b = $("yl-b"), f = Y.fmtDb;
		order(all).forEach(function (it, i) {
			var tr = rows.get(it); if (!tr) { tr = document.createElement("tr"); tr.tabIndex = 0; tr.it = it; rows.set(it, tr); } if (b.children[i] !== tr) b.insertBefore(tr, b.children[i] || null);
			var c = change(it, all), s = it.sum, sub = it.status === "err" ? '<span class="yl-sub bad">' + esc(it.err) + "</span>" : it.copying != null ? '<span class="yl-sub">Making the copy…</span><span class="yl-bar"><i style="width:' + Math.round(it.copying * 100) + '%"></i></span>' : it.status === "busy" || (it.status === "wait" && it.job) ? '<span class="yl-sub">' + (it.status === "busy" ? "Measuring…" : "Waiting…") + '</span><span class="yl-bar"><i style="width:' + Math.round(it.prog * 100) + '%"></i></span>'
				: it.copy ? '<span class="yl-sub ' + (it.copy.bad ? "bad" : "good") + '">' + esc(it.copy.text) + "</span>" : s && s.clips ? '<span class="yl-sub bad">Clipping: ' + s.clips + (s.clips === 1 ? " spot" : " spots") + "</span>" : it.nch > 2 ? '<span class="yl-sub">' + it.nch + " channels, measured as stereo</span>" : "";
			var h = '<td title="' + esc(it.path || it.name) + '">' + esc(it.name) + sub + "</td><td>" + (s ? "<b>" + f(s.integrated) + "</b>" : "") + "</td><td" + (s && s.truePeak > O.ceil + 0.05 ? ' class="yl-down"' : "") + ">" + (s ? f(s.truePeak) : "") + "</td><td>" + (s && isFinite(s.range) ? s.range.toFixed(1) : "") + "</td><td>" + (s ? Y.fmtTime(s.duration) : "") + "</td><td>" + (c ? '<span class="' + (c.db > 0.05 ? "yl-up" : c.db < -0.05 ? "yl-down" : "") + '" title="' + (c.held ? "The peaks allow no more: it ends at " + f(c.end) + " LUFS" : c.soft ? "Loud peaks are softened" : "") + '">' + (Math.abs(c.db) < 0.05 ? "none" : db(c.db) + " dB") + (c.held ? " ⚠" : c.soft ? " ≈" : "") + "</span>" : "") + '</td><td><button type="button" class="yl-x" aria-label="Remove ' + esc(it.name) + ' from the list" title="Remove from the list">✕</button></td>';
			if (tr.h !== h) { tr.innerHTML = h; tr.h = h; } tr.className = it === cur ? "on" : ""; tr.setAttribute("aria-selected", it === cur);
		});
		rows.forEach(function (tr, it) { if (list.indexOf(it) < 0) { tr.remove(); rows.delete(it); } });
		[].forEach.call(document.querySelectorAll(".yl-t th[data-s]"), function (t) { var on = t.dataset.s === O.sort; t.setAttribute("aria-sort", on ? O.down ? "descending" : "ascending" : "none"); t.textContent = t.textContent.replace(/ [▲▼]$/, "") + (on ? O.down ? " ▼" : " ▲" : ""); });
		var n = copies().length; $("yl-all").disabled = !n && !job; $("yl-all").textContent = job ? "■ Stop" : n > 1 ? "Make " + n + " copies at " + f(goal()) + " LUFS…" : "Make a copy at " + f(goal()) + " LUFS…"; $("yl-csv").disabled = !measured().length; note(); oneBar(); MESDesk.report();
	}
	function bar(it) { var tr = rows.get(it), i = tr && tr.querySelector(".yl-bar i"); if (i && it.shownAs === it.status) { i.style.width = Math.round((it.copying != null ? it.copying : it.prog) * 100) + "%"; } else { it.shownAs = it.status; paint(); } prog(); }
	function busyN() { return list.filter(function (x) { return x.job || x.copying != null; }).length; }
	function note() {
		var b = list.filter(function (x) { return x.job; }).length, e = list.filter(function (x) { return x.status === "err"; }).length, all = O.album ? common() : 0, held = measured().filter(function (x) { var c = change(x, all); return c && c.held; }).length;
		$("yl-note").textContent = job ? job.text : b ? "Measuring: " + b + " to go of " + list.length + "." : !list.length ? "Copies are new files. Your originals are never changed." : (held ? "⚠ " + (O.album ? "The loudest peak allows only this change for all." : plural(held) + " can't be turned up all the way: the peaks are too high. Tick “Soften loud peaks” to reach the goal.") : plural(list.length) + (e ? ", " + e + " could not be read" : "") + ". Copies are new files; your originals are never changed."); prog();
	}
	function prog() { var l = list.filter(function (x) { return x.job || x.copying != null; }), f = l.length ? l.reduce(function (s, x) { return s + (x.copying != null ? x.copying : x.prog || 0); }, 0) / l.length : -1; if (job) f = job.done(); if (prog.v === (f = f < 0 ? -1 : Math.round(f * 100) / 100)) return; prog.v = f; MESDesk.call("progress", f < 0 ? -1 : Math.min(0.99, Math.max(0.01, f))).catch(function () { }); }
	function oneBar() {
		if (!cur || cur.status !== "done") { one.innerHTML = ""; one.h = ""; return; } var c = change(cur, O.album ? common() : 0), can = c && cur.path;
		var h = (can ? '<button type="button" class="tu-btn" data-c="save"' + (job ? " disabled" : "") + ">Save this one at " + Y.fmtDb(c.end) + " LUFS…</button><span>" + (Math.abs(c.db) < 0.05 ? "It is at the goal already." : (c.db > 0 ? "Turned up " : "Turned down ") + Math.abs(c.db).toFixed(1) + " dB" + (c.soft ? ", loud peaks softened" : c.held ? ". Its peaks allow no more" : "") + (cur.video && O.kind === "same" ? ". The picture is copied as it is" : "") + ".") + "</span>" : cur.src ? "<span>Measured from " + (cur.src.kind === "capture" ? "a sound input" : "the internet") + ": copies can be made of files only.</span>" : "") + (cur.copy && cur.copy.path ? '<button type="button" class="tu-btn tu-btn--ghost" data-c="show">Show the copy</button>' : "");
		if (one.h !== h) { one.innerHTML = h; one.h = h; }
	}

	/* ---------- copies ---------- */
	function copies() { return list.filter(function (x) { return x.path && x.status === "done" && x.sum && isFinite(x.sum.integrated); }); }
	function extOf(it) { if (O.kind === "wav") return "wav"; var e = /\.([^.]+)$/.exec(it.name)[1].toLowerCase(); return VIDEO.test(e) && it.video ? (e === "m4v" ? "mp4" : e) : it.video ? "mp4" : e === "mp3" && it.nch < 3 && [44100, 48000, 32000, 24000, 22050, 16000].indexOf(it.sum.sampleRate) >= 0 ? "mp3" : /^(ogg|oga|opus|webm|mkv)$/.test(e) ? "ogg" : /^(m4a|aac|mp4|m4v|mov|mp3|ts|mts|m2ts)$/.test(e) ? "m4a" : "wav"; }
	function nameFor(it) { return it.name.replace(/\.[^.]+$/, "") + " (" + (goal() < 0 ? "-" : "") + Math.abs(goal()) + " LUFS)." + extOf(it); }
	var RATES = [128, 160, 192, 224, 256, 320];
	function fresh(dir, name) { var b = name.replace(/\.[^.]+$/, ""), e = name.slice(b.length), i = 1; return (function next() { var n = i > 1 ? b + " " + i + e : name; i++; return MESDesk.call("child", dir.path, n, "file", false).then(next, function (er) { if (er.name !== "NotFoundError" || i > 9999) throw er; return MESDesk.call("child", dir.path, n, "file", true); }); })(); }
	function one1(it, at, fixed, trim) {   // at: {path, name} of the new file
		var h = new MESDesk.Handle("file", at.path, at.name), out = null, did = null, ext = /\.([^.]+)$/.exec(at.name)[1].toLowerCase(), low = it.sum.sampleRate < 32000, kb = RATES.find(function (r) { return r >= it.rate / 1000 - 4; }) || 320;
		it.copying = 0; it.copy = null; paint(); if (MESDesk.samePath(at.path, it.path)) return Promise.reject(new Error("The original is never overwritten. Choose another name."));
		return fileOf(it).then(function (f) { return h.createWritable().then(function (w) { out = w; var p = work("copy", f, { out: w, first: true, prog: function (x) { it.copying = x; bar(it); }, opt: { goal: goal(), ceil: +O.ceil, limit: O.limit, fixed: fixed, sum: { integrated: it.sum.integrated, truePeak: it.sum.truePeak }, n: Math.round(it.sum.duration * it.sum.sampleRate), ext: ext, trim: trim || 0, rate: 1000 * (low ? Math.min(160, kb) : Math.max(192, kb)) } }); it.cjob = p.job; return p; }); })
			.then(function (r) { did = r; return out.close(); }).then(function () { return MESDesk.bigFile(at.path); }).then(function (f) { return work("measure", f, { first: true }); })   // read the finished file back: what it says is what was measured
			.then(function (r) { Object.setPrototypeOf(r.Z.kblk, Y.Grow.prototype); [r.Z.rblk, r.Z.zblk].forEach(function (g) { Object.setPrototypeOf(g, Y.Grow.prototype); }); var s = Y.Analyzer.prototype.summary.call(Object.setPrototypeOf(r.Z, Y.Analyzer.prototype)), miss = (did.limited && fixed == null ? goal() : it.sum.integrated + did.gain) - s.integrated;
				if (trim == null && Math.abs(miss) > 0.15 && Math.abs(miss) < 3) return one1(it, at, fixed, miss);   // the MP3 encoder makes things a little quieter: once more, with that much added
				it.copying = null; it.cjob = null; it.copy = { path: at.path, name: at.name, lufs: s.integrated, tp: s.truePeak, text: "✓ Copy: " + Y.fmtDb(s.integrated) + " LUFS, peak " + Y.fmtDb(s.truePeak) }; MESDesk.call("opened", it.path).catch(function () { }); paint(); return true; })
			.catch(function (e) { it.copying = null; it.cjob = null; return Promise.resolve(out && out.abort()).catch(function () { }).then(function () { if (e.message !== "stopped") it.copy = { bad: true, text: "No copy: " + (e.message || e) }; paint(); throw e; }); });
	}
	function saveOne(it) {
		it = it || cur; if (!it || !it.path || !change(it, 0) || job) return Promise.resolve(false); var fixed = O.album ? common() : null;
		return MESDesk.call("saveAs", nameFor(it), it.path, true).then(function (r) { if (!r) return false; return one1(it, r, fixed).then(function () { X.toast("Saved " + r.name); return true; }); }).catch(function (e) { if (e.message !== "stopped") X.toast("No copy: " + (e.message || e)); return false; });
	}
	function saveMany() {
		if (job) { stopCopies(); return Promise.resolve(false); } var l = copies(); if (!l.length) return Promise.resolve(false); if (l.length === 1) return saveOne(l[0]); var fixed = O.album ? common() : null;
		return MESDesk.call("pickDir").then(function (d) {
			if (!d) return false; var i = 0, bad = 0, ok = 0, J = job = { off: false, text: "", done: function () { return (ok + bad + l.reduce(function (s, x) { return s + (x.copying || 0); }, 0)) / l.length; } }, names = Promise.resolve();
			function say() { J.text = "Making copies: " + (ok + bad) + " of " + l.length + " done."; paint(); } say();
			function lane() { if (J.off || i >= l.length) return Promise.resolve(); var it = l[i++], n = names = names.catch(function () { }).then(function () { return fresh(d, nameFor(it)); }); return n.then(function (r) { return one1(it, r, fixed).catch(function (e) { return tidy(d, r).then(function () { throw e; }); }); }).then(function () { ok++; }, function () { bad++; }).then(say).then(lane); }
			var lanes = []; for (var k = 0; k < Math.max(1, Math.min(4, MAX - 1)); k++) lanes.push(lane());
			return Promise.all(lanes).then(function () { job = null; paint(); X.toast(J.off ? "Stopped. " + plural(ok) + " saved in " + d.name : plural(ok) + " saved in " + d.name + (bad ? ", " + bad + " could not be made" : "")); return !bad && !J.off; });
		}).catch(function (e) { job = null; paint(); X.toast("Could not save: " + (e.message || e)); return false; });
	}
	/* an empty file that was only made to hold the name: into the bin when its copy failed */
	function tidy(d, r) { return MESDesk.call("info", r.path).then(function (i) { return i.size ? null : MESDesk.call("remove", d.path, r.name); }).catch(function () { }); }
	function stopCopies() { if (job) job.off = true; list.forEach(function (x) { if (x.cjob) halt(x.cjob); }); }

	/* ---------- the table ---------- */
	function table(sep) {
		var all = O.album ? common() : 0, q = function (s) { s = String(s); return sep === "," && /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, n = function (x) { return isFinite(x) ? x.toFixed(2) : ""; };
		return [["File", "Loudness LUFS", "True peak dBTP", "Loudness range LU", "Loudest 3 s LUFS", "Sample peak dBFS", "Noise floor dBFS", "Clipped spots", "Length s", "Channels", "Sample rate Hz", "Change to " + goal() + " LUFS dB", "Copy LUFS", "Copy peak dBTP", "Path"]].concat(order(all).filter(function (x) { return x.sum; }).map(function (x) { var s = x.sum, c = change(x, all), y = x.copy && !x.copy.bad ? x.copy : null; return [x.name, n(s.integrated), n(s.truePeak), n(s.range), n(s.shortTermMax), n(s.samplePeak), n(s.noiseFloor), s.clips, s.duration.toFixed(1), x.nch || s.channels, s.sampleRate, c ? n(c.db) : "", y ? n(y.lufs) : "", y ? n(y.tp) : "", x.path]; })).map(function (r) { return r.map(q).join(sep); }).join("\r\n") + "\r\n";
	}

	/* ---------- adding: files, folders, links, the microphone ---------- */
	function folder(d) {   // everything in it that has sound, also in folders inside; hidden ones and other kinds are left out
		var out = [], n = 0; X.toast("Looking through " + d.name + "…");
		return (function walk(p, deep) { return MESDesk.call("list", p).then(function (l) { return l.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }).reduce(function (q, e) { return q.then(function () { if (e.name[0] === "." || n > 5000) return; var f = p + SEP + e.name; if (e.dir) return deep < 12 ? walk(f, deep + 1).catch(function () { }) : null; if (EXT.test(e.name)) { n++; out.push({ path: f, name: e.name }); } }); }, Promise.resolve()); }); })(d.path, 0).then(function () { if (!out.length) X.toast("No sound or video files in " + d.name); else { add(out); X.toast(plural(out.length) + " from " + d.name); } });
	}
	function say(e) { X.toast(String(e && e.message || e)); }
	function link() {
		openPop('<b style="flex:1 1 100%">Measure a link</b><input class="tu-input" type="url" placeholder="3Speak, or a link to an .mp3 / .mp4 / .wav" aria-label="Link"><button class="tu-btn">Measure</button>', document.querySelector('.yl-top [data-c="link"]'));
		pop.onsubmit = function (e) { e.preventDefault(); var v = pop.querySelector("input").value; closePop(); hi.hidden = list.length > 0; X.link(v); };
	}
	function listen() {
		if (X.listening()) return X.stop(); return navigator.mediaDevices.enumerateDevices().then(function (l) {
			l = l.filter(function (d) { return d.kind === "audioinput" && d.deviceId !== "communications"; }); if (!l.length) return X.toast("No microphone or sound input was found"); if (l.length < 2 || !l[0].label) return X.listen(false);
			openPop('<b style="flex:1 1 100%">Listen live to</b><select class="tu-input">' + l.map(function (d) { return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === O.mic ? " selected" : "") + ">" + esc(d.label) + "</option>"; }).join("") + '</select><button class="tu-btn">Start</button><span class="yl-sub" style="flex:1 1 100%">Shows the loudness while you speak or play. The sound stays on this computer.</span>');
			pop.onsubmit = function (e) { e.preventDefault(); O.mic = pop.querySelector("select").value; keep(); closePop(); X.listen(false); };
		}).catch(say);
	}
	function remove(it) { var i = list.indexOf(it); if (i < 0) return; it.gone = true; halt(it.job); halt(it.cjob); list.splice(i, 1); if (cur === it) choose(list[Math.min(i, list.length - 1)] || null); paint(); }
	function clear() { list.slice().forEach(function (x) { x.gone = true; halt(x.job); halt(x.cjob); }); list = []; choose(null); }
	function pick() { return MESDesk.call("pickOpen", true).then(function (l) { if (l) add(l); }).catch(say); }
	function pickFolder() { return MESDesk.call("pickDir").then(function (d) { return d && folder(d); }).catch(say); }

	/* ---------- clicks, keys, drops ---------- */
	var CMD = {
		add: pick, folder: pickFolder, link: link, listen: listen, save: function () { return saveOne(cur); }, "save-as": saveMany, table: function () { return MESDesk.saveFile(new Blob(["\ufeff" + table(",")], { type: "text/csv" }), "Loudness.csv").then(function (n) { if (n) X.toast("Saved " + n); }).catch(say); },
		show: function () { if (cur && cur.copy && cur.copy.path) return MESDesk.call("reveal", cur.copy.path).catch(function () { X.toast("That file is not there any more"); }); }, remove: function () { remove(cur); }, clear: clear, "copy-table": function () { X.copy(table("\t"), "Table copied: paste it into a spreadsheet"); }, "copy-sum": function () { $("ya-copy").click(); },
		play: X.play, stop: stopCopies, "zoom-in": function () { X.zoom(0.5); }, "zoom-out": function () { X.zoom(2); }, "zoom-reset": function () { X.zoom(0); }
	};
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b && !b.disabled) CMD[b.dataset.c](); });
	$("yl-b").addEventListener("click", function (e) { var tr = e.target.closest("tr"); if (!tr) return; if (e.target.closest(".yl-x")) remove(tr.it); else if (!X.listening()) choose(tr.it); });
	$("yl-b").addEventListener("keydown", function (e) { var tr = e.target.closest("tr"); if (!tr || e.target !== tr) return; var to = e.key === "ArrowDown" ? tr.nextElementSibling : e.key === "ArrowUp" ? tr.previousElementSibling : null; if (to) { e.preventDefault(); to.focus(); choose(to.it); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (e.key === " " && cur === tr.it) X.play(); else choose(tr.it); } else if (e.key === "Delete" || e.key === "Backspace") { var n = tr.nextElementSibling || tr.previousElementSibling; remove(tr.it); if (n) n.focus(); } });
	document.querySelector(".yl-t thead").addEventListener("click", function (e) { var t = e.target.closest("th[data-s]"); if (!t) return; var k = t.dataset.s; if (O.sort === k) { if (O.down === (k === "name")) { O.sort = ""; O.down = false; } else O.down = !O.down; } else { O.sort = k; O.down = k !== "name"; } keep(); paint(); });
	function set() { $("yl-goal").value = O.goal; $("yl-own").value = O.own; $("yl-ownl").hidden = O.goal !== "own"; $("yl-ownl").style.display = O.goal === "own" ? "" : "none"; $("yl-ceil").value = O.ceil; $("yl-limit").checked = O.limit; $("yl-album").checked = O.album; $("yl-kind").value = O.kind; }
	[["goal"], ["own", 1], ["ceil", 1], ["limit"], ["album"], ["kind"]].forEach(function (q) { $("yl-" + q[0]).addEventListener("change", function () { var v = this.type === "checkbox" ? this.checked : this.value; if (q[1]) { v = Math.max(+this.min, Math.min(+this.max, parseFloat(v))); if (!isFinite(v)) { set(); return; } } O[q[0]] = v; list.forEach(function (x) { x.copy = null; }); keep(); set(); paint(); }); }); set();
	document.addEventListener("dragover", function (e) { if ([].indexOf.call(e.dataTransfer && e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); document.body.classList.add("is-drag"); } }, true); document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("is-drag"); }, true);
	document.addEventListener("drop", function (e) {
		var t = e.dataTransfer; document.body.classList.remove("is-drag"); if (!t || !t.files.length) return; e.preventDefault(); e.stopImmediatePropagation(); var files = [], dirs = [];
		[].forEach.call(t.items, function (i) { if (i.kind !== "file") return; var en = i.webkitGetAsEntry && i.webkitGetAsEntry(), f = i.getAsFile(); if (f) (en && en.isDirectory ? dirs : files).push({ path: MESDesk.pathOf(f), name: f.name, file: f }); });
		Promise.all(files.map(function (f) { return !f.path || !EXT.test(f.name) ? null : MESDesk.call("grant", f.path).then(function (ok) { if (!ok) f.path = ""; }); })).then(function () { if (files.length) add(files); return dirs.reduce(function (p, d) { return p.then(function () { return MESDesk.call("grantDir", d.path).then(function (r) { return r && folder(r); }); }); }, Promise.resolve()); }).catch(say);
	}, true);
	document.addEventListener("paste", function (e) { if (MESDesk.typing()) return; var s = e.clipboardData && e.clipboardData.getData("text"); if (s && /^https?:\/\/\S+$/i.test(s.trim())) X.link(s.trim()); });

	MESDesk.app({
		doc: function () { return cur; }, docs: function () { return list; }, empty: function () { return !list.length; }, toast: X.toast, nameOf: function (it) { return it ? it.name : ""; }, show: function (it) { choose(it); }, dirty: function () { return false; },
		isOpen: function (p) { return list.find(function (x) { return MESDesk.samePath(x.path, p); }) || null; }, openPath: function (p, name) { add([{ path: p, name: name }]); },
		save: function () { return saveOne(cur); }, saveAll: function () { return true; }, discard: function () { },
		can: function () { var d = !!(cur && cur.status === "done"), z = d && !!cur.Z, f = d && !!cur.path && isFinite(cur.sum.integrated); return { save: f && !job, "save-as": copies().length > 0 && !job, find: false, table: measured().length > 0, "copy-table": measured().length > 0, "copy-sum": d, remove: !!cur, clear: list.length > 0 && !job, play: d, stop: !!job || list.some(function (x) { return x.cjob; }), show: !!(cur && cur.copy && cur.copy.path), "zoom-in": z, "zoom-out": z, "zoom-reset": z }; },
		beforeClose: function () {
			if (!job && !list.some(function (x) { return x.copying != null; })) { X.stop(true); return true; }
			return MESDesk.call("ask", { type: "warning", message: "MES Loudness is still making copies", detail: "Stop now? Copies that are not finished are not kept. Your originals are safe.", buttons: ["Stop and Close", "Go On"], def: 1, cancel: 1 }).then(function (n) { if (n) return false; stopCopies(); return new Promise(function (r) { var k = 0; (function w() { if (!list.some(function (x) { return x.copying != null; }) || ++k > 100) r(true); else setTimeout(w, 100); })(); }); });
		},
		openButtons: [], menuKeys: "opwser", cmd: CMD
	});
	window.MESLoudApp = { X: X, O: O, list: function () { return list; }, cur: function () { return cur; }, add: add, choose: choose, set: function (o) { Object.assign(O, o); keep(); set(); paint(); }, change: function (it) { return change(it, O.album ? common() : 0); }, table: table, busy: busyN, folder: folder, room: function (n) { ROOM = n; room(); } };
	show(null); paint();
})();
