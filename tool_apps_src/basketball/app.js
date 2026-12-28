/* MES Basketball (mes.fm/basketball): the game. lib.js = physics + rules, view3d.js = drawing, net.js = online + Hive. */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("bk") || !window.MESSport) return;
	var B = window.MESBball, N = window.BKNet, H = B.hive, HA = N.hive, clamp = B.clamp;
	var K = window.MESSport.kit("bk", "mes-basketball:v1", { mode: "arcade", lv: "medium", help: "easy", move: false, btns: false, cam: "auto", room: "arcade", name: "", opub: true, stats: {} }), S = K.S, $ = K.$, esc = K.esc, snd = K.sound;
	var M = null, v3 = null, on = { id: null }, onTimer = 0, chal = "", heldKeys = {}, NET_DELAY = 2.2, lobTimer = 0;
	/* M = the running match: {mode, v, P: players, t0: when it starts (performance time) or null, ph: ready | play | over} */
	function player(name, kind, o) { var p = { name: name, kind: kind, shots: [], sims: [], seen: [], fed: null, delay: 0, aim: 0, hold: 0, sc: { pts: 0, streak: 0, ev: [] } }; for (var k in o || {}) p[k] = o[k]; return p; }
	function st(k) { return S.stats[k] || (S.stats[k] = { n: 0, best: 0, pts: 0, made: 0, thrown: 0, streak: 0, last: [], w: {} }); }
	function newMatch(o) {
		o = o || {}; var mode = o.mode || S.mode; K.hideBanner(); $("pops").innerHTML = "";
		M = { mode: mode, v: mode === "arcade" ? "A" + (o.round || 1) : mode === "free" ? (S.move ? "Q" : "P") : "B", round: o.round || 1, total: o.total || 0, t0: null, ph: "ready", beep: -9, saved: false, g: o.g || null, ghost: o.ghost || null };
		M.c = B.ROUNDS[M.v];
		if (mode === "local") M.P = [player("Player 1", "me"), player("Player 2", "me")];
		else if (mode === "cpu") M.P = [player("You", "me"), player("Computer", "cpu", { lv: S.lv, next: null })];
		else if (mode === "ghost") M.P = [player("You", "me"), player("@" + o.ghost.acct, "ghost", { fed: B.dec(o.ghost.r) })];
		else if (mode === "net") { M.P = [0, 1].map(function (s) { return player(o.g.names[s] || "…", s === on.seat ? "me" : "net", s === on.seat ? {} : { fed: [], delay: NET_DELAY }); }); M.t0 = o.g.start ? performance.now() + o.g.start - on.off - Date.now() : null; M.ph = o.g.start ? "play" : "ready"; }
		else M.P = [player("You", "me")];
		M.me = mode === "local" ? -1 : mode === "net" ? on.seat : 0;
		if (v3) { v3.setMachines(M.P.length); v3.camera(S.cam, M.me, false); }
		if (M.ph === "ready") readyBanner(); render();
	}
	function readyBanner() {
		var c = M.c, b = [{ t: "Start", fn: begin }];
		if (M.mode === "arcade") K.banner('<span class="sp-bigt">' + c.name + "</span><br>" + c.dur / 100 + " seconds, " + c.goal + " points to go on" + (c.amp ? "<br><small>The hoop moves.</small>" : "<small>Swipe up on the picture, or hold Space and let go in the green.</small>"), b);
		else if (M.mode === "cpu") K.banner('<span class="sp-bigt">You against the computer</span><br>45 seconds, level ' + B.LEVELS[S.lv].name.toLowerCase() + "<small>The hoop starts to move after 22 seconds.</small>", b);
		else if (M.mode === "local") K.banner('<span class="sp-bigt">Two players</span><br>45 seconds<small>' + (K.TOUCH ? "Each player swipes up on their own half." : "Left: hold W, aim with A and D. Right: hold ↑, aim with ← and →. Or swipe on your half.") + "</small>", b);
		else if (M.mode === "ghost") K.banner('<span class="sp-bigt">Race @' + esc(M.ghost.acct) + "</span><br>Points to beat: " + M.ghost.p + "<small>Their throws are played again beside you.</small>", b.concat([{ t: "Leave", fn: function () { newMatch(); } }]));
		else if (M.mode === "free") { M.ph = "play"; M.t0 = performance.now(); K.hideBanner(); }
		else if (M.mode === "net") K.banner('<span class="sp-bigt">Waiting for a player…</span><small>Send the link to a friend. The game starts by itself when somebody joins.</small>', [{ t: "🔗 Copy the link", fn: copyLink }, { t: "Cancel", fn: netLeave }]);
	}
	function begin() { if (M.ph !== "ready" || M.mode === "net") return; K.hideBanner(); M.ph = "play"; M.t0 = performance.now() + 3000; if (v3) { v3.st.resetView(true); v3.st.kick(); } render(); }
	function T() { return M.t0 === null ? -1 : (performance.now() - M.t0) / 1000; }
	function help() { return (M.mode === "net" || M.mode === "ghost" || (M.mode === "cpu" && chal !== "")) && S.help === "easy" ? "normal" : S.help; }

	/* ---------- throwing ---------- */
	function toss(i, p, s, raw) {
		var P = M.P[i], t = Math.round(T() * 100); if (!P || P.kind !== "me" || M.ph !== "play" || t < 0 || t >= M.c.dur) return false;
		if (!B.canThrow(M.c, P.shots, t)) { if (B.ballsLeft(P.shots, t) === 0) snd.tone(0.05, "square", 160, 120, 0.03); return false; }
		var sh = B.make(t, p, s); if (!raw) sh = B.assist(M.c, sh, B.HELP[help()]); add(P, sh); return true;
	}
	function add(P, sh) { P.shots.push(sh); P.sims.push(B.sim(M.c, sh)); P.seen.push(0); snd.noise(0.12, "bandpass", 700, 1500, 0.8, 0.05); }
	function holdOn(i) { var P = M.P[i]; if (P && P.kind === "me" && !P.hold && M.ph === "play" && T() >= -0.6) P.hold = performance.now(); }
	function meter(P) { var u = (performance.now() - P.hold) / 640 % 2; return u < 1 ? u : 2 - u; }
	function holdOff(i) { var P = M.P[i]; if (!P || !P.hold) return; var m = meter(P); P.hold = 0; toss(i, B.perfect(M.c, 0).p + 2 + (m - 0.75) * 190, P.aim); }

	/* ---------- one picture ---------- */
	function frame(dt) {
		if (!M || !v3) return; var now = T(), c = M.c, end = c.dur / 100, all = true;
		if (M.ph === "play" && M.t0 !== null) {
			var cd = Math.ceil(-now); $("count").textContent = now < 0 && cd <= 3 ? cd : now < 0.6 && M.mode !== "free" && now >= 0 ? "GO!" : "";
			if (now < 0 && cd <= 3 && cd !== M.beep) { M.beep = cd; snd.tone(0.12, "square", 520, 520, 0.05); } if (now >= 0 && M.beep !== 0 && M.mode !== "free") { M.beep = 0; snd.tone(0.4, "square", 900, 900, 0.05); }
			var left = Math.ceil(end - now); if (M.mode !== "free" && left <= 5 && left > 0 && M.tick !== left) { M.tick = left; snd.tone(0.07, "square", 700, 700, 0.04); } if (now >= end && !M.buzz && M.mode !== "free") { M.buzz = true; snd.tone(0.9, "sawtooth", 220, 210, 0.09); }
		} else $("count").textContent = "";
		M.P.forEach(function (P, i) {
			var t = now - P.delay, tc = t * 100;
			if (M.ph === "play") {
				if (P.kind === "cpu" && now >= 0) { if (!P.next) P.next = B.cpu(c, P.lv, P.shots, Math.max(0, Math.round(tc))); while (P.next.t <= tc && P.next.t < c.dur) { add(P, P.next); P.next = B.cpu(c, P.lv, P.shots, Math.round(P.next.t)); } }
				if (P.fed) while (P.shots.length < P.fed.length && P.fed[P.shots.length].t <= tc) add(P, P.fed[P.shots.length]);
				if (P.kind === "me") { var d = (dirOf(i)) * dt * 130; if (d) P.aim = clamp(P.aim + d, -110, 110); }
			}
			/* what has happened by now */
			var res = P.sims.map(function (r, k) { return t * 100 - P.shots[k].t >= r.done * 100 ? r : null; }), sc = B.score(M.v, P.shots, res);
			for (var k = Math.max(0, P.sims.length - 8); k < P.sims.length; k++) {
				var r = P.sims[k], u = t - P.shots[k].t / 100, vol = P.kind === "me" ? 1 : 0.35; r.hits.forEach(function (h, j) { if (h[0] <= u && !(P.seen[k] >> (j + 1) & 1) && j < 25) { P.seen[k] |= 2 << j; if (u - h[0] < 0.2) hitSound(h, vol); } });
				if (res[k] && !(P.seen[k] & 1)) { P.seen[k] |= 1; if (u - r.done < 0.4) decided(i, P, r, sc.ev[k], sc, vol); }
			}
			P.sc = sc; if (res.indexOf(null) >= 0) all = false; if (P.delay && now < end + P.delay + 0.3) all = false; if (P.fed && P.kind === "ghost" && P.shots.length < P.fed.length) all = false;
			v3.play(i, { c: c, t: Math.max(0, t), shots: P.shots, sims: P.sims, fire: sc.streak >= 3, live: t * 100 < c.dur && B.ballsLeft(P.shots, t * 100) > 0, pull: P.hold ? meter(P) : 0, aim: P.kind === "me" && M.ph === "play" && (P.hold || heldKeys["aim" + i] || S.btns) ? P.aim : null }, dt);
			var stt = S.stats, rec = M.mode === "arcade" ? (stt.arcade || { best: 0 }).best : (stt.battle || { best: 0 }).best; v3.screen(i, { round: M.mode === "arcade" ? M.round : M.mode === "free" ? "–" : i + 1, rec: rec, time: M.mode === "free" ? "–" : Math.max(0, Math.ceil(end - Math.max(0, t))), score: sc.pts, hot: end - t <= 10 });
			var mt = $("mt" + (M.P.length === 2 && i ? 1 : 0)); if (P.kind === "me") { var slot = M.mode === "local" ? mt : $("mt0"); slot.hidden = !P.hold; if (P.hold) slot.lastChild.style.bottom = meter(P) * 100 + "%"; }
		});
		hud(now, end);
		if (M.ph === "play" && M.mode !== "free" && now >= end && all) finish();
	}
	function dirOf(i) { var l = M.mode === "local"; return (heldKeys[l ? (i ? "ArrowRight" : "d") : "ArrowRight"] || (!l && heldKeys.d) || heldKeys.tr ? 1 : 0) - (heldKeys[l ? (i ? "ArrowLeft" : "a") : "ArrowLeft"] || (!l && heldKeys.a) || heldKeys.tl ? 1 : 0); }
	function hitSound(h, vol) { var f = clamp(h[2] / 4, 0.15, 1) * vol; if (h[1] === "rim") { snd.tone(0.25, "triangle", 620, 560, 0.12 * f); snd.tone(0.16, "square", 1240, 1100, 0.02 * f); } else if (h[1] === "board") { snd.tone(0.12, "sine", 190, 120, 0.25 * f); snd.noise(0.06, "lowpass", 900, 400, 0.7, 0.1 * f); } else { snd.tone(0.1, "sine", 120, 70, 0.22 * f); } }
	function decided(i, P, r, pts, sc, vol) {
		if (r.in) { v3.swish(i); snd.noise(0.28, "highpass", 2400, 4200, 0.6, 0.12 * vol); if (P.kind === "me") { snd.tone(0.09, "sine", 660, 660, 0.07); snd.tone(0.16, "sine", 990, 990, 0.07, 0.08); } pop(i, "+" + pts + (sc.streak === 3 ? " On fire!" : r.swish ? " Swish!" : r.board ? " Bank!" : ""), pts >= 3 ? " is-3" : ""); }
		else if (P.kind === "me" && M.mode !== "local") { var q = P.shots[P.sims.indexOf(r)], w = B.perfect(M.c, q.t), dp = q.p - w.p, ds = q.s - w.s; pop(i, Math.abs(ds) > Math.abs(dp) * 0.8 + 6 ? (ds > 0 ? "too far right" : "too far left") : dp < 0 ? "too short" : "too long", " is-no"); }
	}
	function pop(i, text, cls) { var m = v3.list[i]; if (!m) return; var p = v3.st.toScreen(m.x + m.hoop.position.x, B.RIM.y + 0.52, -B.RIM.z); var e = document.createElement("span"); e.className = "bk-pop" + cls; e.textContent = text; e.style.left = clamp(p.x, 60, v3.st.w - 60) + "px"; e.style.top = p.y + "px"; $("pops").appendChild(e); setTimeout(function () { e.remove(); }, 1100); while ($("pops").children.length > 8) $("pops").firstChild.remove(); }
	var hudKey = "";
	function hud(now, end) {
		var c = M.c, left = Math.max(0, end - Math.max(0, now)), lead = M.P.length === 2 && M.P[0].sc.pts !== M.P[1].sc.pts ? (M.P[0].sc.pts > M.P[1].sc.pts ? 0 : 1) : -1;
		function box(P, i) { var n = Math.max(0, B.ballsLeft(P.shots, (now - P.delay) * 100)), bl = ""; for (var k = 0; k < B.BALLS; k++) bl += k < n ? "●" : "○"; return '<div class="' + (lead === i ? "is-lead" : "") + '"><span>' + esc(P.name) + "</span><b>" + P.sc.pts + '</b><span class="bk-balls">' + (P.sc.streak >= 3 ? "🔥 " + P.sc.streak : bl) + "</span></div>"; }
		var mid = M.mode === "free" ? "<div><span>Practice</span><b>" + (M.P[0].sc.made || 0) + "/" + (M.P[0].sc.n || 0) + "</b><span>made</span></div>" : '<div class="bk-clock' + (left <= 10 ? " is-hot" : "") + '"><span>' + (M.mode === "arcade" ? "Round " + M.round : "Time") + "</span><b>" + Math.ceil(left) + "</b><span>" + (left <= 10 ? "3 points!" : M.mode === "arcade" ? "goal " + c.goal : "seconds") + "</span></div>";
		var h = box(M.P[0], 0) + mid + (M.P[1] ? box(M.P[1], 1) : ""); if (h !== hudKey) { hudKey = h; $("hud").innerHTML = h; }
	}

	/* ---------- the end ---------- */
	function finish() {
		M.ph = "over"; M.P.forEach(function (P) { P.hold = 0; }); if (M.mode === "net") { netDone(); return; }
		var me = M.P[0], a = me.sc, s, rec = false;
		if (M.mode !== "local") count(a);
		if (M.mode === "arcade") {
			M.total += a.pts; s = st("arcade"); var won = a.pts >= M.c.goal, last = M.round === 5; if (M.total > s.best) { s.best = M.total; rec = true; } if (won ? last : true) { s.n++; } if ((s.round || 0) < (won ? M.round : M.round - 1)) s.round = won ? M.round : M.round - 1; K.save(); if (won) snd.cheer(0.8);
			var tot = M.total, rd = M.round, again = { t: "Start over ↺", fn: function () { newMatch(); begin(); } };
			K.banner('<span class="sp-bigt">' + (won ? (last ? "All five rounds! 🏆" : "Round " + rd + " done") : "Round " + rd + " is over") + "</span><br>" + a.pts + " points, " + a.made + " of " + a.n + " made, best streak " + a.best + "<br>Total <b>" + tot + "</b>" + (rec ? " · a new record!" : "") + (won ? "" : "<small>You needed " + M.c.goal + ".</small>"), won && !last ? [{ t: "Round " + (rd + 1), fn: function () { newMatch({ mode: "arcade", round: rd + 1, total: tot }); begin(); } }, share(tot, "Five rounds, round " + rd, a)] : [again, share(tot, last && won ? "All five rounds" : "Reached round " + rd, a)]);
		} else if (M.mode === "local") { var b = M.P[1].sc; snd.cheer(0.8); K.banner('<span class="sp-bigt">' + (a.pts === b.pts ? "A draw!" : "Player " + (a.pts > b.pts ? 1 : 2) + " wins!") + "</span><br>" + a.pts + " : " + b.pts, [{ t: "Again ↺", fn: function () { newMatch(); begin(); } }]); }
		else {
			var o = M.P[1].sc, w = a.pts > o.pts ? 0 : a.pts < o.pts ? 1 : 2; rec = battle(a, M.mode === "cpu" ? S.lv : "hive", w); if (!w) snd.cheer(1); var gh = M.ghost;
			K.banner('<span class="sp-bigt">' + (w === 2 ? "A draw!" : w ? esc(M.P[1].name) + " wins." : "You win!") + "</span><br>" + a.pts + " : " + o.pts + "<br>" + a.made + " of " + a.n + " made, best streak " + a.best + (rec ? "<br><b>Your best run!</b>" : ""), [{ t: "Again ↺", fn: function () { newMatch(gh ? { mode: "ghost", ghost: gh } : {}); begin(); } }, hiveBtn(), share(a.pts, w === 2 ? "Draw against " + M.P[1].name : (w ? "Lost to " : "Beat ") + M.P[1].name, a)]);
		}
		render();
	}
	function count(a) { var t = st("all"); t.made += a.made; t.thrown += a.n; t.streak = Math.max(t.streak, a.best); }
	function battle(a, who, w) { var s = st("battle"), rec = a.pts > s.best; s.n++; s.pts += a.pts; if (rec) s.best = a.pts; s.last = s.last.concat(a.pts).slice(-20); var q = s.w[who] || (s.w[who] = [0, 0, 0]); q[w]++; K.save(); return rec && s.n > 1; }
	function share(pts, sub, a) { return { t: window.MESScoreShare ? window.MESScoreShare.label() : "Copy my score", fn: function () { var text = "🏀 " + pts + " points in MES Basketball, " + a.made + " of " + a.n + " shots made!"; if (!window.MESScoreShare) return K.copy(text + " https://mes.fm/basketball", "Copied."); window.MESScoreShare.open({ game: "basketball", name: "MES Basketball", accent: "#b8480b", icon: "/basketball/img/logo.png", tag: "basketball", url: "https://mes.fm/basketball", title: String(pts), sub: sub, stats: [["Made", a.made + "/" + a.n], ["Swishes", a.swish], ["Best streak", a.best]], text: text }); } }; }

	/* ---------- Hive runs ---------- */
	function hiveBtn() { return { t: "⬢ Save my run on Hive", fn: saveRun }; }
	function saveRun() {
		var i = M.me < 0 ? 0 : M.me, P = M.P[i], me = HA.user(), m = M; if (m.saved) return K.toast("This run is saved already.");
		if (!me) { K.show("online"); K.toast("Log in with Hive here, then go back to Play and press Save again."); return; }
		var o = { a: "run", g: H.newGid(), v: "B", r: B.enc(P.shots), p: P.sc.pts }; if (!P.shots.length) return K.toast("There is no throw in this run."); if (m.ghost && m.ghost.acct !== me) { o.h = m.ghost.acct; o.c = m.ghost.g; } else if (chal && chal !== me) o.to = chal;
		if (!H.clean(o) || !H.check(o)) return K.toast("This run can't be saved.");
		HA.send(o, "Save a basketball run: " + o.p + " points").then(function (trx) {
			m.saved = true; var link = location.origin + location.pathname + "?run=" + me + "/" + o.g; if (o.to) chal = "";
			K.toast((o.to ? "Challenge sent to @" + esc(o.to) + ". " : "Saved on Hive. ") + '<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">On the blockchain</a> · <a href="' + esc(link) + '">Link to race against it</a>', true); reg(me, o.g, 0);
		}, function (e) { K.toast((e && e.message) || "That did not work."); });
	}
	function reg(acct, g, n) { N.api("POST", { act: "hrun", acct: acct, g: g }).then(function (r) { if (r && r.error && /not on the chain|No Hive node/i.test(r.error) && n < 7) setTimeout(function () { reg(acct, g, n + 1); }, 3500); else loadHive(); }); }
	function race(acct, g) {
		N.api("GET", null, "?hc=" + acct + "/" + g).then(function (r) { if (r.run) return r.run; return HA.ops(acct).then(function (l) { return l.filter(function (o) { return o.g === g; })[0]; }); }).then(function (o) {
			if (!o || !H.check({ v: "B", r: o.r, p: o.p })) return K.toast("That run wasn't found."); if (on.id) return K.toast("Leave the online game first."); K.show("play"); newMatch({ mode: "ghost", ghost: { acct: acct, g: g, r: o.r, p: o.p } });
		}, function () { K.toast("No Hive node answered: try again."); });
	}
	function loadHive() {
		N.api("GET", null, "?htop=1").then(function (r) {
			var me = HA.user(), l = r.recent || [], t = r.top || []; if (r.error) { $("hrecent").innerHTML = '<p class="bk-dim">' + esc(r.error) + "</p>"; $("htop").innerHTML = ""; return; }
			l.sort(function (a, b) { return (b.to === me && !!me) - (a.to === me && !!me); });
			$("hrecent").innerHTML = l.length ? '<ul class="bk-lob">' + l.slice(0, 12).map(function (o) { return "<li><span><b>" + o.p + "</b> points by @" + esc(o.acct) + " <small>· " + o.m + " of " + o.n + " made · " + K.ago(o.age) + (o.to ? (o.to === me ? " · <b>for you</b>" : " · for @" + esc(o.to)) : o.h ? " · answer to @" + esc(o.h) : "") + '</small></span><button type="button" class="tu-btn" data-run="' + esc(o.acct + "/" + o.g) + '">Race</button></li>'; }).join("") + "</ul>" : '<p class="bk-dim">No runs yet. Save the first one!</p>';
			$("htop").innerHTML = t.length ? '<ul class="bk-lob">' + t.slice(0, 10).map(function (o, i) { return "<li><span>" + (i + 1) + ". @" + esc(o.acct) + "</span><b>" + o.p + "</b></li>"; }).join("") + "</ul>" : '<p class="bk-dim">Nothing yet.</p>';
		});
	}
	$("hrecent").addEventListener("click", function (e) { var b = e.target.closest("[data-run]"); if (b) { var p = b.getAttribute("data-run").split("/"); race(p[0], p[1]); } });
	$("hrefresh").addEventListener("click", loadHive);
	function hiveCard() {
		var me = HA.user(), box = $("hlogin"); $("hmake").hidden = !me;
		box.innerHTML = me ? "<p>Signed in as <b>@" + esc(me) + '</b> <button type="button" class="sp-vb" data-h="out">Log out</button></p>' : '<div class="sp-row"><input class="tu-input" id="bk-huser" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div><p class="tu-note">' + (N.MOCK ? "Test mode: any username works here, nothing is signed." : "Your keys never leave Keychain.") + " You can race without logging in; it is only needed to save.</p>";
	}
	$("hlogin").addEventListener("click", function (e) { var b = e.target.closest("[data-h]"); if (!b) return; if (b.getAttribute("data-h") === "out") return HA.logout(); HA.login($("huser").value).then(function () { K.toast("Logged in."); }, function (er) { var m = (er && er.message) || "Could not log in."; if (/keychain|signer/i.test(m) && HA.help()) { var d = document.createElement("div"); d.innerHTML = HA.help(); $("hlogin").appendChild(d); } else K.toast(m); }); });
	HA.onChange(function () { hiveCard(); loadHive(); });
	$("hplay").addEventListener("click", function () { var to = $("hto").value.trim().replace(/^@/, "").toLowerCase(); if (to && (!H.ACCT_RE.test(to) || to === HA.user())) return K.toast("That isn't a Hive user you can challenge."); if (on.id) return K.toast("Leave the online game first."); chal = to; K.show("play"); newMatch({ mode: "cpu" }); K.toast(to ? "Play your run, then press Save on Hive to challenge @" + to + "." : "Play your run, then press Save on Hive."); });

	/* ---------- live against a person ---------- */
	function myName() { return ($("name").value || "").trim().slice(0, 24) || "Guest"; }
	$("name").value = S.name; $("name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 24); K.save(); }); K.chk("opub", "opub");
	/* the seat is kept for this tab only: a reload finds the game again, a second tab can be the other player */
	function keepSeat(v) { try { if (v) sessionStorage.setItem("mes-basketball:seat", JSON.stringify(v)); else if (v === null) sessionStorage.removeItem("mes-basketball:seat"); else return JSON.parse(sessionStorage.getItem("mes-basketball:seat") || "null"); } catch (e) { return null; } }
	function sync(r) { if (r.now) on.off = r.now - Date.now(); }
	function enter(r) { on.id = r.g.id; on.key = r.key; on.seat = r.seat; on.g = r.g; sync(r); keepSeat({ id: on.id, key: on.key, seat: on.seat }); K.show("play"); newMatch({ mode: "net", g: r.g }); netLoop(300); }
	$("ocreate").addEventListener("click", function () { if (on.id) return K.toast("Leave the game you are in first."); N.api("POST", { act: "new", name: myName(), pub: S.opub }).then(function (r) { if (r.error) return K.toast(r.error); enter(r); }); });
	function join(id) { if (on.id) return K.toast("Leave the game you are in first."); N.api("POST", { act: "join", id: id, name: myName() }).then(function (r) { if (r.error) { K.show("online"); return K.toast(r.error); } enter(r); }); }
	function copyLink() { K.copy(location.origin + location.pathname + "?g=" + on.id, "The link is copied: send it to a friend."); }
	function netLoop(ms) { clearTimeout(onTimer); onTimer = setTimeout(netTick, ms); }
	function netTick() {
		if (!on.id || !M || M.mode !== "net") return; var g = on.g, id = on.id, now = T(), end = M.c.dur / 100, P = M.P[on.seat], run = M.ph === "play" && g.start && g.status === "play";
		var q = run && now > 0 ? N.api("POST", { act: "shots", id: id, key: on.key, round: g.round, r: B.enc(P.shots), end: now > end }) : g.status === "wait" && on.seat === 0 ? N.api("POST", { act: "here", id: id, key: on.key }) : N.api("GET", null, "?id=" + id);
		q.then(function (r) { if (on.id !== id) return; if (r.g) { sync(r); netGot(r.g); } else if (/not found/i.test(r.error || "")) { K.toast(r.error); return netReset(); } netLoop(run ? 900 : on.g.status === "wait" ? 2500 : document.hidden ? 6000 : 2000); });
	}
	function netGot(g) {
		var old = on.g; on.g = g;
		if (g.start !== old.start || g.round !== old.round) { if (old.status === "wait") K.toast((g.names[1] || "A player") + " joined. Get ready!"); newMatch({ mode: "net", g: g }); if (v3) v3.st.kick(); return; }
		var o = M.P[1 - on.seat], l = B.dec(g.runs[1 - on.seat]); if (l && l.length > o.fed.length) o.fed = l;
		if (g.status === "over" && g.why === "left" && M.ph !== "over") { M.ph = "over"; netDone(); } else if (M.wait && g.status === "over") netDone(); render();
	}
	function netDone() {
		var g = on.g; if (!g) return; if (g.status !== "over") { M.wait = true; K.banner("Counting…"); return; } if (M.done) return; M.done = true; M.wait = false;
		var i = on.seat, w = g.win < 0 ? 2 : g.win === i ? 0 : 1, a = M.P[i].sc; if (g.why === "score") { count(a); battle(a, "online", w); } if (!w) snd.cheer(1);
		K.banner('<span class="sp-bigt">' + (w === 2 ? "A draw!" : w ? esc(g.names[1 - i]) + " wins." : "You win!") + "</span><br>" + (g.why === "left" ? "The other player left." : g.pts[i] + " : " + g.pts[1 - i]), [{ t: "Rematch ↺", fn: function () { N.api("POST", { act: "rematch", id: on.id, key: on.key, round: on.g.round }).then(function (r) { if (r.error) K.toast(r.error); if (r.g) { sync(r); netGot(r.g); netLoop(500); } }); } }, hiveBtn(), { t: "Leave", fn: netLeave }]); render();
	}
	function netReset() { clearTimeout(onTimer); on = { id: null }; keepSeat(null); newMatch(); }
	function netLeave() { if (!on.id) return netReset(); if (M.ph === "play" && on.g.status === "play" && !confirm("Leave this game? You will lose it.")) return; N.api("POST", { act: on.g.status === "wait" ? "cancel" : "leave", id: on.id, key: on.key }); netReset(); }
	function lobby() { N.api("GET", null, "?lobby=1").then(function (r) { var l = (r.open || []).filter(function (o) { return o.id !== on.id; }); $("lobby").innerHTML = r.error ? '<p class="bk-dim">' + esc(r.error) + "</p>" : l.length ? '<ul class="bk-lob">' + l.map(function (o) { return "<li><span>" + esc(o.name) + " <small>· " + K.ago(o.age) + '</small></span><button type="button" class="tu-btn tu-btn--primary" data-join="' + esc(o.id) + '">Join</button></li>'; }).join("") + "</ul>" : '<p class="bk-dim">Nobody is waiting right now. Make a game above and send the link to a friend.</p>'; }); }
	$("lobby").addEventListener("click", function (e) { var b = e.target.closest("[data-join]"); if (b) join(b.getAttribute("data-join")); }); $("orefresh").addEventListener("click", lobby);
	$("obar").addEventListener("click", function (e) { var a = e.target.getAttribute("data-o"); if (a === "copy") copyLink(); else if (a === "leave") netLeave(); else if (a === "quit") { chal = ""; newMatch(); } });

	/* ---------- the page around it ---------- */
	function render() {
		if (!M) return; var c = M.c, net = M.mode === "net", s;
		$("setup").hidden = net || M.mode === "ghost"; $("lvw").hidden = S.mode !== "cpu"; $("movew").hidden = S.mode !== "free"; $("stage").classList.toggle("is-two", M.mode === "local");
		$("obar").hidden = !net && M.mode !== "ghost" && !chal; $("obar").innerHTML = net ? "<span>Online: " + esc(on.g.names.map(function (x) { return x || "…"; }).join(" against ")) + '</span><span class="sp-vbtns">' + (on.g.status === "wait" ? '<button type="button" class="sp-vb" data-o="copy">🔗 Copy the link</button>' : "") + '<button type="button" class="sp-vb" data-o="leave">Leave</button></span>' : "<span>" + (M.mode === "ghost" ? "Race against a run of @" + esc(M.ghost.acct) : "Challenge for @" + esc(chal)) + '</span><button type="button" class="sp-vb" data-o="quit">Leave</button>';
		if (M.mode === "arcade") s = c.name + " of 5: " + c.goal + " points to go on" + (M.total ? " · total so far " + M.total : ""); else if (M.mode === "free") s = "Practice: no clock, throw as often as you like"; else if (M.mode === "local") s = "Two players, 45 seconds"; else if (net) s = on.g.status === "wait" ? "Waiting for a player" : "Live race, 45 seconds"; else s = "You against " + M.P[1].name + ", 45 seconds";
		$("status").textContent = s; $("new").hidden = net; var b = S.btns && M.ph === "play" && M.mode !== "local"; $("go").hidden = !b; $("aimb").hidden = !b; $("camreset").hidden = !(v3 && v3.st.moved());
	}
	["mode", "lv"].forEach(function (k) { K.seg(k, k, function () { chal = ""; newMatch(); }); }); K.sel("help", "help"); K.chk("move", "move", function () { newMatch(); }); K.chk("btns", "btns", render);
	K.sel("cam", "cam", function () { if (v3) { v3.st.resetView(); v3.camera(S.cam, M.me); } }); K.sel("room", "room", function (r) { if (v3) v3.setRoom(r); }); $("new").addEventListener("click", function () { newMatch(); }); $("camreset").addEventListener("click", function () { v3.st.resetView(); render(); }); K.soundButton("snd"); K.zoom(function () { return v3 && v3.st; });
	/* swipes: every finger on its own, so two people can throw at the same time */
	var sw = {};
	function half(e) { if (M.mode !== "local") return M.me; var r = $("3d").getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? 0 : 1; }
	$("3d").addEventListener("pointerdown", function (e) { if (e.button || e.shiftKey || !M || M.ph !== "play") return; sw[e.pointerId] = { i: half(e), p: [[e.clientX, e.clientY, performance.now()]] }; });
	window.addEventListener("pointermove", function (e) { var s = sw[e.pointerId]; if (s) { s.p.push([e.clientX, e.clientY, performance.now()]); if (s.p.length > 60) s.p.shift(); } });
	window.addEventListener("pointercancel", function (e) { delete sw[e.pointerId]; });
	window.addEventListener("pointerup", function (e) {
		var s = sw[e.pointerId]; delete sw[e.pointerId]; if (!s || !M || M.ph !== "play") return; var z = [e.clientX, e.clientY, performance.now()], a = s.p.filter(function (q) { return q[2] >= z[2] - 320; })[0] || s.p[0], dy = a[1] - z[1], h = Math.min(560, $("3d").clientHeight) || 400;
		if (dy < h * 0.07) { if (Math.abs(z[0] - a[0]) < 12 && M.mode !== "local" && !M.told) { M.told = true; K.toast("Swipe up to throw."); } return; } var w = B.swipe(dy / h, Math.max(40, z[2] - a[2]), (z[0] - a[0]) / dy, 0); toss(s.i, w.p, w.s);
	});
	/* keys */
	function skey(k) { return M.mode === "local" ? (k === "w" ? 0 : k === "ArrowUp" ? 1 : -1) : k === " " || k === "w" || k === "ArrowUp" ? M.me : -1; }
	K.keys(function (e, k) {
		if (!M) return; if (k === "Enter" || k === " ") { if (e.target.closest && e.target.closest("button, a, summary")) { if (!(k === " " && M.ph === "play" && $("stage").contains(e.target))) return; } if (M.ph === "ready") { e.preventDefault(); begin(); return; } }
		if (M.ph === "play" && skey(k) >= 0) { e.preventDefault(); if (!e.repeat) holdOn(skey(k)); return; }
		if (/^(ArrowLeft|ArrowRight|a|d)$/.test(k)) { if (e.target.type === "range") return; if (M.ph === "play") e.preventDefault(); heldKeys[k] = true; if (M.mode === "local") heldKeys["aim" + (k === "a" || k === "d" ? 0 : 1)] = true; else heldKeys["aim" + M.me] = true; return; }
		if (k === "n" && M.mode !== "net") newMatch(); else if (k === "m") $("snd").click(); else if (k === "0" && v3) { v3.st.resetView(); render(); } else if (k === "c") { var o = $("cam").options, i = ($("cam").selectedIndex + 1) % o.length; $("cam").value = o[i].value; $("cam").dispatchEvent(new Event("change")); }
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; delete heldKeys[k]; if (M && skey(k) >= 0) holdOff(skey(k)); });
	window.addEventListener("blur", function () { heldKeys = {}; if (M) M.P.forEach(function (P) { P.hold = 0; }); });
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); try { this.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } holdOn(M.me); }); ["pointerup", "pointercancel"].forEach(function (n) { $("go").addEventListener(n, function () { holdOff(M.me); }); }); $("go").addEventListener("click", function (e) { if (e.detail === 0) toss(M.me, B.perfect(M.c, 0).p + 2 + (Math.random() - 0.5) * 40, M.P[M.me].aim); });
	[].forEach.call($("aimb").children, function (b) { var k = b.getAttribute("data-d") > 0 ? "tr" : "tl"; b.addEventListener("pointerdown", function (e) { e.preventDefault(); heldKeys[k] = true; }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { delete heldKeys[k]; }); }); b.addEventListener("click", function (e) { if (e.detail === 0 && M) M.P[M.me].aim = clamp(M.P[M.me].aim + b.getAttribute("data-d") * 10, -110, 110); }); });

	K.tabs(function (t) { clearInterval(lobTimer); if (t === "online") { lobby(); hiveCard(); loadHive(); lobTimer = setInterval(function () { if (!document.hidden) lobby(); }, 6000); } if (t === "stats") stats(); if (t === "play" && v3) { v3.st.size(); v3.st.kick(); } });
	$("rtab").innerHTML = '<table class="sp-tbl"><tr><th></th><th>Time</th><th>Points to go on</th><th>Hoop</th></tr>' + ["A1", "A2", "A3", "A4", "A5"].map(function (k) { var c = B.ROUNDS[k]; return "<tr><th>" + c.name + "</th><td>" + c.dur / 100 + " s</td><td>" + c.goal + "</td><td>" + (c.amp ? "moves " + Math.round(c.amp * 200) + " cm in " + c.per + " s" : "stands still") + "</td></tr>"; }).join("") + "</table>";
	function stats() {
		var a = S.stats.arcade, b = S.stats.battle, t = S.stats.all, box = function (v, l) { return '<div class="tu-stat"><b>' + v + "</b><span>" + l + "</span></div>"; }, h = "";
		if (t) h += '<div class="bk-stats">' + box(t.made, "baskets") + box(t.thrown ? Math.round(t.made / t.thrown * 100) + "%" : "–", "of all throws") + box(t.streak, "longest streak") + "</div>"; if (a) h += "<h3>Five rounds</h3><div class=\"bk-stats\">" + box(a.n, "games") + box(a.best, "most points") + box((a.round || 0) + " of 5", "rounds passed") + "</div>";
		if (b) { h += "<h3>45-second races</h3><div class=\"bk-stats\">" + box(b.n, "races") + box(b.best, "best run") + box(b.n ? Math.round(b.pts / b.n) : "–", "average") + "</div>"; var mx = Math.max.apply(null, b.last.concat(20)); if (b.last.length > 1) h += '<svg class="bk-hist" viewBox="0 0 300 70" role="img" aria-label="Last runs: ' + b.last.join(", ") + '">' + b.last.map(function (v, i) { var hh = v / mx * 62; return '<rect x="' + (i * 15 + 1) + '" y="' + (68 - hh).toFixed(1) + '" width="13" height="' + hh.toFixed(1) + '" rx="1.5"><title>' + v + "</title></rect>"; }).join("") + "</svg>"; h += "<p>" + Object.keys(b.w).map(function (k) { var w = b.w[k]; return (k === "online" ? "Online" : k === "hive" ? "Hive runs" : "Computer, " + B.LEVELS[k].name.toLowerCase()) + ": " + w[0] + " won, " + w[1] + " lost" + (w[2] ? ", " + w[2] + " drawn" : ""); }).join("<br>") + "</p>"; }
		$("statsb").innerHTML = (h || "<p>No games finished yet.</p>") + '<p style="margin-top:0.8em"><button type="button" class="tu-btn" id="bk-sreset">Reset statistics</button></p>'; $("sreset").addEventListener("click", function () { if (confirm("Reset all basketball statistics?")) { S.stats = {}; K.save(); stats(); } });
	}
	K.hiveBackup($("hive"), "basketball", "records and settings", function () { return { stats: S.stats, help: S.help, room: S.room }; }, function (d) { if (d && d.stats && confirm("Replace the statistics on this device with the ones from Hive?")) { S.stats = d.stats; K.save(); stats(); } });

	/* ---------- start ---------- */
	K.panel(function () { if (v3) { v3.st.size(); v3.camera(S.cam, M.me); v3.st.kick(); } render(); });
	window.addEventListener("resize", function () { if (v3 && M) { v3.st.size(); v3.camera(S.cam, M.me); } });
	var qs = new URLSearchParams(location.search), tab = qs.get("tab"), run = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9]{8})$/.exec(qs.get("run") || ""), go = keepSeat();
	newMatch();
	window.BK3D.create($("3d"), { room: S.room, canOrbit: function () { return !M || M.ph !== "play"; }, canPinch: function () { return !M || M.ph !== "play"; }, onFrame: frame, onFree: render }).then(function (v) { v3 = v; $("load").hidden = true; v3.setMachines(M.P.length); v3.camera(S.cam, M.me, true); v3.st.kick(); render(); }, function (e) { $("load").innerHTML = "The 3D machines could not load (" + esc((e && e.message) || "no connection") + ")."; });
	if (/^(online|how|stats)$/.test(tab || "")) K.show(tab); if (/^[a-z0-9]{8}$/.test(qs.get("g") || "") && !(go && go.id === qs.get("g"))) join(qs.get("g")); else if (run) race(run[1], run[2]);
	else if (go && go.id) N.api("GET", null, "?id=" + go.id).then(function (r) { if (r.g && r.g.status !== "over") enter({ g: r.g, now: r.now, key: go.key, seat: go.seat }); else keepSeat(null); });
	window.MESBasketballDebug = { B: B, S: S, m: function () { return M; }, on: function () { return on; }, begin: begin, toss: toss, now: T, start: function (o) { newMatch(o); begin(); }, view: function () { return v3; }, jump: function (s) { M.t0 -= s * 1000; }, saveRun: saveRun, join: join };
})();
