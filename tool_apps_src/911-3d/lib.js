/* MES 9/11 3D: the model list and the small maths the viewer needs (no three.js here, node-testable: tool_apps_src/911-3d-tests.js).
   Every web model sits in ONE frame: metres, y up, ground = 0, origin = midway between the Twin Towers, north = -z (grid north of the
   models, not true north). The models were lined up by build_911_3d.py (matching building footprints) and scaled from the Twin Towers'
   63.4 m width, so heights are good to a few percent. */
(function (root) {
	'use strict';
	var M = {};
	M.MODELS = [
		{ id: 'full-before', side: 'before', name: 'Before: WTC complex (2018 print file)', short: 'WTC complex', file: 'beforeclip.stl', year: 2018, tris: 20342,
			desc: 'The World Trade Center complex and the blocks around it as they stood before September 11, 2001: both towers and the buildings around them.', pr: { '3mf': 214615, stl: 1017184 }, scale: 3856 },
		{ id: 'munson-before', side: 'before', name: 'Before: Munson 3D original (2016)', short: 'Munson 3D before', file: 'Before Monochromatic.STL', year: 2016, tris: 39478,
			desc: 'The first "before" print model (Munson 3D, 2016), a wider square of Lower Manhattan with its own base plate.', pr: { '3mf': 369653, stl: 1973984 }, scale: 3682 },
		{ id: 'lidar-zoom', side: 'after', name: 'After: LiDAR of Oct 1, 2001, close-up (2024)', short: 'LiDAR close-up', file: 'WTCZoom.stl', year: 2024, tris: 450000,
			desc: 'Ground Zero from the LiDAR flight of October 1, 2001 (laser heights of everything left standing and the rubble), made into a 3D model in 2024.', pr: { '3mf': 10687266 }, scale: 2890 },
		{ id: 'full-after', side: 'after', name: 'After: rubble model with base (2017)', short: 'Rubble model', file: 'AfterBase.stl', year: 2017, tris: 495674,
			desc: 'The "after" print model with its base plate (2017): the same area as the WTC complex model, with the debris field.', pr: { '3mf': 7363424 }, scale: 3856 },
		{ id: 'munson-after', side: 'after', name: 'After: Munson 3D original (2016)', short: 'Munson 3D after', file: 'After Monochromatic.STL', year: 2016, tris: 124383,
			desc: 'The first "after" print model (Munson 3D, 2016), the same square as the Munson "before" model.', pr: { '3mf': 1299622 }, scale: 3682 },
		{ id: 'lidar-full', side: 'after', name: 'After: LiDAR of Oct 1, 2001, wide (2024)', short: 'LiDAR wide', file: 'FullCoverage.stl', year: 2024, tris: 600000,
			desc: 'The whole LiDAR strip of October 1, 2001 over Lower Manhattan, made into a 3D model in 2024.', pr: { '3mf': 11736878 }, scale: 6677 }
	];
	M.byId = function (id) { for (var i = 0; i < M.MODELS.length; i++) if (M.MODELS[i].id === id) return M.MODELS[i]; return null; };
	M.ofSide = function (s) { return M.MODELS.filter(function (m) { return m.side === s; }); };
	M.DEF = { before: 'full-before', after: 'lidar-zoom' };
	// Twin Towers in the viewer frame (x east, z south): WTC 1 (north tower) and WTC 2 (south tower), roof heights.
	M.LABELS = [
		{ id: 'wtc1', name: 'WTC 1', full: 'WTC 1 (North Tower)', x: -33.6, z: -49.3, h: 417, side: 'l' },
		{ id: 'wtc2', name: 'WTC 2', full: 'WTC 2 (South Tower)', x: 33.6, z: 49.3, h: 415, side: 'r' }
	];
	M.FT = 3.28084;
	M.MODES = ['wipe', 'side', 'before', 'after', 'ghost'];
	M.fmtLen = function (m, units) {
		if (!isFinite(m)) return '–';
		var a = Math.abs(m);
		if (units === 'ft') { var f = m * M.FT; return (Math.abs(f) >= 100 ? Math.round(f).toLocaleString('en-US') : f.toFixed(1)) + ' ft'; }
		if (units === 'both') return M.fmtLen(m, 'm') + ' (' + M.fmtLen(m, 'ft') + ')';
		return (a >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1)) + ' m';
	};
	M.floors = function (h) { return h > 2 ? Math.round(h / 3.7) : 0; };      // ~3.7 m a storey (WTC 1 had 110 floors in 417 m)
	M.fmtBytes = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };
	M.dist = function (a, b) { var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; return Math.sqrt(dx * dx + dy * dy + dz * dz); };
	// A plane through the camera and one vertical line of the screen: normal = cross of the two rays (top, bottom of that line).
	// Points p with dot(n, p) + d > 0 are on the right of the line. Returns [nx, ny, nz, d] (normal of unit length).
	M.wipePlane = function (eye, rayTop, rayBot) {
		var a = rayTop, b = rayBot, n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
		var l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
		return [n[0], n[1], n[2], -(n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2])];
	};
	M.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	// a height chosen on a slider: whole numbers, no "60.0 m"
	M.fmtSet = function (m, units) { return units === 'ft' ? Math.round(m * M.FT).toLocaleString('en-US') + ' ft' : Math.round(m) + ' m'; };
	// ---------- how the models are shown (the Display panel) ----------
	// key: [default, choices] | [default, min, max] (whole numbers) | [default, 'hex'] | [default, 'on'].
	M.HI_OFF = 425;                                                             // "cut above" at its end = nothing is cut
	M.LOOK = {
		cb: ['9fb6d2', 'hex'], ca: ['c9a27a', 'hex'],                             // colour of the before / after model
		by: ['solid', ['solid', 'height']], ramp: ['rain', ['rain', 'viridis', 'heat', 'grey']], top: [420, 10, 420], ct: [0, [0, 2, 5, 10, 25, 50]],
		mat: ['matte', ['matte', 'shiny', 'flat']], mesh: ['off', ['off', 'over', 'only']], edge: [0, 0, 100], ec: ['dark', ['dark', 'light']],
		az: [220, 0, 360], al: [49, 8, 88], sun: [100, 0, 250], amb: [100, 0, 250],
		bri: [100, 50, 200], con: [100, 50, 200],
		bg: ['auto', ['auto', 'sky', 'white', 'grey', 'black', 'navy', 'own']], bgc: ['203040', 'hex'], gnd: [1, 'on'],
		gop: [35, 5, 90], gw: ['before', ['before', 'after']],
		hi: [M.HI_OFF, 2, M.HI_OFF], lo: [0, 0, 400], ex: [100, 100, 400]
	};
	M.lookDef = function () { var o = {}; for (var k in M.LOOK) o[k] = M.LOOK[k][0]; return o; };
	function lookVal(k, v) {
		var r = M.LOOK[k], d = r[0];
		if (v === undefined || v === null || v === '') return d;
		if (r[1] === 'hex') { v = String(v).replace(/^#/, '').toLowerCase(); return /^[0-9a-f]{6}$/.test(v) ? v : d; }
		if (r[1] === 'on') return v === true || +v === 1 ? 1 : 0;
		if (Array.isArray(r[1])) { for (var i = 0; i < r[1].length; i++) if (String(r[1][i]) === String(v)) return r[1][i]; return d; }
		return isFinite(+v) ? M.clamp(Math.round(+v), r[1], r[2]) : d;
	}
	M.cleanLook = function (k) {
		k = k && typeof k === 'object' ? k : {};
		var o = {}; for (var n in M.LOOK) o[n] = lookVal(n, Object.prototype.hasOwnProperty.call(k, n) ? k[n] : undefined);
		if (o.lo >= o.hi) o.lo = Math.max(0, o.hi - 2);
		return o;
	};
	// in a link: only what differs from the normal look, e.g. by.height~top.60
	M.encodeLook = function (k) { k = M.cleanLook(k); var a = []; for (var n in M.LOOK) if (k[n] !== M.LOOK[n][0]) a.push(n + '.' + k[n]); return a.join('~'); };
	M.decodeLook = function (t) { var o = {}; String(t || '').split('~').forEach(function (x) { var i = x.indexOf('.'); if (i > 0 && Object.prototype.hasOwnProperty.call(M.LOOK, x.slice(0, i))) o[x.slice(0, i)] = x.slice(i + 1); }); return M.cleanLook(o); };
	// Ready-made looks. They set colours, surface, light and background; the height cuts, stretch and ghost settings stay as they are.
	M.KEEP = ['gop', 'gw', 'hi', 'lo', 'ex'];
	M.PRESETS = [
		{ id: 'classic', name: 'Classic', k: {} },
		{ id: 'clay', name: 'Grey clay', k: { cb: 'c9ccd1', ca: 'c9ccd1', edge: 45, bg: 'grey' } },
		{ id: 'strong', name: 'Strong contrast', k: { cb: '2f7dff', ca: 'ff9416', edge: 60, con: 115, bg: 'white' } },
		{ id: 'height', name: 'By height', k: { by: 'height', edge: 40 } },
		{ id: 'rubble', name: 'Rubble heights', k: { by: 'height', top: 60, ct: 10, edge: 40, amb: 140 } },
		{ id: 'paper', name: 'Paper model', k: { cb: 'ffffff', ca: 'fff3df', amb: 140, edge: 70, bg: 'white' } },
		{ id: 'blueprint', name: 'Blueprint', k: { cb: '1d4f91', ca: '1d4f91', mat: 'flat', edge: 85, ec: 'light', bg: 'navy', gnd: 0 } },
		{ id: 'night', name: 'Night', k: { cb: '8fb4e8', ca: 'ffb86b', al: 24, amb: 45, sun: 120, edge: 30, bg: 'black' } }
	];
	M.usePreset = function (k, id) {
		var p = M.PRESETS.filter(function (x) { return x.id === id; })[0]; if (!p) return M.cleanLook(k);
		var o = {}; for (var n in p.k) o[n] = p.k[n]; M.KEEP.forEach(function (n) { o[n] = k[n]; }); return M.cleanLook(o);
	};
	M.presetOf = function (k) { var a = M.encodeLook(k), r = M.PRESETS.filter(function (p) { return M.encodeLook(M.usePreset(k, p.id)) === a; })[0]; return r ? r.id : ''; };
	// colour scales, low to high (six colours each)
	M.RAMPS = {
		rain: ['3b4cc0', '2f9be0', '35c98d', 'c9e04a', 'fca637', 'c5261d'],
		viridis: ['440154', '414487', '2a788e', '22a884', '7ad151', 'fde725'],
		heat: ['2a0a3c', '6d1a6e', 'b5365f', 'e8604c', 'fca55d', 'fcf3b0'],
		grey: ['2b2f36', '555b65', '7f8691', 'a7adb6', 'd0d4da', 'ffffff']
	};
	// Towards the sun: az = compass degrees clockwise from the top of the model, al = degrees above the horizon (x east, y up, z south)
	M.sunDir = function (az, al) { var a = az * Math.PI / 180, e = al * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; };
	M.compass = function (az) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((az % 360) + 360) % 360) / 45) % 8]; };
	// Screen pixels per CSS pixel: sharp, but never more than maxPx pixels in all (a huge high-DPI window can cost the graphics memory) nor maxSide a side
	M.pixelRatio = function (w, h, dpr, maxPx, maxSide) {
		var r = Math.min(dpr || 1, 2, Math.sqrt(maxPx / Math.max(1, w * h)), maxSide / Math.max(1, w), maxSide / Math.max(1, h));
		return Math.max(0.25, r);
	};
	// The brightness / contrast sliders for a saved picture: the same sums as the CSS filter brightness() contrast() on the page
	M.toneLut = function (bri, con) {
		var t = new Uint8ClampedArray(256); for (var i = 0; i < 256; i++) { var v = Math.min(1, i / 255 * bri / 100); t[i] = Math.round((((v - 0.5) * con / 100) + 0.5) * 255); } return t;
	};
	// settings kept in localStorage / the link
	M.cleanState = function (s) {
		s = s && typeof s === 'object' ? s : {};
		var o = {};
		o.b = M.byId(s.b) && M.byId(s.b).side === 'before' ? s.b : M.DEF.before;
		o.a = M.byId(s.a) && M.byId(s.a).side === 'after' ? s.a : M.DEF.after;
		o.mode = M.MODES.indexOf(s.mode) >= 0 ? s.mode : 'wipe';
		o.w = isFinite(+s.w) ? M.clamp(+s.w, 0.02, 0.98) : 0.5;
		o.u = s.u === 'ft' ? 'ft' : 'm';
		o.lab = s.lab !== false; o.spin = !!s.spin; o.sh = s.sh !== false; o.nomenu = !!s.nomenu; o.look = !!s.look; o.lside = s.lside === 'l' ? 'l' : 'r';
		o.k = M.cleanLook(s.k);
		return o;
	};
	M.toQuery = function (s) { var k = M.encodeLook(s.k); return '?b=' + s.b + '&a=' + s.a + '&mode=' + s.mode + (k ? '&look=' + k : ''); };
	M.fromQuery = function (q) {
		var o = {}; String(q || '').replace(/^\?/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
		var r = {}; if (o.b) r.b = o.b; if (o.a) r.a = o.a; if (o.mode) r.mode = o.mode; if (o.look) r.k = M.decodeLook(o.look); return r;
	};
	if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.MES911 = M;
})(this);
