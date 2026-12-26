// node tool_apps_src/basketball-tests.js   (physics, scoring, run codes, computer levels, Hive format)
"use strict";
const fs = require("fs"), path = require("path"), B = require("./basketball/lib.js"); let n = 0, f = 0;
function ok(c, m) { n++; if (!c) { f++; console.log("FAIL", m); } } function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + ": " + JSON.stringify(a) + " != " + JSON.stringify(b)); }
ok(fs.readFileSync(path.join(__dirname, "basketball/lib.js")).equals(fs.readFileSync(path.join(__dirname, "../mes.fm/api/_basketball-lib.js"))), "api copy of lib.js is identical");
ok(!/Math\.(sin|cos|tan|atan2?|exp|log|pow|hypot|cbrt)\b|\*\*/.test(fs.readFileSync(path.join(__dirname, "basketball/lib.js"), "utf8")), "no functions that differ between browsers");
const P = B.ROUNDS.P, q = B.perfect(P, 0);
{ const r = B.sim(P, B.make(0, q.p + 2, 0)); ok(r.in > 0.7 && r.in < 0.95 && r.swish, "the perfect shot is a swish"); eq(r.path.length, 3 * (Math.round(B.SIM * 240) + 1), "whole path");
  let low = 9, hi = 0, out = 0; for (let i = 0; i < r.path.length; i += 3) { low = Math.min(low, r.path[i + 1]); hi = Math.max(hi, r.path[i + 1]); if (Math.abs(r.path[i]) > B.HALF) out++; } ok(low > 0.7 && hi < 2.9 && !out, "stays in the machine");
  ok(r.path[r.path.length - 1] < 1.2, "rolls back down"); }
eq(B.sim(P, B.make(0, 60, 0)).in, 0, "too short"); eq(B.sim(P, B.make(0, q.p, 160)).in, 0, "wide"); eq(B.sim(P, B.make(0, 400, 0), true).swish, false, "too hard is no swish");
{ let bank = 0, rim = 0; for (let d = -60; d < 90; d++) { const r = B.sim(P, B.make(0, q.p + d, 0), true); if (r.in && r.board) bank++; if (r.in && r.rim) rim++; } ok(bank > 3 && rim > 3, "bank shots and rim rolls exist " + bank + " " + rim); }
{ let same = true; for (let i = 0; i < 60; i++) { const s = B.make(i * 71, 120 + i * 4, i * 3 - 90), a = B.sim(B.ROUNDS.A5, s), b = B.sim(B.ROUNDS.A5, s, true); if (a.in !== b.in || a.swish !== b.swish) same = false; } ok(same, "with and without the path the result is the same"); }
for (const v of ["A2", "A3", "A4", "A5", "B", "Q"]) { const c = B.ROUNDS[v]; let mx = 0, jump = 0, last = B.hoopX(c, 20); for (let t = 20; t < 44; t += 0.01) { const x = B.hoopX(c, t); mx = Math.max(mx, Math.abs(x)); jump = Math.max(jump, Math.abs(x - last)); last = x; } ok(Math.abs(mx - c.amp) < 0.004 && jump < 0.02, v + " hoop moves smoothly"); ok(c.amp + B.RIM.r + 0.1 < B.HALF && c.amp + B.BOARD.w / 2 <= B.HALF, v + " hoop stays inside"); let good = 0; for (let t = 0; t < 3900; t += 130) { const p = B.perfect(c, t); if (B.sim(c, B.make(t, p.p + 2, p.s), true).in) good++; } eq(good, 30, v + " perfect shots go in"); }
eq(B.hoopX(B.ROUNDS.B, 21), 0, "battle: still at first");
/* rules */
const S = (t, p) => ({ t, p: p === undefined ? q.p + 2 : p, s: 0 });
ok(B.valid("P", [S(0), S(25), S(50), S(75), S(100)]), "five balls"); ok(!B.valid("P", [S(0), S(20)]), "too quick"); ok(!B.valid("P", [S(0), S(25), S(50), S(75), S(100), S(125)]), "a sixth ball is not there yet"); ok(B.valid("P", [S(0), S(25), S(50), S(75), S(100), S(200)]), "the first ball is back after 2 s");
ok(!B.valid("B", [S(4500)]), "after the buzzer"); ok(!B.valid("B", [{ t: 1.5, p: 2, s: 0 }]) && !B.valid("B", [{ t: 1, p: 401, s: 0 }]) && !B.valid("B", [{ t: 1, p: 1, s: -201 }]) && !B.valid("X", []) && !B.valid("B", [null]), "bad shots"); eq(B.run("B", [S(10), S(12)]), null, "bad run");
eq([B.ballsLeft([], 0), B.ballsLeft([S(0), S(25)], 30), B.ballsLeft([S(0), S(25)], 210)], [5, 3, 4], "balls left");
{ const I = { in: 1 }, O = { in: 0 }; let r = B.score("B", [S(0), S(100), S(200), S(300), S(400), S(500)], [I, I, I, I, O, I]); eq([r.pts, r.made, r.n, r.best, r.streak, r.ev], [2 + 2 + 3 + 3 + 0 + 2, 5, 6, 4, 1, [2, 2, 3, 3, 0, 2]], "points and streak");
  r = B.score("B", [S(3499), S(3500), S(4499)], [I, I, I]); eq(r.ev, [2, 3, 4], "three points in the last ten seconds"); r = B.score("B", [S(0), S(100)], [null, I]); eq([r.pts, r.n, r.ev], [2, 1, [null, 2]], "undecided shot"); }
/* codes */
{ const s = [B.make(0, 0, -200), B.make(4499, 400, 200), B.make(123, 201, 7)]; eq(B.dec(B.enc(s)), s, "code there and back"); eq(B.enc(s).length, 21, "7 characters a shot"); eq([B.dec("123"), B.dec("ABCDEFG"), B.dec(5), B.dec("")], [null, null, null, []], "bad codes"); }
/* the computer */
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
{ const avg = {}; for (const k in B.LEVELS) { let sum = 0; for (let i = 0; i < 14; i++) { const s = [], r = rng(i * 77 + 5); for (;;) { const x = B.cpu(B.ROUNDS.B, k, s, 0, r); if (x.t >= 4500) break; s.push(x); } const g = B.run("B", s); if (!g) { ok(false, k + " throws a valid run"); break; } sum += g.pts; } avg[k] = Math.round(sum / 14); } console.log("battle points of the computer:", JSON.stringify(avg)); ok(avg.easy < avg.medium - 8 && avg.medium < avg.hard - 8 && avg.hard < avg.pro - 8, "levels get better"); ok(avg.easy > 8 && avg.easy < 40, "easy can be beaten"); }
/* aiming help */
{ const s = B.make(0, q.p + 24, 18), a = B.assist(P, s, 0.8), z = B.assist(P, s, 0); ok(Math.abs(a.p - q.p - 2) < 8 && Math.abs(a.s) < 6, "help pulls a near miss in"); eq(z, s, "no help"); const far = B.make(0, q.p + 150, 120); eq(B.assist(P, far, 1), far, "a wild throw stays wild"); }
{ const w = B.swipe(0.5, 270, 0, 0); ok(Math.abs(w.p - q.p) < 12, "an ordinary swipe is about right " + w.p); ok(B.swipe(0.5, 120, 0).p > w.p + 60 && B.swipe(0.3, 400, 0).p < w.p - 40, "faster = further"); ok(B.swipe(0.5, 270, 0.3).s > 30, "to the right"); }
/* Hive */
{ const H = B.hive, s = [S(0), S(100), S(200)], r = B.enc(s), o = { a: "run", g: "abcd2345", v: "B", r, p: 7 }; eq(H.clean(o), o, "clean"); eq(H.check(o).pts, 7, "replays"); eq(H.check(Object.assign({}, o, { p: 8 })), null, "wrong points"); eq(H.check(Object.assign({}, o, { r: "" })), null, "empty run");
  eq([H.clean(Object.assign({}, o, { to: "<b>" })), H.clean(Object.assign({}, o, { h: "mes" })), H.clean(Object.assign({}, o, { v: "A1" })), H.clean(Object.assign({}, o, { g: "x" }))], [null, null, null, null], "bad operations"); ok(H.clean(Object.assign({}, o, { h: "mes", c: "zzzz2222" })).h === "mes", "answer");
  const e = (id, au, j) => [1, { trx_id: "t", timestamp: "2026-12-26T00:00:00", op: ["custom_json", { id, required_auths: [], required_posting_auths: au, json: JSON.stringify(j) }] }]; eq(H.parse([e("mes_bball", ["mes"], o), e("other", ["mes"], o), e("mes_bball", ["bob"], o), e("mes_bball", ["mes"], { a: "x" }), [2, { op: ["vote", {}] }]], "mes").length, 1, "history"); ok(H.GID_RE.test(H.newGid()), "gid"); ok(JSON.stringify({ r: B.enc(new Array(112).fill(S(1))) }).length < 2000, "fits in one operation"); }
console.log(n - f + " passed, " + f + " failed"); process.exit(f ? 1 : 0);
