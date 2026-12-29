/* What the packaging steps need to know about one app, all from apps/<id>/app.json (name, version, file types). */
"use strict";
const fs = require("fs"), path = require("path"), HERE = __dirname, TEAM = "BS5YQPDA5X";
module.exports = function (id) {
	if (!id || !fs.existsSync(path.join(HERE, "apps", id, "app.json"))) throw new Error("Say which app: MES_APP=<" + fs.readdirSync(path.join(HERE, "apps")).join("|") + ">");
	const A = JSON.parse(fs.readFileSync(path.join(HERE, "apps", id, "app.json"), "utf8")); A.dir = path.join(HERE, "apps", id); A.out = path.join(HERE, "out", id); A.key = A.name.replace(/[^A-Za-z0-9]/g, "");
	A.types = A.types || [];   /* a bundle of tools opens no files */
	A.exts = A.types.reduce((a, t) => a.concat(t.exts), []);
	/* Mac: by the system's own type where it has one, and by the ending too (types like Markdown belong to no program on a new Mac) */
	A.docTypes = A.types.map(t => Object.assign({ CFBundleTypeName: t.name, CFBundleTypeRole: t.role || "Editor", LSHandlerRank: t.rank || "Alternate" }, t.uti ? { LSItemContentTypes: t.uti } : { CFBundleTypeExtensions: t.exts }))
		.concat(A.types.filter(t => t.uti && t.exts.length).map(t => ({ CFBundleTypeName: t.name, CFBundleTypeRole: t.role || "Editor", LSHandlerRank: t.rank || "Alternate", CFBundleTypeExtensions: t.exts })));
	const plist = keys => '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n' + keys.map(k => "<key>" + k[0] + "</key>" + (k[1] === true ? "<true/>" : k[1])).join("\n") + "\n</dict></plist>\n";
	const media = A.media ? (A.media.mic ? [["com.apple.security.device.audio-input", true]] : []).concat(A.media.cam ? [["com.apple.security.device.camera", true]] : []) : [], id0 = TEAM + "." + A.appId;
	A.masPlist = plist([["com.apple.security.app-sandbox", true], ["com.apple.application-identifier", "<string>" + id0 + "</string>"], ["com.apple.developer.team-identifier", "<string>" + TEAM + "</string>"], ["com.apple.security.application-groups", "<array><string>" + id0 + "</string></array>"],
		["com.apple.security.files.user-selected.read-write", true], ["com.apple.security.files.downloads.read-write", true], ["com.apple.security.files.bookmarks.app-scope", true], ["com.apple.security.print", true], ["com.apple.security.cs.allow-jit", true]].concat([["com.apple.security.network.client", true]], media));
	A.macPlist = plist([["com.apple.security.cs.allow-jit", true], ["com.apple.security.cs.allow-unsigned-executable-memory", true], ["com.apple.security.cs.disable-library-validation", true]].concat(media));
	const x = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	/* Windows installer: known to "Open with" and Settings > Default apps for every type, without taking any over */
	const C = "Software\\Classes\\", cap = "Software\\Math Easy Solutions\\" + A.name, W = (k, n, v) => '  WriteRegStr SHCTX "' + k + '" "' + n + "\" '" + v + "'", ins = [], un = [], run = '"$INSTDIR\\${APP_EXECUTABLE_FILENAME}" "%1"';
	A.types.forEach((t, i) => { const pid = A.key + ".Type" + (i + 1); ins.push(W(C + pid, "", t.name), W(C + pid + "\\DefaultIcon", "", "$INSTDIR\\resources\\app.ico"), W(C + pid + "\\shell\\open\\command", "", run)); un.push('  DeleteRegKey SHCTX "' + C + pid + '"');
		t.exts.forEach(e => { ins.push(W(C + "." + e + "\\OpenWithProgids", pid, ""), W(cap + "\\Capabilities\\FileAssociations", "." + e, pid), W(C + "Applications\\${APP_EXECUTABLE_FILENAME}\\SupportedTypes", "." + e, "")); un.push('  DeleteRegValue SHCTX "' + C + "." + e + '\\OpenWithProgids" "' + pid + '"'); }); });
	ins.push(W(C + "Applications\\${APP_EXECUTABLE_FILENAME}\\shell\\open\\command", "", run), W(cap + "\\Capabilities", "ApplicationName", A.name), W(cap + "\\Capabilities", "ApplicationDescription", A.desc.replace(/'/g, "")), W("Software\\RegisteredApplications", A.name, cap + "\\Capabilities"));
	un.push('  DeleteRegKey SHCTX "' + C + 'Applications\\${APP_EXECUTABLE_FILENAME}"', '  DeleteRegKey SHCTX "' + cap + '"', '  DeleteRegValue SHCTX "Software\\RegisteredApplications" "' + A.name + '"');
	const tell = "  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'";
	if (!A.types.length) { ins.length = un.length = 0; }
	A.nsh = "; made by app-info.js from app.json\n!macro customInstall\n" + ins.concat(tell).join("\n") + "\n!macroend\n\n!macro customUnInstall\n" + un.concat(tell).join("\n") + "\n!macroend\n";
	/* Microsoft Store: one association per type; its name may only hold a-z, 0-9, . - _ ; browsers' own types can't be claimed */
	A.msixTypes = A.types.map((t, i) => '        <uap:Extension Category="windows.fileTypeAssociation">\n          <uap:FileTypeAssociation Name="' + A.id + "-type" + (i + 1) + '">\n            <uap:DisplayName>' + x(t.name) + "</uap:DisplayName>\n            <uap:SupportedFileTypes>" + t.exts.map(e => "<uap:FileType>." + e + "</uap:FileType>").join("") + "</uap:SupportedFileTypes>\n          </uap:FileTypeAssociation>\n        </uap:Extension>").join("\n");
	A.x = x; return A;
};
if (require.main === module) { const A = module.exports(process.argv[2]); console.log(JSON.stringify(A)); }
