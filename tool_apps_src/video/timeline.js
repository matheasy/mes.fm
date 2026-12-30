/* MES Video Editor timeline: tracks (video above, audio below), clips with thumbnails / waveforms, drag to move (snapping, no overlaps),
 * drag an edge to trim, click / drag the ruler to move the playhead, Ctrl + wheel or the slider to zoom, I / O marks, drop media from the bin. */
(function () {
	"use strict";
	// layer eye: an open eye when the layer shows; a dimmed eye with a red line across it when hidden
	var EYE_PATH = '<path d="M1.5 8C3.2 4.9 5.4 3.4 8 3.4s4.8 1.5 6.5 4.6C12.8 11.1 10.6 12.6 8 12.6S3.2 11.1 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.3" fill="currentColor"/>';
	var EYE_ON = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">' + EYE_PATH + "</svg>";
	var EYE_OFF = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><g opacity=".45">' + EYE_PATH + '</g><path d="M2.5 13.5 13.5 2.5" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/></svg>';
	var VE = window.VE; if (!VE) return;
	var V = VE.V, $ = function (id) { return document.getElementById(id); };
	var HEAD = 150, RULER = 26;
	var sc = $("vd-tlscroll"), inner = $("vd-tlinner"), rulerC = $("vd-ruler"), rows = $("vd-rows"), ph = $("vd-playhead"), markEl = $("vd-markzone");
	var T = VE.tl = { snap: true, wave: "db", vlook: "ov" };
	function x2t(clientX) { var b = sc.getBoundingClientRect(); return Math.max(0, (clientX - b.left + sc.scrollLeft - HEAD) / VE.pps); }
	function t2x(t) { return HEAD + t * VE.pps; }
	T.x2t = x2t;

	/* ---------- render ---------- */
	/* ---------- group tabs (Camtasia): Main timeline > Group 1 > ... over the layers while a group is open ---------- */
	var tlBox = $("vd-tl"), gtabs = document.createElement("div"); gtabs.className = "vd-gtabs"; gtabs.id = "vd-gtabs"; gtabs.hidden = true; tlBox.insertBefore(gtabs, tlBox.firstChild);
	function renderTabs() {
		var trail = VE.groupTrail ? VE.groupTrail() : [];
		tlBox.classList.toggle("has-gtabs", trail.length > 0); gtabs.hidden = !trail.length; if (!trail.length) { gtabs.innerHTML = ""; return; }
		var h = '<button type="button" class="vd-gtab" data-glevel="0" title="Back to the main timeline (Esc)">&#9664; Main timeline</button>';
		trail.forEach(function (g, i) { var last = i === trail.length - 1; h += '<span class="vd-gsep" aria-hidden="true">&#8250;</span>' + (last ? '<span class="vd-gtab is-on" title="You are editing what is inside this group. The preview shows only the group.">&#9635; ' + VE.esc(g.name || "Group") + '</span>' : '<button type="button" class="vd-gtab" data-glevel="' + (i + 1) + '">&#9635; ' + VE.esc(g.name || "Group") + "</button>"); });
		h += '<span class="vd-gnote">Editing inside the group: the preview shows only the group.</span><button type="button" class="vd-gtab vd-gclose" data-glevel="' + (trail.length - 1) + '" title="Close this group (Esc)">Close group &times;</button>';
		gtabs.innerHTML = h;
	}
	gtabs.addEventListener("click", function (e) { var b = e.target.closest("[data-glevel]"); if (b) VE.leaveGroup(+b.getAttribute("data-glevel")); });
	VE.on("scope", function () { renderTabs(); setTimeout(function () { if (T.reveal) T.reveal(VE.t); }, 0); });
	// a layer with video clips that have sound and show the sound over their pictures: gets the sound-height slider in its header
	function hasVsnd(p, tr) { var look = V.VLOOKS[tr.vw] ? tr.vw : T.vlook; return look === "ov" && p.clips.some(function (c) { return c.track === tr.id && c.type === "video" && VE.hasSound(c); }); }
	T.render = function () {
		renderTabs();
		var p = VE.P, dur = V.duration(p), total = Math.max(dur + 20, (sc.clientWidth - HEAD) / VE.pps + 5);
		inner.style.width = (HEAD + total * VE.pps) + "px";
		var html = "", sel = {}; VE.sel.forEach(function (i) { sel[i] = 1; });
		p.tracks.forEach(function (tr) {
			var h = V.rowH(tr, p), canDel = p.tracks.length > 1 && !p.clips.some(function (c) { return c.track === tr.id; }), snd = V.soundOnly(p, tr), hasSnd = p.clips.some(function (c) { return c.track === tr.id && (c.type === "audio" || (c.type === "video" && VE.hasSound(c))); });
			html += '<div class="vd-trow vd-trow--' + (snd ? "a" : "v") + (tr.hide || tr.mute ? " is-off" : "") + (tr.lock ? " is-lock" : "") + (tr.mag ? " is-mag" : "") + '" data-track="' + tr.id + '" style="height:' + h + 'px">' +
				'<div class="vd-thead"><span class="vd-tgrip" title="Drag to move this layer up or down" aria-hidden="true"></span><span class="vd-tname" title="Double-click to rename. Drag the empty part of this header up or down to move the layer; right-click for more">' + VE.esc(tr.name) + "</span><span class=\"vd-tbtns\">" +
				(snd ? "" : '<button type="button" data-tact="hide" aria-pressed="' + !!tr.hide + '" title="' + (tr.hide ? "Show" : "Hide") + ' the pictures on this layer">' + (tr.hide ? EYE_OFF : EYE_ON) + "</button>") +
				'<button type="button" data-tact="mute" aria-pressed="' + !!tr.mute + '" title="' + (tr.mute ? "Unmute" : "Mute") + ' this layer">' + (tr.mute ? "&#128263;" : "&#128266;") + "</button>" +
				'<button type="button" data-tact="lock" aria-pressed="' + !!tr.lock + '" title="' + (tr.lock ? "Unlock" : "Lock") + ' this layer">' + (tr.lock ? "&#128274;" : "&#128275;") + "</button>" +
				'<button type="button" data-tact="mag" aria-pressed="' + !!tr.mag + '" title="' + (tr.mag ? "Magnetic layer: clips close up with no gaps (click to turn off)" : "Make this layer magnetic: clips close up to the left with no gaps") + '"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 2h3v6a2 2 0 0 0 4 0V2h3v6a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M3 2h3v2H3zM10 2h3v2h-3z" fill="#f87171"/></svg></button>' +
				(canDel ? '<button type="button" data-tact="del" title="Delete this empty layer">&times;</button>' : "") + "</span>" + (h >= 70 && hasSnd ? '<span class="vd-tsub">' + (T.wave === "db" ? "dB scale" : "linear scale") + "</span>" : "") +
				(h >= 52 && hasVsnd(p, tr) ? '<label class="vd-twh" title="How much of the video clips the sound covers: drag left for a thinner band (see the pictures better), right to cover the whole clip. Double-click: back to normal."><span aria-hidden="true">&#8597;</span><input type="range" min="15" max="100" step="5" value="' + (tr.wh || 60) + '" data-twh="' + tr.id + '" aria-label="Sound height over the video clips on ' + VE.esc(tr.name) + '"></label>' : "") + "</div><div class=\"vd-lane\">";
			V.onTrack(p, tr.id).forEach(function (c) {
				var m = VE.media(c.media), x = c.start * VE.pps, w = Math.max(4, V.dur(c) * VE.pps), label = c.type === "text" ? (c.text && c.text.cap ? "CC  " + (c.text.s || "") : c.text && c.text.tm ? "\u23F1  " + V.titleStr(c, c.start) + (c.text.tm.mode === "down" ? " \u2192 0" : " \u2192") : "T  " + (c.text && c.text.s || "").split("\n")[0]) : V.isGroup(c) ? "\u25A3  " + (c.name || "Group") + " \u00B7 " + c.sub.clips.length + " clip" + (c.sub.clips.length === 1 ? "" : "s") : c.type === "shape" ? (c.shape && c.shape.k === "fx" ? "\u26A1  " : V.isBg(c) ? "\u2728  " : "\u25B2  ") + V.shapeName(c) + (c.shape && c.shape.k === "badge" ? " " + c.shape.n : "") : m && m.state !== "missing" ? (m.sc ? "\u2691 " + V.sectionAt(m.sc, m.s1, c.in + 0.03).n + " \u00B7 " : "") + m.name : "⚠ missing file (fix it in Media)";
				var badges = (c.link ? "🔗 " : "") + (c.grp ? "📎 " : "") + (c.speed && c.speed !== 1 ? c.speed + "×  " : "") + (c.clean && c.clean.key ? "✓ clean  " : "") + (V.afxOn(c) ? "fx  " : "") + (c.mute ? "muted  " : "") + (c.type === "video" && c.noAudio ? "no sound  " : "");
				html += '<div class="vd-clip vd-clip--' + c.type + (sel[c.id] ? " is-sel" : "") + (m && m.state === "missing" ? " is-missing" : "") + (c.grp ? " is-grp" : "") + '" data-id="' + c.id + '" style="left:' + x + "px;width:" + w + 'px" title="' + VE.esc(label) + " · " + V.short(V.dur(c)) + (V.isGroup(c) ? " · double-click to open it" : "") + (V.hasSource(c) ? " · from " + VE.esc(V.srcText(c, p.fps)) + " of the file" : "") + '">' +
					(c.xin > 0 ? '<i class="vd-xf" style="width:' + c.xin * VE.pps + 'px"></i>' : "") +
					'<canvas class="vd-cc" data-h="' + (h - 4) + '"></canvas><span class="vd-cl">' + VE.esc(badges + label) + "</span>" + (V.hasSource(c) && w >= 150 && h >= 40 ? '<span class="vd-cst">' + VE.esc(V.srcText(c, p.fps)) + "</span>" : "") +
					(V.isGroup(c) && w >= 46 ? '<button type="button" class="vd-gopen" data-gopen="' + c.id + '" title="Open this group to edit what is inside (or double-click it)">Open &#9656;</button>' : "") + (c.fin > 0 ? '<i class="vd-fade vd-fade--in" style="width:' + c.fin * VE.pps + 'px"></i>' : "") + (c.fout > 0 ? '<i class="vd-fade vd-fade--out" style="width:' + c.fout * VE.pps + 'px"></i>' : "") + animMarks(c, w) + busyMark(c) + "</div>";
			});
			html += '</div><i class="vd-rgrip" data-rgrip="' + tr.id + '" title="Drag the top edge to make this layer taller or shorter (double-click: normal height)"></i></div>';
		});
		rows.innerHTML = html;
		rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); });
		var mk = p.marks || {};
		if (mk.in != null && mk.out != null && mk.out > mk.in) { markEl.hidden = false; markEl.style.left = t2x(mk.in) + "px"; markEl.style.width = (mk.out - mk.in) * VE.pps + "px"; }
		else markEl.hidden = true;
		drawRuler(); T.playhead(); T.range();
	};
	var prEl = $("vd-prange"), prZ = $("vd-przone");
	T.range = function () {
		var r = VE.preview && VE.preview.range; prEl.hidden = prZ.hidden = !r; if (!r) return;
		[prEl, prZ].forEach(function (x) { x.style.left = t2x(r.a) + "px"; x.style.width = (r.b - r.a) * VE.pps + "px"; });
	};
	VE.on("range", T.range);
	// a clip whose sound is being cleaned right now: striped overlay + how far it is (VE.cleanBusy[id] = 0..1, kept up to date by app.js)
	function busyMark(c) { var f = VE.cleanBusy && VE.cleanBusy[c.id]; if (f == null) return ""; var pc = Math.round(f * 100); return '<i class="vd-busy" style="--p:' + pc + '%" title="Removing background noise from this clip"><s></s><b>Removing noise ' + pc + '%</b></i>'; }
	// each animation is an arrow across the middle of its clip: a dot at its start, an arrowhead at its end
	function animMarks(c, w) {
		if (!c.anims || c.type === "audio") return "";
		return c.anims.map(function (a, i) {
			var x = a.t * VE.pps, aw = Math.max(22, a.d * VE.pps), n = c.anims.length > 1 ? 2 : 1, dy = n > 1 ? (i % 2 ? 13 : -13) : 0; if (x + aw < 0 || x > w) return "";
			return '<i class="vd-an-mk' + (VE.animSel === a.id ? " is-sel" : "") + '" data-aid="' + VE.esc(a.id) + '" style="left:' + x + "px;width:" + aw + "px;top:calc(50% - 11px + " + dy + 'px)" title="' + VE.esc(V.animName(a)) + " · " + (Math.round(a.d * 100) / 100) + ' s. Drag to move, drag an end to change its length, click to jump to its end (and select it: Delete removes just this animation)."><u></u><s></s><b></b></i>';
		}).join("");
	}
	// the canvas only covers the part of the clip that is on screen (plus a screen on each side), drawn at real size: a long clip zoomed
	// in is never one huge stretched picture. Scrolling repaints a clip when the view leaves the part it has painted.
	function view() { var m = sc.clientWidth || 800; return { v0: sc.scrollLeft - HEAD - m, v1: sc.scrollLeft - HEAD + 2 * m }; }
	function paintClip(el, force) {
		var c = V.clip(VE.P, el.getAttribute("data-id")); if (!c) return;
		var cv = el.querySelector("canvas"), m = VE.media(c.media), x0 = c.start * VE.pps, w = Math.max(4, V.dur(c) * VE.pps), vw = view();
		var a = Math.max(0, Math.floor(vw.v0 - x0)), b = Math.min(Math.ceil(w), Math.ceil(vw.v1 - x0));
		if (!force && cv._a != null && cv._a <= Math.max(0, sc.scrollLeft - HEAD - x0) && cv._b >= Math.min(w, sc.scrollLeft - HEAD + sc.clientWidth - x0)) return;
		if (b <= a) { cv.style.display = "none"; cv._a = cv._b = null; return; }
		var dpr = Math.min(2, window.devicePixelRatio || 1), H = +cv.getAttribute("data-h") || el.clientHeight, W = b - a;
		cv.style.display = ""; cv.style.left = a + "px"; cv.style.width = W + "px"; cv.style.right = "auto";
		cv.width = Math.min(16384, Math.round(W * dpr)); cv.height = Math.round(H * dpr); cv._a = a; cv._b = b;
		var g = cv.getContext("2d"); g.setTransform(cv.width / W, 0, 0, dpr, -a * cv.width / W, 0); g.clearRect(a, 0, W, H);
		var tiny = w < 26;   // squeezed far out: plain coloured block (pictures / waveform come back when zoomed in)
		if (tiny) return;
		if (V.isGroup(c)) { paintGroup(g, c, a, b, H); return; }
		var tk = V.track(VE.P, c.track), look = (tk && V.VLOOKS[tk.vw] ? tk.vw : T.vlook) || "ov", snd = VE.hasSound(c) && m && (m.wave || m.peaks);
		if (c.type !== "video") look = "ov";
		if (c.type === "video" && m && m.thumbImg && m.thumbTimes) {
			var th = look === "strip" && snd ? H - 18 : H, tw = Math.max(8, th * m.thumbW / m.thumbH);
			if (look === "snd" && snd) g.globalAlpha = 0.28;
			for (var x = Math.floor(a / tw) * tw; x < b; x += tw) {
				var s = V.srcAt(c, c.start + (x + tw / 2) / VE.pps), idx = nearest(m.thumbTimes, s);
				g.drawImage(m.thumbImg, idx * m.thumbW, 0, m.thumbW, m.thumbH, x, 0, tw, th);
			}
			g.globalAlpha = 1;
		} else if (c.type === "image" && m && m.bitmap) {
			var ih = H, iw = ih * m.w / m.h; for (var x2 = Math.floor(a / (iw + 6)) * (iw + 6); x2 < b; x2 += iw + 6) g.drawImage(m.bitmap, x2, 0, iw, ih);
		}
		if (snd && look !== "pics") {
			if (c.type === "audio" || look === "snd") paintWave(g, c, m, a, b, 0, H, true);
			else if (look === "strip" || H < 30) { g.fillStyle = "rgba(2,6,23,0.6)"; g.fillRect(a, H - 18, W, 18); paintWave(g, c, m, a, b, H - 18, 18, false); }
			else {
				// over the pictures: a dark fade from the middle down so the waveform reads on any picture, the sound in the lower ~60%
				var share = tk && tk.wh ? tk.wh / 100 : (H >= 90 ? 0.58 : 0.66), hh = Math.max(12, Math.min(H, Math.round(H * share))), top = H - hh, gr = g.createLinearGradient(0, top - hh * 0.25, 0, H);
				gr.addColorStop(0, "rgba(2,6,23,0)"); gr.addColorStop(0.35, "rgba(2,6,23,0.5)"); gr.addColorStop(1, "rgba(2,6,23,0.72)");
				g.fillStyle = gr; g.fillRect(a, top - hh * 0.25, W, hh * 1.25);
				paintWave(g, c, m, a, b, top, hh, "ov");
			}
		}
		if (m && m.pz && VE.showPauses) paintPauses(g, c, m, a, b, H);
		if (m && m.sc) paintSections(g, c, m, a, b, H);
	}
	// where a section of the recording starts (MES recorders): a solid violet line with a flag, the section's number and name when there is room
	function paintSections(g, c, m, A, B, H) {
		var l = V.sectionTimes(c, m.sc), y = H >= 44 ? 16 : 0; if (!l.length) return;   // under the name of the clip when there is room
		g.save(); g.font = "bold 10px system-ui,sans-serif"; g.textBaseline = "middle";
		l.forEach(function (s, i) {
			var x = Math.round((s.t - c.start) * VE.pps) + 0.5, next = i + 1 < l.length ? (l[i + 1].t - c.start) * VE.pps : B; if (x < A - 160 || x > B + 12) return;
			var full = s.k + (s.n === "Section " + s.k ? "" : " · " + s.n), room = Math.min(150, next - x - 4), txt = g.measureText(full).width + 9 <= room ? full : String(s.k), w = g.measureText(txt).width + 9;
			if (txt !== full && room > 60) { var cut = full; while (cut.length > 4 && g.measureText(cut + "…").width + 9 > room) cut = cut.slice(0, -1); txt = cut + "…"; w = g.measureText(txt).width + 9; }
			g.fillStyle = "#7c3aed"; g.fillRect(x - 1, 0, 2, H); g.fillStyle = "rgba(255,255,255,0.85)"; g.fillRect(x - 2, 0, 1, H); g.fillStyle = "#7c3aed"; g.fillRect(x - 1, y, w, 14);
			g.fillStyle = "#fff"; g.fillText(txt, x + 4, y + 7.5);
		});
		g.restore();
	}
	// where the recording was paused (MES recorders): an amber dashed line with a small ❚❚ tag at the top
	function paintPauses(g, c, m, A, B, H) {
		V.pauseTimes(c, m.pz).forEach(function (t) {
			var x = Math.round((t - c.start) * VE.pps) + 0.5; if (x < A - 12 || x > B + 12) return;
			g.save(); g.strokeStyle = "rgba(251,191,36,0.95)"; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.setLineDash([]);
			g.fillStyle = "#fbbf24"; g.fillRect(x - 7, 1, 14, 11); g.fillStyle = "#1f2937"; g.fillRect(x - 3.5, 3, 2.2, 7); g.fillRect(x + 1.3, 3, 2.2, 7); g.restore();
		});
	}
	// a group: a small bar per clip inside it, one row per layer inside, coloured by kind (what you would see opening it)
	var GCOL = { video: "#60a5fa", audio: "#6ee7b7", image: "#c4b5fd", text: "#fbbf24", shape: "#fb7185", group: "#e2e8f0" };
	function paintGroup(g, c, A, B, H) {
		var sub = c.sub, tr = sub.tracks, n = Math.max(1, tr.length), top = 16, rh = Math.max(3, Math.min(14, (H - top - 2) / n));
		tr.forEach(function (t, i) {
			var y = top + i * rh;
			g.fillStyle = "rgba(2,6,23,0.35)"; g.fillRect(A, y, B - A, rh - 1);
			sub.clips.forEach(function (q) {
				if (q.track !== t.id) return;
				var x0 = (q.start - c.in) * VE.pps, x1 = (V.end(q) - c.in) * VE.pps; if (x1 < A || x0 > B) return;
				g.fillStyle = GCOL[q.type] || "#cbd5e1"; g.globalAlpha = t.hide && q.type !== "audio" ? 0.35 : 0.85;
				g.fillRect(Math.max(A, x0), y + 1, Math.max(1, Math.min(B, x1) - Math.max(A, x0) - 1), rh - 3);
			});
			g.globalAlpha = 1;
		});
	}
	var scrollRaf = 0;
	function repaintVisible() { scrollRaf = 0; rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el); }); }
	// peak (light) and RMS (solid) of the clip's sound, mirrored; dB scale by default so quiet parts show too. With audio effects on, the
	// original is drawn faint and the processed sound over it; red ticks where it would clip
	function paintWave(g, c, m, A, B, top, hh, big) {
		var ov = big === "ov"; if (ov) big = false;
		var mode = T.wave, mid = top + hh / 2, half = hh / 2 - 1, vdb = V.db(c.vol == null ? 1 : c.vol), env = V.afxOn(c) ? VE.fxEnv(c) : null, w = m.wave, wr = (m.wave && m.wave.r) || 50, dim = c.mute ? 0.35 : 1;
		if (!isFinite(vdb)) vdb = -120;
		if (big && hh >= 56) {
			g.save(); g.font = "9px Arial, sans-serif"; g.textBaseline = "middle";
			(mode === "db" ? [0, -6, -12, -24, -48] : [0, -6, -12]).forEach(function (d) {
				var y = V.waveY(d, mode) * half; g.fillStyle = d === 0 ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.10)";
				g.fillRect(A, Math.round(mid - y), B - A, 1); g.fillRect(A, Math.round(mid + y), B - A, 1);
				if (d < 0 && y > 9 && y < half - 4) { g.fillStyle = "rgba(255,255,255,0.5)"; g.fillText(String(d), Math.max(3, sc.scrollLeft - HEAD - c.start * VE.pps + 3), mid - y + 6); }
			});
			g.restore();
		}
		g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(A, Math.round(mid), B - A, 1);
		var cols = env ? ["rgba(255,255,255,0.16)", "rgba(110,231,183,0.75)", "#d1fae5"] : ov ? [null, "rgba(186,230,253,0.55)", "rgba(240,249,255,0.88)"] : big ? [null, "rgba(110,231,183,0.62)", "#a7f3d0"] : [null, "rgba(125,211,252,0.55)", "#7dd3fc"];
		// zoomed in past the stored 200-a-second levels: work each pixel out from the decoded sound itself, so it stays sharp
		var fine = Math.abs(V.srcAt(c, c.start + (A + 1) / VE.pps) - V.srcAt(c, c.start + A / VE.pps)) < 1 / 160;
		for (var px = A; px < B; px++) {
			var s0 = V.srcAt(c, c.start + px / VE.pps), s1 = V.srcAt(c, c.start + (px + 1) / VE.pps), i0 = Math.max(0, Math.floor(s0 * (w ? wr : 50))), i1 = Math.max(i0 + 1, Math.floor(s1 * (w ? wr : 50))), pk = -Infinity, rm = -Infinity;
			var buf = fine ? VE.pcmNow(m, s0) : null;
			if (buf) {
				var j0 = Math.max(0, Math.floor((s0 - buf.start) * buf.rate)), j1 = Math.max(j0 + 1, Math.ceil((s1 - buf.start) * buf.rate)), mx = 0, e = 0, cnt = 0;
				for (var ch = 0; ch < buf.ch.length; ch++) { var xs = buf.ch[ch]; for (var j = j0, je = Math.min(xs.length, j1); j < je; j++) { var v = xs[j]; e += v * v; cnt++; if (v > mx) mx = v; else if (-v > mx) mx = -v; } }
				if (!cnt) continue;
				pk = V.db(mx); rm = V.db(Math.sqrt(e / cnt));
			} else if (w) { for (var i = i0; i < i1 && i < w.pk.length; i++) { var a = V.decDb(w.pk[i]), b = V.decDb(w.rms[i]); if (a > pk) pk = a; if (b > rm) rm = b; } }
			else { var mx = 0; for (var i2 = i0; i2 < i1 && i2 < m.peaks.length; i2++) if (m.peaks[i2] > mx) mx = m.peaks[i2]; pk = V.db(Math.pow(mx / 255, 2)); rm = pk - 9; }
			if (!isFinite(pk)) continue;
			pk += vdb; rm += vdb;
			var eg = env ? V.db(V.envAt(env, (s0 + s1) / 2)) : 0, ph = V.waveY(pk + eg, mode) * half * dim, rh = V.waveY(rm + eg, mode) * half * dim;
			if (env) { var oh = V.waveY(pk, mode) * half * dim; g.fillStyle = cols[0]; g.fillRect(px, mid - oh, 1, oh * 2); }
			if (ph > 0.3) { g.fillStyle = cols[1]; g.fillRect(px, mid - ph, 1, ph * 2); }
			if (rh > 0.3) { g.fillStyle = cols[2]; g.fillRect(px, mid - rh, 1, rh * 2); }
			if ((big || ov) && pk + eg > -0.5) { g.fillStyle = "#ef4444"; g.fillRect(px, top, 1, 3); g.fillRect(px, top + hh - 3, 1, 3); }
		}
	}
	function nearest(arr, v) { var lo = 0, hi = arr.length - 1; while (lo < hi) { var mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } if (lo > 0 && Math.abs(arr[lo - 1] - v) < Math.abs(arr[lo] - v)) lo--; return lo; }
	function drawRuler() {
		var w = sc.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
		rulerC.width = Math.round(w * dpr); rulerC.height = Math.round(RULER * dpr); rulerC.style.width = w + "px"; rulerC.style.left = sc.scrollLeft + "px";
		var g = rulerC.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, RULER);
		var step = V.tickStep(VE.pps, 80), t0 = Math.max(0, (sc.scrollLeft - HEAD) / VE.pps), t1 = t0 + w / VE.pps, sub = step / 5;
		g.fillStyle = getComputedStyle(rulerC).color || "#cbd5e1"; g.font = "11px Arial, sans-serif"; g.textBaseline = "top";
		for (var t = Math.floor(t0 / sub) * sub; t <= t1 + step; t += sub) {
			var x = t2x(t) - sc.scrollLeft; if (x < HEAD - 1) continue;
			var major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
			g.fillRect(Math.round(x), major ? 12 : 19, 1, major ? 14 : 7);
			if (major) g.fillText(step < 1 ? V.tc(t, VE.P.fps) : V.short(t).replace(/\.0$/, ""), x + 3, 1);
		}
		var mk = VE.P.marks || {};
		[["in", "I"], ["out", "O"]].forEach(function (q) { var v = mk[q[0]]; if (v == null) return; var x = t2x(v) - sc.scrollLeft; if (x < HEAD) return; g.fillStyle = "#facc15"; g.fillRect(x - 1, 0, 2, RULER); g.fillText(q[1], x + 3, 13); });
	}
	T.playhead = function () {
		var x = t2x(VE.t); ph.style.left = x + "px";
		if (VE.preview && VE.preview.playing) { var v0 = sc.scrollLeft + HEAD, v1 = sc.scrollLeft + sc.clientWidth; if (x > v1 - 40 || x < v0) sc.scrollLeft = Math.max(0, x - HEAD - 60); }
	};
	// scroll the timeline so time t is on screen (keyboard / button jumps)
	T.reveal = function (t) { var x = t2x(t), v0 = sc.scrollLeft + HEAD, v1 = sc.scrollLeft + sc.clientWidth; if (x < v0 + 20 || x > v1 - 20) sc.scrollLeft = Math.max(0, x - HEAD - (sc.clientWidth - HEAD) / 3); };
	sc.addEventListener("scroll", function () { drawRuler(); if (!scrollRaf) scrollRaf = requestAnimationFrame(repaintVisible); });
	T.zoom = function (pps, aroundClientX) {
		var old = VE.pps, b = sc.getBoundingClientRect(), ax = aroundClientX == null ? b.left + HEAD + (sc.clientWidth - HEAD) / 2 : aroundClientX, at = x2t(ax);
		VE.pps = V.clamp(pps, VE.PPS_MIN || 0.01, 600); T.render();
		sc.scrollLeft = Math.max(0, HEAD + at * VE.pps - (ax - b.left));
		VE.emit("zoom", VE.pps); if (old !== VE.pps) { /* slider follows */ }
	};
	T.fit = function () { var d = V.duration(VE.P) || 10; T.zoom((sc.clientWidth - HEAD - 30) / d); sc.scrollLeft = 0; };   // works for any length: the zoom goes down to ~10 hours across the screen
	sc.addEventListener("wheel", function (e) {
		if (!(e.ctrlKey || e.metaKey)) return;
		e.preventDefault(); T.zoom(VE.pps * Math.pow(1.0015, -e.deltaY), e.clientX);
	}, { passive: false });

	/* ---------- pointer: playhead, select, move, trim, track height ---------- */
	var drag = null;
	// growing a layer from its top edge scrolls the timeline down by the same amount; when there is nothing below to scroll into,
	// a little extra room is added under the layers, and it is taken away again as soon as it is no longer on screen
	T.pad = 0;   // extra min-height of the inner box, in px (0 = none)
	function setPad(px) { T.pad = Math.max(0, Math.round(px)); inner.style.minHeight = T.pad ? T.pad + "px" : ""; }
	function trimPad() { if (!T.pad || (drag && drag.mode === "rowh")) return; var real = rows.offsetTop + rows.offsetHeight, want = sc.scrollTop + sc.clientHeight; setPad(want > real + 1 ? want : 0); }
	sc.addEventListener("scroll", trimPad, { passive: true });
	function snapPts(ignore) { return V.snapPoints(VE.P, ignore, [VE.t]); }
	function unlocked(c) { var q = V.track(VE.P, c.track); return !(q && q.lock); }
	// sound-height slider in a layer header: repaints that layer's clips while dragging, one undo step when let go
	inner.addEventListener("input", function (e) {
		var r = e.target.closest && e.target.closest("[data-twh]"); if (!r) return;
		var tr = V.track(VE.P, r.getAttribute("data-twh")); if (!tr) return; tr.wh = +r.value;
		var row = r.closest(".vd-trow"); if (row) row.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); });
	});
	inner.addEventListener("change", function (e) { var r = e.target.closest && e.target.closest("[data-twh]"); if (r) VE.commit("Sound height"); });
	inner.addEventListener("dblclick", function (e) { var r = e.target.closest && e.target.closest("[data-twh]"); if (!r) return; var tr = V.track(VE.P, r.getAttribute("data-twh")); if (tr && tr.wh) { delete tr.wh; VE.commit("Sound height"); } });
	inner.addEventListener("pointerdown", function (e) {
		// preventDefault below keeps focus where it was (e.g. the speed box), which would swallow Delete / S / arrows: let go of it
		var ae = document.activeElement; if (ae && ae !== document.body && !inner.contains(ae) && ae.blur) ae.blur();
		if (e.button > 0) return;
		var tb = e.target.closest("[data-tact]"); if (tb) return trackAction(tb);
		var gob = e.target.closest("[data-gopen]"); if (gob) { e.preventDefault(); VE.enterGroup(gob.getAttribute("data-gopen")); return; }
		var rg = e.target.closest("[data-rgrip]");
		if (rg) { var rtr = V.track(VE.P, rg.getAttribute("data-rgrip")); drag = { mode: "rowh", tr: rtr, y0: e.clientY, h0: V.rowH(rtr, VE.P), moved: false }; inner.setPointerCapture(e.pointerId); e.preventDefault(); return; }
		var th = e.target.closest(".vd-thead");
		if (th) {   // drag a layer's header up / down to reorder the layers
			if (e.target.closest("button, .vd-tname, .vd-twh") && !e.target.closest(".vd-tgrip")) return;
			var hrow = th.closest(".vd-trow"), all = [].slice.call(rows.querySelectorAll(".vd-trow"));
			drag = { mode: "track", tr: V.track(VE.P, hrow.getAttribute("data-track")), y0: e.clientY, moved: false, row: hrow, all: all, from: all.indexOf(hrow), to: all.indexOf(hrow),
				rects: all.map(function (r) { var b = r.getBoundingClientRect(); return { top: b.top, h: b.height, kind: V.track(VE.P, r.getAttribute("data-track")).kind }; }) };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var mk = e.target.closest(".vd-an-mk");
		if (mk) {
			var mc = V.clip(VE.P, mk.closest(".vd-clip").getAttribute("data-id")), ma = mc && (mc.anims || []).filter(function (x) { return x.id === mk.getAttribute("data-aid"); })[0];
			if (ma) {
				VE.sel = [mc.id]; VE.animSel = ma.id; VE.emit("select");
				var mr = mk.getBoundingClientRect(), medge = mr.width >= 34 && e.clientX - mr.left < 12 ? "l" : mr.width >= 34 && mr.right - e.clientX < 13 ? "r" : null, mtr = V.track(VE.P, mc.track);
				drag = { mode: "anim", c: mc, a: ma, edge: medge, x0: e.clientX, t0: ma.t, d0: ma.d, moved: false, locked: !!(mtr && mtr.lock) };
				inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
			}
		}
		var clipEl = e.target.closest(".vd-clip"), t = x2t(e.clientX);
		if (e.target.closest("#vd-prx")) { e.preventDefault(); return; }
		var prh = e.target.closest("[data-pr]");
		if (prh || (e.shiftKey && e.target.closest("#vd-rulerwrap"))) {   // highlight the part Play plays: an edge, or Shift + drag for a new one
			var r0 = VE.preview.range; t = V.clamp(t, 0, V.duration(VE.P)); drag = { mode: "range", from: prh ? (prh.getAttribute("data-pr") === "a" ? r0.b : r0.a) : t, x0: e.clientX, old: r0 };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		if (e.target.closest("#vd-rulerwrap")) { drag = { mode: "scrub" }; VE.preview.seek(t); inner.setPointerCapture(e.pointerId); e.preventDefault(); return; }
		if (!clipEl) {   // empty space: a click moves the playhead there, a drag draws a box that selects every clip it touches (Camtasia); Shift / Ctrl adds to the selection
			var ir0 = inner.getBoundingClientRect(), add = e.shiftKey || e.ctrlKey || e.metaKey;
			drag = { mode: "pick", x0: e.clientX - ir0.left, y0: e.clientY - ir0.top, lx: e.clientX, ly: e.clientY, t: t, add: add, base: add ? VE.sel.slice() : [], moved: false };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var c = V.clip(VE.P, clipEl.getAttribute("data-id")); if (!c) return;
		// a second press on the same group within a moment opens it (the timeline redraws between the clicks, so the browser's own
		// double-click never arrives on the same element)
		var nowD = performance.now(), ld = T.lastDown;
		T.lastDown = { id: c.id, at: nowD, x: e.clientX, y: e.clientY };
		if (V.isGroup(c) && ld && ld.id === c.id && nowD - ld.at < 450 && Math.abs(ld.x - e.clientX) < 6 && Math.abs(ld.y - e.clientY) < 6 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { T.lastDown = null; e.preventDefault(); VE.enterGroup(c.id); return; }
		var tr = V.track(VE.P, c.track);
		if (e.shiftKey || e.ctrlKey || e.metaKey) { var i = VE.sel.indexOf(c.id); if (i >= 0) VE.sel.splice(i, 1); else VE.sel.push(c.id); }
		else if (VE.sel.indexOf(c.id) < 0) VE.sel = e.altKey ? [c.id] : V.withGroup(VE.P, [c.id]);   // a click selects the whole group (Alt: just this clip)
		VE.animSel = null; VE.emit("select"); markSel();
		if (tr && tr.lock) return;
		var r = clipEl.getBoundingClientRect(), edge = e.clientX - r.left < 7 ? "l" : r.right - e.clientX < 7 ? "r" : null;
		if (r.width < 22) edge = null;
		// Alt + drag a video clip's end (or start): hold that frame as a still for as long as you drag (Camtasia's extend frame)
		if (edge && e.altKey && c.type === "video") {
			var gh = document.createElement("div"); gh.className = "vd-holdghost"; clipEl.parentNode.appendChild(gh);
			drag = { mode: "hold", edge: edge, c: c, x0: e.clientX, el: clipEl, gh: gh, secs: 0, moved: false };
			holdDraw(); inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var prim = VE.selected().filter(unlocked), ids = e.altKey ? prim.map(function (x) { return x.id; }) : V.withLinks(VE.P, prim.map(function (x) { return x.id; }));   // linked partners move along (Alt: just this clip)
		var group = ids.map(function (id) { return V.clip(VE.P, id); }).filter(function (x) { return x && unlocked(x); });
		drag = { mode: edge ? "trim" : "move", edge: edge, c: c, x0: e.clientX, t0: t, snap: JSON.stringify(VE.P), prim: prim.length, orig: group.map(function (x) { return { c: x, start: x.start, in: x.in, out: x.out, track: x.track, anims: x.anims ? JSON.stringify(x.anims) : null }; }), moved: false, el: clipEl };
		inner.setPointerCapture(e.pointerId); e.preventDefault();
	});
	function holdDraw() {
		var d = drag, r = d.el.getBoundingClientRect(), pr = (d.gh.offsetParent || d.gh.parentNode).getBoundingClientRect(), w = d.secs * VE.pps;
		var left = (d.edge === "r" ? r.right : r.left - w) - pr.left;
		Object.assign(d.gh.style, { left: left + "px", top: (r.top - pr.top) + "px", width: Math.max(2, w) + "px", height: r.height + "px" });
		d.gh.textContent = d.secs > 0 ? "Hold " + (+d.secs.toFixed(2)) + " s" : "";
	}
	// selection box: drawn in the timeline's own coordinates (it scrolls with it); near an edge the timeline scrolls on by itself
	function pickUpdate() {
		var d = drag; if (!d || d.mode !== "pick" || !d.box) return;
		var ir = inner.getBoundingClientRect(), x1 = d.lx - ir.left, y1 = d.ly - ir.top;
		var l = Math.max(HEAD, Math.min(d.x0, x1)), r = Math.max(HEAD, Math.max(d.x0, x1)), tp = Math.max(0, Math.min(d.y0, y1)), bt = Math.max(d.y0, y1);
		Object.assign(d.box.style, { left: l + "px", top: tp + "px", width: Math.max(0, r - l) + "px", height: (bt - tp) + "px" });
		var L = ir.left + l, R = ir.left + r, Tp = ir.top + tp, B = ir.top + bt, seen = {}, sel = d.base.slice();
		sel.forEach(function (id) { seen[id] = 1; });
		rows.querySelectorAll(".vd-clip").forEach(function (el) {
			var b = el.getBoundingClientRect(), id = el.getAttribute("data-id");
			if (b.right > L && b.left < R && b.bottom > Tp && b.top < B && !seen[id]) { seen[id] = 1; sel.push(id); }
		});
		if (sel.join() !== VE.sel.join()) { VE.sel = sel; VE.emit("select"); markSel(); }
	}
	function pickScroll() {
		var d = drag; if (!d || d.mode !== "pick") return;
		var b = sc.getBoundingClientRect(), E = 40, dx = 0, dy = 0;
		if (d.lx > b.right - E) dx = Math.ceil((d.lx - (b.right - E)) / 2); else if (d.lx < b.left + HEAD + E) dx = -Math.ceil((b.left + HEAD + E - d.lx) / 2);
		if (d.ly > b.bottom - E) dy = Math.ceil((d.ly - (b.bottom - E)) / 2); else if (d.ly < b.top + RULER + E) dy = -Math.ceil((b.top + RULER + E - d.ly) / 2);
		if (!dx && !dy) return;
		var x0 = sc.scrollLeft, y0 = sc.scrollTop; sc.scrollLeft += V.clamp(dx, -40, 40); sc.scrollTop += V.clamp(dy, -40, 40);
		if (sc.scrollLeft !== x0 || sc.scrollTop !== y0) pickUpdate();
	}
	function mag(id) { var q = V.track(VE.P, id); return !!(q && q.mag); }
	inner.addEventListener("pointermove", function (e) {
		if (!drag) { var ce = e.target.closest && e.target.closest(".vd-clip"); if (ce) { var r = ce.getBoundingClientRect(); ce.style.cursor = (r.width >= 22 && (e.clientX - r.left < 7 || r.right - e.clientX < 7)) ? "ew-resize" : "grab"; } return; }
		if (drag.mode === "scrub") { VE.preview.seek(x2t(e.clientX)); return; }
		if (drag.mode === "range") {
			if (Math.abs(e.clientX - drag.x0) < 3) return; var rt = V.clamp(x2t(e.clientX), 0, V.duration(VE.P));
			if (!e.altKey) snapPts([]).forEach(function (q) { if (Math.abs(q - x2t(e.clientX)) * VE.pps < 7) rt = q; });
			if (Math.abs(rt - drag.from) >= 0.05) VE.preview.setRange({ a: drag.from, b: rt }); return;
		}
		if (drag.mode === "pick") {
			drag.lx = e.clientX; drag.ly = e.clientY;
			if (!drag.moved && Math.abs(e.clientX - drag.x0 - inner.getBoundingClientRect().left) < 4 && Math.abs(e.clientY - drag.y0 - inner.getBoundingClientRect().top) < 4) return;
			if (!drag.moved) { drag.moved = true; drag.box = document.createElement("div"); drag.box.className = "vd-marquee"; inner.appendChild(drag.box); drag.timer = setInterval(pickScroll, 16); }
			pickUpdate(); return;
		}
		if (drag.mode === "anim") {
			var ddx = e.clientX - drag.x0; if (drag.locked || (!drag.moved && Math.abs(ddx) < 3)) return; drag.moved = true;
			var ac = drag.c, aa = drag.a, len = V.dur(ac), dta = ddx / VE.pps, lo = Math.min(0, drag.t0), sn = T.snap && !e.altKey ? 8 / VE.pps : 0;
			function snapRel(r) { if (!sn) return r; var pts = [VE.t - ac.start, 0, len]; (ac.anims || []).forEach(function (o) { if (o !== aa) pts.push(o.t, o.t + o.d); }); return V.snap(r, pts, sn).t; }
			if (drag.edge === "l") { var end = drag.t0 + drag.d0, nt = V.clamp(snapRel(drag.t0 + dta), lo, end - 0.05); aa.t = nt; aa.d = end - nt; }
			else if (drag.edge === "r") { var ne = V.clamp(snapRel(drag.t0 + drag.d0 + dta), drag.t0 + 0.05, Math.max(len, drag.t0 + drag.d0)); aa.d = ne - drag.t0; }
			else { var st = drag.t0 + dta, s1 = snapRel(st), s2 = snapRel(st + drag.d0) - drag.d0; st = Math.abs(s1 - st) <= Math.abs(s2 - st) ? s1 : s2; aa.t = V.clamp(st, lo, Math.max(lo, len - drag.d0)); }
			aa.t = Math.round(aa.t * 1e4) / 1e4; aa.d = Math.round(aa.d * 1e4) / 1e4;
			T.render(); VE.preview.draw(); VE.emit("live"); return;
		}
		if (drag.mode === "track") {
			// the grabbed row follows the pointer; the rows it passes slide out of its way; the order changes on release
			var dy0 = e.clientY - drag.y0; if (!drag.moved && Math.abs(dy0) < 4) return;
			if (!drag.moved) { drag.moved = true; rows.classList.add("is-tdragging"); drag.row.classList.add("is-tdrag"); }
			var R = drag.rects, f = drag.from, me = R[f], kind = drag.tr.kind, lo = f, hi = f;
			while (lo > 0 && R[lo - 1].kind === kind) lo--; while (hi < R.length - 1 && R[hi + 1].kind === kind) hi++;
			var minDy = R[lo].top - me.top, maxDy = R[hi].top + R[hi].h - (me.top + me.h), dy = V.clamp(dy0, minDy, maxDy), to = f;
			var topY = me.top + dy, botY = topY + me.h;   // passing half of a neighbour (with the grabbed row's top going up, its bottom going down) swaps them
			for (var i = lo; i <= hi; i++) { if (i < f && topY < R[i].top + R[i].h / 2) { to = i; break; } }
			for (var j = hi; j >= lo; j--) { if (j > f && botY > R[j].top + R[j].h / 2) { to = j; break; } }
			drag.to = to; drag.row.style.transform = "translateY(" + dy + "px)";
			drag.all.forEach(function (r, k) { if (k === f) return; var sh = (to < f && k >= to && k < f) ? me.h : (to > f && k > f && k <= to) ? -me.h : 0; r.style.transform = sh ? "translateY(" + sh + "px)" : ""; });
			return;
		}
		if (drag.mode === "rowh") {   // the grip is the layer's top edge: it follows the pointer and the layer's bottom (and the layers below) stay put
			drag.moved = true; var oldH = V.rowH(drag.tr, VE.P);
			drag.tr.h = V.clamp(Math.round(drag.h0 - (e.clientY - drag.y0)), V.ROW_MIN, V.ROW_MAX);
			var dh = V.rowH(drag.tr, VE.P) - oldH; T.render();
			if (dh) { var need = sc.scrollTop + dh - (sc.scrollHeight - sc.clientHeight); if (need > 0) setPad(sc.scrollHeight + need); sc.scrollTop += dh; }
			return;
		}
		if (drag.mode === "hold") {
			var hx = (e.clientX - drag.x0) * (drag.edge === "r" ? 1 : -1), fr = 1 / VE.P.fps; drag.moved = drag.moved || Math.abs(hx) > 3;
			drag.secs = Math.max(0, Math.round(hx / VE.pps / fr) * fr); holdDraw(); return;
		}
		var dx = e.clientX - drag.x0; if (!drag.moved && Math.abs(dx) < 3 && drag.mode === "move" && !rowAt(e.clientY, drag.c)) return;
		drag.moved = true; var dt = dx / VE.pps, ign = {}; drag.orig.forEach(function (o) { ign[o.c.id] = 1; });
		if (drag.mode === "trim") {
			var c = drag.c, o = drag.orig.filter(function (q) { return q.c === c; })[0] || { start: c.start, in: c.in, out: c.out, anims: c.anims ? JSON.stringify(c.anims) : null };
			Object.assign(c, { start: o.start, in: o.in, out: o.out, anims: o.anims ? JSON.parse(o.anims) : null });
			var want = (drag.edge === "l" ? o.start : V.end(c)) + dt, isMag = mag(c.track);
			if (T.snap && !e.altKey) want = V.snap(want, snapPts(ign), 8 / VE.pps).t;
			var nb = V.onTrack(VE.P, c.track).filter(function (x) { return x !== c; }), lo = 0, hi = Infinity;
			if (!isMag) nb.forEach(function (x) { if (V.end(x) <= o.start + 1e-4) lo = Math.max(lo, V.end(x)); if (x.start >= V.end(c) - 1e-4) hi = Math.min(hi, x.start); });
			if (isMag && drag.edge === "l") want = o.start + dt;   // magnetic: the edge follows the pointer, no snapping
			Object.assign(c, V.trim(c, drag.edge, want, { mediaDur: VE.mediaDur(c), lo: lo, hi: hi, minDur: 1 / VE.P.fps, mag: isMag }));
			// linked partners get the same trim
			var grow = V.dur(c) - (o.out - o.in) / (c.speed || 1);
			if (isMag) {   // put the other clips back where they were, then let the partners' (non-magnetic) tracks ripple by the same amount
				var keep0 = JSON.parse(drag.snap), was = {}; keep0.clips.forEach(function (x) { was[x.id] = x; });
				VE.P.clips.forEach(function (x) { if (!ign[x.id] && was[x.id]) x.start = was[x.id].start; });
			}
			// the other selected clips get the same edge moved by the same amount (Camtasia); each stops at its own neighbours / file length
			var dEdge = drag.edge === "l" ? c.start - o.start : V.end(c) - (o.start + (o.out - o.in) / (c.speed || 1));
			drag.orig.forEach(function (q) {
				if (q.c === c || (c.link && q.c.link === c.link) || drag.prim < 2) return;
				Object.assign(q.c, { start: q.start, in: q.in, out: q.out, anims: q.anims ? JSON.parse(q.anims) : null });
				var qm = mag(q.c.track), qe = q.start + (q.out - q.in) / (q.c.speed || 1), qlo = 0, qhi = Infinity;
				if (!qm) V.onTrack(VE.P, q.c.track).forEach(function (x) { if (ign[x.id]) return; if (V.end(x) <= q.start + 1e-4) qlo = Math.max(qlo, V.end(x)); if (x.start >= qe - 1e-4) qhi = Math.min(qhi, x.start); });
				Object.assign(q.c, V.trim(q.c, drag.edge, (drag.edge === "l" ? q.start : qe) + dEdge, { mediaDur: VE.mediaDur(q.c), lo: qlo, hi: qhi, minDur: 1 / VE.P.fps, mag: qm }));
				if (qm) V.pack(VE.P, q.c.track);
			});
			drag.orig.forEach(function (q) {
				if (q.c === c || !c.link || q.c.link !== c.link) return;
				q.c.start = c.start; q.c.in = c.in; q.c.out = c.out;
				if (isMag && !mag(q.c.track)) V.onTrack(VE.P, q.c.track).forEach(function (x) { if (!ign[x.id] && x.start >= q.start + (q.out - q.in) / (q.c.speed || 1) - 1e-4) x.start = Math.max(0, x.start + grow); });
			});
			drag.bad = drag.orig.some(function (q) { return q.c !== c && !mag(q.c.track) && !V.canPlace(VE.P, q.c.track, q.c.start, V.dur(q.c), ign); });
			if (isMag) V.pack(VE.P, c.track);
			V.syncLinks(VE.P);
		} else {
			// move: the clip under the pointer snaps, the others keep their distance; the clip under the pointer may change track
			var p0 = drag.orig.filter(function (q) { return q.c === drag.c; })[0], ns = Math.max(0, p0.start + dt);
			if (T.snap && !e.altKey) { var d = V.dur(drag.c), pts = snapPts(ign), a = V.snap(ns, pts, 8 / VE.pps), b = V.snap(ns + d, pts, 8 / VE.pps); if (a.snapped) ns = a.t; else if (b.snapped) ns = b.t - d; }
			var shift = ns - p0.start; drag.orig.forEach(function (o) { if (o.start + shift < 0) shift = -o.start; });
			// up / down: the clip under the pointer goes to the row under the pointer; the other clips of the same kind (video or sound) move the same number of rows, linked partners of the other kind stay on their track
			var newTrack = rowAt(e.clientY, drag.c), tmap = trackShift(drag, newTrack);
			// magnetic tracks: start from the state before the drag so their clips do not drift while the pointer moves
			var keep = JSON.parse(drag.snap), byId = {}; keep.clips.forEach(function (x) { byId[x.id] = x; });
			VE.P.clips.forEach(function (x) { if (!ign[x.id] && byId[x.id] && mag(x.track)) x.start = byId[x.id].start; });
			drag.orig.forEach(function (o) { o.c.start = o.start + shift; o.c.track = tmap && tmap[o.c.id] ? tmap[o.c.id] : o.track; });
			var touched = {};
			drag.orig.forEach(function (o) { touched[o.track] = 1; touched[o.c.track] = 1; });
			Object.keys(touched).forEach(function (tid) { if (!mag(tid)) return; var ms = drag.orig.filter(function (o) { return o.c.track === tid; }); if (ms.length === 1) V.magnetInsert(VE.P, tid, ms[0].c.id, ms[0].c.start); else V.pack(VE.P, tid); });
			if (drag.orig.some(function (o) { return mag(o.c.track); })) V.syncLinks(VE.P);
			drag.bad = drag.orig.some(function (o) { return !mag(o.c.track) && !V.canPlace(VE.P, o.c.track, o.c.start, V.dur(o.c), ign); });
			if (drag.bad && drag.orig.length === 1) { var f = V.fitOnTrack(VE.P, drag.c.track, drag.c.start, V.dur(drag.c), ign); if (f != null && Math.abs(f - drag.c.start) < 2.5 * Math.max(1, V.dur(drag.c))) { drag.c.start = f; drag.bad = false; } }
		}
		T.render(); var el = rows.querySelector('.vd-clip[data-id="' + drag.c.id + '"]'); if (el && drag.bad) el.classList.add("is-bad");
		VE.emit("live");
	});
	// new track per clip id when the dragged clip goes to row newTrack, or null (no vertical move / a clip would land outside or on a locked track)
	function trackShift(d, newTrack) {
		var p0 = d.orig.filter(function (q) { return q.c === d.c; })[0]; if (!newTrack || !p0 || newTrack === p0.track) return null;
		var kind = V.kindFor(d.c.type), list = VE.P.tracks.filter(function (t) { return t.kind === kind; }).map(function (t) { return t.id; });
		var delta = list.indexOf(newTrack) - list.indexOf(p0.track), out = {};
		for (var i = 0; i < d.orig.length; i++) {
			var o = d.orig[i]; if (V.kindFor(o.c.type) !== kind) continue;
			var j = list.indexOf(o.track) + delta, tr = V.track(VE.P, list[j]); if (j < 0 || j >= list.length || !tr || tr.lock) return null;
			out[o.c.id] = list[j];
		}
		return out;
	}
	function rowAt(clientY, c) {
		var row = null; rows.querySelectorAll(".vd-trow").forEach(function (r) { var b = r.getBoundingClientRect(); if (clientY >= b.top && clientY < b.bottom) row = r; });
		if (!row) return null; var tr = V.track(VE.P, row.getAttribute("data-track"));
		return tr && !tr.lock && tr.kind === V.kindFor(c.type) ? tr.id : null;
	}
	function finish() {
		if (!drag) return;
		var d = drag; drag = null;
		if (d.mode === "pick") {
			clearInterval(d.timer); if (d.box) d.box.remove();
			if (!d.moved) { if (!d.add && (VE.sel.length || VE.animSel)) { VE.sel = []; VE.animSel = null; VE.emit("select"); markSel(); } VE.preview.seek(d.t); }
			return;
		}
		if (d.mode === "rowh") { trimPad(); if (d.moved) VE.commit("Layer height"); return; }
		if (d.mode === "hold") { d.gh.remove(); if (d.secs > 0) VE.holdFrame(d.c, d.secs, d.edge === "r" ? "end" : "start"); else VE.emit("notice", "Alt + drag a video clip's end (or start) outwards to hold that frame."); return; }
		if (d.mode === "track") {
			rows.classList.remove("is-tdragging"); d.all.forEach(function (r) { r.style.transform = ""; });
			if (d.moved && d.to !== d.from) { var tg = V.track(VE.P, d.all[d.to].getAttribute("data-track")), L = VE.P.tracks; L.splice(L.indexOf(d.tr), 1); L.splice(L.indexOf(tg) + (d.to > d.from ? 1 : 0), 0, d.tr); VE.commit("Move layer"); }
			else T.render();
			return;
		}
		if (d.mode === "anim") {
			if (d.moved) { d.c.anims = V.cleanAnims(d.c.anims); VE.commit(d.edge ? "Animation length" : "Move animation"); }
			else VE.preview.seek(Math.min(V.end(d.c) - 1e-3, d.c.start + d.a.t + d.a.d));   // a click jumps to its end, ready to drag the clip there in the preview
			return;
		}
		if (d.mode === "scrub" || d.mode === "range" || !d.moved) { T.render(); return; }
		if (d.bad) { VE.P = JSON.parse(d.snap); T.render(); VE.emit("live"); VE.emit("notice", "There is no room there: clips on one layer cannot overlap (turn on the magnet of a layer to have clips close up instead)."); return; }
		VE.commit(d.mode === "trim" ? "Trim" : "Move");
	}
	// right-click: a menu for the clip / empty spot / track header (built in app.js)
	inner.addEventListener("contextmenu", function (e) {
		var row = e.target.closest(".vd-trow"), ce = e.target.closest(".vd-clip"), head = e.target.closest(".vd-thead");
		if (!row && !e.target.closest("#vd-rulerwrap")) return;
		e.preventDefault(); drag = null;
		var c = ce ? V.clip(VE.P, ce.getAttribute("data-id")) : null;
		var mk = c && e.target.closest(".vd-an-mk"), aid = mk ? mk.getAttribute("data-aid") : null;   // on an animation's arrow: that one
		if (c && (VE.sel.indexOf(c.id) < 0 || aid !== VE.animSel)) { if (aid || VE.sel.indexOf(c.id) < 0) VE.sel = [c.id]; VE.animSel = aid; VE.emit("select"); markSel(); }
		if (VE.ctxMenu) VE.ctxMenu(e.clientX, e.clientY, { clip: c, anim: aid, track: row ? V.track(VE.P, row.getAttribute("data-track")) : null, head: !!head, t: head ? VE.t : Math.max(0, x2t(e.clientX)) });
	});
	inner.addEventListener("pointerup", finish); inner.addEventListener("pointercancel", finish);
	function markSel() { var s = {}; VE.sel.forEach(function (i) { s[i] = 1; }); rows.querySelectorAll(".vd-clip").forEach(function (el) { el.classList.toggle("is-sel", !!s[el.getAttribute("data-id")]); }); rows.querySelectorAll(".vd-an-mk").forEach(function (el) { el.classList.toggle("is-sel", el.getAttribute("data-aid") === VE.animSel); }); }
	T.markSel = markSel;
	function trackAction(b) {
		var row = b.closest(".vd-trow"), tr = V.track(VE.P, row.getAttribute("data-track")), a = b.getAttribute("data-tact");
		if (a === "del") { VE.P.tracks = VE.P.tracks.filter(function (x) { return x !== tr; }); VE.commit("Delete layer"); return; }
		tr[a] = !tr[a];
		if (a === "mag" && tr.mag) VE.emit("notice", tr.name + " is magnetic: its clips close up to the left with no gaps.");
		VE.commit(a === "hide" ? "Hide track" : a === "mute" ? "Mute track" : a === "mag" ? (tr.mag ? "Magnetic track on" : "Magnetic track off") : "Lock track");
	}
	rows.addEventListener("dblclick", function (e) {
		var rg = e.target.closest("[data-rgrip]"); if (rg) { var gt = V.track(VE.P, rg.getAttribute("data-rgrip")); delete gt.h; VE.commit("Layer height"); return; }
		var n = e.target.closest(".vd-tname"); if (n) { var tr = V.track(VE.P, n.closest(".vd-trow").getAttribute("data-track")), nm = window.prompt("Track name", tr.name); if (nm) { tr.name = nm.slice(0, 40); VE.commit("Rename layer"); } return; }
		var ce = e.target.closest(".vd-clip"); if (ce) { var c = V.clip(VE.P, ce.getAttribute("data-id")); if (c && c.type === "text") VE.emit("editText", c); else if (V.isGroup(c)) VE.enterGroup(c.id); }
	});

	/* ---------- dropping media from the bin ---------- */
	// place media m at the time under clientX on the row under clientY (or the first fitting track); returns the new clip
	T.placeMedia = function (m, clientX, clientY, atTime, top) {
		var type = m.kind === "image" ? "image" : m.kind === "audio" ? "audio" : "video", kind = V.kindFor(type);
		var t = atTime != null ? atTime : clientX != null ? x2t(clientX) : VE.t, tr = null, isSnd = type === "audio";
		if (clientY != null) { var row = null; rows.querySelectorAll(".vd-trow").forEach(function (r) { var b = r.getBoundingClientRect(); if (clientY >= b.top && clientY < b.bottom) row = r; }); if (row) { var q = V.track(VE.P, row.getAttribute("data-track")); if (q && q.kind === kind && !q.lock) tr = q; } }
		var use = type === "image" ? [0, 5] : m.use || [0, m.dur], dur = use[1] - use[0];   // m.use = the chosen part of old footage (its file starts a little earlier)
		// no layer under the pointer: the lowest free layer that already holds the same sort of clip (sound with sound, pictures with pictures) or nothing
		// top = a narration: the top layer if it is free there and holds only sound (or nothing), else a new layer above all the others
		if (!tr && top) { var t0 = VE.P.tracks[0], cs0 = t0 && V.onTrack(VE.P, t0.id); tr = t0 && !t0.lock && !t0.mag && cs0.every(function (q) { return q.type === "audio"; }) && V.fitOnTrack(VE.P, t0.id, Math.max(0, t), dur) === Math.max(0, t) ? t0 : VE.addTrack("v"); }
		var tracks = tr ? [tr] : VE.P.tracks.filter(function (x) { if (x.lock) return false; var cs = V.onTrack(VE.P, x.id); return !cs.length || cs.every(function (q) { return (q.type === "audio") === isSnd; }); }).reverse();
		var c = V.clipDefaults({ id: V.uid("c"), type: type, media: m.id, track: null, start: 0, in: use[0], out: use[1] });
		for (var j = 0; j < tracks.length; j++) {
			if (tracks[j].mag) { c.track = tracks[j].id; c.start = Math.max(0, t); break; }
			var s = V.fitOnTrack(VE.P, tracks[j].id, Math.max(0, t), dur); if (s != null && (tr || Math.abs(s - t) < 1e-6)) { c.track = tracks[j].id; c.start = s; break; }
		}
		if (!c.track) { var nt = VE.addTrack(isSnd ? "a" : "v"); c.track = nt.id; c.start = Math.max(0, t); }
		if (type === "image" && m.w && m.h) c.scale = Math.min(1, 1 / Math.min(VE.P.w / m.w, VE.P.h / m.h));   // a picture comes in at its own pixel size (at most the frame)
		VE.P.clips.push(c); VE.sel = [c.id];
		if (V.track(VE.P, c.track).mag) V.magnetInsert(VE.P, c.track, c.id, c.start);
		if (VE.P.clips.length === 1 && type === "video" && m.w && !m.use) setProjectFromMedia(m);   // a small old film does not make the project small
		VE.commit("Add " + m.name);
		return c;
	};
	// append clips one after another at the end of a track (merging many videos in order)
	T.appendAll = function (list) {
		var vid = list.filter(function (m) { return m.kind !== "audio"; }), aud = list.filter(function (m) { return m.kind === "audio"; });
		function pick(snd) { return VE.P.tracks.filter(function (x) { if (x.lock) return false; var cs = V.onTrack(VE.P, x.id); return cs.length ? cs.every(function (q) { return (q.type === "audio") === snd; }) : true; }).slice(-1)[0]; }
		var vtr = pick(false), atr = pick(true); if (atr === vtr) atr = null;
		[[vid, vtr], [aud, atr]].forEach(function (q) {
			if (!q[0].length) return; var tr = q[1] || VE.addTrack(q[0][0].kind === "audio" ? "a" : "v");
			var at = V.onTrack(VE.P, tr.id).reduce(function (a, c) { return Math.max(a, V.end(c)); }, 0);
			q[0].forEach(function (m) {
				var type = m.kind === "image" ? "image" : m.kind === "audio" ? "audio" : "video", use = type === "image" ? [0, 5] : m.use || [0, m.dur], dur = use[1] - use[0];
				var c = V.clipDefaults({ id: V.uid("c"), type: type, media: m.id, track: tr.id, start: at, in: use[0], out: use[1] }); VE.P.clips.push(c); at += dur;
				if (VE.P.clips.length === 1 && type === "video" && m.w && !m.use) setProjectFromMedia(m);
			});
		});
		VE.commit("Add " + list.length + " clips");
	};
	function setProjectFromMedia(m) { VE.P.w = Math.max(2, Math.round(m.w / 2) * 2); VE.P.h = Math.max(2, Math.round(m.h / 2) * 2); VE.P.fps = Math.round((m.fps || 30) * 100) / 100 > 59 ? 60 : Math.abs(m.fps - 29.97) < 0.005 ? 29.97 : Math.max(10, Math.round(m.fps || 30)); VE.emit("notice", "The project took the size of the first video: " + VE.P.w + "×" + VE.P.h + ", " + VE.P.fps + " fps (change it under Project)."); }
	// a new layer named "Layer N" (the next free number); kind "a" = meant for sound: it goes at the bottom (or below nextTo), else at the top (or above nextTo)
	VE.addTrack = function (kind, nextTo, where) {
		var used = {}; VE.P.tracks.forEach(function (t) { used[t.name] = 1; });
		var n = VE.P.tracks.length + 1; while (used["Layer " + n]) n++;
		var tr = { id: V.uid("L"), kind: "v", name: "Layer " + n }, at = nextTo ? VE.P.tracks.indexOf(nextTo) : -1;
		if (at >= 0) VE.P.tracks.splice((where || (kind === "v" ? "above" : "below")) === "above" ? at : at + 1, 0, tr);
		else if (kind === "v") VE.P.tracks.splice(0, 0, tr); else VE.P.tracks.push(tr);
		return tr;
	};
	T.dragHint = function (clientX, clientY, on) {
		inner.classList.toggle("is-drop", !!on);
		if (on && clientX != null) { var t = x2t(clientX); $("vd-dropline").hidden = false; $("vd-dropline").style.left = t2x(t) + "px"; } else $("vd-dropline").hidden = true;
	};
	T.inside = function (clientX, clientY) { var b = sc.getBoundingClientRect(); return clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom; };

	VE.on("change", function () { T.render(); });
	var pcmRaf = {};
	VE.on("pcmReady", function (m) { if (pcmRaf[m.id]) return; pcmRaf[m.id] = requestAnimationFrame(function () { pcmRaf[m.id] = 0; rows.querySelectorAll(".vd-clip").forEach(function (el) { var c = V.clip(VE.P, el.getAttribute("data-id")); if (c && c.media === m.id) paintClip(el, true); }); }); });
	VE.on("thumbs", function (m) { rows.querySelectorAll(".vd-clip").forEach(function (el) { var c = V.clip(VE.P, el.getAttribute("data-id")); if (c && c.media === m.id) paintClip(el, true); }); });
	VE.on("time", function () { T.playhead(); });
	VE.on("select", markSel);
	if (window.ResizeObserver) new ResizeObserver(function () { drawRuler(); rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); }); }).observe(sc);
})();
