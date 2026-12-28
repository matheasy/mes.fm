/* The iPhone / iPad part of a bundle's App Store page, safe to run again. The Mac part: desktop-shell/asc-submit.mjs.
     node app-bundles/asc-phone.mjs <key>            says where things stand
     node app-bundles/asc-phone.mjs <key> --fill     shared fields (subtitle, category, age, price, countries) + the iOS version, its texts and pictures, the build
                                                     (--no-answers: without age rating and content rights, until the owner has said yes)
     node app-bundles/asc-phone.mjs <key> --submit   fills, then sends it to review (released by itself after approval)
   Texts: <key>/store.json + desktop-shell/apps/<key>/store/listing.json (description, keywords, Apple id). Pictures: <key>-app/store/ios. App Privacy can only be answered on the website. */
import { api } from "../desktop-shell/asc.mjs"; import { video } from "../desktop-shell/review-video.mjs"; import { resend } from "../desktop-shell/asc-resend.mjs"; import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), key = process.argv[2], SUBMIT = process.argv.includes("--submit"), FILL = SUBMIT || process.argv.includes("--fill"), ANSWERS = SUBMIT || !process.argv.includes("--no-answers") /* age rating and content rights need the owner's yes for each new app */;
const J = f => JSON.parse(fs.readFileSync(path.join(root, f))), cfg = J(`app-bundles/${key}/bundle.json`), T = J(`app-bundles/${key}/store.json`), L = J(`desktop-shell/apps/${key}/store/listing.json`), APP = L.asc, VER = cfg.version, LIKE = "6851542766" /* MES Text: same answers for age, countries and price */;
const rel = (type, id) => ({ data: { type, id } }), st = v => v.attributes.appStoreState;
if (L.keywords.length > 100 || T.subtitle.length > 30) { console.log("too long: subtitle", T.subtitle.length, "keywords", L.keywords.length); process.exit(1); }
const all = await api("GET", `apps/${APP}/appStoreVersions?filter[platform]=IOS&limit=10`); console.log(cfg.name, "iOS:", all.map(v => v.attributes.versionString + " " + st(v)).join(", "));
let v = all.find(x => ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED"].includes(st(x)));
const build = (await api("GET", `builds?filter[app]=${APP}&filter[preReleaseVersion.version]=${VER}&filter[preReleaseVersion.platform]=IOS&sort=-uploadedDate&limit=1`))[0]; console.log("build:", build ? build.attributes.version + " " + build.attributes.processingState : "not there yet");
if (!FILL) process.exit(0);
/* shared by iPhone and Mac: only while the record is still open */
const info = (await api("GET", `apps/${APP}/appInfos`)).find(x => ["PREPARE_FOR_SUBMISSION", "REJECTED", "DEVELOPER_REJECTED"].includes(x.attributes.state));
if (info) {
	await api("PATCH", "appInfos/" + info.id, { type: "appInfos", id: info.id, relationships: { primaryCategory: rel("appCategories", T.categories[0]), secondaryCategory: rel("appCategories", T.categories[1]) } });
	const il = (await api("GET", `appInfos/${info.id}/appInfoLocalizations`))[0]; await api("PATCH", "appInfoLocalizations/" + il.id, { type: "appInfoLocalizations", id: il.id, attributes: { subtitle: T.subtitle, privacyPolicyUrl: "https://mes.fm/privacy-policy" } });
	if (ANSWERS) { const li = (await api("GET", `apps/${LIKE}/appInfos`))[0], a = (await api("GET", `appInfos/${li.id}/ageRatingDeclaration`)).attributes, mine = await api("GET", `appInfos/${info.id}/ageRatingDeclaration`);
	await api("PATCH", "ageRatingDeclarations/" + mine.id, { type: "ageRatingDeclarations", id: mine.id, attributes: { ...Object.fromEntries(Object.entries(a).filter(([k, x]) => x !== null && k !== "ageRatingOverride")), ...(T.age || {}) } }); console.log("age answers: set"); }
}
if (ANSWERS) await api("PATCH", "apps/" + APP, { type: "apps", id: APP, attributes: { contentRightsDeclaration: T.rights || "DOES_NOT_USE_THIRD_PARTY_CONTENT" } });
if (!v) v = await api("POST", "appStoreVersions", { type: "appStoreVersions", attributes: { platform: "IOS", versionString: VER, releaseType: "AFTER_APPROVAL" }, relationships: { app: rel("apps", APP) } });
await api("PATCH", "appStoreVersions/" + v.id, { type: "appStoreVersions", id: v.id, attributes: { versionString: VER, copyright: new Date().getFullYear() + " Math Easy Solutions", releaseType: "AFTER_APPROVAL" } });
const loc = (await api("GET", `appStoreVersions/${v.id}/appStoreVersionLocalizations`))[0], at = { description: L.desc, keywords: L.keywords, supportUrl: "https://mes.fm/contact", marketingUrl: "https://mes.fm/" + L.web }; if (all.some(x => st(x) === "READY_FOR_SALE")) at.whatsNew = T.news || "Fixes and small improvements.";
await api("PATCH", "appStoreVersionLocalizations/" + loc.id, { type: "appStoreVersionLocalizations", id: loc.id, attributes: at });
const dir = path.join(root, key + "-app/store/ios"), md5 = f => crypto.createHash("md5").update(fs.readFileSync(path.join(dir, f))).digest("hex"), have = await api("GET", `appStoreVersionLocalizations/${loc.id}/appScreenshotSets`), sets = [];
for (const [type, dev] of [["APP_IPHONE_67", "iphone"], ["APP_IPAD_PRO_3GEN_129", "ipad"]]) {
	const files = fs.readdirSync(dir).filter(f => new RegExp("^" + dev + "-\\d\\.png$").test(f)).sort(); let set = have.find(s => s.attributes.screenshotDisplayType === type);
	if (!set) set = await api("POST", "appScreenshotSets", { type: "appScreenshotSets", attributes: { screenshotDisplayType: type }, relationships: { appStoreVersionLocalization: rel("appStoreVersionLocalizations", loc.id) } }); sets.push(set.id);
	const old = await api("GET", `appScreenshotSets/${set.id}/appScreenshots`); if (old.map(o => o.attributes.sourceFileChecksum).join() === files.map(md5).join()) continue;
	for (const o of old) await api("DELETE", "appScreenshots/" + o.id);
	for (const f of files) {
		const b = fs.readFileSync(path.join(dir, f)), s = await api("POST", "appScreenshots", { type: "appScreenshots", attributes: { fileName: f, fileSize: b.length }, relationships: { appScreenshotSet: rel("appScreenshotSets", set.id) } });
		for (const o of s.attributes.uploadOperations) { const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries(o.requestHeaders.map(h => [h.name, h.value])), body: b.subarray(o.offset, o.offset + o.length) }); if (!r.ok) throw new Error("picture " + r.status); }
		await api("PATCH", "appScreenshots/" + s.id, { type: "appScreenshots", id: s.id, attributes: { uploaded: true, sourceFileChecksum: md5(f) } });
	}
	console.log(dev, files.length, "pictures");
}
/* contact person: the same as in MES PDF's review details */
const pdf = (await api("GET", "apps/6850415378/appStoreVersions?limit=1"))[0], c = (await api("GET", `appStoreVersions/${pdf.id}/appStoreReviewDetail`)).attributes, ra = { contactFirstName: c.contactFirstName, contactLastName: c.contactLastName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, demoAccountRequired: false, notes: T.review }, rd = await api("GET", `appStoreVersions/${v.id}/appStoreReviewDetail`, null, true);
if (rd && rd.id) await api("PATCH", "appStoreReviewDetails/" + rd.id, { type: "appStoreReviewDetails", id: rd.id, attributes: ra }); else await api("POST", "appStoreReviewDetails", { type: "appStoreReviewDetails", attributes: ra, relationships: { appStoreVersion: rel("appStoreVersions", v.id) } });
const film = await video(v.id, path.join(root, key + "-app/store/review-recording.mp4"));
/* free, and the same countries as MES Text (no China mainland) */
const price = await api("GET", `apps/${APP}/appPriceSchedule`, null, true);
if (!price || price.error || !(await api("GET", `appPriceSchedules/${APP}/manualPrices`, null, true))?.length) {
	const free = (await api("GET", `apps/${APP}/appPricePoints?filter[territory]=USA&limit=5`)).find(p => +p.attributes.customerPrice === 0);
	const r = await fetch("https://api.appstoreconnect.apple.com/v1/appPriceSchedules", { method: "POST", headers: { authorization: "Bearer " + (await import("../desktop-shell/asc.mjs")).jwt(), "content-type": "application/json" }, body: JSON.stringify({ data: { type: "appPriceSchedules", relationships: { app: rel("apps", APP), baseTerritory: rel("territories", "USA"), manualPrices: { data: [{ type: "appPrices", id: "${p}" }] } } }, included: [{ type: "appPrices", id: "${p}", attributes: { startDate: null }, relationships: { appPricePoint: rel("appPricePoints", free.id) } }] }) }); console.log("price free:", r.status, r.ok ? "" : (await r.text()).slice(0, 400));
}
const av = await api("GET", `apps/${APP}/appAvailabilityV2`, null, true);
if (!av || av.error) {
	const la = await api("GET", `v2/appAvailabilities/${LIKE}/territoryAvailabilities?limit=200&include=territory`), terr = la.map(t => ({ on: t.attributes.available, id: t.relationships.territory.data.id }));
	const r = await fetch("https://api.appstoreconnect.apple.com/v2/appAvailabilities", { method: "POST", headers: { authorization: "Bearer " + (await import("../desktop-shell/asc.mjs")).jwt(), "content-type": "application/json" }, body: JSON.stringify({ data: { type: "appAvailabilities", attributes: { availableInNewTerritories: true }, relationships: { app: rel("apps", APP), territoryAvailabilities: { data: terr.map(t => ({ type: "territoryAvailabilities", id: "${" + t.id + "}" })) } } }, included: terr.map(t => ({ type: "territoryAvailabilities", id: "${" + t.id + "}", attributes: { available: t.on }, relationships: { territory: rel("territories", t.id) } })) }) }); console.log("countries:", terr.filter(t => t.on).length, "of", terr.length, "off:", terr.filter(t => !t.on).map(t => t.id).join(), r.status, r.ok ? "" : (await r.text()).slice(0, 400));
}
if (!build || build.attributes.processingState !== "VALID") { console.log("page filled in; the build is not ready: run again later"); process.exit(0); }
await api("PATCH", `appStoreVersions/${v.id}/relationships/build`, { type: "builds", id: build.id }); console.log("build attached");
if (!SUBMIT) process.exit(0);
if (!film && !all.some(x => st(x) === "READY_FOR_SALE")) { console.log("a first version is not submitted without its recording: make it, or run again when Apple has it"); process.exit(0); }
for (const id of sets) for (let i = 0; i < 20; i++) { if ((await api("GET", `appScreenshotSets/${id}/appScreenshots`)).every(s => s.attributes.assetDeliveryState.state === "COMPLETE")) break; await new Promise(r => setTimeout(r, 3000)); }
/* Apple refused it before: the same submission goes back */
const back = (await api("GET", `reviewSubmissions?filter[app]=${APP}&filter[platform]=IOS&filter[state]=UNRESOLVED_ISSUES`))[0]; if (back) await resend(back);
let s = (await api("GET", `reviewSubmissions?filter[app]=${APP}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`))[0]; if (!s) s = await api("POST", "reviewSubmissions", { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: rel("apps", APP) } });
if (!(await api("GET", `reviewSubmissions/${s.id}/items`)).length) await api("POST", "reviewSubmissionItems", { type: "reviewSubmissionItems", relationships: { reviewSubmission: rel("reviewSubmissions", s.id), appStoreVersion: rel("appStoreVersions", v.id) } });
console.log("SUBMITTED:", VER, (await api("PATCH", "reviewSubmissions/" + s.id, { type: "reviewSubmissions", id: s.id, attributes: { submitted: true } })).attributes.state);
