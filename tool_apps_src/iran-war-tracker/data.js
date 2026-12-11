/* MES Iran War Tracker: the hand-entered data (each item = a published report + its link). Edit here, keep wording neutral, then run
   node tool_apps_src/iran-war-tracker-tests.js and rebuild (build_tool_apps.py --only=iran-war-tracker,... --apply; bump js_v).
   events: {id, date, by (us|israel|us+israel|iran|iran-allied), place, cc, lat, lon, type, desc, src, srcName}; one row per place per day.
   Coordinates are the named town / site (approximate). phases: war: true = shaded on the charts. */
(function (root) {
	var DATA = {
		"checked": "2026-12-10",
		"phases": [
			{
				"from": "2025-06-13",
				"to": "2025-06-24",
				"label": "June 2025 war (12 days); the US struck three nuclear sites on 22 June",
				"src": "https://en.wikipedia.org/wiki/Twelve-Day_War",
				"war": true
			},
			{
				"from": "2025-06-24",
				"to": "2026-02-27",
				"label": "Ceasefire after the June 2025 war",
				"src": "https://www.aljazeera.com/news/2025/6/23/flares-over-qatars-doha-explosions-heard-amid-us-israel-iran-conflict"
			},
			{
				"from": "2026-02-28",
				"to": "2026-04-07",
				"label": "2026 war: US–Israeli strikes on Iran and Iranian strikes on Israel, US bases and Gulf states",
				"src": "https://tribune.com.pk/story/2613315/timeline-how-the-us-israel-war-with-iran-unfolded-over-108-days",
				"war": true
			},
			{
				"from": "2026-04-08",
				"to": "2026-04-20",
				"label": "Two-week US–Iran ceasefire brokered by Pakistan",
				"src": "https://tribune.com.pk/story/2613315/timeline-how-the-us-israel-war-with-iran-unfolded-over-108-days"
			},
			{
				"from": "2026-04-21",
				"to": "2026-06-16",
				"label": "Ceasefire extended, with some exchanges of fire",
				"src": "https://en.wikipedia.org/wiki/2026_Iran_war"
			},
			{
				"from": "2026-06-17",
				"to": "2026-07-07",
				"label": "Islamabad memorandum signed; blockade lifted",
				"src": "https://www.middleeasteye.net/explainers/us-iran-peace-deal-memorandum-six-things-learned"
			},
			{
				"from": "2026-07-08",
				"to": "2026-08-31",
				"label": "Ceasefire declared over after attacks on ships; US strikes and the blockade resumed",
				"src": "https://www.newarab.com/news/us-iran-ceasefire-over-everything-we-know-so-far",
				"war": true
			},
			{
				"from": "2026-09-01",
				"to": null,
				"label": "Renewed attacks on shipping and bases, US strikes near Hormuz; Qatar and Oman mediating",
				"src": "https://en.wikipedia.org/wiki/2026_Iran_war",
				"war": true
			},
			{
				"from": "2026-04-13",
				"to": "2026-06-18",
				"label": "US naval blockade of Iranian ports",
				"src": "https://www.centcom.mil/MEDIA/PUBLIC-RELEASES/Article/4542098/us-forces-to-resume-naval-blockade-against-iran/"
			}
		],
		"events": [
			{
				"id": "2025-06-13-natanz-enrichment-site",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "Israel struck Iran's main enrichment site at Natanz; the IAEA chief said the above-ground section was destroyed, according to AP.",
				"src": "https://www.pbs.org/newshour/world/israel-attacks-iran-killing-at-least-2-military-officers",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-13-tehran",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Tehran",
				"cc": "IR",
				"lat": 35.689,
				"lon": 51.389,
				"type": "military",
				"desc": "Israeli strikes in Tehran reportedly killed senior commanders including armed forces chief Mohammad Bagheri and IRGC head Hossein Salami, according to AP.",
				"src": "https://www.pbs.org/newshour/world/israel-attacks-iran-killing-at-least-2-military-officers",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-13-isfahan-nuclear-site",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "The Israeli military said it struck the Isfahan nuclear site; the IAEA later reported four structures damaged, including the uranium conversion facility (city coordinates).",
				"src": "https://www.globalsecurity.org/wmd/library/news/iran/2025/iran-250613-idf15.htm",
				"srcName": "IDF via GlobalSecurity"
			},
			{
				"id": "2025-06-13-ramat-gan",
				"date": "2025-06-13",
				"by": "iran",
				"place": "Ramat Gan",
				"cc": "IL",
				"lat": 32.068,
				"lon": 34.824,
				"type": "city",
				"desc": "Iranian ballistic missile barrages hit buildings in central Israel; a woman was reported killed in Ramat Gan.",
				"src": "https://www.timesofisrael.com/iran-launches-barrages-of-ballistic-missiles-at-israel-hits-buildings-in-countrys-center/",
				"srcName": "Times of Israel"
			},
			{
				"id": "2025-06-14-rishon-lezion",
				"date": "2025-06-14",
				"by": "iran",
				"place": "Rishon LeZion",
				"cc": "IL",
				"lat": 31.964,
				"lon": 34.804,
				"type": "city",
				"desc": "Overnight Iranian missile strikes on central Israel reportedly killed at least one person in Rishon LeZion and injured dozens.",
				"src": "https://pravda.com.ua/eng/news/2025/06/14/7517087",
				"srcName": "Ukrainska Pravda"
			},
			{
				"id": "2025-06-14-tamra",
				"date": "2025-06-14",
				"by": "iran",
				"place": "Tamra",
				"cc": "IL",
				"lat": 32.853,
				"lon": 35.198,
				"type": "city",
				"desc": "An Iranian missile hit a home in Tamra, killing four women of one family, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2025/09/04/iran-missile-strikes-on-israeli-civilians-likely-war-crimes",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2025-06-14-kermanshah-missile-base",
				"date": "2025-06-14",
				"by": "israel",
				"place": "Kermanshah missile base",
				"cc": "IR",
				"lat": 34.314,
				"lon": 47.065,
				"type": "missile",
				"desc": "An Israeli attack on a military base in Kermanshah was reported confirmed.",
				"src": "https://www.iranintl.com/en/202506148224",
				"srcName": "Iran International"
			},
			{
				"id": "2025-06-14-south-pars-phase-14-gas-facility",
				"date": "2025-06-14",
				"by": "israel",
				"place": "South Pars Phase 14 gas facility",
				"cc": "IR",
				"lat": 27.476,
				"lon": 52.611,
				"type": "energy",
				"desc": "Israeli drones reportedly damaged South Pars Phase 14 onshore gas processing, Israel's first strike on Iran's oil and gas sector in the war (coordinates of Asaluyeh).",
				"src": "https://www.aljazeera.com/news/2025/6/15/which-iranian-oil-and-gas-fields-has-israel-hit-and-why-do-they-matter",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-14-shahran-oil-depot-tehran",
				"date": "2025-06-14",
				"by": "israel",
				"place": "Shahran oil depot, Tehran",
				"cc": "IR",
				"lat": 35.776,
				"lon": 51.297,
				"type": "energy",
				"desc": "Israel struck the Shahran fuel depot in Tehran, according to Iran's Petroleum Ministry, which said the damage was limited.",
				"src": "https://www.intellinews.com/breaking-israel-strikes-oil-depot-in-shahran-and-fuel-tank-in-western-tehran-386041",
				"srcName": "bne IntelliNews"
			},
			{
				"id": "2025-06-15-bat-yam",
				"date": "2025-06-15",
				"by": "iran",
				"place": "Bat Yam",
				"cc": "IL",
				"lat": 32.017,
				"lon": 34.75,
				"type": "city",
				"desc": "An Iranian missile hit an apartment building in Bat Yam, killing nine people including three children, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2025/09/04/iran-missile-strikes-on-israeli-civilians-likely-war-crimes",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2025-06-15-rehovot-weizmann-institute",
				"date": "2025-06-15",
				"by": "iran",
				"place": "Rehovot (Weizmann Institute)",
				"cc": "IL",
				"lat": 31.907,
				"lon": 34.809,
				"type": "city",
				"desc": "An Iranian missile impact in Rehovot reportedly wounded 42 people and damaged the Weizmann Institute, according to FDD's Long War Journal.",
				"src": "https://www.longwarjournal.org/archives/2025/06/iranian-drone-and-missile-attacks-against-israel-june-13-16-2025.php",
				"srcName": "FDD's Long War Journal"
			},
			{
				"id": "2025-06-15-mashhad-airport",
				"date": "2025-06-15",
				"by": "israel",
				"place": "Mashhad airport",
				"cc": "IR",
				"lat": 36.235,
				"lon": 59.641,
				"type": "air-base",
				"desc": "The Israeli military said it hit a refuelling aircraft at Mashhad airport; Iranian state media said the runway was not damaged.",
				"src": "https://www.criticalthreats.org/briefs/iran-updates/iran-special-report-strikes-on-iran-june-15-2025-evening-edition",
				"srcName": "Critical Threats (ISW/AEI)"
			},
			{
				"id": "2025-06-16-bazan-refinery-haifa",
				"date": "2025-06-16",
				"by": "iran",
				"place": "Bazan refinery, Haifa",
				"cc": "IL",
				"lat": 32.803,
				"lon": 35.05,
				"type": "energy",
				"desc": "An Iranian missile struck the Bazan refinery complex in Haifa Bay; three employees were reported killed and operations were shut down.",
				"src": "https://www.ynetnews.com/article/sko2q36qex",
				"srcName": "Ynet"
			},
			{
				"id": "2025-06-16-irib-state-tv-headquarters-tehran",
				"date": "2025-06-16",
				"by": "israel",
				"place": "IRIB state TV headquarters, Tehran",
				"cc": "IR",
				"lat": 35.781,
				"lon": 51.419,
				"type": "government",
				"desc": "Israel struck Iran's state broadcaster during a live broadcast; the CPJ reported one journalist and one media worker killed.",
				"src": "https://www.npr.org/2025/06/16/nx-s1-5434860/israel-iran-conflict",
				"srcName": "NPR"
			},
			{
				"id": "2025-06-19-arak-khondab-heavy-water-reactor",
				"date": "2025-06-19",
				"by": "israel",
				"place": "Arak (Khondab) heavy water reactor",
				"cc": "IR",
				"lat": 34.373,
				"lon": 49.241,
				"type": "nuclear",
				"desc": "Israel said it struck the Arak heavy water reactor; the IAEA said the reactor was not operating and held no nuclear material.",
				"src": "https://www.click2houston.com/news/world/2025/06/19/irans-arak-heavy-water-reactor-hit-by-an-israeli-airstrike-was-part-of-tehrans-nuclear-deal/",
				"srcName": "AP via KPRC"
			},
			{
				"id": "2025-06-19-soroka-medical-center-beersheba",
				"date": "2025-06-19",
				"by": "iran",
				"place": "Soroka Medical Center, Beersheba",
				"cc": "IL",
				"lat": 31.258,
				"lon": 34.8,
				"type": "city",
				"desc": "An Iranian ballistic missile struck Soroka Medical Center in Beersheba, injuring dozens according to reports.",
				"src": "https://www.euronews.com/2025/06/19/iranian-missiles-hit-southern-israels-largest-hospital-injuring-dozens",
				"srcName": "Euronews"
			},
			{
				"id": "2025-06-20-tabriz-missile-sites",
				"date": "2025-06-20",
				"by": "israel",
				"place": "Tabriz missile sites",
				"cc": "IR",
				"lat": 38.08,
				"lon": 46.292,
				"type": "missile",
				"desc": "The Israeli military said more than 25 jets struck missile storage and launch sites in the Tabriz and Kermanshah areas.",
				"src": "https://www.globalsecurity.org/wmd/library/news/iran/2025/iran-250620-idf03.htm",
				"srcName": "IDF via GlobalSecurity"
			},
			{
				"id": "2025-06-21-isfahan-nuclear-site",
				"date": "2025-06-21",
				"by": "israel",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "Israel carried out a second strike on the Isfahan nuclear site, according to reports (city coordinates).",
				"src": "https://www.aljazeera.com/news/2025/6/21/israel-strikes-irans-isfahan-nuclear-site-buildings-on-fire-in-tel-aviv",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-22-fordow-enrichment-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Fordow enrichment site",
				"cc": "IR",
				"lat": 34.885,
				"lon": 50.996,
				"type": "nuclear",
				"desc": "The US struck Fordow, named by President Trump as the main target; the Pentagon said 14 bunker-buster bombs were used on Natanz and Fordow.",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-22-natanz-enrichment-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "The US struck Natanz as one of three Iranian nuclear sites; Iran's atomic agency confirmed the hits.",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-22-isfahan-nuclear-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "The US struck the Isfahan nuclear site as one of three Iranian nuclear sites, according to the White House and Iran's atomic agency (city coordinates).",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-23-al-udeid-air-base",
				"date": "2025-06-23",
				"by": "iran",
				"place": "Al Udeid Air Base",
				"cc": "QA",
				"lat": 25.117,
				"lon": 51.315,
				"type": "air-base",
				"desc": "Iran fired missiles at the US base at Al Udeid in retaliation for the US strikes; Qatar said they were intercepted and no injuries were reported.",
				"src": "https://www.aljazeera.com/news/2025/6/23/iran-attacks-us-air-base-in-qatar-what-we-know-so-far",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-23-evin-prison-tehran",
				"date": "2025-06-23",
				"by": "israel",
				"place": "Evin prison, Tehran",
				"cc": "IR",
				"lat": 35.796,
				"lon": 51.387,
				"type": "government",
				"desc": "Israeli strikes hit Evin prison; Iran's judiciary said 71 people were killed.",
				"src": "https://www.nbcnews.com/world/middle-east/irans-judiciary-says-least-71-killed-israels-attack-tehrans-notorious-rcna215782",
				"srcName": "NBC News"
			},
			{
				"id": "2025-06-24-beersheba",
				"date": "2025-06-24",
				"by": "iran",
				"place": "Beersheba",
				"cc": "IL",
				"lat": 31.252,
				"lon": 34.791,
				"type": "city",
				"desc": "An Iranian missile hit an apartment block in Beersheba hours before the ceasefire, killing four people according to Magen David Adom.",
				"src": "https://www.israelhayom.com/2025/06/24/the-walls-collapsed-4-killed-in-direct-hit-on-beersheba-apartment-block/",
				"srcName": "Israel Hayom"
			},
			{
				"id": "2026-02-28-supreme-leader-s-compound-tehran",
				"date": "2026-02-28",
				"by": "israel",
				"place": "Supreme Leader's compound, Tehran",
				"cc": "IR",
				"lat": 35.689,
				"lon": 51.389,
				"type": "government",
				"desc": "Supreme Leader Ali Khamenei was reported killed in a strike on his Tehran compound, which a source told NPR was carried out by Israel (city coordinates).",
				"src": "https://www.npr.org/2026/02/28/nx-s1-5730158/israel-iran-strikes-trump",
				"srcName": "NPR"
			},
			{
				"id": "2026-02-28-girls-school-minab",
				"date": "2026-02-28",
				"by": "us",
				"place": "Girls' school, Minab",
				"cc": "IR",
				"lat": 27.148,
				"lon": 57.08,
				"type": "city",
				"desc": "A strike hit a girls' elementary school in Minab; Amnesty International attributed it to the US and said 156 people were killed, including 120 children (early Iranian reports blamed Israel).",
				"src": "https://www.amnesty.org/en/latest/news/2026/03/usa-iran-those-responsible-for-deadly-and-unlawful-us-strike-on-school-that-killed-over-100-children-must-be-held-accountable/",
				"srcName": "Amnesty International"
			},
			{
				"id": "2026-02-28-us-navy-fifth-fleet-base-juffair",
				"date": "2026-02-28",
				"by": "iran",
				"place": "US Navy Fifth Fleet base, Juffair",
				"cc": "BH",
				"lat": 26.212,
				"lon": 50.607,
				"type": "military",
				"desc": "Iranian missiles struck near the US Fifth Fleet headquarters in Bahrain; Bahrain said a service centre at the base was hit.",
				"src": "https://www.military.com/feature/2026/02/28/attack-us-navy-fifth-fleet-headquarters-bahrain.html",
				"srcName": "Military.com"
			},
			{
				"id": "2026-03-01-port-shuaiba",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Port Shuaiba",
				"cc": "KW",
				"lat": 29.036,
				"lon": 48.161,
				"type": "military",
				"desc": "An Iranian drone hit a US command centre at Port Shuaiba, killing six US Army Reserve soldiers, according to the Pentagon.",
				"src": "https://www.pbs.org/newshour/nation/pentagon-identifies-4-of-6-u-s-soldiers-killed-in-iran-war-by-drone-strike-in-kuwait",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2026-03-01-beit-shemesh",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Beit Shemesh",
				"cc": "IL",
				"lat": 31.747,
				"lon": 34.989,
				"type": "city",
				"desc": "An Iranian ballistic missile hit a residential area of Beit Shemesh, killing at least nine people according to Magen David Adom.",
				"src": "https://www.aljazeera.com/news/2026/3/1/at-least-nine-killed-after-iranian-strike-on-israels-beit-shemesh",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-01-abu-dhabi-and-dubai",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Abu Dhabi and Dubai",
				"cc": "AE",
				"lat": 24.453,
				"lon": 54.377,
				"type": "city",
				"desc": "Iranian drones disrupted flights near Dubai airport and a missile reportedly killed one person in Abu Dhabi (Abu Dhabi coordinates).",
				"src": "https://english.ahram.org.eg/News/564054.aspx",
				"srcName": "Ahram Online"
			},
			{
				"id": "2026-03-02-raf-akrotiri",
				"date": "2026-03-02",
				"by": "iran-allied",
				"place": "RAF Akrotiri",
				"cc": "CY",
				"lat": 34.59,
				"lon": 32.988,
				"type": "air-base",
				"desc": "A drone hit the British base at Akrotiri causing limited damage and no injuries; Cypriot officials told Reuters it was most likely fired by Hezbollah.",
				"src": "https://www.euronews.com/2026/03/02/uk-says-it-is-not-at-war-after-iranian-drone-strikes-raf-akrotiri-base-in-cyprus",
				"srcName": "Euronews"
			},
			{
				"id": "2026-03-02-ras-laffan-industrial-city",
				"date": "2026-03-02",
				"by": "iran",
				"place": "Ras Laffan Industrial City",
				"cc": "QA",
				"lat": 25.914,
				"lon": 51.571,
				"type": "energy",
				"desc": "Qatar said drones launched from Iran hit an energy facility at Ras Laffan and a water tank at Mesaieed; QatarEnergy suspended LNG output.",
				"src": "https://www.aljazeera.com/economy/2026/3/2/why-qatarenergys-lng-production-halt-could-shake-up-global-gas-markets",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-02-ras-tanura-refinery",
				"date": "2026-03-02",
				"by": "iran",
				"place": "Ras Tanura refinery",
				"cc": "SA",
				"lat": 26.644,
				"lon": 50.159,
				"type": "energy",
				"desc": "A drone strike led Aramco to shut its Ras Tanura refinery; initial reports blamed Iran, which denied involvement (claimed, disputed).",
				"src": "https://maritime-executive.com/article/iran-denies-involvement-in-strike-on-saudi-arabia-s-ras-tanura-refinery",
				"srcName": "Maritime Executive"
			},
			{
				"id": "2026-03-04-iris-dena-off-galle",
				"date": "2026-03-04",
				"by": "us",
				"place": "IRIS Dena, off Galle",
				"cc": "LK",
				"lat": 5.673,
				"lon": 80.217,
				"type": "military",
				"desc": "A US submarine sank the Iranian frigate IRIS Dena about 40 km south of Galle; Sri Lanka's navy recovered 87 bodies (approximate position).",
				"src": "https://www.pbs.org/newshour/world/sri-lanka-recovers-87-bodies-from-iranian-warship-sunk-off-its-coast-by-u-s-submarine",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2026-03-05-nakhchivan-airport",
				"date": "2026-03-05",
				"by": "iran",
				"place": "Nakhchivan airport",
				"cc": "AZ",
				"lat": 39.189,
				"lon": 45.459,
				"type": "other",
				"desc": "Azerbaijan said Iranian drones hit Nakhchivan airport and injured civilians; Iran denied targeting Azerbaijan (claimed by Azerbaijan).",
				"src": "https://aljazeera.com/news/2026/3/5/iranian-drones-hit-airport-in-azerbaijans-exclave-as-us-israel-war-widens",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-07-tehran-oil-depots-shahran-aghdasieh-shahr-e-rey",
				"date": "2026-03-07",
				"by": "israel",
				"place": "Tehran oil depots (Shahran, Aghdasieh, Shahr-e Rey)",
				"cc": "IR",
				"lat": 35.776,
				"lon": 51.297,
				"type": "energy",
				"desc": "Israeli strikes hit four oil depots around Tehran, after which black, oil-tainted rain was reported, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2026/04/13/iran-israels-oil-depot-strikes-endanger-environment-health",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2026-03-12-mala-qara-base-makhmour-erbil-region",
				"date": "2026-03-12",
				"by": "iran",
				"place": "Mala Qara base, Makhmour (Erbil region)",
				"cc": "IQ",
				"lat": 35.776,
				"lon": 43.58,
				"type": "military",
				"desc": "A drone attack on a base near Erbil killed a French soldier and wounded others; his commander said it was an Iranian-made Shahed drone.",
				"src": "https://www.aljazeera.com/news/2026/3/13/french-soldier-killed-others-wounded-in-attack-in-iraq-macron-says",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-18-ramat-gan",
				"date": "2026-03-18",
				"by": "iran",
				"place": "Ramat Gan",
				"cc": "IL",
				"lat": 32.068,
				"lon": 34.824,
				"type": "city",
				"desc": "An Iranian cluster missile hit a home in Ramat Gan overnight on 17–18 March, killing an elderly couple, according to Israeli police and media.",
				"src": "https://www.timesofisrael.com/ramat-gan-couple-in-their-70s-killed-by-iranian-cluster-missile/",
				"srcName": "Times of Israel"
			},
			{
				"id": "2026-03-18-south-pars-gas-field-asaluyeh",
				"date": "2026-03-18",
				"by": "israel",
				"place": "South Pars gas field (Asaluyeh)",
				"cc": "IR",
				"lat": 27.476,
				"lon": 52.611,
				"type": "energy",
				"desc": "An Israeli official confirmed an Israeli strike on Iran's South Pars gas facilities; Prime Minister Netanyahu said Israel acted alone (coordinates of Asaluyeh).",
				"src": "https://www.thenationalnews.com/news/mena/2026/03/19/trump-claims-israel-attacked-south-pars-alone-and-vows-no-more-strikes-after-irans-retaliation/",
				"srcName": "The National"
			},
			{
				"id": "2026-03-19-ras-laffan-lng-complex",
				"date": "2026-03-19",
				"by": "iran",
				"place": "Ras Laffan LNG complex",
				"cc": "QA",
				"lat": 25.914,
				"lon": 51.571,
				"type": "energy",
				"desc": "Iran struck the Ras Laffan gas complex after the South Pars strike; QatarEnergy reported extensive damage and no casualties.",
				"src": "https://www.npr.org/2026/03/19/nx-s1-5752290/iran-attacks-worlds-largest-liquified-natural-gas-complex-in-qatar",
				"srcName": "NPR"
			},
			{
				"id": "2026-03-19-bazan-refinery-haifa",
				"date": "2026-03-19",
				"by": "iran",
				"place": "Bazan refinery, Haifa",
				"cc": "IL",
				"lat": 32.803,
				"lon": 35.05,
				"type": "energy",
				"desc": "Israel said the Haifa oil refinery was hit in an Iranian missile attack; the operator reported damage to electrical infrastructure.",
				"src": "https://www.aljazeera.com/news/2026/3/19/israel-says-oil-refinery-hit-in-iranian-missile-attack-no-major-damage",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-natanz-enrichment-site",
				"date": "2026-03-21",
				"by": "us",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "Natanz was struck again; an Israeli official said the attack was American, using bunker-buster bombs, while Iran said the US and Israel struck it; the IAEA reported no radiation leak.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-says-us-and-israel-attacked-natanz-nuclear-facility",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-dimona",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Dimona",
				"cc": "IL",
				"lat": 31.069,
				"lon": 35.033,
				"type": "city",
				"desc": "Iranian missiles hit Dimona, near Israel's main nuclear research centre; Iranian state TV called it a response to the Natanz strike.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-strikes-towns-near-israels-nuclear-site-in-escalating-tit-for-tat",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-arad",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Arad",
				"cc": "IL",
				"lat": 31.259,
				"lon": 35.213,
				"type": "city",
				"desc": "An Iranian missile hit Arad hours after Dimona; Israel's health ministry put the combined injuries from the two strikes at about 180.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-strikes-towns-near-israels-nuclear-site-in-escalating-tit-for-tat",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-diego-garcia",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Diego Garcia",
				"cc": "IO",
				"lat": 7.313,
				"lon": 72.411,
				"type": "air-base",
				"desc": "The UK said Iran fired missiles at the joint US-UK base on Diego Garcia and that the attack failed (claimed by the UK; Iran later denied it, according to Wikipedia).",
				"src": "https://www.aljazeera.com/video/newsfeed/2026/3/21/uk-says-iran-missile-attack-on-diego-garcia-failed",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-27-prince-sultan-air-base",
				"date": "2026-03-27",
				"by": "iran",
				"place": "Prince Sultan Air Base",
				"cc": "SA",
				"lat": 24.062,
				"lon": 47.58,
				"type": "air-base",
				"desc": "An Iranian missile and drone attack on Prince Sultan Air Base reportedly wounded US service members and damaged an E-3 AWACS aircraft.",
				"src": "https://www.airandspaceforces.com/key-e-3-awacs-aircraft-damaged-iranian-attack-saudi-air-base/",
				"srcName": "Air & Space Forces Magazine"
			},
			{
				"id": "2026-03-27-arak-khondab-heavy-water-complex",
				"date": "2026-03-27",
				"by": "israel",
				"place": "Arak (Khondab) heavy water complex",
				"cc": "IR",
				"lat": 34.373,
				"lon": 49.241,
				"type": "nuclear",
				"desc": "The Israeli military confirmed it struck the heavy water plant at Arak.",
				"src": "https://www.khaleejtimes.com/world/mena/israel-strike-water-plant-central-iran-arak-khondab-complex",
				"srcName": "Khaleej Times"
			},
			{
				"id": "2026-03-27-ardakan-yellowcake-plant",
				"date": "2026-03-27",
				"by": "israel",
				"place": "Ardakan yellowcake plant",
				"cc": "IR",
				"lat": 32.31,
				"lon": 54.017,
				"type": "nuclear",
				"desc": "Israel struck the Ardakan uranium yellowcake plant; the IAEA said radiation levels had not increased (town coordinates).",
				"src": "https://www.thenationalnews.com/news/mena/2026/03/27/israel-strikes-two-iranian-nuclear-sites-for-first-time-in-war",
				"srcName": "The National"
			},
			{
				"id": "2026-03-31-isfahan-ammunition-depot",
				"date": "2026-03-31",
				"by": "us",
				"place": "Isfahan ammunition depot",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "military",
				"desc": "The US said it bombed a large ammunition depot in Isfahan with bunker-buster bombs (city coordinates; reported late 30 / early 31 March).",
				"src": "https://aa.com.tr/en/americas/trump-posts-video-of-explosions-amid-reported-strikes-on-iran/3885860",
				"srcName": "Anadolu Agency"
			},
			{
				"id": "2026-04-02-b1-bridge-karaj",
				"date": "2026-04-02",
				"by": "us",
				"place": "B1 bridge, Karaj",
				"cc": "IR",
				"lat": 35.84,
				"lon": 50.939,
				"type": "other",
				"desc": "A US strike partially collapsed the B1 bridge near Karaj; Iranian state media later put the death toll at 13 (city coordinates).",
				"src": "https://axios.com/2026/04/02/trump-iran-bridge-stone-age",
				"srcName": "Axios"
			},
			{
				"id": "2026-04-04-bushehr-nuclear-power-plant",
				"date": "2026-04-04",
				"by": "us+israel",
				"place": "Bushehr nuclear power plant",
				"cc": "IR",
				"lat": 28.829,
				"lon": 50.886,
				"type": "nuclear",
				"desc": "A projectile landed at the Bushehr nuclear plant site, killing a guard according to the IAEA; Iranian state media blamed a US-Israeli attack.",
				"src": "https://www.aljazeera.com/news/2026/4/4/iaea-says-projectile-hits-near-irans-bushehr-nuclear-plant-killing-one",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-04-04-mahshahr-petrochemical-zone",
				"date": "2026-04-04",
				"by": "us+israel",
				"place": "Mahshahr petrochemical zone",
				"cc": "IR",
				"lat": 30.558,
				"lon": 49.198,
				"type": "energy",
				"desc": "Iranian officials reported strikes on the Mahshahr petrochemical zone, with at least five people injured.",
				"src": "https://www.newsbytesapp.com/news/world/iran-s-mahshahr-petrochemical-zone-hit-by-us-israeli-strikes/story",
				"srcName": "NewsBytes"
			},
			{
				"id": "2026-04-07-kharg-island",
				"date": "2026-04-07",
				"by": "us",
				"place": "Kharg Island",
				"cc": "IR",
				"lat": 29.255,
				"lon": 50.318,
				"type": "military",
				"desc": "US forces struck military targets on Kharg Island, Iran's main oil export hub; a US official said it was not an oil infrastructure strike.",
				"src": "https://www.worldoil.com/news/2026/4/7/kharg-island-targeted-in-u-s-strikes-as-hormuz-tensions-lift-oil-prices",
				"srcName": "World Oil"
			},
			{
				"id": "2026-06-03-kuwait-international-airport",
				"date": "2026-06-03",
				"by": "iran",
				"place": "Kuwait International Airport",
				"cc": "KW",
				"lat": 29.241,
				"lon": 47.969,
				"type": "city",
				"desc": "Kuwait said Iranian drones and missiles hit the airport terminal, killing one person and injuring at least 63; the IRGC said it targeted Ali Al Salem Air Base.",
				"src": "https://www.khaleejtimes.com/world/gulf/one-killed-several-injured-kuwait-iran-attack",
				"srcName": "Khaleej Times"
			},
			{
				"id": "2026-06-09-sirik",
				"date": "2026-06-09",
				"by": "us",
				"place": "Sirik",
				"cc": "IR",
				"lat": 26.52,
				"lon": 57.105,
				"type": "military",
				"desc": "After a US Apache was downed near Hormuz, US strikes targeted air defences; the IRGC said they damaged two water tanks in Sirik (Iranian claim).",
				"src": "https://www.aljazeera.com/news/2026/6/9/trump-says-iran-shot-down-us-helicopters-over-hormuz-vows-to-respond",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-07-17-muwaffaq-salti-air-base",
				"date": "2026-07-17",
				"by": "iran",
				"place": "Muwaffaq Salti Air Base",
				"cc": "JO",
				"lat": 31.827,
				"lon": 36.782,
				"type": "air-base",
				"desc": "Iranian missiles and drones struck the base; the US military said two US service members were killed and one was missing.",
				"src": "https://www.npr.org/2026/07/18/nx-s1-5899039/us-troops-killed-missing-iran-jordan",
				"srcName": "NPR"
			},
			{
				"id": "2026-11-02-qeshm-island",
				"date": "2026-11-02",
				"by": "us",
				"place": "Qeshm Island",
				"cc": "IR",
				"lat": 26.958,
				"lon": 56.27,
				"type": "military",
				"desc": "The US carried out limited strikes on Qeshm Island, which US officials linked to Iranian surface-to-air missile activity.",
				"src": "https://www.stripes.com/theaters/middle_east/2026-11-03/us-strikes-iran-qeshm-island-hormuz-23348317.html",
				"srcName": "Stars and Stripes"
			},
			{
				"id": "2026-11-15-riffa",
				"date": "2026-11-15",
				"by": "iran",
				"place": "Riffa",
				"cc": "BH",
				"lat": 26.13,
				"lon": 50.555,
				"type": "military",
				"desc": "The IRGC said it launched drones at a US air-defence radar at Riffa; the US ambassador said all were intercepted (claimed by the IRGC).",
				"src": "https://www.aljazeera.com/news/2026/11/15/iran-says-it-targets-us-radar-in-bahrain-what-do-we-know",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-11-17-qeshm-island-missile-launch-site",
				"date": "2026-11-17",
				"by": "us",
				"place": "Qeshm Island missile launch site",
				"cc": "IR",
				"lat": 26.958,
				"lon": 56.27,
				"type": "missile",
				"desc": "US jets struck an IRGC missile launch site on Qeshm Island, which a US official called self-defence after attacks on Bahrain.",
				"src": "https://www.thenationalnews.com/news/us/2026/11/17/us-jets-strike-irgc-missile-launch-site-on-irans-qeshm-island-in-self-defence/",
				"srcName": "The National"
			},
			{
				"id": "2026-11-21-awali",
				"date": "2026-11-21",
				"by": "iran",
				"place": "Awali",
				"cc": "BH",
				"lat": 26.084,
				"lon": 50.548,
				"type": "military",
				"desc": "The IRGC claimed strikes on US Patriot radars at Riffa and Awali; Bahrain said an Iranian attack caused a fire at an industrial facility and two people were injured.",
				"src": "https://aljazeera.com/news/2026/11/21/bahrain-says-iranian-attack-causes-fire-at-industrial-facility",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-12-07-lng-carrier-umm-slal-near-jazirat-umm-al-ghanam",
				"date": "2026-12-07",
				"by": "iran",
				"place": "LNG carrier Umm Slal, near Jazirat Umm al Ghanam",
				"cc": "OM",
				"lat": 26.37,
				"lon": 56.36,
				"type": "port-shipping",
				"desc": "Nakilat said its LNG carrier Umm Slal was hit by an unidentified object with no injuries; Qatar condemned it and the GCC blamed Iran (claimed; approximate position).",
				"src": "https://thepeninsulaqatar.com/article/08/12/2026/nakilat-confirms-attack-on-umm-slal-vessel-in-arabian-gulf",
				"srcName": "The Peninsula"
			}
		],
		"energy": [
			{
				"date": "2026-02-28",
				"place": "Off Musandam peninsula, Omani waters (Strait of Hormuz)",
				"lat": 26.2,
				"lon": 56.4,
				"what": "Maritime Executive reported up to five tankers struck in and near the strait, incl. the Palau-flagged Skylight (four crew injured); who carried out each strike was not confirmed.",
				"source_name": "The Maritime Executive",
				"source_url": "https://maritime-executive.com/index.php/article/iran-tries-to-intimidate-shipping-with-attacks-in-the-strait-of-hormuz",
				"cc": "OM"
			},
			{
				"date": "2026-03-02",
				"place": "Ras Tanura refinery",
				"lat": 26.64,
				"lon": 50.16,
				"what": "Saudi Aramco halted its 550,000 b/d Ras Tanura refinery after a reported Iranian drone strike (The National).",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas",
				"cc": "SA"
			},
			{
				"date": "2026-03-02",
				"place": "Ras Laffan Industrial City",
				"lat": 25.9,
				"lon": 51.54,
				"what": "Iranian strikes forced QatarEnergy to halt LNG production at Ras Laffan, per The National.",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas",
				"cc": "QA"
			},
			{
				"date": "2026-03-02",
				"place": "Strait of Hormuz",
				"lat": 26.57,
				"lon": 56.25,
				"what": "Al-Monitor/AFP reported a Revolutionary Guards general threatened to 'burn any ship' crossing the strait; FM Araghchi later said Iran had no intention of closing it. Transits fell to near zero (IMF PortWatch).",
				"source_name": "Al-Monitor / AFP",
				"source_url": "https://www.al-monitor.com/originals/2026/03/mideast-war-transforms-strait-hormuz-critical-front-line",
				"cc": "IR"
			},
			{
				"date": "2026-03-07",
				"place": "Shahran depot, Aghdasieh warehouse, Tehran refinery area and Karaj depot (Tehran/Alborz)",
				"lat": 35.76,
				"lon": 51.3,
				"what": "Iranian state media blamed US and Israeli strikes on four oil depots and a transfer centre; Israel said it hit fuel storage used by the military.",
				"source_name": "Al Jazeera",
				"source_url": "https://aljazeera.com/news/2026/3/8/israel-strikes-irans-oil-facilities-for-first-time-as-war-enters-ninth-day",
				"cc": "IR"
			},
			{
				"date": "2026-03-08",
				"place": "Kuwait International Airport fuel tanks",
				"lat": 29.24,
				"lon": 47.97,
				"what": "Kuwait said an Iranian drone hit fuel tanks at the airport, causing a fire that was brought under control.",
				"source_name": "The Times of Israel",
				"source_url": "https://www.timesofisrael.com/black-clouds-over-tehran-rain-down-oil-drops-after-israel-strikes-oil-facilities/",
				"cc": "KW"
			},
			{
				"date": "2026-03-13",
				"place": "Kharg Island",
				"lat": 29.24,
				"lon": 50.31,
				"what": "CENTCOM said it struck over 90 military targets on Kharg; Fars sources and IRNA said oil infrastructure was not damaged and exports continued.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/14/us-attacks-military-sites-on-irans-kharg-island-home-to-vast-oil-facility",
				"cc": "IR"
			},
			{
				"date": "2026-03-14",
				"place": "Port of Fujairah / Fujairah Oil Industry Zone",
				"lat": 25.17,
				"lon": 56.36,
				"what": "Officials said debris from an intercepted drone started a fire; some oil loading was suspended. A further drone fire hit the zone on 17 March.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/17/drone-sparks-fire-at-uae-oil-site-as-gulf-takes-more-hits-amid-iran-war",
				"cc": "AE"
			},
			{
				"date": "2026-03-18",
				"place": "South Pars gas field / Asaluyeh energy hub",
				"lat": 27.48,
				"lon": 52.61,
				"what": "Iranian state media said petrochemical units, gas tanks and refinery parts were hit; Iran and Qatar blamed Israel, which did not comment at the time.",
				"source_name": "Oil & Gas Journal",
				"source_url": "https://www.ogj.com/general-interest/economics-markets/news/55365157/israeli-strike-on-irans-south-pars-gas-field-marks-major-iran-war-escalation",
				"cc": "IR"
			},
			{
				"date": "2026-03-19",
				"place": "Ras Laffan Industrial City",
				"lat": 25.9,
				"lon": 51.54,
				"what": "QatarEnergy reported 'extensive damage' from Iranian missiles to LNG facilities; Shell said its Pearl GTL plant was damaged (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "QA"
			},
			{
				"date": "2026-03-19",
				"place": "SAMREF refinery, Yanbu",
				"lat": 24.0,
				"lon": 38.2,
				"what": "Saudi defence ministry said a drone fell on the Aramco-Exxon SAMREF refinery; damage was being assessed (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "SA"
			},
			{
				"date": "2026-03-19",
				"place": "Habshan gas complex and Bab field, Abu Dhabi",
				"lat": 23.83,
				"lon": 53.62,
				"what": "Abu Dhabi Media Office said debris from intercepted missiles caused incidents; gas facilities were shut down (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "AE"
			},
			{
				"date": "2026-03-19",
				"place": "Mina al-Ahmadi and Mina Abdullah refineries",
				"lat": 29.07,
				"lon": 48.15,
				"what": "Kuwait's state news agency said drones targeted a unit at each refinery, causing fires (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "KW"
			},
			{
				"date": "2026-03-19",
				"place": "Oil Refineries Ltd (Bazan), Haifa",
				"lat": 32.8,
				"lon": 35.05,
				"what": "Israel's energy minister said a refinery facility was hit with localised damage; the IRGC said it fired at Haifa in retaliation for South Pars.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/19/israel-says-oil-refinery-hit-in-iranian-missile-attack-no-major-damage",
				"cc": "IL"
			},
			{
				"date": "2026-03-30",
				"place": "Oil Refineries Ltd, Haifa",
				"lat": 32.8,
				"lon": 35.05,
				"what": "Reuters reported debris from an intercepted missile hit an industrial building and a fuel tanker at the refineries; origin (Iran or Lebanon) unclear.",
				"source_name": "Al Jazeera",
				"source_url": "https://aljazeera.com/news/2026/3/30/fire-contained-after-missile-attack-on-oil-refinery-in-israels-haifa",
				"cc": "IL"
			},
			{
				"date": "2026-03-31",
				"place": "Dubai port (Kuwaiti tanker Al-Salmi)",
				"lat": 25.26,
				"lon": 55.28,
				"what": "A drone hit the loaded Kuwait-flagged crude tanker Al-Salmi at anchor; Kuwait Petroleum Corp. blamed Iran, Dubai reported no leak or injuries.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/31/drone-attack-sparks-fire-on-kuwaiti-tanker-in-uae-amid-irans-gulf-attacks",
				"cc": "AE"
			},
			{
				"date": "2026-05-04",
				"place": "Fujairah Petroleum Industries Zone",
				"lat": 25.17,
				"lon": 56.36,
				"what": "The UAE said an Iranian drone started a large fire at a refinery, injuring three; first attack on the UAE since the 8 April ceasefire. IRIB quoted a source denying a planned attack.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/5/4/uae-reports-missile-and-drone-strikes-incoming-from-iran",
				"cc": "AE"
			},
			{
				"date": "2026-09-05",
				"place": "Near Kharg Island and Jask; Gulf of Oman",
				"lat": 29.2,
				"lon": 50.3,
				"what": "CENTCOM said US forces disabled Iranian tankers Downy (near Kharg) and Stark 1 (near Jask) and destroyed the unladen Kylo after IRGC missile launches at US warships.",
				"source_name": "All India Radio News",
				"source_url": "https://newsonair.gov.in/us-strikes-three-iranian-oil-tankers-including-one-near-kharg-island/",
				"cc": "IR"
			},
			{
				"date": "2026-09-23",
				"place": "South Pars gas field",
				"lat": 27.48,
				"lon": 52.61,
				"what": "Iran's deputy oil minister said about 50% of damaged South Pars production capacity had been restored.",
				"source_name": "Offshore Engineer",
				"source_url": "https://www.oedigital.com/amp/news/543192-iran-restores-half-of-damaged-south-pars-gas-field-capacity",
				"cc": "IR"
			},
			{
				"date": "2026-11-11",
				"place": "14 nm off Ras al-Khaimah",
				"lat": 25.95,
				"lon": 55.75,
				"what": "Ambrey reported a commercial ship hit by a projectile with an engine-room fire; Iran separately claimed two tankers hit mines.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/",
				"cc": "AE"
			},
			{
				"date": "2026-11-12",
				"place": "Strait of Hormuz",
				"lat": 26.55,
				"lon": 56.45,
				"what": "The IRGC claimed two supertankers carrying over 4 million barrels caught fire; not independently confirmed.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/",
				"cc": "IR"
			},
			{
				"date": "2026-12-02",
				"place": "Strait of Hormuz",
				"lat": 26.55,
				"lon": 56.45,
				"what": "UKMTO said an LNG tanker was struck by an unknown projectile, crew safe; the IRGC claimed several tankers hit mines Dec 1-3 (uncorroborated). UKMTO counted 17 tankers struck since 1 Nov.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/",
				"cc": "IR"
			}
		],
		"effects": [
			{
				"date": "2026-03-02",
				"fact": "Brent settled up about 6.7% at $77.74 after touching $82.37; Dutch front-month gas rose 45% to EUR 46.19/MWh, a four-year high.",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas"
			},
			{
				"date": "2026-03-01",
				"fact": "IMF PortWatch counted 20 ships (5 tankers) through Hormuz on 1 March and 0-4 a day in the following two weeks, vs about 68 a day on average in Jan-Feb 2026.",
				"source_name": "IMF PortWatch (ArcGIS data)",
				"source_url": "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=portname%3D%27Strait%20of%20Hormuz%27&outFields=date,n_tanker,n_total&orderByFields=date%20DESC&f=json"
			},
			{
				"date": "2026-03-08",
				"fact": "Brent rose more than 30% and briefly topped $119 a barrel, the first move above $100 since 2022, before easing to about $110.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/3/9/oil-soars-past-100-a-barrel-amid-iran-war"
			},
			{
				"date": "2026-03-08",
				"fact": "Iraq, the UAE and Kuwait cut output because barrels could not be shipped out, per Al Jazeera.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/3/9/oil-soars-past-100-a-barrel-amid-iran-war"
			},
			{
				"date": "2026-03-11",
				"fact": "IEA members agreed to release a record 400 million barrels of emergency oil; the IEA said Hormuz exports had fallen below 10% of pre-conflict levels (about 20 mb/d in 2025).",
				"source_name": "IEA",
				"source_url": "https://www.iea.org/news/iea-member-countries-to-carry-out-largest-ever-oil-stock-release-amid-market-disruptions-from-middle-east-conflict/"
			},
			{
				"date": "2026-03-18",
				"fact": "Brent rose more than 6% to just under $110 after the South Pars strike; Iranian gas flows to Iraq were halted.",
				"source_name": "Oil & Gas Journal",
				"source_url": "https://www.ogj.com/general-interest/economics-markets/news/55365157/israeli-strike-on-irans-south-pars-gas-field-marks-major-iran-war-escalation"
			},
			{
				"date": "2026-04-08",
				"fact": "Carbon Brief counted at least 60 governments with emergency measures: 31 fuel-tax cuts in 28 nations, fuel price caps in 17 countries, rationing in Bangladesh, odd-even driving in Myanmar.",
				"source_name": "Carbon Brief",
				"source_url": "https://www.carbonbrief.org/iran-war-analysis-how-60-nations-have-responded-to-the-global-energy-crisis/"
			},
			{
				"date": "2026-07-23",
				"fact": "S&P Global (via Al Jazeera): Hormuz war-risk cover at 7.5-10% of hull value, up from 1-3%; Gulf-China crude freight $77.96/t vs a five-year average of $18.91.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/7/23/how-shipping-insurance-rates-are-rising-as-hormuz-bab-al-mandeb-shut-down"
			},
			{
				"date": "2026-10-07",
				"fact": "IEA: about 325 million barrels of the March collective action released; members urged to finish (about 100 million left) and prioritise diesel; 1.1 billion barrels of public stocks remain.",
				"source_name": "IEA",
				"source_url": "https://www.iea.org/news/statement-by-iea-executive-director-on-meeting-of-iea-member-governments-on-7-october-2026"
			},
			{
				"date": "2026-11-11",
				"fact": "Allianz Trade estimated physical damage in the Gulf at over $200 billion with more than 80 energy facilities hit; US heating-oil households projected to pay $2,977 this winter (+70.2%).",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-12-02",
				"fact": "Brent traded above $96 and US crude just over $87; CENTCOM said its blockade had redirected 163 commercial vessels.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-06",
				"fact": "IMF PortWatch: 2 transits (1 tanker) through Hormuz on 6 Dec; November-December average about 2.6 ships a day.",
				"source_name": "IMF PortWatch (ArcGIS data)",
				"source_url": "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=portname%3D%27Strait%20of%20Hormuz%27&outFields=date,n_tanker,n_total&orderByFields=date%20DESC&f=json"
			},
			{
				"date": "2026-12-09",
				"fact": "Yahoo Finance 1-year daily data: Brent (BZ=F) last $87.54, 1-year range of closes $58.92-$118.35; Dutch TTF (TTF=F) last EUR 74.21, max EUR 103.94.",
				"source_name": "Yahoo Finance chart API",
				"source_url": "https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?range=1y&interval=1d"
			}
		],
		"statements": [
			{
				"date": "2026-12-05",
				"who": "Pete Hegseth, US Defense Secretary",
				"summary": "At the Reagan National Defense Forum, said Iran had been militarily destroyed and is being economically strangled, and called the blockade 'ironclad'.",
				"source_name": "MS NOW",
				"source_url": "https://www.ms.now/news/us-iran-war-talks-strait-of-hormuz-doha"
			},
			{
				"date": "2026-12-05",
				"who": "Abbas Araghchi, Iranian Foreign Minister",
				"summary": "At the Doha Forum said the war made Iran stronger and named lack of trust as the central obstacle to talks.",
				"source_name": "MS NOW",
				"source_url": "https://www.ms.now/news/us-iran-war-talks-strait-of-hormuz-doha"
			},
			{
				"date": "2026-12-04",
				"who": "Masoud Pezeshkian, Iranian President",
				"summary": "At the ECO summit in Tehran said Iran remains open to dialogue with the US while keeping its right to self-defence.",
				"source_name": "The Korea Times",
				"source_url": "https://www.koreatimes.co.kr/world/20261205/iranian-president-says-iran-is-ready-for-dialogue-with-us"
			},
			{
				"date": "2026-12-03",
				"who": "Donald Trump, US President (Truth Social)",
				"summary": "Said the US is 'kicking the hell out of Iran' and praised the naval blockade.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-03",
				"who": "Office of Israeli PM Benjamin Netanyahu",
				"summary": "Denied reports that Netanyahu privately pushed the US for an imminent strike on Iran.",
				"source_name": "TIME",
				"source_url": "https://time.com/article/2026/12/03/iran-us-strait-hormuz-fighting-war-blockade-trump/"
			},
			{
				"date": "2026-12-02",
				"who": "Marco Rubio, US Secretary of State",
				"summary": "At NATO said he saw no current need for military action against Iran, citing its worsening economy.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-02",
				"who": "Ali Abdollahi, Iran Armed Forces Chief of Staff",
				"summary": "Warned that attacks on Iran's refineries would be answered with strikes on the region's oil terminals.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-02",
				"who": "Esmaeil Baqaei, Iranian Foreign Ministry",
				"summary": "Rejected describing the war as a 'miscalculation', calling it unlawful.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Donald Trump, US President",
				"summary": "Said the US no longer needs an agreement with Iran and will keep the blockade as long as needed.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Antonio Guterres, UN Secretary-General",
				"summary": "At a Reuters conference called the attack on Iran a 'clear miscalculation'.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Mohammad Bagher Ghalibaf, Iranian Parliament Speaker",
				"summary": "Said Iran will not reopen the Strait of Hormuz unless the US lifts its blockade.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-11-18",
				"who": "Rafael Grossi, IAEA Director General",
				"summary": "Told the Board of Governors the agency cannot verify Iran's declared nuclear material and sites except Bushehr, and urged a return to diplomacy.",
				"source_name": "Azernews",
				"source_url": "https://www.azernews.az/region/267676.html"
			},
			{
				"date": "2026-11-12",
				"who": "Donald Trump, US President (Truth Social)",
				"summary": "Said the US does not need a deal, holding Iran's money and its strait.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-11",
				"who": "Masoud Pezeshkian, Iranian President (X)",
				"summary": "Accused the US of 'diplomacy through threats'.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-11",
				"who": "Donald Trump, US President",
				"summary": "At Arlington said the US had won the war and ending it was a matter of timing.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-10",
				"who": "Pete Hegseth, US Defense Secretary",
				"summary": "Said the US struck 13,000 targets in 40 days of combat and Iran will never have a nuclear weapon.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-09",
				"who": "Donald Trump, US President",
				"summary": "In a 60 Minutes interview said he saw no reason to escalate the war.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-10-27",
				"who": "Rafael Grossi, IAEA Director General",
				"summary": "Said the IAEA had seen no activity to repair facilities damaged in the 2025 and 2026 attacks.",
				"source_name": "ClickOnDetroit / AP",
				"source_url": "https://www.clickondetroit.com/news/politics/2026/10/28/iran-hasnt-tried-to-repair-nuclear-facilities-damaged-in-us-strikes-un-nuclear-chief-says/"
			}
		],
		"accounts": [
			{
				"name": "Donald Trump (Truth Social)",
				"url": "https://truthsocial.com/@realDonaldTrump"
			},
			{
				"name": "Donald Trump (X)",
				"url": "https://x.com/realDonaldTrump"
			},
			{
				"name": "White House news",
				"url": "https://www.whitehouse.gov/news/"
			},
			{
				"name": "White House (X)",
				"url": "https://x.com/WhiteHouse"
			},
			{
				"name": "US State Department (X)",
				"url": "https://x.com/StateDept"
			},
			{
				"name": "US State Department",
				"url": "https://www.state.gov/"
			},
			{
				"name": "US Department of War / Pentagon (X)",
				"url": "https://x.com/DeptofWar"
			},
			{
				"name": "US Department of War",
				"url": "https://www.war.gov/"
			},
			{
				"name": "US CENTCOM (X)",
				"url": "https://x.com/CENTCOM"
			},
			{
				"name": "Iran Ministry of Foreign Affairs",
				"url": "https://en.mfa.ir/"
			},
			{
				"name": "Iran MFA (X)",
				"url": "https://x.com/IRIMFA_EN"
			},
			{
				"name": "FM Abbas Araghchi (X)",
				"url": "https://x.com/araghchi"
			},
			{
				"name": "President of Iran",
				"url": "https://www.president.ir/en"
			},
			{
				"name": "President Pezeshkian (X)",
				"url": "https://x.com/drpezeshkian"
			},
			{
				"name": "Israeli Prime Minister's Office (X)",
				"url": "https://x.com/IsraeliPM"
			},
			{
				"name": "Israeli PMO",
				"url": "https://www.gov.il/en/departments/prime_ministers_office"
			},
			{
				"name": "Benjamin Netanyahu (X)",
				"url": "https://x.com/netanyahu"
			},
			{
				"name": "IAEA news centre",
				"url": "https://www.iaea.org/newscenter"
			},
			{
				"name": "IAEA (X)",
				"url": "https://x.com/iaeaorg"
			},
			{
				"name": "Rafael Grossi (X)",
				"url": "https://x.com/rafaelmgrossi"
			},
			{
				"name": "UN Secretary-General",
				"url": "https://www.un.org/sg/en"
			},
			{
				"name": "Antonio Guterres (X)",
				"url": "https://x.com/antonioguterres"
			},
			{
				"name": "UN News",
				"url": "https://news.un.org/en/"
			},
			{
				"name": "UKMTO (maritime incident reports)",
				"url": "https://www.ukmto.org/"
			}
		]
	};
	if (typeof module !== 'undefined' && module.exports) module.exports = { DATA: DATA }; else if (root.MESIran) root.MESIran.DATA = DATA;
})(typeof window !== 'undefined' ? window : this);
