// node tool_apps_src/timer-tests.js
const TM = require("./timer/lib.js");
let f = 0, n = 0; function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, JSON.stringify(a), JSON.stringify(b)); } }
eq(TM.clock(3725000), "1:02:05", "h:mm:ss"); eq(TM.clock(125000), "02:05", "mm:ss"); eq(TM.clock(125000, false, true), "0:02:05", "alwaysH"); eq(TM.clock(200, true), "00:01", "countdown rounds up"); eq(TM.clock(200, false), "00:00", "stopwatch rounds down"); eq(TM.clock(-5), "00:00", "negative");
eq(TM.precise(125370), "02:05.37", "precise"); eq(TM.precise(3725999), "1:02:05.99", "precise h"); eq(TM.parts(3725450, false), { h: 1, m: 2, s: 5, t: 4, ms: 450 }, "parts");
eq(TM.parseDuration("25"), 1500000, "bare = minutes"); eq(TM.parseDuration("25m"), 1500000, "25m"); eq(TM.parseDuration("1h 30m"), 5400000, "1h 30m"); eq(TM.parseDuration("90s"), 90000, "90s"); eq(TM.parseDuration("1:30"), 90000, "m:s"); eq(TM.parseDuration("1:30:00"), 5400000, "h:m:s");
eq(TM.parseDuration("1.5h"), 5400000, "1.5h"); eq(TM.parseDuration("2 min 30 sec"), 150000, "words"); eq(TM.parseDuration("abc"), null, "junk"); eq(TM.parseDuration(""), null, "empty"); eq(TM.parseDuration("5 apples"), null, "trailing junk");
eq(TM.hmsToMs(1, 2, 3), 3723000, "hms"); eq(TM.hmsToMs("", "5", ""), 300000, "blank fields"); eq(TM.hmsToMs(-1, 0, 0), 0, "negative");
eq(TM.human(12000000), "3 h 20 min", "human"); eq(TM.human(45000), "45 s", "human s");
const L = TM.laps([30000, 62000, 90000, 150000]); eq(L.rows.map(r => r.lap), [30000, 32000, 28000, 60000], "laps"); eq([L.fast, L.slow], [2, 3], "fast/slow"); eq(TM.laps([1000, 3000]).fast, -1, "needs 3 laps");
const now = new Date(2026, 9, 6, 10, 0, 0); eq(new Date(TM.nextAlarm("11:30", now)).getHours(), 11, "later today"); eq(new Date(TM.nextAlarm("09:15", now)).getDate(), 7, "tomorrow"); eq(new Date(TM.nextAlarm("10:00", now)).getDate(), 7, "same minute = tomorrow"); eq(TM.nextAlarm("x", now), null, "bad");

// date countdown
eq(TM.dhms(90061000), { d: 1, h: 1, m: 1, s: 1, past: false }, "dhms"); eq(TM.dhms(-5000), { d: 0, h: 0, m: 0, s: 5, past: true }, "dhms past");
eq(new Date(TM.parseDateTime("2026-12-25", "08:30")).getHours(), 8, "parseDateTime"); eq(new Date(TM.parseDateTime("2026-12-25", "")).getHours(), 0, "no time = midnight"); eq(TM.parseDateTime("2026-02-30", ""), null, "bad date"); eq(TM.parseDateTime("x", ""), null, "junk date");
// pomodoro cycle: 4 rounds -> focus1 short focus2 short focus3 short focus4 long focus1
let ph = { phase: "focus", round: 1 }, seq = []; for (let i = 0; i < 9; i++) { seq.push(ph.phase + ph.round); ph = TM.pomoNext(ph.phase, ph.round, 4); }
eq(seq, ["focus1", "short1", "focus2", "short2", "focus3", "short3", "focus4", "long4", "focus1"], "pomodoro cycle");
// interval plan: Tabata-style 10 s prep, 20 work / 10 rest x 3 rounds
const plan = TM.itvPlan({ prep: 10, work: 20, rest: 10, rounds: 3 }); eq(plan.map(p => p.phase + (p.round || "")), ["prep", "work1", "rest1", "work2", "rest2", "work3"], "plan order"); eq(TM.itvTotal(plan), 10000 + 20000 * 3 + 10000 * 2, "plan total");
eq(TM.itvAt(plan, 5000).seg.phase, "prep", "at 5s"); eq(TM.itvAt(plan, 5000).left, 5000, "left"); eq(TM.itvAt(plan, 10000).seg.phase, "work", "at 10s = work"); eq(TM.itvAt(plan, 35000).seg.phase, "rest", "at 35s"); eq(TM.itvAt(plan, TM.itvTotal(plan)).done, true, "done at end"); eq(TM.itvPlan({ work: 30, rest: 0, rounds: 2 }).length, 2, "no rest, no prep");
// phone app (timer-app/native.js): what goes into the status bar / Live Activity
(function () {
	const vm = require("vm"), fs = require("fs"), path = require("path");
	function run(state, platform, changes) {
		const store = { "mes-timer:v1": JSON.stringify(state) }, ls = { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
		const doc = { readyState: "complete", visibilityState: "visible", addEventListener() {}, getElementById() { return null; } };
		const win = { localStorage: ls, document: doc, Capacitor: { isNativePlatform: () => true, getPlatform: () => platform, Plugins: { TimerStatus: {
			takeChanges: () => Promise.resolve({ changes: changes || {} }), cancel: () => Promise.resolve(), showRunning: () => Promise.resolve(), clearRunning: () => Promise.resolve(), status: () => Promise.resolve({}), liveActivity: () => Promise.resolve(), addListener() {} } } } };
		win.window = win;
		const ctx = vm.createContext(Object.assign(win, { console, JSON, Date, Math, Promise, setTimeout: () => 0, setInterval: () => 0, location: { reload() {} } }));
		vm.runInContext(fs.readFileSync(path.join(__dirname, "../timer-app/native.js"), "utf8"), ctx);
		return { N: win.MESTimerNative, store };
	}
	const T = Date.now(), keys = l => l.map(x => x.key);
	const S = { timers: [{ id: "a", st: "run", end: T + 60000, total: 60000 }, { id: "b", st: "pause", rem: 5000, total: 9000 }, { id: "c", st: "idle", rem: 9000, total: 9000 }, { id: "d", st: "done", end: T - 1000, total: 9000 }],
		sws: [{ id: "w1", st: "run", startAt: T - 3000, base: 0 }, { id: "w2", st: "pause", startAt: 0, base: 5000 }, { id: "w3", st: "idle", base: 0 }],
		alarms: [{ id: "x", on: true, at: T + 3600000, time: "11:00" }, { id: "y", on: false, at: 0, time: "12:00" }],
		po: { st: "pause", rem: 3000, phase: "focus" }, iv: { st: "idle" } };
	["android", "ios"].forEach(pf => {
		const N = run(S, pf).N;
		eq(keys(N.runningItems(true, true)).sort(), ["a:x", "s:w1", "t:a"], pf + ": only running items in the status bar (paused / reset / done / off left out)");
		eq(keys(N.runningItems(true, true)).indexOf("t:b"), -1, pf + ": paused countdown is not shown even while another runs");
	});
	const S2 = JSON.parse(JSON.stringify(S)); S2.nosb = ["t:a", "a:x"];
	const R2 = run(S2, "android").N;
	eq(keys(R2.runningItems(true, true)), ["s:w1"], "per-item Status bar switch off: left out");
	eq(keys(R2.runningItems(true)).sort(), ["a:x", "s:w1", "t:a"], "switch only affects the status bar, not keep-awake");
	// paused with the notification's own Pause button: stays (with Resume) until resumed / reset in the app
	const R3 = run(S, "android", { "t:b": { st: "pause", rem: 5000 } });
	return R3.N.applyChanges().then(() => {
		eq(keys(R3.N.runningItems(true, true)).indexOf("t:b") >= 0, true, "paused from the notification: kept");
		const st = JSON.parse(R3.store["mes-timer:v1"]); st.timers[1].st = "idle"; R3.store["mes-timer:v1"] = JSON.stringify(st);
		eq(keys(R3.N.runningItems(true, true)).indexOf("t:b"), -1, "reset in the app: removed");
		st.timers[1].st = "pause"; R3.store["mes-timer:v1"] = JSON.stringify(st);
		eq(keys(R3.N.runningItems(true, true)).indexOf("t:b"), -1, "paused again in the app: not kept any more");
	});
})().then(() => { console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(f ? 1 : 0); });
