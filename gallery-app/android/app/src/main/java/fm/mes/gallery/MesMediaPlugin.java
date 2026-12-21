package fm.mes.gallery;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.ContentObserver;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.exifinterface.media.ExifInterface;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The phone's photos and videos for MES Gallery (MediaStore): access, list (parts, newest first), meta (place, camera, keywords read from the files),
 * thumb, trash (Android's own question, 30 days in the bin), share, openWith, and files other apps opened with MES Gallery (VIEW / SEND). Nothing is
 * copied: the pages read content:// addresses through Capacitor's local server. An id is the content:// address itself.
 */
@CapacitorPlugin(name = "MesMedia", permissions = {
    @Permission(alias = "new", strings = { Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.ACCESS_MEDIA_LOCATION }),
    @Permission(alias = "old", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
})
public class MesMediaPlugin extends Plugin {
    private static final ArrayList<Uri> opened = new ArrayList<>();
    private static MesMediaPlugin live;
    private final ExecutorService work = Executors.newFixedThreadPool(4);
    private ActivityResultLauncher<IntentSenderRequest> trashAsk;
    private PluginCall trashCall;
    private boolean changed = false;
    private long quietUntil = 0;

    @Override
    public void load() {
        live = this;
        trashAsk = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), r -> {
            PluginCall c = trashCall; trashCall = null; if (c == null) return;
            quietUntil = System.currentTimeMillis() + 4000;
            JSObject o = new JSObject(); o.put("gone", r.getResultCode() == Activity.RESULT_OK ? c.getArray("ids") : new JSArray()); c.resolve(o);
        });
        getContext().getContentResolver().registerContentObserver(MediaStore.Files.getContentUri("external"), true, new ContentObserver(new Handler(Looper.getMainLooper())) {
            @Override public void onChange(boolean self) { if (System.currentTimeMillis() > quietUntil) changed = true; }
        });
    }

    @Override
    protected void handleOnResume() { super.handleOnResume(); if (changed) { changed = false; notifyListeners("changed", new JSObject()); } }

    /* ---- access ---- */
    private boolean has(String p) { return ContextCompat.checkSelfPermission(getContext(), p) == PackageManager.PERMISSION_GRANTED; }
    private String state() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_VIDEO)) return "all";
            if (Build.VERSION.SDK_INT >= 34 && has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED")) return "some";
            return getPermissionState("new") == PermissionState.DENIED ? "denied" : "ask";
        }
        if (has(Manifest.permission.READ_EXTERNAL_STORAGE)) return "all";
        return getPermissionState("old") == PermissionState.DENIED ? "denied" : "ask";
    }
    private void answer(PluginCall call) { JSObject o = new JSObject(); o.put("state", state()); call.resolve(o); }

    @PluginMethod
    public void access(PluginCall call) {
        String s = state();
        if (!call.getBoolean("ask", false) || "all".equals(s)) { answer(call); return; }
        requestPermissionForAlias(Build.VERSION.SDK_INT >= 33 ? "new" : "old", call, "asked");
    }
    @PermissionCallback
    private void asked(PluginCall call) { answer(call); }
    @PluginMethod
    public void pickMore(PluginCall call) { requestPermissionForAlias("new", call, "asked"); }
    @PluginMethod
    public void settings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        changed = true; call.resolve();
    }

    /* ---- the list ---- */
    private static String str(Cursor c, String k) { int i = c.getColumnIndex(k); return i < 0 || c.isNull(i) ? "" : c.getString(i); }
    private static long num(Cursor c, String k) { int i = c.getColumnIndex(k); return i < 0 || c.isNull(i) ? 0 : c.getLong(i); }

    @PluginMethod
    public void list(PluginCall call) {
        final int from = call.getInt("from", 0), count = call.getInt("count", 2000);
        work.execute(() -> {
            ArrayList<String> cols = new ArrayList<>();
            for (String k : new String[]{ "_id", "_display_name", "mime_type", "_size", "date_modified", "width", "height", "media_type" }) cols.add(k);
            if (Build.VERSION.SDK_INT >= 29) for (String k : new String[]{ "bucket_display_name", "datetaken", "duration", "orientation" }) cols.add(k);
            if (Build.VERSION.SDK_INT >= 30) cols.add("is_favorite");
            Uri base = MediaStore.Files.getContentUri("external");
            JSArray items = new JSArray(); int total = 0;
            try (Cursor c = getContext().getContentResolver().query(base, cols.toArray(new String[0]), "media_type IN (1,3) AND _size > 0", null, "date_modified DESC")) {
                if (c != null) {
                    total = c.getCount();
                    if (c.moveToPosition(from)) for (int n = 0; n < count && !c.isAfterLast(); n++, c.moveToNext()) items.put(row(c));
                }
            } catch (Exception e) { call.reject(e.getMessage()); return; }
            JSObject o = new JSObject(); o.put("items", items); o.put("total", total); call.resolve(o);
        });
    }
    private JSObject row(Cursor c) {
        boolean vid = num(c, "media_type") == 3; long id = num(c, "_id"), w = num(c, "width"), h = num(c, "height"), or = num(c, "orientation");
        Uri u = ContentUris.withAppendedId(vid ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
        boolean turn = or == 90 || or == 270;
        JSObject o = new JSObject(); o.put("id", u.toString()); o.put("uri", u.toString()); o.put("name", str(c, "_display_name")); o.put("folder", str(c, "bucket_display_name"));
        o.put("kind", vid ? "video" : "image"); o.put("mime", str(c, "mime_type")); o.put("size", num(c, "_size")); o.put("mtime", num(c, "date_modified") * 1000); o.put("taken", num(c, "datetaken"));
        o.put("w", turn ? h : w); o.put("h", turn ? w : h); o.put("dur", num(c, "duration") / 1000.0); o.put("fav", num(c, "is_favorite") == 1);
        return o;
    }

    /* ---- what the files themselves say: place, camera, description, front camera ---- */
    @PluginMethod
    public void meta(PluginCall call) {
        final JSArray ids = call.getArray("ids");
        work.execute(() -> {
            JSObject all = new JSObject();
            try { for (Object x : ids.toList()) all.put(String.valueOf(x), one(Uri.parse(String.valueOf(x)))); } catch (Exception ignored) {}
            JSObject o = new JSObject(); o.put("items", all); call.resolve(o);
        });
    }
    private JSObject one(Uri u) {
        JSObject o = new JSObject(); ContentResolver r = getContext().getContentResolver(); String t = r.getType(u);
        Uri src = u; if (Build.VERSION.SDK_INT >= 29 && MediaStore.AUTHORITY.equals(u.getAuthority()) && has(Manifest.permission.ACCESS_MEDIA_LOCATION)) try { src = MediaStore.setRequireOriginal(u); } catch (Exception ignored) {}
        if (t != null && t.startsWith("video/")) {
            MediaMetadataRetriever m = new MediaMetadataRetriever();
            try {
                m.setDataSource(getContext(), src); String loc = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_LOCATION);
                if (loc != null) { java.util.regex.Matcher k = java.util.regex.Pattern.compile("([+-]\\d+\\.?\\d*)([+-]\\d+\\.?\\d*)").matcher(loc); if (k.find()) { o.put("lat", Double.parseDouble(k.group(1))); o.put("lon", Double.parseDouble(k.group(2))); } }
                String w = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH), h = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT), q = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION), d = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                if (w != null && h != null) { boolean turn = "90".equals(q) || "270".equals(q); o.put("w", Integer.parseInt(turn ? h : w)); o.put("h", Integer.parseInt(turn ? w : h)); }
                if (d != null) o.put("dur", Long.parseLong(d) / 1000.0);
            } catch (Exception ignored) {} finally { try { m.release(); } catch (Exception ignored) {} }
            return o;
        }
        try (InputStream in = r.openInputStream(src)) {
            ExifInterface x = new ExifInterface(in); double[] ll = x.getLatLong(); if (ll != null && (ll[0] != 0 || ll[1] != 0)) { o.put("lat", ll[0]); o.put("lon", ll[1]); }
            String mk = x.getAttribute(ExifInterface.TAG_MAKE), mo = x.getAttribute(ExifInterface.TAG_MODEL), de = x.getAttribute(ExifInterface.TAG_IMAGE_DESCRIPTION), le = x.getAttribute(ExifInterface.TAG_LENS_MODEL);
            mk = mk == null ? "" : mk.trim(); mo = mo == null ? "" : mo.trim();
            if (!mk.isEmpty() || !mo.isEmpty()) { String cam = mo.toLowerCase().startsWith(mk.toLowerCase().split(" ")[0]) ? mo : mk + " " + mo; cam = cam.trim(); if (!cam.isEmpty()) o.put("cam", cam.substring(0, 1).toUpperCase() + cam.substring(1)); }
            if (de != null && de.trim().length() > 2 && !de.toLowerCase().startsWith("screenshot")) o.put("desc", de.trim());
            if (le != null && le.toLowerCase().contains("front")) o.put("front", 1);
            /* MediaStore leaves the date empty when the photo names no time zone and was copied later: the camera's own date is right there */
            String dt = x.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL); if (dt != null) { java.util.Date d = new java.text.SimpleDateFormat("yyyy:MM:dd HH:mm:ss", java.util.Locale.US).parse(dt); if (d != null && d.getTime() > 0) o.put("taken", d.getTime()); }
        } catch (Exception ignored) {}
        return o;
    }

    @PluginMethod
    public void thumb(PluginCall call) {
        final Uri u = Uri.parse(call.getString("id", "")); final int px = call.getInt("px", 512);
        work.execute(() -> {
            Bitmap b = null; ContentResolver r = getContext().getContentResolver();
            try { if (Build.VERSION.SDK_INT >= 29) b = r.loadThumbnail(u, new Size(px, px), null); } catch (Exception ignored) {}
            String t = r.getType(u);
            if (b == null && t != null && t.startsWith("video/")) { MediaMetadataRetriever m = new MediaMetadataRetriever(); try { m.setDataSource(getContext(), u); b = m.getFrameAtTime(1000000); } catch (Exception ignored) {} finally { try { m.release(); } catch (Exception ignored) {} } }
            if (b == null) try (InputStream in = r.openInputStream(u)) {
                BitmapFactory.Options z = new BitmapFactory.Options(); z.inJustDecodeBounds = true; BitmapFactory.decodeStream(in, null, z);
                int k = 1; while (Math.max(z.outWidth, z.outHeight) / (k * 2) >= px) k *= 2; BitmapFactory.Options y = new BitmapFactory.Options(); y.inSampleSize = k;
                try (InputStream i2 = r.openInputStream(u)) { b = BitmapFactory.decodeStream(i2, null, y); }
            } catch (Exception ignored) {}
            JSObject o = new JSObject();
            if (b != null) { ByteArrayOutputStream s = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 82, s); o.put("data", Base64.encodeToString(s.toByteArray(), Base64.NO_WRAP)); o.put("w", b.getWidth()); o.put("h", b.getHeight()); }
            call.resolve(o);
        });
    }
    @PluginMethod
    public void file(PluginCall call) {   /* HEIC / TIFF / RAW: Android's browser part can't draw them, so a JPEG is made (the last few are kept) */
        final Uri u = Uri.parse(call.getString("id", ""));
        work.execute(() -> {
            if (Build.VERSION.SDK_INT < 28) { call.reject("This picture format needs Android 9 or newer."); return; }
            try {
                Bitmap b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContext().getContentResolver(), u), (d, i, s) -> { d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE); int big = Math.max(i.getSize().getWidth(), i.getSize().getHeight()); if (big > 6000) d.setTargetSampleSize((big + 5999) / 6000); });
                File dir = new File(getContext().getCacheDir(), "view"); dir.mkdirs(); File[] old = dir.listFiles();
                if (old != null && old.length > 6) { java.util.Arrays.sort(old, (p, q) -> Long.compare(p.lastModified(), q.lastModified())); for (int k = 0; k < old.length - 5; k++) old[k].delete(); }
                File f = new File(dir, Long.toString(System.nanoTime(), 36) + ".jpg"); try (FileOutputStream os = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.JPEG, 92, os); } b.recycle();
                JSObject o = new JSObject(); o.put("path", "file://" + f.getAbsolutePath()); call.resolve(o);
            } catch (Exception e) { call.reject("This picture can't be shown: " + e.getMessage()); }
        });
    }

    /* ---- bin, share, open ---- */
    private ArrayList<Uri> uris(PluginCall call) { ArrayList<Uri> l = new ArrayList<>(); try { List<Object> a = call.getArray("ids").toList(); for (Object x : a) l.add(Uri.parse(String.valueOf(x))); } catch (Exception ignored) {} return l; }

    @PluginMethod
    public void trash(PluginCall call) {
        ArrayList<Uri> l = uris(call);
        if (Build.VERSION.SDK_INT < 30) { call.reject("this needs Android 11 or newer; use the phone's own Files app"); return; }
        for (Uri u : l) if (!MediaStore.AUTHORITY.equals(u.getAuthority())) { call.reject("this file belongs to another app"); return; }
        try { PendingIntent p = MediaStore.createTrashRequest(getContext().getContentResolver(), l, true); trashCall = call; trashAsk.launch(new IntentSenderRequest.Builder(p.getIntentSender()).build()); }
        catch (Exception e) { trashCall = null; call.reject(e.getMessage()); }
    }
    @PluginMethod
    public void share(PluginCall call) {
        ArrayList<Uri> l = uris(call); if (l.isEmpty()) { call.resolve(); return; } String type = null;
        for (Uri u : l) { String t = getContext().getContentResolver().getType(u); t = t == null ? "*/*" : t.split("/")[0] + "/*"; type = type == null || type.equals(t) ? t : "*/*"; }
        Intent i = l.size() == 1 ? new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, l.get(0)) : new Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, l);
        go(call, Intent.createChooser(i.setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null));
    }
    @PluginMethod
    public void openWith(PluginCall call) {
        Uri u = Uri.parse(call.getString("id", ""));
        Intent c = Intent.createChooser(new Intent(Intent.ACTION_VIEW).setDataAndType(u, getContext().getContentResolver().getType(u)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null);
        if (Build.VERSION.SDK_INT >= 24) c.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new android.content.ComponentName[]{ getActivity().getComponentName() });
        go(call, c);
    }
    @PluginMethod
    public void browse(PluginCall call) { String u = call.getString("url", ""); if (!u.startsWith("https://") && !u.startsWith("http://")) { call.reject("not a web address"); return; } go(call, new Intent(Intent.ACTION_VIEW, Uri.parse(u))); }
    private void go(PluginCall call, Intent i) { try { getActivity().startActivity(i); call.resolve(); } catch (Exception e) { call.reject("no app for this"); } }

    /* ---- files other apps opened with MES Gallery ---- */
    public static void addFromIntent(Activity a, Intent it) {
        if (it == null) return; ArrayList<Uri> l = new ArrayList<>(); String act = it.getAction();
        if (Intent.ACTION_VIEW.equals(act) && it.getData() != null) l.add(it.getData());
        else if (Intent.ACTION_SEND.equals(act)) { Uri u = it.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) l.add(u); }
        else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) { ArrayList<Uri> m = it.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (m != null) l.addAll(m); }
        boolean any = false; synchronized (opened) { for (Uri u : l) if ("content".equals(u.getScheme()) && !(a.getPackageName() + ".fileprovider").equals(u.getAuthority())) { opened.add(u); any = true; } }
        it.setAction(null); it.setData(null);
        if (any && live != null) live.notifyListeners("opened", new JSObject());
    }
    @PluginMethod
    public void takeOpened(PluginCall call) {
        final ArrayList<Uri> l; synchronized (opened) { l = new ArrayList<>(opened); opened.clear(); }
        work.execute(() -> {
            JSArray items = new JSArray(); ContentResolver r = getContext().getContentResolver();
            for (Uri u : l) {
                String name = u.getLastPathSegment(), t = r.getType(u); long size = 0;
                try (Cursor c = r.query(u, new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) { if (c != null && c.moveToFirst()) { if (!c.isNull(0)) name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1); } } catch (Exception ignored) {}
                boolean vid = t != null ? t.startsWith("video/") : name != null && name.toLowerCase().matches(".*\\.(mp4|mkv|webm|mov|m4v|3gp)$");
                JSObject o = new JSObject(); o.put("id", u.toString()); o.put("uri", u.toString()); o.put("name", name); o.put("kind", vid ? "video" : "image"); o.put("mime", t); o.put("size", size); items.put(o);
            }
            JSObject o = new JSObject(); o.put("items", items); o.put("at", 0); o.put("name", "Opened"); call.resolve(o);
        });
    }
}
