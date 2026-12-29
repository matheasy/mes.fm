/* One electron-builder set-up for every app: MES_APP=<id> npx electron-builder --mac | --win | --mac mas (release.sh does it) */
"use strict";
const fs = require("fs"), path = require("path"), A = require("./app-info")(process.env.MES_APP), gen = path.join(A.out, "build"), rel = p => path.relative(__dirname, p);
if (!fs.existsSync(path.join(A.out, "www", "index.html"))) throw new Error("run: python3 build-www.py " + A.id);
fs.mkdirSync(gen, { recursive: true });
fs.writeFileSync(path.join(gen, "entitlements.mas.plist"), A.masPlist); fs.writeFileSync(path.join(gen, "entitlements.mac.plist"), A.macPlist); fs.writeFileSync(path.join(gen, "installer.nsh"), A.nsh);
const WHO = "Mathiew Estepho (BS5YQPDA5X)", icon = rel(path.join(A.dir, "icon.png")), info = Object.assign({ CFBundleDocumentTypes: A.docTypes }, A.tray ? { LSAppNapIsDisabled: true } : {} /* goes on with its window closed */, A.media && A.media.mic ? { NSMicrophoneUsageDescription: A.media.mic, NSAudioCaptureUsageDescription: A.media.sys || A.media.mic } : {}, A.media && A.media.cam ? { NSCameraUsageDescription: A.media.cam } : {});
module.exports = {
	appId: A.appId, productName: A.name, copyright: "Math Easy Solutions", buildVersion: A.build || A.version, electronLanguages: ["en", "en-US"],
	extraMetadata: { name: "mes-" + A.id + "-desktop", productName: A.name, version: A.version, description: A.desc, homepage: A.web, dependencies: {} },
	directories: { output: rel(path.join(A.out, "dist")), buildResources: rel(gen) },
	files: ["src/**", { from: rel(path.join(A.out, "www")), to: "www", filter: ["**/*"] }, "package.json", "!node_modules/**"],
	asarUnpack: ["src/*.node"],   /* a real file, so it gets signed */
	mac: { category: A.category, target: [{ target: "dmg" }], icon, hardenedRuntime: true, entitlements: rel(path.join(gen, "entitlements.mac.plist")), entitlementsInherit: rel(path.join(gen, "entitlements.mac.plist")), extendInfo: info, identity: WHO, gatekeeperAssess: false, notarize: true },
	dmg: { artifactName: A.file + "-${version}-mac-${arch}.dmg", sign: true },
	win: { target: [{ target: "nsis", arch: ["x64"] }], icon, signAndEditExecutable: false, artifactName: A.file + "-Setup-${version}.${ext}" },
	nsis: { oneClick: false, allowToChangeInstallationDirectory: true, perMachine: false, createDesktopShortcut: true, shortcutName: A.name, include: rel(path.join(gen, "installer.nsh")), differentialPackage: false },
	mas: { type: "distribution", category: A.category, entitlements: rel(path.join(gen, "entitlements.mas.plist")), entitlementsInherit: "build/entitlements.mas.inherit.plist", provisioningProfile: rel(path.join(A.dir, "store.provisionprofile")), hardenedRuntime: false, icon, extendInfo: Object.assign(A.crypto ? {} : { ITSAppUsesNonExemptEncryption: false }, info), artifactName: A.file + "-${version}-mas-${arch}.${ext}", identity: WHO },
	afterPack: "after-pack.js"
};
