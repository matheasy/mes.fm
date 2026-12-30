// Content for mes.fm/crypto ("MES Crypto"), its Posts page mes.fm/crypto-posts and the Blockchain Tutorials page mes.fm/blockchain-tutorials (the YouTube playlist PLai3U8-WIK0Fgp_lR0a0rscxWYrHARtkN in playlist order, minus MES Livestream 72, which is the Livestreams tile -> /livestreams#blockchain). Hand-maintained; read by build.mjs.
//
// Add a new post at the TOP of the list (newest first) and run `npm run build`. Item shape: { title, image, links: [[label, href], ...] }.
// Then refresh img/crypto-posts-icon.jpg (900x600 crop of the newest post's image) and bump iconVersion in build.mjs PAGES.

export const SECTIONS = [
  {
    id: "crypto-posts",
    title: "Posts",
    items: [
  { title: "New Hive Apps on mes.fm: Hive Comments, Security Check, Encrypted Email, a Key Vault & More (Android Testers Wanted)", image: "https://mes.fm/new-hive-apps/img/share.jpg", links: [["mes.fm", "https://mes.fm/new-hive-apps"], ["Hive", "https://peakd.com/hive-167922/@mes/new-hive-apps-on-mesfm-hive-comments-security-check-encrypted-email-a-key-vault-more-android-testers-wanted-e2q"], ["InLeo", "https://inleo.io/@mes/new-hive-apps-on-mesfm-hive-comments-security-check-encrypted-email-a-key-vault-more-android-testers-wanted-e2q"]] },
  { title: "MES AI Is Now Free for Hive Users: Private On-Device AI, 10 Free Messages a Day, Browser Tasks and More", image: "https://mes.fm/ai-free-features/img/share.jpg", links: [["mes.fm", "https://mes.fm/ai-free-features"], ["InLeo", "https://inleo.io/@mes/mes-ai-is-now-free-for-hive-users-private-ondevice-ai-10-free-messages-a-day-browser-tasks-and-more-jnz"], ["MES AI", "https://mes.fm/ai"]] },
  { title: "Scam Alert: Fake \"Community Reward\" Comments Are Stealing Hive Keys", image: "https://mes.fm/hive-rewards-scam/img/hive-rewards-scam.jpg", links: [["mes.fm", "https://mes.fm/hive-rewards-scam"], ["Hive", "https://peakd.com/hive-167922/@mes/scam-alert-fake-community-reward-comments-are-stealing-hive-keys-55b"], ["InLeo", "https://inleo.io/@mes/scam-alert-fake-community-reward-comments-are-stealing-hive-keys-55b"]] },
  { title: "MES AI: Use Claude, ChatGPT & Grok With Just Your Hive Account (No KYC, No Subscription)", image: "https://mes.fm/ai/img/logo-big.png", links: [["mes.fm", "https://mes.fm/ai-claude-grok-chatgpt"], ["InLeo", "https://inleo.io/@mes/mes-ai-use-claude-chatgpt-grok-with-hive-jea"], ["MES AI", "https://mes.fm/ai"]] },
  { title: "New Hive Games & Apps on mes.fm: Chess, Billiards, Tic-Tac-Toe, Connect Four, Quantum-Safe Backups (Testers Wanted)", image: "https://mes.fm/hive-games-apps/img/hive-games-apps.jpg", links: [["mes.fm", "https://mes.fm/hive-games-apps"], ["Hive", "https://peakd.com/hive/@mes/new-hive-games-apps-on-mesfm-kwv"]] },
  { title: "MES Premium: Remove All Ads on mes.fm for 1 HBD a Month (Plus the Other Hive Features on mes.fm)", image: "https://mes.fm/premium/img/logo-big.png", links: [["mes.fm", "https://mes.fm/hbd-no-ads"], ["Hive", "https://peakd.com/hive-167922/@mes/mes-premium-remove-all-ads-on-mesfm-for-1-hbd-a-month-5y3"]] },
  { title: "I Used Claude AI to Get My Flagged Funds Out of Hyperliquid", image: "https://mes.fm/claude-hyperliquid-flagged-crypto/img/claude-hyperliquid-flagged-crypto.jpg", links: [["mes.fm", "https://mes.fm/claude-hyperliquid-flagged-crypto"]] },
  { title: "Canada's First Stablecoin $CADD Is Live on Solana", image: "https://mes.fm/cadd-stablecoin-solana/img/cadd-stablecoin-solana.jpg", links: [["mes.fm", "https://mes.fm/cadd-stablecoin-solana"]] },
  { title: "3Speak Now Pays Users a 10% Share of Ad Revenue for Watching", image: "https://img.leopedia.io/DQmYC1gpEkjBkby4mqB1xU2SP5Cnv1bvohTQtKzD1kGPjWk/telegram-cloud-photo-size-1-4999448963589021590-y.jpg", links: [["mes.fm", "https://mes.fm/3speak-ad-revenue-sharing"]] },
  { title: "The Top 10 S&P 500 Stocks Are 41% of the Market, and Oil Is at Record Lows Vs. Stocks", image: "https://img.leopedia.io/DQmdvuyozcMSZ2zM1rVXEqXz7Q2YosiM3Gq5Dog4FQGsdSc/telegram-cloud-photo-size-1-4999448963589020306-y.jpg", links: [["mes.fm", "https://mes.fm/stock-market-vs-oil"]] },
  { title: "Crypto News: Alex Jones on Your $XRP and a $320M $BTC Hack", image: "https://mes.fm/alex-jones-xrp-bitcoin/img/crypto-news-1-10Sz8k.jpg", links: [["mes.fm", "https://mes.fm/alex-jones-xrp-bitcoin"]] },
  { title: "The Hyperliquid Crypto Exchange Flagged My Wallet Address", image: "https://img.leopedia.io/DQmNyMvvspTTTFaNxWzjgJDxJ6ZC3fPpsQ3ggDnjGjgToS1/telegram-cloud-photo-size-1-4936468297599880198-y.jpg", links: [["mes.fm", "https://mes.fm/hyperliquid-flagged-address"]] },
    ],
  },
  {
    id: "crypto-tutorials",
    title: "Blockchain Tutorials",
    standalone: [
      { href: "https://www.youtube.com/playlist?list=PLai3U8-WIK0Fgp_lR0a0rscxWYrHARtkN", title: "Blockchain Tutorials Playlist (YouTube)" },
    ],
    items: [
  { title: "Hive Cryptocurrency Overview and How to Sign Up", image: "https://i.ytimg.com/vi/ogxTNlTgyLU/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=ogxTNlTgyLU"], ["mes.fm", "https://mes.fm/hive-crypto-tutorial"], ["3Speak", "https://3speak.tv/watch?v=mes/tdvxnmej"], ["Rumble", "https://rumble.com/v6xsyuc-hive-cryptocurrency-overview-and-how-to-sign-up.html"], ["Odysee", "https://odysee.com/@mes:8/Hive-Crypto:c"], ["BitChute", "https://www.bitchute.com/video/Qwh4jeTqK2cR/"]] },
  { title: "Ⓑ Blockchain: The Big Picture - Part 2: Tokenization", image: "https://i.ytimg.com/vi/_LgCufeCjFI/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=_LgCufeCjFI"], ["Hive", "https://peakd.com/general/@mes/blockchain-the-big-picture-part-2-tokenization"], ["3Speak", "https://3speak.tv/watch?v=mes/fgxnuovm"], ["Rumble", "https://rumble.com/v1rc4bm--blockchain-the-big-picture-part-2-tokenization.html"], ["Odysee", "https://odysee.com/@mes:8/blockchain-the-big-picture-part-2:8"], ["BitChute", "https://www.bitchute.com/video/H9fpPleLUhtB/"]] },
  { title: "Ⓑ Blockchain: The Big Picture - Part 1: What Do You Own?", image: "https://i.ytimg.com/vi/sEkip6F4Mv0/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=sEkip6F4Mv0"], ["Hive", "https://peakd.com/general/@mes/blockchain-the-big-picture-part-1-what-do-you-own"], ["3Speak", "https://3speak.tv/watch?v=mes/azdcrnin"], ["Rumble", "https://rumble.com/v1rcahu--blockchain-the-big-picture-part-1-what-do-you-own.html"], ["Odysee", "https://odysee.com/@mes:8/blockchain-the-big-picture-part-1-what:9"], ["BitChute", "https://www.bitchute.com/video/pzX42CNEdrZC/"]] },
  { title: "Create YouTube Summaries with an AI Agent on the Hive Blockchain in Seconds", image: "https://i.ytimg.com/vi/8VZBrgRL9KA/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=8VZBrgRL9KA"], ["3Speak", "https://3speak.tv/watch?v=mes/xvhwekoe"], ["Rumble", "https://rumble.com/v66m3f4-create-youtube-summaries-with-an-ai-agent-on-the-hive-blockchain-in-seconds.html"], ["Odysee", "https://odysee.com/@mes:8/YouTube-Summaries-AI-Agent-Hive-Blockchain:d"], ["BitChute", "https://www.bitchute.com/video/8KoS9iqk66Xq/"]] },
  { title: "Ⓑ Blockchain Overview: Bitcoin, Cryptocurrency, Cryptography, & Satoshi Nakamoto", image: "https://i.ytimg.com/vi/JaZRcA1Xut0/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=JaZRcA1Xut0"], ["Hive", "https://peakd.com/@mes/blockchain-overview-bitcoin-cryptocurrency-cryptography-and-satoshi-nakamoto"], ["3Speak", "https://3speak.tv/watch?v=mes/jiemzxsm"], ["Rumble", "https://rumble.com/v6lrdpj--blockchain-overview-bitcoin-cryptocurrency-cryptography-and-satoshi-nakamo.html"], ["Odysee", "https://odysee.com/@mes:8/Blockchain-Overview-Bitcoin-Cryptocurrency-Cryptography-Satoshi-Nakamoto:6"], ["BitChute", "https://www.bitchute.com/video/eiWeh5qngUoY/"]] },
  { title: "🔧Custom Browser User Scripts: Unblock Brave Browser from Archive.is", image: "https://i.ytimg.com/vi/Va47UH2k-ww/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=Va47UH2k-ww"], ["Hive", "https://peakd.com/@mes/custom-browser-user-scripts-unblock-brave-browser-from-archive-is"], ["3Speak", "https://3speak.tv/watch?v=mes/nznrfuix"], ["Rumble", "https://rumble.com/v1tcd8g-custom-browser-user-scripts-unblock-brave-browser-from-archive.is.html"], ["Odysee", "https://odysee.com/@mes:8/custom-browser-user-scripts-unblock:d"], ["BitChute", "https://www.bitchute.com/video/Sglizi2CdX37/"]] },
  { title: "Steemit Tutorial: Steem (STEEM), Steem Power (SP), and Steem Dollars (SMD) #GetOnSteem", image: "https://i.ytimg.com/vi/F5f1duDJG9Q/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=F5f1duDJG9Q"], ["BitChute", "https://www.bitchute.com/video/Bshpx5A4Xb7c/"]] },
  { title: "Steemit: Overview: Social Media Platform on Steem Blockchain #GetOnSteem", image: "https://i.ytimg.com/vi/1RBzUDRScyQ/maxresdefault.jpg", links: [["YouTube", "https://www.youtube.com/watch?v=1RBzUDRScyQ"], ["Hive", "https://peakd.com/@mes/video-notes-steemit-overview-social-media-platform-on-steem-blockchain-getonsteem"], ["BitChute", "https://www.bitchute.com/video/GPCu61EXpFwu/"]] },
    ],
  },
];

export const IMPORTANT_LINKS_HTML = `<ul>
<li><a href="https://mes.fm/crypto-explorer">MES Crypto Explorer</a>: look up any XRP, Hive or Bitcoin account</li>
<li><a href="https://mes.fm/hive-crypto-tutorial">Hive Overview and How to Sign Up</a></li>
<li><a href="https://www.youtube.com/playlist?list=PLai3U8-WIK0Fgp_lR0a0rscxWYrHARtkN">Blockchain Tutorials</a></li>
<li style="margin-left: 20px;">The Big Picture: <a href="https://peakd.com/general/@mes/blockchain-the-big-picture-part-1-what-do-you-own">Part 1</a> - <a href="https://peakd.com/general/@mes/blockchain-the-big-picture-part-2-tokenization">Part 2</a></li>
<li style="margin-left: 20px;"><a href="https://mes.fm/blockchain-playlist">mes.fm/blockchain</a></li>
<li><a href="https://mes.fm/impermanent-loss-calculator">Impermanent Loss Calculator</a></li>
<li style="margin-left: 20px;"><a href="https://1drv.ms/x/s!As32ynv0LoaIisMDKnAmCMwfUFzs6w">Excel spreadsheet</a></li>
<li><a href="https://mes.fm/portfolio">Crypto Portfolio &amp; Gains Tracker</a></li>
<li>Hive Dapps</li>
<li style="margin-left: 20px;"><a href="https://whosaidwhat.snapie.io/">WhoSaidWhat</a></li>
<li style="margin-left: 20px;"><a href="https://mywalletshistory.vercel.app/">Hive Wallet History (Tax helper tool)</a></li>
</ul>
`;
