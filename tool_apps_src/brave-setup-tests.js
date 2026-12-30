// node tool_apps_src/brave-setup-tests.js
const A = require("assert"), B = require("./brave-setup/lib.js"); let n = 0; const t = (m, f) => { f(); n++; };
const all = B.OFF.map(o => o.id);
t("ids are unique", () => { A.equal(new Set(B.STEPS.map(s => s.id)).size, B.STEPS.length); A.equal(new Set(all).size, all.length); });
t("nothing chosen, nothing made", () => ["win", "mac", "linux"].forEach(o => A.equal(B.make(o, [], false).text, "")));
t("windows on and off", () => { const x = B.make("win", ["wallet", "leo"]).text; A.ok(x.startsWith("Windows Registry Editor Version 5.00\r\n\r\n[HKEY_LOCAL_MACHINE\\Software\\Policies\\BraveSoftware\\Brave]\r\n")); A.ok(x.includes('"BraveWalletDisabled"=dword:00000001')); A.ok(x.includes('"BraveAIChatEnabled"=dword:00000000')); A.equal(x.split("dword").length, 3); });
t("windows undo removes only the values, never the key", () => { const x = B.make("win", all, true).text; A.ok(!x.includes("[-")); A.ok(!x.includes("dword")); A.equal(x.split('"=-').length - 1, B.keys(all).length); });
t("mac undo mirrors every key", () => { const a = B.make("mac", all).text, u = B.make("mac", all, true).text; B.keys(all).forEach(([k, v]) => { A.ok(a.includes("Add :" + k + " bool " + v)); A.ok(u.includes("Delete :" + k + '"')); }); A.ok(!/rm /.test(a + u)); });
t("linux is JSON", () => A.deepEqual(JSON.parse(B.make("linux", ["telemetry", "tor"]).text), { BraveP3AEnabled: false, BraveStatsPingEnabled: false, BraveWebDiscoveryEnabled: false, TorDisabled: true }));
console.log(n + " brave-setup checks passed");
