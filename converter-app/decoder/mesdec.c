/* MES Converter: reads the old and rare kinds of video, sound and picture files that phones and browsers can't (WMV, AVI, MPG, FLV, HEIC, TIFF ...).
 * A thin layer over FFmpeg's libavformat / libavcodec / libswscale / libswresample, built WITHOUT any GPL part (see build.sh): LGPL 2.1 or later.
 * It runs in a worker. The file is read piece by piece through mes_read (reader.js), never as a whole. Pictures come out as I420 (or RGBA with
 * transparency), sound as 32-bit float, at most two channels. This file: LGPL 2.1 or later, like the libraries. */
#include <emscripten.h>
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/display.h>
#include <libavutil/imgutils.h>
#include <libavutil/opt.h>
#include <libavutil/pixdesc.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
#include <math.h>

EM_JS(int, mes_read, (double at, uint8_t *to, int n), { return Module.mesRead(at, to, n); });

static AVFormatContext *F; static AVIOContext *IO; static AVCodecContext *VC, *AC; static AVPacket *P; static AVFrame *R;
static struct SwsContext *SW; static SwrContext *SR; static int V = -1, A = -1, eof, vdone, adone; static double pos, len;
static uint8_t *out; static size_t outN; static int oW, oH, oFmt, oN, oRate, oCh, swW, swH, swF = -1, swO = -1, srRate, srFmt = -1, srCh; static double oT, oD, start0;
static int cPrim, cTrc, cMat, cFull; static char J[65536], msg[256];

static int rd(void *o, uint8_t *b, int n) { if (pos >= len) return AVERROR_EOF; if (n > len - pos) n = (int)(len - pos); int g = mes_read(pos, b, n); if (g <= 0) return g < 0 ? AVERROR(EIO) : AVERROR_EOF; pos += g; return g; }
static int64_t sk(void *o, int64_t off, int how) { if (how & AVSEEK_SIZE) return (int64_t)len; how &= ~AVSEEK_FORCE; double p = how == SEEK_SET ? off : how == SEEK_CUR ? pos + off : len + off; if (p < 0) return AVERROR(EINVAL); pos = p; return (int64_t)p; }
static int fail(const char *w, int e) { char b[120]; av_strerror(e, b, sizeof b); snprintf(msg, sizeof msg, "%s: %s", w, b); return e < 0 ? e : -1; }
static void room(size_t n) { if (n > outN) { av_free(out); out = av_malloc(n + 64); outN = out ? n : 0; } }

EMSCRIPTEN_KEEPALIVE void mes_close(void) {
	avcodec_free_context(&VC); avcodec_free_context(&AC); if (SW) { sws_freeContext(SW); SW = NULL; } swr_free(&SR); av_packet_free(&P); av_frame_free(&R);
	if (F) avformat_close_input(&F); if (IO) { av_freep(&IO->buffer); avio_context_free(&IO); } V = A = -1; swF = swO = srFmt = -1; eof = vdone = adone = 0;
}
EMSCRIPTEN_KEEPALIVE const char *mes_error(void) { return msg; }

static AVCodecContext *dec(int i) {
	AVStream *s = F->streams[i]; const AVCodec *c = avcodec_find_decoder(s->codecpar->codec_id); if (!c) return NULL;
	AVCodecContext *x = avcodec_alloc_context3(c); avcodec_parameters_to_context(x, s->codecpar); x->pkt_timebase = s->time_base; x->err_recognition = 0; x->thread_count = 1;
	if (avcodec_open2(x, c, NULL) < 0) { avcodec_free_context(&x); return NULL; } return x;
}
static int turn(const AVPacketSideData *sd, int n) { const AVPacketSideData *d = av_packet_side_data_get(sd, n, AV_PKT_DATA_DISPLAYMATRIX); if (!d) return 0; double a = av_display_rotation_get((const int32_t *)d->data); if (isnan(a)) return 0; return ((int)lrint(-a / 90) * 90 % 360 + 360) % 360; }
static void esc(char *to, const char *s, int n) { int k = 0; for (; s && *s && k < n - 2; s++) { unsigned char c = *s; if (c == '"' || c == '\\') { to[k++] = '\\'; to[k++] = c; } else if (c >= 32) to[k++] = c; } to[k] = 0; }

/* opens a file of n bytes: 0 = fine. name only helps to guess the kind */
EMSCRIPTEN_KEEPALIVE int mes_open(double n, const char *name) {
	mes_close(); av_log_set_level(AV_LOG_FATAL); pos = 0; len = n; msg[0] = 0; uint8_t *b = av_malloc(262144); IO = avio_alloc_context(b, 262144, 0, NULL, rd, NULL, sk); F = avformat_alloc_context(); F->pb = IO; F->flags |= AVFMT_FLAG_CUSTOM_IO | AVFMT_FLAG_GENPTS;
	int e = avformat_open_input(&F, name, NULL, NULL); if (e < 0) { F = NULL; return fail("This file can't be read", e); }
	F->probesize = 20000000; F->max_analyze_duration = 8000000; e = avformat_find_stream_info(F, NULL); if (e < 0) return fail("This file can't be read", e);
	P = av_packet_alloc(); R = av_frame_alloc(); start0 = F->start_time == AV_NOPTS_VALUE ? 0 : F->start_time / 1e6; return 0;
}
EMSCRIPTEN_KEEPALIVE const char *mes_info(void) {
	int k = snprintf(J, sizeof J, "{\"format\":\"%s\",\"duration\":%.6f,\"streams\":[", F->iformat->name, F->duration == AV_NOPTS_VALUE ? 0 : F->duration / 1e6);
	for (unsigned i = 0; i < F->nb_streams && k < 40000; i++) {
		AVStream *s = F->streams[i]; AVCodecParameters *c = s->codecpar; int t = c->codec_type; AVRational f = av_guess_frame_rate(F, s, NULL), a = av_guess_sample_aspect_ratio(F, s, NULL); AVDictionaryEntry *l = av_dict_get(s->metadata, "language", NULL, 0); char lang[24]; esc(lang, l ? l->value : "", sizeof lang);
		k += snprintf(J + k, sizeof J - k, "%s{\"i\":%u,\"type\":\"%s\",\"codec\":\"%s\",\"can\":%d,\"w\":%d,\"h\":%d,\"sar\":%.5f,\"fps\":%.4f,\"rot\":%d,\"rate\":%d,\"ch\":%d,\"bps\":%lld,\"cover\":%d,\"lang\":\"%s\",\"depth\":%d}", i ? "," : "", i, t == AVMEDIA_TYPE_VIDEO ? "video" : t == AVMEDIA_TYPE_AUDIO ? "audio" : "other", avcodec_get_name(c->codec_id), avcodec_find_decoder(c->codec_id) ? 1 : 0,
			c->width, c->height, a.num > 0 && a.den > 0 ? av_q2d(a) : 1.0, f.num > 0 && f.den > 0 ? av_q2d(f) : 0.0, turn(c->coded_side_data, c->nb_coded_side_data), c->sample_rate, c->ch_layout.nb_channels, (long long)c->bit_rate, !!(s->disposition & AV_DISPOSITION_ATTACHED_PIC), lang,
			t == AVMEDIA_TYPE_VIDEO && c->format >= 0 && av_pix_fmt_desc_get(c->format) ? av_pix_fmt_desc_get(c->format)->comp[0].depth : 8);
	}
	k += snprintf(J + k, sizeof J - k, "],\"meta\":{"); int first = 1; const char *keys[] = { "title", "artist", "album", "date", "genre", "track", "creation_time" };
	for (int i = 0; i < 7; i++) { AVDictionaryEntry *m = av_dict_get(F->metadata, keys[i], NULL, 0); if (m && k < 60000) { char v[400]; esc(v, m->value, sizeof v); k += snprintf(J + k, sizeof J - k, "%s\"%s\":\"%s\"", first ? "" : ",", keys[i], v); first = 0; } }
	snprintf(J + k, sizeof J - k, "},\"tiles\":%u}", F->nb_stream_groups); return J;
}
/* which streams are decoded (-1 = none) */
EMSCRIPTEN_KEEPALIVE int mes_pick(int v, int a) {
	avcodec_free_context(&VC); avcodec_free_context(&AC); V = v; A = a; vdone = v < 0; adone = a < 0; eof = 0;
	if (v >= 0 && !(VC = dec(v))) { snprintf(msg, sizeof msg, "The picture of this file (%s) can't be read", avcodec_get_name(F->streams[v]->codecpar->codec_id)); return -1; }
	if (a >= 0 && !(AC = dec(a))) { snprintf(msg, sizeof msg, "The sound of this file (%s) can't be read", avcodec_get_name(F->streams[a]->codecpar->codec_id)); return -2; }
	for (unsigned i = 0; i < F->nb_streams; i++) F->streams[i]->discard = (int)i == v || (int)i == a ? AVDISCARD_DEFAULT : AVDISCARD_ALL; return 0;
}
EMSCRIPTEN_KEEPALIVE int mes_seek(double t) {
	int e = avformat_seek_file(F, -1, INT64_MIN, (int64_t)((t + start0) * 1e6), INT64_MAX, 0); if (e < 0) e = av_seek_frame(F, -1, (int64_t)((t + start0) * 1e6), AVSEEK_FLAG_BACKWARD); if (e < 0) return e;
	if (VC) avcodec_flush_buffers(VC); if (AC) avcodec_flush_buffers(AC); eof = 0; vdone = V < 0; adone = A < 0; return 0;
}
/* lines of two moments in one picture (tape, DVD, TV): mixed softly, so that movement shows no comb */
static void smooth(uint8_t *p, int w, int h) {
	uint8_t *a = av_malloc(w), *b = av_malloc(w); if (!a || !b) { av_free(a); av_free(b); return; } memcpy(a, p, w);
	for (int y = 1; y < h - 1; y++) { uint8_t *l = p + (size_t)y * w, *n = l + w; memcpy(b, l, w); for (int x = 0; x < w; x++) l[x] = (a[x] + 2 * b[x] + n[x] + 2) >> 2; uint8_t *t = a; a = b; b = t; } av_free(a); av_free(b);
}
static int picture(AVFrame *f, int alphaOk) {
	const AVPixFmtDescriptor *d = av_pix_fmt_desc_get(f->format); int al = alphaOk && d && ((d->flags & AV_PIX_FMT_FLAG_ALPHA) || f->format == AV_PIX_FMT_PAL8), rgb = d && (d->flags & (AV_PIX_FMT_FLAG_RGB | AV_PIX_FMT_FLAG_PAL)), w = f->width, h = f->height; if (!d || w < 1 || h < 1) return fail("picture", AVERROR_INVALIDDATA);
	int o = al || (alphaOk && (rgb || (d->log2_chroma_w == 0))) ? AV_PIX_FMT_RGBA : AV_PIX_FMT_YUV420P; if (o == AV_PIX_FMT_YUV420P) { w &= ~1; h &= ~1; if (w < 2 || h < 2) { w = f->width; h = f->height; o = AV_PIX_FMT_RGBA; } }
	int cw = w / 2, ch = h / 2; size_t n = o == AV_PIX_FMT_RGBA ? (size_t)w * h * 4 : (size_t)w * h + 2 * (size_t)cw * ch; room(n); if (!out) return fail("Not enough memory", AVERROR(ENOMEM));
	uint8_t *dp[4] = { out, out + (size_t)w * h, out + (size_t)w * h + (size_t)cw * ch, NULL }; int ds[4] = { w, cw, cw, 0 }; if (o == AV_PIX_FMT_RGBA) { ds[0] = w * 4; dp[1] = dp[2] = NULL; ds[1] = ds[2] = 0; }
	int full = f->color_range == AVCOL_RANGE_JPEG || f->format == AV_PIX_FMT_YUVJ420P || f->format == AV_PIX_FMT_YUVJ422P || f->format == AV_PIX_FMT_YUVJ444P, keep = o == AV_PIX_FMT_YUV420P && (f->format == AV_PIX_FMT_YUV420P || f->format == AV_PIX_FMT_YUVJ420P);
	if (keep) av_image_copy(dp, ds, (const uint8_t **)f->data, f->linesize, AV_PIX_FMT_YUV420P, w, h);
	else {
		if (!SW || swW != f->width || swH != f->height || swF != f->format || swO != o) { if (SW) sws_freeContext(SW); SW = sws_getContext(f->width, f->height, f->format, w, h, o, SWS_BILINEAR | SWS_ACCURATE_RND | SWS_FULL_CHR_H_INT, NULL, NULL, NULL); swW = f->width; swH = f->height; swF = f->format; swO = o; if (!SW) return fail("picture", AVERROR(EINVAL)); }
		int hd = f->colorspace == AVCOL_SPC_BT709 || (f->colorspace == AVCOL_SPC_UNSPECIFIED && f->height > 576), bt2020 = f->colorspace == AVCOL_SPC_BT2020_NCL; const int *cf = sws_getCoefficients(bt2020 ? SWS_CS_BT2020 : hd ? SWS_CS_ITU709 : SWS_CS_ITU601);
		sws_setColorspaceDetails(SW, cf, full || rgb, cf, o == AV_PIX_FMT_RGBA ? 1 : rgb ? 0 : full, 0, 1 << 16, 1 << 16); sws_scale(SW, (const uint8_t *const *)f->data, f->linesize, 0, f->height, dp, ds); if (rgb) full = 0;
	}
	if (o == AV_PIX_FMT_YUV420P && (f->flags & AV_FRAME_FLAG_INTERLACED)) { smooth(dp[0], w, h); smooth(dp[1], cw, ch); smooth(dp[2], cw, ch); }
	oW = w; oH = h; oN = (int)n; oFmt = o == AV_PIX_FMT_RGBA; cPrim = f->color_primaries; cTrc = f->color_trc; cMat = f->colorspace; cFull = full; return 0;
}
static int sound(AVFrame *f) {
	int ch = f->ch_layout.nb_channels > 1 ? 2 : 1; if (!SR || srRate != f->sample_rate || srFmt != f->format || srCh != f->ch_layout.nb_channels) {
		swr_free(&SR); AVChannelLayout o = ch == 2 ? (AVChannelLayout)AV_CHANNEL_LAYOUT_STEREO : (AVChannelLayout)AV_CHANNEL_LAYOUT_MONO, in = { 0 }; if (f->ch_layout.order == AV_CHANNEL_ORDER_UNSPEC) av_channel_layout_default(&in, f->ch_layout.nb_channels); else av_channel_layout_copy(&in, &f->ch_layout);
		if (swr_alloc_set_opts2(&SR, &o, AV_SAMPLE_FMT_FLT, f->sample_rate, &in, f->format, f->sample_rate, 0, NULL) < 0 || swr_init(SR) < 0) return fail("sound", AVERROR(EINVAL)); srRate = f->sample_rate; srFmt = f->format; srCh = f->ch_layout.nb_channels;
	}
	room((size_t)f->nb_samples * ch * 4); uint8_t *o[1] = { out }; int n = swr_convert(SR, o, f->nb_samples, (const uint8_t **)f->extended_data, f->nb_samples); if (n < 0) return fail("sound", n); oN = n; oCh = ch; oRate = f->sample_rate; return 0;
}
/* the next piece: 1 = picture, 2 = sound, 0 = end, < 0 = error. Broken spots in a file are skipped. "still" keeps transparency */
EMSCRIPTEN_KEEPALIVE int mes_next(int still) {
	for (;;) {
		for (int k = 0; k < 2; k++) {
			AVCodecContext *x = k ? AC : VC; if (!x || (k ? adone : vdone)) continue; int e = avcodec_receive_frame(x, R);
			if (e >= 0) {
				AVStream *s = F->streams[k ? A : V]; int64_t t = R->best_effort_timestamp; oT = t == AV_NOPTS_VALUE ? NAN : t * av_q2d(s->time_base) - start0; oD = R->duration > 0 ? R->duration * av_q2d(s->time_base) : 0; e = k ? sound(R) : picture(R, still); av_frame_unref(R); if (e < 0) return e; return k ? 2 : 1;
			}
			if (e == AVERROR_EOF) { if (k) adone = 1; else vdone = 1; }
		}
		if (vdone && adone) return 0; if (eof) { if (eof++ > 100000) return 0; continue; }
		int e = av_read_frame(F, P); if (e == AVERROR(EAGAIN)) continue; if (e < 0) { eof = 1; if (VC) avcodec_send_packet(VC, NULL); if (AC) avcodec_send_packet(AC, NULL); continue; }
		if (P->stream_index == V && VC) avcodec_send_packet(VC, P); else if (P->stream_index == A && AC) avcodec_send_packet(AC, P); av_packet_unref(P);
	}
}
/* a picture made of tiles (HEIC of iPhones): every tile decoded and put in its place. 1 = picture, 0 = this file has none */
EMSCRIPTEN_KEEPALIVE int mes_tiles(void) {
	AVStreamGroup *g = NULL; for (unsigned i = 0; i < F->nb_stream_groups; i++) if (F->stream_groups[i]->type == AV_STREAM_GROUP_PARAMS_TILE_GRID && (!g || (F->stream_groups[i]->disposition & AV_DISPOSITION_DEFAULT))) g = F->stream_groups[i]; if (!g) return 0;
	const AVStreamGroupTileGrid *t = g->params.tile_grid; int W = t->width, H = t->height, done = 0, TW = t->coded_width, TH = t->coded_height; if (W < 1 || H < 1 || (double)TW * TH > 4e8) return 0;
	size_t ys = (size_t)TW * TH; int cw = (TW + 1) / 2, chh = (TH + 1) / 2; uint8_t *full = av_mallocz(ys + 2 * (size_t)cw * chh); if (!full) return fail("Not enough memory", AVERROR(ENOMEM)); AVFrame *I = av_frame_alloc(); struct SwsContext *sw = NULL; int rng = 1;
	AVCodecContext **cx = av_calloc(g->nb_streams, sizeof *cx); uint8_t *got = av_calloc(g->nb_streams, 1); for (unsigned i = 0; i < F->nb_streams; i++) F->streams[i]->discard = AVDISCARD_ALL; for (unsigned i = 0; i < g->nb_streams; i++) g->streams[i]->discard = AVDISCARD_DEFAULT;
	while (av_read_frame(F, P) >= 0) {
		for (unsigned i = 0; i < g->nb_streams; i++) if (g->streams[i]->index == P->stream_index && !got[i]) {
			AVCodecContext *x = dec(P->stream_index); if (!x) break; got[i] = 1; avcodec_send_packet(x, P); avcodec_send_packet(x, NULL);
			if (avcodec_receive_frame(x, R) >= 0) {
				rng = R->color_range != AVCOL_RANGE_MPEG; cPrim = R->color_primaries; cTrc = R->color_trc; cMat = R->colorspace;
				for (unsigned q = 0; q < t->nb_tiles; q++) if (t->offsets[q].idx == i) {
					int x0 = t->offsets[q].horizontal & ~1, y0 = t->offsets[q].vertical & ~1, w = FFMIN(R->width, TW - x0), h = FFMIN(R->height, TH - y0); if (w < 1 || h < 1) continue; AVFrame *s = R;
					if (R->format != AV_PIX_FMT_YUV420P && R->format != AV_PIX_FMT_YUVJ420P) { sw = sws_getCachedContext(sw, R->width, R->height, R->format, R->width, R->height, AV_PIX_FMT_YUV420P, SWS_BILINEAR, NULL, NULL, NULL); av_frame_unref(I); I->width = R->width; I->height = R->height; I->format = AV_PIX_FMT_YUV420P; if (!sw || av_frame_get_buffer(I, 0) < 0) continue; const int *cf = sws_getCoefficients(SWS_CS_ITU601); sws_setColorspaceDetails(sw, cf, rng, cf, rng, 0, 1 << 16, 1 << 16); sws_scale(sw, (const uint8_t *const *)R->data, R->linesize, 0, R->height, I->data, I->linesize); s = I; }
					for (int y = 0; y < h; y++) memcpy(full + (size_t)(y0 + y) * TW + x0, s->data[0] + (size_t)y * s->linesize[0], w); for (int p = 1; p < 3; p++) for (int y = 0; y < (h + 1) / 2; y++) memcpy(full + ys + (p - 1) * (size_t)cw * chh + (size_t)(y0 / 2 + y) * cw + x0 / 2, s->data[p] + (size_t)y * s->linesize[p], (w + 1) / 2);
				} done++; av_frame_unref(R);
			} avcodec_free_context(&x); break;
		} av_packet_unref(P);
	}
	av_free(cx); av_free(got); av_frame_free(&I); if (sw) sws_freeContext(sw); if (!done) { av_free(full); return 0; }
	int w = W & ~1, h = H & ~1, hx = t->horizontal_offset & ~1, hy = t->vertical_offset & ~1; room((size_t)w * h * 3 / 2); if (!out) { av_free(full); return fail("Not enough memory", AVERROR(ENOMEM)); }
	for (int y = 0; y < h; y++) memcpy(out + (size_t)y * w, full + (size_t)(y + hy) * TW + hx, w); for (int p = 0; p < 2; p++) for (int y = 0; y < h / 2; y++) memcpy(out + (size_t)w * h + p * (size_t)(w / 2) * (h / 2) + (size_t)y * (w / 2), full + ys + p * (size_t)cw * chh + (size_t)(y + hy / 2) * cw + hx / 2, w / 2);
	av_free(full); oW = w; oH = h; oN = w * h * 3 / 2; oFmt = 0; cFull = rng; oT = turn(t->coded_side_data, t->nb_coded_side_data); return 1;
}
EMSCRIPTEN_KEEPALIVE uint8_t *mes_data(void) { return out; }
EMSCRIPTEN_KEEPALIVE double mes_get(int k) { switch (k) { case 0: return oN; case 1: return oT; case 2: return oD; case 3: return oW; case 4: return oH; case 5: return oFmt; case 6: return oRate; case 7: return oCh; case 8: return cPrim; case 9: return cTrc; case 10: return cMat; case 11: return cFull; } return 0; }
