/* MES GPS Camera page. Needs MESGeoCam (lib.js), MESExif (exif-viewer), MESImg (image-converter). */
(function () {
	'use strict';
	var G = window.MESGeoCam, $ = function (id) { return document.getElementById(id); }, root = $('gc');
	if (!root || !G) return;
	var KEY = 'mes-gps-camera:v1', APP = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
	var US = /^en-US$/i.test(navigator.language || '');
	var DEF = {
		tpl: 'classic', pos: 'b', theme: 'dark', bg: '#0b1220', fg: '#ffffff', size: 100, op: 55,
		show: { title: true, address: true, coords: true, alt: true, acc: false, heading: true, speed: false, date: true, project: true, note: true, extra: true, map: true, logo: true, flag: true },
		fmt: 'dd', dec: 6, datef: US ? 'us' : 'long', h12: US ? 1 : 0, zone: 'off', tz: '', units: US ? 'imp' : 'met', split: 0,
		project: '', title: '', note: '', xlabel: '', extra: '', logo: '', logopos: 'box', mapstyle: 'liberty', zoom: 16, q: 0.85, max: 1920,
		exif: true, orig: false, autodl: false, autosave: true, grid: false, timer: 0, facing: 'environment'
	};
	var S = load();
	function load() { var o; try { o = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { o = {}; } var s = JSON.parse(JSON.stringify(DEF)); for (var k in o) if (k in s) s[k] = o[k]; s.show = Object.assign({}, DEF.show, o.show || {}); return s; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save the settings (the logo may be too big).'); } }
	function toast(msg, ms) { var t = document.createElement('div'); t.className = 'tu-toast gc-toast'; t.textContent = msg; (document.fullscreenElement || document.body).appendChild(t); setTimeout(function () { t.remove(); }, ms || 3200); }
	function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

	/* ================= location ================= */
	var loc = null, place = null, manual = null, watchId = null, heading = null, compassOn = false, lastGeo = null, geoBusy = false;
	var geoCache = {};
	function cur() {
		var L = manual || loc;
		return L ? { lat: L.lat, lon: L.lon, alt: L.alt, acc: L.acc, speed: L.speed, heading: compassOn && heading != null ? heading : (L.heading != null && L.speed > 1 ? L.heading : null), place: manual && manual.place ? manual.place : place } : null;
	}
	function startGPS(quiet) {
		if (!navigator.geolocation) { setLocSt('No GPS in this browser', 'bad'); showWhy('This browser cannot give a location. Type one with "Type a location".'); return; }
		if (watchId != null) return;
		setLocSt('Finding you…', 'busy');
		watchId = navigator.geolocation.watchPosition(function (p) {
			var c = p.coords; loc = { lat: c.latitude, lon: c.longitude, alt: c.altitude, acc: c.accuracy, speed: c.speed, heading: c.heading, t: p.timestamp };
			setLocSt(c.accuracy <= 30 ? 'GPS ✓' : 'Approximate', c.accuracy <= 30 ? 'ok' : 'warn'); $('gc-why').hidden = true;
			if (!manual) maybeGeocode(loc); paintLoc(); redrawAll();
		}, function (e) {
			watchId = null;
			var m = e.code === 1 ? 'Location was not allowed' : e.code === 3 ? 'No GPS signal yet' : 'Location not available';
			setLocSt(m, 'bad');
			if (!quiet || e.code === 1) showWhy(e.code === 1 ? (APP ? 'Allow location for MES GPS Camera in your phone\'s Settings, then tap Find my location.' : 'Allow location for mes.fm in your browser\'s site settings (the icon left of the address), then tap Find my location. Or type a location.') : 'Try outdoors or near a window, or type a location.');
			if (e.code === 3) setTimeout(function () { startGPS(true); }, 3000);
		}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
	}
	function setLocSt(t, k) { var e = $('gc-locst'); e.textContent = t; e.className = 'gc-pill gc-pill--' + (k || ''); var c = $('gc-camst'); if (c) c.textContent = (k === 'ok' ? '● ' : '○ ') + t; }
	function showWhy(t) { var w = $('gc-why'); w.textContent = t; w.hidden = false; }
	function maybeGeocode(L) {
		if (geoBusy) return;
		if (lastGeo && G.dist(lastGeo, L) < Math.max(35, Math.min(150, (L.acc || 0)))) return;
		geoBusy = true; var at = { lat: L.lat, lon: L.lon };
		lookup(at.lat, at.lon).then(function (p) { if (p) { place = p; lastGeo = at; paintLoc(); redrawAll(); } }).catch(function () {}).then(function () { setTimeout(function () { geoBusy = false; }, 4000); });
	}
	/* Photon (komoot, OpenStreetMap data, street level) then BigDataCloud's free client-side API */
	function lookup(lat, lon) {
		var k = lat.toFixed(4) + ',' + lon.toFixed(4);
		if (geoCache[k]) return Promise.resolve(geoCache[k]);
		function get(u, conv) { var ac = window.AbortController ? new AbortController() : null; var t = setTimeout(function () { if (ac) ac.abort(); }, 8000); return fetch(u, ac ? { signal: ac.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); }).then(conv); }
		var lang = /^(de|fr|it)/i.test(navigator.language) ? navigator.language.slice(0, 2) : 'en';
		return get('https://photon.komoot.io/reverse?lat=' + lat.toFixed(6) + '&lon=' + lon.toFixed(6) + '&lang=' + lang + '&limit=1', G.fromPhoton)
			.then(function (p) { if (!p) throw new Error('none'); return p; })
			.catch(function () { return get('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat.toFixed(6) + '&longitude=' + lon.toFixed(6) + '&localityLanguage=' + (navigator.language || 'en').slice(0, 2), G.fromBDC); })
			.then(function (p) { if (p) geoCache[k] = p; return p; });
	}
	function paintLoc() {
		var c = cur(); if (!c) return;
		var f = G.fmtCoords(c.lat, c.lon, S.fmt, S.dec);
		$('gc-coord').textContent = f.both;
		var p = c.place; $('gc-addr').textContent = p ? (p.line || p.title) : 'Looking up the address…';
		var m = [];
		if (c.acc != null) m.push('Accuracy ' + G.fmtAcc(c.acc, S.units));
		if (c.alt != null) m.push('Altitude ' + G.fmtAlt(c.alt, S.units));
		if (c.heading != null) m.push('Facing ' + Math.round(c.heading) + '° ' + G.cardinal(c.heading));
		if (manual) m.push('Typed by hand');
		$('gc-locmeta').textContent = m.join(' · ');
	}
	$('gc-locbtn').addEventListener('click', function () { manual = null; if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } startGPS(); });
	$('gc-manbtn').addEventListener('click', function () { var m = $('gc-man'); m.hidden = !m.hidden; if (!m.hidden) { var c = cur(); if (c && !$('gc-manc').value) $('gc-manc').value = c.lat.toFixed(6) + ', ' + c.lon.toFixed(6); $('gc-manc').focus(); } });
	$('gc-manok').addEventListener('click', function () {
		var p = G.parseCoords($('gc-manc').value); if (!p) { toast('Those coordinates were not understood. Try 49.2827, -123.1207'); return; }
		var a = $('gc-mana').value.trim();
		manual = { lat: p.lat, lon: p.lon, alt: null, acc: null, place: a ? { title: a, line: '', cc: '' } : null };
		setLocSt('Typed location', 'warn');
		if (!a) lookup(p.lat, p.lon).then(function (pl) { if (manual && pl) { manual.place = pl; paintLoc(); redrawAll(); } }).catch(function () {});
		paintLoc(); redrawAll(); $('gc-man').hidden = true;
	});
	$('gc-manlive').addEventListener('click', function () { manual = null; $('gc-man').hidden = true; startGPS(); paintLoc(); redrawAll(); });
	$('gc-copyloc').addEventListener('click', function () {
		var c = cur(); if (!c) { toast('No location yet'); return; }
		var t = G.fmtCoords(c.lat, c.lon, S.fmt, S.dec).both + (c.place ? '\n' + (c.place.line || c.place.title) : '') + '\nhttps://www.openstreetmap.org/?mlat=' + c.lat.toFixed(6) + '&mlon=' + c.lon.toFixed(6) + '#map=17/' + c.lat.toFixed(6) + '/' + c.lon.toFixed(6);
		(navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Copied'); }).catch(function () { prompt('Copy this:', t); });
	});
	/* compass */
	var compassT = null, gotCompass = false;
	function onOrient(ev) {
		var ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0, h = G.headingFrom(ev, ang);
		if (h == null) return; gotCompass = true; heading = G.smoothHeading(heading, h, 0.3);
	}
	function compassStart() {
		function go() {
			compassOn = true; gotCompass = false; $('gc-compbtn').classList.add('on');
			if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient); else window.addEventListener('deviceorientation', onOrient);
			clearTimeout(compassT); compassT = setTimeout(function () { if (!gotCompass) { toast('No compass found on this device.'); compassStop(); } }, 2500);
		}
		var D = window.DeviceOrientationEvent;
		if (D && typeof D.requestPermission === 'function') D.requestPermission().then(function (r) { if (r === 'granted') go(); else toast('The compass was not allowed.'); }).catch(function () { toast('The compass could not start.'); });
		else if (D) go(); else toast('No compass in this browser.');
	}
	function compassStop() { compassOn = false; heading = null; $('gc-compbtn').classList.remove('on'); window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient); paintLoc(); redrawAll(); }
	$('gc-compbtn').addEventListener('click', function () { if (compassOn) compassStop(); else compassStart(); });

	/* ================= small map (OpenFreeMap vector tiles drawn by MapLibre, copied to a canvas) ================= */
	var ML = { p: null, map: null, style: '', key: '', img: null, chain: Promise.resolve() };
	function loadML() {
		if (window.maplibregl) return Promise.resolve();
		if (ML.p) return ML.p;
		ML.p = new Promise(function (ok, no) {
			var bases = ['https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/', 'https://unpkg.com/maplibre-gl@5.24.1/dist/'];
			(function tryB(i) {
				if (i >= bases.length) { ML.p = null; no(new Error('The map could not load')); return; }
				var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = bases[i] + 'maplibre-gl.css'; document.head.appendChild(l);
				var s = document.createElement('script'); s.src = bases[i] + 'maplibre-gl.js'; s.onload = function () { ok(); }; s.onerror = function () { s.remove(); tryB(i + 1); }; document.head.appendChild(s);
			})(0);
		});
		return ML.p;
	}
	function mapSnap(lat, lon, zoom, style) {
		var key = style + '|' + zoom + '|' + lat.toFixed(5) + ',' + lon.toFixed(5);
		if (ML.key === key && ML.img) return Promise.resolve(ML.img);
		var job = ML.chain.then(function () {
			if (ML.key === key && ML.img) return ML.img;
			return loadML().then(function () {
				return new Promise(function (res) {
					var done = false, map;
					function fin() {
						if (done) return; done = true;
						var src = map.getCanvas(), c = canvas(400, 400), x = c.getContext('2d');
						try { x.drawImage(src, 0, 0, 400, 400); } catch (e) {}
						// pin
						x.save(); x.translate(200, 200); x.fillStyle = '#e11d48'; x.strokeStyle = '#fff'; x.lineWidth = 5;
						x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-8, -18, -26, -30, -26, -52); x.arc(0, -52, 26, Math.PI, 0); x.bezierCurveTo(26, -30, 8, -18, 0, 0); x.closePath(); x.stroke(); x.fill();
						x.fillStyle = '#fff'; x.beginPath(); x.arc(0, -52, 10, 0, 7); x.fill(); x.restore();
						x.font = '600 15px system-ui, sans-serif'; var t = '© OpenStreetMap', w = x.measureText(t).width;
						x.fillStyle = 'rgba(255,255,255,.8)'; x.fillRect(400 - w - 10, 380, w + 10, 20); x.fillStyle = '#333'; x.fillText(t, 400 - w - 5, 396);
						ML.key = key; ML.img = c; res(c);
					}
					if (!ML.map || ML.style !== style) {
						if (ML.map) try { ML.map.remove(); } catch (e) {}
						ML.style = style;
						ML.map = new window.maplibregl.Map({ container: 'gc-mapbox', style: 'https://tiles.openfreemap.org/styles/' + style, center: [lon, lat], zoom: zoom, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0, pixelRatio: 1 });
					} else ML.map.jumpTo({ center: [lon, lat], zoom: zoom });
					map = ML.map; map.once('idle', fin); setTimeout(fin, 9000);
				});
			});
		});
		ML.chain = job.catch(function () {});
		return job;
	}
	var mapWant = '';
	function refreshMap() {
		var c = cur(); if (!c || !S.show.map || !G.TEMPLATES[S.tpl].map) return;
		var k = S.mapstyle + '|' + S.zoom + '|' + c.lat.toFixed(5) + ',' + c.lon.toFixed(5); if (k === mapWant) return; mapWant = k;
		mapSnap(c.lat, c.lon, S.zoom, S.mapstyle).then(function () { redrawAll(); thumbsLater(); }).catch(function () {});
	}

	/* ================= logo ================= */
	var logoImg = null;
	function loadLogo() { logoImg = null; $('gc-logoprev').innerHTML = ''; $('gc-logox').hidden = !S.logo; if (!S.logo) return; var i = new Image(); i.onload = function () { logoImg = i; redrawAll(); }; i.src = S.logo; var p = new Image(); p.src = S.logo; p.alt = 'My logo'; $('gc-logoprev').appendChild(p); }
	$('gc-logobtn').addEventListener('click', function () { $('gc-logofile').click(); });
	$('gc-logofile').addEventListener('change', function () {
		var f = this.files[0]; this.value = ''; if (!f) return;
		var url = URL.createObjectURL(f), i = new Image();
		i.onload = function () { var k = Math.min(1, 512 / Math.max(i.width, i.height)), c = canvas(i.width * k, i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(url); S.logo = c.toDataURL('image/png'); save(); loadLogo(); };
		i.onerror = function () { toast('That picture could not be read.'); }; i.src = url;
	});
	$('gc-logox').addEventListener('click', function () { S.logo = ''; save(); loadLogo(); redrawAll(); });

	/* ================= drawing the stamp ================= */
	var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
	function theme() {
		var a = S.op / 100;
		if (S.theme === 'light') return { box: 'rgba(255,255,255,' + a + ')', fg: '#111827', sub: '#374151', line: 'rgba(0,0,0,.15)', shadow: false };
		if (S.theme === 'clear') return { box: null, fg: '#ffffff', sub: '#f3f4f6', line: 'rgba(255,255,255,.5)', shadow: true };
		if (S.theme === 'yellow') return { box: 'rgba(0,0,0,' + a + ')', fg: '#facc15', sub: '#fde68a', line: 'rgba(250,204,21,.35)', shadow: false };
		if (S.theme === 'custom') { var h = S.bg.replace('#', ''), r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16); return { box: 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')', fg: S.fg, sub: S.fg, line: 'rgba(127,127,127,.35)', shadow: false }; }
		return { box: 'rgba(0,0,0,' + a + ')', fg: '#ffffff', sub: '#e5e7eb', line: 'rgba(255,255,255,.25)', shadow: false };
	}
	function rr(x, X, Y, W, H, r) { r = Math.min(r, W / 2, H / 2); x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
	function txt(x, t, X, Y, th) { if (th.shadow) { x.save(); x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 6; x.shadowOffsetX = 1; x.shadowOffsetY = 1; x.fillText(t, X, Y); x.restore(); } else x.fillText(t, X, Y); }
	/* data = {lat, lon, alt, acc, heading, speed, date, place, project, note, extra} ; assets = {map, logo} */
	function drawStamp(x, W, H, data, assets) {
		var o = { show: S.show, fmt: S.fmt, dec: S.dec, date: S.datef, h12: !!+S.h12, zone: S.zone === 'off' ? 'off' : S.zone, tz: S.tz || undefined, units: S.units, split: !!+S.split, title: S.title, extraLabel: S.xlabel || 'Info' };
		var R = G.stampRows(data, o), th = theme(), s = Math.min(W, H) / 1000 * 1.6 * (S.size / 100), m = Math.round(16 * s), pad = Math.round(16 * s);
		var map = S.show.map && assets.map && data.lat != null ? assets.map : null, logo = S.show.logo && assets.logo ? assets.logo : null;
		var title = (R.flag && S.show.flag ? R.flag + ' ' : '') + R.title, rows = R.rows, tpl = S.tpl, pos = S.pos;
		x.save(); x.textBaseline = 'alphabetic';
		function lineText(r) { return o.split || r.k === 'project' || r.k === 'note' || r.k === 'extra' ? (r.k === 'address' ? r.v : r.label + ': ' + r.v) : r.v; }
		if (logo && S.logopos !== 'box') {
			var lh = 90 * s, lw = logo.width / logo.height * lh; if (lw > W * 0.3) { lw = W * 0.3; lh = lw * logo.height / logo.width; }
			x.drawImage(logo, S.logopos === 'tl' ? m : W - m - lw, m, lw, lh); logo = null;
		}
		var corner = pos.length === 2, top = pos.charAt(0) === 't', left = pos === 'tl' || pos === 'bl';

		if (tpl === 'ticker') {
			var f = Math.round(20 * s); x.font = '600 ' + f + 'px ' + FONT;
			var parts = [];
			rows.forEach(function (r) { if (r.k === 'date' || r.k === 'coords' || r.k === 'lat' || r.k === 'lon' || r.k === 'misc') parts.push(r.v); });
			if (R.title) parts.push(title); rows.forEach(function (r) { if (r.k === 'project' || r.k === 'note' || r.k === 'extra') parts.push(r.v); });
			var lines = G.wrap(parts.join('   |   '), W - 2 * pad - (logo ? 70 * s : 0), function (t) { return x.measureText(t).width; }, 3), bh = lines.length * f * 1.35 + pad;
			var by = top ? 0 : H - bh;
			if (th.box) { x.fillStyle = th.box; x.fillRect(0, by, W, bh); }
			x.fillStyle = th.fg; lines.forEach(function (l, i) { txt(x, l, pad, by + pad / 2 + f * (1.05 + i * 1.35), th); });
			if (logo) { var lh2 = bh - pad / 2, lw2 = logo.width / logo.height * lh2; x.drawImage(logo, W - pad / 2 - lw2, by + pad / 4, lw2, lh2); }
			x.restore(); return;
		}
		if (tpl === 'minimal' || tpl === 'bold') {
			var big = tpl === 'bold', items = [];
			if (big) {
				var cc = data.lat != null ? G.fmtCoords(data.lat, data.lon, S.fmt, S.dec) : null;
				if (cc && S.show.coords) { if (cc.one) items.push({ t: cc.both, f: 50, w: 800 }); else { items.push({ t: cc.lat, f: 56, w: 800 }); items.push({ t: cc.lon, f: 56, w: 800 }); } }
				if (R.title) items.push({ t: title, f: 26, w: 600 });
				rows.forEach(function (r) { if (r.k !== 'coords' && r.k !== 'lat' && r.k !== 'lon' && r.k !== 'address') items.push({ t: lineText(r), f: 22, w: 500 }); });
			} else {
				if (R.title) items.push({ t: title, f: 28, w: 700 });
				rows.forEach(function (r) { items.push({ t: lineText(r), f: 22, w: 500 }); });
			}
			var maxW = (corner ? 0.62 : 0.92) * W, out = [];
			items.forEach(function (it) { x.font = it.w + ' ' + Math.round(it.f * s) + 'px ' + FONT; G.wrap(it.t, maxW, function (t) { return x.measureText(t).width; }, 3).forEach(function (l) { out.push({ t: l, f: Math.round(it.f * s), w: it.w }); }); });
			var hgt = 0, wid = 0; out.forEach(function (l) { x.font = l.w + ' ' + l.f + 'px ' + FONT; hgt += l.f * 1.3; wid = Math.max(wid, x.measureText(l.t).width); });
			var lw3 = 0, lh3 = 0; if (logo) { lh3 = 70 * s; lw3 = logo.width / logo.height * lh3; }
			var bw = Math.max(wid, lw3) + 2 * pad, bh2 = hgt + pad * 1.4 + (logo ? lh3 + pad / 2 : 0);
			var bx = corner ? (left ? m : W - m - bw) : (W - bw) / 2, by2 = top ? m : H - m - bh2;
			var bth = big ? th : { box: th.box && S.theme !== 'clear' ? th.box : null, fg: th.fg, sub: th.sub, shadow: true };
			if (!big) bth.box = null;
			if (bth.box) { x.fillStyle = bth.box; rr(x, bx, by2, bw, bh2, 14 * s); x.fill(); }
			var ty = by2 + pad * 0.7, align = corner ? (left ? 'left' : 'right') : 'center', ax = align === 'left' ? bx + pad : align === 'right' ? bx + bw - pad : bx + bw / 2;
			if (logo) { x.drawImage(logo, align === 'left' ? bx + pad : align === 'right' ? bx + bw - pad - lw3 : bx + (bw - lw3) / 2, ty, lw3, lh3); ty += lh3 + pad / 2; }
			x.textAlign = align;
			out.forEach(function (l) {
				ty += l.f * 1.05; x.font = l.w + ' ' + l.f + 'px ' + FONT; x.fillStyle = bth.fg;
				if (big && !bth.box) { x.lineWidth = l.f * 0.12; x.strokeStyle = 'rgba(0,0,0,.75)'; x.lineJoin = 'round'; x.strokeText(l.t, ax, ty); x.fillText(l.t, ax, ty); } else txt(x, l.t, ax, ty, bth);
				ty += l.f * 0.25;
			});
			x.restore(); return;
		}
		if (tpl === 'survey') {
			var fs = Math.round(20 * s), lab = [], tw = Math.min(W - 2 * m, (corner ? 640 : 900) * s), labW = 0;
			x.font = '700 ' + fs + 'px ' + FONT;
			var srows = [];
			if (data.project && S.show.project) srows.push(['Project', data.project]);
			if (R.title) srows.push(['Place', title]);
			if (data.place && data.place.line && S.show.address && data.place.line !== R.title) srows.push(['Address', data.place.line]);
			if (data.lat != null && S.show.coords) { var c2 = G.fmtCoords(data.lat, data.lon, S.fmt, S.dec); if (c2.one) srows.push([G.FORMATS[S.fmt], c2.both]); else { srows.push(['Latitude', c2.lat]); srows.push(['Longitude', c2.lon]); } if (S.fmt !== 'utm') srows.push(['UTM', G.fmtUTM(data.lat, data.lon)]); }
			if (data.alt != null && S.show.alt) srows.push(['Elevation', G.fmtAlt(data.alt, S.units)]);
			if (data.acc != null && S.show.acc) srows.push(['Accuracy', G.fmtAcc(data.acc, S.units)]);
			if (data.heading != null && S.show.heading) srows.push(['Bearing', Math.round(data.heading) % 360 + '° ' + G.cardinal(data.heading)]);
			if (data.date && S.show.date) srows.push(['Date', G.fmtDate(data.date, o)]);
			if (data.note && S.show.note) srows.push(['Note', data.note]);
			if (data.extra && S.show.extra) srows.push([S.xlabel || 'Info', data.extra]);
			srows.forEach(function (r) { labW = Math.max(labW, x.measureText(r[0]).width); });
			var vw = tw - labW - 3 * pad, body = [];
			srows.forEach(function (r) { x.font = '500 ' + fs + 'px ' + FONT; body.push({ l: r[0], v: G.wrap(r[1], vw, function (t) { return x.measureText(t).width; }, 3) }); });
			var rh = fs * 1.4, bh3 = pad; body.forEach(function (b) { bh3 += b.v.length * rh + fs * 0.35; }); bh3 += pad * 0.6;
			var lh4 = 0, lw4 = 0; if (logo) { lh4 = 56 * s; lw4 = logo.width / logo.height * lh4; bh3 += lh4 + pad * 0.5; }
			var bx3 = corner ? (left ? m : W - m - tw) : (W - tw) / 2, by3 = top ? m : H - m - bh3;
			x.fillStyle = th.box || 'rgba(0,0,0,0)'; rr(x, bx3, by3, tw, bh3, 10 * s); if (th.box) x.fill();
			var yy = by3 + pad;
			if (logo) { x.drawImage(logo, bx3 + tw - pad - lw4, yy, lw4, lh4); yy += lh4 + pad * 0.5; }
			body.forEach(function (b, i) {
				if (i) { x.strokeStyle = th.line; x.lineWidth = Math.max(1, s); x.beginPath(); x.moveTo(bx3 + pad, yy - fs * 0.2); x.lineTo(bx3 + tw - pad, yy - fs * 0.2); x.stroke(); }
				x.font = '700 ' + fs + 'px ' + FONT; x.fillStyle = th.sub; txt(x, b.l, bx3 + pad, yy + fs, th);
				x.font = '500 ' + fs + 'px ' + FONT; x.fillStyle = th.fg; b.v.forEach(function (l, j) { txt(x, l, bx3 + 2 * pad + labW, yy + fs + j * rh, th); });
				yy += b.v.length * rh + fs * 0.35;
			});
			x.restore(); return;
		}
		/* classic + card: map square beside a text box */
		var card = tpl === 'card', tf = Math.round((card ? 24 : 30) * s), rf = Math.round((card ? 18 : 21) * s);
		var totalW = card ? Math.min(W - 2 * m, (corner ? 620 : 760) * s) : W - 2 * m, gap = Math.round(10 * s);
		var mapSide = map ? Math.round((card ? 150 : 190) * s) : 0;
		if (map && mapSide > totalW * 0.32) mapSide = Math.round(totalW * 0.32);
		var textW = totalW - (map ? mapSide + gap : 0) - 2 * pad, lgH = logo ? Math.round(48 * s) : 0, lgW = logo ? logo.width / logo.height * lgH : 0;
		x.font = '700 ' + tf + 'px ' + FONT;
		var tl = R.title ? G.wrap(title, textW - (logo ? lgW + pad : 0), function (t) { return x.measureText(t).width; }, 2) : [];
		x.font = '500 ' + rf + 'px ' + FONT;
		var rl = []; rows.forEach(function (r) { G.wrap(lineText(r), textW, function (t) { return x.measureText(t).width; }, r.k === 'address' ? 3 : 2).forEach(function (l) { rl.push(l); }); });
		var textH = pad + tl.length * tf * 1.22 + (tl.length ? tf * 0.25 : 0) + rl.length * rf * 1.38 + pad * 0.6;
		if (!tl.length && logo) textH += lgH;
		var boxH = Math.max(textH, mapSide);
		if (map && mapSide < boxH && boxH < 260 * s) mapSide = Math.min(Math.round(boxH), Math.round(totalW * 0.32));
		var X0 = card && corner ? (left ? m : W - m - totalW) : card ? (W - totalW) / 2 : m, Y0 = top ? m : H - m - boxH;
		var tx0 = X0 + (map ? mapSide + gap : 0);
		if (map) {
			var my = top ? Y0 : Y0 + boxH - mapSide;
			x.save(); rr(x, X0, my, mapSide, mapSide, 10 * s); x.clip(); x.drawImage(map, X0, my, mapSide, mapSide); x.restore();
			x.lineWidth = Math.max(2, 3 * s); x.strokeStyle = 'rgba(255,255,255,.9)'; rr(x, X0, my, mapSide, mapSide, 10 * s); x.stroke();
		}
		var bw4 = totalW - (map ? mapSide + gap : 0);
		if (th.box) { x.fillStyle = th.box; rr(x, tx0, Y0, bw4, boxH, 12 * s); x.fill(); }
		var y = Y0 + pad + (boxH - textH) / 2;
		if (logo) x.drawImage(logo, tx0 + bw4 - pad - lgW, Y0 + pad * 0.7, lgW, lgH);
		if (!tl.length && logo) y += lgH;
		x.fillStyle = th.fg; x.font = '700 ' + tf + 'px ' + FONT;
		tl.forEach(function (l) { y += tf; txt(x, l, tx0 + pad, y, th); y += tf * 0.22; });
		if (tl.length) y += tf * 0.25;
		x.font = '500 ' + rf + 'px ' + FONT; x.fillStyle = th.sub;
		rl.forEach(function (l) { y += rf; txt(x, l, tx0 + pad, y, th); y += rf * 0.38; });
		x.restore();
	}

	/* ================= preview ================= */
	var sampleImg = null;
	function sample() {
		if (sampleImg) return sampleImg;
		var c = canvas(1600, 1200), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 760);
		g.addColorStop(0, '#5b8fd1'); g.addColorStop(1, '#cfe3f5'); x.fillStyle = g; x.fillRect(0, 0, 1600, 760);
		x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(1260, 210, 70, 0, 7); x.fill();
		x.fillStyle = '#6b8f71'; x.beginPath(); x.moveTo(0, 720); x.quadraticCurveTo(300, 520, 640, 690); x.quadraticCurveTo(980, 560, 1600, 700); x.lineTo(1600, 1200); x.lineTo(0, 1200); x.fill();
		x.fillStyle = '#4d7253'; x.beginPath(); x.moveTo(0, 820); x.quadraticCurveTo(500, 720, 1000, 800); x.quadraticCurveTo(1300, 850, 1600, 790); x.lineTo(1600, 1200); x.lineTo(0, 1200); x.fill();
		x.fillStyle = '#7d7f86'; x.beginPath(); x.moveTo(700, 820); x.lineTo(900, 820); x.lineTo(1400, 1200); x.lineTo(250, 1200); x.fill();
		x.strokeStyle = '#f5f5f5'; x.lineWidth = 10; x.setLineDash([60, 50]); x.beginPath(); x.moveTo(800, 830); x.lineTo(820, 1200); x.stroke(); x.setLineDash([]);
		x.fillStyle = '#b45309'; x.fillRect(1080, 600, 230, 170); x.fillStyle = '#7c2d12'; x.beginPath(); x.moveTo(1060, 610); x.lineTo(1195, 500); x.lineTo(1330, 610); x.fill(); x.fillStyle = '#fde68a'; x.fillRect(1120, 650, 50, 50); x.fillRect(1220, 650, 50, 50);
		return (sampleImg = c);
	}
	var SAMPLE = { lat: 49.282729, lon: -123.120737, alt: 72, acc: 4, heading: 312, place: { title: 'Vancouver, British Columbia, Canada', line: '453 West 12th Avenue, Mount Pleasant, Vancouver, British Columbia, V5Y 1V4, Canada', cc: 'CA' } };
	function dataNow(when) {
		var c = cur() || SAMPLE;
		return { lat: c.lat, lon: c.lon, alt: c.alt, acc: c.acc, heading: c.heading, speed: c.speed, date: when || new Date(), place: c.place || (cur() ? null : SAMPLE.place), project: S.project, note: S.note, extra: S.extra };
	}
	function assetsNow() { return { map: ML.img, logo: logoImg }; }
	function drawPreview() {
		var cv = $('gc-prev'), src = batch.length && batch[0].bmp ? batch[0].bmp : sample();
		var k = Math.min(1, 1400 / Math.max(src.width, src.height)), W = Math.round(src.width * k), H = Math.round(src.height * k);
		if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
		var x = cv.getContext('2d'); x.drawImage(src, 0, 0, W, H);
		var d = batch.length && batch[0].bmp ? batchData(batch[0]) : dataNow();
		drawStamp(x, W, H, d, { map: batch.length && batch[0].map ? batch[0].map : ML.img, logo: logoImg });
		$('gc-prevnote').textContent = batch.length && batch[0].bmp ? 'Your first photo: ' + batch[0].file.name : cur() ? 'Sample photo with your location' : 'Sample photo and sample location';
	}
	var rdT = 0;
	function redrawAll() { if (rdT) return; rdT = requestAnimationFrame ? requestAnimationFrame(function () { rdT = 0; drawPreview(); if (cam) drawLive(); }) : setTimeout(function () { rdT = 0; drawPreview(); }, 30); refreshMap(); }
	setInterval(function () { if (!document.hidden) drawPreview(); }, 1000);

	/* ================= settings UI ================= */
	function fill(sel, list, val) { var e = $(sel); e.innerHTML = ''; list.forEach(function (p) { var o = document.createElement('option'); o.value = p[0]; o.textContent = p[1]; e.appendChild(o); }); e.value = val; }
	fill('gc-fmt', Object.keys(G.FORMATS).map(function (k) { return [k, G.FORMATS[k] + ' (' + G.fmtCoords(49.282729, -123.120737, k, 4).both.slice(0, 26) + ')']; }), S.fmt);
	fill('gc-datef', Object.keys(G.DATEF).map(function (k) { return [k, G.DATEF[k]]; }), S.datef);
	(function () {
		var dz = ''; try { dz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
		var zs = []; try { zs = Intl.supportedValuesOf('timeZone'); } catch (e) { zs = ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Vancouver', 'Europe/London', 'Europe/Paris', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney']; }
		fill('gc-tz', [['', 'This device (' + (dz || 'local') + ')']].concat(zs.map(function (z) { return [z, z.replace(/_/g, ' ')]; })), S.tz);
		if (window.MESSelect) try { window.MESSelect.enhance($('gc-tz'), { placeholder: 'Search time zones', noun: 'time zones' }); } catch (e) {}
	})();
	var tplBox = $('gc-tpls'), tplCv = {};
	Object.keys(G.TEMPLATES).forEach(function (k) {
		var b = document.createElement('button'); b.type = 'button'; b.className = 'gc-tpl'; b.dataset.t = k; b.setAttribute('role', 'radio');
		var c = canvas(240, 180); c.className = 'gc-tplc'; tplCv[k] = c; b.appendChild(c);
		var n = document.createElement('b'); n.textContent = G.TEMPLATES[k].name; b.appendChild(n);
		var dsc = document.createElement('span'); dsc.textContent = G.TEMPLATES[k].desc; b.appendChild(dsc);
		b.addEventListener('click', function () { S.tpl = k; if (!G.TEMPLATES[k].map && (S.pos === 'b' || S.pos === 't') && (k === 'card' || k === 'survey')) {} save(); syncUI(); redrawAll(); });
		tplBox.appendChild(b);
	});
	function drawTplThumbs() {
		var keep = S.tpl, keepSize = S.size;
		Object.keys(tplCv).forEach(function (k) {
			var c = tplCv[k], x = c.getContext('2d'); x.drawImage(sample(), 0, 0, 240, 180); S.tpl = k; S.size = 100;
			drawStamp(x, 240, 180, dataNow(), assetsNow());
		});
		S.tpl = keep; S.size = keepSize;
	}
	var fieldBox = $('gc-fields');
	G.FIELDS.forEach(function (f) {
		var l = document.createElement('label'); l.className = 'gc-ck'; var i = document.createElement('input'); i.type = 'checkbox'; i.dataset.f = f[0];
		i.addEventListener('change', function () { S.show[f[0]] = this.checked; save(); redrawAll(); if (f[0] === 'heading' && this.checked && !compassOn && 'DeviceOrientationEvent' in window && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) compassStart(); });
		l.appendChild(i); l.appendChild(document.createTextNode(' ' + f[1])); fieldBox.appendChild(l);
	});
	var BIND = { 'gc-pos': 'pos', 'gc-theme': 'theme', 'gc-bg': 'bg', 'gc-fg': 'fg', 'gc-size': 'size', 'gc-op': 'op', 'gc-fmt': 'fmt', 'gc-dec': 'dec', 'gc-datef': 'datef', 'gc-h12': 'h12', 'gc-zone': 'zone', 'gc-tz': 'tz', 'gc-units': 'units', 'gc-split': 'split',
		'gc-project': 'project', 'gc-title': 'title', 'gc-note': 'note', 'gc-xlabel': 'xlabel', 'gc-extra': 'extra', 'gc-logopos': 'logopos', 'gc-mapstyle': 'mapstyle', 'gc-zoom': 'zoom', 'gc-q': 'q', 'gc-max': 'max' };
	var NUM = { size: 1, op: 1, dec: 1, h12: 1, split: 1, zoom: 1, q: 1, max: 1 };
	Object.keys(BIND).forEach(function (id) {
		var e = $(id), k = BIND[id];
		e.addEventListener(e.tagName === 'SELECT' ? 'change' : 'input', function () { S[k] = NUM[k] ? +e.value : e.value; save(); syncUI(true); paintLoc(); redrawAll(); thumbsLater(); });
	});
	['gc-exif', 'gc-orig', 'gc-autodl', 'gc-autosave'].forEach(function (id) { $(id).addEventListener('change', function () { S[id.slice(3)] = this.checked; save(); }); });
	var thT = 0; function thumbsLater() { clearTimeout(thT); thT = setTimeout(drawTplThumbs, 250); }
	function syncUI(soft) {
		Object.keys(BIND).forEach(function (id) { var e = $(id); if (!soft || document.activeElement !== e) e.value = S[BIND[id]]; });
		$('gc-sizev').textContent = S.size + '%'; $('gc-opv').textContent = S.op + '%'; $('gc-zoomv').textContent = S.zoom;
		Array.prototype.forEach.call(document.querySelectorAll('.gc-cust'), function (e) { e.hidden = S.theme !== 'custom'; });
		Array.prototype.forEach.call(fieldBox.querySelectorAll('input'), function (i) { i.checked = S.show[i.dataset.f] !== false; });
		Array.prototype.forEach.call(tplBox.children, function (b) { var on = b.dataset.t === S.tpl; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
		['exif', 'orig', 'autodl', 'autosave'].forEach(function (k) { $('gc-' + k).checked = !!S[k]; });
		$('gc-autosaverow').hidden = !window.MESAppSavePhoto;
	}
	$('gc-reset').addEventListener('click', function () {
		['tpl', 'pos', 'theme', 'bg', 'fg', 'size', 'op', 'fmt', 'dec', 'datef', 'h12', 'zone', 'split', 'mapstyle', 'zoom'].forEach(function (k) { S[k] = DEF[k]; });
		S.show = Object.assign({}, DEF.show); save(); syncUI(); redrawAll(); thumbsLater(); toast('Back to the default style');
	});

	/* ================= gallery (IndexedDB) ================= */
	var DBN = 'mes-gps-camera', dbp = null;
	function db() {
		if (dbp) return dbp;
		dbp = new Promise(function (ok, no) { var r = indexedDB.open(DBN, 1); r.onupgradeneeded = function () { var d = r.result; d.createObjectStore('meta', { keyPath: 'id' }); d.createObjectStore('blob'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
		return dbp;
	}
	function tx(stores, mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction(stores, mode), out = fn(t); t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error || new Error('aborted')); }; }); }); }
	var items = [], sel = {};
	function loadGallery() {
		return tx(['meta'], 'readonly', function (t) { return t.objectStore('meta').getAll(); }).then(function (a) { items = (a || []).sort(function (p, q) { return q.t - p.t; }); paintGallery(); }).catch(function () { paintGallery(); });
	}
	function addPhoto(rec, blob, orig) {
		items.unshift(rec); paintGallery();
		return tx(['meta', 'blob'], 'readwrite', function (t) { t.objectStore('meta').put(rec); t.objectStore('blob').put({ img: blob, orig: orig || null }, rec.id); })
			.catch(function (e) { toast('Could not keep the photo in this browser: ' + (e && e.message || e) + '. Download it now.', 6000); });
	}
	function getBlob(id) { return tx(['blob'], 'readonly', function (t) { return t.objectStore('blob').get(id); }); }
	function delPhotos(ids) { items = items.filter(function (r) { return ids.indexOf(r.id) < 0; }); ids.forEach(function (i) { delete sel[i]; }); paintGallery(); return tx(['meta', 'blob'], 'readwrite', function (t) { ids.forEach(function (i) { t.objectStore('meta').delete(i); t.objectStore('blob').delete(i); }); }); }
	function shown() {
		var q = $('gc-gsearch').value.trim().toLowerCase(), p = $('gc-gproj').value;
		return items.filter(function (r) { return (!p || r.project === p) && (!q || [r.name, r.address, r.title, r.project, r.note].join(' ').toLowerCase().indexOf(q) >= 0); });
	}
	function paintGallery() {
		var g = $('gc-ggrid'), list = shown(); g.innerHTML = '';
		var projs = {}; items.forEach(function (r) { if (r.project) projs[r.project] = 1; });
		var ps = $('gc-gproj'), pv = ps.value; ps.innerHTML = '<option value="">All projects</option>' + Object.keys(projs).sort().map(function (p) { return '<option>' + esc(p) + '</option>'; }).join(''); ps.value = pv; ps.hidden = !Object.keys(projs).length;
		list.forEach(function (r) {
			var d = document.createElement('div'); d.className = 'gc-gi' + (sel[r.id] ? ' sel' : '');
			d.innerHTML = '<button type="button" class="gc-gimg" aria-label="Open"><img alt="" src="' + r.thumb + '"></button><label class="gc-gck"><input type="checkbox"' + (sel[r.id] ? ' checked' : '') + ' aria-label="Select"></label>' +
				'<div class="gc-gcap"><b>' + esc(r.title || (r.lat != null ? G.fix(r.lat, 4) + ', ' + G.fix(r.lon, 4) : 'No location')) + '</b><span>' + esc(new Date(r.t).toLocaleString()) + (r.project ? ' · ' + esc(r.project) : '') + '</span></div>';
			d.querySelector('.gc-gimg').addEventListener('click', function () { openView(r.id); });
			d.querySelector('input').addEventListener('change', function () { if (this.checked) sel[r.id] = 1; else delete sel[r.id]; d.classList.toggle('sel', this.checked); paintSel(); });
			g.appendChild(d);
		});
		$('gc-gcount').textContent = items.length ? '(' + items.length + ')' : '';
		$('gc-gempty').hidden = !!items.length; $('gc-gbar').hidden = !items.length; $('gc-gsearch').parentNode.hidden = !items.length;
		var t = $('gc-camthumb'); t.style.backgroundImage = items[0] ? 'url(' + items[0].thumb + ')' : '';
		paintSel();
	}
	function picked() { var ids = Object.keys(sel); var l = shown(); return ids.length ? l.filter(function (r) { return sel[r.id]; }) : l; }
	function paintSel() { var n = Object.keys(sel).length; $('gc-gsel').textContent = n ? n + ' selected' : 'Nothing selected: buttons use every photo shown'; $('gc-gall').textContent = n ? 'Select none' : 'Select all'; $('gc-gshare').hidden = !(navigator.canShare && window.File); }
	$('gc-gsearch').addEventListener('input', paintGallery); $('gc-gproj').addEventListener('change', paintGallery);
	$('gc-gall').addEventListener('click', function () { if (Object.keys(sel).length) sel = {}; else shown().forEach(function (r) { sel[r.id] = 1; }); paintGallery(); });
	$('gc-gdel').addEventListener('click', function () { var l = picked(); if (!l.length) return; if (!confirm('Delete ' + l.length + ' photo' + (l.length > 1 ? 's' : '') + ' from this browser? This cannot be undone.')) return; delPhotos(l.map(function (r) { return r.id; })); });
	function saveFile(blob, name) {
		if (window.MESAppSave) return window.MESAppSave(blob, name);
		var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
	}
	function textFile(s, name, type) { saveFile(new Blob([s], { type: type }), name); }
	function points(l) { return l.map(function (r) { return { name: r.name, lat: r.lat, lon: r.lon, alt: r.alt, acc: r.acc, heading: r.heading, t: r.t, address: r.address, project: r.project, note: r.note }; }); }
	function stem() { return 'gps-photos-' + new Date().toISOString().slice(0, 10); }
	$('gc-gcsv').addEventListener('click', function () { textFile(G.toCSV(points(picked())), stem() + '.csv', 'text/csv'); });
	$('gc-ggpx').addEventListener('click', function () { textFile(G.toGPX(points(picked())), stem() + '.gpx', 'application/gpx+xml'); });
	$('gc-gkml').addEventListener('click', function () { textFile(G.toKML(points(picked())), stem() + '.kml', 'application/vnd.google-earth.kml+xml'); });
	$('gc-gzip').addEventListener('click', function () {
		var l = picked(); if (!l.length) return;
		if (window.MESAppSaveAll && APP) { Promise.all(l.map(function (r) { return getBlob(r.id).then(function (b) { return { blob: b.img, name: r.name }; }); })).then(window.MESAppSaveAll); return; }
		toast('Making the ZIP…');
		var used = {};
		Promise.all(l.map(function (r) { return getBlob(r.id).then(function (b) { return b.img.arrayBuffer().then(function (ab) { return { name: window.MESImg.uniqueName(r.name, used), data: new Uint8Array(ab) }; }); }); }))
			.then(function (files) { files.push({ name: 'points.csv', data: new TextEncoder().encode(G.toCSV(points(l))) }); saveFile(new Blob([window.MESImg.zipStore(files)], { type: 'application/zip' }), stem() + '.zip'); })
			.catch(function (e) { toast('Could not make the ZIP: ' + (e.message || e)); });
	});
	$('gc-gshare').addEventListener('click', function () {
		var l = picked().slice(0, 20);
		Promise.all(l.map(function (r) { return getBlob(r.id).then(function (b) { return new File([b.img], r.name, { type: 'image/jpeg' }); }); })).then(function (files) {
			if (!navigator.canShare({ files: files })) throw new Error('This browser cannot share photos');
			return navigator.share({ files: files, title: 'GPS photos' });
		}).catch(function (e) { if (e && e.name !== 'AbortError') toast(e.message || String(e)); });
	});
	/* viewer */
	var vIdx = -1, vUrl = null;
	function openView(id) { var l = shown(); vIdx = l.findIndex(function (r) { return r.id === id; }); if (vIdx < 0) return; $('gc-view').hidden = false; document.body.classList.add('gc-viewon'); showView(); }
	function showView() {
		var l = shown(), r = l[vIdx]; if (!r) { closeView(); return; }
		$('gc-vname').textContent = r.name; $('gc-vprev').disabled = vIdx <= 0; $('gc-vnext').disabled = vIdx >= l.length - 1;
		var info = [];
		if (r.title) info.push('<b>' + esc(r.title) + '</b>'); if (r.address && r.address !== r.title) info.push(esc(r.address));
		if (r.lat != null) info.push(esc(G.fmtCoords(r.lat, r.lon, 'dd', 6).both) + ' · ' + esc(G.fmtCoords(r.lat, r.lon, 'dms').both));
		var m = []; if (r.alt != null) m.push('Altitude ' + G.fmtAlt(r.alt, S.units)); if (r.acc != null) m.push('Accuracy ' + G.fmtAcc(r.acc, S.units)); if (r.heading != null) m.push('Facing ' + Math.round(r.heading) + '° ' + G.cardinal(r.heading));
		if (m.length) info.push(esc(m.join(' · '))); info.push(esc(new Date(r.t).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium' })));
		if (r.project) info.push('Project: ' + esc(r.project)); if (r.note) info.push('Note: ' + esc(r.note));
		info.push(r.w + ' × ' + r.h + ' px' + (r.exif ? ' · location saved in the file' : ''));
		$('gc-vinfo').innerHTML = info.join('<br>');
		getBlob(r.id).then(function (b) { if (vUrl) URL.revokeObjectURL(vUrl); vUrl = URL.createObjectURL(b.img); $('gc-vimg').src = vUrl; $('gc-vorig').hidden = !b.orig; $('gc-vrestamp').hidden = !b.orig; });
		$('gc-vshare').hidden = !(navigator.canShare && window.File);
	}
	function closeView() { $('gc-view').hidden = true; document.body.classList.remove('gc-viewon'); if (vUrl) { URL.revokeObjectURL(vUrl); vUrl = null; } }
	function vrec() { return shown()[vIdx]; }
	$('gc-vx').addEventListener('click', closeView);
	$('gc-vprev').addEventListener('click', function () { if (vIdx > 0) { vIdx--; showView(); } });
	$('gc-vnext').addEventListener('click', function () { if (vIdx < shown().length - 1) { vIdx++; showView(); } });
	$('gc-vdl').addEventListener('click', function () { var r = vrec(); getBlob(r.id).then(function (b) { saveFile(b.img, r.name); }); });
	$('gc-vorig').addEventListener('click', function () { var r = vrec(); getBlob(r.id).then(function (b) { if (b.orig) saveFile(b.orig, r.name.replace(/\.jpg$/, '_original.jpg')); }); });
	$('gc-vshare').addEventListener('click', function () { var r = vrec(); getBlob(r.id).then(function (b) { var f = new File([b.img], r.name, { type: 'image/jpeg' }); return navigator.share({ files: [f], title: r.title || r.name }); }).catch(function (e) { if (e && e.name !== 'AbortError') toast(e.message || String(e)); }); });
	$('gc-vmap').addEventListener('click', function () { var r = vrec(); if (r.lat == null) { toast('This photo has no location'); return; } window.open('https://www.openstreetmap.org/?mlat=' + r.lat.toFixed(6) + '&mlon=' + r.lon.toFixed(6) + '#map=17/' + r.lat.toFixed(6) + '/' + r.lon.toFixed(6), '_blank', 'noopener'); });
	$('gc-vedit').addEventListener('click', function () { var r = vrec(); getBlob(r.id).then(function (b) { if (window.MESImg && window.MESImg.handoffSend) window.MESImg.handoffSend('/photo', [new File([b.img], r.name, { type: 'image/jpeg' })]); }); });
	$('gc-vdel').addEventListener('click', function () { var r = vrec(); if (!confirm('Delete this photo from this browser?')) return; delPhotos([r.id]).then(function () { if (!shown().length) closeView(); else { vIdx = Math.min(vIdx, shown().length - 1); showView(); } }); });
	$('gc-vrestamp').addEventListener('click', function () {
		var r = vrec(); getBlob(r.id).then(function (b) {
			if (!b.orig) return; return decode(b.orig).then(function (bmp) {
				var d = { lat: r.lat, lon: r.lon, alt: r.alt, acc: r.acc, heading: r.heading, date: new Date(r.t), place: r.title ? { title: r.title, line: r.address, cc: r.cc } : null, project: r.project, note: r.note, extra: r.extra };
				return (r.lat != null && S.show.map ? mapSnap(r.lat, r.lon, S.zoom, S.mapstyle).catch(function () { return null; }) : Promise.resolve(null)).then(function (map) { return finish(bmp, d, map, b.orig, true); });
			});
		}).then(function () { toast('Stamped again: it is the first photo now'); closeView(); }).catch(function (e) { toast(e.message || String(e)); });
	});
	document.addEventListener('keydown', function (e) {
		if (!$('gc-view').hidden) { if (e.key === 'Escape') closeView(); else if (e.key === 'ArrowLeft') $('gc-vprev').click(); else if (e.key === 'ArrowRight') $('gc-vnext').click(); return; }
		if (cam) {
			if (e.key === 'Escape' && !document.fullscreenElement) closeCamera();
			else if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'INPUT') { e.preventDefault(); shoot(); }
		}
	});

	/* ================= making a stamped photo ================= */
	function decode(blob) {
		if (window.createImageBitmap) return createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(blob); }).catch(function () { return img(blob); });
		return img(blob);
	}
	function img(blob) { return new Promise(function (ok, no) { var u = URL.createObjectURL(blob), i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(new Error('This picture could not be read (HEIC photos open only in Safari).')); }; i.src = u; }); }
	function toJpeg(c, q) { return new Promise(function (ok, no) { c.toBlob(function (b) { b ? ok(b) : no(new Error('Could not make the JPEG')); }, 'image/jpeg', q); }); }
	function withExif(blob, d, W, H) {
		if (!S.exif) return Promise.resolve(blob);
		return blob.arrayBuffer().then(function (ab) {
			var desc = [d.place && (d.place.line || d.place.title), d.note].filter(Boolean).join(' | ');
			var u8 = G.jpegWithExif(new Uint8Array(ab), { lat: d.lat, lon: d.lon, alt: d.alt, acc: d.acc, heading: d.heading, headingRef: 'M', speed: d.speed, date: d.date, tz: S.tz || undefined, desc: desc, comment: [d.project, d.note, d.extra].filter(Boolean).join(' | '), w: W, h: H });
			return new Blob([u8], { type: 'image/jpeg' });
		}).catch(function () { return blob; });
	}
	/* bmp = picture to stamp ; d = data ; map = canvas or null ; origBlob = keep as the unstamped copy (or null) */
	function finish(bmp, d, map, origBlob, quiet) {
		var w = bmp.width, h = bmp.height, k = S.max ? Math.min(1, S.max / Math.max(w, h)) : 1, W = Math.round(w * k), H = Math.round(h * k);
		var c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, W, H);
		var keepOrig = (S.orig || origBlob) ? (origBlob ? Promise.resolve(origBlob) : toJpeg(c, S.q).then(function (b) { return withExif(b, d, W, H); })) : Promise.resolve(null);
		return keepOrig.then(function (orig) {
			drawStamp(x, W, H, d, { map: map, logo: logoImg });
			return toJpeg(c, S.q).then(function (b) { return withExif(b, d, W, H); }).then(function (blob) {
				var t = c.width > c.height ? canvas(320, 320 * H / W) : canvas(320 * W / H, 320); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
				var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), n = items.filter(function (r) { return Math.abs(r.t - d.date) < 1000; }).length;
				var rec = { id: id, t: d.date.getTime(), name: G.fileName({ project: d.project }, d.date, n, S.tz || undefined), w: W, h: H, thumb: t.toDataURL('image/jpeg', 0.72), lat: d.lat, lon: d.lon, alt: d.alt, acc: d.acc, heading: d.heading,
					title: d.place ? d.place.title : '', address: d.place ? d.place.line : '', cc: d.place ? d.place.cc : '', project: d.project || '', note: d.note || '', extra: d.extra || '', exif: !!S.exif && d.lat != null };
				return addPhoto(rec, blob, (S.orig || origBlob) ? orig : null).then(function () {
					if (!quiet) {
						if (S.autodl && !APP) saveFile(blob, rec.name);
						if (APP && S.autosave && window.MESAppSavePhoto) window.MESAppSavePhoto(blob, rec.name);
					}
					return { rec: rec, blob: blob };
				});
			});
		});
	}

	/* ================= camera ================= */
	var cam = null;
	function camOK() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext !== false; }
	function openCamera() {
		startGPS(true);
		if (!camOK()) { $('gc-snap').click(); return; }
		$('gc-cam').hidden = false; document.body.classList.add('gc-camon');
		cam = { devs: [], facing: S.facing || 'environment', shots: 0 };
		try { history.pushState({ gcCam: 1 }, ''); } catch (e) {}
		$('gc-gridbtn').classList.toggle('on', !!S.grid); paintTimer(); startStream(); refreshMap();
	}
	function startStream() {
		if (!cam) return; stopStream();
		var v = { width: { ideal: 4096 }, height: { ideal: 3072 } };
		if (cam.deviceId) v.deviceId = { exact: cam.deviceId }; else v.facingMode = { ideal: cam.facing };
		navigator.mediaDevices.getUserMedia({ video: v, audio: false }).then(function (s) {
			if (!cam) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
			cam.stream = s; var vid = $('gc-video'); vid.srcObject = s; vid.play().catch(function () {});
			var tr = s.getVideoTracks()[0], caps = tr && tr.getCapabilities ? tr.getCapabilities() : {}; cam.track = tr;
			$('gc-torch').hidden = !caps.torch;
			if (caps.zoom && caps.zoom.max > caps.zoom.min) { var z = $('gc-camzoom'); z.min = caps.zoom.min; z.max = Math.min(caps.zoom.max, 10); z.step = caps.zoom.step || 0.1; z.value = (tr.getSettings().zoom || caps.zoom.min); $('gc-zoomwrap').hidden = false; $('gc-camzoomv').textContent = (+z.value).toFixed(1) + '×'; } else $('gc-zoomwrap').hidden = true;
			if (window.ImageCapture) try { cam.ic = new ImageCapture(tr); } catch (e) { cam.ic = null; }
			navigator.mediaDevices.enumerateDevices().then(function (ds) { cam.devs = ds.filter(function (d) { return d.kind === 'videoinput'; }); $('gc-flip').hidden = cam.devs.length < 2; }).catch(function () {});
			vid.onloadedmetadata = function () { drawLive(); };
			liveLoop();
		}).catch(function (e) {
			closeCamera(true);
			toast(/NotAllowed|Permission/i.test(e && e.name) ? (APP ? 'Allow the camera for MES GPS Camera in your phone\'s Settings.' : 'The camera was not allowed. Allow it in the site settings, or stamp photos you already have.') : 'No camera could be started (' + (e && e.name || e) + ').', 6000);
			if (!APP) $('gc-snap').click();
		});
	}
	function stopStream() { if (cam && cam.stream) { cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null; } if (cam) clearTimeout(cam.loopT); }
	function closeCamera(noBack) {
		if (!cam) return; stopStream(); clearInterval(cam.cdT); cam = null; $('gc-cam').hidden = true; document.body.classList.remove('gc-camon'); $('gc-countd').hidden = true;
		if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
		if (!noBack && history.state && history.state.gcCam) history.back();
	}
	window.addEventListener('popstate', function () { if (cam) closeCamera(true); else if (!$('gc-view').hidden) closeView(); });
	function vRect() { var v = $('gc-video'), bw = v.clientWidth, bh = v.clientHeight, vw = v.videoWidth || 4, vh = v.videoHeight || 3, k = Math.min(bw / vw, bh / vh); return { x: (bw - vw * k) / 2, y: (bh - vh * k) / 2, w: vw * k, h: vh * k }; }
	function drawLive() {
		if (!cam) return;
		var lv = $('gc-live'), R = vRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
		lv.style.left = R.x + 'px'; lv.style.top = R.y + 'px'; lv.style.width = R.w + 'px'; lv.style.height = R.h + 'px';
		var W = Math.round(R.w * dpr), H = Math.round(R.h * dpr); if (lv.width !== W || lv.height !== H) { lv.width = W; lv.height = H; }
		var x = lv.getContext('2d'); x.clearRect(0, 0, W, H); if (W > 2) drawStamp(x, W, H, dataNow(), assetsNow());
		var gc = $('gc-gridc'); gc.style.left = lv.style.left; gc.style.top = lv.style.top; gc.style.width = lv.style.width; gc.style.height = lv.style.height; gc.hidden = !S.grid;
		if (S.grid) { if (gc.width !== W || gc.height !== H) { gc.width = W; gc.height = H; } var g = gc.getContext('2d'); g.clearRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = Math.max(1, dpr); g.beginPath(); [1, 2].forEach(function (i) { g.moveTo(W * i / 3, 0); g.lineTo(W * i / 3, H); g.moveTo(0, H * i / 3); g.lineTo(W, H * i / 3); }); g.stroke(); }
	}
	function liveLoop() { if (!cam) return; drawLive(); cam.loopT = setTimeout(liveLoop, 500); }
	window.addEventListener('resize', function () { if (cam) drawLive(); });
	function grabFrame() { var v = $('gc-video'), c = canvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); return Promise.resolve(c); }
	function capture() {
		var v = $('gc-video'), vw = v.videoWidth, vh = v.videoHeight;
		if (cam.ic && cam.ic.takePhoto && !/iPhone|iPad|Mac/.test(navigator.userAgent)) {
			return Promise.race([cam.ic.takePhoto().then(decode), new Promise(function (ok, no) { setTimeout(function () { no(new Error('slow')); }, 3500); })]).then(function (b) {
				if ((b.width > b.height) !== (vw > vh) || Math.abs(b.width / b.height - vw / vh) > 0.08) return grabFrame();   // turned or cropped differently: use what was on screen
				return b;
			}).catch(grabFrame);
		}
		return grabFrame();
	}
	/* the stream often starts small (240 x 320) and grows: wait (up to 2 s) until the picture is the size the camera promised */
	function ready() {
		var t0 = Date.now();
		return new Promise(function (ok) {
			(function chk() {
				var v = $('gc-video'), st = cam && cam.track && cam.track.getSettings ? cam.track.getSettings() : {}, want = (st.width || 0) * (st.height || 0) * 0.85;
				if (!cam || Date.now() - t0 > 2000 || (v.videoWidth * v.videoHeight >= Math.max(want, 300000)) || (want && v.videoWidth * v.videoHeight >= want)) ok(); else setTimeout(chk, 120);
			})();
		});
	}
	function shoot() {
		if (!cam || cam.busy || !$('gc-video').videoWidth) return;
		if (S.timer && !cam.counting) { var n = S.timer, cd = $('gc-countd'); cam.counting = true; cd.hidden = false; cd.textContent = n; cam.cdT = setInterval(function () { n--; if (!cam) return; if (n <= 0) { clearInterval(cam.cdT); cd.hidden = true; cam.counting = false; cam.timerFire = true; shoot(); } else cd.textContent = n; }, 1000); return; }
		if (cam.counting) return;
		cam.busy = true; var f = $('gc-flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); if (navigator.vibrate) navigator.vibrate(25);
		var d = dataNow(new Date()), map = S.show.map && G.TEMPLATES[S.tpl].map ? ML.img : null;
		ready().then(capture).then(function (bmp) { return finish(bmp, d, map, null); }).then(function (r) {
			cam.shots++; $('gc-camthumb').style.backgroundImage = 'url(' + r.rec.thumb + ')';
			if (d.lat == null) toast('Saved without a location (no GPS yet)');
		}).catch(function (e) { toast(e.message || String(e)); }).then(function () { if (cam) cam.busy = false; });
	}
	$('gc-shoot').addEventListener('click', function () { shoot(); });
	$('gc-camx').addEventListener('click', function () { closeCamera(); });
	$('gc-camthumb').addEventListener('click', function () { closeCamera(); setTimeout(function () { if (items[0]) openView(items[0].id); else $('gc-gal').scrollIntoView({ behavior: 'smooth' }); }, 60); });
	$('gc-torch').addEventListener('click', function () { if (!cam || !cam.track) return; cam.torch = !cam.torch; cam.track.applyConstraints({ advanced: [{ torch: cam.torch }] }).catch(function () {}); this.classList.toggle('on', cam.torch); });
	$('gc-flip').addEventListener('click', function () {
		if (!cam || cam.devs.length < 2) return; var curId = cam.track && cam.track.getSettings ? cam.track.getSettings().deviceId : '', i = cam.devs.findIndex(function (d) { return d.deviceId === curId; });
		cam.deviceId = cam.devs[(i + 1) % cam.devs.length].deviceId; startStream();
	});
	$('gc-camzoom').addEventListener('input', function () { if (cam && cam.track) cam.track.applyConstraints({ advanced: [{ zoom: +this.value }] }).catch(function () {}); $('gc-camzoomv').textContent = (+this.value).toFixed(1) + '×'; });
	function paintTimer() { var b = $('gc-timer'); b.textContent = S.timer ? '⏱ ' + S.timer + 's' : '⏱'; b.classList.toggle('on', !!S.timer); }
	$('gc-timer').addEventListener('click', function () { S.timer = S.timer === 0 ? 3 : S.timer === 3 ? 10 : 0; save(); paintTimer(); toast(S.timer ? 'Self-timer: ' + S.timer + ' seconds' : 'Self-timer off', 1400); });
	$('gc-gridbtn').addEventListener('click', function () { S.grid = !S.grid; save(); this.classList.toggle('on', S.grid); drawLive(); });
	$('gc-tplbtn').addEventListener('click', function () { var ks = Object.keys(G.TEMPLATES), i = (ks.indexOf(S.tpl) + 1) % ks.length; S.tpl = ks[i]; save(); syncUI(); redrawAll(); toast('Stamp: ' + G.TEMPLATES[S.tpl].name, 1300); });
	$('gc-fsbtn').addEventListener('click', function () {
		var el = $('gc-cam');
		if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
		else if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(function () { toast('Full screen is not available here'); });
		else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
	});
	document.addEventListener('fullscreenchange', function () { $('gc-fsbtn').classList.toggle('on', !!document.fullscreenElement); setTimeout(drawLive, 200); });
	$('gc-camnotebtn').addEventListener('click', function () { var n = $('gc-camnote'); n.hidden = !n.hidden; if (!n.hidden) { $('gc-camnotei').value = S.note; $('gc-camnotei').focus(); } });
	function noteOk() { S.note = $('gc-camnotei').value.trim(); $('gc-note').value = S.note; save(); $('gc-camnote').hidden = true; drawLive(); drawPreview(); }
	$('gc-camnoteok').addEventListener('click', noteOk);
	$('gc-camnotei').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); noteOk(); } e.stopPropagation(); });
	$('gc-video').addEventListener('dblclick', function () { shoot(); });
	['gc-cambtn', 'gc-cambtn2'].forEach(function (id) { $(id).addEventListener('click', openCamera); });
	$('gc-snap').addEventListener('change', function () { var fs = Array.prototype.slice.call(this.files); this.value = ''; if (!fs.length) return; addBatch(fs, true); });

	/* ================= stamping photos I already have ================= */
	var batch = [];
	['gc-pickbtn', 'gc-pickbtn2'].forEach(function (id) { $(id).addEventListener('click', function () { $('gc-file').click(); }); });
	$('gc-file').addEventListener('change', function () { var fs = Array.prototype.slice.call(this.files); this.value = ''; addBatch(fs); });
	function exifOf(file) {
		return file.slice(0, 262144).arrayBuffer().then(function (ab) {
			var e = window.MESExif ? window.MESExif.parse(new Uint8Array(ab)) : null, out = { gps: e && e.gps, date: null };
			if (e) { var dr = e.rows.filter(function (r) { return r.name === 'Date taken'; })[0], or = e.rows.filter(function (r) { return r.name === 'Offset time (taken)'; })[0]; if (dr) out.date = G.parseExifDate(dr.value, or && or.value); }
			return out;
		}).catch(function () { return { gps: null, date: null }; });
	}
	function addBatch(files, fromCamera) {
		files = files.filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(f.name); });
		if (!files.length) { toast('Those are not photos'); return; }
		startGPS(true);
		files.forEach(function (f) {
			var it = { file: f, bmp: null, gps: null, date: null, place: null, map: null, state: 'reading' }; batch.push(it);
			exifOf(f).then(function (e) {
				it.gps = e.gps; it.date = e.date || (fromCamera ? new Date() : null);
				if (fromCamera && !it.gps && cur()) { var c = cur(); it.gps = { lat: c.lat, lon: c.lon, alt: c.alt }; it.place = c.place; }
				return decode(f).then(function (b) { var k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = canvas(b.width * k, b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); it.bmp = c; it.state = 'ok'; })
					.catch(function (err) { it.state = 'bad'; it.err = err.message; });
			}).then(function () { paintBatch(); drawPreview(); if (it.gps && !it.place) lookup(it.gps.lat, it.gps.lon).then(function (p) { it.place = p; paintBatch(); drawPreview(); }).catch(function () {}); if (it.gps && S.show.map && batch[0] === it) mapSnap(it.gps.lat, it.gps.lon, S.zoom, S.mapstyle).then(function (m) { it.map = m; drawPreview(); }).catch(function () {}); });
		});
		$('gc-batch').hidden = false; paintBatch();
		if (fromCamera) setTimeout(function () { if (batch.length === files.length) $('gc-bgo').click(); }, 1500);
		$('gc-batch').scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function batchData(it) {
		var g = it.gps, here = cur(), useHere = !g && $('gc-bfall').value === 'here' && here;
		var L = g || (useHere ? here : null), when = $('gc-bdate').value === 'now' ? new Date() : (it.date || new Date(it.file.lastModified || Date.now()));
		return { lat: L ? L.lat : null, lon: L ? L.lon : null, alt: L ? L.alt : null, acc: useHere ? here.acc : null, heading: useHere ? here.heading : null, date: when, place: g ? it.place : useHere ? here.place : null, project: S.project, note: S.note, extra: S.extra };
	}
	function paintBatch() {
		var b = $('gc-blist'); b.innerHTML = '';
		batch.forEach(function (it, i) {
			var d = document.createElement('div'); d.className = 'gc-bi';
			var th = document.createElement('div'); th.className = 'gc-bth'; if (it.bmp) { var c = canvas(96, 96 * it.bmp.height / it.bmp.width); c.getContext('2d').drawImage(it.bmp, 0, 0, c.width, c.height); th.appendChild(c); }
			d.appendChild(th);
			var t = document.createElement('div'); t.className = 'gc-bt';
			t.innerHTML = '<b>' + esc(it.file.name) + '</b><span>' + (it.state === 'bad' ? '⚠ ' + esc(it.err) : it.state === 'reading' ? 'Reading…' : (it.gps ? '📍 ' + esc(it.place ? it.place.title : G.fmtCoords(it.gps.lat, it.gps.lon, 'dd', 5).both) : '⚪ No location in the photo') + (it.date ? ' · ' + esc(it.date.toLocaleString()) : '')) + '</span>';
			d.appendChild(t);
			var x = document.createElement('button'); x.type = 'button'; x.className = 'gc-ib gc-bx'; x.textContent = '✕'; x.setAttribute('aria-label', 'Remove'); x.onclick = function () { batch.splice(i, 1); paintBatch(); drawPreview(); if (!batch.length) $('gc-batch').hidden = true; };
			d.appendChild(x); b.appendChild(d);
		});
		$('gc-bcount').textContent = batch.length ? '(' + batch.length + ')' : '';
	}
	['gc-bfall', 'gc-bdate'].forEach(function (id) { $(id).addEventListener('change', drawPreview); });
	$('gc-bclear').addEventListener('click', function () { batch = []; paintBatch(); $('gc-batch').hidden = true; drawPreview(); });
	function runBatch(zip) {
		var list = batch.filter(function (it) { return it.state === 'ok'; }); if (!list.length) { toast('No photos ready'); return; }
		var pg = $('gc-bprog'), bar = $('gc-bbar'), pt = $('gc-bprogt'), out = [], used = {}, i = 0;
		pg.hidden = false; $('gc-bgo').disabled = $('gc-bzip').disabled = true;
		function step() {
			if (i >= list.length) return Promise.resolve();
			var it = list[i]; bar.style.width = (i / list.length * 100) + '%'; pt.textContent = 'Photo ' + (i + 1) + ' of ' + list.length + '…';
			var d = batchData(it);
			var pPlace = d.lat != null && !d.place ? lookup(d.lat, d.lon).catch(function () { return null; }).then(function (p) { d.place = p; it.place = p; return new Promise(function (r) { setTimeout(r, 1100); }); }) : Promise.resolve();
			return pPlace.then(function () { return d.lat != null && S.show.map && G.TEMPLATES[S.tpl].map ? mapSnap(d.lat, d.lon, S.zoom, S.mapstyle).catch(function () { return null; }) : null; })
				.then(function (map) {
					return decode(it.file).then(function (bmp) {
						if (zip) {
							var w = bmp.width, h = bmp.height, k = S.max ? Math.min(1, S.max / Math.max(w, h)) : 1, c = canvas(w * k, h * k), x = c.getContext('2d'); x.drawImage(bmp, 0, 0, c.width, c.height);
							drawStamp(x, c.width, c.height, d, { map: map, logo: logoImg });
							return toJpeg(c, S.q).then(function (b) { return withExif(b, d, c.width, c.height); }).then(function (b) { return b.arrayBuffer(); }).then(function (ab) { out.push({ name: window.MESImg.uniqueName(it.file.name.replace(/\.[^.]+$/, '') + '_stamped.jpg', used), data: new Uint8Array(ab) }); });
						}
						return finish(bmp, d, map, it.file.type === 'image/jpeg' ? it.file : null, true);
					});
				}).then(function () { i++; return step(); });
		}
		step().then(function () {
			bar.style.width = '100%'; pt.textContent = 'Done: ' + list.length + ' photo' + (list.length > 1 ? 's' : '');
			if (zip) saveFile(new Blob([window.MESImg.zipStore(out)], { type: 'application/zip' }), 'stamped-photos.zip');
			else { toast('Added to My photos'); $('gc-gal').scrollIntoView({ behavior: 'smooth' }); }
		}).catch(function (e) { toast('Stopped: ' + (e.message || e), 6000); }).then(function () { $('gc-bgo').disabled = $('gc-bzip').disabled = false; setTimeout(function () { pg.hidden = true; }, 2500); });
	}
	$('gc-bgo').addEventListener('click', function () { runBatch(false); });
	$('gc-bzip').addEventListener('click', function () { runBatch(true); });
	/* drop / paste */
	root.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); root.classList.add('gc-dropon'); } });
	root.addEventListener('dragleave', function (e) { if (e.target === root) root.classList.remove('gc-dropon'); });
	root.addEventListener('drop', function (e) { root.classList.remove('gc-dropon'); var fs = e.dataTransfer && Array.prototype.slice.call(e.dataTransfer.files || []); if (fs && fs.length) { e.preventDefault(); addBatch(fs); } });
	document.addEventListener('paste', function (e) { if (/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) return; var fs = Array.prototype.slice.call((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); addBatch(fs); } });
	window.MESGeoCamAdd = function (files) { addBatch(files); };

	/* ================= start ================= */
	syncUI(); loadLogo(); loadGallery(); paintLoc(); drawPreview(); setTimeout(drawTplThumbs, 50);
	// a location that was allowed before starts by itself; otherwise wait for a click (no surprise prompt)
	if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(function (p) { if (p.state === 'granted') startGPS(true); }).catch(function () {});
	if (APP) startGPS(true);
	if (/[?&]camera=1/.test(location.search)) setTimeout(openCamera, 300);
	window.MESGeoCamDebug = { S: S, drawStamp: drawStamp, setLoc: function (lat, lon, acc) { loc = { lat: lat, lon: lon, alt: 70, acc: acc || 5, t: Date.now() }; setLocSt('GPS ✓', 'ok'); maybeGeocode(loc); paintLoc(); redrawAll(); }, items: function () { return items; }, open: openCamera, shoot: shoot, mapSnap: mapSnap, batch: function () { return batch; } };
})();
