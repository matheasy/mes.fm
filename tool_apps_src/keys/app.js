/* MES Keys (mes.fm/keys): the page. The vault itself is lib.js (MESVault), reading files / pictures is import.js (KVIn).
   Rules kept here: secrets are only in memory while the vault is open; nothing about them goes into the address, localStorage, the console or
   a request; whatever is stored or synced is the sealed vault file. window.KVApp (phone / desktop apps) can add: bio, clip, save, print, shield. */
(function () {
	"use strict";
	var S = window.MESVault, I = window.KVIn, PW = window.MESPw, X = window.KVApp || {}, READER = "/keys/js/reader-html.js?v=5";
	var $ = function (i) { return document.getElementById(i); }, R = $("kv"), A = $("kv-app"), DL = $("kv-dlgs"); if (!R || !A) return;
	if (window.hashwasm) S.argon2 = window.hashwasm.argon2id;
	function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	var G = window.KVRole, KINDS = { key: ["🔑", "Private key"], phrase: ["🌱", "Recovery phrase"], password: ["🔒", "Password"], ssh: ["🖥️", "SSH / server key"], note: ["📝", "Note"], file: ["📄", "File"], picture: ["🖼️", "Picture"] };
	var PREF = "mes-keys:prefs", prefs = { idle: 10, hide: true, clip: 30, last: "" }; try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || "{}")); } catch (e) { }
	function savePrefs() { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) { } }
	var D = null, v = null, demo = false;         // D = the vault file that is loaded (sealed), v = the open session or null
	var ui = { view: "items", sel: "", q: "", f: "", open: null, shown: false, tw: {} };
	var last = Date.now(), quietUntil = 0, cloud = null, urls = [];
	var phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || "") && navigator.maxTouchPoints > 1), ios = phone && !/Android/.test(navigator.userAgent);
	function d8(t) { return t ? new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : ""; }
	function iso(t) { var d = new Date(t || Date.now()), p = function (x) { return (x < 10 ? "0" : "") + x; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
	function kb(n) { return n < 1024 ? n + " bytes" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
	function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : d8(t); }
	function many(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

	/* ---------- messages and windows ---------- */
	var tT = 0; function toast(t, bad, act, fn) {
		var e = $("kv-toast"); e.innerHTML = "<span>" + esc(t) + "</span>" + (act ? '<button type="button" class="kv-link">' + esc(act) + "</button>" : ""); e.className = "kv-toast" + (bad ? " is-bad" : ""); e.hidden = false; clearTimeout(tT); tT = setTimeout(function () { e.hidden = true; }, bad ? 9000 : act ? 7000 : 3800);
		if (act) e.lastChild.onclick = function () { e.hidden = true; fn(); };
	}
	function oops(e) { if (!e || e.name === "AbortError" || e.code === "cancel" || e.code === "abort") return; toast(e.message || String(e), true); }
	var stack = [];
	/* o = {title, html, wide, cls, act(name, element, box), close(value)}; returns {el, close, find}. Esc closes the top one. */
	function win(o) {
		var w = document.createElement("div"), from = document.activeElement; w.className = "kv-modal" + (o.cls ? " " + o.cls : ""); w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); w.setAttribute("aria-label", o.title);
		w.innerHTML = '<div class="kv-box' + (o.wide ? " is-wide" : "") + '"><div class="kv-bar"><h3>' + esc(o.title) + '</h3><button type="button" class="kv-x" data-a="x" aria-label="Close">✕</button></div><div class="kv-in">' + o.html + "</div></div>";
		var me = { el: w, add: !!o.add, find: function (q) { return w.querySelector(q); }, close: function (val) { var i = stack.indexOf(me); if (i < 0) return; stack.splice(i, 1); w.remove(); if (o.close) o.close(val); if (from && from.isConnected) try { from.focus({ preventScroll: true }); } catch (e) { } } };
		w.addEventListener("click", function (e) { if (e.target === w && !o.sticky) return me.close(); var b = e.target.closest("[data-a]"); if (!b || !w.contains(b) || b.disabled) return; var a = b.getAttribute("data-a"); if (a === "x") return me.close(); if (/^(INPUT|SELECT|TEXTAREA)$/.test(b.tagName)) return; if (o.act) o.act(a, b, me, e); });
		w.addEventListener("submit", function (e) { e.preventDefault(); if (o.act) o.act("ok", e.target, me, e); });
		w.addEventListener("keydown", function (e) { if (e.key !== "Tab") return; var f = [].filter.call(w.querySelectorAll("button,input,select,textarea,a[href]"), function (x) { return !x.disabled && x.getClientRects().length; }); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } });
		DL.appendChild(w); stack.push(me); if (o.ready) o.ready(me);
		var f = w.querySelector("[autofocus]") || (phone ? null : w.querySelector(".kv-in input:not([type=checkbox]):not([type=radio]):not([type=file]),.kv-in textarea,.kv-in button")); if (f) f.focus(); return me;
	}
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && stack.length && !document.querySelector(".mes-pp, #mes-pp, .ss-panel:not([hidden])")) { e.preventDefault(); e.stopImmediatePropagation(); stack[stack.length - 1].close(); } }, true);
	function ask(title, html, yes, danger) { return new Promise(function (res) { win({ title: title, html: "<div>" + html + '</div><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button type="button" class="tu-btn tu-btn--primary' + (danger ? " kv-danger" : "") + '" data-a="yes">' + esc(yes) + "</button></div>", act: function (a, b, w) { if (a === "yes") { res(true); w.close(true); } }, close: function (x) { if (!x) res(false); } }); }); }
	function pwField(id, label, o) { o = o || {}; return '<div class="kv-f"><label for="' + id + '">' + esc(label) + '</label><div class="kv-pw"><input class="tu-input" type="password" id="' + id + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-bwignore' + (o.auto ? " autofocus" : "") + ">" + (o.fresh ? "" : '<button type="button" class="kv-eye kv-pwcam" data-pwcam="' + id + '" title="Read the password with the camera" aria-label="Read the password with the camera">📷</button>') + '<button type="button" class="kv-eye" data-eye="' + id + '" aria-label="Show or hide what is typed">Show</button></div></div>'; }
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-eye]"); if (!b) return; var i = $(b.getAttribute("data-eye")), on = i.type === "password"; i.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show"; });
	/* ---------- the key file (optional): a password can need a small file as well, see lib.js ----------
	   KF_LIVE: the button that turns it on. MES Keys 1.0 can't open such a vault, so it stays off until 1.1 is out on every platform
	   (claude-notes/keys.md, "Release of 1.1"). Opening a vault that has a key file always works. */
	var KF_LIVE = false, KF_ON = KF_LIVE || (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && !window.Capacitor && !X.app);
	var KFS = [];      // key files chosen since the last lock: only in memory, never stored
	function kfHave(f) { var ids = S.keyFiles(f); return KFS.filter(function (k) { return ids.indexOf(k.id) >= 0; })[0]; }
	function kfAdd(k) { if (!KFS.some(function (x) { return x.id === k.id; })) KFS.push(k); return k; }
	function kfForget() { KFS.forEach(function (k) { S.wipe(k.key); }); KFS = []; }
	function kfPick() { return pickFiles("", false).then(function (f) { if (!f.length) throw S.fail("cancel", ""); return bytesOf(f[0]); }).then(function (b) { var k = S.readKeyFile(b); if (!k) throw new Error("That is not a MES Keys key file. Its name starts with \"MES key file\"."); return k; }); }
	function kfIn(f) { var h = kfHave(f); return '<b class="kv-lab">Key file' + (h || S.fileOnly(f) ? "" : " (if your password goes with one)") + '</b><div class="kv-row">' + (h ? '<span class="kv-chip is-ok">✓ The key file is here</span>' : '<button type="button" class="tu-btn tu-btn--ghost" data-kfpick>📎 Choose the key file</button>') + "</div>"; }
	/* the row to choose the key file, only for a vault that has one */
	function kfField(f) { return f && S.keyFiles(f).length ? '<div class="kv-f kv-kf" data-ids="' + S.keyFiles(f).join(" ") + '">' + kfIn(f) + "</div>" : ""; }
	function kfTake(k) {
		var rows = [].filter.call(R.querySelectorAll(".kv-kf"), function (x) { return x.getAttribute("data-ids").split(" ").indexOf(k.id) >= 0; }); if (!rows.length) return toast("That key file belongs to another vault.", true);
		kfAdd(k); if ($("kv-ue")) $("kv-ue").textContent = ""; rows.forEach(function (x) { x.innerHTML = '<b class="kv-lab">Key file</b><div class="kv-row"><span class="kv-chip is-ok">✓ The key file is here</span></div>'; });
	}
	R.addEventListener("click", function (e) { if (e.target.closest("[data-kfpick]")) kfPick().then(kfTake).catch(oops); });

	/* asks for a password (and the key file, if the vault file f has one); test(pw) -> Promise; resolves with [pw, result] or null */
	function askPass(title, html, test, yes, f) {
		return new Promise(function (res) {
			win({ title: title, html: "<form>" + (html || "") + kfField(f) + pwField("kv-ap", "Password", { auto: true }) + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + esc(yes || "Open") + "</button></div></form>",
				act: function (a, b, w) { if (a !== "ok") return; var i = w.find("#kv-ap"), er = w.find(".kv-err"), p = i.value, go = w.find(".tu-btn--primary"); if (!p) return; er.textContent = ""; go.disabled = true; go.textContent = "Checking…"; setTimeout(function () { Promise.resolve(test(p)).then(function (r) { res([p, r]); w.close(true); }, function (e) { go.disabled = false; go.textContent = yes || "Open"; er.textContent = e.message; i.select(); }); }, 30); },
				close: function (x) { if (!x) res(null); } });
		});
	}

	/* ---------- choosing a new password ---------- */
	function strength(p) {
		var a = PW.analyze(p), sec = Math.pow(10, a.lg) / 2 / 1e5, lvl = !p ? 0 : a.lg < 9 ? 1 : a.lg < 12 ? 2 : a.lg < 15.5 ? 3 : a.lg < 19 ? 4 : 5;
		return { lvl: lvl, lg: a.lg, word: ["", "Far too weak", "Weak", "Fair", "Strong", "Very strong"][lvl], time: PW.timeText(sec), tips: a.tips || [] };
	}
	function newPass(id, label) { return pwField(id, label || "Password", { fresh: true }) + '<div class="kv-meter" id="' + id + '-m" data-l="0"><i></i><i></i><i></i><i></i><i></i></div><p class="kv-hint" id="' + id + '-t">A few random words are best: easy to write down, very hard to guess.</p><div class="kv-row"><button type="button" class="tu-btn tu-btn--ghost" data-make="' + id + '">🎲 Make a passphrase for me</button></div>' + pwField(id + "2", "The same password again", { fresh: true }) + '<p class="kv-hint" id="' + id + '-s"></p>'; }
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-make]"); if (!b) return; var id = b.getAttribute("data-make"), p = PW.passphrase({ words: 7, sep: "-" }); [id, id + "2"].forEach(function (x, n) { var i = $(x); i.value = n ? "" : p; i.type = "text"; var y = R.querySelector('[data-eye="' + x + '"]'); if (y) y.textContent = "Hide"; i.dispatchEvent(new Event("input", { bubbles: true })); }); $(id).focus(); toast("Write it on paper now, then type it once more."); });
	R.addEventListener("input", function (e) {
		var id = (e.target.id || "").replace(/2$/, ""), m = $(id + "-m"); if (!m) return; var p = $(id).value, s = strength(p), q = $(id + "2").value; m.setAttribute("data-l", s.lvl);
		$(id + "-t").textContent = !p ? "A few random words are best: easy to write down, very hard to guess." : s.word + ". A thief with strong computers (100,000 guesses a second) would need about: " + s.time + "." + (s.lvl < 4 && s.tips[0] ? " " + s.tips[0] : "") + (/^\s|\s$/.test(p) ? " It starts or ends with a space: is that on purpose?" : "");
		$(id + "-s").textContent = !q ? "" : p === q ? "✓ Both are the same." : p.indexOf(q) === 0 ? "" : "The two are not the same yet.";
	});
	/* checks the two fields; returns the password or throws */
	function takePass(id) { var p = $(id).value, s = strength(p); if (p.length < 8) throw new Error("Use at least 8 characters. Seven random words are much better."); if (s.lvl < 2) throw new Error("That password is far too easy to guess. Press \"Make a passphrase for me\"."); if (p !== $(id + "2").value) throw new Error("The two passwords are not the same. Type it again."); return p; }
	function okWeak(p) { return strength(p).lvl >= 3 ? Promise.resolve(true) : ask("This password is weak", "<p>Somebody who gets a copy of your vault could guess it: about <b>" + esc(strength(p).time) + "</b> with strong computers. A passphrase of seven random words would take longer than anyone can wait.</p>", "Use it anyway", true); }

	/* ---------- this browser's store: only sealed vault files ---------- */
	var dbP = null;
	function db() { if (!dbP) { dbP = new Promise(function (res, rej) { var q = indexedDB.open("mes-keys", 1); q.onupgradeneeded = function () { q.result.createObjectStore("vaults", { keyPath: "id" }); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); dbP.catch(function () { dbP = null; }); } return dbP; }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("vaults", mode), q = fn(t.objectStore("vaults")); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { rej(t.error || new Error("The browser could not store the vault.")); }; }); }); }
	var getRec = function (id) { return tx("readonly", function (s) { return s.get(id); }); }, allRecs = function () { return tx("readonly", function (s) { return s.getAll(); }).catch(function () { return []; }); };
	var chan = window.BroadcastChannel ? new BroadcastChannel("mes-keys") : null;
	function record() { var l = D.__mcl, o = { id: D.file.id, json: S.stringify(D.file), sum: D.file.sum, rev: D.file.rev, at: D.at || Date.now(), name: D.name, cloudSum: D.cloudSum || "" }; if (l) o.link = { p: l.p, ref: l.ref, name: l.name, ver: l.ver, dir: l.dir, hid: l.hid, at: l.at }; return o; }
	/* another tab may have saved the same vault in the meantime: then both are joined first */
	function keepHere() {
		if (!D || demo) return Promise.resolve(); if (!D.here) return Promise.resolve();
		return getRec(D.file.id).then(function (old) {
			if (old && D.seen && old.sum !== D.seen && old.sum !== D.file.sum && v) return S.parse(old.json).then(function (f) { return S.openWith(f, v); }).then(function (o) { return S.merge(v, o); }).then(function () { return S.commit(v); }).then(function () { D.file = v.file; }, function () { D.fork = true; });
		}).then(function () { var r = record(); return tx("readwrite", function (s) { return s.put(r); }).then(function () { D.seen = r.sum; if (chan) chan.postMessage({ id: r.id, sum: r.sum }); }); });
	}
	if (chan) chan.onmessage = function (e) {
		if (!D || demo || !D.here || !e.data || e.data.id !== D.file.id || e.data.sum === D.file.sum) return;
		getRec(D.file.id).then(function (r) { if (!r) return; return S.parse(r.json).then(function (f) { if (!v) { D.file = f; D.seen = r.sum; return; } return S.openWith(f, v).then(function (o) { v.file = o.file; v.index = o.index; D.file = o.file; D.seen = r.sum; if (!stack.length) draw(); }, function () { lock("The vault was changed in another tab. Open it again."); D.file = f; D.seen = r.sum; }); }); }).catch(function () { });
	};
	var queue = Promise.resolve();
	/* seals the open vault and stores it everywhere it is kept */
	function save(msg) {
		queue = queue.catch(function () { }).then(function () { if (!v) return; return S.commit(v).then(function () { D.file = v.file; D.at = Date.now(); D.loose = !D.here && !D.__mcl && !demo; return keepHere(); }).then(function () { if (cloud && D.__mcl) cloud.changed(D); if (msg) toast(msg); }); });
		return queue.then(function () { draw(); }, function (e) { D.loose = true; draw(); throw new Error("The vault could not be stored in this browser (" + (e && e.message || e) + "). Save a copy as a file now, or your last change is lost."); });
	}
	function fileName() { return (D && D.name) || "My keys.meskeys"; }

	/* ---------- cloud / a file on this computer: MESCloud, always with the sealed file ---------- */
	function setupCloud() {
		if (!window.MESCloud || cloud) return; var m = document.createElement("div"); m.id = "kv-cloud"; m.hidden = true; R.appendChild(m);
		cloud = window.MESCloud.attach({ app: "keys", what: "vault", title: "Keys", folder: "MES Apps/Keys", exts: [".meskeys"], defExt: "meskeys", accept: [{ description: "MES Keys vault", accept: { "application/octet-stream": [".meskeys"] } }], mount: m, toast: toast,
			doc: function () { return demo ? null : D; }, name: fileName, bytes: function (d) { d.sending = d.file.sum; return Promise.resolve(S.utf8(S.stringify(d.file))); },
			dirty: function (d) { return d.cloudSum !== d.file.sum; }, saved: function (d, name) { d.cloudSum = d.sending; d.loose = false; d.name = name || d.name; keepHere().then(draw, oops); },
			open: function (b, name) { return S.parse(b).then(function (f) { return adopt(f, name).then(function () { D.cloudSum = f.sum; return D; }); }); },
			merge: function (b, name, d) {
				return S.parse(b).then(function (f) {
					if (f.id !== d.file.id) throw new Error("The file \"" + name + "\" now holds another vault. Open the Cloud window and choose another place.");
					if (f.sum === d.file.sum) { d.cloudSum = f.sum; return; }
					if (!v) { if (d.cloudSum === d.file.sum) { d.file = f; d.cloudSum = f.sum; return keepHere().then(draw); } throw new Error("Both copies changed. Unlock the vault: it joins them."); }
					return S.openWith(f, v).then(function (o) { return S.merge(v, o); }).then(function () { return S.commit(v); }).then(function () { d.file = v.file; d.cloudSum = f.sum; toast("Joined with the copy from another device."); return keepHere(); }).then(function () { if (!stack.length) draw(); });
				});
			} });
		var c = $("mcl-dlg"); if (c) DL.appendChild(c); if (D) cloud.refresh();
	}
	function openCloud() { leaveFull(); if (!cloud) return toast("The cloud part of the page did not load. Reload the page.", true); quiet(); cloud.open(); }
	function leaveFull() { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); }

	/* loads a sealed file as the current vault (locked) */
	function adopt(f, name) {
		return getRec(f.id).catch(function () { }).then(function (r) {
			var go = function () {
				lock(null, true); demo = false; D = { file: f, name: name && /\.meskeys$/i.test(name) ? name : name ? name.replace(/\.[a-z]+$/i, "") + ".meskeys" : (r && r.name) || "", at: Date.now(), here: true, seen: r && r.sum };
				prefs.last = f.id; savePrefs(); if (r && r.link) { D.__mcl = r.link; D.cloudSum = r.cloudSum; } return keepHere().then(function () { ui.view = "items"; draw(); });
			};
			if (r && r.sum !== f.sum && r.rev > f.rev) return ask("Older copy", "<p>This browser has a <b>newer</b> copy of the same vault (saved " + r.rev + " times, this file " + f.rev + " times). Opening the file replaces the newer copy in this browser.</p>", "Use the older file", true).then(function (y) { if (y) return go(); throw S.fail("cancel", "Cancelled"); });
			return go();
		});
	}
	function fromRec(r) { return S.parse(r.json).then(function (f) { D = { file: f, name: r.name, at: r.at, here: true, seen: r.sum, cloudSum: r.cloudSum }; if (r.link) D.__mcl = r.link; prefs.last = r.id; savePrefs(); }); }

	/* ---------- lock ---------- */
	function dropOpen() { ui.open = null; ui.shown = false; urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }
	function lock(why, silent) {
		kfForget();
		var was = !!v; v = null; dropOpen(); ui.sel = ""; ui.q = ""; while (stack.length) stack[stack.length - 1].close(); stopPrint(); I.forget(); G.forget(); if (demo) { demo = false; D = null; }
		if (was) { clipClear(); if (X.shield) X.shield(false); } if (!silent) { draw(); if (why) toast(why); }
	}
	["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "dragover", "drop"].forEach(function (k) { window.addEventListener(k, function () { last = Date.now(); }, { capture: true, passive: true }); });
	/* a file window, the camera app or a sign-in covers the page: that is not "gone" */
	function quiet(ms) { quietUntil = Date.now() + (ms || 180000); }
	var hidAt = 0;
	document.addEventListener("visibilitychange", function () { if (document.hidden) { hidAt = Date.now(); return; } var gone = hidAt ? Date.now() - hidAt : 0; hidAt = 0; tick(gone); });
	/* leaving the page locks AND draws the locked screen: the browser may keep the page as it is and show it again later (back button, tab groups) */
	window.addEventListener("pagehide", function () { if (v && !D.loose) lock(); }); window.addEventListener("pageshow", function (e) { if (!e.persisted) return; if (v) lock("Locked."); else if (D) draw(); });
	/* how long the vault stays open without use. While something is being put in (its window is open) at least 15 minutes, because then you are
	   busy in other windows too; whoever chose less than 5 minutes means it. */
	var TIMES = [[1, "1 minute"], [2, "2 minutes"], [5, "5 minutes"], [10, "10 minutes"], [15, "15 minutes"], [30, "30 minutes"], [60, "1 hour"], [120, "2 hours"], [0, "Never (not safe)"]];
	function adding() { return prefs.idle >= 5 && stack.some(function (w) { return w.add; }); }
	function idleMs() { return (adding() ? Math.max(15, prefs.idle) : prefs.idle) * 60000; }
	function tick(gone) {
		if (!v) { if (R.classList.contains("is-open")) draw(); return; }      // never an open screen without an open vault
		barNow(); var now = Date.now(); if (hidAt && !gone) gone = now - hidAt;
		if (prefs.hide && gone > 20000 && now > quietUntil && !adding()) return lock("Locked, because you left the page.");
		if (prefs.idle && now - last > idleMs()) return lock("Locked after " + many(idleMs() / 60000, "minute") + " without use.");
		var e = $("kv-left"); if (e && prefs.idle) { var s = Math.max(0, Math.round((idleMs() - (now - last)) / 1000)); e.textContent = Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	}
	setInterval(tick, 1000);
	window.addEventListener("beforeunload", function (e) { if (D && D.loose) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------- clipboard ---------- */
	var clipT = 0, clipOn = false;
	function clipClear() { clearInterval(clipT); if (!clipOn) return; clipOn = false; var n = $("kv-clip"); if (n) n.remove(); if (X.clip) return X.clip("", 0); if (navigator.clipboard) navigator.clipboard.writeText("").catch(function () { clipOn = true; window.addEventListener("focus", clipClear, { once: true }); }); }
	function copy(t) {
		(X.clip ? Promise.resolve(X.clip(t, prefs.clip)) : navigator.clipboard.writeText(t)).then(function () {
			if (!prefs.clip) return toast("Copied."); clipOn = true; clearInterval(clipT); var n = $("kv-clip"); if (!n) { n = document.createElement("div"); n.id = "kv-clip"; n.className = "kv-clip"; n.innerHTML = '<span></span><button type="button" class="kv-link" data-c="now">Clear now</button><button type="button" class="kv-link" data-c="keep">Keep it</button>'; R.appendChild(n); n.onclick = function (e) { var c = e.target.getAttribute("data-c"); if (c === "now") { clipClear(); toast("Clipboard cleared."); } if (c === "keep") { clearInterval(clipT); clipOn = false; n.remove(); } }; }
			var end = Date.now() + prefs.clip * 1000, f = function () { var s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) return clipClear(); n.firstChild.textContent = "Copied. The clipboard is cleared in " + s + " s."; }; f(); clipT = setInterval(f, 500);
		}, function () { toast("The browser did not allow copying. Press Show and copy it by hand.", true); });
	}

	/* ---------- files out ---------- */
	function download(bytes, name) { if (X.save) return Promise.resolve(X.save(bytes, name)); quiet(20000); var u = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); return Promise.resolve(); }
	function pickFiles(accept, multi, capture) { return new Promise(function (res) { var i = document.createElement("input"); i.type = "file"; if (accept) i.accept = accept; i.multiple = !!multi; if (capture) i.setAttribute("capture", "environment"); i.style.display = "none"; R.appendChild(i); quiet(); i.onchange = function () { var f = [].slice.call(i.files); i.remove(); res(f); }; i.addEventListener("cancel", function () { i.remove(); res([]); }); i.click(); }); }
	function bytesOf(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
	function readerHtml(file) { return I.load(READER, function () { return !!window.MES_KEYS_READER; }).then(function () { return window.MES_KEYS_READER.replace("<!--VAULT-->", function () { return file ? '<script type="application/json" id="vault">' + S.stringify(file) + "</" + "script>" : ""; }); }); }

	/* ================= screens ================= */
	function btn(a, t, cls, extra) { return '<button type="button" class="tu-btn ' + (cls || "tu-btn--ghost") + '" data-a="' + a + '"' + (extra || "") + ">" + t + "</button>"; }
	function draw() {
		R.classList.toggle("is-open", !!v); R.classList.toggle("is-demo", demo);
		if (!D) return drawStart(); if (!v) return drawLocked(); drawOpen(); if (cloud) cloud.refresh();
	}
	function net() { var on = navigator.onLine; return '<button type="button" class="kv-chip' + (on ? "" : " is-ok") + '" data-a="offline" title="How to use MES Keys without internet">' + (on ? "🌐 Online" : "✈️ Offline: safest") + "</button>"; }
	window.addEventListener("online", function () { netPaint(); }); window.addEventListener("offline", function () { netPaint(); });
	function netPaint() { var n = A.querySelector('[data-a="offline"].kv-chip'); if (n) n.outerHTML = net(); }
	function drawStart() {
		allRecs().then(function (rs) {
			if (D) return;
			A.innerHTML = '<div class="kv-hero"><div class="kv-safe" aria-hidden="true">🗝️</div><div><h2>A locked box for your keys</h2><p>Key files, private keys, recovery phrases and passwords, encrypted on this device before anything is stored.</p></div>' + net() + "</div>" +
				(rs.length ? '<div class="kv-card"><h3>Vaults in this browser</h3>' + rs.map(function (r) { return '<button type="button" class="kv-big" data-a="rec" data-id="' + esc(r.id) + '"><b>🔒 ' + esc((r.name || "My keys.meskeys").replace(/\.meskeys$/, "")) + "</b><span>Saved " + esc(ago(r.at)) + " · " + kb(r.json.length) + "</span></button>"; }).join("") + "</div>" : "") +
				'<div class="kv-tiles"><button type="button" class="kv-tile is-main" data-a="new"><i>➕</i><b>Make a new vault</b><span>Takes a minute. You need paper and a pen.</span></button>' +
				'<button type="button" class="kv-tile" data-a="openfile"><i>📂</i><b>Open a vault file</b><span>From a USB stick, a folder or a download (.meskeys).</span></button>' +
				(window.MESCloud && !X.noCloud ? '<button type="button" class="kv-tile" data-a="cloud"><i>☁️</i><b>Open from a cloud</b><span>OneDrive, Dropbox or Google Drive.</span></button>' : "") +
				'<button type="button" class="kv-tile" data-a="paper"><i>📷</i><b>Scan a paper backup</b><span>The printed QR codes, with the camera or photos.</span></button>' +
				(X.noHive ? "" : '<button type="button" class="kv-tile" data-a="hiveget"><i>⛓️</i><b>Get a copy from Hive</b><span>If you saved one there.</span></button>') +
				'<button type="button" class="kv-tile" data-a="demo"><i>👀</i><b>Just look around</b><span>A pretend vault with made-up keys. Nothing is stored.</span></button></div>' + how();
		});
	}
	function how() { return '<div class="kv-how" aria-label="How it works"><div><i>📄</i><b>Your keys</b><span>PDF, photo, text</span></div><em aria-hidden="true">→</em><div><i>🔐</i><b>Locked here</b><span>with your password, on this device</span></div><em aria-hidden="true">→</em><div><i>🗄️</i><b>Kept where you like</b><span>USB, paper, this browser, cloud</span></div></div>'; }
	function drawLocked() {
		var f = D.file, dev = f.locks.some(function (l) { return l.kdf === "hkdf-sha256"; });
		A.innerHTML = '<div class="kv-lock"><div class="kv-safe" aria-hidden="true">🔒</div><h2>' + esc(fileName().replace(/\.meskeys$/, "")) + '</h2><p class="kv-mut">Saved ' + esc(ago(D.at)) + " · " + kb(S.stringify(f).length) + " · " + many(f.rev, "save") + '</p><form id="kv-uf">' + kfField(f) + pwField("kv-up", "Password") + '<p class="kv-err" id="kv-ue" role="alert"></p><button class="tu-btn tu-btn--primary kv-wide" id="kv-ub">Unlock</button></form>' +
			(dev && X.bio ? '<button type="button" class="tu-btn tu-btn--ghost kv-wide" data-a="bio" id="kv-bio" hidden></button>' : "") + '<div class="kv-row kv-mid">' + net() + btn("other", "Another vault") + btn("forgot", "Forgot the password?") + "</div></div>";
		if (!phone) $("kv-up").focus({ preventScroll: true });
		if (dev && X.bio) X.bio.has(f.id).then(function (n) { var b = $("kv-bio"); if (!n || !b) return; b.textContent = "Unlock with " + n; b.hidden = false; if (!D.bioAsked) { D.bioAsked = true; bioOpen(); } }).catch(function () { });
	}
	A.addEventListener("submit", function (e) { if (e.target.id !== "kv-uf") return; e.preventDefault(); var p = $("kv-up").value, b = $("kv-ub"); if (!p) return; b.disabled = true; b.textContent = "Opening…"; $("kv-ue").textContent = ""; setTimeout(function () { unlock(p).catch(function (er) { if (!$("kv-ub")) return; $("kv-ub").disabled = false; $("kv-ub").textContent = "Unlock"; $("kv-ue").textContent = er.message; $("kv-up").select(); }); }, 30); });
	function unlock(secret) { return S.open(D.file, secret, KFS).then(function (s) { opened(s); if (typeof secret === "string") offerBio(secret); }); }
	function bioOn(pass) { var k = S.random(32); return X.bio.save(D.file.id, k).then(function () { return S.addLock(v, pass, k, X.device || "This device", { kfs: KFS }); }).then(function () { return save("Turned on."); }); }
	/* after the password was typed: offer Face ID / fingerprint, once per vault on this device. Not for a vault with a key file: it would open without the file. */
	function offerBio(pass) {
		var id = D.file.id, no = prefs.bioNo || {}; if (!X.bio || demo || no[id] || S.keyFiles(D.file).length) return;
		X.bio.has(id).then(function (on) {
			if (on || !v || !D || D.file.id !== id || stack.length) return;
			win({ title: "Open it faster next time?", html: "<p>Next time, you can open this vault with " + esc(X.bio.name) + " instead of typing the password on this device.</p><p class=\"kv-hint\">Your password is not stored: a separate random key is kept in this device's secure storage. Whoever can unlock with a finger or face set up on this device can then open the vault. Keep the password on paper: you need it if this stops working. You can turn it off under Passwords.</p>" +
				'<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">No, thanks</button><button type="button" class="tu-btn tu-btn--primary" data-a="on">Turn on</button></div>',
				act: function (a, b, w) { if (a !== "on") return; var p = pass; w.close(true); bioOn(p).catch(oops); },
				close: function (yes) { pass = ""; if (!yes && v) { no[id] = 1; prefs.bioNo = no; savePrefs(); } } });
		}).catch(function () { });
	}
	var pend = null, pendAt = 0;
	function opened(s) {
		v = s; last = Date.now(); ui.view = "items"; ui.f = ""; if (X.shield) X.shield(true); draw(); if (cloud && D.__mcl) { cloud.check(D); if (!demo && D.cloudSum !== D.file.sum) cloud.changed(D); } later();      // a change from just before the program was closed
		if (s.warnings.length) win({ title: "Something is wrong with this file", html: s.warnings.map(function (w) { return "<p>⚠️ " + esc(w.msg) + "</p>"; }).join("") + "<p>The vault is open so that you can save what is there. Compare it with another copy (USB or paper) before you trust it.</p>" });
	}
	function bioOpen() { X.bio.get(D.file.id).then(function (b) { if (b) return unlock(b); }).catch(function (e) { if (e && e.code === "wrong") toast("This phone's key was removed from the vault. Use the password.", true); else oops(e); }); }

	/* ---------- the open vault ---------- */
	var VIEWS = [["items", "🗝️", "Items"], ["places", "🗄️", "Where it is kept"], ["backup", "💾", "Backups"], ["pass", "🔐", "Passwords"], ["set", "⚙️", "Settings"]];
	function lastBackup() { var b = v.index.backups.filter(function (x) { return x.ok; }).sort(function (a, c) { return c.t - a.t; })[0]; return b ? b.t : 0; }
	function saveChip() {
		if (demo) return '<span class="kv-chip is-warn">Pretend vault: nothing is stored</span>'; if (D.loose) return '<button type="button" class="kv-chip is-bad" data-a="places">● Not stored anywhere yet</button>';
		var l = D.__mcl, w = l ? (l.p === "file" ? "file " + l.name : { onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p]) : "", bad = l && l.code; if (bad) return '<button type="button" class="kv-chip is-bad" data-a="cloud">⚠ ' + esc(l.code === "perm" ? "Allow the file again" : l.code === "auth" ? "Sign in again" : l.err || "Not saved") + "</button>";
		return '<button type="button" class="kv-chip is-ok" data-a="places">✓ ' + (D.here ? "In this browser" : "") + (w ? (D.here ? " + " : "Kept in ") + esc(w) : "") + "</button>";
	}
	/* autosave, always in sight above the tabs: off = one button to turn it on, on = where and whether the last change is there */
	var barWas = "";
	function autoBar() {
		if (demo || !cloud || X.noFs) return ""; var l = D.__mcl, on = l && cloud.auto(), w = l && ({ onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p] || "file"), bad = l && l.code, done = l && D.cloudSum === D.file.sum, can = window.showSaveFilePicker || !X.noCloud; if (!l && !can) return "";
		return '<div class="kv-auto' + (bad ? " is-bad" : on ? " is-on" : "") + '"><i aria-hidden="true">' + (bad ? "⚠️" : "☁️") + "</i><span><b>" + (bad ? "Autosave needs you" : on ? "Autosave is on" : "Autosave is off") + "</b> <small>" + (bad ? esc(l.code === "perm" ? "Allow the file again: " + l.name : l.code === "auth" ? "Sign in to " + w + " again" : l.err || "The last change was not saved") : l ? esc((w === "file" ? "" : w + ": ") + l.name) + (done ? " · ✓ everything is saved" : on ? " · saving…" : " · <b>the last changes are not in it yet</b>") : X.desk ? "Keep this vault in a file in your OneDrive, iCloud Drive or Dropbox folder. Every change is then saved there, locked." : "Keep this vault in OneDrive, Dropbox, Google Drive or a file. Every change is then saved there, locked.") + "</small></span>" + btn(on || bad ? "cloud" : "autosave", bad ? "Fix it" : on ? "Change" : "Turn on autosave", on && !bad ? "" : "tu-btn--primary") + "</div>";
	}
	function barNow() { var e = A.querySelector(".kv-auto"), h = e ? autoBar() : ""; if (h && h !== barWas) { barWas = h; e.outerHTML = h; } }
	/* "no backup yet": at the top of the list until it is hidden (per vault, on this device, for a year); then only under Backups */
	function nagDue() { return !demo && !!v.index.items.length && Date.now() - lastBackup() > 365 * 864e5; }
	function nagOff() { return Date.now() - ((prefs.nagOff || {})[D.file.id] || 0) < 365 * 864e5; }
	function nagText() { var b = lastBackup(); return (b ? "⏰ The last checked backup is from " + d8(b) + ". Check it once a year: paper fades and USB sticks die." : D.__mcl && cloud && cloud.auto() ? "💾 Autosave keeps one copy, and every mistake is saved there too. Make a separate backup on a USB stick or paper." : "💾 There is no backup outside this browser yet. If the browser's data is cleared, everything here is gone."); }
	function drawOpen() {
		var t = document.activeElement, keepQ = t && t.id === "kv-q", b = lastBackup(), n = v.index.items.length;
		A.innerHTML = '<div class="kv-top"><b class="kv-name">🔓 ' + esc(v.index.name) + "</b>" + (D.__mcl && !demo && cloud && !X.noFs ? "" : saveChip()) + net() + '<span class="kv-sp"></span><button type="button" class="tu-btn tu-btn--primary kv-locknow" data-a="lock">🔒 Lock now</button><button type="button" class="tu-btn tu-btn--ghost kv-time" data-a="locktime" aria-label="Change when the vault locks by itself">⏱ ' + (prefs.idle ? '<span id="kv-left"></span>' : "Never") + ' <i aria-hidden="true">▾</i></button></div>' + (barWas = autoBar()) +
			'<div class="kv-tabs" role="tablist">' + VIEWS.map(function (x) { return '<button type="button" role="tab" data-v="' + x[0] + '" aria-selected="' + (ui.view === x[0]) + '"><i>' + x[1] + "</i> <span>" + x[2] + "</span></button>"; }).join("") + "</div>" +
			(nagDue() && !nagOff() && ui.view === "items" ? '<div class="kv-banner"><span>' + nagText() + "</span>" + btn("backup", b ? "Check a backup" : "Make a backup", "tu-btn--primary") + btn("naghide", "Hide") + "</div>" : "") +
			'<div class="kv-view" id="kv-view"></div>';
		({ items: vItems, places: vPlaces, backup: vBackup, pass: vPass, set: vSet }[ui.view])($("kv-view")); tick(); if (keepQ && $("kv-q")) { $("kv-q").focus({ preventScroll: true }); $("kv-q").setSelectionRange(99, 99); }
	}
	/* ---------- folders: paths like "Hive/mes", see lib.js ---------- */
	function fp(p) { return S.folderName(p).replace(/\//g, " / "); }
	function inF() { return ui.f.slice(0, 2) === "d:" ? ui.f.slice(2) : ""; }      // the folder that is open in the list
	/* the folders beside the list: with many of them only the top ones and the way to the chosen one are open, until an arrow is pressed */
	function sideFolders() {
		var t = S.folderTree(v), cur = inF(), open = function (p) { return p in ui.tw ? ui.tw[p] : t.length <= 12 || cur === p || cur.indexOf(p + "/") === 0; };
		return t.filter(function (f) { var a = f.path.split("/"); for (var i = 1; i < a.length; i++) if (!open(a.slice(0, i).join("/"))) return false; return true; }).map(function (f) {
			var kids = t.some(function (x) { return x.path.indexOf(f.path + "/") === 0; }), o = open(f.path);
			return '<div class="kv-fd' + (cur.indexOf(f.path + "/") === 0 ? " is-way" : "") + '" data-d="' + Math.min(f.depth, 5) + '">' + (kids ? '<button type="button" class="kv-tw" data-tw="' + esc(f.path) + '" aria-expanded="' + o + '" aria-label="' + (o ? "Close " : "Open ") + esc(f.name) + '">' + (o ? "▾" : "▸") + "</button>" : '<i class="kv-tw0"></i>') + '<button type="button" class="kv-fil" data-f="d:' + esc(f.path) + '" aria-pressed="' + (cur === f.path) + '">📁 ' + esc(f.name) + " <small>" + f.all + "</small></button></div>";
		}).join("");
	}
	function folderOpts(cur, none, skip) { return '<option value="">' + none + "</option>" + S.folderTree(v).filter(function (f) { return !skip || f.path !== skip && f.path.indexOf(skip + "/") !== 0; }).map(function (f) { return '<option value="' + esc(f.path) + '"' + (f.path === cur ? " selected" : "") + ">" + esc(fp(f.path)) + "</option>"; }).join(""); }
	function longSelect(s) { if (s && s.options.length >= 10 && window.MESSelect) window.MESSelect.enhance(s, { placeholder: "Search folders…", noun: "folders" }); }
	/* a new folder (path = ""), or another name or place for one */
	function folderWin(path) {
		var a = path.split("/"), name = path ? a.pop() : "", up = path ? a.join("/") : inF();
		win({ title: path ? "Rename or move the folder" : "Add a folder", html: '<form><div class="kv-f"><label for="kv-dn">Name</label><input class="tu-input" id="kv-dn" maxlength="60" autocomplete="off" spellcheck="false" autofocus placeholder="for example: Hive" value="' + esc(name) + '"></div><div class="kv-f"><label for="kv-di">Inside</label><select class="tu-select" id="kv-di">' + folderOpts(up, "Nothing: at the top", path) + '</select></div><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + (path ? "Save" : "Add the folder") + "</button></div></form>",
			ready: function (w) { longSelect(w.find("#kv-di")); },
			act: function (x, b, w) {
				if (x !== "ok") return; var n = S.folderName(w.find("#kv-dn").value), i = w.find("#kv-di").value, to = (i ? i + "/" : "") + n, er = w.find(".kv-err"); if (!n) { er.textContent = "Give the folder a name."; return; }
				try { if (path) to = S.moveFolder(v, path, to); else { var fit = S.folderFit(v, to); if (S.folderTree(v).some(function (f) { return f.path === fit; })) throw new Error("There is already a folder with this name here."); to = S.addFolder(v, to); } } catch (e) { er.textContent = e.message; return; }
				w.close(true); dropOpen(); ui.view = "items"; ui.sel = ""; ui.q = ""; ui.f = "d:" + to; save(path ? "Saved." : "Folder added.").catch(oops);
			} });
	}
	function folderDel(path) {
		var f = S.folderTree(v).filter(function (x) { return x.path === path; })[0], up = path.split("/").slice(0, -1).join("/"); if (!f) return;
		ask("Remove the folder?", "<p><b>" + esc(fp(path)) + "</b></p><p>" + (f.all ? "Only the folder goes. " + (f.all === 1 ? "The item" : "The " + f.all + " items") + " in it " + (f.all === 1 ? "is" : "are") + " kept and " + (f.all === 1 ? "moves" : "move") + " " + (up ? "to <b>" + esc(fp(up)) + "</b>" : "to the top, outside any folder") + "." : "It holds no items.") + "</p>", "Remove the folder").then(function (y) { if (!y || !v) return; S.dropFolder(v, path); dropOpen(); ui.sel = ""; ui.f = up ? "d:" + up : ""; return save("Folder removed."); }).catch(oops);
	}
	/* many items into another folder at once; inside a folder only its own items are offered */
	function moveWin() {
		var cur = inF(), one = ui.sel; chooser("Move items to a folder", "<p>" + (cur ? "These are the items in <b>" + esc(fp(cur)) + "</b>. " : "") + "Tick the ones to move, then choose the folder below.</p>", folderField("", "Move to"), "Move them", function (ids, w) {
			var to = folderVal(w); if (to) to = S.addFolder(v, to); ids.forEach(function (id) { var i = S.find(v, id); if (i) { i.folder = to; i.edited = Math.max(Date.now(), i.edited + 1); } }); w.close(true); dropOpen(); ui.sel = ""; ui.q = ""; ui.f = to ? "d:" + to : ""; return save(many(ids.length, "item") + " moved.");
		}, { only: function (i) { return !cur || S.inFolder(i, cur); }, on: function (i) { return i.id === one; }, say: function (i) { return [fp(i.folder), i.acct].filter(Boolean).join(" · "); }, ready: folderReady });
	}
	function tags() { var o = {}; v.index.items.forEach(function (i) { (i.tags || []).forEach(function (t) { o[t] = (o[t] || 0) + 1; }); }); return Object.keys(o).sort().map(function (k) { return [k, o[k]]; }); }
	function vItems(el) {
		var c = function (f, t, n) { return '<button type="button" class="kv-fil" data-f="' + esc(f) + '" aria-pressed="' + (ui.f === f) + '">' + t + " <small>" + n + "</small></button>"; }, ks = {}; v.index.items.forEach(function (i) { ks[i.kind] = (ks[i.kind] || 0) + 1; });
		el.innerHTML = '<div class="kv-tools"><input type="search" class="tu-input" id="kv-q" placeholder="Search names, folders, tags" aria-label="Search" autocomplete="off" spellcheck="false" value="' + esc(ui.q) + '">' + btn("text", "✍️ Type or paste", "tu-btn--primary") + btn("file", "📄 File or PDF", "tu-btn--primary") + btn("photo", "📷 Photo or QR code", "tu-btn--primary") + btn("fadd", "📁 Add folder") + (v.index.items.length ? btn("fmove", "📂 Move items") : "") + "</div>" +
			'<div class="kv-main' + (ui.sel ? " has-sel" : "") + '"><nav class="kv-side" aria-label="Folders">' + c("", "All", v.index.items.length) + [["new", "🟢 In use"], ["old", "🗄 Old"]].map(function (e) { var n = v.index.items.filter(function (i) { return i.era === e[0]; }).length; return n ? c("e:" + e[0], e[1], n) : ""; }).join("") + sideFolders() + Object.keys(KINDS).filter(function (k) { return ks[k]; }).map(function (k) { return c("k:" + k, KINDS[k][0] + " " + KINDS[k][1], ks[k]); }).join("") + tags().map(function (t) { return c("t:" + t[0], "# " + esc(t[0]), t[1]); }).join("") + '</nav><div class="kv-list" id="kv-list"></div><section class="kv-det" id="kv-det" aria-live="polite"></section></div>';
		drawList(); drawItem();
	}
	function drawList() {
		var l = $("kv-list"); if (!l) return; var q = ui.q.trim().toLowerCase(), f = ui.f, x = f.slice(2), cur = inF(), head = "", kids = [];
		if (cur) {      // inside a folder: the way to it, its folders, then its own items; a search looks through everything below it
			var tree = S.folderTree(v), way = cur.split("/"); head = '<div class="kv-way"><div><button type="button" class="kv-link" data-f="">All</button>' + way.map(function (n, k) { return " › " + (k < way.length - 1 ? '<button type="button" class="kv-link" data-f="d:' + esc(way.slice(0, k + 1).join("/")) + '">' + esc(n) + "</button>" : "<b>" + esc(n) + "</b>"); }).join("") + '</div><div class="kv-row">' + btn("fadd", "➕ Folder in here") + btn("fren", "✏️ Rename or move") + btn("fdel", "🗑 Remove") + "</div></div>";
			if (!q) kids = tree.filter(function (t) { return t.path.indexOf(cur + "/") === 0 && t.depth === way.length; });
		}
		var a = v.index.items.filter(function (i) { return (!f || (f[0] === "e" ? (i.era || "") === x : f[0] === "d" ? (q ? S.inFolder(i, x) : S.folderName(i.folder) === x) : f[0] === "k" ? i.kind === x : (i.tags || []).indexOf(x) >= 0)) && (!q || [i.title, i.folder, fp(i.folder), i.fname, i.acct, (i.tags || []).join(" "), (KINDS[i.kind] || [])[1]].join(" ").toLowerCase().indexOf(q) >= 0); }).sort(function (a, b) { return (b.star ? 1 : 0) - (a.star ? 1 : 0) || (a.era === "old" ? 1 : 0) - (b.era === "old" ? 1 : 0) || a.title.localeCompare(b.title, undefined, { numeric: true }); });
		l.innerHTML = head + kids.map(function (t) { return '<button type="button" class="kv-it kv-sub" data-f="d:' + esc(t.path) + '"><i>📁</i><span><b>' + esc(t.name) + "</b><small>" + many(t.all, "item") + "</small></span><em>›</em></button>"; }).join("") + (a.length ? a.map(function (i) { return '<button type="button" class="kv-it' + (i.era === "old" ? " is-old" : "") + '" data-i="' + i.id + '" aria-current="' + (ui.sel === i.id) + '"><i>' + (KINDS[i.kind] || KINDS.note)[0] + "</i><span><b>" + (i.star ? "⭐ " : "") + esc(i.title) + "</b><small>" + esc([cur && !q ? "" : fp(i.folder), i.fname && i.fname !== i.title ? i.fname : "", i.data ? kb(i.size) : "", d8(i.edited)].filter(Boolean).join(" · ")) + "</small></span>" + eraTag(i) + (i.own ? '<em title="Has its own password">🔐</em>' : "") + "</button>"; }).join("") :
			kids.length ? "" : cur && !q ? '<p class="kv-empty">This folder is empty. Drop files here, or use the buttons above.</p>' : v.index.items.length ? '<p class="kv-empty">Nothing matches.</p>' : '<div class="kv-empty"><p><b>The vault is empty.</b></p><p>Drop files here, paste a key, or take a photo. From a PDF or a photo, just the keys can be picked out.</p></div>'); if (unknown().length) l.insertAdjacentHTML("beforeend", '<div class="kv-more">' + btn("findout", "🏷 What are these keys?") + "</div>");
	}
	function eraTag(i) { return i.era === "new" ? '<em class="kv-era is-new">In use</em>' : i.era === "old" ? '<em class="kv-era is-gone">Old</em>' : ""; }
	function dots(n) { return "•".repeat(Math.min(24, Math.max(8, n))); }
	function drawItem() {
		var el = $("kv-det"); if (!el) return; var i = ui.sel && S.find(v, ui.sel); if (!i) { ui.sel = ""; el.innerHTML = '<p class="kv-empty">' + (v.index.items.length ? "Choose an item to see it." : "") + "</p>"; return; }
		var o = ui.open, h = '<div class="kv-dh"><button type="button" class="tu-btn tu-btn--ghost kv-back" data-a="back">‹ List</button><h3>' + (KINDS[i.kind] || KINDS.note)[0] + " " + esc(i.title) + "</h3>" + eraTag(i) + "</div>" + '<p class="kv-mut">' + esc([i.folder && "📁 " + fp(i.folder), (i.tags || []).map(function (t) { return "#" + t; }).join(" "), "Changed " + d8(i.edited)].filter(Boolean).join(" · ")) + "</p>";
		if (!o || o.id !== i.id) { el.innerHTML = h + (i.own ? "<p>🔐 This item has its own password.</p>" + btn("itemopen", "Open the item", "tu-btn--primary") : '<p class="kv-mut">Opening…</p>'); if (!i.own) openItem(i); return; }
		var x = o.head, row = function (lab, val, key) { return val ? '<div class="kv-val"><small>' + lab + "</small><code>" + esc(val) + '</code><button type="button" class="tu-btn tu-btn--ghost" data-copy="' + key + '">Copy</button></div>' : ""; };
		var ab = x.about && x.secret && x.about.of === G.id(x.secret) ? x.about : null;
		if (i.era === "old") h += '<p class="kv-warnline">Marked as old: replaced by newer keys.</p>'; if (ab) h += row("Account", ab.account, "@account") + (S.ROLE[ab.role] ? '<p class="kv-hint"><b>' + S.ROLE[ab.role][0] + ".</b> " + esc(S.ROLE[ab.role][1]) + (ab.role !== "ssh" && S.BY[ab.by] ? "<br>" + S.BY[ab.by] + "." : "") + "</p>" : "") + row("Public key", ab.pub, "@pub") + row("Fingerprint", ab.fp, "@fp");
		h += row("User name", x.user, "user") + row("Address", x.url, "url");
		if (x.secret) h += '<div class="kv-sec"><pre class="' + (ui.shown ? "" : "is-dots") + '">' + (ui.shown ? (i.kind === "phrase" ? phraseHtml(x.secret) : esc(x.secret)) : dots(x.secret.length)) + '</pre><div class="kv-row">' + btn("show", ui.shown ? "🙈 Hide" : "👁 Show", "tu-btn--primary") + btn("copy", "📋 Copy", "tu-btn--primary") + (x.secret.length < 1200 ? btn("qr", "▦ QR code") : "") + "</div></div>" + (i.fixed ? '<p class="kv-hint">Read from a picture. ' + many(i.fixed, "letter") + " was misread and put right; the key's built-in check passes.</p>" : i.sure === false ? '<p class="kv-warnline">⚠ This was read from a picture or PDF and its built-in check fails: at least one letter is wrong. Compare it with the original.</p>' : i.sure ? '<p class="kv-hint">✓ The key\'s built-in check passes: no typing mistake in it.</p>' : "");
		if (x.notes) h += '<div class="kv-notes"><small>Notes</small><p>' + (ui.shown || !x.secret ? esc(x.notes).replace(/\n/g, "<br>") : dots(10) + ' <span class="kv-mut">(press Show)</span>') + "</p></div>";
		if (o.data.length) h += '<div class="kv-file"><div class="kv-fh"><b>' + esc(x.fname) + "</b> <small>" + kb(o.data.length) + '</small></div><div id="kv-prev"></div><div class="kv-row">' + btn("preview", ui.shown ? "🙈 Hide preview" : "👁 Preview", "tu-btn--primary") + btn("savefile", "⬇ Save the file") + (I.isPdf({ name: x.fname }, o.data) || I.isPic({ name: x.fname, type: x.mime }) || I.asText(o.data) != null || /\.(docx|xlsx)$/i.test(x.fname) ? btn("find", "🔎 Pick out the keys") : "") + "</div></div>";
		h += '<div class="kv-row kv-acts">' + btn("star", i.star ? "⭐ On top" : "☆ Keep on top") + btn("edit", "✏️ Edit") + (i.k || i.set || i.era ? btn("era", "🔁 New or old?") : "") + btn("own", i.own ? "🔐 Item password…" : "🔐 Give it its own password") + btn("print1", "🖨 Print") + btn("del", "🗑 Delete", "tu-btn--ghost kv-red") + "</div>"; el.innerHTML = h; if (ui.shown && o.data.length) preview();
	}
	function phraseHtml(p) { return '<span class="kv-words">' + p.trim().split(/\s+/).map(function (w, n) { return "<span><small>" + (n + 1) + "</small> " + esc(w) + "</span>"; }).join(" ") + "</span>"; }
	function openItem(i, pass) { return S.getItem(v, i.id, pass).then(function (x) { if (ui.sel !== i.id) return; dropOpen(); ui.open = { id: i.id, head: x.head, data: x.data, pass: pass || "" }; drawItem(); return x; }, function (e) { if (pass != null) throw e; var el = $("kv-det"); if (el) el.insertAdjacentHTML("beforeend", '<p class="kv-warnline">⚠ ' + esc(e.message) + "</p>"); }); }
	function select(id) { dropOpen(); ui.sel = id; var m = A.querySelector(".kv-main"); if (m) m.classList.toggle("has-sel", !!id); drawList(); drawItem(); if (id && innerWidth < 820) $("kv-det").scrollIntoView({ block: "start" }); }
	function preview() {
		var o = ui.open, b = $("kv-prev"), n = o.head.fname, t; if (!b) return; b.innerHTML = '<p class="kv-mut">Opening…</p>';
		if (I.isPic({ name: n, type: o.head.mime })) { var u = URL.createObjectURL(new Blob([o.data], { type: o.head.mime || "image/png" })); urls.push(u); b.innerHTML = '<img alt="">'; b.firstChild.onerror = function () { b.innerHTML = '<p class="kv-mut">This browser can\'t show this kind of picture.</p>'; }; b.firstChild.src = u; b.firstChild.alt = n; }
		else if (I.isPdf({ name: n }, o.data)) I.openPdf(o.data, { pass: pdfPass }).then(function (doc) { var i = 1, max = Math.min(doc.numPages, 20); b.innerHTML = doc.numPages > max ? '<p class="kv-mut">The first ' + max + " of " + doc.numPages + " pages:</p>" : ""; (function next() { if (i > max || ui.open !== o || !b.isConnected) return doc.destroy(); doc.getPage(i++).then(function (p) { return I.pdfPage(p, 1700); }).then(function (c) { if (ui.open === o) b.appendChild(c); next(); }); })(); }).catch(function (e) { b.innerHTML = '<p class="kv-warnline">' + esc(e.message) + "</p>"; });
		else if ((t = I.asText(o.data)) != null) { b.innerHTML = "<pre></pre>"; b.firstChild.textContent = t; }
		else b.innerHTML = '<p class="kv-mut">No preview for this kind of file. "Save the file" puts a normal, unprotected copy on this device: open it, then delete it again.</p>';
	}
	function pdfPass(again) { return askPass("This PDF has a password", "<p>" + (again ? "That was not it. " : "") + "The PDF's own password is needed to read it.</p>", function (p) { return p; }, "Read it").then(function (r) { return r ? r[0] : null; }); }

	/* ---------- add and edit ---------- */
	/* where it goes: the folders used last as buttons, all of them in a list, or a new one (inside the chosen one). In the window: ready: folderReady, then folderVal(w). */
	function folderField(val, label) {
		val = S.folderName(val); var rec = S.recentFolders(v, 5); if (val && rec.indexOf(val) < 0) rec.unshift(val);
		return '<div class="kv-f kv-fold"><label for="kv-fo">' + (label || "Folder (optional)") + "</label>" + (rec.length ? '<div class="kv-rec" role="group" aria-label="Folders used last"><small>Used last:</small>' + rec.map(function (p) { return '<button type="button" class="kv-chip" data-fo="' + esc(p) + '" aria-pressed="' + (p === val) + '">📁 ' + esc(fp(p)) + "</button>"; }).join("") + "</div>" : "") +
			'<div class="kv-fr"><select class="tu-select" id="kv-fo">' + folderOpts(val, "No folder") + '</select><button type="button" class="tu-btn tu-btn--ghost" data-fonew aria-expanded="false">➕ New folder</button></div><div class="kv-fnew" hidden><label for="kv-fn">Name of the new folder</label><input class="tu-input" id="kv-fn" maxlength="120" autocomplete="off" spellcheck="false" placeholder="for example: Hive"></div><p class="kv-hint kv-fsay" aria-live="polite" hidden></p></div>';
	}
	function folderReady(w) { var x = w.find ? w.find("#kv-fo") : null; if (x) { longSelect(x); folderSay(x.closest(".kv-fold")); } }
	function folderVal(w) { var b = w.find(".kv-fold"), n = b.querySelector(".kv-fnew").hidden ? "" : S.folderName(b.querySelector("#kv-fn").value), s = b.querySelector("#kv-fo").value; return S.folderFit(v, (s ? s + "/" : "") + n); }
	function folderSay(b) {
		if (!v || !b) return; var s = b.querySelector("#kv-fo").value, nw = b.querySelector(".kv-fnew"), to = folderVal({ find: function () { return b; } }), p = b.querySelector(".kv-fsay"), isNew = to && !S.folderTree(v).some(function (f) { return f.path === to; });
		[].forEach.call(b.querySelectorAll("[data-fo]"), function (c) { c.setAttribute("aria-pressed", c.getAttribute("data-fo") === s); }); nw.firstChild.textContent = s ? "Name of the new folder in " + fp(s) : "Name of the new folder"; p.hidden = !isNew; p.textContent = isNew ? "New folder: " + fp(to) : "";
	}
	R.addEventListener("click", function (e) {
		var b = e.target.closest("[data-fo],[data-fonew]"), f = b && b.closest(".kv-fold"); if (!f) return; var s = f.querySelector("#kv-fo"), n = f.querySelector(".kv-fnew");
		if (b.hasAttribute("data-fonew")) { n.hidden = !n.hidden; b.setAttribute("aria-expanded", !n.hidden); b.textContent = n.hidden ? "➕ New folder" : "✕ No new folder"; if (!n.hidden) f.querySelector("#kv-fn").focus(); } else s.value = s.value === b.getAttribute("data-fo") ? "" : b.getAttribute("data-fo");
		s.dispatchEvent(new Event("change", { bubbles: true }));
	});
	["input", "change"].forEach(function (k) { R.addEventListener(k, function (e) { if (/^kv-f[on]$/.test(e.target.id)) folderSay(e.target.closest(".kv-fold")); }); });
	function editText(i, o, preset) {
		var x = o ? o.head : { secret: preset || "" }, file = o && o.data.length, kind = i ? i.kind : "key", touched = !!i;
		win({ title: i ? "Edit" : "Type or paste a secret", sticky: true, add: true, html: "<form>" + (file ? "" : '<div class="kv-f"><label for="kv-s">The secret</label><textarea class="tu-input kv-ta" id="kv-s" rows="4" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-gramm="false" data-lpignore="true" placeholder="Paste a private key, a recovery phrase, a password or an SSH key">' + esc(x.secret) + '</textarea><p class="kv-hint" id="kv-what"></p></div>') +
			'<div class="kv-two"><div class="kv-f"><label for="kv-t">Name</label><input class="tu-input" id="kv-t" maxlength="120" autocomplete="off" spellcheck="false" placeholder="for example: Witness owner key" value="' + esc(i ? i.title : "") + '"></div><div class="kv-f"><label for="kv-k">Kind</label><select class="tu-select" id="kv-k">' + Object.keys(KINDS).filter(function (k) { return file ? /file|picture/.test(k) : !/file|picture/.test(k); }).map(function (k) { return '<option value="' + k + '"' + (k === kind ? " selected" : "") + ">" + KINDS[k][0] + " " + KINDS[k][1] + "</option>"; }).join("") + "</select></div></div>" +
			folderField(i ? i.folder : inF()) + '<div class="kv-f"><label for="kv-g">Tags (optional, with commas)</label><input class="tu-input" id="kv-g" autocomplete="off" value="' + esc(i ? (i.tags || []).join(", ") : "") + '"></div>' +
			"<details" + (x.user || x.url || x.notes ? " open" : "") + '><summary>User name, address, notes</summary><div class="kv-two"><div class="kv-f"><label for="kv-u">User name</label><input class="tu-input" id="kv-u" autocomplete="off" spellcheck="false" data-lpignore="true" value="' + esc(x.user) + '"></div><div class="kv-f"><label for="kv-w">Website or server address</label><input class="tu-input" id="kv-w" autocomplete="off" spellcheck="false" value="' + esc(x.url) + '"></div></div><div class="kv-f"><label for="kv-n">Notes</label><textarea class="tu-input" id="kv-n" rows="3" spellcheck="false" data-gramm="false">' + esc(x.notes) + "</textarea></div></details>" +
			'<p class="kv-hint">The name, folder and tags can be read by anyone who opens the vault. Do not write the secret itself into them.</p><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Save</button></div></form>',
			ready: function (w) {
				folderReady(w); var s = w.find("#kv-s"), k = w.find("#kv-k"), t = w.find("#kv-t"); if (!s) return; k.addEventListener("change", function () { touched = true; });
				var look = function () { var c = S.classify(s.value), h = w.find("#kv-what"); h.className = "kv-hint"; if (!c) { h.textContent = ""; return; } if (!touched) k.value = c.kind; t.placeholder = c.title; h.textContent = c.sure ? "✓ Looks like: " + c.title + ". Its built-in check passes." : c.sure === false ? "⚠ Looks like: " + c.title + ", but its built-in check fails. Is a letter missing or wrong?" : "Looks like: " + c.title + "."; if (c.sure === false) h.className = "kv-warnline"; }; s.addEventListener("input", look); if (preset) look();
			},
			act: function (a, b, w) {
				if (a !== "ok") return; var s = w.find("#kv-s"), sec = s ? s.value.replace(/^\s*\n|\s+$/g, "") : x.secret, k = w.find("#kv-k").value, c = s && S.classify(sec), t = w.find("#kv-t").value.trim() || (c && c.title) || (!i && KINDS[k][1]) || ""; if (k === "ssh" && sec) sec += "\n"; else if (k !== "note" && s) sec = sec.trim();
				if (s && !sec) { w.find(".kv-err").textContent = "Type or paste the secret first."; return; } if (!t) { w.find(".kv-err").textContent = "Give it a name."; return; }
				var meta = { title: t, kind: k, folder: folderVal(w), tags: w.find("#kv-g").value.split(",").map(function (g) { return g.trim().replace(/^#/, ""); }).filter(Boolean), sure: c ? c.sure : null }; if (i) { meta.id = i.id; if (file || sec === x.secret) delete meta.sure; else { meta.fixed = 0; meta.role = meta.k = meta.set = meta.look = undefined; } }
				var head = Object.assign({}, x, { secret: sec || undefined, user: w.find("#kv-u").value.trim() || undefined, url: w.find("#kv-w").value.trim() || undefined, notes: w.find("#kv-n").value.trim() || undefined }); if (!file && sec !== x.secret) { var sh = k === "ssh" && G.ssh(sec); head.about = sh ? whoHead({ about: sh }) : undefined; if (sh) meta.k = sh.of; } b.querySelector(".kv-end .tu-btn--primary").disabled = true; if (meta.folder) S.addFolder(v, meta.folder);
				S.putItem(v, meta, head, o ? o.data : null, o ? o.pass : "").then(function (it) { w.close(true); dropOpen(); ui.sel = it.id; if (o && o.pass) ui.open = { id: it.id, head: head, data: o.data, pass: o.pass }; if (!i) { ui.f = meta.folder ? "d:" + meta.folder : ""; ui.q = ""; } return save("Saved."); }).catch(oops);
			} });
	}
	function busy(title, add) { var w = win({ title: title, sticky: true, add: add, html: '<p class="kv-say" aria-live="polite">Working…</p><div class="kv-spin"></div>' }); return { say: function (t) { var e = w.find(".kv-say"); if (e) e.textContent = t; }, end: function () { w.close(); }, gone: function () { return stack.indexOf(w) < 0; } }; }
	var BIG = 8 * 1048576, MAX = 60 * 1048576;
	/* files -> what is in them -> the review window. rows = [{name, mime, data, pic, keep, found: [], pages: [canvas]}] */
	function intake(files) {
		if (!v) return; files = files.filter(function (f) { if (/\.meskeys$/i.test(f.name)) { bytesOf(f).then(S.parse).then(joinVault).catch(oops); return false; } if (f.size > MAX) { toast("\"" + f.name + "\" is bigger than 60 MB: too big for a vault.", true); return false; } return true; }); if (!files.length) return;
		var b = busy("Looking for keys", true), rows = [];
		files.reduce(function (p, f) {
			return p.then(function () { b.say("Reading " + f.name + "…"); return bytesOf(f); }).then(function (data) {
				if (data.length < 4096 && (I.asText(data) || "").indexOf("MES-KEYS-KEY-FILE") >= 0) { toast("\"" + f.name + "\" is a key file for a vault. It was left out: a key file inside a vault can't open anything.", true); return; }
				var r = { name: f.name || "file", mime: f.type || "", data: data, found: [], pages: [] }; rows.push(r);
				if (I.isPdf(f, data)) return I.pdf(data, { say: function (t) { b.say(f.name + ": " + t); }, pass: pdfPass }).then(function (x) { r.pages = x.pics; r.codes = x.codes; r.text = x.text; r.spots = x.spots; r.found = I.collect(x.text, x.codes); r.paper = x.codes.filter(S.readCode); }).catch(function (e) { r.err = e.message; });
				if (I.isPic(f)) { r.pic = true; return I.toCanvas(f).then(function (c) { r.pages = [c]; return I.qrAll(c); }).then(function (q) { r.codes = q; r.found = I.collect("", q); r.paper = q.filter(S.readCode); }).catch(function (e) { r.err = e.message; }); }
				return I.textOf(f, data).then(function (t) { if (t != null) { r.text = t; r.found = I.collect(t, []); } }).catch(function (e) { r.err = e.message; });
			});
		}, Promise.resolve()).then(function () {
			var gone = b.gone(); b.end(); if (gone || !v) return; var paper = [].concat.apply([], rows.map(function (r) { return r.paper || []; })); if (paper.length) { paperWin(paper); rows = rows.filter(function (r) { return !(r.paper && r.paper.length); }); } if (rows.length) review(rows);
		}).catch(function (e) { b.end(); oops(e); });
	}
	function badge(x) { return x.sure === true ? '<span class="kv-chip is-ok">✓ ' + (x.fixed ? many(x.fixed, "letter") + " put right, check passes" : "Built-in check passes") + "</span>" : x.sure === false ? '<span class="kv-chip is-bad">⚠ Misread: compare it</span>' : '<span class="kv-chip' + (x.ocr ? " is-warn" : "") + '">' + (x.ocr ? "Can't be checked: compare it" : "Has no built-in check") + "</span>"; }
	/* ---------- which key is this? (roles.js) ---------- */
	/* row = {name, text, spots, found, acct, chain, era}. First look: what the file's name and text say. */
	function whoFirst(r, pool) {
		var n = G.fromName(r.name), a = G.accounts(r.name, r.text), t = r.text || "", px = /pixa/i.test(t), hv = /\bhive\b|steem/i.test(t); var had = r.res && [r.acct, r.chain, r.era]; r.accts = a.list.concat((pool && pool.accts) || []); r.masters = (pool && pool.masters) || []; r.acct = a.likely; r.chain = n.chain || (px !== hv ? (px ? "PIX" : "STM") : ""); r.era = n.era; if (had) { r.acct = had[0] || r.acct; r.chain = had[1] || r.chain; r.era = had[2] || r.era; }      // a second look (after reading a picture) keeps what was typed
		var z = who(r); if (z.proven) r.acct = z.account; if (z.chain) r.chain = z.chain;
		r.found.forEach(function (x) { if (x.on !== false && x.about && v.index.items.some(function (i) { return i.k === x.about.of && i.id !== x.id; })) { x.dup = true; x.on = false; } });
	}
	function who(r) {
		var z = r.res = G.solve(r.found, { text: r.text, spots: r.spots, accounts: r.accts, account: r.acct, chain: r.chain, masters: r.masters });
		r.found.forEach(function (x, m) { x.about = z.about[m] || (x.kind === "ssh" ? G.ssh(x.secret) : null); if (x.about && x.about.role && x.about.role !== "ssh" && !x.titled) x.title = G.title(x.about); }); return z;
	}
	function whoKeys(r) { return r.found.some(function (x) { return x.about && x.about.role !== "ssh"; }); }
	/* everything of the same account that came with other keys (their phrase and file too) */
	function earlier(r) { var a = String(r.res.account || "").toLowerCase(), ks = {}, sets = {}; if (!a) return []; r.found.forEach(function (x) { if (x.about) ks[x.about.of] = 1; }); v.index.items.forEach(function (i) { if (i.set && i.k && ks[i.k]) sets[i.set] = 1; }); return v.index.items.filter(function (i) { return i.acct === a && !ks[i.k] && !sets[i.set]; }); }
	function whoSay(r) {
		var z = r.res, left = r.found.filter(function (x) { return x.about && x.about.role !== "ssh" && !/^(math|pair)$/.test(x.about.by); }).length, e = earlier(r), un = e.filter(function (i) { return i.era !== "old"; }), h = "";
		if (z.proven) h += '<p class="kv-okline">✓ Proven for <b>' + esc(z.account) + "</b>: " + many(z.proven, "key") + " made from the master key in the same file.</p>"; else if (z.keys && left) h += '<p class="kv-hint">' + (r.acct ? "The kind of key can't be proven with this account name. Is it spelled right?" : "Type the account name: then the kind of each key can be proven, if the master key is here too.") + "</p>";
		if (z.keys && !z.chain) h += '<p class="kv-hint">Choose where the keys are used, then their public keys are shown.</p>'; if (z.keys && !window.KVEcc) h += '<p class="kv-warnline">The part that works out public keys did not load. The keys can still be saved: "What are these keys?" under the list adds the rest later.</p>';
		if (r.era === "new" && un.length) h += '<label class="kv-ck"><input type="checkbox" data-rest="' + r.n + '"' + (r.rest === false ? "" : " checked") + "> Mark the " + many(un.length, "other item") + " of " + esc(z.account) + " in the vault as old</label>"; else if (e.length && !r.era) h += '<p class="kv-warnline">The vault already has other keys for ' + esc(z.account) + ". Say above which ones these are.</p>";
		return h;
	}
	var ERAS = [["", "Not marked"], ["new", "In use now"], ["old", "Old, replaced"]];
	function whoBox(r) {
		if (!whoKeys(r)) return ""; var n = r.n;
		return '<div class="kv-who"><div class="kv-three"><div class="kv-f"><label for="kv-ac' + n + '">Account name</label><input class="tu-input" id="kv-ac' + n + '" data-ac="' + n + '" value="' + esc(r.acct) + '" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="without @"></div><div class="kv-f"><label for="kv-cn' + n + '">Used on</label><select class="tu-select" id="kv-cn' + n + '" data-cn="' + n + '">' + [["", "Choose…"], ["PIX", "Pixagram (PIX…)"], ["STM", "Hive (STM…)"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === r.chain ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div><div class="kv-f"><label for="kv-er' + n + '">These keys are</label><select class="tu-select" id="kv-er' + n + '" data-er="' + n + '">' + ERAS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (r.era || "") ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div></div><div data-wh="' + n + '">' + whoSay(r) + "</div></div>";
	}
	function aboutHtml(x, n, m) {
		var a = x.about, h = ""; if (!a) return ""; if (a.role && S.ROLE[a.role]) h += '<p class="kv-hint">' + esc(S.ROLE[a.role][1]) + "</p>"; if (a.role !== "ssh" && a.by) h += '<span class="kv-chip' + (/^(math|pair)$/.test(a.by) ? " is-ok" : " is-warn") + '">' + esc(S.BY[a.by]) + "</span>";
		if (a.pub) h += '<div class="kv-pub"><small>Public key</small><code>' + esc(a.pub) + '</code><button type="button" class="tu-btn tu-btn--ghost" data-a="cpub" data-n="' + n + "." + m + '">Copy</button></div>'; if (a.fp) h += '<div class="kv-pub"><small>Fingerprint</small><code>' + esc(a.fp) + "</code></div>";
		return h + (x.dup ? '<p class="kv-hint">This key is already in the vault.</p>' : "");
	}
	/* typing in the boxes above changes names and notes in place, so nothing jumps and the cursor stays */
	function whoWire(rows, w) {
		function again(n) { var r = rows[n]; who(r); r.found.forEach(function (x, m) { var t = w.find('[data-ti="' + n + "." + m + '"]'), b = w.find('[data-ab="' + n + "." + m + '"]'); if (t && document.activeElement !== t) t.value = x.title; if (b) b.innerHTML = aboutHtml(x, n, m); }); say(n); }
		function say(n) { var e = w.find('[data-wh="' + n + '"]'); if (e) e.innerHTML = whoSay(rows[n]); }
		function hear(e) { var t = e.target, k; if ((k = t.getAttribute("data-ac")) != null) { rows[k].acct = t.value.trim().toLowerCase().replace(/^@/, ""); again(k); } if ((k = t.getAttribute("data-cn")) != null && e.type === "change") { rows[k].chain = t.value; again(k); } if ((k = t.getAttribute("data-er")) != null && e.type === "change") { rows[k].era = t.value; say(k); } if ((k = t.getAttribute("data-rest")) != null) rows[k].rest = t.checked; }
		w.el.addEventListener("input", hear); w.el.addEventListener("change", hear); return again;
	}
	/* what goes with an item: about = locked together with the secret; the rest is in the (also locked) list of the vault */
	function whoMeta(r, x) { var a = x.about, set = r.found.reduce(function (s, y) { return s || (y.about && y.about.set) || ""; }, "") || G.id("file|" + r.name).slice(0, 16), key = a && a.role !== "ssh"; return whoKeys(r) ? { role: (key && a.role) || undefined, acct: (r.res.account || undefined), k: a ? a.of : undefined, set: set, era: r.era || undefined } : { k: a ? a.of : undefined }; }
	function whoHead(x) { var a = x.about; if (!a || !(a.role || a.pub)) return undefined; return { role: a.role || undefined, by: a.by || undefined, account: a.account || undefined, chain: a.chain || undefined, pub: a.pub || undefined, fp: a.fp || undefined, of: a.of }; }
	function eraPairs(rows) { rows.forEach(function (r) { if (r.era === "new" && r.res.account) rows.forEach(function (o) { if (!o.era && o !== r && o.res.account === r.res.account && whoKeys(o)) o.era = "old"; }); }); }
	function whoRest(rows) { rows.forEach(function (r) { if (r.res && r.era === "new" && r.rest !== false) earlier(r).forEach(function (i) { i.era = "old"; i.edited = Date.now(); }); }); }
	/* items that are already in the vault */
	function unknown() { return v.index.items.filter(function (i) { return !i.own && (i.kind === "key" && !i.role || i.kind === "ssh" && !i.k) && !i.look; }); }
	function findOut() {
		var b = busy("Looking at the keys"), groups = {}, rows = [], pool = { accts: [], masters: [] }, all = v.index.items.filter(function (i) { return !i.own && /^(key|ssh|password|phrase)$/.test(i.kind); });
		I.eccLib().then(function () { return all.reduce(function (p, i) { return p.then(function () { return S.getItem(v, i.id); }).then(function (x) {
			var m = /^From (.+)$/m.exec(x.head.notes || ""), g = m ? m[1] : i.folder || i.title, r = groups[g]; if (!x.head.secret) return; if (!r) { r = groups[g] = { name: g, text: "", found: [] }; rows.push(r); }
			r.found.push({ id: i.id, it: i, head: x.head, data: x.data, secret: x.head.secret, kind: i.kind, title: i.title, titled: !G.plain(i.title), role: S.roleNear(i.title, i.title.length), on: true }); if (i.kind !== "ssh") pool.masters.push(x.head.secret.trim()); G.accounts(g, i.title + "\n" + (x.head.user ? "user: " + x.head.user : "")).list.slice(0, 40).forEach(function (a) { if (pool.accts.indexOf(a) < 0) pool.accts.push(a); });
		}); }, Promise.resolve()); }).then(function () {
			var gone = b.gone(); b.end(); if (gone || !v) return; rows.forEach(function (r) { var was = r.found.filter(function (x) { return x.it.era; })[0], ac = r.found.filter(function (x) { return x.it.acct; })[0]; whoFirst(r, pool); if (was) r.era = was.it.era; if (ac && !r.res.proven) { r.acct = ac.it.acct; if (ac.head.about && ac.head.about.chain) r.chain = r.chain || ac.head.about.chain; who(r); } });
			rows = rows.filter(function (r) { return r.found.some(function (x) { return x.about; }); }); rows.forEach(function (r, n) { r.n = n; }); eraPairs(rows); if (!rows.length) { all.forEach(function (i) { if (/key|ssh/.test(i.kind)) i.look = 1; }); save("").catch(oops); drawList(); return toast("There is nothing more to find out about these keys."); }
			win({ title: "What are these keys?", wide: true, sticky: true, html: '<p class="kv-hint">Worked out on this device, nothing is asked on the internet. Untick what should stay as it is.</p>' + rows.map(function (r, n) {
				return '<section class="kv-rev"><h4>' + esc(r.name) + "</h4>" + whoBox(r) + r.found.map(function (x, m) { return x.about ? '<div class="kv-fnd"><input type="checkbox" data-on="' + n + "." + m + '" checked aria-label="Change this one"><div><input class="tu-input" data-ti="' + n + "." + m + '" value="' + esc(x.title) + '" maxlength="120" autocomplete="off" aria-label="Name"><div data-ab="' + n + "." + m + '" class="kv-ab">' + aboutHtml(x, n, m) + "</div></div></div>" : ""; }).join("") + "</section>";
			}).join("") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button>' + btn("save", "Save", "tu-btn--primary") + "</div>",
				ready: function (w) { whoWire(rows, w); w.el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-ti"); if (k) { k = k.split("."); var x = rows[k[0]].found[k[1]]; x.title = e.target.value; x.titled = true; } }); w.el.addEventListener("change", function (e) { var k = e.target.getAttribute("data-on"); if (k) { k = k.split("."); rows[k[0]].found[k[1]].on = e.target.checked; } }); },
				act: function (a, el, w) {
					if (a === "cpub") return copyPub(rows, el); if (a !== "save") return; el.disabled = true; var n = 0; whoRest(rows);
					/* the phrase and the file that belong to them: same set, same mark */
					rows.forEach(function (r) { if (!whoKeys(r)) return; var m = whoMeta(r, {}), ids = r.found.filter(function (x) { return !x.about; }).map(function (x) { return x.id; }); v.index.items.forEach(function (i) { if (ids.indexOf(i.id) >= 0 || i.data && !i.own && i.fname === r.name) { i.set = m.set; i.acct = m.acct; i.era = m.era; i.edited = Date.now(); } }); });
					rows.reduce(function (p, r) { return r.found.reduce(function (q, x) { return q.then(function () { if (!x.on || !x.about || !v) return; n++; return S.putItem(v, Object.assign({ id: x.id, title: x.title.trim() || x.it.title }, whoMeta(r, x)), Object.assign({}, x.head, { about: whoHead(x) }), x.data && x.data.length ? x.data : null, ""); }); }, p); }, Promise.resolve()).then(function () { v.index.items.forEach(function (i) { if (i.kind === "key" && !i.role && !i.k || i.kind === "ssh" && !i.k) i.look = 1; }); w.close(true); dropOpen(); return save(many(n, "key") + " updated."); }).catch(oops);
				} });
		}).catch(function (e) { b.end(); oops(e); });
	}
	function copyPub(rows, b) { var k = b.getAttribute("data-n").split("."); navCopy(rows[k[0]].found[k[1]].about.pub); }
	/* a public key is no secret: copied without the timer that clears the clipboard */
	function navCopy(t) { (X.clip ? Promise.resolve(X.clip(t, 0)) : navigator.clipboard.writeText(t)).then(function () { toast("Copied."); }, function () { toast("The browser did not allow copying.", true); }); }
	/* in use or old: one item, or the whole set it came with */
	function eraWin(i) {
		var set = v.index.items.filter(function (x) { return i.set && x.set === i.set && x.id !== i.id; }), oth = v.index.items.filter(function (x) { return i.acct && x.acct === i.acct && x.set !== i.set && x.era !== "old"; });
		win({ title: "New or old keys?", html: "<p>MES Keys can't see which keys an account uses now, it asks nobody. To be sure, compare the <b>public keys</b> with the ones a block explorer shows for the account.</p><form>" + ERAS.map(function (e) { return '<label class="kv-ck"><input type="radio" name="kv-era" value="' + e[0] + '"' + ((i.era || "") === e[0] ? " checked" : "") + "> " + e[1] + "</label>"; }).join("") + (set.length ? '<hr><label class="kv-ck"><input type="checkbox" id="kv-eset" checked> Also the ' + many(set.length, "other item") + " of the same set</label>" : "") + (oth.length ? '<label class="kv-ck" id="kv-eol" hidden><input type="checkbox" id="kv-eoth" checked> Mark the ' + many(oth.length, "other item") + " of " + esc(i.acct) + " as old</label>" : "") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Save</button></div></form>',
			ready: function (w) { var f = function () { var l = w.find("#kv-eol"), c = w.find("[name=kv-era]:checked"); if (l) l.hidden = !c || c.value !== "new"; }; w.el.addEventListener("change", f); f(); },
			act: function (a, b, w) { if (a !== "ok") return; var e = w.find("[name=kv-era]:checked").value, c = w.find("#kv-eset"), o = w.find("#kv-eoth"), put = function (x, y) { x.era = y || undefined; x.edited = Date.now(); }; put(i, e); if (c && c.checked) set.forEach(function (x) { put(x, e); }); if (e === "new" && o && o.checked) oth.forEach(function (x) { put(x, "old"); }); w.close(true); save("Saved.").catch(oops); } });
	}

	function review(rows) { I.eccLib().then(function () { if (!v) return; rows.forEach(function (r, n) { r.n = n; whoFirst(r); });
		/* two sets of one account added together, one called "new": the other one is old */
		eraPairs(rows); review2(rows); }).catch(oops); }
	function review2(rows) {
		rows.forEach(function (r) { r.found.forEach(function (x) { x.on = !x.dup; }); r.keep = !r.found.length || (r.data.length <= BIG && !r.pic); if (r.pic && !r.found.length) r.keep = !r.fromCam; });
		/* a file with several keys gets its own folder, unless that is unticked */
		var sub = true, subSet = false; function many2(r) { return r.found.length > 1; } function ownF(r) { return S.folderName(r.name.replace(/\.[a-z0-9]+$/i, "").replace(/\//g, " ")) || "Keys"; }
		function body() {
			return rows.map(function (r, n) {
				return '<section class="kv-rev"><h4>' + (r.pic ? "🖼️ " : "📄 ") + esc(r.name) + " <small>" + (r.data ? kb(r.data.length) : "") + "</small></h4>" + (r.err ? '<p class="kv-warnline">' + esc(r.err) + "</p>" : "") +
					(r.found.length ? '<p class="kv-hint">' + many(r.found.length, "secret") + " found. Untick what you don't want.</p>" + whoBox(r) + r.found.map(function (x, m) { return '<div class="kv-fnd"><input type="checkbox" data-on="' + n + "." + m + '"' + (x.on ? " checked" : "") + ' aria-label="Save this one"><div><input class="tu-input" data-ti="' + n + "." + m + '" value="' + esc(x.title) + '" maxlength="120" autocomplete="off" aria-label="Name">' + '<div class="kv-pw"><textarea class="tu-input kv-ta' + (x.vis ? "" : " is-mask") + '" data-se="' + n + "." + m + '" rows="' + (x.secret.length > 60 ? 2 : 1) + '" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="The secret">' + esc(x.secret) + '</textarea><button type="button" class="kv-eye" data-a="vis" data-n="' + n + "." + m + '">' + (x.vis ? "Hide" : "Show") + '</button></div><div data-ba="' + n + "." + m + '">' + badge(x) + '</div><div class="kv-ab" data-ab="' + n + "." + m + '">' + aboutHtml(x, n, m) + "</div></div></div>"; }).join("") : r.err ? "" : '<p class="kv-hint">No keys were found in it' + (r.pages.length && !r.ocrDone ? " yet." : ".") + "</p>") +
					(r.pages.length && !r.ocrDone ? '<div class="kv-row">' + (r.pic ? btn("crop", "✂️ Crop, turn or make clearer", "", ' data-n="' + n + '"') : "") + btn("ocr", "🔎 Read the text in the picture", "tu-btn--primary", ' data-n="' + n + '"') + "</div>" + (r.pic ? '<p class="kv-hint">Reading works best when only the text is in the picture, straight and sharp.</p>' : "") : r.pic ? '<div class="kv-row">' + btn("crop", "✂️ Crop and read again", "", ' data-n="' + n + '"') + "</div>" : "") +
					'<label class="kv-ck"><input type="checkbox" data-keep="' + n + '"' + (r.keep ? " checked" : "") + "> Keep the whole " + (r.pic ? "picture" : "file") + " in the vault too" + (r.data && r.data.length > BIG ? " <b>(big: it makes every copy of the vault " + kb(r.data.length * 1.34) + " bigger)</b>" : "") + "</label></section>";
			}).join("") + folderField(inF()) + (rows.some(many2) ? '<label class="kv-ck"><input type="checkbox" id="kv-fsub"' + (sub ? " checked" : "") + "> " + (rows.length === 1 ? "Put them in their own folder in there, <b>" + esc(ownF(rows[0])) + "</b>" : "Make a folder in there for each file with several keys, named after the file") + "</label>" : "") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button>' + btn("save", "Put into the vault", "tu-btn--primary") + "</div>";
		}
		function at(s) { s = s.split("."); return rows[s[0]].found[s[1]]; }
		function redo(w) { var old = w.find("#kv-fo").value, nw = w.find(".kv-fnew").hidden ? null : w.find("#kv-fn").value; w.find(".kv-in").innerHTML = body(); w.find("#kv-fo").value = old; if (nw != null) { w.find("[data-fonew]").click(); w.find("#kv-fn").value = nw; } folderReady(w); }
		function ocr(n, w) {
			var r = rows[n], b = busy("Reading the picture"), i = 0, txt = ""; b.say("Getting ready… (the first time loads about 7 MB)");
			(function next() { if (i >= r.pages.length) return Promise.resolve(); return I.ocr(r.pages[i], function (p) { b.say("Reading" + (r.pages.length > 1 ? " page " + (i + 1) + " of " + r.pages.length : "") + "… " + Math.round(p * 100) + "%"); }).then(function (t) { txt += t + "\n\n"; i++; return next(); }); })().then(function () {
				b.end(); r.ocrDone = true; var have = r.found.map(function (x) { return x.secret; }), add = I.collect(txt, [], true).filter(function (x) { return have.indexOf(x.secret) < 0; }); add.forEach(function (x) { x.on = true; }); r.found = r.found.concat(add); r.text = (r.text || "") + "\n" + txt; whoFirst(r);
				if (!add.length && txt.trim().length > 3 && !r.found.length) { r.found.push({ kind: "note", title: "Text from " + r.name, secret: txt.trim(), sure: null, ocr: true, on: false, vis: true }); toast("No key was recognised. The text that was read is shown: tick it if you want to keep it."); } else if (!add.length) toast("Nothing new was found in the picture."); if (r.pic && r.found.length) r.keep = false; redo(w);
			}, function (e) { b.end(); oops(e); });
		}
		win({ title: rows.length === 1 ? "What should be kept?" : "What should be kept from these files?", wide: true, sticky: true, add: true, html: body(),
			ready: function (w) {
				folderReady(w); var again = whoWire(rows, w); w.el.addEventListener("input", function (e) { var t = e.target, k; if ((k = t.getAttribute("data-ti"))) { at(k).title = t.value; at(k).titled = true; } if ((k = t.getAttribute("data-se"))) { var x = at(k), c; x.secret = t.value.trim(); c = S.classify(x.secret); x.sure = c ? c.sure : /key|password/.test(x.kind) && x.sure !== null ? false : null; x.fixed = 0; w.find('[data-ba="' + k + '"]').innerHTML = badge(x); again(k.split(".")[0]); } });
				w.el.addEventListener("change", function (e) { var t = e.target, k; if ((k = t.getAttribute("data-on"))) at(k).on = t.checked; if ((k = t.getAttribute("data-keep")) != null) rows[k].keep = t.checked; if (t.id === "kv-fsub") { sub = t.checked; subSet = true; } });
				/* one file and a new folder typed for it: that is its own folder already */
				w.el.addEventListener("input", function (e) { var c = w.find("#kv-fsub"); if (e.target.id === "kv-fn" && c && !subSet && rows.length === 1) c.checked = sub = !e.target.value.trim(); });
			},
			act: function (a, b, w) {
				var n = b.getAttribute("data-n"); if (a === "vis") { var x = at(n); x.vis = !x.vis; w.find('[data-se="' + n + '"]').classList.toggle("is-mask", !x.vis); b.textContent = x.vis ? "Hide" : "Show"; }
				if (a === "cpub") return copyPub(rows, b); if (a === "ocr") ocr(+n, w); if (a === "crop") editPic(rows[n].orig || rows[n].pages[0]).then(function (c) { if (!c) return; rows[n].orig = rows[n].orig || rows[n].pages[0]; rows[n].pages = [c]; rows[n].ocrDone = false; return I.qrAll(c).then(function (q) { if (q.some(S.readCode)) { w.close(); return paperWin(q); } var h = rows[n].found.map(function (x) { return x.secret; }); I.collect("", q).forEach(function (x) { if (h.indexOf(x.secret) < 0) { x.on = true; rows[n].found.push(x); } }); whoFirst(rows[n]); redo(w); ocr(+n, w); }); }).catch(oops);
				if (a === "save") {
					var base = folderVal(w), jobs = [], src; rows.forEach(function (r) {
						var fo = base; if (sub && many2(r) && r.found.filter(function (x) { return x.on && x.secret; }).length + (r.keep && r.data ? 1 : 0) > 1) fo = S.folderFit(v, (base ? base + "/" : "") + ownF(r));
						r.found.forEach(function (x) { if (x.on && x.secret) jobs.push([Object.assign({ title: x.title.trim() || KINDS[x.kind][1], kind: x.kind, folder: fo, tags: [], sure: x.sure, fixed: x.fixed || 0 }, whoMeta(r, x)), { secret: x.secret, notes: "From " + r.name, about: whoHead(x) }, null]); });
						if (r.keep && r.data) { var im = r.pic || I.isPic(r); jobs.push([Object.assign(whoMeta(r, {}), { title: r.name, kind: im ? "picture" : /(^id_|ssh|\.pem$|\.ppk$)/i.test(r.name) ? "ssh" : "file", folder: fo, tags: [], fname: r.name, data: true, has: r.found.some(function (x) { return x.kind !== "note"; }) || undefined }), { fname: r.name, mime: r.mime }, r.data]); } if (!r.fromCam) src = true;
					});
					if (!jobs.length) return toast("Tick at least one thing to keep.", true); b.disabled = true; whoRest(rows); if (base) S.addFolder(v, base); jobs.forEach(function (j) { if (j[0].folder) S.addFolder(v, j[0].folder); }); var id = "";
					jobs.reduce(function (p, j) { return p.then(function () { return S.putItem(v, j[0], j[1], j[2], ""); }).then(function (it) { id = it.id; }); }, Promise.resolve()).then(function () { w.close(true); var fs = jobs.map(function (j) { return j[0].folder; }), at = fs.every(function (x) { return x === fs[0]; }) ? fs[0] : base; ui.f = at ? "d:" + at : ""; ui.q = ""; dropOpen(); ui.sel = jobs.length === 1 ? id : ""; return save(jobs.length === 1 ? "Saved." : many(jobs.length, "item") + " saved."); }).then(function () { if (src && !demo) originals(); }).catch(oops);
				}
			} });
	}
	function originals() { if (prefs.noOrig) return; win({ title: "The originals are still where they were", html: "<p>The vault holds a locked copy. The files you just added are still lying <b>unprotected</b> in their old folder.</p><ol class=\"kv-ol\"><li>Make a backup of the vault first, and check it.</li><li>Then delete the originals.</li><li>If they were in OneDrive, Dropbox, iCloud or Google Drive, also empty that service's recycle bin on its website.</li></ol><label class=\"kv-ck\"><input type=\"checkbox\" id=\"kv-no\"> Don't show this again</label><div class=\"kv-row kv-end\">" + btn("go", "Make a backup", "tu-btn--primary") + btn("x", "OK") + "</div>", act: function (a, b, w) { if (a === "go") { w.close(); ui.view = "backup"; draw(); } }, ready: function (w) { w.find("#kv-no").onchange = function () { prefs.noOrig = this.checked; savePrefs(); }; } }); }
	function editPic(c) { leaveFull(); return I.load("/main_js/photo-prep.js?v=3", function () { return !!window.MESPhotoPrep; }).then(function () { quiet(); return window.MESPhotoPrep.open(c, { title: "Cut out the part with the key", done: "Use this", mime: "image/png", maxSide: 3000 }); }).then(function (r) { return r && r.canvas; }); }

	/* ---------- camera and paper ---------- */
	/* live camera in `box`; onCodes([text]) for every frame with codes. -> {stop, shot() -> canvas} */
	function camera(box, onCodes) {
		var stop = false, st = null, vid = document.createElement("video"); vid.playsInline = true; vid.muted = true; vid.setAttribute("aria-label", "Camera"); box.textContent = ""; box.appendChild(vid);
		function shot(max) { var k = max ? Math.min(1, max / Math.max(vid.videoWidth, vid.videoHeight)) : 1, c = I.canvas(Math.round(vid.videoWidth * k), Math.round(vid.videoHeight * k)); c.getContext("2d", { willReadFrequently: true }).drawImage(vid, 0, 0, c.width, c.height); return c; }
		var ready = !navigator.mediaDevices ? Promise.reject(new Error("no camera")) : I.load("jsqr.js", function () { return !!window.jsQR; }).then(function () { return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }).then(function (s) { st = s; if (stop) { end(); return; } vid.srcObject = s; return vid.play(); }).then(function () { loop(); });
		ready.catch(function () { if (!stop) box.innerHTML = '<p class="kv-mut">The camera can\'t be used here. Choose photos instead.</p>'; });
		function loop() { if (stop) return; if (vid.videoWidth) { var t = I.qrQuick(shot(1000)); if (t) onCodes([t]); } setTimeout(loop, 90); }
		function end() { stop = true; if (st) st.getTracks().forEach(function (t) { t.stop(); }); vid.srcObject = null; } return { stop: end, shot: function () { return vid.videoWidth ? shot() : null; } };
	}
	function photoWin() {
		var cam; leaveFull(); win({ title: "Photo or QR code", wide: true, html: '<div class="kv-cam" id="kv-camb"></div><p class="kv-hint">Hold a QR code in front of the camera: it is read by itself. For printed or handwritten text, press "Take the photo". The picture stays on this device.</p><div class="kv-row">' + btn("shot", "📸 Take the photo", "tu-btn--primary") + btn("pick", "🖼️ Choose photos") + "</div>",
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { cam.stop(); w.close(); if (S.readCode(q[0])) return paperWin(q); review([{ name: "QR code", pic: true, fromCam: true, data: null, found: I.collect("", q), pages: [], ocrDone: true }]); }); },
			act: function (a, b, w) {
				if (a === "shot") { var c = cam.shot(); if (!c) return pickFiles("image/*", false, true).then(function (f) { if (f.length) { w.close(); intake(f); } }); w.close(); editPic(c).then(function (e) { if (!e) return; return new Promise(function (r) { e.toBlob(r, "image/jpeg", 0.92); }).then(bytesOf).then(function (d) { return I.qrAll(e).then(function (q) { if (q.some(S.readCode)) return paperWin(q); review([{ name: "Photo " + iso() + ".jpg", mime: "image/jpeg", pic: true, fromCam: true, data: d, codes: q, found: I.collect("", q), pages: [e] }]); }); }); }).catch(oops); }
				if (a === "pick") pickFiles("image/*", true).then(function (f) { if (f.length) { w.close(); intake(f); } });
			}, close: function () { cam.stop(); } });
	}
	/* a password shown on another screen or on paper: a QR code is read by itself, text only from the frame, and then the person compares it */
	function pwCam(id) {
		var cam, busyNow = false; leaveFull();
		function put(t, how) { var i = $(id); if (!i) return; i.value = t; i.type = "password"; var y = R.querySelector('[data-eye="' + id + '"]'); if (y) y.textContent = "Show"; i.dispatchEvent(new Event("input", { bubbles: true })); var f = i.form && i.form.querySelector(".tu-btn--primary"); (f || i).focus({ preventScroll: true }); toast("Password filled in from the " + how + "."); }
		function code(q, w) { if (!q || !q.trim()) return false; if (S.readCode(q)) { w.find("#kv-pcs").textContent = "That code is part of a paper backup, not a password."; return false; } cam.stop(); w.close(); put(q.trim(), "QR code"); return true; }
		function show(list, w) {
			var b = w.find("#kv-pcr"); w.find("#kv-pcs").textContent = list.length ? "" : "No text was found. Hold the camera closer and straight, so that the password fills the frame."; if (!list.length) { b.innerHTML = ""; return; }
			b.innerHTML = (list.length > 1 ? '<p class="kv-hint">More than one reading. Tap the right one:</p><div class="kv-pcl">' + list.map(function (t, n) { return '<button type="button" class="tu-btn tu-btn--ghost" data-a="take" data-n="' + n + '">' + esc(t) + "</button>"; }).join("") + "</div>" : "") +
				'<div class="kv-f"><label for="kv-pct">Compare every letter and put it right here</label><input class="tu-input kv-pct" id="kv-pct" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-bwignore></div><p class="kv-hint">Easy to mix up: O and 0, l and I and 1, rn and m, small and capital letters. Words are read well; a password of random signs is often read wrong, so a QR code is better for it.</p><button type="button" class="tu-btn tu-btn--primary kv-wide" data-a="use">Use this password</button>';
			w.list = list; w.find("#kv-pct").value = list[0]; b.scrollIntoView({ block: "nearest" });
		}
		function read(c, w) { busyNow = true; w.find("#kv-pcr").innerHTML = ""; w.find("#kv-pcs").textContent = "Reading…"; return I.ocrPass(c).then(function (l) { if (w.el.isConnected) show(l, w); }, function (e) { if (w.el.isConnected) w.find("#kv-pcs").textContent = e.message; }).then(function () { busyNow = false; c.width = c.height = 1; }); }
		win({ title: "Read the password with the camera", wide: true, html: '<div class="kv-scan"><div class="kv-cam" id="kv-camb"></div><i id="kv-pcf" aria-hidden="true"></i></div><p class="kv-hint">A QR code is read by itself. For text, put the password inside the frame and press the button. The picture stays on this device and is not kept.</p><div class="kv-row">' + btn("shot", "📸 Read the text in the frame", "tu-btn--primary") + btn("pick", "🖼️ Choose a photo") + '</div><p id="kv-pcs" role="status"></p><div id="kv-pcr"></div>',
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { if (!busyNow) code(q[0], w); }); },
			act: function (a, b, w) {
				if (a === "take") w.find("#kv-pct").value = w.list[+b.getAttribute("data-n")];
				if (a === "use") { var t = w.find("#kv-pct").value.trim(); if (!t) return; w.close(); put(t, "picture"); }
				if (busyNow) return;
				if (a === "shot") {
					var c = cam.shot(); if (!c) { w.find("#kv-pcs").textContent = "The camera is not ready. Choose a photo instead."; return; }
					var d = w.find("video").getBoundingClientRect(), f = w.find("#kv-pcf").getBoundingClientRect(), k = Math.min(d.width / c.width, d.height / c.height), cw = Math.min(c.width, f.width / k), ch = Math.min(c.height, f.height / k), o = I.canvas(Math.round(cw), Math.round(ch));
					o.getContext("2d", { willReadFrequently: true }).drawImage(c, (c.width - cw) / 2, (c.height - ch) / 2, cw, ch, 0, 0, o.width, o.height); c.width = c.height = 1; read(o, w);
				}
				if (a === "pick") pickFiles("image/*", false).then(function (l) { if (!l.length) return; busyNow = true; return I.toCanvas(l[0], 2600).then(function (c) { return I.qrAll(c).then(function (q) { if (!w.el.isConnected || q.length && code(q[0], w)) return; return read(c, w); }); }); }).catch(function (e) { if (w.el.isConnected && e && e.name !== "AbortError") w.find("#kv-pcs").textContent = e.message || String(e); }).then(function () { busyNow = false; });
			}, close: function () { cam.stop(); } });
	}
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-pwcam]"); if (b) pwCam(b.getAttribute("data-pwcam")); });
	var paper = null;
	function paperWin(codes) {
		var cam; if (!paper) paper = null; leaveFull();
		function take(list, w) {
			var news = 0; list.forEach(function (t) { var c = S.readCode(t); if (!c) return; if (!paper || paper.set !== c.set || paper.n !== c.n) paper = { set: c.set, n: c.n, plain: c.plain, parts: {} }; if (!paper.parts[c.i]) { paper.parts[c.i] = c.d; news++; } });
			if (paper && w) { var h = "", i, m = 0; for (i = 1; i <= paper.n; i++) { h += '<i class="' + (paper.parts[i] ? "is-on" : "") + '">' + i + "</i>"; if (!paper.parts[i]) m++; } w.find("#kv-pp").innerHTML = "<p><b>" + (paper.n - m) + " of " + paper.n + "</b> codes read</p><div class=\"kv-dots\">" + h + "</div>"; if (news && navigator.vibrate) navigator.vibrate(30); if (!m && !paper.done) { paper.done = true; finish(w); } }
		}
		function finish(w) {
			var p = paper; S.fromCodes(p.set, p.n, p.parts, p.plain).then(function (f) {
				paper = null; w.close(); if (p.plain) { if (!v) return ask("A plain text", "<p>These codes hold a plain secret, not a vault. Open or make a vault first, then scan them again to put it in.</p>", "OK"); return review([{ name: "Paper", pic: true, fromCam: true, data: null, found: I.collect(f, []).concat(I.collect(f, []).length ? [] : [{ kind: "note", title: "Text from paper", secret: f, sure: null }]), pages: [], ocrDone: true }]); }
				if (v) return joinVault(f); return adopt(f, "From paper " + iso()).then(function () { toast("All codes read. Now type the password of this paper copy."); });
			}).catch(function (e) { paper = null; w.close(); oops(e); });
		}
		win({ title: "Scan a paper backup", wide: true, html: '<div class="kv-cam" id="kv-camb"></div><div id="kv-pp"><p>Hold the printed codes in front of the camera, one after the other, in any order.</p></div><div class="kv-row">' + btn("pick", "🖼️ Use photos or a PDF scan instead") + "</div>",
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { take(q, w); }); if (codes) setTimeout(function () { take(codes, w); }, 0); },
			act: function (a, b, w) { if (a === "pick") pickFiles("image/*,.pdf", true).then(function (fs) { if (!fs.length) return; var s = busy("Reading the codes"), n = 0; fs.reduce(function (p, f) { return p.then(function () { return bytesOf(f); }).then(function (d) { return I.isPdf(f, d) ? I.pdf(d, { say: s.say }).then(function (x) { return x.codes; }) : I.toCanvas(f).then(I.qrAll); }).then(function (q) { n += q.length; s.end(); take(q, w); }); }, Promise.resolve()).then(function () { s.end(); if (!n) toast("No codes were found. Take the photo closer, from straight above, in good light.", true); }, function (e) { s.end(); oops(e); }); }); },
			close: function () { cam.stop(); } });
	}
	/* another vault file while one is open: take its items over */
	function joinVault(f) {
		return askPass("Take over the items?", "<p>This is " + (f.id === D.file.id ? "another copy of the open vault" : "another vault") + ". Its items can be added to the open one. Type <b>its</b> password.</p>", function (p) { return S.open(f, p, KFS); }, "Add its items", f).then(function (r) { if (!r) return; return S.merge(v, r[1]).then(function (o) { return save(o.added + o.newer ? many(o.added, "new item") + ", " + o.newer + " updated." + (o.skipped.length ? " Not taken over (own password): " + o.skipped.join(", ") : "") : "Nothing new in it: you have everything already."); }); }).catch(oops);
	}

	/* ---------- where it is kept ---------- */
	function safe(n) { return '<span class="kv-safety" role="img" aria-label="Safety ' + n + ' of 5" title="How safe: ' + n + ' of 5"><i class="' + (n > 0 ? "on" : "") + '"></i><i class="' + (n > 1 ? "on" : "") + '"></i><i class="' + (n > 2 ? "on" : "") + '"></i><i class="' + (n > 3 ? "on" : "") + '"></i><i class="' + (n > 4 ? "on" : "") + '"></i></span>'; }
	function place(icon, name, n, text, state, acts) { return '<section class="kv-place"><h3>' + icon + " " + name + "</h3>" + safe(n) + "<p>" + text + "</p>" + (state ? '<p class="kv-state">' + state + "</p>" : "") + '<div class="kv-row">' + acts + "</div></section>"; }
	function vPlaces(el) {
		var l = D.__mcl, fs = !!window.showSaveFilePicker, brave = !!navigator.brave, where = l && (l.p === "file" ? "" : { onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p]);
		el.innerHTML = '<p>Every copy is the same locked file. The less a place has to do with the internet, the safer it is.</p><div class="kv-places">' +
			place("🖨️", "Paper", 5, "Can't be hacked, lasts for decades. Keep it dry and away from the password.", "", btn("backup", "Print a copy", "tu-btn--primary")) +
			place("🔌", "USB stick", 5, "Only reachable while it is plugged in. Sticks can fail, so check it once a year.", "", btn("backup", "Copy to a USB stick", "tu-btn--primary")) +
			(X.noFs ? "" : place("💻", "A file on this computer", 4, "You decide the folder. A folder that syncs (OneDrive, iCloud Drive, Dropbox) also puts it into that cloud." + (!fs && !phone ? (brave ? " <b>Brave</b> needs one switch for this: open <code>brave://flags/#file-system-access-api</code>, choose Enabled and restart. Until then use Save a copy." : " This browser can only save copies; Chrome and Edge can also keep one file up to date.") : ""), l && l.p === "file" ? (cloud && cloud.auto() ? "✓ Kept up to date in <b>" : "Saved on request in <b>") + esc(l.name) + "</b>" : "", (fs ? btn("cloud", l && l.p === "file" ? "Change" : "Keep it in a file", "tu-btn--primary") : "") + btn("savecopy", "Save a copy"))) +
			place(X.noFs ? "📱" : "🌐", X.noFs ? "This phone" : X.desk ? "This program" : "This browser", 3, X.noFs ? "Quick to open. Lost when the app is deleted, so make a backup." : "Quick to open. It is gone when the browser's data is cleared, so never let it be the only copy.", D.here ? "✓ A locked copy is here" + (D.persist ? ", and the browser has promised not to throw it away" : "") : "No copy here", btn("here", D.here ? "Remove from this " + (X.noFs ? "phone" : "browser") : "Keep a copy here")) +
			(X.desk ? "" : X.noCloud ? place("☁️", "iCloud, Drive, OneDrive, Dropbox", 3, "Save a locked copy with the phone's own share window. Only your password protects it there.", "", btn("savecopy", "Save a copy to…", "tu-btn--primary")) :
				place("☁️", "OneDrive, Dropbox, Google Drive", 3, "The same vault on all your devices. The company only gets the locked file, so everything depends on a strong password.", where ? (cloud && cloud.auto() ? "✓ Kept up to date in <b>" : "Saved on request in <b>") + where + "</b>: " + esc(l.name) + (l.code ? ' <span class="kv-bad">(' + esc(l.err || l.code) + ")</span>" : "") : "", btn("cloud", where ? "Change" : "Connect", "tu-btn--primary")) +
				place("🍎", "iCloud", 3, ios ? "Save a copy, then choose <b>Files</b> and <b>iCloud Drive</b>. To open it here: Open a vault file." : "On a Mac, keep the file in the <b>iCloud Drive</b> folder. On an iPhone, save a copy into the Files app.", "", fs ? btn("cloud", "Keep it in a file") : btn("savecopy", "Save a copy"))) +
			(X.noHive ? "" : place("⛓️", "Hive blockchain", 1, "<b>Public and permanent.</b> Everyone can download the locked copy, forever, and nobody can delete it, not even you. If its password is ever found, it opens. Not for owner keys or recovery phrases.", "Off", btn("hive", "Save chosen items…") + btn("hiveget", "Get a copy back"))) + "</div>" + '<div class="kv-row">' + btn("offline", "✈️ Use it without internet") + btn("closev", "Close this vault") + "</div>";
		if (navigator.storage && navigator.storage.persisted && D.persist == null) navigator.storage.persisted().then(function (y) { D.persist = !!y; if (y && ui.view === "places" && v) draw(); });
	}
	function offlineWin() {
		win({ title: "Use it without internet", wide: true, html: "<p>MES Keys needs no internet. With the connection off, nothing can get in or out while your keys are on the screen.</p><ol class=\"kv-ol\">" + (X.app ? "" : "<li><b>Open this page once</b> while you are online. After that it opens without internet too.</li>") + "<li><b>Switch Wi-Fi off</b> (or airplane mode). The sign at the top then says Offline.</li><li>Unlock, do what you need, and <b>press Lock now</b>.</li><li>Close the " + (X.app ? "app" : "browser window") + ", then switch Wi-Fi on again.</li></ol><p><b>Even better for the most precious keys:</b> download the offline reader below and open your vault with it from a USB stick. It is one small page that is not allowed to connect to anything, and it works on a computer that never goes online." + (X.app ? "" : " A private window without browser extensions is also a good idea: an extension can read every page you open.") + "</p><div class=\"kv-row\">" + btn("reader", "⬇ Download the offline reader", "tu-btn--primary") + "</div>", act: function (a) { if (a === "reader") readerHtml(null).then(function (h) { return download(S.utf8(h), "MES Keys offline reader.html"); }).catch(oops); } });
	}

	/* ---------- backups ---------- */
	function noteBackup(kind, ok) { v.index.backups.unshift({ t: Date.now(), k: kind, ok: !!ok }); v.index.backups = v.index.backups.slice(0, 40); return save(); }
	function vBackup(el) {
		var K = { usb: "USB stick / folder", paper: "Paper, locked", plain: "Paper, readable", file: "Saved file", check: "Checked a copy" };
		el.innerHTML = (nagDue() && nagOff() ? '<p class="kv-warnbox">' + nagText() + "</p>" : "") + '<p>Two copies in two different places are enough: for example a USB stick at home and paper somewhere else.</p><div class="kv-places">' +
			'<section class="kv-place"><h3>🔌 USB stick</h3><p>Puts the locked vault <b>and</b> the offline reader on it, reads both back and checks them.</p><div class="kv-row">' + btn("usb", window.showDirectoryPicker ? "Choose the USB stick" : "Save the backup files", "tu-btn--primary") + "</div></section>" +
			'<section class="kv-place"><h3>🖨️ Paper, locked</h3><p>QR codes that only open with a password. Good for keys and phrases; whole PDFs are too big. The finder of the paper can\'t read it.</p><div class="kv-row">' + btn("printlock", "Choose and print", "tu-btn--primary") + '</div></section><section class="kv-place"><h3>🖨️ Paper, readable</h3><p>The secrets as text and QR codes. Needs no password and no computer, so <b>whoever finds it has your keys</b>. For a safe or a bank box.</p><div class="kv-row">' + btn("printplain", "Choose and print") + "</div></section>" +
			'<section class="kv-place"><h3>✅ Check a backup</h3><p>Opens a copy, compares it with this vault and tells you if anything is missing or damaged.</p><div class="kv-row">' + btn("check", "Check a file") + btn("checkpaper", "Check paper") + "</div></section></div>" +
			'<h3>Done so far</h3>' + (v.index.backups.length ? '<ul class="kv-hist">' + v.index.backups.slice(0, 12).map(function (b) { return "<li>" + (b.ok ? "✅" : "⬜") + " <b>" + d8(b.t) + "</b> " + esc(K[b.k] || b.k) + (b.ok ? "" : " (not checked)") + "</li>"; }).join("") + "</ul>" : '<p class="kv-mut">No backup yet.</p>') + '<div class="kv-row">' + btn("remind", "📅 Remind me every year (calendar file)") + "</div>";
	}
	function usb() {
		var f = D.file, name = "My keys " + iso() + ".meskeys", html = "Open my keys " + iso() + ".html", txt = "This folder holds a locked MES Keys vault.\r\n\r\n1. \"" + name + "\" is the vault. It opens at https://mes.fm/keys or with the MES Keys apps.\r\n2. \"" + html + "\" is the same vault with an offline reader. Double-click it: it opens in a browser, without internet.\r\n\r\nBoth need the vault's password" + (S.keyFiles(f).length ? " and its key file, which is on another stick" : "") + ". That is not here on purpose.\r\n";
		if (!window.showDirectoryPicker) return readerHtml(f).then(function (h) { return download(S.utf8(S.stringify(f)), name).then(function () { return new Promise(function (r) { setTimeout(r, 600); }); }).then(function () { return download(S.utf8(h), html); }); }).then(function () { return noteBackup("file", false); }).then(function () { win({ title: "Two files were saved", html: "<ol class=\"kv-ol\"><li>Find <b>" + esc(name) + "</b> and <b>" + esc(html) + "</b> (usually in Downloads).</li><li>Copy both to the USB stick.</li><li>Then press Check a file and choose the copy <b>on the stick</b>.</li></ol><div class=\"kv-row kv-end\">" + btn("check", "Check a file", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } }); }).catch(oops);
		quiet(); var b; window.showDirectoryPicker({ mode: "readwrite", id: "mes-keys-usb" }).then(function (d) {
			b = busy("Copying and checking"); function put(n, t) { b.say("Writing " + n + "…"); return d.getFileHandle(n, { create: true }).then(function (h) { return h.createWritable().then(function (w) { return w.write(t).then(function () { return w.close(); }); }).then(function () { return h.getFile(); }); }).then(bytesOf); }
			return readerHtml(f).then(function (h) { return put(name, S.stringify(f)).then(function (x) { b.say("Reading it back…"); return S.parse(x); }).then(function (g) { if (g.sum !== f.sum) throw new Error("The copy is not the same as the vault. Try another stick."); return put(html, h); }).then(function (x) { return S.parse(x); }).then(function (g) { if (g.sum !== f.sum) throw new Error("The reader copy is damaged. Try another stick."); return put("Read me.txt", txt); }); }).then(function () { b.end(); return noteBackup("usb", true); }).then(function () { win({ title: "✅ Copied and checked", html: "<p>Three files are in <b>" + esc(d.name) + "</b>. They were read back and are the same as your vault.</p><ul class=\"kv-ul\"><li>Eject the stick properly before you pull it out.</li><li>Keep it away from the paper with the password" + (S.keyFiles(f).length ? " <b>and from the key file</b>. The key file was not copied to this stick, on purpose" : "") + ".</li><li>Later changes in the vault are not on the stick: copy again after important changes.</li></ul>" }); });
		}).catch(function (e) { if (b) b.end(); oops(e); });
	}
	function chooser(title, intro, extra, yes, fn, o) {
		o = o || {}; var its = v.index.items.filter(o.only || function () { return true; }).sort(function (a, b) { return a.title.localeCompare(b.title); });
		if (!its.length) return toast(o.only ? "There are no items in this folder." : "The vault is empty.", true);
		win({ title: title, wide: true, html: "<form>" + intro + (its.length >= 10 ? '<input type="search" class="tu-input kv-pq" placeholder="Search" aria-label="Search the items" autocomplete="off" spellcheck="false">' : "") + '<div class="kv-row"><button type="button" class="kv-link" data-a="all">All</button><button type="button" class="kv-link" data-a="none">None</button></div><div class="kv-pick">' + its.map(function (i) { var no = o.no && o.no(i); return '<label class="kv-ck' + (no ? " is-no" : "") + '"><input type="checkbox" value="' + i.id + '"' + (no ? " disabled" : o.on ? (o.on(i) ? " checked" : "") : o.off ? "" : ui.sel ? (ui.sel === i.id ? " checked" : "") : i.data ? "" : " checked") + "> " + (KINDS[i.kind] || KINDS.note)[0] + " " + esc(i.title) + " <small>" + (no ? esc(no) : o.say ? esc(o.say(i)) : i.data ? kb(i.size) : "") + "</small></label>"; }).join("") + "</div>" + extra + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + yes + "</button></div></form>",
			ready: function (w) { var q = w.find(".kv-pq"); if (q) { q.addEventListener("input", function () { var t = q.value.trim().toLowerCase().split(/\s+/); [].forEach.call(w.el.querySelectorAll(".kv-pick label"), function (l) { var h = l.textContent.toLowerCase(); l.hidden = !t.every(function (x) { return h.indexOf(x) >= 0; }); }); }); q.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); }); } if (o.ready) o.ready(w); },
			act: function (a, b, w) { var c = [].slice.call(w.el.querySelectorAll(".kv-pick input:not(:disabled)")); if (a === "all" || a === "none") return c.forEach(function (x) { if (!x.closest("label").hidden) x.checked = a === "all"; }); if (a !== "ok") return o.act && o.act(a, b, w); var ids = c.filter(function (x) { return x.checked; }).map(function (x) { return x.value; }), er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"); er.textContent = ""; if (!ids.length) { er.textContent = "Tick at least one item."; return; } go.disabled = true; Promise.resolve().then(function () { return fn(ids, w); }).then(function (x) { if (x === false) go.disabled = false; }, function (e) { go.disabled = false; if (e.code !== "cancel") er.textContent = e.message; }); } });
	}
	function sheet(html) { stopPrint(); var p = document.createElement("div"); p.id = "kv-print"; p.innerHTML = html; document.body.appendChild(p); document.documentElement.classList.add("kv-printing"); return p; }
	function stopPrint() { var p = $("kv-print"); if (p) p.remove(); document.documentElement.classList.remove("kv-printing"); }
	function print(html) { leaveFull(); var p = sheet(html); quiet(600000); if (X.print) return Promise.resolve(X.print(p.innerHTML)).then(stopPrint, function (e) { stopPrint(); throw e; }); return new Promise(function (res) { var end = function () { window.removeEventListener("afterprint", end); setTimeout(function () { stopPrint(); res(); }, 300); }; window.addEventListener("afterprint", end); setTimeout(function () { window.print(); }, 60); }); }
	function codeGrid(cs, id) { return '<div class="p-grid">' + cs.map(function (c, n) { return '<figure><div>' + I.qrSvg(c) + "</div><figcaption>" + (n + 1) + " of " + cs.length + (id ? " · " + id : "") + "</figcaption></figure>"; }).join("") + "</div>"; }
	var MAXC = 48;
	function printLocked() {
		chooser("Print a locked copy", "<p>The ticked items become QR codes that only open with a password. Files need many codes: more than " + MAXC + " codes are not printed.</p>", '<div class="kv-f"><b>Password for this paper</b><p class="kv-hint">Type one of this vault\'s passwords, or a new strong one. Write it down somewhere else, never on the same sheet.</p>' + newPass("kv-pp1", "Password for the paper") + "</div>" + (kfHave(D.file) ? '<label class="kv-ck"><input type="checkbox" id="kv-pk" checked> The paper needs the key file too</label><p class="kv-hint">Without the tick the password alone opens the paper. That helps if the key file is ever lost, and it helps a thief who knows the password.</p>' : ""), "Print", function (ids, w) {
			var p = $("kv-pp1").value, own = false, kf = $("kv-pk") && $("kv-pk").checked ? kfHave(D.file) : null; return S.check(D.file, p, KFS).then(function () { own = true; }, function () { takePass("kv-pp1"); return okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); }); }).then(function () { return I.qrLib(); }).then(function () { return S.extract(v, ids, p, { kf: kf }); }).then(function (n) { return S.toCodes(n.file); }).then(function (cs) {
				if (cs.length > MAXC) throw new Error("That would be " + cs.length + " codes. Untick the big files; put those on a USB stick instead."); var id = S.readCode(cs[0]).set;
				return print('<h1>MES Keys: locked paper backup</h1><p>Printed ' + d8(Date.now()) + " · " + many(ids.length, "item") + " · " + many(cs.length, "code") + " · sheet " + id + "</p><p><b>To open it:</b> go to <b>mes.fm/keys</b> (or the MES Keys app, or the offline reader), press <b>Scan a paper backup</b> and hold all the codes in front of the camera, in any order. Then " + (kf ? "choose the key file and " : "") + "type the password. The codes are useless without " + (kf ? "both: keep them in other places, not with" : "the password: keep it in another place, not on") + " this sheet.</p>" + codeGrid(cs, id)).then(function () { w.close(true); return noteBackup("paper", false); }).then(function () { printed(); });
			});
		});
	}
	function printed() { win({ title: "Now check the paper", html: "<p>Printers smear and cut things off. Scan the sheet once with the camera (or take photos of it): the vault tells you whether every code can be read.</p><p>If you saved it as a PDF instead of printing, remember that this file is another copy.</p><div class=\"kv-row kv-end\">" + btn("x", "Later") + btn("checkpaper", "Check paper", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } }); }
	function printPlain(ids, w) {
		var h = ""; return I.qrLib().then(function () { return ids.reduce(function (p, id) { return p.then(function () { var i = S.find(v, id); return (i.own ? (ui.open && ui.open.id === id ? ui.open : askPass("\"" + i.title + "\" has its own password", "", function (q) { return S.getItem(v, id, q); }).then(function (r) { if (!r) throw S.fail("cancel", ""); return r[1]; })) : S.getItem(v, id)); }).then(function (x) {
			var i = S.find(v, id), t = x.head.secret || (x.data.length ? I.asText(x.data) : ""); if (!t) { h += "<section><h2>" + esc(i.title) + "</h2><p>(A file: it can't be printed as text. Open it and print it from its own program, or put it on a USB stick.)</p></section>"; return; }
			var phrase = i.kind === "phrase", qr = new Blob([t]).size <= 700 ? Promise.resolve([t]) : S.textCodes(t); return qr.then(function (cs) { h += "<section><h2>" + esc(i.title) + "</h2><p>" + esc([i.folder, x.head.user && "User name: " + x.head.user, x.head.url].filter(Boolean).join(" · ")) + "</p>" + (phrase ? "<ol>" + t.trim().split(/\s+/).map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ol>" : '<pre class="' + (t.length > 300 ? "p-long" : "") + '">' + (t.length > 130 || /\s/.test(t) ? esc(t) : t.replace(/.{1,4}/g, function (q) { return "<span>" + esc(q) + "</span>"; })) + "</pre>") + (cs.length > MAXC ? "" : codeGrid(cs)) + (x.head.about && x.head.about.pub && x.head.about.of === G.id(t) ? "<p>" + (i.kind === "ssh" ? "" : "Public key: " + esc(x.head.about.pub)) + (x.head.about.fp ? "Fingerprint: " + esc(x.head.about.fp) : "") + "</p>" : "") + (i.era === "old" ? "<p><b>Old key, replaced.</b></p>" : "") + (x.head.notes ? "<p>" + esc(x.head.notes) + "</p>" : "") + "</section>"; });
		}); }, Promise.resolve()); }).then(function () { return print('<h1>Keys: keep this paper locked away</h1><p>Printed ' + d8(Date.now()) + ' from MES Keys. <b>Not encrypted: whoever has this paper has these keys.</b> The gaps in the text only make it easier to read, the keys have no spaces. Each QR code holds the text above it; with several codes, scan them at mes.fm/keys.</p>' + h); }).then(function () { if (w) w.close(true); return demo ? null : noteBackup("plain", false); });
	}
	function plainWarn(fn) { ask("Print readable keys?", "<p><b>Whoever sees, finds or photographs this paper has your keys.</b></p><ul class=\"kv-ul\"><li>Use your own printer, with a cable if you can. Shared and office printers can keep a copy.</li><li>Don't choose \"Save as PDF\": that makes an unprotected file.</li><li>Don't take a photo of the sheet.</li><li>Keep it in a safe, a bank box, or another place only you can get to.</li></ul>", "I understand, go on", true).then(function (y) { if (y) fn(); }); }
	function compare(f, how) {
		return askPass("Password of this copy", "<p>The file is whole. Now its password, to look inside. This also shows that you still know it.</p>", function (p) { return S.open(f, p, KFS); }, "Check", f).then(function (r) {
			if (!r) return; var o = r[1], bad = [], n = 0; return o.index.items.reduce(function (p, i) { return p.then(function () { return S.getItem(o, i.id); }).then(function () { n++; }, function (e) { if (e.code === "itempass") n++; else bad.push(i.title); }); }, Promise.resolve()).then(function () {
				var same = f.id === D.file.id, miss = same ? v.index.items.filter(function (i) { var x = S.find(o, i.id); return !x || x.edited < i.edited; }) : []; var ok = !bad.length && !o.warnings.length;
				return (ok && same && !demo ? noteBackup("check", true) : Promise.resolve()).then(function () { win({ title: ok ? "✅ This copy is good" : "⚠️ This copy has a problem", html: "<p>" + many(n, "item") + " can be opened. Saved " + d8(o.index.saved) + ".</p>" + (bad.length ? "<p><b>Damaged:</b> " + esc(bad.join(", ")) + "</p>" : "") + (!same ? "<p>It is not a copy of the open vault but another one.</p>" : miss.length ? "<p><b>Newer or missing here:</b> " + esc(miss.map(function (i) { return i.title; }).slice(0, 12).join(", ")) + (miss.length > 12 ? " and more" : "") + ". " + (how === "paper" ? "That is fine if you only printed some items." : "Make a new backup.") + "</p>" : "<p>It has everything that is in your vault now.</p>") }); });
			});
		}).catch(oops);
	}
	function checkFile() { pickFiles(phone ? "" : ".meskeys,.html", false).then(function (f) { if (!f.length) return; return bytesOf(f[0]).then(S.parse).then(function (x) { return compare(x); }); }).catch(function (e) { toast(e.message, true); }); }
	function checkPaper() { var keep = joinVault; joinVault = function (f) { joinVault = keep; return compare(f, "paper"); }; paper = null; paperWin(); var w = stack[stack.length - 1], c = w.close; w.close = function (x) { setTimeout(function () { joinVault = keep; }, 4000); c(x); }; }
	function remind() { var d = new Date(Date.now() + 365 * 864e5), z = function (x) { return iso(x).replace(/-/g, ""); }; download(S.utf8("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//mes.fm//MES Keys//EN\r\nBEGIN:VEVENT\r\nUID:" + S.newId() + "@mes.fm\r\nDTSTAMP:" + z() + "T000000Z\r\nDTSTART;VALUE=DATE:" + z(d) + "\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Check the backup (USB stick and paper)\r\nDESCRIPTION:mes.fm/keys > Backups > Check a backup\r\nTRANSP:TRANSPARENT\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Check the backup\r\nTRIGGER:PT9H\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"), "check-backup.ics"); toast("Open the file to add the reminder to your calendar."); }

	/* ---------- passwords ---------- */
	function vPass(el) {
		el.innerHTML = "<p>Each of these opens the whole vault. Give another person their own one, or keep a second one for emergencies.</p><ul class=\"kv-locks\">" + v.index.locks.map(function (l) { return "<li><span>" + (l.kind === "device" ? "📱" : "🔑") + " <b>" + esc(l.label) + "</b><small>" + (l.kind === "device" ? "Face ID or fingerprint, " : "") + (S.lockFile(D.file, l.id) ? "password <b>and</b> key file, " : "") + "added " + d8(l.made) + (l.id === v.lock ? " · used now" : "") + "</small></span>" + (S.lockFile(D.file, l.id) ? btn("kfoff", "Without key file", "", ' data-id="' + l.id + '"') : "") + btn("rmlock", "Remove", "tu-btn--ghost kv-red", ' data-id="' + l.id + '"') + "</li>"; }).join("") + "</ul>" + kfAlone() + '<div class="kv-row">' + btn("addlock", "➕ Add a password", "tu-btn--primary") + btn("chlock", "Change a password") + (KF_ON && v.index.locks.some(function (l) { return l.kind !== "device" && !S.lockFile(D.file, l.id); }) ? btn("kfon", "📎 Also ask for a key file") : "") + (X.bio ? btn("bioadd", "📱 Unlock with " + esc(X.bio.name || "Face ID / fingerprint")) : "") + "</div>" + (X.app && !X.bio ? '<p class="kv-hint">📱 To open the vault with a fingerprint or face, set one up in the settings of this device first, then start the app again.</p>' : "") +
			"<details class=\"kv-more\"><summary>Somebody knows a password they should not</summary><p>Removing a password locks this vault for it. But an <b>older copy</b> of the file (on a stick, in a cloud) still opens with the old password, and whoever opened it could have kept its inner key. So: </p><ol class=\"kv-ol\"><li>Start with a new inner key (button below). Every item is locked again, and only the password you type then is left.</li><li>Delete old copies and make new backups.</li><li>If they may have seen the keys themselves, change those keys: no vault can undo that.</li></ol><div class=\"kv-row\">" + btn("rekey", "Lock everything again with a new inner key") + "</div></details>";
	}
	/* once one password needs the key file: what still opens the vault without it */
	function kfAlone() {
		if (!S.keyFiles(D.file).length) return ""; var a = v.index.locks.filter(function (l) { return !S.lockFile(D.file, l.id); }); if (!a.length) return "";
		return '<div class="kv-warnbox"><b>' + a.map(function (l) { return esc(l.label); }).join(", ") + "</b> still open" + (a.length === 1 ? "s" : "") + " this vault <b>without</b> the key file. That can be on purpose, as an emergency way in. If not, remove it" + (KF_ON && a.some(function (l) { return l.kind !== "device"; }) ? " or ask for the key file there too" : "") + ".</div>";
	}
	/* another inner key: the new session takes the place of the open one */
	function swapped(n) {
		v = n; D.seen = D.file.sum; D.file = v.file; D.at = Date.now(); D.cloudSum = ""; return (D.here ? tx("readwrite", function (s) { return s.put(record()); }).then(function () { D.seen = D.file.sum; }) : Promise.resolve()).then(function () { if (cloud && D.__mcl) cloud.changed(D); });
	}
	/* the password p now needs the key file kf; the only password of the vault: a new inner key too, so that older copies are no way in */
	function kfTurn(p, kf) {
		return S.check(D.file, p, KFS).then(function (old) {
			if (S.lockFile(D.file, old)) throw new Error("This password asks for the key file already."); var l = v.index.locks.filter(function (x) { return x.id === old; })[0];
			return S.addLock(v, p, p, (l && l.label) || "Password", { kf: kf, kfs: KFS }).then(function (id) { S.removeLock(v, old); if (v.lock === old) v.lock = id; kfAdd(kf); });
		}).then(function () { if (v.index.locks.length > 1) return save().then(function () { return false; }); return S.rekey(v, p, KFS).then(swapped).then(function () { draw(); return true; }); });
	}
	function kfDone(all) {
		win({ title: "✅ The key file is turned on", html: '<ul class="kv-ul"><li><b>To open the vault:</b> choose the key file, then type the password. It asks every time after locking.</li><li><b>Take the stick out</b> when the vault is open, and never keep the key file next to the vault: not in the same folder, not in the same cloud.</li><li><b>Older copies</b> of the vault (USB, paper, cloud) still open with the password alone. Make new backups now, then delete the old ones.</li></ul>' + kfAlone() + (all ? "" : "<p>Whoever has an older copy <b>and</b> the password could also get into the new vault. To close that way too, lock everything again with a new inner key. Only one password is left then; add the others again.</p>") + '<div class="kv-row kv-end">' + (all ? "" : btn("rekey", "New inner key")) + btn("backup", "Make a new backup", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } });
	}
	function kfOn() {
		if (demo) return toast("This is only a pretend vault.");
		var intro = "<p>To open the vault you then need two things: your password <b>and</b> a small file that you keep on a USB stick. Somebody who finds out the password still can't get in.</p>";
		if (S.keyFiles(D.file).length) return askPass("Also ask for the key file", "<p>Type the password that should need the vault's key file from now on.</p>", function (p) { var k = kfHave(D.file); if (!k) throw new Error("Choose the key file first."); return kfTurn(p, k); }, "Turn it on", D.file).then(function (r) { if (r) kfDone(r[1]); }).catch(oops);
		var kf = S.newKeyFile(), name = "MES key file " + kf.id.slice(0, 4) + ".keyfile", saved = [null, null], ok = [false, false], fs = window.showSaveFilePicker && !X.noFs;
		function row(n) {
			return "<section class=\"kv-place kv-copy\"><h3>" + (n ? "2️⃣ The second copy" : "1️⃣ The copy you will use") + "</h3><p>" + (n ? "For the day the first one is lost: another stick, kept in another place." : "On a USB stick" + (X.noFs ? " or somewhere else you can choose files from." : ".")) + '</p><div class="kv-row">' + (ok[n] ? '<span class="kv-chip is-ok">✓ Saved and checked</span>' : btn("save" + n, saved[n] ? "⬇ Save it again" : "⬇ Save it", saved[n] ? "" : "tu-btn--primary") + (fs || !saved[n] ? "" : btn("show" + n, "Check it", "tu-btn--primary"))) + "</div>" + (!fs && saved[n] && !ok[n] ? '<p class="kv-hint">Put it where it should stay, then press Check it and choose it <b>there</b>' + (n ? ", not the first copy" : "") + ".</p>" : "") + "</section>";
		}
		function same(b) { var k = S.readKeyFile(b); if (!k || k.id !== kf.id) throw new Error("That is not the key file you just saved. Choose \"" + name + "\"."); }
		win({ title: "Also ask for a key file", sticky: true, wide: true, html: "<form>" + intro + '<div class="kv-warnbox"><b>If every copy of the file is lost, this way in is gone for good.</b> Nobody can make the file again. That is why you save it twice now, in two different places.</div><p class="kv-hint">All your devices need MES Keys 1.1 or newer to open the vault afterwards.</p><div class="kv-places" id="kv-kc">' + row(0) + row(1) + "</div>" + pwField("kv-kp", "The password that should need the file") + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Turn it on</button></div></form>',
			act: function (a, b, w) {
				var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), m = /^(save|show)([01])$/.exec(a), n = m && +m[2], done = function () { w.find("#kv-kc").innerHTML = row(0) + row(1); quiet(600000); }, bad = function (e) { quiet(600000); if (e.code !== "cancel" && e.name !== "AbortError") er.textContent = e.message; }; er.textContent = ""; quiet(600000);
				if (m && m[1] === "save") {
					var bytes = S.utf8(S.keyFileText(kf)); if (!fs) return Promise.resolve(download(bytes, name)).then(function () { saved[n] = true; done(); }).catch(bad);
					return window.showSaveFilePicker({ suggestedName: name, id: "mes-keys-kf" + n }).then(function (h) {
						return (saved[1 - n] ? h.isSameEntry(saved[1 - n]) : Promise.resolve(false)).then(function (y) { if (y) throw new Error("That is the same place as the other copy. Choose another stick or folder."); return h.createWritable(); }).then(function (o) { return o.write(bytes).then(function () { return o.close(); }); }).then(function () { return h.getFile(); }).then(bytesOf).then(function (x) { same(x); saved[n] = h; ok[n] = true; done(); });
					}).catch(bad);
				}
				if (m) return pickFiles("", false).then(function (f) { if (f.length) return bytesOf(f[0]).then(function (x) { same(x); ok[n] = true; done(); }); }).catch(bad);
				if (a !== "ok") return; var p = $("kv-kp").value; if (!ok[0] || !ok[1]) { er.textContent = "First save both copies" + (fs ? "." : " and check them."); return; } if (!p) { er.textContent = "Type the password."; return; }
				go.disabled = true; go.textContent = "Locking…"; setTimeout(function () { kfTurn(p, kf).then(function (all) { w.close(true); quiet(1); kfDone(all); }, function (e) { go.disabled = false; go.textContent = "Turn it on"; er.textContent = e.message; }); }, 30);
			} });
	}
	function kfOff(id) {
		var l = v.index.locks.filter(function (x) { return x.id === id; })[0];
		return askPass("Open without the key file?", "<p>\"" + esc(l.label) + "\" then opens the vault by itself again, without the file.</p>", function (p) {
			return S.check(D.file, p, KFS).then(function (lid) { if (lid !== id) throw new Error("That is another password of this vault."); return S.addLock(v, p, p, l.label, { kfs: KFS }); }).then(function (n) { S.removeLock(v, id); if (v.lock === id) v.lock = n; return save("The password alone opens it again."); });
		}, "Without key file", D.file).catch(oops);
	}
	function lockWin(change) {
		var ls = v.index.locks.filter(function (l) { return l.kind !== "device"; }), hasKf = S.keyFiles(D.file).length;
		win({ title: change ? "Change a password" : "Add a password", sticky: true, html: "<form>" + (change ? '<div class="kv-f"><label for="kv-wl">Which one</label><select class="tu-select" id="kv-wl">' + ls.map(function (l) { return '<option value="' + l.id + '"' + (l.id === v.lock ? " selected" : "") + ">" + esc(l.label) + "</option>"; }).join("") + "</select></div>" : '<div class="kv-f"><label for="kv-ll">Whose or what for</label><input class="tu-input" id="kv-ll" maxlength="60" autocomplete="off" placeholder="for example: Emergency, in the safe"></div>') + kfField(D.file) + pwField("kv-cur", "A password that works now") + newPass("kv-np", "New password") + (hasKf && !change ? '<label class="kv-ck"><input type="checkbox" id="kv-nk" checked> This password needs the key file too</label>' : "") + '<label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote the new password on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + (change ? "Change it" : "Add it") + "</button></div></form>",
			act: function (a, b, w) {
				if (a !== "ok") return; var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), p; er.textContent = ""; try { p = takePass("kv-np"); if (!$("kv-wr").checked) throw new Error("Write it down first, then tick the box. Nobody can reset it for you."); } catch (e) { er.textContent = e.message; return; }
				var old = change && $("kv-wl").value, lab = change ? ls.filter(function (l) { return l.id === old; })[0].label : $("kv-ll").value.trim() || "Password " + (ls.length + 1), want = change ? S.lockFile(D.file, old) : hasKf && $("kv-nk").checked, kf = want ? KFS.filter(function (k) { return want === true || k.id === want; })[0] : null; if (want && !kf) { er.textContent = "Choose the key file first."; return; } go.disabled = true;
				okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); return S.addLock(v, $("kv-cur").value, p, lab, { kfs: KFS, kf: kf }); }).then(function (id) { if (old) { S.removeLock(v, old); if (v.lock === old) v.lock = id; } w.close(true); return save(change ? "Password changed. Older copies of the vault still open with the old one." : "Password added."); }).catch(function (e) { go.disabled = false; er.textContent = e.code === "wrong" ? "The password that works now is not right." : e.message; });
			} });
	}
	function ownPass() {
		var i = S.find(v, ui.sel), o = ui.open; if (!o) return;
		win({ title: i.own ? "The item's own password" : "Give it its own password", sticky: true, html: "<form><p>" + (i.own ? "Set a new one, or remove it." : "The item then needs this second password, even when the vault is open. Its name stays visible in the list.") + "</p>" + newPass("kv-ip", "Password for this item") + '<label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote it on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end">' + (i.own ? btn("rm", "Remove the item password") : "") + '<button class="tu-btn tu-btn--primary">Set it</button></div></form>',
			act: function (a, b, w) { var p = "", er = w.find(".kv-err"); if (a === "ok") { try { p = takePass("kv-ip"); if (!$("kv-wr").checked) throw new Error("Write it down first, then tick the box."); } catch (e) { er.textContent = e.message; return; } } else if (a !== "rm") return; (p ? okWeak(p) : Promise.resolve(true)).then(function (y) { if (!y) return; return S.putItem(v, { id: i.id }, o.head, o.data, p).then(function () { w.close(true); dropOpen(); ui.sel = p ? "" : i.id; return save(p ? "The item is locked with its own password." : "The item password is removed."); }); }).catch(oops); } });
	}

	/* ---------- settings ---------- */
	function vSet(el) {
		var opt = function (id, cur, a) { return '<select class="tu-select" id="' + id + '">' + a.map(function (x) { return '<option value="' + x[0] + '"' + (String(cur) === String(x[0]) ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>"; };
		el.innerHTML = '<div class="kv-set"><div class="kv-f"><label for="kv-vn">Name of the vault</label><input class="tu-input" id="kv-vn" maxlength="60" autocomplete="off" value="' + esc(v.index.name) + '"></div><div class="kv-f"><label for="kv-id">Lock by itself after</label>' + opt("kv-id", prefs.idle, TIMES) + '</div><div class="kv-f"><label for="kv-cl">Clear copied secrets from the clipboard after</label>' + opt("kv-cl", prefs.clip, [[15, "15 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [0, "Never"]]) + '</div><label class="kv-ck"><input type="checkbox" id="kv-hi"' + (prefs.hide ? " checked" : "") + "> Lock when I leave the page for more than 20 seconds (another tab, another app)</label>" +
			'<p class="kv-hint">Some clipboard programs keep a history (Windows + V, or Paste on a new Mac or iPhone). Turn that off, or clear it, if you copy secrets.</p></div><h3>About this vault</h3><p class="kv-mut">Format ' + D.file.v + ' · AES-256-GCM · Argon2id (64 MB, 3 rounds) · saved ' + many(D.file.rev, "time") + " · made " + d8(v.index.made) + " · " + kb(S.stringify(D.file).length) + '. No outside security company has checked MES Keys. <a href="/privacy-policy#keys">Privacy</a></p><div class="kv-row">' + btn("wipe", "🗑 Delete the vault from this " + (X.noFs ? "phone" : "browser"), "tu-btn--ghost kv-red") + "</div>";
	}
	A.addEventListener("change", function (e) { var t = e.target, i = t.id; if (i === "kv-id") prefs.idle = +t.value; else if (i === "kv-cl") prefs.clip = +t.value; else if (i === "kv-hi") prefs.hide = t.checked; else if (i === "kv-vn" && v) { v.index.name = t.value.trim() || "My vault"; return save("Renamed.").catch(oops); } else return; savePrefs(); toast("Kept."); if (v) drawOpen(); });
	A.addEventListener("input", function (e) { if (e.target.id === "kv-q") { ui.q = e.target.value; drawList(); } });

	/* the clock next to "Lock now" */
	function timeWin() {
		win({ title: "Lock by itself after", html: '<p>The clock starts again whenever you do something here.</p><div class="kv-times" role="group" aria-label="Lock by itself after">' + TIMES.map(function (t) { return '<button type="button" class="tu-btn ' + (t[0] === prefs.idle ? "tu-btn--primary" : "tu-btn--ghost") + '" data-a="t" data-n="' + t[0] + '" aria-pressed="' + (t[0] === prefs.idle) + '">' + t[1] + "</button>"; }).join("") + '</div><label class="kv-ck"><input type="checkbox" id="kv-h2"' + (prefs.hide ? " checked" : "") + "> Lock when I leave the page for more than 20 seconds (another tab, another app)</label>" +
			'<p class="kv-hint">While you are adding something, the vault stays open for at least 15 minutes, also when you go to another window for it. That does not count if you choose less than 5 minutes.</p>',
			ready: function (w) { w.find("#kv-h2").addEventListener("change", function (e) { prefs.hide = e.target.checked; savePrefs(); toast("Kept."); }); },
			act: function (a, b, w) { if (a !== "t") return; prefs.idle = +b.getAttribute("data-n"); savePrefs(); w.close(true); if (v) drawOpen(); toast(prefs.idle ? "The vault locks after " + many(prefs.idle, "minute") + " without use." : "The vault no longer locks by itself. Press Lock now when you are done."); } });
	}

	/* ---------- a new vault ---------- */
	function create() {
		win({ title: "Make a new vault", sticky: true, html: '<form><div class="kv-f"><label for="kv-nn">Name</label><input class="tu-input" id="kv-nn" maxlength="60" autocomplete="off" value="My keys"></div>' + newPass("kv-n1", "Password for the vault") + '<div class="kv-warnbox"><b>Nobody can reset this password.</b> Not mes.fm, not the app, nobody. If it is lost, everything in the vault is lost. Write it on paper and keep the paper somewhere safe.</div><label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote the password on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Make the vault</button></div></form>',
			act: function (a, b, w) {
				if (a !== "ok") return; var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), p, n = $("kv-nn").value.trim() || "My keys"; er.textContent = ""; try { p = takePass("kv-n1"); if (!$("kv-wr").checked) throw new Error("Write the password down first, then tick the box."); } catch (e) { er.textContent = e.message; return; }
				go.disabled = true; okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); go.textContent = "Making it…"; return S.create(p, { name: n }); }).then(function (s) {
					w.close(true); demo = false; D = { file: s.file, name: S.safeName(n) + ".meskeys", at: Date.now(), here: true }; prefs.last = s.file.id; savePrefs(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (y) { if (D) D.persist = y; }).catch(function () { }); return keepHere().then(function () { opened(s); toast("Your vault is ready. Put something in."); }, function (e) { D.here = false; D.loose = true; opened(s); toast("This browser can't store it (a private window?). Save a copy as a file before you leave.", true); });
				}).catch(function (e) { go.disabled = false; go.textContent = "Make the vault"; if (e.code !== "cancel") er.textContent = e.message; });
			} });
	}
	function lookAround() {
		var b = busy("Making a pretend vault"); S.create("pretend", { name: "Pretend vault" }).then(function (s) {
			var put = [["Witness owner key", "key", "Pixagram server", ["pretend"], { secret: "5J_THIS_IS_NOT_A_REAL_KEY_xxxxxxxxxxxxxxxxxxxxxxxxx", notes: "Made up. Only for looking around." }], ["Recovery phrase", "phrase", "Wallets", ["pretend"], { secret: "legal winner thank year wave sausage worth useful legal winner thank yellow", notes: "The public test phrase of the BIP39 standard." }], ["Server SSH key", "ssh", "Pixagram server", ["pretend"], { secret: "-----BEGIN OPENSSH PRIVATE KEY-----\nbWFkZSB1cCwgbm90IGEgcmVhbCBrZXk=\n-----END OPENSSH PRIVATE KEY-----\n" }], ["Wifi at home", "password", "", [], { secret: "lamp-otter-violin-42", user: "HomeNet" }], ["Where the paper copy is", "note", "", [], { secret: "In the blue folder, second drawer." }]];
			return put.reduce(function (p, x) { return p.then(function () { return S.putItem(s, { title: x[0], kind: x[1], folder: x[2], tags: x[3] }, x[4], null, ""); }); }, Promise.resolve()).then(function () { return S.commit(s); }).then(function () { b.end(); demo = true; D = { file: s.file, name: "", at: Date.now() }; opened(s); });
		}).catch(function (e) { b.end(); oops(e); });
	}

	/* ---------- Hive ---------- */
	function hiveLibs() { return I.load("/main_js/hive.js", function () { return !!window.MESHive; }).then(function () { return I.load("/main_js/hive-store.js?v=5", function () { return !!window.MESHiveStore; }); }); }
	function hiveUser() { return hiveLibs().then(function () { var u = window.MESHive.user(); if (u) return u.name; return new Promise(function (res, rej) { win({ title: "Log in with Hive", html: '<form><p>Hive Keychain asks you to confirm. Your Hive keys stay in Keychain.</p><div class="kv-f"><label for="kv-hu">Hive account name</label><input class="tu-input" id="kv-hu" autocomplete="off" autocapitalize="off" spellcheck="false"></div><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button class="tu-btn tu-btn--primary">Log in</button></div></form>', act: function (a, b, w) { if (a !== "ok") return; var n = w.find("#kv-hu").value.trim().toLowerCase().replace(/^@/, ""); if (!n) return; leaveFull(); quiet(); window.MESHive.login(n).then(function () { res(window.MESHive.user().name); w.close(true); }, function (e) { w.find(".kv-err").textContent = e.message; }); }, close: function (x) { if (!x) rej(S.fail("cancel", "")); } }); }); }); }
	function hiveSave() {
		chooser("Save chosen items on Hive", '<div class="kv-warnbox"><b>Read this first.</b> A copy on Hive is public and permanent. It is locked, but anyone can download it today and keep trying passwords for the rest of time. You can never delete it. Private keys, owner keys, recovery phrases and SSH keys can\'t be chosen: keep those on USB and paper.</div>', newPass("kv-hp", "Password for this copy (only a very strong one is accepted)") + '<label class="kv-ck"><input type="checkbox" id="kv-hk"> I understand that this copy is public and can never be deleted</label>', "Save on Hive", function (ids, w) {
			if (!$("kv-hk").checked) throw new Error("Tick the box if you want to go on."); var p = takePass("kv-hp"); if (strength(p).lvl < 5) throw new Error("For a public copy the password must be very strong. Press \"Make a passphrase for me\".");
			return S.extract(v, ids, p).then(function (n) { if (S.stringify(n.file).length > 100000) throw new Error("Too big for Hive (about 100 KB at most). Choose fewer items."); return hiveUser().then(function () { var b = busy("Saving on Hive"); quiet(600000); return window.MESHiveStore.save("keys", "vault", n.file, { encrypt: true, lock: "pass", pass: p, onProgress: function (t) { b.say(t); } }).then(function () { b.end(); w.close(true); toast("Saved on Hive, locked twice with that password."); }, function (e) { b.end(); throw e; }); }); });
		}, { off: true, no: function (i) { return S.tooPrecious(i) || i.kind === "key" ? "not on a public chain" : i.data && i.size > 60000 ? "too big" : ""; } });
	}
	function hiveGet() {
		hiveUser().then(function (n) { var b = busy("Looking on Hive"); return window.MESHiveStore.list(n, { app: "keys", name: "vault" }).then(function (r) { b.end(); return Array.isArray(r) ? r : r.saves || r.list || []; }, function (e) { b.end(); throw e; }); }).then(function (l) {
			l = l.filter(function (e) { return e.complete && !e.forgotten; }); if (!l.length) return toast("There is no MES Keys copy on this Hive account.");
			win({ title: "Copies on Hive", html: l.slice(0, 20).map(function (e, n) { return '<button type="button" class="kv-big" data-a="get" data-n="' + n + '"><b>⛓️ ' + esc(d8(Date.parse(e.time + (/Z$/.test(e.time) ? "" : "Z")))) + "</b><span>locked</span></button>"; }).join(""), act: function (a, b, w) { if (a !== "get") return; quiet(); window.MESHiveStore.load(l[b.getAttribute("data-n")]).then(function (x) { return S.parse(JSON.stringify(x)); }).then(function (f) { w.close(); return v ? joinVault(f) : adopt(f, "From Hive " + iso()); }).catch(oops); } });
		}).catch(oops);
	}

	/* ---------- what the buttons do ---------- */
	function act(a, b) {
		var i = ui.sel && v && S.find(v, ui.sel), o = ui.open;
		switch (a) {
			case "new": return create(); case "demo": return lookAround(); case "lock": return lock("Locked."); case "bio": return bioOpen();
			case "openfile": return pickFiles(phone ? "" : ".meskeys,.html", false).then(function (f) { if (f.length) return openFile(f[0]); }).catch(oops);
			case "rec": return getRec(b.getAttribute("data-id")).then(fromRec).then(draw).catch(oops);
			case "other": lock(null, true); D = null; prefs.last = ""; savePrefs(); return draw();
			case "forgot": return win({ title: "Forgot the password?", html: "<p>It can't be reset. That is what keeps others out too. What can still help:</p><ul class=\"kv-ul\"><li>Look for the paper on which you wrote it.</li><li>Check capital letters, the dashes between words and the keyboard language.</li><li>Another password of the same vault opens it too. Did you give one to somebody?</li><li>A readable paper print needs no password.</li><li>An older copy may still have an older password.</li>" + (D && S.keyFiles(D.file).length ? "<li><b>The key file is lost?</b> Its second copy does the same. A password that needs no key file, a paper print or an older copy of the vault can help too.</li>" : "") + "</ul>" });
			case "cloud": return openCloud(); case "paper": paper = null; return paperWin(); case "offline": return offlineWin();
			case "places": case "backup": ui.view = a; return draw();
			case "text": return editText(null, null); case "file": return pickFiles("", true).then(function (f) { if (f.length) intake(f); }); case "photo": return photoWin();
			case "fadd": return folderWin(""); case "fren": return folderWin(inF()); case "fdel": return folderDel(inF()); case "fmove": return moveWin(); case "locktime": return timeWin(); case "autosave": if (!cloud) return openCloud(); cloud.auto(true); if (!D.__mcl) return openCloud(); barNow(); return toast("Autosave is on.");
			case "back": return select(""); case "itemopen": return askPass("Open \"" + i.title + "\"", "<p>This item has its own password.</p>", function (p) { return S.getItem(v, i.id, p); }).then(function (r) { if (r && ui.sel === i.id) { dropOpen(); ui.open = { id: i.id, head: r[1].head, data: r[1].data, pass: r[0] }; drawItem(); } });
			case "show": case "preview": ui.shown = !ui.shown; return drawItem(); case "copy": return copy(o.head.secret.replace(/\n$/, ""));
			case "qr": return I.qrLib().then(function () { win({ title: i.title, html: "<p class=\"kv-hint\">Anyone who can see the screen can scan this.</p><div class=\"kv-qr\">" + I.qrSvg(o.head.secret.trim()) + "</div>" }); }).catch(oops);
			case "savefile": return ask("Save an unprotected copy?", "<p>The saved file is not encrypted. Delete it again when you are done, also from the recycle bin.</p>", "Save it").then(function (y) { if (y && ui.open === o) return download(o.data, S.safeName(o.head.fname)); }).catch(oops);
			case "find": return intake2(o); case "findout": return findOut(); case "era": return eraWin(i);
			case "star": i.star = !i.star; return save().catch(oops); case "edit": return editText(i, o); case "own": return ownPass(); case "print1": return plainWarn(function () { printPlain([i.id]).catch(oops); });
			case "del": return ask("Delete \"" + i.title + "\"?", "<p>It disappears from this vault for good. Older copies of the vault still have it.</p>", "Delete it", true).then(function (y) { if (!y || !v) return; S.removeItem(v, i.id); dropOpen(); ui.sel = ""; return save("Deleted."); }).catch(oops);
			case "usb": return usb(); case "printlock": return printLocked(); case "printplain": return plainWarn(function () { chooser("Print readable keys", "<p>Choose what to print.</p>", "", "Print", printPlain); }); case "check": return checkFile(); case "checkpaper": return checkPaper(); case "remind": return remind();
			case "savecopy": return download(S.utf8(S.stringify(D.file)), fileName()).then(function () { D.loose = false; return noteBackup("file", false); }).then(function () { toast("Saved: " + fileName()); }).catch(oops);
			case "here": if (demo) return toast("This is only a pretend vault."); if (!D.here) { D.here = true; D.seen = ""; return keepHere().then(function () { D.loose = false; draw(); }, oops); }
				return ask("Remove it from here?", "<p>The locked copy in this " + (X.noFs ? "app" : "browser") + " is deleted. " + (D.__mcl ? "The one in " + esc(D.__mcl.name) + " stays." : "<b>No other copy is linked.</b> Make sure you have a checked backup, or everything is lost.") + "</p>", "Remove it", true).then(function (y) { if (!y) return; return tx("readwrite", function (s) { return s.delete(D.file.id); }).then(function () { D.here = false; D.loose = !D.__mcl; prefs.last = ""; savePrefs(); draw(); }); }).catch(oops);
			case "closev": lock(null, true); D = null; prefs.last = ""; savePrefs(); return draw();
			case "wipe": if (demo) return toast("This is only a pretend vault."); return askPass("Delete the vault from here?", "<p>This deletes the copy in this " + (X.noFs ? "app" : "browser") + ". Copies on USB, on paper or in a cloud stay. <b>Without such a copy everything is gone.</b> Type the vault's password to go on.</p>", function (p) { return S.check(D.file, p, KFS); }, "Delete it", D.file).then(function (r) { if (!r) return; return tx("readwrite", function (s) { return s.delete(D.file.id); }).then(function () { if (X.bio) X.bio.remove(D.file.id); D.loose = false; lock(null, true); D = null; prefs.last = ""; savePrefs(); draw(); toast("Deleted from here."); }); }).catch(oops);
			case "addlock": return lockWin(false); case "chlock": return lockWin(true); case "rmlock": var id = b.getAttribute("data-id"), l = v.index.locks.filter(function (x) { return x.id === id; })[0]; return ask("Remove \"" + l.label + "\"?", "<p>It no longer opens this vault. Older copies of the vault still open with it.</p>", "Remove it", true).then(function (y) { if (!y || !v) return; S.removeLock(v, id); if (l.kind === "device" && X.bio) X.bio.remove(D.file.id); return save("Removed."); }).catch(oops);
			case "rekey": return askPass("New inner key", "<p>Everything is locked again with a new inner key. Only the password you type here stays; add the others again afterwards.</p>", function (p) { return S.rekey(v, p, KFS); }, "Do it", D.file).then(function (r) { if (!r) return; return swapped(r[1]).then(function () { draw(); toast("Done. Make new backups and delete the old ones."); }); }).catch(oops);
			case "kfon": return kfOn(); case "kfoff": return kfOff(b.getAttribute("data-id"));
			case "naghide": prefs.nagOff = prefs.nagOff || {}; prefs.nagOff[D.file.id] = Date.now(); savePrefs(); drawOpen(); return toast("Hidden. The reminder stays under Backups.");
			case "bioadd": return askPass("Unlock with " + (X.bio.name || "Face ID / fingerprint"), "<p>A separate random key is kept in this device's secure storage. Your password is not stored. You can remove it here at any time.</p>" + (S.keyFiles(D.file).length ? "<p><b>It opens the vault without the key file:</b> this device and your face or finger are then enough.</p>" : ""), function (p) { return S.check(D.file, p, KFS); }, "Turn on", D.file).then(function (r) { if (!r) return; return bioOn(r[0]); }).catch(oops);
			case "hive": if (demo) return toast("This is only a pretend vault."); return hiveSave(); case "hiveget": return hiveGet();
		}
	}
	function intake2(o) { intake([new File([o.data], o.head.fname, { type: o.head.mime || "" })]); }
	A.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || !A.contains(b) || b.disabled) return; var x;
		if ((x = b.getAttribute("data-v"))) { ui.view = x; dropOpen(); ui.sel = ""; return draw(); } if ((x = b.getAttribute("data-i"))) return select(x); if ((x = b.getAttribute("data-tw"))) { ui.tw[x] = b.getAttribute("aria-expanded") !== "true"; return vItems($("kv-view")); } if (b.hasAttribute("data-f")) { ui.f = b.getAttribute("data-f"); return vItems($("kv-view")); } if ((x = b.getAttribute("data-copy"))) return x[0] === "@" ? navCopy(ui.open.head.about[x.slice(1)]) : copy(ui.open.head[x]);
		if ((x = b.getAttribute("data-a"))) act(x, b);
	});
	/* drop files on the page; a vault file opens, everything else goes in */
	var over = 0; R.addEventListener("dragenter", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { over++; R.classList.add("is-drop"); } }); R.addEventListener("dragleave", function () { if (--over <= 0) { over = 0; R.classList.remove("is-drop"); } });
	R.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
	R.addEventListener("drop", function (e) { var f = e.dataTransfer && [].slice.call(e.dataTransfer.files); over = 0; R.classList.remove("is-drop"); if (!f || !f.length) return; e.preventDefault(); take(f); });
	/* a file that came while the vault was locked waits (in memory only) until it is open, 5 minutes at most */
	function later() { var f = pend; pend = null; if (f && Date.now() - pendAt < 300000) setTimeout(function () { if (v && !demo && !stack.length) intake(f); }, 300); }
	function openFile(f) { return bytesOf(f).then(function (b) { var k = S.readKeyFile(b); if (!k) return S.parse(b).then(function (x) { return adopt(x, f.name); }); if (D && !v) kfTake(k); else toast("That is a key file, not a vault. Open the vault first, then choose the key file.", true); }); }
	function take(f) { pendAt = Date.now(); if (v) { if (!stack.length) intake(f); return; } openFile(f[0]).catch(function (e) { if (e.code !== "format") return toast(e.message, true); pend = f; toast(D ? "Unlock the vault, then the file goes in." : "Open or make a vault, then the file goes in."); }); }
	document.addEventListener("paste", function (e) { if (!v || stack.length || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return; var c = e.clipboardData; if (!c) return; if (c.files.length) { e.preventDefault(); return intake([].slice.call(c.files)); } var t = c.getData("text/plain"); if (t && t.trim()) { e.preventDefault(); editText(null, null, t); } });
	window.KVState = function () { return { has: !!D, open: !!v, demo: demo, loose: !!(D && D.loose), name: D ? fileName() : "" }; };   // nothing secret in it
	window.KVAct = act; window.KVRedraw = function () { if (!v && !stack.length) draw(); }; window.KVBack = function () { if (stack.length) { stack[stack.length - 1].close(); return true; } if (v && ui.sel && phone) { select(""); return true; } if (v && ui.view !== "items") { ui.view = "items"; draw(); return true; } return false; };
	window.KVTake = take;            // the apps: a file opened with / shared into MES Keys

	setupCloud();
	(prefs.last ? getRec(prefs.last).then(function (r) { if (r) return fromRec(r); }) : Promise.resolve()).catch(function (e) { if (e && e.code) toast(e.message, true); }).then(function () { draw(); if (cloud) cloud.refresh(); });
	if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && !window.Capacitor) window.KVDebug = { state: function () { return { D: D, v: v, ui: ui, demo: demo, stack: stack.length }; }, act: act, intake: intake, lock: lock, save: save, take: take };
})();
