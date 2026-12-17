/* Drag the markers of a 0-100% meter (2026-12-06; the Grade / Midterm calculators' "now" and "goal" lines).
   MESMeterDrag.attach(container, {track: ".gc-track" | "self"}): every element inside `container` with data-input="<input id>" is a draggable
   marker; dragging it (mouse / touch / pen) or pressing ← → (Shift = 5) on it writes a whole-number % into that input and fires a
   bubbling "input" event, so the page recalculates as if typed. The page may redraw the meter on every change: listeners sit on the
   container, and keyboard focus is put back on the redrawn marker. data-scale="a,b" on a marker: it shows a + b * value (see toInput). A press on the track itself grabs the nearest marker. */
(function () {
  "use strict";
  if (window.MESMeterDrag) return;
  var css = "[data-input].md-mark{cursor:ew-resize;touch-action:none;outline:none}" +
    "[data-input].md-mark::before{content:'';position:absolute;left:-1.1em;right:-1.1em;top:-1.8em;bottom:-1em}" +
    "[data-input].md-mark::after{content:'';position:absolute;left:50%;top:50%;width:1.15em;height:1.15em;transform:translate(-50%,-50%);border-radius:50%;background:inherit;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);transition:transform .12s}" +
    "[data-input].md-mark:hover::after,[data-input].md-mark.md-on::after{transform:translate(-50%,-50%) scale(1.2)}" +
    "body.dark-mode [data-input].md-mark::after{border-color:#1b1b1b}" +
    "[data-input].md-mark:focus-visible{box-shadow:0 0 0 3px rgba(20,121,199,.55)}" +
    "[data-input].md-mark.md-on{box-shadow:0 0 0 3px rgba(20,121,199,.4)}" +
"[data-input].md-wi{background:repeating-linear-gradient(#1479c7 0 4px,transparent 4px 7px)!important;width:0.22em!important}" +
    "[data-input].md-wi span{bottom:auto!important;top:100%!important;margin:0.35em 0 0!important;color:#1479c7!important}" +
    "[data-input].md-wi::after{background:#1479c7}body.dark-mode [data-input].md-wi::after{background:#7cc0f5}" +
    "body.dark-mode [data-input].md-wi{background:repeating-linear-gradient(#7cc0f5 0 4px,transparent 4px 7px)!important}body.dark-mode [data-input].md-wi span{color:#7cc0f5!important}" +
    ".md-hasw{margin-bottom:2.6em!important}" +
    ".md-hint{font-size:0.85em;color:#6a7280;margin:0.25em 0.4em 0}body.dark-mode .md-hint{color:#a0a8b3}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function setVal(id, v) {
    var inp = document.getElementById(id); if (!inp) return;
    var s = String(Math.round(v));
    if (inp.value === s) return;
    inp.value = s; inp.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function attach(box, opt) {
    if (!box || box.__md) return; box.__md = true;
    var trackSel = (opt && opt.track) || "[data-track]", drag = null, focusId = null;
    function trackEl() { return trackSel === "self" ? box : box.querySelector(trackSel); }
    function prep() {
      box.querySelectorAll("[data-input]").forEach(function (m) {
        if (m.__md) return; m.__md = true; m.classList.add("md-mark");
        m.tabIndex = 0; m.setAttribute("role", "slider"); m.setAttribute("aria-valuemin", "0"); m.setAttribute("aria-valuemax", "100");
        var v = parseFloat(m.style.left); if (isFinite(v)) m.setAttribute("aria-valuenow", String(Math.round(v)));
        if (!m.title) m.title = "Drag to change (or use ← →)";
        if (focusId && m.dataset.input === focusId && document.activeElement !== m) m.focus({ preventScroll: true });
        if (drag && m.dataset.input === drag.id) m.classList.add("md-on");
      });
    }
    // labels of lines that are close together slide apart (and stay inside the meter) instead of printing over each other
    var busy = false;
    function tidy() {
      busy = true;
      var br = box.getBoundingClientRect(), rows = { up: [], dn: [] };
      box.querySelectorAll(".md-mark > span, [class*='-mark'] > span").forEach(function (sp) {
        sp.style.transform = ""; var r = sp.getBoundingClientRect(); if (!r.width) return;
        rows[sp.parentNode.classList.contains("md-wi") ? "dn" : "up"].push({ sp: sp, c: r.left + r.width / 2, w: r.width });
      });
      ["up", "dn"].forEach(function (k) {
        var L = rows[k].sort(function (a, b) { return a.c - b.c; }), gap = 8, lo = br.left, hi = br.right;
        L.forEach(function (o, i) { o.x = Math.max(o.c - o.w / 2, lo); if (i) o.x = Math.max(o.x, L[i - 1].x + L[i - 1].w + gap); });
        for (var i = L.length - 1; i >= 0; i--) { var lim = i === L.length - 1 ? hi : L[i + 1].x - gap; if (L[i].x + L[i].w > lim) L[i].x = lim - L[i].w; }
        L.forEach(function (o) { var dx = Math.round(o.x - (o.c - o.w / 2)); if (dx) o.sp.style.transform = "translateX(calc(-50% + " + dx + "px))"; });
      });
      setTimeout(function () { busy = false; }, 0);
    }
    new MutationObserver(function () { if (busy) return; prep(); tidy(); }).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", tidy);
    prep(); tidy();
    function valAt(x) { var t = trackEl(); if (!t) return null; var r = t.getBoundingClientRect(); return Math.max(0, Math.min(100, (x - r.left) / r.width * 100)); }
    // data-scale="a,b": the marker sits at a + b * (input value) (a what-if score shown as the course grade it gives); a drag writes (v - a) / b
    function toInput(m, v) {
      var sc = (m.getAttribute("data-scale") || "").split(",").map(Number);
      if (sc.length === 2 && isFinite(sc[0]) && sc[1] > 0) v = Math.max(0, Math.min(100, (v - sc[0]) / sc[1]));
      return v;
    }
    box.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var m = e.target.closest && e.target.closest("[data-input]");
      if (!m) {   // a press on the track grabs the nearest marker
        var t = trackEl(); if (!t || !t.contains(e.target)) return;
        var best = null, bd = 1e9;
        box.querySelectorAll("[data-input]").forEach(function (k) { var r = k.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - e.clientX); if (d < bd) { bd = d; best = k; } });
        m = best; if (!m) return;
      }
      e.preventDefault();
      drag = { id: m.dataset.input, pid: e.pointerId, m: m }; focusId = m.dataset.input; m.classList.add("md-on");
      try { m.focus({ preventScroll: true }); } catch (er) {}
      var v = valAt(e.clientX); if (v != null && !e.target.closest("[data-input]")) setVal(drag.id, toInput(m, v));
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.pid) return;
      var v = valAt(e.clientX); if (v != null) setVal(drag.id, toInput(box.querySelector('[data-input="' + drag.id + '"]') || drag.m, v));
    });
    function end() { if (!drag) return; drag = null; box.querySelectorAll(".md-on").forEach(function (k) { k.classList.remove("md-on"); }); }
    window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    box.addEventListener("keydown", function (e) {
      var m = e.target.closest && e.target.closest("[data-input]"); if (!m) return;
      var d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
      if (!d) return; e.preventDefault(); focusId = m.dataset.input;
      var inp = document.getElementById(m.dataset.input), cur = parseFloat(inp && inp.value);
      if (!isFinite(cur)) cur = parseFloat(m.style.left) || 0;
      setVal(m.dataset.input, Math.max(0, Math.min(100, Math.round(cur) + d * (e.shiftKey ? 5 : 1))));
    });
    box.addEventListener("focusout", function () { setTimeout(function () { if (!box.contains(document.activeElement)) focusId = null; }, 0); });
  }
  window.MESMeterDrag = { attach: attach };
})();
