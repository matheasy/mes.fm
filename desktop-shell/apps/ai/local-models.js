/* MES AI for the computer: which models run here, and what page scripts of mes.fm/ai expect to find (no account, an installation number instead: the same as in the phone app).
   Loaded before the page's own script; the page then sees these models instead of its three small ones. */
(function () {
	"use strict";
	var A0 = null, mem = MESDeskBridge.mem || 8, ctx = mem >= 30 ? 16384 : mem >= 12 ? 8192 : 4096;
	var caps = ctx > 4096 ? { short: 500, medium: 1200, long: 2600 } : { short: 400, medium: 900, long: 1500 };
	/* vram: what WebLLM asks for; min: memory of the computer in GB below which it is not offered */
	var M = {
		fast: { hf: "Qwen3.5-2B", lib: "Qwen3.5-2B", name: "Qwen3.5 2B", mb: 1060, vram: 2245, vram32: 2900, tag: "Fast", blurb: "Quick answers, short texts, many languages. For any recent computer.", min: 7 },
		good: { hf: "Qwen3.5-4B", lib: "Qwen3.5-4B", name: "Qwen3.5 4B", mb: 2370, vram: 3868, vram32: 4900, tag: "Balanced", blurb: "Clearer thinking and better writing. Good with files.", min: 12 },
		best: { hf: "Qwen3.5-9B", lib: "Qwen3.5-9B", name: "Qwen3.5 9B", mb: 5040, vram: 6433, vram32: 8200, tag: "Strongest", blurb: "The best answers here. For a strong graphics card or a newer Mac with 16 GB or more.", min: 16 },
		code: { hf: "Qwen2.5-Coder-7B-Instruct", lib: "Qwen2-7B-Instruct", name: "Qwen2.5 Coder 7B", mb: 4290, vram: 5107, vram32: 5900, tag: "Code", blurb: "Made for programming: writes, explains and fixes code.", min: 16 }
	}, keys = ["best", "good", "fast", "code"];
	function fits(k) { return mem >= M[k].min; }
	function id(k, f32) { return M[k].hf + (f32 ? "-q4f32_1-MLC" : "-q4f16_1-MLC"); }
	function best() { return mem >= 15 ? "good" : "fast"; }   /* what is suggested: the middle one unless memory is short */
	/* the engine of a model (.wasm) is packed in; WebLLM looks for it in its own cache under its address on the web, so it is put there */
	function engine(mid) {
		var k = keys.filter(function (x) { return id(x) === mid || id(x, true) === mid; })[0]; if (!k) return Promise.resolve();
		var n = M[k].lib + (/f32/.test(mid) ? "-q4f32_1" : "-q4f16_1") + "_cs1k-webgpu.wasm", url = "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/" + n;
		return caches.open("webllm/wasm").then(function (c) { return c.match(url).then(function (hit) { return hit || fetch("/vendor/engines/" + n).then(function (r) { if (!r.ok) throw new Error("The engine of this model is missing."); return r.arrayBuffer(); }).then(function (b) { return c.put(url, new Response(b, { headers: { "Content-Type": "application/wasm" } })); }); }); });
	}
	window.MESAIModels = { M: M, keys: keys, fits: fits, id: id, best: best, engine: engine, mem: mem, ctx: ctx };
	window.MES_AI_APP = true;
	Object.defineProperty(window, "MESAI", { configurable: true, get: function () { return A0; }, set: function (A) {
		A0 = A; Object.keys(A.MODELS).forEach(function (k) { if (A.MODELS[k].prov === "local") delete A.MODELS[k]; });
		keys.forEach(function (k) { var m = M[k]; A.MODELS[k] = { prov: "local", id: id(k), id32: id(k, true), name: m.name, blurb: m.blurb, mb: m.mb, vram: m.vram, vram32: m.vram32, inUsd: 0, outUsd: 0, caps: caps, text: true }; });
		A.LOCAL.ctx = ctx; A.DEFAULT_MODEL = best(); var K = "mes-ai:v1", s = {}; try { s = JSON.parse(localStorage.getItem(K) || "{}") || {}; } catch (e) { /* first start */ }
		var check = A.localCheck; A.localCheck = function (k, env) { return M[k] && !fits(k) ? { ok: false, why: "lowmem" } : check(k, Object.assign({}, env, { mem: null })); };
		if (!A.MODELS[s.model] || (!A.isLocal(s.model) && !A.MODELS[s.model].free)) s.model = best(); s.imod = A.FREE.picModel; s.tab = "chat"; s.auto = false; try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) { /* full */ }
	} });
	/* no account: this installation is the "user" */
	var DK = "mes-ai:dev", dev = localStorage.getItem(DK) || ""; if (!/^[0-9a-f]{32}$/.test(dev)) { dev = [].map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); localStorage.setItem(DK, dev); }
	var ME = { name: "computer" }; window.MESHive = { user: function () { return ME; }, avatar: function () { return ""; }, peakd: function () { return "#"; }, onChange: function () { }, keychain: function () { return Promise.resolve(null); }, login: function () { return Promise.resolve(ME); }, logout: function () { }, accounts: function () { return []; }, helpHtml: function () { return ""; } };
	var f0 = window.fetch.bind(window);
	window.fetch = function (u, o) {
		if (typeof u === "string" && /^https:\/\/mes\.fm\/api\/ai\b/.test(u)) { u = u.replace(/([?&])acct=[^&]*/, "$1dev=" + dev); if (o && typeof o.body === "string") { var b = JSON.parse(o.body); if (b.op === "free" || b.op === "freepic") { delete b.acct; delete b.sig; delete b.day; b.dev = dev; o = Object.assign({}, o, { body: JSON.stringify(b) }); } } }
		return f0(u, o);
	};
})();
