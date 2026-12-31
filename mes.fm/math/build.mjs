// Build-time generator for mes.fm/math ("MES Math Tutorials").
//
// This page is a hand-maintained link directory (no single Hive article body
// to fetch) -- SECTIONS below lists every video/article link, grouped the
// same way the page has always been grouped. At build time each item's
// primary ("Notes") link is scraped for its own og:image/og:title plus,
// where that link is a mes.fm-hosted mirror page, its own "Watch on: ..."
// row (see readWatchOnLinks) -- giving every item a real thumbnail and a
// List View link row ordered Notes -> 3Speak -> YouTube -> Telegram ->
// BitChute -> Odysee -> Rumble (whichever that item actually has).
//
// Reuses the Grid View / List View toggle architecture from
// mes.fm/vector-functions-problems-plus/build.mjs, widened for this page's
// .wide (1180px) template: Grid shows up to 5 cards/row, List shows up to 2
// full-thumbnail rows/row on wide screens (vs. that page's fixed 3 / 1).
//
// Usage:
//   npm install
//   npm run build

import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { lpMap, lpAttrs, lpCaption, lpIcon, lpSite, lpSwitch, lpWanted, lpSolo, LP_CSS, LP_SCRIPT } from "../shared/link-pref.mjs";
import { catSpec, checkCats, topupScripts } from "../shared/list-topup.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Committed cache of scraped {image, watchLinks} per item URL. Kept in git so
// a later build still has thumbnails/links if a source page is briefly
// unreachable.
const META_CACHE_PATH = join(__dirname, "link-meta.json");

// Output layout: mes.fm/math is a tile hub (one icon tile per section, each
// linking to its own page); each section then lives at mes.fm/<slug> with the
// Grid View / List View toggle. `hub` marks the tile page; every other entry
// renders exactly one SECTIONS entry (matched by sectionId).
const HUB_DESCRIPTION =
  "Free math video/article tutorials on infinite sequences and series, vectors and the geometry of space, vector functions, spherical harmonics, and more.";

const PAGES = [
  {
    slug: "math-qa",
    sectionId: "mathQaLivestreams",
    tileLabel: "MES Math Q/A Livestreams",
    description:
      "Replays, notes and stats from the MES Math Q/A livestreams: math and physics questions answered live, from the Lorentz force to the conservation of angular momentum.",
  },
  {
    slug: "cubic-formula",
    // Own build: mes.fm/cubic-formula/build.mjs mirrors the Hive article and its
    // 8 supporting video pages (a Problems-Plus-style page, not a link section).
    // This entry only supplies the hub tile -- no page is written for it here.
    ownBuild: true,
    tileLabel: "Cubic Formula Proof",
    description: "A complete video proof of the cubic formula, with written notes.",
  },
  {
    slug: "sequences-series",
    sectionId: "infiniteSequence",
    tileLabel: "Infinite Sequences and Series",
    description:
      "Video and written tutorials on infinite sequences and series: limits, convergence tests, power series, Taylor and Maclaurin series, and more.",
  },
  {
    slug: "spherical-harmonics",
    // Own build since 2026-12-04: build_math_article_mirrors.py writes /spherical-harmonics as the article mirror.
    ownBuild: true,
    tileLabel: "Spherical Harmonics",
    description: "A video tutorial on spherical harmonics, with written notes: atomic orbitals and the Laplacian in polar and spherical coordinates.",
  },
  {
    slug: "vectors",
    sectionId: "vectors",
    tileLabel: "Vectors and the Geometry of Space",
    description:
      "Video and written tutorials on vectors and the geometry of space: 3D coordinates, dot and cross products, lines and planes, quadric surfaces, and more.",
  },
  {
    slug: "vector-functions",
    sectionId: "vectorfunctions",
    tileLabel: "Vector Functions",
    description:
      "Video and written tutorials on vector functions: space curves, derivatives and integrals, arc length and curvature, motion in space, and Kepler's laws.",
  },
  {
    slug: "space-shuttle-columbia",
    // Own build: build_em304_article.py (repo root) mirrors the Hive article in the Problems Plus shell.
    // ownBuild (not tileOnly) so it is a big icon tile: tileOnly entries are the small square-logo tool links.
    // This entry only supplies the hub tile -- no page is written for it here. Icon: img/space-shuttle-columbia-icon.jpg (900x600 crop of the video thumbnail).
    ownBuild: true,
    href: "/space-shuttle-columbia",
    iconVersion: 1,
    tileLabel: "Space Shuttle Columbia: EM 304 Exam Problem",
    description: "Dr. Judy Wood's EM 304 exam problem from February 6, 2003: the Space Shuttle Columbia disaster as a thermal expansion problem.",
  },
  {
    // mes.fm/math-shorts: MES's short videos (newest first, sectionId mathShorts). Tile icon img/math-shorts-icon.jpg =
    // 900x600 frame of the NEWEST short: remake it and bump iconVersion when a new short goes at the top.
    slug: "math-shorts",
    sectionId: "mathShorts",
    iconVersion: 1,
    tileLabel: "MES Math Shorts",
    description: "Short MES videos: quick looks at math, the tools MES uses to make the tutorials, and the free MES apps.",
  },
  {
    slug: "youtube",
    sectionId: "mathYoutube",
    tileLabel: "MES YouTube: All Videos",
    iconVersion: 3, // img/youtube-icon.jpg (900x600; a "@mes" YouTube-style tile)
    description:
      "Every video on the @mes YouTube channel (Math Easy Solutions) in one searchable list: calculus, vectors, series, differential equations and more, plus physics experiments, 9/11 and Hutchison Effect research. Search, filter by topic and sort by views or length.",
  },
  {
    // mes.fm/youtube-mestruth: the same list for the second channel, youtube.com/@mestruth (snapshot youtube-mestruth-videos.json, written by
    // `python3 update_youtube_lists.py --only=mestruth --apply`). Not a /math tile (noTile): it is linked from the /911 and /conspiracy hubs.
    // `brand` swaps the page's header / compact bar / favicon / share image / breadcrumb for the green MES Truth logo (img/mestruth-logo.png,
    // img/mestruth-logo-big.jpg); everything else is the /youtube page's machinery (search, chips, sort, Grid/List, runtime top-up).
    slug: "youtube-mestruth",
    sectionId: "truthYoutube",
    noTile: true,
    tileLabel: "MES Truth YouTube: All Videos",
    brand: {
      name: "MES Truth",
      home: "/911",
      logo: "https://mes.fm/img/mestruth-logo.png",
      favicon: "https://mes.fm/img/mestruth-logo.png",
      ogImage: "https://mes.fm/img/mestruth-logo-big.jpg",
      tagline: "9/11 Truth, conspiracy research and censored videos by MES.",
      crumbs: [["/911", "9/11 Truth"], ["/conspiracy", "Conspiracy"]],
      nav: [["/youtube-mestruth", "MES Truth YouTube"], ["/911", "9/11 Truth"], ["/conspiracy", "Conspiracy"]],
      titleSuffix: "MES Truth",
    },
    description:
      "Every video on the @mestruth YouTube channel (MES Truth) in one searchable list: 9/11 evidence and Dr. Judy Wood, the disinfo spooks, Pentagon and Shanksville, war and politics, health and censored documentaries. Search, filter by topic and sort by views or length.",
  },
  {
    // mes.fm/djw-youtube: every video of the unlisted DJW playlist PLai3U8-WIK0HdmnNqdqxhSSd5jNSUtvKk (snapshot djw-youtube-videos.json, playlist
    // order, written by `python3 update_youtube_lists.py --only=djw --apply`). Part of the Dr. Judy Wood hub (mes.fm/djw, its own build.mjs, which
    // has the tile). noindex = robots meta (plus the /djw* X-Robots-Tag header in vercel.json): the playlist is unlisted, so the page stays out of
    // Google, the sitemap and the site search. No runtime top-up (that reads a channel feed, not a playlist): refresh the snapshot and rebuild.
    slug: "djw-youtube",
    sectionId: "djwYoutube",
    noTile: true,
    noindex: true,
    tileLabel: "DJW YouTube Playlist",
    brand: {
      name: "Dr. Judy Wood",
      home: "/djw",
      logo: "https://mes.fm/img/djw-logo.jpg",
      favicon: "https://mes.fm/img/djw-logo.jpg",
      ogImage: "https://mes.fm/img/djw-logo-big.jpg",
      tagline: "Posts, videos and the Space Shuttle Columbia exam problem.",
      crumbs: [["/djw", "Dr. Judy Wood"]],
      nav: [["/djw", "DJW"], ["/djw-posts", "Posts"], ["/djw-youtube", "YouTube"], ["/djw-columbia", "Columbia"]],
      tab: 2,
      titleSuffix: "Dr. Judy Wood",
    },
    description:
      "Every video of the DJW YouTube playlist in one searchable list: Dr. Judy Wood's talks and interviews, Hurricane Erin, the disinfo spooks, the Hutchison Effect and cold fusion. Search, filter by topic and sort by views or length.",
  },
  {
    // mes.fm/columbia-disaster-news: every video of the public playlist PLa5fm1VQVdz4 ("Columbia Disaster Feb 1, 2003: Full News Coverage +
    // Amateur Footage"; snapshot columbia-news-videos.json, playlist order, from `python3 update_youtube_lists.py --only=columbia --apply`).
    // Part of the Space Shuttle Columbia pages (/space-shuttle-columbia, /columbia-disaster-footage), so not a /math tile. No runtime top-up:
    // refresh the snapshot and rebuild.
    slug: "columbia-disaster-news",
    sectionId: "columbiaNews",
    noTile: true,
    tileLabel: "Space Shuttle Columbia Disaster: News Coverage and Amateur Footage",
    brand: {
      name: "MES Math Tutorials",
      home: "/math",
      logo: "https://mes.fm/img/logo-mark.png",
      favicon: "https://mes.fm/img/favicon.ico?v=1.0",
      ogImage: "https://mes.fm/columbia-disaster-news/img/share.jpg",
      tagline: "Free math tutorials by Math Easy Solutions.",
      crumbs: [["/space-shuttle-columbia", "Space Shuttle Columbia"], ["/columbia-disaster-footage", "Every video in one compilation"]],
      nav: [["/math", "Math Tutorials"], ["/space-shuttle-columbia", "Columbia Exam"], ["/columbia-disaster-footage", "Footage"], ["/columbia-disaster-news", "News"]],
      tab: 3,
      titleSuffix: "Math Easy Solutions",
    },
    description:
      "Every Space Shuttle Columbia disaster video of February 1, 2003 in one searchable list: CNN, MSNBC, CBS, NBC, ABC, Fox and NASA TV coverage, local stations and amateur footage of the breakup. Filter by network and sort by length.",
  },
  {
    // mes.fm/eyesiswatchin: every video of the EyesIsWatchin channel on BitChute (snapshot eyesiswatchin-videos.json from
    // `python3 update_bitchute_list.py --apply`; titles, dates, lengths, views and links only, nothing re-hosted). Not a /math tile: linked from
    // /conspiracy. noAds: the titles include subjects AdSense calls sensitive, so the page loads no ads. No live top-up (BitChute has no CORS).
    slug: "eyesiswatchin",
    sectionId: "eyesVideos",
    noTile: true,
    noAds: true,
    tileLabel: "EyesIsWatchin: All Podcast Episodes",
    brand: {
      name: "EyesIsWatchin",
      home: "/eyesiswatchin",
      logo: "https://mes.fm/img/eyesiswatchin-logo.png",
      favicon: "https://mes.fm/img/eyesiswatchin-logo.png",
      ogImage: "https://mes.fm/img/eyesiswatchin-logo-big.jpg",
      tagline: "Every podcast episode in one searchable list.",
      crumbs: [["/conspiracy", "Conspiracy"]],
      nav: [["/eyesiswatchin", "EyesIsWatchin"], ["/conspiracy", "Conspiracy"]],
      titleSuffix: "MES",
    },
    description:
      "Every video on the EyesIsWatchin podcast's BitChute channel in one list. Search by word or episode number, pick a topic, and sort by date, views or length. Each one opens on BitChute. The titles and opinions are EyesIsWatchin's own, not MES's.",
  },
  // Tile only (no page written): MES math tools, shown as small square-logo links in the "Calculators & Tools" section under the tiles (img/<logo>); img/<slug>-icon.jpg (900x600 share-image crops) is kept for use as big tiles.
  { slug: "latex", href: "/latex", logo: "latex-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "LaTeX Render" },
  { slug: "symbols", href: "/symbols", logo: "symbols-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Math Symbols Copier" },
  { slug: "2d-graphing-calculator", href: "/2d-graphing-calculator", logo: "graphing-calculator-2d-logo.png?v=3", iconVersion: 1, tileOnly: true, tileLabel: "2D Graphing Calculator" },
  { slug: "3d-graphing-calculator", href: "/3d-graphing-calculator", logo: "graphing-calculator-3d-logo.png?v=2", iconVersion: 1, tileOnly: true, tileLabel: "3D Graphing Calculator" },
  { slug: "cas-calculator", href: "/cas-calculator", logo: "cas-calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "CAS Calculator" },
  { slug: "calculator", href: "/calculator", logo: "calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Calculator" },
  { slug: "derivative-calculator", href: "/derivative-calculator", logo: "derivative-calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Derivative Calculator" },
  { slug: "integral-calculator", href: "/integral-calculator", logo: "integral-calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Integral Calculator" },
  { slug: "unit-conversion", href: "/unit-conversion", logo: "unit-conversion-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Unit Conversion" },
  { slug: "sum-of-integers-calculator", href: "/sum-of-integers-calculator", logo: "sum-of-integers-calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Sum of Integers Calculator" },
  { slug: "fluid-simulator", href: "/fluid-simulator", logo: "fluid-simulator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Fluid Simulator (Navier\u2013Stokes)" },
  { slug: "reynolds-number-calculator", href: "/reynolds-number-calculator", logo: "reynolds-number-calculator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Reynolds Number Calculator" },
  { slug: "photoelectric-effect-simulator", href: "/photoelectric-effect-simulator", logo: "photoelectric-effect-simulator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Photoelectric Effect Simulator" },
  { slug: "atomic-clock-simulator", href: "/atomic-clock-simulator", logo: "atomic-clock-simulator-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Atomic Clock Simulator" },
  { slug: "michelson-morley-experiment", href: "/michelson-morley-experiment", logo: "michelson-morley-experiment-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Michelson\u2013Morley Experiment Simulator" },
  { slug: "mandelbrot", href: "/mandelbrot", logo: "mandelbrot-logo.png", iconVersion: 1, tileOnly: true, tileLabel: "Mandelbrot Explorer" },
];

// ---------------------------------------------------------------------------
// Section + item data. `href` is each item's primary/"Notes" link (a mes.fm
// mirror page where one exists, otherwise the peakd/Hive article -- only the
// two Problems Plus entries below have a mes.fm link, matching how these
// have always been curated). `playlistHref`, where present, is the
// hand-curated YouTube link (a specific video or the section's whole
// playlist) -- used as the List View's YouTube link only when the item's own
// page doesn't already have a scraped "Watch on:" YouTube link.
// ---------------------------------------------------------------------------

const SECTIONS = [
  {
    id: "mathQaLivestreams",
    title: "MES Math Q/A Livestreams",
    compactList: true,
    // "All" tab (last button, right of Stats; Grid View stays the default): Q/As and stats together, see allItems().
    allView: true,
    // A third view (its own toggle button, alongside Grid View/List View)
    // for stats-screen pages that don't belong as a regular episode entry --
    // never rendered in Grid/List, only in its own compact double-thumbnail
    // pane. See extraViews handling in buildSection()/buildPage().
    extraViews: [
      {
        id: "stats",
        label: "Stats",
        // Newest first. Each stats page gets the filter chips (`cats`) of the Q/A it belongs to, copied
        // from the Q/A item with the same number (see the QA_CATEGORIES block below).
        items: [
          { href: "https://mes.fm/math-qa-76-stats", title: "76: Stats" },
          { href: "https://mes.fm/math-qa-75-stats", title: "75: Stats" },
          { href: "https://mes.fm/math-qa-74-stats", title: "74: Stats" },
          { href: "https://mes.fm/math-qa-73-stats", title: "73: Stats" },
          { href: "https://mes.fm/math-qa-72-stats", title: "72: Stats" },
          { href: "https://mes.fm/math-qa-71-stats", title: "71: Stats" },
        ],
      },
    ],
    items: [
      { href: "https://www.youtube.com/playlist?list=PLai3U8-WIK0F1GgkU63uA9NIncxDS2q0-", title: "Playlist", standalone: true },
      // extraLinks: appended after the platform links (X is not in PLATFORM_ORDER; the simulator link is one of the post's own links).
      { href: "https://mes.fm/math-qa-76-spinning-top-rise", title: "76: How does a spinning top rise?", extraLinks: [{ label: "X", href: "https://x.com/i/broadcasts/2BlEXVlnBoPqmQ" }, { label: "Twitch", href: "https://www.twitch.tv/matheasysolutions" }, { label: "Simulator", href: "https://mes.fm/gyroscope-simulator" }] },
      { href: "https://mes.fm/math-qa-75-ufer-ground", title: "75: What is an Ufer ground?", extraLinks: [{ label: "X", href: "https://x.com/i/broadcasts/2mdOJvoqLlnYdl" }, { label: "Twitch", href: "https://www.twitch.tv/matheasysolutions" }, { label: "Simulator", href: "https://mes.fm/grounding-rod-simulator?tab=ufer" }] },
      { href: "https://mes.fm/math-qa-74-luders-bands", title: "74: What are Lüders bands?", extraLinks: [{ label: "X", href: "https://x.com/i/broadcasts/2XybbzYglvzdle" }, { label: "Twitch", href: "https://www.twitch.tv/matheasysolutions" }, { label: "Simulator", href: "https://mes.fm/luders-bands" }] },
      { href: "https://mes.fm/math-qa-73-thermal-expansion", title: "73: What is Thermal Expansion?", extraLinks: [{ label: "X", href: "https://x.com/i/broadcasts/1yJAPwZnPyDGb" }, { label: "Twitch", href: "https://www.twitch.tv/matheasysolutions" }, { label: "Calculator", href: "https://mes.fm/materials" }] },
      { href: "https://mes.fm/math-qa-72-ground-rod", title: "72: What is a Ground Rod and how to find it in your house?", extraLinks: [{ label: "X", href: "https://x.com/i/broadcasts/1jxXgBQPgEoJZ" }, { label: "Simulator", href: "https://mes.fm/grounding-rod-simulator" }] },
      { href: "https://mes.fm/math-qa-71-conservation-angular-momentum", title: "71: What is the Conservation of Angular Momentum?", playlistHref: "https://youtube.com/live/glW2rC5Ew5I" },
      { href: "https://mes.fm/math-qa-70-lorentz-force", title: "70: What is the Lorentz Force?", playlistHref: "https://youtube.com/live/BJ1zYm_ZCVw" },
      { href: "https://mes.fm/math-qa-69-electromotive-force-emf", title: "69: What is Electromotive Force (emf)?" },
      { href: "https://mes.fm/math-qa-68-faraday-flux-rule", title: "68: What is Faraday's Flux Rule?" },
      { href: "https://mes.fm/math-qa-67-faraday-law", title: "67: What is Faraday's Law?" },
      { href: "https://mes.fm/math-qa-66-gauss-laws-electricity-magnetism", title: "66: What are Gauss's Laws for Electricity and Magnetism?" },
      { href: "https://mes.fm/math-qa-65-maxwell-equations", title: "65: What are Maxwell's Equations?" },
      { href: "https://mes.fm/math-qa-64-electromagnetic-potentials", title: "64: What are Electromagnetic Potentials?" },
      { href: "https://mes.fm/math-qa-63-aharonov-bohm-effect", title: "63: What is the Aharonov-Bohm Effect?" },
      { href: "https://mes.fm/math-qa-62-electrolysis", title: "62: What is Electrolysis?" },
      { href: "https://mes.fm/math-qa-61-hologram", title: "61: What is a Hologram?" },
      { href: "https://mes.fm/math-qa-60-brewster-polarization-angle", title: "60: What is the Brewster's (Polarization) Angle?" },
      { href: "https://mes.fm/math-qa-59-polarization-of-waves", title: "59: What is Polarization of Waves?" },
      { href: "https://mes.fm/math-qa-58-stellar-aberration", title: "58: What is Stellar Aberration?" },
      { href: "https://mes.fm/math-qa-57-michelson-morley-experiment", title: "57: What is the Michelson–Morley Experiment?" },
      { href: "https://mes.fm/math-qa-56-ionel-dinu-theory-of-aether", title: "56: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-55-ionel-dinu-theory-of-aether", title: "55: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-54-ionel-dinu-theory-of-aether", title: "54: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-53-ionel-dinu-theory-of-aether", title: "53: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-52-ionel-dinu-theory-of-aether", title: "52: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-51-ionel-dinu-theory-of-aether", title: "51: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-50-ionel-dinu-theory-of-aether", title: "50: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-49-ionel-dinu-theory-of-aether", title: "49: Ionel Dinu's Theory of Aether" },
      { href: "https://mes.fm/math-qa-48-photon", title: "48: What is a Photon?" },
      { href: "https://mes.fm/math-qa-47-fractalwoman-channel", title: "47: What Happened to FractalWoman's Channel?!" },
      { href: "https://mes.fm/math-qa-46-moray-device", title: "46: What is a Moray Device?" },
      { href: "https://mes.fm/math-qa-45-vacuum-tube", title: "45: What is a Vacuum Tube?" },
      { href: "https://mes.fm/math-qa-44-planck-length", title: "44: What is the Planck Length?" },
      { href: "https://mes.fm/math-qa-43-radio-waves", title: "43: What are Radio Waves?" },
      { href: "https://mes.fm/math-qa-42-lidar", title: "42: What is LiDAR?" },
      { href: "https://mes.fm/math-qa-41-back-emf", title: "41: What is Back EMF?" },
      { href: "https://mes.fm/math-qa-40-coral-castle", title: "40: How was Coral Castle Built?" },
      { href: "https://mes.fm/math-qa-39-magnetic-poles", title: "39: What are Magnetic Poles?" },
      { href: "https://mes.fm/math-qa-38-faraday-cage", title: "38: What is a Faraday Cage?" },
      { href: "https://mes.fm/math-qa-37-vortex-math", title: "37: What is Vortex Math?" },
      { href: "https://mes.fm/math-qa-36-atomic-bomb", title: "36: What is an Atomic Bomb?" },
      { href: "https://mes.fm/math-qa-35-thermite", title: "35: What is Thermite?" },
      { href: "https://mes.fm/math-qa-34-plane-590-mph-steel-columns", title: "34: Can a Plane going 590 mph Slice Through Steel Columns?" },
      { href: "https://mes.fm/math-qa-33-antimatter", title: "33: What is Antimatter?" },
      { href: "https://mes.fm/math-qa-32-joule-thief", title: "32: How Does a Joule Thief Work?" },
      { href: "https://mes.fm/math-qa-31-potentiometer-moon-landing-evidence", title: "31: What is a Potentiometer? (and Moon Landing Evidence)" },
      { href: "https://mes.fm/math-qa-30-bedini-motor", title: "30: What is the Bedini Motor?" },
      { href: "https://mes.fm/math-qa-29-magnets-attract-repel", title: "29: Why do Magnets Attract or Repel?" },
      { href: "https://mes.fm/math-qa-28-plasmoid", title: "28: What is a Plasmoid?" },
      { href: "https://mes.fm/math-qa-27-ball-lightning", title: "27: What is Ball Lightning?" },
      { href: "https://mes.fm/math-qa-26-consciousness", title: "26: What is Consciousness?" },
      { href: "https://mes.fm/math-qa-25-stern-gerlach-experiment", title: "25: What is the Stern-Gerlach Experiment" },
      { href: "https://mes.fm/math-qa-24-plane-tires-crash-explosion", title: "24: Can Plane Tires Survive a Plane Crash Explosion?" },
      { href: "https://mes.fm/math-qa-23-grand-unified-theory", title: "23: What is a Grand Unified Theory?" },
      { href: "https://mes.fm/math-qa-22-focus-fusion", title: "22: What is Focus Fusion?" },
      { href: "https://mes.fm/math-qa-21-shape-of-the-earth", title: "21: What Shape is the Earth?" },
      { href: "https://mes.fm/math-qa-20-aether", title: "20: What is the Aether?" },
      { href: "https://mes.fm/math-qa-19-magnetic-mirror", title: "19: What is a Magnetic Mirror?" },
      { href: "https://mes.fm/math-qa-18-atwood-machine", title: "18: What is the Atwood Machine?" },
      { href: "https://mes.fm/math-qa-17-lunar-regolith-moon-dust", title: "17: What is Lunar Regolith (Moon Dust)?" },
      { href: "https://mes.fm/math-qa-16-van-allen-radiation-belts", title: "16: What are the Van Allen Radiations Belts?" },
      { href: "https://mes.fm/math-qa-15-cold-fusion", title: "15: What is Cold Fusion?" },
      { href: "https://mes.fm/math-qa-14-nasa-apollo-photos-composites", title: "14: Are NASA Apollo photos composites?" },
      { href: "https://mes.fm/math-qa-13-inertial-propulsion", title: "13: What is Inertial Propulsion?" },
      { href: "https://mes.fm/math-qa-12-building-demolition-types", title: "12: What types of Building Demolitions are there?" },
      { href: "https://mes.fm/math-qa-11-tesla-coil", title: "11: How does a Tesla Coil work?" },
      { href: "https://mes.fm/math-qa-10-gravity", title: "10: What is Gravity?" },
      { href: "https://mes.fm/math-qa-9-opposing-magnets-fall-slower-than-gravity", title: "9: Do opposing magnets fall SLOWER than gravity?" },
      { href: "https://mes.fm/math-qa-8-high-frequency-radio-waves", title: "8: What are High Frequency Radio Waves?" },
      { href: "https://mes.fm/math-qa-7-crop-circles", title: "7: How are Crop Circles Formed?" },
      { href: "https://mes.fm/math-qa-6-hutchison-effect-lab-equipment", title: "6: What Lab Equipment is Needed for the Hutchison Effect?" },
      { href: "https://mes.fm/math-qa-5-hutchison-effect", title: "5: How does the Hutchison Effect work?" },
      { href: "https://mes.fm/math-qa-4-free-energy-device-claims", title: "4: Analyzing Free Energy Device Claims" },
      { href: "https://mes.fm/math-qa-3-how-ai-works", title: "3: How does AI work?" },
      { href: "https://mes.fm/math-qa-2-hurricanes", title: "2: How are Hurricanes Formed?" },
      { href: "https://mes.fm/math-qa-1-special-birthday-stream", title: "1: Special Birthday Stream" },
    ],
  },
  {
    id: "infiniteSequence",
    title: "Infinite Sequences and Series",
    items: [
      { href: "https://mes.fm/infinite-sequences", title: "Infinite Sequences: Limits, Squeeze Theorem, Fibonacci Sequence & Golden Ratio", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0HUgfK34Voi6BvrNqt4X4BV" },
      { href: "https://mes.fm/logistic-sequences", title: "Laboratory Project: Logistic Sequences" },
      { href: "https://mes.fm/infinite-series", title: "Infinite Series: Definition, Examples, Geometric Series, Harmonic Series, Telescoping Sum + MORE", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FfxN_I9trdgSnWtJS-6wK1" },
      { href: "https://mes.fm/integral-test", title: "The Integral Test and Estimate of Sums", playlistHref: "https://www.youtube.com/playlist?list=PLTXCLnbwZspA" },
      { href: "https://mes.fm/comparison-tests", title: "The Comparison Tests" },
      { href: "https://mes.fm/alternating-series", title: "Alternating Tests" },
      { href: "https://mes.fm/ratio-root-tests", title: "Absolute Convergence and the Ratio/Root Tests" },
      { href: "https://mes.fm/testing-series", title: "Strategy for Testing Series" },
      { href: "https://mes.fm/power-series", title: "Power Series" },
      { href: "https://mes.fm/functions-as-power-series", title: "Representations of Functions as Power Series" },
      { href: "https://mes.fm/taylor-maclaurin", title: "Taylor and Maclaurin Series" },
      { href: "https://mes.fm/taylor-remainder", title: "Formulas for the Remainder Term in Taylor Series" },
      { href: "https://mes.fm/multiply-divide-power-series", title: "Multiplication and Division of Power Series" },
      { href: "https://mes.fm/kummer-raabe-tests", title: "Kummer's Test, Raabe's Test, and Convergence of Binomial Series" },
      { href: "https://mes.fm/elusive-limit", title: "Laboratory Project: An Elusive Limit", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0Gzt0ZAIWwnyZr91b7BGoGR" },
      { href: "https://mes.fm/taylor-polynomials", title: "Applications of Taylor Polynomials", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0F76sIU8xm09oqBTq1mlry3" },
      { href: "https://mes.fm/blackbody-radiation", title: "Applied Project: Radiation from the Stars (Blackbody Radiation)", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0H9KtXz4yi98pGrnnbSSYUb" },
      { href: "https://mes.fm/sequences-series-review", title: "Review and True-False Quiz", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FCqXVJv1r7eJvrvphfkr6L" },
      { href: "https://mes.fm/sequences-series-problems-plus", title: "Problems Plus", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FQ96Egr5R7fZGeDTIUKz8P" },
    ],
  },
  {
    id: "sphericalHarmonics",
    single: true,
    title: "Spherical Harmonics",
    items: [
      { href: "https://peakd.com/hive-128780/@mes/220d6572", title: "Spherical Harmonics", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FHh2kZzebadnPFwO6Yi5qu" },
    ],
  },
  {
    id: "vectors",
    title: "Vectors and the Geometry of Space",
    items: [
      { href: "https://mes.fm/3d-coordinates", title: "3D Coordinates Systems", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0GiAJeLMzhOsrMliibfce5m" },
      { href: "https://mes.fm/vector-basics", title: "Vectors", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0EiRECLVkBCcFhSpbSz8XIw" },
      { href: "https://mes.fm/rotation-matrices", title: "Complex Numbers as Rotation Matrices", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0E6x0dZEAx77Kqv7LLxYdbx" },
      { href: "https://mes.fm/dot-product", title: "The Dot Product", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0GbHgvpTY1mx61nTNO-Msl8" },
      { href: "https://mes.fm/cross-product", title: "The Cross Product", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FuRJ8rg-YVQvfPoPOwhuRW" },
      { href: "https://mes.fm/tetrahedron", title: "Laboratory Project: The Geometry of a Tetrahedron", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0GoEi9wxl8nTFcfw1ay-_1T" },
      { href: "https://mes.fm/lines-planes", title: "Equations of Lines and Planes", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FO3u0IupqllNNkZTsffpIV" },
      { href: "https://mes.fm/3d-perspective", title: "Laboratory Project: Putting 3D in Perspective", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0ElsrMs_IBprUoHocIwyAmK" },
      { href: "https://mes.fm/quadric-surfaces", title: "Cylinders and Quadric Surfaces", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0EfmYwT81SebJnU1Ny8Fc5u" },
      { href: "https://mes.fm/vectors-review", title: "Review", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0EMiATrjv8HH3fPwKVsgU6P" },
      { href: "https://mes.fm/vectors-true-false-quiz", title: "True-False Quiz", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0GiYS2qR98dzUjsx-0PRPbC" },
      { href: "https://mes.fm/vectors-problems-plus", title: "Problems Plus", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0G_7Jd6ZORHFQMk8jbwmkos" },
    ],
  },
  {
    id: "vectorfunctions",
    title: "Vector Functions",
    items: [
      { href: "https://mes.fm/space-curves", title: "Vector Functions and Space Curves", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0GwdMY-E9_4LsmYmO-IxcoX" },
      { href: "https://mes.fm/vector-derivatives", title: "Derivatives and Integrals of Vector Functions", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FgQ3jBd9IFaWOakOWbHous" },
      { href: "https://mes.fm/arc-length", title: "Arc Length and Curvature", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0Gd5OieYiZMaSKw1QfyHbiG" },
      { href: "https://mes.fm/motion-in-space", title: "Motion in Space: Velocity and Acceleration", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0Hxo8aPU3ezG0tcLvgJnxLB" },
      { href: "https://mes.fm/keplers-laws", title: "Applied Project: Kepler's Laws of Planetary Motion", playlistHref: "https://www.youtube.com/playlist?list=PLai3U8-WIK0FSh63mgXOKLQ41H4dkzbaY" },
      { href: "https://mes.fm/vector-functions-review", title: "Review: Concept Check & True-False Quiz", playlistHref: "https://www.youtube.com/playlist?list=PLAsz0y2lc-c4" },
      { href: "https://mes.fm/vector-functions-problems-plus", title: "Problems Plus", playlistHref: "https://www.youtube.com/playlist?list=PLHNdnBXVWSlo" },
    ],
  },
  {
    // mes.fm/math-shorts: newest first (add new shorts at the TOP, seed link-meta.json while the page is undeployed).
    id: "mathShorts",
    title: "MES Math Shorts",
    items: [
      { href: "https://mes.fm/huion-tablet-mac", title: "New Huion Writing Screen on a Mac + MES Notes App" },
    ],
  },
];

// Search box + category chips above the Grid/List tabs of the Math Q/A section (same widget as
// mes.fm/livestreams and the chips on mes.fm/calculators). A Q/A can be in several categories;
// "All" is implicit. To add a chip add an entry (test runs on the item title). Only sections that
// set `filter` get the widget (and its CSS/JS), so the other five generated pages are unchanged.
const QA_CATEGORIES = [
  // Ionel Dinu's Theory of Aether series + "What is the Aether?" + the two classic aether-drift
  // experiments (Michelson-Morley, stellar aberration).
  { id: "aether", label: "Aether", test: (t) => /aether|michelson|stellar aberration/i.test(t) },
  { id: "em", label: "Electromagnetism", test: (t) => /lorentz|electromotive|\bemf\b|faraday|gauss|maxwell|electromagnetic|aharonov|magnet/i.test(t) },
  { id: "freeenergy", label: "Free Energy", test: (t) => /free energy|fusion|joule|bedini|tesla|moray|inertial/i.test(t) },
  { id: "moon", label: "Moon", test: (t) => /apollo|van allen|lunar|moon/i.test(t) },
  { id: "911", label: "9/11", test: (t) => /plane|demolition|thermite/i.test(t) },
];
const qaSection = SECTIONS.find((s) => s.id === "mathQaLivestreams");
qaSection.filter = QA_CATEGORIES;
qaSection.filterPlaceholder = "Search Q/A livestreams\u2026";
qaSection.items.forEach((item) => {
  if (!item.standalone) item.cats = QA_CATEGORIES.filter((c) => c.test(item.title)).map((c) => c.id).join(" ");
});
// Stats pages belong to their Q/A ("72: Stats" -> the chips of "72: What is a Ground Rod ...").
qaSection.extraViews.forEach((view) => view.items.forEach((item) => {
  const qa = qaSection.items.find((q) => !q.standalone && q.title.startsWith(item.title.split(":")[0] + ":"));
  if (qa) item.cats = qa.cats;
  else throw new Error("No Q/A item found for stats page: " + item.title);
}));
// "Open in:" switch (shared/link-pref.mjs) at the right of the chips: cards / List View titles of the Q/As and their stats
// pages can open the mes.fm page, YouTube, 3Speak ... instead (localStorage mes-linkpref, shared with mes.fm/livestreams).
qaSection.linkPref = true;
qaSection.items.forEach((item) => { if (!item.standalone) item.lp = true; });
qaSection.extraViews.forEach((view) => view.items.forEach((item) => { item.lp = true; }));

// ---------------------------------------------------------------------------
// mes.fm/youtube: every video of https://www.youtube.com/@mes/videos (snapshot written by update_youtube_lists.py into
// youtube-videos.json, newest first). Topic chips are title tests like QA_CATEGORIES (a video may carry several; "Everything else"
// catches the rest). Thumbnails are YouTube's own hqdefault image (yt-thumbs.js upgrades them to maxresdefault), so no scraping is needed (items with an `image` skip resolveAllMeta).
// ---------------------------------------------------------------------------
const YT_CATEGORIES = [
  { id: "limits", label: "Limits & Continuity", test: (t) => /\blimit|continuity|continuous|squeeze|asymptote|l'?hospital|indeterminate|intermediate value|direct substitution|epsilon/i.test(t) },
  { id: "deriv", label: "Derivatives", test: (t) => /derivative|differentiat|tangent line|chain rule|product rule|quotient rule|implicit|related rates|mean value|rolle|linear approximation|newton'?s method|optimization|marginal/i.test(t) },
  { id: "integ", label: "Integrals", test: (t) => /integral|integrat|antiderivative|riemann|simpson|trapezoid|midpoint|volumes?\b|area between|arc length|average value|cylindrical shells|fundamental theorem|improper/i.test(t) },
  { id: "series", label: "Sequences & Series", test: (t) => /series|sequence|convergen|divergen|taylor|maclaurin|power series|geometric|ratio test|root test|comparison test|alternating|\u2211/i.test(t) },
  { id: "de", label: "Differential Equations", test: (t) => /differential equation|separable|logistic|population growth|orthogonal trajector|direction field|euler'?s method|linear differential|first-order|predator/i.test(t) },
  { id: "polar", label: "Parametric, Polar & Conics", test: (t) => /parametric|polar|cycloid|conic|ellipse|parabola|hyperbola\b|bezier/i.test(t) },
  { id: "vec", label: "Vectors & 3D", test: (t) => /vector|dot product|cross product|space curve|curvature|quadric|planes?\b|3d|spherical|cylindrical coordinates|laplac|partial derivative|multiple integral|gradient|kepler|torsion|acceleration/i.test(t) },
  { id: "trig", label: "Trig & Functions", test: (t) => /trig|\bsin\b|\bcos\b|\btan\b|sinh|cosh|hyperbolic|inverse|exponential|logarithm|\blog\b|\bln\b|function|identity|identities|radian|unit circle|exponents/i.test(t) },
  { id: "alg", label: "Algebra, Geometry & Proofs", test: (t) => /algebra|geometry|theorem|proof|prove|triangle|circle|inscribed|matrix|complex number|quadratic|cubic formula|absolute value|polynomial|distance formula|point-to-line|inequalit|interval|denominator|perpendicular|curve sketching/i.test(t) },
  { id: "basics", label: "Arithmetic & Basics", test: (t) => /by hand|long division|factorial|binary|modulo|percent|fraction|bedmas|celsius|decimal|\bpi\b|\u03c0|multiplication|addition|subtraction|counting|digit sum/i.test(t) },
  { id: "pp", label: "Problems Plus & Projects", test: (t) => /problems plus|discovery project|applied project|laboratory project|writing project/i.test(t) },
  { id: "quiz", label: "Quizzes & Review", test: (t) => /quiz|true-false|exercise|concept check|review/i.test(t) },
  { id: "ex", label: "Worked Examples", test: (t) => /example|question \d/i.test(t) },
  { id: "phys", label: "Physics & Mechanics", test: (t) => /physics|projectile|force|energy|momentum|gyroscope|torque|speed of light|shadow|inclined|pendulum|gravity|orbit|magnet|tesla|coil|moon|blackbody|planck|laithwaite|inertia/i.test(t) },
  { id: "exp", label: "MES Experiments", test: (t) => /mesexperiments|experiment/i.test(t) },
  { id: "fe", label: "Free Energy & Cold Fusion", test: (t) => /free energy|cold fusion|fleischmann|krivit|over-?unity|saucer|otis t\. carr|laithwaite|palladium|aharonov|mccabe|schauberger/i.test(t) },
  { id: "hut", label: "Hutchison Effect", test: (t) => /hutchison|hathaway|molybdenum/i.test(t) },
  { id: "s911", label: "9/11 Truth", test: (t) => /9\/11|911|judy wood|towers|wtc|thermite|gage|coste|keor|vehicles/i.test(t) },
  { id: "live", label: "Livestreams & Trailers", test: (t) => /livestream|trailer/i.test(t) },
  { id: "research", label: "Other Research & Politics", test: (t) => /trump|mh370|greenyer|tengri|coincidence|covid|roswell|space force|vault ?7|electoral|politic|alien|ufo|megalith|steemit|hive|crypto|bitcoin/i.test(t) },
  { id: "bio", label: "Biology & Health", test: (t) => /ecolog|biolog|animal|protist|ecosystem|species|evolution|organism|dental|teeth|plaque|athlete|deodorant|nutrition|calories|water from food|ear wax|coffee|espresso|health|diet|soil mechanics|tailings/i.test(t) },
  { id: "tech", label: "Software & Tech How-To", test: (t) => /excel|microsoft|\bword\b|google|gimp|photoshop|keyboard|file recovery|youtube|drive|loop|caption|windows|computer|infinitelooper|pc inspector|memory card|audacity|camtasia|handbrake|hypercam|mpeg|streamclip|capcut|pdf|snapchat|toolbar|headphone|background from|upscal|faster|\bmov\b|video files/i.test(t) },
  { id: "life", label: "Sports & Everyday Life", test: (t) => /nba|curry|medley|olympic|swim|betting|odds|sports|world record|ye shiwen|football|basketball|campfire|bike|bicycl|band!|tribute|documentary/i.test(t) },
];
const YT_VIDEOS = JSON.parse(readFileSync(join(__dirname, "youtube-videos.json"), "utf8"));
// video id -> peakd.com post found in that video's YouTube description (update_youtube_hive_links.py; steemit.com links already rewritten to peakd.com).
// A video with one opens the Hive post from its tile and lists both links in List View.
const YT_HIVE = existsSync(join(__dirname, "youtube-hive-links.json")) ? JSON.parse(readFileSync(join(__dirname, "youtube-hive-links.json"), "utf8")) : {};
function fmtDuration(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function fmtViews(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M views` : n >= 1e4 ? `${Math.round(n / 1e3)}K views` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K views` : `${n} views`;
}
SECTIONS.push({
  id: "mathYoutube",
  // List View thumbnails here keep the video title as alt text (every other section's are alt="", see buildRow).
  thumbAlt: true,
  title: "MES YouTube: All Videos",
  compactList: true,
  sortable: true,
  big: true,
  filter: [...YT_CATEGORIES, { id: "other", label: "Everything else" }],
  filterPlaceholder: `Search all ${YT_VIDEOS.length.toLocaleString("en-US")} videos\u2026`,
  items: [
    { href: "https://www.youtube.com/@mes/videos", title: "@mes on YouTube (all videos)", standalone: true },
    ...YT_VIDEOS.map((v, i) => {
      const cats = YT_CATEGORIES.filter((c) => c.test(v.title)).map((c) => c.id);
      const yt = `https://www.youtube.com/watch?v=${v.id}`;
      const hive = YT_HIVE[v.id];
      return {
        href: hive || yt,
        links: hive ? [{ label: "Hive", href: hive }, { label: "YouTube", href: yt }] : [{ label: "YouTube", href: yt }],
        title: v.title,
        // hqdefault (480x360, always exists; its black bars are cropped by the 16:9 box), upgraded to the 1280px
        // maxresdefault by main_js/yt-thumbs.js where YouTube has one (data-yt below). mqdefault (320x180) looked blurry.
        image: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
        yt: v.id,
        listThumb: true,
        meta: `${fmtDuration(v.dur)} \u00b7 ${fmtViews(v.views)}`,
        sortKeys: { i, v: v.views, d: v.dur },
        cats: (cats.length ? cats : ["other"]).join(" "),
      };
    }),
  ],
});

// Runtime top-up for mes.fm/youtube (main_js/list-topup.js + api/yt-latest.js, which reads the channel's RSS feed): after load the page puts videos
// uploaded since youtube-videos.json was written at the top (same markup, chips from YT_CATEGORIES, a "New" badge, a "Check for new videos"
// button). Shorts and livestream replays are left out because the snapshot (the channel's Videos tab) has neither. checkCats() fails the build if
// the browser would classify a video differently. The snapshot itself: `python3 update_youtube_lists.py --apply`, then this build.
const YT_TOPUP_CATS = catSpec(YT_CATEGORIES);
checkCats(SECTIONS.find((s) => s.id === "mathYoutube").items.filter((i) => !i.standalone), YT_TOPUP_CATS);
const YT_TOPUP_HTML = topupScripts({
  section: "mathYoutube", source: "yt", ch: "mes", noun: "video", nouns: "videos", count: YT_VIDEOS.length,
  known: YT_VIDEOS.slice(0, 60).map((v) => v.id), cats: YT_TOPUP_CATS,
  skip: { re: "^(?:MES Livestream \\d|MES Math Q\\/A \\d)", fl: "i" },
});

// ---------------------------------------------------------------------------
// mes.fm/youtube-mestruth: every video of https://www.youtube.com/@mestruth/videos (youtube-mestruth-videos.json, newest first), same markup as
// mes.fm/youtube with its own topic table (title tests; a video may carry several, "Everything else" catches the rest) and the runtime top-up
// from api/yt-latest.js?ch=mestruth.
// ---------------------------------------------------------------------------
const TRUTH_CATEGORIES = [
  { id: "wood", label: "Dr. Judy Wood & DEW", test: (t) => /judy wood|hurricane erin|directed energy|\bdew\b|dustif|toasted car|what's it car|fum(e|es|ing)|silly string|rolled up carpet|star wars in iraq|evaporated|disintegrat|turned to dust|dust plume|dust baggie/i.test(t) },
  { id: "s911", label: "9/11 Truth", test: (t) => /9\/11|\bwtc\b|towers?\b|ground zero|fema|sonnenfeld|jumper|hijacker|naudet|building [367]|bethlehem steel|millennium hilton|curt weldon|bernie kerik|praimnath|nist\b/i.test(t) },
  { id: "pent", label: "Pentagon & Shanksville", test: (t) => /pentagon|shanksville|shanskville|flight 77/i.test(t) },
  { id: "spooks", label: "Disinfo Spooks", test: (t) => /disinfo|spook|richard gage|\bgage\b|fetzer|chandler|eisenberg|tarpley|david hughes|ashton forbes|jonathan cole|blue bacon|energy vampire|nose out|debunk/i.test(t) },
  { id: "occult", label: "Occult & Predictive Programming", test: (t) => /occult|predictive programming|simpsons|back to the future|pink panther|trackdown|they live|matrix|blue beam|end of the world/i.test(t) },
  { id: "war", label: "War, Politics & Elections", test: (t) => /\biran\b|\bwar\b|wars\b|trump|election|senator|congressman|presidential|tucker carlson|wmd|bush|great reset|7\/7|space warfare|biometric|visa/i.test(t) },
  { id: "health", label: "Health & Medicine", test: (t) => /hiv|aids|pcr|kary mullis|covid|koch|german new medicine|\bgnm\b|hamer|cancer|virus|epidemic|kaufman/i.test(t) },
  { id: "cooper", label: "Bill Cooper", test: (t) => /bill cooper|hour of the time|silent weapons/i.test(t) },
  { id: "sci", label: "Science & Free Energy", test: (t) => /laithwaite|hutchison|free energy|cold fusion|tesla|antigravity|physics/i.test(t) },
  { id: "ufo", label: "UFOs & Aliens", test: (t) => /ufo|alien|extraterrestrial/i.test(t) },
  { id: "censor", label: "Censorship & Platforms", test: (t) => /censor|reinstated|alternative platforms|muting|hate speech|silent protest/i.test(t) },
  { id: "live", label: "Livestreams & Trailers", test: (t) => /livestream|trailer/i.test(t) },
  { id: "docs", label: "Documentaries & Interviews", test: (t) => /documentary|mockumentary|interview|episode|radio show|testimony|broadcast|lectures/i.test(t) },
];
const TRUTH_VIDEOS = JSON.parse(readFileSync(join(__dirname, "youtube-mestruth-videos.json"), "utf8"));
SECTIONS.push({
  id: "truthYoutube",
  thumbAlt: true,
  title: "MES Truth YouTube: All Videos",
  compactList: true,
  sortable: true,
  big: true,
  filter: [...TRUTH_CATEGORIES, { id: "other", label: "Everything else" }],
  filterPlaceholder: `Search all ${TRUTH_VIDEOS.length.toLocaleString("en-US")} videos\u2026`,
  items: [
    { href: "https://www.youtube.com/@mestruth/videos", title: "@mestruth on YouTube (all videos)", standalone: true },
    ...TRUTH_VIDEOS.map((v, i) => {
      const cats = TRUTH_CATEGORIES.filter((c) => c.test(v.title)).map((c) => c.id);
      const yt = `https://www.youtube.com/watch?v=${v.id}`;
      return {
        href: yt,
        links: [{ label: "YouTube", href: yt }],
        title: v.title,
        image: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
        yt: v.id,
        listThumb: true,
        meta: `${fmtDuration(v.dur)} \u00b7 ${fmtViews(v.views)}`,
        sortKeys: { i, v: v.views, d: v.dur },
        cats: (cats.length ? cats : ["other"]).join(" "),
      };
    }),
  ],
});
const TRUTH_TOPUP_CATS = catSpec(TRUTH_CATEGORIES);
checkCats(SECTIONS.find((s) => s.id === "truthYoutube").items.filter((i) => !i.standalone), TRUTH_TOPUP_CATS);
const TRUTH_TOPUP_HTML = topupScripts({
  section: "truthYoutube", source: "yt", ch: "mestruth", noun: "video", nouns: "videos", count: TRUTH_VIDEOS.length,
  known: TRUTH_VIDEOS.slice(0, 60).map((v) => v.id), cats: TRUTH_TOPUP_CATS,
  skip: { re: "^(?:MES Livestream \\d|MES Math Q\\/A \\d)", fl: "i" },
});

// ---------------------------------------------------------------------------
// mes.fm/djw-youtube: the unlisted DJW playlist (djw-youtube-videos.json, playlist order), same markup as mes.fm/youtube-mestruth, own topics.
// ---------------------------------------------------------------------------
const DJW_CATEGORIES = [
  { id: "wood", label: "Dr. Judy Wood", test: (t) => /judy wood|\bdjw\b|wdttg|where did the towers go|new horizons/i.test(t) },
  { id: "erin", label: "Hurricane Erin & Weather", test: (t) => /hurricane|tornado|ball lightning|fujita|weather|magnetic field/i.test(t) },
  { id: "dew", label: "DEW & Dustification", test: (t) => /directed energy|\bdew\b|dustif|toasted|rolled up carpet|evaporated|thermite|spire|tipping top|alka-seltzer|mini-tornado|mystery object|shiny orange|plasma/i.test(t) },
  { id: "spooks", label: "Disinfo Spooks", test: (t) => /disinfo|gage|fetzer|chandler|steven jones|\bjones\b|tarpley|hughes|jonathan cole|coste|clown|ae911/i.test(t) },
  { id: "bg", label: "Bob Greenyer", test: (t) => /greenyer/i.test(t) },
  { id: "jrh", label: "Jackson Rip Holmes", test: (t) => /jackson rip holmes/i.test(t) },
  { id: "pent", label: "Pentagon & Planes", test: (t) => /pentagon|plane|missile|impact flash|mayday|british airways|ntsb|handschuh|fremson/i.test(t) },
  { id: "s911", label: "9/11 Evidence", test: (t) => /9\/11|9 11|911|\bwtc\b|tower|ground zero|sonnenfeld|building 6|millennium hilton|bethlehem steel|bathtub/i.test(t) },
  { id: "sci", label: "Hutchison, Cold Fusion & Science", test: (t) => /hutchison|cold fusion|fleischmann|bearden|tesla|aharonov|scalar|over-unity|gyro|matter wave|laser|hologra|fog image|moon|smarter every day|krivit/i.test(t) },
  { id: "media", label: "Media & Interviews", test: (t) => /tucker|coast to coast|joyce riley|theo chalmers|charlie rose|jon snow|clyde lewis|alex jones|kim hill|pbd|patrick bet|interview|show|livestream|trailer|yeadon|geraldo|senator|perry mason|corriher/i.test(t) },
  { id: "animals", label: "Animals & Everyday", test: (t) => /chicken|chick\b|rooster|falcon|bird|albatross|geese|squirrel|rabbit|cat fishing|flower|pest|chloe|ants?\b|soccer/i.test(t) },
];
const DJW_PL = "PLai3U8-WIK0HdmnNqdqxhSSd5jNSUtvKk";
const DJW_VIDEOS = JSON.parse(readFileSync(join(__dirname, "djw-youtube-videos.json"), "utf8"));
SECTIONS.push({
  id: "djwYoutube",
  thumbAlt: true,
  title: "DJW YouTube Playlist",
  compactList: true,
  sortable: true,
  big: true,
  filter: [...DJW_CATEGORIES, { id: "other", label: "Everything else" }],
  filterPlaceholder: `Search all ${DJW_VIDEOS.length.toLocaleString("en-US")} videos\u2026`,
  items: [
    { href: "https://www.youtube.com/playlist?list=PLai3U8-WIK0HdmnNqdqxhSSd5jNSUtvKk", title: "DJW playlist on YouTube", standalone: true },
    ...DJW_VIDEOS.map((v, i) => {
      const cats = DJW_CATEGORIES.filter((c) => c.test(v.title)).map((c) => c.id);
      const yt = `https://www.youtube.com/watch?v=${v.id}`;
      return {
        href: yt,
        links: [{ label: "YouTube", href: yt }],
        title: v.title,
        image: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
        yt: v.id,
        listThumb: true,
        meta: `${fmtDuration(v.dur)} \u00b7 ${fmtViews(v.views)}`,
        sortKeys: { i, v: v.views, d: v.dur },
        cats: (cats.length ? cats : ["other"]).join(" "),
      };
    }),
  ],
});// Runtime top-up from the playlist itself (api/yt-latest.js?pl=, which reads the playlist page): videos added to the top of the playlist since
// djw-youtube-videos.json was written show first with a "New" badge, plus a "Check for new videos" button. The snapshot: `python3
// update_youtube_lists.py --only=djw --apply`, then this build.
const DJW_TOPUP_CATS = catSpec(DJW_CATEGORIES);
checkCats(SECTIONS.find((s) => s.id === "djwYoutube").items.filter((i) => !i.standalone), DJW_TOPUP_CATS);
const DJW_TOPUP_HTML = topupScripts({
  section: "djwYoutube", source: "yt", pl: DJW_PL, noun: "video", nouns: "videos", count: DJW_VIDEOS.length,
  known: DJW_VIDEOS.slice(0, 40).map((v) => v.id), cats: DJW_TOPUP_CATS,
});

// ---------------------------------------------------------------------------
// mes.fm/columbia-disaster-news: the Columbia news + amateur footage playlist (columbia-news-videos.json, playlist order). Chips by network;
// a video is tested on "title | channel" (the amateur videos' titles don't name a station). No top-up, so no catSpec / checkCats.
// ---------------------------------------------------------------------------
const COLUMBIA_CATEGORIES = [
  { id: "cnn", label: "CNN", test: (t) => /\bCNN\b/i.test(t) },
  { id: "msnbc", label: "MSNBC", test: (t) => /MSNBC/i.test(t) },
  { id: "cbs", label: "CBS", test: (t) => /\bCBS\b|KTVT/i.test(t) },
  { id: "nbc", label: "NBC", test: (t) => /\bNBC\b|Meet The Press/i.test(t) },
  { id: "abc", label: "ABC", test: (t) => /\bABC\b/i.test(t) },
  { id: "fox", label: "Fox News", test: (t) => /\bFox News\b/i.test(t) },
  { id: "cspan", label: "C-SPAN", test: (t) => /C-SPAN/i.test(t) },
  { id: "nasa", label: "NASA TV", test: (t) => /\bNASA[ -](?:TV|Coverage|Landing|Footage)|STS-107 (?:Launch|Rentry|Re-entry) NASA/i.test(t) },
  { id: "local", label: "Local TV", test: (t) => /WFAA|KLTV|WESH|KTVT|Fox 4|Perillo|KLFY|Rochester TV/i.test(t) },
  { id: "tests", label: "Investigation & Tests", test: (t) => /CAIB|impact test|foam strike|debris strike|apache|investigation|analysis/i.test(t) },
];
const COLUMBIA_PL = "PLa5fm1VQVdz4";
const COLUMBIA_VIDEOS = JSON.parse(readFileSync(join(__dirname, "columbia-news-videos.json"), "utf8"));
SECTIONS.push({
  id: "columbiaNews",
  thumbAlt: true,
  title: "Space Shuttle Columbia Disaster: News Coverage and Amateur Footage",
  compactList: true,
  sortable: true,
  big: true,
  filter: [...COLUMBIA_CATEGORIES, { id: "other", label: "Amateur & other" }],
  filterPlaceholder: `Search all ${COLUMBIA_VIDEOS.length.toLocaleString("en-US")} videos\u2026`,
  items: [
    { href: `https://www.youtube.com/playlist?list=${COLUMBIA_PL}`, title: "Playlist on YouTube", standalone: true },
    { href: "/columbia-disaster-footage", title: "Every video in one compilation (with screenshots)", standalone: true },
    { href: "/space-shuttle-columbia", title: "Dr. Judy Wood's exam problem", standalone: true },
    ...COLUMBIA_VIDEOS.map((v, i) => {
      const key = `${v.title} | ${v.ch || ""}`;
      const cats = COLUMBIA_CATEGORIES.filter((c) => c.test(key)).map((c) => c.id);
      const yt = `https://www.youtube.com/watch?v=${v.id}`;
      return {
        href: yt,
        links: [{ label: "YouTube", href: yt }],
        title: v.title,
        image: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
        yt: v.id,
        listThumb: true,
        meta: `${fmtDuration(v.dur)}${v.ch ? ` \u00b7 ${v.ch}` : ""}`,
        sortKeys: { i, v: v.views, d: v.dur },
        cats: (cats.length ? cats : ["other"]).join(" "),
      };
    }),
  ],
});

// ---------------------------------------------------------------------------
// mes.fm/eyesiswatchin: the EyesIsWatchin channel on BitChute (eyesiswatchin-videos.json, newest first). Topics are title tests; a title names
// three or four subjects, so most videos carry several.
// ---------------------------------------------------------------------------
const EYES_CATEGORIES = [
  { id: "health", label: "Health & Vaccines", test: (t) => /p(?:l)?andemic|virus|viral|variant|covid|fogvid|flu\b|h5n1|vaccin|\bvax|airvax|mrna|pcr|hanta|measles|monkeypox|polio|nipah|marburg|malaria|disease x|pharma|pfizer|fda\b|cdc\b|\bwho\b (?:treaty|pandemic|propaganda)|tylenol|cancer|germ theory|terrain|german new medicine|spike protein|bioweapon|contagio|mask mandate|lockdown|fauci|seed oil|raw milk|gut health|exercise|sunlight|sads\b|died suddenly|myocarditis|stroke|coincitis|medical|excess deaths|collapsing|pneumonia|zombie|kraken|pirola|eris\b|arcturus|omicron|medicine|miracle cure|fungal|mosquito|chikungunya|alpha-gal|spars|winter|endemic|isolation|lethal batches|sterilization|genome|nexspike|warp speed|\bmaid\b|lobotomy|pineal|microplastic|mercury|poison|dioxin/i.test(t) },
  { id: "digital", label: "Digital ID & Surveillance", test: (t) => /digital|biometric|surveillance|palantir|social credit|qr code|passport|real id|flock|spyware|smart (?:cit|wall)|smartcit|15 minute|censor|speech|police state|pre-crime|minority report|bill c-63|control grid|beast (?:grid|machine|system)|checkpoint|technocra|techno-police|tiktok|x app|internet|smartdust|smart dust|social media/i.test(t) },
  { id: "tech", label: "AI, 5G & Nanotech", test: (t) => /\bai\b|a\.i|ai's|artificial|robot|neural|transhuman|nano|graphene|crispr|gene edit|genetic|synthetic|5g|6g|emf\b|mind control|mind hack|brain|virtual reality|machine|cyborg|tesla bot|stargate|singularity|darpa|designer babies|cloned|lab grown|wombs|hivemind|slaughterbots|bio-?hack|bioengineer|microchip|elon|musk|cern/i.test(t) },
  { id: "money", label: "Money & Collapse", test: (t) => /cbdc|bank|dollar|fiat|financial|econom|inflation|fedcoin|fednow|brics|crypto|depression|market crash|ubi\b|trillion|great reset|blackrock|rothschild|rockefeller|debt|collapse|famine|food|shortage|supply chain|layoff|culling|wef\b|davos|klaus|schwab|carbon tax|laundering|esg/i.test(t) },
  { id: "war", label: "War & Geopolitics", test: (t) => /\bwars?\b|warfare|ww3|iran|israel|gaza|palestin|zion|syria|ukraine|russia|moscow|china|chinese|venezuela|maduro|hormuz|nuclear|armageddon|militar|regime|terror|nord stream|invasion|epic fury|hasbara|balfour|martial law|civil unrest|riots|revolt|protest|uprising/i.test(t) },
  { id: "psyop", label: "False Flags & Psy-Ops", test: (t) => /false flag|psy[- ]?(?:op|slop)|psyop|propaganda|media|msm\b|mockingbird|silent weapon|scripted|script\b|staged|theat(?:er|re)|spectacle|distraction|predictive programming|mk ultra|project artichoke|trauma|division|divide|deception|cia\b|jfk|9\/11|kirk|shooting|hoax|puppet|shill|honeypot|espionage/i.test(t) },
  { id: "epstein", label: "Epstein & Blackmail", test: (t) => /epstein|ghislaine|wexner|blackmail|diddy|diddler|pedo|trafficking|missing kids|sound of freedom|human safari/i.test(t) },
  { id: "weather", label: "Weather & Climate", test: (t) => /climate|weather|haarp|geo-?engineer|hurricane|earthquake|tectonic|fires?\b|burn|maui|jasper|floods|dew\b|dews\b|directe?d? energy|energy weapon|skies|spraying|sun-dimming|aerosol|cooling|warming|eclipse|cop28|water|drought|grid blackout|blackout|energy/i.test(t) },
  { id: "occult", label: "Occult & Prophecy", test: (t) => /occult|satan|moloch|baal|illuminati|antichrist|prophec|end times|mark of the beast|666|crowley|moonchild|ritual|saturn|ishtar|demonic|biblical|messiah|apocalypse|marina abra|pope|snake eyes|judas|grammys|venom|snake/i.test(t) },
  { id: "ufo", label: "UFOs & Aliens", test: (t) => /ufo|alien|blue beam|high ?jump|tr3b|comet/i.test(t) },
  { id: "politics", label: "Trump & US Politics", test: (t) => /trump|biden|congress|elections?|democra|don’s|don's|fema|border|texas|d\.c\.|gun control|warp speed|charlie kirk|puppet politic/i.test(t) },
  { id: "canada", label: "Canada & UK", test: (t) => /canada|trudeau|trucker|bonnie henry|bill c-63|jasper|north american|lapu lapu|poppy|\buk\b|carbon tax/i.test(t) },
  { id: "depop", label: "Depopulation & NWO", test: (t) => /depopulation|population|birthrate|extinction|extermination|die-off|great dying|nwo|new world order|global (?:govern|communis|technocra|land)|one world|world government|agenda 2030|2030 agenda|ia2030|georgia guidestones|deagle|genocide|great narrative|globalist|great awakening/i.test(t) },
];
const EYES_VIDEOS = JSON.parse(readFileSync(join(__dirname, "eyesiswatchin-videos.json"), "utf8"));
const fmtDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
SECTIONS.push({
  id: "eyesVideos",
  thumbAlt: true,
  title: "EyesIsWatchin: All Podcast Episodes",
  compactList: true,
  sortable: true,
  big: true,
  filter: [...EYES_CATEGORIES, ...(EYES_VIDEOS.some((v) => !EYES_CATEGORIES.some((c) => c.test(v.title))) ? [{ id: "other", label: "Everything else" }] : [])],
  filterPlaceholder: `Search all ${EYES_VIDEOS.length.toLocaleString("en-US")} videos\u2026`,
  items: [
    { href: "https://www.bitchute.com/channel/LzzSQpmQ4HUK/", title: "EyesIsWatchin on BitChute", standalone: true },
    { href: "https://www.bitchute.com/channel/eyesiswatchinclips/", title: "Clips channel", standalone: true },
    { href: "https://rumble.com/user/EyesIsWatchin", title: "Rumble", standalone: true },
    { href: "https://x.com/EyesIsWatchin_", title: "X", standalone: true },
    { href: "https://t.me/EyesIsWatchin", title: "Telegram", standalone: true },
    ...EYES_VIDEOS.map((v, i) => {
      const cats = EYES_CATEGORIES.filter((c) => c.test(v.title)).map((c) => c.id);
      const href = `https://www.bitchute.com/video/${v.id}/`;
      return {
        href,
        links: [{ label: "BitChute", href }],
        title: v.title,
        image: `https://static-3.bitchute.com/live/cover_images/LzzSQpmQ4HUK/${v.id}_640x360.jpg`,
        listThumb: true,
        meta: `${fmtDay(v.date)} \u00b7 ${fmtDuration(v.dur)} \u00b7 ${fmtViews(v.views)}`,
        sortKeys: { i, v: v.views, d: v.dur },
        cats: (cats.length ? cats : ["other"]).join(" "),
      };
    }),
  ],
});

const FILTER_CSS = `/* Search box + category chips (same look as the chips on mes.fm/calculators). */
.ls-filter { margin: 0 0 1em; }
.ls-filter input {
  display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 1.05em;
  padding: 0.65em 0.8em; border: 1px solid #b9c1cc; border-radius: 0.4em; background: #fff; color: #222;
}
.ls-filter input:focus { outline: none; border-color: #277bb6; box-shadow: 0 0 0 2px rgba(39, 123, 182, 0.22); }
.ls-chips { display: flex; flex-wrap: wrap; gap: 0.45em; margin-top: 0.7em; }
.ls-chips button {
  font: inherit; font-size: 0.85em; cursor: pointer; padding: 0.4em 0.9em; border-radius: 1.2em;
  border: 1px solid #c3c9d2; background: #fff; color: #444;
}
.ls-chips button:hover { border-color: #277bb6; color: #277bb6; }
.ls-chips button[aria-pressed="true"] { background: #277bb6; border-color: #277bb6; color: #fff; }
.ls-empty { color: #6a7280; font-style: italic; padding: 0.5em 0 1em; }
.ls-sort { display: inline-block; margin-top: 0.8em; font-size: 0.9em; color: #556; }
.ls-sort select { font: inherit; margin-left: 0.4em; padding: 0.3em 0.5em; border: 1px solid #b9c1cc; border-radius: 0.4em; background: #fff; color: #222; }
.link-card-meta { display: block; font-size: 0.8em; color: #6a7280; }
.list-meta { color: #6a7280; font-size: 0.9em; }
/* long lists (hundreds of videos): let the browser skip painting off-screen cards */
.ls-big .link-card { content-visibility: auto; contain-intrinsic-size: auto 250px; }
.ls-big .list-row { content-visibility: auto; contain-intrinsic-size: auto 64px; }
body.dark-mode .ls-sort { color: #aab; } body.dark-mode .ls-sort select { background: #2a2a2a; color: #eee; border-color: #555; }
body.dark-mode .link-card-meta, body.dark-mode .list-meta { color: #9aa3b2; }
/* a bare [hidden] loses to .link-card { display: flex } etc. */
[data-cats][hidden], .ls-empty[hidden], .ls-filter[hidden] { display: none !important; }

body.dark-mode .ls-filter input { background: #2a2a2a; color: #eee; border-color: #555; }
body.dark-mode .ls-chips button { background: #2a2a2a; color: #ddd; border-color: #555; }
body.dark-mode .ls-chips button:hover { border-color: #6cb6f5; color: #6cb6f5; }
body.dark-mode .ls-chips button[aria-pressed="true"] { background: #6cb6f5; border-color: #6cb6f5; color: #111; }
body.dark-mode .ls-empty { color: #aaa; }
`;

// Client script for the filter (see buildFilter()); String.raw so the regex backslashes survive.
const FILTER_JS = String.raw`  // Search + category filter (see buildFilter()). Applies to every pane that carries data-cats
  // (Grid, List and Trailers) so the choice survives switching tabs; the chip counts show how many
  // items each chip would give in the pane that is showing. Stats items carry their Q/A's cats
  // too, so the chips filter that tab as well. #<category> in the URL preselects a chip; Esc clears.
  function wireFilter(id) {
    var box = document.getElementById(id + 'Filter');
    var input = document.getElementById(id + 'Search');
    var chips = document.getElementById(id + 'Chips');
    var empty = document.getElementById(id + 'Empty');
    if (!box || !input || !chips) return;
    var panes = ['All', 'Grid', 'List', 'Trailers', 'Stats'].map(function (s) { return document.getElementById(id + s); }).filter(Boolean);
    var cat = 'all';

    function items(pane) { return Array.prototype.slice.call(pane.querySelectorAll('[data-cats]')); }
    function titleOf(el) {
      var t = el.querySelector('.link-card-title, h3');
      return (t ? t.textContent : el.textContent).toLowerCase();
    }
    function inCat(el, c) { return c === 'all' || (' ' + el.getAttribute('data-cats') + ' ').indexOf(' ' + c + ' ') !== -1; }
    function activePane() {
      return panes.filter(function (p) { return !p.classList.contains('view-hidden'); })[0] || null;
    }

    function apply() {
      var words = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
      panes.forEach(function (pane) {
        items(pane).forEach(function (el) {
          var title = titleOf(el) + ' ' + (el.getAttribute('data-s') || '').toLowerCase();
          el.hidden = !(inCat(el, cat) && words.every(function (w) { return title.indexOf(w) !== -1; }));
        });
      });
      var pane = activePane();
      box.hidden = !pane;
      if (!pane) { if (empty) empty.hidden = true; return; }
      var els = items(pane);
      Array.prototype.forEach.call(chips.querySelectorAll('button'), function (b) {
        var c = b.getAttribute('data-c');
        var n = els.filter(function (el) { return inCat(el, c); }).length;
        b.textContent = b.getAttribute('data-label') + ' (' + n + ')';
        b.setAttribute('aria-pressed', c === cat ? 'true' : 'false');
      });
      if (empty) empty.hidden = els.some(function (el) { return !el.hidden; });
    }

    // Sort (only when the section has the Sort select): reorders the cards / rows of every pane by their data-i / data-v / data-d.
    var sortSel = document.getElementById(id + 'Sort');
    function num(el, k) { return +el.getAttribute(k) || 0; }
    var SORTS = {
      'new': function (a, b) { return num(a, 'data-i') - num(b, 'data-i'); },
      old: function (a, b) { return num(b, 'data-i') - num(a, 'data-i'); },
      views: function (a, b) { return num(b, 'data-v') - num(a, 'data-v') || num(a, 'data-i') - num(b, 'data-i'); },
      'long': function (a, b) { return num(b, 'data-d') - num(a, 'data-d') || num(a, 'data-i') - num(b, 'data-i'); },
      'short': function (a, b) { return num(a, 'data-d') - num(b, 'data-d') || num(a, 'data-i') - num(b, 'data-i'); },
      az: function (a, b) { var x = titleOf(a), y = titleOf(b); return x < y ? -1 : x > y ? 1 : 0; }
    };
    function reorder() {
      if (!sortSel) return;
      panes.forEach(function (pane) {
        var els = items(pane); if (!els.length || !els[0].hasAttribute('data-i')) return;
        var parent = els[0].parentNode;
        els.sort(SORTS[sortSel.value] || SORTS['new']).forEach(function (el) { parent.appendChild(el); });
      });
    }
    if (sortSel) sortSel.addEventListener('change', reorder);
    function setCat(c) { cat = c; apply(); }
    input.addEventListener('input', apply);
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) setCat(b.getAttribute('data-c'));
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { input.value = ''; setCat('all'); }
    });
    // Tab switches (wireViewToggle above runs first): re-count for the newly showing pane.
    Array.prototype.forEach.call(document.querySelectorAll('[id="' + id + '"] .view-toggle-btn'), function (b) {
      b.addEventListener('click', function () { setTimeout(apply, 0); });
    });
    // #<category> preselects a chip, on load and when the hash changes (e.g. a link to
    // /livestreams#hutchison clicked while already on this page).
    function fromHash() {
      var h = (location.hash || '').slice(1);
      if (h && chips.querySelector('button[data-c="' + h + '"]')) cat = h;
    }
    window.addEventListener('hashchange', function () { fromHash(); apply(); });
    fromHash();
    apply();
  }
`;

// ---------------------------------------------------------------------------
// Scraping: og:image / "Watch on: ..." row per item, with a committed cache.
// ---------------------------------------------------------------------------

function loadMetaCache() {
  if (!existsSync(META_CACHE_PATH)) return {};
  try {
    return JSON.parse(readFileSync(META_CACHE_PATH, "utf8"));
  } catch {
    return {};
  }
}

function saveMetaCache(cache) {
  const sorted = Object.fromEntries(Object.keys(cache).sort().map((k) => [k, cache[k]]));
  writeFileSync(META_CACHE_PATH, JSON.stringify(sorted, null, 2) + "\n", "utf8");
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&rsquo;/g, "’")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

// Backreference-matched quotes (not a naive ["'] class) so a content value
// containing the *other* quote character doesn't truncate the match.
function readMetaTag(html, prop) {
  const p = prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = html.match(new RegExp(`<meta[^>]+property=(["'])${p}\\1[^>]*\\bcontent=(["'])([\\s\\S]*?)\\2`, "i"));
  return m ? decodeEntities(m[3]).trim() : "";
}

// Pull every {label, href} pair out of a page's own `<li>Watch on: <a...>3Speak</a>
// &middot; <a...>YouTube</a> ...</li>` source-list row. Only mes.fm-hosted
// mirror pages have this markup -- a raw YouTube playlist page will simply
// yield [] here, which is expected.
function readWatchOnLinks(html) {
  const m = html.match(/<(li|p)>\s*Watch on:([\s\S]*?)<\/\1>/i);
  if (!m) return [];
  const linkRe = /<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/g;
  const links = [];
  let lm;
  while ((lm = linkRe.exec(m[2]))) {
    links.push({ label: decodeEntities(lm[2]).trim(), href: lm[1] });
  }
  return links;
}

// Some mes.fm mirror pages (e.g. math-qa-71-stats, a plain stats-screen
// post with no "Watch on:" video row at all) instead carry a source link
// per line: `<li>Hive: <a href="...">...</a></li>`, `<li>Telegram:
// <a href="...">...</a></li>`. Pulled out generically here; callers filter
// to whichever labels they care about.
function readNamedLinks(html) {
  // "<li>Label: <a href>..</a></li>"; a row may also carry more links of the
  // same kind joined by "&middot;" (labelled "Telegram 2", ...) and trailing
  // plain text such as "(a reply to ...)", which is ignored.
  const re = /<li>\s*([A-Za-z ]+):\s*(<a\s+href="[^"]+"[^>]*>[^<]*<\/a>(?:\s*(?:&middot;|·)\s*<a\s+href="[^"]+"[^>]*>[^<]*<\/a>)*)/g;
  const links = [];
  let m;
  while ((m = re.exec(html))) {
    const label = m[1].trim();
    if (/^watch on$/i.test(label)) continue; // the video row, read by readWatchOnLinks()
    const hrefs = [...m[2].matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
    hrefs.forEach((href, i) => links.push({ label: i ? `${label} ${i + 1}` : label, href }));
  }
  return links;
}

// peakd.com is a client-rendered SPA -- a plain fetch() only gets its
// server-rendered <head> (og:image etc.), never the article body, so
// readWatchOnLinks() above always finds nothing there. The real per-video
// platform links still exist, in the underlying Hive post's raw markdown
// (e.g. "[Watch on 3Speak](url) - [YouTube](url) - [Odysee](url) - ..."),
// fetched straight from the Hive blockchain instead of peakd's own HTML.
const PEAKD_URL_RE = /^https:\/\/peakd\.com\/(?:[^/]+\/)?@([^/]+)\/([^/?#]+)/;

// Known video platforms -- used both to sort a List View row's links into
// this canonical order and, below, to filter a Hive post's raw "Watch on"
// markdown line down to just these (dropping trailing "[PDF notes]"/
// "[Playlist]"/"[MES Links]" entries on the same line).
const PLATFORM_ORDER = ["3Speak", "YouTube", "Telegram", "BitChute", "Odysee", "Rumble"];

async function hiveCall(method, params) {
  const res = await fetch("https://api.hive.blog", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
  });
  if (!res.ok) throw new Error(`Hive API request failed: HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`Hive API error: ${JSON.stringify(data.error)}`);
  return data.result;
}

// Matches "[Watch on 3Speak](url) - [YouTube](url) - [Odysee](url) - ..."
// (MES's standard markdown watch-links line). The label of the first link
// carries a "Watch on " prefix; every [label](url) pair in the next 900
// characters is a candidate, filtered down to only the known video
// platforms so trailing "[PDF notes]"/"[Playlist]"/"[MES Links]" entries on
// the same line are dropped. A fixed (not paragraph-bounded) window: the
// full line with every platform plus the PDF/playlist/MES-links extras can
// run past 700 characters, and anchoring the end to the paragraph's "\n\n"
// with a *lazy* quantifier made the whole match fail outright whenever that
// boundary sat beyond the capped length (no shorter position satisfies it,
// so the lazy expansion just runs out and backtracks to no match).
function readWatchOnLinksMarkdown(markdown) {
  const m = markdown.match(/\[Watch on ([^\]]+)\]\(([^)]+)\)([\s\S]{0,900})/i);
  if (!m) return [];
  const links = [{ label: m[1].trim(), href: m[2] }];
  const restRe = /\[([^\]]+)\]\(([^)]+)\)/g;
  let rm;
  while ((rm = restRe.exec(m[3]))) {
    links.push({ label: rm[1].trim(), href: rm[2] });
  }
  return links.filter((l) => PLATFORM_ORDER.includes(l.label));
}

async function fetchPeakdWatchLinks(url) {
  const m = url.match(PEAKD_URL_RE);
  if (!m) return [];
  const [, author, permlink] = m;
  const post = await hiveCall("bridge.get_post", { author, permlink });
  if (!post || !post.body) return [];
  return readWatchOnLinksMarkdown(post.body);
}

async function fetchLinkMeta(url) {
  const res = await fetch(url, { headers: { "User-Agent": "mes.fm-build/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const watchLinks = PEAKD_URL_RE.test(url) ? await fetchPeakdWatchLinks(url) : readWatchOnLinks(html);
  return {
    image: readMetaTag(html, "og:image"),
    watchLinks,
    namedLinks: readNamedLinks(html),
  };
}

async function resolveAllMeta(sections, concurrency = 8) {
  const cache = loadMetaCache();
  const urls = sections.flatMap((s) =>
    s.items.filter((i) => !i.image).map((i) => i.href).concat((s.extraViews || []).flatMap((v) => v.items.map((i) => i.href)))
  );
  let i = 0;
  async function worker() {
    while (i < urls.length) {
      const url = urls[i++];
      try {
        cache[url] = await fetchLinkMeta(url);
        console.log(`  meta ok:   ${url}`);
      } catch (err) {
        console.warn(`  meta FAIL: ${url} (${err.message}) — using cached value`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  saveMetaCache(cache);
  return cache;
}

// Only these platforms, in this order -- anything else scraped (e.g.
// math-qa-70-lorentz-force's own "Watch on:" row also lists Twitch) is
// dropped rather than tacked on at the end.
function sortWatchLinks(links) {
  return PLATFORM_ORDER.map((label) => links.find((l) => l.label === label)).filter(Boolean);
}

function cssSafeUrl(url) {
  return String(url).split("'").join("%27");
}

// Lazy-load remote thumbnails (mirrors optimize_pagespeed.py's transform_images
// lazy-loading pass, part 5, applied to the whole generated page here so a
// rebuild doesn't silently undo it): every <img> whose src is a non-mes.fm
// http(s) URL gets loading="lazy", except the first "real" (non-data:) image
// on the page, which stays eager so it doesn't delay LCP.
const IMG_TAG_RE = /<img\b[^>]*?\/?>/gi;

function imgAttr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"));
  return m ? m[1] : null;
}

function addImageLazyLoading(html) {
  const imgs = [...html.matchAll(IMG_TAG_RE)];
  if (imgs.length === 0) return html;

  let firstReal = -1;
  for (let idx = 0; idx < imgs.length; idx++) {
    const s = imgAttr(imgs[idx][0], "src");
    if (s && !s.trim().startsWith("data:")) {
      firstReal = idx;
      break;
    }
  }

  let out = "";
  let last = 0;
  imgs.forEach((m, idx) => {
    const tag = m[0];
    let newTag = tag;
    const src = imgAttr(tag, "src");
    if (
      src &&
      idx !== firstReal &&
      /^https?:\/\//i.test(src.trim()) &&
      !src.includes("mes.fm") &&
      !/\bloading\s*=/i.test(tag)
    ) {
      newTag = tag.replace(/^<img\b/i, '<img loading="lazy"');
    }
    out += html.slice(last, m.index) + newTag;
    last = m.index + tag.length;
  });
  out += html.slice(last);
  return out;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Notes link first, then every scraped platform link (sorted), falling back
// to the item's own hand-curated playlistHref as its "YouTube" entry only
// when the scrape didn't already turn up a YouTube link of its own.
// Notes link first, then every real per-video platform link the item's own
// Hive post actually has (scraped by fetchLinkMeta -- from the page's own
// "Watch on:" HTML row for a mes.fm mirror, or from the underlying Hive
// post's raw markdown for a peakd article). No more falling back to a
// hand-curated playlist link mislabeled as "YouTube" -- if the post has no
// watch-on row, the List View row just shows Notes alone.
function buildLinksForItem(item, meta) {
  if (item.links) return item.links;
  const m = meta[item.href] || {};
  const sorted = sortWatchLinks(m.watchLinks || []);
  // An item whose own link is a YouTube video (a livestream not mirrored to
  // mes.fm yet) is labeled "YouTube", not "Notes".
  const primaryLabel = /^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//.test(item.href) ? "YouTube" : "Notes";
  return [{ label: primaryLabel, href: item.href }, ...sorted, ...(item.extraLinks || [])];
}

// For extraViews items (see e.g. MES Math Q/A Livestreams' "Stats" view):
// these are always mes.fm-hosted pages, so the item's own link is labeled
// "MES" rather than "Notes", followed by whichever of its own named source
// links (readNamedLinks -- "Hive:"/"Telegram:" list items, not a "Watch
// on:" row) match this fixed label set, in this fixed order.
const EXTRA_VIEW_LINK_ORDER = ["Hive", "Telegram"];
function buildExtraViewLinksForItem(item, meta) {
  const m = meta[item.href] || {};
  const named = EXTRA_VIEW_LINK_ORDER.map((label) => (m.namedLinks || []).find((l) => l.label === label)).filter(
    Boolean
  );
  return [{ label: "MES", href: item.href }, ...named];
}

// Extra text the search box also matches (data-s): for an item that is a mes.fm mirror page, its meta description plus the opening of its article, read from the
// page already on disk (items without a local page, e.g. YouTube-only videos, are searched by title only).
function localDesc(href) {
  const m = /^https:\/\/mes\.fm\/([^/?#]+)\/?$/.exec(href || "");
  if (!m) return "";
  const file = join(__dirname, "..", m[1], "index.html");
  if (!existsSync(file)) return "";
  const html = readFileSync(file, "utf8");
  const md = /<meta name="description" content="([^"]*)"/.exec(html);
  const art = /<article[\s\S]*?<\/article>/.exec(html);
  const body = art ? art[0].replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ") : "";
  return decodeEntities(((md ? md[1] : "") + " " + body).replace(/\s+/g, " ").trim()).slice(0, 700);
}

function sortAttrs(item) {
  const k = item.sortKeys;
  const srch = item.desc ? ` data-s="${escapeHtml(item.desc)}"` : "";
  return k ? ` data-i="${k.i}" data-v="${k.v}" data-d="${k.d}"${srch}` : srch;
}

function buildCard(item, meta) {
  const m = meta[item.href] || {};
  const image = item.image || m.image;
  const thumbStyle = image ? ` style="background-image:url('${cssSafeUrl(escapeHtml(image))}')"` : "";
  const catsAttr = item.cats !== undefined ? ` data-cats="${escapeHtml(item.cats)}"` : "";
  const external = item.image && /^https?:\/\/(?:www\.)?(?:youtube\.com|peakd\.com)\//.test(item.href);
  const lp = item.lp ? lpAttrs(lpMap(buildLinksForItem(item, meta)), item.href) : "";
  return `<a class="link-card${lp ? " lp-a" : ""}"${catsAttr}${sortAttrs(item)}${lp} href="${escapeHtml(item.href)}"${external ? ' target="_blank" rel="noopener"' : ""}>
      <span class="link-card-thumb"${thumbStyle}${item.yt ? ` data-yt="${escapeHtml(item.yt)}"` : ""}></span>
      <span class="link-card-body">
        ${item.tag ? `<span class="link-card-tag link-card-tag--${escapeHtml(item.tag.toLowerCase())}">${escapeHtml(item.tag)}</span>` : ""}<span class="link-card-title">${escapeHtml(item.title)}</span>
        ${item.meta ? `<span class="link-card-meta">${escapeHtml(item.meta)}</span>` : `<span class="link-card-readmore">${lp ? lpCaption(item.href) : "View &rarr;"}</span>`}
      </span>
    </a>`;
}

function buildRow(item, meta, linksBuilder) {
  const m = meta[item.href] || {};
  const links = (linksBuilder || buildLinksForItem)(item, meta);
  const linksHtml = links
    .map((l) => `<a href="${escapeHtml(l.href)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`)
    .join(" - ");
  const rowImage = item.image || m.image;
  // alt="" by default: the row's <h3> right above already says the title, so a screen reader would hear it twice.
  const imgHtml = rowImage && item.listThumb !== false ? `<img class="list-thumb" src="${escapeHtml(rowImage)}"${item.yt ? ` data-yt="${escapeHtml(item.yt)}"` : ""} alt="${item.thumbAlt ? escapeHtml(item.title) : ""}">` : "";
  const catsAttr = item.cats !== undefined ? ` data-cats="${escapeHtml(item.cats)}"` : "";
  // A link-pref item's title links where its Grid View card goes (and follows the "Open in:" switch).
  const lp = item.lp ? lpAttrs(lpMap(links), item.href) : "";
  const titleHtml = lp
    ? `<a class="lp-a" href="${escapeHtml(item.href)}"${lp}>${escapeHtml(item.title)}${lpIcon(lpSite(item.href))}</a>`
    : escapeHtml(item.title);
  return `<div class="list-row"${catsAttr}${sortAttrs(item)}>
      <h3>${titleHtml}</h3>
      <p>${linksHtml}${item.meta ? ` <span class="list-meta">&middot; ${escapeHtml(item.meta)}</span>` : ""}</p>
      ${imgHtml}
    </div>`;
}

// The "All" tab (same as mes.fm/livestreams'): the section's items and its extraViews in one grid, newest
// number first, and per number the Q/A, then its stats. Each card gets a small tag saying which it is. An
// item with no number in its title takes the number of the item before it in its own list.
function allItems(section) {
  const lists = [[section.allTag || "Q/A", section.items.filter((i) => !i.standalone)], ...(section.extraViews || []).map((v) => [v.label, v.items])];
  const keyed = [];
  lists.forEach(([tag, items], li) => {
    let carried = 0;
    items.forEach((item, i) => {
      const m = item.title.match(/^(\d+):/);
      if (m) carried = Number(m[1]);
      keyed.push({ item: { ...item, tag }, key: carried, li, i });
    });
  });
  return keyed.sort((a, b) => b.key - a.key || a.li - b.li || a.i - b.i).map((k) => k.item);
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Renders one section's heading row + Grid View (default) / List View toggle,
// plus any extraViews (see e.g. MES Math Q/A Livestreams' "Stats" view) as
// further toggle buttons/panes. All views are pre-rendered at build time;
// the client-side script just shows/hides whichever one is active (see the
// view-toggle script at the bottom of buildPage). Items flagged `standalone`
// (a whole-channel/whole-playlist link, not a single video/article) are
// pulled out of the grid/list entirely and rendered as a plain link line
// above the view-toggle buttons instead. extraViews items never appear in
// Grid/List at all -- they exist only in their own pane.
//
// Each section now renders on its own page (see PAGES), so the collapsible
// <h2> heading is dropped (the page's own <h1> already names it). A section
// flagged `single` (one video/article only) skips the Grid/List toggle
// entirely and renders just the List View row as a featured item.
// Search box + category chips above the view tabs. Counts here are for the Grid/List view (the client
// script recomputes them per showing tab).
function buildFilter(section, meta) {
  const count = (id) => section.items.filter((i) => i.cats !== undefined && (id === "all" || i.cats.split(" ").includes(id))).length;
  const chips = [{ id: "all", label: "All" }, ...section.filter]
    .map((c) => `<button type="button" data-c="${c.id}" data-label="${escapeHtml(c.label)}" aria-pressed="${c.id === "all"}">${escapeHtml(c.label)} (${count(c.id)})</button>`)
    .join("");
  return `<div class="ls-filter" id="${section.id}Filter">
      <input type="search" id="${section.id}Search" placeholder="${escapeHtml(section.filterPlaceholder || "Search\u2026")}" aria-label="Search" autocomplete="off">
      ${section.linkPref ? '<div class="lp-row">' : ""}<div class="ls-chips" id="${section.id}Chips">${chips}</div>${section.linkPref ? `
      ${lpSwitch(section.items.filter((i) => i.lp).map((i) => lpMap(buildLinksForItem(i, meta))))}</div>` : ""}${section.sortable ? `
      <label class="ls-sort">Sort by <select id="${section.id}Sort" aria-label="Sort"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="views">Most viewed</option><option value="long">Longest</option><option value="short">Shortest</option><option value="az">A to Z</option></select></label>` : ""}
    </div>
    <p class="ls-empty" id="${section.id}Empty" hidden>Nothing matches. Try fewer words or a different filter.</p>`;
}

function buildSection(section, meta) {
  const standaloneItems = section.items.filter((item) => item.standalone);
  const cardItems = section.items.filter((item) => !item.standalone);
  // "Open in:" switch for the other sections too (vector functions, vectors, ...): when most items have links on several
  // sites (Hive notes, YouTube, 3Speak, Rumble ...), like the 911 / hutchison hubs (lpWanted). math-qa sets linkPref itself;
  // single-item sections (spherical harmonics) have no Grid View, so no switch.
  let lpSoloHtml = "";
  if (!section.linkPref && !section.single) {
    const lpMaps = cardItems.map((i) => lpMap(buildLinksForItem(i, meta)));
    if (lpWanted(lpMaps, 0.3)) {   // 0.3: vectors (4 of 12) and sequences (7 of 19) have the videos on only some items
      section.linkPref = true;
      cardItems.forEach((i) => { i.lp = true; });
      if (!section.filter) lpSoloHtml = lpSolo(lpSwitch(lpMaps, { min: 1 }));
    }
  }
  const standaloneHtml = standaloneItems
    .map((item) => `<p class="section-standalone-link"><a href="${escapeHtml(item.href)}">&#9654;&#65039; ${escapeHtml(item.title)}</a></p>`)
    .join("\n  ");
  const cards = cardItems.map((item) => buildCard(item, meta)).join("\n    ");
  const rows = cardItems.map((item) => buildRow(section.thumbAlt ? { ...item, thumbAlt: true } : item, meta)).join("\n    ");
  const listViewClass = section.compactList ? "list-view list-view--compact" : "list-view";

  const extraViews = section.extraViews || [];
  const extraButtons = extraViews
    .map((view) => `<button type="button" class="view-toggle-btn" id="${section.id}${capitalize(view.id)}Btn">${escapeHtml(view.label)}</button>`)
    .join("\n      ");
  const extraPanes = extraViews
    .map((view) => {
      const extraRows = view.items.map((item) => buildRow(item, meta, buildExtraViewLinksForItem)).join("\n    ");
      return `<div class="list-view list-view--compact view-hidden" id="${section.id}${capitalize(view.id)}">
    ${extraRows}
    </div>`;
    })
    .join("\n");
  const allPane = section.allView
    ? `<div class="card-grid view-hidden" id="${section.id}All">
    ${allItems(section).map((item) => buildCard(item, meta)).join("\n    ")}
    </div>`
    : "";

  if (section.single) {
    return `<div class="list-container">
  <div id="${section.id}" class="section-body">
  ${standaloneHtml}
    <div class="list-view list-view--single" id="${section.id}List">
    ${rows}
    </div>
  </div>
</div>`;
  }

  return `<div class="list-container">
  <div id="${section.id}" class="section-body${section.big ? " ls-big" : ""}">
  ${standaloneHtml}${section.filter ? `\n    ${buildFilter(section, meta)}` : lpSoloHtml ? `\n    ${lpSoloHtml}` : ""}
    <div class="view-toggle">
      <button type="button" class="view-toggle-btn active" id="${section.id}GridBtn">Grid View</button>
      <button type="button" class="view-toggle-btn" id="${section.id}ListBtn">List View</button>
      ${extraButtons}${section.allView ? `\n      <button type="button" class="view-toggle-btn" id="${section.id}AllBtn">All</button>` : ""}
    </div>
    <div class="card-grid" id="${section.id}Grid">
    ${cards}
    </div>
    <div class="${listViewClass} view-hidden" id="${section.id}List">
    ${rows}
    </div>
${extraPanes}${section.allView ? `\n${allPane}` : ""}
  </div>
</div>`;
}

// Icon tile for the hub page: text-free thumbnail + real overlaid label,
// same .icon-grid markup/CSS as mes.fm's homepage.
function buildTile(page) {
  return `<a class="icon-grid__link icon-grid__link--labeled" href="${page.href || `/${page.slug}`}"><span class="icon-grid__thumb" style="background-image:url('/img/${page.icon || page.slug}-icon.jpg${page.iconVersion ? `?v=${page.iconVersion}` : ""}')"></span><span class="icon-grid__label">${escapeHtml(page.tileLabel)}</span></a>`;
}

// "Calculators & Tools" strip under the hub's tiles: small square logos with a label (the tile-only PAGES entries).
function buildToolLink(page) {
  return `<a class="tool-grid__link" href="${page.href}"><img src="/img/${page.logo}" alt="" width="96" height="96" loading="lazy"><span>${escapeHtml(page.tileLabel)}</span></a>`;
}

// page: the hub ({ hub: true, slug: "math" }) or one entry of PAGES.
function buildPage(meta, page) {
  const isHub = !!page.hub;
  const sections = isHub ? [] : SECTIONS.filter((s) => s.id === page.sectionId);
  const sectionsHtml = isHub
    ? `<div class="icon-grid">\n${PAGES.filter((p) => !p.tileOnly && !p.noTile).map(buildTile).join("\n")}\n</div>\n<h2 class="tool-heading">Calculators &amp; Tools</h2>\n<div class="tool-grid">\n${PAGES.filter((p) => p.tileOnly).map(buildToolLink).join("\n")}\n</div>\n<p class="hub-more">More from MES: <a href="/science">MES Science</a> &ndash; videos, posts, tutorials and physics</p>`
    : sections.map((s) => buildSection(s, meta)).join("\n\n");
  const hasFilter = sections.some((s) => s.filter);
  const hasLinkPref = sections.some((s) => s.linkPref);
  const filterWiring = sections
    .filter((s) => s.filter)
    .map((s) => `  wireFilter('${s.id}');`)
    .join("\n");
  const viewToggleWiring = sections
    .filter((s) => !s.single)
    .map((s) => {
      const extraIds = (s.extraViews || []).map((v) => capitalize(v.id)).concat(s.allView ? ["All"] : []);
      return `      wireViewToggle('${s.id}', ${JSON.stringify(extraIds)});`;
    })
    .join("\n");

  const CANONICAL = `https://mes.fm/${page.slug}`;
  const pageTitle = isHub ? "Math Tutorials" : page.tileLabel;
  const description = isHub ? HUB_DESCRIPTION : page.description;
  const brand = page.brand;
  const ogImage = isHub ? "https://mes.fm/img/logo-big.png" : brand ? brand.ogImage : `https://mes.fm/img/${page.slug}-icon.jpg`;
  const breadcrumbHtml = isHub
    ? ""
    : brand
      ? `<p class="page-breadcrumb">${brand.crumbs.map(([h, l], k) => `<a href="${h}">${k ? "" : "&larr; "}${escapeHtml(l)}</a>`).join(' <span style="color:#888">&middot;</span> ')}</p>\n        `
      : `<p class="page-breadcrumb"><a href="/math">&larr; Math Tutorials</a></p>\n        `;
  // Header / compact bar / favicon: MES Math Tutorials unless the page has its own brand (see PAGES "youtube-mestruth").
  const B = brand
    ? { home: brand.home, logo: brand.logo, name: escapeHtml(brand.name), tagline: escapeHtml(brand.tagline), favicon: `<link rel="icon" href="${brand.favicon}" type="image/png" />`, suffix: brand.titleSuffix }
    : { home: "/math", logo: "https://mes.fm/img/logo-mark.png", name: "MES Math Tutorials", tagline: "Free math tutorials by Math Easy Solutions.", favicon: `<link rel="icon" href="https://mes.fm/img/favicon.ico?v=1.0" type="image/x-icon" />`, suffix: "Math Easy Solutions" };

  return `
<!DOCTYPE html>
<html lang="en">
<!-- Added by HTTrack --><meta http-equiv="content-type" content="text/html;charset=UTF-8" /><!-- /Added by HTTrack -->
<head>
  ${B.favicon}${page.noindex ? '\n  <meta name="robots" content="noindex, nofollow, noimageindex" />' : ""}
  <link rel="canonical" href="${CANONICAL}" />
  <title>${escapeHtml(pageTitle)} | ${B.suffix}</title>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>html, body, div, span, applet, object, iframe, h1, h2, h3, h4, h5, h6, p, blockquote, pre, a, abbr, acronym, address, big, cite, code,del, dfn, em, img,
ins, kbd, q, s, samp, small, strike, strong, sub, tt, var, u, i, center, dl, dt, dd, ol, ul, li, fieldset, form, label, legend, table, caption, tbody,
tfoot, thead, tr, th, td, article, aside, canvas, details, embed, figure, figcaption, footer, header, hgroup, menu, nav, output, ruby, section, summary,
time, mark, audio, video {margin:0;padding:0;border:0;font-size:100%;font-family:Helvetica,Arial,Optima,Sans Pro;vertical-align:baseline;color:#333333;}
sup {margin:0;padding:0;border:0;font-size:100%;font-family:Helvetica,Arial,Optima,Sans Pro;vertical-align:super;color:black;}
b {margin:0;padding:0;border:0;font-size:100%;font-family:Helvetica,Arial,Optima,Sans Pro;vertical-align:baseline;}
/* HTML5 display-role reset for older browsers */
article, aside, details, figcaption, figure, footer, header, hgroup, menu, nav, section {display:block;}
body {background-color:#e2e2e2;line-height:1;}
ol, ul {list-style:none;}
blockquote, q {quotes:none;}
blockquote:before, blockquote:after,
q:before, q:after {content:'';content:none;}
table {border-collapse:collapse;border-spacing:0;}
a {text-decoration:none;}
sub {vertical-align:sub;}
.hide {display:none;}

.shadow {box-shadow:0.2em 0.2em 0.5em #999999;}
.link:hover {color:#346689;text-decoration:underline; cursor:pointer;}

.outer-container {width:68.25em;margin:0 auto;}
.inner-container {padding:1em 2em 1em 2em;overflow:hidden;background-color:white;box-shadow:0 0 1em #BBBBBB;}
.header {position:relative;margin-bottom: 0.7em;}
.logo-image-container {display:table-cell;}
.logo {display:block;}
.logo-text-container {display:table-cell;vertical-align:middle;padding-left:1.5em;}
.calculator-title-link {display: block;}
.calculator-title {margin-bottom:0.3em;font-size:1.8em;}
.tag-line {font-size:1.2em;}

.social-container {position:absolute;right:0;top:0;}
.social-container--bottom {position:absolute;right:0;bottom:0;}
.social {display: table-cell;}
.social__text {display:table-cell;font-size:1.2em;vertical-align:middle;padding-right:0.6em;font-style:italic;color:#277bb6;}
.social__text {display:block;margin-bottom:0.5em;}
.social__logo {float:left;}
.social__logo:not(:last-child) {margin-right:0.5em;}
.social__link {height:2em;width:2em;display:block;}
.social__fb {background: url(/main_img/social-sprites.png) 0 0;}
.social__gplus {background: url(/main_img/social-sprites.png) -2em 0;}
.social__insta {background: url(/main_img/social-sprites.png) -4em 0;}
.social__pin {background: url(/main_img/social-sprites.png) -6em 0;}
.social__twitter {background: url(/main_img/social-sprites.png) -8em 0;}
.social__yt {background: url(/main_img/social-sprites.png) -10em 0;}
.social__patreon {background: url(/main_img/social-sprites.png) -12em 0;}
.social__steemit {background: url(/main_img/social-sprites.png) -14em 0;}
.social__hive {background: url(/main_img/social-sprites.png) -16em 0;}
.social__telegram {background: url(/main_img/social-sprites.png) -18em 0;}
.info-bar-container {display: table-cell;}
.info-bar {display:inline-block;margin-left:-2em;padding-left:1.1em;overflow:hidden;}
.info-bar__item {float:left;}
.info-bar__item__text {display:block;text-align:center;padding:0.7em 1em 0.7em 1em;font-size:0.9em;color:white}
.info-bar__logo-container {display: table-cell;vertical-align: middle;}
.info-bar__logo {display: block; margin-left: 0.8em;}

.outer-page-content {width:45.5em;display:inline-block;}
.page-content {padding:1.2em 2.25em 0 0;}
.color-box {width:1.2em;height:1.2em;display:inline-block;margin-right:0.5em;}
.page-title {display:inline-block;font-size:1.5em;font-weight:400;margin-bottom:0.3em;}
.page-description {line-height:1.3;}
#main-content {margin:1.5em 0;position:relative;}

.side-bar {width:18.75em;float:right;}
.navbar-container {margin:2.1em 0.8em;}
.navbar {margin-bottom:-1em;}
.button--navbar {padding:0.7em 0.2em;font-size:1.2em;margin-bottom:0;color:#277bb6;border:0.125em solid #277bb6;}

.navbar__item:hover {cursor:pointer;}
.navbar__link  {display:block;color:white;padding:0.7em 1em 0.7em 1.4em;}
.navbar__link--first {padding-top:0.8em;}
.navbar__dropdown-item {color:#222222;}
.navbar__dropdown-item:hover {text-decoration:underline;}
.dropdown-symbol {margin-left:1em;color:white;}

.footer {padding:2em;}
.footer__item-container {display:table;width:100%;margin-bottom:1.6em;}
.footer__item {display:table-cell;}
.footer__item--extra-padding {padding-left:2.5em;}
.footer__text {color:white;line-height:1.5;}
.footer__text--title {display:inline-block;margin-bottom:1.6em;font-size:1.3em;font-style:italic;}
.footer__text--extra-info {float:right;}
.footer__text:not(.footer__text--copyright):hover {text-decoration:underline; cursor:pointer;}
.footer__text--black {color:#000;}
.footer__separator {color:white;}
#copyright-year {color:white;}

.active-tab {background-color: #eef0ff;color: #222222;}
.navbar__link:hover:not(.navbar__dropdown-item):not(.active-tab),.info-bar__item__text:hover:not(.active-tab) {background-color: #346689;}

.info-bar,.color-box,.navbar,.footer {background-color:#277bb6;}
.dropdown-symbol--dark {color:#277bb6;}
.button--active {background-color:#277bb6;color:white;}
.navbar__dropdown-container {color: #222222;background-color:#eef0ff;}
.logo {height:88px;width:88px;border-radius:0.35em;}
.tag-line {font-size:1.2em;}
.info-bar__logo-container {display: none;}
/* RESPONSIVE-FIX-INSERTED */
@media (max-width: 768px) {
  .outer-container { width: 100% !important; margin: 0 !important; }
  .outer-page-content { width: 100% !important; display: block !important; }
  .side-bar { width: 100% !important; float: none !important; }
  .page-box { width: auto !important; display: block !important; margin: 0 auto 0.5em auto !important; }
  img { max-width: 100% !important; height: auto !important; }
  table { max-width: 100% !important; }
  .header { position: static !important; }
  .logo-image-container, .logo-text-container, .social-container, .social-container--bottom { display: block !important; position: static !important; width: 100% !important; text-align: center !important; margin: 0 auto 0.5em auto !important; }
  .social-container ul.social, .social__text { display: block !important; margin: 0 auto 0.3em auto !important; }
  .social__logo { display: inline-block !important; float: none !important; }
  .info-bar-container { display: block !important; width: 100% !important; text-align: center !important; }
  .info-bar__logo-container { display: none !important; }
  .info-bar { margin-left: 0 !important; padding-left: 0 !important; display: block !important; }
  .info-bar__item { float: none !important; display: inline-block !important; }
}

/* hamburger nav: reuses the existing #navbar-button/#navbar show/hide
   (already wired up in main.js) -- CSS-only hamburger icon + dropdown
   panel instead of the always-visible sidebar, at every screen width
   (not just mobile), so no page reserves a right-hand column for it */
.inner-container { position: relative !important; }
.header .social-container { display: none !important; }
.side-bar { width: auto !important; float: none !important; }
.navbar-container { margin: 0 !important; box-shadow: none !important; }
.navbar__item--social { display: list-item; padding: 1em 1.6em 1em 1.4em; border-bottom: 1px solid rgba(255,255,255,0.25); }
.navbar__item--social .social-container--navbar { position: static !important; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6em; }
.navbar__item--social .social__text { color: white; margin: 0; }
.navbar__item--social .social { display: flex; flex-wrap: wrap; gap: 0.5em; margin: 0; padding: 0; }
#navbar-button {
  position: absolute !important; top: 16px !important; right: 16px !important; z-index: 20;
  width: 44px; height: 44px; padding: 0; margin: 0 !important;
  background: transparent !important; border: none !important;
  font-size: 0;
}

#navbar-button::before {
  content: ""; display: block; margin: 0 auto;
  width: 26px; height: 4px; background: currentColor; border-radius: 1px;
  box-shadow: 0 7px 0 currentColor, 0 -7px 0 currentColor;
}
#navbar { display: none; }
#navbar.hide {
  display: block; box-sizing: border-box;
  position: absolute; top: 76px; right: 16px; z-index: 19;
  width: 16em; max-width: 90vw; max-height: 75vh; overflow-y: auto;
  scrollbar-gutter: stable;
  box-shadow: 0 0.25em 1em rgba(0,0,0,0.3);
  border-radius: 0.25em;
}
#navbar.hide { display: flex; flex-direction: column; }
.navbar__item--social { order: 999; }
.navbar__item--social .info-bar__logo-container { display: block !important; }

/* Math Tutorials needs more width than the site's default narrowed
   centered column (the calculators.html-style pages cap at 50em once
   their sidebar becomes a hamburger) -- same widening mes.fm/index.html
   itself got (50em -> 75em) so the card grid below has room for 4-5
   columns. */
.outer-container { width: auto !important; max-width: 75em; margin: 0 auto !important; }
.outer-page-content { width: 100% !important; display: block !important; }
.page-content { padding-right: 0 !important; }
@media (max-width: 600px) {
  .footer { padding: 1.25em 0.75em; }
  .footer__item-container { display: block; }
  .footer__item { display: block; margin-bottom: 0.75em; }
  .footer__item--extra-padding { padding-left: 0; }
  .footer__text--extra-info { float: none; display: block; margin-top: 0.5em; }

  .inner-container { padding: 1em 0.75em; }
  .page-content { padding-right: 0; }

  .info-bar__item__text { min-height: 44px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; }
}

/* Page content -- wide topic-card grid with a Grid View / List View toggle
   per section, same architecture as
   mes.fm/vector-functions-problems-plus/build.mjs: up to 5 cards/row in
   Grid View, up to 2 full-thumbnail rows/row in List View on wide screens. */
.wide {
  max-width: 75em;
  margin: 0 auto;
}

.list-container {
  margin: 0 0 1.5em;
}

/* Hub page (mes.fm/math): one icon tile per section, label overlaid as real
   text on a text-free thumbnail -- same look as mes.fm's homepage
   .icon-grid. Fixed 3 columns (6 tiles = 3x2, no orphan row), stepping down
   to 2 then 1 on narrow screens. */
.icon-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1em;
  margin: 1em 0;
}
@media (max-width: 720px) {
  .icon-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 420px) {
  .icon-grid { grid-template-columns: 1fr; }
}
.icon-grid__link { display: block; position: relative; overflow: hidden; border-radius: 4px; }
/* "Calculators & Tools": small square logos under the tiles. */
.tool-heading { font-size: 1.15em; font-weight: 600; margin: 1.4em 0 0.6em; }
.tool-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); gap: 1.1em 0.6em; margin: 0 0 1.2em; }
.tool-grid__link { display: flex; flex-direction: column; align-items: center; gap: 0.35em; text-align: center; text-decoration: none; font-size: 0.92em; line-height: 1.25; }
.tool-grid__link img { width: 96px; height: 96px; border-radius: 20px; }
.tool-grid__link:hover img { transform: scale(1.06); }
.tool-grid__link img { transition: transform 0.15s; }
.tool-grid__link:hover span { text-decoration: underline; }
.tool-grid__link span { color: inherit; }
.hub-more { margin: 0.2em 0 1.2em; font-size: 0.95em; color: #222; }
.hub-more a { color: #1b4f8a; }
body.dark-mode .hub-more { color: #ddd; }
body.dark-mode .hub-more a { color: #8ec5ff; }
.tool-heading { color: #222; }
.tool-grid__link { color: #1b4f8a; }
body.dark-mode .tool-heading { color: #eee; }
body.dark-mode .tool-grid__link { color: #8ec5ff; }
.icon-grid__thumb {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 2;
  background-size: cover;
  background-position: center;
  background-color: #0a1024;
  transition: transform 0.2s ease;
}
.icon-grid__link:hover .icon-grid__thumb { transform: scale(1.03); }
.icon-grid__label {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0;
  padding: 0.7em 0.5em;
  background: rgba(51, 51, 51, 0.85);
  color: #ffffff;
  text-align: center;
  font-size: 1.15em;
  font-weight: bold;
}

.page-breadcrumb {
  margin: 0 0 0.6em;
  font-size: 0.95em;
}
.page-breadcrumb a {
  color: #1a6fb0;
}

/* A section with a single item (no Grid/List toggle): one featured row,
   thumbnail capped like List View's. */
.list-view--single .list-row {
  border-bottom: none;
}

/* Centered like mes.fm/hutchison's own chapter titles (.wide
   .chapter-toggle-header{text-align:center}) -- but, matching that same
   page, only this section-level heading is centered. The standalone
   playlist link, view-toggle buttons, and each item's own title/links
   inside List View stay left-aligned, same as hutchison's per-entry
   markdown headings/link rows -- only the thumbnail image is centered
   there (via margin:auto on .list-thumb, independent of text-align). */
.sub-heading {
  font-size: 1.2em;
  font-weight: bold;
  cursor: pointer;
  margin: 0 0 0.3em;
  text-align: center;
}

.arrow-icon {
  font-size: 20px;
  display: inline-block;
  vertical-align: middle;
  transition: transform 0.3s ease;
}

.hidden {
  display: none;
}

.view-toggle {
  display: flex;
  gap: 0.5em;
  margin: 0.4em 0 0.8em;
}

.view-toggle-btn {
  padding: 5px 10px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.85em;
  background-color: #dddddd;
  color: #000000;
}

.view-toggle-btn.active {
  background-color: #277bb6;
  color: #ffffff;
}

.card-grid {
  display: grid;
  /* Fixed 3 columns (not auto-fit/auto-fill with a minmax upper bound): every
     section's cards are the exact same size regardless of how many items
     that section has -- a 1-item section's card fills 1 of 3 equal columns
     instead of stretching to fill the row. */
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
  margin: 0 0 0.4em;
}

@media (max-width: 900px) {
  .card-grid { grid-template-columns: repeat(2, 1fr); }
}

@media (max-width: 560px) {
  .card-grid { grid-template-columns: 1fr; }
}

.link-card {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(128, 128, 128, 0.35);
  border-radius: 8px;
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  background-color: #fafafa;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.link-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.25);
}

.link-card-thumb {
  width: 100%;
  aspect-ratio: 16 / 9;
  background-color: #333333;
  background-image: linear-gradient(135deg, #2a2a2a, #4a4a4a);
  background-size: cover;
  background-position: center;
}

/* MES Math Q/A Livestreams' own thumbnails are all the same generic
   channel card (just a different episode number) -- half height in Grid
   View so they don't dominate the card the way a real per-video thumbnail
   would. The episode number sits in the bottom half of the source image, so
   crop from the top (background-position bottom) instead of the default
   centered crop, which cut the number off. */
#mathQaLivestreamsGrid .link-card-thumb {
  aspect-ratio: 16 / 4.5;
  background-position: center bottom;
}

.link-card-body {
  padding: 0.6rem 0.8rem 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1;
}

/* Which kind a card is, on an "All" tab only (Q/A / stats). */
.link-card-tag {
  align-self: flex-start;
  font-size: 0.72em;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 2px 7px;
  border-radius: 4px;
  color: #ffffff;
  background-color: #1d5f9e;
}
.link-card-tag--stats { background-color: #3f6212; }

.link-card-title {
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.3;
  color: #000000;
}

.link-card-readmore {
  font-size: 0.78rem;
  font-weight: 600;
  color: #1a6fb0;
}

/* List View -- title / links row / thumbnail per item, 1 column on narrow
   screens, 2 side-by-side on big desktop screens (each thumbnail sized to
   its column, not stretched full-width). */
.list-view {
  display: block;
}

/* MES Math Q/A Livestreams only: 2 smaller columns on big desktop screens
   (its thumbnails are all the same generic card, so a smaller side-by-side
   pair reads fine) -- every other section stays the single big full-width
   row (matching mes.fm/hutchison's own List/Thumbnail view). A class (not
   an #id) so it stays the same specificity as .view-hidden below and the
   toggle can still hide this view -- an #id selector here would always
   beat .view-hidden's display:none regardless of source order. */
.list-view--compact {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0 2em;
}

@media (min-width: 900px) {
  .list-view--compact {
    grid-template-columns: 1fr 1fr;
  }
}

.section-standalone-link {
  margin: 0 0 0.6em;
  font-weight: 600;
}

.section-standalone-link a {
  color: #1a6fb0;
}

.list-row {
  margin: 0 0 2em;
  padding: 0 0 2em;
  border-bottom: 1px solid rgba(128, 128, 128, 0.25);
}

.list-row:last-child {
  border-bottom: none;
}

.list-row h3 {
  font-size: 1.2em;
  margin: 0 0 0.3em;
}

.list-row p {
  margin: 0 0 0.6em;
}

.list-row a {
  color: #1a6fb0;
}

.list-thumb {
  display: block;
  /* Capped like mes.fm/hutchison's own Thumbnail View images (naturally
     sized within that page's 760px .container) -- not stretched edge to
     edge across this page's much wider band. Centered via margin:auto since
     a single full-width row is wider than this cap. MES Math Q/A
     Livestreams' own 2-column layout is already narrower than the cap, so
     this has no effect there. */
  max-width: 760px;
  width: 100%;
  height: auto;
  border-radius: 4px;
  margin: 0 auto 1.4em;
  cursor: zoom-in;
}

/* Must come after .card-grid/.list-view above: same specificity (single
   class), so source order decides the tie -- this needs to win. */
.view-hidden {
  display: none;
}

/* Full-viewport image lightbox for List View thumbnails -- click to
   zoom, prev/next via on-screen arrows or keyboard, same pattern used
   across the repo (e.g. mes.fm/vector-functions-problems-plus). */
.lightbox-overlay {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.96);
  z-index: 2147483647;
  align-items: center;
  justify-content: center;
  padding-bottom: 120px;
}

.lightbox-overlay.open { display: flex; }

.lightbox-image {
  width: 100vw;
  max-width: 100vw;
  max-height: calc(100vh - 120px);
  object-fit: contain;
  display: block;
}

.lightbox-controls {
  position: fixed;
  left: 50%;
  bottom: 40px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 16px;
}

.lightbox-counter {
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  font-size: 0.85em;
  padding: 5px 12px;
  border-radius: 999px;
}

.lightbox-close,
.lightbox-prev,
.lightbox-next {
  position: fixed;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  border: 0;
  cursor: pointer;
}

.lightbox-close:hover,
.lightbox-prev:hover,
.lightbox-next:hover { background: rgba(0, 0, 0, 0.85); }

.lightbox-close {
  top: 16px;
  right: 16px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-size: 1.3em;
  z-index: 2147483647;
}

.lightbox-prev,
.lightbox-next {
  position: static;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  font-size: 1.4em;
}

@media (max-width: 600px) {
  .lightbox-overlay { padding-bottom: 100px; }
  .lightbox-image { max-height: calc(100vh - 100px); }
  .lightbox-controls { bottom: 32px; }
  .lightbox-prev, .lightbox-next { width: 38px; height: 38px; font-size: 1.2em; }
  .lightbox-close { width: 36px; height: 36px; }
}

/* Lightbox zoom in/out + drag-to-pan -- same add_lightbox_zoom.py pattern
   used repo-wide (e.g. mes.fm/hutchison), reused directly here rather than
   run against this page's build output (which npm run build would just
   overwrite). Sits top-left, mirroring the close button's top-right spot,
   so it never has to touch the bottom .lightbox-controls bar. */
.lightbox-zoom-controls {
  position: fixed;
  top: 16px;
  left: 16px;
  display: flex;
  align-items: center;
  gap: 6px;
  z-index: 2147483647;
}

.lightbox-zoom-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  border: 0;
  cursor: pointer;
  font-size: 1.2em;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.lightbox-zoom-btn:hover {
  background: rgba(0, 0, 0, 0.85);
}

.lightbox-zoom-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.lightbox-zoom-level {
  min-width: 3.4em;
  text-align: center;
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  font-size: 0.8em;
  padding: 5px 8px;
  border-radius: 999px;
}

.lightbox-image {
  transition: transform 0.15s ease;
}

.lightbox-image.zoomed {
  cursor: grab;
}

.lightbox-image.dragging {
  cursor: grabbing;
  transition: none;
}

@media (max-width: 600px) {
  .lightbox-zoom-btn { width: 36px; height: 36px; font-size: 1.05em; }
}

/* Table of contents: a fixed side column on very wide viewports (this page's
   own .outer-container is 75em/1200px wide, so the sidebar needs a lot more
   clearance than the 760px-article hub pages it's modeled on -- see
   mes.fm/vector-functions-problems-plus/build.mjs), collapsing to a
   <details> dropdown above the sections otherwise. */
.toc-sidebar {
  display: none;
}

@media (min-width: 1700px) {
  .toc-sidebar {
    display: block;
    position: fixed;
    top: 90px;
    /* rem (not em/px): tracks .outer-container's own em-based max-width at
       any text-size step (see html.text-sm/text-lg) without compounding
       against this element's own local 0.85em font-size below. */
    left: calc(50% + 39.375rem);
    width: 12.5rem;
    max-height: calc(100vh - 120px);
    overflow-y: auto;
    font-size: 0.85em;
    padding-right: 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(128, 128, 128, 0.4) transparent;
  }

  .toc-sidebar-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.6em;
    margin: 0 0 0.7em;
  }

  .toc-sidebar .toc-title {
    font-size: 0.75em;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    opacity: 0.7;
    margin: 0;
    color: #333333;
  }

  .toc-collapse-all-btn {
    font-size: 0.75em;
    padding: 3px 8px;
    white-space: nowrap;
  }

  .toc-sidebar a {
    display: block;
    padding: 0.3em 0;
    opacity: 0.85;
    text-decoration: none;
    color: #277bb6;
  }

  .toc-sidebar a:hover {
    opacity: 1;
    text-decoration: underline;
  }
}

.toc-mobile {
  margin: 1.2em 0;
}

@media (min-width: 1700px) {
  .toc-mobile {
    display: none;
  }
}

.toc-mobile summary {
  cursor: pointer;
  font-weight: bold;
  padding: 0.6em 0.9em;
  border: 1px solid rgba(128, 128, 128, 0.4);
  border-radius: 6px;
}

.toc-mobile .toc-links {
  display: flex;
  flex-direction: column;
  gap: 0.4em;
  padding: 0.8em 0.9em 0.2em;
}

.toc-mobile a {
  text-decoration: none;
  opacity: 0.9;
  color: #277bb6;
}

.toc-mobile a:hover {
  text-decoration: underline;
}

/* Text-size + dark/light display controls -- sit to the left of the
   hamburger button (#navbar-button), same corner, at every screen width.
   Styled to match the existing text-size-btn/theme-toggle-btn convention
   from add_text_size_control.py (e.g. mes.fm/hutchison-article-balloons).
   Unlike that convention (which scales a whole <article>), these scale
   only .page-description and the Jump To panel -- see the header-controls
   script -- leaving headings, card titles, and nav untouched. */
#header-controls {
  position: absolute;
  top: 16px;
  right: 68px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 6px;
}

.header-control-btn {
  flex: 0 0 auto;
  width: 2em;
  height: 2em;
  padding: 0;
  margin: 0;
  border: 1.5px solid rgba(0, 0, 0, 0.15);
  border-radius: 50%;
  cursor: pointer;
  font-family: inherit;
  font-size: 0.9em;
  font-weight: 700;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  background-color: #3a3d52;
  color: #ffffff;
}

.header-control-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

/* Dark mode -- toggled by #themeToggleBtn in #header-controls, saved in
   localStorage. This classic mes.fm template has no dark mode of its own,
   so these are page-scoped overrides for what math/index.html itself
   renders (header/nav/footer are already navy-on-white and need no change). */
body.dark-mode {
  background-color: #1a1a1a;
}

body.dark-mode .inner-container {
  background-color: #232323;
  box-shadow: none;
}

body.dark-mode .calculator-title,
body.dark-mode .page-title,
body.dark-mode .page-description,
body.dark-mode .sub-heading,
body.dark-mode .arrow-icon,
body.dark-mode .list-row h3,
body.dark-mode .list-row p,
body.dark-mode .link-card-title {
  color: #eeeeee;
}

body.dark-mode .tag-line {
  color: #b8b8b8;
}

body.dark-mode .link-card {
  background-color: #2a2a2a;
  border-color: rgba(255, 255, 255, 0.15);
}

body.dark-mode .link-card-readmore,
body.dark-mode .section-standalone-link a,
body.dark-mode .list-row a,
body.dark-mode .page-breadcrumb a,
body.dark-mode .toc-sidebar a,
body.dark-mode .toc-mobile a {
  color: #6cb6f5;
}

body.dark-mode .list-row {
  border-bottom-color: rgba(255, 255, 255, 0.15);
}

body.dark-mode .view-toggle-btn {
  background-color: #3a3a3a;
  color: #ffffff;
}

body.dark-mode .view-toggle-btn.active {
  background-color: #4a90d9;
}

body.dark-mode .button {
  color: #6cb6f5;
  border-color: #6cb6f5;
}

body.dark-mode .header-control-btn {
  background-color: #2e2e2e;
  color: #eeeeee;
  border-color: rgba(255, 255, 255, 0.25);
}

body.dark-mode .toc-mobile summary {
  border-color: rgba(255, 255, 255, 0.3);
  color: #eeeeee;
}

body.dark-mode .toc-sidebar .toc-title {
  color: #cccccc;
}
@media (max-width: 768px) {
  /* #header-controls (A-/A+/theme) and #navbar-button (hamburger) are both
     absolutely positioned, normally pinned to the header's top-right
     corner. Two earlier versions reserved dedicated vertical space above
     or beside them for the title/tagline, which left visible dead space
     since that reserved area was taller/wider than the controls actually
     needed. Instead: keep everything in a single row (small logo, title/
     tagline, controls), and re-center the controls vertically on that
     row via top:50%/transform so they need no reserved height of their
     own -- just a reserved width on the right (padding-right, sized to
     the controls' own on-screen width) so the title/tagline column
     doesn't run underneath them.

     The earlier site-wide responsive-fix pass (add_responsive_css.py)
     forces ".header { position: static !important }" at this same
     breakpoint, which would otherwise make top:50% resolve against some
     far larger ancestor (.inner-container, the height of the whole page)
     instead of the header itself -- re-assert position:relative here to
     override it. */
  .header {
    display: flex !important; flex-wrap: nowrap; align-items: center;
    position: relative !important;
    padding-right: 160px !important; box-sizing: border-box;
  }
  .logo-image-container { flex: 0 0 auto; width: auto !important; margin: 0 !important; }
  .logo { height: 64px !important; width: 64px !important; }
  .logo-text-container {
    display: block !important;
    flex: 1 1 0;
    min-width: 0;
    width: auto !important;
    padding-left: 0.6em;
    text-align: left !important;
    margin: 0 !important;
  }
  .calculator-title { font-size: 1.3em; }
  .tag-line { font-size: 0.95em; }
  #header-controls { top: 50%; transform: translateY(-50%); right: 56px; }
  /* #navbar-button lives in .side-bar, not #header -- its containing block
     for position:absolute is .inner-container (position:relative, height =
     the WHOLE page), not this row. A percentage top:50% here resolved
     against that page height and pushed it thousands of pixels offscreen
     (this broke it in an earlier version). Leave it at its base top:16px
     (unset here) rather than reintroduce a percentage. */
}


/* Floating compact header bar: once the full header + nav scroll out of
   view, a slim fixed bar (small logo, title, as many nav links as fit)
   slides in, and the display controls + hamburger are pinned into its
   right end. Toggled by the compact-nav-script below.

   Hidden by default via the inline style="display:none" on the element
   itself (not just this stylesheet's "display: none" below) -- some
   browser extensions strip or neutralize cosmetic-looking CSS for
   elements named "sticky-*"/"*-bar" (a common ad/cookie-bar filter
   pattern), which left this bar's raw unstyled markup visible above the
   real header. The inline attribute is a fallback the JS clears itself,
   independent of this stylesheet surviving intact. */
#compact-nav {
  position: fixed; top: 0; left: 0; right: 0; height: 52px; z-index: 15;
  display: none; align-items: center; gap: 12px;
  padding: 0 172px 0 12px; box-sizing: border-box;
  background: #ffffff; border-bottom: 3px solid #277bb6;
  box-shadow: 0 2px 8px rgba(0,0,0,0.18);
  transform: translateY(-110%); transition: transform 0.2s ease;
}
#compact-nav.is-visible { display: flex; }
body.is-stuck #compact-nav { transform: none; }
#compact-nav .compact-nav-logo { display: block; width: 32px; height: 32px; border-radius: 6px; flex: 0 0 auto; }
#compact-nav .compact-nav-title {
  flex: 0 1 auto; min-width: 0; font-weight: 700; font-size: 1.05em; color: #1a1a1a;
  text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#compact-nav .compact-nav-links { display: flex; flex: 1 1 0; min-width: 0; overflow: hidden; margin: 0 0 0 8px; padding: 0; list-style: none; }
#compact-nav .compact-nav-links li { flex: 0 0 auto; }
#compact-nav .compact-nav-links a { display: block; padding: 0 10px; line-height: 52px; font-size: 0.9em; color: #277bb6; text-decoration: none; white-space: nowrap; }
#compact-nav .compact-nav-links a:hover { background: rgba(39,123,182,0.12); }
body.dark-mode #compact-nav { background: #1a1a1a; }
body.dark-mode #compact-nav .compact-nav-title { color: #eeeeee; }
body.dark-mode #compact-nav .compact-nav-links a { color: #6cb6f5; }
body.is-stuck #header-controls { position: fixed; top: 13px; right: 60px; }
body.is-stuck #navbar-button { position: fixed !important; top: 4px !important; right: 8px !important; display: flex; align-items: center; }
body.is-stuck #navbar.hide { position: fixed; top: 56px; right: 8px; }
@media (max-width: 700px) {
  #compact-nav .compact-nav-title { display: none; }
  #compact-nav .compact-nav-logo { width: 36px; height: 36px; }
}
@media (max-width: 480px) {
  #compact-nav { padding-right: 160px; gap: 8px; }
  body.is-stuck #header-controls { right: 56px; }
}
/* MOBILE-HEADER-CONTROLS-ROW: (1) stuck controls drop the 768px rule's translateY(-50%),
   which was lifting them ~14px so the top of the A-/A+/moon buttons was clipped; (2) on
   phones the controls take their own row under the brand (absolute, so sticking into the
   floating bar doesn't reflow) and the title/tagline get the full width. */
body.is-stuck #header-controls { transform: none; bottom: auto; }
@media (max-width: 480px) {
  .header { padding-right: 56px !important; padding-bottom: 44px !important; }
  #header-controls { top: auto; bottom: 0; right: 8px; transform: none; }
  body.is-stuck #header-controls { top: 13px; bottom: auto; }
}
${hasFilter ? FILTER_CSS : ""}${hasLinkPref ? LP_CSS : ""}</style>

<meta property="fb:app_id" content="120877788060946" />
<meta name="author" content="Math Easy Solutions Staff">
<meta property="og:type" content="website" />
<meta property="og:url" content="${CANONICAL}" />
<meta property="og:title" content="${escapeHtml(pageTitle)}" />
<meta property="og:image" content="${ogImage}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta name="description" content="${escapeHtml(description)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:site" content="@MathEasySolns">
<meta name="twitter:title" content="${escapeHtml(pageTitle)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${ogImage}">
<meta name="twitter:image:alt" content="${escapeHtml(pageTitle)}">
<script>
/* autoads-header-gap-guard: guards two gaps against Google Auto ads (in-page ad blocks,
   class \`google-auto-placed\`), plus Google's separate "annotation" text-ad
   formats, which are a different Auto ads mechanism than the in-page blocks
   above. 1) Logo header <-> nav bar: on desktop, any in-page ad caught here
   is relocated to just below the whole header+nav+logo-badge complex
   (before .outer-page-content) and allowed to show if it fills; on mobile
   (max-width: 768px, this repo's existing responsive breakpoint) it is
   hidden outright instead -- no ad shows below the nav bar on mobile at
   all. 2) Annotation/related-entry chips -- any element carrying the
   \`google-anno-skip\` class -- and 3) in-text link ads (\`<a class="google-anno">\`
   wrapping a \`<span class="google-anno-t">\` around an ordinary word): both are
   only guarded inside #header, #footer, the top .info-bar-container nav, or
   the .side-bar "Site Navigation" widget -- chips are hidden outright there,
   and in-text links are unwrapped back to plain text there, so the word
   stays readable without the ad behavior. Elsewhere in the actual page
   content both are left alone on purpose.
   Google's own placeholder-collapse doesn't reliably fire once we've moved
   the node, so we poll it: if no real ad iframe shows up within ~2s, we
   force the reserved space to 0 ourselves, so an unfilled slot never
   leaves a blank gap. */
(function () {
    function isMobile() {
        return window.matchMedia('(max-width: 768px)').matches;
    }
    function isBetween(before, after, el) {
        if (!before || !after) return false;
        return !!(before.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
               !!(after.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
    }
    function collapseIfUnfilled(node) {
        var attempts = 0;
        var poll = setInterval(function () {
            attempts++;
            if (!node.isConnected) {
                clearInterval(poll);
                return;
            }
            if (node.querySelector('iframe')) {
                clearInterval(poll);
                return;
            }
            if (attempts >= 10) {
                node.style.setProperty('display', 'none', 'important');
                clearInterval(poll);
            }
        }, 200);
    }
    function handleHeaderNavZone(node) {
        var header = document.getElementById('header');
        var nav = document.querySelector('.info-bar-container');
        if (!isBetween(header, nav, node)) return false;
        if (isMobile()) {
            node.style.setProperty('display', 'none', 'important');
            return true;
        }
        var target = document.querySelector('.outer-page-content');
        if (target) {
            target.before(node);
        } else if (nav) {
            nav.after(node);
        }
        collapseIfUnfilled(node);
        return true;
    }
    function inAnnotationGuardedZone(el) {
        return !!(el.closest('#header') || el.closest('#footer') || el.closest('.side-bar') || el.closest('.info-bar-container'));
    }
    function handleAnnotationChip(node) {
        if (node.classList && node.classList.contains('google-anno-skip') && inAnnotationGuardedZone(node)) {
            node.style.setProperty('display', 'none', 'important');
            return true;
        }
        return false;
    }
    function handleInTextLinkAd(node) {
        if (node.classList && node.classList.contains('google-anno') && node.parentNode && inAnnotationGuardedZone(node)) {
            node.replaceWith(document.createTextNode(node.textContent));
            return true;
        }
        return false;
    }
    function handle(node) {
        if (node.nodeType !== 1) return;
        if (node.classList && node.classList.contains('google-auto-placed')) {
            handleHeaderNavZone(node);
            return;
        }
        if (handleAnnotationChip(node)) return;
        if (handleInTextLinkAd(node)) return;
        if (node.querySelectorAll) {
            node.querySelectorAll('.google-auto-placed').forEach(function (n) {
                handleHeaderNavZone(n);
            });
            node.querySelectorAll('.google-anno-skip').forEach(function (n) {
                handleAnnotationChip(n);
            });
            node.querySelectorAll('.google-anno').forEach(function (n) {
                handleInTextLinkAd(n);
            });
        }
    }
    new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
            m.addedNodes.forEach(handle);
        });
    }).observe(document.documentElement, {childList: true, subtree: true});
})();
</script>
<!-- ADSENSE-DEFERRED: load adsbygoogle.js (auto ads + consent) on the first
     real interaction (scroll / pointer / key), or after a 15s idle fallback,
     so its ad + consent JS (doubleclick ads ~100KB, Funding Choices ~70KB,
     sodar, osd) never runs during the page-load / Lighthouse trace window. -->
    <script>
    (function () {
      /* MES-ADFREE: paid ad-free on mes.fm/premium (localStorage mes-adfree = {user, until}): never load AdSense */
      try { var af = JSON.parse(localStorage.getItem('mes-adfree') || 'null'); if (af && !af.off && +af.until > Date.now()) { document.documentElement.classList.add('mes-adfree'); return; } } catch (e) {}
      var EVT = ['scroll', 'pointerdown', 'keydown', 'touchstart'];
      var done = false;
      function go() {
        if (done) return;
        done = true;
        EVT.forEach(function (e) { removeEventListener(e, go); });
        var s = document.createElement('script');
        s.async = true;
        s.crossOrigin = 'anonymous';
        s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1461238060884369';
        document.head.appendChild(s);
      }
      EVT.forEach(function (e) { addEventListener(e, go, { passive: true }); });
      setTimeout(go, 15000);
    })();
    </script>
<!-- HUB-THEATRE-HEAD --><link rel="stylesheet" href="/main_js/hub-theatre.css?v=1"><script>try{var m=localStorage.getItem('pageMode')||'wide',c=document.documentElement.classList;if(m==='theatre')c.add('page-theatre');if(m!=='std')c.add('page-wide');if(localStorage.getItem('asideHidden')==='1')c.add('aside-hidden');if(localStorage.getItem('asideSide')==='left')c.add('aside-left')}catch(e){}</script><!-- /HUB-THEATRE-HEAD --></head>
<body>
<div id="compact-nav" aria-hidden="true" style="display:none">
  <a href="${B.home}" tabindex="-1"><img class="compact-nav-logo" alt="" width="32" height="32" src="${B.logo}"></a>
  <a class="compact-nav-title" href="${B.home}" tabindex="-1">${B.name}</a>
  <ul class="compact-nav-links">
    <li><a href="/calculators" tabindex="-1">Calculators</a></li>
    <li><a href="/tools" tabindex="-1">Tools</a></li>
    <li><a href="/mobile-apps" tabindex="-1">Mobile Apps</a></li>
    <li><a href="/puzzles" tabindex="-1">Puzzles</a></li>
    <li><a href="/memes" tabindex="-1">Memes</a></li>
    <li><a href="/" tabindex="-1"><b>MES.fm</b></a></li>
  </ul>
</div>
<div id="outer-container" class="outer-container">
  <div class="inner-container">
    <div id="header" class="header" role="banner">
      <div id="header-controls" role="group" aria-label="Display settings">
        <button type="button" id="textSizeDownBtn" class="header-control-btn" aria-label="Decrease text size" title="Decrease text size">A&minus;</button>
        <button type="button" id="textSizeUpBtn" class="header-control-btn" aria-label="Increase text size" title="Increase text size">A+</button>
        <button type="button" id="themeToggleBtn" class="header-control-btn" aria-label="Toggle dark mode" title="Toggle dark mode">&#127769;</button>
      </div>
      <a class="logo-image-container" href='${B.home}'><img width="88" height="88" id="logo" class="logo" alt="${B.name} logo" src="${B.logo}"></a>
      <div class="logo-text-container">
        <a class="calculator-title-link" href='${B.home}'>
          <p class="calculator-title">${B.name}</p>
        </a>
        <p class="tag-line">${B.tagline}</p>
      </div>

      <div class="social-container"><p class="social__text">Follow us!</p><ul class="social">
        <li class="social__logo social__hive"><a class="social__link" href="https://peakd.com/@mes" target="_blank"></a></li>
        <li class="social__logo social__telegram"><a class="social__link" href="https://t.me/meslinks" target="_blank"></a></li>
        <li class="social__logo social__fb"><a class="social__link" href="https://www.facebook.com/matheasysolutions" target="_blank"></a></li>
        <li class="social__logo social__twitter"><a class="social__link" href="https://twitter.com/MathEasySolns" target="_blank"></a></li>
        <li class="social__logo social__insta"><a class="social__link" href="https://instagram.com/matheasysolutions" target="_blank"></a></li>
        <li class="social__logo social__pin"><a class="social__link" href="https://www.pinterest.com/matheasysolns" target="_blank"></a></li>
        <li class="social__logo social__yt"><a class="social__link" href="https://www.youtube.com/user/MathEasySolutions" target="_blank"></a></li>
        <li class="social__logo social__patreon"><a class="social__link" href="https://www.patreon.com/matheasysolutions" target="_blank"></a></li>
      </ul></div>
    </div>
    <div class="info-bar-container" role="navigation" aria-label="Primary">
      <ul id="info-bar" class="info-bar shadow">
        ${brand ? brand.nav.map(([h, l]) => `<li class="info-bar__item"><a target="_self" class="info-bar__item__text" href='${h}'>${escapeHtml(l)}</a></li>`).join("\n        ") : `<li class="info-bar__item"><a target="_self" class="info-bar__item__text" href='https://mes.fm/math'>Math Tutorials</a></li>`}
        <li class="info-bar__item"><a class="info-bar__item__text" href='/calculators'>Calculators</a></li>
        <li class="info-bar__item"><a class="info-bar__item__text" href='/tools'>Tools</a></li>
        <li class="info-bar__item"><a class="info-bar__item__text" href='/mobile-apps'>Mobile Apps</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a class="info-bar__item__text" href='/browser'>Extensions</a></li>
        <li class="info-bar__item"><a target="_self" class="info-bar__item__text" href='/puzzles'>Puzzles</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a target="_self" class="info-bar__item__text" href='/memes'>Memes</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a class="info-bar__item__text" target='_blank' rel="nofollow" href='https://matheasy.substack.com/'>Subscribe</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a class="info-bar__item__text" target='_blank' href='https://mes.fm/shop'>Store</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a class="info-bar__item__text" target='_blank' href='/donate'>Donate</a></li>
        <li class="info-bar__item info-bar__item--utility" style="display:none !important;"><a class="info-bar__item__text" href='/contact'>Contact Us</a></li>
        <li class="info-bar__item info-bar__item--mes"><a class="info-bar__item__text" href="/" style="font-weight:bold;">MES.fm</a></li>
      </ul>
    </div>
    <a class="info-bar__logo-container" href="/" title="Math Easy Solutions"><img id="mes-logo" class="info-bar__logo lazyload" alt="math easy solutions logo" height="29" width="126" data-src="https://mes.fm/main_img/mes-logo-small.png"></a>
    <div class="outer-page-content">
      <div class="page-content" role="main">
        ${breadcrumbHtml}<div class="color-box"></div>
        <h1 class="page-title">${escapeHtml(pageTitle)}</h1>
        <p class="page-description">${escapeHtml(description)}</p>
        <div id="main-content">
          <div class="wide">
${sectionsHtml}
          </div>
        </div>
        <!-- FASTCOMMENTS-BLOCK: Comments toggle + lazy FastComments widget, see main_js/comments.js -->
        <div id="comments-button" class="mes-comments-toggle">Comments</div>
        <div id="comments-box" class="hide"><div id="fastcomments-widget"></div></div>
        <script src="/main_js/comments.js?v=1.0.1" defer></script>

      </div>
    </div>

    <!-- side bar -->
    <div class="side-bar">
      <div class="navbar-container shadow" role="navigation" aria-label="Site menu">
        <div class="button button--navbar" id="navbar-button" style="position:relative;">Site Navigation<span class="dropdown-symbol dropdown-symbol--dark" style="position:absolute;right:0.75em;top:50%;transform:translateY(-50%);margin-left:0;">&#9660;</span></div>
        <ul id="navbar" class="navbar">
          <li class="navbar__item navbar__item--social"><div class="social-container social-container--navbar"><p class="social__text">Follow us!</p><ul class="social">
            <li class="social__logo social__hive"><a class="social__link" href="https://peakd.com/@mes" target="_blank"></a></li>
            <li class="social__logo social__telegram"><a class="social__link" href="https://t.me/meslinks" target="_blank"></a></li>
            <li class="social__logo social__fb"><a class="social__link" href="https://www.facebook.com/matheasysolutions" target="_blank"></a></li>
            <li class="social__logo social__twitter"><a class="social__link" href="https://twitter.com/MathEasySolns" target="_blank"></a></li>
            <li class="social__logo social__insta"><a class="social__link" href="https://instagram.com/matheasysolutions" target="_blank"></a></li>
            <li class="social__logo social__pin"><a class="social__link" href="https://www.pinterest.com/matheasysolns" target="_blank"></a></li>
            <li class="social__logo social__yt"><a class="social__link" href="https://www.youtube.com/user/MathEasySolutions" target="_blank"></a></li>
            <li class="social__logo social__patreon"><a class="social__link" href="https://www.patreon.com/matheasysolutions" target="_blank"></a></li>
          </ul></div></li>
          <li class="navbar__item"><a class="navbar__link navbar__link--first" href="/">Home</a></li>
          <li class="navbar__item"><a target="_self" class="navbar__link" href="https://mes.fm/math">Math Tutorials</a></li>
          <li class="navbar__item"><a class="navbar__link" href="/calculators">Calculators</a></li>
          <li class="navbar__item"><a class="navbar__link" href="/tools">Tools</a></li>
          <li class="navbar__item"><a class="navbar__link" href="/browser">Browser Extensions</a></li>
          <li class="navbar__item"><a target="_self" class="navbar__link" href="/puzzles">Puzzles</a></li>
          <li class="navbar__item"><a target="_self" class="navbar__link" href="/memes">Memes</a></li>
          <!-- MOBILE-APPS-DROPDOWN-REMOVED: every linked app was a dead App Store / Play Store listing (lapsed developer account) -- add an entry back here for each app once it is relaunched -->
          <li class="navbar__item"><a target="_blank" class="navbar__link" target='_blank' href="https://mes.fm/shop">Store</a></li>
          <li class="navbar__item navbar__item--utility-added"><a target="_blank" rel="nofollow" class="navbar__link" href='https://matheasy.substack.com/'>Subscribe</a></li>
          <li class="navbar__item navbar__item--utility-added"><a target="_blank" class="navbar__link" href='/donate'>Donate</a></li>
          <li class="navbar__item navbar__item--utility-added"><a class="navbar__link" href='/contact'>Contact Us</a></li>
        </ul>
      </div>
    </div>

  </div>

  <div id="footer" class="footer" role="contentinfo">
    <div class="footer__item-container">
      <div class="footer__item">
        <a class="footer__text footer__text--title" href="/calculators">Calculators</a>
      </div>
      <div class="footer__item">
        <a class="footer__text footer__text--title" href="/tools">Tools</a>
      </div>
      <div class="footer__item footer__item--extra-padding">
        <a class="footer__text footer__text--title" href="/mobile-apps">Mobile Apps</a>
      </div>

      <div class="footer__item">
        <a class="footer__text footer__text--title" href="/browser">Extensions</a>
      </div>

      <div class="footer__item">
        <a class="footer__text footer__text--title" href="/all">All Apps</a>
      </div>
      <div class="footer__item">
        <a class="footer__text footer__text--title" href="https://mes.fm">MES.fm</a>
      </div>
    </div>
    <a class="footer__text" href="/contact">Contact Us</a><span class="footer__separator"> | </span>
    <a class="footer__text" href="/privacy-policy">Privacy Policy</a><span class="footer__separator"> | </span>
    <a class="footer__text" href="/terms">Terms of Use</a><span class="footer__separator"> | </span>
    <a class="footer__text" target='_blank' href="/donate">Donate</a><span class="footer__separator"> | </span><a class="footer__text" target='_blank' rel="nofollow" href="https://matheasy.substack.com/">Subscribe</a>
    <div class="footer__text--extra-info"><span class="footer__text footer__text--copyright">Copyright &copy; <span id="copyright-year">2013</span>&nbsp;Math Easy Solutions</span></div>
  </div>
</div>

<script>
  function toggleAllLists() {
    const lists = document.querySelectorAll('.collapsible');
    const buttons = document.querySelectorAll('.toggle-all-lists-btn');
    const collapse = lists.length === 0 || !lists[0].classList.contains('hidden');
    lists.forEach((list) => {
      list.classList.toggle('hidden', collapse);
      const arrowIcon = document.getElementById('arrowIcon-' + list.id);
      if (arrowIcon) arrowIcon.textContent = collapse ? '▼' : '▲';
    });
    buttons.forEach((btn) => { btn.textContent = collapse ? 'Expand All' : 'Collapse All'; });
  }

  function toggleSubList(listId) {
    const list = document.getElementById(listId);
    const arrowIcon = document.getElementById(\`arrowIcon-\${listId}\`);
    list.classList.toggle('hidden');
    arrowIcon.textContent = list.classList.contains('hidden') ? '▼' : '▲';
  }
</script>

<script>
  // view-toggle: switches a section between Grid View (thumbnail cards,
  // default) and List View (title + full thumbnail + platform links) --
  // both are pre-rendered at build time in buildSection(), this just
  // toggles which one is visible. One wiring call per section (see
  // buildPage()'s viewToggleWiring).
  // id: section id (e.g. 'mathQaLivestreams'). extraIds: capitalized suffixes
  // beyond 'Grid'/'List' (e.g. ['Stats']) for a section's extraViews -- each
  // gets its own toggle button (id+suffix+'Btn') and pane (id+suffix),
  // exactly like Grid/List, so N views can share one toggle group instead of
  // just two.
  function wireViewToggle(id, extraIds) {
    var suffixes = ['Grid', 'List'].concat(extraIds || []);
    var entries = suffixes
      .map(function (suffix) {
        return {
          btn: document.getElementById(id + suffix + 'Btn'),
          pane: document.getElementById(id + suffix),
        };
      })
      .filter(function (e) { return e.btn && e.pane; });
    if (entries.length < 2) return;

    entries.forEach(function (entry) {
      entry.btn.addEventListener('click', function () {
        entries.forEach(function (e) {
          var active = e === entry;
          e.btn.classList.toggle('active', active);
          e.pane.classList.toggle('view-hidden', !active);
        });
      });
    });
  }

${viewToggleWiring}${hasFilter ? `\n${FILTER_JS}${filterWiring}` : ""}
</script>

<script>
  // Floating compact header bar (see #compact-nav CSS): appears once the
  // header + nav bar have scrolled off the top; nav links that don't fit
  // are dropped from the right, least important first, rather than
  // wrapping. Visibility is driven from here via the inline style
  // attribute (not just a CSS class) so the bar stays hidden even if the
  // stylesheet rules for it get stripped -- see the CSS comment above
  // #compact-nav.
  (function () {
    var bar = document.getElementById('compact-nav');
    var nav = document.querySelector('.info-bar-container');
    var links = bar && bar.querySelector('.compact-nav-links');
    if (!bar || !nav || !links) return;
    var items = Array.prototype.slice.call(links.children);
    var stuck = false, ticking = false, hideTimer;

    function fit() {
      items.forEach(function (li) { li.style.display = ''; });
      // MES.fm is the most important link, so drop from the one before it first
      var order = items.slice(0, -1).reverse();
      for (var i = 0; i < order.length && links.scrollWidth > links.clientWidth; i++) {
        order[i].style.display = 'none';
      }
      if (links.scrollWidth > links.clientWidth) items[items.length - 1].style.display = 'none';
    }

    function update() {
      ticking = false;
      var now = nav.getBoundingClientRect().bottom < 0;
      if (now === stuck) return;
      stuck = now;
      bar.setAttribute('aria-hidden', stuck ? 'false' : 'true');
      Array.prototype.forEach.call(bar.querySelectorAll('a'), function (a) {
        a.tabIndex = stuck ? 0 : -1;
      });
      if (stuck) {
        clearTimeout(hideTimer);
        bar.style.display = 'flex';
        fit();
        // Let the browser register the "flex" state above before adding
        // the class that animates transform: none, or it'd jump instantly.
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { document.body.classList.add('is-stuck'); });
        });
      } else {
        document.body.classList.remove('is-stuck');
        // Keep display:flex through the slide-up transition, then hide.
        hideTimer = setTimeout(function () { bar.style.display = 'none'; }, 220);
      }
    }

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', function () { if (stuck) fit(); });
    update();
  })();
</script>

<script>
  // header-controls: text-size (A-/A+) and dark/light mode (sun/moon).
  // Lives next to #navbar-button so it's reachable at every screen width,
  // not just desktop. Same STEPS/localStorage-key convention as
  // add_text_size_control.py (see mes.fm/hutchison-article-balloons) -- but
  // that control scales a whole <article>; this one deliberately scales
  // only .page-description and the Jump To panel, leaving headings, card
  // titles, and nav untouched.
  (function () {
    var STEPS = [75, 87.5, 100, 112.5, 125, 137.5, 150, 162.5, 175, 200];
    var TARGETS = [
      { el: document.querySelector('.page-description'), base: 1 },
      { el: document.querySelector('.toc-sidebar'), base: 0.85 },
      { el: document.querySelector('.toc-mobile'), base: 1 },
    ].filter(function (t) { return t.el; });
    var downBtn = document.getElementById('textSizeDownBtn');
    var upBtn = document.getElementById('textSizeUpBtn');
    if (!TARGETS.length || !downBtn || !upBtn) return;

    function clampIndex(i) {
      return Math.max(0, Math.min(STEPS.length - 1, i));
    }

    var index;
    try {
      index = STEPS.indexOf(parseFloat(localStorage.getItem('articleFontScale')));
    } catch (e) {
      index = -1;
    }
    if (index === -1) index = STEPS.indexOf(100);

    function apply() {
      TARGETS.forEach(function (t) {
        t.el.style.fontSize = (t.base * STEPS[index] / 100) + 'em';
      });
      downBtn.disabled = index === 0;
      upBtn.disabled = index === STEPS.length - 1;
      try { localStorage.setItem('articleFontScale', String(STEPS[index])); } catch (e) {}
    }

    downBtn.addEventListener('click', function () {
      index = clampIndex(index - 1);
      apply();
    });
    upBtn.addEventListener('click', function () {
      index = clampIndex(index + 1);
      apply();
    });

    apply();
  })();

  (function () {
    var body = document.body;
    var themeBtn = document.getElementById('themeToggleBtn');

    function applyTheme(isDark) {
      body.classList.toggle('dark-mode', isDark);
      themeBtn.textContent = isDark ? '☀️' : '🌙';
      try { localStorage.setItem('theme', isDark ? 'dark' : 'light'); } catch (e) {}
    }

    // Shared 'theme' key (same convention as the rest of the site), but --
    // unlike those pages, which default new visitors to dark -- this page
    // defaults to its normal light template unless dark was explicitly
    // chosen, since math/index.html had no dark mode at all before now.
    var savedTheme;
    try { savedTheme = localStorage.getItem('theme'); } catch (e) {}
    applyTheme(savedTheme === 'dark');

    themeBtn.addEventListener('click', function () {
      applyTheme(!body.classList.contains('dark-mode'));
    });
  })();
</script>

<div class="lightbox-overlay" id="lightboxOverlay" role="dialog" aria-modal="true" aria-label="Image viewer">
  <div class="lightbox-zoom-controls" id="lightboxZoomControls">
    <button class="lightbox-zoom-btn" id="lightboxZoomOut" type="button" aria-label="Zoom out">&minus;</button>
    <span class="lightbox-zoom-level" id="lightboxZoomLevel">100%</span>
    <button class="lightbox-zoom-btn" id="lightboxZoomIn" type="button" aria-label="Zoom in">+</button>
  </div>
  <button class="lightbox-close" id="lightboxClose" type="button" aria-label="Close image viewer">&times;</button>
  <img class="lightbox-image" id="lightboxImage" src="" alt="">
  <div class="lightbox-controls" id="lightboxControls">
    <button class="lightbox-prev" id="lightboxPrev" type="button" aria-label="Previous image">&#8249;</button>
    <div class="lightbox-counter" id="lightboxCounter"></div>
    <button class="lightbox-next" id="lightboxNext" type="button" aria-label="Next image">&#8250;</button>
  </div>
</div>

<script>
  // image-lightbox: click any List View thumbnail to pop it out
  // full-viewport, with prev/next via on-screen arrows and keyboard arrows.
  (function () {
    var images = Array.prototype.slice.call(document.querySelectorAll('.list-thumb'));
    if (!images.length) return;

    var overlay = document.getElementById('lightboxOverlay');
    var imageEl = document.getElementById('lightboxImage');
    var controlsEl = document.getElementById('lightboxControls');
    var counterEl = document.getElementById('lightboxCounter');
    var closeBtn = document.getElementById('lightboxClose');
    var prevBtn = document.getElementById('lightboxPrev');
    var nextBtn = document.getElementById('lightboxNext');
    var currentIndex = 0;

    if (images.length < 2) {
      controlsEl.style.display = 'none';
    }

    function show(index) {
      currentIndex = (index + images.length) % images.length;
      var img = images[currentIndex];
      imageEl.src = img.currentSrc || img.src;
      imageEl.alt = img.alt || '';
      counterEl.textContent = (currentIndex + 1) + ' / ' + images.length;
    }

    function open(index) {
      show(index);
      overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
    }

    function close() {
      overlay.classList.remove('open');
      document.body.style.overflow = '';
    }

    images.forEach(function (img, index) {
      img.addEventListener('click', function () { open(index); });
    });

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', function () { show(currentIndex - 1); });
    nextBtn.addEventListener('click', function () { show(currentIndex + 1); });

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    document.addEventListener('keydown', function (e) {
      if (!overlay.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(currentIndex - 1);
      else if (e.key === 'ArrowRight') show(currentIndex + 1);
    });
  })();
</script>

<script>
  // lightbox-zoom: zoom 10%-800%, mouse wheel / pinch / drag. The code is
  // shared by every page with an image lightbox: /main_js/lightbox-zoom.js
  (function () { var s = document.createElement('script'); s.src = '/main_js/lightbox-zoom.js'; document.head.appendChild(s); })();
</script>

<script src="https://ajax.googleapis.com/ajax/libs/jquery/1.11.3/jquery.min.js"></script>
<script>
var MES_Vars = {
    mobile:false,
    hide_search:false,
    current_tab:1,
    info_bar_tab:${page.brand && page.brand.tab != null ? page.brand.tab : 0}
}
</script>
<script src="/main_js/lazysizes.min.js?v=1.0.3" async></script>
<script src="/main_js/main.js?v=1.0.3"></script>
<script>document.getElementById('copyright-year').textContent = new Date().getFullYear();</script>
<!-- PAGEVIEW-TRACKING-INSERTED --><script src="/main_js/track.js" defer></script><script src="/main_js/info-bar-fit.js" defer></script>
${page.sectionId === "mathYoutube" ? YT_TOPUP_HTML + "\n" + '<script src="/main_js/yt-thumbs.js?v=1" defer></script>' + "\n" : ""}${page.sectionId === "djwYoutube" ? DJW_TOPUP_HTML + "\n" + '<script src="/main_js/yt-thumbs.js?v=1" defer></script>' + "\n" : ""}${page.sectionId === "columbiaNews" ? '<script src="/main_js/yt-thumbs.js?v=1" defer></script>' + "\n" : ""}${page.sectionId === "truthYoutube" ? TRUTH_TOPUP_HTML + "\n" + '<script src="/main_js/yt-thumbs.js?v=1" defer></script>' + "\n" : ""}<script src="/main_js/site-search.js?v=1" defer></script><!-- HUB-THEATRE-JS --><script src="/main_js/hub-theatre.js?v=1" defer></script><!-- /HUB-THEATRE-JS -->${hasLinkPref ? LP_SCRIPT : ""}</body>
</html>
`;
}

/* noAds pages: take the deferred AdSense loader out (hub-theatre.js then marks the side bar data-no-ads by itself). */
function stripAds(html, page) {
  if (!page.noAds) return html;
  const out = html.replace(/<!-- ADSENSE-DEFERRED:[\s\S]*?<\/script>\n/, "");
  if (/adsbygoogle|googlesyndication/.test(out)) throw new Error(`${page.slug}: an AdSense loader is still in the page`);
  return out;
}

async function main() {
  console.log(`Resolving link metadata for ${SECTIONS.flatMap((s) => s.items).length} items ...`);
  const meta = await resolveAllMeta(SECTIONS);
  SECTIONS.forEach((sec) => sec.items.forEach((i) => { if (!i.desc && i.href) i.desc = localDesc(i.href); }));

  const pages = [{ hub: true, slug: "math", outDir: __dirname }].concat(
    PAGES.map((p) => ({ ...p, outDir: join(__dirname, "..", p.slug) }))
  );
  for (const page of pages) {
    if (page.ownBuild || page.tileOnly) continue; // generated by its own build.mjs (see PAGES)
    mkdirSync(page.outDir, { recursive: true });
    const outPath = join(page.outDir, "index.html");
    writeFileSync(outPath, stripAds(addImageLazyLoading(buildPage(meta, page)), page), "utf8");
    console.log(`Wrote ${outPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
