(function () {
  if (!('sendBeacon' in navigator)) return;
  // Automated browsers (Puppeteer, Playwright, Selenium) set navigator.webdriver; real visitors never do. Added 2026-12-03 after
  // /zodiac got ~25-45 "desktop, direct" views an hour around the clock from many countries (a scraper behind rotating proxies
  // whose user agent looks like normal Chrome, so api/track.js's user-agent bot filter can't see it).
  if (navigator.webdriver) return;
  // Ad-click / campaign tags are unique per visitor (?gclid=...), so left in the path every paid click would become
  // its own leaderboard member across ~14 Upstash sorted sets. Strip them; real params (shared-calculation links) stay.
  var q = new URLSearchParams(location.search);
  var isTag = function (k) { return /^(gclid|gbraid|wbraid|gad_source|gad_campaignid|msclkid|fbclid)$/i.test(k) || /^utm_/i.test(k); };
  // A Google Ads click carries one of these tags; the stats then count the view as 'Google Ads' instead of plain Google search.
  // Only when the visit comes from another site, though: a bookmark, a restored tab or a reload of a page first reached through an
  // ad still has the tags (and no referrer, or this site's), and was being counted as a new ad click on every visit, which also
  // hid those visitors from the 'came back' numbers.
  var ref = document.referrer || '';
  var fromElsewhere = ref && !/^https?:\/\/([^\/]*\.)?mes\.fm(\/|$)/i.test(ref);
  var paid = fromElsewhere && /(^|[?&])(gclid|gbraid|wbraid|gad_source|gad_campaignid)=/i.test(location.search) ? 'g' : '';
  Array.from(q.keys()).forEach(function (k) { if (isTag(k)) q.delete(k); });
  // ...and take the tags out of the address bar, so bookmarks, shared links and saved tabs made from now on are clean
  // (every other query parameter stays: shared calculations need theirs).
  try {
    var clean = new URLSearchParams(location.search), had = false;
    Array.from(clean.keys()).forEach(function (k) { if (isTag(k)) { clean.delete(k); had = true; } });
    if (had && history.replaceState) { var cs = clean.toString(); history.replaceState(history.state, '', location.pathname + (cs ? '?' + cs : '') + location.hash); }
  } catch (e) {}
  // /search-engines is meant to be a browser's default search: the words people type arrive as ?q=, which must never reach the stats
  // the same for pages whose links carry private input (/contact?subject=&message= = feedback text from the rating box): the health calculators' dates, domains looked up, image links
<<<<<<< HEAD
  if (/^\/(keys|nba-picks|nfl-picks|mlb-picks|nhl-picks|la-liga-picks|premier-league-picks|fav|contact|ratings|translate|image-to-text|time-calculator|tip-calculator|expense-splitter|age-calculator|statistics-calculator|birthday-personality|animal-personality|seo|reminder|workout-planner|birthday|zodiac|ovulation-calculator|period-calculator|due-date-calculator|pregnancy-test-calculator|conception-date-calculator|weeks-pregnant-calculator|domain-lookup|site-traffic|reverse-image-search|baby-growth-percentile-calculator|bmr-calculator|body-fat-calculator|macro-calculator|water-intake-calculator|tdee-calculator|heart-rate-zone-calculator|waist-to-hip-ratio-calculator|protein-intake-calculator|sleep-calculator|body-surface-area-calculator|pregnancy-calorie-calculator|bmi-calculator-kids|define|march-madness|bible|file-check|password-check|polls|email|party|paste|paste-view|copy-text|tic-tac-toe|minesweeper|connect-four|chess|relative-time-calculator|watch|cryptography|tracking|investment-tracker|cwa-calculator|solstice|optical-illusions|how-a-car-works|inflationcalculator|ping|redshift-simulator|typing-test|weather|random-generators)\/?$/.test(location.pathname)) Array.from(q.keys()).forEach(function (k) { q.delete(k); });
  if (q.has('state') && (q.has('code') || q.has('error'))) ['code', 'state', 'error', 'error_description', 'error_uri', 'session_state', 'client_info'].forEach(function (k) { q.delete(k); });   // back from a Dropbox / Microsoft sign-in: the one-time code never reaches the stats
=======
  if (/^\/(keys|password-strength|nba-picks|nfl-picks|mlb-picks|nhl-picks|la-liga-picks|premier-league-picks|fav|contact|ratings|translate|image-to-text|time-calculator|tip-calculator|expense-splitter|age-calculator|statistics-calculator|birthday-personality|animal-personality|seo|reminder|workout-planner|birthday|zodiac|ovulation-calculator|period-calculator|due-date-calculator|pregnancy-test-calculator|conception-date-calculator|weeks-pregnant-calculator|domain-lookup|site-traffic|reverse-image-search|baby-growth-percentile-calculator|bmr-calculator|body-fat-calculator|macro-calculator|water-intake-calculator|tdee-calculator|heart-rate-zone-calculator|waist-to-hip-ratio-calculator|protein-intake-calculator|sleep-calculator|body-surface-area-calculator|pregnancy-calorie-calculator|bmi-calculator-kids|define|march-madness|bible|file-check|password-check|polls|email|party|paste|paste-view|copy-text|tic-tac-toe|minesweeper|connect-four|chess|relative-time-calculator|watch|cryptography|tracking|investment-tracker|cwa-calculator|solstice|optical-illusions|how-a-car-works|inflationcalculator|ping|redshift-simulator|typing-test|weather|random-generators)\/?$/.test(location.pathname)) Array.from(q.keys()).forEach(function (k) { q.delete(k); });
>>>>>>> claude/office-tools-84511d
  if (/^\/maps\/?$/.test(location.pathname)) ['at', 'sun'].forEach(function (k) { q.delete(k); });   // 3D city links carry an exact place
  if (/^\/search-engines\/?$/.test(location.pathname)) Array.from(q.keys()).forEach(function (k) { q.delete(k); });
  var qs = q.toString();
  var data = new URLSearchParams({
    site: location.hostname,
    path: (/^\/f\/[a-z0-9]+$/.test(location.pathname) ? '/fav' : /^\/define\/[^\/]+\/?$/.test(location.pathname) ? '/define' : /^\/r\/[a-z0-9]+\/?$/.test(location.pathname) ? '/reminder' : /^\/(v\/[a-z0-9]+|hp\/[^\/]+\/[^\/]+)\/?$/.test(location.pathname) ? '/polls' : /^\/p\/[a-z0-9]+\/?$/.test(location.pathname) ? '/party' : /^\/(pb\/|paste-view(\/|$))/.test(location.pathname) ? '/paste' : location.pathname) + (qs ? '?' + qs : ''),   // short links (/f/<id>, /r/<id>) count as their page, never with the id
    referrer: (document.referrer || '').replace(/(\/pb\/).*/, '$1'),   // never the id of a shared paste
    ad: paid
  });
  // Presses of our own desktop download buttons (/download/<app>-<mac|mac-intel|windows>), for /installs: GitHub's own count
  // includes every program that fetches the file. A real click or key press only, once per file per page load, never on the
  // owner's own browsers (localStorage mes-owner, set by the private pages). Not a page view.
  var pressed = {};
  var press = function (e) {
    if (e.isTrusted === false || (e.type === 'auxclick' && e.button !== 1)) return;
    var a = e.target && e.target.closest && e.target.closest('a[href*="/download/"]');
    var m = a && /(^|\.)mes\.fm$|^(127\.0\.0\.1|localhost)$/.test(a.hostname) && /^\/download\/([a-z0-9-]+-(?:mac|mac-intel|windows))\/?$/.exec(a.pathname);
    if (!m || pressed[m[1]]) return;
    try { if (localStorage.getItem('mes-owner') === '1') return; } catch (err) {}
    pressed[m[1]] = 1;
    navigator.sendBeacon('https://mes.fm/api/track', new URLSearchParams({ site: location.hostname, path: location.pathname, dl: m[1] }));
  };
  addEventListener('click', press, true);
  addEventListener('auxclick', press, true);
  function send() {
  // Do Google Ads visitors come back? The first ad click remembers its landing page and day in this browser only
  // (localStorage 'mes-adv', never a cookie, forgotten after 180 days); a later non-ad visit on another day reports
  // "came back" against that landing page and day. /stats shows totals only (api/track.js, api/ads-returns.js).
  try {
    var day = new Date().toISOString().slice(0, 10), rec = JSON.parse(localStorage.getItem('mes-adv') || 'null');
    if (rec && !(Date.parse(day) - Date.parse(rec.d) <= 180 * 864e5)) rec = null;
    if (paid && !rec) {
      rec = { p: location.pathname.slice(0, 150), d: day, n: 0, l: day };
      data.set('adf', '1');
    } else if (rec && !paid && day !== rec.l) {
      rec.n++;
      data.set('adr', String(rec.n));
    }
    if (rec) {
      rec.l = day;
      if (data.has('adf') || data.has('adr')) { data.set('adp', rec.p); data.set('add', rec.d); }
      localStorage.setItem('mes-adv', JSON.stringify(rec));
    } else localStorage.removeItem('mes-adv');
  } catch (e) {}
  navigator.sendBeacon('https://mes.fm/api/track', data);
  }
  // A visit with no referrer on a computer (mouse) counts only once a real person moves the mouse, clicks, scrolls the wheel or
  // presses a key. Added 2026-12-05: the /zodiac scraper came back with navigator.webdriver hidden (~50 "desktop, direct" views a
  // day from a dozen countries, never any input). Phones, tablets and visits from links / searches count straight away as before.
  var gate = !ref && !paid && window.matchMedia && matchMedia('(pointer: fine)').matches && !matchMedia('(any-pointer: coarse)').matches;
  if (!gate) { send(); return; }
  var EV = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'], done = false;
  var go = function (e) {
    if (done || (e && e.isTrusted === false)) return;
    done = true;
    EV.forEach(function (n) { removeEventListener(n, go, true); });
    send();
  };
  EV.forEach(function (n) { addEventListener(n, go, { capture: true, passive: true }); });
})();
