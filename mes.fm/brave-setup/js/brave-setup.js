/* Pure part of mes.fm/brave-setup: the steps, and the files that switch a Brave feature off for the whole computer (Brave's own policies).
   Names come from Brave's help pages (Group Policy; hide or disable features) and from Brave 157.1.99 (its menus), 2026-12-29. Tests: node tool_apps_src/brave-setup-tests.js */
(function (g) {
    "use strict";
    /* p = part of the drawn window that goes away with this step */
    var STEPS = [
        { g: "Clean toolbar", id: "wallet", p: "wallet", t: "Hide Wallet", h: "Right-click the wallet icon at the top right, then <b>Hide</b>. Or: Settings → Appearance → Customize Toolbar → switch off <b>Wallet</b>." },
        { g: "Clean toolbar", id: "leo", p: "leo", t: "Hide Leo AI", h: "Right-click the Leo icon, then <b>Hide</b>, or switch off <b>Leo AI</b> in Customize Toolbar. To stop it in right-click menus and the address bar too, look for <b>Show Leo in the context menu on websites</b> in Settings → Leo." },
        { g: "Clean toolbar", id: "rewards", p: "rewards", t: "Hide Rewards", h: "Right-click the triangle in the address bar, then <b>Hide</b>, or switch off <b>Brave Rewards</b> in Customize Toolbar. Rewards pays and shows ads only if you joined it. If you did: Settings → Rewards → Ads Settings, switch every ad off." },
        { g: "Clean toolbar", id: "vpn", p: "vpn", t: "Hide VPN", h: "Right-click the VPN button, then <b>Hide</b>, or switch off <b>VPN</b> in Customize Toolbar. It is a paid extra; the browser works the same without it." },
        { g: "Clean toolbar", id: "side", p: "side", t: "Hide the sidebar", h: "Settings → Appearance → <b>Show Sidebar</b> → Never. Also switch off <b>Sidebar</b> in Customize Toolbar. If you like the sidebar, right-click single icons in it to remove them." },
        { g: "Calm new tab", id: "sponsored", p: "sponsored", t: "No sponsored pictures", h: "Open a new tab → <b>Customize</b> (bottom right) → Background → switch off <b>Show Sponsored Images</b>. Nicer still: switch off <b>Show Background Images</b> or pick a plain colour." },
        { g: "Calm new tab", id: "news", p: "news", t: "No news feed", h: "New tab → <b>Customize</b> → Brave News → switch off <b>Show Brave News</b>. Switch off its toolbar button in Customize Toolbar." },
        { g: "Calm new tab", id: "cards", p: "cards", t: "No VPN, Talk and Rewards cards", h: "New tab → <b>Customize</b> → <b>Cards</b> → off. Or press the ⋮ on one card and hide just that one." },
        { g: "Calm new tab", id: "stats", p: "stats", t: "No statistics (if you don’t care)", h: "New tab → <b>Customize</b> → switch off <b>Show Brave Stats</b>. The blocking itself keeps working." },
        { g: "Private", id: "telemetry", p: "", t: "Send nothing to Brave", h: "Settings → Privacy and security → Data collection. Switch off <b>Allow privacy-preserving product analytics (P3A)</b>, <b>Automatically send daily usage ping to Brave</b> and <b>Automatically send diagnostic reports</b>. In Settings → Search engine, leave <b>Web Discovery Project</b> off." },
        { g: "Private", id: "shields", p: "", t: "Leave Shields on", h: "Shields (the lion in the address bar) is the reason to use Brave: it blocks ads and trackers. If one site breaks, press the lion and switch it off for that site only." },
        { g: "Handy", id: "bar", p: "+bar", t: "Show your bookmarks bar", h: "Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> (Mac: <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>). Then keep a copy of your bookmarks outside the browser: <a href='/fav#bookmarks'>My bookmarks</a> on mes.fm/fav brings in the exported file and saves it in your own folder or cloud." },
        { g: "Handy", id: "memory", p: "", t: "Use less memory", h: "Settings → System → <b>Memory Saver</b> on. Tabs you have not looked at for a while go to sleep and wake up when you press them." },
        { g: "Handy", id: "ext", p: "+ext", t: "Add the extensions you want", h: "Pick from the MES extensions below. After adding one, press the puzzle piece and pin it." }
    ];
    /* k: [policy name, value that switches the feature off] */
    var OFF = [
        { id: "wallet", t: "Wallet", k: [["BraveWalletDisabled", true]] }, { id: "rewards", t: "Rewards", k: [["BraveRewardsDisabled", true]] },
        { id: "vpn", t: "VPN", k: [["BraveVPNDisabled", true]] }, { id: "leo", t: "Leo AI", k: [["BraveAIChatEnabled", false]] },
        { id: "news", t: "News", k: [["BraveNewsDisabled", true]] }, { id: "talk", t: "Talk", k: [["BraveTalkDisabled", true]] },
        { id: "telemetry", t: "Reports to Brave", k: [["BraveP3AEnabled", false], ["BraveStatsPingEnabled", false], ["BraveWebDiscoveryEnabled", false]] },
        { id: "tor", t: "Tor windows", k: [["TorDisabled", true]] }, { id: "speedreader", t: "Speedreader", k: [["BraveSpeedreaderEnabled", false]] },
        { id: "wayback", t: "Wayback Machine prompt", k: [["BraveWaybackMachineEnabled", false]] }, { id: "playlist", t: "Playlist", k: [["BravePlaylistEnabled", false]] }
    ];
    function keys(ids) { return OFF.filter(function (o) { return ids.indexOf(o.id) >= 0; }).reduce(function (a, o) { return a.concat(o.k); }, []); }
    var PL = '"/Library/Managed Preferences/com.brave.Browser.plist"', KEY = "HKEY_LOCAL_MACHINE\\Software\\Policies\\BraveSoftware\\Brave";
    /* {name, text} of the file (Windows, Linux) or the commands (Mac); undo = the same thing backwards */
    function make(os, ids, undo) {
        var k = keys(ids); if (!k.length) return { name: "", text: "" };
        if (os === "win") return { name: undo ? "brave-extras-back-on.reg" : "brave-extras-off.reg", text: "Windows Registry Editor Version 5.00\r\n\r\n[" + KEY + "]\r\n" + k.map(function (x) { return '"' + x[0] + '"=' + (undo ? "-" : "dword:0000000" + (x[1] ? 1 : 0)); }).join("\r\n") + "\r\n" };
        if (os === "linux") { var o = {}; k.forEach(function (x) { o[x[0]] = x[1]; }); return undo ? { name: "", text: "sudo rm /etc/brave/policies/managed/mes-brave.json\n" } : { name: "mes-brave.json", text: JSON.stringify(o, null, 2) + "\n" }; }
        var pb = function (c) { return "sudo /usr/libexec/PlistBuddy -c \"" + c + "\" " + PL; };
        return { name: "", text: (undo ? [] : ['sudo mkdir -p "/Library/Managed Preferences"', 'sudo chown root:wheel "/Library/Managed Preferences"', 'sudo chmod 755 "/Library/Managed Preferences"']).concat(k.map(function (x) { return pb(undo ? "Delete :" + x[0] : "Add :" + x[0] + " bool " + x[1]); }), ["sudo killall cfprefsd"]).join("\n") + "\n" };
    }
    var api = { STEPS: STEPS, OFF: OFF, keys: keys, make: make };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else g.MESBrave = api;
})(typeof window !== "undefined" ? window : this);

(function () {
    "use strict";
    var B = window.MESBrave, KEY = "mes-brave:v1"; function $(id) { return document.getElementById("bs-" + id); } if (!B || !$("steps")) return;
    var S; try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
    S.done = S.done && typeof S.done === "object" ? S.done : {}; S.off = Array.isArray(S.off) ? S.off : ["wallet", "rewards", "vpn", "leo", "news", "talk", "telemetry"];
    if (!/^(win|mac|linux)$/.test(S.os)) S.os = /Mac/.test(navigator.platform) ? "mac" : /Linux/.test(navigator.platform) ? "linux" : "win";
    var peek = false, undo = false;
    function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* blocked */ } }
    var g = ""; $("steps").innerHTML = B.STEPS.map(function (s) { var h = s.g !== g ? "<h3>" + s.g + "</h3>" : ""; g = s.g; return h + '<div class="bs-step" id="bs-s-' + s.id + '"><label><input type="checkbox" data-s="' + s.id + '"> <b>' + s.t + "</b></label><p>" + s.h + "</p></div>"; }).join("");
    $("offs").innerHTML = B.OFF.map(function (o) { return '<label><input type="checkbox" data-o="' + o.id + '"> ' + o.t + "</label>"; }).join("");
    function paint() {
        var n = 0; B.STEPS.forEach(function (s) {
            var d = !!S.done[s.id], show = d || peek; if (d) n++; $("s-" + s.id).classList.toggle("is-done", d); $("s-" + s.id).querySelector("input").checked = d;
            if (!s.p) return; if (s.p.charAt(0) === "+") { $("win").querySelector('[data-gain="' + s.p.slice(1) + '"]').classList.toggle("is-in", show); return; }
            var el = $("win").querySelector('[data-p="' + s.p + '"]'); el.classList.toggle("is-gone", show); el.tabIndex = show ? -1 : 0; el.setAttribute("aria-hidden", String(show));
        });
        $("win").classList.toggle("is-quiet", !$("win").querySelector(".bs-page [data-p]:not(.is-gone)"));
        $("fill").style.width = n / B.STEPS.length * 100 + "%"; $("count").textContent = n === B.STEPS.length ? "All done" : n + " of " + B.STEPS.length + " done"; $("peek").setAttribute("aria-pressed", String(peek)); $("peek").textContent = peek ? "Back to my progress" : "Show the end result";
    }
    $("steps").onchange = function (e) { var id = e.target.dataset.s; if (!id) return; if (e.target.checked) S.done[id] = 1; else delete S.done[id]; save(); paint(); };
    $("win").onclick = function (e) { var b = e.target.closest("[data-p]"), s = b && B.STEPS.filter(function (x) { return x.p === b.dataset.p; })[0]; if (!s) return; var el = $("s-" + s.id); el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.remove("is-hit"); void el.offsetWidth; el.classList.add("is-hit"); el.querySelector("input").focus({ preventScroll: true }); };
    $("peek").onclick = function () { peek = !peek; paint(); }; $("reset").onclick = function () { S.done = {}; peek = false; save(); paint(); };

    var HOW = {
        win: ["Download the file and double-click it. Windows asks twice; say Yes.", "Close Brave completely and open it again."],
        mac: ["Open <b>Terminal</b> (press Cmd+Space, type Terminal).", "Copy the lines below, paste them, press Return and type your Mac password when asked.", "Close Brave completely (Cmd+Q) and open it again."],
        linux: ["Download the file, then move it: <code>sudo mkdir -p /etc/brave/policies/managed &amp;&amp; sudo mv ~/Downloads/mes-brave.json /etc/brave/policies/managed/</code>", "Close Brave completely and open it again."]
    };
    function files() {
        var f = B.make(S.os, S.off, undo), how = S.os === "linux" && undo ? ["Run this line in a terminal.", "Close Brave completely and open it again."] : HOW[S.os];
        document.querySelectorAll("#bs-offs input").forEach(function (i) { i.checked = S.off.indexOf(i.dataset.o) >= 0; }); document.querySelectorAll("#bs-os [data-os]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.os === S.os)); }); $("undo").setAttribute("aria-pressed", String(undo));
        $("how").innerHTML = how.concat(["Type <code>brave://policy</code> in the address bar to see what is in effect."]).map(function (x) { return "<li>" + x + "</li>"; }).join("");
        $("code").textContent = f.text || "Tick at least one thing above."; $("dl").hidden = !f.name; $("copy").disabled = !f.text; return f;
    }
    $("offs").onchange = function () { S.off = [].filter.call(document.querySelectorAll("#bs-offs input"), function (i) { return i.checked; }).map(function (i) { return i.dataset.o; }); save(); files(); };
    $("os").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.os) { S.os = b.dataset.os; save(); } else undo = !undo; files(); };
    $("dl").onclick = function () { var f = files(), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([f.text], { type: "text/plain" })); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); };
    $("copy").onclick = function () { var b = this, r = document.createRange(); r.selectNodeContents($("code")); function say(t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy"; }, 1800); } (navigator.clipboard ? navigator.clipboard.writeText($("code").textContent) : Promise.reject()).then(function () { say("Copied"); }, function () { var s = getSelection(); s.removeAllRanges(); s.addRange(r); say("Selected: copy it now"); }); };
    paint(); files();
    window.addEventListener("load", function () { if (window.MESPanel) MESPanel.add($("card"), { bar: $("bar"), title: "Your Brave" }); });
})();
