package fm.mes.storage;

import android.app.Activity;
import android.app.AppOpsManager;
import android.app.usage.ExternalStorageStats;
import android.app.usage.StorageStats;
import android.app.usage.StorageStatsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Point;
import android.media.MediaMetadataRetriever;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Process;
import android.os.StatFs;
import android.os.storage.StorageManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * MES Storage: what a phone app is allowed to see, honestly.
 *  pick({start})     = the system folder picker (Storage Access Framework). Read-only access to that one folder, kept after a restart.
 *                      start = a folder name such as "DCIM": the picker opens inside it (its default, the top of the storage, can't be picked).
 *  scan({ids})       = walks the picked folder trees (one query per folder: name, size, date), in the background. With several folders every
 *                      path starts with its folder's name; a folder inside another picked one is skipped, so nothing counts twice.
 *                      Progress events "progress" {files, dirs, bytes, path}; resolves {n, errors}.
 *  chunk({from, n})  = the scanned items as [path, size, mtime, isDir] rows, a piece at a time.
 *  thumb({i}), open({i}), hash({i, quick}) = one scanned file (its row number): small picture, open it in another app (view only), and
 *                      its SHA-256 (quick = first + last 64 KB; files over 512 MB = first + last 8 MB, prefixed "p:"). Only when asked.
 *  remove({rows, forever}) = delete files the person picked. forever = false: pictures, videos and audio go to the phone's own bin (Android 11+,
 *                      Android asks the person itself; kept 30 days); anything without a bin comes back in noBin and is NOT touched.
 *                      forever = true: deleted for good (the page asks first). A file whose size changed since the scan is never deleted.
 *  usage(), usageSettings(), apps(), appIcon({pkg}), appInfo({pkg}) = how much each app takes. Needs the "Usage access" the person turns on in
 *                      Settings; only apps with a launcher icon are seen (no QUERY_ALL_PACKAGES).
 *  settings()        = Android's own storage screen, which can show what no app can see.
 *  cancel(), list() (folders picked before), forget({id}), space() = phone storage free / total.
 *  Android does not let any app pick the top of the storage, Download or Android/data, so people pick one folder at a time.
 */
@CapacitorPlugin(name = "DiskScan")
public class DiskScanPlugin extends Plugin {
    private static final String PREFS = "diskscan";
    private final ArrayList<Object[]> items = new ArrayList<>();
    private final ArrayList<String[]> errors = new ArrayList<>();
    private final ArrayList<Uri> uris = new ArrayList<>();      // the document behind each row (same index as items)
    private final ExecutorService small = Executors.newFixedThreadPool(3), reader = Executors.newSingleThreadExecutor();
    private volatile boolean cancel = false;
    private volatile boolean running = false;

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        String start = call.getString("start");
        if (start != null && !start.isEmpty())
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + start));
        startActivityForResult(call, i, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject(); r.put("cancelled", true); call.resolve(r); return;
        }
        Uri tree = result.getData().getData();
        ContentResolver cr = getContext().getContentResolver();
        try { cr.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); }   // write = only for remove()
        catch (Exception e) { try { cr.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e2) { /* still usable this session */ } }
        String name = nameOf(tree);
        remember(tree.toString(), name);
        JSObject r = new JSObject(); r.put("id", tree.toString()); r.put("name", name); call.resolve(r);
    }

    private String nameOf(Uri tree) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
            try (Cursor c = getContext().getContentResolver().query(doc, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
            }
            int k = docId.lastIndexOf(':'); String s = k >= 0 ? docId.substring(k + 1) : docId;
            k = s.lastIndexOf('/'); return k >= 0 ? s.substring(k + 1) : (s.isEmpty() ? "Folder" : s);
        } catch (Exception e) { return "Folder"; }
    }

    private void remember(String id, String name) {
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]")), out = new JSONArray();
            JSONObject me = new JSONObject(); me.put("id", id); me.put("name", name); me.put("t", System.currentTimeMillis());
            out.put(me);
            for (int i = 0; i < old.length() && out.length() < 8; i++) if (!id.equals(old.getJSONObject(i).optString("id"))) out.put(old.getJSONObject(i));
            prefs().edit().putString("recent", out.toString()).apply();
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSArray out = new JSArray();
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]"));
            ArrayList<String> ok = new ArrayList<>();
            for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) if (p.isReadPermission()) ok.add(p.getUri().toString());
            for (int i = 0; i < old.length(); i++) { JSONObject o = old.getJSONObject(i); if (ok.contains(o.optString("id"))) out.put(o); }
        } catch (Exception ignored) { }
        JSObject r = new JSObject(); r.put("folders", out); call.resolve(r);
    }

    @PluginMethod
    public void forget(PluginCall call) {
        String id = call.getString("id", "");
        try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(id), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); }
        catch (Exception e) { try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(id), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { } }
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]")), out = new JSONArray();
            for (int i = 0; i < old.length(); i++) if (!id.equals(old.getJSONObject(i).optString("id"))) out.put(old.getJSONObject(i));
            prefs().edit().putString("recent", out.toString()).apply();
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void space(PluginCall call) {
        JSObject r = new JSObject();
        try {
            StatFs s = new StatFs(Environment.getDataDirectory().getPath());
            r.put("free", s.getAvailableBytes()); r.put("total", s.getTotalBytes());
        } catch (Exception e) { r.put("error", String.valueOf(e.getMessage())); }
        call.resolve(r);
    }

    @PluginMethod
    public void cancel(PluginCall call) { cancel = true; call.resolve(); }

    @PluginMethod
    public void scan(final PluginCall call) {
        final ArrayList<String> ids = new ArrayList<>();
        try { JSArray l = call.getArray("ids"); if (l != null) for (int i = 0; i < l.length(); i++) ids.add(l.getString(i)); } catch (Exception ignored) { }
        if (ids.isEmpty()) { call.reject("no folder"); return; }
        if (running) { call.reject("A scan is already running"); return; }
        running = true; cancel = false;
        new Thread(() -> {
            try {
                walkAll(ids);
                JSObject r = new JSObject(); r.put("n", items.size()); r.put("cancelled", cancel);
                JSArray er = new JSArray(); for (String[] e : errors) { JSArray a = new JSArray(); a.put(e[0]); a.put(e[1]); er.put(a); }
                r.put("errors", er);
                call.resolve(r);
            } catch (SecurityException e) {
                call.reject("Android no longer lets this app read that folder. Pick it again.");
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            } finally { running = false; }
        }, "diskscan").start();
    }

    private long files, dirs, bytes, last;

    /** Is folder a (a document id such as primary:DCIM/Camera) inside folder b? */
    private static boolean inside(Uri a, Uri b) {
        if (a.equals(b) || a.getAuthority() == null || !a.getAuthority().equals(b.getAuthority())) return false;
        String x = DocumentsContract.getTreeDocumentId(a), y = DocumentsContract.getTreeDocumentId(b);
        return x.startsWith(y.endsWith(":") ? y : y + "/");
    }

    private void walkAll(ArrayList<String> ids) {
        items.clear(); errors.clear(); uris.clear(); files = dirs = bytes = last = 0;
        if (ids.size() == 1) { walk(Uri.parse(ids.get(0)), ""); return; }
        HashSet<String> used = new HashSet<>();
        for (String id : ids) {
            if (cancel) return;
            Uri u = Uri.parse(id);
            boolean dup = false;
            for (String o : ids) if (inside(u, Uri.parse(o))) dup = true;
            if (dup) continue;
            String base = nameOf(u), name = base;
            for (int k = 2; !used.add(name); k++) name = base + " (" + k + ")";
            items.add(new Object[]{name, 0L, 0L, true}); uris.add(null); dirs++;
            try { walk(u, name); }
            catch (SecurityException e) { errors.add(new String[]{name, "Android no longer lets this app read this folder. Pick it again."}); }
        }
    }

    private void walk(Uri tree, String prefix) {
        ContentResolver cr = getContext().getContentResolver();
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        ArrayDeque<String[]> q = new ArrayDeque<>();          // {docId, relative path, depth}
        q.add(new String[]{DocumentsContract.getTreeDocumentId(tree), prefix, "0"});
        while (!q.isEmpty() && !cancel) {
            String[] job = q.poll();
            int depth = Integer.parseInt(job[2]);
            Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, job[0]);
            try (Cursor c = cr.query(kids, cols, null, null, null)) {
                if (c == null) { errors.add(new String[]{job[1], "Could not read this folder"}); continue; }
                while (c.moveToNext()) {
                    String doc = c.getString(0), name = c.getString(1), mime = c.getString(2);
                    if (name == null) name = "?";
                    String path = job[1].isEmpty() ? name : job[1] + "/" + name;
                    long mt = c.isNull(4) ? 0 : c.getLong(4);
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        dirs++;
                        items.add(new Object[]{path, 0L, mt, true}); uris.add(null);
                        if (depth + 1 > 64) errors.add(new String[]{path, "Too deep: skipped"});
                        else q.add(new String[]{doc, path, String.valueOf(depth + 1)});
                    } else {
                        long sz = c.isNull(3) ? 0 : c.getLong(3);
                        files++; bytes += sz;
                        items.add(new Object[]{path, sz, mt, false}); uris.add(DocumentsContract.buildDocumentUriUsingTree(tree, doc));
                    }
                }
            } catch (SecurityException se) { throw se; }
            catch (Exception e) { errors.add(new String[]{job[1], "Could not read this folder (" + e.getClass().getSimpleName() + ")"}); }
            long now = System.currentTimeMillis();
            if (now - last > 250) {
                last = now;
                JSObject p = new JSObject(); p.put("files", files); p.put("dirs", dirs); p.put("bytes", bytes); p.put("path", job[1]);
                notifyListeners("progress", p);
            }
        }
    }

    @PluginMethod
    public void chunk(PluginCall call) {
        int from = call.getInt("from", 0), n = call.getInt("n", 4000);
        JSArray rows = new JSArray();
        for (int i = from; i < Math.min(items.size(), from + n); i++) {
            Object[] it = items.get(i);
            JSArray a = new JSArray(); a.put(it[0]); a.put(it[1]); a.put(it[2]); a.put(it[3]);
            rows.put(a);
        }
        JSObject r = new JSObject(); r.put("rows", rows); r.put("total", items.size()); call.resolve(r);
    }

    // ---------- one file, only when the person asks ----------
    private Uri uriOf(PluginCall call) {
        int i = call.getInt("i", -1);
        Uri u = running || i < 0 || i >= uris.size() ? null : uris.get(i);
        if (u == null) call.reject("That file is not in the last scan");
        return u;
    }

    private Bitmap videoFrame(Uri u, int px) throws Exception {
        MediaMetadataRetriever m = new MediaMetadataRetriever();
        try {
            m.setDataSource(getContext(), u);
            Bitmap b = m.getFrameAtTime(1_000_000L);
            if (b == null) return null;
            float k = Math.min(1f, px / (float) Math.min(b.getWidth(), b.getHeight()));
            return Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
        } finally { m.release(); }
    }

    @PluginMethod
    public void thumb(final PluginCall call) {
        final Uri u = uriOf(call); if (u == null) return;
        small.execute(() -> {
            JSObject r = new JSObject();
            try {
                int px = call.getInt("px", 160);
                String type = getContext().getContentResolver().getType(u);
                Bitmap b = type != null && type.startsWith("video/") ? videoFrame(u, px)      // the phone's folder provider has none for videos
                    : DocumentsContract.getDocumentThumbnail(getContext().getContentResolver(), u, new Point(px, px), null);
                if (b != null) {
                    ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 80, o);
                    r.put("data", "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
                }
            } catch (Throwable ignored) { }     // no picture for this file: the list keeps its icon
            call.resolve(r);
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        Uri u = uriOf(call); if (u == null) return;
        try {
            String type = getContext().getContentResolver().getType(u);
            Intent v = new Intent(Intent.ACTION_VIEW).setDataAndType(u, type == null ? "*/*" : type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(v, "Open with"));
            call.resolve();
        } catch (Exception e) { call.reject("No app on this phone could open that file"); }
    }

    private static final long BIG = 512_000_000L;

    private static void part(FileChannel ch, long at, long len, MessageDigest d) throws Exception {
        ByteBuffer b = ByteBuffer.allocate(1 << 18); long p = at, end = at + len;
        while (p < end) {
            b.clear(); b.limit((int) Math.min(b.capacity(), end - p));
            int n = ch.read(b, p); if (n <= 0) break;
            d.update(b.array(), 0, n); p += n;
        }
        if (p < end) throw new java.io.IOException("short read");
    }

    @PluginMethod
    public void hash(final PluginCall call) {
        final Uri u = uriOf(call); if (u == null) return;
        final boolean quick = Boolean.TRUE.equals(call.getBoolean("quick", false));
        final long size = (Long) items.get(call.getInt("i", 0))[1];
        reader.execute(() -> {
            try (AssetFileDescriptor fd = getContext().getContentResolver().openAssetFileDescriptor(u, "r"); FileInputStream in = new FileInputStream(fd.getFileDescriptor())) {
                FileChannel ch = in.getChannel(); long off = fd.getStartOffset(), edge = quick ? 65536 : 8_000_000;
                MessageDigest d = MessageDigest.getInstance("SHA-256");
                boolean ends = size > edge * 2 && (quick || size > BIG);
                if (ends) { part(ch, off, edge, d); part(ch, off + size - edge, edge, d); } else part(ch, off, size, d);
                StringBuilder h = new StringBuilder(ends && !quick ? "p:" : "");
                for (byte x : d.digest()) h.append(String.format("%02x", x));
                JSObject r = new JSObject(); r.put("hash", h.toString()); call.resolve(r);
            } catch (Exception e) { call.reject("Could not read that file"); }
        });
    }

    /** Which of these folders are on the phone's main storage (only their existence, for the first screen's buttons). */
    @PluginMethod
    public void places(PluginCall call) {
        JSArray out = new JSArray();
        try {
            JSArray l = call.getArray("names");
            for (int i = 0; l != null && i < l.length(); i++)
                if (new java.io.File(Environment.getExternalStorageDirectory(), l.getString(i)).isDirectory()) out.put(l.getString(i));
        } catch (Exception ignored) { }
        JSObject r = new JSObject(); r.put("names", out); call.resolve(r);
    }

    // ---------- deleting: only the rows the person picked and confirmed ----------
    private ActivityResultLauncher<IntentSenderRequest> binLauncher;
    private PluginCall binCall;
    private ArrayList<Integer> binRows = new ArrayList<>();
    private JSObject binOut;

    @Override
    public void load() {
        binLauncher = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), res -> {
            final PluginCall call = binCall; final ArrayList<Integer> rows = binRows; final JSObject out = binOut;
            binCall = null; if (call == null) return;
            if (res.getResultCode() != Activity.RESULT_OK) { out.put("cancelled", true); call.resolve(out); return; }
            reader.execute(() -> {
                JSArray done = new JSArray(), failed = arr(out, "failed");
                for (int i : rows) if (sizeNow(uris.get(i)) < 0) done.put(i); else failed.put(why(i, "Your phone did not move it"));
                out.put("done", done); call.resolve(out);
            });
        });
    }

    private static JSArray arr(JSObject o, String k) { Object a = o.opt(k); if (a instanceof JSArray) return (JSArray) a; JSArray n = new JSArray(); o.put(k, n); return n; }
    private static JSArray why(int i, String text) { JSArray a = new JSArray(); a.put(i); a.put(text); return a; }

    /** The file's size now, -1 when it is no longer there. */
    private long sizeNow(Uri u) {
        try (Cursor c = getContext().getContentResolver().query(u, new String[]{DocumentsContract.Document.COLUMN_SIZE}, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : -1;
        } catch (Exception e) { return -1; }
    }

    /** The same file in the phone's media library (what its bin works on), or null: not a picture, video or audio file, already in the bin, not indexed. */
    private Uri mediaUri(int i) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null;
        String path = (String) items.get(i)[0];
        if (path.substring(path.lastIndexOf('/') + 1).startsWith(".")) return null;
        try {
            String type = getContext().getContentResolver().getType(uris.get(i));
            Uri table = type == null ? null : type.startsWith("video/") ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : type.startsWith("image/") ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                : type.startsWith("audio/") ? MediaStore.Audio.Media.EXTERNAL_CONTENT_URI : null;
            if (table == null) return null;
            Uri m = MediaStore.getMediaUri(getContext(), uris.get(i));
            return m == null ? null : android.content.ContentUris.withAppendedId(table, android.content.ContentUris.parseId(m));
        } catch (Exception e) { return null; }
    }

    @PluginMethod
    public void remove(final PluginCall call) {
        final boolean forever = Boolean.TRUE.equals(call.getBoolean("forever", false));
        final ArrayList<Integer> rows = new ArrayList<>();
        try { JSArray l = call.getArray("rows"); for (int i = 0; l != null && i < l.length(); i++) rows.add(l.getInt(i)); } catch (Exception ignored) { }
        if (running || binCall != null || rows.isEmpty()) { call.reject("Nothing to delete"); return; }
        reader.execute(() -> {
            JSObject out = new JSObject(); JSArray done = arr(out, "done"), noBin = arr(out, "noBin"), failed = arr(out, "failed");
            ArrayList<Uri> media = new ArrayList<>(); ArrayList<Integer> mediaRows = new ArrayList<>();
            for (int i : rows) {
                Uri u = i >= 0 && i < uris.size() ? uris.get(i) : null;
                if (u == null) { failed.put(why(i, "Not in the last scan")); continue; }
                long now = sizeNow(u);
                if (now < 0) { failed.put(why(i, "It is no longer there")); continue; }
                if (now != (Long) items.get(i)[1]) { failed.put(why(i, "It changed since the scan: scan again first")); continue; }
                if (!forever) { Uri m = mediaUri(i); if (m != null) { media.add(m); mediaRows.add(i); } else noBin.put(i); continue; }
                try {
                    if (DocumentsContract.deleteDocument(getContext().getContentResolver(), u) && sizeNow(u) < 0) done.put(i); else failed.put(why(i, "Your phone did not delete it"));
                } catch (SecurityException e) { failed.put(why(i, "This folder was allowed for looking only. Remove it with its \u00d7 on the first screen, then allow it again")); }
                catch (Exception e) { failed.put(why(i, "Could not delete it")); }
            }
            if (media.isEmpty()) { call.resolve(out); return; }
            try {
                IntentSenderRequest q = new IntentSenderRequest.Builder(MediaStore.createTrashRequest(getContext().getContentResolver(), media, true).getIntentSender()).build();
                binCall = call; binRows = mediaRows; binOut = out;
                getActivity().runOnUiThread(() -> binLauncher.launch(q));
            } catch (Exception e) {      // e.g. not in the media library any more: nothing was touched
                binCall = null; for (int i : mediaRows) noBin.put(i); call.resolve(out);
            }
        });
    }

    // ---------- how much each app takes ----------
    private boolean hasUsage() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        AppOpsManager a = (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
        return a.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getContext().getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }

    /** {can, on} and, when on, the whole phone in groups: apps, images, videos, audio, other files. */
    @PluginMethod
    public void usage(final PluginCall call) {
        final JSObject r = new JSObject(); r.put("can", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O); r.put("on", hasUsage());
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !hasUsage()) { call.resolve(r); return; }
        small.execute(() -> {
            try {
                StorageStatsManager sm = (StorageStatsManager) getContext().getSystemService(Context.STORAGE_STATS_SERVICE);
                StorageStats a = sm.queryStatsForUser(StorageManager.UUID_DEFAULT, Process.myUserHandle());
                ExternalStorageStats x = sm.queryExternalStatsForUser(StorageManager.UUID_DEFAULT, Process.myUserHandle());
                r.put("apps", a.getAppBytes() + a.getDataBytes()); r.put("images", x.getImageBytes()); r.put("videos", x.getVideoBytes()); r.put("audio", x.getAudioBytes());
                r.put("files", Math.max(0, x.getTotalBytes() - x.getImageBytes() - x.getVideoBytes() - x.getAudioBytes() - x.getAppBytes()));
            } catch (Exception ignored) { }
            call.resolve(r);
        });
    }

    @PluginMethod
    public void usageSettings(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()))); call.resolve(); }
        catch (Exception e) {
            try { getActivity().startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); call.resolve(); } catch (Exception e2) { call.reject("Could not open Settings"); }
        }
    }

    @PluginMethod
    public void apps(final PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !hasUsage()) { call.reject("Usage access is off"); return; }
        small.execute(() -> {
            PackageManager pm = getContext().getPackageManager();
            StorageStatsManager sm = (StorageStatsManager) getContext().getSystemService(Context.STORAGE_STATS_SERVICE);
            Map<String, UsageStats> used = null; long now = System.currentTimeMillis();
            try { used = ((UsageStatsManager) getContext().getSystemService(Context.USAGE_STATS_SERVICE)).queryAndAggregateUsageStats(now - 2L * 365 * 86400000, now); } catch (Exception ignored) { }
            List<ResolveInfo> l = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
            HashSet<String> seen = new HashSet<>(); JSArray out = new JSArray();
            for (ResolveInfo ri : l) {
                ApplicationInfo ai = ri.activityInfo.applicationInfo;
                if (!seen.add(ai.packageName)) continue;
                try {
                    StorageStats s = sm.queryStatsForPackage(ai.storageUuid, ai.packageName, Process.myUserHandle());
                    JSObject o = new JSObject(); o.put("p", ai.packageName); o.put("n", String.valueOf(ai.loadLabel(pm)));
                    o.put("app", s.getAppBytes()); o.put("data", Math.max(0, s.getDataBytes() - s.getCacheBytes())); o.put("cache", s.getCacheBytes());
                    o.put("sys", (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                    UsageStats u = used == null ? null : used.get(ai.packageName); o.put("last", u == null || u.getLastTimeUsed() < 1262304000000L ? 0 : u.getLastTimeUsed());
                    out.put(o);
                } catch (Exception ignored) { }
            }
            JSObject r = new JSObject(); r.put("apps", out); call.resolve(r);
        });
    }

    @PluginMethod
    public void appIcon(final PluginCall call) {
        small.execute(() -> {
            JSObject r = new JSObject();
            try {
                Drawable d = getContext().getPackageManager().getApplicationIcon(call.getString("pkg", ""));
                Bitmap b = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888); d.setBounds(0, 0, 96, 96); d.draw(new Canvas(b));
                ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, o);
                r.put("data", "data:image/png;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
            } catch (Exception ignored) { }
            call.resolve(r);
        });
    }

    /** Android's own page for one app: that is where its cache is cleared or the app uninstalled. */
    @PluginMethod
    public void appInfo(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + call.getString("pkg", "")))); call.resolve(); }
        catch (Exception e) { call.reject("Could not open that app's settings"); }
    }

    @PluginMethod
    public void settings(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)); call.resolve(); }
        catch (Exception e) {
            try { getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS)); call.resolve(); } catch (Exception e2) { call.reject("Could not open Settings"); }
        }
    }
}
