/* MES App Store Screenshot Maker: page UI + canvas drawing on top of MESShots (lib.js). */
(function () {
	"use strict";
	var M = window.MESShots, $ = function (id) { return document.getElementById(id); };
	if (!M || !$("as")) return;
	var DB = "mes-app-screenshots", PREF = "mes-app-screenshots:v1";
	var P = M.normalize({}), imgs = {}, cur = 0, pv = "ios69", db = null, saveT = 0, drawT = 0, busy = false;
	var dpr = Math.min(2, window.devicePixelRatio || 1);

	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2600); }
	function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }

	/* ---------- storage (IndexedDB: kv = project, img = screenshot blobs) ---------- */
	function openDb() {
		return new Promise(function (res) {
			try {
				var r = indexedDB.open(DB, 1);
				r.onupgradeneeded = function () { r.result.createObjectStore("kv"); r.result.createObjectStore("img"); };
				r.onsuccess = function () { db = r.result; res(db); };
				r.onerror = function () { res(null); };
			} catch (e) { res(null); }
		});
	}
	function idb(store, mode, fn) {
		return new Promise(function (res) {
			if (!db) return res(null);
			try { var tx = db.transaction(store, mode), st = tx.objectStore(store), q = fn(st); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = function () { res(null); }; } catch (e) { res(null); }
		});
	}
	function save() { clearTimeout(saveT); saveT = setTimeout(function () { idb("kv", "readwrite", function (st) { return st.put(JSON.parse(JSON.stringify(P)), "project"); }); }, 400); }
	function prefs(o) { try { if (o) localStorage.setItem(PREF, JSON.stringify(o)); else return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch (e) { return {}; } }

	/* ---------- images ---------- */
	function newKey() { return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
	function decode(blob) {
		return new Promise(function (res, rej) {
			var u = URL.createObjectURL(blob), im = new Image();
			im.onload = function () { res(im); };
			im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("not a picture")); };
			im.src = u;
		});
	}
	/* colour of the top rows, for the drawn status bar */
	var tops = {};
	function topOf(key, im) {
		try {
			var c = document.createElement("canvas"); c.width = 16; c.height = 4; var x = c.getContext("2d", { willReadFrequently: true });
			x.drawImage(im, 0, 0, im.naturalWidth, Math.max(1, im.naturalHeight * 0.006), 0, 0, 16, 4);
			var d = x.getImageData(0, 0, 16, 4).data, r = 0, g = 0, b = 0, n = 0;
			for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
			tops[key] = M.rgbToHex([r / n, g / n, b / n]);
		} catch (e) { tops[key] = "#ffffff"; }
	}
	function addImage(blob) {
		var key = newKey();
		return decode(blob).then(function (im) {
			imgs[key] = im; topOf(key, im);
			idb("img", "readwrite", function (st) { return st.put(blob, key); });
			return { key: key, aspect: im.naturalHeight / im.naturalWidth };
		});
	}
	function loadImages() {
		var keys = {};
		P.slides.forEach(function (s) { if (s.img) keys[s.img] = 1; if (s.img2) keys[s.img2] = 1; });
		return Promise.all(Object.keys(keys).map(function (k) {
			return idb("img", "readonly", function (st) { return st.get(k); }).then(function (b) { return b ? decode(b).then(function (im) { imgs[k] = im; topOf(k, im); }, function () {}) : null; });
		}));
	}
	function forgetUnused() {
		var used = {};
		P.slides.forEach(function (s) { used[s.img] = 1; used[s.img2] = 1; });
		Object.keys(imgs).forEach(function (k) { if (!used[k]) { delete imgs[k]; idb("img", "readwrite", function (st) { return st.delete(k); }); } });
	}
	function addFiles(files) {
		files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || ""); });
		if (!files.length) return Promise.resolve();
		files.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); });
		var room = 20 - P.slides.length;
		if (room <= 0) { toast("20 slides is the most. Delete one first."); return Promise.resolve(); }
		if (files.length > room) { toast("Only the first " + room + " were added (20 slides at most)."); files = files.slice(0, room); }
		return Promise.all(files.map(addImage)).then(function (list) {
			var first = P.slides.length;
			list.forEach(function (r, i) {
				var s = M.newSlide(), st = M.STARTERS[(first + i) % M.STARTERS.length];
				s.img = r.key; s.aspect = r.aspect;
				if (first + i === 0) { s.head = P.name && P.name !== "My app" ? P.name : st[0]; s.sub = st[1]; } else { s.head = st[0]; s.sub = st[1]; }
				P.slides.push(s);
			});
			cur = first;
			autoBrand(); changed(true);
		}, function () { toast("One of those files is not a picture this browser can open."); });
	}

	/* brand colour from the first screenshot */
	function autoBrand() {
		if (!P.style.autoBrand) return;
		var s = P.slides[0], im = s && imgs[s.img];
		if (!im) return;
		var c = document.createElement("canvas"); c.width = 72; c.height = Math.round(72 * im.naturalHeight / im.naturalWidth);
		var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
		try { P.style.brand = M.pickBrand(x.getImageData(0, 0, c.width, c.height).data, "#3b6fd8"); } catch (e) { /* tainted */ }
	}
	function brandOf(s) { return (s && s.color) || P.style.brand || "#3b6fd8"; }

	/* ---------- drawing ---------- */
	function rr(x, X, y, w, h, r) {
		r = Math.max(0, Math.min(r, w / 2, h / 2));
		x.beginPath(); x.moveTo(X + r, y); x.lineTo(X + w - r, y); x.arcTo(X + w, y, X + w, y + r, r); x.lineTo(X + w, y + h - r); x.arcTo(X + w, y + h, X + w - r, y + h, r);
		x.lineTo(X + r, y + h); x.arcTo(X, y + h, X, y + h - r, r); x.lineTo(X, y + r); x.arcTo(X, y, X + r, y, r); x.closePath();
	}
	function fontOf(px, bold) { return (bold ? P.style.bold : 600) + " " + px.toFixed(2) + "px " + M.fontStack(P.style.font); }
	var mctx = document.createElement("canvas").getContext("2d");
	function measureAt(t, px, bold) { mctx.font = fontOf(px, bold); return mctx.measureText(t).width; }
	function opts() { return { frame: P.style.frame, headScale: P.style.headScale, subScale: P.style.subScale, measureAt: measureAt }; }

	function drawBg(x, s, i, size, pal) {
		var W = size.w, H = size.h;
		if (P.style.bg === "solid") { x.fillStyle = pal.bg1; x.fillRect(0, 0, W, H); return; }
		var g = x.createLinearGradient(0, 0, W * 0.35, H);
		g.addColorStop(0, pal.bg1); g.addColorStop(1, pal.bg2);
		x.fillStyle = g; x.fillRect(0, 0, W, H);
		if (P.style.bg === "blobs") {
			M.blobs(i + 1, W, H).forEach(function (b) {
				var rg = x.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r), c = pal.blob[b.c], rgb = M.hexToRgb(c).join(",");
				rg.addColorStop(0, "rgba(" + rgb + "," + (s.dark ? 0.55 : 0.75) + ")"); rg.addColorStop(1, "rgba(" + rgb + ",0)");
				x.fillStyle = rg; x.fillRect(0, 0, W, H);
			});
		}
	}
	function drawCaption(x, s, cap, pal) {
		var head = !s.dark && P.style.headColor ? P.style.headColor : pal.head, pill = P.style.pillColor && !s.dark ? P.style.pillColor : pal.pill;
		x.textBaseline = "alphabetic"; x.textAlign = cap.align;
		var ax = cap.align === "left" ? cap.x : cap.align === "right" ? cap.x + cap.w : cap.x + cap.w / 2;
		x.fillStyle = head; x.font = fontOf(cap.head.size, true);
		cap.head.lines.forEach(function (l, k) { x.fillText(l, ax, cap.head.y + cap.head.lh * k + cap.head.size * 0.92); });
		if (cap.sub) {
			var b = cap.sub;
			rr(x, b.x, b.y, b.w, b.h, Math.min(b.h / 2, b.size * 1.1)); x.fillStyle = pill; x.fill();
			x.fillStyle = M.readableOn(pill); x.font = fontOf(b.size, false); x.textAlign = "center";
			b.lines.forEach(function (l, k) { x.fillText(l, b.x + b.w / 2, b.y + b.size * 0.42 + b.lh * k + b.size * 0.92); });
		}
	}
	function drawPhone(x, p, im, top) {
		var g = p.g;
		x.save();
		x.translate(p.x + p.w / 2, p.y + p.h / 2); x.rotate((p.rot || 0) * Math.PI / 180); x.translate(-p.w / 2, -p.h / 2);
		if (g.kind !== "none") {
			/* side buttons */
			x.fillStyle = "#2a2d34";
			if (g.kind === "iphone") { rr(x, -g.w * 0.012, g.h * 0.17, g.w * 0.02, g.h * 0.045, g.w * 0.006); x.fill(); rr(x, -g.w * 0.012, g.h * 0.235, g.w * 0.02, g.h * 0.07, g.w * 0.006); x.fill(); rr(x, g.w * 0.992, g.h * 0.24, g.w * 0.02, g.h * 0.1, g.w * 0.006); x.fill(); }
			else if (g.kind === "android") { rr(x, g.w * 0.992, g.h * 0.2, g.w * 0.018, g.h * 0.08, g.w * 0.006); x.fill(); rr(x, g.w * 0.992, g.h * 0.31, g.w * 0.018, g.h * 0.05, g.w * 0.006); x.fill(); }
			x.save(); x.shadowColor = "rgba(15,23,42,0.32)"; x.shadowBlur = g.w * 0.07; x.shadowOffsetY = g.w * 0.035;
			rr(x, 0, 0, g.w, g.h, g.r); x.fillStyle = g.kind === "tablet" ? "#1d2027" : "#121419"; x.fill(); x.restore();
			x.lineWidth = Math.max(1, g.w * 0.006); x.strokeStyle = "rgba(255,255,255,0.16)"; rr(x, x.lineWidth / 2, x.lineWidth / 2, g.w - x.lineWidth, g.h - x.lineWidth, g.r); x.stroke();
		} else {
			x.save(); x.shadowColor = "rgba(15,23,42,0.3)"; x.shadowBlur = g.w * 0.06; x.shadowOffsetY = g.w * 0.03; rr(x, 0, 0, g.w, g.h, g.sr); x.fillStyle = "#fff"; x.fill(); x.restore();
		}
		x.save(); rr(x, g.bez, g.bez, g.sw, g.sh, g.sr); x.clip();
		if (im && P.style.statusBar) {
			var sbh = g.sw * M.SB, bg = top || "#ffffff", fg = M.readableOn(bg);
			x.fillStyle = bg; x.fillRect(g.bez, g.bez, g.sw, sbh + 2);
			x.fillStyle = fg; x.font = "600 " + (g.sw * 0.04).toFixed(1) + "px -apple-system, 'Segoe UI', Roboto, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
			var ty = g.bez + sbh * (g.island ? 0.5 : 0.55);
			x.fillText("9:41", g.bez + g.sw * 0.17, ty);
			/* signal bars, wifi-ish dot, battery */
			var bx = g.bez + g.sw * 0.72, u = g.sw * 0.012;
			for (var k = 0; k < 4; k++) x.fillRect(bx + k * u * 1.5, ty + u * 1.4 - k * u * 0.65, u, u * 0.8 + k * u * 0.65);
			x.beginPath(); x.arc(bx + u * 9, ty + u * 0.9, u * 1.6, Math.PI * 1.25, Math.PI * 1.75); x.lineWidth = u * 0.9; x.strokeStyle = fg; x.stroke();
			x.lineWidth = u * 0.35; rr(x, bx + u * 12, ty - u * 1.1, u * 5, u * 2.4, u * 0.6); x.stroke(); rr(x, bx + u * 12.5, ty - u * 0.6, u * 3.6, u * 1.4, u * 0.3); x.fill();
			x.drawImage(im, g.bez, g.bez + sbh, g.sw, g.sh - sbh);
		} else if (im) x.drawImage(im, g.bez, g.bez, g.sw, g.sh);
		else {
			x.fillStyle = "#e5e7eb"; x.fillRect(g.bez, g.bez, g.sw, g.sh);
			x.fillStyle = "#6b7280"; x.font = "600 " + (g.sw * 0.06).toFixed(1) + "px sans-serif"; x.textAlign = "center"; x.fillText("Add a screenshot", g.w / 2, g.h / 2);
		}
		x.restore();
		if (g.island) { rr(x, g.w / 2 - g.sw * 0.15, g.bez + g.sw * 0.03, g.sw * 0.3, g.sw * 0.085, g.sw * 0.045); x.fillStyle = "#050507"; x.fill(); }
		if (g.hole) { x.beginPath(); x.arc(g.w / 2, g.bez + g.sw * 0.045, g.sw * 0.022, 0, Math.PI * 2); x.fillStyle = "#050507"; x.fill(); }
		x.restore();
	}
	function slidesForLayout() {
		return P.slides.map(function (s) {
			var a2 = s.img2 && imgs[s.img2] ? s.aspect2 : s.aspect;
			return { head: s.head, sub: s.sub, layout: s.layout, frame: s.frame || "", aspect: M.screenAspect(s.aspect, P.style.statusBar), aspect2: M.screenAspect(a2 || s.aspect, P.style.statusBar) };
		});
	}
	/* draw slide i at the given size into a canvas (scale = canvas px per slide px) */
	function drawSlide(cv, i, size, scale) {
		var s = P.slides[i], W = size.w, H = size.h, x = cv.getContext("2d");
		cv.width = Math.max(1, Math.round(W * scale)); cv.height = Math.max(1, Math.round(H * scale));
		x.setTransform(scale, 0, 0, scale, 0, 0);
		var pal = M.palette(brandOf(s), s.dark), list = slidesForLayout();
		drawBg(x, s, i, size, pal);
		var L = M.slideLayout(list, i, size, opts());
		/* phones first when the caption may overlap them (wide / bottom): draw caption last anyway */
		L.phones.forEach(function (p) {
			var src = p.from != null ? P.slides[p.from] : s, key = p.img === 1 ? (src.img2 || src.img) : src.img;
			drawPhone(x, p, imgs[key], tops[key]);
		});
		drawCaption(x, s, L.cap, pal);
		return cv;
	}

	/* ---------- strip preview ---------- */
	function stripH() {
		var view = $("as-view"), full = view.classList.contains("mes-pfill") || document.fullscreenElement === view;
		if (full) return Math.max(240, window.innerHeight - 150);
		return Math.min(520, Math.max(300, Math.round(window.innerHeight * 0.5)));
	}
	function paintStrip() {
		cancelAnimationFrame(drawT);
		drawT = requestAnimationFrame(function () {
			var host = $("as-strip"), size = M.sizeById(pv), h = stripH(), w = Math.round(h * size.w / size.h);
			if (!P.slides.length) { host.innerHTML = "<div class='as-none'>Your slides show up here, side by side, the way they will look in the store.</div>"; return; }
			while (host.children.length > P.slides.length || (host.firstChild && !host.firstChild.classList.contains("as-slide"))) host.removeChild(host.lastChild || host.firstChild);
			P.slides.forEach(function (s, i) {
				var box = host.children[i];
				if (!box) {
					box = document.createElement("div"); box.className = "as-slide"; box.draggable = true;
					box.innerHTML = "<canvas></canvas><div class='as-sbar'><button type='button' data-a='l' aria-label='Move left'>◀</button><span class='as-sn'></span><button type='button' data-a='r' aria-label='Move right'>▶</button></div>";
					host.appendChild(box);
				}
				box.dataset.i = i;
				box.classList.toggle("is-cur", i === cur);
				box.querySelector(".as-sn").textContent = (i + 1) + (s.layout === "pano" && i < P.slides.length - 1 ? " ↔" : "");
				var cv = box.querySelector("canvas");
				cv.style.width = w + "px"; cv.style.height = h + "px";
				cv.setAttribute("aria-label", "Slide " + (i + 1) + ": " + (s.head || "no headline"));
				drawSlide(cv, i, size, (h * dpr) / size.h);
			});
			$("as-count").textContent = P.slides.length + " slide" + (P.slides.length === 1 ? "" : "s") + " · " + size.w + " × " + size.h;
			var c = host.children[cur]; if (c && c.scrollIntoView && !paintStrip.noScroll) { var r = c.getBoundingClientRect(), hr = host.getBoundingClientRect(); if (r.left < hr.left || r.right > hr.right) host.scrollLeft += r.left - hr.left - 20; }
			paintStrip.noScroll = false;
		});
	}
	function move(i, to) {
		if (to < 0 || to >= P.slides.length || to === i) return;
		var s = P.slides.splice(i, 1)[0]; P.slides.splice(to, 0, s); cur = to;
		$("as-strip").innerHTML = ""; changed(true);
	}
	function wireStrip() {
		var host = $("as-strip"), dragFrom = -1;
		host.addEventListener("click", function (e) {
			var box = e.target.closest(".as-slide"); if (!box) return;
			var i = Number(box.dataset.i), b = e.target.closest("button");
			if (b) { move(i, b.dataset.a === "l" ? i - 1 : i + 1); return; }
			cur = i; paintStrip.noScroll = true; changed(false);
		});
		host.addEventListener("dragstart", function (e) { var box = e.target.closest(".as-slide"); if (!box) return; dragFrom = Number(box.dataset.i); try { e.dataTransfer.setData("text/plain", "slide"); e.dataTransfer.effectAllowed = "move"; } catch (x) { /* ignore */ } box.classList.add("is-drag"); });
		host.addEventListener("dragend", function () { dragFrom = -1; Array.prototype.forEach.call(host.children, function (c) { c.classList.remove("is-drag", "is-over"); }); });
		host.addEventListener("dragover", function (e) { if (dragFrom < 0) return; var box = e.target.closest(".as-slide"); if (!box) return; e.preventDefault(); Array.prototype.forEach.call(host.children, function (c) { c.classList.toggle("is-over", c === box); }); });
		host.addEventListener("drop", function (e) { if (dragFrom < 0) return; var box = e.target.closest(".as-slide"); e.preventDefault(); if (box) move(dragFrom, Number(box.dataset.i)); dragFrom = -1; });
		host.addEventListener("keydown", function (e) {
			if (e.key === "ArrowRight" || e.key === "ArrowLeft") { var d = e.key === "ArrowRight" ? 1 : -1; if (e.altKey) move(cur, cur + d); else { cur = Math.max(0, Math.min(P.slides.length - 1, cur + d)); changed(false); } e.preventDefault(); }
		});
	}

	/* ---------- editors ---------- */
	function seg(host, list, val, onPick) {
		host.innerHTML = "";
		list.forEach(function (it) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = it[1]; b.setAttribute("aria-pressed", String(it[0] === val));
			b.addEventListener("click", function () { onPick(it[0]); });
			host.appendChild(b);
		});
	}
	function paintEditor() {
		var s = P.slides[cur], has = !!s;
		$("as-noslide").hidden = has; $("as-edbox").hidden = !has;
		$("as-edn").textContent = has ? (cur + 1) + " of " + P.slides.length : "";
		if (!has) return;
		if (document.activeElement !== $("as-head")) $("as-head").value = s.head;
		if (document.activeElement !== $("as-sub")) $("as-sub").value = s.sub;
		$("as-dark").checked = s.dark;
		$("as-sframe").value = s.frame || "";
		$("as-scolor").value = brandOf(s);
		$("as-scolor0").hidden = !s.color;
		$("as-img2l").hidden = s.layout !== "two";
		var lay = $("as-lays"); lay.innerHTML = "";
		M.LAYOUTS.forEach(function (L) {
			var b = document.createElement("button"); b.type = "button"; b.className = "as-lay"; b.setAttribute("aria-pressed", String(L[0] === s.layout));
			b.innerHTML = "<span class='as-ico as-ico-" + L[0] + "' aria-hidden='true'><i></i><i></i></span>" + esc(L[1]);
			b.addEventListener("click", function () { s.layout = L[0]; changed(true); });
			lay.appendChild(b);
		});
	}
	function paintStyle() {
		var st = P.style;
		$("as-sb").checked = st.statusBar;
		$("as-auto").checked = st.autoBrand; $("as-brand").value = st.brand || "#3b6fd8";
		seg($("as-bg"), M.BGS, st.bg, function (v) { st.bg = v; changed(true); });
		seg($("as-frame"), M.FRAMES, st.frame, function (v) { st.frame = v; changed(true); });
		$("as-font").value = st.font; $("as-bold").value = String(st.bold);
		$("as-hs").value = st.headScale; $("as-hsv").textContent = Math.round(st.headScale * 100) + "%";
		$("as-ss").value = st.subScale; $("as-ssv").textContent = Math.round(st.subScale * 100) + "%";
		$("as-hc").value = st.headColor || M.palette(st.brand || "#3b6fd8", false).head; $("as-hc0").hidden = !st.headColor;
		$("as-pc").value = st.pillColor || M.palette(st.brand || "#3b6fd8", false).pill; $("as-pc0").hidden = !st.pillColor;
		$("as-name").value = P.name;
		var sz = $("as-sizes"); sz.innerHTML = "";
		M.SIZES.forEach(function (S) {
			var l = document.createElement("label"); l.className = "as-size";
			l.innerHTML = "<input type='checkbox' value='" + S.id + "'" + (P.sizes.indexOf(S.id) >= 0 ? " checked" : "") + "><span><b>" + esc(S.store + " · " + S.label) + "</b> " + S.w + " × " + S.h + "<small>" + esc(S.note) + "</small></span>";
			l.querySelector("input").addEventListener("change", function (e) { var k = P.sizes.indexOf(S.id); if (e.target.checked && k < 0) P.sizes.push(S.id); if (!e.target.checked && k >= 0) P.sizes.splice(k, 1); save(); });
			sz.appendChild(l);
		});
	}
	function changed(saveIt) { if (cur >= P.slides.length) cur = Math.max(0, P.slides.length - 1); if (P.style.autoBrand && P.style.brand) $("as-brand").value = P.style.brand; paintEditor(); paintStrip(); if (saveIt) save(); }

	function wire() {
		var st = P.style;
		$("as-files").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
		$("as-example").addEventListener("click", example);
		var drop = document.body;
		drop.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); $("as-drop").classList.add("is-over"); } });
		drop.addEventListener("dragleave", function (e) { if (!e.relatedTarget) $("as-drop").classList.remove("is-over"); });
		drop.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return; e.preventDefault(); $("as-drop").classList.remove("is-over"); addFiles(e.dataTransfer.files); });
		document.addEventListener("paste", function (e) {
			var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
			var fs = []; Array.prototype.forEach.call((e.clipboardData && e.clipboardData.items) || [], function (it) { if (it.kind === "file") { var f = it.getAsFile(); if (f) fs.push(f); } });
			if (fs.length) { e.preventDefault(); addFiles(fs); }
		});
		$("as-head").addEventListener("input", function () { if (P.slides[cur]) { P.slides[cur].head = this.value; changed(true); } });
		$("as-sub").addEventListener("input", function () { if (P.slides[cur]) { P.slides[cur].sub = this.value; changed(true); } });
		$("as-dark").addEventListener("change", function () { P.slides[cur].dark = this.checked; changed(true); });
		M.FRAMES.forEach(function (f) { var o = document.createElement("option"); o.value = f[0]; o.textContent = f[1]; $("as-sframe").appendChild(o); });
		$("as-sframe").addEventListener("change", function () { P.slides[cur].frame = this.value; changed(true); });
		$("as-scolor").addEventListener("input", function () { P.slides[cur].color = this.value; changed(true); });
		$("as-scolor0").addEventListener("click", function () { P.slides[cur].color = ""; changed(true); });
		$("as-repl").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (!f) return; addImage(f).then(function (r) { var s = P.slides[cur]; s.img = r.key; s.aspect = r.aspect; forgetUnused(); if (cur === 0) autoBrand(); changed(true); }); });
		$("as-img2").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (!f) return; addImage(f).then(function (r) { var s = P.slides[cur]; s.img2 = r.key; s.aspect2 = r.aspect; forgetUnused(); changed(true); }); });
		$("as-dup").addEventListener("click", function () { if (P.slides.length >= 20) { toast("20 slides is the most."); return; } var c = JSON.parse(JSON.stringify(P.slides[cur])); c.id = M.newSlide().id; P.slides.splice(cur + 1, 0, c); cur++; $("as-strip").innerHTML = ""; changed(true); });
		$("as-del").addEventListener("click", function () {
			var gone = P.slides.splice(cur, 1)[0], at = cur; $("as-strip").innerHTML = ""; changed(true);
			toast("Slide deleted. Press Ctrl+Z to bring it back.");
			lastDel = { s: gone, at: at };
			setTimeout(function () { if (lastDel && lastDel.s === gone) { lastDel = null; forgetUnused(); } }, 15000);
		});
		document.addEventListener("keydown", function (e) {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && lastDel && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) { e.preventDefault(); P.slides.splice(lastDel.at, 0, lastDel.s); cur = lastDel.at; lastDel = null; $("as-strip").innerHTML = ""; changed(true); toast("Slide back."); }
		});
		var starters = $("as-starters");
		M.STARTERS.forEach(function (s) { var b = document.createElement("button"); b.type = "button"; b.className = "as-chip"; b.textContent = s[0]; b.title = s[0] + " / " + s[1]; b.addEventListener("click", function () { var sl = P.slides[cur]; if (!sl) return; sl.head = s[0]; sl.sub = s[1]; $("as-head").value = s[0]; $("as-sub").value = s[1]; changed(true); }); starters.appendChild(b); });

		$("as-auto").addEventListener("change", function () { st.autoBrand = this.checked; autoBrand(); paintStyle(); changed(true); });
		$("as-brand").addEventListener("input", function () { st.brand = this.value; st.autoBrand = false; $("as-auto").checked = false; changed(true); });
		M.FONTS.forEach(function (f) { var o = document.createElement("option"); o.value = f[0]; o.textContent = f[1]; $("as-font").appendChild(o); });
		$("as-sb").addEventListener("change", function () { st.statusBar = this.checked; changed(true); });
		$("as-font").addEventListener("change", function () { st.font = this.value; changed(true); });
		$("as-bold").addEventListener("change", function () { st.bold = Number(this.value); changed(true); });
		$("as-hs").addEventListener("input", function () { st.headScale = Number(this.value); $("as-hsv").textContent = Math.round(st.headScale * 100) + "%"; changed(true); });
		$("as-ss").addEventListener("input", function () { st.subScale = Number(this.value); $("as-ssv").textContent = Math.round(st.subScale * 100) + "%"; changed(true); });
		$("as-hc").addEventListener("input", function () { st.headColor = this.value; $("as-hc0").hidden = false; changed(true); });
		$("as-hc0").addEventListener("click", function () { st.headColor = ""; paintStyle(); changed(true); });
		$("as-pc").addEventListener("input", function () { st.pillColor = this.value; $("as-pc0").hidden = false; changed(true); });
		$("as-pc0").addEventListener("click", function () { st.pillColor = ""; paintStyle(); changed(true); });
		$("as-name").addEventListener("input", function () { P.name = this.value.slice(0, 80); save(); });

		var pvs = $("as-pvsize");
		M.SIZES.forEach(function (S) { if (S.w > S.h) return; var o = document.createElement("option"); o.value = S.id; o.textContent = S.store + " · " + S.label; pvs.appendChild(o); });
		pvs.value = pv;
		pvs.addEventListener("change", function () { pv = this.value; prefs({ pv: pv }); $("as-strip").innerHTML = ""; paintStrip(); });

		$("as-zip").addEventListener("click", exportZip);
		$("as-one").addEventListener("click", exportOne);
		$("as-save").addEventListener("click", saveJson);
		$("as-open").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) openJson(f); });
		$("as-new").addEventListener("click", function () {
			if (P.slides.length && !confirm("Start over? This removes every slide and screenshot from this browser.")) return;
			P = M.normalize({}); imgs = {}; cur = 0; idb("img", "readwrite", function (s) { return s.clear(); }); $("as-strip").innerHTML = ""; paintStyle(); changed(true);
		});
		wireStrip();
		window.addEventListener("resize", function () { paintStrip(); });
		function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add($("as-view"), { bar: $("as-vbtns"), onChange: function () { setTimeout(paintStrip, 40); } }); } }
		addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
	}
	var lastDel = null;

	/* ---------- export ---------- */
	function toBlob(cv) { return new Promise(function (res) { cv.toBlob(function (b) { res(b); }, "image/png"); }); }
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
	function renderSet(sizes, each) {
		var jobs = [];
		sizes.forEach(function (id) {
			var size = M.sizeById(id);
			if (size.w > size.h) jobs.push({ size: size, i: 0, wide: true });
			else P.slides.forEach(function (s, i) { jobs.push({ size: size, i: i }); });
		});
		var k = 0;
		function next() {
			if (k >= jobs.length) return Promise.resolve();
			var j = jobs[k++], cv = document.createElement("canvas");
			drawSlide(cv, j.i, j.size, 1);
			return toBlob(cv).then(function (b) { return each(j, b, k, jobs.length); }).then(function () { return new Promise(function (r) { setTimeout(r, 0); }); }).then(next);
		}
		return next();
	}
	function exportZip() {
		if (busy) return;
		if (!P.slides.length) { toast("Add a screenshot first."); return; }
		if (!P.sizes.length) { toast("Tick at least one size."); return; }
		if (!window.MESImg || !MESImg.zipStore) { toast("Could not load the ZIP maker. Reload the page."); return; }
		busy = true; var files = [], prog = $("as-prog");
		renderSet(P.sizes, function (j, b, k, n) {
			prog.textContent = "Making " + k + " of " + n + "…";
			return b.arrayBuffer().then(function (buf) { files.push({ name: M.folderName(j.size) + "/" + (j.wide ? "feature-graphic-1024x500.png" : M.fileName(j.i, P.slides[j.i], j.size)), data: new Uint8Array(buf) }); });
		}).then(function () {
			download(new Blob([MESImg.zipStore(files)], { type: "application/zip" }), (M.slug(P.name) || "app") + "-store-screenshots.zip");
			prog.textContent = files.length + " pictures saved.";
		}).catch(function () { prog.textContent = "Something went wrong. Try fewer sizes at a time."; }).then(function () { busy = false; });
	}
	function exportOne() {
		if (!P.slides.length) { toast("Add a screenshot first."); return; }
		var size = M.sizeById(pv), cv = document.createElement("canvas");
		drawSlide(cv, cur, size, 1);
		toBlob(cv).then(function (b) { download(b, M.fileName(cur, P.slides[cur], size)); });
	}
	function blobToDataUrl(b) { return new Promise(function (res) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.readAsDataURL(b); }); }
	function saveJson() {
		var keys = {}; P.slides.forEach(function (s) { if (s.img) keys[s.img] = 1; if (s.img2) keys[s.img2] = 1; });
		Promise.all(Object.keys(keys).map(function (k) { return idb("img", "readonly", function (st) { return st.get(k); }).then(function (b) { return b ? blobToDataUrl(b).then(function (u) { return [k, u]; }) : null; }); })).then(function (list) {
			var out = { app: "mes-app-screenshots", v: 1, project: P, images: {} };
			list.forEach(function (x) { if (x) out.images[x[0]] = x[1]; });
			download(new Blob([JSON.stringify(out)], { type: "application/json" }), (M.slug(P.name) || "app") + "-screenshots.json");
		});
	}
	function openJson(f) {
		f.text().then(function (t) {
			var o = JSON.parse(t); if (!o || o.app !== "mes-app-screenshots") throw new Error("x");
			var np = M.normalize(o.project), pend = [];
			Object.keys(o.images || {}).forEach(function (k) {
				if (!/^data:image\//.test(o.images[k])) return;
				pend.push(fetch(o.images[k]).then(function (r) { return r.blob(); }).then(function (b) { return idb("img", "readwrite", function (st) { return st.put(b, k); }).then(function () { return decode(b); }).then(function (im) { imgs[k] = im; topOf(k, im); }); }));
			});
			return Promise.all(pend).then(function () { P = np; cur = 0; $("as-strip").innerHTML = ""; paintStyle(); changed(true); toast("Project opened."); });
		}).catch(function () { toast("That file is not a project from this page."); });
	}

	/* ---------- example: three made-up app screens ---------- */
	function fakeScreen(n) {
		var c = document.createElement("canvas"), W = 1179, H = 2556, x = c.getContext("2d"), acc = ["#0e7c66", "#0e7c66", "#0e7c66"][n];
		c.width = W; c.height = H;
		x.fillStyle = n === 2 ? "#0f172a" : "#f6f7f9"; x.fillRect(0, 0, W, H);
		x.fillStyle = n === 2 ? "#e5e7eb" : "#111827"; x.font = "600 44px sans-serif"; x.fillText("9:41", 70, 90);
		x.fillStyle = acc; x.fillRect(0, 150, W, 220); x.fillStyle = "#fff"; x.font = "700 80px sans-serif"; x.fillText(["Water Tracker", "Today", "History"][n], 70, 290);
		for (var k = 0; k < 5; k++) {
			rr(x, 60, 450 + k * 380, W - 120, 330, 40); x.fillStyle = n === 2 ? "#1e293b" : "#fff"; x.fill();
			x.fillStyle = n === 2 ? "#cbd5e1" : "#374151"; x.font = "600 54px sans-serif"; x.fillText(["Goal 2.4 L", "Glasses: 6", "Streak: 9 days", "Last drink 10:20", "Remind me hourly"][k], 110, 560 + k * 380);
			x.fillStyle = acc; rr(x, 110, 620 + k * 380, (W - 220) * (0.3 + 0.13 * ((k + n) % 5)), 40, 20); x.fill();
		}
		return new Promise(function (res) { c.toBlob(res, "image/png"); });
	}
	function example() {
		Promise.all([0, 1, 2].map(fakeScreen)).then(function (bl) {
			bl.forEach(function (b, i) { b.name = "example-" + i + ".png"; });
			var before = P.slides.length;
			addFiles(bl).then(function () {
				var t = [["Drink more water", "Simple daily goals"], ["See your day at a glance", "Glasses, streaks, reminders"], ["Easy on the eyes", "Dark mode built in"]];
				for (var i = 0; i < 3 && P.slides[before + i]; i++) { P.slides[before + i].head = t[i][0]; P.slides[before + i].sub = t[i][1]; }
				if (P.slides[before + 1]) P.slides[before + 1].layout = "pano";
				if (P.slides[before + 2]) P.slides[before + 2].dark = true;
				changed(true);
			});
		});
	}

	/* ---------- start ---------- */
	pv = prefs().pv || "ios69";
	if (!M.SIZES.some(function (S) { return S.id === pv && S.w <= S.h; })) pv = "ios69";
	wire();
	openDb().then(function () { return idb("kv", "readonly", function (st) { return st.get("project"); }); }).then(function (p) {
		if (p) P = M.normalize(p);
		return loadImages();
	}).then(function () { paintStyle(); changed(false); });
	paintStyle(); changed(false);

	window.MESShotsDebug = {
		project: function () { return P; },
		add: function (blobs) { return addFiles(blobs); },
		set: function (fn) { fn(P); paintStyle(); changed(true); },
		render: function (i, sizeId) { var cv = document.createElement("canvas"); drawSlide(cv, i, M.sizeById(sizeId), 1); return cv.toDataURL("image/png"); },
		count: function () { return P.slides.length; }
	};
})();
