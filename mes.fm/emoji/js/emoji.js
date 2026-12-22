/* MES Emoji Copier -- mes.fm/emoji
 *
 * Click a tile, it's copied. Click the small corner button to expand it into
 * a large transparent-background PNG, drawn on a <canvas> from Twemoji's own
 * vector artwork (crisp at any export size) fetched from a CDN, falling back
 * to the device's own emoji font (blurry past ~160px -- system color-emoji
 * fonts are bitmap, not vector, so asking for a bigger font size just
 * upscales the same fixed-resolution glyph) if that emoji has no Twemoji
 * artwork or the fetch fails.
 * Each entry: c = emoji character(s), n = display name (also searched),
 * k = extra search keywords (optional), note = a line shown in the tooltip and
 * under the builder when the tile is copied (optional).
 */
(function () {
	"use strict";

	var $ = function (id) { return document.getElementById(id); };
	var RECENT_KEY = "mes-emoji-recent-v1";
	var MAX_RECENT = 14;
	var COLLAPSE_KEY = "mes-emoji-collapsed-v1";

	var EXPAND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
		'<polyline points="9 3 3 3 3 9"></polyline><polyline points="15 3 21 3 21 9"></polyline>' +
		'<polyline points="9 21 3 21 3 15"></polyline><polyline points="15 21 21 21 21 15"></polyline></svg>';

	// pictures for things Unicode has no emoji for (item.pic): the tile opens the PNG window, there is no character to copy
	var PIC = {
		brush: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="512" height="512"><g transform="rotate(45 12 12)"><path d="M10.4 1.6h3.2a1.2 1.2 0 0 1 1.2 1.2V9H9.2V2.8a1.2 1.2 0 0 1 1.2-1.2z" fill="#fff" stroke="#3d3d3d" stroke-width="1.3"/><path d="M6 9h12v4H6z" fill="#8d99a6" stroke="#3d3d3d" stroke-width="1.3" stroke-linejoin="round"/><path d="M6 13h12v8.2l-2.4-1.5-2.1 2.3-2.2-2-2.3 1.7L6 20.300z" fill="#f6c343" stroke="#3d3d3d" stroke-width="1.3" stroke-linejoin="round"/><path d="M9.300 15v3M12.200 15v3.200M15 15v2.800" stroke="#a87708" stroke-width="1.100" stroke-linecap="round"/></g></svg>',
		roller: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="512" height="512"><path d="M19.500 5.500h2v6h-9v3" fill="none" stroke="#6b7580" stroke-width="1.600" stroke-linejoin="round" stroke-linecap="round"/><rect x="2.500" y="2.500" width="17" height="6" rx="1.500" fill="#2f86eb" stroke="#1c4f8f"/><path d="M5 4.500h9" stroke="#a9d0ff" stroke-width="1.100" stroke-linecap="round"/><rect x="10.800" y="14" width="3.400" height="8" rx="1.300" fill="#e2574c" stroke="#8f2c24"/></svg>',
		can: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="512" height="512"><path d="M4.500 8C4.500 1 19.500 1 19.500 8" fill="none" stroke="#6b7580" stroke-width="1.300"/><path d="M4 8v11.500c0 3.300 16 3.300 16 0V8z" fill="#c3ccd5" stroke="#4c5661"/><path d="M4 12.500c3 2.300 13 2.300 16 0v5c-3 2.300-13 2.300-16 0z" fill="#fff" stroke="#4c5661" stroke-width=".7"/><ellipse cx="12" cy="8" rx="8" ry="2.700" fill="#e2574c" stroke="#8f2c24"/><path d="M6 9.500v5a1.300 1.300 0 0 0 2.600 0v-4z" fill="#e2574c" stroke="#8f2c24" stroke-width=".7"/></svg>'
	};
	var PICS = {};

	var CATEGORIES = [
		{
			name: "Smileys & Happy",
			items: [
				{ c: "😀", n: "grinning face" },
				{ c: "😃", n: "grinning face with big eyes" },
				{ c: "😄", n: "grinning face with smiling eyes", k: "laugh happy" },
				{ c: "😁", n: "beaming face with smiling eyes", k: "laugh grin happy" },
				{ c: "😆", n: "grinning squinting face", k: "laugh laughing xd haha" },
				{ c: "😅", n: "grinning face with sweat", k: "laugh nervous relief phew" },
				{ c: "🤣", n: "rolling on the floor laughing", k: "lol lmao laugh laughing rofl haha" },
				{ c: "😂", n: "face with tears of joy", k: "laugh laughing crying laughter tears lol haha joy" },
				{ c: "🙂", n: "slightly smiling face" },
				{ c: "🙃", n: "upside-down face" },
				{ c: "🥲", n: "smiling face with tear", k: "tear happy sad grateful proud bittersweet" },
				{ c: "🫠", n: "melting face", k: "melt" },
				{ c: "😉", n: "winking face", k: "wink" },
				{ c: "😊", n: "smiling face with smiling eyes" },
				{ c: "😇", n: "smiling face with halo", k: "angel innocent" },
				{ c: "🥰", n: "smiling face with hearts" },
				{ c: "😍", n: "heart eyes", k: "love struck" },
				{ c: "🤩", n: "star-struck" },
				{ c: "😘", n: "face blowing a kiss", k: "kiss" },
				{ c: "😗", n: "kissing face" },
				{ c: "😚", n: "kissing face with closed eyes" },
				{ c: "😙", n: "kissing face with smiling eyes" },
				{ c: "😋", n: "face savoring food", k: "yum" },
				{ c: "😛", n: "face with tongue" },
				{ c: "😜", n: "winking face with tongue" },
				{ c: "🥳", n: "partying face", k: "party celebrate birthday" },
				{ c: "🤪", n: "zany face", k: "goofy crazy" },
				{ c: "😝", n: "squinting face with tongue" },
				{ c: "🤑", n: "money-mouth face" },
				{ c: "🤗", n: "hugging face", k: "hug" },
				{ c: "🤭", n: "face with hand over mouth" },
				{ c: "🤫", n: "shushing face", k: "quiet" },
				{ c: "🤔", n: "thinking face", k: "hmm" },
				{ c: "🤨", n: "face with raised eyebrow", k: "skeptical" },
				{ c: "😐", n: "neutral face" },
				{ c: "😑", n: "expressionless face" },
				{ c: "😶", n: "face without mouth" },
				{ c: "🤐", n: "zipper-mouth face", k: "zip shut up secret mouth closed" },
				{ c: "😏", n: "smirking face", k: "smirk" },
				{ c: "😒", n: "unamused face" },
				{ c: "🙄", n: "face with rolling eyes", k: "eye roll" },
				{ c: "😬", n: "grimacing face", k: "grin smile teeth awkward cringe nervous" },
				{ c: "🤥", n: "lying face", k: "pinocchio" },
				{ c: "🥸", n: "disguised face", k: "glasses mustache incognito" },
				{ c: "😎", n: "smiling face with sunglasses", k: "cool" },
				{ c: "🤓", n: "nerd face", k: "geek" },
				{ c: "🧐", n: "face with monocle" },
				{ c: "🤠", n: "cowboy hat face" },
				{ c: "🫡", n: "saluting face", k: "salute respect" },
				{ c: "🫢", n: "face with open eyes and hand over mouth", k: "oops gasp" },
				{ c: "🫣", n: "face with peeking eye", k: "peek" },
				{ c: "🫨", n: "shaking face", k: "shock vibrate" },
			]
		},
		{
			name: "Sad, Crying & Angry",
			items: [
				{ c: "😌", n: "relieved face" },
				{ c: "😔", n: "pensive face" },
				{ c: "😪", n: "sleepy face" },
				{ c: "😴", n: "sleeping face", k: "zzz" },
				{ c: "🥱", n: "yawning face" },
				{ c: "😕", n: "confused face" },
				{ c: "😟", n: "worried face" },
				{ c: "🙁", n: "slightly frowning face" },
				{ c: "☹️", n: "frowning face" },
				{ c: "😮", n: "face with open mouth" },
				{ c: "😯", n: "hushed face" },
				{ c: "😲", n: "astonished face", k: "shocked" },
				{ c: "😳", n: "flushed face", k: "embarrassed" },
				{ c: "🥺", n: "pleading face", k: "puppy eyes" },
				{ c: "😦", n: "frowning face with open mouth" },
				{ c: "😧", n: "anguished face" },
				{ c: "😨", n: "fearful face" },
				{ c: "😰", n: "anxious face with sweat" },
				{ c: "😥", n: "sad but relieved face" },
				{ c: "😢", n: "crying face", k: "tear sad" },
				{ c: "😭", n: "loudly crying face", k: "sobbing bawling" },
				{ c: "😱", n: "face screaming in fear" },
				{ c: "😖", n: "confounded face" },
				{ c: "😣", n: "persevering face" },
				{ c: "😞", n: "disappointed face" },
				{ c: "😓", n: "downcast face with sweat" },
				{ c: "😩", n: "weary face" },
				{ c: "😫", n: "tired face" },
				{ c: "🥹", n: "face holding back tears", k: "tear touched grateful" },
				{ c: "😤", n: "face with steam from nose", k: "frustrated" },
				{ c: "😡", n: "pouting face", k: "angry mad" },
				{ c: "😠", n: "angry face", k: "mad" },
				{ c: "🤬", n: "face with symbols on mouth", k: "cursing swearing" },
				{ c: "🥵", n: "hot face" },
				{ c: "🥶", n: "cold face" },
				{ c: "🥴", n: "woozy face" },
				{ c: "😵", n: "dizzy face" },
				{ c: "🤯", n: "exploding head", k: "mind blown" },
				{ c: "🤢", n: "nauseated face" },
				{ c: "🤮", n: "vomiting face" },
				{ c: "🤧", n: "sneezing face" },
				{ c: "😷", n: "face with medical mask" },
				{ c: "🤒", n: "face with thermometer", k: "sick" },
				{ c: "🤕", n: "face with head-bandage", k: "injured" },
				{ c: "😈", n: "smiling face with horns", k: "devil evil" },
				{ c: "👿", n: "angry face with horns" },
				{ c: "😵‍💫", n: "face with spiral eyes", k: "dizzy" },
				{ c: "🫥", n: "dotted line face", k: "invisible" },
				{ c: "😶‍🌫️", n: "face in clouds", k: "foggy brain" }
			]
		},
		{
			name: "Love & Hearts",
			items: [
				{ c: "❤️", n: "red heart" },
				{ c: "🧡", n: "orange heart" },
				{ c: "💛", n: "yellow heart" },
				{ c: "💚", n: "green heart" },
				{ c: "💙", n: "blue heart" },
				{ c: "💜", n: "purple heart" },
				{ c: "🖤", n: "black heart" },
				{ c: "🤍", n: "white heart" },
				{ c: "🤎", n: "brown heart" },
				{ c: "💔", n: "broken heart" },
				{ c: "❣️", n: "heart exclamation" },
				{ c: "💕", n: "two hearts" },
				{ c: "💞", n: "revolving hearts" },
				{ c: "💓", n: "beating heart" },
				{ c: "💗", n: "growing heart" },
				{ c: "💖", n: "sparkling heart" },
				{ c: "💘", n: "heart with arrow", k: "cupid" },
				{ c: "💝", n: "heart with ribbon" },
				{ c: "💟", n: "heart decoration" },
				{ c: "😻", n: "heart eyes cat" },
				{ c: "💋", n: "kiss mark" },
				{ c: "❤️‍🔥", n: "heart on fire", k: "passion" },
				{ c: "❤️‍🩹", n: "mending heart", k: "healing" },
				{ c: "🩷", n: "pink heart" },
				{ c: "🩵", n: "light blue heart" },
				{ c: "🩶", n: "grey heart" },
				{ c: "💌", n: "love letter" },
				{ c: "💑", n: "couple with heart" },
				{ c: "💏", n: "kiss" },
				{ c: "🫶", n: "heart hands", k: "love" },
				{ c: "🌹", n: "rose", k: "flower love" },
				{ c: "🥀", n: "wilted flower" },
				{ c: "🫀", n: "anatomical heart" },
				{ c: "♥️", n: "heart suit" }
			]
		},
		{
			name: "Gestures & Hands",
			items: [
				{ c: "👋", n: "waving hand", k: "hello bye" },
				{ c: "🤚", n: "raised back of hand" },
				{ c: "🖐️", n: "hand with fingers splayed" },
				{ c: "✋", n: "raised hand", k: "stop high five" },
				{ c: "🖖", n: "vulcan salute", k: "spock" },
				{ c: "👌", n: "OK hand" },
				{ c: "🤌", n: "pinched fingers" },
				{ c: "🤏", n: "pinching hand" },
				{ c: "✌️", n: "victory hand", k: "peace" },
				{ c: "🤞", n: "crossed fingers", k: "good luck" },
				{ c: "🤟", n: "love-you gesture" },
				{ c: "🤘", n: "sign of the horns", k: "rock on" },
				{ c: "🤙", n: "call me hand" },
				{ c: "👈", n: "backhand index pointing left" },
				{ c: "👉", n: "backhand index pointing right" },
				{ c: "👆", n: "backhand index pointing up" },
				{ c: "👇", n: "backhand index pointing down" },
				{ c: "☝️", n: "index pointing up" },
				{ c: "👍", n: "thumbs up", k: "like approve" },
				{ c: "👎", n: "thumbs down", k: "dislike" },
				{ c: "✊", n: "raised fist" },
				{ c: "👊", n: "oncoming fist", k: "fist bump" },
				{ c: "🤛", n: "left-facing fist" },
				{ c: "🤜", n: "right-facing fist" },
				{ c: "👏", n: "clapping hands", k: "applause" },
				{ c: "🙌", n: "raising hands", k: "celebration" },
				{ c: "👐", n: "open hands" },
				{ c: "🤲", n: "palms up together" },
				{ c: "🙏", n: "folded hands", k: "please thanks pray" },
				{ c: "✍️", n: "writing hand" },
				{ c: "💅", n: "nail polish" },
				{ c: "🤳", n: "selfie" },
				{ c: "💪", n: "flexed biceps", k: "muscle strong" },
				{ c: "🫰", n: "hand with index finger and thumb crossed", k: "money snap" },
				{ c: "🫱", n: "rightwards hand" },
				{ c: "🫲", n: "leftwards hand" },
				{ c: "🫳", n: "palm down hand" },
				{ c: "🫴", n: "palm up hand" },
				{ c: "🫵", n: "index pointing at the viewer", k: "you" },
				{ c: "🫷", n: "leftwards pushing hand" },
				{ c: "🫸", n: "rightwards pushing hand" },
				{ c: "🤝", n: "handshake", k: "deal agreement" },
				{ c: "🖕", n: "middle finger" },
				{ c: "💁", n: "person tipping hand", k: "sassy" },
				{ c: "🙋", n: "person raising hand" },
				{ c: "🤷", n: "person shrugging", k: "idk" },
				{ c: "🤦", n: "person facepalming", k: "facepalm" },
				{ c: "🙇", n: "person bowing", k: "sorry" },
				{ c: "🧠", n: "brain" },
				{ c: "👀", n: "eyes", k: "look" },
				{ c: "👁️", n: "eye" },
				{ c: "👂", n: "ear" },
				{ c: "👃", n: "nose" },
				{ c: "👄", n: "mouth" },
				{ c: "👅", n: "tongue" },
				{ c: "🦶", n: "foot" },
				{ c: "🦵", n: "leg" },
				{ c: "🦾", n: "mechanical arm" }
			]
		},
		{
			name: "Fun, Monsters & Fantasy",
			items: [
				{ c: "💩", n: "pile of poo", k: "poop" },
				{ c: "👻", n: "ghost" },
				{ c: "💀", n: "skull" },
				{ c: "☠️", n: "skull and crossbones" },
				{ c: "👾", n: "alien monster", k: "space invader" },
				{ c: "🤖", n: "robot" },
				{ c: "🎃", n: "jack-o-lantern", k: "pumpkin halloween" },
				{ c: "😺", n: "grinning cat" },
				{ c: "😸", n: "grinning cat with smiling eyes" },
				{ c: "😹", n: "cat with tears of joy", k: "laugh laughing tear lol" },
				{ c: "😼", n: "cat with wry smile" },
				{ c: "😽", n: "kissing cat" },
				{ c: "🙀", n: "weary cat" },
				{ c: "😿", n: "crying cat" },
				{ c: "😾", n: "pouting cat" },
				{ c: "🧟", n: "zombie" },
				{ c: "🧟‍♀️", n: "woman zombie", k: "female zombie" },
				{ c: "🧟‍♂️", n: "man zombie", k: "male zombie" },
				{ c: "🧛", n: "vampire" },
				{ c: "🧛‍♀️", n: "woman vampire", k: "female vampire" },
				{ c: "🧛‍♂️", n: "man vampire", k: "male vampire dracula" },
				{ c: "🧙", n: "mage", k: "wizard witch" },
				{ c: "🧙‍♀️", n: "woman mage", k: "witch female wizard" },
				{ c: "🧙‍♂️", n: "man mage", k: "wizard male" },
				{ c: "🧜", n: "merperson", k: "mermaid" },
				{ c: "🧜‍♀️", n: "mermaid", k: "female merperson" },
				{ c: "🧜‍♂️", n: "merman", k: "male merperson" },
				{ c: "🧚", n: "fairy" },
				{ c: "🧚‍♀️", n: "woman fairy", k: "female fairy" },
				{ c: "🧚‍♂️", n: "man fairy", k: "male fairy" },
				{ c: "🧝", n: "elf" },
				{ c: "🧝‍♀️", n: "woman elf", k: "female elf" },
				{ c: "🧝‍♂️", n: "man elf", k: "male elf" },
				{ c: "🧞", n: "genie" },
				{ c: "🧞‍♀️", n: "woman genie", k: "female genie" },
				{ c: "🧞‍♂️", n: "man genie", k: "male genie" },
				{ c: "🧌", n: "troll" },
				{ c: "🎅", n: "santa claus" },
				{ c: "🤶", n: "mrs claus" },
				{ c: "🦸", n: "superhero" },
				{ c: "🦸‍♀️", n: "woman superhero", k: "female superhero heroine supergirl" },
				{ c: "🦸‍♂️", n: "man superhero", k: "male superhero" },
				{ c: "🦹", n: "supervillain" },
				{ c: "🦹‍♀️", n: "woman supervillain", k: "female supervillain villainess" },
				{ c: "🦹‍♂️", n: "man supervillain", k: "male supervillain" },
				{ c: "🤡", n: "clown face" },
				{ c: "👹", n: "ogre" },
				{ c: "👺", n: "goblin" },
				{ c: "🥷", n: "ninja" },
				{ c: "🧑‍🎄", n: "mx claus" },
				{ c: "🐉", n: "dragon" },
				{ c: "🐲", n: "dragon face" },
				{ c: "🪄", n: "magic wand" },
				{ c: "🧿", n: "nazar amulet", k: "evil eye" },
				{ c: "🫅", n: "person with crown", k: "king queen" },
				{ c: "👑", n: "crown" },
				{ c: "🪬", n: "hamsa" },
				{ c: "🎭", n: "performing arts", k: "theater masks" },
				{ c: "🎉", n: "party popper", k: "celebrate tada" },
				{ c: "🎊", n: "confetti ball" },
				{ c: "🎈", n: "balloon" },
				{ c: "🪅", n: "piñata", k: "pinata" }
			]
		},
		{
			name: "Animals",
			items: [
				{ c: "🐶", n: "dog face" },
				{ c: "🐱", n: "cat face" },
				{ c: "🐭", n: "mouse face" },
				{ c: "🐹", n: "hamster" },
				{ c: "🐰", n: "rabbit face" },
				{ c: "🦊", n: "fox" },
				{ c: "🐻", n: "bear" },
				{ c: "🐼", n: "panda" },
				{ c: "🐻‍❄️", n: "polar bear" },
				{ c: "🐨", n: "koala" },
				{ c: "🐯", n: "tiger face" },
				{ c: "🦁", n: "lion" },
				{ c: "🐮", n: "cow face" },
				{ c: "🐷", n: "pig face" },
				{ c: "🐸", n: "frog" },
				{ c: "🐵", n: "monkey face" },
				{ c: "🙈", n: "see-no-evil monkey" },
				{ c: "🙉", n: "hear-no-evil monkey" },
				{ c: "🙊", n: "speak-no-evil monkey" },
				{ c: "🐔", n: "chicken" },
				{ c: "🐧", n: "penguin" },
				{ c: "🐦", n: "bird" },
				{ c: "🐤", n: "baby chick" },
				{ c: "🦆", n: "duck" },
				{ c: "🦅", n: "eagle" },
				{ c: "🦉", n: "owl" },
				{ c: "🦇", n: "bat" },
				{ c: "🐺", n: "wolf" },
				{ c: "🐗", n: "boar" },
				{ c: "🐴", n: "horse face" },
				{ c: "🦄", n: "unicorn" },
				{ c: "🐝", n: "honeybee", k: "bee" },
				{ c: "🐛", n: "bug" },
				{ c: "🦋", n: "butterfly" },
				{ c: "🐌", n: "snail" },
				{ c: "🐞", n: "lady beetle", k: "ladybug" },
				{ c: "🐜", n: "ant" },
				{ c: "🕷️", n: "spider" },
				{ c: "🦂", n: "scorpion" },
				{ c: "🐢", n: "turtle" },
				{ c: "🐍", n: "snake" },
				{ c: "🦎", n: "lizard" },
				{ c: "🦖", n: "T-Rex", k: "dinosaur" },
				{ c: "🦕", n: "sauropod", k: "dinosaur" },
				{ c: "🐙", n: "octopus" },
				{ c: "🦑", n: "squid" },
				{ c: "🦀", n: "crab" },
				{ c: "🐠", n: "tropical fish" },
				{ c: "🐟", n: "fish" },
				{ c: "🐬", n: "dolphin" },
				{ c: "🐳", n: "spouting whale" },
				{ c: "🐋", n: "whale" },
				{ c: "🦈", n: "shark" },
				{ c: "🐊", n: "crocodile" },
				{ c: "🦓", n: "zebra" },
				{ c: "🦍", n: "gorilla" },
				{ c: "🐘", n: "elephant" },
				{ c: "🦛", n: "hippopotamus" },
				{ c: "🦏", n: "rhinoceros" },
				{ c: "🐪", n: "camel" },
				{ c: "🦒", n: "giraffe" },
				{ c: "🦘", n: "kangaroo" },
				{ c: "🐄", n: "cow" },
				{ c: "🐖", n: "pig" },
				{ c: "🐑", n: "ewe", k: "sheep" },
				{ c: "🦙", n: "llama" },
				{ c: "🐐", n: "goat" },
				{ c: "🦌", n: "deer" },
				{ c: "🐕", n: "dog" },
				{ c: "🐩", n: "poodle" },
				{ c: "🐈", n: "cat" },
				{ c: "🦃", n: "turkey" },
				{ c: "🦚", n: "peacock" },
				{ c: "🦜", n: "parrot" },
				{ c: "🦢", n: "swan" },
				{ c: "🦩", n: "flamingo" },
				{ c: "🕊️", n: "dove" },
				{ c: "🦝", n: "raccoon" },
				{ c: "🦨", n: "skunk" },
				{ c: "🦡", n: "badger" },
				{ c: "🦦", n: "otter" },
				{ c: "🦥", n: "sloth" },
				{ c: "🐿️", n: "chipmunk" },
				{ c: "🦔", n: "hedgehog" },
				{ c: "🦫", n: "beaver" },
				{ c: "🦬", n: "bison" },
				{ c: "🦣", n: "mammoth" },
				{ c: "🦤", n: "dodo" },
				{ c: "🪶", n: "feather" },
				{ c: "🦭", n: "seal" },
				{ c: "🪲", n: "beetle" },
				{ c: "🪳", n: "cockroach" },
				{ c: "🪰", n: "fly" },
				{ c: "🪱", n: "worm" },
				{ c: "🐓", n: "rooster" },
				{ c: "🐣", n: "hatching chick" },
				{ c: "🐥", n: "front-facing baby chick" },
				{ c: "🐡", n: "blowfish", k: "pufferfish" },
				{ c: "🦐", n: "shrimp" },
				{ c: "🦞", n: "lobster" },
				{ c: "🦪", n: "oyster" },
				{ c: "🐚", n: "spiral shell" },
				{ c: "🪸", n: "coral" },
				{ c: "🐀", n: "rat" },
				{ c: "🐁", n: "mouse" },
				{ c: "🐇", n: "rabbit" },
				{ c: "🐎", n: "horse" },
				{ c: "🐂", n: "ox" },
				{ c: "🐃", n: "water buffalo" },
				{ c: "🐅", n: "tiger" },
				{ c: "🐆", n: "leopard" },
				{ c: "🦧", n: "orangutan" },
				{ c: "🦮", n: "guide dog" },
				{ c: "🐕‍🦺", n: "service dog" },
				{ c: "🐾", n: "paw prints" },
				{ c: "🦟", n: "mosquito" },
				{ c: "🦠", n: "microbe", k: "virus germ" },
				{ c: "🌸", n: "cherry blossom" },
				{ c: "🌻", n: "sunflower" },
				{ c: "🌷", n: "tulip" },
				{ c: "🌲", n: "evergreen tree" },
				{ c: "🌳", n: "deciduous tree" },
				{ c: "🌴", n: "palm tree" },
				{ c: "🌵", n: "cactus" },
				{ c: "🍀", n: "four leaf clover", k: "lucky" },
				{ c: "🍁", n: "maple leaf", k: "canada" },
				{ c: "🍄", n: "mushroom" }
			]
		},
		{
			name: "Weather",
			items: [
				{ c: "☀️", n: "sun", k: "sunny" },
				{ c: "🌤️", n: "sun behind small cloud" },
				{ c: "⛅", n: "sun behind cloud", k: "partly cloudy" },
				{ c: "🌥️", n: "sun behind large cloud" },
				{ c: "🌦️", n: "sun behind rain cloud" },
				{ c: "🌈", n: "rainbow" },
				{ c: "☁️", n: "cloud", k: "cloudy" },
				{ c: "🌧️", n: "cloud with rain", k: "rain" },
				{ c: "⛈️", n: "thunderstorm", k: "lightning storm" },
				{ c: "🌩️", n: "cloud with lightning" },
				{ c: "🌨️", n: "cloud with snow" },
				{ c: "❄️", n: "snowflake", k: "snow" },
				{ c: "☃️", n: "snowman" },
				{ c: "⛄", n: "snowman without snow" },
				{ c: "🌬️", n: "wind face", k: "windy" },
				{ c: "💨", n: "dashing away", k: "wind gust" },
				{ c: "🌪️", n: "tornado" },
				{ c: "🌫️", n: "fog", k: "foggy" },
				{ c: "🌊", n: "water wave" },
				{ c: "☂️", n: "umbrella" },
				{ c: "☔", n: "umbrella with rain drops" },
				{ c: "⚡", n: "high voltage", k: "lightning bolt" },
				{ c: "🔥", n: "fire" },
				{ c: "💧", n: "droplet", k: "water drop" },
				{ c: "🧊", n: "ice cube", k: "ice" },
				{ c: "🌡️", n: "thermometer", k: "temperature" },
				{ c: "🌀", n: "cyclone", k: "hurricane" },
				{ c: "🌁", n: "foggy" },
				{ c: "🌂", n: "closed umbrella" },
				{ c: "⛱️", n: "umbrella on ground", k: "beach" },
				{ c: "🌄", n: "sunrise over mountains" },
				{ c: "🌅", n: "sunrise" },
				{ c: "🌇", n: "sunset" },
				{ c: "🌆", n: "cityscape at dusk" },
				{ c: "🌃", n: "night with stars" },
				{ c: "🌉", n: "bridge at night" },
				{ c: "♨️", n: "hot springs" },
				{ c: "🫧", n: "bubbles" },
				{ c: "🪁", n: "kite" }
			]
		},
		{
			name: "Space",
			items: [
				{ c: "🚀", n: "rocket", k: "space shuttle spaceship spacecraft space ship launch nasa spacex rocket ship blast off", note: "Unicode has no space shuttle emoji, so the rocket is the one to use for a shuttle or spaceship." },
				{ c: "🛸", n: "flying saucer", k: "ufo alien spaceship space ship spacecraft space" },
				{ c: "🛰️", n: "satellite", k: "space orbit nasa spacecraft" },
				{ c: "🧑‍🚀", n: "astronaut", k: "space spaceman cosmonaut nasa space shuttle" },
				{ c: "👨‍🚀", n: "man astronaut", k: "space spaceman cosmonaut nasa space shuttle" },
				{ c: "👩‍🚀", n: "woman astronaut", k: "space spacewoman cosmonaut nasa space shuttle" },
				{ c: "👽", n: "alien", k: "space extraterrestrial ufo et" },
				{ c: "🪐", n: "ringed planet", k: "space saturn astronomy" },
				{ c: "🌌", n: "milky way", k: "space galaxy universe stars night sky astronomy" },
				{ c: "🌠", n: "shooting star", k: "space meteor wish astronomy" },
				{ c: "☄️", n: "comet", k: "space meteor asteroid astronomy" },
				{ c: "🔭", n: "telescope", k: "space astronomy observatory" },
				{ c: "🌍", n: "earth globe europe-africa", k: "space planet earth world" },
				{ c: "🌎", n: "earth globe americas", k: "space planet earth world" },
				{ c: "🌏", n: "earth globe asia-australia", k: "space planet earth world" },
				{ c: "🌞", n: "sun with face", k: "space sun star" },
				{ c: "🌙", n: "crescent moon", k: "space moon night" },
				{ c: "🌑", n: "new moon", k: "space moon phase" },
				{ c: "🌒", n: "waxing crescent moon", k: "space moon phase" },
				{ c: "🌓", n: "first quarter moon", k: "space moon phase half" },
				{ c: "🌔", n: "waxing gibbous moon", k: "space moon phase" },
				{ c: "🌕", n: "full moon", k: "space moon phase" },
				{ c: "🌖", n: "waning gibbous moon", k: "space moon phase" },
				{ c: "🌗", n: "last quarter moon", k: "space moon phase half" },
				{ c: "🌘", n: "waning crescent moon", k: "space moon phase" },
				{ c: "🌛", n: "first quarter moon face", k: "space moon" },
				{ c: "🌜", n: "last quarter moon face", k: "space moon" },
				{ c: "🌚", n: "new moon face", k: "space moon" },
				{ c: "🌝", n: "full moon face", k: "space moon" },
				{ c: "⭐", n: "star", k: "space night sky" },
				{ c: "🌟", n: "glowing star", k: "space shine" },
				{ c: "💫", n: "dizzy star", k: "space" },
				{ c: "✨", n: "sparkles", k: "space stars glitter" }
			]
		},
		{
			name: "Gates, Fences & Barriers",
			items: [
				{ c: "🚧", n: "barrier", k: "gate fence barrier wall construction roadblock road block barricade blocked closed keep out", note: "Unicode has no gate or fence emoji; the construction barrier is the closest fence or gate." },
				{ c: "⛩️", n: "shrine gate (torii)", k: "gate fence barrier wall torii gateway entrance japan shinto archway" },
				{ c: "🧱", n: "brick wall", k: "gate fence barrier wall bricks masonry firewall" },
				{ c: "🪵", n: "wood", k: "gate fence barrier wall log timber fence post picket rail" },
				{ c: "🚪", n: "door", k: "gate fence barrier wall doorway entrance exit garden gate" },
				{ c: "🏯", n: "japanese castle", k: "gate fence barrier wall gatehouse fortress castle gate" },
				{ c: "🏰", n: "castle", k: "gate fence barrier wall fortress castle gate drawbridge walls" },
				{ c: "🏡", n: "house with garden", k: "gate fence barrier wall yard garden fence picket home" },
				{ c: "🛂", n: "passport control", k: "gate fence barrier wall border checkpoint security gate customs" },
				{ c: "🛃", n: "customs", k: "gate fence barrier wall border checkpoint security gate" },
				{ c: "⛔", n: "no entry", k: "gate fence barrier wall stop forbidden keep out blocked closed" },
				{ c: "🚫", n: "prohibited", k: "gate fence barrier wall forbidden not allowed keep out blocked" },
				{ c: "🚷", n: "no pedestrians", k: "gate fence barrier wall keep out no walking blocked" },
				{ c: "🚳", n: "no bicycles", k: "gate fence barrier wall blocked" },
				{ c: "🪜", n: "ladder", k: "gate fence barrier wall climb over the fence step ladder" },
				{ c: "🏗️", n: "building construction", k: "gate fence barrier wall crane site fenced off" },
				{ c: "🔒", n: "locked", k: "gate fence barrier wall lock padlock locked gate closed secure" },
				{ c: "🔐", n: "locked with key", k: "gate fence barrier wall lock padlock secure" },
				{ c: "🗝️", n: "old key", k: "gate fence barrier wall key unlock gate" },
				{ c: "⛓️", n: "chains", k: "gate fence barrier wall chain link chainlink fence chained" },
				{ c: "🪤", n: "trap", k: "gate fence barrier wall mouse trap" },
				{ c: "🛡️", n: "shield", k: "gate fence barrier wall defence defense protection guard" },
				{ c: "🌉", n: "bridge at night", k: "golden gate bridge" },
				{ c: "🗽", n: "statue of liberty", k: "gateway new york" }
			]
		},
		{
			name: "Jail, Prison & Police",
			items: [
				{ c: "⛓️", n: "chains", k: "prison bars jail cell behind bars locked up prisoner inmate shackles handcuffs chained captive slave", note: "Unicode has no prison bars emoji; chains, the lock and the police car are the usual stand-ins. For bars as text try ▥ ▦ ║║║ or |||." },
				{ c: "🔒", n: "locked", k: "prison bars jail cell locked up lockdown prisoner inmate" },
				{ c: "🔐", n: "locked with key", k: "prison bars jail cell lock up warden" },
				{ c: "🗝️", n: "old key", k: "prison jail cell key warden escape jailbreak" },
				{ c: "🧱", n: "brick wall", k: "prison jail cell wall escape" },
				{ c: "🪟", n: "window", k: "prison bars jail cell window barred window" },
				{ c: "🚪", n: "door", k: "prison jail cell door slammed shut" },
				{ c: "🏢", n: "office building", k: "prison jail penitentiary correctional facility" },
				{ c: "🏛️", n: "classical building", k: "courthouse court law justice" },
				{ c: "⚖️", n: "balance scale", k: "justice law court trial judge verdict sentence lawyer" },
				{ c: "🧑‍⚖️", n: "judge", k: "court law justice verdict sentence trial" },
				{ c: "👨‍⚖️", n: "man judge", k: "court law justice verdict sentence trial" },
				{ c: "👩‍⚖️", n: "woman judge", k: "court law justice verdict sentence trial" },
				{ c: "👮", n: "police officer", k: "cop police arrest jail prison guard law enforcement" },
				{ c: "👮‍♂️", n: "man police officer", k: "cop police arrest jail prison guard" },
				{ c: "👮‍♀️", n: "woman police officer", k: "cop police arrest jail prison guard" },
				{ c: "💂", n: "guard", k: "prison guard sentry security" },
				{ c: "🕵️", n: "detective", k: "investigator spy police sleuth" },
				{ c: "🚓", n: "police car", k: "cop car arrest jail prison squad car cruiser" },
				{ c: "🚔", n: "oncoming police car", k: "cop car arrest siren" },
				{ c: "🚨", n: "police car light", k: "siren alarm emergency arrest police lights" },
				{ c: "🚐", n: "minibus", k: "paddy wagon prison van transport" },
				{ c: "🦹", n: "supervillain", k: "criminal crook villain bad guy" },
				{ c: "🥷", n: "ninja", k: "burglar thief robber criminal stealth" },
				{ c: "💰", n: "money bag", k: "robbery heist loot stolen bail" },
				{ c: "🔫", n: "water pistol", k: "gun crime robbery armed" },
				{ c: "🔪", n: "kitchen knife", k: "crime weapon stabbing" },
				{ c: "🧤", n: "gloves", k: "burglar fingerprints crime" },
				{ c: "🔍", n: "magnifying glass tilted left", k: "investigation evidence clue detective" },
				{ c: "📋", n: "clipboard", k: "rap sheet criminal record charges booking" },
				{ c: "📸", n: "camera with flash", k: "mugshot booking photo arrest" },
				{ c: "🪪", n: "identification card", k: "id badge police badge mugshot booking" },
				{ c: "🦓", n: "zebra", k: "striped prison uniform stripes jailbird" },
				{ c: "🐦", n: "bird", k: "jailbird prisoner inmate" },
				{ c: "🕳️", n: "hole", k: "prison escape tunnel jailbreak dig out" },
				{ c: "🥄", n: "spoon", k: "prison escape tunnel dig shawshank" },
				{ c: "🏃", n: "person running", k: "escape jailbreak fugitive on the run" },
				{ c: "⏳", n: "hourglass not done", k: "doing time sentence prison term serving time" },
				{ c: "🗓️", n: "spiral calendar", k: "counting days prison sentence release date" },
				{ c: "🆓", n: "free button", k: "released freedom free at last out of jail get out of jail free" },
				{ c: "🕊️", n: "dove", k: "freedom released peace liberty" }
			]
		},
		{
			name: "Science & Zodiac",
			items: [
				{ c: "🪨", n: "rock" },
				{ c: "⚛️", n: "atom symbol", k: "physics" },
				{ c: "🧬", n: "dna" },
				{ c: "🔬", n: "microscope" },
				{ c: "🧑‍🔬", n: "scientist", k: "lab research physicist chemist biologist" },
				{ c: "👩‍🔬", n: "woman scientist", k: "female lab research physicist chemist biologist" },
				{ c: "👨‍🔬", n: "man scientist", k: "male lab research physicist chemist biologist" },
				{ c: "🧑‍🏫", n: "teacher", k: "professor lecturer science math" },
				{ c: "👩‍🏫", n: "woman teacher", k: "female professor lecturer" },
				{ c: "👨‍🏫", n: "man teacher", k: "male professor lecturer" },
				{ c: "🧑‍🎓", n: "student", k: "graduate scholar" },
				{ c: "🧑‍💻", n: "technologist", k: "programmer developer coder engineer computer" },
				{ c: "🧑‍🏭", n: "factory worker", k: "engineer industrial" },
				{ c: "🧑‍⚕️", n: "health worker", k: "doctor nurse medical" },
				{ c: "🥼", n: "lab coat", k: "scientist doctor science" },
				{ c: "🥽", n: "goggles", k: "safety lab science" },
				{ c: "🧪", n: "test tube", k: "science" },
				{ c: "🧫", n: "petri dish" },
				{ c: "⚗️", n: "alembic", k: "chemistry" },
				{ c: "♈", n: "aries" },
				{ c: "♉", n: "taurus" },
				{ c: "♊", n: "gemini" },
				{ c: "♋", n: "cancer" },
				{ c: "♌", n: "leo" },
				{ c: "♍", n: "virgo" },
				{ c: "♎", n: "libra" },
				{ c: "♏", n: "scorpio" },
				{ c: "♐", n: "sagittarius" },
				{ c: "♑", n: "capricorn" },
				{ c: "♒", n: "aquarius" },
				{ c: "♓", n: "pisces" },
				{ c: "⛎", n: "ophiuchus" }
			]
		},
		{
			name: "Food & Drink",
			items: [
				{ c: "🍏", n: "green apple" },
				{ c: "🍎", n: "red apple" },
				{ c: "🍌", n: "banana" },
				{ c: "🍉", n: "watermelon" },
				{ c: "🍇", n: "grapes" },
				{ c: "🍓", n: "strawberry" },
				{ c: "🫐", n: "blueberries" },
				{ c: "🍒", n: "cherries" },
				{ c: "🍑", n: "peach" },
				{ c: "🥭", n: "mango" },
				{ c: "🍍", n: "pineapple" },
				{ c: "🥥", n: "coconut" },
				{ c: "🥝", n: "kiwi fruit" },
				{ c: "🍅", n: "tomato" },
				{ c: "🥑", n: "avocado" },
				{ c: "🥦", n: "broccoli" },
				{ c: "🥕", n: "carrot" },
				{ c: "🌽", n: "ear of corn", k: "corn" },
				{ c: "🌶️", n: "hot pepper", k: "chili" },
				{ c: "🧀", n: "cheese wedge", k: "cheese" },
				{ c: "🥚", n: "egg" },
				{ c: "🍳", n: "cooking", k: "fried egg" },
				{ c: "🥞", n: "pancakes" },
				{ c: "🥓", n: "bacon" },
				{ c: "🍞", n: "bread" },
				{ c: "🥐", n: "croissant" },
				{ c: "🥨", n: "pretzel" },
				{ c: "🍔", n: "hamburger", k: "burger" },
				{ c: "🍟", n: "french fries", k: "fries" },
				{ c: "🍕", n: "pizza" },
				{ c: "🌭", n: "hot dog" },
				{ c: "🥪", n: "sandwich" },
				{ c: "🌮", n: "taco" },
				{ c: "🌯", n: "burrito" },
				{ c: "🥗", n: "green salad", k: "salad" },
				{ c: "🍿", n: "popcorn" },
				{ c: "🍩", n: "doughnut", k: "donut" },
				{ c: "🍪", n: "cookie" },
				{ c: "🎂", n: "birthday cake" },
				{ c: "🍰", n: "shortcake", k: "cake slice" },
				{ c: "🧁", n: "cupcake" },
				{ c: "🍫", n: "chocolate bar" },
				{ c: "🍬", n: "candy" },
				{ c: "🍭", n: "lollipop" },
				{ c: "🍯", n: "honey pot" },
				{ c: "☕", n: "hot beverage", k: "coffee" },
				{ c: "🍵", n: "teacup", k: "tea" },
				{ c: "🥤", n: "cup with straw", k: "soda" },
				{ c: "🍺", n: "beer mug", k: "beer" },
				{ c: "🍻", n: "clinking beer mugs", k: "cheers" },
				{ c: "🍷", n: "wine glass", k: "wine" },
				{ c: "🥂", n: "clinking glasses", k: "toast cheers" },
				{ c: "🍸", n: "cocktail glass" },
				{ c: "🍹", n: "tropical drink" },
				{ c: "🍋", n: "lemon" },
				{ c: "🍊", n: "tangerine", k: "orange" },
				{ c: "🍐", n: "pear" },
				{ c: "🍈", n: "melon" },
				{ c: "🫒", n: "olive" },
				{ c: "🫑", n: "bell pepper" },
				{ c: "🥒", n: "cucumber" },
				{ c: "🥬", n: "leafy green" },
				{ c: "🧄", n: "garlic" },
				{ c: "🧅", n: "onion" },
				{ c: "🥔", n: "potato" },
				{ c: "🍠", n: "roasted sweet potato" },
				{ c: "🥜", n: "peanuts" },
				{ c: "🌰", n: "chestnut" },
				{ c: "🫘", n: "beans" },
				{ c: "🥯", n: "bagel" },
				{ c: "🫓", n: "flatbread" },
				{ c: "🥖", n: "baguette" },
				{ c: "🧇", n: "waffle" },
				{ c: "🥩", n: "cut of meat", k: "steak" },
				{ c: "🍗", n: "poultry leg", k: "chicken" },
				{ c: "🍖", n: "meat on bone" },
				{ c: "🥙", n: "stuffed flatbread", k: "gyro" },
				{ c: "🧆", n: "falafel" },
				{ c: "🫔", n: "tamale" },
				{ c: "🥘", n: "shallow pan of food", k: "paella" },
				{ c: "🍝", n: "spaghetti", k: "pasta" },
				{ c: "🍜", n: "steaming bowl", k: "ramen noodles" },
				{ c: "🍲", n: "pot of food", k: "stew" },
				{ c: "🍛", n: "curry rice" },
				{ c: "🍣", n: "sushi" },
				{ c: "🍱", n: "bento box" },
				{ c: "🥟", n: "dumpling" },
				{ c: "🍤", n: "fried shrimp" },
				{ c: "🍙", n: "rice ball" },
				{ c: "🍚", n: "cooked rice" },
				{ c: "🍥", n: "fish cake with swirl" },
				{ c: "🥠", n: "fortune cookie" },
				{ c: "🍦", n: "soft ice cream" },
				{ c: "🍨", n: "ice cream" },
				{ c: "🍧", n: "shaved ice" },
				{ c: "🍮", n: "custard", k: "pudding flan" },
				{ c: "🍡", n: "dango" },
				{ c: "🧃", n: "beverage box", k: "juice" },
				{ c: "🧋", n: "bubble tea", k: "boba" },
				{ c: "🥛", n: "glass of milk" },
				{ c: "🍼", n: "baby bottle" },
				{ c: "🫖", n: "teapot" },
				{ c: "🍾", n: "bottle with popping cork", k: "champagne" },
				{ c: "🥃", n: "tumbler glass", k: "whiskey" },
				{ c: "🍶", n: "sake" },
				{ c: "🧉", n: "mate" }
			]
		},
		{
			name: "Activities & Sports",
			items: [
				{ c: "⚽", n: "soccer ball", k: "football" },
				{ c: "🏀", n: "basketball" },
				{ c: "🏈", n: "american football" },
				{ c: "⚾", n: "baseball" },
				{ c: "🥎", n: "softball" },
				{ c: "🎾", n: "tennis" },
				{ c: "🏐", n: "volleyball" },
				{ c: "🏉", n: "rugby football" },
				{ c: "🎱", n: "pool 8 ball", k: "billiards" },
				{ c: "🏓", n: "ping pong", k: "table tennis" },
				{ c: "🏸", n: "badminton" },
				{ c: "🥊", n: "boxing glove", k: "boxing" },
				{ c: "🥋", n: "martial arts uniform", k: "karate judo" },
				{ c: "⛳", n: "flag in hole", k: "golf" },
				{ c: "🏹", n: "bow and arrow", k: "archery" },
				{ c: "🎣", n: "fishing pole", k: "fishing" },
				{ c: "🥏", n: "flying disc", k: "frisbee" },
				{ c: "🛹", n: "skateboard" },
				{ c: "🎿", n: "skis", k: "skiing" },
				{ c: "🏂", n: "snowboarder", k: "snowboarding" },
				{ c: "🏄", n: "person surfing", k: "surfing" },
				{ c: "🚴", n: "person biking", k: "cycling" },
				{ c: "🏊", n: "person swimming", k: "swimming" },
				{ c: "🧗", n: "person climbing", k: "climbing" },
				{ c: "💇", n: "person getting haircut", k: "haircut barber hair hairdresser" },
				{ c: "🏆", n: "trophy", k: "winner" },
				{ c: "🥇", n: "1st place medal", k: "gold medal" },
				{ c: "🥈", n: "2nd place medal", k: "silver medal" },
				{ c: "🥉", n: "3rd place medal", k: "bronze medal" },
				{ c: "🎮", n: "video game", k: "gaming controller" },
				{ c: "🎲", n: "game die", k: "dice" },
				{ c: "🧩", n: "puzzle piece" },
				{ c: "🎯", n: "direct hit", k: "dartboard bullseye" },
				{ c: "🎳", n: "bowling" },
				{ c: "🎪", n: "circus tent" },
				{ c: "🏏", n: "cricket game" },
				{ c: "🏒", n: "ice hockey" },
				{ c: "🏑", n: "field hockey" },
				{ c: "🥍", n: "lacrosse" },
				{ c: "🛼", n: "roller skate" },
				{ c: "🛷", n: "sled" },
				{ c: "🥌", n: "curling stone" },
				{ c: "⛸️", n: "ice skate" },
				{ c: "🎽", n: "running shirt" },
				{ c: "🏋️", n: "person lifting weights", k: "gym" },
				{ c: "🤸", n: "person cartwheeling", k: "gymnastics" },
				{ c: "🤼", n: "people wrestling" },
				{ c: "🤺", n: "person fencing" },
				{ c: "🏇", n: "horse racing" },
				{ c: "🧘", n: "person in lotus position", k: "yoga meditation" },
				{ c: "🚵", n: "person mountain biking" },
				{ c: "🏌️", n: "person golfing" },
				{ c: "🤿", n: "diving mask" },
				{ c: "🪂", n: "parachute" },
				{ c: "🎰", n: "slot machine" },
				{ c: "♟️", n: "chess pawn" },
				{ c: "🪀", n: "yo-yo" },
				{ c: "🎨", n: "artist palette", k: "art paint" },
				{ c: "🎼", n: "musical score" },
				{ c: "🎵", n: "musical note" },
				{ c: "🎶", n: "musical notes", k: "music" },
				{ c: "🎹", n: "musical keyboard", k: "piano" },
				{ c: "🥁", n: "drum" },
				{ c: "🎸", n: "guitar" },
				{ c: "🎷", n: "saxophone" },
				{ c: "🎺", n: "trumpet" },
				{ c: "🎻", n: "violin" },
				{ c: "🪕", n: "banjo" },
				{ c: "🏅", n: "sports medal" },
				{ c: "🎖️", n: "military medal" },
				{ c: "🎫", n: "ticket" },
				{ c: "🃏", n: "joker" },
				{ c: "🀄", n: "mahjong red dragon" },
				{ c: "🎴", n: "flower playing cards" },
				{ c: "🧸", n: "teddy bear" }
			]
		},
		{
			name: "Paint & Art",
			items: [
				{ c: "🖌️", n: "paintbrush", k: "paint brush art artist painting format painter", note: "Unicode has only this long artist's brush; the short, wide brush, the roller and the paint can beside it are MES pictures (PNG)." },
				{ c: "pic:brush", n: "short paint brush (picture)", k: "paintbrush wide house painter painting format painter excel short handle diy", pic: PIC.brush },
				{ c: "pic:roller", n: "paint roller (picture)", k: "painting wall house painter format painter diy", pic: PIC.roller },
				{ c: "pic:can", n: "paint can (picture)", k: "painting bucket tin pot house painter diy", pic: PIC.can },
				{ c: "🎨", n: "artist palette", k: "art paint painting colours colors" },
				{ c: "🪣", n: "bucket", k: "paint bucket pail fill can" },
				{ c: "🫟", n: "splatter", k: "paint splash splat ink spill stain", note: "New in 2024 (Unicode 16): older phones and computers show an empty box." },
				{ c: "🖼️", n: "framed picture", k: "painting art gallery museum" },
				{ c: "🧑‍🎨", n: "artist", k: "painter painting art" },
				{ c: "👨‍🎨", n: "man artist", k: "painter painting art" },
				{ c: "👩‍🎨", n: "woman artist", k: "painter painting art" },
				{ c: "🖍️", n: "crayon", k: "draw colour color wax paint" },
				{ c: "✏️", n: "pencil", k: "draw sketch art" },
				{ c: "🖊️", n: "pen", k: "draw write art" },
				{ c: "🪜", n: "ladder", k: "painter house painting decorating" },
				{ c: "🧽", n: "sponge", k: "paint sponge painting clean" },
				{ c: "🌈", n: "rainbow", k: "colours colors paint" },
				{ c: "🎭", n: "performing arts", k: "theatre mask art" }
			]
		},
		{
			name: "Travel & Places",
			items: [
				{ c: "🚗", n: "car" },
				{ c: "🚕", n: "taxi" },
				{ c: "🚙", n: "sport utility vehicle", k: "suv" },
				{ c: "🚌", n: "bus" },
				{ c: "🏎️", n: "racing car" },
				{ c: "🚓", n: "police car" },
				{ c: "🚑", n: "ambulance" },
				{ c: "🚒", n: "fire engine", k: "fire truck" },
				{ c: "🚚", n: "delivery truck" },
				{ c: "🚜", n: "tractor" },
				{ c: "🏍️", n: "motorcycle" },
				{ c: "🛵", n: "motor scooter" },
				{ c: "🚲", n: "bicycle", k: "bike" },
				{ c: "🛴", n: "kick scooter" },
				{ c: "🚂", n: "locomotive", k: "train" },
				{ c: "🚆", n: "train" },
				{ c: "🚇", n: "metro", k: "subway" },
				{ c: "✈️", n: "airplane", k: "plane" },
				{ c: "🛫", n: "airplane departure" },
				{ c: "🛬", n: "airplane arrival" },
				{ c: "🚁", n: "helicopter" },
				{ c: "⛵", n: "sailboat" },
				{ c: "🚤", n: "speedboat" },
				{ c: "🛳️", n: "passenger ship", k: "cruise" },
				{ c: "🚢", n: "ship" },
				{ c: "⚓", n: "anchor" },
				{ c: "🗽", n: "Statue of Liberty" },
				{ c: "🗼", n: "Tokyo tower" },
				{ c: "🏰", n: "castle" },
				{ c: "🎡", n: "ferris wheel" },
				{ c: "🎢", n: "roller coaster" },
				{ c: "🏖️", n: "beach with umbrella", k: "beach" },
				{ c: "🏝️", n: "desert island", k: "island" },
				{ c: "🏔️", n: "snow-capped mountain", k: "mountain" },
				{ c: "🌋", n: "volcano" },
				{ c: "🗻", n: "Mount Fuji" },
				{ c: "🏕️", n: "camping" },
				{ c: "🏠", n: "house" },
				{ c: "🏢", n: "office building" },
				{ c: "⛪", n: "church" },
				{ c: "🕌", n: "mosque" },
				{ c: "🕍", n: "synagogue" },
				{ c: "⛩️", n: "shinto shrine" },
				{ c: "🚍", n: "oncoming bus" },
				{ c: "🚐", n: "minibus" },
				{ c: "🛻", n: "pickup truck" },
				{ c: "🚛", n: "articulated lorry" },
				{ c: "🛺", n: "auto rickshaw" },
				{ c: "🚨", n: "police car light", k: "siren" },
				{ c: "🚔", n: "oncoming police car" },
				{ c: "🚖", n: "oncoming taxi" },
				{ c: "🚋", n: "tram car" },
				{ c: "🚊", n: "tram" },
				{ c: "🚉", n: "station" },
				{ c: "🚄", n: "high-speed train", k: "bullet train" },
				{ c: "🚅", n: "bullet train" },
				{ c: "🚞", n: "mountain railway" },
				{ c: "🛩️", n: "small airplane" },
				{ c: "💺", n: "seat" },
				{ c: "🛶", n: "canoe" },
				{ c: "⛴️", n: "ferry" },
				{ c: "🚧", n: "construction" },
				{ c: "⛽", n: "fuel pump", k: "gas" },
				{ c: "🚦", n: "vertical traffic light" },
				{ c: "🗺️", n: "world map" },
				{ c: "🧭", n: "compass" },
				{ c: "🗿", n: "moai", k: "easter island" },
				{ c: "🏛️", n: "classical building" },
				{ c: "🏟️", n: "stadium" },
				{ c: "🏗️", n: "building construction" },
				{ c: "🏘️", n: "houses" },
				{ c: "🏡", n: "house with garden" },
				{ c: "🏬", n: "department store" },
				{ c: "🏪", n: "convenience store" },
				{ c: "🏥", n: "hospital" },
				{ c: "🏦", n: "bank" },
				{ c: "🏨", n: "hotel" },
				{ c: "🏫", n: "school" },
				{ c: "🏭", n: "factory" },
				{ c: "🏯", n: "japanese castle" },
				{ c: "🕋", n: "kaaba" },
				{ c: "⛲", n: "fountain" },
				{ c: "⛺", n: "tent", k: "camping" },
				{ c: "🎠", n: "carousel horse" },
				{ c: "🛝", n: "playground slide" },
				{ c: "🛕", n: "hindu temple" },
				{ c: "🏜️", n: "desert" },
				{ c: "🏞️", n: "national park" }
			]
		},
		{
			name: "Objects",
			items: [
				{ c: "📱", n: "mobile phone", k: "phone" },
				{ c: "💻", n: "laptop", k: "computer" },
				{ c: "⌨️", n: "keyboard" },
				{ c: "🖥️", n: "desktop computer" },
				{ c: "🖨️", n: "printer" },
				{ c: "📷", n: "camera" },
				{ c: "📸", n: "camera with flash" },
				{ c: "🎥", n: "movie camera" },
				{ c: "📺", n: "television", k: "tv" },
				{ c: "📻", n: "radio" },
				{ c: "🎧", n: "headphone" },
				{ c: "🎤", n: "microphone" },
				{ c: "🔋", n: "battery" },
				{ c: "🔌", n: "electric plug" },
				{ c: "💡", n: "light bulb", k: "idea" },
				{ c: "🔦", n: "flashlight" },
				{ c: "🕯️", n: "candle" },
				{ c: "📕", n: "closed book", k: "book" },
				{ c: "📚", n: "books" },
				{ c: "✏️", n: "pencil" },
				{ c: "🖊️", n: "pen" },
				{ c: "📝", n: "memo", k: "note" },
				{ c: "📌", n: "pushpin" },
				{ c: "📎", n: "paperclip" },
				{ c: "📋", n: "clipboard", k: "copy paste" },
				{ c: "📄", n: "page facing up", k: "document copy file" },
				{ c: "📃", n: "page with curl", k: "document" },
				{ c: "📑", n: "bookmark tabs", k: "pages copy" },
				{ c: "✂️", n: "scissors" },
				{ c: "💈", n: "barber pole", k: "barbershop haircut hair" },
				{ c: "🔒", n: "locked", k: "lock" },
				{ c: "🔓", n: "unlocked" },
				{ c: "🔑", n: "key" },
				{ c: "🔨", n: "hammer" },
				{ c: "🛠️", n: "hammer and wrench", k: "tools" },
				{ c: "⚙️", n: "gear", k: "settings" },
				{ c: "🧲", n: "magnet" },
				{ c: "💣", n: "bomb" },
				{ c: "🔮", n: "crystal ball" },
				{ c: "🎁", n: "wrapped gift", k: "present" },
				{ c: "🎀", n: "ribbon" },
				{ c: "🛒", n: "shopping cart" },
				{ c: "💰", n: "money bag", k: "money" },
				{ c: "💳", n: "credit card" },
				{ c: "💎", n: "gem stone", k: "diamond" },
				{ c: "📖", n: "open book" },
				{ c: "📗", n: "green book" },
				{ c: "📘", n: "blue book" },
				{ c: "📙", n: "orange book" },
				{ c: "📓", n: "notebook" },
				{ c: "📔", n: "notebook with decorative cover" },
				{ c: "📒", n: "ledger" },
				{ c: "📰", n: "newspaper" },
				{ c: "🗞️", n: "rolled-up newspaper" },
				{ c: "🔖", n: "bookmark" },
				{ c: "🏷️", n: "label", k: "tag" },
				{ c: "📏", n: "straight ruler" },
				{ c: "📐", n: "triangular ruler" },
				{ c: "📍", n: "round pushpin" },
				{ c: "🖌️", n: "paintbrush" },
				{ c: "🖍️", n: "crayon" },
				{ c: "📅", n: "calendar" },
				{ c: "📆", n: "tear-off calendar" },
				{ c: "📊", n: "bar chart" },
				{ c: "📈", n: "chart increasing" },
				{ c: "📉", n: "chart decreasing" },
				{ c: "🗑️", n: "wastebasket", k: "trash" },
				{ c: "📦", n: "package", k: "box" },
				{ c: "📫", n: "closed mailbox" },
				{ c: "✉️", n: "envelope" },
				{ c: "🔍", n: "magnifying glass tilted left", k: "search" },
				{ c: "🔎", n: "magnifying glass tilted right" },
				{ c: "⏰", n: "alarm clock" },
				{ c: "⏳", n: "hourglass not done" },
				{ c: "⌛", n: "hourglass done" },
				{ c: "🕰️", n: "mantelpiece clock" },
				{ c: "🔧", n: "wrench" },
				{ c: "🔩", n: "nut and bolt" },
				{ c: "🪛", n: "screwdriver" },
				{ c: "🪚", n: "carpentry saw" },
				{ c: "🪓", n: "axe" },
				{ c: "⛏️", n: "pick" },
				{ c: "🧰", n: "toolbox" },
				{ c: "🧯", n: "fire extinguisher" },
				{ c: "🔫", n: "water pistol" },
				{ c: "🛡️", n: "shield" },
				{ c: "⚖️", n: "balance scale", k: "justice" },
				{ c: "⛓️", n: "chains" },
				{ c: "🪝", n: "hook" },
				{ c: "🧱", n: "brick" },
				{ c: "🪞", n: "mirror" },
				{ c: "🪟", n: "window" },
				{ c: "🛏️", n: "bed" },
				{ c: "🛋️", n: "couch and lamp" },
				{ c: "🚪", n: "door" },
				{ c: "🚿", n: "shower" },
				{ c: "🛁", n: "bathtub" },
				{ c: "🚽", n: "toilet" },
				{ c: "🧻", n: "roll of paper" },
				{ c: "🧼", n: "soap" },
				{ c: "🧽", n: "sponge" },
				{ c: "🧹", n: "broom" },
				{ c: "🧺", n: "basket" },
				{ c: "💵", n: "dollar banknote", k: "money cash" },
				{ c: "💶", n: "euro banknote" },
				{ c: "💷", n: "pound banknote" },
				{ c: "💴", n: "yen banknote" },
				{ c: "🪙", n: "coin" },
				{ c: "💸", n: "money with wings" },
				{ c: "🧾", n: "receipt" },
				{ c: "💊", n: "pill", k: "medicine" },
				{ c: "💉", n: "syringe", k: "vaccine" },
				{ c: "🩺", n: "stethoscope" },
				{ c: "🩹", n: "adhesive bandage" },
				{ c: "🩸", n: "drop of blood" }
			]
		},
		{
			name: "Clothes & Accessories",
			items: [
				{ c: "🧥", n: "coat", k: "jacket coat parka winter jacket overcoat blazer hoodie anorak windbreaker raincoat trench coat outerwear puffer", note: "Unicode has no separate jacket, hoodie or blazer emoji; the coat is the one to use for any jacket." },
				{ c: "🥼", n: "lab coat", k: "jacket white coat doctor scientist" },
				{ c: "🦺", n: "safety vest", k: "vest hi vis high visibility jacket construction worker" },
				{ c: "👔", n: "necktie", k: "shirt tie suit business formal" },
				{ c: "👕", n: "t-shirt", k: "shirt tee top" },
				{ c: "👚", n: "woman's clothes", k: "blouse shirt top" },
				{ c: "👖", n: "jeans", k: "pants trousers denim" },
				{ c: "🩳", n: "shorts", k: "pants summer" },
				{ c: "👗", n: "dress" },
				{ c: "👘", n: "kimono", k: "robe" },
				{ c: "🥻", n: "sari", k: "saree" },
				{ c: "🩱", n: "one-piece swimsuit", k: "bathing suit swimwear" },
				{ c: "🩲", n: "briefs", k: "swim trunks underwear" },
				{ c: "👙", n: "bikini", k: "swimsuit swimwear" },
				{ c: "🧣", n: "scarf", k: "winter" },
				{ c: "🧤", n: "gloves", k: "mittens winter" },
				{ c: "🧦", n: "socks" },
				{ c: "🎩", n: "top hat", k: "hat formal" },
				{ c: "🧢", n: "billed cap", k: "hat baseball cap" },
				{ c: "👒", n: "woman's hat", k: "sun hat" },
				{ c: "🎓", n: "graduation cap", k: "hat mortarboard school" },
				{ c: "⛑️", n: "rescue worker's helmet", k: "hard hat helmet" },
				{ c: "🪖", n: "military helmet", k: "helmet army soldier" },
				{ c: "👑", n: "crown", k: "king queen" },
				{ c: "👟", n: "running shoe", k: "sneaker trainer shoes" },
				{ c: "👞", n: "man's shoe", k: "dress shoe leather shoes" },
				{ c: "🥾", n: "hiking boot", k: "boots shoes" },
				{ c: "👢", n: "woman's boot", k: "boots shoes" },
				{ c: "🥿", n: "flat shoe", k: "ballet flat shoes" },
				{ c: "👠", n: "high-heeled shoe", k: "heels shoes" },
				{ c: "👡", n: "woman's sandal", k: "sandals shoes" },
				{ c: "🩴", n: "thong sandal", k: "flip flops sandals" },
				{ c: "🩰", n: "ballet shoes" },
				{ c: "🎒", n: "backpack", k: "bag school" },
				{ c: "👜", n: "handbag", k: "purse bag" },
				{ c: "👛", n: "purse", k: "wallet" },
				{ c: "👝", n: "clutch bag", k: "pouch" },
				{ c: "💼", n: "briefcase", k: "bag work" },
				{ c: "🛍️", n: "shopping bags", k: "shopping clothes store" },
				{ c: "👓", n: "glasses", k: "eyeglasses spectacles" },
				{ c: "🕶️", n: "sunglasses", k: "shades" },
				{ c: "🥽", n: "goggles", k: "swim goggles safety glasses" },
				{ c: "💍", n: "ring", k: "jewelry wedding engagement" },
				{ c: "💎", n: "gem stone", k: "diamond jewelry" },
				{ c: "📿", n: "prayer beads", k: "necklace beads" },
				{ c: "💄", n: "lipstick", k: "makeup" },
				{ c: "🪭", n: "folding hand fan", k: "fan" },
				{ c: "🌂", n: "closed umbrella", k: "umbrella" },
				{ c: "🧵", n: "thread", k: "sewing" },
				{ c: "🪡", n: "sewing needle", k: "sewing" },
				{ c: "🧶", n: "yarn", k: "knitting wool" }
			]
		},
		{
			name: "Tech & Media",
			items: [
				{ c: "▶️", n: "play button", k: "youtube video start" },
				{ c: "⏸️", n: "pause button", k: "pause" },
				{ c: "⏯️", n: "play or pause button" },
				{ c: "⏹️", n: "stop button", k: "stop" },
				{ c: "⏺️", n: "record button", k: "record" },
				{ c: "⏭️", n: "next track button", k: "skip forward" },
				{ c: "⏮️", n: "last track button", k: "skip back previous" },
				{ c: "⏩", n: "fast-forward button" },
				{ c: "⏪", n: "fast reverse button", k: "rewind" },
				{ c: "🔀", n: "shuffle tracks button", k: "shuffle" },
				{ c: "🔁", n: "repeat button", k: "loop" },
				{ c: "🔂", n: "repeat single button" },
				{ c: "🎬", n: "clapper board", k: "movie director action" },
				{ c: "🎞️", n: "film frames", k: "movie reel" },
				{ c: "📽️", n: "film projector" },
				{ c: "📹", n: "video camera" },
				{ c: "📼", n: "videocassette", k: "vhs tape" },
				{ c: "🖱️", n: "computer mouse", k: "mouse" },
				{ c: "🕹️", n: "joystick", k: "gaming controller" },
				{ c: "⌚", n: "watch", k: "smartwatch" },
				{ c: "💾", n: "floppy disk", k: "save" },
				{ c: "💿", n: "optical disk", k: "cd" },
				{ c: "📀", n: "dvd" },
				{ c: "🔊", n: "speaker high volume", k: "sound loud" },
				{ c: "🔉", n: "speaker medium volume" },
				{ c: "🔈", n: "speaker low volume" },
				{ c: "📢", n: "loudspeaker", k: "announcement" },
				{ c: "📣", n: "megaphone" },
				{ c: "📶", n: "antenna bars", k: "signal wifi" },
				{ c: "🌐", n: "globe with meridians", k: "internet website" },
				{ c: "🔗", n: "link", k: "chain hyperlink" },
				{ c: "📧", n: "e-mail", k: "email" },
				{ c: "☎️", n: "telephone", k: "phone" },
				{ c: "📞", n: "telephone receiver", k: "call" },
				{ c: "📠", n: "fax machine", k: "fax" },
				{ c: "📟", n: "pager" },
				{ c: "📡", n: "satellite antenna", k: "satellite dish broadcast" },
				{ c: "📲", n: "mobile phone with arrow", k: "notification" },
				{ c: "🗄️", n: "file cabinet" },
				{ c: "🗃️", n: "card file box" },
				{ c: "💽", n: "computer disk" },
				{ c: "🖲️", n: "trackball" },
				{ c: "🪫", n: "low battery" },
				{ c: "🎙️", n: "studio microphone", k: "podcast" },
				{ c: "🎚️", n: "level slider" },
				{ c: "🎛️", n: "control knobs" },
				{ c: "🧮", n: "abacus" },
				{ c: "📤", n: "outbox tray" },
				{ c: "📥", n: "inbox tray" },
				{ c: "📨", n: "incoming envelope" },
				{ c: "📩", n: "envelope with arrow" },
				{ c: "🔏", n: "locked with pen" },
				{ c: "🔐", n: "locked with key" },
				{ c: "🛜", n: "wireless", k: "wifi" }
			]
		},
		{
			name: "Metals & Materials",
			items: [
				{ c: "🔩", n: "nut and bolt", k: "metal steel iron screw hardware fastener" },
				{ c: "⚙️", n: "gear", k: "settings cog metal steel machine engineering" },
				{ c: "🔧", n: "wrench", k: "spanner metal steel tool" },
				{ c: "🔨", n: "hammer", k: "metal steel tool forge" },
				{ c: "🪛", n: "screwdriver", k: "metal steel tool" },
				{ c: "🛠️", n: "hammer and wrench", k: "tools metal steel repair" },
				{ c: "⚒️", n: "hammer and pick", k: "mining metal steel blacksmith tools" },
				{ c: "⛏️", n: "pick", k: "pickaxe mining ore metal" },
				{ c: "🗜️", n: "clamp", k: "vise vice compression metal steel" },
				{ c: "⛓️", n: "chains", k: "chain metal steel iron link" },
				{ c: "🔗", n: "link", k: "chain hyperlink metal" },
				{ c: "🪝", n: "hook", k: "metal steel" },
				{ c: "🧲", n: "magnet", k: "magnetic iron steel metal" },
				{ c: "🪙", n: "coin", k: "metal gold silver copper money" },
				{ c: "🥇", n: "1st place medal", k: "gold metal" },
				{ c: "🥈", n: "2nd place medal", k: "silver metal" },
				{ c: "🥉", n: "3rd place medal", k: "bronze copper metal" },
				{ c: "🏅", n: "sports medal", k: "gold metal" },
				{ c: "🏆", n: "trophy", k: "winner gold metal cup" },
				{ c: "💍", n: "ring", k: "gold silver platinum metal jewelry" },
				{ c: "💎", n: "gem stone", k: "diamond crystal jewel" },
				{ c: "🧰", n: "toolbox", k: "tools metal steel" },
				{ c: "🔑", n: "key", k: "metal brass" },
				{ c: "🗝️", n: "old key", k: "metal iron brass" },
				{ c: "🪚", n: "carpentry saw", k: "steel blade wood" },
				{ c: "🥄", n: "spoon", k: "stainless steel cutlery metal" },
				{ c: "🍴", n: "fork and knife", k: "stainless steel cutlery metal" },
				{ c: "🔪", n: "kitchen knife", k: "steel blade stainless" },
				{ c: "🛡️", n: "shield", k: "armor armour steel metal" },
				{ c: "⚔️", n: "crossed swords", k: "steel sword blade metal" },
				{ c: "🗡️", n: "dagger", k: "knife steel blade metal" },
				{ c: "⚓", n: "anchor", k: "iron steel metal ship" },
				{ c: "🔋", n: "battery", k: "lithium metal energy" },
				{ c: "🛞", n: "wheel", k: "tyre tire rim metal" },
				{ c: "🛢️", n: "oil drum", k: "barrel steel metal" },
				{ c: "🥫", n: "canned food", k: "tin can aluminium aluminum steel metal" },
				{ c: "🎺", n: "trumpet", k: "brass metal" },
				{ c: "🔔", n: "bell", k: "notification bronze brass metal" },
				{ c: "🚂", n: "locomotive", k: "train steam iron steel" },
				{ c: "🏭", n: "factory", k: "industry steel mill metal" },
				{ c: "🏗️", n: "building construction", k: "crane steel" },
				{ c: "🚧", n: "construction", k: "steel barrier" },
				{ c: "🔥", n: "fire", k: "forge heat smelting melt" },
				{ c: "⚡", n: "high voltage", k: "lightning bolt electricity copper" },
				{ c: "🧪", n: "test tube", k: "science chemistry lab material" },
				{ c: "⚗️", n: "alembic", k: "chemistry alchemy distill" },
				{ c: "🔬", n: "microscope", k: "materials science lab" },
				{ c: "🧱", n: "brick", k: "clay masonry material wall" },
				{ c: "🪨", n: "rock", k: "stone ore mineral material" },
				{ c: "🪵", n: "wood", k: "log timber lumber material" },
				{ c: "🏺", n: "amphora", k: "ceramic pottery clay" },
				{ c: "🧊", n: "ice cube", k: "glass frozen" },
				{ c: "🪟", n: "window", k: "glass pane" },
				{ c: "🫙", n: "jar", k: "glass container" },
				{ c: "🪞", n: "mirror", k: "glass silver reflection" },
				{ c: "🧶", n: "yarn", k: "wool textile fabric knit" },
				{ c: "🧵", n: "thread", k: "textile fabric sewing" },
				{ c: "🪡", n: "sewing needle", k: "textile fabric sew steel" },
				{ c: "♻️", n: "recycling symbol", k: "recycle materials" }
			]
		},
		{
			name: "Construction & Structural Steel",
			items: [
				{ c: "🏗️", n: "building construction", k: "crane site steel frame structure girder i-beam ibeam beam column erection skyscraper structural steel", note: "Unicode has no I-beam, girder or column emoji; the crane site is the closest. Plain text I-beam symbol: ⌶" },
				{ c: "🏢", n: "office building", k: "high-rise skyscraper steel frame columns beams structure" },
				{ c: "🏙️", n: "cityscape", k: "skyscrapers high-rise steel frame towers city skyline" },
				{ c: "🌆", n: "city at dusk", k: "skyscrapers steel towers skyline" },
				{ c: "🗼", n: "tokyo tower", k: "lattice tower steel truss eiffel tower framework" },
				{ c: "🗽", n: "statue of liberty", k: "copper iron frame structure eiffel" },
				{ c: "🌉", n: "bridge at night", k: "suspension bridge steel cable girder truss" },
				{ c: "🌁", n: "foggy", k: "golden gate bridge suspension steel tower" },
				{ c: "🎡", n: "ferris wheel", k: "steel frame truss structure" },
				{ c: "🎢", n: "roller coaster", k: "steel track structure columns" },
				{ c: "🛤️", n: "railway track", k: "rail steel rails track" },
				{ c: "🚇", n: "metro", k: "subway tunnel steel" },
				{ c: "🏭", n: "factory", k: "steel mill foundry industry metal plant" },
				{ c: "🏛️", n: "classical building", k: "columns pillars column pillar structure marble" },
				{ c: "🏟️", n: "stadium", k: "arena steel roof truss structure" },
				{ c: "⛪", n: "church", k: "building structure" },
				{ c: "🛖", n: "hut", k: "structure frame" },
				{ c: "🏚️", n: "derelict house", k: "collapse collapsed failure ruin" },
				{ c: "🧱", n: "brick", k: "masonry wall concrete block" },
				{ c: "🪨", n: "rock", k: "stone concrete aggregate" },
				{ c: "🪵", n: "wood", k: "timber lumber beam post wooden frame" },
				{ c: "🪜", n: "ladder", k: "aluminum aluminium ladder climb" },
				{ c: "👷", n: "construction worker", k: "builder hard hat ironworker welder engineer" },
				{ c: "👷‍♀️", n: "woman construction worker", k: "builder hard hat ironworker engineer" },
				{ c: "👷‍♂️", n: "man construction worker", k: "builder hard hat ironworker engineer" },
				{ c: "🧑‍🏭", n: "factory worker", k: "welder welding steelworker metal worker" },
				{ c: "🧑‍🔧", n: "mechanic", k: "metal worker fitter tradesperson" },
				{ c: "⛑️", n: "rescue worker's helmet", k: "hard hat safety helmet" },
				{ c: "🦺", n: "safety vest", k: "hi-vis high visibility construction worker" },
				{ c: "🚜", n: "tractor", k: "heavy equipment machinery" },
				{ c: "🛻", n: "pickup truck", k: "truck work vehicle" },
				{ c: "🚚", n: "delivery truck", k: "steel delivery lorry" },
				{ c: "🚛", n: "articulated lorry", k: "flatbed truck semi steel beams delivery" },
				{ c: "🔩", n: "nut and bolt", k: "bolted connection fastener steel connection" },
				{ c: "🔧", n: "wrench", k: "spanner bolt tighten" },
				{ c: "🔨", n: "hammer", k: "nail build" },
				{ c: "⚒️", n: "hammer and pick", k: "tools forge" },
				{ c: "🪚", n: "carpentry saw", k: "cut" },
				{ c: "🧰", n: "toolbox", k: "tools" },
				{ c: "📐", n: "triangular ruler", k: "set square angle design engineering drawing" },
				{ c: "📏", n: "straight ruler", k: "measure length" },
				{ c: "🗺️", n: "world map", k: "plan blueprint" },
				{ c: "📋", n: "clipboard", k: "plans inspection checklist" },
				{ c: "⚖️", n: "balance scale", k: "load weight balance statics" },
				{ c: "🧲", n: "magnet", k: "iron steel ferrous" },
				{ c: "🛢️", n: "oil drum", k: "steel barrel" },
				{ c: "🥫", n: "canned food", k: "tin can aluminum aluminium can" },
				{ c: "✈️", n: "airplane", k: "aluminum aluminium aircraft" },
				{ c: "🛩️", n: "small airplane", k: "aluminum aluminium aircraft" },
				{ c: "🚲", n: "bicycle", k: "aluminum aluminium steel frame tube" },
				{ c: "🥄", n: "spoon", k: "stainless steel" },
				{ c: "🔥", n: "fire", k: "welding weld forge furnace smelting" },
				{ c: "⚡", n: "high voltage", k: "arc welding electric" },
				{ c: "🌡️", n: "thermometer", k: "heat thermal expansion temperature" },
				{ c: "📉", n: "chart decreasing", k: "stress strain failure" }
			]
		},
		{
			name: "Stretch & Stretching",
			items: [
				{ c: "🧘", n: "person in lotus position", k: "stretch stretching yoga flexibility" },
				{ c: "🧘‍♀️", n: "woman in lotus position", k: "stretch stretching yoga flexibility" },
				{ c: "🧘‍♂️", n: "man in lotus position", k: "stretch stretching yoga flexibility" },
				{ c: "🤸", n: "person cartwheeling", k: "stretch stretching gymnastics flexible flexibility splits" },
				{ c: "🤸‍♀️", n: "woman cartwheeling", k: "stretch stretching gymnastics flexible" },
				{ c: "🤸‍♂️", n: "man cartwheeling", k: "stretch stretching gymnastics flexible" },
				{ c: "🙆", n: "person gesturing ok", k: "stretch stretching arms up overhead reach" },
				{ c: "🙆‍♀️", n: "woman gesturing ok", k: "stretch stretching arms up overhead" },
				{ c: "🙆‍♂️", n: "man gesturing ok", k: "stretch stretching arms up overhead" },
				{ c: "🙌", n: "raising hands", k: "stretch stretching arms up reach" },
				{ c: "🙋", n: "person raising hand", k: "stretch arm reach" },
				{ c: "🥱", n: "yawning face", k: "stretch stretching tired wake up morning" },
				{ c: "🛌", n: "person in bed", k: "stretch wake up morning" },
				{ c: "💃", n: "woman dancing", k: "stretch flexible dance" },
				{ c: "🕺", n: "man dancing", k: "stretch flexible dance" },
				{ c: "🩰", n: "ballet shoes", k: "stretch flexible ballet dancer splits" },
				{ c: "🏋️", n: "person lifting weights", k: "stretch workout warm up gym" },
				{ c: "🏃", n: "person running", k: "stretch warm up exercise" },
				{ c: "🦵", n: "leg", k: "stretch stretching hamstring leg" },
				{ c: "🦶", n: "foot", k: "stretch toes" },
				{ c: "💪", n: "flexed biceps", k: "stretch muscle strong flex" },
				{ c: "🤏", n: "pinching hand", k: "stretch pinch pull" },
				{ c: "🫴", n: "palm up hand", k: "stretch reach" },
				{ c: "🐈", n: "cat", k: "stretch stretching cat stretch" },
				{ c: "🐕", n: "dog", k: "stretch downward dog yoga" },
				{ c: "🦒", n: "giraffe", k: "stretch long neck tall" },
				{ c: "🐍", n: "snake", k: "stretch long" },
				{ c: "🐙", n: "octopus", k: "stretch flexible tentacles" },
				{ c: "🎈", n: "balloon", k: "stretch rubber elastic inflate stretchy" },
				{ c: "🩹", n: "adhesive bandage", k: "stretch elastic rubber bandage" },
				{ c: "🧤", n: "gloves", k: "stretch rubber latex elastic" },
				{ c: "🪀", n: "yo-yo", k: "stretch string elastic rubber band" },
				{ c: "🏹", n: "bow and arrow", k: "stretch stretched string tension pull back elastic energy" },
				{ c: "🎯", n: "direct hit", k: "slingshot stretch rubber band elastic" },
				{ c: "🎸", n: "guitar", k: "stretch string tension" },
				{ c: "🎻", n: "violin", k: "stretch string tension" },
				{ c: "🪢", n: "knot", k: "stretch rope tension pull cord" },
				{ c: "🧶", n: "yarn", k: "stretch wool elastic" },
				{ c: "🧵", n: "thread", k: "stretch string pull" },
				{ c: "🧦", n: "socks", k: "stretch elastic rubber" },
				{ c: "🩲", n: "briefs", k: "stretch elastic rubber waistband" },
				{ c: "🥨", n: "pretzel", k: "stretch dough twist" },
				{ c: "🍕", n: "pizza", k: "stretch cheese pull stretchy cheese" },
				{ c: "🧀", n: "cheese wedge", k: "stretch melted cheese stretchy" },
				{ c: "🍜", n: "steaming bowl", k: "stretch noodles hand pulled" },
				{ c: "🍬", n: "candy", k: "stretch taffy" },
				{ c: "🫠", n: "melting face", k: "stretch melt droop" },
				{ c: "🫧", n: "bubbles", k: "stretch soap film" },
				{ c: "↔️", n: "left-right arrow", k: "stretch stretched widen extend elongate" },
				{ c: "↕️", n: "up-down arrow", k: "stretch stretched taller elongate" },
				{ c: "📏", n: "straight ruler", k: "stretch length measure elongation" },
				{ c: "🌀", n: "cyclone", k: "stretch spring coil twist rubber band elastic" }
			]
		},
		{
			name: "Calculator & Math",
			items: [
				{ c: "🧮", n: "abacus", k: "calculator counting math" },
				{ c: "🔢", n: "input numbers", k: "1234 digits math" },
				{ c: "🔣", n: "input symbols", k: "math" },
				{ c: "➕", n: "plus", k: "add addition math" },
				{ c: "➖", n: "minus", k: "subtract subtraction math" },
				{ c: "✖️", n: "multiply", k: "times multiplication math" },
				{ c: "➗", n: "divide", k: "division math" },
				{ c: "🟰", n: "heavy equals sign", k: "equal math" },
				{ c: "♾️", n: "infinity", k: "infinite math" },
				{ c: "💯", n: "hundred points", k: "100 percent score" },
				{ c: "📐", n: "triangular ruler", k: "set square geometry angle math" },
				{ c: "📏", n: "straight ruler", k: "measure length math" },
				{ c: "📊", n: "bar chart", k: "graph statistics data math" },
				{ c: "📈", n: "chart increasing", k: "graph up growth statistics math" },
				{ c: "📉", n: "chart decreasing", k: "graph down statistics math" },
				{ c: "💹", n: "chart increasing with yen", k: "graph stock market finance" },
				{ c: "🧾", n: "receipt", k: "bill total invoice" },
				{ c: "💲", n: "heavy dollar sign", k: "money price" },
				{ c: "💱", n: "currency exchange", k: "money rate convert" },
				{ c: "💰", n: "money bag" },
				{ c: "✅", n: "check mark button", k: "checkmark done correct right tick" },
				{ c: "✔️", n: "check mark", k: "correct right tick" },
				{ c: "❌", n: "cross mark", k: "x wrong incorrect" },
				{ c: "☑️", n: "check box with check", k: "checkbox ticked done correct" },
				{ c: "✏️", n: "pencil", k: "write homework" },
				{ c: "📝", n: "memo", k: "note notes homework" },
				{ c: "#️⃣", n: "keycap number sign", k: "hash pound" },
				{ c: "*️⃣", n: "keycap asterisk", k: "star times" },
				{ c: "0️⃣", n: "keycap 0", k: "zero number digit" },
				{ c: "1️⃣", n: "keycap 1", k: "one number digit" },
				{ c: "2️⃣", n: "keycap 2", k: "two number digit" },
				{ c: "3️⃣", n: "keycap 3", k: "three number digit" },
				{ c: "4️⃣", n: "keycap 4", k: "four number digit" },
				{ c: "5️⃣", n: "keycap 5", k: "five number digit" },
				{ c: "6️⃣", n: "keycap 6", k: "six number digit" },
				{ c: "7️⃣", n: "keycap 7", k: "seven number digit" },
				{ c: "8️⃣", n: "keycap 8", k: "eight number digit" },
				{ c: "9️⃣", n: "keycap 9", k: "nine number digit" },
				{ c: "🔟", n: "keycap 10", k: "ten number" }
			]
		},
		{
			name: "Symbols & Signs",
			items: [
				{ c: "✅", n: "check mark button", k: "checkmark done" },
				{ c: "❌", n: "cross mark", k: "x mark wrong" },
				{ c: "❎", n: "cross mark button" },
				{ c: "✔️", n: "check mark" },
				{ c: "➕", n: "plus" },
				{ c: "➖", n: "minus" },
				{ c: "➗", n: "divide" },
				{ c: "✖️", n: "multiply" },
				{ c: "♻️", n: "recycling symbol", k: "recycle" },
				{ c: "⚠️", n: "warning" },
				{ c: "🚫", n: "prohibited", k: "no ban" },
				{ c: "🔇", n: "muted speaker", k: "mute" },
				{ c: "🔔", n: "bell", k: "notification" },
				{ c: "🔕", n: "bell with slash", k: "mute notification" },
				{ c: "💯", n: "hundred points", k: "100" },
				{ c: "🔴", n: "red circle" },
				{ c: "🟠", n: "orange circle" },
				{ c: "🟡", n: "yellow circle" },
				{ c: "🟢", n: "green circle" },
				{ c: "🔵", n: "blue circle" },
				{ c: "🟣", n: "purple circle" },
				{ c: "⚫", n: "black circle" },
				{ c: "⚪", n: "white circle" },
				{ c: "🟥", n: "red square" },
				{ c: "🟧", n: "orange square" },
				{ c: "🟨", n: "yellow square" },
				{ c: "🟩", n: "green square" },
				{ c: "🟦", n: "blue square" },
				{ c: "🟪", n: "purple square" },
				{ c: "⬛", n: "black large square" },
				{ c: "⬜", n: "white large square" },
				{ c: "❓", n: "red question mark" },
				{ c: "❔", n: "white question mark" },
				{ c: "❕", n: "white exclamation mark" },
				{ c: "❗", n: "red exclamation mark" },
				{ c: "‼️", n: "double exclamation mark" },
				{ c: "⁉️", n: "exclamation question mark" },
				{ c: "〰️", n: "wavy dash" },
				{ c: "➰", n: "curly loop" },
				{ c: "➿", n: "double curly loop" },
				{ c: "🔰", n: "japanese symbol for beginner" },
				{ c: "♾️", n: "infinity" },
				{ c: "🔱", n: "trident emblem" },
				{ c: "⚜️", n: "fleur-de-lis" },
				{ c: "⭕", n: "hollow red circle" },
				{ c: "⛔", n: "no entry" },
				{ c: "🚷", n: "no pedestrians" },
				{ c: "🚭", n: "no smoking" },
				{ c: "🔞", n: "no one under eighteen" },
				{ c: "📵", n: "no mobile phones" },
				{ c: "☢️", n: "radioactive" },
				{ c: "☣️", n: "biohazard" },
				{ c: "⬆️", n: "up arrow" },
				{ c: "⬇️", n: "down arrow" },
				{ c: "⬅️", n: "left arrow" },
				{ c: "➡️", n: "right arrow" },
				{ c: "↗️", n: "up-right arrow" },
				{ c: "↘️", n: "down-right arrow" },
				{ c: "↙️", n: "down-left arrow" },
				{ c: "↖️", n: "up-left arrow" },
				{ c: "↕️", n: "up-down arrow" },
				{ c: "↔️", n: "left-right arrow" },
				{ c: "↩️", n: "right arrow curving left" },
				{ c: "↪️", n: "left arrow curving right" },
				{ c: "🔄", n: "counterclockwise arrows button", k: "refresh" },
				{ c: "🔃", n: "clockwise vertical arrows" },
				{ c: "🔙", n: "back arrow" },
				{ c: "🔚", n: "end arrow" },
				{ c: "🔛", n: "on arrow" },
				{ c: "🔜", n: "soon arrow" },
				{ c: "🔝", n: "top arrow" },
				{ c: "🆗", n: "OK button" },
				{ c: "🆕", n: "new button" },
				{ c: "🆒", n: "cool button" },
				{ c: "🆓", n: "free button" },
				{ c: "🆘", n: "SOS button" },
				{ c: "🆙", n: "up button" },
				{ c: "🅰️", n: "A button blood type" },
				{ c: "🅱️", n: "B button blood type" },
				{ c: "🆎", n: "AB button blood type" },
				{ c: "🅾️", n: "O button blood type" },
				{ c: "ℹ️", n: "information" },
				{ c: "Ⓜ️", n: "circled M" },
				{ c: "🔢", n: "input numbers" },
				{ c: "#️⃣", n: "keycap number sign" },
				{ c: "0️⃣", n: "keycap 0" },
				{ c: "1️⃣", n: "keycap 1" },
				{ c: "2️⃣", n: "keycap 2" },
				{ c: "3️⃣", n: "keycap 3" },
				{ c: "4️⃣", n: "keycap 4" },
				{ c: "5️⃣", n: "keycap 5" },
				{ c: "6️⃣", n: "keycap 6" },
				{ c: "7️⃣", n: "keycap 7" },
				{ c: "8️⃣", n: "keycap 8" },
				{ c: "9️⃣", n: "keycap 9" },
				{ c: "🔟", n: "keycap 10" },
				{ c: "©️", n: "copyright", k: "c (c) copyright symbol sign" },
				{ c: "®️", n: "registered", k: "r (r) registered trademark symbol sign" },
				{ c: "™️", n: "trade mark", k: "tm (tm) trademark symbol sign brand" },
				{ c: "☮️", n: "peace symbol" },
				{ c: "☯️", n: "yin yang" },
				{ c: "✝️", n: "latin cross" },
				{ c: "☪️", n: "star and crescent" },
				{ c: "🕉️", n: "om" },
				{ c: "✡️", n: "star of David" },
				{ c: "☸️", n: "wheel of dharma" },
				{ c: "🔯", n: "dotted six-pointed star" },
				{ c: "✳️", n: "eight-spoked asterisk" },
				{ c: "❇️", n: "sparkle" },
				{ c: "✴️", n: "eight-pointed star" },
				{ c: "🔺", n: "red triangle pointed up" },
				{ c: "🔻", n: "red triangle pointed down" },
				{ c: "🔸", n: "small orange diamond" },
				{ c: "🔹", n: "small blue diamond" },
				{ c: "🔶", n: "large orange diamond" },
				{ c: "🔷", n: "large blue diamond" },
				{ c: "🟤", n: "brown circle" },
				{ c: "🟫", n: "brown square" },
				{ c: "♠️", n: "spade suit" },
				{ c: "♣️", n: "club suit" },
				{ c: "♦️", n: "diamond suit" },
				{ c: "🔆", n: "bright button" },
				{ c: "🔅", n: "dim button" },
				{ c: "🚻", n: "restroom" },
				{ c: "🚹", n: "men's room" },
				{ c: "🚺", n: "women's room" },
				{ c: "♿", n: "wheelchair symbol" },
				{ c: "🚼", n: "baby symbol" },
				{ c: "🛂", n: "passport control" },
				{ c: "🛄", n: "baggage claim" },
				{ c: "🛃", n: "customs" },
				{ c: "🚰", n: "potable water" },
				{ c: "🏧", n: "ATM sign" }
			]
		},
		{
			name: "Flags",
			items: [
				{ c: "🏳️", n: "white flag" },
				{ c: "🏴", n: "black flag" },
				{ c: "🏁", n: "checkered flag", k: "race finish" },
				{ c: "🚩", n: "triangular flag" },
				{ c: "🏳️‍🌈", n: "rainbow flag", k: "pride" },
				{ c: "🏴‍☠️", n: "pirate flag" },
				{ c: "🇺🇸", n: "flag: United States", k: "usa america" },
				{ c: "🇨🇦", n: "flag: Canada" },
				{ c: "🇬🇧", n: "flag: United Kingdom", k: "uk britain england" },
				{ c: "🇦🇺", n: "flag: Australia" },
				{ c: "🇳🇿", n: "flag: New Zealand" },
				{ c: "🇮🇪", n: "flag: Ireland" },
				{ c: "🇻🇳", n: "flag: Vietnam" },
				{ c: "🇨🇳", n: "flag: China" },
				{ c: "🇯🇵", n: "flag: Japan" },
				{ c: "🇰🇷", n: "flag: South Korea" },
				{ c: "🇮🇳", n: "flag: India" },
				{ c: "🇵🇭", n: "flag: Philippines" },
				{ c: "🇹🇭", n: "flag: Thailand" },
				{ c: "🇮🇩", n: "flag: Indonesia" },
				{ c: "🇸🇬", n: "flag: Singapore" },
				{ c: "🇲🇾", n: "flag: Malaysia" },
				{ c: "🇩🇪", n: "flag: Germany" },
				{ c: "🇫🇷", n: "flag: France" },
				{ c: "🇮🇹", n: "flag: Italy" },
				{ c: "🇪🇸", n: "flag: Spain" },
				{ c: "🇵🇹", n: "flag: Portugal" },
				{ c: "🇳🇱", n: "flag: Netherlands" },
				{ c: "🇧🇪", n: "flag: Belgium" },
				{ c: "🇨🇭", n: "flag: Switzerland" },
				{ c: "🇦🇹", n: "flag: Austria" },
				{ c: "🇸🇪", n: "flag: Sweden" },
				{ c: "🇳🇴", n: "flag: Norway" },
				{ c: "🇩🇰", n: "flag: Denmark" },
				{ c: "🇫🇮", n: "flag: Finland" },
				{ c: "🇵🇱", n: "flag: Poland" },
				{ c: "🇺🇦", n: "flag: Ukraine" },
				{ c: "🇷🇺", n: "flag: Russia" },
				{ c: "🇬🇷", n: "flag: Greece" },
				{ c: "🇹🇷", n: "flag: Turkey" },
				{ c: "🇮🇱", n: "flag: Israel" },
				{ c: "🇸🇦", n: "flag: Saudi Arabia" },
				{ c: "🇦🇪", n: "flag: United Arab Emirates", k: "uae" },
				{ c: "🇪🇬", n: "flag: Egypt" },
				{ c: "🇿🇦", n: "flag: South Africa" },
				{ c: "🇳🇬", n: "flag: Nigeria" },
				{ c: "🇰🇪", n: "flag: Kenya" },
				{ c: "🇲🇽", n: "flag: Mexico" },
				{ c: "🇧🇷", n: "flag: Brazil" },
				{ c: "🇦🇷", n: "flag: Argentina" },
				{ c: "🇨🇴", n: "flag: Colombia" },
				{ c: "🇨🇱", n: "flag: Chile" },
				{ c: "🇵🇪", n: "flag: Peru" },
				{ c: "🇨🇺", n: "flag: Cuba" },
				{ c: "🇺🇳", n: "flag: United Nations" },
				{ c: "🇪🇺", n: "flag: European Union", k: "eu" },
				{ c: "🎌", n: "crossed flags" },
				{ c: "🏳️‍⚧️", n: "transgender flag" }
			]
		}
	];

	var searchEl = $("emo-search"), catsEl = $("emo-categories");
	var noResultsEl = $("emo-no-results"), noResultsQueryEl = $("emo-no-results-query");
	var recentBox = $("emo-recent"), recentList = $("emo-recent-list");
	var builderInput = $("emo-builder-input"), toastEl = $("emo-toast");
	var builderChars = []; // raw emoji clicked, in click order

	function esc(s) {
		return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}

	/* ---- skin tone ------------------------------------------------------ */
	// Emoji_Modifier_Base ranges (Unicode): only these take a U+1F3FB..1F3FF modifier
	var MOD_BASES = [[0x261D,0x261D],[0x26F9,0x26F9],[0x270A,0x270D],[0x1F385,0x1F385],[0x1F3C2,0x1F3C4],[0x1F3C7,0x1F3C7],[0x1F3CA,0x1F3CC],[0x1F442,0x1F443],[0x1F446,0x1F450],[0x1F466,0x1F478],[0x1F47C,0x1F47C],[0x1F481,0x1F483],[0x1F485,0x1F487],[0x1F48F,0x1F48F],[0x1F491,0x1F491],[0x1F4AA,0x1F4AA],[0x1F574,0x1F575],[0x1F57A,0x1F57A],[0x1F590,0x1F590],[0x1F595,0x1F596],[0x1F645,0x1F647],[0x1F64B,0x1F64F],[0x1F6A3,0x1F6A3],[0x1F6B4,0x1F6B6],[0x1F6C0,0x1F6C0],[0x1F6CC,0x1F6CC],[0x1F90C,0x1F90C],[0x1F90F,0x1F90F],[0x1F918,0x1F91F],[0x1F926,0x1F926],[0x1F930,0x1F939],[0x1F93C,0x1F93E],[0x1F977,0x1F977],[0x1F9B5,0x1F9B6],[0x1F9B8,0x1F9B9],[0x1F9BB,0x1F9BB],[0x1F9CD,0x1F9CF],[0x1F9D1,0x1F9DD],[0x1FAC3,0x1FAC5],[0x1FAF0,0x1FAF8]];
	var TONES = [
		{ k: "", name: "Default (yellow)", sw: "#f7c948" },
		{ k: "\u{1F3FB}", name: "Light", sw: "#f7d7c4" },
		{ k: "\u{1F3FC}", name: "Medium-light", sw: "#d8b094" },
		{ k: "\u{1F3FD}", name: "Medium", sw: "#b38567" },
		{ k: "\u{1F3FE}", name: "Medium-dark", sw: "#8a5a3c" },
		{ k: "\u{1F3FF}", name: "Dark", sw: "#5b3a29" }
	];
	var TONE_KEY = "mes-emoji-tone-v1";
	var tone = 0;
	try { tone = Math.min(5, Math.max(0, parseInt(localStorage.getItem(TONE_KEY), 10) || 0)); } catch (e) {}
	function takesTone(ch) {
		var cp = ch.codePointAt(0);
		var rest = ch.slice(cp > 0xFFFF ? 2 : 1);
		// plain emoji (with or without FE0F) or gendered ones like woman superhero (base + ZWJ + female/male sign); not families, flags, keycaps
		if (!/^️?(‍([♀♂⚕⚖✈]️?|[\u{1F52C}\u{1F3EB}\u{1F4BB}\u{1F3ED}\u{1F680}\u{1F393}\u{1F3A8}\u{1F3E2}\u{1F33E}\u{1F373}\u{1F527}\u{1F692}\u{1F3A4}]))?$/u.test(rest)) return false;
		return MOD_BASES.some(function (r) { return cp >= r[0] && cp <= r[1]; });
	}
	function toned(ch) {
		if (!tone || !takesTone(ch)) return ch;
		var cp = ch.codePointAt(0), rest = ch.slice(cp > 0xFFFF ? 2 : 1).replace(/^\uFE0F/, "");
		return String.fromCodePoint(cp) + TONES[tone].k + rest;
	}
	function untone(ch) { return String(ch).replace(/[\u{1F3FB}-\u{1F3FF}]/gu, ""); }

	// emoji that have a plain (one-colour, text) twin on the Symbol Copier:
	// [plain character, what to search for there]
	var PLAIN = {
		"➕": ["+", "plus"], "➖": ["−", "minus"], "✖️": ["×", "times"], "➗": ["÷", "divide"],
		"🟰": ["=", "equal"], "♾️": ["∞", "infinity"], "✔️": ["✓", "check mark"], "✅": ["✓", "check mark"],
		"☑️": ["☑", "ballot box"], "❌": ["✗", "ballot x"], "❎": ["✗", "ballot x"],
		"⬆️": ["↑", "up arrow"], "⬇️": ["↓", "down arrow"], "⬅️": ["←", "left arrow"], "➡️": ["→", "right arrow"],
		"↗️": ["↗", "arrow"], "↘️": ["↘", "arrow"], "↙️": ["↙", "arrow"], "↖️": ["↖", "arrow"],
		"↕️": ["↕", "up-down arrow"], "↔️": ["↔", "left-right arrow"],
		"©️": ["©", "copyright"], "®️": ["®", "registered"], "™️": ["™", "trademark"], "💲": ["$", "dollar"]
	};

	function tileHtml(item) {
		var c = toned(item.c), glyph = c;
		if (item.pic) { PICS[item.c] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(item.pic); glyph = '<img src="' + PICS[item.c] + '" alt="" style="width:1.25em;height:1.25em;display:block;margin:0 auto">'; }
		var pl = PLAIN[item.c];
		return '<div class="emo__tile-wrap">' +
			'<button type="button" class="emo__tile" data-emoji="' + esc(c) + '" data-name="' + esc(item.n) + '" title="' + esc(item.n) + (item.note ? " · " + esc(item.note) : "") + (pl ? " · plain symbol " + esc(pl[0]) + " on the Symbol Copier" : "") + '">' +
			'<span class="emo__tile-glyph">' + glyph + '</span>' +
			'<span class="emo__tile-name">' + esc(item.n) + '</span></button>' +
			'<button type="button" class="emo__tile-expand" data-expand="' + esc(c) + '" data-expand-name="' + esc(item.n) + '" title="Expand to large PNG" aria-label="Expand ' + esc(item.n) + ' to large PNG">' + EXPAND_ICON + '</button>' +
			'</div>';
	}

	// per-category collapsed state, keyed by category NAME so it survives the
	// CATEGORIES list being reordered/edited later; remembered per device
	var collapsedCats = (function () {
		try { return new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || "[]")); }
		catch (e) { return new Set(); }
	})();
	function saveCollapsed() {
		try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(Array.from(collapsedCats))); } catch (e) {}
	}

	function renderCategories() {
		catsEl.innerHTML = CATEGORIES.map(function (cat, i) {
			var collapsed = collapsedCats.has(cat.name);
			return '<section class="emo__category' + (collapsed ? " emo__category--collapsed" : "") + '" id="emo-cat-' + i + '">' +
				'<h2 role="button" tabindex="0" aria-expanded="' + !collapsed + '" data-cat="' + esc(cat.name) + '">' +
				esc(cat.name) + ' <span class="arrow-icon">' + (collapsed ? "▸" : "▾") + '</span></h2>' +
				'<div class="emo__grid">' + cat.items.map(tileHtml).join("") + '</div></section>';
		}).join("");
	}

	function setCategoryCollapsed(section, collapsed) {
		var h2 = section.querySelector("h2");
		var name = h2.getAttribute("data-cat");
		section.classList.toggle("emo__category--collapsed", collapsed);
		h2.setAttribute("aria-expanded", String(!collapsed));
		h2.querySelector(".arrow-icon").textContent = collapsed ? "▸" : "▾";
		if (collapsed) collapsedCats.add(name); else collapsedCats.delete(name);
		saveCollapsed();
	}

	function toggleCategoryFromEvent(e) {
		var h2 = e.target.closest ? e.target.closest("h2") : null;
		if (!h2 || !catsEl.contains(h2)) return;
		var section = h2.closest(".emo__category");
		setCategoryCollapsed(section, !section.classList.contains("emo__category--collapsed"));
	}
	catsEl.addEventListener("click", toggleCategoryFromEvent);
	catsEl.addEventListener("keydown", function (e) {
		if (e.key !== "Enter" && e.key !== " ") return;
		if (!e.target.closest || !e.target.closest("h2")) return;
		e.preventDefault();
		toggleCategoryFromEvent(e);
	});

	$("emo-collapse-all").addEventListener("click", function () {
		var sections = document.querySelectorAll(".emo__category");
		var anyExpanded = Array.prototype.some.call(sections, function (s) {
			return !s.classList.contains("emo__category--collapsed");
		});
		Array.prototype.forEach.call(sections, function (s) { setCategoryCollapsed(s, anyExpanded); });
		this.textContent = anyExpanded ? "Expand all sections" : "Collapse all sections";
	});

	function findItem(ch) {
		ch = untone(ch);
		for (var i = 0; i < CATEGORIES.length; i++) {
			for (var j = 0; j < CATEGORIES[i].items.length; j++) {
				if (CATEGORIES[i].items[j].c === ch) return CATEGORIES[i].items[j];
			}
		}
		return null;
	}

	/* ---- search ------------------------------------------------------ */

	function norm(s) { return s.toLowerCase().trim(); }

	function applySearch() {
		var q = norm(searchEl.value);
		var anyVisible = false;
		CATEGORIES.forEach(function (cat, i) {
			var section = $("emo-cat-" + i);
			var grid = section.querySelector(".emo__grid");
			var wraps = grid.children;
			var catHasMatch = false;
			for (var j = 0; j < cat.items.length; j++) {
				var item = cat.items[j];
				var hay = norm(item.n + " " + (item.k || "") + " " + item.c);
				var match = !q || hay.indexOf(q) !== -1 || q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
				wraps[j].hidden = !match;
				if (match) catHasMatch = true;
			}
			section.classList.toggle("emo__category--hide", !catHasMatch);
			section.classList.toggle("emo__category--force-open", !!q);
			if (catHasMatch) anyVisible = true;
		});
		noResultsEl.classList.toggle("hide", anyVisible || !q);
		noResultsQueryEl.textContent = searchEl.value;
	}

	/* ---- recently copied ---------------------------------------------- */

	function loadRecent() {
		try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (e) { return []; }
	}
	function saveRecent(list) {
		try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) {}
	}
	function pushRecent(ch) {
		ch = untone(ch);
		var list = loadRecent().filter(function (c) { return c !== ch; });
		list.unshift(ch);
		list = list.slice(0, MAX_RECENT);
		saveRecent(list);
		renderRecent(list);
	}
	function renderRecent(list) {
		list = list || loadRecent();
		if (!list.length) { recentBox.classList.add("hide"); return; }
		recentBox.classList.remove("hide");
		recentList.innerHTML = list.map(function (ch) {
			var item = findItem(ch);
			return item ? tileHtml(item) : "";
		}).join("");
	}

	/* ---- toast + copy -------------------------------------------------- */

	var toastTimer;
	function toast(msg) {
		toastEl.textContent = msg;
		toastEl.classList.add("emo__toast--show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { toastEl.classList.remove("emo__toast--show"); }, 1400);
	}

	function execCommandCopy(text) {
		var ta = document.createElement("textarea");
		ta.value = text;
		ta.style.position = "fixed";
		ta.style.opacity = "0";
		document.body.appendChild(ta);
		ta.select();
		var ok = false;
		try { ok = document.execCommand("copy"); } catch (e) {}
		document.body.removeChild(ta);
		return ok;
	}
	function copyToClipboard(text) {
		if (navigator.clipboard && navigator.clipboard.writeText) {
			return navigator.clipboard.writeText(text).catch(function () {
				return execCommandCopy(text) ? Promise.resolve() : Promise.reject();
			});
		}
		return execCommandCopy(text) ? Promise.resolve() : Promise.reject();
	}

	function flash(tile) {
		tile.classList.add("emo__tile--flash");
		setTimeout(function () { tile.classList.remove("emo__tile--flash"); }, 220);
	}

	function renderBuilder() {
		builderInput.value = builderChars.join("");
	}

	function handleTileClick(tile) {
		var ch = tile.getAttribute("data-emoji");
		var item = findItem(ch);
		if (!item) return;
		if (item.pic) { openZoom(ch, item.n); return; }
		copyToClipboard(ch).then(function () {
			toast("Copied " + ch);
		}, function () {
			toast("Couldn't copy — press Ctrl/Cmd+C");
		});
		flash(tile);
		builderChars.push(ch);
		renderBuilder();
		pushRecent(ch);
		showPlainHint(item);
	}

	// "this emoji has a plain-text twin" note under the builder
	var symHint = $("emo-symhint");
	function showPlainHint(item) {
		if (!symHint) return;
		var pl = PLAIN[item.c];
		if (!pl && item.note) { symHint.textContent = item.note; symHint.classList.remove("hide"); return; }
		if (!pl) { symHint.classList.add("hide"); return; }
		symHint.innerHTML = 'Need it in plain text (one colour, fits in equations)? ' +
			'<span class="emo__symhint-glyph">' + esc(pl[0]) + '</span> ' +
			'<button type="button" class="emo__btn emo__btn--ghost emo__symhint-copy" data-plain="' + esc(pl[0]) + '">Copy ' + esc(pl[0]) + '</button> ' +
			'<a href="/symbols?q=' + encodeURIComponent(pl[1]) + '">More on the Symbol Copier</a>';
		symHint.classList.remove("hide");
	}

	document.addEventListener("click", function (e) {
		var plainBtn = e.target.closest ? e.target.closest("[data-plain]") : null;
		if (plainBtn) {
			var p = plainBtn.getAttribute("data-plain");
			copyToClipboard(p).then(function () { toast("Copied " + p); }, function () { toast("Couldn't copy — press Ctrl/Cmd+C"); });
			return;
		}
		var expandBtn = e.target.closest ? e.target.closest(".emo__tile-expand") : null;
		if (expandBtn) { openZoom(expandBtn.getAttribute("data-expand"), expandBtn.getAttribute("data-expand-name")); return; }
		var tile = e.target.closest ? e.target.closest(".emo__tile") : null;
		if (tile) handleTileClick(tile);
	});

	/* ---- search + builder wiring ---------------------------------------- */

	searchEl.addEventListener("input", applySearch);
	/* ?q=word opens the page already searching (used by the /edits list-icon picker, 2026-12-12). */
	try {
		var q0 = new URLSearchParams(location.search).get("q");
		if (q0) { searchEl.value = q0.slice(0, 60); applySearch(); }
	} catch (e) {}

	$("emo-builder-copy").addEventListener("click", function () {
		if (!builderInput.value) return;
		copyToClipboard(builderInput.value).then(function () {
			toast("Copied " + builderInput.value);
		}, function () {
			builderInput.select();
			toast("Couldn't copy — press Ctrl/Cmd+C");
		});
	});
	$("emo-builder-clear").addEventListener("click", function () {
		builderChars = [];
		renderBuilder();
		builderInput.focus();
	});

	/* ---- expand to large transparent PNG -------------------------------- */

	var zoom = $("emo-zoom"), zoomImg = $("emo-zoom-img"), zoomTitle = $("emo-zoom-title");
	var zoomSizes = document.querySelectorAll(".emo-zoom__size[data-size]");
	var zoomSizesBox = document.querySelector(".emo-zoom__sizes:not(.emo-zoom__styles-wrap)"), zoomNote = document.getElementById("emo-zoom-note");
	var currentEmoji = "", currentName = "", currentSize = 1024;
	// "art" = Twemoji vector art at any size; "device" = this device's own emoji font, matching the tiles but only ~192px of real detail
	var STYLE_KEY = "mes-emoji-style-v1", DEVICE_PX = 192, currentStyle = "art";
	try { if (localStorage.getItem(STYLE_KEY) === "device") currentStyle = "device"; } catch (e) {}
	var lastFocused = null;

	// Twemoji's own vector artwork -- true SVG, so drawImage()ing it onto a
	// canvas rasterizes fresh at whatever size is requested (unlike the OS's
	// emoji font, which is a *bitmap* font capped around ~160px per glyph;
	// asking fillText() for a bigger font size just upscales that same fixed
	// bitmap, which is why 2048px used to look barely different from 512px).
	// Pinned npm version (not a "@latest" tag) so this doesn't change under
	// us; jsdelivr serves it with long-lived immutable caching.
	var TWEMOJI_SVG_BASE = "https://cdn.jsdelivr.net/npm/@twemoji/svg@15.0.0/";
	var twemojiImageCache = {};

	// Twemoji filenames are the emoji's codepoints (lowercase hex, joined by
	// "-", variation selectors stripped) -- @twemoji/api's own converter
	// handles this, including multi-codepoint sequences (ZWJ joins, skin
	// tone modifiers, flags) correctly. Returns null if that library hasn't
	// loaded (e.g. its CDN request failed), triggering the font fallback.
	function twemojiCodePoint(emoji) {
		try {
			return window.twemoji && window.twemoji.convert && window.twemoji.convert.toCodePoint
				? window.twemoji.convert.toCodePoint(emoji)
				: null;
		} catch (e) {
			return null;
		}
	}

	function loadTwemojiImage(codepoint) {
		if (!twemojiImageCache[codepoint]) {
			twemojiImageCache[codepoint] = new Promise(function (resolve, reject) {
				var img = new Image();
				img.crossOrigin = "anonymous";
				img.onload = function () { resolve(img); };
				img.onerror = reject;
				img.src = TWEMOJI_SVG_BASE + codepoint + ".svg";
			});
		}
		return twemojiImageCache[codepoint];
	}

	// Fallback only: draws the emoji onto an offscreen canvas using the
	// browser's own color-emoji font. Blurry past ~160px (see above), but
	// always available with no network round trip.
	function renderEmojiCanvasFromFont(emoji, size) {
		var canvas = document.createElement("canvas");
		canvas.width = size;
		canvas.height = size;
		var ctx = canvas.getContext("2d");
		ctx.font = Math.round(size * 0.78) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(emoji, size / 2, size / 2 + size * 0.04);
		return canvas;
	}

	// Canvas has no fill rect either way, so the PNG it exports keeps a real
	// alpha-transparent background. Returns a Promise<canvas> since loading
	// the Twemoji SVG is async; falls back to the font-rendered canvas if
	// this emoji has no Twemoji artwork or the fetch fails.
	function renderEmojiCanvas(emoji, size) {
		if (PICS[emoji]) return new Promise(function (res, rej) {
			var img = new Image();
			img.onload = function () { var cv = document.createElement("canvas"); cv.width = cv.height = size; cv.getContext("2d").drawImage(img, 0, 0, size, size); res(cv); };
			img.onerror = rej; img.src = PICS[emoji];
		});
		if (currentStyle === "device") return Promise.resolve(renderEmojiCanvasFromFont(emoji, DEVICE_PX));
		var codepoint = twemojiCodePoint(emoji);
		if (!codepoint) return Promise.resolve(renderEmojiCanvasFromFont(emoji, size));
		return loadTwemojiImage(codepoint).then(
			function (img) {
				var canvas = document.createElement("canvas");
				canvas.width = size;
				canvas.height = size;
				canvas.getContext("2d").drawImage(img, 0, 0, size, size);
				return canvas;
			},
			function () {
				return renderEmojiCanvasFromFont(emoji, size);
			}
		);
	}

	// the preview's on-screen size scales with the chosen export resolution too --
	// otherwise the size buttons only change an invisible property (the canvas
	// pixel dimensions baked into the exported PNG) and clicking them looks like
	// it does nothing at all
	var PREVIEW_EM = { 512: 11, 1024: 15, 2048: 19 };
	var zoomRenderGen = 0;
	function renderZoomPreview() {
		var gen = ++zoomRenderGen;
		var emoji = currentEmoji, size = currentSize;
		zoomImg.classList.add("emo-zoom__img--loading");
		renderEmojiCanvas(emoji, size).then(function (canvas) {
			if (gen !== zoomRenderGen) return; // a newer size/emoji was picked meanwhile
			zoomImg.src = canvas.toDataURL("image/png");
			zoomImg.classList.remove("emo-zoom__img--loading");
		});
		var em = PREVIEW_EM[size] || 15;
		zoomImg.style.width = zoomImg.style.height = currentStyle === "device" ? DEVICE_PX + "px" : em + "em";
		zoomSizesBox.classList.toggle("emo-zoom__sizes--off", currentStyle === "device");
		zoomNote.textContent = currentStyle === "device" ? "Drawn by your device's own emoji font, so it matches the tiles. It is only " + DEVICE_PX + "px of real detail." : "Transparent background, high-resolution artwork — Esc to close";
		[].forEach.call(document.querySelectorAll(".emo-zoom__style"), function (b) { b.classList.toggle("emo-zoom__size--active", b.getAttribute("data-style") === currentStyle); });
	}

	function openZoom(emoji, name) {
		currentEmoji = emoji;
		currentName = name || "";
		zoomTitle.textContent = currentName;
		renderZoomPreview();
		zoom.classList.remove("hide");
		document.body.style.overflow = "hidden";
		lastFocused = document.activeElement;
		$("emo-zoom-close").focus();
	}
	function closeZoom() {
		zoom.classList.add("hide");
		document.body.style.overflow = "";
		if (lastFocused && lastFocused.focus) lastFocused.focus();
	}

	$("emo-zoom-close").addEventListener("click", closeZoom);
	zoom.addEventListener("click", function (e) { if (e.target === zoom) closeZoom(); });
	document.addEventListener("keydown", function (e) {
		if (e.key === "Escape" && !zoom.classList.contains("hide")) closeZoom();
	});

	for (var zi = 0; zi < zoomSizes.length; zi++) {
		zoomSizes[zi].addEventListener("click", function () {
			for (var j = 0; j < zoomSizes.length; j++) zoomSizes[j].classList.remove("emo-zoom__size--active");
			this.classList.add("emo-zoom__size--active");
			currentSize = parseInt(this.getAttribute("data-size"), 10);
			renderZoomPreview();
		});
	}

	[].forEach.call(document.querySelectorAll(".emo-zoom__style"), function (b) {
		b.addEventListener("click", function () {
			currentStyle = this.getAttribute("data-style");
			try { localStorage.setItem(STYLE_KEY, currentStyle); } catch (e) {}
			renderZoomPreview();
		});
	});

	function slugify(name) {
		return (name || "emoji").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "emoji";
	}

	$("emo-zoom-download").addEventListener("click", function () {
		renderEmojiCanvas(currentEmoji, currentSize).then(function (canvas) {
			var a = document.createElement("a");
			a.download = "emoji-" + slugify(currentName) + "-" + canvas.width + ".png";
			a.href = canvas.toDataURL("image/png");
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
		});
	});

	$("emo-zoom-copy").addEventListener("click", function () {
		if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem === "undefined") {
			toast("Copy image isn't supported in this browser — try Download instead");
			return;
		}
		renderEmojiCanvas(currentEmoji, currentSize).then(function (canvas) {
			canvas.toBlob(function (blob) {
				if (!blob) { toast("Couldn't create the image"); return; }
				navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(function () {
					toast("Image copied");
				}, function () {
					toast("Couldn't copy image — try Download instead");
				});
			});
		});
	});

	/* ---- boot -------------------------------------------------------- */

	var toneBox = $("emo-tones");
	if (toneBox) {
		toneBox.innerHTML = TONES.map(function (t, i) {
			return '<button type="button" class="emo__tone" data-tone="' + i + '" title="' + t.name + '" aria-label="Skin tone: ' + t.name + '" aria-pressed="' + (i === tone) + '" style="background:' + t.sw + '"></button>';
		}).join("");
		toneBox.addEventListener("click", function (e) {
			var b = e.target.closest("[data-tone]"); if (!b) return;
			tone = +b.getAttribute("data-tone");
			try { localStorage.setItem(TONE_KEY, String(tone)); } catch (x) {}
			Array.prototype.forEach.call(toneBox.children, function (c, i) { c.setAttribute("aria-pressed", String(i === tone)); });
			renderCategories(); renderRecent(); applySearch();
		});
	}
	renderCategories();
	renderRecent();
	applySearch();
})();
