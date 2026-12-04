/* "More like this" rail for the Jump-to pages (cubic formula, Vector Functions Problems Plus, moon): on screens wide enough, the sidebar column (ad + related cards)
   sits on the free side of the article, opposite the fixed "Jump to" list, as a fixed rail that scrolls on its own. It builds the same markup the other pages carry
   and then loads aside.js, which does the rest (ad request + blocker watch, cross-family cards, hide button). Hidden -> restored by "Show sidebar" (same saved
   preference as the other pages: localStorage "asideHidden" / html.aside-hidden). Needs >= 1500px; below that the page is exactly as before. Installed by add_jump_aside.py. */
(function () {
    "use strict";
    var FAMILY = { "cubic-formula": "cubic-formula", "vector-functions-problems-plus": "vector-functions-problems-plus", "moon": "tools", "911-finding-truth": "911", "911-holding-truth": "911",
        "hutchison-nancy-physics-system": "hutchison", "hutchison-nancy-turn-return": "hutchison", "imagining-motion": "hutchison",
        "space-shuttle-columbia": "vector-functions-problems-plus",
        "infinite-sequences": "vector-functions-problems-plus", "logistic-sequences": "vector-functions-problems-plus", "infinite-series": "vector-functions-problems-plus", "integral-test": "vector-functions-problems-plus", "comparison-tests": "vector-functions-problems-plus", "alternating-series": "vector-functions-problems-plus", "ratio-root-tests": "vector-functions-problems-plus", "testing-series": "vector-functions-problems-plus", "power-series": "vector-functions-problems-plus", "functions-as-power-series": "vector-functions-problems-plus", "taylor-maclaurin": "vector-functions-problems-plus", "taylor-remainder": "vector-functions-problems-plus", "multiply-divide-power-series": "vector-functions-problems-plus", "kummer-raabe-tests": "vector-functions-problems-plus", "elusive-limit": "vector-functions-problems-plus", "taylor-polynomials": "vector-functions-problems-plus", "blackbody-radiation": "vector-functions-problems-plus", "sequences-series-review": "vector-functions-problems-plus", "sequences-series-problems-plus": "vector-functions-problems-plus", "spherical-harmonics": "vector-functions-problems-plus", "3d-coordinates": "vector-functions-problems-plus", "vector-basics": "vector-functions-problems-plus", "rotation-matrices": "vector-functions-problems-plus", "dot-product": "vector-functions-problems-plus", "cross-product": "vector-functions-problems-plus", "tetrahedron": "vector-functions-problems-plus", "lines-planes": "vector-functions-problems-plus", "3d-perspective": "vector-functions-problems-plus", "quadric-surfaces": "vector-functions-problems-plus", "vectors-review": "vector-functions-problems-plus", "vectors-true-false-quiz": "vector-functions-problems-plus", "vectors-problems-plus": "vector-functions-problems-plus", "space-curves": "vector-functions-problems-plus", "vector-derivatives": "vector-functions-problems-plus", "arc-length": "vector-functions-problems-plus", "motion-in-space": "vector-functions-problems-plus", "keplers-laws": "vector-functions-problems-plus", "vector-functions-review": "vector-functions-problems-plus", "antigravity-6-rotation-defy-physics": "science", "gyrotop-angular-momentum": "science" };
    var slug = location.pathname.replace(/^\/+|\/+$/g, "").replace(/\/index\.html$/, "");
    var fam = FAMILY[slug];
    if (!fam || document.getElementById("mes-aside")) return;
    var root = document.documentElement;
    var aside = document.createElement("aside");
    aside.id = "mes-aside";
    aside.className = "mes-aside mes-aside--rail";
    aside.setAttribute("data-aside-family", fam);
    aside.setAttribute("aria-label", "More like this");
    aside.innerHTML = '<div class="mes-aside__sticky"><div class="mes-aside__ad" data-ad-slot="8429975111"></div>' +
        '<div class="mes-aside__head"><h2 class="mes-aside__title-h">More like this</h2>' +
        '<button type="button" class="mes-aside__flip" aria-label="Move this sidebar to the other side" title="Move sidebar to the other side">&#8644;</button></div></div>';
    var show = document.createElement("button");
    show.type = "button";
    show.className = "mes-rail-show";
    show.textContent = "Show sidebar \u203A";
    show.addEventListener("click", function () {
        root.classList.remove("aside-hidden");
        try { localStorage.setItem("asideHidden", "0"); } catch (e) {}
        try { window.dispatchEvent(new Event("resize")); } catch (e) {}
    });
    function sync() { root.classList.toggle("jump-rail", window.innerWidth >= 1500 && !root.classList.contains("aside-hidden")); }
    function boot() {
        var css = document.createElement("link");
        css.rel = "stylesheet"; css.href = "/main_js/aside.css?v=2";
        document.head.appendChild(css);
        document.body.appendChild(aside);
        var sw = document.querySelector(".toc-mode");
        if (sw && !document.querySelector(".toc-sidebar .toc-mode")) sw.appendChild(show); else document.body.appendChild(show);
        sync();
        window.addEventListener("resize", sync);
        var s = document.createElement("script");
        s.src = "/main_js/aside.js?v=2"; s.defer = true;
        document.body.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
