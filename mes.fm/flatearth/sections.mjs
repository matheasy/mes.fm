// Content for mes.fm/flatearth ("MES Flat Earth") and its pages mes.fm/flatearth-videos and mes.fm/flatearth-posts. Hand-maintained; read by build.mjs.
//
// mes.fm/flatearth is a small tile hub (cloned from bg/build.mjs): Videos, Posts, a tile-only "MES Livestreams" tile (-> /livestreams#flatearth,
// the "Flat Earth" chip of mes.fm/livestreams) and the "Important Links" list. Add new items at the TOP of a list (newest first) and run `npm run build`.
//
// Videos mirror the YouTube playlist "Debunking Flat Earth" (https://www.youtube.com/playlist?list=PLai3U8-WIK0HUyOvHJiyX74GmJ79exCkh), newest first
// by upload date; platform links from database/data.json. Item shape: { title, image, links: [[label, href], ...] } (card = first mes.fm link, else the first link)
// or { href, title } for a mes.fm mirror page (thumbnail scraped / seeded in link-meta.json).

export const SECTIONS = [
  {
    id: "flatearth-videos",
    title: "Videos",
    standalone: [
      { href: "https://www.youtube.com/playlist?list=PLai3U8-WIK0HUyOvHJiyX74GmJ79exCkh", title: "Debunking Flat Earth (YouTube playlist)" },
      { href: "/livestreams#flatearth", title: "MES Flat Earth Livestreams" },
    ],
    items: [
  { title: "Hurricane Bernice is Visible and Earth is Rotating in Apollo 11 Footage + Debunking Bart Sibrel", image: "https://i.ytimg.com/vi/INI3rfKdXaI/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=INI3rfKdXaI"], ["Notes", "https://mes.fm/hurricane-bernice-apollo-11"], ["Hive", "https://peakd.com/@mes/vwdgjxff"], ["3Speak", "https://3speak.tv/watch?v=mes/vwdgjxff"], ["Odysee", "https://odysee.com/Hurricane-Bernice-Apollo-11:641500934fc2401697c0770865eea1fc42fb6fc3"], ["Rumble", "https://rumble.com/v74az00-hurricane-bernice-is-visible-and-earth-is-rotating-in-apollo-11-footage-deb.html"], ["BitChute", "https://www.bitchute.com/video/husjuX6bXSwJ/"], ["Telegram", "https://t.me/meslinks/33132"]] },
  { title: "MES Math Q/A 21: What Shape is the Earth?", image: "https://i.ytimg.com/vi/LVXr1Aq92DE/maxresdefault.jpg", links: [["mes.fm", "https://mes.fm/math-qa-21-shape-of-the-earth"], ["YouTube", "https://www.youtube.com/watch?v=LVXr1Aq92DE"], ["Hive", "https://peakd.com/@mes/gydpcbln"], ["3Speak", "https://3speak.tv/watch?v=mes/gydpcbln"]] },
  { title: "Debunking Flat Earth & Eric Dubay: Mountain's Shadow Below Clouds is in Reverse Direction", image: "https://i.ytimg.com/vi/Qqw3DOMllV0/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=Qqw3DOMllV0"]] },
  { title: "MES Livestream 19: Flat Earth PsyOp, Giza Pyramid Geometry, 1109 Music Album, Trump, WW3 Incoming", image: "https://i.ytimg.com/vi/_WswUSEoyVs/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=_WswUSEoyVs"]] },
  { title: "Debunking Flat Earth: Mountain's Shadow on Clouds", image: "https://i.ytimg.com/vi/j6Ey7zUpoos/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=j6Ey7zUpoos"]] },
  { title: "How Gyrocompasses Work + Corrections to Earlier Videos", image: "https://i.ytimg.com/vi/JItGEGMwg90/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=JItGEGMwg90"], ["Notes", "https://mes.fm/how-gyrocompasses-work"], ["Hive", "https://peakd.com/@mes/how-gyrocompasses-work"], ["3Speak", "https://3speak.tv/watch?v=mes/cbtlhxds"], ["Odysee", "https://odysee.com/@mes:8/How-Gyrocompasses-Work:a"], ["Rumble", "https://rumble.com/v441c10-how-gyrocompasses-work-corrections-to-earlier-videos.html"], ["BitChute", "https://www.bitchute.com/video/p2VhJkjIbIEX/"]] },
  { title: "MES Livestream 16: Debunking Flat Earth", image: "https://i.ytimg.com/vi/x9tU8bXrvDk/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=x9tU8bXrvDk"], ["Notes", "https://mes.fm/livestream-16-debunking-flat-earth"], ["Hive", "https://peakd.com/hive-128780/@mes/livestream-free-energy"]] },
  { title: "Debunking Flat Earth: Gyrocompass Proves Earth is Rotating", image: "https://i.ytimg.com/vi/D24JNMXW_Wg/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=D24JNMXW_Wg"]] },
  { title: "Debunking Flat Earth: Gyrocompass Aligns with Earth's Rotation", image: "https://i.ytimg.com/vi/n-kLp-k_Xrw/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=n-kLp-k_Xrw"]] },
    ],
  },
  {
    id: "flatearth-posts",
    title: "Posts",
    items: [
  { href: "https://mes.fm/freemason-flat-earther", title: "Freemason Flat Earther? Cameron ThoMASON with Username @holisticnut33 🫓🌚👀" },
  { href: "https://mes.fm/tim-pool-flat-earth-dave-clowns", title: "Tim Pool Interviews Flat Earth Dave — Not Even His Lowest Interview" },
  { href: "https://mes.fm/richard-gage-flat-earth", title: "Mr. Richard Gage Doesn't Know if the Earth Is Round or Flat" },
    ],
  },
];

// Copied from the "Debunking Flat Earth" list of mes.fm/links (build_links_page.py SECTIONS, 2026-12-07); keep the two in step by hand.
export const IMPORTANT_LINKS_HTML = `<ul>
<li><a href="https://www.youtube.com/playlist?list=PLai3U8-WIK0HUyOvHJiyX74GmJ79exCkh">Debunking Flat Earth playlist</a> &mdash; MES videos on the shape of the Earth.</li>
<li><a href="https://mes.fm/earth-curvature-calculator">Earth Curvature Calculator</a> &mdash; Drop, horizon and hidden height for any distance.</li>
<li><a href="http://walter.bislins.ch/bloge/index.asp?page=Advanced+Earth+Curvature+Calculator">Advanced Earth Curvature Calculator</a> &mdash; With refraction, by Walter Bislin.</li>
<li><a href="https://dizzib.github.io/earth/curve-calc/?d0=30&amp;h0=100&amp;unit=imperial">Hidden Object Calculator</a></li>
<li><a href="https://www.desmos.com/calculator/rdxkvozgh4">Desmos curvature calculator</a></li>
<li><a href="https://flatearth.ws">FlatEarth.ws</a> &mdash; Mainstream answers to flat-earth claims.</li>
<li><a href="https://x.com/NonsenseFlat">Fighting Stupidity @NonsenseFlat</a></li>
<li><a href="https://www.youtube.com/@DaveMcKeegan">Dave McKeegan</a> &mdash; YouTube channel debunking flat earth and moon-landing claims.</li>
<li><a href="https://t.me/meslinks/22225">Helicopter flying over the horizon</a> &mdash; Curvature proof. &middot; <a href="https://www.metabunk.org/threads/stephen-hawkings-genius-helicopter-demonstration-of-lake-curvature.7834/">Note on the video editing</a></li>
<li><a href="https://t.me/meslinks/22236">Laser at a boat on a curved lake</a></li>
<li><a href="https://youtu.be/vhft0h9GLF0">Cars rising above the horizon on a bridge</a></li>
<li><a href="https://youtu.be/HeURyLNUe1Y">Curved horizon through a telescope</a> &middot; <a href="https://youtu.be/kADO7nkt-rk">Another example</a></li>
<li><a href="https://www.metabunk.org/threads/soundly-proving-the-curvature-of-the-earth-at-lake-pontchartrain.8939/">Curved water under a bridge (Lake Pontchartrain)</a></li>
<li><a href="https://youtu.be/rq7MzHKDuqE">Planes flying below the horizon</a></li>
<li><a href="https://youtu.be/2z291HWPNtc">Homemade gyrocompass (Earth rotation)</a></li>
<li><a href="https://t.me/meslinks/22018">MES email to Andrew Kaufman, Part 1</a> &middot; <a href="https://t.me/meslinks/22020">Part 2</a></li>
</ul>
`;
