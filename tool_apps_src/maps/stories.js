/* MES Maps: "Stories" = animated map explainers on an engraved paper map (idea: a Vox-style map prompt by @treyscalez).
   Pure data + helpers (no DOM, no d3): node-testable, tool_apps_src/maps-tests.js.
   A story is a list of beats. Each beat has a length (s), an optional camera move (c = [lon, lat] centre, s = degrees of
   longitude across the picture), a caption sheet and marks whose times are relative to the beat's start. compile() turns that
   into one absolute timeline. Every date, number and place must be real; coastlines are approximations.
   9/11: "plane" is always written in quotes (MES questions what was in the sky that morning); a test checks it. */
(function (root) {
  "use strict";
  var ST = {};
  var D = Math.PI / 180;

  /* ---------- places (lon, lat) ---------- */
  var P = {
    BOS: [-71.005, 42.364], WTC1: [-74.0134, 40.7127], WTC2: [-74.0121, 40.7111], NYC: [-74.006, 40.713],
    IAD: [-77.456, 38.944], PENT: [-77.0563, 38.8719], EWR: [-74.169, 40.692], SHANK: [-78.9056, 40.0503], CLE: [-81.69, 41.50],
    ERIN: [-65.5, 37.6],
    KUL: [101.71, 2.745], IGARI: [103.585, 6.936], KBR: [102.29, 6.17], PEN: [100.33, 5.41], LASTR: [97.721, 6.827],
    ARC: [92.8, -35.6], REU: [55.65, -20.95], PEK: [116.58, 40.08], INM: [64.5, 0],
    GROUSE: [-123.082, 49.380], LYNN: [-123.04, 49.336], NVAN: [-123.075, 49.320], HAST: [-123.085, 49.281], NWEST: [-122.92, 49.207],
    VAN: [-123.12, 49.28], LANL: [-106.30, 35.88], TOR: [-79.38, 43.65], ESQ: [-123.42, 48.43], TOKYO: [139.69, 35.68]
  };
  ST.P = P;

  /* ---------- 9/11 flight paths: approximate, after the NTSB flight path studies (2002) and the 9/11 Commission times ---------- */
  var AA11 = [P.BOS, [-71.6, 42.52], [-72.6, 42.72], [-73.4, 42.83], [-73.78, 42.62], [-73.92, 42.1], [-73.95, 41.5], [-73.97, 41.05], P.WTC1];
  var UA175 = [P.BOS, [-72.0, 42.05], [-73.2, 41.7], [-74.4, 41.3], [-75.1, 40.95], [-75.25, 40.6], [-74.85, 40.35], [-74.35, 40.42], [-74.13, 40.6], P.WTC2];
  var AA77 = [P.IAD, [-78.4, 39.05], [-79.9, 39.0], [-81.4, 38.85], [-82.6, 38.68], [-82.75, 38.5], [-82.2, 38.62], [-80.6, 38.78], [-78.9, 38.86], [-77.6, 38.86], [-77.15, 38.81], [-77.09, 38.85], P.PENT];
  var UA93 = [P.EWR, [-75.3, 40.9], [-77.2, 41.1], [-79.3, 41.28], [-80.7, 41.34], [-81.55, 41.36], [-81.75, 41.2], [-81.3, 40.95], [-80.5, 40.6], [-79.7, 40.3], P.SHANK];
  /* MH370: Kuala Lumpur, IGARI, the turn back over the peninsula (military radar), Penang, the last radar fix at 02:22 */
  var MH_A = [P.KUL, [102.2, 3.8], [102.9, 5.1], P.IGARI];
  var MH_B = [P.IGARI, [103.75, 7.05], [103.3, 6.75], P.KBR, [101.2, 5.85], P.PEN, [99.4, 5.95], [98.5, 6.4], P.LASTR];

  /* Inmarsat "7th arc": a circle round the satellite's sub-point (64.5°E on the equator) through the most likely area
     named by the 2016 review (35.6°S 92.8°E). Pure spherical geometry; drawn from 20°S to 40°S. */
  ST.smallCircle = function (c, through, lat0, lat1, n) {
    var rad = ST.dist(c, through) / 6371.0088, out = [];
    var p1 = c[1] * D, l1 = c[0] * D;
    for (var i = 0; i <= 720; i++) {
      var b = i / 720 * 2 * Math.PI;
      var p2 = Math.asin(Math.sin(p1) * Math.cos(rad) + Math.cos(p1) * Math.sin(rad) * Math.cos(b));
      var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(rad) * Math.cos(p1), Math.cos(rad) - Math.sin(p1) * Math.sin(p2));
      var p = [((l2 / D + 540) % 360) - 180, p2 / D];
      if (p[1] <= lat0 && p[1] >= lat1 && p[0] > c[0]) out.push(p);
    }
    out.sort(function (a, b) { return b[1] - a[1]; });
    if (n && out.length > n) { var k = (out.length - 1) / (n - 1), o2 = []; for (var j = 0; j < n; j++) o2.push(out[Math.round(j * k)]); out = o2; }
    return out;
  };
  ST.dist = function (a, b) {
    var p1 = a[1] * D, p2 = b[1] * D, dp = p2 - p1, dl = (b[0] - a[0]) * D;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  var ARC7 = ST.smallCircle(P.INM, P.ARC, -20, -40, 40);
  /* a route from the last radar fix bending south to the arc (the ATSB's straight southern track is a model, drawn dashed) */
  var MH_C = [P.LASTR, [95.6, 4.5], [94.6, 0], [94.2, -8], [93.8, -16], [93.4, -24], [93.1, -30], P.ARC];

  /* ---------- the stories ---------- */
  ST.STORIES = [
    {id: "911", title: "Four “planes”", fig: "FIG. 01", sub: "September 11, 2001: the flight paths we are told", rose: [-67.2, 41.5],
      oceans: [["Atlantic Ocean", -69.5, 39.6]],
      beats: [
        {d: 6, cam: {c: [-76.6, 40.6], s: 15}, sheet: "Four “planes”, we are told, were hijacked on the morning of September 11, 2001.",
          marks: [{k: "title", t: 0.2, lines: ["September 11, 2001", "Four “planes”"], keep: 1},
            {k: "place", at: P.BOS, name: "Boston", t: 1.2, dx: 1, keep: true}, {k: "place", at: P.NYC, name: "New York", t: 1.5, dx: -1, keep: true},
            {k: "place", at: P.IAD, name: "Washington", t: 1.8, dy: 14, keep: true}, {k: "ransom", text: "4", at: [-76.6, 41.4], t: 2.6, size: 70}]},
        {d: 7, cam: {c: [-72.8, 42.1], s: 6}, sheet: "American 11 is said to leave Boston at 7:59, fly west, then turn south down the Hudson.",
          marks: [{k: "route", id: "aa11", pts: AA11, t: 0.9, d: 5, keep: true, label: "AA 11"}, {k: "mover", route: "aa11", icon: "ghost", t: 0.9, d: 5},
            {k: "tag", at: P.BOS, text: "AA 11 · BOSTON 7:59", t: 0.6, dx: -230, dy: 46}]},
        {d: 7, cam: {c: [-74.05, 40.8], s: 2.2}, sheet: "8:46: the North Tower is hit. Almost no one filmed it: the best-known clip is a few seconds by the Naudet brothers.",
          marks: [{k: "x", at: P.WTC1, t: 0.6, keep: true}, {k: "tag", at: P.WTC1, text: "WTC 1 · 8:46", t: 0.9, dx: -260, dy: -50},
            {k: "note", text: "who filmed it?", at: P.WTC1, t: 2.6, dx: 40, dy: -80, rot: -3}]},
        {d: 7, cam: {c: [-73.5, 41.2], s: 4.8}, sheet: "United 175 leaves Boston at 8:14 and swings over New Jersey before turning back to Manhattan.",
          marks: [{k: "route", id: "ua175", pts: UA175, t: 0.8, d: 5, keep: true, label: "UA 175"}, {k: "mover", route: "ua175", icon: "ghost", t: 0.8, d: 5},
            {k: "tag", at: P.BOS, text: "UA 175 · BOSTON 8:14", t: 0.5, dx: 10, dy: 24}]},
        {d: 7, cam: {c: [-74.05, 40.78], s: 2.2}, sheet: "9:03: the South Tower. Flight data shown live on MSNBC still listed United 175 as airborne after the hit.",
          marks: [{k: "x", at: P.WTC2, t: 0.5, keep: true}, {k: "tag", at: P.WTC2, text: "WTC 2 · 9:03", t: 0.8, dx: 40, dy: 50},
            {k: "note", text: "still airborne?", at: P.WTC2, t: 2.4, dx: 40, dy: -70, rot: -4}]},
        {d: 7, cam: {c: [-79.9, 38.85], s: 7}, sheet: "American 77 leaves Dulles at 8:20, flies west to the Ohio border, and its transponder goes dark.",
          marks: [{k: "route", id: "aa77", pts: AA77, t: 0.9, d: 5.2, keep: true, label: "AA 77"}, {k: "mover", route: "aa77", icon: "ghost", t: 0.9, d: 5.2},
            {k: "tag", at: P.IAD, text: "AA 77 · DULLES 8:20", t: 0.6, dx: 12, dy: 26}, {k: "circle", at: [-82.7, 38.6], t: 3.2, r: 28}]},
        {d: 6, cam: {c: [-77.1, 38.9], s: 1.8}, sheet: "9:37: the Pentagon. A Boeing 757 is 38 metres from wingtip to wingtip.",
          marks: [{k: "x", at: P.PENT, t: 0.5, keep: true}, {k: "tag", at: P.PENT, text: "PENTAGON · 9:37", t: 0.8, dx: 24, dy: 30},
            {k: "note", text: "where are the wings?", at: P.PENT, t: 2.2, dx: -230, dy: -80, rot: -3}]},
        {d: 7, cam: {c: [-78.2, 40.75], s: 8}, sheet: "United 93 leaves Newark at 8:42, turns back near Cleveland and is said to come down at Shanksville at 10:03.",
          marks: [{k: "route", id: "ua93", pts: UA93, t: 0.9, d: 5.2, keep: true, label: "UA 93"}, {k: "mover", route: "ua93", icon: "ghost", t: 0.9, d: 5.2},
            {k: "tag", at: P.EWR, text: "UA 93 · NEWARK 8:42", t: 0.6, dx: 12, dy: 26}, {k: "place", at: P.CLE, name: "Cleveland", t: 1.4, keep: true}]},
        {d: 7, cam: {c: [-78.95, 40.1], s: 1.9}, sheet: "The county coroner said he stopped being a coroner after 20 minutes, because there were no bodies there.",
          marks: [{k: "x", at: P.SHANK, t: 0.5, keep: true}, {k: "circle", at: P.SHANK, t: 0.9, r: 36}, {k: "tag", at: P.SHANK, text: "SHANKSVILLE · 10:03", t: 1.0, dx: 30, dy: 34},
            {k: "note", text: "“no bodies there”", at: P.SHANK, t: 2.3, dx: -240, dy: -70, rot: 3}]},
        {d: 7, cam: {c: [-74.05, 40.78], s: 2.4}, sheet: "By 10:28 both towers were gone, turned mostly to dust in seconds.",
          marks: [{k: "tag", at: P.WTC2, text: "WTC 2 GONE · 9:59", t: 0.6, dx: 40, dy: 50}, {k: "tag", at: P.WTC1, text: "WTC 1 GONE · 10:28", t: 1.4, dx: -300, dy: -50},
            {k: "ransom", text: "DUST", at: P.NYC, t: 2.2, dy: -150, size: 70}]},
        {d: 8, cam: {c: [-69.8, 38.9], s: 16}, sheet: "Off the coast sat Hurricane Erin, about 800 km from New York at 11 AM, barely mentioned on TV that morning.",
          marks: [{k: "icon", icon: "hurricane", at: P.ERIN, t: 0.9, keep: true}, {k: "tag", at: P.ERIN, text: "HURRICANE ERIN · 11 AM", t: 1.4, dx: -40, dy: 50},
            {k: "arc", a: P.NYC, b: P.ERIN, t: 2.2, d: 1.4}]},
        {d: 9, cam: {c: [-75.6, 40.2], s: 15}, sheet: "Four “planes”. Ask what really flew that morning, and where did the towers go?", hl: "towers",
          marks: [{k: "ransom", text: "WHERE DID THE TOWERS GO?", at: [-75.6, 41.9], t: 1.0, size: 40}]}
      ]},
    {id: "mh370", title: "MH370", fig: "FIG. 02", sub: "March 8, 2014: the last known route of Malaysia Airlines 370", rose: [80, -12],
      oceans: [["Indian Ocean", 78, -24], ["South China Sea", 110, 11], ["Andaman Sea", 96.2, 11.5]],
      beats: [
        {d: 7, cam: {c: [101.5, 5.2], s: 15}, sheet: "On March 8, 2014, Malaysia Airlines 370 left Kuala Lumpur for Beijing at 00:41 with 239 people on board.",
          marks: [{k: "title", t: 0.2, lines: ["March 8, 2014", "Malaysia Airlines 370"], keep: 1}, {k: "region", ids: ["MYS"], t: 1.3, keep: 3},
            {k: "place", at: P.KUL, name: "Kuala Lumpur", t: 1.0, dy: 14, keep: true}, {k: "ransom", text: "239", at: P.KUL, t: 3.0, dx: 90, dy: 40, size: 56}]},
        {d: 7, cam: {c: [102.8, 5.4], s: 7}, sheet: "At 01:19, near waypoint IGARI, the last words: “Good night, Malaysian three seven zero.”",
          marks: [{k: "route", id: "a", pts: MH_A, t: 0.6, d: 2.6, keep: true}, {k: "mover", route: "a", icon: "plane", t: 0.6, d: 2.6},
            {k: "tag", at: P.IGARI, text: "IGARI · 01:19", t: 3.0, dx: 16, dy: -30}, {k: "note", text: "“good night”", at: P.IGARI, t: 3.6, dx: -300, dy: 70, rot: -3}]},
        {d: 8, cam: {c: [100.6, 6.0], s: 9}, sheet: "At 01:21 its transponder went off, and military radar watched it turn back west over Malaysia.",
          marks: [{k: "route", id: "b", pts: MH_B, t: 0.8, d: 5.4, keep: true, dash: true}, {k: "mover", route: "b", icon: "plane", t: 0.8, d: 5.4},
            {k: "tag", at: P.IGARI, text: "TRANSPONDER OFF · 01:21", t: 0.5, dx: 16, dy: 26}, {k: "place", at: P.PEN, name: "Penang", t: 2.6, dy: 14, keep: true}]},
        {d: 7, cam: {c: [98.6, 6.3], s: 6}, sheet: "The last radar fix came at 02:22, about 200 nautical miles northwest of Penang.",
          marks: [{k: "x", at: P.LASTR, t: 0.6, keep: true}, {k: "tag", at: P.LASTR, text: "LAST RADAR · 02:22", t: 0.9, dx: -200, dy: -36}]},
        {d: 8, cam: {c: [88, -10], s: 60}, sheet: "Then only a satellite: hourly handshakes with Inmarsat over the Indian Ocean, the last at 08:19.",
          marks: [{k: "icon", icon: "sat", at: P.INM, t: 0.9, keep: true}, {k: "tag", at: P.INM, text: "INMARSAT 3F1 · 64.5°E", t: 1.4, dx: 18, dy: 30},
            {k: "route", id: "arc", pts: ARC7, t: 2.4, d: 2.0, keep: true, col: "yellow", w: 2.4}, {k: "tag", at: ARC7[0], text: "7TH ARC · 08:19", t: 3.6, dx: 16, dy: -14}]},
        {d: 8, cam: {c: [92, -18], s: 50}, sheet: "Investigators put its end on that “7th arc”, far into the southern Indian Ocean.",
          marks: [{k: "route", id: "c", pts: MH_C, t: 0.6, d: 4.5, keep: true, dash: true}, {k: "mover", route: "c", icon: "plane", t: 0.6, d: 4.5},
            {k: "circle", at: P.ARC, t: 5.4, r: 44, keep: true}]},
        {d: 8, cam: {c: [92.8, -35.6], s: 18}, sheet: "Ships searched 120,000 km² of sea floor there until January 2017. Nothing was found.",
          marks: [{k: "tag", at: P.ARC, text: "SEARCH ENDS · JAN 2017", t: 0.8, dx: 30, dy: 40}, {k: "ransom", text: "120,000 KM²", at: P.ARC, t: 1.8, dy: -90, size: 46}]},
        {d: 8, cam: {c: [74, -27], s: 55}, sheet: "In July 2015 a wing flap washed up on Réunion, about 4,000 km from that area.",
          marks: [{k: "icon", icon: "doc", at: P.REU, t: 0.7, keep: true}, {k: "tag", at: P.REU, text: "RÉUNION · JULY 2015", t: 1.0, dx: -60, dy: 44},
            {k: "arc", a: P.ARC, b: P.REU, t: 1.8, d: 1.6}]},
        {d: 8, cam: {c: [98, -5], s: 60}, sheet: "Years later, viral videos said orbs “teleported” MH370. Their clouds turned out to be stock photos.",
          marks: [{k: "note", text: "teleported? lol", at: [101, 4], t: 1.4, dx: 30, dy: 20, rot: -4}, {k: "ransom", text: "PSYOP", at: [99, -2], t: 2.6, size: 54}]},
        {d: 9, cam: {c: [95, -8], s: 64}, sheet: "MH370 has never been found. The “teleportation” cartoons? A litmus test for spooks.", hl: "spooks",
          marks: [{k: "ransom", text: "WHERE IS MH370?", at: [92, 12], t: 1.0, size: 42}]}
      ]},
    {id: "hutchison", title: "The Hutchison Effect", fig: "FIG. 03", sub: "John Hutchison's labs, visitors and tests, 1965 to 2026", rose: [-128.5, 46],
      oceans: [["Pacific Ocean", -133, 44], ["Atlantic Ocean", -40, 38]],
      beats: [
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.6}, sheet: "In 1965 or 1966 a 20-year-old John Hutchison made the local news flying foil-wrapped hydrogen balloons over Grouse Mountain.",
          marks: [{k: "title", t: 0.2, lines: ["The Hutchison Effect", "Vancouver, 1965 to 2026"], keep: 1}, {k: "place", at: P.GROUSE, name: "Grouse Mountain", t: 1.0, dx: -1, keep: 1},
            {k: "icon", icon: "balloon", at: P.GROUSE, t: 2.0, dx: 26, dy: -40}, {k: "tag", at: P.GROUSE, text: "BALLOONS · 1965/66", t: 2.6, dx: 20, dy: 24}]},
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.2}, sheet: "In 1979, in Lynn Valley, he was repeating Nikola Tesla's experiments with two Tesla coils when objects began to lift and metals to break.",
          marks: [{k: "place", at: P.LYNN, name: "Lynn Valley", t: 0.6, dx: 1}, {k: "icon", icon: "coil", at: P.LYNN, t: 1.4, dx: 34, dy: -30},
            {k: "tag", at: P.LYNN, text: "FIRST LAB · 1979", t: 1.8, dx: 20, dy: 26}, {k: "ransom", text: "LIFT", at: P.LYNN, t: 3.4, dx: -60, dy: 90, size: 50}]},
        {d: 8, cam: {c: [-101, 46], s: 62}, sheet: "From 1981 Toronto engineer George Hathaway worked with him and filmed the effects on 8 mm film.",
          marks: [{k: "place", at: P.TOR, name: "Toronto", t: 0.9, keep: true}, {k: "place", at: P.VAN, name: "Vancouver", t: 0.6, dx: -1, keep: true},
            {k: "arc", a: P.TOR, b: P.VAN, t: 1.6, d: 1.5}, {k: "tag", at: P.TOR, text: "HATHAWAY · 1981", t: 1.2, dx: 14, dy: 26}]},
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.2}, sheet: "The lab moved to North Vancouver in 1982, then to East Hastings Street in Vancouver in 1983.",
          marks: [{k: "place", at: P.NVAN, name: "North Vancouver", t: 0.5, dx: -1}, {k: "tag", at: P.NVAN, text: "LAB · 1982", t: 0.9, dx: -200, dy: -70},
            {k: "place", at: P.HAST, name: "East Hastings St", t: 2.2, dx: 1}, {k: "tag", at: P.HAST, text: "LAB · 1983", t: 2.6, dx: 30, dy: 50}]},
        {d: 8, cam: {c: [-114, 43], s: 44}, sheet: "In June 1983 a Los Alamos and US Army intelligence team wrote a report on the effect before filming the lab.",
          marks: [{k: "place", at: P.LANL, name: "Los Alamos", t: 0.7, keep: true}, {k: "arc", a: P.LANL, b: P.VAN, t: 1.4, d: 1.6},
            {k: "icon", icon: "doc", at: P.LANL, t: 2.6, dx: -50, dy: -40}, {k: "tag", at: P.LANL, text: "LOS ALAMOS · JUNE 1983", t: 3.0, dx: 16, dy: 30}]},
        {d: 8, cam: {c: [-123.25, 48.85], s: 4.2}, sheet: "Col. John Alexander ran controlled tests in 1985, and Canada's Defence Research Establishment Pacific visited in 1986.",
          marks: [{k: "place", at: P.ESQ, name: "Esquimalt", t: 0.6, keep: true}, {k: "tag", at: P.VAN, text: "ALEXANDER TESTS · 1985", t: 1.0, dx: 16, dy: -30},
            {k: "tag", at: P.ESQ, text: "DREP VISIT · 1986", t: 2.4, dx: 16, dy: 28}, {k: "arc", a: P.ESQ, b: P.VAN, t: 3.0, d: 1.0}]},
        {d: 8, cam: {c: [-20, 45], s: 190}, sheet: "Samples went to the Max Planck Institute in 1986, which found their crystal structure “changing very rapidly over time”.",
          marks: [{k: "region", ids: ["DEU"], t: 0.8, keep: 1}, {k: "tag", at: [10.4, 51.2], text: "MAX PLANCK · 1986", t: 1.3, dx: 16, dy: 30},
            {k: "arc", a: P.VAN, b: [10.4, 51.2], t: 1.8, d: 1.8}]},
        {d: 8, cam: {c: [170, 42], s: 120}, sheet: "Japan's TV Asahi featured the effect in a 1993 UFO special, and Japanese TV news followed in 1994.",
          marks: [{k: "place", at: P.TOKYO, name: "Tokyo", t: 0.6, keep: true}, {k: "region", ids: ["JPN"], t: 0.9, keep: 1},
            {k: "tag", at: P.TOKYO, text: "TV ASAHI · 1993", t: 1.4, dx: 16, dy: 28}, {k: "arc", a: P.VAN, b: P.TOKYO, t: 2.0, d: 1.8}]},
        {d: 8, cam: {c: [-123.0, 49.25], s: 1.4}, sheet: "Later he worked in New Westminster, and in 1996 rebuilt the apparatus with electronics salvaged from Canadian Navy ships.",
          marks: [{k: "place", at: P.NWEST, name: "New Westminster", t: 0.6, dx: 1}, {k: "tag", at: P.NWEST, text: "NAVY PARTS · 1996", t: 1.4, dx: 20, dy: 28},
            {k: "icon", icon: "coil", at: P.NWEST, t: 2.0, dx: 36, dy: -34}]},
        {d: 8, cam: {c: [-99, 45], s: 64}, sheet: "In 2008 he swore an affidavit for Dr. Judy Wood's 9/11 case, listing the effects he had seen since 1979.",
          marks: [{k: "place", at: P.NYC, name: "New York", t: 0.6, keep: true}, {k: "arc", a: P.VAN, b: P.NYC, t: 1.2, d: 1.8},
            {k: "icon", icon: "doc", at: P.NYC, t: 2.6, dx: -46, dy: -40}, {k: "tag", at: P.NYC, text: "AFFIDAVIT · 2008", t: 3.0, dx: 16, dy: 28}]},
        {d: 9, cam: {c: [-123.05, 49.3], s: 1.6}, sheet: "Levitation, metals that bend and split like jelly, fused materials. In 2026 John turned 81. The footage lives on at mes.fm.", hl: "81",
          marks: [{k: "ransom", text: "HUTCHISON EFFECT", at: [-123.08, 49.37], t: 0.8, size: 40}, {k: "tag", at: P.VAN, text: "81ST BIRTHDAY · 2026", t: 2.2, dx: 20, dy: 34}]}
      ]}
  ];
  ST.byId = function (id) { for (var i = 0; i < ST.STORIES.length; i++) if (ST.STORIES[i].id === id) return ST.STORIES[i]; return null; };

  /* ---------- timeline ---------- */
  ST.MOVE = 1.3;      // seconds a camera move takes
  ST.HOLD = 1.3;      // hold after the last beat
  ST.compile = function (story) {
    if (story._c) return story._c;
    var t = 0, cams = [], sheets = [], marks = [], starts = [];
    story.beats.forEach(function (b, bi) { starts.push(t); t += b.d; });
    var end = t + ST.HOLD;
    story.beats.forEach(function (b, bi) {
      var t0 = starts[bi], t1 = t0 + b.d;
      if (b.cam) cams.push({t: bi === 0 ? 0 : t0, d: bi === 0 ? 0 : (b.cam.d || ST.MOVE), c: b.cam.c, s: b.cam.s});
      if (b.sheet) sheets.push({t: t0 + 0.2, t1: bi === story.beats.length - 1 ? end : t1, text: b.sheet, hl: b.hl || null, beat: bi});
      (b.marks || []).forEach(function (m, mi) {
        var o = {}; for (var k in m) o[k] = m[k];
        o.t = t0 + (m.t || 0);
        if (m.keep === true) o.t1 = end;
        else if (typeof m.keep === "number") o.t1 = starts[Math.min(story.beats.length - 1, bi + m.keep)] + story.beats[Math.min(story.beats.length - 1, bi + m.keep)].d;
        else o.t1 = Math.max(t1, o.t + (m.d || 0));
        if (o.t1 > end) o.t1 = end;
        o.beat = bi; o.seed = bi * 31 + mi * 7 + 3;
        marks.push(o);
      });
    });
    return (story._c = {cams: cams, sheets: sheets, marks: marks, starts: starts, dur: end});
  };
  ST.smooth = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  ST.FPS = 30;
  ST.twos = function (t) { return Math.floor(t * ST.FPS / 2) * 2 / ST.FPS; }; // everything animates on twos
  /* camera at time t: centre eased with smoothstep, span interpolated in log space; holds between moves */
  ST.camAt = function (c, t) {
    var cams = c.cams, cur = {c: cams[0].c.slice(), s: cams[0].s};
    for (var i = 1; i < cams.length; i++) {
      var k = cams[i];
      if (t <= k.t) break;
      var f = k.d > 0 ? ST.smooth((t - k.t) / k.d) : 1;
      var dl = ((k.c[0] - cur.c[0] + 540) % 360) - 180;
      // a long move pulls out a little in the middle, so the viewer sees where they are going
      var far = ST.dist(cur.c, k.c) / 111.2, mid = Math.max(cur.s, k.s), pull = far > mid * 0.8 ? Math.min(3, far / mid) : 1;
      var ls = Math.log(cur.s) + (Math.log(k.s) - Math.log(cur.s)) * f + Math.log(pull) * Math.sin(Math.PI * f) * 0.6;
      cur = {c: [cur.c[0] + dl * f, cur.c[1] + (k.c[1] - cur.c[1]) * f], s: Math.exp(ls)};
    }
    if (cur.c[0] > 180) cur.c[0] -= 360; if (cur.c[0] < -180) cur.c[0] += 360;
    return cur;
  };
  ST.moving = function (c, t) { for (var i = 1; i < c.cams.length; i++) { var k = c.cams[i]; if (t > k.t && t < k.t + k.d) return true; } return false; };
  /* pieces arrive with a slap: 1.1 -> 0.98 -> 1.0, stepped on twos */
  ST.slap = function (t, t0) { var f = Math.floor((t - t0) * ST.FPS); if (f < 0) return 0; if (f < 2) return 1.1; if (f < 4) return 0.98; return 1; };
  /* every paper piece "boils" +-1.5 px and +-0.4 deg, a new jitter every 8 frames (3 seeds cycled) */
  ST.boil = function (seed, t) {
    var s = (Math.floor(t * ST.FPS / 8) % 3) + seed * 3;
    var r = function (n) { var x = Math.sin((s + n) * 12.9898 + seed * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
    return [r(1) * 1.5, r(2) * 1.5, r(3) * 0.4];
  };
  ST.typed = function (text, t, t0, cps) { var n = Math.floor(Math.max(0, t - t0) * cps); return text.slice(0, Math.min(text.length, n)); };
  ST.reveal = function (t, t0, d) { return d > 0 ? ST.smooth((t - t0) / d) : (t >= t0 ? 1 : 0); };
  ST.active = function (m, t) { return t >= m.t && t < m.t1; };
  /* polyline helpers in screen space (pts = [[x, y], ...]) */
  ST.lengths = function (pts) { var L = [0]; for (var i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return L; };
  ST.along = function (pts, f) { // point + heading at fraction f of the length
    var L = ST.lengths(pts), tot = L[L.length - 1], want = Math.max(0, Math.min(1, f)) * tot;
    for (var i = 1; i < pts.length; i++) if (L[i] >= want || i === pts.length - 1) {
      var seg = L[i] - L[i - 1] || 1, u = Math.max(0, Math.min(1, (want - L[i - 1]) / seg));
      return {x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u, a: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), i: i};
    }
    return {x: pts[0][0], y: pts[0][1], a: 0, i: 1};
  };
  /* geographic polyline made smooth (Chaikin, 3 passes; ends kept) and dense along great circles */
  ST.chaikin = function (pts, passes) {
    var p = pts;
    for (var k = 0; k < (passes == null ? 3 : passes); k++) {
      if (p.length < 3) return p;
      var o = [p[0]];
      for (var i = 0; i < p.length - 1; i++) { var a = p[i], b = p[i + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      o.push(p[p.length - 1]); p = o;
    }
    return p;
  };
  ST.greatArc = function (a, b, n) { // n+1 points on the great circle a -> b
    var p1 = a[1] * D, l1 = a[0] * D, p2 = b[1] * D, l2 = b[0] * D, out = [];
    var d = ST.dist(a, b) / 6371.0088;
    if (d < 1e-9) return [a, b];
    for (var i = 0; i <= n; i++) {
      var f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
      out.push([Math.atan2(y, x) / D, Math.atan2(z, Math.sqrt(x * x + y * y)) / D]);
    }
    return out;
  };
  ST.fmtKm = function (km) { return km >= 1000 ? Math.round(km / 10) * 10 : Math.round(km); };
  /* all the words a story puts on screen (for checks) */
  ST.texts = function (story) {
    var out = [story.title, story.sub];
    story.beats.forEach(function (b) {
      if (b.sheet) out.push(b.sheet);
      (b.marks || []).forEach(function (m) { if (m.text) out.push(m.text); if (m.name) out.push(m.name); if (m.lines) out = out.concat(m.lines); });
    });
    return out;
  };
  /* "plane" (and "planes") must always sit inside quotes in the 9/11 story */
  ST.planeQuoted = function (txt) {
    var re = /planes?/gi, m;
    while ((m = re.exec(txt))) {
      var before = txt.charAt(m.index - 1), after = txt.charAt(m.index + m[0].length);
      if (!/[“"‘']/.test(before) || !/[”"’']/.test(after)) return false;
    }
    return true;
  };
  ST.validate = function (story) {
    var errs = [], c = ST.compile(story);
    if (!story.beats.length) errs.push("no beats");
    if (!story.beats[0].cam) errs.push("first beat needs a camera");
    c.marks.forEach(function (m) {
      if (!(m.t >= 0 && m.t1 > m.t && m.t1 <= c.dur + 1e-9)) errs.push(m.k + " bad times");
      ["at", "a", "b"].forEach(function (key) { var p = m[key]; if (p && !(Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) errs.push(m.k + " bad " + key); });
      if (m.k === "route" && !(m.pts && m.pts.length >= 2 && m.id)) errs.push("route needs id + points");
      if (m.k === "mover" && !c.marks.some(function (r) { return r.k === "route" && r.id === m.route && r.beat <= m.beat; })) errs.push("mover without route " + m.route);
      if (m.k === "region" && !(m.ids && m.ids.length)) errs.push("region needs ids");
      if (m.t > (c.starts[m.beat] + story.beats[m.beat].d)) errs.push(m.k + " starts after its beat");
    });
    c.cams.forEach(function (k) { if (!(k.s > 0.05 && k.s <= 360)) errs.push("camera span " + k.s); });
    return errs;
  };

  root.MESMapStories = ST;
  if (typeof module !== "undefined" && module.exports) module.exports = ST;
})(typeof window !== "undefined" ? window : this);
