/* MESVed: pure maths of the MES Video Editor (mes.fm/video). The project model, clip timing (trim, split, speed, cross-fades),
 * placing clips on tracks without overlaps, snapping, ripple deletes, what is visible / audible at a time, audio envelopes and mixing with
 * resampling, EBU R128 loudness (for "Normalize loudness"), picture placement, time codes and undo history. No DOM: node-tested by
 * tool_apps_src/video-tests.js. */
(function (root) {
	"use strict";
	var V = {}, EPS = 1e-6;
	var n = 0; V.uid = function (p) { return (p || "x") + Date.now().toString(36) + (++n).toString(36) + Math.floor(Math.random() * 1296).toString(36); };
	V.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };

	/* ---------- project ---------- */
	// shapes / annotations (clip type "shape"): a box centred at (x, y), w x h as fractions of the frame width / height (times scale).
	// k: arrow (tail at the box's left middle, head at the right; turn it with the turn handle), line, rect, ellipse, highlight
	// (see-through fill), spotlight (darkens everything outside the shape), pixelate (hides what is under it), badge (numbered circle).
	// lw = line width and px = pixel size, both fractions of the frame height
	V.SHAPE_DEFAULT = { k: "arrow", w: 0.25, h: 0.12, color: "#e11d48", lw: 0.008, fillOn: false, fill: "#e11d48", fillOp: 0.3, heads: "end", head: 1, dash: false, shadow: true, round: 0.12, oval: false, dark: 0.6, px: 0.025, n: 1, ncolor: "#ffffff" };
	V.SHAPE_KINDS = [["arrow", "Arrow"], ["line", "Line"], ["rect", "Box"], ["ellipse", "Circle / oval"], ["highlight", "Highlight"], ["spotlight", "Spotlight"], ["pixelate", "Hide (pixelate)"], ["badge", "Number badge"]];
	// a shape clip's name; k "fx" = an effect clip (lightning, rain ...: /main_js/vfx.js), shape.fx = which, shape.p = its settings, shape.seed
	// k "bg" = an animated background (/main_js/shader-art.js, shared with mes.fm/shaders): shape.look = the picture + its settings, shape.off = seconds
	// into the loop at the clip's start (set by a split, so the second half carries on where the first one stops)
	function shaders() { return (typeof window !== "undefined" ? window : globalThis).MESShaders || null; }
	V.isBg = function (c) { return !!c && c.type === "shape" && !!c.shape && c.shape.k === "bg"; };
	// the time (seconds) the animated background of clip c shows at timeline time t: only the timeline decides, so the export draws what the preview shows
	V.bgTime = function (c, t) { return (c.shape && +c.shape.off || 0) + V.srcAt(c, t); };
	V.shapeName = function (c) { var S = c && c.shape || {}; if (S.k === "bg") { var A = shaders(), B = A && S.look && A.get(S.look.id); return B ? B.name : "Animated background"; } if (S.k === "fx") { var X = typeof window !== "undefined" && window.MESVfx, K = X && X.kind(S.fx); return K ? K.name : "Effect"; } return (V.SHAPE_KINDS.filter(function (q) { return q[0] === S.k; })[0] || [0, "Shape"])[1]; };
	V.isGfx = function (c) { return !!c && (c.type === "text" || c.type === "shape"); };   // made in the editor: no media file
	V.TEXT_DEFAULT = { s: "Your title", font: "Arial, Helvetica, sans-serif", size: 0.09, color: "#ffffff", bgOn: true, bg: "#000000", bgOp: 0.55, bold: true, italic: false, align: "center", shadow: true, outline: 0, ocolor: "#000000", wrap: 0.8, ls: 0, lh: 1.22, boxH: 0, valign: "middle" };
	// timers: a title whose text is a running clock. mode up = counts up from "from"; down = counts down (fit: from the clip length, so it reaches 0
	// at the clip end); fmt auto | s | ms (m:ss) | mmss | hmmss | hhmmss; dec = digits after the point (0-3); rate = clock speed (2 = twice as fast);
	// pre / suf = text before / after the time; end = text shown once a countdown reaches 0 (empty = keep showing 0)
	V.TIMER_DEFAULT = { mode: "up", from: 0, fit: false, fmt: "auto", dec: 0, rate: 1, pre: "", suf: "", end: "" };
	V.TIMER_FMTS = [["auto", "Automatic (m:ss, h:mm:ss over an hour)"], ["ms", "m:ss"], ["mmss", "mm:ss"], ["hmmss", "h:mm:ss"], ["hhmmss", "hh:mm:ss"], ["s", "Seconds only"]];
	function pad2(n) { return n < 10 ? "0" + n : String(n); }
	// a number of seconds as a timer shows it; down = round the hidden part up (a countdown shows 1 until it really reaches 0); big = use hours in "auto"
	V.fmtTimer = function (v, fmt, dec, down, big) {
		dec = Math.max(0, Math.min(3, Math.round(dec || 0))); var u = Math.pow(10, dec), neg = v < 0, a = Math.abs(v);
		var n = down ? Math.ceil(a * u - 1e-6) : Math.floor(a * u + 1e-6), whole = Math.floor(n / u), frac = n - whole * u;
		var h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), sec = whole % 60, out;
		fmt = fmt === "auto" || !fmt ? (big || h > 0 ? "hmmss" : "ms") : fmt;
		if (fmt === "s") out = String(whole);
		else if (fmt === "ms") out = Math.floor(whole / 60) + ":" + pad2(sec);
		else if (fmt === "mmss") out = pad2(Math.floor(whole / 60)) + ":" + pad2(sec);
		else out = (fmt === "hhmmss" ? pad2(h) : String(h)) + ":" + pad2(m) + ":" + pad2(sec);
		if (dec) out += "." + String(frac + u).slice(1);
		return (neg && n > 0 ? "-" : "") + out;
	};
	// the timer's value (seconds) at project time t, or null for a plain title
	V.timerStart = function (c) { var tm = c.text && c.text.tm; if (!tm) return 0; return tm.mode === "down" && tm.fit ? V.dur(c) * (tm.rate || 1) : (+tm.from || 0); };
	V.timerValue = function (c, t) {
		var tm = c.text && c.text.tm; if (!tm) return null;
		var lt = Math.max(0, Math.min(V.dur(c), t - c.start)) * (tm.rate || 1), f = V.timerStart(c);
		return tm.mode === "down" ? Math.max(0, f - lt) : f + lt;
	};
	// a piece cut out of a timer (split, cut range) keeps counting where the whole clip was at the piece's start time t0
	V.timerCut = function (c, piece, t0) { var tm = piece && piece.text && piece.text.tm; if (!tm) return; tm.from = V.timerValue(c, t0); tm.fit = false; };
	/* ---------- captions: a title with text.cap.w = [[word, start, end], ...] (seconds from the clip start) ---------- */
	// style: hl = the spoken word in another colour, box = a coloured box behind it, reveal = words appear as spoken, word = one word at a time, plain
	V.CAP_DEFAULT = { style: "hl", hl: "#facc15", w: [] };
	V.CAP_STYLES = [["hl", "Spoken word in colour"], ["box", "Box behind the spoken word"], ["reveal", "Words appear as they are spoken"], ["word", "One word at a time"], ["plain", "Plain (whole line)"]];
	V.CAP_LANGS = [["", "Detect automatically"], ["english", "English"], ["spanish", "Spanish"], ["french", "French"], ["german", "German"], ["portuguese", "Portuguese"], ["italian", "Italian"], ["dutch", "Dutch"], ["russian", "Russian"], ["polish", "Polish"], ["turkish", "Turkish"], ["arabic", "Arabic"], ["hindi", "Hindi"], ["vietnamese", "Vietnamese"], ["indonesian", "Indonesian"], ["chinese", "Chinese"], ["japanese", "Japanese"], ["korean", "Korean"], ["tagalog", "Tagalog"]];
	V.CAP_MODELS = { tiny: { id: "onnx-community/whisper-tiny_timestamped", name: "Fast (tiny, ~40-120 MB)" }, base: { id: "onnx-community/whisper-base_timestamped", name: "Better (base, ~80-200 MB)" }, small: { id: "onnx-community/whisper-small_timestamped", name: "Best (small, ~250-600 MB, slow)" } };
	// long sound is listened to in blocks with an overlap; a word belongs to the block whose middle-of-overlap rule claims its start
	V.capBlocks = function (total, size, overlap) {
		var out = [], s = 0; size = size || 120; overlap = overlap || 5;
		while (s < total) { var e = Math.min(total, s + size); out.push({ s: Math.max(0, s - (out.length ? overlap : 0)), e: e, keepFrom: out.length ? s - overlap / 2 : 0, keepTo: e >= total ? Infinity : e - overlap / 2 }); s = e; }
		return out;
	};
	// Whisper word chunks ({text, timestamp: [a, b]}) of one block -> [{w, a, b}] on the timeline (offset = where the block starts)
	V.capWordsFrom = function (chunks, offset, keepFrom, keepTo) {
		var out = [];
		(chunks || []).forEach(function (c) {
			var ts = c.timestamp || [0, null], a = (ts[0] || 0) + offset, b = ts[1] != null ? ts[1] + offset : a + 0.3, w = String(c.text || "").trim();
			if (!w || /^[\[(].*[\])]$/.test(w) || a < (keepFrom || 0) || a >= (keepTo == null ? Infinity : keepTo)) return;
			out.push({ w: w, a: Math.round(a * 1000) / 1000, b: Math.round(Math.max(a + 0.05, b) * 1000) / 1000 });
		});
		return out;
	};
	/* ---------- jump history: Back / Forward to where the playhead was before a big jump ----------
	   Seeks close together (a drag, a held frame-step button) count as one move; a move is remembered when it had one jump of more than
	   1.5 s and ended more than 1.5 s from where it began. */
	V.jumpHist = function () { return { back: [], fwd: [], burst: null }; };
	V.jumpSettle = function (h, now, force) {
		var b = h.burst; if (!b || (!force && now - b.last <= 700)) return false;
		h.burst = null;
		if (b.max > 1.5 && Math.abs(b.to - b.pre) > 1.5) { h.back.push(b.pre); if (h.back.length > 50) h.back.shift(); h.fwd = []; return true; }
		return false;
	};
	V.jumpNote = function (h, from, to, now) {
		V.jumpSettle(h, now);
		if (!h.burst) h.burst = { pre: from, max: 0 };
		h.burst.max = Math.max(h.burst.max, Math.abs(to - from)); h.burst.last = now; h.burst.to = to;
	};
	// where Back / Forward goes from cur (null = nowhere); places within 0.3 s of cur are skipped
	V.jumpGo = function (h, cur, dir, now) {
		V.jumpSettle(h, now || 0, true);
		var from = dir < 0 ? h.back : h.fwd, to = dir < 0 ? h.fwd : h.back;
		while (from.length && Math.abs(from[from.length - 1] - cur) < 0.3) from.pop();
		if (!from.length) return null;
		var t = from.pop(); to.push(cur); return t;
	};
	// loudness of 16 kHz mono sound in 20 ms frames (dB)
	V.capFrames = function (a16) { var n = Math.floor(a16.length / 320), out = new Float32Array(n); for (var f = 0; f < n; f++) { var e = 0, o = f * 320; for (var i = 0; i < 320; i++) e += a16[o + i] * a16[o + i]; out[f] = 10 * Math.log10(e / 320 + 1e-12); } return out; };
	// the level that counts as speech: well above the quiet parts, at least -55 dB
	V.capThreshold = function (db) {
		var v = Array.prototype.slice.call(db).filter(function (x) { return isFinite(x); }).sort(function (x, y) { return x - y; }); if (!v.length) return -45;
		var lo = v[Math.floor(v.length * 0.15)], hi = v[Math.min(v.length - 1, Math.floor(v.length * 0.98))];
		return Math.max(-55, lo + Math.max(10, 0.3 * (hi - lo)));
	};
	// Whisper sometimes stretches a word over the silence before (or after) it: trim every word to where the sound is really loud,
	// and never let one word last much longer than it takes to say (db = V.capFrames of the sound that starts at timeline time t0)
	V.capWordMax = function (w) { return Math.max(1.2, 0.6 + 0.13 * String(w).length); };
	V.capTrimWords = function (words, db, t0, thr) {
		if (thr == null) thr = V.capThreshold(db);
		var prevA = -Infinity;
		return words.map(function (x) {
			var a = x.a, b = x.b, fa = Math.max(0, Math.floor((a - t0) * 50)), fb = Math.min(db.length, Math.ceil((b - t0) * 50)), f1 = -1, f2 = -1;
			for (var f = fa; f < fb; f++) if (db[f] >= thr) { if (f1 < 0) f1 = f; f2 = f; }
			if (f1 >= 0) { a = Math.max(a, t0 + f1 / 50 - 0.04); b = Math.min(b, t0 + (f2 + 1) / 50 + 0.06); }
			else if (db.length && fb > fa) { var est = Math.min(V.capWordMax(x.w), 0.2 + 0.06 * x.w.length); a = Math.max(a, b - est); }   // never loud: keep only its end
			var mx = V.capWordMax(x.w); if (b - a > mx) a = b - mx;
			a = Math.max(a, prevA); if (b < a + 0.05) b = a + 0.05; prevA = a;
			return { w: x.w, a: Math.round(a * 1000) / 1000, b: Math.round(b * 1000) / 1000 };
		});
	};
	// group words into caption lines: at most maxChars x lines letters, a new caption after a pause, after a sentence end, or past 6 s
	V.capChunks = function (words, o) {
		o = o || {}; var max = (o.maxChars || 42) * (o.lines || 2), gap = o.gap || 0.7, out = [], cur = null;
		words.forEach(function (x, i) {
			var len = cur ? cur.txt.length + 1 + x.w.length : x.w.length, prev = i ? words[i - 1] : null;
			var brk = !cur || len > max || (prev && x.a - prev.b > gap) || x.b - cur.a > 6 || (cur.words.length >= 3 && /[.?!…]["')\]]*$/.test(prev.w));
			if (brk) { cur = { a: x.a, b: x.b, words: [], txt: "" }; out.push(cur); }
			cur.words.push(x); cur.txt = cur.txt ? cur.txt + " " + x.w : x.w; cur.b = x.b;
		});
		out.forEach(function (c, i) { var nx = out[i + 1]; c.b = Math.min(nx ? nx.a : Infinity, c.b + (o.hold == null ? 0.6 : o.hold)); c.w = c.words.map(function (x) { return [x.w, Math.round((x.a - c.a) * 1000) / 1000, Math.round((x.b - c.a) * 1000) / 1000]; }); delete c.words; });
		return out;
	};
	// which word is being spoken lt seconds into the clip (-1 before the first); a word stays lit until the next one starts
	V.capActive = function (w, lt) { var k = -1; for (var i = 0; i < w.length; i++) { if (w[i][1] <= lt + 1e-6) k = i; else break; } return k; };
	// new text typed for a caption: same number of words keeps their times, otherwise they are spread over the same span by length
	V.capRetime = function (cap, text, dur) {
		var ws = String(text || "").split(/\s+/).filter(Boolean), old = cap.w || [];
		if (ws.length === old.length) { cap.w = old.map(function (x, i) { return [ws[i], x[1], x[2]]; }); return cap; }
		var a = old.length ? old[0][1] : 0, b = old.length ? old[old.length - 1][2] : dur || ws.length * 0.35, tot = 0;
		ws.forEach(function (w) { tot += w.length + 1; });
		var t = a; cap.w = ws.map(function (w) { var d = (b - a) * (w.length + 1) / (tot || 1), r = [w, Math.round(t * 1000) / 1000, Math.round((t + d) * 1000) / 1000]; t += d; return r; });
		return cap;
	};
	// a piece of a caption cut at piece-start t0 keeps only its own words, shifted to the piece
	V.capCut = function (c, piece, t0) {
		var cap = piece && piece.text && piece.text.cap; if (!cap) return;
		var off = t0 - c.start, d = V.dur(piece);
		cap.w = (c.text.cap.w || []).filter(function (x) { return x[1] >= off - 1e-6 && x[1] < off + d - 1e-6; }).map(function (x) { return [x[0], Math.round((x[1] - off) * 1000) / 1000, Math.round((x[2] - off) * 1000) / 1000]; });
		piece.text.s = cap.w.map(function (x) { return x[0]; }).join(" ") || piece.text.s;
	};
	// dark or white letters, whichever reads better on colour hex
	V.capInk = function (hex) { var m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return "#000"; var n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, bl = n & 255; return 0.299 * r + 0.587 * g + 0.114 * bl > 150 ? "#111111" : "#ffffff"; };
	/* ---------- free music and sound effects (Openverse: music = its 'music' category (Jamendo), sound effects = Freesound, which has no category there) ---------- */
	// only licences that allow using it in a video, also one with ads: CC0, public domain, CC BY, CC BY-SA (BY = give credit)
	V.MUSIC_LIC = "cc0,pdm,by,by-sa";
	V.MUSIC_CATS = {
		music: [["background", "Background"], ["calm ambient", "Calm"], ["happy upbeat", "Happy"], ["cinematic epic", "Cinematic"], ["piano", "Piano"], ["acoustic guitar", "Acoustic"], ["lofi chill", "Lo-fi"], ["electronic", "Electronic"], ["hip hop beat", "Hip hop"], ["rock", "Rock"], ["jazz", "Jazz"], ["classical", "Classical"], ["corporate", "Corporate"], ["sad emotional", "Sad"], ["suspense dark", "Suspense"], ["funny comedy", "Funny"], ["kids children", "Kids"], ["christmas", "Christmas"]],
		sound_effect: [["whoosh", "Whoosh"], ["click", "Click"], ["pop", "Pop"], ["ding notification", "Ding"], ["applause", "Applause"], ["laugh", "Laugh"], ["typing keyboard", "Typing"], ["camera shutter", "Camera"], ["swoosh transition", "Transition"], ["drum roll", "Drum roll"], ["explosion", "Boom"], ["footsteps", "Footsteps"], ["door", "Door"], ["rain", "Rain"], ["birds nature", "Nature"], ["crowd", "Crowd"], ["bell", "Bell"], ["error buzzer", "Buzzer"]]
	};
	V.MUSIC_CATS.image = [["background", "Backgrounds"], ["nature landscape", "Nature"], ["city", "City"], ["sky clouds", "Sky"], ["space stars", "Space"], ["ocean sea", "Sea"], ["mountain", "Mountains"], ["forest", "Forest"], ["animal", "Animals"], ["food", "Food"], ["computer technology", "Tech"], ["science", "Science"], ["book", "Books"], ["texture", "Textures"], ["vintage", "Vintage"], ["map", "Maps"]];
	V.MUSIC_LENS = [["", "Any length"], ["shortest", "Under 30 s"], ["short", "30 s to 2 min"], ["medium", "2 to 10 min"], ["long", "Over 10 min"]];
	V.musicUrl = function (o) {
		var q = ["q=" + encodeURIComponent(String(o.q || "").trim().slice(0, 200) || "background"), "license=" + V.MUSIC_LIC, o.kind === "sound_effect" ? "source=freesound" : "category=music", "page_size=" + (o.size || 20), "page=" + (o.page || 1)];
		if (o.len) q.push("length=" + encodeURIComponent(o.len));
		return "https://api.openverse.org/v1/audio/?" + q.join("&");
	};
	// one Openverse result -> what the list shows (null when it can't be used: no file, or a licence we don't offer)
	V.musicItem = function (r) {
		if (!r || !r.url || !/^https:\/\//.test(r.url) || ["cc0", "pdm", "by", "by-sa"].indexOf(String(r.license || "").toLowerCase()) < 0) return null;
		var lic = String(r.license).toLowerCase(), name = lic === "cc0" ? "CC0" : lic === "pdm" ? "Public domain" : "CC " + lic.toUpperCase() + (r.license_version ? " " + r.license_version : "");
		var by = r.creator ? String(r.creator) : "", title = String(r.title || "Untitled").slice(0, 120);
		return { id: String(r.id), title: title, by: by, dur: r.duration ? r.duration / 1000 : 0, url: r.url, page: r.foreign_landing_url || "", src: r.source || r.provider || "", lic: lic, licName: name, needsCredit: lic === "by" || lic === "by-sa", genres: (r.genres || []).slice(0, 3),
			credit: "\u201C" + title + "\u201D" + (by ? " by " + by : "") + " (" + name + (r.license_url ? ", " + r.license_url : "") + ")" + (r.foreign_landing_url ? " " + r.foreign_landing_url : "") };
	};
	V.creditsText = function (p) {
		var all = (p.credits || []), films = all.filter(function (x) { return x.k === "film"; }), c = all.filter(function (x) { return x.k !== "film"; });
		var ft = films.length ? "Old footage:\n" + films.map(function (x) { return x.text; }).join("\n") : ""; if (!c.length) return ft;
		var pics = c.filter(function (x) { return x.k === "image"; }).length, head = !pics ? "Music and sounds:" : pics === c.length ? "Pictures:" : "Music, sounds and pictures:";
		return head + "\n" + c.map(function (x) { return x.text; }).join("\n") + (ft ? "\n\n" + ft : "");
	};
	/* ---------- ASCII art look (drawn by /main_js/ascii-art.js = MESAscii in the compositor, so preview = export) ---------- */
	V.ASCII_SETS = [["standard", "Standard"], ["detailed", "Detailed"], ["blocks", "Blocks"], ["simple", "Simple"], ["dots", "Dots"], ["binary", "Binary 0 1"]];
	V.ASCII_COLORS = [["mono", "White"], ["color", "Colour"], ["green", "Green"], ["amber", "Amber"]];
	V.asciiOf = function (c) {
		var a = c && c.ascii; if (!a || !a.on) return null;
		var set = V.ASCII_SETS.some(function (q) { return q[0] === a.set; }) ? a.set : "standard", col = V.ASCII_COLORS.some(function (q) { return q[0] === a.color; }) ? a.color : "mono";
		return { on: true, cols: V.clamp(Math.round(+a.cols || 100), 20, 300), set: set, color: col, invert: !!a.invert, scan: !!a.scan };
	};
	// the options MESAscii.render takes for a w x h picture (rows from the picture's shape: letters are about twice as tall as wide)
	V.asciiOpt = function (a, w, h) { return { cols: a.cols, rows: Math.max(2, Math.round(a.cols * (h / Math.max(1, w)) / 2)), set: a.set, color: a.color, invert: a.invert, scanlines: a.scan }; };
	/* ---------- 3D parallax look of a picture clip (fake 3D: AI depth cards + a camera move over the clip's length), drawn by
	   /parallax/js/parallax-engine.js (MESParallax) in the compositor, so preview = export ---------- */
	V.PX_PRESETS = [["push", "Push in"], ["pull", "Pull out"], ["slide", "Slide sideways"], ["rise", "Rise up"], ["orbit", "Swing round"], ["sway", "Gentle sway"], ["vertigo", "Vertigo zoom"], ["diag", "Drift across"]];
	V.pxOf = function (c) {
		var a = c && c.px; if (!a || !a.on) return null;
		var pre = V.PX_PRESETS.some(function (q) { return q[0] === a.preset; }) ? a.preset : "push";
		var o = { on: true, preset: pre, amt: V.clamp(isFinite(+a.amt) ? +a.amt : 1, 0.1, 3), dir: a.dir < 0 ? -1 : 1, loop: !!a.loop, mode: a.mode === "bend" ? "bend" : "split", n: V.clamp(Math.round(+a.n || 4), 2, 6), ratio: V.clamp(+a.ratio || 5, 1.5, 20) };
		var k = a.own ? V.pxKeys(a.keys) : null; if (k) { o.own = true; o.keys = k; }
		return o;
	};
	/* the look's own camera keyframes (c.px.own + c.px.keys): u = 0..1 through the clip, x / y / z in the engine's scene (farthest card 20 away,
	   down -Z), yaw / pitch / fov in degrees. Cleaned + sorted; fewer than two different times = null (the preset is used). */
	V.PX_EASE = ["smooth", "linear", "in", "out"];
	V.pxKeys = function (L) {
		if (!Array.isArray(L)) return null;
		var num = function (v, d, lo, hi) { v = +v; return V.clamp(isFinite(v) ? v : d, lo, hi); };
		var o = L.filter(function (k) { return k && typeof k === "object"; }).slice(0, 50).map(function (k) {
			return { u: num(k.u, 0, 0, 1), x: num(k.x, 0, -1e3, 1e3), y: num(k.y, 0, -1e3, 1e3), z: num(k.z, 0, -1e3, 1e3), yaw: num(k.yaw, 0, -360, 360), pitch: num(k.pitch, 0, -89, 89), fov: num(k.fov, 50, 10, 120), ease: V.PX_EASE.indexOf(k.ease) >= 0 ? k.ease : "smooth" };
		}).sort(function (a, b) { return a.u - b.u; });
		return o.length >= 2 && o[o.length - 1].u > o[0].u ? o : null;
	};
	// the key a prepared picture is kept under (changing cards / depth / mode prepares it again; the camera move does not)
	V.pxKey = function (mediaId, a) { return mediaId + "|" + a.mode + "|" + (a.mode === "bend" ? 0 : a.n) + "|" + a.ratio; };
	// search the captions' words (case and accents ignored); empty = every caption. -> [{id, t (jump here), s, hl: [[from, to], ...] in s}]
	function fold(s) { var out = "", map = []; for (var i = 0; i < s.length; i++) { var f = s[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); for (var k = 0; k < f.length; k++) { out += f[k]; map.push(i); } } return { s: out, map: map }; }
	V.capSearch = function (p, q) {
		var L = V.capList(p), qq = fold(String(q || "").trim().replace(/\s+/g, " ")).s, out = [];
		L.forEach(function (c) {
			var s = c.text.s || "", w = c.text.cap.w || [];
			if (!qq) { out.push({ id: c.id, t: c.start, s: s, hl: [] }); return; }
			var F = fold(s), at = 0, hits = [];
			while ((at = F.s.indexOf(qq, at)) >= 0) { hits.push([F.map[at], F.map[at + qq.length - 1] + 1]); at += qq.length; }
			var same = w.length === s.split(/\s+/).filter(Boolean).length;
			hits.forEach(function (h) {   // one result per place it is said, each with that word's own time
				var pre = s.slice(0, h[0]), k = pre.split(/\s+/).filter(Boolean).length - (/\S$/.test(pre) ? 1 : 0);
				out.push({ id: c.id, t: c.start + (same && w[k] ? w[k][1] : V.dur(c) * h[0] / Math.max(1, s.length)), s: s, hl: [h] });
			});
		});
		return out;
	};
	V.isCap = function (c) { return !!(c && c.type === "text" && c.text && c.text.cap); };
	// subtitle files
	function srtTime(t, dot) { t = Math.max(0, t); var ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, f = ms % 1000; return pad2(h) + ":" + pad2(m) + ":" + pad2(s) + (dot ? "." : ",") + String(1000 + f).slice(1); }
	V.capList = function (p) { return p.clips.filter(V.isCap).sort(function (a, b) { return a.start - b.start; }); };
	// every caption as it plays on the timeline: the ones inside groups too, at their timeline time and cut to where their group shows
	V.capCues = function (p) {
		return V.flat(p).clips.filter(V.isCap).map(function (c) {
			var a = c._w1 != null ? Math.max(c.start, c._w0) : c.start, b = c._w1 != null ? Math.min(V.end(c), c._w1) : V.end(c);
			return { s: a, e: b, text: c.text.s };
		}).filter(function (q) { return q.e > q.s + 1e-3; }).sort(function (x, y) { return x.s - y.s; });
	};
	V.toSRT = function (p) { return V.capCues(p).map(function (q, i) { return (i + 1) + "\n" + srtTime(q.s) + " --> " + srtTime(q.e) + "\n" + q.text + "\n"; }).join("\n"); };
	V.toVTT = function (p) { return "WEBVTT\n\n" + V.capCues(p).map(function (q) { return srtTime(q.s, true) + " --> " + srtTime(q.e, true) + "\n" + q.text + "\n"; }).join("\n"); };
	// SRT / VTT text -> [{a, b, s}]
	V.parseSubs = function (txt) {
		var out = [], re = /(\d+:)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+:)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g, m;
		function sec(h, mi, s, f) { return (h ? parseInt(h, 10) : 0) * 3600 + (+mi) * 60 + (+s) + (+(f + "00").slice(0, 3)) / 1000; }
		var t = String(txt || "").replace(/\r/g, "");
		while ((m = re.exec(t))) { var s = m[9].replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, "").trim(); if (s) out.push({ a: sec(m[1], m[2], m[3], m[4]), b: sec(m[5], m[6], m[7], m[8]), s: s }); }
		return out;
	};
	// the text a title shows at time t (its own text, or the timer's time)
	V.titleStr = function (c, t) {
		var T = c.text || V.TEXT_DEFAULT, tm = T.tm, cap = T.cap;
		if (cap && cap.w && cap.w.length && (cap.style === "reveal" || cap.style === "word")) {
			var k = V.capActive(cap.w, t - c.start); if (k < 0) return "";
			return cap.style === "word" ? cap.w[k][0] : cap.w.slice(0, k + 1).map(function (x) { return x[0]; }).join(" ");
		}
		if (!tm) return T.s;
		var v = V.timerValue(c, t), down = tm.mode === "down";
		if (down && v <= 1e-9 && tm.end) return tm.end;
		var top = down ? V.timerStart(c) : V.timerStart(c) + V.dur(c) * (tm.rate || 1);
		return (tm.pre || "") + V.fmtTimer(v, tm.fmt, tm.dec, down, top >= 3600) + (tm.suf || "");
	};
	// wrap: box width for automatic line breaks as a share of the frame width at scale 1 (0 = only your own line breaks); ls = letter spacing in em; lh = line height (x the text size)
	V.newProject = function (o) {
		o = o || {};
		return { v: 1, name: o.name || "Untitled video", w: o.w || 1920, h: o.h || 1080, fps: o.fps || 30, bg: "#000000",
			tracks: [{ id: "v1", kind: "v", name: "Layer 3" }, { id: "v2", kind: "v", name: "Layer 2" }, { id: "a1", kind: "v", name: "Layer 1" }], clips: [], marks: { in: null, out: null } };
	};
	V.clipDefaults = function (c) {
		var d = { speed: 1, vol: 1, mute: false, fin: 0, fout: 0, xin: 0, x: 0.5, y: 0.5, scale: 1, op: 1, crop: { l: 0, t: 0, r: 0, b: 0 }, rot: 0, anims: null, clean: null, lufs: null, link: null, noAudio: false, afx: null };
		for (var k in d) if (c[k] == null) c[k] = typeof d[k] === "object" && d[k] ? JSON.parse(JSON.stringify(d[k])) : d[k];
		if (c.type === "text") { c.text = Object.assign({}, V.TEXT_DEFAULT, c.text || {}); if (c.text.tm) c.text.tm = Object.assign({}, V.TIMER_DEFAULT, c.text.tm); if (c.text.cap) c.text.cap = Object.assign({}, V.CAP_DEFAULT, c.text.cap); }
		if (c.type === "shape") { c.shape = Object.assign({}, V.SHAPE_DEFAULT, c.shape || {}); if (c.shape.k === "bg") { if (shaders()) c.shape.look = shaders().clean(c.shape.look); c.shape.off = isFinite(+c.shape.off) ? +c.shape.off : 0; } }
		if (c.type === "group") { c.speed = 1; c.name = String(c.name || "Group").slice(0, 60); c.noAudio = false; c.clean = null; c.afx = null; c.link = null; }
		c.anims = V.cleanAnims(c.anims); c.rot = isFinite(+c.rot) ? +c.rot : 0;
		return c;
	};
	// how video clips show on the timeline: the pictures with the sound drawn over their lower part (default), the old thin sound strip
	// under the pictures, pictures only, or the sound big over faint pictures (like Camtasia). Global default + per-layer override (track.vw)
	V.VLOOKS = { ov: "Pictures with the sound over them", strip: "Pictures + thin sound strip", pics: "Pictures only", snd: "Sound only (big waveform)" };
	function normTracks(list, fallback) {
		if (!Array.isArray(list) || !list.length) return fallback;
		var out = list.filter(function (t) { return t && t.id && (t.kind === "v" || t.kind === "a"); }).map(function (t) { var o = { id: String(t.id), kind: "v", name: String(t.name || "Layer").slice(0, 40), mute: !!t.mute, hide: !!t.hide, lock: !!t.lock, mag: !!t.mag }; if (isFinite(t.h) && t.h > 0) o.h = V.clamp(Math.round(t.h), V.ROW_MIN, V.ROW_MAX); if (V.VLOOKS[t.vw]) o.vw = t.vw; if (isFinite(t.wh) && t.wh >= 10 && t.wh <= 100) o.wh = Math.round(t.wh); return o; });
		if (!out.length) return fallback;
		var nT = out.length; out.forEach(function (t, i) { if (/^(Video|Audio|Track) \d+$/.test(t.name)) t.name = "Layer " + (nT - i); });
		return out;
	}
	function normClips(list, tracks, depth) {
		var ids = {}; tracks.forEach(function (t) { ids[t.id] = t; });
		return (Array.isArray(list) ? list : []).filter(function (c) { return c && c.id && ids[c.track] && isFinite(c.start) && isFinite(c.in) && isFinite(c.out) && c.out > c.in && (c.type !== "group" || (c.sub && typeof c.sub === "object" && depth < 8)); }).map(function (c) {
			var d = V.clipDefaults(JSON.parse(JSON.stringify(c)));
			if (d.type === "group") d.sub = normSub(d.sub, depth + 1);
			return d;
		});
	}
	function normSub(s, depth) {
		var tracks = normTracks(s.tracks, [{ id: "v1", kind: "v", name: "Layer 1" }]);
		return { tracks: tracks, clips: normClips(s.clips, tracks, depth), marks: { in: s.marks && isFinite(s.marks.in) ? s.marks.in : null, out: s.marks && isFinite(s.marks.out) ? s.marks.out : null } };
	}
	// a project read from a file / storage: fill in defaults, drop clips whose track is gone, keep numbers sane
	V.normalize = function (p) {
		if (!p || typeof p !== "object") throw new Error("Not a project.");
		var q = V.newProject(p);
		q.name = String(p.name || q.name).slice(0, 120); q.bg = /^#[0-9a-f]{6}$/i.test(p.bg || "") ? p.bg : "#000000";
		q.w = V.clamp(Math.round(+p.w || 1920), 16, 7680) & ~1; q.h = V.clamp(Math.round(+p.h || 1080), 16, 4320) & ~1; q.fps = V.clamp(+p.fps || 30, 1, 120);
		// every track is a "layer" that can hold anything (video, pictures, titles, sound); old video / audio tracks keep their order,
		// and their default names ("Video 2", "Audio 1") become "Layer N", counted from the bottom like Camtasia
		q.tracks = normTracks(p.tracks, q.tracks);
		q.clips = normClips(p.clips, q.tracks, 0);
		q.marks = { in: p.marks && isFinite(p.marks.in) ? p.marks.in : null, out: p.marks && isFinite(p.marks.out) ? p.marks.out : null };
		var secs = V.cleanSecMap(p.sc); if (secs) q.sc = secs;
		q.credits = (Array.isArray(p.credits) ? p.credits : []).filter(function (c) { return c && c.id && c.text; }).slice(0, 500).map(function (c) { return { id: String(c.id).slice(0, 80), text: String(c.text).slice(0, 600), lic: String(c.lic || "").slice(0, 20), k: c.k === "image" ? "image" : "audio" }; });
		// groups of the older kind (clips tagged c.grp that stayed on their own layers) become real groups: one clip on one layer
		var old = {}; q.clips.forEach(function (c) { if (c.grp) (old[c.grp] = old[c.grp] || []).push(c.id); });
		Object.keys(old).forEach(function (k) { if (old[k].length > 1) V.makeGroup(q, old[k], V.uid("g"), V.groupName(q)); });
		V.allClips(q).forEach(function (c) { if (c.grp) c.grp = null; });
		return q;
	};
	V.ROW_MIN = 28; V.ROW_MAX = 420; V.ROW_DEFAULT = { v: 62, a: 84 };
	// default height: taller when the layer holds only sound (room for the waveform); p optional
	V.soundOnly = function (p, tr) { if (!p || !tr) return false; var any = false; for (var i = 0; i < p.clips.length; i++) { var c = p.clips[i]; if (c.track !== tr.id) continue; if (c.type !== "audio") return false; any = true; } return any; };
	V.rowH = function (tr, p) { return tr && tr.h ? V.clamp(tr.h, V.ROW_MIN, V.ROW_MAX) : V.ROW_DEFAULT[tr && (tr.kind === "a" || V.soundOnly(p, tr)) ? "a" : "v"]; };
	V.track = function (p, id) { for (var j = 0; j < p.tracks.length; j++) if (p.tracks[j].id === id) return p.tracks[j]; return null; };
	V.clip = function (p, id) { for (var j = 0; j < p.clips.length; j++) if (p.clips[j].id === id) return p.clips[j]; return null; };
	V.kindFor = function () { return "v"; };   // layers hold anything: one kind for every clip

	/* ---------- clip timing ---------- */
	V.dur = function (c) { return (c.out - c.in) / (c.speed || 1); };
	V.end = function (c) { return c.start + V.dur(c); };
	V.srcAt = function (c, t) { return c.in + (t - c.start) * (c.speed || 1); };   // source time shown at timeline time t (before start = cross-fade pre-roll)
	V.timeAtSrc = function (c, s) { return c.start + (s - c.in) / (c.speed || 1); };
	// where in its file a clip begins and ends (the "source times"), e.g. after splitting a long recording into parts
	V.hasSource = function (c) { return !!c && (c.type === "video" || c.type === "audio"); };
	V.srcText = function (c, fps) { return V.tc(c.in, fps) + " \u2013 " + V.tc(c.out, fps); };
	// media folder (a folder inside OneDrive / Dropbox / Google Drive / iCloud that its desktop app syncs): which media files are in it
	V.MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|mpg|mpeg|ts|mts|m2ts|3gp|ogv|trec|mp3|wav|m4a|aac|ogg|oga|opus|flac|wma|aif|aiff|png|jpe?g|gif|webp|bmp|avif|heic)$/i;
	V.folderIndex = function (files) {   // [{name, size, path}] -> {n: count, by: {lower-case name: [entries]}}
		var by = {}; (files || []).forEach(function (f) { var k = String(f.name || "").toLowerCase(); (by[k] = by[k] || []).push(f); });
		return { n: (files || []).length, by: by };
	};
	// "in" = the same file is in the folder (same name and size, or the original of a converted file); "differs" = a file of that
	// name with another size; "out" = not in the folder; "found" = missing here but in the folder (can be relinked)
	V.mediaPlace = function (m, idx) {
		if (!idx || !m || m.kind === "text") return { s: "none" };
		var a = idx.by[String(m.name || "").toLowerCase()] || [], o = m.origName ? idx.by[String(m.origName).toLowerCase()] || [] : [];
		if (m.state === "missing") { var hit = a.concat(o).filter(function (e) { return !m.size || e.size === m.size; })[0] || o[0] || a[0]; return hit ? { s: "found", e: hit } : { s: "out" }; }
		var same = a.filter(function (e) { return e.size === m.size; })[0] || o[0];
		if (same) return { s: "in", e: same };
		if (a.length) return { s: "differs", e: a[0] };
		return { s: "out" };
	};
	V.mediaSyncSummary = function (bin, idx) {
		var r = { in: 0, out: [], differs: [], found: [], total: 0 };
		(bin || []).forEach(function (m) { var pl = V.mediaPlace(m, idx); if (pl.s === "none") return; r.total++; if (pl.s === "in") r.in++; else r[pl.s].push(m); });
		return r;
	};
	V.sourceList = function (p, nameOf) {   // one line per video / sound clip, in timeline order: "name: 1:23;10 - 4:56;00 (length 3:33;00)"
		return p.clips.filter(V.hasSource).slice().sort(function (a, b) { return a.start - b.start || String(a.track).localeCompare(String(b.track)); }).map(function (c) {
			return (nameOf ? nameOf(c) + ": " : "") + V.srcText(c, p.fps) + " (at " + V.tc(c.start, p.fps) + " on the timeline, length " + V.tc(c.out - c.in, p.fps) + ")";
		});
	};
	// layers with no clips on them; at least one layer of each kind (picture "v" / sound "a") is always kept
	V.emptyTracks = function (p) {
		var used = {}; p.clips.forEach(function (c) { used[c.track] = 1; });
		var out = [];
		["v", "a"].forEach(function (k) {
			var all = p.tracks.filter(function (t) { return t.kind === k; }), empty = all.filter(function (t) { return !used[t.id]; });
			if (empty.length && empty.length === all.length) empty = empty.slice(1);
			out = out.concat(empty);
		});
		return out;
	};
	V.removeEmptyTracks = function (p) {
		var gone = V.emptyTracks(p), ids = {}; gone.forEach(function (t) { ids[t.id] = 1; });
		if (gone.length) p.tracks = p.tracks.filter(function (t) { return !ids[t.id]; });
		return gone.length;
	};
	V.onTrack = function (p, trackId, ignore) {
		return p.clips.filter(function (c) { return c.track === trackId && !(ignore && ignore[c.id]); }).sort(function (a, b) { return a.start - b.start; });
	};
	V.duration = function (p) { var d = 0; p.clips.forEach(function (c) { d = Math.max(d, V.end(c)); }); return d; };
	// can [start, start + dur) go on the track without touching another clip?
	V.canPlace = function (p, trackId, start, dur, ignore) {
		if (start < -EPS) return false;
		var cs = V.onTrack(p, trackId, ignore);
		for (var j = 0; j < cs.length; j++) if (start < V.end(cs[j]) - 1e-4 && start + dur > cs[j].start + 1e-4) return false;
		return true;
	};
	// the free start nearest to "want" where a clip of this length fits (null when the track has no such gap... it always has one after the last clip)
	V.fitOnTrack = function (p, trackId, want, dur, ignore) {
		var cs = V.onTrack(p, trackId, ignore), gaps = [], prev = 0, best = null, bd = Infinity;
		cs.forEach(function (c) { gaps.push([prev, c.start]); prev = Math.max(prev, V.end(c)); });
		gaps.push([prev, Infinity]);
		gaps.forEach(function (g) {
			if (g[1] - g[0] < dur - 1e-4) return;
			var s = V.clamp(want, g[0], g[1] - dur), d = Math.abs(s - want);
			if (d < bd) { bd = d; best = s; }
		});
		return best;
	};
	// snap t to the nearest point within tol; -> { t, snapped, point }
	V.snap = function (t, points, tol) {
		var best = null, bd = tol;
		for (var j = 0; j < points.length; j++) { var d = Math.abs(points[j] - t); if (d <= bd) { bd = d; best = points[j]; } }
		return best == null ? { t: t, snapped: false } : { t: best, snapped: true, point: best };
	};
	V.snapPoints = function (p, ignore, extra) {
		var pts = [0];
		p.clips.forEach(function (c) { if (ignore && ignore[c.id]) return; pts.push(c.start, V.end(c)); });
		if (p.marks) { if (p.marks.in != null) pts.push(p.marks.in); if (p.marks.out != null) pts.push(p.marks.out); }
		return pts.concat(extra || []);
	};
	// cut a clip in two at timeline time t: -> [left, right] (new objects, right gets newId) or null when t is not inside (min 1 frame each side)
	V.split = function (c, t, newId, minDur) {
		minDur = minDur || 1 / 60;
		if (t <= c.start + minDur || t >= V.end(c) - minDur) return null;
		var s = V.srcAt(c, t), L = JSON.parse(JSON.stringify(c)), R = JSON.parse(JSON.stringify(c));
		L.out = s; R.id = newId; R.in = s; R.start = t;
		if (V.isGfx(c) || c.type === "image") { L.in = 0; L.out = s - c.in; R.in = 0; R.out = c.out - s; }
		L.fout = 0; L.fin = Math.min(c.fin || 0, V.dur(L)); R.fin = 0; R.xin = 0; R.fout = Math.min(c.fout || 0, V.dur(R));
		if (c.anims && c.anims.length) { var sa = V.splitAnims(c, t - c.start); L.anims = sa.left; V.setBase(R, sa.base); R.anims = sa.right; }
		if (V.isBg(c)) R.shape.off = V.bgTime(c, t);
		V.timerCut(c, L, c.start); V.timerCut(c, R, t); V.capCut(c, L, c.start); V.capCut(c, R, t);
		return [L, R];
	};
	// drag an edge: edge "l" moves the start (and the in point), "r" the end. t = wanted timeline time of that edge.
	// lim = { mediaDur (Infinity for stills / titles), lo, hi (neighbours on the track), minDur }
	V.trim = function (c, edge, t, lim) {
		var sp = c.speed || 1, min = lim.minDur || 1 / 30, still = !(lim.mediaDur < Infinity), o = { start: c.start, in: c.in, out: c.out };
		if (edge === "l" && lim.mag) {
			// magnetic track (Camtasia): the clip keeps its place and its left edge brings back (or hides) the start of its media; the
			// track is packed afterwards, so the clips after it move along. t = where the pointer asks the edge to be.
			var grow = c.start - t;
			if (still) o.out = Math.max(min * sp, c.out + grow * sp);
			else o.in = V.clamp(c.in - grow * sp, 0, c.out - min * sp);
			if (c.anims && c.anims.length) o.anims = V.shiftAnims(c.anims, still ? (o.out - c.out) / sp : (c.in - o.in) / sp);
			return o;
		}
		if (edge === "l") {
			var endT = V.end(c), lo = Math.max(lim.lo != null ? lim.lo : 0, still ? -Infinity : c.start - c.in / sp, 0);
			var s = V.clamp(t, lo, endT - min);
			if (still) { o.start = s; o.in = 0; o.out = (endT - s) * sp; }
			else { o.in = c.in + (s - c.start) * sp; o.start = s; }
		} else {
			var hi = Math.min(lim.hi != null ? lim.hi : Infinity, still ? Infinity : c.start + (lim.mediaDur - c.in) / sp);
			var e = V.clamp(t, c.start + min, hi);
			o.out = c.in + (e - c.start) * sp;
		}
		// animations keep their place on the timeline (they belong to the picture), so a left trim shifts them inside the clip
		if (c.anims && c.anims.length) o.anims = V.shiftAnims(c.anims, c.start - o.start);
		return o;
	};
	// remove clips; ripple = move the later clips of the same track left by the removed length
	V.removeClips = function (p, ids, ripple) {
		var del = {}; ids.forEach(function (i) { del[i] = 1; });
		var gone = p.clips.filter(function (c) { return del[c.id]; });
		p.clips = p.clips.filter(function (c) { return !del[c.id]; });
		if (ripple) gone.sort(function (a, b) { return b.start - a.start; }).forEach(function (g) {
			var d = V.dur(g), e = g.start + d;
			p.clips.forEach(function (c) { if (c.track === g.track && c.start >= e - 1e-4) c.start = Math.max(0, c.start - d); });
		});
		return p;
	};
	// cut the range [a, b) out of every unlocked track and close the gap (Camtasia's "ripple delete selection")
	V.removeRange = function (p, a, b, newId) {
		if (!(b > a)) return p;
		var locked = {}; p.tracks.forEach(function (t) { if (t.lock) locked[t.id] = 1; });
		var out = [];
		p.clips.forEach(function (c) {
			if (locked[c.track]) { out.push(c); return; }
			var s = c.start, e = V.end(c);
			if (e <= a + 1e-6) { out.push(c); return; }
			if (s >= b - 1e-6) { c.start = s - (b - a); out.push(c); return; }
			if (s < a) { var L = JSON.parse(JSON.stringify(c)); L.out = V.srcAt(c, a); L.fout = 0; if (V.isGfx(c) || c.type === "image") { L.in = 0; L.out = (a - s) * (c.speed || 1); } if (c.anims && c.anims.length) L.anims = V.splitAnims(c, a - s).left; V.timerCut(c, L, s); V.capCut(c, L, s); out.push(L); }
			if (e > b) { var R = JSON.parse(JSON.stringify(c)); R.id = newId ? newId() : c.id + "r"; R.in = V.srcAt(c, b); R.start = a; R.fin = 0; R.xin = 0; if (V.isBg(c) && s < a) R.shape.off = V.bgTime(c, a); if (V.isGfx(c) || c.type === "image") { R.in = 0; R.out = (e - b) * (c.speed || 1); } if (s >= a) R.id = c.id; if (c.anims && c.anims.length) { var sr = V.splitAnims(c, b - s); V.setBase(R, sr.base); R.anims = sr.right; } V.timerCut(c, R, b); V.capCut(c, R, b); out.push(R); }
		});
		p.clips = out;
		return p;
	};
	// the clip right after c on its track when they touch (for cross-fades)
	V.nextTouching = function (p, c) {
		var e = V.end(c), cs = V.onTrack(p, c.track);
		for (var j = 0; j < cs.length; j++) if (cs[j] !== c && Math.abs(cs[j].start - e) < 2e-3) return cs[j];
		return null;
	};
	V.prevTouching = function (p, c) {
		var cs = V.onTrack(p, c.track);
		for (var j = 0; j < cs.length; j++) if (cs[j] !== c && Math.abs(V.end(cs[j]) - c.start) < 2e-3) return cs[j];
		return null;
	};

	/* ---------- what shows and what sounds at time t ---------- */
	// fade-in / fade-out / cross-fade envelope of a clip at timeline time t (0..1). Cross-fade: the clip starts showing xin seconds early
	// (its pre-roll) over the clip before it, fading in; the clip before keeps going to its end underneath.
	V.envelope = function (c, t) {
		if (c._w1 != null && (t < c._w0 - EPS || t >= c._w1 - EPS)) return 0;   // a clip inside a group shows only where the group does
		var s = c.start, e = V.end(c), g = 1;
		if (c.xin > 0 && t < s) g *= V.clamp((t - (s - c.xin)) / c.xin, 0, 1);
		else if (t < s) return 0;
		if (t >= e) return 0;
		if (c.fin > 0 && t >= s) g *= V.clamp((t - s) / c.fin, 0, 1);
		if (c.fout > 0) g *= V.clamp((e - t) / c.fout, 0, 1);
		return g;
	};
	V.active = function (c, t) { return t >= c.start - (c.xin || 0) - EPS && t < V.end(c) - EPS && (c._w1 == null || (t >= c._w0 - EPS && t < c._w1 - EPS)); };
	// visible layers at t, bottom first: [{ clip, src, alpha }]. tracks[0] is the top track.
	V.layersAt = function (p, t) {
		var out = [];
		for (var j = p.tracks.length - 1; j >= 0; j--) {
			var tr = p.tracks[j]; if (tr.hide) continue;
			var cs = V.onTrack(p, tr.id);
			for (var k = 0; k < cs.length; k++) {
				var c = cs[k]; if (c.type === "audio" || !V.active(c, t)) continue;
				var pos = V.posAt(c, t), a = V.envelope(c, t) * pos.op; if (a <= 0.001) continue;
				out.push({ clip: c, src: Math.max(0, V.srcAt(c, t)), alpha: Math.min(1, a), pos: pos });
			}
		}
		return out;
	};
	// gain of a clip's sound at t (volume x fades x cross-fades in and out); 0 when silent
	V.gainAt = function (p, c, t) {
		var tr = V.track(p, c.track); if (!tr || tr.mute || c.mute) return 0;
		if ((c.type !== "audio" && c.type !== "video") || c.noAudio) return 0;
		var g = V.envelope(c, t) * (c.vol == null ? 1 : c.vol);
		var nx = V.nextTouching(p, c);
		if (nx && nx.xin > 0) { var e = V.end(c); if (t > e - nx.xin) g *= V.clamp((e - t) / nx.xin, 0, 1); }
		if (c._g) for (var i = 0; i < c._g.length && g > 0; i++) { var q = c._g[i]; g *= V.envelope(q, t) * (q.vol == null ? 1 : q.vol); }   // the groups it is in: their fades and volume
		return g;
	};
	V.audibleAt = function (p, t, hasAudio) {
		return p.clips.filter(function (c) { return (c.type === "audio" || c.type === "video") && (!hasAudio || hasAudio(c)) && V.active(c, t) && V.gainAt(p, c, t) > 0; });
	};
	// gain for n output samples at rate starting at t0 (one value per sample)
	// extra(t) (optional) = a further gain at timeline time t (the clip's audio effects: leveler, compressor, ducking)
	V.gainCurve = function (p, c, t0, n, rate, extra) {
		var g = new Float32Array(n), step = Math.max(1, Math.floor(rate / 400));   // envelope sampled every 2.5 ms and held: smooth enough, cheap
		for (var i = 0; i < n; i += step) { var tt = t0 + i / rate, v = V.gainAt(p, c, tt); if (v > 0 && extra) v *= extra(tt); for (var k = i; k < Math.min(n, i + step); k++) g[k] = v; }
		return g;
	};

	/* ---------- audio maths ---------- */
	// add a clip's sound into out channels. buf = { start (source seconds of sample 0), rate, ch: [Float32Array] }; s0 = source time at out[i0];
	// ds = source seconds per output sample (speed / out rate); gain per output sample. Catmull-Rom interpolation.
	V.mixInto = function (out, i0, n, buf, s0, ds, gain) {
		var chs = buf.ch, len = chs[0].length;
		for (var c = 0; c < out.length; c++) {
			var src = chs[Math.min(c, chs.length - 1)], dst = out[c];
			for (var i = 0; i < n; i++) {
				var g = gain ? gain[i] : 1; if (g === 0) continue;
				var x = (s0 + i * ds - buf.start) * buf.rate, k = Math.floor(x), f = x - k;
				if (k < 0 || k >= len) continue;
				var y0 = src[k > 0 ? k - 1 : 0], y1 = src[k], y2 = src[k + 1 < len ? k + 1 : k], y3 = src[k + 2 < len ? k + 2 : len - 1];
				var v = y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
				dst[i0 + i] += v * g;
			}
		}
	};
	V.resample = function (chs, from, to) {
		if (from === to) return chs.map(function (x) { return x.slice(); });
		var n = Math.floor(chs[0].length * to / from), out = chs.map(function () { return new Float32Array(n); });
		V.mixInto(out, 0, n, { start: 0, rate: from, ch: chs }, 0, 1 / to, null);
		return out;
	};
	V.peak = function (chs) { var m = 0; chs.forEach(function (c) { for (var i = 0; i < c.length; i++) { var a = Math.abs(c[i]); if (a > m) m = a; } }); return m; };
	// soft limiter so a mix never clips: |x| <= 1
	V.limit = function (chs) { chs.forEach(function (c) { for (var i = 0; i < c.length; i++) { var x = c[i]; if (x > 0.95) c[i] = 0.95 + 0.05 * Math.tanh((x - 0.95) / 0.05); else if (x < -0.95) c[i] = -0.95 - 0.05 * Math.tanh((-x - 0.95) / 0.05); } }); };
	// biquad coefficients of ITU-R BS.1770 K-weighting at any sample rate (Brecht De Man's bilinear design: equals the standard's 48 kHz table)
	function biquad(type, fs, f0, G, Q) {
		var K = Math.tan(Math.PI * f0 / fs), a0 = 1 + K / Q + K * K;
		if (type === "shelf") {
			var Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
			return { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
		}
		return { b: [1, -2, 1], a: [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
	}
	// biquad over x; st (optional) carries the filter state between calls at st[o..o+3]
	function filt(x, f, st, o) {
		o = o || 0; var y = new Float32Array(x.length), x1 = st ? st[o] : 0, x2 = st ? st[o + 1] : 0, y1 = st ? st[o + 2] : 0, y2 = st ? st[o + 3] : 0, b = f.b, a = f.a;
		for (var i = 0; i < x.length; i++) { var v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
		if (st) { st[o] = x1; st[o + 1] = x2; st[o + 2] = y1; st[o + 3] = y2; }
		return y;
	}
	// integrated loudness in LUFS (EBU R128: 400 ms blocks, 75% overlap, -70 LUFS absolute and -10 LU relative gates). -Infinity for silence.
	// A meter so long clips can be measured window by window: push(channels) as often as needed, then result().
	V.LufsMeter = function (rate) {
		this.rate = rate; this.sh = biquad("shelf", rate, 1681.974450955533, 3.999843853973347, 0.7071752369554196); this.hp = biquad("hp", rate, 38.13547087602444, 0, 0.5003270373238773);
		this.st = []; this.q = Math.round(0.1 * rate); this.acc = 0; this.cnt = 0; this.sub = []; this.peak = 0;
	};
	V.LufsMeter.prototype.push = function (chs) {
		var n = chs[0].length, self = this;
		while (this.st.length < chs.length) this.st.push([0, 0, 0, 0, 0, 0, 0, 0]);
		var w = chs.map(function (x, c) { var s = self.st[c]; return filt(filt(x, self.sh, s, 0), self.hp, s, 4); });
		for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var k = 0; k < n; k++) { var a = x[k] < 0 ? -x[k] : x[k]; if (a > this.peak) this.peak = a; } }
		for (var i = 0; i < n; i++) {
			var e = 0; for (var c2 = 0; c2 < w.length; c2++) e += w[c2][i] * w[c2][i];
			this.acc += e; if (++this.cnt === this.q) { this.sub.push(this.acc / this.q); this.acc = 0; this.cnt = 0; }
		}
	};
	V.LufsMeter.prototype.result = function () {
		var z = [], s = this.sub; for (var j = 0; j + 4 <= s.length; j++) z.push((s[j] + s[j + 1] + s[j + 2] + s[j + 3]) / 4);
		var L = function (v) { return -0.691 + 10 * Math.log10(v); };
		var g1 = z.filter(function (v) { return L(v) > -70; }); if (!g1.length) return -Infinity;
		var m1 = g1.reduce(function (a, b) { return a + b; }, 0) / g1.length, rel = L(m1) - 10;
		var g2 = g1.filter(function (v) { return L(v) > rel; }); if (!g2.length) return -Infinity;
		return L(g2.reduce(function (a, b) { return a + b; }, 0) / g2.length);
	};
	V.lufs = function (chs, rate) { var m = new V.LufsMeter(rate); m.push(chs); return m.result(); };
	// volume (linear) that brings a clip to the target loudness without its peak going over ceilingDb
	V.normalizeGain = function (lufs, peak, target, ceilingDb) {
		if (!isFinite(lufs) || !(peak > 0)) return 1;
		var g = Math.pow(10, (target - lufs) / 20), cap = Math.pow(10, (ceilingDb == null ? -1 : ceilingDb) / 20) / peak;
		return V.clamp(Math.min(g, cap), 0.01, 16);
	};
	V.db = function (g) { return g > 0 ? 20 * Math.log10(g) : -Infinity; };
	V.fromDb = function (d) { return Math.pow(10, d / 20); };
	// planar Float32 channels -> 16-bit PCM WAV (ArrayBuffer); the preview plays noise-removed sound from it at other speeds with the pitch kept
	V.wav16 = function (ch, rate) {
		var n = ch[0].length, k = ch.length, buf = new ArrayBuffer(44 + n * k * 2), dv = new DataView(buf), i, c, o = 44;
		function str(p, s) { for (var j = 0; j < s.length; j++) dv.setUint8(p + j, s.charCodeAt(j)); }
		str(0, "RIFF"); dv.setUint32(4, 36 + n * k * 2, true); str(8, "WAVE"); str(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, k, true);
		dv.setUint32(24, rate, true); dv.setUint32(28, rate * k * 2, true); dv.setUint16(32, k * 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, n * k * 2, true);
		for (i = 0; i < n; i++) for (c = 0; c < k; c++) { var v = Math.max(-1, Math.min(1, ch[c][i])); dv.setInt16(o, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true); o += 2; }
		return buf;
	};
	// long sounds are noise-removed piece by piece: [{r0, r1 (samples read), i0, i1 (samples kept)}]; each piece starts `pre` seconds early
	// so the AI model has warmed up by the part that is kept (the same warm-up the noise remover uses between its own 10 s chunks)
	V.dnPieces = function (n, rate, pieceSec, preSec) {
		var len = Math.max(1, Math.round(pieceSec * rate)), pre = Math.max(0, Math.round((preSec || 0) * rate)), out = [];
		for (var i0 = 0; i0 < n; i0 += len) { var i1 = Math.min(n, i0 + len); out.push({ r0: Math.max(0, i0 - pre), r1: i1, i0: i0, i1: i1 }); }
		if (!out.length) out.push({ r0: 0, r1: n, i0: 0, i1: n });
		return out;
	};
	// noise-removed sound is stored as 16-bit numbers (half the space of 32-bit floats, still far below hearing)
	V.toI16 = function (x) { var y = new Int16Array(x.length); for (var i = 0; i < x.length; i++) { var v = x[i]; y[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : v < 0 ? Math.round(v * 32768) : Math.round(v * 32767); } return y; };
	V.fromI16 = function (y, out, off) { off = off || 0; for (var i = 0; i < y.length; i++) { var v = y[i]; out[off + i] = v < 0 ? v / 32768 : v / 32767; } return out; };
	// waveform: max |x| per bin -> Uint8Array (0..255)
	V.peaks = function (chs, rate, perSec) {
		var bin = Math.max(1, Math.round(rate / perSec)), n = Math.ceil(chs[0].length / bin), out = new Uint8Array(n);
		for (var b = 0; b < n; b++) { var m = 0; for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var i = b * bin, e = Math.min(x.length, i + bin); i < e; i++) { var a = x[i] < 0 ? -x[i] : x[i]; if (a > m) m = a; } } out[b] = Math.min(255, Math.round(Math.sqrt(m) * 255)); }
		return out;
	};

	/* ---------- picture ---------- */
	// where a source picture lands on the W x H frame: fitted inside (contain), scaled about its centre, centred at (x, y) as fractions; crop as fractions
	V.place = function (sw, sh, c, W, H) {
		var cr = c.crop || { l: 0, t: 0, r: 0, b: 0 }, sx = sw * cr.l, sy = sh * cr.t, cw = sw * Math.max(0.01, 1 - cr.l - cr.r), ch = sh * Math.max(0.01, 1 - cr.t - cr.b);
		var k = Math.min(W / sw, H / sh) * (c.scale == null ? 1 : c.scale), dw = cw * k, dh = ch * k;
		// the crop keeps the remaining part where it was in the uncropped picture
		var fullW = sw * k, fullH = sh * k, left = (c.x == null ? 0.5 : c.x) * W - fullW / 2 + sx * k, top = (c.y == null ? 0.5 : c.y) * H - fullH / 2 + sy * k;
		return { sx: sx, sy: sy, sw: cw, sh: ch, dx: left, dy: top, dw: dw, dh: dh };
	};
	V.hit = function (r, x, y, pad) { pad = pad || 0; return x >= r.dx - pad && x <= r.dx + r.dw + pad && y >= r.dy - pad && y <= r.dy + r.dh + pad; };
	V.EXPORT_SIZES = [["project", "Same as the project"], ["2160", "4K (2160p)"], ["1440", "1440p"], ["1080", "1080p (Full HD)"], ["720", "720p"], ["480", "480p"]];
	// export size for a preset: the short side becomes the preset, aspect kept, even numbers
	V.exportSize = function (p, preset) {
		var w = p.w, h = p.h;
		if (preset && preset !== "project") { var k = (+preset) / Math.min(w, h); w = w * k; h = h * k; }
		return { w: Math.max(2, Math.round(w / 2) * 2), h: Math.max(2, Math.round(h / 2) * 2) };
	};
	V.QUALITY = { high: 0.14, balanced: 0.09, small: 0.055 };   // bits per pixel per frame
	V.bitrate = function (w, h, fps, q) { var bpp = V.QUALITY[q] || V.QUALITY.balanced; return Math.round(V.clamp(w * h * Math.min(fps, 60) * bpp * (fps > 30 ? 0.75 : 1), 400e3, 80e6)); };
	V.avcCodec = function (w, h, fps) {
		var mbs = Math.ceil(w / 16) * Math.ceil(h / 16), rate = mbs * fps, lv = [[11880, 396, "15"], [40500, 1620, "1e"], [108000, 3600, "1f"], [216000, 5120, "20"], [245760, 8192, "28"], [522240, 8704, "2a"], [589824, 22080, "32"], [983040, 36864, "33"], [2073600, 36864, "34"], [4177920, 139264, "3c"], [8355840, 139264, "3d"], [16711680, 139264, "3e"]];
		for (var j = 0; j < lv.length; j++) if (rate <= lv[j][0] && mbs <= lv[j][1]) return "avc1.6400" + lv[j][2];
		return "avc1.64003e";
	};


	/* ---------- animations (Camtasia-style: each one moves the clip from where it is to new values over a stretch of time) ---------- */
	// an animation: { id, t (start, seconds after the clip's start), d (length), ease, to: {props at its end}, from: {props at its start, optional},
	// kind (the preset it came from, for its name) }. Props: x, y (centre as a share of the frame), scale, rot (degrees), op (0..1), cl ct cr cb (crop).
	// The state before the first animation is the clip's own values; after an animation its "to" values hold. "from" values only apply while it
	// runs (a slide in starts off the frame and ends where the clip is). Preview and export both draw through posAt, so they always agree.
	V.ANIM_PROPS = ["x", "y", "scale", "rot", "op", "cl", "ct", "cr", "cb"];
	V.EASES = [["inout", "Smooth (ease in and out)"], ["linear", "Linear (steady)"], ["out", "Ease out (slows down at the end)"], ["in", "Ease in (speeds up)"], ["back", "Overshoot (bounces past, then settles)"]];
	V.ease = function (name, u) {
		u = V.clamp(u, 0, 1);
		switch (name) {
			case "linear": return u;
			case "in": return u * u * u;
			case "out": return 1 - Math.pow(1 - u, 3);
			case "back": var k = 1.70158, v = u - 1; return 1 + (k + 1) * v * v * v + k * v * v;
			default: return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
		}
	};
	function num(x, d) { x = +x; return isFinite(x) ? x : d; }
	function cleanProps(o) {
		if (!o || typeof o !== "object") return null;
		var r = {}, any = false;
		V.ANIM_PROPS.forEach(function (k) {
			if (o[k] == null || !isFinite(+o[k])) return;
			var v = +o[k];
			if (k === "scale") v = V.clamp(v, 0.01, 40); else if (k === "op") v = V.clamp(v, 0, 1); else if (k.length === 2 && k[0] === "c") v = V.clamp(v, 0, 0.95); else if (k === "rot") v = V.clamp(v, -36000, 36000); else v = V.clamp(v, -20, 20);
			r[k] = v; any = true;
		});
		return any ? r : null;
	}
	// animations read from a file / storage: keep only sane ones, sorted by start
	V.cleanAnims = function (arr) {
		if (!Array.isArray(arr) || !arr.length) return null;
		var out = arr.filter(function (a) { return a && typeof a === "object"; }).map(function (a) {
			var o = { id: String(a.id || V.uid("a")).slice(0, 40), t: num(a.t, 0), d: V.clamp(num(a.d, 1), 0.02, 3600), ease: V.EASES.some(function (e) { return e[0] === a.ease; }) ? a.ease : "inout", kind: String(a.kind || "custom").slice(0, 20) };
			var to = cleanProps(a.to), from = cleanProps(a.from); if (to) o.to = to; if (from) o.from = from;
			return o;
		}).filter(function (a) { return a.to || a.from; });
		out.sort(function (x, y) { return x.t - y.t; });
		return out.length ? out : null;
	};
	// the clip's own (un-animated) values
	V.baseState = function (c) {
		var cr = c.crop || {};
		return { x: c.x == null ? 0.5 : c.x, y: c.y == null ? 0.5 : c.y, scale: c.scale == null ? 1 : c.scale, rot: c.rot || 0, op: c.op == null ? 1 : c.op, cl: cr.l || 0, ct: cr.t || 0, cr: cr.r || 0, cb: cr.b || 0 };
	};
	V.setBase = function (c, s) { c.x = s.x; c.y = s.y; c.scale = s.scale; c.rot = s.rot; c.op = s.op; c.crop = { l: s.cl, t: s.ct, r: s.cr, b: s.cb }; return c; };
	function sortedAnims(c) { return (c.anims || []).slice().sort(function (a, b) { return a.t - b.t; }); }
	function lerpState(s, a, u) {
		var f = Object.assign({}, s, a.from || {}), g = Object.assign({}, s, a.to || {}), o = {};
		V.ANIM_PROPS.forEach(function (k) { o[k] = f[k] + (g[k] - f[k]) * u; });
		return o;
	}
	// state at rel seconds after the clip's start (flat props)
	V.stateAt = function (c, rel) {
		var s = V.baseState(c), L = sortedAnims(c);
		for (var j = 0; j < L.length; j++) {
			var a = L[j];
			if (rel >= a.t + a.d - EPS) { if (a.to) s = Object.assign(s, a.to); continue; }
			if (rel < a.t) break;
			s = lerpState(s, a, V.ease(a.ease, (rel - a.t) / a.d));
		}
		return s;
	};
	// what the compositor needs at timeline time t: { x, y, scale, rot, op, crop }
	V.posAt = function (c, t) {
		var s = c.anims && c.anims.length ? V.stateAt(c, t - c.start) : V.baseState(c);
		return { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } };
	};
	// the animation running at rel (strictly inside it, more than tol from both ends), or null
	V.animRunning = function (c, rel, tol) {
		tol = tol == null ? 1e-3 : tol; var L = c.anims || [];
		for (var j = 0; j < L.length; j++) if (rel > L[j].t + tol && rel < L[j].t + L[j].d - tol) return L[j];
		return null;
	};
	// who decides prop k at rel: the last animation that has ended by then and sets k in its "to" (edit that one's end value), else the clip itself
	V.propOwner = function (c, rel, k, tol) {
		tol = tol == null ? 1e-3 : tol; var L = sortedAnims(c), own = null;
		L.forEach(function (a) { if (a.t + a.d <= rel + tol && a.to && a.to[k] != null) { if (!own || a.t + a.d >= own.t + own.d) own = a; } });
		return own;
	};
	// set prop k to v as seen at rel: on the animation that decides it there, else on the clip (moving text at an animation's end moves that keyframe)
	// the animation that ends at rel (within tol), the latest-starting one when several do
	V.animEndingAt = function (c, rel, tol) {
		tol = tol == null ? 1e-3 : tol; var best = null;
		(c.anims || []).forEach(function (a) { if (Math.abs(a.t + a.d - rel) <= tol && (!best || a.t > best.t)) best = a; });
		return best;
	};
	// with the playhead at an animation's end, a change goes into that animation's end values (adding the prop if it had none: Camtasia's
	// "move it at the end of the arrow"); elsewhere it goes to whoever decides the value there
	V.setPropAt = function (c, rel, k, v, tol) {
		var e = V.animEndingAt(c, rel, tol); if (e) { e.to = e.to || {}; e.to[k] = v; return e; }
		var a = V.propOwner(c, rel, k, tol);
		if (a) { a.to[k] = v; return a; }
		var b = V.baseState(c); b[k] = v; V.setBase(c, b); return null;
	};
	/* corner resize: the opposite corner stays where it is (centre = true: grows from the middle, both ways).
	   r = the clip's box before the drag ({dx, dy, dw, dh, rot}, turned about its own centre), ci = the corner held (0 TL, 1 TR, 2 BR, 3 BL)
	   or the middle of a side (4 left, 5 right, 6 top, 7 bottom) */
	V.CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];
	V.cornerOpp = function (ci) { return ci < 4 ? (ci + 2) % 4 : ci ^ 1; };
	V.boxCorner = function (r, ci) { var q = V.CORNERS[ci], cx = r.dx + r.dw / 2, cy = r.dy + r.dh / 2; return V.rotPt(cx + q[0] * r.dw / 2, cy + q[1] * r.dh / 2, cx, cy, r.rot || 0); };
	// the new scale for the held corner at pt (frame px). snap = { tx, ty, th }: the corner sticks to those lines (only when the box's
	// edges are level). gx / gy = the lines it ended on
	V.cornerScale = function (r, s0, ci, pt, centre, snap) {
		var A = centre ? { x: r.dx + r.dw / 2, y: r.dy + r.dh / 2 } : V.boxCorner(r, V.cornerOpp(ci)), K = V.boxCorner(r, ci), D = { x: K.x - A.x, y: K.y - A.y };
		var f = ((pt.x - A.x) * D.x + (pt.y - A.y) * D.y) / Math.max(1e-6, D.x * D.x + D.y * D.y), out = { gx: null, gy: null };
		var lo = Math.min(s0, 0.02) / s0, hi = Math.max(s0, 40) / s0; f = V.clamp(f, lo, hi);
		var q = Math.abs((r.rot || 0) % 90);
		if (snap && (q < 0.01 || q > 89.99)) {
			var best = null, tryAx = function (k, list) {
				if (Math.abs(D[k]) < 1) return;
				(list || []).forEach(function (L) { var g = (L - A[k]) / D[k], d = Math.abs(L - (A[k] + f * D[k])); if (d <= snap.th && g >= lo && g <= hi && (!best || d < best.d)) best = { d: d, f: g }; });
			};
			tryAx("x", snap.tx); tryAx("y", snap.ty);
			if (best) {
				f = best.f;
				(snap.tx || []).forEach(function (L) { if (Math.abs(L - (A.x + f * D.x)) < 0.5) out.gx = L; }); (snap.ty || []).forEach(function (L) { if (Math.abs(L - (A.y + f * D.y)) < 0.5) out.gy = L; });
			}
		}
		out.scale = Math.round(s0 * f * 1e5) / 1e5; out.f = f; return out;
	};
	// where the clip goes so the fixed point does not move: r1 = its box at the new scale, still at position p (x, y shares of the frame)
	V.cornerPlace = function (r, r1, p, ci, centre, W, H) {
		var A, B;
		if (centre) { A = { x: r.dx + r.dw / 2, y: r.dy + r.dh / 2 }; B = { x: r1.dx + r1.dw / 2, y: r1.dy + r1.dh / 2 }; }
		else { A = V.boxCorner(r, V.cornerOpp(ci)); B = V.boxCorner(r1, V.cornerOpp(ci)); }
		return { x: Math.round((p.x + (A.x - B.x) / W) * 1e6) / 1e6, y: Math.round((p.y + (A.y - B.y) / H) * 1e6) / 1e6 };
	};
	// set size and position together: the position goes to the animation that decides the size there (unless a later one decides the
	// position), so resizing after a zoom does not move the clip before the zoom
	V.setPlaceAt = function (c, rel, v, tol) {
		var a = V.setPropAt(c, rel, "scale", v.scale, tol);
		["x", "y"].forEach(function (k) {
			var o = V.propOwner(c, rel, k, tol);
			if (a && (!o || o.t + o.d < a.t + a.d)) a.to[k] = v[k]; else V.setPropAt(c, rel, k, v[k], tol);
		});
		return a;
	};
	// shift all animations by dt (seconds inside the clip)
	V.shiftAnims = function (anims, dt) { return (anims || []).map(function (a) { var o = JSON.parse(JSON.stringify(a)); o.t = Math.round((o.t + dt) * 1e6) / 1e6; return o; }); };
	// cut a clip's animations at rel: left = those starting before it, right = those still going (times from the cut; a running one keeps a
	// negative start so it carries on exactly), base = the right half's own values (everything that had ended by then)
	V.splitAnims = function (c, rel) {
		var L = sortedAnims(c), b = V.baseState(c), left = [], right = [];
		L.forEach(function (a) {
			if (a.t < rel - EPS) left.push(JSON.parse(JSON.stringify(a)));
			if (a.t + a.d <= rel + EPS) { if (a.to) Object.assign(b, a.to); }
			else { var o = JSON.parse(JSON.stringify(a)); o.t = Math.round((a.t - rel) * 1e6) / 1e6; right.push(o); }
		});
		return { left: left.length ? left : null, right: right.length ? right : null, base: b };
	};
	// zoom-n-pan: the values that make the frame show rect (frame pixels, as it looks with state s) filling the W x H frame
	V.zoomToRect = function (s, rect, W, H) {
		var z = Math.min(W / Math.max(1, rect.w), H / Math.max(1, rect.h)), rx = rect.x + rect.w / 2, ry = rect.y + rect.h / 2;
		return { x: (W / 2 + (s.x * W - rx) * z) / W, y: (H / 2 + (s.y * H - ry) * z) / H, scale: V.clamp(s.scale * z, 0.01, 40) };
	};
	// a rectangle of the frame's shape centred at (cx, cy), w wide, kept inside the frame where it fits
	V.frameRect = function (cx, cy, w, W, H) { w = V.clamp(w, 8, W); var h = w * H / W, x = V.clamp(cx - w / 2, 0, W - w), y = V.clamp(cy - h / 2, 0, H - h); return { x: x, y: y, w: w, h: h }; };
	V.ANIM_PRESETS = [
		{ id: "custom", name: "Custom", desc: "Then move it in the preview", at: "here" },
		{ id: "zoomin", name: "Zoom in", desc: "1.5× bigger", at: "here" }, { id: "zoomout", name: "Zoom out", desc: "Back to the full frame", at: "here" },
		{ id: "zoompan", name: "Zoom-n-pan", desc: "Draw a box on the preview", at: "here", rect: true },
		{ id: "autozoom", name: "Auto zoom on clicks", desc: "Zooms to each click of a screen recording", at: "here" },
		{ id: "slidein-l", name: "Slide in", desc: "From the left", at: "start" }, { id: "slidein-r", name: "Slide in", desc: "From the right", at: "start" },
		{ id: "slidein-b", name: "Slide in", desc: "From below", at: "start" }, { id: "slideout-l", name: "Slide out", desc: "To the left", at: "end" },
		{ id: "slideout-r", name: "Slide out", desc: "To the right", at: "end" }, { id: "fadein", name: "Fade in", desc: "From see-through", at: "start" },
		{ id: "fadeout", name: "Fade out", desc: "To see-through", at: "end" }, { id: "scaleup", name: "Scale up", desc: "1.25× bigger", at: "here" },
		{ id: "scaledown", name: "Scale down", desc: "0.8× smaller", at: "here" }, { id: "popin", name: "Pop in", desc: "Grows from nothing", at: "start" },
		{ id: "spin", name: "Spin", desc: "One full turn", at: "here" }, { id: "tilt", name: "Tilt", desc: "Turn 10°", at: "here" }
	];
	V.animPreset = function (id) { for (var j = 0; j < V.ANIM_PRESETS.length; j++) if (V.ANIM_PRESETS[j].id === id) return V.ANIM_PRESETS[j]; return null; };
	// make the animation for a preset: s = the clip's state where it starts, box = { w, h } of the clip on the frame (frame pixels), W x H frame,
	// o = { rect (zoom-n-pan) }. -> { to, from } (either may be missing)
	V.animValues = function (id, s, box, W, H, o) {
		o = o || {}; var bw = box ? box.w : W, bh = box ? box.h : H;
		switch (id) {
			case "zoomin": return { to: { scale: s.scale * 1.5 } };
			case "zoomout": return { to: { x: 0.5, y: 0.5, scale: 1, rot: 0 } };
			case "zoompan": return o.rect ? { to: V.zoomToRect(s, o.rect, W, H) } : null;
			case "scaleup": return { to: { scale: s.scale * 1.25 } };
			case "scaledown": return { to: { scale: s.scale * 0.8 } };
			case "slidein-l": return { from: { x: -(bw / 2) / W - 0.01 } };
			case "slidein-r": return { from: { x: 1 + (bw / 2) / W + 0.01 } };
			case "slidein-b": return { from: { y: 1 + (bh / 2) / H + 0.01 } };
			case "slideout-l": return { to: { x: -(bw / 2) / W - 0.01 } };
			case "slideout-r": return { to: { x: 1 + (bw / 2) / W + 0.01 } };
			case "fadein": return { from: { op: 0 } };
			case "fadeout": return { to: { op: 0 } };
			case "popin": return { from: { scale: Math.max(0.01, s.scale * 0.02), op: 0 } };
			case "spin": return { to: { rot: s.rot + 360 } };
			case "tilt": return { to: { rot: s.rot + 10 } };
			default: return { to: { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op } };
		}
	};
	// where a new animation of length d goes inside a clip of length len: "start", "end", or at rel ("here"), kept inside the clip
	V.animSlot = function (at, rel, d, len) { d = Math.min(d, Math.max(0.05, len)); var t = at === "start" ? 0 : at === "end" ? len - d : V.clamp(rel, 0, Math.max(0, len - d)); return { t: Math.round(t * 1e6) / 1e6, d: d }; };
	// Custom animation: it ends at the playhead (play = seconds into the clip) when the playhead is inside the clip. Dropped on the clip
	// (drop = seconds into the clip) before the playhead it runs from the drop point to the playhead, however short that makes it;
	// otherwise it takes its normal length d up to the playhead (cut short at the clip's start). null = playhead not in the clip.
	V.customSlot = function (drop, play, d, len) {
		var MIN = 0.04; if (play == null || play < MIN || play > len + 1e-6) return null;
		var end = Math.min(play, len), t = drop != null && drop < end - 1e-6 ? Math.max(0, drop) : Math.max(0, end - d);
		if (end - t < MIN) t = Math.max(0, end - MIN);
		return { t: Math.round(t * 1e6) / 1e6, d: Math.round((end - t) * 1e6) / 1e6 };
	};
	V.animName = function (a) { var p = V.animPreset(a.kind); return p ? p.name + (/^slide/.test(p.id) ? " " + p.desc.toLowerCase() : "") : "Animation"; };

	/* ---------- copy and paste animations ---------- */
	// ids = only these (null = all of the clip's). Each keeps the state it started from; pre = still exactly what its card makes (only its
	// time was changed), so it is made anew for the clip it is pasted on (a slide in comes from outside the frame whatever the clip's size)
	V.copyAnims = function (c, ids) {
		var L = sortedAnims(c).filter(function (a) { return !ids || ids.indexOf(a.id) >= 0; }); if (!L.length) return null;
		return { v: 1, clip: c.id, media: c.media || "", dur: V.dur(c), base: V.baseState(c), items: L.map(function (a) {
			var pre = false, w = /^(custom|zoompan|autozoom)$/.test(a.kind) || !V.animPreset(a.kind) ? null : V.animValues(a.kind, V.stateAt(c, a.t), null, 1, 1);
			if (w) pre = ["to", "from"].every(function (k) {
				var x = a[k] || {}, y = w[k] || {}, kx = Object.keys(x);
				return kx.length === Object.keys(y).length && kx.every(function (q) { return y[q] != null && (Math.abs(x[q] - y[q]) < 1e-4 || (/^slide/.test(a.kind) && (x[q] < 0 ? y[q] < 0 : x[q] > 1 && y[q] > 1))); });
			});
			return { a: JSON.parse(JSON.stringify(a)), z: !!(a.to && a.to.scale != null && Math.abs(a.to.scale - V.stateAt(c, a.t).scale) > 1e-6), pre: pre };
		}) };
	};
	// the values of a copied animation for clip c. The same clip, or another part of the same file: exactly the same framing. Another clip:
	// the same change from where that clip sits (2x bigger, 10% to the right). s = its state there, box = its size on the frame
	V.pasteValues = function (cb, it, c, s, box, W, H) {
		var a = it.a, sb = cb.base, tb = V.baseState(c), same = c.id === cb.clip || (cb.media && c.media === cb.media), z = same ? 1 : tb.scale / Math.max(1e-6, sb.scale);
		if (it.pre) return V.animValues(a.kind, s, box, W, H);
		function map(o) {
			if (!o) return null; var r = Object.assign({}, o); if (same) return r; var f = it.z ? z : 1;
			if (r.scale != null) r.scale *= z; if (r.x != null) r.x = tb.x + (r.x - sb.x) * f; if (r.y != null) r.y = tb.y + (r.y - sb.y) * f;
			if (r.rot != null) r.rot = tb.rot + r.rot - sb.rot; if (r.op != null) r.op = V.clamp(r.op * tb.op / Math.max(1e-6, sb.op), 0, 1);
			return r;
		}
		var out = {}, to = map(a.to), from = map(a.from); if (to) out.to = to; if (from) out.from = from; return out;
	};
	// a free stretch for one animation of length d from rel on, among the others (it moves behind the ones in the way, and gets shorter
	// when the room ends sooner). null = no room
	V.pasteSlot = function (anims, rel, d, len) {
		var L = sortedAnims({ anims: anims }), MIN = Math.min(0.1, d), t = V.clamp(rel, 0, Math.max(0, len - MIN));
		L.forEach(function (a) { if (t < a.t + a.d - 1e-6 && t + MIN > a.t + 1e-6) t = Math.max(t, a.t + a.d); });
		var end = len; L.forEach(function (a) { if (a.t >= t - 1e-6) end = Math.min(end, a.t); });
		return end - t >= MIN - 1e-6 ? { t: r6(t), d: r6(Math.min(d, end - t)) } : null;
	};
	function r6(v) { return Math.round(v * 1e6) / 1e6; }
	// when the copied animations play on a clip of length len. at = seconds into the clip (they start there), null = the same times as in
	// the copied clip: those that ended with that clip end with this one too, and a shorter clip gets them closer together
	V.pasteTimes = function (cb, at, len) {
		var L = cb.items.map(function (q) { return { t: q.a.t, d: q.a.d }; }), t0 = L[0].t, end = 0, k = 1; L.forEach(function (q) { end = Math.max(end, q.t + q.d); });
		if (at != null) {
			var span = end - t0, room = len - at; if (span > room) { if (room < span * 0.25) { at = Math.max(0, len - span); room = len - at; } k = Math.min(1, room / span); }
			return L.map(function (q) { return { t: r6(at + (q.t - t0) * k), d: r6(Math.max(0.02, q.d * k)) }; });
		}
		var tail = L.map(function (q) { return q.t > 0.25 && cb.dur - q.t - q.d < 0.25; });
		if (L.length === 1) { var d1 = Math.min(L[0].d, len); return [{ t: r6(tail[0] ? len - d1 : V.clamp(L[0].t, Math.min(0, L[0].t), len - d1)), d: r6(d1) }]; }
		if (len < cb.dur && (end > len + 1e-6 || tail.some(Boolean))) return L.map(function (q) { return { t: r6(q.t * len / cb.dur), d: r6(Math.max(0.02, q.d * len / cb.dur)) }; });
		return L.map(function (q, i) { return { t: r6(q.t + (tail[i] ? len - cb.dur : 0)), d: q.d }; });
	};
	// paste on clip c. at as above; boxOf(state) -> { w, h } of the clip on the frame. One animation never removes another one; several
	// take the place of the ones they meet (same times: of all). -> the new ids, null = no room
	V.pasteAnims = function (c, cb, at, boxOf, W, H) {
		var len = V.dur(c), many = cb.items.length > 1, T = V.pasteTimes(cb, at, len), keep = c.anims || [], ids = [];
		if (many) keep = at == null ? [] : keep.filter(function (a) { return !T.some(function (q) { return q.t < a.t + a.d - 1e-6 && a.t < q.t + q.d - 1e-6; }); });
		else { var sl = V.pasteSlot(keep, T[0].t, T[0].d, len); if (!sl) return null; T = [sl]; }
		var now = Object.assign({}, c, { anims: keep.slice() });
		cb.items.forEach(function (it, i) {
			var s = V.stateAt(now, T[i].t), v = V.pasteValues(cb, it, c, s, boxOf ? boxOf(s) : null, W, H); if (!v) return;
			var a = { id: V.uid("a"), t: T[i].t, d: T[i].d, ease: it.a.ease, kind: it.a.kind }; if (v.to) a.to = v.to; if (v.from) a.from = v.from;
			now.anims.push(a); ids.push(a.id);
		});
		c.anims = V.cleanAnims(now.anims); return ids;
	};

	/* ---------- preview view: zoom and pan of the canvas inside the stage ---------- */
	// fit the W x H frame into a cw x ch stage with margin pixels around it -> { k (stage px per frame px), ox, oy (frame origin) }
	V.viewFit = function (cw, ch, W, H, margin) {
		margin = margin == null ? 12 : margin; var k = Math.max(1e-4, Math.min((cw - 2 * margin) / W, (ch - 2 * margin) / H));
		return { k: k, ox: (cw - W * k) / 2, oy: (ch - H * k) / 2 };
	};
	// zoom to k2 keeping the stage point (px, py) over the same frame point
	V.viewZoomAt = function (v, k2, px, py) { var fx = (px - v.ox) / v.k, fy = (py - v.oy) / v.k; return { k: k2, ox: px - fx * k2, oy: py - fy * k2 }; };
	V.ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
	// typed preview zoom: "82", "82%", "1.5x" / "1.5×" -> percent (2..4000) or null
	V.parseZoom = function (txt) {
		var t = String(txt == null ? "" : txt).trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
		var m = /^(\d+(?:\.\d+)?|\.\d+)(%|x|×)?$/.exec(t); if (!m) return null;
		var v = +m[1]; if (m[2] === "x" || m[2] === "×") v *= 100;
		return isFinite(v) && v >= 2 && v <= 4000 ? Math.round(v * 10) / 10 : null;
	};
	// - / + on the zoom: 1% steps, landing on whole percents
	V.zoomNudge = function (pct, dir, step) { step = step || 1; var r = dir > 0 ? Math.floor(pct / step + 1e-6) * step + step : Math.ceil(pct / step - 1e-6) * step - step; return V.clamp(r, 2, 4000); };
	// automatic line breaks: lines of text no wider than maxW (measure(str) -> width); your own line breaks are kept; 0 / no maxW = none
	V.wrapText = function (measure, s, maxW) {
		var out = [];
		String(s == null ? "" : s).split("\n").forEach(function (para) {
			if (!(maxW > 0) || measure(para) <= maxW) { out.push(para); return; }
			var words = para.split(/( +)/), line = "";
			for (var i = 0; i < words.length; i++) {
				var w = words[i]; if (!w) continue;
				var tryL = line + w;
				if (measure(tryL.replace(/ +$/, "")) <= maxW || !line.trim()) {
					if (!line.trim() && measure(w) > maxW && w.trim()) {   // one word wider than the box: break it by letters
						var part = line;
						for (var j = 0; j < w.length; j++) { if (part && measure(part + w[j]) > maxW) { out.push(part); part = ""; } part += w[j]; }
						line = part;
					} else line = tryL;
				} else { out.push(line.replace(/ +$/, "")); line = /^ +$/.test(w) ? "" : w; }
			}
			out.push(line.replace(/ +$/, ""));
		});
		return out;
	};
	// noise-removal strength 0..1 -> how much of the original is mixed back (same rule as MESDenoise.mix): 1 = none, 0 = all of it
	V.dnLim = function (s) { s = V.clamp(s == null ? 1 : +s, 0, 1); return s >= 0.995 ? 0 : Math.pow(10, -2 * s); };
	// sound at strength s from the original (dry) and the fully cleaned sound (wet)
	// "Keep a quiet voice": while someone speaks, part of the original sound is mixed back (db = how far below the cleaned sound, 0 = off),
	// so a quiet or distant voice the AI thinned out comes back; the pauses stay as clean as before. Speech = 10 ms frames of the cleaned
	// sound more than 10 dB over its own quiet level (10th percentile), held 60 ms before and 300 ms after, with 30 ms ramps.
	V.KEEP_VOICE = [[0, "No (fully cleaned)"], [20, "A little"], [12, "Some"], [6, "A lot"]];
	V.dnSpeech = function (wet, rate) {
		var F = Math.max(1, Math.round(rate / 100)), nf = Math.ceil(wet.length / F), e = new Float32Array(nf), f, i;
		for (f = 0; f < nf; f++) { var a = f * F, b = Math.min(wet.length, a + F), q = 0; for (i = a; i < b; i++) q += wet[i] * wet[i]; e[f] = 10 * Math.log10(q / Math.max(1, b - a) + 1e-12); }
		var live = Array.prototype.filter.call(e, function (x) { return x > -100; }).sort(function (x, y) { return x - y; });
		var on = new Float32Array(nf); if (!live.length) return { F: F, env: on };
		var thr = Math.max(live[Math.floor(live.length * 0.1)] + 10, -72);
		for (f = 0; f < nf; f++) if (e[f] > thr) for (i = Math.max(0, f - 6); i <= Math.min(nf - 1, f + 30); i++) on[i] = 1;
		var env = new Float32Array(nf), v = 0;   // ramps: up / down by 1/3 per frame
		for (f = 0; f < nf; f++) { v = on[f] > v ? Math.min(on[f], v + 1 / 3) : Math.max(on[f], v - 1 / 3); env[f] = v; }
		return { F: F, env: env };
	};
	V.dnKeepVoice = function (wet, dry, db, rate) {
		if (!db || !(db > 0)) return wet;
		var g = Math.pow(10, -db / 20), sp = V.dnSpeech(wet, rate), F = sp.F, env = sp.env, n = Math.min(wet.length, dry.length), y = new Float32Array(wet), i;
		for (i = 0; i < n; i++) { var f = i / F, k = f | 0, t = f - k, a = env[k], b = k + 1 < env.length ? env[k + 1] : a, w = g * (a + (b - a) * t); if (w > 0) y[i] = wet[i] + w * (dry[i] - wet[i]); }
		return y;
	};
	V.dnBlend = function (wet, dry, s) { var lim = V.dnLim(s), n = Math.min(wet.length, dry.length), y = new Float32Array(wet.length); for (var i = 0; i < n; i++) y[i] = s <= 0 ? dry[i] : wet[i] * (1 - lim) + dry[i] * lim; return y; };
	// rotate point (x, y) by deg degrees about (cx, cy)
	V.rotPt = function (x, y, cx, cy, deg) { var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy; return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c }; };

	/* ---------- magnetic tracks (clips close up to the left, no gaps) ---------- */
	// lay the clips of one track end to end from 0, in their current order (by start; ties keep array order)
	V.pack = function (p, trackId) {
		var t = 0; V.onTrack(p, trackId).forEach(function (c) { c.start = t; t = V.end(c); });
		return p;
	};
	// pack a magnetic track, but a clip linked to clips on non-magnetic layers (a video and its separated sound) moves together with them:
	// it slides left only as far as its partners can too (they move by the same amount and never land on another clip of their layer)
	V.packLinked = function (p, trackId) {
		var t = 0;
		V.onTrack(p, trackId).forEach(function (c) {
			var ps = V.partners(p, c).filter(function (x) { var q = V.track(p, x.track); return x.track !== trackId && !(q && q.mag); });
			var s = t;
			for (var k = 0; k < 60 && ps.length; k++) {
				var s0 = s;
				ps.forEach(function (x) {
					var off = x.start - c.start, a = s + off, d = V.dur(x), ign = {}; ign[x.id] = 1;
					if (a < 0) s = Math.max(s, -off);
					V.onTrack(p, x.track, ign).forEach(function (o) { if (a < V.end(o) - 1e-4 && a + d > o.start + 1e-4) s = Math.max(s, V.end(o) - off); });
				});
				if (Math.abs(s - s0) < 1e-9) break;
			}
			var dl = s - c.start; c.start = s; t = V.end(c);
			if (Math.abs(dl) > 1e-9) ps.forEach(function (x) { x.start = Math.max(0, x.start + dl); });
		});
		return p;
	};
	// put clip id on a magnetic track at the place nearest "want": the others are packed as if it were not there, it goes before the first
	// clip whose middle is after its own middle, then the track is packed again
	V.magnetInsert = function (p, trackId, id, want) {
		var c = V.clip(p, id); if (!c) return p;
		c.track = trackId;
		var ign = {}; ign[id] = 1;
		var others = V.onTrack(p, trackId, ign), t = 0, d = V.dur(c), mid = want + d / 2, k = others.length;
		others.forEach(function (o) { o.start = t; t = V.end(o); });
		for (var j = 0; j < others.length; j++) if (others[j].start + V.dur(others[j]) / 2 >= mid) { k = j; break; }
		var order = others.slice(0, k).concat([c], others.slice(k)); t = 0;
		order.forEach(function (o) { o.start = t; t = V.end(o); });
		return p;
	};
	// pack every magnetic track, then let linked partners follow (called on every edit)
	V.applyMagnets = function (p) {
		var was = {}; p.clips.forEach(function (c) { was[c.id] = c.start; });
		p.tracks.forEach(function (tr) { if (tr.mag) V.packLinked(p, tr.id); });
		// a group moves together: when packing shifts a grouped clip, its group members on non-magnetic tracks shift by the same amount
		// (the leftmost member on a magnetic track sets the amount)
		var lead = {};
		p.clips.forEach(function (c) {
			if (!c.grp || !(V.track(p, c.track) || {}).mag) return;
			var l = lead[c.grp]; if (!l || was[c.id] < was[l.id]) lead[c.grp] = c;
		});
		Object.keys(lead).forEach(function (g) {
			var l = lead[g], d = l.start - was[l.id]; if (Math.abs(d) < 1e-9) return;
			p.clips.forEach(function (c) { if (c.grp === g && !(V.track(p, c.track) || {}).mag) c.start = Math.max(0, was[c.id] + d); });
		});
		V.syncLinks(p); V.cleanGroups(p);
		return p;
	};

	/* ---------- groups: any clips that select, move and delete together (c.grp); unlike links they keep their own timing ---------- */
	V.withGroup = function (p, ids) {
		var set = {}, g = {}; ids.forEach(function (i) { set[i] = 1; var c = V.clip(p, i); if (c && c.grp) g[c.grp] = 1; });
		p.clips.forEach(function (c) { if (c.grp && g[c.grp]) set[c.id] = 1; });
		return p.clips.filter(function (c) { return set[c.id]; }).map(function (c) { return c.id; });
	};
	V.groupOf = function (p, c) { return c && c.grp ? p.clips.filter(function (x) { return x.grp === c.grp; }) : []; };
	V.group = function (p, ids, gid) { var cs = ids.map(function (i) { return V.clip(p, i); }).filter(Boolean); if (cs.length < 2) return null; cs.forEach(function (c) { c.grp = gid; }); V.cleanGroups(p); return gid; };
	V.ungroup = function (p, ids) { var g = {}; ids.forEach(function (i) { var c = V.clip(p, i); if (c && c.grp) g[c.grp] = 1; }); p.clips.forEach(function (c) { if (c.grp && g[c.grp]) c.grp = null; }); return p; };
	// a group left with one clip (the others deleted) is no group
	V.cleanGroups = function (p) { var n = {}; p.clips.forEach(function (c) { if (c.grp) n[c.grp] = (n[c.grp] || 0) + 1; }); p.clips.forEach(function (c) { if (c.grp && n[c.grp] < 2) c.grp = null; }); return p; };

	/* ---------- groups (Camtasia): one clip on one layer that holds its own layers of clips (c.type "group", c.sub = { tracks, clips, marks }).
	   c.in / c.out = the part of the group's own timeline that shows (inner seconds); a group never changes speed. ---------- */
	V.isGroup = function (c) { return !!c && c.type === "group"; };
	V.groupLen = function (c) { return c && c.sub ? V.duration(c.sub) : 0; };
	// every clip of the project, the ones inside groups too (for "which files are used" and the like)
	V.allClips = function (p) { var out = []; (function walk(cs) { cs.forEach(function (c) { out.push(c); if (V.isGroup(c) && c.sub) walk(c.sub.clips); }); })(p.clips); return out; };
	V.groupName = function (p) { var n = 0; V.allClips(p).forEach(function (c) { var m = V.isGroup(c) && /^Group (\d+)$/.exec(c.name || ""); if (m) n = Math.max(n, +m[1]); }); return "Group " + (n + 1); };
	// put clips (ids) in a new group: one clip on the topmost layer they used (or a new layer above when that is taken there); the layers
	// they came from close up when nothing else is on them. A video's linked sound left outside the group is unlinked. -> the group clip
	V.makeGroup = function (p, ids, gid, name, newTrackId) {
		var set = {}; ids.forEach(function (i) { set[i] = 1; });
		var cs = p.clips.filter(function (c) { return set[c.id]; }); if (!cs.length) return null;
		var lk = {}; cs.forEach(function (c) { if (c.link) lk[c.link] = 1; });
		p.clips.forEach(function (c) { if (!set[c.id] && c.link && lk[c.link]) { var k = c.link; V.allClips(p).forEach(function (x) { if (x.link === k) x.link = null; }); } });
		var t0 = Infinity, t1 = 0; cs.forEach(function (c) { t0 = Math.min(t0, Math.max(0, c.start - (c.xin || 0))); t1 = Math.max(t1, V.end(c)); });
		var used = p.tracks.filter(function (t) { return cs.some(function (c) { return c.track === t.id; }); });
		var sub = { tracks: used.map(function (t) { var o = { id: t.id, kind: "v", name: t.name, mute: !!t.mute, hide: !!t.hide, lock: false, mag: !!t.mag }; if (t.h) o.h = t.h; if (t.vw) o.vw = t.vw; if (t.wh) o.wh = t.wh; return o; }),
			clips: cs.map(function (c) { var d = JSON.parse(JSON.stringify(c)); d.start = Math.round((d.start - t0) * 1e6) / 1e6; d.grp = null; return d; }), marks: { in: null, out: null } };
		p.clips = p.clips.filter(function (c) { return !set[c.id]; });
		// the group goes on the bottommost layer the clips used (else a new layer right below them)
		var trk = null; for (var j = used.length - 1; j >= 0; j--) if (V.canPlace(p, used[j].id, t0, t1 - t0)) { trk = used[j]; break; }
		if (!trk) { trk = { id: newTrackId || V.uid("t"), kind: "v", name: "Layer " + (p.tracks.length + 1) }; p.tracks.splice(p.tracks.indexOf(used[used.length - 1]) + 1, 0, trk); }
		var g = V.clipDefaults({ id: gid, type: "group", track: trk.id, start: t0, in: 0, out: Math.max(1e-3, t1 - t0), name: name || "Group", sub: sub, cl: t1 - t0 });
		p.clips.push(g);
		used.forEach(function (t) { if (t !== trk && p.tracks.length > 1 && !p.clips.some(function (c) { return c.track === t.id; })) p.tracks.splice(p.tracks.indexOf(t), 1); });
		return g;
	};
	// take the clips out of a group again, at the same times, cut to the part the group showed; the group's layers come back where the
	// group's layer is. The group's volume is kept (multiplied in); its position, size and animations are not. -> the clips put back
	V.ungroupClip = function (p, gid) {
		var g = V.clip(p, gid); if (!V.isGroup(g)) return null;
		var off = g.start - g.in, a = g.in, b = g.out, kids = [], idm = {}, lm = {};
		g.sub.clips.forEach(function (c) {
			var s = c.start - (c.xin || 0), e = V.end(c); if (e <= a + 1e-6 || s >= b - 1e-6) return;
			var d = JSON.parse(JSON.stringify(c));
			if (d.start < a - 1e-6) { var sp = V.split(d, a, d.id, 1e-4); if (sp) d = sp[1]; d.xin = 0; }
			if (V.end(d) > b + 1e-6) { var sp2 = V.split(d, b, d.id, 1e-4); if (sp2) d = sp2[0]; }
			d.start = Math.round((d.start + off) * 1e6) / 1e6; d.vol = (d.vol == null ? 1 : d.vol) * (g.vol == null ? 1 : g.vol);
			d.id = idm[c.id] = V.uid(V.isGroup(d) ? "g" : "c"); if (d.link) d.link = lm[d.link] || (lm[d.link] = V.uid("L"));
			kids.push(d);
		});
		var gi = p.tracks.indexOf(V.track(p, g.track));
		p.clips = p.clips.filter(function (c) { return c !== g; });
		var map = {}, add = g.sub.tracks.filter(function (t) { return kids.some(function (k) { return k.track === t.id; }); }).map(function (t) { var o = JSON.parse(JSON.stringify(t)); o.id = map[t.id] = V.uid("t"); return o; });
		var empty = !p.clips.some(function (c) { return c.track === g.track; });
		if (add.length) Array.prototype.splice.apply(p.tracks, [Math.max(0, gi), empty ? 1 : 0].concat(add));
		kids.forEach(function (k) { k.track = map[k.track]; p.clips.push(k); });
		return kids;
	};
	// the project as plain clips for playing and exporting sound and reading video frames: every clip inside a group becomes a copy at its
	// timeline time (id "<group id>/<clip id>", its layer likewise) that only plays where its groups show (_w0 / _w1) and carries the groups
	// (_g, timeline-time copies) whose fades and volume multiply its sound. A project with no groups comes back as it is.
	V.flat = function (p) {
		if (!p.clips.some(V.isGroup)) return p;
		var tracks = [], clips = [];
		function walk(sub, pre, chain, flags, w0, w1) {
			sub.tracks.forEach(function (t) { if (!pre) { tracks.push(t); return; } var o = Object.assign({}, t); o.id = pre + t.id; o.mute = !!(t.mute || flags.mute); o.hide = !!(t.hide || flags.hide); tracks.push(o); });
			sub.clips.forEach(function (c) {
				var off = chain.length ? chain[chain.length - 1]._off : 0;
				if (V.isGroup(c)) {
					var tr = V.track(sub, c.track) || {}, ga = Object.assign({}, c); ga.start = c.start + off; ga._off = ga.start - c.in;
					walk(c.sub, pre + c.id + "/", chain.concat([ga]), { mute: !!(flags.mute || tr.mute || c.mute), hide: !!(flags.hide || tr.hide) }, Math.max(w0, ga.start - (c.xin || 0)), Math.min(w1, V.end(ga)));
					return;
				}
				if (!chain.length) { clips.push(c); return; }
				var L = Object.assign({}, c); L.id = pre + c.id; L.track = pre + c.track; L.start = c.start + off; L._o = c; L._g = chain; L._w0 = w0; L._w1 = w1;
				if (L.link) L.link = pre + L.link;
				clips.push(L);
			});
		}
		walk(p, "", [], { mute: false, hide: false }, -Infinity, Infinity);
		return { v: p.v, name: p.name, w: p.w, h: p.h, fps: p.fps, bg: p.bg, tracks: tracks, clips: clips, marks: p.marks, _flat: true };
	};

	/* ---------- linked clips (a video and its separated sound) ---------- */
	V.partners = function (p, c) { return c && c.link ? p.clips.filter(function (x) { return x !== c && x.link === c.link; }) : []; };
	// ids plus the ids of every clip linked to them
	V.withLinks = function (p, ids) {
		var set = {}, links = {}; ids.forEach(function (i) { set[i] = 1; var c = V.clip(p, i); if (c && c.link) links[c.link] = 1; });
		p.clips.forEach(function (c) { if (c.link && links[c.link]) set[c.id] = 1; });
		return Object.keys(set);
	};
	// partners keep the leader's timing: the leader is the video clip (else the first); a partner on a magnetic track is left where the track put it
	V.syncLinks = function (p) {
		var groups = {};
		p.clips.forEach(function (c) { if (c.link) (groups[c.link] = groups[c.link] || []).push(c); });
		Object.keys(groups).forEach(function (k) {
			var g = groups[k]; if (g.length < 2) { g[0].link = null; return; }
			var lead = g.filter(function (c) { return c.type === "video"; })[0] || g[0];
			g.forEach(function (c) {
				if (c === lead) return; var tr = V.track(p, c.track); if (tr && tr.mag && !(V.track(p, lead.track) || {}).mag) return;
				c.start = lead.start; c.in = lead.in; c.out = lead.out; c.speed = lead.speed; c.xin = lead.xin || 0;
			});
		});
		return p;
	};
	// "Separate video and audio": the video's sound becomes its own clip on an audio track (one where it fits, else makeTrack()), linked to it
	V.separateAudio = function (p, id, newId, linkId, makeTrack) {
		var c = V.clip(p, id); if (!c || c.type !== "video" || c.noAudio) return null;
		// the sound goes on the first free layer above the video, nearest first (else makeTrack(c) makes one above it)
		var d = V.dur(c), tr = null, at = p.tracks.indexOf(V.track(p, c.track)), as = p.tracks.slice(0, Math.max(0, at)).reverse().filter(function (t) { return !t.lock; });
		for (var j = 0; j < as.length; j++) if (as[j].mag ? !V.onTrack(p, as[j].id).length : V.canPlace(p, as[j].id, c.start, d)) { tr = as[j]; break; }
		if (!tr) tr = makeTrack ? makeTrack(c) : null; if (!tr) return null;
		var a = V.clipDefaults({ id: newId, type: "audio", media: c.media, track: tr.id, start: c.start, in: c.in, out: c.out, speed: c.speed, vol: c.vol, mute: c.mute, fin: c.fin, fout: c.fout, xin: c.xin,
			clean: c.clean ? JSON.parse(JSON.stringify(c.clean)) : null, lufs: c.lufs, afx: c.afx ? JSON.parse(JSON.stringify(c.afx)) : null, ch: c.ch || null, link: linkId });
		c.link = linkId; c.noAudio = true; c.clean = null; c.afx = null; c.lufs = null; c.ch = null;
		p.clips.push(a);
		return a;
	};
	// put the sound back into the video clip (the separated audio clips of the group are removed)
	V.joinAudio = function (p, id) {
		var c = V.clip(p, id); if (!c) return null;
		var g = [c].concat(V.partners(p, c)), v = g.filter(function (x) { return x.type === "video"; })[0], a = g.filter(function (x) { return x.type === "audio" && x.media === (v && v.media); })[0];
		if (!v) return null;
		if (a) { v.vol = a.vol; v.mute = a.mute; v.clean = a.clean; v.afx = a.afx; v.lufs = a.lufs; v.ch = a.ch || null; p.clips = p.clips.filter(function (x) { return x !== a; }); }
		v.noAudio = false; if (!V.partners(p, v).length) v.link = null;
		return v;
	};
	// "Link video and sound" again after an unlink: the video and the sound clip of the same media. clips = the selected clips; with only one
	// selected, its counterpart is the unlinked clip of the other kind from the same file whose source lines up best. -> {v, a} or null
	V.linkCandidate = function (p, clips) {
		clips = (clips || []).filter(Boolean); if (!clips.length || clips.length > 2 || clips.some(function (c) { return c.link; })) return null;
		var v = clips.filter(function (c) { return c.type === "video"; })[0], a = clips.filter(function (c) { return c.type === "audio"; })[0];
		if (clips.length === 2) return v && a && v.media === a.media ? { v: v, a: a } : null;
		var c = clips[0]; if (c.type !== "video" && c.type !== "audio") return null;
		var zero = function (x) { return x.start - x.in / (x.speed || 1); }, want = c.type === "video" ? "audio" : "video", best = null, bd = Infinity;
		p.clips.forEach(function (x) { if (x === c || x.link || x.type !== want || x.media !== c.media) return; var d = Math.abs(zero(x) - zero(c)) + Math.abs(x.start - c.start) * 0.01; if (d < bd) { bd = d; best = x; } });
		if (!best) return null;
		return c.type === "video" ? { v: c, a: best } : { v: best, a: c };
	};
	// link them: the sound takes the video's timing (start, trim, speed) and the video stays silent so the sound is not heard twice
	V.linkPair = function (p, pair, linkId) {
		if (!pair) return null; pair.v.link = pair.a.link = linkId; pair.v.noAudio = true; V.syncLinks(p); return pair;
	};
	V.unlink = function (p, id) { var c = V.clip(p, id); if (!c || !c.link) return p; var k = c.link; p.clips.forEach(function (x) { if (x.link === k) x.link = null; }); return p; };
	// split clips ids (and their partners) at t; a split pair gets a new link for its right halves. -> ids of the right halves
	V.splitAt = function (p, ids, t, newId, minDur) {
		var all = V.withLinks(p, ids), right = [], relink = {};
		all.forEach(function (id) {
			var c = V.clip(p, id); if (!c) return;
			var r = V.split(c, t, newId(), minDur); if (!r) return;
			if (c.link) { relink[c.link] = relink[c.link] || newId(); r[1].link = relink[c.link]; }
			p.clips.splice(p.clips.indexOf(c), 1, r[0], r[1]); right.push(r[1].id);
		});
		return right;
	};

	/* ---------- audio effects (non-destructive: a gain envelope worked out from the clip's own sound) ---------- */
	// which ears a clip's sound plays in: "" = as recorded; "left" / "right" = that channel in both ears (fixes sound stuck in one ear);
	// "mono" = both channels mixed; "swap" = left and right swapped
	V.CHANNELS = [["", "As recorded (stereo)"], ["left", "Left channel in both ears"], ["right", "Right channel in both ears"], ["mono", "Mix to mono (both ears the same)"], ["swap", "Swap left and right"]];
	V.chanFix = function (buf, mode) {
		if (!buf || !mode || !buf.ch || !buf.ch.length) return buf;
		var L = buf.ch[0], R = buf.ch[1] || L, n = L.length, o;
		if (mode === "left") o = [L, L];
		else if (mode === "right") o = [R, R];
		else if (mode === "swap") o = [R, L];
		else if (mode === "mono") { var m = new Float32Array(n); for (var i = 0; i < n; i++) m[i] = (L[i] + R[i]) * 0.5; o = [m, m]; }
		else return buf;
		return Object.assign({}, buf, { ch: o });
	};
	// one-ear check from the energy of each channel: -> "left" / "right" when one side is over 12 dB louder than the other, else ""
	V.oneEar = function (buf) {
		if (!buf || !buf.ch || buf.ch.length < 2) return "";
		var L = buf.ch[0], R = buf.ch[1], el = 0, er = 0; for (var i = 0; i < L.length; i += 2) { el += L[i] * L[i]; er += R[i] * R[i]; }
		if (el + er < 1e-9) return ""; var db = 10 * Math.log10((el + 1e-12) / (er + 1e-12));
		return db > 12 ? "left" : db < -12 ? "right" : "";
	};
	V.AFX_DEFAULT = {
		level: { on: false, target: -20, maxUp: 12, maxDown: 12, win: 3, gate: -50, lim: true, ceil: -1 },   // lim = limiter: no peak goes above ceil dBFS   // leveler: brings the loudness over a few seconds to the target (dBFS RMS)
		comp: { on: false, thr: -24, ratio: 3, knee: 6, att: 0.01, rel: 0.2, makeup: null },   // compressor (makeup null = automatic)
		duck: { on: false, amt: 12, gate: -45 }   // ducking: this clip is lowered while other clips have sound (music under a voice)
	};
	V.afxOf = function (c) {
		var a = (c && c.afx) || {}, o = {};
		Object.keys(V.AFX_DEFAULT).forEach(function (k) { o[k] = Object.assign({}, V.AFX_DEFAULT[k], a[k] || {}); });
		return o;
	};
	V.afxOn = function (c) { var a = c && c.afx; return !!(a && ((a.level && a.level.on) || (a.comp && a.comp.on) || (a.duck && a.duck.on))); };
	// streaming level meter: RMS and peak (dBFS) of every hop-second block of the (summed) channels
	V.LevelMeter = function (rate, hop) { this.rate = rate; this.hop = hop || 0.01; this.n = Math.max(1, Math.round(rate * this.hop)); this.acc = 0; this.pk = 0; this.cnt = 0; this.rms = []; this.peak = []; };
	V.LevelMeter.prototype.push = function (chs) {
		var nc = chs.length, len = chs[0].length;
		for (var i = 0; i < len; i++) {
			var e = 0, m = 0; for (var c = 0; c < nc; c++) { var x = chs[c][i]; e += x * x; if (x > m) m = x; else if (-x > m) m = -x; }
			this.acc += e / nc; if (m > this.pk) this.pk = m;
			if (++this.cnt === this.n) { this.rms.push(V.db(Math.sqrt(this.acc / this.n))); this.peak.push(V.db(this.pk)); this.acc = 0; this.pk = 0; this.cnt = 0; }
		}
	};
	V.LevelMeter.prototype.result = function (start) {
		var f = function (a) { var o = new Float32Array(a.length); for (var i = 0; i < a.length; i++) o[i] = isFinite(a[i]) ? Math.max(-120, a[i]) : -120; return o; };
		return { start: start || 0, hop: this.hop, rms: f(this.rms), peak: f(this.peak) };
	};
	V.levels = function (chs, rate, hop, start) { var m = new V.LevelMeter(rate, hop); m.push(chs); return m.result(start); };
	// compressor gain change (dB, <= 0) for an input level x (dB): threshold T, ratio R, soft knee W dB
	V.compStatic = function (x, T, R, W) {
		var s = 1 / R - 1, d = x - T; W = W || 0;
		if (2 * d < -W) return 0;
		if (W > 0 && 2 * Math.abs(d) <= W) return s * (d + W / 2) * (d + W / 2) / (2 * W);
		return s * d;
	};
	// automatic make-up gain: what the compressor takes off a sound at the reference level (the leveler's target, else -18 dBFS, a usual
	// speech level), so the average loudness stays about where it was and only the peaks come down
	V.compMakeup = function (o, ref) { return o.makeup != null && isFinite(o.makeup) ? o.makeup : -V.compStatic(ref == null ? -18 : ref, o.thr, o.ratio, o.knee); };
	// gain (dB) per block: static curve on the block level, smoothed with attack (gain going down) and release (gain coming back)
	V.compGain = function (lv, o, hop) {
		var n = lv.length, out = new Float32Array(n), aA = Math.exp(-hop / Math.max(1e-4, o.att)), aR = Math.exp(-hop / Math.max(1e-4, o.rel)), g = 0;
		for (var i = 0; i < n; i++) { var want = V.compStatic(lv[i], o.thr, o.ratio, o.knee), a = want < g ? aA : aR; g = a * g + (1 - a) * want; out[i] = g; }
		return out;
	};
	// leveler gain (dB) per block: target minus the loudness of the blocks above the gate within +-win/2 s (centred, so it looks ahead);
	// in silence the gain is held; then smoothed both ways (no lag) and limited to -maxDown..+maxUp
	V.levelGain = function (rms, o, hop) {
		var n = rms.length, E = new Float64Array(n + 1), N = new Float64Array(n + 1), w = Math.max(1, Math.round(o.win / 2 / hop)), raw = new Float32Array(n), last = 0, i;
		for (i = 0; i < n; i++) { var on = rms[i] > o.gate; E[i + 1] = E[i] + (on ? Math.pow(10, rms[i] / 10) : 0); N[i + 1] = N[i] + (on ? 1 : 0); }
		var have = false;
		for (i = 0; i < n; i++) {
			var a = Math.max(0, i - w), b = Math.min(n, i + w + 1), cnt = N[b] - N[a];
			if (cnt >= Math.max(1, 0.1 * (b - a))) { var L = 10 * Math.log10((E[b] - E[a]) / cnt); last = V.clamp(o.target - L, -o.maxDown, o.maxUp); if (!have) { for (var k = 0; k < i; k++) raw[k] = last; have = true; } }
			raw[i] = last;
		}
		var al = Math.exp(-hop / 0.25), y = 0;
		for (i = 0; i < n; i++) { y = i ? al * y + (1 - al) * raw[i] : raw[i]; raw[i] = y; }
		for (i = n - 1; i >= 0; i--) { y = i < n - 1 ? al * y + (1 - al) * raw[i] : raw[i]; raw[i] = y; }
		return raw;
	};
	// the whole envelope of a clip: { start, hop, g: linear gain per block } (leveler first, then the compressor on the levelled sound)
	V.fxEnvelope = function (lev, afx) {
		var n = lev.rms.length, tot = new Float32Array(n), A = afx, i;
		var lg = A.level && A.level.on ? V.levelGain(lev.rms, A.level, lev.hop) : null;
		if (A.comp && A.comp.on) {
			var x = new Float32Array(n); for (i = 0; i < n; i++) x[i] = lev.rms[i] + (lg ? lg[i] : 0);
			var cg = V.compGain(x, A.comp, lev.hop), mk = V.compMakeup(A.comp, A.level && A.level.on ? A.level.target : -18);
			for (i = 0; i < n; i++) tot[i] = (lg ? lg[i] : 0) + cg[i] + mk;
		} else if (lg) tot.set(lg);
		if (A.level && A.level.on && A.level.lim !== false && lev.peak) V.limitGain(tot, lev.peak, A.level.ceil == null ? -1 : A.level.ceil, lev.hop);
		var g = new Float32Array(n); for (i = 0; i < n; i++) g[i] = Math.pow(10, Math.min(24, tot[i]) / 20);
		return { start: lev.start, hop: lev.hop, g: g };
	};
	// limiter on a gain curve (dB per block, changed in place): no block's peak + gain may pass the ceiling. It looks 3 blocks (30 ms)
	// ahead and back, because the gain is drawn as a straight line between blocks, and lets go again at about 40 dB a second
	V.limitGain = function (tot, peak, ceil, hop) {
		var n = tot.length, w = 3, cap = new Float32Array(n), i, j, up = 40 * hop, prev = Infinity;
		for (i = 0; i < n; i++) cap[i] = ceil - (peak[i] > -120 ? peak[i] : -120);
		for (i = 0; i < n; i++) {
			var m = tot[i]; for (j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (cap[j] < m) m = cap[j];
			if (m > prev + up) m = prev + up; tot[i] = m; prev = m;
		}
		return tot;
	};
	// before / after picture of a clip's levels between source times s0 and s1, in n columns: b / a = loudness (dB, RMS power average),
	// pb / pa = loudest peak in the column (dB). env = V.fxEnvelope result (null = no change)
	V.levelColumns = function (lev, env, s0, s1, n) {
		var b = new Float32Array(n), a = new Float32Array(n), pb = new Float32Array(n), pa = new Float32Array(n), N = lev.rms.length;
		for (var c = 0; c < n; c++) {
			var i0 = Math.max(0, Math.floor((s0 + (s1 - s0) * c / n - lev.start) / lev.hop)), i1 = Math.min(N, Math.max(i0 + 1, Math.ceil((s0 + (s1 - s0) * (c + 1) / n - lev.start) / lev.hop)));
			var eb = 0, ea = 0, k = 0, mb = -120, ma = -120;
			for (var i = i0; i < i1; i++) { var gd = env ? 20 * Math.log10(Math.max(1e-6, env.g[i] || 1)) : 0, r = lev.rms[i], q = lev.peak ? lev.peak[i] : r; eb += Math.pow(10, r / 10); ea += Math.pow(10, (r + gd) / 10); k++; if (q > mb) mb = q; if (q + gd > ma) ma = q + gd; }
			b[c] = k ? Math.max(-120, 10 * Math.log10(eb / k)) : -120; a[c] = k ? Math.max(-120, 10 * Math.log10(ea / k)) : -120; pb[c] = mb; pa[c] = ma;
		}
		return { b: b, a: a, pb: pb, pa: pa };
	};
	// how even the sound is: loudness of 0.4 s pieces with sound in them (above gate), quiet parts = 10th percentile, loud = 90th,
	// plus the loudest peak; before and after the effects
	V.levelStats = function (lev, env, s0, s1, gate) {
		gate = gate == null ? -50 : gate;
		var N = lev.rms.length, i0 = Math.max(0, Math.floor((s0 - lev.start) / lev.hop)), i1 = Math.min(N, Math.ceil((s1 - lev.start) / lev.hop)), W = Math.max(1, Math.round(0.4 / lev.hop));
		var B = [], A = [], pkB = -120, pkA = -120;
		for (var s = i0; s < i1; s += W) {
			var eb = 0, ea = 0, k = 0, e = Math.min(i1, s + W);
			for (var i = s; i < e; i++) {
				var gd = env ? 20 * Math.log10(Math.max(1e-6, env.g[i] || 1)) : 0, q = lev.peak ? lev.peak[i] : lev.rms[i];
				if (q > pkB) pkB = q; if (q + gd > pkA) pkA = q + gd;
				if (lev.rms[i] > gate) { eb += Math.pow(10, lev.rms[i] / 10); ea += Math.pow(10, (lev.rms[i] + gd) / 10); k++; }
			}
			if (k >= 0.3 * (e - s)) { B.push(10 * Math.log10(eb / k)); A.push(10 * Math.log10(ea / k)); }
		}
		function pc(arr, p) { if (!arr.length) return null; var x = arr.slice().sort(function (u, v) { return u - v; }); return x[Math.min(x.length - 1, Math.max(0, Math.round(p * (x.length - 1))))]; }
		return { n: B.length, before: { lo: pc(B, 0.1), hi: pc(B, 0.9), peak: pkB }, after: { lo: pc(A, 0.1), hi: pc(A, 0.9), peak: pkA } };
	};
	// envelope value at source time s (linear between blocks; outside it the nearest end)
	V.envAt = function (env, s) {
		var g = env.g, n = g.length; if (!n) return 1;
		var x = (s - env.start) / env.hop - 0.5, k = Math.floor(x);
		if (k < 0) return g[0]; if (k >= n - 1) return g[n - 1];
		var f = x - k; return g[k] + (g[k + 1] - g[k]) * f;
	};
	// share (0..1) of the blocks within +-hw seconds of s that are above gate, doubled and capped: a smooth "is someone talking" signal
	V.activePrefix = function (lev, gate) { var r = lev.rms, a = new Uint32Array(r.length + 1); for (var i = 0; i < r.length; i++) a[i + 1] = a[i] + (r[i] > gate ? 1 : 0); return a; };
	V.presenceAt = function (lev, pre, s, hw) {
		var n = lev.rms.length, a = Math.max(0, Math.floor((s - hw - lev.start) / lev.hop)), b = Math.min(n, Math.ceil((s + hw - lev.start) / lev.hop));
		if (b <= a) return 0;
		return Math.min(1, 2 * (pre[b] - pre[a]) / (b - a));
	};

	/* ---------- waveform data ---------- */
	// levels stored as bytes: 0 = -96 dBFS or less, 255 = 0 dBFS (0.38 dB steps)
	V.encDb = function (a) { var d = V.db(a); return !isFinite(d) || d <= -96 ? 0 : Math.min(255, Math.round((d + 96) / 96 * 255)); };
	V.decDb = function (b) { return b <= 0 ? -Infinity : b / 255 * 96 - 96; };
	// peak and RMS per bin (perSec bins a second) -> { pk, rms, r } byte arrays (encDb). Bin edges are worked out from the exact sample
	// rate, so 44.1 kHz at 200 a second (220.5 samples) never drifts when 10 s windows are joined end to end
	V.WAVE_RATE = 200;
	V.wave = function (chs, rate, perSec) {
		perSec = perSec || V.WAVE_RATE;
		var len = chs[0].length, n = Math.max(1, Math.round(len * perSec / rate)), pk = new Uint8Array(n), rm = new Uint8Array(n), step = rate / perSec;
		for (var b = 0; b < n; b++) {
			var m = 0, e = 0, cnt = 0, i0 = Math.floor(b * step), i1 = Math.min(len, Math.max(i0 + 1, Math.floor((b + 1) * step)));
			for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var i = i0; i < i1; i++) { var v = x[i]; e += v * v; cnt++; if (v > m) m = v; else if (-v > m) m = -v; } }
			pk[b] = V.encDb(m); rm[b] = V.encDb(cnt ? Math.sqrt(e / cnt) : 0);
		}
		return { pk: pk, rms: rm, r: perSec };
	};
	// height (0..1) a level (dB) is drawn at: "db" = a -54..0 dB scale (quiet parts visible), "lin" = amplitude
	V.waveY = function (db, mode) {
		if (!isFinite(db)) return 0;
		if (mode === "lin") return V.clamp(Math.pow(10, db / 20), 0, 1);
		return V.clamp((db + 54) / 54, 0, 1);
	};

	/* ---------- canvas size ---------- */
	// [value, name, group]: the canvas size menu groups them
	V.CANVAS_PRESETS = [["854x480", "480p (854×480)", "16:9"], ["1280x720", "720p (1280×720)", "16:9"], ["1920x1080", "1080p Full HD (1920×1080)", "16:9"], ["2560x1440", "1440p (2560×1440)", "16:9"], ["3840x2160", "4K (3840×2160)", "16:9"],
		["1080x1920", "Vertical 9:16, 1080×1920 (Shorts, Reels, TikTok)", "Vertical and square"], ["720x1280", "Vertical 9:16, 720×1280", "Vertical and square"], ["1080x1080", "Square 1080×1080", "Vertical and square"], ["1080x1350", "Portrait 4:5, 1080×1350", "Vertical and square"],
		["640x480", "4:3, 640×480", "4:3"], ["1440x1080", "4:3, 1440×1080", "4:3"]];
	V.presetOf = function (w, h) { var k = w + "x" + h; for (var j = 0; j < V.CANVAS_PRESETS.length; j++) if (V.CANVAS_PRESETS[j][0] === k) return k; return "custom"; };
	// "1280x720", "1280 × 720", "1280,720" -> { w, h } (even, 16..7680 x 16..4320) or null
	V.parseSize = function (s) {
		var m = /^\s*(\d{2,5})\s*[x×*,: ]\s*(\d{2,5})\s*$/i.exec(String(s || "")); if (!m) return null;
		var w = +m[1], h = +m[2]; if (w < 16 || h < 16 || w > 7680 || h > 4320) return null;
		return { w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2 };
	};

	/* ---------- time ---------- */
	V.tc = function (t, fps) {   // 1:02:03;15 style (frames after the semicolon)
		if (!(t >= 0)) t = 0; fps = fps || 30;
		var f = Math.floor(t * fps + 1e-6), fr = f % Math.round(fps), s = Math.floor(f / Math.round(fps)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x + ";" + (fr < 10 ? "0" : "") + fr;
	};
	/* preview playback speed (preview only, never the export): from 1 source frame per second (1 / fps) up to 45x */
	V.SPEED_MAX = 45;
	V.speedMin = function (fps) { return 1 / (fps || 30); };
	V.clampSpeed = function (s, fps) { s = +s; if (!isFinite(s) || s <= 0) return 1; return Math.max(V.speedMin(fps), Math.min(V.SPEED_MAX, s)); };
	// one press of - / +: steps of inc (0.05 by default) on a 0.05 grid; below 0.05 the next step down is 1 frame per second
	V.stepSpeed = function (s, dir, fps, inc) {
		inc = inc || 0.05; var min = V.speedMin(fps), n;
		if (dir > 0 && s < 0.05 - 1e-9) n = 0.05;
		else n = dir > 0 ? Math.floor(s / inc + 1e-9) * inc + inc : Math.ceil(s / inc - 1e-9) * inc - inc;   // the next grid value up / down
		if (dir < 0 && n < 0.05 - 1e-9) n = min;
		return V.clampSpeed(Math.round(n * 1e6) / 1e6, fps);
	};
	// typed speeds: 3, 3x, 3×, 2.5, 300%, 1/2, 1 fps, 12fps (frames per second of the source)
	V.parseSpeed = function (txt, fps) {
		var t = String(txt || "").trim().toLowerCase().replace(/,/g, ".").replace(/\s+/g, ""), m;
		if (!t) return null;
		if ((m = /^(\d+(?:\.\d+)?)(?:fps|f\/s|frames?(?:\/s|persecond)?)$/.exec(t))) return V.clampSpeed(+m[1] / (fps || 30), fps);
		if ((m = /^(\d+(?:\.\d+)?)%$/.exec(t))) return +m[1] > 0 ? V.clampSpeed(+m[1] / 100, fps) : null;
		if ((m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)[x×]?$/.exec(t))) return +m[2] > 0 && +m[1] > 0 ? V.clampSpeed(+m[1] / +m[2], fps) : null;
		if ((m = /^[x×]?(\d+(?:\.\d+)?)[x×]?$/.exec(t))) return +m[1] > 0 ? V.clampSpeed(+m[1], fps) : null;
		return null;
	};
	V.speedLabel = function (s, fps) {
		fps = fps || 30; var f = s * fps;
		if (s < 0.05 - 1e-9) return (Math.round(f * 100) / 100) + " fps";
		return s.toFixed(2) + "×";   // always 2 decimals so the box doesn't jump: 11.30×
	};
	V.SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 6, 8, 12, 16, 24, 32, 45];
	// real time left to watch from t to the end at a preview speed -> "24:15" or "1:02:03" (whole seconds, rounded up)
	V.watchLeft = function (t, dur, speed) {
		var r = Math.max(0, (dur || 0) - (t || 0)) / (speed > 0 ? speed : 1), n = Math.ceil(r - 1e-6), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, sec = n % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
	};
	V.short = function (t) { if (!(t >= 0)) t = 0; var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); };
	V.parseTime = function (s, fps) {
		s = String(s || "").trim(); if (!s) return null;
		var fr = 0, m = /;(\d+)$/.exec(s); if (m) { fr = +m[1] / (fps || 30); s = s.slice(0, m.index); }
		var parts = s.split(":").map(Number); if (parts.some(function (x) { return !isFinite(x); })) return null;
		var t = 0; parts.forEach(function (x) { t = t * 60 + x; });
		return t + fr;
	};
	// the "go to" box: 4:23;13, 1:02:03.5, 263, 90s, 2m30s, 1h, ;15 (frames), +10 / -1:00 (from now). Returns seconds or null.
	V.parseGoto = function (s, fps, now) {
		s = String(s || "").trim().replace(/\s+/g, "").replace(/,/g, "."); if (!s) return null;
		fps = fps || 30;
		var rel = 0; if (/^[+-]/.test(s)) { rel = s[0] === "+" ? 1 : -1; s = s.slice(1); if (!s) return null; }
		var t = null, m;
		if ((m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)f)?$/i.exec(s)) && /[hmsf]/i.test(s)) t = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0) / fps;
		else if (/^;\d+$/.test(s)) t = +s.slice(1) / fps;
		else if (/^\d+(?:\.\d+)?(?::\d+(?:\.\d+)?){0,2}(?:;\d+)?$/.test(s)) t = V.parseTime(s, fps);
		if (t == null || !isFinite(t)) return null;
		return rel ? (now || 0) + rel * t : t;
	};
	// every place something starts or ends (clips on shown tracks: hidden layers are skipped, the I / O marks, 0), sorted: for "previous / next clip"
	/* where a MES recording was paused (seconds into its file, written by /notes and /record; m.pz) -> the timeline times inside clip c */
	V.cleanPauses = function (a) {
		if (!Array.isArray(a)) return null; var o = a.map(Number).filter(function (x) { return isFinite(x) && x > 0; }).sort(function (x, y) { return x - y; }).slice(0, 2000);
		return o.length ? o.filter(function (x, i) { return i === 0 || x - o[i - 1] > 1e-3; }) : null;
	};
	V.pauseTimes = function (c, pz) {
		if (!pz || !pz.length || !V.hasSource(c)) return [];
		var e = V.end(c), out = [];
		pz.forEach(function (s) { var t = V.timeAtSrc(c, s); if (t > c.start + 0.02 && t < e - 0.02) out.push(t); });
		return out;
	};
	/* sections of a MES recording (m.sc): [{t: seconds into the file, n: name}], one per section start after the first. "" = no name of its own */
	V.cleanSections = function (a) {
		if (!Array.isArray(a)) return null;
		var o = a.map(function (x) { return x && typeof x === "object" ? { t: +x.t, n: String(x.n || "").slice(0, 80) } : null; }).filter(function (x) { return x && isFinite(x.t) && x.t > 0; })
			.sort(function (x, y) { return x.t - y.t; }).filter(function (x, i, l) { return i === 0 || x.t - l[i - 1].t > 1e-3; }).slice(0, 2000);
		return o.length ? o : null;
	};
	/* where the sections start inside clip c: [{t (timeline), k (section number, 2 = the first mark), n (name shown)}] */
	V.sectionTimes = function (c, sc) {
		var out = []; (sc || []).forEach(function (s, i) { var t = V.pauseTimes(c, [s.t])[0]; if (t != null) out.push({ t: t, k: i + 2, n: s.n || "Section " + (i + 2) }); });
		return out;
	};
	/* the section of the recording that source time s falls in: {k, n} */
	V.sectionAt = function (sc, s1, s) { var k = 0; (sc || []).forEach(function (x, i) { if (s >= x.t - 1e-3) k = i + 1; }); return { k: k + 1, n: (k ? sc[k - 1].n : s1) || "Section " + (k + 1) }; };
	/* every section on the shown layers in time order, for the "Sections" list: [{t, k, n, m (media id), clip}]. A clip gives the section it opens
	 * in and the ones that start inside it; the same section carrying on in the next piece of the same recording is listed once. media(id) -> bin item */
	// what "Play only this part" highlights: the marked part (I to O), else the section at t, else the selected clips, else 10 s from t
	V.pickRange = function (p, media, sel, t) {
		var d = V.duration(p), m = p.marks || {}; if (d < 0.1) return null;
		if (m.in != null && m.out != null && Math.min(m.out, d) - m.in > 0.05) return { a: m.in, b: Math.min(m.out, d), why: "marks" };
		var s = V.sectionList(p, media).filter(function (x) { return x.t < d - 0.05; });
		if (s.length) { var i = -1; s.forEach(function (x, k) { if (x.t <= t + 1e-3) i = k; }); var a = i < 0 ? 0 : s[i].t, b = i + 1 < s.length ? s[i + 1].t : d; if (b - a > 0.05) return { a: a, b: b, why: "section" }; }
		var c = p.clips.filter(function (x) { return (sel || []).indexOf(x.id) >= 0; });
		if (c.length) { var lo = Math.min.apply(null, c.map(function (x) { return x.start; })), hi = Math.max.apply(null, c.map(V.end)); if (hi - lo > 0.05) return { a: lo, b: Math.min(hi, d), why: "clips" }; }
		var st = Math.max(0, Math.min(t, d - 10)); if (d - t > 1) st = t; return { a: st, b: Math.min(d, st + 10), why: "near" };
	};
	V.sectionList = function (p, media) {
		var out = [];
		p.clips.forEach(function (c) {
			var m = media(c.media), tr = V.track(p, c.track); if (!m || !m.sc || !tr || tr.hide || !V.hasSource(c)) return;
			var a = V.sectionAt(m.sc, m.s1, V.srcAt(c, c.start) + 0.03); out.push({ t: c.start, k: a.k, n: a.n, m: c.media, clip: c.id });
			V.sectionTimes(c, m.sc).forEach(function (s) { if (s.k !== a.k) out.push({ t: s.t, k: s.k, n: s.n, m: c.media, clip: c.id }); });
		});
		out.sort(function (x, y) { return x.t - y.t || x.k - y.k; });
		var last = {};
		return out.filter(function (x) { var same = last[x.m] === x.k; last[x.m] = x.k; return !same; });
	};
	/* sections you add yourself: kept in the project as p.sc = { mediaId: { sc, s1 } } (so they undo), over the ones the recording came with */
	V.cleanSecMap = function (o) {
		if (!o || typeof o !== "object" || Array.isArray(o)) return null; var r = {}, any = false;
		Object.keys(o).slice(0, 2000).forEach(function (k) { var x = o[k]; if (!x || typeof x !== "object" || k === "__proto__") return; r[k] = { sc: V.cleanSections(x.sc) || [], s1: String(x.s1 || "").slice(0, 80) }; any = true; });
		return any ? r : null;
	};
	// a new section start at source time s -> the new list, or null when a section starts there already (or at the start of the file)
	V.addSection = function (sc, s, name) {
		s = Math.round(s * 1000) / 1000; if (!(s > 0.05) || (sc || []).some(function (x) { return Math.abs(x.t - s) < 0.05; })) return null;
		return V.cleanSections((sc || []).concat([{ t: s, n: name || "" }]));
	};
	// the section start before / after t in a V.sectionList. back = how far into a section "previous" still goes to that section's own start
	V.sectionStep = function (list, t, dir, back) {
		var j; if (dir > 0) { for (j = 0; j < list.length; j++) if (list[j].t > t + 0.02) return list[j]; return null; }
		for (j = list.length - 1; j >= 0; j--) if (list[j].t < t - (back || 0.02)) return list[j]; return null;
	};
	V.editPoints = function (p, extra) {
		var pts = [0].concat(extra || []);
		p.clips.forEach(function (c) { var tr = V.track(p, c.track); if (!tr || tr.hide) return; pts.push(c.start, V.end(c)); });
		if (p.marks) { if (p.marks.in != null) pts.push(p.marks.in); if (p.marks.out != null) pts.push(p.marks.out); }
		pts.sort(function (a, b) { return a - b; });
		return pts.filter(function (x, i) { return i === 0 || x - pts[i - 1] > 1e-6; });
	};
	V.nextEdit = function (p, t, dir, tol, extra) {
		var pts = V.editPoints(p, extra), e = tol == null ? 1e-3 : tol;
		if (dir > 0) { for (var i = 0; i < pts.length; i++) if (pts[i] > t + e) return pts[i]; return null; }
		for (var j = pts.length - 1; j >= 0; j--) if (pts[j] < t - e) return pts[j]; return null;
	};
	// ruler: a tick every "step" seconds so labels are at least minPx apart
	V.tickStep = function (pps, minPx) {
		var steps = [1 / 30, 1 / 10, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200];
		for (var j = 0; j < steps.length; j++) if (steps[j] * pps >= (minPx || 70)) return steps[j];
		return 86400;
	};
	V.frameSnap = function (t, fps) { return Math.round(t * fps) / fps; };

	/* ---------- AAC settings of a QuickTime (.mov) sound track ----------
	   OBS / QuickTime write a version-1 sound description with the esds box inside a "wave" box, which mp4box.js does not read
	   (codec comes back as plain "mp4a" with no description). bytes = the raw stsd entry (or any bytes holding an esds box).
	   -> { codec: "mp4a.40.2", desc: Uint8Array AudioSpecificConfig } or null. */
	V.esdsAac = function (bytes) {
		var b = bytes, n = b.length, i, p = -1;
		for (i = 4; i + 4 <= n; i++) if (b[i] === 0x65 && b[i + 1] === 0x73 && b[i + 2] === 0x64 && b[i + 3] === 0x73) { p = i + 8; break; } // "esds" + version/flags
		if (p < 0) return null;
		function len() { var l = 0, k = 0, c; do { c = b[p++]; l = (l << 7) | (c & 0x7f); k++; } while ((c & 0x80) && k < 4 && p < n); return l; }
		if (b[p++] !== 0x03) return null;
		len(); p += 2; var fl = b[p++];
		if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + b[p]; if (fl & 0x20) p += 2;
		if (b[p++] !== 0x04) return null;
		len(); var oti = b[p]; p += 13;
		if (b[p++] !== 0x05) return null;
		var l = len(); if (!l || p + l > n) return null;
		var desc = b.slice(p, p + l), aot = desc[0] >> 3;
		if (aot === 31 && l > 1) aot = 32 + (((desc[0] & 7) << 3) | (desc[1] >> 5));
		return { codec: "mp4a." + (oti || 0x40).toString(16) + "." + aot, desc: desc };
	};
	// no esds at all: an AAC-LC AudioSpecificConfig made from the rate and channel count
	V.aacConfig = function (rate, chs) {
		var R = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350], fi = R.indexOf(rate);
		if (fi < 0) return null;
		return { codec: "mp4a.40.2", desc: new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (Math.min(7, chs || 2) << 3)]) };
	};

	/* ---------- undo ---------- */
	V.History = function (max) { this.max = max || 200; this.stack = []; this.labels = []; this.i = -1; };
	V.History.prototype.push = function (s, label) { if (this.i >= 0 && this.stack[this.i] === s) return; this.stack = this.stack.slice(0, this.i + 1); this.labels = this.labels.slice(0, this.i + 1); this.stack.push(s); this.labels.push(label || ""); if (this.stack.length > this.max) { this.stack.shift(); this.labels.shift(); } this.i = this.stack.length - 1; };
	// name of the step Undo would take back / Redo would bring back ("" when unknown)
	V.History.prototype.undoLabel = function () { return this.i > 0 ? this.labels[this.i] || "" : ""; };
	V.History.prototype.redoLabel = function () { return this.i < this.stack.length - 1 ? this.labels[this.i + 1] || "" : ""; };
	V.History.prototype.undo = function () { if (this.i <= 0) return null; this.i--; return this.stack[this.i]; };
	V.History.prototype.redo = function () { if (this.i >= this.stack.length - 1) return null; this.i++; return this.stack[this.i]; };
	V.History.prototype.canUndo = function () { return this.i > 0; };
	V.History.prototype.canRedo = function () { return this.i < this.stack.length - 1; };


	/* ---------- cursor effects for screen recordings (like OpenScreen): highlight, click ripples, a drawn cursor, auto zoom on clicks ----------
	   Recorded cursor data belongs to the media file (m.cur, written by the recorder that made it: MES Notes "This notes page"); clicks marked by
	   hand in the editor belong to the clip (c.mk, undoable). Data: { v:1, p:[ms,x,y, ...] moves, k:[ms,x,y,button, ...] clicks, hid } with x, y
	   in 0..10000 over the whole picture of the file and ms = time in the file. Drawn by the compositor, so preview = export. */
	V.CUR_K = 10000;
	function rows(a, n, max) {
		var out = []; if (!Array.isArray(a)) return out;
		for (var i = 0; i + n <= a.length && out.length < max; i += n) {
			var r = [], bad = false;
			for (var j = 0; j < n; j++) { var x = +a[i + j]; if (!isFinite(x)) { bad = true; break; } r.push(Math.round(x)); }
			if (bad || r[0] < 0) continue;
			r[1] = V.clamp(r[1], -2000, 12000); r[2] = V.clamp(r[2], -2000, 12000); if (n === 4) r[3] = V.clamp(r[3], 0, 2);
			out.push(r);
		}
		out.sort(function (x, y) { return x[0] - y[0]; });
		return out;
	}
	function flatten(r) { var o = []; r.forEach(function (q) { o.push.apply(o, q); }); return o; }
	// cursor data read from a recorder / storage: sane numbers, sorted by time; null when there is nothing
	V.cursorClean = function (d) {
		if (!d || typeof d !== "object") return null;
		var p = flatten(rows(d.p, 3, 400000)), k = flatten(rows(d.k, 4, 20000));
		if (!p.length && !k.length) return null;
		return { v: 1, p: p, k: k, hid: !!d.hid, src: String(d.src || "").slice(0, 20) };
	};
	// the data a clip draws with: the file's recording plus the clicks marked by hand on the clip (c.mk = [[ms, x, y], ...])
	V.curData = function (cur, mk) {
		var hand = Array.isArray(mk) ? mk.filter(function (q) { return Array.isArray(q) && q.length >= 3; }).map(function (q) { return [q[0], q[1], q[2], 0]; }) : [];
		if (!cur && !hand.length) return null;
		if (!hand.length) return cur;
		var k = rows((cur ? cur.k : []).concat(flatten(hand)), 4, 20000);
		return { v: 1, p: cur ? cur.p : [], k: flatten(k), hid: cur ? cur.hid : false, src: cur ? cur.src : "hand" };
	};
	// index of the last row (stride n) with time <= ms, or -1
	function lastAt(a, n, ms) {
		var lo = 0, hi = a.length / n - 1, r = -1;
		while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m * n] <= ms) { r = m; lo = m + 1; } else hi = m - 1; }
		return r;
	}
	// raw position at ms (0..10000): the pointer stays where it was during a long gap and moves only in the last 60 ms before the next sample
	function rawAt(p, ms) {
		var n = p.length / 3, i = lastAt(p, 3, ms);
		if (i < 0) return [p[1], p[2]];
		if (i >= n - 1) return [p[i * 3 + 1], p[i * 3 + 2]];
		var t0 = p[i * 3], t1 = p[i * 3 + 3], a = Math.max(t0, t1 - 60), u = t1 > a ? V.clamp((ms - a) / (t1 - a), 0, 1) : 1;
		return [p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * u, p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * u];
	}
	// where the cursor is at ms in the file: { x, y (0..1 of the picture), idle (ms since it last moved or clicked) }, or null.
	// smooth = window in ms (0 = none): a weighted average of the positions around ms, so a jittery hand looks like a glide
	V.cursorAt = function (d, ms, smooth) {
		if (!d) return null;
		var ki = d.k.length ? lastAt(d.k, 4, ms) : -1, lastClick = ki >= 0 ? d.k[ki * 4] : -Infinity;
		if (!d.p.length) { if (ki < 0) return null; return { x: d.k[ki * 4 + 1] / V.CUR_K, y: d.k[ki * 4 + 2] / V.CUR_K, idle: ms - lastClick, click: true }; }
		var x = 0, y = 0;
		if (smooth > 0) {
			var wsum = 0, N = 9;
			for (var j = 0; j < N; j++) { var off = (j / (N - 1) - 0.5) * smooth, w = 1 - Math.abs(off) / (smooth * 0.5 + 1e-9) * 0.75, q = rawAt(d.p, ms + off); x += q[0] * w; y += q[1] * w; wsum += w; }
			x /= wsum; y /= wsum;
		} else { var r = rawAt(d.p, ms); x = r[0]; y = r[1]; }
		var pi = lastAt(d.p, 3, ms), moved = pi >= 0 ? d.p[pi * 3] : -Infinity;
		// a sample is written only when the pointer moves, so the time since the last one (or the last click) is how long it has been still
		return { x: x / V.CUR_K, y: y / V.CUR_K, idle: ms - Math.max(moved, lastClick) };
	};
	// clicks that happened in the last dur ms before ms: [{ x, y, age (ms), b }]
	V.clicksAt = function (d, ms, dur) {
		var out = []; if (!d || !d.k.length) return out;
		for (var i = lastAt(d.k, 4, ms); i >= 0; i--) { var age = ms - d.k[i * 4]; if (age > dur) break; out.push({ x: d.k[i * 4 + 1] / V.CUR_K, y: d.k[i * 4 + 2] / V.CUR_K, age: age, b: d.k[i * 4 + 3] }); }
		return out;
	};
	// picture point (0..1 of a mw x mh file) -> frame pixels for a clip placed as r = V.place(...); k = frame px per file px
	V.mediaToFrame = function (r, mx, my, mw, mh) { var kx = r.dw / Math.max(1e-9, r.sw), ky = r.dh / Math.max(1e-9, r.sh); return { x: r.dx + (mx * mw - r.sx) * kx, y: r.dy + (my * mh - r.sy) * ky, k: kx }; };
	// frame pixels -> picture point (0..1); rot = the clip's turn in degrees (about the middle of r)
	V.frameToMedia = function (r, fx, fy, mw, mh, rot) {
		if (rot) { var q = V.rotPt(fx, fy, r.dx + r.dw / 2, r.dy + r.dh / 2, -rot); fx = q.x; fy = q.y; }
		return { x: (r.sx + (fx - r.dx) * r.sw / Math.max(1e-9, r.dw)) / mw, y: (r.sy + (fy - r.dy) * r.sh / Math.max(1e-9, r.dh)) / mh };
	};
	// a clip's cursor-effect settings (c.cfx), defaults filled in; cursor = draw our own (bigger) cursor, on by default when the recording hid the real one
	V.CFX_COLORS = ["#facc15", "#ef4444", "#22c55e", "#3b82f6", "#ffffff", "#a855f7"];
	V.cfxOf = function (c, d) {
		var o = Object.assign({ on: true, hl: true, ripple: true, cursor: !!(d && d.hid), size: 1, color: "#facc15", smooth: true, idle: true }, c && c.cfx || {});
		o.on = o.on !== false; o.size = V.clamp(isFinite(+o.size) ? +o.size : 1, 0.3, 4); if (!/^#[0-9a-f]{6}$/i.test(o.color)) o.color = "#facc15";
		return o;
	};
	V.RIPPLE_MS = 650; V.IDLE_MS = 2500;
	// what to draw at ms for settings o: { pos: {x,y} or null, a (0..1: fades out when the cursor rests), ripples: [{x,y,u (0..1 grown)}] }
	V.cfxFrame = function (d, ms, o) {
		if (!d || !o || !o.on) return null;
		var cur = V.cursorAt(d, ms, o.smooth ? 110 : 0), a = 1;
		if (cur && o.idle && !cur.click) a = 1 - V.clamp((cur.idle - V.IDLE_MS) / 500, 0, 1);
		if (cur && cur.click) a = 1 - V.clamp((cur.idle - 900) / 400, 0, 1);   // no movement recorded: show the spot only around each click
		var rip = o.ripple ? V.clicksAt(d, ms, V.RIPPLE_MS).map(function (q) { return { x: q.x, y: q.y, u: q.age / V.RIPPLE_MS }; }) : [];
		return { pos: cur && a > 0 ? { x: cur.x, y: cur.y } : null, a: a, ripples: rip };
	};

	/* auto zoom on clicks: clicks close together in time are one "session" (zoom in a little before the first, hold, pan to each new spot,
	   zoom out after the last); returns plain animations (kind "autozoom") that are edited like any other afterwards */
	V.AUTOZOOM = { zoom: 2, lead: 0.4, hold: 1.4, tin: 0.7, tout: 0.7, gap: 2.5, ease: "inout" };
	// sessions in clip seconds: [{ a, b, stops: [{ t, x, y }] }] (x, y = 0..1 of the file's picture)
	V.autoZoomPlan = function (d, c, o) {
		o = Object.assign({}, V.AUTOZOOM, o || {});
		if (!d || !d.k.length) return [];
		var sp = c.speed || 1, len = V.dur(c), pts = [];
		for (var i = 0; i < d.k.length; i += 4) { var s = d.k[i] / 1000; if (s < c.in - 1e-6 || s > c.out + 1e-6) continue; pts.push({ t: (s - c.in) / sp, x: d.k[i + 1] / V.CUR_K, y: d.k[i + 2] / V.CUR_K }); }
		var out = [], cur = null, near = 0.3 / o.zoom;   // a click this far from the stop's centre (share of the picture) gets its own stop (a pan)
		pts.forEach(function (p) {
			var a = Math.max(0, p.t - o.lead - o.tin);
			if (cur && (p.t - cur.last <= o.gap || a < cur.last + o.hold + o.tout)) {
				var st = cur.stops[cur.stops.length - 1];
				if (Math.hypot(p.x - st.x, p.y - st.y) <= near) { st.n++; st.x += (p.x - st.x) / st.n; st.y += (p.y - st.y) / st.n; }
				else cur.stops.push({ t: p.t, x: p.x, y: p.y, n: 1 });
				cur.last = p.t; return;
			}
			if (cur) out.push(cur);
			cur = { a: a, last: p.t, stops: [{ t: p.t, x: p.x, y: p.y, n: 1 }] };
		});
		if (cur) out.push(cur);
		return out.map(function (s) { return { a: s.a, b: Math.min(len, s.last + o.hold + o.tout), stops: s.stops.map(function (q) { return { t: q.t, x: q.x, y: q.y }; }) }; });
	};
	// the animations for a plan: s = the clip's own state, mw x mh the file, W x H the frame
	V.autoZoomAnims = function (plan, c, mw, mh, W, H, o) {
		o = Object.assign({}, V.AUTOZOOM, o || {});
		var s = V.baseState(c), pos = { x: s.x, y: s.y, scale: s.scale, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } }, r = V.place(mw, mh, pos, W, H), len = V.dur(c), out = [];
		function rectAt(q) { var f = V.mediaToFrame(r, q.x, q.y, mw, mh); return V.frameRect(f.x, f.y, W / o.zoom, W, H); }
		plan.forEach(function (ses) {
			var end = -1;
			ses.stops.forEach(function (q, i) {
				var d = o.tin, t = Math.max(0, q.t - o.lead - d);
				if (i > 0) t = Math.max(t, end + 0.05);
				if (t + d > len) d = Math.max(0.1, len - t);
				if (t >= len - 0.05) return;
				out.push({ id: V.uid("a"), t: Math.round(t * 1000) / 1000, d: Math.round(d * 1000) / 1000, ease: o.ease, kind: "autozoom", to: V.zoomToRect(s, rectAt(q), W, H) });
				end = t + d;
			});
			if (end < 0) return;
			var last = ses.stops[ses.stops.length - 1].t, ot = Math.max(end + 0.05, last + o.hold), od = o.tout;
			if (ot + od > len) { ot = Math.max(end + 0.02, len - od); od = Math.max(0.1, len - ot); }
			if (ot < len - 0.05) out.push({ id: V.uid("a"), t: Math.round(ot * 1000) / 1000, d: Math.round(od * 1000) / 1000, ease: o.ease, kind: "autozoom", to: { x: s.x, y: s.y, scale: s.scale } });
		});
		return out;
	};
	// a clip's animations with the auto zooms replaced (other animations kept when they don't overlap a new zoom)
	V.withAutoZoom = function (c, auto) {
		var keep = (c.anims || []).filter(function (a) { return a.kind !== "autozoom" && !auto.some(function (z) { return a.t < z.t + z.d && z.t < a.t + a.d; }); });
		var all = keep.concat(auto).sort(function (x, y) { return x.t - y.t; });
		return all.length ? all : null;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = V;
	root.MESVed = V;
})(typeof window !== "undefined" ? window : globalThis);
