/* Tells the program when a pen (Huion, Wacom ...) moves over one of its windows while that window does not have the keyboard.
   Chromium drops pen and mouse moves over a window that is not in front, so the page can't see the pen coming.
   And catches the pen's eraser button. The Huion driver types it as the key E; a button already held when the pen arrives is typed 4 to 14 ms
   after the pen is first seen, long before any program can come to the front, so the "e" went into the program in front. From the moment the
   pen arrives over a window of ours until that window has the keyboard, the bare key E is a hot key of this program (macOS then gives it to
   nobody else). Needs no permission; no other key is looked at.
   watch(fn): fn(window number, what), what = 0 the pen is here, 1 the button went down, 2 it was let go.
   Build: native/build.sh (makes src/pen.node, for both kinds of Mac). */
#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#include <node_api.h>

static napi_threadsafe_function tell;
static NSTimeInterval last, told;
static NSPoint from;
static int moves;

typedef struct { int64_t win; int what; } Msg;
static void call(napi_env env, napi_value fn, void *ctx, void *data) {
	Msg m = *(Msg *)data; free(data); if (!env) return;
	napi_value self, a[2]; napi_get_undefined(env, &self); napi_create_int64(env, m.win, &a[0]); napi_create_int32(env, m.what, &a[1]);
	napi_call_function(env, self, fn, 2, a, NULL);
}
static void say(NSInteger win, int what) {
	Msg *m = malloc(sizeof *m); m->win = win; m->what = what;
	if (napi_call_threadsafe_function(tell, m, napi_tsfn_nonblocking) != napi_ok) free(m);
}
#ifndef LOG
#define LOG(...)
#endif
/* ---------- the eraser button ---------- */
#define SIGN 'MESe'
static EventHotKeyRef hot;
static EventHandlerRef hand;
static NSTimer *watchdog;
static NSInteger hotWin;
static BOOL held;
static NSTimeInterval until;

static BOOL front(NSInteger n) { return NSApp.isActive && [NSApp windowWithWindowNumber:n].isKeyWindow; }
static void disarm(void) {
	if (hot) UnregisterEventHotKey(hot);
	hot = NULL; [watchdog invalidate]; watchdog = nil;
	if (held) { held = NO; say(hotWin, 2); }
}
static OSStatus onHot(EventHandlerCallRef next, EventRef e, void *ctx) {
	EventHotKeyID id; if (GetEventParameter(e, kEventParamDirectObject, typeEventHotKeyID, NULL, sizeof id, NULL, &id) != noErr || id.signature != SIGN) return eventNotHandledErr;
	BOOL down = GetEventKind(e) == kEventHotKeyPressed;
	LOG("hot %s", down ? "down" : "up");
	if (down && !held) { held = YES; say(hotWin, 1); }   /* the driver sends a second press when the pen touches */
	else if (!down && held) { held = NO; say(hotWin, 2); if (front(hotWin)) disarm(); }
	return noErr;
}
static void arm(NSInteger n) {
	until = NSProcessInfo.processInfo.systemUptime + 0.6;   /* short: a pen left lying on the glass must not keep the E of the keyboard */
	if (hot) { if (!held) hotWin = n; return; }
	hotWin = n;
	EventTypeSpec k[2] = { { kEventClassKeyboard, kEventHotKeyPressed }, { kEventClassKeyboard, kEventHotKeyReleased } };
	if (hand) RemoveEventHandler(hand);   /* put in again each time, to be asked before Electron's own handler */
	hand = NULL; InstallEventHandler(GetEventDispatcherTarget(), onHot, 2, k, NULL, &hand);
	EventHotKeyID id = { SIGN, 1 };
	OSStatus st = RegisterEventHotKey(kVK_ANSI_E, 0, id, GetEventDispatcherTarget(), 0, &hot);
	LOG("arm %d", (int)st); if (st != noErr) { hot = NULL; return; }
	__block int up = 0;
	watchdog = [NSTimer timerWithTimeInterval:0.03 repeats:YES block:^(NSTimer *t) {
		if (held) {   /* the end can get lost: then the key itself tells */
			up = CGEventSourceKeyState(kCGEventSourceStateCombinedSessionState, kVK_ANSI_E) ? 0 : up + 1;
			if (up > 4) disarm();
		} else { up = 0; if (front(hotWin) || NSProcessInfo.processInfo.systemUptime > until) disarm(); }
	}];
	[NSRunLoop.mainRunLoop addTimer:watchdog forMode:NSRunLoopCommonModes];
}
static NSInteger ours(NSPoint p) {   /* the window of ours under the pen that does not have the keyboard, or 0 */
	NSInteger n = [NSWindow windowNumberAtPoint:p belowWindowWithWindowNumber:0];
	return [NSApp windowWithWindowNumber:n] && !front(n) ? n : 0;
}
static void seen(NSEvent *e) {
	if (e.type == NSEventTypeTabletProximity) {   /* comes before the first move, and before the button's key */
		if (e.isEnteringProximity) { NSInteger n = ours(NSEvent.mouseLocation); if (n) arm(n); }
		return;
	}
	BOOL pen = e.type == NSEventTypeTabletPoint || e.subtype == NSEventSubtypeTabletPoint;
	LOG("%s type %ld sub %d ts %.2f", e.window ? "local" : "global", (long)e.type, (int)e.subtype, e.timestamp);
	if (!pen) return;
	NSPoint p = NSEvent.mouseLocation; NSTimeInterval t = NSProcessInfo.processInfo.systemUptime;   /* a driver's own events can have no time */
	if (t - last > 0.6) { moves = 0; from = p; }   /* the pen was away */
	last = t; moves++;
	/* a pen that only brushes past, or lies still on the glass, takes nothing */
	if (moves < 3 || hypot(p.x - from.x, p.y - from.y) < 3 || t - told < 0.25) return;
	NSInteger n = ours(p); if (!n) return;
	told = t; from = p; arm(n); say(n, 0);
}
static napi_value watch(napi_env env, napi_callback_info info) {
	size_t c = 1; napi_value fn, name; napi_get_cb_info(env, info, &c, &fn, NULL, NULL);
	if (tell || !c) return NULL;
	napi_create_string_utf8(env, "pen", NAPI_AUTO_LENGTH, &name);
	if (napi_create_threadsafe_function(env, fn, NULL, name, 0, 1, NULL, NULL, NULL, call, &tell) != napi_ok) return NULL;
	napi_unref_threadsafe_function(env, tell);
	NSEventMask m = NSEventMaskMouseMoved | NSEventMaskTabletPoint | NSEventMaskTabletProximity;
	/* moves go to this program or to the one in front, depending on the window: listen to both */
	[NSEvent addGlobalMonitorForEventsMatchingMask:m handler:^(NSEvent *e) { seen(e); }];
	[NSEvent addLocalMonitorForEventsMatchingMask:m handler:^NSEvent *(NSEvent *e) { seen(e); return e; }];
	return NULL;
}
NAPI_MODULE_INIT() {
	napi_value f; napi_create_function(env, "watch", NAPI_AUTO_LENGTH, watch, NULL, &f); napi_set_named_property(env, exports, "watch", f);
	return exports;
}
