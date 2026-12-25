"""MES Storage for Mac and Windows = mes.fm/storage (see ../../build-www.py) reading whole disks through the shell (../../src/disk.js). native.js goes into the page's own script."""
import shutil
from pathlib import Path

HERE = Path(__file__).parent
SRC = HERE.parents[2] / "tool_apps_src" / "storage"
SLUG = "storage"
START = '<div class="tu st" id="st">'
CUT = ['<div class="tu-seo">']
N1 = "if (isPhone || NS)"
HTML = [
    ('<h2 class="st-h">Adding up sizes…</h2>', '<h2 class="st-h">Adding up sizes…</h2>'),
    ('>Another folder</button>', '>All disks and folders</button>'),
    ('>Scan again</button>', '>Refresh</button>'),
    ('CSV: every file and folder', 'CSV: every file and folder…'), ('CSV: folders only', 'CSV: folders only…'), ('JSON (6 levels deep)', 'JSON (6 levels deep)…'),
    ('Hover or touch to see sizes.', 'Press the space bar on a chosen file for a quick look.'),
]
JS = [
    ("	var NS = window.MESStorageNative || null;\n", (HERE / "native.js").read_text(encoding="utf-8")),
    ("	if (isPhone || NS) $('st').classList.add('st-phone');", "	if (isPhone) $('st').classList.add('st-phone');"),
    ("		if (NS) { nativeHome(); return; }\n", "		deskHome(); return;\n"),
    ("		if (NS) { nativePick(''); return; }\n", "		deskPick(); return;\n"),
    ("nativeScan(src.ids, src.name); return; }", "deskScan(src.ids); return; }"),
    ("if (NS) { picking = false; picked.clear(); pickBar(); nativeRecent(); nativeSpace(); window.scrollTo(0, 0); }", "{ picking = false; picked.clear(); pickBar(); deskPlaces(); renderClean(); $('st-sheet') && $('st-sheet').open && $('st-sheet').close(); }"),
    (" else $('st-pick').scrollIntoView({ block: 'center' }); };", " };"),
    ("		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copy this:', t); });\n		else prompt('Copy this:', t);", "		var a = document.createElement('textarea'); a.value = t; $('st').appendChild(a); a.select(); if (document.execCommand('copy')) ok(); a.remove();"),
    # the example also makes the store pictures: no names of other companies' programs
    ("Videos/Camtasia/", "Videos/Editing/", 2), ("Q&A 72.tscproj", "Q&A 72.project"), ("Q&A 72 recording.trec", "Q&A 72 recording.mkv"), ("ubuntu-24.04-desktop-amd64.iso", "backup-disc.iso"), ("ubuntu-24.04-desktop-amd64 (2).iso", "backup-disc (2).iso"), ("'Office-Installer.dmg'", "'Printer-Installer.dmg'"), ("Downloads/Office-Installer (1).dmg", "Downloads/Printer-Installer (1).dmg"),
    # results
    ("m.report = raw.report ? raw : null;", "m.report = null; deskModel(m, raw);"),
    ("		if (isPhone || NS) { P.tab = 'big'; $('st-sum').after($('st-listsec')); }", "		if (P.tab === 'err' || P.tab === 'local') P.tab = 'big';"),
    ("		setTimeout(function () { $('st-sum').scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);\n", ""),
    ("or the browser showed none of its files.", "or its files could not be read."),
    ("			[isPhone || NS || rp ? '' : '<b>' + N(M.dirs[0])", "			[M.whole && M.disk ? '<b>' + B(M.disk.free) + '</b><span>free of ' + B(M.disk.total) + '</span>' : ''],\n			[M.cl ? '<b>☁️ ' + B(M.cl[0]) + '</b><span>only in the cloud (' + N(M.cloudN) + (M.cloudN === 1 ? ' file' : ' files') + ')</span>' : ''],\n			['<b>' + N(M.dirs[0])"),
    ("$('st-add').hidden = !partsNow() || isPhone;", "$('st-add').hidden = !(src && src.kind === 'native');"),
    ("		if (!rp && M.abs) wt.push(", "		if (M.whole && M.disk && M.disk.total - M.disk.free > M.total[0] * 1.02) wt.push(B(M.disk.total - M.disk.free - M.total[0]) + ' more is in use that no program can list: the system itself' + (MESDesk.mac ? ', snapshots,' : ', restore points,') + ' and folders that could not be read.');\n		if (!rp && M.abs) wt.push("),
    ("wt.push('More than 300,000 files: files under 1 MB are added up per folder.');", "wt.push('A great many files: those under ' + B(M.fold) + ' are added up per folder.');"),
    ("	if (isPhone || NS) $('st-chint').textContent =", "	if (isPhone) $('st-chint').textContent ="),
    ("$('st-info').innerHTML = '<h3>'", "$('st-info').innerHTML = !M ? '' : '<h3>'"),
    ("			(M.loc ? '<div class=\"st-iloc\">' + locLine(i) + '</div>' : '') +\n", "			deskCloud(i) +\n"),
    ("(sel >= 0 && !isRest(i) ? '<button type=\"button\" class=\"tu-btn tu-btn--ghost st-small\" data-act=\"table\">Show in table</button>' : '') + '</div>'", "deskBtns(i, 'st-small') + (sel >= 0 && !isRest(i) ? '<button type=\"button\" class=\"tu-btn tu-btn--ghost st-small\" data-act=\"table\">Show in table</button>' : '') + '</div>'"),
    ("<button type=\"button\" class=\"tu-btn tu-btn--ghost st-small\" data-act=\"copy\">Copy short path</button>'", "'"),
    ("'<button type=\"button\" class=\"tu-btn st-small\" data-act=\"copyfull\">📋 Copy full path</button>", "'<button type=\"button\" class=\"tu-btn tu-btn--ghost st-small\" data-act=\"copyfull\">Copy path</button>", 2),
    ("copyText(fullOf(i), 'Copied. ' + (OS === 'mac' ? 'In Finder press Cmd+Shift+G, paste, Return.' : 'Paste it into the File Explorer address bar and press Enter.')); return; }", "copyText(fullOf(i), 'Copied.'); return; }\n			if (b.hasAttribute('data-bin')) return toBin([i]);"),
    ("			var b = e.target.closest('[data-act]'); if (!b) return;\n", "			var sd = e.target.closest('[data-sd]'); if (sd) { deskDo(sd.getAttribute('data-sd'), idx()); return; }\n			var b = e.target.closest('[data-act]'); if (!b) return;\n"),
    ("	function fullOf(i) {\n		var rel = L.pathOf(M, i), b;\n", "	function fullOf(i) {\n		var rel = L.pathOf(M, i), b;\n		if (M.bases) { if (isRest(i)) return ''; var t = topOf(i), root = M.bases[t]; if (root == null) return ''; var r2 = rel.split('/').slice(M.combo ? 2 : 1), sp = MESDesk.mac ? '/' : '\\\\'; return r2.length ? root.replace(/[\\/\\\\]$/, '') + sp + r2.join(sp) : root; }\n"),
    ("		var f = isPhone || NS ? '' : fullOf(i), t = f || L.pathOf(M, i);", "		var f = fullOf(i), t = f || L.pathOf(M, i);"),
    ("toast(f ? 'Copied the full path. ' + (OS === 'mac' ? 'In Finder press Cmd+Shift+G, paste, Return.' : 'Paste it into the File Explorer address bar.') :", "toast(f ? 'Copied the full path.' :"),
    # lists: small pictures and a sheet, as in the phone app
    ("var n = nid(i), pic = NS && n >= 0 && (", "var n = nid(i), pic = n >= 0 && !M.isDir[i] && ("),
    ("(NS && nid(i) >= 0 ? '<button type=\"button\" class=\"tu-btn tu-btn--primary\" data-sh=\"open\">Open it</button>' : '')", "deskBtns(i, '')"),
    ("(NS && nid(i) >= 0 ? '<button type=\"button\" class=\"tu-btn tu-btn--ghost st-dangerlink\" data-sh=\"del\">Delete…</button>' : '')", "(deskCan(i) && !guard(i) ? '<button type=\"button\" class=\"tu-btn tu-btn--ghost st-dangerlink\" data-sh=\"del\">Move to ' + BINN + '…</button>' : '')"),
    ("				var b = e.target.closest('[data-sh]'), a = b && b.getAttribute('data-sh'), j = +d.getAttribute('data-i');\n", "				var sd = e.target.closest('[data-sd]'), b = e.target.closest('[data-sh]'), a = b && b.getAttribute('data-sh'), j = +d.getAttribute('data-i');\n				if (sd) return deskDo(sd.getAttribute('data-sd'), j);\n"),
    ("			'<div class=\"st-ipath\">' + esc(p >= 0 ? L.pathOf(M, p) : '') + '</div>' +\n", "			deskCloud(i) + '<div class=\"st-ipath\">' + esc(fullOf(i) || (p >= 0 ? L.pathOf(M, p) : '')) + '</div>' +\n"),
    (": NS ? '' : '<p class=\"tu-note\">This page never deletes anything.", ": deskGuard(i) || true ? deskGuard(i) : '<p class=\"tu-note\">This page never deletes anything."),
    ("(NS ? 'the app' : 'browsers') + ' can\\'t see when a file was last opened.'", "'the day it was last opened is not reliable, so it is not used.'"),
    ("NS && src && src.kind === 'native' && /^(big|old|dup)$/.test(P.tab)", "src && src.kind === 'native' && /^(big|old|dup|empty)$/.test(P.tab)"),
    ("'Select files to delete'", "'Select for the ' + BINN"),
    ("'Tap the files to delete'", "'Click what should go to the ' + BINN"),
    ("(n === 1 ? ' file' : ' files') + ' · ' + B(t)", "' chosen · ' + B(t)"),
    ("picked.forEach(function (i) { t += M.size[i]; });", "picked.forEach(function (i) { t += M.total[i]; });"),
    ("'>Delete…</button>';\n		}", "'>Delete…</button>';\n		}", "?"),
    ("(n ? '' : ' disabled') + '>Delete…</button>'", "(n ? '' : ' disabled') + '>Move to ' + BINN + '…</button>'"),
    ("	function startDelete(ids) {\n", "	function startDelete(ids) {\n		return toBin(ids);\n"),
    ("		var el = $('st-brsec'), list = NS || isPhone || (mode === 'demo' && !M.report) ? []", "		var el = $('st-brsec'), list = mode === 'demo' ? []"),
    ("W3.browserUse(M, !!M.abs, M.combo);\n		el.hidden", "W3.browserUse(M, !!M.whole, M.combo);\n		el.hidden"),
    ("' couldn\\'t be read' + (OS === 'mac' && !LINUX ? ' (macOS protects the profile). To measure it, open this page in ' + esc(b.name) + ' and drop its profile folder' : ', so the real size is larger') + '.", "' couldn\\'t be read, so the real size is larger."),
    # copies: every file is read in full, cloud files stay in the cloud
    ("'compares a small piece", "'compares a small piece", "?"),
    ("(NS && isIOS ? ' Files that are only in iCloud are skipped, not downloaded.' : '')", "' Files that are only in the cloud are skipped, not downloaded.'"),
    ("return M.size[i] > BIG_FILE && !(NS && isIOS) ? SAMPLE * 2 : M.size[i];", "return M.size[i];"),
    ("(NS && conf.length ?", "(conf.length ?"),
    # clean-up list: a button instead of a command
    ("		if (isPhone || NS || isRest(i) || (mode === 'demo' && !M.report)) return '';\n", "		if (!deskCan(i)) return '';\n"),
    ("(on ? '✓ On the clean-up list (remove)' : '🗑 Add to clean-up list') + '</button></div>';", "(on ? '✓ On the clean-up list (remove)' : 'Add to clean-up list') + '</button> <button type=\"button\" class=\"tu-btn tu-btn--ghost st-small st-dangerlink\" data-act=\"bin\" data-bin=\"1\">Move to ' + BINN + '…</button></div>';"),
    ("var f = M.abs || (P.bases && P.bases[OS + '|' + M.names[topOf(i)]]) ? fullOf(i) : '', b = '';", "if (homeNow && homeNow.free) return null; var f = fullOf(i), b = '';"),
    ("toast('On the clean-up list (below the lists). Nothing is deleted yet.');", "toast('On the clean-up list. Nothing has moved yet.');"),
    ("Deleting them here deletes them in the cloud", "Moving them to the ' + BINN + ' takes them out of the cloud"),
]
CLEAN0 = "			'<p>This page doesn\\'t delete anything. Check the list"
CLEAN1 = "to see the new sizes.</p>';\n"
CSS = """
#st{position:fixed;inset:0;margin:0;padding:0;max-width:none;overflow:auto;background:#f3f7f5;color:var(--st-fg);font-size:14px}html body.dark-mode #st{background:#121614}
#st .st-honest{display:none}#st .st-card,#st .tu-card{margin:0}#st .tu-btn{min-height:36px;padding:.35em .9em}#st .st-small{min-height:32px;padding:.25em .75em;font-size:.93em}
#st-pick{max-width:62em;margin:0 auto!important;padding:1.6em 1.6em 2em;border:0;background:none;box-shadow:none}body.dark-mode #st #st-pick{background:none}
#st .st-homewrap{border:0;padding:0;background:none;text-align:left}.sd-home>h2{margin:1.2em 0 .6em!important}.sd-home .st-pickbtns{justify-content:flex-start;margin-top:1.1em}.sd-home .st-big{font-size:1.05em}
.sd-disks{display:grid;gap:.7em}.sd-disk{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:1em;align-items:center;background:var(--st-card);border:1px solid var(--st-line);border-radius:.9em;padding:.9em 1.1em}.sd-disk .st-spline{display:flex;justify-content:space-between;gap:1em}.sd-disk .st-spline b{font-size:1.1em}.sd-disk .st-sbar{margin:.5em 0 0}.sd-disk .st-pic{font-size:2em}.sd-full b{background:#dc2626!important}
.sd-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(13.5em,1fr));gap:.6em}.sd-tiles .st-place{background:var(--st-card)}.sd-tiles .st-place>button:first-child{cursor:pointer;min-height:54px}.sd-tiles .st-place>button:hover{background:rgba(13,122,95,.1)}.sd-tiles small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#st-prog{max-width:46em;margin:12vh auto 0!important}
#st-res:not([hidden]){display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr);gap:.8em;height:100%;padding:.8em;box-sizing:border-box}
#st-sum,#st-clean{grid-column:1/-1}#st-clean{max-height:38vh;overflow:auto}#st .sd-a,#st .sd-b{position:relative;min-height:0;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:.8em;grid-row:3}.sd-a{grid-column:1}.sd-b{grid-column:2}
.sd-b>*{flex:none}#st-sum{padding:.8em 1.1em}#st-sum .st-stats{margin:.5em 0 0;gap:.5em}#st-sum .st-stat{padding:.45em .8em}#st-sum .tu-note{margin:.5em 0 0}#st-sum h2{margin:0}
#st-chartsec{flex:1 0 auto;display:flex;flex-direction:column;box-sizing:border-box;min-height:100%}#st-chartwrap{flex:1;display:flex!important;flex-direction:column;gap:.8em}#st-chartwrap[hidden]{display:none!important}#st-chartbox{flex:1 1 280px;min-height:280px;height:auto}#st #st-chartbox,#st #st-info{width:100%;max-width:none;box-sizing:border-box}#st-again,#st-lbtns .st-refresh,#st-tbtns .st-refresh{display:none!important}#st-info{flex:none;min-height:9.5em}
#st-chartbox .mes-grip{display:none}#st .st-del{margin-top:.7em}#st .st-del .tu-btn{margin-right:.4em}
#st-tablewrap{max-height:70vh}#st-panel .tu-table-wrap{max-height:none}#st .st-ltbl td{vertical-align:middle}#st .st-item{min-height:40px}#st .st-th{width:36px;height:36px}#st .st-shtop .st-th{width:96px;height:96px}
#st [data-how],#st [data-copy],#st [data-col=where],#st-cloudsec{display:none!important}
#st .st-lbig th:nth-child(5),#st .st-lbig td:nth-child(5){white-space:nowrap}
.is-drag #st{outline:4px solid #0d7a5f;outline-offset:-4px}
#st .st-pickbar{position:fixed}#st .st-export{padding:.9em 1.1em}
#st .tu-toast{z-index:2147483647}
@media (max-width:860px){#st-res:not([hidden]){display:block;height:auto}#st-res>*+*,.sd-b,.sd-a{margin-top:.8em!important}#st-chartsec{min-height:0}#st-chartbox{min-height:340px}}
"""


def WORDS(t):
    if '<section class="tu-card st-quota">' in t:   # what a browser may keep: only of use on the website
        i = t.index('<section class="tu-card st-quota">')
        t = t[:i] + t[t.index("</section>", i) + 10:]
    i = t.find(CLEAN0)
    if i >= 0:   # the script (the page's text goes through here too)
        j = t.index(CLEAN1, i) + len(CLEAN1)
        t = t[:i] + "			'<div class=\"tu-row\"><button type=\"button\" class=\"tu-btn st-danger\" id=\"st-clgo\">Move all to the ' + BINN + '…</button></div>';\n" + t[j:]
        a = "		else if (e.target.closest('#st-clclear')) { clean = []; renderClean(); renderInfo(); }\n"
        assert t.count(a) == 1
        t = t.replace(a, a + "		else if (e.target.closest('#st-clgo')) toBin(clean.slice());\n")
        a = "	function pickBar() {\n"
        assert t.count(a) == 1
        t = t.replace(a, "	function deskGuard(i) { var g = deskCan(i) && guard(i); return g ? '<p class=\"tu-note\">🔒 ' + esc(g.why) + '</p>' : ''; }\n" + a)
        i = t.index("	function download(name, text, type) {")
        j = t.index("	function base()", i)
        t = t[:i] + "	function download(name, text, type) { return MESDesk.saveFile(new Blob([text], { type: type }), name).then(function (n) { if (n) toast('Saved ' + n + '.'); }).catch(deskErr); }\n" + t[j:]
        i = t.index("	/* testing hook (?debug=1)")
        t = t[:i] + """	window.MESStorageApp = { M: function () { return M; }, toast: toast, busy: function () { return !!busy; }, sel: function () { return sel; }, zoom: function () { return zoom; }, zoomTo: function (i) { sel = -1; setZoom(i); }, pick: deskPick, scan: function (l) { return deskScan(adding && src && src.kind === 'native' ? src.ids.concat(l) : l, adding = false); },
		home: function () { if (busy) busy.cancel(); $('st-new').click(); }, refresh: doRefresh, stop: function () { if (busy) busy.cancel(); else if (hashRun && !hashRun.done) hashRun.stop = true; }, up: up, picked: function () { return Array.from(picked); }, toBin: toBin, act: deskDo, copy: function (i) { copyText(fullOf(i), 'Copied the full path.'); }, can: function (i) { return !!M && deskCan(i); },
		tab: function (t) { setTab(t); $('st-listsec').scrollIntoView({ block: 'nearest' }); }, select: function (i) { sel = i; drawOverlay(); renderInfo(); markRow(); }, full: fullOf, guard: guard, clean: function () { return clean; }, toggle: toggleClean, hashes: function () { return hashRun; }, sheet: openSheet };
})();
"""
    return t


JS += [("	$('st-add').onclick = function () {\n		adding = true;\n", "	$('st-add').onclick = function () { adding = true; deskPick(); return;\n")]


def after(www):
    shutil.copy(SRC / "places.js", www / "js" / "places.js")   # its rules for what must not be deleted also guard the Trash in src/disk.js
    assert "module.exports" in (www / "js" / "places.js").read_text()
