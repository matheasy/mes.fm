/* MESRideKit: the shared outdoor scenery of the calm ride pages (bike-ride, vancouver-train-ride): sky with a day cycle, clouds, sea, ground tiles with
   levels of detail, grass, plants, and the building blocks for ride sounds. Needs three.js (MESSport3D.load()). Put into a page with js_parts.
   Everything is drawn with its own shaders that share the uniforms K.U, so the haze, the sun and the clouds' shadows always agree. */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESRideKit) return;
	var T, K = window.MESRideKit = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	function hash(n) { n = Math.imul(n ^ (n >>> 15), 2246822519); n = Math.imul(n ^ (n >>> 13), 3266489917); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
	function cellRng(x, z, k) { var a = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(k || 1, 83492791)) >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	K.cellRng = cellRng; K.hash = hash;

	/* ---- textures made in the page ---- */
	function tileNoise(n, per, oct, seed) {
		var out = new Float32Array(n * n), amp = 1, tot = 0;
		for (var o = 0; o < oct; o++) {
			var p = per << o, g = new Float32Array(p * p * 2); for (var i = 0; i < p * p; i++) { var a = hash(i * 7 + seed * 1013 + o * 77) * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
			for (var y = 0; y < n; y++) { var fy = y / n * p, Y = Math.floor(fy), v = fy - Y, vv = v * v * v * (v * (v * 6 - 15) + 10), Y1 = (Y + 1) % p;
				for (var x = 0; x < n; x++) { var fx = x / n * p, X = Math.floor(fx), u = fx - X, uu = u * u * u * (u * (u * 6 - 15) + 10), X1 = (X + 1) % p, q = (Y * p + X) * 2, r = (Y * p + X1) * 2, s = (Y1 * p + X) * 2, t = (Y1 * p + X1) * 2;
					var A = g[q] * u + g[q + 1] * v, B = g[r] * (u - 1) + g[r + 1] * v, C = g[s] * u + g[s + 1] * (v - 1), D = g[t] * (u - 1) + g[t + 1] * (v - 1); A += (B - A) * uu; C += (D - C) * uu; out[y * n + x] += (A + (C - A) * vv) * amp; } }
			tot += amp; amp *= 0.52;
		}
		for (i = 0; i < out.length; i++) out[i] = clamp(0.5 + out[i] / tot * 1.25, 0, 1); return out;
	}
	function dataTex(n, d) { var t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
	function noiseTex() {
		var n = 256, a = tileNoise(n, 4, 5, 1), b = tileNoise(n, 8, 5, 2), c = tileNoise(n, 32, 3, 3), e = tileNoise(n, 5, 6, 4), d = new Uint8Array(n * n * 4);
		for (var i = 0; i < n * n; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = e[i] * 255; } return dataTex(n, d);
	}
	function waveTex() {
		var n = 256, h = tileNoise(n, 10, 4, 9), d = new Uint8Array(n * n * 4);
		for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var i = y * n + x, dx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]; d[i * 4] = clamp(128 + dx * 900, 0, 255); d[i * 4 + 1] = clamp(128 + dy * 900, 0, 255); d[i * 4 + 2] = h[i] * 255; d[i * 4 + 3] = 255; } return dataTex(n, d);
	}
	/* a clump of leaves (white, tinted by the plant) on a clear ground */
	function leafTex(kind) {
		var c = document.createElement("canvas"); c.width = c.height = 128; var g = c.getContext("2d"), r = cellRng(3, 5, kind === "needle" ? 9 : 2);
		for (var i = 0; i < (kind === "needle" ? 150 : 62); i++) {
			var a = r() * 6.283, d = Math.sqrt(r()) * 47, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, l = 150 + 105 * r() | 0; g.save(); g.translate(x, y); g.rotate(kind === "needle" ? a + (r() - 0.5) : r() * 6.283); g.fillStyle = "rgb(" + l + "," + l + "," + l + ")"; g.beginPath();
			if (kind === "needle") g.ellipse(0, 0, 13, 1.7, 0, 0, 7); else g.ellipse(0, 0, 11 + 4 * r(), 6 + 2 * r(), 0, 0, 7); g.fill(); g.restore();
		}
		var im = g.getImageData(0, 0, 128, 128), D = im.data; for (i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = D[i + 1] = D[i + 2] = 200; }
		var t = new T.DataTexture(new Uint8Array(D.buffer), 128, 128, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
	}

	/* ---- what all shaders share ---- */
	K.GLSL = [
		"uniform vec3 uSun,uSunCol,uTop,uHor,uGlow,uAmbS,uAmbG,uEye;uniform float uTime,uFog,uCover,uNight,uMist,uWindS;uniform sampler2D uNz;uniform vec2 uWind;",
		"vec3 skyBase(vec3 d){float y=clamp(d.y,0.,1.);vec3 c=mix(uHor,uTop,1.-exp(-y*3.6));float s=max(dot(d,uSun),0.);float l=1.-smoothstep(0.,.55,y);c+=uGlow*(pow(s,5.)*.45*l+pow(s,40.)*.4+pow(s,400.)*.9*(1.-uNight));return mix(c,uHor*1.02,uMist*(1.-smoothstep(0.,.5,y))*.7);}",
		"float cloudShade(vec2 p){float n=texture2D(uNz,p/3600.+uWind*uTime*.00022).r*.65+texture2D(uNz,p/1300.-uWind*uTime*.0003).g*.35;return 1.-smoothstep(.62-uCover*.34,.80-uCover*.3,n)*.62;}",
		"vec3 haze(vec3 c,vec3 w){vec3 v=w-uEye;float d=length(v);v/=d;float hf=uMist*.8+(1.-uMist*.8)*exp(-max(0.,(w.y+uEye.y)*.5)*.0016);float f=1.-exp(-pow(d*uFog*(.35+.65*hf),1.15));return mix(c,skyBase(normalize(vec3(v.x,max(v.y,.015),v.z))),f);}",
		"vec3 grade(vec3 c){float l=dot(c,vec3(.2126,.7152,.0722));return max(vec3(0.),mix(vec3(l),c,.83-.22*uNight));}",
		"vec3 lit(vec3 a,vec3 n,float sh){float l=max(dot(n,uSun),0.);return a*(uSunCol*l*sh+mix(uAmbG,uAmbS,n.y*.5+.5));}"
	].join("\n");
	K.END = "\ngl_FragColor.rgb=grade(gl_FragColor.rgb);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>";

	/* time of day: [hour, zenith, horizon, glow round the sun, sun light, light from the sky, light from the ground, brightness of the sun, night] */
	var DAY = [
		[0, "#0a1430", "#1a2c52", "#22355c", "#9db8ff", "#374a7a", "#16213a", 1.05, 1], [4.6, "#0c1838", "#22365f", "#2c3f68", "#9db8ff", "#3a4c7c", "#18233c", 1.0, 1],
		[5.7, "#28457f", "#c98f8f", "#ff9a62", "#ff9d6b", "#6a76a8", "#3a3340", 0.7, 0.35], [6.6, "#3f73b8", "#f2c4a0", "#ffb061", "#ffb27a", "#90a5cc", "#55504a", 1.9, 0], [8.5, "#3478cf", "#c3dbee", "#ffe0ae", "#ffe6c0", "#a3c0e6", "#666a55", 2.8, 0],
		[12, "#2a6cc8", "#b5d5ef", "#fff0cc", "#fff4e0", "#a9c8ee", "#6a7058", 3.1, 0], [15.5, "#2f70c6", "#c2d8ea", "#ffe3b0", "#ffeccb", "#a6c2e6", "#6b6a55", 2.9, 0], [17.6, "#3f73b4", "#f0cfa0", "#ffb45a", "#ffcf90", "#b4bcd6", "#7a6c58", 2.7, 0],
		[18.7, "#3c5f9e", "#f5a978", "#ff8a3a", "#ffae70", "#a9a8cc", "#75606a", 2.1, 0.02], [19.5, "#243d78", "#c97a80", "#ff6d4a", "#f09a80", "#7f86b8", "#4c4558", 0.8, 0.35], [20.6, "#101d44", "#33406c", "#40486e", "#9db8ff", "#3f5080", "#1a2540", 0.9, 0.9], [24, "#0a1430", "#1a2c52", "#22355c", "#9db8ff", "#374a7a", "#16213a", 1.05, 1]
	];
	K.sunAt = function (h, az0, az1) {
		var day = h > 5.6 && h < 19.7, u = day ? (h - 5.6) / 14.1 : (((h + 24 - 19.7) % 24) / 9.9), el = day ? Math.max(0.035, Math.sin(u * Math.PI) * 1.02) : 0.25 + Math.sin(u * Math.PI) * 0.5, az = day ? az0 + (az1 - az0) * u : 0.9 - 1.2 * u;
		return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el), day: day };
	};
	/* o = {hour, cover 0..1, mist 0..1, far: metres you can see, az: [sunrise, sunset] measured from +z} */
	K.setSky = function (o) {
		var h = ((o.hour % 24) + 24) % 24, i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] <= h) i++;
		var a = DAY[i], b = DAY[i + 1], f = (h - a[0]) / (b[0] - a[0]), U = K.U, c = K._c || (K._c = new T.Color()), az = o.az || [-0.95, 0.42];
		function col(u, k, m) { u.value.set(a[k]).lerp(c.set(b[k]), f).multiplyScalar(m || 1); }
		var cov = o.cover || 0, mi = o.mist || 0, dim = 1 - 0.72 * smooth(0.45, 1, cov) - 0.2 * mi, br = a[7] + (b[7] - a[7]) * f, night = a[8] + (b[8] - a[8]) * f;
		col(U.uTop, 1); col(U.uHor, 2); col(U.uGlow, 3, dim); col(U.uSunCol, 4, br * dim); col(U.uAmbS, 5, 1.05); col(U.uAmbG, 6, 1);
		var g = (U.uHor.value.r + U.uHor.value.g + U.uHor.value.b) / 3, gr = 0.75 * smooth(0.4, 1, cov) + 0.35 * mi; c.setRGB(g * 0.92, g * 0.97, g * 1.04); U.uTop.value.lerp(c, gr * 0.85); U.uHor.value.lerp(c, gr * 0.6);
		var s = K.sunAt(h, az[0], az[1]); U.uSun.value.set(s.x, s.y, s.z).normalize(); U.uCover.value = cov; U.uMist.value = mi; U.uNight.value = night; U.uFog.value = 1 / ((o.far || 5200) * Math.exp(-5.2 * mi) * (1 - 0.35 * smooth(0.5, 1, cov))); K.sky = { sun: s, night: night, dim: dim, light: br * dim };
	};

	K.init = function (three) {
		T = K.T = three; if (K.U) return K;
		K.U = { uSun: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color() }, uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uGlow: { value: new T.Color() }, uAmbS: { value: new T.Color() }, uAmbG: { value: new T.Color() }, uEye: { value: new T.Vector3() }, uTime: { value: 0 }, uFog: { value: 0.0002 }, uCover: { value: 0.3 }, uNight: { value: 0 }, uMist: { value: 0 }, uWindS: { value: 1 }, uWind: { value: new T.Vector2(0.8, 0.6) }, uNz: { value: noiseTex() } };
		K.waves = { value: waveTex() }; K.leaf = { value: leafTex("leaf") }; K.needle = { value: leafTex("needle") }; return K;
	};
	K.mat = function (o) {
		var u = {}, k; for (k in K.U) u[k] = K.U[k]; for (k in (o.uniforms || {})) u[k] = o.uniforms[k];
		return new T.ShaderMaterial({ uniforms: u, vertexShader: K.GLSL + "\n" + o.vs, fragmentShader: K.GLSL + "\n" + o.fs, side: o.side || T.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite !== false, blending: o.add ? T.AdditiveBlending : T.NormalBlending });
	};

	/* ---- sky, sea ---- */
	K.skyDome = function (o) {
		o = o || {};
		var m = new T.Mesh(new T.SphereGeometry(1, 40, 24), K.mat({ side: T.BackSide, depthWrite: false, uniforms: { uAurora: K.aurora = { value: 0 }, uCloudQ: K.cloudQ = { value: 1 } },
			vs: "varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*100.,1.);gl_Position=p.xyww;}",
			fs: ["varying vec3 vD;uniform float uAurora,uCloudQ;float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
				"float dens(vec2 p){float a=texture2D(uNz,p*.055+uWind*uTime*.0006).r;float b=texture2D(uNz,p*.16+uWind*uTime*.0011).a;float c=texture2D(uNz,p*.47-uWind*uTime*.0009).g;return a*.55+b*.3+c*.15;}",
				"void main(){vec3 d=normalize(vD);vec3 c=skyBase(vec3(d.x,max(d.y,0.),d.z));float s=dot(d,uSun);",
				"if(uNight>.02&&d.y>0.){vec2 g=vec2(atan(d.x,d.z)*70.,asin(clamp(d.y,-1.,1.))*70.);g.x*=max(.25,cos(asin(clamp(d.y,-1.,1.))));vec2 id=floor(g),f=fract(g)-.5;float r=h21(id);if(r>.86){vec2 o=(vec2(h21(id+3.1),h21(id+7.7))-.5)*.6;float tw=.75+.25*sin(uTime*(1.+r*3.)+r*90.);c+=vec3(.85,.92,1.)*smoothstep(.09*(r-.6)*2.,0.,length(f-o))*tw*uNight*smoothstep(.02,.25,d.y)*(r-.8)*6.;}}",
				"if(uAurora>.01&&d.y>.03){float x=atan(d.x,d.z);for(int i=0;i<3;i++){float k=float(i);float w=texture2D(uNz,vec2(x*.21+k*.31+uTime*.0016,k*.37+uTime*.0011)).r;float y0=.13+k*.09+(w-.5)*.55;float rr=texture2D(uNz,vec2(x*1.9+uTime*.004,k*.2)).b;float a=smoothstep(y0-.015,y0+.02,d.y)*exp(-(d.y-y0)*(5.5-k))*(.35+.95*rr);c+=mix(vec3(.10,.95,.45),vec3(.45,.25,.95),smoothstep(0.,.35,d.y-y0))*a*uAurora*.34*uNight;}}",
				"float disc=uNight>.5?smoothstep(.99955,.9997,s):smoothstep(.99965,.99985,s);c+=(uNight>.5?vec3(1.4,1.45,1.5)*(.75+.5*texture2D(uNz,d.xy*9.).r):uSunCol*5.)*disc*(1.-uMist*.8);if(uNight>.5)c+=vec3(.25,.3,.42)*pow(max(s,0.),260.)*.5;",
				"if(d.y>.012){vec2 p=d.xz/(d.y+.11)*2.2+uEye.xz*.00035;float n=dens(p),e=.60-uCover*.36;float a=smoothstep(e,e+.17,n)*smoothstep(.012,.16,d.y);if(a>.003){float q=uCloudQ>.5?dens(p+uSun.xz*.35):n;float li=clamp(1.-(q-n)*3.2-(n-e)*1.1,.25,1.25);vec3 cc=uAmbS*1.0+uSunCol*.34*li+uGlow*pow(max(s,0.),8.)*.5*(1.-smoothstep(0.,.25,n-e));cc=mix(cc,c,.12+.55*(1.-smoothstep(.02,.22,d.y)));c=mix(c,cc,a*(.94-uMist*.3));}}",
				"gl_FragColor=vec4(c,1.);" + K.END + "}"].join("\n") }));
		m.frustumCulled = false; m.renderOrder = -10; return m;
	};
	K.water = function (o) {
		o = o || {}; var g = new T.PlaneGeometry(2, 2, 1, 1); g.rotateX(-Math.PI / 2);
		var geo = new T.CircleGeometry(1, 48); geo.rotateX(-Math.PI / 2);
		var m = new T.Mesh(geo, K.mat({ uniforms: { uWv: K.waves, uDeep: { value: new T.Color(o.deep || "#0b3d5c") }, uShal: { value: new T.Color(o.shallow || "#1f7f8c") }, uRough: { value: o.rough || 1 } },
			vs: "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
			fs: ["varying vec3 vW;uniform sampler2D uWv;uniform vec3 uDeep,uShal;uniform float uRough;void main(){vec3 v=normalize(vW-uEye);float d=distance(vW,uEye);vec2 p=vW.xz;",
				"vec2 n=(texture2D(uWv,p/19.+uWind*uTime*.02).rg-.5)*.55*exp(-d*.004)+(texture2D(uWv,p.yx/63.-uWind*uTime*.011).rg-.5)*.75*exp(-d*.0012)+(texture2D(uWv,p/310.+uWind.yx*uTime*.004).rg-.5)*.7;",
				"n*=uRough*.62;vec3 N=normalize(vec3(n.x,1.,n.y));float f=.02+.98*pow(1.-max(dot(-v,N),0.),5.);f=min(f,.86);vec3 r=reflect(v,N);r.y=abs(r.y)+.01;float sh=cloudShade(p);float big=texture2D(uNz,p/1700.+uTime*.0002).r;",
				"vec3 c=mix(uDeep,uShal,smoothstep(.35,.75,big)*.55+.1)*(uSunCol*.30*sh*max(uSun.y,.12)+uAmbS*.62);c=mix(c,skyBase(normalize(r)),f);float g=pow(max(dot(normalize(r),uSun),0.),240.);c+=uSunCol*g*3.2*sh+uSunCol*pow(max(dot(normalize(r),uSun),0.),24.)*.10*sh;",
				"float cap=smoothstep(.74,.86,texture2D(uWv,p/41.+uWind*uTime*.016).b*.6+texture2D(uNz,p/230.).g*.4)*exp(-d*.0009)*uRough;c=mix(c,(uSunCol*.3+uAmbS)*.9,cap*.45);",
				"gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") }));
		m.scale.set(16000, 1, 16000); m.frustumCulled = false; m.renderOrder = 5; return m;
	};

	/* ---- the ground: square tiles, small ones near you, big ones far away; each has a skirt that hides the seams ----
	   o = {mat, at(x, z, out) -> height, writes out.a and out.b for the shader, min: smallest tile, root: biggest, n: cells a side, split} */
	K.Ground = function (o) {
		var self = this, N = o.n || 32, M = N + 3, group = this.group = new T.Group(), tiles = {}, pool = [], h = new Float32Array(M * M), ax = new Float32Array(M * M), bx = new Float32Array(M * M), out = { a: 0, b: 0 }, queue = [], idx;
		var per = 4 * N, nv = (N + 1) * (N + 1) + per; this.o = o; this.count = 0;
		(function () { var a = [], x, z, w = N + 1; for (z = 0; z < N; z++) for (x = 0; x < N; x++) { var i = z * w + x; if ((x + z) & 1) a.push(i, i + w, i + 1, i + 1, i + w, i + w + 1); else a.push(i, i + w, i + w + 1, i, i + w + 1, i + 1); }
			var e = [], b = w * w; for (x = 0; x < N; x++) e.push(x); for (z = 0; z < N; z++) e.push(z * w + N); for (x = N; x > 0; x--) e.push(N * w + x); for (z = N; z > 0; z--) e.push(z * w); self.edge = e;
			for (i = 0; i < per; i++) { var p = e[i], q = e[(i + 1) % per], r = b + i, s = b + (i + 1) % per; a.push(p, q, r, q, s, r); } idx = new T.BufferAttribute(new Uint16Array(a), 1); })();
		function fresh() { var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute("ab", new T.BufferAttribute(new Float32Array(nv * 2), 2)); g.setIndex(idx); g.boundingSphere = new T.Sphere(); var m = new T.Mesh(g, o.mat); m.matrixAutoUpdate = false; return m; }
		function build(t) {
			var m = pool.pop() || fresh(), g = m.geometry, c = t.size / N, P = g.attributes.position.array, Q = g.attributes.normal.array, A = g.attributes.ab.array, i = 0, x, z, lo = 1e9, hi = -1e9;
			for (z = 0; z < M; z++) for (x = 0; x < M; x++) { h[i] = o.at(t.x + (x - 1) * c, t.z + (z - 1) * c, out); ax[i] = out.a; bx[i] = out.b; i++; }
			i = 0; for (z = 0; z <= N; z++) for (x = 0; x <= N; x++) { var k = (z + 1) * M + x + 1, y = h[k], nx = h[k - 1] - h[k + 1], nz = h[k - M] - h[k + M], ny = 2 * c, l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); P[i * 3] = t.x + x * c; P[i * 3 + 1] = y; P[i * 3 + 2] = t.z + z * c; Q[i * 3] = nx * l; Q[i * 3 + 1] = ny * l; Q[i * 3 + 2] = nz * l; A[i * 2] = ax[k]; A[i * 2 + 1] = bx[k]; if (y < lo) lo = y; if (y > hi) hi = y; i++; }
			var e = self.edge, drop = c * 1.1 + 0.3; for (var j = 0; j < per; j++, i++) { var p = e[j]; P[i * 3] = P[p * 3]; P[i * 3 + 1] = P[p * 3 + 1] - drop; P[i * 3 + 2] = P[p * 3 + 2]; Q[i * 3] = Q[p * 3]; Q[i * 3 + 1] = Q[p * 3 + 1]; Q[i * 3 + 2] = Q[p * 3 + 2]; A[i * 2] = A[p * 2]; A[i * 2 + 1] = A[p * 2 + 1]; }
			g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.ab.needsUpdate = true; g.boundingSphere.center.set(t.x + t.size / 2, (lo + hi) / 2, t.z + t.size / 2); g.boundingSphere.radius = Math.hypot(t.size * 0.71, (hi - lo) / 2 + drop);
			t.lo = lo; t.hi = hi; t.mesh = m; m.visible = false; group.add(m); self.count++;
		}
		function get(x, z, size) { var k = size + ":" + x + ":" + z; return tiles[k] || (tiles[k] = { x: x, z: z, size: size, mesh: null, seen: 0, k: k }); }
		var stamp = 0, ex, ey, ez;
		function dist(t) { var dx = Math.max(t.x - ex, 0, ex - t.x - t.size), dz = Math.max(t.z - ez, 0, ez - t.z - t.size), dy = t.mesh ? Math.max(0, ey - t.hi) : 0; return Math.sqrt(dx * dx + dz * dz + dy * dy); }
		/* shows t or its four children; true when that ground is covered */
		function walk(t) {
			t.seen = stamp; var want = t.size > o.min && dist(t) < t.size * (o.split || 1.05);
			if (!t.mesh) queue.push(t);
			if (want) { var s = t.size / 2, c = [get(t.x, t.z, s), get(t.x + s, t.z, s), get(t.x, t.z + s, s), get(t.x + s, t.z + s, s)], ready = true, i; for (i = 0; i < 4; i++) { c[i].seen = stamp; if (!c[i].mesh) { ready = false; queue.push(c[i]); } } if (ready) { for (i = 0; i < 4; i++) walk(c[i]); return; } }
			if (t.mesh) t.mesh.visible = true;
		}
		/* ms = time it may take now */
		this.update = function (x, y, z, ms) {
			ex = x; ey = y; ez = z; var t0 = performance.now(), R = o.root, a, b, n = 0;
			do {
				stamp++; queue.length = 0; group.children.forEach(function (m) { m.visible = false; }); var X = Math.floor(x / R - 0.5) * R, Z = Math.floor(z / R - 0.5) * R;
				for (a = -1; a <= 2; a++) for (b = -1; b <= 2; b++) if (!o.keep || o.keep(X + a * R, Z + b * R, R)) walk(get(X + a * R, Z + b * R, R));
				if (!queue.length) break;
				queue.sort(function (p, q) { return (q.size - p.size) || (dist(p) - dist(q)); }); var i = 0; do { build(queue[i++]); n++; } while (i < queue.length && performance.now() - t0 < ms);
			} while (performance.now() - t0 < ms);
			if (stamp % 30 === 0 || n > 20) for (var k in tiles) { var t = tiles[k]; if (stamp - t.seen > 240) { if (t.mesh) { group.remove(t.mesh); pool.push(t.mesh); t.mesh = null; self.count--; } delete tiles[k]; } }
			return queue.length;
		};
		this.dispose = function () { for (var k in tiles) if (tiles[k].mesh) { group.remove(tiles[k].mesh); tiles[k].mesh.geometry.dispose(); } pool.forEach(function (m) { m.geometry.dispose(); }); tiles = {}; pool = []; };
	};

	/* ---- small things near you (grass, flowers): one draw per cell ----
	   o = {geo, mat, cell, radius, max: instances a cell, fill(x0, z0, cell, rnd, put(x, y, z, turn, size, r, g, b))} */
	K.Field = function (o) {
		var group = this.group = new T.Group(), cells = {}, pool = [], self = this, last = ""; this.o = o; this.radius = o.radius; this.part = 1;
		function fresh() { var g = new T.InstancedBufferGeometry(); g.setIndex(o.geo.index); for (var k in o.geo.attributes) g.setAttribute(k, o.geo.attributes[k]); g.setAttribute("iPos", new T.InstancedBufferAttribute(new Float32Array(o.max * 4), 4)); g.setAttribute("iTint", new T.InstancedBufferAttribute(new Float32Array(o.max * 4), 4)); g.boundingSphere = new T.Sphere(); var m = new T.Mesh(g, o.mat); m.matrixAutoUpdate = false; return m; }
		function build(c) {
			var m = pool.pop() || fresh(), g = m.geometry, P = g.attributes.iPos.array, Q = g.attributes.iTint.array, n = 0, lo = 1e9, hi = -1e9;
			o.fill(c.x * o.cell, c.z * o.cell, o.cell, cellRng(c.x, c.z, o.key || 5), function (x, y, z, turn, size, r, gg, b) { if (n >= o.max) return; P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = z; P[n * 4 + 3] = turn; Q[n * 4] = r; Q[n * 4 + 1] = gg; Q[n * 4 + 2] = b; Q[n * 4 + 3] = size; if (y < lo) lo = y; if (y > hi) hi = y; n++; });
			c.n = n; if (!n) { pool.push(m); c.mesh = null; c.done = true; return; } g.attributes.iPos.needsUpdate = g.attributes.iTint.needsUpdate = true; g.boundingSphere.center.set((c.x + 0.5) * o.cell, (lo + hi) / 2, (c.z + 0.5) * o.cell); g.boundingSphere.radius = o.cell * 0.72 + (hi - lo) / 2 + 1; c.mesh = m; c.done = true; group.add(m);
		}
		this.update = function (x, z, ms) {
			var C = o.cell, R = Math.ceil(self.radius / C), X = Math.floor(x / C), Z = Math.floor(z / C), t0 = performance.now(), list = [], i, j, k;
			for (k in cells) cells[k].keep = false;
			for (i = -R; i <= R; i++) for (j = -R; j <= R; j++) { var dx = (X + i + 0.5) * C - x, dz = (Z + j + 0.5) * C - z, d = Math.sqrt(dx * dx + dz * dz); if (d > self.radius + C * 0.7) continue; k = (X + i) + ":" + (Z + j); var c = cells[k] || (cells[k] = { x: X + i, z: Z + j, mesh: null, done: false }); c.keep = true; c.d = d; if (!c.done) list.push(c); }
			for (k in cells) { c = cells[k]; if (!c.keep) { if (c.mesh) { group.remove(c.mesh); pool.push(c.mesh); } delete cells[k]; } }
			var did = 0; if (list.length) { list.sort(function (a, b) { return a.d - b.d; }); while (did < list.length) { build(list[did++]); if (performance.now() - t0 > ms) break; } }
			for (k in cells) { c = cells[k]; if (c.mesh) c.mesh.geometry.instanceCount = Math.ceil(c.n * self.part * (1 - 0.62 * smooth(self.radius * 0.25, self.radius, c.d))); }
			if (o.mat.uniforms.uR) o.mat.uniforms.uR.value = self.radius; return list.length - did;
		};
		this.clear = function () { for (var k in cells) if (cells[k].mesh) { group.remove(cells[k].mesh); pool.push(cells[k].mesh); } cells = {}; };
		this.dispose = function () { this.clear(); pool.forEach(function (m) { m.geometry.dispose(); }); pool = []; };
	};

	/* ---- trees, rocks, houses: instanced, a detailed form near you and a light one far away ----
	   o = {cell, near, far, types: {name: {near: geo, far: geo, max, maxFar, reach}}, mat, fill(x0, z0, cell, rnd, put(type, x, y, z, turn, size, sy))} */
	K.Scatter = function (o) {
		var group = this.group = new T.Group(), cells = {}, S = {}, self = this, key = "", M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), s = new T.Vector3(); this.near = o.near; this.far = o.far; this.cells = cells;
		function mesh(g, n) { var m = new T.InstancedMesh(g, o.mat, n); m.frustumCulled = false; m.count = 0; group.add(m); return m; }
		for (var k in o.types) { var t = o.types[k]; S[k] = { n: mesh(t.near, t.max), f: t.far ? mesh(t.far, t.maxFar || t.max) : null }; }
		function build(c) { c.L = {}; o.fill(c.x * o.cell, c.z * o.cell, o.cell, cellRng(c.x, c.z, o.key || 11), function (type, x, y, z, turn, size, sy) { q.setFromAxisAngle(up, turn); M.compose(p.set(x, y, z), q, s.set(size, size * (sy || 1), size)); (c.L[type] || (c.L[type] = [])).push.apply(c.L[type], M.elements); }); c.done = true; }
		this.update = function (x, z, ms) {
			var C = o.cell, X = Math.floor(x / C), Z = Math.floor(z / C), R = Math.ceil(self.far / C), t0 = performance.now(), k, i, j, c, list = [], now = X + ":" + Z + ":" + self.near + ":" + self.far;
			if (now !== key) { for (k in cells) cells[k].keep = false; for (i = -R; i <= R; i++) for (j = -R; j <= R; j++) { if (Math.hypot(i, j) * C > self.far + C) continue; k = (X + i) + ":" + (Z + j); c = cells[k] || (cells[k] = { x: X + i, z: Z + j, done: false }); c.keep = true; c.d = Math.hypot((X + i + 0.5) * C - x, (Z + j + 0.5) * C - z); } for (k in cells) if (!cells[k].keep) delete cells[k]; key = now; self.dirty = true; }
			for (k in cells) if (!cells[k].done) list.push(cells[k]);
			if (list.length) { list.sort(function (a, b) { return a.d - b.d; }); for (i = 0; i < list.length; i++) { build(list[i]); if (performance.now() - t0 > ms) { i++; break; } } self.left = list.length - i; self.wait = (self.wait || 0) + 1; if (!self.left || self.wait > 20) { self.dirty = true; self.wait = 0; } }
			if (!self.dirty) return self.left || 0; self.dirty = false;
			var cnt = {}, ty; for (ty in S) cnt[ty] = [0, 0];
			var order = []; for (k in cells) if (cells[k].done) order.push(cells[k]); order.sort(function (a, b) { return a.d - b.d; });
			order.forEach(function (c) { for (var ty in c.L) { var st = S[ty], t = o.types[ty], a = c.L[ty], nr = c.d < self.near || !st.f, m = nr ? st.n : st.f, w = nr ? 0 : 1, n = cnt[ty][w], room = m.instanceMatrix.count - n, add = Math.min(room, a.length / 16); if (add <= 0 || (t.reach && c.d > t.reach)) continue; m.instanceMatrix.array.set(add * 16 === a.length ? a : a.slice(0, add * 16), n * 16); cnt[ty][w] += add; } });
			for (ty in S) { S[ty].n.count = cnt[ty][0]; S[ty].n.instanceMatrix.needsUpdate = true; if (S[ty].f) { S[ty].f.count = cnt[ty][1]; S[ty].f.instanceMatrix.needsUpdate = true; } }
			return self.left || 0;
		};
		this.dispose = function () { group.children.slice().forEach(function (m) { group.remove(m); m.dispose(); }); };
	};

	/* ---- building shapes: a bag of triangles with colour, leaf picture (uv.x >= 0) and how much the wind moves them ---- */
	K.Bag = function () { this.p = []; this.n = []; this.c = []; this.u = []; };
	K.Bag.prototype.add = function (geo, o) {
		o = o || {}; var g = geo.index ? geo.toNonIndexed() : geo, m = o.m, P = g.attributes.position, c = new T.Color(o.color || "#fff"), c2 = o.color2 ? new T.Color(o.color2) : c, v = new T.Vector3(), i; if (m) { g = g.clone(); g.applyMatrix4(m); P = g.attributes.position; } if (o.flat || !g.attributes.normal) g.computeVertexNormals(); var N = g.attributes.normal, lo = 1e9, hi = -1e9; for (i = 0; i < P.count; i++) { lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)); }
		for (i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); var f = (v.y - lo) / Math.max(1e-6, hi - lo); this.p.push(v.x, v.y, v.z); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(c.r + (c2.r - c.r) * f, c.g + (c2.g - c.g) * f, c.b + (c2.b - c.b) * f, o.sway || 0); this.u.push(-1, o.glow || 0); } return this;
	};
	/* a card with a leaf clump at (x, y, z), light as if it sat on a ball around (cx, cy, cz) */
	K.Bag.prototype.leaf = function (x, y, z, size, cx, cy, cz, color, r, dark, sway, kind) {
		var n = new T.Vector3(x - cx, y - cy, z - cz).normalize(), a = new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f = n.clone().multiplyScalar(0.55).add(a).normalize(), s = new T.Vector3().crossVectors(f, new T.Vector3(0.1, 1, 0.2)).normalize().multiplyScalar(size), t = new T.Vector3().crossVectors(s, f).normalize().multiplyScalar(size), c = new T.Color(color).multiplyScalar(dark), q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], k = kind ? 2 : 0; n.y += 0.25; n.normalize();
		for (var i = 0; i < 6; i++) { var e = q[i]; this.p.push(x + s.x * e[0] + t.x * e[1], y + s.y * e[0] + t.y * e[1], z + s.z * e[0] + t.z * e[1]); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b, sway); this.u.push(k + (e[0] * 0.5 + 0.5) * 0.999, e[1] * 0.5 + 0.5); }
	};
	K.Bag.prototype.done = function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3)); g.setAttribute("tint", new T.Float32BufferAttribute(this.c, 4)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2)); return g; };
	/* the material of all of them. uv.x: < 0 solid (uv.y > 0 = a light at night), 0..1 leaves, 2..3 needles */
	K.plantMat = function (o) {
		o = o || {}; return K.mat({ side: T.DoubleSide, uniforms: { uLeaf: K.leaf, uNeedle: K.needle, uVary: { value: o.vary === undefined ? 1 : o.vary }, uReach: { value: o.reach || 1e6 } },
			vs: ["attribute vec4 tint;varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;uniform float uVary,uReach;void main(){vC=tint;vU=uv;",
				"#ifdef USE_INSTANCING\nmat4 M=modelMatrix*instanceMatrix;\n#else\nmat4 M=modelMatrix;\n#endif",
				"vec3 b=M[3].xyz;vec4 w=M*vec4(position,1.);vN=normalize(mat3(M)*normal);float h=fract(sin(dot(b.xz,vec2(12.98,78.23)))*43758.5);vec3 k=vec3(1.+(h-.5)*.34,1.+(fract(h*7.)-.5)*.2,1.+(fract(h*13.)-.5)*.3);vC.rgb*=mix(vec3(1.),k,uVary*step(0.,uv.x));",
				"float g=texture2D(uNz,w.xz/90.-uWind*uTime*.035).r;w.xz+=uWind*tint.a*uWindS*((g-.4)*1.5+.35*sin(uTime*2.1+b.x+position.y*1.4+position.x*3.));vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}"].join("\n"),
			fs: ["varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;uniform sampler2D uLeaf,uNeedle;void main(){vec3 a=vC.rgb;vec3 n=normalize(vN);float tr=0.;",
				"if(vU.x>=0.){vec4 t=vU.x>1.5?texture2D(uNeedle,vec2(vU.x-2.,vU.y)):texture2D(uLeaf,vU);if(t.a<.42)discard;a*=t.r*1.15;tr=1.;}else if(!gl_FrontFacing)n=-n;",
				"float sh=cloudShade(vW.xz);float l=dot(n,uSun);l=mix(max(l,0.),max(l*.6+.4,0.),tr);vec3 c=a*(uSunCol*l*sh+mix(uAmbG,uAmbS,n.y*.5+.5));if(tr>.5){vec3 v=normalize(vW-uEye);c+=a*uSunCol*pow(max(dot(v,uSun),0.),6.)*.5*sh;}",
				"if(vU.x<0.&&vU.y>0.)c+=vec3(1.,.72,.36)*vU.y*(uNight*1.3+uMist*.1);gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") });
	};

	/* ---- trees and rain, for every page ---- */
	var M = K.M = function (x, y, z, sx, sy, sz, rx, ry, rz) { return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz)); };
	var tree = K.tree = function (o) {   // o = {h, trunk colour, balls: [[x, y, z, r]], colours, cards, size}
			var b = new K.Bag(), r = K.cellRng(o.h * 10 | 0, o.cards, 3); b.add(new T.CylinderGeometry(o.tr * 0.6, o.tr, o.h, 6, 1, true), { m: M(0, o.h / 2, 0, 1), color: o.trunk, color2: o.trunk2 || o.trunk });
			var tot = 0; o.balls.forEach(function (q) { tot += q[3] * q[3]; });
			o.balls.forEach(function (q) { var n = Math.max(3, Math.round(o.cards * q[3] * q[3] / tot)); for (var i = 0; i < n; i++) { var y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + q[0] * 9, s = Math.sqrt(1 - y * y), k = q[3] * (0.72 + 0.28 * r()), Y = q[4] || 1; b.leaf(q[0] + Math.cos(a) * s * k, q[1] + y * k * Y, q[2] + Math.sin(a) * s * k, o.size * (0.85 + 0.4 * r()), q[0], q[1] - q[3] * 0.25, q[2], o.colors[Math.floor(r() * o.colors.length)], r, 0.5 + 0.55 * (y * 0.5 + 0.5) + 0.15 * r(), o.sway || 0.12); } });
			return b.done();
		};
	K.both = function (o, few) { var f = {}; for (var k in o) f[k] = o[k]; f.cards = few || 13; f.size = o.size * (o.balls.length > 2 ? 2.0 : 2.1); f.balls = o.balls.length > 3 ? o.balls.slice(0, 3) : o.balls; return { near: tree(o), far: tree(f) }; };
	K.pine = function (near) { var b = new K.Bag(), r = K.cellRng(7, near ? 1 : 2, 3), H = 9.5; b.add(new T.CylinderGeometry(0.06, 0.2, H * 0.95, 6, 1, true), { m: M(0, H * 0.47, 0, 1), color: "#4a3a2a", color2: "#3c3026" }); var lv = near ? 11 : 5; for (var i = 0; i < lv; i++) { var f = i / (lv - 1), y = 1.3 + f * (H - 1.5), rad = 1.9 * (1 - f * 0.93) + 0.1, n = near ? Math.max(3, Math.round(9 - 6 * f)) : 3; for (var j = 0; j < n; j++) { var a = j / n * 6.283 + i * 1.3 + r() * 0.5, k = rad * (0.55 + 0.1 * r()); b.leaf(Math.cos(a) * k, y - rad * 0.18, Math.sin(a) * k, rad * (near ? 0.56 : 0.95) + 0.12, 0, y - 0.6, 0, ["#2f5230", "#294a2e", "#3b5f36"][j % 3], r, 0.55 + 0.6 * f * 0.8 + 0.2 * r(), 0.07, 1); } } return b.done(); };
	K.rain = function (nearest) { var n = 1500, p = new Float32Array(n * 6), i; for (i = 0; i < n; i++) { var a = K.hash(i * 5), b = K.hash(i * 5 + 1), c = K.hash(i * 5 + 2); p.set([a, b, c, a, b + 10, c], i * 6); } var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); var m = new T.LineSegments(g, K.mat({ transparent: true, depthWrite: false, uniforms: { uNr: { value: nearest || 0.3 } }, vs: "uniform float uNr;varying float vA;void main(){float e=step(5.,position.y);vec3 B=vec3(18.,12.,18.);vec3 q=vec3(position.x,position.y-e*10.,position.z)*B;q.y-=uTime*8.5;q.xz+=uWind*uTime*1.2;q=mod(q-uEye+B*.5,B)-B*.5+uEye;q.y+=e*.42;q.xz-=uWind*e*.06;vec4 v=viewMatrix*vec4(q,1.);vA=smoothstep(uNr,uNr+1.2,-v.z)*(1.-e*.6);gl_Position=projectionMatrix*v;}", fs: "varying float vA;void main(){gl_FragColor=vec4(uAmbS*1.2+uSunCol*.1,vA*.32);" + K.END + "}" })); m.frustumCulled = false; m.visible = false; m.renderOrder = 21; return m; };

	/* ---- sound: loops of noise and soft tones, all made here ---- */
	K.Sound = function () {
		var AC = null, nb, brown, master, L = {}, self = this; this.on = false; this.vol = 0.8;
		this.start = function () {
			try {
				if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return false; AC = self.ac = new C(); var n = AC.sampleRate * 4, i, b = 0; nb = AC.createBuffer(1, n, AC.sampleRate); brown = AC.createBuffer(1, n, AC.sampleRate); var d = nb.getChannelData(0), e = brown.getChannelData(0); for (i = 0; i < n; i++) { d[i] = Math.random() * 2 - 1; b = (b + 0.02 * d[i]) / 1.02; e[i] = b * 3.5; } for (i = 0; i < 2000; i++) { var f = i / 2000; e[n - 2000 + i] = e[n - 2000 + i] * (1 - f) + e[i] * f; }
					master = self.master = AC.createGain(); master.gain.value = 0; var cp = AC.createDynamicsCompressor(); master.connect(cp); cp.connect(AC.destination); }
				if (AC.state === "suspended") AC.resume(); self.on = true; self.volume(self.vol); return true;
			} catch (e2) { return false; }
		};
		this.volume = function (v) { self.vol = v; if (AC) master.gain.setTargetAtTime(self.on ? v : 0, AC.currentTime, 0.25); };
		this.stop = function () { self.on = false; if (AC) { master.gain.setTargetAtTime(0, AC.currentTime, 0.15); setTimeout(function () { if (!self.on && AC) AC.suspend(); }, 700); } };
		/* a lasting noise: name, volume, filter frequency; the filter kind and width are fixed at the first call */
		this.loop = function (name, vol, freq, type, q, src, slow) {
			if (!AC || !self.on) return; var l = L[name];
			if (!l) { l = L[name] = { n: AC.createBufferSource(), f: AC.createBiquadFilter(), g: AC.createGain() }; l.n.buffer = src === "brown" ? brown : nb; l.n.loop = true; l.f.type = type || "bandpass"; l.f.Q.value = q || 0.7; l.g.gain.value = 0; l.n.connect(l.f); l.f.connect(l.g); l.g.connect(master); l.n.start(0, Math.random() * 3); }
			l.g.gain.setTargetAtTime(vol, AC.currentTime, slow || 0.12); l.f.frequency.setTargetAtTime(freq, AC.currentTime, slow || 0.12);
		};
		this.hum = function (name, vol, freq, type, cut) {
			if (!AC || !self.on) return; var l = L[name];
			if (!l) { l = L[name] = { o: AC.createOscillator(), f: AC.createBiquadFilter(), g: AC.createGain() }; l.o.type = type || "sine"; l.f.type = "lowpass"; l.f.frequency.value = cut || 900; l.g.gain.value = 0; l.o.connect(l.f); l.f.connect(l.g); l.g.connect(master); l.o.start(); }
			l.g.gain.setTargetAtTime(vol, AC.currentTime, 0.08); l.o.frequency.setTargetAtTime(freq, AC.currentTime, 0.06);
		};
		this.tone = function (f0, f1, dur, vol, type, when, att) { if (!AC || !self.on) return; var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03); };
		this.puff = function (freq, q, dur, vol, when, type) { if (!AC || !self.on) return; var t = AC.currentTime + (when || 0), n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; f.type = type || "bandpass"; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(master); n.start(t, Math.random() * 3); n.stop(t + dur + 0.02); };
		this.now = function () { return AC ? AC.currentTime : 0; };
	};
})();
