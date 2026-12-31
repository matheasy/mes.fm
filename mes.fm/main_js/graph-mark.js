/* MES text on a graph (2026-12-31): one line of your own words on the picture (to begin with the page's address), to move, resize, retype or close.
 *   var mark = MESMark.make({ stage: el, text: 'mes.fm/3d', get: function () { return look; }, set: function (patch, done) {...}, say: toast })
 * look keys: mk 1 = shown, mt words ('' = opts.text), ms size in px, mx / my place in percent of the free room (so it is in view at any size), mc colour as rrggbb ('' = red)
 *   mark.paint()          after the look changed        mark.draw(ctx, W, H)  the same on a picture of W x H
 *   mark.fields(ck, tx, sl)  rows for a Format panel    mark.value(input)     the look value of such a row, undefined when it is not one of these */
window.MESMark = (function () {
	'use strict';
	var FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif', RED = 'e11d48', EDGE = 6, ruler = null;
	var CSS = '.mes-mk{position:absolute;z-index:2;margin:0;line-height:1.2;white-space:pre;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}.mes-mk[hidden]{display:none}' +
		'.mes-mk .mes-mk-t{display:block;font:inherit;line-height:1.2;color:var(--mk) !important;background:none;border-radius:0.1em}.mes-mk:hover,.mes-mk.is-on,.mes-mk:focus-visible{outline:1.5px dashed #8a919c;outline-offset:2px}' +
		'.mes-mk .mes-mk-in{position:absolute;inset:0;box-sizing:border-box;width:100%;height:100%;min-width:0;margin:0;padding:0;border:0;border-radius:0;background:none;color:var(--mk) !important;font:inherit;line-height:1.2;letter-spacing:inherit;outline:none;box-shadow:none;cursor:text;user-select:text;-webkit-user-select:text}.mes-mk.is-typing .mes-mk-t{visibility:hidden}' +
		'.mes-mk .mes-mk-x,.mes-mk .mes-mk-h{position:absolute;display:none;margin:0;padding:0;box-sizing:border-box}.mes-mk:hover .mes-mk-x,.mes-mk.is-on .mes-mk-x,.mes-mk:focus-within .mes-mk-x,.mes-mk:hover .mes-mk-h,.mes-mk.is-on .mes-mk-h{display:block}' +
		'.mes-mk .mes-mk-x{top:50%;transform:translateY(-50%);width:26px;height:26px;border:1px solid #8a919c;border-radius:50%;background:#fff;color:#1f2733;font:600 13px/1 ' + FONT.replace(/"/g, "'") + ';cursor:pointer}.mes-mk .mes-mk-h{width:14px;height:14px;border:2px solid #fff;border-radius:50%;background:#2160d0;box-shadow:0 0 0 1px #2160d0}' +
		'.mes-mk.on-right .mes-mk-x{right:calc(100% + 4px)}.mes-mk:not(.on-right) .mes-mk-x{left:calc(100% + 4px)}.mes-mk .mes-mk-x::before{content:"";position:absolute;inset:-6px}.mes-mk .mes-mk-h::before{content:"";position:absolute;inset:-9px}' +
		'.mes-mk.on-right .mes-mk-h{left:-8px}.mes-mk:not(.on-right) .mes-mk-h{right:-8px}.mes-mk.on-foot .mes-mk-h{top:-8px;cursor:nesw-resize}.mes-mk:not(.on-foot) .mes-mk-h{bottom:-8px;cursor:nesw-resize}.mes-mk.on-foot.on-right .mes-mk-h,.mes-mk:not(.on-foot):not(.on-right) .mes-mk-h{cursor:nwse-resize}' +
		'html body.dark-mode .mes-mk .mes-mk-x{background:#2b2d34;color:#eceff4}';
	function width(t, size) { ruler = ruler || document.createElement('canvas').getContext('2d'); ruler.font = '800 100px ' + FONT; return ruler.measureText(t).width * size / 100; }
	function make(o) {
		var typing = false, d = null, el = document.createElement('div');
		if (!document.getElementById('mes-mk-css')) { var s = document.createElement('style'); s.id = 'mes-mk-css'; s.textContent = CSS; document.head.appendChild(s); }
		el.className = 'mes-mk'; el.tabIndex = 0; el.setAttribute('role', 'button'); el.innerHTML = '<span class="mes-mk-t"></span><button type="button" class="mes-mk-x" title="Take this text away (Format brings it back)" aria-label="Take this text away">✕</button><i class="mes-mk-h" title="Drag to resize"></i>'; o.stage.appendChild(el);
		var span = el.firstChild, x = el.querySelector('.mes-mk-x'), h = el.querySelector('.mes-mk-h');
		function words() { return o.get().mt.trim() || o.text; }
		function color() { var c = o.get().mc; return '#' + (/^[0-9a-f]{6}$/i.test(c) ? c : RED); }
		/* where it is on a picture of W x H: never wider than the picture */
		function spot(W, H, t) { var S = o.get(), w = width(t, S.ms), z = w > W - 2 * EDGE ? S.ms * (W - 2 * EDGE) / w : S.ms; w = width(t, z); return { z: z, w: w, h: z * 1.2, x: EDGE + (W - 2 * EDGE - w) * S.mx / 100, y: EDGE + Math.max(0, H - 2 * EDGE - z * 1.2) * S.my / 100 }; }
		function paint(t) {
			var S = o.get(); el.hidden = !S.mk && !typing; if (el.hidden) { el.classList.remove('is-on'); return; } if (typeof t !== 'string') t = typing ? el.querySelector('input').value || ' ' : words();
			var p = spot(o.stage.clientWidth, o.stage.clientHeight, t); span.textContent = t; el.style.font = '800 ' + p.z + 'px ' + FONT; el.style.lineHeight = '1.2'; el.style.setProperty('--mk', color());
			el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.width = Math.ceil(p.w) + 'px'; el.style.height = p.h + 'px'; el.classList.toggle('on-right', p.x + p.w / 2 > o.stage.clientWidth / 2); el.classList.toggle('on-foot', S.my > 50);
			el.setAttribute('aria-label', 'Text on the picture: ' + t + '. Enter to change it, arrow keys to move it.'); if (!typing) el.title = 'Drag to move, click to change the words';
		}
		function hide() { typing = false; o.set({ mk: 0 }, true); paint(); if (o.say) o.say('Text taken away. Format brings it back.'); }
		function place(px, py) { var p = spot(o.stage.clientWidth, o.stage.clientHeight, words()), rw = Math.max(1, o.stage.clientWidth - 2 * EDGE - p.w), rh = Math.max(1, o.stage.clientHeight - 2 * EDGE - p.h), c = function (v) { return +Math.max(0, Math.min(100, v)).toFixed(1); }; return { mx: c((px - EDGE) / rw * 100), my: c((py - EDGE) / rh * 100) }; }
		function type() {
			if (typing) return; typing = true; el.classList.add('is-typing', 'is-on'); el.title = ''; var i = document.createElement('input'); i.type = 'text'; i.className = 'mes-mk-in'; i.maxLength = 120; i.value = words(); i.setAttribute('aria-label', 'Words on the picture'); el.appendChild(i); paint(); i.focus({ preventScroll: true }); i.select();
			function end(keep) {
				if (!typing) return; typing = false; var v = i.value.trim(); i.remove(); el.classList.remove('is-typing', 'is-on'); if (keep && !v) { hide(); return; }
				if (keep) o.set({ mt: v === o.text ? '' : v }, true); paint();
			}
			i.oninput = function () { paint(); }; i.onblur = function () { end(true); };
			i.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter'); if (!el.hidden) el.focus({ preventScroll: true }); } };
		}
		el.addEventListener('pointerdown', function (e) {
			if (e.button > 0 || typing || x.contains(e.target)) return; e.preventDefault(); el.classList.add('is-on'); try { el.setPointerCapture(e.pointerId); } catch (q) {}
			d = { x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, z: spot(o.stage.clientWidth, o.stage.clientHeight, words()).z, size: h === e.target, r: el.classList.contains('on-right'), f: el.classList.contains('on-foot'), on: false };
		});
		el.addEventListener('pointermove', function (e) {
			if (!d) return; var mx = e.clientX - d.x, my = e.clientY - d.y; if (!d.on && Math.hypot(mx, my) < 4) return; d.on = true;
			if (d.size) { if (d.r) mx = -mx; if (d.f) my = -my; var z = Math.max(10, Math.min(120, Math.round(d.z * (1 + (mx * d.w + my * d.h) / (d.w * d.w + d.h * d.h)) * 2) / 2)); o.set({ ms: z }); z = spot(o.stage.clientWidth, o.stage.clientHeight, words()); o.set(place(d.r ? d.l + d.w - z.w : d.l, d.f ? d.t + d.h - z.h : d.t)); }   // the far corner stays
			else o.set(place(d.l + mx, d.t + my));
			paint();
		});
		function up(e) { if (!d) return; var q = d; d = null; if (q.on) o.set({}, true); else if (e.type === 'pointerup' && !q.size) type(); }
		el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
		x.addEventListener('click', function (e) { e.stopPropagation(); hide(); }); x.addEventListener('pointerdown', function (e) { e.preventDefault(); });
		el.addEventListener('keydown', function (e) {
			if (e.target !== el) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); type(); return; } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); hide(); return; }
			var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = e.shiftKey ? 40 : 10; if (!k) return; e.preventDefault(); e.stopPropagation(); o.set(place(el.offsetLeft + k[0] * n, el.offsetTop + k[1] * n), true); paint();
		});
		document.addEventListener('pointerdown', function (e) { if (!el.contains(e.target)) el.classList.remove('is-on'); }, true);
		if (window.ResizeObserver) new ResizeObserver(function () { paint(); }).observe(o.stage); else window.addEventListener('resize', function () { paint(); }); paint();
		return {
			paint: paint, el: el,
			draw: function (ctx, W, H) { if (!o.get().mk) return; var t = words(), p = spot(W, H, t); ctx.save(); ctx.globalAlpha = 1; ctx.font = '800 ' + p.z + 'px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = color(); ctx.fillText(t, p.x, p.y + p.h / 2); ctx.restore(); },
			fields: function (ck, tx, sl) { return '<h4>Text on the picture</h4>' + ck('mk', 'Show') + tx('mt', 'Words', o.text) + sl('ms', 'Size', 1) + '<label class="mes-mk-c" style="display:flex;gap:0.6em;align-items:center;margin:0.4em 0;font-weight:400">Colour <input type="color" data-k="mc" aria-label="Colour of the text" style="width:2.4em;height:2em;padding:0;border:0;background:none;cursor:pointer"></label>'; },
			show: function (box) { var c = box.querySelector('input[data-k=mc]'); if (c) c.value = color(); },
			value: function (i) { var k = i.dataset.k; if (!/^m[ktsc]$/.test(k || '')) return null; var v = {}; v[k] = k === 'mk' ? +i.checked : k === 'mc' ? (i.value.slice(1).toLowerCase() === RED ? '' : i.value.slice(1).toLowerCase()) : k === 'ms' ? +i.value : i.value; if (k !== 'mk') v.mk = 1; return v; }
		};
	}
	return { make: make };
})();
