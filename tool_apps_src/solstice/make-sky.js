/* node tool_apps_src/solstice/make-sky.js <folder with d3-celestial data> : writes mes.fm/solstice/data/sky.json
 * Source: d3-celestial by Olaf Frohn (BSD-3-Clause), https://github.com/ofrohn/d3-celestial/tree/master/data
 * (stars.6.json = Yale Bright Star / Hipparcos, J2000; constellations.lines.json; constellations.json for names + label points).
 * Output: s = flat [ra*100, dec*100, mag*100, bv*100] (ra 0..360), l = polylines [ra*100, dec*100, ...], n = [name, ra*100, dec*100]. */
"use strict";
var fs = require("fs"), path = require("path"), dir = process.argv[2];
if (!dir) { console.log("usage: node make-sky.js <dir>"); process.exit(1); }
var MAG = 5.3;
function rd(f) { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); }
function ra(x) { return Math.round(((x % 360) + 360) % 360 * 100); }
var s = [];
rd("stars.6.json").features.forEach(function (f) {
	var m = f.properties.mag; if (m > MAG) return;
	var c = f.geometry.coordinates, bv = parseFloat(f.properties.bv); if (!isFinite(bv)) bv = 0.6;
	s.push(ra(c[0]), Math.round(c[1] * 100), Math.round(m * 100), Math.round(bv * 100));
});
var l = [];
rd("constellations.lines.json").features.forEach(function (f) {
	f.geometry.coordinates.forEach(function (line) { var o = []; line.forEach(function (p) { o.push(ra(p[0]), Math.round(p[1] * 100)); }); l.push(o); });
});
var n = [];
rd("constellations.json").features.forEach(function (f) { var c = f.geometry.coordinates; n.push([f.properties.name, ra(c[0]), Math.round(c[1] * 100), f.id]); });
var out = path.join(__dirname, "../../mes.fm/solstice/data/sky.json");
fs.writeFileSync(out, JSON.stringify({ v: 1, src: "d3-celestial (BSD-3-Clause, Olaf Frohn): Yale Bright Star catalogue, J2000", mag: MAG, s: s, l: l, n: n }));
console.log("stars", s.length / 4, "lines", l.length, "names", n.length, fs.statSync(out).size, "bytes");
