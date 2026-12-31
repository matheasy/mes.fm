/* MES Avatar, the page (mes.fm/avatar and the phone app). Drawing: /main_js/avatar-kit.js (MESAvatar) and scene.js (MESAvatarScene); words, photo,
   village model, backup: lib.js (MESAvatarLib). Everything is kept in localStorage: mes-avatar:v1 (people, shared with other mes.fm games),
   mes-avatar:friends, mes-avatar:village, mes-avatar:ui. window.MESAvatarApp = {speak, save, share, openFile} is filled in by the phone app. */
(function () {
	"use strict";
	var A = window.MESAvatar, L = window.MESAvatarLib, S = window.MESAvatarScene, root = document.getElementById("av"); if (!A || !L || !S || !root) return;
	var $ = function (id) { return document.getElementById(id); }, APP = window.MESAvatarApp || null, IMG = "/avatar/img/";
	var app = $("av-app"), stage = $("av-stage"), cv = $("av-cv"), panel = $("av-panel"), ov = $("av-ov"), acts = $("av-acts"), grid = $("av-grid"), tip = $("av-tip"), vtools = $("av-vtools"), zoom = $("av-zoom"), split = $("av-split");
	var calm = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches, C = cv.getContext("2d");
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (tag === "button") e.type = "button"; return e; }
	function btn(label, fn, cls, title) { var b = el("button", "av-b" + (cls ? " " + cls : ""), label); if (title) b.title = title; b.addEventListener("click", fn); return b; }
	function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return v === undefined ? null : false; } }
	var tipT = 0; function say(t, ms) { tip.textContent = t; tip.classList.toggle("is-top", !ov.hidden); tip.classList.toggle("is-vil", ui.tab === "village"); tip.style.top = ui.tab === "village" && ov.hidden ? (vtools.hidden ? 10 : vtools.offsetTop + vtools.offsetHeight + 6) + "px" : ""; tip.hidden = false; clearTimeout(tipT); tipT = setTimeout(function () { tip.hidden = true; }, ms || 2600); }
	// requestAnimationFrame sleeps in a hidden tab; the page must still be right when it comes back
	function frame(fn) { if (document.hidden) setTimeout(fn, 30); else requestAnimationFrame(fn); }

	/* ================= the people ================= */
	var store = A.store(), friends = (ls("mes-avatar:friends") || []).map(function (f) { var av = f && A.decode(f.code); return av ? { id: f.id, t: f.t, av: av } : null; }).filter(Boolean), ui = Object.assign({ tab: "make", cat: "hair", zoom: "auto" }, ls("mes-avatar:ui") || {});
	store.list = store.list.filter(function (x) { return x && x.id && x.av; }); store.list.forEach(function (x) { x.av = A.normalize(x.av); });
	function cur() { var i; for (i = 0; i < store.list.length; i++) if (store.list[i].id === store.cur) return store.list[i]; return store.list[0] || null; }
	var av = cur() ? cur().av : null, undo = [], redo = [], saveT = 0, full = false;
	function newId() { return "p" + Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36); }
	function keep() { clearTimeout(saveT); saveT = 0; if (!A.putStore(store) && !full) { full = true; say("This browser's storage is full: save a copy with Save / cloud.", 6000); } cloudChanged(); }
	function keepSoon() { clearTimeout(saveT); saveT = setTimeout(keep, 350); }
	window.addEventListener("pagehide", function () { if (saveT) keep(); keepVillage(true); });
	document.addEventListener("visibilitychange", function () { if (document.hidden) { if (saveT) keep(); keepVillage(true); } else drawSoon(); });
	window.addEventListener("storage", function (e) { if (e.key === A.KEY) { store = A.store(); av = cur() ? cur().av : null; paintAll(); } });
	function keepFriends() { ls("mes-avatar:friends", friends.map(function (f) { return { id: f.id, t: f.t, code: A.encode(f.av) }; })); cloudChanged(); }
	function keepUi() { ls("mes-avatar:ui", ui); }
	function setAv(n, o) {      // every change of the person goes through here
		o = o || {}; if (!cur()) return addPerson(n); if (!o.quiet) { undo.push(JSON.stringify(av)); if (undo.length > 120) undo.shift(); redo = []; }
		av = A.normalize(n); var c = cur(); c.av = av; c.t = Date.now(); keepSoon(); bounce(); wake(); drawSoon(); paintActs(); if (!o.nopanel) paintPanel(o.soft);
	}
	function change(k, v, soft) { var n = Object.assign({}, av); n[k] = v; follow(n, k, v); setAv(n, { soft: soft !== false }); }
	// parts that hide one another: choosing one makes room for it
	function follow(n, k, v) {
		if (k === "top") { n.jersey = "none"; n.dress = "none"; } if (k === "print" || k === "topP" || k === "topC" || k === "topC2") { n.dress = "none"; if (k !== "topC2") n.jersey = "none"; if (k === "print" && v !== "none" && n.topP !== "plain") n.topP = "plain"; }
		if (k === "jersey" && v !== "none") { n.dress = "none"; n.jacket = "none"; } if (k === "num") n.dress = "none"; if (k === "dress" && v !== "none") { n.jersey = "none"; n.jacket = "none"; } if (k === "bottom" || k === "botC" || k === "botP") n.dress = "none";
		if (k === "hairC") { if (n.hairC2 === av.hairC) n.hairC2 = v; if (n.browC === av.browC && av.browC === A.util.mix(av.hairC, "#000000", .25)) n.browC = A.util.mix(v, "#000000", .25); if (n.beardC === av.hairC) n.beardC = v; }
		if (k === "lipC" && n.lipst === "none") n.lipst = "matte"; if (k === "shadowC" && n.shadow === "none") n.shadow = "soft"; if (k === "bgC" && n.bg === "none") n.bg = "colour";
		if (k === "g") { var o = L.starter(v, n.age), was = L.starter(v === "m" ? "f" : "m", n.age); ["hair", "topC", "print", "beard", "shoeC2", "bgC", "bgC2", "top", "bottom", "botC", "jackC"].forEach(function (x) { if (n[x] === was[x]) n[x] = o[x]; }); }
	}
	function addPerson(n, o) { var it = { id: newId(), t: Date.now(), av: A.normalize(n) }; if (!it.av.name) it.av.name = L.nickname(); store.list.unshift(it); store.cur = it.id; av = it.av; undo = []; redo = []; keep(); paintAll(); if (!(o && o.quiet)) say(it.av.name + " is here! Everything you change is saved by itself."); return it; }
	function choose(id) { store.cur = id; av = cur().av; undo = []; redo = []; keep(); paintAll(); }
	function goBack(from, to) { if (!from.length) return; to.push(JSON.stringify(av)); var n = JSON.parse(from.pop()); av = A.normalize(n); cur().av = av; cur().t = Date.now(); keepSoon(); drawSoon(); paintActs(); paintPanel(true); }

	/* ================= what can be chosen ================= */
	var PAL = { "": L.CLOTH, skin: L.SKIN, hair: L.HAIR, eye: L.EYE, make: L.MAKE, metal: L.METAL };
	// a part: [field, name, colours: [[field, name, palette]...]]
	var CATS = [
		{ id: "person", n: "Person", v: "full", p: [["g", "Girl or boy"], ["age", "Age"], ["body", "Build"], ["pose", "Pose"]] },
		{ id: "face", n: "Face", v: "face", p: [["skin", "Skin", [["skin", "Skin colour", "skin"]]], ["face", "Face shape", [["skin", "Skin", "skin"]]], ["nose", "Nose", [["skin", "Skin", "skin"]]], ["mark", "Freckles & face paint"]] },
		{ id: "hair", n: "Hair", v: "bust", p: [["hair", "Hair", [["hairC", "Hair colour", "hair"], ["hairC2", "Tips and streaks", "hair"]]], ["fringe", "Fringe", [["hairC", "Hair colour", "hair"]]]] },
		{ id: "eyes", n: "Eyes", v: "face", p: [["eyes", "Eyes", [["eyeC", "Eye colour", "eye"]]], ["brows", "Eyebrows", [["browC", "Eyebrow colour", "hair"]]], ["lash", "Lashes"]] },
		{ id: "lips", n: "Lips", v: "face", p: [["lips", "Mouth", [["lipC", "Lipstick colour", "make"]]], ["lipst", "Lipstick", [["lipC", "Lipstick colour", "make"]]]] },
		{ id: "makeup", n: "Make-up", v: "face", p: [["shadow", "Eye make-up", [["shadowC", "Colour", "make"]]], ["blush", "Blush", [["blushC", "Colour", "make"]]], ["lipst", "Lipstick", [["lipC", "Colour", "make"]]], ["mark", "Face paint"]] },
		{ id: "beard", n: "Beard", v: "face", p: [["beard", "Beard and moustache", [["beardC", "Colour", "hair"]]]] },
		{ id: "glasses", n: "Glasses", v: "face", p: [["glasses", "Glasses", [["glasC", "Frame", "metal"], ["lensC", "Lenses (sunglasses)", ""]]]] },
		{ id: "hats", n: "Hats", v: "bust", p: [["hat", "Hats and hair things", [["hatC", "Colour", ""], ["hatC2", "Second colour", ""]]]] },
		{ id: "jewels", n: "Jewellery", v: "full", p: [["neck", "Necklaces & scarves", [["neckC", "Colour", "metal"]]], ["ear", "Earrings", [["earC", "Colour", "metal"]]], ["wrist", "Bracelets & watches", [["wristC", "Colour", "metal"]]]] },
		{ id: "gems", n: "Gems", v: "full", tool: "gems" },
		{ id: "bg", n: "Backdrop", v: "full", p: [["bg", "Backdrop", [["bgC", "Colour", ""], ["bgC2", "Second colour", ""]]]] },
		{ id: "tops", n: "Tops", v: "full", p: [["top", "Tops", [["topC", "Colour", ""], ["topC2", "Second colour", ""]]], ["topP", "Pattern", [["topC", "Colour", ""], ["topC2", "Pattern colour", ""]]], ["print", "Picture on it", [["topC", "Colour", ""], ["topC2", "Picture colour", ""]]]] },
		{ id: "jackets", n: "Jackets", v: "full", p: [["jacket", "Jackets and coats", [["jackC", "Colour", ""], ["jackC2", "Second colour", ""]]]] },
		{ id: "jerseys", n: "Team shirts", v: "full", p: [["jersey", "Team shirts"]] },
		{ id: "dresses", n: "Dresses", v: "full", p: [["dress", "Dresses & all-in-ones", [["dressC", "Colour", ""], ["dressC2", "Second colour", ""]]], ["dressP", "Pattern", [["dressC", "Colour", ""], ["dressC2", "Pattern colour", ""]]]] },
		{ id: "bottoms", n: "Bottoms", v: "full", p: [["bottom", "Trousers, shorts, skirts", [["botC", "Colour", ""], ["botC2", "Second colour", ""]]], ["botP", "Pattern", [["botC", "Colour", ""], ["botC2", "Pattern colour", ""]]]] },
		{ id: "shoes", n: "Shoes", v: "full", p: [["shoes", "Shoes", [["shoeC", "Colour", ""], ["shoeC2", "Second colour", ""]]], ["socks", "Socks", [["sockC", "Colour", ""]]]] },
		{ id: "bags", n: "Bags", v: "full", p: [["bag", "Bags", [["bagC", "Colour", ""], ["bagC2", "Second colour", ""]]]] },
		{ id: "bottles", n: "Bottles", v: "full", p: [["bottle", "Bottles and drinks", [["botlC", "Colour", ""], ["botlC2", "Second colour", ""]]]] },
		{ id: "clickers", n: "Clickers", v: "full", p: [["click", "Clickers and keychains", [["clickC", "Colour", ""], ["clickC2", "Second colour", ""]]]] },
		{ id: "extras", n: "Extras", v: "full", p: [["extra", "Things to hold and wear", [["extraC", "Colour", ""]]]] },
		{ id: "pets", n: "Pets", v: "full", p: [["pet", "Pets", [["petC", "Colour", ""], ["petC2", "Second colour", ""]]]] },
		{ id: "cars", n: "Cars", v: "full", p: [["car", "Cars and bikes", [["carC", "Colour", ""], ["carC2", "Second colour", ""]]]] }];
	// a short list first; "More" shows every part, and a part opened by tapping the person shows up by itself
	var FEW = ["person", "face", "hair", "eyes", "lips", "hats", "tops", "dresses", "bottoms", "shoes", "pets"]; function shown(c) { return !!ui.all || FEW.indexOf(c.id) >= 0 || c.id === ui.cat; }
	function cat() { return CATS.filter(function (c) { return c.id === ui.cat; })[0] || CATS[2]; }
	var partOf = {}; function part() { var c = cat(); if (!c.p) return null; return c.p.filter(function (p) { return p[0] === partOf[c.id]; })[0] || c.p[0]; }
	function optsOf(k) { if (k === "age") return A.options.age.slice(-1).concat(A.options.age.slice(0, -1)); return k === "skin" ? [] : A.options[k === "topP" || k === "dressP" || k === "botP" ? "pat" : k]; }
	var find = {}, sport = ui.sport || "Countries";

	/* ================= the stage ================= */
	var flKey = "", W = 0, H = 0, D = 1, need = false, bump = 0, blink = false, V = null, gem = Object.assign({ t: "round", c: "#ff5d8f", s: 6, mode: "add", mirror: false }, ui.gem || {});
	var look = { z: 1, x: 0, y: 0 }, hand = null, lookCrop = "", vz = 1, vPY = 0;      // the close-up of the person; vz, vPY = the same for the village
	function handOn() { return look.z > 1 && ui.tab === "make" && (hand === null ? ui.cat !== "gems" : hand); }
	function drawSoon() { if (need) return; need = true; frame(function () { need = false; draw(); }); }
	function size() {
		var r = stage.getBoundingClientRect(); W = Math.max(50, r.width); H = Math.max(50, r.height); D = Math.min(3, window.devicePixelRatio || 1); var w = Math.round(W * D), h = Math.round(H * D); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
		var narrow = W < 620 && ui.tab === "make"; stage.classList.toggle("is-narrow", narrow); stage.classList.toggle("is-make", ui.tab === "make"); stage.classList.toggle("is-short", H < 400); var old = panel.dataset.narrow === "1"; panel.dataset.narrow = narrow ? "1" : "";
		var cs = Math.max(46, Math.min(88, (H - 40) / 6 - 16, W / 9.5)); stage.style.setProperty("--av-cs", cs + "px"); stage.style.setProperty("--av-al", narrow ? "6px" : Math.max(cs * 2 + 34, W * .24) + "px"); if (W + "x" + H + narrow + ui.tab !== flKey) { flKey = W + "x" + H + narrow + ui.tab; look = L.lookClamp(look, W, H); $("av-top").style.maxWidth = (narrow ? W - (H < 400 ? 98 : 58) : Math.max(250, W - cs * 4 - 146)) + "px"; layFloats(); }
		if (narrow !== old && ui.tab === "make") paintPanel();
	}
	function crop() { if (ui.zoom !== "auto") return ui.zoom; return cat().v; }
	function drawDoll() {
		var c = crop(), a = av, narrow = stage.classList.contains("is-narrow"), room = narrow ? W - 20 : W - 2 * (parseFloat(getComputedStyle(stage).getPropertyValue("--av-cs")) * 2 + 34), bar = c === "full" ? 26 : 0;
		if (blink && /^(almond|round|big|cat|sleepy|soft|down|sparkle|narrow|wide|hooded|side|up|anime|kitten|old)$/.test(a.eyes)) { a = Object.assign({}, a, { eyes: "closed" }); }
		var pet = c === "full" && a.pet !== "none", car = c === "full" && ui.cat === "cars" && a.car !== "none", h = H - 60 - bar, s = c === "full" ? h : Math.min(h + 14, room * (c === "face" ? 1.35 : 1.75)), o = { crop: c, pet: pet };
		V = A.view(a, o); V.px0 = V.px; V.top = A.topOf(a) - 14; if (c === "full") s = Math.min(s, room * V.s / (pet ? 560 : 340));
		var x = W / 2 - s / 2 - (pet ? -V.x - V.s / 2 : 0), y = 46 + (h - s) / 2; if (c !== "full") y = H - s; if (c !== lookCrop) { lookCrop = c; look = { z: 1, x: 0, y: 0 }; paintLook(); } V.px = W / 2 + (x - W / 2) * look.z + look.x; V.py = H / 2 + (y - H / 2) * look.z + look.y; V.size = s * look.z; V.crop = c;
		C.save(); C.translate(W / 2 + look.x, H / 2 + look.y); C.scale(look.z, look.z); C.translate(-W / 2, -H / 2);
		if (a.bg !== "none") { C.save(); var b = Math.max(W, H); C.translate((W - b) / 2, (H - b) / 2); bgFill(a, b); C.restore(); }
		if (car) { C.save(); var k = s / V.s * 1.65; C.translate(W / 2 + Math.min(room * .16, 90), y + s - 10); C.scale(k, k); A.scene(C, function (K) { K.car(a); }); C.restore(); }
		C.save(); if (bump) { var q = 1 + Math.sin(bump * Math.PI) * .018; C.translate(W / 2, H); C.scale(2 - q, q); C.translate(-W / 2, -H); }
		if (c === "full") { C.fillStyle = "rgba(60,30,110,.16)"; C.beginPath(); C.ellipse(x + (0 - V.x) * s / V.s, y + (V.floor - V.y) * s / V.s, 105 * s / V.s, 13 * s / V.s, 0, 0, 7); C.fill(); }
		loose = ui.cat === "gems" && c === "full"; if (!solidDoll(a, x, y, s, c, pet)) C.drawImage(dollPic(a, x, y, s, c, o), 0, 0, W, H); C.restore(); C.restore(); s *= look.z; if (loose) a.gems.forEach(function (g) { var q = toStage(g.x, g.y); A.gem(C, g.t, q[0], q[1], g.s * s / V.s, g.c); });
		if (ui.cat === "gems" && gem.hover) { var g = toStage(gem.hover.x, gem.hover.y); C.globalAlpha = .6; if (gem.mode === "add") A.gem(C, gem.t, g[0], g[1], gem.s * s / V.s, gem.c); else { C.strokeStyle = "#e63946"; C.lineWidth = 2; C.beginPath(); C.arc(g[0], g[1], 14, 0, 7); C.stroke(); } C.globalAlpha = 1; }
	}
	// the solid person: turns with the finger, sways a little by itself for a while after something happened, then rests
	var turn = 0, turnTo = 0, tilt = 0, awake = 0, swayT = 0, petCv = null, petKey = "", MAXTURN = .46;
	function wake() { awake = performance.now(); if (!calm && !swayT && !document.hidden) swayT = requestAnimationFrame(sway); }
	var swayN = 0; function sway(t) { swayT = 0; if (ui.tab !== "make" || !av || document.hidden || !ov.hidden || !A.solid()) return; if (!(drag && drag.turn)) { turnTo *= .985; turn += (turnTo - turn) * .12; tilt *= .94; } if (++swayN % 2 === 0 && !thumbsLeft) draw(); if (performance.now() - awake < 14000 || Math.abs(turn) > .02) swayT = requestAnimationFrame(sway); }
	function yawNow() { if (ui.cat === "gems") return 0; var q = calm ? 0 : Math.max(0, 1 - Math.max(0, performance.now() - awake - 11000) / 3000); return turn + Math.sin(performance.now() / 1150) * .1 * q; }
	function solidDoll(a, x, y, s, c, pet) {
		if (!A.solid()) return false; var b = loose ? Object.assign({}, a, { gems: [] }) : a, k = s / V.s, ok = false; C.save(); C.translate(x, y); C.scale(k, k); C.translate(-V.x, -V.y);
		if (pet) { var pk = [a.pet, a.petC, a.petC2, Math.round(k * 200), D].join(), pw = 340, ph = 300; if (pk !== petKey) { petKey = pk; petCv = document.createElement("canvas"); petCv.width = Math.ceil(pw * k * D); petCv.height = Math.ceil(ph * k * D); var pc = petCv.getContext("2d"); pc.scale(k * D, k * D); pc.translate(pw / 2, 260); A.scene(pc, function (K) { K.pet(a); }); } C.drawImage(petCv, V.px0 - pw / 2, V.floor - 260, pw, ph); }
		A.scene(C, function (K) { var M = A.metrics(a), w = c === "full" ? (/^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag|cape|wheel)$/.test(a.extra) ? 300 : 215) : 190, top = c === "full" ? V.top : Math.min(V.y, V.top); var bot = c === "full" ? M.toe + 22 : V.y + V.s + 2, x0 = -w, x1 = w; if (look.z > 1) { var ux = function (v) { return ((v - W / 2 - look.x) / look.z + W / 2 - x) / k + V.x; }, uy = function (v) { return ((v - H / 2 - look.y) / look.z + H / 2 - y) / k + V.y; }; x0 = Math.max(x0, ux(-2)); x1 = Math.min(x1, ux(W + 2)); top = Math.max(top, uy(-2)); bot = Math.min(bot, uy(H + 2)); }      // close up only the part you can see is painted, so it stays sharp
			ok = x1 - x0 < 1 || bot - top < 1 || K.solid(b, c === "full" ? {} : { still: 1, crop: c }, { x: x0, y: top, s: x1 - x0 }, bot - top, yawNow(), tilt); }); C.restore(); return ok;
	}
	// the shaded person takes a moment to paint, so it is kept as a picture until something about it changes (the hop, the blink and the gem tool reuse it)
	var KEPT = [], loose = false; function dollPic(a, x, y, s, c, o) {
		loose = ui.cat === "gems" && c === "full"; var b = loose ? Object.assign({}, a, { gems: [] }) : a, key = JSON.stringify([b, Math.round(x * 10), Math.round(y * 10), Math.round(s * 10), c, o.pet, cv.width, cv.height]), i, k; for (i = 0; i < KEPT.length; i++) if (KEPT[i].key === key) { k = KEPT.splice(i, 1)[0]; KEPT.unshift(k); return k.cv; }
		k = KEPT.length > 2 ? KEPT.pop() : { cv: document.createElement("canvas") }; k.key = key; k.cv.width = cv.width; k.cv.height = cv.height; var X = k.cv.getContext("2d"), was = C; X.scale(D, D); if (c === "full") A.draw(X, b, x, y, s, o); else { C = X; try { face(b, x, y, s, c); } finally { C = was; } } KEPT.unshift(k); return k.cv;
	}
	// close-ups fill the stage: the kit clips to a square, here the shoulders may run on to the edges
	function face(a, x, y, s, c) { C.save(); C.translate(x, y); C.scale(s / V.s, s / V.s); C.translate(-V.x, -V.y); A.scene(C, function (K) { K.doll(a, { still: 1 }); }); C.restore(); }
	var bgCv = null, bgKey = ""; function bgFill(a, b) { var k = [a.bg, a.bgC, a.bgC2, Math.round(b), D].join(); if (k !== bgKey) { bgKey = k; bgCv = document.createElement("canvas"); bgCv.width = bgCv.height = Math.round(b * D); var x = bgCv.getContext("2d"); x.scale(D, D); A.backdrop(x, a, b); } C.drawImage(bgCv, 0, 0, b, b); }
	function lowShift() { return av.extra === "wheel" && V.crop === "full" ? 316 * .34 * A.metrics(av).ky : 0; }
	function toDoll(px, py) { var x = (px - V.px) * V.s / V.size + V.x, y = (py - V.py) * V.s / V.size + V.y - lowShift(), M = A.metrics(av); if (y > 178) { y = 178 + (y - 178) / M.ky; x /= M.kx; } return { x: x, y: y }; }
	function toStage(x, y) { var M = A.metrics(av); if (y > 178) { y = 178 + (y - 178) * M.ky; x *= M.kx; } y += lowShift(); return [(x - V.x) * V.size / V.s + V.px, (y - V.y) * V.size / V.s + V.py]; }
	function draw() {
		if (!stage.isConnected) return; size(); C.setTransform(D, 0, 0, D, 0, 0); C.clearRect(0, 0, W, H);
		if (ui.tab === "make" && av) drawDoll(); else if (ui.tab === "village") drawVillage();
	}
	var bT = 0; function bounce() { if (calm || document.hidden) return; var t0 = performance.now(); cancelAnimationFrame(bT); (function go() { var t = (performance.now() - t0) / 240; bump = t < 1 ? t : 0; draw(); if (t < 1) bT = requestAnimationFrame(go); })(); }
	if (!calm) setInterval(function () { if (document.hidden || ui.tab !== "make" || !av || !ov.hidden || drag) return; blink = true; draw(); setTimeout(function () { blink = false; draw(); }, 130); }, 5200);

	/* ================= the panel ================= */
	var thumbs = [], thumbT = 0, thumbsLeft = false, seen = window.IntersectionObserver ? new IntersectionObserver(function (l) { l.forEach(function (e) { e.target.__on = e.isIntersecting; }); paintThumbs(); }, { rootMargin: "160px" }) : null;
	function thumb(c, fn, s) { c.width = c.height = s || 168; c.__draw = fn; c.__done = 0; c.__on = !seen; thumbs.push(c); if (seen) seen.observe(c); }
	function clearThumbs() { thumbs = thumbs.filter(function (c) { var k = c.isConnected && !panel.contains(c); if (!k && seen) seen.unobserve(c); return k; }); }
	var stamp = 1; function paintThumbs() { clearTimeout(thumbT); thumbT = setTimeout(function go() { var t0 = performance.now(), left = false; for (var i = 0; i < thumbs.length; i++) { var c = thumbs[i]; if (!c.__on || c.__done === stamp || !c.isConnected) continue; if (performance.now() - t0 > 14) { left = true; break; } var x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); try { c.__draw(x, c.width); } catch (e) { if (window.console) console.error(e); } c.__done = stamp; } thumbsLeft = left; if (left) thumbT = setTimeout(go, 8); }, 12); }
	function swatches(k, name, pal, get, set) {
		var box = el("div", "av-sws"), v = get(); box.appendChild(el("p", "av-colh", esc(name))); var row = el("div", "av-col"); row.dataset.k = k;
		PAL[pal].forEach(function (c) { var b = el("button", "av-sw"); b.style.setProperty("--c", c); b.setAttribute("aria-label", name + " " + c); b.setAttribute("aria-pressed", String(c === v)); b.dataset.c = c; b.addEventListener("click", function () { set(c); mark(row, c); inp.value = c; }); row.appendChild(b); });
		var l = el("label", "av-any"), inp = el("input"); inp.type = "color"; inp.value = v; inp.setAttribute("aria-label", name + ": any colour"); inp.addEventListener("input", function () { set(inp.value); mark(row, inp.value); }); l.appendChild(inp); l.appendChild(el("span", "", "Any colour")); l.title = name + ": any colour"; row.appendChild(l); box.appendChild(row); return box;
	}
	function mark(row, c) { row.querySelectorAll(".av-sw").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.c === c)); }); }
	function pills(list, now, fn, label) { var d = el("div", "av-pills"); d.setAttribute("role", "group"); if (label) d.setAttribute("aria-label", label); list.forEach(function (x) { var b = el("button", "av-pill", esc(x[1])); b.setAttribute("aria-pressed", String(x[0] === now)); b.addEventListener("click", function () { fn(x[0]); }); d.appendChild(b); }); return d; }
	function catBtn(c) { var b = el("button", "av-cat", '<img src="' + IMG + "c/" + c.id + '.webp" alt="" draggable="false"><span>' + esc(c.n) + "</span>"); b.dataset.cat = c.id; b.setAttribute("aria-pressed", String(ui.cat === c.id)); b.addEventListener("click", function () { ui.cat = c.id; ui.zoom = "auto"; keepUi(); hand = null; paintLook(); panStage(); paintCats(); paintZoom(); paintPanel(); drawSoon(); }); return b; }
	function moreBtn() { var b = el("button", "av-cat av-cat--more", "<b>" + (ui.all ? "−" : "＋") + "</b><span>" + (ui.all ? "Fewer" : "More") + "</span>"); b.title = ui.all ? "Show only the main parts" : "Make-up, glasses, jackets, team shirts, bags, clickers, gems, cars and more"; b.addEventListener("click", function () { ui.all = !ui.all; if (!ui.all && FEW.indexOf(ui.cat) < 0) ui.cat = "hair"; keepUi(); fillCats(); paintCats(); paintZoom(); paintPanel(); var s = panel.querySelector(".av-strip"); if (s) s.scrollLeft = ui.all ? 300 : 0; drawSoon(); }); return b; }
	function fillCats() { $("av-catl").textContent = $("av-catr").textContent = ""; CATS.forEach(function (c, i) { $(i < 12 ? "av-catl" : "av-catr").appendChild(catBtn(c)); }); $("av-catr").appendChild(moreBtn()); stage.classList.toggle("is-all", !!ui.all); }
	function paintCats() { root.querySelectorAll(".av-cats .av-cat[data-cat]").forEach(function (b) { b.hidden = !shown({ id: b.dataset.cat }); }); root.querySelectorAll(".av-cat[data-cat]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.cat === ui.cat)); }); }
	fillCats();
	function paintPanel(soft) {
		stamp++; if (soft && ui.tab === "make" && panel.__for === ui.cat + ":" + (part() ? part()[0] : "")) { softPaint(); return paintThumbs(); }
		var strip = panel.querySelector(".av-strip"), sx = strip ? strip.scrollLeft : 0, same = [ui.tab, ui.tab === "make" ? ui.cat + partOf[ui.cat] : ui.tab === "village" ? vIn + vGrp : ""].join(), top = panel.__same === same ? panel.scrollTop : 0; panel.__same = same; clearThumbs(); panel.textContent = ""; panel.__for = "";
		if (ui.tab === "make") { if (panel.dataset.narrow) { strip = el("div", "av-strip"); CATS.slice(0, 1).concat(CATS.slice(2, 3), CATS.slice(12, 18), CATS.slice(1, 2), CATS.slice(3, 12), CATS.slice(18)).filter(shown).forEach(function (c) { strip.appendChild(catBtn(c)); }); strip.appendChild(moreBtn()); panel.appendChild(strip); strip.scrollLeft = sx; var on = strip.querySelector('[aria-pressed="true"]'); if (on) { var ox = on.getBoundingClientRect().left - strip.getBoundingClientRect().left; if (ox < 0 || ox + on.offsetWidth > strip.clientWidth) strip.scrollLeft += ox - (strip.clientWidth - on.offsetWidth) / 2; } } if (av) makePanel(); }
		else if (ui.tab === "people") peoplePanel(); else if (ui.tab === "village") villagePanel(); else if (ui.tab === "friends") friendsPanel();
		panel.scrollTop = top; paintThumbs();
	}
	function softPaint() { var p = part(); panel.querySelectorAll(".av-o[data-id]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.id === String(av[b.dataset.k]))); }); if (p && p[2]) p[2].forEach(function (c) { var r = panel.querySelector('.av-col[data-k="' + c[0] + '"]'); if (r) mark(r, av[c[0]]); }); var n = panel.querySelector("#av-num"); if (n && document.activeElement !== n) n.value = av.num; }
	function makePanel() {
		var c = cat(), p = part(); if (c.tool === "gems") return gemPanel(); panel.__for = c.id + ":" + p[0];
		var small = window.matchMedia && matchMedia("(max-width:760px),(max-height:520px)").matches, top = panel; if (small) { top = el("div", "av-hrow"); panel.appendChild(top); }
		if (c.p.length > 1) top.appendChild(pills(c.p.map(function (x) { return [x[0], x[1]]; }), p[0], function (k) { partOf[c.id] = k; paintPanel(); drawSoon(); }, c.n)); else top.appendChild(el("h2", "av-h", esc(p[1])));
		if (p[0] === "jersey") jerseyTop();
		if (p[2]) p[2].forEach(function (q, i) { if (p[0] === "skin" || i < 2) panel.appendChild(swatches(q[0], q[1], q[2], function () { return av[q[0]]; }, function (v) { change(q[0], v); })); });
		var list = optsOf(p[0]); if (!list.length) return;
		if (list.length >= 10) { var s = el("input", "av-search"); s.type = "search"; s.placeholder = small ? "🔍 " + list.length : "Search " + list.length + " styles…"; s.setAttribute("aria-label", "Search " + p[1]); s.value = find[p[0]] || ""; s.addEventListener("input", function () { find[p[0]] = s.value; fillOpts(box, p); }); top.appendChild(s); }
		var box = el("div", "av-opts"); panel.appendChild(box); fillOpts(box, p);
	}
	function fillOpts(box, p) {
		var k = p[0], q = (find[k] || "").toLowerCase().trim(), n = 0; box.textContent = ""; clearThumbs();
		optsOf(k).forEach(function (o) {
			if (q && (o.label + " " + o.kw + " " + (o.group || "")).toLowerCase().indexOf(q) < 0) return; if (k === "jersey" && !q && sport && o.id !== "none" && o.group !== sport) return; n++;
			var b = el("button", "av-o"), c = el("canvas"); b.appendChild(c); b.appendChild(document.createTextNode(o.label)); b.dataset.id = o.id; b.dataset.k = k; b.setAttribute("aria-pressed", String(av[k] === o.id));
			b.addEventListener("click", function () { change(k, o.id); if (k === "age" || k === "g") say(o.label); }); box.appendChild(b);
			thumb(c, function (x, s) { var t = Object.assign({}, av); t[k] = o.id; if (k !== "jersey" && /^(top|topP|print)$/.test(k)) { t.jersey = "none"; t.dress = "none"; } if (k === "g") t = L.starter(o.id, av.age); if (k === "bg") { t.bg = o.id; if (o.id !== "none") A.backdrop(x, t, s); return; } if (k === "pose") { t.jacket = "none"; } if ((k === "bag" || k === "extra") && t.dress !== "none") { } A.part(x, t, k, 0, 0, s); });
		});
		if (!n) box.appendChild(el("p", "av-none", "Nothing called that. Try another word."));
		paintThumbs();
	}
	function jerseyTop() {
		var g = ["Countries"]; A.options.jersey.forEach(function (o) { if (o.group && g.indexOf(o.group) < 0) g.push(o.group); }); panel.appendChild(pills(g.map(function (x) { return [x, x]; }), sport, function (v) { sport = v; ui.sport = v; keepUi(); find.jersey = ""; paintPanel(); }, "Sport"));
		var r = el("div", "av-row"), i = el("input", "av-in"); i.type = "number"; i.min = 0; i.max = 99; i.id = "av-num"; i.value = av.num; i.style.width = "5.2em"; i.setAttribute("aria-label", "Number on the shirt"); r.appendChild(el("b", "", "Number")); r.appendChild(btn("−", function () { change("num", (av.num + 99) % 100); }, "av-ib", "Lower")); i.addEventListener("input", function () { var v = parseInt(i.value, 10); if (v >= 0 && v <= 99) change("num", v); }); r.appendChild(i); r.appendChild(btn("+", function () { change("num", (av.num + 1) % 100); }, "av-ib", "Higher")); panel.appendChild(r);
	}

	/* ---------- gems ---------- */
	function gemPanel() {
		panel.appendChild(el("h2", "av-h", "Gems")); panel.appendChild(el("p", "av-sub", "Tap or drag over your person to stick them on: clothes, shoes, bag, face, hair."));
		panel.appendChild(pills([["add", "✨ Stick on"], ["del", "✕ Take off"]], gem.mode, function (v) { gem.mode = v; saveGem(); paintPanel(); }, "What to do"));
		var o = el("div", "av-opts"); A.options.gem.forEach(function (g) { var b = el("button", "av-o"), c = el("canvas"); b.appendChild(c); b.appendChild(document.createTextNode(g.label)); b.setAttribute("aria-pressed", String(gem.t === g.id)); b.addEventListener("click", function () { gem.t = g.id; gem.mode = "add"; saveGem(); paintPanel(); }); o.appendChild(b); thumb(c, function (x, s) { A.gem(x, g.id, s / 2, s / 2, s * .3, gem.c); }, 120); }); panel.appendChild(o);
		panel.appendChild(swatches("gem", "Gem colour", "", function () { return gem.c; }, function (v) { gem.c = v; gem.mode = "add"; saveGem(); stamp++; paintThumbs(); }));
		var l = el("label", "av-colh", "Size"), r = el("input"); r.type = "range"; r.min = 3; r.max = 18; r.step = .5; r.value = gem.s; r.addEventListener("input", function () { gem.s = +r.value; saveGem(); }); l.appendChild(r); panel.appendChild(l);
		var m = el("label", "av-row", '<input type="checkbox"' + (gem.mirror ? " checked" : "") + "> Same on the other side"); m.firstChild.addEventListener("change", function () { gem.mirror = this.checked; saveGem(); }); panel.appendChild(m);
		var b = el("div", "av-row"); b.appendChild(btn("✨ Sprinkle some", sprinkle, "", "A handful of gems on the clothes")); b.appendChild(btn("Take all off", function () { if (av.gems.length) setAv(Object.assign({}, av, { gems: [] }), { nopanel: 1 }); }, "av-b--bad")); panel.appendChild(b); panel.appendChild(el("p", "av-sub", "Up to 150 gems on one person."));
	}
	function saveGem() { ui.gem = { t: gem.t, c: gem.c, s: gem.s, mode: gem.mode, mirror: gem.mirror }; keepUi(); }
	function sprinkle() { var g = av.gems.slice(), M = A.metrics(av); for (var i = 0; i < 14 && g.length < 150; i++) { var y = 235 + Math.random() * 145, w = M.wa * .86; g.push({ t: gem.t, c: gem.c, s: gem.s, x: Math.round((Math.random() * 2 - 1) * w), y: Math.round(y) }); } setAv(Object.assign({}, av, { gems: g }), { nopanel: 1 }); }
	var lastGem = null, gemStart = null;
	function gemAt(e, first) {
		var p = toDoll(e.x, e.y), g = av.gems.slice(), n = g.length; if (first) { gemStart = JSON.stringify(av); lastGem = null; }
		if (gem.mode === "del") { g = g.filter(function (q) { return Math.hypot(q.x - p.x, q.y - p.y) > Math.max(q.s, 9 * V.s / V.size + 3); }); if (g.length === n) return; }
		else { if (Math.abs(p.x) > 200 || p.y < -100 || p.y > 760) return; if (lastGem && Math.hypot(lastGem.x - p.x, lastGem.y - p.y) < gem.s * 2.1) return; if (n >= 150) { say("That is 150 gems: take some off first."); return; } lastGem = p; g.push({ t: gem.t, c: gem.c, s: gem.s, x: p.x, y: p.y }); if (gem.mirror && Math.abs(p.x) > gem.s && g.length < 150) g.push({ t: gem.t, c: gem.c, s: gem.s, x: -p.x, y: p.y }); }
		av = A.normalize(Object.assign({}, av, { gems: g })); cur().av = av; cur().t = Date.now(); draw();
	}
	function gemDone() { if (gemStart && gemStart !== JSON.stringify(av)) { undo.push(gemStart); redo = []; keepSoon(); paintActs(); } gemStart = null; }

	/* ================= pointer and keys on the stage ================= */
	var drag = null;
	function at(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
	/* zoom: wheel, two fingers, buttons, keys. Two fingers also move the picture. One finger moves it while the hand is on. */
	var fingers = {}, pinch = null, lookB = $("av-look"), handB = $("av-hand"), topB = $("av-notop");
	function zoomBy(f, px, py) {
		if (px == null) { px = W / 2; py = H / 2; } if (ui.tab === "village") { if (vZoom) { vZoom = false; paintActs(); } vView(); var q = toScene({ x: px, y: py }), z = Math.max(1, Math.min(3.5, vz * f)); vz = z < 1.02 ? 1 : z; vView(); vX = q.x - px / vK; vPY = py - q.y * vK - (H - L.H * vK); }
		else if (ui.tab === "make" && av) look = L.lookAt(look, f, px, py, W, H); else return; paintLook(); panStage(); drawSoon();
	}
	function paintLook() { var mk = ui.tab === "make" && !!av, z = ui.tab === "village" ? vz : look.z; lookB.hidden = !mk && ui.tab !== "village"; $("av-zout").disabled = z <= 1; $("av-zin").disabled = z >= (mk ? 5 : 3.5); handB.hidden = !mk || z <= 1; var on = handOn(); handB.textContent = on ? "✋" : ui.cat === "gems" ? "💎" : "↻"; handB.title = on ? "Dragging moves the picture. Press to " + (ui.cat === "gems" ? "stick gems on" : "turn the person") + " instead" : "Press to move the picture by dragging"; handB.setAttribute("aria-label", handB.title); handB.setAttribute("aria-pressed", String(on)); stage.classList.toggle("is-hand", on); var no = app.classList.contains("is-notop"); topB.textContent = no ? "⌄" : "⌃"; topB.title = no ? "Show the buttons at the top" : "Hide the buttons at the top: a bigger picture"; topB.setAttribute("aria-label", topB.title); topB.setAttribute("aria-pressed", String(no)); }
	$("av-zin").addEventListener("click", function () { zoomBy(1.35); }); $("av-zout").addEventListener("click", function () { zoomBy(1 / 1.35); }); handB.addEventListener("click", function () { hand = !handOn(); paintLook(); say(hand ? "Drag to move the picture." : ui.cat === "gems" ? "Drag to stick gems on." : "Drag to turn the person.", 1600); });
	topB.addEventListener("click", function () { app.classList.toggle("is-notop"); paintLook(); frame(function () { size(); layFloats(); draw(); paintPanel(); }); });
	function fingersOf() { return Object.keys(fingers).map(function (k) { return fingers[k]; }); }
	function pinchStart() {      // whatever the first finger began is taken back
		if (drag && drag.gem && gemStart) { av = A.normalize(JSON.parse(gemStart)); cur().av = av; gemStart = null; } drag = null; if (vDrag) { if (vDrag.o && vDrag.moved) { vDrag.o.x = vDrag.ox; vDrag.o.y = vDrag.oy; } vDrag = null; } var l = fingersOf(); pinch = { d: Math.max(12, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y)), x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 };
	}
	function pinchMove() {
		var l = fingersOf(); if (l.length < 2) return; var d = Math.max(12, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y)), x = (l[0].x + l[1].x) / 2, y = (l[0].y + l[1].y) / 2, mx = x - pinch.x, my = y - pinch.y; if (ui.tab === "village") { vX -= mx / vK; vPY += my; } else look = L.lookClamp({ z: look.z, x: look.x + mx, y: look.y + my }, W, H); zoomBy(d / pinch.d, x, y); pinch = { d: d, x: x, y: y };
	}
	function lift(e) { delete fingers[e.pointerId]; if (!pinch) return false; if (!Object.keys(fingers).length) pinch = null; return true; }
	stage.addEventListener("touchstart", function (e) { if (e.touches.length > 1 && e.target === cv && e.cancelable) e.preventDefault(); }, { passive: false }); stage.addEventListener("touchmove", function (e) { if (e.touches.length > 1 && e.target === cv && e.cancelable) e.preventDefault(); }, { passive: false });
	["gesturestart", "gesturechange"].forEach(function (n) { stage.addEventListener(n, function (e) { if (e.target === cv) e.preventDefault(); }); });
	cv.addEventListener("pointerdown", function (e) {
		if (e.button) return; if (e.pointerType === "touch") { fingers[e.pointerId] = at(e); if (Object.keys(fingers).length === 2) { try { cv.setPointerCapture(e.pointerId); } catch (x) { } pinchStart(); return; } if (pinch) return; } try { cv.setPointerCapture(e.pointerId); } catch (x) { } stage.focus({ preventScroll: true }); var p = at(e);
		if (ui.tab === "village") return vDown(p, e); if (!av) return;
		if (handOn()) drag = { x: p.x, y: p.y, tap: 1, pan: 1, x0: look.x, y0: look.y }; else if (ui.cat === "gems") { drag = { gem: 1 }; gemAt(p, true); } else drag = { x: p.x, y: p.y, tap: 1, turn: 1, t0: turn, l0: tilt };
	});
	cv.addEventListener("pointermove", function (e) { var p = at(e); if (fingers[e.pointerId]) fingers[e.pointerId] = p; if (pinch) { pinchMove(); return; } if (drag && drag.pan) { look = L.lookClamp({ z: look.z, x: drag.x0 + p.x - drag.x, y: drag.y0 + p.y - drag.y }, W, H); drawSoon(); return; } if (ui.tab === "village") return vMove(p, e); if (drag && drag.turn && av) { turn = turnTo = Math.max(-MAXTURN, Math.min(MAXTURN, drag.t0 + (p.x - drag.x) / 260)); tilt = Math.max(-.16, Math.min(.16, drag.l0 + (p.y - drag.y) / 900)); wake(); if (calm || !swayT) drawSoon(); return; } if (!av || ui.cat !== "gems" || !V) return; gem.hover = toDoll(p.x, p.y); if (drag && drag.gem) gemAt(p); else drawSoon(); });
	function up(e) { var p = at(e); if (lift(e)) return; if (ui.tab === "village") return vUp(p, e); if (!drag) return; if (drag.gem) gemDone(); else { var dx = p.x - drag.x; if (!A.solid() && !drag.pan && Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); else if (Math.abs(dx) < 8 && Math.abs(p.y - drag.y) < 8) tapDoll(p); } drag = null; }
	cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", function (e) { if (lift(e)) return; if (ui.tab === "village") vUp(at(e), e); else if (drag && drag.gem) gemDone(); drag = null; });
	cv.addEventListener("pointerleave", function () { if (gem.hover) { gem.hover = null; drawSoon(); } });
	function tapDoll(p) {      // tapping a part of the person opens its category
		var d = toDoll(p.x, p.y), x = Math.abs(d.x), y = d.y, c = null; if (av.pet !== "none" && V.crop === "full" && d.x > 95 && y > 480) c = "pets"; else if (y < -110 || x > 175) return; else if (y < 40) c = av.hat !== "none" ? "hats" : "hair"; else if (y < 112 && x < 66) c = "eyes"; else if (y < 135 && x < 80) c = "face"; else if (y < 172 && x < 50) c = "lips"; else if (y < 185) c = "hair"; else if (y < 400 && x < 78) c = av.dress !== "none" ? "dresses" : av.jersey !== "none" ? "jerseys" : av.jacket !== "none" && x > 30 ? "jackets" : "tops"; else if (y < 640 && x < 78) c = av.dress !== "none" ? "dresses" : "bottoms"; else if (y < 750 && x < 90) c = "shoes"; if (!c || c === ui.cat) return; ui.cat = c; keepUi(); paintCats(); paintPanel(); drawSoon();
	}
	function step(d) {      // the arrows beside the person: previous / next style of the open part
		var p = part(); if (!p || !av) return; var k = p[0]; if (k === "skin") { var i0 = L.SKIN.indexOf(av.skin); return change("skin", L.SKIN[(i0 + d + L.SKIN.length) % L.SKIN.length]); }
		var l = optsOf(k); if (k === "jersey") l = l.filter(function (o) { return o.id === "none" || o.group === sport; }); var i = l.findIndex(function (o) { return o.id === av[k]; }), o = l[(i + d + l.length) % l.length]; change(k, o.id); say(o.label, 1100); var b = panel.querySelector('.av-o[data-id="' + o.id + '"]'); reveal(b);
	}
	function reveal(b) { if (!b || panel.scrollHeight <= panel.clientHeight + 2) return; var r = b.getBoundingClientRect(), p = panel.getBoundingClientRect(); if (r.top < p.top) panel.scrollTop += r.top - p.top - 6; else if (r.bottom > p.bottom) panel.scrollTop += r.bottom - p.bottom + 6; }
	$("av-prev").addEventListener("click", function () { step(-1); }); $("av-next").addEventListener("click", function () { step(1); });
	stage.addEventListener("keydown", function (e) {
		if (e.target !== stage) return; if (ui.tab !== "make" || !av || !ov.hidden) return;
		if (e.key === "+" || e.key === "=") zoomBy(1.25); else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.25); else if (e.key === "0") zoomBy(.01); else if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.altKey) { var cl = CATS.filter(shown), i = cl.indexOf(cat()) + (e.key === "ArrowDown" ? 1 : -1); ui.cat = cl[(i + cl.length) % cl.length].id; keepUi(); paintCats(); paintPanel(); drawSoon(); } else return; e.preventDefault();
	});
	app.addEventListener("keydown", function (e) {      // the village listens wherever the focus is, except in boxes, tabs and the handles
		if (ui.tab !== "village" || !ov.hidden || e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test(e.target.tagName) || e.target.closest(".av-tab,.av-grab,.av-mapz,.av-split,.mes-pgrip,.mes-hgrip")) return; if (vKey(e)) e.preventDefault();
	});
	document.addEventListener("keyup", function (e) { if (e.key && HELD[e.key]) letGo(e.key); }); window.addEventListener("blur", function () { letGo(); });
	document.addEventListener("keydown", function (e) {
		if (!ov.hidden && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeWin(); return; } if (!(e.ctrlKey || e.metaKey) || /^(input|textarea|select)$/i.test(e.target.tagName) || !app.contains(e.target) && e.target !== document.body) return; var k = e.key.toLowerCase(); if (k !== "z" && k !== "y") return; e.preventDefault(); var r = k === "y" || e.shiftKey; if (ui.tab === "make") goBack(r ? redo : undo, r ? undo : redo); else if (ui.tab === "village") vBack(r);
	}, true);

	/* ================= tabs and actions ================= */
	function tab(t) { stopAll(); tip.hidden = true; ui.tab = t; keepUi(); vSel = null; ov.hidden = true; paintAll(); }
	root.querySelectorAll(".av-tab").forEach(function (b, i, all) { b.addEventListener("click", function () { tab(b.dataset.t); }); b.addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); var n = all[(i + d + all.length) % all.length]; n.focus(); tab(n.dataset.t); }); });
	function paintAll() {
		root.querySelectorAll(".av-tab").forEach(function (b) { var on = b.dataset.t === ui.tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }); $("av-npeople").textContent = store.list.length || "";
		var mk = ui.tab === "make" && !!av; ["av-catl", "av-catr", "av-prev", "av-next", "av-top"].forEach(function (id) { $(id).hidden = !mk; }); cv.hidden = ui.tab === "people" || ui.tab === "friends" || ui.tab === "games"; grid.hidden = !cv.hidden || ui.tab === "games"; vtools.hidden = true; var gs = grid.scrollTop; mapBox.hidden = ui.tab !== "village"; if (ui.tab !== "village") pad.hidden = true; panStage(); paintLook();
		size(); paintActs(); paintZoom(); paintCats(); paintPanel(); if (ui.tab === "people") peopleGrid(); if (ui.tab === "friends") friendsGrid(); grid.scrollTop = gs; if (ui.tab === "village") { mapT = 0; paintVTools(); } layFloats(); draw(); if (gBox && (ui.tab === "games") === gBox.hidden) gamesShow(ui.tab === "games"); if (ui.tab === "make") { if (av) wake(); else starterWin(true); }
	}
	function paintZoom() { zoom.textContent = ""; [["full", "Whole"], ["bust", "Half"], ["face", "Face"]].forEach(function (z) { var b = el("button", "", z[1]); b.setAttribute("aria-pressed", String(av && crop() === z[0])); b.addEventListener("click", function () { ui.zoom = z[0]; look = { z: 1, x: 0, y: 0 }; paintLook(); panStage(); paintZoom(); drawSoon(); }); zoom.appendChild(b); }); }
	function paintActs() {
		acts.textContent = ""; $("av-name").textContent = av ? (av.name || "Nickname") + " ✎" : ""; layFloats(); function a(l, f, c, t, dis, short) { var i = l.indexOf(" "), ic = i < 0 ? l : l.slice(0, i), tx = i < 0 ? "" : l.slice(i + 1), b = btn('<i>' + ic + "</i>" + (tx ? '<span class="av-l">' + tx + "</span>" : "") + '<span class="av-s">' + (short || tx) + "</span>", f, c, t); if (!tx) b.setAttribute("aria-label", t); b.disabled = !!dis; acts.appendChild(b); }
		if (ui.tab === "make") { a("＋ New", function () { starterWin(); }, "av-b--go", "Make another person"); a("↶", function () { goBack(undo, redo); }, "av-ib", "Undo (Ctrl+Z)", !undo.length, "Undo"); a("↷", function () { goBack(redo, undo); }, "av-ib", "Redo (Ctrl+Y)", !redo.length, "Redo"); a("🎲 Surprise", function () { if (!av) return; var n = L.surprise({ g: av.g, age: av.age }); n.name = av.name; setAv(n); }, "", "Change everything at random (Undo brings it back)", !av); a("⬇\ufe0e Picture", pictureWin, "", "Save a profile picture", !av, "Save"); a("⋯ More", moreWin, "", "From words, from a picture, share with a friend"); }
		else if (ui.tab === "people") { a("＋ New person", function () { starterWin(); }, "av-b--go"); a("☁ Save / cloud", backupWin, "", "Keep everything safe in a file, your cloud or on Hive", false, "Backup"); if (APP && APP.about) a("ⓘ About", function () { win("About MES Avatar", function (b) { b.innerHTML = APP.about; }); }, "", "About this app", false, "About"); }
		else if (ui.tab === "village") { a("↶", function () { vBack(false); }, "av-ib", "Undo (Ctrl+Z)", !vUndo.length, "Undo"); a("↷", function () { vBack(true); }, "av-ib", "Redo (Ctrl+Y)", !vRedo.length, "Redo"); a(vZoom ? "🔍 Closer" : "🔍 See it all", function () { vZoom = !vZoom; paintActs(); drawSoon(); }, "", "Show the whole village or walk through it"); a("⬇\ufe0e Picture", villagePicture, "", "Save the village as a picture"); }
		else if (ui.tab === "friends") { a("＋ Add a friend", function () { var c = $("av-paste"); if (c) { c.scrollIntoView({ block: "nearest" }); c.focus(); } }, "av-b--go"); a("🔗 My code", shareWin, "", "", !av); }
	}
	function card(it, on, fn) { var b = el("button", "av-p"), c = el("canvas"); b.appendChild(c); b.appendChild(document.createTextNode(it.av.name || "No name")); b.setAttribute("aria-pressed", String(!!on)); b.addEventListener("click", fn); thumb(c, function (x, s) { A.draw(x, it.av, 0, 0, s, { crop: "bust", bg: true }); }, 300); return b; }

	function moreWin() { win("More", function (b) { var l = el("div", "av-more"); [["💬", "From words", "Type or say what the person looks like", wordsWin], ["🖼", "From a picture", "Make a similar person from a photo, on this device only", photoWin], ["🔗", "Share", "A link or code for a friend", shareWin, !av], ["💾", "Keep a copy", "A file, your cloud or Hive", backupWin]].forEach(function (x) { var k = el("button", "av-mo", "<i>" + x[0] + "</i><span><b>" + x[1] + "</b><small>" + x[2] + "</small></span>"); k.disabled = !!x[4]; k.addEventListener("click", function () { closeWin(); x[3](); }); l.appendChild(k); }); b.appendChild(l); }, { wide: 460 }); }

	/* ---------- games (games.js): the player is the person of now ---------- */
	/* on a phone a game takes the whole window as soon as it starts (the page around it left it half the height); ☰ in the game leads back */
	function bigGame() { var p = app.__mesPanel; if (APP || !p || app.classList.contains("mes-pfill") || !window.matchMedia("(max-width:760px), (max-height:520px)").matches) return; p.fill.click(); }
	var gBox = $("av-games"), games = null; function gamesShow(on) { app.classList.toggle("is-games", on); gBox.hidden = !on; if (!on) { if (games) games.hide(); return; } if (!games) games = window.MESAvatarGames.mount(gBox, { av: function () { return av; }, set: function (o) { if (!av) return; setAv(Object.assign({}, av, o), { nopanel: 1 }); }, people: function () { return store.list; }, who: function () { return store.cur; }, choose: choose, showing: function (on) { app.classList.toggle("is-play", !!on); }, big: bigGame, full: function () { return !APP && app.classList.contains("mes-pfill"); }, leave: function () { var p = app.__mesPanel; if (p) p.fill.click(); }, change: function () { tab("make"); }, links: !APP, save: out, say: say, calm: calm, saveName: APP ? "Save to photos" : "Save picture" }); games.show(); }

	/* ---------- my people ---------- */
	function peopleGrid() {
		grid.textContent = ""; var n = el("button", "av-p av-p--new", "<span><b>+</b>New person</span>"); n.addEventListener("click", function () { starterWin(); }); grid.appendChild(n);
		store.list.forEach(function (it) { var b = card(it, it.id === store.cur, function () { store.cur = it.id; av = it.av; undo = []; redo = []; keep(); paintAll(); }); b.addEventListener("dblclick", function () { choose(it.id); tab("make"); }); grid.appendChild(b); }); paintThumbs();
	}
	function peoplePanel() {
		var c = cur(); panel.appendChild(el("h2", "av-h", c ? esc(c.av.name || "No name") : "Nobody yet")); if (!c) { panel.appendChild(el("p", "av-sub", "Make your first person with the + button.")); return; }
		var big = el("canvas", "av-prev"); big.width = 480; big.height = 600; big.style.maxWidth = "min(100%, 420px)"; big.style.margin = "0 auto"; panel.appendChild(big); var x = big.getContext("2d"); A.draw(x, c.av, -60, 0, 600, { crop: "full", pet: true });
		var r = el("div", "av-row"); r.appendChild(btn("✎ Change", function () { tab("make"); }, "av-b--go")); r.appendChild(btn("⧉ Copy", function () { var n = Object.assign({}, c.av, { name: L.nickname() }); addPerson(n); })); r.appendChild(btn("⬇\ufe0e Picture", pictureWin)); r.appendChild(btn("🔗 Share", shareWin)); r.appendChild(btn("🏡 Into the village", function () { tab("village"); vAdd({ k: "person", pid: c.id }); })); r.appendChild(btn("Delete", function () { delPerson(c); }, "av-b--bad")); panel.appendChild(r);
		panel.appendChild(el("p", "av-sub", "The person with the coloured edge is <b>you</b>: other mes.fm games such as MES Landsnip show that avatar."));
	}
	function delPerson(c) { win("Delete " + esc(c.av.name || "this person") + "?", function (b) { b.appendChild(el("p", "", "This person goes away from this browser. A copy you saved or shared stays.")); var r = el("div", "av-row"); r.appendChild(btn("Delete", function () { store.list = store.list.filter(function (x) { return x !== c; }); store.cur = store.list[0] ? store.list[0].id : ""; av = cur() ? cur().av : null; undo = []; redo = []; keep(); closeWin(); paintAll(); }, "av-b--bad")); r.appendChild(btn("Keep", closeWin, "av-b--go")); b.appendChild(r); }); }

	/* ---------- friends ---------- */
	var fSel = null;
	function friendsGrid() {
		grid.textContent = ""; if (!friends.length) { grid.appendChild(el("div", "av-empty", "<h3>No friends here yet</h3><p>Ask a friend for the code of their avatar and paste it on this page. Send them yours with <b>My code</b>.</p><p>There is no chat and no public list: mes.fm never learns who your friends are.</p>")); return; }
		friends.forEach(function (f) { grid.appendChild(card(f, fSel === f.id, function () { fSel = f.id; paintAll(); })); }); paintThumbs();
	}
	function addFriend(a) { var same = friends.filter(function (f) { return f.av.name && f.av.name === a.name; })[0]; if (same) { same.av = a; same.t = Date.now(); } else { friends.unshift({ id: "f" + newId(), t: Date.now(), av: a }); if (friends.length > 300) friends.pop(); } fSel = (same || friends[0]).id; keepFriends(); return !!same; }
	function friendsPanel() {
		var f = friends.filter(function (x) { return x.id === fSel; })[0];
		if (f) { panel.appendChild(el("h2", "av-h", esc(f.av.name || "Friend"))); var big = el("canvas", "av-prev"); big.width = 480; big.height = 600; big.style.maxWidth = "min(100%, 420px)"; big.style.margin = "0 auto"; panel.appendChild(big); A.draw(big.getContext("2d"), f.av, -60, 0, 600, { crop: "full", pet: true }); var r = el("div", "av-row"); r.appendChild(btn("🏡 Into my village", function () { tab("village"); vAdd({ k: "person", pid: f.id }); }, "av-b--go")); r.appendChild(btn("⧉ Make one like it", function () { addPerson(Object.assign({}, f.av, { name: L.nickname() })); tab("make"); })); r.appendChild(btn("Remove", function () { friends = friends.filter(function (x) { return x !== f; }); fSel = null; keepFriends(); paintAll(); }, "av-b--bad")); panel.appendChild(r); }
		var b = el("div", "av-box"); b.appendChild(el("p", "av-colh", "Add a friend")); var t = el("textarea", "av-code"); t.id = "av-paste"; t.placeholder = "Paste the code or link your friend sent you"; t.setAttribute("aria-label", "Friend's code or link"); t.rows = 3; b.appendChild(t); var r2 = el("div", "av-row"); r2.appendChild(btn("Add", go, "av-b--go")); if (navigator.clipboard && navigator.clipboard.readText) r2.appendChild(btn("Paste", function () { navigator.clipboard.readText().then(function (s) { t.value = s; go(); }, function () { t.focus(); }); })); b.appendChild(r2); panel.appendChild(b);
		function go() { var a = L.readShare(t.value); if (!a) { say(t.value.trim() ? "That is not a whole avatar code. Copy all of it and try again." : "Paste a code first."); return; } var was = addFriend(a); paintAll(); say(was ? a.name + " has a new look." : (a.name || "Your friend") + " is added."); }
		var m = el("div", "av-box"); m.appendChild(el("p", "av-colh", "Send your avatar")); m.appendChild(el("p", "av-sub", "A code holds only the look and the nickname. When you change your avatar, send a new code.")); var b2 = btn("🔗 My code and link", shareWin); b2.disabled = !av; m.appendChild(b2); panel.appendChild(m);
	}

	/* ================= windows ================= */
	var winClose = null, winBack = null;
	function win(title, fill, o) { o = o || {}; if (winClose) { var f = winClose; winClose = null; f(); } winBack = document.activeElement; ov.textContent = ""; var w = el("div", "av-win"); if (o.wide) w.style.maxWidth = o.wide + "px"; var h = el("div", "av-wh", "<h2>" + title + "</h2>"); if (!o.stay) { var x = btn("✕", closeWin, "av-ib", "Close (Esc)"); x.setAttribute("aria-label", "Close"); h.appendChild(x); } w.appendChild(h); var b = el("div"); w.appendChild(b); ov.appendChild(w); ov.setAttribute("aria-label", title.replace(/<[^>]*>/g, "")); ov.hidden = false; ov.scrollTop = 0; ov.__stay = o.stay; fill(b); winClose = o.close || null; var fx = w.querySelector("[autofocus]") || (o.focus === false ? null : w.querySelector(".av-win button:not([aria-label='Close'])")); if (fx) fx.focus({ preventScroll: true }); if (getComputedStyle(ov).position !== "fixed" && stage.getBoundingClientRect().top < 0) stage.scrollIntoView({ block: "start" }); return b; }
	function closeWin() { if (ov.hidden) return; if (ov.__stay && !av) return; ov.hidden = true; ov.textContent = ""; if (winClose) { var f = winClose; winClose = null; f(); } if (winBack && winBack.isConnected) winBack.focus({ preventScroll: true }); drawSoon(); }
	ov.addEventListener("pointerdown", function (e) { if (e.target === ov && !ov.__stay) closeWin(); });
	function bigDoll(a, crop) { var c = el("canvas"); c.width = 340; c.height = 520; A.draw(c.getContext("2d"), a, -90, 0, 520, { crop: crop || "full" }); return c; }
	function starterWin(first) {
		win(first ? "Who do you want to make?" : "A new person", function (b) {
			var t = el("div", "av-two"); [["f", "Girl"], ["m", "Boy"]].forEach(function (g) { var a = L.starter(g[0], "kid"), k = el("button", "av-pick"); a.pose = "wave"; k.appendChild(bigDoll(a)); k.appendChild(document.createTextNode(g[1])); k.addEventListener("click", function () { ages(g[0]); }); t.appendChild(k); }); b.appendChild(t);
			b.appendChild(el("p", "av-or", "or start with")); var r = el("div", "av-row"); r.style.justifyContent = "center"; r.appendChild(btn("🎲 A surprise", function () { closeStay(); addPerson(L.surprise()); tab("make"); })); r.appendChild(btn("💬 Words", function () { wordsWin(); })); r.appendChild(btn("🖼 A picture", function () { photoWin(); })); r.appendChild(btn("🔗 A friend's code", function () { closeStay(); tab("friends"); })); r.appendChild(btn("📂 My saved file", backupWin)); b.appendChild(r);
		}, { wide: 560, stay: first });
	}
	function closeStay() { ov.__stay = false; ov.hidden = true; ov.textContent = ""; if (winClose) { var f = winClose; winClose = null; f(); } }
	function ages(g) { win("How old?", function (b) { var t = el("div", "av-four av-five"); [["baby", "Baby"], ["kid", "Kid"], ["teen", "Teen"], ["adult", "Grown-up"], ["old", g === "m" ? "Grandpa" : "Grandma"]].forEach(function (x) { var k = el("button", "av-pick"); k.appendChild(bigDoll(L.starter(g, x[0]))); k.appendChild(document.createTextNode(x[1])); k.addEventListener("click", function () { closeStay(); ui.cat = "hair"; ui.zoom = "auto"; ui.tab = "make"; keepUi(); addPerson(L.starter(g, x[0])); }); t.appendChild(k); }); b.appendChild(t); var r = el("div", "av-row"); r.style.marginTop = "0.8em"; r.appendChild(btn("‹ Back", function () { starterWin(!av); })); b.appendChild(r); }, { wide: 860, stay: !av }); }
	function nameWin() {
		win("Nickname", function (b) { b.appendChild(el("p", "", "Use a made-up name, not your real one: friends see it when you share.")); var r = el("div", "av-row"), i = el("input", "av-in"); i.maxLength = 16; i.value = av.name; i.setAttribute("aria-label", "Nickname"); i.setAttribute("autocomplete", "off"); i.setAttribute("autofocus", ""); i.style.flex = "1 1 10em"; r.appendChild(i); r.appendChild(btn("🎲 Another", function () { i.value = L.nickname(); msg.textContent = ""; })); b.appendChild(r); var msg = el("p", "av-sub", ""); b.appendChild(msg); var r2 = el("div", "av-row"); r2.appendChild(btn("Use this name", ok, "av-b--go")); b.appendChild(r2); i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ok(); } });
			function ok() { var n = A.cleanName(i.value); if (!n) { msg.textContent = i.value.trim() ? "That name can't be used. Try another one, without rude words, links or phone numbers." : "Type a name or press Another."; return; } var c = Object.assign({}, av, { name: n }); closeWin(); setAv(c, { nopanel: 1 }); } }, { wide: 440 });
	}
	$("av-name").addEventListener("click", nameWin);

	/* ---------- from words ---------- */
	function micButton(input, after) {      // the page's own microphone button: it never puts the cursor in the box, so no keyboard opens
		var b = el("button", "av-mic", "🎤"); b.title = "Say it"; b.setAttribute("aria-label", "Say what the person looks like"); if (APP && APP.speak) { b.addEventListener("click", function () { if (document.activeElement) document.activeElement.blur(); b.classList.add("is-on"); APP.speak().then(function (t) { b.classList.remove("is-on"); if (t) after(t); }, function (e) { b.classList.remove("is-on"); if (e && e.message) say(e.message, 4000); }); }); return b; }
		if (!window.MESVoiceIn || !MESVoiceIn.supported()) return null; var h = el("span"); input.parentNode.appendChild(h); var v = MESVoiceIn.add(input, { onFinal: after, onInterim: function (t) { input.value = t; }, after: h, title: "Say what the person looks like" }); return v ? { el: h, v: v } : null;
	}
	function wordsWin() {
		var got = null; win("Tell me what the person looks like", function (b) {
			var g = el("div", "av-side"), l = el("div"), pv = el("canvas", "av-prev"); pv.width = 800; pv.height = 1000; b.appendChild(g); g.appendChild(l); g.appendChild(pv); var t = el("textarea", "av-in"); t.rows = 4; t.style.width = "100%"; t.placeholder = "A girl with long red hair, green eyes, a blue striped shirt, black jeans and a cat"; t.setAttribute("aria-label", "Describe the person"); var mr = el("div", "av-row"); l.appendChild(mr); l.appendChild(t); var m = micButton(t, function (x) { t.value = x; read(); }); if (m) { mr.appendChild(m.el ? m.el : m); if (m.el) { m.v.classList.add("av-mic"); m.el.appendChild(m.v); } mr.appendChild(el("span", "", "<b>Tap and talk</b>")); }
			var ch = el("div", "av-chips"); ch.style.margin = "0.5em 0"; l.appendChild(ch); var ex = el("div", "av-row"); ["Grandpa with a white beard, round glasses, brown cardigan and a dog", "Boy with curly black hair, a Brazil jersey number 7 and football boots", "Princess with blonde braids and a unicorn", "Rock star with a purple mohawk and a guitar"].forEach(function (s) { ex.appendChild(btn(esc(s.split(" with")[0]), function () { t.value = s; read(); }, "", s)); }); l.appendChild(ex);
			var r = el("div", "av-row"); r.style.marginTop = "0.8em"; var go = btn("Make this person", function () { if (!got) return; closeStay(); ui.tab = "make"; ui.zoom = "auto"; addPerson(got.av); }, "av-b--go"), chg = btn("Change " + esc(av ? av.name || "this one" : ""), function () { var d = L.describe(t.value, av); closeStay(); if (d.count) setAv(d.av); }); r.appendChild(go); if (av) r.appendChild(chg); b.appendChild(r); b.appendChild(el("p", "av-sub", APP ? APP.speakNote || "The words are read on this device." : "The words are read on this device. If you use the microphone, your browser may use its own maker's speech service to write them down.")); go.disabled = chg.disabled = true;
			function read() { got = L.describe(t.value); ch.textContent = ""; go.disabled = chg.disabled = !got.count; if (!got.count) { if (t.value.trim()) ch.appendChild(el("span", "av-sub", "I don't know those words yet. Try hair, clothes, colours, pets...")); var x0 = pv.getContext("2d"); x0.clearRect(0, 0, 800, 1000); var tc = el("canvas"); tc.width = 800; tc.height = 1000; A.draw(tc.getContext("2d"), av || L.starter("f", "teen"), -100, 0, 1000, { crop: "full" }); x0.globalAlpha = .35; x0.drawImage(tc, 0, 0); x0.globalAlpha = 1; return; } got.used.forEach(function (u) { ch.appendChild(el("span", "av-chip", esc(u))); }); var x = pv.getContext("2d"); x.clearRect(0, 0, 800, 1000); A.draw(x, got.av, -100, 0, 1000, { crop: "full" }); }
			t.addEventListener("input", read); if (!m) t.setAttribute("autofocus", ""); read();
		}, { wide: 960, focus: false, stay: !av, close: function () { if (!av) setTimeout(function () { if (!av && ov.hidden && ui.tab === "make") starterWin(true); }, 0); } });
		if (!av) addBack();
	}
	function addBack() { var h = ov.querySelector(".av-wh"); if (h) h.appendChild(btn("‹ Back", function () { winClose = null; starterWin(true); })); }

	/* ---------- from a picture: read on the device, held only while the window is open ---------- */
	function photoWin() {
		var im = null, o = null, cvp, g = av ? av.g : "f", age = av ? av.age : "teen", got = null; win("From a picture", function (b) { first(b); }, { wide: 1000, focus: false, stay: !av }); if (!av) addBack();
		function first(b) {
			b.innerHTML = "<p>Choose a clear photo of one face, looking at the camera. It is looked at <b>on this device only</b>: it is not uploaded, not saved and never shared. What comes out is a cartoon with similar colours, not a copy.</p>"; var f = el("input"); f.type = "file"; f.accept = "image/*"; f.hidden = true; b.appendChild(f); f.addEventListener("change", function () { if (f.files[0]) load(f.files[0], b); }); var r = el("div", "av-row"); r.appendChild(btn("🖼 Choose a picture", function () { f.click(); }, "av-b--go")); b.appendChild(r); b.addEventListener("dragover", function (e) { e.preventDefault(); }); b.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0], b); }); b.appendChild(el("p", "av-sub", "Taking pictures of someone else? Ask them first."));
		}
		function load(file, b) {
			var u = URL.createObjectURL(file), i = new Image(); i.onload = function () { URL.revokeObjectURL(u); var k = Math.min(1, 900 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(i, 0, 0, c.width, c.height); im = x.getImageData(0, 0, c.width, c.height); im.cv = c; o = L.findFace(im); second(b); }; i.onerror = function () { URL.revokeObjectURL(u); say("That file could not be read as a picture. Try a JPG or PNG."); }; i.src = u;
		}
		function second(b) {
			b.textContent = ""; b.appendChild(el("p", "", "Put the oval over the face: <b>top at the hairline, bottom at the chin</b>. Drag it, and use the sliders.")); var s = el("div", "av-side"), l = el("div"), pv = el("canvas", "av-prev"); pv.width = 800; pv.height = 1000; cvp = el("canvas", "av-photo"); cvp.width = im.width; cvp.height = im.height; cvp.style.maxHeight = "46vh"; cvp.style.objectFit = "contain"; cvp.style.width = "auto"; cvp.style.maxWidth = "100%"; cvp.style.margin = "0 auto"; l.appendChild(cvp); s.appendChild(l); s.appendChild(pv); b.appendChild(s);
			function sl(n, k, max) { var w = el("label", "av-colh", n), i = el("input"); i.type = "range"; i.min = 10; i.max = max; i.value = o[k]; i.addEventListener("input", function () { o[k] = +i.value; paint(); }); w.appendChild(i); l.appendChild(w); return i; } sl("Oval width", "rx", im.width * .6); sl("Oval height", "ry", im.height * .6);
			b.appendChild(pills([["f", "Girl / woman"], ["m", "Boy / man"]], g, function (v) { g = v; press(0, v); paint(); }, "Girl or boy")); b.appendChild(pills([["baby", "Baby"], ["kid", "Kid"], ["teen", "Teen"], ["adult", "Grown-up"], ["old", "Old"]], age, function (v) { age = v; press(1, v); paint(); }, "Age")); var ps = b.querySelectorAll(".av-pills"); function press(n, v) { ps[n].querySelectorAll("button").forEach(function (q, i) { q.setAttribute("aria-pressed", String((n ? ["baby", "kid", "teen", "adult", "old"] : ["f", "m"])[i] === v)); }); } ps[0].style.margin = ps[1].style.margin = "0.4em 0";
			var r = el("div", "av-row"); r.appendChild(btn("Make this person", function () { var a = got.av; closeStay(); im = null; ui.tab = "make"; ui.zoom = "auto"; addPerson(a); say("Now fine-tune the hair and the clothes."); }, "av-b--go")); r.appendChild(btn("Another picture", function () { im = null; first(b); })); b.appendChild(r); var note = el("p", "av-sub"); b.appendChild(note); var d = null;
			function pt(e) { var q = cvp.getBoundingClientRect(), k = Math.min(q.width / im.width, q.height / im.height); return { x: (e.clientX - q.left - (q.width - im.width * k) / 2) / k, y: (e.clientY - q.top - (q.height - im.height * k) / 2) / k }; }
			cvp.addEventListener("pointerdown", function (e) { try { cvp.setPointerCapture(e.pointerId); } catch (x) { } var p = pt(e); d = { x: p.x - o.cx, y: p.y - o.cy }; if (Math.hypot(d.x / o.rx, d.y / o.ry) > 1.4) { d = { x: 0, y: 0 }; o.cx = p.x; o.cy = p.y; paint(); } }); cvp.addEventListener("pointermove", function (e) { if (!d) return; var p = pt(e); o.cx = Math.max(0, Math.min(im.width, p.x - d.x)); o.cy = Math.max(0, Math.min(im.height, p.y - d.y)); paint(); }); cvp.addEventListener("pointerup", function () { d = null; }); cvp.addEventListener("pointercancel", function () { d = null; });
			var pT = 0; function paint() { var x = cvp.getContext("2d"), w = Math.max(3, im.width / 140); x.drawImage(im.cv, 0, 0); x.save(); x.fillStyle = "rgba(20,8,46,.45)"; x.beginPath(); x.rect(0, 0, im.width, im.height); x.moveTo(o.cx + o.rx, o.cy); x.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, 7, true); x.fill("evenodd"); x.lineWidth = w; x.strokeStyle = "#ffffff"; x.beginPath(); x.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, 7); x.stroke(); x.setLineDash([w * 3, w * 3]); x.strokeStyle = "#7c4dea"; x.stroke(); x.restore(); clearTimeout(pT); pT = setTimeout(calc, 40); }
			function calc() { if (!im) return; got = L.fromPhoto(im, o, L.starter(g, age)); var x = pv.getContext("2d"); x.clearRect(0, 0, 800, 1000); A.draw(x, got.av, 0, 100, 800, { crop: "bust" }); note.textContent = "Found: " + got.found.join(", ") + "."; } paint(); calc(); if (!o.sure) say("Show me where the face is: drag the oval.");
		}
	}

	/* ---------- profile picture ---------- */
	var pic = Object.assign({ crop: "face", shape: "square", size: 1024, bg: true, pet: false }, ui.pic || {});
	function picture(s) { var c = document.createElement("canvas"); c.width = c.height = s; var x = c.getContext("2d"), a = Object.assign({}, av); if (pic.bg && a.bg === "none") a.bg = "fade"; A.draw(x, a, 0, 0, s, { crop: pic.crop, round: pic.shape === "round", bg: pic.bg ? true : false, pet: pic.pet }); return c; }
	function pictureWin() {
		if (!av) return; win("Save a picture", function (b) { var g = el("div", "av-side"), l = el("div"), pv = el("canvas", "av-prev av-prev--sq"); pv.width = pv.height = 960; g.appendChild(l); g.appendChild(pv); b.appendChild(g);
			function row(n, k, list) { l.appendChild(el("p", "av-colh", n)); var p = pills(list, pic[k], function (v) { pic[k] = v; p.querySelectorAll("button").forEach(function (q, i) { q.setAttribute("aria-pressed", String(list[i][0] === v)); }); ui.pic = pic; keepUi(); paint(); }, n); p.style.marginBottom = "0.6em"; l.appendChild(p); } row("How much", "crop", [["face", "Face"], ["bust", "Half"], ["full", "Whole person"]]); row("Shape", "shape", [["square", "Square"], ["round", "Round"]]); row("Behind", "bg", [[true, "Backdrop"], [false, "See-through"]]); row("Size", "size", [[512, "512"], [1024, "1024"], [2048, "2048"]]); if (av.pet !== "none") row("Pet (whole person)", "pet", [[true, "With pet"], [false, "Without"]]);
			var r = el("div", "av-row"); r.appendChild(btn("⬇\ufe0e Save PNG", function () { out(picture(pic.size), fileName() + ".png"); }, "av-b--go")); if (navigator.clipboard && window.ClipboardItem && !APP) r.appendChild(btn("Copy", function () { picture(pic.size).toBlob(function (f) { navigator.clipboard.write([new ClipboardItem({ "image/png": f })]).then(function () { say("Copied."); }, function () { say("This browser did not allow copying. Save it instead."); }); }); })); if (APP && APP.send) r.appendChild(btn("Send…", function () { picture(pic.size).toBlob(function (f) { APP.send(f, fileName() + ".png"); }, "image/png"); })); else if (navigator.canShare) r.appendChild(btn("Send…", function () { shareFile(picture(pic.size), fileName() + ".png"); })); b.appendChild(r); b.appendChild(el("p", "av-sub", "Want another backdrop? Close this and open <b>Backdrop</b> beside your person."));
			function paint() { var x = pv.getContext("2d"); x.clearRect(0, 0, 960, 960); x.drawImage(picture(960), 0, 0); } paint(); }, { wide: 980 });
	}
	function fileName() { return "avatar-" + (av.name || "me").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
	function out(c, name) { c.toBlob(function (f) { saveBlob(f, name); }, "image/png"); }
	function saveBlob(f, name) { if (APP && APP.save) { APP.save(f, name).then(function (m) { if (m) say(m); }, function (e) { if (e && e.message) say(e.message, 4000); }); return; } var a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); say("Saved to your downloads: " + name); }
	function shareFile(c, name) { c.toBlob(function (f) { var file = new File([f], name, { type: "image/png" }); if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file] }).catch(function () { }); else saveBlob(f, name); }, "image/png"); }

	/* ---------- share ---------- */
	function copy(t, ok) { function old() { var a = el("textarea"); a.value = t; a.style.position = "fixed"; a.style.opacity = 0; ov.appendChild(a); a.select(); try { document.execCommand("copy"); say(ok); } catch (e) { say("Select the text and copy it."); } a.remove(); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { say(ok); }, old); else old(); }
	function shareWin() {
		if (!av) return; var code = A.encode(av), link = "https://mes.fm/avatar#f=" + code; win("Share " + esc(av.name || "your avatar"), function (b) {
			var g = el("div", "av-side"), l = el("div"), pv = el("canvas", "av-prev av-prev--sq"); pv.width = pv.height = 900; A.draw(pv.getContext("2d"), av, 0, 0, 900, { crop: "bust", bg: true }); g.appendChild(l); g.appendChild(pv); b.appendChild(g); l.appendChild(el("p", "", "Send this to a friend. They paste it under <b>Friends</b>, or open the link.")); var t = el("textarea", "av-code"); t.readOnly = true; t.rows = 4; t.value = code; t.setAttribute("aria-label", "Your avatar code"); t.addEventListener("focus", function () { t.select(); }); l.appendChild(t); var r = el("div", "av-row"); r.style.margin = "0.5em 0"; r.appendChild(btn("Copy link", function () { copy(link, "Link copied."); }, "av-b--go")); r.appendChild(btn("Copy code", function () { copy(code, "Code copied."); })); if (APP && APP.share) r.appendChild(btn("Send…", function () { APP.share(link); })); else if (navigator.share) r.appendChild(btn("Send…", function () { navigator.share({ title: "My MES avatar", url: link }).catch(function () { }); })); l.appendChild(r);
			b.appendChild(el("p", "av-sub", "The code holds the look and the nickname <b>" + esc(av.name || "(none)") + "</b> and nothing else. To play as this avatar on another device, paste the code in Landsnip on mes.fm, under Skins.")); if (!APP) { var ga = el("a", "av-b", "🎮 Play Landsnip as this avatar"); ga.style.cssText = "display:inline-flex;align-items:center;text-decoration:none"; ga.href = "/landsnip?avatar=1"; ga.addEventListener("click", function () { keep(); }); var gr = el("p"); gr.style.margin = "0.4em 0"; gr.appendChild(ga); b.appendChild(gr); } b.appendChild(btn("✎ Change the nickname", nameWin)); }, { wide: 900 });
	}
	function friendWin(a) { win(esc(a.name || "A friend") + " says hi!", function (b) { var c = bigDoll(a); c.style.cssText = "display:block;margin:0 auto;max-height:46vh;max-width:100%"; b.appendChild(c); var r = el("div", "av-row"); r.style.justifyContent = "center"; r.appendChild(btn("＋ Add to my friends", function () { addFriend(a); closeStay(); tab("friends"); }, "av-b--go")); r.appendChild(btn("⧉ Make one like it", function () { closeStay(); ui.tab = "make"; addPerson(Object.assign({}, a, { name: L.nickname() })); })); r.appendChild(btn(av ? "Close" : "Make my own", function () { closeStay(); tab("make"); })); b.appendChild(r); }, { wide: 460, stay: !av }); }

	/* ---------- keep it safe: file, cloud, Hive ---------- */
	function backupText() { return L.backup(store, village, friends); }
	var keptVillage = false; function restore(text) { var j = L.readBackup(text); if (!j) return false; store.list = L.merge(store.list, j.list); if (!cur() || !store.cur) store.cur = j.cur; if (!cur()) store.cur = store.list[0] ? store.list[0].id : ""; friends = L.merge(friends, j.friends); var mine = village && village.objs.length > 11; if (!mine) { village = j.village; vUndo = []; vRedo = []; keepVillage(true); } av = cur() ? cur().av : null; keepFriends(); keep(); keptVillage = mine && j.village.objs.length > 0 && JSON.stringify(j.village.objs) !== JSON.stringify(village.objs); return j.list.length; }
	function readFile(f) { return f.text().then(function (t) { var n = restore(t); if (n === false) say("That is not a MES Avatar file."); else { closeStay(); tab(av ? "people" : "make"); say(n + (n === 1 ? " person" : " people") + " from the file." + (keptVillage ? " The village you built here stays." : ""), 4500); } }); }
	function backupWin() {
		win("Keep my people safe", function (b) {
			b.appendChild(el("p", "", "All your people, friends and the village in one small file. Opening a file adds its people to the ones here; the newer version of the same person wins.")); var f = el("input"); f.type = "file"; if (!APP) f.accept = ".mesavatar,.json,application/json"; f.hidden = true; b.appendChild(f); f.addEventListener("change", function () { if (f.files[0]) readFile(f.files[0]); }); var r = el("div", "av-row"); r.appendChild(btn("⬇\ufe0e Save a file", function () { saveBlob(new Blob([backupText()], { type: "application/json" }), "my-avatars.mesavatar"); }, "av-b--go")); r.appendChild(btn("📂 Open a file", function () { f.click(); })); b.appendChild(r);
			if (APP) { b.appendChild(el("p", "av-sub", "Save a file opens the share sheet: choose Files or Drive to keep it in iCloud Drive, Google Drive, OneDrive or Dropbox.")); return; }
			var c = el("div", "av-box"); c.style.marginTop = "0.8em"; c.appendChild(el("p", "av-colh", "In your cloud")); c.appendChild(el("p", "av-sub", "Dropbox, OneDrive, Google Drive, or a file inside your iCloud Drive folder. mes.fm never sees it.")); var m = el("div", "av-row"); c.appendChild(m); b.appendChild(c); mountCloud(m);
			var h = el("div", "av-box"); h.style.marginTop = "0.8em"; h.appendChild(el("p", "av-colh", "On Hive")); hiveBox(h); b.appendChild(h);
		}, { wide: 600, stay: !av, close: function () { parkCloud(); } }); if (!av) addBack();
	}
	/* the shared cloud window (main_js/cloud-files.js): the "document" is everything on this page */
	var doc = { rev: 0, saved: 0 }, cloud = null, park = el("div"); park.hidden = true; root.appendChild(park);
	function cloudChanged() { doc.rev++; if (cloud && cloud.linked && cloud.linked(doc)) cloud.changed(doc); }
	function mountCloud(m) { if (!window.MESCloud) { m.appendChild(el("p", "av-sub", "The cloud part did not load. Save a file instead.")); return; } if (!cloud) { park.__m = el("div", "av-row"); cloud = MESCloud.attach({ app: "avatar", folder: "MES Apps/Avatar", what: "avatar file", title: "Avatar", defExt: "mesavatar", btnClass: "av-b", mount: park.__m, toast: function (t) { say(t); }, exts: [".mesavatar"], accept: [{ description: "MES Avatar file", accept: { "application/json": [".mesavatar"] } }], doc: function () { return doc; }, name: function () { return "my-avatars.mesavatar"; }, writeName: function (n) { return /\.mesavatar$/i.test(n || "") ? n : String(n || "my-avatars").replace(/\.[A-Za-z0-9]{1,8}$/, "") + ".mesavatar"; }, bytes: function () { doc.tried = doc.rev; return new TextEncoder().encode(backupText()); }, open: function (u8) { var n = restore(new TextDecoder().decode(u8)); if (n === false) throw new Error("That is not a MES Avatar file."); paintAll(); doc.saved = doc.rev; return doc; }, merge: function (u8) { restore(new TextDecoder().decode(u8)); doc.rev++; paintAll(); }, dirty: function () { return doc.rev !== doc.saved; }, markDirty: function () { doc.rev++; }, saved: function () { doc.saved = doc.tried || doc.rev; } }); } m.appendChild(park.__m); }
	function parkCloud() { if (park.__m) park.appendChild(park.__m); }
	function hiveBox(h) {
		var HS = window.MESHiveStore, HV = window.MESHive; if (!HS || !HV) { h.appendChild(el("p", "av-sub", "The Hive part did not load.")); return; } var msg = el("p", "av-sub", ""), r = el("div", "av-row"), list = el("div"); h.appendChild(el("p", "av-sub", "For people with a Hive account and the Hive Keychain. The copy is locked with your key first, because everything on Hive is public and stays forever.")); h.appendChild(r); h.appendChild(msg); h.appendChild(list); paint();
		function paint() { var u = HV.user && HV.user(); r.textContent = ""; if (!u) { r.appendChild(btn("Log in with Hive", function () { var n = el("input", "av-in"); n.placeholder = "Hive name"; n.setAttribute("aria-label", "Hive name"); n.autocapitalize = "off"; r.textContent = ""; r.appendChild(n); r.appendChild(btn("Log in", function () { msg.textContent = "Confirm in Keychain…"; HV.login(n.value.trim().toLowerCase().replace(/^@/, "")).then(function () { msg.textContent = ""; paint(); }, function (e) { msg.textContent = e.message || String(e); }); }, "av-b--go")); n.focus(); })); return; }
			r.appendChild(el("b", "", "@" + esc(u.name))); r.appendChild(btn("Save to Hive", function () { if (!HS.canEncrypt()) { msg.textContent = "The Keychain phone app can't lock the copy, so it would be public. Use the browser extension, or save a file."; return; } HS.save("avatar", "people", backupText(), { encrypt: true, onProgress: function (t) { msg.textContent = t; } }).then(function () { msg.textContent = "Saved to Hive, locked with your key."; }, function (e) { msg.textContent = e.message || String(e); }); }, "av-b--go")); r.appendChild(btn("Open from Hive", function () { msg.textContent = "Looking…"; HS.list(u.name, {}).then(function (l) { l = (l.saves || l).filter(function (s) { return s.app === "avatar"; }); if (!l.length) { msg.textContent = "Nothing saved there yet."; return; } HS.load(l[0]).then(function (t) { var n = restore(typeof t === "string" ? t : t.data || t.text); if (n === false) msg.textContent = "That copy could not be read."; else { closeStay(); tab("people"); say(n + " people from Hive."); } }, function (e) { msg.textContent = e.message || String(e); }); }, function (e) { msg.textContent = e.message || String(e); }); })); }
	}

	/* ================= the village ================= */
	var village = ls("mes-avatar:village"); village = village && Array.isArray(village.objs) ? L.cleanVillage(village) : L.newVillage();
	var vUndo = [], vRedo = [], vSel = null, vIn = null, vX = 200, vZoom = false, vT = 0, vGrp = ui.vg || "house", vK = 1, vOX = 0, vOY = 0, scCv = null, scKey = "", vFind = "", vDrag = null, codeMemo = {}, walks = {}, held = {}, goT = 0, goOn = false;
	function keepVillage(now) { clearTimeout(vT); if (now) return ls("mes-avatar:village", village); vT = setTimeout(function () { ls("mes-avatar:village", village); cloudChanged(); }, 400); }
	function place() { return vIn ? village.rooms[vIn] : village; } function objs() { return place().objs; }
	function snap() { vUndo.push(JSON.stringify(village)); if (vUndo.length > 60) vUndo.shift(); vRedo = []; }
	function vBack(r) { walks = {}; vDrag = null; var f = r ? vRedo : vUndo, t = r ? vUndo : vRedo; if (!f.length) return; t.push(JSON.stringify(village)); village = JSON.parse(f.pop()); if (vIn && !village.rooms[vIn]) vIn = null; vSel = null; keepVillage(); paintAll(); }
	function who(o) { var i; if (o.pid) { for (i = 0; i < store.list.length; i++) if (store.list[i].id === o.pid) return store.list[i].av; for (i = 0; i < friends.length; i++) if (friends[i].id === o.pid) return friends[i].av; } if (o.code) return codeMemo[o.code] || (codeMemo[o.code] = A.decode(o.code)); return null; }
	function vw() { return vIn ? L.ROOMW : L.W; }
	function vView() { var w = vw(), k = Math.max(H / L.H, vIn ? 0 : 0), fit = Math.min(W / w, H / L.H); if (vZoom || vIn && W / w > k) k = vZoom ? fit : W / w; if (vIn && !vZoom) k = Math.max(H / L.H, Math.min(W / w, H / L.H)); if (!vZoom) k *= vz; vK = k; var vis = W / k; vX = vis >= w ? (w - vis) / 2 : Math.max(0, Math.min(w - vis, vX)); vOX = -vX * k; vOY = H - L.H * k; if (vOY > 0) vOY = vOY / (vZoom ? 2 : 1); else { vPY = Math.max(0, Math.min(-vOY, vPY)); vOY += vPY; } }
	function sceneCanvas() { var key = JSON.stringify(vIn ? [vIn, place().wall, place().wall2, place().wallP, place().floor, place().floorT] : [village.sky, village.ground]) ; var k = Math.min(2.4, Math.ceil(Math.max(vK * D, .2) * 5) / 5); key += k; if (key !== scKey) { scKey = key; scCv = document.createElement("canvas"); scCv.width = Math.round(vw() * k); scCv.height = Math.round(L.H * k); var x = scCv.getContext("2d"); x.scale(k, k); if (vIn) S.room(x, place()); else S.village(x, village); } return scCv; }
	function drawVillage() {
		vView(); var w = vw(); C.fillStyle = vIn ? place().wall : (S.SKY[village.sky] || S.SKY.day)[1]; C.fillRect(0, 0, W, H); if (vOY > 0 || W / vK > w) { C.fillStyle = vIn ? place().floor : (S.GROUND[village.ground] || S.GROUND.grass)[2]; C.fillRect(0, vOY + L.H * vK * .5, W, H); }
		C.drawImage(sceneCanvas(), vOX, vOY, w * vK, L.H * vK); C.save(); C.translate(vOX, vOY); C.scale(vK, vK); var l = S.order(objs()), x0 = vX - 260, x1 = vX + W / vK + 260;
		l.forEach(function (o) { if (o.x < x0 || o.x > x1) return; var a = who(o); if ((o.k === "person" || o.k === "pet" || o.k === "car") && !a) return; if (o.t === "selfie") a = av; if (walks[o.id] && !walks[o.id].still) { var q = performance.now() / 95; C.save(); C.translate(o.x, o.y); C.rotate(Math.sin(q) * .045); C.translate(-o.x, -o.y - Math.abs(Math.sin(q)) * 7); S.draw(C, o, a, !!vIn); C.restore(); } else S.draw(C, o, a, !!vIn); });
		Object.keys(walks).forEach(function (id) { var g = walks[id]; C.strokeStyle = "rgba(255,255,255,.95)"; C.lineWidth = 5 / vK; C.beginPath(); C.ellipse(g.x, g.y, 20 / vK, 8 / vK, 0, 0, 7); C.stroke(); C.strokeStyle = "#7c4dea"; C.lineWidth = 2.4 / vK; C.stroke(); });
		var s = sel(); if (s) { var z = S.size(s, who(s), !!vIn), bw = z.w * z.k, bh = z.h * z.k, y = z.wall ? s.y - bh / 2 : s.y - bh; C.setLineDash([12 / vK, 8 / vK]); C.lineWidth = 3.5 / vK; C.strokeStyle = "#ffffff"; C.strokeRect(s.x - bw / 2 - 4, y - 4, bw + 8, bh + 12); C.lineDashOffset = 10 / vK; C.strokeStyle = "#7c4dea"; C.strokeRect(s.x - bw / 2 - 4, y - 4, bw + 8, bh + 12); C.setLineDash([]); C.lineDashOffset = 0; }
		if (!vIn) S.weather(C, village, calm ? 0 : performance.now()); C.restore(); if (!objs().length) { C.fillStyle = "rgba(36,24,58,.8)"; C.font = "700 17px sans-serif"; C.textAlign = "center"; C.fillText("Add something from the list", W / 2, H / 2); }
		under(s, s && S.size(s, who(s), !!vIn)); drawMap();
	}
	if (!calm) setInterval(function () { if (!document.hidden && ui.tab === "village" && !vIn && village.sky === "snow" && ov.hidden) draw(); }, 60);
	function sel() { return objs().filter(function (o) { return o.id === vSel; })[0] || null; }
	function toScene(p) { return { x: (p.x - vOX) / vK, y: (p.y - vOY) / vK }; }
	function mover(o) { return !!o && /^(person|pet|car)$/.test(o.k); }
	function vDown(p, e) {
		if (vDrag) return; var s = toScene(p), l = S.order(objs()).reverse(), h = null, c = sel(); l.some(function (o) { var a = who(o); if (mover(o) && !a) return false; if (S.hit(o, s.x, s.y, a, !!vIn)) { h = o; return true; } return false; });
		if (c && S.hit(c, s.x, s.y, who(c), !!vIn)) h = c; else if (h && mover(c)) { var d = S.find(h.k, h.t); if (d && d.flat) h = null; }      // a rug or a pond is ground for somebody who walks
		vDrag = { id: e.pointerId, p: p, last: p, s: s, o: h, x: vX, y: vPY, ox: h && h.x, oy: h && h.y, was: JSON.stringify(village), moved: false }; if (h) { delete walks[h.id]; if (vSel !== h.id) { vSel = h.id; paintVTools(); if (vGrp === "colour") paintPanel(); } drawSoon(); }
	}
	function vMove(p, e) { if (!vDrag || e.pointerId !== vDrag.id) return; var d = vDrag; d.last = p; if (!d.moved && Math.hypot(p.x - d.p.x, p.y - d.p.y) < 6) return; d.moved = true; if (d.o) { dragTo(p); go(); } else { vX = d.x - (p.x - d.p.x) / vK; vPY = d.y + p.y - d.p.y; } draw(); }
	function dragTo(p) { var d = vDrag, s = toScene(p); move(d.o, d.ox + s.x - d.s.x, d.oy + s.y - d.s.y); }
	function vUp(p, e) {
		if (!vDrag || e.pointerId !== vDrag.id) return; var d = vDrag, o = sel(); vDrag = null;
		if (d.o && d.moved) { vUndo.push(d.was); if (vUndo.length > 60) vUndo.shift(); vRedo = []; keepVillage(); paintActs(); }
		else if (!d.o && !d.moved && o && e.type === "pointerup") { if (mover(o)) walkTo(o, d.s.x, d.s.y); else { vSel = null; paintVTools(); if (vGrp === "colour") paintPanel(); } }
		drawSoon();
	}
	/* walking: tap the ground, hold an arrow (key or button), or drag. One loop does all of it and the edge scrolling of a drag. */
	var HELD = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
	function walkTo(o, x, y) { var t = { k: o.k, t: o.t, x: o.x, y: o.y }; move(t, x, y); snap(); paintActs(); if (calm) { o.x = t.x; o.y = t.y; watch(o); keepVillage(); drawSoon(); return; } walks[o.id] = { x: t.x, y: t.y }; go(); }
	function watch(o) { vX = L.follow(vX, W / vK, vw(), o.x, 90 / vK); if (vz > 1) { var top = L.follow(-vOY / vK, H / vK, L.H, o.y - 60, 100 / vK); vPY = -top * vK - (H - L.H * vK); } }
	function hold(k, v) { if (held[k]) return; if (sel() && !Object.keys(held).length) { snap(); paintActs(); delete walks[vSel]; } held[k] = v; stepHeld(.03); draw(); go(); }
	function letGo(k) { if (!Object.keys(held).length) return; if (k) delete held[k]; else held = {}; if (!Object.keys(held).length) { keepVillage(); drawSoon(); } }
	function stepHeld(dt) { var x = 0, y = 0, k, o = sel(); for (k in held) { x += held[k][0] * (held[k][2] || 1); y += held[k][1] * (held[k][2] || 1); } if (!x && !y) return; if (o) { o.fx = (o.fx === undefined ? o.x : o.fx) + x * dt * 330; o.fy = (o.fy === undefined ? o.y : o.fy) + y * dt * 240; var a = o.fx, b = o.fy; delete o.fx; delete o.fy; move(o, a, b, 1); watch(o); } else vX += x * dt * 900; }
	function stopAll() { var id, was = Object.keys(walks).length; for (id in walks) { objs().forEach(function (o) { if (o.id === id) { o.x = walks[id].x; o.y = walks[id].y; } }); } walks = {}; held = {}; if (vDrag && vDrag.o && vDrag.moved) was = 1; vDrag = null; if (was) keepVillage(); }
	function go() { if (goOn) return; goOn = true; goT = performance.now(); frame(tick); }
	function tick() {
		var t = performance.now(), dt = Math.min(.06, (t - goT) / 1000), busy = false, d = vDrag; goT = t; if (ui.tab !== "village") { goOn = false; return; }
		objs().forEach(function (o) { var g = walks[o.id]; if (!g) return; if (L.walk(o, g.x, g.y, dt * 430)) { delete walks[o.id]; o.x = Math.round(o.x); o.y = Math.round(o.y); keepVillage(); } else busy = true; if (o.id === vSel && !(d && !d.o)) watch(o); });
		if (Object.keys(held).length) { busy = true; stepHeld(dt); }
		if (d && d.o && d.moved) { var e = d.last.x < 34 ? -1 : d.last.x > W - 34 ? 1 : 0; busy = true; if (e) { vX += e * dt * 620; vView(); dragTo(d.last); } }
		draw(); if (busy) frame(tick); else goOn = false;
	}
	function move(o, x, y, fine) { var d = S.find(o.k, o.t), wall = d && d.wall, r = fine ? function (v) { return Math.round(v * 10) / 10; } : Math.round; o.x = r(Math.max(0, Math.min(vw(), x))); o.y = r(wall ? Math.max(70, Math.min(vIn ? S.FLOORY - 60 : L.H, y)) : Math.max(o.k === "item" && /hotair|rainbow|balloons/.test(o.t) ? 120 : vIn ? S.FLOORY + 8 : L.HORIZON + 26, Math.min(L.H - 6, y))); }
	function vAdd(o) {
		if (objs().length >= L.MAXOBJ) { say("This place is full: take something away first."); return; } snap(); o.id = L.uid(); o.s = o.s || 1; var mid = vX + Math.min(W / vK, vw()) / 2, d = S.find(o.k, o.t); if (o.pid && !o.code) { var a = who(o); if (a) o.code = A.encode(a); } move(o, mid + (Math.random() * 2 - 1) * Math.min(160, W / vK / 4), d && d.wall ? 250 : o.k === "house" ? 560 : vIn ? 740 : o.k === "car" ? 790 : 690 + Math.random() * 120); objs().push(o); vSel = o.id; keepVillage(); paintActs(); paintVTools(); drawSoon(); say(d ? d.label + ": drag it where you want it." : o.k === "person" ? "Drag them, or tap where to walk." : "Drag it, or tap the ground: it goes there.", 2600);
	}
	function paintVTools() {
		var o = sel(); vtools.textContent = ""; vtools.hidden = ui.tab !== "village" || !o; pad.hidden = vtools.hidden; layFloats(); if (vtools.hidden) return; function t(l, f, title, c) { var b = btn(l, f, "av-ib" + (c ? " " + c : ""), title); b.setAttribute("aria-label", title); vtools.appendChild(b); } function up(fn) { return function () { snap(); fn(); keepVillage(); paintActs(); drawSoon(); }; }
		if (o.k === "house") { var g = btn("🚪 Go inside", function () { goIn(o.id); }, "av-b--go"); vtools.appendChild(g); } t("−", up(function () { o.s = Math.max(.4, Math.round(o.s * 87) / 100); }), "Smaller"); t("+", up(function () { o.s = Math.min(2.6, Math.round(o.s * 115) / 100); }), "Bigger"); t("⇄", up(function () { if (o.f) delete o.f; else o.f = 1; }), "Turn around");
		if (S.find(o.k, o.t)) t("🎨", function () { vGrp = "colour"; paintPanel(); if (panel.dataset.narrow || W < 700) panel.scrollIntoView({ block: "nearest" }); }, "Colours"); t("⧉", up(function () { var n = JSON.parse(JSON.stringify(o)); n.id = L.uid(); move(n, o.x + 70, o.y + 10); objs().push(n); vSel = n.id; setTimeout(paintVTools, 0); }), "One more"); if (o.k === "person" && store.list.some(function (x) { return x.id === o.pid; })) t("✎", function () { choose(o.pid); tab("make"); }, "Change this person"); t("🗑", up(function () { place().objs = objs().filter(function (x) { return x !== o; }); if (o.k === "house") delete village.rooms[o.id]; vSel = null; setTimeout(paintVTools, 0); }), "Take it away", "av-b--bad"); t("✓", function () { vSel = null; paintVTools(); if (vGrp === "colour") paintPanel(); drawSoon(); }, "Done");
	}
	function goIn(id) { stopAll(); if (!village.rooms[id]) village.rooms[id] = L.newRoom(); vIn = id; vSel = null; vX = 0; vZoom = false; vz = 1; vPY = 0; vGrp = "furn"; vFind = ""; keepVillage(); paintAll(); }
	function goOut() { stopAll(); var h = village.objs.filter(function (o) { return o.id === vIn; })[0]; vIn = null; vz = 1; vPY = 0; vSel = null; vGrp = "house"; vFind = ""; if (h) vX = h.x - W / vK / 2; paintAll(); }
	function vKey(e) {
		var o = sel(); if (e.key === "Escape" && (o || vIn)) { if (o) { vSel = null; paintVTools(); if (vGrp === "colour") paintPanel(); drawSoon(); } else goOut(); e.stopPropagation(); return true; } if (HELD[e.key]) { hold(e.key, HELD[e.key].concat(e.shiftKey ? 2.5 : 1)); return true; }
		if (!o) return false; if (e.key === "Delete" || e.key === "Backspace") { snap(); place().objs = objs().filter(function (x) { return x !== o; }); if (o.k === "house") delete village.rooms[o.id]; vSel = null; paintVTools(); if (vGrp === "colour") paintPanel(); } else if (e.key === "+" || e.key === "=") { snap(); o.s = Math.min(2.6, o.s * 1.1); } else if (e.key === "-") { snap(); o.s = Math.max(.4, o.s / 1.1); } else return false; keepVillage(); paintActs(); drawSoon(); return true;
	}
	function villagePanel() {
		if (vIn) { var r = el("div", "av-row"); r.appendChild(btn("‹ Back to the village", goOut, "av-b--go")); panel.appendChild(r); }
		var G = vIn ? [["furn", "Furniture"], ["person", "People"], ["pet", "Pets"], ["wall", "Walls & floor"]] : [["house", "Houses"], ["item", "Garden & street"], ["person", "People"], ["pet", "Pets"], ["car", "Cars"], ["sky", "Sky & ground"]]; var o = sel(); if (o && S.find(o.k, o.t)) G.push(["colour", "🎨 Colours"]); if (!G.some(function (g) { return g[0] === vGrp; })) vGrp = G[0][0]; panel.appendChild(pills(G, vGrp, function (v) { vGrp = v; ui.vg = v; vFind = ""; keepUi(); paintPanel(); }, "What to add"));
		if (vGrp === "colour") { var d = S.find(o.k, o.t); panel.appendChild(el("h2", "av-h", esc(d.label))); ["c", "c2", "c3"].slice(0, d.n).forEach(function (k, i) { panel.appendChild(swatches(k, o.k === "house" ? ["Walls", "Roof", "Door"][i] : ["Colour", "Second colour", "Third colour"][i], "", function () { return o[k] || d[k]; }, function (v) { snap(); o[k] = v; keepVillage(); paintActs(); drawSoon(); })); }); return; }
		if (vGrp === "sky") { panel.appendChild(el("p", "av-colh", "Sky")); panel.appendChild(pills(Object.keys(S.SKY).map(function (k) { return [k, S.SKY[k][0]]; }), village.sky, function (v) { snap(); village.sky = v; keepVillage(); paintPanel(); paintActs(); drawSoon(); })); panel.appendChild(el("p", "av-colh", "Ground")); panel.appendChild(pills(Object.keys(S.GROUND).map(function (k) { return [k, S.GROUND[k][0]]; }), village.ground, function (v) { snap(); village.ground = v; keepVillage(); paintPanel(); paintActs(); drawSoon(); })); panel.appendChild(btn("Start the village again", function () { snap(); village = L.newVillage(); vSel = null; keepVillage(); paintAll(); }, "av-b--bad", "Undo brings it back")); return; }
		if (vGrp === "wall") { var R = place(); function set(k) { return function (v) { snap(); R[k] = v; keepVillage(); paintActs(); drawSoon(); }; } panel.appendChild(swatches("wall", "Wall", "", function () { return R.wall; }, set("wall"))); panel.appendChild(el("p", "av-colh", "Wallpaper")); panel.appendChild(pills("plain stripe vert dots bigdots hearts stars flowers plaid checker zigzag clouds cherry galaxy".split(" ").map(function (k) { return [k, A.options.pat.filter(function (p) { return p.id === k; })[0].label]; }), R.wallP, function (v) { set("wallP")(v); paintPanel(); })); panel.appendChild(swatches("wall2", "Wallpaper pattern", "", function () { return R.wall2; }, set("wall2"))); panel.appendChild(el("p", "av-colh", "Floor")); panel.appendChild(pills(Object.keys(S.FLOOR).map(function (k) { return [k, S.FLOOR[k]]; }), R.floorT, function (v) { set("floorT")(v); paintPanel(); })); panel.appendChild(swatches("floor", "Floor colour", "", function () { return R.floor; }, set("floor"))); return; }
		var box = el("div", "av-opts"), list = { house: S.HOUSE, item: S.ITEM, furn: S.FURN }[vGrp]; if (list && list.length > 9) { var s = el("input", "av-search"); s.type = "search"; s.placeholder = "Search " + list.length + " things…"; s.setAttribute("aria-label", "Search things"); s.value = vFind; s.addEventListener("input", function () { vFind = s.value; fill(); }); panel.appendChild(s); } panel.appendChild(box);
		function one(label, draw, fn) { var b = el("button", "av-o"), c = el("canvas"); b.appendChild(c); b.appendChild(document.createTextNode(label)); b.addEventListener("click", fn); box.appendChild(b); thumb(c, draw); }
		function fill() {
			box.textContent = ""; clearThumbs(); var n = 0; if (list) { list.forEach(function (d) { if (vFind && d.label.toLowerCase().indexOf(vFind.toLowerCase().trim()) < 0) return; n++; one(d.label, function (x, z) { S.thumb(x, vGrp, d.id, z); }, function () { vAdd({ k: vGrp, t: d.id }); }); }); if (!n) box.appendChild(el("p", "av-none", "Nothing called that.")); }
			else if (vGrp === "person") { store.list.concat(friends).forEach(function (it) { one(it.av.name || "No name", function (x, z) { A.draw(x, it.av, 0, 0, z, { crop: "bust" }); }, function () { vAdd({ k: "person", pid: it.id }); }); }); one("New person", function (x, z) { x.fillStyle = "#a98be0"; x.font = "700 " + z * .6 + "px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("+", z / 2, z / 2); }, function () { tab("make"); starterWin(); }); }
			else A.options[vGrp].forEach(function (q) { if (q.id === "none") return; var a = {}; a[vGrp] = q.id; if (av && vGrp === "pet") { a.petC = av.pet === q.id ? av.petC : A.defaults().petC; a.petC2 = av.pet === q.id ? av.petC2 : "#ffffff"; } if (vGrp === "car") { a.carC = av && av.car === q.id ? av.carC : L.CLOTH[5 + n++ * 7 % 20]; a.carC2 = av && av.car === q.id ? av.carC2 : "#ffffff"; } one(q.label, function (x, z) { A.part(x, a, vGrp, 0, 0, z); }, function () { vAdd({ k: vGrp, code: A.encode(a) }); }); });
			paintThumbs();
		}
		fill(); if (vGrp === "pet" || vGrp === "car") panel.appendChild(el("p", "av-sub", "Colours: change your own pet or car under Create, then add it here."));
	}
	function villagePicture() { var c = document.createElement("canvas"), w = vw(), k = vIn ? 1.4 : 1, x; c.width = w * k; c.height = L.H * k; x = c.getContext("2d"); x.scale(k, k); if (vIn) S.room(x, place()); else S.village(x, village); S.order(objs()).forEach(function (o) { var a = who(o); if ((o.k === "person" || o.k === "pet" || o.k === "car") && !a) return; if (o.t === "selfie") a = av; S.draw(x, o, a, !!vIn); }); if (!vIn) S.weather(x, village, 0); out(c, (vIn ? "my-room" : "my-village") + ".png"); }

	/* ================= the floating boxes: name bar, map, arrows ================= */
	// each can be dragged by its handle and folded to one small button; the place is a share of the free room, so a smaller window never loses them
	var mapBox = $("av-map"), mapC = $("av-mapc"), pad = $("av-pad"), FL = { top: { el: $("av-top"), x: .5, y: 0 }, map: { el: mapBox, x: 0, y: 1 }, pad: { el: pad, x: 1, y: 1 } }, mapT = 0, mapCv = null, mapR = L.H / L.W;
	Object.keys(FL).forEach(function (k) {
		var f = FL[k], g = f.el.querySelector(".av-grab"), fold = f.el.querySelector(".av-fold"), d = null, was = ui.fl && ui.fl[k]; if (was && isFinite(was.x) && isFinite(was.y)) { f.x = +was.x; f.y = +was.y; f.off = !!was.off; f.w = +was.w || 0; }
		function put(x, y) { var q = L.floatOf(x, y, room(f), H, f.el.offsetWidth, f.el.offsetHeight, 6); f.x = q.x; f.y = q.y; lay(f); }
		g.addEventListener("pointerdown", function (e) { if (e.button || d) return; e.preventDefault(); e.stopPropagation(); g.focus({ preventScroll: true }); try { g.setPointerCapture(e.pointerId); } catch (x) { } d = { id: e.pointerId, x: e.clientX - f.el.offsetLeft, y: e.clientY - f.el.offsetTop }; f.el.classList.add("is-drag"); });
		g.addEventListener("pointermove", function (e) { if (d && e.pointerId === d.id) put(e.clientX - d.x, e.clientY - d.y); }); function end(e) { if (!d || e.pointerId !== d.id) return; d = null; f.el.classList.remove("is-drag"); keepFl(); } g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
		g.addEventListener("dblclick", function () { f.x = { top: .5, map: 0, pad: 1 }[k]; f.y = k === "top" ? 0 : 1; lay(f); keepFl(); });
		g.addEventListener("keydown", function (e) { var m = HELD[e.key]; if (!m) return; e.preventDefault(); e.stopPropagation(); put(f.el.offsetLeft + m[0] * 20, f.el.offsetTop + m[1] * 20); keepFl(); });
		fold.addEventListener("click", function () { f.off = !f.off; paintFold(f, fold); lay(f); keepFl(); drawSoon(); }); paintFold(f, fold);
	});
	function paintFold(f, b) { f.el.classList.toggle("is-off", !!f.off); b.textContent = f.off ? b.dataset.ico : "\u2212"; b.title = (f.off ? "Show " : "Hide ") + b.dataset.what; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!f.off)); }
	function keepFl() { ui.fl = {}; Object.keys(FL).forEach(function (k) { var f = FL[k]; ui.fl[k] = { x: +f.x.toFixed(4), y: +f.y.toFixed(4), off: f.off ? 1 : 0, w: f.w || 0 }; }); keepUi(); }
	function room(f) { return f === FL.top && stage.classList.contains("is-narrow") ? W - (H < 400 ? 82 : 42) : W; }      // the name bar leaves the zoom buttons free
	function lay(f) { if (f.el.hidden) return; if (f === FL.map) { mapR = L.H / vw(); var w = L.mapWidth(f.w, W, H, mapR, 34); mapC.style.width = w + "px"; mapC.style.height = Math.round(w * mapR) + "px"; } var p = L.floatAt(f, room(f), H, f.el.offsetWidth, f.el.offsetHeight, 6); f.el.style.left = p.x + "px"; f.el.style.top = p.y + "px"; }
	// on a small picture the arrows are a cross, so the map and the arrows fit side by side; a box over the chosen person goes see-through
	function under(s, z) { var b = null; if (s) { var bw = z.w * z.k * vK, bh = z.h * z.k * vK, x = s.x * vK + vOX - bw / 2, y = (z.wall ? s.y * vK - bh / 2 : s.y * vK - bh) + vOY; b = [x, y, x + bw, y + bh]; } [mapBox, pad].forEach(function (e) { e.classList.toggle("is-under", !!b && !e.hidden && e.offsetLeft < b[2] && e.offsetLeft + e.offsetWidth > b[0] && e.offsetTop < b[3] && e.offsetTop + e.offsetHeight > b[1]); }); }
	function layFloats() { if (!W) return; stage.classList.toggle("is-small", W < 560); lay(FL.top); lay(FL.map); lay(FL.pad); }
	(function () {      // the corner of the map: the left bottom corner stays where it is
		var z = $("av-mapz"), f = FL.map, d = null; function to(w) { var b = mapBox.offsetTop + mapBox.offsetHeight, x = mapBox.offsetLeft; f.w = L.mapWidth(Math.max(118, w), W, H, mapR, 34); lay(f); var q = L.floatOf(x, b - mapBox.offsetHeight, W, H, mapBox.offsetWidth, mapBox.offsetHeight, 6); f.x = q.x; f.y = q.y; lay(f); mapT = 0; draw(); }
		z.addEventListener("pointerdown", function (e) { if (e.button || d) return; e.preventDefault(); e.stopPropagation(); z.focus({ preventScroll: true }); try { z.setPointerCapture(e.pointerId); } catch (x) { } d = { id: e.pointerId, x: e.clientX, y: e.clientY, w: mapC.offsetWidth }; });
		z.addEventListener("pointermove", function (e) { if (d && e.pointerId === d.id) { var a = e.clientX - d.x, b = (d.y - e.clientY) / mapR; to(d.w + (Math.abs(a) > Math.abs(b) ? a : b)); } }); function end(e) { if (d && e.pointerId === d.id) { d = null; keepFl(); } } z.addEventListener("pointerup", end); z.addEventListener("pointercancel", end);
		z.addEventListener("dblclick", function () { f.w = 0; to(L.mapWidth(0, W, H, mapR, 34)); f.w = 0; keepFl(); }); z.addEventListener("keydown", function (e) { var m = HELD[e.key]; if (!m) return; e.preventDefault(); e.stopPropagation(); to(mapC.offsetWidth + (m[0] - m[1]) * 20); keepFl(); });
		var on = null; function look(e) { var r = mapC.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * vw(); if (vZoom) { vZoom = false; paintActs(); vView(); } vX = x - W / vK / 2; draw(); }
		mapC.addEventListener("pointerdown", function (e) { if (e.button || on !== null) return; e.preventDefault(); e.stopPropagation(); on = e.pointerId; try { mapC.setPointerCapture(on); } catch (x) { } look(e); }); mapC.addEventListener("pointermove", function (e) { if (e.pointerId === on) look(e); }); function off(e) { if (e.pointerId === on) on = null; } mapC.addEventListener("pointerup", off); mapC.addEventListener("pointercancel", off);
	})();
	function drawMap() {      // the picture of the whole place is redrawn a few times a second at most; the frame and the dots every time
		if (mapBox.hidden || FL.map.off) return; var w = Math.round(mapC.offsetWidth * D), h = Math.round(mapC.offsetHeight * D), t = performance.now(), k = w / vw(), key = w + "|" + vIn; if (!w || !h) return; if (mapC.width !== w || mapC.height !== h) { mapC.width = w; mapC.height = h; }
		if (!mapCv || mapCv.__k !== key || t - mapT > 300) { mapT = t; mapCv = mapCv || document.createElement("canvas"); mapCv.width = w; mapCv.height = h; mapCv.__k = key; var m = mapCv.getContext("2d"); m.drawImage(sceneCanvas(), 0, 0, w, h); m.scale(k, k); S.order(objs()).forEach(function (o) { if (o.k === "person") return; var a = who(o); if (mover(o) && !a) return; S.draw(m, o, o.t === "selfie" ? av : a, !!vIn); }); clearTimeout(drawMap.t); }
		else { clearTimeout(drawMap.t); drawMap.t = setTimeout(function () { mapT = -1e9; drawSoon(); }, 340); }
		var x = mapC.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(mapCv, 0, 0); objs().forEach(function (o) { if (o.k !== "person" && o.id !== vSel) return; if (mover(o) && !who(o)) return; x.beginPath(); x.arc(o.x * k, o.y * k - 3 * D, (o.id === vSel ? 4.6 : 3.4) * D, 0, 7); x.fillStyle = o.id === vSel ? "#7c4dea" : "#ff5d8f"; x.fill(); x.lineWidth = 1.5 * D; x.strokeStyle = "#ffffff"; x.stroke(); });
		var vis = Math.min(vw(), W / vK), a = Math.max(0, vX) * k; x.fillStyle = "rgba(20,8,46,.38)"; x.fillRect(0, 0, a, h); x.fillRect(a + vis * k, 0, w, h); x.lineWidth = 2 * D; x.strokeStyle = "#ffffff"; x.strokeRect(a + D, D, Math.max(4, vis * k - 2 * D), h - 2 * D);
	}
	pad.querySelectorAll(".av-go").forEach(function (b, i) {
		var v = b.dataset.d.split(",").map(Number), k = "pad" + i; b.addEventListener("pointerdown", function (e) { if (e.button) return; e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (x) { } b.classList.add("is-on"); hold(k, v); }); function up2() { b.classList.remove("is-on"); letGo(k); } b.addEventListener("pointerup", up2); b.addEventListener("pointercancel", up2); b.addEventListener("lostpointercapture", up2); b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		b.addEventListener("click", function (e) { if (e.detail) return; hold(k, v); letGo(k); });      // Enter or space
	});
	/* ---------- scrolling and sharing the height ---------- */
	function panStage() { stage.classList.toggle("is-pan", ui.tab === "people" || ui.tab === "friends" || ui.tab === "make" && ui.cat !== "gems" && look.z === 1); }
	stage.addEventListener("wheel", function (e) {
		if (!ov.hidden || grid.contains(e.target) || ui.tab === "games") return; var fill = app.classList.contains("mes-pfill"), u = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 300 : 1, dx = e.deltaX * u, dy = e.deltaY * u;
		if (e.ctrlKey || !e.shiftKey && Math.abs(dy) >= Math.abs(dx) && (fill || stage.contains(document.activeElement))) {      // the wheel zooms when the picture fills the window or was clicked; else the page scrolls. Ctrl + wheel = two fingers on a touchpad
			if (!e.ctrlKey && dy > 0 && (ui.tab === "village" ? vz : look.z) <= 1 && !fill) return; e.preventDefault(); var q = at(e); zoomBy(Math.exp(-Math.max(-120, Math.min(120, dy)) * (e.ctrlKey ? .012 : .0022)), q.x, q.y); return;
		}
		if (ui.tab === "village" && !vZoom && (dx || e.shiftKey && dy)) { e.preventDefault(); vX += (dx || dy) / vK; draw(); }
	}, { passive: false });
	// the bar under the picture (main_js/height-grip.js) sets --mes-gh on the picture only: the choices beside it take the same height
	function sameHeight() { var h = stage.style.getPropertyValue("--mes-gh"); if (h !== panel.style.getPropertyValue("--mes-gh")) { if (h) panel.style.setProperty("--mes-gh", h); else panel.style.removeProperty("--mes-gh"); } } sameHeight(); if (window.MutationObserver) new MutationObserver(sameHeight).observe(stage, { attributes: true, attributeFilter: ["style"] });
	(function () {      // Fill window on an upright phone or tablet: the line between picture and choices
		var d = null; function set(v, done) { if (v) { v = Math.max(20, Math.min(80, v)); app.style.setProperty("--av-sp", v.toFixed(1)); } else app.style.removeProperty("--av-sp"); ui.sp = v || 0; if (done) keepUi(); drawSoon(); } if (ui.sp > 0) set(+ui.sp);
		function now() { return stage.offsetHeight / Math.max(1, stage.offsetHeight + panel.offsetHeight) * 100; }
		split.addEventListener("pointerdown", function (e) { if (e.button || d) return; e.preventDefault(); try { split.setPointerCapture(e.pointerId); } catch (x) { } d = { id: e.pointerId, y: e.clientY, h: stage.offsetHeight, all: stage.offsetHeight + panel.offsetHeight }; }); split.addEventListener("pointermove", function (e) { if (d && e.pointerId === d.id) set((d.h + e.clientY - d.y) / d.all * 100); }); function end(e) { if (d && e.pointerId === d.id) { d = null; keepUi(); } } split.addEventListener("pointerup", end); split.addEventListener("pointercancel", end);
		split.addEventListener("dblclick", function () { set(0, 1); }); split.addEventListener("keydown", function (e) { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); set(now() + (e.key === "ArrowDown" ? 5 : -5), 1); } else if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); set(0, 1); } });
	})();

	/* ================= start ================= */
	if (window.MESPanel) setPanel(); else window.addEventListener("DOMContentLoaded", setPanel); var hadPanel = false;
	function setPanel() { if (hadPanel || !window.MESPanel) return; hadPanel = true; if (APP) { app.classList.add("mes-pfill"); MESPanel.side(app, { stage: stage, open: function () { return true; }, onChange: function () { frame(function () { size(); draw(); paintPanel(); }); } }).apply(); return; } MESPanel.add(app, { bar: $("av-bar"), stage: stage, title: "Avatar maker", remember: "avatar", step: false, onChange: function () { frame(function () { size(); draw(); paintPanel(); }); } }); }
	if (window.ResizeObserver) new ResizeObserver(function () { drawSoon(); if (games && ui.tab === "games") games.resize(); }).observe(stage); window.addEventListener("resize", drawSoon);
	function fromHash() { var m = /[#&]f=(A1[\w-]+)/.exec(location.hash); if (!m) return false; var a = A.decode(m[1]); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { } if (!a) { say("That link is not complete. Ask your friend to send it again.", 5000); return false; } ui.tab = "make"; paintAll(); friendWin(a); return true; }
	window.addEventListener("hashchange", fromHash);
	if (!/^(make|people|village|friends|games)$/.test(ui.tab)) ui.tab = "make"; if (!fromHash()) paintAll();
	window.MESAvatarPage = { get look() { return { z: look.z, x: look.x, y: look.y, vz: vz, hand: handOn() }; }, zoomBy: zoomBy, get games() { return games; }, turn: function (y) { turn = turnTo = y; awake = performance.now(); draw(); }, get av() { return av; }, set: setAv, draw: draw, tab: tab, ui: ui, get village() { return village; }, get friends() { return friends; }, readFile: readFile, open: function (t) { var a = L.readShare(t); if (a) friendWin(a); }, wins: { words: wordsWin, photo: photoWin, picture: pictureWin, share: shareWin, backup: backupWin, starter: starterWin }, toStage: toStage, get v() { return { sel: vSel, x: vX, k: vK, ox: vOX, oy: vOY, inside: vIn, walks: Object.keys(walks).length }; }, select: function (id) { vSel = id; paintVTools(); drawSoon(); }, goIn: goIn, back: function () { if (!ov.hidden && !(ov.__stay && !av)) { closeWin(); return true; } if (vIn) { goOut(); return true; } if (ui.tab === "games" && games && games.back()) return true; if (ui.tab !== "make" && av) { tab("make"); return true; } return false; } };
})();
