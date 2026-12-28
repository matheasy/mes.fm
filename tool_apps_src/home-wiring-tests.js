// node tool_apps_src/home-wiring-tests.js
const W = require("./home-wiring/lib.js"); let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b)), m + " got " + a + " want " + b); }

// regions
ok(W.region("na").v === 120 && W.region("eu").v === 230 && W.region("zz").id === "na", "regions");
ok(W.wireOf("na", "12").amp === 20 && W.wireOf("eu", "1.5").mm2 === 1.5, "wire lookup");

// loads
const kettle = W.APPLIANCES.find(a => a.id === "kettle"), toaster = W.APPLIANCES.find(a => a.id === "toaster");
near(W.loadAmps([kettle], "na").a, 12.5, 1e-9, "1500 W at 120 V = 12.5 A");
near(W.loadAmps([kettle, toaster], "eu").a, 3300 / 230, 1e-9, "EU kettle + toaster");
ok(W.loadAmps([], "na").a === 0, "empty load");

// wire resistance / drop: 14 AWG 15 m loop = 0.0172*30/2.08
near(W.loopR(15, 2.08), 0.0172 * 30 / 2.08, 1e-12, "loop R");
near(W.drop(12.5, 15, 2.08, 120).pct, 12.5 * 0.0172 * 30 / 2.08 / 120 * 100, 1e-9, "drop pct");
ok(W.drop(12.5, 15, 3.31, 120).v < W.drop(12.5, 15, 2.08, 120).v, "thicker wire drops less");

// wire temperature
near(W.wireTempSteady(15, 15), 60, 1e-12, "at ampacity 60 C");
near(W.wireTempSteady(0, 15), 30, 1e-12, "no current ambient");
ok(W.wireTempSteady(30, 15) > 140, "double current is very hot");
let T = 30; for (let i = 0; i < 2000; i++) T = W.wireTempStep(T, 15, 15, 1, 90); near(T, 60, 1e-6, "settles to steady");
ok(W.wireTempStep(30, 15, 15, 10, 90) < 60 && W.wireTempStep(30, 15, 15, 10, 90) > 30, "first-order step");
ok(W.wireVerdict(50) === "ok" && W.wireVerdict(80) === "warm" && W.wireVerdict(120) === "hot" && W.wireVerdict(200) === "smoke", "verdicts");

// breaker
ok(W.tripTime(15, 15, 10) === Infinity && W.tripTime(10, 15, 10) === Infinity, "no trip at or below rating");
near(W.tripTime(30, 15, 10), 20, 1e-9, "2 x rating 20 s");
ok(W.tripTime(200, 15, 10) < 0.1, "magnetic instant");
let st = { heat: 0 }, t = 0; while (!st.tripped && t < 1000) { st = W.breakerStep(st, 30, 15, 0.1, 10); t += 0.1; }
near(t, 20, 0.02, "simulated trip time matches formula"); ok(st.why === "thermal", "thermal why");
st = W.breakerStep({ heat: 0 }, 160, 15, 0.01, 10); ok(st.tripped && st.why === "magnetic", "magnetic trip");
st = { heat: 30 }; for (let i = 0; i < 300; i++) st = W.breakerStep(st, 5, 15, 1, 10); ok(st.heat < 1 && !st.tripped, "cools down below rating");
const st2 = W.breakerStep({ heat: 0, tripped: true, why: "thermal" }, 0, 15, 1, 10); ok(st2.tripped, "stays tripped");
ok(W.tripTime(23, 15, 10) > W.tripTime(30, 15, 10), "less overload, longer");

// switches
ok(W.stairLight(true, true, []) && W.stairLight(false, false, []) && !W.stairLight(true, false, []), "two-way pair");
ok(!W.stairLight(true, true, [true]) && W.stairLight(true, true, [true, true]), "middle switches flip");
for (const a of [true, false]) for (const b of [true, false]) for (const c of [true, false]) ok(W.stairLight(!a, b, [c]) !== W.stairLight(a, b, [c]), "any switch toggles the light");
ok(JSON.stringify(W.travellerPath(true, [true, false])) === "[0,1,1]", "traveller path");

// one switch
let r = W.oneSwitch(true, true, false); ok(r.on && r.live.socket && !r.danger, "normal on");
r = W.oneSwitch(true, false, false); ok(!r.on && !r.live.socket && !r.danger, "normal off: socket dead");
r = W.oneSwitch(true, false, true); ok(!r.on && r.live.socket && r.danger && r.live.lampNeu, "switch on neutral: socket live while off");
r = W.oneSwitch(false, false, true); ok(!r.live.socket && !r.danger, "breaker off: safe");

// faults
let f = W.shortCircuit("na", 15, 2.08, 15, "hn", true);
near(f.I, 120 / (0.15 + W.loopR(15, 2.08)), 1e-9, "short current"); ok(f.trips && f.t < 0.1, "short trips instantly");
f = W.shortCircuit("na", 15, 2.08, 15, "hc", false); ok(!f.trips && f.caseV === 120 && f.I === 0, "no ground: case live, no trip");
f = W.shortCircuit("na", 15, 2.08, 15, "hc", true); ok(f.trips && f.caseV > 0 && f.caseV < 120, "grounded fault trips");
f = W.shortCircuit("eu", 200, 1.5, 32, "hc", true, 1.0); ok(!f.trips, "very long thin cable on a big breaker may not trip instantly (why loop impedance matters)");

// body
const wet = W.bodyCurrent(230, "wet", "wetfloor"), dry = W.bodyCurrent(120, "dry", "shoes");
near(wet.mA, 230 / (650 + 300 + 300) * 1000, 1e-9, "wet body current"); ok(wet.mA > 100 && dry.mA < 1, "wet vs dry");
ok(W.effect(0.2).id === "none" && W.effect(3).id === "pain" && W.effect(20).id === "letgo" && W.effect(200).id === "heart", "effects");
ok(W.rcd(5, 5).trips && !W.rcd(2, 5).trips && W.rcd(30, 30).trips && W.rcd(150, 30).ms === 15, "rcd");

// solar
ok(W.sunShape(3, 6, 20) === 0 && W.sunShape(13, 6, 20) > 0.99 && W.sunShape(21, 6, 20) === 0, "sun shape");
near(W.solarKw(13, 5, 6, 20, 0), 4, 1e-6, "5 kWp noon = 4 kW after losses");
near(W.solarKw(13, 5, 6, 20, 0.5), 2, 1e-6, "cloud halves");
let fl = W.flows(4, 1, null, true); ok(fl.toHouse === 1 && near0(fl.toGrid - 3) && fl.fromGrid === 0, "surplus exported");
fl = W.flows(0.5, 2, null, true); ok(fl.toHouse === 0.5 && near0(fl.fromGrid - 1.5), "deficit imported");
fl = W.flows(4, 1, null, false); ok(fl.inverterOff && fl.solar === 0 && fl.unserved === 1, "power cut: inverter stops (anti-islanding)");
fl = W.flows(4, 1, { kwh: 5, cap: 10, kw: 5 }, false, true); ok(!fl.inverterOff && fl.toHouse === 1 && fl.unserved === 0, "backup battery keeps lights on");
fl = W.flows(0, 2, { kwh: 5, cap: 10, kw: 5 }, true); ok(fl.fromBatt === 2 && fl.fromGrid === 0, "battery covers evening");
const d = W.day({ kwp: 5 }), d2 = W.day({ kwp: 5, battCap: 10 });
ok(d.tot.solar > 20 && d.tot.solar < 40, "day solar kWh plausible " + d.tot.solar);
near(d.tot.self + d.tot.toGrid, d.tot.solar, 1e-6, "solar is used or exported");
near(d.tot.load, d.tot.self - d.tot.toBatt + d.tot.fromBatt + d.tot.fromGrid, 1e-6, "no battery: load balance");
ok(d2.tot.fromGrid < d.tot.fromGrid && d2.tot.toGrid < d.tot.toGrid, "battery cuts import and export");
function near0(x) { return Math.abs(x) < 1e-9; }

// formatting
ok(W.fmtT(Infinity) === "never" && W.fmtT(0.01).indexOf("instantly") === 0 && W.fmtT(90) === "1.5 min", "fmtT");
ok(W.fmtW(1500) === "1.5 kW" && W.fmtW(60) === "60 W" && W.fmtMA(0.3) === "0.30 mA", "fmt");

const tl = W.takeLink({ br: null, sw: false, h: 12, plug: [], skin: "dry" }, JSON.parse('{"br":20,"sw":true,"h":"<img>","plug":["kettle","<b>x",3],"skin":"wet","__proto__":{"x":1},"extra":1}'));
ok(tl.br === 20 && tl.sw === true && tl.h === 12 && tl.plug.join() === "kettle,3" && tl.skin === "wet" && !("extra" in tl), "link settings: known names and kinds only");
ok(W.takeLink({ a: 1 }, null).a === 1 && W.takeLink({ a: true }, { a: "yes" }).a === true, "a broken link changes nothing");

console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
