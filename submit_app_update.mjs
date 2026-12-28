// submit_app_update.mjs -- sends a new iPhone version of a MES app to App Review, all by API (no website sign-in).
// node submit_app_update.mjs <app-folder> <App Store id> <version>           = only say where it stands
// node submit_app_update.mjs <app-folder> <App Store id> <version> --apply   = create the version, write description / What's new / notes from
//   <app-folder>/store/listing.md, attach the newest uploaded build of that version, submit with automatic release (safe to run again)
//   --news-only = keep the description that is on the store (for apps whose listing.md is the Android text); listing.md then only needs "## What's new in ..."
//   --pictures = also replace the store pictures by store/ios/iphone-1..5.png and iphone63-1..5.png
// Upload the build first: xcrun altool --upload-app -t ios -f App.ipa --apiKey ... --apiIssuer ... It never touches a version that is still in review.
// Key: ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 (never commit it).
import crypto from "crypto"; import fs from "fs"; import os from "os";
const [DIR, APP, VER] = process.argv.slice(2), APPLY = process.argv.includes("--apply"), PICS = process.argv.includes("--pictures"), KEEP = process.argv.includes("--news-only");
if (!VER) { console.log("usage: node submit_app_update.mjs <app-folder> <App Store id> <version> [--apply] [--pictures]"); process.exit(1); }
const md = fs.readFileSync(DIR + "/store/listing.md", "utf8"), sec = (re) => { const m = md.match(new RegExp("^## " + re + "[^\\n]*\\n+([\\s\\S]*?)(?=\\n## |$(?![\\s\\S]))", "m")); return m ? m[1].trim() : ""; };
const DESC = sec("Full description"), NEWS = sec("What's new in " + VER.replace(/\./g, "\\.")), NOTES = sec("App Review notes");
if ((!DESC && !KEEP) || !NEWS) { console.log("STOP: listing.md needs '## Full description' and \"## What's new in " + VER + '"'); process.exit(1); }
const kid = "PAZX29S7Z3", iss = "48353edb-bcf4-474b-9942-58d13d645de4", b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = () => { const now = Math.floor(Date.now() / 1e3), h = b({ alg: "ES256", kid, typ: "JWT" }) + "." + b({ iss, iat: now, exp: now + 900, aud: "appstoreconnect-v1" }); return h + "." + crypto.sign("sha256", Buffer.from(h), { key: fs.readFileSync(os.homedir() + `/.appstoreconnect/private_keys/AuthKey_${kid}.p8`), dsaEncoding: "ieee-p1363" }).toString("base64url"); };
const jwt = token(), die = (m) => { console.log(DIR + ": " + m); process.exit(0); };
async function api(m, p, data) { const r = await fetch("https://api.appstoreconnect.apple.com/v1/" + p, { method: m, headers: { authorization: "Bearer " + jwt, "content-type": "application/json" }, body: data && JSON.stringify({ data }) }), t = await r.text(); if (!r.ok) { console.log("FAILED", m, p, r.status, t.slice(0, 1200)); process.exit(1); } return t ? JSON.parse(t).data : null; }
const all = await api("GET", `apps/${APP}/appStoreVersions?limit=20&filter[platform]=IOS`), st = (v) => v.attributes.appStoreState, over = ["READY_FOR_SALE", "REPLACED_WITH_NEW_VERSION"];
let v = all.find((x) => x.attributes.versionString === VER);
if (v && st(v) !== "PREPARE_FOR_SUBMISSION") die(`${VER} is ${st(v)}`);
const other = all.find((x) => x !== v && !over.includes(st(x))); if (other) die(`WAIT: ${other.attributes.versionString} is ${st(other)}`);
const build = (await api("GET", `builds?filter[app]=${APP}&filter[preReleaseVersion.version]=${VER}&filter[preReleaseVersion.platform]=IOS&sort=-uploadedDate&limit=1`))[0];
if (!build || build.attributes.processingState !== "VALID") die("STOP: build " + (build ? build.attributes.version + " " + build.attributes.processingState : "not there yet"));
if (!APPLY) die(`READY: ${VER} build ${build.attributes.version}; run again with --apply`);
if (!v) v = await api("POST", "appStoreVersions", { type: "appStoreVersions", attributes: { platform: "IOS", versionString: VER, releaseType: "AFTER_APPROVAL" }, relationships: { app: { data: { type: "apps", id: APP } } } });
const locs = await api("GET", `appStoreVersions/${v.id}/appStoreVersionLocalizations`);
for (const l of locs) await api("PATCH", "appStoreVersionLocalizations/" + l.id, { type: "appStoreVersionLocalizations", id: l.id, attributes: KEEP ? { whatsNew: NEWS } : { whatsNew: NEWS, description: DESC } });
const rd = await api("GET", `appStoreVersions/${v.id}/appStoreReviewDetail`); if (rd && !KEEP && NOTES && NOTES.length <= 4000) await api("PATCH", "appStoreReviewDetails/" + rd.id, { type: "appStoreReviewDetails", id: rd.id, attributes: { notes: NOTES } });
if (PICS) { const SETS = { APP_IPHONE_67: "iphone-", APP_IPHONE_61: "iphone63-" };
	for (const l of locs) for (const q of await api("GET", `appStoreVersionLocalizations/${l.id}/appScreenshotSets`)) { const pre = SETS[q.attributes.screenshotDisplayType]; if (!pre) { console.log("pictures left alone:", q.attributes.screenshotDisplayType); continue; }
		for (const o of await api("GET", `appScreenshotSets/${q.id}/appScreenshots`)) await api("DELETE", "appScreenshots/" + o.id);
		for (let i = 1; i <= 5; i++) { const f = pre + i + ".png", d = fs.readFileSync(DIR + "/store/ios/" + f), x = await api("POST", "appScreenshots", { type: "appScreenshots", attributes: { fileName: f, fileSize: d.length }, relationships: { appScreenshotSet: { data: { type: "appScreenshotSets", id: q.id } } } });
			for (const u of x.attributes.uploadOperations) { const r = await fetch(u.url, { method: u.method, headers: Object.fromEntries(u.requestHeaders.map((h) => [h.name, h.value])), body: d.subarray(u.offset, u.offset + u.length) }); if (!r.ok) die("FAILED picture " + f + " " + r.status); }
			await api("PATCH", "appScreenshots/" + x.id, { type: "appScreenshots", id: x.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash("md5").update(d).digest("hex") } }); }
		let left = 40; while (left--) { const s = (await api("GET", `appScreenshotSets/${q.id}/appScreenshots`)).map((o) => o.attributes.assetDeliveryState?.state); if (s.includes("FAILED")) die("STOP: Apple refused a picture"); if (s.length === 5 && s.every((k) => k === "COMPLETE")) break; await new Promise((r) => setTimeout(r, 3000)); }
		if (left < 0) die("STOP: Apple is still working on the pictures, run again"); console.log(DIR, "pictures", q.attributes.screenshotDisplayType); } }
await api("PATCH", `appStoreVersions/${v.id}/relationships/build`, { type: "builds", id: build.id });
let s = (await api("GET", `reviewSubmissions?filter[app]=${APP}&filter[state]=READY_FOR_REVIEW&filter[platform]=IOS`))[0];
if (!s) s = await api("POST", "reviewSubmissions", { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: APP } } } });
if (!(await api("GET", `reviewSubmissions/${s.id}/items`)).length) await api("POST", "reviewSubmissionItems", { type: "reviewSubmissionItems", relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: s.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: v.id } } } });
const r = await api("PATCH", "reviewSubmissions/" + s.id, { type: "reviewSubmissions", id: s.id, attributes: { submitted: true } }); console.log(`${DIR}: SUBMITTED ${VER} (${build.attributes.version}) ${r.attributes.state}`);
