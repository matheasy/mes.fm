/* MES voice input: a microphone button for any text box (the "Type it in words" boxes and other smart inputs).
 * Uses the browser's own speech recognition (Web Speech API: Chrome, Edge, Safari, Samsung Internet). Nothing is sent to mes.fm;
 * the browser itself may send the audio to its maker's speech service (Google / Apple), as with any voice typing.
 * The button is not shown where it cannot work: no SpeechRecognition (Firefox), Brave (it has the API but no speech service),
 * and the Capacitor apps.
 *
 *   MESVoiceIn.supported()                       -> true / false
 *   MESVoiceIn.add(input, {lang, onFinal(text), onInterim(text), title, after, className}) -> the button (or null)
 *     lang: BCP-47 code (default: the page's <html lang>, else the browser language)
 *     onFinal(text): called with what was heard once speaking stops (default: put it in the box, fire input + change, press Enter)
 *     after: element to put the button after (default: the input itself); style: extra inline CSS for the button
 *   Elements with data-mes-mic get a button automatically ("enter" = press Enter when done, the default; "fill" = only fill the box).
 */
(function (root) {
	"use strict";
	if (root.MESVoiceIn) return;
	var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
	var STR = {
		en: { start: "Speak instead of typing", stop: "Stop listening", listen: "Listening… speak now", blocked: "The microphone is blocked. Allow it in the browser's address bar, then try again.", none: "Didn't catch that. Click the microphone and try again.", fail: "Voice typing didn't work in this browser. Try Chrome, Edge or Safari." },
		es: { start: "Hablar en vez de escribir", stop: "Dejar de escuchar", listen: "Escuchando… habla ahora", blocked: "El micrófono está bloqueado. Permítelo en la barra de direcciones y vuelve a intentarlo.", none: "No te he entendido. Pulsa el micrófono y prueba otra vez.", fail: "El dictado no funciona en este navegador. Prueba Chrome, Edge o Safari." },
		pt: { start: "Falar em vez de digitar", stop: "Parar de ouvir", listen: "Ouvindo… fale agora", blocked: "O microfone está bloqueado. Permita-o na barra de endereço e tente de novo.", none: "Não entendi. Toque no microfone e tente de novo.", fail: "O ditado não funciona neste navegador. Tente Chrome, Edge ou Safari." },
		id: { start: "Bicara, tidak perlu mengetik", stop: "Berhenti mendengarkan", listen: "Mendengarkan… silakan bicara", blocked: "Mikrofon diblokir. Izinkan di bilah alamat, lalu coba lagi.", none: "Suara tidak terdengar jelas. Ketuk mikrofon dan coba lagi.", fail: "Dikte suara tidak berfungsi di browser ini. Coba Chrome, Edge, atau Safari." },
		fr: { start: "Parler au lieu de taper", stop: "Arrêter l'écoute", listen: "J'écoute… parlez maintenant", blocked: "Le micro est bloqué. Autorisez-le dans la barre d'adresse, puis réessayez.", none: "Je n'ai pas compris. Cliquez sur le micro et réessayez.", fail: "La dictée ne fonctionne pas dans ce navigateur. Essayez Chrome, Edge ou Safari." },
		de: { start: "Sprechen statt tippen", stop: "Zuhören beenden", listen: "Ich höre zu… jetzt sprechen", blocked: "Das Mikrofon ist blockiert. Erlauben Sie es in der Adressleiste und versuchen Sie es noch einmal.", none: "Das habe ich nicht verstanden. Klicken Sie auf das Mikrofon und versuchen Sie es noch einmal.", fail: "Spracheingabe funktioniert in diesem Browser nicht. Versuchen Sie Chrome, Edge oder Safari." }
	};
	var MIC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15zm6-3.6a1 1 0 0 0-2 0 4 4 0 0 1-8 0 1 1 0 0 0-2 0 6 6 0 0 0 5 5.9V20H8.5a1 1 0 0 0 0 2h7a1 1 0 0 0 0-2H13v-2.7a6 6 0 0 0 5-5.9z"/></svg>';

	function supported() {
		if (!SR) return false;
		if (root.Capacitor) return false;
		if (root.navigator && root.navigator.brave) return false;
		return true;
	}
	function langOf(o) { return (o && o.lang) || (document.documentElement.getAttribute("lang") || "") || navigator.language || "en"; }
	function strs(lang) { return STR[String(lang).slice(0, 2).toLowerCase()] || STR.en; }

	var cssDone = false;
	function css() {
		if (cssDone) return; cssDone = true;
		var s = document.createElement("style"); s.id = "mes-mic-css";
		s.textContent = ".mes-mic{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:42px;min-width:42px;min-height:38px;align-self:stretch;padding:0;margin:0;border:1px solid #9bb6cf;border-radius:0.45em;background:#fff;color:#2a6db0;cursor:pointer;position:relative;vertical-align:middle;-webkit-tap-highlight-color:transparent}" +
			".mes-mic:hover{background:#eaf3fb}.mes-mic:focus-visible{outline:3px solid #2a6db0;outline-offset:2px}" +
			".mes-mic.is-on{background:#d6336c;border-color:#d6336c;color:#fff;animation:mesmicpulse 1.2s ease-in-out infinite}" +
			"@keyframes mesmicpulse{0%,100%{box-shadow:0 0 0 0 rgba(214,51,108,.55)}50%{box-shadow:0 0 0 7px rgba(214,51,108,0)}}" +
			"@media (prefers-reduced-motion:reduce){.mes-mic.is-on{animation:none}}" +
			".mes-mic-note{position:absolute;z-index:50;max-width:min(320px,86vw);padding:0.45em 0.65em;border-radius:0.45em;background:#1e2733;color:#fff;font-size:0.85em;line-height:1.35;box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none}" +
			"body.dark-mode .mes-mic,body.dark .mes-mic{background:#0f1720;border-color:#3f5568;color:#9cc8f0}body.dark-mode .mes-mic:hover,body.dark .mes-mic:hover{background:#1b2a38}" +
			"body.dark-mode .mes-mic.is-on,body.dark .mes-mic.is-on{background:#d6336c;border-color:#d6336c;color:#fff}" +
			"body.dark-mode .mes-mic-note,body.dark .mes-mic-note{background:#eef2f6;color:#1e2733}";
		document.head.appendChild(s);
	}

	var current = null;   // only one microphone at a time
	var note = null, noteT = 0;
	function showNote(btn, msg, ms) {
		if (!note) { note = document.createElement("div"); note.className = "mes-mic-note"; note.setAttribute("role", "status"); document.body.appendChild(note); }
		note.textContent = msg; note.style.display = "block";
		var r = btn.getBoundingClientRect(), w = note.offsetWidth;
		var left = Math.max(8, Math.min(r.right - w, document.documentElement.clientWidth - w - 8));
		note.style.left = (left + root.scrollX) + "px"; note.style.top = (r.bottom + root.scrollY + 6) + "px";
		clearTimeout(noteT); if (ms) noteT = setTimeout(hideNote, ms);
	}
	function hideNote() { if (note) note.style.display = "none"; }

	function fire(inp, type) { inp.dispatchEvent(new Event(type, { bubbles: true })); }
	function pressEnter(inp) {
		var o = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
		inp.dispatchEvent(new KeyboardEvent("keydown", o)); inp.dispatchEvent(new KeyboardEvent("keyup", o));
	}
	function tidy(t) {
		return String(t || "").replace(/\s+/g, " ").replace(/(\d)\s*%/g, "$1%").replace(/(\d) (?=\d{3}\b)/g, "$1").trim();
	}

	function add(inp, o) {
		o = o || {};
		if (!inp || inp.__mesMic || !supported()) return null;
		css();
		var lang = langOf(o), S = strs(lang);
		var btn = document.createElement("button");
		btn.type = "button"; btn.className = "mes-mic" + (o.className ? " " + o.className : "");
		btn.innerHTML = MIC; btn.title = o.title || S.start; btn.setAttribute("aria-label", o.title || S.start); btn.setAttribute("aria-pressed", "false");
		if (o.style) btn.style.cssText += ";" + o.style;
		var after = o.after || inp; after.parentNode.insertBefore(btn, after.nextSibling);
		inp.__mesMic = btn;
		var rec = null, before = "", heard = "", gotFinal = false;

		function stopUi() {
			btn.classList.remove("is-on"); btn.setAttribute("aria-pressed", "false");
			btn.title = o.title || S.start; btn.setAttribute("aria-label", o.title || S.start);
			if (current === api) current = null;
		}
		function start() {
			if (current && current !== api) current.stop();
			try { rec = new SR(); } catch (e) { showNote(btn, S.fail, 5000); return; }
			rec.lang = lang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
			before = inp.value; heard = ""; gotFinal = false;
			rec.onresult = function (e) {
				var fin = "", tmp = "";
				for (var i = 0; i < e.results.length; i++) { var t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else tmp += t; }
				heard = tidy(fin || tmp); if (fin) gotFinal = true;
				if (heard) { inp.value = heard; fire(inp, "input"); if (o.onInterim) o.onInterim(heard); }
			};
			rec.onerror = function (e) {
				var err = e && e.error;
				if (err === "not-allowed" || err === "service-not-allowed") showNote(btn, err === "service-not-allowed" ? S.fail : S.blocked, 6000);
				else if (err === "no-speech") showNote(btn, S.none, 3500);
				else if (err === "network" || err === "language-not-supported") showNote(btn, S.fail, 6000);
				else if (err !== "aborted") showNote(btn, S.none, 3500);
			};
			rec.onend = function () {
				stopUi(); rec = null;
				if (note && note.textContent === S.listen) hideNote();
				if (heard) {
					inp.value = heard; fire(inp, "input"); fire(inp, "change");
					if (o.onFinal) o.onFinal(heard); else if (inp.getAttribute("data-mes-mic") !== "fill") pressEnter(inp);
				} else if (!gotFinal && inp.value !== before) { inp.value = before; fire(inp, "input"); }
			};
			try { rec.start(); } catch (e) { rec = null; showNote(btn, S.fail, 5000); return; }
			current = api;
			btn.classList.add("is-on"); btn.setAttribute("aria-pressed", "true");
			btn.title = S.stop; btn.setAttribute("aria-label", S.stop);
			showNote(btn, S.listen, 0);
		}
		function stop() { if (rec) { try { rec.stop(); } catch (e) {} } else stopUi(); }
		btn.addEventListener("click", function (e) { e.preventDefault(); if (rec) stop(); else start(); });
		var api = { el: btn, start: start, stop: stop };
		return btn;
	}

	function auto(scope) {
		if (!supported()) return;
		var list = (scope || document).querySelectorAll("[data-mes-mic]");
		for (var i = 0; i < list.length; i++) add(list[i]);
	}
	root.MESVoiceIn = { supported: supported, add: add, auto: auto, STR: STR };
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { auto(); }); else auto();
})(window);
