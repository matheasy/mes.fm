/* School Physics hub: the list (MESSchool). One place for topics, levels, links and gaps. After an edit run: node tool_apps_src/school-physics/make.js (writes the list into content.html), then the tests and the build.
   Item: [id, title, level ("G" = GCSE / first high school physics, "A" = A-Level / AP / IB, "GA" = both), what you learn, key equation (html) or "", [links as slug or [slug, label]], gap text or ""]. Never reuse or rename an id: ticks are saved under it. */
(function (g) {
	"use strict";
	var N = { "projectile-motion-simulator": "Projectile Motion Simulator", "falling-plank-simulator": "Falling Plank Simulator", "circuit-simulator": "Circuit Simulator", "hookes-law-simulator": "Hooke's Law & Springs", "lens-mirror-simulator": "Lens & Mirror Simulator", "half-life-simulator": "Half-Life Simulator", "standing-wave-simulator": "Standing Wave Simulator", "ideal-gas-simulator": "Ideal Gas Simulator", "orbit-simulator": "Orbit Simulator", "car-sandbox": "3D Car Sandbox", "crash-physics": "Crash Physics", "multibody-simulator": "Multibody Simulator", "gyroscope-simulator": "Gyroscope Simulator", "double-pendulum": "Double Pendulum", "bridge-builder": "Bridge Builder", "billiards": "Billiards", "free-kick": "Free Kicks", "pace-calculator": "Running Pace Calculator", "unit-conversion": "Unit Converter", "trigonometry": "Trigonometry", "statistics-calculator": "Statistics Calculator", "2d-graphing-calculator": "2D Graphing Calculator", "fluid-simulator": "2D Fluid Simulator", "3d-fluid-simulator": "3D Fluid Simulator", "reynolds-number-calculator": "Reynolds Number Calculator", "how-a-car-works": "How a Car Works", "fuel-cost-calculator": "Fuel Cost Calculator", "home-wiring": "Home Wiring Simulator", "grounding-rod-simulator": "Ground Rod Simulator", "electromagnetic-fields-simulator": "Electromagnetic Fields", "magnetic-isopotentials": "Magnet Field Simulator", "light-in-a-medium": "Light in a Medium", "negative-index": "Light & Metamaterials Lab", "hologram": "Hologram Simulator", "photoelectric-effect-simulator": "Photoelectric Effect", "quantum": "Quantum Simulator", "quantum-calculator": "Quantum Calculators", "michelson-morley-experiment": "Michelson-Morley Experiment", "materials": "Strength of Materials", "youngs-modulus-calculator": "Young's Modulus Calculator", "tensile-test-simulator": "Tensile Test Simulator", "ductile-fracture-simulator": "Ductile Fracture", "bending-stress-calculator": "Beam Bending Calculator", "shear-stress-calculator": "Shear Stress Calculator", "solar-system-today": "Solar System Today", "solstice": "Solstice & Seasons", "moon": "Moon & Sky", "redshift-simulator": "Redshift Simulator", "black-hole-simulator": "Black Hole Simulator", "space-shuttle-simulator": "Space Shuttle Simulator", "time-dilation": "Time Dilation", "atomic-clock-simulator": "Atomic Clock Simulator" };
	var T = [
		{ id: "skills", n: "Measuring and maths skills", ic: "📏", items: [
			["units", "Units and prefixes", "GA", "Change between units and use milli, kilo, mega and nano.", "", ["unit-conversion"], ""],
			["graphs", "Graphs and gradients", "GA", "Plot data and find what the slope of a line means.", "y = mx + c", ["2d-graphing-calculator", "statistics-calculator"], ""],
			["errors", "Mean, spread and uncertainty", "GA", "Take repeat readings and say how sure you are.", "", ["statistics-calculator"], ""],
			["vectors", "Vectors and components", "A", "Split an arrow into sideways and upwards parts.", "F<sub>x</sub> = F cos θ", ["trigonometry", "projectile-motion-simulator"], ""]] },
		{ id: "motion", n: "Forces and motion", ic: "🏀", items: [
			["speed", "Speed, distance and time", "G", "Work out any one of the three from the other two.", "v = s ÷ t", ["pace-calculator"], ""],
			["suvat", "Constant acceleration", "GA", "Use the equations of motion for something that falls or speeds up evenly.", "v = u + at", ["projectile-motion-simulator"], ""],
			["projectile", "Projectiles", "A", "Sideways and up-and-down motion do not affect each other.", "R = v² sin 2θ ÷ g", ["projectile-motion-simulator", "free-kick"], ""],
			["newton", "Newton's laws", "GA", "Nothing changes its motion without an overall force.", "F = ma", ["gyroscope-simulator", "car-sandbox"], "A push-a-box simulator with friction and force arrows."],
			["terminal", "Drag and terminal velocity", "GA", "Air resistance grows with speed until it balances weight.", "mg = ½ρv²C<sub>d</sub>A", ["projectile-motion-simulator"], ""],
			["momentum", "Momentum and collisions", "GA", "Total momentum stays the same in a crash.", "p = mv", ["crash-physics", "billiards"], "A two-trolley collision simulator."],
			["moments", "Moments, levers and balance", "GA", "A longer lever turns more with the same force.", "M = Fd", ["falling-plank-simulator", "bending-stress-calculator", "bridge-builder"], "A see-saw balancing simulator."],
			["circular", "Circular motion", "A", "Moving in a circle needs a force towards the centre.", "F = mv² ÷ r", ["orbit-simulator", "gyroscope-simulator"], ""],
			["shm", "Simple harmonic motion", "A", "A pull back that grows with distance makes a steady swing.", "T = 2π√(m ÷ k)", ["hookes-law-simulator"], "A simple pendulum page."],
			["chaos", "Chaos (extra)", "A", "Tiny changes at the start can change everything later.", "", ["double-pendulum"], ""]] },
		{ id: "energy", n: "Energy", ic: "⚡", items: [
			["stores", "Kinetic, height and elastic energy", "GA", "Energy moves between stores but the total stays the same.", "E = ½mv²", ["hookes-law-simulator", "projectile-motion-simulator"], ""],
			["power", "Work and power", "GA", "Power is how fast energy is transferred.", "P = E ÷ t", ["circuit-simulator", "unit-conversion"], ""],
			["efficiency", "Engines and efficiency", "GA", "Some of the energy always ends up as heat.", "", ["how-a-car-works", "fuel-cost-calculator"], ""],
			["shc", "Specific heat capacity", "GA", "How much energy it takes to warm something up.", "E = mcΔθ", [], "A heating simulator with melting and boiling."],
			["resources", "Energy resources", "G", "Compare wind, solar, nuclear and fossil fuels.", "", [["home-wiring", "Solar panels (Home Wiring)"]], "A build-your-own power grid page."]] },
		{ id: "electricity", n: "Electricity", ic: "🔋", items: [
			["ohm", "Current, voltage and resistance", "GA", "Voltage pushes, resistance holds back, current flows.", "V = IR", ["circuit-simulator"], ""],
			["series", "Series and parallel circuits", "GA", "Current is shared in parallel, voltage is shared in series.", "", ["circuit-simulator"], ""],
			["iv", "I-V graphs of a resistor, bulb and diode", "GA", "See which parts follow Ohm's law and which do not.", "", ["circuit-simulator"], ""],
			["sensors", "Thermistors, LDRs and dividers", "GA", "Share a voltage so that heat or light controls it.", "V<sub>out</sub> = V R₂ ÷ (R₁ + R₂)", ["circuit-simulator"], ""],
			["mains", "Mains electricity and safety", "G", "What fuses, breakers and the earth wire do.", "", ["home-wiring", "grounding-rod-simulator"], ""],
			["emf", "EMF and internal resistance", "A", "Why a battery's voltage drops when it works hard.", "V = ε − Ir", ["circuit-simulator"], ""],
			["capacitor", "Capacitors", "A", "Charge drains away by the same fraction each second.", "Q = CV", [], "A capacitor charging and discharging simulator."]] },
		{ id: "waves", n: "Waves and sound", ic: "🌊", items: [
			["wave-basics", "Frequency, wavelength and speed", "GA", "Read a wave and work out how fast it moves.", "v = fλ", ["standing-wave-simulator", "light-in-a-medium"], ""],
			["sound", "Sound, pitch and loudness", "G", "Pitch is frequency, loudness is amplitude.", "", ["standing-wave-simulator"], "Seeing the wave of your own voice."],
			["standing", "Standing waves on strings and in pipes", "A", "Only some wavelengths fit, and they make the notes.", "f = nv ÷ 2L", ["standing-wave-simulator"], ""],
			["interference", "Interference and the double slit", "A", "Waves add up to make bright and dark bands.", "λ = ax ÷ D", ["light-in-a-medium", "quantum", "michelson-morley-experiment"], ""],
			["diffraction", "Diffraction gratings", "A", "Many slits give sharp, bright lines.", "d sin θ = nλ", ["negative-index"], ""],
			["doppler", "Doppler effect", "GA", "Waves bunch up in front of a moving source.", "Δλ ÷ λ ≈ v ÷ c", ["redshift-simulator"], ""],
			["spectrum", "Electromagnetic spectrum", "G", "Radio, light and X-rays are the same kind of wave.", "", ["redshift-simulator"], "A page for each part of the spectrum and its uses."]] },
		{ id: "light", n: "Light", ic: "🔍", items: [
			["reflection", "Reflection and mirrors", "G", "The angle in equals the angle out.", "i = r", ["lens-mirror-simulator"], ""],
			["refraction", "Refraction and Snell's law", "GA", "Light bends because it slows down.", "n₁ sin θ₁ = n₂ sin θ₂", ["light-in-a-medium", "negative-index"], ""],
			["tir", "Total internal reflection and fibres", "GA", "Past the critical angle all the light stays inside.", "sin C = 1 ÷ n", ["light-in-a-medium"], ""],
			["lenses", "Lenses and ray diagrams", "GA", "Draw two rays to find where the image is.", "1 ÷ f = 1 ÷ u + 1 ÷ v", ["lens-mirror-simulator"], ""],
			["telescopes", "Telescopes and two lenses", "A", "One lens makes an image, the next one magnifies it.", "M = f<sub>o</sub> ÷ f<sub>e</sub>", [], "Two lenses in a row: telescope and microscope."],
			["holograms", "Holograms (extra)", "A", "Recording light waves brings back a 3D picture.", "", ["hologram"], ""]] },
		{ id: "matter", n: "Particles, gases and fluids", ic: "🎈", items: [
			["states", "Solids, liquids and gases", "G", "What the particles do when something melts or boils.", "", [], "A particle box you can heat and cool."],
			["gas", "Gas laws", "GA", "Squeeze or heat a gas and its pressure goes up.", "pV = nRT", ["ideal-gas-simulator"], ""],
			["pressure", "Density and pressure in liquids", "GA", "Deeper means more pressure. Less dense things float.", "p = ρgh", [], "A floating and sinking page."],
			["flow", "Flow and turbulence (extra)", "A", "Why smooth flow breaks into swirls.", "Re = ρvL ÷ μ", ["fluid-simulator", "3d-fluid-simulator", "reynolds-number-calculator"], ""]] },
		{ id: "materials", n: "Materials", ic: "🧱", items: [
			["hooke", "Hooke's law", "GA", "Twice the force gives twice the stretch, up to a limit.", "F = kx", ["hookes-law-simulator"], ""],
			["springs", "Springs in series and parallel", "A", "Side by side is stiffer, end to end is softer.", "", ["hookes-law-simulator"], ""],
			["young", "Stress, strain and Young's modulus", "A", "Compare materials, whatever their size.", "E = σ ÷ ε", ["youngs-modulus-calculator", "materials"], ""],
			["breaking", "Stress-strain curves and breaking", "A", "Brittle things snap, ductile things stretch first.", "", ["tensile-test-simulator", "ductile-fracture-simulator"], ""],
			["structures", "Beams and bridges (extra)", "A", "Where a structure is squeezed, stretched and bent.", "", ["bridge-builder", "bending-stress-calculator", "shear-stress-calculator"], ""]] },
		{ id: "atoms", n: "Atoms and radioactivity", ic: "☢️", items: [
			["atom", "Inside the atom", "GA", "Electrons sit in fixed energy levels round a tiny nucleus.", "", ["quantum"], "A page to build atoms and isotopes."],
			["radiation", "Alpha, beta and gamma", "G", "What each one is and what stops it.", "", [], "A radiation and shielding simulator."],
			["halflife", "Half-life and decay", "GA", "Half the nuclei decay in each half-life, but nobody can say which.", "N = N₀e<sup>−λt</sup>", ["half-life-simulator"], ""],
			["fission", "Fission, fusion and binding energy", "GA", "A little mass becomes a lot of energy.", "E = mc²", [], "A chain reaction simulator."]] },
		{ id: "quantum", n: "Quantum physics", ic: "🌀", items: [
			["photo", "Photoelectric effect", "A", "Light knocks out electrons only above a certain frequency.", "hf = φ + E<sub>k</sub>", ["photoelectric-effect-simulator"], ""],
			["debroglie", "Matter waves", "A", "Moving particles have a wavelength too.", "λ = h ÷ p", ["quantum-calculator", "quantum"], ""],
			["levels", "Energy levels and line spectra", "A", "Atoms give out only certain colours.", "hf = E₂ − E₁", ["quantum", "quantum-calculator"], ""]] },
		{ id: "fields", n: "Fields and magnetism", ic: "🧲", items: [
			["magnets", "Magnets and field lines", "G", "Lines go from north to south and never cross.", "", ["magnetic-isopotentials", "electromagnetic-fields-simulator"], ""],
			["electromagnets", "Field of a current", "GA", "A current in a wire makes a magnetic field round it.", "B = μ₀I ÷ 2πr", ["electromagnetic-fields-simulator"], ""],
			["motor", "Motor effect", "GA", "A wire with a current is pushed by a magnet.", "F = BIL", [], "An electric motor simulator."],
			["induction", "Generators and transformers", "GA", "A changing magnetic field makes a voltage.", "ε = −N ΔΦ ÷ Δt", [], "A magnet, coil and transformer simulator."],
			["efield", "Electric fields", "A", "The force on a charge at each place in space.", "F = kQq ÷ r²", ["electromagnetic-fields-simulator"], ""],
			["charged", "Charged particles in fields", "A", "A magnetic field bends their path into a circle.", "r = mv ÷ qB", ["electromagnetic-fields-simulator"], ""],
			["gravity", "Gravitational fields", "A", "Gravity gets four times weaker at twice the distance.", "F = GMm ÷ r²", ["orbit-simulator"], ""]] },
		{ id: "space", n: "Space", ic: "🪐", items: [
			["solar", "The solar system", "G", "Where the planets are now and how they move.", "", ["solar-system-today", "orbit-simulator"], ""],
			["seasons", "Day, night, seasons and the Moon", "G", "Earth's tilt makes the seasons, not its distance from the Sun.", "", ["solstice", "moon"], ""],
			["orbits", "Orbits and satellites", "GA", "Fall sideways fast enough and you miss the ground.", "T² = 4π²r³ ÷ GM", ["orbit-simulator", "space-shuttle-simulator"], ""],
			["stars", "Life of a star", "GA", "What a star becomes depends on its mass.", "", [["black-hole-simulator", "Black Hole Simulator (the end of the heaviest stars)"]], "A star life cycle page with the HR diagram."],
			["redshift", "Redshift and the expanding universe", "GA", "The further a galaxy is, the faster it moves away.", "v = H₀d", ["redshift-simulator"], ""],
			["relativity", "Special relativity (extra)", "A", "A moving clock runs slow.", "t = t₀ ÷ √(1 − v² ÷ c²)", ["time-dilation", "michelson-morley-experiment", "atomic-clock-simulator"], ""]] }
	];
	var API = { TOPICS: T, NAMES: N };
	API.items = function () { var o = []; T.forEach(function (t) { t.items.forEach(function (i) { o.push({ topic: t.id, id: i[0], n: i[1], lv: i[2], learn: i[3], eq: i[4], links: i[5].map(function (l) { return typeof l === "string" ? [l, N[l]] : l; }), gap: i[6] }); }); }); return o; };
	API.html = function () {
		var all = API.items(), e = function (s) { return s.replace(/&/g, "&amp;"); };
		return T.map(function (t) {
			return '<section class="sp-t tu-card" id="t-' + t.id + '" data-t="' + t.id + '"><h2><span aria-hidden="true">' + t.ic + "</span> " + t.n + ' <small class="sp-n"></small></h2><ul>' + all.filter(function (i) { return i.topic === t.id; }).map(function (i) {
				return '<li class="sp-i" id="' + i.id + '" data-lv="' + i.lv + '"' + (i.gap ? ' data-gap="1"' : "") + '><label class="sp-k"><input type="checkbox" data-id="' + i.id + '"><span><b>' + i.n + "</b></span></label>" + '<span class="sp-lv">' + (i.lv.indexOf("G") >= 0 ? "<em>GCSE</em>" : "") + (i.lv.indexOf("A") >= 0 ? "<em>A-Level</em>" : "") + "</span><p>" + i.learn + (i.eq ? ' <span class="sp-eq">' + i.eq + "</span>" : "") + "</p>" + (i.links.length ? '<div class="sp-l">' + i.links.map(function (l) { return '<a href="/' + l[0] + '">' + e(l[1]) + "</a>"; }).join("") + "</div>" : "") + (i.gap ? '<p class="sp-gap"><b>Coming:</b> ' + i.gap + "</p>" : "") + "</li>";
			}).join("\n") + "</ul></section>";
		}).join("\n");
	};
	if (typeof module !== "undefined" && module.exports) module.exports = API; else g.MESSchool = API;
})(typeof window !== "undefined" ? window : this);
