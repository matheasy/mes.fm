/* MES Screenshot desktop: pure helpers (no Electron), tested by test/core-tests.js */
"use strict";

const IS_MAC = process.platform === "darwin";

/* default global shortcuts: Ctrl+Alt on Windows, Cmd+Option on a Mac (none of them are taken by the system) */
const HOTKEYS = {
	area: "CommandOrControl+Alt+A",
	screen: "CommandOrControl+Alt+S",
	window: "CommandOrControl+Alt+W",
	repeat: "CommandOrControl+Alt+R",
	show: "CommandOrControl+Alt+M"
};
/* On a Mac the area shortcut is Cmd+Shift+S (owner, 2026-12-20): the same keys as Windows' own Win+Shift+S on a PC keyboard,
   and easier than Cmd+Option. Windows keeps Ctrl+Alt+A (Win+Shift+S belongs to Windows' Snipping Tool there). */
const MAC_AREA = "CommandOrControl+Shift+S", OLD_AREA = "CommandOrControl+Alt+A";
function hotkeyDefaults(mac) { mac = mac == null ? IS_MAC : mac; return Object.assign({}, HOTKEYS, mac ? { area: MAC_AREA } : {}); }
const HOTKEY_NAMES = { area: "Drag over an area", screen: "Whole screen", window: "Pick a window", repeat: "Same area again", show: "Show MES Screenshot" };

function defaults(pictures, mac) {
	return {
		v: 2,
		hotkeys: hotkeyDefaults(mac),
		saveDir: pictures ? joinPath(pictures, "MES Screenshots") : "",
		askSave: true,        /* Save asks where to put the file (off: straight into saveDir) */
		askDir: "",           /* the folder picked last in that window */
		autoSave: false,      /* write every capture into saveDir */
		autoCopy: true,       /* put every capture on the clipboard */
		openEditor: true,     /* show the editor after a capture (else only a notice) */
		fmt: "png",           /* png | jpg | webp for auto-save */
		sound: true,
		hideSelf: true,       /* the buttons in the window hide it first; the shortcuts and the menu bar take the screen as it is, this window included */
		loginStart: false,
		lastArea: null,       /* {display, x, y, w, h} in display points, for "same area again" */
		dirBookmark: ""       /* Mac App Store build: security-scoped bookmark of a saveDir outside ~/Pictures */
	};
}
function joinPath(a, b) { return a.replace(/[\\/]+$/, "") + (a.indexOf("\\") >= 0 && a.indexOf("/") < 0 ? "\\" : "/") + b; }

/* merge saved settings over the defaults: unknown keys dropped, wrong types fall back */
function merge(saved, pictures, mac) {
	mac = mac == null ? IS_MAC : mac;
	const d = defaults(pictures, mac), out = Object.assign({}, d);
	if (!saved || typeof saved !== "object") return out;
	/* settings from v1 on a Mac that still had the old area default move to the new one */
	if (mac && !(saved.v >= 2) && saved.hotkeys && saved.hotkeys.area === OLD_AREA) saved = Object.assign({}, saved, { hotkeys: Object.assign({}, saved.hotkeys, { area: MAC_AREA }) });
	for (const k of Object.keys(d)) {
		if (!(k in saved)) continue;
		if (k === "hotkeys") { out.hotkeys = Object.assign({}, d.hotkeys); for (const h of Object.keys(d.hotkeys)) if (typeof (saved.hotkeys || {})[h] === "string") out.hotkeys[h] = saved.hotkeys[h]; continue; }
		if (k === "lastArea") { out.lastArea = validArea(saved.lastArea) ? saved.lastArea : null; continue; }
		if (k === "fmt") { out.fmt = ["png", "jpg", "webp"].indexOf(saved.fmt) >= 0 ? saved.fmt : "png"; continue; }
		if (typeof saved[k] === typeof d[k]) out[k] = saved[k];
	}
	return out;
}
function validArea(a) { return !!a && typeof a === "object" && ["x", "y", "w", "h"].every(k => typeof a[k] === "number" && isFinite(a[k])) && a.w >= 2 && a.h >= 2; }

/* a key combo typed in the settings window (KeyboardEvent fields) -> Electron accelerator, or "" if not usable */
function accelFromKey(e) {
	const k = e.key;
	if (!k || ["Control", "Shift", "Alt", "Meta", "OS"].indexOf(k) >= 0) return "";
	const mods = [];
	if (e.metaKey && e.ctrlKey) { mods.push("Command", "Control"); } else if (e.metaKey || e.ctrlKey) mods.push("CommandOrControl");
	if (e.altKey) mods.push("Alt");
	if (e.shiftKey) mods.push("Shift");
	let key = null;
	if (/^Key[A-Z]$/.test(e.code || "")) key = e.code.slice(3);
	else if (/^Digit[0-9]$/.test(e.code || "")) key = e.code.slice(5);
	else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) key = k;
	else if (k === "PrintScreen") key = "PrintScreen";
	else if (/^Arrow(Up|Down|Left|Right)$/.test(k)) key = k.slice(5);
	else if (k === " ") key = "Space";
	if (!key) return "";
	/* a plain letter / digit would block typing everywhere: needs a modifier (F keys / PrintScreen may stand alone) */
	if (!mods.length && !/^(F\d+|PrintScreen)$/.test(key)) return "";
	if (mods.length === 1 && mods[0] === "Shift" && !/^(F\d+|PrintScreen)$/.test(key)) return "";
	return mods.concat(key).join("+");
}
/* how a shortcut is shown to people (Cmd / Option on a Mac) */
function accelLabel(a, mac) {
	if (!a) return "none";
	mac = mac == null ? IS_MAC : mac;
	return a.split("+").map(p => p === "CommandOrControl" ? (mac ? "Cmd" : "Ctrl") : p === "Command" ? "Cmd" : p === "Control" ? "Ctrl" : p === "Alt" ? (mac ? "Option" : "Alt") : p).join("+");
}

/* file name for a capture taken at date d */
function fileStamp(d) {
	const p = n => String(n).padStart(2, "0");
	return "Screenshot " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " at " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds());
}
function safeName(n) { n = String(n || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[\s.]+|[\s.]+$/g, ""); return n.slice(0, 180) || "Screenshot"; }
/* name.ext that is not in `taken` (array or Set of names, compared without case): "name (2).ext", ... */
function uniqueName(name, taken) {
	const has = Array.isArray(taken) ? new Set(taken.map(t => t.toLowerCase())) : new Set([...(taken || [])].map(t => t.toLowerCase()));
	if (!has.has(name.toLowerCase())) return name;
	const m = /^(.*?)(\.[^.]+)?$/.exec(name), base = m[1], ext = m[2] || "";
	for (let i = 2; i < 10000; i++) { const t = base + " (" + i + ")" + ext; if (!has.has(t.toLowerCase())) return t; }
	return base + " " + Date.now() + ext;
}

/* a selection in display points -> pixels of that display's captured image (which is scaleFactor x bigger, or what the capture really gave) */
function toPixels(r, disp, imgW, imgH) {
	const kx = imgW / disp.w, ky = imgH / disp.h;
	let x = Math.round(r.x * kx), y = Math.round(r.y * ky), w = Math.round(r.w * kx), h = Math.round(r.h * ky);
	x = Math.max(0, Math.min(x, imgW - 1)); y = Math.max(0, Math.min(y, imgH - 1));
	w = Math.max(1, Math.min(w, imgW - x)); h = Math.max(1, Math.min(h, imgH - y));
	return { x, y, width: w, height: h };
}
/* size of a pin window: the picture at its real size in points, but never more than 70% of the display */
function pinSize(imgW, imgH, scale, workW, workH) {
	let w = imgW / (scale || 1), h = imgH / (scale || 1);
	const k = Math.min(1, (workW * 0.7) / w, (workH * 0.7) / h);
	w = Math.max(80, Math.round(w * k)); h = Math.max(60, Math.round(h * k));
	return { w, h, k };
}
/* which display a point is on (falls back to the nearest) */
function displayAt(displays, x, y) {
	let best = null, bd = Infinity;
	for (const d of displays) {
		const b = d.bounds;
		if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) return d;
		const dx = Math.max(b.x - x, 0, x - (b.x + b.width)), dy = Math.max(b.y - y, 0, y - (b.y + b.height)), dd = dx * dx + dy * dy;
		if (dd < bd) { bd = dd; best = d; }
	}
	return best;
}
function mimeFor(fmt) { return fmt === "jpg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png"; }

module.exports = { HOTKEYS, hotkeyDefaults, HOTKEY_NAMES, defaults, merge, validArea, accelFromKey, accelLabel, fileStamp, safeName, uniqueName, toPixels, pinSize, displayAt, mimeFor, joinPath };
