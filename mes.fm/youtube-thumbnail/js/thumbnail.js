/* MES YouTube Thumbnail Grabber -- mes.fm/youtube-thumbnail
 *
 * Paste a video link, see its thumbnail + a direct link to it. YouTube is
 * handled entirely client-side (its thumbnail CDN is public, no API key or
 * CORS issue -- just build the URL from the video ID and probe which sizes
 * actually exist). 3Speak, Odysee, and Rumble each need a platform-specific
 * lookup that either requires a POST body, a User-Agent override, or simply
 * has no CORS header, so those route through this site's own /api/thumbnail
 * endpoint (see mes.fm/api/thumbnail.js), which does nothing but ask that
 * platform for its already-public thumbnail and hand it back -- nothing
 * pasted here is stored anywhere.
 *
 * BitChute is deliberately NOT routed through that lookup (see the header
 * comment in api/thumbnail.js): as of 2026-09-30 their video pages no longer
 * server-render per-video metadata at all, so every lookup would fail --
 * pasting a BitChute link gets its own explicit "not available right now"
 * message below instead of a wasted round trip.
 *
 * Substack (2026-12-05): any post link (name.substack.com/p/..., open.substack.com, substack.com/home/post/p-<id>, or a custom domain
 * with a /p/<slug> path) goes to /api/substack-thumb, which reads Substack's public post API and returns the post video's poster, the
 * posters of videos uploaded inside the post and the ids of YouTube videos embedded in it (their sizes are probed here like a pasted
 * YouTube link). Several videos show as groups: click a group's name to see it in the big preview.
 * Download: tries the picture straight from the browser; hosts with no CORS go through /api/image-fetch; failing that it opens the picture.
 */
(function () {
	"use strict";

	var $ = function (id) { return document.getElementById(id); };

	var urlInput = $("ytt-url");
	var fetchBtn = $("ytt-fetch");
	var errorEl = $("ytt-error");
	var resultEl = $("ytt-result");
	var imageEl = $("ytt-image");
	var titleEl = $("ytt-title");
	var platformEl = $("ytt-platform");
	var linksEl = $("ytt-links");
	var toastEl = $("ytt-toast");

	var YOUTUBE_RE = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;

	// maxresdefault/sddefault only exist if the uploader's source video was
	// itself high enough resolution -- hqdefault always exists for a real
	// video. Checked in this order, first one found wins.
	var YT_SIZES = [
		{ key: "maxresdefault", label: "Max (1280×720)" },
		{ key: "sddefault", label: "SD (640×480)" },
		{ key: "hqdefault", label: "HQ (480×360)" },
		{ key: "mqdefault", label: "MQ (320×180)" },
		{ key: "default", label: "Default (120×90)" }
	];

	var PLATFORM_LABELS = { "3speak": "3Speak", odysee: "Odysee", rumble: "Rumble" };

	var toastTimer = null;
	function toast(msg) {
		toastEl.textContent = msg;
		toastEl.classList.add("ytt__toast--show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { toastEl.classList.remove("ytt__toast--show"); }, 1800);
	}

	function copyText(text) {
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(text).then(
				function () { toast("Link copied"); },
				function () { toast("Couldn't copy — copy it manually"); }
			);
		} else {
			toast("Copy isn't supported in this browser");
		}
	}

	function showError(msg) {
		errorEl.textContent = msg;
		errorEl.classList.remove("hide");
		resultEl.classList.add("hide");
	}

	function buildLinkRow(url, label) {
		var row = document.createElement("div");
		row.className = "ytt__link-row";
		var a = document.createElement("a");
		a.href = url;
		a.target = "_blank";
		a.rel = "noopener";
		a.textContent = label;
		var btn = document.createElement("button");
		btn.type = "button";
		btn.className = "ytt__btn ytt__btn--ghost";
		btn.textContent = "Copy link";
		btn.addEventListener("click", function () { copyText(url); });
		var dl = document.createElement("button");
		dl.type = "button";
		dl.className = "ytt__btn ytt__btn--ghost";
		dl.textContent = "Download";
		dl.addEventListener("click", function () { downloadImage(url, dl); });
		row.appendChild(a);
		row.appendChild(btn);
		row.appendChild(dl);
		return row;
	}

	function fileName(url, type) {
		var base = "thumbnail", m;
		if ((m = url.match(/i\.ytimg\.com\/vi\/([\w-]{11})\/(\w+)/))) base = "youtube-" + m[1] + "-" + m[2];
		else if ((m = decodeURIComponent(url).match(/video_upload\/post\/(\d+)\//))) base = "substack-" + m[1] + (/w_1200,h_630/.test(url) ? "-share" : "");
		var ext = /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : /gif/.test(type) ? "gif" : "jpg";
		return base + "." + ext;
	}
	function saveBlob(blob, url) {
		var a = document.createElement("a"), href = URL.createObjectURL(blob);
		a.href = href;
		a.download = fileName(url, blob.type);
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(function () { URL.revokeObjectURL(href); }, 4000);
	}
	function getBlob(src) {
		return fetch(src).then(function (r) {
			if (!r.ok) throw new Error("http " + r.status);
			return r.blob();
		}).then(function (b) {
			if (!/^image\//.test(b.type)) throw new Error("not a picture");
			return b;
		});
	}
	function downloadImage(url, btn) {
		var old = btn.textContent;
		btn.disabled = true;
		btn.textContent = "Saving…";
		getBlob(url)
			.catch(function () { return getBlob("/api/image-fetch?url=" + encodeURIComponent(url)); })
			.then(function (b) { saveBlob(b, url); toast("Picture saved"); })
			.catch(function () { window.open(url, "_blank", "noopener"); toast("Opened the picture: right-click it and choose Save image"); })
			.then(function () { btn.disabled = false; btn.textContent = old; });
	}

	// groups: [{label, sizes:[{label,url}]}] -- several videos (a Substack post): each gets a clickable name + thumbnail.
	function showGroups(opts) {
		showResult({ title: opts.title, platform: opts.platform, image: opts.groups[0].sizes[0].url, sizes: [], noMore: true });
		linksEl.innerHTML = "";
		var heads = [];
		opts.groups.forEach(function (g, i) {
			var head = document.createElement("button");
			head.type = "button";
			head.className = "ytt__group" + (i === 0 ? " ytt__group--on" : "");
			var im = document.createElement("img");
			im.src = g.sizes[g.sizes.length > 1 ? 1 : 0].url;
			im.alt = "";
			im.loading = "lazy";
			var sp = document.createElement("span");
			sp.textContent = g.label;
			head.appendChild(im);
			head.appendChild(sp);
			head.addEventListener("click", function () {
				heads.forEach(function (h) { h.classList.remove("ytt__group--on"); });
				head.classList.add("ytt__group--on");
				imageEl.src = g.sizes[0].url;
				imageEl.alt = g.label;
			});
			heads.push(head);
			linksEl.appendChild(head);
			g.sizes.forEach(function (s) { linksEl.appendChild(buildLinkRow(s.url, s.label)); });
		});
	}

	// opts: {title, platform, image, sizes: [{label, url}]} -- sizes is only
	// passed for YouTube (several real options); everything else gets a
	// single "Thumbnail link" row for its one resolution.
	function showResult(opts) {
		if (opts.title) {
			titleEl.textContent = opts.title;
			titleEl.classList.remove("hide");
		} else {
			titleEl.classList.add("hide");
		}
		platformEl.textContent = opts.platform;
		imageEl.src = opts.image;
		imageEl.alt = opts.title || "Video thumbnail";

		linksEl.innerHTML = "";
		var sizes = opts.sizes || [{ label: "Thumbnail link", url: opts.image }];
		sizes.forEach(function (s) {
			linksEl.appendChild(buildLinkRow(s.url, s.label));
		});

		errorEl.classList.add("hide");
		resultEl.classList.remove("hide");
		if (opts.noMore) { var mb = $("ytt-more"); if (mb) mb.remove(); } else moreLinks();
	}
	// Same link, other MES tools (transcript + chapters, loudness, plain player)
	function moreLinks() {
		var box = $("ytt-more"), u = urlInput.value.trim();
		if (!box) { box = document.createElement("p"); box.id = "ytt-more"; box.className = "ytt__more"; resultEl.parentNode.insertBefore(box, resultEl.nextSibling); }
		var q = encodeURIComponent(u);
		box.innerHTML = 'Same video: <a href="/transcript?v=' + q + '">Transcript &amp; chapter timestamps</a> &middot; <a href="/youtube-audio?u=' + q + '">How loud is it?</a> &middot; <a href="/watch?v=' + q + '">Watch without distractions</a>';
	}

	// YouTube serves a small grey placeholder image (120x90) for a size that
	// doesn't exist for this video, instead of a real 404 -- so "did this
	// size load" isn't enough; check its actual pixel width too, and fall
	// through to the next smaller size when it's that placeholder.
	function probeYoutubeSize(id, index, found, done) {
		if (index >= YT_SIZES.length) {
			if (done) { done(found); return; }
			if (!found.length) {
				showError("Couldn't find a thumbnail for that YouTube video — double-check the link.");
				return;
			}
			finishYoutube(id, found);
			return;
		}
		var size = YT_SIZES[index];
		var url = "https://i.ytimg.com/vi/" + id + "/" + size.key + ".jpg";
		var probe = new Image();
		probe.onload = function () {
			var isPlaceholder = probe.naturalWidth === 120 && probe.naturalHeight === 90 && size.key !== "default";
			if (!isPlaceholder) found.push({ label: size.label, url: url });
			probeYoutubeSize(id, index + 1, found, done);
		};
		probe.onerror = function () { probeYoutubeSize(id, index + 1, found, done); };
		probe.src = url;
	}

	function finishYoutube(id, sizes) {
		showResult({
			title: null,
			platform: "YouTube — video ID " + id,
			image: sizes[0].url,
			sizes: sizes
		});
	}

	function handleOtherPlatform(rawUrl) {
		fetchBtn.disabled = true;
		fetchBtn.textContent = "Looking up…";
		fetch("/api/thumbnail?url=" + encodeURIComponent(rawUrl))
			.then(function (res) {
				if (!res.ok) throw new Error("lookup failed");
				return res.json();
			})
			.then(function (data) {
				if (!data || !data.thumbnail) throw new Error("no thumbnail");
				showResult({
					title: data.title,
					platform: PLATFORM_LABELS[data.platform] || data.platform,
					image: data.thumbnail
				});
			})
			.catch(function () {
				showError("Couldn't find a thumbnail for that link — double-check the URL and try again.");
			})
			.then(function () {
				fetchBtn.disabled = false;
				fetchBtn.textContent = "Get Thumbnail";
			});
	}

	function isSubstackLink(raw) {
		try {
			var u = new URL(raw);
			return /(^|\.)substack\.com$/i.test(u.hostname) || /^\/p\/[\w-]+\/?$/.test(u.pathname);
		} catch (e) { return false; }
	}

	function handleSubstack(rawUrl) {
		fetchBtn.disabled = true;
		fetchBtn.textContent = "Looking up…";
		var reset = function () { fetchBtn.disabled = false; fetchBtn.textContent = "Get Thumbnail"; };
		var api = window.MES_SUBSTACK_API || "/api/substack-thumb?u=";
		fetch(api + encodeURIComponent(rawUrl))
			.then(function (res) {
				return res.json().catch(function () { return {}; }).then(function (d) {
					if (!res.ok || !d || !d.items) throw new Error(d && d.error || "lookup failed");
					return d;
				});
			})
			.then(function (d) {
				var yts = d.items.filter(function (it) { return it.kind === "youtube"; });
				var n = 0;
				return Promise.all(yts.map(function (it) {
					return new Promise(function (ok) { probeYoutubeSize(it.id, 0, [], function (found) { it.sizes = found; it.label = "YouTube video " + (++n) + " in the post (" + it.id + ")"; ok(); }); });
				})).then(function () {
					var groups = d.items.filter(function (it) { return it.sizes && it.sizes.length; });
					if (!groups.length) throw new Error("That Substack post has no video thumbnail.");
					var vids = groups.filter(function (g) { return g.kind !== "cover"; }).length;
					showGroups({
						title: d.title,
						platform: "Substack" + (vids > 1 ? " — " + vids + " videos" : d.hasVideo ? "" : " — no video, cover picture"),
						groups: groups
					});
				});
			})
			.catch(function (e) {
				var msg = e && e.message && !/fetch|lookup failed|json/i.test(e.message) ? e.message : "Couldn't look up that Substack post — double-check the link and try again.";
				showError(msg);
			})
			.then(reset);
	}

	function handleFetch() {
		var raw = urlInput.value.trim();
		if (!raw) {
			showError("Paste a video link first.");
			return;
		}
		if (!/^https?:\/\//i.test(raw)) {
			showError("That doesn't look like a video link — paste the full URL.");
			return;
		}

		var ytMatch = raw.match(YOUTUBE_RE);
		if (ytMatch) {
			probeYoutubeSize(ytMatch[1], 0, []);
			return;
		}

		if (isSubstackLink(raw)) {
			handleSubstack(raw);
			return;
		}

		if (/3speak\.tv|odysee\.com|rumble\.com/i.test(raw)) {
			handleOtherPlatform(raw);
			return;
		}

		if (/bitchute\.com/i.test(raw)) {
			showError("BitChute thumbnails aren't available right now — their site no longer exposes them for a tool like this to fetch.");
			return;
		}

		showError("That link isn't from a supported platform — YouTube, Substack, 3Speak, Odysee, or Rumble.");
	}

	fetchBtn.addEventListener("click", handleFetch);
	urlInput.addEventListener("keydown", function (e) {
		if (e.key === "Enter") handleFetch();
	});
	// ?url=<link> (or ?v=, ?u=) opens a link straight away, e.g. from mes.fm/transcript
	try {
		var sp = new URLSearchParams(location.search), pre = sp.get("url") || sp.get("u") || sp.get("v");
		if (pre) { urlInput.value = pre; handleFetch(); }
	} catch (e) {}
})();
