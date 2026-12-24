/* MES Video Editor (apps only): turns MKV, WebM, TS and files with a sound format the editor can't read into an MP4, with mediabunny (MPL-2.0) and
   the system's own decoders and encoders. The picture is copied as it is when an MP4 can hold it. The result goes to a file of the app's own
   storage while it is made, so a long video never has to fit in memory. Takes the place of ffmpeg on the web page (its core is GPL). */
(function () {
	"use strict";
	function lib() { return window.Mediabunny ? Promise.resolve() : import("/vendor/mediabunny.min.mjs").then(function (m) { window.Mediabunny = m; }); }
	function no(why) { return new Error(why + " mes.fm/convert-video can turn it into an MP4."); }
	window.MESConvertApp = async function (file, opts) {
		opts = opts || {}; await lib(); var M = window.Mediabunny, input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS }), fmt;
		try { fmt = await input.getFormat(); } catch (e) { throw no("This kind of file can't be read here."); }
		var v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
		if (!v) throw new Error("There is no picture in this file.");
		if (!(await v.canDecode())) throw no("The picture of this file (" + (await v.getCodec() || "an unknown format") + ") can't be decoded on this device.");
		var root = await navigator.storage.getDirectory(), name = "conv-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + ".mp4", h = await root.getFileHandle(name, { create: true }), w = await h.createWritable();
		var out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: false }), target: new M.StreamTarget(w, { chunked: true }) }), okA = !a || await a.canDecode(), vc = await v.getCodec();
		try {
			var conv = await M.Conversion.init({ input: input, output: out,
				video: function (t) { return t.id !== v.id ? { discard: true } : /^(avc|hevc|vp9|av1)$/.test(vc) ? {} : { codec: "avc", bitrate: M.QUALITY_VERY_HIGH, keyFrameInterval: 2 }; },
				audio: function (t) { return !a || t.id !== a.id || !okA ? { discard: true } : { codec: "aac", bitrate: 192000 }; } });
			if (!conv.isValid) throw no("This file can't be turned into an MP4 on this device.");
			conv.onProgress = function (p) { if (opts.onProgress) opts.onProgress(Math.min(0.99, p)); if (opts.cancelled && opts.cancelled()) conv.cancel(); };
			await conv.execute();
		} catch (e) { try { await w.abort(); } catch (x) { /* closed already */ } root.removeEntry(name).catch(function () { }); throw e; }
		var f = await h.getFile();
		return { blob: f, size: f.size, opfs: name, engine: "mediabunny", note: (/^(avc|hevc|vp9|av1)$/.test(vc) ? "(picture copied as it is)" : "(picture encoded again from " + vc.toUpperCase() + ")") + (a && !okA ? " (its sound can't be read here and was left out)" : "") };
	};
	/* files of earlier runs that no project uses any more */
	window.MESConvertApp.clean = async function (used) {
		try { var root = await navigator.storage.getDirectory(); for await (var n of root.keys()) if (/^(conv|in)-/.test(n) && used.indexOf(n) < 0) await root.removeEntry(n); } catch (e) { /* nothing there */ }
	};
	window.MESConvertApp.file = async function (n) { return (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile(); };
})();
