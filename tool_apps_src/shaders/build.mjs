// Builds mes.fm/main_js/shader-art.js (window.MESShaders) from shader-core.js + glsl/*.glsl.  node tool_apps_src/shaders/build.mjs
// After a change: bump SHADER_V in tool_apps_src/shaders/app.js's page entry (build_tool_apps.py pre_js) and `?v=` in tool_apps_src/video/app.js.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const glsl = {};
for (const f of fs.readdirSync(path.join(here, "glsl")).sort()) if (f.endsWith(".glsl")) glsl[f.slice(0, -5)] = fs.readFileSync(path.join(here, "glsl", f), "utf8").trim();
const core = fs.readFileSync(path.join(here, "shader-core.js"), "utf8");
const mark = "/*@GLSL@*/{}";
if (core.split(mark).length !== 2) throw new Error("marker missing");
const out = path.join(here, "../../mes.fm/main_js/shader-art.js");
const js = core.split(mark).join(JSON.stringify(glsl, null, 1));
fs.writeFileSync(out, js);
console.log("wrote", path.relative(process.cwd(), out), js.length, "bytes,", Object.keys(glsl).length, "shaders");
