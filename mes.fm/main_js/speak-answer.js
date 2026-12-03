/* MES "read the result aloud" for calculators: a small 🔊 button on every result tile (.tu-stat) of a box, plus a
 * "🔊 Speak ▾" menu with show / hide, voice, speed and Test. Same idea as the Percentage Calculator's speak buttons.
 *
 * Use (no page script needed): put data-mes-speak="<page key>" on the result box (e.g. <div class="tu-stats" id="bm-hero"
 * data-mes-speak="bmi">). site-search.js loads this file when such an element is on the page. Tiles re-drawn by the page get
 * their button back by themselves (MutationObserver).
 *   data-mes-speak-read="calc"  : the box is /calculator's display: reads "<expression> equals <answer>"
 *   data-mes-speak-extra="#id"  : the hero's first tile also reads that element's text (e.g. a verdict sentence)
 * From code: MESSpeak.attach(el, {key, read(tile) -> text, extra}) / MESSpeak.say(text).
 *
 * Voices: Automatic (the best device voice for the page language), any device voice of that language, and on English pages
 * the natural Kokoro voices of mes.fm/narration (main_js/narrate.js, a one-time ~92 MB download that runs in this browser;
 * the device voice speaks until it is ready). Choice shared by every page: localStorage mes-speak:voice = {v, r}
 * (v = "" | "dev:<voiceURI>" | "ai:<kokoro id>", r = speed 0.6-1.6). Show / hide per page: mes-speak:hide:<key> = "1".
 * Nothing shows where the browser has no speechSynthesis (e.g. Android WebView). */
(function (root) {
	"use strict";
	if (root.MESSpeak) return;
	var syn = root.speechSynthesis;
	if (!syn || !root.SpeechSynthesisUtterance) { root.MESSpeak = { attach: function () {}, say: function () {} }; return; }
	var LANG = document.documentElement.getAttribute("lang") || "en", BASE = LANG.toLowerCase().slice(0, 2);
	var STR = {
		en: { read: "Read this aloud", speak: "Speak", show: "Show the 🔊 buttons on the results", voice: "Voice", speed: "Speed", test: "Test", close: "Close", auto: "Automatic (this device)", dev: "This device", nat: "✨ Natural AI voices (best sound, one-time download of about 92 MB)", tryNat: "✨ Try a natural AI voice:", getReady: "✨ Getting the natural voice ready", search: "Search voices…", getting: "Getting the natural voice ready (one-time download): {n}%", ready: "The natural voice is ready.", failed: "Couldn't load the natural voice, so this device's voice is used.", first: "Getting the natural voice ready (one-time download). This device's voice speaks until then.", hiddenT: "Speak buttons are hidden: click to show them or choose a voice", shownT: "Speak buttons: voice, speed, show or hide", sample: "This is how the results will sound.", equals: "equals", online: "online" },
		es: { read: "Leer en voz alta", speak: "Voz", show: "Mostrar los botones 🔊 en los resultados", voice: "Voz", speed: "Velocidad", test: "Probar", close: "Cerrar", auto: "Automática (este dispositivo)", dev: "Este dispositivo", search: "Buscar voces…", hiddenT: "Los botones de voz están ocultos: pulsa para mostrarlos o elegir una voz", shownT: "Botones de voz: voz, velocidad, mostrar u ocultar", sample: "Así sonarán los resultados.", equals: "es igual a", online: "en línea" },
		pt: { read: "Ler em voz alta", speak: "Voz", show: "Mostrar os botões 🔊 nos resultados", voice: "Voz", speed: "Velocidade", test: "Testar", close: "Fechar", auto: "Automática (este aparelho)", dev: "Este aparelho", search: "Buscar vozes…", hiddenT: "Os botões de voz estão ocultos: toque para mostrá-los ou escolher uma voz", shownT: "Botões de voz: voz, velocidade, mostrar ou ocultar", sample: "É assim que os resultados vão soar.", equals: "é igual a", online: "online" },
		id: { read: "Bacakan", speak: "Suara", show: "Tampilkan tombol 🔊 pada hasil", voice: "Suara", speed: "Kecepatan", test: "Coba", close: "Tutup", auto: "Otomatis (perangkat ini)", dev: "Perangkat ini", search: "Cari suara…", hiddenT: "Tombol suara disembunyikan: ketuk untuk menampilkan atau memilih suara", shownT: "Tombol suara: suara, kecepatan, tampilkan atau sembunyikan", sample: "Seperti inilah hasil akan dibacakan.", equals: "sama dengan", online: "online" },
		fr: { read: "Lire à voix haute", speak: "Voix", show: "Afficher les boutons 🔊 sur les résultats", voice: "Voix", speed: "Vitesse", test: "Essayer", close: "Fermer", auto: "Automatique (cet appareil)", dev: "Cet appareil", search: "Rechercher une voix…", hiddenT: "Les boutons de lecture sont masqués : cliquez pour les afficher ou choisir une voix", shownT: "Boutons de lecture : voix, vitesse, afficher ou masquer", sample: "Voici comment les résultats seront lus.", equals: "égale", online: "en ligne" },
		it: { read: "Leggi ad alta voce", speak: "Voce", show: "Mostra i pulsanti 🔊 sui risultati", voice: "Voce", speed: "Velocità", test: "Prova", close: "Chiudi", auto: "Automatica (questo dispositivo)", dev: "Questo dispositivo", search: "Cerca voci…", hiddenT: "I pulsanti di lettura sono nascosti: clicca per mostrarli o scegliere una voce", shownT: "Pulsanti di lettura: voce, velocità, mostra o nascondi", sample: "Ecco come verranno letti i risultati.", equals: "uguale a", online: "online" },
		tr: { read: "Sesli oku", speak: "Ses", show: "Sonuçlarda 🔊 düğmelerini göster", voice: "Ses", speed: "Hız", test: "Dene", close: "Kapat", auto: "Otomatik (bu cihaz)", dev: "Bu cihaz", search: "Ses ara…", hiddenT: "Okuma düğmeleri gizli: göstermek veya ses seçmek için tıklayın", shownT: "Okuma düğmeleri: ses, hız, göster veya gizle", sample: "Sonuçlar böyle okunacak.", equals: "eşittir", online: "çevrimiçi" },
		vi: { read: "Đọc to", speak: "Giọng đọc", show: "Hiện nút 🔊 trên kết quả", voice: "Giọng đọc", speed: "Tốc độ", test: "Thử", close: "Đóng", auto: "Tự động (thiết bị này)", dev: "Thiết bị này", search: "Tìm giọng đọc…", hiddenT: "Nút đọc đang ẩn: bấm để hiện hoặc chọn giọng đọc", shownT: "Nút đọc: giọng, tốc độ, hiện hoặc ẩn", sample: "Kết quả sẽ được đọc như thế này.", equals: "bằng", online: "trực tuyến" },
		pl: { read: "Przeczytaj na głos", speak: "Głos", show: "Pokaż przyciski 🔊 przy wynikach", voice: "Głos", speed: "Tempo", test: "Wypróbuj", close: "Zamknij", auto: "Automatyczny (to urządzenie)", dev: "To urządzenie", search: "Szukaj głosu…", hiddenT: "Przyciski czytania są ukryte: kliknij, aby je pokazać lub wybrać głos", shownT: "Przyciski czytania: głos, tempo, pokaż lub ukryj", sample: "Tak będą czytane wyniki.", equals: "równa się", online: "online" },
		ar: { read: "اقرأ بصوت عالٍ", speak: "الصوت", show: "إظهار أزرار 🔊 على النتائج", voice: "الصوت", speed: "السرعة", test: "تجربة", close: "إغلاق", auto: "تلقائي (هذا الجهاز)", dev: "هذا الجهاز", search: "ابحث عن صوت…", hiddenT: "أزرار القراءة مخفية: انقر لإظهارها أو لاختيار صوت", shownT: "أزرار القراءة: الصوت والسرعة والإظهار أو الإخفاء", sample: "هكذا ستُقرأ النتائج.", equals: "يساوي", online: "عبر الإنترنت" },
		hi: { read: "ज़ोर से पढ़ें", speak: "आवाज़", show: "नतीजों पर 🔊 बटन दिखाएँ", voice: "आवाज़", speed: "गति", test: "सुनें", close: "बंद करें", auto: "अपने आप (यह डिवाइस)", dev: "यह डिवाइस", search: "आवाज़ खोजें…", hiddenT: "पढ़ने वाले बटन छिपे हैं: दिखाने या आवाज़ चुनने के लिए क्लिक करें", shownT: "पढ़ने वाले बटन: आवाज़, गति, दिखाएँ या छिपाएँ", sample: "नतीजे ऐसे पढ़े जाएँगे।", equals: "बराबर", online: "ऑनलाइन" },
		de: { read: "Vorlesen", speak: "Vorlesen", show: "🔊-Schaltflächen bei den Ergebnissen zeigen", voice: "Stimme", speed: "Tempo", test: "Testen", close: "Schließen", auto: "Automatisch (dieses Gerät)", dev: "Dieses Gerät", search: "Stimme suchen…", hiddenT: "Die Vorlese-Schaltflächen sind ausgeblendet: klicken, um sie zu zeigen oder eine Stimme zu wählen", shownT: "Vorlese-Schaltflächen: Stimme, Tempo, zeigen oder ausblenden", sample: "So klingen die Ergebnisse.", equals: "ist gleich", online: "online" }
	};
	var S = STR[BASE] || {}, EN = STR.en;
	function T(k) { return S[k] || EN[k]; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

	var VKEY = "mes-speak:voice", pref = { v: "", r: 1 };
	try { var pv = JSON.parse(localStorage.getItem(VKEY) || "null"); if (pv && typeof pv === "object") { pref.v = String(pv.v || ""); pref.r = Math.min(1.6, Math.max(0.6, +pv.r || 1)); } } catch (e) {}
	function savePref() { try { if (!pref.v && pref.r === 1) localStorage.removeItem(VKEY); else localStorage.setItem(VKEY, JSON.stringify(pref)); } catch (e) {} }
	var AIV = (BASE === "en" && !root.Capacitor && root.Worker) ? [
		["af_heart", "Heart", "US, woman"], ["af_bella", "Bella", "US, woman"], ["af_nicole", "Nicole", "US, woman, soft"], ["af_sarah", "Sarah", "US, woman"],
		["am_michael", "Michael", "US, man"], ["am_adam", "Adam", "US, man"], ["am_onyx", "Onyx", "US, man, deep"],
		["bf_emma", "Emma", "UK, woman"], ["bf_isabella", "Isabella", "UK, woman"], ["bm_george", "George", "UK, man"], ["bm_fable", "Fable", "UK, man"]
	] : [];
	if (/^ai:/.test(pref.v) && !AIV.some(function (x) { return "ai:" + x[0] === pref.v; })) pref.v = "";   // a natural voice on a non-English page: device voice here

	function devVoices() { return (syn.getVoices() || []).filter(function (x) { return String(x.lang || "").toLowerCase().slice(0, 2) === BASE; }); }
	var voice = null;
	function pickVoice() {
		var vs = devVoices(), l = LANG.toLowerCase(), best = null, score = -1;
		if (/^dev:/.test(pref.v)) { var want = pref.v.slice(4); for (var i = 0; i < vs.length; i++) if (vs[i].voiceURI === want) { voice = vs[i]; return; } }
		vs.forEach(function (x) {
			var s2 = String(x.lang || "").toLowerCase().replace("_", "-") === l ? 3 : 2;
			if (x.localService) s2 += 0.5; if (x["default"]) s2 += 0.25;
			if (s2 > score) { score = s2; best = x; }
		});
		voice = best;
	}
	pickVoice();
	if (syn.addEventListener) syn.addEventListener("voiceschanged", function () { pickVoice(); pops.forEach(function (p) { if (!p.el.hidden) fillVoices(p); }); });

	/* text cleanup: symbols voices read badly; for Kokoro also the decimal point (it skips it) */
	function speechText(t) {
		return String(t).replace(/ /g, " ").replace(/\s*·\s*/g, ", ").replace(/×/g, " × ").replace(/\s+[–—]\s+/g, ", ").replace(/\s+/g, " ").trim();
	}
	var DIG = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
	function aiText(t) {
		return speechText(t)
			.replace(/(\d),(?=\d{3}\b)/g, "$1")
			.replace(/(^|[^\d.])[-−](?=\d)/g, "$1minus ")
			.replace(/(\d*)\.(\d+)/g, function (m, a, b) { return (a || "0") + " point " + b.split("").map(function (d) { return DIG[d]; }).join(" "); })
			.replace(/\s*%/g, " percent").replace(/\s*×\s*/g, " times ").replace(/\s*÷\s*/g, " divided by ").replace(/\s*=\s*/g, " equals ").replace(/\s*\+\s*/g, " plus ");
	}

	var ai = null, aiP = null;
	function note(t) { pops.forEach(function (p) { var n = p.el.querySelector(".mes-sp-note"); if (n) n.textContent = t || ""; }); }
	function aiLoad() {
		if (ai) return Promise.resolve(ai);
		if (aiP) return aiP;
		aiP = new Promise(function (res, rej) { if (root.MESNarrate) return res(); var sc = document.createElement("script"); sc.src = "/main_js/narrate.js?v=1"; sc.onload = res; sc.onerror = function () { rej(new Error("load")); }; document.head.appendChild(sc); })
			.then(function () { return root.MESNarrate.loadWithBar ? root.MESNarrate.loadWithBar("kokoro", { label: T("getReady"), onText: note }) : root.MESNarrate.load("kokoro", { onProgress: function (f) { note(T("getting").replace("{n}", Math.round(f * 100))); } }); })
			.then(function () { ai = root.MESNarrate; note(T("ready")); return ai; });
		aiP.catch(function () { aiP = null; note(T("failed")); });
		return aiP;
	}

	/* natural voice: the sentence is made before it plays (a few seconds on a computer without a fast GPU). The button shows a ring
	   filling up and the seconds left, from this browser"s own past speed (localStorage mes-speak:kms = ms per letter, learned). */
	var KMS = "mes-speak:kms", kms = 80;
	try { var k0 = +localStorage.getItem(KMS); if (k0 > 2 && k0 < 2000) kms = k0; } catch (e) {}
	function waitStart(btn, text) {
		if (btn && btn.__mw) btn.__mw(false);
		var t0 = performance.now(), est = 300 + kms * text.length, raf = 0, n = text.length;
		if (btn) {
			btn.classList.add("is-wait"); btn.style.setProperty("--mw-p", "0");
			var tick = function () {
				var el = performance.now() - t0, p = el / est, left = Math.ceil((est - el) / 1000);
				p = p < 0.9 ? p : 0.9 + 0.09 * (1 - Math.exp(-(p - 0.9) * 3));   // never reaches the end before the sound starts
				btn.style.setProperty("--mw-p", p.toFixed(3));
				btn.setAttribute("data-left", left >= 1 ? left + "s" : "…");
				raf = btn.classList.contains("is-wait") ? requestAnimationFrame(tick) : 0;
			};
			tick();
		}
		var fin = function (ok) {
			var cur = btn && btn.__mw === fin; cancelAnimationFrame(raf); if (cur) btn.__mw = null;
			if (cur) { btn.classList.remove("is-wait"); btn.removeAttribute("data-left"); btn.style.removeProperty("--mw-p"); }
			var el = performance.now() - t0;
			if (ok && n > 8 && el > 150) { kms = Math.max(3, Math.min(1500, kms * 0.5 + ((el - 300) / n) * 0.5)); try { localStorage.setItem(KMS, String(Math.round(kms))); } catch (e) {} }
		};
		if (btn) btn.__mw = fin;
		return fin;
	}
	var on = null, audio = null, tok = 0, told = false;
	function stop() { tok++; try { syn.cancel(); } catch (e) {} if (audio) { try { audio.pause(); } catch (e) {} audio = null; } if (on) on.classList.remove("is-on", "is-wait"); on = null; }
	function done(btn, t) { if (t === tok && on === btn) { btn.classList.remove("is-on", "is-wait"); on = null; } }
	function sayDevice(text, btn, t) {
		var u = new SpeechSynthesisUtterance(speechText(text)); u.lang = LANG; if (voice) u.voice = voice; u.rate = pref.r;
		u.onend = u.onerror = function () { done(btn, t); };
		try { syn.speak(u); } catch (e) { done(btn, t); }
	}
	function toast(msg) {
		var d = document.createElement("div"); d.className = "mes-sp-toast"; d.setAttribute("role", "status"); d.textContent = msg; document.body.appendChild(d);
		setTimeout(function () { d.remove(); }, 5000);
	}
	function say(text, btn) {
		stop(); if (!text) return; var t = tok; on = btn || null; if (btn) btn.classList.add("is-on");
		if (/^ai:/.test(pref.v)) {
			if (!ai) { aiLoad().catch(function () {}); if (!told) { told = true; toast(T("first")); } return sayDevice(text, btn, t); }
			var fin = waitStart(btn, aiText(text));
			ai.speak(aiText(text), { engine: "kokoro", voice: pref.v.slice(3), speed: 1 }).then(function (r) {
				fin(t === tok); if (t !== tok) return;
				var url = URL.createObjectURL(new Blob([ai.wav(r.audio, r.sr)], { type: "audio/wav" }));
				audio = new Audio(url); audio.playbackRate = pref.r; try { audio.preservesPitch = true; } catch (e) {}
				audio.onended = audio.onerror = function () { URL.revokeObjectURL(url); done(btn, t); };
				audio.play().catch(function () { URL.revokeObjectURL(url); done(btn, t); });
			}, function () { fin(false); if (t === tok) sayDevice(text, btn, t); });
			return;
		}
		sayDevice(text, btn, t);
	}

	var cssDone = false;
	function css() {
		if (cssDone) return; cssDone = true;
		var s = document.createElement("style"); s.id = "mes-speak-css";
		s.textContent = ".mes-sp-host{position:relative}.mes-sp-host:not(.tu-stat){padding-right:2.6em}.mes-sp-host .tu-stat__label{padding-right:2.2em}" +
			".mes-sp-btn{position:absolute;top:0.45em;right:0.45em;display:inline-flex;align-items:center;justify-content:center;width:2em;height:2em;padding:0;margin:0;border:1px solid #c3ccd6;border-radius:50%;background:#fff;color:#2a6db0;cursor:pointer;z-index:1;-webkit-tap-highlight-color:transparent}" +
			".mes-sp-btn--inline{position:static;margin-left:0.4em;vertical-align:middle}" +
			"[dir=rtl] .mes-sp-btn{right:auto;left:0.45em}[dir=rtl] .mes-sp-host .tu-stat__label{padding-right:0;padding-left:2.2em}[dir=rtl] .mes-sp-host:not(.tu-stat){padding-right:0;padding-left:2.6em}[dir=rtl] .mes-sp-pop{margin:0 auto 0.8em 0}" +
			".mes-sp-btn:hover{background:#eaf3fb}.mes-sp-btn:focus-visible{outline:3px solid #2a6db0;outline-offset:2px}.mes-sp-btn.is-on{background:#2a6db0;border-color:#2a6db0;color:#fff}" +
			".mes-sp-btn.is-wait{position:absolute}.mes-sp-btn--inline.is-wait{position:relative}.mes-sp-btn.is-wait::before{content:\"\";position:absolute;inset:-4px;border-radius:50%;pointer-events:none;background:conic-gradient(var(--mw-c,#6d4fd0) calc(var(--mw-p,0)*1turn),rgba(124,92,214,.22) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px))}.mes-sp-btn.is-wait[data-left]::after{content:attr(data-left);position:absolute;top:-0.75em;right:-0.85em;min-width:1.6em;padding:0.05em 0.35em;border-radius:1em;background:#6d4fd0;color:#fff;font:700 11px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none;white-space:nowrap}body.dark-mode .mes-sp-btn.is-wait{--mw-c:#cbbcff}body.dark-mode .mes-sp-btn.is-wait[data-left]::after{background:#b9a6ff;color:#111}" +
			".mes-sp-off .mes-sp-btn{display:none}.mes-sp-off .mes-sp-host .tu-stat__label{padding-right:0}" +
			".mes-sp-bar{display:flex;justify-content:flex-end;margin:0.3em 0 0.35em}.mes-sp-menu{border:0;background:none;padding:0.2em 0;font:inherit;font-size:0.9em;color:#1a6fb8;cursor:pointer;text-decoration:underline;white-space:nowrap}" +
			".mes-sp-pop{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0.5em 0.8em;align-items:center;margin:0 0 0.8em auto;max-width:30em;padding:0.8em 0.9em;border:1px solid #cbd3dc;border-radius:0.6em;background:#f7f9fb;font-size:0.95em;text-align:start}.mes-sp-pop[hidden]{display:none}" +
			".mes-sp-pop label{font-weight:700;color:#333}.mes-sp-pop label.mes-sp-show{grid-column:1/-1;font-weight:400;display:flex;gap:0.5em;align-items:center;cursor:pointer}.mes-sp-sel{min-width:0;position:relative}.mes-sp-sel select{max-width:100%}.mes-sp-pop select{min-width:0;width:100%;font:inherit;padding:0.35em 0.4em;border:1px solid #9aa7b4;border-radius:0.4em;background:#fff;color:#222}.mes-sp-pop input[type=range]{width:100%}" +
			".mes-sp-row{grid-column:1/-1;display:flex;gap:0.6em}.mes-sp-b{font:inherit;font-weight:700;padding:0.4em 1em;border-radius:0.4em;border:1px solid #2a6db0;background:#2a6db0;color:#fff;cursor:pointer}.mes-sp-b--ghost{background:transparent;color:#2a6db0}" +
			".mes-sp-note{grid-column:1/-1;margin:0;font-size:0.9em;color:#555;min-height:1.2em}" +
			".mes-sp-nat{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:0.4em;align-items:center;font-size:0.92em;color:#333}.mes-sp-chip{font:inherit;padding:0.25em 0.75em;border-radius:1em;border:1px solid #7c5cd6;background:#f1ecff;color:#4c2fa8;cursor:pointer}.mes-sp-chip.is-sel{background:#6d4fd0;color:#fff;border-color:#6d4fd0}" +
			"html body.dark-mode .mes-sp-nat{color:#eef2f6}html body.dark-mode .mes-sp-chip{background:#2a2350;color:#d9ceff;border-color:#8b74e8}html body.dark-mode .mes-sp-chip.is-sel{background:#8b74e8;color:#111}" +
			".mes-sp-toast{position:fixed;left:50%;bottom:1.2em;transform:translateX(-50%);z-index:2147483000;max-width:min(30em,92vw);padding:0.6em 0.9em;border-radius:0.5em;background:#1e2733;color:#fff;font-size:0.92em;box-shadow:0 4px 14px rgba(0,0,0,.3)}" +
			"html body.dark-mode .mes-sp-btn{background:#1c2733;border-color:#4a5d70;color:#9cc8f0}html body.dark-mode .mes-sp-btn:hover{background:#26384a}html body.dark-mode .mes-sp-btn.is-on{background:#6cb6f5;border-color:#6cb6f5;color:#111}" +
			"html body.dark-mode .mes-sp-menu{color:#8cc4f2}html body.dark-mode .mes-sp-pop{background:#1c2733;border-color:#3f5568}html body.dark-mode .mes-sp-pop label{color:#eef2f6}html body.dark-mode .mes-sp-pop select,html body.dark-mode .mes-sp-pop .ss-btn{background:#0f1720;color:#eef2f6;border-color:#3f5568}" +
			"html body.dark-mode .mes-sp-note{color:#b8c4d0}html body.dark-mode .mes-sp-b{background:#6cb6f5;border-color:#6cb6f5;color:#111}html body.dark-mode .mes-sp-b--ghost{background:transparent;color:#9cc8f0}html body.dark-mode .mes-sp-toast{background:#eef2f6;color:#1e2733}";
		document.head.appendChild(s);
	}
	var ICON = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 9.5v5a1 1 0 0 0 1 1h3l4 3.5a.6.6 0 0 0 1-.45V5.45a.6.6 0 0 0-1-.45L8 8.5H5a1 1 0 0 0-1 1zm12.1-2.6a1 1 0 0 0-.2 1.4 6.2 6.2 0 0 1 0 7.4 1 1 0 1 0 1.6 1.2 8.2 8.2 0 0 0 0-9.8 1 1 0 0 0-1.4-.2zm-2.4 2.4a1 1 0 0 0-.1 1.4 2.3 2.3 0 0 1 0 2.6 1 1 0 0 0 1.6 1.2 4.3 4.3 0 0 0 0-5 1 1 0 0 0-1.5-.2z"/></svg>';
	function mkBtn(cls) { var b = document.createElement("button"); b.type = "button"; b.className = "mes-sp-btn" + (cls ? " " + cls : ""); b.innerHTML = ICON; b.title = T("read"); b.setAttribute("aria-label", T("read")); return b; }

	/* readers */
	function txt(el) { return el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : ""; }   // innerText keeps the breaks between blocks
	function tileText(tile) {
		var l = txt(tile.querySelector(".tu-stat__label")), v = txt(tile.querySelector(".tu-stat__value")), s = txt(tile.querySelector(".tu-stat__sub"));
		return [l && v ? l + ": " + v : l || v, s].filter(Boolean).join(". ") + ".";
	}
	var READERS = {
		calc: function () {
			var e = document.getElementById("mc-expr"), l = document.getElementById("mc-live");
			var ex = e ? e.value.trim() : "", r = txt(l).replace(/^=\s*/, "");
			if (!r || /^Not sure|^Unknown|^Unexpected|^Unfinished/.test(r)) return ex;
			return ex ? ex.replace(/\+/g, " + ").replace(/\*/g, " × ").replace(/\//g, " ÷ ").replace(/−/g, " minus ").replace(/\^/g, " to the power of ").replace(/√/g, " square root of ") + " " + T("equals") + " " + r : r;
		}
	};

	/* the menu + panel */
	var pops = [];
	function fillVoices(p) {
		var sel = p.el.querySelector("select"); if (!sel) return;
		var h = '<option value="">' + esc(T("auto")) + "</option>", dv = devVoices();
		if (AIV.length) h += '<optgroup label="' + esc(T("nat")) + '">' + AIV.map(function (x) { return '<option value="ai:' + x[0] + '">' + esc("✨ " + x[1] + " (" + x[2] + ")") + "</option>"; }).join("") + "</optgroup>";   // first: they sound best
		if (dv.length) h += '<optgroup label="' + esc(T("dev")) + '">' + dv.map(function (x) { return '<option value="dev:' + esc(x.voiceURI) + '">' + esc(x.name + (x.localService ? "" : " (" + T("online") + ")")) + "</option>"; }).join("") + "</optgroup>";
		sel.innerHTML = h; sel.value = pref.v; if (sel.value !== pref.v) sel.value = "";
		if (sel.__mesSel && sel.__mesSel.refresh) sel.__mesSel.refresh();
		paintNat(p);
	}
	function paintNat(p) { var b = p.el.querySelectorAll(".mes-sp-chip"); for (var i = 0; i < b.length; i++) b[i].classList.toggle("is-sel", b[i].getAttribute("data-v") === pref.v); }
	function paintMenu(p) {
		var off = p.host.classList.contains("mes-sp-off");
		p.btn.textContent = (off ? "🔇 " : "🔊 ") + T("speak") + " ▾";
		p.btn.title = off ? T("hiddenT") : T("shownT");
		p.btn.setAttribute("aria-expanded", String(!p.el.hidden));
		var c = p.el.querySelector(".mes-sp-show input"); if (c) c.checked = !off;
	}
	function setOff(p, off) {
		p.host.classList.toggle("mes-sp-off", off);
		try { if (off) localStorage.setItem("mes-speak:hide:" + p.key, "1"); else localStorage.removeItem("mes-speak:hide:" + p.key); } catch (e) {}
		if (off) stop(); paintMenu(p);
	}
	var uid = 0;
	function menu(host, key, before, sampleFn) {
		var id = "mes-sp-" + (++uid), bar = document.createElement("div"); bar.className = "mes-sp-bar";
		var btn = document.createElement("button"); btn.type = "button"; btn.className = "mes-sp-menu"; btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-controls", id);
		bar.appendChild(btn);
		var el = document.createElement("div"); el.className = "mes-sp-pop"; el.id = id; el.hidden = true; el.setAttribute("role", "group"); el.setAttribute("aria-label", T("voice"));
		el.innerHTML = '<label class="mes-sp-show"><input type="checkbox"> ' + esc(T("show")) + "</label>" +
			'<label for="' + id + '-v">' + esc(T("voice")) + '</label><div class="mes-sp-sel"><select id="' + id + '-v"></select></div>' +
			(AIV.length ? '<div class="mes-sp-nat"><span>' + esc(T("tryNat")) + '</span> ' + AIV.filter(function (x) { return /^(af_heart|am_michael|bf_emma|bm_george)$/.test(x[0]); }).map(function (x) { return '<button type="button" class="mes-sp-chip" data-v="ai:' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>" : "") +
			'<label for="' + id + '-r">' + esc(T("speed")) + ' <b class="mes-sp-rv"></b></label><input type="range" id="' + id + '-r" min="0.6" max="1.6" step="0.1">' +
			'<div class="mes-sp-row"><button type="button" class="mes-sp-b mes-sp-test">' + esc(T("test")) + '</button><button type="button" class="mes-sp-b mes-sp-b--ghost mes-sp-close">' + esc(T("close")) + '</button></div><p class="mes-sp-note" aria-live="polite"></p>';
		before.parentNode.insertBefore(bar, before); before.parentNode.insertBefore(el, before);
		var p = { host: host, key: key, btn: btn, el: el };
		pops.push(p);
		var sel = el.querySelector("select"), rate = el.querySelector("input[type=range]"), rv = el.querySelector(".mes-sp-rv");
		function sample() { return (sampleFn && sampleFn()) || T("sample"); }
		function close(focus) { el.hidden = true; paintMenu(p); if (focus) btn.focus(); }
		btn.addEventListener("click", function () {
			if (el.hidden) {
				fillVoices(p); rate.value = pref.r; rv.textContent = pref.r.toFixed(1) + "×";
				if (!sel.__ssTried && !root.Capacitor) { sel.__ssTried = 1; var sc = document.createElement("script"); sc.src = "/main_js/select-search.js"; sc.onload = function () { if (root.MESSelect && sel.options.length >= 10) { try { sel.__mesSel = root.MESSelect.enhance(sel, { placeholder: T("search") }); } catch (e) {} } }; document.head.appendChild(sc); }
				el.hidden = false;
			} else el.hidden = true;
			paintMenu(p);
		});
		el.querySelector(".mes-sp-show input").addEventListener("change", function () { setOff(p, !this.checked); });
		el.addEventListener("click", function (e) { var c = e.target.closest && e.target.closest(".mes-sp-chip"); if (!c) return; sel.value = c.getAttribute("data-v"); if (sel.__mesSel && sel.__mesSel.refresh) sel.__mesSel.refresh(); sel.dispatchEvent(new Event("change")); });
		sel.addEventListener("change", function () {
			pref.v = sel.value; savePref(); pickVoice(); note(""); pops.forEach(paintNat);
			if (/^ai:/.test(pref.v) && !ai) aiLoad().then(function () { say(sample(), null); }, function () {}); else say(sample(), null);
		});
		rate.addEventListener("input", function () { pref.r = Math.round(+rate.value * 10) / 10; rv.textContent = pref.r.toFixed(1) + "×"; savePref(); });
		rate.addEventListener("change", function () { say(sample(), null); });
		el.querySelector(".mes-sp-test").addEventListener("click", function () { say(sample(), null); });
		el.querySelector(".mes-sp-close").addEventListener("click", function () { close(true); });
		el.addEventListener("keydown", function (e) { if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); close(true); } });
		var hid = false; try { hid = localStorage.getItem("mes-speak:hide:" + key) === "1"; } catch (e) {}
		setOff(p, hid);
		return p;
	}

	/* attach to a result box */
	function attach(box, o) {
		if (!box || box.__mesSpeak) return; box.__mesSpeak = true; o = o || {};
		css();
		var key = o.key || box.getAttribute("data-mes-speak") || location.pathname;
		var mode = o.read || box.getAttribute("data-mes-speak-read") || "";
		var extraSel = o.extra || box.getAttribute("data-mes-speak-extra");
		var host = o.host || box.closest(".tu") || box.parentNode;
		function extraText() { var x = extraSel && document.querySelector(extraSel); return x && !x.hidden ? txt(x) : ""; }
		if (mode && READERS[mode]) {
			var b = mkBtn(); box.classList.add("mes-sp-host"); box.appendChild(b);
			b.addEventListener("click", function (e) { e.preventDefault(); if (on === b) return stop(); say(READERS[mode](), b); });
			menu(host, key, box, function () { return READERS[mode](); });
			return;
		}
		function tiles() { return box.querySelectorAll(".tu-stat"); }
		function ensure() {
			var list = tiles();
			for (var i = 0; i < list.length; i++) {
				var tl = list[i]; if (tl.querySelector(".mes-sp-btn")) continue;
				tl.classList.add("mes-sp-host"); tl.appendChild(mkBtn());
			}
		}
		box.addEventListener("click", function (e) {
			var b = e.target.closest && e.target.closest(".mes-sp-btn"); if (!b || !box.contains(b)) return;
			e.preventDefault(); e.stopPropagation();
			if (on === b) return stop();
			var tl = b.closest(".tu-stat"), text = tileText(tl);
			if (tl === tiles()[0]) { var ex = extraText(); if (ex) text += " " + ex; }
			say(text, b);
		});
		ensure();
		new MutationObserver(function () { ensure(); }).observe(box, { childList: true, subtree: false });
		menu(host, key, box, function () { var f = tiles()[0]; return f && txt(f.querySelector(".tu-stat__value")) ? tileText(f) : ""; });
	}
	function auto() { var l = document.querySelectorAll("[data-mes-speak]"); for (var i = 0; i < l.length; i++) attach(l[i]); }
	root.MESSpeak = { attach: attach, say: say, stop: stop, aiText: aiText, tileText: tileText, pref: pref };
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto); else auto();
})(window);
