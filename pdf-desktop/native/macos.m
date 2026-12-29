/* What the MES PDF app for Mac needs from macOS and Electron can't do (src/macos.node, made by native/build.sh for both kinds of Mac):
     opener(type)        -> bundle id of the program that opens this type of file when it is double-clicked
     makeOpener(type,fn) -> asks macOS to give that job to this program. macOS shows its own question first; fn(message | "") comes after the answer
     bookmark(path)      -> base64: finds the file again after it was moved or renamed; in the Mac App Store build it is also the permission to open it again
     find(bookmark)      -> where that file is now, or undefined; in the App Store build it may be read and written from then on                                                                           */
#import <Cocoa/Cocoa.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <node_api.h>

static NSString *str(napi_env env, napi_value v) {
	size_t n = 0; if (napi_get_value_string_utf8(env, v, NULL, 0, &n) != napi_ok) return nil;
	NSMutableData *d = [NSMutableData dataWithLength:n + 1]; napi_get_value_string_utf8(env, v, d.mutableBytes, n + 1, &n);
	return [[NSString alloc] initWithBytes:d.bytes length:n encoding:NSUTF8StringEncoding];
}
static napi_value js(napi_env env, NSString *s) { napi_value v; if (!s) { napi_get_undefined(env, &v); return v; } napi_create_string_utf8(env, s.UTF8String, NAPI_AUTO_LENGTH, &v); return v; }
static BOOL boxed(void) { return NSProcessInfo.processInfo.environment[@"APP_SANDBOX_CONTAINER_ID"] != nil; }

static napi_value opener(napi_env env, napi_callback_info info) { @autoreleasepool {
	size_t c = 1; napi_value a[1]; napi_get_cb_info(env, info, &c, a, NULL, NULL);
	NSString *id = c ? str(env, a[0]) : nil; UTType *t = id ? [UTType typeWithIdentifier:id] : nil; if (!t) return js(env, nil);
	NSURL *u = [NSWorkspace.sharedWorkspace URLForApplicationToOpenContentType:t];
	return js(env, u ? [NSBundle bundleWithURL:u].bundleIdentifier : nil);
} }
static void call(napi_env env, napi_value fn, void *ctx, void *data) {
	NSString *s = CFBridgingRelease(data); if (!env) return;
	napi_value self, m = js(env, s); napi_get_undefined(env, &self); napi_call_function(env, self, fn, 1, &m, NULL);
}
static napi_value makeOpener(napi_env env, napi_callback_info info) { @autoreleasepool {
	size_t c = 2; napi_value a[2], name; napi_get_cb_info(env, info, &c, a, NULL, NULL); if (c < 2) return NULL;
	NSString *id = str(env, a[0]); UTType *t = id ? [UTType typeWithIdentifier:id] : nil;
	napi_threadsafe_function f; napi_create_string_utf8(env, "makeOpener", NAPI_AUTO_LENGTH, &name);
	if (napi_create_threadsafe_function(env, a[1], NULL, name, 0, 1, NULL, NULL, NULL, call, &f) != napi_ok) return NULL;
	void (^done)(NSString *) = ^(NSString *s) { napi_call_threadsafe_function(f, (void *)CFBridgingRetain(s), napi_tsfn_nonblocking); napi_release_threadsafe_function(f, napi_tsfn_release); };
	if (!t) { done(@"unknown type"); return NULL; }
	[NSWorkspace.sharedWorkspace setDefaultApplicationAtURL:NSBundle.mainBundle.bundleURL toOpenContentType:t completionHandler:^(NSError *e) { done(e ? (e.localizedDescription ?: @"macOS refused") : @""); }];
	return NULL;
} }
static napi_value bookmark(napi_env env, napi_callback_info info) { @autoreleasepool {
	size_t c = 1; napi_value a[1]; napi_get_cb_info(env, info, &c, a, NULL, NULL); NSString *p = c ? str(env, a[0]) : nil; if (!p.length) return js(env, nil);
	NSData *d = [[NSURL fileURLWithPath:p] bookmarkDataWithOptions:boxed() ? NSURLBookmarkCreationWithSecurityScope : 0 includingResourceValuesForKeys:nil relativeToURL:nil error:NULL];
	return js(env, [d base64EncodedStringWithOptions:0]);
} }
static napi_value find(napi_env env, napi_callback_info info) { @autoreleasepool {
	size_t c = 1; napi_value a[1]; napi_get_cb_info(env, info, &c, a, NULL, NULL); NSString *s = c ? str(env, a[0]) : nil;
	NSData *d = s ? [[NSData alloc] initWithBase64EncodedString:s options:0] : nil; if (!d) return js(env, nil);
	BOOL old = NO; NSURL *u = [NSURL URLByResolvingBookmarkData:d options:(boxed() ? NSURLBookmarkResolutionWithSecurityScope : 0) | NSURLBookmarkResolutionWithoutUI | NSURLBookmarkResolutionWithoutMounting relativeToURL:nil bookmarkDataIsStale:&old error:NULL];
	/* Electron's own startAccessingSecurityScopedResource refuses the bookmark of a moved file; the access lasts until the program quits */
	if (u && boxed()) [u startAccessingSecurityScopedResource];
	return js(env, u.path);
} }
NAPI_MODULE_INIT() {
	napi_property_descriptor p[] = { { "opener", NULL, opener, NULL, NULL, NULL, napi_enumerable, NULL }, { "makeOpener", NULL, makeOpener, NULL, NULL, NULL, napi_enumerable, NULL }, { "bookmark", NULL, bookmark, NULL, NULL, NULL, napi_enumerable, NULL }, { "find", NULL, find, NULL, NULL, NULL, napi_enumerable, NULL } };
	napi_define_properties(env, exports, 4, p); return exports;
}
