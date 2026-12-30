/* MES Taxi Fare Calculator maths (global TX). Pure; tests: node tool_apps_src/taxi-fare-calculator-tests.js. Rates: data.js.
 * The fare is worked out without the meter's small steps (cities do the same in their own examples), so a real meter can be up to one step higher. */
(function (r) {
	"use strict";
	var D = null, MI = 1.609344;
	function data() { return D || (D = (typeof module !== "undefined" && module.exports) ? require("./data.js") : r.TX_DATA); }
	function city(id) { return data().filter(function (c) { return c.id === id; })[0] || null; }
	// the city as it is on a day: from next.from on, everything in `next` (tariffs, extras, fixed fares, source ...) takes the place of the old
	function now(c, day) { return c && c.next && day >= c.next.from ? Object.assign({}, c, c.next) : c; }
	function tariffs(c, day) { return now(c, day).t; }
	function T(a) { return { name: a[0], when: a[1], flag: a[2], inc: a[3], perKm: a[4] / a[5], perMin: a[6] / a[7] * 60, stepFare: a[4], stepKm: a[5], waitFare: a[6], waitSec: a[7], bands: (a[8] || []).map(function (b) { return { from: b[0], perKm: b[1] / b[2] }; }) }; }
	// the distance part, band by band
	function pieces(t, km) { var o = [], from = t.inc, rate = t.perKm, i, to; for (i = 0; i <= t.bands.length; i++) { to = i < t.bands.length ? Math.max(from, t.bands[i].from) : Infinity; var k = Math.min(km, to) - from; if (k > 1e-9) o.push({ km: k, perKm: rate, fare: k * rate }); if (i < t.bands.length) { from = to; rate = t.bands[i].perKm; } } return o; }
	/* o: {city, tariff (index), km, wait (minutes), move (minutes on the move, only counted where the whole trip is charged by time), extras {index: how many}, flat (index or null), tip (percent), day "YYYY-MM-DD"} */
	function fare(o) {
		var c = now(o.city, o.day || "9999"), ts = c.t, t = T(ts[Math.min(o.tariff || 0, ts.length - 1)]), km = Math.max(0, +o.km || 0), p = pieces(t, km), min = Math.max(0, +o.wait || 0) + (c.both ? Math.max(0, +o.move || 0) : 0), out = { t: t, pieces: p, min: min, start: t.flag, dist: p.reduce(function (a, x) { return a + x.fare; }, 0), time: min * t.perMin, up: 0, extras: [], flat: null };
		out.meter = out.start + out.dist + out.time; if (c.min && out.meter < c.min) { out.up = c.min - out.meter; out.meter = c.min; }
		if (o.flat != null && c.f && c.f[o.flat]) { out.flat = c.f[o.flat]; out.meter = out.flat[1]; }
		var all = 0; (c.x || []).forEach(function (x, i) { var n = o.extras ? +o.extras[i] || 0 : x[4] ? 1 : 0, v; if (!n || x[2] === "%%") return; v = x[2] === "%" ? out.meter * x[1] / 100 : x[1] * (x[2] === "f" ? 1 : n); out.extras.push({ i: i, name: x[0], n: n, v: v }); all += v; });
		(c.x || []).forEach(function (x, i) { var n = o.extras ? +o.extras[i] || 0 : x[4] ? 1 : 0; if (n && x[2] === "%%") { var v = (out.meter + all) * x[1] / 100; out.extras.push({ i: i, name: x[0], n: 1, v: v }); all += v; } });
		out.extra = all; out.sub = out.meter + all; out.tip = out.sub * Math.max(0, +o.tip || 0) / 100; out.total = out.sub + out.tip; return out;
	}
	function base(c) { var o = {}; (c.x || []).forEach(function (x, i) { if (x[4]) o[i] = 1; }); return o; }
	// own rates -> a city
	function own(v) { var n = function (x, d) { x = parseFloat(String(x).replace(",", ".")); return x >= 0 && x < 1e7 ? x : d; }; return { id: "own", n: "My rates", own: 1, cur: /^[A-Z]{3}$/.test(v.cur) ? v.cur : "CAD", t: [["My rate", "", n(v.flag, 0), n(v.inc, 0), n(v.km, 0), 1, n(v.min, 0), 60]], min: n(v.least, 0) || undefined, both: v.both ? 1 : undefined }; }
	var ZERO = { JPY: 1, KRW: 1 };
	function money(v, cur) { var d = ZERO[cur] ? 0 : 2; try { return new Intl.NumberFormat("en-CA", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", minimumFractionDigits: d, maximumFractionDigits: d }).format(v); } catch (e) { return v.toFixed(d) + " " + cur; } }
	// the same trip in the other cities that use the same money
	function compare(o) { return data().filter(function (c) { return c.cur === o.city.cur; }).map(function (c) { c = now(c, o.day || "9999"); return { id: c.id, n: c.n, v: fare({ city: c, tariff: 0, km: o.km, wait: o.wait, move: o.move, day: o.day, extras: base(c) }).total }; }).sort(function (a, b) { return a.v - b.v; }); }
	/* ---------- a trip between two places (nothing here talks to the network) ----------
	 * GEO: where a city's rates apply. [lat, lon, km, country, names]: a place belongs to the city when its country fits, it is within the km and its city, district, county or state has one of the names;
	 * no names = the whole country. A place that is only near a city is reported as near, never as inside (Mississauga is not Toronto). */
	var GEO = {
		"vancouver": [49.2827, -123.1207, 70, "CA", "metro vancouver regional district|metro vancouver|vancouver"], "victoria": [48.4284, -123.3656, 70, "CA", "capital|capital regional district"], "abbotsford-chilliwack": [49.1, -122.13, 60, "CA", "abbotsford|chilliwack|mission"],
		"kelowna": [49.888, -119.496, 25, "CA", "kelowna|west kelowna"], "nanaimo": [49.1659, -123.9401, 20, "CA", "nanaimo"], "prince-george": [53.9171, -122.7497, 25, "CA", "prince george"], "penticton": [49.4991, -119.5937, 12, "CA", "penticton"], "port-alberni": [49.2339, -124.8055, 12, "CA", "port alberni"],
		"calgary": [51.0447, -114.0719, 35, "CA", "calgary"], "edmonton": [53.5461, -113.4938, 35, "CA", "edmonton"], "toronto": [43.6532, -79.3832, 40, "CA", "toronto|old toronto"], "ottawa": [45.4215, -75.6972, 60, "CA", "ottawa"], "brampton": [43.7315, -79.7624, 20, "CA", "brampton"], "hamilton": [43.2557, -79.8711, 35, "CA", "hamilton"], "windsor": [42.3149, -83.0364, 18, "CA", "windsor"],
		"waterloo-region": [43.4516, -80.4925, 35, "CA", "kitchener|waterloo|cambridge|region of waterloo|regional municipality of waterloo"], "montreal": [45.5019, -73.5674, 35, "CA", "montreal|urban agglomeration of montreal"], "quebec-city": [46.8139, -71.208, 35, "CA", "quebec city|urban agglomeration of quebec"], "winnipeg": [49.8951, -97.1384, 25, "CA", "winnipeg"], "regina": [50.4452, -104.6189, 18, "CA", "regina"], "saskatoon": [52.1332, -106.67, 18, "CA", "saskatoon"],
		"halifax": [44.6488, -63.5752, 60, "CA", "halifax|dartmouth|halifax regional municipality|halifax county"], "saint-john": [45.2733, -66.0633, 25, "CA", "saint john|city of saint john"], "st-johns": [47.5615, -52.7126, 20, "CA", "st. john's"], "whitehorse": [60.7212, -135.0568, 25, "CA", "whitehorse"],
		"new-york": [40.758, -73.9855, 45, "US", "new york|city of new york|manhattan|brooklyn|queens|the bronx|staten island", "new york"], "los-angeles": [34.0522, -118.2437, 55, "US", "los angeles", "", 1], "san-francisco": [37.7749, -122.4194, 15, "US", "san francisco"], "las-vegas": [36.1147, -115.1728, 45, "US", "las vegas|clark|clark county|paradise"], "seattle": [47.6062, -122.3321, 70, "US", "seattle|king|king county"],
		"boston": [42.3601, -71.0589, 15, "US", "boston"], "washington-dc": [38.9072, -77.0369, 20, "US", "washington|district of columbia"], "philadelphia": [39.9526, -75.1652, 25, "US", "philadelphia"], "miami": [25.7617, -80.1918, 70, "US", "miami|miami-dade|miami-dade county"], "houston": [29.7604, -95.3698, 50, "US", "houston"], "san-diego": [32.7157, -117.1611, 45, "US", "san diego", "", 1], "denver": [39.7392, -104.9903, 45, "US", "denver"],
		"london": [51.5074, -0.1278, 32, "GB", "london|greater london|city of london|city of westminster"], "edinburgh": [55.9533, -3.1883, 20, "GB", "edinburgh|city of edinburgh"], "dublin": [53.3498, -6.2603, 500, "IE", ""], "munich": [48.1374, 11.5755, 20, "DE", "munich"], "vienna": [48.2082, 16.3738, 25, "AT", "vienna"], "amsterdam": [52.3676, 4.9041, 400, "NL", ""],
		"madrid": [40.4168, -3.7038, 25, "ES", "madrid", "", 1], "barcelona": [41.3874, 2.1686, 25, "ES", "barcelona", "", 1], "rome": [41.9028, 12.4964, 30, "IT", "rome", "", 1], "brussels": [50.8467, 4.3525, 15, "BE", "brussels|brussels-capital|city of brussels"], "copenhagen": [55.6761, 12.5683, 500, "DK", ""],
		"sydney": [-33.8688, 151.2093, 50, "AU", "sydney|new south wales"], "melbourne": [-37.8136, 144.9631, 45, "AU", "melbourne|victoria"], "brisbane": [-27.4698, 153.0251, 90, "AU", "brisbane|gold coast|city of gold coast|queensland"], "hong-kong": [22.3193, 114.1694, 35, "HK|CN", "hong kong"],
		"tokyo": [35.69, 139.72, 19, "JP", "tokyo"], "seoul": [37.5665, 126.978, 22, "KR", "seoul"], "dubai": [25.2048, 55.2708, 70, "AE", "dubai"]
	};
	function norm(s) { s = String(s || "").toLowerCase(); try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {} return s.replace(/\u2019/g, "'").trim(); }
	// great-circle distance in km
	function crow(a, b) { var R = 6371.0088, d = Math.PI / 180, x = Math.sin((b.lat - a.lat) * d / 2), y = Math.sin((b.lon - a.lon) * d / 2); return 2 * R * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * d) * Math.cos(b.lat * d) * y * y))); }
	/* one answer of the place search (Photon, GeoJSON) -> {name, sub, lat, lon, cc, in: [city, district, county, state], air} (a city, town or suburb also counts under its own name) */
	/* the search service does not know most airport codes, and lists a fuel depot before "Vancouver airport" itself */
	var CODES = { YVR: "Vancouver International Airport", YYZ: "Toronto Pearson International Airport", YTZ: "Billy Bishop Toronto City Airport", YUL: "Montreal Trudeau International Airport", YYC: "Calgary International Airport", YEG: "Edmonton International Airport", YOW: "Ottawa Macdonald-Cartier International Airport", YWG: "Winnipeg Richardson International Airport", YHZ: "Halifax Stanfield International Airport", YYJ: "Victoria International Airport", LHR: "Heathrow Airport London", LGW: "Gatwick Airport", EWR: "Newark Liberty International Airport", LGA: "LaGuardia Airport" };
	function ask(t) { return CODES[String(t).trim().toUpperCase()] || t; }
	function airFirst(L, t) { t = String(t).trim(); if (!/airport|a[ée]roport|aeropuerto|flughafen/i.test(ask(t)) && !/^[a-z]{3}$/i.test(t)) return L; return L.filter(function (p) { return p.aero; }).concat(L.filter(function (p) { return !p.aero; })); }
	function place(f) {
		var p = f && f.properties, c = f && f.geometry && f.geometry.coordinates; if (!p || !c || !isFinite(c[0]) || !isFinite(c[1])) return null;
		var st = [p.housenumber, p.street].filter(Boolean).join(" "), nm = p.name || st || p.city || p.county || p.state; if (!nm) return null;
		var own = /^(city|town|village|municipality|borough|county|state|district|suburb)$/.test(p.type === "other" ? p.osm_value : p.type || "") ? [nm] : [];
		return { name: nm, sub: [p.name && st, p.city !== nm && p.city, p.state !== nm && p.state !== p.city && p.state, p.country].filter(Boolean).join(", "), lat: +c[1], lon: +c[0], cc: String(p.countrycode || "").toUpperCase(), city: p.city || own[0] || "", in: own.concat([p.city, p.district, p.county, p.state].filter(Boolean)), aero: p.osm_value === "aerodrome", air: /aerodrome|airport|terminal/.test(p.osm_value || "") || /\bairport\b/i.test(nm) };
	}
	/* whose rates? {id, sure, km}: sure = the pickup is inside the area of that city; otherwise the nearest city of the list in the same country within 60 km, or null */
	function rates(p) {
		var best = null, near = null; Object.keys(GEO).forEach(function (id) {
			var g = GEO[id], km = crow(p, { lat: g[0], lon: g[1] }), cc = !p.cc || g[3].split("|").indexOf(p.cc) >= 0, L = p.in || [], hit; if (!cc) return;
			if (!g[4]) hit = !!p.cc; else { var f = L; if (g[6] && p.city) f = [p.city]; hit = f.some(function (x) { return g[4].split("|").indexOf(norm(x)) >= 0; }); if (g[5] && hit) hit = L.some(function (x) { return norm(x) === g[5]; }); if (!L.length) hit = km < 6; }
			if (hit && km <= g[2] && (!best || km / g[2] < best.r)) best = { id: id, sure: true, km: km, r: km / g[2] };
			if (km <= 60 && (!near || km < near.km)) near = { id: id, sure: false, km: km };
		}); return best ? { id: best.id, sure: true, km: best.km } : near;
	}
	// the answer of the route service (OSRM) -> {km, min, line}; null when it has no road between the two
	function route(j) { var r = j && j.code === "Ok" && j.routes && j.routes[0]; if (!r || !(r.distance >= 0) || !(r.duration >= 0)) return null; return { km: r.distance / 1000, min: r.duration / 60, line: r.geometry && r.geometry.coordinates || null }; }
	// no route service: roads are usually about 30% longer than the straight line; 35 km/h
	function guess(a, b) { var km = crow(a, b) * 1.3; return { km: km, min: km / 35 * 60, line: [[a.lon, a.lat], [b.lon, b.lat]], rough: true }; }
	// minutes of standing and crawling to add to the drive: quiet, some traffic, heavy
	var JAM = [["Quiet", 0], ["Some traffic", .15], ["Heavy traffic", .4]];
	function jam(min, k) { return Math.min(90, Math.round(min * JAM[k][1])); }
	// a place in a link: "49.2827,-123.1207,Robson Square"
	function toLink(p) { return p.lat.toFixed(5) + "," + p.lon.toFixed(5) + "," + p.name.slice(0, 80); }
	function fromLink(s) { var m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:,(.*))?$/.exec(String(s || "")); if (!m || Math.abs(m[1]) > 85 || Math.abs(m[2]) > 180) return null; return { name: (m[3] || "").trim().slice(0, 80) || (+m[1]).toFixed(4) + ", " + (+m[2]).toFixed(4), sub: "", lat: +m[1], lon: +m[2], cc: "", city: "", in: [] }; }
	var TX = { MI: MI, data: data, city: city, now: now, tariffs: tariffs, T: T, pieces: pieces, fare: fare, base: base, own: own, money: money, compare: compare, GEO: GEO, crow: crow, place: place, ask: ask, airFirst: airFirst, rates: rates, route: route, guess: guess, JAM: JAM, jam: jam, toLink: toLink, fromLink: fromLink };
	if (typeof module !== "undefined" && module.exports) module.exports = TX; else r.TX = TX;
})(typeof window !== "undefined" ? window : globalThis);
