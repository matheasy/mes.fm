/* MES Rock Rumble team play (window.MESRockNet): 2 to 4 players, browser to browser (WebRTC). mes.fm/api/car-room.js (the Car Sandbox's
   signalling, unchanged) only swaps the two connection texts; the room is marked with map "rockrumble-<rules version>". On localhost or with
   ?mock=1 a localStorage stand-in does that, so two tabs can play. Star layout: every guest is connected to the host only.
   The game is lockstep: guests send where their finger is, the host writes one "turn" (a letter for each player) every 6 steps, plays it
   and passes it on, and everybody works the same game out from the turns. So nobody can send a wrong score, and the host never waits.
   Everything that comes in is checked here (names by the avatar kit's filter). No chat and no list of rooms: children play this.
     T = MESRockNet.make({hello() -> my card, clean(card) -> card, status(text), lobby(), start(o), turn(text, check), hold(on), gone(seat), end(text)})
     T.host() T.join(code) T.leave() T.me() (my card changed) T.start(o) T.turn(text, check) T.aim(letter) T.hold(on) T.back(); T.room = {code, host, seat, cards, pick, aims} | null */
(function () {
	"use strict";
	var L = window.MESRock, MARK = "rockrumble-" + L.V, MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search), ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun.cloudflare.com:3478" }], MK = "mes-rockrumble:room:", ABC = "abcdefghjkmnpqrstuvwxyz23456789";
	function rand(n, abc) { var q = new Uint8Array(n), s = ""; crypto.getRandomValues(q); q.forEach(function (b) { s += abc[b % abc.length]; }); return s; }
	function parse(t) { var m = /(?:#team=|^)([a-hj-km-np-z2-9]{6})$/.exec(String(t || "").trim().toLowerCase().replace(/^([a-z0-9]{3})[ -]([a-z0-9]{3})$/, "$1$2")); return m ? m[1] : ""; }
	function mget(k) { try { return JSON.parse(localStorage.getItem(MK + k)); } catch (e) { return null; } }
	function mset(k, v) { try { if (v == null) localStorage.removeItem(MK + k); else localStorage.setItem(MK + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	function mock(op, b) {
		var r = b.code ? mget(b.code) : null, no = { ok: false, body: { error: "There is no team with that code." } }, k;
		if (op === "info") return r ? { ok: true, body: r } : no; if (op === "new") { k = rand(6, ABC); mset(k, { host: b.peer, name: b.name, room: b.room }); return { ok: true, body: { code: k } }; }
		if (op === "send") { if (!r) return no; k = b.code + ":" + b.to; var l = mget(k) || []; l.push({ from: b.from, kind: b.kind, sdp: b.sdp, name: b.name }); mset(k, l); return { ok: true, body: {} }; }
		if (op === "recv") { k = b.code + ":" + b.peer; var m = mget(k) || []; mset(k, null); return { ok: true, body: { msgs: m, alive: !!r } }; } if (op === "close" && r && r.host === b.peer) mset(b.code, null); return { ok: true, body: {} };
	}
	function sig(op, b) {
		if (MOCK) return new Promise(function (res) { setTimeout(function () { res(mock(op, b)); }, 30); });
		return (op === "info" ? fetch("/api/car-room?code=" + encodeURIComponent(b.code), { cache: "no-store" }) : fetch("/api/car-room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ act: op }, b)), keepalive: op === "close" })).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, body: j }; }); }, function () { return { ok: false, body: { error: "Could not reach mes.fm. Are you connected to the internet?" } }; });
	}
	function gathered(pc) { return new Promise(function (res) { if (pc.iceGatheringState === "complete") return res(); var t = setTimeout(res, 3500); pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } }); }); }

	function make(cb) {
		var T = { room: null, mock: MOCK, parse: parse }, R = null;
		function link(peer) { var K = { peer: peer, seat: 0, pc: new RTCPeerConnection({ iceServers: ICE }), dc: null, open: false, card: null }; K.pc.onconnectionstatechange = function () { if (/failed|closed/.test(K.pc.connectionState)) gone(K); }; return K; }
		function wire(K, dc) { if (dc.label !== "r") return; K.dc = dc; dc.onopen = function () { K.open = true; if (!R) return; if (!R.host) send(K, { t: "hello", rk: L.V, card: cb.hello() }); }; dc.onclose = function () { gone(K); }; dc.onmessage = function (e) { if (typeof e.data !== "string" || e.data.length > 30000) return; var o; try { o = JSON.parse(e.data); } catch (x) { return; } if (o && typeof o === "object" && R) (R.host ? fromGuest : fromHost)(K, o); }; }
		function send(K, o) { if (K && K.dc && K.dc.readyState === "open") try { K.dc.send(JSON.stringify(o)); } catch (e) { /* closing */ } }
		function all(o) { if (R && R.host) R.links.forEach(function (K) { if (K.card) send(K, o); }); }
		function drop(K) { K.gone = 1; try { K.pc.close(); } catch (e) { /* closed */ } }
		function gone(K) {
			if (K.gone) return; drop(K); if (!R) return;
			if (R.host) { R.links = R.links.filter(function (q) { return q !== K; }); if (!K.card) return; R.cards[K.seat] = null; R.aims[K.seat] = -1; cb.gone(K.seat); lobby(); }
			else if (R.link === K) end(K.card ? "The team has ended: " + (R.cards[0] ? R.cards[0].name : "the host") + " has left or the connection was lost." : "The direct connection did not open. Some school, work or mobile networks do not allow it. Try the same Wi-Fi.");
		}
		function end(t) { var was = R; if (!R) return; R = T.room = null; clearTimeout(was.poll); if (was.host) { sig("close", { code: was.code, peer: was.peer }); was.links.forEach(drop); } else if (was.link) drop(was.link); if (t != null) cb.end(t); }
		/* seats close up only between games: the cards keep their place while a game runs */
		function lobby() { if (!R) return; if (R.host) { if (!R.on) { var n = 1, c = [R.cards[0]], a = [31]; R.links.forEach(function (K) { if (K.card) { K.seat = n++; c.push(K.card); a.push(31); } }); R.cards = c; R.aims = a; } R.links.forEach(function (K) { if (K.card) send(K, { t: "lobby", cards: R.cards, seat: K.seat, pick: R.pick, on: R.on ? 1 : 0 }); }); } cb.lobby(); }
		function fromGuest(K, o) {
			if (o.t === "hello") { if (K.card) return; if (o.rk !== L.V) { send(K, { t: "no", x: "You two have different versions of the game. Reload the page on both devices." }); setTimeout(gone, 400, K); return; } if (R.on) { send(K, { t: "no", x: "They are in the middle of a game. Try again in a few minutes." }); setTimeout(gone, 400, K); return; } K.card = cb.clean(o.card); K.seat = R.cards.length; R.cards.push(K.card); R.aims.push(31); cb.status(K.card.name + " is here!"); lobby(); return; }
			if (!K.card) return;
			if (o.t === "a") { var c = L.AB.indexOf(String(o.c).charAt(0)); if (c >= 0) R.aims[K.seat] = c; } else if (o.t === "me") { K.card = cb.clean(o.card); if (!R.on) { R.cards[K.seat] = K.card; lobby(); } } else if (o.t === "bye") gone(K);
		}
		function cards(l) { return (Array.isArray(l) ? l : []).slice(0, L.TEAM).map(function (c) { return c ? cb.clean(c) : null; }); }
		function fromHost(K, o) {
			if (o.t === "no") { end(String(o.x).slice(0, 160)); return; }
			if (o.t === "lobby") { if (!K.card) cb.status(""); K.card = {}; R.cards = cards(o.cards); R.seat = o.seat | 0; R.on = o.on ? 1 : 0; R.pick = pick(o.pick); cb.lobby(); return; } if (!K.card) return;
			if (o.t === "start") { var p = cards(o.cards), q = pick(o.pick); if (p.length < 2 || p.indexOf(null) >= 0 || !(o.seat > 0 && o.seat < p.length)) return; R.seat = o.seat | 0; R.cards = p; R.on = 1; cb.start({ mode: q.mode, lv: q.lv, shape: o.shape ? 1 : 0, seed: /^[a-z0-9]{12}$/.test(o.seed) ? o.seed : "aaaaaaaaaaaa", cards: p, seat: R.seat }); }
			else if (o.t === "b") { if (typeof o.c === "string" && o.c.length === R.cards.length) cb.turn(o.c, o.k); } else if (o.t === "p") cb.hold(!!o.on); else if (o.t === "back") { R.on = 0; cb.lobby(1); }
		}
		function pick(p) { p = p || {}; var l = Math.floor(+p.lv); return { mode: p.mode === "l" ? "l" : "t", lv: l >= 1 && l <= L.LEVELS ? l : 1 }; }
		function poll() { var me = R; if (!R || !R.host) return; sig("recv", { code: R.code, peer: R.peer }).then(function (r) { if (R !== me) return; if (r.ok) (r.body.msgs || []).forEach(function (m) { if (m.kind === "offer" && /^[A-Za-z0-9]{12}$/.test(m.from) && typeof m.sdp === "string") accept(m); }); R.poll = setTimeout(poll, R.links.some(function (K) { return !K.open; }) ? 900 : R.on || R.links.length >= L.TEAM - 1 ? 8000 : document.hidden ? 5000 : 1800); }); }
		function accept(m) {
			if (R.links.length >= L.TEAM - 1) { sig("send", { code: R.code, from: R.peer, to: m.from, kind: "bye" }); return; } var me = R, K = link(m.from); R.links.push(K); K.pc.ondatachannel = function (e) { wire(K, e.channel); };
			K.pc.setRemoteDescription({ type: "offer", sdp: m.sdp }).then(function () { return K.pc.createAnswer(); }).then(function (a) { return K.pc.setLocalDescription(a); }).then(function () { return gathered(K.pc); }).then(function () { return sig("send", { code: me.code, from: me.peer, to: m.from, kind: "answer", sdp: K.pc.localDescription.sdp, name: me.cards[0].name }); }).catch(function () { gone(K); }); setTimeout(function () { if (!K.open) gone(K); }, 30000); cb.status("Somebody is connecting…");
		}
		function can() { if (window.RTCPeerConnection) return true; cb.status("This browser cannot connect to other players."); return false; }
		T.host = function () {
			if (R || T.busy || !can()) return; T.busy = 1; var peer = rand(12, ABC), me = cb.hello(); cb.status("Making a team…");
			sig("new", { peer: peer, name: me.name, room: { w: "earth", map: MARK } }).then(function (r) { T.busy = 0; if (!r.ok || !r.body.code) { cb.status(r.body.error || "That did not work. Try again."); return; } R = T.room = { code: r.body.code, peer: peer, host: true, seat: 0, cards: [cb.clean(me)], aims: [31], links: [], pick: pick(cb.pick && cb.pick()), on: 0 }; cb.status(""); cb.lobby(); poll(); });
		};
		T.join = function (t) {
			var code = parse(t); if (R || T.busy || !can()) return; if (!code) { cb.status("A team code has 6 letters and numbers, like k7m2pq."); return; } T.busy = 1; cb.status("Looking for the team…");
			sig("info", { code: code }).then(function (r) {
				T.busy = 0; if (!r.ok) { cb.status(r.body.error && !/room/i.test(r.body.error) ? r.body.error : "There is no team with that code. Ask for a new one."); return; } var mk = r.body.room && r.body.room.map; if (mk !== MARK) { cb.status(/^rockrumble-/.test(mk || "") ? "You two have different versions of the game. Reload the page on both devices." : "That code is for another game."); return; }
				var peer = rand(12, ABC), K = link(r.body.host), me, t0 = Date.now(); me = R = T.room = { code: code, peer: peer, host: false, seat: -1, cards: [], aims: [], link: K, pick: pick(), on: 0 }; wire(K, K.pc.createDataChannel("r", { ordered: true })); cb.status("Connecting…");
				K.pc.createOffer().then(function (o) { return K.pc.setLocalDescription(o); }).then(function () { return gathered(K.pc); }).then(function () { return sig("send", { code: code, from: peer, to: r.body.host, kind: "offer", sdp: K.pc.localDescription.sdp, name: cb.hello().name }); }).then(function (s) { if (!s.ok) throw new Error("send"); ask(); }).catch(function () { if (R === me) end("Could not start the connection. Try again."); });
				function ask() { if (R !== me || K.open) return; if (Date.now() - t0 > 30000) { end("No answer from the team. Is their game still open?"); return; } sig("recv", { code: code, peer: peer }).then(function (q) { if (R !== me) return; var got = 0; if (q.ok) { if (q.body.alive === false) { end("That team has gone."); return; } (q.body.msgs || []).forEach(function (m) { if (m.from !== K.peer || got) return; if (m.kind === "bye") { got = 1; end("That team is full: " + L.TEAM + " players."); } else if (m.kind === "answer") { got = 1; K.pc.setRemoteDescription({ type: "answer", sdp: m.sdp }).catch(function () { if (R === me) end("Could not start the connection. Try again."); }); setTimeout(function () { if (R === me && !K.open) gone(K); }, 15000); } }); } if (!got) setTimeout(ask, 1000); }); }
			});
		};
		T.leave = function () { if (R && !R.host) send(R.link, { t: "bye" }); var r = R; if (r && !r.host) { R = T.room = null; setTimeout(drop, 200, r.link); } else end(null); };
		T.me = function () { if (!R) return; var c = cb.clean(cb.hello()); if (R.host) { if (!R.on) R.cards[0] = c; lobby(); } else send(R.link, { t: "me", card: c }); };
		T.pick = function (p) { if (R && R.host) { R.pick = pick(p); lobby(); } };
		T.start = function (shape) { if (!R || !R.host || R.on) return; R.on = 0; lobby(); if (R.cards.length < 2) return; R.on = 1; R.aims = R.cards.map(function () { return 31; }); var o = { t: "start", seed: rand(12, "abcdefghijklmnopqrstuvwxyz0123456789"), shape: shape, pick: R.pick, cards: R.cards }; R.links.forEach(function (K) { if (K.card) { o.seat = K.seat; send(K, o); } }); cb.start({ mode: R.pick.mode, lv: R.pick.lv, shape: shape, seed: o.seed, cards: R.cards.slice(), seat: 0 }); };
		T.turn = function (c, k) { all(k == null ? { t: "b", c: c } : { t: "b", c: c, k: k }); };
		T.aim = function (c) { if (R && !R.host) send(R.link, { t: "a", c: c }); };
		T.hold = function (on) { all({ t: "p", on: on ? 1 : 0 }); };
		T.back = function () { if (!R || !R.host) return; R.on = 0; all({ t: "back" }); lobby(); };
		window.addEventListener("pagehide", function () { if (R) T.leave(); });
		return T;
	}
	window.MESRockNet = { make: make, parse: parse };
})();
