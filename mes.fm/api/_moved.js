// Pages that got a new address but keep their old name in the database, so page views, ratings and comments go on where they were.
// stored(path) = the name in Redis, shown(path) = the address of today. Adding a page here on the day it moves is all there is to do
// (plus the redirect in vercel.json and RENAMED in build_newest.py / build_hub_meta.py). Used by track, stats*, qc, rating*, comments*.
const MOVED = { '/bubble-burst': '/dyeburst' };                       // new address: name in the database (2026-12-30)
const BACK = Object.fromEntries(Object.entries(MOVED).map(([a, b]) => [b, a]));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const stored = (p) => (has(MOVED, p) ? MOVED[p] : p);
const shown = (p) => (has(BACK, p) ? BACK[p] : p);
// the same for a stats member "mes.fm|/path" (other sites are left alone)
const member = (fn) => (m) => { const i = m.indexOf('|'); return i > 0 && /(^|\.)mes\.fm$/i.test(m.slice(0, i)) ? m.slice(0, i + 1) + fn(m.slice(i + 1)) : m; };
module.exports = { MOVED, stored, shown, storedMember: member(stored), shownMember: member(shown) };
