/* MES Kids page script (tool_apps_src/kids/app.js). One script for the hub (/kids) and the five activity pages; data-mode on #kd picks the page.
   Data + pure logic: lib.js (window.MESKids). Settings: localStorage "mes-kids:v1" (shared by all the pages), stars: "mes-kids:stars". */
(function () {
	"use strict";
	var K = window.MESKids, root = document.getElementById("kd");
	if (!K || !root) return;
	var mode = root.getAttribute("data-mode");
	function $(id) { return document.getElementById(id); }
	var toastT;
	function toast(msg) { var t = $("kd-toast"); if (!t) return; t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2600); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	if (mode === "hub") return;
	var MODE = K.MODES[mode] || K.MODES.cards;

	// ---------- settings ----------
	var KEY = "mes-kids:v1", S;
	try { S = K.clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { S = K.clean({}); }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var stars = 0; try { stars = Math.max(0, parseInt(localStorage.getItem("mes-kids:stars") || "0", 10) || 0); } catch (e) {}
	function saveStars() { try { localStorage.setItem("mes-kids:stars", String(stars)); } catch (e) {} }
	function curSet() { return K.setOf(S, mode); }   // the chosen group on the pages that have the row of group buttons (animals, ABC)
	function cats() { var st = curSet(); if (st) return st[3]; var c = S.cats[mode]; return c && c.length ? c : MODE.def.slice(); }
	root.setAttribute("data-theme", S.theme);

	// ---------- pictures ----------
	var SHAPE_COL = { circle: "#e53935", square: "#1e88e5", triangle: "#fdd835", rectangle: "#43a047", oval: "#8e24aa", star: "#fbc02d", heart: "#e91e63", diamond: "#00acc1", pentagon: "#fb8c00", hexagon: "#5e35b1", crescent: "#ffca28", arrow: "#26a69a" };
	function poly(n, r, rot) { var p = []; for (var i = 0; i < n; i++) { var a = rot + i * 2 * Math.PI / n; p.push((50 + r * Math.cos(a)).toFixed(1) + "," + (50 + r * Math.sin(a)).toFixed(1)); } return p.join(" "); }
	function starPts() { var p = []; for (var i = 0; i < 10; i++) { var r = i % 2 ? 19 : 46, a = -Math.PI / 2 + i * Math.PI / 5; p.push((50 + r * Math.cos(a)).toFixed(1) + "," + (52 + r * Math.sin(a)).toFixed(1)); } return p.join(" "); }
	function shapeSvg(name) {
		var c = SHAPE_COL[name] || "#e53935", st = ' fill="' + c + '" stroke="rgba(0,0,0,.22)" stroke-width="2.5" stroke-linejoin="round"', b;
		switch (name) {
			case "circle": b = '<circle cx="50" cy="50" r="44"' + st + '/>'; break;
			case "square": b = '<rect x="9" y="9" width="82" height="82" rx="3"' + st + '/>'; break;
			case "triangle": b = '<polygon points="50,8 94,88 6,88"' + st + '/>'; break;
			case "rectangle": b = '<rect x="2" y="24" width="96" height="52" rx="3"' + st + '/>'; break;
			case "oval": b = '<ellipse cx="50" cy="50" rx="47" ry="31"' + st + '/>'; break;
			case "star": b = '<polygon points="' + starPts() + '"' + st + '/>'; break;
			case "heart": b = '<path d="M50 88 C20 66 4 50 4 31 C4 16 16 6 29 6 C39 6 46 12 50 20 C54 12 61 6 71 6 C84 6 96 16 96 31 C96 50 80 66 50 88 Z"' + st + '/>'; break;
			case "diamond": b = '<polygon points="50,4 88,50 50,96 12,50"' + st + '/>'; break;
			case "pentagon": b = '<polygon points="' + poly(5, 46, -Math.PI / 2) + '"' + st + '/>'; break;
			case "hexagon": b = '<polygon points="' + poly(6, 46, 0) + '"' + st + '/>'; break;
			case "crescent": b = '<path d="M47.5 6 A44 44 0 1 0 83.8 72.6 A38 38 0 0 1 47.5 6 Z"' + st + '/>'; break;   // outer circle (46,50) r44 minus circle (68,38) r38
			case "arrow": b = '<polygon points="4,38 56,38 56,16 96,50 56,84 56,62 4,62"' + st + '/>'; break;
			case "xylophone":
				b = '<rect x="6" y="66" width="88" height="8" rx="3" fill="#8d6e63"/><rect x="6" y="28" width="88" height="8" rx="3" fill="#8d6e63"/>';
				["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#8e24aa"].forEach(function (col, i) { var h = 70 - i * 7; b += '<rect x="' + (10 + i * 14) + '" y="' + (50 - h / 2) + '" width="11" height="' + h + '" rx="3" fill="' + col + '" stroke="rgba(0,0,0,.2)"/>'; });
				b += '<line x1="70" y1="92" x2="92" y2="70" stroke="#6d4c41" stroke-width="4" stroke-linecap="round"/><circle cx="92" cy="68" r="6" fill="#e53935"/>';
				break;
			default: b = "";
		}
		return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + b + "</svg>";
	}
	function blobSvg(hex) {
		var ring = hex.toLowerCase() === "#ffffff" ? ' stroke="#9aa0b4" stroke-width="2"' : hex === "#111111" ? ' stroke="#777" stroke-width="2"' : ' stroke="rgba(0,0,0,.15)" stroke-width="2"';
		var d = "M50 6 C64 4 72 14 82 18 C94 24 96 38 92 50 C98 62 92 76 80 82 C70 92 58 96 46 92 C32 96 18 90 12 78 C4 66 6 52 10 42 C6 28 16 14 28 12 C36 6 42 8 50 6 Z";
		return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="' + d + '" fill="' + hex + '"' + ring + '/><ellipse cx="34" cy="30" rx="10" ry="6" fill="rgba(255,255,255,.35)"/></svg>';
	}
	function cpic(e) { var p = S.pics === "photo" && K.COUNT_PH[e]; return p ? '<img class="kd-cimg" src="' + p + '" alt="" draggable="false">' : esc(e); }
	function countHtml(it) {
		var s = "", c = cpic(it.cp); for (var i = 0; i < it.n; i++) s += "<span>" + c + "</span>";
		return '<span class="kd-count' + (it.n <= 5 ? " kd-count--big" : "") + '" style="grid-template-columns:repeat(' + Math.min(5, it.n) + ',1fr)">' + s + "</span>";
	}
	function picHtml(it) {
		var p = it.pic;
		if (it.ph && (S.pics === "photo" || it.photoOnly)) return '<img class="kd-photo" src="' + esc(it.ph) + '" alt="" decoding="async" draggable="false">';
		if (p.indexOf("svg:") === 0) return shapeSvg(p.slice(4));
		if (p.indexOf("col:") === 0) return blobSvg(p.slice(4));
		if (p.indexOf("num:") === 0) return countHtml(it);
		return esc(p);
	}
	// math page: a group of pictures to count (gone = the last ones crossed out), a number, an operator, a "?" box or a shape
	function groupHtml(e, n, gone) {
		var s = ""; for (var i = 0; i < n; i++) s += gone && i >= n - gone ? '<span class="kd-gone"><i>' + cpic(e) + "</i></span>" : "<span>" + cpic(e) + "</span>";
		var cols = n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : n <= 10 ? 5 : 5;
		return '<span class="kd-grp" style="grid-template-columns:repeat(' + cols + ',1fr)">' + s + "</span>";
	}
	function partHtml(p) {
		if (p.t === "group") return groupHtml(p.e, p.n, p.gone);
		if (p.t === "op") return '<span class="kd-mop">' + esc(p.s) + "</span>";
		if (p.t === "num") return '<span class="kd-mnum">' + p.v + "</span>";
		if (p.t === "q") return '<span class="kd-mnum kd-mq-q">?</span>';
		if (p.t === "shape") return '<span class="kd-mshape">' + shapeSvg(p.name) + "</span>";
		return "";
	}
	function mchoiceHtml(c) {
		var w = c.show;
		if (w.t === "num") return '<span class="kd-cnum">' + w.v + "</span>";
		if (w.t === "group") return groupHtml(w.e, w.n).replace('class="kd-grp"', 'class="kd-grp" data-fs="' + (w.n <= 1 ? 1 : w.n <= 2 ? 2 : w.n <= 4 ? 3 : 4) + '"');
		if (w.t === "shape") return shapeSvg(w.name);
		if (w.t === "pic") return S.pics === "photo" && w.ph ? '<img class="kd-photo" src="' + esc(w.ph) + '" alt="" decoding="async" draggable="false">' : '<span class="kd-cemo">' + esc(w.e) + "</span>";
		if (w.t === "emoji") return '<span class="kd-cemo">' + esc(w.e) + '</span><span class="kd-cw">' + esc(w.w) + "</span>";
		if (w.t === "word") return '<span class="kd-cword">' + esc(w.w) + "</span>";
		return "";
	}
	function choiceHtml(it) {
		if (it.letter) return '<span style="font-family:var(--kd-font);font-weight:900">' + esc(K.label(it, S.lcase === "both" ? "upper" : S.lcase === "lower" ? "lower" : "upper")) + "</span>";
		if (it.cat === "numbers") return it.n <= 5 ? countHtml(it) : '<span style="font-family:var(--kd-font);font-weight:900">' + it.n + "</span>";
		return picHtml(it);
	}

	// ---------- speech + sounds ----------
	var synth = window.speechSynthesis || null, voices = [], token = 0, audio = null, unlocked = false;
	function loadVoices() { if (!synth) return; try { voices = synth.getVoices() || []; } catch (e) { voices = []; } fillVoices(); }
	var vKey = K.vKey;
	// Voices that didn't speak on this device (Android lists voices whose data isn't installed): remembered for 30 days in "mes-kids:badvoices"
	var BADKEY = "mes-kids:badvoices", bad = {}, strikes = {}, anySpoke = false;
	try { bad = K.pruneBadVoices(JSON.parse(localStorage.getItem(BADKEY) || "{}"), Date.now()); } catch (e) { bad = {}; }
	function saveBad() { try { localStorage.setItem(BADKEY, JSON.stringify(bad)); } catch (e) {} }
	function autoVoice() { return K.pickVoice(voices, navigator.language || "en-US", bad); }
	function voice() {
		var v = null, i;
		if (S.voice && !bad[S.voice]) for (i = 0; i < voices.length; i++) if (vKey(voices[i]) === S.voice) { v = voices[i]; break; }
		return v || autoVoice();
	}
	function markBad(v, why) {
		if (!v) return;
		var k = vKey(v); if (bad[k]) return;
		bad[k] = { t: Date.now(), lang: v.lang || "" }; saveBad(); vsig = "";
		var next = autoVoice();
		hint("The voice " + v.name + " didn't speak on this device" + (next ? ", so we switched to " + next.name : "") + ".");
		fillVoices();
	}
	function style() { return K.STYLES[S.style] || K.STYLES.teacher; }
	function stopAll() { token++; try { if (synth) synth.cancel(); } catch (e) {} if (audio) { try { audio.pause(); } catch (e) {} audio = null; } }
	// ---------- natural AI voices (Kokoro clips made by make-voices.mjs; see MESKids.voiceLines) ----------
	// A line whose sentences all have a clip plays the clips; anything else (math questions) is said live by Kokoro in this browser when the
	// grown-up allowed the 92 MB download (S.ailive, via /main_js/narrate.js, the mes.fm/narration engine), else by the device voice.
	var aiIdx = {}, aiIdxP = {}, live = null, liveP = null, liveNoted = false;
	function aiIndex(v) {
		if (aiIdx[v]) return Promise.resolve(aiIdx[v]);
		if (!aiIdxP[v]) aiIdxP[v] = fetch("/kids/voice/" + v + "/index.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) { var set = {}; ((j && j.keys) || []).forEach(function (k) { set[k] = 1; }); return (aiIdx[v] = set); });
		return aiIdxP[v];
	}
	function aiRate() { return Math.max(0.5, Math.min(2, S.rate / K.DEFAULTS.rate)); }
	function liveLoad() {
		if (liveP) return liveP;
		liveP = new Promise(function (res, rej) { if (window.MESNarrate) return res(); var sc = document.createElement("script"); sc.src = "/main_js/narrate.js?v=1"; sc.onload = res; sc.onerror = function () { rej(new Error("load")); }; document.head.appendChild(sc); })
			.then(function () { return window.MESNarrate.load("kokoro", { onProgress: function (f) { var n = $("kd-vnote"); if (n && !setEl.hidden) n.textContent = "Downloading the AI voice engine: " + Math.round(f * 100) + "%"; } }); })
			.then(function () { live = window.MESNarrate; if (!setEl.hidden) aiNote(); });
		liveP.catch(function () { liveP = null; });
		return liveP;
	}
	function sayLive(text, tk) {
		if (!live) { liveLoad(); if (!liveNoted) { liveNoted = true; hint("Getting the AI voice ready for new sentences (one-time download). The device voice speaks until then."); } return sayDevice(text, tk); }
		return live.speak(text, { engine: "kokoro", voice: S.ai, speed: K.AI_SPEED }).then(function (r) {
			if (tk !== token) return;
			var url = URL.createObjectURL(new Blob([live.wav(r.audio, r.sr)], { type: "audio/wav" }));
			return play(url, aiRate(), 30000).then(function () { URL.revokeObjectURL(url); });
		}, function () { return sayDevice(text, tk); });
	}
	function say(text, tk) {
		if (!text || S.mute) return Promise.resolve();
		if (!S.ai) return sayDevice(text, tk);
		return aiIndex(S.ai).then(function (idx) {
			if (tk !== token) return;
			var ks = K.vSentences(text).map(K.vkey);
			if (ks.length && ks.every(function (k) { return idx[k]; })) {
				var chain = Promise.resolve();
				ks.forEach(function (k, i) { chain = chain.then(function () { if (tk !== token) return; return (i ? new Promise(function (r) { setTimeout(r, 90); }) : Promise.resolve()).then(function () { if (tk === token) return play("/kids/voice/" + S.ai + "/" + k + ".mp3", aiRate(), 20000); }); }); });
				return chain;
			}
			return S.ailive ? sayLive(text, tk) : sayDevice(text, tk);
		});
	}
	if (S.ai) aiIndex(S.ai);
	// say(text) -> promise that resolves when speech ends (or right away without speech). A voice that doesn't speak is marked bad and the text is said again with the next one.
	function sayDevice(text, tk, retry) {
		return new Promise(function (res) {
			if (!synth || !text || S.mute) return res();
			var spoken = K.styleText(text, S.style), st = style();
			var u = new SpeechSynthesisUtterance(spoken), v = voice(), done = false, started = false, boundary = false, t0 = 0, err = "";
			if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
			u.rate = S.rate; u.pitch = S.pitch; u.volume = st.volume || 1;
			var words = spoken.split(/\s+/).filter(Boolean).length, expect = words * 420 / S.rate;
			function fin() {
				if (done) return; done = true; clearTimeout(nt);
				var why = tk === token && unlocked && !document.hidden ? K.speechFailure({ error: err, started: started, boundary: boundary, words: words, ms: t0 ? Date.now() - t0 : 0, expectMs: expect }) : "";
				// a voice error marks the voice at once; "never started" / "too quick" only once some voice has really spoken on this page
				// (else the device may simply have no sound output) and only on the second time for the same voice
				var k = v ? vKey(v) : "";
				if (why && why !== "error") { if (!anySpoke) why = ""; else { strikes[k] = (strikes[k] || 0) + 1; if (strikes[k] < 2) why = ""; } }
				if (!why && started) strikes[k] = 0;
				if (why && v && !retry) { markBad(v, why); if (voice() && voice() !== v) return sayDevice(text, tk, true).then(res); }
				res();
			}
			u.onstart = function () { started = true; anySpoke = true; t0 = Date.now(); };
			u.onboundary = function () { boundary = true; };
			u.onend = fin; u.onerror = function (e) { err = (e && e.error) || "error"; fin(); };
			// never wait forever (some voices never fire onend); a voice that never starts counts as not working
			var nt = setTimeout(fin, Math.max(3500, 1500 + spoken.length * 160 / S.rate));
			try { synth.speak(u); } catch (e) { fin(); }
		});
	}
	function play(src, rate, maxMs) {
		return new Promise(function (res) {
			if (!src || S.mute) return res();
			var a = new Audio(src); audio = a;
			if (rate && rate !== 1) { a.playbackRate = rate; a.preservesPitch = true; }
			var done = false; function fin() { if (done) return; done = true; res(); }
			a.onended = fin; a.onerror = fin;
			var p = a.play(); if (p && p.catch) p.catch(fin);
			setTimeout(fin, maxMs || 8000);
		});
	}

	// ---------- my own voice: a grown-up's recordings, kept only in this browser (IndexedDB "mes-kids-voice", store "clips") ----------
	// key = MESKids.recKey(card id, "say" | "snd") -> {t, type, ms, blob}; deletes are remembered as tombstones (localStorage "mes-kids:recdel")
	// so a cloud file / backup merges with another device's (MESKids.recMerge). Nothing is ever sent to mes.fm.
	var MINE = {}, MINE_URL = {}, MDEL = {}, mineDb = null;
	try { MDEL = JSON.parse(localStorage.getItem("mes-kids:recdel") || "{}") || {}; } catch (e) { MDEL = {}; }
	function saveDel() { try { localStorage.setItem("mes-kids:recdel", JSON.stringify(MDEL)); } catch (e) {} }
	function mdb() {
		if (mineDb) return mineDb;
		mineDb = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var rq = indexedDB.open("mes-kids-voice", 1);
			rq.onupgradeneeded = function () { rq.result.createObjectStore("clips"); };
			rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); };
		});
		mineDb.catch(function () {});
		return mineDb;
	}
	function mtx(mode_, fn) { return mdb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction("clips", mode_), st = tx.objectStore("clips"), out = fn(st); tx.oncomplete = function () { res(out && "result" in out ? out.result : undefined); }; tx.onerror = function () { rej(tx.error); }; }); }); }
	var mineReady = mdb().then(function (db) {
		return new Promise(function (res) {
			var st = db.transaction("clips").objectStore("clips"), rq = st.openCursor();
			rq.onsuccess = function () { var c = rq.result; if (!c) return res(); var v = c.value; if (v && v.blob) MINE[c.key] = v; c.continue(); };
			rq.onerror = function () { res(); };
		});
	}).catch(function () {}).then(function () { if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
	function mineUrl(key) {
		if (!S.mine || !MINE[key]) return "";
		if (!MINE_URL[key]) MINE_URL[key] = URL.createObjectURL(MINE[key].blob);
		return MINE_URL[key];
	}
	function dropUrl(key) { if (MINE_URL[key]) { URL.revokeObjectURL(MINE_URL[key]); delete MINE_URL[key]; } }
	function putClip(key, v) { MINE[key] = v; dropUrl(key); delete MDEL[key]; saveDel(); return mtx("readwrite", function (st) { st.put(v, key); }); }
	function delClip(key, t) { delete MINE[key]; dropUrl(key); MDEL[key] = t || Date.now(); saveDel(); return mtx("readwrite", function (st) { st.delete(key); }); }
	function sndShown(it) { return !S.mute && it && ((it.cat === "animals" && (it.snd || it.sw || !!mineUrl(K.recKey(it.id, "snd")))) || (it.letter && it.snd && S.snd)); }
	// The full "say this card" sequence; a newer call cancels an older one
	function sayCard(it, opts) {
		opts = opts || {};
		stopAll(); var tk = token;
		if (K.isStory && K.isStory(it)) { var myPage = mineUrl(K.recKey(it.id, "say")); return myPage ? play(myPage, 1, 70000) : say(K.storyText(it, true), tk); }
		if (it.letter && it.snd) {   // Animal ABC: "B is for bear", then the bear
			var ms = mineUrl(K.recKey(it.id, "say"));
			return (opts.soundOnly ? Promise.resolve() : ms ? play(ms, 1, 70000) : say(K.speakText(it), tk)).then(function () { if (tk === token && S.snd) return play(mineUrl(K.recKey(it.an, "snd")) || K.soundFor(it), 1, 15000); });
		}
		var isAnimal = it.cat === "animals", mySay = mineUrl(K.recKey(it.id, "say")), mySnd = isAnimal ? mineUrl(K.recKey(it.id, "snd")) : "";
		var rec = isAnimal && (S.snd || opts.soundOnly) ? mySnd || (S.snd ? K.soundFor(it) : "") : "";
		var text = K.speakText(it, { count: S.count, soundWord: false });
		var p = opts.soundOnly ? Promise.resolve() : mySay ? play(mySay, 1, 70000) : say(text, tk);
		if (isAnimal) {
			p = p.then(function () {
				if (tk !== token) return;
				if (rec) return play(rec, 1, 15000);
				if (it.sw && (S.sw || opts.soundOnly)) return say(it.sw + "!", tk);
			}).then(function () {
				if (tk !== token || opts.soundOnly || opts.board || !rec || !S.sw || !it.sw || mySay || mySnd) return;
				return say("The " + it.word.toLowerCase() + " says " + it.sw.toLowerCase() + "!", tk);
			});
		}
		return p;
	}

	// ---------- deck ----------
	var pool = [], order = [], idx = 0, play_ = "learn", lastDir = 0;
	function rebuild(keepId) {
		boardIds = null; var st = curSet(); pool = K.deck(mode, cats(), { maxNum: S.maxNum, group: st && st[4] });
		order = K.orderFor(S, mode) === "order" ? pool.slice() : K.shuffle(pool);
		idx = keepId && order.indexOf(keepId) >= 0 ? order.indexOf(keepId) : 0;
	}
	function cur() { return K.BY_ID[order[idx]]; }

	var cardEl = $("kd-card"), picEl = $("kd-pic"), wordEl = $("kd-word"), subEl = $("kd-sub"), stage = $("kd-stage"), posEl = $("kd-pos");
	var bgN = 0;
	function paintBg() { bgN = (bgN + 1) % 8; stage.style.setProperty("--kd-cbg", "var(--kd-c" + bgN + ")"); }
	function render(speak) {
		var it = cur(); if (!it) return;
		paintBg();
		stage.classList.toggle("kd-qmode", play_ === "quiz" || play_ === "math" || play_ === "guess" || play_ === "board");
		stage.classList.toggle("kd-bmode", play_ === "board"); $("kd-board").hidden = play_ !== "board";
		if (play_ === "board") return renderBoard();
		if (play_ === "math") return renderMath(speak);
		if (play_ === "quiz" || play_ === "guess") return renderQuiz(speak);
		$("kd-qz").hidden = true; cardEl.hidden = false;
		picEl.innerHTML = picHtml(it);
		picEl.setAttribute("aria-label", "Say it again: " + it.word);
		var story = K.isStory && K.isStory(it);
		cardEl.classList.toggle("kd-story", !!story);
		if (story) {   // Bible story page: picture, the story's title, the page text, and the verse on the last page
			wordEl.textContent = it.word; wordEl.classList.remove("kd-hide");
			subEl.innerHTML = '<p class="kd-stext">' + esc(it.text) + "</p>" + (it.verse ? '<p class="kd-verse"><span>' + esc(it.verse) + "</span> <cite>" + esc(it.ref) + "</cite></p>" : "");
			posEl.textContent = "Page " + it.page + " of " + it.pages;
		} else {
			wordEl.textContent = K.label(it, S.lcase);
			wordEl.classList.toggle("kd-hide", !S.showWord);
			subEl.textContent = S.showWord ? K.subLabel(it) : "";
			posEl.textContent = (idx + 1) + " / " + order.length;
		}
		$("kd-snd").hidden = !sndShown(it);
		cardEl.classList.remove("kd-in", "kd-l", "kd-r"); void cardEl.offsetWidth;
		cardEl.classList.add(lastDir < 0 ? "kd-l" : lastDir > 0 ? "kd-r" : "kd-in");
		if (speak && S.auto && unlocked) sayCard(it);
		armAdv();
	}
	function go(d) { if (play_ === "board") return; if (play_ === "math") { lastDir = d; render(true); return; } if (!order.length) return; lastDir = d; idx = K.step(idx, d, order.length); if (d > 0 && idx === 0 && K.orderFor(S, mode) === "shuffle") { order = K.reshuffle(pool, order[order.length - 1]); } render(true); }
	function shuffleNow() { if (play_ === "board") { boardIds = K.reshuffle(boardIds || pool, ""); render(false); toast("Shuffled!"); return; } order = K.reshuffle(pool, order[idx]); idx = 0; lastDir = 0; render(true); toast("Shuffled!"); }

	// silent mode: no voice, no recordings (settings checkbox + the 🔊/🔇 button by Say it again)
	function muteUi() {
		root.classList.toggle("kd-muted", !!S.mute);
		var b = $("kd-mute"); if (b) { b.setAttribute("aria-pressed", S.mute ? "true" : "false"); b.innerHTML = S.mute ? '<span aria-hidden="true">🔇</span><span class="kd-tl">Sound off</span>' : '<span aria-hidden="true">🔊</span><span class="kd-tl">Sound on</span>'; }
		$("kd-say").hidden = !!S.mute;
		if (S.mute) stopAll();
		if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur());
	}
	// slideshow
	var advT;
	function armAdv() { clearTimeout(advT); if (S.adv && play_ === "learn" && $("kd-set").hidden) advT = setTimeout(function () { go(1); }, S.adv * 1000); }

	// ---------- sound board: every card of the set at once, tap one to hear it ----------
	var boardSig = "", boardIds = null;   // boardIds = the order after 🔀 Shuffle; until then dog, cat, cow ... first
	function renderBoard() {
		cardEl.hidden = true; $("kd-qz").hidden = true; posEl.textContent = "";
		var ids = boardIds || pool, sig = [ids.join(), S.pics, S.lcase].join("|"), box = $("kd-board");
		if (sig === boardSig) return; boardSig = sig;
		box.innerHTML = ids.map(function (id) {
			var it = K.BY_ID[id], h = picHtml(it).replace('decoding="async"', 'decoding="async" loading="lazy"');
			return '<button type="button" class="kd-tl2" data-id="' + esc(id) + '" aria-label="' + esc(it.letter ? it.letter.toUpperCase() + ": " + it.ex : it.word) + '"><span class="kd-tl2-p">' + (h.charAt(0) === "<" ? h : '<span class="kd-tl2-e">' + h + "</span>") + "</span>" +
				(it.letter ? '<b class="kd-tl2-l">' + esc(K.label(it, S.lcase)) + "</b>" : "") + '<span class="kd-tl2-w">' + esc(it.letter ? it.ex : K.label(it, S.lcase)) + "</span></button>";
		}).join("");
	}
	function tapTile(id) {
		var it = K.BY_ID[id], b = $("kd-board").querySelector('[data-id="' + id + '"]'); if (!it || !b) return;
		unlock(); idx = Math.max(0, order.indexOf(id)); 
		[].forEach.call($("kd-board").querySelectorAll(".is-on"), function (x) { x.classList.remove("is-on"); }); void b.offsetWidth; b.classList.add("is-on");
		var p = sayCard(it, { board: true, soundOnly: it.cat === "animals" && !S.bname }), tk = token;
		p.then(function () { if (tk === token) b.classList.remove("is-on"); });
	}
	$("kd-board").addEventListener("click", function (e) { var b = e.target.closest(".kd-tl2"); if (b && !swiped) tapTile(b.getAttribute("data-id")); });
	// ---------- quiz ("What's this?") and "Guess the sound" (plays only the recording) ----------
	var quiz = null;
	function renderQuiz(speak) {
		var it = cur();
		cardEl.hidden = true; $("kd-qz").hidden = false; $("kd-snd").hidden = true; $("kd-mq").hidden = true;
		var ids = K.quizChoices(it.id, pool, S.quizN);
		quiz = { ans: it.id, solved: false };
		var box = $("kd-choices"); box.innerHTML = ""; box.style.setProperty("--kd-n", ids.length); box.setAttribute("data-n", ids.length);
		ids.forEach(function (id) {
			var c = K.BY_ID[id], b = document.createElement("button");
			b.type = "button"; b.className = "kd-choice"; b.setAttribute("data-id", id); b.setAttribute("aria-label", c.cat === "letters" ? "Letter " + c.letter.toUpperCase() : c.word);
			b.innerHTML = choiceHtml(c);
			b.addEventListener("click", function () { pick(b, c); });
			box.appendChild(b);
		});
		$("kd-qq").textContent = play_ === "guess" ? "👂 " + K.GUESS : "🔊 " + K.findPrompt(it);
		if (play_ === "guess" && S.mute) posEl.textContent = "The sound is off: turn it on to play this game."; else
		posEl.textContent = "";
		if (speak && unlocked) askAgain();
	}
	// ---------- math ----------
	var mq = null, lastKey = "";
	function renderMath(speak) {
		cardEl.hidden = true; $("kd-qz").hidden = false; $("kd-snd").hidden = true;
		mq = (MODE.story ? K.bibleQ : K.mathQ)(S.age, null, lastKey, S.quizN); lastKey = mq.key; mq.solved = false;
		var pic = $("kd-mq"); pic.innerHTML = mq.parts.map(partHtml).join(""); pic.hidden = !mq.parts.length;
		pic.setAttribute("data-kind", mq.kind);
		var box = $("kd-choices"); box.innerHTML = ""; box.style.setProperty("--kd-n", mq.choices.length); box.setAttribute("data-n", mq.choices.length);
		box.setAttribute("data-kind", mq.kind);
		mq.choices.forEach(function (c, i) {
			var b = document.createElement("button");
			b.type = "button"; b.className = "kd-choice kd-mchoice"; b.setAttribute("aria-label", c.say);
			b.innerHTML = mchoiceHtml(c);
			b.addEventListener("click", function () { mpick(b, i); });
			box.appendChild(b);
		});
		$("kd-qq").textContent = "🔊 " + mq.text;
		$("kd-qq").setAttribute("aria-label", mq.say + " Tap to hear it again.");
		posEl.textContent = "";
		if (speak && unlocked) askAgain();
	}
	function mpick(btn, i) {
		if (!mq || mq.solved) return;
		unlocked = true;
		var c = mq.choices[i];
		if (i === mq.ans) {
			mq.solved = true; btn.classList.add("kd-yes");
			stars++; saveStars(); $("kd-stars").textContent = stars; burst();
			stopAll(); var tk = token;
			say(K.cheer() + " " + mq.right, tk).then(function () { return new Promise(function (r) { setTimeout(r, 600); }); }).then(function () { if (tk === token && play_ === "math") go(1); });
		} else {
			btn.classList.remove("kd-no"); void btn.offsetWidth; btn.classList.add("kd-no");
			stopAll(); say(c.no, token);
		}
	}
	function setAge(a, user) {
		S.age = a; save();
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.setAttribute("aria-selected", String(+b.getAttribute("data-age") === a)); });
		if (user) { unlock(); lastKey = ""; render(true); }
	}
	function askAgain() { if (play_ === "math") { if (mq) { stopAll(); say(mq.say, token); } return; } var it = cur(); stopAll(); var tk = token;
		if (play_ === "guess") { say(K.GUESS, tk).then(function () { if (tk === token) return play(mineUrl(K.recKey(it.id, "snd")) || K.soundFor(it), 1, 15000); }); return; }
		say(K.findPrompt(it), tk).then(function () { if (tk !== token || it.cat !== "animals" || !S.snd) return; var m = mineUrl(K.recKey(it.id, "snd")); if (m || it.snd) play(m || K.soundFor(it)); }); }
	function pick(btn, it) {
		if (!quiz || quiz.solved) return;
		unlocked = true;
		if (it.id === quiz.ans) {
			quiz.solved = true; btn.classList.add("kd-yes");
			stars++; saveStars(); $("kd-stars").textContent = stars; burst();
			stopAll(); var tk = token;
			say(K.praise(it), tk).then(function () { return new Promise(function (r) { setTimeout(r, 500); }); }).then(function () { if (tk === token && (play_ === "quiz" || play_ === "guess")) go(1); });
		} else {
			btn.classList.remove("kd-no"); void btn.offsetWidth; btn.classList.add("kd-no");
			stopAll(); say(K.gentle(it), token);
		}
	}
	function burst() {
		var b = $("kd-burst"), s = ["⭐", "🌟", "✨", "🎉", "💛", "🎈"];
		b.innerHTML = "";
		for (var i = 0; i < 14; i++) {
			var e = document.createElement("span"), a = Math.random() * Math.PI * 2, r = 120 + Math.random() * 180;
			e.textContent = s[i % s.length]; e.style.setProperty("--x", Math.round(Math.cos(a) * r) + "px"); e.style.setProperty("--y", Math.round(Math.sin(a) * r) + "px"); e.style.setProperty("--r", Math.round(Math.random() * 360 - 180) + "deg");
			b.appendChild(e);
		}
		setTimeout(function () { b.innerHTML = ""; }, 1300);
	}
	// Bible page: "Read a story" = the story cards; "Quiz" = the age-based Bible questions (the math page's question engine)
	function bibleTab(p, user) {
		var q = p === "quiz";
		play_ = q ? "math" : "learn"; stopAll(); clearTimeout(advT);
		$("kd-m-learn").setAttribute("aria-selected", String(!q)); $("kd-m-quiz").setAttribute("aria-selected", String(q));
		$("kd-ages").hidden = !q; $("kd-score").hidden = !q; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = q ? '<span aria-hidden="true">🔊</span> Ask again' : '<span aria-hidden="true">🔊</span> Read it again';
		$("kd-shuf").hidden = true; $("kd-back").hidden = q; $("kd-prev").hidden = q; $("kd-list").hidden = q;
		$("kd-fwd").innerHTML = q ? 'New one <span aria-hidden="true">▶</span>' : 'Next <span aria-hidden="true">▶</span>';
		if (q) lastKey = "";
		if (user) unlock(); render(true);
	}
	function setPlay(p, user) {
		if (MODE.story) return bibleTab(p, user);
		if (p === "guess" && !canGuess()) p = "learn";
		var q = p === "quiz" || p === "guess", bd = p === "board";
		play_ = p; stopAll(); clearTimeout(advT);
		["board", "learn", "quiz", "guess"].forEach(function (x) { $("kd-m-" + x).setAttribute("aria-selected", String(x === p)); });
		if (user && K.SETS[mode]) { S.view[mode] = p; save(); }
		$("kd-back").hidden = bd; $("kd-fwd").hidden = bd; $("kd-list").hidden = bd; $("kd-say").classList.toggle("kd-off", bd);
		$("kd-score").hidden = !q; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = q ? '<span aria-hidden="true">🔊</span> Ask again' : '<span aria-hidden="true">🔊</span> Say it again';
		$("kd-shuf").hidden = q || (bd && curSet()[3][0] !== "animals");
		if (bd) $("kd-snd").hidden = true;
		if (user) unlock(); render(true);
		if (bd) startBtn.hidden = true; else startBtn.hidden = false;
	}
	function canGuess() { return !!K.SETS[mode] && cats()[0] === "animals"; }
	// the row of groups (All, Farm, Wild ... / Things, Animals)
	function setsUi() {
		var L = K.SETS[mode], box = $("kd-sets"); if (!L) return;
		box.hidden = false; $("kd-m-board").hidden = false; $("kd-m-guess").hidden = !canGuess();
		var c = curSet();
		box.innerHTML = L.map(function (s) { return '<button type="button" data-set="' + s[0] + '" aria-pressed="' + (s === c) + '"><span aria-hidden="true">' + s[2] + "</span> " + esc(s[1]) + "</button>"; }).join("");
		var on = box.querySelector('[aria-pressed="true"]'); if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.offsetLeft - 40;
		$("kd-m-board").innerHTML = '<span aria-hidden="true">' + (c[3][0] === "animals" ? "🎹</span> Sound board" : "🔤</span> Alphabet board");
	}
	$("kd-sets").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		S.set[mode] = b.getAttribute("data-set"); save(); rebuild(); setsUi(); setPlay(play_, true);
		var n = $("kd-sets").querySelector('[aria-pressed="true"]'); if (n) n.focus({ preventScroll: true });
	});

	// ---------- start: browsers only speak after the first tap ----------
	var startBtn = document.createElement("button");
	startBtn.type = "button"; startBtn.className = "kd-big kd-big--go kd-start"; startBtn.innerHTML = '<span aria-hidden="true">▶</span> Tap to start';
	startBtn.style.cssText = "position:absolute;left:50%;bottom:2.2em;transform:translateX(-50%);z-index:4;font-size:1.4em;box-shadow:var(--kd-shadow)";
	stage.appendChild(startBtn);
	function unlock() { if (unlocked) return; unlocked = true; startBtn.remove(); }
	startBtn.addEventListener("click", function (e) { e.stopPropagation(); unlock(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); stage.focus({ preventScroll: true }); });

	// ---------- buttons, swipe, keys ----------
	var swiped = false;
	picEl.addEventListener("click", function () { if (swiped) return; unlock(); picEl.classList.remove("kd-wig"); void picEl.offsetWidth; picEl.classList.add("kd-wig"); sayCard(cur()); armAdv(); });
	wordEl.addEventListener("click", function () { unlock(); sayCard(cur()); });
	$("kd-prev").addEventListener("click", function () { unlock(); go(-1); });
	$("kd-next").addEventListener("click", function () { unlock(); go(1); });
	$("kd-back").addEventListener("click", function () { unlock(); go(-1); });
	$("kd-fwd").addEventListener("click", function () { unlock(); go(1); });
	$("kd-shuf").addEventListener("click", function () { unlock(); shuffleNow(); });
	// Real photos or cartoon (emoji) pictures for the animals: toolbar button + Grown-ups setting
	function picsUi() { var b = $("kd-pics"); if (!b) return; var ph = S.pics === "photo"; b.setAttribute("aria-pressed", ph ? "true" : "false"); b.querySelector(".kd-tl").textContent = ph ? "Real photos" : "Cartoon"; b.firstElementChild.textContent = ph ? "📷" : "🐶"; b.hidden = !(MODE.cats.indexOf("numbers") >= 0 || K.ITEMS.some(function (it) { return it.ph && MODE.cats.indexOf(it.cat) >= 0; })); }
	if ($("kd-pics")) $("kd-pics").addEventListener("click", function () { S.pics = S.pics === "photo" ? "cartoon" : "photo"; save(); picsUi(); render(false); var o = $("kd-o-pics"); if (o) [].forEach.call(o.children, function (c) { c.setAttribute("aria-checked", c.getAttribute("data-v") === S.pics ? "true" : "false"); }); toast(S.pics === "photo" ? "Real photos" : "Cartoon pictures"); });
	$("kd-mute").addEventListener("click", function () { S.mute = !S.mute; save(); var c = $("kd-o-mute"); if (c) c.checked = S.mute; muteUi(); toast(S.mute ? "Sound off" : "Sound on"); });
	$("kd-say").addEventListener("click", function () { unlock(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); armAdv(); });
	$("kd-qq").addEventListener("click", function () { unlock(); askAgain(); });
	$("kd-snd").addEventListener("click", function () { unlock(); sayCard(cur(), { soundOnly: true }); armAdv(); });
	$("kd-m-learn").addEventListener("click", function () { setPlay("learn", true); });
	["board", "guess"].forEach(function (x) { $("kd-m-" + x).addEventListener("click", function () { setPlay(x, true); }); });
	$("kd-m-quiz").addEventListener("click", function () { setPlay("quiz", true); });
	var sx = 0, sy = 0, sid = null;
	stage.addEventListener("pointerdown", function (e) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; swiped = false; });
	stage.addEventListener("pointerup", function (e) {
		if (e.pointerId !== sid) return; sid = null;
		var dx = e.clientX - sx, dy = e.clientY - sy;
		if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped = true; unlock(); go(dx < 0 ? 1 : -1); setTimeout(function () { swiped = false; }, 50); }
	});
	stage.addEventListener("pointercancel", function () { sid = null; });
	stage.addEventListener("contextmenu", function (e) { if (kiosk) e.preventDefault(); });


	// ---------- "All cards": a searchable picture list of the deck; tap one to jump to it ----------
	var lstEl = $("kd-lst"), lstQ = $("kd-lst-q"), lstGrid = $("kd-lst-grid"), lstFocus = null;
	function catName(c) { for (var i = 0; i < K.CATS.length; i++) if (K.CATS[i].id === c) return K.CATS[i].icon + " " + K.CATS[i].name; return c; }
	function fold(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	function lstText(it) { return fold([it.word, it.letter, it.ex, it.nw, it.n, it.sw, it.text, it.verse, it.ref, catName(it.cat)].join(" ")); }
	function lstItems() {
		var ids = pool.slice(), byCat = {};
		ids.forEach(function (id) { var it = K.BY_ID[id]; (byCat[it.cat] = byCat[it.cat] || []).push(it); });
		return Object.keys(byCat).map(function (c) {
			var a = byCat[c]; if (c !== "letters" && c !== "anabc" && c !== "numbers" && !MODE.story) a.sort(function (x, y) { return x.word.localeCompare(y.word); });
			return { cat: c, items: a };
		});
	}
	function lstPic(it) { if (it.cat === "numbers") return '<span class="kd-lst-e">' + cpic(it.cp) + "</span>"; var h = picHtml(it); return h.charAt(0) === "<" ? h.replace('decoding="async"', 'decoding="async" loading="lazy"') : '<span class="kd-lst-e">' + h + "</span>"; }
	function renderList() {
		var q = fold(lstQ.value).trim().split(/\s+/).filter(Boolean), groups = lstItems(), html = "", n = 0, tot = 0, curId = order[idx];
		groups.forEach(function (g) {
			var hits = g.items.filter(function (it) { tot++; var t = lstText(it); return q.every(function (w) { return t.indexOf(w) >= 0; }); });
			if (!hits.length) return;
			if (groups.length > 1) html += '<h3 class="kd-lst-h">' + esc(catName(g.cat)) + "</h3>";
			html += '<div class="kd-lst-row">';
			hits.forEach(function (it) {
				n++;
				var sub = K.subLabel(it);
				html += '<button type="button" class="kd-lst-it' + (it.id === curId ? " is-cur" : "") + '" data-id="' + esc(it.id) + '"><span class="kd-lst-pic">' + lstPic(it) + '</span><span class="kd-lst-w">' + esc(K.label(it, S.lcase)) + "</span>" + (sub ? '<span class="kd-lst-s">' + esc(sub) + "</span>" : "") + "</button>";
			});
			html += "</div>";
		});
		lstGrid.innerHTML = html || '<p class="kd-small">No card matches "' + esc(lstQ.value) + '".</p>';
		$("kd-lst-n").textContent = q.length ? n + " of " + tot : tot + " cards";
	}
	function openList() {
		clearTimeout(advT); stopAll(); lstFocus = document.activeElement;
		lstQ.value = ""; renderList(); lstEl.hidden = false;
		var c = lstGrid.querySelector(".is-cur"); if (c) c.scrollIntoView({ block: "center" });
		if (!matchMedia("(pointer: coarse)").matches) lstQ.focus({ preventScroll: true });
	}
	function closeList(back) { if (lstEl.hidden) return; lstEl.hidden = true; if (back && lstFocus && lstFocus.focus) lstFocus.focus({ preventScroll: true }); armAdv(); }
	$("kd-list").addEventListener("click", function () { unlock(); openList(); });
	$("kd-lst-x").addEventListener("click", function () { closeList(true); });
	lstEl.addEventListener("click", function (e) { if (e.target === lstEl) closeList(true); });
	lstQ.addEventListener("input", renderList);
	lstQ.addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = lstGrid.querySelector(".kd-lst-it"); if (b) { e.preventDefault(); b.click(); } } });
	lstGrid.addEventListener("click", function (e) {
		var b = e.target.closest(".kd-lst-it"); if (!b) return;
		var id = b.getAttribute("data-id"), i = order.indexOf(id); if (i < 0) return;
		closeList(false);
		if (play_ === "quiz" || play_ === "guess") setPlay("learn");
		idx = i; lastDir = 0; render(true); stage.focus({ preventScroll: true });
	});

	// ---------- print flash cards ----------
	var prt = $("kd-prt"), P = { what: "all", n: 6, two: "1", pics: "" }, prtBox = null;
	$("kd-print").hidden = !!MODE.math || !!MODE.story || !!window.Capacitor || !window.print;
	function cell(c, tag) {
		if (!c) return '<div class="kp-c kp-c--no"></div>';
		var it = K.BY_ID[c.id], keep = S.pics, h; S.pics = P.pics; h = picHtml(it); S.pics = keep;
		var word = it.letter ? '<b class="kp-L">' + esc(it.letter.toUpperCase() + it.letter) + '</b><span class="kp-w">' + esc(it.ex) + "</span>" : it.cat === "numbers" ? '<b class="kp-L">' + it.n + '</b><span class="kp-w">' + esc(K.subLabel(it) || it.nw || "") + "</span>" : '<span class="kp-w kp-w--big">' + esc(K.label(it, S.lcase)) + "</span>";
		var pic = '<span class="kp-p' + (h.charAt(0) === "<" ? "" : " kp-p--e") + '">' + h + "</span>";
		return '<div class="kp-c">' + (P.two === "2" ? (c.back ? '<span class="kp-back">' + word + "</span>" : pic) : pic + word) + "</div>";
	}
	function prtSheets() { return K.sheets(P.what === "one" && cur() ? [cur().id] : pool.slice(), P.n, P.two === "2"); }
	function sheetHtml(s) { var g = K.PRINT[P.n]; return '<div class="kp-s kp-n' + P.n + (P.two === "2" ? " kp-two" : "") + '" style="grid-template-columns:repeat(' + g[0] + ",1fr);grid-template-rows:repeat(" + g[1] + ',1fr)">' + s.map(cell).join("") + "</div>"; }
	function prtUi() {
		seg2("kd-p-what", "what"); seg2("kd-p-n", "n", true); seg2("kd-p-pics", "pics"); seg2("kd-p-two", "two");
		var sh = prtSheets(), nc = P.what === "one" ? 1 : pool.length, st = curSet();
		$("kd-p-note").textContent = (st ? st[1] + ": " : "") + nc + (nc === 1 ? " card, " : " cards, ") + sh.length + (sh.length === 1 ? " page. " : " pages. ") + (P.two === "2" ? "Print on both sides, flipped on the long edge, so each word lands behind its picture." : "Cut along the dashed lines. Thick paper makes better cards.") + (nc > 60 ? " That is a lot of paper: pick fewer categories in the Grown-ups settings first if you like." : "");
		$("kd-p-prev").innerHTML = sh.slice(0, P.two === "2" ? 2 : 1).map(sheetHtml).join("");
	}
	function seg2(id, key, num) { seg(id, P[key], function (v) { P[key] = num ? +v : v; }); var b = $(id); if (!b.__p) { b.__p = 1; b.addEventListener("click", prtUi); } }
	function openPrt() { stopAll(); clearTimeout(advT); if (!P.pics) P.pics = S.pics; prt.hidden = false; prtUi(); $("kd-prt-x").focus(); }
	function closePrt() { prt.hidden = true; $("kd-print").focus({ preventScroll: true }); armAdv(); }
	$("kd-print").addEventListener("click", openPrt); $("kd-prt-x").addEventListener("click", closePrt);
	prt.addEventListener("click", function (e) { if (e.target === prt) closePrt(); });
	$("kd-p-go").addEventListener("click", function () {
		if (!prtBox) { prtBox = document.createElement("div"); prtBox.id = "kd-paper"; document.body.appendChild(prtBox); }
		prtBox.innerHTML = prtSheets().map(sheetHtml).join("");
		$("kd-p-note").textContent = "Getting the pictures ready…";
		var im = [].slice.call(prtBox.querySelectorAll("img"));
		Promise.race([Promise.all(im.map(function (x) { return x.complete ? 0 : new Promise(function (r) { x.onload = x.onerror = r; }); })), new Promise(function (r) { setTimeout(r, 15000); })]).then(function () {
			document.documentElement.classList.add("kd-printing"); prtUi();
			try { window.print(); } catch (e) {}
		});
	});
	window.addEventListener("afterprint", function () { document.documentElement.classList.remove("kd-printing"); if (prtBox) prtBox.innerHTML = ""; });

	document.addEventListener("keydown", function (e) {
		if (!prt.hidden) { if (e.key === "Escape") { e.preventDefault(); closePrt(); } return; }
		if (!$("kd-set").hidden) { if (e.key === "Escape") { e.preventDefault(); closeSet(); } return; }
		if (!lstEl.hidden) { if (e.key === "Escape") { e.preventDefault(); closeList(true); } return; }
		var t = e.target, tag = t && t.tagName;
		if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || (t && t.isContentEditable)) return;
		var inStage = kiosk || $("kd-wrap").contains(t);
		if (!inStage) return;
		if (e.ctrlKey || e.metaKey || e.altKey) { if (kiosk) hint("Grown-ups: hold ✕ for 2 seconds to leave."); return; }
		var k = e.key;
		if (k === "Escape") { if (kiosk) { e.preventDefault(); hint("Grown-ups: hold ✕ for 2 seconds to leave."); } return; }
		if (k === "Tab") { if (kiosk) { /* keep focus inside the kiosk */ var f = Array.prototype.slice.call($("kd-wrap").querySelectorAll("button:not([hidden])")).filter(function (b) { return b.offsetParent; }); if (f.length && !$("kd-wrap").contains(document.activeElement)) { e.preventDefault(); f[0].focus(); } } return; }
		if (e.target && tag === "BUTTON" && (k === "Enter" || k === " ") && !t.classList.contains("kd-stage")) return;   // a focused button handles its own key
		if (play_ === "board") {   // arrows move from tile to tile, a letter plays its card
			var bl = [].slice.call($("kd-board").children), at = bl.indexOf(document.activeElement), cols = getComputedStyle($("kd-board")).gridTemplateColumns.split(" ").length, mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[k];
			if (mv) { e.preventDefault(); var to = bl[at < 0 ? 0 : Math.max(0, Math.min(bl.length - 1, at + mv))]; if (to) to.focus(); }
			else if (k.length === 1 && k !== " ") { var kid = K.keyToId(k, pool); if (kid) { e.preventDefault(); tapTile(kid); } }
			return;
		}
		unlock();
		if ((play_ === "quiz" || play_ === "guess" || play_ === "math") && /^[1-4]$/.test(k)) { var bs = $("kd-choices").children; if (bs[+k - 1]) bs[+k - 1].click(); e.preventDefault(); return; }
		if (k === "ArrowRight" || k === "PageDown" || k === "Enter") { e.preventDefault(); go(1); return; }
		if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); go(-1); return; }
		if (k === " " || k === "ArrowUp" || k === "ArrowDown") { e.preventDefault(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); return; }
		if (k.length === 1 && play_ === "math") return;
		if (k.length === 1) {   // a typed letter / digit jumps to that card; any other key just shows the next card (keyboard bashing is part of the fun)
			e.preventDefault();
			var id = play_ === "learn" ? K.keyToId(k, order) : "";
			if (id) { idx = order.indexOf(id); lastDir = 0; render(true); } else if (play_ === "learn") go(1);
		}
	});

	var hintT;
	function hint(msg) { var h = $("kd-hint"); h.textContent = msg; toast(msg); clearTimeout(hintT); hintT = setTimeout(function () { h.textContent = ""; }, 4000); }

	// ---------- hold-to-press (parent gate) ----------
	function holdBtn(btn, cb) {
		var t = null, fired = false;
		function start(e) { if (t) return; fired = false; btn.classList.add("kd-holding"); t = setTimeout(function () { t = null; fired = true; btn.classList.remove("kd-holding"); if (navigator.vibrate) try { navigator.vibrate(30); } catch (x) {} cb(); }, 2000); if (e && e.cancelable && e.type === "pointerdown") e.preventDefault(); }
		function stop() { if (t) { clearTimeout(t); t = null; btn.classList.remove("kd-holding"); if (!fired) hint("Grown-ups: keep holding for 2 seconds."); } }
		btn.addEventListener("pointerdown", start);
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { btn.addEventListener(ev, stop); });
		btn.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); } });
		btn.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") stop(); });
		btn.addEventListener("click", function (e) { e.preventDefault(); });
		btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	}

	// ---------- kiosk: Fill window / Full screen ----------
	var kiosk = false, pushed = false, wrap = $("kd-wrap");
	function onBefore(e) { e.preventDefault(); e.returnValue = ""; return ""; }
	function onPop() { if (kiosk) { history.pushState({ kd: 1 }, ""); hint("Grown-ups: hold ✕ for 2 seconds to leave."); } }
	function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
	function enterKiosk(fs) {
		closeSet(true);
		if (!kiosk) {
			kiosk = true; wrap.classList.add("kd-on"); document.documentElement.classList.add("kd-lock");
			$("kd-exit").hidden = false;
			window.addEventListener("beforeunload", onBefore);
			try { history.pushState({ kd: 1 }, ""); pushed = true; } catch (e) {}
			window.addEventListener("popstate", onPop);
		}
		if (fs) {
			var r = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
			if (r) { try { var p = r.call(wrap); if (p && p.catch) p.catch(function () { hint("Full screen isn't allowed here; the page fills the window instead."); }); } catch (e) {} }
			else hint("This browser has no full screen for pages; the page fills the window instead.");
		}
		unlock(); stage.focus({ preventScroll: true }); render(false);
	}
	function exitKiosk() {
		if (!kiosk) return;
		kiosk = false; wrap.classList.remove("kd-on"); document.documentElement.classList.remove("kd-lock");
		$("kd-exit").hidden = true;
		window.removeEventListener("beforeunload", onBefore); window.removeEventListener("popstate", onPop);
		if (fsEl()) { var x = document.exitFullscreen || document.webkitExitFullscreen; if (x) try { x.call(document); } catch (e) {} }
		if (pushed) { pushed = false; try { history.back(); } catch (e) {} }
		render(false);
	}
	function onFsChange() { if (kiosk && !fsEl()) hint("Full screen closed; the cards still fill the window. Hold ✕ for 2 seconds to leave."); }
	document.addEventListener("fullscreenchange", onFsChange); document.addEventListener("webkitfullscreenchange", onFsChange);
	$("kd-fill").addEventListener("click", function () { enterKiosk(false); });
	$("kd-fs").addEventListener("click", function () { enterKiosk(true); });
	holdBtn($("kd-exit"), exitKiosk);

	// ---------- settings ----------
	var setEl = $("kd-set");
	holdBtn($("kd-gear"), openSet);
	function seg(id, val, cb) {
		var box = $(id); box.__cb = cb;
		Array.prototype.forEach.call(box.children, function (b) { b.setAttribute("aria-checked", String(b.getAttribute("data-v") === String(val))); });
		if (!box.__w) { box.__w = 1; box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; box.__cb(b.getAttribute("data-v")); if (!setEl.hidden) syncSet(); }); }
	}
	function chk(id, key, after) { var c = $(id); c.checked = !!S[key]; if (!c.__w) { c.__w = 1; c.addEventListener("change", function () { S[key] = c.checked; save(); if (after) after(); }); } }
	function syncSet() {
		var allowed = MODE.cats, on = cats();
		$("kd-sec-cats").hidden = allowed.length < 2 || !!K.SETS[mode];
		var box = $("kd-cats"); box.innerHTML = "";
		allowed.forEach(function (cid) {
			var c = K.CATS.filter(function (x) { return x.id === cid; })[0];
			var n = K.deck(mode, [cid], { maxNum: S.maxNum }).length;
			var b = document.createElement("button"); b.type = "button"; b.className = "kd-cat"; b.setAttribute("aria-pressed", String(on.indexOf(cid) >= 0));
			b.innerHTML = '<span aria-hidden="true">' + c.icon + "</span>" + esc(c.name) + " <small>" + n + "</small>";
			b.addEventListener("click", function () {
				var list = cats().slice(), i = list.indexOf(cid);
				if (i >= 0) { if (list.length === 1) { toast("Keep at least one."); return; } list.splice(i, 1); } else list.push(cid);
				S.cats[mode] = list; save(); rebuild(order[idx]); syncSet(); render(false);
			});
			box.appendChild(b);
		});
		$("kd-count").textContent = pool.length + " cards";
		var hasNum = on.indexOf("numbers") >= 0, hasAnimals = on.indexOf("animals") >= 0 || on.indexOf("anabc") >= 0;
		$("kd-row-bname").hidden = !K.SETS[mode];
		$("kd-row-num").hidden = !hasNum; $("kd-row-count").hidden = !hasNum; $("kd-sec-snd").hidden = !hasAnimals;
		$("kd-row-case").hidden = mode === "numbers" || !!MODE.math || !!MODE.story;
		if (MODE.story) { $("kd-o-order").parentNode.hidden = true; $("kd-o-word").parentNode.hidden = true; $("kd-count").textContent = pool.length / 4 + " stories, " + pool.length + " pages"; }
		if (MODE.math) { $("kd-row-num").hidden = true; $("kd-row-count").hidden = true; }
		chk("kd-o-word", "showWord", function () { render(false); });
		chk("kd-o-count", "count"); chk("kd-o-mute", "mute", muteUi); chk("kd-o-snd", "snd"); chk("kd-o-sw", "sw"); chk("kd-o-bname", "bname"); chk("kd-o-auto", "auto");
		seg("kd-o-case", S.lcase, function (v) { S.lcase = v; save(); render(false); });
		seg("kd-o-order", K.orderFor(S, mode), function (v) { S.ord[mode] = v; save(); rebuild(order[idx]); render(false); });
		seg("kd-o-num", S.maxNum, function (v) { S.maxNum = +v; save(); rebuild(order[idx]); render(false); });
		seg("kd-o-adv", S.adv, function (v) { S.adv = +v; save(); });
		seg("kd-o-qn", S.quizN, function (v) { S.quizN = +v; save(); if (play_ === "quiz" || play_ === "guess") render(false); });
		seg("kd-o-pics", S.pics, function (v) { S.pics = v; save(); picsUi(); render(false); });
		seg("kd-o-theme", S.theme, function (v) { S.theme = v; save(); root.setAttribute("data-theme", v); });
		seg("kd-o-style", S.style, function (v) { var st = K.STYLES[v]; if (!st) return; S.style = v; S.rate = st.rate; S.pitch = st.pitch; save(); stopAll(); unlock(); say("Hello! Look, a cow. Moo!", token); });
		aiUi(); mineUi();
		$("kd-rate").value = S.rate; rateOut();
		$("kd-pitch").value = S.pitch; $("kd-pitch-v").textContent = S.pitch.toFixed(2);
		fillVoices();
	}
	// ABC page: the case buttons read Aa / A / a / Aa; other pages Cat / CAT / cat / Cat
	function caseLabels() {
		var b = $("kd-o-case").children;
		if (mode === "abc") { b[0].textContent = "Aa"; b[1].textContent = "A"; b[2].textContent = "a"; b[3].hidden = true; }
	}
	var lastFocus = null;
	function openSet() {
		lastFocus = document.activeElement; stopAll(); clearTimeout(advT);
		syncSet(); setEl.hidden = false; $("kd-set-x").focus();
	}
	function closeSet(quiet) { if (setEl.hidden) return; stopRec(); setEl.hidden = true; if (!quiet) { render(false); if (lastFocus && lastFocus.focus) lastFocus.focus(); } armAdv(); }
	$("kd-set-x").addEventListener("click", function () { closeSet(); });
	$("kd-set-done").addEventListener("click", function () { closeSet(); });
	setEl.addEventListener("click", function (e) { if (e.target === setEl) closeSet(); });
	function rateOut() { $("kd-rate-v").textContent = (S.ai ? aiRate() : S.rate).toFixed(2) + "×"; }
	$("kd-rate").addEventListener("input", function () { S.rate = +this.value; rateOut(); save(); });
	// Voice: one of the natural AI voices or the device's own voices
	function aiNote() {
		var n = $("kd-vnote"); if (!n || !S.ai) return;
		n.textContent = "Natural AI voices (Kokoro, the voice engine of MES Narration): every card, question and cheer is a ready-made recording, so it plays at once and works on any phone. " +
			(S.ailive ? (live ? "The AI voice engine is ready in this browser for math questions and other new sentences." : "Math questions and other new sentences use the AI voice once its engine has downloaded (92 MB, once).") : "Math questions and other new sentences use this device's voice.");
	}
	function aiUi() {
		var box = $("kd-o-ai"); if (!box) return;
		if (!box.children.length) {
			K.AI_VOICES.concat([["", "This device", "its own voices"]]).forEach(function (v) {
				var b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("data-v", v[0]);
				b.innerHTML = '<span aria-hidden="true">' + (v[0] ? "🌟" : "📱") + "</span> " + esc(v[1]) + " <small>" + esc(v[2]) + "</small>"; box.appendChild(b);
			});
		}
		seg("kd-o-ai", S.ai, function (v) { S.ai = v; save(); stopAll(); unlock(); aiUi(); rateOut(); var tk = token; (v ? aiIndex(v) : Promise.resolve()).then(function () { if (tk === token) say("Hello! Look, a cow. Moo!", tk); }); });
		chk("kd-o-ailive", "ailive", function () { if (S.ailive) liveLoad(); aiNote(); });
		[].forEach.call(root.querySelectorAll(".kd-devonly"), function (el) { el.hidden = !!S.ai; });
		$("kd-row-ailive").hidden = !S.ai;
		if (S.ai) aiNote(); else { vsig = ""; fillVoices(); }
	}
	$("kd-pitch").addEventListener("input", function () { S.pitch = +this.value; $("kd-pitch-v").textContent = S.pitch.toFixed(2); save(); });
	$("kd-rate").addEventListener("change", function () { stopAll(); say("Hello! Let's play.", token); });
	$("kd-pitch").addEventListener("change", function () { stopAll(); say("Hello! Let's play.", token); });
	$("kd-test").addEventListener("click", function () { unlock(); sayCard(cur()); });
	$("kd-vreset").addEventListener("click", function () { var st = style(); S.rate = S.ai ? K.DEFAULTS.rate : st.rate; S.pitch = st.pitch; save(); syncSet(); });
	// voice style buttons, from K.STYLES
	(function () { var box = $("kd-o-style"); if (!box) return; Object.keys(K.STYLES).forEach(function (k) { var st = K.STYLES[k], b = document.createElement("button"); b.type = "button"; b.setAttribute("data-v", k); b.setAttribute("role", "radio"); b.innerHTML = '<span aria-hidden="true">' + st.icon + "</span> " + esc(st.name); box.appendChild(b); }); })();
	$("kd-s-fill").addEventListener("click", function () { enterKiosk(false); });
	$("kd-s-fs").addEventListener("click", function () { enterKiosk(true); });
	$("kd-s-stars").addEventListener("click", function () { stars = 0; saveStars(); $("kd-stars").textContent = "0"; toast("Stars reset."); });

	// voice list: English and the browser's language first; the shared searchable picker (main_js/voice-picker.js) makes it searchable
	var vsel = $("kd-voice"), vsig = "";
	function fillVoices() {
		if (!vsel) return;
		if (!synth) { $("kd-vnote").textContent = "This browser can't speak, so the cards are silent. Animal recordings still play."; vsel.disabled = true; return; }
		var sig = voices.map(vKey).join(",") + "#" + S.voice + "#" + Object.keys(bad).join(",");
		if (sig === vsig) return; vsig = sig;
		var bl = (navigator.language || "en").toLowerCase().split("-")[0];
		var groups = { top: [], en: [], other: [] };
		voices.forEach(function (v) { var b = (v.lang || "").toLowerCase().split(/[-_]/)[0]; (b === bl && bl !== "en" ? groups.top : b === "en" ? groups.en : groups.other).push(v); });
		var auto = autoVoice();
		vsel.innerHTML = "";
		var o = document.createElement("option"); o.value = ""; o.textContent = "Automatic" + (auto ? " (" + auto.name + ")" : ""); vsel.appendChild(o);
		[["top", "Your language"], ["en", "English"], ["other", "Other languages"]].forEach(function (g) {
			if (!groups[g[0]].length) return;
			var og = document.createElement("optgroup"); og.label = g[1];
			groups[g[0]].sort(function (a, b) { return a.lang === b.lang ? a.name.localeCompare(b.name) : a.lang.localeCompare(b.lang); }).forEach(function (v) {
				var op = document.createElement("option"); op.value = vKey(v); op.textContent = (bad[vKey(v)] ? "⚠ " : "") + v.name + " (" + v.lang + ")" + (v.localService ? "" : " · online") + (bad[vKey(v)] ? " · didn't speak here" : ""); og.appendChild(op);
			});
			vsel.appendChild(og);
		});
		vsel.value = S.voice; if (vsel.value !== S.voice) vsel.value = "";
		if (!S.ai) $("kd-vnote").textContent = voices.length ? voices.length + " voices on this device. Automatic picks the most natural one it finds (voices named Natural, Premium, Enhanced or Google sound best; on an iPhone, iPad or Mac you can download more under Settings > Accessibility > Spoken Content > Voices). The voice is your device's own: nothing is sent anywhere." : "Loading voices…";
	}
	if (vsel) vsel.addEventListener("change", function () { S.voice = vsel.value; if (bad[S.voice]) { delete bad[S.voice]; saveBad(); } save(); vsig = ""; stopAll(); unlock(); say("Hello! This is " + (cur() ? cur().word.toLowerCase() : "a cat") + ".", token); });
	if (window.MESVoicePicker && vsel) window.MESVoicePicker.enhance(vsel, { sample: "Hello! Look, a cow. Moo!" });
	if (synth) { loadVoices(); try { synth.addEventListener("voiceschanged", loadVoices); } catch (e) { synth.onvoiceschanged = loadVoices; } setTimeout(loadVoices, 600); }


	// ---------- my own voice: the Grown-ups list (record / play / delete per card), backup file, cloud file ----------
	var recNow = null, minePainted = false;
	function fmtS(ms) { return (ms / 1000).toFixed(1).replace(/\.0$/, "") + " s"; }
	function mineNote(t) { var n = $("kd-mine-note"); if (n) n.textContent = t || ""; }
	function mineRows() {
		var q = fold($("kd-mine-q").value).trim().split(/\s+/).filter(Boolean), out = [];
		var curId = order[idx];
		pool.forEach(function (id) { var it = K.BY_ID[id], t = lstText(it); if (q.every(function (w) { return t.indexOf(w) >= 0; })) out.push(it); });
		out.sort(function (a, b) { return (b.id === curId) - (a.id === curId); });   // the card on screen first
		return out;
	}
	function recCtl(it, kind) {
		var key = K.recKey(it.id, kind), c = MINE[key], on = recNow && recNow.key === key;
		var lab = kind === "snd" ? "Sound" : it.story ? "Page" : "Word";
		return '<span class="kd-mine-k" data-key="' + esc(key) + '"><span class="kd-mine-l">' + lab + "</span>" +
			'<button type="button" class="kd-mbtn kd-mbtn--rec' + (on ? " is-on" : "") + '" data-a="rec" aria-label="' + (on ? "Stop recording" : "Record") + " " + esc(lab.toLowerCase() + ": " + it.word) + '">' + (on ? "■ Stop" : "● Record") + "</button>" +
			(c ? '<button type="button" class="kd-mbtn" data-a="play" aria-label="Play my recording">▶ ' + esc(fmtS(c.ms || 0)) + '</button><button type="button" class="kd-mbtn kd-mbtn--x" data-a="del" aria-label="Delete my recording">✕</button>' : "") + "</span>";
	}
	function paintMine() {
		var box = $("kd-mine-list"); if (!box) return;
		var rows = mineRows(), html = "", n = Object.keys(MINE).length;
		rows.slice(0, 200).forEach(function (it) {
			html += '<div class="kd-mine-row' + (it.id === order[idx] ? " is-cur" : "") + '"><span class="kd-mine-pic">' + lstPic(it) + '</span><span class="kd-mine-w">' + esc(it.story ? it.word + " · page " + it.page : K.label(it, S.lcase)) + "</span>" +
				'<span class="kd-mine-c">' + recCtl(it, "say") + (it.cat === "animals" ? recCtl(it, "snd") : "") + "</span></div>";
		});
		box.innerHTML = html || '<p class="kd-small">No card matches.</p>';
		$("kd-mine-n").textContent = n ? n + " recording" + (n > 1 ? "s" : "") + " on this device" : "No recordings yet";
		minePainted = true;
	}
	function pickMime() { var a = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]; for (var i = 0; i < a.length; i++) try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(a[i])) return a[i]; } catch (e) {} return ""; }
	function stopRec() { if (recNow && recNow.mr && recNow.mr.state !== "inactive") try { recNow.mr.stop(); } catch (e) {} }
	function startRec(key) {
		if (recNow) { var same = recNow.key === key; stopRec(); if (same) return; }
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { mineNote("This browser can't record sound. Try Chrome, Edge, Firefox or Safari (on an iPhone or iPad: Safari 14.5 or newer)."); return; }
		stopAll();
		var it = K.BY_ID[key.split("|")[0]], max = K.recMaxMs(it);
		recNow = { key: key, mr: null };
		paintMine(); mineNote("Getting the microphone…");
		navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
			if (!recNow || recNow.key !== key) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
			var mime = pickMime(), chunks = [], mr, t0 = Date.now();
			try { mr = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream); } catch (e) { mr = new MediaRecorder(stream); }
			recNow.mr = mr;
			mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
			mr.onstop = function () {
				stream.getTracks().forEach(function (t) { t.stop(); });
				clearInterval(recNow && recNow.tick); clearTimeout(recNow && recNow.cut);
				var ms = Date.now() - t0, blob = new Blob(chunks, { type: (mr.mimeType || mime || "audio/webm").split(";")[0] === "audio/mp4" ? "audio/mp4" : mr.mimeType || mime || "audio/webm" });
				recNow = null;
				if (ms < 350 || blob.size < 200) { mineNote("That was too short: press ● Record, speak, then press ■ Stop."); paintMine(); return; }
				putClip(key, { t: Date.now(), type: blob.type, ms: ms, blob: blob }).catch(function () { mineNote("Couldn't save the recording in this browser (private window or no storage space?)."); }).then(function () {
					paintMine(); mineNote("Saved on this device (" + fmtS(ms) + ").");
					if (!S.mine) { S.mine = true; save(); var c = $("kd-o-mine"); if (c) c.checked = true; }
					cloudChanged();
					unlock(); stopAll(); play(MINE_URL[key] || mineUrl(key), 1, 70000);
					if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur());
				});
			};
			mr.start(250);
			recNow.tick = setInterval(function () { mineNote("● Recording " + fmtS(Math.round((Date.now() - t0) / 100) * 100) + " (stops by itself at " + fmtS(max) + ")"); }, 200);
			recNow.cut = setTimeout(stopRec, max);
		}, function (e) {
			recNow = null; paintMine();
			mineNote(e && e.name === "NotAllowedError" ? "The microphone isn't allowed. Allow it for mes.fm in the browser's site settings (the 🔒 or ⓘ next to the address), then try again." : e && e.name === "NotFoundError" ? "No microphone was found on this device." : "Couldn't start the microphone.");
		});
	}
	$("kd-mine-list").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-a]"); if (!b) return;
		var key = b.closest(".kd-mine-k").getAttribute("data-key"), a = b.getAttribute("data-a");
		if (a === "rec") return startRec(key);
		if (a === "play") { unlock(); stopAll(); var u = MINE_URL[key] || (MINE[key] ? (MINE_URL[key] = URL.createObjectURL(MINE[key].blob)) : ""); if (S.mute) mineNote("Silent mode is on, so nothing plays. Untick 🔇 No sound at all above to hear it."); else play(u, 1, 70000); return; }
		if (a === "del") { if (!confirm("Delete this recording? The card goes back to the voice.")) return; delClip(key).then(function () { paintMine(); mineNote("Deleted."); cloudChanged(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); }); }
	});
	$("kd-mine-q").addEventListener("input", paintMine);
	// backup file: JSON with the clips as base64 (MESKids.recBackup); restoring merges (newest wins)
	function b64of(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(",")[1] || ""); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(blob); }); }
	function blobOf(b64, type) { var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: type }); }
	function mineBackupText() {
		var keys = Object.keys(MINE), clips = {};
		return Promise.all(keys.map(function (k) { return b64of(MINE[k].blob).then(function (b) { clips[k] = { t: MINE[k].t, type: MINE[k].type || MINE[k].blob.type, ms: MINE[k].ms || 0, b64: b }; }); })).then(function () { return JSON.stringify(K.recBackup(clips, MDEL)); });
	}
	// restore = a backup file the grown-up picked: its recordings come back even if they were deleted here since (no tombstones);
	// a cloud file is a sync, so a delete made on this device later still wins
	function mineMergeIn(text, restore) {
		var inc = K.recRead(text), base = { clips: {}, del: restore ? {} : MDEL };
		Object.keys(MINE).forEach(function (k) { base.clips[k] = { t: MINE[k].t }; });
		var m = K.recMerge(base, inc), jobs = [];
		m.add.forEach(function (k) { var c = inc.clips[k]; jobs.push(putClip(k, { t: restore ? Date.now() : c.t, type: c.type, ms: c.ms, blob: blobOf(c.b64, c.type) })); });
		m.drop.forEach(function (k) { jobs.push(delClip(k, m.del[k])); });
		Object.keys(m.del).forEach(function (k) { if (!MINE[k] && (!MDEL[k] || MDEL[k] < m.del[k])) MDEL[k] = m.del[k]; }); saveDel();
		return Promise.all(jobs).then(function () { paintMine(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); return m; });
	}
	$("kd-mine-dl").addEventListener("click", function () {
		if (!Object.keys(MINE).length) { mineNote("There are no recordings to back up yet."); return; }
		mineBackupText().then(function (txt) {
			var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = "MES Kids voice.json";
			document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
			mineNote("Downloaded \"MES Kids voice.json\". Open it with ⬆ Restore a backup on another device.");
		});
	});
	$("kd-mine-file").addEventListener("change", function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (t) { return mineMergeIn(t, true); }).then(function (m) { mineNote("Restored: " + m.add.length + " recording" + (m.add.length === 1 ? "" : "s") + " added or updated" + (m.drop.length ? ", " + m.drop.length + " deleted" : "") + "."); cloudChanged(); }, function (e) { mineNote(e.message || "Couldn't read that file."); });
	});
	$("kd-mine-clear").addEventListener("click", function () {
		var keys = Object.keys(MINE); if (!keys.length) { mineNote("There are no recordings yet."); return; }
		if (!confirm("Delete all " + keys.length + " recordings on this device? (A cloud copy updates too, if you use one.)")) return;
		var t = Date.now(); Promise.all(keys.map(function (k) { return delClip(k, t); })).then(function () { paintMine(); mineNote("All recordings deleted."); cloudChanged(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
	});
	// cloud: /main_js/cloud-files.js (loaded when the settings open, or at start when a cloud file is already linked) keeps one file
	// "MES Kids voice.json" in MES Apps/Kids of the grown-up's own OneDrive / Google Drive / Dropbox (or a synced folder), merged on open
	var cloud = null, cdoc = { name: "MES Kids voice.json" }, cloudSig = null, cloudP = null, CKEY = "mes-kids:cloud";
	function mineSig() { var c = {}; Object.keys(MINE).forEach(function (k) { c[k] = { t: MINE[k].t }; }); return K.recSig(c, MDEL); }
	function cloudKeep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: cdoc.__mclId, dir: l.dir })); } catch (e) {} }
	function cloudChanged() { if (cloud && cloud.linked(cdoc)) cloud.changed(cdoc); }
	function cloudLoad() {
		if (cloudP) return cloudP;
		cloudP = new Promise(function (res, rej) { if (window.MESCloud) return res(); var sc = document.createElement("script"); sc.src = "/main_js/cloud-files.js?v=3"; sc.onload = res; sc.onerror = function () { rej(new Error("load")); }; document.head.appendChild(sc); }).then(function () {
			return mineReady.then(function () {
				cloud = window.MESCloud.attach({
					app: "kids", folder: "MES Apps/Kids", what: "voice file", title: "MES Kids", defExt: "json", btnClass: "kd-sbtn", mount: $("kd-mine-sync"), before: $("kd-mine-dl"),
					toast: function (t) { mineNote(t); toast(t); },
					exts: [".json"], accept: [{ description: "MES Kids voice", accept: { "application/json": [".json"] } }],
					doc: function () { return cdoc; }, name: function (d) { return d.name || "MES Kids voice.json"; },
					bytes: function () { return mineBackupText().then(function (t) { return new TextEncoder().encode(t); }); },
					open: function (u8, name) { cdoc = { name: name }; cloudSig = null; setTimeout(function () { mineMergeIn(new TextDecoder().decode(u8)).then(function (m) { mineNote("Opened " + name + ": " + m.add.length + " recording" + (m.add.length === 1 ? "" : "s") + " added or updated."); cloudKeep(); cloud.changed(cdoc); }, function (e) { mineNote(e.message); }); }, 0); return cdoc; },
					dirty: function () { return cloudSig !== mineSig(); },
					markDirty: function () { cloudSig = null; },
					saved: function (d, name) { d.name = name; cloudSig = mineSig(); cloudKeep(); }
				});
				var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) {}
				if (k && k.p !== "file") { cdoc = { name: k.name, __mcl: { p: k.p, ref: k.ref, name: k.name, ver: k.ver, at: Date.now(), dir: k.dir } }; cloudSig = mineSig(); if (cloud.refresh) cloud.refresh(); }
			});
		});
		cloudP.catch(function () { cloudP = null; mineNote("The cloud part didn't load (offline?). Recordings still work on this device."); });
		return cloudP;
	}
	try { if (localStorage.getItem(CKEY) && !window.Capacitor) setTimeout(cloudLoad, 1500); } catch (e) {}
	function mineUi() {
		var sec = $("kd-sec-mine"); if (!sec) return;
		// not on the math page (its questions are made up as you go: nothing fixed to record) and not in the MES Kids app (no microphone
		// permission there; its privacy policy says it makes no recordings)
		sec.hidden = !!MODE.math || !!window.Capacitor;
		if (sec.hidden) return;
		chk("kd-o-mine", "mine", function () { if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
		mineReady.then(paintMine);
		cloudLoad();
	}
	// ---------- credits ----------
	var cl = $("kd-credlist");
	function credit(box, name, s) {
		var li = document.createElement("li");
		li.innerHTML = "<b>" + esc(name) + "</b>" + (s[4] ? " (" + esc(s[4]) + ")" : "") + ': <a href="' + esc(s[1]) + '" rel="noopener" target="_blank">' + esc(s[0]) + "</a>, by " + esc(s[2]) + ". Licence: " + esc(s[3]) + ".";
		box.appendChild(li);
	}
	if (cl) {
		var byS = {}; K.ITEMS.forEach(function (it) { if (it.snd && it.cat === "animals") byS[it.snd] = it; });
		Object.keys(K.SOUNDS).forEach(function (k) {
			credit(cl, byS[k] ? byS[k].word : k, K.SOUNDS[k]);
		});
		Object.keys(K.PHOTO_CREDITS).forEach(function (k) { credit($("kd-photolist"), K.BY_ID["animals:" + k].word, K.PHOTO_CREDITS[k]); });
		if (mode !== "animals" && !(MODE.cats.indexOf("animals") >= 0)) $("kd-credits").hidden = true;
	}

	// ---------- go ----------
	caseLabels();
	rebuild();
	render(false);
	muteUi(); picsUi();
	var q = /[?&]play=quiz\b/.test(location.search);
	if (K.SETS[mode]) {   // ?set=farm  ?play=board|learn|quiz|guess  ?animal=lion  (ABC: ?letter=b)
		var sp = new URLSearchParams(location.search), ss = sp.get("set"), pl = sp.get("play"), an = (sp.get("animal") || "").toLowerCase(), lt = (sp.get("letter") || "").toLowerCase();
		if (ss && K.SETS[mode].some(function (x) { return x[0] === ss; })) S.set[mode] = ss;
		if (an && K.BY_ID["animals:" + an] && mode === "animals") { S.set.animals = "all"; pl = pl || "learn"; }
		rebuild(); if (lt) { an = ""; idx = Math.max(0, order.indexOf(K.keyToId(lt, order))); pl = pl || "learn"; }
		if (an) idx = Math.max(0, order.indexOf("animals:" + an));
		setsUi(); setPlay(["board", "learn", "quiz", "guess"].indexOf(pl) >= 0 ? pl : S.view[mode] || (mode === "animals" ? "board" : "learn"));
	}
	if (MODE.math) {
		play_ = "math";
		var am = /[?&]age=([123])\b/.exec(location.search); if (am) S.age = +am[1];
		$("kd-ages").hidden = false; $("kd-modes").hidden = true;
		$("kd-score").hidden = false; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = '<span aria-hidden="true">🔊</span> Ask again';
		$("kd-shuf").hidden = true; $("kd-back").hidden = true; $("kd-prev").hidden = true; $("kd-list").hidden = true;
		$("kd-fwd").innerHTML = 'New one <span aria-hidden="true">▶</span>';
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.addEventListener("click", function () { setAge(+b.getAttribute("data-age"), true); }); });
		setAge(S.age, false);
		render(false);
	} else if (MODE.story) {
		var am2 = /[?&]age=([123])\b/.exec(location.search); if (am2) S.age = +am2[1];
		var sm = /[?&]story=([a-z-]+)/.exec(location.search), si = sm ? order.indexOf("b-" + sm[1] + ":1") : -1;
		if (si >= 0) idx = si;
		$("kd-m-learn").innerHTML = '<span aria-hidden="true">📖</span> Read a story';
		$("kd-m-quiz").innerHTML = '<span aria-hidden="true">❓</span> Bible quiz';
		$("kd-list").innerHTML = '<span aria-hidden="true">📚</span> All stories';
		$("kd-lst-h").textContent = "All stories"; $("kd-lst-q").placeholder = "Search, e.g. Noah"; $("kd-lst-q").setAttribute("aria-label", "Search the stories");
		$("kd-row-case").hidden = true;
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.addEventListener("click", function () { setAge(+b.getAttribute("data-age"), true); }); });
		setAge(S.age, false);
		bibleTab(q ? "quiz" : "learn", false);
	} else if (q && !K.SETS[mode]) setPlay("quiz");
	if (!synth) hint("This browser can't speak. Pictures and animal recordings still work.");
	// Offline copies (main_js/offline.js): the "Save pictures and sounds too" button fetches these through the page's service worker.
	window.MESOfflineFiles = function () {
		var out = [], seen = {};
		function add(u) { if (u && !seen[u]) { seen[u] = 1; out.push(u); } }
		K.ITEMS.forEach(function (it) { if (MODE.cats.indexOf(it.cat) < 0) return; if (it.ph) add(it.ph); add(K.soundFor(it)); });
		if (MODE.cats.indexOf("numbers") >= 0 || mode === "math") Object.keys(K.COUNT_PH).forEach(function (k) { add(K.COUNT_PH[k]); });
		if (!S.ai) return Promise.resolve(out);
		var v = S.ai;
		return fetch("/kids/voice/" + v + "/index.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) {
			add("/kids/voice/" + v + "/index.json");
			((j && j.keys) || []).forEach(function (k) { add("/kids/voice/" + v + "/" + k + ".mp3"); });
			return out;
		});
	};
})();
