/* Programs that go on in the menu bar (Mac) or the tray (Windows) after their window is closed ("tray" in app.json; first: MES Timer).
 * The pure parts of tray.js. The page tells what is going on:
 *   { items: [{ key, label, kind, time, state: run|pause|done|idle, pct, acts: [[act, text]] }], title, ring: [{ type, id, msg }], run, alarm } */
"use strict";
const short = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trim() + "…" : s; };
const live = st => ((st && st.items) || []).filter(i => i.state !== "idle"), near = st => live(st).filter(i => !i.far);   /* far: an alarm of tomorrow: in the menu only */

/* the words beside the icon in the Mac's menu bar */
function title(st, mode) {
	if (!st) return ""; if (st.ring && st.ring.length) return "⏰ " + short(st.ring[0].msg, 28); if (mode === "icon") return "";
	if (mode === "all") { const l = near(st).filter(i => i.state === "run"); if (l.length > 1) return l.slice(0, 3).map(i => i.time).join("  ·  ") + (l.length > 3 ? "  +" + (l.length - 3) : ""); }
	return short(st.title, 30);
}
/* the window's own title: what the Dock (Mac) and the taskbar (Windows) say about it, also while it is minimized */
function winTitle(st, name) { const t = st && st.ring && st.ring.length ? "⏰ " + short(st.ring[0].msg, 40) : st && st.title ? short(st.title, 60) : ""; return t ? t + " – " + name : name; }
/* the few letters on the Dock icon: "4:32", "1h 05"; "!" when it rings */
function dock(st) {
	if (!st) return ""; if (st.ring && st.ring.length) return "!"; const m = /^(?:(\d+)d )?(?:(\d+):)?(\d+):(\d+)/.exec(st.title || ""); if (!m) return "";
	return m[1] && +m[1] ? +m[1] + "d " + +(m[2] || 0) + "h" : m[2] && +m[2] ? +m[2] + "h " + m[3] : +m[3] + ":" + m[4];
}
/* the text under the mouse (Windows shows 127 letters at most) */
function tooltip(st, name) {
	const l = st && st.ring && st.ring.length ? st.ring.map(r => "⏰ " + short(r.msg, 40)) : live(st).map(i => short(i.label, 24) + "  " + i.time + (i.state === "pause" ? " (paused)" : "")); let t = name, i = 0;
	for (; i < l.length && t.length + l[i].length < 118; i++) t += "\n" + l[i]; if (i < l.length) t += "\n+" + (l.length - i); return t;
}
const QUICK = [1, 2, 3, 5, 10, 15, 20, 25, 30, 45, 60, 90], minutes = n => n < 60 ? n + (n === 1 ? " Minute" : " Minutes") : n === 60 ? "1 Hour" : "1½ Hours";
/* the menu under the icon: [{ label, act?, items?, check?, off? } | "-"]; act = what run() in tray.js gets */
function menu(st, o) {
	const m = [], ring = (st && st.ring) || [], l = live(st);
	if (ring.length) {
		m.push({ label: "⏰ " + short(ring.map(r => r.msg).join(", "), 50), off: true }, { label: "Stop", act: "ring:stop" });
		if (ring.some(r => r.type === "a")) m.push({ label: "Snooze 5 Minutes", act: "ring:snooze5" }, { label: "Snooze 10 Minutes", act: "ring:snooze10" });
		if (ring.some(r => r.type === "t")) m.push({ label: "1 More Minute", act: "ring:add1" }, { label: "5 More Minutes", act: "ring:add5" });
		m.push("-");
	}
	l.slice(0, 12).forEach(i => m.push({ label: short(i.label, 32) + "   " + i.time + (i.state === "pause" ? "   (paused)" : ""), items: (i.acts || []).map(a => ({ label: a[1], act: "item:" + a[0] + ":" + i.key })) }));
	if (l.length) m.push("-");
	if (o.timers !== false) m.push({ label: "New Timer", items: QUICK.map(n => ({ label: minutes(n), act: "new:" + n })) });
	((st && st.menu) || o.more || []).forEach(x => m.push(x));   /* st.menu: lines that change with what is going on (MES Screen Recorder) */
	m.push("-", { label: "Open " + o.name, act: "open" }, ...(o.small === false ? [] : [{ label: "Small Window on Top", act: "mini", check: !!o.mini }]), "-", { label: "Quit " + o.name, act: "quit" });
	return m;
}
/* asked before quitting while something would still ring; null = nothing to ask */
function quitQuestion(st, name, mac, own) {   /* own = { message, detail } of a program that is not about timers ("tray": {"quit"} in app.json) */
	if (!st || (!st.run && !st.alarm)) return null; const keep = "Keep Running in the " + (mac ? "Menu Bar" : "Tray"); if (own) return { message: own.message, detail: own.detail, buttons: [keep, "Quit"], defaultId: 0, cancelId: 0 };
	const what = [st.run ? "A timer is running" : "", st.alarm ? (st.run ? "an alarm is set" : "An alarm is set") : ""].filter(Boolean).join(" and ");
	return { message: what + ". Quit anyway?", detail: "Nothing can ring while " + name + " is not running. Running timers go on by the clock, and what ends in the meantime is listed when you open it again.\n\nTo keep them ringing, let it run in the " + (mac ? "menu bar" : "tray") + " instead.",
		buttons: [keep, "Quit"], defaultId: 0, cancelId: 0 };
}
const OPTS = { keep: true, ringWin: true, bar: "next", dock: "away", awakeRun: true, awakeAlarm: false };
function opts(o) { const r = Object.assign({}, OPTS); Object.keys(OPTS).forEach(k => { if (o && typeof o[k] === typeof OPTS[k]) r[k] = o[k]; }); if (!["next", "all", "icon"].includes(r.bar)) r.bar = "next"; if (!["away", "always", "off"].includes(r.dock)) r.dock = "away"; return r; }
const awake = (st, o) => !!st && ((o.awakeRun && !!st.run) || (o.awakeAlarm && !!st.alarm));
/* what the small window lists, and where it goes: as many lines as there are timers, each as high as the person made them */
const rows = st => Math.max(1, Math.min(6, ((st && st.ring) || []).length ? 1 : near(st).length)), STRIP = 24;
function miniBounds(b, n, area) {
	const w = Math.max(150, Math.min(900, (b && b.w) || 250)), rh = Math.max(40, Math.min(400, (b && b.rh) || 66)), h = Math.min(area.height, Math.round(STRIP + rh * n)); let x = b && Number.isFinite(b.x) ? b.x : area.x + area.width - w - 16, y = b && Number.isFinite(b.y) ? b.y : area.y + 16;
	x = Math.max(area.x, Math.min(area.x + area.width - w, x)); y = Math.max(area.y, Math.min(area.y + area.height - h, y)); return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: h };
}
module.exports = { winTitle, dock, title, tooltip, menu, quitQuestion, opts, awake, rows, miniBounds, live, near, short, STRIP };
