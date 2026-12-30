(function () {
    "use strict";
    var B = window.MESBrave, KEY = "mes-brave:v1"; function $(id) { return document.getElementById("bs-" + id); } if (!B || !$("steps")) return;
    var S; try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
    S.done = S.done && typeof S.done === "object" ? S.done : {}; S.off = Array.isArray(S.off) ? S.off : ["wallet", "rewards", "vpn", "leo", "news", "talk", "telemetry"];
    if (!/^(win|mac|linux)$/.test(S.os)) S.os = /Mac/.test(navigator.platform) ? "mac" : /Linux/.test(navigator.platform) ? "linux" : "win";
    var peek = false, undo = false;
    function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* blocked */ } }
    var g = ""; $("steps").innerHTML = B.STEPS.map(function (s) { var h = s.g !== g ? "<h3>" + s.g + "</h3>" : ""; g = s.g; return h + '<div class="bs-step" id="bs-s-' + s.id + '"><label><input type="checkbox" data-s="' + s.id + '"> <b>' + s.t + "</b></label><p>" + s.h + "</p></div>"; }).join("");
    $("offs").innerHTML = B.OFF.map(function (o) { return '<label><input type="checkbox" data-o="' + o.id + '"> ' + o.t + "</label>"; }).join("");
    function paint() {
        var n = 0; B.STEPS.forEach(function (s) {
            var d = !!S.done[s.id], show = d || peek; if (d) n++; $("s-" + s.id).classList.toggle("is-done", d); $("s-" + s.id).querySelector("input").checked = d;
            if (!s.p) return; if (s.p.charAt(0) === "+") { $("win").querySelector('[data-gain="' + s.p.slice(1) + '"]').classList.toggle("is-in", show); return; }
            var el = $("win").querySelector('[data-p="' + s.p + '"]'); el.classList.toggle("is-gone", show); el.tabIndex = show ? -1 : 0; el.setAttribute("aria-hidden", String(show));
        });
        $("win").classList.toggle("is-quiet", !$("win").querySelector(".bs-page [data-p]:not(.is-gone)"));
        $("fill").style.width = n / B.STEPS.length * 100 + "%"; $("count").textContent = n === B.STEPS.length ? "All done" : n + " of " + B.STEPS.length + " done"; $("peek").setAttribute("aria-pressed", String(peek)); $("peek").textContent = peek ? "Back to my progress" : "Show the end result";
    }
    $("steps").onchange = function (e) { var id = e.target.dataset.s; if (!id) return; if (e.target.checked) S.done[id] = 1; else delete S.done[id]; save(); paint(); };
    $("win").onclick = function (e) { var b = e.target.closest("[data-p]"), s = b && B.STEPS.filter(function (x) { return x.p === b.dataset.p; })[0]; if (!s) return; var el = $("s-" + s.id); el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.remove("is-hit"); void el.offsetWidth; el.classList.add("is-hit"); el.querySelector("input").focus({ preventScroll: true }); };
    $("peek").onclick = function () { peek = !peek; paint(); }; $("reset").onclick = function () { S.done = {}; peek = false; save(); paint(); };

    var HOW = {
        win: ["Download the file and double-click it. Windows asks twice; say Yes.", "Close Brave completely and open it again."],
        mac: ["Open <b>Terminal</b> (press Cmd+Space, type Terminal).", "Copy the lines below, paste them, press Return and type your Mac password when asked.", "Close Brave completely (Cmd+Q) and open it again."],
        linux: ["Download the file, then move it: <code>sudo mkdir -p /etc/brave/policies/managed &amp;&amp; sudo mv ~/Downloads/mes-brave.json /etc/brave/policies/managed/</code>", "Close Brave completely and open it again."]
    };
    function files() {
        var f = B.make(S.os, S.off, undo), how = S.os === "linux" && undo ? ["Run this line in a terminal.", "Close Brave completely and open it again."] : HOW[S.os];
        document.querySelectorAll("#bs-offs input").forEach(function (i) { i.checked = S.off.indexOf(i.dataset.o) >= 0; }); document.querySelectorAll("#bs-os [data-os]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.os === S.os)); }); $("undo").setAttribute("aria-pressed", String(undo));
        $("how").innerHTML = how.concat(["Type <code>brave://policy</code> in the address bar to see what is in effect."]).map(function (x) { return "<li>" + x + "</li>"; }).join("");
        $("code").textContent = f.text || "Tick at least one thing above."; $("dl").hidden = !f.name; $("copy").disabled = !f.text; return f;
    }
    $("offs").onchange = function () { S.off = [].filter.call(document.querySelectorAll("#bs-offs input"), function (i) { return i.checked; }).map(function (i) { return i.dataset.o; }); save(); files(); };
    $("os").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.os) { S.os = b.dataset.os; save(); } else undo = !undo; files(); };
    $("dl").onclick = function () { var f = files(), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([f.text], { type: "text/plain" })); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); };
    $("copy").onclick = function () { var b = this, r = document.createRange(); r.selectNodeContents($("code")); function say(t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy"; }, 1800); } (navigator.clipboard ? navigator.clipboard.writeText($("code").textContent) : Promise.reject()).then(function () { say("Copied"); }, function () { var s = getSelection(); s.removeAllRanges(); s.addRange(r); say("Selected: copy it now"); }); };
    paint(); files();
    window.addEventListener("load", function () { if (window.MESPanel) MESPanel.add($("card"), { bar: $("bar"), title: "Your Brave" }); });
})();
