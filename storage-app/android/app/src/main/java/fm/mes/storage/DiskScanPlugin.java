package fm.mes.storage;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Point;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Environment;
import android.os.StatFs;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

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
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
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
        try { getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { /* still usable this session */ }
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
        try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(id), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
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

    @PluginMethod
    public void settings(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)); call.resolve(); }
        catch (Exception e) {
            try { getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS)); call.resolve(); } catch (Exception e2) { call.reject("Could not open Settings"); }
        }
    }
}
