/* MES GPA Calculator translations (same scheme as the Audio Editor): the list of English strings to translate, and checks of every language file.
 *   node tool_apps_src/gpacalculator/i18n/extract.js           -> writes i18n/en.json (every key)
 *   node tool_apps_src/gpacalculator/i18n/extract.js --check   -> checks every i18n/<code>.json: all keys, same {placeholders}, same HTML tags, no ASCII ", seo/<code>.html exists
 * Keys = the English text: T("...") literals in app.js and {{tr:...}} in content.html. */
'use strict';
const fs = require('fs'), path = require('path'), DIR = __dirname, SRC = path.join(DIR, '..');
function unq(t, q) { return t.replace(q === "'" ? /\\'/g : /\\"/g, q).replace(/\\n/g, '\n').replace(/\\\\/g, '\\'); }
function collect() {
	const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), html = fs.readFileSync(path.join(SRC, 'content.html'), 'utf8'), keys = new Set();
	const re = /(^|[^\w.$])T\(\s*(['"])((?:(?!\2)[^\\]|\\.)*)\2/g; let m;
	while ((m = re.exec(app))) keys.add(unq(m[3], m[2]));
	(html.match(/\{\{tr:([\s\S]*?)\}\}/g) || []).forEach((x) => keys.add(x.slice(5, -2)));
	return [...keys].filter((k) => k && /[A-Za-z]/.test(k.replace(/\{\w+\}/g, ''))).sort();
}
function phs(s) { return (String(s).match(/\{\w+\}/g) || []).sort().join(','); }
function tags(s) { return (String(s).match(/<\/?[a-z]+\b/gi) || []).map((t) => t.toLowerCase()).sort().join(','); }
const keys = collect();
module.exports = { keys };
if (require.main !== module) return;
if (process.argv.includes('--check')) {
	let bad = 0;
	fs.readdirSync(DIR).filter((f) => /^[a-z]{2}(-[A-Z]{2})?\.json$/.test(f) && f !== 'en.json').forEach((f) => {
		const code = f.slice(0, -5), L = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')), miss = [], wrong = [];
		keys.forEach((k) => { const t = L.s && L.s[k]; if (typeof t !== 'string' || !t.trim()) miss.push(k); else if (phs(t) !== phs(k) || tags(t) !== tags(k) || (t.includes('"') && !k.includes('"'))) wrong.push(k); });
		['name', 'title', 'page_title', 'tag', 'desc', 'meta_desc', 'doc_title', 'og_locale', 'lang_label'].forEach((k) => { if (!L.meta || !L.meta[k]) miss.push('meta:' + k); });
		if (!fs.existsSync(path.join(SRC, 'seo', code + '.html'))) miss.push('seo/' + code + '.html');
		const extra = Object.keys(L.s || {}).filter((k) => !keys.includes(k));
		console.log(code + ': ' + keys.length + ' keys' + (miss.length ? ', MISSING ' + miss.length : '') + (wrong.length ? ', MISMATCH ' + wrong.length : '') + (extra.length ? ', ' + extra.length + ' unused' : ''));
		if (process.argv.includes('-v')) { miss.forEach((k) => console.log('   missing: ' + k)); wrong.forEach((k) => console.log('   mismatch: ' + k + '  =>  ' + L.s[k])); extra.forEach((k) => console.log('   unused: ' + k)); }
		if (miss.length || wrong.length) bad++;
	});
	process.exitCode = bad ? 1 : 0;
} else {
	fs.writeFileSync(path.join(DIR, 'en.json'), JSON.stringify({ README: 'Make <code>.json with meta {name, title, page_title, tag, desc, meta_desc, doc_title, og_locale, lang_label} and s {English: translation}. Keep {placeholders}, HTML tags, &entities;, letters (A, B+, O, P), numbers and names. No ASCII double quotes in translations. Check: node tool_apps_src/gpacalculator/i18n/extract.js --check -v', strings: keys }, null, '\t') + '\n');
	console.log(keys.length + ' strings -> i18n/en.json');
}
