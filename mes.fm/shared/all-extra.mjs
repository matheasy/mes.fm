// What a hub's "All Content" page (mes.fm/<hub>-all) lists besides the hub's own sections, so searching it finds everything on the
// topic (2026-12-22: a Dr. Judy Wood 9/11 clip kept on the Bob Greenyer hub was missing from /911-all). Used by addAllPage()
// in hub-filter.mjs; no list to maintain by hand:
//   1. RELATED: the lists of the hub's sub-hubs, one chip each (edited in that hub's own sections.mjs)
//   2. strays(): every other mirror page on disk whose "Part of" box names the hub, or whose title matches TITLE[hub]
// Private (noindex) pages never get in. PizzaGate is left out of Conspiracy on purpose: that hub is kept off pages with ads.
// After adding a mirror, rebuild the parent hubs too: `python3 check_hub_all.py` names the All pages that need it.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const MES = join(dirname(fileURLToPath(import.meta.url)), "..");

export const RELATED = {
  911: [["911spooks", "9/11 Spooks"]],
  "911spooks": [["bg", "Bob Greenyer hub"]],
  conspiracy: [["mh370", "MH370"], ["flatearth", "Flat Earth"], ["occult", "Occult"], ["bg", "Bob Greenyer"], ["911spooks", "9/11 Spooks"]],
  science: [["experiments", "Experiments"], ["antigravity", "Anti-Gravity"], ["free-energy", "Free Energy"], ["hutchison", "Hutchison Effect"]],
};
// title test for pages on these other hubs ("" = "Part of mes.fm")
const TITLE = { 911: { re: /9\/11|\bWTC\b|twin towers|judy wood|\bgage\b/i, from: ["", "bg", "conspiracy", "mh370", "livestreams", "hutchison", "djw"] } };

const text = (h) => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/gi, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();
const mesUrl = (u) => (/^https:\/\/mes\.fm\/[\w.-]+$/.test(u || "") ? u : "");

// one address per item, whichever way it is written: its mes.fm page, else its first link
export function itemKey(item) {
  const own = item.href || ((item.links || []).find(([l, u]) => /^(notes|mes\.fm|mes)$/i.test(l) && mesUrl(u)) || [])[1];
  return own || (item.links && item.links[0] && item.links[0][1]) || item.title;
}

async function relatedLists(hub) {
  const out = [];
  for (const [id, label] of RELATED[hub] || []) {
    const { SECTIONS } = await import(`../${id}/sections.mjs`);
    const f = join(MES, id, "link-meta.json");
    const meta = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
    const items = SECTIONS.flatMap((s) => s.items || []).filter((i) => !i.standalone).map((i) => {
      if (i.links || !i.href) return { title: i.title, image: i.image, links: i.links, kw: i.kw };
      const m = meta[i.href] || {}; // spelled out from that hub's own cache, so nothing is fetched again
      const own = (m.namedLinks || []).filter((l) => /^(hive|hive article|hive post|telegram)$/i.test(l.label)).map((l) => [/^hive/i.test(l.label) ? "Hive" : "Telegram", l.href]);
      const links = [["Notes", i.href], ...(m.watchLinks || []).map((l) => [l.label, l.href])];
      for (const l of own) if (!links.some((x) => x[1] === l[1])) links.push(l);
      return { title: i.title, image: i.image || m.image, links, kw: i.kw };
    });
    out.push({ id, label, items });
  }
  return out;
}

let PAGES = null;
function mirrorPages() {
  if (PAGES) return PAGES;
  PAGES = [];
  for (const slug of readdirSync(MES)) {
    const f = join(MES, slug, "index.html");
    if (slug.startsWith("_") || !existsSync(f)) continue;
    const h = readFileSync(f, "utf8");
    const part = /<div class="part-of">([\s\S]*?)<\/div>/.exec(h);
    if (!part || (!/<article/.test(h) && slug !== "gage-slander") || /<meta name="robots" content="[^"]*noindex/i.test(h)) continue;
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h);
    const watch = /<li>\s*Watch on:?([\s\S]*?)<\/li>/i.exec(h);
    const links = [["Notes", `https://mes.fm/${slug}`]];
    for (const m of (watch ? watch[1] : "").matchAll(/<a [^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) links.push([text(m[2]), m[1].replace(/&amp;/g, "&")]);
    const hive = /<a class="source-link" href="(https:\/\/(?:peakd\.com|hive\.blog|inleo\.io)\/[^"]+)"/.exec(h);
    if (hive && !links.some((l) => l[0] === "Hive")) links.push(["Hive", hive[1]]);
    const date = /page-subtitle">[\s\S]{0,200}?((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4})/.exec(h);
    PAGES.push({
      hubs: [...part[1].matchAll(/href="(?:https:\/\/mes\.fm)?\/([\w.-]*)"/g)].map((m) => m[1]),
      date: date ? Date.parse(date[1]) : 0,
      item: { title: h1 ? text(h1[1]) : slug, image: (/<meta property="og:image" content="([^"]+)"/.exec(h) || [])[1], links },
    });
  }
  return PAGES;
}

const LISTS = Object.fromEntries(await Promise.all(Object.keys(RELATED).map(async (h) => [h, await relatedLists(h)])));

export const related = (hub) => LISTS[hub] || [];

// known = Set of itemKey()s already on the page; newest first
export function strays(hub, known) {
  const t = TITLE[hub], mine = [hub, ...(RELATED[hub] || []).map(([id]) => id)]; // a sub-hub's strays belong here too
  return mirrorPages()
    .filter((p) => !known.has(p.item.links[0][1]) && (p.hubs.some((h) => mine.includes(h)) || (t && t.re.test(p.item.title) && p.hubs.some((h) => t.from.includes(h)))))
    .sort((a, b) => b.date - a.date)
    .map((p) => p.item);
}
