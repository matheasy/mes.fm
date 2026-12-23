/* MESLens: thin lenses and curved mirrors (real-is-positive: 1/f = 1/u + 1/v), principal rays, and exact ray tracing through real spherical surfaces (aberration).
 * Any length unit. Light comes from the left, the lens / mirror pole is at x = 0. Pure; tests tool_apps_src/lens-mirror-tests.js */
(function (root) {
	"use strict";
	var KINDS = { conv: { lens: true, s: 1, n: "Converging lens" }, div: { lens: true, s: -1, n: "Diverging lens" }, concave: { lens: false, s: 1, n: "Concave mirror" }, convex: { lens: false, s: -1, n: "Convex mirror" }, plane: { lens: false, s: 0, n: "Plane mirror" } };
	/* signed focal length: + converging lens / concave mirror, - diverging lens / convex mirror, Infinity for a flat mirror */
	function focal(kind, f) { var k = KINDS[kind]; return k.s ? k.s * Math.abs(f) : Infinity; }
	/* image of an object at distance u, height h. v > 0 real, v < 0 virtual; x = where it is on the axis; hi = signed height; m = signed magnification */
	function image(kind, f, u, h) {
		var F = focal(kind, f), k = KINDS[kind], p = 1 / u - (isFinite(F) ? 1 / F : 0), v = Math.abs(p) < 1e-9 / Math.max(1e-9, u) ? Infinity : -1 / p; v = isFinite(F) ? (Math.abs(u - F) < 1e-9 * Math.abs(F) ? Infinity : u * F / (u - F)) : -u;
		var m = -v / u; return { F: F, v: v, m: m, hi: isFinite(v) ? m * h : Infinity * -1, x: k.lens ? v : -v, real: v > 0 && isFinite(v), upright: m > 0, inf: !isFinite(v) };
	}
	/* the three (or four) rays you draw by hand: each = {name, y: height where it meets the lens plane, s: slope dy/ds after it, s = distance travelled away from the lens} */
	function principal(kind, f, u, h) {
		var im = image(kind, f, u, h), F = im.F, k = KINDS[kind], out = []; if (!isFinite(F)) return [{ n: "straight", y: h, s: 0 }, { n: "pole", y: 0, s: -h / u }, { n: "mid", y: h / 2, s: -h / 2 / u }];
		out.push({ n: "parallel", y: h, s: -h / F }); out.push({ n: k.lens ? "centre" : "pole", y: 0, s: -h / u }); if (Math.abs(u - F) > 1e-6 * Math.abs(F)) { var y3 = -h * F / (u - F); out.push({ n: "focus", y: y3, s: 0 }); }
		return out;
	}
	/* radius of a symmetric glass lens with this focal length (thick-lens formula), half aperture a, refractive index n -> {R, t, d}: radius, centre thickness, and the distance of the principal planes from the middle */
	function lensShape(F, a, n) {
		var t = F > 0 ? 0.02 * a : 0.08 * a, R = 2 * (n - 1) * Math.abs(F); for (var i = 0; i < 60; i++) { if (F > 0) { var sR = Math.max(R, a * 1.0001); t = 2 * (sR - Math.sqrt(sR * sR - a * a)) + 0.02 * a; } var s = F > 0 ? 1 : -1, P = 1 / Math.abs(F), A = P, B = -2 * (n - 1), C = s * (n - 1) * (n - 1) * t / n; R = (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A); }
		var bfd = F * (1 - (n - 1) * t / (n * R * (F > 0 ? 1 : -1))); return { R: R, t: t, d: t / 2 - (F - bfd), ok: R > a * 1.0001 };
	}
	/* ray (x, y, dx, dy) on to the circle with centre cx on the axis, radius R; near = pick the crossing nearest x = xv */
	function meet(r, cx, R, xv) { var ox = r.x - cx, b = ox * r.dx + r.y * r.dy, c = ox * ox + r.y * r.y - R * R, D = b * b - c; if (D < 0) return null; var q = Math.sqrt(D), t1 = -b - q, t2 = -b + q, x1 = r.x + t1 * r.dx, x2 = r.x + t2 * r.dx, t = Math.abs(x1 - xv) < Math.abs(x2 - xv) ? t1 : t2; return { x: r.x + t * r.dx, y: r.y + t * r.dy, t: t }; }
	function refract(d, nrm, n1, n2) { var c = d[0] * nrm[0] + d[1] * nrm[1]; if (c > 0) { nrm = [-nrm[0], -nrm[1]]; c = -c; } c = -c; var q = n1 / n2, k = 1 - q * q * (1 - c * c); if (k < 0) return null; var z = q * c - Math.sqrt(k); return [q * d[0] + z * nrm[0], q * d[1] + z * nrm[1]]; }
	/* exact path of a ray from (x0, y0) aimed at height y on the lens / mirror plane. -> list of points ending with the outgoing direction {pts: [[x,y]..], dir: [dx,dy]} or null when it misses */
	function trace(kind, f, a, n, x0, y0, y) {
		var K = KINDS[kind], F = focal(kind, f), L = Math.hypot(-x0, y - y0), r = { x: x0, y: y0, dx: -x0 / L, dy: (y - y0) / L }, p;
		if (!K.lens) { if (!isFinite(F)) return { pts: [[x0, y0], [0, y]], dir: [-r.dx, r.dy] }; var R = 2 * Math.abs(F), cx = F > 0 ? -R : R; p = meet(r, cx, R, 0); if (!p || Math.abs(p.y) > a) return null; var N = [(p.x - cx) / R, p.y / R], c = r.dx * N[0] + r.dy * N[1]; return { pts: [[x0, y0], [p.x, p.y]], dir: [r.dx - 2 * c * N[0], r.dy - 2 * c * N[1]] }; }
		var s = lensShape(F, a, n), sg = F > 0 ? 1 : -1, c1 = -s.t / 2 + sg * s.R, c2 = s.t / 2 - sg * s.R; p = meet(r, c1, s.R, -s.t / 2); if (!p || Math.abs(p.y) > a * 1.001) return null; var d = refract([r.dx, r.dy], [(p.x - c1) / s.R, p.y / s.R], 1, n); if (!d) return null;
		var q = meet({ x: p.x, y: p.y, dx: d[0], dy: d[1] }, c2, s.R, s.t / 2); if (!q || Math.abs(q.y) > a * 1.1) return null; var e = refract(d, [(q.x - c2) / s.R, q.y / s.R], n, 1); if (!e) return null; return { pts: [[x0, y0], [p.x, p.y], [q.x, q.y]], dir: e };
	}
	/* where an outgoing ray crosses the axis */
	function crossing(t) { var p = t.pts[t.pts.length - 1]; return Math.abs(t.dir[1]) < 1e-15 ? Infinity : p[0] - p[1] * t.dir[0] / t.dir[1]; }
	/* in words */
	function describe(kind, f, u, h) {
		var i = image(kind, f, u, h); if (i.inf) return { size: "–", way: "–", type: "none", text: "The object is exactly at the focal point. The rays leave parallel to each other and never meet: there is no image (it is \"at infinity\")." }; var a = Math.abs(i.m), size = Math.abs(a - 1) < 0.005 ? "same size" : a > 1 ? "magnified" : "diminished"; return { size: size, way: i.upright ? "upright" : "inverted", type: i.real ? "real" : "virtual" };
	}
	var L = { KINDS: KINDS, focal: focal, image: image, principal: principal, lensShape: lensShape, trace: trace, crossing: crossing, describe: describe };
	if (typeof module !== "undefined" && module.exports) module.exports = L; root.MESLens = L;
})(typeof window !== "undefined" ? window : globalThis);
