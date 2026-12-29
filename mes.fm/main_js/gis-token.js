/* the page /gis-token (see gis-token.html and gdrive.away in cloud-files.js). Same Google app id as cloud-files.js. */
(function () {
	"use strict";
	var t = document.getElementById("t"), b = document.getElementById("b"), again = /[?&]again=1/.test(location.search);
	function put(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
	function done(err) { put("mes-cloud:gis", err ? { error: err } : { ok: 1 }); t.textContent = err || "Connected. You can close this window."; b.textContent = "Close"; b.onclick = function () { window.close(); }; if (!err) setTimeout(function () { window.close(); }, 700); }
	b.onclick = function () {
		if (!window.google || !google.accounts) { t.textContent = "Google's sign-in did not load. Check the connection (or an ad blocker) and reload this page."; return; }
		google.accounts.oauth2.initTokenClient({ client_id: "604980806442-dlqf3ur1qohoe67sc5i70qu4is9sfva9.apps.googleusercontent.com", scope: "https://www.googleapis.com/auth/drive.file",
			callback: function (j) { if (j.error || !j.access_token) return done(j.error_description || j.error || "Google sign-in failed."); put("mes-cloud:tok:gdrive", { a: j.access_token, e: Date.now() + (j.expires_in || 3600) * 1000, r: "" }); done(); },
			error_callback: function (e) { done((e && e.message) || "The Google window was closed."); } }).requestAccessToken({ prompt: again ? "" : "consent" });
	};
	var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; document.head.appendChild(s);
})();
