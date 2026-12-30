// Content for mes.fm/conspiracy and its section pages. Hand-maintained; read by build.mjs.
//
// mes.fm/conspiracy used to be a flat page with Posts/Videos card grids and a link list. It is now a tile hub
// like mes.fm/911 and mes.fm/hutchison (build.mjs is cloned from 911/build.mjs): one icon tile each for
// Posts and Videos, linking to mes.fm/conspiracy-posts and mes.fm/conspiracy-videos. Add new things at the
// TOP of the right section (newest first) and run `npm run build`.
//
// Item shapes (same as mes.fm/911/sections.mjs):
//   { href, title }                                 a mes.fm mirror page: thumbnail + excerpt scraped at build
//                                                   time and cached in link-meta.json
//   { title, image, links: [[label, href], ...] }   everything spelled out

export const SECTIONS = [
  {
    id: "conspiracy-posts",
    title: "Posts",
    items: [
  { href: "https://mes.fm/usa-bombs-cuba", title: "WW3 Checkup: USA Bombs Cuba, and Trump Accuses Cuba of Funding Black Lives Matter 💣🇨🇺", image: "https://mes.fm/usa-bombs-cuba/img/trump-cuba-black-lives-matter-minnesota.jpg" },
  { href: "https://mes.fm/wesley-clark-ai-911-2027", title: "Gen. Wesley Clark Warns of a \"9/11 of AI\" in 2027 + His 2007 \"7 Countries in 5 Years\" Memo" },
  { href: "https://mes.fm/shooter-swastika-islamic-center", title: "Alleged Teen Shooter at a Milwaukee Islamic Center Wore Body Armor with a Swastika and Livestreamed It 🤔", image: "https://mes.fm/shooter-swastika-islamic-center/img/cnn-swastika-body-armor.jpg" },
  { href: "https://mes.fm/freemason-flat-earther", title: "Freemason Flat Earther? Cameron ThoMASON with Username @holisticnut33 🫓🌚👀" },
  { href: "https://mes.fm/space-hands-race", title: "Space Arms Race Commander Rockin' the Illuminati Space Hands Sign 🛰🛸🫶👀", image: "https://mes.fm/space-hands-race/img/space-hands-race.jpg" },
  { href: "https://mes.fm/yuri-bezmenov-ideological-subversion-quote", title: "Yuri Bezmenov: the goal of ideological subversion is to change your perception of reality", image: "https://mes.fm/yuri-bezmenov-ideological-subversion-quote/img/thumb.jpg" },
  { href: "https://mes.fm/dennis-hastert-pedo-speaker-house", title: "Dennis Hastert: Child Molester and 2nd in Line to the Presidency" },
  { href: "https://mes.fm/stew-peters-domestic-abuse", title: "Stew Peters Troubled Past, including Domestic Abuse" },
  { href: "https://mes.fm/telegram-founder-hands", title: "Telegram Founder Rockin' the Illuminati Hand Sign 👐👀" },
  { href: "https://mes.fm/33-countries-supplies", title: "33 Countries Tell Citizens to Stockpile Emergency Supplies 🌚" },
  { href: "https://mes.fm/trump-stephen-a-smith-obama", title: "Trump Tells Future President Stephen A. Smith He Can Beat Obama" },
  { href: "https://mes.fm/ashton-forbes-rolling-stone", title: "Rolling Stone Wrote an Article on Ashton Forbes 😅" },
  { href: "https://mes.fm/spooks-news-nov-2026", title: "Spooky News Checkup: Ashton Forbes, 9/11 Revisionist, Off-Guardian wildin'" },
  { href: "https://mes.fm/telegram-database", title: "Made a Sortable Database of All My Telegram Posts (26,000+ and Counting) 🤯💯" },
  { href: "https://mes.fm/projectbluebeam-news-nov-2026", title: "Project Blue Beam News: Politics talkin' UFOs and Aliens 🛸👽" },
  { href: "https://mes.fm/richmond-elections-sticker-2026", title: "Local Elections Requiring a Mandatory Mark of the BC, Canada Voting Sticker" },
  { href: "https://mes.fm/stephen-smith-jerry-jones-cowboys", title: "Future President Stephen A. Smith Sitting Next to Jerry Jones, Owner of the Dallas Cowboys" },
  { href: "https://mes.fm/stephen-smith-trump-dinner", title: "Future President Stephen A. Smith Having Dinner with Trump at the White House" },
  { title: "Tucker Carlson Jumps on the MH370 Teleportation Cartoons Bandwagon", image: "https://snipboard.io/qyuA5S.jpg", links: [["mes.fm", "https://mes.fm/tucker-carlson-mh370-cartoons"]] },
  { href: "https://mes.fm/us-ambassador-thornhill-human-trafficking", title: "New US Ambassador on Human Trafficking Is Lookin' Very... Human" },
  { title: "Is Drew Ponder Ashton Forbes' AI MH370 Spam Bot?", image: "https://img.leopedia.io/DQme9Zc6tLWjeJwJLbWAqV6vgUp2B3QMP8pwKSFk2mLLJSi/telegram-cloud-photo-size-1-5062375328306632663-y.jpg", links: [["mes.fm", "https://mes.fm/mh370-drew-ponder-spammer"]] },
  { href: "https://mes.fm/alex-jones-steven-greer-live", title: "Alex Jones Teams Up with UFO Expert Steven Greer" },
  { href: "https://mes.fm/humanoid-robot-soldiers-ukraine", title: "USA Delivers Humanoid Robot Soldiers to Ukraine" },
  { href: "https://mes.fm/hands-dan-dicks-carney-bloomberg-connolly", title: "Illuminati Hands: Dan Dicks, Mark Carney, Mike Bloomberg, Catherine Connolly" },
  { href: "https://mes.fm/trump-aliens-war-moon", title: "MES Alt-News Checkup — Trump Teaming Up with Aliens to Fight a War on the Moon?" },
  { href: "https://mes.fm/alex-jones-ashton-forbes-clowns", title: "Ashton Forbes and Alex Jones Team Up to Become the Most Unstoppable Clownish Force" },
  { href: "https://mes.fm/tim-pool-flat-earth-dave-clowns", title: "Tim Pool Interviews Flat Earth Dave — Not Even His Lowest Interview" },
  { href: "https://mes.fm/ufo-iran-2026-1976", title: "UFO Spotted in Iran in September 2026 and 1976" },
  { href: "https://mes.fm/bob-greenyer-con-man-subscriber", title: "Bob Greenyer's Subscriber Calls Him a Rich Fake Con Man" },
  { href: "https://mes.fm/stock-market-vs-oil", title: "The Top 10 S&P 500 Stocks Are 41% of the Market, and Oil Is at Record Lows Vs. Stocks" },
  { href: "https://mes.fm/rudy-giuiliani-medal-cross-dress-trump", title: "Trump Gives Cross-Dressing BFF Rudy Giuliani a Presidential Medal of Freedom" },
  { href: "https://mes.fm/swim-iran-nukes", title: "MES Goes Undercover to Check If Iran Built Underwater Mini-Nukes" },
  { href: "https://mes.fm/eyesiswatchin-donate", title: "EyesIsWatchin Update" },
  { href: "https://mes.fm/debt-military-iran-war", title: "Jerusalem Post: Forgive Debt to Enlist a Million Troops for an Iran Ground War" },
  { href: "https://mes.fm/news-ww3-moon", title: "MES News Checkup — Has WW3 Started Already?" },
  { href: "https://mes.fm/boy-dress-amputee-ad", title: "BC Children's Hospital Foundation Ad: A Brown Boy in a Dress with an Amputee Leg" },
  { href: "https://mes.fm/bill-gates-ai-warning", title: "Jeffrey Epstein's Friend Bill Gates Warns of AI Gettin' Too Powerful" },
  { href: "https://mes.fm/hyperliquid-flagged-address", title: "The Hyperliquid Crypto Exchange Flagged My Wallet Address" },
  { href: "https://mes.fm/lightning-forest-fires", title: "Lightning Causin' Forest Fires" },
    ],
  },
  {
    id: "conspiracy-videos",
    title: "Videos",
    items: [
  { href: "https://mes.fm/space-shuttle-columbia-disaster-shook-house", title: "Space Shuttle Columbia Disaster Shook a House on Earth 🌪️🏠🚀", image: "https://mes.fm/space-shuttle-columbia-disaster-shook-house/img/thumb.jpg" },
  { href: "https://mes.fm/energy-vampire", title: "Disinfo Agents Literally Are Energy Vampires 😂😅😳" },
  { href: "https://mes.fm/president-stephen-a-smith", title: "Stephen A. Smith Possibly Alluding to His Presidential Bid" },
  { href: "https://mes.fm/ashton-forbes-letter", title: "Highlights from the Letter that Ashton Forbes Totally Didn't Write to Himself" },
    ],
  },
];

export const IMPORTANT_LINKS_HTML = `<ul>
<li><a href="https://peakd.com/c/hive-106474">HIVE community</a></li>
<li><a href="https://www.reddit.com/r/ConspiracyMES/">Reddit r/ConspiracyMES</a></li>
<li>X Threads</li>
<li style="margin-left: 20px;"><a href="https://x.com/MathEasySolns/status/1717628655034306592">War with Iran</a></li>
<li style="margin-left: 20px;"><a href="https://x.com/MathEasySolns/status/1668341949697515520">Shooters hearing voices</a></li>
<li><a href="https://www.youtube.com/playlist?list=PLai3U8-WIK0E1tEkmKt1E-8rlSzzpcb8y">Crop Circles playlist</a></li>
<li><a href="https://www.bitchute.com/channel/LzzSQpmQ4HUK/">EyesIsWatchin</a></li>
<li><a href="https://t.me/methylstopdocumentaries">Methyl's Top Documentaries</a></li>
</ul>
`;
