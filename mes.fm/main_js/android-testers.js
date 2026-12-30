/* android-testers.js -- "get it on Android" note (worded as a normal download since 2026-12-02) for the MES apps in Google Play closed testing (2026-11-02).
   A personal Play developer account needs 12 opted-in testers for 14 days before an app can go public, so each app's
   web page carries a closable note (same look as the Percentage Calculator's original #android-testers-banner).
   Flow: 1. join the public Google Group (GROUP below; any Google account), 2. Android: open the app in the Play Store
   app (Join, then Install); computer: the Play web tester page. /contact (contact-prefill.js query contract) is only the
   "Problem joining? Contact us." fallback.

   ALL the wording lives in GROUP / APPS / TEXT below (one place): change the group address or the steps here only.

   Markup on a page (inside <!-- ANDROID-TESTERS-BANNER --> ... <!-- /ANDROID-TESTERS-BANNER -->, which every app's
   build-www.py strips, and which sits before the tool's own <div class="tu"> so it is never extracted anyway):
     <div id="android-testers-banner" data-mes-tester="bmi" hidden></div>   closable note, the choice remembered per app
     <details class="android-testers" data-mes-tester="bmi">...</details>    mobile-apps.html: the body is filled in here
*/
(function () {
  "use strict";
  // The one place the Google Group lives: change both lines if the group address changes.
  var GROUP = { email: "mes-android-testers@googlegroups.com", url: "https://groups.google.com/g/mes-android-testers" };
  var APPS = {
    pct: { name: "MES Percentage Calculator", pkg: "fm.mes.percentagecalculator", key: "percentagecalculatorAppBannerHidden",
      ios: "https://apps.apple.com/us/app/mes-percentage-calculator/id6809222891" },
    bmi: { name: "MES BMI Calculator", pkg: "fm.mes.bmicalculator", key: "bmicalculatorAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6824009307" },
    grade: { name: "MES Grade Calculator", pkg: "fm.mes.gradecalculator", key: "gradecalculatorAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6824035179" },
    gpa: { name: "MES GPA Calculator", pkg: "fm.mes.gpacalculator", key: "gpacalculatorAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6824052607" },
    fitness: { name: "MES Fitness Calculators", pkg: "fm.mes.fitnesscalculators", key: "fitnesscalculatorsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6824113713", extra: " (13 health and training calculators in one app)" },
    openlimits: { name: "MES Open Limits", pkg: "fm.mes.openlimits", key: "openlimitsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6835241493", extra: " (limit how many times a day you open your apps)" },
    polls: { name: "MES Polls", pkg: "fm.mes.polls", key: "pollsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6833587418", extra: " (make a quick poll and share the link)" },
    timer: { name: "MES Timer", pkg: "fm.mes.timer", key: "timerAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6833587925", extra: " (alarms, countdowns, stopwatch, Pomodoro and interval timer)" },
    copytext: { name: "MES Copy Text", pkg: "fm.mes.copytext", key: "copytextAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6836608312", extra: " (save the texts you paste again and again, tap to copy)" },
    dimvolume: { name: "MES Dim & Volume", pkg: "fm.mes.dimvolume", key: "dimvolumeAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6836920574", extra: " (dim the screen below its lowest brightness, set the volume in small steps)" },
    audio: { name: "MES Audio Editor & Recorder", pkg: "fm.mes.audio", key: "audioAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6837411404", extra: " (record, edit and remove background noise with AI)" },
    pdf: { name: "MES PDF", pkg: "fm.mes.pdf", key: "pdfAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6840862916", extra: " (edit, sign, fill in, merge and split PDFs)" },
    upscale: { name: "MES Upscale", pkg: "fm.mes.upscale", key: "upscaleAppBannerHidden",
      ios: "", extra: " (make small or blurry pictures bigger and sharper with AI, right on your phone)" },
    ai: { name: "MES AI", pkg: "fm.mes.ai", key: "aiAppBannerHidden",
      ios: "", extra: " (free AI chat and pictures)" },
    loudness: { name: "MES Loudness", pkg: "fm.mes.loudness", key: "loudnessAppBannerHidden",
      ios: "", extra: " (LUFS loudness, true peak and spectrum of any audio or video file)" },
    kids: { name: "MES Kids", pkg: "fm.mes.kids", key: "kidsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6841188586", extra: " (talking flashcards, animal sounds, ABC, numbers and math for toddlers)" },
    car: { name: "MES Car Sandbox", pkg: "fm.mes.carsandbox", key: "carsandboxAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6841189194", extra: " (free-roam 3D driving and flying with real physics)" },
    blocks: { name: "MES Falling Blocks", pkg: "fm.mes.blocks", key: "blocksAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6845909584", extra: " (falling-block puzzle game: Marathon, Sprint, Ultra, races and a Hive leaderboard)" },
    storage: { name: "MES Storage", pkg: "fm.mes.storage", key: "storageAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6846637645", extra: " (see what fills a folder: sunburst, treemap, biggest files, free space)" },
    gpscamera: { name: "MES GPS Map Camera", pkg: "fm.mes.gpscamera", key: "gpscameraAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6847478686", extra: " (stamp address, GPS coordinates, map, date and time on photos)" },
    bible: { name: "MES Bible", pkg: "fm.mes.bible", key: "bibleAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6847975052", extra: " (verses by topic, six versions side by side, cross references, offline)" },
    gallery: { name: "MES Gallery", pkg: "fm.mes.gallery", key: "galleryAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6850480337", extra: " (browse and search your photos and videos)" },
    scan: { name: "MES Scanner", pkg: "fm.mes.scan", key: "scanAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6846637539", extra: " (scan paper to PDF with the camera, straightened and cleaned up)" },
    freekick: { name: "MES Free Kicks", pkg: "fm.mes.freekick", key: "freekickAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6847472156", extra: " (free kicks and penalties in 3D with real ball physics)" },
    brickbuilder: { name: "MES Brick Builder", pkg: "fm.mes.brickbuilder", key: "brickbuilderAppBannerHidden",
      ios: "", extra: " (build with 3D bricks, test bridges and crash brick cars)" },
    landsnip: { name: "MES Landsnip", pkg: "fm.mes.landsnip", key: "landsnipAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851357290", extra: " (draw loops, capture land and earn skins, offline)" },
    keys: { name: "MES Keys", pkg: "fm.mes.keys", key: "keysAppBannerHidden", extra: " (an encrypted vault for key files, recovery phrases and passwords)" },
    avatar: { name: "MES Avatar", pkg: "fm.mes.avatar", key: "avatarAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851374973", extra: " (make your own avatar, dress it up and build a village)" },
    dyeburst: { name: "MES Bubble Burst", pkg: "fm.mes.dyeburst", key: "dyeburstAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6850784010", extra: " (a bubble game where your coins repaint the bubbles)" },
    notes: { name: "MES Notes", pkg: "fm.mes.notes", key: "notesAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851542052", extra: " (handwriting, typing, PDFs and pictures on one page)" },
    sheets: { name: "MES Sheets", pkg: "fm.mes.sheets", key: "sheetsAppBannerHidden",
      ios: "", extra: " (open, edit and save .xlsx, .xls, .ods and .csv files)" },
    docx: { name: "MES Docx", pkg: "fm.mes.docx", key: "docxAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851543192", extra: " (read, edit and print .docx documents)" },
    text: { name: "MES Text", pkg: "fm.mes.text", key: "textAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851542766", extra: " (text files, Markdown, logs and code)" },
    calendar: { name: "MES Calendar", pkg: "fm.mes.calendar", key: "calendarAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851872045", extra: " (calendar, moon phases, holidays and reminders)" },
    music: { name: "MES Music", pkg: "fm.mes.music", key: "musicAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851825191", extra: " (chords and scales, metronome and tuner)" },
    video: { name: "MES Video Editor", pkg: "fm.mes.video", key: "videoAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851840033", extra: " (cut and join videos, titles, captions, music, MP4 export)" },
    photo: { name: "MES Photo Editor", pkg: "fm.mes.photo", key: "photoAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851834817", extra: " (edit photos with layers, text, filters and masks)" },
    draw: { name: "MES Draw", pkg: "fm.mes.draw", key: "drawAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851835165", extra: " (draw, sketch and doodle with brushes, shapes and text)" },
    simulators: { name: "MES Simulators", pkg: "fm.mes.simulators", key: "simulatorsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851836183", extra: " (55 science simulators in one app, offline)" },
    calculators: { name: "MES Calculators", pkg: "fm.mes.calculators", key: "calculatorsAppBannerHidden",
      ios: "https://apps.apple.com/us/app/id6851895119", extra: " (68 calculators in one app, offline)" },
    /* "new" = live in the App Store, not in Google Play yet: no Android steps anywhere (build_app_registry.py reads it) */
    converter: { name: "MES Converter", pkg: "fm.mes.converter", key: "converterAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851990039", extra: " (convert and shrink pictures, videos, sound and files)" },
    math: { name: "MES Math", pkg: "fm.mes.math", key: "mathAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851929877", extra: " (calculator, algebra, graphs, derivatives and integrals)" },
    sky: { name: "MES Sky", pkg: "fm.mes.sky", key: "skyAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851990111", extra: " (tonight's sky, the Moon, planets and live flights)" },
    tools: { name: "MES Tools", pkg: "fm.mes.tools", key: "toolsAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851988764", extra: " (32 everyday tools in one app)" },
    typing: { name: "MES Typing Test", pkg: "fm.mes.typing", key: "typingAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851991569", extra: " (typing speed, listening test and progress)" },
    weather: { name: "MES Weather", pkg: "fm.mes.weather", key: "weatherAppBannerHidden", "new": true,
      ios: "https://apps.apple.com/us/app/id6851984021", extra: " (the forecast in plain words)" }
  };
  function joinUrl(a) { return "https://play.google.com/apps/testing/" + a.pkg; }   // "Join on the web" (Play Console)
  function storeUrl(a) { return "https://play.google.com/store/apps/details?id=" + a.pkg; }   // "Join on Android" (Play Console)
  /* Android (2026-12-10, /edits f32fe643cd61): Play Console's own "Join on Android" link is the app's store listing: the
     Google Play app shows group members a "Join" / "Become a tester" button there, then Install. The earlier route (the
     web tester page forced into Chrome) failed whenever Chrome was signed in with another Google account or none, and the
     separate Install step said "not found" until that worked. So on Android step 2 opens the Play Store app directly
     (market:// intent, the web listing as fallback), and the web tester page is only a fallback link. */
  var ANDROID = /Android/i.test(navigator.userAgent || "");
  function playHref(a) {
    if (!ANDROID) return storeUrl(a);
    return "intent://details?id=" + a.pkg + "#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=" +
      encodeURIComponent(storeUrl(a)) + ";end";
  }
  function ext(href, text) { return '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>"; }
  // Plain wording (2026-12-02, owner): the apps are finished, not "in beta"; Google Play only lists a new app from a
  // personal developer account after 12 people have installed it, so say that and give the two taps. No "14 days" talk.
  var TEXT = {
    title: function (a) { return "&#128241; Get " + a.name + " on Android"; },
    intro: function (a) {
      return "The app" + (a.extra || "") + " is ready" + (a.ios ? " and the same as the " + ext(a.ios, "iPhone version") : "") +
        ". Google Play only lists a new app once 12 people have installed it, so for now you get it in two taps:";
    },
    steps: function (a) {
      return "<ol class=\"mes-tester-steps\">" +
        (ANDROID
          ? "<li>" + ext(GROUP.url, "Join our Google group") + ": tap <b>Join group</b>. If it says you don&#8217;t have permission, tap " +
            "<b>Sign in</b> (use the Google account your Play Store uses); Google then shows &#8220;My groups&#8221;, so come back here and tap " +
            "<b>1. Join the group</b> again. When you have joined, come back to this page (&#10005; or Back).</li>" +
            '<li><a href="' + playHref(a) + '">Open it in Google Play</a> and tap <b>Install</b> (if Google Play first shows <b>Join</b> or ' +
            "<b>Become a tester</b>, tap that, wait a minute, then Install).</li></ol>" +
            "<p class=\"mes-tester-small\">Google Play says the app isn&#8217;t found? The Play Store is signed in with another Google account: " +
            "tap your picture in Google Play and switch to the one that joined the group, or join on the " + ext(joinUrl(a), "tester web page") + " and try again.</p>"
          : "<li>" + ext(GROUP.url, "Join our Google group") + " (tap <b>Join group</b>; any Google account).</li>" +
            "<li>Open the " + ext(joinUrl(a), "Google Play tester page") + ", tap <b>Become a tester</b>, then install the app on your phone from " +
            ext(storeUrl(a), "Google Play") + " (same Google account).</li></ol>");
    },
    fallback: function (a) {
      var q = new URLSearchParams({ subject: "Android app: " + a.name,
        message: "I tried to get the " + a.name + " Android app (group " + GROUP.email + ") but ran into a problem: " });
      return 'Problem? <a href="/contact?' + q.toString() + '">Contact us.</a>';
    },
    summary: "Get it on Android (2 taps)"
  };
  function body(a) {
    return "<p>" + TEXT.intro(a) + "</p>" + TEXT.steps(a) +
      '<p class="mes-tester-btns">' + '<a class="mes-tester-go" href="' + GROUP.url + '" target="_blank" rel="noopener">1. Join the group</a> ' +
      (ANDROID
        ? '<a class="mes-tester-go mes-tester-go--2" href="' + playHref(a) + '">2. Open in Google Play</a></p>'
        : '<a class="mes-tester-go mes-tester-go--2" href="' + joinUrl(a) + '" target="_blank" rel="noopener">2. Get the app</a></p>') +
      '<p class="mes-tester-small">' + TEXT.fallback(a) + "</p>";
  }

  var PHONE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" style="width:1.1em;height:1.1em" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2.5"></rect><path d="M11 18.5h2"></path></svg>';
  var CSS =
    "#android-testers-banner.mes-apppill{display:flex;align-items:center;flex-wrap:wrap;gap:.3em .9em;width:fit-content;max-width:100%;box-sizing:border-box;margin:.5em 0 .3em;" +
    "padding:.2em .2em .2em .85em;border:1px solid currentColor;border-radius:1.4em;font-size:.95em;line-height:1.35;background:none;position:static}" +
    "#android-testers-banner.mes-apppill[hidden]{display:none}#android-testers-banner .mes-apppill__t{display:flex;align-items:center;gap:.4em;opacity:.85}" +
    "#android-testers-banner .mes-apppill__t svg{flex:none;margin:0}#android-testers-banner.mes-apppill a{font-weight:700;text-decoration:none;white-space:nowrap;padding:.2em 0}" +
    "#android-testers-banner.mes-apppill a:hover{text-decoration:underline}#android-testers-banner.mes-apppill a{color:#1560b0!important;text-decoration:none!important}#android-testers-banner.mes-apppill,#android-testers-banner.mes-apppill span,#android-testers-banner .mes-apppill__x{color:#333!important}body.dark-mode #android-testers-banner.mes-apppill,body.dark-mode #android-testers-banner.mes-apppill span,body.dark-mode #android-testers-banner .mes-apppill__x{color:#e6edf3!important}body.dark-mode #android-testers-banner.mes-apppill a{color:#8cc4ff!important}" +
    "#android-testers-banner .mes-apppill__x{flex:none;display:flex;align-items:center;justify-content:center;width:1.9em;height:1.9em;padding:0;margin:0 0 0 -.4em;border:0;border-radius:50%;" +
    "background:none;color:inherit;font:inherit;font-size:1.25em;line-height:1;cursor:pointer;opacity:.7}" +
    "#android-testers-banner .mes-apppill__x:hover,#android-testers-banner .mes-apppill__x:focus-visible{opacity:1;background:rgba(127,127,127,.22)}" +
    "#android-testers-banner{position:relative;border:0.125em solid #1479c7;background-color:#daf1fd;color:#1f2a33;padding:0.8em 2.2em 0.8em 1em;margin:0.7em 0 1em;line-height:1.4;}" +
    "#android-testers-banner strong,#android-testers-banner p,#android-testers-banner li,#android-testers-banner div,#android-testers-banner span,#android-testers-banner b{color:#1f2a33;}" +
    "#android-testers-banner strong{color:#0f4f85;}" +
    "#android-testers-banner p{margin:0.4em 0 0;}" +
    "#android-testers-banner a{color:#0f5ea3;text-decoration:underline;}" +
    "#android-testers-banner .mes-tester-x{position:absolute;top:0.4em;right:0.4em;width:1.6em;height:1.6em;padding:0;border:0;background:transparent;color:#0f5ea3;font-size:1.1em;line-height:1;cursor:pointer;}" +
    ".mes-tester-steps{margin:0.4em 0 0;padding-left:1.6em;}" +
    "details.android-testers .mes-tester-steps{margin:0 0.8em 0.6em;}" +
    ".mes-tester-steps li{margin:0.2em 0;list-style:decimal;}" +
    ".mes-tester-btns{display:flex;flex-wrap:wrap;gap:0.5em;}" +
    "#android-testers-banner p.mes-tester-btns{margin-top:0.7em;}" +
    ".android-testers p.mes-tester-small,#android-testers-banner p.mes-tester-small{font-size:0.9em;margin-top:0.5em;}" +
    ".android-testers a.mes-tester-go,#android-testers-banner a.mes-tester-go{display:inline-block;white-space:nowrap;padding:0.55em 1.1em;font-weight:700;color:#fff !important;background:#1479c7;border:0.125em solid #1479c7;border-radius:0.3em;text-decoration:none !important;}" +
    ".android-testers a.mes-tester-go:hover,#android-testers-banner a.mes-tester-go:hover{background:#0f5ea3;border-color:#0f5ea3;}" +
    "body.dark-mode #android-testers-banner{background-color:#16283a;border-color:#5aa9e6;}" +
    "body.dark-mode #android-testers-banner strong{color:#9fd0f5;}" +
    "body.dark-mode #android-testers-banner p,body.dark-mode #android-testers-banner li,body.dark-mode #android-testers-banner div,body.dark-mode #android-testers-banner span,body.dark-mode #android-testers-banner b{color:#e6edf3;}" +
    "body.dark-mode #android-testers-banner a,body.dark-mode #android-testers-banner .mes-tester-x,body.dark-mode .android-testers a{color:#9fd0f5;}" +
    "body.dark-mode .android-testers li{color:#e6edf3;}" +
    "body.dark-mode .android-testers a.mes-tester-go,body.dark-mode #android-testers-banner a.mes-tester-go{background:#5aa9e6;border-color:#5aa9e6;color:#0f1113 !important;}" +
    "body.dark-mode .android-testers a.mes-tester-go:hover,body.dark-mode #android-testers-banner a.mes-tester-go:hover{background:#7cbdf0;border-color:#7cbdf0;}";

  function init() {
    var nodes = document.querySelectorAll("[data-mes-tester]");
    if (!nodes.length) return;
    if (!document.getElementById("mes-tester-css")) {
      var st = document.createElement("style");
      st.id = "mes-tester-css";
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    Array.prototype.forEach.call(nodes, function (el) {
      var a = APPS[el.getAttribute("data-mes-tester")];
      if (!a || a["new"] || el.getAttribute("data-mes-tester-done")) return;
      el.setAttribute("data-mes-tester-done", "1");
      if (el.tagName === "DETAILS") {          // mobile-apps.html signup
        var sum = el.querySelector("summary");
        el.innerHTML = (sum ? sum.outerHTML : "<summary>" + TEXT.summary + "</summary>") + '<div class="mes-tester-body">' + body(a) + "</div>";
        if (!el.id) el.id = "android-" + el.getAttribute("data-mes-tester");      // /mobile-apps#android-pct opens that app's steps
        if (location.hash === "#" + el.id) { el.open = true; setTimeout(function () { el.scrollIntoView({ block: "center" }); }, 50); }
        return;
      }
      // Calculator / tool page: one small row (2026-12-06, /edits ed7e004be8b1), "Free app: Download on iPhone · Get on Android",
      // Android -> that app's steps on /mobile-apps. A page whose builder already printed the row (#mes-apppill) keeps only that one.
      if (document.getElementById("mes-apppill")) { el.hidden = true; return; }
      var hidden = null;
      try { hidden = localStorage.getItem(a.key); } catch (e) {}
      if (hidden) { el.hidden = true; return; }
      var id = el.getAttribute("data-mes-tester");
      el.className = "mes-apppill";
      el.setAttribute("role", "region");
      el.setAttribute("aria-label", a.name + " app");
      el.innerHTML = '<span class="mes-apppill__t">' + PHONE + "Free app:</span>" +
        (a.ios ? '<a href="' + a.ios + '" target="_blank" rel="noopener" title="' + a.name + ' on the App Store">Download on iPhone</a>' : "") +
        '<a href="/mobile-apps#android-' + id + '" title="' + a.name + ' on Android">Get on Android</a>' +
        '<button type="button" class="mes-apppill__x" aria-label="Close" title="Hide this note">&times;</button>';
      el.querySelector(".mes-apppill__x").addEventListener("click", function () {
        el.hidden = true;
        try { localStorage.setItem(a.key, "1"); } catch (e) {}
      });
      el.hidden = false;
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.MESAndroidTesters = { GROUP: GROUP, APPS: APPS, init: init };
})();
