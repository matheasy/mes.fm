/* Tells the program when a pen (Huion, Wacom ...) moves over one of its windows while that window does not have the keyboard.
   Chromium drops pen and mouse moves over a window that is not in front, so the page can't see the pen coming.
   Only watches pointer events, which needs no permission; it reads no keys. watch(fn): fn(window number).
   Build: native/build.sh (makes src/pen.node, for both kinds of Mac). */
#import <Cocoa/Cocoa.h>
#include <node_api.h>

static napi_threadsafe_function tell;
static NSTimeInterval last, told;
static NSPoint from;
static int moves;

static void call(napi_env env, napi_value fn, void *ctx, void *data) {
	if (!env) return;
	napi_value self, n; napi_get_undefined(env, &self); napi_create_int64(env, (int64_t)(intptr_t)data, &n);
	napi_call_function(env, self, fn, 1, &n, NULL);
}
#ifndef LOG
#define LOG(...)
#endif
static void seen(NSEvent *e) {
	BOOL pen = e.type == NSEventTypeTabletPoint || e.subtype == NSEventSubtypeTabletPoint;
	LOG("%s type %ld sub %d ts %.2f", e.window ? "local" : "global", (long)e.type, (int)e.subtype, e.timestamp);
	if (!pen) return;
	NSPoint p = NSEvent.mouseLocation; NSTimeInterval t = NSProcessInfo.processInfo.systemUptime;   /* a driver's own events can have no time */
	if (t - last > 0.6) { moves = 0; from = p; }   /* the pen was away */
	last = t; moves++;
	/* a pen that only brushes past, or lies still on the glass, takes nothing */
	if (moves < 3 || hypot(p.x - from.x, p.y - from.y) < 3 || t - told < 0.25) return;
	NSInteger n = [NSWindow windowNumberAtPoint:p belowWindowWithWindowNumber:0];
	NSWindow *w = [NSApp windowWithWindowNumber:n];
	LOG("at %ld ours %d active %d key %d", (long)n, w != nil, NSApp.isActive, w.isKeyWindow);
	if (!w || (NSApp.isActive && w.isKeyWindow)) return;
	told = t; from = p;
	napi_call_threadsafe_function(tell, (void *)(intptr_t)n, napi_tsfn_nonblocking);
}
static napi_value watch(napi_env env, napi_callback_info info) {
	size_t c = 1; napi_value fn, name; napi_get_cb_info(env, info, &c, &fn, NULL, NULL);
	if (tell || !c) return NULL;
	napi_create_string_utf8(env, "pen", NAPI_AUTO_LENGTH, &name);
	if (napi_create_threadsafe_function(env, fn, NULL, name, 0, 1, NULL, NULL, NULL, call, &tell) != napi_ok) return NULL;
	napi_unref_threadsafe_function(env, tell);
	NSEventMask m = NSEventMaskMouseMoved | NSEventMaskTabletPoint;
	/* moves go to this program or to the one in front, depending on the window: listen to both */
	[NSEvent addGlobalMonitorForEventsMatchingMask:m handler:^(NSEvent *e) { seen(e); }];
	[NSEvent addLocalMonitorForEventsMatchingMask:m handler:^NSEvent *(NSEvent *e) { seen(e); return e; }];
	return NULL;
}
NAPI_MODULE_INIT() {
	napi_value f; napi_create_function(env, "watch", NAPI_AUTO_LENGTH, watch, NULL, &f); napi_set_named_property(env, exports, "watch", f);
	return exports;
}
