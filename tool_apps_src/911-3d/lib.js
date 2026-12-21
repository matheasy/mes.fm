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
	// settings kept in localStorage / the link
	M.cleanState = function (s) {
		s = s && typeof s === 'object' ? s : {};
		var o = {};
		o.b = M.byId(s.b) && M.byId(s.b).side === 'before' ? s.b : M.DEF.before;
		o.a = M.byId(s.a) && M.byId(s.a).side === 'after' ? s.a : M.DEF.after;
		o.mode = M.MODES.indexOf(s.mode) >= 0 ? s.mode : 'wipe';
		o.w = isFinite(+s.w) ? M.clamp(+s.w, 0.02, 0.98) : 0.5;
		o.u = s.u === 'ft' ? 'ft' : 'm';
		o.lab = s.lab !== false; o.spin = !!s.spin; o.sh = s.sh !== false; o.ex = isFinite(+s.ex) ? M.clamp(+s.ex, 1, 3) : 1;
		return o;
	};
	M.toQuery = function (s) { return '?b=' + s.b + '&a=' + s.a + '&mode=' + s.mode; };
	M.fromQuery = function (q) {
		var o = {}; String(q || '').replace(/^\?/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
		var r = {}; if (o.b) r.b = o.b; if (o.a) r.a = o.a; if (o.mode) r.mode = o.mode; return r;
	};
	if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.MES911 = M;
})(this);
