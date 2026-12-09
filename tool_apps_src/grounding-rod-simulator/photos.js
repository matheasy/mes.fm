/* MES Grounding Rod Simulator -- real photos: camera badges on the house picture, photo buttons ([data-ph]), a viewer with credits.
   Photos: mes.fm/grounding-rod-simulator/img/real/<key>.jpg, all from Wikimedia Commons (free licences, credited in the viewer). */
(function () {
	"use strict";
	var root = document.getElementById("gr"); if (!root) return;
	var IMG = "/grounding-rod-simulator/img/real/";
var CR = {"wrist":["Kms","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Antistatic_wrist_strap.jpg",900,675],"esdstation":["Encik Tekateki","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:ESD_Monitor_Station_connected_to_Wrist_Strap.jpg",900,675],"esdmat":["Giorgio Malvone","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Laptop_Maintenance_Work_Area.jpg",900,505],"vdg":["ShakataGaNai","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Maker_Faire_2008_San_Mateo_115_cropped.JPG",745,900],"elevator":["Saffron Blaze","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Saskatchewan_Farm_Elevator.jpg",900,662],"soiltest":["Petty Officer 1st Class Jonathan Kulp","Public domain","","https://commons.wikimedia.org/wiki/File:Electrical_Resistance_Measurements_DVIDS176151.jpg",900,599],"ltn1":["NOAA Photo Library","Public domain","","https://commons.wikimedia.org/wiki/File:Lightning_in_Dallas_2015.jpg",900,695],"ltntree1":["Amada44","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Lightning_strike_in_a_tree_4582.jpg",598,900],"ltntree2":["Rosser1954","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Lightning_strike_on_a_beech_tree_(Fagus_sylvatica),_Stewarton,_Ayrshire.jpg",812,900],"burnt":["Karl Palutke","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:Burned_Receptacle.jpg",778,900],"burnt2":["katyxr","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Burned_stove_socket.JPG",900,675],"frayed":["Tony Webster from Minneapolis, Minnesota, United States","CC BY 2.0","https://creativecommons.org/licenses/by/2.0","https://commons.wikimedia.org/wiki/File:Frayed_and_Broken_MacBook_Pro_Charger_Cable_(16868118774).jpg",675,900],"cheater":["PleaseStand","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Cheater_plug.jpg",900,675],"toaster":["Chameleon at English Wikipedia","Public domain","","https://commons.wikimedia.org/wiki/File:Light_fitting_plug_with_toaster.jpg",900,583],"washer":["W.carter","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Open_top-loading_washing_machine.jpg",669,900],"badearth":["Bela (Bela Nemeth, dipl. ing.).","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Improperly_earthed_electrical_socket.jpg",205,462],"lps1":["Infrogmation of New Orleans","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Lightning_rod,_Woodland_Plantation_House,_LaPlace,_Louisiana.jpg",900,675],"lps2":["Dilshan Jayakody from Maharagama, Sri Lanka","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:Conventional_Lightning_Rod_(46429374125).jpg",661,900],"lps3":["Lukas Beck","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Berlin_Blitzableiter_lub_2026-03-07.jpg",900,675],"lps4":["Bob Harvey","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:New_lightning_conductor_-_geograph.org.uk_-_6266685.jpg",600,900],"lps5":["unknown author","Public domain","","https://commons.wikimedia.org/wiki/File:Lightning_protection_system_for_building_with_pavilion_roof.jpg",465,375],"spd":["Stan Zurek, Editor-in-Chief of Encyclopedia Magnetica, E-Magnetica.pl","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:IMO_SPD_40-275_Surge_Protection_Device_E-Magnetica.jpg",620,900],"ufer1":["Cschirp","CC BY-SA 3.0 de","https://creativecommons.org/licenses/by-sa/3.0/de/deed.en","https://commons.wikimedia.org/wiki/File:Fundamenterder_in_Baugrube.jpg",900,675],"ufer2":["Richard Huber","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Erder_fuer_Fundament.jpg",900,891],"ufer3":["O. Brill","Public domain","","https://commons.wikimedia.org/wiki/File:Fundamenterder.jpg",590,742],"ufer4":["Leo Miregalitheo","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Potentialausgleichsschiene_verzinkt_mit_Erdungsanschluss_zum_Fundamenterder.jpg",900,600],"ufer5":["Khaosaming","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Thai_House_Footing_Base_Rebar_Mesh.JPG",900,675],"brk1":["CyberXRef","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Square_D_20-Amp_Single-Pole_Breaker.JPG",900,675],"brk2":["CyberXRef","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Square_D_20-Amp_Double-Pole_Breaker.JPG",900,675],"brkin":["Drebert1968","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Sicherungsautomat-leitungsschutzschalter-fuse.JPG",900,892],"bimetal":["Dmitry G","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Bimetallic_strip_from_circuit_breaker.JPG",900,675],"brkburn":["Dmitry G","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Schneider_Electric_iK60N_after_3kA.JPG",900,675],"home-panel":["MES","own photo","","",724,974],"home-lug":["MES","own photo","","",788,520],"xfmr":["Wolfy13399","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Hydro-One_pole_mounted_transformer.jpg",900,678],"meter":["","Public domain","","https://commons.wikimedia.org/wiki/File:Electrical_meter.jpg",900,804],"panel1":["Where (English Wikipedia)","Public domain","","https://commons.wikimedia.org/wiki/File:EEUU(GE)BreakerpanelInnards.jpg",900,837],"panel2":["Repeater-reclaim","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Stab-Lok_circuit_breaker_panel_interior_.jpg",675,900],"panel3":["BrokenSphere","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Eaton_circuit_breaker_panel_open.JPG",604,900],"bond":["Audriusa","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Ground-neutral.jpg",829,900],"bars":["Emilian Robert Vicol","CC BY 2.0","https://creativecommons.org/licenses/by/2.0","https://commons.wikimedia.org/wiki/File:Copper-Ground-Bar_28145-480x360_(5000494972).jpg",480,360],"subpanel":["Gvolk","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Electrical_panel_and_subpanel_with_cover_removed_from_subpanel.jpg",675,900],"rod1":["","CC BY-SA 3.0","http://creativecommons.org/licenses/by-sa/3.0/","https://commons.wikimedia.org/wiki/File:HomeEarthRodAustralia1.jpg",822,900],"rod2":["RakeshSGP","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Copper_Bonded_Earth_Rods.png",480,572],"rod3":["Anibal Maysonet","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Ground_rod_installation.jpg",709,900],"pipe":["z22","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Metal_water_pipe_as_grounding_electrode.jpg",675,900],"cable":["ArnoldReinhold","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Romex_cable.agr.jpg",900,675],"out515":["JAK83 (English Wikipedia)","Public domain","","https://commons.wikimedia.org/wiki/File:NEMA_5-15_Outlet_120V-15A.jpg",480,641],"outs":["Yak99","Public domain","","https://commons.wikimedia.org/wiki/File:NEMA_5_1_devices2.jpg",900,601],"gfci":["Ben Kurtovic","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Residential_GFCI_receptacle.jpg",635,900],"tester":["AndrewBuck","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Receptacle_tester.jpg",900,675],"plugA":["FF-UK","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Europlug_compared_to_polarized_NEMA_1-15_plug.jpg",800,731],"plugG":["Ukpluggerrr","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:UK_BS_1363_plug_and_socket_(IEC_Type_G).png",817,600],"plugG2":["Gab Mittagong","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Electrical_plug_with_three_prongs.jpg",758,900],"sockF":["Retired electrician","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Small-outline_Schuko_socket_module_01(DXO).jpg",900,900],"plugF":["Chameleon, bran & plugwash","Public domain","","https://commons.wikimedia.org/wiki/File:Schuko_plug_and_socket_annotated.png",900,431],"plugI":["Jim Donovan","Public domain","","https://commons.wikimedia.org/wiki/File:Aust_AC_plug.jpg",709,900],"sockI":["Fredquint","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Australian_Surface_Socket-Outlet_and_Plug.jpg",654,900],"testerEU":["Skatebiker","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:A_receptacle_tester_for_European_wiring.jpg",900,600]};
	/* groups: title, one-line "what to look for", photos [key, caption] */
	var PH = {
		xfmr: { t: "Utility transformer", d: "The grey can on the pole turns the street's high voltage into the 120 / 240 V your house uses. Its centre point is the neutral, and it is tied to the earth right there at the pole.", p: [["xfmr", "A pole-mounted transformer (Ontario, Canada). The wires coming down from the bottom are the hot legs and the neutral that run to houses."]] },
		meter: { t: "Electric meter", d: "Where the utility's wires end and yours begin. The meter only counts energy; it does not ground or protect anything.", p: [["meter", "A classic spinning-dial meter. Newer ones are digital 'smart' meters, but they sit in the same socket."]] },
		panel: { t: "Main panel (breaker box)", d: "Hot wires go to the breakers, white neutral wires go to the neutral bar, bare / green ground wires go to the ground bar.", p: [
			["panel1", "An open main panel. Top centre: the big main breaker. Top left: the bar full of white wires is the neutral bar (bare ground wires land there too, because in a main panel the bars are bonded). The black and red wires below go to the breakers."],
			["panel2", "Another panel with the cover off. The two vertical rows are the breakers; the hot wires clip into them."],
			["panel3", "What you normally see: the door open, the breakers in rows, the cover (dead front) on, so no live metal shows."]] },
		bond: { t: "N–G bond (neutral tied to ground)", d: "One metal joint, in the main panel only, that connects the neutral bar to the ground bar and the metal box.", p: [
			["home-lug", "A real home panel, close up. The small metal block with the bare copper wires under its screw is a ground lug: it fastens those ground wires (including the thick one that goes down to the ground rod / pipe) to the metal box itself. On the right, the long bar holds white neutral wires AND bare copper ends together, which only happens in a main panel, where that bar is bonded to the box. So everything here is on the bonded side: neutral, ground and box are all joined in this one panel."],
			["home-panel", "The same panel from further back: white neutrals and bare copper grounds land on the bars on the right, red and black hots go to the breakers, and the thick bare copper bundle runs down the left side to the ground lug. Look for a green screw or a metal strap between the neutral bar and the box: that is the bond itself."],
			["bond", "The red box marks a removable link that joins the earth bar (PE, top, green-yellow wires) and the neutral bar (N, blue sleeve) in a European panel. In a North American main panel the same job is done by a green bonding screw or a metal strap between the neutral bar and the box."],
			["panel1", "In many North American main panels the neutral and ground wires share the same bar (top left here, white and bare wires together). That only works because this is the main panel, where the bar is bonded to the box."],
			["bars", "Loose terminal bars like these are the neutral and ground bars. In a sub-panel they are kept apart: the neutral bar sits on plastic insulators, the ground bar is screwed to the metal box."]] },
		breaker: { t: "Circuit breaker", d: "A switch that opens by itself when too much current flows through it: a bimetal strip for slow overloads, an electromagnet for big fault currents.", p: [
			["brk1", "A North American single-pole breaker (20 A). It clips onto one hot bus bar; the circuit's hot wire goes under its screw."],
			["brk2", "A double-pole breaker: two breakers tied together, for 240 V things like a dryer or stove. If one side trips, both open."],
			["brkin", "A breaker opened up (European style). The copper coil is the electromagnet (fast trip), the stack of grey plates is the arc chute that snuffs the spark, and the bimetal strip sits behind the contacts (slow trip)."],
			["bimetal", "The bimetal strip and its parts taken out of a breaker. Two metals that grow by different amounts when hot, so the strip bends as current heats it and pushes the trip latch."],
			["brkburn", "A breaker taken apart after clearing a 3,000 A short circuit: soot and melted plastic from the arc it had to break. This is why breakers have a rating in kA."]] },
		staticg: { t: "Static electricity and how it's controlled", d: "Charge builds up on people and things that are insulated from the ground; it is drained away slowly and safely through high-resistance paths.", p: [
			["vdg", "A Van de Graaff generator charges a person to tens of thousands of volts: their hair stands up because every hair has the same charge and they push each other apart. It is harmless only because the charge is tiny and drains slowly."],
			["wrist", "An anti-static wrist strap. The coiled cord has a 1 MΩ resistor inside, so charge on your body drains away in a fraction of a second but no dangerous current could flow through you if you touched something live."],
			["esdmat", "A repair bench with an anti-static mat and its ground cord. Electronics are worked on here so a spark too small to feel can't kill a chip."],
			["esdstation", "A wrist-strap monitor plugged into the bench's ground. It beeps if the strap or the cord stops connecting."],
			["elevator", "A farm grain elevator. Fine grain dust in the air can be ignited by a spark of about 30 mJ, which is why elevators bond and ground their machinery and keep dust down."]] },
		soil: { t: "Testing the soil and the ground rod", d: "Soil resistivity and rod resistance are measured with stakes driven into the ground, long test leads and a meter that pushes a small current through the soil.", p: [
			["soiltest", "A field team measuring the soil's electrical resistance with reels of test cable run out to stakes in the ground. The same idea, with three stakes in a line, is the fall-of-potential test used to measure a ground rod."],
			["rod3", "A ground rod going in. Its resistance depends mostly on the soil around it, which is why the same rod can read 10 Ω in wet clay and hundreds in dry sand."],
			["rod1", "A finished rod and clamp. To test it properly, the meter's two extra stakes go 20 m or more away so they are outside the rod's own patch of soil."]] },
		ltn: { t: "Lightning", d: "A typical strike carries about 30,000 amps for a few millionths of a second; where it enters the ground, the soil around it rises to huge voltages.", p: [
			["ltn1", "A cloud-to-ground strike in Texas (NOAA). The current spreads out from where it lands, so even the ground nearby is dangerous."],
			["ltntree1", "A tree after a strike: the current boiled the sap under the bark and blew a strip of bark off from top to bottom."],
			["ltntree2", "Another struck tree, split down the trunk. People sheltering under trees are hurt by side flashes and by the voltage in the ground around the roots."],
			["lps1", "A lightning rod gives the strike an easy path down the outside of a building instead."],
			["spd", "A surge protector at the panel deals with the part of a strike that comes in along the power line."]] },
		fltegc: { t: "Fault with a proper ground wire", d: "How a hot-to-metal fault starts, and the parts that make the breaker trip: the bare ground wire back to the panel and the breaker itself.", p: [
			["frayed", "Most faults start like this: insulation worn through where a cord bends or rubs, until bare copper touches something it shouldn't."],
			["washer", "A metal-cased appliance like a washing machine. If a loose hot wire inside touches the cabinet, the green ground wire in its cord carries the fault straight back to the panel."],
			["cable", "The bare copper wire in house cable is that ground path. Hot (black) to metal to bare copper to the panel's N–G bond is an all-metal loop, so hundreds of amps flow."],
			["brk1", "That big current trips the breaker in a fraction of a second. A breaker that trips again right after a reset is telling you there is a real fault: find it, don't keep resetting."],
			["burnt", "What arcing does when a fault or a loose connection is NOT cleared fast: a burnt, melted outlet. A scorched outlet needs an electrician."],
			["burnt2", "Another outlet blackened by arcing. Warm cover plates, a burning smell, buzzing or flickering are warning signs: switch that circuit off and call an electrician."]] },
		fltrod: { t: "Fault with only a ground rod", d: "A rod on its own can't trip a breaker: the fault current has to cross the soil back to the utility's earth, and the soil is far too resistive.", p: [
			["rod1", "A ground rod and clamp. Fine for lightning and for holding the system at earth's voltage, but it is not a return path for faults."],
			["washer", "If this washer's cabinet were grounded only to a rod in the yard, a hot-to-cabinet fault would push just a few amps through the soil. The breaker sees that as a normal load and stays on, and the cabinet sits at a dangerous voltage."],
			["gfci", "What would protect you here: a GFCI / RCD. It notices that current is leaking away (more going out on the hot than coming back on the neutral) and trips at 5 to 30 mA."],
			["tester", "A plug-in tester shows whether the round hole is really connected back to the panel, or only to something like a rod or nothing at all."]] },
		fltnone: { t: "No ground at all", d: "Old two-prong wiring, cheater adapters and broken ground pins leave metal cases with nowhere safe for a fault to go except through a person.", p: [
			["toaster", "An old toaster with bare heating wires on a metal frame, a two-wire cord and no earth, plugged straight into a light socket. If a wire touches the frame, the whole frame is live and nothing trips."],
			["cheater", "A 3-to-2 'cheater' adapter. Its little metal tab is meant to be screwed to a grounded cover plate; left loose, the appliance has no ground at all."],
			["badearth", "A socket whose earth clips look fine from the front, but behind it the earth is not properly connected. You can't see this without opening it or testing it."],
			["gfci", "If you have two-prong wiring, a GFCI outlet or breaker protects people even with no ground wire (it must be labelled 'No equipment ground')."],
			["tester", "Test before you trust: an outlet tester shows an 'open ground' in seconds."]] },
		lps: { t: "Lightning protection system", d: "Rods on the roof (air terminals), thick conductors down the outside walls, their own ground rods bonded to the house ground, and a surge protector at the panel.", p: [
			["lps1", "A lightning rod (air terminal) on the roof of an old Louisiana plantation house. It is the highest point, so a strike lands on it instead of the roof."],
			["lps3", "An air terminal at the end of a roof ridge, with the conductor clamped along the ridge."],
			["lps2", "A classic lightning rod with its thick conductor strap leading down."],
			["lps4", "A new down conductor running down a stone wall to the ground, with a protective cover at the bottom where people could touch it."],
			["lps5", "How the parts fit: air terminals on the roof (Opvanger), conductors along the ridge and down the wall (Geleider), and the ground connection at the bottom (Grondverbinding)."],
			["spd", "A surge protective device (SPD) for a breaker panel. It clips on a DIN rail (European style) or bolts into a North American panel like a breaker, and shorts big voltage spikes to ground in a few millionths of a second."]] },
		ufer: { t: "Ufer ground (concrete-encased / foundation electrode)", d: "Steel bars or a steel strip cast into the bottom of the footing, with a connection brought out to the main panel.", p: [
			["ufer1", "A foundation earth electrode being laid in a German excavation: the steel strip runs around the footing before the concrete is poured."],
			["ufer5", "Rebar mesh at the bottom of a footing hole, before the concrete. Rebar like this, near the bottom and tied together, is what the US code counts as a concrete-encased electrode."],
			["ufer2", "Where the foundation electrode comes out: a steel strip leaving the concrete inside a basement, with a clamp for the earthing wire."],
			["ufer3", "Close-up of the connection clamp on a foundation electrode strip."],
			["ufer4", "A main bonding bar connected to the foundation earth electrode: pipes and the electrical earth all land on this bar."],
			["rod1", "For comparison: an ordinary driven ground rod and clamp."]] },
		subpanel: { t: "Main panel and sub-panel", d: "A sub-panel is fed from the main panel. Its neutral and ground are kept separate: no bond there.", p: [["subpanel", "Two panels side by side, the left one with its cover off. When one feeds the other, only the first (main) panel has the N–G bond."]] },
		rod: { t: "Ground rod (earth electrode)", d: "A copper-coated steel rod driven into the soil (8 ft / 2.4 m is common), clamped to a bare copper wire that runs to the main panel.", p: [
			["rod1", "A home's earth rod with its brass clamp and the green-yellow earth wire (Australia). In North America the wire is usually bare copper."],
			["rod3", "A rod being driven next to a building. Most of it ends up below the ground, only the clamp shows."],
			["rod2", "New copper-bonded earth rods before they go into the ground."],
			["pipe", "A metal water pipe used as a grounding electrode, with a clamp and wire. Codes allow it only if the pipe runs underground for 10 ft (3 m) or more, and a rod is still required as a backup."]] },
		cable: { t: "Circuit wires and the ground wire (EGC)", d: "House cable has a black (hot), a white (neutral) and a bare copper wire (ground). The bare one goes to the round hole of the outlet and to any metal case.", p: [["cable", "Common house cable (\"Romex\", NM cable) stripped open: black = hot, white = neutral, bare copper = ground. The yellow jacket means 12-gauge wire for 20 A circuits; white jackets are 14-gauge for 15 A."]] },
		outlet: { t: "Outlets and the round ground hole", d: "Narrow slot = hot, wide slot = neutral, round hole = ground. The ground hole connects to the same green wire as a metal appliance case.", p: [
			["out515", "A standard North American outlet (NEMA 5-15): narrow slot hot, wide slot neutral, round hole ground."],
			["outs", "Outlets side by side: the ones with a T-shaped slot are 20 A (NEMA 5-20). Every one has the round ground hole."],
			["gfci", "A GFCI outlet (TEST / RESET buttons). It cuts the power in about 1/40 s if a few thousandths of an amp leak out of the loop, even with no ground wire at all."],
			["tester", "A plug-in outlet tester. Its lights show if the hot and neutral are swapped or if the round hole is not really grounded."]] },
		plugA: { t: "North America: Types A and B", d: "Type A has two flat blades (no ground), Type B adds the round ground pin.", p: [["plugA", "Top: a polarized North American 2-prong plug (Type A, NEMA 1-15), with one wider blade for the neutral. Bottom: a Europlug for comparison."], ["out515", "The Type B outlet: the round hole takes the ground pin."]] },
		plugF: { t: "Europe: Type F (Schuko) and Type C", d: "Two round pins (hot and neutral can go either way). The earth is the two metal clips at the sides of the socket.", p: [["sockF", "A Schuko socket: the two metal clips at the top and bottom of the recess are the earth."], ["plugF", "Schuko plug and socket: the clips on the plug's sides (2) touch the socket's earth clips (1) before the pins (4) go into the holes (3)."], ["plugA", "Bottom: a Europlug (Type C), thin, with no earth at all, used for small double-insulated things."], ["testerEU", "A plug-in socket tester for European outlets."]] },
		plugG: { t: "UK: Type G", d: "Three rectangular pins. The big top pin is earth; it also opens the shutters that cover the live and neutral holes.", p: [["plugG", "A UK plug and socket. The top (vertical) pin is earth."], ["plugG2", "A UK plug on a power adapter. The plugs also hold a fuse inside."]] },
		plugI: { t: "Australia / New Zealand: Type I", d: "Two slanted flat pins and a vertical bottom pin, which is earth.", p: [["plugI", "An Australian plug: the vertical pin is earth, the slanted ones live and neutral."], ["sockI", "An Australian socket with its plug."]] }
	};
	function credit(k) {
		var c = CR[k]; if (!c) return "";
		if (!c[3]) return "Photo: " + esc(c[0]) + " (" + esc(c[1]) + ")";
		var who = c[0] ? esc(c[0]) : "unknown author", lic = c[2] ? '<a href="' + c[2] + '" target="_blank" rel="noopener">' + esc(c[1]) + "</a>" : esc(c[1]);
		return 'Photo: <a href="' + c[3] + '" target="_blank" rel="noopener">' + who + ", Wikimedia Commons</a>, " + lic;
	}
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

	/* ---- viewer ---- */
	var box = null, cur = null, idx = 0, back = null;
	function build() {
		box = document.createElement("div"); box.className = "gr-lb"; box.id = "gr-lb"; box.hidden = true;
		box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "gr-lb-t");
		box.innerHTML = '<div class="gr-lb__in"><div class="gr-lb__top"><h3 id="gr-lb-t"></h3><button type="button" class="gr-lb__x" aria-label="Close">✕</button></div>' +
			'<p class="gr-lb__d"></p><div class="gr-lb__fig"><button type="button" class="gr-lb__nav gr-lb__prev" aria-label="Previous photo">‹</button><img alt=""><button type="button" class="gr-lb__nav gr-lb__next" aria-label="Next photo">›</button></div>' +
			'<p class="gr-lb__cap"></p><p class="gr-lb__cr"></p><div class="gr-lb__th"></div><div class="gr-lb__all"></div></div>';
		document.body.appendChild(box);
		box.addEventListener("click", function (e) {
			if (e.target === box || e.target.closest(".gr-lb__x")) return close();
			if (e.target.closest(".gr-lb__prev")) return step(-1);
			if (e.target.closest(".gr-lb__next")) return step(1);
			var t = e.target.closest("[data-i]"); if (t) { idx = +t.dataset.i; paint(); return; }
			var g = e.target.closest("[data-g]"); if (g) { open(g.dataset.g, 0); }
		});
		window.addEventListener("keydown", function (e) {
			if (!box || box.hidden) return;
			if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
			else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
			else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
		}, true);
	}
	function step(d) { var n = PH[cur].p.length; idx = (idx + d + n) % n; paint(); }
	function paint() {
		var g = PH[cur], it = g.p[idx], k = it[0], c = CR[k] || [];
		box.querySelector("#gr-lb-t").textContent = g.t + (g.p.length > 1 ? "  (" + (idx + 1) + " of " + g.p.length + ")" : "");
		box.querySelector(".gr-lb__d").textContent = g.d;
		var img = box.querySelector("img"); img.src = IMG + k + ".jpg?v=1"; img.alt = it[1]; if (c[4]) { img.width = c[4]; img.height = c[5]; }
		box.querySelector(".gr-lb__cap").textContent = it[1];
		box.querySelector(".gr-lb__cr").innerHTML = credit(k);
		Array.prototype.forEach.call(box.querySelectorAll(".gr-lb__nav"), function (b) { b.hidden = g.p.length < 2; });
		box.querySelector(".gr-lb__th").innerHTML = g.p.length < 2 ? "" : g.p.map(function (p, i) { return '<button type="button" data-i="' + i + '"' + (i === idx ? ' aria-current="true"' : "") + ' aria-label="Photo ' + (i + 1) + '"><img src="' + IMG + p[0] + '.jpg?v=1" alt="" loading="lazy"></button>'; }).join("");
		box.querySelector(".gr-lb__all").innerHTML = '<span>More real photos:</span> ' + Object.keys(PH).filter(function (x) { return x !== cur; }).map(function (x) { return '<button type="button" data-g="' + x + '">' + esc(PH[x].t) + "</button>"; }).join("");
	}
	function open(key, i) {
		if (!PH[key]) return; if (!box) build();
		if (box.hidden) back = document.activeElement;
		cur = key; idx = i || 0; paint(); box.hidden = false; box.querySelector(".gr-lb__x").focus();
	}
	function close() { box.hidden = true; if (back && back.focus) try { back.focus(); } catch (e) {} }
	var TIPS = {
		found: ["Spark through the foundation", "The soil under the house has jumped to tens of thousands of volts, but the house wiring is still held at the far-away pole's voltage. The difference jumps the shortest gap: from the ground wire or the panel to the rebar, the water pipe or the wet concrete. It can crack concrete, melt the insulation of buried wires and start a fire inside a wall, and it sends a surge back into everything plugged in."],
		feet: ["You become the bridge", "Your feet stand on a floor that rose with the soil, while your hand touches something tied to the house wiring (an appliance, a tap, a metal box). The voltage between them drives current through your body: about 50 mA across the chest can stop the heart (ventricular fibrillation); it also causes deep burns, nerve damage and falls. This is why you stay off corded phones, out of the shower and away from taps during a storm."],
		flash: ["Side flash into the wiring", "Lightning that hits the roof jumps across air and wood to the nearest metal path down: wiring, plumbing, ducts. The jump is a huge arc that ignites the attic, and the current that gets into the wiring blows through outlets, switches and anything plugged in on its way to the panel and the ground."],
		outlet: ["Outlets and appliances blow up", "Thousands of amps rushing along the house wiring raise every metal part it touches to thousands of volts for a moment. Outlets arc over and can catch fire, electronics fry, and a person touching an appliance or a wired phone can be hit. A surge protector at the panel and bonding everything to one ground cut this a lot."],
		"case": ["Hot wire touching the metal case", "A loose or damaged hot wire touches the metal body of an appliance. With a ground wire back to the panel, a big current flows and the breaker trips in a fraction of a second. With only a ground rod or no ground at all, the breaker never trips and the case stays live: whoever touches it next carries the current through their body to the floor."]
	};
	var tip = null;
	function showTip(el) {
		var k = el.getAttribute("data-tip"), t = TIPS[k]; if (!t) return;
		if (!tip) { tip = document.createElement("div"); tip.className = "gr-tipbox"; tip.setAttribute("role", "dialog"); document.body.appendChild(tip); tip.addEventListener("click", function (e) { if (e.target.closest(".gr-tipx")) hideTip(); }); }
		tip.innerHTML = '<button type="button" class="gr-tipx" aria-label="Close">✕</button><h4>⚡ ' + esc(t[0]) + "</h4><p>" + esc(t[1]) + "</p>";
		tip.hidden = false; var r = el.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 16);
		tip.style.width = w + "px"; var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)), y = r.bottom + 8;
		tip.style.left = x + "px"; tip.style.top = y + "px";
		var h = tip.offsetHeight; if (y + h > window.innerHeight - 8) tip.style.top = Math.max(8, r.top - h - 8) + "px";
		tip.querySelector(".gr-tipx").focus();
	}
	function hideTip() { if (tip) tip.hidden = true; }
	window.addEventListener("keydown", function (e) { if (e.key === "Escape" && tip && !tip.hidden) { e.stopImmediatePropagation(); hideTip(); } }, true);
	window.addEventListener("scroll", hideTip, { passive: true });
	document.addEventListener("pointerdown", function (e) { if (tip && !tip.hidden && !e.target.closest(".gr-tipbox") && !e.target.closest("[data-tip]")) hideTip(); }, true);
	window.MESGndPhotos = { open: open, groups: PH, tip: showTip };
	/* one "Real photos for this scenario" button under the house picture, following the scenario chips */
	var SCPH = { normal: ["panel", "the main panel"], egc: ["fltegc", "a fault with a proper ground wire"], rod: ["fltrod", "a fault with only a ground rod"], none: ["fltnone", "no ground at all"], light: ["ltn", "lightning and ground rods"], lightnr: ["ltn", "lightning"], hitp: ["lps", "lightning rods"], hitn: ["lps", "lightning protection"] };
	function scBtn() {
		var b = document.getElementById("gr-scph"), on = document.querySelector("#gr-sc .is-on"); if (!b || !on) return;
		var m = SCPH[on.dataset.sc] || SCPH.normal; b.dataset.ph = m[0]; b.textContent = "📷 Real photos: " + m[1];
	}
	var capEl = document.getElementById("gr-cap"); if (capEl) new MutationObserver(scBtn).observe(capEl, { childList: true, subtree: true, characterData: true });
	setTimeout(scBtn, 0);

	/* ---- clicks: [data-ph] buttons anywhere in the tool, and parts of the house picture (a tap, not a drag) ---- */
	var down = null;
	document.addEventListener("pointerdown", function (e) { var t = e.target.closest && e.target.closest("#gr-svg [data-ph], #gr-svg [data-tip]"); down = t ? { el: t, x: e.clientX, y: e.clientY } : null; }, true);
	document.addEventListener("pointerup", function (e) {
		if (!down) return; var d = down; down = null;
		if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) { if (d.el.hasAttribute("data-tip")) showTip(d.el); else open(d.el.getAttribute("data-ph"), 0); }
	}, true);
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-ph]"); if (b && !b.closest("#gr-svg")) { e.preventDefault(); open(b.getAttribute("data-ph"), 0); } });
	root.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("#gr-svg [data-tip]")) { e.preventDefault(); showTip(e.target.closest("[data-tip]")); return; }
		if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("#gr-svg [data-ph]")) { e.preventDefault(); open(e.target.closest("[data-ph]").getAttribute("data-ph"), 0); } });

	/* show / hide the camera badges on the picture (saved) */
	var tg = document.getElementById("gr-camtg"), house = document.getElementById("gr-house"), KEYC = "mes-grounding-rod-simulator:cams";
	function setCams(on) { house.classList.toggle("gr-nocams", !on); if (tg) tg.setAttribute("aria-pressed", on ? "true" : "false"); }
	var on0 = true; try { on0 = localStorage.getItem(KEYC) !== "0"; } catch (e) {}
	if (house) setCams(on0);
	if (tg) tg.onclick = function () { var on = house.classList.contains("gr-nocams"); setCams(on); try { if (on) localStorage.removeItem(KEYC); else localStorage.setItem(KEYC, "0"); } catch (e) {} };
})();
