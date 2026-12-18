/* MES X Archive page (mes.fm/x): every post of x.com/MathEasySolns. Data: /x/data/index.json + c<k>.json (tool_apps_src/x/import.js, from the
 * owner's own X data archive + single posts from X's embed answer). X has no keyless feed, so there is no runtime top-up. Helpers: MESX (lib.js).
 * Cloned from the Telegram Archive page (tool_apps_src/telegram/app.js). */
(function () {
	'use strict';
	var T = window.MESX, root = document.getElementById('xa');
	if (!T || !root) return;
	function $(id) { return document.getElementById(id); }
	var esc = T.esc, KEY = 'mes-x:v1', PER = { grid: 36, list: 60 };
	// view options (this browser only): layout, columns, card size, text, pictures, compact, per page
	var opt = { dash: 1, lay: 'mas', cols: 0, size: 'm', txt: 'short', pics: 1, compact: 0, per: { grid: 36, list: 60 } }, SIZE_EM = { s: 13, m: 17, l: 23 };
	var idx = null, chunks = {}, posts = [], allLoaded = false, loading = null, st = T.parseQuery(location.search), shown = [], open = {};
	try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); if (!/[?&]view=/.test(location.search) && saved.view) st.view = saved.view;
		if (saved.o) {
			var o = saved.o;
			if (/^(mas|rows)$/.test(o.lay)) opt.lay = o.lay;
			if (o.cols >= 0 && o.cols <= 8) opt.cols = o.cols | 0;
			if (SIZE_EM[o.size]) opt.size = o.size;
			if (/^(short|full|none)$/.test(o.txt)) opt.txt = o.txt;
			opt.dash = o.dash === 0 ? 0 : 1; opt.pics = o.pics === 0 ? 0 : 1; opt.compact = o.compact ? 1 : 0;
			if (o.per) ['grid', 'list'].forEach(function (k) { if ([24, 36, 60, 120].indexOf(o.per[k]) >= 0) opt.per[k] = o.per[k]; });
		}
	} catch (e) { }
	PER = opt.per;
	var SITE_NAME = {}; T.SITES.forEach(function (s) { SITE_NAME[s.k] = s.name; });
	var PILLS = ['mes', 'yt', 'hive', 'tg', 'rum', 'ody', 'bc'];
	var MEDIA_NAME = { p: 'Photo', v: 'Video', g: 'GIF' };
	var KIND_NAME = {}; T.KINDS.forEach(function (k) { KIND_NAME[k.k] = k.name; });

	function toast(msg) { var t = $('xa-toast'); t.textContent = msg; t.classList.add('tu-toast--show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }
	function copy(text, msg) {
		function done() { toast(msg || 'Copied'); }
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy'); } ta.remove(); }
	}
	function syncUrl(push) {
		var u = location.pathname + T.toQuery(st) + location.hash;
		if (u !== location.pathname + location.search + location.hash) history[push ? 'pushState' : 'replaceState'](null, '', u);
		try { localStorage.setItem(KEY, JSON.stringify({ view: st.view, o: opt })); } catch (e) { }
	}

	// ---------- data ----------
	function getChunk(k) {
		if (chunks[k]) return Promise.resolve(chunks[k]);
		return fetch('/x/data/' + idx.chunks[k].f + '?v=' + encodeURIComponent(idx.generated)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { chunks[k] = d.posts; return d.posts; });
	}
	function rebuild() {
		var list = [], have = {};
		Object.keys(chunks).forEach(function (k) { chunks[k].forEach(function (p) { if (!have[p.i]) { have[p.i] = 1; list.push(p); } }); });
		posts = list;
		allLoaded = Object.keys(chunks).length === idx.chunks.length;
	}
	// Load every chunk (newest first) with a progress bar.
	function loadAll() {
		if (allLoaded) return Promise.resolve();
		if (loading) return loading;
		var n = idx.chunks.length, done = Object.keys(chunks).length, box = $('xa-load');
		box.hidden = false;
		function step() { $('xa-barin').style.width = Math.round(done / n * 100) + '%'; $('xa-loadt').textContent = 'Loading every post… ' + Math.round(done / n * 100) + '%'; }
		step();
		var seq = Promise.resolve();
		for (var k = n - 1; k >= 0; k--) (function (k) { seq = seq.then(function () { if (chunks[k]) return; return getChunk(k).then(function () { done++; step(); }); }); })(k);
		loading = seq.then(function () { rebuild(); box.hidden = true; loading = null; }, function (e) { loading = null; $('xa-loadt').textContent = 'Could not load every post. Please reload the page.'; throw e; });
		return loading;
	}
	// Newest-first browsing only: make sure enough chunks are there for page pg.
	// (also for the "Show" kind alone: chunks are added newest first until the page has enough matching posts)
	function loadFor(pg) {
		var need = pg * PER[st.view];
		function more() {
			rebuild();
			if (allLoaded || T.filter(posts, st).length >= need) return Promise.resolve();
			for (var k = idx.chunks.length - 1; k >= 0; k--) if (!chunks[k]) return getChunk(k).then(more);
			return Promise.resolve();
		}
		return more();
	}

	// ---------- render ----------
	function chip(k, label, n, on, cls) {
		return '<button type="button" class="tu-chip' + (cls ? ' ' + cls : '') + '" data-k="' + esc(k) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + (n === 0 && !on ? ' disabled' : '') + '>' + esc(label) + (n != null ? ' <span class="xa-n">' + n.toLocaleString('en-US') + '</span>' : '') + '</button>';
	}
	function drawChips() {
		var c;
		if (allLoaded) c = T.counts(posts, st);
		else c = { c: idx.cats, s: idx.sites, y: idx.years, m: idx.media, k: Object.assign({ own: idx.own, all: idx.count }, idx.kinds) };
		var other = allLoaded ? (c.c.other || 0) : null;
		$('xa-cats').innerHTML = T.CATS.map(function (x) { return chip(x.id, x.label, c.c[x.id] || 0, st.c === x.id); }).join('') + chip('other', 'Everything else', other, st.c === 'other');
		$('xa-sites').innerHTML = PILLS.map(function (k) { return chip(k, SITE_NAME[k], c.s[k] || 0, st.s === k, 'xa-pc xa-p-' + k); }).join('');
		var yrs = Object.keys(c.y).filter(function (y) { return +y; }).sort().reverse();
		if (st.y && yrs.indexOf(st.y) < 0) yrs.unshift(st.y);
		$('xa-yr').innerHTML = '<option value="">All years</option>' + yrs.map(function (y) { return '<option value="' + y + '"' + (y === st.y ? ' selected' : '') + '>' + y + ' (' + (c.y[y] || 0).toLocaleString('en-US') + ')</option>'; }).join('');
		var kopts = [['own', 'My posts, no replies'], ['all', 'Everything']].concat(T.KINDS.map(function (k) { return [k.k, k.name]; }));
		$('xa-kind').innerHTML = kopts.map(function (o) { var n = c.k[o[0]] || 0; return n || st.k === o[0] || o[0] === 'own' ? '<option value="' + o[0] + '"' + (st.k === o[0] ? ' selected' : '') + '>' + o[1] + ' (' + n.toLocaleString('en-US') + ')</option>' : ''; }).join('');
		$('xa-media').innerHTML = '<option value="">Everything</option>' + T.MEDIA.map(function (m) { var n = c.m[m.k] || 0; return n || st.m === m.k ? '<option value="' + m.k + '"' + (st.m === m.k ? ' selected' : '') + '>' + m.name + ' (' + n.toLocaleString('en-US') + ')</option>' : ''; }).join('');
	}
	function thumb(p) {
		var src = '', yt = null;
		if (p.mu || p.th) src = T.picUrl(p, 'small');
		else if ((yt = T.firstYt(p))) src = 'https://i.ytimg.com/vi/' + yt + '/mqdefault.jpg';
		var label = MEDIA_NAME[p.m] ? MEDIA_NAME[p.m] + (p.n > 1 ? ' · ' + p.n : '') : '';
		if (!src && !label) return '';
		var inner = src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"' + (yt ? ' width="320" height="180"' : '') + (p.th && p.mu ? ' data-alt="' + esc(T.picUrl({ mu: p.mu }, 'small')) + '" onerror="if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=\'\'}"' : '') + '>' : '<span class="xa-noimg">' + esc(label) + '<small>open on X</small></span>';
		return '<a class="xa-th' + (yt && !p.mu ? ' xa-th--yt' : '') + '" href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">' + inner + (src && label && !yt ? '<span class="xa-mt">' + esc(label) + '</span>' : '') + '</a>';
	}
	function pills(p) {
		var by = {};
		T.links(p).forEach(function (u) { var s = T.siteOf(u); if (PILLS.indexOf(s) >= 0 && !by[s]) by[s] = u; });
		return '<a class="xa-pl xa-p-x" href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener">View on X</a>' +
			PILLS.filter(function (s) { return by[s]; }).map(function (s) { return '<a class="xa-pl xa-p-' + s + '" href="' + esc(by[s]) + '" target="_blank" rel="noopener">' + esc(SITE_NAME[s]) + '</a>'; }).join('');
	}
	function meta(p) {
		var a = [], k = T.kindOf(p);
		if (p.d) a.push('<a href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener">' + esc(T.fmtDate(p.d)) + '</a>');
		if (k === 'r' && p.to) a.push(p.ri ? '<a href="https://x.com/' + esc(p.to) + '/status/' + esc(p.ri) + '" target="_blank" rel="noopener nofollow">↩ reply to @' + esc(p.to) + '</a>' : '↩ reply to @' + esc(p.to));
		else if (k === 't') a.push(p.ri ? '<a href="https://x.com/' + T.USER + '/status/' + esc(p.ri) + '" target="_blank" rel="noopener">🧵 thread</a>' : '🧵 thread');
		else if (k === 'q') a.push('❝ quote');
		else if (k === 's') a.push('🔁 repost');
		if (p.l) a.push('♥ ' + esc(T.fmtViews(p.l)));
		if (p.rp) a.push('🔁 ' + esc(T.fmtViews(p.rp)));
		return a.join(' · ');
	}
	function body(p) {
		var max = st.view === 'list' ? 700 : 320, h = '';
		if (opt.txt === 'full') max = 1e9;
		if (p.t && opt.txt === 'none') { }
		else if (p.t) {
			var long = p.t.length > max + 20, full = open[p.i];
			h += '<div class="xa-text">' + T.textHtml(p.t, long && !full ? max : 0) + '</div>';
			if (long) h += '<button type="button" class="xa-more" data-i="' + p.i + '">' + (full ? 'Show less' : 'Show more') + '</button>';
		} else if (opt.txt !== 'none') h += '<div class="xa-text xa-empty">' + esc(MEDIA_NAME[p.m] || 'Post') + ' without text</div>';
		return h;
	}
	// ---------- grid layout ----------
	function colCount(W) {
		var em = parseFloat(getComputedStyle($('xa-res')).fontSize) || 16;
		var n = opt.cols || Math.floor((W + 0.9 * em) / ((SIZE_EM[opt.size] + 0.9) * em));
		return Math.max(1, Math.min(n, Math.floor(W / (10 * em)) || 1));   // never thinner than ~10em on a phone
	}
	var lastW = 0, lt = 0;
	function layout(fresh) {
		var g = $('xa-items'); if (!g || st.view !== 'grid') return;
		var W = g.clientWidth; if (!W) return;
		var n = colCount(W); lastW = W;
		g.style.setProperty('--xa-n', n);
		if (!g.classList.contains('xa-grid--mas')) { g.style.height = ''; return; }
		var gap = (parseFloat(getComputedStyle(g).fontSize) || 16) * (opt.compact ? 0.5 : 0.9);
		var cw = (W - gap * (n - 1)) / n, kids = g.children, hs = [], i, tops = [];
		for (i = 0; i < n; i++) tops.push(0);
		for (i = 0; i < kids.length; i++) kids[i].style.width = cw + 'px';
		for (i = 0; i < kids.length; i++) hs.push(kids[i].offsetHeight);   // one reflow for all
		for (i = 0; i < kids.length; i++) {
			var c = 0; for (var k = 1; k < n; k++) if (tops[k] < tops[c] - 1) c = k;   // shortest column, leftmost on ties
			kids[i].style.left = (c * (cw + gap)) + 'px'; kids[i].style.top = tops[c] + 'px';
			tops[c] += hs[i] + gap;
		}
		g.style.height = Math.max(0, Math.max.apply(null, tops) - gap) + 'px';
		if (!fresh) g.classList.add('xa-ready'); else { g.classList.remove('xa-ready'); }
	}
	function relayout() { cancelAnimationFrame(lt); lt = requestAnimationFrame(function () { layout(false); }); }
	if (window.ResizeObserver) new ResizeObserver(function () { var g = $('xa-items'); if (g && g.clientWidth !== lastW) relayout(); }).observe($('xa-res'));
	else window.addEventListener('resize', relayout);
	$('xa-res').addEventListener('load', function (e) { if (e.target.tagName === 'IMG') relayout(); }, true);
	if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', relayout);
	// ---------- dashboard (filters at the side) + Fill window / Full screen ----------
	var dash = $('xa-dash'), cols = $('xa-cols'), dbtn = $('xa-dbtn');
	function scrollBox() { return dash.classList.contains('mes-pfill') || document.fullscreenElement === dash ? dash : null; }
	function applyDash() {
		var em = parseFloat(getComputedStyle(cols).fontSize) || 16, wide = cols.clientWidth >= 55 * em;
		dbtn.hidden = !wide; dbtn.setAttribute('aria-pressed', opt.dash ? 'true' : 'false');
		var on = wide && !!opt.dash;
		if (cols.classList.contains('is-dash') !== on) { cols.classList.toggle('is-dash', on); relayout(); }
	}
	dbtn.addEventListener('click', function () { opt.dash = opt.dash ? 0 : 1; syncUrl(false); applyDash(); });
	if (window.ResizeObserver) new ResizeObserver(applyDash).observe(cols); else window.addEventListener('resize', applyDash);
	applyDash();
	function panel() {
		if (!window.MESPanel) return false;
		MESPanel.add(dash, { bar: $('xa-vtools'), remember: 'xa-archive', step: false, onChange: function () { applyDash(); relayout(); } });
		return true;
	}
	if (!panel()) window.addEventListener('load', panel);
	function drawOpts() {
		var o = $('xa-opts'); o.dataset.v = st.view; o.dataset.auto = opt.cols ? '0' : '1';
		$('xa-lay').value = opt.lay; $('xa-cols').value = String(opt.cols); $('xa-size').value = opt.size;
		$('xa-txt').value = opt.txt; $('xa-per').value = String(opt.per[st.view]); $('xa-pics').checked = !!opt.pics; $('xa-compact').checked = !!opt.compact;
	}
	function setOpt(fn) { var first = (st.pg - 1) * PER[st.view]; fn(); st.pg = Math.floor(first / PER[st.view]) + 1; update(false, true); }
	$('xa-lay').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.lay = v; }); });
	$('xa-cols').addEventListener('change', function () { var v = +this.value; setOpt(function () { opt.cols = v; }); });
	$('xa-size').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.size = v; }); });
	$('xa-txt').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.txt = v; }); });
	$('xa-per').addEventListener('change', function () { var v = +this.value; setOpt(function () { opt.per[st.view] = v; }); });
	$('xa-pics').addEventListener('change', function () { var v = this.checked ? 1 : 0; setOpt(function () { opt.pics = v; }); });
	$('xa-compact').addEventListener('change', function () { var v = this.checked ? 1 : 0; setOpt(function () { opt.compact = v; }); });

	function render() {
		var partial = T.needsAll(st) && !allLoaded;
		var list = T.sortPosts(T.filter(posts, st), st.sort), per = PER[st.view];
		shown = list;
		var total = allLoaded || T.needsAll(st) ? list.length : st.k === 'own' ? idx.own : st.k === 'all' ? idx.count : (idx.kinds[st.k] || 0);
		var pages = Math.max(1, Math.ceil(total / per));
		st.pg = Math.min(Math.max(1, st.pg), pages);
		if (!partial && !allLoaded && st.pg * per > list.length) { loadFor(st.pg).then(render); }
		var items = list.slice((st.pg - 1) * per, st.pg * per), h;
		if (!items.length) h = partial ? '<p class="xa-empty">Searching every post…</p>' : '<p class="xa-empty">No post matches. <button type="button" class="tu-btn tu-btn--ghost" id="xa-clear2">Clear the filters</button></p>';
		else h = '<div class="xa-' + st.view + (st.view === 'grid' && opt.lay === 'mas' ? ' xa-grid--mas' : '') + (opt.compact ? ' xa-compact' : '') + '" id="xa-items">' + items.map(function (p) {
			return '<article class="xa-item">' + (opt.pics ? thumb(p) : '') + '<div class="xa-body"><div class="xa-meta">' + meta(p) + '</div>' + body(p) + '<div class="xa-pls">' + pills(p) + '</div></div></article>';
		}).join('') + '</div>';
		$('xa-res').innerHTML = h;
		drawOpts(); layout(true);
		var pg = '';
		if (pages > 1) pg = '<button type="button" class="tu-btn tu-btn--ghost" data-pg="' + (st.pg - 1) + '"' + (st.pg === 1 ? ' disabled' : '') + '>‹ Previous</button><span class="xa-pgn">Page ' + st.pg.toLocaleString('en-US') + ' of ' + pages.toLocaleString('en-US') + '</span><button type="button" class="tu-btn tu-btn--ghost" data-pg="' + (st.pg + 1) + '"' + (st.pg === pages ? ' disabled' : '') + '>Next ›</button>';
		$('xa-pager').innerHTML = pg;
		var all = idx.count;
		$('xa-sum').innerHTML = (T.needsAll(st) ? '<b>' + (partial ? '…' : total.toLocaleString('en-US')) + '</b> of ' : '<b>' + all.toLocaleString('en-US') + '</b> posts · ') +
			(T.needsAll(st) ? all.toLocaleString('en-US') + ' posts · ' : '') + 'from <a href="https://x.com/MathEasySolns" target="_blank" rel="noopener">x.com/MathEasySolns</a> · <span class="xa-upd">' + (idx.archiveDate ? 'Last X archive uploaded ' + esc(T.fmtDate(Date.parse(idx.archiveDate) / 1000)) : 'updated ' + esc(T.fmtDate(Date.parse(idx.generated) / 1000))) + '</span>';
		if (document.activeElement !== $('xa-q') && $('xa-q').value !== st.q) $('xa-q').value = st.q;
		$('xa-sort').value = st.sort;
		[].forEach.call($('xa-views').children, function (b) { b.setAttribute('aria-pressed', b.dataset.v === st.view ? 'true' : 'false'); });
		drawChips();
		$('xa-kind').value = st.k;
		if (partial) loadAll().then(render, function () { });
	}
	function update(push, keepPage) { if (!keepPage) st.pg = 1; syncUrl(push); render(); }

	// ---------- events ----------
	var qt;
	$('xa-q').addEventListener('input', function () { clearTimeout(qt); var v = this.value; qt = setTimeout(function () { st.q = v; update(false); }, 200); });
	$('xa-sort').addEventListener('change', function () { st.sort = this.value; update(true); });
	$('xa-yr').addEventListener('change', function () { st.y = this.value; update(true); });
	$('xa-media').addEventListener('change', function () { st.m = this.value; update(true); });
	$('xa-kind').addEventListener('change', function () { st.k = this.value; update(true); });
	$('xa-views').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var first = (st.pg - 1) * PER[st.view]; st.view = b.dataset.v; st.pg = Math.floor(first / PER[st.view]) + 1; update(true, true); });
	$('xa-cats').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; st.c = st.c === b.dataset.k ? '' : b.dataset.k; update(true); });
	$('xa-sites').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; st.s = st.s === b.dataset.k ? '' : b.dataset.k; update(true); });
	$('xa-share').addEventListener('click', function () { syncUrl(false); copy(location.origin + location.pathname + T.toQuery(st), 'Link to this list copied'); });
	function reset() { var v = st.view; st = T.parseQuery(''); st.view = v; $('xa-q').value = ''; update(true); }
	$('xa-reset').addEventListener('click', reset);
	$('xa-res').addEventListener('click', function (e) {
		var m = e.target.closest('.xa-more');
		if (m) { var i = +m.dataset.i; open[i] = !open[i]; render(); return; }
		if (e.target.id === 'xa-clear2') reset();
	});
	// missing pictures: drop the image, keep the "open on X" box
	$('xa-res').addEventListener('error', function (e) {
		var img = e.target; if (!img || img.tagName !== 'IMG') return;
		var a = img.closest('.xa-th'); if (!a) return;
		var mt = a.querySelector('.xa-mt');
		a.innerHTML = '<span class="xa-noimg">' + (mt ? esc(mt.textContent) : 'Picture') + '<small>open on X</small></span>';
		a.classList.remove('xa-th--yt');
	}, true);
	$('xa-pager').addEventListener('click', function (e) {
		var b = e.target.closest('button[data-pg]'); if (!b || b.disabled) return;
		st.pg = +b.dataset.pg; update(true, true);
		var box = scrollBox();
		if (box) { box.scrollTo({ top: Math.max(0, $('xa-res').getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 60), behavior: 'smooth' }); return; }
		var top = $('xa-res').getBoundingClientRect().top + window.scrollY - 90;
		window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
	});
	window.addEventListener('popstate', function () { var v = st.view; st = T.parseQuery(location.search); if (!/[?&]view=/.test(location.search)) st.view = v; if (idx) render(); });
	document.addEventListener('keydown', function (e) {
		if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && !e.ctrlKey && !e.metaKey) { e.preventDefault(); $('xa-q').focus(); }
	});

	$('xa-q').value = st.q;
	fetch('/x/data/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
		idx = d;
		$('xa-q').placeholder = 'Search all ' + d.count.toLocaleString('en-US') + ' posts… (press /)';
		return getChunk(d.chunks.length - 1);
	}).then(function () {
		rebuild(); render();
	}).catch(function () { $('xa-sum').textContent = 'Could not load the archive. Please reload the page.'; });
})();
