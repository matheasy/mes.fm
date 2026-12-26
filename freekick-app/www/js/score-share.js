/* MESScoreShare: the "Share my score" window of the games (window.MESScoreShare; also require()-able in node for tests).

   A game calls  MESScoreShare.open({
     game: "blocks",                       slug: used in the permlink, the file name and the metadata
     name: "MES Falling Blocks", accent: "#6d28d9", icon: "/img/blocks-logo.png",
     url: "https://mes.fm/blocks?mode=s&seed=abc",   the link others open (same seed / level when the game has one)
     title: "0:48.23", sub: "Sprint, 40 lines", stats: [["Pieces", "101"], ...up to 6],
     text: "I cleared 40 lines in 0:48.23 in MES Falling Blocks!",    "Can you do better?" and the link are added
     tag: "fallingblocks",
     board: {w: 10, h: 20, draw: function (ctx) {}}   optional: the final board, drawn in its own units and scaled into the picture
   })
   and puts MESScoreShare.label() on its one button beside the result.

   The window shows the picture (1200 x 675 JPEG), an editable text and what to do with it:
   - Post on Hive as a short post: a comment under the newest container post of PeakD Snaps (@peak.snaps), InLeo Threads (@leothreads)
     or Ecency Waves (@ecency.waves), the way those sites and games such as Holo Goal do it. The picture goes to images.hive.blog,
     which wants a signature of the picture's hash by the posting key (Keychain requestSignBuffer), then requestPost sends the comment.
     Login, picture and post are each approved by the player in Keychain / HiveAuth (MESHive, main_js/hive.js). Nothing is ever posted
     without the click on "Post on Hive". Without main_js/hive.js on the page the Hive part is left out.
   - Copy text, Save picture, and the phone's share sheet.
   The window sits inside the element that fills the window / screen, so it also shows in Fill window and Full screen.

   On localhost / with ?mock=1 nothing is uploaded or posted: a stand-in Keychain answers and the finished operation is shown instead
   (also in MESScoreShare.debug.last). The phone apps also run on "localhost", so there it is only ?mock=1. */
(function (root) {
	"use strict";
	var APP = "mes.fm/1", IMG_HOST = "https://images.hive.blog", W = 1200, H = 675, MAX_TEXT = 1000;

	/* ---------- the pure parts (tests: node tool_apps_src/score-share-tests.js) ---------- */
	var DEST = {
		snaps: { name: "Snaps", site: "PeakD", account: "peak.snaps", re: /^snap-container-\d+$/, tag: "snaps",
			link: function (a, p) { return "https://peakd.com/@" + a + "/" + p; } },
		threads: { name: "Threads", site: "InLeo", account: "leothreads", re: /^leothread-[a-z0-9-]+$/, tag: "leofinance",
			link: function (a, p) { return "https://inleo.io/threads/view/" + a + "/" + p; } },
		waves: { name: "Waves", site: "Ecency", account: "ecency.waves", re: /^waves-[a-z0-9]+$/, tag: "waves",
			link: function (a, p) { return "https://ecency.com/@" + a + "/" + p; } }
	};
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function slug(s) { return String(s || "game").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "game"; }
	/** like holo-goal-mxtq7g6h: the game + the time in base 36, so it is new every time and only a-z 0-9 - */
	function permlink(game, now) { return "mes-" + slug(game) + "-" + Math.floor(now == null ? Date.now() : now).toString(36); }
	function tagList(list) {
		var out = [];
		list.forEach(function (t) { t = String(t || "").toLowerCase().replace(/[^a-z0-9-]/g, ""); if (/^[a-z][a-z0-9-]{0,23}$/.test(t) && out.indexOf(t) < 0) out.push(t); });
		return out;
	}
	function tagsFor(o) { return tagList([o.tag || slug(o.game).replace(/-/g, ""), "mesfm", "hivegaming"]); }
	function defaultText(o) { return String(o.text || "").trim() + " Can you do better?\n" + o.url; }
	function bodyFor(o, text, image) {
		return (image ? "![" + (o.name || "Result").replace(/[\[\]]/g, "") + " result](" + image + ")\n\n" : "") + String(text || "").trim() + "\n\n" + tagsFor(o).map(function (t) { return "#" + t; }).join(" ");
	}
	function metaFor(o, dest, text, image) {
		var links = String(text || "").match(/https?:\/\/[^\s<>()"']+/g) || [], m = { app: APP, format: "markdown", tags: tagList([DEST[dest].tag].concat(tagsFor(o))) };
		if (image) m.image = [image];
		if (links.length) m.links = links.slice(0, 5);
		m.mesfm = { type: "game_share", game: slug(o.game) };
		return m;
	}
	/** the comment operation the wallet broadcasts (Keychain builds the same one from requestPost's arguments) */
	function commentOp(a) {
		return ["comment", { parent_author: a.container.author, parent_permlink: a.container.permlink, author: a.author, permlink: a.permlink, title: "", body: a.body, json_metadata: JSON.stringify(a.meta) }];
	}
	/** newest container that still pays out, from a bridge.get_account_posts answer */
	function pickContainer(dest, posts) {
		var d = DEST[dest], best = null;
		(posts || []).forEach(function (p) {
			if (!p || p.author !== d.account || p.parent_author || (p.depth || 0) !== 0 || p.is_paidout || !d.re.test(p.permlink)) return;
			if (!best || String(p.created) > String(best.created)) best = p;
		});
		return best ? { author: best.author, permlink: best.permlink, created: best.created } : null;
	}
	function findContainer(dest, call) {
		return call("bridge.get_account_posts", { sort: "posts", account: DEST[dest].account, limit: 5 }).then(function (r) {
			var c = pickContainer(dest, r);
			if (!c) throw new Error("No open " + DEST[dest].name + " container was found on Hive right now. Try again later or pick another place.");
			return c;
		});
	}
	/** what the posting key signs for images.hive.blog/cs/<account>/<signature>: "ImageSigningChallenge" + sha256(file), as the
	    Buffer JSON that Keychain (extension and phone app) turns back into bytes. The older route signs the whole file, which is
	    over Keychain 4's 256 KB request limit once a picture is written as a list of numbers. */
	function signMessage(hash) {
		var pre = "ImageSigningChallenge", a = [], i;
		for (i = 0; i < pre.length; i++) a.push(pre.charCodeAt(i));
		for (i = 0; i < hash.length; i++) a.push(hash[i]);
		return JSON.stringify({ type: "Buffer", data: a });
	}
	function uploadUrl(account, sig) { return IMG_HOST + "/cs/" + encodeURIComponent(account) + "/" + encodeURIComponent(sig); }
	function okImage(u) { return /^https:\/\/images\.hive\.blog\/[A-Za-z0-9]+\/[^\s()<>"']+$/.test(u || ""); }
	function uploadError(name) {
		return {
			invalid_signature: "the picture host did not accept the signature",
			qouta_exceeded: "this account has uploaded too many pictures lately", quota_exceeded: "this account has uploaded too many pictures lately",
			deplorable: "the picture host wants a higher account reputation", blacklisted: "the picture host blocks this account",
			payload_too_large: "the picture is too big", no_such_account: "the picture host does not know this account"
		}[name] || (name ? "the picture host answered \"" + name + "\"" : "the picture host did not answer");
	}

	/* ---------- the picture ---------- */
	function shade(hex, k) {
		var m = /^#?([0-9a-f]{6})$/i.exec(hex || ""), n = parseInt(m ? m[1] : "1d4ed8", 16);
		return "rgb(" + [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); }).join(",") + ")";
	}
	function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
	var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
	function wrapLines(measure, text, max) {
		var out = [], line = "";
		String(text).split(/\s+/).forEach(function (w) { var t = line ? line + " " + w : w; if (line && measure(t) > max) { out.push(line); line = w; } else line = t; });
		if (line) out.push(line);
		return out;
	}
	/** biggest size at which the text fits in `lines` lines */
	function fit(c, text, max, from, to, lines, weight) {
		for (var s = from; ; s -= 2) {
			c.font = (weight || 800) + " " + s + "px " + FONT;
			var l = wrapLines(function (t) { return c.measureText(t).width; }, text, max);
			if (s <= to || (l.length <= lines && l.every(function (t) { return c.measureText(t).width <= max; }))) return { size: s, lines: l.slice(0, lines) };
		}
	}
	function drawCard(cv, o, icon, noBoard) {
		cv.width = W; cv.height = H;
		var c = cv.getContext("2d"), g = c.createLinearGradient(0, 0, W, H), P = 56, b = noBoard ? null : o.board, right = W - P;
		g.addColorStop(0, shade(o.accent, -0.42)); g.addColorStop(0.6, shade(o.accent, -0.68)); g.addColorStop(1, "#0d1016");
		c.fillStyle = g; c.fillRect(0, 0, W, H);
		c.globalAlpha = 0.07; c.fillStyle = "#fff"; c.beginPath(); c.arc(120, -60, 340, 0, 7); c.fill(); c.beginPath(); c.arc(420, H + 160, 300, 0, 7); c.fill(); c.globalAlpha = 1;
		if (b && b.w > 0 && b.h > 0) {
			var k = Math.min(600 / b.w, (H - 2 * P) / b.h), bw = b.w * k, bh = b.h * k, bx = W - P - bw, by = (H - bh) / 2;
			c.save(); c.shadowColor = "rgba(0,0,0,.55)"; c.shadowBlur = 34; c.shadowOffsetY = 10; c.fillStyle = "#0b0e14"; rr(c, bx - 10, by - 10, bw + 20, bh + 20, 18); c.fill(); c.restore();
			c.save(); rr(c, bx, by, bw, bh, 10); c.clip(); c.translate(bx, by); c.scale(k, k); b.draw(c); c.restore();
			c.lineWidth = 2; c.strokeStyle = "rgba(255,255,255,.22)"; rr(c, bx - 10, by - 10, bw + 20, bh + 20, 18); c.stroke();
			right = bx - 10 - 44;
		}
		var w = right - P, x = P, y = P;
		c.textBaseline = "alphabetic"; c.textAlign = "left";
		if (icon) { c.save(); rr(c, x, y, 84, 84, 18); c.clip(); c.drawImage(icon, x, y, 84, 84); c.restore(); }
		var nx = icon ? x + 104 : x, nm = fit(c, o.name, right - nx, 40, 20, 1, 700);
		c.fillStyle = "#fff"; c.fillText(nm.lines[0], nx, y + 42 + nm.size * 0.36);
		y += 84;
		var foot = H - P, st = (o.stats || []).slice(0, 6), cols = w > 520 ? 3 : 2, rows = Math.ceil(st.length / cols), sh = 74, stTop = foot - 92 - rows * (sh + 12);
		var hd, sub = o.sub ? fit(c, o.sub, w, 32, 20, 2, 600) : null;
		var big = 104, block; do { hd = fit(c, o.title, w, big, 30, 2, 800); block = hd.lines.length * hd.size * 1.06 + (sub ? sub.lines.length * sub.size * 1.3 + 10 : 0); big -= 8; } while (big > 40 && block > stTop - y - 34);   // a long line under the title: a smaller title, not an overlap
		var ty = y + Math.max(8, (stTop - y - block) / 2);
		c.font = "800 " + hd.size + "px " + FONT; c.fillStyle = "#fff";
		hd.lines.forEach(function (l) { ty += hd.size * 1.06; c.fillText(l, x, ty - hd.size * 0.18); });
		if (sub) { c.font = "600 " + sub.size + "px " + FONT; c.fillStyle = "rgba(255,255,255,.82)"; ty += 10; sub.lines.forEach(function (l) { ty += sub.size * 1.3; c.fillText(l, x, ty - sub.size * 0.3); }); }
		var cw = (w - 12 * (cols - 1)) / cols;
		st.forEach(function (s, i) {
			var sx = x + (i % cols) * (cw + 12), sy = stTop + Math.floor(i / cols) * (sh + 12);
			c.fillStyle = "rgba(255,255,255,.12)"; rr(c, sx, sy, cw, sh, 12); c.fill();
			c.fillStyle = "rgba(255,255,255,.78)"; var lf = fit(c, s[0], cw - 24, 20, 12, 1, 600); c.fillText(lf.lines[0], sx + 13, sy + 27);
			c.fillStyle = "#fff"; var vf = fit(c, s[1], cw - 24, 30, 14, 1, 800); c.fillText(vf.lines[0], sx + 13, sy + 60);
		});
		c.fillStyle = "#ffd43b"; var q = fit(c, "Can you do better?", w, 34, 20, 1, 800); c.fillText(q.lines[0], x, foot - 40);
		c.fillStyle = "#fff"; var u = fit(c, String(o.url).replace(/^https?:\/\//, "").replace(/\?.*$/, ""), w, 30, 18, 1, 700); c.fillText(u.lines[0], x, foot);
	}
	function loadIcon(src) {
		return new Promise(function (ok) {
			if (!src) return ok(null);
			var i = new Image(), t = setTimeout(function () { ok(null); }, 4000);
			i.onload = function () { clearTimeout(t); ok(i.naturalWidth ? i : null); }; i.onerror = function () { clearTimeout(t); ok(null); };
			i.src = src;
		});
	}
	function toBlob(cv) { return new Promise(function (ok, no) { try { cv.toBlob(function (b) { if (b) ok(b); else no(new Error("no picture")); }, "image/jpeg", 0.9); } catch (e) { no(e); } }); }
	/** the result picture as a JPEG blob */
	function picture(o) {
		return loadIcon(isNative() ? "img/logo.png" : o.icon).then(function (icon) {
			var cv = document.createElement("canvas");
			function go(noBoard) { drawCard(cv, o, icon, noBoard); return toBlob(cv); }
			/* a board that can't be drawn must not stop the sharing */
			return Promise.resolve().then(function () { return go(false); }).catch(function (e) { if (root.console) console.warn("score-share: board left out", e); return go(true); });
		});
	}
	function sha256(blob) { return blob.arrayBuffer().then(function (ab) { return root.crypto.subtle.digest("SHA-256", ab); }).then(function (h) { return new Uint8Array(h); }); }

	/* ---------- Hive: upload + post ---------- */
	/** env = {hive: MESHive, fetch, call}; both steps ask the wallet, so both can be refused by the player */
	function upload(env, account, blob, name) {
		return sha256(blob).then(function (h) {
			return env.hive.keychain().then(function (k) {
				if (!k) throw new Error("Hive Keychain is not installed in this browser.");
				return new Promise(function (ok, no) {
					k.requestSignBuffer(account, signMessage(h), "Posting", function (r) { if (r && r.success && typeof r.result === "string") ok(r.result); else no(env.hive.kcError(r)); }, null, "Upload the picture of your result");
				});
			});
		}).then(function (sig) {
			var fd = new FormData(); fd.append("file", blob, name);
			return env.fetch(uploadUrl(account, sig), { method: "POST", body: fd }).then(function (r) { return r.json(); }, function () { throw Object.assign(new Error(uploadError("")), { upload: true }); }).then(function (j) {
				if (j && okImage(j.url)) return j.url;
				throw Object.assign(new Error(uploadError(j && j.error && j.error.name)), { upload: true });
			});
		});
	}
	function send(env, a) {
		return env.hive.keychain().then(function (k) {
			if (!k) throw new Error("Hive Keychain is not installed in this browser.");
			var op = commentOp(a)[1];
			return new Promise(function (ok, no) {
				k.requestPost(op.author, op.title, op.body, op.parent_permlink, op.parent_author, op.json_metadata, op.permlink, "", function (r) { if (r && r.success) ok(op); else no(env.hive.kcError(r)); });
			});
		});
	}

	/* ---------- the window ---------- */
	var CSS = "#mes-ss.mes-ss{position:fixed!important;inset:0!important;z-index:2147483500!important;display:flex!important;align-items:center;justify-content:center;width:auto!important;max-width:none!important;height:auto!important;margin:0!important;padding:calc(env(safe-area-inset-top) + 10px) calc(env(safe-area-inset-right) + 10px) calc(env(safe-area-inset-bottom) + 10px) calc(env(safe-area-inset-left) + 10px)!important;box-sizing:border-box;background:rgba(0,0,0,.62)!important;font:16px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:left;--si:#1e2733;--ss:#545d69;--sc:#fff;--sl:#cfd6de;--sb:#eef2f6;--sg:#1864ab;--sgt:#fff;--sbad:#b42318;--sok:#1b7a34;user-select:text;-webkit-user-select:text;letter-spacing:normal;text-transform:none}" +
		"html body.dark-mode #mes-ss.mes-ss{--si:#eceff3;--ss:#b6bec9;--sc:#22262c;--sl:#47505b;--sb:#313840;--sg:#8ec5ff;--sgt:#0c1a29;--sbad:#ff9a94;--sok:#7ee08f}" +
		"#mes-ss *{box-sizing:border-box}#mes-ss .ss-box{background:var(--sc);color:var(--si);border-radius:16px;width:min(100%,560px);max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:16px 18px;box-shadow:0 14px 50px rgba(0,0,0,.45);outline:none}" +
		"#mes-ss .ss-box div,#mes-ss .ss-box p,#mes-ss .ss-box span,#mes-ss .ss-box b,#mes-ss .ss-box label,#mes-ss .ss-box fieldset,#mes-ss .ss-box small,#mes-ss .ss-box h2,#mes-ss .ss-box h3{color:inherit;background:none}" +
		"#mes-ss .ss-top{display:flex;align-items:center;gap:10px;margin:0 0 10px}#mes-ss h2{font-size:1.2em;line-height:1.25;font-weight:700;margin:0;padding:0;flex:1;text-align:left;border:0}#mes-ss h3{font-size:1em;font-weight:700;margin:14px 0 6px;padding:0;text-align:left;border:0}" +
		"#mes-ss .ss-x{width:44px;height:44px;flex:none;font-size:18px;padding:0}#mes-ss .ss-pic{display:block;width:100%;height:auto;aspect-ratio:16/9;border-radius:10px;background:#11151b;margin:0}" +
		"#mes-ss textarea,#mes-ss input[type=text]{width:100%;font:inherit;font-size:16px;color:var(--si);background:var(--sb);border:1px solid var(--sl);border-radius:10px;padding:9px 11px;margin:0;height:auto;box-shadow:none}#mes-ss textarea{min-height:96px;resize:vertical;display:block}" +
		"#mes-ss button{font:inherit;font-weight:600;color:var(--si);background:var(--sb);border:1px solid var(--sl);border-radius:10px;padding:8px 14px;min-height:44px;cursor:pointer;margin:0;width:auto}#mes-ss button.ss-go{background:var(--sg);border-color:var(--sg);color:var(--sgt);font-weight:700}#mes-ss button:disabled{opacity:.55;cursor:default}#mes-ss button.ss-x{padding:0}" +
		"#mes-ss button:focus-visible,#mes-ss textarea:focus-visible,#mes-ss input:focus-visible,#mes-ss a:focus-visible{outline:3px solid #f59f00;outline-offset:2px}" +
		"#mes-ss .ss-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 0}#mes-ss .ss-row input[type=text]{flex:1 1 10em;width:auto;min-width:0}#mes-ss .ss-box .ss-sub{color:var(--ss);font-size:.88em;margin:6px 0 0;line-height:1.4}" +
		"#mes-ss fieldset{border:0;margin:0;padding:0;min-width:0;display:flex;flex-wrap:wrap;gap:8px}#mes-ss .ss-dest{display:flex;align-items:center;gap:7px;border:1px solid var(--sl);border-radius:10px;padding:6px 12px;min-height:44px;cursor:pointer;margin:0;font-weight:600}#mes-ss .ss-dest:has(input:checked){border-color:var(--sg);box-shadow:inset 0 0 0 1px var(--sg)}#mes-ss .ss-box .ss-dest small{font-weight:400;font-size:.85em;color:var(--ss)}" +
		"#mes-ss input[type=radio],#mes-ss input[type=checkbox]{width:18px;height:18px;margin:0;flex:none;accent-color:var(--sg)}#mes-ss .ss-chk{display:flex;align-items:center;gap:8px;min-height:40px;cursor:pointer;margin:4px 0 0}" +
		"#mes-ss .ss-box .ss-msg{margin:8px 0 0;font-weight:600}#mes-ss .ss-msg:empty{display:none}#mes-ss .ss-box .ss-msg.is-bad{color:var(--sbad)}#mes-ss .ss-box .ss-msg.is-ok{color:var(--sok)}#mes-ss a{color:var(--sg);text-decoration:underline}#mes-ss .ss-box .mh-help{font-size:.88em;color:var(--ss);margin:8px 0 0}#mes-ss pre{white-space:pre-wrap;word-break:break-word;font:12px/1.4 ui-monospace,Menlo,monospace;color:var(--si);background:var(--sb);border:1px solid var(--sl);border-radius:8px;padding:8px;margin:8px 0 0;max-height:220px;overflow:auto}#mes-ss hr{border:0;border-top:1px solid var(--sl);margin:14px 0 0}" +
		"@media (max-height:520px) and (orientation:landscape){#mes-ss .ss-box{width:min(100%,900px);padding:10px 14px}#mes-ss .ss-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}#mes-ss .ss-cols h3:first-child{margin-top:0}}";

	function isNative() { var C = root.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); }
	function isMock() { var l = root.location; return !!l && (/[?&]mock=1/.test(l.search) || (!isNative() && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(l.hostname))); }
	function hasHive() { return !!root.MESHive; }
	function label() { return "📣 Share my score" + (hasHive() ? " on Hive" : ""); }

	/* the test copy: a wallet and a picture host that answer like the real ones and send nothing */
	function mockEnv() {
		var H0 = root.MESHive, kc = root.MESScoreShareMock || {
			requestSignBuffer: function (a, m, k, cb) { setTimeout(function () { cb({ success: true, result: "20" + new Array(129).join("a"), data: { username: a } }); }, 150); },
			requestPost: function () { var cb = arguments[arguments.length - 1]; setTimeout(function () { cb({ success: true, result: { id: "test" } }); }, 150); }
		};
		return { mock: true, call: H0.call, hive: { keychain: function () { return Promise.resolve(kc); }, kcError: H0.kcError },
			fetch: function (u, opt) { api.debug.uploadUrl = u; var f = opt.body.get("file"); return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ url: IMG_HOST + "/DQmTestCopyOnly/" + f.name }); } }); } };
	}
	function realEnv() { return { hive: root.MESHive, call: root.MESHive.call, fetch: root.fetch.bind(root) }; }

	var cur = null, mockUser = null;
	function read(k, d) { try { return root.localStorage.getItem(k) || d; } catch (e) { return d; } }
	function write(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* private window */ } }
	function hostEl() {
		var fs = document.fullscreenElement || document.webkitFullscreenElement;
		if (fs && fs !== document.documentElement && !/^(CANVAS|VIDEO|IFRAME)$/.test(fs.tagName)) return fs;
		var all = document.querySelectorAll(".mes-pfill"); return all.length ? all[all.length - 1] : document.body;
	}
	function close() {
		if (!cur) return;
		var c = cur; cur = null;
		if (c.src) URL.revokeObjectURL(c.src);
		document.removeEventListener("fullscreenchange", c.fs);
		c.el.remove();
		if (c.back && document.contains(c.back)) try { c.back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
	}

	function open(o) {
		close();
		if (!document.getElementById("mes-ss-css")) { var s = document.createElement("style"); s.id = "mes-ss-css"; s.textContent = CSS; document.head.appendChild(s); }
		var mock = isMock(), hive = hasHive(), env = hive ? (mock ? mockEnv() : realEnv()) : null, dest = DEST[read("mes-share-score:dest", "snaps")] ? read("mes-share-score:dest", "snaps") : "snaps";
		var fname = "mes-" + slug(o.game) + "-result.jpg", native = isNative(), blob = null, uploaded = "", busy = false, posted = false, noPicOffer = false;
		var el = document.createElement("div"); el.id = "mes-ss"; el.className = "mes-ss";
		el.innerHTML = '<div class="ss-box" role="dialog" aria-modal="true" aria-labelledby="ss-t" tabindex="-1"><div class="ss-top"><h2 id="ss-t">Share my score</h2><button type="button" class="ss-x" data-s="close" aria-label="Close">✕</button></div>' +
			'<div class="ss-cols"><div><img class="ss-pic" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="' + esc("Picture of the result: " + o.title + (o.sub ? ", " + o.sub : "")) + '"><h3><label for="ss-text">Your text</label></h3><textarea id="ss-text" maxlength="' + MAX_TEXT + '"></textarea></div><div>' +
			(hive ? '<h3 id="ss-wh">Post it on Hive</h3><fieldset aria-labelledby="ss-wh">' + Object.keys(DEST).map(function (k) { return '<label class="ss-dest"><input type="radio" name="ss-dest" value="' + k + '"' + (k === dest ? " checked" : "") + "><span>" + DEST[k].name + " <small>" + DEST[k].site + "</small></span></label>"; }).join("") + "</fieldset>" +
				'<label class="ss-chk"><input type="checkbox" id="ss-pic" checked><span>With the picture</span></label><div id="ss-who"></div>' +
				'<p class="ss-msg" id="ss-msg" role="status" aria-live="polite"></p><div id="ss-op"></div>' +
				'<p class="ss-sub">A short public post from your own Hive account. Nothing is sent until you press the button and approve it in Keychain: once for the picture, once for the post.</p><hr>' : "") +
			"<h3>" + (hive ? "Or without Hive" : "Share it") + '</h3><div class="ss-row"><button type="button" data-s="copy">Copy text</button><button type="button" data-s="save">Save picture</button><button type="button" data-s="share">Share…</button></div><p class="ss-msg" id="ss-msg2" role="status" aria-live="polite"></p></div></div></div>';
		var q = function (s) { return el.querySelector(s); }, ta = q("textarea"), img = q(".ss-pic"), box = q(".ss-box");
		ta.value = defaultText(o);
		if (native && !root.MESAppSave) { q('[data-s="save"]').hidden = true; q('[data-s="save"]').style.display = "none"; img.style.webkitTouchCallout = "none"; }
		if (!(native && root.MESAppSave) && !navigator.share) q('[data-s="share"]').style.display = "none";
		if (native && root.MESAppSave) { q('[data-s="save"]').textContent = "Save or share picture"; q('[data-s="share"]').style.display = "none"; }
		cur = { el: el, back: document.activeElement, src: "", fs: function () { if (cur && cur.el === el) { var h = hostEl(); if (el.parentNode !== h) h.appendChild(el); } } };
		hostEl().appendChild(el);
		document.addEventListener("fullscreenchange", cur.fs);
		box.focus({ preventScroll: true });

		var pic = picture(o).then(function (b) { blob = b; if (cur && cur.el === el) { cur.src = URL.createObjectURL(b); img.src = cur.src; } return b; });
		pic.catch(function () { img.style.display = "none"; if (hive) { q("#ss-pic").checked = false; q("#ss-pic").disabled = true; } q('[data-s="save"]').disabled = true; });

		function msg(t, cls, html) { var m = q("#ss-msg"); if (!m) return; m.className = "ss-msg" + (cls ? " is-" + cls : ""); if (html) m.innerHTML = t; else m.textContent = t; if (t && m.scrollIntoView) m.scrollIntoView({ block: "nearest" }); }
		function msg2(t, bad) { var m = q("#ss-msg2"); m.className = "ss-msg" + (bad ? " is-bad" : " is-ok"); m.textContent = t; }
		function me() { if (!hive) return ""; if (mock) return mockUser || ""; var u = root.MESHive.user(); return u ? u.name : ""; }
		function who(change) {
			var w = q("#ss-who"); if (!w) return;
			var u = me();
			if (posted) { w.innerHTML = ""; return; }
			if (u && !change) {
				w.innerHTML = '<div class="ss-row"><button type="button" class="ss-go" data-s="post">⬢ ' + (noPicOffer ? "Post without the picture" : "Post on Hive") + '</button><span>as <b>@' + esc(u) + '</b></span><button type="button" data-s="other">Other account</button></div>';
				return;
			}
			w.innerHTML = '<div class="ss-row"><input type="text" id="ss-user" placeholder="Your Hive name" aria-label="Your Hive name" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="17"><button type="button" class="ss-go" data-s="login">Log in</button></div>' + (root.MESHive.hasKeychain() || mock ? "" : root.MESHive.helpHtml());
			if (change) q("#ss-user").focus();
		}
		function setBusy(b) { busy = b; [].forEach.call(el.querySelectorAll('[data-s="post"],[data-s="login"],[data-s="other"],[name="ss-dest"],#ss-pic'), function (x) { x.disabled = b; }); ta.readOnly = b; if (!el.contains(document.activeElement) || document.activeElement.disabled) box.focus({ preventScroll: true }); }
		/* the HiveAuth window of hive.js is added to the page itself, which a full-screen game hides */
		function leaveFs() { if (!root.hive_keychain && !mock && document.fullscreenElement && document.exitFullscreen) return document.exitFullscreen().catch(function () {}); return Promise.resolve(); }
		function login() {
			var n = q("#ss-user").value.trim().replace(/^@/, "").toLowerCase();
			if (busy) return;
			if (!root.MESHive.validName(n)) { msg("Type your Hive name first, without the @.", "bad"); return; }
			setBusy(true); msg("Approve the login in Keychain…");
			(mock ? Promise.resolve().then(function () { mockUser = n; }) : leaveFs().then(function () { return root.MESHive.login(n); })).then(function () { setBusy(false); msg(""); who(); var b = q('[data-s="post"]'); if (b) b.focus(); }, function (e) { setBusy(false); msg("Not logged in: " + e.message, "bad"); });
		}
		function post() {
			var u = me(), text = ta.value.trim(), withPic = q("#ss-pic").checked && !noPicOffer;
			if (busy || posted) return;
			if (!u) { who(); return; }
			if (!text) { msg("Write a few words first.", "bad"); ta.focus(); return; }
			setBusy(true); msg("Looking for the newest " + DEST[dest].name + " post…");
			var container, step = "find";
			leaveFs().then(function () { return findContainer(dest, env.call); }).then(function (c) {
				container = c;
				if (!withPic) return "";
				if (uploaded && uploaded.u === u) return uploaded.url;
				step = "pic";
				return pic.then(function (b) { msg("Approve the picture in Keychain…"); return upload(env, u, b, fname); }).then(function (url) { uploaded = { u: u, url: url }; return url; });
			}).then(function (url) {
				if (!cur || cur.el !== el) throw new Error("cancelled");   // the window was closed meanwhile: don't ask for the post
				step = "post"; msg("Approve the post in Keychain…");
				return send(env, { container: container, author: u, permlink: permlink(o.game), body: bodyFor(o, text, url), meta: metaFor(o, dest, text, url) });
			}).then(function (op) {
				posted = true; who(); setBusy(false); api.debug.last = op;
				[].forEach.call(el.querySelectorAll('[name="ss-dest"],#ss-pic'), function (x) { x.disabled = true; });
				if (mock) { msg("Test copy: nothing was posted. This is the operation:", "ok"); var p = document.createElement("pre"); p.tabIndex = 0; p.textContent = JSON.stringify(["comment", op], null, 1); q("#ss-op").appendChild(p); }
				else msg('Posted! <a href="' + esc(DEST[dest].link(u, op.permlink)) + '" target="_blank" rel="noopener">See it on ' + DEST[dest].site + "</a> (it can take a few seconds to appear).", "ok", true);
			}).catch(function (e) {
				setBusy(false);
				var m = (e && e.message) || "cancelled";
				if (step === "pic") { noPicOffer = true; q("#ss-pic").checked = false; msg("Nothing was posted. The picture was not uploaded: " + m + (/[.!?]$/.test(m) ? "" : ".") + " You can post without it, or tick \"With the picture\" to try again.", "bad"); }
				else msg((step === "find" ? "" : "Not posted: ") + m, "bad");
				who();
			});
		}
		function copyText() {
			var t = ta.value;
			function old() { ta.focus(); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* no */ } msg2(ok ? "Copied." : "Select the text above and copy it.", !ok); }
			if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { msg2("Copied."); }, old); else old();
		}
		function savePic() {
			if (!blob) { msg2("The picture is not ready yet, try again in a moment.", true); return; }
			if (native && root.MESAppSave) { root.MESAppSave(blob, fname); return; }
			var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = fname; el.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
			msg2("Saved as " + fname + ".");
		}
		function share() {
			var d = { text: ta.value }, f = null;
			try { if (blob) f = new File([blob], fname, { type: "image/jpeg" }); } catch (e) { /* old browser */ }
			if (f && navigator.canShare && navigator.canShare({ files: [f] })) d.files = [f];
			navigator.share(d).catch(function (e) { if (e && e.name !== "AbortError") msg2("The share menu did not open: " + e.message, true); });
		}
		el.addEventListener("click", function (e) {
			e.stopPropagation();
			if (e.target === el) { if (!busy) close(); return; }
			var b = e.target.closest("[data-s]"); if (!b) return;
			var s = b.getAttribute("data-s");
			if (s === "close") close(); else if (s === "post") post(); else if (s === "login") login(); else if (s === "other") who(true);
			else if (s === "copy") copyText(); else if (s === "save") savePic(); else if (s === "share") share();
		});
		el.addEventListener("change", function (e) {
			e.stopPropagation();
			if (e.target.name === "ss-dest") { dest = e.target.value; write("mes-share-score:dest", dest); }
			else if (e.target.id === "ss-pic") { noPicOffer = false; who(); }
		});
		/* the games listen for keys, touches and the wheel on the window or on the element around this one: keep ours to ourselves */
		["keyup", "keypress", "input", "wheel", "pointerdown", "pointermove", "pointerup", "mousedown", "mousemove", "mouseup", "touchstart", "touchmove", "touchend", "contextmenu", "dblclick", "selectstart"].forEach(function (t) { el.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true }); });
		el.addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.key === "Escape") { e.preventDefault(); if (!busy) close(); return; }
			if (e.key === "Enter" && e.target.id === "ss-user") { e.preventDefault(); login(); return; }
			if (e.key !== "Tab") return;
			var f = [].filter.call(box.querySelectorAll("button,textarea,input,a[href]"), function (x) { return !x.disabled && x.offsetParent !== null; });
			if (!f.length) return;
			if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box)) { e.preventDefault(); f[f.length - 1].focus(); }
			else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
		});
		who();
		return el;
	}

	var api = { open: open, close: close, label: label, picture: picture, drawCard: drawCard, DEST: DEST,
		permlink: permlink, tagsFor: tagsFor, defaultText: defaultText, bodyFor: bodyFor, metaFor: metaFor, commentOp: commentOp,
		pickContainer: pickContainer, findContainer: findContainer, signMessage: signMessage, uploadUrl: uploadUrl, okImage: okImage, uploadError: uploadError,
		upload: upload, send: send, wrapLines: wrapLines, debug: { last: null, uploadUrl: "" } };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESScoreShare = api;
})(typeof window !== "undefined" ? window : globalThis);
