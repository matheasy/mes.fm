/* MESAvatar: draws the people made on mes.fm/avatar, for any mes.fm page or app. Self-contained: no network, no other file.
   MADE BY tool_apps_src/avatar/make-kit.js from tool_apps_src/avatar/kit/*.js: edit those, never this file.

   MESAvatar.current()                      the chosen avatar on this device, or null (localStorage "mes-avatar:v1")
   MESAvatar.list()                         every saved avatar
   MESAvatar.draw(ctx, avatar, x, y, size, {crop: "full" | "face" | "bust", round: true, bg: true | "#rrggbb", pet: true, rel: true})
                                            fills the square x, y, size, size; synchronous; the context is left as it was
   MESAvatar.encode(avatar) / decode(code)  short share code ("A1..."); decode also takes a whole mes.fm/avatar link; null = not a code
   MESAvatar.useCode(code)                  save a pasted code on this device and make it current() (for the phone apps) */
(function (root) {
"use strict";
/* ---------- options. Every list is APPEND-ONLY: share codes store the position in the list ---------- */
var O = {};
function L(key, s) { O[key] = s.trim().split(/\s*\n\s*/).map(function (r) { var p = r.split("|"); return { id: p[0].trim(), label: (p[1] || "").trim(), kw: (p[2] || "").trim() }; }); }
L("g", "f|Girl|girl woman lady female she\nm|Boy|boy man guy male he");
L("age", "kid|Kid|kid child little toddler young\nteen|Teen|teen teenager\nadult|Adult|adult grown\nold|Old|old elderly grandma grandpa granny grandmother grandfather senior\nbaby|Baby|baby newborn infant");
L("body", "slim|Slim|slim thin skinny\nmid|Medium|\nbroad|Broad|broad strong muscular\ncurvy|Curvy|curvy\nround|Round|round chubby plump\ntall|Tall|tall\npetite|Small|short petite\nathlete|Athletic|athletic sporty fit");
L("pose", "stand|Standing|standing\nwave|Waving|waving wave hello\nhips|Hands on hips|hips\nhold|One arm up|\nstar|Arms up|cheering hooray\nrelax|Relaxed|relaxed\nwalk|Stepping|walking\nboth|Both arms bent|\nleft|Other hand on hip|\nfan|Wide arms|");
L("face", "oval|Oval|oval\nround|Round|round face\nheart|Heart|heart shaped\nsquare|Square|square jaw\nlong|Long|long face\ndiamond|Diamond|diamond\nsoft|Soft|soft face\npointed|Pointed|pointed chin");
L("hair", [
  "bald|Bald|bald no hair hairless shaved head", "buzz|Buzz cut|buzz cut very short", "long|Long straight|long straight", "wavy|Long wavy|long wavy waves", "curly|Long curly|long curly curls", "bob|Bob|bob short straight",
  "wavybob|Wavy bob|wavy bob", "curlybob|Curly bob|curly bob short curly", "pixie|Pixie|pixie short", "pony|High ponytail|ponytail pony tail high ponytail", "lowpony|Low ponytail|low ponytail", "sidepony|Side ponytail|side ponytail",
  "pigtails|Pigtails|pigtails bunches", "curlypig|Curly puffs|puffs afro puffs curly pigtails", "bun|Top bun|bun top bun", "messybun|Messy bun|messy bun", "spacebuns|Space buns|space buns two buns buns", "lowbun|Low bun|low bun", "braids|Two braids|braids two braids plaits pigtail braids", "sidebraid|Side braid|side braid braid plait",
  "boxbraids|Box braids|box braids", "cornrows|Cornrows|cornrows", "locs|Locs|locs dreadlocks dreads", "afro|Afro|afro", "bigafro|Big afro|big afro huge afro", "halfup|Half up|half up half down", "halfbun|Half-up bun|half bun", "crown|Braided crown|braided crown crown braid",
  "short|Short|short hair", "crop|Textured crop|crop textured", "quiff|Quiff|quiff", "slick|Slicked back|slicked back slick", "sidepart|Side part|side part parted", "spiky|Spiky|spiky spikes", "curlytop|Curly top|curly top fade curls", "mohawk|Mohawk|mohawk", "undercut|Undercut|undercut",
  "shaggy|Shaggy|shaggy messy", "bowl|Bowl cut|bowl cut", "manbun|Man bun|man bun", "shoulder|Shoulder length|shoulder length medium", "mullet|Mullet|mullet", "waves|Short waves|short waves 360 waves", "flat|Flat top|flat top", "thinning|Thin on top|balding receding thinning", "ringlets|Ringlets|ringlets",
  "hime|Long with fringe|fringe bangs long bangs", "bubble|Bubble ponytail|bubble ponytail", "fishtail|Long braid|long braid", "surfer|Surfer|surfer", "wisp|Baby tuft|baby hair tuft"].join("\n"));
L("fringe", "auto|As the style|\nnone|No fringe|\nstraight|Straight fringe|straight bangs straight fringe\ncurtain|Curtain fringe|curtain bangs curtain fringe\nside|Swept to one side|side bangs swept\nwispy|Wispy|wispy bangs\nshortf|Short fringe|baby bangs\ncurlyf|Curly fringe|curly bangs\nemo|Over one eye|emo\nspike|Spiky front|");
L("eyes", "almond|Almond|almond\nround|Round|round eyes\nbig|Big|big eyes\ncat|Cat|cat eyes\nsleepy|Sleepy|sleepy tired\nmono|Monolid|monolid asian\nsoft|Gentle|gentle kind\ndown|Droopy|droopy\nsparkle|Sparkly|sparkly sparkling\nnarrow|Narrow|narrow small eyes\nwide|Surprised|surprised\nhooded|Hooded|hooded\nhappy|Smiling shut|smiling eyes closed happy\nclosed|Closed|closed asleep\nwink|Wink|wink winking\nheart|Heart eyes|heart eyes love\nstar|Star eyes|star eyes\nanime|Cartoon|anime cartoon\ndot|Dots|dot eyes\nside|Looking aside|looking sideways\nup|Looking up|looking up\nkitten|Cat pupils|cat pupils vampire\nspiral|Dizzy|dizzy\nold|Wise|wise");
L("lash", "auto|Natural|\nnone|None|\nshort|Short|\nlong|Long|long lashes eyelashes\nwing|Winged|winged\nfull|Full|full lashes mascara\ndoll|Doll|doll lashes\nlower|Top and bottom|\nspiky|Spiky|\nglam|Glam|glam lashes fake lashes");
L("brows", "soft|Soft arch|\nstraight|Straight|straight brows\nthick|Thick|thick eyebrows bushy\nthin|Thin|thin eyebrows\narched|High arch|arched\nround|Rounded|\nbushy|Bushy|bushy eyebrows\nflat|Flat|\nangled|Angled|angled\nraised|One raised|raised eyebrow\nworried|Worried|worried\nangry|Cross|angry\nslit|With a slit|slit eyebrow\nshort|Short|\nnone|None|no eyebrows\nfeather|Feathered|\nuni|Joined|unibrow monobrow\nbold|Bold block|\nspark|Glitter|\nlong|Long|");
L("nose", "small|Small|small nose\nbutton|Button|button nose\nsoft|Soft|\nlong|Long|long nose\nwide|Wide|wide nose\nsnub|Snub|\nstraight|Straight|\nround|Round|round nose big nose\ndot|Dot|\nbridge|Strong|");
L("lips", "natural|Natural|\nsmile|Smile|smile smiling\nbig|Big smile|big smile grin teeth\nfull|Full|full lips\npout|Pout|pout pouting\nkiss|Kiss|kiss kissing\nsmirk|Smirk|smirk\nopen|Laughing|laughing laugh\nthin|Thin|thin lips\nheart|Heart shape|\nwide|Wide|\nsad|Sad|sad\nsurprise|Oh!|surprised\ntongue|Tongue out|tongue out\nbraces|Braces|braces\ngap|Gap in the teeth|gap tooth\nneutral|Neutral|serious neutral\ncat|Cat mouth|cat mouth\nbite|Shy smile|shy\ngum|Bubble gum|bubble gum\nwhistle|Whistle|\nvamp|Little fangs|fangs vampire\ndummy|Dummy|dummy pacifier soother");
L("lipst", "none|Natural|no lipstick\nmatte|Matte|matte lipstick lipstick\ngloss|Gloss|gloss lip gloss\nshine|High shine|shiny\nombre|Ombre|ombre lips\nliner|Lined|lip liner\nglitter|Glitter|glitter lips\ntint|Soft tint|tint lip balm\ntwo|Two colours|two tone lips\nmetal|Metallic|metallic lips\nvelvet|Velvet|velvet\nice|Frosted|frosted\nstain|Berry stain|berry\ncentre|Bright centre|\npearl|Pearl|pearl\nholo|Holographic|holographic\ngalaxy|Galaxy|galaxy lips\nrainbow|Rainbow|rainbow lips\nstripe|Candy stripe|\ngem|With a gem|lip gem\nblack|Dark edge|goth");
L("beard", "none|None|no beard clean shaven\nstubble|Stubble|stubble\nshort|Short beard|beard short beard\nfull|Full beard|full beard big beard\nlong|Long beard|long beard wizard santa\ngoatee|Goatee|goatee\nvandyke|Goatee + moustache|van dyke\nmous|Moustache|moustache mustache\nhandle|Handlebar|handlebar curly moustache\npencil|Pencil moustache|pencil moustache\nchevron|Chevron|thick moustache\nwalrus|Walrus|walrus\nsoul|Soul patch|soul patch\nstrap|Chin strap|chin strap\nsides|Sideburns|sideburns\nchops|Mutton chops|mutton chops\ncircle|Circle beard|circle beard\nbraided|Braided beard|braided beard viking\nforked|Forked beard|forked\ncurly|Curly beard|curly beard\nchin|Chin only|\nboxed|Boxed beard|boxed beard\nfu|Long moustache|fu manchu\npoint|Pointed|pointed beard");
L("shadow", "none|None|\nsoft|Soft|eyeshadow eye shadow makeup make-up\nsmoky|Smoky|smoky\ncut|Cut crease|cut crease\nwingc|Coloured wing|\nliner|Eyeliner|eyeliner\nwing|Winged liner|winged eyeliner cat eye\nglitter|Glitter|glitter eyeshadow\ntwo|Two colours|\nrainbow|Rainbow|rainbow makeup\nshimmer|Shimmer|shimmer\nunder|Under the eye|\nsunset|Sunset|sunset eyes\nocean|Ocean|\ngalaxy|Galaxy|galaxy\npastel|Pastel|pastel\nneon|Neon line|neon\ndots|Dots|\nhalo|Halo|\ngraphic|Graphic line|graphic liner\nfairy|Fairy|fairy\ngems|Little gems|face gems\nbutterfly|Butterfly|butterfly makeup\nstars|Stars|");
L("blush", "auto|Natural|\nnone|None|\nsoft|Soft|blush\nround|Round|\nhigh|High on the cheek|\nsun|Sunkissed|\nheart|Hearts|heart blush\nbold|Bold|\nshine|With highlighter|highlighter\nstripe|Little lines|\nstar|Stars|\nglit|Glitter|");
L("mark", "none|None|\nfreckles|Freckles|freckles\nlight|Light freckles|\nmole|Beauty spot|beauty mark mole\ndimples|Dimples|dimples\nplaster|Plaster|plaster band aid\ntiger|Tiger face paint|tiger face paint\ncat|Cat face paint|cat face paint whiskers\nbutterfly|Butterfly face paint|butterfly face paint\nstars|Star face paint|\nhearts|Heart stickers|\nstripes|Team stripes|war paint team stripes\nclown|Clown nose|clown\ndog|Puppy face paint|puppy face paint\nbunny|Bunny face paint|bunny face paint\nrainbow|Rainbow face paint|rainbow face paint\nvitiligo|Vitiligo|vitiligo\nbirth|Birthmark|birthmark\nscar|Small scar|scar\nflower|Flower face paint|\nbolt|Lightning face paint|\nsnow|Snowflake face paint|\nmask|Face mask (spa)|\npatch|Eye patches (spa)|\nwrinkles|Laugh lines|wrinkles");
L("top", ["base|White vest|vest", "tee|T-shirt|t-shirt tshirt tee shirt", "vneck|V-neck|v-neck", "longtee|Long sleeve|long sleeve", "tank|Tank top|tank top", "crop|Short tee|crop top short tee", "hoodie|Hoodie|hoodie hooded", "sweat|Sweatshirt|sweatshirt", "sweater|Knitted jumper|sweater jumper knitted", "turtle|Polo neck|turtleneck polo neck",
  "shirt|Buttoned shirt|button shirt buttoned shirt", "polo|Polo shirt|polo", "blouse|Blouse|blouse", "puff|Puff sleeves|puff sleeves", "tie|Shirt and tie|tie shirt and tie", "bow|Shirt and bow tie|bow tie", "flannel|Flannel shirt|flannel lumberjack", "raglan|Baseball tee|baseball tee raglan", "ringer|Ringer tee|ringer", "henley|Henley|henley", "peplum|Peplum top|peplum",
  "ruffle|Ruffle top|ruffles ruffle", "off|Wide neck|wide neck off shoulder", "square|Square neck|square neck", "waistcoat|Waistcoat|waistcoat", "sailor|Sailor top|sailor", "sport|Sport top|sport top gym", "swim|Swim shirt|swim", "pyjama|Pyjama top|pyjama pajama", "hawaii|Holiday shirt|hawaiian holiday shirt", "chef|Chef's jacket|chef", "scrub|Doctor's top|doctor nurse scrubs", "ninja|Wrap top|kimono karate wrap", "hero|Superhero|superhero", "space|Space suit top|astronaut space", "tunic|Tunic|tunic", "kurta|Kurta|kurta", "embroid|Embroidered blouse|embroidered", "vest2|Sleeveless hoodie|sleeveless hoodie", "stripeT|Two-tone tee|"].join("\n"));
L("pat", "plain|Plain|plain\nstripe|Stripes|stripes striped stripy\npin|Thin stripes|pinstripe\nvert|Up-down stripes|vertical stripes\ndiag|Diagonal|diagonal\ndots|Dots|dots dotted spots polka\nbigdots|Big dots|big dots\nplaid|Tartan|plaid tartan\ngingham|Gingham|gingham\nhearts|Hearts|hearts\nstars|Stars|stars starry\nflowers|Flowers|flowers floral flowery\ncamo|Camouflage|camo camouflage\ntiedye|Tie-dye|tie-dye tie dye\nfade|Colour fade|fade gradient\nleopard|Leopard|leopard\nzebra|Zebra|zebra\ncow|Cow|cow print\nchecker|Checkerboard|checkerboard checkered\nargyle|Diamonds|argyle\nzigzag|Zigzag|zigzag\nrainbow|Rainbow|rainbow\nsparkle|Sparkles|sparkles sparkly sequins glitter\ncherry|Cherries|cherries\nclouds|Clouds|clouds\nbolts|Lightning|lightning\nsmile|Smileys|smileys\ngalaxy|Galaxy|galaxy\nhalf|Two halves|\nbow|Bows|bows");
L("print", "none|Nothing|\nheart|Heart|heart\nstar|Star|star\nsmiley|Smiley|smiley\ncat|Cat|cat face\nbolt|Lightning|lightning bolt\nrainbow|Rainbow|rainbow\nflower|Flower|flower\nsun|Sun|sun\nmoon|Moon|moon\npear|Pear (brand)|pear apple\nzoomi|Zoomi (brand)|zoomi nike\nlumo|LUMO (brand)|lumo\nkiwi|Kiwi & Co (brand)|kiwi\ntrio|Trio (brand)|trio adidas\nnova|NOVA (brand)|nova\nchampy|Champy (brand)|champy champion\ncrown|Crown|crown\npaw|Paw|paw\nball|Football|football\nbasket|Basketball|basketball\nmusic|Music|music\npizza|Pizza|pizza\nrocket|Rocket|rocket\ndino|Dinosaur|dinosaur dino\npeace|Peace|peace\nicecream|Ice cream|ice cream\nmath|MES|math\nbutterfly|Butterfly|butterfly\nstripe|Chest stripe|\nmount|Mountains|mountains\nfish|Fish|fish\nlove|LOVE|love\nhi|HI!|hi\nnum|Number|number");
L("jacket", "none|None|no jacket\ndenim|Denim jacket|denim jacket jean jacket\nleather|Biker jacket|leather jacket biker\nbomber|Bomber|bomber\nvarsity|College jacket|varsity letterman college jacket\nblazer|Blazer|blazer\nsuit|Suit jacket|suit\ncardigan|Cardigan|cardigan\npuffer|Puffer|puffer\ngilet|Puffer gilet|gilet body warmer\nraincoat|Raincoat|raincoat\ncoat|Long coat|coat long coat\ntrench|Trench coat|trench\nfur|Fluffy coat|fluffy coat faux fur teddy\ntrack|Tracksuit top|tracksuit track jacket\nzip|Zip hoodie|zip hoodie\nwind|Windbreaker|windbreaker\nlab|Lab coat|lab coat scientist\nponcho|Poncho|poncho\nsherpa|Fleece|fleece\nshirtj|Open shirt|open shirt\ncape|Cape|cape\nchefj|Apron|apron\nhiviz|Hi-vis vest|hi-vis high visibility builder\ntux|Tuxedo|tuxedo\nkim|Kimono|kimono\nsequin|Sparkle jacket|sequin jacket");
var CTRY = "Argentina:#75aadb:#ffffff:vert|Australia:#ffcd00:#00843d:|Austria:#ed2939:#ffffff:|Belgium:#c8102e:#fdda25:|Bosnia and Herzegovina:#0f47af:#ffffff:|Brazil:#ffdc02:#009739:|Canada:#d80621:#ffffff:|Cape Verde:#003893:#ffffff:|Colombia:#fcd116:#003893:|Croatia:#e4002b:#ffffff:checker|Curacao:#002b7f:#f9e814:|Czechia:#d7141a:#ffffff:|DR Congo:#0085ca:#f7d618:|Denmark:#c60c30:#ffffff:|Ecuador:#ffd100:#034ea2:|Egypt:#ce1126:#ffffff:|England:#ffffff:#1d2a5b:|France:#1f2f6b:#ffffff:|Germany:#ffffff:#111111:|Ghana:#ffffff:#111111:|Haiti:#00209f:#d21034:|Iran:#ffffff:#239f40:|Iraq:#0a7a3b:#ffffff:|Ireland:#169b62:#ffffff:|Italy:#1c5fb4:#ffffff:|Ivory Coast:#ff8200:#ffffff:|Jamaica:#fed100:#111111:|Japan:#1b2f83:#ffffff:|Jordan:#ffffff:#ce1126:|Mexico:#006847:#ffffff:|Morocco:#c1272d:#006233:|Netherlands:#ff7f00:#ffffff:|New Zealand:#ffffff:#111111:|Nigeria:#008751:#ffffff:|Norway:#ba0c2f:#00205b:|Panama:#da121a:#ffffff:|Paraguay:#d52b1e:#ffffff:vert|Peru:#ffffff:#d91023:diag|Philippines:#0038a8:#ffffff:|Poland:#ffffff:#dc143c:|Portugal:#a4161a:#046a38:|Qatar:#8a1538:#ffffff:|Saudi Arabia:#006c35:#ffffff:|Scotland:#1b2a5c:#ffffff:|Senegal:#ffffff:#00853f:|South Africa:#ffb81c:#007749:|South Korea:#cd2e3a:#111111:|Spain:#c60b1e:#ffc400:|Sweden:#fecc02:#006aa7:|Switzerland:#d52b1e:#ffffff:|Tunisia:#ffffff:#e70013:|Turkey:#ffffff:#e30a17:|Ukraine:#ffd500:#005bbb:|United States:#ffffff:#1f3a7a:pin|Uruguay:#7bafd4:#111111:|Uzbekistan:#0099b5:#ffffff:|Wales:#c8102e:#ffffff:|India:#0b6fd6:#ff9933:|China:#de2910:#ffde00:|Greece:#0d5eaf:#ffffff:|Algeria:#ffffff:#006233:|Cameroon:#007a5e:#fcd116:|Chile:#d52b1e:#ffffff:|Costa Rica:#ce1126:#ffffff:|Serbia:#c6363c:#ffffff:|Iceland:#02529c:#ffffff:|Vietnam:#da251d:#ffff00:|Indonesia:#e30613:#ffffff:|Thailand:#1f2a5c:#ffffff:|Pakistan:#01411c:#ffffff:|Kenya:#bb0000:#ffffff:|Ethiopia:#078930:#fcdd09:|Lebanon:#ed1c24:#ffffff:|Syria:#c8102e:#ffffff:|Hungary:#ce2939:#ffffff:|Romania:#fcd116:#002b7f:";
// sport | team name | main | second | pattern : every club is invented, countries only by their colours (no crests)
var CLUBS = "soc|Rivermoor City|#7ec8e3|#ffffff|;soc|Northgate United|#d62828|#ffffff|;soc|Royal Palma|#ffffff|#c9a227|;soc|Port Azul|#123f8c|#c1121f|vert;soc|Juniper FC|#ffffff|#111111|vert;soc|Red Harbour|#c1121f|#ffffff|;soc|Green Glen|#ffffff|#0b8a4a|stripe;soc|Goldcrest Town|#ffd60a|#111111|;soc|Violet Vale|#5a189a|#ffffff|;soc|Coral Bay|#ff7f6a|#1d3557|half;" +
  "nfl|Ridge City Ramblers|#0b3d91|#ffb612|;nfl|Icefield Bears|#0b2a4a|#e64100|;nfl|Desert Comets|#8a1538|#ffb612|;nfl|Harbor Sharks|#008e97|#fc4c02|;nfl|Thunder Valley Bulls|#7a0019|#ffffff|;nfl|Pine State Foresters|#1b4d2b|#ffd200|;nfl|Night City Owls|#111111|#a5acaf|;nfl|Prairie Mustangs|#5a2d81|#ffc62f|;" +
  "nba|Skyline Hoops|#ce1141|#ffffff|;nba|Bay Waves|#1d428a|#ffc72c|;nba|Lakeside Stars|#fdb927|#552583|;nba|Metro Jumpers|#007a33|#ffffff|;nba|Sunset Flames|#e56020|#1d1160|;nba|Iron City Cranes|#111111|#ffffff|;nba|Cactus Coyotes|#c4ced4|#111111|;nba|Maple Hoopers|#b4002d|#111111|;" +
  "mlb|Old Town Socks|#ffffff|#bd3039|;mlb|Pinstripe Park|#ffffff|#0c2340|pin;mlb|Seaside Gulls|#e8f1f8|#005a9c|;mlb|Orange Grove|#ffffff|#eb6e1f|;mlb|Copper Hill Miners|#d9d9d9|#33006f|;mlb|Moonlight Bats|#12284b|#ffc52f|;mlb|Green Field Hoppers|#ffffff|#115740|;" +
  "nhl|Frostbite Foxes|#ff4c00|#111111|stripe;nhl|Polar Pines|#154734|#ffffff|stripe;nhl|Blue Line Blades|#003e7e|#ffffff|stripe;nhl|Aurora Wolves|#6f263d|#a2aaad|stripe;" +
  "cri|Monsoon Kings|#ffcc00|#1d418c|;cri|Royal Tigers|#d11d26|#111111|;rug|Scrum Valley|#111111|#ffffff|stripe;vol|Beach Spikers|#00a7a0|#ffef60|;hbl|Handball Heroes|#ff006e|#ffffff|diag;ten|Centre Court|#ffffff|#4b9b5e|;cyc|Mountain Leader|#ffdd00|#111111|;cyc|Hill Climber|#ffffff|#e10600|dots;run|Track Star|#00b4d8|#ffffff|diag;esp|Pixel Knights|#3a0ca3|#4cc9f0|diag;mot|Speedway 7|#e10600|#ffffff|diag;kar|Dojo White|#ffffff|#111111|";
var SPORT = { soc: "Football", nfl: "American football", nba: "Basketball", mlb: "Baseball", nhl: "Ice hockey", cri: "Cricket", rug: "Rugby", vol: "Volleyball", hbl: "Handball", ten: "Tennis", cyc: "Cycling", run: "Running", esp: "Gaming", mot: "Racing", kar: "Karate" };
var JER = { none: null };
O.jersey = [{ id: "none", label: "None", kw: "no jersey" }];
CTRY.split("|").forEach(function (r) { var p = r.split(":"), id = "c-" + p[0].toLowerCase().replace(/[^a-z]+/g, "-"); JER[id] = { sport: "soc", name: p[0], c: p[1], c2: p[2], pat: p[3] || "plain", country: 1 }; O.jersey.push({ id: id, label: p[0], kw: p[0].toLowerCase(), group: "Countries" }); });
CLUBS.split(";").forEach(function (r) { var p = r.split("|"), nm = p[1], id = p[0] + "-" + nm.toLowerCase().replace(/[^a-z0-9]+/g, "-"); JER[id] = { sport: p[0], name: nm, c: p[2], c2: p[3], pat: p[4] || "plain" }; O.jersey.push({ id: id, label: nm, kw: nm.toLowerCase(), group: SPORT[p[0]] }); });
L("dress", "none|None|no dress\nsummer|Summer dress|dress summer dress sundress\nskater|Skater dress|skater dress\nmaxi|Long dress|long dress maxi\nprincess|Princess gown|princess gown ball gown\nparty|Party dress|party dress\nshirtd|Shirt dress|shirt dress\nknit|Knitted dress|knitted dress\ndungd|Pinafore|pinafore dungaree dress\nballet|Ballet outfit|ballet ballerina tutu\nevening|Evening gown|evening gown\nhanfu|Hanfu|hanfu\nsari|Sari|sari\nkimono|Kimono|kimono\nkaftan|Kaftan|kaftan\njump|Jumpsuit|jumpsuit\nromper|Playsuit|romper playsuit\ntiered|Tiered dress|tiered\npolo|Tennis dress|tennis dress\nmermaid|Mermaid gown|mermaid\nfairy|Fairy dress|fairy dress\nwedding|Wedding dress|wedding bride\nabaya|Abaya|abaya\nank|Wrap dress|wrap dress\nonesie|Animal onesie|onesie\nspace|Space suit|space suit spacesuit astronaut suit\nsuper|Hero suit|hero suit");
L("bottom", "base|White shorts|\njeans|Jeans|jeans\nskinny|Skinny jeans|skinny jeans\nwide|Wide-leg|wide leg wide-leg\nflare|Flares|flares bell bottoms\nbaggy|Baggy jeans|baggy\nripped|Ripped jeans|ripped jeans\njogger|Joggers|joggers sweatpants\ntrack|Track trousers|track pants tracksuit bottoms\ncargo|Cargo trousers|cargo\nchino|Chinos|chinos trousers pants\nsuit|Suit trousers|suit trousers\nlegging|Leggings|leggings tights\ncapri|Capris|capri\nshorts|Shorts|shorts\ndenimsh|Denim shorts|denim shorts\nsportsh|Sport shorts|sport shorts gym shorts\ncycle|Cycling shorts|cycling shorts bike shorts\nberm|Long shorts|bermuda long shorts\ndung|Dungarees|dungarees overalls\ndungsh|Short dungarees|short overalls\nskirt|Skirt|skirt\npleat|Pleated skirt|pleated skirt\nmidi|Midi skirt|midi skirt\nlongsk|Long skirt|long skirt maxi skirt\ntutu|Tutu|tutu\nkilt|Kilt|kilt\npencil|Pencil skirt|pencil skirt\nsklegg|Skirt + leggings|skirt and leggings\nharem|Harem trousers|harem\npyjama|Pyjama bottoms|pyjama bottoms\npaint|Paint-splash jeans|paint splash\nstar|Star jeans|\ncord|Corduroys|corduroy\nleather|Shiny trousers|leather trousers\nswim|Swim shorts|swim shorts\nsnow|Snow trousers|snow trousers ski\nriding|Riding trousers|riding");
L("shoes", "bare|Barefoot|barefoot no shoes\nsneak|Trainers|sneakers trainers shoes\nhigh|High tops|high tops\ncourt|Court shoes|basketball shoes\nrun|Running shoes|running shoes\nskate|Skate shoes|skate shoes\nplat|Platform trainers|platform\nstrap|Strap trainers|velcro\nslip|Slip-ons|slip-ons\nboot|Ankle boots|boots ankle boots\ntallb|Tall boots|tall boots knee boots\ncombat|Lace-up boots|combat boots\ncowboy|Cowboy boots|cowboy boots\nwelly|Wellies|wellies rain boots\nsnow|Snow boots|snow boots\nfur|Fluffy boots|fluffy boots\nheel|Heels|heels high heels\nblock|Block heels|block heels\nflat|Ballet flats|flats ballet shoes\nmary|Mary Janes|mary janes\nsandal|Sandals|sandals\nflip|Flip-flops|flip flops\nslide|Slides|slides\nclog|Foam clogs|clogs\nslipper|Slippers|slippers\nbunny|Bunny slippers|bunny slippers\nloaf|Loafers|loafers\noxford|Smart shoes|dress shoes smart shoes\nstud|Football boots|cleats football boots\nroller|Roller skates|roller skates\nice|Ice skates|ice skates\nlight|Light-up trainers|light-up\nmocc|Moccasins|moccasins\ngold|Winged sandals|winged");
L("socks", "none|None|\nankle|Ankle|socks\ncrew|Crew|crew socks\nknee|Knee socks|knee socks\nstripe|Striped|striped socks\nlong|Over the knee|over the knee socks\nfrill|Frilly|frilly socks\nwarm|Leg warmers|leg warmers\ntights|Tights|tights\nfish|Patterned tights|\nsport|Football socks|football socks\nodd|Odd socks|odd socks\ndots|Dotted|\nheart|Hearts|");
L("hat", "none|None|no hat\ncap|Cap|cap baseball cap\nback|Backwards cap|backwards cap\nbeanie|Beanie|beanie woolly hat\npom|Bobble hat|bobble hat pom pom\nbucket|Bucket hat|bucket hat\nsun|Sun hat|sun hat straw hat\ncowboy|Cowboy hat|cowboy hat\nberet|Beret|beret\ntop|Top hat|top hat\nfedora|Fedora|fedora\ncrown|Crown|crown king queen\ntiara|Tiara|tiara princess\nflower|Flower crown|flower crown\nhead|Headband|headband\nbow|Hair bow|hair bow bow\nclips|Hair clips|hair clips\nbandana|Bandana|bandana\nhijab|Hijab|hijab headscarf\nturban|Turban|turban\ncatears|Cat ears|cat ears\nbunny|Bunny ears|bunny ears\nmouse|Round ears|mouse ears\nunicorn|Unicorn horn|unicorn\nparty|Party hat|party hat birthday\nsanta|Santa hat|santa hat\nwitch|Witch hat|witch hat wizard hat\npirate|Pirate hat|pirate\nhard|Hard hat|hard hat builder\nhelmet|Bike helmet|bike helmet\nchef|Chef hat|chef hat\ngrad|Graduation cap|graduation\nphones|Headphones|headphones\nvisor|Visor|visor\nhalo|Halo|halo angel\nscrunch|Scrunchie|scrunchie\nspace|Space helmet|space helmet\nearm|Ear muffs|ear muffs\nviking|Viking helmet|viking helmet\ndino|Dino hood|dino hood");
L("glasses", "none|None|no glasses\nround|Round|round glasses glasses\nsquare|Square|square glasses\nrect|Rectangle|rectangular glasses\ncat|Cat-eye|cat-eye glasses\nover|Oversized|big glasses oversized\nhalf|Half rim|half rim\nrimless|Rimless|rimless\nthin|Thin gold|thin glasses\nsun|Sunglasses|sunglasses shades\navi|Aviators|aviators\nway|Bold shades|bold sunglasses\nheart|Hearts|heart glasses\nstar|Stars|star glasses\nflower|Flowers|flower glasses\nsport|Sport shades|sport sunglasses\nvisor|Visor|visor glasses\nshut|Party shutters|shutter\nthreed|3D glasses|3d glasses\ngog|Swim goggles|swim goggles\nski|Ski goggles|ski goggles\nmono|Monocle|monocle\nsafety|Safety glasses|safety goggles\nhex|Six-sided|hexagon glasses\ntiny|Tiny shades|tiny sunglasses\nread|Reading glasses|reading glasses\nmask|Hero mask|hero mask\npatch|Eye patch|eye patch pirate patch\nspark|Sparkly|sparkly glasses");
L("bag", "none|None|no bag\nback|Backpack|backpack rucksack school bag\nmini|Mini backpack|mini backpack\ntote|Tote|tote\nduffel|Sports bag|duffel gym bag sports bag\nhand|Handbag|handbag purse\nclutch|Clutch|clutch\ncross|Crossbody|crossbody\nbelt|Belt bag|bum bag fanny pack belt bag\nshop|Shopping bag|shopping bag\nbucket|Bucket bag|bucket bag\nsatchel|Satchel|satchel messenger\nheart|Heart bag|heart bag\ncat|Cat bag|cat bag\nstar|Star bag|star bag\nlunch|Lunch box|lunch box\nsuit|Suitcase|suitcase\nbrief|Briefcase|briefcase\nlaptop|Laptop bag|laptop bag\nbasket|Basket|basket\nguitar|Guitar case|guitar\nschool|Hard school bag|\nstring|Drawstring bag|drawstring\nfluffy|Fluffy bag|fluffy bag\nclear|See-through bag|\nstrawb|Strawberry bag|strawberry bag\nbaguette|Shoulder bag|shoulder bag");
L("bottle", "none|None|\nsport|Sport bottle|water bottle bottle\nflask|Steel flask|flask\nhandle|Big handled cup|tumbler big cup\nkids|Straw bottle|straw bottle\nglass|Glass bottle|\ncoffee|Coffee cup|coffee\nbubble|Bubble tea|bubble tea boba\njuice|Juice box|juice\nsmooth|Smoothie|smoothie\ncan|Fizzy can|soda can\nmug|Mug|mug tea\nthermos|Thermos|thermos\nshaker|Shaker|shaker protein\nmilk|Milk carton|milk\ncoco|Coconut|coconut\nheart|Heart bottle|\nbaby|Baby bottle|\nlemon|Lemonade jar|lemonade\nhot|Hot chocolate|hot chocolate\nslush|Slush|slush\nbear|Bear bottle|\nspark|Glitter bottle|");
L("neck", "none|None|no necklace\nchain|Fine chain|necklace chain\nheart|Heart pendant|heart necklace\nstar|Star pendant|star necklace\npearl|Pearls|pearls pearl necklace\nchoker|Choker|choker\nbeads|Beads|beads bead necklace\nthick|Thick chain|gold chain thick chain\nlocket|Locket|locket\nmoon|Moon|moon necklace\ncross|Cross|cross necklace\nlayer|Three chains|layered\nname|Letter|letter necklace\nmedal|Medal|medal\nscarf|Scarf|scarf\nlong|Long scarf|\nband|Neckerchief|neckerchief\nlei|Flower garland|lei garland\nwhistle|Whistle|whistle\nlany|Lanyard|lanyard\nkey|Key|key necklace\nshell|Shells|shell necklace\ngem|Big gem|gem necklace\nboa|Feather boa|feather boa\nbell|Collar with bell|");
L("ear", "none|None|\nstud|Studs|earrings studs\nhoop|Hoops|hoops hoop earrings\nbig|Big hoops|big hoops\ndrop|Drops|drop earrings\nheart|Hearts|heart earrings\nstar|Stars|star earrings\npearl|Pearls|pearl earrings\nlong|Long|long earrings\nflower|Flowers|flower earrings\ncuff|Ear cuff|\none|One ear only|one earring\ncherry|Cherries|cherry earrings\nbolt|Lightning|\nmoon|Moons|\nfeather|Feathers|feather earrings\ntassel|Tassels|tassel earrings\nbud|Earbuds|earbuds airpods\nmulti|Many|many earrings\nhear|Hearing aid|hearing aid\ndisco|Disco balls|\nleaf|Leaves|");
L("wrist", "none|None|\nband|Friendship bracelet|friendship bracelet bracelet\nbeads|Beads|bead bracelet\nbangle|Bangle|bangle\nstack|Stack of bangles|bangles\ncharm|Charm bracelet|charm bracelet\nchain|Chain|chain bracelet\npearl|Pearls|pearl bracelet\nloom|Rubber loom|loom bands\nwatch|Watch|watch\nsmart|Smart watch|smart watch smartwatch\ndigital|Digital watch|digital watch\nsweat|Sweatband|sweatband\nleather|Leather strap|leather bracelet\ngold|Gold cuff|gold cuff\nrainbow|Rainbow beads|rainbow bracelet\nletters|Letter beads|\nshell|Shells|shell bracelet\ncors|Flower corsage|corsage\nboth|Beads on both arms|bracelets\nglow|Glow band|glow\nfit|Fitness band|fitness tracker\nsilver|Silver links|\nknot|Knots|");
L("click", "none|None|\nkeycap|Keycap clicker|clicker keycap fidget\nduo|Two keycaps|\ntrio|Three keycaps|\nheart|Heart clicker|heart clicker\npaw|Paw clicker|paw clicker\nbear|Bear clicker|bear clicker\npop|Pop bubbles|pop it popper\nspin|Spinner|fidget spinner spinner\ncube|Fidget cube|fidget cube\nduck|Duck|duck keychain\nstar|Star clicker|\npear|Pear keyring|\npom|Pom-pom|pom pom keychain\nletter|Letter tag|\nkey|Keys|keys\nlight|Mini torch|\nmini|Mini plush|plush keychain\ndonut|Doughnut|donut\nfrog|Frog clicker|frog\nboba|Boba keyring|\nball|Mini ball|\ncheese|Cheese clicker|cheese\ncam|Mini camera|\nbun|Bunny clicker|bunny clicker\nflower|Flower clicker|");
L("extra", "none|None|\nphone|Pear phone|phone iphone pear phone\nballoon|Balloon|balloon\nwings|Fairy wings|fairy wings wings\nangel|Angel wings|angel wings\nbutter|Butterfly wings|butterfly wings\ncape|Hero cape|cape\nwand|Magic wand|wand magic wand\nsword|Toy sword|sword\nshield|Shield|shield\nball|Football|football ball soccer ball\nbasket|Basketball|basketball\nbat|Baseball bat|baseball bat\nracket|Tennis racket|tennis racket\nskate|Skateboard|skateboard\nmic|Microphone|microphone singer\nguitar|Guitar|guitar\nbook|Book|book\nflowers|Flowers|bunch of flowers bouquet\nice|Ice cream|ice cream\nlolly|Lollipop|lollipop\numbrella|Umbrella|umbrella\nteddy|Teddy bear|teddy bear\ntrophy|Trophy|trophy\ncam|Camera|camera\ntablet|Pear tablet|tablet ipad\ngame|Game pad|game controller gamer\npaint|Paint brush|artist paint\nflag|Flag|flag\npizza|Pizza slice|pizza\ncane|Walking stick|walking stick cane\ndevil|Dragon wings|dragon wings\nlaptop|Pear laptop|laptop\nwheel|Wheelchair|wheelchair\ncrutch|Crutches|crutches\npopcorn|Popcorn|popcorn\nkite|Kite|kite\nrattle|Rattle|rattle");
L("pet", "none|None|no pet\ncat|Cat|cat kitten\ndog|Dog|dog puppy\nshep|Shepherd dog|german shepherd shepherd\nsaus|Sausage dog|dachshund sausage dog\npoodle|Poodle|poodle\npug|Pug|pug\nhusky|Husky|husky\nrabbit|Rabbit|rabbit bunny pet\nhamster|Hamster|hamster\nguinea|Guinea pig|guinea pig\nmouse|Mouse|mouse\nparrot|Parrot|parrot\nbudgie|Budgie|budgie bird\nowl|Owl|owl\nchick|Chick|chick chicken\nduck|Duck|duck\npenguin|Penguin|penguin\ntortoise|Tortoise|tortoise turtle\nfrog|Frog|frog\nlizard|Gecko|gecko lizard\nsnake|Snake|snake\nfish|Goldfish|goldfish fish\npony|Pony|pony horse\nunicorn|Unicorn|unicorn pet\nsheep|Lamb|sheep lamb\npig|Piglet|pig piglet\ngoat|Goat|goat\nfox|Fox|fox\npanda|Panda|panda\nbear|Bear cub|bear\nhedge|Hedgehog|hedgehog\ndragon|Dragon|dragon\ndino|Little dinosaur|dinosaur pet\nrobot|Robot dog|robot dog\nslime|Slime|slime\nsiam|Siamese cat|siamese\ntiger|Tiger cub|tiger cub");
L("car", "none|None|no car\nhatch|Hatchback|hatchback small car\nsedan|Saloon|sedan saloon car\nsuv|SUV|suv\nsport|Sports car|sports car\nsuper|Supercar|supercar\nconv|Open-top|convertible cabriolet\npick|Pick-up|pickup pick-up truck\nvan|Van|van\ncamper|Camper van|camper van campervan\nbeetle|Round classic|beetle classic car\nmini|Mini|mini car\nlimo|Limousine|limo limousine\nmonster|Monster truck|monster truck\nracing|Racing car|race car racing car\nbuggy|Dune buggy|buggy\ntaxi|Taxi|taxi\npolice|Police car|police car\nfire|Fire engine|fire engine fire truck\nambul|Ambulance|ambulance\nschool|School bus|school bus bus\nicecream|Ice cream van|ice cream van\nelec|Electric car|electric car\nhot|Hot rod|hot rod\ntractor|Tractor|tractor\nkart|Go-kart|go-kart kart\nmoto|Scooter|scooter motorbike\nbike|Bicycle|bicycle bike\njeep|Off-roader|jeep off-road");
L("bg", "none|None|\ncolour|One colour|\nfade|Fade|\nrays|Rays|\ndots|Dots|\nhearts|Hearts|\nstars|Stars|\nstripes|Stripes|\nsky|Sky|\nsunset|Sunset|\nbeach|Beach|\nspace|Space|\npark|Park|\ncity|City|\nroom|Bedroom|\nstage|Stage|\nsnow|Snow|\nrainbow|Rainbow|\nconfetti|Confetti|\nstadium|Stadium|\nbokeh|Lights|\ncheck|Checkerboard|\nbubbles|Bubbles|\nflowers|Flowers|");
O.gem = "round heart star drop square flower pearl diamond bow butterfly moon smile".split(" ").map(function (s) { return { id: s, label: s.charAt(0).toUpperCase() + s.slice(1) }; });

/* ---------- the avatar: one flat object. Order below is APPEND-ONLY too ---------- */
// [key, option list ("#" = colour, "n" = number 0-99), default]
var F = [["g", "g", "f"], ["age", "age", "adult"], ["body", "body", "mid"], ["pose", "pose", "stand"], ["face", "face", "oval"], ["skin", "#", "#e9ab7e"],
  ["hair", "hair", "long"], ["hairC", "#", "#6b4226"], ["hairC2", "#", "#6b4226"], ["fringe", "fringe", "auto"], ["eyes", "eyes", "almond"], ["eyeC", "#", "#6b4423"], ["lash", "lash", "auto"], ["brows", "brows", "soft"], ["browC", "#", "#4a2f1c"], ["nose", "nose", "small"],
  ["lips", "lips", "natural"], ["lipst", "lipst", "none"], ["lipC", "#", "#d1495b"], ["beard", "beard", "none"], ["beardC", "#", "#4a2f1c"], ["shadow", "shadow", "none"], ["shadowC", "#", "#b57edc"], ["blush", "blush", "auto"], ["blushC", "#", "#f0797a"], ["mark", "mark", "none"],
  ["top", "top", "tee"], ["topC", "#", "#ff8fb1"], ["topC2", "#", "#ffffff"], ["topP", "pat", "plain"], ["print", "print", "none"], ["jacket", "jacket", "none"], ["jackC", "#", "#4f7cac"], ["jackC2", "#", "#ffffff"], ["jersey", "jersey", "none"], ["num", "n", 10],
  ["dress", "dress", "none"], ["dressC", "#", "#b57edc"], ["dressC2", "#", "#ffffff"], ["dressP", "pat", "plain"], ["bottom", "bottom", "jeans"], ["botC", "#", "#4a6fa5"], ["botC2", "#", "#ffffff"], ["botP", "pat", "plain"],
  ["shoes", "shoes", "sneak"], ["shoeC", "#", "#ffffff"], ["shoeC2", "#", "#ff8fb1"], ["socks", "socks", "none"], ["sockC", "#", "#ffffff"], ["hat", "hat", "none"], ["hatC", "#", "#e85d75"], ["hatC2", "#", "#ffffff"],
  ["glasses", "glasses", "none"], ["glasC", "#", "#2b2b33"], ["lensC", "#", "#4a5568"], ["bag", "bag", "none"], ["bagC", "#", "#c9a0ff"], ["bagC2", "#", "#fff3d6"], ["bottle", "bottle", "none"], ["botlC", "#", "#8ecae6"], ["botlC2", "#", "#ffffff"],
  ["neck", "neck", "none"], ["neckC", "#", "#f2c14e"], ["ear", "ear", "none"], ["earC", "#", "#f2c14e"], ["wrist", "wrist", "none"], ["wristC", "#", "#f2c14e"], ["click", "click", "none"], ["clickC", "#", "#ff8fb1"], ["clickC2", "#", "#ffffff"], ["extra", "extra", "none"], ["extraC", "#", "#ff5d8f"],
  ["pet", "pet", "none"], ["petC", "#", "#d9a066"], ["petC2", "#", "#ffffff"], ["car", "car", "none"], ["carC", "#", "#e63946"], ["carC2", "#", "#ffffff"], ["bg", "bg", "fade"], ["bgC", "#", "#e3d1ff"], ["bgC2", "#", "#fff0f6"]];
var FI = {}, IX = {};
F.forEach(function (f, i) { FI[f[0]] = f; f[3] = i; });
Object.keys(O).forEach(function (k) { IX[k] = {}; O[k].forEach(function (o, i) { IX[k][o.id] = i; }); });
var MAXGEMS = 150, NAMELEN = 16, HEX = /^#[0-9a-f]{6}$/i;

/* Nicknames travel to other children: letters, numbers and spaces, no links / phone numbers / handles, no rude words. The same check runs
   on every code that comes in, so a hand-made code cannot carry one either. */
var RUDE = /(f+u+c+k|f+u+k+|sh+[i1]+t|b[i1]+t+c+h|c+u+n+t|d[i1]+c+k|c+o+c+k(?!t|a|er)|p+u+s+s+y|a+s+s+h+o+l|b+a+s+t+a+r+d|w+h+o+r+e|s+l+u+t|p[o0]+r+n|s+e+x|n+[i1]+g+g|f+a+g+g?|r+a+p+[ei]|n+a+z+i|h[i1]tler|k+k+k|p+e+n+[i1]+s|v+a+g+[i1]+n|b[o0]{2}bs?|t[i1]ts|wank|tw[a4]t|retard|arse|damn|piss|crap|k[i1]ll|d[i1]e$|su[i1]c[i1]d|drug|weed|hate)/i;
function cleanName(s) {
  s = String(s == null ? "" : s); try { s = s.normalize("NFKC"); } catch (e) { }
  s = s.replace(/[^\p{L}\p{M}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim(); s = Array.from(s).slice(0, NAMELEN).join("").trim();
  if (!s) return "";
  var flat = s.toLowerCase().replace(/[\s]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/@/g, "a");
  if (RUDE.test(s) || RUDE.test(flat) || /\d{4,}/.test(s.replace(/\s/g, ""))) return "";
  return s;
}
function norm(a) {
  a = a && typeof a === "object" ? a : {}; var o = { v: 1, name: cleanName(a.name) };
  F.forEach(function (f) {
    var v = a[f[0]];
    if (f[1] === "#") o[f[0]] = HEX.test(v) ? String(v).toLowerCase() : f[2];
    else if (f[1] === "n") { v = Math.floor(+v); o[f[0]] = v >= 0 && v <= 99 ? v : f[2]; }
    else o[f[0]] = IX[f[1]][v] != null && Object.prototype.hasOwnProperty.call(IX[f[1]], v) ? v : f[2];
  });
  o.gems = (Array.isArray(a.gems) ? a.gems : []).slice(0, MAXGEMS).map(function (g) { g = g || {}; return { t: IX.gem[g.t] != null ? g.t : "round", c: HEX.test(g.c) ? String(g.c).toLowerCase() : "#ffffff", s: cl(Math.round((+g.s || 6) * 2) / 2, 2, 20), x: cl(Math.round(+g.x || 0), -200, 200), y: cl(Math.round(+g.y || 0), -100, 760) }; });
  return o;
}
function cl(v, a, b) { return v < a ? a : v > b ? b : v; }

/* ---------- share code: "A1" + base64url(bytes) with a check byte; only what differs from the defaults is stored ---------- */
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function b64e(b) { var s = "", i, n; for (i = 0; i < b.length; i += 3) { n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += B64[n >> 18] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : "") + (i + 2 < b.length ? B64[n & 63] : ""); } return s; }
function b64d(s) { var o = [], i, n = 0, k = 0, v; for (i = 0; i < s.length; i++) { v = B64.indexOf(s[i]); if (v < 0) return null; n = n << 6 | v; k += 6; if (k >= 8) { k -= 8; o.push(n >> k & 255); n &= (1 << k) - 1; } } return o; }
function utf8(s) { return Array.from(unescape(encodeURIComponent(s))).map(function (c) { return c.charCodeAt(0); }); }
function utf8d(b) { try { return decodeURIComponent(escape(String.fromCharCode.apply(null, b))); } catch (e) { return ""; } }
function sum(b) { var h = 7; b.forEach(function (x) { h = (h * 31 + x) & 0xffff; }); return h & 255; }
function rgb3(c) { var n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }
function hex3(r, g, b) { return "#" + (1 << 24 | cl(Math.round(r), 0, 255) << 16 | cl(Math.round(g), 0, 255) << 8 | cl(Math.round(b), 0, 255)).toString(16).slice(1); }
function encode(av) {
  var a = norm(av), b = [], nm = utf8(a.name);
  b.push(nm.length); b = b.concat(nm);
  F.forEach(function (f, i) { var v = a[f[0]]; if (v === f[2]) return; b.push(i + 1); if (f[1] === "#") b = b.concat(rgb3(v)); else b.push(f[1] === "n" ? v : IX[f[1]][v]); });
  b.push(0); b.push(a.gems.length);
  a.gems.forEach(function (g) { b.push(IX.gem[g.t], g.s * 2); b = b.concat(rgb3(g.c)); b.push(g.x + 200 >> 8, g.x + 200 & 255, g.y + 100 >> 8, g.y + 100 & 255); });
  b.push(sum(b));
  return "A1" + b64e(b);
}
function decode(code) {
  var m = /(?:^|[#&?=\/\s])A1([\w-]{4,2400})(?=$|[&\s#])/.exec(String(code == null ? "" : code).trim()); if (!m) return null;
  var b = b64d(m[1]); if (!b || b.length < 4) return null;
  if (sum(b.slice(0, -1)) !== b[b.length - 1]) return null;
  var p = 0, a = {}, n = b[p++]; a.name = utf8d(b.slice(p, p + n)); p += n;
  while (p < b.length - 1) {
    var i = b[p++]; if (!i) break; var f = F[i - 1]; if (!f) return null;      // made by a newer version
    if (f[1] === "#") { a[f[0]] = hex3(b[p], b[p + 1], b[p + 2]); p += 3; } else if (f[1] === "n") a[f[0]] = b[p++]; else { var o = O[f[1]][b[p++]]; if (o) a[f[0]] = o.id; }
  }
  n = b[p++] || 0; a.gems = [];
  for (; n > 0 && p + 9 <= b.length - 1; n--) { a.gems.push({ t: (O.gem[b[p]] || O.gem[0]).id, s: b[p + 1] / 2, c: hex3(b[p + 2], b[p + 3], b[p + 4]), x: (b[p + 5] << 8 | b[p + 6]) - 200, y: (b[p + 7] << 8 | b[p + 8]) - 100 }); p += 9; }
  return norm(a);
}

/* ---------- the saved people (localStorage mes-avatar:v1 = {cur, list: [{id, t, av}]}) ---------- */
var KEY = "mes-avatar:v1";
function store() { try { var j = JSON.parse(root.localStorage.getItem(KEY)); if (j && Array.isArray(j.list)) return j; } catch (e) { } return { cur: "", list: [] }; }
function put(s) { try { root.localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
function current() { var s = store(), it = s.list.filter(function (x) { return x && x.id === s.cur; })[0] || s.list[0]; return it && it.av ? norm(it.av) : null; }
function list() { return store().list.filter(function (x) { return x && x.av; }).map(function (x) { return norm(x.av); }); }
// for the other games and apps: take a pasted code, keep it as the chosen avatar. Returns the avatar or null
function useCode(code) { var a = decode(code); if (!a) return null; var s = store(), id = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); s.list.unshift({ id: id, t: Date.now(), av: a }); s.cur = id; put(s); return a; }

/* ---------- drawing helpers. Doll units: x 0 = middle, y 0 = top of the head, 178 = chin, ~715 = soles (adult) ---------- */
var C = null, LW0 = 1.5, LW = LW0, SCALE = 1;      // the canvas context in use, outline width
function mix(a, b, t) { var p = rgb3(a), q = rgb3(b); return hex3(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); }
function dk(c, t) { return mix(c, "#3b1626", t == null ? .22 : t); }
function lt(c, t) { return mix(c, "#ffffff", t == null ? .25 : t); }
function al(c, a) { var p = rgb3(c); return "rgba(" + p[0] + "," + p[1] + "," + p[2] + "," + a + ")"; }
function lum(c) { var p = rgb3(c); return (p[0] * .299 + p[1] * .587 + p[2] * .114) / 255; }
function small(a) { return a.age === "kid" || a.age === "baby"; }
function ln(c) { return mix(mix(c, "#5a2a12", .3), "#2a0f1c", .3); }                       // outline colour that suits a fill
function edge(c) { return al(mix(ln(c), shd(c, .5), .55), SOLID ? .34 : .5); }      // the soft edge of a shape: a hint of shade, not an ink line (ink made people look like paper)
function rnd(seed) { var s = seed * 9301 + 49297; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
var PARSED = {}, PN = 0;
function parse(d) {
  var c = PARSED[d]; if (c) return c;
  var t = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [], o = [], i = 0, n = { M: 2, L: 2, C: 6, Q: 4, Z: 0, E: 4, R: 5 }, k;
  while (i < t.length) { k = t[i++]; if (n[k] == null) throw new Error("path " + d.slice(0, 60)); do { var a = [k]; for (var j = 0; j < n[k]; j++) a.push(+t[i++]); o.push(a); } while (n[k] && i < t.length && !/[A-Za-z]/.test(t[i])); }
  if (++PN > 4000) { PARSED = {}; PN = 0; }
  return (PARSED[d] = o);
}
// M L C Q Z as in SVG (absolute), E cx cy rx ry = ellipse, R x y w h r = rounded box
function tr(d) {
  parse(d).forEach(function (a) {
    switch (a[0]) {
      case "M": C.moveTo(a[1], a[2]); break; case "L": C.lineTo(a[1], a[2]); break; case "Z": C.closePath(); break;
      case "C": C.bezierCurveTo(a[1], a[2], a[3], a[4], a[5], a[6]); break; case "Q": C.quadraticCurveTo(a[1], a[2], a[3], a[4]); break;
      case "E": C.moveTo(a[1] + a[3], a[2]); C.ellipse(a[1], a[2], Math.max(.01, a[3]), Math.max(.01, a[4]), 0, 0, 6.2832); break;
      case "R": var x = a[1], y = a[2], w = a[3], h = a[4], r = Math.min(a[5], w / 2, h / 2); C.moveTo(x + r, y); C.lineTo(x + w - r, y); C.quadraticCurveTo(x + w, y, x + w, y + r); C.lineTo(x + w, y + h - r); C.quadraticCurveTo(x + w, y + h, x + w - r, y + h); C.lineTo(x + r, y + h); C.quadraticCurveTo(x, y + h, x, y + h - r); C.lineTo(x, y + r); C.quadraticCurveTo(x, y, x + r, y); C.closePath(); break;
    }
  });
}
function mir(d) {      // the same path on the other side
  return parse(d).map(function (a) { if (a[0] === "Z") return "Z"; if (a[0] === "E") return "E" + [-a[1], a[2], a[3], a[4]].join(" "); if (a[0] === "R") return "R" + [-a[1] - a[3], a[2], a[3], a[4], a[5]].join(" "); return a[0] + a.slice(1).map(function (v, i) { return i % 2 ? v : -v; }).join(" "); }).join("");
}
function P(d) { C.beginPath(); tr(d); }
function fill(d, c) { P(d); C.fillStyle = c; C.fill(); }
function line(d, c, w, cap) { P(d); C.strokeStyle = c; C.lineWidth = w || LW; C.lineCap = cap || "round"; C.lineJoin = "round"; C.stroke(); }
function clip(d, fn) { C.save(); P(d); C.clip(); fn(); C.restore(); }
function at(x, y, r, s, fn) { C.save(); C.translate(x, y); if (r) C.rotate(r); if (s != null && s !== 1) { if (s.length) C.scale(s[0], s[1]); else C.scale(s, s); } fn(); C.restore(); }
function both(fn) { fn(1); C.save(); C.scale(-1, 1); fn(-1); C.restore(); }
function hg(x0, x1, c, d) { var g = C.createLinearGradient(x0, 0, x1, 0); d = d || .2; g.addColorStop(0, shd(c, d * .8)); g.addColorStop(.16, c); g.addColorStop(.36, lt(c, .05 + .13 * (1 - lum(c)) + d * .3)); g.addColorStop(.6, c); g.addColorStop(1, shd(c, .1 + d * 1.35)); return g; }      // a round thing lit from the left
function vg(y0, y1, a, b) { var g = C.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
function rg(x, y, r, a, b, r0) { var g = C.createRadialGradient(x, y, r0 || 0, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
/* The rounded, lit look (2026-12-24): every shape gets a band of light on its upper left and shade on its lower right, both soft, so it
   reads as a solid thing instead of a flat sticker. The light is the blurred shadow of the area AROUND the shape falling into it, so it
   follows any outline. The light always comes from the upper left, also in mirrored parts. Shapes smaller than a few pixels skip it. */
var BOX = {}, BN = 0;
function bounds(d) {
  var b = BOX[d]; if (b) return b; b = [1e9, 1e9, -1e9, -1e9]; function g(x, y) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  parse(d).forEach(function (a) { if (a[0] === "E") g(a[1] - a[3], a[2] - a[4]), g(a[1] + a[3], a[2] + a[4]); else if (a[0] === "R") g(a[1], a[2]), g(a[1] + a[3], a[2] + a[4]); else for (var i = 1; i < a.length; i += 2) g(a[i], a[i + 1]); });
  if (++BN > 4000) { BOX = {}; BN = 0; } return (BOX[d] = b);
}
function shd(c, t) { var p = rgb3(c), g = lum(c) * 255 * .12; t = 1 - t; return mix(hex3(Math.max(0, p[0] * 1.12 - g) * t, Math.max(0, p[1] * 1.12 - g) * t, Math.max(0, p[2] * 1.12 - g) * t), "#4a1a5c", .1); }      // a shade that keeps its colour (skin, pink and yellow do not go grey)
var SCR = [], RIMS = [[.5, .56, .8], [-.55, -.5, 1.9], [0, 0, .55]];
// kept in plain memory (willReadFrequently): on the graphics chip the Android emulator's WebView 149 did not wipe a used sheet, so a boy got the pigtails of the girl drawn before him
function scratch(i, w, h) { var c = SCR[i]; if (!c) { c = SCR[i] = document.createElement("canvas"); } if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } var x = c.getContext("2d", { willReadFrequently: true }); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, w + 1, h + 1); return x; }
// ds = one path, or several that count as one body
function puff(ds, c, k) {
  if (!C.getTransform || typeof document === "undefined") return; if (typeof ds === "string") ds = [ds]; k = (k || 1) * (SOLID ? .55 : 1); var T = C.getTransform(), S = T ? Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)) : 0, b = [1e9, 1e9, -1e9, -1e9], sm = 1e9, L = lum(c), i;
  ds.forEach(function (d) { var q = bounds(d); b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])]; sm = Math.min(sm, Math.max(q[2] - q[0], 0), Math.max(q[3] - q[1], 0)); }); if (ds.length > 1) sm = Math.max(sm, Math.min(b[2] - b[0], b[3] - b[1]) * .4);
  var q = Math.max(2, Math.min(24, sm * .3)) * S; if (!(q >= 1.6)) return;
  // the part of the canvas it covers, in device pixels
  var xs = [], ys = []; [[0, 1], [2, 1], [0, 3], [2, 3]].forEach(function (p) { xs.push(b[p[0]] * T.a + b[p[1]] * T.c + T.e); ys.push(b[p[0]] * T.b + b[p[1]] * T.d + T.f); });
  var cw = C.canvas ? C.canvas.width : 4096, ch = C.canvas ? C.canvas.height : 4096, x0 = Math.floor(Math.max(-q * 3, Math.min.apply(0, xs))) - 2, y0 = Math.floor(Math.max(-q * 3, Math.min.apply(0, ys))) - 2, w = Math.ceil(Math.min(cw + q * 3, Math.max.apply(0, xs))) + 3 - x0, h = Math.ceil(Math.min(ch + q * 3, Math.max.apply(0, ys))) + 3 - y0; if (w < 4 || h < 4 || w > 5000 || h > 5000) return;
  // big shapes: the soft light is worked out at half size (four times less work, no difference to see: the outline covers the edge)
  var z = q > 9 ? .5 : 1, w1 = w, h1 = h; if (z < 1) { q *= z; w = Math.ceil(w * z); h = Math.ceil(h * z); }
  var m = Math.ceil(q * 3) + 2, W = w + 2 * m, H = h + 2 * m, A0 = scratch(0, W, H), A1 = scratch(1, W, H), keep = C, col = [al(lt(c, .55), (L > .85 ? .8 : .3 + .3 * L) * k), al(shd(c, .46), (L > .8 ? .36 : .62) * k), al(shd(c, .55), .26 * k)];
  // A0 = everything that is not the shape; A1 = its three blurred shadows, cut to the shape
  A0.fillStyle = "#000"; A0.fillRect(0, 0, W, H); A0.globalCompositeOperation = "destination-out"; A0.setTransform(T.a * z, T.b * z, T.c * z, T.d * z, (T.e - x0) * z + m, (T.f - y0) * z + m); C = A0; for (i = 0; i < ds.length; i++) { P(ds[i]); C.fill(); } C = keep;
  A1.save(); for (i = 0; i < (q / z < 6 ? 2 : 3); i++) { A1.shadowColor = col[i]; A1.shadowOffsetX = RIMS[i][0] * q + 9000; A1.shadowOffsetY = RIMS[i][1] * q; A1.shadowBlur = RIMS[i][2] * q; A1.drawImage(A0.canvas, 0, 0, W, H, -9000, 0, W, H); } A1.restore();
  A1.globalCompositeOperation = "destination-out"; A1.drawImage(A0.canvas, 0, 0, W, H, 0, 0, W, H);
  C.save(); C.setTransform(1, 0, 0, 1, 0, 0); C.drawImage(A1.canvas, m, m, w1 * z, h1 * z, x0, y0, w1, h1); C.restore();
}
/* A whole figure is drawn on its own see-through sheet first. That is what lets one part throw a soft shadow on the parts under it without
   any shadow falling on the background (cast), and one light run over everything at the end. b = [left, top, right, bottom] in doll units. */
var LAYER = 0;
function layer(b, fn) {
  if (LAYER || typeof document === "undefined" || !C.getTransform) return fn(); var T = C.getTransform(); if (!T || T.b || T.c) return fn();
  var cw = C.canvas ? C.canvas.width : 4096, ch = C.canvas ? C.canvas.height : 4096, xa = Math.min(b[0] * T.a, b[2] * T.a) + T.e, xb = Math.max(b[0] * T.a, b[2] * T.a) + T.e, x0 = Math.floor(Math.max(0, xa)), y0 = Math.floor(Math.max(0, b[1] * T.d + T.f)), w = Math.ceil(Math.min(cw, xb)) - x0, h = Math.ceil(Math.min(ch, b[3] * T.d + T.f)) - y0, keep = C; if (w < 1 || h < 1) return;
  var X = scratch(2, w, h); X.save(); X.setTransform(T.a, 0, 0, T.d, T.e - x0, T.f - y0); C = X; LAYER = 1;
  try { fn(); C.globalCompositeOperation = "source-atop"; var g = C.createLinearGradient(b[0] * .35, b[1] * .4, b[2] * .5, b[3]); g.addColorStop(0, "rgba(255,248,230,.05)"); g.addColorStop(.42, "rgba(255,248,230,0)"); g.addColorStop(.62, "rgba(48,18,80,0)"); g.addColorStop(1, "rgba(48,18,80,.17)"); C.fillStyle = g; C.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); }
  finally { X.restore(); C = keep; LAYER = 0; }
  C.save(); C.setTransform(1, 0, 0, 1, 0, 0); C.drawImage(X.canvas, 0, 0, w, h, x0, y0, w, h); C.restore();
}
function cast(ds) {
  if (!LAYER) return; var T = C.getTransform(), S = Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)); if (S < .22) return; var i, b, z = 0; for (i = 0; i < ds.length; i++) { b = bounds(ds[i]); z = Math.max(z, Math.min(b[2] - b[0], b[3] - b[1])); } if (z < 14) return; z = Math.min(1, z / 40);
  C.save(); C.globalCompositeOperation = "source-atop"; C.shadowColor = "rgba(44,14,58,.5)"; C.shadowOffsetX = 2.4 * z * S; C.shadowOffsetY = 5.5 * z * S; C.shadowBlur = 11 * z * S; C.fillStyle = "#2c0e3a"; for (i = 0; i < ds.length; i++) { P(ds[i]); C.fill(); } C.restore();
}
// a soft pool of light or shade; and the shade one thing casts on the thing below it (call inside a clip of the lower thing)
function glow(x, y, rx, ry, col, a) { C.save(); C.translate(x, y); C.scale(rx, ry); C.fillStyle = rg(0, 0, 1, al(col, a), al(col, 0)); C.beginPath(); C.arc(0, 0, 1, 0, 6.3); C.fill(); C.restore(); }
// one shape: fill, soft shading inside, outline
function sh(d, c, o) {
  o = o || {}; if (o.p !== 0) cast([d]); P(d); C.fillStyle = o.g || c; C.fill();
  if (o.in) clip(d, o.in);
  if (o.p !== 0) puff(d, c, o.p);
  if (o.o !== 0) line(d, o.o || edge(c), (o.w || LW) * (o.o ? 1 : .72));
}
// several shapes that become one silhouette (no lines where they overlap)
function uni(ds, c, o) {
  o = o || {}; var i; if (o.p !== 0) cast(ds);
  if (o.o !== 0) for (i = 0; i < ds.length; i++) line(ds[i], o.o || edge(c), (o.w || LW) * 1.7);
  for (i = 0; i < ds.length; i++) { P(ds[i]); C.fillStyle = o.gs && o.gs[i] || o.g || c; C.fill(); if (o.seq) { if (o.in) clip(ds[i], one); puff(ds[i], c, o.p); } }
  if (o.in && !o.seq) for (i = 0; i < ds.length; i++) clip(ds[i], one);
  if (o.p !== 0 && !o.seq) puff(ds, c, o.p);
  function one() { o.in(i); }
}
/* a limb: smooth tube through points with a half-width at each, from t0 to t1 (0-1). Returns {d, end:{x,y,a,w}} */
function limb(ps, ws, t0, t1, ex, o) {
  o = o || {}; var n = ps.length - 1, N = 18, l = [], r = [], i, k, e, q;
  function cr(a, b, c, d, t) { return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }
  function pt(t) { t = cl(t, 0, 1) * n; var j = Math.min(n - 1, Math.floor(t)), f = t - j, g = function (m) { return ps[cl(m, 0, n)]; }, w = function (m) { return ws[cl(m, 0, n)]; }; return [cr(g(j - 1)[0], g(j)[0], g(j + 1)[0], g(j + 2)[0], f), cr(g(j - 1)[1], g(j)[1], g(j + 1)[1], g(j + 2)[1], f), cr(w(j - 1), w(j), w(j + 1), w(j + 2), f)]; }
  for (i = 0; i <= N; i++) {
    k = t0 + (t1 - t0) * i / N; q = pt(k); e = typeof ex === "function" ? ex(i / N) : ex || 0;
    var a = pt(Math.max(0, k - .01)), b = pt(Math.min(1, k + .01)), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, w = q[2] + e;
    l.push([q[0] - dy / m * w, q[1] + dx / m * w]); r.push([q[0] + dy / m * w, q[1] - dx / m * w]);
    if (i === N) var end = { x: q[0], y: q[1], a: Math.atan2(dy, dx), w: w };
    if (!i) var st = { x: q[0], y: q[1], a: Math.atan2(dy, dx), w: w };
  }
  var f2 = function (v) { return Math.round(v * 10) / 10; }, pth = function (z) { return z.slice(1).map(function (v) { return "L" + f2(v[0]) + " " + f2(v[1]); }).join(""); };
  var R2 = r.slice().reverse(), cap = "", cap0 = "";
  if (o.cap0 !== 0) cap0 = "Q" + f2(st.x - Math.cos(st.a) * st.w * 1.5) + " " + f2(st.y - Math.sin(st.a) * st.w * 1.5) + " " + f2(l[0][0]) + " " + f2(l[0][1]);
  if (o.cap) cap = "Q" + f2(end.x + Math.cos(end.a) * end.w * o.cap) + " " + f2(end.y + Math.sin(end.a) * end.w * o.cap) + " " + f2(R2[0][0]) + " " + f2(R2[0][1]);
  else if (o.cup) cap = "Q" + f2(end.x + Math.cos(end.a) * o.cup) + " " + f2(end.y + Math.sin(end.a) * o.cup) + " " + f2(R2[0][0]) + " " + f2(R2[0][1]);
  return { d: "M" + f2(l[0][0]) + " " + f2(l[0][1]) + pth(l) + (cap || "L" + f2(R2[0][0]) + " " + f2(R2[0][1])) + pth(R2) + cap0 + "Z", end: end, st: st, l: l, r: r };
}
// right half given as [x0, y0, [c1x,c1y,c2x,c2y,x,y], ...] from the top middle to the bottom middle -> the whole outline
function sym(x0, y0, s) {
  var d = "M" + x0 + " " + y0, p = [[x0, y0]], i;
  s.forEach(function (q) { d += "C" + q.join(" "); p.push([q[4], q[5]]); });
  if (Math.abs(p[p.length - 1][0]) > .1) d += "L" + -p[p.length - 1][0] + " " + p[p.length - 1][1];
  for (i = s.length - 1; i >= 0; i--) d += "C" + [-s[i][2], s[i][3], -s[i][0], s[i][1], -p[i][0], p[i][1]].join(" ");
  return d + "Z";
}
function starD(x, y, r, n, k) { var d = "", i, a, q; n = n || 5; for (i = 0; i < n * 2; i++) { a = -Math.PI / 2 + i * Math.PI / n; q = i % 2 ? r * (k || .46) : r; d += (i ? "L" : "M") + (x + Math.cos(a) * q).toFixed(2) + " " + (y + Math.sin(a) * q).toFixed(2); } return d + "Z"; }
function heartD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } return "M" + f(0, .95) + "C" + f(-1.5, -.1) + " " + f(-.85, -1.15) + " " + f(0, -.4) + "C" + f(.85, -1.15) + " " + f(1.5, -.1) + " " + f(0, .95) + "Z"; }
function flower(x, y, r, c, m) { for (var i = 0; i < 5; i++) { var a = i * 1.2566 - 1.57; fill("E" + (x + Math.cos(a) * r * .55).toFixed(2) + " " + (y + Math.sin(a) * r * .55).toFixed(2) + " " + (r * .48).toFixed(2) + " " + (r * .48).toFixed(2), c); } fill("E" + x + " " + y + " " + r * .33 + " " + r * .33, m || "#ffd75e"); }
function boltD(x, y, r) { return [[.2, -1], [-.6, .15], [-.05, .15], [-.25, 1], [.6, -.25], [.05, -.25]].map(function (p, i) { return (i ? "L" : "M") + (x + p[0] * r).toFixed(2) + " " + (y + p[1] * r).toFixed(2); }).join("") + "Z"; }
function moonD(x, y, r) { return "M" + (x + r * .35) + " " + (y - r * .95) + "C" + [x - r * 1.35, y - r * .9, x - r * 1.35, y + r * .9, x + r * .35, y + r * .95].join(" ") + "C" + [x - r * .45, y + r * .45, x - r * .45, y - r * .45, x + r * .35, y - r * .95].join(" ") + "Z"; }
function dropD(x, y, r) { return "M" + x + " " + (y - r) + "C" + [x + r * .3, y - r * .4, x + r * .75, y, x + r * .7, y + r * .35].join(" ") + "C" + [x + r * .6, y + r * 1.15, x - r * .6, y + r * 1.15, x - r * .7, y + r * .35].join(" ") + "C" + [x - r * .75, y, x - r * .3, y - r * .4, x, y - r].join(" ") + "Z"; }
function pearD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } return "M" + f(0, -.75) + "C" + f(.45, -.8) + " " + f(.38, -.25) + " " + f(.6, .05) + "C" + f(1, .6) + " " + f(.5, 1.05) + " " + f(0, 1) + "C" + f(-.5, 1.05) + " " + f(-1, .6) + " " + f(-.6, .05) + "C" + f(-.38, -.25) + " " + f(-.45, -.8) + " " + f(0, -.75) + "Z"; }
function flyD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } var h = "M" + f(0, .1) + "C" + f(.3, -1) + " " + f(1.2, -.95) + " " + f(1, -.2) + "C" + f(.95, .1) + " " + f(.6, .15) + " " + f(.45, .15) + "C" + f(.95, .3) + " " + f(.75, 1) + " " + f(.4, .85) + "C" + f(.15, .75) + " " + f(.05, .4) + " " + f(0, .1) + "Z"; return h + "M" + f(0, .1) + "C" + f(-.3, -1) + " " + f(-1.2, -.95) + " " + f(-1, -.2) + "C" + f(-.95, .1) + " " + f(-.6, .15) + " " + f(-.45, .15) + "C" + f(-.95, .3) + " " + f(-.75, 1) + " " + f(-.4, .85) + "C" + f(-.15, .75) + " " + f(-.05, .4) + " " + f(0, .1) + "Z"; }
function txt(s, x, y, px, c, o) { o = o || {}; C.save(); C.font = (o.w || "900") + " " + px + "px " + (o.f || "'Arial Rounded MT Bold','Baloo 2',Nunito,Arial,sans-serif"); C.textAlign = "center"; C.textBaseline = "middle"; if (o.max) { var m = C.measureText(s).width; if (m > o.max) { C.translate(x, y); C.scale(o.max / m, 1); C.translate(-x, -y); } } if (o.o) { C.strokeStyle = o.o; C.lineWidth = o.lw || px * .16; C.lineJoin = "round"; C.strokeText(s, x, y); } C.fillStyle = c; C.fillText(s, x, y); C.restore(); }
function blob(x, y, r, n, seed, k) { var q = rnd(seed), d = "", p = [], i; for (i = 0; i < n; i++) { var a = i / n * 6.2832, z = r * (1 - (k || .35) * q()); p.push([x + Math.cos(a) * z, y + Math.sin(a) * z]); } for (i = 0; i < n; i++) { var b = p[(i + 1) % n], mx = (p[i][0] + b[0]) / 2, my = (p[i][1] + b[1]) / 2; if (!i) { var z0 = p[n - 1]; d = "M" + ((z0[0] + p[0][0]) / 2).toFixed(1) + " " + ((z0[1] + p[0][1]) / 2).toFixed(1); } d += "Q" + p[i][0].toFixed(1) + " " + p[i][1].toFixed(1) + " " + mx.toFixed(1) + " " + my.toFixed(1); } return d + "Z"; }

/* ---------- cloth patterns: painted inside the current clip, over x -130..130, y y0..y1 ---------- */
var RB = ["#ff5d5d", "#ffa94d", "#ffe066", "#69db7c", "#4dabf7", "#b197fc"];
function pat(id, c, c2, y0, y1) {
  var x, y, i, r = rnd(5); y0 = y0 == null ? 180 : y0; y1 = y1 == null ? 700 : y1;
  function grid(st, fn, off) { var n = 0; for (y = y0 - st; y < y1 + st; y += st * .86) { n++; for (x = -132 + (n % 2 ? st / 2 : 0); x < 134; x += st) fn(x, y, n); } }
  function bars(st, w, a, col) { C.save(); C.strokeStyle = col || c2; C.lineWidth = w; C.lineCap = "butt"; C.beginPath(); for (x = -500; x < 500; x += st) { if (a === "h") { C.moveTo(-160, x + 400); C.lineTo(160, x + 400); } else if (a === "v") { C.moveTo(x + 3, y0 - 10); C.lineTo(x + 3, y1 + 10); } else { C.moveTo(x - 300, y0 - 10); C.lineTo(x - 300 + (y1 - y0 + 20), y1 + 10); } } C.stroke(); C.restore(); }
  switch (id) {
    case "stripe": bars(22, 10, "h"); break; case "pin": bars(9, 1.6, "v"); break; case "vert": bars(24, 12, "v"); break; case "diag": bars(34, 13, "d"); break;
    case "dots": grid(15, function (a, b) { fill("E" + a + " " + b + " 3 3", c2); }); break; case "bigdots": grid(30, function (a, b) { fill("E" + a + " " + b + " 8.5 8.5", c2); }); break;
    case "plaid": C.globalAlpha *= .55; bars(30, 11, "v"); bars(30, 11, "h"); C.globalAlpha /= .55; bars(30, 1.6, "v", dk(c, .5)); bars(30, 1.6, "h", dk(c, .5)); break;
    case "gingham": C.globalAlpha *= .5; bars(16, 8, "v"); bars(16, 8, "h"); C.globalAlpha /= .5; break;
    case "hearts": grid(24, function (a, b) { fill(heartD(a, b, 6), c2); }); break; case "stars": grid(24, function (a, b) { fill(starD(a, b, 7), c2); }); break;
    case "flowers": grid(28, function (a, b) { flower(a, b, 8, c2, lum(c2) > .8 ? "#ffcf4a" : "#fff"); }); break;
    case "camo": for (i = 0; i < 90; i++) fill(blob(r() * 270 - 135, y0 + r() * (y1 - y0), 16 + r() * 12, 7, i + 3, .5), [c2, dk(c, .3), dk(c, .55)][i % 3]); break;
    case "tiedye": C.save(); for (i = 13; i > 0; i--) { C.fillStyle = al(RB[i % 6], .85); C.beginPath(); C.ellipse(0, (y0 + y1) / 2 - 20, i * 17, i * 17, 0, 0, 6.3); C.fill(); } C.restore(); break;
    case "fade": C.fillStyle = vg(y0 + 10, y1 - 10, c, c2); C.fillRect(-200, y0 - 20, 400, y1 - y0 + 40); break;
    case "leopard": for (i = 0; i < 110; i++) { x = r() * 270 - 135; y = y0 + r() * (y1 - y0); line("M" + (x - 4) + " " + y + "Q" + (x - 3) + " " + (y - 6) + " " + (x + 3) + " " + (y - 4), dk(c, .75), 2.6); line("M" + (x + 4) + " " + (y + 1) + "Q" + (x + 2) + " " + (y + 5) + " " + (x - 2) + " " + (y + 4), dk(c, .75), 2.6); fill("E" + x + " " + y + " 2.6 2.4", dk(c, .28)); } break;
    case "zebra": for (y = y0 - 10, i = 0; y < y1 + 20; y += 15, i++) both(function (s) { var k = (i % 3) * 4; fill("M140 " + (y - 10) + "C90 " + (y + 4) + " 60 " + (y - 8) + " " + (8 + k) + " " + (y + 6) + "C60 " + y + " 90 " + (y + 12) + " 140 " + (y - 2) + "Z", c2 === "#ffffff" && lum(c) > .7 ? "#222" : c2); }); break;
    case "cow": for (i = 0; i < 34; i++) fill(blob(r() * 260 - 130, y0 + r() * (y1 - y0), 11 + r() * 13, 7, i + 9, .55), c2 === "#ffffff" && lum(c) > .7 ? "#2b2b33" : c2); break;
    case "checker": for (y = y0 - 8, i = 0; y < y1 + 16; y += 14, i++) for (x = -140 + (i % 2 ? 14 : 0); x < 140; x += 28) { C.fillStyle = c2; C.fillRect(x, y, 14.2, 14.2); } break;
    case "argyle": grid(38, function (a, b) { fill("M" + a + " " + (b - 22) + "L" + (a + 15) + " " + b + "L" + a + " " + (b + 22) + "L" + (a - 15) + " " + b + "Z", al(c2, .75)); }); bars(27, 1.2, "d", dk(c, .35)); break;
    case "zigzag": for (y = y0 - 10; y < y1 + 20; y += 22) { var z = "M-140 " + y; for (x = -130, i = 1; x < 145; x += 10, i++) z += "L" + x + " " + (y + (i % 2 ? 8 : 0)); line(z, c2, 5); } break;
    case "rainbow": for (y = y0, i = 0; y < y1 + 20; y += 13, i++) { C.fillStyle = RB[i % 6]; C.fillRect(-160, y, 320, 13.4); } break;
    case "sparkle": for (i = 0; i < 260; i++) { x = r() * 270 - 135; y = y0 + r() * (y1 - y0); fill("E" + x + " " + y + " 1.7 1.7", al(i % 3 ? "#ffffff" : c2, .35 + r() * .6)); } for (i = 0; i < 26; i++) fill(starD(r() * 260 - 130, y0 + r() * (y1 - y0), 5, 4, .22), "#fff"); break;
    case "cherry": grid(30, function (a, b) { line("M" + (a - 4) + " " + (b + 4) + "Q" + (a - 2) + " " + (b - 5) + " " + (a + 3) + " " + (b - 8) + "Q" + (a + 4) + " " + (b - 2) + " " + (a + 5) + " " + (b + 4), "#3c8d40", 1.6); fill("E" + (a - 4) + " " + (b + 6) + " 4 4E" + (a + 5) + " " + (b + 6) + " 4 4", "#e63950"); }); break;
    case "clouds": grid(40, function (a, b) { fill("E" + (a - 8) + " " + (b + 2) + " 7 5.5E" + a + " " + (b - 2) + " 8 7.5E" + (a + 8) + " " + (b + 2) + " 7 5.5", c2); }); break;
    case "bolts": grid(27, function (a, b) { fill(boltD(a, b, 8.5), c2); }); break;
    case "smile": grid(32, function (a, b) { fill("E" + a + " " + b + " 8.5 8.5", "#ffd43b"); fill("E" + (a - 3) + " " + (b - 2) + " 1.2 1.8E" + (a + 3) + " " + (b - 2) + " 1.2 1.8", "#4a3200"); line("M" + (a - 4) + " " + (b + 2) + "Q" + a + " " + (b + 6) + " " + (a + 4) + " " + (b + 2), "#4a3200", 1.3); }); break;
    case "galaxy": C.fillStyle = vg(y0, y1, "#2b1a6b", "#0c1a4d"); C.fillRect(-200, y0 - 20, 400, y1 - y0 + 40); for (i = 0; i < 9; i++) { x = r() * 220 - 110; y = y0 + r() * (y1 - y0); C.fillStyle = rg(x, y, 50, al(i % 2 ? "#ff5fc4" : "#4cc9f0", .6), "rgba(0,0,0,0)"); C.fillRect(x - 50, y - 50, 100, 100); } for (i = 0; i < 150; i++) fill("E" + (r() * 270 - 135) + " " + (y0 + r() * (y1 - y0)) + " 1.1 1.1", "#fff"); break;
    case "half": C.fillStyle = c2; C.fillRect(0, y0 - 20, 200, y1 - y0 + 40); break;
    case "bow": grid(30, function (a, b) { bowT(a, b, 8, c2); }); break;
  }
}
function bowT(x, y, r, c) { sh("M" + x + " " + y + "C" + [x - r * .5, y - r, x - r * 1.3, y - r * .8, x - r * 1.2, y].join(" ") + "C" + [x - r * 1.3, y + r * .8, x - r * .5, y + r, x, y].join(" ") + "C" + [x + r * .5, y - r, x + r * 1.3, y - r * .8, x + r * 1.2, y].join(" ") + "C" + [x + r * 1.3, y + r * .8, x + r * .5, y + r, x, y].join(" ") + "Z", c, { w: Math.max(.8, r * .13) }); fill("E" + x + " " + y + " " + r * .28 + " " + r * .3, dk(c, .3)); }

/* ---------- body: measurements by build, poses, skin ---------- */
var BUILD = { slim: [47, 47, 38, 58, .9], mid: [50, 50, 42, 63, 1], broad: [60, 58, 53, 64, 1.12], curvy: [51, 53, 42, 72, 1.08], round: [56, 60, 62, 74, 1.2], tall: [50, 49, 41, 61, .97], petite: [47, 48, 41, 60, .97], athlete: [57, 54, 44, 63, 1.1] };
var AGE = { kid: [.8, .66, 1.0], teen: [.93, .9, 1], adult: [1, 1, 1], old: [1.02, .95, 1], baby: [.64, .35, 1] };
function metrics(a) {
  var b = BUILD[a.body], m = a.g === "m", k = AGE[a.age], kid = small(a), M = {};
  M.sh = b[0] + (m ? 6 : 0); M.ch = b[1] + (m ? 4 : 0); M.wa = b[2] + (m ? 8 : 0); M.hp = b[3] - (m ? 5 : 0); M.lw = b[4] * (m ? 1.03 : 1);
  if (kid) { M.wa = Math.max(M.wa, M.ch - 3); M.hp = M.wa + 5 + (b[3] - 63) * .4; }
  if (a.age === "baby") { M.wa += 9; M.hp += 7; M.sh -= 2; M.lw *= 1.22; }
  if (a.age === "teen") M.wa += 1.5;
  M.kx = k[0]; M.ky = k[1] * (a.body === "tall" ? 1.06 : a.body === "petite" ? .92 : 1); M.kid = kid; M.m = m;
  M.lx = M.hp * .5; M.toe = 178 + (715 - 178) * M.ky;
  var S = [M.sh + 2, 223], p = a.pose, aw = [16.5 * M.lw, 12.2 * M.lw, 8.4 * M.lw];
  var down = [S, [M.sh + 23, 322], [M.sh + 34, 412]], bent = [S, [M.sh + 34, 312], [M.sh + 50, 236]], hip = [S, [M.sh + 50, 308], [M.hp + 14, 372]], up = [S, [M.sh + 52, 262], [M.sh + 70, 172]], wide = [S, [M.sh + 45, 300], [M.sh + 82, 372]], rel = [S, [M.sh + 28, 320], [M.sh + 28, 410]];
  // [arm at the viewer's right, arm at the viewer's left]
  var A = { stand: [down, down], wave: [up, down], hips: [hip, hip], hold: [bent, down], star: [up, up], relax: [rel, rel], walk: [down, wide], both: [bent, bent], left: [hip, down], fan: [wide, wide] }[p] || [down, down];
  M.arm = A; M.aw = aw; M.pose = p;
  var sp = p === "star" || p === "walk" || p === "fan" ? 9 : 0;
  M.leg = [[M.lx, 398], [M.lx + sp * .4, 545], [M.lx - 1 + sp, 664]]; M.legw = [M.lx - 1.5, 19.5 * M.lw, 11.2 * M.lw]; M.legw[0] = Math.min(M.legw[0], 34 * M.lw + 4); M.sp = sp;
  M.fx = M.lx - 1 + sp;                                                   // foot centre
  return M;
}
function torsoD(M, ex) { ex = ex || 0; return sym(0, 168, [[8, 168, 16, 170, 17, 176], [17, 190, 18, 196, 24, 200], [36, 206, M.sh - 4, 206, M.sh + 4, 214], [M.sh + 8, 226, M.ch + 1, 244, M.ch, 262], [M.ch, 284, M.wa + ex, 296, M.wa + ex, 322], [M.wa + ex, 350, M.hp + ex, 362, M.hp + ex, 396], [M.hp + ex, 412, M.hp - 10, 424, 12, 426], [8, 428, 3, 428, 0, 428]]); }
function hand(e, M, hold) {      // drawn in the wrist's own frame: x runs along the forearm
  var w = e.w; return hold ? "M-3 " + -w + "C4 " + (-w - 3) + " 14 -13 22 -11C31 -9 32 8 24 11C16 14 6 " + (w + 3) + " -3 " + w + "Z" :
    "M-3 " + -w + "C4 " + (-w - 1) + " 12 -11.5 22 -11C36 -10.5 50 -7 54 -2.5C57 1.5 50 5 38 7.5C28 10 14 11 -3 " + w + "Z";
}
function thumb(hold, side) { return hold ? "M6 -9C10 -16 20 -17 22 -12C22 -8 15 -7 12 -2Z" : "M4 " + 8 + "C10 14 18 20 27 21C31 21 31 16 27 14C21 11 18 8 16 4Z"; }
function skinBody(a, M) {
  var s = a.skin, gs = hg(-M.hp, M.hp, s, .13), ds = [torsoD(M)], gg = [gs], i;
  C.save(); C.lineJoin = "round";
  var lg = limb(M.leg, M.legw, 0, 1, 0, { cap0: 0 }), foot = "M" + (M.fx - 11) + " 652C" + (M.fx - 11) + " 676 " + (M.fx - 19) + " 690 " + (M.fx - 20) + " 703C" + (M.fx - 20) + " 712 " + (M.fx - 12) + " 715 " + (M.fx + 1) + " 715C" + (M.fx + 14) + " 715 " + (M.fx + 22) + " 712 " + (M.fx + 21) + " 702C" + (M.fx + 20) + " 690 " + (M.fx + 11) + " 676 " + (M.fx + 11) + " 652Z";
  [1, -1].forEach(function (d) { [lg.d, foot].forEach(function (q) { ds.push(d > 0 ? q : mir(q)); gg.push(hg(d > 0 ? 0 : -M.hp, d > 0 ? M.hp : 0, s, .13)); }); });
  uni(ds, s, { gs: gg });
  both(function () {
    line("M" + (M.lx - 9) + " 552Q" + M.lx + " 558 " + (M.lx + 8) + " 553", al(ln(s), .35), 1.8);
    for (i = -1; i < 3; i++) line("M" + (M.fx - 6 + i * 7.5) + " 714L" + (M.fx - 6 + i * 7.5) + " 706", al(ln(s), .75), 1.5);
    line("M20 211Q34 213 " + (M.sh - 14) + " 210", al(ln(s), .3), 1.6);                       // collar bone
  });
  C.restore(); neckShade(s);
}
function neckShade(s) { clip("M-17 160L17 160L19 197Q0 206 -19 197Z", function () { C.fillStyle = vg(170, 206, al(dk(s, .55), .72), al(dk(s, .5), 0)); C.fillRect(-30, 160, 60, 50); }); }
function eachArm(M, fn) { [1, -1].forEach(function (d, i) { C.save(); if (d < 0) C.scale(-1, 1); fn(M.arm[i], d, i); C.restore(); }); }
function holding(a, M, i) { return M.arm[i][2][1] < 260 && !(a.pose === "wave" || a.pose === "star") || M.grip && M.grip[i]; }
var noArms = false;
function skinArms(a, M) { if (noArms) return;
  var s = a.skin;
  eachArm(M, function (p, d, i) {
    var l = limb(p, M.aw, .02, 1, 0), h = holding(a, M, i), e = l.end, g = C.createLinearGradient(p[1][0] - 14, 0, p[1][0] + 16, 0); g.addColorStop(0, d > 0 ? s : dk(s, .13)); g.addColorStop(.5, lt(s, .05)); g.addColorStop(1, dk(s, .13));
    // hand + arm as one silhouette
    var hd = hand(e, M, h), th = thumb(h), up = p[2][1] < 200;
    line(l.d, edge(s), LW * 1.7); at(e.x, e.y, e.a, [1, up ? -1 : 1], function () { line(hd, edge(s), LW * 1.7); line(th, edge(s), LW * 1.7); });
    cast([l.d]); fill(l.d, g); puff(l.d, s, .85); at(e.x, e.y, e.a, [1, up ? -1 : 1], function () { fill(hd, s); puff(hd, s, .7); fill(th, s); puff(th, s, .6); if (!h) { line("M30 -4L50 -3", al(ln(s), .45), 1.4); line("M30 1.5L48 2", al(ln(s), .45), 1.4); } else line("M20 -5Q26 0 21 6", al(ln(s), .45), 1.4); });
  });
}
function wristAt(M, i) { return limb(M.arm[i], M.aw, 0, 1, 0).end; }

/* ---------- head and face ---------- */
//            width, jaw, chin half-width, length
var FACE = { oval: [67, 55, 25, 177], round: [70, 64, 33, 173], heart: [70, 50, 18, 178], square: [67, 63, 36, 176], long: [64, 54, 26, 184], diamond: [68, 52, 20, 179], soft: [68, 60, 29, 176], pointed: [67, 50, 14, 181] };
function headD(a) {
  var f = FACE[a.face].slice(), m = a.g === "m"; if (m && !small(a)) { f[1] += 4; f[2] += 5; } if (small(a)) { f[0] += 1; f[1] += 6; f[2] += 5; f[3] -= 5; } if (a.age === "baby") { f[0] += 3; f[1] += 6; f[2] += 8; f[3] += 1; }
  return sym(0, 0, [[42, 0, f[0], 32, f[0], 86], [f[0], 116, f[1] + 4, 136, f[2] + 14, 158], [f[2] + 4, 170, f[2] * .6, f[3], 0, f[3]]]);
}
var EY = 104, EX = 31;
// [half-width, upper lid height, lower lid depth, outer corner lift, iris radius]
var EYE = { almond: [22, 18.5, 12, 3, 13], round: [20, 19, 14, 0, 12.6], big: [23, 22, 15, 2, 14.6], cat: [22.5, 16, 10, 8, 11.6], sleepy: [21, 10, 11, 0, 11.4], mono: [21, 13, 10, 3, 11.4], soft: [22, 17.5, 12.5, 0, 12.8], down: [21, 16, 12, -5, 11.8], sparkle: [22.5, 20, 14, 3, 14], narrow: [20, 10, 8, 2, 9.6], wide: [21, 22, 17, 0, 10.6], hooded: [21, 13, 11, 1, 11.4], anime: [21, 26, 17, 2, 16.5], side: [21, 17, 12, 2, 11.6], up: [21, 18, 12, 2, 11.6], kitten: [22, 18, 12, 6, 13], spiral: [21, 20, 15, 0, 13], old: [20.5, 14.5, 11, -1.5, 11.4], wink: [21, 17, 11, 3, 11.8] };
function eyeD(e) { var w = e[0], u = e[1], l = e[2], k = e[3]; return "M" + -w + " 4C" + [-w * .72, -u * .78, -w * .05, -u * 1.16, w * .42, -u * .94].join(" ") + "C" + [w * .74, -u * .76, w * .92, -k * .6 - 2, w, 1 - k].join(" ") + "C" + [w * .78, l * .82, w * .3, l * 1.12, -w * .15, l * .98].join(" ") + "C" + [-w * .55, l * .82, -w * .85, 7, -w, 4].join(" ") + "Z"; }
function lidD(e) { var w = e[0], u = e[1], k = e[3]; return "M" + -w + " 4C" + [-w * .72, -u * .78, -w * .05, -u * 1.16, w * .42, -u * .94].join(" ") + "C" + [w * .74, -u * .76, w * .92, -k * .6 - 2, w, 1 - k].join(" "); }
function drawEye(a, side) {
  var st = a.eyes, sk = a.skin, dark = mix(a.browC, "#1c0f14", .72), kid = small(a);
  if (st === "wink" && side < 0) st = "happy";
  if (st === "happy") { line("M-20 4C-13 -11 11 -12 20 3", dark, 4.4); lashes(a, EYE.soft, dark, 1); return; }
  if (st === "closed") { line("M-20 -1C-11 9 10 9 20 -2", dark, 4.2); [-10, 0, 10].forEach(function (x) { line("M" + x + " " + (7 - Math.abs(x) * .2) + "L" + x * 1.25 + " " + 12, dark, 2.2); }); return; }
  if (st === "dot") { fill("E0 0 6.5 8.5", dark); fill("E-2 -3 2.2 2.6", "#fff"); return; }
  if (st === "heart" || st === "star") { var hd = st === "heart" ? heartD(0, 0, 17) : starD(0, -1, 20); sh(hd, st === "heart" ? "#f0315f" : "#ffc83d", { w: 2.4 }); fill("E-6 -5 4 3", al("#ffffff", .8)); lashes(a, EYE.round, dark, 1); return; }
  var e = (EYE[st] || EYE.almond).slice(); if (kid) { e[1] += 1.5; e[2] += 1.5; e[4] += 1; } if (a.age === "baby") { e[0] -= .5; e[1] += 1; e[2] += 1.5; e[4] += 1.6; } if (a.g === "m" && !kid) { e[1] *= .9; }
  var d = eyeD(e), ix = st === "side" ? side * 7 : 0, iy = st === "up" ? -6 : st === "sleepy" || st === "hooded" ? 0 : -1.5, r = e[4], c = a.eyeC;
  // soft socket shade
  C.fillStyle = rg(0, -2, 34, al(dk(sk, .5), .13), al(sk, 0), 8); C.beginPath(); C.ellipse(0, -2, 34, 26, 0, 0, 6.3); C.fill();
  fill(d, "#fffdfb");
  clip(d, function () { C.fillStyle = rg(-4, 2, e[0] * 1.15, "rgba(120,96,140,0)", "rgba(112,84,130,.42)", e[0] * .35); C.fillRect(-40, -40, 80, 80);
    if (st === "spiral") { var z = "M0 0", t; for (t = .3; t < 14; t += .3) z += "L" + (Math.cos(t) * t).toFixed(1) + " " + (Math.sin(t) * t).toFixed(1); line(z, dark, 2); }
    else {
      var g = C.createRadialGradient(ix, iy + r * .5, 1, ix, iy, r); g.addColorStop(0, lt(c, .42)); g.addColorStop(.55, c); g.addColorStop(.86, dk(c, .45)); g.addColorStop(1, dk(c, .8));
      C.fillStyle = g; C.beginPath(); C.ellipse(ix, iy, r, r, 0, 0, 6.3); C.fill();
      if (st === "kitten") fill("E" + ix + " " + iy + " " + r * .2 + " " + r * .82, "#120a10"); else fill("E" + ix + " " + iy + " " + r * .48 + " " + r * .48, "#170c12");
      fill("E" + (ix - r * .34) + " " + (iy - r * .4) + " " + r * .3 + " " + r * .33, "#fff"); fill("E" + (ix + r * .36) + " " + (iy + r * .38) + " " + r * .15 + " " + r * .15, al("#ffffff", .85));
      if (st === "sparkle" || st === "anime") { fill(starD(ix + r * .32, iy - r * .3, r * .34, 4, .3), "#fff"); fill("E" + (ix - r * .3) + " " + (iy + r * .5) + " " + r * .16 + " " + r * .16, "#fff"); }
    }
    C.fillStyle = vg(-e[1], -e[1] * .05, al("#3b1626", .5), al("#3b1626", 0)); C.fillRect(-30, -30, 60, 30);
  });
  line("M" + -e[0] * .8 + " 8C" + [-e[0] * .4, e[2] * .98, e[0] * .4, e[2] * 1.12, e[0] * .92, 2 - e[3] * .7].join(" "), al(dark, .5), 1.5);
  // upper lid: thicker towards the outer corner
  var w = e[0], u = e[1], k = e[3], th = a.g === "m" ? 1.6 : 2.9; if (st === "narrow") th -= .6;
  fill("M" + -w + " 4.6C" + [-w * .74, -u * .8 - 1, -w * .05, -u * 1.16 - th, w * .44, -u * .94 - th].join(" ") + "C" + [w * .8, -u * .74 - th, w * .98, -k - 3, w + 2.5, -k - 1].join(" ") + "C" + [w * .9, -k * .5 + 1, w * .74, -u * .6, w * .42, -u * .78].join(" ") + "C" + [-w * .05, -u * .98, -w * .66, -u * .62, -w, 4.6].join(" ") + "Z", dark);
  if (st !== "mono") line("M" + -w * .8 + " " + -u * .72 + "C" + [-w * .4, -u * 1.42 - 3, w * .4, -u * 1.5 - 3, w * .96, -u * .55 - k * .5 - 3].join(" "), al(ln(sk), st === "hooded" || a.age === "old" ? .7 : .34), 1.5);
  lashes(a, e, dark);
}
function lashes(a, e, c, shut) {
  var t = a.lash, w = e[0], u = e[1], k = e[3], i, n; if (t === "auto") t = a.g === "m" ? "none" : small(a) ? "short" : "long"; if (t === "none") return;
  var L = { short: [2, 5], long: [3, 8], wing: [1, 13], full: [6, 7], doll: [5, 9], lower: [3, 7], spiky: [5, 7], glam: [6, 11] }[t] || [3, 8]; n = L[0];
  if (shut) { u *= .55; }
  for (i = 0; i < n; i++) { var f = n < 4 ? .62 + .38 * (i + 1) / n : -.55 + 1.55 * (i + 1) / n, x = w * Math.min(1, f), y = -u * (1 - Math.pow(Math.abs(f - .15), 2.2)) * .95 - (f > .9 ? k : 0); if (f > .9) y = -k; var len = L[1] * (f < .3 ? .7 : 1), ax = .25 + f * .75; line("M" + (x - 1) + " " + y + "Q" + (x + len * ax * .7) + " " + (y - len * .2) + " " + (x + len * ax) + " " + (y - len * .85), c, t === "spiky" ? 2.4 : 1.7); }
  if (t === "lower" || t === "doll" || t === "glam") for (i = 0; i < 4; i++) { var lx = -w * .1 + i * w * .28; line("M" + lx + " " + (e[2] * .98 - i * 1.2) + "L" + (lx + 1.5 + i) + " " + (e[2] + 4.2 - i * .8), c, 1.5); }
}
var BROW = { soft: [24, 5.4, 6, 0], straight: [24, 5.4, 1.5, 0], thick: [25, 7.6, 5, 0], thin: [23, 2.8, 7, 0], arched: [24, 5, 10, 0], round: [23, 5, 9, 0], bushy: [26, 9.4, 4, 0], flat: [23, 6, 0, 0], angled: [25, 6, 8, -3], raised: [24, 5.4, 6, 0], worried: [22, 5.2, 4, 8], angry: [24, 6.6, 4, -9], slit: [24, 5.6, 6, 0], short: [16, 5.6, 4, 0], feather: [25, 6.4, 6, 0], uni: [27, 6.6, 4, 0], bold: [25, 8.6, 4, 0], spark: [24, 5.6, 6, 0], long: [28, 5, 7, 0] };
function brow(a, side) {
  var b = BROW[a.brows]; if (!b) return; var w = b[0], t = b[1] * (a.g === "m" ? 1.05 : .84) * (a.age === "baby" ? .5 : small(a) ? .82 : 1), h = b[2], k = b[3], c = a.browC, y = a.brows === "raised" && side > 0 ? -8 : 0;
  // inner end (-w*.85) to tail (w)
  var d = "M" + -w * .86 + " " + (3 - k + y) + "C" + [-w * .8, -t * .7 - k + y, -w * .1, -h - t * .75 + y, w * .36, -h * .9 - t * .55 + y].join(" ") + "C" + [w * .66, -h * .7 - t * .3 + y, w * .92, 0 + y, w + 2, 5 + y - k * .2].join(" ") + "C" + [w * .8, 1.5 + y, w * .6, -h * .5 + t * .28 + y, w * .32, -h * .7 + t * .42 + y].join(" ") + "C" + [-w * .1, -h * .55 + t * .5 + y, -w * .7, t * .62 - k + y, -w * .86, 3 - k + y].join(" ") + "Z";
  fill(d, c);
  if (a.brows === "slit") line("M" + w * .42 + " -14L" + w * .5 + " 4", a.skin, 3);
  if (a.brows === "feather" || a.brows === "bushy") for (var i = 0; i < 7; i++) line("M" + (-w * .75 + i * w * .22) + " " + (1 - i * .4 - h * .3) + "L" + (-w * .7 + i * w * .24 + 2) + " " + (-h - t * .75 + Math.abs(i - 3)), dk(c, .3), 1.3);
  if (a.brows === "spark") for (i = 0; i < 6; i++) fill("E" + (-w * .6 + i * w * .26) + " " + (-h * .55 + Math.abs(i - 3)) + " 1.5 1.5", "#fff");
  if (a.brows === "uni") fill("M" + -w * .9 + " " + 3 + "L" + -w * 1.32 + " 5L" + -w * 1.32 + " 1L" + -w * .7 + " -4Z", c);
}
function nose(a) {
  var s = a.skin, l = mix(ln(s), s, .25), n = a.nose, y = 132, w = { small: 8, button: 9.5, soft: 9, long: 9, wide: 14, snub: 9, straight: 9.5, round: 13, bridge: 11 }[n] || 8, m = a.g === "m" && !small(a); if (m) w += 1.5; if (n === "long") y = 137; if (small(a)) { y -= 2; w *= .88; } if (a.age === "baby") { y += 3; w *= .85; }
  if (n === "dot") { fill("E-3.2 " + y + " 1.8 1.6E3.2 " + y + " 1.8 1.6", al(l, .7)); return; }
  var nd = shd(mix(s, "#ff6a4a", .15), .45), nl = mix(lt(s, .85), "#fff0dc", .4), na = .3 + .32 * lum(s);
  glow(w * .55, y - 16, w * .85, 24, nd, .24); glow(1, y + 7, w * 1.55, 7, nd, .5); glow(0, y - 3, w * 1.5, 12, nd, .22);      // side of the bridge, shade under the tip
  glow(0, y - 3, w * 1.02, 8.5, lt(s, .16), .95); both(function () { glow(w * .82, y, w * .5, 5, lt(s, .1), .8); }); glow(-w * .12, y - 20, w * .3, 17, nl, na * .75); glow(-w * .22, y - 6, w * .5, 4.4, nl, na * 1.5);
  line("M" + -w * .5 + " " + (y + 1.5) + "Q0 " + (y + (n === "snub" || n === "button" ? 4 : 6.5)) + " " + w * .5 + " " + (y + 1.5), al(l, .75), 2);
  both(function () { line("M" + w * .92 + " " + (y - 4.5) + "C" + [w * 1.25, y - 1, w * 1.05, y + 3.4, w * .62, y + 2.4].join(" "), al(l, .7), 1.9); });
  if (n === "bridge" || n === "straight" || n === "long" || m) line("M" + w * .62 + " " + (y - 28) + "Q" + w * .3 + " " + (y - 18) + " " + w * .5 + " " + (y - 10), al(l, .28), 2.2);
}
/* lips: half-width, corner lift (smile), upper height, lower height, open */
var LIP = { natural: [17.5, 4, 5.6, 7.6, 0], smile: [22, 7.5, 4.6, 6.6, 0], big: [25, 6.5, 4, 6, 12], full: [18.5, 3.4, 7.6, 10.6, 0], pout: [15, 1.5, 7.5, 10, 0], kiss: [10, 0, 7, 8, 0], smirk: [20, 5, 4.6, 7, 0], open: [23, 6, 4, 5.5, 19], thin: [19, 4, 3, 4, 0], heart: [15.5, 3, 8.5, 9.5, 0], wide: [25, 5, 5.2, 7.5, 0], sad: [18, -5, 5, 7.5, 0], surprise: [10, 0, 4.4, 5.5, 14], tongue: [22, 5.5, 4, 5, 10], braces: [24, 6, 4, 6, 12], gap: [24, 6, 4, 6, 12], neutral: [19, 0, 4.4, 6.5, 0], bite: [20, 3.5, 4.6, 5.5, 5], gum: [10, 0, 6, 7, 0], whistle: [7.5, 0, 5, 6, 5], vamp: [23, 5.5, 4, 6, 9] };
function mouth(a) {
  var t = a.lips, y = a.age === "baby" ? 150 : small(a) ? 151 : 154, s = a.skin, q = a.lipst, base = mix(mix(s, "#c8404f", a.g === "m" ? .3 : .42), "#7a2430", lum(s) < .5 ? .1 : .04), c = q === "none" ? base : q === "tint" ? mix(base, a.lipC, .45) : q === "stain" ? mix(a.lipC, "#5a1030", .35) : a.lipC;
  if (FACE[a.face][3] > 180) y += 3;
  if (t === "dummy") { sh("E0 " + (y + 1) + " 21 14", mix(a.topC, "#ffffff", .35), { w: 1.8 }); sh("E0 " + (y + 2) + " 9 8", "#ffffff", { w: 1.6 }); line("E0 " + (y + 11) + " 8 8", dk(a.topC, .1), 3.4); return; }
  if (t === "cat") { line("M-13 " + (y - 3) + "C-12 " + (y + 5) + " -2 " + (y + 5) + " 0 " + (y - 2) + "C2 " + (y + 5) + " 12 " + (y + 5) + " 13 " + (y - 3), ln(c), 2.8); return; }
  var L = LIP[t] || LIP.natural, w = L[0], k = L[1], u = L[2], b = L[3], o = L[4]; if (a.g === "m" && q === "none") { u *= .62; b *= .72; w += 1.5; } if (small(a)) { w *= .86; u *= .8; b *= .82; o *= .85; } if (a.age === "baby") w *= .82; if (a.age === "old") { u *= .82; b *= .82; }
  var kl = t === "smirk" ? -1 : k, lc = ln(c);
  // outer outline: cupid's bow on top, full lower lip
  var up = "M" + -w + " " + (y - kl) + "C" + [-w * .6, y - u * .9 - kl * .2, -w * .3, y - u * 1.25, -w * .17, y - u * 1.15].join(" ") + "Q0 " + (y - u * .62) + " " + w * .17 + " " + (y - u * 1.15) + "C" + [w * .3, y - u * 1.25, w * .6, y - u * .9 - k * .2, w, y - k].join(" ");
  var lo = "C" + [w * .62, y + o + b * 1.12 + k * .4, -w * .62, y + o + b * 1.12 + kl * .4, -w, y - kl].join(" ") + "Z", all = up + lo;
  var inU = "M" + -w * .92 + " " + (y - kl * .9) + "C" + [-w * .5, y + 1 - kl * .1, -w * .2, y + 2.4, 0, y + 1.4].join(" ") + "C" + [w * .2, y + 2.4, w * .5, y + 1 - k * .1, w * .92, y - k * .9].join(" ");
  sh(all, c, { g: vg(y - u, y + o + b, dk(c, .16), lt(c, .1)), o: al(lc, q === "liner" || q === "black" ? 1 : .55), w: q === "liner" || q === "black" ? 2.6 : 1.5, in: function () {
    if (q === "ombre" || q === "black") { C.fillStyle = rg(0, y + o * .5 + 2, w * 1.05, al("#ffffff", q === "black" ? 0 : .45), al(q === "black" ? "#1a0a12" : dk(c, .6), .75), 3); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "two") { C.fillStyle = al(mix(c, "#ffffff", .5), .9); C.fillRect(-40, y + 1, 80, 40); }
    if (q === "centre") { C.fillStyle = rg(0, y + 3, w * .7, al("#ffffff", .5), al("#ffffff", 0)); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "rainbow" || q === "holo") { var g = C.createLinearGradient(-w, 0, w, 0); RB.forEach(function (z, i) { g.addColorStop(i / 5, al(z, q === "holo" ? .5 : .95)); }); C.fillStyle = g; C.fillRect(-40, y - 20, 80, 60); }
    if (q === "stripe") for (var i = -4; i < 5; i++) line("M" + i * 6 + " " + (y - 14) + "L" + (i * 6 + 4) + " " + (y + 24), al("#ffffff", .75), 2.2);
    if (q === "galaxy") { C.fillStyle = vg(y - 8, y + 12, "#4c1d95", "#1e3a8a"); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "glitter" || q === "galaxy" || q === "ice") { var r = rnd(4); for (i = 0; i < 40; i++) fill("E" + (r() * 50 - 25) + " " + (y - 8 + r() * 24) + " .9 .9", al("#ffffff", .5 + r() * .5)); }
  } });
  if (o) {
    var md = inU + "C" + [w * .55, y + o * 1.12 + k * .3, -w * .55, y + o * 1.12 + kl * .3, -w * .92, y - kl * .9].join(" ") + "Z";
    fill(md, "#6d1526");
    clip(md, function () {
      if (t !== "surprise" && t !== "whistle") { fill("M" + -w + " " + (y - 14) + "L" + w + " " + (y - 14) + "L" + w * .9 + " " + (y + k * .2 + o * .2) + "Q0 " + (y + o * (t === "open" ? .42 : .78)) + " " + -w * .9 + " " + (y + k * .2 + o * .2) + "Z", "#fffdf8"); }
      if (t === "open" || t === "tongue") fill("E0 " + (y + o * 1.02) + " " + w * .5 + " " + o * .34, "#f0808c");
      if (t === "big" || t === "gap" || t === "vamp") { [-9, -4.5, 4.5, 9].forEach(function (x) { line("M" + x + " " + (y - 2) + "L" + x + " " + (y + o), al("#a08a88", .35), .9); }); if (t !== "gap") line("M0 " + (y - 2) + "L0 " + (y + o), al("#a08a88", .35), .9); }
      if (t === "gap") fill("R-1.8 " + (y - 3) + " 3.6 " + (o * .8 + 3) + " 1", "#6d1526");
      if (t === "braces") { line("M" + -w + " " + (y + 1) + "Q0 " + (y + 9) + " " + w + " " + (y + 1), "#8d99ae", 1.3); [-14, -8.5, -3, 3, 8.5, 14].forEach(function (x) { fill("R" + (x - 1.7) + " " + (y + 5.4 - x * x * .02 - 2) + " 3.4 3.6 .8", ["#4dabf7", "#ff8fb1"][Math.abs(Math.round(x)) % 2]); }); }
      if (t === "vamp") fill("M-10 " + y + "L-5 " + y + "L-7.5 " + (y + 9) + "ZM10 " + y + "L5 " + y + "L7.5 " + (y + 9) + "Z", "#fff");
    });
    line(md, al(lc, .85), 1.5);
    if (t === "tongue") sh("M-7 " + (y + 6) + "C-9 " + (y + 24) + " 9 " + (y + 24) + " 7 " + (y + 6) + "Z", "#f0808c", { w: 1.6 });
  } else line(inU, al(lc, .8), 1.7);
  if (t !== "kiss" && t !== "gum" && t !== "whistle") { fill("E" + -w * .98 + " " + (y - kl) + " 1.6 1.6E" + w * .98 + " " + (y - k) + " 1.6 1.6", al(lc, .8)); }
  var hi = { gloss: .62, shine: .85, ice: .7, metal: .75, pearl: .55, holo: .7, glitter: .4, none: .22, tint: .3 }[q]; if (hi && b > 4) { fill("E" + -w * .16 + " " + (y + o + b * .42) + " " + w * .3 + " " + Math.max(1, b * .17), al("#ffffff", hi)); if (hi > .5) fill("E" + -w * .2 + " " + (y - u * .55) + " " + w * .12 + " 1.1", al("#ffffff", hi)); }
  if (q === "gem") gem("diamond", 0, y + o + b * .5, 3.4, "#dff6ff");
  if (t === "gum") { sh("E0 " + (y + 9) + " 15 15", "#ff8fc7", { g: rg(-5, y + 3, 17, "#ffd6ec", "#ff7dbd"), w: 1.8 }); fill("E-5 " + (y + 3) + " 3.5 4.5", al("#ffffff", .8)); }
  if (b > 6 && !o) line("M-6 " + (y + b + 5.5) + "Q0 " + (y + b + 7.5) + " 6 " + (y + b + 5.5), al(ln(s), .22), 1.8);
}
function makeup(a, side) {      // eye shadow etc., drawn before the eye, in the eye's frame
  var t = a.shadow, c = a.shadowC, e = EYE[a.eyes] || EYE.almond, w = e[0], u = e[1], k = e[3], i, r = rnd(8); if (t === "none") return;
  var lid = "M" + (-w - 1) + " 4C" + [-w * .9, -u * 1.5 - 5, w * .2, -u * 1.75 - 6, w * .9, -u - k * .6 - 6].join(" ") + "C" + [w * 1.2, -k - 7, w * 1.18, -k - 2, w + 1, 1 - k].join(" ") + "C" + [w * .6, -u * .5, -w * .5, -u * .5, -w - 1, 4].join(" ") + "Z";
  function soft(col, al1) { C.fillStyle = rg(2, -u * .7, w * 1.25, al(col, al1), al(col, 0), 4); C.beginPath(); C.ellipse(2, -u * .75, w * 1.3, u * 1.15 + 3, 0, 0, 6.3); C.fill(); }
  function lidf(col, o) { fill(lid, al(col, o)); }
  var gl = function (n) { clip(lid, function () { for (i = 0; i < n; i++) fill("E" + (r() * 60 - 30) + " " + (-r() * 40) + " .95 .95", al("#ffffff", .5 + r() * .5)); }); };
  switch (t) {
    case "soft": soft(c, .75); break; case "smoky": soft(mix(c, "#2a2030", .55), .95); lidf(mix(c, "#2a2030", .4), .55); break; case "cut": lidf(lt(c, .6), .95); line("M" + -w + " " + -u * .7 + "C" + [-w * .5, -u * 1.6 - 5, w * .4, -u * 1.7 - 5, w + 4, -u * .7 - k - 4].join(" "), c, 3); break;
    case "glitter": lidf(c, .85); gl(70); break; case "two": lidf(c, .8); clip(lid, function () { C.fillStyle = al(lt(c, .6), .95); C.fillRect(-40, -50, 38, 60); }); break;
    case "rainbow": case "sunset": case "ocean": case "pastel": case "galaxy": var cs = { rainbow: RB, sunset: ["#ffd166", "#ff7b54", "#d4457f"], ocean: ["#a8edea", "#2ec4b6", "#1d4e89"], pastel: ["#ffc8dd", "#cdb4ff", "#a2d2ff"], galaxy: ["#3a0ca3", "#b5179e", "#4cc9f0"] }[t], g = C.createLinearGradient(-w, 0, w, 0); cs.forEach(function (z, j) { g.addColorStop(j / (cs.length - 1), z); }); C.globalAlpha *= .88; fill(lid, g); C.globalAlpha /= .88; if (t === "galaxy") gl(50); break;
    case "shimmer": lidf(lt(c, .3), .75); C.fillStyle = rg(0, -u, 14, al("#ffffff", .7), al("#ffffff", 0)); C.fillRect(-20, -u - 14, 40, 26); break;
    case "under": C.fillStyle = al(c, .8); P("M" + -w * .8 + " 8C-8 " + (e[2] + 8) + " 12 " + (e[2] + 8) + " " + (w + 2) + " 0C10 " + e[2] + " -8 " + e[2] + " " + -w * .8 + " 8Z"); C.fill(); break;
    case "halo": lidf(dk(c, .35), .75); C.fillStyle = rg(0, -u - 2, 13, lt(c, .65), al(c, 0)); C.fillRect(-14, -u - 16, 28, 26); break;
    case "butterfly": at(w + 4, -8, .3, 1, function () { fill(flyD(0, 0, 14), al(c, .9)); fill(flyD(0, 0, 7), al(lt(c, .7), .9)); }); soft(c, .6); break;
    case "fairy": soft(c, .7); for (i = 0; i < 5; i++) fill(starD(w + 1 - i * 5, -u - 8 - Math.sin(i) * 5, 3, 4, .25), "#fff"); break;
    case "stars": soft(c, .45); for (i = 0; i < 4; i++) fill(starD(w * 1.05 - i * 2 + (i % 2) * 6, 2 + i * 6, 3.4 - i * .3), c); break;
    case "wingc": case "liner": case "wing": case "graphic": case "neon": break;
  }
}
function makeup2(a, side) {     // on top of the eye
  var t = a.shadow, c = a.shadowC, e = EYE[a.eyes] || EYE.almond, w = e[0], u = e[1], k = e[3], i, dkc = "#1d1218";
  function wing(col, len, th) { fill("M" + -w * .6 + " " + -u * .72 + "C" + [-w * .1, -u * 1.2 - th, w * .5, -u - th, w * .9, -k - 4].join(" ") + "L" + (w + len) + " " + (-k - len * .62 - 2) + "L" + (w + 1) + " " + (2 - k) + "C" + [w * .7, -u * .62, 0, -u * 1.02, -w * .6, -u * .72].join(" ") + "Z", col); }
  if (t === "wing" || t === "glitter") wing(dkc, 11, 3); if (t === "liner") wing(dkc, 3, 2.4); if (t === "wingc") wing(c, 13, 4); if (t === "neon") { line("M" + -w * .9 + " " + -u * .8 + "C" + [-w * .4, -u * 1.7, w * .4, -u * 1.7, w + 9, -u * .5 - k - 6].join(" "), c, 3); }
  if (t === "graphic") { wing(c, 10, 2); line("M" + -w * .8 + " " + (-u - 5) + "Q" + w * .2 + " " + (-u - 14) + " " + (w + 8) + " " + (-u * .4 - 8), c, 2.4); }
  if (t === "dots") for (i = 0; i < 6; i++) fill("E" + (-w * .7 + i * w * .32) + " " + (-u - 5 + Math.pow(i - 2.5, 2) * .8) + " 1.7 1.7", c);
  if (t === "gems") for (i = 0; i < 4; i++) gem("round", w * .6 + i * 4.5, 12 + (i % 2) * 5 - i * 3.5, 2.5, c);
}
function cheeks(a) {
  var t = a.blush, c = a.blushC, kid = small(a), y = 131, x = 41, i; if (t === "none") return;
  if (t === "auto") { c = mix(a.skin, "#f0566a", .55); C.globalAlpha *= a.g === "m" ? (kid ? .55 : .25) : kid ? .75 : .5; soft(15, 11); C.globalAlpha /= a.g === "m" ? (kid ? .55 : .25) : kid ? .75 : .5; return; }
  function soft(rx, ry, dy, o) { both(function () { C.save(); C.translate(x, y + (dy || 0)); C.scale(1, ry / rx); C.fillStyle = rg(0, 0, rx, al(c, o || .7), al(c, 0)); C.beginPath(); C.arc(0, 0, rx, 0, 6.3); C.fill(); C.restore(); }); }
  if (t === "soft") soft(17, 12); if (t === "round") soft(14, 14, 0, .95); if (t === "high") { x = 47; soft(17, 9, -8, .85); } if (t === "sun") { soft(18, 10); C.fillStyle = rg(0, 126, 20, al(c, .6), al(c, 0)); C.fillRect(-22, 106, 44, 40); } if (t === "bold") soft(20, 15, 0, 1);
  if (t === "shine") { soft(17, 12, 2); both(function () { C.fillStyle = rg(47, 119, 10, al("#ffffff", .75), al("#ffffff", 0)); C.fillRect(36, 108, 22, 22); }); }
  if (t === "heart") both(function () { fill(heartD(x, y, 7.5), al(c, .85)); }); if (t === "star") both(function () { fill(starD(x, y, 8), al(c, .85)); });
  if (t === "stripe") { soft(16, 11, 0, .6); both(function () { [-6, 0, 6].forEach(function (d) { line("M" + (x + d - 1.5) + " " + (y + 4) + "L" + (x + d + 1.5) + " " + (y - 4), al(dk(c, .2), .8), 1.9); }); }); }
  if (t === "glit") { soft(17, 12); var r = rnd(3); both(function () { for (i = 0; i < 14; i++) fill("E" + (x - 13 + r() * 26) + " " + (y - 7 + r() * 14) + " 1 1", al("#ffffff", .9)); }); }
}
function marks(a) {
  var t = a.mark, s = a.skin, l = ln(s), i, r = rnd(11), fr = mix(s, "#8a4220", .5);
  function paint(col) { return al(col, .88); }
  switch (t) {
    case "freckles": case "light": both(function (z) { for (i = 0; i < (t === "light" ? 6 : 12); i++) fill("E" + (18 + r() * 34) + " " + (121 + r() * 15) + " " + (1 + r() * .7) + " " + (1 + r() * .6), al(fr, .75)); }); if (t === "freckles") for (i = 0; i < 5; i++) fill("E" + (r() * 16 - 8) + " " + (118 + r() * 8) + " 1.1 1", al(fr, .7)); break;
    case "mole": fill("E26 145 2 2", "#4a2418"); break;
    case "dimples": both(function () { line("M33 147Q38 152 34 158", al(l, .55), 2); }); break;
    case "plaster": at(38, 128, -.35, 1, function () { sh("R-14 -5 28 10 5", "#f3c9a0", { w: 1.5 }); fill("R-5 -5 10 10 1", "#e8b387"); [-9, 9].forEach(function (x) { fill("E" + x + " -1.6 .8 .8E" + x + " 2 .8 .8", "#c78d60"); }); }); break;
    case "tiger": fill("M-16 40Q0 52 16 40L10 62Q0 68 -10 62Z", paint("#ffffff")); both(function () { [[62, 92], [64, 112], [56, 132]].forEach(function (p) { fill("M" + p[0] + " " + p[1] + "L" + (p[0] - 24) + " " + (p[1] + 7) + "L" + (p[0] - 3) + " " + (p[1] + 8) + "Z", "#2b1a16"); }); fill("M8 26L22 50L16 52Z", "#2b1a16"); C.fillStyle = rg(40, 130, 30, al("#ff922b", .7), al("#ff922b", 0)); C.fillRect(10, 100, 58, 60); }); fill("M-7 126Q0 122 7 126L0 135Z", "#2b1a16"); break;
    case "cat": fill("M-6 126Q0 122 6 126L0 133Z", "#ff7aa8"); both(function () { [124, 132, 140].forEach(function (y, j) { line("M24 " + (y + 2) + "L58 " + (y - 5 + j * 5), "#3a2a35", 1.9); }); }); break;
    case "butterfly": both(function () { fill("M10 108C24 58 74 56 64 96C62 110 48 116 42 118C60 122 58 146 40 144C24 142 14 126 10 108Z", paint("#7c5cff")); line("M12 108C28 70 62 66 60 94", "#ff8ad8", 3); [[56, 84], [50, 76], [54, 134]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 2.6 2.6", "#fff"); }); }); break;
    case "stars": both(function (z) { fill(starD(44, 128, 9), "#ffd43b"); fill(starD(54, 114, 5), "#4dabf7"); fill(starD(35, 140, 4.5), "#ff6b9d"); }); break;
    case "hearts": both(function () { fill(heartD(43, 126, 5), "#ff4d7d"); fill(heartD(52, 133, 3.4), "#ff9ec0"); }); break;
    case "stripes": both(function () { at(42, 128, -.12, 1, function () { fill("R-13 -6 26 5 1", a.topC); fill("R-13 0 26 5 1", a.topC2); }); }); break;
    case "clown": sh("E0 128 13 12", "#f03e3e", { g: rg(-4, 123, 16, "#ff9b9b", "#e03131"), w: 2 }); break;
    case "dog": fill("M-9 124Q0 119 9 124Q7 134 0 136Q-7 134 -9 124Z", "#2b1a16"); line("M0 136L0 146", "#2b1a16", 2); both(function () { fill("E22 140 1.4 1.4E28 144 1.4 1.4E30 138 1.4 1.4", "#2b1a16"); }); break;
    case "bunny": fill("M-6 125Q0 121 6 125L0 132Z", "#ff8fb1"); both(function () { fill("E14 141 15 11", paint("#ffffff")); fill("E12 139 1.2 1.2E18 143 1.2 1.2E20 137 1.2 1.2", "#8a6a70"); }); break;
    case "rainbow": both(function () { RB.forEach(function (c, j) { line("M" + (22 + j * 1) + " " + (142 - j * 3.2) + "Q" + (42) + " " + (112 - j * 3.2) + " " + (64 - j) + " " + (128 - j * 3.2), c, 3.4); }); }); break;
    case "vitiligo": fill(blob(38, 92, 26, 8, 4, .4), al(lt(s, .65), .8)); fill(blob(12, 152, 20, 8, 6, .4), al(lt(s, .65), .8)); fill(blob(-46, 134, 13, 7, 9, .4), al(lt(s, .65), .8)); fill(blob(-22, 40, 14, 7, 12, .4), al(lt(s, .65), .75)); break;
    case "birth": fill(blob(44, 60, 12, 8, 4, .4), al(mix(s, "#8a3b2a", .55), .7)); break;
    case "scar": line("M40 120L52 134", al(lt(s, .5), .95), 3); line("M41 128L47 122M46 134L52 128", al(l, .35), 1.4); break;
    case "flower": flower(42, 126, 12, "#ff8ad8", "#ffe066"); flower(54, 112, 7, "#8ce99a", "#fff"); line("M34 136Q26 146 34 152", "#40a356", 2); break;
    case "bolt": fill("M36 46L10 92L30 92L16 140L58 84L38 84L52 46Z", paint("#e03131")); line("M36 46L10 92L30 92L16 140L58 84L38 84L52 46Z", "#1c7ed6", 2.4); break;
    case "snow": [[42, 126, 9], [-44, 124, 7], [0, 40, 8]].forEach(function (p) { for (i = 0; i < 3; i++) { var g = i * 1.047; line("M" + (p[0] - Math.cos(g) * p[2]) + " " + (p[1] - Math.sin(g) * p[2]) + "L" + (p[0] + Math.cos(g) * p[2]) + " " + (p[1] + Math.sin(g) * p[2]), "#d8f3ff", 2.2); } }); break;
    case "mask": clip(headD(a), function () { C.fillStyle = al("#8ed6b0", .92); C.beginPath(); C.rect(-80, -10, 160, 200); C.ellipse(31, 104, 26, 20, 0, 0, 6.3, true); C.ellipse(-31, 104, 26, 20, 0, 0, 6.3, true); C.ellipse(0, 155, 25, 12, 0, 0, 6.3, true); C.fill("evenodd"); }); break;
    case "patch": both(function () { sh("M12 116Q30 138 52 112Q46 134 30 134Q14 132 12 116Z", "#ffd700", { g: vg(112, 134, "#ffe98a", "#f0c419"), w: 1.4 }); }); break;
  }
  if (a.age === "old" || t === "wrinkles") { both(function () { line("M20 141C27 146 30 152 29 160", al(l, .42), 1.9); line("M55 103L62 99M56 108L63 109", al(l, .42), 1.6); line("M16 122Q30 130 44 122", al(l, .28), 1.6); }); line("M-26 48Q0 42 26 48", al(l, .32), 1.7); line("M-20 57Q0 52 20 57", al(l, .26), 1.6); }
}
function beard(a) {
  var t = a.beard, c = a.beardC, l = ln(c), i, m = { n: 1 }; if (t === "none") return;
  var y = 154, H = headD(a);
  var mous = "M0 141C-7 137 -16 139 -24 149C-16 151 -7 149 0 147C7 149 16 151 24 149C16 139 7 137 0 141Z";
  function jaw(top, inn, drop, w) {   // beard along the jaw: top = height at the ears, inn = inner edge, drop = below the chin
    var f = FACE[a.face], W = f[0] + 1, ch = f[3] + drop; return "M" + W + " " + top + "C" + [W + 1, 122, f[1] + 11, 142, (w || f[2]) + 18, 162].join(" ") + "C" + [(w || f[2]) + 8, ch - 2, (w || f[2]) * .6, ch, 0, ch].join(" ") + "C" + [-(w || f[2]) * .6, ch, -(w || f[2]) - 8, ch - 2, -(w || f[2]) - 18, 162].join(" ") + "C" + [-f[1] - 11, 142, -W - 1, 122, -W, top].join(" ") + "C" + [-W + 7, 124, -44, 132, -inn, 142].join(" ") + "C" + [-inn + 6, 139, -10, 136, 0, 139].join(" ") + "C" + [10, 136, inn - 6, 139, inn, 142].join(" ") + "C" + [44, 132, W - 7, 124, W, top].join(" ") + "Z";
  }
  function hairy(d, n) { sh(d, c, { g: vg(110, 200, c, dk(c, .22)), w: 2.2, in: function () { var r = rnd(6); for (i = 0; i < (n || 34); i++) { var x = r() * 150 - 75, yy = 112 + r() * 130; line("M" + x + " " + yy + "q".replace("q", "Q") + (x * 1.02) + " " + (yy + 7) + " " + (x * .97) + " " + (yy + 13), al(i % 2 ? dk(c, .4) : lt(c, .25), .5), 1.6); } } }); }
  function mouthHole() { fill("E0 " + (y + 2) + " 23 11", a.skin); mouth(a); }
  function gp(bot, w) { return "M" + -w + " 146C" + [-w - 2, 160, -w * .8, bot - 4, 0, bot].join(" ") + "C" + [w * .8, bot - 4, w + 2, 160, w, 146].join(" ") + "C" + [w - 6, 168, -w + 6, 168, -w, 146].join(" ") + "Z"; }
  switch (t) {
    case "stubble": clip(H, function () { C.fillStyle = al(c, .22); P(jaw(104, 26, 2)); C.fill(); var r = rnd(2); for (i = 0; i < 260; i++) { var x = r() * 140 - 70, yy = 122 + r() * 60; if (Math.abs(x) < 26 && yy < 139) continue; fill("E" + x + " " + yy + " .8 .8", al(c, .5)); } }); mouthHole2(); break;
    case "short": hairy(jaw(100, 27, 4)); mouthHole(); break; case "boxed": hairy(jaw(96, 26, 3, 30)); mouthHole(); break;
    case "full": hairy(jaw(96, 28, 20), 60); mouthHole(); break; case "curly": curls(function (x) { return 1; }); break;
    case "long": hairy(jaw(96, 28, 92, 28), 90); mouthHole(); break; case "point": hairy(jaw(98, 27, 46, 10), 60); mouthHole(); break;
    case "forked": hairy("M66 98C68 128 62 150 48 164C44 200 30 226 18 228C10 220 6 200 0 196C-6 200 -10 220 -18 228C-30 226 -44 200 -48 164C-62 150 -68 128 -66 98C-60 124 -44 134 -28 142C-18 137 18 137 28 142C44 134 60 124 66 98Z", 70); mouthHole(); break;
    case "braided": hairy(jaw(96, 28, 12), 50); mouthHole(); for (i = 0; i < 4; i++) sh("E0 " + (196 + i * 13) + " " + (12 - i * 1.6) + " 8.5", c, { w: 2 }); sh("R-7 246 14 6 3", "#f2c14e", { w: 1.6 }); break;
    case "goatee": sh(gp(188, 20), c, { w: 2 }); break; case "chin": sh(gp(186, 15).replace(/146/g, "160").replace(/168/g, "170"), c, { w: 2 }); break;
    case "vandyke": sh(gp(192, 17), c, { w: 2 }); sh(mous, c, { w: 1.8 }); break; case "circle": hairy("M0 139C-12 135 -24 140 -29 150C-33 172 -20 187 0 188C20 187 33 172 29 150C24 140 12 135 0 139Z", 16); mouthHole(); break;
    case "mous": sh(mous, c, { w: 1.8 }); break; case "chevron": sh("M0 138C-10 135 -22 140 -27 152C-16 153 -8 151 0 150C8 151 16 153 27 152C22 140 10 135 0 138Z", c, { w: 1.8 }); break;
    case "walrus": sh("M0 137C-14 133 -28 142 -31 160C-20 163 -8 156 0 155C8 156 20 163 31 160C28 142 14 133 0 137Z", c, { w: 1.8 }); break;
    case "handle": sh("M0 141C-8 136 -18 140 -26 148C-34 152 -42 146 -38 138C-48 144 -42 160 -28 156C-16 153 -8 149 0 148C8 149 16 153 28 156C42 160 48 144 38 138C42 146 34 152 26 148C18 140 8 136 0 141Z", c, { w: 1.8 }); break;
    case "pencil": line("M-20 148Q-8 141 0 143Q8 141 20 148", c, 3); break;
    case "fu": sh("M0 142C-10 137 -22 142 -28 152C-32 172 -30 196 -28 214C-22 200 -22 172 -20 156C-14 150 -6 148 0 147C6 148 14 150 20 156C22 172 22 200 28 214C30 196 32 172 28 152C22 142 10 137 0 142Z", c, { w: 1.8 }); break;
    case "soul": sh("M-5 166Q0 163 5 166L2 175Q0 177 -2 175Z", c, { w: 1.2 }); break;
    case "strap": case "sides": case "chops": clip(H, function () { var f = FACE[a.face]; both(function () { var d = t === "strap" ? "M70 92C70 126 56 150 " + (f[2] + 14) + " 164C" + (f[2]) + " 178 0 184 -4 184L-4 170C14 170 26 164 " + (f[2] + 6) + " 154C46 140 57 122 59 92Z" : t === "sides" ? "M72 78L72 136L58 134L56 78Z" : "M72 80L72 140Q56 164 34 158Q44 140 54 132L56 80Z"; sh(d, c, { w: 1.6 }); }); }); break;
  }
  function mouthHole2() { fill("E0 " + (y + 1) + " 20 8", al(a.skin, .55)); mouth(a); }
  function curls() { var ps = []; for (i = 0; i <= 16; i++) { var g = Math.PI * i / 16; ps.push([Math.cos(g) * 60, 122 + Math.sin(g) * 58]); ps.push([Math.cos(g) * 44, 134 + Math.sin(g) * 52]); } uni(ps.map(function (p) { return "E" + p[0].toFixed(1) + " " + p[1].toFixed(1) + " 11 11"; }), c); ps.forEach(function (p) { line("M" + (p[0] - 4) + " " + (p[1] + 1) + "Q" + p[0] + " " + (p[1] - 6) + " " + (p[0] + 4) + " " + p[1], al(dk(c, .5), .6), 1.6); }); fill("E0 146 31 20", a.skin); nose(a); sh("M0 141C-7 137 -16 139 -26 150C-16 153 -7 149 0 147C7 149 16 153 26 150C16 139 7 137 0 141Z", c, { w: 1.6 }); mouth(a); }
}
function ears(a) { var s = a.skin; both(function () { sh("M64 92C70 82 83 84 82 102C81 118 74 130 65 126Z", s, { g: rg(66, 104, 22, dk(s, .16), s) }); line("M70 97C76 95 77 106 72 116", al(ln(s), .55), 1.9); }); }
function face(a) {
  var s = a.skin, H = headD(a);
  sh(H, s, { g: SOLID ? rg(0, 96, 118, mix(s, "#ff7a5a", .05), mix(s, "#d2553f", .12), 30) : rg(-16, 70, 122, lt(s, .13), dk(s, .16), 14), in: function () {
    var w = shd(mix(s, "#ff6a4a", .12), .42), l = mix(lt(s, .8), "#fff0dc", .5), b = .14 + .2 * lum(s);
    if (!SOLID) { glow(62, 118, 40, 74, w, .34); glow(-70, 124, 26, 60, w, .2); glow(4, 184, 62, 32, w, .42); glow(-14, 44, 46, 34, l, b * 1.5); } else b *= .5; glow(-37, 121, 21, 15, l, b); glow(35, 121, 19, 14, l, b * .8); glow(-2, 168, 15, 8, l, b);
    both(function () { glow(EX, EY - 6, 30, 21, w, .2); });                                    // the eyes sit a little deeper
  } });
}
function features(a) {
  cheeks(a); if (a.mark !== "cat" && a.mark !== "bunny" && a.mark !== "tiger" && a.mark !== "clown" && a.mark !== "dog") marks(a);
  if (a.mark === "dog") { C.fillStyle = al(mix(a.skin, "#7a4a26", .8), .9); C.beginPath(); C.ellipse(32, 100, 28, 27, 0, 0, 6.3); C.fill(); }
  [1, -1].forEach(function (d) { C.save(); C.translate(d * EX, EY + (a.age === "baby" ? 8 : small(a) ? 3 : 0)); if (d < 0) C.scale(-1, 1); makeup(a, d); drawEye(a, d); makeup2(a, d); C.restore(); C.save(); C.translate(d * (EX + 1), 70 + (a.age === "baby" ? 6 : small(a) ? 2 : 0)); if (d < 0) C.scale(-1, 1); brow(a, d); C.restore(); });
  nose(a); mouth(a); beard(a);
  if (a.mark === "cat" || a.mark === "bunny" || a.mark === "tiger" || a.mark === "clown" || a.mark === "dog") { marks(a); if (a.mark === "bunny") mouth(a); }
}
/* ---------- rhinestones ---------- */
function gem(t, x, y, r, c) {
  var d, l = al(dk(c, .55), .85), w = Math.max(.6, r * .14); C.save();
  switch (t) {
    case "heart": d = heartD(x, y, r); break; case "star": d = starD(x, y, r * 1.12); break; case "drop": d = dropD(x, y, r); break; case "square": d = "R" + (x - r * .82) + " " + (y - r * .82) + " " + r * 1.64 + " " + r * 1.64 + " " + r * .25; break;
    case "diamond": d = "M" + (x - r) + " " + (y - r * .25) + "L" + (x - r * .5) + " " + (y - r * .8) + "L" + (x + r * .5) + " " + (y - r * .8) + "L" + (x + r) + " " + (y - r * .25) + "L" + x + " " + (y + r) + "Z"; break;
    case "moon": d = moonD(x + r * .3, y, r); break; case "butterfly": d = flyD(x, y, r); break;
    case "flower": flower(x, y, r * 1.15, c, lt(c, .75)); C.restore(); return; case "bow": bowT(x, y, r, c); C.restore(); return;
    case "smile": d = "E" + x + " " + y + " " + r + " " + r; sh(d, "#ffd43b", { w: w }); fill("E" + (x - r * .35) + " " + (y - r * .2) + " " + r * .14 + " " + r * .2 + "E" + (x + r * .35) + " " + (y - r * .2) + " " + r * .14 + " " + r * .2, "#4a3200"); line("M" + (x - r * .45) + " " + (y + r * .25) + "Q" + x + " " + (y + r * .75) + " " + (x + r * .45) + " " + (y + r * .25), "#4a3200", r * .16); C.restore(); return;
    default: d = "E" + x + " " + y + " " + r + " " + r;
  }
  P(d); C.fillStyle = rg(x - r * .3, y - r * .35, r * 1.7, lt(c, .75), dk(c, t === "pearl" ? .1 : .3)); C.fill();
  if (t !== "pearl") clip(d, function () { C.fillStyle = al("#ffffff", .38); P("M" + (x - r * 1.2) + " " + (y - r * 1.2) + "L" + (x + r * .5) + " " + (y - r * 1.2) + "L" + (x - r * .3) + " " + y + "L" + (x - r * 1.2) + " " + (y + r * .3) + "Z"); C.fill(); C.fillStyle = al(dk(c, .5), .25); P("M" + x + " " + y + "L" + (x + r * 1.3) + " " + (y - r * .2) + "L" + (x + r * .4) + " " + (y + r * 1.3) + "Z"); C.fill(); });
  line(d, l, w); fill("E" + (x - r * .32) + " " + (y - r * .36) + " " + r * .2 + " " + r * .2, "#fff"); C.restore();
}

/* ---------- hair ---------- */
function f1(v) { return Math.round(v * 10) / 10; }
function smooth(p, open) {      // round curve through points (closed unless open)
  var n = p.length, d = "M" + f1(p[0][0]) + " " + f1(p[0][1]), i, g = function (k) { return open ? p[cl(k, 0, n - 1)] : p[(k + n) % n]; };
  for (i = 0; i < (open ? n - 1 : n); i++) { var a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2); d += "C" + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(f1).join(" "); }
  return d + (open ? "" : "Z");
}
/* f: hairline \u00b7 v: extra volume \u00b7 L: how far the side locks fall \u00b7 w: wave \u00b7 back: what hangs behind \u00b7 over: drawn last, in front of the clothes */
var HAIR = {
  buzz: { f: "slick", buzz: 1 }, wisp: { f: "slick", buzz: 1, thin: 0, wisp: 1, top: "tuft" }, long: { f: "centre", v: 5, L: 330, back: ["fall", 345, 84, 0] }, wavy: { f: "side", v: 8, L: 325, w: 5, back: ["fall", 345, 92, 6] }, curly: { f: "side", v: 12, L: 290, curl: 1, back: ["cloud", 285, 92] },
  bob: { f: "straight", v: 7, L: 176, bob: 1, back: ["fall", 178, 82, 0] }, wavybob: { f: "side", v: 9, L: 186, w: 4, bob: 1, back: ["fall", 188, 88, 5] }, curlybob: { f: "curlyf", v: 10, L: 168, curl: 1, back: ["cloud", 172, 88] }, shoulder: { f: "centre", v: 6, L: 222, back: ["fall", 226, 82, 2] },
  pixie: { f: "side", v: 6, L: 112, bob: 1, tips: 1 }, pony: { f: "slick", v: 3, back: ["pony", 0] }, lowpony: { f: "centre", v: 4, L: 118, back: ["low", 0] }, sidepony: { f: "side", v: 4, L: 118, over: "sidepony" },
  pigtails: { f: "centre", v: 4, L: 112, back: ["pig", 0] }, curlypig: { f: "slick", v: 3, back: ["puffs", 0] }, bun: { f: "slick", v: 3, back: ["bun", 0] }, messybun: { f: "curtain", v: 5, L: 140, thin: 1, back: ["messy", 0] }, spacebuns: { f: "centre", v: 4, L: 116, back: ["space", 0] }, lowbun: { f: "centre", v: 4, L: 114, back: ["lowbun", 0] },
  braids: { f: "centre", v: 4, L: 116, over: "braids" }, sidebraid: { f: "side", v: 6, L: 122, over: "sidebraid" }, boxbraids: { f: "centre", v: 6, ropes: 9, back: ["ropes", 345, 84] }, cornrows: { f: "slick", v: 1, rows: 1, back: ["ropes", 215, 60] }, locs: { f: "side", v: 8, ropes: 7, loc: 1, back: ["ropes", 268, 86] },
  afro: { f: "cloudf", v: 0, back: ["afro", 1] }, bigafro: { f: "cloudf", v: 0, back: ["afro", 1.22] }, halfup: { f: "slick", v: 5, L: 318, back: ["fall", 335, 84, 3], tie: 1 }, halfbun: { f: "slick", v: 4, L: 312, back: ["fall", 330, 82, 3], bun2: 1 }, crown: { f: "slick", v: 3, plait: 1, L: 116 },
  short: { f: "sidem", v: 5, m: 1 }, crop: { f: "crop", v: 6, m: 1 }, quiff: { f: "quiff", v: 5, m: 1, top: "quiff" }, slick: { f: "slick", v: 5, m: 1, rowsb: 1 }, sidepart: { f: "part", v: 6, m: 1 }, spiky: { f: "spike", v: 2, m: 1, top: "spikes" }, curlytop: { f: "slick", v: 0, m: 1, fade: 1, top: "curls" }, mohawk: { f: "slick", fade: 1, v: 0, top: "mohawk" },
  undercut: { f: "quiff", v: 4, m: 1, fade: 1, top: "sweep" }, shaggy: { f: "shag", v: 11, m: 1, L: 128, bob: 1, tips: 1 }, bowl: { f: "bowl", v: 8, L: 98, bob: 1 }, manbun: { f: "slick", v: 3, m: 1, back: ["mbun", 0] }, mullet: { f: "crop", v: 7, m: 1, back: ["fall", 232, 60, 4] }, waves: { f: "slick", buzz: 1, wav: 1 }, flat: { f: "slick", v: 0, m: 1, fade: 1, top: "flat" }, thinning: { f: "thin", v: 2, thin: 2 },
  ringlets: { f: "centre", v: 6, L: 118, back: ["rings", 0] }, hime: { f: "straight", v: 5, L: 335, back: ["fall", 350, 84, 0] }, bubble: { f: "slick", v: 3, back: ["bubble", 0] }, fishtail: { f: "curtain", v: 5, L: 130, over: "fish" }, surfer: { f: "curtain", v: 9, L: 200, w: 5, back: ["fall", 205, 84, 5] }
};
// inner edge of the hair, from the right side (x, y) to the left side. Every entry starts at [63, 98] and ends at [-63, 98]
var LINE = {
  centre: "C66 66 40 46 0 18C-40 46 -66 66 -63 98", side: "C65 62 34 50 -22 17C-46 34 -64 62 -63 98", slick: "C63 58 50 26 0 25C-50 26 -63 58 -63 98", straight: "C61 82 60 74 56 68C40 73 20 74 0 74C-20 74 -40 73 -56 68C-60 74 -61 82 -63 98",
  curtain: "C64 78 50 74 36 62C20 50 8 34 0 20C-8 34 -20 50 -36 62C-50 74 -64 78 -63 98", wispy: "C62 84 58 74 52 66L44 72L38 60L30 70L20 58L10 70L0 60L-10 71L-20 59L-30 70L-38 60L-44 72L-52 66C-58 74 -62 84 -63 98", shortf: "C62 76 60 60 52 48C34 52 14 53 0 53C-14 53 -34 52 -52 48C-60 60 -62 76 -63 98",
  emo: "C62 92 50 96 40 102C10 92 -20 60 -34 20C-50 36 -64 62 -63 98", spike: "C60 70 58 60 52 50L42 62L34 44L24 60L14 42L4 58L-8 41L-18 57L-28 43L-38 59L-50 48C-58 60 -60 70 -63 98", sidem: "C62 74 60 60 52 48C30 50 -4 46 -34 30C-48 44 -61 66 -63 98", part: "C62 70 58 54 50 44C24 46 -14 40 -36 24C-50 40 -61 66 -63 98",
  crop: "C61 74 58 60 52 48L40 54L30 46L18 54L6 47L-6 54L-18 46L-30 54L-41 47L-52 50C-58 60 -61 74 -63 98", quiff: "C62 70 58 44 46 32C20 24 -20 24 -46 32C-58 44 -62 70 -63 98", shag: "C62 86 58 80 54 74L46 84L40 64L28 78L16 58L4 74L-10 56L-20 74L-32 58L-42 80L-50 66C-58 78 -61 86 -63 98", bowl: "C62 82 60 74 57 66C30 70 -30 70 -57 66C-60 74 -62 82 -63 98", thin: "C64 78 64 66 62 58C60 40 58 30 60 26C20 -20 -20 -20 -60 26C-58 30 -60 40 -62 58C-64 66 -64 78 -63 98", cloudf: "C62 70 50 34 0 32C-50 34 -62 70 -63 98", curlyf: "C62 84 60 74 56 66C46 78 36 72 32 64C24 76 12 72 8 62C0 74 -12 72 -16 62C-24 76 -36 72 -40 62C-46 74 -54 72 -57 66C-60 74 -62 84 -63 98"
};
var PARTX = { side: -22, emo: -34, sidem: -34, part: -36, straight: 0 };
function hairOf(a) { var s = HAIR[a.hair]; if (!s) return null; s = Object.assign({}, s); if (a.fringe !== "auto" && s.f !== "thin") s.f = a.fringe === "none" ? (s.L > 100 && !s.m ? "centre" : "slick") : a.fringe; return s; }
function hatHides(a) { return { hijab: 2, turban: 2, space: 1, dino: 1, beanie: 1, pom: 1, cap: 1, back: 1, bucket: 1, sun: 1, cowboy: 1, top: 1, fedora: 1, santa: 1, witch: 1, pirate: 1, hard: 1, helmet: 1, chef: 1, viking: 1, grad: 1, beret: 1, bandana: 1 }[a.hat] || 0; }
/* Where hair may show under a hat that covers it: [y of the rim at the sides, half the width of the hat there, how much lower the middle is]. Above that line and
   beside the hat there is no hair at all, whatever the style: from the side the hair behind the head used to stick out past the hat (/edits c18fe7b551a8). */
var RIM = { cap: [36, 72], back: [31, 72], beanie: [44, 74], pom: [44, 74], bucket: [40, 74], sun: [31, 100], cowboy: [32, 84], beret: [22, 66], top: [26, 80], fedora: [27, 84], santa: [38, 74], witch: [27, 92], pirate: [22, 84], hard: [33, 78], helmet: [36, 76], chef: [30, 64], grad: [30, 64], viking: [38, 74], bandana: [40, 72] };
function underHat(a, fn) {
  if (hatHides(a) !== 1) return fn(); var r = RIM[a.hat], d;
  if (a.hat === "space") d = "E0 92 90 90"; else if (a.hat === "dino") d = "M-80 104C-90 10 -50 -30 0 -30C50 -30 90 10 80 104L84 190L400 200L400 900L-400 900L-400 200L-84 190Z";
  else if (r) d = "M" + -r[1] + " " + r[0] + "Q0 " + (r[0] - 16) + " " + r[1] + " " + r[0] + "Q" + (r[1] + 26) + " " + (r[0] + 12) + " " + (r[1] + 40) + " " + (r[0] + 52) + "L400 900L-400 900L" + (-r[1] - 40) + " " + (r[0] + 52) + "Q" + (-r[1] - 26) + " " + (r[0] + 12) + " " + -r[1] + " " + r[0] + "Z";
  if (d) clip(d, fn); else fn();
}
function hgrad(a, y1) { var c = a.hairC, e = a.hairC2 === a.hairC ? dk(c, .16) : a.hairC2, g = C.createLinearGradient(0, -10, 0, y1); g.addColorStop(0, lt(c, .05)); g.addColorStop(a.hairC2 === c ? .5 : .42, c); g.addColorStop(1, e); return g; }
function SCALE_() { var T = C.getTransform && C.getTransform(); return T ? Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)) : 0; }
function strands(c, list, w) {
  // fine hairs between two neighbouring lines, so that it reads as hair and not as a painted lid
  if (SCALE_() > .7) for (var i = 0; i < list.length - 1; i++) for (var q = 1; q < 3; q++) { var a = parse(list[i]), b = list[i + q] && parse(list[i + q]); if (!b || a.length !== b.length || !a.every(function (z, k) { return z[0] === b[k][0]; })) continue; var far = 0; a.forEach(function (z, k) { for (var n = 1; n < z.length; n++) far = Math.max(far, Math.abs(z[n] - b[k][n])); }); if (far > 46) continue;
    var m = Math.max(2, Math.round(far / 2.6)); for (var t = 1; t < m; t++) { var f = t / m, seed = (i * 31 + t * 17) % 7; C.beginPath(); a.forEach(function (z, k) { var y = b[k], v = z.map(function (n, h) { return h ? n + (y[h] - n) * f : n; }); if (v[0] === "M") C.moveTo(v[1], v[2]); else if (v[0] === "C") C.bezierCurveTo(v[1], v[2], v[3], v[4], v[5], v[6]); else if (v[0] === "Q") C.quadraticCurveTo(v[1], v[2], v[3], v[4]); else if (v[0] === "L") C.lineTo(v[1], v[2]); }); C.strokeStyle = al(seed % 2 ? shd(c, .4) : lt(c, .4), .16 + seed * .025); C.lineWidth = .8 + (seed % 3) * .35; C.lineCap = "round"; C.stroke(); }
    break; }
  if (SOLID) w = 1.2; list.forEach(function (d, i) { line(d, al(i % 3 ? dk(c, .42) : lt(c, .4), i % 3 ? .34 : .42), w || 2); }); }
function outer(v, y) { return "C" + [-68 - v, y - 40, -70 - v, 40, -52 - v * .7, 14 - v * .5].join(" ") + "C" + [-38 - v * .4, -8 - v, -18, -12 - v, 0, -12 - v].join(" ") + "C" + [18, -12 - v, 38 + v * .4, -8 - v, 52 + v * .7, 14 - v * .5].join(" ") + "C" + [70 + v, 40, 68 + v, y - 40, 63, 98].join(" "); }
function shine(v, c) { if (SOLID) return;      // gloss: a broad soft light on the upper left and a curved band of light, broken into locks
  var l = lt(c, .6), k = .34 + .26 * lum(c), i; glow(-24, 10 - v * .5, 46, 30, l, k); glow(64 + v, 74, 24, 74, shd(c, .5), .45); glow(-74 - v, 96, 16, 60, shd(c, .5), .3);
  for (i = -8; i < 9; i++) { var x = i * 6.4 - 4, y = 16 - v * .5 + i * i * .42, h = 7 + ((i * 7 + 70) % 5) * 1.5; at(x, y, i * .085, 1, function () { glow(0, 0, 3.7, h, l, k * (i < 3 ? 1.05 : .6)); }); }
}
function bunAt(x, y, r, a, seed) {
  var c = a.hairC; sh(blob(x, y, r * 1.06, 11, seed || 3, .1), c, { g: rg(x - r * .3, y - r * .4, r * 1.6, lt(c, .16), dk(c, .25)), in: function () { strands(c, ["M" + (x - r * .8) + " " + (y + r * .3) + "Q" + x + " " + (y - r * 1.1) + " " + (x + r * .8) + " " + (y + r * .2), "M" + (x - r * .6) + " " + (y + r * .6) + "Q" + (x - r * .1) + " " + (y - r * .5) + " " + (x + r * .6) + " " + (y + r * .5), "M" + (x - r * .3) + " " + (y + r * .8) + "Q" + x + " " + y + " " + (x + r * .5) + " " + (y + r * .8)]); } });
}
function cloud(pts, r, a, y1) { var c = a.hairC, g = hgrad(a, y1 || 200); uni(pts.map(function (p, i) { var q = r * (.86 + (i * 7 % 5) * .07); return "E" + f1(p[0]) + " " + f1(p[1]) + " " + f1(q) + " " + f1(q); }), c, { g: g }); pts.forEach(function (p, i) { line("M" + f1(p[0] - r * .45) + " " + f1(p[1] + r * .1) + "Q" + f1(p[0]) + " " + f1(p[1] - r * .7) + " " + f1(p[0] + r * .4) + " " + f1(p[1]) + "Q" + f1(p[0] + r * .3) + " " + f1(p[1] + r * .4) + " " + f1(p[0]) + " " + f1(p[1] + r * .2), al(i % 3 ? dk(c, .45) : lt(c, .35), .5), 1.7); }); }
function braid(pts, w, a, tie) {      // plait along points
  var c = a.hairC, n = pts.length, i; for (i = 0; i < n; i++) { var p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)], an = Math.atan2(q[1] - o[1], q[0] - o[0]), k = w * (1 - i / n * .42), cc = a.hairC2 === c ? c : mix(c, a.hairC2, i / n);
    at(p[0], p[1], an - Math.PI / 2, 1, function () { sh("M0 " + -k * .55 + "C" + [k * .5, -k * .95, k * 1.25, -k * .3, k * .98, k * .35].join(" ") + "C" + [k * .7, k * .85, k * .2, k * .75, 0, k * .9].join(" ") + "C" + [-k * .2, k * .75, -k * .7, k * .85, -k * .98, k * .35].join(" ") + "C" + [-k * 1.25, -k * .3, -k * .5, -k * .95, 0, -k * .55].join(" ") + "Z", cc, { w: 2, g: rg(-k * .3, -k * .3, k * 1.6, lt(cc, .14), dk(cc, .2)) }); line("M0 " + -k * .4 + "L0 " + k * .7, al(dk(c, .5), .7), 1.6); line("M" + k * .35 + " " + -k * .35 + "Q" + k * .62 + " 0 " + k * .4 + " " + k * .45 + "M" + -k * .35 + " " + -k * .35 + "Q" + -k * .62 + " 0 " + -k * .4 + " " + k * .45, al(dk(c, .4), .5), 1.3); }); }
  var e = pts[n - 1]; sh("M" + (e[0] - 5) + " " + (e[1] + 6) + "Q" + (e[0] - 10) + " " + (e[1] + 24) + " " + e[0] + " " + (e[1] + 32) + "Q" + (e[0] + 10) + " " + (e[1] + 24) + " " + (e[0] + 5) + " " + (e[1] + 6) + "Z", a.hairC2, { w: 2 }); sh("R" + (e[0] - 7) + " " + (e[1] + 3) + " 14 8 3.5", tie || a.hatC, { w: 1.8 });
}
function tail(pts, ws, a, y1) { var l = limb(pts, ws, 0, 1, 0, { cap: 1.8 }), c = a.hairC; sh(l.d, c, { g: hgrad(a, y1 || 260), in: function () { var i, k, s = []; for (k = -2; k < 3; k++) { var d = ""; for (i = 0; i < l.l.length; i += 3) { var t = .5 + k * .19; d += (i ? "L" : "M") + f1(l.l[i][0] * t + l.r[i][0] * (1 - t)) + " " + f1(l.l[i][1] * t + l.r[i][1] * (1 - t)); } s.push(d); } strands(c, s); } }); }
function ropes(L, W, a, loc, front) {
  var c = a.hairC, n = front ? 3 : 9, i, j; for (i = 0; i < n; i++) both(function (s) { var x0 = front ? 58 + i * 7 : 8 + i * 8.4, x1 = front ? 62 + i * 9.5 : 6 + i * (W / 8.6), y0 = front ? 70 - i * 8 : 60, y1 = L - (i * 37 % 26) - (front ? 10 : 0), w = loc ? 6.4 : 4.6; line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), ln(c), w * 2 + 3.4); var cc = i % 4 === 2 && a.hairC2 !== c ? a.hairC2 : c; line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), cc, w * 2 - 1); C.save(); C.setLineDash(loc ? [2, 9] : [1.5, 6]); line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), al(dk(cc, .5), .6), w * 1.5, "butt"); C.restore(); if (!loc && i % 2) sh("R" + (x1 - 5.5) + " " + (y1 - 14) + " 11 9 2", a.neckC, { w: 1.4 }); });
}
function hairBack(a) { underHat(a, function () { hairBack1(a); }); }
function hairBack1(a) {
  var s = hairOf(a), c = a.hairC, i, hid = hatHides(a); if (!s || hid > 1) return; var b = s.back; if (!b) return; var L = b[1], W = b[2], w = b[3] || 0, p;
  switch (b[0]) {
    case "fall":
      p = [[0, -14], [44, -8], [70, 34], [78, 100]]; var n = Math.round((L - 100) / 34), r = []; for (i = 1; i <= n; i++) p.push([W + (i % 2 ? w : -w) + (w ? 0 : Math.sin(i / n * 3) * 4) - (i === n ? 10 : 0), 100 + (L - 100) * i / n]);
      for (i = 5; i > -6; i--) p.push([i * W / 7, L + 10 + (i & 1 ? 6 : 0) + (w ? 4 : 0)]); for (i = 3 + n; i > 0; i--) p.push([-p[i][0], p[i][1]]);
      sh(smooth(p), c, { g: hgrad(a, L), in: function () { var z = []; for (i = -8; i < 9; i++) z.push(smooth([[i * 8, 20], [i * W / 8.4 + 3, 120], [i * W / 9 + (w ? (i & 1 ? 5 : -5) : 0), (120 + L) / 2], [i * W / 8.6, L + 10]], 1)); strands(c, z); C.fillStyle = al(dk(c, .6), .22); C.fillRect(-60, 100, 120, 110); } }); break;
    case "cloud": p = []; for (i = 0; i < 9; i++) { var y = 12 + i * (L - 12) / 8; both1(p, 62 + Math.sin(i / 8 * 3.1) * (W - 62) + (i & 1 ? 5 : 0), y); both1(p, 34, y); } p.push([0, L], [0, L - 30], [0, 0]); cloud(p, 22, a, L); break;
    case "afro": i = b[1]; p = []; var k; for (k = 0; k < 20; k++) { var g = k / 20 * 6.283; p.push([Math.cos(g) * 84 * i, 52 + Math.sin(g) * 78 * i - (i - 1) * 40]); } for (k = 0; k < 12; k++) { g = k / 12 * 6.283; p.push([Math.cos(g) * 52 * i, 50 + Math.sin(g) * 48 * i - (i - 1) * 40]); } cloud(p, 23 * i, a, 180); break;
    case "pony": if (hid) { tail([[46, 52], [84, 54], [104, 100], [94, 170], [100, 232]], [11, 19, 23, 19, 6], a, 240); sh("E78 54 8 13", a.hatC, { w: 2 }); break; } tail([[6, -8], [58, -28], [96, 40], [88, 130], [98, 210]], [12, 21, 25, 21, 7], a, 220); sh("R-15 -24 30 13 6", a.hatC, { w: 2 }); break;
    case "low": tail([[0, 150], [40, 190], [66, 260], [58, 340]], [14, 19, 18, 6], a, 340); break;
    case "pig": both(function () { tail([[64, 62], [98, 78], [108, 160], [96, 236]], [9, 21, 21, 6], a, 240); sh("E70 62 8 11", a.hatC, { w: 2 }); }); break;
    case "puffs": if (hid) { [1, -1].forEach(function (d) { p = []; for (var k = 0; k < 9; k++) { var g = k / 9 * 6.283; p.push([d * 88 + Math.cos(g) * 22, 84 + Math.sin(g) * 22]); } p.push([d * 88, 84]); cloud(p, 14, a, 120); }); break; } [1, -1].forEach(function (d) { p = []; for (var k = 0; k < 9; k++) { var g = k / 9 * 6.283; p.push([d * 62 + Math.cos(g) * 24, -4 + Math.sin(g) * 24]); } p.push([d * 62, -4]); cloud(p, 15, a, 60); }); break;
    case "bun": if (!hid) { bunAt(0, -30, 29, a, 5); sh("R-19 -13 38 9 4", a.hatC, { w: 1.8 }); } break;
    case "messy": if (!hid) { bunAt(4, -29, 32, a, 9); [[-26, -48, -40, -58], [32, -52, 46, -60], [4, -58, 10, -72], [36, -24, 52, -24], [-28, -24, -42, -20]].forEach(function (q) { line("M" + q[0] + " " + q[1] + "Q" + (q[0] + q[2]) / 2 + " " + (q[1] - 10) + " " + q[2] + " " + q[3], c, 4); }); } break;
    case "space": if (!hid) { bunAt(47, -13, 25, a, 5); bunAt(-47, -13, 25, a, 7); } break;
    case "lowbun": bunAt(0, 176, 34, a, 4); break; case "mbun": if (!hid) bunAt(0, -20, 19, a, 6); break;
    case "ropes": ropes(L, W, a, s.loc); break;
    case "rings": [30, 50, 70, 86].forEach(function (x, j) { both(function () { for (i = 0; i < 9 - (j === 3 ? 1 : 0); i++) sh("E" + (x + (i & 1 ? 3 : -2)) + " " + (104 + i * 19 - j * 4) + " " + (12 - i * .45) + " 10", mix(c, a.hairC2, i / 9), { w: 2 }); }); }); break;
    case "bubble": if (hid) { [[96, 74, 22], [104, 122, 22], [102, 170, 19], [100, 210, 14]].reverse().forEach(function (q, i) { bunAt(q[0], q[1], q[2], a, i + 2); }); [[78, 58], [101, 98], [104, 147], [101, 191]].forEach(function (z) { sh("R" + (z[0] - 9) + " " + (z[1] - 4) + " 18 8 4", a.hatC, { w: 1.7 }); }); break; } for (i = 4; i >= 0; i--) { var q = [[70, -16, 22], [96, 28, 24], [104, 80, 23], [102, 130, 20], [100, 172, 15]][i]; bunAt(q[0], q[1], q[2], a, i + 2); } [[84, 4], [101, 54], [104, 106], [101, 153]].forEach(function (z) { sh("R" + (z[0] - 9) + " " + (z[1] - 4) + " 18 8 4", a.hatC, { w: 1.7 }); }); sh("M10 -14Q40 -34 62 -24L58 -8Q34 -12 14 4Z", c, { w: 2 }); break;
  }
}
function both1(p, x, y) { p.push([x, y], [-x, y]); }
function hairFront(a, only) { underHat(a, function () { hairFront1(a, only); }); }
function hairFront1(a, only) {      // only 1 = just the shaved hair painted on the skin, 2 = everything but that (10-solid.js)
  var s = hairOf(a), c = a.hairC, i, hid = hatHides(a); if (!s || hid > 1) return; var v = hid ? Math.min(2, s.v || 0) : s.v || 0, f = LINE[s.f] || LINE.slick, px = PARTX[s.f] || 0;
  if (only === 1 && !(s.buzz || s.fade)) return;
  if (only === 2 && s.buzz && !s.wisp) return;
  if ((s.buzz || s.fade) && only !== 2) { clip(headD(a), function () { P("M63 98" + LINE.slick + "L-90 98L-90 -20L90 -20L90 98Z"); C.fillStyle = al(c, s.wisp ? .3 : s.fade ? .5 : .72); C.fill(); if (s.wav) for (i = 0; i < 5; i++) line("M-60 " + (12 + i * 11) + "Q-45 " + (4 + i * 11) + " -30 " + (10 + i * 7) + "T".replace("T", "Q") + "-15 " + (14 + i * 5) + " 0 " + (6 + i * 5) + "Q15 " + (14 + i * 5) + " 30 " + (10 + i * 7) + "Q45 " + (4 + i * 11) + " 60 " + (12 + i * 11), al(dk(c, .5), .6), 2); }); line("M63 98" + LINE.slick, al(dk(c, .3), .35), 1.6); if (!s.top || hid || only === 1) return; }
  if (s.fade || s.wisp) return tops(a, s, hid);
  if (s.f === "thin") { both(function () { sh("M61 100C62 82 62 66 57 46C70 44 80 62 77 88C76 98 70 108 66 106Q62 104 61 100Z", c, { w: 2, g: hgrad(a, 110) }); }); for (i = -4; i < 5; i++) line("M" + i * 9 + " " + (3 + i * i * .7) + "Q" + (i * 9 + 6) + " " + (-9 + i * i * .5) + " " + (i * 9 + 13) + " " + (1 + i * i * .8), al(c, .75), 1.8); return; }
  if (s.top && !hid) tops(a, s, 0, 1);
  if (s.f === "cloudf") { var cc = []; for (i = 0; i <= 10; i++) { var g = Math.PI + Math.PI * i / 10; cc.push([Math.cos(g) * 62, 76 + Math.sin(g) * 56]); } for (i = 0; i <= 8; i++) { g = Math.PI + Math.PI * i / 8; cc.unshift([Math.cos(g) * 58, 48 + Math.sin(g) * 52]); } cloud(cc, 16, a, 180); return; }
  if (s.ropes) ropes(HAIR[a.hair].back[1] - 24, 0, a, s.loc, 1);
  if (s.curl) { var cp = []; for (i = 0; i < 7; i++) both1(cp, 70 + (i & 1 ? 6 : 0) + Math.min(16, i * 4), 70 + i * (s.L - 80) / 6.4); cloud(cp, 16, a, s.L); }
  // the cap: outer edge, then the hairline
  var L = s.L || 100, lock = L > 100 ? L : 0, ds;
  if (!lock || s.curl) ds = "M-63 98" + outer(v, 98) + f + "Z";
  else {
    var x = s.thin ? 4 : 0, w = s.w || 0, o = [], q = [], n = Math.max(2, Math.round((L - 98) / 32)), b = s.bob, wb = b ? 74 + v : 78 + v;
    for (i = 1; i <= n; i++) { var t = i / n, yy = 98 + (L - 98) * t; o.push([(s.thin ? 72 : wb) - (b && !s.tips ? t * t * 9 : t * t * (L > 250 ? 16 : 8)) + (i % 2 ? w : -w), yy]); q.push([(s.thin ? 68 : (b ? 62 - t * 10 : 65 - Math.min(1, t * 1.5) * (L > 200 ? 17 : 6))) + (i % 2 ? w * .7 : -w * .7), yy + (b ? -4 : -8) - (i === n ? 6 : 0)]); }
    var R = smooth([[52 + v * .7, 14 - v * .5], [68 + v, 56]].concat(o), 1).replace(/^M[-\d.]+ [-\d.]+/, ""), tip = o[n - 1], back = smooth([tip].concat(q.reverse()).concat([[63, 98]]), 1).replace(/^M[-\d.]+ [-\d.]+/, "");
    var half = "M0 " + (-12 - v) + "C" + [18, -12 - v, 38 + v * .4, -8 - v, 52 + v * .7, 14 - v * .5].join(" ") + R + back;
    ds = half; // right half + hairline + mirrored left half
    var lp = [[-63, 98]].concat(q.slice().reverse().map(function (z) { return [-z[0], z[1]]; })).concat([[-tip[0], tip[1]]]), up = o.slice().reverse().map(function (z) { return [-z[0], z[1]]; }).concat([[-68 - v, 56], [-52 - v * .7, 14 - v * .5]]);
    ds += f + smooth(lp, 1).replace(/^M[-\d.]+ [-\d.]+/, "") + smooth(up, 1).replace(/^M[-\d.]+ [-\d.]+/, "") + "C" + [-38 - v * .4, -8 - v, -18, -12 - v, 0, -12 - v].join(" ") + "Z";
  }
  // a little shadow on the forehead
  clip(headD(a), function () { [[9, .1], [6.5, .13], [4, .17]].forEach(function (q) { C.save(); C.translate(q[0] * .35, q[0]); fill(ds, al(dk(a.skin, .6), q[1])); C.restore(); }); });
  sh(ds, c, { p: .62, g: hgrad(a, Math.max(150, L)), in: function () {
    var z = [], e = Math.max(L, 100), bang = /straight|shortf|bowl|wispy|crop|spike|shag/.test(s.f);
    if (s.rows) for (i = -5; i < 6; i++) line("M" + i * 6 + " 30Q" + i * 10 + " 0 " + i * 13 + " -16", dk(c, .5), 3);
    else if (bang) for (i = -6; i < 7; i++) z.push("M" + i * 2 + " " + (-8 - v) + "Q" + i * 9 + " 20 " + i * 9.2 + " 76");
    else if (s.f === "slick" || s.f === "quiff" || s.f === "cloudf") for (i = -6; i < 7; i++) z.push("M" + i * 9.6 + " " + (28 + i * i * 1.5) + "Q" + i * 9 + " " + (6 + i * i * .5) + " " + i * 5 + " " + (-12 - v));
    else for (i = 0; i < 6; i++) { z.push("M" + px + " " + (10 - i * 3) + "C" + [px + 20 + i * 4, 18 - i * 3, 60 + i * 2, 50 - i * 6, 64 + i * 2.6, 104].join(" ")); z.push("M" + px + " " + (10 - i * 3) + "C" + [px - 18 - i * 4, 18 - i * 3, -60 - i * 2, 50 - i * 6, -64 - i * 2.6, 104].join(" ")); }
    if (lock && !s.curl) for (i = 0; i < 5; i++) { var h = function (d) { return smooth([[d * (65 + i * 2.6), 100], [d * (60 + i * 4.6 + (s.w ? 4 : 0)), 100 + (e - 100) * .33], [d * (54 + i * 6 - (s.w ? 4 : 0)), 100 + (e - 100) * .66], [d * (50 + i * 6), e]], 1); }; z.push(h(1), h(-1)); }
    strands(c, z); if (!s.rows) shine(v, c);
  } });
  if (/centre|side|part|emo/.test(s.f) && !hid) line("M" + px + " 18Q" + px * .9 + " 4 " + px * .7 + " " + (-10 - v * .9), al(dk(c, .55), .75), 2);
  if (s.f === "curlyf") cloud([[-48, 40], [-28, 44], [-8, 46], [12, 46], [32, 44], [50, 40], [-38, 22], [-14, 24], [12, 24], [38, 22]], 14, a, 120);
  if (s.plait && !hid) { var bp = []; for (i = 0; i <= 10; i++) { g = Math.PI * 1.06 + Math.PI * .88 * i / 10; bp.push([Math.cos(g) * 66, 62 + Math.sin(g) * 62]); } bp.forEach(function (q, j) { var an = Math.PI * 1.06 + Math.PI * .88 * j / 10; at(q[0], q[1], an + Math.PI, 1, function () { sh("M-10 -8C-4 -14 10 -10 11 0C12 8 2 12 -6 9C-14 6 -14 -3 -10 -8Z", c, { w: 2 }); line("M-6 -4Q2 0 7 5", al(dk(c, .5), .6), 1.6); }); }); }
  if (s.tie && !hid) { sh("E0 -14 11 7", a.hatC, { w: 2 }); } if (s.bun2 && !hid) bunAt(0, -24, 22, a, 5);
}
function tops(a, s, hid, under) {
  var c = a.hairC, i, p; if (hid) return;
  switch (s.top) {
    case "tuft": [[0, 0], [-9, 3], [8, 3]].forEach(function (q, i) { sh("M" + (-7 + q[0]) + " " + (10 + q[1]) + "C" + (-10 + q[0]) + " -10 " + (2 + q[0]) + " " + (-26 + q[1]) + " " + (15 + q[0]) + " " + (-20 + i * 3) + "C" + (22 + q[0]) + " -14 " + (15 + q[0]) + " -6 " + (9 + q[0]) + " -10C" + (3 + q[0]) + " -10 " + (3 + q[0]) + " 2 " + (6 + q[0]) + " " + (10 + q[1]) + "Z", c, { g: vg(-26, 12, lt(c, .12), c) }); }); break;
    case "quiff": sh("M-50 34C-64 8 -44 -18 -14 -24C16 -36 52 -26 56 4C58 18 54 28 48 34C30 22 -20 20 -50 34Z", c, { g: hgrad(a, 60), in: function () { strands(c, [0, 1, 2, 3, 4, 5].map(function (i) { return "M" + (-42 + i * 15) + " 30C" + (-50 + i * 17) + " 0 " + (-20 + i * 14) + " -20 " + (4 + i * 11) + " -30"; })); } }); break;
    case "sweep": sh("M-56 40C-66 10 -42 -14 -10 -18C30 -24 66 -10 64 30C62 44 58 48 54 52C40 34 0 26 -56 40Z", c, { g: hgrad(a, 60), in: function () { strands(c, [0, 1, 2, 3, 4, 5, 6].map(function (i) { return "M-52 " + (36 - i * 7) + "C-20 " + (6 - i * 5) + " 30 " + (4 - i * 4) + " 62 " + (44 - i * 9); })); shine(0, c); } }); break;
    case "spikes": p = "M-66 60"; [[-84, 22], [-56, 22], [-66, -14], [-38, 0], [-36, -34], [-14, -10], [2, -42], [14, -12], [38, -34], [40, -1], [68, -14], [57, 22], [84, 24], [66, 60]].forEach(function (q) { p += "L" + q[0] + " " + q[1]; }); sh(p + "Q0 10 -66 60Z", c, { g: hgrad(a, 60) }); break;
    case "curls": p = []; for (i = 0; i < 7; i++) p.push([-48 + i * 16, 18 - Math.sin(i / 6 * 3.14) * 6]); for (i = 0; i < 6; i++) p.push([-40 + i * 16, 0 - Math.sin(i / 5 * 3.14) * 7]); for (i = 0; i < 4; i++) p.push([-24 + i * 16, -16]); cloud(p, 12.5, a, 60); break;
    case "mohawk": p = "M-15 34"; [[-20, 6], [-24, -22], [-14, -18], [-14, -44], [-3, -30], [0, -56], [5, -30], [16, -44], [14, -18], [25, -22], [20, 6], [15, 34]].forEach(function (q) { p += "L" + q[0] + " " + q[1]; }); sh(p + "Q0 40 -15 34Z", c, { g: vg(-56, 34, a.hairC2, c) }); break;
    case "flat": sh("M-66 60C-72 20 -68 -14 -62 -34Q0 -46 62 -34C68 -14 72 20 66 60C40 20 -40 20 -66 60Z", c, { g: hgrad(a, 60) }); break;
  }
}
function hairOver(a) { underHat(a, function () { hairOver1(a); }); }
function hairOver1(a) {     // plaits that lie over the clothes
  var s = hairOf(a), i, p; if (!s || !s.over || hatHides(a) > 1) return; function run(x0, y0, x1, y1, n, bend) { var r = []; for (var i = 0; i < n; i++) { var t = i / (n - 1); r.push([x0 + (x1 - x0) * t + Math.sin(t * 3.14) * bend, y0 + (y1 - y0) * t]); } return r; }
  if (s.over === "braids") { braid(run(66, 128, 52, 300, 10, 8), 13, a); braid(run(-66, 128, -52, 300, 10, -8), 13, a); }
  if (s.over === "sidebraid") braid(run(60, 138, 40, 320, 10, 12), 17, a); if (s.over === "fish") { braid(run(58, 140, 30, 372, 14, 16), 17, a); }
  if (s.over === "sidepony") { tail([[62, 112], [76, 160], [60, 230], [66, 300]], [10, 20, 20, 5], a, 300); sh("E64 118 9 8", a.hatC, { w: 2 }); }
}

/* ---------- clothes. n = neckline, sl = sleeve end (0-1 along the arm), se = sleeve width, hem = lower edge, e = ease, fit = extra at the waist, d = details ---------- */
var TOP = {
  base: { n: "tank", sl: 0, hem: 372, e: 2 }, tee: { n: "crew", sl: .3, se: 5, hem: 398, e: 5, fit: 5, d: "rib" }, vneck: { n: "v", sl: .3, se: 4, hem: 396, e: 4, fit: 3, d: "rib" }, longtee: { n: "crew", sl: .97, se: 3, hem: 396, e: 4, fit: 3, d: "rib cuff" }, tank: { n: "tank", sl: 0, hem: 392, e: 3, fit: 3, d: "rib" }, crop: { n: "crew", sl: .3, se: 6, hem: 352, e: 6, fit: 8, d: "rib" },
  hoodie: { n: "crew", sl: .96, se: 7, hem: 402, e: 9, fit: 13, d: "hood pouch cuff band strings" }, sweat: { n: "crew", sl: .96, se: 6, hem: 400, e: 8, fit: 12, d: "rib cuff band" }, sweater: { n: "crew", sl: .97, se: 7, hem: 404, e: 8, fit: 11, d: "rib cuff band knit" }, turtle: { n: "crew", sl: .97, se: 3.5, hem: 396, e: 4, fit: 3, d: "turtle cuff" },
  shirt: { n: "crew", sl: .97, se: 4, hem: 402, e: 5, fit: 7, d: "collar buttons cuff pocket" }, polo: { n: "crew", sl: .32, se: 5, hem: 397, e: 5, fit: 5, d: "collar placket" }, blouse: { n: "v", sl: .92, se: 7, hem: 384, e: 5, fit: 6, d: "peter buttons cuff" }, puff: { n: "square", sl: .26, se: 11, hem: 366, e: 3, fit: 1, d: "rib" }, tie: { n: "crew", sl: .97, se: 4, hem: 380, e: 4, fit: 4, tuck: 1, d: "collar buttons cuff tie" }, bow: { n: "crew", sl: .97, se: 4, hem: 380, e: 4, fit: 4, tuck: 1, d: "collar buttons cuff bow" },
  flannel: { n: "crew", sl: .97, se: 5, hem: 406, e: 6, fit: 9, pat: "plaid", d: "collar buttons cuff pocket" }, raglan: { n: "crew", sl: .62, se: 5, hem: 398, e: 5, fit: 5, sc: 1, d: "rib raglan" }, ringer: { n: "crew", sl: .3, se: 5, hem: 397, e: 5, fit: 4, d: "rib cuff" }, henley: { n: "crew", sl: .97, se: 3.5, hem: 396, e: 4, fit: 4, d: "rib placket" }, peplum: { n: "scoop", sl: .28, se: 4, hem: 400, e: 3, flare: 20, d: "waist" },
  ruffle: { n: "scoop", sl: 0, hem: 390, e: 4, fit: 5, d: "ruffle" }, off: { n: "wide", sl: .62, se: 7, hem: 388, e: 4, fit: 5, d: "frill" }, square: { n: "square", sl: .3, se: 5, hem: 388, e: 3, fit: 1, d: "rib" }, waistcoat: { n: "v", sl: .97, se: 4, hem: 388, e: 4, fit: 2, sleeveC: "#ffffff", d: "vest" }, sailor: { n: "v", sl: .32, se: 6, hem: 380, e: 5, fit: 6, d: "sailor" }, sport: { n: "tank", sl: 0, hem: 378, e: 1, d: "rib sport" }, swim: { n: "crew", sl: .34, se: 2, hem: 384, e: 1, d: "side" },
  pyjama: { n: "v", sl: .95, se: 7, hem: 404, e: 7, fit: 10, d: "collar buttons cuff pocket" }, hawaii: { n: "v", sl: .34, se: 8, hem: 402, e: 7, fit: 11, pat: "flowers", d: "collar buttons" }, chef: { n: "crew", sl: .97, se: 5, hem: 404, e: 6, fit: 8, d: "mandarin double" }, scrub: { n: "v", sl: .32, se: 7, hem: 402, e: 7, fit: 10, d: "rib pocket" }, ninja: { n: "v", sl: .9, se: 9, hem: 408, e: 6, fit: 8, d: "wrap belt" }, hero: { n: "crew", sl: .97, se: 2, hem: 396, e: 2, d: "emblem belt" }, space: { n: "crew", sl: .97, se: 9, hem: 402, e: 10, fit: 14, d: "ring panel cuff" },
  tunic: { n: "v", sl: .8, se: 7, hem: 446, e: 6, fit: 9, flare: 8, d: "rib" }, kurta: { n: "crew", sl: .96, se: 5, hem: 500, e: 6, fit: 9, flare: 6, d: "mandarin placket trim" }, embroid: { n: "scoop", sl: .5, se: 9, hem: 388, e: 6, fit: 8, d: "embroid" }, vest2: { n: "crew", sl: 0, hem: 400, e: 8, fit: 11, d: "hood pouch band strings" }, stripeT: { n: "crew", sl: .3, se: 5, hem: 398, e: 5, fit: 5, d: "rib block" }
};
function topD(M, t) {
  var e = t.e || 0, w = M.wa + e + (t.fit || 0), h = M.hp + e + (t.flare || 0), hem = t.hem, s = [], y0, c = M.ch + e, sh = M.sh;
  if (t.n === "v") { y0 = 240; s.push([6, 232, 18, 214, 21, 198]); } else if (t.n === "scoop") { y0 = 231; s.push([19, 231, 30, 218, 32, 201]); } else if (t.n === "square") { y0 = 226; s.push([14, 226, 26, 226, 29, 226], [30, 218, 31, 210, 32, 201]); } else if (t.n === "wide") { y0 = 216; s.push([20, 216, 34, 212, 42, 203]); } else if (t.n === "tank") { y0 = 230; s.push([15, 230, 24, 218, 26, 201]); } else { y0 = 211; s.push([11, 211, 19, 206, 21, 197]); }
  var nx = s[s.length - 1][4], ny = s[s.length - 1][5];
  if (t.sl) s.push([nx + 8, ny + 6, sh - 6, 204, sh + 5, 211], [sh + 10, 226, c + 2, 246, c, 264]); else s.push([nx + 6, ny + 3, 38, 204, 43, 206], [42, 226, c - 6, 244, c, 262]);
  if (hem < 370 && !t.flare) s.push([c, 286, w, 300, Math.max(w, c - 4), hem]);
  else { s.push([c, 286, w, 298, w, 322]); if (t.flare) s.push([w, 340, h, hem - 30, h, hem]); else s.push([w, 352, h, 366, h, Math.min(hem, 402)]); if (hem > 402 && !t.flare) s.push([h, 420, h + 1, hem - 10, h + 1, hem]); }
  var hx = s[s.length - 1][4]; s.push([hx * .6, hem + 6, hx * .3, hem + 7, 0, hem + 7]);
  return sym(0, y0, s);
}
function sleeve(M, i, t, se) { return limb(M.arm[i], M.aw, .02, t, typeof se === "function" ? se : function (f) { return (se || 3) * (.55 + .45 * f); }, { cup: 5 }); }
function garment(a, M, t, c, c2, p, o) {
  o = o || {}; p = t.pat && p === "plain" ? t.pat : p; var body = topD(M, t), ds = [], gs = [], arms = [], y1 = t.hem + 10, sc = t.sleeveC || (t.sc ? c2 : c);
  if (t.sl) M.arm.forEach(function (z, i) { var l = sleeve(M, i, t.sl, t.se); arms[i] = l; });
  function sl(i) { return i ? mir(arms[i].d) : arms[i].d; }
  if (arms.length && sc === c) { ds = [sl(0), sl(1), body]; uni(ds, c, { seq: 1, gs: [hg(M.sh - 20, M.sh + 50, c, .17), hg(-M.sh - 50, -M.sh + 20, c, .17), hg(-M.hp - 8, M.hp + 8, c, .17)], in: function (k) { pat(p, c, c2, 180, y1); if (k === 2) folds(M, t, c); } }); }
  else { if (arms.length) uni([sl(0), sl(1)], sc, { in: function () { if (!t.sleeveC) pat("plain", sc, c); } }); sh(body, c, { g: hg(-M.hp - 8, M.hp + 8, c, .17), in: function () { pat(p, c, c2, 180, y1); folds(M, t, c); } }); }
  if (arms.length && sc === c) both(function (d) { line("M" + (M.ch + (t.e || 0)) + " 264Q" + (M.ch + (t.e || 0) - 1) + " 246 " + (M.sh + 1) + " 232", al(ln(c), .75), 2); });
  details(a, M, t, c, c2, arms, o); return arms;
}
function folds(M, t, c) { var w = M.wa + (t.e || 0) + (t.fit || 0), l = al(dk(c, .5), .3); both(function () { line("M" + (w - 1) + " 318Q" + (w - 14) + " 326 " + (w - 22) + " 324", l, 2.2); line("M" + (w + 1) + " 336Q" + (w - 10) + " 344 " + (w - 24) + " 346", l, 1.8); }); if (SOLID) return; C.fillStyle = al("#ffffff", .1); P("M-26 236C-34 270 -30 330 -20 380L-4 380C-14 330 -14 270 -8 236Z"); C.fill(); }
function details(a, M, t, c, c2, arms, o) {
  var d = " " + (t.d || "") + " ", l = ln(c), h = t.hem, w = M.wa + (t.e || 0) + (t.fit || 0), hp = M.hp + (t.e || 0), i; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  var neckL = { crew: "M-21 197C-19 206 -11 211 0 211C11 211 19 206 21 197", v: "M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198", scoop: "M-32 201C-30 218 -19 231 0 231C19 231 30 218 32 201", tank: "M-26 201C-24 218 -15 230 0 230C15 230 24 218 26 201", square: "M-32 201L-29 226L29 226L32 201", wide: "M-42 203C-34 212 -20 216 0 216C20 216 34 212 42 203" }[t.n];
  var acc = c2 === c ? dk(c, .2) : c2, rib = /ringer|raglan/.test(a.top) && !o.other ? c2 : dk(c, .12);
  if (has("rib")) { line(neckL, l, 7.4); line(neckL, rib, 3.6); }
  if (has("cuff") && arms.length) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); at(s.end.x, s.end.y, s.end.a, 1, function () { sh("R-6 " + (-s.end.w - 1.5) + " 9 " + (s.end.w * 2 + 3) + " 3.5", a.top === "ringer" && !o.other ? c2 : dk(c, .1), { w: 2 }); }); C.restore(); });
  if (has("band")) { sh("M" + -(hp + 1) + " " + (h - 8) + "Q0 " + (h - 1) + " " + (hp + 1) + " " + (h - 8) + "L" + (hp - 2) + " " + (h + 5) + "Q0 " + (h + 12) + " " + -(hp - 2) + " " + (h + 5) + "Z", dk(c, .1), { w: 2 }); }
  if (has("knit")) for (i = -3; i < 4; i++) { var kx = i * 15; line("M" + kx + " 222C" + [kx + 7, 240, kx - 7, 258, kx, 276].join(" ") + "C" + [kx + 7, 294, kx - 7, 312, kx, 330].join(" ") + "C" + [kx + 7, 348, kx - 7, 366, kx, 388].join(" "), al(dk(c, .4), .4), 2.2); line("M" + kx + " 222C" + [kx - 7, 240, kx + 7, 258, kx, 276].join(" ") + "C" + [kx - 7, 294, kx + 7, 312, kx, 330].join(" ") + "C" + [kx - 7, 348, kx + 7, 366, kx, 388].join(" "), al(dk(c, .4), .4), 2.2); }
  if (has("turtle")) sh("M-20 181C-10 186 10 186 20 181L23 203C12 213 -12 213 -23 203Z", c, { g: hg(-22, 22, c, .2) });
  if (has("hood")) { sh("M-24 196C-44 196 -52 214 -34 226C-20 236 -8 236 0 228C8 236 20 236 34 226C52 214 44 196 24 196C20 212 10 217 0 217C-10 217 -20 212 -24 196Z", c, { g: vg(196, 236, dk(c, .1), c) }); }
  if (has("strings")) both(function () { line("M10 226C12 240 9 254 11 266", acc === c ? "#fff" : acc, 2.6); fill("R8.6 264 5 9 1.5", dk(acc, .2)); });
  if (has("pouch")) sh("M-26 344L26 344L36 " + (h - 12) + "L-36 " + (h - 12) + "Z", dk(c, .05), { w: 2 });
  if (has("placket") || has("buttons")) { var pe = has("placket") ? 258 : h + 5, py = t.n === "v" ? 240 : 212; line("M0 " + py + "L0 " + pe, al(l, .8), 1.8); for (i = py + 12; i < pe - 4; i += has("placket") ? 15 : 27) { fill("E" + (has("placket") ? 0 : 0) + " " + i + " 2.8 2.8", lum(c) > .8 ? "#cfc6c0" : lt(c, .7)); line("E0 " + i + " 2.8 2.8", al(l, .6), 1); } }
  if (has("double")) both(function () { for (i = 232; i < 330; i += 26) { fill("E15 " + i + " 3.4 3.4", acc === "#ffffff" ? "#333" : acc); } });
  if (has("collar")) both(function () { sh("M2 " + (t.n === "v" ? 236 : 212) + "C8 206 16 200 20 192C28 194 33 202 32 210C28 218 20 226 14 230C10 224 6 " + (t.n === "v" ? 234 : 216) + " 2 " + (t.n === "v" ? 236 : 212) + "Z", /polo/.test(a.top) && !o.other ? c2 : lt(c, .08), { w: 2.2 }); });
  if (has("peter")) both(function () { sh("M2 226C10 214 18 204 20 194C34 196 40 208 36 220C30 234 12 236 2 226Z", acc, { w: 2 }); });
  if (has("mandarin")) sh("M-20 188C-10 196 10 196 20 188L22 200C12 211 -12 211 -22 200Z", c, { w: 2 });
  if (has("pocket")) sh("M12 256L36 256L36 278Q24 288 12 278Z", dk(c, .06), { w: 1.8 });
  if (has("tie")) { sh("M-6 211L6 211L4 222L-4 222Z", a.topC2, { w: 1.8 }); sh("M-4 222L4 222L10 318L0 334L-10 318Z", a.topC2, { w: 2, g: hg(-10, 10, a.topC2) }); clip("M-4 222L4 222L10 318L0 334L-10 318Z", function () { for (i = 226; i < 350; i += 15) line("M-14 " + (i + 8) + "L14 " + (i - 8), al("#ffffff", .35), 3.4); }); }
  if (has("bow")) bowT(0, 217, 14, a.topC2);
  if (has("raglan")) both(function () { line("M21 199Q34 232 " + (M.ch + 4) + " 262", l, 2); });
  if (has("block")) { clip(topD(M, t), function () { C.fillStyle = c2; C.fillRect(-120, 214, 240, 74); line("M-120 288L120 288M-120 214L120 214", al(l, .6), 1.8); }); line(topD(M, t), l, LW); line(neckL, l, 7.4); line(neckL, rib, 3.6); }
  if (has("waist")) line("M" + -w + " 322Q0 330 " + w + " 322", acc, 6);
  if (has("ruffle")) { for (var r = 0; r < 3; r++) { var z = "M" + -(M.ch + 3) + " " + (238 + r * 22); for (i = 0; i < 8; i++) { var x0 = -(M.ch + 3) + (i + 1) * (M.ch + 3) / 4; z += "Q" + (x0 - (M.ch + 3) / 8) + " " + (256 + r * 22) + " " + x0 + " " + (238 + r * 22); } line(z, al(l, .8), 2.2); } }
  if (has("frill")) sh("M-44 202C-66 208 -70 226 -62 238C-54 246 -46 236 -38 246C-28 252 -20 240 -10 248C-4 252 4 252 10 248C20 240 28 252 38 246C46 236 54 246 62 238C70 226 66 208 44 202C34 212 -34 212 -44 202Z", lt(c, .12), { w: 2.2 });
  if (has("vest")) { fill("M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198Z", "#ffffff"); line("M0 212L0 238", al(l, .5), 1.5); both(function () { sh("M2 212C8 206 16 200 20 192C28 194 33 202 32 210C28 218 20 226 14 230Z", "#ffffff", { w: 2 }); }); line("M0 240L0 " + (h + 5), l, 2); for (i = 258; i < h; i += 28) fill("E0 " + i + " 3 3", a.topC2); both(function () { line("M18 340L36 336", l, 2.4); }); }
  if (has("sailor")) { both(function () { sh("M0 242L20 196C40 196 " + (M.sh + 4) + " 206 " + (M.sh + 5) + " 214L40 246L16 238L0 252Z", a.topC2, { w: 2 }); line("M4 246L18 232L40 239L" + (M.sh - 3) + " 214", c, 1.8); }); bowT(0, 254, 15, a.topC2 === "#ffffff" ? "#e63950" : a.topC2); }
  if (has("sport")) both(function () { line("M" + (M.ch - 3) + " 262C" + (M.ch - 12) + " 300 " + (M.wa - 8) + " 330 " + (M.wa - 4) + " " + h, acc, 5); });
  if (has("side")) both(function () { clip(topD(M, t), function () { fill("M" + (M.ch + 8) + " 250C" + (M.ch - 22) + " 290 " + (M.wa - 14) + " 330 " + (M.hp - 8) + " " + (h + 10) + "L120 " + (h + 10) + "L120 250Z", a.topC2); }); line(topD(M, t), l, LW); });
  if (has("wrap")) { line("M21 198C10 230 -20 280 -" + (w - 2) + " 330M-21 198C-14 220 -4 238 4 246", l, 2.4); line("M21 198C10 230 -20 280 -" + (w - 2) + " 330M-21 198C-14 220 -4 238 4 246", a.topC2, 6); line("M24 200C12 232 -18 282 -" + (w - 4) + " 334", l, 1.6); }
  if (has("belt")) { sh("M" + -(w + 1) + " 326Q0 334 " + (w + 1) + " 326L" + (w + 2) + " 342Q0 350 " + -(w + 2) + " 342Z", a.topC2 === "#ffffff" && a.top === "ninja" ? "#2b2b33" : a.topC2, { w: 2 }); if (a.top === "ninja") { sh("M-4 340L-16 386L-6 388L2 344L10 384L20 380L6 340Z", a.topC2 === "#ffffff" ? "#2b2b33" : a.topC2, { w: 2 }); } else sh("E0 338 9 9", "#ffd43b", { w: 2 }); }
  if (has("emblem")) { sh("M0 292L-28 258L-18 236L18 236L28 258Z", a.topC2, { w: 2.2 }); txt((a.name || "M").charAt(0).toUpperCase(), 0, 258, 28, c); }
  if (has("ring")) { sh("M-26 190C-12 202 12 202 26 190L28 204C14 216 -14 216 -28 204Z", "#ced4da", { w: 2 }); }
  if (has("panel")) { sh("R-26 246 52 38 7", "#dfe5ec", { w: 2 }); [["#ff6b6b", -16], ["#ffd43b", -4], ["#51cf66", 8]].forEach(function (z) { fill("R" + z[1] + " 254 8 8 2", z[0]); }); fill("R-18 268 36 8 3", "#495057"); both(function () { line("M" + (M.sh - 2) + " 226L" + (M.sh + 14) + " 232", a.topC2, 7); }); }
  if (has("trim")) { line("M-" + (hp - 4) + " " + (h - 4) + "Q0 " + (h + 4) + " " + (hp - 4) + " " + (h - 4), a.topC2, 5); line("M0 260L0 " + h, al(l, .5), 1.6); }
  if (has("embroid")) { for (i = -3; i < 4; i++) flower(i * 13, 246 - i * i * .9, 6.5, RB[(i + 6) % 6], "#fff"); line("M-40 258Q0 270 40 258", "#2f9e44", 2); line("M-" + (hp - 6) + " " + (h - 8) + "Q0 " + h + " " + (hp - 6) + " " + (h - 8), a.topC2, 4); }
}
/* the motif on the chest */
function chest(a, M, c) {
  var t = a.print, k = a.topC2, y = 268, i; if (lum(k) - lum(c) < .12 && lum(c) - lum(k) < .12) k = lum(c) > .6 ? "#33272f" : "#ffffff"; if (t === "none") return;
  C.save(); C.translate(0, y); C.scale(1.12, 1.12);
  switch (t) {
    case "heart": sh(heartD(0, 0, 20), k, { w: 2 }); break; case "star": sh(starD(0, 0, 23), k, { w: 2 }); break; case "bolt": sh(boltD(0, 0, 25), k, { w: 2 }); break; case "flower": flower(0, 0, 25, k); break; case "moon": sh(moonD(3, 0, 20), k, { w: 2 }); break; case "butterfly": sh(flyD(0, 0, 23), k, { w: 2 }); line("M0 -8L0 13", dk(k, .6), 2.6); break;
    case "smiley": sh("E0 0 20 20", "#ffd43b", { w: 2 }); fill("E-7 -5 2.6 4E7 -5 2.6 4", "#4a3200"); line("M-10 5Q0 16 10 5", "#4a3200", 2.8); break;
    case "cat": sh("M-18 -8L-17 -24L-6 -15Q0 -17 6 -15L17 -24L18 -8C24 12 10 20 0 20C-10 20 -24 12 -18 -8Z", k, { w: 2 }); fill("E-7 0 2.6 3.6E7 0 2.6 3.6", dk(k, .8)); fill("M-3 7L3 7L0 10Z", "#ff7aa8"); line("M-6 13Q-3 16 0 11Q3 16 6 13", dk(k, .8), 1.6); break;
    case "rainbow": RB.forEach(function (z, j) { line("M" + (-25 + j * 3.6) + " 12C" + [-25 + j * 3.6, -22 + j * 4.6, 25 - j * 3.6, -22 + j * 4.6, 25 - j * 3.6, 12].join(" "), z, 3.8); }); both(function () { fill("E17 13 8 6E25 13 7 5.4", "#fff"); }); break;
    case "sun": for (i = 0; i < 8; i++) at(0, 0, i * .7854, 1, function () { fill("M-4 -16L0 -27L4 -16Z", "#ffa94d"); }); sh("E0 0 14 14", "#ffd43b", { w: 2 }); break;
    case "pear": fill(pearD(0, 2, 20), k); fill("E17 2 7 7", c); line("M0 -13Q2 -21 8 -24", k, 3); break;
    case "zoomi": fill("M-28 6C-16 10 4 4 30 -14C18 6 -2 20 -16 18C-26 16 -30 12 -28 6Z", k); txt("ZOOMI", 0, 27, 12, k); break; case "lumo": txt("LUMO", 0, 0, 24, k, { max: 66 }); break; case "nova": txt("NOVA", 0, 0, 24, k, { max: 66 }); fill("M-32 14L32 14L28 18L-28 18Z", k); break; case "love": txt("LOVE", 0, 0, 24, k, { max: 66 }); break; case "hi": txt("HI!", 0, 0, 32, k); break;
    case "math": txt("MES", 0, -3, 26, k, { max: 66 }); txt("x\u00b2 + 1", 0, 17, 11, k); break; case "num": txt(String(a.num), 0, 0, 44, k); break;
    case "kiwi": sh("E0 -4 17 17", "#8d6e4a", { w: 1.6 }); fill("E0 -4 14 14", "#9ccc3c"); fill("E0 -4 5 5", "#f4f7dc"); for (i = 0; i < 10; i++) fill("E" + Math.cos(i * .628) * 8.4 + " " + (-4 + Math.sin(i * .628) * 8.4) + " 1.1 1.8", "#2b2b20"); txt("KIWI & CO", 0, 23, 10, k, { max: 62 }); break;
    case "trio": [-15, 0, 15].forEach(function (x, j) { fill("E" + x + " " + (j === 1 ? -8 : 4) + " 10 10", k); }); txt("trio", 0, 24, 13, k); break; case "champy": line("M12 -9C2 -22 -20 -14 -17 3C-15 18 6 18 13 7", k, 6); break;
    case "crown": sh("M-22 14L-25 -12L-11 0L0 -19L11 0L25 -12L22 14Z", "#ffd43b", { w: 2 }); fill("E0 6 3.4 3.4", "#e63950"); break; case "paw": fill("E0 8 12 10E-15 -5 5 7E-5.5 -14 5 7.4E5.5 -14 5 7.4E15 -5 5 7", k); break;
    case "ball": soccer(0, 0, 20); break; case "basket": hoopball(0, 0, 20); break;
    case "music": line("M-8 14L-8 -14L16 -19L16 9", k, 4); fill("E-13 14 7 5.4E11 9 7 5.4", k); break; case "pizza": slice(0, 0, 1); break; case "icecream": cone(0, 4, .8, "#ff9ec0"); break;
    case "rocket": sh("M0 -27C14 -14 12 6 8 14L-8 14C-12 6 -14 -14 0 -27Z", "#f1f3f5", { w: 2 }); fill("E0 -8 4.6 4.6", "#4dabf7"); both(function () { sh("M9 2L19 18L8 14Z", "#ff6b6b", { w: 1.8 }); }); fill("M-5 15L0 29L5 15Z", "#ffa94d"); break;
    case "dino": sh("M-26 14C-18 14 -16 4 -14 -2C-12 -14 -2 -14 0 -20C2 -30 24 -28 24 -18C24 -10 14 -10 12 -8C14 4 10 10 8 18L2 18L0 10L-4 10L-5 18L-12 18L-14 12C-18 18 -24 18 -26 14Z", k, { w: 2 }); fill("E14 -20 2 2", dk(k, .8)); break;
    case "peace": line("E0 0 20 20", k, 4); line("M0 -20L0 20M0 0L-14 14M0 0L14 14", k, 4); break; case "stripe": C.restore(); clip(topD(M, TOP[a.top] || TOP.tee), function () { C.fillStyle = k; C.fillRect(-120, 256, 240, 9); C.fillRect(-120, 270, 240, 18); C.fillRect(-120, 293, 240, 9); }); return;
    case "mount": sh("M-30 16L-10 -16L0 -2L10 -20L30 16Z", k, { w: 2 }); fill("M-10 -16L-15 -8L-5 -9Z M10 -20L3 -8L10 -11L16 -9Z", lum(k) > .8 ? "#74c0fc" : "#fff"); break; case "fish": sh("M-20 0C-10 -18 12 -16 18 0C12 16 -10 18 -20 0Z", k, { w: 2 }); sh("M15 0L28 -12L28 12Z", k, { w: 2 }); fill("E-9 -3 2.4 2.4", dk(k, .8)); break;
  }
  C.restore();
}
/* jerseys: colours only, no crests or club marks */
function jersey(a, M) {
  var j = JER[a.jersey], s = j.sport, c = j.c, c2 = j.c2, num = String(a.num), t, i, dkc = lum(c2) - lum(c), nc = Math.abs(dkc) > .14 ? c2 : lum(c) > .55 ? "#222222" : "#ffffff";
  t = { soc: { n: "v", sl: .33, se: 6, hem: 402, e: 6, fit: 8 }, nfl: { n: "v", sl: .3, se: 11, hem: 402, e: 10, fit: 12 }, nba: { n: "tank", sl: 0, hem: 406, e: 7, fit: 9 }, mlb: { n: "v", sl: .4, se: 7, hem: 406, e: 7, fit: 10 }, nhl: { n: "crew", sl: .96, se: 9, hem: 414, e: 10, fit: 15 }, cri: { n: "crew", sl: .36, se: 6, hem: 402, e: 6, fit: 8 }, rug: { n: "crew", sl: .34, se: 6, hem: 402, e: 7, fit: 8 }, vol: { n: "crew", sl: 0, hem: 392, e: 3, fit: 2 }, hbl: { n: "crew", sl: .32, se: 5, hem: 400, e: 5, fit: 6 }, ten: { n: "crew", sl: .32, se: 5, hem: 398, e: 5, fit: 5 }, cyc: { n: "crew", sl: .42, se: 2, hem: 396, e: 2 }, run: { n: "tank", sl: 0, hem: 394, e: 4, fit: 4 }, esp: { n: "crew", sl: .36, se: 7, hem: 404, e: 7, fit: 9 }, mot: { n: "crew", sl: .97, se: 6, hem: 402, e: 6, fit: 7 }, kar: { n: "v", sl: .86, se: 11, hem: 412, e: 7, fit: 10 } }[s];
  t = Object.assign({ d: { soc: "rib", nfl: "rib", nba: "rib", mlb: "rib", nhl: "rib", cri: "collar", rug: "collar placket", vol: "rib", hbl: "rib", ten: "collar placket", cyc: "mandarin", run: "rib", esp: "rib", mot: "mandarin", kar: "" }[s] }, t);
  var b = Object.assign({}, a, { top: "jersey", topC2: c2 }), arms = garment(b, M, t, c, c2, j.pat === "plain" ? "plain" : j.pat, { other: 1 }), nk = { v: "M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198", tank: "M-26 201C-24 218 -15 230 0 230C15 230 24 218 26 201", crew: "M-21 197C-19 206 -11 211 0 211C11 211 19 206 21 197" }[t.n];
  if (!/cri|rug|ten|cyc|mot|kar/.test(s)) { line(nk, ln(c), 7.4); line(nk, nc, 4); }
  arms.forEach(function (l, k) { C.save(); if (k) C.scale(-1, 1); at(l.end.x, l.end.y, l.end.a, 1, function () { var w = l.end.w; if (s === "nfl" || s === "nhl") { [-26, -16].forEach(function (x) { fill("R" + x + " " + -(w + (x < -20 ? 1 : 0)) + " 6 " + (w * 2) + " 1", nc); }); } else if (s !== "kar") fill("R-6 " + -w + " 5 " + w * 2 + " 1", nc); }); C.restore(); });
  var hp = M.hp + t.e; function band(y, h, col) { clip(topD(M, t), function () { C.fillStyle = col; C.fillRect(-120, y, 240, h); }); }
  if (s === "nhl") { band(374, 10, nc); band(388, 5, nc); line("M-6 214L6 224M6 214L-6 224", "#fff", 2.4); }
  if (s === "nba") both(function () { clip(topD(M, t), function () { fill("M" + (M.ch + 12) + " 240C" + (M.ch - 10) + " 290 " + (M.wa + 2) + " 330 " + (hp - 9) + " 420L130 420L130 240Z", nc); }); line(topD(M, t), ln(c), LW); });
  if (s === "mlb") { line("M0 240L0 " + (t.hem + 5), al(ln(c), .8), 1.8); for (i = 256; i < t.hem; i += 29) fill("E0 " + i + " 2.8 2.8", lum(c) > .7 ? "#c9c2bc" : "#ffffff"); line("M-7 238L-7 " + t.hem + "M7 238L7 " + t.hem, nc, 1.8); }
  if (s === "cyc") line("M0 206L0 " + t.hem, ln(c), 2.4);
  if (s === "kar") { line("M21 198C10 230 -20 280 -44 330M-21 198C-14 220 -4 238 4 246", ln(c), 9); line("M21 198C10 230 -20 280 -44 330M-21 198C-14 220 -4 238 4 246", lt(c, .3), 5.4); sh("M" + -(M.wa + 17) + " 328Q0 336 " + (M.wa + 17) + " 328L" + (M.wa + 18) + " 342Q0 350 " + -(M.wa + 18) + " 342Z", c2, { w: 2 }); sh("M-4 340L-16 386L-6 388L2 344L10 384L20 380L6 340Z", c2, { w: 2 }); return; }
  var ol = Math.abs(lum(nc) - lum(c)) < .35 ? (lum(nc) > .5 ? dk(c, .6) : "#ffffff") : null, short = j.name.split(" ")[0].toUpperCase(), full = j.country ? j.name.toUpperCase() : short;
  if (/vert|half|diag|stripe|checker|pin|dots/.test(j.pat) && s !== "mlb") { var lo = lum(c) < lum(c2) ? c : c2; nc = lum(lo) > .3 ? dk(lo, .62) : lo; ol = "#ffffff"; }
  if (s === "nba") { txt(full, 0, 256, 16, nc, { max: 62, o: ol }); txt(num, 0, 296, 50, nc, { o: ol, lw: 5 }); }
  else if (s === "nfl") txt(num, 0, 296, 70, nc, { o: ol || (lum(nc) > .5 ? dk(c, .5) : "#fff"), lw: 6, max: 74 }); else if (s === "nhl") { sh(starD(0, 290, 30, 5, .55), nc, { w: 2.4 }); txt(num, 0, 292, 24, c); }
  else if (s === "mlb") { txt(j.name.split(" ").pop(), 0, 266, 24, nc, { f: "'Brush Script MT','Segoe Script',cursive", max: 84, o: ol }); txt(num, 28, 300, 28, nc, { o: ol }); }
  else if (s === "run" || s === "cyc") { sh("R-24 262 48 36 3", "#ffffff", { w: 1.8 }); txt(num, 0, 281, 28, "#222"); } else if (s === "mot") { txt(num, 0, 300, 44, nc, { o: ol }); ["PEAR", "LUMO"].forEach(function (z, k) { txt(z, k ? 26 : -26, 248, 10, nc, { o: ol, lw: 3 }); }); }
  else { txt(full, 0, 264, 17, nc, { max: 76, o: ol, lw: 4 }); txt(num, 0, 298, 40, nc, { o: ol, lw: 5 }); }
}
/* trousers, shorts, skirts */
var BOT = {
  base: { t: .2, e: [3, 4] }, jeans: { t: .985, e: [3, 5, 6], d: "fly seam cuffs" }, skinny: { t: .97, e: [2, 2, 2.5], d: "fly" }, wide: { t: 1, e: [4, 10, 15], d: "fly" }, flare: { t: 1, e: [2, 2, 17], d: "fly" }, baggy: { t: 1, e: [5, 13, 12], d: "fly seam" }, ripped: { t: .98, e: [3, 5, 6], d: "fly rips" }, jogger: { t: .95, e: [5, 8, 7], d: "elastic pocket ankle" }, track: { t: .99, e: [4, 7, 8], d: "elastic stripe" }, cargo: { t: .97, e: [5, 9, 9], d: "fly cargo" }, chino: { t: .96, e: [3, 5, 5.5], d: "fly" }, suit: { t: 1, e: [3, 6, 7], d: "fly crease" }, legging: { t: .97, e: [1, 1, 1.2], d: "waistb" }, capri: { t: .74, e: [3, 4, 5], d: "fly" },
  shorts: { t: .3, e: [4, 8], d: "elastic" }, denimsh: { t: .24, e: [4, 7], d: "fly roll" }, sportsh: { t: .36, e: [5, 11], d: "elastic stripe" }, cycle: { t: .42, e: [1, 1.5], d: "waistb" }, berm: { t: .5, e: [4, 8], d: "fly" }, dung: { t: .97, e: [5, 8, 8], d: "bib cuffs" }, dungsh: { t: .27, e: [5, 9], d: "bib roll" },
  skirt: { s: 482, f: 24 }, pleat: { s: 476, f: 26, d: "pleats" }, midi: { s: 575, f: 22, d: "wavy" }, longsk: { s: 672, f: 26, d: "wavy" }, tutu: { s: 462, f: 52, d: "tulle" }, kilt: { s: 520, f: 16, pat: "plaid", d: "pleats pin" }, pencil: { s: 528, f: -3, d: "" }, sklegg: { s: 474, f: 24, leg: 1, d: "pleats" },
  harem: { t: .93, e: [8, 24, 12], d: "elastic ankle" }, pyjama: { t: 1, e: [5, 9, 11], d: "elastic strings" }, paint: { t: .985, e: [3, 5, 6], d: "fly splash" }, star: { t: .985, e: [3, 6, 8], d: "fly stars" }, cord: { t: .985, e: [3, 5, 7], d: "fly cord" }, leather: { t: .97, e: [2, 3, 3], d: "fly gloss" }, swim: { t: .36, e: [5, 9], d: "elastic strings" }, snow: { t: 1, e: [7, 13, 13], d: "bib knee" }, riding: { t: .97, e: [2, 3, 2], d: "fly gloss" }
};
function hipsD(M, e) { return sym(0, 350, [[14, 350, M.wa - 2, 350, M.wa + e + 1, 348], [M.wa + e + 5, 366, M.hp + e, 372, M.hp + e, 398], [M.hp + e, 414, M.hp + e - 2, 428, M.hp + e - 6, 436], [30, 442, 6, 440, 0, 430]]); }
function legD(M, b) { var e = b.e; return limb(M.leg, M.legw, 0, b.t, function (f) { var q = f * b.t * 2, i = Math.min(1, Math.floor(q)), x = e[i], y = e[i + 1] == null ? e[i] : e[i + 1]; if (e.length === 2) return e[0] + (e[1] - e[0]) * f; return x + (y - x) * Math.min(1, q - i); }, { cap0: 0, cup: 4 }); }
function skirtD(M, b, wy) { var w = M.wa + 4, h = M.hp + b.f, L = b.s, wv = / wavy | tulle /.test(" " + (b.d || "") + " "); wy = wy || 348; return sym(0, wy + 2, [[14, wy + 2, w - 4, wy + 1, w, wy], [w + 8, wy + 22, Math.max(M.hp + 4, h - 12), wy + 50, h, L - 6], wv ? [h - 8, L + 10, h * .72, L - 4, h * .56, L + 6] : [h * .9, L + 2, h * .72, L + 5, h * .56, L + 6], wv ? [h * .42, L + 14, h * .3, L - 2, h * .18, L + 6] : [h * .42, L + 7, h * .3, L + 8, h * .18, L + 8], [h * .1, L + 9, 3, L + 9, 0, L + 9]]); }
function bottoms(a, M, id, c, c2, p) {
  var b = BOT[id]; if (!b) return; var d = " " + (b.d || "") + " ", l = ln(c), i; p = b.pat && p === "plain" ? b.pat : p; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  if (b.s) {
    if (b.leg) bottoms(a, M, "legging", c2, c, "plain");
    if (has("tulle")) { [[1.16, 14, .75], [1.04, 6, .85]].forEach(function (z) { C.globalAlpha *= z[2]; C.save(); C.translate(0, 350); C.scale(z[0], 1); C.translate(0, -350); sh(skirtD(M, Object.assign({}, b, { s: b.s + z[1] })), lt(c, .3), { w: 2 }); C.restore(); C.globalAlpha /= z[2]; }); }
    skirt(M, b, c, c2, p); return;
  }
  var L = legD(M, b), hip = hipsD(M, b.e[0]), y1 = L.end.y + 10;
  uni([L.d, mir(L.d), hip], c, { gs: [hg(0, M.hp + 8, c, .16), hg(-M.hp - 8, 0, c, .16), hg(-M.hp - 8, M.hp + 8, c, .16)], in: function (k) { pat(p, c, c2, 340, y1); if (k < 2) { C.fillStyle = al(dk(c, .5), .13); P(k ? "M-16 420L-2 420L-2 700L-18 700Z" : "M2 420L16 420L18 700L2 700Z"); C.fill(); } if (has("cord")) for (i = -90; i < 90; i += 6) line("M" + i + " 340L" + i + " 700", al(dk(c, .4), .35), 1.6); } });
  line("M0 428Q1 444 2 " + Math.min(470, y1 - 8), l, 2.2);
  both(function (s) {
    if (has("fly") || has("seam")) line("M" + (M.wa - 4) + " 360Q" + (M.hp - 16) + " 380 " + (M.hp + 2) + " 380", al(l, .75), 1.8);
    if (b.t > .6 && !has("crease")) { line("M" + (M.lx - 14) + " 548Q" + M.lx + " 556 " + (M.lx + 12) + " 550", al(l, .35), 1.8); line("M" + (M.lx + 13) + " 430Q" + (M.lx + 2) + " 438 " + (M.lx - 12) + " 436", al(l, .28), 1.8); }
    if (has("crease")) line("M" + (M.lx + 2) + " 400L" + (M.fx + 1) + " " + (y1 - 14), al(l, .55), 1.8);
    if (has("stripe")) clip(L.d, function () { var r = L.l, z = "", q = ""; for (i = 0; i < r.length; i++) { z += (i ? "L" : "M") + (r[i][0] > L.r[i][0] ? r : L.r)[i][0] + " " + r[i][1]; } line(z, c2, 15); line(z, c, 9); line(z, c2, 5); });
    if (has("rips")) { [[M.lx, 536], [M.lx - 4, 470], [M.lx + 3, 600]].forEach(function (z) { sh("M" + (z[0] - 13) + " " + z[1] + "Q" + z[0] + " " + (z[1] - 7) + " " + (z[0] + 12) + " " + z[1] + "Q" + z[0] + " " + (z[1] + 9) + " " + (z[0] - 13) + " " + z[1] + "Z", a.skin, { w: 1.6 }); line("M" + (z[0] - 9) + " " + (z[1] + 1) + "L" + (z[0] + 9) + " " + z[1], "#ffffff", 1.6); }); }
    if (has("cargo")) sh("R" + (M.hp - 17) + " 492 24 34 4", dk(c, .06), { w: 2 }), line("M" + (M.hp - 17) + " 502L" + (M.hp + 7) + " 502", l, 1.8);
    if (has("cuffs") || has("ankle") || has("roll")) { var w = L.end.w + 1.5; at(L.end.x, L.end.y, L.end.a, 1, function () { sh("R-9 " + -w + " 12 " + w * 2 + " 3.5", has("ankle") ? dk(c, .12) : lt(c, .22), { w: 2 }); }); }
    if (has("splash")) { var r = rnd(4); clip(L.d, function () { for (i = 0; i < 16; i++) fill(blob(5 + r() * 60, 420 + r() * 240, 4 + r() * 6, 7, i + 2, .5), RB[i % 6]); }); }
    if (has("stars")) [[M.lx + 6, 460], [M.lx - 5, 505], [M.lx + 5, 560], [M.lx - 3, 610]].forEach(function (z, k) { fill(starD(z[0], z[1], 9 - k), c2); });
    if (has("gloss")) line("M" + (M.lx - 12) + " 430Q" + (M.lx - 8) + " 540 " + (M.fx - 4) + " 640", al("#ffffff", .4), 4);
    if (has("knee")) sh("R" + (M.lx - 17) + " 522 34 44 8", c2, { w: 2 }); if (has("patch")) sh("M4 440Q20 520 10 580L4 580Z", c2, { w: 1.8 });
  });
  if (has("fly")) { line("M0 362L0 396Q0 412 -9 408", al(l, .75), 1.8); line("M" + -(M.wa + b.e[0] + 2) + " 362Q0 366 " + (M.wa + b.e[0] + 2) + " 362", al(l, .7), 1.8); fill("E0 357 3 3", "#e9c46a"); }
  if (has("elastic") || has("waistb")) { sh("M" + -(M.wa + b.e[0] + 1) + " 348Q0 352 " + (M.wa + b.e[0] + 1) + " 348L" + (M.wa + b.e[0] + 3) + " 362Q0 367 " + -(M.wa + b.e[0] + 3) + " 362Z", dk(c, .1), { w: 2 }); if (has("elastic")) for (i = -5; i < 6; i++) line("M" + i * 8 + " 353L" + i * 8 + " 362", al(l, .4), 1.4); }
  if (has("strings")) both(function () { line("M3 360Q9 376 7 388", lt(c, .8), 2.4); });
  if (has("bib")) M.bib = { c: c, c2: c2, p: p, w: M.wa + b.e[0] };
}
function skirt(M, b, c, c2, p, wy) {
  var d = " " + (b.d || "") + " ", l = ln(c), i, w = M.wa + 4, h = M.hp + b.f, D = skirtD(M, b, wy), y0 = wy || 348;
  sh(D, c, { g: hg(-h, h, c, .2), in: function () { pat(p, c, c2, y0 - 6, b.s + 12); for (i = -4; i < 5; i++) { var x0 = i * w / 5, x1 = i * h / 4.6; if (/ pleats /.test(d)) { C.fillStyle = al(dk(c, .5), .16); P("M" + x0 + " " + y0 + "L" + x1 + " " + (b.s + 14) + "L" + (x1 + 9) + " " + (b.s + 14) + "Z"); C.fill(); line("M" + x0 + " " + y0 + "L" + x1 + " " + (b.s + 12), al(l, .55), 1.7); } else if (i % 2) line("M" + x0 * 1.1 + " " + (y0 + 50) + "Q" + x1 * .9 + " " + (y0 + b.s) / 2 + " " + x1 + " " + (b.s + 12), al(l, .32), 2); } } });
  if (!wy) { sh("M" + -w + " 347Q0 352 " + w + " 347L" + (w + 2) + " 361Q0 366 " + -(w + 2) + " 361Z", dk(c, .1), { w: 2 }); } if (/ pin /.test(d)) line("M" + h * .45 + " 470L" + h * .5 + " 500", "#f1c40f", 3);
}
function bib(a, M) {
  var b = M.bib; if (!b) return; var c = b.c; both(function () { line("M26 262Q34 226 32 203", ln(c), 13); line("M26 262Q34 226 32 203", c, 8.4); });
  sh("M-30 262Q0 266 30 262L36 330Q44 344 " + b.w + " 352L" + -b.w + " 352Q-44 344 -36 330Z", c, { in: function () { pat(b.p, c, b.c2, 250, 360); } }); sh("M-17 284L17 284L17 306Q0 318 -17 306Z", dk(c, .07), { w: 2 }); both(function () { fill("E26 268 3.6 3.6", "#ffd43b"); line("E26 268 3.6 3.6", ln(c), 1.4); });
}
/* socks and shoes */
function socksOn(a, M) {
  var t = a.socks, c = a.sockC, i; if (t === "none") return; var t0 = { ankle: .93, crew: .8, knee: .6, stripe: .6, long: .42, frill: .88, warm: .58, tights: 0, fish: 0, sport: .58, odd: .62, dots: .74, heart: .62 }[t];
  [1, -1].forEach(function (d, k) {
    var cc = t === "odd" ? [c, mix(c, "#ffd43b", .75)][k] : c, l = limb(M.leg, M.legw, t0, t === "warm" ? .97 : 1, t === "warm" ? 4 : 1.2, { cap0: 0 }); C.save(); if (d < 0) C.scale(-1, 1);
    var ft = "M" + (M.fx - 12) + " 650C" + (M.fx - 12) + " 676 " + (M.fx - 20) + " 690 " + (M.fx - 21) + " 703C" + (M.fx - 21) + " 713 " + (M.fx - 12) + " 716 " + (M.fx + 1) + " 716C" + (M.fx + 14) + " 716 " + (M.fx + 23) + " 713 " + (M.fx + 22) + " 702C" + (M.fx + 21) + " 690 " + (M.fx + 12) + " 676 " + (M.fx + 12) + " 650Z";
    uni(t === "warm" ? [l.d] : [l.d, ft], cc, { w: 2.2, in: function () { if (t === "stripe" || t === "odd" && k) for (i = 380; i < 720; i += 18) { C.fillStyle = "#ffffff"; C.fillRect(-10, i, 90, 8); } if (t === "sport") { C.fillStyle = "#ffffff"; C.fillRect(-10, 566, 90, 7); C.fillRect(-10, 578, 90, 7); } if (t === "dots") for (i = 0; i < 40; i++) fill("E" + (M.fx - 24 + (i % 4) * 14 + (i >> 2 & 1) * 7) + " " + (590 + (i >> 2) * 12) + " 2.6 2.6", "#fff"); if (t === "heart") for (i = 0; i < 8; i++) fill(heartD(M.fx - 9 + (i & 1) * 16, 560 + i * 15, 5), "#fff"); if (t === "fish") for (i = -30; i < 60; i += 9) line("M" + i * 2 + " 380L" + (i * 2 + 130) + " 720M" + (i * 2 + 130) + " 380L" + i * 2 + " 720", al(dk(cc, .5), .45), 1.2); if (t === "warm") for (i = 540; i < 670; i += 8) line("M-10 " + i + "L90 " + i, al(dk(cc, .4), .35), 2.4); } });
    if (/crew|knee|stripe|long|sport|odd|heart/.test(t)) line("M" + (l.st.x - l.st.w) + " " + (l.st.y + 6) + "Q" + l.st.x + " " + (l.st.y + 9) + " " + (l.st.x + l.st.w) + " " + (l.st.y + 6), al(ln(cc), .6), 1.8);
    if (t === "frill") { var z = "M" + (l.st.x - l.st.w - 3) + " " + l.st.y; for (i = 0; i < 5; i++) z += "Q" + (l.st.x - l.st.w + (i + .5) * l.st.w * .42) + " " + (l.st.y + 11) + " " + (l.st.x - l.st.w + (i + 1) * l.st.w * .42) + " " + l.st.y; line(z, "#fff", 5); line(z, ln(cc), 1.6); } C.restore();
  });
}
function shoesOn(a, M) {
  var t = a.shoes, c = a.shoeC, q = a.shoeC2, l = ln(c), i, W = "#ffffff"; if (t === "bare") return;
  [1, -1].forEach(function (d) {
    C.save(); if (d < 0) C.scale(-1, 1); C.translate(M.fx, 0);
    function shaft(y, w0, w1, col, o) { sh("M" + -w0 + " " + y + "Q0 " + (y + 5) + " " + w0 + " " + y + "L" + w1 + " 682L" + -w1 + " 682Z", col, Object.assign({ g: hg(-w0, w0, col, .22) }, o)); }
    function low(col, y, o) { sh("M-13 " + (y || 666) + "C-14 682 -23 688 -24 702C-24 712 -12 714 0 714C12 714 25 712 25 702C24 688 14 682 13 " + (y || 666) + "Q0 " + ((y || 666) + 7) + " -13 " + (y || 666) + "Z", col, Object.assign({ g: hg(-24, 25, col, .16) }, o)); }
    function sole(col, h, w) { h = h || 9; w = w || 26; sh("R" + -w + " " + (716 - h) + " " + (w * 2) + " " + h + " " + Math.min(5, h / 2), col, { w: 2.2 }); }
    function laces(y0, n, col) { for (i = 0; i < n; i++) line("M" + (-7 - i * .8) + " " + (y0 + i * 6) + "L" + (7 + i * .8) + " " + (y0 + 1 + i * 6), col || W, 2.6); }
    function tongue(y) { sh("M-8 " + y + "Q0 " + (y - 6) + " 8 " + y + "L10 690L-10 690Z", lt(c, .12), { w: 1.8 }); }
    function toe(col, h) { sh("M-22 706C-22 " + (h || 690) + " 22 " + (h || 690) + " 23 706C16 712 -16 712 -22 706Z", col, { w: 2 }); }
    switch (t) {
      case "sneak": low(c); tongue(666); toe(lt(c, .3)); laces(672, 3, q === c ? W : q); line("M-23 696L-12 682M23 696L12 682", q, 4); sole(lum(c) > .85 ? "#f1e9e4" : W); break;
      case "run": low(c); tongue(664); laces(670, 3, W); line("M-22 702C-16 690 -14 684 -12 676M23 702C16 690 14 684 12 676", q, 4.5); sole(W, 11, 27); line("M-26 712L26 712", q, 2.6); break;
      case "high": case "court": shaft(t === "court" ? 640 : 634, 16, 15, c); low(c, 676); tongue(t === "court" ? 638 : 632); toe(t === "high" ? W : q); laces(644, 6, t === "high" ? W : q); if (t === "high") { fill("E13 656 4.6 4.6", W); fill(starD(13, 656, 3.8), q); } else line("M-24 700L-13 682M24 700L13 682", q, 6); sole(W, t === "court" ? 12 : 9); break;
      case "skate": low(c, 670); toe(c, 688); tongue(668); laces(674, 3, W); line("M-24 694Q-14 700 -8 688M24 694Q14 700 8 688", q, 3); sole("#e9dcc9", 10, 27); break; case "plat": low(c); tongue(664); laces(670, 3, q); sole(W, 20, 27); line("M-26 706L26 706", q, 2.4); break;
      case "strap": low(c); toe(lt(c, .2)); [672, 683].forEach(function (y) { sh("R-13 " + y + " 27 7.4 3", q, { w: 1.8 }); }); sole(W); break; case "slip": low(c, 676); clip("M-24 690L24 690L24 712L-24 712Z", function () { pat("checker", c, q, 676, 716); }); low("#000000", 676, { g: "rgba(0,0,0,0)" }); sole(W, 8); break;
      case "boot": shaft(632, 17, 16, c); low(c, 674); line("M12 640L12 668", al(l, .7), 5); sole(dk(c, .55), 8); break; case "tallb": shaft(566, 21, 15, c); low(c, 674); line("M-19 574Q0 580 19 574", al(l, .6), 2); sole(dk(c, .55), 8); break;
      case "combat": shaft(606, 18, 16, c); low(c, 674); tongue(604); laces(612, 11, q === c ? W : q); sole(dk(c, .6), 13, 27); break;
      case "cowboy": sh("M-20 588Q-12 600 0 590Q12 600 20 588L16 682L-16 682Z", c, { g: hg(-20, 20, c, .22) }); low(c, 674); line("M-10 606C-2 622 -10 640 0 656C10 640 2 622 10 606", q, 2.6); line("M-14 696Q0 684 14 696", q, 2.4); sole(dk(c, .55), 7); break;
      case "welly": shaft(590, 21, 17, c); low(c, 674); fill("R-19 596 38 7 3", lt(c, .3)); C.fillStyle = al("#ffffff", .4); C.fillRect(-13, 608, 5, 60); sole(q, 10, 26); break;
      case "snow": shaft(612, 21, 18, c); low(c, 672); fluff(0, 612, 23, q); [636, 654].forEach(function (y) { line("M-15 " + y + "L15 " + y, q, 3); }); sole(dk(c, .5), 13, 28); break; case "fur": shaft(622, 21, 19, c); low(c, 668); fluff(0, 624, 23, lt(c, .45)); fluff(0, 646, 23, lt(c, .45)); fluff(0, 668, 23, lt(c, .45)); sole(lt(c, .2), 8, 26); break;
      case "heel": case "block": if (t === "block") line("M-13 674Q0 684 13 674", l, 8), line("M-13 674Q0 684 13 674", c, 5); sh("M-20 692C-25 706 -14 717 0 717C14 717 25 706 20 692C12 702 -12 702 -20 692Z", c, { w: 2.2, g: hg(-22, 22, c, .2) }); fill("E-8 707 4.4 2", al("#ffffff", .6)); if (t === "heel") bowT(0, 700, 5, q); break;
      case "flat": case "mary": sh("M-20 690C-25 706 -16 716 0 716C16 716 25 706 20 690C12 700 -12 700 -20 690Z", c, { w: 2.4 }); if (t === "mary") { sh("R-18 685 37 6.6 3", c, { w: 1.8 }); fill("E12 688 2.6 2.6", q); } else bowT(0, 702, 6, q); line("M-18 714L18 714", dk(c, .5), 3); break;
      case "sandal": sole(q === c ? "#c49a6c" : q, 7, 23); line("M-19 700Q0 690 20 700M-15 684Q0 678 15 684M0 680L0 698", l, 8.4); line("M-19 700Q0 690 20 700M-15 684Q0 678 15 684M0 680L0 698", c, 5); break; case "flip": sole(c, 7, 23); line("M0 704L-17 690M0 704L17 690", l, 6.4); line("M0 704L-17 690M0 704L17 690", q, 3.8); break;
      case "slide": sole(dk(c, .15), 8, 24); sh("M-22 706C-22 688 22 688 23 706Z", c, { w: 2.2 }); fill("E0 700 5 4", q); break; case "clog": low(c, 684); [[-10, 696], [0, 693], [10, 696], [-5, 703], [6, 703]].forEach(function (z) { fill("E" + z[0] + " " + z[1] + " 2.4 2.2", dk(c, .45)); }); line("M-13 684Q0 676 13 684", dk(c, .12), 5); fill(starD(12, 700, 5), q); sole(dk(c, .06), 9, 27); break;
      case "slipper": case "bunny": sh("M-24 704C-26 682 26 682 25 704C24 716 -24 716 -24 704Z", c, { g: rg(-4, 692, 30, lt(c, .2), dk(c, .12)) }); if (t === "bunny") { both(function () { sh("M4 688C2 666 12 656 15 662C18 670 14 684 10 690Z", c, { w: 2 }); line("M10 684Q12 674 12 668", "#ffb3cb", 3); fill("E8 698 2 2.4", "#2b1a20"); }); fill("E0 703 2.6 2", "#ff7aa8"); } else fluff(0, 686, 17, lt(c, .5)); break;
      case "loaf": case "oxford": low(c, 676); if (t === "loaf") sh("M-15 690Q0 684 15 690L13 697Q0 692 -13 697Z", dk(c, .12), { w: 1.8 }); else { laces(678, 3, dk(c, .5)); line("M-20 700Q0 688 20 700", al(l, .7), 2); } fill("E-9 706 5 2", al("#ffffff", .45)); sole(dk(c, .6), 6, 25); break;
      case "stud": low(c); tongue(666); laces(672, 3, q); line("M-22 700L-10 684M22 700L10 684", q, 4); sole(dk(c, .4), 5, 25); [-18, -6, 6, 18].forEach(function (x) { fill("R" + (x - 2.5) + " 713 5 6 1", "#444"); }); break;
      case "roller": case "ice": shaft(626, 17, 16, c); low(c, 672); tongue(624); laces(632, 7, W); if (t === "ice") { fill("R-3 712 6 8 1", "#adb5bd"); fill("M-22 710L22 710L20 714L-20 714Z", "#868e96"); } else { [-15, 15].forEach(function (x) { sh("E" + x + " 715 7 6", q, { w: 2 }); }); fill("R-20 706 40 5 2", "#868e96"); } break;
      case "light": low(c); tongue(666); laces(672, 3, W); sole(W, 12, 27); RB.forEach(function (z, k) { fill("R" + (-23 + k * 8) + " 707 6 6 2", z); }); C.fillStyle = rg(0, 714, 34, al(q, .5), al(q, 0)); C.fillRect(-34, 694, 68, 34); break;
      case "mocc": low(c, 678); line("M-13 690Q0 676 13 690", dk(c, .4), 2.4); [-8, 0, 8].forEach(function (x) { line("M" + x + " 680L" + x * 1.3 + " 690", q, 3); }); sole(dk(c, .2), 5, 24); break;
      case "gold": sole(c, 6, 23); line("M-19 702Q0 692 20 702M-14 660L14 674M14 660L-14 674M-14 684L14 684", l, 6.6); line("M-19 702Q0 692 20 702M-14 660L14 674M14 660L-14 674M-14 684L14 684", c, 3.8); sh("M14 664C26 646 36 648 40 640C40 656 34 672 16 676Z", W, { w: 2 }); break;
      default: low(c); sole(W);
    }
    C.restore();
  });
}
function fluff(x, y, w, c) { var ds = [], i; for (i = -3; i < 4; i++) ds.push("E" + (x + i * w / 3.4) + " " + (y + (i & 1 ? 2 : -1)) + " " + w * .27 + " " + w * .28); uni(ds, c, { w: 2 }); }
/* dresses and all-in-ones */
var DR = {
  summer: [{ n: "scoop", sl: 0, hem: 330, e: 3 }, { s: 500, f: 26, d: "wavy" }], skater: [{ n: "crew", sl: .3, se: 4, hem: 330, e: 3, d: "rib" }, { s: 480, f: 32, d: "" }], maxi: [{ n: "v", sl: 0, hem: 330, e: 3 }, { s: 676, f: 26, d: "wavy" }], princess: [{ n: "scoop", sl: .22, se: 12, hem: 330, e: 2 }, { s: 692, f: 78, d: "wavy" }], party: [{ n: "square", sl: .2, se: 9, hem: 330, e: 2 }, { s: 476, f: 40, d: "wavy" }], shirtd: [{ n: "crew", sl: .6, se: 5, hem: 330, e: 5, d: "collar buttons" }, { s: 508, f: 16, d: "" }],
  knit: [{ n: "crew", sl: .96, se: 6, hem: 330, e: 5, fit: 4, d: "turtle knit" }, { s: 512, f: 6, d: "" }], dungd: [null, { s: 486, f: 22, d: "" }], ballet: [{ n: "scoop", sl: 0, hem: 334, e: 1 }, { s: 430, f: 58, d: "tulle" }], evening: [{ n: "wide", sl: .97, se: 2, hem: 330, e: 2 }, { s: 688, f: 12, d: "" }], hanfu: [{ n: "v", sl: .92, se: 20, hem: 330, e: 5, d: "wrap" }, { s: 690, f: 26, d: "pleats" }], sari: [{ n: "scoop", sl: .3, se: 3, hem: 342, e: 2 }, { s: 688, f: 14, d: "pleats" }], kimono: [{ n: "v", sl: .8, se: 24, hem: 330, e: 7, d: "wrap" }, { s: 684, f: 4, d: "" }], kaftan: [{ n: "v", sl: .8, se: 18, hem: 330, e: 9, fit: 10, d: "rib" }, { s: 680, f: 18, d: "" }],
  tiered: [{ n: "square", sl: .24, se: 9, hem: 330, e: 3 }, { s: 560, f: 34, d: "wavy" }], polo: [{ n: "crew", sl: 0, hem: 330, e: 2, d: "collar placket" }, { s: 466, f: 26, d: "pleats" }], mermaid: [{ n: "wide", sl: .3, se: 3, hem: 330, e: 1 }, { s: 690, f: 34, d: "wavy" }], fairy: [{ n: "scoop", sl: 0, hem: 330, e: 2 }, { s: 480, f: 44, d: "tulle" }], wedding: [{ n: "wide", sl: .96, se: 2, hem: 330, e: 2 }, { s: 694, f: 64, d: "wavy" }], abaya: [{ n: "crew", sl: .98, se: 14, hem: 330, e: 9, fit: 12, d: "mandarin" }, { s: 700, f: 20, d: "" }], ank: [{ n: "v", sl: .4, se: 8, hem: 330, e: 4, d: "wrap" }, { s: 590, f: 24, d: "wavy" }]
};
function dressOn(a, M) {
  var t = a.dress, c = a.dressC, c2 = a.dressC2, p = a.dressP, d = DR[t], i, b = Object.assign({}, a, { top: "dress", topC: c, topC2: c2 });
  if (t === "jump" || t === "romper" || t === "onesie" || t === "space" || t === "super") {
    bottoms(b, M, { jump: "wide", romper: "shorts", onesie: "pyjama", space: "snow", super: "legging" }[t], c, c2, p); M.bib = null; var T = { jump: { n: "v", sl: .3, se: 5, hem: 352, e: 4, fit: 3, d: "collar" }, romper: { n: "scoop", sl: .24, se: 6, hem: 352, e: 4, fit: 4, d: "buttons" }, onesie: { n: "crew", sl: .97, se: 8, hem: 356, e: 9, fit: 15, d: "buttons cuff hood" }, space: { n: "crew", sl: .97, se: 10, hem: 356, e: 10, fit: 16, d: "ring panel cuff" }, super: { n: "crew", sl: .97, se: 2, hem: 352, e: 2, d: "emblem" } }[t];
    skinArms(a, M); garment(b, M, T, c, c2, p, { other: 1 }); if (t === "onesie") { sh("E0 316 26 34", c2, { w: 2 }); } if (t !== "romper" && t !== "onesie" && t !== "super") belt(M, c2, T); if (t === "super") belt(M, c2, T); return;
  }
  if (t === "dungd") { skinArms(a, M); garment(b, M, { n: "crew", sl: .3, se: 5, hem: 380, e: 3, fit: 2, d: "rib" }, c2, c, "stripe" === p ? "plain" : "stripe", { other: 1 }); M.bib = { c: c, c2: c2, p: p, w: M.wa + 4 }; skirt(M, d[1], c, c2, p); bib(a, M); return; }
  skinArms(a, M); if (d[1].d.indexOf("tulle") >= 0) bottoms(b, M, t === "ballet" ? "tutu" : "tutu", lt(c, .15), c2, "plain"); else skirt(M, d[1], c, c2, p, 326);
  var y = d[1].s, h = M.hp + d[1].f;
  if (t === "tiered") [404, 470, 530].forEach(function (z, k) { var w = M.hp + d[1].f * (k + 1.2) / 4 + 2, s = "M" + -w + " " + z; for (i = 0; i < 8; i++) s += "Q" + (-w + (i + .5) * w / 4) + " " + (z + 13) + " " + (-w + (i + 1) * w / 4) + " " + z; line(s, al(ln(c), .8), 2.2); });
  if (t === "mermaid") { line("M-" + (M.hp - 4) + " 560Q0 580 " + (M.hp - 4) + " 560", c2, 5); } if (t === "princess" || t === "wedding") { both(function () { line("M" + (M.wa + 4) + " 336C" + [M.hp + 10, 420, h * .5, 540, h * .45, y].join(" "), al(ln(c), .4), 2.4); }); clip(skirtD(M, d[1], 326), function () { fill("M0 330C-20 430 -44 560 -58 720L58 720C44 560 20 430 0 330Z", al(c2, .55)); }); }
  if (t === "kimono") { line("M-6 330L10 " + (y + 6), al(ln(c), .7), 2.4); } if (t === "abaya" || t === "kaftan") line("M0 240L0 " + (y + 8), c2, 5); if (t === "sari") clip(skirtD(M, d[1], 326), function () { C.fillStyle = c2; C.fillRect(-140, y - 16, 280, 12); });
  if (t === "hanfu") clip(skirtD(M, d[1], 326), function () { C.fillStyle = al(c2, .75); C.fillRect(-140, 440, 280, 300); });
  garment(b, M, d[0], c, c2, p, { other: 1 });
  if (t === "sari") sh("M" + (M.sh - 26) + " 203C10 250 -30 300 -" + (M.wa + 8) + " 340L-" + (M.wa - 6) + " 366C0 330 30 290 " + (M.sh + 6) + " 214Z", c, { in: function () { pat(p, c, c2); line("M" + (M.sh - 26) + " 203C10 250 -30 300 -" + (M.wa + 8) + " 340", c2, 9); } });
  if (t !== "abaya" && t !== "kaftan" && t !== "knit" && t !== "evening") belt(M, t === "kimono" ? c2 : c2 === "#ffffff" ? dk(c, .14) : c2, { e: 3 }, t === "kimono" || t === "hanfu" ? 26 : t === "ballet" ? 8 : 11); if (/party|princess/.test(t)) bowT(0, 330, 15, c2);
  if (t === "evening") for (i = 0; i < 26; i++) fill(starD(Math.sin(i * 7) * 50, 240 + i * 17, 3, 4, .3), al("#ffffff", .9));
}
function belt(M, c, T, h) { var w = M.wa + (T.e || 0) + (T.fit || 0) + 1; h = h || 11; sh("M" + -w + " " + (330 - h / 2) + "Q0 " + (336 - h / 2) + " " + w + " " + (330 - h / 2) + "L" + w + " " + (330 + h / 2) + "Q0 " + (336 + h / 2) + " " + -w + " " + (330 + h / 2) + "Z", c, { w: 2 }); }

/* jackets: open at the front */
var JAC = { denim: { hem: 380, e: 9, fit: 12, sl: .95, se: 7, o: 17, d: "collar pockets seam cuff buttons" }, leather: { hem: 384, e: 9, fit: 9, sl: .96, se: 7, o: 18, d: "lapel zipd cuff shine" }, bomber: { hem: 388, e: 11, fit: 18, sl: .95, se: 10, o: 17, d: "band ribn cuff zip" }, varsity: { hem: 390, e: 11, fit: 17, sl: .95, se: 9, o: 17, d: "band ribn cuff letter buttons", sc: 1 }, blazer: { hem: 408, e: 8, fit: 9, sl: .96, se: 6, o: 18, d: "lapel pockets button" }, suit: { hem: 410, e: 7, fit: 7, sl: .96, se: 5, o: 14, d: "lapel pockets button hanky" }, cardigan: { hem: 410, e: 9, fit: 13, sl: .96, se: 7, o: 19, d: "edge pockets cuff buttons" }, puffer: { hem: 398, e: 17, fit: 24, sl: .95, se: 14, o: 13, d: "quilt ribn zip" }, gilet: { hem: 398, e: 15, fit: 22, sl: 0, o: 13, d: "quilt ribn zip" },
  raincoat: { hem: 456, e: 13, fit: 21, sl: .95, se: 10, o: 8, d: "hood pockets buttons" }, coat: { hem: 548, e: 13, fit: 19, sl: .96, se: 9, o: 15, d: "lapel pockets buttons" }, trench: { hem: 520, e: 13, fit: 16, sl: .95, se: 9, o: 12, d: "lapel pockets buttons beltd" }, fur: { hem: 440, e: 18, fit: 26, sl: .93, se: 15, o: 15, d: "fur" }, track: { hem: 392, e: 9, fit: 13, sl: .95, se: 7, o: 11, d: "mand sstripe zip band cuff" }, zip: { hem: 398, e: 10, fit: 15, sl: .95, se: 8, o: 14, d: "hood pockets zip band cuff" }, wind: { hem: 396, e: 13, fit: 20, sl: .94, se: 11, o: 9, d: "mand chev zip band cuff" }, lab: { hem: 540, e: 12, fit: 17, sl: .95, se: 8, o: 17, d: "lapel pockets pen" }, sherpa: { hem: 400, e: 13, fit: 19, sl: .94, se: 11, o: 11, d: "mand furl pockets zip" }, shirtj: { hem: 408, e: 8, fit: 13, sl: .62, se: 8, o: 20, d: "collar pat" }, hiviz: { hem: 398, e: 10, fit: 15, sl: 0, o: 11, d: "refl zip" }, tux: { hem: 410, e: 6, fit: 5, sl: .96, se: 5, o: 14, d: "satin button hanky" }, kim: { hem: 500, e: 11, fit: 17, sl: .74, se: 22, o: 17, d: "edge pat" }, sequin: { hem: 388, e: 9, fit: 11, sl: .95, se: 7, o: 17, d: "lapel sparkle" } };
function jacketOn(a, M) {
  var t = a.jacket, c = a.jackC, c2 = a.jackC2, j = JAC[t], l = ln(c), i; if (t === "none" || t === "cape") return;
  if (t === "poncho") { sh("M0 206C22 204 36 200 40 204C70 220 104 290 112 350L0 432L-112 350C-104 290 -70 220 -40 204C-36 200 -22 204 0 206Z", c, { g: hg(-110, 110, c, .18), in: function () { [[0, 12], [22, 6], [40, 14]].forEach(function (z) { line("M-130 " + (300 + z[0]) + "L0 " + (392 + z[0]) + "L130 " + (300 + z[0]), c2, z[1]); }); } }); sh("M-26 198Q0 216 26 198L30 208Q0 226 -30 208Z", dk(c, .1), { w: 2 }); for (i = -9; i < 10; i++) line("M" + i * 11.6 + " " + (430 - Math.abs(i) * 8.4) + "l".replace("l", "L") + i * 11.6 + " " + (442 - Math.abs(i) * 8.4), c, 3); return; }
  if (t === "chefj") { both(function () { line("M22 250Q28 226 26 200", c, 6); }); sh("M-26 250Q0 254 26 250L34 330Q50 338 " + (M.wa + 6) + " 344L" + (M.hp + 2) + " 480Q0 492 " + -(M.hp + 2) + " 480L" + -(M.wa + 6) + " 344Q-50 338 -34 330Z", c, { in: function () { pat(a.topP === "plain" ? "plain" : "plain", c, c2); } }); sh("M-30 384L30 384L28 424Q0 434 -28 424Z", c2, { w: 2 }); line("M-" + (M.wa + 6) + " 344Q0 356 " + (M.wa + 6) + " 344", c2, 5); return; }
  var d = " " + j.d + " ", e = j.e, w = M.wa + e + j.fit, h = Math.max(M.hp + e, w - 2), hem = j.hem, o = j.o, S = M.sh, sc = j.sc ? c2 : c; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  var pan = "M22 196C34 202 " + (S - 4) + " 201 " + (S + 9) + " 210C" + [S + 14, 228, M.ch + e + 2, 246, M.ch + e, 266].join(" ") + "C" + [M.ch + e, 288, w, 300, w, 324].join(" ") + "C" + [w, 356, h, 372, h, Math.min(hem, 404)].join(" ") + (hem > 404 ? "C" + [h + 2, 430, h + 6, hem - 20, h + 8, hem].join(" ") : "") + "Q" + (h * .55) + " " + (hem + 7) + " " + o + " " + (hem + 6) + "C" + [o, 340, o - 2, 280, o - 2, 256].join(" ") + "C" + [o, 232, 17, 212, 22, 196].join(" ") + "Z";
  var arms = [], ds = [], gs = []; if (j.sl) M.arm.forEach(function (z, k) { arms[k] = sleeve(M, k, j.sl, j.se); });
  function inn(k) { if (has("quilt")) for (i = 190; i < 420; i += 20) { line("M-160 " + i + "Q0 " + (i + 6) + " 160 " + i, al(l, .55), 2.2); line("M-160 " + (i + 6) + "Q0 " + (i + 12) + " 160 " + (i + 6), al("#ffffff", .22), 3.4); } if (has("pat")) pat(t === "kim" ? "flowers" : a.topP === "plain" ? "plaid" : a.topP, c, c2, 180, hem + 10); if (has("sparkle")) pat("sparkle", c, c2, 180, hem + 10); if (has("chev")) { C.fillStyle = c2; C.beginPath(); C.moveTo(-160, 240); C.lineTo(0, 290); C.lineTo(160, 240); C.lineTo(160, 150); C.lineTo(-160, 150); C.fill(); } if (has("fur")) { var r = rnd(7); for (i = 0; i < 260; i++) { var x = r() * 280 - 140, y = 190 + r() * 260; line("M" + x + " " + y + "Q" + (x + 3) + " " + (y + 4) + " " + x + " " + (y + 9), al(i % 2 ? dk(c, .35) : lt(c, .5), .6), 2); } } if (has("refl")) { C.fillStyle = "#e9ecef"; C.fillRect(-120, 296, 240, 11); C.fillRect(-120, 336, 240, 11); } if (has("shine")) line("M" + (S - 6) + " 236Q" + (S - 14) + " 290 " + (S - 16) + " 340", al("#ffffff", .3), 5); }
  if (arms.length && sc !== c) uni([arms[0].d, mir(arms[1].d)], sc, {});
  ds = sc === c && arms.length ? [arms[0].d, mir(arms[1].d), pan, mir(pan)] : [pan, mir(pan)]; gs = sc === c && arms.length ? [hg(S - 20, S + 56, c, .2), hg(-S - 56, -S + 20, c, .2), hg(-10, h + 6, c, .16), hg(-h - 6, 10, c, .16)] : [hg(-10, h, c, .16), hg(-h, 10, c, .16)];
  uni(ds, c, { gs: gs, in: inn });
  if (arms.length && sc === c) both(function () { line("M" + (M.ch + e) + " 268Q" + (M.ch + e) + " 246 " + (S + 5) + " 232", al(l, .8), 2); });
  if (has("cuff")) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); at(s.end.x, s.end.y, s.end.a, 1, function () { sh("R-8 " + (-s.end.w) + " 11 " + (s.end.w * 2) + " 4", j.sc ? c : dk(c, .12), { w: 2 }); }); C.restore(); });
  if (has("sstripe")) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); clip(s.d, function () { var z = ""; s.r.forEach(function (q, n) { z += (n ? "L" : "M") + q[0] + " " + q[1]; }); line(z, c2, 17); line(z, c, 10); line(z, c2, 4); }); C.restore(); });
  both(function (s) {
    if (has("band")) sh("M" + o + " " + (hem - 6) + "Q" + h * .55 + " " + (hem - 5) + " " + (h + 1) + " " + (hem - 13) + "L" + (h - 3) + " " + (hem + 3) + "Q" + h * .55 + " " + (hem + 10) + " " + o + " " + (hem + 9) + "Z", j.sc ? c2 : dk(c, .12), { w: 2 });
    if (has("ribn")) sh("M" + (o - 2) + " 236C" + [o + 2, 218, 18, 208, 20, 190].join(" ") + "C" + [30, 192, 33, 200, 31, 212].join(" ") + "C" + [28, 226, o + 8, 236, o + 6, 250].join(" ") + "Z", j.sc ? c2 : dk(c, .12), { w: 2 });
    if (has("mand")) sh("M" + (o - 2) + " 226C" + [o, 212, 18, 204, 19, 184].join(" ") + "C" + [28, 184, 32, 192, 31, 206].join(" ") + "L" + (o + 4) + " 234Z", has("furl") ? lt(c, .55) : c2, { w: 2 });
    if (has("collar")) sh("M" + (o - 3) + " 236C" + [o, 218, 16, 206, 19, 190].join(" ") + "C" + [34, 190, 42, 204, 38, 216].join(" ") + "L" + (o + 10) + " 244Z", lt(c, .08), { w: 2.2 });
    if (has("lapel") || has("satin")) sh("M" + (o - 1) + " 292C" + [o - 2, 250, 14, 216, 20, 190].join(" ") + "C" + [32, 192, 42, 206, 42, 222].join(" ") + "L30 230L42 240Z", has("satin") ? "#1b1b22" : lt(c, .1), { w: 2.2 });
    if (has("edge")) line("M" + (o + 2) + " " + (hem + 4) + "L" + o + " 258C" + [o + 2, 234, 19, 212, 23, 198].join(" "), c2, 6);
    if (has("hood")) sh("M" + (o - 4) + " 236C" + [o, 218, 18, 208, 22, 192].join(" ") + "C" + [50, 192, 58, 214, 38, 230].join(" ") + "C" + [28, 238, o + 8, 242, o - 4, 236].join(" ") + "Z", dk(c, .06), { w: 2.2 });
    if (has("fur")) fluffy(o, 292, c); if (has("pockets")) sh("M" + (w - 27) + " " + (hem > 440 ? 392 : 346) + "L" + (w - 5) + " " + (hem > 440 ? 388 : 342) + "L" + (w - 5) + " " + (hem > 440 ? 398 : 352) + "L" + (w - 27) + " " + (hem > 440 ? 402 : 356) + "Z", dk(c, .08), { w: 1.8 });
    if (has("seam")) { line("M" + (o + 1) + " 268L" + (M.ch + e - 2) + " 262", al(lt(c, .5), .8), 1.6); sh("R" + (o + 9) + " 272 19 17 3", dk(c, .05), { w: 1.8 }); }
    if (has("zip")) { line("M" + (o + 1) + " 250L" + (o + 1) + " " + (hem + 3), "#ced4da", 3); C.save(); C.setLineDash([2, 2.4]); line("M" + (o + 1) + " 250L" + (o + 1) + " " + (hem + 3), "#495057", 3, "butt"); C.restore(); }
    if (has("zipd")) line("M" + (o + 4) + " 298L" + (w - 8) + " " + (hem - 34), "#ced4da", 3);
    if (has("buttons") && s > 0) for (i = 276; i < hem - 4; i += 28) { fill("E" + (o + 6) + " " + i + " 3.2 3.2", c2); line("E" + (o + 6) + " " + i + " 3.2 3.2", al(l, .7), 1.2); }
  });
  if (has("button")) { fill("E" + (o + 5) + " 322 3.6 3.6", dk(c, .5)); } if (has("hanky")) fill("M-44 252L-38 240L-33 248L-28 240L-26 254Z", c2); if (has("letter")) txt((a.name || "M").charAt(0).toUpperCase(), -36, 274, 28, c2, { o: ln(c), lw: 3 }); if (has("pen")) { line("M-40 246L-40 262", "#1c7ed6", 3); line("M-34 246L-34 262", "#e03131", 3); sh("R-46 254 20 20 3", dk(c, .05), { w: 1.8 }); } if (has("beltd")) { sh("M" + -(w + 1) + " 326Q0 336 " + (w + 1) + " 326L" + (w + 1) + " 340Q0 350 " + -(w + 1) + " 340Z", dk(c, .16), { w: 2 }); sh("R-9 328 18 17 3", "#c9a227", { w: 1.8 }); }
}
function fluffy(o, y, c) { for (var i = 0; i < 7; i++) sh("E" + (o + 3 + Math.pow(1 - i / 6, 1.6) * 0 + (i > 3 ? 0 : (3 - i) * 5)) + " " + (202 + i * 15) + " 11 10", lt(c, .22), { w: 2 }); }
/* everything on the body, in order */
function dress(a, M) {
  var d = a.dress !== "none", over = a.dress === "none"; M.bib = null; socksOn(a, M);
  var longLeg = !d && BOT[a.bottom] && BOT[a.bottom].t > .9 && !/skinny|legging|riding|leather/.test(a.bottom), boots = /tallb|cowboy|welly|snow|combat|fur|boot$/.test(a.shoes);
  if (!boots || longLeg) shoesOn(a, M);
  if (d) dressOn(a, M);
  else {
    var jer = a.jersey !== "none", t = TOP[a.top] || TOP.tee, tuck = !jer && t.tuck; function up() { if (jer) jersey(a, M); else { garment(a, M, t, a.topC, a.topC2, a.topP, {}); if (!/hero|space|ninja|sailor|waistcoat/.test(a.top)) chest(a, M, a.topC); } }
    if (tuck) { skinArms(a, M); up(); } bottoms(a, M, a.bottom, a.botC, a.botC2, a.botP); if (!tuck) { skinArms(a, M); up(); } if (M.bib) bib(a, M);
  }
  if (boots && !longLeg) shoesOn(a, M);
  jacketOn(a, M);
  M.arm.forEach(function (p, i) { if (p[2][1] === 372 && p[1][1] === 308) { C.save(); if (i) C.scale(-1, 1); var e = wristAt(M, i); at(e.x, e.y, e.a, 1, function () { var hd = hand(e, M, 1); line(hd, ln(a.skin), LW * 2); fill(hd, a.skin); }); C.restore(); } });
}

/* ---------- small drawn things used in several places ---------- */
function soccer(x, y, r) { sh("E" + x + " " + y + " " + r + " " + r, "#ffffff", { g: rg(x - r * .3, y - r * .4, r * 1.6, "#ffffff", "#cfd4da"), w: 2, in: function () { fill(starD(x, y, r * .42, 5, .81), "#22252b"); for (var i = 0; i < 5; i++) { var g = -1.57 + i * 1.2566; line("M" + (x + Math.cos(g) * r * .4) + " " + (y + Math.sin(g) * r * .4) + "L" + (x + Math.cos(g) * r * .75) + " " + (y + Math.sin(g) * r * .75), "#22252b", r * .08); fill("E" + (x + Math.cos(g) * r * .98) + " " + (y + Math.sin(g) * r * .98) + " " + r * .27 + " " + r * .27, "#22252b"); } } }); }
function hoopball(x, y, r) { sh("E" + x + " " + y + " " + r + " " + r, "#e8762c", { g: rg(x - r * .3, y - r * .4, r * 1.6, "#ff9f55", "#c9541a"), w: 2, in: function () { line("M" + x + " " + (y - r) + "L" + x + " " + (y + r) + "M" + (x - r) + " " + y + "L" + (x + r) + " " + y + "M" + (x - r * .8) + " " + (y - r) + "Q" + (x - r * .1) + " " + y + " " + (x - r * .8) + " " + (y + r) + "M" + (x + r * .8) + " " + (y - r) + "Q" + (x + r * .1) + " " + y + " " + (x + r * .8) + " " + (y + r), "#3a1c0e", r * .09); } }); }
function slice(x, y, k) { at(x, y, 0, k, function () { sh("M-20 -14Q0 -24 20 -14L0 24Z", "#ffd166", { w: 2 }); sh("M-22 -13Q0 -27 22 -13L20 -7Q0 -18 -20 -7Z", "#c9833c", { w: 2 }); fill("E-6 -4 4 4E7 -3 4 4E0 9 3.6 3.6", "#e5383b"); }); }
function cone(x, y, k, c) { at(x, y, 0, k, function () { sh("M-13 2L13 2L0 36Z", "#e0a458", { w: 2 }); line("M-9 8L5 24M9 8L-5 24", "#b97a34", 1.6); sh("M-18 4C-22 -12 -10 -22 0 -22C10 -22 22 -12 18 4C12 10 -12 10 -18 4Z", c, { w: 2 }); sh("M-12 -16C-12 -30 12 -30 12 -16C6 -10 -6 -10 -12 -16Z", lt(c, .5), { w: 2 }); fill("E0 -29 4 4", "#e5383b"); }); }
function teddy(x, y, k, c) { at(x, y, 0, k, function () { both(function () { sh("E12 -22 7 7", c, { w: 2 }); sh("E18 8 7 10", c, { w: 2 }); sh("E11 28 9 8", c, { w: 2 }); }); sh("E0 14 17 19", c, { w: 2 }); sh("E0 -11 18 16", c, { w: 2 }); fill("E0 16 10 12", lt(c, .4)); fill("E0 -6 8 6", lt(c, .4)); fill("E-7 -14 2.2 2.6E7 -14 2.2 2.6E0 -8 2.6 2", "#2b1a20"); }); }
/* ---------- behind the body ---------- */
function behind(a, M) {
  var t = a.extra, c = a.extraC, S = M.sh, i;
  if (t === "cape" || a.jacket === "cape") { var k = t === "cape" ? c : a.jackC; sh("M-" + (S + 2) + " 212C-" + (S + 30) + " 340 -" + (S + 48) + " 500 -" + (S + 46) + " 640Q-40 616 0 640Q40 616 " + (S + 46) + " 640C" + (S + 48) + " 500 " + (S + 30) + " 340 " + (S + 2) + " 212Z", k, { g: vg(210, 640, dk(k, .3), k) }); both(function () { line("M" + (S - 4) + " 320Q" + S + " 480 " + (S + 6) + " 622", al(ln(k), .4), 2.4); }); }
  if (t === "wings" || t === "butter") both(function () { var up = "M8 250C40 120 150 90 176 150C190 200 130 270 40 290Z", lo = "M12 280C60 290 130 320 122 370C108 414 40 370 10 310Z"; sh(up, c, { g: vg(110, 290, al(lt(c, .5), .95), al(c, .85)) }); sh(lo, lt(c, .2), {}); if (t === "butter") { line("M30 260C70 180 130 140 160 160M34 264C90 220 140 210 166 190M30 300C60 310 90 330 108 356", dk(c, .6), 3); [[150, 138], [168, 170], [112, 382]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 7 7", "#fff"); }); } else { line("M30 260C70 190 120 150 160 146M30 300C60 310 90 330 108 356", al("#ffffff", .8), 2.6); for (i = 0; i < 5; i++) fill(starD(70 + i * 22, 180 + Math.sin(i * 2) * 26, 5, 4, .25), "#fff"); } });
  if (t === "angel") both(function () { [[0, 1], [26, .84], [50, .68]].forEach(function (z) { at(20, 236 + z[0], .12 + z[0] * .006, z[1], function () { sh("M0 0C40 -90 130 -110 168 -60C172 -30 150 -14 158 4C140 14 128 16 128 34C106 36 98 34 92 50C64 48 40 50 0 30Z", "#ffffff", { g: vg(-90, 60, "#ffffff", "#dfe6f3"), o: "#8f9bb3" }); }); }); });
  if (t === "devil") both(function () { sh("M12 240C60 140 120 120 180 130C168 160 172 180 184 206C160 204 146 214 140 236C120 226 104 232 96 256C74 246 40 262 12 286Z", c, {}); line("M14 250C70 180 120 140 176 132M50 218C90 210 120 214 138 232M34 238C60 232 80 240 94 252", ln(c), 2.4); });
  if (t === "wheel") {      // sitting: seen from the front, floor at 609 (see SIT in 09-api.js)
    sh("R-" + (S + 6) + " 250 " + (S * 2 + 12) + " 176 14", c, {}); sh("R-" + (S + 14) + " 392 " + (S * 2 + 28) + " 40 12", dk(c, .2), {});
    both(function () { var x = S + 34; line("M" + (S + 2) + " 268L" + (S + 24) + " 252", "#5c6370", 8); line("M" + (S - 22) + " 420L" + (M.fx) + " 600", "#5c6370", 7); sh("R" + (M.fx - 28) + " 598 56 13 6", "#5c6370", { w: 2 }); sh("E" + x + " 487 22 122", "#3b3f4a", {}); sh("E" + (x - 1) + " 487 13 108", "#dfe5ec", { w: 2 }); line("M" + (x - 1) + " 381L" + (x - 1) + " 593M" + (x - 9) + " 405L" + (x + 7) + " 569M" + (x + 7) + " 405L" + (x - 9) + " 569M" + (x - 13) + " 487L" + (x + 12) + " 487", "#9aa3ad", 1.8); fill("E" + (x - 1) + " 487 5 9", c); });
  }
}
/* ---------- hats ---------- */
function hatBack(a) {
  var t = a.hat, c = a.hatC; if (t === "sun") sh("E0 34 118 34", dk(c, .18), {}); if (t === "hijab") sh("M-78 90C-90 10 -50 -26 0 -26C50 -26 90 10 78 90C84 150 96 200 92 236L-92 236C-96 200 -84 150 -78 90Z", dk(c, .14), {}); if (t === "space") sh("E0 86 104 108", "#dfe5ec", {}); if (t === "dino") sh("M-86 120C-100 0 -50 -40 0 -40C50 -40 100 0 86 120C84 176 60 200 0 204C-60 200 -84 176 -86 120Z", dk(c, .1), {});
}
function crownD(y, h) { return "M-52 " + y + "L-60 " + (y - h) + "L-32 " + (y - h * .45) + "L-20 " + (y - h * 1.15) + "L0 " + (y - h * .5) + "L20 " + (y - h * 1.15) + "L32 " + (y - h * .45) + "L60 " + (y - h) + "L52 " + y + "Q0 " + (y + 14) + " -52 " + y + "Z"; }
function hat(a) {
  var t = a.hat, c = a.hatC, c2 = a.hatC2, l = ln(c), i; if (t === "none") return;
  function dome(top, y, w) { return "M" + -w + " " + y + "C" + [-w - 4, top + 34, -w * .62, top, 0, top].join(" ") + "C" + [w * .62, top, w + 4, top + 34, w, y].join(" ") + "Q0 " + (y - 14) + " " + -w + " " + y + "Z"; }
  function brim(w, y, h, col) { sh("M" + -w + " " + y + "C" + [-w * .5, y - h * 1.6, w * .5, y - h * 1.6, w, y].join(" ") + "C" + [w * .7, y + h, -w * .7, y + h, -w, y].join(" ") + "Z", col || c, {}); }
  function band(y, w, h, col) { sh("M" + -w + " " + y + "Q0 " + (y - 16) + " " + w + " " + y + "L" + w + " " + (y + h) + "Q0 " + (y + h - 16) + " " + -w + " " + (y + h) + "Z", col, { w: 2 }); }
  function woolly(d) { sh(d, c, { g: rg(-20, -10, 110, lt(c, .12), dk(c, .16)), in: function () { for (i = -7; i < 8; i++) line("M" + i * 5 + " -34Q" + i * 12 + " 0 " + i * 12 + " 50", al(l, .3), 2); if (t === "pom") { pat("zigzag", c, c2, -10, 20); } } }); }
  function ear(d, inn) { both(function () { sh(d, c, {}); fill(inn, lum(c) > .75 ? "#ffb3cb" : c2 === c ? lt(c, .5) : c2); }); }
  switch (t) {
    case "cap": sh(dome(-26, 40, 75), c, { g: rg(-20, -10, 110, lt(c, .12), dk(c, .16)) }); line("M0 -26L0 28M0 -26Q-38 -12 -46 34M0 -26Q38 -12 46 34", al(l, .5), 2); fill("E0 -26 5 4", dk(c, .2)); sh("M-66 36C-40 18 40 18 66 36C78 50 60 60 48 54C20 44 -20 44 -48 54C-60 60 -78 50 -66 36Z", c2 === "#ffffff" ? c : c2, {}); fill(starD(0, 6, 13), c2); break;
    case "back": sh(dome(-26, 34, 75), c, { g: rg(-20, -10, 110, lt(c, .12), dk(c, .16)) }); line("M0 -26L0 0M0 -26Q-38 -12 -46 28M0 -26Q38 -12 46 28", al(l, .5), 2); sh("M-26 26C-26 2 26 2 26 26Q0 18 -26 26Z", a.hair === "bald" ? a.skin : a.hairC, { w: 2 }); band(24, 74, 10, c2 === "#ffffff" ? dk(c, .14) : c2); break;
    case "beanie": case "pom": woolly(dome(-30, 40, 77)); band(28, 79, 22, t === "pom" ? c2 : dk(c, .1)); if (t === "pom") fluff2(0, -38, 20, c2); break;
    case "bucket": sh("M-58 20C-56 -20 -44 -26 0 -26C44 -26 56 -20 58 20Z", c, { g: hg(-60, 60, c, .18) }); sh("M-60 14C-30 4 30 4 60 14C76 28 90 42 92 50C50 34 -50 34 -92 50C-90 42 -76 28 -60 14Z", c, { g: hg(-92, 92, c, .2) }); line("M-60 14C-30 4 30 4 60 14", al(l, .6), 2); break;
    case "sun": sh(dome(-30, 24, 58), c, { g: hg(-60, 60, c, .16) }); sh("M-118 36C-80 6 80 6 118 36C70 26 60 40 0 34C-60 40 -70 26 -118 36Z", c, {}); band(8, 60, 14, c2 === "#ffffff" ? "#d4457f" : c2); for (i = 0; i < 6; i++) line("M" + (-46 + i * 18) + " " + (-8 - Math.abs(2.5 - i) * -5) + "L" + (-38 + i * 18) + " " + (-10 - Math.abs(2.5 - i) * -5), al(l, .4), 2); break;
    case "cowboy": sh("M-50 24C-54 -20 -44 -50 -22 -42C-10 -36 10 -36 22 -42C44 -50 54 -20 50 24Z", c, { g: hg(-54, 54, c, .2) }); sh("M-122 8C-100 40 -40 40 0 32C40 40 100 40 122 8C110 44 60 58 0 54C-60 58 -110 44 -122 8Z", c, { g: hg(-120, 120, c, .16) }); band(16, 52, 11, c2 === "#ffffff" ? dk(c, .4) : c2); break;
    case "beret": sh("M-70 26C-96 -10 -50 -40 10 -34C70 -32 98 0 70 26C40 14 -40 14 -70 26Z", c, { g: rg(-20, -20, 100, lt(c, .14), dk(c, .16)) }); line("M8 -34L12 -44", l, 5); break;
    case "top": sh("M-52 22L-58 -82Q0 -94 58 -82L52 22Z", c, { g: hg(-58, 58, c, .3) }); brim(92, 26, 14); band(4, 53, 16, c2 === "#ffffff" ? "#e63950" : c2); break;
    case "fedora": sh("M-54 20C-58 -20 -44 -38 -20 -32C-8 -28 8 -28 20 -32C44 -38 58 -20 54 20Z", c, { g: hg(-56, 56, c, .2) }); brim(98, 26, 13); band(8, 55, 13, c2 === "#ffffff" ? dk(c, .5) : c2); break;
    case "crown": sh(crownD(16, 46), c === "#e85d75" ? "#ffd43b" : c, { g: vg(-40, 20, "#ffe98a", c === "#e85d75" ? "#e6a817" : c) }); [[-60, -30], [-20, -37], [20, -37], [60, -30]].forEach(function (p, k) { gem("round", p[0], p[1], 5, ["#e63950", "#4dabf7", "#51cf66", "#b197fc"][k]); }); [-28, 0, 28].forEach(function (x, k) { gem(k === 1 ? "diamond" : "round", x, 12 + (k === 1 ? 5 : 2), 6, ["#4dabf7", "#e63950", "#51cf66"][k]); }); break;
    case "tiara": line("M-62 26C-50 0 50 0 62 26", "#8d99ae", 7); line("M-62 26C-50 0 50 0 62 26", "#eef2f7", 4); for (i = -3; i < 4; i++) { var h = 24 - Math.abs(i) * 6; line("M" + i * 14 + " " + (8 + i * i * 1.2) + "L" + i * 13 + " " + (8 - h + i * i), "#cfd8e6", 3); gem(i ? "round" : "heart", i * 13, 4 - h + i * i, i ? 4 : 7, c); } break;
    case "flower": for (i = 0; i < 9; i++) { var g = Math.PI * (1.08 + .84 * i / 8); at(Math.cos(g) * 70, 52 + Math.sin(g) * 60, g + 1.57, 1, function () { fill("E-9 5 8 4E9 5 8 4", "#4c9f50"); }); } for (i = 0; i < 8; i++) { g = Math.PI * (1.13 + .74 * i / 7); flower(Math.cos(g) * 70, 50 + Math.sin(g) * 60, i % 2 ? 12 : 15, i % 2 ? c2 : c, "#ffe066"); } break;
    case "head": sh("M-73 48C-64 10 64 10 73 48L70 58C56 24 -56 24 -70 58Z", c, {}); break;
    case "bow": at(-34, -10, -.35, 1, function () { bowT(0, 0, 27, c); }); break; case "scrunch": for (i = 0; i < 7; i++) sh("E" + (-15 + i * 5) + " " + (-16 + (i % 2) * 5) + " 7 8", c, { w: 2 }); break;
    case "clips": [[-52, 30, .9], [-46, 42, .8], [50, 34, -.85]].forEach(function (p, k) { at(p[0], p[1], p[2], 1, function () { sh("R-14 -4 28 8 4", k === 1 ? c2 : c, { w: 2 }); }); }); fill(starD(52, 32, 9), "#ffd43b"); break;
    case "bandana": sh("M-74 44C-78 -10 -40 -26 0 -26C40 -26 78 -10 74 44C40 22 -40 22 -74 44Z", c, { in: function () { [[-40, 6], [-16, -8], [10, 4], [34, -8], [50, 14], [-54, 24], [0, -20]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 3.6 3.6", c2); }); } }); sh("M70 40C88 40 96 58 90 70C82 66 74 58 70 40Z", c, {}); break;
    case "hijab": sh("M-80 100C-88 4 -48 -28 0 -28C48 -28 88 4 80 100C80 150 60 176 70 210C90 224 96 240 92 250C50 268 -50 268 -92 250C-96 240 -90 224 -70 210C-60 176 -80 150 -80 100ZM-58 96C-58 140 -34 178 0 180C34 178 58 140 58 96C58 50 40 30 0 30C-40 30 -58 50 -58 96Z", c, { g: rg(-20, 20, 220, lt(c, .1), dk(c, .16)), o: 0 }); line("M-80 100C-88 4 -48 -28 0 -28C48 -28 88 4 80 100C80 150 60 176 70 210C90 224 96 240 92 250C50 268 -50 268 -92 250C-96 240 -90 224 -70 210C-60 176 -80 150 -80 100", l, LW); line("M-58 96C-58 140 -34 178 0 180C34 178 58 140 58 96C58 50 40 30 0 30C-40 30 -58 50 -58 96Z", l, LW); line("M-62 170C-30 206 40 214 84 200M-70 210C-20 236 50 236 76 222M60 40C70 60 72 100 66 130M-54 24C-30 4 30 4 54 24", al(l, .5), 2.2); break;
    case "turban": sh("M-78 56C-96 4 -54 -42 0 -42C54 -42 96 4 78 56C50 26 -50 26 -78 56Z", c, { g: rg(-20, -20, 120, lt(c, .12), dk(c, .16)) }); line("M-78 50C-40 -10 20 -40 40 -34M-60 30C-10 -20 40 -26 62 -14M78 50C50 0 0 -30 -30 -34M0 24C20 0 60 -6 80 8", al(l, .6), 2.4); gem("drop", 0, 12, 9, c2 === "#ffffff" ? "#4dabf7" : c2); break;
    case "catears": ear("M30 -6C34 -34 48 -46 54 -46C64 -36 70 -10 66 18C56 4 44 -4 30 -6Z", "M42 -8C44 -24 50 -32 53 -32C58 -24 61 -8 60 4C54 -2 48 -6 42 -8Z"); break; case "mouse": both(function () { sh("E56 -20 28 28", c, {}); fill("E57 -18 17 17", c2 === "#ffffff" ? "#ffb3cb" : c2); }); break;
    case "bunny": ear("M14 -6C6 -60 14 -96 28 -98C44 -96 48 -50 40 0Z", "M22 -12C16 -56 22 -82 29 -84C38 -80 40 -46 34 -8Z"); break; case "unicorn": sh("M-12 -4L0 -84L12 -4Q0 2 -12 -4Z", "#ffd98a", { g: vg(-84, 0, "#fff3c4", "#ffb8e0") }); line("M-10 -16L8 -24M-8 -32L6 -40M-5 -48L4 -56", "#d9a441", 2.4); flower(-26, 2, 13, c, "#ffe066"); flower(26, 2, 13, c, "#ffe066"); ear("M38 -4C44 -28 54 -36 60 -34C66 -24 66 -4 62 12Z", "M46 -4C50 -18 55 -24 58 -23C61 -16 60 -4 58 4Z"); break;
    case "party": sh("M-34 2L0 -84L34 2Q0 16 -34 2Z", c, { in: function () { pat("diag", c, c2, -100, 30); } }); fluff2(0, -86, 12, "#ffd43b"); break;
    case "santa": sh("M-72 30C-76 -30 -30 -60 20 -52C70 -46 104 0 106 50C96 40 84 30 72 30C50 10 -50 10 -72 30Z", "#d62839", { g: rg(-10, -20, 130, "#f0485a", "#a81428") }); fluffband(34, "#ffffff"); fluff2(106, 58, 15, "#ffffff"); break;
    case "witch": sh("M-56 20C-40 -10 -26 -60 14 -106C22 -96 6 -84 22 -60C36 -30 44 -4 56 20Z", c, { g: hg(-56, 56, c, .25) }); brim(108, 26, 16); band(6, 53, 14, c2 === "#ffffff" ? "#b197fc" : c2); sh("R-11 0 22 18 3", "#ffd43b", { w: 2 }); fill("R-6 5 12 8 2", dk(c, .3)); break;
    case "pirate": sh("M-100 26C-80 -4 -50 -10 -40 -34C-20 -60 20 -60 40 -34C50 -10 80 -4 100 26C50 6 -50 6 -100 26Z", c === "#e85d75" ? "#2b2b33" : c, {}); line("M-98 24C-50 4 50 4 98 24", "#ffd43b", 3); fill("E0 -28 11 10R-6 -22 12 9 2", "#fff"); fill("E-4 -28 2.6 3E4 -28 2.6 3", "#2b2b33"); line("M-16 -12L16 -2M16 -12L-16 -2", "#fff", 4); break;
    case "hard": sh(dome(-30, 32, 74), c === "#e85d75" ? "#ffc72c" : c, { g: rg(-20, -14, 110, "#fff0a8", c === "#e85d75" ? "#f0a800" : c) }); sh("M-12 22L-10 -32Q0 -38 10 -32L12 22Z", c === "#e85d75" ? "#ffd75e" : lt(c, .2), { w: 2 }); brim(88, 32, 11, c === "#e85d75" ? "#ffc72c" : c); break;
    case "helmet": sh("M-80 40C-86 -20 -40 -38 0 -38C40 -38 86 -20 80 40C40 20 -40 20 -80 40Z", c, { g: rg(-20, -14, 120, lt(c, .2), dk(c, .16)) }); [[-40, .5], [0, 0], [40, -.5]].forEach(function (p) { at(p[0], -6 + Math.abs(p[0]) * .25, p[1], 1, function () { sh("E0 0 7 17", dk(c, .55), { w: 2 }); }); }); both(function () { line("M70 40Q66 130 14 176", "#3b3f4a", 4); }); break;
    case "chef": sh("M-60 10C-100 -10 -84 -64 -46 -58C-40 -92 40 -92 46 -58C84 -64 100 -10 60 10Z", "#ffffff", { g: vg(-90, 10, "#ffffff", "#dfe3ea"), o: "#8f9bb3" }); sh("M-64 6Q0 -10 64 6L66 34Q0 18 -66 34Z", "#ffffff", { o: "#8f9bb3" }); line("M-24 -4L-28 -40M0 -6L0 -46M24 -4L28 -40", al("#8f9bb3", .6), 2.4); break;
    case "grad": sh("M-66 34C-68 0 -50 -10 0 -10C50 -10 68 0 66 34Q0 14 -66 34Z", c === "#e85d75" ? "#26263a" : c, {}); sh("M0 -46L92 -18L0 10L-92 -18Z", c === "#e85d75" ? "#33334d" : lt(c, .08), {}); line("M0 -18Q50 -14 74 -6L76 34", "#ffd43b", 3); sh("M71 32L81 32L84 54L68 54Z", "#ffd43b", { w: 2 }); break;
    case "phones": line("M-76 92C-88 -34 88 -34 76 92", l, 13); line("M-76 92C-88 -34 88 -34 76 92", c, 8); both(function () { sh("R64 74 24 44 11", c, {}); sh("R60 78 11 36 5", dk(c, .45), { w: 2 }); fill("E79 96 5 5", c2); }); break;
    case "visor": band(26, 76, 13, c); sh("M-70 32C-44 14 44 14 70 32C84 50 64 60 50 54C20 42 -20 42 -50 54C-64 60 -84 50 -70 32Z", al(c, .75), { o: l }); break;
    case "halo": line("E0 -48 44 11", "#e0a100", 11); line("E0 -48 44 11", "#ffe98a", 6.5); break; case "earm": line("M-74 92C-86 -30 86 -30 74 92", l, 9); line("M-74 92C-86 -30 86 -30 74 92", c2, 5); both(function () { fluff2(74, 100, 20, c); }); break;
    case "space": C.fillStyle = al("#a5d8ff", .2); C.beginPath(); C.arc(0, 92, 92, 0, 6.3); C.fill(); line("E0 92 95 95", "#8d99ae", 14); line("E0 92 95 95", "#f1f3f5", 9); line("M-62 50Q-46 16 -12 6", al("#ffffff", .85), 7); line("M66 134Q58 150 46 158", al("#ffffff", .6), 5); both(function () { sh("R88 74 20 40 8", c, {}); }); break;
    case "viking": both(function () { sh("M58 8C84 10 100 -20 92 -52C118 -30 112 30 66 34Z", "#f3ead7", { g: vg(-50, 30, "#fffaf0", "#cbb996") }); }); sh(dome(-30, 36, 74), "#adb5bd", { g: rg(-20, -14, 110, "#eef1f4", "#868e96") }); band(24, 76, 14, "#c9a227"); sh("R-7 -34 14 66 4", "#c9a227", { w: 2 }); break;
    case "dino": sh("M-82 92C-92 0 -50 -36 0 -36C50 -36 92 0 82 92C74 40 50 22 0 22C-50 22 -74 40 -82 92Z", c, { g: rg(-10, -10, 120, lt(c, .14), dk(c, .12)) }); [[-34, -30, -.5], [0, -40, 0], [34, -30, .5]].forEach(function (p) { at(p[0], p[1], p[2], 1, function () { sh("M-12 6L0 -18L12 6Z", c2 === "#ffffff" ? "#ffd43b" : c2, { w: 2 }); }); }); both(function () { sh("E30 -8 11 11", "#ffffff", { w: 2 }); fill("E31 -6 5 6", "#22252b"); }); for (i = -3; i < 4; i++) fill("M" + (i * 13 - 6) + " " + (22 + i * i * .9) + "L" + (i * 13 + 6) + " " + (22 + i * i * .9) + "L" + i * 13 + " " + (34 + i * i * 1.4) + "Z", "#ffffff"); break;
  }
}
function fluff2(x, y, r, c) { var d = [], i; for (i = 0; i < 9; i++) d.push("E" + (x + Math.cos(i * .698) * r * .62) + " " + (y + Math.sin(i * .698) * r * .62) + " " + r * .46 + " " + r * .46); d.push("E" + x + " " + y + " " + r * .7 + " " + r * .7); uni(d, c, { g: rg(x - r * .3, y - r * .3, r * 1.6, lt(c, .3), dk(c, .1)) }); }
function fluffband(y, c) { var d = [], i; for (i = -7; i < 8; i++) d.push("E" + i * 10.6 + " " + (y - 14 + i * i * .3) + " 11 11"); uni(d, c, { o: "#8f9bb3" }); }
/* ---------- glasses ---------- */
function spectacles(a) {
  var t = a.glasses, c = a.glasC, L = a.lensC, y = 104, x = 32, i; if (t === "none") return;
  var clear = "rgba(210,235,255,.12)", tint = al(L, .86);
  var D = { round: ["E0 0 25 25", 4.4], square: ["R-25 -20 50 41 8", 5], rect: ["R-26 -14 52 29 6", 4.6], cat: ["M-24 -8C-14 -20 14 -21 31 -25C32 -6 24 18 4 19C-16 20 -26 8 -24 -8Z", 5], over: ["E1 2 30 30", 4.6], half: ["R-25 -17 50 36 10", 0], rimless: ["R-24 -15 48 31 10", 0], thin: ["E0 1 25 23", 2.6], sun: ["M-25 -15C-10 -19 14 -19 27 -15C29 4 18 20 0 20C-18 20 -27 6 -25 -15Z", 4.4, 1], avi: ["M-24 -14C-8 -18 16 -18 27 -13C28 8 16 24 2 23C-14 22 -26 6 -24 -14Z", 2.8, 1], way: ["M-26 -18L30 -20C30 -2 24 18 4 18C-16 18 -25 6 -26 -18Z", 6, 1], heart: [heartD(0, 1, 26), 4.4, 1], star: [starD(0, 0, 32), 4.4, 1], flower: ["", 0, 1], sport: ["M-28 -8C-8 -17 20 -20 40 -18C38 2 18 14 -2 14C-20 14 -28 6 -28 -8Z", 3.4, 1], hex: ["M-25 0L-13 -22L13 -22L25 0L13 22L-13 22Z", 4], tiny: ["E0 5 16 13", 3, 1], read: ["M-23 2L23 2C24 18 12 24 0 24C-12 24 -24 18 -23 2Z", 3.6], safety: ["R-29 -23 58 48 14", 5], spark: ["E0 0 26 25", 6], threed: ["R-27 -19 54 38 4", 6, 1], shut: ["R-27 -20 54 40 10", 6] }[t];
  C.save();
  if (t === "visor" || t === "ski" || t === "gog") { if (t === "gog") both(function () { sh("E33 106 28 22", c, {}); fill("E33 106 20 15", al(L, .85)); fill("E26 99 6 4", al("#ffffff", .7)); line("M60 100L70 96", c, 8); }), line("M-8 104L8 104", c, 6); else { sh(t === "ski" ? "M-70 82Q0 68 70 82C74 112 60 134 34 134C14 134 10 126 0 126C-10 126 -14 134 -34 134C-60 134 -74 112 -70 82Z" : "M-70 88Q0 76 70 88L66 116Q0 128 -66 116Z", c, {}); fill(t === "ski" ? "M-62 88Q0 76 62 88C64 110 54 126 34 126C16 126 12 118 0 118C-12 118 -16 126 -34 126C-54 126 -64 110 -62 88Z" : "M-64 93Q0 82 64 93L60 111Q0 121 -60 111Z", vg(80, 130, lt(L, .25), dk(L, .2))); line("M-50 96Q-34 90 -20 90", al("#ffffff", .7), 5); } C.restore(); return; }
  if (t === "mask") { sh("M-68 92C-50 74 -16 80 0 90C16 80 50 74 68 92C66 116 48 130 28 128C14 126 8 118 0 116C-8 118 -14 126 -28 128C-48 130 -66 116 -68 92ZM-31 90C-46 90 -52 100 -52 104C-48 118 -16 120 -10 104C-14 94 -22 90 -31 90ZM31 90C46 90 52 100 52 104C48 118 16 120 10 104C14 94 22 90 31 90Z", c, { o: 0, g: c }); C.restore(); spectacles.hole = 1; [1, -1].forEach(function (d) { C.save(); C.translate(d * EX, EY); if (d < 0) C.scale(-1, 1); fill("E0 -1 23 15", a.skin); drawEye(a, d); C.restore(); }); return; }
  if (t === "patch") { line("M-68 70L70 84M30 92L70 118", c, 4); sh("M10 90C24 82 44 84 54 92C54 116 42 128 30 128C18 126 10 112 10 90Z", c, {}); C.restore(); return; }
  if (t === "mono") { line("E31 104 26 26", dk(c, .2), 5); fill("E31 104 24 24", clear); line("M56 112Q74 140 66 190", c, 2.2); C.restore(); return; }
  both(function (d) {
    C.save(); C.translate(x, y);
    if (t === "flower") { for (i = 0; i < 5; i++) { var g = i * 1.2566 - 1.57; sh("E" + Math.cos(g) * 19 + " " + Math.sin(g) * 19 + " 13 13", c, { w: 2 }); } fill("E0 0 20 20", tint); }
    else {
      if (t === "threed") { fill(D[0], d > 0 ? "rgba(40,120,255,.75)" : "rgba(255,50,60,.75)"); } else if (D[2]) { P(D[0]); C.fillStyle = vg(-22, 22, dk(L, .35), al(lt(L, .2), .82)); C.fill(); } else fill(D[0], clear);
      if (D[1]) { line(D[0], dk(c, .45), D[1] + 1.4); line(D[0], c, D[1]); if (t === "spark") for (i = 0; i < 12; i++) fill("E" + Math.cos(i * .52) * 26 + " " + Math.sin(i * .52) * 25 + " 1.8 1.8", "#fff"); }
      if (t === "half") line("M-26 -6C-26 -19 -20 -19 0 -19C20 -19 26 -19 26 -6", c, 5.4); if (t === "rimless") line(D[0], al(c, .5), 1.4);
      if (t === "shut") for (i = -12; i < 16; i += 8) line("M-26 " + i + "L26 " + i, c, 4);
      clip(D[0], function () { line("M-16 6L-2 -18M-8 12L8 -14", al("#ffffff", D[2] ? .35 : .28), 3.4); });
    }
    C.restore();
  });
  if (t !== "sport") { line("M" + -(x - 25) + " " + (y - 3) + "Q0 " + (y - 11) + " " + (x - 25) + " " + (y - 3), c, t === "thin" || t === "avi" || t === "rimless" ? 2.4 : 4.4); if (t === "avi") line("M-9 " + (y - 14) + "L9 " + (y - 14), c, 2.4); } else line("M-6 98Q0 92 6 98", c, 5);
  both(function () { line("M" + (x + 25) + " " + (y - 6) + "L70 " + (y - 9), c, t === "thin" || t === "avi" ? 2.4 : 4); }); C.restore();
}
/* ---------- earrings, necklaces, straps ---------- */
function earrings(a) {
  var t = a.ear, c = a.earC, l = ln(c), i; if (t === "none") return;
  both(function (d) {
    if (t === "one" && d < 0) return; var x = 72, y = 127;
    switch (t) {
      case "stud": case "one": gem("round", x, y - 3, 4.4, c); break; case "pearl": gem("pearl", x, y, 5.6, "#fff6ee"); break; case "hoop": line("E" + x + " " + (y + 8) + " 9 11", l, 5); line("E" + x + " " + (y + 8) + " 9 11", c, 3); break; case "big": line("E" + x + " " + (y + 17) + " 17 20", l, 5.4); line("E" + x + " " + (y + 17) + " 17 20", c, 3.2); break;
      case "drop": line("M" + x + " " + (y - 3) + "L" + x + " " + (y + 8), c, 2); gem("drop", x, y + 15, 7.5, c); break; case "heart": line("M" + x + " " + (y - 3) + "L" + x + " " + (y + 5), c, 2); gem("heart", x, y + 12, 8, c); break; case "star": gem("star", x, y + 6, 9, c); break; case "moon": gem("moon", x, y + 8, 9, c); break; case "flower": flower(x, y + 2, 10, c, "#fff3b0"); break;
      case "long": case "disco": case "tassel": case "feather": case "leaf": line("M" + x + " " + (y - 3) + "L" + x + " " + (y + 12), l, 3); if (t === "long") { gem("diamond", x, y + 6, 5, c); gem("drop", x, y + 26, 8, c); } if (t === "disco") { sh("E" + x + " " + (y + 22) + " 11 11", "#ced4da", { w: 2 }); for (i = 0; i < 12; i++) fill("R" + (x - 9 + (i % 4) * 5) + " " + (y + 14 + (i >> 2) * 6) + " 3.6 4 .5", [c, "#ffffff", "#a5d8ff"][i % 3]); } if (t === "tassel") { for (i = -3; i < 4; i++) line("M" + x + " " + (y + 12) + "L" + (x + i * 2.4) + " " + (y + 38), i % 2 ? c : dk(c, .2), 2.6); gem("round", x, y + 10, 4, c); } if (t === "feather") { sh("M" + x + " " + (y + 8) + "C" + [x + 12, y + 18, x + 10, y + 36, x, y + 46].join(" ") + "C" + [x - 10, y + 36, x - 12, y + 18, x, y + 8].join(" ") + "Z", c, { w: 2 }); line("M" + x + " " + (y + 10) + "L" + x + " " + (y + 42), l, 1.6); } if (t === "leaf") sh("M" + x + " " + (y + 8) + "Q" + (x + 13) + " " + (y + 20) + " " + x + " " + (y + 34) + "Q" + (x - 13) + " " + (y + 20) + " " + x + " " + (y + 8) + "Z", c, { w: 2 }); break;
      case "cuff": line("M78 92Q84 100 82 108", c, 6); break; case "cherry": line("M" + x + " " + (y - 4) + "L" + (x - 5) + " " + (y + 10) + "M" + x + " " + (y - 4) + "L" + (x + 7) + " " + (y + 12), "#3c8d40", 2.2); gem("round", x - 5, y + 13, 5.4, "#e63950"); gem("round", x + 7, y + 15, 5.4, "#e63950"); break; case "bolt": sh(boltD(x, y + 10, 13), c, { w: 1.8 }); break;
      case "bud": sh("E70 108 6 7", "#ffffff", { w: 1.8, o: "#8f9bb3" }); sh("R68 111 6 19 3", "#ffffff", { w: 1.8, o: "#8f9bb3" }); break; case "multi": gem("round", x, y - 3, 4, c); gem("round", 79, 115, 3.4, c); gem("round", 82, 104, 3, c); line("E" + x + " " + (y + 6) + " 6 7", c, 2.6); break; case "hear": sh("M66 92C70 78 88 82 86 100C85 110 80 116 76 118C80 104 78 94 66 92Z", c, { w: 1.8 }); line("M68 94Q62 104 68 112", al(c, .8), 2.4); break;
    }
  });
}
function neckwear(a, M) {
  var t = a.neck, c = a.neckC, l = ln(c), i, S = M.sh; straps(a, M); if (t === "none") return;
  function chain(y, w, th) { var d = "M" + -w + " 198Q" + -w * .8 + " " + (y - 6) + " 0 " + y + "Q" + w * .8 + " " + (y - 6) + " " + w + " 198"; line(d, l, (th || 2.2) + 1.6); line(d, c, th || 2.2); }
  function beads(y, w, r, col) { for (i = 0; i <= 14; i++) { var u = i / 14, x = -w + 2 * w * u, yy = 198 + (y - 198) * Math.sin(u * 3.1416); gem(col ? "pearl" : "round", x, yy, r, col || (t === "beads" ? RB[i % 6] : c)); } }
  switch (t) {
    case "chain": chain(226, 20); break; case "heart": chain(232, 20); gem("heart", 0, 241, 9, c); break; case "star": chain(232, 20); gem("star", 0, 241, 9, c); break; case "moon": chain(232, 20); gem("moon", 0, 242, 9, c); break; case "gem": chain(232, 20, 3); gem("diamond", 0, 246, 13, a.neckC === "#f2c14e" ? "#4dabf7" : c); break; case "locket": chain(236, 20); sh("E0 247 9 11", c, { w: 2 }); line("M0 237L0 257", al(l, .6), 1.4); break;
    case "cross": chain(232, 20); sh("M-3 236L3 236L3 242L9 242L9 248L3 248L3 261L-3 261L-3 248L-9 248L-9 242L-3 242Z", c, { w: 1.6 }); break; case "pearl": beads(222, 21, 4.4, "#fff6ee"); break; case "beads": beads(228, 21, 4.6); break; case "shell": beads(224, 21, 3.6, "#f7e8d5"); sh("M-8 226Q0 214 8 226L4 238L-4 238Z", "#ffd9c0", { w: 1.8 }); break;
    case "choker": sh("M-18 184Q0 193 18 184L19 192Q0 202 -19 192Z", c, { w: 1.8 }); gem("round", 0, 194, 4, "#ffffff"); break; case "thick": chain(236, 22, 6); C.save(); C.setLineDash([2, 6]); line("M-22 198Q-17 230 0 236Q17 230 22 198", dk(c, .4), 6, "butt"); C.restore(); break; case "layer": chain(218, 19); chain(232, 21); chain(248, 23); gem("round", 0, 250, 4, c); break;
    case "name": chain(230, 20); txt((a.name || "A").charAt(0).toUpperCase(), 0, 242, 20, c, { o: l, lw: 3 }); break; case "medal": sh("M-24 198L-6 262L6 262L24 198L16 196L0 246L-16 196Z", "#e03131", { w: 1.8 }); sh("E0 272 15 15", "#ffd43b", { w: 2, g: rg(-4, 267, 18, "#fff3b0", "#e6a817") }); txt("1", 0, 273, 17, "#8a5a00"); break;
    case "scarf": case "long": sh("M-27 184C-12 196 12 196 27 184C38 196 38 212 28 218C12 230 -12 230 -28 218C-38 212 -38 196 -27 184Z", c, { in: function () { [-20, -8, 4, 16].forEach(function (x) { line("M" + x + " 180L" + (x + 6) + " 234", lt(c, .45), 4); }); } }); sh(t === "long" ? "M8 216L32 212L38 360L14 364Z" : "M8 216L30 212L34 284L12 288Z", c, { in: function () { for (i = 230; i < 370; i += 22) line("M0 " + i + "L50 " + (i - 4), lt(c, .45), 6); } }); break;
    case "band": sh("M-26 192Q0 206 26 192L30 204L2 240L-30 204Z", c, { in: function () { [[-14, 206], [0, 212], [14, 206], [0, 226]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 2.6 2.6", "#fff"); }); } }); break; case "lei": for (i = 0; i <= 14; i++) { var u = i / 14; flower(-32 + 64 * u, 202 + 62 * Math.sin(u * 3.1416), 11, RB[i % 6], "#fff3b0"); } break;
    case "whistle": chain(256, 22); sh("M-8 256L12 256L12 262C12 272 -6 274 -8 264Z", c, { w: 2 }); break; case "lany": line("M-22 198L-4 290M22 198L4 290", c, 5); sh("R-18 290 36 46 5", "#ffffff", { w: 2 }); fill("R-18 292 36 10 3", c); fill("E0 314 7 7R-10 324 20 7 3", "#ced4da"); break; case "key": chain(236, 20); line("E0 243 6 6M0 249L0 266M0 260L6 260M0 265L6 265", l, 5); line("E0 243 6 6M0 249L0 266M0 260L6 260M0 265L6 265", c, 3); break;
    case "boa": for (i = 0; i <= 22; i++) { u = i / 22; fluff2(-46 + 92 * u + (u < .5 ? -6 : 6), 208 + (Math.abs(u - .5) > .3 ? (Math.abs(u - .5) - .3) * 460 : Math.cos((u - .5) * 5) * 6), 11, i % 2 ? c : lt(c, .15)); } break; case "bell": sh("M-18 184Q0 193 18 184L19 193Q0 203 -19 193Z", c === "#f2c14e" ? "#e03131" : c, { w: 1.8 }); sh("E0 204 9 9", "#ffd43b", { w: 2 }); line("M-6 206L6 206M0 206L0 212", "#8a5a00", 2); break;
  }
}
/* ---------- bags ---------- */
var BAGK = { back: "back", mini: "back", school: "back", guitar: "back", string: "back", tote: "hand", duffel: "hand", hand: "hand", clutch: "hand", shop: "hand", bucket: "hand", lunch: "hand", suit: "floor", brief: "hand", laptop: "cross", basket: "hand", heart: "cross", cat: "cross", star: "cross", cross: "cross", satchel: "cross", fluffy: "cross", clear: "hand", strawb: "cross", baguette: "cross", belt: "belt" };
function bagBack(a, M) {
  var t = a.bag, c = a.bagC, c2 = a.bagC2, S = M.sh; if (BAGK[t] !== "back") return;
  if (t === "guitar") { at(20, 300, .5, 1, function () { sh("R-13 -190 26 130 8", c, {}); sh("M-34 -60C-46 -40 -30 -24 -36 0C-58 26 -46 96 0 96C46 96 58 26 36 0C30 -24 46 -40 34 -60Z", c, { g: hg(-50, 50, c, .2) }); }); return; }
  var w = S + (t === "mini" ? 10 : 20), y0 = 206, y1 = t === "mini" ? 330 : 380; sh("R" + -w + " " + y0 + " " + w * 2 + " " + (y1 - y0) + " 26", c, { g: hg(-w, w, c, .22) }); line("M-14 " + (y0 - 2) + "Q0 " + (y0 - 22) + " 14 " + (y0 - 2), ln(c), 9); line("M-14 " + (y0 - 2) + "Q0 " + (y0 - 22) + " 14 " + (y0 - 2), c2, 5.4);
  if (t !== "string") both(function () { sh("R" + (w - 8) + " " + (y1 - 84) + " 18 60 8", dk(c, .1), {}); }); if (t === "school") both(function () { sh("R" + (w - 12) + " " + (y1 - 60) + " 12 22 3", "#ffd43b", { w: 2 }); });
}
function straps(a, M) {
  var t = a.bag, c = a.bagC, c2 = a.bagC2, k = BAGK[t], S = M.sh;
  if (k === "back") { var st = t === "string" ? 3.4 : t === "guitar" ? 8 : 10, col = t === "back" || t === "mini" ? c : c2; if (t === "guitar") { line("M-" + (S - 6) + " 206Q10 270 " + (M.wa + 2) + " 356", ln(c), st + 4); line("M-" + (S - 6) + " 206Q10 270 " + (M.wa + 2) + " 356", c, st); return; } both(function () { var d = "M" + (S - 18) + " 204C" + [S - 20, 240, S - 14, 290, S - 2, 322].join(" "); line(d, ln(col), st + 4.4); line(d, col, st); if (t !== "string") sh("R" + (S - 26) + " 262 16 9 2", c2, { w: 1.8 }); }); }
  if (k === "cross" && t !== "baguette") { var d = "M-" + (S - 12) + " 206Q0 280 " + (M.hp + 2) + " 372"; line(d, ln(c), 8.4); line(d, t === "fluffy" ? dk(c, .2) : c, 4.6); }
}
function bagBody(a) {      // origin = middle of the top edge
  var t = a.bag, c = a.bagC, q = a.bagC2, l = ln(c), i; function box(w, h, r, o) { sh("R" + -w / 2 + " 0 " + w + " " + h + " " + (r || 7), c, Object.assign({ g: hg(-w / 2, w / 2, c, .18) }, o)); } function handle(w, h, col) { var d = "M" + -w + " 3C" + [-w, -h * 1.3, w, -h * 1.3, w, 3].join(" "); line(d, ln(col || c), 7.6); line(d, col || c, 4); }
  switch (t) {
    case "tote": case "shop": handle(17, 32, t === "shop" ? q : c); sh("M-32 0L32 0L36 74L-36 74Z", c, { g: hg(-34, 34, c, .16) }); if (t === "shop") { txt("PEAR", 0, 42, 18, q); fill(pearD(0, 21, 9), q); } else fill(heartD(0, 34, 14), q); break;
    case "duffel": handle(22, 32, q); sh("R-52 0 104 54 20", c, { g: vg(0, 54, lt(c, .1), dk(c, .16)) }); line("M-26 2L-26 52M26 2L26 52", q, 7); line("M-40 11L40 11", al(l, .7), 2.4); fill(heartD(0, 32, 12), q); break;
    case "hand": handle(18, 28); sh("M-28 0L28 0L38 50Q0 60 -38 50Z", c, { g: hg(-36, 36, c, .2) }); sh("M-29 0L29 0L20 24Q0 30 -20 24Z", lt(c, .1), { w: 2 }); fill("E0 25 5 5", "#ffd43b"); break; case "clutch": sh("R-34 -6 68 38 6", c, { g: hg(-34, 34, c, .18) }); line("M-32 -2L0 16L32 -2", l, 2.4); fill("E0 16 5 5", "#ffd43b"); break;
    case "bucket": handle(20, 34); sh("M-28 0L28 0L33 60Q0 70 -33 60Z", c, { g: hg(-32, 32, c, .2) }); line("M-28 10Q0 18 28 10", q, 3.4); break; case "lunch": handle(12, 18, q); box(60, 46, 8); line("M-30 16L30 16", l, 2.4); fill("R-7 12 14 9 2", q); flower(0, 34, 8, q, "#ffd43b"); break;
    case "brief": handle(12, 18); box(78, 52, 7); line("M-39 22L39 22", l, 2.4); fill("R-22 18 9 9 2R13 18 9 9 2", "#ffd43b"); break; case "basket": handle(28, 44, "#b97a34"); sh("M-34 0L34 0L27 42Q0 48 -27 42Z", c, { in: function () { for (i = -40; i < 44; i += 8) line("M" + i + " -4L" + i * .8 + " 50", al(l, .4), 2); for (i = 8; i < 44; i += 10) line("M-40 " + i + "L40 " + i, al(l, .4), 2); } }); [-18, 0, 18].forEach(function (x, k) { flower(x, -4, 11, RB[k * 2], "#fff3b0"); }); break;
    case "clear": handle(18, 30, q); sh("R-30 0 60 56 8", "#d0ebff", { g: al("#d0ebff", .5), o: l }); fill(heartD(-8, 30, 9), "#ff6b9d"); fill("R4 20 16 26 3", "#495057"); break; case "heart": sh(heartD(0, 26, 32), c, { g: rg(-8, 12, 50, lt(c, .2), dk(c, .16)) }); line("M-18 14Q0 24 18 14", al(l, .6), 2); break; case "star": sh(starD(0, 30, 38), c, { g: rg(-8, 16, 56, lt(c, .2), dk(c, .16)) }); break;
    case "cat": sh("M-28 6L-26 -12L-10 0L10 0L26 -12L28 6C38 40 20 52 0 52C-20 52 -38 40 -28 6Z", c, {}); fill("E-11 20 3 4.4E11 20 3 4.4", "#2b1a20"); line("M-7 31Q-3 35 0 30Q3 35 7 31", "#2b1a20", 2); break; case "strawb": sh("M0 0C30 -6 38 18 28 36C18 54 6 60 0 60C-6 60 -18 54 -28 36C-38 18 -30 -6 0 0Z", "#e63950", {}); sh("M-20 2L-6 -4L0 -12L6 -4L20 2L8 8L0 16L-8 8Z", "#40a356", { w: 2 }); [[-12, 24], [4, 20], [16, 28], [-2, 38], [10, 44], [-14, 42]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 1.8 2.8", "#ffe066"); }); break;
    case "satchel": case "laptop": box(t === "laptop" ? 78 : 66, 52, 7); sh("M-" + (t === "laptop" ? 39 : 33) + " 0L" + (t === "laptop" ? 39 : 33) + " 0L" + (t === "laptop" ? 36 : 30) + " 28Q0 34 -" + (t === "laptop" ? 36 : 30) + " 28Z", lt(c, .1), { w: 2 }); if (t === "laptop") fill(pearD(0, 16, 8), q); else fill("R-19 24 8 12 2R11 24 8 12 2", "#ffd43b"); break;
    case "fluffy": fluff2(0, 24, 32, c); break; case "baguette": line("M-24 6C-16 -90 16 -110 6 -150", ln(c), 7.4); line("M-24 6C-16 -90 16 -110 6 -150", c, 4); sh("R-36 0 72 32 13", c, { g: vg(0, 32, lt(c, .12), dk(c, .14)) }); fill("R-8 12 16 8 3", "#ffd43b"); break;
    default: box(56, 44, 9); sh("M-28 0L28 0L24 20Q0 26 -24 20Z", lt(c, .1), { w: 2 }); fill("E0 21 4 4", "#ffd43b");
  }
}
/* ---------- bottles and drinks: origin = where the hand holds it ---------- */
function bottle(a, x, y, k) {
  var t = a.bottle, c = a.botlC, q = a.botlC2, l = ln(c), i; at(x, y, 0, k || 1, function () {
    function body(w, y0, y1, r, col, o) { sh("R" + -w + " " + y0 + " " + w * 2 + " " + (y1 - y0) + " " + r, col || c, Object.assign({ g: hg(-w, w, col || c, .22) }, o)); } function straw(col) { line("M3 -32L9 -54L16 -56", ln(col), 5.6); line("M3 -32L9 -54L16 -56", col, 3.2); } function glass(w0, w1, y0, y1, col, o) { sh("M" + -w0 + " " + y0 + "L" + w0 + " " + y0 + "L" + w1 + " " + y1 + "Q0 " + (y1 + 5) + " " + -w1 + " " + y1 + "Z", col || c, Object.assign({ g: hg(-w0, w0, col || c, .18) }, o)); }
    switch (t) {
      case "sport": body(14, -26, 34, 8); body(10, -40, -26, 3, q === "#ffffff" ? dk(c, .25) : q); body(5, -47, -39, 2, "#ffffff"); fill("R-14 -4 28 9 1", al("#ffffff", .6)); break; case "flask": case "thermos": body(13, -28, 36, 6); body(11, -42, -28, 4, q === "#ffffff" ? dk(c, .35) : q); if (t === "thermos") line("M13 -14C28 -14 28 14 13 14", l, 7), line("M13 -14C28 -14 28 14 13 14", c, 4); fill(pearD(0, 4, 7), q); break;
      case "handle": glass(17, 12, -34, 36); body(19, -40, -32, 4, q === "#ffffff" ? dk(c, .2) : q); straw("#ff8fb1"); line("M17 -18C34 -18 34 12 14 12", l, 8.4); line("M17 -18C34 -18 34 12 14 12", c, 5); break; case "kids": body(15, -20, 34, 9); body(16, -30, -18, 5, q === "#ffffff" ? "#ff8fb1" : q); straw("#ffffff"); fill(heartD(0, 8, 9), "#ffffff"); line("M-12 -30C-12 -50 12 -50 12 -30", l, 6), line("M-12 -30C-12 -50 12 -50 12 -30", q === "#ffffff" ? "#ff8fb1" : q, 3.4); break;
      case "glass": body(12, -16, 36, 6, "#c5f6fa"); body(5, -40, -14, 3, "#c5f6fa"); body(6.5, -46, -38, 2, c); fill("R-12 2 24 14 1", "#ffffff"); break; case "coffee": case "hot": glass(15, 11, -28, 34, "#ffffff"); fill("M-14 -8L14 -8L12.4 16L-12.4 16Z", c === "#8ecae6" ? "#a47148" : c); body(17, -35, -27, 4, t === "hot" ? "#8b5a2b" : "#5c4033"); if (t === "hot") { fluff2(0, -38, 11, "#ffffff"); } line("M-4 -46Q-8 -54 -3 -60M6 -46Q2 -54 7 -60", al("#ffffff", .8), 3); break;
      case "bubble": glass(16, 11, -26, 34, "#e9c9a6"); [[-6, 28], [1, 30], [7, 27], [-3, 21], [4, 20], [-8, 19], [8, 17]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 3.4 3.4", "#3b2016"); }); sh("M-17 -26C-17 -42 17 -42 17 -26Z", al(c, .7), { o: l, w: 2 }); line("M2 -24L8 -58", ln(c), 8); line("M2 -24L8 -58", c, 5); break; case "smooth": case "slush": glass(16, 11, -26, 34, t === "slush" ? "#4dabf7" : "#ff8fa3"); if (t === "slush") fill("M-14 4L14 4L11 34L-11 34Z", "#ff4d6d"); sh("M-17 -26C-17 -44 17 -44 17 -26Z", "#ffffff", { g: al("#ffffff", .7), o: "#8f9bb3", w: 2 }); straw(c); break;
      case "juice": body(14, -26, 32, 3); straw("#ffffff"); fill("E0 6 9 9", "#ff922b"); line("M0 -3L3 -9", "#40a356", 3); break; case "can": body(13, -26, 30, 5); fill("R-11 -29 22 5 2", "#ced4da"); fill(boltD(0, 2, 13), q); break; case "mug": body(16, -20, 22, 6); line("M16 -10C32 -10 32 14 16 14", l, 8); line("M16 -10C32 -10 32 14 16 14", c, 4.6); fill(heartD(0, 1, 9), q); line("M-4 -28Q-8 -36 -3 -42M6 -28Q2 -36 7 -42", al("#adb5bd", .8), 3); break;
      case "shaker": glass(14, 12, -22, 34, "#dee2e6"); body(16, -34, -20, 4); body(6, -42, -33, 2); line("M-8 0L-2 0M-8 10L-2 10M-8 20L-2 20", "#868e96", 2); break; case "milk": sh("M-14 -20L0 -36L14 -20L14 34L-14 34Z", "#ffffff", { o: "#8f9bb3" }); fill("R-14 4 28 14 0", c); line("M-14 -20L14 -20", "#8f9bb3", 2); break; case "coco": sh("E0 6 22 22", "#7a4a24", {}); sh("E0 -8 17 7", "#fff8ec", { w: 2 }); straw(c); flower(-14, -14, 9, "#ff8fb1", "#ffe066"); break;
      case "heart": sh(heartD(0, 4, 24), c, { g: rg(-6, -8, 40, lt(c, .3), dk(c, .14)) }); body(6, -22, -10, 2, q === "#ffffff" ? dk(c, .3) : q); break; case "baby": body(13, -14, 34, 7, "#ffffff", { o: "#8f9bb3" }); fill("R-12 6 24 26 5", al(c, .4)); body(14, -22, -12, 3); sh("M-6 -22C-6 -30 -3 -32 -3 -38C-3 -42 3 -42 3 -38C3 -32 6 -30 6 -22Z", "#ffd8a8", { w: 2 }); break; case "lemon": body(16, -20, 32, 8, "#fff3bf"); fill("E-4 14 7 7E7 4 6 6", "#ffd43b"); body(13, -28, -19, 3, "#ced4da"); straw(c); break;
      case "bear": body(15, -12, 34, 10); both(function () { sh("E11 -28 6 6", c, { w: 2 }); }); sh("E0 -20 15 13", c, { w: 2 }); fill("E-5 -22 1.8 2.2E5 -22 1.8 2.2E0 -17 2.4 1.8", "#2b1a20"); fill("E0 10 8 10", lt(c, .5)); break; case "spark": body(14, -26, 34, 8); clip("R-14 -26 28 60 8", function () { var r = rnd(3); for (i = 0; i < 50; i++) fill("E" + (r() * 28 - 14) + " " + (r() * 60 - 26) + " 1.3 1.3", i % 2 ? "#fff" : q); }); body(10, -38, -25, 3, dk(c, .3)); break;
    }
  });
}
/* ---------- clickers and keyrings: origin = the ring ---------- */
function clicker(a, x, y, k) {
  var t = a.click, c = a.clickC, q = a.clickC2, i; if (t === "none") return; at(x, y, 0, k || 1, function () {
    line("E0 4 5 5", "#868e96", 2.6); line("M0 9L0 18", "#adb5bd", 2.6); var y0 = 18;
    function key(x, y, col, ch) { sh("R" + (x - 10) + " " + y + " 20 20 5", dk(col, .15), { w: 2 }); sh("R" + (x - 7) + " " + (y + 1.5) + " 14 13 4", lt(col, .22), { w: 1.2 }); txt(ch, x, y + 8.4, 10, dk(col, .65)); }
    function beast(ear) { ear(); sh("E0 32 14 12.5", c, { w: 2 }); fill("E-5 30 1.8 2.2E5 30 1.8 2.2", "#2b1a20"); fill("E0 35 2.4 1.8", "#ff7aa8"); }
    switch (t) {
      case "keycap": key(0, y0, c, (a.name || "A").charAt(0).toUpperCase()); break; case "duo": key(0, y0, c, ""); fill(heartD(0, y0 + 8, 5), dk(c, .65)); key(0, y0 + 21, q === "#ffffff" ? "#a5d8ff" : q, "A"); break; case "trio": ["#ff8fb1", "#ffd43b", "#74c0fc"].forEach(function (z, j) { key((j - 1) * 21, y0 + (j === 1 ? 4 : 0), j ? z : c, "MES"[j]); }); break;
      case "heart": sh(heartD(0, 33, 14), c, { w: 2 }); fill("E-5 27 3 2.4", al("#ffffff", .7)); break; case "star": sh(starD(0, 34, 16), c, { w: 2 }); break; case "paw": sh("E0 34 14 14", c, { w: 2 }); fill("E0 38 5.4 4.4E-7 32 2.4 3E-2.6 28 2.4 3E2.6 28 2.4 3E7 32 2.4 3", q); break; case "flower": flower(0, 34, 17, c, q); break;
      case "bear": beast(function () { both(function () { sh("E10 22 5 5", c, { w: 2 }); }); }); break; case "bun": beast(function () { both(function () { sh("E5 14 4 11", c, { w: 2 }); }); }); break; case "frog": both(function () { sh("E8 22 6 6", c === "#ff8fb1" ? "#69db7c" : c, { w: 2 }); }); sh("E0 32 15 11", c === "#ff8fb1" ? "#69db7c" : c, { w: 2 }); fill("E-8 21 2.4 2.8E8 21 2.4 2.8", "#2b1a20"); line("M-7 34Q0 40 7 34", "#2b1a20", 1.8); break;
      case "pop": sh("R-14 18 28 28 7", c, { w: 2 }); for (i = 0; i < 9; i++) fill("E" + (-8 + (i % 3) * 8) + " " + (24 + (i / 3 | 0) * 8) + " 3 3", i % 2 ? lt(c, .5) : dk(c, .2)); break; case "spin": for (i = 0; i < 3; i++) { var g = i * 2.094 - 1.57; sh("E" + Math.cos(g) * 10 + " " + (34 + Math.sin(g) * 10) + " 7.4 7.4", c, { w: 2 }); fill("E" + Math.cos(g) * 10 + " " + (34 + Math.sin(g) * 10) + " 3 3", "#495057"); } sh("E0 34 6 6", q, { w: 2 }); break;
      case "cube": sh("R-12 20 24 24 5", c, { w: 2 }); [[-5, 27], [5, 27], [-5, 37], [5, 37]].forEach(function (p, j) { fill("E" + p[0] + " " + p[1] + " 3.2 3.2", RB[j]); }); break; case "duck": sh("E2 38 14 9", "#ffd43b", { w: 2 }); sh("E-4 26 9 8.6", "#ffd43b", { w: 2 }); fill("E-6 25 1.6 2", "#2b1a20"); fill("M-12 26L-20 29L-12 31Z", "#ff922b"); break; case "pear": sh(pearD(0, 34, 15), c, { w: 2 }); line("M0 21L3 16", "#40a356", 3); break;
      case "pom": fluff2(0, 34, 16, c); break; case "letter": sh("R-11 18 22 28 5", c, { w: 2 }); txt((a.name || "A").charAt(0).toUpperCase(), 0, 33, 18, q); break; case "key": [-.3, .3].forEach(function (r, j) { at(0, 16, r, 1, function () { line("E0 6 5 5M0 11L0 28M0 22L5 22M0 27L5 27", ["#8a5a00", "#495057"][j], 5); line("E0 6 5 5M0 11L0 28M0 22L5 22M0 27L5 27", ["#ffd43b", "#ced4da"][j], 3); }); }); break; case "light": sh("R-6 18 12 24 4", c, { w: 2 }); sh("M-8 42L8 42L11 50L-11 50Z", "#fff3bf", { w: 2 }); break;
      case "mini": teddy(0, 38, .55, c); break; case "donut": sh("E0 34 15 15", "#e0a458", { w: 2 }); fill("E0 33 13 12.4", c); fill("E0 34 5 5", "#e0a458"); for (i = 0; i < 8; i++) line("M" + Math.cos(i * .785) * 8 + " " + (33 + Math.sin(i * .785) * 8) + "L" + Math.cos(i * .785 + .3) * 10 + " " + (33 + Math.sin(i * .785 + .3) * 10), RB[i % 6], 2.2); break; case "boba": bottle({ bottle: "bubble", botlC: c, botlC2: q }, 0, 40, .5); break; case "ball": soccer(0, 34, 14); break;
      case "cheese": sh("M-15 40L13 22L15 40Z", "#ffd43b", { w: 2 }); fill("E-2 36 2.6 2.4E7 33 2.6 2.6", "#e6a817"); break; case "cam": sh("R-14 22 28 20 4", c, { w: 2 }); sh("E0 32 7 7", "#343a40", { w: 1.8 }); fill("E-2 30 2 2", "#fff"); break;
    }
  });
}
/* ---------- wrists ---------- */
function wrists(a, M) {
  var t = a.wrist, c = a.wristC, l = ln(c), i; if (t === "none") return;
  eachArm(M, function (p, d, k) {
    if (k === 0 && t !== "both") return; var e = limb(p, M.aw, 0, .93, 0).end, w = e.w + 1.6;
    at(e.x, e.y, e.a, 1, function () {
      function ring(x, col, th) { line("M" + x + " " + -w + "Q" + (x + 4) + " 0 " + x + " " + w, ln(col), th + 2.2); line("M" + x + " " + -w + "Q" + (x + 4) + " 0 " + x + " " + w, col, th); } function bd(x, f, r) { for (i = 0; i < 6; i++) { var y = -w + i * w * .4; gem("round", x + 4 * (1 - y * y / w / w), y, r || 2.7, f(i)); } }
      switch (t) {
        case "band": ring(0, c, 5); for (i = 0; i < 4; i++) fill("E" + 2 + " " + (-w * .7 + i * w * .46) + " 1.4 1.4", RB[i]); break; case "beads": case "both": bd(0, function () { return c; }); break; case "rainbow": bd(0, function (i) { return RB[i % 6]; }, 3); break; case "letters": bd(0, function () { return "#ffffff"; }, 3.2); break; case "pearl": bd(0, function () { return "#fff6ee"; }, 2.9); break; case "shell": bd(0, function (i) { return i % 2 ? "#ffd9c0" : "#f7e8d5"; }, 3); break;
        case "bangle": case "chain": case "silver": ring(0, t === "silver" ? "#dee2e6" : c, 3); break; case "stack": ring(-9, c, 2.6); ring(-3, lt(c, .4), 2.6); ring(3, c, 2.6); break; case "charm": ring(0, c, 2.4); gem("heart", 9, -4, 4, "#ff6b9d"); gem("star", 9, 4, 4, "#ffd43b"); break; case "loom": ring(-4, "#ff6b6b", 3); ring(0, "#4dabf7", 3); ring(4, "#69db7c", 3); break; case "gold": ring(0, "#ffd43b", 9); break; case "glow": ring(0, "#b2ff59", 5); break; case "knot": ring(-2, c, 3); ring(3, dk(c, .3), 3); break; case "leather": ring(0, c === "#f2c14e" ? "#7a4a24" : c, 7); break; case "sweat": ring(0, c, 13); ring(0, lt(c, .6), 3); break;
        case "watch": ring(0, c === "#f2c14e" ? "#7a4a24" : c, 5); sh("E4 0 7.4 7.4", "#ffffff", { w: 2.2, o: "#b8860b" }); line("M4 0L4 -4M4 0L7 1", "#333", 1.4); break; case "smart": case "digital": case "fit": ring(0, c, 6); sh("R" + (t === "fit" ? "-1 -5 9 10 3" : "-4 -7 15 14 4"), "#22252b", { w: 1.8 }); fill(t === "digital" ? "R-1 -3 9 6 1" : "E3.6 0 2.8 2.8", t === "digital" ? "#b2ff59" : "#4cc9f0"); break; case "cors": ring(0, "#69db7c", 3); flower(3, 0, 10, c, "#fff3b0"); break;
      }
    });
  });
}
/* ---------- things in the hands ---------- */
var UPR = { phone: 1, balloon: 1, wand: 1, sword: 1, mic: 1, ice: 1, lolly: 1, umbrella: 1, trophy: 1, cam: 1, tablet: 1, game: 1, paint: 1, flag: 1, pizza: 1, flowers: 1, teddy: 1, popcorn: 1, kite: 1, book: 1, laptop: 1, rattle: 1 };
function grips(a) { var g = [false, false], k = BAGK[a.bag]; if (k === "hand") g[0] = true; if (a.bottle !== "none") g[1] = true; if (UPR[a.extra] || /shield|bat|racket|cane|crutch|guitar/.test(a.extra)) { if (g[1]) g[0] = true; else g[1] = true; } return g; }
function heldThings(a, M) {
  var i, k = BAGK[a.bag], c = a.extraC, t = a.extra, clickAt = null;
  function H(n) { var e = wristAt(M, n); return { x: (e.x + Math.cos(e.a) * 13) * (n ? -1 : 1), y: e.y + Math.sin(e.a) * 13, up: M.arm[n][2][1] < 300 }; }
  function fingers(n) { var e = wristAt(M, n); C.save(); if (n) C.scale(-1, 1); at(e.x, e.y, e.a, 1, function () { var d = "M9 -10C16 -14 27 -11 27 0C27 11 16 13 9 9C14 4 14 -5 9 -10Z"; line(d, ln(a.skin), 3.4); fill(d, a.skin); line("M14 -4L26 -4M14 3L26 3", al(ln(a.skin), .5), 1.4); }); C.restore(); }
  wrists(a, M);
  if (k === "cross") at(M.hp + 6, a.bag === "baguette" ? 356 : 372, 0, 1, function () { bagBody(a); }), clickAt = [M.hp - 10, 400]; if (k === "belt") { sh("M" + -(M.wa + 6) + " 350Q0 362 " + (M.wa + 6) + " 350L" + (M.wa + 6) + " 359Q0 371 " + -(M.wa + 6) + " 359Z", dk(a.bagC, .1), { w: 2 }); sh("M-34 354Q0 362 34 354C40 384 20 394 0 394C-20 394 -40 384 -34 354Z", a.bagC, {}); line("M-24 366Q0 374 24 366", a.bagC2, 3.4); clickAt = [30, 374]; }
  if (k === "floor") { at(-(M.sh + 62), 590, 0, 1, function () { line("M-14 0L-14 -112L14 -112L14 0", "#868e96", 5); sh("R-36 0 72 112 9", a.bagC, { g: hg(-36, 36, a.bagC, .2) }); line("M-18 8L-18 104M0 8L0 104M18 8L18 104", al(ln(a.bagC), .4), 3); fill("E-24 116 7 7E24 116 7 7", "#343a40"); fill(heartD(0, 50, 13), a.bagC2); }); }
  if (k === "hand") { var h = H(0); at(h.x, h.y + (a.bag === "clutch" ? 4 : 24), 0, 1, function () { bagBody(a); }); fingers(0); clickAt = [h.x - 22, h.y + 34]; }
  if (k === "back") clickAt = [M.sh + 4, 330];
  var hb = a.bottle !== "none"; if (hb) { h = H(1); bottle(a, h.x, h.y - (h.up ? 6 : -4), 1.12); fingers(1); }
  if (a.click !== "none") { if (!clickAt) clickAt = [-(M.wa - 2), 356]; clicker(a, clickAt[0], clickAt[1], 1.1); }
  var n = hb ? 0 : 1; if (k === "hand" && hb) n = 0; h = H(n); var hx = h.x, hy = h.y, sd = n ? -1 : 1;
  if (UPR[t] || /shield|bat|racket|cane|crutch|guitar/.test(t)) at(hx, hy, 0, 1, function () {
    switch (t) {
      case "phone": at(0, -8, sd * .12, 1, function () { sh("R-14 -28 28 54 6", c, { w: 2.4 }); fill(pearD(5, -14, 5), "#ffffff"); sh("R-11 -25 11 11 3", dk(c, .2), { w: 1.4 }); fill("E-7.6 -21.6 2.2 2.2E-3.4 -17.6 2.2 2.2", "#22252b"); }); break; case "tablet": case "book": case "laptop": at(0, -10, sd * .08, 1, function () { sh("R-30 -40 60 78 6", c, { w: 2.4 }); if (t === "book") { fill("R-22 -28 44 16 2", lt(c, .7)); line("M-24 -38L-24 36", al(ln(c), .7), 2); fill(starD(0, 12, 12), lt(c, .7)); } else fill(pearD(0, 0, 13), "#ffffff"); }); break;
      case "balloon": line("M0 6Q" + sd * 14 + " -70 " + sd * 26 + " -150", "#868e96", 2.4); at(sd * 28, -196, 0, 1, function () { sh("M0 48C-30 34 -40 4 -34 -16C-24 -52 24 -52 34 -16C40 4 30 34 0 48L6 56L-6 56Z", c, { g: rg(-12, -22, 74, lt(c, .45), dk(c, .14)) }); fill("E-13 -22 6 11", al("#ffffff", .7)); }); break;
      case "wand": line("M0 30L" + sd * 10 + " -48", "#7a4a8a", 8); line("M0 30L" + sd * 10 + " -48", "#e5dbff", 4.6); sh(starD(sd * 12, -62, 20), "#ffd43b", {}); for (i = 0; i < 4; i++) fill(starD(sd * (34 + i * 7), -80 + i * 17, 5, 4, .25), c); break; case "sword": line("M0 4L" + sd * 16 + " -118", "#495057", 14); line("M0 4L" + sd * 16 + " -118", "#e9ecef", 9.6); sh("R-20 -10 40 9 4", c, {}); line("M0 0L-2 22", ln(c), 10); line("M0 0L-2 22", c, 6); break;
      case "mic": at(0, -6, sd * .3, 1, function () { sh("R-6 -8 12 46 4", c, { w: 2 }); sh("E0 -20 12 13", "#868e96", { in: function () { for (i = -14; i < 16; i += 5) line("M" + i + " -36L" + (i + 10) + " -4M" + i + " -4L" + (i + 10) + " -36", al("#343a40", .5), 1.2); } }); }); break; case "ice": cone(0, -26, 1.05, c); break; case "lolly": line("M0 24L0 -28", "#adb5bd", 6); line("M0 24L0 -28", "#ffffff", 3.4); sh("E0 -44 21 21", c, {}); line("M0 -44C8 -50 10 -38 0 -36C-14 -34 -14 -56 2 -58C18 -58 20 -34 6 -28", "#ffffff", 4); break;
      case "umbrella": line("M0 24L" + sd * 6 + " -170", "#495057", 5); at(sd * 6, -166, 0, 1, function () { sh("M-104 6C-96 -76 96 -76 104 6C84 -8 66 -8 52 6C36 -8 16 -8 0 6C-16 -8 -36 -8 -52 6C-66 -8 -84 -8 -104 6Z", c, {}); line("M0 -56C-34 -40 -50 -16 -52 6M0 -56C34 -40 50 -16 52 6M0 -56L0 6", al(ln(c), .6), 2.4); }); break;
      case "rattle": line("M0 26L0 -20", "#ffffff", 7); sh("E0 24 8 8", c, { w: 1.8 }); sh("E0 -36 20 20", c, { in: function () { C.fillStyle = al("#ffffff", .8); C.fillRect(-30, -40, 60, 8); [-12, 0, 12].forEach(function (x) { fill(starD(x, -26, 4), "#ffe066"); }); } }); break;
      case "teddy": teddy(0, -6, 1.1, c === "#ff5d8f" ? "#c98d52" : c); break; case "trophy": at(0, -14, 0, 1, function () { both(function () { line("M16 -30C36 -34 34 -4 12 -4", "#c98f00", 6); }); sh("M-19 -38L19 -38C19 -8 10 0 0 2C-10 0 -19 -8 -19 -38Z", "#ffd43b", { g: hg(-19, 19, "#ffd43b", .25) }); sh("R-4 0 8 12 1", "#e6a817", { w: 2 }); sh("R-14 11 28 10 3", "#7a4a24", { w: 2 }); fill(starD(0, -20, 9), "#fff"); }); break; case "cam": sh("R-26 -24 52 36 7", c, {}); sh("R-12 -31 24 9 3", dk(c, .2), { w: 2 }); sh("E0 -6 13 13", "#343a40", {}); fill("E0 -6 8 8", "#4dabf7"); fill("E-3 -9 2.6 2.6", "#fff"); break;
      case "game": sh("M-32 -14C-20 -22 20 -22 32 -14C42 4 36 20 26 18C18 14 14 6 0 6C-14 6 -18 14 -26 18C-36 20 -42 4 -32 -14Z", c, {}); line("M-22 -8L-22 2M-27 -3L-17 -3", "#ffffff", 4); fill("E18 -8 3 3E24 -2 3 3E12 -2 3 3", "#ffffff"); break; case "paint": line("M0 26L" + sd * 6 + " -30", "#7a4a24", 6); sh("M" + (sd * 6 - 5) + " -28L" + (sd * 6 + 5) + " -28L" + (sd * 7 + 2) + " -52Z", c, { w: 2 }); break; case "flag": line("M0 40L0 -120", "#868e96", 6); sh("M2 -118C24 -130 40 -106 66 -118L66 -74C40 -62 24 -86 2 -74Z".replace(/(-?\d+) (-?\d+)/g, function (m, x, y) { return sd * x + " " + y; }), c, {}); break;
      case "pizza": slice(0, -16, 1.1); break; case "flowers": sh("M-14 -8L14 -8L5 34L-5 34Z", "#ffe8cc", { w: 2 }); [[-16, -22], [0, -30], [16, -22], [-8, -12], [9, -12]].forEach(function (p, j) { flower(p[0], p[1], 13, j % 2 ? c : lt(c, .5), "#ffd43b"); }); break; case "popcorn": sh("M-20 -20L20 -20L14 26L-14 26Z", "#ffffff", { in: function () { [-14, 0, 14].forEach(function (x) { line("M" + x + " -26L" + x * .7 + " 30", "#e03131", 6); }); } }); [[-14, -24], [-4, -30], [7, -29], [16, -23], [1, -22]].forEach(function (p) { sh("E" + p[0] + " " + p[1] + " 7.4 7", "#fff3bf", { w: 1.8 }); }); break; case "kite": line("M0 0Q" + sd * 40 + " -80 " + sd * 60 + " -190", "#868e96", 2.2); at(sd * 62, -230, sd * .3, 1, function () { sh("M0 -44L32 0L0 50L-32 0Z", c, {}); fill("M0 -44L32 0L0 0ZM0 0L0 50L-32 0Z", lt(c, .45)); line("M0 50Q-14 66 0 82Q14 96 0 112", ln(c), 2.6); [66, 88].forEach(function (y, j) { bowT(j ? 6 : -6, y, 7, RB[j * 3]); }); }); break;
      case "shield": sh("M-40 -46Q0 -60 40 -46C44 6 26 40 0 58C-26 40 -44 6 -40 -46Z", c, { g: hg(-40, 40, c, .2) }); line("M0 -52L0 54M-40 -8L40 -8", "#ffd43b", 7); break; case "bat": at(0, 0, sd * .25, 1, function () { sh("M-4 24L4 24L10 -96Q0 -108 -10 -96Z", "#d9a066", { g: hg(-9, 9, "#d9a066", .25) }); fill("R-5 6 10 20 2", "#343a40"); }); break; case "racket": at(0, 0, sd * .2, 1, function () { line("M0 26L0 -34", ln(c), 9); line("M0 26L0 -34", c, 5.4); clip("E0 -72 27 38", function () { for (i = -30; i < 34; i += 8) line("M" + i + " -114L" + i + " -30M-30 " + (i - 72) + "L30 " + (i - 72), "#adb5bd", 1.4); }); line("E0 -72 27 38", ln(c), 9); line("E0 -72 27 38", c, 5.4); }); break;
      case "cane": case "crutch": var fl = 706 - hy; if (t === "cane") { line("M0 " + fl + "L0 -4C0 -26 " + -sd * 24 + " -26 " + -sd * 24 + " -8", ln("#7a4a24"), 10); line("M0 " + fl + "L0 -4C0 -26 " + -sd * 24 + " -26 " + -sd * 24 + " -8", "#a0693a", 6); } else { line("M" + sd * 4 + " " + fl + "L" + -sd * 6 + " -150", "#495057", 9); line("M" + sd * 4 + " " + fl + "L" + -sd * 6 + " -150", "#dee2e6", 5); line("M" + (-sd * 6 - 14) + " -152L" + (-sd * 6 + 14) + " -152", c, 11); } break;
      case "guitar": at(-sd * 34, -60, sd * -.9, 1, function () { sh("R-6 -128 12 100 3", "#7a4a24", { w: 2 }); sh("M-24 -34C-34 -18 -20 -6 -26 10C-42 30 -32 68 0 68C32 68 42 30 26 10C20 -6 34 -18 24 -34C14 -44 -14 -44 -24 -34Z", c, { g: rg(-6, 6, 70, lt(c, .3), dk(c, .2)) }); fill("E0 12 10 10", "#2b1a16"); line("M-2 -120L-2 46M2 -120L2 46", "#f1f3f5", 1.4); }); break;
    }
  });
  if (UPR[t] || /shield|bat|racket|cane|crutch|guitar/.test(t)) fingers(n);
  if (t === "ball") soccer(-(M.sh + 40), 690, 26); if (t === "basket") hoopball(-(M.sh + 40), 688, 28); if (t === "skate") at(-(M.sh + 36), 640, -.12, 1, function () { sh("R-13 -68 26 138 13", c, {}); fill("E-14 -40 5 9E-14 44 5 9E14 -40 5 9E14 44 5 9", "#ffffff"); fill(starD(0, 0, 12), "#ffffff"); });
}
/* ---------- profile picture backgrounds, in pixels of the picture ---------- */
function backdrop(a, s, plain) {
  var t = a.bg, c = a.bgC, q = a.bgC2, i, r = rnd(12), x, y; C.save(); C.scale(s / 100, s / 100); function all(f) { C.fillStyle = f; C.fillRect(0, 0, 100, 100); }
  if (plain) { all(plain); C.restore(); return; } if (t === "none") { C.restore(); return; }
  all(c);
  switch (t) {
    case "fade": all(vg(0, 100, q, c)); break; case "rays": for (i = 0; i < 12; i++) { C.fillStyle = q; C.beginPath(); C.moveTo(50, 55); C.arc(50, 55, 100, i * .5236, i * .5236 + .2618); C.fill(); } break;
    case "dots": case "hearts": case "stars": case "bubbles": case "flowers": for (y = 0, i = 0; y < 110; y += 11, i++) for (x = i % 2 ? 6 : 0; x < 110; x += 12) { if (t === "dots") fill("E" + x + " " + y + " 2.3 2.3", q); else if (t === "hearts") fill(heartD(x, y, 2.8), q); else if (t === "stars") fill(starD(x, y, 3.2), q); else if (t === "flowers") flower(x, y, 3.6, q, "#ffd43b"); } if (t === "bubbles") { all(vg(0, 100, q, c)); for (i = 0; i < 22; i++) { x = r() * 100; y = r() * 100; var z = 2 + r() * 7; line("E" + x + " " + y + " " + z + " " + z, al("#ffffff", .8), .6); fill("E" + (x - z * .35) + " " + (y - z * .35) + " " + z * .2 + " " + z * .2, "#fff"); } } break;
    case "stripes": for (i = -10; i < 20; i += 2) { C.fillStyle = q; C.beginPath(); C.moveTo(i * 10, 0); C.lineTo(i * 10 + 10, 0); C.lineTo(i * 10 - 90, 100); C.lineTo(i * 10 - 100, 100); C.fill(); } break; case "check": C.fillStyle = q; for (y = 0; y < 8; y++) for (x = y % 2; x < 8; x += 2) C.fillRect(x * 12.5, y * 12.5, 12.6, 12.6); break;
    case "sky": case "park": case "city": all(vg(0, 100, "#8ed1fc", "#e3f6ff")); [[18, 18], [72, 12], [50, 30]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 9 4E" + (p[0] - 7) + " " + (p[1] + 1.4) + " 5 3E" + (p[0] + 7) + " " + (p[1] + 1.4) + " 5 3", al("#ffffff", .95)); }); if (t === "park") { fill("M0 70Q30 56 60 68Q82 76 100 64L100 100L0 100Z", "#8ccf6d"); fill("M0 82Q40 70 100 84L100 100L0 100Z", "#6fb955"); [[12, 60], [88, 58]].forEach(function (p) { fill("R" + (p[0] - 1.5) + " " + p[1] + " 3 14 .5", "#8a5a34"); fill("E" + p[0] + " " + (p[1] - 4) + " 9 10", "#4f9d48"); }); } if (t === "city") for (i = 0; i < 9; i++) { var h = 24 + r() * 34; fill("R" + i * 11.5 + " " + (100 - h) + " 11 " + h + " .6", ["#7c93b8", "#93a8c9", "#6b81a6"][i % 3]); for (y = 100 - h + 4; y < 98; y += 6) fill("R" + (i * 11.5 + 2) + " " + y + " 2.4 3 .2R" + (i * 11.5 + 6.4) + " " + y + " 2.4 3 .2", "#fff3b0"); } break;
    case "sunset": all(vg(0, 100, "#5f3dc4", "#ff922b")); C.fillStyle = rg(50, 78, 50, "#ffe066", "rgba(255,146,43,0)"); C.fillRect(0, 0, 100, 100); fill("E50 80 14 14", "#fff3b0"); fill("M0 84L100 84L100 100L0 100Z", "#7a2e6e"); break; case "beach": all(vg(0, 60, "#74c0fc", "#d0f4ff")); fill("R0 55 100 24 0", "#22b8cf"); fill("M0 76Q25 71 50 76Q75 81 100 75L100 100L0 100Z", "#ffe0a3"); fill("E82 16 9 9", "#ffe066"); break;
    case "space": case "stage": case "bokeh": all(t === "space" ? vg(0, 100, "#0b1030", "#3b1c6b") : vg(0, 100, "#2a1240", "#7a1f5c")); if (t === "space") { for (i = 0; i < 90; i++) fill("E" + r() * 100 + " " + r() * 100 + " " + (.2 + r() * .5) + " " + (.2 + r() * .5), "#fff"); fill("E80 22 9 9", "#ffb86b"); line("E80 22 15 3.4", "#ffd8a8", 1.4); } if (t === "stage") { [[20, "#ffd43b"], [50, "#ff8ad8"], [80, "#4cc9f0"]].forEach(function (p) { C.fillStyle = al(p[1], .28); C.beginPath(); C.moveTo(p[0], -4); C.lineTo(p[0] - 20, 100); C.lineTo(p[0] + 20, 100); C.fill(); }); } if (t === "bokeh") for (i = 0; i < 26; i++) { z = 3 + r() * 8; fill("E" + r() * 100 + " " + r() * 100 + " " + z + " " + z, al(RB[i % 6], .35)); } break;
    case "room": all("#ffe3ec"); for (i = 0; i < 100; i += 10) line("M" + i + " 0L" + i + " 74", "#ffd0de", 1.6); fill("R0 74 100 26 0", "#d9a77a"); fill("R62 12 28 30 2", "#ffffff"); fill("R64 14 24 26 1", "#a5d8ff"); line("M76 14L76 40M64 27L88 27", "#fff", 1.4); fill("R6 34 26 3 .5", "#b97a4b"); fill("R8 24 4 10 .5", "#4dabf7"); fill("R13 22 4 12 .5", "#ff6b6b"); fill("R18 26 4 8 .5", "#69db7c"); break; case "snow": all(vg(0, 100, "#a5c8ec", "#eaf4ff")); fill("M0 78Q40 66 100 80L100 100L0 100Z", "#ffffff"); for (i = 0; i < 60; i++) fill("E" + r() * 100 + " " + r() * 100 + " " + (.6 + r()) + " " + (.6 + r()), "#fff"); break;
    case "rainbow": all(vg(0, 100, "#a5d8ff", "#eaf7ff")); RB.forEach(function (z, i) { line("M" + (-6 + i * 4) + " 100C" + [-6 + i * 4, -8 + i * 5, 106 - i * 4, -8 + i * 5, 106 - i * 4, 100].join(" "), z, 4.4); }); break; case "confetti": for (i = 0; i < 80; i++) { x = r() * 100; y = r() * 100; at(x, y, r() * 3, 1, function () { fill("R-1.4 -.7 2.8 1.4 .3", RB[i % 6]); }); } break;
    case "stadium": all(vg(0, 60, "#1d3b6f", "#5c7fc0")); for (i = 0; i < 260; i++) fill("E" + r() * 100 + " " + (24 + r() * 34) + " .9 .9", RB[i % 6]); for (i = 0; i < 6; i++) { C.fillStyle = i % 2 ? "#4caf50" : "#43a047"; C.fillRect(0, 60 + i * 7, 100, 7.2); } fill("E12 12 5 3E88 12 5 3", "#fffbe0"); break;
  }
  C.restore();
}

/* ---------- pets: origin = the floor under the middle; about 120 high ---------- */
function pet(a) {
  var t = a.pet, c = a.petC, q = a.petC2, l = ln(c), i, D = "#241318"; if (t === "none") return;
  function eyes(x, y, r) { both(function () { fill("E" + x + " " + y + " " + r + " " + r * 1.15, D); fill("E" + (x - r * .3) + " " + (y - r * .4) + " " + r * .36 + " " + r * .36, "#fff"); }); }
  function noseM(y, s, col) { fill("M" + -s + " " + (y - s * .5) + "Q0 " + (y - s) + " " + s + " " + (y - s * .5) + "Q" + s * .6 + " " + (y + s * .6) + " 0 " + (y + s * .7) + "Q" + -s * .6 + " " + (y + s * .6) + " " + -s + " " + (y - s * .5) + "Z", col || D); line("M" + -s * 1.3 + " " + (y + s * 1.6) + "Q" + -s * .5 + " " + (y + s * 2.1) + " 0 " + (y + s * .8) + "Q" + s * .5 + " " + (y + s * 2.1) + " " + s * 1.3 + " " + (y + s * 1.6), D, 1.9); }
  // a sitting animal seen from the front
  function sit(o) {
    var b = o.b || 30, hy = o.hy || -88, hw = o.hw || 36, hh = o.hh || 31, belly = o.belly === undefined ? q : o.belly; if (o.tail) o.tail();
    sh("M" + -b * .7 + " -62C" + [-b * 1.2, -36, -b * 1.25, -4, -b * .8, 0].join(" ") + "L" + b * .8 + " 0C" + [b * 1.25, -4, b * 1.2, -36, b * .7, -62].join(" ") + "Z", c, { g: hg(-b, b, c, .16) }); if (belly) fill("E0 -28 " + b * .55 + " 26", belly);
    both(function () { sh("M" + b * .1 + " -30L" + b * .1 + " -4Q" + b * .35 + " 4 " + b * .62 + " -4L" + b * .6 + " -32", c, { w: 2.2 }); sh("E" + b * .95 + " -7 " + b * .4 + " 8", o.paw || c, { w: 2.2 }); }); if (o.back) o.back();
    if (o.ears) both(o.ears); sh("E0 " + hy + " " + hw + " " + hh, c, { g: rg(-8, hy - 10, hw * 1.7, lt(c, .12), dk(c, .1)), in: o.face }); if (o.muz) fill(o.muz, o.muzC || q); eyes(o.ex || 14, hy + (o.ey || -2), o.er || 5); noseM(hy + (o.ny || 10), o.ns || 4.4, o.nc); if (o.post) o.post();
  }
  function wh() { both(function () { line("M20 -78L42 -82M20 -74L42 -72", al(D, .55), 1.5); }); }
  function catEars() { sh("M10 -112L30 -136L36 -98Z", c, {}); fill("M17 -112L29 -126L32 -104Z", "#ffb3c1"); } function curl() { sh("M22 -8C60 -4 62 -44 46 -54C40 -56 36 -50 40 -46C48 -34 40 -20 20 -20Z", c, {}); }
  function bird(o) { sh("E0 -40 27 35", c, { g: rg(-8, -54, 56, lt(c, .16), dk(c, .14)) }); if (o.belly !== 0) fill("E0 -32 16 23", q); both(function () { sh("M22 -56C40 -44 38 -18 26 -10C20 -24 18 -40 22 -56Z", o.wing || dk(c, .14), {}); line("M9 -4L9 0M5 0L14 0", "#e8890c", 4); }); sh("E0 " + (o.hy || -78) + " " + (o.hw || 23) + " " + (o.hw || 23) * .95, o.head || c, { in: o.face }); eyes(o.ex || 9, (o.hy || -78) - 2, o.er || 4); if (o.beak) o.beak(); else sh("M-6 " + ((o.hy || -78) + 5) + "L6 " + ((o.hy || -78) + 5) + "L0 " + ((o.hy || -78) + 14) + "Z", "#ff922b", { w: 1.8 }); if (o.post) o.post(); }
  switch (t) {
    case "cat": sit({ ears: catEars, tail: curl, muz: "E0 -79 14 9", ey: -4, ny: 7, er: 6, nc: "#ff7a94", face: function () { line("M0 -120L0 -108M-9 -118L-7 -108M9 -118L7 -108", dk(c, .35), 4); }, post: wh }); break; case "siam": sit({ ears: function () { sh("M10 -112L30 -136L36 -98Z", "#5b4034", {}); }, tail: curl, belly: null, paw: "#5b4034", ey: -4, ny: 7, er: 6, muz: "E0 -82 22 20", muzC: "#6d4c3d", post: function () { eyes(14, -92, 6); both(function () { fill("E14 -92 5 6", "#4dabf7"); fill("E14 -92 2 5", D); }); } }); break;
    case "tiger": sit({ ears: function () { sh("E27 -114 11 11", c, {}); fill("E27 -113 6 6", D); }, tail: curl, muz: "E0 -78 16 10", ny: 8, er: 5.4, face: function () { line("M0 -122L0 -106M-10 -120L-8 -108M10 -120L8 -108", D, 4.4); both(function () { fill("M38 -96L24 -92L38 -88ZM38 -82L26 -80L36 -74Z", D); }); }, back: function () { both(function () { fill("M30 -46L16 -42L31 -38ZM35 -30L20 -26L35 -22Z", D); }); } }); break;
    case "dog": sit({ ears: function () { sh("M26 -112C46 -112 50 -82 42 -68C32 -68 26 -84 24 -100Z", dk(c, .28), {}); }, tail: function () { sh("M24 -14C46 -18 54 -36 50 -48C44 -50 36 -40 22 -32Z", c, {}); }, muz: "E0 -77 17 13", ny: 6, ns: 6, post: function () { sh("M-4 -64Q0 -52 4 -64Z", "#ff7a94", { w: 1.6 }); } }); break;
    case "shep": sit({ ears: function () { sh("M12 -108L24 -142L38 -100Z", dk(c, .4), {}); }, b: 31, face: function () { fill("E0 -112 30 18", dk(c, .55)); }, muz: "E0 -76 14 14", muzC: dk(c, .55), ny: 5, ns: 6, back: function () { fill("M-22 -62Q0 -50 22 -62L18 -44Q0 -36 -18 -44Z", dk(c, .5)); }, post: function () { sh("M-4 -62Q0 -50 4 -62Z", "#ff7a94", { w: 1.6 }); } }); break; case "husky": sit({ ears: function () { sh("M10 -110L25 -138L36 -100Z", c, {}); fill("M17 -110L25 -127L31 -104Z", "#ffb3c1"); }, face: function () { fill("M0 -96C10 -112 34 -100 38 -80L30 -56L-30 -56L-38 -80C-34 -100 -10 -112 0 -96Z", "#ffffff"); }, ny: 6, ns: 6, post: function () { both(function () { fill("E14 -90 5 6", "#4dabf7"); fill("E14 -90 2.6 3", D); }); }, tail: function () { fluff2(38, -36, 18, c); } }); break;
    case "poodle": both(function () { fluff2(33, -84, 17, c); }); sh("M-18 -56L18 -56L20 0L-20 0Z", c, {}); fluff2(0, -42, 26, c); both(function () { fluff2(16, -6, 12, c); }); sh("E0 -88 24 24", c, {}); fluff2(0, -112, 23, c); eyes(9, -90, 4.6); noseM(-78, 4.6); break; case "pug": sit({ hw: 35, hh: 29, ears: function () { sh("M20 -112C34 -114 44 -98 38 -88C30 -90 24 -98 20 -112Z", D, {}); }, muz: "E0 -76 20 15", muzC: "#4a3238", ny: 4, ns: 5.6, ex: 18, er: 7, ey: -3, belly: null, face: function () { line("M-10 -106Q0 -100 10 -106M-8 -99Q0 -94 8 -99", al(l, .6), 2); } }); break;
    case "saus": sh("M-86 -26C-104 -42 -100 -52 -94 -52", c, { w: 7 }); line("M-80 -34C-98 -40 -102 -54 -98 -60", l, 9); line("M-80 -34C-98 -40 -102 -54 -98 -60", c, 5); sh("R-84 -46 140 32 16", c, { g: vg(-46, -14, lt(c, .1), dk(c, .14)) }); [-66, -44, 24, 44].forEach(function (x) { sh("R" + (x - 7) + " -20 14 20 6", c, { w: 2.2 }); }); sh("M40 -70C60 -80 84 -66 88 -50C98 -48 106 -40 104 -32C96 -26 70 -28 52 -32C40 -38 36 -56 40 -70Z", c, {}); sh("M44 -70C30 -66 28 -40 38 -30C50 -34 54 -56 44 -70Z", dk(c, .28), {}); fill("E70 -56 4 4.6", D); fill("E103 -40 5.4 4.6", D); break;
    case "rabbit": sit({ b: 27, hw: 30, hh: 27, hy: -78, ears: function () { sh("M4 -98C-2 -140 6 -160 16 -160C28 -156 28 -124 22 -96Z", c, {}); fill("M10 -104C6 -134 10 -148 16 -149C22 -144 22 -122 18 -102Z", "#ffb3c1"); }, muz: "E0 -68 12 9", ny: 6, ns: 3.8, nc: "#ff7a94", tail: function () { fluff2(30, -14, 10, "#ffffff"); }, post: function () { fill("R-3.4 -60 3.2 5 .5R.2 -60 3.2 5 .5", "#fff"); } }); break;
    case "hamster": case "guinea": sh("E0 -34 36 34", c, { g: rg(-8, -46, 60, lt(c, .14), dk(c, .1)), in: function () { if (t === "guinea") { C.fillStyle = q; C.fillRect(-10, -80, 20, 90); fill("E30 -20 20 26", dk(c, .5)); } } }); fill("E0 -20 20 20", q); both(function () { sh("E24 -64 9 9", c, {}); fill("E24 -63 5 5", "#ffb3c1"); sh("E8 -24 6 8", "#ffd0c2", { w: 1.8 }); sh("E14 -2 9 5", "#ffd0c2", { w: 1.8 }); fill("E24 -38 7 5", al("#ff8fa3", .55)); }); eyes(12, -48, 4.6); noseM(-40, 3.4, "#ff7a94"); break; case "mouse": both(function () { sh("E22 -66 18 18", c, {}); fill("E22 -65 11 11", "#ffb3c1"); }); line("M26 -8C54 -4 50 -34 66 -30", l, 6); line("M26 -8C54 -4 50 -34 66 -30", "#ffb3c1", 3.4); sh("M0 -70C24 -66 32 -30 28 -10C24 2 -24 2 -28 -10C-32 -30 -24 -66 0 -70Z", c, {}); fill("E0 -18 16 16", q); eyes(10, -48, 4.4); noseM(-38, 3.4, "#ff7a94"); break;
    case "parrot": sh("M-8 -10L-14 26L0 34L14 26L8 -10Z", "#4dabf7", {}); bird({ belly: 0, wing: "#4dabf7", hy: -84, face: function () { both(function () { fill("E10 -84 10 12", "#fff"); }); }, beak: function () { sh("M-9 -82C-6 -90 6 -90 9 -82C8 -70 2 -66 0 -62C-2 -66 -8 -70 -9 -82Z", "#343a40", { w: 1.8 }); }, post: function () { both(function () { line("M24 -40L30 -24", "#ffd43b", 5); }); } }); break; case "budgie": bird({ hy: -74, head: "#ffe066", face: function () { line("M-20 -90Q0 -80 20 -90M-22 -84Q0 -74 22 -84", D, 1.6); }, post: function () { both(function () { fill("E12 -64 3 4", "#4263eb"); }); } }); break;
    case "owl": both(function () { sh("M10 -98L26 -116L28 -88Z", c, {}); }); bird({ hy: -78, hw: 29, ex: 12, er: 7, face: function () { both(function () { fill("E12 -80 14 14", "#fff3d6"); }); } }); for (i = 0; i < 6; i++) line("M" + (-10 + (i % 3) * 10) + " " + (-42 + (i / 3 | 0) * 12) + "q".replace("q", "Q") + (-6 + (i % 3) * 10) + " " + (-36 + (i / 3 | 0) * 12) + " " + (-2 + (i % 3) * 10) + " " + (-42 + (i / 3 | 0) * 12), dk(q, .3), 2); break; case "chick": sh("E0 -34 32 32", "#ffe066", { g: rg(-8, -48, 56, "#fff3b0", "#ffd43b") }); line("M-3 -66Q-6 -76 0 -76M3 -66Q8 -74 8 -78", "#e6a817", 3); both(function () { sh("M28 -40C44 -36 42 -20 28 -20Z", "#ffd43b", {}); line("M10 -2L10 4M5 4L15 4", "#e8890c", 4); }); eyes(12, -44, 4.6); sh("M-7 -36L7 -36L0 -26Z", "#ff922b", { w: 1.8 }); break;
    case "duck": bird({ belly: 0, hy: -80, beak: function () { sh("M-13 -74C-6 -82 6 -82 13 -74C10 -64 -10 -64 -13 -74Z", "#ff922b", { w: 2 }); } }); break; case "penguin": sh("M0 -112C30 -112 34 -80 36 -50C38 -20 30 0 0 0C-30 0 -38 -20 -36 -50C-34 -80 -30 -112 0 -112Z", c === "#d9a066" ? "#2f3b52" : c, {}); fill("M0 -86C14 -100 24 -84 22 -72C28 -40 22 -8 0 -8C-22 -8 -28 -40 -22 -72C-24 -84 -14 -100 0 -86Z", "#ffffff"); both(function () { sh("M33 -66C48 -50 50 -30 42 -22C36 -34 32 -50 33 -66Z", c === "#d9a066" ? "#2f3b52" : c, {}); sh("E12 -1 11 5", "#ff922b", { w: 2 }); fill("E17 -62 5 4", al("#ff8fa3", .6)); }); eyes(10, -78, 4.6); sh("M-7 -70L7 -70L0 -60Z", "#ff922b", { w: 1.8 }); break;
    case "tortoise": sh("E46 -34 17 15", lt("#8bc34a", .1), {}); fill("E52 -38 3 3.6", D); line("M50 -28Q56 -26 60 -30", D, 1.8); [-30, 24].forEach(function (x) { sh("R" + (x - 9) + " -16 18 16 7", "#8bc34a", {}); }); sh("M-46 -14C-46 -72 42 -72 42 -14Z", c, { g: rg(-10, -44, 60, lt(c, .2), dk(c, .16)) }); line("M-24 -50L-16 -16M18 -50L12 -16M-40 -32L36 -32", al(l, .6), 2.4); break; case "frog": both(function () { sh("E32 -12 18 13", c, {}); sh("E18 -66 13 13", c, {}); fill("E18 -66 8 8", "#fff"); fill("E18 -65 4.6 5.4", D); sh("M10 -4Q22 6 34 0L18 -10Z", c, { w: 2 }); }); sh("M0 -64C34 -64 38 -34 34 -14C28 2 -28 2 -34 -14C-38 -34 -34 -64 0 -64Z", c, {}); fill("E0 -14 20 14", q); line("M-20 -38Q0 -24 20 -38", D, 2.6); both(function () { fill("E24 -40 5 4", al("#ff8fa3", .6)); }); break;
    case "lizard": line("M-20 -12C-60 -6 -70 -34 -50 -40", l, 15); line("M-20 -12C-60 -6 -70 -34 -50 -40", c, 11); sh("M-30 -26C-10 -40 30 -36 40 -30C60 -46 82 -34 80 -20C76 -8 50 -10 38 -10C10 -2 -20 -2 -30 -26Z", c, {}); [[-14, -6], [26, -6]].forEach(function (p) { line("M" + p[0] + " " + p[1] + "L" + (p[0] - 6) + " 2L" + (p[0] + 6) + " 2", l, 8); line("M" + p[0] + " " + p[1] + "L" + (p[0] - 6) + " 2L" + (p[0] + 6) + " 2", c, 4.6); }); [[-6, -24], [10, -26], [24, -22]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 4 3.4", q); }); fill("E62 -32 5.4 6", D); fill("E60 -34 2 2", "#fff"); line("M56 -18Q68 -14 78 -20", D, 1.8); break;
    case "snake": sh("E0 -10 46 14", c, {}); sh("E4 -28 35 13", c, {}); sh("E0 -44 24 11", c, {}); sh("M-10 -46C-16 -70 -6 -92 14 -92C36 -92 38 -72 20 -68C10 -64 10 -56 14 -46Z", c, {}); [[-26, -10], [0, -6], [26, -10], [-14, -28], [16, -28]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 6 4", q); }); eyes2(16, -82); line("M32 -76L44 -74M44 -74L50 -78M44 -74L50 -70", "#e03131", 2); break; case "fish": sh("R-42 -70 84 66 26", "#c9efff", { g: al("#c9efff", .55), o: "#74a9c7" }); fill("M-41 -50Q0 -44 41 -50L41 -26C41 -10 30 -5 16 -5L-16 -5C-30 -5 -41 -10 -41 -26Z", al("#74c0fc", .5)); sh("M-20 -30C-10 -46 12 -44 18 -30C12 -16 -10 -14 -20 -30Z", "#ff922b", { w: 2 }); sh("M14 -30L30 -42L28 -18Z", "#ff922b", { w: 2 }); fill("E-10 -33 2.6 3", D); line("M-24 -44E".replace("E", "L") + "-24 -44", "#fff", 4); line("E0 -71 34 5", "#74a9c7", 3); break;
    case "pony": case "unicorn": sh("M-46 -60C-72 -50 -66 -20 -74 -8C-56 -10 -52 -36 -40 -44Z", q, {}); sh("M-46 -66C-20 -76 16 -74 26 -66C34 -52 30 -36 24 -32L22 0L10 0L8 -30L-26 -30L-28 0L-42 0L-42 -34C-50 -44 -52 -58 -46 -66Z", c, {}); sh("M8 -64C10 -96 26 -116 46 -118L50 -128L56 -116C68 -108 80 -92 82 -84C80 -74 66 -72 56 -78C48 -76 44 -60 28 -44Z", c, {}); sh("M46 -122C28 -124 14 -104 6 -82C0 -70 -4 -66 -10 -64C4 -58 18 -62 24 -78C28 -94 36 -108 50 -112Z", q, {}); fill("E58 -98 4.4 5.4", D); fill("E76 -84 1.8 1.8", D); if (t === "unicorn") { sh("M54 -118L74 -150L64 -112Z", "#ffd98a", {}); fill(starD(-18, -52, 8), "#ffd43b"); } [16, -35].forEach(function (x) { fill("R" + (x - 7) + " -7 14 8 2", dk(c, .5)); }); break;
    case "sheep": both(function () { sh("R8 -22 12 22 4", "#4a3b40", {}); }); fluff2(0, -46, 42, "#ffffff"); sh("M-17 -72C-17 -86 17 -86 17 -72C18 -52 8 -44 0 -44C-8 -44 -18 -52 -17 -72Z", "#4a3b40", {}); both(function () { sh("M16 -74C32 -76 34 -64 18 -64Z", "#4a3b40", {}); fill("E7 -66 4 4.6", "#fff"); fill("E7 -65 2.2 2.8", D); }); fluff2(0, -88, 14, "#ffffff"); break; case "pig": sit({ hw: 33, hh: 28, hy: -76, belly: null, ears: function () { sh("M12 -98L34 -108L30 -84Z", c === "#d9a066" ? "#ff9eb5" : c, {}); }, post: function () { sh("E0 -68 13 10", lt(c, .2), {}); fill("E-5 -68 2.2 3.4E5 -68 2.2 3.4", D); } }); break; case "goat": sit({ hw: 25, hh: 29, hy: -84, b: 27, ears: function () { sh("M8 -108C10 -130 24 -136 28 -132C24 -124 20 -114 18 -104Z", "#e9d8a6", {}); sh("M22 -92C40 -98 46 -86 40 -80C32 -78 26 -82 22 -86Z", c, {}); }, muz: "E0 -72 14 13", ny: 8, post: function () { sh("M-6 -56L6 -56L0 -38Z", q, { w: 1.8 }); } }); break;
    case "fox": sit({ ears: function () { sh("M10 -108L30 -140L36 -98Z", c, {}); fill("M18 -110L29 -127L32 -104Z", D); }, face: function () { fill("M0 -84C14 -96 30 -92 38 -84L20 -56L-20 -56L-38 -84C-30 -92 -14 -96 0 -84Z", "#ffffff"); }, tail: function () { sh("M20 -8C64 -4 74 -44 58 -66C44 -56 46 -34 18 -26Z", c, {}); fill("M50 -54C56 -64 58 -66 58 -66C66 -56 66 -44 62 -36Z", "#fff"); }, ny: 12, ns: 4.6 }); break; case "panda": c = "#ffffff"; l = ln("#8f9bb3"); sit({ belly: null, paw: D, ears: function () { sh("E27 -114 12 12", D, {}); }, face: function () { both(function () { fill("E14 -90 11 13", D); }); }, back: function () { both(function () { fill("M2 -30L2 -4Q12 4 20 -4L20 -34Z", D); }); }, post: function () { both(function () { fill("E14 -90 5 5.6", "#fff"); fill("E14 -89 3 3.6", D); }); } }); break; case "bear": sit({ ears: function () { sh("E27 -112 12 12", c, {}); fill("E27 -111 6 6", lt(c, .4)); }, muz: "E0 -78 16 12", muzC: lt(c, .45), belly: lt(c, .35), ny: 7, ns: 5.4 }); break;
    case "hedge": var z = "M-50 -6"; for (i = 0; i <= 13; i++) { var g = Math.PI * (1 + i / 13); z += "L" + Math.cos(g) * (i % 2 ? 44 : 56) + " " + (-10 + Math.sin(g) * (i % 2 ? 48 : 62)); } sh(z + "L50 -4Z", "#8a6242", {}); sh("M-28 -8C-32 -44 32 -44 28 -8C20 4 -20 4 -28 -8Z", "#f3d9b8", {}); eyes(11, -22, 4.4); noseM(-13, 4); break;
    case "dragon": case "dino": both(function () { if (t === "dragon") sh("M22 -60C50 -96 74 -84 78 -64C66 -66 60 -58 58 -48C48 -54 38 -46 26 -40Z", q, {}); }); sh("M20 -10C56 -6 70 -26 74 -44C60 -40 46 -34 20 -32Z", c, {}); sit({ belly: lt(c, .55), hw: 34, hh: 30, ears: function () { if (t === "dragon") sh("M12 -110L24 -134L30 -104Z", "#ffe8a3", {}); }, ny: 11, ns: 3, post: function () { [-14, 0, 14].forEach(function (x, j) { sh("M" + (x - 7) + " " + (j === 1 ? -116 : -112) + "L" + x + " " + (j === 1 ? -132 : -126) + "L" + (x + 7) + " " + (j === 1 ? -116 : -112) + "Z", q === "#ffffff" ? "#ffd43b" : q, { w: 2 }); }); } }); break;
    case "robot": line("M0 -108L0 -124", "#868e96", 4); fill("E0 -126 6 6", q === "#ffffff" ? "#ff6b6b" : q); sh("R-30 -56 60 44 10", c, {}); both(function () { sh("R12 -14 14 14 4", dk(c, .3), {}); }); sh("R-36 -110 72 54 14", c, {}); fill("R-27 -100 54 34 9", "#22303f"); both(function () { fill("E13 -84 6 7", "#4cf0c0"); }); line("M-8 -72Q0 -67 8 -72", "#4cf0c0", 2.6); both(function () { sh("R34 -96 12 24 5", dk(c, .2), {}); }); fill(heartD(0, -34, 9), "#ff6b9d"); break; case "slime": sh("M0 -72C34 -72 48 -30 50 -10C48 4 -48 4 -50 -10C-48 -30 -34 -72 0 -72Z", c === "#d9a066" ? "#69db7c" : c, { g: rg(-12, -46, 74, "#d3f9d8", c === "#d9a066" ? "#51cf66" : c) }); eyes(15, -34, 6); line("M-7 -22Q0 -15 7 -22", D, 2.6); fill("E-20 -54 7 5", al("#ffffff", .8)); break;
  }
  function eyes2(x, y) { fill("E" + x + " " + y + " 4.6 5.4", D); fill("E" + (x - 1.6) + " " + (y - 2) + " 1.6 1.6", "#fff"); }
}
/* ---------- cars from the side: origin = the ground under the middle; about 300 wide, facing right ---------- */
var CAR = { hatch: ["M-128 -30C-136 -60 -128 -76 -112 -82C-96 -116 -74 -124 -40 -126C4 -128 30 -118 58 -84C96 -80 124 -70 128 -52C132 -40 130 -30 126 -28Z", "M-98 -82C-86 -108 -70 -114 -44 -116L-20 -116L-20 -82ZM-10 -82L-10 -116C12 -116 28 -106 46 -84Z", -78, 78, 27], sedan: ["M-150 -30C-158 -50 -154 -72 -140 -78L-104 -84C-84 -114 -64 -122 -24 -122C20 -122 38 -108 60 -84C104 -80 142 -72 148 -52C152 -40 150 -30 144 -28Z", "M-90 -84C-76 -106 -62 -112 -34 -112L-24 -112L-24 -84ZM-14 -84L-14 -112C14 -112 28 -102 46 -84Z", -92, 92, 26], suv: ["M-140 -34C-146 -70 -142 -92 -134 -96C-126 -130 -116 -138 -90 -140L10 -140C36 -138 48 -120 64 -96C104 -92 136 -86 140 -62C142 -46 140 -34 136 -32Z", "M-122 -96C-116 -122 -110 -128 -92 -128L-66 -128L-66 -96ZM-56 -96L-56 -128L-8 -128L-8 -96ZM2 -96L2 -128C28 -128 38 -112 50 -96Z", -86, 86, 32], sport: ["M-148 -28C-156 -48 -152 -66 -138 -70L-88 -76C-60 -102 -34 -106 -6 -104C28 -100 46 -86 66 -72C108 -68 146 -58 150 -42C152 -32 150 -26 144 -24Z", "M-70 -76C-48 -94 -30 -97 -8 -95C18 -92 34 -84 48 -72L-20 -74Z", -92, 94, 26], super: ["M-150 -24C-158 -44 -154 -62 -146 -66L-150 -84L-120 -80L-90 -72C-50 -96 -20 -100 10 -94C40 -86 58 -72 80 -62C120 -54 150 -44 154 -32C156 -26 152 -22 146 -20Z", "M-48 -76C-26 -88 -10 -90 8 -86C30 -80 44 -72 56 -62L-20 -66Z", -94, 96, 27] };
function wheel(x, r, col) { sh("E" + x + " " + -r + " " + r + " " + r, "#2b2d36", { w: 3 }); sh("E" + x + " " + -r + " " + r * .62 + " " + r * .62, col || "#dfe3e8", { w: 2.2 }); for (var i = 0; i < 5; i++) { var g = i * 1.2566; line("M" + x + " " + -r + "L" + (x + Math.cos(g) * r * .5) + " " + (-r + Math.sin(g) * r * .5), "#8d95a1", 4); } fill("E" + x + " " + -r + " " + r * .16 + " " + r * .16, "#4a4f5a"); }
function car(a) {
  var t = a.car, c = a.carC, q = a.carC2, l = ln(c), glass = "#bfe6fb", i; if (t === "none") return;
  C.fillStyle = "rgba(40,20,40,.18)"; C.beginPath(); C.ellipse(0, 0, /limo/.test(t) ? 190 : 150, 9, 0, 0, 6.3); C.fill();
  function B(d, col) { sh(d, col || c, { g: vg(-140, -20, lt(col || c, .2), dk(col || c, .14)) }); } function G(d) { sh(d, glass, { g: vg(-130, -80, "#e3f6ff", "#93cdeb"), w: 2.4 }); clip(d, function () { line("M-84 -70L-54 -136M10 -70L36 -136", al("#ffffff", .7), 8); }); } function arch(x, r) { fill("E" + x + " " + -r + " " + (r + 6) + " " + (r + 6), dk(c, .6)); } function lights(xf, xb, y) { sh("E" + xf + " " + y + " 8 7", "#fff3b0", { w: 2 }); sh("R" + (xb - 5) + " " + (y - 7) + " 10 14 4", "#ff5a5a", { w: 2 }); }
  var P0 = CAR[t], base = P0;
  if (P0) { B(P0[0]); if (t === "super") { sh("M-152 -84L-112 -96L-108 -88L-140 -76Z", dk(c, .4), {}); } clip(P0[0], function () { arch(P0[2], P0[4]); arch(P0[3], P0[4]); if (t === "sport") { C.fillStyle = q; C.fillRect(-160, -58, 330, 7); } }); line(P0[0], l, LW); G(P0[1]); line("M-15 -80L-13 -34", al(l, .6), 2); line("M4 -66L18 -66", l, 3.4); lights(t === "super" ? 140 : P0[3] + 44, P0[2] - 52, -56); wheel(P0[2], P0[4]); wheel(P0[3], P0[4]); return; }
  switch (t) {
    case "conv": B("M-150 -28C-158 -50 -152 -70 -138 -74L-60 -78L-54 -92L-40 -92L-34 -78L40 -78L66 -76C108 -72 146 -62 150 -44C152 -32 150 -26 144 -24Z"); line("M40 -78L16 -112L24 -112", l, 6); fill("M40 -78L20 -108L52 -78Z", al(glass, .7)); sh("R-60 -96 24 20 6", dk(c, .5), {}); sh("R-14 -92 20 16 6", dk(c, .5), {}); arch(-92, 26); arch(94, 26); lights(140, -146, -52); wheel(-92, 26); wheel(94, 26); break;
    case "pick": B("M-150 -34L-150 -84L-36 -84L-34 -130C-10 -134 24 -134 34 -124L58 -88C104 -84 140 -80 144 -60C146 -44 144 -34 140 -32Z"); G("M-24 -86L-24 -122L20 -122L44 -86Z"); line("M-150 -72L-38 -72M-16 -80L-16 -36", al(l, .6), 2.4); arch(-92, 31); arch(88, 31); lights(136, -146, -62); wheel(-92, 31); wheel(88, 31); break;
    case "van": case "camper": case "icecream": case "ambul": case "fire": case "school": var W = { fire: "#d62839", ambul: "#ffffff", school: "#ffc72c" }[t] || c; B("M-146 -32L-146 -138C-146 -148 -140 -152 -130 -152L56 -152C80 -152 92 -140 104 -104L138 -92C146 -86 146 -40 142 -32Z", W); if (t === "camper") { clip("M-146 -32L-146 -138C-146 -148 -140 -152 -130 -152L56 -152C80 -152 92 -140 104 -104L138 -92C146 -86 146 -40 142 -32Z", function () { C.fillStyle = q; C.fillRect(-160, -160, 320, 66); }); line("M-146 -94L140 -94", l, 2.4); } G("M54 -96L54 -138C74 -138 80 -128 90 -96Z"); if (t !== "ambul" && t !== "icecream") [-130, -84, -38, 6].forEach(function (x) { G("R" + x + " -138 38 40 6"); }); if (t === "ambul") { sh(heartD(-42, -100, 27), "#2f9e44", { w: 2 }); line("M-62 -100L-50 -100L-44 -112L-36 -88L-31 -100L-22 -100", "#ffffff", 4); fill("R-146 -62 286 8 0", "#2f9e44"); } if (t === "ambul" || t === "fire") { sh("R18 -164 26 13 5", "#4dabf7", {}); } if (t === "fire") { line("M-140 -160L10 -160M-140 -170L10 -170", "#adb5bd", 4); for (i = -134; i < 10; i += 16) line("M" + i + " -160L" + i + " -170", "#adb5bd", 4); fill("R-146 -72 286 9 0", "#ffffff"); } if (t === "school") { line("M-146 -84L140 -84M-146 -66L140 -66", "#343a40", 4); txt("SCHOOL BUS", -40, -75, 13, "#343a40"); } if (t === "icecream") { G("R-100 -128 92 40 6"); sh("M-112 -132L4 -132L14 -114L-122 -114Z", q, { in: function () { for (i = -120; i < 20; i += 24) { C.fillStyle = "#ff8fb1"; C.fillRect(i, -140, 12, 40); } } }); cone(-54, -190, 1.3, "#ff9ec0"); } arch(-92, 29); arch(90, 29); lights(138, -142, -64); wheel(-92, 29); wheel(90, 29); break;
    case "beetle": B("M-140 -34C-150 -62 -120 -78 -100 -82C-84 -120 -50 -138 0 -138C44 -138 66 -116 80 -84C116 -80 142 -62 140 -36Z"); G("M-82 -86C-70 -112 -46 -124 -12 -124L-12 -86ZM0 -86L0 -124C34 -124 52 -108 62 -86Z"); both(function () { sh("M52 -30C54 -78 126 -78 132 -30Z", dk(c, .1), {}); }); lights(134, -136, -56); wheel(-92, 28); wheel(92, 28); break; case "mini": B("M-116 -32L-116 -78C-108 -124 -96 -132 -74 -132L30 -132C48 -130 58 -108 66 -86C96 -84 116 -76 118 -54L118 -32Z", c); clip("M-116 -78C-108 -124 -96 -132 -74 -132L30 -132C48 -130 58 -108 66 -86Z", function () { C.fillStyle = q; C.fillRect(-130, -140, 260, 22); }); G("M-104 -84C-98 -108 -90 -116 -74 -116L-34 -116L-34 -84ZM-24 -84L-24 -116L26 -116C40 -112 46 -98 52 -84Z"); lights(110, -114, -62); wheel(-72, 25); wheel(74, 25); break;
    case "limo": B("M-196 -30C-202 -50 -198 -72 -186 -78L-150 -84C-134 -114 -116 -120 -90 -122L70 -122C96 -120 108 -106 122 -84C160 -80 192 -72 196 -52C198 -40 196 -30 190 -28Z"); [-132, -88, -44, 0, 44].forEach(function (x, k) { G(k ? "R" + x + " -112 38 28 4" : "M-138 -84C-128 -106 -118 -112 -98 -112L-94 -112L-94 -84Z"); }); G("M88 -84L88 -112C98 -108 104 -98 110 -84Z"); arch(-134, 26); arch(140, 26); lights(188, -190, -54); wheel(-134, 26); wheel(140, 26); break;
    case "monster": B("M-130 -84L-130 -122L-40 -122L-34 -166C-10 -170 24 -170 34 -160L58 -126C104 -122 130 -116 132 -98L132 -84Z"); G("M-24 -124L-24 -158L20 -158L44 -124Z"); sh(boltD(-80, -104, 16), "#ffd43b", { w: 2 }); line("M-84 -84L-84 -50M84 -84L84 -50M-84 -70L84 -70", "#495057", 7); lights(126, -126, -106); wheel(-84, 46); wheel(84, 46); break; case "racing": sh("R-158 -92 34 10 3", q, {}); line("M-142 -82L-134 -50", l, 6); B("M-150 -26L-140 -54L-60 -60C-40 -90 -14 -92 0 -62L60 -54L156 -34L160 -22L-150 -22Z"); sh("E-22 -76 13 12", q, {}); fill("R-20 -80 13 7 2", "#343a40"); sh("R120 -28 48 8 3", q, {}); txt("7", 34, -42, 22, "#ffffff", { o: l, lw: 3 }); wheel(-96, 31); wheel(98, 27); break;
    case "buggy": line("M-70 -66L-46 -128L34 -128L66 -70M-10 -128L-4 -66", "#495057", 7); B("M-126 -48L-116 -70L-50 -66L-30 -52L40 -52L60 -72L118 -62L128 -46L100 -34L-110 -34Z"); sh("R-40 -92 24 40 6", dk(c, .5), {}); lights(118, -120, -56); wheel(-88, 36); wheel(88, 34); break; case "taxi": case "police": case "elec": a = Object.assign({}, a, { car: t === "elec" ? "hatch" : "sedan", carC: t === "taxi" ? "#ffc72c" : t === "police" ? "#ffffff" : c }); car(a); if (t === "taxi") { sh("R-32 -138 40 15 4", "#ffffff", {}); txt("TAXI", -12, -130, 11, "#222"); for (i = -140; i < 130; i += 14) { fill("R" + i + " -62 7 7 0R" + (i + 7) + " -55 7 7 0", "#222"); } } if (t === "police") { sh("R-32 -134 20 12 4", "#e03131", {}); sh("R-12 -134 20 12 4", "#1c7ed6", {}); fill("R-60 -70 100 14 2", "#1c4fa0"); txt("POLICE", -10, -62.6, 12, "#ffffff"); } if (t === "elec") { sh(boltD(-60, -60, 14), "#b2ff59", { w: 2 }); line("M-126 -56C-160 -56 -150 -10 -176 -10", "#2f9e44", 4); } break;
    case "hot": B("M-140 -34L-134 -76L-60 -80L-54 -116L10 -116L22 -80L60 -80L120 -72L126 -36Z"); G("M-44 -82L-40 -108L0 -108L8 -82Z"); fill("M126 -40C80 -36 100 -52 60 -46C80 -58 40 -58 20 -44C40 -66 90 -72 122 -66Z", "#ff922b"); [40, 58, 76].forEach(function (x) { line("M" + x + " -78L" + (x - 8) + " -96", "#ced4da", 6); }); lights(124, -136, -58); wheel(-92, 34); wheel(98, 24); break; case "tractor": line("M62 -86L62 -128", "#495057", 9); sh("R-90 -146 82 9 4", dk(c, .2), {}); line("M-82 -140L-78 -66M-18 -140L-14 -66", l, 6); B("M-96 -40L-90 -70L-6 -72L0 -92L96 -88L104 -38Z"); line("M20 -80L20 -50M36 -80L36 -50M52 -80L52 -50", al(l, .6), 3); wheel(-56, 50, "#ffd43b"); wheel(80, 28, "#ffd43b"); break;
    case "kart": B("M-104 -24L-98 -40L-30 -42L-20 -30L40 -30L60 -44L104 -36L112 -20L-100 -18Z"); sh("R-52 -84 20 46 7", dk(c, .5), {}); line("M34 -36L18 -66", "#495057", 6); line("E16 -68 5 13", "#343a40", 5); wheel(-78, 21); wheel(80, 19); break; case "moto": line("M52 -36L36 -112L58 -116", l, 9); line("M52 -36L36 -112L58 -116", "#ced4da", 5); B("M-92 -46C-84 -82 -40 -84 -28 -62L-18 -40L20 -40L30 -92L50 -90C56 -60 40 -24 24 -24L-60 -24Z"); sh("R-82 -90 60 12 6", "#7a4a24", {}); sh("E50 -96 10 11", "#fff3b0", {}); wheel(-62, 26); wheel(58, 26); break;
    case "bike": [-62, 62].forEach(function (x) { line("E" + x + " -36 36 36", "#2b2d36", 6); line("E" + x + " -36 32 32", "#ced4da", 1.6); for (i = 0; i < 6; i++) line("M" + (x - Math.cos(i * .524) * 32) + " " + (-36 - Math.sin(i * .524) * 32) + "L" + (x + Math.cos(i * .524) * 32) + " " + (-36 + Math.sin(i * .524) * 32), "#adb5bd", 1.2); }); var fr = "M-62 -36L-26 -82L38 -82L0 -36L-62 -36M-26 -82L0 -36M62 -36L38 -82L32 -108L50 -110M-26 -82L-32 -98"; line(fr, l, 9); line(fr, c, 5.4); sh("R-50 -106 36 9 4", "#343a40", {}); line("E0 -36 9 9", "#495057", 4); sh("M44 -104L74 -104L70 -80L48 -80Z", "#d9a066", { w: 2 }); break;
    case "jeep": line("M-120 -90L-120 -140L30 -140L56 -90", l, 7); line("M-40 -140L-40 -90", l, 6); G("M-30 -92L-30 -132L26 -132L44 -92Z"); B("M-132 -36L-132 -92L56 -92L64 -84L134 -80L138 -36Z"); line("M-34 -88L-34 -40", al(l, .6), 2.4); sh("E-140 -70 7 24", "#2b2d36", {}); lights(130, -128, -62); arch(-86, 33); arch(88, 33); wheel(-86, 33); wheel(88, 33); break;
    default: car(Object.assign({}, a, { car: "sedan" }));
  }
}
/* what the page's village scene may use */
var K = { P: P, fill: fill, line: line, sh: sh, uni: uni, clip: clip, at: at, both: both, sym: sym, smooth: smooth, limb: limb, hg: hg, vg: vg, rg: rg, dk: dk, lt: lt, al: al, ln: ln, mix: mix, lum: lum, rnd: rnd, pat: pat, txt: txt, flower: flower, fluff: fluff, fluff2: fluff2, starD: starD, heartD: heartD, moonD: moonD, bowT: bowT, pearD: pearD, blob: blob, gem: gem, RB: RB, pet: pet3, car: car3, doll: doll, soccer: soccer, hoopball: hoopball, teddy: teddy, get ctx() { return C; }, set lw(v) { LW = v; } };

/* ---------- the whole doll ---------- */
var SIT = .66;       // in the wheelchair the legs are drawn shorter from y = 400 down, as seen from the front
function doll(a, o) { layer([-330, -190, 330, 800], function () { doll1(a, o); }); }
function lowerBody(a, M, sit) { if (!sit) return skinBody(a, M), dress(a, M); var w = M.sh + 1;
    C.save(); C.beginPath(); C.rect(-300, -200, 600, 604); C.clip(); skinBody(a, M); dress(a, M); C.restore();
    C.save(); C.translate(0, 400); C.scale(1, SIT); C.translate(0, -400); C.save(); C.beginPath(); C.rect(-w, 406, 2 * w, 400); C.clip(); skinBody(a, M); C.restore(); C.beginPath(); C.rect(-300, 400, 600, 400); C.clip(); noArms = true; dress(a, M); noArms = false; C.restore();
    C.save(); C.beginPath(); C.rect(-300, 400, 300 - w, 90); C.rect(w, 400, 300 - w, 90); C.clip(); skinArms(a, M); C.restore(); }
function doll1(a, o) {
  var M = metrics(a), sit = a.extra === "wheel"; M.grip = grips(a);
  C.save(); LW = LW0; if (sit && !o.still) C.translate(0, 316 * (1 - SIT) * M.ky);
  function body(fn) { C.save(); C.translate(0, 178); C.scale(M.kx, M.ky); C.translate(0, -178); var k = LW; LW = LW0 / Math.sqrt(M.kx * M.ky); fn(); LW = k; C.restore(); }
  body(function () { behind(a, M); }); hatBack(a); hairBack(a);
  body(function () { bagBack(a, M); lowerBody(a, M, sit); });
  ears(a); face(a); features(a); earrings(a); if (!spectacles.under) spectacles(a); hairFront(a); 
  body(function () { neckwear(a, M, 1); }); hairOver(a); hat(a); face3(a);
  body(function () { heldThings(a, M); });
  gemsOn(a, M); C.restore();
}
function gemsOn(a, M) { a.gems.forEach(function (g) { var y = g.y, x = g.x; if (y > 178) { y = 178 + (y - 178) * M.ky; x *= M.kx; } gem(g.t, x, y, g.s, g.c); }); }
function face3() { }
/* draw(ctx, avatar, x, y, size, {crop: "full" | "face", round: true, bg: "#rrggbb" | true (the avatar's own background), pet: true})
   fills the square x, y, size, size. Synchronous, no network, leaves the context as it was. */
function draw(ctx, av, x, y, size, o) {
  if (!ctx || !av || !(size > 0)) return; o = o || {}; var keep = C, a = av.__n ? av : norm(av), f = o.crop === "face" || o.crop === "bust"; C = ctx; ctx.save();
  try {
    ctx.translate(x, y); if (o.round) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, 6.2832); ctx.clip(); } else if (f || o.bg) { ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); }
    if (o.bg) backdrop(a, size, o.bg === true ? null : o.bg);
    var V = view(a, o); ctx.scale(size / V.s, size / V.s); ctx.translate(-V.x, -V.y); if (f) o = { still: 1, crop: o.crop, flat: o.flat, yaw: o.yaw, pitch: o.pitch };
    if (o.pet && !f && a.pet !== "none") C.save(), C.translate(V.px, V.floor), pet3(a), C.restore();
    if (o.flat || !solidInto(a, f ? { still: 1, crop: o.crop } : o, f ? V : { x: V.x, y: V.y, s: V.s }, V.s, o.yaw, o.pitch)) doll(a, o);
  } finally { ctx.restore(); C = keep; }
}
function view(a, o) {      // the square of doll units that is shown
  var M = metrics(a), up = topOf(a);
  if (o.crop === "face") { var s = 244 + Math.max(0, -up - 20) * .8; return { x: -s / 2, y: 196 - s + 4, s: s }; }
  if (o.crop === "bust") { s = 330 + Math.max(0, -up - 20) * .8; return { x: -s / 2, y: 300 - s, s: s }; }
  var h = M.toe + 10 - up, tall = o.rel ? 800 : h + 14, p = o.pet && a.pet !== "none"; if (!o.rel) tall = Math.max(tall, p ? 520 : 300); return { x: -tall / 2 + (p ? 45 : 0), y: M.toe + 8 - tall, s: tall, floor: M.toe, px: 150 };
}
function topOf(a) { var t = { none: -14, top: -92, witch: -108, santa: -56, party: -86, unicorn: -84, bunny: -94, chef: -88, crown: -54, tiara: -40, halo: -64, cowboy: -54, space: -44, grad: -48, viking: -54, pom: -62, catears: -40, mouse: -52, pirate: -58, fedora: -44, sun: -34, dino: -50, tiara2: 0 }[a.hat]; if (t == null) t = -34; var h = { bun: -62, messybun: -74, bigafro: -80, afro: -50, spacebuns: -42, mohawk: -60, spiky: -46, quiff: -38, curlypig: -46, bubble: -42, pony: -40, halfbun: -50, flat: -48, manbun: -42, curlytop: -34 }[a.hair]; if (h == null) h = -26; return hatHides(a) ? t : Math.min(t, h); }

function pet3(a) { layer([-170, -260, 170, 40], function () { pet(a); }); }
function car3(a) { layer([-260, -260, 260, 40], function () { car(a); }); }
/* ---------- one part drawn alone, for the picker's little pictures: the doll cropped to the part ---------- */
var CROPS = { hair: [-140, -78, 280], fringe: [-84, -22, 168], eyes: [-60, 74, 120, 1], lash: [-60, 74, 120, 1], brows: [-60, 44, 120, 1], nose: [-34, 100, 68, 1], lips: [-34, 120, 68, 1], lipst: [-34, 120, 68, 1], beard: [-90, 82, 180], shadow: [-60, 68, 120, 1], blush: [-84, 8, 168], mark: [-84, 8, 168], face: [-100, -16, 200, 1], glasses: [-84, 22, 168], ear: [-100, 40, 200], neck: [-84, 158, 168, 2], hat: [-120, -104, 240],
  top: [-122, 176, 244, 2], topP: [-122, 176, 244, 2], print: [-66, 210, 132, 2], jersey: [-122, 176, 244, 2], jacket: [-160, 176, 320, 2], bottom: [-170, 372, 340, 2], botP: [-120, 376, 240, 2], shoes: [-72, 584, 144, 2], socks: [-90, 540, 180, 2], wrist: [-136, 356, 96, 2] };
function part(ctx, av, key, x, y, size) {
  var a = norm(av), c = CROPS[key], keep = C, id = a[key]; if (a.extra === "wheel" && key !== "extra") a.extra = "none"; if (/^dress/.test(key) && id !== "none") { ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip(); var dm = metrics(a), dl = DR[a.dress] ? DR[a.dress][1].s : 640, dy = 178 + 3 * dm.ky, ds = Math.max(330, (dl + 40 - 181)) * dm.ky; ctx.translate(x, y); ctx.scale(size / ds, size / ds); ctx.translate(ds / 2, -dy); C = ctx; if (HAIR[a.hair] && HAIR[a.hair].L > 190) a.hair = "bun"; a.jacket = "none"; a.bag = "none"; try { doll(a, { still: 1 }); } finally { ctx.restore(); C = keep; } return; }
  if ((key === "extra" || key === "bag") && !/^(none|ball|basket|skate|wheel|cane|crutch|suit|cape)$/.test(id)) c = /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag)$/.test(id) ? [-200, 130, 400, 2] : /back|mini|school|string|guitar/.test(id) ? [-130, 176, 260, 2] : key === "bag" ? [-40, 330, 170, 2] : [-170, 330, 170, 2];
  if (/^dress/.test(key) || key === "body" || key === "pose" || key === "age" || !c && (key === "bag" || key === "extra")) return draw(ctx, a, x, y, size, {});
  C = ctx; ctx.save();
  try {
    ctx.translate(x, y);
    if (key === "pet" || key === "car") { if (id !== "none") { ctx.translate(size / 2, size * .9); var k = size / (key === "pet" ? 190 : id === "limo" ? 410 : 330); ctx.scale(k, k); LW = LW0; if (key === "pet") pet3(a); else car3(a); } return; }
    if (key === "bottle" || key === "click") { ctx.translate(size / 2, size / 2); ctx.scale(size / 100, size / 100); LW = LW0; if (id !== "none") { if (key === "bottle") bottle(a, 0, 0, 1); else clicker(a, 0, -28, 1.5); } return; }
    if (!c) return;
    ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); var M = metrics(a), s = c[2], X = c[0], Y = c[1]; if (c[3] === 2) { Y = 178 + (Y - 178) * M.ky; s *= Math.max(M.kx, M.ky); X *= M.kx; if (key === "shoes" || key === "socks") Y = M.toe + 6 - s; if (key === "wrist") { X = -(M.sh + 34) * M.kx - s / 2; Y = 178 + (412 - 178) * M.ky - s * .55; } }
    if (key !== "jersey" && /^(top|topP|print)$/.test(key)) { a.jersey = "none"; a.jacket = "none"; a.dress = "none"; } if (key === "jersey") { a.jacket = "none"; a.dress = "none"; } if (/^bot/.test(key)) a.dress = "none"; if (/^(eyes|lash|brows|shadow)$/.test(key)) { a.glasses = "none"; a.fringe = "none"; } if (key === "hair" || key === "fringe") { if (hatHides(a)) a.hat = "none"; } if (key === "hat" || key === "jacket" || key === "neck") { if (key !== "hat") { a.bag = "none"; if (HAIR[a.hair] && HAIR[a.hair].L > 200) a.hair = "bun"; } } if (key === "ear" && HAIR[a.hair]) a.hair = "bun", a.hat = "none";
    ctx.scale(size / s, size / s); ctx.translate(-X, -Y); doll(a, { still: 1 });
  } finally { ctx.restore(); C = keep; }
}
var API = { version: 1, KEY: KEY, options: O, fields: F, jerseys: JER, sports: SPORT, defaults: function () { return norm({}); }, normalize: norm, cleanName: cleanName, encode: encode, decode: decode, current: current, list: list, useCode: useCode, store: store, putStore: put,
  backdrop: function (ctx, av, size) { var k = C; C = ctx; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); try { backdrop(norm(av), size, null); } finally { ctx.restore(); C = k; } },
  draw: draw, part: part, view: view, metrics: metrics, topOf: function (a) { return topOf(norm(a)); }, gem: function (ctx, t, x, y, r, c) { var k = C; C = ctx; gem(t, x, y, r, c); C = k; }, scene: function (ctx, fn) { var k = C; C = ctx; ctx.save(); LW = LW0; try { fn(K); } finally { ctx.restore(); C = k; } }, util: { mix: mix, dk: dk, lt: lt, al: al, lum: lum } };

/* ---------- the solid person (2026-12-26): the drawing becomes a real rounded shape, lit by real lights, that can turn ----------
   The doll is drawn in six sheets (behind, body, head, glasses, hair + hat, things in the hands). Every sheet gets a height for each spot: the
   head is an egg with a nose, everything else is blown up like a balloon from its own outline (Poisson). WebGL then draws the sheets as curved
   surfaces, one over the other. Without WebGL (or for tiny pictures) the flat drawing of 09-api.js is used, so nothing depends on this file. */
var SOLID = 0, GLX = null, GLBAD = 0, KEPT3 = [], SHEETS = ["behind", "skull", "body", "head", "spec", "front", "held"];
function sheetDraw(a, o, M, k) {      // one sheet of the doll, in doll units
  var sit = a.extra === "wheel"; C.save(); LW = LW0; if (sit && !o.still) C.translate(0, 316 * (1 - SIT) * M.ky);
  function body(fn) { C.save(); C.translate(0, 178); C.scale(M.kx, M.ky); C.translate(0, -178); var q = LW; LW = LW0 / Math.sqrt(M.kx * M.ky); fn(); LW = q; C.restore(); }
  if (k === "behind") { body(function () { behind(a, M); }); hatBack(a); hairBack(a); body(function () { bagBack(a, M); }); }
  if (k === "body") body(function () { lowerBody(a, M, sit); });
  if (k === "skull") { var hs = hairOf(a), hc = hs && !hs.thin ? a.hairC : a.skin; fill("M-74 84C-74 28 -46 -3 0 -3C46 -3 74 28 74 84C74 112 60 140 38 154C16 162 -16 162 -38 154C-60 140 -74 112 -74 84Z", hc); }
  if (k === "head") { ears(a); face(a); features(a); hairFront(a, 1); earrings(a); }
  if (k === "spec") { if (!spectacles.under) spectacles(a); }
  if (k === "front") { hairFront(a, 2); body(function () { neckwear(a, M, 1); }); hairOver(a); hat(a); }
  if (k === "held") { body(function () { heldThings(a, M); }); gemsOn(a, M); }
  C.restore();
}
/* blow a shape up: solve "every cell is the mean of its neighbours plus a bit" inside the outline; the root of that is a sphere for a disc and a pipe for a strip */
function inflate(al8, w, h, cell) {
  var n = w * h, u = new Float32Array(n), i, x, y, it, f = cell * cell, on = new Uint8Array(n); for (i = 0; i < n; i++) on[i] = al8[i] > 110 ? 1 : 0;
  for (it = 0; it < 90; it++) for (var c = 0; c < 2; c++) for (y = 1; y < h - 1; y++) for (x = 1 + ((y + c) & 1); x < w - 1; x += 2) { i = y * w + x; if (on[i]) { var v = (u[i - 1] + u[i + 1] + u[i - w] + u[i + w] + 4 * f) * .25; u[i] += 1.86 * (v - u[i]); if (u[i] < 0) u[i] = 0; } }
  for (i = 0; i < n; i++) u[i] = Math.sqrt(u[i]) * .78; return u;
}
function soften(u, w, h, n) { var t = new Float32Array(u.length), x, y, i; while (n--) { for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; t[i] = (u[y * w + Math.max(0, x - 1)] + 2 * u[i] + u[y * w + Math.min(w - 1, x + 1)]) / 4; } for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; u[i] = (t[Math.max(0, y - 1) * w + x] + 2 * t[i] + t[Math.min(h - 1, y + 1) * w + x]) / 4; } } return u; }
/* The surface has to reach height b exactly at the outline: the cells just outside are pulled down (or, for the face, carried on: keep) so that
   the soft edge of the picture does not fall off a cliff when it turns. */
function spread(z, b, A, w, h, keep) { var on = new Uint8Array(z.length), i, x, y, t; for (i = 0; i < on.length; i++) on[i] = A[i] > 110 ? 1 : 0; for (t = 0; t < 3; t++) { var add = []; for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x; if (on[i]) continue; var s = 0, n = 0; [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1].forEach(function (q) { if (!on[q]) return; n++; if (keep || t) { s += z[q]; return; } var f = Math.max(.35, Math.min(1, (A[q] - 100) / Math.max(1, A[q] - A[i]))); s += b[i] + (z[q] - b[i]) * (1 - 1 / f) * .6; }); if (n) add.push([i, s / n]); } add.forEach(function (q) { z[q[0]] = q[1]; on[q[0]] = 1; }); } }
function eggZ(x, y, g) { var q = 1 - Math.pow(x / (70 + g), 2) - Math.pow((y - 86) / (y < 86 ? 88 + g : 96 + g), 2); return q > 0 ? Math.sqrt(q) * (64 + g) : 0; }
function bumpZ(x, y, cx, cy, rx, ry, h) { var q = 1 - Math.pow((x - cx) / rx, 2) - Math.pow((y - cy) / ry, 2); return q > 0 ? q * q * (3 - 2 * q) * h : 0; }
function faceZ(x, y, a) { var s = small(a) ? .75 : 1, ax = Math.abs(x); return eggZ(x, y, a.age === "baby" ? 8 : small(a) ? 4 : 2) + bumpZ(x, y, 0, 126, 13, 34, 11 * s) + bumpZ(x, y, 0, 131, 15, 11, 7 * s) + bumpZ(ax, y, 37, 134, 24, 24, 6) + bumpZ(x, y, 0, 155, 24, 13, 4.5) + bumpZ(x, y, 0, 172, 20, 13, 5) + bumpZ(ax, y, 30, 72, 30, 15, 4) - bumpZ(ax, y, 31, 104, 27, 19, 6); }
var VS = "attribute vec3 p;attribute vec3 n;attribute vec3 t;uniform vec4 v;uniform vec4 r;uniform float m;varying vec2 u;varying vec3 N;varying float A;varying vec3 T;varying vec2 q;" +
  "void main(){vec3 a=vec3(p.xy,mix(t.z*2.-p.z+9.,p.z,m*.5+.5));vec3 b=vec3(n.xy,m>0.?n.z:-.12*n.z);q=p.xy;u=t.xy;A=1.;" +
  "vec3 c=vec3(a.x,a.y-r.w,a.z);c=vec3(c.x*r.x+c.z*r.y,c.y,-c.x*r.y+c.z*r.x);b=vec3(b.x*r.x+b.z*r.y,b.y,-b.x*r.y+b.z*r.x);float s=sin(r.z),o=cos(r.z);c=vec3(c.x,c.y*o+c.z*s,-c.y*s+c.z*o);b=vec3(b.x,b.y*o+b.z*s,-b.y*s+b.z*o);" +
  "vec3 k=vec3(0.,1.,0.);k=vec3(k.x,k.y*o,-k.y*s);T=k;float w=1.-c.z/2600.;N=b;gl_Position=vec4((c.x-v.x)*v.z,-(c.y+r.w-v.y)*v.w,-c.z/900.*w,w);}";
var FS = "precision mediump float;uniform sampler2D S;uniform sampler2D O;uniform vec3 g;varying vec2 u;varying vec3 N;varying vec3 T;varying vec2 q;" +
  "float f(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}" +
  "void main(){vec4 c=texture2D(S,u);if(c.a<.01)discard;vec3 k=c.rgb/c.a;vec4 e=texture2D(O,u);vec3 n=normalize(N);n.y=-n.y;" +
  "vec3 L=normalize(vec3(-.40,.42,.95)),F=normalize(vec3(.8,.05,.55)),V=vec3(0.,0.,1.),H=normalize(L+V);" +
  "float d=dot(n,L),w=clamp((d+.3)/1.3,0.,1.);w=w*w*(3.-2.*w);float l=max(dot(n,F),0.),up=n.y*.5+.5;" +
  "vec3 I=mix(vec3(.545,.47,.48),vec3(.58,.58,.62),up)+vec3(.50,.485,.45)*w+vec3(.06,.07,.10)*l;I*=mix(vec3(.62,.45,.47),vec3(1.),e.r);" +
  "vec3 o=k*I;float z=max(dot(n,H),0.);" +
  "if(g.x>.5){vec3 t=normalize(T-n*dot(T,n));float x=dot(t,H),y=sqrt(max(0.,1.-x*x));float s=.8+.4*f(vec2(floor(q.x*.9),3.)),b=dot(k,vec3(.3,.59,.11));o+=(k*.8+.2)*(pow(y,60.)*.34*s+pow(y,12.)*.08)*(1.-.62*b)*smoothstep(-.1,.6,d)*e.r;}" +
  "else o+=vec3(1.,.97,.92)*(pow(z,34.)*g.y+pow(z,6.)*g.y*.35)*e.r;" +
  "float r=pow(1.-clamp(n.z,0.,1.),2.6)*smoothstep(-.05,.3,n.z);o+=(k*.55+vec3(.18,.17,.24))*r*.36*(up*.8+.2);" +
  "gl_FragColor=vec4(clamp(o,0.,1.)*c.a,c.a);}";
function glStart() {
  if (GLX || GLBAD) return GLX; if (typeof document === "undefined") { GLBAD = 1; return null; }
  try {
    var c = document.createElement("canvas"), g = c.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, stencil: false }); if (!g) throw 0;
    function s(t, x) { var q = g.createShader(t); g.shaderSource(q, x); g.compileShader(q); if (!g.getShaderParameter(q, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(q)); return q; }
    var p = g.createProgram(); g.attachShader(p, s(g.VERTEX_SHADER, VS)); g.attachShader(p, s(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error("link");
    GLX = { c: c, g: g, p: p, max: Math.min(1536, g.getParameter(g.MAX_TEXTURE_SIZE)) }; ["p", "n", "t"].forEach(function (k) { GLX["a" + k] = g.getAttribLocation(p, k); }); ["v", "r", "m", "S", "O", "g"].forEach(function (k) { GLX["u" + k] = g.getUniformLocation(p, k); });
    c.addEventListener("webglcontextlost", function (e) { e.preventDefault(); GLX = null; KEPT3 = []; GLBAD = 1; setTimeout(function () { GLBAD = 0; }, 1500); });
  } catch (e) { GLBAD = 1; GLX = null; } return GLX;
}
/* the sheets of one person as surfaces on the graphics chip; kept for the last few people */
function solidOf(a, o, px) {
  var G = glStart(); if (!G) return null; var f = o.crop === "face" || o.crop === "bust", M = metrics(a), up = topOf(a), wide = !f && /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag|cape|wheel)$/.test(a.extra);
  var X0 = f ? -190 : wide ? -300 : -215, X1 = -X0, Y0 = Math.min(up, wide && a.extra !== "wheel" ? -170 : up) - 14, Y1 = f ? 345 : Math.max(M.toe, 0) + 22, k = Math.min(px, G.max / Math.max(X1 - X0, Y1 - Y0)), i, j;
  k = [.3, .5, .8, 1.2, 1.7, 2.3, 3, 4, 5.5].filter(function (q) { return q >= k * .92; })[0] || k; k = Math.min(k, G.max / Math.max(X1 - X0, Y1 - Y0));
  var key = JSON.stringify(a) + (f ? "f" : "b") + (o.still ? "s" : "") + k.toFixed(2); for (i = 0; i < KEPT3.length; i++) if (KEPT3[i].key === key) { var hit = KEPT3.splice(i, 1)[0]; KEPT3.unshift(hit); return hit; }
  var g = G.g, w = Math.ceil((X1 - X0) * k), h = Math.ceil((Y1 - Y0) * k), cell = f ? 4 : 4.6, gw = Math.ceil((X1 - X0) / cell) + 1, gh = Math.ceil((Y1 - Y0) / cell) + 1, R = { key: key, s: [], M: M, a: a };
  var keep = C, mg = M.grip; M.grip = grips(a); var shots = [], small0 = document.createElement("canvas"); small0.width = gw; small0.height = gh; var sx = small0.getContext("2d", { willReadFrequently: true });
  SOLID = 1; try {
    SHEETS.forEach(function (n) {
      if (f && n === "held" && !a.gems.length || n === "spec" && a.glasses === "none") return; var c = document.createElement("canvas"); c.width = w; c.height = h; C = c.getContext("2d", { willReadFrequently: true }); C.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k); LAYER = 1;
      try { sheetDraw(a, o, M, n); } finally { LAYER = 0; } sx.globalCompositeOperation = "copy"; sx.imageSmoothingQuality = "high"; sx.drawImage(c, 0, 0, gw, gh); var d = sx.getImageData(0, 0, gw, gh).data, A8 = new Uint8Array(gw * gh), any = 0; for (i = 0; i < A8.length; i++) { A8[i] = d[i * 4 + 3]; if (A8[i] > 40) any = 1; } if (any) shots.push({ n: n, c: c, A: A8 });
    });
  } finally { SOLID = 0; C = keep; M.grip = mg; }
  // heights
  var rimY = hatHides(a) === 1 && RIM[a.hat] ? RIM[a.hat][0] : null;      // under a hat the hair behind the head starts as deep as the hat and only then falls back
  var bz = null, sheet = {}; shots.forEach(function (q) { sheet[q.n] = q; }); if (sheet.body) bz = soften(inflate(sheet.body.A, gw, gh, cell), gw, gh, 2);
  shots.forEach(function (q) {
    var z = new Float32Array(gw * gh), b = new Float32Array(gw * gh), u = q.n === "body" ? bz : soften(inflate(q.A, gw, gh, cell), gw, gh, 1), x, y, e; q.z = z; q.b = b;
    for (j = 0; j < gh; j++) for (i = 0; i < gw; i++) {
      e = j * gw + i; x = X0 + i * (X1 - X0) / (gw - 1); y = Y0 + j * (Y1 - Y0) / (gh - 1); var B = bz ? bz[e] : 0, foot = bumpZ(Math.abs(x), y, M.fx * M.kx, M.toe - 6, 34, 34, 26);
      if (q.n === "body") z[e] = u[e] + (u[e] > 0 ? foot : 0);
      else if (q.n === "behind") { var dn = rimY == null || y > 190 ? 1 : Math.max(0, Math.min(1, (y - rimY + 6) / 70)); dn = dn * (2 - dn); b[e] = 6 - 32 * dn; z[e] = b[e] + u[e] * (.45 + .3 * dn); }
      else if (q.n === "skull") { b[e] = 8; z[e] = 8 + eggZ(x, y, a.age === "baby" ? 13 : 9); } else if (q.n === "head") { var E = faceZ(x, y, a); b[e] = 8; z[e] = E > 0 ? 8 + E : u[e] * .4; }
      else if (q.n === "spec") { b[e] = z[e] = 22 + Math.max(24, eggZ(x * .8, 104, 0)); }
      else if (q.n === "front") { var H1 = eggZ(x, y, a.age === "baby" ? 13 : 10), base = Math.max(H1 ? 8 + H1 : 0, y > 150 ? B * .8 + 6 : 0); var hd = Math.max(0, Math.min(1, (y - 120) / 50)); b[e] = 8 * (1 - hd) + (base + 2) * hd; z[e] = base + Math.min(20, u[e] * .42); }
      else { b[e] = B * .6; z[e] = B + 10 + u[e] * .6; }
    }
    if (q.n === "front") soften(z, gw, gh, 1); spread(z, b, q.A, gw, gh, q.n === "head" || q.n === "front" || q.n === "spec" || q.n === "held" || q.n === "skull"); if (q.n === "front" || q.n === "body") soften(z, gw, gh, 1); if (q.n === "behind") soften(z, gw, gh, 2); if (q.n === "head") soften(z, gw, gh, 1);
  });
  // soft shadows a sheet throws on the ones under it, and the shade in the hollows: one small picture per sheet
  shots.forEach(function (q, qi) {
    var c = document.createElement("canvas"), sw = gw * 2, shh = gh * 2; c.width = sw; c.height = shh; var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, sw, shh);
    var kk = 2 / cell; for (j = qi + 1; j < shots.length; j++) { if (shots[j].n === "spec" || shots[j].n === "skull") continue; var far = q.n === "behind" ? 16 : q.n === "body" && shots[j].n === "head" ? 13 : 7; x.save(); x.shadowColor = "rgba(0,0,0," + (q.n === "behind" ? .8 : q.n === "head" ? .5 : .62) + ")"; x.shadowBlur = far * 1.5 * kk; x.shadowOffsetX = far * .4 * kk + 4000; x.shadowOffsetY = far * kk; x.drawImage(shots[j].c, -4000, 0, sw, shh); x.restore(); }
    var bl = soften(Float32Array.from(q.z), gw, gh, 14), im = x.getImageData(0, 0, sw, shh), D = im.data; for (j = 0; j < shh; j++) for (i = 0; i < sw; i++) { var e = (j >> 1) * gw + (i >> 1), v = q.A[e] > 200 ? Math.max(0, Math.min(.5, (bl[e] - q.z[e]) / 26)) : 0, p = (j * sw + i) * 4; D[p] = D[p + 1] = D[p + 2] = D[p] * (1 - v); } x.putImageData(im, 0, 0); q.o = c;
  });
  // to the graphics chip
  if (!G.ix || G.iw !== gw || G.ih !== gh) { var ix = new Uint16Array((gw - 1) * (gh - 1) * 6), t = 0; for (j = 0; j < gh - 1; j++) for (i = 0; i < gw - 1; i++) { var e0 = j * gw + i; ix[t++] = e0; ix[t++] = e0 + 1; ix[t++] = e0 + gw; ix[t++] = e0 + 1; ix[t++] = e0 + gw + 1; ix[t++] = e0 + gw; } R.ix = ix; }
  R.ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, R.ix, g.STATIC_DRAW); R.n = R.ix.length; R.ix = null;
  function tex(c, big) { var t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); return t; }
  var dx = (X1 - X0) / (gw - 1), dy = (Y1 - Y0) / (gh - 1); shots.forEach(function (q) {
    var v = new Float32Array(gw * gh * 9), e = 0, z = q.z; for (j = 0; j < gh; j++) for (i = 0; i < gw; i++) {
      var o0 = j * gw + i, l = i ? o0 - 1 : o0, r = i < gw - 1 ? o0 + 1 : o0, uu = j ? o0 - gw : o0, dd = j < gh - 1 ? o0 + gw : o0;
      var nx = (z[l] - z[r]) / Math.max(dx, (r - l) * dx), ny = (z[uu] - z[dd]) / Math.max(dy, (dd - uu) / gw * dy), m = Math.hypot(nx, ny, 1.05);
      v[e++] = X0 + i * dx; v[e++] = Y0 + j * dy; v[e++] = z[o0]; v[e++] = nx / m; v[e++] = ny / m; v[e++] = 1.05 / m; v[e++] = i / (gw - 1); v[e++] = j / (gh - 1); v[e++] = q.b[o0];
    }
    var vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); R.s.push({ n: q.n, vb: vb, t: tex(q.c), o: tex(q.o) }); R.px = (R.px || 0) + q.c.width * q.c.height; q.c.width = q.o.width = 0;
  });
  KEPT3.unshift(R); function all() { return KEPT3.reduce(function (n, q) { return n + q.px; }, 0); } while (KEPT3.length > 5 || KEPT3.length > 1 && all() > 26e6) { var old = KEPT3.pop(); g.deleteBuffer(old.ib); old.s.forEach(function (q) { g.deleteBuffer(q.vb); g.deleteTexture(q.t); g.deleteTexture(q.o); }); } return R;
}
var SPEC = { behind: 1, skull: 1, body: 0, head: 0, spec: 0, front: 1, held: 0 };
/* a picture (canvas, use it at once) of the square V = {x, y, s} of doll units, px pixels wide, turned by yaw (and pitch) in radians */
function solidPic(a, o, V, pw, ph, yaw, pitch) {
  if (pw < 8 || pw > 4096 || ph > 4096) return null; var R = solidOf(a, o, pw / V.s); if (!R) return null; var G = GLX, g = G.g, c = G.c; if (c.width < pw || c.height < ph) { c.width = Math.max(c.width, pw); c.height = Math.max(c.height, ph); }
  g.viewport(0, c.height - ph, pw, ph); g.enable(g.SCISSOR_TEST); g.scissor(0, c.height - ph, pw, ph); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.useProgram(G.p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.disable(g.CULL_FACE);
  var vh = V.s * ph / pw; g.uniform1i(G.uS, 0); g.uniform1i(G.uO, 1); var py = o.crop === "face" || o.crop === "bust" ? 150 : 300; g.uniform4f(G.ur, Math.cos(yaw || 0), Math.sin(yaw || 0), pitch || 0, py);
  // the square's middle at 0,0; the tall side follows the wide one
  g.uniform4f(G.uv, V.x + V.s / 2, V.y + vh / 2, 2 / V.s, 2 / vh); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.ib);
  function sheet(q, m) {
    g.clear(g.DEPTH_BUFFER_BIT); g.bindBuffer(g.ARRAY_BUFFER, q.vb);[["ap", 0], ["an", 12], ["at", 24]].forEach(function (z) { g.enableVertexAttribArray(G[z[0]]); g.vertexAttribPointer(G[z[0]], 3, g.FLOAT, false, 36, z[1]); });
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, q.o); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, q.t); g.uniform3f(G.ug, SPEC[q.n], q.n === "head" ? .10 : q.n === "body" ? .07 : .3, 0); g.uniform1f(G.um, m); g.drawElements(g.TRIANGLES, R.n, g.UNSIGNED_SHORT, 0);
  }
  // turned: the far half of the hair and the body shows past the near half, so the backs are drawn first (each sheet mirrored)
  // and slices between the two halves close the seam along the outline
  function backs(q) { (q.n === "front" ? [-1] : [-1, -.75, -.5, -.25, 0, .25, .5, .7, .85, .95]).forEach(function (m) { sheet(q, m); }); }
  if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "behind") backs(q); }); R.s.forEach(function (q) { if (q.n === "behind") sheet(q, 1); }); if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "skull") { sheet(q, -1); sheet(q, 1); } });
  if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "front" || q.n === "body") backs(q); });
  R.s.forEach(function (q) { if (q.n !== "behind" && q.n !== "skull") sheet(q, 1); });
  return c;
}
/* paint the solid person into C's square of doll units V, V.s units wide and hu units high */
function solidInto(a, o, V, hu, yaw, pitch) {
  if (GLBAD || LAYER || !C.getTransform) return false; var T = C.getTransform(), S = T && T.a; if (!S || T.b || T.c || S < 0) return false; var pw = Math.min(2600, Math.round(V.s * S)), ph = Math.round(pw * hu / V.s); if (pw < 40 || ph > 4000) return false;
  var c = solidPic(a, o, V, pw, ph, yaw || 0, pitch || 0); if (!c) return false; C.drawImage(c, 0, 0, pw, ph, V.x, V.y, V.s, hu); return true;
}
/* the person with the floor at their soles, for scenes and games: solid when it can be, flat when not. o = {yaw, pitch} */
function person(a, o) { o = o || {}; var M = metrics(a), up = topOf(a) - 14, w = /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag|cape|wheel)$/.test(a.extra) ? 300 : 215; if (!solidInto(a, {}, { x: -w, y: up, s: 2 * w }, M.toe + 22 - up, o.yaw, o.pitch)) doll(a, {}); }
K.person = person; K.solid = function (a, o, V, hu, yaw, pitch) { return solidInto(norm(a), o, V, hu, yaw, pitch); };
API.solid = function () { return !!glStart(); };

root.MESAvatar = API;
if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
