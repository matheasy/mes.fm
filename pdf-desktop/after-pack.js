/* electron-builder afterPack: gives the Windows program its own icon, name and version. electron-builder's own way (signAndEditExecutable)
   needs Wine on a Mac; without this "Open with" and Task Manager would show the Electron logo and "Electron". resedit = plain JavaScript. */
"use strict";
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
module.exports = async function (ctx) {
	if (ctx.electronPlatformName !== "win32") return;
	const R = require("resedit"), info = ctx.packager.appInfo, exe = path.join(ctx.appOutDir, info.productFilename + ".exe"), ico = path.join(ctx.appOutDir, "resources", "mes-pdf.ico");
	execFileSync("python3.14", ["-c", "from PIL import Image;import sys;Image.open(sys.argv[1]).convert('RGBA').crop((100,100,924,924)).resize((256,256),Image.LANCZOS).save(sys.argv[2],sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])", path.join(__dirname, "build", "icon.png"), ico]);
	const e = R.NtExecutable.from(fs.readFileSync(exe)), res = R.NtExecutableResource.from(e), v = R.Resource.VersionInfo.fromEntries(res.entries)[0], lang = v.getAllLanguagesForStringValues()[0];
	const groups = R.Resource.IconGroupEntry.fromEntries(res.entries), icons = R.Data.IconFile.from(fs.readFileSync(ico)).icons.map(i => i.data);
	R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, groups[0].id, groups[0].lang, icons);
	const ver = info.version.split(".").map(Number); v.setFileVersion(ver[0], ver[1], ver[2], 0); v.setProductVersion(ver[0], ver[1], ver[2], 0);
	v.setStringValues(lang, { FileDescription: "MES PDF", ProductName: "MES PDF", CompanyName: "Math Easy Solutions", LegalCopyright: "Math Easy Solutions", OriginalFilename: "MES PDF.exe", InternalName: "MES PDF" });
	v.outputToResourceEntries(res.entries); res.outputResource(e); fs.writeFileSync(exe, Buffer.from(e.generate()));
};
