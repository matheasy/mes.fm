// Content for mes.fm/911spooks ("9/11 Spooks") and its Posts + Videos pages. Hand-maintained; read by build.mjs.
//
// Add new items at the TOP of a list (newest first) and run `npm run build`. Item shape:
//   { href, title }   a mes.fm mirror page (thumbnail + "Watch on:" row scraped and cached in link-meta.json)
// Posts = the former "Spooks" section of mes.fm/911; Videos = two videos moved from mes.fm/911-videos.

export const SECTIONS = [
  {
    id: "911spooks-posts",
    title: "Posts",
    items: [
      { href: "https://mes.fm/clay-wright-adam-eisenberg-walls-text", title: "9/11 Spooks Clay Wright and Adam Eisenberg's Walls of Text", who: "claywright eisenberg chandler revisionist" },
      { href: "https://mes.fm/jerm-warfare-911-spook", title: "Jerm Warfare says he's not a 9/11 spook (he is)", who: "jerm revisionist" },
      { href: "https://mes.fm/richard-gage-lost-family", title: "Richard Gage chose 9/11 disinfo over his marriage", who: "gage" },
      { href: "https://mes.fm/david-hughes-ai-ambulance", title: "David Hughes fake 9/11 response with fake AI images", who: "hughes offguardian revisionist bob" },
      { href: "https://mes.fm/stew-peters-domestic-abuse", title: "Stew Peters Troubled Past, including Domestic Abuse" },
      { href: "https://mes.fm/ashton-forbes-rolling-stone", title: "Rolling Stone Wrote an Article on Ashton Forbes 😅", who: "ashton" },
      { href: "https://mes.fm/spooks-news-nov-2026", title: "Spooky News Checkup: Ashton Forbes, 9/11 Revisionist, Off-Guardian wildin'", who: "ashton revisionist offguardian hughes" },
      { href: "https://mes.fm/david-hughes-fetzer-2.0", title: "Dear Dr. David A. Fetzer...", who: "hughes fetzer" },
      { href: "https://mes.fm/mh370-litmus-spooks", title: "MH370 Teleportation Cartoons are a Litmus Test for Spooks", who: "bob revisionist" },
      { href: "https://mes.fm/abby-martin-911-spook", title: "Abby Martin Outed Herself as a 9/11 Spook as Far Back as 2012" },
      { href: "https://mes.fm/911-revisionist-slander-mes", title: "9/11 Revisionist Slanders MES", who: "revisionist bob ryan" },
      { href: "https://mes.fm/energy-vampire", title: "Disinfo Agents Literally Are Energy Vampires 😂😅😳" },
      { href: "https://mes.fm/offguardian-911-spooks", title: "Another 9/11 Spook Outs Themselves: The OffGuardian X Account" },
      { href: "https://mes.fm/911-spammer-dust-baggie", title: "9/11 Revisionist Spammin' Dust Baggie Nonsense", who: "revisionist bob" },
      { href: "https://mes.fm/911-spook-ryan-banister", title: "9/11 Spooky Drama: Ryan Banister Wildin'" },
      { href: "https://mes.fm/hughes-911-spammer-ryan-spooks", title: "9/11 Brings Out the Spooks: David Hughes, 9/11 Revisionist, Ryan Bannister" },
      { href: "https://mes.fm/bg-notes", title: "Bob Greenyer's Claims About Dr. Judy Wood & 9/11" },
      { href: "https://mes.fm/norman-patricia-ai-email", title: "9/11 Jersey Girl Patricia Casazza's Bizarre AI Generated Email to MES", who: "revisionist" },
      { href: "https://mes.fm/911-revisionist-spammer", title: "9/11 Revisionist = 9/11 Spammer" },
      { href: "https://mes.fm/911revisited-blocks-mes", title: "Norman aka 9/11 Revisited Blocked MES on X" },
      { href: "https://mes.fm/andrew-mason-clown", title: "New 9/11 Disinfo Spook Dropped: Andrew Mason" },
    ],
  },
  {
    id: "911spooks-videos",
    title: "Videos",
    items: [
      { href: "https://mes.fm/adam-eisenberg-thermite-disinfo", title: "Alleged 9/11 Pentagon Adam Eisenberg wildin' and pushin' thermite nonsense", who: "eisenberg" },
      { href: "https://mes.fm/david-chandler-not-seismologist", title: "David Chandler is NOT a seismologist 🤡🤡🤡🤡🤡🤡", who: "chandler gage revisionist" },
      { title: "Dr. Judy Wood asks: What does a dust baggie have to do with what happened to the towers on 9/11?", image: "https://i.ytimg.com/vi/5OHeLE6DiM8/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=5OHeLE6DiM8"], ["Notes", "https://mes.fm/judy-wood-dust-baggie-question"], ["Hive", "https://peakd.com/@mestruth/dr-judy-wood-asks-what-does-584"], ["3Speak", "https://3speak.tv/watch?v=mestruth/dr-judy-wood-asks-what-does-584"], ["Telegram", "https://t.me/meslinks/35229"]], who: "bob revisionist" },
      { href: "https://mes.fm/james-corbett-judy-wood-questions", title: "James Corbett dodging questions about Dr. Judy Wood \ud83e\udd21\ud83d\ude24", who: "corbett" },
      { href: "https://mes.fm/richard-gage-gatekeeper", title: "Richard Gage: \"We Are Necessarily Gatekeepers\" of 9/11 Truth 🤡" },
      { href: "https://mes.fm/richard-gage-flat-earth", title: "Mr. Richard Gage Doesn't Know if the Earth Is Round or Flat" },
      { href: "https://mes.fm/ashton-forbes-letter", title: "Highlights from the Letter that Ashton Forbes Totally Didn't Write to Himself" },
    ],
  },
];

export const IMPORTANT_LINKS_HTML = `<ul>
<li><a href="/911">MES 9/11 Truth</a>: videos, posts and the #911Truth series</li>
<li><a href="/livestreams#911">MES 9/11 Livestreams</a></li>
<li><a href="/bg">Bob Greenyer (BG)</a></li>
</ul>
`;
