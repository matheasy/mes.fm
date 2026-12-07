$(document).ready(function() {

    if(MES_Vars.mobile == false) {
        /* current_tab indexes the nav sections as [Home/CalcName, s1, s2, ...].
           #navbar prepends a social-links <li>, so skip it. #info-bar on
           mes.fm's own pages has no "Home" item, so a page can override the
           info-bar index; -1 (or any out-of-range value) highlights nothing. */
        var info_bar_tab = (typeof MES_Vars.info_bar_tab === "number") ? MES_Vars.info_bar_tab : MES_Vars.current_tab;
        /* The "Extensions" / "Browser Extensions" links (-> /browser), and the "★ My Favourites" (/fav) "Top Rated Pages" (/ratings) and "Premium" (/premium) and "🤖 AI" (/ai, data-mai) items site-search.js adds to the menu, were added to both bars later; they are not counted, so every page's
           index keeps meaning what it did (add_browser_extensions_infobar.py, add_browser_extensions_nav.py). */
        var notExt = function() { return !this.closest("[data-mapps],[data-mai]") && !/^(https:\/\/mes\.fm)?\/(browser|fav|ratings|premium|ai)\/?$/.test(this.getAttribute("href") || ""); };
        if(info_bar_tab >= 0)
            $("#info-bar .info-bar__item__text").filter(notExt).eq(info_bar_tab).addClass("active-tab");
        $("#navbar>.navbar__item").not(".navbar__item--social").filter(function() { return notExt.call($(this).children(".navbar__link")[0] || this); }).eq(MES_Vars.current_tab).children(".navbar__link").addClass("active-tab");
        $(".active-tab .dropdown-symbol").addClass("dropdown-symbol--dark");
        /* The Google CSE branding script used to load here on every desktop page.
           Only inflationcalculator/money-facts/1.html actually has a #cse-search-box
           form, and it loads its own copy inline -- so this was a dead ~14KB fetch +
           Closure-library execute on every other desktop page. Removed. */
    }
        
    if(MES_Vars.mobile && MES_Vars.hide_search == false) {
        var search_on = false;
        $(".search-icon-button").click(function() {
            if(search_on == false) {
                var cx = 'partner-pub-1461238060884369:3982767264';
                var gcse = document.createElement('script');
                gcse.type = 'text/javascript';
                gcse.async = true;
                gcse.src = (document.location.protocol == 'https:' ? 'https:' : 'http:') +
                    '//www.google.com/cse/cse.js?cx=' + cx;
                var s = document.getElementsByTagName('script')[0];
                s.parentNode.insertBefore(gcse, s);

                search_on = true;  
            } else {
                $("#google-search-box").toggleClass("hide");  
            }
        });
    }

    /* The Comments bar (#comments-button) is a plain `hide-div-button button
       selected` bar like "Important Notes" / "more calculations": the generic
       .hide-div-button handler below collapses/expands #comments-box, so it no
       longer needs its own up/down-arrow toggle. */

    /* comments-archive.js (read-only earlier comments, see build_comments_archive.py), loaded once on demand */
    function mesArchive(cb) {
        if(!window.fetch || !window.Promise) return cb(null);
        if(!window.__mesArcP) window.__mesArcP = new Promise(function(res) {
            if(window.MESCommentsArchive) return res(window.MESCommentsArchive);
            var s = document.createElement("script");
            s.src = "/main_js/comments-archive.js";
            s.onload = function() { res(window.MESCommentsArchive || null); };
            s.onerror = function() { res(null); };
            document.head.appendChild(s);
        });
        window.__mesArcP.then(cb);
    }

    /* Lazy-load the FastComments widget: its embed.min.js used to be a plain
       render-blocking <script> in every page, initialised immediately. Now the
       page just carries an empty #fastcomments-widget (marked FASTCOMMENTS-LAZY)
       and we pull the script only when the comments area nears the viewport
       (it sits below the fold) or on the first click of the Comments toggle. */
    (function() {
        var target = document.getElementById("fastcomments-widget");
        if(!target || window.__fcLazyInit) return;
        window.__fcLazyInit = true;
        var loaded = false;
        function load() {
            if(loaded) return;
            loaded = true;
            /* earlier (archived) comments + whether FastComments is still on: comments-archive.js */
            mesArchive(function(A) {
                if(!A) return loadFC();
                A.info().then(function(i) { if(i.fc) { loadFC(); A.render(target); } else loadMes(); });
            });
        }
        /* mes.fm's own comments (main_js/mes-comments.js) once FastComments is switched off in comments-archive/index.json */
        function loadMes() {
            var s = document.createElement("script");
            s.src = "/main_js/mes-comments.js?v=1";
            s.onload = function() { if(window.MESComments) window.MESComments.mount(target); };
            document.head.appendChild(s);
        }
        function loadFC() {
            var s = document.createElement("script");
            s.src = "https://cdn.fastcomments.com/js/embed.min.js";
            s.onload = function() {
                if(window.FastCommentsUI)
                    window.FastCommentsUI(target, { tenantId: "1RGmGBEjdU", customCSS: ".comment-input{resize:vertical;min-height:100px;max-height:none}" /* reply box: drag its corner to make it taller */, hasDarkBackground: /(^|\s)dark(-mode)?(\s|$)/.test(document.body.className) });
            };
            document.head.appendChild(s);
        }
        $("#comments-button").one("click", load);
        if("IntersectionObserver" in window) {
            var io = new IntersectionObserver(function(entries) {
                if(entries[0].isIntersecting) { io.disconnect(); load(); }
            }, { rootMargin: "600px" });
            io.observe(target);
        } else {
            load();
        }
    })();

/* Comment count on the Comments bar: the bar starts collapsed, so the widget (and its
       count) isn't loaded until a click -- fetch just the count from FastComments' public
       count endpoint (what its own Comment Count widget calls) once the bar nears the
       viewport, and show "Comments (N)" when there is at least one. Same urlId the widget
       uses by default (the page URL), so it counts the same thread. Fails silently. Also
       in comments.js (pages without jQuery); window.__fcCountInit keeps it to one run. */
    (function() {
        var btn = document.getElementById("comments-button");
        if(!btn || window.__fcCountInit || !window.fetch) return;
        window.__fcCountInit = true;
        var base = btn.textContent;
        function show() {
            mesArchive(function(A) {
                (A ? A.info() : Promise.resolve({ fc: true, n: 0 })).then(function(i) {
                    var fc = !i.fc ? fetch("/api/comments?count=1&page=" + encodeURIComponent(A.norm(location.pathname)))
                            .then(function(r) { return r.ok ? r.json() : null; }).then(function(d) { return d && d.n > 0 ? d.n : 0; }).catch(function() { return 0; }) :
                        fetch("https://fastcomments.com/widgets/comment-count/1RGmGBEjdU?urlId=" + encodeURIComponent(location.href.split("#")[0]))
                            .then(function(r) { return r.ok ? r.json() : null; })
                            .then(function(d) { return d && d.count > 0 ? d.count : 0; })
                            .catch(function() { return 0; });
                    return fc.then(function(n) {
                        n += i.n || 0; /* + earlier comments kept read-only in comments-archive */
                        if(n > 0) btn.textContent = base + " (" + Number(n).toLocaleString() + ")";
                    });
                }).catch(function() {});
            });
        }
        if("IntersectionObserver" in window) {
            var cio = new IntersectionObserver(function(entries) {
                if(entries[0].isIntersecting) { cio.disconnect(); show(); }
            }, { rootMargin: "400px" });
            cio.observe(btn);
        } else {
            show();
        }
    })();

        $(".hide-div-button").click(function() {
        $(this).next().toggleClass("hide");
        $(this).toggleClass("selected");
    });

    /* side navbar main navigation button */
    $("#navbar-button").click(function() {
        $("#navbar").toggleClass("hide");
        if(MES_Vars.mobile) {
            $("#navbar-preview").toggleClass("hide");
        } else {
           if($(this).next().hasClass("hide"))
                $(this).find(".dropdown-symbol").html("&#9660;");
            else
                $(this).find(".dropdown-symbol").html("&#9650;"); 
        } 
    });

    /* side navbar */
    $(".navbar__link--dropdown").click(function() {
        $(this).next(".navbar__dropdown-container").toggleClass("hide");
        if($(this).next(".navbar__dropdown-container").hasClass("hide"))
            $(this).find(".dropdown-symbol").html("&#9660;");
        else
            $(this).find(".dropdown-symbol").html("&#9650;");
    });

    $(".desktop-version-button").click(function() {
        isMobile(1);
    });

    $(".mobile-version-button").click(function() {
        isMobile(0);
    });

    function isMobile(mobile) {
        var url = window.location.href;

        if(url.indexOf('?mobile=') != -1){
            var lastIndex = url.lastIndexOf('?mobile=');
            url = url.substring(0,lastIndex);
        } else if (url.indexOf('&mobile=') != -1) {
            var lastIndex = url.lastIndexOf('&mobile=');
            url = url.substring(0,lastIndex);
        } else if (mobile) {
            url += ( url.indexOf("?") < 0 ) ? "?mobile=0" : "&mobile=0";
        } else {
            url += ( url.indexOf("?") < 0 ) ? "?mobile=1" : "&mobile=1";
        }

        window.location.href = url;
    }

});