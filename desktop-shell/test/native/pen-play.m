/* For test/pen-button.js. "victim": a small program in front with a text box, prints every key it gets.
   "play x y ms hold": a pen arrives at x,y (from the top left), its button (key E) goes down ms later as the Huion driver types it, twice, moves, lets go. */
#import <Cocoa/Cocoa.h>
static void post(CGEventRef e) { CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
static void prox(int in, CGPoint p) { CGEventRef e = CGEventCreate(NULL); CGEventSetType(e, kCGEventTabletProximity); CGEventSetLocation(e, p); CGEventSetIntegerValueField(e, kCGTabletProximityEventEnterProximity, in); CGEventSetIntegerValueField(e, kCGTabletProximityEventPointerType, 1); post(e); }
static void move(CGPoint p) { CGEventRef e = CGEventCreateMouseEvent(NULL, kCGEventMouseMoved, p, 0); CGEventSetIntegerValueField(e, kCGMouseEventSubtype, kCGEventMouseSubtypeTabletPoint); post(e); }
static void key(int down) { CGEventRef e = CGEventCreateKeyboardEvent(NULL, 14, down); CGEventSetFlags(e, 0); post(e); }
int main(int c, char **v) { @autoreleasepool {
	if (c > 1 && !strcmp(v[1], "victim")) {
		setvbuf(stdout, 0, _IOLBF, 0); [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
		NSWindow *w = [[NSWindow alloc] initWithContentRect:NSMakeRect(1500, 60, 320, 90) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO]; w.title = @"MES pen test";
		[w makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES];
		[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *e) { printf("key %s\n", e.characters.UTF8String); return nil; }];
		[NSNotificationCenter.defaultCenter addObserverForName:NSApplicationDidBecomeActiveNotification object:nil queue:nil usingBlock:^(NSNotification *n) { printf("front\n"); }];
		[NSTimer scheduledTimerWithTimeInterval:60 repeats:NO block:^(NSTimer *t) { exit(0); }]; [NSApp run]; }
	if (c > 5) {
		if (!CGPreflightPostEventAccess()) { printf("no permission to send keys\n"); return 3; }
		CGPoint p = CGPointMake(atof(v[2]), atof(v[3])); int ms = atoi(v[4]), hold = atoi(v[5]); CGEventRef q = CGEventCreate(NULL); CGPoint was = CGEventGetLocation(q); CFRelease(q);
		CGWarpMouseCursorPosition(p); prox(1, p);
		if (ms >= 0) { usleep(ms * 1000); key(1); usleep(12000); key(1); }
		for (int i = 0; i < hold / 16; i++) { p.x += 1; move(p); usleep(16000); }
		if (ms >= 0) key(0); prox(0, p); usleep(50000); CGWarpMouseCursorPosition(was); }
} return 0; }
