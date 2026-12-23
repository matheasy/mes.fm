/* node tool_apps_src/key-names-tests.js */
"use strict";
const K = require("../mes.fm/main_js/key-names.js"); let n = 0, bad = 0;
[["Undo (Ctrl+Z)", "Undo (Cmd+Z)", "Undo (Windows+Z)"], ["press Ctrl+V (Cmd+V on a Mac) and", "press Cmd+V and", "press Windows+V and"], ["Shift- or Ctrl/Cmd-click", "Shift- or Cmd-click", "Shift- or Windows-click"],
["Ctrl, Cmd and Alt keys", "Cmd and Option keys", "Windows and Alt keys"], ["⌘Shift+Z", "⌘Shift+Z", "Windows+Shift+Z"], ["⌘⇧A", "⌘⇧A", "Windows+Shift+A"], ["⌃⌥C", "⌃⌥C", "Ctrl+Alt+C"], ["Alt+drag end", "Option+drag end", "Alt+drag end"],
["Alt-click", "Option-click", "Alt-click"], ["Alt+↑", "Option+↑", "Alt+↑"], ["Alt version.mp4", "Alt version.mp4", "Alt version.mp4"], ["Z, Ctrl + wheel", "Z, Cmd + wheel", "Z, Windows + wheel"], ["Control the video", "Control the video", "Control the video"], ["Alt", "Option", "Alt"]]
	.forEach(([s, m, p]) => { [[K.text(s, false), m], [K.text(s, true), p]].forEach(([a, b]) => { n++; if (a !== b) { bad++; console.log("FAIL", s, "->", a, "want", b); } }); });
console.log(n - bad + "/" + n + " passed"); if (bad) process.exit(1);
