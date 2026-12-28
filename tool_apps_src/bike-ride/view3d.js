/* BikeView: the 3D picture of MES Bike Ride (three.js). Scenery parts come from ../ride-kit/scene.js (K), the landscape from lib.js (MESRide).
   var v = BikeView(element, THREE); v.load(world, sky); v.setLevel(0..4); v.frame(dt, bike, opts); v.size(); v.photo() */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var R = window.MESRide, K = window.MESRideKit;
	/* the look of each place */
	var LOOK = {
		ridge: { ga: "#3f7424", gb: "#6f9636", dry: "#9c9448", rock: "#6f6a60", rock2: "#8d877a", dirt: "#8a7558", sand: "#d8c79a", wood: "#3f5e2a", forest: 0.12, snow: 1e4, deep: "#0a4263", shallow: "#2391a0", blade: [0.2, 0.34], dens: 1,
			flowers: [["#fff6e8", 1.0], ["#ffd23f", 1.1], ["#c77dff", 0.8], ["#ff6b8b", 0.7]], fl: 1.15, rows: 0 },
		autumn: { ga: "#6d7a2c", gb: "#a08a36", dry: "#b0702c", rock: "#64605a", rock2: "#827c72", dirt: "#7d5b3c", sand: "#c9b98f", wood: "#a8602a", forest: 0.95, snow: 1e4, deep: "#123c55", shallow: "#3b7f86", blade: [0.14, 0.26], dens: 0.6,
			flowers: [["#e8832a", 0.7], ["#d9482b", 0.6], ["#f3c33c", 0.8]], fl: 0.6, rows: 0 },
		alpine: { ga: "#4a7a30", gb: "#79983f", dry: "#94904a", rock: "#77787c", rock2: "#9a9a9c", dirt: "#8d7a62", sand: "#b9b3a2", wood: "#2c4a30", forest: 0.75, snow: 520, deep: "#0c4a63", shallow: "#38a3a5", blade: [0.12, 0.22], dens: 0.85,
			flowers: [["#ffffff", 0.8], ["#5b7cfa", 0.8], ["#ffd43b", 0.9], ["#e64980", 0.6]], fl: 1.3, rows: 0 },
		lavender: { ga: "#8a8a3e", gb: "#b0a04e", dry: "#c4a860", rock: "#a08f74", rock2: "#c0ad8d", dirt: "#c09a6a", sand: "#e0cfa2", wood: "#55632f", forest: 0.3, snow: 1e4, deep: "#0f4a70", shallow: "#2f9aa8", blade: [0.14, 0.26], dens: 0.6,
			flowers: [["#e03131", 0.9], ["#fff3bf", 0.7], ["#7950f2", 0.6]], fl: 0.6, rows: 1 },
		mesa: { ga: "#a08a4a", gb: "#b98f4c", dry: "#c98a50", rock: "#a4482a", rock2: "#d07a45", dirt: "#c98d5e", sand: "#e8c592", wood: "#7a7a40", forest: 0.12, snow: 1e4, deep: "#0a5a6e", shallow: "#28b3b0", blade: [0.16, 0.3], dens: 0.28,
			flowers: [["#ffd43b", 0.7], ["#ff922b", 0.7], ["#f783ac", 0.6]], fl: 0.14, rows: 0 }
	};
	/* quality levels: pixel ratio, grass radius, grass share, trees near / far, ground cells, clouds twice */
	var LEVELS = [{ px: 0.7, gr: 22, gp: 0.4, tn: 45, tf: 260, cells: 20, split: 0.75, cq: 0 }, { px: 1, gr: 30, gp: 0.5, tn: 70, tf: 360, cells: 24, split: 0.85, cq: 0 }, { px: 1.25, gr: 40, gp: 0.7, tn: 100, tf: 480, cells: 28, split: 1, cq: 1 }, { px: 1.6, gr: 52, gp: 0.9, tn: 140, tf: 620, cells: 32, split: 1.1, cq: 1 }, { px: 2, gr: 66, gp: 1, tn: 190, tf: 800, cells: 36, split: 1.2, cq: 1 }];

	window.BikeView = function (el, T) {
		K.init(T);
		var V = { level: 2, LEVELS: LEVELS }, ren = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
		ren.outputColorSpace = T.SRGBColorSpace; ren.toneMapping = T.NeutralToneMapping; ren.toneMappingExposure = 0.8; ren.autoClear = false; ren.info.autoReset = false;
		ren.domElement.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none"; el.appendChild(ren.domElement); V.canvas = ren.domElement; V.renderer = ren;
		var scene = new T.Scene(), cam = new T.PerspectiveCamera(70, 1.6, 0.35, 20000), W = null, L = null, ground = null, grass = null, flowers = null, plants = null, sky = K.skyDome(), sea = null, U = K.U;
		scene.add(sky); V.scene = scene; V.cam = cam;
		var close = new T.Scene(), cam2 = new T.PerspectiveCamera(70, 1.6, 0.03, 12), sun = new T.DirectionalLight("#fff", 3), hemi = new T.HemisphereLight("#fff", "#444", 1.2), bike = makeBike(T); close.add(sun); close.add(hemi); close.add(sun.target); close.add(bike.root);

		/* ---- the ground ---- */
		function groundMat(p, l) {
			var c = function (x) { return { value: new T.Color(x) }; };
			return K.mat({ uniforms: { gA: c(l.ga), gB: c(l.gb), gD: c(l.dry), rA: c(l.rock), rB: c(l.rock2), cT: c(l.dirt), cS: c(l.sand), cW: c(l.wood), uForest: { value: l.forest }, uSnow: { value: l.snow }, uRows: { value: l.rows }, uTerr: { value: p.terr }, uWet: V.wet || (V.wet = { value: 0 }) },
				vs: "attribute vec2 ab;varying vec3 vW,vN;varying vec2 vA;void main(){vW=position;vN=normal;vA=ab;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
				fs: ["varying vec3 vW,vN;varying vec2 vA;uniform vec3 gA,gB,gD,rA,rB,cT,cS,cW;uniform float uForest,uSnow,uRows,uTerr,uWet;",
					"void main(){vec2 p=vW.xz;float dist=distance(vW,uEye);float nr=exp(-dist*.02);vec4 n1=texture2D(uNz,p/6.3),n2=texture2D(uNz,p/47.),n3=texture2D(uNz,p/390.),n4=texture2D(uNz,p/1.35);vec3 n=normalize(vN);",
					"float bp=mix(n2.g*.5+n1.b*.5,n1.g*.5+n4.b*.5,nr);n=normalize(n+vec3(n1.r-n1.g,0.,n1.b-n1.a)*.30*nr+vec3(n2.r-n2.g,0.,n2.b-n2.a)*.32);",
					"vec3 g=mix(gA,gB,smoothstep(.3,.72,n3.g*.6+n2.r*.4));g=mix(g,gD,smoothstep(.55,.8,n3.a*.55+n2.b*.45)*.6);g*=.60+.62*bp;float gt=texture2D(uNz,p/vec2(.55,.8)).b;g*=mix(1.,.55+.9*gt,nr*.8);",
					"float hf=smoothstep(26.,70.,abs(vA.x));float wd=smoothstep(.62-uForest*.5,.72-uForest*.42,n3.r*.6+n2.g*.4)*hf*smoothstep(.45,.75,vN.y)*step(.05,uForest);vec3 wc=cW*(.45+.95*n2.b*n2.b+.5*n1.r);g=mix(g,wc,wd*smoothstep(90.,330.,dist));",
					"float fm=smoothstep(.47,.53,texture2D(uNz,p/520.+.37).g)*uRows*smoothstep(9.,14.,abs(vA.x))*smoothstep(.86,.93,vN.y);float rw=.5+.5*sin(p.x*3.927+n3.r*2.);rw=mix(rw,.6,smoothstep(40.,150.,dist));g=mix(g,mix(gD*.75,vec3(.27,.13,.52)*(.8+.5*n1.b),smoothstep(.25,.6,rw)),fm);",
					"float st=1.-smoothstep(.60,.80,vN.y+(n2.b-.5)*.24);if(uTerr>.5)st=max(st,smoothstep(.45,.75,n3.a+.1)*.55);float band=texture2D(uNz,vec2(vW.y*.011+n2.r*.03,.3)).b;vec3 r=mix(rA,rB,mix(n1.a*.6+n2.g*.4,band,.35+.5*uTerr))*(.62+.62*bp);vec3 c=mix(g,r,st);",
					"float sd=smoothstep(4.6,2.6,vW.y+(n2.g-.5)*2.4)*smoothstep(.55,.8,vN.y);c=mix(c,cS*(.8+.35*n1.b),sd);float wetl=smoothstep(1.1,.25,vW.y+.25*sin(uTime*.55+n3.r*20.));c*=1.-.35*wetl*sd;",
					"float sn=smoothstep(uSnow-60.,uSnow+130.,vW.y+(n3.r-.5)*260.+(n2.g-.5)*90.)*smoothstep(.42,.66,vN.y+(n2.b-.5)*.2);c=mix(c,vec3(.86,.90,.96),sn);",
					"float ed=(n1.g-.5)*.55+(n4.b-.5)*.35;float tw=.40+.16*(n2.r-.5);float t=1.-smoothstep(tw-.07,tw+.15,abs(vA.x)+ed*.7);vec3 dc=cT*(.62+.40*n4.b+.34*n1.a);float peb=smoothstep(.66,.74,n4.g)*nr;dc=mix(dc,rB*.95,peb*.6);dc*=1.-.18*smoothstep(.22,.05,abs(abs(vA.x)-.12));c=mix(c,dc,t*(1.-sd*.55));",
					"c*=1.-uWet*.3;float sh=cloudShade(p);vec3 o=lit(c,n,sh);if(uWet>.05){vec3 v=normalize(vW-uEye);o+=skyBase(reflect(v,n))*uWet*(.05+.3*t)*pow(1.-max(dot(-v,n),0.),3.);}",
					"float fo=smoothstep(.0,.10,vW.y)*smoothstep(.55,.12,vW.y+.22*sin(uTime*.55+n3.r*20.)-(n1.b-.5)*.25);o=mix(o,(uSunCol*.32*sh+uAmbS)*.95,fo*.8);gl_FragColor=vec4(haze(o,vW),1.);" + K.END + "}"].join("\n") });
		}

		/* ---- grass and flowers ---- */
		function bladeGeo() {   // a tuft: three bent blades
			var g = new T.BufferGeometry(), p = [], ix = [], u = [], b, i;
			for (b = 0; b < 5; b++) { var a = b * 2.4 + 0.4, ox = Math.cos(a) * (0.05 + 0.03 * b), oz = Math.sin(a) * (0.05 + 0.03 * b), h = [1, 0.84, 0.7, 0.6, 0.5][b], o = p.length / 3; for (i = 0; i < 3; i++) { var f = i / 3, w = 0.0155 * (1 - f * 0.55); p.push(ox - Math.sin(a) * w, f * h, oz + Math.cos(a) * w, ox + Math.sin(a) * w, f * h, oz - Math.cos(a) * w); u.push(f, a, f, a); } p.push(ox, h, oz); u.push(1, a); for (i = 0; i < 2; i++) { var q = o + i * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } ix.push(o + 4, o + 5, o + 6); }
			g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
		}
		var bladeG = bladeGeo(), GV = ["attribute vec4 iPos,iTint;varying vec3 vC,vW;varying float vH;uniform float uR;uniform vec2 uBike;",
			"void main(){float h=uv.x;vH=h;float ca=cos(iPos.w),sa=sin(iPos.w);vec3 q=position;float d=distance(iPos.xz,uEye.xz);float fade=1.-smoothstep(uR*.72,uR,d);float H=iTint.a*fade;q.y*=H;q.xz*=1.+d*.045;float bend=h*h*H*.55;q.x+=cos(uv.y)*bend*.6;q.z+=sin(uv.y)*bend*.6;q.xz=mat2(ca,-sa,sa,ca)*q.xz;",
			"vec3 w=iPos.xyz+q;float g=texture2D(uNz,iPos.xz/62.-uWind*uTime*.055).r;float g2=texture2D(uNz,iPos.xz/11.-uWind*uTime*.11).b;w.xz+=uWind*h*h*H*uWindS*((g-.36)*2.6+(g2-.5)*.9);vec2 aw=iPos.xz-uBike;float ad=length(aw);w.xz+=aw/max(ad,.05)*h*H*.5*smoothstep(.9,.2,ad);vC=iTint.rgb*(.92+.35*smoothstep(.45,.75,g));vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}"].join("\n");
		var bikeXZ = { value: new T.Vector2() };
		function grassMat() { return K.mat({ side: T.DoubleSide, uniforms: { uR: { value: 40 }, uBike: bikeXZ }, vs: GV, fs: "varying vec3 vC,vW;varying float vH;void main(){float sh=cloudShade(vW.xz);vec3 a=vC*mix(.42,1.28,vH);vec3 v=normalize(vW-uEye);vec3 c=a*(uSunCol*sh*(.42+.42*max(uSun.y,0.))+uAmbS*.95);c+=a*uSunCol*sh*pow(max(dot(v,uSun),0.),5.)*vH*.9;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" }); }
		function flowerGeo() { var g = new T.BufferGeometry(), p = [], u = [], ix = [0, 1, 2, 2, 1, 3]; p.push(-0.006, 0, 0, 0.006, 0, 0, -0.005, 0.93, 0, 0.005, 0.93, 0); u.push(-1, 0, -1, 0, -1, 1, -1, 1); [[0, 0.35], [2.1, 0.75]].forEach(function (a, k) { var b = 4 + k * 4, s = 0.16, c = Math.cos(a[0]), z = Math.sin(a[0]), t = a[1]; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { var x = q[0] * s, y = q[1] * s * Math.cos(t), w = q[1] * s * Math.sin(t); p.push(x * c - w * z, 1 + y, x * z + w * c); u.push(q[0] * 0.5 + 0.5, q[1] * 0.5 + 0.5); }); ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; }
		var flowerG = flowerGeo();
		function flowerMat() { return K.mat({ side: T.DoubleSide, uniforms: { uR: { value: 40 } }, vs: ["attribute vec4 iPos,iTint;varying vec3 vC,vW;varying vec2 vU;uniform float uR;void main(){vU=uv;float d=distance(iPos.xz,uEye.xz);float f=1.-smoothstep(uR*.75,uR,d);float S=abs(iTint.a)*f;float lv=step(iTint.a,0.);vec3 q=position;float ca=cos(iPos.w),sa=sin(iPos.w);float hd=step(0.,uv.x);",
			"vec3 r=q-vec3(0.,hd,0.);r*=mix(1.,.38+d*.018,hd);if(lv>.5){r=vec3(r.x*(.8+d*.03),r.y*3.2,r.z*(.8+d*.03));q=vec3(r.x,hd*.55+r.y,r.z);}else q=r+vec3(0.,hd,0.);q*=S;q.xz=mat2(ca,-sa,sa,ca)*q.xz;vec3 w=iPos.xyz+q;float g=texture2D(uNz,iPos.xz/62.-uWind*uTime*.055).r;w.xz+=uWind*position.y*S*uWindS*(g-.36)*1.5;vC=iTint.rgb;vW=w;if(lv>.5)vU.x+=2.*hd;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}"].join("\n"),
			fs: "varying vec3 vC,vW;varying vec2 vU;void main(){vec3 a=vC;if(vU.x<0.)a=vec3(.12,.22,.05);else if(vU.x<1.5){vec2 q=vU*2.-1.;float r=length(q),t=atan(q.y,q.x);if(r>.62+.36*abs(cos(t*2.5)))discard;a=mix(vec3(.95,.62,.08),a*(.72+.4*r),smoothstep(.2,.3,r));}else{vec2 q=vec2(vU.x-2.,vU.y)*2.-1.;float w=.62-.35*abs(q.y)+.2*sin(q.y*19.+q.x*7.);if(abs(q.x)>w)discard;a*=.7+.5*vU.y;}float sh=cloudShade(vW.xz);vec3 v=normalize(vW-uEye);vec3 c=a*(uSunCol*sh*(.5+.35*max(uSun.y,0.))+uAmbS)+a*uSunCol*sh*pow(max(dot(v,uSun),0.),5.)*.6;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" }); }
		function hex(c) { var k = new T.Color(c); return [k.r, k.g, k.b]; }
		function fillers() {
			var P = W.place, l = L, N = W.N, a = hex(l.ga), b = hex(l.gb), dr = hex(l.dry), fl = l.flowers.map(function (f) { return hex(f[0]).concat(f[1]); }), t = {};
			function ok(x, z, h) { if (h < 4.2) return false; var s = Math.abs(W.H(x + 1.2, z) - h) + Math.abs(W.H(x, z + 1.2) - h); return s < (W.id === "mesa" ? 1.1 : 1.75); }
			function field(x, z) { return l.rows && Math.abs(t.d) > 11 && N(x / 160 + 31, z / 160) > 0.02; }
			V.field = field;
			return {
				grass: function (x0, z0, C, r, put) {
					var n = Math.floor(C * C * 13 * l.dens);
					for (var i = 0; i < n; i++) { var x = x0 + r() * C, z = z0 + r() * C, h = W.H(x, z); W.trail(x, z, t); var u = Math.abs(t.d); if (u < 0.42 + r() * 0.3 || !ok(x, z, h)) continue; var m = N(x / 26, z / 26); if (l.dens < 0.5 && m < -0.1 + r() * 0.3) continue; if (field(x, z) && r() < 0.8) continue; var k = r(), e = R.clamp(0.5 + N(x / 70, z / 70) + (k - 0.5) * 0.5, 0, 1), dy = r() < 0.12 ? 0.8 : R.clamp(N(x / 44 + 9, z / 44) * 1.2, 0, 0.6), v = 0.85 + 0.3 * r();
						put(x, h - 0.03, z, r() * 6.28, (l.blade[0] + (l.blade[1]) * r() * (0.55 + 0.6 * R.clamp(m + 0.5, 0, 1))) * R.mix(0.55, 1.1, R.smooth(0.5, 2.4, u)), R.mix(R.mix(a[0], b[0], e), dr[0], dy) * v, R.mix(R.mix(a[1], b[1], e), dr[1], dy) * v, R.mix(R.mix(a[2], b[2], e), dr[2], dy) * v); }
				},
				flowers: function (x0, z0, C, r, put) {
					var n = Math.floor(C * C * 2.2 * l.fl), i, x, z, h;
					for (i = 0; i < n; i++) { x = x0 + r() * C; z = z0 + r() * C; var pt = N(x / 19 + 5, z / 19), kind = Math.floor(R.clamp((N(x / 55 + 21, z / 55) * 0.9 + 0.5) * fl.length + (r() - 0.5), 0, fl.length - 0.01)); if (pt < -0.05 + r() * 0.3) continue; h = W.H(x, z); W.trail(x, z, t); if (Math.abs(t.d) < 0.75 || !ok(x, z, h) || field(x, z)) continue; var f = fl[kind], v = 0.85 + 0.25 * r(); put(x, h - 0.02, z, r() * 6.28, (0.24 + 0.24 * r()) * f[3], f[0] * v, f[1] * v, f[2] * v); }
					if (l.rows) for (x = Math.ceil(x0 / 1.6) * 1.6; x < x0 + C; x += 1.6) for (z = z0; z < z0 + C; z += 0.34) { W.trail(x, z, t); if (!field(x, z)) continue; h = W.H(x, z); if (!ok(x, z, h)) continue; for (i = 0; i < 3; i++) { var q = 0.75 + 0.5 * r(); put(x + (r() - 0.5) * 0.65, h - 0.02, z + r() * 0.34, r() * 6.28, -(0.36 + 0.16 * r()), 0.30 * q, 0.14 * q, 0.60 * q); } }
				},
				plants: function (x0, z0, C, r, put) {
					var far = P.free + 1.6, id = W.id, i, x, z, h, u, m;
					function spot() { x = x0 + r() * C; z = z0 + r() * C; W.trail(x, z, t); u = Math.abs(t.d); h = W.H(x, z); m = N(x / 95 + 50, z / 95); return h > 4.5; }
					function flat(k) { var a1 = W.H(x + 2, z) - h, b1 = W.H(x, z + 2) - h; return a1 * a1 + b1 * b1 < k * k; }
					var dens = { ridge: 3, autumn: 34, alpine: 20, lavender: 7, mesa: 6 }[id];
					for (i = 0; i < dens; i++) { if (!spot() || u < far || !flat(id === "alpine" ? 1.7 : 1.4)) continue; var s = 0.75 + 0.6 * r();
						if (id === "ridge") { if (m > 0.05) put(r() < 0.7 ? "oak" : "bush", x, h - 0.1, z, r() * 6.28, s * 0.9); }
						else if (id === "autumn") { if (m > -0.55 || u < 40) put(["gold", "red", "birch", "orange", "gold", "pine"][Math.floor(r() * 6)], x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.35 * r()); }
						else if (id === "alpine") { if (m > -0.05 && h < 560) put("pine", x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.5 * r()); }
						else if (id === "lavender") { if (field(x, z)) continue; if (m > 0) put(r() < 0.55 ? "cypress" : "olive", x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.4 * r()); }
						else if (m > -0.1) put(r() < 0.7 ? "scrub" : "agave", x, h - 0.05, z, r() * 6.28, s); }
					n = { ridge: 5, autumn: 9, alpine: 9, lavender: 4, mesa: 12 }[id]; for (i = 0; i < n; i++) { if (!spot() || u < 2.1) continue; if (r() < 0.6 && u > 3) put("rock", x, h - 0.12, z, r() * 6.28, 0.22 + 0.9 * r() * r() * (u > 9 ? 2.4 : 1), 0.6 + 0.4 * r()); else if (u > 2.6 && flat(1.3)) put(id === "mesa" ? "scrub" : "bush", x, h - 0.05, z, r() * 6.28, 0.35 + 0.35 * r()); }
					// cypress avenue, fence posts, a cottage or a lighthouse, sheep
					var n; if (id === "lavender" || id === "ridge") for (z = Math.ceil(z0 / 9) * 9; z < z0 + C; z += 9) { var sg = Math.floor(z / 400) % 2 ? 1 : -1; if (N(z / 240, 80.5) < 0.12) continue; if (z < 20 || z > W.zEnd - 90) continue; W.trail(0, z, t); var dd = sg * (id === "lavender" ? 8.2 : 3.4), c = W.at(t.s); x = c.x - Math.cos(c.th) * dd; var zz = c.z + Math.sin(c.th) * dd; if (x < x0 || x >= x0 + C) continue; h = W.H(x, zz); if (id === "lavender") put("cypress", x, h - 0.1, zz, z, 0.95, 1.1); else put("post", x, h - 0.15, zz, c.th, 1); }
					if (r() < 0.045 && spot() && u > 24 && u < 260 && flat(0.45) && h > 9) put("cottage", x, h - 0.4, z, r() * 6.28, 1);
					if (id === "ridge" && r() < 0.16 && spot() && u > 8 && u < 90) for (i = 0; i < 5; i++) { x += (r() - 0.5) * 12; z += (r() - 0.5) * 12; h = W.H(x, z); W.trail(x, z, t); if (Math.abs(t.d) > 5 && h > 5) put("sheep", x, h, z, r() * 6.28, 0.85 + 0.25 * r()); }
				}
			};
		}

		/* ---- the plants' shapes ---- */
		function M(x, y, z, sx, sy, sz, rx, ry, rz) { return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz)); }
		function tree(o) {   // o = {h, trunk colour, balls: [[x, y, z, r]], colours, cards, size}
			var b = new K.Bag(), r = K.cellRng(o.h * 10 | 0, o.cards, 3); b.add(new T.CylinderGeometry(o.tr * 0.6, o.tr, o.h, 6, 1, true), { m: M(0, o.h / 2, 0, 1), color: o.trunk, color2: o.trunk2 || o.trunk });
			var tot = 0; o.balls.forEach(function (q) { tot += q[3] * q[3]; });
			o.balls.forEach(function (q) { var n = Math.max(3, Math.round(o.cards * q[3] * q[3] / tot)); for (var i = 0; i < n; i++) { var y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + q[0] * 9, s = Math.sqrt(1 - y * y), k = q[3] * (0.72 + 0.28 * r()), Y = q[4] || 1; b.leaf(q[0] + Math.cos(a) * s * k, q[1] + y * k * Y, q[2] + Math.sin(a) * s * k, o.size * (0.85 + 0.4 * r()), q[0], q[1] - q[3] * 0.25, q[2], o.colors[Math.floor(r() * o.colors.length)], r, 0.5 + 0.55 * (y * 0.5 + 0.5) + 0.15 * r(), o.sway || 0.12); } });
			return b.done();
		}
		function both(o, few) { var f = {}; for (var k in o) f[k] = o[k]; f.cards = few || 13; f.size = o.size * (o.balls.length > 2 ? 2.0 : 2.1); f.balls = o.balls.length > 3 ? o.balls.slice(0, 3) : o.balls; return { near: tree(o), far: tree(f) }; }
		function pine(near) { var b = new K.Bag(), r = K.cellRng(7, near ? 1 : 2, 3), H = 9.5; b.add(new T.CylinderGeometry(0.06, 0.2, H * 0.95, 6, 1, true), { m: M(0, H * 0.47, 0, 1), color: "#4a3a2a", color2: "#3c3026" }); var lv = near ? 11 : 5; for (var i = 0; i < lv; i++) { var f = i / (lv - 1), y = 1.3 + f * (H - 1.5), rad = 1.9 * (1 - f * 0.93) + 0.1, n = near ? Math.max(3, Math.round(9 - 6 * f)) : 3; for (var j = 0; j < n; j++) { var a = j / n * 6.283 + i * 1.3 + r() * 0.5, k = rad * (0.55 + 0.1 * r()); b.leaf(Math.cos(a) * k, y - rad * 0.18, Math.sin(a) * k, rad * (near ? 0.56 : 0.95) + 0.12, 0, y - 0.6, 0, ["#2f5230", "#294a2e", "#3b5f36"][j % 3], r, 0.55 + 0.6 * f * 0.8 + 0.2 * r(), 0.07, 1); } } return b.done(); }
		function shapes() {
			var g = {}, rk = new T.IcosahedronGeometry(1, 1), p = rk.attributes.position, v = new T.Vector3(); for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); var q = 0.78 + 0.32 * K.hash((v.x * 31 | 0) + (v.y * 57 | 0) * 7 + (v.z * 91 | 0) * 13); p.setXYZ(i, v.x * q, v.y * q * 0.75, v.z * q); }
			g.rock = { near: new K.Bag().add(rk, { flat: true, color: L.rock, color2: L.rock2, m: M(0, 0.3, 0, 1) }).done(), max: 420 }; g.rock.far = g.rock.near;
			g.post = { near: new K.Bag().add(new T.CylinderGeometry(0.055, 0.07, 1.25, 6), { m: M(0, 0.62, 0, 1), color: "#6d5a45", color2: "#9a8468" }).add(new T.CylinderGeometry(0.008, 0.008, 9.6, 3), { m: M(0, 1.0, 4.5, 1, 1, 1, Math.PI / 2), color: "#777777" }).add(new T.CylinderGeometry(0.008, 0.008, 9.6, 3), { m: M(0, 0.62, 4.5, 1, 1, 1, Math.PI / 2), color: "#777777" }).done(), max: 200 }; g.post.far = g.post.near;
			var c = new K.Bag(); c.add(new T.BoxGeometry(6.4, 3, 4.6), { m: M(0, 1.5, 0, 1), color: "#e9dfcb", color2: "#f7f0e2" }); var rf = new T.CylinderGeometry(0.001, 3.55, 1.9, 4, 1); c.add(rf, { flat: true, m: M(0, 3.9, 0, 1.48, 1, 1, 0, 0, 0).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: L === LOOK.lavender ? "#b5623c" : "#5b5b63", color2: L === LOOK.lavender ? "#c97b52" : "#74747e" }); c.add(new T.BoxGeometry(0.6, 1.6, 0.6), { m: M(1.6, 4.3, 0, 1), color: "#c9bfae" }); c.add(new T.BoxGeometry(0.95, 1.9, 0.08), { m: M(0, 0.95, 2.31, 1), color: "#4c6b8a" }); [-2, 2].forEach(function (x) { c.add(new T.BoxGeometry(0.9, 0.95, 0.08), { m: M(x, 1.75, 2.31, 1), color: "#33404c", glow: 1.6 }); c.add(new T.BoxGeometry(0.9, 0.95, 0.08), { m: M(x, 1.75, -2.31, 1), color: "#33404c", glow: 1.6 }); }); g.cottage = { near: c.done(), max: 24 }; g.cottage.far = g.cottage.near;
			var bush = function (cols) { return both({ h: 0.4, tr: 0.05, trunk: "#4a3a2a", balls: [[0, 0.65, 0, 0.75, 0.75], [0.5, 0.5, 0.3, 0.5, 0.8]], colors: cols, cards: 34, size: 0.36, sway: 0.05 }, 8); };
			if (W.id === "ridge") { g.oak = both({ h: 3, tr: 0.24, trunk: "#57452f", balls: [[0, 4.4, 0, 2.1, 0.8], [1.5, 3.7, 0.5, 1.4, 0.8], [-1.3, 3.8, -0.6, 1.5, 0.8]], colors: ["#4c7030", "#5a7d34", "#3f6229"], cards: 120, size: 0.72 }); g.bush = bush(["#4c7030", "#6b8a35", "#d9b92f"]);
				var s = new K.Bag(); s.add(new T.IcosahedronGeometry(0.42, 2), { m: M(0, 0.72, 0, 0.95, 0.85, 1.45), color: "#cfc8b8", color2: "#fbf7ee" }); s.add(new T.IcosahedronGeometry(0.16, 1), { m: M(0, 0.86, 0.72, 0.85, 1, 1.35), color: "#2e2a28" }); [[-0.18, 0.35], [0.18, 0.35], [-0.18, -0.35], [0.18, -0.35]].forEach(function (q) { s.add(new T.CylinderGeometry(0.035, 0.035, 0.45, 5), { m: M(q[0], 0.22, q[1], 1), color: "#2e2a28" }); }); g.sheep = { near: s.done(), max: 60 }; g.sheep.far = g.sheep.near; }
			if (W.id === "autumn") { var bl = [[0, 5.6, 0, 1.9, 1.15], [1.1, 4.6, 0.5, 1.35, 0.9], [-1, 4.8, -0.6, 1.4, 0.9]]; [["gold", ["#d79a22", "#e6b437", "#c17f1c"], "#5a4632"], ["red", ["#a8321c", "#c4491f", "#8e2a1c"], "#4d3a2c"], ["orange", ["#cc6a1c", "#de862b", "#b3541a"], "#54402e"], ["birch", ["#d8b03a", "#c9a52e", "#e3c552"], "#d9d5cc"]].forEach(function (q) { g[q[0]] = both({ h: 4.6, tr: q[0] === "birch" ? 0.13 : 0.2, trunk: q[2], trunk2: q[0] === "birch" ? "#f0ede4" : q[2], balls: bl, colors: q[1], cards: 105, size: 0.62, sway: 0.16 }); }); g.pine = { near: pine(true), far: pine(false) }; g.bush = bush(["#a35c22", "#8a6a2a", "#6d6a2c"]); }
			if (W.id === "alpine") { g.pine = { near: pine(true), far: pine(false) }; g.bush = bush(["#3d6130", "#52713a", "#c2417a"]); }
			if (W.id === "lavender") { g.cypress = both({ h: 1.6, tr: 0.13, trunk: "#5a4a35", balls: [[0, 2.0, 0, 0.75, 1.5], [0, 4.0, 0, 0.72, 1.6], [0, 5.9, 0, 0.5, 1.7]], colors: ["#2f4a26", "#38552b", "#273f22"], cards: 110, size: 0.4, sway: 0.09 }, 14); g.olive = both({ h: 2.1, tr: 0.2, trunk: "#6a5a47", balls: [[0, 3, 0, 1.5, 0.75], [1, 2.6, 0.3, 0.95, 0.8], [-0.9, 2.7, -0.4, 1, 0.8]], colors: ["#7f8f5c", "#93a071", "#6f7f50"], cards: 100, size: 0.5 }); g.bush = bush(["#7a8a45", "#98a050", "#6f7f50"]); }
			if (W.id === "mesa") { g.scrub = both({ h: 0.5, tr: 0.06, trunk: "#6a5238", balls: [[0, 0.9, 0, 0.9, 0.8], [0.7, 0.7, 0.3, 0.6, 0.8]], colors: ["#6f7a3c", "#8a8a48", "#59662f"], cards: 44, size: 0.36, sway: 0.05 }, 9); var ag = new K.Bag(); for (i = 0; i < 16; i++) { var an = i * 2.4, tl = 0.35 + 0.055 * i; ag.add(new T.ConeGeometry(0.09, 1.15, 4), { flat: true, m: new T.Matrix4().makeRotationY(an).multiply(M(0, 0.05, 0, 1, 1, 1, 0, 0, -1.35 + tl)).multiply(M(0, 0.55, 0, 1)), color: "#5c7a5e", color2: "#8fae86" }); } g.agave = { near: ag.done(), max: 120 }; g.agave.far = g.agave.near; }
			for (var k in g) { g[k].max = g[k].max || 420; g[k].maxFar = g[k].maxFar || 2600; } if (g.sheep) g.sheep.reach = 260; if (g.post) g.post.reach = 240; g.rock.reach = 260; if (g.bush) g.bush.reach = 230; return g;
		}

		/* ---- gulls, and dust / petals / fireflies / rain in the air ---- */
		var birds = (function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0.22, 0, 0, -0.25, 0.62, 0.02, 0.02, 0.62, 0.02, 0.02, 0, 0, -0.25, 1.25, 0, -0.16, 0, 0, -0.25, 0, 0, 0.22, -0.62, 0.02, 0.02, 0, 0, -0.25, -0.62, 0.02, 0.02, -1.25, 0, -0.16], 3)); var n = 14, m = new T.InstancedMesh(g, K.mat({ side: T.DoubleSide, vs: "varying vec3 vW;void main(){vec3 q=position;float id=instanceMatrix[3].w>0.?instanceMatrix[0].x*7.:0.;float ph=fract(sin(dot(instanceMatrix[3].xz,vec2(1.,0.))*0.+id*3.)*9.)*6.;float fl=sin(uTime*(4.6+id*.3)+id*5.)*smoothstep(-.2,.5,sin(uTime*.5+id*2.));q.y+=abs(q.x)*fl*.55+abs(q.x)*.12;vec4 w=instanceMatrix*vec4(q,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW;void main(){gl_FragColor=vec4(haze(vec3(.85)*(uSunCol*.35+uAmbS*.9),vW),1.);" + K.END + "}" }), n); m.frustumCulled = false; scene.add(m); return m; })();
		var bm = new T.Matrix4(); function flyBirds(t, b) { for (var i = 0; i < birds.count; i++) { var a = t * (0.09 + 0.012 * (i % 5)) + i * 2.1, r = 35 + 13 * (i % 6), cx = b.x + (i % 2 ? 60 : -55) + Math.sin(t * 0.02 + i) * 30, cz = b.z + 95 + 12 * i, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = b.y + 15 + (i % 7) * 3.5 + Math.sin(t * 0.3 + i) * 2; bm.makeRotationY(-a).multiply(M(0, 0, 0, 1, 1, 1, 0, 0, -0.35)).setPosition(x, y, z); birds.setMatrixAt(i, bm); } birds.instanceMatrix.needsUpdate = true; birds.visible = K.sky && K.sky.night < 0.5; }
		var motes = (function () { var n = 500, p = new Float32Array(n * 3); for (var i = 0; i < n * 3; i++) p[i] = K.hash(i * 3 + 1); var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); var m = new T.Points(g, K.mat({ transparent: true, depthWrite: false, uniforms: { uKind: { value: 0 }, uCol: { value: new T.Color("#fff") }, uPx: { value: 600 } }, vs: "uniform float uKind,uPx;varying float vA;varying vec3 vW;void main(){vec3 B=vec3(26.,9.,26.);vec3 q=position*B;q.xz+=uWind*uTime*(uKind>1.5?.15:1.1);q.y+=sin(uTime*.7+position.x*50.)*.35-(uKind<.5?0.:uKind<1.5?uTime*.45:0.);q.x+=sin(uTime*.9+position.z*60.)*.5;vec3 c=uEye+vec3(0.,1.2,0.);q=mod(q-c+B*.5,B)-B*.5+c;vW=q;vec4 v=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*v;float tw=uKind>1.5?pow(max(0.,sin(uTime*1.7+position.x*90.)),3.):1.;vA=tw*smoothstep(13.,8.,length(v.xyz))*smoothstep(.6,1.6,-v.z);gl_PointSize=uPx*(uKind>1.5?.035:uKind>.5?.026:.012)/max(.4,-v.z);}", fs: "uniform float uKind;uniform vec3 uCol;varying float vA;varying vec3 vW;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;vec3 c=uKind>1.5?vec3(1.6,1.5,.5):uCol*(uSunCol*.45+uAmbS);if(uKind>.5&&uKind<1.5&&abs(q.x+q.y*.4)>.55)discard;gl_FragColor=vec4(c,vA*(uKind>1.5?(1.-r):uKind>.5?.9:.5*(1.-r)));" + K.END + "}" })); m.frustumCulled = false; m.renderOrder = 20; scene.add(m); return m; })();
		var rain = (function () { var n = 1500, p = new Float32Array(n * 6), i; for (i = 0; i < n; i++) { var a = K.hash(i * 5), b = K.hash(i * 5 + 1), c = K.hash(i * 5 + 2); p.set([a, b, c, a, b + 10, c], i * 6); } var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); var m = new T.LineSegments(g, K.mat({ transparent: true, depthWrite: false, vs: "varying float vA;void main(){float e=step(5.,position.y);vec3 B=vec3(18.,12.,18.);vec3 q=vec3(position.x,position.y-e*10.,position.z)*B;q.y-=uTime*8.5;q.xz+=uWind*uTime*1.2;q=mod(q-uEye+B*.5,B)-B*.5+uEye;q.y+=e*.42;q.xz-=uWind*e*.06;vec4 v=viewMatrix*vec4(q,1.);vA=smoothstep(.3,1.5,-v.z)*(1.-e*.6);gl_Position=projectionMatrix*v;}", fs: "varying float vA;void main(){gl_FragColor=vec4(uAmbS*1.2+uSunCol*.1,vA*.32);" + K.END + "}" })); m.frustumCulled = false; m.visible = false; m.renderOrder = 21; scene.add(m); return m; })();

		/* ---- one ride ---- */
		V.load = function (world) {
			W = world; L = LOOK[W.id]; [ground, grass, flowers, plants].forEach(function (x) { if (x) { scene.remove(x.group); x.dispose(); } }); if (sea) scene.remove(sea);
			sea = K.water({ deep: L.deep, shallow: L.shallow, rough: W.id === "alpine" ? 0.55 : 1 }); sea.position.y = 0; scene.add(sea);
			var F = fillers(), t = {}; V.F = F;
			var mat = groundMat(W.place, L); makeGround(mat, t);
			grass = new K.Field({ geo: bladeG, mat: grassMat(), cell: 10, radius: 40, max: 1300, key: 5, fill: F.grass }); scene.add(grass.group);
			flowers = new K.Field({ geo: flowerG, mat: flowerMat(), cell: 14, radius: 40, max: 1500, key: 6, fill: F.flowers }); scene.add(flowers.group);
			plants = new K.Scatter({ cell: 48, near: 100, far: 500, key: 11, types: shapes(), mat: K.plantMat({}), fill: F.plants }); scene.add(plants.group);
			motes.material.uniforms.uCol.value.set(W.id === "autumn" ? "#e08a2a" : "#ffffff"); V.setLevel(V.level); V.ready = false;
		};
		function makeGround(mat, t) { if (ground) { scene.remove(ground.group); ground.dispose(); } t = t || {}; V.gmat = mat; var q = LEVELS[V.level]; V.cells = q.cells; ground = new K.Ground({ mat: mat, n: q.cells, min: 64, root: 4096, split: q.split, at: function (x, z, o) { var h = W.H(x, z); W.trail(x, z, t); o.a = t.d; o.b = t.s; return h; } }); scene.add(ground.group); }
		V.setLevel = function (n) { V.level = n = Math.max(0, Math.min(4, n)); var q = LEVELS[n]; if (W) { if (V.cells !== q.cells) { makeGround(V.gmat); V.ready = false; } grass.radius = q.gr; grass.part = q.gp; flowers.radius = q.gr * 1.15; flowers.part = Math.min(1, q.gp * 1.1); plants.near = q.tn; plants.far = q.tf; } K.cloudQ.value = q.cq; V.w = 0; V.size(); };
		V.size = function () { var w = Math.max(40, el.clientWidth), h = Math.max(40, el.clientHeight), px = Math.min(window.devicePixelRatio || 1, LEVELS[V.level].px); if (V.level === 0) px = Math.min(px, 0.7 * (window.devicePixelRatio || 1)); if (V.photoing) return; if (w === V.w && h === V.h && px === V.px) return; V.w = w; V.h = h; V.px = px; ren.setPixelRatio(px); ren.setSize(w, h, false); cam.aspect = cam2.aspect = w / h; motes.material.uniforms.uPx.value = h * px; };
		V.setSky = function (o) { K.setSky(o); var s = U.uSun.value; sun.position.set(s.x * 5, s.y * 5, s.z * 5); sun.color.copy(U.uSunCol.value); sun.intensity = 1; var m = Math.max(sun.color.r, sun.color.g, sun.color.b, 0.01); sun.color.multiplyScalar(1 / m); sun.intensity = m * 1.0; hemi.color.copy(U.uAmbS.value); hemi.groundColor.copy(U.uAmbG.value); hemi.intensity = 3.0; K.aurora.value = W && W.id === "alpine" && o.cover < 0.6 ? 1 : 0; V.wet.value = o.rain ? 0.8 : 0; rain.visible = !!o.rain; };
		var E = new T.Vector3(), Q = new T.Quaternion(), QB = new T.Quaternion(), e1 = new T.Euler(0, 0, 0, "YXZ"), smY = null, pitchS = 0, t0 = 0;
		/* o = {yaw, pitch: looking around; bob: springs; hands: bool; high: bool; now} */
		V.frame = function (dt, b, o) {
			if (!W) return; V.size(); t0 += dt; U.uTime.value = t0; U.uWindS.value = o.wind === undefined ? 1 : o.wind;
			var gy = W.H(b.x, b.z), fx = Math.sin(b.psi), fz = Math.cos(b.psi), front = W.H(b.x + fx * 1.1, b.z + fz * 1.1), rear = W.H(b.x - fx * 0.3, b.z - fz * 0.3), pit = Math.atan2(front - rear, 1.4);
			if (smY === null || Math.abs(smY - gy) > 4) { smY = gy; pitchS = pit; } var k = 1 - Math.exp(-dt * 14); smY += (gy - smY) * k; pitchS += (pit - pitchS) * (1 - Math.exp(-dt * 5));
			var yy = smY + (b.v > 0.3 ? 0 : 0) + (gy - smY) * 0.5, right = [-Math.cos(b.psi), Math.sin(b.psi)], ln = b.lean, up = o.high ? 4.2 : 1.62, back = o.high ? -2.5 : 0;
			E.set(b.x + right[0] * Math.sin(ln) * 1.15 + fx * back, yy + up * Math.cos(ln * 0.8) + (o.bob || 0), b.z + right[1] * Math.sin(ln) * 1.15 + fz * back); if (o.high) E.y = Math.max(E.y, W.H(E.x, E.z) + 2.5);
			e1.set(pitchS * 0.55 + (o.pitch || 0) - (o.high ? 0.08 : 0.15), b.psi + Math.PI + (o.yaw || 0), -ln * 0.5); Q.setFromEuler(e1);
			cam.position.copy(E); cam.quaternion.copy(Q); var a = V.w / V.h, fov = (o.high ? 58 : 62) + Math.min(6, b.v * 0.45); if (a < 1.2) fov = Math.min(86, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.55, 1.2 / a)) * 180 / Math.PI); cam.fov = cam2.fov = fov; cam.updateProjectionMatrix(); cam2.updateProjectionMatrix(); cam.updateMatrixWorld();
			U.uEye.value.copy(E); bikeXZ.value.set(b.x + fx * 0.6, b.z + fz * 0.6); sea.position.x = E.x; sea.position.z = E.z;
			var ms = V.ready ? (o.budget || 3) : 60; V.left = ground.update(E.x, E.y, E.z, ms) + grass.update(E.x + fx * 6, E.z + fz * 6, ms * 0.6) + flowers.update(E.x + fx * 6, E.z + fz * 6, ms * 0.4) + plants.update(E.x, E.z, ms * 0.6); if (V.left < 3) V.ready = true;
			var nt = K.sky && K.sky.night > 0.4; motes.material.uniforms.uKind.value = nt ? 2 : W.id === "autumn" ? 1 : 0; motes.visible = !rain.visible && !(nt && W.id === "mesa"); flyBirds(t0, { x: b.x, y: gy, z: b.z });
			ren.info.reset(); ren.clear(); ren.render(scene, cam);
			if (o.hands !== false && !o.high) { ren.clearDepth(); cam2.position.set(0, 0, 0); cam2.quaternion.copy(Q); cam2.updateMatrixWorld(); e1.set(pitchS, b.psi + Math.PI, -ln * 0.92); QB.setFromEuler(e1); bike.root.position.set(b.x - E.x + fx * 0.27, yy - E.y + Math.tan(pitchS) * 0.27, b.z - E.z + fz * 0.27); bike.root.quaternion.copy(QB); bike.pose(b, o, dt); ren.render(close, cam2); }
			V.calls = ren.info.render.calls; V.tris = ren.info.render.triangles;
		};
		V.photo = function (b, o) { V.frame(0, b, o); return ren.domElement.toDataURL("image/jpeg", 0.93); };
		V.bike = bike; return V;
	};

	/* ---- the bike seen from the saddle: origin on the ground under the rider, -z forward, x right ---- */
	function makeBike(T) {
		var root = new T.Group(), mt = function (c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r === undefined ? 0.6 : r, metalness: m || 0 }); };
		var black = mt("#1b1d21", 0.55), rubber = mt("#17181a", 0.92), alu = mt("#8f979f", 0.35, 0.6), paint = mt("#1f6f78", 0.35, 0.15), skin = mt("#c98f6b", 0.65), glove = mt("#2d3640", 0.85), pad = mt("#d1793a", 0.8), sleeve = mt("#7d8f86", 0.95), tan = mt("#8a5a36", 0.75);
		function cyl(par, r1, r2, a, b, mat, n) { var A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), m = new T.Mesh(new T.CylinderGeometry(r2, r1, d.length(), n || 14), mat); m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); par.add(m); return m; }
		function ball(par, r, p, mat, s) { var m = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat); m.position.set(p[0], p[1], p[2]); if (s) m.scale.set(s[0], s[1], s[2]); par.add(m); return m; }
		function tube(par, pts, r, mat, n) { var m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); })), n || 24, r, 8), mat); par.add(m); return m; }
		// frame, seen between the knees
		cyl(root, 0.017, 0.017, [0, 0.80, 0.12], [0, 0.90, -0.51], paint); cyl(root, 0.019, 0.019, [0, 0.36, 0.05], [0, 0.82, -0.52], paint);
		// steering parts turn round the head tube
		var steer = new T.Group(), HEAD = new T.Vector3(0, 0.95, -0.52), axis = new T.Vector3(0, 0.94, 0.342).normalize(); steer.position.copy(HEAD); root.add(steer); var s = new T.Group(); s.position.copy(HEAD).multiplyScalar(-1); steer.add(s);
		cyl(s, 0.021, 0.021, [0, 0.8, -0.565], [0, 1.0, -0.5], paint); cyl(s, 0.019, 0.019, [0, 0.98, -0.505], [0, 1.045, -0.485], black); cyl(s, 0.02, 0.018, [0, 1.035, -0.485], [0, 1.055, -0.56], black); ball(s, 0.012, [0, 1.052, -0.482], alu, [1, 0.5, 1]);
		tube(s, [[-0.375, 1.075, -0.505], [-0.2, 1.082, -0.545], [-0.1, 1.062, -0.56], [0, 1.055, -0.562], [0.1, 1.062, -0.56], [0.2, 1.082, -0.545], [0.375, 1.075, -0.505]], 0.0125, black, 40);
		// fork and wheel
		var fork = new T.Group(); s.add(fork); [-0.07, 0.07].forEach(function (x) { cyl(s, 0.017, 0.017, [x, 0.74, -0.61], [x, 0.56, -0.735], alu, 16); cyl(fork, 0.023, 0.021, [x, 0.61, -0.70], [x, 0.33, -0.90], black); }); cyl(s, 0.028, 0.028, [-0.075, 0.76, -0.598], [0.075, 0.76, -0.598], black);
		var wheel = new T.Group(); wheel.position.set(0, 0.355, -0.90); fork.add(wheel); var tyre = new T.Mesh(new T.TorusGeometry(0.322, 0.038, 14, 56), rubber); tyre.rotation.y = Math.PI / 2; wheel.add(tyre); var rim = new T.Mesh(new T.TorusGeometry(0.292, 0.011, 8, 48), alu); rim.rotation.y = Math.PI / 2; wheel.add(rim);
		var kn = new T.InstancedMesh(new T.BoxGeometry(0.02, 0.012, 0.02), rubber, 168), m4 = new T.Matrix4(), i; for (i = 0; i < 168; i++) { var a = i / 56 * 6.2832 / 3 * 3 + (i % 3) * 0.03, q = [-0.028, 0, 0.028][i % 3]; m4.makeRotationX(a).multiply(new T.Matrix4().makeTranslation(q, 0.359 - Math.abs(q) * 0.42, 0)); kn.setMatrixAt(i, m4); } wheel.add(kn);
		var sp = []; for (i = 0; i < 28; i++) { var an = i / 28 * 6.2832; sp.push(i % 2 ? 0.02 : -0.02, Math.cos(an + 0.3) * 0.02, Math.sin(an + 0.3) * 0.02, 0, Math.cos(an) * 0.285, Math.sin(an) * 0.285); } var sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3)); wheel.add(new T.LineSegments(sg, new T.LineBasicMaterial({ color: "#9aa2aa" }))); cyl(wheel, 0.02, 0.02, [-0.05, 0, 0], [0.05, 0, 0], black);
		// cables, bell, computer
		tube(s, [[-0.2, 1.078, -0.56], [-0.13, 1.09, -0.66], [-0.03, 1.0, -0.66], [-0.02, 0.86, -0.6]], 0.0032, rubber); tube(s, [[0.2, 1.078, -0.56], [0.13, 1.1, -0.67], [0.04, 1.0, -0.665], [0.03, 0.84, -0.6]], 0.0032, rubber);
		var bell = ball(s, 0.021, [-0.135, 1.095, -0.552], mt("#c9a14a", 0.25, 0.8), [1, 0.62, 1]); cyl(s, 0.006, 0.006, [-0.135, 1.065, -0.555], [-0.135, 1.09, -0.552], black);
		var cc = document.createElement("canvas"); cc.width = 192; cc.height = 128; var ctx = new T.CanvasTexture(cc); ctx.colorSpace = T.SRGBColorSpace; var comp = new T.Group(); comp.position.set(0, 1.085, -0.54); comp.rotation.x = 0.55; s.add(comp); var bx = new T.Mesh(new T.BoxGeometry(0.066, 0.012, 0.05), black); comp.add(bx); var scr = new T.Mesh(new T.PlaneGeometry(0.057, 0.038), new T.MeshBasicMaterial({ map: ctx, toneMapped: false })); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.0065; comp.add(scr);
		// levers, grips, hands
		var lev = [], arms = [];
		[-1, 1].forEach(function (d) {
			var h = new T.Group(); h.position.set(d * 0.315, 1.078, -0.519); h.rotation.y = d * -0.22; s.add(h);    // along x = the bar
			var gr = new T.Mesh(new T.CylinderGeometry(0.0165, 0.0165, 0.13, 16), rubber); gr.rotation.z = Math.PI / 2; h.add(gr); for (var j = -4; j <= 4; j++) { var rg = new T.Mesh(new T.TorusGeometry(0.0168, 0.0016, 6, 16), rubber); rg.rotation.y = Math.PI / 2; rg.position.x = j * 0.0135; h.add(rg); } ball(h, 0.018, [d * 0.067, 0, 0], alu, [0.35, 1, 1]);
			var pv = new T.Group(); pv.position.set(-d * 0.095, -0.004, -0.024); h.add(pv); cyl(h, 0.011, 0.009, [-d * 0.1, 0, 0], [-d * 0.09, -0.004, -0.03], black); tube(pv, [[0, 0, 0], [d * 0.03, -0.004, -0.022], [d * 0.075, -0.008, -0.026], [d * 0.125, -0.012, -0.018]], 0.0045, alu); lev.push(pv);
			// the hand: back of the hand over the grip, four fingers bent round it, the thumb under it
			var H = new T.Group(); h.add(H); ball(H, 0.045, [0, 0.026, 0.014], glove, [0.98, 0.44, 0.82]); ball(H, 0.03, [0, 0.036, 0.012], pad, [0.95, 0.3, 0.7]);
			for (j = 0; j < 4; j++) { var x = d * (-0.036 + j * 0.0235), rr = 0.0105 - (j === 3 ? 0.0015 : 0); if (j === 0) { H.userData.ix = tube(H, [[x, 0.03, -0.014], [x - d * 0.004, 0.022, -0.04], [x - d * 0.006, 0.0, -0.055], [x - d * 0.006, -0.012, -0.05]], rr, glove, 14); ball(H, rr, [x - d * 0.006, -0.012, -0.05], skin); } else { var f = new T.Mesh(new T.TorusGeometry(0.0268, rr, 9, 16, 3.7), glove); f.rotation.y = Math.PI / 2; f.rotation.order = "YXZ"; f.position.x = x; f.rotation.z = -0.6 - 3.7 + 3.5; H.add(f); } ball(H, rr * 1.18, [x, 0.029, -0.018], glove); }
			tube(H, [[-d * 0.035, 0.022, 0.022], [-d * 0.056, 0.008, 0.02], [-d * 0.062, -0.012, 0.002], [-d * 0.055, -0.02, -0.014]], 0.0112, glove, 14); ball(H, 0.0112, [-d * 0.055, -0.02, -0.014], skin);
			// arm: cuff, forearm, sleeve; it ends out of sight near the elbow
			var A = [d * 0.31, 1.108, -0.478], Bp = [d * 0.45, 1.135, -0.16], Cp = [d * 0.52, 1.13, 0.2]; cyl(s, 0.031, 0.034, [d * 0.31, 1.104, -0.49], [d * 0.323, 1.122, -0.44], glove, 18); cyl(s, 0.027, 0.034, [d * 0.318, 1.112, -0.455], [d * 0.36, 1.126, -0.32], skin, 18); cyl(s, 0.040, 0.050, [d * 0.352, 1.124, -0.345], Bp, sleeve, 18); cyl(s, 0.05, 0.06, Bp, Cp, sleeve, 18); ball(s, 0.05, Bp, sleeve); var cu = new T.Mesh(new T.TorusGeometry(0.038, 0.005, 8, 22), sleeve); cu.position.set(d * 0.352, 1.124, -0.345); cu.lookAt(new T.Vector3(Bp[0], Bp[1], Bp[2])); s.add(cu); arms.push(A);
		});
		var qA = new T.Quaternion(), spin = 0, comp0 = 0, lastTxt = "", bar = 0;
		return { root: root, comp: comp, pose: function (b, o, dt) {
			spin -= b.v * dt / 0.355; wheel.rotation.x = spin % 6.2832; bar += (b.bar - bar) * Math.min(1, (dt || 0.016) * 12); qA.setFromAxisAngle(axis, -bar); steer.quaternion.copy(qA); lev[0].rotation.y = b.brk * 0.2; lev[1].rotation.y = -b.brk * 0.2;
			comp0 += (((o.press || 0) + b.brk * 0.02) - comp0) * Math.min(1, (dt || 0.016) * 10); s.position.y = -HEAD.y - comp0; fork.position.y = comp0; comp.visible = !!o.comp;
			if (o.comp) { var tx = (o.mph ? b.v * 2.23694 : b.v * 3.6).toFixed(0) + "|" + (o.mph ? (b.dist / 1609.34).toFixed(1) + " mi" : (b.dist / 1000).toFixed(1) + " km"); if (tx !== lastTxt) { lastTxt = tx; var g = cc.getContext("2d"), p = tx.split("|"); g.fillStyle = "#cfd8c4"; g.fillRect(0, 0, 192, 128); g.fillStyle = "#1a211a"; g.textAlign = "center"; g.font = "bold 78px Arial"; g.fillText(p[0], 82, 74); g.font = "bold 20px Arial"; g.fillText(o.mph ? "mph" : "km/h", 162, 72); g.font = "bold 28px Arial"; g.fillText(p[1], 96, 114); ctx.needsUpdate = true; } }
		} };
	}
})();
