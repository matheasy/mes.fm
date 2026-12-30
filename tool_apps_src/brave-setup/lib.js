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
