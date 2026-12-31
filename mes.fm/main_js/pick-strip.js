/* The things picked on /emoji ("Your emojis") and /symbols ("Your symbols"), one tile each under the text box: drag a tile to another place, or press
   it and use the buttons (move left / right, delete), which also works on a phone. In the text box itself Backspace, Delete and Ctrl+X take out what the
   cursor stands at, and the next pick goes in at the cursor.
   var S = MESPickStrip({ input: <input readonly>, arr: [chars], view: fn(char) -> its text in the box, join: "", noun: "emoji", nouns: "emojis" });
   S.add(char), S.clear(), S.draw() (after the view changed), S.arr. */
(function () {
	"use strict";
	var CSS = '.mps{margin-top:.55em}.mps[hidden]{display:none}.mps__l{display:flex;flex-wrap:wrap;gap:6px;position:relative}' +
		'.mps__c{font:inherit;font-size:1.35em;line-height:1;min-width:44px;height:44px;padding:0 .4em;border:1px solid #b9c1cc;border-radius:8px;background:#fff;color:#222;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}' +
		'.mps__c:hover{border-color:#5b6b80}.mps__c:focus-visible{outline:2px solid #1f6feb;outline-offset:2px}.mps__c.is-on{border-color:#1f6feb;box-shadow:0 0 0 2px #1f6feb}.mps__c.is-drag{opacity:.45;cursor:grabbing}' +
		'.mps__b{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;min-height:40px}.mps__b button{font:inherit;font-size:.9em;min-height:40px;padding:0 .8em;border:1px solid #b9c1cc;border-radius:8px;background:#fff;color:#222;cursor:pointer}' +
		'.mps__b button:hover:not(:disabled){background:#eef2f7}.mps__b button:disabled{opacity:.45;cursor:default}.mps__b button.mps__del{color:#a8201a;border-color:#d99a97}.mps__t{font-size:.85em;color:#566070}' +
		'body.dark-mode .mps__c,body.dark-mode .mps__b button{background:#23262b;color:#e6e6e6;border-color:#4a5462}body.dark-mode .mps__c.is-on{border-color:#8ec5ff;box-shadow:0 0 0 2px #8ec5ff}body.dark-mode .mps__c:focus-visible{outline-color:#8ec5ff}' +
		'body.dark-mode .mps__b button:hover:not(:disabled){background:#30353c}body.dark-mode .mps__b button.mps__del{color:#ff9d97;border-color:#7a4643}body.dark-mode .mps__t{color:#a9b0ba}@media print{.mps{display:none!important}}';
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	/* pure: move item i so that it ends up at place j */
	function move(a, i, j) { a = a.slice(); j = Math.max(0, Math.min(a.length - 1, j)); a.splice(j, 0, a.splice(i, 1)[0]); return a; }
	/* pure: which items the letters s..e of the text belong to -> [from, to); lens = the length of each item's text, gap = the length of what is between them */
	function span(lens, gap, s, e) {
		var at = 0, from = lens.length, to = 0; lens.forEach(function (n, i) { var z = at + n; if (at < e && z > s) { from = Math.min(from, i); to = i + 1; } at = z + gap; });
		return to > from ? [from, to] : null;
	}
	/* pure: how many items lie before the letter p */
	function before(lens, gap, p) { var at = 0, n = 0; lens.forEach(function (l) { if (at + l <= p) n++; at += l + gap; }); return n; }
	window.MESPickStrip = function (o) {
		var inp = o.input, S = { arr: o.arr || [] }, on = -1, old = null, box = document.createElement("div"), view = o.view || String, gap = (o.join || "").length;
		if (!document.getElementById("mps-css")) { var st = document.createElement("style"); st.id = "mps-css"; st.textContent = CSS; document.head.appendChild(st); }
		box.className = "mps"; box.hidden = true; box.innerHTML = '<div class="mps__l" role="group" aria-label="Your ' + o.nouns + ', one by one"></div><div class="mps__b"></div>'; (o.after || inp.parentNode).insertAdjacentElement("afterend", box);
		var list = box.firstChild, bar = box.lastChild;
		function lens() { return S.arr.map(function (c) { return view(c).length; }); }
		function caret(n) { var p = 0; lens().slice(0, n).forEach(function (l) { p += l + gap; }); try { inp.setSelectionRange(Math.min(p, inp.value.length), Math.min(p, inp.value.length)); } catch (e) {} }
		function set(a, keep) { if (keep !== false) old = S.arr; S.arr = a; }
		function tools() {
			var n = S.arr.length, c = S.arr[on], h = "";
			if (c != null) h = '<button type="button" data-m="-1"' + (on ? "" : " disabled") + '>&#8592; Move left</button><button type="button" data-m="1"' + (on < n - 1 ? "" : " disabled") + '>Move right &#8594;</button><button type="button" class="mps__del" data-m="x">&#10005; Delete</button><span class="mps__t">' + esc(c) + " is " + (on + 1) + " of " + n + "</span>";
			else h = '<span class="mps__t">' + (n ? "Drag to change the order, or press one to move or delete it." : "All gone.") + "</span>";
			bar.innerHTML = h + (old ? '<button type="button" data-m="u">&#8630; Undo</button>' : "");
		}
		S.draw = function () {
			inp.value = S.arr.map(view).join(o.join || ""); if (on >= S.arr.length) on = -1;
			box.hidden = !S.arr.length && !old;
			list.innerHTML = S.arr.map(function (c, i) { return '<button type="button" class="mps__c' + (i === on ? " is-on" : "") + '" data-i="' + i + '" aria-pressed="' + (i === on) + '" aria-label="' + esc(c) + ", " + (i + 1) + " of " + S.arr.length + '">' + esc(c) + "</button>"; }).join("");
			tools();
		};
		function focus(i) { var b = list.children[i]; if (b) b.focus({ preventScroll: true }); }
		function del(i) { var a = S.arr.slice(); a.splice(i, 1); set(a); on = a.length ? Math.min(i, a.length - 1) : -1; S.draw(); }
		function go(i, d) { var j = i + d; if (j < 0 || j >= S.arr.length) return; set(move(S.arr, i, j)); on = j; S.draw(); }
		S.add = function (c) { var n = before(lens(), gap, inp.selectionStart == null ? inp.value.length : inp.selectionStart), a = S.arr.slice(); a.splice(n, 0, c); set(a, false); old = null; on = -1; S.draw(); caret(n + 1); };
		S.clear = function () { if (S.arr.length) set([]); on = -1; S.draw(); };
		bar.addEventListener("click", function (e) {
			var b = e.target.closest("[data-m]"), m = b && b.dataset.m; if (!m) return;
			if (m === "u") { S.arr = old; old = null; on = -1; S.draw(); caret(S.arr.length); return; }
			if (m === "x") del(on); else go(on, +m);
			var n = bar.querySelector('[data-m="' + m + '"]:not(:disabled)') || bar.querySelector("button:not(:disabled)"); if (n) n.focus({ preventScroll: true });
		});
		list.addEventListener("keydown", function (e) {
			var b = e.target.closest("[data-i]"), i = b ? +b.dataset.i : -1, d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (i < 0) return;
			if (d) { e.preventDefault(); if (e.shiftKey || e.altKey) { go(i, d); focus(on); } else focus(i + d); }
			else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); del(i); focus(on); }
			else if (e.key === "Escape" && on >= 0) { on = -1; S.draw(); focus(i); }
			else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); on = on === i ? -1 : i; S.draw(); focus(i); }
		});
		/* drag with mouse, finger or pen; a press without moving picks the tile */
		var g = null;
		list.addEventListener("pointerdown", function (e) { var b = e.target.closest("[data-i]"); if (!b || e.button) return; g = { i: +b.dataset.i, from: S.arr, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; try { list.setPointerCapture(e.pointerId); } catch (x) {} });
		list.addEventListener("pointermove", function (e) {
			if (!g || e.pointerId !== g.id) return; if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return;
			if (!g.moved) { g.moved = true; on = -1; S.draw(); list.children[g.i].classList.add("is-drag"); }
			var best = g.i, bd = 1e9; [].forEach.call(list.children, function (c, i) { var r = c.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, (e.clientY - r.top - r.height / 2) * 1.6); if (d < bd) { bd = d; best = i; } });
			if (best !== g.i) { S.arr = move(S.arr, g.i, best); g.i = best; S.draw(); list.children[best].classList.add("is-drag"); }
		});
		function end(e) {
			if (!g || e.pointerId !== g.id) return; var q = g; g = null;
			if (q.moved) { if (e.type === "pointercancel") S.arr = q.from; else if (S.arr !== q.from) old = q.from; S.draw(); caret(S.arr.length); }
			else if (e.type === "pointerup") { on = on === q.i ? -1 : q.i; S.draw(); focus(q.i); }
		}
		list.addEventListener("pointerup", end); list.addEventListener("pointercancel", end);
		/* the text box: read-only for typing, but these keys work at its cursor */
		inp.addEventListener("keydown", function (e) {
			var s = inp.selectionStart, z = inp.selectionEnd, L = lens(), k = e.key, r, cut = (e.ctrlKey || e.metaKey) && /^x$/i.test(k); if (!S.arr.length || k !== "Backspace" && k !== "Delete" && !cut) return;
			if (cut && s === z) return;
			if (cut) { try { document.execCommand("copy"); } catch (x) {} }
			if (s !== z) r = span(L, gap, s, z); else { var n = before(L, gap, s); r = k === "Backspace" ? n > 0 ? [n - 1, n] : null : n < L.length ? [n, n + 1] : null; }
			e.preventDefault(); if (!r) return; var a = S.arr.slice(); a.splice(r[0], r[1] - r[0]); set(a); on = -1; S.draw(); caret(r[0]);
		});
		S.draw(); return S;
	};
	window.MESPickStrip.pure = { move: move, span: span, before: before };
})();
