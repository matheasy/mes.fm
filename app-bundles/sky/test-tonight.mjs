/* node app-bundles/sky/test-tonight.mjs : tonight-lib.js against known facts (US Naval Observatory / published eclipse and shower dates) */
import { createRequire } from "node:module"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), R = createRequire(import.meta.url), A = R(path.join(here, "../../mes.fm/moon/js/astronomy.browser.min.js")), TN = R("./tonight-lib.js"); let n = 0, bad = 0;
const ok = (c, t, x) => { n++; if (!c) { bad++; console.log("FAIL", t, x === undefined ? "" : JSON.stringify(x)); } }, near = (a, b, m, t) => ok(a && Math.abs(a - new Date(b)) < m * 60000, t, [a, b]);
const V = [49.28, -123.12];
// every hour of three weeks and four latitudes: the night holds together
for (const [lat, lon] of [V, [-33.87, 151.21], [0, 0], [69.65, 18.96], [90, 0], [-77.8, 166.7]]) for (const m of [0, 2, 5, 11]) for (let h = 0; h < 24; h += 1) {
	const w = new Date(Date.UTC(2026, m, 21, h)), N = TN.night(A, lat, lon, w), t = [lat, m, h].join(" "), ob = new A.Observer(lat, lon, 0), e = A.Equator(A.Body.Sun, w, ob, true, true), up = A.Horizon(w, ob, e.ra, e.dec, "normal").altitude;
	ok(N.next - N.noon > 23.8 * 36e5 && N.next - N.noon < 24.2 * 36e5, "one day long " + t, (N.next - N.noon) / 36e5); if (N.set && N.rise) { ok(N.set < N.rise && N.rise - N.set < 864e5, "set before rise " + t); if (up < -1) ok(w >= N.set && w <= N.rise, "at night this night " + t, N); else if (up > 1) ok(w <= N.set && N.set - w < 864e5, "by day the coming night " + t, N); }
	for (const k of ["civil", "nautical", "astro"]) if (N[k][0] && N.set) ok(N[k][0] > N.set && N[k][1] < N.rise, k + " inside " + t);
	const pl = TN.planets(A, lat, lon, N); ok(pl.length === 7 && pl.every(p => p.why || (p.from <= p.at && p.at <= p.to && p.alt > 3 && p.dir)), "planets " + t, pl.filter(p => !p.why && !(p.from <= p.at)));
}
const N = TN.night(A, ...V, new Date("2026-06-21T20:00Z")); near(N.set, "2026-06-22T04:21Z", 3, "sunset Vancouver 21 June"); near(N.rise, "2026-06-22T12:07Z", 3, "sunrise 22 June"); ok(N.astro[0] === null, "no full darkness in Vancouver in June");
ok(TN.night(A, 69.65, 18.96, new Date("2026-06-21T12:00Z")).noNight, "Tromsø: midnight sun"); ok(TN.night(A, 69.65, 18.96, new Date("2026-12-21T12:00Z")).noDay, "Tromsø: polar night");
// stars: Polaris stands as high as the latitude, in the north; Sirius at its highest = 90 - lat + dec
{ const f = TN.project(A, ...V, new Date("2026-12-25T06:00Z")), p = f(2.5303, 89.264); ok(Math.abs(p[0] - 49.28) < 1 && (p[1] < 2 || p[1] > 358), "Polaris", p);
	const b = TN.bodies(A, ...V, new Date("2026-12-25T06:00Z")); for (const x of b.slice(2)) { const g = f(x.ra, x.dec); ok(Math.abs(g[0] - x.alt) < 0.5 && (Math.abs(((g[1] - x.az + 540) % 360) - 180) * Math.cos(x.alt / 57.3) < 0.5 || x.alt < 1), "one rotation = Astronomy Engine " + x.name, [g, x.alt, x.az]); } }
{ const e = TN.events(A, 40, -4, new Date("2026-08-01T00:00Z")), s = e.find(x => /solar/.test(x.name)); ok(s && s.t.toISOString().startsWith("2026-08-12") && /9\d%|100%/.test(s.text), "Spain, 12 August 2026", s); const l = e.find(x => /lunar/.test(x.name)); ok(l && l.t.toISOString().startsWith("2026-08-28") && /Partial/.test(l.name), "lunar eclipse 28 August 2026", l);
	const g = e.find(x => x.name === "Geminids"), p = e.find(x => x.name === "Perseids"); ok(g && /2026-12-1[34]/.test(g.t.toISOString()), "Geminids", g); ok(p && /2026-08-1[23]/.test(p.t.toISOString()), "Perseids", p); ok(e.every((x, i) => !i || x.t >= e[i - 1].t), "in order"); ok(!TN.events(A, -40, 0, new Date("2026-11-01")).some(x => x.name === "Ursids"), "no Ursids in the far south"); }
{ const w = new Date("2026-12-24T02:00Z"), m = TN.moon(A, ...V, w, TN.night(A, ...V, w)); ok(m.name === "Full moon" && m.frac > 0.98 && m.rise, "24 Dec 2026 is a full moon", m); ok(TN.phaseName(0) === "New moon" && TN.phaseName(45) === "Waxing crescent" && TN.phaseName(359) === "New moon" && TN.phaseName(300) === "Waning crescent" && TN.phaseName(200) === "Waning gibbous", "names"); }
console.log(bad ? bad + " of " + n + " failed" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
