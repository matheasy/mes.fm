/* MES zone fix (2026-12-23): the ONE list of places that stopped changing their clocks in 2026, for browsers, phones and servers whose own
 * time-zone data is older than that. Everything on mes.fm that shows the time in another place asks here before it hands a zone to Intl.
 *   MESZone.at(tz, when)    -> the IANA name to give Intl for tz at that moment ("" = the device's own zone). It only differs from tz when the place
 *                              is on the list, the moment is after its change AND this device still has the old rule (checked once per zone), so a
 *                              device with new data is never corrected twice, and a later change of rules is not overridden.
 *   MESZone.name(tz, when, "short" | "long") -> a readable name after the change ("PCT", "Alberta time"), or "" (use Intl's own). Needed with new
 *                              data too: Intl still says "Mountain Standard Time" (UTC-7) for Alberta, which is on UTC-6.
 *   MESZone.text(when, tz, {Intl options}, locale) -> formatted text with both of the above
 *   MESZone.changed(tz, when) -> true when tz is on the list and past its change
 * Source: IANA tz database release notes (data.iana.org/time-zones/tzdb/NEWS): B.C. 2026b, Alberta + Morocco 2026c, N.W.T. 2026d, Manitoba (and the
 * Rainy River side of Ontario) 2026e / 2026f, Cuba 2026f. "PCT" for B.C. is the owner's choice: never change it.
 * Adding a place: one line in P, then bump ?v= wherever the file is loaded (grep zone-fix.js) and rebuild those pages. No DOM, no network.
 * Tests: node tool_apps_src/zone-fix-tests.js */
(function (root) {
	"use strict";
	var U = Date.UTC, N1 = U(2026, 9, 31, 12);   // the Canadian zones and Cuba: any moment before 1 Nov 2026 is the same under both rules
	// [from, until (0 = for good), fixed zone, a moment that tells old data from new, minutes from UTC the OLD data gives there, short name, long name,
	//  the day the change became law (from then on the new name is used; the clocks read the same until `from`)]
	var BC = [N1, 0, "Etc/GMT+7", U(2027, 0, 15, 12), -480, "PCT", "Pacific Time", U(2026, 2, 8, 10)],
		AB = [N1, 0, "Etc/GMT+6", U(2027, 0, 15, 12), -420, "UTC-6", "Alberta time", U(2026, 5, 18, 6)],
		NT = [N1, 0, "Etc/GMT+6", U(2027, 0, 15, 12), -420, "UTC-6", "Northwest Territories time", U(2026, 7, 21, 6)],
		MB = [N1, 0, "Etc/GMT+5", U(2027, 0, 15, 12), -360, "UTC-5", "Manitoba time", U(2026, 9, 31, 5)],
		CU = [N1, U(2027, 10, 7, 5), "Etc/GMT+4", U(2027, 0, 15, 12), -300, "UTC-4", "Cuba time", N1],
		MA = [U(2026, 8, 20, 2), 0, "Etc/GMT", U(2026, 10, 15, 12), 60, "UTC+0", "Morocco time", U(2026, 8, 20, 2)];
	var P = {
		"America/Vancouver": BC, "Canada/Pacific": BC,
		"America/Edmonton": AB, "Canada/Mountain": AB, "America/Yellowknife": NT, "America/Inuvik": NT,
		"America/Winnipeg": MB, "Canada/Central": MB, "America/Rainy_River": MB,
		"America/Havana": CU, "Cuba": CU,
		"Africa/Casablanca": MA, "Africa/El_Aaiun": MA
	};
	var old = {};
	function own() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } }
	// minutes ahead of UTC that this device's own data gives
	function rawOffset(tz, ms) {
		var o = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = +p.value; });
		return Math.round((U(o.year, o.month - 1, o.day, o.hour % 24, o.minute) - Math.floor(ms / 6e4) * 6e4) / 6e4);
	}
	function isOld(tz) { if (old[tz] === undefined) { try { old[tz] = rawOffset(tz, P[tz][3]) === P[tz][4]; } catch (e) { old[tz] = false; } } return old[tz]; }
	function since(tz, when, k) { if (!Object.prototype.hasOwnProperty.call(P, tz)) return false; var f = P[tz], t = +when; return t >= f[k] && (!f[1] || t < f[1]); }
	function changed(tz, when) { return since(tz || own(), when, 0); }
	function at(tz, when) { tz = tz || own(); return changed(tz, when) && isOld(tz) ? P[tz][2] : tz; }
	function name(tz, when, style) { tz = tz || own(); return since(tz, when, 7) ? P[tz][style === "long" ? 6 : 5] : ""; }
	/* Intl text for a moment in tz with both corrections: text(ms, "America/Vancouver", {hour: "numeric", timeZoneName: "short"}, locale) */
	function text(when, tz, opts, locale) {
		var o = {}, k, d = new Date(+when), nm; for (k in opts || {}) o[k] = opts[k];
		o.timeZone = at(tz, d); nm = o.timeZoneName && name(tz, d, o.timeZoneName === "long" ? "long" : "short");
		var f = new Intl.DateTimeFormat(locale, o); if (!nm) return f.format(d);
		return f.formatToParts(d).map(function (p) { return p.type === "timeZoneName" ? nm : p.value; }).join("");
	}
	var api = { at: at, changed: changed, name: name, text: text, own: own, PLACES: P, _forget: function () { old = {}; } };
	root.MESZone = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
