"""What the math pages need changed inside MES Math. Three things come on top of what MES Calculators changes: the tools hand expressions to each
other, one history holds the work of all of them (tool-extra-2.js), and a tool looks as it was left when a tab is opened again."""
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
_s = importlib.util.spec_from_file_location("patches_of_calculators", ROOT / "app-bundles/calculators/patches.py")
_c = importlib.util.module_from_spec(_s)
_s.loader.exec_module(_c)
EXTRA, _P = _c.EXTRA, _c.PATCH

PATCH = {k: dict(v) for k, v in _P.items() if k in ("percentagecalculator", "3d-graphing-calculator")}
# letters: x^2 + 3x is worked out with the value of the box under the display; "=" also goes into the shared history
# x and y on the keypad; on a phone six small keys in a row, so that the whole calculator is on the screen between the bar and the tabs
PATCH["calculator"] = {"html": [('<div class="mc-sci" id="mc-sci">', '<div class="mc-sci" id="mc-sci">\n\t\t\t\t\t<button type="button" class="mm-x-key" data-ins="x" title="The letter x: a slider sets its value">x</button><button type="button" class="mm-x-key" data-ins="y" title="The letter y: a slider sets its value">y</button>')],
    "css": "#main-content .mc-sci .mm-x-key{font-style:italic;font-family:Georgia,serif;font-size:1.2em;padding:0}@media (max-width:639.9px){.mc-top .tu-label{display:none}.mc-top{margin-bottom:.45em}.mc-live{margin:.1em 0 .1em}.mc-note:empty{display:none}#main-content .mc-sci{grid-template-columns:repeat(6,1fr);gap:.3em}#main-content .mc-pad{gap:.5em}#main-content .mc-sci button{padding:.5em 0;min-height:42px}#main-content .mm-send{margin:.15em 0 .45em}#main-content .mc-tools{margin-bottom:.45em;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#main-content .mc-chip{flex:none;padding:.3em .8em}#main-content .mc-main{padding-top:.7em}}"
           "@media (min-width:640px) and (max-height:520px){.mc-top .tu-label{display:none}.mc-live{margin:0}#main-content .mc-sci{grid-template-columns:repeat(6,1fr)}}",
    "js": [
    ("window.innerHeight - 70", "window.innerHeight - 150"),
    ("			return { err: e.message };\n		}\n	}\n	// the small line", "			var xl = window.MMLetters && MMLetters(text);\n			if (xl) { try { return { v: MC.evaluate(xl.expr, { deg: state.both ? true : state.deg, ans: ans }), src: xl.expr }; } catch (e4) { return { err: e4.message }; } }\n			return { err: e.message };\n		}\n	}\n	// the small line"),
    ("	function addHistory(e, r) {\n", "	function addHistory(e, r) {\n		if (window.MMHist) MMHist.calc(e, G(r), state.both ? 'b' : state.deg ? 1 : 0);\n"),
]}
_graph = lambda add, fit: ("		window.MMGraph = { rows: function () { return rows.map(function (r) { return { id: r.id, t: r.text, err: r.err }; }); }, active: function () { var r = rowById(activeId); return r ? r.text : ''; }, deg: function () { return deg; }, choose: function (t) { var r = t && rows.filter(function (x) { return x.text === t; })[0]; if (r) setActive(r.id); },\n"
    "			add: function (list) {\n				if (rows.length === DEFAULT_ROWS.length && rows.every(function (r, i) { return r.text === DEFAULT_ROWS[i]; })) rows = []; rows = rows.filter(function (r) { return r.text.trim(); });\n"
    "				var last = null; list.forEach(function (t) { var o = rows.filter(function (r) { return r.text.replace(/\\s/g, '') === t.replace(/\\s/g, ''); })[0]; if (o) o.show = true; last = o || addRow(t); });\n"
    "				activeId = last.id; renderRows(); " + add + " " + fit + "\n				var e = rowEl(last); if (e && e.parentNode.scrollHeight > e.parentNode.clientHeight) e.parentNode.scrollTop = e.offsetTop;\n			} };\n")
# upright phone: the graph and the first rows under it are on the screen together; computers: the graph is as high as the window allows
_high = lambda k: ("html.ba-touch .%s-hint{display:none}@media (max-width:639.9px) and (orientation:portrait){body:not(.%s-win) #main-content .%s-layout{--%s-h:max(270px,calc(100dvh - 440px))}#main-content .%s-stage{min-height:270px}}@media (min-width:860px) and (min-height:560px){body:not(.%s-win) #main-content .%s-layout{--%s-h:calc(100vh - 178px)}}" % ((k,) * 8) + (
    # filled: the graph gets all the height its buttons leave; on a phone held sideways the equations stand beside it
    "body.K-win .K-layout.K-noside>.K-main{display:flex;flex-direction:column;height:calc(100dvh - 1.2em);min-height:0}body.K-win .K-layout.K-noside>.K-main>.K-stage{flex:1 1 0;height:auto;min-height:0}"
    "@media (orientation:landscape) and (max-height:520px){body.K-win .K-layout:not(.K-noside){grid-template-columns:minmax(0,2fr) minmax(0,3fr) !important;overflow:hidden}body.K-win .K-layout .K-side{max-height:calc(100dvh - 1.2em);order:0}body.K-win .K-layout:not(.K-noside)>.K-main{display:flex;flex-direction:column;height:calc(100dvh - 1.2em)}body.K-win .K-layout>.K-main>.K-stage{flex:1 1 0;height:auto;min-height:0}}"
).replace("K-", k + "-"))
PATCH["2d-graphing-calculator"] = {"css": _high("gc"), "js": [
    # a curve that is nowhere on the screen (y = x^2 + 100): the view goes to it
    ("	firstHome = false; renderRows(); compileAll(); rows.forEach(updateMsg); renderParams(true); draw(); scheduleKeys();\n", "	firstHome = false; renderRows(); compileAll(); rows.forEach(updateMsg); renderParams(true); draw(); scheduleKeys();\n" + _graph("changed(true);",
     "var d = last.desc, ys = [], seen = 0; if (d && d.kind === 'func') { for (var i = 0; i <= 200; i++) { var x = wx(W * i / 200), y = d.f(x); if (isFinite(y)) { ys.push(y); if (Math.abs(y - view.cy) < H / 2 / view.sy) seen++; } } if (ys.length && !seen) { ys.sort(function (a, b) { return a - b; }); var lo = ys[Math.floor(ys.length * 0.02)], hi = ys[Math.floor(ys.length * 0.7)]; view.cy = (lo + hi) / 2; view.sy = Math.min(view.sy, H / Math.max(1e-6, (hi - lo) * 1.3)); draw(); saveSoon(); scheduleKeys(); } }")),
]}
PATCH["3d-graphing-calculator"]["css"] = _high("g3")
PATCH["3d-graphing-calculator"]["js"] = PATCH["3d-graphing-calculator"]["js"] + [
    ("	// three.js is only fetched once the page is interactive\n", _graph("changed(); renderParams(true);",
     "var d = last.desc, zs = [], seen = 0; if (d && d.kind === 'surface' && d.axis === 'z') { for (var i = 0; i <= 20; i++) for (var j = 0; j <= 20; j++) { var z = d.f(dom.x[0] + (dom.x[1] - dom.x[0]) * i / 20, dom.y[0] + (dom.y[1] - dom.y[0]) * j / 20); if (isFinite(z)) { zs.push(z); if (z >= dom.z[0] && z <= dom.z[1]) seen++; } } if (zs.length && seen < zs.length * 0.1) { zs.sort(function (a, b) { return a - b; }); var lo = zs[0], hi = zs[Math.floor(zs.length * 0.95)], p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, hi - lo)))); lo = Math.floor(lo / p) * p; hi = Math.ceil(hi / p) * p; if (hi - lo < 1e-9) { lo -= 5; hi += 5; } dom.z = [+lo.toPrecision(6), +hi.toPrecision(6)]; renderDom(); domChanged(); saveSoon(); } }")
     + "	// three.js is only fetched once the page is interactive\n"),
]
for _k in ("cas-calculator", "derivative-calculator", "integral-calculator"):
    PATCH[_k] = {}

FILE_WORDS = {"/main_js/cas/cas-ui.js": [
    ("runtime: 'Downloading the Python runtime'", "runtime: 'Starting'"),
    # several equations: \\ needs an environment, or "a = 1, b = 2" reads "a = 1b = 2"
    ("(cfg.previewPrefix ? cfg.previewPrefix(r) : '') + r.latex", "(cfg.previewPrefix ? cfg.previewPrefix(r) : '') + (r.multi ? '\\\\begin{gathered}' + r.latex + '\\\\end{gathered}' : r.latex)"),
    ("			state.hist = state.hist.filter(function (h) { return !(h.q === q && JSON.stringify(h.p || {}) === JSON.stringify(p)); });", "			if (window.MMHist) MMHist.cas(q, p, r);\n			state.hist = state.hist.filter(function (h) { return !(h.q === q && JSON.stringify(h.p || {}) === JSON.stringify(p)); });"),
    ("				out.hidden = false; out.innerHTML = cfg.render(r, req);\n				after(out);\n", "				if (window.MMKeep) MMKeep.save(text, p, r);\n				out.hidden = false; out.innerHTML = cfg.render(r, req);\n				after(out); if (window.MMAnswer) MMAnswer(r);\n"),
    ("		} else schedulePreview();\n		return {", "		} else {\n			var kept = window.MMKeep && MMKeep.last();\n			if (kept) { input.value = kept.q; if (cfg.setParams) cfg.setParams(kept.p || {}, true); if (kept.r) { try { out.innerHTML = cfg.render(JSON.parse(kept.r), {}); out.hidden = false; after(out); if (window.MMAnswer) MMAnswer(JSON.parse(kept.r)); } catch (e) { out.hidden = true; } } }\n			schedulePreview();\n		}\n		window.MMCas = { input: input, params: params, run: run, set: function (q, p) { input.value = q; if (cfg.setParams) cfg.setParams(p || {}, true); input.dispatchEvent(new Event('input', { bubbles: true })); } };\n		return {"),
]}
