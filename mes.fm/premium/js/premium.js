/* MES Premium -- mes.fm/premium: no ads on mes.fm for 1 HBD a month, paid on the Hive blockchain.
 * Log in with Hive Keychain (MESHive.login: requestSignBuffer on the Posting key), then either Subscribe (Keychain
 * requestRecurrentTransfer: 1.000 HBD to @mes every 720 hours, N executions) or Pay once (requestTransfer, 1 HBD per
 * month). /api/premium?u=<user> reads the chain and answers {adFree, until, how}; this page keeps
 * localStorage "mes-adfree" = {user, until, how, checked, off?}, which the AdSense loaders (add_adfree_guard.py),
 * aside.js and bottom-ad.js respect; site-search.js re-checks once a day. "Show ads again" sets off: true (nothing is
 * cancelled on the chain); "Cancel my subscription" sends a 0 HBD recurrent transfer, which removes it.
 * ?mock=1 (or a local preview, which has no /api) answers the status from a fake that treats every payment as done.
 * XRP (2026-12-01): a random destination tag per browser (localStorage "mes-adfree-xrp" = {tag}); the visitor sends XRP to
 * XRP_ADDR with that tag; /api/premium?xrp=<tag> reads the XRP Ledger and answers in the same shape, user "xrp:<tag>", so
 * the same "mes-adfree" record (and site-search.js's daily re-check) works for both. ?xrprate=1 = the live price for the quote.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("pm");
	if (!root || !window.MESHive) return;
	var H = window.MESHive, esc = H.esc;
	var KEY = "mes-adfree", TO = "mes", MEMO = "mes.fm ad-free";
	var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1\b/.test(location.search);

	function get() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
	function put(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) {} }
	function fmtDate(ms) { return new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }
	function daysLeft(ms) { return Math.max(0, Math.ceil((ms - Date.now()) / 864e5)); }
	function msg(t, kind) { var m = $("pm-msg"); m.textContent = t || ""; m.className = "pm-msg" + (kind ? " " + kind : ""); }

	/* ---------- status from the chain ---------- */
	var mockPaid = null;   /* local preview only; kept for the tab's session so a reload keeps the fake payment */
	try { mockPaid = local ? JSON.parse(sessionStorage.getItem("mes-premium-mock") || "null") : null; } catch (e) {}
	function saveMock() { try { sessionStorage.setItem("mes-premium-mock", JSON.stringify(mockPaid)); } catch (e) {} }
	function check(user, fresh) {
		if (local) {
			return new Promise(function (res) {
				setTimeout(function () {
					var until = mockPaid && mockPaid.user === user ? mockPaid.until : 0;
					res({ user: user, adFree: until > Date.now(), untilMs: until, until: until ? new Date(until).toISOString() : null, how: until ? mockPaid.how : null,
						subscription: mockPaid && mockPaid.how === "subscription" ? { amount: "1.000 HBD", everyHours: 720, next: new Date(Date.now() + 30 * 864e5).toISOString(), remaining: 11, counts: true } : null,
						lastPayment: until ? { at: new Date().toISOString(), amount: "1.000 HBD", kind: mockPaid.how } : null, mock: true });
				}, 300);
			});
		}
		return fetch("/api/premium?u=" + encodeURIComponent(user) + (fresh ? "&n=" + Date.now() : ""), { credentials: "omit" })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
	}
	var last = null;
	function apply(d) {
		var rec = get() || {};
		/* a check of the other way of paying (Hive vs XRP) that finds nothing never cancels time paid the other way */
		if (rec.user && rec.user !== d.user && rec.until > Date.now() && !d.adFree) { paint(); return; }
		last = d;
		var keep = rec.user === d.user ? rec.off : false;
		put({ user: d.user, until: d.adFree ? +d.untilMs : 0, how: d.how || null, checked: Date.now(), off: !!keep });
		paint();
	}
	function refresh(fresh) {
		var u = H.user();
		if (!u) { paint(); return Promise.resolve(); }
		$("pm-status").setAttribute("aria-busy", "true");
		return check(u.name, fresh).then(apply).catch(function (e) { msg("Could not check the blockchain: " + e.message, "err"); paint(); })
			.then(function () { $("pm-status").removeAttribute("aria-busy"); });
	}

	/* after a payment the transfer needs a block (3 s) and the API a moment: poll a few times */
	function pollPaid(user, tries) {
		return check(user, true).then(function (d) {
			if (d.adFree || tries <= 1) { apply(d); return d; }
			return new Promise(function (r) { setTimeout(r, 4000); }).then(function () { return pollPaid(user, tries - 1); });
		});
	}

	/* ---------- painting ---------- */
	function paint() {
		var u = H.user(), rec = get(), st = $("pm-status");
		var on = rec && rec.until > Date.now();
		var html;
		var isX = rec && /^xrp:/.test(rec.user || ""), isB = rec && /^btc/.test(rec.user || "");
		if (rec && on && (isX || isB || !u || rec.user === u.name)) {
			html = '<div class="pm-badge pm-badge--on">' + (rec.off ? "Ads are showing (you turned them back on)" : "Ad-free in this browser") + "</div>" +
				(isB ? "<p>Paid with <b>Bitcoin</b>: no ads until <b>" + esc(fmtDate(rec.until)) + "</b> (" + daysLeft(rec.until) + " days). Pay again below before then to add another year.</p>" :
				isX ? "<p>Paid with <b>XRP</b> (destination tag " + esc(rec.user.slice(4)) + "): no ads until <b>" + esc(fmtDate(rec.until)) + "</b> (" + daysLeft(rec.until) + " days). Pay again below before then to add more time.</p>" :
				"<p>Paid by <b>@" + esc(rec.user) + "</b>" + (rec.how === "subscription" ? " with a monthly subscription" : "") + ": no ads until <b>" + esc(fmtDate(rec.until)) + "</b> (" + daysLeft(rec.until) + " days" + (rec.how === "subscription" ? ", renews automatically" : "") + ").</p>") +
				'<div class="pm-acts">' + (rec.off ? '<button type="button" class="tu-btn tu-btn--primary" data-a="hide">Hide the ads again</button>' : '<button type="button" class="tu-btn" data-a="show">Show ads again</button>') +
				(isB ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="bcheck">Check my Bitcoin payment</button>' : isX ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="xcheck">Check my XRP payment</button>' : u ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="check">Check my payment</button>' : "") +
				(last && last.subscription && last.subscription.counts ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="cancel">Cancel my subscription</button>' : "") +
				'<a class="tu-btn tu-btn--ghost" href="/">Go to mes.fm</a></div>' +
				(last && last.mock ? '<p class="tu-note">Local preview: this status is simulated.</p>' : "");
		} else if (u) {
			html = '<div class="pm-badge">Ads are on</div><p>Logged in as <b>@' + esc(u.name) + "</b>. " + (rec && rec.user === u.name && rec.checked ? "No current payment found on the chain" + (rec.until ? " (the last one ran out on " + esc(fmtDate(rec.until)) + ")" : "") + "." : "Press Check my payment if you already paid.") + "</p>" +
				'<div class="pm-acts"><button type="button" class="tu-btn tu-btn--ghost" data-a="check">Check my payment</button></div>';
		} else {
			html = '<div class="pm-badge">Ads are on</div><p>Log in with Hive Keychain below and pay 1 HBD, or pay with XRP or Bitcoin (no Hive account needed), to turn them off in this browser.</p>';
		}
		st.innerHTML = html;
		paintAcct();
		var dis = !u;
		$("pm-sub").disabled = dis; $("pm-once").disabled = dis;
		$("pm-pay").classList.toggle("pm-dim", dis);
	}
	function paintAcct() {
		var u = H.user(), a = $("pm-acct");
		if (u) {
			a.innerHTML = '<div class="pm-user"><img src="' + esc(H.avatar(u.name)) + '" alt="" width="36" height="36"><span>Logged in as <a href="' + esc(H.peakd(u.name) + "/wallet") + '" target="_blank" rel="noopener">@' + esc(u.name) + '</a></span><button type="button" class="tu-btn tu-btn--ghost" data-a="logout">Log out</button></div>';
			$("pm-help").innerHTML = "";
		} else {
			a.innerHTML = '<div class="pm-loginrow"><label class="tu-label" for="pm-user">Hive username</label><input id="pm-user" class="tu-input" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="e.g. mes">' +
				'<button type="button" class="tu-btn tu-btn--primary" data-a="login">Log in with Keychain</button></div>';
			var inp = $("pm-user");
			inp.addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
			H.keychain(1500).then(function (k) { if (!k && !H.user()) $("pm-help").innerHTML = H.helpHtml(); });
		}
	}

	/* ---------- actions ---------- */
	function doLogin() {
		var inp = $("pm-user");
		msg("Confirm the login in Hive Keychain…");
		H.login(inp ? inp.value : "").then(function (u) { msg("Logged in as @" + u.name + ".", "ok"); return refresh(true); })
			.catch(function (e) { msg(e.code === "nokeychain" ? "Hive Keychain is not installed in this browser (see below)." : e.message, "err"); if (e.code === "nokeychain") $("pm-help").innerHTML = H.helpHtml(); });
	}
	function afterPay(how, months) {
		var u = H.user();
		msg("Payment sent. Waiting for the blockchain to confirm it…");
		if (local) { mockPaid = { user: u.name, how: how, until: Math.max(Date.now(), (mockPaid && mockPaid.until) || 0) + months * 31 * 864e5 }; saveMock(); }
		return pollPaid(u.name, 6).then(function (d) {
			if (d.adFree) msg("Thank you! mes.fm has no ads in this browser until " + fmtDate(d.untilMs) + ".", "ok");
			else msg("The payment is not on the chain yet. Wait a minute and press Check my payment.", "err");
		}).catch(function (e) { msg("Paid, but the check failed (" + e.message + "). Press Check my payment in a minute.", "err"); });
	}
	function subscribe() {
		var n = +$("pm-exec").value || 12;
		msg("Confirm the subscription in Hive Keychain…");
		H.recurrentTransfer(TO, 1, "HBD", MEMO, 720, n).then(function () { return afterPay("subscription", 1); })
			.catch(function (e) { msg(e.message || "Cancelled.", "err"); });
	}
	function payOnce() {
		var m = +$("pm-months").value || 1;
		msg("Confirm the payment in Hive Keychain…");
		H.transfer(TO, m, "HBD", MEMO).then(function () { return afterPay("payment", m); })
			.catch(function (e) { msg(e.message || "Cancelled.", "err"); });
	}
	function cancelSub() {
		if (!confirm("Stop the monthly 1 HBD to @mes? What you already paid keeps counting until it runs out.")) return;
		msg("Confirm in Hive Keychain (a 0 HBD recurrent transfer removes the subscription)…");
		H.recurrentTransfer(TO, 0, "HBD", MEMO, 720, 2).then(function () {
			if (local && mockPaid) { mockPaid.how = "payment"; saveMock(); }
			msg("Subscription cancelled.", "ok");
			return refresh(true);
		}).catch(function (e) { msg(e.message || "Cancelled.", "err"); });
	}
	root.addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]");
		if (!b) return;
		var a = b.getAttribute("data-a"), rec = get();
		if (a === "login") doLogin();
		else if (a === "logout") { H.logout(); msg("Logged out. This browser stays ad-free until the date above."); paint(); }
		else if (a === "check") { msg("Checking the blockchain…"); refresh(true).then(function () { var r = get(); if (r && r.until > Date.now()) msg("Found it: ad-free until " + fmtDate(r.until) + ".", "ok"); else if (!$("pm-msg").classList.contains("err")) msg("No payment from @" + (H.user() || {}).name + " to @mes covers today.", ""); }); }
		else if (a === "show" && rec) { rec.off = true; put(rec); msg("Ads will show again on the next page you open. You can hide them again here any time.", "ok"); paint(); }
		else if (a === "hide" && rec) { rec.off = false; put(rec); msg("Ads hidden again.", "ok"); paint(); }
		else if (a === "cancel") cancelSub();
		else if (a === "xcheck") xCheck(1);
		else if (a === "bcheck") bCheck(1);
	});
	$("pm-sub").addEventListener("click", subscribe);
	$("pm-once").addEventListener("click", payOnce);
	$("pm-months").addEventListener("change", function () {
		var m = +this.value || 1;
		$("pm-once-n").textContent = m; $("pm-once-m").textContent = m === 1 ? "1 month" : m + " months";
		$("pm-once").textContent = "Pay " + m + " HBD for " + (m === 1 ? "1 month" : m + " months");
	});

	/* ---------- XRP ---------- */
	var XKEY = "mes-adfree-xrp", XRP_ADDR = "r3WLpCYgipXmpNQU1BgBqxGdEtDwrxdHXA", TAG_MIN = 100000000, TAG_MAX = 4294967295;
	var xRate = null, mockX = null;
	try { mockX = local ? JSON.parse(sessionStorage.getItem("mes-premium-mockx") || "null") : null; } catch (e) {}
	function xmsg(t, kind) { var m = $("pm-xmsg"); m.textContent = t || ""; m.className = "pm-msg" + (kind ? " " + kind : ""); }
	function validTag(v) { v = String(v || "").trim(); return /^\d{9,10}$/.test(v) && +v >= TAG_MIN && +v <= TAG_MAX; }
	function newTag() {
		var a = new Uint32Array(1);
		for (var i = 0; i < 50; i++) { crypto.getRandomValues(a); if (a[0] >= TAG_MIN) return a[0]; }
		return TAG_MIN + Math.floor(Math.random() * (TAG_MAX - TAG_MIN));
	}
	function myTag() {
		var r = null;
		try { r = JSON.parse(localStorage.getItem(XKEY) || "null"); } catch (e) {}
		if (r && validTag(r.tag)) return +r.tag;
		var t = newTag();
		try { localStorage.setItem(XKEY, JSON.stringify({ tag: t, made: Date.now() })); } catch (e) {}
		return t;
	}
	function setTag(t) { try { localStorage.setItem(XKEY, JSON.stringify({ tag: +t, made: Date.now() })); } catch (e) {} }
	function quote(months) {
		if (!xRate || !(xRate.usd > 0)) return null;
		var q = Math.ceil(months * (xRate.usdPerMonth || 1) * 1.03 / xRate.usd * 100) / 100;
		if (xRate.active === false) q = Math.max(q, 1.01); /* a new XRP address must first receive the 1 XRP reserve */
		return q.toFixed(2);
	}
	function xCheckOnce(tag) {
		if (local) {
			return new Promise(function (res) { setTimeout(function () {
				var until = mockX && mockX.tag === tag ? mockX.until : 0;
				res({ user: "xrp:" + tag, tag: tag, adFree: until > Date.now(), untilMs: until, how: until ? "xrp" : null, mock: true });
			}, 300); });
		}
		return fetch("/api/premium?xrp=" + tag + "&n=" + Date.now(), { credentials: "omit" })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
	}
	function xCheck(tries) {
		var tag = myTag();
		xmsg("Reading the XRP Ledger…");
		if (local && tries > 1) { mockX = { tag: tag, until: Math.max(Date.now(), (mockX && mockX.until) || 0) + (+$("pm-xmonths").value || 1) * 31 * 864e5 }; try { sessionStorage.setItem("mes-premium-mockx", JSON.stringify(mockX)); } catch (e) {} }
		var go = function (n) {
			return xCheckOnce(tag).then(function (d) {
				if (d.adFree || n <= 1) return d;
				return new Promise(function (r) { setTimeout(r, 5000); }).then(function () { return go(n - 1); });
			});
		};
		return go(tries).then(function (d) {
			apply(d);
			if (d.adFree) xmsg("Found it! mes.fm has no ads in this browser until " + fmtDate(d.untilMs) + "." + (d.mock ? " (Local preview: simulated.)" : ""), "ok");
			else if (d.lastPayment) xmsg("Your last XRP payment (" + d.lastPayment.amount + " ≈ $" + d.lastPayment.usd + ") has run out or was under 1 month's price. Send the amount above to add time.", "err");
			else xmsg("No XRP payment with tag " + tag + " yet. XRP payments arrive in a few seconds; check the tag was entered, then try again.", "err");
		}).catch(function (e) { xmsg("Could not read the XRP Ledger: " + e.message, "err"); });
	}
	function paintX() {
		var tag = myTag(), m = +$("pm-xmonths").value || 1, q = quote(m);
		$("pm-xtag").textContent = tag;
		$("pm-xaddr").textContent = XRP_ADDR;
		$("pm-xamt").textContent = q || "…";
		$("pm-xrate").textContent = xRate && xRate.usd ? "1 XRP ≈ $" + (+xRate.usd).toFixed(4) + " right now (Kraken). The amount includes 3% for price moves." + (xRate.active === false ? " This XRP address is new, so the first payment must be at least 1 XRP (the ledger's reserve)." : "") : (xRate && xRate.error ? "Could not read the XRP price (" + xRate.error + "). Try again in a minute." : "Reading the XRP price…");
		drawQr(tag, q);
	}
	var qrLib = null, qrKey = "";
	function drawQr(tag, q) {
		var text = XRP_ADDR + "?dt=" + tag + (q ? "&amount=" + q : "");
		if (text === qrKey) return;
		qrKey = text;
		if (!qrLib) qrLib = window.qrcode ? Promise.resolve(window.qrcode) : new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"; s.onload = function () { ok(window.qrcode); }; s.onerror = function () { qrLib = null; no(); }; document.head.appendChild(s); });
		qrLib.then(function (qr) {
			if (text !== qrKey) return;
			var c = qr(0, "M"); c.addData(text); c.make();
			$("pm-xqrbox").innerHTML = c.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
		}).catch(function () { $("pm-xqrbox").textContent = "QR code could not load."; });
	}
	function loadRate() {
		var p = local ? Promise.resolve({ address: XRP_ADDR, usd: 0.96, active: false, usdPerMonth: 1, mock: true })
			: fetch("/api/premium?xrprate=1", { credentials: "omit" }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
		return p.then(function (j) { xRate = j; paintX(); }).catch(function (e) { xRate = { error: e.message }; paintX(); });
	}
	function copy(text, btn) {
		var done = function () { var o = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = o; }, 1400); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(text)).then(done, function () { prompt("Copy:", text); });
		else prompt("Copy:", text);
	}
	$("pm-xrp").addEventListener("click", function (e) {
		var b = e.target.closest("[data-copy]");
		if (!b) return;
		var k = b.getAttribute("data-copy");
		var v = k === "addr" ? XRP_ADDR : k === "tag" ? myTag() : quote(+$("pm-xmonths").value || 1);
		if (v) copy(v, b);
	});
	$("pm-xmonths").addEventListener("change", paintX);
	$("pm-xcheck").addEventListener("click", function () { xCheck(local ? 2 : 6); });
	$("pm-xuse").addEventListener("click", function () {
		var v = $("pm-xold").value.replace(/\s+/g, "");
		if (!validTag(v)) { xmsg("A destination tag here is 9 or 10 digits (from 100000000).", "err"); return; }
		setTag(v); qrKey = ""; paintX(); xCheck(1);
	});
	paintX();
	loadRate();
	setInterval(function () { if (!document.hidden) loadRate(); }, 5 * 60e3);

	/* ---------- Bitcoin (yearly only) ----------
	 * localStorage "mes-adfree-btc" = {code 1..999, since unix s}; the amount asked = 12 months' price in sats rounded up to a
	 * whole 1,000 sats + code, so the last three digits name this browser. /api/premium?btc=<code>&since=<s> (or
	 * ?btctx=<txid> for a payment made elsewhere) answers in the same shape, user "btc:<code>-<since>" / "btctx:<txid>".
	 * ?btcrate=1 = {address, usd, feeUsd}; address "" = the option is off and the card stays hidden. */
	var BKEY = "mes-adfree-btc", bRate = null, mockB = null, bQrKey = "";
	try { mockB = local ? JSON.parse(sessionStorage.getItem("mes-premium-mockb") || "null") : null; } catch (e) {}
	function bmsg(t, kind) { var m = $("pm-bmsg"); m.textContent = t || ""; m.className = "pm-msg" + (kind ? " " + kind : ""); }
	function myCode() {
		var r = null;
		try { r = JSON.parse(localStorage.getItem(BKEY) || "null"); } catch (e) {}
		if (r && r.code >= 1 && r.code <= 999 && /^\d{10}$/.test(String(r.since))) return r;
		var a = new Uint16Array(1), c = 0;
		while (!c) { crypto.getRandomValues(a); c = a[0] % 1000; }
		r = { code: c, since: Math.floor(Date.now() / 1000) };
		try { localStorage.setItem(BKEY, JSON.stringify(r)); } catch (e) {}
		return r;
	}
	function bSats() {
		if (!bRate || !(bRate.usd > 0)) return 0;
		return Math.ceil((bRate.months || 12) * (bRate.usdPerMonth || 1) * 1.03 / bRate.usd * 1e8 / 1000) * 1000 + myCode().code;
	}
	function btcStr(sats) { return (sats / 1e8).toFixed(8); }
	function bCheckOnce(q) {
		if (local) {
			return new Promise(function (res) { setTimeout(function () {
				var user = q.txid ? "btctx:" + q.txid : "btc:" + q.code + "-" + q.since;
				var until = mockB && mockB.user === user ? mockB.until : 0;
				res({ user: user, adFree: until > Date.now(), untilMs: until, how: until ? "btc" : null, pending: [], mock: true });
			}, 300); });
		}
		var qs = q.txid ? "btctx=" + q.txid : "btc=" + q.code + "&since=" + q.since;
		return fetch("/api/premium?" + qs + "&n=" + Date.now(), { credentials: "omit" })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
	}
	function bCheck(tries, q) {
		var rec = get();
		if (!q) q = rec && /^btctx:/.test(rec.user || "") ? { txid: rec.user.slice(6) } : myCode();
		bmsg("Reading the Bitcoin blockchain…");
		if (local && tries > 1) { mockB = { user: q.txid ? "btctx:" + q.txid : "btc:" + q.code + "-" + q.since, until: Math.max(Date.now(), (mockB && mockB.until) || 0) + 12 * 31 * 864e5 }; try { sessionStorage.setItem("mes-premium-mockb", JSON.stringify(mockB)); } catch (e) {} }
		var go = function (n) {
			return bCheckOnce(q).then(function (d) {
				if (d.adFree || n <= 1) return d;
				return new Promise(function (r) { setTimeout(r, 8000); }).then(function () { return go(n - 1); });
			});
		};
		return go(tries).then(function (d) {
			apply(d);
			if (d.adFree) bmsg("Found it! mes.fm has no ads in this browser until " + fmtDate(d.untilMs) + "." + (d.mock ? " (Local preview: simulated.)" : ""), "ok");
			else if (d.pending && d.pending.length) bmsg("Your payment (" + btcStr(d.pending[0].sats) + " BTC) is on its way: it counts once it is in a block, usually 10 to 60 minutes. Come back and press Check again, or just reload this page later.", "ok");
			else if (d.lastPayment) bmsg("Your last Bitcoin payment (" + d.lastPayment.amount + " ≈ $" + d.lastPayment.usd + ") has run out or was under the price. Send the amount above to add a year.", "err");
			else bmsg("No Bitcoin payment ending in " + ("00" + q.code).slice(-3) + " sats yet" + (q.txid ? " in that transaction" : "") + ". Send the exact amount above (the last three digits matter), then try again.", "err");
		}).catch(function (e) { bmsg("Could not read the Bitcoin blockchain: " + e.message, "err"); });
	}
	function paintB() {
		var box = $("pm-btc");
		if (!bRate || bRate.off) { box.hidden = true; return; }
		box.hidden = false;
		var sats = bSats(), c = myCode();
		$("pm-baddr").textContent = bRate.address || "";
		$("pm-bamt").textContent = sats ? btcStr(sats) : "…";
		$("pm-bsats").textContent = sats ? sats.toLocaleString("en-US") + " sats, ending in " + ("00" + c.code).slice(-3) : "";
		$("pm-brate").textContent = bRate.usd ? "1 BTC ≈ $" + Math.round(bRate.usd).toLocaleString("en-US") + " right now (Kraken). The amount is 12 months' price + 3% for price moves, rounded up." + (bRate.feeUsd != null ? " A normal Bitcoin fee right now is about $" + bRate.feeUsd.toFixed(2) + ", paid by your wallet on top." : "") : (bRate.error ? "Could not read the Bitcoin price (" + bRate.error + "). Try again in a minute." : "Reading the Bitcoin price…");
		var text = sats ? "bitcoin:" + bRate.address + "?amount=" + btcStr(sats) + "&label=mes.fm%20ad-free" : "";
		if (!text || text === bQrKey) return;
		bQrKey = text;
		if (!qrLib) qrLib = window.qrcode ? Promise.resolve(window.qrcode) : new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"; s.onload = function () { ok(window.qrcode); }; s.onerror = function () { qrLib = null; no(); }; document.head.appendChild(s); });
		qrLib.then(function (qr) {
			if (text !== bQrKey) return;
			var q = qr(0, "M"); q.addData(text); q.make();
			$("pm-bqrbox").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
		}).catch(function () { $("pm-bqrbox").textContent = "QR code could not load."; });
	}
	function loadBRate() {
		var p = local ? Promise.resolve({ address: "bc1plpjkx738x9t4kqnnawf6ppa7r8ya55y3lquwugxs0lhymkku0ctq6wjdh2", usd: 60000, months: 12, usdPerMonth: 1, feeUsd: 0.12, mock: true })
			: fetch("/api/premium?btcrate=1", { credentials: "omit" }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
		return p.then(function (j) { bRate = j; paintB(); }).catch(function (e) { bRate = { error: e.message, address: bRate && bRate.address }; paintB(); });
	}
	$("pm-btc").addEventListener("click", function (e) {
		var b = e.target.closest("[data-bcopy]");
		if (!b) return;
		var k = b.getAttribute("data-bcopy"), sats = bSats();
		var v = k === "addr" ? bRate && bRate.address : k === "sats" ? (sats ? String(sats) : "") : (sats ? btcStr(sats) : "");
		if (v) copy(v, b);
	});
	$("pm-bcheck").addEventListener("click", function () { bCheck(local ? 2 : 3); });
	$("pm-buse").addEventListener("click", function () {
		var v = $("pm-bold").value.trim().toLowerCase();
		if (!/^[0-9a-f]{64}$/.test(v)) { bmsg("A Bitcoin transaction id is 64 letters and digits (0-9, a-f).", "err"); return; }
		bCheck(1, { txid: v });
	});
	loadBRate();
	setInterval(function () { if (!document.hidden) loadBRate(); }, 5 * 60e3);
	H.onChange(function () { paint(); });
	paint();
	if (H.user()) refresh(false);
})();
