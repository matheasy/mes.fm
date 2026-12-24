/* MES voice input: a microphone button for any text box, so people can speak instead of typing (on a phone the keyboard stays shut).
 * Uses the browser's own speech recognition (Web Speech API: Chrome, Edge, Safari, Samsung Internet). Nothing is sent to mes.fm;
 * the browser itself may send the sound to its maker's speech service (Google / Apple / Microsoft), as the bubble says while listening.
 * Never listens without a press, stops by itself after a silence, when the page is hidden, when something is typed, and after 10 minutes.
 *
 * Easiest: an attribute. site-search.js loads this file on any page that has one (also for boxes a script adds later):
 *   data-mes-mic="text"    a box for sentences: what is said goes in at the cursor (or the end), keeps listening through pauses
 *   data-mes-mic="fill"    a search box that filters as you type: replaces what is in it
 *   data-mes-mic="enter"   a box that needs Enter: replaces what is in it, then presses Enter / sends the form (the default)
 *   data-mes-mic-at="css"  put the button after this element (looked for beside the box first, then on the page)
 *   data-mes-mic-look="icon"  a square button without the word "Speak" (one-line boxes always have that)
 *   data-mes-mic-lang="css"  take the language from this <select> (value = a language code)
 * From code: MESVoiceIn.add(input, {mode, at, after, langFrom, lang, clean(text), onInterim(text), onFinal(text), title, className, style})
 *   -> the button, or null. mode defaults to "enter"; with onFinal no Enter is pressed. MESVoiceIn.supported() -> true / false.
 * Where speech cannot work (Firefox has none; Brave has the button's API but no speech service behind it) a "text" box still gets a
 * greyed button that says so and what to do instead; the other boxes get no button. The phone apps get none.
 */
(function (root) {
	"use strict";

	/* ---------- pure parts (tool_apps_src/voice-input-tests.js) ---------- */
	/* Results of one listening round -> its text. Android repeats itself: "hello", "hello how", "hello how are" as separate finals. */
	function collect(list, android) {
		var out = [];
		list.forEach(function (t) {
			t = String(t || "").trim(); if (!t) return;
			var last = out[out.length - 1];
			if (android && last && (t.toLowerCase().indexOf(last.toLowerCase()) === 0)) out[out.length - 1] = t; else out.push(t);
		});
		return out.join(" ").replace(/\s+/g, " ");
	}
	function joinRounds(a, b) { return a && b ? a + " " + b : a || b; }
	/* numbers for the "type it in words" boxes: "12 %" -> "12%", "5 000" -> "5000" */
	function tidy(t) { return String(t || "").replace(/\s+/g, " ").replace(/(\d)\s*%/g, "$1%").replace(/(\d) (?=\d{3}\b)/g, "$1").trim(); }
	var NOSPACE = /^(ja|zh|th|lo|km|my|yue|cmn)\b/i;
	/* What to put between `before` and `after`: spaces where words would run together, a capital at the start of a sentence, and
	   "new line" / "new paragraph" in English. */
	function fit(before, said, after, lang, multi) {
		var t = String(said || "").trim(); if (!t) return "";
		if (multi && /^en/i.test(lang || "en")) t = t.replace(/[\s,.]*\bnew paragraph\b[\s,.]*/gi, "\n\n").replace(/[\s,.]*\bnew ?line\b[\s,.]*/gi, "\n").replace(/\n([a-z])/g, function (m, c) { return "\n" + c.toUpperCase(); });
		if (multi && /(^|[.!?…]["')\]]?\s+|\n\s*)$/.test(before + (/[.!?…]["')\]]?$/.test(before) ? " " : "")) && /^\p{Ll}/u.test(t)) t = t.charAt(0).toUpperCase() + t.slice(1);
		if (NOSPACE.test(lang || "")) return t;
		if (before && !/[\s(\[{"'“‘«¿¡\/-]$/.test(before) && !/^[\s,.;:!?)\]}…]/.test(t)) t = " " + t;
		if (after && /^[\p{L}\p{N}(“‘"]/u.test(after) && !/\s$/.test(t)) t += " ";
		return t;
	}
	/* Which language to listen for. saved = the reader's own choice in the bubble ("" = automatic). */
	function pickLang(page, langs, mode, saved) {
		if (saved && mode === "text") return saved;
		langs = (langs || []).filter(Boolean); page = String(page || "").replace("_", "-");
		var base = page.slice(0, 2).toLowerCase();
		if (mode === "text" && (!base || base === "en") && langs[0]) return langs[0];   // people write their own notes in their own language
		for (var i = 0; i < langs.length; i++) if (langs[i].slice(0, 2).toLowerCase() === base && langs[i].length > 2) return langs[i];
		return page || langs[0] || "en-US";
	}
	var LANGS = "ar-SA bn-BD bg-BG ca-ES cs-CZ da-DK de-DE el-GR en-AU en-CA en-GB en-IN en-US es-AR es-ES es-MX es-US et-EE fa-IR fi-FI fil-PH fr-CA fr-FR he-IL hi-IN hr-HR hu-HU id-ID it-IT ja-JP ko-KR lt-LT lv-LV ms-MY nb-NO nl-NL pa-Guru-IN pl-PL pt-BR pt-PT ro-RO ru-RU sk-SK sl-SI sr-RS sv-SE sw-KE ta-IN te-IN th-TH tr-TR uk-UA ur-PK vi-VN yue-Hant-HK zh-CN zh-TW".split(" ");
	var PURE = { collect: collect, joinRounds: joinRounds, tidy: tidy, fit: fit, pickLang: pickLang, LANGS: LANGS };
	if (typeof module !== "undefined" && module.exports) { module.exports = PURE; return; }
	if (root.MESVoiceIn) return;

	var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
	var ANDROID = /Android/i.test(navigator.userAgent || "");
	var STR = {
		en: { start: "Speak instead of typing", speak: "Speak", stop: "Stop listening", stopb: "Stop", listen: "Listening… speak now", blocked: "The microphone is blocked. Allow it in the browser's address bar, then try again.", none: "Didn't catch that. Press the microphone and try again.", fail: "Voice typing didn't work in this browser. Try Chrome, Edge or Safari.", nomic: "No microphone was found on this device.", priv: "Your browser may send the sound to its speech service online. MES never gets it.", added: "Added.", undo: "Undo", undone: "Taken out again.", lang: "Language", auto: "Automatic", findlang: "Find a language",
			nobrave: "Voice typing can't work in Brave: Brave blocks the online speech service it needs. Open this page in Chrome, Edge or Safari, or use the microphone key of your phone's or computer's own keyboard.", noapi: "This browser has no voice typing. Open this page in Chrome, Edge or Safari, or use the microphone key of your phone's or computer's own keyboard." },
		es: { start: "Hablar en vez de escribir", speak: "Hablar", stop: "Dejar de escuchar", stopb: "Parar", listen: "Escuchando… habla ahora", blocked: "El micrófono está bloqueado. Permítelo en la barra de direcciones y vuelve a intentarlo.", none: "No te he entendido. Pulsa el micrófono y prueba otra vez.", fail: "El dictado no funciona en este navegador. Prueba Chrome, Edge o Safari.", priv: "Tu navegador puede enviar el sonido a su servicio de voz en línea. MES nunca lo recibe.", undo: "Deshacer", added: "Añadido." },
		pt: { start: "Falar em vez de digitar", speak: "Falar", stop: "Parar de ouvir", stopb: "Parar", listen: "Ouvindo… fale agora", blocked: "O microfone está bloqueado. Permita-o na barra de endereço e tente de novo.", none: "Não entendi. Toque no microfone e tente de novo.", fail: "O ditado não funciona neste navegador. Tente Chrome, Edge ou Safari.", priv: "O navegador pode enviar o som ao serviço de voz dele na internet. O MES nunca o recebe.", undo: "Desfazer", added: "Adicionado." },
		id: { start: "Bicara, tidak perlu mengetik", speak: "Bicara", stop: "Berhenti mendengarkan", stopb: "Berhenti", listen: "Mendengarkan… silakan bicara", blocked: "Mikrofon diblokir. Izinkan di bilah alamat, lalu coba lagi.", none: "Suara tidak terdengar jelas. Ketuk mikrofon dan coba lagi.", fail: "Dikte suara tidak berfungsi di browser ini. Coba Chrome, Edge, atau Safari.", priv: "Browser dapat mengirim suara ke layanan suaranya secara online. MES tidak pernah menerimanya.", undo: "Urungkan", added: "Ditambahkan." },
		fr: { start: "Parler au lieu de taper", speak: "Parler", stop: "Arrêter l'écoute", stopb: "Arrêter", listen: "J'écoute… parlez maintenant", blocked: "Le micro est bloqué. Autorisez-le dans la barre d'adresse, puis réessayez.", none: "Je n'ai pas compris. Cliquez sur le micro et réessayez.", fail: "La dictée ne fonctionne pas dans ce navigateur. Essayez Chrome, Edge ou Safari.", priv: "Votre navigateur peut envoyer le son à son service vocal en ligne. MES ne le reçoit jamais.", undo: "Annuler", added: "Ajouté." },
		de: { start: "Sprechen statt tippen", speak: "Sprechen", stop: "Zuhören beenden", stopb: "Stopp", listen: "Ich höre zu… jetzt sprechen", blocked: "Das Mikrofon ist blockiert. Erlauben Sie es in der Adressleiste und versuchen Sie es noch einmal.", none: "Das habe ich nicht verstanden. Klicken Sie auf das Mikrofon und versuchen Sie es noch einmal.", fail: "Spracheingabe funktioniert in diesem Browser nicht. Versuchen Sie Chrome, Edge oder Safari.", priv: "Ihr Browser kann den Ton an seinen Online-Sprachdienst senden. MES erhält ihn nie.", undo: "Rückgängig", added: "Eingefügt." }
	};
	var MIC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15zm6-3.6a1 1 0 0 0-2 0 4 4 0 0 1-8 0 1 1 0 0 0-2 0 6 6 0 0 0 5 5.9V20H8.5a1 1 0 0 0 0 2h7a1 1 0 0 0 0-2H13v-2.7a6 6 0 0 0 5-5.9z"/></svg>';

	/* "" = works, else why not: "app" (inside a phone app), "brave", "none" (no such feature) */
	function why() {
		if (root.Capacitor) return "app";
		if (root.navigator && root.navigator.brave) return "brave";
		return SR ? "" : "none";
	}
	function supported() { return !why(); }
	function pageLang() { return document.documentElement.getAttribute("lang") || ""; }
	function strs() { var s = STR[(pageLang() || navigator.language || "en").slice(0, 2).toLowerCase()] || STR.en, o = {}; for (var k in STR.en) o[k] = s[k] || STR.en[k]; return o; }
	function savedLang(v) { try { if (v === undefined) return localStorage.getItem("mes-voice:lang") || ""; if (v) localStorage.setItem("mes-voice:lang", v); else localStorage.removeItem("mes-voice:lang"); } catch (e) {} return v || ""; }
	function langName(c) { try { return new Intl.DisplayNames([pageLang() || "en"], { type: "language" }).of(c) || c; } catch (e) { return c; } }

	var cssDone = false;
	function css() {
		if (cssDone) return; cssDone = true;
		var s = document.createElement("style"); s.id = "mes-mic-css";
		var D = function (sel) { return "html body.dark-mode " + sel + ",html body.dark " + sel; };
		s.textContent = ".mes-mic.mes-mic{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;gap:.35em;width:42px;min-width:42px;min-height:38px;align-self:stretch;padding:0;margin:0;border:1px solid #9bb6cf;border-radius:0.45em;background:#fff;color:#2a6db0;cursor:pointer;position:relative;vertical-align:middle;-webkit-tap-highlight-color:transparent;touch-action:manipulation}" +
			".mes-mic.mes-mic--t{width:auto;min-width:0;align-self:auto;font:inherit;font-size:.92em;line-height:1.2;padding:.4em .8em}" +
			".mes-mic.mes-mic span{color:inherit;font:inherit}.mes-mic.mes-mic svg{flex:none;width:20px;height:20px}.mes-mic.mes-mic--t svg{width:1.25em;height:1.25em}" +
			".mes-mic.mes-mic:hover{background:#eaf3fb}.mes-mic.mes-mic:focus-visible{outline:3px solid #2a6db0;outline-offset:2px}" +
			".mes-mic.mes-mic--no{color:#5b6673;border-style:dashed}" +
			".mes-mic.mes-mic.is-on{background:#c2255c;border-color:#c2255c;color:#fff;animation:mesmicpulse 1.2s ease-in-out infinite}" +
			"@keyframes mesmicpulse{0%,100%{box-shadow:0 0 0 0 rgba(214,51,108,.55)}50%{box-shadow:0 0 0 7px rgba(214,51,108,0)}}" +
			"@media (prefers-reduced-motion:reduce){.mes-mic.is-on{animation:none!important}}" +
			".mes-mic-row{display:flex;align-items:stretch;gap:.4em;width:100%;min-width:0}.mes-mic-row>input{flex:1 1 auto;min-width:0}" +
			".mes-mic-under{display:flex;margin:.4em 0 0}" +
			".mes-mic-note{position:fixed;inset:auto;z-index:2147483600;box-sizing:border-box;margin:0;width:max-content;max-width:min(360px,calc(100vw - 16px));padding:.6em .75em;border:1px solid #46566a;border-radius:.6em;background:#1e2733;color:#fff;font:400 15px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:left;box-shadow:0 6px 22px rgba(0,0,0,.35)}" +
			".mes-mic-note.mes-mic-note *{color:#fff}.mes-mic-note[hidden]{display:none}" +
			".mes-mic-say{display:block;overflow-wrap:anywhere}.mes-mic-note.mes-mic-note .mes-mic-priv{display:block;margin-top:.45em;font-size:12.5px;color:#c3cedb}" +
			".mes-mic-acts{display:flex;flex-wrap:wrap;align-items:center;gap:.5em;margin-top:.5em}.mes-mic-acts:empty{display:none}" +
			".mes-mic-note .mes-mic-b{font:inherit;font-size:14px;min-height:34px;margin:0;padding:.3em .8em;border:1px solid #7f93aa;border-radius:.45em;background:#2c3a4b;color:#fff;cursor:pointer;touch-action:manipulation}.mes-mic-note .mes-mic-b:hover{background:#3a4c62}.mes-mic-note .mes-mic-b--stop{background:#c2255c;border-color:#e0668f;font-weight:600}.mes-mic-note .mes-mic-b--stop:hover{background:#a61e4d}" +
			".mes-mic-note .mes-mic-lg{font:inherit;font-size:14px;min-height:34px;max-width:13em;border:1px solid #7f93aa;border-radius:.45em;background:#2c3a4b;color:#fff;padding:.2em .4em}" +
			".mes-mic-note.mes-mic-note .ss .ss-count,.mes-mic-note.mes-mic-note .ss .ss-empty{color:#c3cedb}.mes-mic-note .ss{min-width:0;font-size:14px}.mes-mic-note .ss .ss-btn,.mes-mic-note .ss .ss-panel,.mes-mic-note .ss .ss-search{background:#2c3a4b;color:#fff;border-color:#7f93aa}.mes-mic-note .ss .ss-search::placeholder{color:#c3cedb}.mes-mic-note .ss .ss-opt:hover,.mes-mic-note .ss .ss-opt.ss-act{background:rgba(120,180,245,.3)}" +
			D(".mes-mic") + "{background:#0f1720;border-color:#3f5568;color:#9cc8f0}" + D(".mes-mic:hover") + "{background:#1b2a38}" +
			D(".mes-mic.mes-mic--no") + "{color:#a9b4c0}" + D(".mes-mic.is-on") + "{background:#c2255c;border-color:#e0668f;color:#fff}";
		document.head.appendChild(s);
	}
	function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

	/* ---------- the bubble (one for the page): what is heard, Stop, the language; later "Added. Undo" or why it did not work ---------- */
	var current = null;   // only one microphone at a time
	var note = null, say, acts, priv, noteT = 0, noteBtn = null;
	function noteOpen(btn, msg, ms) {
		if (!note) {
			note = el("div", "mes-mic-note"); say = el("span", "mes-mic-say"); say.setAttribute("role", "status"); acts = el("div", "mes-mic-acts"); priv = el("span", "mes-mic-priv");
			note.appendChild(say); note.appendChild(acts); note.appendChild(priv);
			note.addEventListener("mousedown", function (e) { if (!e.target.closest("select,.ss")) e.preventDefault(); });   // the box keeps its cursor
			if (note.showPopover) note.setAttribute("popover", "manual");
			root.addEventListener("scroll", place, true); root.addEventListener("resize", place);
			if (root.visualViewport) root.visualViewport.addEventListener("resize", place);
		}
		// the top layer covers Fill window; a full screen element or open dialog still has to hold it, or its buttons are dead
		var home = btn.closest("dialog[open]") || document.fullscreenElement || document.webkitFullscreenElement || document.body;
		if (note.parentNode !== home) home.appendChild(note);
		noteBtn = btn; say.textContent = msg; acts.textContent = ""; priv.textContent = ""; priv.hidden = true; note.hidden = false;
		if (note.showPopover) try { note.showPopover(); } catch (e) {}
		clearTimeout(noteT); if (ms) noteT = setTimeout(noteShut, ms);
		place();
	}
	function noteShut() { clearTimeout(noteT); if (!note) return; if (note.hidePopover) try { note.hidePopover(); } catch (e) {} note.hidden = true; noteBtn = null; }
	function place() {
		if (!note || note.hidden || !noteBtn) return;
		if (!noteBtn.isConnected) { if (!current) noteShut(); return; }
		var r = noteBtn.getBoundingClientRect(), vv = root.visualViewport, T = vv ? vv.offsetTop : 0, L = vv ? vv.offsetLeft : 0;
		var W = Math.min(vv ? vv.width : root.innerWidth, document.documentElement.clientWidth), H = vv ? vv.height : root.innerHeight, w = note.offsetWidth, h = note.offsetHeight;
		var top = r.bottom + 8 + h <= T + H - 6 ? r.bottom + 8 : r.top - h - 8;
		var left = r.left;
		if (top < r.top && r.right + 8 + w <= L + W - 8) { left = r.right + 8; top = r.top; }   // no room below (a phone held sideways): beside the button, so the words stay in view
		note.style.left = Math.max(L + 8, Math.min(L + W - w - 8, left)) + "px"; note.style.top = Math.max(T + 6, Math.min(T + H - h - 6, top)) + "px";
	}
	function act(text, cls, fn) { var b = el("button", "mes-mic-b" + (cls ? " " + cls : ""), text); b.type = "button"; b.addEventListener("click", fn); acts.appendChild(b); return b; }

	function fire(inp, type) { inp.dispatchEvent(new Event(type, { bubbles: true })); }
	function pressEnter(inp) {
		var o = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
		var free = inp.dispatchEvent(new KeyboardEvent("keydown", o)); inp.dispatchEvent(new KeyboardEvent("keyup", o));
		if (free && inp.form && inp.form.requestSubmit && inp.tagName === "INPUT") try { inp.form.requestSubmit(); } catch (e) {}   // a made-up Enter does not send a form by itself
	}
	function near(inp, sel) { for (var p = inp.parentElement, i = 0; p && i < 4; p = p.parentElement, i++) { var e = p.querySelector(sel); if (e) return e; } return document.querySelector(sel); }

	function add(inp, o) {
		o = o || {};
		if (!inp || inp.__mesMic) return null;
		var at = function (n) { return inp.getAttribute("data-mes-mic" + n); };
		var mode = o.mode || at("") || "enter", bad = why(), S = strs(), multi = inp.tagName === "TEXTAREA";
		if (bad === "app" || (bad && mode !== "text")) return null;
		css();
		var from = o.langFrom || (at("-lang") && document.querySelector(at("-lang")));
		var btn = el("button"), pill = multi && !o.className && at("-look") !== "icon";
		btn.type = "button"; btn.className = "mes-mic" + (pill ? " mes-mic--t" : "") + (o.className ? " " + o.className : "") + (bad ? " mes-mic--no" : "");
		btn.innerHTML = MIC; var lab = pill ? btn.appendChild(el("span", "", S.speak)) : null;
		function face(on) {
			var t = on ? S.stop : o.title || S.start; btn.title = t; btn.setAttribute("aria-label", t); btn.setAttribute("aria-pressed", on ? "true" : "false");
			btn.classList.toggle("is-on", !!on); if (lab) lab.textContent = on ? S.stopb : S.speak;
		}
		face(false); if (o.style) btn.style.cssText += ";" + o.style;
		var after = o.after || (at("-at") && near(inp, at("-at")));
		if (after) after.parentNode.insertBefore(btn, after.nextSibling);
		else if (multi) { var u = el("div", "mes-mic-under"); u.appendChild(btn); inp.parentNode.insertBefore(u, inp.nextSibling); }
		else {
			var ps = getComputedStyle(inp.parentNode);
			if (/flex/.test(ps.display) && !/column/.test(ps.flexDirection)) inp.parentNode.insertBefore(btn, inp.nextSibling);
			else { var had = document.activeElement === inp, row = el("div", "mes-mic-row"); inp.parentNode.insertBefore(row, inp); row.appendChild(inp); row.appendChild(btn); if (had) inp.focus({ preventScroll: true }); }
		}
		inp.__mesMic = btn;
		btn.addEventListener("mousedown", function (e) { e.preventDefault(); });   // a click must not take the cursor out of the box
		if (bad) { btn.addEventListener("click", function () { noteOpen(btn, bad === "brave" ? S.nobrave : S.noapi, 12000); }); return btn; }

		/* one press = one session: rec = the running recognizer, a = where the words go in, len = how much is ours, was = the text before */
		var rec = null, on = false, stopping = false, t0 = 0, done = "", round = "", failed = "", keys = false, a = 0, len = 0, was = "", wasEnd = "", now = "", heard = "", mine = false, killT = 0, lang = "", heardOnce = false;
		function langNow() { return o.lang || (from && from.value && /^[a-z]{2,3}\b/i.test(from.value) && from.value !== "auto" ? from.value : "") || pickLang(pageLang(), navigator.languages || [navigator.language], from ? "enter" : mode, savedLang()); }

		function write(text) {
			if (inp.value !== now) { stop(true); return false; }   // the page changed the box (sent and cleared it, say): over
			if (inp.maxLength > 0) text = text.slice(0, Math.max(0, inp.maxLength - (now.length - len)));
			if (now.substr(a, len) === text) return true;
			var ok = false; mine = true;
			if (keys && document.activeElement === inp) try { if (!heardOnce) { heardOnce = true; inp.setSelectionRange(0, now.length); } inp.setSelectionRange(a, a + len); ok = document.execCommand(text ? "insertText" : "delete", false, text) && inp.value === now.slice(0, a) + text + now.slice(a + len); } catch (e) {}   // typed the way a person would, so Undo knows about it (moving the selection first keeps it apart from what was typed just before)
			if (!ok) { inp.value = now.slice(0, a) + text + now.slice(a + len); try { inp.setSelectionRange(a + text.length, a + text.length); } catch (e) {} fire(inp, "input"); }
			mine = false; len = text.length; now = inp.value;
			if (multi && !ok) inp.scrollTop = a + len >= now.length ? inp.scrollHeight : inp.scrollTop;
			return true;
		}
		function show() {
			var t = joinRounds(done, round); if (mode !== "text") t = tidy(t); if (o.clean) t = o.clean(t);
			if (!t) return; heard = t;
			write(mode === "text" ? fit(was.slice(0, a), t, wasEnd, lang, multi) : t);
			if (note && noteBtn === btn && on) { say.textContent = t.length > 110 ? "…" + t.slice(-110) : t; place(); }
			if (o.onInterim) o.onInterim(t);
		}
		function listen() {
			try { rec = new SR(); } catch (e) { failed = S.fail; return finish(); }
			var me = rec; round = "";
			rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = mode === "text" && !ANDROID;   // Android repeats itself when continuous: short rounds instead
			rec.onresult = function (e) {
				if (me !== rec) return; var l = [], i; for (i = 0; i < e.results.length; i++) l.push(e.results[i][0].transcript);
				round = collect(l, ANDROID); show();
			};
			rec.onerror = function (e) {
				var k = e && e.error; if (me !== rec || k === "aborted" || k === "no-speech") return;
				failed = k === "not-allowed" ? S.blocked : k === "audio-capture" ? S.nomic : S.fail;
			};
			rec.onend = function () {
				if (me !== rec) return; rec = null; var more = round; done = joinRounds(done, round); round = "";
				if (on && mode === "text" && more && !stopping && !failed && !document.hidden && Date.now() - t0 < 6e5) setTimeout(function () { if (on && !stopping && !rec) listen(); else if (on && !rec) finish(); }, 150);
				else finish();
			};
			try { rec.start(); } catch (e) { rec = null; failed = done ? "" : S.fail; finish(); }
		}
		function start(e) {
			if (on) return; if (current) current.stop(true);
			var touch = e && e.pointerType ? e.pointerType !== "mouse" : root.matchMedia && matchMedia("(pointer: coarse)").matches;
			var act0 = document.activeElement, inside = act0 === inp;
			var s = inp.value.length, z = s; try { if (inside || inp.__mesMicSeen) { s = inp.selectionStart; z = inp.selectionEnd; } } catch (x) {}
			if (mode !== "text") { s = 0; z = inp.value.length; }
			if (touch) { if (act0 && /^(INPUT|TEXTAREA)$/.test(act0.tagName)) act0.blur(); }   // keeps a phone's keyboard shut
			else if (!inside) inp.focus({ preventScroll: true });
			keys = !touch; on = true; heardOnce = false; stopping = false; failed = ""; done = round = heard = ""; t0 = Date.now(); lang = langNow();
			was = now = inp.value; a = s; len = z - s; wasEnd = was.slice(z); current = api;
			face(true); noteOpen(btn, S.listen, 0);
			act("■ " + S.stopb, "mes-mic-b--stop", function () { stop(); });
			if (mode === "text" && !from && !o.lang) picker();
			priv.textContent = S.priv; priv.hidden = false; place();
			listen();
		}
		function picker() {
			var sel = el("select", "mes-mic-lg"), cur = savedLang(); sel.title = S.lang; sel.setAttribute("aria-label", S.lang);
			var autoL = pickLang(pageLang(), navigator.languages || [navigator.language], mode, "");
			sel.appendChild(new Option(S.auto + ": " + langName(autoL), ""));
			LANGS.map(function (c) { return [c, langName(c)]; }).sort(function (x, y) { return x[1].localeCompare(y[1]); }).forEach(function (x) { sel.appendChild(new Option(x[1], x[0])); });
			sel.value = cur; acts.appendChild(sel);
			sel.addEventListener("change", function () { savedLang(sel.value); lang = langNow(); if (!on) return; done = joinRounds(done, round); round = ""; var r = rec; rec = null; if (r) try { r.abort(); } catch (e) {} setTimeout(function () { if (on && !rec && !stopping) listen(); }, 250); });
			var go = function () { if (root.MESSelect && sel.isConnected) { root.MESSelect.enhance(sel, { placeholder: S.findlang, noun: S.lang.toLowerCase() === "language" ? "languages" : "" }); place(); } };
			if (root.MESSelect) go(); else { var s = document.createElement("script"); s.src = "/main_js/select-search.js?v=2"; s.onload = go; document.head.appendChild(s); }
		}
		function stop(now_) {
			if (!on) return; stopping = true;
			if (!rec) return finish();
			try { if (now_) rec.abort(); else rec.stop(); } catch (e) {}
			clearTimeout(killT); if (now_) return finish();
			killT = setTimeout(function () { var r = rec; if (!on) return; rec = null; done = joinRounds(done, round); round = ""; try { if (r) r.abort(); } catch (e) {} finish(); }, 2500);   // some phones never say they ended
		}
		function finish() {
			if (!on) return; on = false; clearTimeout(killT); rec = null; if (current === api) current = null; face(false);
			if (!heard) { if (failed || !stopping) noteOpen(btn, failed || S.none, failed ? 9000 : 3500); else noteShut(); return; }
			if (inp.value !== now) return noteShut();
			var before = was, end = now;
			inp.__mesMicUndo = { before: before, after: end };
			fire(inp, "change");
			if (o.onFinal) { noteShut(); o.onFinal(heard); return; }
			if (mode === "enter") { noteShut(); pressEnter(inp); return; }
			noteOpen(btn, S.added, 7000);
			act("↺ " + S.undo, "", function () { if (undo()) noteOpen(btn, S.undone, 1800); else noteShut(); });
			place();
		}
		/* everything said in one press is taken out in one step, by the bubble's button or by Ctrl+Z (Cmd+Z) in the box */
		function undo() {
			var u = inp.__mesMicUndo; if (!u || inp.value !== u.after) return false;
			mine = true;
			if (keys && document.activeElement === inp) for (var i = 0; i < 400 && inp.value !== u.before; i++) { var v = inp.value; if (!document.execCommand("undo") || inp.value === v) break; }
			if (inp.value !== u.before) { inp.value = u.before; fire(inp, "input"); }
			mine = false; inp.__mesMicUndo = null; fire(inp, "change"); return true;
		}
		inp.addEventListener("input", function () { if (on && !mine && inp.value !== now) stop(true); });   // typing (or the page clearing the box) ends it
		inp.addEventListener("focus", function () { inp.__mesMicSeen = true; });
		inp.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^z$/i.test(e.key) && !on && undo()) { e.preventDefault(); noteShut(); } });
		btn.addEventListener("click", function (e) { e.preventDefault(); if (on) stop(); else start(e); });
		var api = { el: btn, box: inp, start: start, stop: stop };
		return btn;
	}

	root.addEventListener("keydown", function (e) { if (e.key === "Escape" && current) { e.preventDefault(); e.stopPropagation(); current.stop(); } }, true);
	document.addEventListener("visibilitychange", function () { if (document.hidden && current) current.stop(); });
	root.addEventListener("pagehide", function () { if (current) current.stop(true); });

	function auto(scope) { [].forEach.call((scope || document).querySelectorAll("[data-mes-mic]"), function (i) { if (!i.__mesMic) add(i); }); }
	root.MESVoiceIn = { supported: supported, why: why, add: add, auto: auto, STR: STR, pure: PURE };
	function boot() {
		auto(); var t = 0;
		new MutationObserver(function () {
			if (current && !current.box.isConnected) current.stop(true);   // its box is gone
			if (!t) t = setTimeout(function () { t = 0; auto(); }, 60);
		}).observe(document.body, { childList: true, subtree: true });
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})(typeof window !== "undefined" ? window : this);
