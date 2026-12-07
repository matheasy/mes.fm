/* MES Birthday Personality -- pure text engine (no DOM). Browser global `BP`; node: require('./tool_apps_src/birthday-personality/lib.js').
 * Used by mes.fm/birthday-personality (full profile), mes.fm/birthday and mes.fm/zodiac (a compact card). Tests: node tool_apps_src/birthday-personality-tests.js
 *
 * FOR FUN ONLY. Every sentence here is original writing for mes.fm (not taken or paraphrased from any book). A profile is put together from
 * phrase banks: the sign (12), its decan (36: the sign split into thirds, each with a co-ruling sign of the same element), the cusp (the
 * first / last 3 days of a sign), and the numerology of the day of the month (9). The archetype title is "The <adjective> <noun>": the
 * adjective is unique to the day of the month (31) and the noun comes from the decan's own three nouns (108 nouns, all different), so two days
 * can never share a title (the same day of the month in two months always falls in two different decans). 29 February has its own entry.
 * Sign dates are the usual fixed ranges; the real Sun changes sign on slightly different days each year (the page says so on cusp days). */
(function (root) {
	"use strict";
	var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
	function doy(mo, d) { return Math.round((Date.UTC(2000, mo - 1, d) - Date.UTC(2000, 0, 0)) / 86400000); }    // 1..366 in a leap year
	function fromDoy(n) { var t = new Date(Date.UTC(2000, 0, n)); return { mo: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
	function daysIn(mo) { return new Date(Date.UTC(2000, mo, 0)).getUTCDate(); }        // February = 29 here
	function valid(mo, d) { return mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(mo) && Math.floor(mo) === mo && Math.floor(d) === d; }

	// sign: name, glyph, element, modality, traditional ruler, lucky weekday (the ruler's day), start month/day
	var SIGNS = [
		["Aries", "♈", "Fire", "Cardinal", "Mars", 2, 3, 21], ["Taurus", "♉", "Earth", "Fixed", "Venus", 5, 4, 20], ["Gemini", "♊", "Air", "Mutable", "Mercury", 3, 5, 21],
		["Cancer", "♋", "Water", "Cardinal", "the Moon", 1, 6, 21], ["Leo", "♌", "Fire", "Fixed", "the Sun", 0, 7, 23], ["Virgo", "♍", "Earth", "Mutable", "Mercury", 3, 8, 23],
		["Libra", "♎", "Air", "Cardinal", "Venus", 5, 9, 23], ["Scorpio", "♏", "Water", "Fixed", "Mars", 2, 10, 23], ["Sagittarius", "♐", "Fire", "Mutable", "Jupiter", 4, 11, 22],
		["Capricorn", "♑", "Earth", "Cardinal", "Saturn", 6, 12, 22], ["Aquarius", "♒", "Air", "Fixed", "Saturn", 6, 1, 20], ["Pisces", "♓", "Water", "Mutable", "Jupiter", 4, 2, 19]
	].map(function (r, i) { return { i: i, name: r[0], glyph: r[1] + "︎", element: r[2], modality: r[3], ruler: r[4], weekday: WEEKDAYS[r[5]], start: doy(r[6], r[7]) }; });
	SIGNS.forEach(function (s, i) {
		var next = SIGNS[(i + 1) % 12], end = fromDoy(next.start - 1 < 1 ? 366 : next.start - 1), st = fromDoy(s.start);
		s.len = ((next.start - s.start) + 366) % 366;
		s.dates = MONTHS[st.mo - 1].slice(0, 3) + " " + st.d + " – " + MONTHS[end.mo - 1].slice(0, 3) + " " + end.d;
	});

	// Per-sign phrase banks (original text): openers, strengths, challenges, love, work, advice
	var TXT = {
		Aries: {
			open: ["Aries is the spark that starts the zodiac, and you bring that first-match energy to everything you touch.",
				"Ruled by Mars, you meet life head-on: you would rather knock on the door than wait for it to open.",
				"You are an Aries, which means patience is something you admire, mostly in other people.",
				"Your fire sign burns fast and honest: what you feel shows on your face before you can hide it."],
			str: ["Starts things other people only talk about", "Brave in a crisis", "Refreshingly honest", "Bounces back fast from setbacks", "Protective of friends", "Energy that lifts a whole team"],
			chal: ["Impatience when things move slowly", "A temper that flares and fades quickly", "Starting five projects and finishing two", "Hearing advice as criticism", "Treating every disagreement as a race"],
			love: ["In love you are direct and wholehearted: if you like someone, they will know by Thursday.",
				"You need a partner who can keep up, push back and laugh when you lose a board game badly.",
				"Friendship with you is an adventure, and you defend your friends like family."],
			work: ["At work you shine wherever speed and nerve matter: launches, emergencies, sales, sport, anything with a starting line.",
				"Money tends to arrive in bursts, so a simple automatic savings habit protects you from your own impulse buys.",
				"Give yourself a role with visible wins, or you will invent a competition just to feel alive."],
			adv: ["Count to ten, then still go first.", "Finish one brave thing before you start the next.", "Let someone else win the small races."]
		},
		Taurus: {
			open: ["Taurus is the zodiac's gardener, and you grow your life the way a good garden grows: steadily, seasonally, without fuss.",
				"Venus rules your sign, so beauty, comfort and good food are not luxuries to you; they are necessities.",
				"You are calm on the outside and immovable on the inside once your mind is made up.",
				"As an earth sign, you trust what is real: what can be touched, tasted, counted and kept."],
			str: ["Reliable when it matters most", "Patient with long projects", "An excellent eye for quality", "Calm under pressure", "Loyal for life", "Practical with money"],
			chal: ["Stubbornness dressed up as principle", "Resisting change long after it has arrived", "Holding on to things, and grudges, too long", "Comfort that slowly becomes a rut", "Saying “fine” when it is not"],
			love: ["In love you are affectionate, steady and sensual; you remember exactly how someone takes their tea.",
				"You fall slowly and stay long, and you need a partner who values loyalty as much as you do.",
				"Friends rely on you as the one who always shows up, usually with snacks."],
			work: ["You do well in careers that reward patience and taste: finance, food, design, building, music, land and anything that grows in value.",
				"Money means security to you, and a slow, sensible plan suits you far better than a hot tip.",
				"You are the colleague who quietly finishes what everyone else abandoned."],
			adv: ["Try one new thing a month, on purpose.", "Let go of what no longer feeds you.", "Comfort is a gift; just do not let it become a fence."]
		},
		Gemini: {
			open: ["Gemini is the zodiac's conversation, and you are always halfway through an interesting one.",
				"Mercury rules your sign, so your mind moves quickly and your words move even faster.",
				"You are a Gemini, which means two good ideas before breakfast and three more by lunch.",
				"As an air sign, you live among ideas, news, jokes and the connections between people."],
			str: ["Quick-witted and funny", "Learns new skills fast", "Can talk to anyone", "Adapts easily to change", "Brings people together", "Sees both sides of a question"],
			chal: ["Losing interest once the novelty fades", "Scattering energy across too many plans", "Talking about feelings instead of feeling them", "Restlessness when life turns routine", "Telling a story better than it happened"],
			love: ["In love you need a partner who is also a friend, someone you can talk to until two in the morning.",
				"Variety keeps your heart engaged: shared trips, new restaurants, silly debates over dinner.",
				"Your friendships are many and lively, and you somehow remember everyone's news."],
			work: ["You thrive in roles full of words and people: writing, teaching, media, sales, coding, anything with variety.",
				"Your income may come from more than one source, which suits you, as long as you keep track of it.",
				"A to-do list is your best friend and your favourite thing to ignore."],
			adv: ["Pick one thing and see it all the way through.", "Listen as fast as you talk.", "Your curiosity is a gift; give it some depth too."]
		},
		Cancer: {
			open: ["Cancer is the zodiac's home, and you carry a little of that warmth with you wherever you go.",
				"Ruled by the Moon, your moods have tides, and so does your intuition, which is usually right.",
				"You are a Cancer: soft at the centre, protected by a shell that took years to build.",
				"As a water sign, you feel the emotional weather of a room before anyone says a word."],
			str: ["Deeply caring", "A memory for what matters to people", "Strong intuition", "Fiercely protective", "Makes anywhere feel like home", "Loyal through hard times"],
			chal: ["Taking things personally", "Retreating into your shell when hurt", "Worrying about people you cannot control", "Holding on to the past", "Mood swings that confuse others"],
			love: ["In love you are devoted and nurturing, and you need to feel safe before you open up completely.",
				"Small gestures mean everything to you, and you never forget an anniversary.",
				"Your friends become family, and family is the centre of your world."],
			work: ["You do well where care and instinct count: health, teaching, food, hospitality, property, history and family businesses.",
				"Money is about security for you; a well-stocked savings account is what lets you sleep.",
				"You lead like a good parent: protective, demanding and proud of your team."],
			adv: ["Say what you need instead of hoping people guess.", "The past is a good teacher and a poor place to live.", "Look after yourself as well as you look after everyone else."]
		},
		Leo: {
			open: ["Leo is the zodiac's sunshine, and people tend to feel a little warmer around you.",
				"Ruled by the Sun itself, you were made to shine and, at your best, to help others shine too.",
				"You are a Leo: generous, dramatic and very hard to ignore.",
				"As a fire sign, you bring heat, colour and a sense of occasion to ordinary days."],
			str: ["Generous with time and praise", "Natural confidence", "Creative and expressive", "Loyal and warm", "Leads by example", "Makes ordinary moments feel special"],
			chal: ["Needing applause a little too much", "Pride that makes apologies hard", "Taking over the conversation", "Stubbornness when your ego is bruised", "Spending to impress"],
			love: ["In love you are romantic and big-hearted; you plan surprises and expect a little adoration in return.",
				"You need a partner who admires you and is secure enough not to compete for the spotlight.",
				"Your friends know you as the one who throws the party and remembers every birthday."],
			work: ["You shine where you can lead, create or perform: management, entertainment, teaching, design, politics and anything with a stage.",
				"Money comes and goes with flair; a budget that leaves room for fun is the one you will actually keep.",
				"Praise motivates you more than a pay rise, though you would happily take both."],
			adv: ["Let others take a bow too.", "Your heart is your crown; wear it kindly.", "Quiet confidence carries further than a roar."]
		},
		Virgo: {
			open: ["Virgo is the zodiac's craftsperson, and you notice every detail, including a few you wish you had not.",
				"Ruled by Mercury, your mind is sharp, analytical and always looking for a better way.",
				"You are a Virgo: modest about your gifts and surprisingly funny once people get to know you.",
				"As an earth sign, you show love through action: fixing, tidying, helping, remembering."],
			str: ["Precise and thorough", "A practical problem-solver", "Helpful without being asked", "Gives honest feedback", "Organised under pressure", "Learns from every mistake"],
			chal: ["Perfectionism that delays finishing", "Being your own harshest critic", "Worrying about small things", "Finding it hard to accept help", "Correcting people who did not ask"],
			love: ["In love you are attentive and sincere, and you show devotion in a hundred small, practical ways.",
				"You need a partner who appreciates care that is quiet rather than showy.",
				"Friends come to you for advice and leave with a plan."],
			work: ["You do well wherever accuracy matters: health, science, editing, accounting, engineering, craft and service.",
				"You are careful with money and good at finding the best value, sometimes after reading every single review.",
				"You are the one who spots the mistake before it costs anything."],
			adv: ["Done is a kind of perfect too.", "Give yourself the patience you give others.", "Not every flaw needs fixing; some just need love."]
		},
		Libra: {
			open: ["Libra is the zodiac's balance, and you spend your life weighing what is fair, kind and beautiful.",
				"Ruled by Venus, you have a gift for charm, harmony and making hard things look effortless.",
				"You are a Libra: sociable, gracious and sometimes stuck between two equally good options.",
				"As an air sign, you think in relationships: you see how people, ideas and colours fit together."],
			str: ["Fair-minded", "Gracious and charming", "A natural mediator", "A strong sense of style", "A good listener", "Brings out the best in a partner"],
			chal: ["Indecision when choices are close", "Avoiding conflict until it grows", "Putting other people's wishes first", "Caring a lot about appearances", "Saying yes just to keep the peace"],
			love: ["In love you are romantic and attentive; you believe partnership is one of life's great arts.",
				"You need a partner who talks things through and appreciates a beautiful evening.",
				"As a friend you are everyone's favourite plus-one and the calm voice in any quarrel."],
			work: ["You do well in roles that need diplomacy and taste: law, design, mediation, fashion, people management, the arts and public relations.",
				"Money is easiest for you with a partner or a clear plan; impulse shopping for lovely things is the risk.",
				"You make a group of colleagues feel like a team."],
			adv: ["Make the choice; balance comes after.", "Peace that hides problems is not peace.", "Your opinion counts too, so say it."]
		},
		Scorpio: {
			open: ["Scorpio is the zodiac's deep water, and very few people ever see how far down you go.",
				"Traditionally ruled by Mars, you have quiet power and a will that does not bend easily.",
				"You are a Scorpio: magnetic, private and impossible to fool for long.",
				"As a water sign, you feel things intensely, though you may show only a fraction of it."],
			str: ["Determined and resilient", "Sees through pretence", "Fiercely loyal", "Keeps secrets safe", "Brave about hard truths", "Turns setbacks into strength"],
			chal: ["Jealousy and suspicion", "Holding grudges", "A need for control", "Testing people before trusting them", "Keeping feelings bottled up"],
			love: ["In love you are intense and devoted; you want depth, honesty and nothing lukewarm.",
				"Trust is everything to you, and once broken it is very hard to rebuild.",
				"You have few close friends, and you would do anything for each of them."],
			work: ["You thrive where depth and focus matter: research, investigation, medicine, psychology, finance and crisis work.",
				"You are strategic with money and good at quietly building reserves.",
				"Give you a mystery and you will not sleep until it is solved."],
			adv: ["Let one person all the way in.", "Forgiveness is a power move too.", "Not everything needs to be a test."]
		},
		Sagittarius: {
			open: ["Sagittarius is the zodiac's explorer, and your mind is usually already somewhere further away.",
				"Ruled by Jupiter, the planet of growth, you expect life to be generous, and quite often it is.",
				"You are a Sagittarius: honest, funny and always up for the trip.",
				"As a fire sign, you burn with enthusiasm for ideas, places and people who make you think."],
			str: ["Optimistic", "Adventurous", "Honest and open", "A great sense of humour", "Loves to learn and to teach", "A generous spirit"],
			chal: ["Bluntness that stings", "Restlessness and commitment nerves", "Overpromising", "Impatience with details", "Preaching when you mean to share"],
			love: ["In love you need freedom and a partner who is also a travel buddy and a debating partner.",
				"You fall fast for a brilliant mind and stay for the laughter.",
				"Your friends come from everywhere, and you keep in touch from anywhere."],
			work: ["You do well where learning, travel and big ideas meet: teaching, publishing, law, tourism, sport and anything international.",
				"Money tends to flow out on experiences; a dedicated travel fund keeps your two loves on speaking terms.",
				"You need a mission bigger than the pay cheque."],
			adv: ["Stay long enough to see what grows.", "Truth lands softer with a little tact.", "Small promises kept beat big ones forgotten."]
		},
		Capricorn: {
			open: ["Capricorn is the zodiac's mountain climber, and you tend to reach the top by simply never stopping.",
				"Ruled by Saturn, you understand time, effort and the value of things that last.",
				"You are a Capricorn: serious when needed, funny when you choose to be, and much warmer than you look.",
				"As an earth sign, you build things: careers, families, savings and reputations, one solid brick at a time."],
			str: ["Disciplined", "Responsible", "Patient with long goals", "Dry, clever humour", "A practical leader", "Keeps promises"],
			chal: ["Working too much", "Pessimism dressed up as realism", "Finding it hard to relax", "Being hard on yourself", "Keeping feelings formal"],
			love: ["In love you are loyal and steady, slow to commit and very hard to shake once you have.",
				"You show love by providing, planning and showing up, year after year.",
				"Your friends are few but long-standing, and you help them in practical ways."],
			work: ["You do well where responsibility and long-term planning matter: management, finance, government, engineering, law and building anything from scratch.",
				"You are careful with money and very good at playing the long game.",
				"Titles matter less to you than results, though you would not say no to both."],
			adv: ["Rest is part of the climb.", "Celebrate the halfway point.", "Let people see the warmth behind the work."]
		},
		Aquarius: {
			open: ["Aquarius is the zodiac's free thinker, and you have never been very interested in doing things the usual way.",
				"Traditionally ruled by Saturn, you mix steady principles with surprisingly radical ideas.",
				"You are an Aquarius: friendly to all, fully understood by few, and fine with that.",
				"As an air sign, you live in ideas, especially the ones about how the world could work better."],
			str: ["An original thinker", "Fair and humane", "A loyal friend", "Independent", "Good with technology and systems", "Calm in a storm"],
			chal: ["Detachment when emotions run high", "Stubbornness about your ideas", "Rebelling for its own sake", "Unpredictability", "Caring for humanity more easily than for one person"],
			love: ["In love you need a best friend first, and space to remain your own person.",
				"You are loyal in an unusual way: you may forget an anniversary, but never a promise.",
				"Your friendships cross every kind of border, and you value them deeply."],
			work: ["You do well where new ideas matter: science, technology, social causes, design, media and anything that has not been invented yet.",
				"Money is a tool for freedom to you; the right investment is one that buys you choices.",
				"You work best towards a goal that helps more people than just you."],
			adv: ["Let someone close see your heart.", "Being different is a gift; being kind is a bigger one.", "Not every rule is wrong, so choose your rebellions."]
		},
		Pisces: {
			open: ["Pisces is the zodiac's ocean, where the colours of every other sign meet and blend, and you feel all of them.",
				"Traditionally ruled by Jupiter, you have a generous, forgiving heart and an enormous imagination.",
				"You are a Pisces: dreamy, kind and wiser than you let on.",
				"As a water sign, you read feelings the way other people read street signs."],
			str: ["Compassionate", "Imaginative", "Intuitive", "Artistic", "Adaptable", "Forgiving"],
			chal: ["Escaping when life gets hard", "Weak boundaries", "Saying yes to everyone", "Feeling flooded by other people's moods", "Avoiding practical details"],
			love: ["In love you are romantic and devoted, and you see the best in people, sometimes more than they show.",
				"You need a gentle partner who protects your dreamy side instead of laughing at it.",
				"Your friends feel truly understood when they are around you."],
			work: ["You do well where empathy and imagination count: art, music, healing, care, film, spiritual and charitable work.",
				"Money can slip through your fingers; a simple automatic budget gives your dreams a floor to stand on.",
				"You need work with meaning, because a pay cheque alone will never be enough."],
			adv: ["Boundaries are a form of kindness.", "Bring one dream down to earth this month.", "Your sensitivity is a strength; protect it."]
		}
	};

	// Decans: [nouns x3, "of ..." endings x2, sentences x2, lucky colour, mottos x2, strength]
	var DEC = {
		Aries: [
			[["Trailblazer", "Spark", "Vanguard"], ["of First Light", "of the Open Road"],
				["Born in the opening days of the zodiac's first sign, you have the energy of a starting gun: things begin when you arrive.", "You would rather try and fail loudly than wait politely for permission."],
				"scarlet", ["Begin before you feel ready.", "The first step is the only one I need to see."], "Acts while others are still deciding"],
			[["Champion", "Torchbearer", "Showrunner"], ["of Bright Causes", "of the Main Stage"],
				["A Leo note in your fire adds warmth and a love of the spotlight to Aries courage.", "You lead best when there is an audience to inspire and a cause worth the noise."],
				"flame orange", ["If it matters, say it out loud.", "Light the way, then pass the torch."], "Rallies people to a cause"],
			[["Adventurer", "Frontier Scout", "Daredevil"], ["of Far Horizons", "of Wild Ideas"],
				["The Sagittarius thread in your decan turns raw drive into a hunger for distance, meaning and big ideas.", "You are happiest when a plan is half adventure and half philosophy."],
				"ember red", ["The map ends where the fun starts.", "Go far, come back wiser."], "Turns risk into a good story"]
		],
		Taurus: [
			[["Gardener", "Keeper", "Cornerstone"], ["of Slow Seasons", "of Good Things"],
				["Early Taurus days bring a deep, unhurried strength: you grow plants, people and savings at the speed they actually grow.", "You trust what you can touch, taste and test for yourself."],
				"moss green", ["Good things are worth the wait.", "Root first, then rise."], "Makes things grow"],
			[["Artisan", "Steward", "Mender"], ["of Fine Details", "of Useful Beauty"],
				["A Virgo undertone makes you a perfectionist with a soft touch, the person who fixes the wobbly table and then polishes it.", "Your taste is excellent, and you can explain exactly why."],
				"sage green", ["Do it well or do it twice.", "Beauty should also work."], "Skilled with your hands"],
			[["Architect", "Treasurer", "Stonemason"], ["of Lasting Things", "of the Long Game"],
				["With Capricorn shading your decan, the love of comfort becomes ambition: you want a life that will still be standing in fifty years.", "You plan in decades and rarely panic in days."],
				"earth brown", ["Build it to outlast me.", "Steady wins, eventually and completely."], "Thinks in decades"]
		],
		Gemini: [
			[["Messenger", "Storyteller", "Juggler"], ["of Quick Words", "of a Thousand Questions"],
				["The first Gemini days hum with curiosity; you collect facts, friends and open browser tabs at the same pace.", "Boredom is the only thing you truly fear."],
				"lemon yellow", ["Ask one more question.", "Every room has a conversation waiting."], "Explains anything simply"],
			[["Diplomat", "Matchmaker", "Charmer"], ["of Easy Company", "of Clever Balance"],
				["A Libra breeze softens Gemini wit into charm: you could talk two rivals into having lunch together.", "You think best out loud, with someone across the table."],
				"sky blue", ["There is always a kinder way to say it.", "Two minds are better than my one."], "Smooths over awkward moments"],
			[["Inventor", "Futurist", "Free Thinker"], ["of Odd Ideas", "of Tomorrow"],
				["With Aquarius in the mix, your mind races ahead of the crowd and comes back with inventions nobody asked for, yet.", "You are friendly with everyone and predictable to no one."],
				"electric teal", ["Weird is just early.", "Change the question."], "Spots trends early"]
		],
		Cancer: [
			[["Guardian", "Hearth Keeper", "Nurturer"], ["of the Home Fires", "of Small Kindnesses"],
				["Born as the days are longest, you hold on to people and memories with the same fierce tenderness.", "Home, for you, is less a place than the people you have decided to protect."],
				"pearl white", ["Feed people first, then argue.", "My door stays open."], "Makes people feel safe"],
			[["Confidant", "Tidecaller", "Secret Keeper"], ["of Deep Waters", "of Quiet Loyalty"],
				["A Scorpio current runs beneath your gentle Cancer surface, adding intuition and a memory that forgets nothing.", "People tell you things they have never told anyone else."],
				"sea green", ["Feelings are information.", "What is shared with me stays with me."], "Trusted with secrets"],
			[["Poet", "Healer", "Lighthouse"], ["of Gentle Tides", "of Remembered Songs"],
				["Pisces in your decan makes you imaginative and deeply empathic, the friend who senses a bad day before a word is said.", "You turn feelings into art, meals, letters or music."],
				"silver blue", ["Softness is not weakness.", "Every hurt can teach a song."], "Comforts without words"]
		],
		Leo: [
			[["Sovereign", "Performer", "Lionheart"], ["of the Golden Hour", "of Big Gestures"],
				["Early Leos shine without trying; a room seems to turn slightly towards you when you walk in.", "You love generously, loudly and with a real sense of occasion."],
				"gold", ["Shine so others feel brave enough to.", "Go big, with heart."], "Lights up a room"],
			[["Ringmaster", "Optimist", "Bard"], ["of Grand Adventures", "of Good Fortune"],
				["A Sagittarius flame adds wanderlust and humour to Leo pride; you make every trip and every story bigger.", "Your optimism is contagious, and now and then a little reckless."],
				"sunset orange", ["Say yes to the story.", "Luck likes the bold."], "Turns plans into celebrations"],
			[["Commander", "Firebrand", "Hero"], ["of Brave Choices", "of the Front Line"],
				["Aries energy in your decan makes your Leo warmth decisive: you do not just admire courage, you go first.", "You protect the underdog almost by reflex."],
				"crimson", ["Courage is a choice I make daily.", "Stand up, then stand by them."], "Stands up for the underdog"]
		],
		Virgo: [
			[["Analyst", "Editor", "Problem Solver"], ["of Small Miracles", "of Clean Lines"],
				["Early Virgos notice what everyone else misses: the typo, the loose thread, the friend who has gone quiet.", "You show love by being useful."],
				"wheat", ["Details are where care lives.", "Leave it better than I found it."], "Notices what others miss"],
			[["Engineer", "Strategist", "Clockmaker"], ["of Working Systems", "of Tomorrow's Plans"],
				["A Capricorn layer makes your precision ambitious: you design systems that keep working long after you have left the room.", "You stay calm in a crisis because you already wrote the checklist."],
				"slate grey", ["A good plan is a kindness to my future self.", "Measure twice, live once."], "Designs systems that last"],
			[["Herbalist", "Caretaker", "Naturalist"], ["of Green Things", "of Honest Work"],
				["Taurus earth in your decan slows Virgo worry into patient craft; you are at your best with your hands busy.", "You find peace in routines that other people call boring."],
				"olive", ["Tend the garden in front of me.", "Simple, done well, every day."], "Finds calm in routine"]
		],
		Libra: [
			[["Peacemaker", "Aesthete", "Host"], ["of Fair Play", "of Beautiful Rooms"],
				["Born near the equinox, when day and night are equal, you are built for balance and allergic to unfairness.", "You can make a stranger feel like the guest of honour."],
				"rose pink", ["Fair first, then fast.", "Make the space lovely and the people welcome."], "Makes everyone feel welcome"],
			[["Reformer", "Idealist", "Bridge Builder"], ["of Better Rules", "of Common Ground"],
				["An Aquarius current pushes your Libra fairness outwards: you want justice for strangers, not just harmony at home.", "You argue for the people who are not in the room."],
				"periwinkle", ["Better is possible.", "Build the bridge, then walk it first."], "Speaks up for fairness"],
			[["Wordsmith", "Negotiator", "Socialite"], ["of Witty Replies", "of Second Chances"],
				["With Gemini in your decan, your charm comes with a quick tongue: you can win the argument and keep the friend.", "You are rarely short of an invitation or an opinion."],
				"lilac", ["Every story has another side.", "Say it kindly, say it well."], "Wins arguments gracefully"]
		],
		Scorpio: [
			[["Alchemist", "Detective", "Phoenix"], ["of Hidden Truths", "of Second Lives"],
				["Early Scorpios are intense and private, with a talent for seeing what is really happening under the surface.", "You do nothing halfway, loyalty included."],
				"deep burgundy", ["The truth is usually one layer down.", "Burn it down, grow it back better."], "Reinvention after a setback"],
			[["Mystic", "Seer", "Night Swimmer"], ["of Midnight Thoughts", "of Unspoken Things"],
				["Pisces shading gives your Scorpio depth a dreamy, almost psychic edge; your hunches are right often enough to be unnerving.", "You need time alone the way other people need sleep."],
				"indigo", ["Trust the quiet voice.", "Still water, deep roots."], "Hunches that turn out right"],
			[["Protector", "Sentinel", "Loyalist"], ["of the Inner Circle", "of Kept Promises"],
				["Cancer in your decan turns Scorpio intensity into fierce protection of the few people you let all the way in.", "Anyone who hurts your family will meet a very different side of you."],
				"wine red", ["My people, my promise.", "Loyalty is my first language."], "Defends the people you love"]
		],
		Sagittarius: [
			[["Explorer", "Archer", "Wanderer"], ["of Open Skies", "of Big Questions"],
				["Early Sagittarians aim far; you are drawn to travel, teaching and anything that makes the world feel bigger.", "Honesty comes out of you fast, sometimes before tact has caught up."],
				"royal purple", ["Aim high, pack light.", "Go and see for myself."], "Makes the world feel bigger"],
			[["Crusader", "Maverick", "Pathfinder"], ["of Bold Truths", "of Unmapped Places"],
				["Aries fire in your decan sharpens Sagittarius optimism into action: you do not just dream about the trip, you book it.", "You grow restless when life stands still for too long."],
				"turquoise", ["Fortune favours the packed bag.", "If not now, then soon, but probably now."], "Turns dreams into tickets"],
			[["Philosopher", "Entertainer", "Teacher"], ["of Joyful Lessons", "of the Long Table"],
				["With Leo warmth in your decan, your wisdom comes wrapped in humour; people learn from you without noticing they are being taught.", "You are generous with laughter, advice and dessert."],
				"plum", ["Teach with a smile.", "Laughter is the best lecture."], "Teaches without preaching"]
		],
		Capricorn: [
			[["Mountaineer", "Timekeeper", "Chieftain"], ["of Quiet Summits", "of Long Winters"],
				["Born as the year turns dark and cold, you have a winter kind of strength: patient, practical and very hard to knock over.", "You took life seriously early, and you tend to enjoy it more with every passing year."],
				"charcoal", ["One handhold at a time.", "Earn it, keep it."], "Endures what others quit"],
			[["Founder", "Patron", "Provider"], ["of New Beginnings", "of Solid Ground"],
				["A Taurus note gives Capricorn ambition a love of comfort and quality: you work hard so that life can be beautiful, eventually.", "You are a reliable friend with excellent taste in shoes and investments."],
				"forest green", ["Build the table, then invite everyone.", "Slow money is good money."], "Builds security for others"],
			[["Mastermind", "Navigator", "Pillar"], ["of Hard Problems", "of Quiet Excellence"],
				["Virgo precision in your decan makes your Capricorn drive meticulous; you are the one a team relies on when the stakes are high.", "Your humour is dry enough to miss, which is half of its charm."],
				"steel grey", ["Quietly, thoroughly, completely.", "Trust the plan I drew."], "Calm when the stakes are high"]
		],
		Aquarius: [
			[["Visionary", "Rebel", "Humanitarian"], ["of the Next Big Thing", "of Free Minds"],
				["Early Aquarians are original by default; you see where the world is heading and wonder why everyone else is standing still.", "You care about humanity in general and need plenty of space in particular."],
				"electric blue", ["The future needs a first draft.", "Be kind, be strange, be free."], "Sees where things are heading"],
			[["Tinkerer", "Networker", "Wit"], ["of Bright Sparks", "of Many Friends"],
				["Gemini air in your decan makes your Aquarian mind sociable and quick; you connect people and ideas that would never otherwise have met.", "Routine bores you, and a clever problem wakes you right up."],
				"aqua", ["Connect the dots, then the people.", "Curiosity is my compass."], "Connects people and ideas"],
			[["Activist", "Ambassador", "Kindred Spirit"], ["of Gentle Revolutions", "of Fair Futures"],
				["Libra grace in your decan softens Aquarian independence: you want to change the world and charm it while you do.", "You are more romantic than you let most people know."],
				"lavender blue", ["Change the world politely, but change it.", "Kindness is my rebellion."], "Changes minds without a fight"]
		],
		Pisces: [
			[["Dreamweaver", "Muse", "Empath"], ["of Soft Light", "of Endless Oceans"],
				["Early Pisceans feel everything: the mood of a room, the sadness in a song, the thing a friend did not quite say.", "Your imagination is a safe harbour, and sometimes a place to hide."],
				"seafoam", ["Feel it all, then make something.", "Dreams are plans in disguise."], "Inspires other people's creativity"],
			[["Comforter", "Storykeeper", "Shepherd"], ["of Kind Hands", "of Old Stories"],
				["A Cancer tide in your decan turns Piscean empathy into practical caring: you show up with soup, not just sympathy.", "Family, chosen or born, is where your heart lives."],
				"lagoon blue", ["Be the soft place to land.", "Kindness first, questions later."], "Shows up when it counts"],
			[["Enchanter", "Deep Diver", "Prophet"], ["of the Final Tide", "of Hidden Currents"],
				["Born as the zodiac comes full circle, with Scorpio intensity in your decan, you understand endings, transformations and the magic in between.", "You see patterns and meanings that others walk straight past."],
				"violet", ["Every ending is a door.", "Swim deeper."], "Sees meaning in patterns"]
		]
	};

	// Day of the month: adjective (unique per day 1..31, indexed by [day number][k = floor((day - 1) / 9)]), motto, and per-number banks
	var ADJ = { 1: ["Bold", "Fearless", "Unstoppable", "Self-Made"], 2: ["Gentle", "Intuitive", "Devoted", "Tender"], 3: ["Radiant", "Playful", "Bright", "Spirited"],
		4: ["Steadfast", "Patient", "Tireless", "Grounded"], 5: ["Restless", "Curious", "Quicksilver"], 6: ["Loyal", "Warm-Hearted", "Generous"],
		7: ["Quiet", "Watchful", "Thoughtful"], 8: ["Determined", "Unshakable", "Ambitious"], 9: ["Wise", "Compassionate", "Far-Seeing"] };
	var DAYMOTTO = { 1: ["First in, last to give up.", "I make my own luck, then share it.", "Stand alone if you must, but stand.", "Built by me, open to all."],
		2: ["Kindness is a quiet kind of strength.", "Trust the voice beneath the noise.", "Together is my favourite place.", "Gentle hands move mountains."],
		3: ["Joy is worth taking seriously.", "Play is how I learn.", "Say it with colour.", "Life is better out loud."],
		4: ["Steady hands, steady heart.", "Slow and sure, every time.", "Dream big, build bigger.", "Feet on the ground, eyes on the work."],
		5: ["Change is my oldest friend.", "Every road has a story.", "Keep moving, keep learning."],
		6: ["Love shows up.", "Take care of the ones who take care.", "There is always room at my table."],
		7: ["Still waters think deep.", "Look closer.", "The question is the adventure."],
		8: ["Make it happen, make it last.", "Strength is quiet until it is needed.", "Aim high and keep score."],
		9: ["The world is my neighbourhood.", "Every person is a world.", "See far, act near."] };
	var NUM = {
		1: { name: "the starter", sum: ["Your day number, 1, adds an independent streak: you would rather build your own path than walk someone else's.", "Day number 1 gives you a self-starter's engine and a strong dislike of being told what to do."],
			str: ["Self-motivated", "Original thinking", "Decisive under pressure"], chal: ["Going it alone too often", "Impatience with slower people", "Pride that resists help"],
			love: ["You need a partner who respects your independence and cheers on your plans.", "You tend to make the first move, and you rarely regret it."],
			work: ["Self-employment, start-ups and leadership roles suit your number.", "You earn best when you are allowed to steer."],
			adv: ["Ask for help once in a while; it is still your win.", "Lead, and leave space for others to lead too."] },
		2: { name: "the partner", sum: ["Your day number, 2, adds tact and sensitivity: you read people well and work best in partnership.", "Day number 2 makes you a natural diplomat, alert to the smallest change in someone's mood."],
			str: ["Tactful", "Cooperative", "Reads people well"], chal: ["Oversensitivity", "Putting yourself last", "Fear of confrontation"],
			love: ["Partnership is where your number is happiest, and you notice the small changes in the people you love.", "You give a lot, so choose people who give back."],
			work: ["You make an outstanding second-in-command, negotiator or collaborator.", "Teamwork multiplies your income more than solo sprints do."],
			adv: ["Your needs belong in the conversation too.", "Choose partners who match your loyalty."] },
		3: { name: "the communicator", sum: ["Your day number, 3, adds sparkle and self-expression: words, colour and laughter come easily to you.", "Day number 3 gives you a playful, creative streak that makes even chores feel like a performance."],
			str: ["Expressive", "Funny", "Creative"], chal: ["Scattered energy", "Exaggeration", "Moodiness when ignored"],
			love: ["You flirt with words and laughter, and you need a partner who enjoys your jokes.", "Love has to stay fun for you, or it fades."],
			work: ["Creative, social and communication work pays you in both money and joy.", "Your best ideas arrive when you talk them out."],
			adv: ["Finish the song before you start the next one.", "Your voice matters, so use it for what you love."] },
		4: { name: "the builder", sum: ["Your day number, 4, adds steadiness: you like plans, foundations and things that are built properly.", "Day number 4 gives you a builder's patience and a firm sense of right and wrong."],
			str: ["Hard-working", "Dependable", "Organised"], chal: ["Rigidity", "Overwork", "Suspicion of shortcuts, even good ones"],
			love: ["You are a steady, faithful partner who prefers deeds to declarations.", "Trust, for you, is built one kept promise at a time."],
			work: ["You thrive on structure, systems and solid craftsmanship.", "Slow, steady saving suits your number very well."],
			adv: ["Leave room in the plan for surprises.", "Build, then rest in what you built."] },
		5: { name: "the free spirit", sum: ["Your day number, 5, adds restlessness and curiosity: you learn by doing, trying and occasionally breaking things.", "Day number 5 gives you a love of freedom and a talent for adapting to whatever happens next."],
			str: ["Adaptable", "Adventurous", "A quick learner"], chal: ["Restlessness", "Impulsiveness", "Avoiding commitments"],
			love: ["You need variety and a partner who loves surprises as much as you do.", "Freedom inside a relationship is what keeps you in it."],
			work: ["Travel, sales, media and anything fast-changing suit your number.", "Keep a safety net, because your number loves a sudden change of direction."],
			adv: ["Freedom grows stronger with a few roots.", "Try the new thing, and keep the good old ones."] },
		6: { name: "the carer", sum: ["Your day number, 6, adds warmth and responsibility: you are the one who makes sure everyone has eaten.", "Day number 6 gives you a caretaker's heart and a keen eye for harmony and beauty."],
			str: ["Nurturing", "Responsible", "An eye for beauty"], chal: ["Worrying", "Meddling out of love", "Self-sacrifice"],
			love: ["You are the caretaker of every relationship, and you love deeply and domestically.", "Home and family sit at the very centre of your heart."],
			work: ["Teaching, health, design and service roles reward your caring number.", "You often earn by helping others feel at home."],
			adv: ["Care for yourself the way you care for your people.", "Love does not have to fix everything."] },
		7: { name: "the seeker", sum: ["Your day number, 7, adds depth: you need quiet time to think, and you are rarely satisfied with easy answers.", "Day number 7 gives you a searching, analytical mind and a rich private inner world."],
			str: ["Insightful", "Analytical", "An independent mind"], chal: ["Aloofness", "Overthinking", "Secrecy"],
			love: ["You need a partner who understands your need for quiet and who thinks deeply too.", "You open up slowly, but when you do it is for real."],
			work: ["Research, analysis, writing and specialist work suit your searching number.", "You do best in work that lets you think without being interrupted."],
			adv: ["Share a thought before it is perfect.", "Trust your mind, and keep your heart as a second opinion."] },
		8: { name: "the achiever", sum: ["Your day number, 8, adds drive and authority: you understand power, money and how to get things done.", "Day number 8 gives you executive energy and the stamina to keep going when others stop."],
			str: ["Ambitious", "Resilient", "Good with money"], chal: ["Workaholism", "A controlling streak", "Measuring life by results"],
			love: ["You are protective and generous with the people you love, and you expect loyalty back.", "Shared goals bring you closer than candlelit dinners do."],
			work: ["Business, management, finance and law suit your ambitious number.", "Money tends to follow your effort, especially in your middle years."],
			adv: ["Success is sweeter when you stop to enjoy it.", "Lead with generosity and the rest follows."] },
		9: { name: "the humanitarian", sum: ["Your day number, 9, adds compassion and breadth: you think about the big picture and the people in it.", "Day number 9 gives you a generous, idealistic streak and a wisdom beyond your years."],
			str: ["Compassionate", "Broad-minded", "Generous"], chal: ["Taking on other people's burdens", "Disappointment in people", "Difficulty letting go"],
			love: ["You love with an open heart and forgive more than most people would.", "A partner who shares your ideals matters more to you than one who shares your postcode."],
			work: ["Charity, the arts, medicine, teaching and global work suit your number.", "You earn best when your work serves something bigger than yourself."],
			adv: ["Let the past go so the next chapter can start.", "Help the world, starting with the person in front of you."] }
	};
	var NUM_COLOUR = { 1: "gold", 2: "pearl", 3: "sunny yellow", 4: "olive", 5: "turquoise", 6: "rose", 7: "sea green", 8: "deep blue", 9: "crimson" };
	// cusp text, indexed by the LATER sign of the pair
	var CUSP = ["Born on the Pisces–Aries cusp, you blend dreamy intuition with an urge to act on it immediately.",
		"Born on the Aries–Taurus cusp, you combine Aries drive with Taurus staying power: hard to start against, harder to stop.",
		"On the Taurus–Gemini cusp, you mix earthy common sense with a restless, chatty mind.",
		"On the Gemini–Cancer cusp, you think with your head and decide with your heart, often within the same minute.",
		"On the Cancer–Leo cusp, you are both shy and showy: a tender heart that secretly loves an audience.",
		"On the Leo–Virgo cusp, you pair Leo flair with Virgo precision, the creative who also checks the spelling.",
		"On the Virgo–Libra cusp, you are a perfectionist with a sense of beauty, and you want things both right and lovely.",
		"On the Libra–Scorpio cusp, charm meets intensity: you can be the most gracious person in the room and the most determined.",
		"On the Scorpio–Sagittarius cusp, you combine Scorpio depth with Sagittarius daring, a serious mind with a wild streak.",
		"On the Sagittarius–Capricorn cusp, you have big dreams and the discipline to chase them.",
		"On the Capricorn–Aquarius cusp, you are a practical rebel who changes systems from the inside.",
		"On the Aquarius–Pisces cusp, you blend clear, original thinking with very deep feeling."];
	// personal year (numerology: month + day + the digits of the birthday year, reduced to 1..9)
	var PYEAR = { 1: ["a year of fresh starts", "Doors open for new projects, and the first steps you take before your next birthday matter more than usual."],
		2: ["a year of partnership", "Patience and teamwork pay off, and a friendship or partnership may become important."],
		3: ["a year of expression", "Say yes to creative invitations; your words and ideas travel further than you expect."],
		4: ["a year of building", "Lay foundations: the routines, savings and skills you build now will hold you up for years."],
		5: ["a year of change", "Expect movement: a trip, a move or a surprise change of plan that turns out well."],
		6: ["a year of home and heart", "Family, home and responsibility take centre stage, and love grows through care."],
		7: ["a year of reflection", "A quieter year for study, rest and inner work; the answers come when you slow down."],
		8: ["a year of achievement", "Effort turns into results, so ask for what you are worth and expect to be taken seriously."],
		9: ["a year of completion", "Finish, forgive and clear some space; something ends so that something better can arrive."] };
	var PTAIL = { Fire: ["Your fire likes this, as long as you pace yourself.", "Bring your courage, and keep a little patience in your pocket.", "Lead with enthusiasm and let others help carry it."],
		Earth: ["Your earthy patience is exactly what this asks for.", "Keep a simple plan and adjust it each season.", "Trust slow progress; it is still progress."],
		Air: ["Talk it through: the right conversation unlocks the rest.", "Your ideas are the spark, and a calendar makes them real.", "Stay curious, and write the good ideas down."],
		Water: ["Let your intuition choose the timing.", "Protect your energy and the rest will follow.", "Feelings are your compass this year, so trust them."] };
	var LIFEPATH = { 1: "The independent leader: you are here to start things and stand on your own feet.", 2: "The peacemaker: you are here to bring people together and to listen deeply.",
		3: "The creative communicator: you are here to express yourself and lift people's spirits.", 4: "The builder: you are here to create order, security and work that lasts.",
		5: "The adventurer: you are here to experience change, freedom and as much of the world as you can.", 6: "The nurturer: you are here to care, to heal and to make a home for others.",
		7: "The seeker: you are here to study, question and find the truth beneath appearances.", 8: "The powerhouse: you are here to master the material world and to use influence well.",
		9: "The humanitarian: you are here to give, to forgive and to see the bigger picture.",
		11: "Master number 11, the intuitive messenger: a sensitive 2 with an extra charge of inspiration and insight.",
		22: "Master number 22, the master builder: a 4 with the vision to turn big dreams into real structures.",
		33: "Master number 33, the master teacher: a 6 whose care reaches far beyond the family." };
	var FEB29 = { title: "The Leap-Day Original",
		summary: ["Born on the rarest birthday of all, you celebrate properly only once every four years, and you are used to explaining it.",
			"Leap-day people often feel slightly outside ordinary time: a little younger than their age, a little older than their friends.",
			"Pisces imagination meets a Cancer-flavoured decan here, so you mix dreaminess with a strong instinct to look after people.",
			"Day number 2 adds tact and sensitivity: you read moods quickly and do your best work beside someone you trust."],
		str: ["Unforgettable", "Imaginative", "Adaptable", "Reads people well"], chal: ["Feeling different from everyone else", "Weak boundaries", "Putting yourself last"],
		love: "In love you are romantic and loyal, and a partner who makes a fuss of your birthday in the off years wins your heart for good. You notice the small changes in the people you love.",
		work: "You do well in creative, caring and unusual work, where being one of a kind is an advantage. Teamwork multiplies your income more than solo sprints do.",
		motto: "Rare by nature, kind by choice.", advice: "Celebrate on the 28th, the 1st, or both: you have earned the extra cake.", colour: "lagoon blue, with silver" };

	function pick(arr, n) { return arr[((n % arr.length) + arr.length) % arr.length]; }
	function digitSum(n) { n = Math.abs(n); var s = 0; while (n > 0) { s += n % 10; n = Math.floor(n / 10); } return s; }
	function reduce9(n) { n = Math.abs(n); while (n > 9) n = digitSum(n); return n; }
	function reduceKeep(n) { n = Math.abs(n); while (n > 9 && n !== 11 && n !== 22 && n !== 33) n = digitSum(n); return n; }
	function signOfDoy(n) { var best = null; SIGNS.forEach(function (s) { var off = (n - s.start + 366) % 366; if (off < s.len && (!best || off < best.off)) best = { s: s, off: off }; }); return best; }
	function signOf(mo, d) { return signOfDoy(doy(mo, d)).s; }
	function decanOf(mo, d) {
		var so = signOfDoy(doy(mo, d)), s = so.s, k = Math.min(2, Math.floor(so.off * 3 / s.len));
		var a = Math.ceil(k * s.len / 3), b = Math.ceil((k + 1) * s.len / 3) - 1, fa = fromDoy(((s.start + a - 1) % 366) + 1), fb = fromDoy(((s.start + b - 1) % 366) + 1);
		return { sign: s, n: k + 1, pos: so.off, co: SIGNS[(s.i + 4 * k) % 12], dates: MONTHS[fa.mo - 1].slice(0, 3) + " " + fa.d + " – " + MONTHS[fb.mo - 1].slice(0, 3) + " " + fb.d };
	}
	function cuspOf(mo, d) {
		var so = signOfDoy(doy(mo, d)), s = so.s;
		if (so.off <= 2) return { other: SIGNS[(s.i + 11) % 12], text: CUSP[s.i], when: "the first days of " + s.name };
		if (so.off >= s.len - 3) return { other: SIGNS[(s.i + 1) % 12], text: CUSP[(s.i + 1) % 12], when: "the last days of " + s.name };
		return null;
	}
	function titleOf(mo, d) {
		if (mo === 2 && d === 29) return FEB29.title;
		var dc = decanOf(mo, d), row = DEC[dc.sign.name][dc.n - 1], dn = reduce9(d), k = Math.floor((d - 1) / 9);
		var noun = pick(row[0], d + dc.n), t = "The " + ADJ[dn][k] + " " + noun;
		if ((d + mo) % 3 === 0) t += " " + pick(row[1], d + mo);
		return t;
	}
	function birthdayYear(mo, d, today) {   // the year of the most recent birthday on or before today
		var y = today.y, dd = mo === 2 && d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1 ? 28 : d;
		return today.mo < mo || (today.mo === mo && today.d < dd) ? y - 1 : y;
	}
	function todayParts() { var n = new Date(); return { y: n.getFullYear(), mo: n.getMonth() + 1, d: n.getDate() }; }
	function yearAhead(mo, d, yr, element) {
		var py = reduce9(mo + d + digitSum(yr)) || 9, p = PYEAR[py];
		return { year: yr, number: py, theme: p[0], text: "From your " + yr + " birthday to your " + (yr + 1) + " one: " + p[0] + ". " + p[1] + " " + pick(PTAIL[element], yr + d) };
	}
	function uniq(list, more) { var out = []; list.concat(more || []).forEach(function (x) { if (x && out.indexOf(x) < 0) out.push(x); }); return out; }
	// a day near day-of-year n that falls in sign index want (steps outwards from n)
	function matchNear(n, want) {
		for (var k = 0; k < 40; k++) { var a = fromDoy((((n + (k % 2 ? -1 : 1) * Math.ceil(k / 2)) - 1) % 366 + 366) % 366 + 1); if (signOf(a.mo, a.d).i === want) return a; }
		return fromDoy(((n - 1) % 366 + 366) % 366 + 1);
	}

	// profile(month, day[, year of the birthday to forecast from]) -- everything is deterministic in its inputs
	function profile(mo, d, forecastYear) {
		mo = +mo; d = +d;
		if (!valid(mo, d)) return null;
		var dc = decanOf(mo, d), s = dc.sign, row = DEC[s.name][dc.n - 1], tx = TXT[s.name], dn = reduce9(d), nb = NUM[dn], k = Math.floor((d - 1) / 9), n = doy(mo, d);
		var cusp = cuspOf(mo, d), co = TXT[dc.co.name], yr = forecastYear || birthdayYear(mo, d, todayParts()), leap = mo === 2 && d === 29;
		var p = { mo: mo, d: d, date: MONTHS[mo - 1] + " " + d, title: titleOf(mo, d),
			sign: { name: s.name, glyph: s.glyph, dates: s.dates, i: s.i }, element: s.element, modality: s.modality, ruler: s.ruler,
			decan: { n: dc.n, co: dc.co.name, dates: dc.dates, text: dc.n === 1 ? "First decan of " + s.name + " (pure " + s.name + ")" : (dc.n === 2 ? "Second" : "Third") + " decan of " + s.name + ", co-ruled by " + dc.co.name },
			cusp: cusp ? { with: cusp.other.name, text: cusp.text, when: cusp.when } : null,
			dayNumber: reduceKeep(d), birthDayNumber: dn, numberName: nb.name };
		if (leap) {
			p.summary = FEB29.summary.join(" "); p.strengths = FEB29.str.slice(); p.challenges = FEB29.chal.slice(); p.love = FEB29.love; p.work = FEB29.work;
			p.motto = FEB29.motto; p.advice = FEB29.advice; p.luckyColour = FEB29.colour;
		} else {
			var sum = [pick(tx.open, d + dc.n), pick(row[2], d), pick(nb.sum, k)];
			if (cusp) sum.push(cusp.text);
			p.summary = sum.join(" ");
			var si = n % 6, st = uniq([tx.str[si], tx.str[(si + 3) % 6], row[5]], []);
			var coS = dc.n === 1 ? tx.str[(si + 1) % 6] : pick(co.str, n + 2);
			st = uniq(st, [coS, pick(nb.str, k), pick(nb.str, k + 1), tx.str[(si + 2) % 6]]).slice(0, 4);
			p.strengths = st;
			var ci = n % 5; p.challenges = uniq([tx.chal[ci], tx.chal[(ci + 2) % 5], pick(nb.chal, k)], [pick(nb.chal, k + 1), tx.chal[(ci + 4) % 5]]).slice(0, 3);
			p.love = pick(tx.love, n) + " " + pick(nb.love, k + d);
			p.work = pick(tx.work, n + 1) + " " + pick(nb.work, k + d);
			var mi = (n + dc.n) % 3; p.motto = mi < 2 ? row[4][mi] : DAYMOTTO[dn][k];
			p.advice = (n % 5) < 3 ? tx.adv[n % 3] : pick(nb.adv, n);
			var acc = NUM_COLOUR[dn]; p.luckyColour = row[3].indexOf(acc) >= 0 || acc.indexOf(row[3]) >= 0 ? row[3] : row[3] + ", with " + acc;
		}
		p.luckyColour = p.luckyColour.charAt(0).toUpperCase() + p.luckyColour.slice(1);
		p.luckyDay = s.weekday;
		p.luckyNumbers = uniq([dn, d, (n * 7) % 44 + 1, (mo * 5 + d * 3) % 49 + 1, s.i + 10, dn + 18]).slice(0, 4).sort(function (a, b) { return a - b; });
		p.yearAhead = yearAhead(mo, d, yr, s.element);
		p.matches = [[124, 4, "Same element (" + s.element + "): you understand each other without trying."], [-124, 8, "Same element (" + s.element + "): an easy, natural rhythm."],
			[181, 6, "Your opposite sign: different strengths that balance yours."]].map(function (x) {
			var t = matchNear(n + x[0], (s.i + x[1]) % 12); return { mo: t.mo, d: t.d, date: MONTHS[t.mo - 1] + " " + t.d, title: titleOf(t.mo, t.d), sign: SIGNS[(s.i + x[1]) % 12].name, why: x[2] };
		});
		p.forFun = "For fun only: a playful character sketch, not a prediction and not science.";
		return p;
	}
	// Lunar New Year 1900-2100 (China, UTC+8), one letter per year = days after 21 January (A = Jan 21). Computed as the new moon falling on
	// 21 Jan - 20 Feb (Astronomy Engine, via the zodiac page's lib), then corrected for the years that rule gets wrong (1916, 1920, 1985).
	// Approximate outside that check: verify against an almanac before relying on a date right at the turn of a year.
	var LNY = "K^SI[OEXMBUJ]QFYOCVLASH[PDXMCUJ\\QFYODVK^SGZPEXMBUI\\QGYNDWK]SHZPEXMATJ\\QGZNCVK]RH[PEXMATI\\QGZOCUK^RH[PDWLBTI]RFYNCUK^SH[PEWLBUI\\QFXNCVK^SHZODWLBUJ\\QFYMCVL^SHZODWMATI\\PFYNCVK^RGZPDWMBTI\\QFYNDUJ]RGZPEWLAT";
	var LNY_FIX = { 1916: 13, 1920: 30, 1985: 30 };
	var ANIMALS = ["Rat", "Ox", "Tiger", "Rabbit", "Dragon", "Snake", "Horse", "Goat", "Monkey", "Rooster", "Dog", "Pig"], CN_EL = ["Wood", "Fire", "Earth", "Metal", "Water"];
	function lunarNewYear(y) {
		if (y < 1900 || y > 2100) return null;
		var off = LNY_FIX[y] !== undefined ? LNY_FIX[y] : LNY.charCodeAt(y - 1900) - 65, t = new Date(Date.UTC(y, 0, 21 + off));
		return { y: y, mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
	}
	function chinese(y, mo, d) {
		var ny = lunarNewYear(y), cy = y;
		if (ny && (mo < ny.mo || (mo === ny.mo && d < ny.d))) cy = y - 1;
		var a = ((cy - 4) % 12 + 12) % 12, st = ((cy - 4) % 10 + 10) % 10;
		return { year: cy, animal: ANIMALS[a], element: CN_EL[Math.floor(st / 2)], yin: st % 2 === 1, approximate: !ny, newYear: ny };
	}
	function lifePath(y, mo, d) {
		var a = reduceKeep(mo), b = reduceKeep(d), c = reduceKeep(digitSum(y)), n = reduceKeep(a + b + c);
		return { n: n, master: n === 11 || n === 22 || n === 33, steps: "month " + mo + " → " + a + ", day " + d + " → " + b + ", year " + y + " → " + c + "; " + a + " + " + b + " + " + c + " = " + (a + b + c) + (a + b + c !== n ? " → " + n : ""), text: LIFEPATH[n] };
	}
	// yearProfile(y, m, d[, today {y, mo, d}]) = profile + life path, Chinese zodiac, age, and the forecast for the current birthday year
	function yearProfile(y, mo, d, today) {
		y = +y; mo = +mo; d = +d;
		if (!(y >= 1 && y <= 9999) || !valid(mo, d) || (mo === 2 && d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1)) return null;
		today = today || todayParts();
		var by = birthdayYear(mo, d, today), p = profile(mo, d, by);
		p.y = y; p.age = by - y; p.lifePath = lifePath(y, mo, d); p.chinese = chinese(y, mo, d);
		return p;
	}
	var ALL = null;
	function all() {
		if (ALL) return ALL;
		ALL = [];
		for (var n = 1; n <= 366; n++) { var t = fromDoy(n); ALL.push({ mo: t.mo, d: t.d, title: titleOf(t.mo, t.d), sign: signOf(t.mo, t.d).name, element: signOf(t.mo, t.d).element }); }
		return ALL;
	}
	function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
	function search(q, n) {
		var w = norm(q).split(" ").filter(Boolean); if (!w.length) return [];
		return all().filter(function (e) { var t = " " + norm(e.title + " " + e.sign + " " + MONTHS[e.mo - 1]); return w.every(function (x) { return t.indexOf(" " + x) >= 0; }); }).slice(0, n || 40);
	}
	// short two-sentence summary for the compact cards on /birthday and /zodiac
	function short(mo, d) {
		var p = profile(mo, d, 2000); if (!p) return null;
		var s = p.summary.match(/[^.!?]+[.!?]+/g) || [p.summary];
		return { title: p.title, text: (s[0].trim() + " " + (s[1] || "").trim()).trim(), sign: p.sign.name, url: "/birthday-personality?m=" + mo + "&d=" + d };
	}
	var BP = { MONTHS: MONTHS, SIGNS: SIGNS, doy: doy, fromDoy: fromDoy, daysIn: daysIn, valid: valid, signOf: signOf, decanOf: decanOf, cuspOf: cuspOf, titleOf: titleOf,
		profile: profile, yearProfile: yearProfile, lifePath: lifePath, chinese: chinese, lunarNewYear: lunarNewYear, reduce9: reduce9, reduceKeep: reduceKeep,
		birthdayYear: birthdayYear, all: all, search: search, short: short, norm: norm };
	if (typeof module !== "undefined" && module.exports) module.exports = BP; else root.BP = BP;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Animal Personality -- pure engine (no DOM). Browser global `MESAnimal`; node: require('./tool_apps_src/animal-personality/lib.js').
 * Page: mes.fm/animal-personality (a sub-page of the MES Birthday Personality brand). Tests: node tool_apps_src/animal-personality-tests.js
 *
 * FOR FUN ONLY. Every question, animal profile and tier name here is original writing for mes.fm.
 * Model: 24 statements, 6 for each of four traits (half of them reversed), answered 1-5. Each trait score runs -1..+1:
 *   E = Energy   (+ outgoing, lively        - quiet, inward)
 *   H = Heart    (+ warm, feeling-led        - cool, logic-led)
 *   O = Order    (+ planner, steady          - free, spontaneous)
 *   B = Boldness (+ daring, competitive      - gentle, easy-going)
 * Each animal sits at a point in that 4D space; your animal is the nearest point. How RARE an animal is comes from the model itself:
 * RARITY = the share of 40,000 simulated test-takers (answers drawn around the middle, like real survey answers) that land on it.
 * Tiers are cut from those shares, so the ladder is honest about this test, not a claim about the world population. */
(function (root) {
	"use strict";
	var TRAITS = [
		{ k: "E", name: "Energy", lo: "Quiet", hi: "Outgoing", col: "#e8590c" },
		{ k: "H", name: "Heart", lo: "Logic-led", hi: "Feeling-led", col: "#d6336c" },
		{ k: "O", name: "Order", lo: "Spontaneous", hi: "Planner", col: "#1c7ed6" },
		{ k: "B", name: "Boldness", lo: "Gentle", hi: "Daring", col: "#7048e8" }
	];
	var TK = ["E", "H", "O", "B"];

	// [trait, +1 = agreeing means more of the trait / -1 = reversed, statement]
	var QUESTIONS = [
		["E", 1, "A room full of new people gives me energy."], ["H", 1, "I can tell how a friend feels before they say a word."],
		["O", 1, "I like knowing the plan for the weekend by Thursday."], ["B", 1, "When something scary is also exciting, I usually say yes."],
		["E", -1, "After a busy day out, I need a quiet evening to recharge."], ["H", -1, "When a friend has a problem, my first move is to fix it, not to comfort them."],
		["O", -1, "My best days are the ones I did not plan."], ["B", -1, "I would rather keep the peace than win an argument."],
		["E", 1, "I am usually the one who starts the conversation."], ["H", 1, "A sad film or song can stay with me for days."],
		["O", 1, "My desk, phone or room is organised the way I like it."], ["B", 1, "I like being the one who makes the final call."],
		["E", -1, "I think things through on my own before I share them."], ["H", -1, "Facts matter more to me than feelings when I decide."],
		["O", -1, "Deadlines are more of a suggestion to me."], ["B", -1, "I prefer to follow a good leader than to lead."],
		["E", 1, "I tell stories with my hands and my whole face."], ["H", 1, "I go out of my way to make sure nobody feels left out."],
		["O", 1, "I finish one task before I start the next."], ["B", 1, "Competition brings out my best."],
		["E", -1, "A small group of close friends beats a big party."], ["H", -1, "People sometimes say I am too blunt."],
		["O", -1, "I pack for a trip an hour before I leave."], ["B", -1, "Taking big risks with money or safety makes me uneasy."]
	].map(function (q, i) { return { i: i, t: q[0], s: q[1], text: q[2] }; });
	var SCALE = ["Strongly disagree", "Disagree", "Not sure", "Agree", "Strongly agree"];

	// id, name, emoji, point [E,H,O,B], one-line tagline, portrait, strengths, watch-outs, at work, best companions (ids)
	var A = [
		["dog", "Dog", "🐕", [0.35, 0.45, 0.15, 0.0], "Loyal heart, friendly face.", "You are the friend people text first. You show up, you remember birthdays, and you make strangers feel like regulars. Your happiness is simple and contagious: a walk, a meal, the people you love in one room.", ["Loyal through thick and thin", "Warm with newcomers", "Reliable when it counts"], ["Saying yes to everyone", "Taking criticism to heart"], "Team player who keeps morale up; great in care, service, coaching and any job built on trust.", ["horse", "bear", "dolphin"]],
		["cat", "Cat", "🐈", [-0.35, -0.15, -0.05, 0.1], "Independent, curious, on your own terms.", "You keep your own schedule and your own counsel. People who earn your trust find a sharp wit and a surprisingly soft side, but you never perform for an audience. You notice everything and comment on little.", ["Self-sufficient", "Calm in a crisis", "Honest about what you want"], ["Seeming distant when you are just thinking", "Letting chances pass if they need small talk"], "Best with room to work alone: research, design, writing, coding, anything where results count more than meetings.", ["owl", "fox", "turtle"]],
		["horse", "Horse", "🐎", [0.3, 0.1, 0.35, 0.35], "Steady power, always moving.", "You love momentum. Give you a goal and a clear road and you will run it all day, carrying others along. You are practical, hard-working and happiest outdoors or on the move.", ["Stamina for long projects", "Dependable and fair", "Gets things moving"], ["Restless when stuck indoors", "Pushing yourself past tired"], "Thrives in roles with clear targets and visible progress: logistics, sport, sales, operations, trades.", ["dog", "eagle", "lion"]],
		["bear", "Bear", "🐻", [-0.3, 0.4, 0.3, 0.25], "Gentle until it matters.", "You are calm, homely and protective. Most days you are the easiest person in the room to be around; threaten someone you love and a very different side appears. You like comfort, good food and a well-stocked cupboard.", ["Protective of your people", "Patient and steady", "Strong under pressure"], ["Hibernating when life gets hard", "Holding a grudge quietly"], "The steady hand: management, healthcare, building, any role that needs calm strength.", ["dog", "wolf", "panda"]],
		["rabbit", "Rabbit", "🐇", [0.05, 0.4, -0.3, -0.5], "Quick, kind, easily delighted.", "You are light on your feet and light in spirit. You read a room in a second, you avoid conflict like a puddle, and you have a gift for small joys. Under the soft surface is a quick mind that sees danger early.", ["Sensitive to others' moods", "Quick to adapt", "Brings lightness to a group"], ["Freezing when things get tense", "Worrying about what might go wrong"], "Good in creative, caring and fast-changing jobs: hospitality, teaching young children, design, social media.", ["deer", "panda", "otter"]],
		["owl", "Owl", "🦉", [-0.6, -0.2, 0.6, -0.1], "Wise, watchful, well prepared.", "You think before you speak, and when you speak people listen. You love understanding how things work and you keep notes, lists and back-up plans. Night-time quiet is your favourite time to think.", ["Deep thinker", "Careful and accurate", "Gives advice worth taking"], ["Overthinking simple choices", "Hiding behind research instead of acting"], "Natural expert: science, law, finance, engineering, libraries, analysis.", ["cat", "turtle", "raven"]],
		["dolphin", "Dolphin", "🐬", [0.7, 0.55, -0.2, 0.05], "Playful, social, clever.", "You are fun with a purpose. You lift every group you join, learn by playing, and connect people who should know each other. You hate to see anyone left out of the game.", ["Brings people together", "Learns fast by doing", "Infectious good mood"], ["Avoiding hard, lonely work", "Spreading yourself across too many friends"], "Shines in teams and with the public: teaching, events, marketing, community work, entertainment.", ["dog", "otter", "phoenix"]],
		["fox", "Fox", "🦊", [0.2, -0.4, -0.45, 0.3], "Clever, quick, a little mischievous.", "You find the shortcut nobody else saw. You read people well, keep your plans flexible and enjoy a bit of mischief. Rules are, to you, more like a first draft.", ["Inventive problem-solver", "Charming when you want to be", "Thrives in chaos"], ["Bending rules a little too far", "Getting bored once the puzzle is solved"], "Best where wit wins: startups, negotiation, comedy, journalism, troubleshooting.", ["cat", "raven", "otter"]],
		["deer", "Deer", "🦌", [-0.5, 0.55, 0.0, -0.6], "Gentle, graceful, deeply aware.", "You move through life carefully and kindly. You feel the mood of a place before anyone else, you need calm to be at your best, and the people close to you find you endlessly tender.", ["Kind and gentle", "Highly perceptive", "Graceful under quiet pressure"], ["Running from conflict", "Absorbing other people's stress"], "Suited to calm, meaningful work: counselling, nursing, art, nature, music.", ["rabbit", "panda", "bear"]],
		["otter", "Otter", "🦦", [0.7, 0.3, -0.55, -0.2], "Playful, curious, never bored.", "Life is a river to you, and you plan to enjoy it. You collect hobbies, jokes and friends, and you turn chores into games. Nobody has more fun at a lake, a party or a long car ride.", ["Joyful and easy to be with", "Curious about everything", "Makes work feel like play"], ["Leaving things unfinished", "Dodging serious talks with a joke"], "Happiest with variety: creative agencies, travel, youth work, product testing, anything hands-on.", ["dolphin", "rabbit", "fox"]],
		["panda", "Panda", "🐼", [-0.2, 0.35, -0.45, -0.65], "Easy-going, cuddly, unhurried.", "You refuse to rush. You are the calm in other people's storms, happy with simple pleasures and very hard to annoy. Underneath the relaxed look is a stubborn streak about doing things your own way.", ["Calm and soothing", "Accepting of others", "Content with little"], ["Procrastination", "Letting others decide too often"], "Good where patience counts: care, craft, gardening, support roles, slow and careful work.", ["bear", "deer", "rabbit"]],
		["wolf", "Wolf", "🐺", [-0.2, 0.5, 0.5, 0.6], "Fierce loyalty, quiet strength.", "Your pack comes first. You are selective about who gets in, but once someone is yours you will walk through fire for them. You lead from the middle of the group, not from the front.", ["Loyal and protective", "Organised and disciplined", "Strong sense of fairness"], ["Distrust of outsiders", "Carrying too much alone"], "Strong in teams with a mission: emergency services, military, coaching, project leadership.", ["bear", "eagle", "dog"]],
		["lion", "Lion", "🦁", [0.7, 0.2, 0.3, 0.75], "Proud, generous, born to lead.", "You step forward when others step back. You like being seen, you are generous with praise and protection, and you set the tone for any room you walk into.", ["Natural leader", "Generous and protective", "Confident under pressure"], ["Needing the spotlight", "Pride that makes apologies hard"], "Made for the front: leadership, performing, public speaking, founding things.", ["horse", "eagle", "tiger"]],
		["eagle", "Eagle", "🦅", [-0.1, -0.5, 0.65, 0.6], "Focused, ambitious, sees far.", "You set the long goal and fly straight at it. You are sharp, independent and demanding, of yourself above all, and you see the big picture while others argue about the details.", ["Clear long-term vision", "Self-disciplined", "Decisive"], ["Impatience with slower people", "Coming across as cold"], "Strategy and high standards: management, aviation, surgery, investing, elite sport.", ["wolf", "lion", "owl"]],
		["octopus", "Octopus", "🐙", [-0.55, -0.55, -0.55, 0.0], "Brilliant, unusual, hard to pin down.", "Your mind works in eight directions at once. You solve odd problems in odd ways, change colour to fit any setting and keep most of yourself hidden. People find you fascinating and slightly mysterious.", ["Original thinker", "Adapts to anything", "Brilliant at puzzles"], ["Hard for others to read", "Wandering off mid-project"], "Inventor territory: research, engineering, art, hacking, anything nobody has done before.", ["fox", "raven", "cat"]],
		["turtle", "Turtle", "🐢", [-0.75, 0.2, 0.75, -0.5], "Patient, wise, built to last.", "You win the long race. You are careful, steady and in no hurry, and you have a quiet wisdom that comes from watching more than talking. Your shell is home, and you carry it well.", ["Patience few people have", "Steady and dependable", "Wise and calm advice"], ["Slow to change course", "Retreating into your shell"], "Long-game careers: archives, accounting, conservation, crafts, research that takes years.", ["owl", "panda", "bear"]],
		["tiger", "Tiger", "🐅", [0.15, -0.55, 0.15, 0.9], "Intense, fearless, single-minded.", "You do nothing halfway. When you want something, you go for it with total focus and real courage. You need freedom and respect, and you give both back to people who stand up to you.", ["Courageous", "Intense focus", "Independent"], ["Steamrolling quieter people", "Short temper when blocked"], "Where nerve wins: competitive sport, entrepreneurship, crisis work, trading, exploration.", ["lion", "eagle", "dragon"]],
		["raven", "Raven", "🐦‍⬛", [-0.75, -0.65, 0.25, 0.5], "Sharp, mysterious, knows a secret.", "You see what others miss and you remember it. Dry humour, a love of riddles and a taste for the unusual make you unforgettable to the few who really know you.", ["Brilliant observer", "Dry, clever humour", "Fearless about the unusual"], ["Keeping people at arm's length", "Cynicism"], "Detective work of all kinds: investigation, writing, security, history, data.", ["owl", "octopus", "fox"]],
		["phoenix", "Phoenix", "🐦‍🔥", [0.85, 0.85, -0.75, 0.85], "Blazing heart, rises again.", "You are all fire and feeling. You throw yourself into causes, people and adventures, burn out spectacularly, and somehow come back brighter every time. Nobody who meets you forgets you.", ["Unstoppable comeback spirit", "Inspires others", "Passionate and brave"], ["Burning out", "All-or-nothing moods"], "Movements, not jobs: activism, the arts, founding, performing, anything you believe in.", ["dolphin", "lion", "dragon"]],
		["dragon", "Dragon", "🐉", [-0.75, -0.75, 0.75, 0.85], "Rare, powerful, a mind of its own.", "You guard your treasure and your plans. Strategic, self-reliant and formidable, you prefer to act alone and decisively. Few people see past the armour; those who do find fierce loyalty.", ["Master strategist", "Unshakeable will", "Formidable focus"], ["Trusting almost no one", "Hoarding work and knowledge"], "Long-range power: strategy, law, investing, founding, anything that rewards patience and nerve.", ["tiger", "raven", "eagle"]]
	];
	var ANIMALS = A.map(function (r) { return { id: r[0], name: r[1], emoji: r[2], p: r[3], tag: r[4], text: r[5], str: r[6], watch: r[7], work: r[8], pals: r[9] }; });
	var BY = {}; ANIMALS.forEach(function (a) { BY[a.id] = a; });

	// Tier names (our own). Cut by share of simulated test-takers, rarest first.
	var TIERS = [
		{ id: "legend", name: "Legendary", note: "Fewer than 1 in 100 people", max: 0.01 },
		{ id: "rare", name: "Rare", note: "About 1 to 3 in 100", max: 0.03 },
		{ id: "uncommon", name: "Uncommon", note: "About 3 to 6 in 100", max: 0.06 },
		{ id: "familiar", name: "Familiar", note: "About 6 to 10 in 100", max: 0.10 },
		{ id: "everyday", name: "Everyday", note: "More than 1 in 10", max: 1.01 }
	];

	function dist2(a, b) { var s = 0; for (var i = 0; i < 4; i++) { var d = a[i] - b[i]; s += d * d; } return s; }
	function rank(v) {
		return ANIMALS.map(function (a) { var d = Math.sqrt(dist2(v, a.p)); return { a: a, d: d, match: Math.max(0, Math.round(100 - d * 30)) }; })
			.sort(function (x, y) { return x.d - y.d; });
	}
	function nearest(v) { return rank(v)[0].a; }

	// answers: array of 24 values 1..5 (0 / null = skipped). Returns trait vector -1..1 per trait (skipped = neutral).
	function scores(ans) {
		var sum = { E: 0, H: 0, O: 0, B: 0 }, n = { E: 0, H: 0, O: 0, B: 0 };
		QUESTIONS.forEach(function (q, i) {
			var v = ans && ans[i]; if (!(v >= 1 && v <= 5)) return;
			sum[q.t] += ((v - 3) / 2) * q.s; n[q.t]++;
		});
		return TK.map(function (k) { return n[k] ? Math.round(sum[k] / n[k] * 1000) / 1000 : 0; });
	}
	function answered(ans) { var c = 0; for (var i = 0; i < QUESTIONS.length; i++) if (ans && ans[i] >= 1 && ans[i] <= 5) c++; return c; }

	// seeded PRNG (mulberry32), so the rarity table is the same in every browser and in the tests
	function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	var SHARE = null;
	function shares() {
		if (SHARE) return SHARE;
		var r = rng(20261207), N = 40000, cnt = {}, ans = new Array(24);
		ANIMALS.forEach(function (a) { cnt[a.id] = 0; });
		for (var k = 0; k < N; k++) {
			// each simulated person has a true lean per trait (normal, sd 0.45) and answers noisily around it
			var lean = TK.map(function () { return gauss(r) * 0.45; });
			for (var i = 0; i < 24; i++) {
				var q = QUESTIONS[i], li = TK.indexOf(q.t), x = 3 + 2 * lean[li] * q.s + gauss(r) * 0.9;
				ans[i] = Math.max(1, Math.min(5, Math.round(x)));
			}
			cnt[nearest(scores(ans)).id]++;
		}
		SHARE = {}; ANIMALS.forEach(function (a) { SHARE[a.id] = cnt[a.id] / N; });
		return SHARE;
	}
	function gauss(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
	function tierOf(id) { var s = shares()[id]; for (var i = 0; i < TIERS.length; i++) if (s < TIERS[i].max) return TIERS[i]; return TIERS[TIERS.length - 1]; }
	function ladder() {   // tiers rarest first, each with its animals (rarest first)
		var sh = shares();
		return TIERS.map(function (t) {
			return { tier: t, animals: ANIMALS.filter(function (a) { return tierOf(a.id) === t; }).sort(function (x, y) { return sh[x.id] - sh[y.id]; }) };
		});
	}
	function oneIn(id) { var s = shares()[id]; return s > 0 ? Math.max(1, Math.round(1 / s)) : 0; }

	function result(ans) {
		var v = scores(ans), r = rank(v), a = r[0].a, t = tierOf(a.id);
		return { v: v, animal: a, tier: t, share: shares()[a.id], oneIn: oneIn(a.id), top: r.slice(0, 3), all: r };
	}

	// Birthday animal (for fun, linked to mes.fm/birthday-personality): sign element + modality + day number give a point, nearest animal wins.
	var EL = { Fire: [0.45, 0.05, -0.15, 0.5], Earth: [-0.3, 0.05, 0.5, 0.0], Air: [0.45, -0.35, -0.2, 0.0], Water: [-0.35, 0.5, -0.05, -0.15] };
	var MOD = { Cardinal: [0.05, 0, 0.05, 0.3], Fixed: [-0.1, 0.05, 0.3, 0.05], Mutable: [0.1, 0.05, -0.35, -0.2] };
	var DAYN = [null, [0.15, 0, 0, 0.25], [-0.1, 0.25, 0, -0.2], [0.25, 0.05, -0.15, 0], [-0.1, 0, 0.3, 0], [0.2, -0.1, -0.25, 0.1], [0, 0.3, 0.1, -0.1], [-0.3, -0.2, 0.05, 0], [0.05, -0.15, 0.2, 0.3], [0.05, 0.3, -0.1, 0]];
	function birthdayAnimal(mo, d) {
		var B = root.BP || (typeof require === "function" ? safeReq("../birthday-personality/lib.js") : null);
		if (!B || !B.valid(mo, d)) return null;
		var p = B.profile(mo, d), dn = p.birthDayNumber || ((d - 1) % 9) + 1, e = EL[p.element], m = MOD[p.modality], n = DAYN[dn > 9 ? ((dn - 1) % 9) + 1 : dn];
		var v = [0, 1, 2, 3].map(function (i) { return Math.max(-1, Math.min(1, e[i] + m[i] + n[i])); });
		return { animal: nearest(v), v: v, sign: p.sign.name, element: p.element, modality: p.modality, dayNumber: dn, title: p.title };
	}
	function safeReq(p) { try { return require(p); } catch (e) { return null; } }

	// share-link code: 24 digits 0-5 (0 = skipped)
	function encode(ans) { var s = ""; for (var i = 0; i < 24; i++) { var v = ans && ans[i]; s += v >= 1 && v <= 5 ? v : 0; } return s; }
	function decode(s) { if (!/^[0-5]{24}$/.test(String(s || ""))) return null; return String(s).split("").map(function (c) { var v = +c; return v || null; }); }

	var api = { TRAITS: TRAITS, QUESTIONS: QUESTIONS, SCALE: SCALE, ANIMALS: ANIMALS, BY: BY, TIERS: TIERS, scores: scores, answered: answered, rank: rank, nearest: nearest,
		shares: shares, tierOf: tierOf, ladder: ladder, oneIn: oneIn, result: result, birthdayAnimal: birthdayAnimal, encode: encode, decode: decode };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESAnimal = api;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Animal Personality -- mes.fm/animal-personality (UI). Engine in lib.js (global MESAnimal); BP (birthday-personality lib) for the birthday animal.
 * Links: ?a=<24 digits 0-5>. State: localStorage mes-animal-personality:v1 = {ans:[...], i}. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("ap"), M = window.MESAnimal;
	if (!root || !M) return;
	var KEY = "mes-animal-personality:v1", N = M.QUESTIONS.length;
	var S = { ans: new Array(N).fill(null), i: 0, mx: 0, my: 3, sel: null };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv && Array.isArray(sv.ans) && sv.ans.length === N) { S.ans = sv.ans.map(function (v) { return v >= 1 && v <= 5 ? v : null; }); S.i = Math.min(N, Math.max(0, sv.i | 0)); if (sv.mx >= 0 && sv.mx < 4) S.mx = sv.mx; if (sv.my >= 0 && sv.my < 4) S.my = sv.my; } } catch (e) {}
	var fromLink = false;
	try {
		var qs = new URLSearchParams(location.search), code = M.decode(qs.get("a"));
		if (code) { S.ans = code; S.i = N; fromLink = true; }
		if (qs.has("a")) history.replaceState(null, "", location.pathname + location.hash);
	} catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ ans: S.ans, i: S.i, mx: S.mx, my: S.my })); } catch (e) {} }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(msg) { var t = $("ap-toast"); if (!t) { t = document.createElement("div"); t.id = "ap-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); }
	function an(a) { return /^[AEIOU]/.test(a.name) ? "an" : "a"; }

	/* ---------- quiz ---------- */
	function quiz() {
		var done = S.i >= N;
		$("ap-quiz").hidden = done; $("ap-out").hidden = !done;
		if (done) { result(); return; }
		var q = M.QUESTIONS[S.i];
		$("ap-count").textContent = "Question " + (S.i + 1) + " of " + N;
		$("ap-bar").style.width = (S.i / N * 100) + "%";
		$("ap-q").textContent = q.text;
		$("ap-scale").innerHTML = M.SCALE.map(function (lab, k) {
			var v = k + 1, on = S.ans[S.i] === v;
			return '<button type="button" role="radio" aria-checked="' + on + '" class="ap-opt ap-o' + v + (on ? " is-on" : "") + '" data-v="' + v + '"><span class="ap-dot" aria-hidden="true"></span><span class="ap-ol">' + lab + "</span></button>";
		}).join("");
		$("ap-back").disabled = S.i === 0;
	}
	function answer(v) { S.ans[S.i] = v; S.i++; save(); quiz(); if (S.i >= N) $("ap-out").scrollIntoView({ block: "start", behavior: "smooth" }); }
	$("ap-scale").addEventListener("click", function (e) { var b = e.target.closest(".ap-opt"); if (b) answer(+b.dataset.v); });
	$("ap-back").addEventListener("click", function () { if (S.i > 0) { S.i--; save(); quiz(); } });
	$("ap-skip").addEventListener("click", function () { S.ans[S.i] = null; S.i++; save(); quiz(); });
	$("ap-restart").addEventListener("click", restart);
	$("ap-again").addEventListener("click", function () { restart(); $("ap-quiz").scrollIntoView({ block: "start", behavior: "smooth" }); });
	function restart() { S.ans = new Array(N).fill(null); S.i = 0; save(); quiz(); ladderPaint(); mapPaint(); }
	document.addEventListener("keydown", function (e) {
		if ($("ap-quiz").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
		var t = e.target; if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
		if (/^[1-5]$/.test(e.key)) { e.preventDefault(); answer(+e.key); }
		else if (e.key === "ArrowLeft" && S.i > 0) { e.preventDefault(); S.i--; save(); quiz(); }
	});

	/* ---------- result ---------- */
	var R = null;
	function result() {
		R = M.answered(S.ans) >= 6 ? M.result(S.ans) : null;
		if (!R) { $("ap-name").textContent = "Answer a few more"; $("ap-tag").textContent = "You skipped too many statements to find your animal."; $("ap-emoji").textContent = "❔"; $("ap-tier").textContent = ""; return; }
		var a = R.animal;
		$("ap-emoji").textContent = a.emoji;
		$("ap-name").textContent = a.name;
		$("ap-tag").textContent = a.tag;
		$("ap-tier").innerHTML = '<span class="ap-tb ap-t-' + R.tier.id + '">' + R.tier.name + "</span> about 1 in " + R.oneIn + " people who take this test";
		$("ap-traits").innerHTML = M.TRAITS.map(function (t, i) {
			var v = R.v[i], pct = Math.abs(v) * 50, left = v < 0 ? 50 - pct : 50;
			var word = Math.abs(v) < 0.15 ? "Balanced" : (v < 0 ? t.lo : t.hi) + (Math.abs(v) > 0.6 ? ", strongly" : "");
			return '<div class="ap-tr"><div class="ap-trh"><b>' + t.name + "</b><span>" + word + '</span></div><div class="ap-trbar"><span class="ap-trl">' + t.lo + '</span><div class="ap-trk"><i style="left:' + left + "%;width:" + pct + "%;background:" + t.col + '"></i><em style="left:' + (50 + v * 50) + '%"></em></div><span class="ap-trr">' + t.hi + "</span></div></div>";
		}).join("");
		$("ap-top").innerHTML = R.top.map(function (x, k) {
			return '<button type="button" class="ap-tm" data-id="' + x.a.id + '"><span class="ap-tme" aria-hidden="true">' + x.a.emoji + '</span><span class="ap-tmn">' + (k ? "" : "<b>") + x.a.name + (k ? "" : "</b>") + '<small>' + M.tierOf(x.a.id).name + '</small></span><span class="ap-tmb"><i style="width:' + x.match + '%"></i></span><span class="ap-tmp">' + x.match + "%</span></button>";
		}).join("");
		$("ap-ph").textContent = "The " + a.name + " in you";
		$("ap-text").textContent = a.text;
		$("ap-str").innerHTML = a.str.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
		$("ap-watch").innerHTML = a.watch.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
		$("ap-work").innerHTML = "<b>At work:</b> " + esc(a.work);
		$("ap-pals").innerHTML = "<b>Gets on best with:</b> " + a.pals.map(function (id) { var p = M.BY[id]; return '<button type="button" class="ap-pal" data-id="' + id + '">' + p.emoji + " " + p.name + "</button>"; }).join(" ");
		if (fromLink) { fromLink = false; toast("Shared result loaded. Take the test yourself with “Take it again”."); }
	}
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b && !b.closest(".ap-ladder") && !b.closest(".ap-map")) detail(b.dataset.id, true); });
	function link() { return location.origin + location.pathname + "?a=" + M.encode(S.ans); }
	$("ap-copy").addEventListener("click", function () { copy(link()); });
	$("ap-sharebtn").addEventListener("click", function () {
		if (!R) return;
		var txt = "I am " + an(R.animal) + " " + R.animal.name + " " + R.animal.emoji + " (" + R.tier.name + "). Which animal are you?";
		if (navigator.share) navigator.share({ title: "MES Animal Personality", text: txt, url: link() }).catch(function () {}); else copy(txt + " " + link());
	});
	function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Copied"); }, function () { prompt("Copy this:", t); }); }

	/* ---------- rarity ladder ---------- */
	function ladderPaint() {
		var mine = R && S.i >= N ? R.animal.id : null, L = M.ladder(), n = L.length;
		$("ap-ladder").innerHTML = L.map(function (row, k) {
			var w = 46 + (k / (n - 1)) * 54;
			return '<div class="ap-tierrow ap-t-' + row.tier.id + '" style="width:' + w + '%"><div class="ap-tierh"><b>' + row.tier.name + "</b><small>" + row.tier.note + '</small></div><div class="ap-chips">' +
				row.animals.map(function (a) { return '<button type="button" class="ap-chip' + (a.id === mine ? " is-me" : "") + (a.id === S.sel ? " is-sel" : "") + '" data-id="' + a.id + '" title="' + a.name + ": about 1 in " + M.oneIn(a.id) + '"><span aria-hidden="true">' + a.emoji + "</span>" + a.name + (a.id === mine ? " <em>you</em>" : "") + "</button>"; }).join("") + "</div></div>";
		}).join("");
		$("ap-ladnote").textContent = mine ? "Yours is outlined." : "Take the test to see where you land.";
	}
	$("ap-ladder").addEventListener("click", function (e) { var b = e.target.closest(".ap-chip"); if (b) detail(b.dataset.id); });
	function detail(id, scroll) {
		var a = M.BY[id]; if (!a) return;
		S.sel = id; var t = M.tierOf(id), d = $("ap-detail");
		d.hidden = false;
		d.innerHTML = '<div class="ap-dh"><span class="ap-de" aria-hidden="true">' + a.emoji + '</span><div><h4>' + a.name + ' <span class="ap-tb ap-t-' + t.id + '">' + t.name + '</span></h4><p class="ap-dtag">' + esc(a.tag) + " About 1 in " + M.oneIn(id) + ' people who take this test.</p></div><button type="button" class="ap-dx" aria-label="Close">×</button></div><p>' + esc(a.text) + '</p><p class="ap-dmini"><b>Strengths:</b> ' + a.str.map(esc).join(" · ") + "<br><b>Watch out for:</b> " + a.watch.map(esc).join(" · ") + "<br><b>At work:</b> " + esc(a.work) + "</p>" +
			'<div class="ap-dtr">' + M.TRAITS.map(function (tr, i) { var v = a.p[i]; return '<span><b>' + tr.name + "</b> " + (Math.abs(v) < 0.15 ? "balanced" : (v < 0 ? tr.lo : tr.hi).toLowerCase()) + "</span>"; }).join("") + "</div>";
		ladderPaint(); mapPaint();
		if (scroll) $("ap-ladder").scrollIntoView({ block: "start", behavior: "smooth" });
	}
	$("ap-detail").addEventListener("click", function (e) { if (e.target.closest(".ap-dx")) { S.sel = null; $("ap-detail").hidden = true; ladderPaint(); mapPaint(); } });

	/* ---------- map (SVG scatter on two traits) ---------- */
	function fillMapSel() {
		var o = M.TRAITS.map(function (t, i) { return '<option value="' + i + '">' + t.name + " (" + t.lo + " → " + t.hi + ")</option>"; }).join("");
		$("ap-mx").innerHTML = o; $("ap-my").innerHTML = o; $("ap-mx").value = S.mx; $("ap-my").value = S.my;
	}
	function mapPaint() {
		var W = 600, H = 420, P = 40, X = S.mx, Y = S.my, mine = R && S.i >= N ? R : null;
		var sx = function (v) { return P + (v + 1) / 2 * (W - 2 * P); }, sy = function (v) { return H - P - (v + 1) / 2 * (H - 2 * P); };
		var tx = M.TRAITS[X], ty = M.TRAITS[Y], g = "";
		g += '<rect x="' + P + '" y="' + P + '" width="' + (W - 2 * P) + '" height="' + (H - 2 * P) + '" class="ap-mbg" rx="8"/>';
		g += '<line x1="' + sx(0) + '" y1="' + P + '" x2="' + sx(0) + '" y2="' + (H - P) + '" class="ap-max"/><line x1="' + P + '" y1="' + sy(0) + '" x2="' + (W - P) + '" y2="' + sy(0) + '" class="ap-max"/>';
		g += '<text x="' + P + '" y="' + (H - 12) + '" class="ap-mlab">← ' + tx.lo + '</text><text x="' + (W - P) + '" y="' + (H - 12) + '" class="ap-mlab ap-mr">' + tx.hi + ' →</text>';
		g += '<text x="10" y="' + (P - 14) + '" class="ap-mlab">↑ ' + ty.hi + '</text><text x="' + (P + 6) + '" y="' + (H - P - 8) + '" class="ap-mlab ap-msub">↓ ' + ty.lo + "</text>";
		// spread points that land on top of each other, then put a name above its point when another point sits just below it
		var pts = M.ANIMALS.map(function (a) { return { a: a, x: sx(a.p[X]), y: sy(a.p[Y]) }; });
		for (var it = 0; it < 40; it++) pts.forEach(function (p, i) { pts.forEach(function (q, j) {
			if (j <= i) return; var dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
			if (d < 38) { var f = (38 - d) / 2; dx /= d; dy /= d; if (dx === 0 && dy === 0) dx = 1; p.x -= dx * f; p.y -= dy * f; q.x += dx * f; q.y += dy * f; }
		}); });
		pts.forEach(function (p) { p.x = Math.max(P + 18, Math.min(W - P - 18, p.x)); p.y = Math.max(P + 18, Math.min(H - P - 30, p.y)); });
		pts.forEach(function (p) { p.up = p.y > P + 34 && pts.some(function (q) { return q !== p && Math.abs(q.x - p.x) < 44 && q.y > p.y && q.y - p.y < 46; }); });
		pts.forEach(function (pt) {
			var a = pt.a, x = pt.x, y = pt.y, me = mine && mine.animal.id === a.id, sel = S.sel === a.id;
			g += '<g class="ap-mpt' + (me ? " is-me" : "") + (sel ? " is-sel" : "") + '" data-id="' + a.id + '" tabindex="0" role="button" aria-label="' + a.name + '"><circle cx="' + x + '" cy="' + y + '" r="17"/><text x="' + x + '" y="' + (y + 6) + '" class="ap-memo">' + a.emoji + '</text><text x="' + x + '" y="' + (pt.up ? y - 22 : y + 31) + '" class="ap-mname">' + a.name + "</text></g>";
		});
		if (mine) { var mx = sx(mine.v[X]), my = sy(mine.v[Y]); g += '<g class="ap-you-pt"><circle cx="' + mx + '" cy="' + my + '" r="11"/><circle cx="' + mx + '" cy="' + my + '" r="3.5" class="ap-youc"/><text x="' + (mx + 15) + '" y="' + (my - 12) + '" class="ap-youl">You</text></g>'; }
		$("ap-map").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Animals placed by ' + tx.name + " and " + ty.name + '">' + g + "</svg>";
	}
	$("ap-mx").addEventListener("change", function () { S.mx = +this.value; if (S.mx === S.my) { S.my = (S.mx + 1) % 4; $("ap-my").value = S.my; } save(); mapPaint(); });
	$("ap-my").addEventListener("change", function () { S.my = +this.value; if (S.mx === S.my) { S.mx = (S.my + 3) % 4; $("ap-mx").value = S.mx; } save(); mapPaint(); });
	$("ap-map").addEventListener("click", function (e) { var g = e.target.closest(".ap-mpt"); if (g) detail(g.dataset.id); });
	$("ap-map").addEventListener("keydown", function (e) { var g = e.target.closest(".ap-mpt"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); detail(g.dataset.id); } });

	/* ---------- birthday animal ---------- */
	var BD = { mo: new Date().getMonth() + 1, d: new Date().getDate() };
	try { var bp = JSON.parse(localStorage.getItem("mes-birthday-personality:v1") || "null"); if (bp && bp.mine && bp.mine.mo) BD = { mo: bp.mine.mo, d: bp.mine.d }; } catch (e) {}
	function bdFill() {
		if (!window.BP) { $("ap-bdout").textContent = ""; return; }
		$("ap-bm").innerHTML = BP.MONTHS.map(function (m, i) { return '<option value="' + (i + 1) + '">' + m + "</option>"; }).join("");
		bdDays();
	}
	function bdDays() { var n = BP.daysIn(BD.mo), h = ""; for (var d = 1; d <= n; d++) h += "<option>" + d + "</option>"; $("ap-bd").innerHTML = h; BD.d = Math.min(BD.d, n); $("ap-bm").value = BD.mo; $("ap-bd").value = BD.d; bdShow(); }
	function bdShow() {
		var b = M.birthdayAnimal(BD.mo, BD.d); if (!b) return;
		var a = b.animal, same = R && S.i >= N && R.animal.id === a.id;
		$("ap-bdout").innerHTML = '<div class="ap-bdres"><span class="ap-bde" aria-hidden="true">' + a.emoji + '</span><div><p class="ap-bdt">Born on ' + BP.MONTHS[BD.mo - 1] + " " + BD.d + ": <b>the " + a.name + "</b></p><p class=\"ap-bds\">" + esc(b.sign) + " (" + b.element + ", " + b.modality.toLowerCase() + "), day number " + b.dayNumber + ". " + esc(a.tag) +
			(R && S.i >= N ? (same ? " <b>Same as your test result!</b>" : " Your test said " + an(R.animal) + " " + R.animal.name + ": you are more than your birthday.") : "") +
			'</p><p class="ap-bdl"><a href="/birthday-personality?m=' + BD.mo + "&d=" + BD.d + '">' + esc(b.title) + ": read this birthday's portrait →</a> <button type=\"button\" class=\"ap-pal\" data-id=\"" + a.id + '">About the ' + a.name + "</button></p></div></div>";
	}
	$("ap-bm").addEventListener("change", function () { BD.mo = +this.value; bdDays(); });
	$("ap-bd").addEventListener("change", function () { BD.d = +this.value; bdShow(); });

	fillMapSel(); quiz(); bdFill();
	setTimeout(function () { ladderPaint(); mapPaint(); }, 0);   // the rarity table takes ~0.15 s to work out the first time
	window.MESAnimalDebug = { S: S, answer: answer, detail: detail };
})();
