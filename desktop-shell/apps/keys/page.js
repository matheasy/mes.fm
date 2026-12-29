/* MES Keys: menus, File > Open, double-click on a vault, closing. The page keeps the vault itself (tool_apps_src/keys/app.js). */
(function () {
	"use strict";
	if (!window.MESDesk) return; var st = window.KVState, act = window.KVAct;
	function say(t) { var e = document.getElementById("kv-toast"); e.textContent = t; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000); }
	function open(f) { return function () { if (!st().open) return say("Unlock the vault first."); if (!document.querySelector(".kv-modal")) act(f); }; }
	function usable(k) { return st().open; }
	MESDesk.app({
		doc: function () { return st().has ? { name: st().name.replace(/\.meskeys$/, "") } : null; }, empty: function () { return false; }, toast: say,
		dirty: function () { return st().loose && !st().demo; }, isOpen: function () { return null; }, show: function () { },
		openPath: function (p, name) {
			return MESDesk.call("read", p).then(function (r) {
				var f = new File([r.bytes], name); if (!/\.meskeys$/i.test(name) || !st().open) return window.KVTake([f]);
				return MESDesk.call("ask", { message: "Lock the open vault and open “" + name + "”?", buttons: ["Lock and Open", "Cancel"], def: 0, cancel: 1 }).then(function (n) { if (n) return; act("lock"); window.KVTake([f]); });
			});
		},
		save: function () { if (!st().has || st().demo) return false; return Promise.resolve(act("savecopy")).then(function () { return !st().loose; }); },
		can: function () { var o = st().open; return { save: st().has && !st().demo, "save-as": o, undo: true, redo: true, find: false, "zoom-in": false, "zoom-out": false, fit: false, paper: o, check: o, text: o, file: o, photo: o, "vault-lock": o }; },
		openButtons: [], menuKeys: "opwslt",
		cmd: { "save-as": open("usb"), paper: open("printlock"), check: open("check"), text: open("text"), file: open("file"), photo: open("photo"), "vault-lock": function () { if (st().open) act("lock"); } }
	});
})();
