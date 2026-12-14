// Prints the hub items (hub, section id/title, item) of mes.fm/<hub>/sections.mjs as JSON, for build_hive_mirrors.py.
import { pathToFileURL } from "url";
import path from "path";
const out = [];
for (const hub of process.argv.slice(2)) {
  const m = await import(pathToFileURL(path.resolve("mes.fm", hub, "sections.mjs")));
  for (const s of (m.SECTIONS || [])) for (const it of (s.items || []))
    out.push({ hub, sec: s.id, secTitle: s.title || "", title: it.title, image: it.image || "", links: it.links || [], href: it.href || "" });
}
process.stdout.write(JSON.stringify(out));
