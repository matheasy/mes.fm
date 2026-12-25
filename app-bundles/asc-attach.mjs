/* Attaches a screen recording (or another file) to the review details of an app's version: Apple asks new apps for one (guideline 2.1). Run it before the version is submitted.
     node app-bundles/asc-attach.mjs <App Store id> IOS|MAC_OS <file.mp4>
   A file with the same name is replaced. The review details (contact, notes) must exist: asc-phone.mjs --fill makes them; for the Mac they are made here with the contact of the iPhone version. */
import { api } from "../desktop-shell/asc.mjs"; import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const [APP, platform, file] = process.argv.slice(2), b = fs.readFileSync(file), name = path.basename(file), rel = (type, id) => ({ data: { type, id } });
const all = await api("GET", `apps/${APP}/appStoreVersions?limit=20`), open = p => all.find(v => v.attributes.platform === p && !["READY_FOR_SALE", "REPLACED_WITH_NEW_VERSION"].includes(v.attributes.appStoreState)), v = open(platform);
if (!v) { console.log("no open version for", platform); process.exit(1); }
let d = await api("GET", `appStoreVersions/${v.id}/appStoreReviewDetail`, null, true);
if (!d || d.error) {
	const o = (await api("GET", `appStoreVersions/${all.find(x => x.id !== v.id).id}/appStoreReviewDetail`)).attributes;
	d = await api("POST", "appStoreReviewDetails", { type: "appStoreReviewDetails", attributes: { contactFirstName: o.contactFirstName, contactLastName: o.contactLastName, contactPhone: o.contactPhone, contactEmail: o.contactEmail, demoAccountRequired: false }, relationships: { appStoreVersion: rel("appStoreVersions", v.id) } });
}
for (const a of await api("GET", `appStoreReviewDetails/${d.id}/appStoreReviewAttachments`)) if (a.attributes.fileName === name) await api("DELETE", "appStoreReviewAttachments/" + a.id);
const a = await api("POST", "appStoreReviewAttachments", { type: "appStoreReviewAttachments", attributes: { fileName: name, fileSize: b.length }, relationships: { appStoreReviewDetail: rel("appStoreReviewDetails", d.id) } });
for (const o of a.attributes.uploadOperations) { const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries(o.requestHeaders.map(h => [h.name, h.value])), body: b.subarray(o.offset, o.offset + o.length) }); if (!r.ok) throw new Error("upload " + r.status); }
await api("PATCH", "appStoreReviewAttachments/" + a.id, { type: "appStoreReviewAttachments", id: a.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash("md5").update(b).digest("hex") } });
for (let i = 0; i < 12; i++) { const s = (await api("GET", "appStoreReviewAttachments/" + a.id)).attributes.assetDeliveryState; if (s.state !== "UPLOAD_COMPLETE" || i === 11) { console.log(platform, v.attributes.versionString, name, s.state, JSON.stringify(s.errors || [])); break; } await new Promise(r => setTimeout(r, 4000)); }
