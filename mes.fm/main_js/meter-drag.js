/* Drag the markers of a 0-100% meter (2026-12-06; the Grade / Midterm calculators' "now" and "goal" lines).
   MESMeterDrag.attach(container, {track: ".gc-track" | "self"}): every element inside `container` with data-input="<input id>" is a draggable
   marker; dragging it (mouse / touch / pen) or pressing ← → (Shift = 5) on it writes a whole-number % into that input and fires a
   bubbling "input" event, so the page recalculates as if typed. The page may redraw the meter on every change: listeners sit on the
   container, and keyboard focus is put back on the redrawn marker. A press on the track itself grabs the nearest marker. */
(function () {
  "use strict";
  if (window.MESMeterDrag) return;
  var css = "[data-input].md-mark{cursor:ew-resize;touch-action:none;outline:none}" +
    "[data-input].md-mark::before{content:'';position:absolute;left:-0.9em;right:-0.9em;top:-1.6em;bottom:-0.8em}" +
    "[data-input].md-mark:focus-visible{box-shadow:0 0 0 3px rgba(20,121,199,.55)}" +
    "[data-input].md-mark.md-on{box-shadow:0 0 0 3px rgba(20,121,199,.4)}" +
    ".md-hint{font-size:0.78em;color:#6a7280;margin:0.25em 0.4em 0}body.dark-mode .md-hint{color:#a0a8b3}";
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
    new MutationObserver(prep).observe(box, { childList: true, subtree: true }); prep();
    function valAt(x) { var t = trackEl(); if (!t) return null; var r = t.getBoundingClientRect(); return Math.max(0, Math.min(100, (x - r.left) / r.width * 100)); }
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
      drag = { id: m.dataset.input, pid: e.pointerId }; focusId = m.dataset.input; m.classList.add("md-on");
      try { m.focus({ preventScroll: true }); } catch (er) {}
      var v = valAt(e.clientX); if (v != null && !e.target.closest("[data-input]")) setVal(drag.id, v);
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.pid) return;
      var v = valAt(e.clientX); if (v != null) setVal(drag.id, v);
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
